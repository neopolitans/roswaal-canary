/**
 * What the 3D view is sent after a change to the place's tree
 * (`sceneTree.ts`): the scene's changes under another outline, put into the
 * scene the view has by the app's own code, and held after each of many
 * changes, undos and redos to the scene built whole from the place.
 */

import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlaceOutline } from "../src/core/rbx/browse.js";
import type { RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { fromMessage, pack, toMessage } from "../src/core/wire.js";
import { type SceneAnswer, sceneOf } from "../src/extensions/placeEditor/app/sceneApi.js";
import { type Drawn, DrawnScenes } from "../src/extensions/placeEditor/app/sceneDrawn.js";
import { sceneFingerprint } from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { KeptScene } from "../src/extensions/placeEditor/core/sceneKeep.js";
import {
	applyTreePatch,
	listAfter,
	listChange,
	treePatch,
} from "../src/extensions/placeEditor/core/sceneTree.js";
import { HttpError } from "../src/server/errors.js";
import { ApiSession, type LoadedPlace } from "../src/server/routes.js";
import { randomValue, seeded, WRITTEN } from "./placeedits.js";
import { reading, richPlace, sceneEdit, wholeScene, workspaceOf } from "./sceneplaces.js";

const EXAMPLES = path.join(import.meta.dirname, "..", "examples");
const SQUARE = [1, 0, 0, 0, 1, 0, 0, 0, 1];

type Body = Record<string, unknown>;
type Answer = {
	stamp: string;
	outline?: PlaceOutline;
	index?: number;
	made?: number[];
	instance?: { index: number };
	undo?: Body;
	carried?: { scene: SceneAnswer; outline?: PlaceOutline };
};

/** An answer as it reaches the page. */
function wire<T>(answer: T): T {
	const { message, transfer } = toMessage(answer);
	return fromMessage(structuredClone(message, { transfer })) as T;
}

/** How many bytes an answer is on its way to the page. */
function bytesOf(answer: unknown): number {
	const { json, parts } = pack(answer);
	return (json?.length ?? 0) + parts.reduce((n, part) => n + part.length, 0);
}

/** A scene as plain data: rows as the words they are, sorted, and the rest as JSON has it. */
function plain(scene: PlaceScene): unknown {
	const { kinds, translucent, ghosts, ...rest } = scene;
	const rows = (sets: PlaceScene["kinds"] | undefined) =>
		sets &&
		SCENE_KINDS.map((kind) => {
			const { data, count } = sets[kind];
			expect(data.length).toBe(count * SCENE_STRIDE);
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			return Array.from({ length: count }, (_, i) =>
				words.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE).join(),
			).sort();
		});
	const { lighting: _, ...fields } = rest as typeof rest & { lighting?: unknown };
	return {
		rows: rows(kinds),
		translucent: rows(translucent),
		ghosts: rows(ghosts),
		...JSON.parse(JSON.stringify(fields)),
	};
}

let root = "";
afterEach(async () => {
	vi.restoreAllMocks();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** A session on `bytes`, and a page whose 3D view takes what each change's answer carries. */
async function open(bytes: Uint8Array | string) {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-tree-"));
	const file = typeof bytes === "string" ? "place.rbxlx" : "place.rbxl";
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, file), bytes);
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	const loaded = () => (session as unknown as { place: LoadedPlace }).place;
	let { stamp } = (await session.handle("GET", "/place")) as Answer;
	const scenes = new DrawnScenes(async () => undefined);
	/** The view asks for the place's scene itself, as it does when it finds itself behind. */
	const ask = async () => {
		const from = scenes.current;
		const got = (await session.handle("GET", "/place/scene", {
			query: { stamp, ...(from ? { since: from.stamp } : {}) },
		})) as SceneAnswer;
		const next: Drawn = {
			file,
			stamp,
			outline: loaded().outline,
			scene: sceneOf(wire(got), from ?? undefined),
		};
		await scenes.draw(from, next);
		return got;
	};
	await ask();
	/** One change; `lost`, its answer's scene never reaches the view. Undefined where the place refused it. */
	const post = async (route: string, body: Body, lost = false) => {
		const since = scenes.held() as string;
		let answer: Answer;
		try {
			answer = (await session.handle("POST", route, {
				body: { stamp, index: 0, ...body },
				query: { scene: since },
			})) as Answer;
		} catch (err) {
			if (err instanceof HttpError && err.status < 500) return undefined;
			throw err;
		}
		stamp = answer.stamp;
		if (answer.carried && !lost) {
			const { scene, outline } = wire(answer.carried);
			scenes.take({ stamp, since, scene, outline: answer.outline ?? outline });
			await scenes.settled();
		}
		return answer;
	};
	/** Holds the view's scene and outline to the place's, built from scratch. */
	const check = (where: string) => {
		const held = scenes.current as Drawn;
		expect(held.stamp, where).toBe(stamp);
		expect(held.outline, where).toEqual(loaded().outline);
		expect(plain(held.scene), where).toEqual(plain(wholeScene(loaded())));
	};
	const named = (name: string) => loaded().outline.nodes.findIndex((node) => node[1] === name);
	return { post, ask, check, named, loaded, scenes, instance: "/place/instance" };
}

