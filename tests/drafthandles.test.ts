/** The drafting tools by the handles of everything else (May, 30 Dec 2026: "we weren't simply using our own gizmos"). */

import { afterEach, describe, expect, it } from "vitest";
import {
	type At,
	DRAFT_KINDS,
	type DraftKind,
	outOf,
	roomOf,
} from "../src/core/sketches/drafting.js";
import { type Grip, gripFrame, gripLines } from "../src/extensions/placeEditor/app/shapes/grips.js";
import {
	add,
	dot,
	length,
	sub,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import {
	type DraftMode,
	draftTarget,
} from "../src/extensions/placeEditor/app/sketches/draftHandles.js";
import { cutAt, isRead } from "../src/extensions/placeEditor/app/sketches/draftMarks.js";
import { HandleBuilder } from "../src/extensions/placeEditor/app/viewport/handles.js";
import { draw, linesOf, open, type Sketching } from "./sketching.js";

let own: Sketching;
const start = (kind: DraftKind, handles: DraftMode, lies: "facing" | "level" = "level") => {
	own = open(null, "air");
	own.session.draftSet({ handles, lies });
	own.session.draftWith(kind);
};
afterEach(() => own.session.draftSet({ handles: "move", lies: "facing" }));

const seenOf = (kind?: DraftKind) => {
	const seen = own.session.draft.seen();
	const what = [seen?.what, ...(seen?.beside ?? [])].find((one) => !kind || one?.kind === kind);
	if (!what) throw new Error("none is out");
	return what;
};
const world = ([u, v]: At, { sheet } = seenOf()): V3 =>
	add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size);
const pageOf = (p: V3) => own.session["pageOf"](p) as [number, number];
const target = () => {
	const { kind, pose, sheet } = seenOf();
	return draftTarget(kind, pose, sheet);
};
/** Where a handle is on the page, and the same `more` further along it. */
function handle(grip: Grip, mode: DraftMode): { at: [number, number]; on: (more: number) => V3 } {
	const view = own.session["gripView"]();
	if (!view) throw new Error("no view");
	const { centre, axes, k } = gripFrame(target(), mode, view);
	const c = centre as unknown as V3;
	if (grip.kind !== "arrow") return { at: pageOf(c), on: () => c };
	const way = axes[grip.axis] as unknown as V3;
	const on = (more: number): V3 => add(c, way, grip.sign * k * 5 + more);
	return { at: pageOf(on(0)), on };
}
const arrow = (axis: number, sign: 1 | -1 = 1): Grip => ({ kind: "arrow", axis, sign });
const pull = async (grip: Grip, mode: DraftMode, by: number) => {
	const { at, on } = handle(grip, mode);
	await draw(own, [at, pageOf(on(by))]);
};

