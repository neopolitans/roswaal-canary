/**
 * An undo or redo of any change the host sends as what changed, shown in the
 * 3D view before its answer (`sceneSteps.ts`, `placeVersions.ts`,
 * `ViewportController.showStep`): the session, the queue, the scenes held and
 * the controller together. What is shown ahead is what the host then says,
 * and what stands once nothing waits is the place's scene built whole.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EMPTY, type PlaceStep, setHistory } from "../src/app/placeHistory.js";
import {
	onPlaceServer,
	placeQueueBusy,
	placeSettled,
	queueChange,
	queueStep,
	setPlacePredictor,
	stepWaits,
} from "../src/app/placeQueue.js";
import { joinVersions, newVersion, sameVersion } from "../src/app/placeVersions.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { type SceneAnswer, sceneOf } from "../src/extensions/placeEditor/app/sceneApi.js";
import { DrawnScenes } from "../src/extensions/placeEditor/app/sceneDrawn.js";
import {
	ViewportController,
	type ViewportPlace,
} from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { SCENE_FIELDS } from "../src/extensions/placeEditor/core/sceneDiff.js";
import { ApiSession } from "../src/server/routes.js";
import { richPlace } from "./sceneplaces.js";

let root = "";
let close: (() => void)[] = [];
afterEach(async () => {
	for (const each of close.splice(0)) each();
	vi.unstubAllGlobals();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** A scene with its rows in order of their ids: how they are listed is no part of the picture. */
function picture(scene: PlaceScene) {
	const rows = (sets: PlaceScene["kinds"] | undefined) =>
		sets &&
		SCENE_KINDS.map((k) => {
			const { data, count } = sets[k];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			const out: string[] = [];
			for (let i = 0; i < count; i++)
				out.push(
					[...words.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE)]
						.map((w) => w.toString(36))
						.join(" "),
				);
			return out.sort();
		});
	const fields = Object.fromEntries(
		SCENE_FIELDS.flatMap((key) => {
			const value = JSON.parse(JSON.stringify(scene[key] ?? null));
			return value === null ? [] : [[key, value]];
		}),
	);
	return {
		kinds: rows(scene.kinds),
		translucent: rows(scene.translucent),
		ghosts: rows(scene.ghosts),
		fields,
	};
}

