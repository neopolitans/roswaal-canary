/**
 * The bar over the 3D view while something is isolated: what it is and its
 * size, the grid, Save as RBXM, and the way back to the place, which is there
 * on every screen and in every layout. What each does is the controller's
 * (`viewport/isolate.ts`).
 *
 * Over a model file open by itself it is there all the time: the file, the
 * grid, a download, and the way into the place. Something isolated in one has
 * its own bar, and the way back to the model.
 */

import { useState } from "react";
import { withKey } from "../../../app/actions/keys.js";
import { cx } from "../../../app/cx.js";
import { Icon } from "../../../app/icons.jsx";
import { SAVE_MODEL_ENTRY } from "../../../app/instanceMenu.js";
import { Menu } from "../../../app/Menu.jsx";
import { useMedia } from "../../../app/Popout.jsx";
import { saveModelFile } from "../../../app/placeActions.js";
import { useViewport } from "./Viewport.jsx";
import type { ViewportController } from "./viewport/controller.js";
import { GRID_STEPS } from "./viewport/isolate.js";

/** Too narrow for the words beside the icons. */
const SMALL = "(max-width: 979px)";

/** What is offered over a model file open by itself: the editor's to do. */
export interface ModelActions {
	/** What the file holds that is not read, as `Part.Thing`. */
	unread: readonly string[];
	/** Its changes can only be saved as a copy. */
	copyOnly: boolean;
	download: () => void;
	/** Puts it in the project's place, where there is one. */
	insert?: () => void;
}

export function IsolateBar({
	controller,
	modelActions,
}: {
	controller: ViewportController;
	modelActions?: ModelActions;
}) {
	const { isolated, snap } = useViewport(controller);
	const small = useMedia(SMALL);
	const finger = useMedia("(hover: none) and (pointer: coarse)");
	const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
	if (!isolated) return null;
	const { name, size, grid, step, away, file } = isolated;
	const whole = modelActions ? "model" : "place";
	const unread = modelActions?.unread ?? [];
	const save = () => {
		const rows = controller.isolatedRows();
		if (rows) void saveModelFile(rows.stamp, rows.items);
	};
	return (
		<>
			<div className={cx("vp-isolate", finger && "vp-isolate--finger")}>
				<div
					className="vp-isolate-row"
					role="toolbar"
					aria-label={file ? "Model file" : "Isolated"}
				>
					<span className="vp-isolate-said" role="status">
						<b>{name}</b>
						<small>{size}</small>
					</span>
					<button
						type="button"
						className={cx("vp-chip", grid.on && "on")}
						title="The grid: its step, or hide it"
						aria-label={grid.on ? `Grid: ${step} studs` : "Grid: hidden"}
						aria-haspopup="menu"
						aria-expanded={menu !== null}
						onClick={(e) => {
							const box = e.currentTarget.getBoundingClientRect();
							setMenu({ x: box.left, y: box.bottom + 6 });
						}}
					>
						<Icon name="tileGrid" size={18} />
						<span>{grid.on ? step : "Off"}</span>
						<Icon name="chevron" size={12} />
					</button>
					{file ? (
						<>
							<button
								type="button"
								className="vp-chip"
								title="A copy of the file, with your changes"
								aria-label="Download"
								onClick={modelActions?.download}
							>
								<Icon name="save" size={18} />
								<span>{small ? "RBXM" : "Download"}</span>
							</button>
							{modelActions?.insert && (
								<button
									type="button"
									className="vp-chip"
									title="Put a copy in the project's place"
									aria-label="Insert into the place"
									onClick={modelActions.insert}
								>
									<Icon name="build" size={18} />
									<span>{small ? "Insert" : "Insert into the place"}</span>
								</button>
							)}
						</>
					) : (
						<>
							{size && (
								<button
									type="button"
									className="vp-chip"
									title={SAVE_MODEL_ENTRY.title}
									aria-label="Save as RBXM"
									onClick={save}
								>
									<Icon name="save" size={18} />
									{/* Named on a phone too: the disk alone is the place's Save. */}
									<span>{small ? "RBXM" : "Save as RBXM"}</span>
								</button>
							)}
							<button
								type="button"
								className="vp-chip vp-isolate-back"
								title={withKey(`Show the whole ${whole} again`, "Esc")}
								aria-label={`Back to the ${whole}`}
								onClick={() => controller.showWhole()}
							>
								<Icon name="close" size={18} />
								<span>{small ? "Back" : `Back to the ${whole}`}</span>
							</button>
						</>
					)}
				</div>
				{file && unread.length > 0 && (
					<span className="vp-isolate-away" role="status" title={unread.join(", ")}>
						{`Roswaal can't read ${unread.length > 2 ? `${unread[0]} and ${unread.length - 1} more` : unread.join(" and ")}${
							modelActions?.copyOnly ? ". Save makes a copy" : ""
						}`}
					</span>
				)}
				{away && (
					<span className="vp-isolate-away" role="status">
						What is picked is not shown here
					</span>
				)}
			</div>
			{menu && (
				<Menu
					at={menu}
					label="Grid"
					className={cx(finger && "vp-context-menu--touch")}
					onClose={() => setMenu(null)}
					sections={[
						{
							entries: [
								{
									label: grid.on ? "Hide the grid" : "Show the grid",
									run: () => controller.chooseGrid({ on: !grid.on }),
								},
							],
						},
						{
							label: "Studs between lines",
							entries: [
								{
									label: `Move snap (${snap.move})`,
									current: grid.step === null,
									run: () => controller.chooseGrid({ on: true, step: null }),
								},
								...GRID_STEPS.map((studs) => ({
									label: String(studs),
									current: grid.step === studs,
									run: () => controller.chooseGrid({ on: true, step: studs }),
								})),
							],
						},
					]}
				/>
			)}
		</>
	);
}
