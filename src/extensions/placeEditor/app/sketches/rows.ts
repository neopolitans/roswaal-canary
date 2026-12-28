/**
 * The rows beside a place in DataModel: "Sketches", its layers and papers with
 * each note and drawing on them, and "Sculptures", the shapes made in Sculpt.
 * None of a sketch is an instance of the place, and its rows say so by their
 * look (`BesideRows.tsx`); a sculpture is, and its row here is a second way
 * to it.
 *
 * What the rows are is here, apart from the page, so it is tested without one.
 */

import type { IconName } from "../../../../app/icons.jsx";
import type { NearCount } from "../../../../core/sketches/near.js";
import type { Sketch, SketchLayer, SketchPage } from "../../../../core/sketches/sketch.js";
import { type SketchThing, thingsOf } from "../../../../core/sketches/things.js";

/** What a row is of. */
export type RowOf =
	| { kind: "root"; which: Root }
	| { kind: "page"; page: SketchPage }
	| { kind: "layer"; page: SketchPage; layer: SketchLayer }
	| { kind: "thing"; thing: SketchThing }
	| { kind: "shape"; index: number }
	/** The rest of a long list, by its own id. */
	| { kind: "more"; list: string };
export type Root = "sketches" | "sculptures";

export interface BesideRow {
	/** The same for as long as what it is of is there. */
	id: string;
	depth: number;
	name: string;
	/** Quieter, at its end. */
	detail: string;
	icon: IconName;
	/** Whether what is in it is listed; null for a row with nothing in it. */
	open: boolean | null;
	/** Whether it is hidden by itself; null for one that cannot be. */
	hidden: boolean | null;
	/** What it is in is hidden: it is not seen either way. */
	unseen: boolean;
	of: RowOf;
}

export interface Shape {
	index: number;
	name: string;
}
export interface RowsAsked {
	sketch: Sketch;
	shapes: readonly Shape[];
	/** The shapes the view leaves out, by their rows. */
	hiddenShapes: ReadonlySet<number>;
	/** The rows folded, by their ids: all are open until then. */
	shut: ReadonlySet<string>;
	/** How many of a list are shown, by its id, past `LISTED`. */
	most: ReadonlyMap<string, number>;
	/** What the names are to have in them; "" for all. */
	filter: string;
}

/** How many of a list are shown at first, and more for each press: every row is drawn. */
export const LISTED = 50;
export const MORE = 200;

export const layerRow = (layer: SketchLayer): string => `layer:${layer.id}`;
export const pageRow = (page: SketchPage): string => `page:${page.id}`;
export const thingRow = (thing: SketchThing): string => `thing:${thing.id}`;

const words = (n: number, one: string) =>
	n > 0 ? [`${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`] : [];
/** What is on a layer, in few words. */
export function countWords(things: readonly SketchThing[]): string {
	const count: NearCount = { notes: 0, drawings: 0, dots: 0 };
	for (const { kind } of things) count[`${kind}s`]++;
	return (
		[
			...words(count.notes, "note"),
			...words(count.drawings, "drawing"),
			...words(count.dots, "dot"),
		].join(", ") || "Empty"
	);
}

const byLayer = new WeakMap<Sketch, ReadonlyMap<number, readonly SketchThing[]>>();
/** The things on each layer, by its id, the last drawn on first. */
export function thingsByLayer(sketch: Sketch): ReadonlyMap<number, readonly SketchThing[]> {
	let known = byLayer.get(sketch);
	if (!known) {
		const all = new Map<number, SketchThing[]>();
		for (const thing of thingsOf(sketch)) {
			const own = all.get(thing.layer.id);
			if (own) own.push(thing);
			else all.set(thing.layer.id, [thing]);
		}
		for (const own of all.values()) own.sort((a, b) => b.last - a.last);
		known = all;
		byLayer.set(sketch, known);
	}
	return known;
}

const THING_ICONS = { note: "note", drawing: "sketch", dot: "note" } as const;

