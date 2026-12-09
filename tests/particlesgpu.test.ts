/**
 * Particles kept on the GPU (the test switch particlesGpuTest): RingSim's
 * births and rings against EffectsSim's particles. The GPU's part, the
 * scatter of births into slots and vsRing's closed form, is ringMotion's
 * arithmetic here; tests/webgpushaders.test.ts draws it on Dawn.
 */

import { describe, expect, it } from "vitest";
import {
	EffectsSim,
	PARTICLE_INSTANCE,
	PARTICLES_PER_EMITTER,
} from "../src/extensions/placeEditor/app/viewport/effects.js";
import { EFFECT_SHADER } from "../src/extensions/placeEditor/app/viewport/effectsGpu.js";
import {
	RING_SEGMENT,
	RING_SLOT,
	RingSim,
	ringMotion,
	ringShader,
} from "../src/extensions/placeEditor/app/viewport/particlesGpu.js";
import type { SceneEmitter } from "../src/extensions/placeEditor/core/effects.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A quarter turn about Z: the frame's Y points down world -X. */
const QUARTER_Z = [0, -1, 0, 1, 0, 0, 0, 0, 1];

function emitter(over: Partial<SceneEmitter> & { id: number }): SceneEmitter {
	return {
		frame: { rotation: IDENTITY, position: [0, 0, 0] },
		box: [2, 2, 2],
		shape: 0,
		shapeStyle: 0,
		shapeInOut: 0,
		shapePartial: 1,
		direction: 1,
		rate: 40,
		lifetime: [1, 2],
		speed: [4, 6],
		spread: [30, 30],
		acceleration: [0, 0, 0],
		drag: 0,
		rotation: [0, 90],
		rotSpeed: [-45, 45],
		size: [
			[0, 1, 0],
			[1, 1, 0],
		],
		transparency: [
			[0, 0, 0],
			[1, 0, 0],
		],
		squash: [
			[0, 0, 0],
			[1, 0, 0],
		],
		color: [
			[0, 1, 1, 1, 0],
			[1, 1, 1, 1, 0],
		],
		lightEmission: 0,
		lightInfluence: 0,
		brightness: 1,
		orientation: 0,
		zOffset: 0,
		timeScale: 1,
		flipbook: { layout: 0, columns: 1, rows: 1, mode: 0, framerate: [1, 1], startRandom: false },
		...over,
	};
}

/** Emitters as varied as a place's: shapes, Drag, Acceleration, a TimeScale, one at its cap. */
const EMITTERS: SceneEmitter[] = [
	emitter({ id: 1, frame: { rotation: IDENTITY, position: [-20, 0, 0] } }),
	emitter({
		id: 2,
		frame: { rotation: QUARTER_Z, position: [0, 0, 0] },
		shape: 1,
		acceleration: [0, -9, 0],
		drag: 0.8,
		lifetime: [2, 3],
	}),
	emitter({
		id: 3,
		frame: { rotation: IDENTITY, position: [20, 0, 0] },
		shape: 2,
		shapeStyle: 1,
		acceleration: [3, 2, 0],
		timeScale: 0.5,
	}),
	emitter({
		id: 4,
		frame: { rotation: IDENTITY, position: [0, 10, 0] },
		shape: 3,
		rate: 900,
		lifetime: [1, 3],
		drag: -0.2,
		lightEmission: 1,
	}),
];
const VIEW = { eye: [0, 5, 80], at: [0, 5, 0], aspect: 1.6, fov: 1.2 };
const SHOW = { beams: true, particles: true };

/** Mean and spread of numbers. */
function stats(xs: number[]) {
	const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
	const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
	return { mean, sd };
}

/**
 * Both sims run over the same frames, the GPU's slots kept here as the
 * scatter keeps them: per emitter, the CPU sim's particles (from its
 * instances) and the ring's (ringMotion over its slots).
 */
