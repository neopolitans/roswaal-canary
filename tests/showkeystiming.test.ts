/**
 * Show Keys over time and over the page: what it takes for a key to be held,
 * how nothing stays lit once its release is lost, and where the row goes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flagsOf, type Gesture, type Mod } from "../src/app/showkeys/gestures.js";
import { HeldInputs } from "../src/app/showkeys/heldInputs.js";
import { KeyLayout, keyName, modName } from "../src/app/showkeys/keyNames.js";
import {
	HOLD_MS,
	type KeysHost,
	type KeysView,
	KeysWatch,
	LIT_MS,
	SAID_MS,
} from "../src/app/showkeys/keysWatch.js";
import { type Box, placeKeys, type RowSizes } from "../src/app/showkeys/placeKeys.js";

const key = (name: string, code: string, mods: Mod[] = []) => ({
	key: name,
	code,
	repeat: false,
	...flagsOf(mods),
});
const pointer = (over: object = {}) => ({
	pointerType: "mouse",
	buttons: 0,
	...flagsOf([]),
	...over,
});

describe("what is held", () => {
	it("lets go of a modifier whose release was lost, at the pointer's next move", () => {
		const held = new HeldInputs();
		held.keyDown(key("Shift", "ShiftLeft", ["shift"]));
		expect(held.holding.mods).toEqual(["shift"]);
		// Alt+Tab, say: the release went to another window.
		expect(held.pointer(pointer())).toBe(true);
		expect(held.holding.mods).toEqual([]);
	});

	it("hears a modifier the page never got a key for, as from a tablet's driver", () => {
		const held = new HeldInputs();
		held.pointer(pointer({ pointerType: "pen", shiftKey: true, buttons: 2 }));
		expect(held.holding).toMatchObject({ mods: ["shift"], buttons: 2 });
		expect(held.hand).toBe("pen");
		held.pointerGone();
		expect(held.holding.buttons).toBe(0);
	});

	it("lets go of everything with the window", () => {
		const held = new HeldInputs();
		held.keyDown(key("w", "KeyW"));
		held.keyDown(key("Alt", "AltLeft", ["alt"]));
		held.pointer(pointer({ altKey: true, buttons: 4 }));
		expect(held.letGo()).toBe(true);
		expect(held.holding).toEqual({ mods: [], codes: [], typed: [], buttons: 0 });
		expect(held.letGo()).toBe(false);
	});

	it("holds no key pressed with Cmd, whose release a Mac never sends", () => {
		const held = new HeldInputs();
		held.keyDown(key("w", "KeyW"));
		held.keyDown(key("Meta", "MetaLeft", ["meta"]));
		held.keyDown(key("d", "KeyD", ["meta"]));
		expect(held.holding.codes).toEqual(["KeyW"]);
		held.keyUp(key("Meta", "MetaLeft"));
		expect(held.any).toBe(false);
	});

	it("takes AltGr for the letter it types", () => {
		const held = new HeldInputs();
		const altGr = (k: string) => k === "AltGraph";
		held.keyDown({ ...key("AltGraph", "AltRight", ["ctrl", "alt"]), getModifierState: altGr });
		expect(held.holding.mods).toEqual([]);
	});
});

describe("what is shown, and when", () => {
	const list: Gesture[] = [
		{ mods: ["shift"], caps: [{ act: "drag" }], say: "Move the view" },
		{ mods: [], caps: [{ act: "drag" }], say: "Orbit" },
		{ mods: ["ctrl"], caps: [{ key: "D" }], say: "Duplicate", quiet: true, taken: true },
	];
	let shown: KeysView | null;
	let shows: number;
	let host: { always: boolean; pen: boolean; touch: boolean; doing: boolean; blocked: boolean };
	let watch: KeysWatch;
	const says = () => shown?.hints.map((h) => h.say) ?? null;
	beforeEach(() => {
		vi.useFakeTimers();
		shown = null;
		shows = 0;
		host = { always: false, pen: false, touch: false, doing: false, blocked: false };
		const asked: KeysHost = {
			always: (hand) => host.always || (host.pen && hand === "pen"),
			mac: false,
			touch: () => host.touch,
			gestures: () => (host.blocked ? null : { list, doing: host.doing }),
			show: (view) => {
				shown = view;
				shows++;
			},
		};
		watch = new KeysWatch(asked);
	});
	afterEach(() => {
		watch.stop();
		vi.useRealTimers();
	});
	const shift = () => {
		watch.keyDown(key("Shift", "ShiftLeft", ["shift"]));
		watch.update();
	};

	it("comes out once a key has been held a moment, and goes as it is let go", () => {
		shift();
		expect(shown).toBeNull();
		vi.advanceTimersByTime(HOLD_MS + 20);
		expect(shown?.lead).toEqual([{ text: "Shift", lit: true }]);
		expect(says()).toEqual(["Move the view"]);
		watch.keyUp(key("Shift", "ShiftLeft"));
		watch.update();
		expect(shown).toBeNull();
	});

	it("names a shortcut by itself, once its handler has taken it", () => {
		watch.keyDown(key("Control", "ControlLeft", ["ctrl"]));
		const heard = watch.keyDown(key("d", "KeyD", ["ctrl"]));
		heard?.(false);
		expect(shown).toBeNull();
		heard?.(true);
		expect(shown?.hints).toEqual([
			{
				caps: [
					{ text: "Ctrl", lit: true },
					{ text: "D", lit: true },
				],
				say: "Duplicate",
				done: true,
			},
		]);
		watch.keyUp(key("d", "KeyD", ["ctrl"]));
		watch.keyUp(key("Control", "ControlLeft"));
		watch.update();
		expect(says()).toEqual(["Duplicate"]);
		vi.advanceTimersByTime(SAID_MS + 20);
		expect(shown).toBeNull();
	});

	it("is not brought out by a mouse button, and is by a pen's side button or a node in hand", () => {
		const press = (over: object) => {
			watch.inputs.pointer(pointer(over));
			watch.note();
			watch.update();
			vi.advanceTimersByTime(HOLD_MS + 20);
			return shown !== null;
		};
		expect(press({ buttons: 2 })).toBe(false);
		expect(press({ buttons: 2, pointerType: "pen" })).toBe(true);
		expect(press({ buttons: 0 })).toBe(false);
		host.doing = true;
		expect(press({ buttons: 1 })).toBe(true);
	});

	it("says a pen's at rest where a view asks for that, and not a mouse's", () => {
		host.pen = true;
		const over = (pointerType: string) =>
			watch.inputs.pointer(pointer({ pointerType, buttons: 0 }));
		over("mouse");
		watch.update();
		expect(shown).toBeNull();
		over("pen");
		watch.update();
		expect(says()).toEqual(["Move the view", "Orbit"]);
		over("mouse");
		watch.update();
		expect(shown).toBeNull();
	});

	it("with Always, lights what is down, and a short press a moment longer", () => {
		host.always = true;
		watch.update();
		expect(says()).toEqual(["Move the view", "Orbit"]);
		shift();
		const lit = () => shown?.hints[0].caps[0];
		expect(lit()).toEqual({ text: "Shift", lit: true });
		watch.keyUp(key("Shift", "ShiftLeft"));
		watch.update();
		expect(lit()?.lit).toBe(true);
		vi.advanceTimersByTime(LIT_MS + 20);
		expect(lit()?.lit).toBe(false);
	});

	it("forgets a modifier only the pointer told of, once it has said nothing for a while", () => {
		host.always = true;
		watch.inputs.pointer(pointer({ shiftKey: true }));
		watch.update();
		vi.advanceTimersByTime(HOLD_MS + 20);
		expect(shown?.lead).toHaveLength(1);
		vi.advanceTimersByTime(2000);
		expect(shown?.lead).toHaveLength(0);
		// Its own key is believed until it is let go.
		shift();
		vi.advanceTimersByTime(60_000);
		expect(shown?.lead).toHaveLength(1);
	});

	it("lights a plain drag alone, not the drag Shift would make of it", () => {
		host.always = true;
		watch.inputs.pointer(pointer({ buttons: 1 }));
		watch.update();
		const lit = shown?.hints.filter((h) => h.caps.some((c) => c.act && c.lit));
		expect(lit?.map((h) => h.say)).toEqual(["Orbit"]);
	});

	it("shows nothing on a touch screen until a key is pressed", () => {
		host.always = true;
		host.touch = true;
		watch.update();
		expect(shown).toBeNull();
		shift();
		vi.advanceTimersByTime(HOLD_MS + 20);
		expect(shown).not.toBeNull();
	});

	it("goes under a dialog, and draws again only for something new", () => {
		host.always = true;
		watch.update();
		const before = shows;
		for (let i = 0; i < 20; i++) watch.update();
		expect(shows).toBe(before);
		host.blocked = true;
		watch.update();
		expect(shown).toBeNull();
	});
});

describe("the names on the caps", () => {
	it("are the platform's, and the layout's where a key is known by its place", () => {
		expect([modName("shift", false), modName("shift", true)]).toEqual(["Shift", "⇧ Shift"]);
		expect([modName("ctrl", false), modName("meta", true)]).toEqual(["Ctrl", "⌘"]);
		const layout = new KeyLayout();
		expect(keyName({ key: "W", code: "KeyW" }, layout.letters)).toBe("W");
		// A French keyboard, learnt from the key as it is pressed.
		layout.learn({ key: "z", code: "KeyW", ctrlKey: false, altKey: false });
		expect(keyName({ key: "W", code: "KeyW" }, layout.letters)).toBe("Z");
		expect(keyName({ key: "Escape" }, layout.letters)).toBe("Esc");
	});

	it("come from the browser where it says", async () => {
		const layout = new KeyLayout();
		const map = new Map([["KeyQ", "a"]]);
		expect(await layout.ask({ keyboard: { getLayoutMap: async () => map } })).toBe(true);
		expect(keyName({ key: "Q", code: "KeyQ" }, layout.letters)).toBe("A");
		const refuses = { getLayoutMap: () => Promise.reject(new Error("no")) };
		expect(await layout.ask({ keyboard: refuses })).toBe(false);
	});
});

describe("where the row goes", () => {
	const page: Box = { x: 0, y: 0, w: 1500, h: 950 };
	const sizes: RowSizes = {
		widths: [150, 90, 120, 110, 160],
		lead: 0,
		line: 24,
		gapX: 16,
		gapY: 6,
		padX: 10,
		padY: 7,
	};
	const dock: Box = { x: 384, y: 884, w: 731, h: 56 };
	const meets = (a: Box, b: Box) =>
		a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

	it("is in the corner chosen, on one line where that is free", () => {
		expect(placeKeys(page, [], "left", sizes)).toMatchObject({ x: 10, y: 902, h: 38, count: 5 });
		const right = placeKeys(page, [], "right", sizes);
		expect((right?.x ?? 0) + (right?.w ?? 0)).toBe(1490);
	});

	it("covers nothing at any size, and says less where there is less room", () => {
		for (let w = 340; w <= 2560; w += 60)
			for (const h of [380, 640, 768, 1080, 1440])
				for (const side of ["left", "right"] as const) {
					const covers: Box[] = [
						{ x: 10, y: 58, w: 260, h: h * 0.6 },
						{ x: w - 300, y: 58, w: 290, h: h - 70 },
						{ x: w / 2 - 170, y: h - 66, w: 340, h: 56 },
						{ x: w / 2 - 60, y: h - 112, w: 120, h: 36 },
					];
					const at = placeKeys({ x: 0, y: 0, w, h }, covers, side, sizes);
					if (!at) continue;
					expect(at.count).toBeGreaterThan(0);
					expect(at.x).toBeGreaterThanOrEqual(0);
					expect(at.x + at.w).toBeLessThanOrEqual(w);
					expect(at.y + at.h).toBeLessThanOrEqual(h);
					expect(
						covers.filter((c) => meets(at, c)),
						`${w}x${h} ${side}`,
					).toEqual([]);
				}
	});

	it("stays where it was as what it says changes, while there is room", () => {
		const was = placeKeys(page, [dock], "left", sizes);
		const more = { ...sizes, widths: [...sizes.widths, 200] };
		const now = placeKeys(page, [dock], "left", more, was);
		expect((now?.y ?? 0) + (now?.h ?? 0)).toBe((was?.y ?? 0) + (was?.h ?? 0));
	});

	it("is nowhere where everything is covered", () => {
		expect(placeKeys(page, [page], "left", sizes)).toBeNull();
	});
});
