/**
 * Number repeated names (Settings › DataModel): an instance added or
 * duplicated whose name a sibling has takes a number at its end, where the
 * request asks for it, in a binary place and an XML one. Off, and for every
 * other change, names are as they were.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { numberedChange } from "../src/app/addChild.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { pathOf } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances, type InstanceChange, nextFreeName } from "../src/core/rbx/instances.js";
import { ApiSession } from "../src/server/routes.js";

const utf8 = new TextEncoder();

describe("the name a new instance takes", () => {
	it("is its own while no sibling has it", () => {
		expect(nextFreeName("Part", [])).toBe("Part");
		expect(nextFreeName("Part", ["Folder", "Part2", "Model"])).toBe("Part");
	});

	it("is numbered from 2 where a sibling has it", () => {
		expect(nextFreeName("Part", ["Part"])).toBe("Part2");
		expect(nextFreeName("Part", ["Part", "Part2"])).toBe("Part3");
		expect(nextFreeName("Part", ["Part", "Part", "Part2", "Part3"])).toBe("Part4");
	});

	it("takes the lowest number free, a gap before the end", () => {
		expect(nextFreeName("Part", ["Part", "Part3", "Part4"])).toBe("Part2");
		expect(nextFreeName("Part", ["Part", "Part2", "Part4"])).toBe("Part3");
	});

	it("carries on from the digits a name ends in, at their width", () => {
		expect(nextFreeName("Part2", ["Part", "Part2"])).toBe("Part3");
		expect(nextFreeName("Part2", ["Part2", "Part3", "Part5"])).toBe("Part4");
		expect(nextFreeName("Part9", ["Part9"])).toBe("Part10");
		expect(nextFreeName("Door01", ["Door01"])).toBe("Door02");
		expect(nextFreeName("Door99", ["Door99"])).toBe("Door100");
		expect(nextFreeName("7", ["7"])).toBe("8");
		// Never back to a lower number that is free: Part1 is not Part5's next.
		expect(nextFreeName("Part5", ["Part5"])).toBe("Part6");
	});

	it("tells names apart by case, as Roblox does", () => {
		expect(nextFreeName("part", ["Part"])).toBe("part");
		expect(nextFreeName("Part", ["Part", "part2"])).toBe("Part2");
	});

	it("is left as it is where the numbered name would be no name", () => {
		const long = "x".repeat(100);
		expect(nextFreeName(long, [long])).toBe(long);
		const digits = "1".repeat(20);
		expect(nextFreeName(digits, [digits])).toBe(digits);
	});
});

describe("a change sent with the setting", () => {
	it("asks for a number on an add and a duplicate, with it on", () => {
		expect(numberedChange({ kind: "duplicate", index: 3 }, true)).toEqual({
			kind: "duplicate",
			index: 3,
			numbered: true,
		});
		expect(
			numberedChange({ kind: "add", index: 1, className: "Part", name: "Part" }, true),
		).toEqual({ kind: "add", index: 1, className: "Part", name: "Part", numbered: true });
		expect(numberedChange({ kind: "add", index: 1, roswaal: "SSREffect" }, true)).toEqual({
			kind: "add",
			index: 1,
			roswaal: "SSREffect",
			numbered: true,
		});
	});

	it("is as it was with it off, and for any other change", () => {
		const duplicate = { kind: "duplicate", index: 3 } as const;
		expect(numberedChange(duplicate, false)).toBe(duplicate);
		const move = { kind: "move", index: 3, parent: 1 } as const;
		expect(numberedChange(move, true)).toBe(move);
		const remove = { kind: "delete", index: 3 } as const;
		expect(numberedChange(remove, true)).toBe(remove);
	});
});

for (const format of ["binary", "xml"] as const) {
	describe(`names numbered in a ${format} place`, () => {
		const blank = () => (format === "binary" ? blankPlaceBytes() : utf8.encode(blankPlaceXml()));

		function place() {
			let bytes = blank();
			const doc = () => readRbx(bytes);
			const ref = (p: string) => doc().instances.find((i) => pathOf(i).join("/") === p)!.ref!;
			return {
				ref,
				names: (p: string) =>
					doc()
						.instances.find((i) => pathOf(i).join("/") === p)!
						.children.map((c) => c.name),
				change(change: InstanceChange) {
					bytes = changeInstances(bytes, change).bytes;
				},
			};
		}
		const add = (
			p: ReturnType<typeof place>,
			name: string,
			numbered?: boolean,
		): InstanceChange => ({
			kind: "add",
			parent: p.ref("ReplicatedStorage"),
			className: "Folder",
			name,
			...(numbered ? { numbered } : {}),
		});

		it("numbers each add after the first", () => {
			const p = place();
			for (let n = 0; n < 3; n++) p.change(add(p, "Folder", true));
			expect(p.names("ReplicatedStorage")).toEqual(["Folder", "Folder2", "Folder3"]);
		});

		it("leaves the names the same without the flag", () => {
			const p = place();
			p.change(add(p, "Folder"));
			p.change(add(p, "Folder"));
			p.change({ kind: "duplicate", target: p.ref("ReplicatedStorage/Folder") });
			expect(p.names("ReplicatedStorage")).toEqual(["Folder", "Folder", "Folder"]);
		});

		it("numbers a copy and not what is in it, and renames nothing that was there", () => {
			const p = place();
			p.change(add(p, "Kit"));
			p.change(add(p, "Kit"));
			p.change({
				kind: "add",
				parent: p.ref("ReplicatedStorage/Kit"),
				className: "Folder",
				name: "Kit",
			});
			p.change({ kind: "duplicate", target: p.ref("ReplicatedStorage/Kit"), numbered: true });
			// Where the copy sits among them is the format's; its name is not.
			expect(p.names("ReplicatedStorage").sort()).toEqual(["Kit", "Kit", "Kit2"]);
			expect(p.names("ReplicatedStorage/Kit2")).toEqual(["Kit"]);
		});

		it("carries a copy's number on from the one it copies", () => {
			const p = place();
			p.change(add(p, "Part2"));
			p.change({ kind: "duplicate", target: p.ref("ReplicatedStorage/Part2"), numbered: true });
			p.change({ kind: "duplicate", target: p.ref("ReplicatedStorage/Part2"), numbered: true });
			expect(p.names("ReplicatedStorage").sort()).toEqual(["Part2", "Part3", "Part4"]);
		});

		it("writes a numbered name that XML has to escape", () => {
			const p = place();
			p.change(add(p, "A<&>B"));
			p.change({ kind: "duplicate", target: p.ref("ReplicatedStorage/A<&>B"), numbered: true });
			expect(p.names("ReplicatedStorage")).toEqual(["A<&>B", "A<&>B2"]);
		});
	});

	describe(`the instance route, numbering in a ${format} place`, () => {
		let root = "";
		afterEach(async () => {
			if (root) await rm(root, { recursive: true, force: true });
		});

		type Answer = {
			stamp: string;
			outline: { nodes: [number, string, number, number][] };
			index?: number;
			undo?: Record<string, unknown>;
		};

		async function open() {
			root = await mkdtemp(path.join(os.tmpdir(), "roswaal-numbered-"));
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(
				path.join(root, format === "binary" ? "place.rbxl" : "place.rbxlx"),
				format === "binary" ? blankPlaceBytes() : blankPlaceXml(),
			);
			const session = new ApiSession({});
			await session.openAt(root);
			let now = (await session.handle("GET", "/place")) as Answer;
			const at = (name: string) => now.outline.nodes.findIndex(([, n]) => n === name);
			const send = async (body: Record<string, unknown>) => {
				now = (await session.handle("POST", "/place/instance", {
					body: { stamp: now.stamp, ...body },
				})) as Answer;
				return now;
			};
			const under = (name: string) => {
				const parent = at(name);
				return now.outline.nodes.filter(([, , p]) => p === parent).map(([, n]) => n);
			};
			return { session, at, send, under };
		}

		it("numbers an add and a duplicate that ask for it, and one undo takes each", async () => {
			const { at, send, under } = await open();
			const add = { kind: "add", className: "Folder", name: "Folder", numbered: true };
			await send({ ...add, index: at("ReplicatedStorage") });
			const second = await send({ ...add, index: at("ReplicatedStorage") });
			expect(under("ReplicatedStorage")).toEqual(["Folder", "Folder2"]);
			expect(second.outline.nodes[second.index!][1]).toBe("Folder2");
			expect(second.undo).toMatchObject({ kind: "delete", index: second.index });

			const copy = await send({ kind: "duplicate", index: at("Folder2"), numbered: true });
			expect(under("ReplicatedStorage").sort()).toEqual(["Folder", "Folder2", "Folder3"]);
			expect(copy.outline.nodes[copy.index!][1]).toBe("Folder3");

			// What undoes a numbered copy deletes it, and nothing else is touched.
			expect(copy.undo).toMatchObject({ kind: "delete", index: copy.index });
			const undone = await send(copy.undo!);
			expect(under("ReplicatedStorage")).toEqual(["Folder", "Folder2"]);
			// And what redoes it puts back the name it had, not a new number.
			await send(undone.undo!);
			expect(under("ReplicatedStorage").sort()).toEqual(["Folder", "Folder2", "Folder3"]);
		});

		it("leaves names the same without the flag, and with one that is not true", async () => {
			const { at, send, under } = await open();
			const add = { kind: "add", className: "Folder", name: "Folder" };
			await send({ ...add, index: at("ReplicatedStorage") });
			await send({ ...add, index: at("ReplicatedStorage"), numbered: "yes" });
			await send({ kind: "duplicate", index: at("Folder") });
			expect(under("ReplicatedStorage")).toEqual(["Folder", "Folder", "Folder"]);
		});

		it("numbers a Roswaal object as any other", async () => {
			const { at, send, under } = await open();
			const add = { kind: "add", roswaal: "SSREffect", numbered: true };
			await send({ ...add, index: at("Lighting") });
			const second = await send({ ...add, index: at("Lighting") });
			expect(under("Lighting").filter((n) => n.startsWith("SSREffect"))).toEqual([
				"SSREffect",
				"SSREffect2",
			]);
			await send(second.undo!);
			expect(under("Lighting").filter((n) => n.startsWith("SSREffect"))).toEqual(["SSREffect"]);
		});
	});
}
