/**
 * Recipes as they are in places, of every brush and kind there was with each
 * way of writing them, and the pieces each made: `tests/recipes/*.json`. Every
 * build must read them all, and make the same pieces to a hundredth of a stud.
 *
 * A file there is never changed once it was released, only added beside. To
 * keep what this build makes in a new one:
 *
 *   KEEP_RECIPES=1.2.0 npx vitest run tests/recipeskept.test.ts
 *
 * which has those that no file there has yet, and then its sum goes in `KEPT`
 * below, by hand.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { OWN_WATER } from "../src/core/flow/brushes/waves.js";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { brushSample } from "../src/core/flow/brushPicture.js";
import { type FlowShape, SHAPE_TYPES } from "../src/core/flow/recipe.js";
import { markOf } from "../src/core/flow/recipePack.js";
import { recipeOf } from "../src/core/rbx/flowMark.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import {
	posed,
	someBreaker,
	someFall,
	someFoam,
	someLoop,
	somePath,
	someRings,
	someSea,
	someSwell,
	someWake,
	someWave,
	tidy,
	varied,
} from "./flowshapes.js";
import { type Kept, kept, other, rowsOf, shapeIn, unpackedRows, WORDS } from "./recipeskeeping.js";

const FOLDER = new URL("./recipes/", import.meta.url);
const fileOf = (name: string) => new URL(name, FOLDER);

// Two hundred of them made again: a while on a machine that has other things to do.
vi.setConfig({ testTimeout: 60_000 });

/** Every file there is, and its sum: one that is changed is seen. */
const KEPT: Readonly<Record<string, string>> = {
	"r0-for-studio.json": "7eacc4ffc2ff063d",
	"r1-1.1.0-drawn-hanging.json": "b502b2cff3b077f1",
	"r1-1.1.0-waves.json": "89eff7fd545124de",
	"r1-1.1.0.json": "9477ad653284c483",
	"r1-for-studio.json": "89794b096acde180",
	"r2-1.1.0.json": "cc137aed11b64dfb",
};

/** One of every brush, and a few of every kind with all sorts of settings. */
const samples = (): [string, FlowShape][] => [
	...[...OWN_BRUSHES, OWN_WATER].flatMap(({ name, brushes }) =>
		brushes.map((brush): [string, FlowShape] => {
			const { shape } = brushSample(brush);
			if (!shape) throw new Error(`Nothing is drawn with ${brush.name}`);
			return [`${name}: ${brush.name}`, { ...shape, brush: brush.name }];
		}),
	),
	...[1, 2, 3].flatMap((i): [string, FlowShape][] => [
		[`Path ${i}`, posed(varied(somePath(i), i), i)],
		[`Loop ${i}`, someLoop(i)],
		[`Rings ${i}`, posed(varied(someRings(i), i), i)],
		[`Wave ${i}`, someWave(i)],
		[`Wave with detail ${i}`, someBreaker(i + 3, { detail: i / 4 })],
		[`Falls ${i}`, someFall(i)],
		[`Water ${i}`, someSwell(i)],
		[`Foam ${i}`, someFoam(i * 3 + 13)],
		[`Sea ${i}`, someSea(i * 3 + 13)],
	]),
	["Wake", someWake()],
	[
		"Blocks",
		{
			type: "blocks",
			o: [100.5, -3, 7],
			blocks: [
				{ p: [0, 3, 0], s: [1, 2, 3], c: "#336699", a: 20 },
				{ p: [0, 5, 0], s: [2, 1, 1], c: "#ffffff" },
			],
		},
	],
];

const release = process.env.KEEP_RECIPES;
it.runIf(release)("keeps what this build makes in a file of its own", () => {
	const had = new Set(
		readdirSync(FOLDER).flatMap((name) =>
			(JSON.parse(readFileSync(fileOf(name), "utf8")) as Kept[]).map(({ text }) => text),
		),
	);
	const recipes = samples()
		.map(([name, f]) => kept(name, new TextDecoder().decode(recipeOf(flowModel(tidy(f), "One")))))
		.filter(({ text }) => !had.has(text));
	expect(recipes.length, "Nothing is new").toBeGreaterThan(0);
	const file = fileOf(`r${markOf(recipes[0].text)}-${release}.json`);
	expect(existsSync(file), `${file.pathname} is there, and is not written over`).toBe(false);
	writeFileSync(file, `[\n${recipes.map((one) => JSON.stringify(one)).join(",\n")}\n]\n`);
});

describe("recipes from before", () => {
	const files = readdirSync(FOLDER).filter((name) => name.endsWith(".json"));
	const textOf = (name: string) => readFileSync(fileOf(name), "utf8").replaceAll("\r\n", "\n");

	it.skipIf(release)("are all there, and none was changed", () => {
		const sums = files.map((name) => [
			name,
			createHash("sha256").update(textOf(name)).digest("hex").slice(0, 16),
		]);
		expect(Object.fromEntries(sums)).toEqual(KEPT);
	});

	it.each(files)("%s is read, and makes the pieces it made", (name) => {
		const recipes: Kept[] = JSON.parse(textOf(name));
		expect(recipes.length).toBeGreaterThan(0);
		for (const { name: one, text, count, pieces } of recipes) {
			const rows = unpackedRows(pieces);
			expect(rows.length / WORDS, one).toBe(count);
			expect(other(rowsOf(shapeIn(text)), rows), one).toBe("");
		}
	});

	it("are of every kind, in every way they were written", () => {
		const seen = new Set(
			files.flatMap((name) =>
				(JSON.parse(textOf(name)) as Kept[]).map(({ text }) => {
					const { type } = shapeIn(text);
					return `r${markOf(text) ?? 0} ${type}`;
				}),
			),
		);
		for (const type of SHAPE_TYPES) {
			expect(seen).toContain(`r2 ${type}`);
			// These came after r1, which has no words for them.
			if (type !== "foam" && type !== "sea") expect(seen).toContain(`r1 ${type}`);
		}
	});

	it("make a Model again that is as it was made", () => {
		for (const file of files)
			for (const { name, text } of JSON.parse(textOf(file)) as Kept[]) {
				const made = readFlow(flowModel(shapeIn(text), "One"));
				expect(made, name).toMatchObject({ same: true, remakes: true });
			}
	});
});
