/**
 * Beams and ParticleEmitters in the place editor: what is read from a place,
 * the sequences and curves they follow, where particles are born, and how the
 * simulation steps and lays them out.
 */

import { describe, expect, it } from "vitest";
import type { NumberKeypoint, Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	EFFECT_VERTEX,
	EffectsSim,
	emitPoint,
	emitterTable,
	FALLBACK_BAND,
	FALLBACK_DOT,
	FALLBACK_WHITE,
	flipbookFrame,
	keyIndex,
	PARTICLE_IDS,
	PARTICLE_INSTANCE,
	PARTICLES_PER_EMITTER,
	particleCorner,
	particleShape,
	QUAD_VERTICES,
	quadIndices,
	seeded,
	sortKey,
	spreadDirection,
	withSequence,
} from "../src/extensions/placeEditor/app/viewport/effects.js";
import {
	beamControls,
	bezier,
	colourAt,
	effectTextures,
	numberAt,
	type SceneBeam,
	type SceneEmitter,
} from "../src/extensions/placeEditor/core/effects.js";
import { buildPlaceScene } from "../src/extensions/placeEditor/core/scene.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A quarter turn about Y: the frame's X points down world -Z. */
const QUARTER_Y = [0, 0, 1, 0, 1, 0, -1, 0, 0];
const close = (a: number[], b: number[], digits = 4) =>
	a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));

describe("sequences", () => {
	const keys: [number, number, number][] = [
		[0, 0, 0],
		[0.5, 1, 0.5],
		[1, 0.2, 0],
	];
	it("run straight between keypoints, held past the ends", () => {
		expect(numberAt(keys, 0)).toBe(0);
		expect(numberAt(keys, 0.25)).toBeCloseTo(0.5);
		expect(numberAt(keys, 0.75)).toBeCloseTo(0.6);
		expect(numberAt(keys, 1)).toBeCloseTo(0.2);
		expect(numberAt(keys, 2)).toBeCloseTo(0.2);
		expect(numberAt([[0, 3, 0]], 0.7)).toBe(3);
	});
	it("move each keypoint by its envelope times the pick", () => {
		expect(numberAt(keys, 0.5, 1)).toBeCloseTo(1.5);
		expect(numberAt(keys, 0.5, -1)).toBeCloseTo(0.5);
		expect(numberAt(keys, 0.25, 1)).toBeCloseTo(0.75);
	});
	it("blend colours the same way", () => {
		const c = colourAt(
			[
				[0, 1, 0, 0, 0],
				[1, 0, 0, 1, 0],
			],
			0.25,
		);
		close(c, [0.75, 0, 0.25]);
	});
});

