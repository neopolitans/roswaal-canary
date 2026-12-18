/**
 * A drag's undo and redo shown in the 3D view before the place answers
 * (rowsKept.ts), held to the place's own scene after each step: through a
 * session, with drags that turn as well as slide, of Models and parts of
 * every kind the view draws rows for, a union among them, the viewer's scene
 * patched as the 3D view patches it; and rows that share an id, as the parts
 * a union is drawn as here do, found again in their order. Where
 * the view held the host's rows, what it shows is the scene the answer
 * brings, bit for bit; where it did not, within a float's rounding.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { CFrameValue } from "../src/core/rbx/dom.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	movedScene,
	movingScene,
	type Rigid,
	undone,
} from "../src/extensions/placeEditor/app/viewport/drag.js";
import {
	keepRows,
	sameIds,
	stepShown,
	type ViewKept,
	wayBack,
	withKept,
} from "../src/extensions/placeEditor/app/viewport/rowsKept.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { applyScenePatch, diffScene } from "../src/extensions/placeEditor/core/sceneDiff.js";
import { ApiSession, type LoadedPlace } from "../src/server/routes.js";
import { random, turn } from "./rowplaces.js";
import { richPlace, wholeScene } from "./sceneplaces.js";

type Answer = {
	stamp: string;
	outline: { nodes: [number, string, number, number][] };
	undo?: Record<string, unknown>;
};

/** Each instance's rows by its id, in the scene's order: which set and kind, and the row's fifteen words. */
function rowsById(scene: PlaceScene): Map<number, string[]> {
	const out = new Map<number, string[]>();
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS) {
			const { data, count } = scene[set][kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			for (let row = 0; row < count; row++) {
				const at = row * SCENE_STRIDE;
				const id = words[at + 13];
				const text = `${set}/${kind}:${words.subarray(at, at + SCENE_STRIDE).join(",")}`;
				const list = out.get(id);
				if (list) list.push(text);
				else out.set(id, [text]);
			}
		}
	return new Map([...out].sort(([a], [b]) => a - b));
}

/** The most two scenes' rows of `ids` differ by, in studs: each row against the same instance's. */
function apart(a: PlaceScene, b: PlaceScene, ids: ReadonlySet<number>): number {
	const floats = (scene: PlaceScene) => {
		const out = new Map<number, number[]>();
		for (const set of ["kinds", "translucent"] as const)
			for (const kind of SCENE_KINDS) {
				const { data, count } = scene[set][kind];
				const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
				for (let row = 0; row < count; row++) {
					const id = words[row * SCENE_STRIDE + 13];
					if (!ids.has(id)) continue;
					const list = out.get(id) ?? [];
					list.push(...data.subarray(row * SCENE_STRIDE, row * SCENE_STRIDE + 12));
					out.set(id, list);
				}
			}
		return out;
	};
	const x = floats(a);
	const y = floats(b);
	expect([...x.keys()].sort()).toEqual([...y.keys()].sort());
	let most = 0;
	for (const [id, list] of x) {
		const other = y.get(id) as number[];
		expect(other.length).toBe(list.length);
		list.forEach((v, i) => {
			most = Math.max(most, Math.abs(v - other[i]));
		});
	}
	return most;
}

/** A turn by any angle about any axis, and a slide: a drag set down turned, as R and T and a tilted surface leave it. */
const anyMove = (rand: () => number): Rigid => ({
	r: turn(rand),
	t: [rand() * 300 - 150, rand() * 60 - 30, rand() * 300 - 150],
});

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/**
 * A session on a place of turned parts, and a viewer of it: `host()` is the
 * place's scene as the host builds it now, and `view` the 3D view's own,
 * which `taken` patches from the host's as an edit's answer does.
 */
