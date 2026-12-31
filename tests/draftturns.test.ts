/** The arm's rulers swing, the protractor goes all the way round, and a tool is turned by numbers (May, 30 Dec 2026). */

import { afterEach, describe, expect, it } from "vitest";
import { rotationOf } from "../src/core/rbx/edit.js";
import {
	type At,
	dragged,
	edges,
	grips,
	type Hold,
	knob,
	onSecond,
	outOf,
	POSES,
	type Pose,
	pieceAt,
	runFrom,
	runSaid,
	runTo,
} from "../src/core/sketches/drafting.js";
import {
	add,
	dot,
	length,
	sub,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import type { DraftSeen } from "../src/extensions/placeEditor/app/sketches/draft.js";
import { middleOf, placeOn } from "../src/extensions/placeEditor/app/sketches/draftHandles.js";
import { draw, linesOf, open, type Sketching } from "./sketching.js";

const RAD = Math.PI / 180;
const middleIn = ({ kind, pose, sheet }: Pick<DraftSeen, "kind" | "pose" | "sheet">): V3 =>
	placeOn(sheet, middleOf(kind, pose));
const arm = (more: Partial<Pose> = {}): Pose => ({ ...POSES.arm, x: 2, y: 1, ...more });
const gripOf = (t: Pose, hold: Hold): At => {
	const own = grips("arm", t).find((one) => one.hold === hold);
	if (!own) throw new Error(`no ${hold}`);
	return outOf(t, own.at);
};
/** A place gone round the corner of the arm by so many degrees. */
const round = (t: Pose, [x, y]: At, by: number): At => {
	const [c, s, u, v] = [Math.cos(by * RAD), Math.sin(by * RAD), x - t.x, y - t.y];
	return [t.x + u * c - v * s, t.y + u * s + v * c];
};

describe("the arm's rulers", () => {
	it("are square at first, as they always were", () => {
		expect(edges("arm", arm())[1]).toEqual({ o: [0, 0], d: [0, 1], lo: 0, hi: 10 });
		expect(knob("arm", arm())?.at.map((v) => +v.toFixed(9))).toEqual([-1.75, -1.75]);
	});
	it("swing one by one about the corner, by fifteens, and the other stays", () => {
		const t = arm({ a: 0.3 });
		const b = gripOf(t, "swingB");
		const second = dragged(t, "swingB", b, round(t, b, 43), 15);
		expect(second.swing / RAD).toBeCloseTo(135, 9);
		expect(second.a).toBe(0.3);
		const a = gripOf(t, "swingA");
		const first = dragged(t, "swingA", a, round(t, a, -31), 15);
		expect(first.swing / RAD).toBeCloseTo(120, 9);
		// The second is where it was.
		expect(Math.cos(first.a + first.swing - t.a - t.swing)).toBeCloseTo(1, 12);
		expect(dragged(t, "swingB", b, round(t, b, 43), 0).swing / RAD).toBeCloseTo(133, 9);
	});
	it("go from square to straight and no further: past that they lay over each other", () => {
		const t = arm({ a: 0.3 });
		const b = gripOf(t, "swingB");
		const at = (by: number) => dragged(t, "swingB", b, round(t, b, by), 15).swing / RAD;
		for (let by = -100; by <= 200; by += 5) {
			expect(at(by), `${by}`).toBeGreaterThan(90 - 1e-9);
			expect(at(by), `${by}`).toBeLessThan(180 + 1e-9);
		}
		expect([at(-40), at(-100), at(90), at(130), at(200)].map(Math.round)).toEqual([
			90, 90, 180, 180, 180,
		]);
	});
	it("have every grip where it is drawn, are taken by their bodies, and say a line's angle", () => {
		for (const swing of [30, 60, 120, 180, 240, 300]) {
			const t = arm({ swing: swing * RAD, big: 1.5 });
			for (const { hold, at } of grips("arm", t))
				expect(pieceAt("arm", t, outOf(t, at), 0.4), `${swing} ${hold}`).toBe(hold);
			expect(pieceAt("arm", t, outOf(t, onSecond(t, 6, 0.8)), 0.1)).toBe("move");
			expect(pieceAt("arm", t, outOf(t, onSecond(t, 6, -0.8)), 0.1)).toBeNull();
			const run = runFrom("arm", t, outOf(t, onSecond(t, 3, 0)), 0.3, true);
			if (!run) throw new Error("no line");
			const done = runTo("arm", run, outOf(t, onSecond(t, 8, 0)), true);
			expect(runSaid("arm", done, 2)).toBe(`15 studs · ${swing % 180}°`);
		}
	});
	it("are pulled longer along themselves", () => {
		const t = arm({ swing: 40 * RAD });
		const from = gripOf(t, "high");
		const to = outOf(t, onSecond(t, t.high + 0.7 + 4, 0.7));
		expect(dragged(t, "high", from, to, true).high).toBe(t.high + 4);
	});
});

describe("the protractor all the way round", () => {
	const t: Pose = { ...POSES.protractor, x: 0, y: 0, full: true };
	it("has its hand anywhere, and a line goes round it past where its numbers begin", () => {
		expect(dragged(t, "ray", [5, 5], [3, -3], true).ray / RAD).toBeCloseTo(315, 9);
		expect(dragged({ ...t, full: false }, "ray", [5, 5], [3, -3], true).ray).toBe(0);
		const at = (a: number): At => [Math.cos(a * RAD) * 5, Math.sin(a * RAD) * 5];
		let run = runFrom("protractor", t, at(150), 0.3, true);
		if (!run) throw new Error("no line");
		for (const a of [165, 180, 195, 210]) run = runTo("protractor", run, at(a), true);
		expect(runSaid("protractor", run, 1)).toBe("60°");
	});
	it("is taken by its ring, below as above, and its opening is free to draw in", () => {
		expect(pieceAt("protractor", t, [0, -4], 0.1)).toBe("move");
		expect(pieceAt("protractor", { ...t, full: false }, [0, -4], 0.1)).toBeNull();
		expect(pieceAt("protractor", t, [0.3, -1], 0.1)).toBeNull();
	});
});

describe("in Sketch", () => {
	let own: Sketching;
	afterEach(() => {
		own.session.draftSet({ handles: "move" });
		own.session.draftAway();
	});
	const seen = () => {
		const what = own.session.draft.seen()?.what;
		if (!what) throw new Error("none");
		return what;
	};
	const axesOf = (): V3[] => {
		const { sheet, pose } = seen();
		const [c, s] = [Math.cos(pose.a), Math.sin(pose.a)];
		const mix = (u: number, v: number) =>
			add(sheet.x.map((q) => q * u) as unknown as V3, sheet.y, v);
		return [mix(c, s), mix(-s, c), sheet.n];
	};
	it("a tool is turned by X, Y and Z as a part is, on the spot, in one step", () => {
		own = open(null, "air");
		own.session.draftWith("arm");
		const was = own.session.draft.step();
		const place = () => middleIn(seen());
		const first = place();
		const [x, y, z] = own.session.getState().draft?.turned ?? [0, 0, 0];
		// As a slider goes, in hundreds of small steps: only the one number, and it stays where it is.
		for (let v = -180; v <= 180; v++) own.session.draftTurn(1, v);
		for (let v = 180; v >= 20; v--) own.session.draftTurn(1, v);
		const turned = own.session.getState().draft?.turned ?? [];
		[x, 20, z].forEach((v, i) => expect(turned[i]).toBeCloseTo(v, 2));
		expect(length(sub(place(), first))).toBeLessThan(1e-6);
		const r = rotationOf([x, 20, z]);
		axesOf().forEach((axis, i) =>
			expect(length(sub(axis, [r[i], r[3 + i], r[6 + i]]))).toBeLessThan(1e-4),
		);
		expect(y).not.toBeCloseTo(20, 0);
		own.session.draftTurned();
		own.session.step("undo");
		expect(own.session.draft.isMoved(was)).toBe(false);
	});
	it("Undo and Redo are offered for a tool that was moved, where nothing is drawn", () => {
		own = open(null, "air");
		own.session.draftWith("arm");
		expect(own.session.getState().canUndo).toBe(false);
		own.session.draftTurn(1, 40);
		own.session.draftTurned();
		expect(own.session.getState().canUndo).toBe(true);
		own.session.step("undo");
		expect([own.session.getState().canUndo, own.session.getState().canRedo]).toEqual([false, true]);
	});
	it("turned again and again, one turn after another, it is as square and as near as at first", () => {
		own = open(null, "air");
		own.session.draftWith("arm");
		const at = () => middleIn(seen());
		const first = at();
		const { size } = seen().sheet;
		for (let i = 0; i < 300; i++) {
			own.session.draftTurn((i % 3) as 0 | 1 | 2, ((i * 37) % 170) - 85);
			own.session.draftTurned();
		}
		const [x, y, n] = axesOf();
		for (const [a, b] of [
			[x, y],
			[x, n],
			[y, n],
		])
			expect(Math.abs(dot(a, b))).toBeLessThan(1e-12);
		for (const one of [x, y, n]) expect(length(one)).toBeCloseTo(1, 12);
		expect(length(sub(at(), first))).toBeLessThan(size * 1e-3);
	});
	it("one line goes all the way round the full protractor", async () => {
		own = open(null, "air");
		own.session.draftSet({ handles: "none" });
		own.session.draftWith("protractor");
		own.session.draftWith("protractor");
		const { sheet, pose } = seen();
		const page = (a: number): [number, number] => {
			const [u, v] = outOf(pose, [Math.cos(a * RAD) * 5.3, Math.sin(a * RAD) * 5.3]);
			return own.session["pageOf"](
				add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size),
			) as [number, number];
		};
		await draw(
			own,
			Array.from({ length: 116 }, (_, i) => page(20 + i * 3)),
		);
		const [line] = linesOf(own);
		const angles = Array.from({ length: line.points.length / 5 }, (_, i) => {
			const p: V3 = [line.points[i * 5], line.points[i * 5 + 1], line.points[i * 5 + 2]];
			const d = sub(
				p,
				add(add(sheet.o, sheet.x, pose.x * sheet.size), sheet.y, pose.y * sheet.size),
			);
			const [u, v] = [dot(d, sheet.x) / sheet.size, dot(d, sheet.y) / sheet.size];
			expect(Math.hypot(u, v)).toBeCloseTo(5, 1);
			return Math.floor(((((Math.atan2(v, u) / RAD) % 360) + 360) % 360) / 45);
		});
		expect(new Set(angles).size).toBe(8);
	});
	it("Z alone is its own degrees, and its sheet stays", () => {
		own = open(null, "air");
		own.session.draftLies("facing");
		own.session.draftWith("ruler");
		const { sheet, pose } = seen();
		const z = own.session.getState().draft?.turned?.[2] ?? 0;
		own.session.draftTurn(2, z + 30);
		expect(seen().sheet).toBe(sheet);
		expect((seen().pose.a - pose.a) / RAD).toBeCloseTo(30, 1);
		own.session.draftTurned();
	});
	it("a line goes along both rulers of an arm that is not square, round its corner", async () => {
		own = open(null, "air");
		own.session.draftSet({ handles: "none" });
		own.session.draftWith("arm");
		own.session.draftSwing(120);
		own.session.draftTurned();
		const { sheet, pose } = seen();
		const page = (at: At): [number, number] => {
			const [u, v] = outOf(pose, at);
			return own.session["pageOf"](
				add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size),
			) as [number, number];
		};
		const stops = [page([8, 0]), page([0.3, 0.1]), page(onSecond(pose, 7, 0.2))];
		const way = stops.flatMap((to, i) =>
			i === 0
				? [to]
				: Array.from(
						{ length: 40 },
						(_, k): [number, number] =>
							[0, 1].map((c) => stops[i - 1][c] + ((to[c] - stops[i - 1][c]) * (k + 1)) / 40) as [
								number,
								number,
							],
					),
		);
		await draw(own, way);
		const [line] = linesOf(own);
		const { points } = line;
		const last: V3 = [
			points[points.length - 5],
			points[points.length - 4],
			points[points.length - 3],
		];
		const [u, v] = outOf(pose, onSecond(pose, 7, 0));
		const end = add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size);
		expect(length(sub(last, end))).toBeLessThan(sheet.size * 0.4);
		expect(Math.abs(dot(sub(last, sheet.o), sheet.n))).toBeLessThan(0.01);
	});
	it("the protractor is all the way round at a second press, away at the third, and half again at the next", () => {
		own = open(null, "air");
		own.session.draftWith("protractor");
		expect(seen().pose.full).toBe(false);
		own.session.draftWith("protractor");
		expect(seen().pose.full).toBe(true);
		own.session.draftWith("protractor");
		expect(own.session.getState().draft).toBeNull();
		own.session.draftWith("protractor");
		expect(seen().pose.full).toBe(false);
	});
});
