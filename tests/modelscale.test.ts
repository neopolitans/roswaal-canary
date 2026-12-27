/**
 * A Model's Scale: what the Scale tool and a number typed in Properties write,
 * the factor the file keeps with it, and that undo and redo put back every
 * value, one the place did not store included.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import type { PlaceInstanceChange } from "../src/app/api.js";
import { parseField } from "../src/app/PlaceBrowser.js";
import {
	continued,
	EMPTY,
	historyOf,
	type PlaceStep,
	recorded,
	setHistory,
} from "../src/app/placeHistory.js";
import { manyFields, sharedRows } from "../src/app/placeMany.js";
import { queueChange } from "../src/app/placeQueue.js";
import { fillOf, sliderRange } from "../src/app/sliderRange.js";
import { describeInstance, type PlaceInstanceInfo } from "../src/core/rbx/browse.js";
import { documentDifference, sameBytes } from "../src/core/rbx/compare.js";
import type { CFrameValue, Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { writeValues } from "../src/core/rbx/editValues.js";
import { composeFrame, scaledBy, scaledTo } from "../src/core/rbx/frames.js";
import { readRbx } from "../src/core/rbx/index.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { readoutWords } from "../src/extensions/placeEditor/app/viewport/dragReadout.js";
import { ApiSession } from "../src/server/routes.js";
import { somePath, someRings, tidy } from "./flowshapes.js";
import { scalePlace } from "./scaleplaces.js";

const named = (doc: RbxDocument, name: string) =>
	doc.instances.find((i) => i.name === name) as RbxInstance;
const valueOf = (doc: RbxDocument, name: string, stored: string) =>
	named(doc, name).props.get(stored)?.value;
/** The factor in 32 bits: an XML place has it in decimals. */
const scaleIn = (doc: RbxDocument, name: string) =>
	Math.fround(valueOf(doc, name, "ScaleFactor") as number);
const frameOf = (doc: RbxDocument, name: string, stored = "CFrame") =>
	valueOf(doc, name, stored) as CFrameValue;
const apart = (a: CFrameValue, b: CFrameValue) =>
	Math.hypot(...a.position.map((v, i) => v - b.position[i]));
/** How far a joint's two ends are from each other: as far as it pulls its parts once the game runs. */
const pull = (doc: RbxDocument, joint: string, one: string, other: string) =>
	apart(
		composeFrame(frameOf(doc, one), frameOf(doc, joint, "C0")),
		composeFrame(frameOf(doc, other), frameOf(doc, joint, "C1")),
	);

type Tree = {
	stamp: string;
	outline: { nodes: [number, string, number, number][] };
	undo?: Extract<PlaceInstanceChange, { kind: "values" }>;
};

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** A project of its own with `doc` for its place, and what the tests ask of it. */
async function opened(doc: RbxDocument, format: "binary" | "xml") {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-modelscale-"));
	const file = format === "binary" ? "place.rbxl" : "place.rbxlx";
	const binary = writeBinaryPlace(doc);
	const bytes =
		format === "binary" ? binary : new TextEncoder().encode(writeXmlPlace(readRbx(binary)));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, file), bytes);
	const session = new ApiSession({});
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Tree;
	const row = (name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
	return {
		session,
		tree,
		row,
		change: (stamp: string, body: object) =>
			session.handle("POST", "/place/instance", { body: { stamp, ...body } }) as Promise<Tree>,
		/** The place as it is once saved, read from the disk. */
		saved: async () => {
			await session.handle("POST", "/place/save", { body: {} });
			return readRbx(new Uint8Array(await readFile(path.join(root, file))));
		},
		info: (stamp: string, name: string) =>
			session.handle("GET", "/place/instance", {
				query: { stamp, index: String(row(name)) },
			}) as Promise<PlaceInstanceInfo>,
	};
}

/** Every value of `now` that is not as `was` has it, as `name.property`. */
function changed(was: RbxDocument, now: RbxDocument): string[] {
	const out: string[] = [];
	const text = (v: unknown) =>
		JSON.stringify(v, (_, x) =>
			x && typeof x === "object" && "children" in x
				? (x as RbxInstance).ref
				: typeof x === "bigint"
					? String(x)
					: x,
		);
	now.instances.forEach((inst, i) => {
		const old = was.instances[i];
		expect([inst.className, inst.name, inst.ref]).toEqual([old.className, old.name, old.ref]);
		for (const stored of new Set([...inst.props.keys(), ...old.props.keys()]))
			if (text(inst.props.get(stored)) !== text(old.props.get(stored)))
				out.push(`${inst.name}.${stored}`);
	});
	return out;
}

