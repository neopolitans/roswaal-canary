/**
 * The scene kept between edits (`sceneKeep.ts`), held to the scene built
 * whole from the same document: after properties are set, by the hundred and
 * of every kind, and after a rename. Changes of instances, which need the
 * place written and read, are in `scenekept.test.ts`, with the session.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { toBase64, toBase64ByHand } from "../src/core/base64.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import type { RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { type PlaceScene, sceneBounds } from "../src/extensions/placeEditor/core/scene.js";
import { diffScene, type ScenePatch } from "../src/extensions/placeEditor/core/sceneDiff.js";
import {
	KeptScene,
	keptBounds,
	sceneDifference,
} from "../src/extensions/placeEditor/core/sceneKeep.js";
import { randomValue, seeded, WRITTEN } from "./placeedits.js";
import {
	reading,
	richPlace,
	sceneBits,
	sceneEdit,
	wholeScene,
	workspaceOf,
} from "./sceneplaces.js";

const EXAMPLE = path.join(import.meta.dirname, "..", "examples", "m103");
const PLACES: Record<string, () => RbxDocument> = {
	"a place Roswaal wrote": () => readRbx(writeBinaryPlace(richPlace())),
	"Studio's place": () => readRbx(new Uint8Array(readFileSync(path.join(EXAMPLE, "place.rbxl")))),
	"the place Studio saved again": () =>
		readRbx(new Uint8Array(readFileSync(path.join(EXAMPLE, "native", "place.rbxl")))),
	"a blank place": () => readRbx(blankPlaceBytes()),
};

function keep(doc: RbxDocument) {
	const read = reading(doc);
	const kept = KeptScene.of(workspaceOf(doc), (inst) => read.index.get(inst));
	if (!kept) throw new Error("the place was not kept");
	return { read, kept };
}

/** A patch with its rows as the bits they are. */
const patchBits = (patch: ScenePatch) => ({
	...patch,
	...sceneBits(patch as unknown as PlaceScene),
});

