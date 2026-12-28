/** The 3D view with no perspective: what is drawn, what a ray through it meets, and the way back. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../src/app/actions/list.js";
import { heard, keysOf } from "../src/app/actions/keys.js";
import { ACTIONS } from "../src/app/actions/list.js";
import { TURNS, type TurnKey } from "../src/app/actions/place.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { aheadOf, offOf, shareOf, standBack } from "../src/core/sketches/stood.js";
import type { ViewportPlace } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { rayHit } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { screenPoint, type ViewShot } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import {
	CASCADE_MAP,
	type Camera,
	cameraKey,
	cascadeBlock,
	depthStuds,
	logFarOf,
	viewProjection,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { AirHand, ends, offBy, placeView } from "./airhand.js";
import { type Box, camera, held, hostOf } from "./shapeshand.js";

type V = readonly number[];
const [W, H] = [1200, 800];
/** Where a matrix puts a point: pixels, its depth, and its w. */
function drawn(m: Float32Array, p: V) {
	const row = (r: number) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
	const w = row(3);
	return {
		x: ((row(0) / w + 1) / 2) * W,
		y: ((1 - row(1) / w) / 2) * H,
		deep: row(2) / w,
		w,
	};
}

/** Parts square to the world, as a scene has them. */
function placeOf(boxes: readonly { at: V; size: V }[]): ViewportPlace {
	const none = { data: new Float32Array(0), count: 0 };
	const data = new Float32Array(boxes.length * SCENE_STRIDE);
	const words = new Uint32Array(data.buffer);
	boxes.forEach(({ at, size }, i) => {
		const o = i * SCENE_STRIDE;
		for (let a = 0; a < 3; a++) data[o + a * 4] = size[a];
		data.set(at, o + 9);
		words[o + 12] = 0xffffffff;
		words[o + 13] = i;
	});
	const all = () => Object.fromEntries(SCENE_KINDS.map((kind) => [kind, none]));
	return {
		kinds: { ...all(), block: { data, count: boxes.length } },
		translucent: all(),
		centre: [0, 0, 0],
		radius: 900,
	} as unknown as ViewportPlace;
}

interface Inside {
	cam: { target: number[]; yaw: number; pitch: number; dist: number };
	view: unknown;
	canvas: unknown;
	place: ViewportPlace;
	selection: number[];
	state: object;
	getState(): { ortho: boolean };
	camera(): Camera;
	eye(): number[];
	rayAt(x: number, y: number, box: { width: number; height: number }): number[];
	shot(box: { width: number; height: number }): ViewShot;
	cameraPose(): object;
	zoomTo(factor: number, x: number, y: number, begins: boolean): void;
	pan(dx: number, dy: number): void;
	orbit(dx: number, dy: number): void;
	look(dx: number, dy: number): void;
	fitAll(): void;
	frameSelection(): void;
	turnView(turn: TurnKey): void;
	setOrtho(on: boolean): void;
	keys(): { first(): void; down(e: unknown): void };
	redraw(): void;
	boxRound(): Float32Array;
}
const box = { width: W, height: H };

beforeEach(() => {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("devicePixelRatio", 1);
	vi.stubGlobal("matchMedia", (query: string) => ({ matches: /reduce/.test(query) }));
	vi.stubGlobal("document", {
		addEventListener: () => undefined,
		querySelector: () => null,
		documentElement: { dataset: { motion: "reduced" } },
	});
});
afterEach(() => {
	standBack(0, 0);
	vi.unstubAllGlobals();
});

const BOXES = [
	{ at: [0, 4, 0], size: [8, 8, 8] },
	{ at: [30, 2, -40], size: [4, 4, 4] },
	{ at: [-26, 10, 35], size: [0.3, 0.3, 0.3] },
	{ at: [6, 1, 500], size: [2, 2, 2] },
	{ at: [-3, 40, -700], size: [6, 1, 6] },
];
function set(yaw = 0.7, pitch = 0.4, dist = 80): Inside {
	const c = new ViewportController(() => undefined) as unknown as Inside;
	c.redraw = () => undefined;
	c.view = { setOverlay: () => undefined };
	c.canvas = {
		clientWidth: W,
		clientHeight: H,
		getBoundingClientRect: () => ({ left: 0, top: 0, ...box }),
	};
	c.place = placeOf(BOXES);
	Object.assign(c.cam, { target: [2, 5, -3], yaw, pitch, dist });
	return c;
}
const matrix = (c: Inside) => viewProjection(c.camera(), W / H, true, true);