const GROWN = [
	"Arm.CFrame",
	"Arm.PivotOffset",
	"Arm.size",
	"Badge.CFrame",
	"Badge.PivotOffset",
	"Badge.size",
	"BadgeWeld.CFrame0",
	"Floor.CFrame",
	"Floor.PivotOffset",
	"Floor.size",
	"From.CFrame",
	"Hat.CFrame",
	"Hat.PivotOffset",
	"Hat.size",
	"HatWeld.C0",
	"House.ScaleFactor",
	"House.WorldPivotData",
	"Rig.ScaleFactor",
	"Rope.Length",
	"Shoulder.C0",
	"Shoulder.C1",
	"Tether.C0",
	"To.CFrame",
	"Torso.CFrame",
	"Torso.PivotOffset",
	"Torso.size",
];

for (const format of ["binary", "xml"] as const)
	for (const factor of [undefined, 1, 1.5])
		describe(`a Model scaled in ${format}, its Scale ${factor ?? "not"} in the file`, () => {
			const held = factor ?? 1;

			it("says its Scale and each Model's in it, and undo and redo are exact", async () => {
				const { tree, row, change, saved } = await opened(scalePlace(factor), format);
				const was = await saved();
				const items = [row("House")];
				const grown = await change(tree.stamp, {
					kind: "scale",
					index: items[0],
					items,
					about: [3, 0, -2],
					factor: 1.7,
				});
				const now = await saved();
				// A binary place keeps a property for every Model or for none.
				const beside = factor === undefined && format === "binary" ? ["Shed.ScaleFactor"] : [];
				expect(changed(was, now).sort()).toEqual([...GROWN, ...beside].sort());
				for (const name of ["House", "Rig"])
					expect(scaleIn(now, name)).toBe(Math.fround(held * 1.7));
				if (beside.length) expect(valueOf(now, "Shed", "ScaleFactor")).toBe(1);

				const back = await change(grown.stamp, grown.undo!);
				expect(documentDifference(was, await saved())).toBeUndefined();
				const again = await change(back.stamp, back.undo!);
				expect(documentDifference(now, await saved())).toBeUndefined();
				await change(again.stamp, again.undo!);
				expect(documentDifference(was, await saved())).toBeUndefined();
			});

			it("is where it was, scaled up and down again", async () => {
				const { tree, row, change, saved } = await opened(scalePlace(factor), format);
				const was = await saved();
				const items = [row("House")];
				const body = { kind: "scale", index: items[0], items, about: [4, 0, -2] };
				const up = await change(tree.stamp, { ...body, factor: 2 });
				await change(up.stamp, { ...body, factor: 0.5 });
				const now = await saved();
				// A half and a double lose nothing: only that the file says 1 is new.
				expect(changed(was, now).filter((v) => !v.endsWith(".ScaleFactor"))).toEqual([]);
				expect(valueOf(now, "House", "ScaleFactor")).toBe(held);
			});

			it("goes to a Scale typed, about its pivot, and to the same one again without a change", async () => {
				const { tree, row, change, saved } = await opened(scalePlace(factor), format);
				const was = await saved();
				const items = [row("House")];
				const body = { kind: "scale", index: items[0], items };
				const grown = await change(tree.stamp, { ...body, to: 2.4 });
				const now = await saved();
				expect(scaleIn(now, "House")).toBe(Math.fround(2.4));
				expect(frameOf(now, "House", "WorldPivotData")).toEqual(
					frameOf(was, "House", "WorldPivotData"),
				);
				(valueOf(was, "Floor", "size") as number[]).forEach((side, i) => {
					expect((valueOf(now, "Floor", "size") as number[])[i]).toBeCloseTo(
						(side * 2.4) / held,
						4,
					);
				});
				const same = await change(grown.stamp, { ...body, to: 2.4 });
				expect(same.stamp).toBe(grown.stamp);
				expect(same.undo).toBeUndefined();
				await change(grown.stamp, grown.undo!);
				expect(documentDifference(was, await saved())).toBeUndefined();
			});

			it("changes no byte at a factor of 1", async () => {
				const { tree, row, change, session } = await opened(scalePlace(factor), format);
				const items = [row("House")];
				const about = [3, 0, -2];
				const body = { kind: "scale", index: items[0], items };
				for (const by of [{ about, factor: 1 }, { to: held }]) {
					const now = await change(tree.stamp, { ...body, ...by });
					expect(now.stamp).toBe(tree.stamp);
					expect(now.undo).toBeUndefined();
				}
				expect((await session.handle("GET", "/place")) as object).not.toMatchObject({
					unsaved: true,
				});
			});

			it("takes several undos asked for at once", async () => {
				const { tree, row, change, saved, session } = await opened(scalePlace(factor), format);
				const was = await saved();
				const items = [row("House")];
				const body = { kind: "scale", index: items[0], items, about: [3, 0, -2] };
				const one = await change(tree.stamp, { ...body, factor: 1.7 });
				const two = await change(one.stamp, { ...body, factor: 0.6 });
				const both = session.handle("POST", "/place/steps", {
					body: { stamp: two.stamp, steps: [two.undo, one.undo] },
				});
				if (factor === undefined) {
					// Taking a property out goes by itself, and the page sends each alone.
					await expect(both).rejects.toMatchObject({ details: { code: "singly" } });
					const back = await change(two.stamp, two.undo!);
					await change(back.stamp, one.undo!);
				} else await both;
				expect(documentDifference(was, await saved())).toBeUndefined();
			});
		});

