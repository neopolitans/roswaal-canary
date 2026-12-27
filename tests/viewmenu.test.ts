/**
 * The 3D view's menu for what is picked (viewMenu.ts): a long press let go,
 * or a right-click, opens it, and a drag does not. It shares DataModel's
 * entries (instanceMenu.ts), and its Delete goes as DataModel's does
 * (placeDelete.ts): asked about, with editing off asking first, and several
 * deleted at once are one step to undo.
 */

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rowMenu } from "../src/app/addChild.js";
import type { PlaceInstanceChange } from "../src/app/api.js";
import {
	COPY_JSON_ENTRY,
	DELETE_ENTRY,
	DUPLICATE_ENTRY,
	DUPLICATE_IN_PLACE_ENTRY,
	GROUP_ENTRY,
	GROUP_FOLDER_ENTRY,
	HIERARCHY_ENTRY,
	ISOLATE_ENTRY,
	RENAME_ENTRY,
	SAVE_MODEL_ENTRY,
	UNGROUP_ENTRY,
	viewMenu,
} from "../src/app/instanceMenu.js";
import {
	hasPlaceActor,
	requestTreeAction,
	setPlaceActor,
	type TreeRequest,
	takePendingTreeAction,
} from "../src/app/placeActions.js";
import {
	deleteInstances,
	deleteKey,
	deletePlan,
	deleteQuestion,
	sendInOrder,
} from "../src/app/placeDelete.js";
import { type PlaceStep, sendInstances } from "../src/app/placeHistory.js";
import { renumbers } from "../src/app/placeQueue.js";
import { selectionAfterStep } from "../src/app/placeReselect.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	coveredBy,
	menuPick,
	viewMenuFor,
} from "../src/extensions/placeEditor/app/viewport/viewMenu.js";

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
const classOf = (i: number) => CLASSES[NODES[i][0]];

