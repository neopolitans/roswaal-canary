/** The 3D view by the number pad: which side is which, steps that end square, and what the controller does with a press. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heard, insteadOf, keysOf } from "../src/app/actions/keys.js";
import { ACTIONS } from "../src/app/actions/list.js";
import { TURNS, type TurnKey } from "../src/app/actions/place.js";
import { keptByBrowser } from "../src/app/actions/writtenKey.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	ALONG,
	type Heading,
	PITCH,
	turned,
} from "../src/extensions/placeEditor/app/viewport/turns.js";

/** From what is looked at to the camera, to a thousandth. */
const stands = ({ yaw, pitch }: Heading) =>
	[Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)].map(
		(v) => Math.round(v * 100) / 100 + 0,
	);
const go = (from: Heading, ...turns: TurnKey[]) =>
	turns.reduce<Heading>((at, turn) => turned(turn, at) ?? at, from);
const some: Heading = { yaw: 0.7, pitch: 0.4 };

describe("the sides", () => {
	it("are Roblox's own: Front from -Z, Right from +X, Top from +Y", () => {
		expect(stands(go(some, "front"))).toEqual([0, 0, -1]);
		expect(stands(go(some, "behind"))).toEqual([0, 0, 1]);
		expect(stands(go(some, "right"))).toEqual([1, 0, 0]);
		expect(stands(go(some, "left"))).toEqual([-1, 0, 0]);
		expect(stands(go(some, "top"))).toEqual([0, 1, 0]);
		expect(stands(go(some, "bottom"))).toEqual([0, -1, 0]);
	});

	it("are the ball's ends, one each", () => {
		for (const [end, { turn, yaw, pitch }] of Object.entries(ALONG)) {
			expect(TURNS[turn].words).toContain(end);
			expect(turned(turn, { yaw: 0.1, pitch: 0.4 })).toEqual({ yaw, pitch });
		}
	});

	it("turn no further about the up axis than they must, from any way one faces", () => {
		const round = (to: number, from: number) =>
			Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from)));
		const quarters = [0, 1, 2, 3].map((n) => (n * Math.PI) / 2);
		for (let i = -36; i < 36; i++) {
			const from = { yaw: (i * Math.PI) / 12 + 0.01, pitch: 0.3 };
			for (const turn of ["top", "bottom"] as const) {
				const { yaw } = go(from, turn);
				expect(round(yaw, from.yaw)).toBeLessThanOrEqual(Math.PI / 4 + 1e-9);
				expect(round(yaw, from.yaw)).toBeCloseTo(
					Math.min(...quarters.map((q) => round(q, from.yaw))),
					9,
				);
				// And no whole turn on the way there.
				expect(Math.abs(yaw - from.yaw)).toBeLessThan(1);
				expect(go(from, turn, turn)).toEqual(go(from, turn));
			}
		}
		expect(go(some, "front", "top").yaw).toBe(Math.PI);
	});
});

describe("steps", () => {
	it("are 15 degrees, to the camera's right and up, and six are square to the next side", () => {
		expect(go(some, "stepRight").yaw - some.yaw).toBeCloseTo(Math.PI / 12, 12);
		expect(go(some, "stepUp").pitch - some.pitch).toBeCloseTo(Math.PI / 12, 12);
		const six = (turn: TurnKey) => Array.from({ length: 6 }, () => turn);
		expect(stands(go(some, "behind", ...six("stepRight")))).toEqual([1, 0, 0]);
		expect(go(some, "front", ...six("stepUp")).pitch).toBe(PITCH);
		expect(go(some, "top", ...six("stepDown")).pitch).toBe(0);
	});

	it("go round to the other side as high as before, and back", () => {
		const there = go(some, "round");
		expect(there.pitch).toBe(some.pitch);
		expect(stands(there).map((v, a) => (a === 1 ? v : -v + 0))).toEqual(stands(some));
	});
});

describe("Ctrl on the pad, which a browser's tabs have", () => {
	afterEach(() => vi.unstubAllGlobals());
	const shownAs = (mode: string) =>
		vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes(`: ${mode})`) }));
	const press = { altKey: false, ctrlKey: true, metaKey: false, shiftKey: false };
	const at = (n: number) => ({ ...press, key: String(n), code: `Numpad${n}` });
	const three = [TURNS.behind, TURNS.left, TURNS.bottom];

	it("is said nowhere in a tab: how else to get there is", () => {
		shownAs("browser");
		for (const mac of [false, true]) {
			expect(three.flatMap((one) => keysOf(one, mac))).toEqual([]);
			for (const one of ACTIONS)
				for (const key of keysOf(one, mac)) expect(key).not.toMatch(/^Ctrl\+Num /);
		}
		expect(insteadOf(TURNS.behind)).toBe("Num 1, then Num 9");
		expect(insteadOf(TURNS.left)).toBe("Num 3, then Num 9");
		// Round to the other side from the top is still the top.
		expect(insteadOf(TURNS.bottom)).not.toMatch(/Num/);
		expect(insteadOf(TURNS.front)).toBe("");
		expect([1, 3, 7].map((n) => heard(at(n), TURNS))).toEqual([null, null, null]);
		expect(keptByBrowser("Ctrl+Num 1", false)).toBe("changes tab");
	});

	it("gets there by what is said", () => {
		expect(stands(go(some, "front", "round"))).toEqual(stands(go(some, "behind")));
		expect(stands(go(some, "right", "round"))).toEqual(stands(go(some, "left")));
	});

	it("is Roswaal's in a window with no tabs", () => {
		shownAs("standalone");
		expect(three.map((one) => keysOf(one)[0])).toEqual(["Ctrl+Num 1", "Ctrl+Num 3", "Ctrl+Num 7"]);
		expect([1, 3, 7].map((n) => heard(at(n), TURNS))).toEqual(["behind", "left", "bottom"]);
		expect(insteadOf(TURNS.behind)).toBe("");
		expect(keptByBrowser("Ctrl+Num 1", false)).toBeNull();
	});
});

