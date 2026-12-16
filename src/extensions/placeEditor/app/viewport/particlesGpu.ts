/**
 * Particles kept on the GPU: particlesGpuTest, on by default since canary.382 (WebGPU only).
 *
 * EffectsSim moves every live particle on each frame, sorts each emitter's
 * by distance and lays them out as instances, 16 words each, sent to the GPU
 * again every frame. Here a particle is written to the GPU once, when it is
 * born, as it was at its birth, into a slot of its emitter's ring; where it
 * is at its age is worked out by the vertex shader in closed form (Drag and
 * Acceleration solved, not stepped). So the CPU's work a frame is the
 * births alone (each with EffectsSim's own spawn arithmetic and random
 * numbers, so their spread is the CPU sim's), and what is sent is the
 * births and a table of where each emitter's ring is drawn from.
 *
 * Order: emitters are drawn farthest first, as EffectsSim draws them. Within
 * an emitter, its ring is drawn oldest first or newest first, by whether
 * its particles drift away from the camera or towards it, in place of a sort
 * by distance; an emitter at LightEmission 1 is order-free, as before.
 *
 * Nothing is read back: what the CPU needs (whether an emitter is in view,
 * how many particles are alive) it has from the births it made.
 */

import type { SceneEffects } from "../../core/effects.js";
import {
	COVER_SAMPLES,
	type CoverView,
	EffectsSim,
	type Emitter,
	emitPoint,
	PARTICLES_MOST,
	particleScreenShare,
	spreadDirection,
} from "./effects.js";

/** Words a ring slot, and a birth sent: see RingSim. */
export const RING_SLOT = 16;
/** Words a segment of the draw: see RingSim's segments. */
export const RING_SEGMENT = 16;
/** Slots tried past a held one before a birth is given up. */
const RING_PROBES = 64;
/** A slot's words kept on the CPU for the cover estimate: position, birth, velocity, rotation, lifetime, spin, picks. */
const KEPT = 12;

/** Enum.NormalId as an axis and a sign, as effects.ts has them. */
const NORMALS: [number, number][] = [
	[0, 1],
	[1, 1],
	[2, 1],
	[0, -1],
	[1, -1],
	[2, -1],
];

/** An emitter's ring: its slots in the shared buffer, and its own clock. */
interface Ring {
	/** Its first slot in the buffer. */
	base: number;
	/** Seconds of its own time since it last woke (TimeScale in it). */
	clock: number;
	/** The next particle's number: its slot is `next % cap`. */
	next: number;
	/** The first particle's number since it woke: older slots hold nothing of now. */
	since: number;
	/** Each slot's particle's death, on the clock: a slot is free once it has passed. */
	death: Float64Array;
	/** Which way its particles go on average, in the world: see particleInstances. */
	drift: number[];
	/** Acceleration, and Drag as a rate (ln 2 a second per unit of Drag). */
	accel: number[];
	lambda: number;
}

/**
 * Where a particle born as `slot` (RING_SLOT words) is at `clock` on its
 * emitter's clock: its position and age, its velocity and rotation. The same
 * arithmetic as the vertex shader's ringMotion, for tests. Null where it is
 * not alive.
 */
export function ringMotion(
	slot: ArrayLike<number>,
	clock: number,
	accel: readonly number[],
	lambda: number,
): { position: number[]; velocity: number[]; rotation: number; age: number } | null {
	const age = clock - slot[3];
	if (!(age >= 0) || age >= slot[8]) return null;
	const v0 = [slot[4], slot[5], slot[6]];
	const p0 = [slot[0], slot[1], slot[2]];
	let position: number[];
	let velocity: number[];
	if (Math.abs(lambda) < 1e-6) {
		velocity = v0.map((v, k) => v + accel[k] * age);
		position = p0.map((p, k) => p + v0[k] * age + 0.5 * accel[k] * age * age);
	} else {
		const e = Math.exp(-lambda * age);
		const far = accel.map((a) => a / lambda);
		velocity = v0.map((v, k) => far[k] + (v - far[k]) * e);
		position = p0.map((p, k) => p + far[k] * age + ((v0[k] - far[k]) * (1 - e)) / lambda);
	}
	return { position, velocity, rotation: slot[7] + slot[9] * age, age };
}

