/**
 * Isolate in the 3D view (viewport/controller.ts), on a place's real session:
 * what the view is given on the way in and out, that the place is not
 * changed by either, and that a change made meanwhile is of the instances
 * themselves.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTransport } from "../src/app/api.js";
import { noteFollowed } from "../src/app/placeFollow.js";
import { requestIsolate, setIsolator, takeIsolateAsked } from "../src/app/placeIsolate.js";
import { EditorSide } from "../src/app/secondView/editorSide.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { tellViews } from "../src/extensions/placeEditor/app/second/tells.js";
import type { GridLook } from "../src/extensions/placeEditor/app/viewport/alignGrid.js";
import {
	ViewportController,
	type ViewportPlace,
} from "../src/extensions/placeEditor/app/viewport/controller.js";
import type { Isolation } from "../src/extensions/placeEditor/app/viewport/isolate.js";
import { isolateLight } from "../src/extensions/placeEditor/core/isolate.js";
import type { LightingParams } from "../src/extensions/placeEditor/core/lighting.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { ApiSession } from "../src/server/routes.js";
import { richPlace } from "./sceneplaces.js";

let root = "";
afterEach(async () => {
	vi.unstubAllGlobals();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

const parts = (scene: PlaceScene) => {
	const out = new Set<number>();
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			for (let i = 0; i < count; i++) out.add(words[i * SCENE_STRIDE + 13]);
		}
	return [...out].sort((a, b) => a - b);
};

/** A place with a copy of its Rig in ServerStorage, called Kept. */
function place(): Uint8Array {
	const doc = richPlace();
	const other = richPlace();
	const kept = other.roots
		.find((r) => r.name === "Workspace")
		?.children.find((c) => c.name === "Rig");
	const storage = doc.roots.find((r) => r.name === "ServerStorage");
	if (!kept || !storage) throw new Error("not as expected");
	kept.name = "Kept";
	kept.props.set("Name", { type: "String", value: new TextEncoder().encode("Kept") });
	kept.parent = storage;
	storage.children.push(kept);
	const add = (inst: typeof kept) => {
		doc.instances.push(inst);
		inst.children.forEach(add);
	};
	add(kept);
	return writeBinaryPlace(doc);
}

async function editor() {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("addEventListener", () => undefined);
	vi.stubGlobal("removeEventListener", () => undefined);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-isolate-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	const file = path.join(root, "place.rbxl");
	await writeFile(file, place());
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	const asked: string[] = [];
	let out = 0;
	useTransport({
		request: async (url, init) => {
			const at = new URL(url, "http://x");
			const method = init.method ?? "GET";
			asked.push(`${method} ${at.pathname}`);
			out++;
			try {
				const answer = await session.handle(method, at.pathname.replace("/api", ""), {
					query: Object.fromEntries(at.searchParams),
					...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}),
				});
				return { ok: true, status: 200, statusText: "", payload: async () => answer } as never;
			} finally {
				out--;
			}
		},
		events: () => ({ addEventListener: () => undefined, close: () => undefined }),
	});
	const picks: (readonly number[])[] = [];
	const controller = new ViewportController((items) => picks.push(items));
	const inside = controller as unknown as {
		view: unknown;
		place: ViewportPlace;
		isolation: Isolation | null;
		keys(): { first(): void; down(e: Partial<KeyboardEvent>): void };
		showTerrain(): void;
		loadLooks(): void;
	};
	const setScene = vi.fn((_scene: PlaceScene) => undefined);
	const setLighting = vi.fn((_lighting: LightingParams) => undefined);
	const setGrid = vi.fn((_grid: GridLook | null) => undefined);
	const own: Record<string, unknown> = {
		setScene,
		setLighting,
		setGrid,
		moveRows: () => true,
		deviceFacts: () => ({ gpu: "none" }),
	};
	inside.view = new Proxy(own, {
		get: (target, name) =>
			typeof name === "string" && name in target ? target[name] : () => undefined,
		has: () => true,
	});
	inside.showTerrain = () => undefined;
	inside.loadLooks = () => undefined;
	type Tree = { stamp: string; file: string; outline: PlaceOutline };
	const read = async () => {
		const tree = (await session.handle("GET", "/place")) as Tree;
		const scene = (await session.handle("GET", "/place/scene", {
			query: { stamp: tree.stamp },
		})) as ViewportPlace;
		return { ...scene, stamp: tree.stamp, outline: tree.outline };
	};
	controller.setPlace(await read());
	/** Once every request is answered and its answer taken, however long the host was about it. */
	const settle = async () => {
		for (let quiet = 0; quiet < 3; quiet = out > 0 ? 0 : quiet + 1)
			await new Promise((r) => setTimeout(r, 1));
	};
	const at = (name: string) => inside.place.outline.nodes.findIndex((n) => n[1] === name);
	const drawn = () => setScene.mock.lastCall?.[0] as PlaceScene;
	const change = async (body: object) => {
		const before = inside.place.outline.nodes;
		const answer = (await session.handle("POST", "/place/instance", {
			body: { stamp: inside.place.stamp, ...body },
		})) as { stamp: string; undo: object; instance?: { index: number } };
		const next = await read();
		return { before, answer, next };
	};
	const key = (name: string) =>
		inside.keys().down({ key: name, code: name, target: null, preventDefault: () => undefined });
	return {
		session,
		controller,
		inside,
		picks,
		asked,
		setScene,
		setLighting,
		setGrid,
		drawn,
		at,
		settle,
		change,
		key,
		bytes: async () => (await readFile(file)).toString("base64"),
		unsaved: async () => ((await session.handle("GET", "/place")) as { unsaved?: boolean }).unsaved,
	};
}