describe("a scene kept between edits", () => {
	for (const [name, place] of Object.entries(PLACES))
		it(`is the scene built whole, of ${name}`, () => {
			const { read, kept } = keep(place());
			const whole = wholeScene(read);
			expect(sceneBits(kept.scene)).toEqual(sceneBits(whole));
			expect(sceneDifference(kept.scene, whole)).toBeUndefined();
		});

	it("holds what the place Roswaal wrote is meant to: one of each thing drawn", () => {
		const { kept } = keep(PLACES["a place Roswaal wrote"]());
		const scene = kept.scene;
		expect(scene.lights?.length).toBe(60);
		expect(scene.images?.length).toBe(3);
		expect(scene.meshes?.length).toBeGreaterThanOrEqual(2);
		expect(scene.effects?.beams.length).toBe(1);
		expect(scene.effects?.emitters.length).toBe(2);
		expect(scene.gizmos?.attachments.length).toBe(2);
		expect(scene.gizmos?.joints.length).toBe(5);
		expect(scene.unions?.length).toBe(2);
		expect(scene.unionsDrawn).toEqual([scene.unions?.[0].id]);
		// The chair, and the blank place's baseplate.
		expect(scene.locked?.length).toBe(2);
		expect(scene.kinds.ball.count + scene.kinds.cylinder.count).toBeGreaterThan(1);
		expect(scene.translucent.block.count).toBeGreaterThan(1);
	});

	for (const [name, place] of Object.entries(PLACES))
		it(`is the scene built whole after each of many property changes, of ${name}`, () => {
			for (const seed of [1, 2, 3]) {
				const doc = place();
				const { read, kept } = keep(doc);
				const next = seeded(seed * 7919);
				let patched = 0;
				let moved = 0;
				for (let step = 0; step < 400; step++) {
					// Now and then several at once, as a drag's are.
					const changed: RbxInstance[] = [];
					for (let n = next() < 0.15 ? 2 + Math.floor(next() * 6) : 1; n > 0; n--) {
						const edit = sceneEdit(doc, next, WRITTEN, (type, was, stored) =>
							randomValue(type, was, doc, next, stored),
						);
						if (!edit || edit.stored === "Name") continue;
						// A new Prop in the old one's place, as `applyChecked` sets one.
						edit.inst.props.set(edit.stored, { type: edit.type, value: edit.value });
						changed.push(edit.inst);
					}
					const before = kept.scene;
					const patch = kept.edited(changed);
					const whole = wholeScene(read);
					const where = `seed ${seed}, step ${step}: ${changed.map((i) => i.className).join()}`;
					expect(sceneDifference(kept.scene, whole), where).toBeUndefined();
					expect(sceneBits(kept.scene), where).toEqual(sceneBits(whole));
					if (kept.scene !== before) moved++;
					if (!patch) continue;
					patched++;
					expect(patchBits(patch), where).toEqual(patchBits(diffScene(before, kept.scene)));
				}
				// The changes were taken as changes, and most of them did something.
				expect(patched).toBeGreaterThan(name === "a blank place" ? 300 : 200);
				if (name !== "a blank place") expect(moved).toBeGreaterThan(100);
			}
		});

	it("is the scene built whole after a rename gives the outline another order", () => {
		const doc = PLACES["a place Roswaal wrote"]();
		const { kept } = keep(doc);
		const next = seeded(42);
		const utf8 = new TextEncoder();
		const under = [...doc.instances].filter((inst) => {
			for (let at: RbxInstance | null = inst.parent; at; at = at.parent)
				if (at === workspaceOf(doc)) return true;
			return false;
		});
		for (let step = 0; step < 40; step++) {
			const inst = under[Math.floor(next() * under.length)];
			const name = `${"ZMA"[step % 3]}${step}`;
			inst.name = name;
			inst.props.set("Name", { type: "String", value: utf8.encode(name) });
			// And another change in the same run of edits.
			const other = under[Math.floor(next() * under.length)];
			const cf = other.props.get("CFrame");
			if (cf)
				other.props.set("CFrame", {
					type: "CFrame",
					value: { ...(cf.value as object), position: [step, 2, -step] },
				});
			const read = reading(doc);
			kept.renumbered([inst, other], (at) => read.index.get(at));
			expect(sceneBits(kept.scene), `step ${step}`).toEqual(sceneBits(wholeScene(read)));
		}
	});

	it("is not kept for a place with a Highlight in it", () => {
		const doc = readRbx(writeBinaryPlace(richPlace({ highlight: true })));
		const read = reading(doc);
		expect(wholeScene(read).highlights?.length).toBe(1);
		expect(KeptScene.of(workspaceOf(doc), (inst) => read.index.get(inst))).toBeUndefined();
		// One that is off covers nothing now, and would once it is put on.
		const off = [...doc.instances].find((inst) => inst.className === "Highlight");
		off?.props.set("Enabled", { type: "Bool", value: false });
		expect(wholeScene(read).highlights).toBeUndefined();
		expect(KeptScene.of(workspaceOf(doc), (inst) => read.index.get(inst))).toBeUndefined();
	});

	it("answers no patch where a mesh or a union changed, and is still the scene built whole", () => {
		const doc = PLACES["a place Roswaal wrote"]();
		const { read, kept } = keep(doc);
		const named = (name: string) =>
			[...doc.instances].find((inst) => inst.name === name) as RbxInstance;
		const utf8 = new TextEncoder();
		// A mesh nothing else draws: every mesh after it has another slot.
		named("Statue").props.set("MeshId", {
			type: "String",
			value: utf8.encode("rbxassetid://77"),
		});
		expect(kept.edited([named("Statue")])).toBeUndefined();
		expect(sceneBits(kept.scene)).toEqual(sceneBits(wholeScene(read)));
		// A union moved is drawn again.
		named("Joined").props.set("CFrame", {
			type: "CFrame",
			value: { position: [1, 2, 3], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
		});
		expect(kept.edited([named("Joined")])).toBeUndefined();
		expect(sceneBits(kept.scene)).toEqual(sceneBits(wholeScene(read)));
		// And a part beside them is a patch again.
		named("Wheel").props.set("Transparency", { type: "Float32", value: 0.5 });
		const before = kept.scene;
		const patch = kept.edited([named("Wheel")]);
		expect(patch && patchBits(patch)).toEqual(patchBits(diffScene(before, kept.scene)));
		expect(sceneBits(kept.scene)).toEqual(sceneBits(wholeScene(read)));
	});

	it("leaves a scene it handed out as it was", () => {
		const doc = PLACES["a place Roswaal wrote"]();
		const { kept } = keep(doc);
		const first = kept.scene;
		const was = structuredClone(sceneBits(first));
		const next = seeded(5);
		for (let step = 0; step < 200; step++) {
			const edit = sceneEdit(doc, next, WRITTEN, (type, held, stored) =>
				randomValue(type, held, doc, next, stored),
			);
			if (!edit || edit.stored === "Name") continue;
			edit.inst.props.set(edit.stored, { type: edit.type, value: edit.value });
			kept.edited([edit.inst]);
		}
		expect(kept.scene).not.toBe(first);
		expect(sceneBits(first)).toEqual(was);
	});
});

describe("where most of a place is, found without sorting", () => {
	it("is what the sort finds, whatever the numbers", () => {
		const next = seeded(99);
		const some = [0, -0, 1, -1, 0.5, 3e9, -3e9, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
		for (let round = 0; round < 600; round++) {
			const n = Math.floor(next() * (round % 5 === 0 ? 400 : 12));
			const flat = round % 3 === 0;
			const positions = new Float64Array(n * 3);
			for (let i = 0; i < positions.length; i++) {
				const pick = next();
				positions[i] =
					pick < (flat ? 0.7 : 0.1)
						? some[Math.floor(next() * some.length)]
						: round % 7 === 0 && pick > 0.98
							? Number.NaN
							: (next() - 0.5) * 2000;
			}
			const found = keptBounds(positions);
			const sorted = sceneBounds(positions);
			expect(found, `round ${round}`).toEqual(sorted);
		}
	});
});

describe("where two scenes differ", () => {
	it("names the first part of them that is not the same", () => {
		const doc = PLACES["a place Roswaal wrote"]();
		const read = reading(doc);
		const a = wholeScene(read);
		expect(sceneDifference(a, wholeScene(read))).toBeUndefined();
		const hull = [...doc.instances].find((inst) => inst.name === "Hull") as RbxInstance;
		hull.props.set("Color3uint8", { type: "Color3uint8", value: [1, 2, 255] });
		expect(sceneDifference(a, wholeScene(read))).toBe("kinds.block");
		hull.props.set("Color3uint8", { type: "Color3uint8", value: [200, 40, 90] });
		expect(sceneDifference(a, wholeScene(read))).toBeUndefined();
		const lamp = [...doc.instances].find((inst) => inst.name === "Lamp") as RbxInstance;
		lamp.props.set("Range", { type: "Float32", value: 30 });
		expect(sceneDifference(a, wholeScene(read))).toBe("lights");
		expect(sceneDifference(a, { ...a, lights: undefined })).toBe("lights");
		expect(sceneDifference({ ...a, ghosts: a.kinds }, a)).toBe("ghosts");
	});
});

describe("bytes as base64", () => {
	it("are what btoa makes of them, by hand and by the host's own encoder", () => {
		const next = seeded(11);
		for (let n = 0; n < 200; n++) {
			const bytes = Uint8Array.from({ length: n < 70 ? n : Math.floor(next() * 5000) }, () =>
				Math.floor(next() * 256),
			);
			const expected = Buffer.from(bytes).toString("base64");
			expect(toBase64ByHand(bytes)).toBe(expected);
			expect(toBase64(bytes)).toBe(expected);
			// A view into a longer buffer, as a scene's rows are.
			const inside = new Uint8Array(bytes.length + 9);
			inside.set(bytes, 5);
			expect(toBase64ByHand(inside.subarray(5, 5 + bytes.length))).toBe(expected);
			expect(toBase64(inside.subarray(5, 5 + bytes.length))).toBe(expected);
		}
	});
});