/**
 * EffectsSim with its particles kept on the GPU: see the file's comment.
 * Beams, the emitters' reach and view tests, and the batches' order are
 * EffectsSim's own; the particles' steps, births and laying out are not.
 */
export class RingSim extends EffectsSim {
	private rings: Ring[] = [];
	/** Slots across every ring. */
	readonly slots: number;
	/**
	 * This frame's births: a header vec4 (how many, as a whole number), then
	 * RING_SLOT words each: position and birth, velocity and rotation,
	 * lifetime, spin, Size and Transparency picks, flipbook rate and start,
	 * its slot in its ring and in the buffer as whole numbers.
	 */
	births = new Float32Array(4 + RING_SLOT * 64);
	private birthWords = new Uint32Array(this.births.buffer);
	/** `births` read as whole numbers: a birth's slot in the buffer is its word 15. */
	get birthSlots(): Uint32Array {
		return this.birthWords;
	}
	born = 0;
	/** This frame's segments of the draw: RING_SEGMENT words each, see segment. */
	segments = new Float32Array(RING_SEGMENT * 4);
	private segmentWords = new Uint32Array(this.segments.buffer);
	segmentCount = 0;
	/** This frame's view direction, for the order within an emitter. */
	private forward = [0, 0, -1];

	constructor(effects: SceneEffects | undefined, seed = 1) {
		super(effects, seed);
		let base = 0;
		for (const em of this.emitters) {
			// The CPU's particles are not kept here.
			em.data = new Float32Array(0);
			const def = em.def;
			const life = (def.lifetime[0] + def.lifetime[1]) / 2;
			const speed = (def.speed[0] + def.speed[1]) / 2;
			// Its emission direction in the world, where its shape sends them one way.
			const [axis, sign] = NORMALS[def.direction] ?? NORMALS[1];
			const one = def.shape === 0 || def.shape === 3 || !def.box;
			const out = !one ? 0 : def.shapeInOut === 0 ? sign : def.shapeInOut === 1 ? -sign : 0;
			const r = def.frame.rotation;
			const drift = [0, 1, 2].map(
				(k) => r[k * 3 + axis] * out * speed + (def.acceleration[k] ?? 0) * life * 0.5,
			);
			this.rings.push({
				base,
				clock: 0,
				next: 0,
				since: 0,
				death: new Float64Array(em.cap).fill(Number.NEGATIVE_INFINITY),
				drift,
				accel: [0, 1, 2].map((k) => def.acceleration[k] ?? 0),
				lambda: def.drag * Math.LN2,
			});
			base += em.cap;
		}
		this.slots = base;
		this.kept = new Float32Array(base * KEPT);
	}

	/**
	 * Each slot's birth as written to the GPU, its first KEPT words: where
	 * and when it was born, how it went, its lifetime and its picks. Read
	 * only for the cover estimate, a few particles an emitter.
	 */
	private kept: Float32Array;

	/** EffectsSim's, from the births kept: each sampled particle where vsRing puts it now (ringMotion). */
	protected override emitterCover(em: Emitter, view: CoverView): number {
		const ring = this.rings[em.row];
		let first = ring.next - Math.min(em.cap, ring.next - ring.since);
		while (first < ring.next && ring.death[first % em.cap] <= ring.clock) first++;
		const range = ring.next - first;
		const samples = Math.min(range, COVER_SAMPLES);
		if (samples <= 0) return 0;
		const kept = this.kept;
		const [ax, ay, az] = ring.accel;
		const lambda = ring.lambda;
		let sum = 0;
		for (let j = 0; j < samples; j++) {
			const local = (first + Math.floor((j * range) / samples)) % em.cap;
			const o = (ring.base + local) * KEPT;
			const age = ring.clock - kept[o + 3];
			// Dead between the living: drawn as nothing.
			if (!(age >= 0) || age >= kept[o + 8]) continue;
			// ringMotion's position, without its arrays.
			let x: number;
			let y: number;
			let z: number;
			if (Math.abs(lambda) < 1e-6) {
				const h = 0.5 * age * age;
				x = kept[o] + kept[o + 4] * age + ax * h;
				y = kept[o + 1] + kept[o + 5] * age + ay * h;
				z = kept[o + 2] + kept[o + 6] * age + az * h;
			} else {
				const k = (1 - Math.exp(-lambda * age)) / lambda;
				x = kept[o] + (ax / lambda) * age + (kept[o + 4] - ax / lambda) * k;
				y = kept[o + 1] + (ay / lambda) * age + (kept[o + 5] - ay / lambda) * k;
				z = kept[o + 2] + (az / lambda) * age + (kept[o + 6] - az / lambda) * k;
			}
			sum += particleScreenShare(
				this.table,
				em.row,
				x,
				y,
				z,
				age,
				kept[o + 8],
				kept[o + 10],
				kept[o + 11],
				view,
			);
		}
		return (sum * range) / samples;
	}

