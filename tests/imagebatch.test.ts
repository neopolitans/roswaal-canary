/**
 * Decals and Textures by texture (imagesByTextureTest): which images may be
 * laid in any order, the buffer laid out by texture, each texture's runs a
 * frame, and the layers that keep the order where two images may meet.
 */

import { describe, expect, it } from "vitest";

import {
	cullInto,
	imageBatch,
	quadsOverlap,
	screenLayers,
	screenRects,
	textureGroups,
	textureRuns,
	unitPlanes,
	zIndexOrder,
} from "../src/extensions/placeEditor/app/viewport/imageBatch.js";
import { imageQuads } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { SceneImage } from "../src/extensions/placeEditor/core/scene.js";

/** A square facing +Z, `size` studs, its middle at x, y, z. */
function square(
	asset: string,
	part: number,
	[x, y, z]: number[],
	more: Partial<SceneImage> = {},
	size = 2,
): SceneImage {
	const h = size / 2;
	return {
		asset,
		part,
		corners: [x - h, y + h, z, x + h, y + h, z, x + h, y - h, z, x - h, y - h, z],
		uv: [0, 0, 1, 0, 1, 1, 0, 1],
		normal: [0, 0, 1],
		tint: [1, 1, 1],
		alpha: 1,
		layer: "solid",
		...more,
	};
}

const batchOf = (images: SceneImage[], blocks: number[]) => {
	const { quads } = imageQuads(images);
	return { quads, batch: imageBatch(quads, images, (part) => blocks.includes(part)) };
};