describe("what is drawn", () => {
	const ways: [number, number][] = [
		[Math.PI, 0],
		[Math.PI / 2, 0],
		[0, Math.PI / 2 - 0.001],
		[0.7, 0.4],
		[-2, -0.6],
	];
	it("has a box's parallel edges parallel, in either renderer's depth", () => {
		const corner = (x: number, y: number, z: number) => [x * 40, y * 30, z * 200];
		for (const [yaw, pitch] of ways)
			for (const reversed of [true, false]) {
				const c = set(yaw, pitch);
				const slopes = () => {
					const m = viewProjection(c.camera(), W / H, reversed, reversed);
					return ([0, 1, 2] as const).map((along) =>
						[0, 1, 2, 3].map((k) => {
							const at = [k & 1, k >> 1];
							const end = (s: number) => {
								const p = [...at];
								p.splice(along, 0, s);
								return drawn(m, corner(p[0], p[1], p[2]));
							};
							const [a, b] = [end(0), end(1)];
							return [b.x - a.x, b.y - a.y];
						}),
					);
				};
				c.setOrtho(true);
				for (const edges of slopes())
					for (const [dx, dy] of edges) {
						expect(dx).toBeCloseTo(edges[0][0], 1);
						expect(dy).toBeCloseTo(edges[0][1], 1);
					}
				// Which with perspective they are not.
				c.setOrtho(false);
				const far = slopes().some((edges) => Math.abs(edges[0][0] - edges[3][0]) > 5);
				expect(far).toBe(true);
			}
	});

	it("keeps the size of what is in the middle, and that as far off as it", () => {
		const c = set();
		const { yaw, pitch, target } = c.cam;
		const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
		const back = [
			Math.cos(pitch) * Math.sin(yaw),
			Math.sin(pitch),
			Math.cos(pitch) * Math.cos(yaw),
		];
		const beside = target.map((v, a) => v + right[a] * 12);
		const behind = beside.map((v, a) => v - back[a] * 60);
		const was = drawn(matrix(c), beside);
		c.setOrtho(true);
		const now = drawn(matrix(c), beside);
		expect(now.x).toBeCloseTo(was.x, 2);
		expect(now.y).toBeCloseTo(was.y, 2);
		expect(drawn(matrix(c), target).x).toBeCloseTo(W / 2, 2);
		// What is behind it is no smaller.
		expect(drawn(matrix(c), behind).x).toBeCloseTo(now.x, 2);
	});

	it("shows what the camera has before it, level ground to the foot of the picture, and tells near from far", () => {
		const c = set(0.7, 0.3);
		c.setOrtho(true);
		const camera = c.camera();
		const m = matrix(c);
		const eye = camera.eye;
		const way = camera.at.map((v, a) => (v - eye[a]) / c.cam.dist);
		const deeps: number[] = [];
		for (let t = camera.near + 0.5; t <= 800; t += 0.5) {
			const { deep } = drawn(
				m,
				eye.map((v, a) => v + way[a] * t),
			);
			expect(deep).toBeGreaterThan(0);
			expect(deep).toBeLessThan(1);
			expect(depthStuds(camera)(deep)).toBeCloseTo(t, 1);
			deeps.push(deep);
		}
		for (let i = 1; i < deeps.length; i++) expect(deeps[i]).toBeLessThan(deeps[i - 1]);
		// The ground that is looked at, where the lowest pixels are.
		for (const pitch of [0.18, 0.3, 0.8, 1.5]) {
			c.cam.pitch = pitch;
			const [from, ray] = [c.eye(), c.rayAt(W / 2, H, box)];
			const t = (c.cam.target[1] - from[1]) / ray[1];
			const { deep } = drawn(
				matrix(c),
				from.map((v, a) => v + ray[a] * t),
			);
			expect(deep, `${pitch}`).toBeLessThan(1);
		}
		// And level, nothing that is behind the camera is before all else.
		c.cam.pitch = 0;
		expect(c.camera().near).toBeCloseTo(0, 6);
		c.cam.pitch = 0.3;
		expect(depthStuds(camera)(0)).toBe(Number.POSITIVE_INFINITY);
		// Where depth cannot be reversed the shaders are told to write it as it is.
		expect(logFarOf(camera)).toBe(-1);
		expect(depthStuds(camera, false)(1)).toBe(Number.POSITIVE_INFINITY);
		expect(depthStuds(camera, false)(0)).toBeCloseTo(camera.near, 6);
	});

	it("has the sun's shadows over all that is seen near by, on any side of the eye", () => {
		const c = set();
		c.setOrtho(true);
		const camera = c.camera();
		const fits: { x: number; y: number; radius: number }[] = [];
		cascadeBlock(
			camera,
			W / H,
			[0.3, 0.8, 0.5],
			{ min: [-900, -50, -900], max: [900, 300, 900] },
			0.2,
			true,
			true,
			undefined,
			CASCADE_MAP,
			fits as never,
		);
		const back = [0.3, 0.8, 0.5].map((v) => v / Math.hypot(0.3, 0.8, 0.5));
		const x = [back[2], 0, -back[0]].map((v) => v / Math.hypot(back[2], back[0]));
		const y = [
			back[1] * x[2] - back[2] * x[1],
			back[2] * x[0] - back[0] * x[2],
			back[0] * x[1] - back[1] * x[0],
		];
		const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
		for (const [k, far] of [64, 256].entries())
			for (let i = 0; i < 60; i++) {
				const dir = [Math.sin(i * 1.7), Math.cos(i * 2.3), Math.sin(i * 0.9 + 1)];
				const by = far / Math.hypot(...dir);
				const p = camera.eye.map((v, a) => v + dir[a] * by);
				expect(Math.abs(dot(p, x) - fits[k].x)).toBeLessThan(fits[k].radius);
				expect(Math.abs(dot(p, y) - fits[k].y)).toBeLessThan(fits[k].radius);
			}
	});
});