	/** How many segments the GPU's table holds room for: a power of two, for its search. */
	get segmentRoom(): number {
		let n = 1;
		while (n < this.emitters.length) n *= 2;
		return n;
	}

	override frame(...args: Parameters<EffectsSim["frame"]>): ReturnType<EffectsSim["frame"]> {
		this.born = 0;
		this.segmentCount = 0;
		const view = args[0];
		const d = [view.at[0] - view.eye[0], view.at[1] - view.eye[1], view.at[2] - view.eye[2]];
		const n = Math.hypot(d[0], d[1], d[2]) || 1;
		this.forward = [d[0] / n, d[1] / n, d[2] / n];
		const out = super.frame(...args);
		this.birthWords[0] = this.born;
		// The search's padding: past the last segment, none starts.
		const room = this.segmentRoom;
		if (this.segments.length < room * RING_SEGMENT) {
			const grown = new Float32Array(room * RING_SEGMENT);
			grown.set(this.segments);
			this.segments = grown;
			this.segmentWords = new Uint32Array(grown.buffer);
		}
		for (let s = this.segmentCount; s < room; s++) this.segmentWords[s * RING_SEGMENT] = 0xffffffff;
		return out;
	}

	/** No instances laid out: only the beams' quads. */
	protected override room(quads: number, _instances: number): void {
		super.room(quads, 0);
	}

	protected override wake(em: Emitter): void {
		em.awake = true;
		const ring = this.rings[em.row];
		// Its old particles let go: none drawn from before now (since), every slot free.
		ring.clock = 0;
		ring.since = ring.next;
		ring.death.fill(Number.NEGATIVE_INFINITY);
		em.count = 0;
		em.owed = 0;
		// As it would look by now: born over its longest lifetime, in steps as EffectsSim warms.
		const life = Math.max(em.def.lifetime[0], em.def.lifetime[1]);
		const steps = Math.min(150, Math.ceil(life * 15));
		const dt = steps > 0 ? life / steps : 0;
		for (let i = 0; i < steps; i++) this.step(em, dt);
	}

	protected override step(em: Emitter, dt: number): void {
		if (dt <= 0) return;
		const ring = this.rings[em.row];
		ring.clock += dt;
		// The living counted again: those whose death has not come.
		const clock = ring.clock;
		const death = ring.death;
		let count = 0;
		for (let i = 0; i < death.length; i++) if (death[i] > clock) count++;
		this.alive += count - em.count;
		em.count = count;
		const def = em.def;
		em.owed += def.rate * dt;
		const born = Math.floor(em.owed);
		em.owed -= born;
		for (let n = 0; n < born; n++) {
			if (this.alive >= PARTICLES_MOST) {
				em.owed = 0;
				break;
			}
			// Born somewhere within the step, as EffectsSim's are.
			const into = dt * em.random();
			// Its slot still held (a full ring, lifetimes apart): the next few
			// tried, the one held left to live out its life among newer ones.
			// None free: none born, as EffectsSim's emitter at its cap.
			const birth = clock - into;
			for (let tries = 0; tries < RING_PROBES && death[ring.next % em.cap] > birth; tries++)
				ring.next++;
			if (death[ring.next % em.cap] > birth) {
				em.owed = 0;
				break;
			}
			this.spawnRing(em, ring, birth);
		}
	}

	private ringPos = [0, 0, 0];
	private ringDir = [0, 0, 0];

