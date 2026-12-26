/**
 * The side strip: zoom, undo and redo, and fit, down the left edge of a graph.
 *
 * Procreate keeps the controls a hand reaches for most on a slim strip at the
 * side of the canvas, where a thumb rests on an iPad and a pointer reaches on
 * a desk without crossing the drawing. These are the canvas's equivalents. The
 * zoom is a slider as well as two buttons, because on a tablet a pinch is the
 * fast way and a slider is the precise one.
 *
 * Undo and redo go through the keyboard's own commands, as the touch bar's do,
 * so there is one place that decides what an undo means while a drag is held.
 */

import { type ReactNode, useEffect } from "react";
import type { GraphId } from "../core/functionGraph.js";
import { viewOf } from "../core/functionGraph.js";
import { nodeBounds } from "../core/nodeBox.js";
import type { Registry } from "../core/nodes/index.js";
import { execOuter } from "../core/pinLayout.js";
import type { NodeScript } from "../core/schema.js";
import { askFor } from "./actions/ask.js";
import { GRAPH } from "./actions/graph.js";
import { hint } from "./actions/keys.js";
import { GRAPH_MORE } from "./actions/more.js";
import { offersOf } from "./actions/offers.js";
import { useOffers } from "./actions/useOffers.js";
import { fitFree, fitView, graphExtent, type Rect, startView } from "./geometry.js";
import { Icon } from "./icons.jsx";
import { keyboardHere } from "./keyboardHere.js";
import { NODE, ZOOM } from "./layers.js";
import { readPreferences } from "./preferences.js";
import { selectAdding, useSelectAdding } from "./selectAdding.js";
import { store, useView } from "./store.js";
import { showToast } from "./Toast.jsx";

/** Undo or redo through the keyboard's own commands. */
const press = (way: "undo" | "redo") => askFor(GRAPH[way], window);

/**
 * Two fingers tapped on the graph undo, and three redo, as they do in
 * Procreate. A tap is quick and does not move; anything else is a pinch or a
 * pan, and the canvas has it.
 */
function useTapToUndo(graph: GraphId) {
	useEffect(() => {
		const canvas = document.querySelector<HTMLElement>(".centre-body .canvas");
		if (!canvas) return;
		const down = new Map<number, { x: number; y: number }>();
		let most = 0;
		let started = 0;
		let moved = false;
		const onDown = (e: PointerEvent) => {
			if (e.pointerType !== "touch") return;
			if (down.size === 0) {
				most = 0;
				started = performance.now();
				moved = false;
			}
			down.set(e.pointerId, { x: e.clientX, y: e.clientY });
			most = Math.max(most, down.size);
		};
		const onMove = (e: PointerEvent) => {
			const at = down.get(e.pointerId);
			if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 10) moved = true;
		};
		const onUp = (e: PointerEvent) => {
			if (!down.delete(e.pointerId) || down.size > 0) return;
			if (moved || performance.now() - started > 300 || most < 2) return;
			if (most === 2) {
				press("undo");
				showToast({ title: "Undo", detail: "Two-finger tap", icon: "undo" });
			} else {
				press("redo");
				showToast({ title: "Redo", detail: "Three-finger tap", icon: "redo" });
			}
		};
		const onCancel = (e: PointerEvent) => {
			down.delete(e.pointerId);
			moved = true;
		};
		canvas.addEventListener("pointerdown", onDown, true);
		window.addEventListener("pointermove", onMove, true);
		window.addEventListener("pointerup", onUp, true);
		window.addEventListener("pointercancel", onCancel, true);
		return () => {
			canvas.removeEventListener("pointerdown", onDown, true);
			window.removeEventListener("pointermove", onMove, true);
			window.removeEventListener("pointerup", onUp, true);
			window.removeEventListener("pointercancel", onCancel, true);
		};
	}, [graph]);
}

/** The canvas the strip acts on, in the window. */
function canvasBox(): DOMRect | null {
	return document.querySelector(".centre-body .canvas")?.getBoundingClientRect() ?? null;
}

const clamp = (zoom: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, zoom));

