/** The other window's camera over a view (`second/others.ts`, `otherCamera.ts`): where it is drawn, gone to and followed. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Eye } from "../src/app/secondView/messages.js";
import { drawnFrom, waysOf } from "../src/extensions/placeEditor/app/second/otherCamera.js";
import {
	besideOf,
	type Other,
	type OtherSource,
	Others,
} from "../src/extensions/placeEditor/app/second/others.js";
import type { ViewShot } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import type { CameraPose } from "../src/extensions/placeEditor/app/viewport/profile.js";

/** A view from `eye` along -Z. */
const shot = (eye: number[] = [0, 0, 0]): ViewShot => ({
	...{ eye, forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] },
	...{ tan: Math.tan((35 * Math.PI) / 180), width: 1500, height: 950 },
});
const eye = (position: [number, number, number], rotation: [number, number] = [0, 90]): Eye => ({
	pose: { position, rotation, orbit: 20 },
	fov: (70 * Math.PI) / 180,
	aspect: 1.6,
});

describe("another window's camera, drawn", () => {
	it("is much the same size near and far, and a small part of the picture", () => {
		const share = (far: number, turned: number) => {
			const drawn = drawnFrom(eye([0, 0, -far], [0, turned]), shot());
			const { corners = [], mark = [] } = drawn?.frame ?? {};
			const all = [[0, 0], ...corners, ...mark];
			const span = (a: number) =>
				Math.max(...all.map((p) => p[a])) - Math.min(...all.map((p) => p[a]));
			return { wide: span(0), share: (span(0) * span(1)) / (1500 * 950) };
		};
		for (const far of [8, 30, 100, 1000, 20_000])
			for (const turned of [0, 45, 90, 135, 200, 270]) {
				const { wide, share: part } = share(far, turned);
				expect(wide, `${far} ${turned}`).toBeGreaterThan(24);
				expect(part, `${far} ${turned}`).toBeLessThan(0.03);
			}
	});

	it("is not there where this camera stands, behind it, or off the picture", () => {
		expect(drawnFrom(eye([0, 0, -1]), shot())).toBeNull();
		expect(drawnFrom(eye([0, 0, -4]), shot())?.strong).toBeCloseTo(0.4);
		expect(drawnFrom(eye([0, 0, -40]), shot())?.strong).toBe(1);
		expect(drawnFrom(eye([0, 0, 40]), shot())).toBeNull();
		expect(drawnFrom(eye([400, 0, -40]), shot())).toBeNull();
	});

	it("points where that camera looks, its mark up", () => {
		// Turned a quarter to the left of -Z is along -X.
		const { into, up } = waysOf(eye([0, 0, 0], [0, 90]).pose);
		expect(into.map((v) => Math.round(v) + 0)).toEqual([-1, 0, 0]);
		expect(up.map((v) => Math.round(v) + 0)).toEqual([0, 1, 0]);
		const drawn = drawnFrom(eye([0, 0, -100]), shot());
		expect(drawn?.at).toEqual([750, 475]);
		for (const [x] of drawn?.frame?.corners ?? []) expect(x).toBeLessThan(0);
		expect(drawn?.frame?.mark[1][1]).toBeLessThan(-10);
	});

	it("is seen from where a second view starts", () => {
		const { pose } = eye([10, 30, 40], [-20, 130]);
		const beside = besideOf(pose);
		const { right, up, into } = waysOf(beside);
		const from = { ...shot(beside.position), right, up, forward: into };
		expect(drawnFrom({ ...eye([0, 0, 0]), pose }, from)).not.toBeNull();
	});
});

/** A view that is moved at once, and the windows whose cameras it shows. */
function set() {
	let pose: CameraPose = { position: [0, 0, 100], rotation: [0, 0], orbit: 50 };
	const frames = new Set<() => void>();
	const heard = { changed: new Set<() => void>(), moved: new Set<() => void>() };
	const hears = (own: Set<() => void>) => (one: () => void) => {
		own.add(one);
		return () => own.delete(one);
	};
	const mode = { shaping: null as unknown, sketching: null };
	const put = (next: CameraPose) => {
		// As a view has it: turned by a whole turn is not turned.
		pose = { ...next, rotation: [next.rotation[0], ((next.rotation[1] + 540) % 360) - 180] };
		for (const one of frames) one();
	};
	const frame = { holder: {} as HTMLElement, shot: shot([0, 0, 100]), hidden: false };
	const view = {
		...{ frameNow: () => frame, onFrame: hears(frames) },
		...{ getState: () => mode, subscribe: hears(new Set()) },
		...{ flyToPose: vi.fn(put), goToPose: vi.fn(put), cameraPose: () => pose },
	};
	let list: Other[] = [];
	const source: OtherSource = {
		list: () => list,
		...{ subscribe: hears(heard.changed), onMoved: hears(heard.moved) },
	};
	const orbs: { drawn: unknown; presses: boolean; go: () => void }[] = [];
	const others = new Others(view as never, (_name, go) => {
		const orb = { drawn: null as unknown, presses: false, go };
		orbs.push(orb);
		return {
			draw: (_holder: HTMLElement, drawn: unknown, presses: boolean) =>
				Object.assign(orb, { drawn, presses }),
			remove: () => Object.assign(orb, { drawn: null }),
		} as never;
	});
	const stop = others.watch(source);
	const tell = (next: Other[], how: "changed" | "moved") => {
		list = next;
		for (const one of heard[how]) one();
	};
	return { view, others, orbs, tell, frame, mode, put, stop, now: () => pose };
}