function runBoth(frames: number, dt: number) {
	const effects = { beams: [], emitters: EMITTERS };
	const cpu = new EffectsSim(effects, 7);
	const ring = new RingSim(effects, 7);
	const slots = new Float32Array(ring.slots * RING_SLOT);
	const slotWords = new Uint32Array(slots.buffer);
	let t = 10;
	let cpuFrame = cpu.frame(VIEW, t, SHOW, () => true);
	let ringFrame = ring.frame(VIEW, t, SHOW, () => true);
	const scatter = () => {
		const words = new Uint32Array(ring.births.buffer);
		expect(words[0]).toBe(ring.born);
		for (let i = 0; i < ring.born; i++) {
			const o = 4 + i * RING_SLOT;
			const to = words[o + 15] * RING_SLOT;
			slots.set(ring.births.subarray(o, o + RING_SLOT), to);
		}
	};
	scatter();
	for (let f = 0; f < frames; f++) {
		t += dt;
		cpuFrame = cpu.frame(VIEW, t, SHOW, () => true);
		ringFrame = ring.frame(VIEW, t, SHOW, () => true);
		scatter();
	}
	const per = EMITTERS.map(() => ({
		cpu: [] as { p: number[]; v: number[]; age: number }[],
		gpu: [] as { p: number[]; v: number[]; age: number }[],
	}));
	for (let i = 0; i < cpuFrame.drawn; i++) {
		const o = i * PARTICLE_INSTANCE;
		const row = new Uint32Array(cpuFrame.instances.buffer)[o + 13];
		const w = cpuFrame.instances;
		per[row].cpu.push({
			p: [w[o], w[o + 1], w[o + 2]],
			v: [w[o + 4], w[o + 5], w[o + 6]],
			age: w[o + 3],
		});
	}
	const segWords = new Uint32Array(ring.segments.buffer);
	for (let s = 0; s < ring.segmentCount; s++) {
		const o = s * RING_SEGMENT;
		const [, base, cap, head, row, , count] = segWords.subarray(o, o + 8);
		const accel = [ring.segments[o + 8], ring.segments[o + 9], ring.segments[o + 10]];
		const lambda = ring.segments[o + 11];
		const clock = ring.segments[o + 12];
		for (let k = 0; k < count; k++) {
			const local = (head + k) % cap;
			const at = (base + local) * RING_SLOT;
			expect(slotWords[at + 14]).toBe(local);
			const m = ringMotion(slots.subarray(at, at + RING_SLOT), clock, accel, lambda);
			if (m) per[row].gpu.push({ p: m.position, v: m.velocity, age: m.age });
		}
	}
	return { per, cpu, ring, cpuFrame, ringFrame };
}

