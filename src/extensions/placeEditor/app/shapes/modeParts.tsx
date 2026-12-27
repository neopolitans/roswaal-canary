/**
 * What Sculpt and Sketch have alike in the place editor's own chrome: the
 * chips of the row, the panel at the right, the grid's chip beside View, and
 * what is left once the tools are hidden.
 */

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { Action } from "../../../../app/actions/action.js";
import { hint, keyFor, withKey } from "../../../../app/actions/keys.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { Menu } from "../../../../app/Menu.jsx";
import { useComes, usePops } from "../../../../app/motionHooks.jsx";
import { roomChanged, roomLater } from "../../../../app/room.js";
import { type Corner, over, useAway } from "../BarChips.jsx";
import { KeyMark, useAlone } from "./alone.jsx";
import { GridFar } from "./GridFar.jsx";
import { askHand, HOLDS } from "./handAsks.js";
import {
	HANDS,
	type Hand,
	TOOLS_AT,
	useHand,
	useModeForm,
	useToolsAt,
	useTwoRows,
} from "./modeForm.js";
import { studsSaid } from "./overlay.js";
import { type SizeOf, SizeTall, sizeSaid, type TallSize, useSizeDrag } from "./SizeNumber.jsx";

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
	gives,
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
	/** Its name is the first to go where the row is short of room: `barRoom.ts`. */
	gives?: boolean;
	disabled?: boolean;
	onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
	return (
		<button
			type="button"
			className={cx("vp-chip", on && "on", gives && "vp-gives")}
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

/** Chips of one choice, or of what one thing may be, joined as one. */
export function Joined({ label, children }: { label: string; children: ReactNode }) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is laid out as a block of its own.
		<span className="vp-joined" role="group" aria-label={label}>
			{children}
		</span>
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
 * A choice in the row: its chips joined, and on a phone one chip with what it
 * is now, whose menu has them all.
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
				<Joined label={label}>{chips(ways.filter(({ on }) => on !== undefined))}</Joined>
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

/**
 * One thing in the bar at a side: its glyph alone, as the tablet's bar along
 * the foot has them. Its name is said at the hand that rests on it (AtHand.tsx).
 */
export function SideTile({
	icon,
	face,
	label,
	title,
	keys,
	on,
	more,
	done,
	disabled,
	anchor,
	holds,
	named,
	onClick,
}: {
	icon?: IconName;
	face?: ReactNode;
	label: string;
	title: string;
	keys?: string;
	/** Left out, it is a press and not a switch. */
	on?: boolean;
	/** It opens something. */
	more?: boolean;
	/** The way out, filled. */
	done?: boolean;
	disabled?: boolean;
	anchor?: React.RefObject<HTMLButtonElement | null>;
	/** Held down, it is for the ring of tools. */
	holds?: boolean;
	/** Its name is under its glyph: for what somebody new to it looks for first. */
	named?: boolean;
	onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const held = useRef(false);
	const self = useRef<HTMLButtonElement>(null);
	usePops(self, done === true);
	const over = () => clearTimeout(timer.current);
	return (
		<button
			ref={anchor ?? self}
			type="button"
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
			className={cx("vp-side-tile", on && "on", done && "vp-side-done", named && "vp-side-named")}
			data-name={named ? undefined : label}
			title={keys ? `${title} (${keys})` : title}
			aria-label={label}
			aria-pressed={more ? undefined : on}
			aria-haspopup={more ? "menu" : undefined}
			aria-keyshortcuts={keys}
			disabled={disabled}
			onClick={(e) => !held.current && onClick(e)}
		>
			{face ?? (icon && <Icon name={icon} size={named ? 19 : 22} />)}
			{named && <span>{label}</span>}
		</button>
	);
}

/** What stands apart in a bar at a side. */
export const SideLine = () => <span className="vp-side-line" aria-hidden="true" />;

/** The last colours, each taken again with a press, in the bar at a side. */
export function SideDyes({
	last,
}: {
	last: readonly { key: string; paint: string; take: () => void }[];
}) {
	if (last.length === 0) return null;
	return (
		<span className="vp-side-dyes">
			{last.map(({ key, paint, take }) => (
				<button
					key={key}
					type="button"
					title="Used before"
					data-name="Used before"
					aria-label={`Colour used before, ${key}`}
					onClick={take}
				>
					<i style={{ background: paint }} />
				</button>
			))}
		</span>
	);
}

/** One bar at a side: it comes in from its edge, and goes back to it. */
function SideBar({ at, sizes, children }: { at: Hand; sizes?: boolean; children: ReactNode }) {
	const bar = useRef<HTMLDivElement>(null);
	// In its place before it is seen to come to it.
	useLayoutEffect(roomChanged, []);
	useComes(bar, `side-${at}`, { from: at });
	return (
		<div className={cx("vp-side", sizes && "vp-side--sizes", `vp-side--${at}`)}>
			{/* What takes a press is 10 more at each side than what is seen (`--reach`). */}
			<div ref={bar} className="vp-side-box" data-name={`side-${at}`} data-surface="10">
				{children}
			</div>
		</div>
	);
}

/** The bars at the sides: the sizes under the hand that does not draw, and what is in hand under the one that does. */
export function Sides({
	sizes,
	label,
	children,
}: {
	sizes: readonly TallSize[];
	label: string;
	/** What is in hand; left out where that is in the row. */
	children?: ReactNode;
}) {
	const [hand] = useHand();
	// Each time they are drawn, as what is in them may be another height; and as they go.
	useLayoutEffect(roomChanged);
	useLayoutEffect(() => roomLater, []);
	const [sizesOn, handOn]: [Hand, Hand] = hand === "right" ? ["left", "right"] : ["right", "left"];
	return (
		<>
			{sizes.length > 0 && (
				<SideBar key={sizesOn} at={sizesOn} sizes>
					<div className="vp-side-bar">
						{sizes.map((size) => (
							<SizeTall key={size.label} {...size} />
						))}
					</div>
				</SideBar>
			)}
			{children && (
				<SideBar key={handOn} at={handOn}>
					<div
						className="vp-side-bar"
						role="toolbar"
						aria-orientation="vertical"
						aria-label={label}
					>
						{children}
					</div>
				</SideBar>
			)}
		</>
	);
}

/** Where the tools stand and which hand draws, a press away on the bars themselves; Settings has the same two. */
export function PlacesTile({ side }: { side?: boolean }) {
	const [open, setOpen] = useState<Corner | null>(null);
	const [at, setAt] = useToolsAt();
	const [hand, setHand] = useHand();
	const press = (e: React.MouseEvent<HTMLButtonElement>) => setOpen(over(e.currentTarget));
	const label = "Tools and hand";
	const title = "Where these stand, and which hand draws";
	return (
		<>
			{side ? (
				<button
					type="button"
					className="vp-side-more"
					title={title}
					aria-label={label}
					aria-haspopup="menu"
					onClick={press}
				>
					<Icon name="more" size={18} />
				</button>
			) : (
				<RowChip icon="more" label={label} title={title} named={false} menu onClick={press} />
			)}
			{open && (
				<Menu
					at={open}
					label={label}
					onClose={() => setOpen(null)}
					sections={[
						{
							label: "Tools",
							entries: TOOLS_AT.map(([id, name]) => ({
								key: id,
								label: name,
								current: id === at,
								run: () => setAt(id),
							})),
						},
						{
							label: "Drawing hand",
							entries: HANDS.map(([id, name]) => ({
								key: id,
								label: name,
								current: id === hand,
								run: () => setHand(id),
							})),
						},
					]}
				/>
			)}
		</>
	);
}

/** What is in hand, with a line of it and its size: pressed for its panel, dragged for its size. */
export function HandChip({
	name,
	face,
	size,
	open,
	gives,
	disabled,
	onOpen,
}: {
	name: string;
	face: ReactNode;
	size: SizeOf;
	open: boolean;
	/** Its name is the first to go where the row is short of room, as its line says it. */
	gives?: boolean;
	disabled?: boolean;
	onOpen: () => void;
}) {
	const { phone, rails } = useModeForm();
	const { on, said: dragged } = useSizeDrag({ ...size, disabled }, onOpen);
	// With its size beside it, its name is enough.
	const two = useTwoRows();
	const said =
		size.value === null || two ? name : `${name} · ${sizeSaid(size, size.value).split(" ")[0]}`;
	return (
		<span className={cx("vp-hand", gives && "vp-gives")}>
			<button
				type="button"
				className={cx("vp-chip vp-pick", open && "on")}
				title={`${name}: press for its panel, drag for its size, hold for the ring of tools`}
				aria-haspopup="dialog"
				aria-expanded={open}
				disabled={disabled}
				{...on}
				// A pointer's press is the drag's to answer: here it is a key's.
				onClick={(e) => e.detail === 0 && onOpen()}
			>
				<span className="vp-hand-face">{face}</span>
				<span className="vp-pick-said">
					<b>{said}</b>
					{!phone && !rails && !two && <small>Drag for size</small>}
				</span>
				<Icon name="chevron" size={12} />
			</button>
			{dragged}
		</span>
	);
}

/** The colour in hand, and the last few beside it, each taken with a press. */
export function ColourChips({
	face,
	last,
	open,
	disabled,
	anchor,
	action,
	onOpen,
}: {
	/** The mode's own, for its key. */
	action: Action;
	/** As CSS paints it. */
	face: string | undefined;
	last: readonly { key: string; paint: string; take: () => void }[];
	open: boolean;
	disabled?: boolean;
	anchor?: React.RefObject<HTMLButtonElement | null>;
	onOpen: () => void;
}) {
	const two = useTwoRows();
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is laid out as a block of its own.
		<span className="vp-chip vp-dyes" role="group" aria-label="Colour">
			<button
				ref={anchor}
				type="button"
				className={cx("vp-dye", open && "on")}
				title={hint("Colour", action)}
				aria-label="Colour"
				aria-haspopup="dialog"
				aria-expanded={open}
				disabled={disabled}
				onClick={onOpen}
			>
				<i style={{ background: face }} />
				<KeyMark keys={keyFor(action) ?? ""} />
			</button>
			{(two ? [] : last).map(({ key, paint, take }) => (
				<button
					key={key}
					type="button"
					className="vp-dye-last"
					title="Used before"
					aria-label={`Colour used before, ${key}`}
					disabled={disabled}
					onClick={take}
				>
					<i style={{ background: paint }} />
				</button>
			))}
		</span>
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
	const left = (at ?? hand) === "left";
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

/** What else a mode does to the view, in the View card. */
export function ViewMore({
	of,
}: {
	of: readonly { label: string; keys: string; on?: boolean; run: () => void }[];
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is laid out as a block of its own.
		<div className="vp-view-mode" role="group" aria-label="In this mode">
			{of.map(({ label, keys, on, run }) => (
				<button
					key={label}
					type="button"
					className={cx("menu-item", on && "on")}
					aria-pressed={on}
					onClick={run}
				>
					<span className="menu-text">{label}</span>
					<span className="menu-hint">{keys}</span>
				</button>
			))}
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
