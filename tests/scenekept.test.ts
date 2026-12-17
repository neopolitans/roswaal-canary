/**
 * What a viewer is sent by `GET /place/scene` after each edit, with the scene
 * kept between edits (`scenes.ts`, `sceneKeep.ts`): held to what it was sent
 * when the scene was built whole each time and `diffScene` found the changes.
 * Through the session, with the place written and read as an editor's is:
 * properties of every kind, parts moved together, instances added, deleted
 * and duplicated, each undone and redone; then each kind of change the scene
 * is built whole for, and the check a canary build makes.
 */

import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { toBase64 } from "../src/core/base64.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { PARTS, type PlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";
import { diffScene } from "../src/extensions/placeEditor/core/sceneDiff.js";
import { KeptScene } from "../src/extensions/placeEditor/core/sceneKeep.js";
import { PlaceScenes } from "../src/extensions/placeEditor/server/scenes.js";
import type { ExtensionContext } from "../src/extensions/server.js";
import { HttpError } from "../src/server/errors.js";
import type { OpenProject } from "../src/server/project.js";
import { ApiSession, type LoadedPlace } from "../src/server/routes.js";
import { randomValue, seeded, WRITTEN } from "./placeedits.js";
import { richPlace, sceneEdit, wholeScene, workspaceOf } from "./sceneplaces.js";

const EXAMPLE = path.join(import.meta.dirname, "..", "examples", "m103");
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

type Answer = {
	stamp: string;
	instance?: { index: number };
	index?: number;
	undo?: Record<string, unknown>;
};

/** What the session keeps, which no route shows. */
const inside = (session: ApiSession) =>
	session as unknown as {
		place: LoadedPlace | null;
		loadPlace(project: OpenProject, file: string): Promise<LoadedPlace>;
	};

/** A change the place would not take is a 4xx; anything else is a failure of the session. */
async function attempt<T>(change: () => Promise<T>): Promise<T | undefined> {
	try {
		return await change();
	} catch (err) {
		if (err instanceof HttpError && err.status >= 400 && err.status < 500) return undefined;
		throw err;
	}
}

/** Rows as the route sends them. */
function encoded(from: PlaceScene["kinds"]) {
	const out: Record<string, { data: string; count: number }> = {};
	for (const kind of SCENE_KINDS) {
		const { data, count } = from[kind];
		out[kind] = {
			data: toBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
			count,
		};
	}
	return out;
}

/** An answer as a viewer has it: what JSON carries of it. */
const wire = (answer: unknown) => JSON.parse(JSON.stringify(answer)) as unknown;

let root = "";
afterEach(async () => {
	vi.restoreAllMocks();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/**
 * A session on a project whose place is `bytes`, and a viewer of its scene:
 * `view` asks for the scene as the 3D view does, naming the version it has,
 * and holds the answer to the scene built whole from the session's document.
 */
async function open(
	bytes: Uint8Array | string,
	hooks: ConstructorParameters<typeof ApiSession>[0] = {},
) {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-scene-"));
	const file = typeof bytes === "string" ? "place.rbxlx" : "place.rbxl";
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, file), bytes);
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	const session = new ApiSession({ checkPlaceEdits: false, ...hooks });
	await session.openAt(root);
	let stamp = ((await session.handle("GET", "/place")) as Answer).stamp;
	let seen: { stamp: string; whole: PlaceScene; outline: PlaceOutline } | null = null;
	const loaded = () => inside(session).place as LoadedPlace;
	const post = async (route: string, body: object) => {
		const made = await attempt(
			() => session.handle("POST", route, { body: { stamp, ...body } }) as Promise<Answer>,
		);
		if (made) stamp = made.stamp;
		return made;
	};
	/** The place read again, as after its file changed. */
	const refresh = async () => {
		stamp = ((await session.handle("GET", "/place")) as Answer).stamp;
	};
	const view = async (where = "") => {
		const got = await session.handle("GET", "/place/scene", {
			query: { stamp, ...(seen ? { since: seen.stamp } : {}) },
		});
		const place = loaded();
		expect(place.stamp).toBe(stamp);
		const whole = wholeScene(place);
		const lighting = readLighting(place.doc);
		const patched = seen !== null && JSON.stringify(seen.outline) === JSON.stringify(place.outline);
		if (patched && seen) {
			const patch = diffScene(seen.whole, whole);
			expect(wire(got), where).toEqual(
				wire({
					patch: true,
					changed: patch.changed,
					fields: patch.fields,
					kinds: encoded(patch.kinds),
					translucent: encoded(patch.translucent),
					lighting,
				}),
			);
		} else
			expect(wire(got), where).toEqual(
				wire({
					...whole,
					kinds: encoded(whole.kinds),
					translucent: encoded(whole.translucent),
					lighting,
				}),
			);
		seen = { stamp, whole, outline: place.outline };
		return { patched, whole };
	};
	const named = (name: string) => {
		const inst = loaded().order.find((other) => other.name === name);
		if (!inst) throw new Error(`no ${name}`);
		return loaded().index.get(inst) as number;
	};
	const set = (name: string, property: string, value: unknown) =>
		post("/place/property", { index: named(name), property, value });
	return { session, post, view, named, set, loaded, refresh };
}