describe("a press of the pad", () => {
	let frames: ((now: number) => void)[] = [];
	let now = 0;
	let reduced = false;
	beforeEach(() => {
		frames = [];
		now = 1000;
		reduced = false;
		vi.stubGlobal("requestAnimationFrame", (run: (now: number) => void) => frames.push(run));
		vi.spyOn(performance, "now").mockImplementation(() => now);
		vi.stubGlobal("document", {
			addEventListener: () => undefined,
			querySelector: () => null,
			documentElement: { dataset: {} },
		});
		vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});
	const later = (ms: number) => {
		now += ms;
		for (const run of frames.splice(0)) run(now);
	};
	function set() {
		const c = new ViewportController(() => undefined) as unknown as {
			cam: Heading & { dist: number };
			view: unknown;
			drag: unknown;
			state: object;
			redraw(): void;
			steerNearer(by: number, begins: boolean): void;
			keys(): { first(): void; down(e: unknown): void };
		};
		c.redraw = () => undefined;
		c.view = {};
		const near = vi.fn();
		c.steerNearer = near;
		const keys = c.keys();
		const press = (code: string, more: object = {}) => {
			const e = {
				...{ key: "End", code, target: null, repeat: false, defaultPrevented: false },
				...{ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false },
				...{ preventDefault: vi.fn(), ...more },
			};
			keys.first();
			keys.down(e);
			return e;
		};
		return { c, press, near };
	}

	it("turns the view in 0.26 s, and ends just square", () => {
		const { c, press } = set();
		expect(press("Numpad3").preventDefault).toHaveBeenCalled();
		later(100);
		expect(c.cam.yaw).not.toBe(Math.PI / 2);
		later(160);
		expect([c.cam.yaw, c.cam.pitch]).toEqual([Math.PI / 2, 0]);
		expect(frames).toEqual([]);
	});

	it("goes on from where the last one ends, pressed again on the way", () => {
		const { c, press } = set();
		press("Numpad1");
		later(50);
		for (let i = 0; i < 6; i++) press("Numpad6", { repeat: i > 0 });
		later(300);
		expect(c.cam.yaw).toBeCloseTo(Math.PI * 1.5, 12);
		expect(c.cam.pitch).toBe(0);
	});

	it("goes the short way and never past it, whatever it was turned to before", () => {
		for (let i = 0; i < 24; i++)
			for (const code of ["Numpad1", "Numpad3", "Numpad7"]) {
				const { c, press } = set();
				const from = (i * Math.PI) / 12 - 7;
				c.cam.yaw = from;
				press(code);
				const seen = [from];
				for (let ms = 0; ms < 320; ms += 16) {
					later(16);
					seen.push(c.cam.yaw);
				}
				const whole = (v: number) => Math.round((v / Math.PI / 2) * 1e6) % 1e6 === 0;
				const last = seen.length - 1;
				// The end is written as the side's own heading, the same way round or not.
				const moves = seen.slice(1).map((v, j) => {
					const d = v - seen[j];
					return Math.atan2(Math.sin(d), Math.cos(d));
				});
				const all = moves.reduce((a, b) => a + b, 0);
				expect(Math.abs(all)).toBeLessThanOrEqual(Math.PI + 1e-6);
				for (const d of moves) expect(d * Math.sign(all || 1)).toBeGreaterThanOrEqual(-1e-6);
				expect(whole(seen[last] - from - all)).toBe(true);
			}
	});

	it("is there at once with less motion", () => {
		reduced = true;
		const { c, press } = set();
		c.cam.yaw = 0.1;
		press("Numpad7");
		expect([c.cam.yaw, c.cam.pitch]).toEqual([0, PITCH]);
	});

	it("does nothing while a part is held, a list had it, or somebody types", () => {
		const { c, press } = set();
		const was = { ...c.cam };
		press("Numpad3", { defaultPrevented: true });
		press("Numpad3", { target: { closest: () => ({}) } });
		press("Numpad9", { repeat: true });
		c.drag = {};
		press("Numpad3");
		c.drag = null;
		const { state } = c;
		c.state = { ...state, sketching: { isDrawing: true } };
		press("Numpad3");
		later(300);
		expect(c.cam).toEqual(was);
	});

	it("goes nearer and farther", () => {
		const { press, near } = set();
		press("NumpadAdd");
		press("NumpadSubtract", { repeat: true });
		expect(near.mock.calls).toEqual([
			[1 / 1.2, true],
			[1.2, false],
		]);
	});
});
