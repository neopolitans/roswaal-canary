/**
 * The menu round the pointer: all a mode has, where the hand is, so that nobody
 * goes to the bars. Its key opens it and puts it away; a letter chooses. Opened
 * by its key held, it takes what the hand is on as that is let go of.
 */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import { LAYER } from "../../../../app/layers.js";
import { type HandMenuParts, handKeys, nameOf } from "../rooms/handMenu.js";
import type { RingMode } from "../rooms/ownRing.js";
import type { Tool } from "../rooms/Tool.jsx";
import { sayAtHand } from "./AtHand.jsx";

const NAMES: Readonly<Record<RingMode, string>> = {
	build: "Place",
	sculpt: "Sculpt",
	sketch: "Sketch",
	graph: "Graph",
	map: "Node Map",
};
/** How far a hand goes that is meant to stay, in pixels. */
const STILL = 20;
/** What was used last in each mode, under the pointer as it opens again. */
const last: Partial<Record<RingMode, string>> = {};

export function HandMenu({
	mode,
	parts,
	from: opened,
	keyed = false,
	onClose,
}: {
	mode: RingMode;
	parts: HandMenuParts;
	from: { x: number; y: number };
	/** Its key is still down. */
	keyed?: boolean;
	onClose: () => void;
}) {
	const [from] = useState(opened);
	const { modes, over, under, view, own } = parts;
	const all = [...over, ...own, ...view, ...under];
	const { keys, at: letters } = handKeys(parts);
	const again = all.find(({ id }) => id === last[mode]) ?? over[0];
	const box = useRef<HTMLDivElement>(null);
	const dot = useRef<HTMLButtonElement>(null);
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	// Its middle goes under the pointer, and all of it in the window.
	useLayoutEffect(() => {
		const [whole, middle] = [box.current, dot.current].map((el) => el?.getBoundingClientRect());
		if (!whole || !middle) return;
		const place = (hand: number, off: number, size: number, room: number) =>
			Math.max(8, Math.min(room - size - 8, hand - off));
		setAt({
			left: place(from.x, middle.x - whole.x + middle.width / 2, whole.width, innerWidth),
			top: place(from.y, middle.y - whole.y + middle.height / 2, whole.height, innerHeight),
		});
	}, [from]);

	const choose = (tool: Tool) => {
		onClose();
		if (tool.why) return sayAtHand({ words: tool.why, ms: 1800 });
		if (tool.disabled) return;
		if (!tool.id.startsWith("mode.")) last[mode] = tool.id;
		tool.run();
	};
	const latest = useRef({ all, modes, keys, choose, onClose });
	latest.current = { all, modes, keys, choose, onClose };
	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		box.current?.focus({ preventScroll: true });
		const step = (by: number) => {
			const tiles = [...(box.current?.querySelectorAll<HTMLElement>("button") ?? [])];
			const now = tiles.indexOf(document.activeElement as HTMLElement);
			tiles[(Math.max(now, by < 0 ? 0 : -1) + by + tiles.length) % tiles.length]?.focus();
		};
		// The page's own keys wait while it is open.
		const key = (e: KeyboardEvent) => {
			if (["Enter", "Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.repeat) return;
			if (e.key === "ArrowRight" || e.key === "ArrowDown") return step(1);
			if (e.key === "ArrowLeft" || e.key === "ArrowUp") return step(-1);
			const { all, modes, keys, choose, onClose } = latest.current;
			const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
			const pressed = e.key === "Backspace" ? "del" : e.key.toLowerCase().replace("delete", "del");
			const mine = [...all, ...modes].find(({ id }) => keys.get(id) === pressed);
			if (plain && mine) choose(mine);
			// A letter that is nobody's leaves it open; Esc and its own key put it away.
			else if (e.key === "Escape" || e.key === " ") onClose();
		};
		let hand: { x: number; y: number } | null = null;
		const moved = (e: PointerEvent) => {
			if (hand || Math.hypot(e.clientX - from.x, e.clientY - from.y) > STILL)
				hand = { x: e.clientX, y: e.clientY };
		};
		// Let go of with the hand where it was, it stays open to be read.
		const up = (e: KeyboardEvent) => {
			if (e.key !== " ") return;
			removeEventListener("keyup", up, true);
			if (!hand) return;
			const on = document.elementFromPoint(hand.x, hand.y)?.closest("button");
			if (on && box.current?.contains(on)) on.click();
			else latest.current.onClose();
		};
		if (keyed) {
			addEventListener("pointermove", moved, true);
			addEventListener("keyup", up, true);
		}
		const lost = () => latest.current.onClose();
		addEventListener("keydown", key, true);
		addEventListener("blur", lost);
		return () => {
			removeEventListener("keydown", key, true);
			removeEventListener("pointermove", moved, true);
			removeEventListener("keyup", up, true);
			removeEventListener("blur", lost);
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	}, [from, keyed]);

	const letterOf = (tool: Tool) => letters.get(tool.id) ?? -1;
	const button = (tool: Tool, className: string, inside: ReactNode) => (
		<button
			key={tool.id}
			type="button"
			role="menuitem"
			className={cx(className, tool.on && "now", (tool.why || tool.disabled) && "off")}
			aria-label={tool.label}
			aria-disabled={!!tool.why || tool.disabled || undefined}
			data-name={nameOf(tool)}
			onClick={() => choose(tool)}
		>
			{inside}
		</button>
	);
	const row = (tools: readonly Tool[], label: string) =>
		tools.length > 0 && (
			<fieldset className="hand-menu-row" aria-label={label}>
				{tools.map((tool) =>
					button(
						tool,
						"hand-menu-tile",
						<>
							<Icon name={tool.icon ?? "more"} size={22} />
							<small aria-hidden="true">
								{keys.get(tool.id)?.replace(/^./, (c) => c.toUpperCase())}
							</small>
						</>,
					),
				)}
			</fieldset>
		);
	const column = (tools: readonly Tool[], title: string) => (
		<fieldset className="hand-menu-column" aria-label={title}>
			<b>{title}</b>
			{tools.map((tool) => {
				const [name, i] = [nameOf(tool), letterOf(tool)];
				return button(
					tool,
					"hand-menu-line",
					<>
						<Icon name={tool.icon ?? "more"} size={18} />
						<span>
							{i < 0 ? name : name.slice(0, i)}
							{i >= 0 && <u>{name[i]}</u>}
							{i >= 0 && name.slice(i + 1)}
						</span>
						{tool.keys && <kbd>{tool.keys}</kbd>}
					</>,
				);
			})}
		</fieldset>
	);
	return createPortal(
		<div
			className="tool-ring-ground"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => {
				e.stopPropagation();
				if (!(e.target as Element).closest("button, fieldset")) onClose();
			}}
			onContextMenu={(e) => e.preventDefault()}
		>
			<div
				ref={box}
				className={cx("hand-menu", !at && "measured")}
				role="menu"
				aria-label="Hand Menu"
				tabIndex={-1}
				style={at ?? undefined}
			>
				{column(view, "View")}
				<div className="hand-menu-middle">
					{row(modes, "Modes")}
					{row(over, "Tools")}
					<button
						ref={dot}
						type="button"
						role="menuitem"
						className="hand-menu-dot"
						aria-label={`Again: ${again?.label}`}
						data-name={again && nameOf(again)}
						onClick={() => again && choose(again)}
					>
						<Icon name={again?.icon ?? "more"} size={22} />
					</button>
					{row(under, "Changes")}
				</div>
				{column(own, NAMES[mode])}
			</div>
		</div>,
		document.body,
	);
}
