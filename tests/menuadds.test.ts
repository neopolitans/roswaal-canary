/**
 * The 3D view's menu for what is picked adds in it (viewMenu.ts): Add Part,
 * Insert… and Insert model… under "Add to" and its name, in the picked instance
 * the press was on, where the press was. DataModel's tree adds them as the
 * menu on empty space's are: asking to turn editing on first, one step to
 * undo, and picking what it made.
 */

import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
	parentUnder,
	requestInsert,
	setPlaceInserter,
	takePendingInsert,
} from "../src/app/insertObject.js";
import { offerModels, setModelTaker, takePendingModels } from "../src/app/placeModels.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	addUnderSection,
	menuParent,
	viewMenuFor,
} from "../src/extensions/placeEditor/app/viewport/viewMenu.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

/**
 * Workspace (0) holding a Model Car (1) with Body (2) and Wheel (3) in it,
 * and a Part Rock (4); Lighting (5), a service.
 */
const NODES: [number, string, number, number][] = [
	[0, "Workspace", -1, 0],
	[1, "Car", 0, 0],
	[2, "Body", 1, 0],
	[2, "Wheel", 1, 0],
	[2, "Rock", 0, 0],
	[3, "Lighting", -1, 0],
];
const CLASSES = ["Workspace", "Model", "Part", "Lighting"];

const source = (file: string) =>
	readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("what the menu adds in", () => {
	it("is the picked instance the press was on, or is inside", () => {
		expect(menuParent(NODES, [3], 3)).toBe(3);
		// The Car picked, the press on its Wheel: in the Car.
		expect(menuParent(NODES, [1], 3)).toBe(1);
		// Several picked: the one pressed on, not the last.
		expect(menuParent(NODES, [1, 4], 3)).toBe(1);
		expect(menuParent(NODES, [4, 1], 4)).toBe(4);
	});

	it("is the last picked, the one Properties shows, where the press was on none of them", () => {
		expect(menuParent(NODES, [4, 1], -1)).toBe(1);
		expect(menuParent(NODES, [4, 2], 3)).toBe(2);
	});

	it("is on the menu, with the ray through the press", () => {
		const aim = { eye: [0, 10, 0], dir: [0, -1, 0] };
		const at = { x: 10, y: 20, stamp: "s1", touch: false, part: 3 };
		expect(viewMenuFor(NODES, [1, 4], at, 3, aim)).toMatchObject({
			items: [1, 4],
			under: { index: 1, name: "Car" },
			aim,
		});
		// No part under the press: the last picked.
		expect(viewMenuFor(NODES, [1, 4], { ...at, part: undefined }, 3)?.under).toEqual({
			index: 4,
			name: "Rock",
		});
	});

	it("has the menu on empty space's entries, headed with the instance's name", () => {
		const section = addUnderSection("Car");
		expect(section.label).toBe("Add to Car");
		expect(section.entries.map((e) => [e.label, e.action])).toEqual([
			["Add Part", "part"],
			["Insert…", "class"],
			["Insert Model…", "model"],
		]);
		const space = source("../src/extensions/placeEditor/app/Viewport.tsx");
		const spaceMenu = space.slice(
			space.indexOf("function AddMenu("),
			space.indexOf("function PickedMenuView("),
		);
		for (const entry of section.entries) expect(spaceMenu).toContain(`label: "${entry.label}"`);
	});
});

