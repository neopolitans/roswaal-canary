/**
 * Hierarchy, in DataModel's row menu and the 3D view's (hierarchySelect.ts):
 * what each of its four entries picks, for one and for several picked
 * together, when each has nothing to pick, and that it takes one pass over a
 * place of tens of thousands. And which rows DataModel opens for what it picked.
 */

import { describe, expect, it } from "vitest";

import { type RowMenuEntry, rowMenu } from "../src/app/addChild.js";
import {
	type HierarchyAction,
	hierarchyPick,
	hierarchyProblem,
	isHierarchyAction,
	rowsAbove,
} from "../src/app/hierarchySelect.js";
import { asMenuEntries, HIERARCHY_ENTRY, viewMenu } from "../src/app/instanceMenu.js";

type Node = [number, string, number, number];

/**
 * Workspace (0) > House (1) > Floor (2) > Wall (3) > Lamp (4), Door (5) in
 * Floor, Roof (6) in House; Rock (7) in Workspace; Lighting (8) > Sky (9);
 * Teams (10), with nothing in it.
 */
const NODES: Node[] = [
	[0, "Workspace", -1, 0],
	[1, "House", 0, 0],
	[1, "Floor", 1, 0],
	[2, "Wall", 2, 0],
	[3, "Lamp", 3, 0],
	[2, "Door", 2, 0],
	[2, "Roof", 1, 0],
	[2, "Rock", 0, 0],
	[4, "Lighting", -1, 0],
	[5, "Sky", 8, 0],
	[6, "Teams", -1, 0],
];
const pick = (action: HierarchyAction, ...items: number[]) => hierarchyPick(NODES, items, action);

describe("Select Children", () => {
	it("is what is directly inside", () => {
		expect(pick("selectChildren", 1)).toEqual([2, 6]);
		expect(pick("selectChildren", 0)).toEqual([1, 7]);
	});

	it("is that of everything picked, each once, in the tree's order", () => {
		expect(pick("selectChildren", 8, 3, 1)).toEqual([2, 4, 6, 9]);
	});

	it("keeps what was picked only where it is a child of something picked", () => {
		expect(pick("selectChildren", 1, 2)).toEqual([2, 3, 5, 6]);
	});
});

describe("Select All Descendants", () => {
	it("is everything below, at any depth", () => {
		expect(pick("selectDescendants", 1)).toEqual([2, 3, 4, 5, 6]);
		expect(pick("selectDescendants", 0)).toEqual([1, 2, 3, 4, 5, 6, 7]);
	});

	it("is each once with one picked inside another, which is in it itself", () => {
		expect(pick("selectDescendants", 3, 1)).toEqual([2, 3, 4, 5, 6]);
		expect(pick("selectDescendants", 2, 8)).toEqual([3, 4, 5, 9]);
	});
});

describe("Select Parent", () => {
	it("is each one's parent, once for those that share it", () => {
		expect(pick("selectParent", 4)).toEqual([3]);
		expect(pick("selectParent", 5, 3)).toEqual([2]);
		expect(pick("selectParent", 9, 6, 3)).toEqual([1, 2, 8]);
	});

	it("keeps a parent picked with its child, and passes over a service", () => {
		expect(pick("selectParent", 1, 2)).toEqual([0, 1]);
		expect(pick("selectParent", 0, 7)).toEqual([0]);
		expect(pick("selectParent", 8)).toEqual([]);
	});
});

describe("Select All Ancestors", () => {
	it("is every parent up to and including the service", () => {
		expect(pick("selectAncestors", 4)).toEqual([0, 1, 2, 3]);
		expect(pick("selectAncestors", 9)).toEqual([8]);
	});

	it("is each once for several, whichever way up is walked first", () => {
		expect(pick("selectAncestors", 6, 4, 9)).toEqual([0, 1, 2, 3, 8]);
		expect(pick("selectAncestors", 4, 6, 3)).toEqual([0, 1, 2, 3]);
		expect(pick("selectAncestors", 0)).toEqual([]);
	});
});

