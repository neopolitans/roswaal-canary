/**
 * The place editor's handles: the drag math (snapping, the pointer's ray
 * on an axis, a ring's angle and its snap, a side's size kept in bounds),
 * what a press meets, the parts picked keeping their places to each other,
 * and the controller's handle drags, each let go as one change.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { grouped } from "../src/app/placeHistory.js";
import {
	type PlaceEdit,
	type PlaceMove,
	ViewportController,
} from "../src/extensions/placeEditor/app/viewport/controller.js";
import { moved, rowMoved } from "../src/extensions/placeEditor/app/viewport/drag.js";
import {
	alongAxis,
	EDGE_ON,
	type HandleFrame,
	handleAt,
	handleShapes,
	MAX_SIZE,
	MIN_SIZE,
	MOUSE_REACH,
	resized,
	ringAngle,
	ringFacing,
	screenAngle,
	slide,
	snapAngle,
	snapStep,
	stretch,
	TOUCH_REACH,
	tidy,
	turnAbout,
	turnMatrix,
	unwrapAngle,
} from "../src/extensions/placeEditor/app/viewport/handleDrag.js";
import { screenPoint, type ViewShot } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

const near = (a: ArrayLike<number>, b: ArrayLike<number>, places = 6) =>
	expect(Array.from(a, (v) => Number(v.toFixed(places)) + 0)).toEqual(
		Array.from(b, (v) => Number(v.toFixed(places)) + 0),
	);

describe("snapping", () => {
	it("keeps a distance to whole steps, and leaves it with no step", () => {
		expect(snapStep(5.9, 4)).toBe(4);
		expect(snapStep(6.1, 4)).toBe(8);
		expect(snapStep(-6.1, 4)).toBe(-8);
		expect(snapStep(-1.9, 4)).toBe(0);
		expect(Object.is(snapStep(-1.9, 4), -0)).toBe(false);
		expect(snapStep(5.9, 0)).toBe(5.9);
	});

	it("keeps a turn to whole steps of degrees", () => {
		const deg = (r: number) => (r * 180) / Math.PI;
		expect(deg(snapAngle((44 * Math.PI) / 180, 15))).toBeCloseTo(45);
		expect(deg(snapAngle((-97 * Math.PI) / 180, 90))).toBeCloseTo(-90);
		expect(deg(snapAngle((7 * Math.PI) / 180, 0))).toBeCloseTo(7);
	});
});

describe("the pointer on an axis", () => {
	it("finds the point on the axis nearest the ray", () => {
		// From above and behind, looking at (3, 0, 0) on the X axis.
		const eye = [0, 10, -20];
		const dir = [3, -10, 20];
		expect(alongAxis(eye, dir, [0, 0, 0], [1, 0, 0])).toBeCloseTo(3);
		// The same line read from another origin and the other way.
		expect(alongAxis(eye, dir, [5, 0, 0], [-1, 0, 0])).toBeCloseTo(2);
	});

	it("passes over an axis that runs at the camera", () => {
		expect(alongAxis([0, 0, -20], [0, 0.01, 1], [0, 0, 0], [0, 0, 1])).toBeNull();
	});

	it("reads the angle round a ring, counting on past half a turn", () => {
		const eye = [0, 20, 0];
		const at = (x: number, z: number) => ringAngle(eye, [x, -20, z], [0, 0, 0], [0, 1, 0]);
		const a = at(1, 0) as number;
		const b = at(0, -1) as number;
		// A quarter turn about +Y takes +X to -Z.
		expect(unwrapAngle(a, b) - a).toBeCloseTo(Math.PI / 2);
		let total = a;
		for (const [x, z] of [
			[0, -1],
			[-1, 0],
			[0, 1],
			[1, 0],
		])
			total = unwrapAngle(total, at(x, z) as number);
		expect(total - a).toBeCloseTo(2 * Math.PI);
		// Edge on, the plane is not met.
		expect(ringAngle([0, 0, -20], [0, 0, 1], [0, 0, 0], [0, 1, 0])).toBeNull();
	});

	it("reads a ring near edge on by its angle on screen, turning the ring's way", () => {
		expect(Math.abs(ringFacing([0, 0, -20], [0, 0, 0], [0, 1, 0]))).toBeLessThan(EDGE_ON);
		expect(ringFacing([0, 20, 0], [0, 0, 0], [0, 1, 0])).toBeCloseTo(1);
		// Anticlockwise on screen, from right of the middle to above it: a quarter turn.
		const facing = screenAngle(500, 300, 400, 300, 1);
		expect(screenAngle(400, 200, 400, 300, 1) - facing).toBeCloseTo(Math.PI / 2);
		// The same stroke with the axis facing away turns the other way.
		expect(screenAngle(400, 200, 400, 300, -1) - screenAngle(500, 300, 400, 300, -1)).toBeCloseTo(
			-Math.PI / 2,
		);
	});
});

describe("turns", () => {
	it("turns about the pivot's line, a quarter turn exactly", () => {
		const m = turnAbout([1, 0, 0], [0, 1, 0], Math.PI / 2);
		expect(m.r).toEqual([0, 0, 1, 0, 1, 0, -1, 0, 0]);
		near(moved(m, [2, 0, 0]), [1, 0, -1]);
		near(moved(m, [1, 5, 0]), [1, 5, 0]);
	});

	it("is a rotation: square, and keeping lengths", () => {
		const r = turnMatrix([1, 2, 3], 0.7);
		const v = [0.3, -2, 5];
		const w = [0, 1, 2].map((i) => r[i * 3] * v[0] + r[i * 3 + 1] * v[1] + r[i * 3 + 2] * v[2]);
		expect(Math.hypot(...w)).toBeCloseTo(Math.hypot(...v));
	});
});

describe("a side resized", () => {
	it("grows in whole steps from where it was, half the growth moving its middle", () => {
		expect(resized(4, 5, 4, false)).toEqual({ size: 8, shift: 2 });
		expect(resized(4, 3, 0, false)).toEqual({ size: 7, shift: 1.5 });
	});

	it("grows both sides at once with no shift", () => {
		expect(resized(4, 2, 1, true)).toEqual({ size: 8, shift: 0 });
	});

	it("stops at the smallest size the steps reach, and never below Roblox's least", () => {
		expect(resized(4, -9, 4, false).size).toBe(4);
		expect(resized(6, -10, 4, false).size).toBe(2);
		expect(resized(4, -10, 0, false).size).toBe(MIN_SIZE);
		expect(resized(4, -10, 0, true).size).toBe(MIN_SIZE);
	});

	it("stops at the largest", () => {
		expect(resized(2040, 20, 4, false).size).toBe(2048);
		expect(resized(2040, 20, 0, false).size).toBe(MAX_SIZE);
		expect(resized(2047, 20, 4, false).size).toBe(2047);
	});

	it("stretches a turned part's row along its own axis alone", () => {
		const c = Math.SQRT1_2;
		// A 4 x 2 x 2 part turned 45° about Y, at (10, 5, 0).
		const x = [4 * c, 0, -4 * c];
		const row = [...x, 0, 2, 0, 2 * c, 0, 2 * c, 10, 5, 0];
		const axis = x.map((v) => v / 4);
		const sized = resized(4, 4, 4, false);
		const m = stretch([10, 5, 0], axis, sized.size / 4, sized.shift, 1);
		const out = [...row];
		rowMoved(row, 0, out, 0, m);
		near(
			out.slice(0, 3),
			x.map((v) => v * 2),
		);
		near(out.slice(3, 9), row.slice(3, 9));
		// Its far side out 4 studs, its near side where it was.
		near(out.slice(9, 12), [10 + 2 * axis[0], 5, 2 * axis[2]]);
	});

	it("tidies float32 noise off a value, and leaves a real one", () => {
		expect(tidy(3.9999998)).toBe(4);
		expect(tidy(Math.fround(0.2))).toBe(0.2);
		expect(tidy(0.12345678)).toBe(0.12345678);
	});
});

describe("several parts moved", () => {
	it("keep their places to each other, slid or turned", () => {
		const a = [3, 1, -2];
		const b = [7.5, 4, 9];
		const gap = (m: Parameters<typeof moved>[0]) => {
			const [p, q] = [moved(m, a), moved(m, b)];
			return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
		};
		const was = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
		const s = slide([0, 0, 1], snapStep(5.3, 4));
		near(moved(s, a), [3, 1, 2]);
		near(
			moved(s, b).map((v, i) => v - moved(s, a)[i]),
			b.map((v, i) => v - a[i]),
		);
		expect(gap(turnAbout([5, 2, 3], [0, 1, 0], snapAngle(1, 15)))).toBeCloseTo(was);
	});
});

/** A camera at (0, 0, -20) looking along +Z, on a 800 x 600 view. */
const SHOT: ViewShot = {
	eye: [0, 0, -20],
	forward: [0, 0, 1],
	right: [-1, 0, 0],
	up: [0, 1, 0],
	tan: Math.tan(Math.PI / 6),
	width: 800,
	height: 600,
};
const FRAME: HandleFrame = {
	centre: [0, 0, 0],
	axes: [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
	],
	half: [2, 1, 1],
	k: 20 * 0.016,
};

