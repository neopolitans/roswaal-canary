/**
 * A change to the place asks for the 3D view's scene after it, and its answer
 * carries that scene to the view (`sceneCarry.ts`, `sceneDrawn.ts`): one
 * request where there were two. Here, the page's side: what each change asks,
 * what its asker is handed, and how the view draws what it is given -- in
 * order, only from the scene the answer was made against, and never over a
 * scene it has drawn since.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { api, useTransport } from "../src/app/api.js";
import {
	askingForScene,
	type CarriedScene,
	type SceneTaker,
	sceneTaken,
	setSceneTaker,
} from "../src/app/sceneCarry.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { type SceneAnswer, sceneOf } from "../src/extensions/placeEditor/app/sceneApi.js";
import { type Drawn, DrawnScenes } from "../src/extensions/placeEditor/app/sceneDrawn.js";
import {
	type PlaceScene,
	SCENE_STRIDE as ROW,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";

const closers: (() => void)[] = [];
afterEach(() => {
	for (const close of closers.splice(0)) close();
});

/** A view that holds `held`, and lists what it is given. */
function viewer(held: string | null) {
	const taken: CarriedScene[] = [];
	const taker: SceneTaker = { held: () => held, take: (carried) => taken.push(carried) };
	closers.push(setSceneTaker(taker));
	return taken;
}

/** The API answered by `answer`, each request listed. */
function served(answer: (url: string, body: unknown) => unknown) {
	const asked: { url: string; method: string; body: unknown }[] = [];
	useTransport({
		request: async (url, init) => {
			const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
			asked.push({ url, method: init.method ?? "GET", body });
			return new Response(JSON.stringify(answer(url, body)), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		},
		events: () => ({ addEventListener: () => undefined, close: () => undefined }),
	});
	return asked;
}

describe("a change to the place, asking for the scene after it", () => {
	it("asks nothing with no view open, and its answer is handed on as it came", () => {
		expect(askingForScene("/api/place/property")).toEqual({
			url: "/api/place/property",
			since: null,
		});
		const answer = { stamp: "b", carried: { scene: { patch: true } } };
		// Carried all the same: still not the asker's to read.
		expect(sceneTaken(answer, null)).toEqual({ stamp: "b" });
		const plain = { stamp: "b" };
		expect(sceneTaken(plain, null)).toBe(plain);
	});

	it("names the version the view holds, and gives the view what the answer carried", () => {
		const taken = viewer("place.rbxl:a b");
		expect(askingForScene("/api/place/property")).toEqual({
			url: "/api/place/property?scene=place.rbxl%3Aa%20b",
			since: "place.rbxl:a b",
		});
		expect(askingForScene("/api/place/instance?x=1").url).toBe(
			"/api/place/instance?x=1&scene=place.rbxl%3Aa%20b",
		);
		const scene = { patch: true, changed: [3] };
		const outline = { classes: [], nodes: [] };
		expect(
			sceneTaken({ stamp: "c", instance: { index: 3 }, carried: { scene, outline } }, "b"),
		).toEqual({ stamp: "c", instance: { index: 3 } });
		// A change to the tree answers with its outline: the view is given that one.
		const own = { classes: ["Part"], nodes: [] };
		sceneTaken({ stamp: "d", outline: own, carried: { scene } }, "c");
		// Nothing carried, or no scene in it: nothing for the view.
		sceneTaken({ stamp: "e" }, "d");
		sceneTaken({ stamp: "f", carried: {} }, "e");
		expect(taken).toEqual([
			{ stamp: "c", since: "b", scene, outline },
			{ stamp: "d", since: "c", scene, outline: own },
		]);
	});

	it("is asked by every change the editor sends, and by nothing else", async () => {
		const taken = viewer("s0");
		let n = 0;
		const asked = served((url) => {
			const stamp = `s${++n}`;
			const carried = url.includes("scene=") ? { carried: { scene: { patch: true, n } } } : {};
			if (url.startsWith("/api/place/property") || url.startsWith("/api/place/attribute"))
				return { stamp, instance: { index: 1 }, ...carried };
			if (url.startsWith("/api/place/tag")) return { stamp, instance: { index: 1 }, ...carried };
			return {
				file: "place.rbxl",
				stamp,
				outline: { classes: [], nodes: [] },
				scripts: {},
				...carried,
			};
		});
		const raw = { type: "float32" as never, value: 1 };
		const answers = [
			await api.placeProperty("s0", 1, "Transparency", 0.5),
			await api.placeRestoreProperty("s1", 1, "Transparency", raw),
			await api.placeAttribute("s2", 1, { name: "Speed", value: 3 }),
			await api.placeTag("s3", 1, "Lit"),
			await api.placeChange("s4", { kind: "delete", index: 1 }),
			await api.placeChange("s5", {
				kind: "transform",
				index: 1,
				items: [1],
				by: { position: [1, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
			}),
			await api.placeRemoveLeft("s6", []),
		];
		expect(asked.map((a) => `${a.method} ${a.url}`)).toEqual([
			"POST /api/place/property?scene=s0",
			"POST /api/place/property?scene=s0",
			"POST /api/place/attribute?scene=s0",
			"POST /api/place/tag?scene=s0",
			"POST /api/place/instance?scene=s0",
			"POST /api/place/instance?scene=s0",
			"POST /api/place/remove-left?scene=s0",
		]);
		// The body is the change's alone, as it was.
		expect(asked[0].body).toEqual({ stamp: "s0", index: 1, property: "Transparency", value: 0.5 });
		// Each asker has its answer without what was carried; the view has that.
		for (const answer of answers) expect("carried" in answer).toBe(false);
		expect(answers.map((a) => a.stamp)).toEqual(["s1", "s2", "s3", "s4", "s5", "s6", "s7"]);
		expect(taken.map((t) => [t.since, t.stamp])).toEqual(
			[1, 2, 3, 4, 5, 6, 7].map((k) => ["s0", `s${k}`]),
		);
		expect(taken[4].outline).toEqual({ classes: [], nodes: [] });

		// Reads, saves and the rest ask for no scene.
		asked.length = 0;
		await api.place();
		await api.placeIfChanged("s7");
		await api.placeSave();
		await api.placeRevert();
		await api.placeInstance("s7", 1);
		expect(asked.every((a) => !a.url.includes("scene="))).toBe(true);
	});
});

// -- the view ---------------------------------------------------------------------

const rows = (...ids: number[]) => {
	const data = new Float32Array(ids.length * ROW);
	const words = new Uint32Array(data.buffer);
	ids.forEach((id, i) => {
		words[i * ROW + 13] = id;
		data[i * ROW] = id * 10;
	});
	return { data, count: ids.length };
};
const kinds = (block: { data: Float32Array; count: number }) =>
	Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, kind === "block" ? block : rows()]),
	) as PlaceScene["kinds"];