describe("the menu's Add section", () => {
	const text = source("../src/extensions/placeEditor/app/Viewport.tsx");
	const menu = text.slice(
		text.indexOf("function PickedMenuView("),
		text.indexOf("function useFade"),
	);

	it("comes after Properties, before Copy as JSON and Delete", () => {
		expect(menu).toMatch(
			/const sections = \[\n\t+\.\.\.sketchedSection\(menu as ViewMenu, controller\),\n\t+shared\[0\],\n\t+\{\n\t+label: add\.label,/,
		);
		expect(menu).toContain("...shared.slice(1),");
	});

	it("asks DataModel's tree for the instance it was opened on, by the place's version, at the press", () => {
		expect(menu).toContain("const under = { index: menu.under.index, stamp };");
		expect(menu).toMatch(
			/const ask = \{\n\t+under,\n\t+\.\.\.\(menu\.aim \? \{ aim: menu\.aim \} : \{\}\),\n\t+\.\.\.\(className \? \{ className \} : \{\}\),/,
		);
		expect(menu).toContain('part: () => insert("Part"),');
		expect(menu).toContain("class: () => insert(),");
		expect(menu).toContain("model: () => onInsertModel(menu.aim, under),");
		// The file picker hands its files on with the instance.
		expect(text).toContain("offerModels(files, Date.now(), modelAim.current, modelUnder.current)");
	});

	it("is run by the tree in that instance, which asks to turn editing on and picks what it made", () => {
		const tree = source("../src/app/PlaceBrowser.tsx");
		const handler = tree.slice(tree.indexOf("insertNow.current = (picked, ask) =>"));
		expect(handler).toContain(
			"const under = ask?.under ? placeUnder(ask.under, held) : undefined;",
		);
		expect(handler).toMatch(/const parent =\n\t+under \?\?/);
		// Add Part through addClass, whose begin() asks with editing off; Insert… opens the picker after begin().
		expect(handler).toMatch(/void addClass\(held, parent, ask\.className, ask\.aim\);/);
		expect(handler).toMatch(/if \(editable\) open\(\);\n\t+else\n\t+void begin\(\)\.then/);
		expect(tree.slice(tree.indexOf("const addClass = async"))).toMatch(
			/if \(await begin\(\)\) await change\(added, read\);/,
		);
		// Models: into the instance, through insertModels, which asks first too.
		const models = tree.slice(tree.indexOf("takeModels.current = (files, aim, under) =>"));
		expect(models).toContain(
			"const into = under ? placeUnder(under, place) : insertParent(nodes, classOf, null);",
		);
		expect(tree.slice(tree.indexOf("const insertModels = useCallback("))).toMatch(
			/if \(!\(await begin\(\)\)\) return;/,
		);
		// What an add made is picked in the tree and the view.
		expect(tree).toMatch(/pickRows\(\[made\], answer\);/);
	});

	it("takes the instance's number only from the version the menu was opened on", () => {
		expect(parentUnder({ index: 4, stamp: "s1" }, "s1", 6)).toBe(4);
		expect(parentUnder({ index: 4, stamp: "s1" }, "s2", 6)).toBe("changed");
		expect(parentUnder({ index: 7, stamp: "s1" }, "s1", 6)).toBe("changed");
	});

	it("carries the instance to the tree, or waits for one with it", () => {
		const under = { index: 1, stamp: "s1" };
		const aim = { eye: [0, 10, 0], dir: [0, -1, 0] };
		const asked: unknown[] = [];
		const stop = setPlaceInserter((_picked, ask) => {
			asked.push(ask);
			return true;
		});
		expect(requestInsert(null, 0, { under, aim, className: "Part" })).toBe("opened");
		expect(asked).toEqual([{ under, aim, className: "Part" }]);
		stop();
		expect(requestInsert(null, 1000, { under })).toBe("waiting");
		expect(takePendingInsert(1500)).toEqual({ picked: null, ask: { under } });

		const file = { name: "Crate.rbxm" } as File;
		expect(offerModels([file], 1000, aim, under)).toBe("waiting");
		expect(takePendingModels(1500)).toEqual({ files: [file], aim, under });
		const taken: unknown[] = [];
		const stopModels = setModelTaker((files, at, into) => {
			taken.push({ files, at, into });
			return true;
		});
		expect(offerModels([file], 2000, aim, under)).toBe("taken");
		expect(taken).toEqual([{ files: [file], at: aim, into: under }]);
		stopModels();
	});
});

/** A canvas that keeps its listeners, for the controller's own pointer handlers. */
function fakeCanvas() {
	const handlers: Record<string, ((e: unknown) => void)[]> = {};
	const el = {
		width: 1600,
		height: 1200,
		offsetLeft: 0,
		offsetTop: 0,
		parentElement: null,
		addEventListener: (type: string, fn: (e: unknown) => void) => {
			handlers[type] ??= [];
			handlers[type].push(fn);
		},
		setPointerCapture: () => undefined,
		getBoundingClientRect: () => ({
			left: 0,
			top: 0,
			right: 800,
			bottom: 600,
			width: 800,
			height: 600,
		}),
	};
	const fire = (type: string, e: Record<string, unknown>) => {
		for (const h of handlers[type] ?? []) h(e);
	};
	return { el, fire };
}

describe("the menu opened on a part in the view", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("adds in what the right-click picked, along the ray through it", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
			createElement: () => ({ style: {}, remove: () => undefined }),
		});
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as Record<string, unknown> & { attach(el: unknown): void };
		inside.view = new Proxy({ backend: "WebGL2" } as Record<string, unknown>, {
			get: (target, key) =>
				typeof key !== "string" ? undefined : key in target ? target[key] : () => undefined,
		});
		inside.place = { outline: { classes: CLASSES, nodes: NODES }, stamp: "s1" };
		// No land stands before a part here.
		inside.partAlong = (_eye: number[], _d: number[], id: number) => ({ id, t: 1 });
		inside.workspace = 0;
		inside.pickId = () => Promise.resolve(3);
		inside.drawHandles = () => undefined;
		inside.showSelection = () => undefined;
		inside.redraw = () => undefined;
		const { el, fire } = fakeCanvas();
		inside.attach(el);
		inside.canvas = el;
		const mouse = {
			pointerId: 1,
			pointerType: "mouse",
			button: 2,
			shiftKey: false,
			altKey: false,
			ctrlKey: false,
			metaKey: false,
			timeStamp: 0,
			clientX: 400,
			clientY: 300,
			getCoalescedEvents: () => [],
		};
		fire("pointerdown", mouse);
		fire("pointerup", mouse);
		for (let i = 0; i < 5; i++) await Promise.resolve();
		const menu = c.getState().menu;
		if (menu?.kind !== "picked") throw new Error("no menu for what is picked");
		// A click on the Wheel picks its Model, the Car: the menu adds in the Car.
		expect(menu.items).toEqual([1]);
		expect(menu.under).toEqual({ index: 1, name: "Car" });
		// The middle of the view: the camera's own way.
		const forward = (c as unknown as { back(): number[] }).back().map((v) => -v);
		expect(menu.aim && Math.hypot(...menu.aim.dir)).toBeCloseTo(1, 9);
		menu.aim?.dir.forEach((v, a) => expect(v).toBeCloseTo(forward[a], 6));
	});
});

