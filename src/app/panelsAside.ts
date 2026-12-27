/**
 * The panels step aside while somebody draws: in Sculpt and Sketch none are
 * out, until one is opened there. That one stays for that mode, and Build has
 * its own as they were, whatever was done with them in between.
 *
 * A mode's arrangement is kept only while something is out in it. With
 * nothing out it is Build's with every panel shut, so that a panel opened
 * there stands where Build has it now.
 */

import {
	cardOf,
	type DockSide,
	dockVisible,
	type Layout,
	PANEL_IDS,
	type PanelId,
	reopenPanel,
} from "./panels.js";

/** The modes of the 3D view that somebody draws in. */
export type DrawMode = "sculpt" | "sketch";
export const DRAW_MODES: readonly DrawMode[] = ["sculpt", "sketch"];
export type DrawingLayouts = Partial<Record<DrawMode, Layout>>;

interface Kept {
	/** Build's, and everything else's. */
	layout: Layout;
	drawingLayouts: DrawingLayouts;
}

/** The foot is Script analysis's and Code's, and is no panel over the view. */
const steps = (layout: Layout, id: PanelId): boolean => {
	const card = layout.panels[cardOf(layout, id)];
	return card.floating || card.dock !== "bottom";
};

/** Every panel at the sides or in a window put away, each where it was. */
export function setAside(layout: Layout): Layout {
	const { left, right, bottom } = layout.docks;
	return {
		panels: Object.fromEntries(
			PANEL_IDS.map((id) => [
				id,
				steps(layout, id) ? { ...layout.panels[id], open: false } : layout.panels[id],
			]),
		) as Layout["panels"],
		docks: { left: { ...left, open: true }, right: { ...right, open: true }, bottom },
	};
}

/** Whether any of them, or of `among`, is out. */
export const anyOut = (layout: Layout, among: readonly PanelId[] = PANEL_IDS): boolean =>
	among.some((id) => {
		const card = layout.panels[cardOf(layout, id)];
		const seen = card.floating || layout.docks[card.dock].open;
		return steps(layout, id) && layout.panels[id].open && seen;
	});

/** The arrangement in use: a mode's own, or Build's. */
export const layoutIn = (kept: Kept, mode: DrawMode | null): Layout =>
	mode ? (kept.drawingLayouts[mode] ?? setAside(kept.layout)) : kept.layout;

/** `kept` with `layout` as the arrangement in use. */
export function withLayout<T extends Kept>(kept: T, mode: DrawMode | null, layout: Layout): T {
	if (!mode) return { ...kept, layout };
	const { [mode]: _was, ...others } = kept.drawingLayouts;
	return { ...kept, drawingLayouts: anyOut(layout) ? { ...others, [mode]: layout } : others };
}

/** A column shown in a mode where none of its panels is out: those Build has in it. */
export function columnBack(kept: Kept, mode: DrawMode, side: DockSide): Layout {
	const now = layoutIn(kept, mode);
	const build = kept.layout;
	return {
		docks: { ...now.docks, [side]: { ...now.docks[side], open: true } },
		panels: Object.fromEntries(
			PANEL_IDS.map((id) => {
				const panel = build.panels[id];
				return [id, panel.dock === side && !panel.floating && panel.open ? panel : now.panels[id]];
			}),
		) as Layout["panels"],
	};
}

/** Whether a column has nothing in it that it could show by itself. */
export const columnEmpty = (layout: Layout, side: DockSide): boolean =>
	!dockVisible({ ...layout, docks: { ...layout.docks, [side]: { size: 1, open: true } } }, side);

/**
 * One press for all of `panels`: put away where any is out, else as Build has
 * them, or DataModel and Properties where Build has none.
 */
export function allOrNone(kept: Kept, mode: DrawMode, panels: readonly PanelId[]): Layout {
	if (anyOut(layoutIn(kept, mode), panels)) return setAside(kept.layout);
	return anyOut(kept.layout, panels)
		? kept.layout
		: reopenPanel(reopenPanel(setAside(kept.layout), "datamodel"), "properties");
}