const LIGHTING = { notes: [] } as unknown as Drawn["scene"]["lighting"];
const OUTLINE: PlaceOutline = { classes: ["Part"], nodes: [] };

/** A scene of blocks with these ids, as the view holds one. */
function drawnAt(stamp: string, ids: number[]): Drawn {
	return {
		file: "place.rbxl",
		stamp,
		outline: OUTLINE,
		scene: {
			kinds: kinds(rows(...ids)),
			translucent: kinds(rows()),
			centre: [0, 0, 0],
			radius: 1,
			transparent: 0,
			lighting: LIGHTING,
		},
	};
}

/** What a change's answer carries: a patch replacing `changed`'s rows with `now`'s. */
function patch(changed: number[], now: number[]) {
	// As it arrives: each kind's rows an array of its own (`src/core/wire.ts`).
	const encode = (from: PlaceScene["kinds"]) =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => [kind, { data: from[kind].data.slice(), count: from[kind].count }]),
		);
	return {
		patch: true,
		changed,
		fields: {},
		kinds: encode(kinds(rows(...now))),
		translucent: encode(kinds(rows())),
		lighting: LIGHTING,
	};
}

/** The ids of the blocks a scene draws, in order. */
function blocks(drawn: Drawn | null): number[] {
	if (!drawn) return [];
	const { data, count } = drawn.scene.kinds.block;
	const words = new Uint32Array(data.buffer, data.byteOffset, count * ROW);
	return Array.from({ length: count }, (_, i) => words[i * ROW + 13]);
}

/** A view's scenes, with what it was shown, and a `prepare` that waits until let go. */
function view() {
	const shown: { stamp: string; from: string | null }[] = [];
	const waits: (() => void)[] = [];
	let held = false;
	const scenes = new DrawnScenes(() =>
		held ? new Promise<void>((done) => waits.push(done)) : Promise.resolve(),
	);
	scenes.show = (next, from) => shown.push({ stamp: next.stamp, from: from?.stamp ?? null });
	return {
		scenes,
		shown,
		hold: () => {
			held = true;
		},
		release: () => {
			held = false;
			for (const done of waits.splice(0)) done();
		},
	};
}

