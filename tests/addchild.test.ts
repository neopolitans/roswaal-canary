/**
 * Add Instance…'s picker and the row menu that opens it: a Roswaal class is one
 * of the picker's choices where it is offered, and nowhere an entry of the
 * menu.
 *
 * The picker is the type picker's own shell (`ValuePicker`); these test the
 * parts that are decisions, since there is no DOM here to render it into.
 */

import { describe, expect, it } from "vitest";
import {
	addChange,
	addChoices,
	addDetail,
	addGroup,
	roswaalChoice,
	rowMenu,
} from "../src/app/addChild.js";
import { classDetail, enterChoice, rankMatches } from "../src/app/ValuePicker.js";
import { classIconOf, purposeLabel } from "../src/core/classIcons.js";
import { addableClasses, parentProblem } from "../src/core/rbx/instanceRules.js";
import { roswaalClassesFor } from "../src/core/rbx/roswaalEdit.js";
import { ROSWAAL_CLASSES } from "../src/core/rbx/roswaalObjects.js";
import { classGroup } from "../src/core/roblox.js";

const engineOnly = (parent: string) => addableClasses().filter((c) => !parentProblem(c, parent));

describe("what Add Instance… lists", () => {
	it("holds a Roswaal class under each class it is offered under, with the preference on", () => {
		// A parent is named by its class, or by its Roswaal class where it is a Roswaal object (a Folder).
		for (const known of Object.values(ROSWAAL_CLASSES))
			for (const parent of known.offeredUnder)
				expect(
					Object.hasOwn(ROSWAAL_CLASSES, parent)
						? addChoices("Folder", true, parent)
						: addChoices(parent, true),
				).toContain(known.name);
		expect(addChoices("Lighting", true)).toContain("SSREffect");
		expect(addChoices("Sky", true)).toContain("SSREffect");
	});

	it("is the engine's classes alone with the preference off, and under any other parent", () => {
		expect(addChoices("Lighting", false)).toEqual(engineOnly("Lighting"));
		expect(addChoices("Sky", false)).toEqual(engineOnly("Sky"));
		for (const parent of ["Workspace", "Folder", "ReplicatedStorage"]) {
			expect(roswaalClassesFor(parent)).toEqual([]);
			expect(addChoices(parent, true)).toEqual(engineOnly(parent));
		}
	});

	it("offers SketchbookStyle on a part, a union or a Model alone, under Parts and the world", () => {
		for (const parent of ["Part", "WedgePart", "MeshPart", "UnionOperation", "Model", "Seat"]) {
			expect(roswaalClassesFor(parent).map((known) => known.name)).toEqual(["SketchbookStyle"]);
			const listed = addChoices(parent, true);
			expect(listed).toContain("SketchbookStyle");
			expect(listed.filter((name) => name !== "SketchbookStyle")).toEqual(engineOnly(parent));
			expect(addChoices(parent, false)).not.toContain("SketchbookStyle");
			expect(addGroup("SketchbookStyle", parent, true)).toBe("Parts and the world");
			expect(addChange(4, "SketchbookStyle", parent, true)).toEqual({
				kind: "add",
				index: 4,
				roswaal: "SketchbookStyle",
			});
		}
		expect(addChoices("Lighting", true)).not.toContain("SketchbookStyle");
	});

	it("adds to the engine's classes, in name order, and takes none away", () => {
		const listed = addChoices("Lighting", true);
		expect(listed).toEqual([...listed].sort());
		const own = [
			"SSREffect",
			"SketchbookEffect",
			"CloudEffect",
			"PainterlyEffect",
			"LensEffect",
			"MistEffect",
			"WeatherEffect",
			"WaterEffect",
		];
		expect(listed.filter((name) => !own.includes(name))).toEqual(engineOnly("Lighting"));
		for (const name of own) expect(listed).toContain(name);
	});

	it("holds SSRMaterialProperties under an SSREffect alone, with what a Folder takes", () => {
		const listed = addChoices("Folder", true, "SSREffect");
		expect(listed).toEqual([...listed].sort());
		expect(listed.filter((name) => name !== "SSRMaterialProperties")).toEqual(engineOnly("Folder"));
		expect(listed).not.toContain("SSREffect");
		// Not in Lighting, a Sky, a plain Folder, or another SSRMaterialProperties.
		for (const [parent, shownAs] of [
			["Lighting", undefined],
			["Sky", undefined],
			["Folder", undefined],
			["Folder", "SSRMaterialProperties"],
		] as const)
			expect(addChoices(parent, true, shownAs)).not.toContain("SSRMaterialProperties");
		// Off, an SSREffect is the Folder it is.
		expect(addChoices("Folder", false, "SSREffect")).toEqual(engineOnly("Folder"));
		expect(roswaalChoice("SSRMaterialProperties", "Folder", true, "SSREffect")).toBe(
			ROSWAAL_CLASSES.SSRMaterialProperties,
		);
		expect(roswaalChoice("SSRMaterialProperties", "Folder", true)).toBeUndefined();
		expect(roswaalChoice("SSRMaterialProperties", "Folder", false, "SSREffect")).toBeUndefined();
		expect(addGroup("SSRMaterialProperties", "Folder", true, "SSREffect")).toBe("Lighting and sky");
		expect(addDetail("SSRMaterialProperties", "Folder", true, "SSREffect")).toBe(
			"SSRMaterialProperties › Roswaal object (Folder)",
		);
		expect(addChange(3, "SSRMaterialProperties", "Folder", true, "SSREffect")).toEqual({
			kind: "add",
			index: 3,
			roswaal: "SSRMaterialProperties",
		});
		// A Folder's own classes are added as ever under an SSREffect.
		expect(addChange(3, "Folder", "Folder", true, "SSREffect")).toEqual({
			kind: "add",
			index: 3,
			className: "Folder",
			name: "Folder",
		});
	});
});

