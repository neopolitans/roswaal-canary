/**
 * Tiling in the 3D view (viewport/tiling.ts, tileGhosts.ts): what may be
 * tiled, the ghosts' rows, the handles, and Make handing over the moves once.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestTile, setTileStarter, takeTileAsked, tileChange } from "../src/app/placeTile.js";
import { HANDLE_THICK, HandleBuilder } from "../src/extensions/placeEditor/app/viewport/handles.js";
import {
	GhostScene,
	ghostPiece,
	pieceTriangles,
} from "../src/extensions/placeEditor/app/viewport/tileGhosts.js";
import {
	blockOf,
	type TileHandle,
	type TileHost,
	TileSession,
	tilePiece,
} from "../src/extensions/placeEditor/app/viewport/tiling.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { STANDARD_GIZMOS } from "../src/extensions/placeEditor/gizmoColours.js";

const row = (id: number, size: number[], at: number[], colour = 0xff0000ff, look = 5) => [
	size[0],
	0,
	0,
	0,
	size[1],
	0,
	0,
	0,
	size[2],
	...at,
	colour,
	id,
	look,
];
const set = (rows: number[][] = []) => ({ data: instanceData(rows.flat()), count: rows.length });
const kinds = (block: number[][] = [], wedge: number[][] = []) =>
	Object.fromEntries(
		SCENE_KINDS.map((k) => [k, set(k === "block" ? block : k === "wedge" ? wedge : [])]),
	) as PlaceScene["kinds"];
/** Workspace (0): Rail (1) of a Post (2), a glass Pane (3), a Script (4) and two welds (5, 6); Ground (7). */
const scene = {
	kinds: kinds([row(7, [40, 1, 40], [0, -1, 0]), row(2, [8, 3, 1], [0, 2, 0])]),
	translucent: kinds([], [row(3, [4, 1, 1], [1, 2, 0], 0x80ffffff)]),
	centre: [0, 0, 0],
	radius: 10,
	transparent: 0,
	gizmos: {
		attachments: [],
		joints: [
			{ id: 5, ties: [2, 3] },
			{ id: 6, ties: [2, 7] },
		],
	},
} as unknown as PlaceScene;
const outline = {
	classes: ["Workspace", "Model", "Part", "Script", "WeldConstraint", "Lighting"],
	nodes: [
		[0, "Workspace", -1, 0],
		[1, "Rail", 0, 0],
		[2, "Post", 1, 0],
		[2, "Pane", 1, 0],
		[3, "Run", 1, 0],
		[4, "Inner", 1, 0],
		[4, "Outer", 1, 0],
		[2, "Ground", 0, 0],
		[5, "Lighting", -1, 0],
	] as [number, string, number, number][],
};
const under = (rows: readonly number[]) =>
	new Set(rows.flatMap((i) => (i === 1 ? [1, 2, 3, 4, 5, 6] : [i])));
const place = { ...scene, outline };

describe("what may be tiled", () => {
	it("is read once: its rows, its scripts, and the joints that reach outside", () => {
		expect(tilePiece(place, [2, 1], under)).toMatchObject({
			items: [1],
			name: "Rail",
			scripts: 1,
			joints: 1,
		});
		// Both picked: the weld between them is inside.
		expect(tilePiece(place, [1, 7], under)).toMatchObject({
			items: [1, 7],
			name: "Ground",
			joints: 0,
		});
	});

	it("is only what is in Workspace, and small enough to copy", () => {
		expect(tilePiece(place, [8], under)).toMatch(/Workspace/);
		expect(tilePiece(place, [0], under)).toMatch(/Workspace/);
		const many = () => new Set(Array.from({ length: 2001 }, (_, i) => i % 8));
		expect(typeof tilePiece(place, [1], many)).toBe("object");
		const outsize = new Set([1]);
		Object.defineProperty(outsize, "size", { value: 2001 });
		expect(tilePiece(place, [1], () => outsize)).toMatch(/2,001 instances/);
	});
});