async function open() {
	const rand = random(20261218);
	const doc = richPlace();
	// Every part turned its own way and set down off the grid, at sizes that are not whole.
	for (const inst of doc.instances) {
		const cf = inst.props.get("CFrame");
		const size = inst.props.get("size");
		if (!cf || !size || inst.className === "Attachment") continue;
		const was = cf.value as CFrameValue;
		cf.value = {
			position: was.position.map((v) => v + rand() * 3 - 1.5) as [number, number, number],
			rotation: turn(rand),
		};
		size.value = (size.value as number[]).map((v) => v * (0.5 + rand()));
	}
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-kept-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(doc));
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Answer;
	let stamp = tree.stamp;
	const nodes = tree.outline.nodes;
	const named = (name: string) => {
		const index = nodes.findIndex(([, n]) => n === name);
		expect(index, name).toBeGreaterThanOrEqual(0);
		return index;
	};
	/** Every row in these and in what they hold, as the controller's rowsUnder finds them. */
	const under = (items: readonly number[]) => {
		const out = new Set(items);
		for (let grew = true; grew; ) {
			grew = false;
			nodes.forEach(([, , parent], i) => {
				if (out.has(parent) && !out.has(i)) {
					out.add(i);
					grew = true;
				}
			});
		}
		return out;
	};
	const host = async (): Promise<PlaceScene> => {
		await session.handle("GET", "/place");
		const place = (session as unknown as { place: LoadedPlace }).place;
		expect(place.stamp).toBe(stamp);
		return wholeScene(place);
	};
	const post = async (body: object) => {
		const answer = (await session.handle("POST", "/place/instance", {
			body: { stamp, ...body },
		})) as Answer;
		stamp = answer.stamp;
		return answer;
	};
	const set = async (index: number, property: string, value: unknown) => {
		const answer = (await session.handle("POST", "/place/property", {
			body: { stamp, index, property, value },
		})) as Answer;
		stamp = answer.stamp;
	};
	const viewer = { scene: await host() };
	/** The host's scene into the viewer's, as what changed: the rows it changed listed last. */
	const taken = async () => {
		const now = await host();
		const patch = diffScene(viewer.scene, now);
		viewer.scene = applyScenePatch(viewer.scene, patch);
		return patch;
	};
	/** A drag of `items` by `m`, written: what shows its undo, and the step that undoes it. */
	const drag = async (items: number[], ids: ReadonlySet<number>, m: Rigid) => {
		const kept: ViewKept = {
			ids,
			by: undone(m),
			held: { rows: keepRows(viewer.scene, ids), words: new Map(), pivots: new Map() },
		};
		const answer = await post({
			kind: "transform",
			index: items[0],
			items,
			by: { position: [...m.t], rotation: [...m.r] },
		});
		expect(answer.undo?.kind).toBe("frames");
		return { kept, step: answer.undo as Record<string, unknown> };
	};
	/**
	 * A step shown in the viewer before it is sent, as the controller's
	 * showKept shows it: what shows the way back, and whether it was to the bit.
	 */
	const show = (kept: ViewKept) => {
		const back: ViewKept = {
			ids: kept.ids,
			by: undone(kept.by),
			held: { rows: keepRows(viewer.scene, kept.ids), words: new Map(), pivots: new Map() },
		};
		const shown = stepShown(viewer.scene, kept);
		viewer.scene = shown.scene;
		return { back, exact: shown.exact };
	};
	return { rand, named, under, host, post, set, viewer, taken, drag, show, stampNow: () => stamp };
}