describe("with a second view open", () => {
	it("tells it nothing of what is alone: it goes on with the whole place, and its camera is away here until that is back", async () => {
		const e = await editor();
		const told: { topic?: string; data?: unknown }[] = [];
		const wire = { onmessage: null as ((e: MessageEvent) => void) | null };
		const side = new EditorSide(() =>
			Object.assign(wire, {
				postMessage: (message: object) => void told.push(message),
				close: () => undefined,
			}),
		);
		const eye = { pose: e.controller.cameraPose(), fov: 1, aspect: 1.5 };
		side.open("/city");
		const stop = tellViews(e.controller, side);
		const look = { t: "look", view: "v", root: "/city", editor: null, eye };
		wire.onmessage?.({ data: look } as MessageEvent);
		await e.settle();
		expect(side.watching().map(({ id }) => id)).toEqual(["v"]);

		// The view's size, which the page has and a test has not.
		const canvas = { clientWidth: 900, clientHeight: 600, width: 900, height: 600 };
		Object.assign(e.inside, { canvas, els: { holder: {} } });
		expect(e.controller.frameNow()).not.toBeNull();
		e.controller.select([e.at("Rig")]);
		told.length = 0;
		e.controller.isolate();
		await e.settle();
		expect(e.controller.frameNow()).toBeNull();
		expect(told.filter(({ topic }) => topic !== "eye")).toEqual([]);
		e.controller.showWhole();
		await e.settle();
		expect(e.controller.frameNow()).not.toBeNull();
		expect(told.filter(({ topic }) => topic !== "eye")).toEqual([]);
		stop();
	});
});