/** What an add puts in the place, each read by some part of the scene, or kept apart from it. */
const ADDED = [
	"Part",
	"MeshPart",
	"Model",
	"Folder",
	"PointLight",
	"Decal",
	"ParticleEmitter",
	"Highlight",
	"SelectionBox",
	"BoxHandleAdornment",
	"ForceField",
	"SpecialMesh",
	"WeldConstraint",
];

/** One change to the tree or a property of it, picked by `next`: what it is, and its request. */
function randomChange(
	place: LoadedPlace,
	next: () => number,
	step: number,
): { did: string; route?: string; body: Body } | undefined {
	const under: RbxInstance[] = [];
	const visit = (inst: RbxInstance) => {
		for (const child of inst.children) {
			under.push(child);
			visit(child);
		}
	};
	const workspace = workspaceOf(place.doc) as RbxInstance;
	visit(workspace);
	const some = <T>(from: readonly T[]) => from[Math.floor(next() * from.length)];
	const at = (inst: RbxInstance) => place.index.get(inst) as number;
	const one = some(under);
	const several = (most: number, from = under) => [
		...new Set(Array.from({ length: 1 + Math.floor(next() * most) }, () => at(some(from)))),
	];
	const holders = under.filter((inst) => inst.className === "Model" || inst.className === "Folder");
	const pick = next();
	if (pick < 0.14) return { did: "duplicate", body: { kind: "duplicate", index: at(one) } };
	if (pick < 0.26) return { did: "delete", body: { kind: "delete", index: at(one), unlink: true } };
	if (pick < 0.36) {
		const className = next() < 0.5 ? "Model" : "Folder";
		return { did: "group", body: { kind: "group", items: several(5), className } };
	}
	if (pick < 0.44 && holders.length > 0)
		return { did: "ungroup", body: { kind: "ungroup", items: several(3, holders) } };
	if (pick < 0.52) {
		const places = Array.from({ length: 1 + Math.floor(next() * 6) }, (_, i) => ({
			position: [9 * (i + 1), 0, 0],
			rotation: SQUARE,
		}));
		return { did: "tile", body: { kind: "tile", name: `T${step}`, items: several(3), places } };
	}
	if (pick < 0.62) {
		const parent = next() < 0.2 ? workspace : some(under);
		const into = parent.children.length > 0 && next() < 0.5 ? some(parent.children) : undefined;
		return {
			did: "move",
			body: {
				kind: "move",
				index: at(one),
				parent: at(parent),
				...(into ? { before: at(into) } : {}),
			},
		};
	}
	if (pick < 0.72) {
		if (next() < 0.25)
			return { did: "style", body: { kind: "add", index: at(one), roswaal: "SketchbookStyle" } };
		const className = some(ADDED);
		const name = next() < 0.5 ? className : `A${step}`;
		return { did: "add", body: { kind: "add", index: at(one), className, name } };
	}
	if (pick < 0.77) {
		const tag = next() < 0.6 ? "SketchbookIgnore" : "Loot";
		return { did: "tag", route: "/place/tag", body: { index: at(one), tag } };
	}
	if (pick < 0.83)
		return {
			did: "rename",
			route: "/place/property",
			body: { index: at(one), property: "Name", value: `${some(["A", "m", "Z"])}${step}` },
		};
	const edit = sceneEdit(place.doc, next, WRITTEN, (type, was, stored) =>
		randomValue(type, was, place.doc, next, stored),
	);
	if (!edit || !/^(CFrame|Transparency|Locked|Enabled|Color3uint8|Material)$/.test(edit.stored))
		return undefined;
	const value = edit.stored === "CFrame" ? { position: [step, 3, -step] } : edit.value;
	return {
		did: "property",
		route: "/place/property",
		body: { index: at(edit.inst), property: edit.stored, value },
	};
}

type Done = { route: string; body: Body };

