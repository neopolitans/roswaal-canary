/**
 * Show Keys against what the handlers do: every key and gesture it can say is
 * put to the function, or the handler, that hears it, and the documentation
 * has each. What is said is made from those functions, so the ways to go wrong
 * are a handler that stops asking them, a key said in the wrong place, and a
 * page that does not know: those are what this looks for.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, historyKeymap } from "@codemirror/commands";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	addsToGraph,
	addsToMap,
	graphDrag,
	graphKey,
	mapDrag,
	mapKey,
} from "../src/app/graphPresses.js";
import { CODE_KEYS, codeGestures } from "../src/app/showkeys/codeGestures.js";
import {
	type Ask,
	flagsOf,
	type Gesture,
	gestureOfKey,
	isKey,
	type Mod,
	pick,
} from "../src/app/showkeys/gestures.js";
import { type GraphWhere, graphGestures, mapGestures } from "../src/app/showkeys/graphGestures.js";
import { treeGestures } from "../src/app/showkeys/placeGestures.js";
import { type Block, blockStrings, buildSite, findPage } from "../src/core/docs/site.js";
import { BUILTIN_NODES, createRegistry } from "../src/core/nodes/index.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { dragMode } from "../src/extensions/placeEditor/app/viewport/tools.js";
import {
	turnGestures,
	type ViewWhere,
	viewGestures,
} from "../src/extensions/placeEditor/app/viewport/viewGestures.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const ask = (over: Partial<Ask> & { mods?: Mod[]; codes?: string[] } = {}): Ask => {
	const { mods = [], codes = [], ...rest } = over;
	return {
		hand: "mouse",
		mac: false,
		holding: { mods, codes, typed: codes.map((c) => c.slice(3)), buttons: 0 },
		dropping: null,
		typing: false,
		...rest,
	};
};
const graph: GraphWhere = {
	logic: false,
	keys: true,
	locked: false,
	selected: 0,
	undoes: false,
	redoes: false,
	doing: null,
	wheel: "zoom",
	pictures: true,
};
const view: ViewWhere = {
	tool: "select",
	boxSelect: false,
	editable: true,
	scaleBoth: false,
	pivot: null,
	dragging: null,
	tiling: false,
	isolated: false,
	altSteps: false,
	clickTaken: false,
	scrolled: null,
	picked: 0,
	renames: false,
	ungroups: false,
	touch: false,
	undoes: false,
	redoes: false,
	saves: false,
};
const picked = {
	picked: 2,
	renames: true,
	ungroups: true,
	undoes: true,
	redoes: true,
	saves: true,
};

/** A gesture as a line: Shift+drag: Move the view. */
const line = (g: Gesture) =>
	`${[...g.mods, ...g.caps.map((c) => (isKey(c) ? c.key : [c.act, c.on].filter(Boolean).join(" ")))].join("+")}: ${g.say}`;
const said = (list: readonly Gesture[], mods: Mod[] = [], most = 6) => {
	const { lead, hints } = pick(list, ask({ mods }).holding, most);
	expect(lead).toEqual(mods);
	return hints.map(line);
};