/** How the scene was come by, counted: changed from the one kept, or built whole. */
function counted() {
	const edited = vi.spyOn(KeptScene.prototype, "edited");
	const renumbered = vi.spyOn(KeptScene.prototype, "renumbered");
	const after = vi.spyOn(KeptScene, "after");
	const whole = vi.spyOn(KeptScene, "of");
	return {
		edited,
		renumbered,
		after,
		whole,
		stepped: () =>
			edited.mock.calls.length + renumbered.mock.calls.length + after.mock.calls.length,
		clear: () => {
			for (const spy of [edited, renumbered, after, whole]) spy.mockClear();
		},
	};
}

const rich = () => writeBinaryPlace(richPlace());
const PLACES: Record<string, () => Uint8Array | string> = {
	"a place Roswaal wrote": rich,
	"Studio's place": () => new Uint8Array(readFileSync(path.join(EXAMPLE, "place.rbxl"))),
	"the place Studio saved again": () =>
		new Uint8Array(readFileSync(path.join(EXAMPLE, "native", "place.rbxl"))),
	"an XML place": () => writeXmlPlace({ ...richPlace(), format: "xml" }),
};

/** Classes an editor adds under Workspace, each read by some part of the scene. */
const ADDED = [
	"Part",
	"Part",
	"WedgePart",
	"MeshPart",
	"Model",
	"Folder",
	"PointLight",
	"SurfaceLight",
	"SpotLight",
	"Attachment",
	"Decal",
	"Texture",
	"ParticleEmitter",
	"Beam",
	"SpecialMesh",
	"BlockMesh",
	"WeldConstraint",
	"RopeConstraint",
	"Seat",
];

/** Every instance under Workspace, Workspace itself last. */
function under(place: LoadedPlace): RbxInstance[] {
	const out: RbxInstance[] = [];
	const visit = (inst: RbxInstance) => {
		for (const child of inst.children) visit(child);
		out.push(inst);
	};
	visit(workspaceOf(place.doc) as RbxInstance);
	return out;
}

type Post = (route: string, body: object) => Promise<Answer | undefined>;
type Change = { route: string; body: Record<string, unknown> };

/**
 * One change an editor makes, picked by `next`: a property set, parts moved
 * together, an instance added, deleted or duplicated, or `last` sent, which
 * undoes the change before. Answers what was done, where the place took it.
 */
async function randomChange(
	place: LoadedPlace,
	next: () => number,
	post: Post,
	last: Change | undefined,
	step: number,
): Promise<{ did: string; route: string; made: Answer | undefined } | undefined> {
	const { doc, index } = place;
	const whole = (span: number) => Math.floor(next() * span);
	const route = "/place/instance";
	const pick = next();
	if (pick < 0.5) {
		const edit = sceneEdit(doc, next, WRITTEN, (type, was, stored) =>
			randomValue(type, was, doc, next, stored),
		);
		if (!edit) return undefined;
		const made = await post("/place/property", {
			index: index.get(edit.inst),
			property: edit.stored,
			raw: { type: edit.type, value: encodeRaw(edit.value, (to) => index.get(to) ?? null) },
		});
		return { did: `set ${edit.inst.className}.${edit.stored}`, route: "/place/property", made };
	}
	const all = under(place);
	if (pick < 0.6) {
		const parts = all.filter((inst) => PARTS.has(inst.className) || inst.className === "Model");
		const items = Array.from(
			{ length: 1 + whole(6) },
			() => index.get(parts[whole(parts.length)]) as number,
		);
		const made = await post(route, {
			kind: "transform",
			items: [...new Set(items)],
			by: { position: [whole(9) - 4, whole(5), whole(9) - 4], rotation: IDENTITY },
		});
		return { did: "moved together", route, made };
	}
	if (pick < 0.72) {
		const parent = next() < 0.3 ? all[all.length - 1] : all[whole(all.length)];
		const className = ADDED[whole(ADDED.length)];
		const made = await post(route, {
			kind: "add",
			index: index.get(parent),
			className,
			name: next() < 0.5 ? className : `New${step}`,
		});
		return { did: `added a ${className} to a ${parent.className}`, route, made };
	}
	if (pick < 0.86) {
		// Never Workspace, which is last.
		const target = all[whole(all.length - 1)];
		const kind = next() < 0.55 ? "delete" : "duplicate";
		const made = await post(route, { kind, index: index.get(target), unlink: true });
		return { did: `${kind} a ${target.className}`, route, made };
	}
	if (!last) return undefined;
	return { did: `undid ${last.route}`, route: last.route, made: await post(last.route, last.body) };
}

