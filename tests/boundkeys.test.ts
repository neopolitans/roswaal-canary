/** Keys as they are set: a person's own, a hand's, one at a time, and as a file. */

import { afterEach, describe, expect, it } from "vitest";
import type { Action, Key } from "../src/app/actions/action.js";
import {
	boundFile,
	type Hands,
	openedFile,
	readBound,
	setBound,
} from "../src/app/actions/bound.js";
import { SETS } from "../src/app/actions/hands.js";
import { asks, hint, isOwn, keyFor, keysOf, meets, readKey } from "../src/app/actions/keys.js";
import { ACTIONS, actionOf } from "../src/app/actions/list.js";
import { Waiting } from "../src/app/actions/oneAtATime.js";
import { flyCode, HOLD, PLACE, VIEW } from "../src/app/actions/place.js";
import { keptByBrowser, writtenKey } from "../src/app/actions/writtenKey.js";
import { graphKey } from "../src/app/graphPresses.js";
import type { KeyPress } from "../src/app/keys.js";
import { undoKey } from "../src/app/placeHistory.js";
import { categoriesFor, openingPage, pagesIn } from "../src/app/settingsList.js";
import { shapeKey } from "../src/extensions/placeEditor/app/shapes/gestures.js";
import { sketchKey } from "../src/extensions/placeEditor/app/sketches/gestures.js";
import { actionForKey } from "../src/extensions/placeEditor/app/viewport/viewActions.js";

afterEach(() => setBound({ hands: "both", own: {}, oneAtATime: false }));

const press = (written: Key): KeyPress => {
	const { held, key, code } = readKey(written);
	return {
		key,
		code:
			code ??
			(/^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : ""),
		ctrlKey: held.includes("ctrl"),
		altKey: held.includes("alt"),
		shiftKey: held.includes("shift"),
		metaKey: false,
	};
};
const HANDS: readonly Hands[] = ["both", "left", "right"];

