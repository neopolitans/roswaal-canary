/**
 * The DataModel view's selection, carried from one version of the place to
 * the next. By path alone, an edit to the second of two same-named parts
 * moved the selection to the first (the author, on an iPad, 16 Dec 2026).
 */

import { describe, expect, it } from "vitest";

import { renumber } from "../src/app/PlaceBrowser.jsx";

type Row = [number, string, number, number];

// Workspace, then Model holding three parts all named "Part".
const before: Row[] = [
	[0, "Workspace", -1, 0],
	[1, "Model", 0, 0],
	[2, "Part", 1, 0],
	[2, "Part", 1, 0],
	[2, "Part", 1, 0],
];

describe("renumber", () => {
	it("keeps every index when a property changed", () => {
		const map = renumber(
			before,
			before.map((r) => [...r] as Row),
			undefined,
		);
		expect([2, 3, 4].map(map)).toEqual([2, 3, 4]);
	});

	it("tells same-named siblings apart when the tree changed", () => {
		// A new part added at the top of the Workspace pushes the others down one.
		const after: Row[] = [
			[0, "Workspace", -1, 0],
			[2, "Added", 0, 0],
			[1, "Model", 0, 0],
			[2, "Part", 2, 0],
			[2, "Part", 2, 0],
			[2, "Part", 2, 0],
		];
		const map = renumber(before, after, undefined);
		expect([2, 3, 4].map(map)).toEqual([3, 4, 5]);
		expect(map(1)).toBe(2);
	});

	it("follows a rename", () => {
		const after: Row[] = [
			[0, "Workspace", -1, 0],
			[1, "Ship", 0, 0],
			[2, "Part", 1, 0],
			[2, "Part", 1, 0],
			[2, "Part", 1, 0],
		];
		const map = renumber(before, after, {
			from: ["Workspace", "Model"],
			to: ["Workspace", "Ship"],
		});
		expect(map(1)).toBe(1);
	});
});
