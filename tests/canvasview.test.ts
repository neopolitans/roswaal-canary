/**
 * Where the canvas puts a graph and how a wire reads beside a node.
 *
 * Fit used to frame the graph between the docks only, so a window floating
 * over the canvas still covered nodes, and a graph just made opened with its
 * Script Start half under the Project card. And a wire drawn under a node came
 * out of its far side level with a pin there, and looked wired to it.
 *
 * Then (canary.253's review): a wire cut back round a node still came out of
 * Sequence level with Then 1, so the stretch under a node is drawn over it,
 * faint and dashed; and beside the Inspector a fit put a small graph in the
 * strip below it, low under an empty space, with the outer half of every
 * execution pin left out of what it measured.
 */

import { describe, expect, it } from "vitest";

import {
	clearOf,
	EDGE_BAND,
	FIT_MARGIN,
	fitFree,
	fitView,
	graphExtent,
	nodeBounds,
	type Rect,
	segmentHitsRect,
	startView,
	UNDERPASS,
	UNDERPASS_INSET,
	UNDERPASS_STROKE,
	underpasses,
	wirePath,
	wireRoute,
} from "../src/app/geometry.js";
import { NODE, ZOOM } from "../src/app/layers.js";
import { nodeColor, pinColor } from "../src/app/palette.js";
import { graphSvg } from "../src/core/docs/preview.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { execOuter, execReach } from "../src/core/pinLayout.js";
import { emptyScript, type GraphNode, type NodeScript } from "../src/core/schema.js";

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

	it("keeps the bigger side where a fit shows the graph at 100% in either", () => {
		// An Inspector as tall as what it holds, so the strip below it is wider
		// than the part beside it: a small graph is at 100% in both, and goes
		// beside it, in the whole height, not low in the strip.
		const canvas: Rect = { x: 0, y: 60, w: 1500, h: 780 };
		const shortInspector: Rect = { x: 1140, y: 60, w: 350, h: 500 };
		const extent: Rect = { x: 0, y: 0, w: 800, h: 150 };
		const free = fitFree(canvas, [shortInspector], extent, ZOOM);
		expect(free).toEqual({
			x: FIT_MARGIN,
			y: 60 + FIT_MARGIN,
			w: 1140 - FIT_MARGIN * 2,
			h: 780 - FIT_MARGIN * 2,
		});
		const view = fitView(free, extent, ZOOM);
		expect(view.zoom).toBe(1);
		// Centred both ways in it.
		expect(view.y + (extent.h * view.zoom) / 2).toBe(free.y + free.h / 2);
		expect(view.x + (extent.w * view.zoom) / 2).toBe(free.x + free.w / 2);
		// A graph too wide for beside it still goes below, where it is shown larger.
		const wide = fitFree(canvas, [shortInspector], { x: 0, y: 0, w: 1400, h: 150 }, ZOOM);
		expect(wide.y).toBe(560 + FIT_MARGIN);
	});

	it("keeps its margin from a cover on every side, after choosing a side", () => {
		const canvas: Rect = { x: 0, y: 60, w: 1500, h: 780 };
		const inspector: Rect = { x: 1140, y: 60, w: 350, h: 780 };
		const window: Rect = { x: 200, y: 60, w: 500, h: 300 };
		const extent: Rect = { x: 0, y: 0, w: 1000, h: 300 };
		const free = fitFree(canvas, [inspector, window], extent, ZOOM);
		for (const cover of [inspector, window]) {
			const grown = {
				x: cover.x - FIT_MARGIN + 1,
				y: cover.y - FIT_MARGIN + 1,
				w: cover.w + FIT_MARGIN * 2 - 2,
				h: cover.h + FIT_MARGIN * 2 - 2,
			};
			expect(overlaps(free, grown)).toBe(false);
		}
		expect(free.y).toBe(360 + FIT_MARGIN);
		expect(free.x + free.w).toBe(1140 - FIT_MARGIN);
	});

	it("passes over a cover with no side left, rather than leaving nowhere", () => {
		expect(clearOf(area, [{ x: -10, y: 0, w: 2000, h: 2000 }])).toEqual(area);
		expect(clearOf(area, [])).toEqual(area);
	});
});