/** The editor on `bytes`: its session, the scenes held, a controller with a view that draws nothing, and the queue. */
async function editor(bytes: Uint8Array, together = false) {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-steps-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), bytes);
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	const project = root;
	setHistory(project, EMPTY);
	type Tree = { stamp: string; file: string; outline: PlaceOutline };
	const tree = (await session.handle("GET", "/place")) as Tree;

	const scenes = new DrawnScenes(async () => undefined);
	const controller = new ViewportController(() => undefined);
	const inside = controller as unknown as {
		view: unknown;
		place: ViewportPlace;
		ahead: boolean;
		loadLooks: () => void;
		loadImages: () => void;
		loadSky: () => void;
		loadMeshes: () => void;
		loadSunImage: () => void;
		showTerrain: () => void;
		loadUnions: () => void;
	};
	const setScene = vi.fn((_scene: PlaceScene) => undefined);
	const own: Record<string, unknown> = {
		setScene,
		moveRows: () => true,
		deviceFacts: () => ({ gpu: "none" }),
	};
	inside.view = new Proxy(own, {
		get: (target, name) =>
			typeof name === "string" && name in target ? target[name] : () => undefined,
		has: () => true,
	});
	for (const load of [
		"loadLooks",
		"loadImages",
		"loadSky",
		"loadMeshes",
		"loadSunImage",
		"showTerrain",
		"loadUnions",
	] as const)
		inside[load] = () => undefined;
	controller.sceneSteps = scenes.steps;
	const landed: boolean[] = [];
	scenes.show = (next, from, asShown) => {
		const place = { ...next.scene, outline: next.outline, stamp: next.stamp } as ViewportPlace;
		landed.push(asShown);
		if (from) controller.updatePlace(place, asShown);
		else controller.setPlace(place);
	};
	scenes.waits = () => placeQueueBusy(project);
	close.push(
		onPlaceServer((event) => {
			if (event.project === project && event.kind === "settled")
				void scenes.settled().then(() => {
					if (!placeQueueBusy(project) && !scenes.showCurrent()) controller.showHost();
				});
		}),
	);
	setPlacePredictor({
		show: () => null,
		back: () => null,
		step: (versions) => controller.showStep(versions),
	});
	close.push(() => setPlacePredictor(null));

	const whole = async () =>
		(await session.handle("GET", "/place/scene", {
			query: { stamp: scenes.current?.stamp ?? tree.stamp },
		})) as SceneAnswer;
	await scenes.draw(null, {
		file: tree.file,
		stamp: tree.stamp,
		scene: sceneOf(await whole()),
		outline: tree.outline,
	});

	type Made = {
		stamp: string;
		outline?: PlaceOutline;
		undo?: Record<string, unknown>;
		instance?: { index: number };
		carried?: { scene: unknown; outline?: unknown };
	};
	const post = async (route: string, stamp: string, body: object): Promise<Made> => {
		const since = scenes.held() as string;
		const answer = (await session.handle("POST", route, {
			body: { stamp, ...body },
			query: { scene: since },
		})) as Made;
		if (answer.carried)
			scenes.take({
				stamp: answer.stamp,
				since,
				scene: answer.carried.scene,
				outline: answer.outline ?? answer.carried.outline,
			});
		return answer;
	};
	const stamp = () => scenes.current?.stamp as string;
	const set = (index: number, property: string, value: unknown) =>
		queueChange(project, {
			at: stamp(),
			send: async (at) => {
				const answer = await post("/place/property", at, { index, property, value });
				return {
					stamp: answer.stamp,
					step: { kind: "property", index, label: property, ...answer.undo } as PlaceStep,
				};
			},
		});
	const change = (body: Record<string, unknown>, renumbers = false) =>
		queueChange(project, {
			at: stamp(),
			renumbers,
			send: async (at) => {
				const answer = await post("/place/instance", at, body);
				return {
					stamp: answer.stamp,
					step: { kind: "instance", change: answer.undo, label: String(body.kind) } as PlaceStep,
				};
			},
		});
	const failed: unknown[] = [];
	/** How many steps each sending together had. */
	const runs: number[] = [];
	/** Undoes or redoes; answers whether the view showed it at once. */
	const press = (which: "undo" | "redo"): boolean => {
		const before = setScene.mock.calls.length;
		queueStep(project, which, {
			stamp,
			send: async (at, step) => {
				if (step.kind === "property") {
					const { index, property, raw } = step;
					const answer = await post("/place/property", at, { index, property, raw });
					return { stamp: answer.stamp, inverse: { ...step, ...answer.undo } as PlaceStep };
				}
				if (step.kind !== "instance") throw new Error("not made here");
				const answer = await post("/place/instance", at, step.change);
				return {
					stamp: answer.stamp,
					inverse: { ...step, change: answer.undo } as unknown as PlaceStep,
				};
			},
			...(together
				? {
						sendAll: async (at: string, steps: readonly PlaceStep[]) => {
							runs.push(steps.length);
							const answer = (await post("/place/steps", at, {
								steps: steps.map((s) =>
									s.kind === "property"
										? { index: s.index, property: s.property, raw: s.raw }
										: (s as { change: unknown }).change,
								),
							}).catch((err: { code?: string; details?: { code?: string } }) => {
								if (JSON.stringify(err).includes("singly")) return null;
								throw err;
							})) as (Made & { undos: Record<string, unknown>[] }) | null;
							if (!answer) return null;
							return {
								stamp: answer.stamp,
								inverses: steps.map(
									(s, i) =>
										(s.kind === "property"
											? { ...s, ...answer.undos[i] }
											: { ...s, change: answer.undos[i] }) as PlaceStep,
								),
							};
						},
					}
				: {}),
			failed: (err) => failed.push(err),
		});
		return setScene.mock.calls.length > before;
	};
	/** Nothing waiting, and the view given what stands. */
	const settled = async () => {
		await placeSettled(project);
		await scenes.settled();
		await new Promise((r) => setTimeout(r, 0));
		expect(failed).toEqual([]);
	};
	const shown = () => picture(inside.place);
	const built = async () => picture(sceneOf(await whole()));
	const at = (name: string) =>
		(scenes.current?.outline as PlaceOutline).nodes.findIndex((n) => n[1] === name);
	const can = (which: "undo" | "redo") => stepWaits(project, which);
	return {
		set,
		change,
		press,
		settled,
		shown,
		built,
		at,
		can,
		setScene,
		landed,
		inside,
		scenes,
		runs,
		bytes: () => bytesOf(session),
	};
}

const rich = () => writeBinaryPlace(richPlace());

/** The place as the session holds it, unsaved edits and all. */
async function bytesOf(session: ApiSession): Promise<string> {
	await session.handle("POST", "/place/save", {});
	return (await readFile(path.join(root, "place.rbxl"))).toString("base64");
}

/** A place with no unions, whose shapes a view has to be given after its scene. */
function plain(): Uint8Array {
	const doc = richPlace();
	const kept = (inst: (typeof doc.roots)[number]): void => {
		inst.children = inst.children.filter((c) => !/Operation$/.test(c.className));
		inst.children.forEach(kept);
	};
	doc.roots.forEach(kept);
	return writeBinaryPlace(doc);
}

/** The parts of the place open, by their numbers. */
function partsOf(outline: PlaceOutline): number[] {
	return outline.nodes.flatMap(([cls], i) => (outline.classes[cls] === "Part" ? [i] : []));
}