describe("the scenes the 3D view draws", () => {
	it("draws what it asked for, from nothing and then from the scene it holds", async () => {
		const { scenes, shown } = view();
		expect(scenes.held()).toBeNull();
		const first = drawnAt("a", [1, 2]);
		expect(await scenes.draw(null, first)).toBe(true);
		expect(scenes.current).toBe(first);
		expect(scenes.held()).toBe("a");
		const second = drawnAt("b", [1, 2, 3]);
		expect(await scenes.draw(first, second)).toBe(true);
		expect(shown).toEqual([
			{ stamp: "a", from: null },
			{ stamp: "b", from: "a" },
		]);
		// Made from a scene the view no longer holds, or no longer wanted: not drawn.
		expect(await scenes.draw(first, drawnAt("c", [9]))).toBe(false);
		expect(await scenes.draw(second, drawnAt("c", [9]), () => false)).toBe(false);
		expect(scenes.current).toBe(second);
		expect(shown).toHaveLength(2);
	});

	it("draws what a change's answer carried, into a copy of the scene it holds", async () => {
		const { scenes, shown } = view();
		const first = drawnAt("a", [1, 2, 3]);
		await scenes.draw(null, first);
		scenes.take({ stamp: "b", since: "a", scene: patch([2], [2]) });
		// Held at once, for the next change to name; drawn once it is ready.
		expect(scenes.held()).toBe("b");
		await scenes.settled();
		expect(scenes.current?.stamp).toBe("b");
		expect(scenes.current?.file).toBe("place.rbxl");
		expect(scenes.current?.outline).toBe(OUTLINE);
		expect(blocks(scenes.current)).toEqual([1, 3, 2]);
		// The scene before is as it was: the next was made in a copy.
		expect(blocks(first)).toEqual([1, 2, 3]);
		expect(shown.at(-1)).toEqual({ stamp: "b", from: "a" });
		// With an outline, where the change made a new one.
		const outline: PlaceOutline = { classes: ["Part", "Model"], nodes: [] };
		scenes.take({ stamp: "c", since: "b", scene: patch([1], []), outline });
		await scenes.settled();
		expect(scenes.current?.outline).toBe(outline);
		expect(blocks(scenes.current)).toEqual([3, 2]);
	});

	it("draws several in the order they came, each from the one before", async () => {
		const { scenes, shown, hold, release } = view();
		await scenes.draw(null, drawnAt("a", [1, 2, 3]));
		hold();
		// A group's changes: each asked naming the version the one before made.
		scenes.take({ stamp: "b", since: "a", scene: patch([1], []) });
		expect(scenes.held()).toBe("b");
		scenes.take({ stamp: "c", since: "b", scene: patch([2], []) });
		scenes.take({ stamp: "d", since: "c", scene: patch([4], [4]) });
		expect(scenes.held()).toBe("d");
		expect(scenes.current?.stamp).toBe("a");
		const settled = scenes.settled();
		for (let i = 0; i < 3; i++) {
			await new Promise((done) => setTimeout(done, 0));
			release();
			hold();
		}
		release();
		await settled;
		expect(shown.map((s) => s.stamp)).toEqual(["a", "b", "c", "d"]);
		expect(blocks(scenes.current)).toEqual([3, 4]);
		expect(scenes.held()).toBe("d");
	});

	it("lets go of a carried scene that is not the changes since the one it holds", async () => {
		const { scenes, shown } = view();
		// Nothing drawn yet.
		scenes.take({ stamp: "b", since: "a", scene: patch([1], []) });
		await scenes.settled();
		expect(scenes.current).toBeNull();
		expect(scenes.held()).toBeNull();
		await scenes.draw(null, drawnAt("a", [1, 2]));
		// Asked against a version the view has moved on from.
		scenes.take({ stamp: "c", since: "zz", scene: patch([1], []) });
		await scenes.settled();
		expect(scenes.current?.stamp).toBe("a");
		expect(blocks(scenes.current)).toEqual([1, 2]);
		// And one that cannot be read at all.
		scenes.take({ stamp: "c", since: "a", scene: null });
		await scenes.settled();
		expect(scenes.current?.stamp).toBe("a");
		expect(shown).toHaveLength(1);
		// The view then asks, as it always did, and draws what it is sent.
		expect(scenes.held()).toBe("a");
	});

	it("never draws a carried scene over one the view drew meanwhile", async () => {
		const { scenes, shown, hold, release } = view();
		const first = drawnAt("a", [1, 2]);
		await scenes.draw(null, first);
		hold();
		scenes.take({ stamp: "b", since: "a", scene: patch([1], []) });
		await new Promise((done) => setTimeout(done, 0));
		// While it waits, the view draws the same version it asked for itself.
		release();
		const asked = drawnAt("b", [2]);
		scenes.current = asked;
		await scenes.settled();
		expect(scenes.current).toBe(asked);
		expect(shown).toHaveLength(1);
	});

	it("holds what answers carry while changes wait their turn, and shows the last once none does", async () => {
		const { scenes, shown } = view();
		await scenes.draw(null, drawnAt("a", [1, 2, 3]));
		// An undo and a drag are on screen before their answers (placeQueue.ts):
		// the place between two of them is not shown.
		let waiting = true;
		scenes.waits = () => waiting;
		scenes.take({ stamp: "b", since: "a", scene: patch([1], []) });
		await scenes.settled();
		// Held, so the next change is asked against it, in order as ever.
		expect(scenes.held()).toBe("b");
		expect(blocks(scenes.current)).toEqual([2, 3]);
		expect(shown).toEqual([{ stamp: "a", from: null }]);
		scenes.take({ stamp: "c", since: "b", scene: patch([2], []) });
		scenes.take({ stamp: "d", since: "c", scene: patch([4], [4]) });
		await scenes.settled();
		expect(shown).toHaveLength(1);
		expect(scenes.showCurrent()).toBe(true);
		// The last answer's scene, from the one the view was showing: one step on screen.
		expect(shown).toEqual([
			{ stamp: "a", from: null },
			{ stamp: "d", from: "a" },
		]);
		expect(blocks(scenes.current)).toEqual([3, 4]);
		// Shown already: nothing to give again.
		expect(scenes.showCurrent()).toBe(false);
		// None waits: a scene taken is shown as it comes, and one asked for too.
		waiting = false;
		scenes.take({ stamp: "e", since: "d", scene: patch([3], []) });
		await scenes.settled();
		expect(shown.at(-1)).toEqual({ stamp: "e", from: "d" });
		waiting = true;
		const asked = drawnAt("f", [7]);
		expect(await scenes.draw(scenes.current, asked)).toBe(true);
		expect(scenes.current).toBe(asked);
		expect(shown).toHaveLength(3);
		waiting = false;
		expect(scenes.showCurrent()).toBe(true);
		expect(shown.at(-1)).toEqual({ stamp: "f", from: "e" });
	});

	it("is the one view that takes carried scenes while it is open", () => {
		const { scenes } = view();
		const take = vi.spyOn(scenes, "take").mockImplementation(() => undefined);
		scenes.current = drawnAt("a", [1]);
		const close = setSceneTaker(scenes);
		expect(askingForScene("/api/place/tag").since).toBe("a");
		sceneTaken({ stamp: "b", carried: { scene: {} } }, "a");
		expect(take).toHaveBeenCalledTimes(1);
		// Another view opened before this one closed keeps its own.
		const other = view().scenes;
		const closeOther = setSceneTaker(other);
		close();
		expect(askingForScene("/api/place/tag").since).toBeNull();
		other.current = drawnAt("z", [1]);
		expect(askingForScene("/api/place/tag").since).toBe("z");
		closeOther();
		expect(askingForScene("/api/place/tag").since).toBeNull();
	});
});