describe("fitting and starting a graph", () => {
	it("measures a graph's nodes with the whole of their execution pins, and its comments", () => {
		const begin = node("a", "script.begin", 100, 50);
		const box = nodeBounds(begin, registry);
		// Past the wire's end at the triangle's middle, to its far point.
		const reach = execOuter(NODE);
		expect(reach).toBeGreaterThan(execReach(NODE));
		expect(reach).toBeCloseTo(NODE.execGap + NODE.pinSlot * NODE.execAspect);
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
		// Wider than the node by more than the whole of an execution pin, so
		// the wire stops short of any pin on its far side.
		expect(cuts[0].x).toBe(300 - UNDERPASS.x);
		expect(UNDERPASS.x).toBeGreaterThan(execOuter(NODE));
		expect(cuts[0].w).toBe(200 + UNDERPASS.x * 2);
		// Its own nodes, with nothing skipped, would be cut too.
		expect(underpasses(route, boxes, new Set()).map((cut) => cut.node)).toEqual([0, 1, 3]);
	});

	it("is left whole along a node's top or bottom, where no pin is, and runs on behind it", () => {
		// Completed's wire level with Get Full Name's top edge (the author, 10 Dec 2026).
		const node = { x: 300, y: 100, w: 200, h: NODE.headerHeight + NODE.rowHeight + NODE.footer };
		const level = (y: number) => [
			{ x: 0, y },
			{ x: 800, y },
		];
		expect(underpasses(level(100), [node], new Set())).toEqual([]);
		expect(underpasses(level(100 + EDGE_BAND.top), [node], new Set())).toEqual([]);
		expect(underpasses(level(100 + node.h - 1), [node], new Set())).toEqual([]);
		// Level with the header's flow arrows, or a row's pins: cut, as ever.
		expect(underpasses(level(100 + NODE.headerHeight / 2), [node], new Set())).toHaveLength(1);
		expect(
			underpasses(level(100 + NODE.headerHeight + NODE.rowHeight / 2), [node], new Set()),
		).toHaveLength(1);
		// The bands keep clear of every pin.
		expect(EDGE_BAND.top).toBeLessThan(NODE.headerHeight / 2 - NODE.pinSlot / 2);
		expect(EDGE_BAND.bottom).toBeLessThan(NODE.footer + NODE.rowHeight / 2 - NODE.pinSlot / 2);
		// A header alone has its arrows level with its middle: no bottom band.
		const header = { x: 300, y: 100, w: 200, h: NODE.headerHeight };
		expect(underpasses(level(100 + NODE.headerHeight - 4), [header], new Set())).toHaveLength(1);
		// A wire that dips from the band into the node is cut.
		const dip = [
			{ x: 0, y: 101 },
			{ x: 400, y: 160 },
			{ x: 800, y: 101 },
		];
		expect(underpasses(dip, [node], new Set())).toHaveLength(1);
	});

	it("is cut back round a node it only grazes, where a pin would be", () => {
		// Running just past a node's right edge, through where its outputs hang.
		const route = wireRoute({ x: 0, y: 0 }, { x: 0, y: 300 }, "rigid");
		const node = { x: -300, y: 100, w: 290, h: 80 };
		expect(underpasses(route, [node], new Set())).toHaveLength(1);
	});
});

describe("the stretch of a wire under a node, drawn over it", () => {
	it("is the node drawn in from its edges, clear of the pins balanced on them", () => {
		const route = wireRoute({ x: 0, y: 100 }, { x: 800, y: 100 }, "curved");
		const [cut] = underpasses(route, [{ x: 300, y: 60, w: 200, h: 120 }], new Set());
		expect(cut.inner).toEqual({
			x: 300 + UNDERPASS_INSET.x,
			y: 60 + UNDERPASS_INSET.y,
			w: 200 - UNDERPASS_INSET.x * 2,
			h: 120 - UNDERPASS_INSET.y * 2,
		});
		// Past a data pin's dot, which is half inside the node.
		expect(UNDERPASS_INSET.x).toBeGreaterThan(NODE.pinRadius);
		// The gap a wire leaves round a node's side is the cut outside it and
		// the inset inside it: never touching an arrowhead, and no wider than
		// reads as one wire passing under.
		expect(UNDERPASS.x + UNDERPASS_INSET.x).toBeLessThan(48);
	});

	it("is left out over a node too small to hold any, and never cuts a wire that only grazes one", () => {
		const route = wireRoute({ x: 0, y: 10 }, { x: 400, y: 10 }, "curved");
		const knot = { x: 190, y: 2, w: 16, h: 16 };
		expect(underpasses(route, [knot], new Set())[0].inner).toBeNull();
		// Just past a node's right edge, through where its outputs hang: left
		// whole. Cut, the wire into the landing page's Print lost its end where
		// it curls past Concatenate (6 Dec 2026).
		const down = [
			{ x: 0, y: 0 },
			{ x: 0, y: 300 },
		];
		expect(underpasses(down, [{ x: -300, y: 100, w: 295, h: 80 }], new Set())).toEqual([]);
	});

	it("is drawn in the documentation's graphs as on the canvas", () => {
		// A Print in the way of a wire from one Print to another, level with it.
		const script: NodeScript = {
			...emptyScript("Under", "under"),
			nodes: [
				node("a", "debug.print", 0, 0),
				node("b", "debug.print", 300, 0),
				node("c", "debug.print", 600, 0),
			],
			links: [{ id: "l1", from: { node: "a", pin: "then" }, to: { node: "c", pin: "in" } }],
		};
		const options = { geometry: NODE, nodeColor, pinColor, wirePath, wireRoute };
		const svg = graphSvg(script, registry, options, true);
		// The wire is cut back round the Print it passes under...
		expect(svg).toMatch(/<mask id="under-[^"]*l1"/);
		expect(svg).toMatch(/mask="url\(#under-[^"]*l1\)"/);
		// ...and drawn across it, faint and dashed, after the nodes.
		const over = svg.indexOf('<g class="wire-over"');
		expect(over).toBeGreaterThan(svg.lastIndexOf('transform="translate('));
		expect(svg.slice(over)).toContain(`stroke-dasharray="${UNDERPASS_STROKE.dash}"`);
		expect(svg.slice(over)).toContain(`opacity="${UNDERPASS_STROKE.opacity}"`);
		// Without the route, as before: one wire, whole.
		const plain = graphSvg(script, registry, { ...options, wireRoute: undefined }, true);
		expect(plain).not.toContain("<mask");
		expect(plain).not.toContain("wire-over");
	});
});
