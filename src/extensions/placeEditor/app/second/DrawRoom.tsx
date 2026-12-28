/**
 * Sketch in a second view that may draw: the editor's own tools, in the room
 * this screen has (`rooms/ModeRoom.tsx`), and the ways it can be used.
 */

import { useLayoutEffect, useMemo } from "react";
import { cx } from "../../../../app/cx.js";
import { useRoom } from "../../../../app/drawRoom.js";
import { Icon } from "../../../../app/icons.jsx";
import { useMedia } from "../../../../app/Popout.jsx";

import { ModeRoom } from "../rooms/ModeRoom.jsx";
import type { Tool } from "../rooms/Tool.jsx";
import { WithMode } from "../rooms/WithMode.jsx";
import { PHONE } from "../shapes/alone.jsx";
import { ModeFormOf } from "../shapes/modeForm.js";
import { penSeen } from "../shapes/pen.js";
import { useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";

const WAYS = [
	{ id: "look", label: "Look", icon: "eye", title: "Move about, and change nothing" },
	{
		id: "build",
		label: "Build",
		icon: "vpMove",
		title: "Move, turn and scale what is there. The editor's window writes it",
	},
	{ id: "sketch", label: "Sketch", icon: "sketch", title: "Draw in the editor's sketch" },
] as const;

export type Way = (typeof WAYS)[number]["id"];

/** Into Sketch, from Look or Build. */
export function toSketch(controller: ViewportController): void {
	// On a screen that is touched a pencil draws and fingers move the view, from the first touch on.
	if (matchMedia("(pointer: coarse)").matches) penSeen.yes = true;
	controller.startSketch();
}

/** Look, Build and Sketch, as the editor has its modes. */
export function Ways({
	now,
	builds,
	ready,
	onTake,
}: {
	now: Way;
	/** It may work on the place: a window of the editor's own browser. */
	builds: boolean;
	ready: boolean;
	onTake: (way: Way) => void;
}) {
	return (
		<div className="sv-ways tool-group" role="radiogroup" aria-label="Mode">
			{WAYS.filter(({ id }) => builds || id !== "build").map(({ id, label, icon, title }) => (
				<button
					key={id}
					type="button"
					role="radio"
					aria-checked={id === now}
					className={cx("tb with-icon", id === now && "on")}
					title={title}
					disabled={!ready}
					onClick={() => id !== now && onTake(id)}
				>
					<Icon name={icon} size={18} />
					{label}
				</button>
			))}
		</div>
	);
}

export function DrawRoom({
	controller,
	more,
}: {
	controller: ViewportController;
	/** What this window has of its own, in the view's card. */
	more: readonly Tool[];
}) {
	const state = useViewport(controller);
	const [room] = useRoom();
	const finger = useMedia("(pointer: coarse)");
	const phone = useMedia(PHONE);
	const form = useMemo(() => ({ finger, phone, rails: false }), [finger, phone]);
	useLayoutEffect(() => {
		const { dataset } = document.documentElement;
		dataset.viewMode = "sketch";
		dataset.drawRoom = room;
		return () => {
			delete dataset.viewMode;
			delete dataset.drawRoom;
		};
	}, [room]);
	// Hide the Tools is this window's Minimal View, which `more` has.
	const minimal = more.some(({ id }) => id === "second.bare");
	return (
		<ModeFormOf.Provider value={form}>
			<WithMode of={state} controller={controller}>
				{(mode) => (
					<ModeRoom
						controller={controller}
						state={state}
						room={room}
						{...mode}
						parts={
							minimal
								? { ...mode.parts, card: mode.parts.card.filter(({ id }) => id !== "bare") }
								: mode.parts
						}
						more={more}
					>
						{mode.over}
					</ModeRoom>
				)}
			</WithMode>
		</ModeFormOf.Provider>
	);
}
