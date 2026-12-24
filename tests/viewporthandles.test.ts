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
	type PlaceScale,
	ViewportController,
} from "../src/extensions/placeEditor/app/viewport/controller.js";
import { moved, rowMoved } from "../src/extensions/placeEditor/app/viewport/drag.js";
import {
	alongAxis,
	awayFrom,
	EDGE_ON,
	groupScale,
	grownAbout,
	type HandleFrame,
	handleAt,
	handleReach,
	handleShapes,
	MAX_SIZE,
	MIN_SIZE,
	MOUSE_REACH,
	pivotTurned,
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
import { GIZMO_SIZES, gizmoScale, PLACE_EDITING } from "../src/extensions/placeEditor/settings.js";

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

describe("a model scaled whole", () => {
	it("grows by one factor, in whole steps of its box", () => {
		// A 12-stud box pulled 5 studs with a 4-stud snap: 16 studs, a third more.
		expect(groupScale(12, 5, 4, false, 2, 4)).toBeCloseTo(16 / 12);
		expect(groupScale(12, 5, 4, true, 2, 4)).toBeCloseTo(20 / 12);
		expect(groupScale(12, 3, 0, false, 2, 4)).toBeCloseTo(15 / 12);
	});

	it("keeps every part between Roblox's least and most", () => {
		// Its smallest part 0.2 studs: it may shrink to a two-hundredth, no further.
		expect(groupScale(10, -100, 0, false, 0.2, 4)).toBeCloseTo(MIN_SIZE / 0.2);
		expect(groupScale(10, 100000, 0, false, 0.2, 1024)).toBeCloseTo(MAX_SIZE / 1024);
	});

	it("keeps the parts' places to each other, grown about the far side", () => {
		const m = grownAbout([-2, 1, 0], 1.5);
		near(moved(m, [-2, 1, 0]), [-2, 1, 0]);
		near(moved(m, [8, 1, 0]), [13, 1, 0]);
		near(awayFrom([-2, 1, 0], [8, 1, 0], 1.5), [13, 1, 0]);
		// A row's edges grow by the factor.
		const out = [...row(1, [0, 1, 0]).slice(0, 12)];
		rowMoved(row(1, [0, 1, 0]), 0, out, 0, m);
		near(out.slice(0, 9), [6, 0, 0, 0, 3, 0, 0, 0, 3]);
	});
});

describe("a pivot turned", () => {
	it("turns a Model's pivot about the world's axis", () => {
		near(
			pivotTurned([1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0], Math.PI / 2),
			[0, 0, 1, 0, 1, 0, -1, 0, 0],
		);
	});

	it("turns a part's offset about the world's axis read in the part's own", () => {
		// The part a quarter turn about Z: the world's Y is its -X.
		const frame = [
			[0, 1, 0],
			[-1, 0, 0],
			[0, 0, 1],
		];
		const local = pivotTurned([1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0], Math.PI / 2, frame);
		near(local, turnMatrix([1, 0, 0], Math.PI / 2));
	});
});

describe("Gizmo size", () => {
	it("goes from 0.1 to 10 times in tenths, 1 by default", () => {
		expect(GIZMO_SIZES).toHaveLength(100);
		expect(GIZMO_SIZES[0]).toBe("0.1");
		expect(GIZMO_SIZES.at(-1)).toBe("10.0");
		const decl = PLACE_EDITING.flatMap((g) => g.settings).find((d) => d.key === "gizmoSize");
		expect(decl).toMatchObject({ type: "choice", slider: true, default: "1.0" });
		expect(gizmoScale(undefined)).toBe(1);
		expect(gizmoScale("2.5")).toBe(2.5);
		expect(gizmoScale("11")).toBe(1);
	});

	it("reaches further with larger handles, but a finger never under 44 pixels across", () => {
		expect(handleReach(true, 0.1)).toBe(TOUCH_REACH);
		expect(handleReach(true, 2)).toBe(TOUCH_REACH * 2);
		expect(handleReach(false, 2)).toBe(MOUSE_REACH * 2);
		expect(handleReach(false, 0.5)).toBe(MOUSE_REACH * 0.5);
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
		note?: string;
		group?: boolean;
		frame: { centre: number[]; axes: number[][]; k: number };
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
		inside.state.tool = "move";
		inside.state.pivotEdit = true;
		const set = inside.handleSet([0, 0, -20]);
		expect(set?.use).toBe("pivot");
		expect(set?.shapes.arrows).toHaveLength(6);
		expect(set?.shapes.rings).toHaveLength(0);
	});

	it("never moves a pivot with Select out, which turns Edit Pivot off or has it wait", () => {
		const { c, inside } = controller();
		const options = (c as unknown as { options: { keepPivotEdit?: boolean } }).options;
		inside.selection = [1];
		const use = () => inside.handleSet([0, 0, -20])?.use;
		// Turned on with neither Move nor Rotate out: Move, which has its arrows.
		for (const tool of [null, "select", "scale"] as const) {
			c.setTool(tool);
			c.setPivotEdit(true);
			expect(inside.state.tool).toBe("move");
			expect(use()).toBe("pivot");
		}
		c.setTool("rotate");
		expect(use()).toBe("pivot");
		c.setTool("select");
		expect(inside.state.pivotEdit).toBe(false);
		expect(use()).toBeUndefined();
		c.setTool("move");
		expect(use()).toBe("move");

		options.keepPivotEdit = true;
		c.setPivotEdit(true);
		c.setTool("select");
		expect(inside.state.pivotEdit).toBe(true);
		expect(use()).toBeUndefined();
		c.setTool("rotate");
		expect(use()).toBe("pivot");
		// The tool put down turns it off either way.
		c.setTool(null);
		expect(inside.state.pivotEdit).toBe(false);
	});

	it("knows what to rename by its path, and picks it again where its new name put it", () => {
		const { c, place } = controller();
		expect(c.pickedLast()).toBeNull();
		c.select([1]);
		expect(c.pickedLast()).toEqual({ stamp: "v", index: 1, path: ["Workspace", "Wall"] });
		c.pickAt("v", 2);
		expect(c.pickedLast()?.path).toEqual(["Workspace", "Tile"]);
		// Not drawn yet: once that version is, though its instances are numbered anew.
		c.pickAt("w", 1);
		expect(c.pickedLast()?.index).toBe(2);
		const nodes = [place.outline.nodes[0], [1, "Tile", 0, 0], [1, "Wall 2", 0, 0]];
		const lighting = { notes: [], post: { notDrawn: [] } };
		const renamed = { ...place, stamp: "w", lighting, outline: { ...place.outline, nodes } };
		(c as unknown as { adopt(p: unknown): void }).adopt(renamed);
		expect(c.pickedIn()?.items).toEqual([1]);
	});

	it("lets Scale drag one part along its side, and several parts together", () => {
		const { inside } = controller();
		inside.state.tool = "scale";
		inside.selection = [1];
		expect(inside.handleSet([0, 0, -20])).toMatchObject({ live: true, group: false });
		inside.selection = [1, 2];
		expect(inside.handleSet([0, 0, -20])).toMatchObject({ live: true, group: true });
	});

	it("says why handles do not drag where nothing picked moves", () => {
		const { inside } = controller();
		inside.state.tool = "move";
		// Workspace, holding both parts: no part or model itself.
		(inside as unknown as { kids: number[][] }).kids[0] = [1, 2];
		inside.selection = [0];
		const set = inside.handleSet([0, 0, -20]);
		expect(set?.live).toBe(false);
		expect(set?.note).toMatch(/Only parts and models move/);
	});

	it("puts Rotate's rings on the pivot with Edit Pivot, turned as the pivot is", () => {
		const { inside } = controller();
		inside.selection = [1];
		inside.state.tool = "rotate";
		inside.state.pivotEdit = true;
		// A pivot a quarter turn about Y.
		inside.pivots[1] = [0, 0, 1, 0, 1, 0, -1, 0, 0, 0, 2, 0];
		const set = inside.handleSet([0, 0, -20]);
		expect(set?.use).toBe("pivot");
		expect(set?.shapes.rings).toHaveLength(3);
		expect(set?.shapes.arrows).toHaveLength(0);
		near(set?.frame.centre ?? [], [0, 2, 0]);
		near(set?.frame.axes[0] ?? [], [0, 0, -1]);
		// Move's arrows, out of Edit Pivot, follow the turned pivot too.
		inside.state.pivotEdit = false;
		inside.state.tool = "move";
		const move = inside.handleSet([0, 0, -20]);
		near(move?.frame.axes[0] ?? [], [0, 0, -1]);
	});

	it("draws the handles at Settings' Gizmo size", () => {
		const { c, inside } = controller();
		inside.selection = [1];
		inside.state.tool = "move";
		const k = inside.handleSet([0, 0, -20])?.frame.k ?? 0;
		c.setOptions({
			...(c as unknown as { options: object }).options,
			editable: true,
			gizmoSize: 2,
		} as never);
		expect(inside.handleSet([0, 0, -20])?.frame.k).toBeCloseTo(k * 2);
		c.setOptions({
			...(c as unknown as { options: object }).options,
			editable: true,
			gizmoSize: 0.1,
		} as never);
		expect(inside.handleSet([0, 0, -20])?.frame.k).toBeCloseTo(k * 0.1);
	});

	it("lets a model's scale go as one change about its far side", async () => {
		const { c, inside, place } = controller();
		inside.selection = [1, 2];
		const sent: PlaceScale[] = [];
		c.setScaler(async (scale) => {
			sent.push(scale);
			return "v.1";
		});
		const drag = handleDrag(place, [1, 2], "scale", {});
		Object.assign(drag.handle, {
			group: true,
			extent: { along: 12, smallest: 2, largest: 4 },
			grown: { factor: 1.5, about: [-2, 1, 0] },
		});
		inside.drag = drag;
		await inside.endDrag();
		expect(sent).toEqual([
			{
				stamp: "v",
				items: [1, 2],
				picked: [1, 2],
				about: [-2, 1, 0],
				factor: 1.5,
				label: "Scale 2 items",
			},
		]);
	});

	it("turns a part's pivot as its PivotOffset's orientation", async () => {
		const { c, inside, place } = controller();
		inside.selection = [1];
		const sent: PlaceEdit[] = [];
		c.setEditor(async (edit) => {
			sent.push(edit);
			return "v.1";
		});
		const drag = handleDrag(place, [1], "pivot", {});
		Object.assign(drag.handle, {
			hit: { kind: "ring", axis: 1 },
			dir: [0, 1, 0],
			turned: Math.PI / 2,
		});
		inside.drag = drag;
		await inside.endDrag();
		expect(sent).toHaveLength(1);
		expect(sent[0].label).toBe("Rotate Wall's pivot");
		const [write] = sent[0].writes(
			new Map([["PivotOffset", { position: [1, 0, 0], orientation: [0, 0, 0] }]]),
		);
		expect(write).toEqual({
			property: "PivotOffset",
			value: { position: [1, 0, 0], orientation: [0, 90, 0] },
		});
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

describe("a picked Folder's handles", () => {
	afterEach(() => vi.unstubAllGlobals());

	/** The controller's place with a Folder, 3, holding both parts, and an empty one, 4. */
	function withFolders() {
		const made = controller();
		const outline = (made.place as { outline: { nodes: unknown[][]; classes: string[] } }).outline;
		outline.classes.push("Folder");
		outline.nodes[1][2] = 3;
		outline.nodes[2][2] = 3;
		outline.nodes.push([2, "Tiles", 0, 0], [2, "Empty", 0, 0]);
		const kids = made.inside as unknown as { kids: number[][] };
		kids.kids = [[3, 4], [], [], [1, 2], []];
		return made;
	}

	it("moves the parts and Models in it, as one change named for it", async () => {
		const { c, inside, place } = withFolders();
		c.select([3]);
		inside.state.tool = "move";
		const set = inside.handleSet([0, 0, -20]);
		expect(set?.live).toBe(true);
		// Its handles stand at the middle of its parts' box.
		near(set?.frame.centre ?? [], [4, 1, 0]);
		const sent: PlaceMove[] = [];
		c.setMover(async (move) => {
			sent.push(move);
			return "v.1";
		});
		inside.drag = {
			...handleDrag(place, [1, 2], "move", { move: slide([1, 0, 0], 4) }),
			picked: [3],
		};
		await inside.endDrag();
		expect(sent).toHaveLength(1);
		expect(sent[0]).toMatchObject({ items: [1, 2], picked: [3], label: "Move Tiles" });
		expect(sent[0].by.position).toEqual([4, 0, 0]);
	});

	it("scales its parts together, and turns them about their middle", () => {
		const { c, inside } = withFolders();
		c.select([3]);
		inside.state.tool = "scale";
		expect(inside.handleSet([0, 0, -20])).toMatchObject({ live: true, group: true });
		inside.state.tool = "rotate";
		near(inside.handleSet([0, 0, -20])?.frame.centre ?? [], [4, 1, 0]);
	});

	it("says an empty one holds nothing to move", () => {
		const { c, inside } = withFolders();
		c.select([4]);
		inside.state.tool = "move";
		// No parts: no box to stand handles on, but the note says why where handles show.
		const set = inside.handleSet([0, 0, -20]);
		expect(set === null || set.live === false).toBe(true);
		expect((c as unknown as { stillNote(): string }).stillNote()).toBe(
			"Empty holds no parts or models to move",
		);
	});

	it("greys Edit Pivot, saying a Folder has no pivot", () => {
		const { c, inside } = withFolders();
		c.select([3]);
		expect(c.getState().pivotNote).toMatch(/A Folder has no pivot of its own/);
		inside.state.pivotEdit = true;
		inside.state.tool = "move";
		const set = inside.handleSet([0, 0, -20]);
		expect(set?.live).toBe(false);
		expect(set?.note).toMatch(/no pivot/);
		c.select([1]);
		expect(c.getState().pivotNote).toBeNull();
	});
});