describe("what the 3D view says", () => {
	it("tells a pen how to move the view, first of all", () => {
		expect(said(viewGestures(view, ask({ hand: "pen" })), [], 5)).toEqual([
			"ctrl+drag: Zoom",
			"shift+drag: Move the view",
			"drag: Orbit",
			"rightDrag: Look around",
			"W+A+S+D: Fly",
		]);
		const press = { pointerType: "pen", shiftKey: true, altKey: false };
		expect(dragMode({ button: 0, ...press }, "select")).toBe("pan");
	});

	it("tells a mouse its own buttons", () => {
		expect(said(viewGestures(view, ask()), [], 4)).toEqual([
			"rightDrag: Look around",
			"middleDrag: Move the view",
			"alt+drag: Orbit",
			"ctrl+drag: Zoom",
		]);
	});

	it("says Ctrl zooms and Shift draws the box that adds", () => {
		const held = (mod: Mod) => said(viewGestures(view, ask({ mods: [mod] })), [mod]);
		expect(held("ctrl")).toContain("drag: Zoom");
		expect(held("ctrl").join()).not.toContain("box");
		expect(held("shift")).toContain("drag: Add with a box");
	});

	it("says what a held modifier changes, then what one more would", () => {
		expect(said(viewGestures(view, ask({ mods: ["alt"] })), ["alt"])).toEqual([
			"drag: Orbit",
			" +drag: Zoom",
			"click: Pick the part itself",
			"shift+drag: Move the view",
			"shift+click: Add the part itself",
		]);
	});

	it("has nothing for a click with no tool, or where a click is the probe's", () => {
		for (const where of [{ tool: null }, { clickTaken: true }]) {
			const all = viewGestures({ ...view, ...where }, ask())
				.map(line)
				.join("\n");
			expect(all).not.toContain("click");
		}
	});

	it("says Scale's both sides only where a handle would do it", () => {
		const both = (over: Partial<ViewWhere>) =>
			viewGestures({ ...view, ...picked, tool: "scale", ...over }, ask())
				.map(line)
				.includes("ctrl+drag a handle: Scale both sides");
		expect(both({})).toBe(true);
		for (const over of [
			{ scaleBoth: true },
			{ picked: 0 },
			{ editable: false },
			{ tool: "move" as const },
		])
			expect(both(over)).toBe(false);
	});

	it("reads a scroll as the last one was", () => {
		const notch = { e: { deltaX: 0, deltaY: 120, deltaMode: 0 }, pans: false, way: {} };
		const fingers = {
			e: { deltaX: 3, deltaY: 7, deltaMode: 0 },
			pans: true,
			way: { fingers: true },
		};
		const shift = (scrolled: ViewWhere["scrolled"]) =>
			viewGestures({ ...view, scrolled }, ask())
				.map(line)
				.find((l) => l.startsWith("shift+scroll"));
		expect(shift(notch)).toBe("shift+scroll: Flying speed");
		expect(shift(fingers)).toBe("shift+scroll: Move the view");
		expect(shift(null)).toBeUndefined();
	});

	it("says what the flying keys do while one is held", () => {
		const list = viewGestures(view, ask({ codes: ["KeyW"] }));
		expect(list.map(line)).toEqual(["W+A+S+D: Fly", "Q+E: Down and up"]);
	});
});

