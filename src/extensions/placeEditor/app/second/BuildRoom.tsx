/**
 * Build in a second window of the editor's browser: the tools that move what
 * is there, at the foot of the view as the editor has them. What they do is
 * sent to the editor, which writes it (`builtHere.ts`).
 */

import { useEffect, useRef, useSyncExternalStore } from "react";
import { asks } from "../../../../app/actions/keys.js";
import { PLACE } from "../../../../app/actions/place.js";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import { isTextEntry } from "../../../../app/keys.js";
import { undoKey } from "../../../../app/placeHistory.js";
import { isMac } from "../../../../app/preferences.js";
import { Dock } from "../rooms/Dock.jsx";
import { SnapFields, Tile, useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { TOOLS } from "../viewport/tools.js";
import {
	type ActionView,
	type OwnAction,
	toolOptions,
	type ViewActionId,
	viewAction,
} from "../viewport/viewActions.js";
import type { BuiltHere } from "./builtHere.js";

/** Undo, Redo, Delete, Duplicate and Insert by their keys while Build is out, its tools hidden or not. */
export function useBuildKeys(built: BuiltHere, on: boolean, onInsert: () => void): void {
	const insert = useRef(onInsert);
	insert.current = onInsert;
	useEffect(() => {
		if (!on) return;
		const key = (e: KeyboardEvent) => {
			if (isTextEntry(e.target) || document.querySelector('[role$="dialog"]')) return;
			const way = undoKey(e);
			const mac = isMac();
			const run = way
				? () => void built.step(way)
				: asks(e, PLACE.delete, mac)
					? () => void built.remove()
					: asks(e, PLACE.duplicate, mac)
						? () => void built.duplicate()
						: asks(e, PLACE.insert, mac)
							? () => insert.current()
							: null;
			if (!run) return;
			e.preventDefault();
			// Held, only Undo and Redo go on.
			if (way || !e.repeat) run();
		};
		addEventListener("keydown", key);
		return () => removeEventListener("keydown", key);
	}, [built, on]);
}

export function BuildRoom({
	controller,
	built,
	away,
	onInsert,
}: {
	controller: ViewportController;
	built: BuiltHere;
	/** Asks for a class to insert. */
	onInsert: () => void;
	/** The editor's window is gone, or not found yet. */
	away: boolean;
}) {
	const state = useViewport(controller);
	const told = useSyncExternalStore(built.subscribe, built.getState);
	const view: ActionView = {
		...{ tool: state.tool, editable: state.editable, pivotEdit: state.pivotEdit },
		...{ pivotNote: state.pivotNote, space: state.space, boxSelect: state.boxSelect },
		...{ scaleBoth: state.scaleBoth, picked: state.pick?.count ?? 0 },
		...{ canUndo: !away && !!told?.undo, canRedo: !away && !!told?.redo },
		...{ statsOverlay: state.statsOverlay, dataModelShown: false, propertiesShown: false },
	};
	const off = away
		? "The editor's window is away. Nothing can be moved until it is back."
		: told
			? told.off
			: "Asking the editor…";
	const tile = (id: ViewActionId, run: () => void) => {
		const { icon, label, title, on, disabled } = viewAction(id, view);
		const tool = TOOLS.some(([one]) => one === id);
		return (
			<Tile
				key={id}
				{...{ icon, label, on, disabled }}
				title={disabled && off ? `${label}. ${off}` : title}
				onClick={run}
				{...(tool ? { role: "radio", "aria-checked": on } : {})}
			/>
		);
	};
	const { pick, tool } = state;
	const options = toolOptions(tool);
	const row = off ? (
		<span className="sv-off" role="status">
			{off}
		</span>
	) : pick || options.length > 0 ? (
		<>
			{pick && (
				<>
					<span className="vp-picked">
						<span className="vp-chip vp-pick">
							<Icon name="instance" size={18} />
							<span className="vp-pick-said">
								<b>{pick.count > 1 ? `${pick.count} picked` : pick.name}</b>
								<small>{pick.count > 1 ? `Last: ${pick.name}` : pick.className}</small>
							</span>
						</span>
						<button
							type="button"
							className="vp-chip"
							title={viewAction("clear", view).title}
							aria-label="Clear Selection"
							onClick={() => controller.clear()}
						>
							<Icon name="close" size={18} />
						</button>
					</span>
					{options.length === 0 &&
						(
							[
								["duplicate", () => void built.duplicate()],
								["delete", () => void built.remove()],
							] as const
						).map(([id, run]) => {
							const { icon, label, title } = viewAction(id, view);
							return (
								<button
									key={id}
									type="button"
									className="vp-chip"
									title={title}
									aria-label={label}
									onClick={run}
								>
									<Icon name={icon} size={18} />
								</button>
							);
						})}
				</>
			)}
			{options.length > 0 && (
				<>
					<SnapFields snap={state.snap} controller={controller} plane={tool === "move"} />
					{options.map((id) => {
						const { icon, label, title, on, disabled } = viewAction(id, view);
						return (
							<button
								key={id}
								type="button"
								className={cx("vp-chip", on && "on")}
								title={title}
								aria-pressed={id === "space" ? undefined : on}
								disabled={disabled}
								onClick={() => controller.act(id as OwnAction)}
							>
								<Icon name={icon} size={18} />
								<span>{label}</span>
							</button>
						);
					})}
				</>
			)}
		</>
	) : null;
	return (
		<Dock state={state} tool={options.length > 0} moment={row} label="What is picked, and the tool">
			<div className="side-strip tool-group vp-bar vp-bar--next" role="toolbar" aria-label="Tools">
				<span className="vp-group" role="radiogroup" aria-label="Tool">
					{TOOLS.map(([id]) => tile(id, () => controller.act(id)))}
				</span>
				<span className="vp-group">
					{(["undo", "redo"] as const).map((id) => tile(id, () => void built.step(id)))}
				</span>
				<span className="vp-group">{tile("insert", onInsert)}</span>
			</div>
		</Dock>
	);
}