/** The rows as they are listed, from the first to the last. */
export function besideRows(asked: RowsAsked): BesideRow[] {
	const { sketch, shapes, hiddenShapes, shut, most } = asked;
	const needle = asked.filter.trim().toLowerCase();
	const things = thingsByLayer(sketch);
	const out: BesideRow[] = [];
	const isOpen = (id: string) => !shut.has(id);
	const fits = (name: string) => !needle || name.toLowerCase().includes(needle);

	const thingRowOf = (thing: SketchThing, depth: number, unseen: boolean): BesideRow => ({
		id: thingRow(thing),
		depth,
		name: thing.name,
		detail: "",
		icon: THING_ICONS[thing.kind],
		open: null,
		hidden: thing.hidden,
		unseen,
		of: { kind: "thing", thing },
	});
	/** `list` as rows, as many as are asked for, and one for the rest. */
	const listed = <T>(id: string, list: readonly T[], depth: number, row: (one: T) => BesideRow) => {
		const many = LISTED + (most.get(id) ?? 0);
		for (const one of list.slice(0, many)) out.push(row(one));
		const left = list.length - many;
		if (left > 0)
			out.push({
				...{ id: `more:${id}`, depth, name: `Show ${Math.min(MORE, left)} More` },
				...{ detail: "", icon: "more" as const, open: null, hidden: null, unseen: false },
				of: { kind: "more", list: id },
			});
	};
	const layerRowOf = (page: SketchPage, layer: SketchLayer, depth: number): BesideRow => {
		const own = things.get(layer.id) ?? [];
		return {
			id: layerRow(layer),
			depth,
			name: layer.name,
			detail: countWords(own),
			icon: "layers",
			open: own.length > 0 ? isOpen(layerRow(layer)) : null,
			hidden: layer.hidden,
			unseen: page.hidden,
			of: { kind: "layer", page, layer },
		};
	};
	const pageRowOf = (page: SketchPage): BesideRow => ({
		id: pageRow(page),
		depth: 1,
		name: page.name,
		detail: "Paper",
		icon: "document",
		open: page.layers.length > 1 ? isOpen(pageRow(page)) : null,
		hidden: page.hidden,
		unseen: false,
		of: { kind: "page", page },
	});
	const shapeRowOf = ({ index, name }: Shape, depth: number): BesideRow => ({
		id: `shape:${index}`,
		depth,
		name,
		detail: "",
		icon: "shapes",
		open: null,
		hidden: hiddenShapes.has(index),
		unseen: false,
		of: { kind: "shape", index },
	});

	if (needle) {
		const found: BesideRow[] = [];
		for (const page of sketch.pages) {
			if (page.paper && fits(page.name)) found.push({ ...pageRowOf(page), open: null });
			for (const layer of [...page.layers].reverse()) {
				if (fits(layer.name)) found.push({ ...layerRowOf(page, layer, 0), open: null });
				if (page.paper) continue;
				for (const thing of things.get(layer.id) ?? [])
					if (fits(thing.name)) found.push(thingRowOf(thing, 0, page.hidden || layer.hidden));
			}
		}
		for (const shape of shapes) if (fits(shape.name)) found.push(shapeRowOf(shape, 0));
		listed("found", found, 0, (row) => ({ ...row, depth: 0 }));
		return out;
	}

	const root = (which: Root, name: string, icon: IconName, some: boolean): boolean => {
		const open = isOpen(which);
		out.push({
			...{ id: which, depth: 0, name, detail: some ? "" : "None yet", icon },
			...{ open: some ? open : null, hidden: null, unseen: false },
			of: { kind: "root", which },
		});
		return some && open;
	};
	const pages = sketch.pages.filter(
		({ paper, layers }) =>
			paper || layers.some(({ lines }) => lines.length > 0) || layers.length > 1,
	);
	if (root("sketches", "Sketches", "sketch", pages.length > 0)) {
		for (const page of pages) {
			if (page.paper) {
				const row = pageRowOf(page);
				out.push(row);
				// One layer is all of the paper, and so is one with nothing on it.
				if (row.open)
					for (const layer of [...page.layers].reverse())
						out.push({ ...layerRowOf(page, layer, 2), open: null });
				continue;
			}
			for (const layer of [...page.layers].reverse()) {
				const row = layerRowOf(page, layer, 1);
				out.push(row);
				const unseen = page.hidden || layer.hidden;
				if (row.open)
					listed(row.id, things.get(layer.id) ?? [], 2, (thing) => thingRowOf(thing, 2, unseen));
			}
		}
	}
	if (root("sculptures", "Sculptures", "shapes", shapes.length > 0))
		listed("sculptures", shapes, 1, (shape) => shapeRowOf(shape, 1));
	return out;
}

/** What is picked beside the place, by its row's id, as it is in `sketch` now; null for what is gone. */
export function pickedBeside(sketch: Sketch, id: string | null): RowOf | null {
	if (id === null) return null;
	const [kind, rest] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
	if (kind === "thing") {
		const thing = thingsOf(sketch).find((one) => one.id === rest);
		return thing ? { kind, thing } : null;
	}
	for (const page of sketch.pages) {
		if (kind === "page" && String(page.id) === rest) return { kind, page };
		if (kind === "layer")
			for (const layer of page.layers) if (String(layer.id) === rest) return { kind, page, layer };
	}
	return null;
}
/** A thing to go to for what a row is of: itself, or the last drawn on a layer or a paper. */
export function goesTo(sketch: Sketch, of: RowOf): SketchThing | null {
	if (of.kind === "thing") return of.thing;
	const layers = of.kind === "layer" ? [of.layer] : of.kind === "page" ? of.page.layers : [];
	const all = layers.flatMap(({ id }) => thingsByLayer(sketch).get(id) ?? []);
	return all.sort((a, b) => b.last - a.last)[0] ?? null;
}