describe("what holds a rig together", () => {
	it("grows with it, where a joint left as it was pulls it apart", () => {
		const doc = scalePlace(1);
		expect(pull(doc, "Shoulder", "Torso", "Arm")).toBeCloseTo(0);
		expect(pull(doc, "HatWeld", "Torso", "Hat")).toBeCloseTo(0);
		const writes = scaledBy([named(doc, "Rig")], [11, 0, 4], 2);
		const joints = writes.filter((w) => /^(C0|C1|CFrame0|Length)$/.test(w.stored));
		for (const w of writes)
			if (!joints.includes(w)) (w.inst.props.get(w.stored) as Prop).value = w.value;
		// As it was until now: the arm and the hat are pulled in by as much as they had grown out.
		expect(pull(doc, "Shoulder", "Torso", "Arm")).toBeCloseTo(1.5);
		expect(pull(doc, "HatWeld", "Torso", "Hat")).toBeCloseTo(1.5);
		for (const w of joints) (w.inst.props.get(w.stored) as Prop).value = w.value;
		expect(pull(doc, "Shoulder", "Torso", "Arm")).toBeCloseTo(0);
		expect(pull(doc, "HatWeld", "Torso", "Hat")).toBeCloseTo(0);
		// The end on the crate, which did not grow, is where it was.
		expect(frameOf(doc, "Tether", "C0").position).toEqual([0, 0, 4]);
		expect(frameOf(doc, "Tether", "C1").position).toEqual([0, 0, 3]);
	});
});

describe("a chain of bones in a mesh, an Attachment at its end", () => {
	const chain = ["Hip", "Knee", "Foot", "Toe"];
	/** In the rig, under a part turned: each bone turned as well, seen from the one it is in. */
	const boned = () => {
		const doc = scalePlace(1);
		let into = named(doc, "Arm");
		into.className = "MeshPart";
		chain.forEach((name, i) => {
			const inst: RbxInstance = {
				className: i < 3 ? "Bone" : "Attachment",
				name,
				parent: into,
				children: [],
				service: false,
				props: new Map<string, Prop>([
					["Name", { type: "String", value: new TextEncoder().encode(name) }],
					["CFrame", { type: "CFrame", value: { position: [0.5, -1, i], rotation: TURN } }],
				]),
			};
			into.children.push(inst);
			doc.instances.push(inst);
			into = inst;
		});
		return doc;
	};
	/** A third of a turn about the axis between X, Y and Z. */
	const TURN = [0, 0, 1, 1, 0, 0, 0, 1, 0];
	const world = (doc: RbxDocument) => {
		let at = frameOf(doc, "Arm");
		return chain.map((name) => {
			at = composeFrame(at, frameOf(doc, name));
			return at;
		});
	};

	it("ends where scaling about the point puts it, each scaled once", () => {
		for (const pick of [["House"], ["Rig"], ["Arm", "Hat"]])
			for (const format of ["binary", "xml"]) {
				const binary = writeBinaryPlace(boned());
				const bytes =
					format === "binary" ? binary : new TextEncoder().encode(writeXmlPlace(readRbx(binary)));
				const doc = readRbx(bytes);
				const about = [3, 1, -2];
				const was = world(doc);
				const writes = scaledBy(
					pick.map((name) => named(doc, name)),
					about,
					1.75,
				);
				expect(writes.filter((w) => chain.includes(w.inst.name))).toHaveLength(4);
				const now = readRbx(writeValues(bytes, doc, writes));
				world(now).forEach((frame, i) => {
					frame.position.forEach((v, k) => {
						expect(v).toBeCloseTo(about[k] + (was[i].position[k] - about[k]) * 1.75, 4);
					});
					expect(frame.rotation).toEqual(was[i].rotation);
				});
			}
	});

	it("goes to a Scale and back", () => {
		const doc = boned();
		const was = world(doc);
		for (const to of [4, 1])
			for (const { inst, stored, value } of scaledTo([named(doc, "Rig")], to))
				(inst.props.get(stored) as Prop).value = value;
		expect(world(doc)).toEqual(was);
	});

	it("that is in no part is left where it is", () => {
		const doc = boned();
		const [arm, hip, rig] = ["Arm", "Hip", "Rig"].map((name) => named(doc, name));
		arm.children.splice(arm.children.indexOf(hip), 1);
		rig.children.push(hip);
		hip.parent = rig;
		const names = scaledBy([rig], [0, 0, 0], 2).map((w) => w.inst.name);
		expect(names.filter((name) => chain.includes(name))).toEqual([]);
	});
});