/** What puts a change back, or makes it again. */
function undoOf(route: string, { undo, instance }: Answer): Done | undefined {
	if (!undo) return undefined;
	return route === "/place/instance"
		? { route, body: undo }
		: { route: "/place/property", body: { index: instance?.index, ...undo } };
}

const PLACES: Record<string, { place: () => Uint8Array | string; steps: number }> = {
	"a place Roswaal wrote": { place: () => writeBinaryPlace(richPlace()), steps: 260 },
	"a place with Highlights": {
		place: () => writeBinaryPlace(richPlace({ highlight: true })),
		steps: 260,
	},
	"an XML place": { place: () => writeXmlPlace({ ...richPlace(), format: "xml" }), steps: 120 },
	"the place Studio saved": {
		place: () => new Uint8Array(readFileSync(path.join(EXAMPLES, "m103", "place.rbxl"))),
		steps: 160,
	},
	"the example place": {
		place: () => new Uint8Array(readFileSync(path.join(EXAMPLES, "cliffside-haven", "place.rbxl"))),
		steps: 110,
	},
};

describe("the scene a view holds after each change to the tree", () => {
	for (const [name, { place, steps }] of Object.entries(PLACES))
		for (const seed of [1, 2])
			it(`is the scene built whole, through changes, undos and redos: ${name}, run ${seed}`, async () => {
				const { post, ask, check, loaded, scenes, instance } = await open(place());
				const next = seeded(seed * 15485863);
				const undos: Done[] = [];
				const redos: Done[] = [];
				const patched = new Map<string, number>();
				let whole = 0;
				check("at first");
				for (let step = 0; step < steps; step++) {
					const pick = next();
					const back = pick < 0.25 ? undos : pick < 0.45 ? redos : undefined;
					let did: string;
					let route: string;
					let answer: Answer | undefined;
					// Now and then an answer's scene does not reach the view.
					const lost = next() < 0.1;
					if (back) {
						const last = back.pop();
						if (!last) continue;
						did = back === undos ? "undo" : "redo";
						route = last.route;
						answer = await post(route, last.body, lost);
						expect(answer, `run ${seed}, step ${step}: ${did}`).toBeDefined();
						const other = answer && undoOf(route, answer);
						if (other) (back === undos ? redos : undos).push(other);
						did += ` ${last.body.kind ?? "property"}`;
					} else {
						const change = randomChange(loaded(), next, step);
						if (!change) continue;
						did = change.did;
						route = change.route ?? instance;
						answer = await post(route, change.body, lost);
						if (!answer) continue;
						const undo = undoOf(route, answer);
						redos.length = 0;
						if (undo) undos.push(undo);
						else undos.length = 0;
					}
					const { carried } = answer as Answer;
					// Behind, the view asks, for one change or several, or takes them with the next answer.
					if (lost && next() < 0.5) continue;
					if (scenes.current?.stamp !== loaded().stamp) await ask();
					check(`run ${seed}, step ${step}: ${did}`);
					if (carried?.scene.patch) patched.set(did, (patched.get(did) ?? 0) + 1);
					else if (carried) whole++;
				}
				// Every kind of change was one of them, in the places small enough to make many.
				for (const did of name === "the example place"
					? []
					: ["duplicate", "delete", "group", "tile", "move", "undo arrange"])
					expect(patched.get(did) ?? 0, did).toBeGreaterThan(0);
				const said = [...patched].map(([did, n]) => `${did} ${n}`).join(", ");
				const sent = [...patched.values()].reduce((a, b) => a + b, 0);
				expect(sent, said).toBeGreaterThan(steps * 0.4);
				expect(whole, said).toBeLessThan(sent / 4);
			}, 240_000);
});