describe("an entry with nothing to pick", () => {
	const all: HierarchyAction[] = [
		"selectChildren",
		"selectDescendants",
		"selectParent",
		"selectAncestors",
	];

	it("says so exactly where it picks nothing", () => {
		const sets = [[], [0], [4], [8], [10], [4, 7], [0, 10], [4, 10], [0, 8], [99], [-1]];
		for (const items of sets)
			for (const action of all)
				expect(
					hierarchyProblem(NODES, items, action) === undefined,
					`${action} of ${items.join()}`,
				).toBe(hierarchyPick(NODES, items, action).length > 0);
	});

	it("says it shortly", () => {
		expect(hierarchyProblem(NODES, [4], "selectChildren")).toBe("Nothing is inside it");
		expect(hierarchyProblem(NODES, [4, 5], "selectDescendants")).toBe("Nothing is inside them");
		expect(hierarchyProblem(NODES, [0], "selectParent")).toBe("It is at the top of the place");
		expect(hierarchyProblem(NODES, [0, 8], "selectAncestors")).toBe(
			"They are at the top of the place",
		);
	});
});

describe("a place of tens of thousands", () => {
	it("has each answered in one pass, however deep it is and however many are picked", () => {
		// A chain 20,000 deep: walking each one's own way up or down would be 200 million steps.
		const deep: Node[] = Array.from({ length: 20_000 }, (_, i) => [0, `N${i}`, i - 1, 0]);
		const every = deep.map((_, i) => i);
		const started = performance.now();
		expect(hierarchyPick(deep, [0], "selectDescendants")).toEqual(every.slice(1));
		expect(hierarchyPick(deep, every, "selectDescendants")).toHaveLength(19_999);
		expect(hierarchyPick(deep, every, "selectChildren")).toHaveLength(19_999);
		expect(hierarchyPick(deep, every, "selectParent")).toHaveLength(19_999);
		expect(hierarchyPick(deep, every, "selectAncestors")).toEqual(every.slice(0, -1));
		// A few milliseconds: this is only far from what 200 million steps would take five times.
		expect(performance.now() - started).toBeLessThan(500);
	});
});

describe("Hierarchy in the menus", () => {
	const labels = [
		"Select Children",
		"Select All Descendants",
		"Select Parent",
		"Select All Ancestors",
	];

	it("is the same entry in both, its four in order", () => {
		expect(HIERARCHY_ENTRY.submenu.map((e) => e.label)).toEqual(labels);
		expect(HIERARCHY_ENTRY.submenu.every((e) => isHierarchyAction(e.action))).toBe(true);
		for (const menu of [rowMenu(true, false), viewMenu(false), viewMenu(true, false)])
			expect(menu.flat().filter((e) => e === HIERARCHY_ENTRY)).toHaveLength(1);
	});

	it("is drawn as a submenu whose entries run, or say why they cannot be chosen", () => {
		const ran: string[] = [];
		const entries = asMenuEntries<RowMenuEntry["action"]>([HIERARCHY_ENTRY], (action) => {
			const problem = isHierarchyAction(action) && hierarchyProblem(NODES, [0], action);
			return {
				run: () => ran.push(action),
				...(problem ? { disabled: true, title: problem } : {}),
			};
		});
		expect(entries).toHaveLength(1);
		expect(entries[0].run).toBeUndefined();
		const inside = (entries[0].submenu ?? []).flatMap((s) => s.entries).filter((e) => !!e);
		expect(inside.map((e) => [e.label, e.disabled ?? false])).toEqual(
			labels.map((label, i) => [label, i > 1]),
		);
		expect(inside[2].title).toBe("It is at the top of the place");
		inside[1].run?.({} as never);
		expect(ran).toEqual(["selectDescendants"]);
	});
});

describe("the rows opened for what is picked", () => {
	it("are those above it", () => {
		expect([...rowsAbove(NODES, [4, 9]).open].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 8]);
		expect(rowsAbove(NODES, [0]).open.size).toBe(0);
	});

	it("list every child only where the way to a row is past the first of them", () => {
		// A Folder of 500, the last holding one.
		const wide: Node[] = [
			[0, "Workspace", -1, 0],
			[1, "Parts", 0, 0],
			...Array.from({ length: 500 }, (_, i): Node => [2, `Part${i}`, 1, 0]),
			[3, "Decal", 501, 0],
		];
		expect(rowsAbove(wide, [2], 200)).toEqual({ open: new Set([1, 0]), whole: new Set() });
		expect(rowsAbove(wide, [201], 200).whole).toEqual(new Set());
		expect(rowsAbove(wide, [202], 200).whole).toEqual(new Set([1]));
		expect(rowsAbove(wide, [502], 200).whole).toEqual(new Set([1]));
		// Without a limit, every one opened lists all it has.
		expect(rowsAbove(wide, [2]).whole).toEqual(new Set([1, 0]));
	});
});