/**
 * Brings one node to the middle of the canvas no card covers, at the zoom the
 * view is already at. For a list that points at a node from outside the
 * canvas, after `store.reveal` has opened its graph and selected it.
 */
export function frameNode(nodeId: string, registry: Registry): void {
	const { script, graph } = store.getSnapshot();
	const box = canvasBox();
	if (!script || !box) return;
	const node = viewOf(script, graph).nodes.find((n) => n.id === nodeId);
	if (!node) return;
	const r = nodeBounds(node, registry, readPreferences().wideNodes);
	const free = freeBox(box);
	const { zoom } = store.getView();
	store.setView({
		x: free.x + free.w / 2 - (r.x + r.w / 2) * zoom,
		y: free.y + free.h / 2 - (r.y + r.h / 2) * zoom,
		zoom,
	});
}

/** Zooms about the middle of the canvas, so what is in the middle stays there. */
function zoomTo(zoom: number) {
	const box = canvasBox();
	const view = store.getView();
	const next = clamp(zoom);
	if (!box || next === view.zoom) return;
	const sx = box.width / 2;
	const sy = box.height / 2;
	const wx = (sx - view.x) / view.zoom;
	const wy = (sy - view.y) / view.zoom;
	store.setView({ x: sx - wx * next, y: sy - wy * next, zoom: next });
}

/**
 * What lies over the graph, in the window: the docked columns, the status
 * pill and the strip along the foot, every window floating over the canvas,
 * and the side strip. A drawer is left out; it is put away to work.
 */
function covers(): Rect[] {
	const found = document.querySelectorAll(
		".workspace > .dock:not(.drawer), .workspace .float-layer > *, .side-strip",
	);
	return [...found]
		.map((el) => el.getBoundingClientRect())
		.filter((r) => r.width > 0 && r.height > 0)
		.map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
}

/**
 * The part of the canvas nothing covers, in the canvas's own pixels: below
 * the top clusters, clear of the docks and of any window floating over the
 * graph, and `FIT_MARGIN` inside that (see `fitFree`). Fitting the graph to
 * the whole canvas would put its ends behind the Project card and the
 * Inspector. Given the `extent` of a graph being fitted, the side of a cover
 * kept is the one it is shown largest in; otherwise the biggest.
 */
export function freeBox(box: DOMRect, extent: Rect | null = null): Rect {
	const top = getComputedStyle(document.documentElement).getPropertyValue("--chrome-top");
	const y0 = box.top + (Number.parseFloat(top) || 56) + 8;
	const area = { x: box.left, y: y0, w: box.width, h: Math.max(0, box.bottom - 56 - y0) };
	const free = fitFree(area, covers(), extent, ZOOM);
	return {
		x: free.x - box.left,
		y: free.y - box.top,
		w: Math.max(120, free.w),
		h: Math.max(120, free.h),
	};
}

/**
 * Opens a graph just made with its top-left in the part of the canvas nothing
 * covers, at the zoom it opened at. A new tab opens at a fixed spot, which
 * put its Script Start half under the Project card. A frame later, so the
 * canvas the graph opened in is there to measure.
 */
export function showGraphStart(): void {
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			const { script, graph } = store.getSnapshot();
			const box = canvasBox();
			if (!script || !box) return;
			const shown = viewOf(script, graph);
			const items = [...shown.nodes, ...shown.comments];
			if (items.length === 0) return;
			// Room on the left for the whole of an execution input hung off a
			// node's side.
			const corner = {
				x: Math.min(...items.map((item) => item.x)) - execOuter(NODE),
				y: Math.min(...items.map((item) => item.y)),
			};
			store.setView(startView(freeBox(box), corner, store.getView().zoom));
		}),
	);
}