	/** A particle born at `birth`, as EffectsSim's spawn makes it (the same random numbers in the same order), as it was then. */
	private spawnRing(em: Emitter, ring: Ring, birth: number): void {
		const def = em.def;
		const random = em.random;
		const pick = (r: [number, number]) => r[0] + (r[1] - r[0]) * random();
		const life = pick(def.lifetime);
		if (life <= 0) return;
		const pos = this.ringPos;
		const dir = this.ringDir;
		emitPoint(def, random, pos, dir);
		spreadDirection(dir, def.spread, random);
		const speed = pick(def.speed);
		const r = def.frame.rotation;
		const p = def.frame.position;
		if (this.births.length < 4 + (this.born + 1) * RING_SLOT) {
			const grown = new Float32Array(4 + Math.max(this.born + 1, this.born * 2) * RING_SLOT);
			grown.set(this.births);
			this.births = grown;
			this.birthWords = new Uint32Array(grown.buffer);
		}
		const b = this.births;
		const o = 4 + this.born * RING_SLOT;
		for (let k = 0; k < 3; k++) {
			b[o + k] = p[k] + r[k * 3] * pos[0] + r[k * 3 + 1] * pos[1] + r[k * 3 + 2] * pos[2];
			b[o + 4 + k] = (r[k * 3] * dir[0] + r[k * 3 + 1] * dir[1] + r[k * 3 + 2] * dir[2]) * speed;
		}
		b[o + 3] = birth;
		const spin = (pick(def.rotSpeed) * Math.PI) / 180;
		b[o + 7] = (pick(def.rotation) * Math.PI) / 180;
		b[o + 8] = life;
		b[o + 9] = spin;
		b[o + 10] = random() * 2 - 1;
		b[o + 11] = random() * 2 - 1;
		b[o + 12] = Math.min(30, Math.max(0, pick(def.flipbook.framerate)));
		b[o + 13] = def.flipbook.startRandom ? random() : 0;
		const local = ring.next % em.cap;
		this.birthWords[o + 14] = local;
		this.birthWords[o + 15] = ring.base + local;
		// Kept here too, what the cover estimate reads (emitterCover).
		this.kept.set(b.subarray(o, o + KEPT), (ring.base + local) * KEPT);
		ring.death[local] = birth + life;
		ring.next++;
		this.born++;
		em.count++;
		this.alive++;
	}

	/**
	 * An emitter's ring as a segment of the draw from instance `at`: its
	 * slots from its oldest particle alive to its newest, oldest first where
	 * its particles drift away from the camera, newest first where towards
	 * it (in place of a sort by distance). Slots between whose particle is
	 * not alive are drawn at a point by the shader.
	 */
	protected override particleInstances(
		em: Emitter,
		at: number,
		_eye: number[],
		_forward: number[],
	): number {
		const ring = this.rings[em.row];
		// From the oldest still alive: the dead before it are left out of the draw.
		let first = ring.next - Math.min(em.cap, ring.next - ring.since);
		while (first < ring.next && ring.death[first % em.cap] <= ring.clock) first++;
		const count = ring.next - first;
		if (count <= 0) return 0;
		const f = this.forward;
		const away = ring.drift[0] * f[0] + ring.drift[1] * f[1] + ring.drift[2] * f[2];
		const newestFirst = em.def.lightEmission < 1 && away < 0;
		const s = this.segmentCount++;
		if (this.segments.length < (s + 1) * RING_SEGMENT) {
			const grown = new Float32Array(this.segments.length * 2);
			grown.set(this.segments);
			this.segments = grown;
			this.segmentWords = new Uint32Array(grown.buffer);
		}
		const o = s * RING_SEGMENT;
		const w = this.segmentWords;
		const v = this.segments;
		w[o] = at;
		w[o + 1] = ring.base;
		w[o + 2] = em.cap;
		w[o + 3] = first % em.cap;
		w[o + 4] = em.row;
		w[o + 5] = newestFirst ? 1 : 0;
		w[o + 6] = count;
		w[o + 7] = 0;
		v[o + 8] = ring.accel[0];
		v[o + 9] = ring.accel[1];
		v[o + 10] = ring.accel[2];
		v[o + 11] = ring.lambda;
		v[o + 12] = ring.clock;
		v[o + 13] = 0;
		v[o + 14] = 0;
		v[o + 15] = 0;
		return count;
	}
}