describe("the ghosts' rows", () => {
	const piece = ghostPiece(scene, new Set([2, 3]));
	const move = (x: number) => ({ r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, 0, 0] });

	it("are the piece's, solid, and after the place's own", () => {
		expect(piece.map((p) => [p.kind, p.count])).toEqual([
			["block", 1],
			["wedge", 1],
		]);
		expect(pieceTriangles(piece, () => 0)).toBe(20);
		const ghosts = new GhostScene(scene, piece, 4);
		const shown = ghosts.show([move(8), move(16)]);
		expect(shown.kinds.block.count).toBe(2 + 4);
		expect(shown.kinds.wedge.count).toBe(4);
		expect(shown.translucent).toBe(scene.translucent);
		const { data } = shown.kinds.block;
		expect(data.slice(0, 2 * SCENE_STRIDE)).toEqual(scene.kinds.block.data);
		const words = new Uint32Array(data.buffer);
		for (const [i, x] of [
			[2, 8],
			[3, 16],
		]) {
			expect([...data.subarray(i * SCENE_STRIDE, i * SCENE_STRIDE + 12)]).toEqual(
				row(0, [8, 3, 1], [x, 2, 0]).slice(0, 12),
			);
			expect(words[i * SCENE_STRIDE + 13]).toBe(0xfffffffe);
			expect(words[i * SCENE_STRIDE + 12] >>> 24).toBe(255);
		}
		// Room for more, of no size.
		expect([...data.subarray(4 * SCENE_STRIDE, 4 * SCENE_STRIDE + 9)]).toEqual(Array(9).fill(0));
	});

	it("are written where they are, so a view follows them, and leave the place as it was", () => {
		const was = scene.kinds.block.data.slice();
		const ghosts = new GhostScene(scene, piece, 4);
		const first = ghosts.show([move(8), move(16), move(24)]);
		const again = ghosts.show([move(9)]);
		expect(again).toBe(first);
		const { data } = again.kinds.block;
		expect(data[2 * SCENE_STRIDE + 9]).toBe(9);
		expect(data[3 * SCENE_STRIDE]).toBe(0);
		expect(scene.kinds.block.data).toEqual(was);
	});

	it("has room for twice what is asked, and no more than the most", () => {
		expect(GhostScene.roomFor(4, 499)).toBe(16);
		expect(GhostScene.roomFor(40, 499)).toBe(80);
		expect(GhostScene.roomFor(400, 499)).toBe(499);
		expect(GhostScene.roomFor(1, 1)).toBe(1);
	});
});

