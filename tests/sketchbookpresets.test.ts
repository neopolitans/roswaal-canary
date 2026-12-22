/**
 * SketchbookEffect's presets (sketchbookPresets.ts): each names only
 * settings the class has, with values of their kinds and within their
 * ranges; applying one writes every setting but Enabled in a single change,
 * whatever the object held, and one undo puts back what it held. In a binary
 * and an XML place, read back from the file written.
 *
 * How each looks is drawn by tests/sketchbookmockup.test.ts, with
 * SKETCHBOOK_VARIANTS=preset.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { PlaceInstanceInfo, PlaceOutline } from "../src/core/rbx/browse.js";
import { readRbx } from "../src/core/rbx/index.js";
import { roswaalSection, settingWrite } from "../src/core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASSES,
	type RoswaalSetting,
	roswaalObject,
	roswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import { convertPlace } from "../src/core/rbx/serialize.js";
import {
	PRESET_KEEPS,
	presetsFor,
	presetValues,
	presetWrites,
	SKETCHBOOK_PRESETS,
} from "../src/core/rbx/sketchbookPresets.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const CLASS = "SketchbookEffect";
const SETTINGS = new Map<string, RoswaalSetting>(
	ROSWAAL_CLASSES[CLASS].settings.map((setting) => [setting.name, setting]),
);
const DEFAULTS = Object.fromEntries([...SETTINGS].map(([name, s]) => [name, s.default]));

describe("SketchbookEffect's presets", () => {
	it("are offered for a SketchbookEffect alone, each under a name of its own", () => {
		expect(presetsFor(CLASS)).toBe(SKETCHBOOK_PRESETS);
		for (const other of Object.keys(ROSWAAL_CLASSES).filter((name) => name !== CLASS))
			expect(presetsFor(other)).toEqual([]);
		expect(presetsFor("Folder")).toEqual([]);
		const names = SKETCHBOOK_PRESETS.map((preset) => preset.name);
		expect(new Set(names).size).toBe(names.length);
		expect(names).toEqual([
			"Watercolour",
			"Ink and wash",
			"Manga",
			"Pencil sketch",
			"Sepia",
			"Cyanotype",
			"Red chalk",
			"Moonlit",
			"Oil painting",
			"Thick oil",
			"Painterly",
		]);
		for (const preset of SKETCHBOOK_PRESETS) expect(preset.description).toMatch(/\.$/);
	});

	it.each(SKETCHBOOK_PRESETS.map((preset) => [preset.name, preset] as const))(
		"%s names only settings the class has, each a value of its kind within its range",
		(_, preset) => {
			expect(Object.keys(preset.values).length).toBeGreaterThan(0);
			for (const [name, value] of Object.entries(preset.values)) {
				const setting = SETTINGS.get(name);
				expect(setting, name).toBeDefined();
				// A look, not a switch.
				expect(PRESET_KEEPS).not.toContain(name);
				// Read as the place would read it, it is the value written: of the
				// setting's kind, one of an enum's items, and within a number's range.
				expect(roswaalValue(setting!, value), name).toEqual(value);
				if (setting!.kind === "enum") expect(setting!.items, name).toContain(value);
				if (setting!.kind === "color")
					for (const part of value as number[]) expect(Number.isInteger(part), name).toBe(true);
			}
		},
	);

	it("are each a look of their own", () => {
		const looks = SKETCHBOOK_PRESETS.map((preset) => JSON.stringify(presetValues(CLASS, preset)));
		expect(new Set(looks).size).toBe(looks.length);
		expect(looks).not.toContain(JSON.stringify(DEFAULTS));
	});

	it("leave every setting they do not name at its default, and write all but Enabled", () => {
		for (const preset of SKETCHBOOK_PRESETS) {
			const values = presetValues(CLASS, preset);
			expect(Object.keys(values)).toEqual([...SETTINGS.keys()]);
			for (const [name, setting] of SETTINGS)
				expect(values[name], name).toEqual(preset.values[name] ?? setting.default);
			const writes = presetWrites(CLASS, preset);
			expect(writes.map((write) => write.name)).toEqual(
				[...SETTINGS.keys()].filter((name) => name !== "Enabled"),
			);
			for (const write of writes)
				expect(write).toEqual(settingWrite(SETTINGS.get(write.name)!, values[write.name]));
		}
		expect(presetWrites("Folder", SKETCHBOOK_PRESETS[0])).toEqual([]);
	});
});

interface Answer {
	stamp: string;
	outline: PlaceOutline;
	index?: number;
}
type Wrote = { stamp: string; instance: PlaceInstanceInfo; undo: object };

describe.each(["rbxl", "rbxlx"] as const)(
	"a preset applied through the routes, on a .%s",
	(format) => {
		let root = "";
		afterEach(async () => {
			if (root) await rm(root, { recursive: true, force: true });
		});

		async function open() {
			root = await mkdtemp(path.join(os.tmpdir(), "roswaal-presets-"));
			const bytes = buildPlace([service("Lighting"), service("Workspace")]);
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(
				path.join(root, `place.${format}`),
				format === "rbxl" ? bytes : convertPlace(bytes, "rbxlx").bytes,
			);
			const session = new ApiSession({});
			await session.openAt(root);
			const place = (await session.handle("GET", "/place")) as Answer;
			const lighting = place.outline.nodes.findIndex(([, n]) => n === "Lighting");
			const added = (await session.handle("POST", "/place/instance", {
				body: { stamp: place.stamp, kind: "add", index: lighting, roswaal: CLASS },
			})) as Answer;
			const post = (stamp: string, route: string, body: object) =>
				session.handle("POST", route, {
					body: { stamp, index: added.index, ...body },
				}) as Promise<Wrote>;
			const held = (info: PlaceInstanceInfo) =>
				Object.fromEntries(
					roswaalSection(info)!.fields.map(({ setting, value }) => [setting.name, value]),
				);
			const onDisk = async () => {
				await session.handle("POST", "/place/save", { body: {} });
				const doc = readRbx(await readFile(path.join(root, `place.${format}`)));
				return roswaalObject(doc.instances.find((i) => i.name === CLASS)!)!.values;
			};
			return { added, post, held, onDisk };
		}

		it("writes every setting in one change, over what was held, and one undo puts that back", async () => {
			const { added, post, held, onDisk } = await open();
			// Changed by hand first: switched off, and three settings no preset below keeps.
			let stamp = added.stamp;
			let before: PlaceInstanceInfo | undefined;
			for (const [name, value] of [
				["Enabled", false],
				["Boil", 0.7],
				["Palette", "Cyanotype"],
				["LineColor", [200, 10, 10]],
			] as const) {
				const wrote = await post(
					stamp,
					"/place/attribute",
					settingWrite(SETTINGS.get(name)!, value),
				);
				stamp = wrote.stamp;
				before = wrote.instance;
			}
			const was = held(before!);
			expect(was).toEqual({
				...DEFAULTS,
				Enabled: false,
				Boil: 0.7,
				Palette: "Cyanotype",
				LineColor: [200, 10, 10],
			});

			const preset = SKETCHBOOK_PRESETS.find((p) => p.name === "Watercolour")!;
			const applied = await post(stamp, "/place/attribute", { sets: presetWrites(CLASS, preset) });
			// The preset's values, the default for the rest, and Enabled as it was.
			const expected: Record<string, unknown> = { ...presetValues(CLASS, preset), Enabled: false };
			expect(held(applied.instance)).toEqual(expected);
			expect(expected.Boil).toBe(0);
			expect(expected.Palette).toBe("Natural");
			expect(roswaalSection(applied.instance)!.fields.every((field) => field.stored)).toBe(true);
			expect(await onDisk()).toEqual(expected);

			// One step: its undo is the one property as it was held.
			expect(applied.undo).toMatchObject({ property: "AttributesSerialize" });
			const saved = (await post(applied.stamp, "/place/attribute", {
				sets: presetWrites(CLASS, SKETCHBOOK_PRESETS.find((p) => p.name === "Manga")!),
			})) as Wrote;
			// A second preset over the first leaves nothing of the first.
			expect(held(saved.instance)).toEqual({
				...presetValues(CLASS, SKETCHBOOK_PRESETS.find((p) => p.name === "Manga")!),
				Enabled: false,
			});
			const back = await post(saved.stamp, "/place/property", saved.undo);
			expect(held(back.instance)).toEqual(expected);
			const first = await post(back.stamp, "/place/property", applied.undo);
			expect(held(first.instance)).toEqual(was);
			expect(await onDisk()).toEqual(was);
		});

		it("applies each preset as the values it names", async () => {
			const { added, post, held } = await open();
			let stamp = added.stamp;
			for (const preset of SKETCHBOOK_PRESETS) {
				const applied = await post(stamp, "/place/attribute", {
					sets: presetWrites(CLASS, preset),
				});
				stamp = applied.stamp;
				expect(held(applied.instance), preset.name).toEqual(presetValues(CLASS, preset));
			}
		});

		it("refuses the whole of a change with one attribute it cannot set, the place as it was", async () => {
			const { added, post, held } = await open();
			const good = settingWrite(SETTINGS.get("Wash")!, 0.1);
			for (const bad of [
				{ name: "Wash", set: "nothing", value: 1 },
				{ name: "", set: "number", value: 1 },
				{ name: "RBX_Own", set: "number", value: 1 },
			])
				await expect(
					post(added.stamp, "/place/attribute", { sets: [good, bad] }),
				).rejects.toMatchObject({ status: 422 });
			await expect(post(added.stamp, "/place/attribute", { sets: [] })).rejects.toMatchObject({
				status: 422,
			});
			// The stamp still stands, and Wash is as it was made.
			const wrote = await post(added.stamp, "/place/attribute", { sets: [good] });
			expect(held(wrote.instance)).toEqual({ ...DEFAULTS, Wash: 0.1 });
		});
	},
);