describe("the keys of each hand", () => {
	it("are for actions there are", () => {
		for (const set of Object.values(SETS))
			for (const id of Object.keys(set)) expect(actionOf(id), id).toBeDefined();
	});

	it.each(HANDS)("give a key to one action at most in each place: %s", (hands) => {
		setBound({ hands });
		// The grid another way, and what flies a part being dragged, are asked for only meanwhile.
		const meanwhile = new Set<Action>([HOLD.quarter, HOLD.tilt]);
		for (const one of ACTIONS)
			for (const key of keysOf(one)) {
				const e = press(key);
				const taken = ACTIONS.filter(
					(other) =>
						other !== one &&
						!meanwhile.has(one) &&
						!meanwhile.has(other) &&
						one.where === other.where &&
						isOwn(e, other),
				);
				expect(
					taken.map((other) => other.id),
					`${one.id} on ${key}`,
				).toEqual([]);
			}
	});

	/** Where each hand does not reach on an English keyboard, the other away. */
	const FAR = {
		left: /^(?:[7-90YUIOPHJKLNM[\]{}\-=;',./?]|Enter|Del|Backspace|Home|End|F(?:[7-9]|1\d))$/,
		right: /^(?:[1-5`QWERTASDFGZXCVB]|F[1-5])$/,
	};
	it.each(["left", "right"] as const)("are all under it, or on its own: %s", (hands) => {
		setBound({ hands });
		const far = ACTIONS.filter(
			(one) =>
				keysOf(one).length > 0 &&
				keysOf(one).every((key) => {
					const parts = key.split(/\+(?=.)/);
					// With a modifier held by the same hand a letter by it is within reach, as Ctrl+C is.
					return FAR[hands].test(parts[parts.length - 1]) && parts.length === 1;
				}),
		);
		expect(far.map((one) => `${one.id} ${keysOf(one)[0]}`)).toEqual([]);
	});

	it("are heard, and the ones they moved from are not", () => {
		setBound({ hands: "right" });
		expect(actionForKey(press("8"))).toBe("move");
		expect(actionForKey(press("2"))).toBeNull();
		expect(undoKey(press(","))).toBe("undo");
		expect(graphKey(press("N"))).toBe("duplicate");
		expect(shapeKey(press("Shift+H"))).toBe("bare");
		expect(shapeKey(press("H"))).toBe("grid");
		setBound({ hands: "left" });
		expect(sketchKey(press("1"))).toBe("pencil");
		expect(shapeKey(press("Shift+D"))).toBe("wider");
		expect(actionForKey(press("Shift+F"))).toBe("fit");
	});

	it("fly from where they are", () => {
		expect([flyCode("KeyW"), flyCode("KeyE"), flyCode("KeyI")]).toEqual(["KeyW", "KeyE", null]);
		setBound({ hands: "right" });
		expect(["KeyI", "KeyJ", "KeyK", "KeyL", "KeyU", "KeyO"].map(flyCode)).toEqual([
			"KeyW",
			"KeyA",
			"KeyS",
			"KeyD",
			"KeyQ",
			"KeyE",
		]);
		expect(flyCode("KeyW")).toBeNull();
	});
});

describe("a person's own key", () => {
	it("is the one heard and said, whichever hand is chosen", () => {
		setBound({ own: { "place.duplicate": ["Ctrl+J"] }, hands: "right" });
		expect(keyFor(PLACE.duplicate)).toBe("Ctrl+J");
		expect(hint("A copy", PLACE.duplicate)).toBe("A copy (Ctrl+J)");
		expect(asks(press("Ctrl+J"), PLACE.duplicate)).toBe(true);
		expect(asks(press("Ctrl+D"), PLACE.duplicate)).toBe(false);
	});

	it("is not said where there is none", () => {
		setBound({ own: { "place.duplicate": [] } });
		expect(hint("A copy", PLACE.duplicate)).toBe("A copy");
		expect(asks(press("Ctrl+D"), PLACE.duplicate)).toBe(false);
	});

	it("comes before a key that lets more be held with it", () => {
		expect(graphKey(press("Shift+P"))).toBe("preview");
		setBound({ own: { "graph.realign": ["Shift+P"] } });
		expect(graphKey(press("Shift+P"))).toBe("realign");
		expect(graphKey(press("P"))).toBe("preview");
	});

	it("is only that, with nothing more held", () => {
		setBound({ own: { "graph.comment": ["M"] } });
		expect(graphKey(press("M"))).toBe("comment");
		expect(graphKey(press("Shift+M"))).toBeNull();
	});
});

describe("presses that did something beside their key", () => {
	it("no longer do, with Alt, nor with Shift and Ctrl but for the few people use", () => {
		for (const key of ["Alt+A", "Alt+C", "Alt+P", "Ctrl+Alt+Z", "Ctrl+Shift+D", "Ctrl+Shift+K"])
			expect(graphKey(press(key)), key).toBeNull();
		for (const key of ["Shift+F", "Alt+F", "Shift+Home"])
			expect(actionForKey(press(key)), key).toBeNull();
	});

	it("still do where Shift may well be held from picking several, and for two habits", () => {
		expect(graphKey(press("Shift+A"))).toBe("align");
		expect(graphKey(press("Shift+C"))).toBe("comment");
		expect(graphKey(press("Shift+P"))).toBe("preview");
		expect(graphKey(press("Shift+Del"))).toBe("delete");
		expect(graphKey(press("Ctrl+Shift+V"))).toBe("paste");
		expect(graphKey(press("Ctrl+Shift+S"))).toBe("compile");
	});
});

describe("[ and ] on a keyboard that types them only with AltGr", () => {
	it("are the keys in their place", () => {
		const e = { ctrlKey: false, altKey: false, metaKey: false };
		expect(shapeKey({ ...e, shiftKey: false, key: "ü", code: "BracketLeft" })).toBe("narrower");
		expect(shapeKey({ ...e, shiftKey: true, key: "*", code: "BracketRight" })).toBe("thicker");
		expect(shapeKey({ ...e, shiftKey: false, key: "Dead", code: "BracketLeft" })).toBe("narrower");
		// Dvorak has / there, which is Isolate.
		expect(shapeKey({ ...e, shiftKey: false, key: "/", code: "BracketLeft" })).toBeNull();
	});
});

describe("where two actions meet", () => {
	it("is in the same place, or where one is everywhere, or heard in the other's", () => {
		const find = actionOf("any.find") as Action;
		expect(meets(PLACE.undo, VIEW.focus)).toBe(true);
		expect(meets(PLACE.undo, actionOf("graph.undo") as Action)).toBe(false);
		expect(meets(find, PLACE.undo)).toBe(true);
		expect(meets(VIEW.fit, actionOf("sketch.ink") as Action)).toBe(true);
	});
});

describe("one at a time", () => {
	it("keeps a key let go of for the next, and lets go of it pressed again", () => {
		const waits = new Waiting();
		waits.down("Shift");
		expect(waits.up("Shift")).toBe(true);
		waits.down("Control");
		waits.up("Control");
		expect(waits.now).toEqual(["shift", "ctrl"]);
		waits.down("Shift");
		waits.up("Shift");
		expect(waits.now).toEqual(["ctrl"]);
		expect(waits.clear()).toBe(true);
		expect(waits.now).toEqual([]);
	});

	it("does not keep one that was held with something", () => {
		const waits = new Waiting();
		waits.down("Shift");
		waits.down("a");
		expect(waits.up("Shift")).toBe(false);
		waits.down("Shift");
		waits.spoil();
		expect(waits.up("Shift")).toBe(false);
		expect(waits.now).toEqual([]);
	});
});

describe("a file of keys", () => {
	const known = (id: string) => actionOf(id) !== undefined;

	it("comes back as it was saved", () => {
		setBound({ hands: "left", own: { "place.duplicate": ["Ctrl+J"], "graph.copy": [] } });
		expect(openedFile(boundFile(), known)).toEqual({
			hands: "left",
			match: null,
			own: { "place.duplicate": ["Ctrl+J"], "graph.copy": [] },
			left: 0,
		});
	});

	it("leaves out what is for no action here, and says how many", () => {
		const text = JSON.stringify({ roswaalKeys: 1, keys: { "place.undo": ["Z"], "x.y": ["Q"] } });
		expect(openedFile(text, known)).toEqual({
			hands: "both",
			match: null,
			own: { "place.undo": ["Z"] },
			left: 1,
		});
	});

	it("is nothing for a file that is not one, and never more than keys", () => {
		expect(openedFile("no", known)).toBeNull();
		expect(openedFile("null", known)).toBeNull();
		expect(openedFile('{"keys":{}}', known)).toBeNull();
		const odd = { keys: { "place.undo": [3], "place.redo": "Z", "place.save": ["x".repeat(99)] } };
		expect(readBound(odd).own).toEqual({});
		expect(readBound({ hands: "third", oneAtATime: "yes" })).toMatchObject({
			hands: "both",
			oneAtATime: false,
		});
	});
});

describe("a key pressed to be set", () => {
	const at = (key: string, code: string, more: Partial<KeyPress> = {}): KeyPress => ({
		key,
		code,
		ctrlKey: false,
		altKey: false,
		shiftKey: false,
		metaKey: false,
		...more,
	});

	it("is written as it is heard, on any keyboard", () => {
		expect(writtenKey(at("j", "KeyJ", { ctrlKey: true }))).toBe("Ctrl+J");
		expect(writtenKey(at("J", "KeyJ", { metaKey: true, shiftKey: true }))).toBe("Ctrl+Shift+J");
		expect(writtenKey(at("о", "KeyJ", { ctrlKey: true }))).toBe("Ctrl+J");
		expect(writtenKey(at("©", "KeyG", { altKey: true }))).toBe("Alt+G");
		expect(writtenKey(at("&", "Digit1"))).toBe("1");
		expect(writtenKey(at("/", "Digit7", { shiftKey: true }))).toBe("/");
		expect(writtenKey(at("Delete", "Delete", { shiftKey: true }))).toBe("Shift+Del");
		expect(writtenKey(at(" ", "Space"))).toBe("Space");
		expect(writtenKey(at("End", "Numpad1", { ctrlKey: true }))).toBe("Ctrl+Num 1");
		for (const key of ["Shift", "Control", "Dead", "Process"])
			expect(writtenKey(at(key, ""))).toBeNull();
	});

	it("is heard again as what it was written", () => {
		for (const e of [
			at("j", "KeyJ", { ctrlKey: true }),
			at("о", "KeyJ", { ctrlKey: true, shiftKey: true }),
			at("é", "Digit2"),
			at("5", "Numpad5"),
			at("+", "NumpadAdd", { ctrlKey: true }),
			at("F8", "F8", { shiftKey: true }),
			at("©", "KeyG", { altKey: true, ctrlKey: true }),
			at("/", "Digit7", { shiftKey: true }),
		]) {
			setBound({ own: { "place.duplicate": [writtenKey(e) ?? ""] } });
			expect(asks(e, PLACE.duplicate), writtenKey(e) ?? "").toBe(true);
		}
	});

	it("is known where the browser keeps it", () => {
		expect(keptByBrowser("Ctrl+W", false)).toBe("closes the tab");
		expect(keptByBrowser("Ctrl+3", false)).toBe("changes tab");
		expect(keptByBrowser("Ctrl+H", true)).toBe("hides the browser");
		expect(keptByBrowser("Ctrl+H", false)).toBeNull();
	});

	it("is none the shipped sets have, of those the browser keeps", () => {
		for (const hands of HANDS) {
			setBound({ hands });
			for (const one of ACTIONS)
				for (const key of keysOf(one)) expect(keptByBrowser(key, false), key).toBeNull();
		}
	});
});

describe("Settings", () => {
	it("has Keys only with a keyboard", () => {
		const pages = (keyboard: boolean) =>
			pagesIn(categoriesFor("editor", true, keyboard)).map((page) => page.id);
		expect(pages(true)).toContain("keys");
		expect(pages(false)).not.toContain("keys");
		expect(
			openingPage(pagesIn(categoriesFor("editor", true, true)), { tab: "keys" }, null).id,
		).toBe("keys");
	});
});