describe("what the menu is for", () => {
	it("is what is picked when the press is on it, or in it", () => {
		expect(coveredBy(NODES, [1], 3)).toBe(true);
		expect(coveredBy(NODES, [3], 3)).toBe(true);
		expect(coveredBy(NODES, [2], 3)).toBe(false);
		expect(coveredBy(NODES, [], 3)).toBe(false);
	});

	it("picks what is under the press first, unless it is picked, as DataModel's rows do", () => {
		// Nothing picked: what a click there picks.
		expect(menuPick(NODES, [], 3, 1, false)).toEqual([1]);
		// Its Model picked with the Rock: both stay, the menu is for both.
		expect(menuPick(NODES, [4, 1], 3, 1, false)).toBeNull();
		// Something else picked: replaced, or with Box added to.
		expect(menuPick(NODES, [4], 3, 1, false)).toEqual([1]);
		expect(menuPick(NODES, [4], 3, 1, true)).toEqual([4, 1]);
		// Nothing under it: nothing picked, so no menu.
		expect(menuPick(NODES, [4], -1, -1, false)).toEqual([]);
	});

	it("offers what Alt and a click would pick, where the press kept another pick", () => {
		const at = { x: 10, y: 20, stamp: "s1", touch: true };
		const menu = viewMenuFor(NODES, [1], at, 3);
		expect(menu).toMatchObject({ items: [1], label: "Car", inner: { index: 3, name: "Wheel" } });
		expect(viewMenuFor(NODES, [3], at, 3)?.inner).toBeNull();
		expect(viewMenuFor(NODES, [1, 4], at, 3)?.label).toBe("2 instances");
		expect(viewMenuFor(NODES, [], at, 3)).toBeNull();
	});

	it("has DataModel's entries, the same ones", () => {
		const flat = viewMenu(true).flat();
		expect(flat.map((e) => e.label)).toEqual([
			"Properties",
			"Rename",
			"Duplicate",
			"Duplicate in Place",
			"Tile…",
			"Hierarchy",
			"Group",
			"Group as Folder",
			"Ungroup",
			"Isolate",
			"Edit as RBXM",
			"Save as RBXM…",
			"Copy as JSON",
			"Delete",
		]);
		const row = rowMenu(false, true).flat();
		expect(viewMenu(true, false).flat()).not.toContain(RENAME_ENTRY);
		for (const shared of [
			RENAME_ENTRY,
			DUPLICATE_ENTRY,
			DUPLICATE_IN_PLACE_ENTRY,
			HIERARCHY_ENTRY,
			GROUP_ENTRY,
			GROUP_FOLDER_ENTRY,
			UNGROUP_ENTRY,
			ISOLATE_ENTRY,
			COPY_JSON_ENTRY,
			SAVE_MODEL_ENTRY,
			DELETE_ENTRY,
		]) {
			expect(flat).toContain(shared);
			expect(row).toContain(shared);
		}
		expect(viewMenu(false).flat()).not.toContain(UNGROUP_ENTRY);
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

function fakeView() {
	return new Proxy({ backend: "WebGL2" } as Record<string, unknown>, {
		get(target, key) {
			if (typeof key !== "string") return undefined;
			if (key in target) return target[key];
			return () => undefined;
		},
	});
}

/** A controller over a fake canvas, the GPU's pick answering `part` wherever it is asked. */
function driven(part = 3, tool: "select" | null = "select") {
	vi.useFakeTimers();
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
		createElement: () => ({ style: {}, remove: () => undefined }),
	});
	const picks: (readonly number[])[] = [];
	const c = new ViewportController((indices) => picks.push(indices));
	const inside = c as unknown as {
		view: unknown;
		place: unknown;
		workspace: number;
		attach(el: unknown): void;
		pickId(x: number, y: number): Promise<number>;
		partAlong(eye: number[], d: number[], seen: number): { id: number; t: number } | null;
		drawHandles(): void;
		showSelection(): void;
		redraw(): void;
	};
	inside.view = fakeView();
	inside.place = { outline: { classes: CLASSES, nodes: NODES }, stamp: "s1" };
	// No land stands before a part here.
	inside.partAlong = (_eye: number[], _d: number[], id: number) => ({ id, t: 1 });
	inside.workspace = 0;
	inside.pickId = () => Promise.resolve(part);
	inside.drawHandles = () => undefined;
	inside.showSelection = () => undefined;
	inside.redraw = () => undefined;
	const { el, fire } = fakeCanvas();
	inside.attach(el);
	// The canvas the menu on empty space casts its ray through.
	(c as unknown as { canvas: unknown }).canvas = el;
	if (tool === null) (c as unknown as { state: { tool: unknown } }).state.tool = null;
	const pointer = (more: Record<string, unknown> = {}) => ({
		pointerId: 1,
		pointerType: "touch",
		button: 0,
		shiftKey: false,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		timeStamp: 0,
		clientX: 100,
		clientY: 100,
		getCoalescedEvents: () => [],
		...more,
	});
	/** Lets the GPU's answer and what waits on it run. */
	const settle = async () => {
		for (let i = 0; i < 5; i++) await Promise.resolve();
	};
	return { c, fire, pointer, settle, picks };
}

describe("opening the menu in the view", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("opens where a long press is let go, after picking as Alt and a click do", async () => {
		const { c, fire, pointer, settle, picks } = driven();
		fire("pointerdown", pointer());
		vi.advanceTimersByTime(600);
		await settle();
		// The hold picked the part itself, as it did before the menu.
		expect(picks.at(-1)).toEqual([3]);
		expect(c.getState().menu).toBeNull();
		fire("pointerup", pointer({ clientX: 101, clientY: 100 }));
		await settle();
		expect(c.getState().menu).toMatchObject({ x: 101, y: 100, items: [3], touch: true });
	});

	it("keeps a pick the part is in, and offers the part as an entry", async () => {
		const { c, fire, pointer, settle } = driven();
		c.select([1]);
		fire("pointerdown", pointer());
		vi.advanceTimersByTime(600);
		await settle();
		fire("pointerup", pointer());
		await settle();
		expect(c.getState().menu).toMatchObject({ items: [1], inner: { index: 3, name: "Wheel" } });
		c.pickInner();
		expect(c.getState().menu).toBeNull();
	});

	it("does not open for a tap, or a press that moves", async () => {
		const { c, fire, pointer, settle } = driven();
		fire("pointerdown", pointer());
		vi.advanceTimersByTime(100);
		fire("pointerup", pointer());
		await settle();
		expect(c.getState().menu).toBeNull();

		fire("pointerdown", pointer());
		fire("pointermove", pointer({ clientX: 160, clientY: 100 }));
		vi.advanceTimersByTime(600);
		fire("pointerup", pointer({ clientX: 160, clientY: 100 }));
		await settle();
		expect(c.getState().menu).toBeNull();
	});

	it("does not open where a long press moves before it is let go", async () => {
		const { c, fire, pointer, settle } = driven();
		fire("pointerdown", pointer());
		vi.advanceTimersByTime(600);
		await settle();
		fire("pointermove", pointer({ clientX: 160, clientY: 100 }));
		fire("pointerup", pointer({ clientX: 160, clientY: 100 }));
		await settle();
		expect(c.getState().menu).toBeNull();
	});

	it("opens at a right-click, picking the Model as a click does", async () => {
		const { c, fire, pointer, settle, picks } = driven();
		const mouse = { pointerType: "mouse", button: 2, clientX: 300, clientY: 200 };
		fire("pointerdown", pointer(mouse));
		fire("pointerup", pointer(mouse));
		await settle();
		expect(picks.at(-1)).toEqual([1]);
		expect(c.getState().menu).toMatchObject({ x: 300, y: 200, items: [1], touch: false });
	});

	it("does not open at a right-drag, which looks round", async () => {
		const { c, fire, pointer, settle, picks } = driven();
		fire("pointerdown", pointer({ pointerType: "mouse", button: 2 }));
		fire("pointermove", pointer({ pointerType: "mouse", button: 2, clientX: 200 }));
		fire("pointerup", pointer({ pointerType: "mouse", button: 2, clientX: 200 }));
		await settle();
		expect(c.getState().menu).toBeNull();
		expect(picks).toEqual([]);
	});

	it("opens the menu for adding to Workspace on nothing, at a right-click", async () => {
		const { c, fire, pointer, settle, picks } = driven(-1);
		c.select([4]);
		const mouse = { pointerType: "mouse", button: 2, clientX: 400, clientY: 300 };
		fire("pointerdown", pointer(mouse));
		fire("pointerup", pointer(mouse));
		await settle();
		// What was picked is let go, as a click on nothing does.
		expect(picks.at(-1)).toEqual([]);
		const menu = c.getState().menu;
		expect(menu).toMatchObject({ kind: "space", x: 400, y: 300, stamp: "s1", touch: false });
		// The ray through the middle of the view: the camera's own way.
		if (menu?.kind !== "space") throw new Error("no menu for adding");
		const forward = (c as unknown as { back(): number[] }).back().map((v) => -v);
		expect(Math.hypot(...menu.aim.dir)).toBeCloseTo(1, 9);
		menu.aim.dir.forEach((v, a) => expect(v).toBeCloseTo(forward[a], 6));
	});

	it("opens it where a finger held on nothing is let go", async () => {
		const { c, fire, pointer, settle } = driven(-1);
		fire("pointerdown", pointer());
		vi.advanceTimersByTime(600);
		await settle();
		fire("pointerup", pointer());
		await settle();
		expect(c.getState().menu).toMatchObject({ kind: "space", x: 100, y: 100, touch: true });
	});

	it("opens no menu at all with no tool, which only moves the camera", async () => {
		const { c, fire, pointer, settle } = driven(-1, null);
		const mouse = { pointerType: "mouse", button: 2 };
		fire("pointerdown", pointer(mouse));
		fire("pointerup", pointer(mouse));
		await settle();
		expect(c.getState().menu).toBeNull();
	});

	it("takes the press that closes it as no tap on the view", async () => {
		const { c, fire, pointer, settle, picks } = driven();
		const mouse = { pointerType: "mouse", button: 2 };
		fire("pointerdown", pointer(mouse));
		fire("pointerup", pointer(mouse));
		await settle();
		const before = picks.length;
		// The menu's own dismissal closes it at the press, before the view hears it.
		c.closeMenu();
		fire("pointerdown", pointer({ pointerType: "mouse" }));
		fire("pointerup", pointer({ pointerType: "mouse" }));
		await settle();
		expect(picks.length).toBe(before);
	});
});

describe("Delete from either menu", () => {
	const planned = <T>(plan: T | null): T => {
		if (!plan) throw new Error("nothing to delete");
		return plan;
	};
	const SCRIPTS = {};

	it("takes each picked once, not one inside another, never a service, highest first", () => {
		const plan = deletePlan(NODES, classOf, SCRIPTS, [2, 1, 4, 5]);
		expect(plan?.tops).toEqual([4, 1]);
		expect(plan?.bodies).toEqual([
			{ kind: "delete", index: 4 },
			{ kind: "delete", index: 1 },
		]);
		expect(plan?.inside).toBe(2);
		expect(deletePlan(NODES, classOf, SCRIPTS, [5])).toBeNull();
		const question = deleteQuestion(planned(plan), "place.rbxl");
		expect(question).toMatchObject({
			title: "Delete 2 instances?",
			message: "2 instances and the 2 instances in them are taken out of place.rbxl.",
			items: ["Rock", "Car"],
			danger: true,
		});
	});

	it("asks to turn editing on first, and with it left off asks and sends nothing", async () => {
		const plan = planned(deletePlan(NODES, classOf, SCRIPTS, [3]));
		const calls: string[] = [];
		const how = {
			begin: async () => {
				calls.push("begin");
				return false;
			},
			ask: async () => {
				calls.push("ask");
				return true;
			},
			one: async () => {
				calls.push("one");
			},
			many: async () => {
				calls.push("many");
			},
		};
		expect(await deleteInstances(plan, "place.rbxl", how)).toBe("editing off");
		expect(calls).toEqual(["begin"]);
		how.begin = async () => {
			calls.push("begin");
			return true;
		};
		calls.length = 0;
		expect(await deleteInstances(plan, "place.rbxl", how)).toBe("deleted");
		expect(calls).toEqual(["begin", "ask", "one"]);
	});

	it("asks only with Ask before deleting on, or where project files' scripts are unlinked", async () => {
		const calls: string[] = [];
		const how = (confirm: boolean) => ({
			begin: async () => true,
			ask: async () => {
				calls.push("ask");
				return true;
			},
			one: async () => {
				calls.push("one");
			},
			many: async () => {
				calls.push("many");
			},
			confirm,
		});
		const plain = planned(deletePlan(NODES, classOf, SCRIPTS, [3]));
		expect(await deleteInstances(plain, "place.rbxl", how(false))).toBe("deleted");
		expect(calls).toEqual(["one"]);
		calls.length = 0;
		expect(await deleteInstances(plain, "place.rbxl", how(true))).toBe("deleted");
		expect(calls).toEqual(["ask", "one"]);
		// A linked script's file loses its link: asked whatever the setting.
		calls.length = 0;
		const linked = planned(deletePlan(NODES, classOf, { 3: "src/Wheel.luau" }, [3]));
		expect(await deleteInstances(linked, "place.rbxl", how(false))).toBe("deleted");
		expect(calls).toEqual(["ask", "one"]);
	});

	it("sends several as one step to undo, which puts them back last first", async () => {
		const plan = planned(deletePlan(NODES, classOf, SCRIPTS, [4, 3]));
		const sent: { stamp: string; body: PlaceInstanceChange }[] = [];
		let n = 0;
		// Each deletion answered with the restore that undoes it, numbered as the place then is.
		const send = async (stamp: string, body: PlaceInstanceChange) => {
			sent.push({ stamp, body });
			n++;
			const undo: PlaceInstanceChange =
				body.kind === "delete"
					? { kind: "restore", index: NODES[body.index][2], tree: [] }
					: { kind: "delete", index: body.index };
			return { stamp: `s${n + 1}`, undo, index: body.kind === "restore" ? 9 - n : undefined };
		};
		const made = await sendInOrder(
			plan.bodies,
			"s1",
			send,
			(b) => `Delete ${b.index}`,
			"Delete 2 instances",
		);
		expect(sent.map((s) => [s.stamp, s.body.index])).toEqual([
			["s1", 4],
			["s2", 3],
		]);
		const step = made.step as Extract<PlaceStep, { kind: "instances" }>;
		expect(step.kind).toBe("instances");
		expect(step.label).toBe("Delete 2 instances");
		expect(step.steps).toHaveLength(2);
		expect(renumbers(step)).toBe(true);

		// Undone: the Wheel's restore first, against the place both left.
		sent.length = 0;
		const undone = await sendInstances(step, made.stamp, async (at, part) => {
			const answer = await send(at, part.change);
			return { answer, inverse: answer.undo ? { ...part, change: answer.undo } : null };
		});
		expect(sent.map((s) => s.body)).toEqual([
			{ kind: "restore", index: 1, tree: [] },
			{ kind: "restore", index: 0, tree: [] },
		]);
		// One step back, to redo: the deletions again, the Rock's first.
		expect(undone.inverse?.kind).toBe("instances");
		const answers = undone.answers.map((a) => a.index ?? -1);
		expect(selectionAfterStep(step, { instances: answers }, [...NODES, ...NODES])).toEqual(answers);
	});
});

describe("the Delete key", () => {
	const key = (k: string, held: Record<string, boolean> = {}) => ({
		key: k,
		shiftKey: false,
		ctrlKey: false,
		altKey: false,
		metaKey: false,
		...held,
	});
	const ready = { keys: true, typing: false, dialog: false, picked: true };

	it("deletes what is picked while the place has the keys", () => {
		expect(deleteKey(key("Delete"), ready, false)).toBe(true);
		expect(deleteKey(key("Delete"), ready, true)).toBe(true);
	});

	it("is Backspace too on a Mac, whose Delete key sends it, and not elsewhere", () => {
		expect(deleteKey(key("Backspace"), ready, true)).toBe(true);
		expect(deleteKey(key("Backspace"), ready, false)).toBe(false);
	});

	it("never deletes while typing, under a dialog, with nothing picked, or away from the place", () => {
		expect(deleteKey(key("Delete"), { ...ready, typing: true }, false)).toBe(false);
		expect(deleteKey(key("Delete"), { ...ready, dialog: true }, false)).toBe(false);
		expect(deleteKey(key("Delete"), { ...ready, picked: false }, false)).toBe(false);
		expect(deleteKey(key("Delete"), { ...ready, keys: false }, false)).toBe(false);
	});

	it("leaves a modified Delete to whatever else it is", () => {
		for (const held of ["shiftKey", "ctrlKey", "altKey", "metaKey"])
			expect(deleteKey(key("Delete", { [held]: true }), ready, false)).toBe(false);
		expect(deleteKey(key("Del"), ready, false)).toBe(false);
	});

	it("reaches the tree's Delete, or waits for a tree to mount", () => {
		const heard: TreeRequest[] = [];
		const request: TreeRequest = { action: "delete", stamp: "s1", indexes: [3, 4] };
		expect(hasPlaceActor()).toBe(false);
		expect(requestTreeAction(request, 0)).toBe("waiting");
		const stop = setPlaceActor((r) => {
			heard.push(r);
			return true;
		});
		expect(takePendingTreeAction(10)).toEqual(request);
		expect(requestTreeAction(request)).toBe("done");
		expect(heard).toEqual([request]);
		stop();
		expect(hasPlaceActor()).toBe(false);
	});

	// The two handlers, read as written: no page to press keys in here.
	const source = (file: string) =>
		readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");

	it("is heard by DataModel's tree, which deletes every row picked as its menu does", () => {
		const text = source("../src/app/PlaceBrowser.tsx");
		const handler = text.slice(text.indexOf("deleteNow.current = (e) =>"));
		expect(handler).toMatch(/if \(!held \|\| !deleteKey\(e, where, isMac\(\)\)\) return;/);
		expect(handler).toMatch(/void remove\(selection\.items, held\.stamp\);/);
		expect(text).toContain("delete: () => void remove(many, place.stamp),");
	});

	it("is heard by the 3D view with no tree mounted, which asks for one", () => {
		const text = source("../src/app/App.tsx");
		const handler = text.slice(text.indexOf("if (hasPlaceActor()) return;"));
		expect(handler).toMatch(/deleteKey\(e, where, isMac\(\)\)/);
		expect(handler).toMatch(/action: "delete" as const/);
		expect(handler).toMatch(/requestTreeAction\(request\)/);
	});
});

describe("the menu on empty space", () => {
	const source = (file: string) =>
		readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");

	it("offers Add Part, Insert… and Insert model…, each for Workspace at the press", () => {
		const text = source("../src/extensions/placeEditor/app/Viewport.tsx");
		const menu = text.slice(
			text.indexOf("function AddMenu("),
			text.indexOf("function PickedMenuView("),
		);
		expect([...menu.matchAll(/label: "([^"]+)"/g)].map((m) => m[1])).toEqual([
			"Add Part",
			"Insert…",
			"Insert Model…",
		]);
		// And says so, or names the model file it adds to where that is open by itself.
		expect(menu).toContain("label: menu.label");
		expect(menu).toContain("{ workspace: true, aim: menu.aim");
		expect(menu).toContain('run: () => insert("Part")');
		expect(menu).toContain("run: () => onInsertModel(menu.aim)");
		// The file picker outlives the menu, and hands its files to DataModel's tree with the press's ray.
		expect(text).toContain("offerModels(files, Date.now(), modelAim.current, modelUnder.current)");
	});

	it("is run by DataModel's tree: into Workspace, the class at once for Add Part, asking to turn editing on", () => {
		const text = source("../src/app/PlaceBrowser.tsx");
		const handler = text.slice(text.indexOf("insertNow.current = (picked, ask) =>"));
		expect(handler).toContain("ask?.workspace ? null : (selected ?? given)");
		expect(handler).toMatch(
			/if \(ask\?\.className\) \{\n\t+void addClass\(held, parent, ask\.className, ask\.aim\);/,
		);
		// The picker's pick goes where the press was; addClass's begin() asks with editing off.
		expect(text).toContain("void addClass(place, parent, value, addAim.current);");
		expect(text.slice(text.indexOf("const addClass = async"))).toMatch(
			/if \(await begin\(\)\) await change\(added, read\);/,
		);
	});
});