describe("where a Roswaal class sits", () => {
	it("is under Lighting and sky, beside the effects Lighting holds", () => {
		expect(addGroup("SSREffect", "Lighting", true)).toBe(purposeLabel("light"));
		expect(addGroup("SSREffect", "Sky", true)).toBe("Lighting and sky");
		expect(purposeLabel(classIconOf("BloomEffect")?.purpose ?? "studio")).toBe(
			addGroup("SSREffect", "Lighting", true),
		);
	});

	it("leaves every engine class under its family", () => {
		for (const name of ["BloomEffect", "Sky", "Folder"]) {
			expect(addGroup(name, "Lighting", true)).toBe(classGroup(name));
			expect(addDetail(name, "Lighting", true)).toBe(classDetail(name));
		}
	});

	it("says what is made of it: a Folder", () => {
		expect(addDetail("SSREffect", "Lighting", true)).toBe("SSREffect › Roswaal object (Folder)");
		expect(addDetail("SSREffect", "Lighting", false)).toBe("");
		expect(addDetail("SSREffect", "Workspace", true)).toBe("");
	});
});

describe("searching for a Roswaal class", () => {
	it("finds it by its name or the start of it, first", () => {
		const listed = addChoices("Lighting", true);
		expect(rankMatches(listed, "SSR")?.[0]).toBe("SSREffect");
		expect(rankMatches(listed, "ssreffect")).toEqual(["SSREffect"]);
		expect(enterChoice(rankMatches(listed, "SSR"), "SSREffect", "SSR")).toBe("SSREffect");
	});

	it("finds nothing of that name where it is not offered", () => {
		expect(rankMatches(addChoices("Lighting", false), "SSREffect")).toEqual([]);
		expect(rankMatches(addChoices("Workspace", true), "SSREffect")).toEqual([]);
	});
});

describe("what picking adds", () => {
	it("is the Roswaal object, made whole by the server in one change", () => {
		expect(addChange(4, "SSREffect", "Lighting", true)).toEqual({
			kind: "add",
			index: 4,
			roswaal: "SSREffect",
		});
		expect(addChange(7, "SSREffect", "Sky", true)).toEqual({
			kind: "add",
			index: 7,
			roswaal: "SSREffect",
		});
	});

	it("is an instance of the class for anything else, a name typed by hand too", () => {
		const plain = (value: string, parent: string, on: boolean) =>
			expect(addChange(2, value, parent, on)).toEqual({
				kind: "add",
				index: 2,
				className: value,
				name: value,
			});
		plain("BloomEffect", "Lighting", true);
		plain("SSREffect", "Lighting", false);
		plain("SSREffect", "Workspace", true);
		plain("NotAClassYet", "Lighting", true);
	});

	it("is the engine's class where the engine has one of the name", () => {
		expect(roswaalChoice("BloomEffect", "Lighting", true)).toBeUndefined();
		expect(roswaalChoice("SSREffect", "Lighting", true)).toBe(ROSWAAL_CLASSES.SSREffect);
	});
});

describe("a row's menu", () => {
	const labels = (canPin: boolean, ungroups = false) =>
		rowMenu(canPin, ungroups)
			.flat()
			.map((entry) => entry.label);

	it("adds through Add Instance… alone: no entry for a Roswaal class", () => {
		expect(labels(true)).toEqual([
			"Add Instance…",
			"Pin in a window",
			"Rename",
			"Duplicate",
			"Duplicate in place",
			"Tiled duplicates…",
			"Hierarchy",
			"Group",
			"Group as Folder",
			"Insert model…",
			"Isolate",
			"Edit as RBXM",
			"Save as RBXM…",
			"Copy as JSON",
			"Delete",
		]);
		expect(labels(false)).toEqual([
			"Add Instance…",
			"Rename",
			"Duplicate",
			"Duplicate in place",
			"Tiled duplicates…",
			"Hierarchy",
			"Group",
			"Group as Folder",
			"Insert model…",
			"Isolate",
			"Edit as RBXM",
			"Save as RBXM…",
			"Copy as JSON",
			"Delete",
		]);
		for (const known of Object.values(ROSWAAL_CLASSES))
			expect(labels(true).some((label) => label.includes(known.name))).toBe(false);
	});

	it("has Ungroup where everything picked is a Model or a Folder", () => {
		const all = labels(false, true);
		expect(all.slice(all.indexOf("Group"), all.indexOf("Ungroup") + 1)).toEqual([
			"Group",
			"Group as Folder",
			"Ungroup",
		]);
	});

	it("has Rename between Add Instance… and Duplicate, for a screen with no F2", () => {
		for (const canPin of [true, false]) {
			const first = rowMenu(canPin, false)[0].flatMap((entry) =>
				"action" in entry ? [entry] : [],
			);
			const at = first.findIndex((entry) => entry.action === "rename");
			expect(first[at]).toEqual({
				label: "Rename",
				icon: "rename",
				action: "rename",
				title: "Type a new name (F2)",
			});
			expect(first.findIndex((entry) => entry.action === "add")).toBeLessThan(at);
			expect(first[at + 1].action).toBe("duplicate");
		}
	});

	it("keeps Delete apart, and marked", () => {
		expect(rowMenu(true, false).at(-1)).toEqual([
			{ label: "Delete", icon: "remove", action: "delete", danger: true },
		]);
	});
});