describe("a drafting tool by our own handles", () => {
	it("each has them, in the view, and what is drawn over that leaves them free", () => {
		for (const kind of DRAFT_KINDS)
			for (const mode of ["move", "turn", "size"] as const) {
				start(kind, mode);
				const built = new HandleBuilder();
				own.session.draw3d(built);
				const { cylinder, cone, ball } = built.build();
				expect(cylinder.length, `${kind} ${mode}`).toBeGreaterThan(0);
				expect(cone.length > 0).toBe(mode === "move");
				expect(ball.length > 0).toBe(mode !== "turn");
				expect(own.session.hasHandles).toBe(true);
				expect(seenOf().free.length).toBeGreaterThan(2);
				own.session.draftAway();
				expect(own.session.hasHandles).toBe(false);
			}
	});
	it("goes along an arrow, off its sheet too, and draws nothing", async () => {
		start("ruler", "move");
		const was = own.session.draft.place as V3;
		const up = seenOf().sheet.n;
		await pull(arrow(2), "move", 3);
		const by = sub(own.session.draft.place as V3, was);
		expect(dot(by, up)).toBeGreaterThan(1.5);
		expect(
			length(sub(by, [up[0] * dot(by, up), up[1] * dot(by, up), up[2] * dot(by, up)])),
		).toBeLessThan(1e-6);
		expect(linesOf(own)).toHaveLength(0);
		own.session.step("undo");
		expect(length(sub(own.session.draft.place as V3, was))).toBeLessThan(1e-6);
	});
	it("alone: one that lies beside it stays where it is", async () => {
		start("arm", "move");
		own.session.draftWith("ruler");
		const beside = seenOf("arm");
		await pull(arrow(2), "move", 4);
		expect(seenOf().kind).toBe("ruler");
		expect(seenOf("arm").sheet).toBe(beside.sheet);
		expect(seenOf("arm").pose).toBe(beside.pose);
		expect(seenOf("ruler").sheet).not.toBe(beside.sheet);
	});
	it("turned within its sheet its degrees say so, about where the handles are", async () => {
		start("arm", "turn", "facing");
		const { at } = target();
		const view = own.session["gripView"]();
		if (!view) throw new Error("no view");
		const flat = gripLines(target(), "turn", view)[2].at;
		await draw(own, [pageOf(flat[9]), ...[12, 15, 18, 21, 24, 27].map((i) => pageOf(flat[i]))]);
		const { pose, sheet } = seenOf();
		expect(Math.abs(Math.cos(pose.a))).toBeLessThan(0.02);
		expect(length(sub(target().at, at))).toBeLessThan(1e-6);
		expect(sheet.n).toEqual(seenOf().sheet.n);
	});
	it("turned about another way its sheet leans, and lines along it lie on that", async () => {
		start("ruler", "turn", "facing");
		const was = seenOf().sheet;
		const view = own.session["gripView"]();
		if (!view) throw new Error("no view");
		const over = gripLines(target(), "turn", view)[0].at;
		// By the side towards the eye, away from where it meets the next ring.
		const off = (p: V3) => length(sub(p, view.eye));
		const near = over.reduce((best, p, i) => (off(p) < off(over[best]) ? i : best), 0) + 7;
		await draw(
			own,
			[0, 1, 2, 3, 4].map((i) => pageOf(over[(near + i) % 72])),
		);
		const { sheet, pose } = seenOf();
		expect(dot(sheet.n, was.n)).toBeLessThan(0.99);
		expect(dot(sheet.x, was.x)).toBeCloseTo(1, 6);
		expect(Math.abs(dot(sheet.x, sheet.n))).toBeLessThan(1e-9);
		own.session.draftSet({ handles: "none" });
		await draw(own, [pageOf(world(outOf(pose, [2, 0]))), pageOf(world(outOf(pose, [8, 0])))]);
		const { points } = linesOf(own)[0];
		const p: V3 = [points[0], points[1], points[2]];
		expect(Math.abs(dot(sub(p, sheet.o), sheet.n))).toBeLessThan(0.01);
	});
	it("Scale: an arrow makes the ruler longer, and the middle makes all of it larger", async () => {
		start("ruler", "size");
		const { pose } = seenOf();
		await pull(arrow(0), "size", 2);
		expect(seenOf().pose.long).toBeGreaterThan(pose.long);
		expect(seenOf().pose.big).toBe(pose.big);
		const { at } = handle({ kind: "middle" }, "size");
		const middle = target().at;
		await draw(own, [at, [at[0] + 60, at[1] - 60]]);
		expect(seenOf().pose.big).toBeGreaterThan(1.5);
		expect(length(sub(target().at, middle))).toBeLessThan(1e-6);
	});
	it("Scale: a protractor is made larger round its centre, half or all the way round, by any handle", async () => {
		for (const full of [false, true])
			for (const grip of [arrow(0), arrow(1), { kind: "middle" } as Grip]) {
				start("protractor", "size", "facing");
				if (own.session.draft.seen()?.what.pose.full !== full) own.session.draftWith("protractor");
				const { pose } = seenOf();
				expect(!!pose.full).toBe(full);
				const centre = world(outOf(pose, [0, 0]));
				const { at, on } = handle(grip, "size");
				await draw(own, [at, grip.kind === "middle" ? [at[0] + 60, at[1] - 60] : pageOf(on(3))]);
				expect(seenOf().pose.big).toBeGreaterThan(pose.big);
				expect(length(sub(world(outOf(seenOf().pose, [0, 0])), centre))).toBeLessThan(1e-6);
				own.session.draftAway();
			}
	});
	it("Scale: Shift held from the start or only on the way comes to the same, and let go to round sizes again", () => {
		for (const kind of ["protractor", "square", "ruler"] as const) {
			start(kind, "size", "facing");
			const { draft } = own.session;
			const was = draft.step();
			const [x, y] = handle({ kind: "middle" }, "size").at;
			const sized = (shifts: readonly boolean[]) => {
				draft.goTo(was);
				expect(draft.press(x, y, false, shifts[0])).toBe("held");
				shifts.forEach((other, i) => {
					draft.drag(x + 12 * (i + 1), y - 12 * (i + 1), other);
				});
				const { pose } = seenOf();
				draft.letGo();
				return pose;
			};
			const plain = sized([false, false, false, false, false]);
			const held = sized([true, true, true, true, true]);
			expect(held.big).not.toBe(plain.big);
			expect(sized([false, false, false, true, true])).toEqual(held);
			expect(sized([false, true, true, false, false])).toEqual(plain);
			own.session.draftAway();
		}
	});
	it("has none where none are asked for, and the same keys choose them as elsewhere", () => {
		start("arm", "move");
		own.session.edit("turn");
		expect(own.session.getState().draft?.ways.handles).toBe("turn");
		expect(own.session.getState().tool).not.toBe("edit");
		own.session.edit("turn");
		expect(own.session.getState().draft?.ways.handles).toBe("none");
		expect(own.session.hasHandles).toBe(false);
		own.session.draftAway();
		own.session.edit("turn");
		expect(own.session.getState().tool).toBe("edit");
	});
	it("with no perspective a step nearer is one of what is seen, and not of the way to a far eye", () => {
		start("ruler", "move", "facing");
		const { host } = own.session as unknown as { host: { shot(): { eye: V3; tan: number } } };
		const { draft } = own.session;
		const view = own.session["gripView"]();
		if (!view) throw new Error("no view");
		const was = draft.place as V3;
		// The same picture from ten thousand studs behind, as an orthographic view is made.
		const near = length(sub(was, view.eye));
		const back = sub(view.eye, was).map((v) => v / near) as unknown as V3;
		const eye = add(was, back, near + 10_000);
		const shot = { ...host.shot(), eye, tan: (host.shot().tan * near) / (near + 10_000) };
		const own_ = draft as unknown as { host: Record<string, unknown> };
		const kept = own_.host;
		own_.host = { ...kept, eye: () => eye, view: () => ({ ...view, eye, shot }) };
		draft.push(0.9);
		own_.host = kept;
		const gone = length(sub(draft.place as V3, was));
		expect(gone).toBeGreaterThan(near * 0.05);
		expect(gone).toBeLessThan(near * 0.3);
		expect(draft.seen()?.what.said?.words).toMatch(/studs nearer$/);
	});
	it("comes to the view one has now, as long as it was made", async () => {
		start("ruler", "move", "facing");
		const { sheet } = seenOf();
		own.session.draftSet({ handles: "size" });
		await pull(arrow(0), "size", 2);
		const { long } = seenOf().pose;
		own.session.draftPush(20);
		own.session.draftHere();
		expect(seenOf().sheet.o.map((v, i) => Math.abs(v - sheet.o[i]) < 1e-6)).toEqual([
			true,
			true,
			true,
		]);
		expect(seenOf().pose.long).toBe(long);
		expect(seenOf().pose.a).toBe(0);
		own.session.step("undo");
		expect(length(sub(seenOf().sheet.o, sheet.o))).toBeGreaterThan(1);
	});
	it("one that is taken lies as one looks now, however the last one was turned", async () => {
		start("ruler", "turn", "facing");
		const { n } = seenOf().sheet;
		const step = own.session.draft.step();
		const turned = seenOf().sheet;
		const leant = { ...turned, n: turned.y, y: [-n[0], -n[1], -n[2]] as unknown as V3 };
		own.session.draft.goTo({ ...step, sheets: { ...step.sheets, ruler: leant } });
		own.session.draftWith("square");
		expect(dot(seenOf("square").sheet.n, n)).toBeCloseTo(1, 9);
		expect(dot(seenOf("ruler").sheet.n, n)).toBeLessThan(0.01);
		own.session.draftAway();
	});
	it("where that is asked for, the next one lies beside it on the same sheet, as it was turned", () => {
		start("ruler", "turn", "level");
		const { sheet } = seenOf();
		const { pose } = seenOf();
		const step = own.session.draft.step();
		// Turned and enlarged with care, and seen from too far off to be worked with.
		const placed = { ...pose, a: 0.4, big: 0.05, x: 3, y: 2 };
		own.session.draft.goTo({ ...step, poses: { ...step.poses, ruler: placed } });
		own.session.draftSet({ lies: "facing", beside: true });
		own.session.draftWith("square");
		const next = seenOf("square");
		expect(next.sheet).toBe(sheet);
		expect([next.pose.a, next.pose.big]).toEqual([0.4, 0.05]);
		// Right beside it, and not on it.
		expect(Math.hypot(next.pose.x - 3, next.pose.y - 2) / 0.05).toBeLessThan(22);
		for (const a of roomOf("square", next.pose))
			for (const b of roomOf("ruler", placed))
				expect(
					a[0] >= b[2] - 1e-9 || b[0] >= a[2] - 1e-9 || a[1] >= b[3] - 1e-9 || b[1] >= a[3] - 1e-9,
				).toBe(true);
		own.session.draftSet({ beside: false });
		own.session.draftAway();
	});
	it("Select puts the handles away, however often, and leaves the tools in hand", () => {
		start("arm", "move");
		for (let i = 0; i < 3; i++) {
			own.session.select();
			expect(own.session.getState().draft?.kind).toBe("arm");
			expect(own.session.getState().tool).not.toBe("edit");
			expect(own.session.hasHandles).toBe(false);
		}
		own.session.draftAway();
		own.session.select();
		expect(own.session.getState().tool).toBe("edit");
	});
	it("with Edit in hand they lie there still, and one that is touched is in hand again", async () => {
		start("ruler", "move", "facing");
		own.session.draftSet({ handles: "none" });
		const { pose } = seenOf();
		own.session.edit("pick");
		expect(own.session.getState().tool).toBe("edit");
		const seen = own.session.draft.seen(0, true)?.what;
		expect([seen?.kind, seen?.near, seen?.idle, seen?.free.length]).toEqual([
			"ruler",
			false,
			true,
			0,
		]);
		const from = pageOf(world(outOf(pose, [6, 0.75])));
		await draw(own, [from, [from[0] + 30, from[1]], [from[0] + 60, from[1] + 20]]);
		expect(own.session.getState().tool).not.toBe("edit");
		expect(seenOf().pose.x).not.toBeCloseTo(pose.x, 3);
		expect(linesOf(own)).toHaveLength(0);
	});
	it("its handles are before all of the place; those of all else are not", () => {
		start("arm", "move");
		const built = new HandleBuilder();
		expect(built.onTop).toBe(false);
		own.session.draw3d(built);
		expect(built.onTop).toBe(true);
	});
});

