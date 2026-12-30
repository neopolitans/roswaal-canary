/**
 * The examples with very much in them: what each has, what it has not, and
 * that it is the same place once Roswaal has read it and written it again.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { DEMO_PROJECTS } from "../src/core/demoProjects.js";
import { documentDifference } from "../src/core/rbx/compare.js";
import type { CFrameValue, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { modelBox } from "../src/core/rbx/model.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import type { Sketch } from "../src/core/sketches/sketch.js";
import { linesIn, readSketch, writeSketch } from "../src/core/sketches/sketchFile.js";

const LONG = 120_000;
const read = (file: string) => new Uint8Array(readFileSync(`examples/${file}`));
const at = (doc: RbxDocument, path: string): RbxInstance => {
	let here = doc.roots.find((one) => one.className === "Workspace") as RbxInstance;
	for (const name of path.split(" > "))
		here = here.children.find((one) => one.name === name) as RbxInstance;
	return here;
};
const sketchIn = (text: string): Sketch => {
	const read = readSketch(text);
	if ("problem" in read) throw new Error(read.problem);
	expect(read.lost).toBe(0);
	return read.sketch;
};
/** Every link to something on Roblox, by the class that holds it. */
const links = (doc: RbxDocument): string[] =>
	[...walk(doc.roots)].flatMap(({ className, props }) =>
		[...props.values()].flatMap(({ value }) =>
			/rbxassetid:|roblox\.com|assetdelivery/i.test(
				typeof value === "string"
					? value
					: value && typeof value === "object" && "uri" in value
						? String(value.uri)
						: "",
			)
				? [className]
				: [],
		),
	);

describe.each(["aemoria", "aemoria-low", "cliffside-haven-sketches"])("the place of %s", (dir) => {
	let doc: RbxDocument;
	beforeAll(() => {
		doc = readRbx(read(`${dir}/place.rbxl`));
	}, LONG);

	it("links to nothing on Roblox but the standard sky", () => {
		expect(new Set(links(doc))).toEqual(new Set(["Sky"]));
	});

	it("has no script", () => {
		expect([...walk(doc.roots)].filter((one) => /Script$/.test(one.className))).toEqual([]);
	});

	it(
		"is the same read and written again",
		() => {
			expect(documentDifference(doc, readRbx(writeBinaryPlace(doc)))).toBeUndefined();
		},
		LONG,
	);
});

describe.each([
	["aemoria", 207_409, undefined],
	["aemoria-low", 31_563, "Low detail"],
])("%s", (dir, count, detail) => {
	it(
		"is whole, with the front page's views",
		() => {
			const doc = readRbx(read(`${dir}/place.rbxl`));
			const parts = [...walk([at(doc, "Aemoria")])].filter((one) => /Part$/.test(one.className));
			expect(parts).toHaveLength(count);
			expect(at(doc, "Views").children.map((one) => one.className)).toEqual(
				Array.from({ length: 10 }, () => "Camera"),
			);
			// The bed, which shows through glass and before the water is there, is the sea's colour: Sand is the seventh.
			const colours = at(doc, "Terrain").props.get("MaterialColors")?.value as Uint8Array;
			expect([...colours.subarray(18, 21)]).toEqual([62, 122, 138]);
			expect(DEMO_PROJECTS.find((one) => one.dir === dir)?.detail).toBe(detail);
		},
		LONG,
	);
});

describe("the two Aemorias in the list", () => {
	const order = DEMO_PROJECTS.map((one) => one.dir);
	const full = DEMO_PROJECTS.find((one) => one.dir === "aemoria");

	it("has the light one first, beside Quiet Shrine", () => {
		expect(order.slice(0, 3)).toEqual(["quiet-shrine", "aemoria-low", "aemoria"]);
	});

	it("warns on the full one alone, whose sheet names the lighter", () => {
		expect(DEMO_PROJECTS.find((one) => one.dir === "aemoria-low")?.demanding).toBeUndefined();
		expect(full?.demanding).toContain("lighter Aemoria");
	});
});

describe("Cliffside Haven Sketches", () => {
	const sketch = sketchIn(
		readFileSync("examples/cliffside-haven-sketches/.roswaal/sketches/place.rbxl.sketches", "utf8"),
	);
	let doc: RbxDocument;
	beforeAll(() => {
		doc = readRbx(read("cliffside-haven-sketches/place.rbxl"));
	}, LONG);

	it("has every line of both from that evening, Claude's alone in orange, and the later ones hidden", () => {
		const layers = sketch.pages.flatMap((page) => page.layers);
		expect(layers.map(({ name, lines }) => [name, lines.length])).toEqual([
			["Claude", 467],
			["Lines", 1052],
			["Later that night", 151],
		]);
		// The evening is what one sees; what came after it is a press away.
		expect(layers.map((one) => one.hidden === true)).toEqual([false, false, true]);
		const colours = (name: string) =>
			new Set(layers.find((one) => one.name === name)?.lines.map((one) => one.colour));
		expect([...colours("Claude")]).toEqual(["#ff9d14"]);
		expect(colours("Lines").has("#ff9d14")).toBe(false);
	});

	it("keeps every line as it was drawn when the sketch is saved", () => {
		expect(linesIn(sketchIn(writeSketch(sketch)))).toEqual(linesIn(sketch));
	});

	it("has nine stand-ins of plain parts for scale, and nobody's avatar", () => {
		const figures = at(doc, "Earlier_Work > City_Before_Redesign > Scale_Character").children;
		expect(figures.map((one) => one.name)).toEqual(Array.from({ length: 9 }, () => "Stand-in"));
		for (const figure of figures) {
			expect(figure.children.map((one) => `${one.className} ${one.name}`)).toEqual(
				["Body", "Head", "Arm", "Arm", "Leg", "Leg"].map((name) => `Part ${name}`),
			);
			expect(modelBox(figure)?.size[1]).toBeCloseTo(4.7, 1);
		}
		const classes = new Set([...walk(doc.roots)].map((one) => one.className));
		for (const one of ["Humanoid", "HumanoidDescription", "Accessory", "MeshPart"])
			expect(classes.has(one), one).toBe(false);
	});

	// The film shows her so. A later form of her is an example of its own, and never comes in here.
	it("has Aemoria as she stood there on 28 December, part by part", () => {
		const parts = [...walk([at(doc, "Haven_City > Aemoria")])].filter((one) =>
			/Part$/.test(one.className),
		);
		const hash = createHash("sha256");
		for (const { className, name, props } of parts) {
			const { position, rotation } = props.get("CFrame")?.value as CFrameValue;
			const size = props.get("size")?.value as number[];
			const colour = props.get("Color3uint8")?.value as number[];
			const places = [...position, ...rotation, ...size].map(Math.fround).join(" ");
			const clear = Math.fround(props.get("Transparency")?.value as number);
			hash.update(
				`${className} ${name} ${places} ${colour.join(" ")} ${props.get("Material")?.value} ${clear}\n`,
			);
		}
		expect(parts).toHaveLength(50_471);
		expect(hash.digest("hex")).toBe(
			"bf46b65a6b74ddb8b2951425427e3a081b1a2b8f8e45eb0544f46746497acb62",
		);
	});

	it("keeps the houses that were set down in the city from the tile library", () => {
		const library = at(doc, "Earlier_Work > Tile_Library");
		expect([...walk([library])].filter((one) => /^House_/.test(one.name))).toHaveLength(9);
	});
});