describe("a scene sent whole", () => {
	/** A whole scene as it arrives, with these lights. */
	const whole = (lights: number[] | undefined): SceneAnswer => {
		const sets = (ids: number[]) =>
			Object.fromEntries(
				SCENE_KINDS.map((kind) => [kind, kind === "block" ? rows(...ids) : rows()]),
			) as PlaceScene["kinds"];
		return {
			kinds: sets([1, 2, 3]),
			translucent: sets([]),
			centre: [0, 0, 0],
			radius: 1,
			transparent: 0,
			lighting: LIGHTING,
			...(lights ? { lights } : {}),
		};
	};

	it("keeps the list of lights the view has where they are as they were, and no other", () => {
		const held = drawnAt("a", [1, 2]);
		held.scene.lights = [1, 2, 3, 4.5];
		// A part added: the scene whole, its lights the same numbers in another list.
		const same = sceneOf(whole([1, 2, 3, 4.5]), held);
		expect(same.lights).toBe(held.scene.lights);
		expect(blocks({ ...held, scene: same })).toEqual([1, 2, 3]);
		// A light moved, added or gone: the list sent.
		for (const lights of [
			[1, 2, 3, 4],
			[1, 2, 3, 4.5, 6],
			[1, 2, 3],
		]) {
			const other = sceneOf(whole(lights), held);
			expect(other.lights).not.toBe(held.scene.lights);
			expect(other.lights).toEqual(lights);
		}
		expect(sceneOf(whole(undefined), held).lights).toBeUndefined();
		// With no scene held, or one without lights, the list sent is the scene's.
		const sent = [1, 2, 3, 4.5];
		expect(sceneOf(whole(sent)).lights).toBe(sent);
		expect(sceneOf(whole(sent), drawnAt("a", [1])).lights).toBe(sent);
	});
});
