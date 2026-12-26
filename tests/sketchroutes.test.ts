/** Sketches kept with the project (`server/sketches.ts`): in a file of their own, never in the place's, which goes where the place goes. */

import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import { keptLine, newLayer, pageId, type Sketch } from "../src/core/sketches/sketch.js";
import { sketchMark, writeSketch } from "../src/core/sketches/sketchFile.js";
import { collectProject } from "../src/server/collect.js";
import { sketchesOf } from "../src/server/sketches.js";
import { type Opened, opened } from "./shapeplaces.js";

const SKETCH: Sketch = {
	pages: [
		{
			id: pageId(),
			name: "Lines",
			hidden: false,
			paper: null,
			layers: [
				newLayer([
					keptLine({
						kind: "pencil",
						colour: "#b8493d",
						wide: 0.1,
						strong: 1,
						points: new Float64Array([0, 1, 2, 0.5, 0, 3, 1, 2, 0.5, 0]),
					}),
				]),
			],
		},
	],
};
const TEXT = writeSketch(SKETCH);

let place: Opened | undefined;
afterEach(async () => {
	await place?.done();
	place = undefined;
});
const there = (on: Opened, file: string) =>
	access(path.join(on.root, file)).then(
		() => true,
		() => false,
	);
const get = async (on: Opened, file: string) =>
	((await on.session.handle("GET", "/place/sketches", { query: { file } })) as { text: unknown })
		.text;
const put = (on: Opened, file: string, text: string | null, was: string) =>
	on.session.handle("PUT", "/place/sketches", {
		body: { file, text, was } as never,
	}) as Promise<{ mark: string }>;

describe("a place's sketches", () => {
	it("are beside it in the project, and its own bytes are the same with and without", async () => {
		place = await opened(blankPlaceBytes());
		const before = await readFile(place.file);
		expect(await get(place, "place.rbxl")).toBeNull();
		const { mark } = await put(place, "place.rbxl", TEXT, "");
		expect(mark).toBe(sketchMark(TEXT));
		expect(await get(place, "place.rbxl")).toBe(TEXT);
		expect(await readFile(place.file)).toEqual(before);
		expect(Buffer.from(await place.saved())).toEqual(before);
		// Nor in what Rojo builds the game from: they go with the project's own files alone.
		const project = await place.session.handle("GET", "/project");
		expect(JSON.stringify(project)).not.toContain(".sketches");
		// With none left there is no file.
		await put(place, "place.rbxl", null, mark);
		expect(await there(place, ".roswaal/sketches/place.rbxl.sketches")).toBe(false);
	});

	it("are not written over what another window wrote, nor by what is no sketch", async () => {
		place = await opened(blankPlaceBytes());
		await put(place, "place.rbxl", TEXT, "");
		await expect(put(place, "place.rbxl", null, "")).rejects.toThrow(/another window/);
		await expect(put(place, "place.rbxl", "{}", sketchMark(TEXT))).rejects.toThrow(
			/cannot be kept/,
		);
		await expect(put(place, "../else.rbxl", TEXT, "")).rejects.toThrow();
		await expect(put(place, "roswaal.json", TEXT, "")).rejects.toThrow(/place or model/);
		expect(await get(place, "place.rbxl")).toBe(TEXT);
	});

	it("go with it as it is copied and put aside for another", async () => {
		place = await opened(blankPlaceBytes());
		await put(place, "place.rbxl", TEXT, "");
		const { file: copy } = await place.post<{ file: string }>("/place/copy", {});
		expect(await get(place, copy)).toBe(TEXT);
		const other = TEXT.replace("#b8493d", "#5d8f4e");
		await put(place, copy, other, sketchMark(TEXT));
		const { file } = await place.post<{ file: string }>("/place/use", { path: copy });
		expect(await get(place, file)).toBe(other);
		expect(await get(place, ".roswaal/places/place.rbxl")).toBe(TEXT);
		expect((await readdir(path.join(place.root, ".roswaal/sketches"))).sort()).toEqual([
			`${file}.sketches`,
		]);
	});

	it("are in an export of the project", async () => {
		place = await opened(blankPlaceBytes());
		await put(place, "place.rbxl", TEXT, "");
		const files = await collectProject({ root: place.root } as never);
		expect(files[".roswaal/sketches/place.rbxl.sketches"]).toBe(TEXT);
	});

	it("are named by where the place is", () => {
		expect(sketchesOf("maps\\Harbour.rbxlx")).toBe(".roswaal/sketches/maps/Harbour.rbxlx.sketches");
		expect(sketchesOf(".roswaal/places/A.rbxl")).toBe(".roswaal/places/A.rbxl.sketches");
		expect(sketchesOf("src/a.luau")).toBeNull();
	});
});