describe("several Models set to a Scale", () => {
	const put = (writes: ReturnType<typeof scaledTo>) => {
		for (const { inst, stored, value } of writes) {
			const type = inst.props.get(stored)?.type ?? "Float32";
			inst.props.set(stored, { type, value } as Prop);
		}
	};

	it("are each at it, about their own pivots, one inside another too", () => {
		const doc = scalePlace();
		const pivot = (name: string) => frameOf(doc, name, "WorldPivotData").position;
		const [house, shed] = [pivot("House"), pivot("Shed")];
		put(scaledTo([named(doc, "House")], 2));
		expect(valueOf(doc, "Rig", "ScaleFactor")).toBe(2);
		put(
			scaledTo(
				["Rig", "Shed", "House"].map((n) => named(doc, n)),
				3,
			),
		);
		for (const name of ["House", "Rig", "Shed"]) expect(valueOf(doc, name, "ScaleFactor")).toBe(3);
		expect([pivot("House"), pivot("Shed")]).toEqual([house, shed]);
		(valueOf(doc, "Wall", "size") as number[]).forEach((v, i) => {
			expect(v).toBeCloseTo([12, 12, 3][i]);
		});
		(valueOf(doc, "Torso", "size") as number[]).forEach((v, i) => {
			expect(v).toBeCloseTo([6, 6, 3][i]);
		});
		// The one inside, set back alone, grows about its PrimaryPart's pivot.
		const middle = () =>
			composeFrame(frameOf(doc, "Torso"), frameOf(doc, "Torso", "PivotOffset")).position;
		const was = middle();
		put(scaledTo([named(doc, "Rig")], 1));
		middle().forEach((v, i) => {
			expect(v).toBeCloseTo(was[i]);
		});
		expect(valueOf(doc, "House", "ScaleFactor")).toBe(3);
	});

	it("with no pivot of its own keeps the middle of its box", () => {
		const doc = scalePlace();
		const shed = named(doc, "Shed");
		(shed.props.get("WorldPivotData") as Prop).value = null;
		put(scaledTo([shed], 5));
		expect(frameOf(doc, "Wall").position).toEqual([-20, 2, 0]);
		expect(shed.props.get("WorldPivotData")?.value).toBeNull();
	});

	it("is refused past what a part can be, or a Scale", () => {
		const doc = scalePlace();
		const house = named(doc, "House");
		expect(() => scaledTo([house], 200)).toThrow("The part Floor would be larger than 2048 studs");
		expect(() => scaledTo([house], 0.002)).toThrow(/would be smaller than 0.001 studs/);
		for (const to of [0, -1, Number.NaN, 5000])
			expect(() => scaledTo([house], to)).toThrow("Scale is from 0.001 to 1000");
		expect(() => scaledTo([named(doc, "Floor")], 2)).toThrow("Floor is not a Model");
	});
});

describe("a shape made in Sculpt", () => {
	const set = (inst: RbxInstance, stored: string, value: unknown) => {
		const near = (v: unknown): unknown =>
			typeof v === "number"
				? Math.fround(v)
				: Array.isArray(v)
					? v.map(near)
					: Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, near(x)]));
		inst.props.set(stored, {
			type: inst.props.get(stored)?.type ?? "Float32",
			value: near(value),
		} as Prop);
	};
	const grow = (model: RbxInstance, writes: ReturnType<typeof scaledTo>, says = true) => {
		for (const { inst, stored, value } of writes)
			if (says || stored !== "ScaleFactor") set(inst, stored, value);
		expect(readFlow(model)).toMatchObject({ same: true, changes: [] });
	};

	it.each([
		["rings", () => someRings(3)],
		["a path", () => somePath(2)],
	])("%s is known again, whoever scaled it and whatever it says", (_, shape) => {
		const model = flowModel(tidy(shape()), "One");
		// By Roswaal before it wrote the factor, by Roswaal now, by hand, and back.
		grow(model, scaledBy([model], [9, 1, 2], 1.6), false);
		grow(model, scaledBy([model], [9, 1, 2], 1.5));
		expect(model.props.get("ScaleFactor")?.value).toBe(1.5);
		grow(model, scaledTo([model], 0.8));
		grow(model, scaledTo([model], 1));
	});
});

