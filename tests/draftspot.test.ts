/** What May found in build 68 (31 Dec 2026): a flat tool that leapt as it was turned by numbers, Facing that stayed where it was, a view that was not the tool's, and steps that came back out of turn. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { orientationOf, rotationOf } from "../src/core/rbx/edit.js";
import { LIES } from "../src/core/sketches/laid.js";
import {
	add,
	cross,
	dot,
	length,
	sub,
	unit,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { middleOf, placeOn } from "../src/extensions/placeEditor/app/sketches/draftHandles.js";
import { around } from "../src/extensions/placeEditor/app/sketches/marks.js";
import { overlaidHigh } from "../src/extensions/placeEditor/app/sketches/session.js";
import { camera, event } from "./shapeshand.js";
import { draw, linesOf, open, type Sketching } from "./sketching.js";

let own: Sketching;
afterEach(() => {
	own?.session.draftSet({ handles: "move", lies: "overlay" });
	own?.session.draftAway();
	vi.useRealTimers();
});
/** Sketch, seen from where one looks `yaw` round and `pitch` down. */
function facing(
	yaw: number,
	pitch = 25,
	far: number | null = null,
	view = { width: 1000, height: 800 },
): Sketching {
	const [a, b] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
	const to: V3 = [0, 50, 0];
	const eye = add(to, [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], 40);
	const see = camera(eye as [number, number, number], to as [number, number, number]);
	const right = unit(cross([0, 1, 0], see.back as unknown as V3));
	const shot = {
		eye: see.eye,
		forward: see.back.map((v) => -v),
		right: [...right],
		up: [...cross(see.back as unknown as V3, right)],
		...{ tan: 0.5, ...view },
	};
	return open(null, "air", undefined, undefined, {
		...{ look: () => see, ray: see.ray, shot: () => shot },
		met: (x, y) => (far === null ? null : add(see.eye as V3, see.ray(x, y) as V3, far)),
	} as Parameters<typeof open>[4]);
}
const seen = () => {
	const what = own.session.draft.seen()?.what;
	if (!what) throw new Error("none");
	return what;
};
const middle = () => placeOn(seen().sheet, middleOf(seen().kind, seen().pose));
const waysOf = (): V3[] => {
	const { sheet, pose } = seen();
	const [c, s] = [Math.cos(pose.a), Math.sin(pose.a)];
	const x = add([0, 0, 0], sheet.x, c);
	return [add(x, sheet.y, s), add(add([0, 0, 0], sheet.x, -s), sheet.y, c), sheet.n];
};

describe("turned by numbers", () => {
	it("an orientation is the rotation it was, straight up and down too", () => {
		for (const x of [-90, -89, 0, 45, 90])
			for (const y of [-170, -136, 0, 60, 180])
				for (const z of [0, 30, -120]) {
					const r = rotationOf([x, y, z]);
					rotationOf(orientationOf(r)).forEach((v, i) =>
						expect(v, `${x} ${y} ${z}`).toBeCloseTo(r[i], 6),
					);
				}
	});
	it("no tool leaps, however it lies and wherever one looks", () => {
		for (const lies of LIES)
			for (const yaw of [0, 44, 90, 136, 224, 301])
				for (const kind of ["ruler", "arm", "square"] as const)
					for (const axis of [0, 1, 2] as const) {
						own = facing(yaw);
						own.session.draftLies(lies);
						own.session.draftWith(kind);
						const at = `${lies} ${yaw} ${kind} ${"XYZ"[axis]}`;
						const [was, there] = [waysOf(), middle()];
						const from = own.session.getState().draft?.turned?.[axis] ?? 0;
						const by = from > 0 ? -1 : 1;
						for (let i = 0; i <= 5; i++) {
							own.session.draftTurn(axis, from + i * by);
							const off = waysOf().map((way, k) => length(sub(way, was[k])));
							// A degree is as much as 0.0175 of a way 1 long.
							expect(Math.max(...off), `${at} by ${i}`).toBeLessThan(i * 0.0176 + 1e-3);
							expect(length(sub(middle(), there)), `${at} by ${i}`).toBeLessThan(1e-6);
						}
						own.session.draftTurned();
						own.session.draftAway();
					}
	});
});

describe("where it lies, and from where it is seen", () => {
	const off = () => length(sub(own.session.draft.place as V3, own.session["host"].look().eye));
	it("Facing goes to what one looks at, and Overlay comes back, one press each", () => {
		own = facing(30, 25, 600);
		own.session.draftWith("ruler");
		const near = off();
		expect(near).toBeLessThan(60);
		for (let i = 0; i < 2; i++) {
			own.session.draftLies("facing");
			expect(off()).toBeGreaterThan(400);
			own.session.draftLies("overlay");
			expect(off()).toBeCloseTo(near, 6);
		}
	});
	it("Level and Upright turn it where it is", () => {
		own = facing(30, 25, 600);
		own.session.draftWith("ruler");
		const near = off();
		for (const lies of ["level", "upright"] as const) {
			own.session.draftLies(lies);
			expect(off()).toBeCloseTo(near, 6);
		}
	});
	it("Its View is square before it, however it was moved or turned since", () => {
		own = facing(30);
		own.session.draftWith("ruler");
		own.session.draftTurn(1, 100);
		own.session.draftTurn(0, 40);
		own.session.draftTurned();
		own.session.draftLook();
		const { target, yaw, pitch, dist } = own.shown.flown.at(-1) ?? { target: [], dist: 0 };
		expect(length(sub(target as unknown as V3, middle()))).toBeLessThan(1e-6);
		const back: V3 = [
			Math.cos(pitch as number) * Math.sin(yaw as number),
			Math.sin(pitch as number),
			Math.cos(pitch as number) * Math.cos(yaw as number),
		];
		expect(dot(back, seen().sheet.n)).toBeCloseTo(1, 6);
		// As near as Overlay lays one.
		expect(dist).toBeCloseTo(25 * seen().sheet.size * seen().pose.big, 6);
	});
});