describe("another window's camera, gone to and followed", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());
	const at = (x: number): Eye => eye([x, 0, 0], [0, 200]);

	it("is there while the window is, hidden when asked, and never in a picture", () => {
		const { others, orbs, tell, frame, mode, put, now, stop } = set();
		expect(others.getState().chosen).toBeNull();
		tell([{ id: "a", number: 1, eye: null }], "changed");
		expect(others.getState().chosen).toBeNull();
		tell([{ id: "a", number: 1, eye: at(1) }], "moved");
		expect(others.getState().chosen).toEqual({ id: "a", number: 1 });
		expect(orbs[0].drawn).not.toBeNull();
		expect(orbs[0].presses).toBe(true);
		others.show(false);
		expect(orbs[0].drawn).toBeNull();
		others.show(true);
		frame.hidden = true;
		put(now());
		expect(orbs[0].drawn).toBeNull();
		frame.hidden = false;
		mode.shaping = {};
		put(now());
		expect(orbs[0].drawn).not.toBeNull();
		expect(orbs[0].presses).toBe(false);
		tell([], "changed");
		expect([orbs[0].drawn, others.getState().chosen]).toEqual([null, null]);
		stop();
	});

	it("is one of several, by its number: chosen, gone to by its orb, and the next one where it leaves", () => {
		const { view, others, orbs, tell, now } = set();
		const three = [1, 2, 3].map((n) => ({ id: `v${n}`, number: n, eye: at(n) }));
		tell(three, "changed");
		expect(others.getState().cameras.map(({ number }) => number)).toEqual([1, 2, 3]);
		expect(others.getState().chosen?.number).toBe(1);
		others.choose("v3");
		expect(view.flyToPose).not.toHaveBeenCalled();
		others.go();
		expect(now().position[0]).toBe(3);
		orbs[1].go();
		expect([now().position[0], others.getState().chosen?.number]).toEqual([2, 2]);

		// Followed, and another chosen: that one is followed.
		others.follow();
		others.choose("v3");
		vi.advanceTimersByTime(400);
		expect(others.getState()).toMatchObject({ following: true, chosen: { number: 3 } });
		tell([three[0], three[1], { ...three[2], eye: at(9) }], "moved");
		expect(now().position[0]).toBe(9);
		tell(three.slice(0, 2), "changed");
		expect(others.getState()).toMatchObject({ following: false, chosen: { number: 1 } });
	});

	it("is gone to once, and followed until the view is moved by hand", () => {
		const { view, others, orbs, tell, put, now } = set();
		tell([{ id: "a", number: 1, eye: at(1) }], "changed");
		orbs[0].go();
		expect(view.flyToPose).toHaveBeenCalledTimes(1);
		tell([{ id: "a", number: 1, eye: at(2) }], "moved");
		expect(now().position[0]).toBe(1);

		others.follow();
		expect(others.getState().following).toBe(true);
		// On its way there: it is not put anywhere meanwhile.
		tell([{ id: "a", number: 1, eye: at(3) }], "moved");
		expect(view.goToPose).not.toHaveBeenCalled();
		vi.advanceTimersByTime(400);
		expect(now().position[0]).toBe(3);
		expect(orbs[0].drawn).toBeNull();
		for (let x = 4; x < 9; x++) tell([{ id: "a", number: 1, eye: at(x) }], "moved");
		expect(now().position[0]).toBe(8);
		expect(others.getState().following).toBe(true);

		put({ ...now(), rotation: [5, 10] });
		expect(others.getState().following).toBe(false);
		tell([{ id: "a", number: 1, eye: at(20) }], "moved");
		expect(now().position[0]).toBe(8);

		// The window closed under it.
		others.follow();
		tell([], "changed");
		expect(others.getState().following).toBe(false);
		vi.advanceTimersByTime(400);
	});
});