describe("Properties", () => {
	const info = (doc: RbxDocument, name: string) => describeInstance(named(doc, name), 1, () => 0);

	it("has one row for it, beside the pivot, where the file says nothing too", () => {
		for (const factor of [undefined, 1.5]) {
			const rows = info(scalePlace(factor), "House").properties;
			expect(rows.filter((p) => /scale/i.test(p.name))).toEqual([
				{
					name: "Scale",
					type: "Float32",
					category: "Pivot",
					value: String(factor ?? 1),
					edit: { stored: "ScaleFactor", kind: "number", value: factor ?? 1, scales: true },
				},
			]);
			expect(rows.some((p) => p.category === "Pivot" && p.member === "WorldPivot")).toBe(true);
		}
		const place = describeInstance(named(scalePlace(1), "Workspace"), 1, () => 0);
		expect(place.properties.find((p) => p.name === "Scale")?.edit).toBeUndefined();
	});

	it("does not write the factor alone", async () => {
		const { tree, row, session } = await opened(scalePlace(1), "binary");
		await expect(
			session.handle("POST", "/place/property", {
				body: { stamp: tree.stamp, index: row("House"), property: "ScaleFactor", value: 2 },
			}),
		).rejects.toThrow("ScaleFactor cannot be changed here");
	});

	it("takes a number above 0, and has 1 in the middle of its slider", () => {
		const edit = { stored: "ScaleFactor", kind: "number", value: 1, scales: true } as const;
		expect(parseField(edit, "Scale", "1.5")).toEqual({ value: 1.5 });
		for (const text of ["0", "-2", "2000"])
			expect(parseField(edit, "Scale", text)).toEqual({ why: "Scale is from 0.001 to 1000" });
		expect(fillOf(sliderRange("Model", "Scale")!, 1)).toBeCloseTo(0.5);
		expect(sliderRange("SpecialMesh", "Scale")).toBeNull();
	});

	it("shares the row between Models picked, mixed where they differ", () => {
		const doc = scalePlace(1);
		(named(doc, "Shed").props.get("ScaleFactor") as Prop).value = 2;
		const rows = sharedRows(["House", "Shed"].map((name) => manyFields(info(doc, name), true)));
		const row = rows.find((r) => r.name === "Scale");
		expect(row).toMatchObject({ mixed: true, property: { edit: { scales: true } } });
	});
});

describe("its step", () => {
	const step = (value: number | null, index = 4): PlaceStep => ({
		kind: "instance",
		label: "House.Scale",
		moved: [index],
		change: {
			kind: "values",
			index,
			sets: [{ index, property: "ScaleFactor", value }],
		},
	});

	it("is one for a run of key presses on one Model", () => {
		const first = recorded(EMPTY, step(null), "a");
		const run = continued(first, step(1.1), "b");
		expect(run.undo).toEqual([step(null)]);
		expect(run.stamp).toBe("b");
		expect(continued(first, step(1.1, 5), "b").undo).toHaveLength(2);
	});

	it("is none for a change that changed nothing, and what is there to undo stays", async () => {
		setHistory("p", recorded(EMPTY, step(1), "a"));
		await queueChange("p", { at: "a", send: async (stamp) => ({ stamp, step: null }) });
		expect(historyOf("p").undo).toHaveLength(1);
	});
});

describe("the readout of a drag", () => {
	it("says the Scale one Model comes to beside the factor", () => {
		expect(readoutWords({ kind: "factor", factor: 1.5, was: 1.5 })).toEqual({
			amount: "×1.50",
			axis: null,
			scale: "Scale 2.25",
			label: "Scaled ×1.50, Scale 2.25",
		});
		expect(readoutWords({ kind: "factor", factor: 1.5 }).scale).toBeUndefined();
	});
});

it("a place in which nothing was scaled is the bytes it was", () => {
	const bytes = writeBinaryPlace(scalePlace());
	expect(sameBytes(bytes, writeBinaryPlace(scalePlace()))).toBe(true);
	expect(readRbx(bytes).instances.some((i) => i.props.has("ScaleFactor"))).toBe(false);
});