describe("an undo of a property, before its answer", () => {
	it("shows the place as it was, and is not drawn again once answered", async () => {
		const e = await editor(plain());
		const part = partsOf(e.scenes.current?.outline as PlaceOutline)[0];
		const first = e.shown();
		await e.set(part, "Transparency", 0.5);
		await e.settled();
		const second = e.shown();
		expect(second).not.toEqual(first);

		expect(e.press("undo")).toBe(true);
		expect(e.shown()).toEqual(first);
		expect(e.inside.ahead).toBe(true);
		const draws = e.setScene.mock.calls.length;
		await e.settled();
		expect(e.inside.ahead).toBe(false);
		expect(e.setScene.mock.calls.length).toBe(draws);
		expect(e.shown()).toEqual(await e.built());

		expect(e.press("redo")).toBe(true);
		expect(e.shown()).toEqual(second);
		await e.settled();
		expect(e.shown()).toEqual(await e.built());
	});

	it.each([false, true])("shows several pressed at once (sent together: %s)", async (together) => {
		const e = await editor(rich(), together);
		const [a, b] = partsOf(e.scenes.current?.outline as PlaceOutline);
		const seen = [e.shown()];
		for (const [part, property, value] of [
			[a, "Transparency", 0.4],
			[b, "Color3uint8", [10, 200, 30]],
			[a, "size", [3, 5, 7]],
			[b, "Reflectance", 0.6],
		] as const) {
			await e.set(part, property, value);
			await e.settled();
			seen.push(e.shown());
		}
		for (const expected of seen.slice(0, -1).reverse()) {
			expect(e.press("undo")).toBe(true);
			expect(e.shown()).toEqual(expected);
		}
		await e.settled();
		expect(e.shown()).toEqual(await e.built());
		for (const expected of seen.slice(1)) {
			expect(e.press("redo")).toBe(true);
			expect(e.shown()).toEqual(expected);
		}
		await e.settled();
		expect(e.shown()).toEqual(await e.built());
		// The first alone, and the three behind it as one, each way.
		expect(e.runs).toEqual(together ? [3, 3] : []);
	});

	it("waits for its answer where the view was never given the scene before it", async () => {
		const e = await editor(rich());
		const part = partsOf(e.scenes.current?.outline as PlaceOutline)[0];
		await e.set(part, "Transparency", 0.5);
		await e.settled();
		// As a view opened since holds none.
		e.inside.place = { ...e.inside.place };
		(e.scenes.steps as unknown as { kept: unknown[] }).kept = [];
		expect(e.press("undo")).toBe(false);
		await e.settled();
		expect(e.shown()).toEqual(await e.built());
	});
});

describe("random changes, undos and redos", () => {
	it.each([1, 2, 3, 4, 5, 6])(
		"leave the view with the place's scene, and the same file sent together or not (%i)",
		async (seed) => {
			const one = await run(seed, false);
			for (const each of close.splice(0)) each();
			await rm(root, { recursive: true, force: true });
			const all = await run(seed, true);
			expect(all.bytes).toBe(one.bytes);
		},
		60_000,
	);

	async function run(seed: number, together: boolean) {
		let n = seed * 7919;
		const random = () => {
			n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff;
			return n / 0x7fffffff;
		};
		const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
		const e = await editor(rich(), together);
		let early = 0;
		let steps = 0;
		for (let i = 0; i < 60; i++) {
			const outline = e.scenes.current?.outline as PlaceOutline;
			const parts = partsOf(outline);
			const roll = random();
			if (roll < 0.35) {
				const [property, value] = pick([
					["Transparency", () => pick([0, 0.3, 0.9, 1])],
					["Color3uint8", () => [1, 2, 3].map(() => Math.floor(random() * 256))],
					["size", () => [1, 2, 3].map(() => 1 + Math.floor(random() * 9))],
					["Reflectance", () => random()],
				] as const);
				await e.set(pick(parts), property, value());
				await e.settled();
			} else if (roll < 0.45) {
				await e.change({
					kind: "transform",
					items: [pick(parts)],
					by: { position: [1, 0.3, -2], rotation: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
				});
				await e.settled();
			} else if (roll < 0.52) {
				await e.change({ kind: "duplicate", index: pick(parts) }, true);
				await e.settled();
			} else {
				// Several at once, both ways, the later ones behind answers still to come.
				for (let k = Math.ceil(random() * 5); k > 0; k--) {
					const which = random() < 0.65 ? "undo" : "redo";
					if (!e.can(which)) continue;
					steps++;
					if (e.press(which)) early++;
				}
				await e.settled();
			}
			expect(e.shown(), `seed ${seed}, after ${i}`).toEqual(await e.built());
		}
		expect(steps).toBeGreaterThan(20);
		expect(early).toBeGreaterThan(steps / 3);
		return { bytes: await e.bytes(), runs: e.runs };
	}
});

describe("versions of the place", () => {
	it("are the same once joined, however they were", () => {
		const [a, b, c] = [newVersion(), newVersion(), newVersion()];
		expect(sameVersion(a, b)).toBe(false);
		joinVersions(a, b);
		joinVersions(c, b);
		expect(sameVersion(a, c)).toBe(true);
		joinVersions(a, c);
		expect(sameVersion(b, a)).toBe(true);
		expect(sameVersion(a, newVersion())).toBe(false);
	});
});