describe("a session", () => {
	let frames: (() => void)[] = [];
	beforeEach(() => {
		frames = [];
		vi.stubGlobal("requestAnimationFrame", (run: () => void) => frames.push(run));
	});
	const start = () => {
		const view = { setScene: vi.fn(), moveRows: vi.fn(() => true) };
		const made: unknown[] = [];
		let answer: (made: boolean) => void = () => undefined;
		const host: TileHost = {
			view: () => view as never,
			scene: () => scene,
			box: () => instanceData(row(0, [8, 3, 1], [0, 2, 0])),
			world: () => false,
			snap: () => ({ move: 0.5, rotate: 15 }),
			shot: () => null,
			clear: () => true,
			eye: () => [0, 2, 100],
			// A page whose pixels are studs, looked at straight on.
			ray: (x, y) => [x / 100, y / 100, -1],
			gizmoSize: () => 1,
			colours: () => STANDARD_GIZMOS,
			meshTriangles: () => 0,
			redraw: () => undefined,
			make: (moves) =>
				new Promise((done) => {
					made.push(moves);
					answer = done;
				}),
			cancelled: vi.fn(),
		};
		const found = tilePiece(place, [1], under);
		if (typeof found === "string") throw new Error(found);
		const session = new TileSession(found, host);
		const tick = () => {
			for (const run of frames.splice(0)) run();
		};
		return { session, view, made, answer: (yes: boolean) => answer(yes), host, tick };
	};

	it("gives the scene once and then its rows, one time a frame", () => {
		const { session, view, tick } = start();
		expect(view.setScene).toHaveBeenCalledTimes(1);
		session.set("gap", 1);
		session.set("gap", 2);
		session.nudge("gap", 1);
		tick();
		expect(session.getState().recipe.gap).toBe(2.5);
		expect(view.moveRows).toHaveBeenCalledTimes(1);
		// Past the room there is.
		session.set("n", 60);
		tick();
		expect(view.setScene).toHaveBeenCalledTimes(2);
	});

	it("says what will be copied that may not be wanted", () => {
		const { session } = start();
		expect(session.getState().warnings).toEqual([
			"4 scripts will be copied",
			"1 joint reaches outside: copies will join the same parts",
		]);
	});

	it("follows a handle, to the snap, and puts it back at Esc", () => {
		const { session } = start();
		session.begin("n", 36, 0);
		session.dragTo(36 + 17, 0);
		expect(session.getState().recipe.n).toBe(7);
		session.dragTo(36 - 60, 0);
		expect(session.getState().recipe).toMatchObject({ dir: -1 });
		expect(session.drop()).toBe(true);
		expect(session.getState().recipe).toMatchObject({ n: 5, dir: 1 });
		session.begin("gap", 8, 0);
		session.dragTo(9.3, 0);
		session.release();
		expect(session.getState().recipe.gap).toBe(1.5);
		expect(session.drop()).toBe(false);
	});

	it("outlines each copy where it would be, and none once it is over", () => {
		const { session } = start();
		session.set("n", 3);
		const boxes = session.copyBoxes();
		expect(boxes.length).toBe(2 * SCENE_STRIDE);
		expect(boxes[SCENE_STRIDE + 9] - boxes[9]).toBeCloseTo(8);
		session.end();
		expect(session.copyBoxes().length).toBe(0);
	});

	it("draws the handle under the pointer or held thicker, and the others thinner beside one held", () => {
		const { session, host } = start();
		const thick = (hover?: TileHandle) => {
			const built = new HandleBuilder();
			session.draw(built, host.eye(), hover);
			// The Count arrow's shaft, along X, and the others'.
			const { cylinder } = built.build(host.eye());
			const rows = Array.from({ length: cylinder.length / SCENE_STRIDE }, (_, i) =>
				cylinder.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE),
			);
			const across = (r: Float32Array) => Math.hypot(r[3], r[4], r[5]);
			const count = rows.filter((r) => Math.abs(r[0]) > 1e-3).map(across);
			const rest = rows.filter((r) => Math.abs(r[0]) <= 1e-3).map(across);
			return [Math.max(...count), Math.min(...rest)];
		};
		const [count, rest] = thick();
		const [hovered, beside] = thick("n");
		expect(hovered / count).toBeCloseTo(HANDLE_THICK.hot);
		expect(beside).toBeCloseTo(rest);
		session.begin("n", 36, 0);
		const [held, aside] = thick();
		expect(held / count).toBeCloseTo(HANDLE_THICK.hot);
		expect(aside / rest).toBeCloseTo(HANDLE_THICK.aside);
	});

	it("sends once however often Make is pressed, takes no change meanwhile, and is there again if refused", async () => {
		const { session, made, answer } = start();
		void session.make();
		void session.make();
		session.set("n", 9);
		session.cancel();
		expect(made).toHaveLength(1);
		expect(made[0]).toHaveLength(4);
		expect(session.getState()).toMatchObject({ making: true, total: 5 });
		answer(false);
		await Promise.resolve();
		await vi.waitFor(() => expect(session.getState().making).toBe(false));
		session.set("n", 9);
		expect(session.getState().total).toBe(9);
	});

	it("reads a box's axes exactly where they are square", () => {
		const block = blockOf(instanceData([0, 0, -8, 0, 3, 0, 0.5, 0, 0, 1, 2, 3, 0, 0, 0]));
		expect(block.axes).toEqual([
			[0, 0, -1],
			[0, 1, 0],
			[1, 0, 0],
		]);
		expect(block.size).toEqual([8, 3, 0.5]);
	});
});

describe("asked for from DataModel", () => {
	it("waits for a view that has drawn that version, once", () => {
		const asked = { stamp: "a", items: [1] };
		expect(requestTile(asked, 0)).toBe("waiting");
		expect(takeTileAsked("b", 1)).toBeNull();
		expect(takeTileAsked("a", 1)).toEqual(asked);
		expect(takeTileAsked("a", 1)).toBeNull();
		const stop = setTileStarter(() => true);
		expect(requestTile(asked)).toBe("done");
		stop();
		expect(requestTile(asked, 0)).toBe("waiting");
		expect(takeTileAsked("a", 60_000)).toBeNull();
	});

	it("names the Folder for the piece, no longer than a name may be", () => {
		const made = { items: [3], name: "x".repeat(100), moves: [] };
		expect(tileChange(made)).toMatchObject({ index: 3, name: `${"x".repeat(94)} tiles` });
	});
});