describe("a beam's curve", () => {
	const beam = (curve0: number, curve1: number): SceneBeam => ({
		id: 1,
		from: { rotation: IDENTITY, position: [0, 0, 0] },
		to: { rotation: IDENTITY, position: [10, 0, 0] },
		curve0,
		curve1,
		width0: 2,
		width1: 4,
		segments: 4,
		faceCamera: false,
		textureMode: 0,
		textureLength: 1,
		textureSpeed: 1,
		color: [
			[0, 1, 1, 1, 0],
			[1, 1, 1, 1, 0],
		],
		transparency: [
			[0, 0, 0],
			[1, 0, 0],
		],
		lightEmission: 0,
		lightInfluence: 0,
		brightness: 1,
		zOffset: 0,
	});
	it("has its middle points CurveSize along Attachment0's X and back along Attachment1's", () => {
		const [p0, p1, p2, p3] = beamControls(beam(3, 2));
		close(p0, [0, 0, 0]);
		close(p1, [3, 0, 0]);
		close(p2, [8, 0, 0]);
		close(p3, [10, 0, 0]);
	});
	it("is a cubic Bézier from end to end", () => {
		const [p0, p1, p2, p3] = beamControls(beam(0, 0));
		close(bezier(p0, p1, p2, p3, 0), [0, 0, 0]);
		close(bezier(p0, p1, p2, p3, 1), [10, 0, 0]);
		const arched = [
			[0, 0, 0],
			[0, 4, 0],
			[10, 4, 0],
			[10, 0, 0],
		];
		close(bezier(arched[0], arched[1], arched[2], arched[3], 0.5), [5, 3, 0]);
	});
	it("is laid out a quad a segment, its width along the attachments' Y, Width0 to Width1", () => {
		const sim = new EffectsSim({ beams: [beam(0, 0)], emitters: [] });
		const frame = sim.frame(
			{ eye: [5, 5, 20], at: [5, 0, 0], aspect: 1, fov: 1.2 },
			0,
			{ beams: true, particles: true },
			() => false,
		);
		expect(frame.quads).toBe(4);
		expect(frame.beams).toBe(1);
		// Untextured: plain white, and nothing to animate.
		expect(frame.batches).toEqual([{ kind: "quads", texture: FALLBACK_WHITE, first: 0, count: 4 }]);
		expect(frame.moving).toBe(false);
		const v = frame.vertices;
		const at = (q: number, c: number) =>
			Array.from(
				v.subarray(
					(q * QUAD_VERTICES + c) * EFFECT_VERTEX,
					(q * QUAD_VERTICES + c) * EFFECT_VERTEX + 3,
				),
			);
		// Studio draws a beam between unturned attachments upright: its width up the Y axis.
		close(at(0, 0), [0, 1, 0]);
		close(at(0, 3), [0, -1, 0]);
		close(at(3, 1), [10, 2, 0]);
		close(at(3, 2), [10, -2, 0]);
	});
	it("scrolls a texture that has arrived, and stands in a soft band for one that has not", () => {
		const textured = { ...beam(0, 0), texture: "5", textureSpeed: 0.5 };
		const sim = new EffectsSim({ beams: [textured], emitters: [] });
		const view = { eye: [5, 5, 20], at: [5, 0, 0], aspect: 1, fov: 1.2 };
		const show = { beams: true, particles: true };
		expect(sim.frame(view, 0, show, () => false).batches[0].texture).toBe(FALLBACK_BAND);
		const first = sim.frame(view, 0, show, () => true);
		expect(first.moving).toBe(true);
		// Down the image along the beam, as Studio draws it; across it, across.
		const v0 = first.vertices[4];
		expect([first.vertices[3], first.vertices[3 + EFFECT_VERTEX * 2]]).toEqual([0, 1]);
		const later = sim.frame(view, 0.1, show, () => true);
		// Stretch, once along the beam; half a texture a second, towards Attachment1.
		expect(later.vertices[4]).toBeCloseTo(v0 - 0.05, 5);
	});
	it("is left out with Beams off, and out of view", () => {
		const sim = new EffectsSim({ beams: [beam(0, 0)], emitters: [] });
		const view = { eye: [5, 5, 20], at: [5, 0, 0], aspect: 1, fov: 1.2 };
		expect(sim.frame(view, 0, { beams: false, particles: true }, () => false).quads).toBe(0);
		const away = { eye: [5, 5, 20], at: [5, 5, 40], aspect: 1, fov: 1.2 };
		expect(sim.frame(away, 0, { beams: true, particles: true }, () => false).quads).toBe(0);
	});
	// Beams showed past Level 12's render distance with their parts gone (4 Dec 2026).
	it("is left out past the quality level's render distance", () => {
		const sim = new EffectsSim({ beams: [beam(0, 0)], emitters: [] });
		const show = { beams: true, particles: true };
		const view = { eye: [5, 5, 20], at: [5, 0, 0], aspect: 1, fov: 1.2 };
		expect(sim.frame({ ...view, reach: 500 }, 0, show, () => false).quads).toBeGreaterThan(0);
		expect(sim.frame({ ...view, reach: 5 }, 0, show, () => false).quads).toBe(0);
		expect(sim.frame({ ...view, reach: null }, 0, show, () => false).quads).toBeGreaterThan(0);
	});
});

