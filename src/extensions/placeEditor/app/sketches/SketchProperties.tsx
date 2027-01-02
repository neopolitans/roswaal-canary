/** Properties for what is picked of a sketch in DataModel's rows beside the place: what it is, what it looks like, and the way to where it was drawn. */

import { useCallback, useSyncExternalStore } from "react";
import { PanelHead } from "../../../../app/Cards.jsx";
import { Icon } from "../../../../app/icons.jsx";
import { Ident, SectionHead } from "../../../../app/PanelParts.jsx";
import type { SketchLayer } from "../../../../core/sketches/sketch.js";
import { sizeOfThing } from "../../../../core/sketches/things.js";
import type { ViewportController } from "../viewport/controller.js";
import type { SketchBook } from "./book.js";
import { GO_TO_SKETCH } from "./Layers.jsx";
import { countWords, goesTo, pickedBeside, type RowOf, thingsByLayer } from "./rows.js";
import { useStepAside } from "./stepAside.js";
import { ThingPicture } from "./ThingPicture.jsx";

const PICTURE = { wide: 236, least: 40, most: 150, round: 8 };

type Hears = { subscribe(heard: () => void): () => void };

/** Hears each of `all` there is, until what it gives back is called. */
export const hearsAll =
	(...all: (Hears | null)[]) =>
	(heard: () => void): (() => void) => {
		const over = all.map((one) => one?.subscribe(heard));
		return () => {
			for (const end of over) end?.();
		};
	};

/**
 * Hears the book of the place that is out. A line that is done is told by the
 * session that drew it and not by the book, so while one sketches both are
 * heard: DataModel, open beside it, said None yet however much was drawn.
 */
export function useHearsBook(controller: ViewportController): (heard: () => void) => () => void {
	const book = controller.bookNow();
	const { sketching } = controller.getState();
	return useCallback((heard) => hearsAll(book, sketching)(heard), [book, sketching]);
}

/** What is picked there, or null where nothing is, or it is gone. */
export function useBeside(controller: ViewportController): { book: SketchBook; of: RowOf } | null {
	const { beside } = useSyncExternalStore(controller.subscribe, controller.getState);
	const book = controller.bookNow();
	const hears = useHearsBook(controller);
	const sketch = useSyncExternalStore(hears, () => book?.sketch ?? null);
	const of = sketch && pickedBeside(sketch, beside);
	return book && of ? { book, of } : null;
}

const studs = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: n < 10 ? 2 : 1 });
const state = ({ hidden, locked }: Pick<SketchLayer, "hidden" | "locked">) =>
	[hidden ? "Hidden" : "Shown", ...(locked ? ["locked"] : [])].join(", ");

/** Its name, what kind of thing it is, and what there is to say of it. */
function said(
	book: SketchBook,
	of: RowOf,
): { name: string; kind: string; rows: [string, string][] } {
	const { sketch } = book;
	if (of.kind === "thing") {
		const { name, kind, layer, lines, hidden } = of.thing;
		const [wide, high] = sizeOfThing(of.thing);
		return {
			name,
			kind: { note: "Note", drawing: "Drawing", dot: "Dot" }[kind],
			rows: [
				["Layer", layer.name],
				["Lines", lines.length.toLocaleString("en-GB")],
				["Size", `${studs(wide)} × ${studs(high)} studs`],
				["State", hidden ? "Hidden" : layer.hidden ? "Its layer is hidden" : "Shown"],
			],
		};
	}
	if (of.kind === "layer") {
		const { layer } = of;
		return {
			name: layer.name,
			kind: "Layer",
			rows: [
				["On it", countWords(thingsByLayer(sketch).get(layer.id) ?? [])],
				["Lines", layer.lines.length.toLocaleString("en-GB")],
				["Strength", `${Math.round(layer.strong * 100)}%`],
				["State", state(layer)],
			],
		};
	}
	if (of.kind === "page") {
		const { name, hidden, paper, layers } = of.page;
		const lines = layers.reduce((n, one) => n + one.lines.length, 0);
		return {
			name,
			kind: "Paper",
			rows: [
				["Lines", lines.toLocaleString("en-GB")],
				...((paper
					? [["Size", `${studs(paper.size[0])} × ${studs(paper.size[1])} studs`]]
					: []) as [string, string][]),
				["Layers", String(layers.length)],
				["State", state({ hidden, locked: false })],
			],
		};
	}
	return { name: "", kind: "", rows: [] };
}

export function SketchProperties({
	controller,
	book,
	of,
}: {
	controller: ViewportController;
	book: SketchBook;
	of: RowOf;
}) {
	const { tiling, profiling, shaping } = useSyncExternalStore(
		controller.subscribe,
		controller.getState,
	);
	const aside = useStepAside();
	const { name, kind, rows } = said(book, of);
	const thing = goesTo(book.sketch, of);
	const busy = tiling !== null || profiling !== null || shaping !== null;
	return (
		<div className="place-properties">
			<PanelHead sub={name} />
			<div className="place-props">
				<div className="place-props-head">
					<Ident
						name={name}
						kind={kind}
						color="var(--accent)"
						icon={of.kind === "layer" ? "layers" : of.kind === "page" ? "document" : "sketch"}
					/>
				</div>
				{thing && of.kind !== "layer" && thing.kind !== "dot" && (
					<div className="sketch-picture">
						<ThingPicture thing={thing} size={PICTURE} />
					</div>
				)}
				<button
					type="button"
					className="tb sketch-go"
					title={busy ? "Not while something else is under way" : GO_TO_SKETCH.title}
					disabled={!thing || busy}
					onClick={() => {
						if (!thing) return;
						aside("properties");
						controller.goToSketch(thing.id);
					}}
				>
					<Icon name="sketch" size={15} />
					{GO_TO_SKETCH.label}
				</button>
				<div className="place-groups">
					<div className="place-group">
						<SectionHead title="Sketch" />
						{rows.map(([label, value]) => (
							<div className="place-prop" key={label}>
								<span className="place-prop-name">{label}</span>
								<span className="place-prop-value">{value}</span>
							</div>
						))}
					</div>
				</div>
				<p className="place-summary">It is kept with your project, and is no part of the place.</p>
			</div>
		</div>
	);
}