describe("the scene a viewer is sent after each edit", () => {
	for (const [name, place] of Object.entries(PLACES))
		for (const seed of [1, 2])
			it(`is the scene built whole, and its changes those diffScene finds: ${name}, run ${seed}`, async () => {
				const counts = counted();
				const { post, view, loaded } = await open(place());
				const next = seeded(seed * 104729);
				await view("at first");
				counts.clear();
				let last: Change | undefined;
				let views = 0;
				let patches = 0;
				const kinds = new Map<string, number>();
				for (let step = 0; step < 260; step++) {
					const change = await randomChange(loaded(), next, post, last, step);
					if (!change?.made) continue;
					const { did, route, made } = change;
					kinds.set(did.split(" ")[0], (kinds.get(did.split(" ")[0]) ?? 0) + 1);
					// What undoes it, which undone again is the change made once more.
					last = !made.undo
						? undefined
						: route === "/place/property"
							? { route, body: { index: made.instance?.index, ...made.undo } }
							: { route, body: made.undo };
					// A viewer that is behind asks once for several changes.
					if (next() < 0.15) continue;
					const { patched } = await view(`run ${seed}, step ${step}: ${did}`);
					views++;
					if (patched) patches++;
				}
				// Every kind of change was made, most views were of a changed scene
				// rather than one built whole, and an XML place's are after an
				// instance change alone: its property writes are read back whole.
				for (const kind of ["set", "moved", "added", "delete", "duplicate", "undid"])
					expect(kinds.get(kind) ?? 0, kind).toBeGreaterThan(2);
				expect(views).toBeGreaterThan(120);
				expect(patches).toBeGreaterThan(30);
				if (name === "an XML place") expect(counts.after.mock.calls.length).toBeGreaterThan(20);
				else expect(counts.stepped()).toBeGreaterThan(views * 0.7);
			}, 120_000);

	it("is right after the last instance takes the referent of one deleted beside it", async () => {
		const counts = counted();
		const { post, view, named, loaded } = await open(rich());
		await view();
		const shapes = named("Shapes");
		for (const name of ["Twin", "Twin"]) {
			await post("/place/instance", { kind: "add", index: shapes, className: "Part", name });
			await view();
		}
		// Two parts alike but for where they are, the newest of the place.
		const twins = () =>
			loaded().order.filter((inst) => inst.name === "Twin" && inst.className === "Part");
		expect(twins()).toHaveLength(2);
		await post("/place/property", {
			index: loaded().index.get(twins()[1]),
			property: "CFrame",
			value: { position: [50, 60, 70] },
		});
		await view();
		const refs = twins().map((inst) => inst.ref);
		counts.clear();
		// The first of them deleted: the second is moved into its referent.
		await post("/place/instance", { kind: "delete", index: loaded().index.get(twins()[0]) });
		expect(twins()).toHaveLength(1);
		expect(twins()[0].ref).toBe(refs[0]);
		const { whole } = await view();
		expect(counts.after).toHaveBeenCalledTimes(1);
		expect(counts.whole).not.toHaveBeenCalled();
		const row = [...new Float32Array(whole.kinds.block.data)].join();
		expect(row).toContain("50,60,70");
	});

	/**
	 * A delete and its undo bring the place back to the very bytes, and stamp,
	 * the scene was kept at, but with a new instance in the deleted one's
	 * place: a change to it, unasked between, must still reach the scene. The
	 * final review of the combined branch found it did not (17 Dec 2026).
	 */
	it("is right for an instance put back at a stamp the scene was kept at", async () => {
		for (const make of ["add", "duplicate"] as const) {
			const { post, view, named, loaded } = await open(rich());
			await view();
			const first =
				make === "add"
					? await post("/place/instance", {
							kind: "add",
							index: named("Shapes"),
							className: "Part",
							name: "Back",
						})
					: await post("/place/instance", { kind: "duplicate", index: named("Shapes") });
			const made = loaded().order[(first as { index: number }).index];
			await view();
			// Undone and done again, no scene asked between: the stamp is the kept one's.
			const kept = loaded().stamp;
			const gone = (await post("/place/instance", {
				kind: "delete",
				index: loaded().index.get(made),
			})) as { undo: Record<string, unknown> };
			await post("/place/instance", gone.undo);
			expect(loaded().stamp).toBe(kept);
			const back = loaded().order.find((i) => i.ref === made.ref)!;
			expect(back).not.toBe(made);
			await post("/place/property", {
				index: loaded().index.get(back),
				property: back.className === "Part" ? "CFrame" : "WorldPivot",
				value: { position: [41, 42, 43] },
			});
			await view(`after ${make}, undo and redo`);
		}
	});

	it("is right for a viewer several changes behind, and one that asks twice", async () => {
		const counts = counted();
		const { set, view, session, loaded } = await open(rich());
		await view();
		counts.clear();
		await set("Hull", "Transparency", 0.5);
		await set("Wheel", "CFrame", { position: [1, 2, 3] });
		await set("Lamp", "Range", 20);
		// Back to what it was: the same place as one the viewer never saw.
		await set("Hull", "Transparency", 0);
		const { patched } = await view();
		expect(patched).toBe(true);
		expect(counts.edited).toHaveBeenCalledTimes(1);
		expect(counts.whole).not.toHaveBeenCalled();
		// Asked again, nothing is worked out, and nothing has changed.
		const stamp = loaded().stamp;
		const again = (await session.handle("GET", "/place/scene", {
			query: { stamp, since: stamp },
		})) as { patch?: boolean; changed?: number[]; fields?: object };
		expect(again.patch).toBe(true);
		expect(again.changed).toEqual([]);
		expect(again.fields).toEqual({});
		expect(counts.edited).toHaveBeenCalledTimes(1);
	});

	it("changes nothing for a change to what the scene does not read", async () => {
		const { post, view, loaded, session } = await open(rich());
		await view();
		const lighting = loaded().order.findIndex((inst) => inst.className === "Lighting");
		const since = loaded().stamp;
		await post("/place/property", { index: lighting, property: "Brightness", value: 0.5 });
		await view();
		const got = (await session.handle("GET", "/place/scene", {
			query: { stamp: loaded().stamp, since },
		})) as { patch?: boolean; changed?: number[]; fields?: object; lighting?: object };
		expect(got.changed).toEqual([]);
		expect(got.fields).toEqual({});
		expect(JSON.stringify(got.lighting)).toBe(JSON.stringify(readLighting(loaded().doc)));
	});
});