describe("a tool that is across the camera", () => {
	const deep = ([x]: At) => x;
	it("is cut off there", () => {
		const box: At[] = [
			[-4, 0],
			[4, 0],
			[4, 2],
			[-4, 2],
		];
		expect(cutAt(box, deep, 1, true)).toEqual([
			[
				[1, 0],
				[4, 0],
				[4, 2],
				[1, 2],
			],
		]);
		expect(
			cutAt(
				[
					[3, 0],
					[-1, 0],
					[3, 4],
				],
				deep,
				1,
				false,
			),
		).toEqual([
			[
				[3, 0],
				[1, 0],
			],
			[
				[1, 2],
				[3, 4],
			],
		]);
		expect(
			cutAt(
				[
					[-3, 0],
					[-1, 0],
				],
				deep,
				1,
				false,
			),
		).toEqual([]);
		expect(cutAt(box, () => 5, 1, true)).toEqual([box]);
	});
	it("says no number that could not be read", () => {
		expect(isRead([4, 0], [0, 4], 0.44)).toBe(true);
		// Before the whole view, seen from its edge, and too small.
		expect(isRead([400, 0], [0, 400], 0.44)).toBe(false);
		expect(isRead([4, 0], [3.9, 0.3], 0.44)).toBe(false);
		expect(isRead([0.6, 0], [0, 0.6], 0.44)).toBe(false);
	});
});
