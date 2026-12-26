/** A copy of a place to publish (`core/rbx/publishCopy.ts`): only what the editor alone reads is gone from it. */

import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { attributeEntries } from "../src/core/rbx/attributes.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { pathOf } from "../src/core/rbx/dom.js";
import { writeProperty } from "../src/core/rbx/edit.js";
import { isFlowModel } from "../src/core/rbx/flowMark.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	isPublishCopy,
	publishName,
	START_ORBIT,
	trimmable,
	trimPlace,
	trimWords,
} from "../src/core/rbx/publishCopy.js";
import { findPlaceFile } from "../src/server/place.js";
import { somePath, someRings, tidy } from "./flowshapes.js";
import { type Answer, making, type Opened, opened, rowOf, whole } from "./shapeplaces.js";

const FORMATS = ["binary", "xml"] as const;
let place: Opened | undefined;
afterEach(async () => {
	await place?.done();
	place = undefined;
});

/** A place with two shapes, one with an attribute and a tag of a person's own, and a Roswaal object. */
async function made(format: (typeof FORMATS)[number]) {
	place = await opened(
		format === "binary" ? blankPlaceBytes() : new TextEncoder().encode(blankPlaceXml()),
	);
	const on = place;
	let now = await on.tree();
	const step = async (route: string, body: object) => {
		now = await on.post<Answer>(route, { stamp: now.stamp, ...body });
		return now;
	};
	const workspace = rowOf(now.outline, "Workspace");
	await step("/place/instance", making(workspace, [tidy(somePath(4)), tidy(someRings(6))]));
	const [row] = now.shapes as number[];
	await step("/place/attribute", { index: row, name: "Price", add: "number" });
	await step("/place/tag", { index: row, tag: "ForSale" });
	await step("/place/instance", {
		kind: "add",
		index: rowOf((await on.tree()).outline, "Lighting"),
		roswaal: "MistEffect",
	});
	return { on, bytes: await on.saved() };
}
const attributesOf = (bytes: Uint8Array) =>
	new Map(
		readRbx(bytes).instances.flatMap((inst) => {
			const blob = inst.props.get("AttributesSerialize")?.value;
			const names = blob instanceof Uint8Array ? attributeEntries(blob)?.map((e) => e.name) : [];
			return names?.length ? [[pathOf(inst).join("/"), names] as const] : [];
		}),
	);

describe.each(FORMATS)("a copy to publish of a %s place", (format) => {
	it("has nothing else changed in it, and the place it is of has nothing", async () => {
		const { on, bytes } = await made(format);
		const { bytes: copy, what } = trimPlace(bytes);
		expect(what).toEqual(trimmable(bytes));
		expect(what.shapes).toBe(2);
		// Each thing is as it was, but for the recipes.
		const bare = (all: ReturnType<typeof whole>) =>
			all.map(({ props: { AttributesSerialize: _, ...props }, ...one }) => ({ ...one, props }));
		expect(bare(whole(copy))).toEqual(bare(whole(bytes)));
		expect(readRbx(copy).instances.some(isFlowModel)).toBe(false);
		const [was, now] = [attributesOf(bytes), attributesOf(copy)];
		const own = [...was].flatMap(([at, names]) => {
			const left = names.filter((name) => name !== "RoswaalFlow");
			return left.length > 0 ? [[at, left] as const] : [];
		});
		expect(now).toEqual(new Map(own));
		expect([...now.values()].flat()).toContain("Price");
		expect([...now.values()].flat()).toContain("RoswaalClass");
		// What it says is less is what is less.
		const size = (all: Uint8Array) =>
			readRbx(all).instances.reduce((n, inst) => {
				const blob = inst.props.get("AttributesSerialize")?.value;
				return n + (blob instanceof Uint8Array ? blob.length : 0);
			}, 0);
		expect(size(bytes) - size(copy)).toBe(what.bytes);
		expect(await on.saved()).toEqual(bytes);
		// Trimmed again there is nothing to do.
		expect(trimPlace(copy)).toEqual({ bytes: copy, what: { shapes: 0, bytes: 0 } });
	});

	it("is written beside it, where that is asked for, and is never the project's place", async () => {
		const { on } = await made(format);
		const own = path.basename(on.file);
		const before = await readFile(on.file);
		const { file } = await on.post<{ file: string }>("/place/publish", {});
		expect(file).toBe(own.replace("place.", "place.publish."));
		expect(await readFile(on.file)).toEqual(before);
		expect(trimmable(new Uint8Array(await readFile(path.join(on.root, file)))).bytes).toBe(0);
		expect(await findPlaceFile(on.root, {} as never)).toBe(own);
		// Made again it takes the place of the last one.
		await on.post("/place/publish", {});
		await rm(on.file);
		expect(await findPlaceFile(on.root, {} as never)).toBeNull();
	});

	it("goes with an export that asks for it, and is not made for one that does not", async () => {
		const { on } = await made(format);
		type Out = { place: { trims: object; publish?: string }; binaries: Record<string, Uint8Array> };
		const out = (query: object) =>
			on.session.handle("GET", "/export", { query } as never) as Promise<Out>;
		const plain = await out({});
		expect(plain.place.trims).toMatchObject({ shapes: 2 });
		expect(Object.keys(plain.binaries)).toEqual([path.basename(on.file)]);
		const other = format === "binary" ? "rbxlx" : "rbxl";
		const both = await out({ trim: "1", format: other });
		expect(both.place.publish).toBe(`place.publish.${other}`);
		expect(Object.keys(both.binaries).sort()).toEqual(
			[`place.publish.${other}`, `place.${other}`].sort(),
		);
		expect(trimmable(both.binaries[`place.${other}`]).shapes).toBe(2);
	});
});

describe("a copy to publish", () => {
	it("leaves out where an example opens, which a game's camera has no use for", () => {
		const bytes = blankPlaceBytes();
		const doc = readRbx(bytes);
		const camera = doc.instances.find((inst) => inst.className === "Camera");
		if (!camera) return;
		const name = new TextEncoder().encode(START_ORBIT);
		const blob = new Uint8Array(4 + 4 + name.length + 1 + 8);
		new DataView(blob.buffer).setUint32(0, 1, true);
		new DataView(blob.buffer).setUint32(4, name.length, true);
		blob.set(name, 8);
		blob[8 + name.length] = 0x06;
		const with_ = writeProperty(bytes, doc, camera, "AttributesSerialize", blob);
		expect(trimmable(with_)).toEqual({ shapes: 0, bytes: blob.length });
	});
	it("is named after the place, and never as it is", () => {
		expect(publishName("place.rbxl")).toBe("place.publish.rbxl");
		expect(publishName("maps/Old Town.rbxlx")).toBe("maps/Old Town.publish.rbxlx");
		expect(publishName("a.publish.rbxl")).toBe("a.publish.rbxl");
		expect(publishName("place")).toBe("place.publish.rbxl");
		expect(isPublishCopy("maps/a.publish.rbxl")).toBe(true);
		expect(isPublishCopy("publish.rbxl")).toBe(false);
	});
	it("says in a line what goes", () => {
		expect(trimWords({ shapes: 12, bytes: 38_400 })).toBe(
			"12 shapes become plain parts in this copy. 38 KB less for every player.",
		);
		expect(trimWords({ shapes: 1, bytes: 420 })).toBe(
			"1 shape becomes plain parts in this copy. 420 bytes less for every player.",
		);
		expect(trimWords({ shapes: 0, bytes: 0 })).toMatch(/Nothing to trim/);
	});
});
