/**
 * The layers of a sketch's pages: which there are, in what order, by what
 * name, shown or not, locked or not and how strong. Whatever lists them reads
 * them here and changes them by these: the drawing itself, and any tree that
 * shows a place and all that is with it. Each answers another sketch, and
 * leaves the one it was given.
 */

import {
	changedPage,
	newLayer,
	SKETCH_MOST,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
} from "./sketch.js";

/** What of a layer is set. */
export type LayerSet = Partial<Pick<SketchLayer, "name" | "strong" | "hidden" | "locked">>;

/** The layer `id` with its page; null for one that is gone. */
export function layerAt(
	sketch: Sketch,
	id: number,
): { page: SketchPage; layer: SketchLayer; index: number } | null {
	for (const page of sketch.pages) {
		const index = page.layers.findIndex((layer) => layer.id === id);
		if (index >= 0) return { page, layer: page.layers[index], index };
	}
	return null;
}

/** The one of `page` that is drawn on: `picked`, or the uppermost. */
export const drawnOn = (page: SketchPage, picked: number | undefined): SketchLayer =>
	page.layers.find(({ id }) => id === picked) ?? page.layers[page.layers.length - 1];

const onLayers = (
	sketch: Sketch,
	id: number,
	change: (layers: readonly SketchLayer[], index: number) => readonly SketchLayer[],
): Sketch => {
	const at = layerAt(sketch, id);
	if (!at) return sketch;
	const layers = change(at.page.layers, at.index);
	return layers === at.page.layers
		? sketch
		: changedPage(sketch, at.page.id, (page) => ({ ...page, layers }));
};

/** Every layer's lines made other ones by `change`; the same sketch where that changes none. */
export function withLines(
	sketch: Sketch,
	change: (lines: readonly SketchLine[], layer: SketchLayer) => readonly SketchLine[],
): Sketch {
	let another = false;
	const pages = sketch.pages.map((page) => {
		const layers = page.layers.map((layer) => {
			const lines = change(layer.lines, layer);
			return lines === layer.lines ? layer : { ...layer, lines };
		});
		if (layers.every((layer, i) => layer === page.layers[i])) return page;
		another = true;
		return { ...page, layers };
	});
	return another ? { ...sketch, pages } : sketch;
}

/** The layer `id` set otherwise. */
export const withLayer = (sketch: Sketch, id: number, set: LayerSet): Sketch =>
	onLayers(sketch, id, (layers, i) =>
		layers.map((layer, k) => (k === i ? { ...layer, ...set } : layer)),
	);

/** And its lines made other ones. */
export const withLinesOf = (
	sketch: Sketch,
	id: number,
	change: (lines: readonly SketchLine[]) => readonly SketchLine[],
): Sketch =>
	onLayers(sketch, id, (layers, i) => {
		const lines = change(layers[i].lines);
		if (lines === layers[i].lines) return layers;
		return layers.map((layer, k) => (k === i ? { ...layer, lines } : layer));
	});

/** A new layer right over the one `over` of its page, called as none there is; null where there may be no more. */
export function layerAdded(sketch: Sketch, over: number): { sketch: Sketch; id: number } | null {
	const at = layerAt(sketch, over);
	if (!at || at.page.layers.length >= SKETCH_MOST.layers) return null;
	const taken = new Set(at.page.layers.map(({ name }) => name));
	let n = at.page.layers.length + 1;
	while (taken.has(`Lines ${n}`)) n++;
	const layer = { ...newLayer(), name: `Lines ${n}` };
	return {
		id: layer.id,
		sketch: onLayers(sketch, over, (layers, i) => [
			...layers.slice(0, i + 1),
			layer,
			...layers.slice(i + 1),
		]),
	};
}

/** The layer `id` at the place `to` of its page's, from the lowest up. */
export const layerMoved = (sketch: Sketch, id: number, to: number): Sketch =>
	onLayers(sketch, id, (layers, i) => {
		const at = Math.min(layers.length - 1, Math.max(0, to));
		if (at === i) return layers;
		const others = layers.filter((_, k) => k !== i);
		return [...others.slice(0, at), layers[i], ...others.slice(at)];
	});

/** Without the layer `id`: a page's last one is only emptied, as there is always one to draw on. */
export const withoutLayer = (sketch: Sketch, id: number): Sketch =>
	onLayers(sketch, id, (layers, i) =>
		layers.length > 1 ? layers.filter((_, k) => k !== i) : [newLayer()],
	);
