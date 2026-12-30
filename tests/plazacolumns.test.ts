/** A menu of the Tool Plaza in columns: what is under one heading stays together (May, 30 Dec 2026). */

import { describe, expect, it } from "vitest";
import type { Entry } from "../src/extensions/placeEditor/app/rooms/menuRows.js";
import { MODE_ROWS } from "../src/extensions/placeEditor/app/rooms/menuRows.js";
import { columnsOf } from "../src/extensions/placeEditor/app/shapes/HandMenu.jsx";

const some = (of: string | undefined, many: number): Entry[] =>
	Array.from({ length: many }, (_, i) => ({
		...{ id: `${of} ${i}`, label: `${i}`, icon: "star" as const },
		...(of ? { of } : {}),
		can: () => ({}),
		run: () => undefined,
	}));
const heads = (columns: ReturnType<typeof columnsOf>) =>
	columns.map((column) => column.flatMap(({ head }) => (head === undefined ? [] : [head])));

describe("columns", () => {
	it("begin a group anew where it has not the room under the last one", () => {
		const columns = columnsOf(
			[...some("A", 5), ...some("B", 4), ...some("C", 5), ...some("D", 2)],
			14,
		);
		expect(heads(columns)).toEqual([
			["A", "B"],
			["C", "D"],
		]);
		expect(columns.map(({ length }) => length)).toEqual([11, 9]);
	});
	it("are level where one group goes on beside itself", () => {
		const columns = columnsOf(some("Long", 30), 14);
		expect(heads(columns)).toEqual([["Long"], [""], [""]]);
		expect(columns.map(({ length }) => length)).toEqual([14, 14, 5]);
	});
	it("are as they were with no headings, and lose nothing", () => {
		expect(columnsOf(some(undefined, 20), 14).map(({ length }) => length)).toEqual([14, 6]);
		expect(columnsOf([], 14)).toEqual([]);
		for (const { words } of MODE_ROWS)
			for (const { entries } of words)
				for (const rows of [14, 9, 5]) {
					const all = columnsOf(entries, rows);
					expect(all.flat().flatMap(({ entry }) => entry?.id ?? [])).toEqual(
						entries.map(({ id }) => id),
					);
					for (const column of all) expect(column.length).toBeLessThanOrEqual(rows);
				}
	});
});