describe("a press on the handles", () => {
	it("takes the arrow it is on, and nothing well off one", () => {
		const shapes = handleShapes(FRAME, { arrows: "cone", rings: false });
		expect(shapes.arrows).toHaveLength(6);
		expect(shapes.rings).toHaveLength(0);
		const up = shapes.arrows.find((a) => a.axis === 1 && a.sign === 1);
		const [x, y] = screenPoint(SHOT, up?.end ?? []) ?? [0, 0];
		expect(handleAt(SHOT, FRAME, shapes, x, y, MOUSE_REACH)).toEqual({
			kind: "arrow",
			axis: 1,
			sign: 1,
		});
		expect(handleAt(SHOT, FRAME, shapes, 40, 40, TOUCH_REACH)).toBeNull();
	});

	it("reaches further for a finger: 44 pixels across", () => {
		const shapes = handleShapes(FRAME, { arrows: "ball", rings: false });
		const right = shapes.arrows.find((a) => a.axis === 0 && a.sign === 1);
		const [x, y] = screenPoint(SHOT, right?.end ?? []) ?? [0, 0];
		expect(handleAt(SHOT, FRAME, shapes, x, y + 18, MOUSE_REACH)).toBeNull();
		expect(handleAt(SHOT, FRAME, shapes, x, y + 18, TOUCH_REACH)).toMatchObject({
			kind: "arrow",
			axis: 0,
		});
	});

	it("takes a ring anywhere round it", () => {
		const shapes = handleShapes(FRAME, { arrows: null, rings: true });
		const r = shapes.rings[2].radius;
		// The Z ring faces the camera: a circle round the middle.
		const [x, y] = screenPoint(SHOT, [r * Math.cos(2), r * Math.sin(2), 0]) ?? [0, 0];
		expect(handleAt(SHOT, FRAME, shapes, x, y, MOUSE_REACH)).toEqual({ kind: "ring", axis: 2 });
	});
});