describe("an answer after a change to the tree", () => {
	it("is a small part of the scene, made, undone and made again, on the example place", async () => {
		const of = vi.spyOn(KeptScene, "of");
		const { post, check, named, loaded, scenes, instance } = await open(
			PLACES["the example place"].place(),
		);
		const all = bytesOf(scenes.current?.scene);
		of.mockClear();
		const { nodes, classes } = loaded().outline;
		const railing = nodes.findIndex(
			(n) => /^Railing.*Front/.test(n[1]) && classes[n[0]] === "Model",
		);
		const places = Array.from({ length: 50 }, (_, i) => ({
			position: [8 * (i + 1), 0, 0],
			rotation: SQUARE,
		}));
		for (const body of [
			{ kind: "duplicate", index: railing },
			{ kind: "delete", index: railing },
			{ kind: "group", items: [railing, named("House")], className: "Folder" },
			{ kind: "tile", name: "Row", items: [railing], places },
			{ kind: "move", index: railing, parent: named("Workspace") },
		]) {
			let sent: Body | undefined = body;
			for (const how of ["made", "undone", "again", "undone again"]) {
				const answer: Answer | undefined = await post(instance, sent as Body);
				const where = `${body.kind}, ${how}`;
				expect(answer?.carried?.scene.patch, where).toBe(true);
				// A tile's parts are 50 times a railing's.
				expect(bytesOf(answer?.carried), where).toBeLessThan(all / (body.kind === "tile" ? 5 : 20));
				check(where);
				sent = answer?.undo;
			}
		}
		// And the scene was never built from every instance again.
		expect(of).not.toHaveBeenCalled();
	}, 60_000);

	it("keeps the very lists the view had where no instance they name was numbered anew", async () => {
		const { post, named, scenes, instance } = await open(writeBinaryPlace(richPlace()));
		const lights = scenes.current?.scene.lights;
		expect(lights?.length).toBeGreaterThan(0);
		await post(instance, { kind: "duplicate", index: named("Plank") });
		expect(scenes.current?.scene.lights).toBe(lights);
	});

	it("leaves what the view keeps of where parts are for a group, and not for a part more", async () => {
		const { post, named, scenes, instance } = await open(PLACES["the example place"].place());
		const key = () => sceneFingerprint((scenes.current as Drawn).scene);
		const was = key();
		const house = named("House");
		expect(
			(await post(instance, { kind: "group", items: [house], className: "Folder" }))?.stamp,
		).toBe(scenes.current?.stamp);
		expect(key()).toBe(was);
		await post(instance, { kind: "duplicate", index: named("House") });
		expect(key()).not.toBe(was);
	});

	it("is of the scene the view has, after its last light, image and effect were put out", async () => {
		const { post, check, loaded, scenes, instance, named } = await open(
			writeBinaryPlace(richPlace()),
		);
		const out: [RegExp, string, unknown][] = [
			[/Light$|^ParticleEmitter$|^Beam$/, "Enabled", false],
			[/^(Decal|Texture)$/, "Transparency", 1],
		];
		for (const [classes, property, value] of out)
			for (let index = 0; index < loaded().order.length; index++)
				if (classes.test(loaded().order[index].className))
					await post("/place/property", { index, property, value });
		check("all out");
		const { lights, images, effects } = scenes.current?.scene as PlaceScene;
		expect([lights, images, effects]).toEqual([undefined, undefined, undefined]);
		await post(instance, { kind: "duplicate", index: named("Rig") });
		check("then a duplicate");
	});

	it("is let go by a view that does not hold the scene it is the changes of, which then asks", async () => {
		const { post, ask, check, named, loaded, scenes, instance } = await open(
			writeBinaryPlace(richPlace()),
		);
		const first = scenes.current as Drawn;
		const answer = (await post(
			instance,
			{ kind: "duplicate", index: named("Rig") },
			true,
		)) as Answer;
		expect(answer.carried?.scene.tree).toBeDefined();
		// The view has moved on, or back, to a version the answer is not of.
		scenes.current = { ...first, stamp: "place.rbxl:another" };
		scenes.take({
			stamp: answer.stamp,
			since: first.stamp,
			scene: answer.carried?.scene,
			outline: answer.outline,
		});
		await scenes.settled();
		expect(scenes.current.stamp).toBe("place.rbxl:another");
		// A version the host does not hold either: it is sent the scene whole.
		const got = await ask();
		expect(got.patch).toBeUndefined();
		check("asked");
		expect(scenes.current.stamp).toBe(loaded().stamp);
	});

	it("is the scene whole where most of it changed", async () => {
		const { post, check, loaded, instance } = await open(writeBinaryPlace(richPlace()));
		const workspace = loaded().order.indexOf(workspaceOf(loaded().doc) as RbxInstance);
		const items = loaded().outline.nodes.flatMap((n, i) => (n[2] === workspace ? [i] : []));
		// Each thing in Workspace nine times over: nearly every row is new.
		const places = Array.from({ length: 8 }, (_, i) => ({
			position: [90 * (i + 1), 0, 0],
			rotation: SQUARE,
		}));
		const folders = items.filter((i) => ["Model", "Folder"].includes(loaded().order[i].className));
		const made = await post(instance, { kind: "tile", name: "All", items: folders, places });
		expect(made?.carried?.scene).toBeDefined();
		expect(made?.carried?.scene.patch).toBeUndefined();
		check("tiled");
	});
});