describe("adding in a part or a Model through the instance route", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	type Outline = {
		stamp: string;
		outline: { nodes: [number, string, number, number][] };
		index?: number;
		undo?: { kind: string; index: number };
	};

	it("makes the Part a child of the part or the Model, picked, and one undo takes it back", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-addunder-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([
				service("Workspace", [
					{ className: "Part", name: "Floor" },
					{ className: "Model", name: "Car", children: [{ className: "Part", name: "Body" }] },
				]),
				service("Lighting"),
			]),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		const at = (p: Outline, name: string) => p.outline.nodes.findIndex(([, n]) => n === name);
		for (const parent of ["Floor", "Car"]) {
			const place = (await session.handle("GET", "/place")) as Outline;
			const answer = (await session.handle("POST", "/place/instance", {
				body: {
					stamp: place.stamp,
					kind: "add",
					index: at(place, parent),
					className: "Part",
					name: "Part",
					at: [0, 1.5, 0],
				},
			})) as Outline;
			const made = answer.index ?? -1;
			// Picked by the tree after the add, and in the instance the menu was opened on.
			expect(answer.outline.nodes[made]?.[1]).toBe("Part");
			expect(answer.outline.nodes[made][2]).toBe(at(answer, parent));
			expect(answer.undo).toEqual({ kind: "delete", index: made });
			const undone = (await session.handle("POST", "/place/instance", {
				body: { stamp: answer.stamp, ...answer.undo },
			})) as Outline;
			expect(at(undone, "Part")).toBe(-1);
			expect(at(undone, parent)).not.toBe(-1);
		}
	});
});