describe("a step to undo", () => {
	it("is one, for a resize's two values", () => {
		const step = grouped(
			[
				{
					kind: "property",
					index: 4,
					property: "size",
					raw: { type: "Vector3", value: [4, 1, 2] },
					label: "Resize Wall",
				},
				{
					kind: "property",
					index: 4,
					property: "CFrame",
					raw: { type: "CFrame", value: null },
					label: "Resize Wall",
				},
			] as never,
			"Resize Wall",
		);
		expect(step?.kind).toBe("group");
	});
});

// -- the controller's handle drags ----------------------------------------------

interface Inside {
	place: unknown;
	host: unknown;
	drag: unknown;
	words: Map<number, Float32Array>;
	pivots: Record<number, number[]>;
	selection: readonly number[];
	state: { tool: string | null; pivotEdit: boolean; editable: boolean; snap: object };
	endDrag(): Promise<void>;
	handleSet(eye?: number[]): {
		use: string;
		live: boolean;
		shapes: { arrows: unknown[]; rings: unknown[] };
	} | null;
}

/** One block row: a 4 x 2 x 2 part, its id. */
function row(id: number, at: number[]): Float32Array {
	const out = new Float32Array(SCENE_STRIDE);
	out.set([4, 0, 0, 0, 2, 0, 0, 0, 2, ...at]);
	new Uint32Array(out.buffer)[13] = id;
	return out;
}

/** A controller over a place of two parts, 1 and 2, both picked. */
function controller() {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	const c = new ViewportController(() => undefined);
	const none = () =>
		Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]));
	const data = new Float32Array(SCENE_STRIDE * 2);
	data.set(row(1, [0, 1, 0]), 0);
	data.set(row(2, [8, 1, 0]), SCENE_STRIDE);
	const place = {
		stamp: "v",
		outline: {
			nodes: [
				[0, "Workspace", -1, 0],
				[1, "Wall", 0, 0],
				[1, "Tile", 0, 0],
			],
			classes: ["Workspace", "Part"],
		},
		kinds: { ...none(), block: { data, count: 2 } },
		translucent: none(),
	};
	const inside = c as unknown as Inside;
	inside.place = place;
	inside.host = place;
	inside.words.set(1, row(1, [0, 1, 0]));
	inside.words.set(2, row(2, [8, 1, 0]));
	inside.state.editable = true;
	return { c, inside, place };
}