describe("into it and out again", () => {
	it("gives the view what is picked, the neutral light and a grid, then the place as it was", async () => {
		const e = await editor();
		const whole = parts(e.drawn());
		const light = e.setLighting.mock.lastCall?.[0];
		const file = await e.bytes();
		const { stamp } = e.inside.place;
		const pose = e.controller.cameraPose();
		expect(e.setGrid.mock.calls.every(([grid]) => grid === null)).toBe(true);

		const rig = e.at("Rig");
		e.controller.select([rig]);
		const given = e.setScene.mock.calls.length;
		e.controller.isolate();
		// Its lights with it from the first, before the host has been heard from.
		expect(e.drawn().lights?.length).toBeGreaterThan(0);
		await e.settle();
		for (const [scene] of e.setScene.mock.calls.slice(given))
			expect(scene.lights).toBe(e.drawn().lights);
		const shown = parts(e.drawn());
		expect(shown).toEqual(["Glass", "Hull", "Wheel"].map(e.at).sort((a, b) => a - b));
		expect(shown.length).toBeLessThan(whole.length);
		expect(e.setLighting.mock.lastCall?.[0]).toMatchObject({
			zenith: isolateLight().zenith,
			sunShadows: false,
		});
		expect(e.setGrid.mock.lastCall?.[0]).toMatchObject({ on: true, step: 0.5, every: 4 });
		expect(e.controller.getState().isolated).toMatchObject({ name: "Rig", away: false });
		expect(e.controller.getState().picked).toBe(true);
		expect(e.controller.cameraPose()).not.toEqual(pose);
		// The place's own camera is where it was, for what keeps it.
		expect(e.controller.wholeCamera.cameraPose()).toEqual(pose);

		e.controller.showWhole();
		expect(parts(e.drawn())).toEqual(whole);
		expect({ ...e.setLighting.mock.lastCall?.[0], sunImage: null }).toEqual({
			...light,
			sunImage: null,
		});
		expect(e.setGrid.mock.lastCall?.[0]).toBeNull();
		expect(e.controller.getState().isolated).toBeNull();
		for (const key of ["position", "rotation"] as const)
			e.controller.cameraPose()[key].forEach((v, i) => {
				expect(v).toBeCloseTo(pose[key][i], 6);
			});
		// Nothing was changed, sent as a change, or written.
		const posts = e.asked.filter((one) => one.startsWith("POST"));
		expect(posts).toEqual(["POST /api/place/scene/only"]);
		expect(e.inside.place.stamp).toBe(stamp);
		expect(await e.bytes()).toBe(file);
		expect(await e.unsaved()).toBeFalsy();
		expect(e.picks).toEqual([]);
	});

	it("is on a key, and Esc lets go of another pick before it leaves", async () => {
		const e = await editor();
		e.key("/");
		expect(e.controller.getState().isolated).toBeNull();
		e.controller.select([e.at("Rig")]);
		e.key("/");
		expect(e.controller.getState().isolated?.name).toBe("Rig");
		e.controller.select([e.at("Wheel")]);
		e.key("Escape");
		expect(e.controller.getState()).toMatchObject({ picked: false, isolated: { name: "Rig" } });
		e.key("Escape");
		expect(e.controller.getState().isolated).toBeNull();
		// At once with what was isolated still picked, which stays picked.
		e.controller.isolate([e.at("Rig")]);
		e.controller.select([e.at("Rig")]);
		e.key("Escape");
		expect(e.controller.getState()).toMatchObject({ picked: true, isolated: null });
	});

	it("stays through an Esc that closes a menu", async () => {
		const e = await editor();
		e.controller.isolate([e.at("Rig")]);
		// The menu is there as the key goes down, and gone by the time the view hears it.
		const open = vi.fn(() => ({}));
		vi.stubGlobal("document", { hidden: false, querySelector: open });
		const keys = e.inside.keys();
		const press = { key: "Escape", code: "Escape", target: null };
		keys.first();
		vi.stubGlobal("document", { hidden: false, querySelector: () => null });
		keys.down(press);
		expect(e.controller.getState().isolated?.name).toBe("Rig");
		keys.first();
		keys.down(press);
		expect(e.controller.getState().isolated).toBeNull();
	});

	it("is refused where there is nothing to see, or a service is picked", async () => {
		const e = await editor();
		const given = e.setScene.mock.calls.length;
		for (const name of ["Ray", "Fixed", "Workspace"]) e.controller.isolate([e.at(name)]);
		expect(e.controller.getState().isolated).toBeNull();
		expect(e.setScene.mock.calls.length).toBe(given);
	});

	it("shows what is in another service, by its own numbers", async () => {
		const e = await editor();
		const kept = e.at("Kept");
		e.controller.isolate([kept]);
		expect(e.controller.getState().isolated).toBeNull();
		await e.settle();
		expect(e.controller.getState().isolated?.name).toBe("Kept");
		const shown = parts(e.drawn());
		expect(shown.length).toBe(3);
		const { nodes } = e.inside.place.outline;
		const inKept = (row: number): boolean => row === kept || (row > 0 && inKept(nodes[row][2]));
		expect(shown.every(inKept)).toBe(true);
		e.controller.showWhole();
		expect(parts(e.drawn()).some((row) => shown.includes(row))).toBe(false);
	});

	it("says when what is picked is not shown", async () => {
		const e = await editor();
		e.controller.isolate([e.at("Rig")]);
		e.controller.select([e.at("Ball")]);
		expect(e.controller.getState().isolated?.away).toBe(true);
		e.controller.select([e.at("Hull")]);
		expect(e.controller.getState().isolated?.away).toBe(false);
	});

	it("ends with another place's file, and not with the same one drawn again", async () => {
		const e = await editor();
		e.controller.placeFile = "a.rbxl";
		e.controller.isolate([e.at("Rig")]);
		e.controller.setPlace({
			...e.inside.place,
			...(await e.change({ kind: "delete", index: e.at("Ball") })).next,
		});
		expect(e.controller.getState().isolated?.name).toBe("Rig");
		e.controller.placeFile = "b.rbxl";
		e.controller.setPlace({ ...e.inside.place });
		expect(e.controller.getState().isolated).toBeNull();
		expect(e.setGrid.mock.lastCall?.[0]).toBeNull();
	});
});