export function CanvasStrip({
	script,
	graph,
	registry,
	wide,
	tools,
	adding,
}: {
	script: NodeScript;
	graph: GraphId;
	registry: Registry;
	/** Nodes drawn at the wide width, a preference: the bounds follow it. */
	wide: boolean;
	/**
	 * The 1.2.0 layout: the graph's own tools (Add Node, Refactor, Preview Luau)
	 * at the head of the strip, so one bar is the graph's on every device.
	 * Absent leaves them in the top row.
	 */
	tools?: ReactNode;
	/** The 1.2.0 layout on a touch screen: Add to selection, beside undo. */
	adding?: boolean;
}) {
	// The view is read by the slider and the percentage alone, so a pan or a
	// zoom re-renders those two and not the strip's buttons and icons.
	useTapToUndo(graph);

	useOffers(() => offersOf(GRAPH_MORE, { fit: { run: () => fit() } }));
	const fit = () => {
		const box = canvasBox();
		const shown = viewOf(script, graph);
		const extent = box && graphExtent(shown.nodes, shown.comments, registry, wide);
		if (!box || !extent) return;
		// Of the sides of a window over the graph, the one the graph comes out
		// biggest in: a wide graph goes above or below one, a tall one beside it.
		store.setView(fitView(freeBox(box, extent), extent, ZOOM));
	};

	const zoom = (
		<>
			<button
				className="tb icon-only"
				title="Zoom in"
				aria-label="Zoom in"
				onClick={() => zoomTo(store.getView().zoom * 1.25)}
			>
				<Icon name="plus" size={16} />
			</button>
			<ZoomSlider />
			<button
				className="tb icon-only"
				title="Zoom out"
				aria-label="Zoom out"
				onClick={() => zoomTo(store.getView().zoom / 1.25)}
			>
				<Icon name="minus" size={16} />
			</button>
			<ZoomPercent />
		</>
	);
	const history = (
		<>
			<button
				className="tb icon-only"
				title={`${hint("Undo", GRAPH.undo)}. On a touch screen, tap with two fingers.`}
				aria-label="Undo"
				disabled={!store.canUndo()}
				onClick={() => press("undo")}
			>
				<Icon name="undo" size={16} />
			</button>
			<button
				className="tb icon-only"
				title={`${hint("Redo", GRAPH.redo)}. On a touch screen, tap with three fingers.`}
				aria-label="Redo"
				disabled={!store.canRedo()}
				onClick={() => press("redo")}
			>
				<Icon name="redo" size={16} />
			</button>
		</>
	);
	const fitButton = (
		<button
			className="tb icon-only"
			title="Fit the graph to the window"
			aria-label="Fit"
			onClick={fit}
		>
			<Icon name="fit" size={16} />
		</button>
	);

	// 1.2.0: what acts on the graph, in one bar. Its tools, the view, then
	// what a hand reaches for last: Add to selection and the history.
	if (tools) {
		return (
			<div className="side-strip tool-group rail" role="toolbar" aria-label="Graph">
				{tools}
				<span className="strip-rule" />
				{zoom}
				{fitButton}
				<span className="strip-rule" />
				{adding && (
					<>
						<AddToSelection />
						<span className="strip-rule" />
					</>
				)}
				{history}
			</div>
		);
	}

	return (
		<div className="side-strip tool-group" role="toolbar" aria-label="View">
			{zoom}
			<span className="strip-rule" />
			{history}
			<span className="strip-rule" />
			{fitButton}
		</div>
	);
}

/** Shift for a finger: taps and the held finger's marquee add to the selection. */
function AddToSelection() {
	const on = useSelectAdding();
	return (
		<button
			className={on ? "tb icon-only on" : "tb icon-only"}
			title={`Add to selection: taps and a marquee add to what is picked${keyboardHere() ? ", as Shift does" : ""}`}
			aria-label="Add to selection"
			aria-pressed={on}
			onClick={() => selectAdding.set(!on)}
		>
			<Icon name="selectAdd" size={16} />
		</button>
	);
}

function ZoomSlider() {
	const percent = Math.round(useView().zoom * 100);
	return (
		<input
			className="strip-zoom"
			type="range"
			min={Math.round(ZOOM.min * 100)}
			max={Math.round(ZOOM.max * 100)}
			value={percent}
			aria-label="Zoom"
			onChange={(e) => zoomTo(Number(e.target.value) / 100)}
		/>
	);
}

function ZoomPercent() {
	const percent = Math.round(useView().zoom * 100);
	return (
		<button className="strip-percent" title="Back to 100%" onClick={() => zoomTo(1)}>
			{percent}%
		</button>
	);
}