describe("what a ray meets", () => {
	it("is what is drawn there, with perspective and without", () => {
		for (const ortho of [false, true])
			for (const [yaw, pitch, dist] of [
				[0.7, 0.4, 80],
				[Math.PI, 0, 12],
				[0, 1.5, 400],
			]) {
				const c = set(yaw, pitch, dist);
				c.setOrtho(ortho);
				const m = matrix(c);
				BOXES.forEach(({ at, size }, i) => {
					const { x, y, w, deep } = drawn(m, at);
					if (!ortho && w < 1) return;
					// Behind the camera it is neither drawn nor met.
					if (ortho && deep > 1) {
						const past = c.rayAt(x, y, box);
						expect(rayHit(placeOf([{ at, size }]), c.eye(), past)).toBeNull();
						return;
					}
					// The page's own idea of where it is, which picks, boxes and handles go by.
					const by = screenPoint(c.shot(box), at) as [number, number];
					if (Math.abs(x - W / 2) < W && Math.abs(y - H / 2) < H) {
						expect(Math.abs(by[0] - x), `${i}`).toBeLessThan(0.12);
						expect(Math.abs(by[1] - y), `${i}`).toBeLessThan(0.12);
					}
					const only = placeOf([{ at, size }]);
					const hit = rayHit(only, c.eye(), c.rayAt(x, y, box));
					// A part no larger than a pixel may be a pixel aside.
					if (size[0] * (W / dist) > 4) expect(hit, `${i} ${ortho} ${dist}`).not.toBeNull();
					if (!hit) return;
					const [eye, ray] = [c.eye(), c.rayAt(x, y, box)];
					const p = eye.map((v, a) => v + ray[a] * hit.t);
					for (let a = 0; a < 3; a++)
						expect(Math.abs(p[a] - at[a])).toBeLessThan(size[a] / 2 + 1e-3);
				});
			}
	});

	it("is a face to a hundred-thousandth of a stud, for all that the eye is far", () => {
		const c = set(0, 0, 50);
		c.cam.target = [0, 0, 0];
		c.setOrtho(true);
		const only = placeOf([{ at: [0, 0, 0], size: [0.05, 0.05, 0.05] }]);
		const hit = rayHit(only, c.eye(), c.rayAt(W / 2, H / 2, box));
		expect(aheadOf(hit?.t ?? 0)).toBeCloseTo(50 - 0.025, 5);
		expect(hit?.normal).toEqual([0, 0, 1]);
	});

	it("says how far off a thing is from the camera, and all as large as at the middle", () => {
		const c = set(0, 0, 50);
		c.setOrtho(true);
		const far = c.eye()[2] - 20;
		expect(aheadOf(far)).toBeCloseTo(50 - 3 - 20, 6);
		expect(offOf(far)).toBe(50);
		expect(far - shareOf(far, 0.9)).toBeCloseTo(5, 6);
		c.setOrtho(false);
		c.eye();
		expect([aheadOf(20), offOf(20), shareOf(20, 0.9)]).toEqual([20, 20, 18]);
	});
});

