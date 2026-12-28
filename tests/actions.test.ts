/** The list of actions, and which one a press asks for. */

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Action, actions, type Key } from "../src/app/actions/action.js";
import { DESIGN, DOCS, GRAPH, MAP } from "../src/app/actions/graph.js";
import { asks, heard, hint, keysOf, readKey } from "../src/app/actions/keys.js";
import { ACTIONS } from "../src/app/actions/list.js";
import { APP } from "../src/app/actions/more.js";
import { PLACE, TURNS, VIEW } from "../src/app/actions/place.js";
import { SCULPT, SKETCH } from "../src/app/actions/sculpt.js";
import type { KeyPress } from "../src/app/keys.js";

const ANY = Object.values(APP);
/** Those heard together, by where they are. */
const PLACES: Record<string, readonly Action[]> = {
	graph: [...Object.values(GRAPH), ...ANY],
	map: [...Object.values(MAP), ...ANY],
	place: [...Object.values(PLACE), ...Object.values(VIEW), ...Object.values(TURNS), ...ANY],
	sculpt: [...Object.values(SCULPT), ...Object.values(TURNS), ...ANY],
	sketch: [...Object.values(SKETCH), ...Object.values(TURNS), ...ANY],
	design: [...Object.values(DESIGN), DOCS.find, ...ANY],
};
const ALL = ACTIONS;

/** The press of a key as it is written, with more held. */
function press(written: Key, more: Partial<KeyPress> = {}): KeyPress {
	const { held, key, code } = readKey(written);
	return {
		key,
		code: code ?? (/^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : ""),
		ctrlKey: held.includes("ctrl"),
		altKey: held.includes("alt"),
		shiftKey: held.includes("shift"),
		metaKey: false,
		...more,
	};
}
const HELD = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({
	ctrlKey: (n & 1) !== 0,
	altKey: (n & 2) !== 0,
	shiftKey: (n & 4) !== 0,
}));

describe("the list", () => {
	it("has each once, with a name and a key", () => {
		expect(new Set(ALL.map((a) => a.id)).size).toBe(ALL.length);
		for (const one of ALL) {
			expect(one.name).not.toBe("");
			if (one.tip) expect(one.keys, one.id).toContain(one.tip);
		}
	});

	it("gives a press to one action at most, wherever it is made", () => {
		for (const [where, here] of Object.entries(PLACES))
			for (const mac of [false, true])
				for (const written of new Set(here.flatMap((a) => keysOf(a, mac))))
					for (const held of HELD) {
						const of = (some: readonly Action[]) =>
							some.filter((a) => asks(press(written, held), a, mac)).map((a) => a.id);
						// One that has just that key comes before one that lets more be held with its own.
						const own = of(here.map((a) => ({ ...a, loose: [] })));
						const ids = own.length > 0 ? own : of(here);
						expect(ids.length, `${where}: ${written}, ${ids.join(" and ")}`).toBeLessThan(2);
					}
	});

	it("hears each action by every key it has, with Cmd as with Ctrl", () => {
		for (const mac of [false, true])
			for (const one of ALL)
				for (const written of keysOf(one, mac)) {
					const e = press(written);
					expect(asks(e, one, mac), `${one.id}: ${written}`).toBe(true);
					expect(asks({ ...e, ctrlKey: false, metaKey: e.ctrlKey }, one, mac)).toBe(true);
				}
	});
});

describe("a key as it is written", () => {
	it("is what is held, and the key", () => {
		expect(readKey("Ctrl+Shift+L")).toEqual({ held: ["ctrl", "shift"], key: "l" });
		expect(readKey("Del")).toEqual({ held: [], key: "Delete" });
		expect(readKey("+")).toEqual({ held: [], key: "+" });
		expect(readKey("Ctrl++")).toEqual({ held: ["ctrl"], key: "+" });
		// With Alt a Mac types another letter: the key in that place.
		expect(readKey("Ctrl+Alt+G")).toEqual({ held: ["ctrl", "alt"], key: "g", code: "KeyG" });
	});
});

describe("a press", () => {
	const table = actions("graph", {
		plain: { name: "Plain", icon: "plus", keys: ["K"] },
		easy: { name: "Easy", icon: "plus", keys: ["J"], loose: ["shift"] },
		sign: { name: "Sign", icon: "plus", keys: ["/"] },
		number: { name: "Number", icon: "plus", keys: ["1"] },
	});

	it("is an action's only with what its key says held", () => {
		expect(heard(press("K"), table)).toBe("plain");
		expect(heard(press("K", { shiftKey: true }), table)).toBeNull();
		expect(heard(press("K", { ctrlKey: true }), table)).toBeNull();
		expect(heard(press("J", { shiftKey: true }), table)).toBe("easy");
		expect(heard(press("J", { altKey: true }), table)).toBeNull();
	});

	it("may have Shift where the keyboard needs it to type the sign or the number", () => {
		expect(heard(press("/", { code: "Digit7", shiftKey: true }), table)).toBe("sign");
		expect(heard(press("1", { code: "Digit1", shiftKey: true }), table)).toBe("number");
		expect(heard(press("!", { code: "Digit1", shiftKey: true }), table)).toBeNull();
	});
});

it("reads Ctrl+Alt+G by its place, and not with Shift as well", () => {
	const folder = press("Ctrl+Alt+G", { key: "©" });
	expect(asks(folder, PLACE.groupFolder)).toBe(true);
	expect(asks({ ...folder, key: "˝", shiftKey: true }, PLACE.groupFolder)).toBe(false);
});

describe("a hint", () => {
	it("ends with the key", () => {
		expect(hint("Undo", GRAPH.undo)).toBe("Undo (Ctrl+Z)");
		expect(hint("Redo", GRAPH.redo)).toBe("Redo (Ctrl+Y)");
		expect(hint("Nothing", { ...GRAPH.undo, keys: [] })).toBe("Nothing");
	});

	it("asks for its key, which is there where a keyboard is, and has none written by hand", () => {
		const by =
			/[a-z] \((?:Ctrl|Alt|Shift|F\d|Del|Home|[A-Z\d/])(?:\+\w+)*\)["`.]|(?:hint|keys)[:=] ?"(?:Ctrl\+|Alt\+|Shift\+|Del"|F\d"|[A-Z]"|[[{] )/;
		const found: string[] = [];
		for (const root of ["src/app", "src/extensions"])
			for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
				const path = `${root}/${file.replaceAll("\\", "/")}`;
				if (!/\.tsx?$/.test(path)) continue;
				readFileSync(path, "utf8")
					.split("\n")
					.forEach((line, i) => {
						if (!/^\s*(?:\*|\/[/*])/.test(line) && by.test(line))
							found.push(`${path}:${i + 1} ${line.trim()}`);
					});
			}
		expect(found).toEqual([]);
	});
});
