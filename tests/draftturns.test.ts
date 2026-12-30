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
import { draw, linesOf, open, type Sketching } from "./sketching.js";

const RAD = Math.PI / 180;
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
		const second = dragged(t, "swingB", b, round(t, b, -43), true);
		expect(second.swing / RAD).toBeCloseTo(45, 9);
		expect(second.a).toBe(0.3);
		const a = gripOf(t, "swingA");
		const first = dragged(t, "swingA", a, round(t, a, 31), true);
		expect(first.swing / RAD).toBeCloseTo(60, 9);
		// The second is where it was.
		expect(first.a + first.swing).toBeCloseTo(t.a + t.swing, 9);
		expect(dragged(t, "swingB", b, round(t, b, -43), false).swing / RAD).toBeCloseTo(47, 9);
		// From shut to one straight line.
		expect(dragged(t, "swingB", b, round(t, b, 140), true).swing).toBeCloseTo(Math.PI, 9);
		expect(dragged(t, "swingB", b, round(t, b, -130), true).swing).toBe(0);
	});
	it("have every grip where it is drawn, are taken by their bodies, and say a line's angle", () => {
		for (const swing of [30, 60, 120, 180]) {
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
	it("a tool is turned by X, Y and Z as a part is, about where its handles are, in one step", () => {
		own = open(null, "air");
		own.session.draftWith("arm");
		const was = own.session.draft.step();
		for (const to of [
			[20, 0, 0],
			[20, -35, 0],
			[20, -35, 50],
			[-60, 120, -170],
		] as const) {
			own.session.draftTurn(to);
			const turned = own.session.getState().draft?.turned ?? [];
			turned.forEach((v, i) => expect(v, `${to}`).toBeCloseTo(to[i], 1));
			const r = rotationOf(to);
			axesOf().forEach((axis, i) =>
				expect(length(sub(axis, [r[i], r[3 + i], r[6 + i]]))).toBeLessThan(1e-6),
			);
		}
		own.session.draftTurned();
		own.session.step("undo");
		expect(own.session.draft.isMoved(was)).toBe(false);
	});
	it("Z alone is its own degrees, and its sheet stays", () => {
		own = open(null, "air");
		own.session.draftLies("facing");
		own.session.draftWith("ruler");
		const { sheet, pose } = seen();
		const [x, y, z] = own.session.getState().draft?.turned ?? [0, 0, 0];
		own.session.draftTurn([x, y, z + 30]);
		expect(seen().sheet).toBe(sheet);
		expect((seen().pose.a - pose.a) / RAD).toBeCloseTo(30, 1);
		own.session.draftTurned();
	});
	it("a line goes along both rulers of an arm that is not square, round its corner", async () => {
		own = open(null, "air");
		own.session.draftSet({ handles: "none" });
		own.session.draftWith("arm");
		own.session.draftSwing(60);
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
