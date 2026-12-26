/**
 * What a viewer is sent by `GET /place/scene` after each edit, with the scene
 * kept between edits (`scenes.ts`, `sceneKeep.ts`): held to what it was sent
 * when the scene was built whole each time and `diffScene` found the changes.
 * Through the session, with the place written and read as an editor's is:
 * properties of every kind, tags, attributes and properties the place
 * lacked, parts moved together, instances added, deleted and duplicated, each
 * undone and redone, in binary and XML places and under Highlights; then each
 * kind of change the scene is built whole for, and the check a canary build
 * makes.
 *
 * And what an edit's own answer carries for the viewer, asked with `scene`:
 * held to what `GET /place/scene` answers at that point, and to the scene
 * built whole, as the viewer comes to hold it.
 */

import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlaceOutline } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { fromMessage, toMessage } from "../src/core/wire.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import {
	PARTS,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import {
	applyScenePatch,
	diffScene,
	type ScenePatch,
} from "../src/extensions/placeEditor/core/sceneDiff.js";
import { KeptScene } from "../src/extensions/placeEditor/core/sceneKeep.js";
import { applyTreePatch, type TreeChange } from "../src/extensions/placeEditor/core/sceneTree.js";
import { PLACE_EDITS, placeEditorRoutes } from "../src/extensions/placeEditor/server/routes.js";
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
	outline?: PlaceOutline;
	/** What the answer carries for the 3D view, asked with `scene`. */
	carried?: { scene: unknown; outline?: PlaceOutline };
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

/** Rows as the route sends them: each kind's own array, which the wire carries as binary. */
function encoded(from: PlaceScene["kinds"]) {
	const out: Record<string, { data: Float32Array; count: number }> = {};
	for (const kind of SCENE_KINDS) out[kind] = { data: from[kind].data, count: from[kind].count };
	return out;
}

type WireRows = Record<string, { data: Float32Array; count: number }>;
type WireScene = Record<string, unknown> & {
	patch?: true;
	changed?: number[];
	fields?: Record<string, unknown>;
	tree?: TreeChange;
	kinds: WireRows;
	translucent?: WireRows;
	ghosts?: WireRows | null;
};

/** Rows as sceneApi.ts decodes them. */
function decodedRows(from: WireRows | undefined): PlaceScene["kinds"] {
	const out = {} as PlaceScene["kinds"];
	for (const kind of SCENE_KINDS) {
		const { data, count } = from?.[kind] ?? { data: new Float32Array(0), count: 0 };
		out[kind] = { data, count };
	}
	return out;
}

/** What a viewer holds after an answer, as sceneApi.ts makes it: a patch applied, or the scene whole. */
function asViewer(got: WireScene, was: PlaceScene | null): PlaceScene {
	const { lighting: _l, patch: _p, changed: _c, fields: _f, tree, ghosts, ...rest } = got;
	if (got.patch && was) {
		const patch: ScenePatch = {
			changed: got.changed ?? [],
			fields: (got.fields ?? {}) as ScenePatch["fields"],
			kinds: decodedRows(got.kinds),
			translucent: decodedRows(got.translucent),
			...(ghosts === undefined ? {} : { ghosts: ghosts ? decodedRows(ghosts) : null }),
		};
		return tree ? applyTreePatch(was, { ...patch, tree }) : applyScenePatch(was, patch);
	}
	return {
		...(rest as unknown as PlaceScene),
		kinds: decodedRows(got.kinds),
		translucent: decodedRows(got.translucent),
		...(ghosts ? { ghosts: decodedRows(ghosts) } : {}),
	};
}

/** A scene as the viewer draws it, comparable: rows by id, the rest as JSON, highlights and ghosts included. */
function viewed(scene: PlaceScene | null): unknown {
	if (!scene) return null;
	const rows = (sets: PlaceScene["kinds"] | undefined) =>
		sets
			? SCENE_KINDS.map((kind) => {
					const { data, count } = sets[kind];
					const out: string[] = [];
					for (let i = 0; i < count; i++)
						out.push([...data.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE)].join(","));
					return out.sort();
				})
			: null;
	const { kinds, translucent, ghosts, ...rest } = scene;
	const fields = Object.fromEntries(
		Object.entries(rest)
			.filter(([, v]) => v !== undefined)
			.sort(([a], [b]) => a.localeCompare(b)),
	);
	return {
		rows: rows(kinds),
		translucent: rows(translucent),
		ghosts: rows(ghosts),
		fields: JSON.parse(JSON.stringify(fields)),
	};
}

