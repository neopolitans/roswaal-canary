/** The list of actions, and which one a press asks for. */

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Action, actions, type Key } from "../src/app/actions/action.js";
import { DESIGN, DOCS, GRAPH, MAP } from "../src/app/actions/graph.js";
import { asks, heard, hint, keysOf, readKey } from "../src/app/actions/keys.js";
import { PLACE, VIEW } from "../src/app/actions/place.js";
import type { KeyPress } from "../src/app/keys.js";

/** Those heard together, by where they are. */
const PLACES: Record<string, readonly Action[]> = {
	graph: Object.values(GRAPH),
	map: Object.values(MAP),
	place: [...Object.values(PLACE), ...Object.values(VIEW)],
	design: [...Object.values(DESIGN), DOCS.find],
};
const ALL = [...new Set(Object.values(PLACES).flat())];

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
			expect(one.keys.length, one.id).toBeGreaterThan(0);
			if (one.tip) expect(one.keys, one.id).toContain(one.tip);
		}
	});

	it("gives a press to one action at most, wherever it is made", () => {
		for (const [where, here] of Object.entries(PLACES))
			for (const mac of [false, true])
				for (const written of new Set(here.flatMap((a) => keysOf(a, mac))))
					for (const held of HELD) {
						const ids = here.filter((a) => asks(press(written, held), a, mac)).map((a) => a.id);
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
		plain: { name: "Plain", keys: ["K"] },
		easy: { name: "Easy", keys: ["J"], loose: ["shift"] },
		sign: { name: "Sign", keys: ["/"] },
		number: { name: "Number", keys: ["1"] },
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

	/** Not moved to the list yet: the bars and modes being rebuilt, and the code editor's own keys. */
	const WAITING = [
		"app/Toolbar.tsx",
		"app/SourceView.tsx",
		"app/CodePanel.tsx",
		"placeEditor/app/shapes/",
		"placeEditor/app/sketches/",
		"placeEditor/app/StatsOverlay.tsx",
		"placeEditor/app/TileDock.tsx",
		"placeEditor/app/Viewport.tsx",
		"placeEditor/app/viewport/viewActions.ts",
	];
	it("asks the list for its key, and has none written by hand", () => {
		const by =
			/[a-z] \((?:Ctrl|Alt|Shift|F\d|Del|Home|[A-Z\d/])(?:\+\w+)*\)["`.]|(?:hint|keys)[:=] ?"(?:Ctrl\+|Alt\+|Shift\+|Del"|F\d"|[A-Z]")/;
		const found: string[] = [];
		for (const root of ["src/app", "src/extensions"])
			for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
				const path = `${root}/${file.replaceAll("\\", "/")}`;
				if (!/\.tsx?$/.test(path) || WAITING.some((one) => path.includes(one))) continue;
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
