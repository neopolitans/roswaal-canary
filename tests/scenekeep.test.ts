/**
 * The scene kept between edits (`sceneKeep.ts`), held to the scene built
 * whole from the same document: after properties are set, by the hundred and
 * of every kind, in a place with Highlights and in one read again each time,
 * and after a rename. Changes of instances, which need the place written and
 * read, are in `scenekept.test.ts`, with the session.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { toBase64, toBase64ByHand } from "../src/core/base64.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import type { PropType, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	HIGHLIGHT_LIMIT,
	type PlaceScene,
	sceneBounds,
} from "../src/extensions/placeEditor/core/scene.js";
import { diffScene, type ScenePatch } from "../src/extensions/placeEditor/core/sceneDiff.js";
import {
	KeptScene,
	keptBounds,
	sceneDifference,
} from "../src/extensions/placeEditor/core/sceneKeep.js";
import { randomValue, seeded, WRITTEN } from "./placeedits.js";
import {
	reading,
	rereadOf,
	richPlace,
	sceneBits,
	sceneEdit,
	wholeScene,
	workspaceOf,
} from "./sceneplaces.js";
import { put } from "./somesketch.js";

const EXAMPLE = path.join(import.meta.dirname, "..", "examples", "m103");
const PLACES: Record<string, () => RbxDocument> = {
	"a place Roswaal wrote": () => readRbx(writeBinaryPlace(richPlace())),
	"Studio's place": () => readRbx(new Uint8Array(readFileSync(path.join(EXAMPLE, "place.rbxl")))),
	"the place Studio saved again": () =>
		readRbx(new Uint8Array(readFileSync(path.join(EXAMPLE, "native", "place.rbxl")))),
	"a blank place": () => readRbx(blankPlaceBytes()),
	"a place with a sketch in it": () => readRbx(put(blankPlaceBytes())),
	"a place with Highlights": () => readRbx(writeBinaryPlace(richPlace({ highlight: true }))),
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
		// The baseplate's grid among them, which says no size of its tiles: Studio's, and not none.
		expect(scene.images?.length).toBe(4);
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
				let ghosts = 0;
				const lit = new Set<number>();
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
					if (kept.scene.ghosts) ghosts++;
					lit.add(kept.scene.highlights?.length ?? 0);
					if (!patch) continue;
					patched++;
					expect(patchBits(patch), where).toEqual(patchBits(diffScene(before, kept.scene)));
				}
				// The changes were taken as changes, and most of them did something.
				expect(patched).toBeGreaterThan(name === "a blank place" ? 300 : 200);
				if (name !== "a blank place") expect(moved).toBeGreaterThan(100);
				// Highlights came and went, and unseen parts under them with them.
				if (name === "a place with Highlights") {
					expect(lit.size).toBeGreaterThan(2);
					expect(ghosts).toBeGreaterThan(5);
				} else expect([...lit]).toEqual([0]);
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

	it("finds again what its highlights cover, whatever of them a change touches", () => {
		const doc = PLACES["a place with Highlights"]();
		const { read, kept } = keep(doc);
		const named = (name: string) =>
			[...doc.instances].find((inst) => inst.name === name) as RbxInstance;
		const set = (name: string, stored: string, type: PropType, value: unknown) => {
			named(name).props.set(stored, { type, value });
			const before = kept.scene;
			const patch = kept.edited([named(name)]);
			const whole = wholeScene(read);
			expect(sceneBits(kept.scene), `${name}.${stored}`).toEqual(sceneBits(whole));
			expect(patch && patchBits(patch), `${name}.${stored}`).toEqual(
				patchBits(diffScene(before, kept.scene)),
			);
			return { patch, scene: kept.scene };
		};
		// Two are on: one over the Model it names, one over the Model it is in.
		expect(kept.scene.highlights).toHaveLength(2);
		expect(kept.scene.ghosts).toBeUndefined();
		// A Highlight's own colour: nothing a patch carries, and the scene has it.
		const glow = (scene: PlaceScene) => scene.highlights?.find((lit) => lit.fill[1] === 1);
		expect(glow(set("Glow", "FillColor", "Color3", [0, 1, 0]).scene)?.parts).toHaveLength(2);
		// A part under one made see-through, and one beside it that is under none.
		expect(glow(set("Hull", "Transparency", "Float32", 0.5).scene)?.seeThrough).toHaveLength(2);
		expect(set("Ball", "Transparency", "Float32", 0.5).patch?.changed).toHaveLength(1);
		// Unseen under one, it is a ghost: a row of its own, out of the rows drawn.
		const hull = set("Hull", "Transparency", "Float32", 1);
		expect(hull.patch?.changed).toHaveLength(1);
		expect(hull.scene.ghosts?.block.count).toBe(1);
		// Moved while a ghost, it is in neither scene's rows: no change to send.
		const moved = set("Hull", "CFrame", "CFrame", {
			position: [900, 900, 900],
			rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
		});
		expect(moved.patch?.changed).toEqual([]);
		expect(moved.scene.radius).toBe(hull.scene.radius);
		// The one that was off put on: the unseen part in its folder is a ghost too.
		const on = set("Off", "Enabled", "Bool", true);
		expect(on.scene.highlights).toHaveLength(3);
		expect(on.scene.ghosts?.block.count).toBe(2);
		// What one adorns changed, to a Model and to nothing: then it is over what it is in.
		expect(set("Glow", "Adornee", "Ref", named("Loose")).scene.ghosts?.block.count).toBe(1);
		set("Glow", "Adornee", "Ref", null);
		// All of them off: no highlights, and no ghosts.
		for (const name of ["Glow", "Aura", "Off", "Lost"]) set(name, "Enabled", "Bool", false);
		expect(kept.scene.highlights).toBeUndefined();
		expect(kept.scene.ghosts).toBeUndefined();
	});

	it("draws the first of more Highlights than are drawn at once, as they change", () => {
		const doc = PLACES["a place Roswaal wrote"]();
		const parts = [...doc.instances].filter((inst) => /Part$/.test(inst.className));
		const made: RbxInstance[] = [];
		for (let n = 0; n < HIGHLIGHT_LIMIT + 6; n++) {
			const part = parts[n % parts.length];
			const highlight: RbxInstance = {
				className: "Highlight",
				name: `H${n}`,
				parent: part,
				children: [],
				service: false,
				props: new Map([["Enabled", { type: "Bool", value: true }]]),
			};
			part.children.push(highlight);
			doc.instances.push(highlight);
			made.push(highlight);
		}
		const { read, kept } = keep(doc);
		expect(kept.scene.highlights).toHaveLength(HIGHLIGHT_LIMIT);
		const next = seeded(8);
		for (let step = 0; step < 60; step++) {
			const one = made[Math.floor(next() * made.length)];
			one.props.set("Enabled", { type: "Bool", value: next() < 0.5 });
			kept.edited([one]);
			expect(sceneBits(kept.scene), `step ${step}`).toEqual(sceneBits(wholeScene(read)));
		}
	});

	it("is the scene built whole after each change to a place read again for it", () => {
		for (const name of ["a place with Highlights", "Studio's place"]) {
			let doc = PLACES[name]();
			const { kept } = keep(doc);
			const next = seeded(77);
			let patched = 0;
			for (let step = 0; step < 300; step++) {
				// Another reading of the place, then what the write changed in it.
				doc = rereadOf(doc);
				const read = reading(doc);
				const changed: RbxInstance[] = [];
				let renamed = false;
				for (let n = next() < 0.2 ? 3 : 1; n > 0; n--) {
					const edit = sceneEdit(doc, next, WRITTEN, (type, was, stored) =>
						randomValue(type, was, doc, next, stored),
					);
					if (!edit) continue;
					edit.inst.props.set(edit.stored, { type: edit.type, value: edit.value });
					if (edit.stored === "Name") {
						edit.inst.name = new TextDecoder().decode(edit.value as Uint8Array);
						renamed = true;
					}
					changed.push(edit.inst);
				}
				const again = reading(doc);
				const idOf = (inst: RbxInstance) => again.index.get(inst);
				const before = kept.scene;
				expect(kept.rebound(workspaceOf(doc), idOf, renamed), `step ${step}`).toBe(true);
				const patch = renamed ? (kept.renumbered(changed, idOf), undefined) : kept.edited(changed);
				expect(sceneBits(kept.scene), `step ${step}`).toEqual(sceneBits(wholeScene(again)));
				if (!patch) continue;
				patched++;
				expect(patchBits(patch), `step ${step}`).toEqual(patchBits(diffScene(before, kept.scene)));
				// `read` was the outline before the write: the same, with no rename.
				expect(read.order.length).toBe(again.order.length);
			}
			expect(patched).toBeGreaterThan(200);
		}
	});

	it("takes no reading for the place it has that is not the same instances in the same places", () => {
		const doc = PLACES["a place Roswaal wrote"]();
		const { read, kept } = keep(doc);
		const scene = kept.scene;
		const named = (from: RbxDocument, name: string) =>
			[...from.instances].find((inst) => inst.name === name) as RbxInstance;
		const refused = (change: (copy: RbxDocument) => void, renamed = false) => {
			const copy = rereadOf(doc);
			change(copy);
			const again = reading(copy);
			return kept.rebound(workspaceOf(copy), (inst) => again.index.get(inst), renamed);
		};
		const out = (inst: RbxInstance) => {
			const siblings = (inst.parent as RbxInstance).children;
			siblings.splice(siblings.indexOf(inst), 1);
		};
		// One fewer, and one more.
		expect(refused((copy) => out(named(copy, "Ball")))).toBe(false);
		expect(
			refused((copy) => {
				const ball = named(copy, "Ball");
				(ball.parent as RbxInstance).children.push({ ...ball, children: [], ref: 99999 });
			}),
		).toBe(false);
		// Another class at a place, and another instance of the same class.
		expect(
			refused((copy) => {
				named(copy, "Ball").className = "WedgePart";
			}),
		).toBe(false);
		// Said to be renamed, so that no id is held to what it was: two parts
		// alike in class change places, and only their referents tell.
		expect(
			refused((copy) => {
				const siblings = (named(copy, "Plank").parent as RbxInstance).children;
				siblings.reverse();
			}, true),
		).toBe(false);
		// The same instances in the same order, one of them inside the next.
		expect(
			refused((copy) => {
				const plank = named(copy, "Plank");
				const post = named(copy, "Post");
				out(plank);
				plank.parent = post;
				post.children.push(plank);
			}, true),
		).toBe(false);
		// The first thing in Workspace alone, in Workspace's stead: every
		// instance of it is where it was, and the rest of the place is not there.
		const copy = rereadOf(doc);
		const again = reading(copy);
		const first = (workspaceOf(copy) as RbxInstance).children[0];
		expect(kept.rebound(first, (inst) => again.index.get(inst), true)).toBe(false);
		// Another name, and so another place in the outline, where none was said to change.
		const rename = (copy: RbxDocument) => {
			named(copy, "Rig").name = "Zebra";
		};
		expect(refused(rename)).toBe(false);
		// Refused, the kept scene is as it was, and still takes a change to its own place.
		expect(kept.scene).toBe(scene);
		named(doc, "Ball").props.set("Transparency", { type: "Float32", value: 0.5 });
		kept.edited([named(doc, "Ball")]);
		expect(sceneBits(kept.scene)).toEqual(sceneBits(wholeScene(read)));
		// And the reading that is the same place is taken, renamed or not.
		expect(refused(() => undefined)).toBe(true);
		expect(refused(rename, true)).toBe(true);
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