describe("there and back", () => {
	it("is the very view one had", () => {
		const c = set();
		const was = {
			cam: structuredClone(c.cam),
			camera: structuredClone(c.camera()),
			pose: c.cameraPose(),
			vp: Array.from(matrix(c)),
			ray: c.rayAt(100, 700, box),
		};
		c.setOrtho(true);
		expect(c.cam).toEqual(was.cam);
		expect(c.cameraPose()).toEqual(was.pose);
		expect(cameraKey(c.camera())).not.toBe(cameraKey(was.camera));
		c.setOrtho(false);
		expect(c.cam).toEqual(was.cam);
		expect(c.camera()).toEqual(was.camera);
		expect(Array.from(matrix(c))).toEqual(was.vp);
		expect(c.rayAt(100, 700, box)).toEqual(was.ray);
		expect(c.camera()).not.toHaveProperty("ortho");
	});

	it("is on Num 5 alone: a side, a step, Focus, Fit All and a hand keep whichever is on", () => {
		const press = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
		expect(heard({ ...press, key: "5", code: "Numpad5" }, TURNS)).toBe("ortho");
		expect(ACTIONS.filter((one) => keysOf(one).includes("Num 5"))).toEqual([TURNS.ortho]);
		for (const on of [false, true]) {
			const c = set();
			c.setOrtho(on);
			for (const turn of Object.keys(TURNS) as TurnKey[]) {
				if (turn === "ortho") continue;
				c.turnView(turn);
				expect(c.getState().ortho, turn).toBe(on);
			}
			c.orbit(5, 5);
			c.look(5, 5);
			c.pan(5, 5);
			c.fitAll();
			c.selection = [0];
			c.frameSelection();
			expect(c.getState().ortho).toBe(on);
			const keys = c.keys();
			keys.first();
			const e = { ...press, key: "5", code: "Numpad5", target: null, repeat: false };
			keys.down({ ...e, defaultPrevented: false, preventDefault: () => undefined });
			expect(c.getState().ortho).toBe(!on);
		}
	});
});