describe("a scene's changes under another outline", () => {
	const refs = (doc: RbxDocument) => reading(doc).order.map((inst) => inst.ref);
	const refsOf = (doc: RbxDocument) => {
		doc.instances.forEach((inst, i) => {
			inst.ref = i;
		});
		return refs(doc);
	};

	it("leave out the last instances of an outline when those are the ones gone", () => {
		const doc = richPlace();
		const wasRefs = refsOf(doc);
		const was = wholeScene(reading(doc));
		const workspace = workspaceOf(doc) as RbxInstance;
		// Workspace last of all, so what is cut is the end of the outline.
		doc.roots.splice(0, doc.roots.length, workspace);
		const lone = refs(doc);
		const alone = wholeScene(reading(doc));
		workspace.children.pop();
		const nowRefs = refs(doc);
		const now = wholeScene(reading(doc));
		expect(nowRefs.length).toBeLessThan(lone.length);
		for (const [a, aRefs] of [
			[was, wasRefs],
			[alone, lone],
		] as const) {
			const patch = treePatch(a, aRefs, now, nowRefs);
			expect(patch).toBeDefined();
			if (patch) expect(plain(applyTreePatch(a, wire(patch)))).toEqual(plain(now));
		}
	});

	it("are right whatever instances the referents are said to be", () => {
		const doc = richPlace({ highlight: true });
		const wasRefs = refsOf(doc);
		const was = wholeScene(reading(doc));
		const copy = structuredClone(plain(was));
		const next = seeded(31);
		let made = 0;
		for (let round = 0; round < 60; round++) {
			// The same place, but which row is which instance's mostly or partly wrong.
			const wrong = [...wasRefs];
			for (let n = Math.floor(next() * 12); n > 0; n--) {
				const [a, b] = [0, 0].map(() => Math.floor(next() * wrong.length));
				[wrong[a], wrong[b]] = [wrong[b], wrong[a]];
				if (next() < 0.3) wrong[a] = undefined as never;
				if (next() < 0.3) wrong[b] = 100_000 + n;
			}
			const patch = treePatch(was, wasRefs, was, wrong);
			if (!patch) continue;
			made++;
			expect(plain(applyTreePatch(was, wire(patch))), `round ${round}`).toEqual(plain(was));
		}
		expect(made).toBeGreaterThan(30);
		// And the scene it was put into a copy of is as it was.
		expect(plain(was)).toEqual(copy);
	});

	it("say what is gone altogether: lights, images, meshes, highlights and the rest", () => {
		const doc = richPlace({ highlight: true });
		const workspace = workspaceOf(doc) as RbxInstance;
		// Enough beside them that the scene is not mostly what goes.
		const ball = doc.instances.find((inst) => inst.name === "Ball") as RbxInstance;
		for (let i = 0; i < 400; i++) {
			const more = { ...ball, parent: workspace };
			workspace.children.push(more);
			doc.instances.push(more);
		}
		const wasRefs = refsOf(doc);
		const was = wholeScene(reading(doc));
		const [first] = workspace.children.filter((c) => c.name === "Rig");
		workspace.children = workspace.children.filter((c) => !["Rig", "Unions"].includes(c.name));
		workspace.children = workspace.children.filter((c) => c.className !== "Highlight");
		for (const shapes of workspace.children)
			shapes.children = shapes.children.filter((c) => c.name === "Ball" || c.name === "Ramp");
		const now = wholeScene(reading(doc));
		expect(first).toBeDefined();
		for (const key of ["lights", "images", "meshes", "highlights", "unions", "effects"] as const) {
			expect(was[key], key).toBeDefined();
			expect(now[key], key).toBeUndefined();
		}
		const there = treePatch(was, wasRefs, now, refs(doc));
		const back = treePatch(now, refs(doc), was, wasRefs);
		for (const [from, patch, to] of [
			[was, there, now],
			[now, back, was],
		] as const)
			expect(patch && plain(applyTreePatch(from, wire(patch)))).toEqual(plain(to));
	});

	it("make any list of any other, and say nothing of two alike", () => {
		const next = seeded(17);
		for (let round = 0; round < 400; round++) {
			const stride = round % 2 ? 1 : 2;
			const list = () =>
				Array.from({ length: stride * Math.floor(next() * 12) }, () => Math.floor(next() * 9));
			const [was, now] = [list(), round % 5 ? list() : undefined];
			const change = listChange(was, now ?? [...was], stride);
			if (!now) expect(change).toBeUndefined();
			expect(change ? listAfter(was, change, stride) : was).toEqual(now ?? was);
		}
	});
});