describe("the place changed meanwhile", () => {
	it("shows the change to what is isolated, and is the place's own", async () => {
		const e = await editor();
		const wheel = e.at("Wheel");
		e.controller.isolate([e.at("Rig")]);
		await e.settle();
		const { lights } = e.drawn();
		expect(lights?.length).toBeGreaterThan(0);
		const { next } = await e.change({
			kind: "transform",
			index: wheel,
			items: [wheel],
			by: { position: [0, 7, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
		});
		e.controller.updatePlace(next);
		await e.settle();
		const { data } = e.drawn().kinds.cylinder;
		expect(data[10]).toBe(9);
		// The very list of lights, as none of them moved: its grid is not made again.
		expect(e.drawn().lights).toBe(lights);
		expect(parts(e.drawn()).length).toBe(3);
		e.controller.showWhole();
		expect(e.drawn().kinds.cylinder.data[10]).toBe(9);
	});

	it("shows nothing of a change outside it, which is there on the way out", async () => {
		const e = await editor();
		e.controller.isolate([e.at("Rig")]);
		await e.settle();
		const before = parts(e.drawn()).length;
		const { before: was, next } = await e.change({ kind: "delete", index: e.at("Shapes") });
		e.controller.updatePlace(next);
		const gone = was.findIndex((n) => n[1] === "Shapes");
		const size = was.length - next.outline.nodes.length;
		noteFollowed({
			before: was,
			after: next.outline.nodes,
			to: (i) => (i < gone ? i : i < gone + size ? undefined : i - size),
			made: [],
		});
		await e.settle();
		expect(parts(e.drawn()).length).toBe(before);
		expect(e.controller.getState().isolated?.name).toBe("Rig");
		e.controller.showWhole();
		expect(parts(e.drawn())).toEqual(parts(next));
		expect(e.at("Ball")).toBe(-1);
	});

	it("is the whole place again once what is isolated is deleted", async () => {
		const e = await editor();
		e.controller.isolate([e.at("Rig")]);
		await e.settle();
		const { next } = await e.change({ kind: "delete", index: e.at("Rig") });
		e.controller.updatePlace(next);
		expect(e.controller.getState().isolated).toBeNull();
		expect(parts(e.drawn()).length).toBeGreaterThan(5);
		expect(e.setGrid.mock.lastCall?.[0]).toBeNull();
	});
});

describe("tiled while it is isolated", () => {
	it("keeps its ghosts through both ways, and marks each copy's cell", async () => {
		const e = await editor();
		const wheel = e.at("Wheel");
		e.controller.select([wheel]);
		e.controller.startTile([wheel]);
		const { tiling } = e.controller.getState();
		if (!tiling) throw new Error("not tiling");
		const copies = tiling.getState().total;
		e.controller.act("isolate");
		expect(e.controller.getState().tiling).toBe(tiling);
		const rows = e.drawn().kinds.cylinder;
		expect(rows.count).toBeGreaterThanOrEqual(copies);
		expect(e.drawn().kinds.block.count).toBe(0);
		// Twelve lines a copy but the original, and a shade each.
		expect(e.setGrid.mock.lastCall?.[0]?.marks.length).toBe(copies * 12);
		e.controller.act("isolate");
		expect(e.controller.getState().tiling).toBe(tiling);
		expect(e.drawn().kinds.block.count).toBeGreaterThan(0);
		expect(e.drawn().kinds.cylinder.count).toBeGreaterThanOrEqual(copies);
	});
});

describe("asked for from DataModel", () => {
	it("waits for a view that has drawn that version, and is taken once", () => {
		expect(requestIsolate({ stamp: "a", items: [1] }, 0)).toBe("waiting");
		expect(takeIsolateAsked("b", 1)).toBeNull();
		expect(takeIsolateAsked("a", 1)?.items).toEqual([1]);
		expect(takeIsolateAsked("a", 1)).toBeNull();
		const asked: number[] = [];
		const stop = setIsolator(({ items }) => asked.push(...items) > 0);
		expect(requestIsolate({ stamp: "a", items: [2] })).toBe("done");
		stop();
		expect(asked).toEqual([2]);
		requestIsolate({ stamp: "a", items: [3] }, 0);
		expect(takeIsolateAsked("a", 60_000)).toBeNull();
	});
});