function emitter(over: Partial<SceneEmitter> = {}): SceneEmitter {
	return {
		id: 7,
		frame: { rotation: IDENTITY, position: [0, 0, 0] },
		box: [4, 2, 6],
		shape: 0,
		shapeStyle: 0,
		shapeInOut: 0,
		shapePartial: 1,
		direction: 1,
		rate: 10,
		lifetime: [2, 2],
		speed: [5, 5],
		spread: [0, 0],
		acceleration: [0, 0, 0],
		drag: 0,
		rotation: [0, 0],
		rotSpeed: [0, 0],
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

describe("where a particle is born", () => {
	const random = seeded(42);
	const pos = [0, 0, 0];
	const dir = [0, 0, 0];
	it("is inside a Box, heading towards EmissionDirection", () => {
		for (let i = 0; i < 200; i++) {
			emitPoint(emitter({ direction: 2 }), random, pos, dir);
			expect(Math.abs(pos[0])).toBeLessThanOrEqual(2);
			expect(Math.abs(pos[1])).toBeLessThanOrEqual(1);
			expect(Math.abs(pos[2])).toBeLessThanOrEqual(3);
			expect(dir).toEqual([0, 0, 1]);
		}
	});
	it("is on a Box's surface for Surface", () => {
		for (let i = 0; i < 200; i++) {
			emitPoint(emitter({ shapeStyle: 1 }), random, pos, dir);
			const out = [Math.abs(pos[0]) / 2, Math.abs(pos[1]), Math.abs(pos[2]) / 3];
			expect(Math.max(...out)).toBeCloseTo(1, 6);
		}
	});
	it("is on a Sphere's surface, outward, within ShapePartial of it round the axis", () => {
		const e = emitter({ shape: 1, shapeStyle: 1, shapePartial: 0.25, box: [4, 4, 4] });
		for (let i = 0; i < 200; i++) {
			emitPoint(e, random, pos, dir);
			expect(Math.hypot(pos[0], pos[1], pos[2])).toBeCloseTo(2, 5);
			close(
				dir,
				pos.map((v) => v / 2),
				5,
			);
			// A quarter of the sphere round +Y: cos at least 1 - 2 * 0.25.
			expect(dir[1]).toBeGreaterThanOrEqual(0.5 - 1e-6);
		}
	});
	it("is between ShapePartial and the rim of a Disc, square to the axis", () => {
		const e = emitter({ shape: 3, shapePartial: 0.5, box: [4, 1, 4] });
		for (let i = 0; i < 200; i++) {
			emitPoint(e, random, pos, dir);
			expect(pos[1]).toBe(0);
			const r = Math.hypot(pos[0], pos[2]) / 2;
			expect(r).toBeGreaterThanOrEqual(0.5 - 1e-6);
			expect(r).toBeLessThanOrEqual(1 + 1e-6);
			expect(dir).toEqual([0, 1, 0]);
		}
	});
	it("heads out from a Cylinder's axis, and in for Inward", () => {
		const e = emitter({ shape: 2, shapeStyle: 1, shapeInOut: 1, box: [4, 4, 4] });
		for (let i = 0; i < 100; i++) {
			emitPoint(e, random, pos, dir);
			expect(dir[1]).toBeCloseTo(0);
			// Inward: towards the axis.
			expect(dir[0] * pos[0] + dir[2] * pos[2]).toBeLessThan(0);
		}
	});
	it("is the point of an Attachment", () => {
		emitPoint(emitter({ box: undefined, direction: 4 }), random, pos, dir);
		expect(pos).toEqual([0, 0, 0]);
		expect(dir).toEqual([0, -1, 0]);
	});
	it("is turned by up to half of SpreadAngle", () => {
		for (let i = 0; i < 200; i++) {
			const d = [0, 1, 0];
			spreadDirection(d, [40, 40], random);
			expect(Math.hypot(...d)).toBeCloseTo(1);
			// Twenty degrees each way about two axes: within about 28 of straight up.
			expect(Math.acos(d[1])).toBeLessThan((29 * Math.PI) / 180);
		}
	});
});

describe("the simulation", () => {
	const view = { eye: [0, 5, 30], at: [0, 5, 0], aspect: 16 / 9, fov: (70 * Math.PI) / 180 };
	const show = { beams: true, particles: true };
	it("is warmed to how it would look by now, Rate a second for Lifetime", () => {
		const sim = new EffectsSim({ beams: [], emitters: [emitter()] });
		const frame = sim.frame(view, 0, show, () => false);
		// Ten a second living two seconds: about twenty.
		expect(frame.particles).toBeGreaterThanOrEqual(18);
		expect(frame.particles).toBeLessThanOrEqual(21);
		expect(frame.moving).toBe(true);
		expect(frame.batches[0].texture).toBe(FALLBACK_DOT);
	});
	it("is the same from run to run", () => {
		const a = new EffectsSim({ beams: [], emitters: [emitter({ spread: [30, 30] })] });
		const b = new EffectsSim({ beams: [], emitters: [emitter({ spread: [30, 30] })] });
		const fa = a.frame(view, 0, show, () => false);
		const fb = b.frame(view, 0, show, () => false);
		expect(fa.drawn).toBeGreaterThan(0);
		expect(Array.from(fa.instances)).toEqual(Array.from(fb.instances));
	});
	it("moves particles by speed, acceleration and drag", () => {
		const e = emitter({
			rate: 1,
			lifetime: [100, 100],
			acceleration: [0, -2, 0],
			drag: 1,
			box: undefined,
		});
		const sim = new EffectsSim({ beams: [], emitters: [e] });
		sim.frame(view, 0, show, () => false);
		const step = (sim as unknown as { emitters: { data: Float32Array; count: number }[] })
			.emitters[0];
		const before = step.data.slice(0, 14);
		sim.frame(view, 0.05, show, () => false);
		const after = step.data.slice(0, 14);
		// Velocity: accelerated, then halved per second of Drag.
		const vy = (before[4] - 2 * 0.05) * 0.5 ** 0.05;
		expect(after[4]).toBeCloseTo(vy, 4);
		expect(after[1]).toBeCloseTo(before[1] + vy * 0.05, 4);
		expect(after[6]).toBeCloseTo(before[6] + 0.05, 5);
	});
	it("keeps to its caps", () => {
		const sim = new EffectsSim({
			beams: [],
			emitters: [emitter({ rate: 5000, lifetime: [10, 10] })],
		});
		expect(sim.frame(view, 0, show, () => false).particles).toBe(PARTICLES_PER_EMITTER);
	});
	it("leaves out what is wholly see-through, lets go of what is out of reach, and stops with Particles off", () => {
		const faint = emitter({
			transparency: [
				[0, 1, 0],
				[1, 1, 0],
			],
		});
		const sim = new EffectsSim({ beams: [], emitters: [faint] });
		const frame = sim.frame(view, 0, show, () => false);
		expect(frame.particles).toBeGreaterThan(0);
		expect(frame.drawn).toBe(0);
		const far = { ...view, eye: [0, 5, 5000], at: [0, 5, 4000] };
		expect(sim.frame(far, 0.016, show, () => false).particles).toBe(0);
		const off = new EffectsSim({ beams: [], emitters: [emitter()] });
		const none = off.frame(view, 0, { beams: true, particles: false }, () => false);
		expect(none.particles).toBe(0);
		expect(none.moving).toBe(false);
	});
	it("draws a particle twice its Size wide, facing the camera, in its colour and alpha", () => {
		const e = emitter({
			rate: 1,
			lifetime: [100, 100],
			speed: [0, 0],
			box: undefined,
			// Size is the half width, as Studio draws it: 2 studs across.
			size: [
				[0, 1, 0],
				[1, 1, 0],
			],
			transparency: [
				[0, 0.5, 0],
				[1, 0.5, 0],
			],
			color: [
				[0, 1, 0, 0, 0],
				[1, 1, 0, 0, 0],
			],
		});
		const sim = new EffectsSim({ beams: [], emitters: [e] });
		const frame = sim.frame(view, 0, show, () => false);
		expect(frame.batches[0]).toMatchObject({ kind: "particles", first: 0 });
		const v = frame.instances;
		const words = new Uint32Array(v.buffer, v.byteOffset, v.length);
		const ids = [words[PARTICLE_IDS], words[PARTICLE_IDS + 1]] as const;
		expect(ids[0]).toBe(0);
		// Where the shaders put its corners: top left, then bottom right.
		const corner = (c: number) =>
			particleCorner(v.subarray(0, PARTICLE_INSTANCE), ids, sim.table, c, {
				...frame,
				eye: view.eye,
			}).position;
		close(corner(0), [-1, 1, 0]);
		close(corner(2), [1, -1, 0]);
		const shape = particleShape(v.subarray(0, PARTICLE_INSTANCE), ids, sim.table, view.eye);
		close(shape.colour, [1, 0, 0, 0.5]);
	});
	it("leaves an emitter drawn added (LightEmission 1) in the order it keeps", () => {
		const sim = new EffectsSim({
			beams: [],
			emitters: [emitter({ lightEmission: 1, spread: [30, 30] })],
		});
		const frame = sim.frame(view, 0, show, () => false);
		const kept = (
			sim as unknown as { emitters: { data: Float32Array; count: number; cap: number }[] }
		).emitters[0];
		const P = kept.data.length / kept.cap;
		expect(frame.drawn).toBeGreaterThan(3);
		for (let i = 0; i < frame.drawn; i++)
			expect(frame.instances[i * PARTICLE_INSTANCE]).toBeCloseTo(kept.data[i * P], 4);
	});
	it("turns a particle by Orientation as the shaders do", () => {
		// A particle at the origin, 1 stud across (Size 0.5, its half width), moving up at 3 studs a second.
		const table = (orientation: number, over: Partial<SceneEmitter> = {}) =>
			emitterTable([
				emitter({
					orientation,
					size: [
						[0, 0.5, 0],
						[1, 0.5, 0],
					],
					...over,
				}),
			]);
		const at = (rotation = 0, age = 0) => {
			const p = new Float32Array(PARTICLE_INSTANCE);
			p.set([0, 0, 0, age, 0, 3, 0, rotation, 1, 0, 0, 0, 0]);
			return p;
		};
		const ids = [0, 0] as const;
		// A camera along +Z looking back down -Z, a little above.
		const facing = { right: [1, 0, 0], up: [0, 1, 0], eye: [0, 2, 10] };
		const side = { ...facing, eye: [10, 2, 0] };
		const top = (orientation: number, view = facing, rotation = 0) =>
			particleCorner(at(rotation), ids, table(orientation), 1, view).position;
		// FacingCamera: the view's own right and up.
		close(top(0), [0.5, 0.5, 0]);
		// FacingCameraWorldUp: upright, its side square to the camera on the ground.
		close(top(1), [0.5, 0.5, 0]);
		close(top(1, side), [0, 0.5, -0.5]);
		// VelocityParallel: its up along the velocity, its side square to it and the camera.
		close(top(2), [0.5, 0.5, 0]);
		close(top(2, side), [0, 0.5, -0.5]);
		// VelocityPerpendicular: lying square to the velocity.
		expect(top(3)[1]).toBeCloseTo(0, 6);
		// Rotation turns it clockwise, as Roblox does: a quarter turn takes the top right corner to the bottom right.
		close(top(0, facing, Math.PI / 2), [0.5, -0.5, 0]);
		// Squash 1 (half as wide, twice as tall), and a OneShot flipbook of 4 by 2 at
		// 0.65 of its life: frame 5, the second column of the second row.
		const squashed = table(0, {
			squash: [
				[0, 1, 0],
				[1, 1, 0],
			],
			flipbook: { layout: 4, columns: 4, rows: 2, mode: 1, framerate: [1, 1], startRandom: false },
		});
		const c = particleCorner(at(0, 0.65), ids, squashed, 2, facing);
		close(c.position, [0.25, -1, 0]);
		close(c.uv, [0.5, 1]);
	});
	it("moves a particle towards the camera by ZOffset, its size on screen kept", () => {
		const t = emitterTable([emitter({ zOffset: 2 })]);
		const p = new Float32Array(PARTICLE_INSTANCE);
		p.set([0, 0, 0, 0, 0, 0, 0, 0, 1]);
		const shape = particleShape(p, [0, 0], t, [0, 0, 10]);
		close(shape.centre, [0, 0, 2]);
		// Size 1 is a half width of 1, kept on screen.
		expect(shape.half).toBeCloseTo(1 * 0.8, 6);
	});
	it("leaves out a particle wholly see-through at its age", () => {
		const t = emitterTable([
			emitter({
				transparency: [
					[0, 0, 0],
					[0.5, 1, 0],
					[1, 1, 0],
				],
			}),
		]);
		const p = new Float32Array(PARTICLE_INSTANCE);
		p.set([0, 0, 0, 0.75, 0, 0, 0, 0, 1]);
		expect(particleShape(p, [0, 0], t, [0, 0, 10]).colour[3]).toBe(0);
		p[3] = 0.25;
		expect(particleShape(p, [0, 0], t, [0, 0, 10]).colour[3]).toBeCloseTo(0.5, 6);
	});
});

describe("drawing helpers", () => {
	it("index two triangles a quad", () => {
		expect(Array.from(quadIndices(2))).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
	});
	it("pick a flipbook's frame by its mode", () => {
		expect(flipbookFrame(0, 4, 0, 5.5, 0)).toBe(1);
		expect(flipbookFrame(1, 4, 0.6, 0, 0)).toBe(2);
		// PingPong over four frames: 0 1 2 3 2 1 0 ...
		expect([0, 1, 2, 3, 4, 5, 6].map((r) => flipbookFrame(2, 4, 0, r, 0))).toEqual([
			0, 1, 2, 3, 2, 1, 0,
		]);
		const random = flipbookFrame(3, 16, 0, 3, 9);
		expect(random).toBeGreaterThanOrEqual(0);
		expect(random).toBeLessThan(16);
	});
});

// -- read from a place --------------------------------------------------------

function inst(
	className: string,
	props: Record<string, [PropType, unknown]>,
	children: RbxInstance[] = [],
): RbxInstance {
	const made: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		props: new Map<string, Prop>([
			["Name", { type: "String", value: utf8.encode(className) }],
			...Object.entries(props).map(([k, [type, value]]): [string, Prop] => [k, { type, value }]),
		]),
		service: false,
	};
	for (const child of children) child.parent = made;
	return made;
}

const at = (position: number[], rotation = IDENTITY): [PropType, unknown] => [
	"CFrame",
	{ position, rotation },
];

/** A place of `children` in Workspace, written as Studio's binary and read back. */
function placeOf(...children: RbxInstance[]): RbxInstance {
	const workspace = inst("Workspace", {}, children);
	const instances: RbxInstance[] = [];
	const all = (i: RbxInstance) => {
		instances.push(i);
		for (const c of i.children) all(c);
	};
	all(workspace);
	const bytes = writeBinaryPlace({
		format: "binary",
		roots: [workspace],
		instances,
		undecoded: new Map(),
	});
	const read = readRbx(bytes);
	const ws = read.roots.find((r) => r.className === "Workspace");
	if (!ws) throw new Error("no Workspace");
	return ws;
}

describe("a place's effects", () => {
	const beamProps = (
		a0: RbxInstance,
		a1: RbxInstance,
		over: Record<string, [PropType, unknown]> = {},
	) => ({
		Attachment0: ["Ref", a0] as [PropType, unknown],
		Attachment1: ["Ref", a1] as [PropType, unknown],
		Width0: ["Float32", 2] as [PropType, unknown],
		Width1: ["Float32", 3] as [PropType, unknown],
		CurveSize0: ["Float32", 1] as [PropType, unknown],
		CurveSize1: ["Float32", 0] as [PropType, unknown],
		Segments: ["Int32", 6] as [PropType, unknown],
		Texture: ["String", utf8.encode("rbxassetid://123")] as [PropType, unknown],
		Transparency: [
			"NumberSequence",
			[
				[0, 0, 0],
				[1, 0.5, 0],
			],
		] as [PropType, unknown],
		Color: [
			"ColorSequence",
			[
				[0, 1, 0, 0, 0],
				[1, 0, 0, 1, 0],
			],
		] as [PropType, unknown],
		Enabled: ["Bool", true] as [PropType, unknown],
		...over,
	});

	it("are read with their attachments' world frames and their sequences", () => {
		const a0 = inst("Attachment", { CFrame: at([0, 1, 0]) });
		const a1 = inst("Attachment", { CFrame: at([2, 0, 0], QUARTER_Y) });
		const post = inst("Part", { CFrame: at([10, 0, 0], QUARTER_Y), size: ["Vector3", [1, 4, 1]] }, [
			a0,
			a1,
		]);
		const beam = inst("Beam", beamProps(a0, a1));
		post.children.push(beam);
		beam.parent = post;
		const workspace = placeOf(post);
		const ids = new Map<RbxInstance, number>();
		let next = 0;
		const scene = buildPlaceScene(workspace, (i) => {
			if (!ids.has(i)) ids.set(i, next++);
			return ids.get(i);
		});
		const [read] = scene.effects?.beams ?? [];
		expect(read).toBeDefined();
		close(read.from.position, [10, 1, 0]);
		// The part's quarter turn: its X runs down world -Z.
		close(read.to.position, [10, 0, -2]);
		// Two quarter turns: a half turn about Y.
		close(read.to.rotation, [-1, 0, 0, 0, 1, 0, 0, 0, -1]);
		expect(read.width0).toBe(2);
		expect(read.segments).toBe(6);
		expect(read.texture).toBe("123");
		expect(read.transparency[1][1]).toBeCloseTo(0.5);
		expect(read.color[1].slice(1, 4)).toEqual([0, 0, 1]);
		expect(effectTextures(scene.effects)).toEqual(["123"]);
	});

	it("leave out what is off, wholly see-through or without its attachments", () => {
		const a0 = inst("Attachment", { CFrame: at([0, 1, 0]) });
		const a1 = inst("Attachment", { CFrame: at([0, -1, 0]) });
		const off = inst("Beam", beamProps(a0, a1, { Enabled: ["Bool", false] }));
		const clear = inst(
			"Beam",
			beamProps(a0, a1, {
				Transparency: [
					"NumberSequence",
					[
						[0, 1, 0],
						[1, 1, 0],
					],
				],
			}),
		);
		const loose = inst("Beam", beamProps(a0, a1, { Attachment1: ["Ref", null] }));
		const emitterOff = inst("ParticleEmitter", { Enabled: ["Bool", false], Rate: ["Float32", 5] });
		const part = inst("Part", { CFrame: at([0, 0, 0]), size: ["Vector3", [2, 2, 2]] }, [
			a0,
			a1,
			off,
			clear,
			loose,
			emitterOff,
		]);
		let n = 0;
		const scene = buildPlaceScene(placeOf(part), () => n++);
		expect(scene.effects).toBeUndefined();
	});

	it("read an emitter in a part from its box, and one in an Attachment from its point", () => {
		const point = inst("Attachment", { CFrame: at([0, 2, 0]) });
		const fromPoint = inst("ParticleEmitter", {
			Rate: ["Float32", 12],
			Lifetime: ["NumberRange", [1, 3]],
			Speed: ["NumberRange", [2, 4]],
			SpreadAngle: ["Vector2", [10, 20]],
			EmissionDirection: ["Enum", 4],
			Texture: ["String", utf8.encode("http://www.roblox.com/asset/?id=77")],
			Size: [
				"NumberSequence",
				[
					[0, 1, 0.5],
					[1, 2, 0],
				],
			],
		});
		point.children.push(fromPoint);
		fromPoint.parent = point;
		// A binary file keeps every property of a class for each instance: these are given theirs.
		const fromBox = inst("ParticleEmitter", {
			Rate: ["Float32", 3],
			Lifetime: ["NumberRange", [2, 2]],
			Shape: ["Enum", 1],
		});
		const part = inst("Part", { CFrame: at([5, 0, 0]), size: ["Vector3", [2, 4, 6]] }, [
			point,
			fromBox,
		]);
		let n = 0;
		const scene = buildPlaceScene(placeOf(part), () => n++);
		const [first, second] = scene.effects?.emitters ?? [];
		expect(first.box).toBeUndefined();
		close(first.frame.position, [5, 2, 0]);
		expect(first.lifetime).toEqual([1, 3]);
		expect(first.speed).toEqual([2, 4]);
		expect(first.spread).toEqual([10, 20]);
		expect(first.direction).toBe(4);
		expect(first.texture).toBe("77");
		expect(first.size[0][2]).toBeCloseTo(0.5);
		expect(second.box).toEqual([2, 4, 6]);
		expect(second.shape).toBe(1);
		expect(second.rate).toBe(3);
	});
});

describe("particles' drawing order", () => {
	it("puts the farthest first by one number each, and gives each index back", () => {
		const away = [12.5, -3, 400, 12.5, 0, 1e-4];
		const keys = Float64Array.from(away.map((a, i) => sortKey(a, i))).sort();
		const order = Array.from(keys, keyIndex);
		expect(order).toEqual([2, 0, 3, 5, 4, 1]);
		expect(keyIndex(sortKey(-123456.789, 2 ** 21 - 1))).toBe(2 ** 21 - 1);
		expect(keyIndex(sortKey(Number.NaN, 7))).toBe(7);
	});
});

describe("a particle's looks, worked out by the shaders", () => {
	/**
	 * particleShape (vsParticle's arithmetic) against what EffectsSim worked
	 * out for each particle until canary.204, as it did it: numberAt for Size,
	 * Transparency and Squash, colourAt, flipbookFrame and ZOffset.
	 */
	it("are what the simulation worked out for each particle before", () => {
		const random = seeded(11);
		const seq = (n: number, lo: number, hi: number) => {
			const times = Array.from({ length: n }, () => random()).sort((a, b) => a - b);
			if (n > 0) {
				times[0] = 0;
				times[n - 1] = 1;
			}
			return times.map(
				(t) => [t, lo + (hi - lo) * random(), random() * 0.5] as [number, number, number],
			);
		};
		const colours = (n: number): SceneEmitter["color"] =>
			Array.from({ length: n }, (_, i) => [
				n === 1 ? 0 : i / (n - 1),
				random(),
				random(),
				random(),
				0,
			]);
		for (let trial = 0; trial < 300; trial++) {
			const layout = trial % 3 === 0 ? 2 : 0;
			const def = emitter({
				size: seq(1 + Math.floor(random() * 4), -0.5, 3),
				transparency: seq(1 + Math.floor(random() * 4), -0.2, 1.2),
				squash: seq(1 + Math.floor(random() * 3), -2, 2),
				color: colours(1 + Math.floor(random() * 4)),
				zOffset: trial % 4 === 0 ? random() * 4 - 1 : 0,
				orientation: trial % 4,
				flipbook: {
					layout,
					columns: 4,
					rows: 4,
					mode: trial % 4,
					framerate: [5, 5],
					startRandom: true,
				},
			});
			const table = emitterTable([emitter(), def]);
			const life = 0.5 + random() * 3;
			const age = random() * life;
			const p = new Float32Array(PARTICLE_INSTANCE);
			const pos = [random() * 10, random() * 10, random() * 10];
			const picks = [random() * 2 - 1, random() * 2 - 1, random() * 30, random()];
			p.set([...pos, age, 0, 1, 0, 0, life, ...picks]);
			const eye = [3, 20, 40];
			const slot = Math.floor(random() * 500);
			const shape = particleShape(p, [1, slot], table, eye);
			// As EffectsSim laid it out (in doubles; the instance holds floats).
			const f32 = (x: number) => Math.fround(x);
			const t = Math.min(1, f32(age) / f32(life));
			const alpha = 1 - Math.max(0, Math.min(1, numberAt(def.transparency, t, f32(picks[1]))));
			const size = Math.max(0, numberAt(def.size, t, f32(picks[0])));
			if (alpha < 0.5 / 255 || size <= 0) {
				expect(shape.colour[3]).toBe(0);
				continue;
			}
			const squash = numberAt(def.squash, t);
			close(
				shape.squash,
				squash >= 0 ? [1 / (1 + squash), 1 + squash] : [1 - squash, 1 / (1 - squash)],
			);
			// Size is the half width, as Studio draws it.
			let half = size;
			let centre = pos.map(f32);
			if (def.zOffset !== 0) {
				const to = eye.map((v, k) => v - centre[k]);
				const dist = Math.hypot(...to) || 1;
				const z = Math.min(def.zOffset, dist - 0.05);
				centre = centre.map((v, k) => v + (to[k] / dist) * z);
				half *= (dist - z) / dist;
			}
			close(shape.centre, centre);
			expect(shape.half).toBeCloseTo(half, 4);
			close(shape.colour, [...colourAt(def.color, t), alpha]);
			if (layout > 0) {
				const fr = flipbookFrame(
					def.flipbook.mode,
					16,
					t,
					f32(age) * f32(picks[2]) + f32(picks[3]) * 16,
					slot,
				);
				close(shape.rect, [(fr % 4) / 4, Math.floor(fr / 4) / 4, 0.25, 0.25]);
			} else close(shape.rect, [0, 0, 1, 1]);
			close(shape.look, [def.lightEmission, def.lightInfluence, def.brightness, def.orientation]);
		}
	});
});

describe("a gradient or a curve dragged in Properties", () => {
	const place = (keys: NumberKeypoint[]) => ({
		beams: [],
		emitters: [{ ...emitter(), size: keys }],
	});
	const flatKeys = (v: number): NumberKeypoint[] => [
		[0, v, 0],
		[1, v, 0],
	];
	it("is worn by the particles in the air, which carry on", () => {
		const view = { eye: [0, 5, 30], at: [0, 5, 0], aspect: 1, fov: 1 };
		const show = { beams: true, particles: true };
		const run = (sim: EffectsSim, from: number) =>
			sim.frame(view, from, show, () => true).particles;
		const [sim, still] = [new EffectsSim(place(flatKeys(1))), new EffectsSim(place(flatKeys(1)))];
		for (const s of [sim, still]) run(s, 0);
		expect(
			sim.retune(
				withSequence(place(flatKeys(1)), {
					ids: [emitter().id],
					property: "Size",
					keys: flatKeys(4),
				}),
			),
		).toBe(true);
		expect(run(sim, 0.05)).toBe(run(still, 0.05));
		expect([...sim.table]).toEqual([...emitterTable(place(flatKeys(4)).emitters)]);
	});

	it("is not taken where anything else changed", () => {
		const sim = new EffectsSim(place(flatKeys(1)));
		const other = place(flatKeys(1));
		other.emitters[0].rate += 1;
		expect(sim.retune(other)).toBe(false);
		expect(sim.retune({ beams: [], emitters: [] })).toBe(false);
	});

	it("is only on the instances picked, by a property they are drawn by", () => {
		const was = place(flatKeys(1));
		const on = (ids: number[], property: string) =>
			withSequence(was, { ids, property, keys: flatKeys(2) });
		expect(on([was.emitters[0].id + 1], "Size")).toBe(was);
		expect(on([was.emitters[0].id], "WidthScale")).toBe(was);
		expect(on([was.emitters[0].id], "Size")?.emitters[0].size).toEqual(flatKeys(2));
	});
});