describe("the 3D view's keys, put to the view", () => {
	beforeEach(() => {
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	/** What the controller does with a gesture's key, by the names of its own methods. */
	function pressed(g: Gesture, drag: "part" | "handle" | null): string[] {
		const did: string[] = [];
		const c = new ViewportController(() => undefined) as unknown as {
			drag: unknown;
			isolation: unknown;
			act(id: string): void;
			turnDrag(k: string): void;
			cancelDrag(): boolean;
			fly(): void;
			keys(): { first(): void; down(e: unknown): void };
		};
		c.drag = drag ? { handle: drag === "handle" ? {} : undefined } : null;
		c.act = (id) => did.push(id);
		c.turnDrag = (k) => did.push(`turn ${k}`);
		c.cancelDrag = () => Boolean(did.push("back"));
		c.fly = () => void did.push("fly");
		const keys = c.keys();
		for (const cap of g.caps) {
			if (!isKey(cap)) continue;
			const e = {
				key: cap.key.length === 1 ? cap.key.toLowerCase() : cap.key,
				code: cap.code ?? "",
			};
			keys.first();
			keys.down({ ...e, ...flagsOf(g.mods), target: null, preventDefault: () => undefined });
		}
		return [...new Set(did)];
	}

	const DOES: Record<string, string[]> = {
		Fly: ["fly"],
		"Down and up": ["fly"],
		"Bring it near": ["focus"],
		"Show it alone": ["isolate"],
		"Show the whole place": ["isolate"],
		"Show everything": ["fit"],
		"Put Select down": ["select"],
		Select: ["select"],
		Move: ["move"],
		Rotate: ["rotate"],
		Scale: ["scale"],
		"Edit Pivot": ["pivot"],
		"Put Edit Pivot down": ["pivot"],
		"Object or world axes": ["space"],
		"Stats Overlay": ["stats"],
		"Turn it": ["turn R"],
		"Tilt it": ["turn T"],
		"Put it back": ["back"],
	};
	/** Heard with DataModel's rows, and tested by the functions that hear them. */
	const PLACE = [
		"Duplicate",
		"Group",
		"Group as Folder",
		"Ungroup",
		"Undo",
		"Redo",
		"Save the place",
		"Insert",
		"Rename",
		"Delete",
	];

	it("each does what it says", () => {
		const wheres: ViewWhere[] = [
			view,
			{ ...view, ...picked, tool: "scale", pivot: "off" },
			{ ...view, ...picked, isolated: true, pivot: "on" },
			{ ...view, dragging: "part" },
			{ ...view, dragging: "handle" },
		];
		const seen = new Set<string>();
		for (const where of wheres)
			for (const mac of [false, true])
				for (const codes of [[], ["KeyW"]])
					for (const g of viewGestures(where, ask({ mac, codes }))) {
						// Space is held for a drag, and does nothing by itself.
						if (!g.caps.some((cap) => isKey(cap) && cap.key !== " ") || PLACE.includes(g.say))
							continue;
						seen.add(g.say);
						expect(pressed(g, where.dragging), line(g)).toEqual(DOES[g.say]);
					}
		expect([...seen].sort()).toEqual(Object.keys(DOES).sort());
	});

	it("turns only a part dragged by itself, never one by its handle", () => {
		const say = (dragging: "part" | "handle") =>
			viewGestures({ ...view, dragging }, ask()).map(line);
		expect(say("part")).toEqual(["R: Turn it", "T: Tilt it", "Escape: Put it back"]);
		expect(say("handle")).toEqual(["Escape: Put it back"]);
	});

	it("says Enter and Esc while tiling, which its own listener hears", () => {
		const list = viewGestures({ ...view, ...picked, tool: null, tiling: true }, ask()).map(line);
		expect(list.slice(0, 2)).toEqual(["Enter: Make", "Escape: Cancel"]);
		expect(list.join()).not.toMatch(/Duplicate|Undo|Delete/);
		const tiling = source("src/extensions/placeEditor/app/viewport/tiling.ts");
		expect(tiling).toMatch(
			/asks\(e, TILE\.cancel\)\) \{\s+if \(!session\.drop\(\)\) session\.cancel\(\)/,
		);
		expect(tiling).toMatch(/asks\(e, TILE\.make\)[\s\S]{0,400}session\.make\(\)/);
	});
});

describe("what a graph and a node map say", () => {
	it("says the canvas's own gestures, for a mouse and a pen", () => {
		expect(said(graphGestures(graph, ask()), [], 5)).toEqual([
			"middleDrag: Move the view",
			"rightClick: Add Node",
			"shift+click a node: Add to the selection",
			"shift+click a wire: Remove it",
			"shift+click a pin: Remove its wires",
		]);
		expect(said(graphGestures(graph, ask({ hand: "pen" })), [], 2)).toEqual([
			"ctrl+drag: Zoom",
			" +drag: Move the view",
		]);
		const pen = { button: 0, pointerType: "pen", ...flagsOf([]) };
		expect([graphDrag(pen), graphDrag({ ...pen, altKey: true })]).toEqual(["box", "pan"]);
		// A map's pen is a finger: it moves the map, and Shift changes nothing.
		expect(mapDrag({ ...pen, shiftKey: true })).toBe("pan");
	});

	it("zooms with Ctrl or Cmd and a drag, and adds a box with Shift, on both", () => {
		for (const drag of [graphDrag, mapDrag])
			for (const pointerType of ["mouse", "pen"])
				for (const mod of ["ctrl", "meta"] as const) {
					const press = { button: 0, pointerType, ...flagsOf([mod]) };
					expect(drag(press)).toBe("zoom");
					expect(drag({ ...press, altKey: true })).toBe("zoom");
					expect(drag({ ...press, button: 1, pointerType: "mouse" })).toBe("pan");
				}
		const shift = { button: 0, pointerType: "mouse", ...flagsOf(["shift"]) };
		expect([graphDrag(shift), mapDrag(shift)]).toEqual(["addBox", "addBox"]);
		const finger = { button: 0, pointerType: "touch", ...flagsOf(["ctrl"]) };
		expect([graphDrag(finger), mapDrag(finger)]).toEqual(["pan", "pan"]);
	});

	it("says what Shift does to a node being dragged, and Ctrl to a wire", () => {
		const shift = graphGestures({ ...graph, doing: "node" }, ask()).map(line);
		expect(shift).toEqual(["shift+drag: Snap to the grid"]);
		const wire = graphGestures({ ...graph, doing: "wire" }, ask()).map(line);
		expect(wire).toEqual(["ctrl+letGo on empty canvas: Pick the node by its picture"]);
	});

	it("says what Ctrl makes of a drop, and nothing where it makes nothing", () => {
		const drop = (kind: string) => graphGestures(graph, ask({ dropping: [kind] })).map(line);
		expect(drop("application/x-roswaal-variable")).toEqual(["ctrl+letGo: Set it, not Get"]);
		expect(drop("application/x-roswaal-function")).toEqual([]);
	});

	it("says no Cmd + click on a Mac's graph, which the canvas does not read, and does on a map", () => {
		const mac = ask({ mac: true });
		expect(addsToGraph(flagsOf(["meta"]))).toBe(false);
		expect(graphGestures(graph, mac).map(line)).not.toContain(
			"meta+click a node: Add to the selection",
		);
		expect(addsToMap(flagsOf(["meta"]))).toBe(true);
		const map = { keys: true, selected: 0, undoes: false, redoes: false, wheel: "zoom" as const };
		expect(mapGestures(map, mac).map(line)).toContain("meta+click a card: Add to the selection");
	});

	it("says a key only where there is something for it to do", () => {
		const keys = (over: Partial<GraphWhere>) =>
			graphGestures({ ...graph, ...over }, ask())
				.filter((g) => g.caps.some((cap) => isKey(cap) && cap.key !== " "))
				.map((g) => g.say);
		expect(keys({})).not.toContain("Line them up");
		expect(keys({ selected: 2 })).toContain("Line them up");
		expect(keys({ keys: false, selected: 2 })).toEqual([]);
		expect(keys({ locked: true, selected: 2, undoes: true }).sort()).toEqual([
			"Copy",
			"Preview Luau",
			"Select Everything",
		]);
		expect(keys({ logic: true, selected: 2 })).not.toContain("Compile");
	});

	/** A modifier read in a canvas and not here is a gesture Show Keys cannot know. */
	it("reads every modifier through graphPresses.ts", () => {
		const raw = (file: string) =>
			(source(file).match(/\be\.(shiftKey|ctrlKey|altKey|metaKey)\b/g) ?? []).length;
		// The one pair left ends the typing of a comment.
		expect(raw("src/app/Canvas.tsx")).toBe(2);
		expect(raw("src/app/MapCanvas.tsx")).toBe(0);
		expect(raw("src/app/useGraphCommands.ts")).toBe(0);
		expect(raw("src/app/designer/LogicCanvas.tsx")).toBe(0);
	});

	it("keeps the graph's key map as it was", () => {
		const k = (key: string, ...mods: Mod[]) => graphKey({ key, ...flagsOf(mods) });
		expect(k("z", "ctrl")).toBe("undo");
		expect(k("Z", "meta", "shift")).toBe("redo");
		expect(k("y", "ctrl")).toBe("redo");
		expect(k("E", "ctrl", "shift")).toBe("export");
		expect(k("e", "ctrl")).toBeNull();
		expect(k("q")).toBeNull();
		expect(k("Q", "shift")).toBe("connect");
		expect(k("a")).toBe("align");
		expect(k("a", "ctrl")).toBe("selectAll");
		expect(k("Backspace")).toBe("delete");
		expect(mapKey({ key: "Z", ...flagsOf(["ctrl", "shift"]) })).toBe("redo");
		expect(mapKey({ key: "y", ...flagsOf(["ctrl"]) })).toBe("redo");
		expect(mapKey({ key: "a", ...flagsOf(["alt"]) })).toBeNull();
	});
});

describe("DataModel's rows and the code editor", () => {
	it("tells Shift from Ctrl, which are the other way round to the view's", () => {
		const list = treeGestures({ ...view, ...picked }, ask());
		expect(said(list, ["shift"], 1)).toEqual(["click a row: Pick every row between"]);
		expect(said(list, ["ctrl"], 1)).toEqual(["click a row: Add to what is picked"]);
	});

	it("offers nothing for a service but what a service takes", () => {
		const list = treeGestures({ ...view, ...picked, renames: false }, ask()).map((g) => g.say);
		for (const no of ["Duplicate", "Group", "Delete", "Rename"]) expect(list).not.toContain(no);
	});

	it("has CodeMirror's own keys, by the names its maps give them", () => {
		const maps = [...defaultKeymap, ...historyKeymap, ...completionKeymap];
		const bound = new Set(maps.flatMap((k) => [k.key, k.shift && k.key && `Shift-${k.key}`]));
		expect(CODE_KEYS.filter((k) => !bound.has(k.key)).map((k) => k.key)).toEqual([]);
	});

	it("says nothing in code for Shift alone, which types capitals", () => {
		expect(codeGestures(ask({ typing: true, mods: ["shift"] }))).toEqual([]);
		expect(codeGestures(ask({ typing: true, mods: ["ctrl"] })).length).toBeGreaterThan(4);
	});
});

describe("naming a shortcut as it is pressed", () => {
	it("takes exactly its modifiers", () => {
		const list = viewGestures({ ...view, ...picked }, ask());
		const press = (key: string, code: string, mods: Mod[]) =>
			gestureOfKey(list, { key, code }, mods)?.say;
		expect(press("d", "KeyD", ["ctrl"])).toBe("Duplicate");
		expect(press("D", "KeyD", ["ctrl", "shift"])).toBeUndefined();
		expect(press("ġ", "KeyG", ["ctrl", "alt"])).toBe("Group as Folder");
		expect(press("f", "KeyF", [])).toBe("Bring it near");
	});
});

describe("the documentation", () => {
	const site = buildSite(createRegistry(), new Set(BUILTIN_NODES.map((d) => d.id)));
	const text = [
		"controls",
		"place-editor-moving",
		"place-editor-editing",
		"place-editor-rendering",
		"editing-a-place",
	]
		.map((slug) => findPage(site, slug))
		.flatMap((page) => page?.blocks ?? [])
		.flatMap((block: Block) => blockStrings(block).map((s) => s.text))
		.join("\n")
		.replace(/`/g, "");

	it("has every shortcut Show Keys can say", () => {
		const where = { ...view, ...picked, undoes: true };
		const all = [
			...graphGestures({ ...graph, selected: 2, undoes: true, redoes: true }, ask()),
			...viewGestures(where, ask()),
			...viewGestures({ ...where, dragging: "part" }, ask()),
			...treeGestures(where, ask()),
		];
		const names: Partial<Record<Mod, string>> = { ctrl: "Ctrl", shift: "Shift", alt: "Alt" };
		const missing = all
			.filter((g) => g.caps.length === 1 && isKey(g.caps[0]))
			.map((g) => {
				const key = isKey(g.caps[0]) ? g.caps[0].key : "";
				// The tools are written as a run, 1 to 4.
				const shown = key === "Escape" ? "Esc" : /^[23]$/.test(key) ? "1 to 4" : key;
				return [...g.mods.map((m) => names[m]), shown].join(" + ");
			})
			.filter((keys) => !text.includes(keys));
		expect([...new Set(missing)]).toEqual([]);
	});
});

describe("the number pad", () => {
	it("says the side it shows, and not the tool of that number", () => {
		const list = [...turnGestures(ask()), ...viewGestures(view, ask())];
		const says = (key: string, code: string, mods: Mod[] = []) =>
			gestureOfKey(list, { key, code }, mods)?.say;
		expect(says("1", "Numpad1")).toBe("Front View");
		expect(says("9", "Numpad9")).toBe("Round to the other side");
		// A browser's tabs have it with Ctrl.
		expect(says("End", "Numpad1", ["ctrl"])).toBeUndefined();
		expect(says("1", "Digit1")).toBe("Put Select down");
		expect(says("Delete", "NumpadDecimal")).toBe("Bring it near");
		// None of them until it is pressed.
		expect(said(list, [], 5).join()).not.toContain("Num");
	});
});
