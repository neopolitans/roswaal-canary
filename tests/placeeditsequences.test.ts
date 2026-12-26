/**
 * Changing a ColorSequence or a NumberSequence in a place, binary and XML:
 * the one value written, read back as it was meant, every other value in the
 * place as it was, and an undo that puts back the bits there were.
 */

import { describe, expect, it } from "vitest";

import { describeInstance, propertyEdit } from "../src/core/rbx/browse.js";
import { documentDifference } from "../src/core/rbx/compare.js";
import type { PropType, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { storedValue, withProperty, writeProperties, writeProperty } from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import { decodeRaw, encodeRaw } from "../src/core/rbx/rawValue.js";
import { sequenceProblem } from "../src/core/rbx/sequenceRules.js";
import { convertPlace } from "../src/core/rbx/serialize.js";

/** Numbers with more digits than an editor shows, and stops at one time. */
const SIZES = "0 1.2345678 0.1 0.33333334 2 0 0.33333334 5 0.25 1 0.1 0 ";
const COLOURS =
	"0 0.123456791 0.2 0.3 0 0.5 1 0.501960814 0 0 0.5 0 0 1 0 1 0.99999994 0 1.1754944e-38 0 ";

const emitter = (name: string, size: string, colour: string) =>
	`<Item class="ParticleEmitter" referent="${name}"><Properties><string name="Name">${name}</string>` +
	`<ColorSequence name="Color">${colour}</ColorSequence>` +
	`<NumberSequence name="Size">${size}</NumberSequence>` +
	`<NumberSequence name="Transparency">0 0 0 1 1 0 </NumberSequence></Properties></Item>`;

const XML = new TextEncoder().encode(
	`<roblox version="4"><Item class="Workspace" referent="W"><Properties><string name="Name">Workspace</string></Properties>${emitter(
		"First",
		SIZES,
		COLOURS,
	)}${emitter("Middle", "0 1 0 1 1 0 ", "0 1 1 1 0 1 1 1 1 0 ")}${emitter(
		"Last",
		"0 10 0 0.2 8 1 1 0 0 ",
		"0 0 0 0 0 1 1 1 1 0 ",
	)}</Item></roblox>`,
);
const FORMATS: [string, Uint8Array][] = [
	["XML", XML],
	["binary", convertPlace(XML, "rbxl" as never).bytes],
];

const named = (doc: RbxDocument, name: string): RbxInstance =>
	doc.instances.find((i) => i.name === name) as RbxInstance;
const f32 = (keys: readonly (readonly number[])[]) => keys.map((k) => k.map(Math.fround));

/** The place with one value changed as Properties sends it, checked: that value, and nothing else. */
function change(bytes: Uint8Array, name: string, stored: string, input: unknown) {
	const doc = readRbx(bytes);
	const inst = named(doc, name);
	const edit = propertyEdit(inst, stored);
	const prop = inst.props.get(stored);
	if (!edit || !prop) throw new Error(`${stored} offers no edit`);
	const raw = JSON.parse(JSON.stringify(encodeRaw(prop.value, () => null)));
	const out = writeProperty(bytes, doc, inst, stored, storedValue(edit, prop, input));
	const now = readRbx(out);
	const got = named(now, name).props.get(stored)?.value as number[][];
	expect(f32(got)).toEqual(f32(input as number[][]));
	// The rest: the same reading but for the value asked for.
	const before = readRbx(bytes);
	(named(before, name).props.get(stored) as { value: unknown }).value = got;
	expect(documentDifference(before, now)).toBeUndefined();
	return { out, raw };
}

/** What an undo does: the raw value put back. */
function putBack(bytes: Uint8Array, name: string, stored: string, raw: unknown): Uint8Array {
	const doc = readRbx(bytes);
	return writeProperty(
		bytes,
		doc,
		named(doc, name),
		stored,
		decodeRaw(raw, () => null),
	);
}

const twenty = (row: (i: number) => number[]) =>
	Array.from({ length: 20 }, (_, i) => [i / 19, ...row(i)]);

describe.each(FORMATS)("a sequence changed in a place kept as %s", (_format, bytes) => {
	const VALUES: [string, string, number[][]][] = [
		["two keypoints", "Size", twenty(() => [3, 0]).filter((_, i) => i === 0 || i === 19)],
		["twenty", "Size", twenty((i) => [i / 7, i % 3])],
		["twenty colours", "Color", twenty((i) => [i / 19, 1 / 3, 0, 0])],
		[
			"several at one time, at the ends too",
			"Size",
			[
				[0, 1, 0],
				[0, 2, 0],
				[0.5, 3, 0],
				[0.5, 4, 0],
				[0.5, 5, 0],
				[1, 6, 0],
				[1, 7, 0],
			],
		],
		[
			"the largest and smallest a float holds",
			"Size",
			[
				[0, 3.4028234663852886e38, 0],
				[1e-45, -3.4028234663852886e38, 1e-45],
				[1, 0, 3.4028234663852886e38],
			],
		],
	];
	it.each(VALUES)("holds %s, first, middle and last of its class", (_what, stored, keys) => {
		let now = bytes;
		for (const name of ["First", "Middle", "Last"]) now = change(now, name, stored, keys).out;
	});

	it("is put back to the last bit by an undo, and changed again by a redo", () => {
		for (const stored of ["Size", "Color"])
			for (const name of ["First", "Middle", "Last"]) {
				const width = stored === "Size" ? 2 : 4;
				const keys = twenty((i) => Array.from({ length: width }, (_, k) => (k === 3 ? 0 : i / 19)));
				const { out, raw } = change(bytes, name, stored, keys);
				const undone = putBack(out, name, stored, raw);
				const [was, now] = [readRbx(bytes), readRbx(undone)];
				const value = (doc: RbxDocument) => named(doc, name).props.get(stored)?.value as number[][];
				expect(f32(value(now))).toEqual(f32(value(was)));
				change(undone, name, stored, keys);
			}
	});

	it("keeps every digit of the keypoints a change left alone", () => {
		const doc = readRbx(bytes);
		const edit = propertyEdit(named(doc, "First"), "Size");
		const keys = (edit?.value as number[][]).map((k) => [...k]);
		keys[1][1] = 2.5;
		const { out } = change(bytes, "First", "Size", JSON.parse(JSON.stringify(keys)));
		const got = named(readRbx(out), "First").props.get("Size")?.value as number[][];
		expect(got.map((k) => k.map(Math.fround))[0]).toEqual([0, 1.2345678, 0.1].map(Math.fround));
		expect(Math.fround(got[2][0])).toBe(Math.fround(0.33333334));
	});

	it("writes several instances' at once", () => {
		const doc = readRbx(bytes);
		const values = [
			twenty(() => [1, 0]),
			twenty(() => [2, 0])
				.slice(0, 1)
				.concat([[1, 5, 1]]),
		];
		const out = writeProperties(bytes, doc, [
			{ inst: named(doc, "Last"), stored: "Size", value: values[0] },
			{ inst: named(doc, "First"), stored: "Size", value: values[1] },
		]);
		const now = readRbx(out);
		expect(f32(named(now, "Last").props.get("Size")?.value as number[][])).toEqual(f32(values[0]));
		expect(f32(named(now, "First").props.get("Size")?.value as number[][])).toEqual(f32(values[1]));
		expect(named(now, "Middle").props.get("Size")?.value).toEqual(
			named(doc, "Middle").props.get("Size")?.value,
		);
	});

	it("is given to a place that kept none, each other of the class its default", () => {
		const doc = readRbx(bytes);
		const inst = named(doc, "Middle");
		const shown = describeInstance(inst, 2, () => undefined);
		const squash = shown.properties.find((p) => p.name === "Squash")?.edit;
		expect(squash?.kind).toBe("curve");
		const given = withProperty(bytes, doc, "ParticleEmitter", "Squash", {
			type: "NumberSequence" as PropType,
			value: squash?.value,
		});
		change(given, "Middle", "Squash", [
			[0, -3, 0],
			[1, 3, 0.5],
		]);
	});

	it("refuses rows of another width, whoever sends them", () => {
		const doc = readRbx(bytes);
		for (const value of [
			[
				[0, 1],
				[1, 1],
			],
			[[0, 1, 0, 0]],
			"0 1 0",
			[[0, "1", 0]],
		])
			expect(() => writeProperty(bytes, doc, named(doc, "First"), "Size", value)).toThrow(
				"a list of keypoints",
			);
	});
});

describe("what a sequence may be", () => {
	const doc = readRbx(XML);
	const inst = named(doc, "First");
	const send = (stored: string, input: unknown) => {
		const edit = propertyEdit(inst, stored);
		return () => storedValue(edit as NonNullable<typeof edit>, inst.props.get(stored)!, input);
	};
	it.each([
		["one keypoint", [[0, 1, 0]], "has 2 to 20 keypoints"],
		["twenty-one", Array.from({ length: 21 }, (_, i) => [i / 20, 1, 0]), "has 2 to 20 keypoints"],
		[
			"a first after 0",
			[
				[0.1, 1, 0],
				[1, 1, 0],
			],
			"starts at time 0 and ends at 1",
		],
		[
			"a last before 1",
			[
				[0, 1, 0],
				[0.9, 1, 0],
			],
			"starts at time 0 and ends at 1",
		],
		[
			"times going back",
			[
				[0, 1, 0],
				[0.6, 1, 0],
				[0.5, 1, 0],
				[1, 1, 0],
			],
			"in order of time",
		],
		[
			"an envelope below 0",
			[
				[0, 1, -0.1],
				[1, 1, 0],
			],
			"no envelope below 0",
		],
		[
			"a number past a float",
			[
				[0, 1e39, 0],
				[1, 1, 0],
			],
			"too large",
		],
		[
			"a gap in it",
			[
				[0, null, 0],
				[1, 1, 0],
			],
			"a list of keypoints",
		],
	])("is not %s", (_what, keys, why) => {
		expect(send("Size", keys)).toThrow(why);
	});

	it("is not a colour past 0 to 1, unless the place has it already", () => {
		const bright = [
			[0, 2, 0, 0, 0],
			[1, 1, 1, 1, 0],
		];
		expect(send("Color", bright)).toThrow("from 0 to 1");
		inst.props.set("Color", { type: "ColorSequence", value: bright });
		expect(send("Color", [bright[0], [0.5, 0, 0, 0, 0], bright[1]])).not.toThrow();
	});

	it("is shown and not changed where the file holds one the engine would not make", () => {
		for (const value of [
			[],
			[[0, 1, 0]],
			[
				[0, Number.NaN, 0],
				[1, 1, 0],
			],
			[
				[0, 1, 0],
				[0.5, 1, 0],
			],
		]) {
			expect(sequenceProblem("NumberSequence", value)).toBeDefined();
			inst.props.set("Size", { type: "NumberSequence", value });
			expect(propertyEdit(inst, "Size")).toBeUndefined();
			expect(
				describeInstance(inst, 1, () => undefined).properties.find((p) => p.name === "Size")?.value,
			).toContain("keypoint");
		}
	});
});