describe("the scene is built whole", () => {
	it("each time, for a place with a Highlight in it", async () => {
		const counts = counted();
		const { set, view } = await open(writeBinaryPlace(richPlace({ highlight: true })));
		const { whole } = await view();
		expect(whole.highlights).toHaveLength(1);
		for (const y of [9, 11]) {
			await set("Hull", "CFrame", { position: [0, y, 0] });
			expect((await view()).patched).toBe(true);
		}
		await set("Hull", "Transparency", 1);
		expect((await view()).whole.ghosts).toBeDefined();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole.mock.results.every((result) => result.value === undefined)).toBe(true);
	});

	it("after an instance is moved into another", async () => {
		const counts = counted();
		const { post, view, named } = await open(rich());
		await view();
		counts.clear();
		const made = await post("/place/instance", {
			kind: "move",
			index: named("Plank"),
			parent: named("Rig"),
		});
		expect(made).toBeDefined();
		await view();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(1);
		// And the change after it is to the scene kept then.
		await post("/place/property", {
			index: named("Plank"),
			property: "CFrame",
			value: { position: [3, 3, 3] },
		});
		await view();
		expect(counts.edited).toHaveBeenCalledTimes(1);
	});

	it("after a property write that reads the place back whole", async () => {
		const counts = counted();
		const { post, view, named, loaded } = await open(rich());
		await view();
		counts.clear();
		// A tag, where the place kept none for a part: every part is given the property.
		const doc = loaded().doc;
		expect(await post("/place/tag", { index: named("Hull"), tag: "Loot" })).toBeDefined();
		expect(loaded().doc).not.toBe(doc);
		expect(loaded().edit).toBeUndefined();
		await view();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(1);
	});

	it("after each property change to an XML place", async () => {
		const counts = counted();
		const { set, view, loaded } = await open(writeXmlPlace({ ...richPlace(), format: "xml" }));
		await view();
		counts.clear();
		await set("Hull", "CFrame", { position: [0, 30, 0] });
		expect(loaded().edit).toBeUndefined();
		expect((await view()).patched).toBe(true);
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(1);
	});

	it("after the file changes on disk, and after its edits are let go", async () => {
		const counts = counted();
		const { set, post, view, refresh, loaded } = await open(rich());
		await view();
		counts.clear();
		// Saved elsewhere: another place under the same name.
		const other = richPlace();
		const hull = other.instances.find((inst) => inst.name === "Hull") as RbxInstance;
		hull.props.set("CFrame", {
			type: "CFrame",
			value: { position: [0, 40, 0], rotation: IDENTITY },
		});
		await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(other));
		await refresh();
		expect(loaded().edit).toBeUndefined();
		await view();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(1);
		// An edit, not asked for, then let go: the file's place, read again.
		await set("Wheel", "Transparency", 0.5);
		const doc = loaded().doc;
		await post("/place/revert", {});
		await refresh();
		expect(loaded().doc).not.toBe(doc);
		await view();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(2);
	});

	it("after more changes than are noted, with none of them asked for", async () => {
		const counts = counted();
		const { set, view } = await open(rich());
		await view();
		counts.clear();
		// Never where it was: a change back to the place kept is that place again.
		for (let n = 0; n < 65; n++) await set("Wheel", "CFrame", { position: [n, 2.5, 0] });
		await view();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(1);
		// Sixty-four are noted: one fewer.
		for (let n = 0; n < 64; n++) await set("Wheel", "CFrame", { position: [n, 3, 0] });
		await view();
		expect(counts.edited).toHaveBeenCalledTimes(1);
		expect(counts.whole).toHaveBeenCalledTimes(1);
	});

	it("when changing the kept one fails, and the change after is to a scene kept again", async () => {
		const counts = counted();
		const { set, post, view, named } = await open(rich());
		await view();
		counts.clear();
		counts.edited.mockImplementationOnce(() => {
			throw new Error("half way");
		});
		await set("Hull", "CFrame", { position: [0, 12, 0] });
		await view();
		expect(counts.edited).toHaveBeenCalledTimes(1);
		expect(counts.whole).toHaveBeenCalledTimes(1);
		await set("Hull", "CFrame", { position: [0, 13, 0] });
		await view();
		expect(counts.edited).toHaveBeenCalledTimes(2);
		expect(counts.whole).toHaveBeenCalledTimes(1);
		// And where even keeping one fails: as it was built before any was kept.
		counts.after.mockImplementationOnce(() => {
			throw new Error("half way");
		});
		counts.whole.mockImplementationOnce(() => {
			throw new Error("not at all");
		});
		await post("/place/instance", { kind: "duplicate", index: named("Wheel") });
		await view();
		expect(counts.whole).toHaveBeenCalledTimes(2);
		await set("Hull", "CFrame", { position: [0, 14, 0] });
		await view();
		expect(counts.whole).toHaveBeenCalledTimes(3);
	});
});

