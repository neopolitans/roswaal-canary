/**
 * What Sculpt and Sketch have alike over the scene: the chips of the row, the
 * panel that opens, the chip of the plane drawn on, and what is left once the
 * tools are hidden. The tools themselves are `rooms/`'s.
 */

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { Action } from "../../../../app/actions/action.js";
import { hint, keyFor, withKey } from "../../../../app/actions/keys.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { useRoom } from "../../../../app/drawRoom.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { Menu } from "../../../../app/Menu.jsx";
import { roomChanged, roomLater } from "../../../../app/room.js";
import { type Corner, over, useAway } from "../BarChips.jsx";
import { KeyMark, useAlone } from "./alone.jsx";
import { GridFar } from "./GridFar.jsx";
import { type Hand, useHand, useModeForm } from "./modeForm.js";
import { studsSaid } from "./overlay.js";

/** A chip of the row. Without `label` shown it is its icon alone. */
export function RowChip({
	icon,
	face,
	label,
	title,
	keys,
	on,
	named = true,
	more,
	menu = more,
	disabled,
	onClick,
}: {
	icon?: IconName;
	face?: ReactNode;
	label: string;
	title: string;
	keys?: string;
	/** Left out, it is a press and not a switch. */
	on?: boolean;
	named?: boolean;
	/** It opens something, and says so. */
	more?: boolean;
	/** It opens something, and its icon says that. */
	menu?: boolean;
	disabled?: boolean;
	onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
	return (
		<button
			type="button"
			className={cx("vp-chip", on && "on")}
			title={keys ? `${title} (${keys})` : title}
			data-name={named ? undefined : label}
			aria-label={label}
			aria-pressed={menu ? undefined : on}
			aria-haspopup={menu ? "menu" : undefined}
			aria-keyshortcuts={keys}
			disabled={disabled}
			onClick={onClick}
		>
			{face ?? (icon && <Icon name={icon} size={18} />)}
			{named && <span>{label}</span>}
			{more && <Icon name="chevron" size={12} />}
			{keys && <KeyMark keys={keys} />}
		</button>
	);
}

/** One of a choice, or something done beside it. */
export interface Way {
	label: string;
	title: string;
	icon?: IconName;
	keys?: string;
	/** Left out, it does something, and is not one of the choice. */
	on?: boolean;
	run: () => void;
}

/**
 * A choice for a moment, in the row: its chips joined, and on a phone one chip
 * with what it is now, whose menu has them all.
 */
export function Choice({
	label,
	ways,
	named = true,
	disabled,
}: {
	label: string;
	ways: readonly Way[];
	named?: boolean;
	disabled?: boolean;
}) {
	const { phone, rails } = useModeForm();
	const [at, setAt] = useState<Corner | null>(null);
	const now = ways.find(({ on }) => on) ?? ways[0];
	if (!phone && !rails) {
		const chips = (of: readonly Way[]) =>
			of.map(({ run, ...way }) => (
				<RowChip key={way.label} {...way} named={named} disabled={disabled} onClick={run} />
			));
		return (
			<>
				<span className="vp-joined" role="group" aria-label={label}>
					{chips(ways.filter(({ on }) => on !== undefined))}
				</span>
				{chips(ways.filter(({ on }) => on === undefined))}
			</>
		);
	}
	return (
		<>
			<RowChip
				icon={now.icon}
				label={now.label}
				title={label}
				more
				disabled={disabled}
				onClick={(e) => setAt(over(e.currentTarget))}
			/>
			{at && (
				<Menu
					at={at}
					label={label}
					className="vp-context-menu--touch"
					onClose={() => setAt(null)}
					sections={[true, false].map((one) => ({
						entries: ways
							.filter(({ on }) => (on !== undefined) === one)
							.map(({ label: name, title, icon, on, run }) => ({
								label: name,
								title,
								icon,
								current: on,
								run,
							})),
					}))}
				/>
			)}
		</>
	);
}

/** What is open of the mode, at the right under the View chip. It stops above the row. */
export function ModePanel<T extends string>({
	title,
	sub,
	tabs,
	tab,
	onTab,
	at,
	pin,
	wide,
	onClose,
	children,
}: {
	title: string;
	sub?: string;
	tabs?: readonly (readonly [T, string])[];
	tab?: T;
	onTab?: (tab: T) => void;
	/** Which side it is at; else that of the hand that draws. */
	at?: Hand;
	/** It goes as a line is begun, unless it is pinned. */
	pin?: { on: boolean; set: (on: boolean) => void };
	/** It has more room where the window is large. */
	wide?: boolean;
	onClose: () => void;
	children: ReactNode;
}) {
	const { phone, rails } = useModeForm();
	const [hand] = useHand();
	const [room] = useRoom();
	// In Desk beside the tools it is opened from, and not under the hand that draws.
	const own = room === "desk" ? (hand === "left" ? "right" : "left") : hand;
	const left = (at ?? own) === "left";
	// biome-ignore lint/correctness/useExhaustiveDependencies: as wide as it is, it leaves the bars more or less room
	useLayoutEffect(() => {
		// On a phone it has the sticks' room, and what stood there comes back as it shuts.
		if (phone || rails) {
			document.documentElement.toggleAttribute("data-mode-sheet", true);
			return () => {
				document.documentElement.removeAttribute("data-mode-sheet");
			};
		}
		// It stands clear of the bars, and the View chip and the grid's of it.
		roomChanged();
		return roomLater;
	}, [phone, rails, wide]);
	return (
		<section
			className={cx(
				"card shapes-drawer mode-panel",
				left && "mode-panel--left",
				wide && "mode-panel--wide",
			)}
			aria-label={title}
		>
			<header className="card-head">
				<span className="card-title">{title}</span>
				<span className="card-slot">{sub && <span className="card-sub">{sub}</span>}</span>
				{pin && (
					<button
						type="button"
						className={cx("tb icon-only", pin.on && "on")}
						title="Keep it open while you draw"
						aria-label="Pin"
						aria-pressed={pin.on}
						onClick={() => pin.set(!pin.on)}
					>
						<Icon name="pin" size={14} />
					</button>
				)}
				<button
					type="button"
					className="tb icon-only"
					title={withKey("Close", "Esc")}
					aria-label="Close"
					onClick={onClose}
				>
					<Icon name="close" size={14} />
				</button>
			</header>
			{tabs && (
				<div className="segmented mode-tabs" role="tablist">
					{tabs.map(([id, label]) => (
						<button
							key={id}
							type="button"
							role="tab"
							aria-selected={id === tab}
							className={cx(id === tab && "on")}
							onClick={() => onTab?.(id)}
						>
							{label}
						</button>
					))}
				</div>
			)}
			{children}
		</section>
	);
}

/** The flat lines are drawn on: which it is and how far off, and what can be done with it. */
export function FlatChip({
	name,
	far,
	put,
	actions,
	square,
	onNext,
	onFar,
	onFree,
	onSquare,
	onAway,
	through,
	onThrough,
	children,
}: {
	name: string;
	far: number | null;
	/** It was chosen, and is not where a line would be by itself. */
	put: boolean;
	square: boolean;
	/** The mode's own, for their keys. */
	actions: { next: Action; square: Action; away: Action };
	onNext: () => void;
	onFar: (far: number) => void;
	onFree: () => void;
	onSquare: () => void;
	/** Puts it away, where it can be. */
	onAway?: () => void;
	/** Lines go through water; null where there is none. */
	through: boolean | null;
	onThrough: (on: boolean) => void;
	children?: ReactNode;
}) {
	const { phone } = useModeForm();
	const [open, setOpen] = useState(false);
	const wrap = useRef<HTMLDivElement>(null);
	useAway(open, wrap, () => setOpen(false));
	return (
		<div className="vp-flat" ref={wrap}>
			<button
				type="button"
				className={cx("vp-chip", open && "on")}
				title={`Where a line will lie: its plane, and how far off it is${keyFor(actions.away) ? `. Hold ${keyFor(actions.away)} and scroll to move it` : ""}`}
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<Icon name="landsGrid" size={18} />
				<span>
					{!(phone && far !== null) && name}
					{far !== null && `${phone ? "" : " · "}${studsSaid(far)}`}
				</span>
				<Icon name="chevron" size={12} />
			</button>
			{open && (
				<div className="vp-options-pop">
					<GridFar far={far} onFar={onFar} />
					<div className="vp-flat-acts">
						<RowChip
							label="Next Plane"
							title="The next way it faces"
							keys={keyFor(actions.next)}
							onClick={onNext}
						/>
						<RowChip
							label={square ? "Back" : "Square on"}
							title={square ? "Where you were" : "Look square at it"}
							keys={keyFor(actions.square)}
							on={square}
							onClick={onSquare}
						/>
						{put && (
							<RowChip
								label="Automatic"
								title="Wherever a line would be by itself"
								onClick={onFree}
							/>
						)}
						{children}
						{through !== null && (
							<RowChip
								label="Through the water"
								title={through ? "Lines lie on what is under the water" : "Lines lie on the water"}
								on={through}
								onClick={() => onThrough(!through)}
							/>
						)}
						{onAway && (
							<RowChip
								label="Put away"
								title="Lines lie on what is here again"
								keys={keyFor(actions.away)}
								onClick={onAway}
							/>
						)}
					</div>
				</div>
			)}
		</div>
	);
}

/** Everything but the drawing is put away, and this brings it back. */
export function Bare({ onShow }: { onShow: () => void }) {
	useAlone();
	return (
		<div className="shapes-mode shapes-mode--bare">
			<button
				type="button"
				className="shapes-show vp-chip"
				title={hint("Show the tools", SCULPT.bare)}
				aria-label="Show the tools"
				onClick={onShow}
			>
				<Icon name="collapseContent" size={20} />
			</button>
		</div>
	);
}