describe("a drag's undo and redo, shown before the place answers", () => {
	it("shows the rows the place's scene then holds, bit for bit, through drags that turn", async () => {
		const place = await open();
		const { rand, viewer } = place;
		// A Model by its PrimaryPart, one without, a union drawn as two parts, and parts of each shape.
		const items = ["Rig", "Loose", "Joined", "Headed", "Statue", "Ramp", "Ball", "Drum"].map(
			place.named,
		);
		const ids = place.under(items);
		const original = rowsById(viewer.scene);
		// The union is drawn as a mesh made here; some rows are see-through, some MeshParts.
		expect(original.get(place.named("Joined"))?.[0]).toMatch(/^kinds\/mesh:/);
		expect([...original.values()].flat().some((row) => row.startsWith("translucent/"))).toBe(true);
		expect([...original.values()].flat().some((row) => row.includes("/mesh:"))).toBe(true);

		// Three drags, the view taking the place's scene after each, as it does when a drag is answered.
		const drags: Awaited<ReturnType<typeof place.drag>>[] = [];
		const after: Map<number, string[]>[] = [];
		for (let n = 0; n < 3; n++) {
			drags.push(await place.drag(items, ids, anyMove(rand)));
			expect((await place.taken()).changed.length).toBeGreaterThan(8);
			after.push(rowsById(viewer.scene));
			expect(after[n]).not.toEqual(n === 0 ? original : after[n - 1]);
		}

		// Undo, three times before any answer: each shown at once from what the view kept.
		const redo: { kept: ViewKept; step: Record<string, unknown> }[] = [];
		for (let n = 2; n >= 0; n--) {
			const { back, exact } = place.show(drags[n].kept);
			expect(exact).toBe(true);
			// The request then goes out, and the place's scene after it is what the view shows already.
			const answer = await place.post(drags[n].step);
			const scene = await place.host();
			expect(rowsById(viewer.scene)).toEqual(rowsById(scene));
			expect(rowsById(scene)).toEqual(n === 0 ? original : after[n - 1]);
			redo.push({ kept: back, step: answer.undo as Record<string, unknown> });
		}
		// The last answer's scene, taken: nothing in the view changes.
		expect((await place.taken()).changed).toEqual([]);
		expect(rowsById(viewer.scene)).toEqual(original);

		// Redo, all three: each from what the undo it redoes wrote over.
		for (let n = 0; n < 3; n++) {
			const step = redo.pop() as (typeof redo)[number];
			expect(place.show(step.kept).exact).toBe(true);
			await place.post(step.step);
			expect(rowsById(viewer.scene)).toEqual(rowsById(await place.host()));
			expect(rowsById(viewer.scene)).toEqual(after[n]);
		}
		expect((await place.taken()).changed).toEqual([]);
	});

	it("puts the pivots back as the place's scene has them", async () => {
		const place = await open();
		const items = [place.named("Rig"), place.named("Headed")];
		const ids = place.under(items);
		const before = place.viewer.scene.pivots ?? {};
		// The Model's pivot is its PrimaryPart's, and the part's its own.
		expect(before[items[0]]).toHaveLength(12);
		expect(before[items[1]]).toHaveLength(12);
		const made = await place.drag(items, ids, anyMove(place.rand));
		await place.taken();
		const moved = place.viewer.scene.pivots ?? {};
		expect(moved[items[0]]).not.toEqual(before[items[0]]);
		await place.post(made.step);
		const now = (await place.host()).pivots ?? {};
		for (const id of ids) expect(now[id], String(id)).toEqual(before[id]);
	});

	it("is within a float's rounding where the view never held the place's rows", async () => {
		const place = await open();
		const { rand, viewer } = place;
		const items = ["Rig", "Loose", "Joined", "Headed", "Statue"].map(place.named);
		const ids = place.under(items);
		let most = 0;
		for (let n = 0; n < 6; n++) {
			const m = anyMove(rand);
			// The drag itself, on screen as the view moved its rows, against the place's scene after it.
			const local = movedScene(movingScene(viewer.scene, ids), m);
			const made = await place.drag(items, ids, m);
			most = Math.max(most, apart({ ...viewer.scene, ...local }, await place.host(), ids));
			// Undone before the view took the drag's scene: back to the bit, since those rows were the place's.
			viewer.scene = { ...viewer.scene, kinds: local.kinds, translucent: local.translucent };
			const undo = place.show(made.kept);
			expect(undo.exact).toBe(true);
			const answer = await place.post(made.step);
			expect(rowsById(viewer.scene)).toEqual(rowsById(await place.host()));
			// Redone, the view shows the rows the drag left on screen, which were its own sums.
			expect(place.show(undo.back).exact).toBe(true);
			await place.post(answer.undo as object);
			most = Math.max(most, apart(viewer.scene, await place.host(), ids));
			// And the place's scene, taken, stands.
			await place.taken();
			expect(rowsById(viewer.scene)).toEqual(rowsById(await place.host()));
		}
		// A thousandth of a stud is under a pixel at any distance the parts fill the view from.
		expect(most).toBeLessThan(1e-4);
		expect(most).toBeGreaterThan(0);
	});

	it("moves the parts by the step's own move where it cannot put the rows kept back", async () => {
		const place = await open();
		const { rand, viewer } = place;
		const items = ["Rig", "Joined", "Statue"].map(place.named);
		const ids = place.under(items);
		const m = anyMove(rand);
		const made = await place.drag(items, ids, m);
		await place.taken();
		// One of the parts recoloured since: the view's rows of it are not the ones kept moved.
		await place.set(place.named("Hull"), "Color3uint8", [10, 200, 30]);
		await place.taken();
		expect(
			withKept(viewer.scene, (made.kept.held as NonNullable<ViewKept["held"]>).rows),
		).toBeNull();
		const recoloured = rowsById(viewer.scene).get(place.named("Hull"));
		const shown = place.show(made.kept);
		expect(shown.exact).toBe(false);
		// The new colour stays; every row is where the place's scene has it, to a float's rounding.
		expect(rowsById(viewer.scene).get(place.named("Hull"))?.[0].split(",")[12]).toBe(
			recoloured?.[0].split(",")[12],
		);
		await place.post(made.step);
		expect(apart(viewer.scene, await place.host(), ids)).toBeLessThan(1e-4);
		expect((await place.taken()).changed.length).toBeGreaterThan(0);
		// With nothing held at all (a step that was not shown): its move, turned round.
		const back = wayBack(made.kept);
		expect(back.held).toBeNull();
		expect(sameIds(back.ids, new Set(ids))).toBe(true);
		expect(place.show(back).exact).toBe(false);
		// A drag of the same parts by the same move is what that redo is.
		await place.post({
			kind: "transform",
			index: items[0],
			items,
			by: { position: [...m.t], rotation: [...m.r] },
		});
		expect(apart(viewer.scene, await place.host(), ids)).toBeLessThan(1e-4);
	});

	it("takes nothing from rows kept that are not the scene's any more", () => {
		const scene = (rows: number[][]): PlaceScene => {
			const data = new Float32Array(rows.length * SCENE_STRIDE);
			const words = new Uint32Array(data.buffer);
			rows.forEach((row, i) => {
				for (let w = 0; w < SCENE_STRIDE; w++) {
					if (w < 12) data[i * SCENE_STRIDE + w] = row[w];
					else words[i * SCENE_STRIDE + w] = row[w];
				}
			});
			const none = () => ({ data: new Float32Array(0), count: 0 });
			const sets = () =>
				Object.fromEntries(SCENE_KINDS.map((k) => [k, none()])) as PlaceScene["kinds"];
			return {
				kinds: { ...sets(), block: { data, count: rows.length } },
				translucent: sets(),
				centre: [0, 0, 0],
				radius: 10,
				transparent: 0,
			};
		};
		const row = (id: number, x: number, colour = 7) => [
			...[1, 0, 0, 0, 1, 0, 0, 0, 1],
			...[x, 0, 0],
			...[colour, id, 3],
		];
		const was = scene([row(1, 0), row(2, 5), row(2, 6), row(3, 9)]);
		const kept = keepRows(was, new Set([2]));
		expect(kept.kinds.block.count).toBe(2);
		// The same parts moved, listed in another order, as a patched scene lists them: put back where each is.
		const moved = scene([row(3, 9), row(1, 0), row(2, 50), row(2, 60)]);
		const back = withKept(moved, kept) as PlaceScene;
		expect(
			Array.from({ length: 4 }, (_, i) => back.kinds.block.data[i * SCENE_STRIDE + 9]),
		).toEqual([9, 0, 5, 6]);
		// The scene given is left as it was, and the sets nothing was written into are its own.
		expect(moved.kinds.block.data[2 * SCENE_STRIDE + 9]).toBe(50);
		expect(back.kinds.ball).toBe(moved.kinds.ball);
		expect(back.translucent).toEqual(moved.translucent);
		// Fewer rows, more rows, another colour, or the rows in another set: nothing.
		expect(withKept(scene([row(1, 0), row(2, 50)]), kept)).toBeNull();
		expect(withKept(scene([row(2, 50), row(2, 60), row(2, 70)]), kept)).toBeNull();
		expect(withKept(scene([row(2, 50), row(2, 60, 8)]), kept)).toBeNull();
		const elsewhere = scene([row(2, 50)]);
		expect(
			withKept(
				{ ...elsewhere, translucent: scene([row(2, 60)]).kinds, kinds: elsewhere.kinds },
				kept,
			),
		).toBeNull();
		// None of the instances drawn at all: nothing to write, and the scene as it is.
		const empty = keepRows(was, new Set([99]));
		expect(withKept(moved, empty)?.kinds.block).toBe(moved.kinds.block);
	});
});