describe("images by texture", () => {
	it("keep the order of images stacked on one face, coplanar and overlapping, or not on a block", () => {
		const images = [
			square("a", 1, [0, 0, 0]),
			// On the same face: a stack with the first.
			square("b", 1, [0, 0, 0], { zIndex: 3 }),
			// Another part's face in the same plane, overlapping: in the stack too.
			square("c", 2, [1, 0, 0.01]),
			// Beside them, meeting along an edge: free.
			square("a", 3, [3, 0, 0]),
			// In front, in another plane: free.
			square("b", 4, [0, 0, 1]),
			// On a part that is not a block (a fully transparent one): ordered.
			square("a", 5, [10, 0, 0]),
			// See-through.
			square("b", 6, [0, 0, 5], { layer: "seeThrough" }),
		];
		const { batch } = batchOf(images, [1, 2, 3, 4, 6]);
		expect(batch.stacks).toBe(1);
		expect(batch.stacked).toBe(3);
		expect([...batch.stack]).toEqual([0, 0, 0, -1, -1, -1, -1]);
		expect(batch.zStacks).toEqual([true]);
		expect(batch.ordered).toEqual([0, 1, 2, 5]);
		expect(batch.seeThrough).toEqual([6]);
		expect(batch.kept).toEqual([0, 1, 2, 5, 6]);
		// The free ones first, by texture; then the ordered, then the see-through.
		expect([...batch.quadAt]).toEqual([3, 4, 0, 5, 1, 2, 6]);
		expect([...batch.quadAt].map((q) => batch.slotOf[q])).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(batch.textures.map((t) => t.asset)).toEqual(["a", "b"]);
	});

	it("tell quads that overlap from quads that only meet", () => {
		const m = [0, 0, 1];
		const at = (x: number, y: number) => square("a", 0, [x, y, 0]).corners;
		expect(quadsOverlap(at(0, 0), at(1, 1), m)).toBe(true);
		expect(quadsOverlap(at(0, 0), at(2, 0), m)).toBe(false);
		expect(quadsOverlap(at(0, 0), at(2.5, 0), m)).toBe(false);
		// A diamond whose box overlaps a square's corner, but not the square.
		const diamond = [2.2, 0.2, 0, 3.2, 1.2, 0, 2.2, 2.2, 0, 1.2, 1.2, 0];
		expect(quadsOverlap(at(0, 0), diamond, m)).toBe(false);
	});

	it("draw each texture from its first chunk in view to its last, cut only past the render distance", () => {
		// One texture's quads in a row along x, 100 studs apart: chunks of their own.
		const images = [0, 1, 2, 3, 4].map((k) => square("a", k, [k * 100, 0, 0]));
		const { quads, batch } = batchOf(images, [0, 1, 2, 3, 4]);
		expect(batch.textures[0].chunks.length / 7).toBe(5);
		const runs: number[] = [];
		textureRuns(batch, 0, quads, null, null, runs);
		expect(runs).toEqual([0, 5]);
		// Past 250 studs from the first: the last two left out, the run cut there.
		textureRuns(batch, 0, quads, null, { from: [0, 0, 0], distance: 250 }, runs);
		expect(runs).toEqual([0, 3]);
		// From the middle, both ends past it: only the middle three.
		textureRuns(batch, 0, quads, null, { from: [200, 0, 0], distance: 150 }, runs);
		expect(runs).toEqual([1, 3]);
	});

	it("join chunks out of view between two in view, and leave those at the ends", async () => {
		const { sidePlanes } = await import("../src/extensions/placeEditor/app/viewport/culling.js");
		const { multiply, perspective, lookAt } = await import(
			"../src/extensions/placeEditor/app/viewport/math.js"
		);
		// Quads far ahead along x, and one above the view among them: those in
		// view and every quad between them in the buffer drawn, no more.
		const at = [
			[-400, 0],
			[-150, 0],
			[0, 400],
			[150, 0],
			[400, 0],
		];
		const images = at.map(([x, y], k) => square("a", k, [x, y, -500]));
		const { quads, batch } = batchOf(images, [0, 1, 2, 3, 4]);
		const vp = multiply(perspective(0.8, 1, 0.1, 5000, true, true), lookAt([0, 0, 0], [0, 0, -1]));
		const planes = sidePlanes(vp);
		const { sphereInView } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const seen = quads.map((q) => sphereInView(planes, q.centre, q.radius ?? 0));
		expect(seen).toEqual([false, true, false, true, false]);
		const slots = [1, 3].map((q) => batch.slotOf[q]);
		const first = Math.min(...slots);
		const runs: number[] = [];
		textureRuns(batch, 0, quads, planes, null, runs);
		expect(runs).toEqual([first, Math.max(...slots) - first + 1]);
		// The ends, out of view, are not drawn.
		for (const q of [0, 4]) {
			const s = batch.slotOf[q];
			expect(s < runs[0] || s >= runs[0] + runs[1]).toBe(true);
		}
	});

	it("lay quads that may cover one pixel in the order given, the rest by texture", () => {
		const images = [
			square("a", 0, [0, 0, -10]),
			square("b", 1, [0.5, 0, -9]),
			square("a", 2, [0, 0, -8]),
			// Far to the side: meets none.
			square("b", 3, [6, 0, -10]),
		];
		const vp = new Float32Array([0.1, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0]);
		// Orthographic-ish: w = -z, so x/w and y/w are 0.1 x / -z.
		const order = [0, 1, 2, 3];
		const rects = new Float64Array(16);
		screenRects(order, images, vp, 0, [0.001, 0.001], rects);
		const out: number[] = [];
		const groups: number[] = [];
		const tex = Int32Array.from([0, 1, 0, 1]);
		screenLayers(order, rects, tex, new Int32Array(4), out, groups);
		// Layer 0: quad 0 and quad 3; then 1, then 2.
		expect(out).toEqual([0, 3, 1, 2]);
		expect(groups).toEqual([0, 1, 0, 1, 1, 1, 2, 1, 1, 3, 1, 0]);
		textureGroups(order, tex, out, groups);
		expect(out).toEqual([0, 2, 1, 3]);
		expect(groups).toEqual([0, 2, 0, 2, 2, 1]);
	});

	it("make a quad reaching behind the eye cover the whole screen", () => {
		const images = [square("a", 0, [0, 0, 0.5], {}, 4)];
		const vp = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0]);
		const rects = new Float64Array(4);
		screenRects([0], images, vp, 0, [0, 0], rects);
		expect([...rects]).toEqual([
			Number.NEGATIVE_INFINITY,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
			Number.POSITIVE_INFINITY,
		]);
	});

	it("order a stack by ZIndex in the places its quads hold, ties as they were", () => {
		const images = [
			square("a", 1, [0, 0, 0], { zIndex: 5 }),
			square("b", 1, [0, 0, 0]),
			square("c", 1, [0, 0, 0], { zIndex: 5 }),
			square("d", 9, [0, 0, -4]),
		];
		const { batch } = batchOf(images, [1]);
		const order = [3, 0, 1, 2];
		zIndexOrder(batch, order);
		expect(order).toEqual([3, 1, 0, 2]);
	});

	it("read a Decal's ZIndex where it is not 1", async () => {
		const { faceImages } = await import("../src/extensions/placeEditor/core/scene.js");
		const child = (z: number | null) => ({
			className: "Decal",
			children: [],
			props: new Map<string, { value: unknown }>([
				["Texture", { value: "rbxassetid://5" }],
				...(z === null ? [] : [["ZIndex", { value: z }] as [string, { value: unknown }]]),
			]),
		});
		const part = { children: [child(null), child(1), child(4)] } as unknown as Parameters<
			typeof faceImages
		>[0];
		const found = faceImages(part, 1, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0], [2, 2, 2]);
		expect(found.map((i) => i.zIndex)).toEqual([undefined, undefined, 4]);
	});
	it("cull the batch's lists as imageOrderInto does, farthest first", async () => {
		const { imageOrder } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const { sidePlanes } = await import("../src/extensions/placeEditor/app/viewport/culling.js");
		const { multiply, perspective, lookAt } = await import(
			"../src/extensions/placeEditor/app/viewport/math.js"
		);
		const images = Array.from({ length: 40 }, (_, k) =>
			square(k % 3 ? "a" : "b", k, [
				((k * 37) % 41) - 20,
				((k * 13) % 7) - 3,
				-5 - ((k * 29) % 60),
			]),
		);
		const { quads } = imageQuads(images);
		const vp = multiply(
			perspective(0.9, 1.5, 0.1, 1000, true, true),
			lookAt([0, 0, 0], [0, 0, -1]),
		);
		const planes = sidePlanes(vp);
		const ready = (asset: string) => asset !== "b";
		const reach = { from: [1, 2, 3], distance: 50 };
		const want = imageOrder(quads, "solid", [1, 2, 3], ready, planes, 50);
		const out: number[] = [];
		const all = quads.map((_, i) => i);
		cullInto(
			out,
			new Float64Array(40),
			quads,
			all,
			[1, 2, 3],
			ready,
			unitPlanes(planes, new Float64Array(16)),
			reach,
		);
		expect(out).toEqual(want);
		expect(out.length).toBeGreaterThan(3);
		expect(out.length).toBeLessThan(27);
		// No eye: in the list's order.
		cullInto(out, new Float64Array(40), quads, all, null, ready, null, null);
		expect(out).toEqual(all.filter((i) => ready(quads[i].asset)));
	});
});
