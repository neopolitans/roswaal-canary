/**
 * The 3D view's actions: the one list the bars, their hints and the view's
 * keys read. A key does what the tile says it does, and a greyed tile says why.
 */

import { describe, expect, it } from "vitest";
import {
	type ActionView,
	actionForKey,
	barGroups,
	EDITING_OFF,
	moreActions,
	toolOptions,
	viewAction,
} from "../src/extensions/placeEditor/app/viewport/viewActions.js";

const view = (over: Partial<ActionView> = {}): ActionView => ({
	tool: "select",
	editable: true,
	pivotEdit: false,
	pivotNote: null,
	space: "object",
	boxSelect: false,
	scaleBoth: false,
	picked: 1,
	canUndo: true,
	canRedo: true,
	statsOverlay: false,
	dataModelShown: false,
	propertiesShown: false,
	...over,
});
const press = (key: string, over: Partial<Parameters<typeof actionForKey>[0]> = {}) => ({
	key,
	code: key,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	altKey: false,
	...over,
});

describe("the 3D view's actions", () => {
	it("greys the editing tools with editing off, and says why", () => {
		for (const id of [
			"move",
			"rotate",
			"scale",
			"pivot",
			"space",
			"delete",
			"duplicate",
		] as const) {
			const shown = viewAction(id, view({ editable: false }));
			expect(shown.disabled, id).toBe(true);
			expect(shown.title, id).toContain(EDITING_OFF);
		}
		expect(viewAction("select", view({ editable: false })).disabled).toBe(false);
		// The tree asks to turn editing on.
		expect(viewAction("insert", view({ editable: false })).disabled).toBe(false);
	});

	it("tells an action that only waits on editing from one greyed for its own reason", () => {
		const off = { editable: false };
		expect(viewAction("move", view(off)).needsEditing).toBe(true);
		expect(viewAction("delete", view(off)).needsEditing).toBe(true);
		expect(viewAction("delete", view({ ...off, picked: 0 })).needsEditing).toBe(false);
		expect(viewAction("select", view(off)).needsEditing).toBe(false);
		expect(viewAction("undo", view({ ...off, canUndo: false })).needsEditing).toBe(false);
		expect(viewAction("move", view()).needsEditing).toBe(false);
	});

	it("lights the tool in use, and holds Scale back while Edit Pivot is on", () => {
		expect(viewAction("move", view({ tool: "move" })).on).toBe(true);
		expect(viewAction("select", view({ tool: "move" })).on).toBe(false);
		expect(viewAction("scale", view({ pivotEdit: true })).disabled).toBe(true);
		expect(viewAction("move", view({ pivotEdit: true })).disabled).toBe(false);
	});

	it("keeps Edit Pivot there to turn off where what is picked has no pivot", () => {
		const note = "A Folder has no pivot";
		expect(viewAction("pivot", view({ pivotNote: note })).disabled).toBe(true);
		expect(viewAction("pivot", view({ pivotNote: note })).title).toContain(note);
		expect(viewAction("pivot", view({ pivotNote: note, pivotEdit: true })).disabled).toBe(false);
	});

	it("says how many Delete and Duplicate take", () => {
		expect(viewAction("delete", view({ picked: 107 })).title).toContain("Delete 107");
		expect(viewAction("delete", view({ picked: 0 })).disabled).toBe(true);
		expect(viewAction("duplicate", view({ picked: 1 })).disabled).toBe(false);
		expect(viewAction("duplicate", view({ picked: 2 }))).toMatchObject({
			disabled: false,
			title: "Duplicate 2, the copies above them (Ctrl+D)",
		});
		expect(viewAction("duplicate", view({ picked: 0 })).disabled).toBe(true);
	});

	it("puts every tile the small bar leaves out in More", () => {
		expect(barGroups(false).flat()).toHaveLength(13);
		// The modes' two are tabs in the top row for a mouse.
		expect(barGroups(false, true).flat()).toHaveLength(11);
		// More itself is the seventh.
		expect(barGroups(true).flat()).toHaveLength(6);
		expect([...barGroups(true).flat(), ...moreActions()].sort()).toEqual(
			barGroups(false).flat().sort(),
		);
	});

	it("offers a tool's options only while it is out", () => {
		expect(toolOptions(null)).toEqual([]);
		expect(toolOptions("select")).toEqual([]);
		expect(toolOptions("move")).toContain("pivot");
		expect(toolOptions("scale")).toContain("bothSides");
		expect(toolOptions("scale")).not.toContain("pivot");
	});
});

describe("the 3D view's keys", () => {
	it("are the ones the hints name", () => {
		for (const [key, id] of [
			["1", "select"],
			["2", "move"],
			["3", "rotate"],
			["4", "scale"],
			["F", "focus"],
			["Home", "fit"],
			["P", "pivot"],
		] as const) {
			expect(actionForKey(press(key))).toBe(id);
			expect(viewAction(id, view()).title).toContain(`(${key})`);
		}
		expect(actionForKey(press("Escape"))).toBe("clear");
		expect(actionForKey(press("F2", { shiftKey: true }))).toBe("stats");
		expect(actionForKey(press("f"))).toBe("focus");
		expect(actionForKey(press("p"))).toBe("pivot");
		expect(actionForKey(press("p", { ctrlKey: true }))).toBeNull();
	});

	it("takes Ctrl+L or Cmd+L, and no other key with either", () => {
		expect(actionForKey(press("l", { code: "KeyL", ctrlKey: true }))).toBe("space");
		expect(actionForKey(press("l", { code: "KeyL", metaKey: true }))).toBe("space");
		expect(actionForKey(press("l", { code: "KeyL", ctrlKey: true, shiftKey: true }))).toBeNull();
		expect(actionForKey(press("f", { ctrlKey: true }))).toBeNull();
		expect(actionForKey(press("1", { metaKey: true }))).toBeNull();
	});

	it("leaves Alt and a number, plain F2 and L, and letters it has no use for", () => {
		expect(actionForKey(press("2", { altKey: true }))).toBeNull();
		expect(actionForKey(press("F2"))).toBeNull();
		expect(actionForKey(press("l", { code: "KeyL" }))).toBeNull();
		expect(actionForKey(press("w", { code: "KeyW" }))).toBeNull();
	});
});