describe("particles kept on the GPU", () => {
	it("are drawn by a shader built from the effects' own, vsParticle's looks unchanged", () => {
		const text = ringShader(EFFECT_SHADER);
		expect(text).toContain("@vertex fn vsRing(");
		expect(text).toContain("fn particleOut(k: vec2f,");
		expect(text).not.toContain("fn vsParticle(");
		// The looks are vsParticle's own text, its corner given rather than picked.
		const body = (s: string, from: string) =>
			s.slice(s.indexOf(from), s.indexOf("// The effects' own curve"));
		expect(body(text, "let h = ids.x")).toBe(
			body(EFFECT_SHADER, "let h = ids.x").replace(/\n\s*let k = corners\[vi\];/, ""),
		);
		expect(() => ringShader(EFFECT_SHADER.replace("var corners", "var cornerz"))).toThrow();
	});

	it("are alive in the numbers, and spread, the CPU sim's are", () => {
		const { per } = runBoth(240, 1 / 60);
		per.forEach(({ cpu, gpu }, row) => {
			expect(cpu.length).toBeGreaterThan(30);
			// Counts within 6%: the same rate, lifetimes and caps.
			expect(
				Math.abs(gpu.length - cpu.length) / cpu.length,
				`emitter ${row}: ${cpu.length} ${gpu.length}`,
			).toBeLessThan(0.06);
			for (let axis = 0; axis < 3; axis++) {
				const a = stats(cpu.map((q) => q.p[axis]));
				const b = stats(gpu.map((q) => q.p[axis]));
				const va = stats(cpu.map((q) => q.v[axis]));
				const vb = stats(gpu.map((q) => q.v[axis]));
				// Where they are and how they go: means within a fifth of the spread (and a stud), spreads within a sixth.
				const tag = `emitter ${row} axis ${axis}`;
				expect(Math.abs(a.mean - b.mean), tag).toBeLessThan(0.2 * a.sd + 1);
				expect(Math.abs(a.sd - b.sd), tag).toBeLessThan(a.sd / 6 + 0.2);
				expect(Math.abs(va.mean - vb.mean), tag).toBeLessThan(0.2 * va.sd + 0.5);
				expect(Math.abs(va.sd - vb.sd), tag).toBeLessThan(va.sd / 6 + 0.2);
			}
			const ages = [stats(cpu.map((q) => q.age)), stats(gpu.map((q) => q.age))];
			expect(Math.abs(ages[0].mean - ages[1].mean)).toBeLessThan(0.1 * ages[0].mean + 0.05);
		});
	});

	it("keep an emitter to its cap", () => {
		const { per, ringFrame } = runBoth(120, 1 / 60);
		expect(per[3].gpu.length).toBeLessThanOrEqual(PARTICLES_PER_EMITTER);
		expect(per[3].gpu.length).toBeGreaterThan(PARTICLES_PER_EMITTER * 0.6);
		// The sim's own count, with nothing read back, is the slots alive.
		const alive = per.reduce((n, e) => n + e.gpu.length, 0);
		expect(Math.abs(ringFrame.particles - alive)).toBeLessThanOrEqual(alive * 0.01 + 2);
	});

	it("are the closed form of EffectsSim's steps", () => {
		// One particle, Drag and Acceleration, stepped as EffectsSim steps against ringMotion.
		const accel = [1, -9, 2];
		const drag = 0.7;
		const slot = new Float32Array(RING_SLOT);
		slot.set([1, 2, 3, 0, 5, 6, -2, 0.5, 10, 2]);
		let p = [1, 2, 3];
		let v = [5, 6, -2];
		const dt = 1 / 240;
		const keep = 0.5 ** (drag * dt);
		for (let i = 0; i < 480; i++) {
			v = v.map((x, k) => (x + accel[k] * dt) * keep);
			p = p.map((x, k) => x + v[k] * dt);
		}
		const m = ringMotion(slot, 2, accel, drag * Math.LN2);
		expect(m).not.toBeNull();
		m?.position.forEach((x, k) => expect(x).toBeCloseTo(p[k], 1));
		m?.velocity.forEach((x, k) => expect(x).toBeCloseTo(v[k], 1));
		expect(m?.rotation).toBeCloseTo(0.5 + 2 * 2, 5);
		// Not yet born, and dead.
		expect(ringMotion(slot, -0.1, accel, 0)).toBeNull();
		expect(ringMotion(slot, 10, accel, 0)).toBeNull();
	});

	it("are drawn oldest first drifting away, newest first drifting towards the camera, added in any order", () => {
		const up = emitter({ id: 1, frame: { rotation: IDENTITY, position: [0, 0, 0] }, direction: 1 });
		const order = (eye: number[], lightEmission = 0) => {
			const sim = new RingSim({ beams: [], emitters: [{ ...up, lightEmission }] }, 3);
			sim.frame({ ...VIEW, eye, at: [0, 0, 0] }, 1, SHOW, () => true);
			return new Uint32Array(sim.segments.buffer)[5];
		};
		// Rising, seen from above: they come nearer as they age. From below, they go away.
		expect(order([0, 50, 1])).toBe(1);
		expect(order([0, -50, 1])).toBe(0);
		expect(order([0, 50, 1], 1)).toBe(0);
	});

	it("send the births and a segment an emitter, not every particle", () => {
		const { cpuFrame, ring, ringFrame } = runBoth(60, 1 / 60);
		const cpuBytes = cpuFrame.drawn * PARTICLE_INSTANCE * 4;
		const ringBytes = (4 + ring.born * RING_SLOT + ring.segmentRoom * RING_SEGMENT) * 4;
		expect(ringBytes * 10).toBeLessThan(cpuBytes);
		// Every segment starts where the last ended, the padding past them none.
		const words = new Uint32Array(ring.segments.buffer);
		let at = 0;
		for (let s = 0; s < ring.segmentCount; s++) {
			expect(words[s * RING_SEGMENT]).toBe(at);
			at += words[s * RING_SEGMENT + 6];
		}
		expect(at).toBe(ringFrame.drawn);
		for (let s = ring.segmentCount; s < ring.segmentRoom; s++)
			expect(words[s * RING_SEGMENT]).toBe(0xffffffff);
	});
});
