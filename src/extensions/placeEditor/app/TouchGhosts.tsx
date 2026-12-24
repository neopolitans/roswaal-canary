/**
 * The bar, the row above it at its widest, and the View button, laid out but
 * not seen: how much room an arranged touch control has to leave them. The
 * row's width goes with the tool and the picked name, so the live one would
 * let a control stand where the next tool's options come out.
 */

import type { RefObject } from "react";
import { cx } from "../../../app/cx.js";
import { Icon } from "../../../app/icons.jsx";
import { useMedia } from "../../../app/Popout.jsx";
import { SMALL, TIGHT } from "./NextBar.jsx";
import { SnapFields, Tile } from "./Viewport.jsx";
import type { Snap, ViewportController } from "./viewport/controller.js";
import type { Tool } from "./viewport/tools.js";
import type { Box } from "./viewport/touchPlace.js";
import {
	type ActionView,
	barGroups,
	toolOptions,
	type ViewActionId,
	viewAction,
} from "./viewport/viewActions.js";

/** Longer than any width the picked name is given. */
const LONG_NAME = "A name longer than the row has room for";
const SNAP: Snap = { move: 0.001, moveOn: true, rotate: 22.5, rotateOn: true, plane: true };
const VIEW: ActionView = {
	tool: null,
	editable: true,
	pivotEdit: false,
	pivotNote: null,
	space: "world",
	boxSelect: false,
	scaleBoth: false,
	picked: 1,
	canUndo: true,
	canRedo: true,
	statsOverlay: false,
	dataModelShown: false,
	propertiesShown: false,
};
const TOOLS_OUT: Tool[] = ["select", "move", "rotate", "scale"];

function GhostChip({ id, named }: { id: ViewActionId; named?: boolean }) {
	const { icon, label } = viewAction(id, VIEW);
	return (
		<span className="vp-chip">
			<Icon name={icon} size={18} />
			{named && <span>{label}</span>}
		</span>
	);
}

/** The row with `tool` out and a long name picked, as NextBar.tsx draws it for a finger. */
function GhostRow({
	tool,
	small,
	folded,
	controller,
}: {
	tool: Tool;
	small: boolean;
	folded: boolean;
	controller: ViewportController;
}) {
	return (
		<div className="vp-row">
			<span className="vp-picked">
				<span className="vp-chip vp-pick">
					<Icon name="instance" size={18} />
					<span className="vp-pick-said">
						<b>{LONG_NAME}</b>
						<small>{LONG_NAME}</small>
					</span>
					<Icon name="chevron" size={12} />
				</span>
				<GhostChip id="clear" />
			</span>
			{tool === "select" ? (
				<>
					<GhostChip id="duplicate" />
					<GhostChip id="delete" />
					<GhostChip id="box" named={!small} />
				</>
			) : folded ? (
				<span className="vp-chip">
					<Icon name="vpSnap" size={18} />
					<span>Snap {SNAP.move}</span>
					<Icon name="chevron" size={12} />
				</span>
			) : (
				<>
					<SnapFields snap={SNAP} controller={controller} plane={tool === "move"} />
					{toolOptions(tool).map((id) => (
						<GhostChip key={id} id={id} named />
					))}
				</>
			)}
		</div>
	);
}

export function TouchGhosts({
	controller,
	box,
}: {
	controller: ViewportController;
	box: RefObject<HTMLDivElement | null>;
}) {
	const small = useMedia(SMALL);
	const folded = useMedia(TIGHT) || small;
	return (
		<div className="vp-touch-ghosts" ref={box} aria-hidden inert>
			{TOOLS_OUT.map((tool) => (
				<div
					key={tool}
					className={cx(
						"vp-dock vp-dock--next vp-dock--finger",
						tool !== "select" && "vp-dock--tool",
					)}
				>
					<GhostRow tool={tool} small={small} folded={folded} controller={controller} />
					<div className="side-strip tool-group vp-bar vp-bar--next">
						{barGroups(small).map((group) => (
							<span key={group[0]} className="vp-group">
								{group.map((id) => {
									const { icon, label, title } = viewAction(id, VIEW);
									return <Tile key={id} icon={icon} label={label} title={title} />;
								})}
							</span>
						))}
						{small && (
							<span className="vp-group">
								<Tile icon="more" label="More" title="More" />
							</span>
						)}
					</div>
				</div>
			))}
			<div className="vp-view vp-view--finger">
				<span className="vp-chip vp-view-button" />
			</div>
		</div>
	);
}

/** What the ghosts take up, from the top left of `view`: the bar, the row at its widest, and the View button. */
export function ghostBoxes(ghosts: Element, view: DOMRect): Box[] {
	const boxes = (what: string): Box[] =>
		[...ghosts.querySelectorAll(what)].map((el) => {
			const box = el.getBoundingClientRect();
			return { x: box.left - view.left, y: box.top - view.top, w: box.width, h: box.height };
		});
	const rows = boxes(".vp-row");
	const widest = rows.sort((a, b) => b.w - a.w).slice(0, 1);
	return [...boxes(".vp-bar--next").slice(0, 1), ...widest, ...boxes(".vp-view-button")];
}