describe("Undo and Redo with tools and lines", () => {
	it("a tool that is moved is new work: no line from before it comes back over it", async () => {
		own = facing(0);
		own.session.draftSet({ handles: "none" });
		own.session.draftWith("ruler");
		await draw(own, [
			[300, 700],
			[400, 720],
			[500, 700],
		]);
		const { length: many } = linesOf(own);
		expect(many).toBe(1);
		own.session.step("undo");
		expect(own.session.getState().canRedo).toBe(true);
		own.session.draftTurn(1, 40);
		own.session.draftTurned();
		const turned = own.session.draft.step();
		expect(own.session.getState().canRedo).toBe(false);
		own.session.step("redo");
		expect(linesOf(own)).toHaveLength(0);
		expect(own.session.draft.isMoved(turned)).toBe(false);
	});
	it("a turn by numbers after a line begins from where the tool is, and not from before the line", async () => {
		own = facing(0);
		own.session.draftSet({ handles: "none" });
		own.session.draftWith("ruler");
		await draw(
			own,
			[0, 1, 2].map((k) => [300 + k * 90, 700]),
		);
		own.session.draftPush(4);
		const [there, was] = [middle(), own.session.getState().draft?.turned?.[1] ?? 0];
		own.session.draftTurn(1, was + 20);
		expect(length(sub(middle(), there))).toBeLessThan(1e-6);
		expect(own.session.getState().draft?.turned?.[1]).toBeCloseTo(was + 20, 2);
		own.session.draftTurned();
		own.session.step("undo");
		expect(length(sub(middle(), there))).toBeLessThan(1e-6);
		expect(linesOf(own)).toHaveLength(1);
	});
	it("whatever is done, Undo goes back over it in turn, and Redo on again", async () => {
		own = facing(0);
		own.session.draftSet({ handles: "none" });
		own.session.draftWith("ruler");
		const now = () => `${linesOf(own).length} ${own.session.getState().draft?.turned?.join(" ")}`;
		const all = [now()];
		for (let i = 0; i < 6; i++) {
			if (i % 3 === 1)
				await draw(
					own,
					[0, 1, 2].map((k) => [300 + k * 90, 650 + i * 12]),
				);
			else {
				own.session.draftTurn(1, 10 + i * 9);
				own.session.draftTurned();
			}
			all.push(now());
		}
		for (let i = all.length - 2; i >= 0; i--) {
			own.session.step("undo");
			expect(now(), `undo ${i}`).toBe(all[i]);
		}
		for (let i = 1; i < all.length; i++) {
			own.session.step("redo");
			expect(now(), `redo ${i}`).toBe(all[i]);
		}
	});
});

it("the ring a pen draws with stays while its size is pulled, for as long as that takes", () => {
	vi.useFakeTimers();
	own = facing(0);
	const { session } = own;
	session.hands.move(event(400, 300, { pointerType: "pen", buttons: 0 }));
	const ring = () => (session as unknown as { hovered: unknown }).hovered;
	expect(ring()).not.toBeNull();
	for (let i = 0; i < 20; i++) {
		vi.advanceTimersByTime(500);
		session.setPencil({ size: 20 + i });
		expect(ring(), `${i}`).not.toBeNull();
	}
	// It goes once the pen is not there any more.
	vi.advanceTimersByTime(3500);
	expect(ring()).toBeNull();
});

it("the outline round places is those that lie outermost", () => {
	const all = [
		[0, 0],
		[4, 0],
		[4, 4],
		[0, 4],
		[2, 2],
		[1, 3],
	] as const;
	expect(around(all)).toHaveLength(4);
	expect(around(all)).not.toContain(all[4]);
});

describe("in a view that is taller than it is wide", () => {
	it("a tool is as large to the narrower way, and no measure of it is another", () => {
		const wideOf = (width: number, height: number) => {
			own = facing(0, 25, null, { width, height });
			own.session.draftLies("overlay");
			own.session.draftWith("square");
			expect(seen().sheet.size, `${width} by ${height}`).toBe(1);
			return overlaidHigh({ width, height });
		};
		expect(wideOf(1194, 745)).toBe(25);
		expect(wideOf(1000, 1000)).toBe(25);
		// An iPad and an iPad Mini held upright, and a phone: 25 marks of it across.
		for (const [w, h] of [
			[834, 1120],
			[744, 1050],
			[390, 760],
		] as const)
			expect((wideOf(w, h) * w) / h).toBeCloseTo(25, 6);
	});
});