/** A handle's drag under way, as the controller holds it. */
function handleDrag(
	place: unknown,
	items: number[],
	use: string,
	extra: Record<string, unknown>,
	words = new Map<number, Float32Array>(),
) {
	return {
		items,
		ids: new Set(items),
		start: { byPivot: false },
		turn: [1, 0, 0, 0, 1, 0, 0, 0, 1],
		move: { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] },
		at: { x: 0, y: 0 },
		base: { place, words, pivots: new Map() },
		moving: null,
		handle: {
			use,
			hit: { kind: "arrow", axis: 0, sign: 1 },
			frame: FRAME,
			at: { x: 0, y: 0 },
			both: false,
			dir: [1, 0, 0],
			from: 0,
			last: 0,
			size: 4,
			sized: 4,
		},
		...extra,
	};
}

describe("the controller's handles", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("draws one gizmo with Edit Pivot: Move's arrows at the pivot, no rings", () => {
		const { inside } = controller();
		inside.selection = [1];
		inside.state.tool = "select";
		inside.state.pivotEdit = true;
		const set = inside.handleSet([0, 0, -20]);
		expect(set?.use).toBe("pivot");
		expect(set?.shapes.arrows).toHaveLength(6);
		expect(set?.shapes.rings).toHaveLength(0);
	});

	it("lets Scale drag one part only", () => {
		const { inside } = controller();
		inside.state.tool = "scale";
		inside.selection = [1];
		expect(inside.handleSet([0, 0, -20])?.live).toBe(true);
		inside.selection = [1, 2];
		expect(inside.handleSet([0, 0, -20])?.live).toBe(false);
	});

	it("lets a Move handle's drag go as one change, moving everything picked by whole steps", async () => {
		const { c, inside, place } = controller();
		inside.selection = [1, 2];
		const sent: PlaceMove[] = [];
		c.setMover(async (move) => {
			sent.push(move);
			return "v.1";
		});
		inside.drag = handleDrag(place, [1, 2], "move", {
			move: slide([1, 0, 0], snapStep(9.3, 4)),
		});
		await inside.endDrag();
		expect(sent).toHaveLength(1);
		expect(sent[0].items).toEqual([1, 2]);
		expect(sent[0].by.position).toEqual([8, 0, 0]);
		expect(sent[0].label).toBe("Move 2 items");
	});

	it("lets a resize go as one edit: Size and CFrame, from the values the place holds", async () => {
		const { c, inside, place } = controller();
		inside.selection = [1];
		const sent: PlaceEdit[] = [];
		c.setEditor(async (edit) => {
			sent.push(edit);
			return "v.1";
		});
		const sized = resized(4, 4.4, 4, false);
		const drag = handleDrag(place, [1], "scale", { pivotMove: slide([1, 0, 0], sized.shift) });
		drag.handle.sized = sized.size;
		inside.drag = drag;
		await inside.endDrag();
		expect(sent).toHaveLength(1);
		expect(sent[0].label).toBe("Resize Wall");
		const writes = sent[0].writes(
			new Map<string, unknown>([
				["size", [4, 2, 2]],
				["CFrame", { position: [0, 1, 0], orientation: [0, 0, 0] }],
			]),
		);
		expect(writes).toEqual([
			{ property: "size", value: [8, 2, 2] },
			{ property: "CFrame", value: { position: [2, 1, 0] } },
		]);
	});

	it("moves a part's pivot in its own axes, as its PivotOffset", async () => {
		const { c, inside, place } = controller();
		inside.selection = [1];
		const sent: PlaceEdit[] = [];
		c.setEditor(async (edit) => {
			sent.push(edit);
			return "v.1";
		});
		inside.drag = handleDrag(place, [1], "pivot", { pivotMove: slide([0, 1, 0], 4) });
		await inside.endDrag();
		expect(sent).toHaveLength(1);
		expect(
			sent[0].writes(new Map([["PivotOffset", { position: [0, 0.5, 0], orientation: [0, 0, 0] }]])),
		).toEqual([{ property: "PivotOffset", value: { position: [0, 4.5, 0] } }]);
	});

	it("writes nothing for a resize let go where it began", async () => {
		const { c, inside, place } = controller();
		const editor = vi.fn(async (_: PlaceEdit) => "v.1");
		c.setEditor(editor);
		inside.drag = handleDrag(place, [1], "scale", {});
		await inside.endDrag();
		expect(editor).not.toHaveBeenCalled();
	});
});