/**
 * An answer as a viewer has it: what crosses to the page (`src/core/wire.ts`),
 * its JSON read and its rows arrays of their own. Each array as its values,
 * for a comparison that says which differ.
 */
const wire = (answer: unknown): unknown => {
	const { message, transfer } = toMessage(answer);
	return fromMessage(structuredClone(message, { transfer }));
};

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
 *
 * With `asks`, each change asks for the scene as the 3D view's changes do,
 * naming the version the viewer has, and `view` given the change's answer
 * holds what it carried to what the viewer would have been sent for asking.
 */
async function open(
	bytes: Uint8Array | string,
	hooks: ConstructorParameters<typeof ApiSession>[0] = {},
	asks = false,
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
	let held: PlaceScene | null = null;
	const loaded = () => inside(session).place as LoadedPlace;
	const post = async (route: string, body: object) => {
		const since = asks ? seen?.stamp : undefined;
		const made = await attempt(
			() =>
				session.handle("POST", route, {
					body: { stamp, ...body },
					...(since ? { query: { scene: since } } : {}),
				}) as Promise<Answer>,
		);
		if (made) stamp = made.stamp;
		return made;
	};
	/** The place read again, as after its file changed. */
	const refresh = async () => {
		stamp = ((await session.handle("GET", "/place")) as Answer).stamp;
	};
	const view = async (where = "", made?: Answer) => {
		const got = await session.handle("GET", "/place/scene", {
			query: { stamp, ...(seen ? { since: seen.stamp } : {}) },
		});
		const place = loaded();
		expect(place.stamp).toBe(stamp);
		// What the change's answer carried is what the viewer is sent for
		// asking, and the outline it then has is the place's.
		if (made?.carried) {
			expect(made.stamp).toBe(stamp);
			expect(wire(made.carried.scene), `${where}: carried`).toEqual(wire(got));
			const outline = made.outline ?? made.carried.outline ?? seen?.outline;
			expect(wire(outline), `${where}: the viewer's outline`).toEqual(wire(place.outline));
		}
		const whole = wholeScene(place);
		const lighting = readLighting(place.doc);
		const patched = seen !== null && JSON.stringify(seen.outline) === JSON.stringify(place.outline);
		if (patched && seen) {
			const patch = diffScene(seen.whole, whole);
			expect(wire(got), where).toEqual(
				wire({
					patch: true,
					changed: patch.changed,
					fields: Object.fromEntries(
						Object.entries(patch.fields).map(([key, value]) => [key, value ?? null]),
					),
					kinds: encoded(patch.kinds),
					translucent: encoded(patch.translucent),
					...(patch.ghosts === undefined
						? {}
						: { ghosts: patch.ghosts ? encoded(patch.ghosts) : null }),
					lighting,
				}),
			);
		} else if (!(got as WireScene).tree)
			expect(wire(got), where).toEqual(
				wire({
					...whole,
					kinds: encoded(whole.kinds),
					translucent: encoded(whole.translucent),
					...(whole.ghosts ? { ghosts: encoded(whole.ghosts) } : {}),
					lighting,
				}),
			);
		// Under another outline the changes are held to nothing but what they make.
		// What the viewer then holds, made from what it was sent, is the place's
		// scene built whole: highlights and the ghosts under them too.
		held = asViewer(wire(made?.carried ? made.carried.scene : got) as WireScene, held);
		expect(viewed(held), `${where}: the viewer's scene`).toEqual(viewed(whole));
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
	const rebound = vi.spyOn(KeptScene.prototype, "rebound");
	return {
		edited,
		renumbered,
		after,
		whole,
		rebound,
		stepped: () =>
			edited.mock.calls.length + renumbered.mock.calls.length + after.mock.calls.length,
		clear: () => {
			for (const spy of [edited, renumbered, after, whole, rebound]) spy.mockClear();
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
	"a place with Highlights": () => writeBinaryPlace(richPlace({ highlight: true })),
};

/** Properties a place Roswaal wrote keeps for none of a class, some of them read by the scene. */
const LACKED: [RegExp, string, unknown][] = [
	[/Part$/, "CanCollide", false],
	[/Part$/, "CanTouch", false],
	[/^(Spot|Surface|Point)Light$/, "Shadows", true],
	[/^Beam$/, "TextureSpeed", 3],
	[/^Beam$/, "LightEmission", 0.5],
	[/^Beam$/, "FaceCamera", true],
	[/^ParticleEmitter$/, "Brightness", 2],
	[/^ParticleEmitter$/, "EmissionDirection", 2],
	[/^Attachment$/, "Visible", true],
	[/^UnionOperation$/, "Locked", true],
];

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
	"Highlight",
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
	if (pick < 0.42) {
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
	const one = all[whole(all.length)];
	// Changes read back whole: their undo is a property's, as they are one.
	if (pick < 0.47) {
		const tag = `Tag${whole(3)}`;
		const made = await post("/place/tag", {
			index: index.get(one),
			tag,
			...(next() < 0.4 ? { remove: true } : {}),
		});
		return { did: `tagged a ${one.className}`, route: "/place/property", made };
	}
	if (pick < 0.52) {
		const name = `Attr${whole(3)}`;
		const how = next();
		const made = await post("/place/attribute", {
			index: index.get(one),
			name,
			...(how < 0.5 ? { add: "number" } : how < 0.8 ? { value: whole(100) } : { remove: true }),
		});
		return { did: `attributed a ${one.className}`, route: "/place/property", made };
	}
	if (pick < 0.56) {
		const [, property, value] = LACKED[whole(LACKED.length)];
		const fits = all.filter(
			(inst) =>
				LACKED.some(([cls, stored]) => stored === property && cls.test(inst.className)) &&
				!inst.props.has(property),
		);
		if (fits.length === 0) return undefined;
		const inst = fits[whole(fits.length)];
		const made = await post("/place/property", { index: index.get(inst), property, value });
		return { did: `gave ${inst.className}.${property}`, route: "/place/property", made };
	}
	if (pick < 0.64) {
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
	if (pick < 0.75) {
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
	if (pick < 0.88) {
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
	/** Whether any run met a Highlight over a part unseen. */
	let seenLit = false;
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
				let lit = false;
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
					const { patched, whole } = await view(`run ${seed}, step ${step}: ${did}`);
					views++;
					if (patched) patches++;
					if (whole.highlights && whole.ghosts) lit = true;
				}
				// Every kind of change was made, and most views were of a changed
				// scene rather than one built whole. An XML place's writes are all
				// read back whole, and a viewer two of those behind has one built.
				for (const kind of [
					...["set", "tagged", "attributed", "moved", "added", "delete", "duplicate", "undid"],
					...(name.startsWith("a") ? ["gave"] : []),
				])
					expect(kinds.get(kind) ?? 0, kind).toBeGreaterThan(name.startsWith("a") ? 1 : 2);
				expect(views).toBeGreaterThan(120);
				expect(patches).toBeGreaterThan(30);
				expect(counts.after.mock.calls.length).toBeGreaterThan(15);
				expect(counts.rebound.mock.calls.length).toBeGreaterThan(name === "an XML place" ? 60 : 8);
				expect(counts.rebound.mock.results.every((result) => result.value === true)).toBe(true);
				expect(
					counts.edited.mock.calls.length + counts.renumbered.mock.calls.length,
				).toBeGreaterThan(views * (name === "an XML place" ? 0.4 : 0.5));
				seenLit ||= lit;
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

	it("met Highlights over unseen parts in those runs", () => {
		expect(seenLit).toBe(true);
	});

	it("is changed, not built whole, in a place with Highlights: under one, beside one, and for one", async () => {
		const counts = counted();
		const { set, post, view, named } = await open(writeBinaryPlace(richPlace({ highlight: true })));
		expect((await view()).whole.highlights).toHaveLength(2);
		counts.clear();
		// A part under one, a part under none, and a Highlight itself.
		await set("Hull", "CFrame", { position: [0, 9, 0] });
		expect((await view()).patched).toBe(true);
		await set("Ball", "Transparency", 0.5);
		await view();
		await set("Hull", "Transparency", 1);
		expect((await view()).whole.ghosts?.block.count).toBe(1);
		await set("Off", "Enabled", true);
		const on = await view();
		expect(on.whole.highlights).toHaveLength(3);
		expect(on.whole.ghosts?.block.count).toBe(2);
		// A part with nothing in it, unseen under the same one: a ghost too.
		await set("Ball", "Transparency", 1);
		expect((await view()).whole.ghosts?.ball.count).toBe(1);
		expect(counts.edited).toHaveBeenCalledTimes(5);
		// That Highlight deleted, and put back: the parts under it were ghosts, and are again.
		const off = await post("/place/instance", { kind: "delete", index: named("Off") });
		const gone = (await view()).whole;
		expect([gone.ghosts?.block.count, gone.ghosts?.ball.count]).toEqual([1, 0]);
		await post("/place/instance", off?.undo as object);
		const back = (await view()).whole;
		expect([back.ghosts?.block.count, back.ghosts?.ball.count]).toEqual([2, 1]);
		// And one added over the folder they are in, in its place.
		await post("/place/instance", { kind: "delete", index: named("Off") });
		await view();
		await post("/place/instance", {
			kind: "add",
			index: named("Shapes"),
			className: "Highlight",
			name: "New",
		});
		const added = (await view()).whole;
		expect(added.highlights).toHaveLength(3);
		expect([added.ghosts?.block.count, added.ghosts?.ball.count]).toEqual([2, 1]);
		expect(counts.after).toHaveBeenCalledTimes(4);
		expect(counts.whole).not.toHaveBeenCalled();
	});

	it("is changed, not built whole, after a tag, an attribute, and a property the place lacked", async () => {
		const counts = counted();
		const { post, view, named, loaded } = await open(rich());
		await view();
		counts.clear();
		const noted = () => loaded().edit as unknown as { changed: RbxInstance[]; reread?: true };
		/** One change, which reads the place back whole or does not, and the scene after it. */
		const change = async (route: string, body: object, whole: boolean) => {
			const doc = loaded().doc;
			expect(await post(route, body)).toBeDefined();
			expect(loaded().doc === doc).toBe(!whole);
			expect(noted().reread).toBe(whole ? true : undefined);
			expect((await view()).patched).toBe(true);
		};
		// A tag where the place kept none for the class: every Decal is given
		// the property, empty, which is what one without it has. One is noted.
		await change("/place/tag", { index: named("Badge"), tag: "Loot" }, true);
		expect(noted().changed.map((inst) => inst.name)).toEqual(["Badge"]);
		// One more, now a shared string written over another.
		await change("/place/tag", { index: named("Badge"), tag: "Heavy" }, true);
		// An attribute where the place kept none for the class, then its value: a string in place.
		await change("/place/attribute", { index: named("Lamp"), name: "Speed", add: "number" }, true);
		await change("/place/attribute", { index: named("Lamp"), name: "Speed", value: 4 }, false);
		// A property no part had: every part is given Studio's own, and every part is noted.
		await change(
			"/place/property",
			{ index: named("Ball"), property: "CanCollide", value: false },
			true,
		);
		const parts = loaded().order.filter((inst) => inst.className === "Part").length;
		expect(noted().changed).toHaveLength(parts);
		expect(counts.rebound).toHaveBeenCalledTimes(4);
		expect(counts.edited).toHaveBeenCalledTimes(5);
		expect(counts.whole).not.toHaveBeenCalled();
	});

	it("is right where a property given to one instance gives every other of its class a default the scene read otherwise", async () => {
		// Two SpotLights with no Range: the scene takes 8, and Studio's own is 16.
		const doc = richPlace();
		const spot = doc.instances.find((inst) => inst.name === "Spot") as RbxInstance;
		const lamp = doc.instances.find((inst) => inst.name === "Lamp") as RbxInstance;
		spot.props.delete("Range");
		const other: RbxInstance = { ...spot, name: "Spot2", props: new Map(spot.props), children: [] };
		other.props.set("Name", { type: "String", value: new TextEncoder().encode("Spot2") });
		other.parent = lamp.parent;
		lamp.parent?.children.push(other);
		doc.instances.push(other);
		const counts = counted();
		const { post, view, named } = await open(writeBinaryPlace(doc));
		const before = (await view()).whole.lights as number[];
		counts.clear();
		expect(
			await post("/place/property", { index: named("Spot"), property: "Range", value: 30 }),
		).toBeDefined();
		const after = (await view()).whole.lights as number[];
		// Both lights' ranges are other than they were: the one set, and the one given 16.
		const ranges = (lights: number[]) =>
			lights.filter((_, i) => i % 20 === 3).sort((a, b) => a - b);
		expect(ranges(before)).toEqual([8, 8, 12, 12]);
		expect(ranges(after)).toEqual([12, 12, 16, 30]);
		expect(counts.edited).toHaveBeenCalledTimes(1);
		expect(counts.whole).not.toHaveBeenCalled();
	});

	it("is changed, not built whole, after each change to an XML place, a rename among them", async () => {
		const counts = counted();
		const { set, view, loaded } = await open(writeXmlPlace({ ...richPlace(), format: "xml" }));
		await view();
		counts.clear();
		await set("Hull", "CFrame", { position: [0, 30, 0] });
		expect(loaded().edit).toMatchObject({ reread: true, renamed: false });
		expect((await view()).patched).toBe(true);
		await set("Glass", "Transparency", 0);
		expect((await view()).patched).toBe(true);
		await set("Wheel", "Name", "Axle");
		expect(loaded().edit).toMatchObject({ reread: true, renamed: true });
		expect((await view()).patched).toBe(false);
		expect(counts.rebound).toHaveBeenCalledTimes(3);
		expect(counts.edited).toHaveBeenCalledTimes(2);
		expect(counts.renumbered).toHaveBeenCalledTimes(1);
		expect(counts.whole).not.toHaveBeenCalled();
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

	it("is right for an instance put back at a stamp the scene was kept at, then written to and read back whole", async () => {
		for (const last of [true, false]) {
			const counts = counted();
			const { post, view, named, loaded } = await open(rich());
			await view();
			// The newest instance of the place, or one with others made after it:
			// put back, the first has the referent it had, and the second another.
			const first = (await post("/place/instance", {
				kind: "add",
				index: named("Shapes"),
				className: "Part",
				name: "Back",
			})) as { index: number };
			const made = loaded().order[first.index];
			if (!last)
				await post("/place/instance", {
					kind: "add",
					index: named("Shapes"),
					className: "Part",
					name: "Later",
				});
			await view();
			const kept = loaded().stamp;
			const gone = (await post("/place/instance", {
				kind: "delete",
				index: loaded().index.get(made),
			})) as { undo: Record<string, unknown> };
			await post("/place/instance", gone.undo);
			// The very place the scene was kept at, where the referent is the same.
			expect(loaded().stamp === kept).toBe(last);
			const back = () => loaded().order.find((inst) => inst.name === "Back") as RbxInstance;
			expect(back()).not.toBe(made);
			expect(back().ref === made.ref).toBe(last);
			counts.clear();
			// A tag: every instance is another object, the one put back among them.
			await post("/place/tag", { index: loaded().index.get(back()), tag: "Again" });
			expect(loaded().edit).toMatchObject({ reread: true, from: loaded().edit?.from });
			expect(loaded().edit?.from === kept).toBe(last);
			await view(`a tag, ${last ? "the last" : "not the last"}`);
			expect(counts.rebound).toHaveBeenCalledTimes(last ? 1 : 0);
			// Then moved: the scene has it where it now is.
			await post("/place/property", {
				index: loaded().index.get(back()),
				property: "CFrame",
				value: { position: [41, 42, 43] },
			});
			const { whole } = await view(`moved, ${last ? "the last" : "not the last"}`);
			expect([...new Float32Array(whole.kinds.block.data)].join()).toContain("41,42,43");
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

describe("the scene an edit's answer carries", () => {
	for (const [name, place] of Object.entries(PLACES))
		it(`is what the viewer would be sent for asking, and leaves it the scene built whole: ${name}`, async () => {
			const { post, view, loaded } = await open(place(), {}, true);
			const next = seeded(7 * 104729);
			await view("at first");
			let last: Change | undefined;
			let carried = 0;
			let patches = 0;
			let outlines = 0;
			let behind = 0;
			const kinds = new Map<string, number>();
			for (let step = 0; step < 220; step++) {
				const change = await randomChange(loaded(), next, post, last, step);
				if (!change?.made) continue;
				const { did, route, made } = change;
				last = !made.undo
					? undefined
					: route === "/place/property"
						? { route, body: { index: made.instance?.index, ...made.undo } }
						: { route, body: made.undo };
				// A viewer that could not use one answer asks with the next change
				// for all that changed since the scene it holds.
				if (next() < 0.12) {
					behind++;
					continue;
				}
				if (made.carried) {
					carried++;
					kinds.set(did.split(" ")[0], (kinds.get(did.split(" ")[0]) ?? 0) + 1);
					if (made.carried.outline) outlines++;
				}
				const { patched } = await view(`step ${step}: ${did}`, made);
				if (patched && made.carried) patches++;
			}
			// Every kind of change carried its scene, most as what changed.
			for (const kind of ["set", "tagged", "attributed", "moved", "added", "delete", "duplicate"])
				expect(kinds.get(kind) ?? 0, kind).toBeGreaterThan(0);
			expect(carried).toBeGreaterThan(120);
			expect(patches).toBeGreaterThan(30);
			expect(behind).toBeGreaterThan(5);
			// A rename is the one change whose answer has no outline of its own.
			expect(outlines).toBeGreaterThan(0);
		}, 120_000);

	it("is there only when asked for, and beside an answer otherwise as it was", async () => {
		const { session, set, loaded, view } = await open(rich(), {}, true);
		// Nothing viewed yet, so nothing asked: the answer is the change's alone.
		const plain = await set("Hull", "Transparency", 0.25);
		expect(plain && "carried" in plain).toBe(false);
		await view();
		const since = loaded().stamp;
		const asked = (await set("Hull", "Transparency", 0.5)) as Answer;
		expect(Object.keys(asked).sort()).toEqual([...Object.keys(plain as object), "carried"].sort());
		expect((asked.carried?.scene as { patch?: boolean }).patch).toBe(true);
		// The outline is as it was: not sent again.
		expect(asked.carried && "outline" in asked.carried).toBe(false);
		await view("asked", asked);
		// The same version named: there is nothing to draw, and nothing is carried.
		const same = (await session.handle("POST", "/place/property", {
			body: {
				stamp: loaded().stamp,
				index: loaded().order.findIndex((inst) => inst.name === "Hull"),
				property: "Transparency",
				value: 0.5,
			},
			query: { scene: loaded().stamp },
		})) as Answer;
		expect(same.stamp).toBe(asked.stamp);
		expect("carried" in same).toBe(false);
		expect(since).not.toBe(asked.stamp);
	});

	it("has the outline after a rename, and is the scene whole for a version not held", async () => {
		const { session, set, post, named, loaded, view } = await open(rich(), {}, true);
		await view();
		const renamed = (await set("Hull", "Name", "Keel")) as Answer;
		expect((renamed.carried?.scene as WireScene).tree).toBeDefined();
		expect(wire(renamed.carried?.outline)).toEqual(wire(loaded().outline));
		await view("renamed", renamed);
		// A change to the tree answers with the outline itself: not carried twice.
		const added = (await post("/place/instance", {
			kind: "add",
			index: named("Shapes"),
			className: "Part",
			name: "Spar",
		})) as Answer;
		expect(added.outline).toBeDefined();
		expect(added.carried && "outline" in added.carried).toBe(false);
		await view("added", added);
		// A version this session never held a scene of: whole, as a viewer asking would be sent.
		const unknown = (await session.handle("POST", "/place/property", {
			body: { stamp: loaded().stamp, index: named("Keel"), property: "Transparency", value: 0.75 },
			query: { scene: "place.rbxl:never" },
		})) as Answer;
		const got = await session.handle("GET", "/place/scene", {
			query: { stamp: unknown.stamp, since: "place.rbxl:never" },
		});
		expect((unknown.carried?.scene as { patch?: boolean }).patch).toBeUndefined();
		expect(wire(unknown.carried?.scene)).toEqual(wire(got));
		expect(wire(unknown.carried?.outline)).toEqual(wire(loaded().outline));
	});

	it("is added to every route that changes the place, and never fails the change", async () => {
		const { session, loaded } = await open(rich());
		const place = loaded();
		const ctx: ExtensionContext = {
			project: () => session.current as OpenProject,
			current: () => session.current,
			placeFile: async () => place.file,
			loadPlace: async () => place,
			placeAt: (_project, stamp) => (stamp === place.stamp ? place : null),
		};
		const asked: string[] = [];
		const core = Object.fromEntries(
			[...PLACE_EDITS, "POST /place/save", "GET /place"].map((route) => [
				route,
				async () => {
					asked.push(route);
					return { stamp: place.stamp, route };
				},
			]),
		);
		const routes = placeEditorRoutes(ctx, {}, core);
		// Its own routes, and the session's that change the place: no others.
		expect(
			Object.keys(routes)
				.filter((route) => route in core)
				.sort(),
		).toEqual([...PLACE_EDITS].sort());
		for (const route of PLACE_EDITS) {
			const answer = (await routes[route]({ query: { scene: "place.rbxl:before" } })) as Answer & {
				route: string;
			};
			expect(answer.route).toBe(route);
			expect(answer.carried?.scene, route).toBeDefined();
			// Not asked: the session's answer, the very object.
			const plain = await routes[route]({});
			expect("carried" in (plain as object)).toBe(false);
		}
		expect(asked).toEqual(PLACE_EDITS.flatMap((route) => [route, route]));

		// A change refused is refused as it was, and nothing is asked of the scene.
		const loads = vi.fn((_project: OpenProject, stamp: string) =>
			stamp === place.stamp ? place : null,
		);
		const refusing = placeEditorRoutes(
			{ ...ctx, placeAt: loads },
			{},
			{
				"POST /place/property": async () => {
					throw new HttpError(409, "The place file has changed. Reload it.");
				},
				// An answer that names no version, and one of a version the place has left.
				"POST /place/tag": async () => ({ ok: true }),
				"POST /place/attribute": async () => ({ stamp: "place.rbxl:gone" }),
			},
		);
		await expect(
			refusing["POST /place/property"]({ query: { scene: "place.rbxl:before" } }),
		).rejects.toThrow("The place file has changed");
		expect(loads).not.toHaveBeenCalled();
		const query = { scene: "place.rbxl:before" };
		expect(await refusing["POST /place/tag"]({ query })).toEqual({ ok: true });
		expect(await refusing["POST /place/attribute"]({ query })).toEqual({
			stamp: "place.rbxl:gone",
		});

		// A scene that cannot be made leaves the answer as the change gave it.
		const failing = placeEditorRoutes(
			{
				...ctx,
				placeAt: () => {
					throw new Error("unreadable");
				},
			},
			{},
			{ "POST /place/tag": async () => ({ stamp: place.stamp }) },
		);
		expect(await failing["POST /place/tag"]({ query })).toEqual({ stamp: place.stamp });
	});
});

describe("the scene is changed, not built whole", () => {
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
		expect(counts.after).toHaveBeenCalledTimes(1);
		expect(counts.whole).not.toHaveBeenCalled();
		// And the change after it is to the scene kept then.
		await post("/place/property", {
			index: named("Plank"),
			property: "CFrame",
			value: { position: [3, 3, 3] },
		});
		await view();
		expect(counts.edited).toHaveBeenCalledTimes(1);
	});
});

describe("the scene is built whole", () => {
	it("after two writes that read the place back whole, with no scene asked for between", async () => {
		const counts = counted();
		const { post, view, named } = await open(rich());
		await view();
		counts.clear();
		await post("/place/tag", { index: named("Hull"), tag: "Loot" });
		await post("/place/tag", { index: named("Hull"), tag: "Heavy" });
		await view();
		expect(counts.stepped()).toBe(0);
		expect(counts.whole).toHaveBeenCalledTimes(1);
		// One of them, then a change kept in the document it read: taken together.
		await post("/place/tag", { index: named("Wheel"), tag: "Round" });
		await post("/place/property", {
			index: named("Wheel"),
			property: "CFrame",
			value: { position: [7, 7, 7] },
		});
		expect((await view()).patched).toBe(true);
		expect(counts.rebound).toHaveBeenCalledTimes(1);
		expect(counts.edited).toHaveBeenCalledTimes(1);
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
			placeFile: async () => "place.rbxl",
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

	it("build the scene whole for a place read back whole that is not the same instances in the same places", async () => {
		const counts = counted();
		const { kept, loaded, post, named } = await scenes();
		const first = loaded();
		kept.answer(first, "");
		// Another place altogether, said to be the first with a property written.
		await post("/place/instance", { kind: "duplicate", index: named("Wheel") });
		const second = loaded();
		counts.clear();
		const place = {
			...second,
			edit: { from: first.stamp, changed: [], renamed: false, reread: true as const },
		};
		const { scene, patch } = kept.answer(place, first.stamp);
		expect(patch).toBeUndefined();
		expect(counts.rebound).toHaveBeenCalledTimes(1);
		expect(counts.rebound.mock.results[0].value).toBe(false);
		expect(counts.edited).not.toHaveBeenCalled();
		expect(counts.whole).toHaveBeenCalledTimes(1);
		expect(wire(scene)).toEqual(wire(wholeScene(place)));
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

describe("the kept scene let go with its place", () => {
	/** The scenes kept for a session's place, told when the session's place changes. */
	async function watched() {
		const opened = await open(rich());
		const { session } = opened;
		const watchers = (session as unknown as { placeWatchers: Set<(p: LoadedPlace | null) => void> })
			.placeWatchers;
		const ctx: ExtensionContext = {
			project: () => session.current as OpenProject,
			current: () => session.current,
			placeFile: async () => "place.rbxl",
			loadPlace: (project, file) => inside(session).loadPlace(project, file),
			watchPlace: (watch) => watchers.add(watch),
		};
		const kept = new PlaceScenes(ctx);
		const within = kept as unknown as { kept: object | null; held: Map<string, unknown> };
		return { ...opened, kept, within };
	}

	it("is kept through an edit, which lets go of the place for a moment", async () => {
		const counts = counted();
		const { kept, within, loaded, set } = await watched();
		const first = loaded();
		kept.answer(first, "");
		await set("Hull", "CFrame", { position: [0, 20, 0] });
		await new Promise((done) => setTimeout(done, 20));
		expect(within.kept).not.toBeNull();
		counts.clear();
		const { patch } = kept.answer(loaded(), first.stamp);
		expect(patch).toBeDefined();
		expect(counts.stepped()).toBe(1);
		expect(counts.whole).not.toHaveBeenCalled();
	});

	it("is let go when the place is read again without a note, as after a revert", async () => {
		const { session, kept, within, loaded, set, refresh } = await watched();
		kept.answer(loaded(), "");
		await set("Hull", "CFrame", { position: [0, 20, 0] });
		await session.handle("POST", "/place/revert", { body: {} });
		await refresh();
		expect(loaded().edit).toBeUndefined();
		await vi.waitFor(() => expect(within.kept).toBeNull());
	});

	it("is let go when another project is opened, and so are its scenes held for since", async () => {
		const { session, kept, within, loaded } = await watched();
		kept.answer(loaded(), "");
		expect(within.held.size).toBe(1);
		const other = await mkdtemp(path.join(os.tmpdir(), "roswaal-scene-other-"));
		try {
			await writeFile(path.join(other, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await mkdir(path.join(other, ".roswaal"), { recursive: true });
			await session.openAt(other);
			expect(inside(session).place).toBeNull();
			expect(within.kept).toBeNull();
			expect(within.held.size).toBe(0);
		} finally {
			await rm(other, { recursive: true, force: true });
		}
	});
});