describe("the scenes of a session, asked without its routes", () => {
	/** A session's place, and the scenes kept for it as a canary build keeps them. */
	async function scenes(checkEditsAfter?: number) {
		const opened = await open(rich());
		const { session } = opened;
		const ctx: ExtensionContext = {
			project: () => session.current as OpenProject,
			current: () => session.current,
			loadPlace: (project, file) => inside(session).loadPlace(project, file),
			...(checkEditsAfter === undefined ? {} : { checkEditsAfter }),
		};
		const kept = new PlaceScenes(ctx);
		const within = kept as unknown as { kept: object | null; pendingCheck: object | null };
		/** The check a canary build makes, once it has run. */
		const checked = async () => {
			await vi.waitFor(() => expect(within.pendingCheck).toBeNull());
			await new Promise((done) => setTimeout(done, 20));
		};
		return { ...opened, kept, within, checked };
	}

	it("build the scene whole for a change that was not made from the place kept", async () => {
		const counts = counted();
		const { kept, loaded, set } = await scenes();
		const first = loaded();
		kept.answer(first, "");
		await set("Hull", "CFrame", { position: [0, 20, 0] });
		const second = loaded();
		expect(second.edit).toMatchObject({ from: first.stamp, renamed: false });
		counts.clear();
		// The note of another place's change: a change of instances, then of properties.
		for (const edit of [
			{ from: "another", instances: "add" as const },
			{ from: "another", changed: [], renamed: false },
		]) {
			const place = { ...second, edit };
			const { scene, patch } = kept.answer(place, first.stamp);
			expect(patch).toBeDefined();
			expect(wire(scene)).toEqual(wire(wholeScene(place)));
			kept.answer({ ...first }, "");
		}
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(4);
	});

	it("CANARY ONLY: hold the kept scene to the place once edits pause, and say nothing of one that is right", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const counts = counted();
		const { kept, within, checked, loaded, set } = await scenes(0);
		kept.answer(loaded(), "");
		for (const y of [21, 22, 23]) {
			const since = loaded().stamp;
			await set("Hull", "CFrame", { position: [0, y, 0] });
			expect(kept.answer(loaded(), since).patch?.changed).toHaveLength(1);
		}
		expect(within.pendingCheck).not.toBeNull();
		await checked();
		expect(error).not.toHaveBeenCalled();
		expect(within.kept).not.toBeNull();
		expect(counts.edited).toHaveBeenCalledTimes(3);
	});

	it("CANARY ONLY: let a kept scene that is not the place's go, and build the next whole", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const counts = counted();
		const { kept, within, checked, loaded, set } = await scenes(0);
		kept.answer(loaded(), "");
		const since = loaded().stamp;
		// A change the kept scene does not make, and answers as made.
		counts.edited.mockImplementationOnce(() => ({
			changed: [],
			fields: {},
			kinds: wholeScene(loaded()).kinds,
			translucent: wholeScene(loaded()).translucent,
		}));
		await set("Hull", "CFrame", { position: [0, 25, 0] });
		const stale = kept.answer(loaded(), since);
		expect(wire(stale.scene)).not.toEqual(wire(wholeScene(loaded())));
		await checked();
		expect(error).toHaveBeenCalledTimes(1);
		expect(error.mock.calls[0][0]).toMatch(/scene kept for edits differs .* in kinds\.block/);
		expect(within.kept).toBeNull();
		// Asked again: whole, with no patch from the scene that was wrong.
		counts.clear();
		const right = kept.answer(loaded(), since);
		expect(right.patch).toBeUndefined();
		expect(wire(right.scene)).toEqual(wire(wholeScene(loaded())));
		expect(counts.whole).toHaveBeenCalledTimes(1);
	});

	it("CANARY ONLY: leave the check to the next scene where the place was edited meanwhile", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { kept, within, checked, loaded, set } = await scenes(0);
		kept.answer(loaded(), "");
		const since = loaded().stamp;
		await set("Hull", "CFrame", { position: [0, 26, 0] });
		kept.answer(loaded(), since);
		// Edited before the check runs: the document is no longer that scene's.
		await set("Hull", "CFrame", { position: [0, 27, 0] });
		await checked();
		expect(error).not.toHaveBeenCalled();
		expect(within.kept).not.toBeNull();
	});

	it("make no check in a build that is not a canary", async () => {
		const { kept, within, loaded, set } = await scenes();
		kept.answer(loaded(), "");
		const since = loaded().stamp;
		await set("Hull", "CFrame", { position: [0, 28, 0] });
		kept.answer(loaded(), since);
		expect(within.pendingCheck).toBeNull();
	});
});

describe("a session's own check and the scene's", () => {
	it("both run in a session that checks its edits, and find nothing", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { set, post, view, named } = await open(rich(), {
			checkPlaceEdits: true,
			checkPlaceEditsAfter: 0,
		});
		await view();
		await set("Hull", "CFrame", { position: [0, 31, 0] });
		await view();
		await post("/place/instance", { kind: "duplicate", index: named("Rig") });
		await view();
		await set("Glass", "Transparency", 0);
		await view();
		await new Promise((done) => setTimeout(done, 60));
		expect(error).not.toHaveBeenCalled();
		// And the change after is taken: the session found nothing either.
		expect(await set("Glass", "Transparency", 1)).toBeDefined();
		await view();
	});
});
