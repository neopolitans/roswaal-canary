/**
 * Where the canvas puts a graph and how a wire reads beside a node.
 *
 * Fit used to frame the graph between the docks only, so a window floating
 * over the canvas still covered nodes, and a graph just made opened with its
 * Script Start half under the Project card. And a wire drawn under a node came
 * out of its far side level with a pin there, and looked wired to it.
 */

import { describe, expect, it } from "vitest";

import {
	clearOf,
	fitView,
	graphExtent,
	nodeBounds,
	type Rect,
	segmentHitsRect,
	startView,
	UNDERPASS,
	underpasses,
	wireRoute,
} from "../src/app/geometry.js";
import { NODE, ZOOM } from "../src/app/layers.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { execReach } from "../src/core/pinLayout.js";
import type { GraphNode } from "../src/core/schema.js";

const registry = createRegistry();
const node = (id: string, def: string, x: number, y: number): GraphNode => ({ id, def, x, y });

const overlaps = (a: Rect, b: Rect) =>
	a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe("the part of the canvas nothing covers", () => {
	const area: Rect = { x: 0, y: 60, w: 1400, h: 800 };
	const project: Rect = { x: 50, y: 60, w: 260, h: 700 };
	const inspector: Rect = { x: 1080, y: 60, w: 310, h: 800 };

	it("is between the docks", () => {
		expect(clearOf(area, [project, inspector])).toEqual({ x: 310, y: 60, w: 770, h: 800 });
	});

	it("keeps clear of a window floating over the graph", () => {
		const refactor: Rect = { x: 340, y: 64, w: 340, h: 330 };
		const free = clearOf(area, [project, inspector, refactor]);
		for (const cover of [project, inspector, refactor]) expect(overlaps(free, cover)).toBe(false);
		// Below the window, which leaves more than beside it.
		expect(free).toEqual({ x: 310, y: 394, w: 770, h: 466 });
	});

	it("keeps the side a fit scores best: a wide graph above or below, a tall one beside", () => {
		const window: Rect = { x: 600, y: 400, w: 200, h: 200 };
		const wide = clearOf(area, [window], (r) => Math.min(r.w / 1000, r.h / 100));
		expect(wide).toEqual({ x: 0, y: 60, w: 1400, h: 340 });
		const tall = clearOf(area, [window], (r) => Math.min(r.w / 100, r.h / 1000));
		expect(tall).toEqual({ x: 0, y: 60, w: 600, h: 800 });
	});

	it("passes over a cover with no side left, rather than leaving nowhere", () => {
		expect(clearOf(area, [{ x: -10, y: 0, w: 2000, h: 2000 }])).toEqual(area);
		expect(clearOf(area, [])).toEqual(area);
	});
});

describe("fitting and starting a graph", () => {
	it("measures a graph's nodes with their execution pins, and its comments", () => {
		const begin = node("a", "script.begin", 100, 50);
		const box = nodeBounds(begin, registry);
		const reach = execReach(NODE);
		const extent = graphExtent([begin], [], registry);
		expect(extent?.x).toBeCloseTo(box.x - reach);
		expect(extent?.y).toBe(box.y);
		expect(extent?.w).toBeCloseTo(box.w + reach * 2);
		expect(extent?.h).toBe(box.h);
		const comment = { x: -200, y: -100, w: 50, h: 50 };
		const both = graphExtent([begin], [comment], registry);
		expect(both?.x).toBe(-200);
		expect(both?.y).toBe(-100);
		expect(graphExtent([], [], registry)).toBeNull();
	});

	it("frames a graph whole and centred in the free part, never past 100%", () => {
		const free: Rect = { x: 300, y: 70, w: 800, h: 600 };
		const big = fitView(free, { x: 0, y: 0, w: 1600, h: 600 }, ZOOM);
		expect(big.zoom).toBe(0.5);
		expect(big.x).toBe(300);
		expect(big.y).toBe(70 + (600 - 300) / 2);
		const small = fitView(free, { x: 10, y: 10, w: 100, h: 100 }, ZOOM);
		expect(small.zoom).toBe(1);
		// Its middle on the free part's middle.
		expect(small.x + 60 * small.zoom).toBe(free.x + free.w / 2);
		expect(small.y + 60 * small.zoom).toBe(free.y + free.h / 2);
	});

	it("starts a new graph with its top-left at the free part's", () => {
		const view = startView({ x: 320, y: 70, w: 700, h: 600 }, { x: -19, y: 40 }, 1);
		expect(view).toEqual({ x: 339, y: 30, zoom: 1 });
	});
});

describe("a wire passing under a node", () => {
	it("runs from one pin to the other in every style", () => {
		const a = { x: 0, y: 0 };
		const b = { x: 400, y: 120 };
		for (const style of ["curved", "rigid", "angular"] as const) {
			const route = wireRoute(a, b, style);
			expect(route[0], style).toEqual(a);
			expect(route.at(-1), style).toEqual(b);
		}
	});

	it("knows when a segment enters a box", () => {
		const box: Rect = { x: 10, y: 10, w: 20, h: 20 };
		expect(segmentHitsRect({ x: 0, y: 20 }, { x: 40, y: 20 }, box)).toBe(true);
		expect(segmentHitsRect({ x: 0, y: 0 }, { x: 40, y: 5 }, box)).toBe(false);
		expect(segmentHitsRect({ x: 15, y: 15 }, { x: 16, y: 16 }, box)).toBe(true);
		expect(segmentHitsRect({ x: 0, y: 40 }, { x: 40, y: 0 }, box)).toBe(true);
	});

	it("is cut back round a node it crosses, and not round its own or one it misses", () => {
		const a = { x: 0, y: 100 };
		const b = { x: 800, y: 100 };
		const boxes: Rect[] = [
			{ x: -200, y: 80, w: 200, h: 60 }, // its own source
			{ x: 300, y: 60, w: 200, h: 120 }, // in the way
			{ x: 300, y: 400, w: 200, h: 120 }, // well below
			{ x: 800, y: 80, w: 200, h: 60 }, // its own target
		];
		const route = wireRoute(a, b, "curved");
		const cuts = underpasses(route, boxes, new Set([0, 3]));
		expect(cuts.map((cut) => cut.node)).toEqual([1]);
		// Wider than the node by more than an execution pin hangs off it, so
		// the wire stops short of any pin on its far side.
		expect(cuts[0].x).toBe(300 - UNDERPASS.x);
		expect(UNDERPASS.x).toBeGreaterThan(execReach(NODE));
		expect(cuts[0].w).toBe(200 + UNDERPASS.x * 2);
		// Its own nodes, with nothing skipped, would be cut too.
		expect(underpasses(route, boxes, new Set()).map((cut) => cut.node)).toEqual([0, 1, 3]);
	});

	it("is cut back round a node it only grazes, where a pin would be", () => {
		// Running just past a node's right edge, through where its outputs hang.
		const route = wireRoute({ x: 0, y: 0 }, { x: 0, y: 300 }, "rigid");
		const node = { x: -300, y: 100, w: 290, h: 80 };
		expect(underpasses(route, [node], new Set())).toHaveLength(1);
	});
});