/**
 * The particles' shader on the GPU path: the effects' own (`base`, effectsGpu's
 * EFFECT_SHADER) with vsParticle turned into a function of a corner and the
 * particle as it is, called by vsRing, which works the particle out from its
 * slot. Built from the text so the looks stay vsParticle's own; `base` is not
 * changed, and the pipelines off this switch never see this module.
 */
export function ringShader(base: string): string {
	const head =
		/@vertex fn vsParticle\(\s*@builtin\(vertex_index\) vi: u32,\s*@location\(0\) placed: vec4f, @location\(1\) motion: vec4f, @location\(2\) picks: vec4f,\s*@location\(3\) start: f32, @location\(4\) ids: vec2u,\s*\) -> FxOut \{\s*var corners = array<vec2f, 6>\([^;]*\);/;
	if (!head.test(base)) throw new Error("ringShader: vsParticle's head is not as expected");
	const pick = /\n\s*let k = corners\[vi\];/;
	if (!pick.test(base)) throw new Error("ringShader: vsParticle's corner is not as expected");
	const looks = base
		.replace(
			head,
			"fn particleOut(k: vec2f, placed: vec4f, motion: vec4f, picks: vec4f, start: f32, ids: vec2u) -> FxOut {",
		)
		.replace(pick, "");
	return /* wgsl */ `${looks}
// Each emitter's ring as drawn this frame: see particlesGpu.ts's RingSim.
struct RingSeg {
	start: u32, base: u32, cap: u32, head: u32, row: u32, newestFirst: u32, count: u32, pad: u32,
	accel: vec4f, clock: vec4f,
};
@group(0) @binding(2) var<storage, read> ringSlots: array<vec4f>;
@group(0) @binding(3) var<storage, read> ringSegs: array<RingSeg>;
// The last segment starting at or before instance i: the table is a power of two long, padded.
fn ringSeg(i: u32) -> u32 {
	var lo = 0u;
	var step = arrayLength(&ringSegs) / 2u;
	loop {
		if (step == 0u) { break; }
		if (ringSegs[lo + step].start <= i) { lo = lo + step; }
		step = step / 2u;
	}
	return lo;
}
// A particle at its age, from its birth: Acceleration and Drag in closed form (particlesGpu.ts's ringMotion).
@vertex fn vsRing(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FxOut {
	let s = ringSegs[ringSeg(ii)];
	var k = ii - s.start;
	if (s.newestFirst != 0u) { k = s.count - 1u - k; }
	let local = (s.head + k) % s.cap;
	let at = (s.base + local) * 4u;
	let a = ringSlots[at];
	let b = ringSlots[at + 1u];
	let c = ringSlots[at + 2u];
	let d = ringSlots[at + 3u];
	let age = s.clock.x - a.w;
	var o: FxOut;
	// Not alive: all four corners at one point outside the view, nothing drawn.
	if (!(age >= 0.0) || age >= c.x) {
		o.clip = vec4f(2.0, 2.0, 0.5, 1.0);
		o.world = vec3f(0.0);
		o.uv = vec2f(0.0);
		o.colour = vec4f(0.0);
		o.look = vec3f(0.0);
		return o;
	}
	let lambda = s.accel.w;
	var p: vec3f;
	var v: vec3f;
	if (abs(lambda) < 1e-6) {
		v = b.xyz + s.accel.xyz * age;
		p = a.xyz + b.xyz * age + 0.5 * s.accel.xyz * age * age;
	} else {
		let e = exp(-lambda * age);
		let far = s.accel.xyz / lambda;
		v = far + (b.xyz - far) * e;
		p = a.xyz + far * age + (b.xyz - far) * ((1.0 - e) / lambda);
	}
	// A strip of four corners: across, up.
	let corner = vec2f(select(-1.0, 1.0, (vi & 1u) == 1u), select(-1.0, 1.0, vi < 2u));
	return particleOut(
		corner,
		vec4f(p, age),
		vec4f(v, b.w + c.y * age),
		vec4f(c.x, c.z, c.w, d.x),
		d.y,
		vec2u(s.row, local),
	);
}
`;
}
