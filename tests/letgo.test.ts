/**
 * What a session lets go of: the place read for an export with its sketches,
 * and the scenes of versions the place has moved on from. Each stayed for as
 * long as the page did, and a city of 258,000 instances ran out of memory by
 * it (28 Dec 2026). Told by what is collected, not by a figure.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it } from "vitest";
import { takeReadBack } from "../src/core/rbx/edit.js";
import { trimmable } from "../src/core/rbx/publishCopy.js";
import { leftOutOf, writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { withSketchesIn, withSketchFolder } from "../src/core/rbx/sketchPlace.js";
import { sketchMark, writeSketch } from "../src/core/sketches/sketchFile.js";
import { PlaceScenes } from "../src/extensions/placeEditor/server/scenes.js";
import { ApiSession } from "../src/server/routes.js";
import { richPlace } from "./sceneplaces.js";
import { some } from "./somesketch.js";

setFlagsFromString("--expose_gc");
const collect = runInNewContext("gc") as () => void;
const gone = async (ref: WeakRef<object>) => {
	for (let i = 0; i < 20 && ref.deref(); i++) {
		await new Promise((r) => setTimeout(r, 5));
		collect();
	}
	return ref.deref() === undefined;
};

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

const folder = () => {
	const doc = richPlace();
	const made = doc.roots
		.find((r) => r.name === "Workspace")
		?.children.find((c) => c.name === "Shapes");
	if (!made) throw new Error("not as expected");
	made.parent = null;
	return made;
};

it("keeps no reading of a place that was only written for an export", () => {
	const bytes = writeBinaryPlace(richPlace());
	const out = withSketchFolder(bytes, folder());
	expect(out).not.toBe(bytes);
	expect(takeReadBack(out)).toBeUndefined();
	const both = withSketchesIn(bytes, [folder()], () => true);
	expect(both).not.toBe(bytes);
	expect(takeReadBack(both)).toBeUndefined();
});

it("lets go of the scenes of versions long past, however many edits there are", async () => {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-letgo-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(richPlace()));
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as {
		stamp: string;
		outline: { nodes: [number, string][] };
	};
	const index = tree.outline.nodes.findIndex(([, name]) => name === "Hull");
	let { stamp } = tree;
	// The scenes the session works with, and not what is made of them to be sent.
	const seen = new Set<object>();
	const made: WeakRef<object>[] = [];
	const { answer } = PlaceScenes.prototype;
	PlaceScenes.prototype.answer = function (...of) {
		const out = answer.apply(this, of);
		if (!seen.has(out.scene)) made.push(new WeakRef(out.scene));
		seen.add(out.scene);
		return out;
	};
	try {
		const scene = (since = "") =>
			session.handle("GET", "/place/scene", { query: { stamp, since } });
		await scene();
		for (let i = 0; i < 12; i++) {
			const was = stamp;
			const by = { position: [1, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
			const body = { stamp, kind: "transform", index, items: [index], by };
			({ stamp } = (await session.handle("POST", "/place/instance", { body })) as {
				stamp: string;
			});
			await scene(was);
		}
	} finally {
		PlaceScenes.prototype.answer = answer;
	}
	seen.clear();
	expect(made).toHaveLength(13);
	// The last four are held for whoever asks what changed since (`HELD`), and
	// the first for as long as there is an editor: none for each edit.
	const left: number[] = [];
	for (let i = 1; i < made.length; i++) if (!(await gone(made[i]))) left.push(i);
	expect(left).toEqual([9, 10, 11, 12]);
	expect(session.current).not.toBeNull();
});

it("says of an exported place what a reading of that very file says, with its sketch and edits in it", async () => {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-letgo-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(richPlace()));
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	await session.handle("PUT", "/place/sketches", {
		body: { file: "place.rbxl", text: writeSketch(some()), was: sketchMark(null) },
	});
	type Out = {
		place: { convertLoses: unknown; trims: unknown; savedAs?: string };
		binaries: Record<string, Uint8Array>;
	};
	const { stamp, outline } = (await session.handle("GET", "/place")) as {
		stamp: string;
		outline: { nodes: [number, string][] };
	};
	const index = outline.nodes.findIndex(([, name]) => name === "Hull");
	const by = { position: [1, 2, 3], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
	const plain = (await session.handle("GET", "/export", { query: {} })) as Out;
	await session.handle("POST", "/place/instance", {
		body: { stamp, kind: "transform", index, items: [index], by },
	});
	for (const query of [{}, { sketches: "all" }, { sketches: "all", place: "modify" }] as Record<
		string,
		string
	>[]) {
		const { place, binaries } = (await session.handle("GET", "/export", { query })) as Out;
		const bytes = binaries["place.rbxl"];
		expect(bytes).not.toEqual(plain.binaries["place.rbxl"]);
		expect(place.convertLoses).toEqual(leftOutOf(bytes));
		expect(place.trims).toEqual(trimmable(bytes));
		expect(trimmable(bytes).sketch).toBe(query.sketches ? true : undefined);
		// The file it was made by before, to the byte.
		if (query.sketches && !query.place) {
			const again = (await session.handle("GET", "/export", { query })) as Out;
			expect(again.binaries["place.rbxl"]).toEqual(bytes);
		}
	}
});
