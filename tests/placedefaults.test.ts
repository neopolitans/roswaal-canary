/**
 * Properties a place does not store: a place Roswaal wrote keeps only what it
 * set, so its SpawnLocation stored no Transparency, Color, Material or
 * CanCollide, and Properties showed none of them (the author, 10 Dec 2026).
 * Each is shown with the default a fresh one has, and changing one adds the
 * property to every instance of the class, each with that default, before the
 * value is written.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { describeInstance, outlinePlace, propertyEdit } from "../src/core/rbx/browse.js";
import { readChunks } from "../src/core/rbx/chunks.js";
import { storedValue, unstoredValue, withProperty, writeProperty } from "../src/core/rbx/edit.js";
import { type RbxInstance, readRbx } from "../src/core/rbx/index.js";
import { convertPlace } from "../src/core/rbx/serialize.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();

const named = (doc: ReturnType<typeof readRbx>, name: string): RbxInstance =>
	doc.instances.find((i) => i.name === name)!;

/** Two SpawnLocations storing only a Duration, in a binary place or the same place as XML. */
function twoSpawns(format: "binary" | "xml"): Uint8Array {
	const spawn = (name: string, duration: number) => ({
		className: "SpawnLocation",
		name,
		props: { Duration: { type: 3, value: duration } },
	});
	const bytes = buildPlace([service("Workspace", [spawn("North", 1), spawn("South", 2)])], "lz4");
	return format === "binary" ? bytes : convertPlace(bytes, "rbxlx").bytes;
}

/** Changes `name`'s `stored` to `input` as the property route does, adding the property first. */
function change(bytes: Uint8Array, name: string, stored: string, input: unknown) {
	let doc = readRbx(bytes);
	let inst = named(doc, name);
	const edit = propertyEdit(inst, stored);
	if (!edit) throw new Error(`${stored} offers no edit`);
	const missing = unstoredValue(inst, stored);
	const value = storedValue(edit, inst.props.get(stored) ?? missing!, input);
	let given = bytes;
	if (missing) {
		given = withProperty(bytes, doc, inst.className, stored, missing);
		doc = readRbx(given);
		inst = named(doc, name);
	}
	const out = writeProperty(given, doc, inst, stored, value);
	return { out, doc: readRbx(out) };
}

describe("a property the place does not store", () => {
	for (const format of ["binary", "xml"] as const) {
		const bytes = format === "binary" ? blankPlaceBytes() : utf8.encode(blankPlaceXml());
		const doc = readRbx(bytes);
		const spawn = named(doc, "SpawnLocation");
		const info = describeInstance(spawn, outlinePlace(doc).order.indexOf(spawn), () => undefined);
		const by = (n: string) => info.properties.find((p) => p.name === n);

		it(`is shown on a baseplate's SpawnLocation with its default, ${format}`, () => {
			expect(spawn.props.has("Transparency")).toBe(false);
			expect(by("Transparency")).toMatchObject({
				value: "0",
				category: "Appearance",
				edit: { stored: "Transparency", kind: "number", value: 0 },
			});
			expect(by("Color")).toMatchObject({
				value: "163, 162, 165",
				edit: { stored: "Color3uint8", kind: "color" },
			});
			expect(by("Material")).toMatchObject({ value: "Plastic (256)", edit: { kind: "enum" } });
			expect(by("CanCollide")).toMatchObject({ value: "true", edit: { kind: "bool" } });
			// What it stores is shown as it was, once: `size` is Size.
			expect(by("Duration")?.value).toBe("0");
			expect(info.properties.filter((p) => p.name === "Size")).toHaveLength(1);
		});

		it(`leaves out a deprecated default, and a property with none known, ${format}`, () => {
			// FormFactor and Velocity have defaults; the engine has deprecated both.
			expect(by("FormFactor")).toBeUndefined();
			expect(by("Velocity")).toBeUndefined();
			// The engine lists it; no default is known for it, so it is not guessed.
			expect(by("AssemblyLinearVelocity")).toBeUndefined();
			expect(propertyEdit(spawn, "AssemblyLinearVelocity")).toBeUndefined();
			expect(unstoredValue(spawn, "AssemblyLinearVelocity")).toBeUndefined();
		});
	}
});

describe("changing a property the place does not store", () => {
	for (const format of ["binary", "xml"] as const) {
		it(`adds it to every instance of the class, each with its default, ${format}`, () => {
			const bytes = twoSpawns(format);
			const { out, doc } = change(bytes, "North", "Transparency", 0.5);
			expect(named(doc, "North").props.get("Transparency")!.value).toBe(0.5);
			expect(named(doc, "South").props.get("Transparency")!.value).toBe(0);
			// The rest as it was.
			expect(named(doc, "South").props.get("Duration")!.value).toBe(2);
			if (format === "binary") {
				// One chunk more, and every chunk the file had kept as its bytes.
				const was = readChunks(bytes).map((c) => c.whole.join());
				const now = new Set(readChunks(out).map((c) => c.whole.join()));
				expect(readChunks(out)).toHaveLength(was.length + 1);
				expect(was.every((c) => now.has(c))).toBe(true);
			} else {
				const text = new TextDecoder().decode(out);
				expect(text).toContain('<float name="Transparency">0.5</float>');
				expect(text).toContain('<float name="Transparency">0</float>');
			}
		});

		it(`writes a colour and an enum the same way, ${format}`, () => {
			const coloured = change(twoSpawns(format), "South", "Color3uint8", [255, 0, 16]);
			expect(named(coloured.doc, "South").props.get("Color3uint8")!.value).toEqual([255, 0, 16]);
			expect(named(coloured.doc, "North").props.get("Color3uint8")!.value).toEqual([163, 162, 165]);
			const neon = change(coloured.out, "North", "Material", 288);
			expect(named(neon.doc, "North").props.get("Material")!.value).toBe(288);
			expect(named(neon.doc, "South").props.get("Material")!.value).toBe(256);
			expect(named(neon.doc, "South").props.get("Color3uint8")!.value).toEqual([255, 0, 16]);
		});
	}
});

describe("the property route, on a place made from a baseplate", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	for (const file of ["place.rbxl", "place.rbxlx"]) {
		it(`changes Transparency the place lacked, and undoes it, ${file}`, async () => {
			root = await mkdtemp(path.join(os.tmpdir(), "roswaal-defaults-"));
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(
				path.join(root, file),
				file.endsWith("x") ? blankPlaceXml() : blankPlaceBytes(),
			);
			const session = new ApiSession({});
			await session.openAt(root);
			const tree = (await session.handle("GET", "/place")) as {
				stamp: string;
				outline: { nodes: [number, string, number, number][] };
			};
			const index = tree.outline.nodes.findIndex(([, n]) => n === "SpawnLocation");
			type Answer = {
				stamp: string;
				instance: { properties: { name: string; value: string }[] };
				undo?: { property: string; raw: unknown };
			};
			const value = (a: Answer) =>
				a.instance.properties.find((p) => p.name === "Transparency")!.value;
			const changed = (await session.handle("POST", "/place/property", {
				body: { stamp: tree.stamp, index, property: "Transparency", value: 0.25 },
			})) as Answer;
			expect(value(changed)).toBe("0.25");
			expect(changed.undo?.property).toBe("Transparency");
			const undone = (await session.handle("POST", "/place/property", {
				body: { stamp: changed.stamp, index, property: "Transparency", raw: changed.undo!.raw },
			})) as Answer;
			expect(value(undone)).toBe("0");
		});
	}
});