describe("what is drawn by hand", () => {
	/** Houses drawn from the front and gone on with from another side, both with no perspective: how far off their lines are. */
	it("has a house's lines in space where they are meant, from every side", () => {
		const [wide, high, top, deep] = [6, 8, 12, 10];
		const at: Record<string, Vec> = {
			left: [-wide, 0, 0],
			right: [wide, 0, 0],
			eaveLeft: [-wide, high, 0],
			eaveRight: [wide, high, 0],
			ridge: [0, top, 0],
			back: [wide, 0, -deep],
			eaveBack: [wide, high, -deep],
			ridgeBack: [0, top, -deep],
		};
		const front = ["left right", "left eaveLeft", "right eaveRight", "eaveLeft eaveRight"];
		const roof = ["eaveLeft ridge", "eaveRight ridge"];
		const side = ["eaveRight eaveBack", "right back", "back eaveBack", "ridge ridgeBack"];
		for (const from of [
			[26, 9, 24],
			[20, 12, 28],
			[28, 5, 18],
		] as Vec[]) {
			const hand = new AirHand().from(placeView([2, 7, 34], [0, 6, 0], [], true));
			const drawn: Record<string, Vec> = {};
			const draw = (one: string) => {
				const [a, b] = one.split(" ");
				const line = hand.line(drawn[a] ?? at[a], drawn[b] ?? at[b]);
				const [p, q] = ends(line);
				drawn[a] ??= p;
				drawn[b] ??= q;
				expect(offBy(line, at[a], at[b]), one).toBeLessThan(2);
			};
			[...front, ...roof].forEach(draw);
			hand.from(placeView(from, [0, 5, -4], [], true));
			side.forEach(draw);
			// They are kept as any others are: a file takes no place for one that is further.
			for (const { lies } of hand.lines)
				for (const v of lies?.eye ?? []) expect(Math.abs(v)).toBeLessThan(1e7);
		}
	});

	it("lies in Sculpt on what is under the hand, or in the air as far off as what is looked at", () => {
		const see = camera([0, 20, 40], [0, 5, 0], true);
		const wall = { p: [0, 5, 0], s: [30, 10, 1] } as const;
		const across = Array.from({ length: 30 }, (_, i): [number, number] => {
			const [x, y] = see.page([-10 + (i * 20) / 29, 6, 0.5]);
			return [x, y];
		});
		const drawn = (boxes: Box[]) => {
			const path = held(hostOf(boxes, see), across, { still: false }).path(true);
			if (path?.type !== "path") throw new Error("nothing drawn");
			return path.pts.map(({ p }) => p);
		};
		for (const p of drawn([{ p: [...wall.p], s: [...wall.s] }])) {
			expect(Math.abs(p[2] - 0.5)).toBeLessThan(0.3);
			expect(Math.abs(p[1] - 6)).toBeLessThan(0.3);
		}
		for (const p of drawn([])) {
			const [x, y] = see.page(p);
			expect(Math.abs(y - across[0][1])).toBeLessThan(2);
			expect(x).toBeGreaterThan(across[0][0] - 2);
			expect(Math.abs(p[1] - 5)).toBeLessThan(12);
		}
	});
});

describe("a hand", () => {
	it("zooms with what is under the pointer kept there, at any depth, and nothing in the way", () => {
		const c = set();
		c.setOrtho(true);
		const p = BOXES[1].at;
		const was = drawn(matrix(c), p);
		c.zoomTo(0.5, was.x, was.y, true);
		const now = drawn(matrix(c), p);
		expect(c.cam.dist).toBe(40);
		expect(Math.abs(now.x - was.x)).toBeLessThan(0.1);
		expect(Math.abs(now.y - was.y)).toBeLessThan(0.1);
	});

	it("comes nearer with what is seen there never cut away", () => {
		const c = set(0, 0, 60);
		c.cam.target = [0, 4, 0];
		c.setOrtho(true);
		const front = [0, 4, 4];
		for (let i = 0; i < 20; i++) c.zoomTo(0.8, W / 2, H / 2, i === 0);
		expect(c.cam.dist).toBeLessThan(1);
		expect(drawn(matrix(c), front).deep).toBeLessThan(1);
		expect(rayHit(c.place, c.eye(), c.rayAt(W / 2, H / 2, box))?.id).toBe(0);
	});

	it("has nothing that stands behind the camera before what is looked at, from above too", () => {
		const c = set(0, 0.3, 60);
		c.cam.target = [0, 4, 0];
		// A wall behind the camera, over the way there.
		c.place = placeOf([BOXES[0], { at: [0, 40, 110], size: [300, 160, 6] }]);
		c.setOrtho(true);
		expect(c.camera().near).toBeLessThan(-10);
		for (const y of [250, 400, 550])
			expect(rayHit(c.place, c.eye(), c.rayAt(W / 2, y, box))?.id).not.toBe(1);
	});

	it("looks round what is in the middle, which stays there", () => {
		const c = set();
		c.setOrtho(true);
		const target = [...c.cam.target];
		c.look(40, 10);
		expect(c.cam.target).toEqual(target);
		expect(c.cam.yaw).not.toBe(0.7);
	});
});
