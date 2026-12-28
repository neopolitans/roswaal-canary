/** One tool as every room has it: what it is called, its glyph, and what a press does. */

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { cx } from "../../../../app/cx.js";
import { useToolNames } from "../../../../app/drawRoom.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { usePops } from "../../../../app/motionHooks.jsx";
import { roomChanged } from "../../../../app/room.js";
import { sayAtHand } from "../shapes/AtHand.jsx";
import { askHand, HOLDS } from "../shapes/handAsks.js";

export interface Tool {
	/** Its own in its mode: a tool is the same one wherever it stands. */
	id: string;
	icon?: IconName;
	/** In the place of an icon. */
	face?: ReactNode;
	/** The face says what it is set to, and does so in the ring too. */
	tells?: boolean;
	label: string;
	/** Its name where that is under its glyph, in the ring and on the bars; left out, its label. */
	short?: string;
	title: string;
	keys?: string;
	/** Left out, it is a press and not a switch. */
	on?: boolean;
	/** It opens something. */
	more?: boolean;
	/** The way out, filled. */
	done?: boolean;
	/** Held down, it is for the ring of tools. */
	holds?: boolean;
	disabled?: boolean;
	/** Why a press does nothing just now, in a few words: it looks so, and says this at the hand. */
	why?: string | null;
	/** `from`: the button that was pressed, for what opens beside it; none for a part of the ring. */
	run: (from?: HTMLElement) => void;
}

/** Has the page give each tool its name, where Settings' Names on Tools says so. For whoever has the tools: the editor, or a second view. */
export function useNamesShown(): void {
	const [names] = useToolNames();
	useLayoutEffect(() => {
		document.documentElement.toggleAttribute("data-tool-names", names === "on");
		roomChanged();
	}, [names]);
}

type Grip = Pick<
	React.DOMAttributes<HTMLButtonElement>,
	| "onPointerDown"
	| "onPointerMove"
	| "onPointerUp"
	| "onPointerCancel"
	| "onPointerLeave"
	| "onLostPointerCapture"
>;

/** A tool as a button: its glyph alone. Its name is said at the hand that rests on it (AtHand.tsx). */
export function ToolTile({
	tool,
	className,
	grip,
	glyph = false,
}: {
	tool: Tool;
	/** Its icon and not its face, where it stands among others that have theirs. */
	glyph?: boolean;
	className?: string;
	/** What a pointer does to it besides a press. */
	grip?: Grip;
}) {
	const { icon, face, label, title, keys, on, more, done, holds, disabled, why, run } = tool;
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const held = useRef(false);
	const self = useRef<HTMLButtonElement>(null);
	const [names] = useToolNames();
	usePops(self, done === true);
	const over = () => clearTimeout(timer.current);
	return (
		<button
			ref={self}
			type="button"
			data-tool={tool.id}
			{...(holds && {
				"data-holds": "",
				onPointerDown: (e: React.PointerEvent) => {
					held.current = false;
					const { pointerId: id, clientX: x, clientY: y } = e;
					timer.current = setTimeout(() => {
						held.current = true;
						askHand({ what: "ring", held: { id, x, y } });
					}, HOLDS);
				},
				onPointerUp: over,
				onPointerCancel: over,
				onPointerLeave: over,
			})}
			{...grip}
			className={cx(
				"vp-side-tile",
				on && "on",
				done && "vp-side-done",
				why && "vp-side-off",
				className,
			)}
			data-name={label}
			title={why ?? (keys ? `${title} (${keys})` : title)}
			aria-disabled={why ? true : undefined}
			aria-label={label}
			aria-pressed={more ? undefined : on}
			aria-haspopup={more ? "menu" : undefined}
			aria-keyshortcuts={keys}
			disabled={disabled}
			onClick={(e) => {
				if (held.current) return;
				if (why) sayAtHand({ words: why, ms: 1800 });
				else run(e.currentTarget);
			}}
		>
			{(glyph && icon ? null : face) ?? (icon && <Icon name={icon} size={22} />)}
			{names === "on" && (
				<span className="vp-side-name" aria-hidden="true">
					{tool.short ?? label}
				</span>
			)}
		</button>
	);
}

/** The button of a tool wherever its room has it, for what opens beside it; none where it is in the ring. */
export const toolButton = (id: string): HTMLElement | null =>
	document.querySelector<HTMLElement>(`:is(.vp-room, .vp-sideways) [data-tool="${id}"]`);
