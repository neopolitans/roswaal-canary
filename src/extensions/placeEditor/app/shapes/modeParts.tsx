/**
 * What Sculpt and Sketch have alike in the place editor's own chrome: the
 * chips of the row, the panel at the right, the grid's chip beside View, and
 * what is left once the tools are hidden.
 */

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { useAway } from "../BarChips.jsx";
import { KeyMark, useAlone } from "./alone.jsx";
import { GridFar } from "./GridFar.jsx";
import { studsSaid } from "./overlay.js";
import { type SizeOf, sizeSaid, useSizeDrag } from "./SizeNumber.jsx";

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
	/** It opens something. */
	more?: boolean;
	disabled?: boolean;
	onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
	return (
		<button
			type="button"
			className={cx("vp-chip", on && "on")}
			title={keys ? `${title} (${keys})` : title}
			aria-label={label}
			aria-pressed={more ? undefined : on}
			aria-haspopup={more ? "menu" : undefined}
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

/** What is in hand, with a line of it and its size: pressed for its panel, dragged for its size. */
export function HandChip({
	name,
	face,
	size,
	open,
	disabled,
	onOpen,
}: {
	name: string;
	face: ReactNode;
	size: SizeOf;
	open: boolean;
	disabled?: boolean;
	onOpen: () => void;
}) {
	const { on, bubble } = useSizeDrag({ ...size, disabled }, 320, onOpen);
	const said = size.value === null ? name : `${name} · ${sizeSaid(size, size.value).split(" ")[0]}`;
	return (
		<span className="vp-hand">
			<button
				type="button"
				className={cx("vp-chip vp-pick", open && "on")}
				title={`${name}: press for its panel (B), drag for its size`}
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
					<small>Drag for size</small>
				</span>
				<Icon name="chevron" size={12} />
			</button>
			{bubble}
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
	onOpen,
}: {
	/** As CSS paints it. */
	face: string | undefined;
	last: readonly { key: string; paint: string; take: () => void }[];
	open: boolean;
	disabled?: boolean;
	anchor?: React.RefObject<HTMLButtonElement | null>;
	onOpen: () => void;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is laid out as a block of its own.
		<span className="vp-chip vp-dyes" role="group" aria-label="Colour">
			<button
				ref={anchor}
				type="button"
				className={cx("vp-dye", open && "on")}
				title="Colour (C)"
				aria-label="Colour"
				aria-haspopup="dialog"
				aria-expanded={open}
				disabled={disabled}
				onClick={onOpen}
			>
				<i style={{ background: face }} />
				<KeyMark keys="C" />
			</button>
			{last.map(({ key, paint, take }) => (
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
	onClose,
	children,
}: {
	title: string;
	sub?: string;
	tabs?: readonly (readonly [T, string])[];
	tab?: T;
	onTab?: (tab: T) => void;
	onClose: () => void;
	children: ReactNode;
}) {
	// The View chip and the grid's stand clear of it.
	useLayoutEffect(() => {
		const { style } = document.documentElement;
		style.setProperty("--panel-now", "300px");
		return () => {
			style.removeProperty("--panel-now");
		};
	}, []);
	return (
		<section className="card shapes-drawer mode-panel" aria-label={title}>
			<header className="card-head">
				<span className="card-title">{title}</span>
				<span className="card-slot">{sub && <span className="card-sub">{sub}</span>}</span>
				<button
					type="button"
					className="tb icon-only"
					title="Close (Esc)"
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
	square,
	onNext,
	onFar,
	onFree,
	onSquare,
	onAway,
	children,
}: {
	name: string;
	far: number | null;
	/** It was chosen, and is not where a line would be by itself. */
	put: boolean;
	square: boolean;
	onNext: () => void;
	onFar: (far: number) => void;
	onFree: () => void;
	onSquare: () => void;
	/** Puts it away, where it can be. */
	onAway?: () => void;
	children?: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const wrap = useRef<HTMLDivElement>(null);
	useAway(open, wrap, () => setOpen(false));
	return (
		<div className="vp-flat" ref={wrap}>
			<button
				type="button"
				className={cx("vp-chip", open && "on")}
				title="Where a line will lie: its plane, and how far off it is. Hold G and scroll to move it"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<Icon name="tileGrid" size={18} />
				<span>
					{name}
					{far !== null && ` · ${studsSaid(far)}`}
				</span>
				<Icon name="chevron" size={12} />
			</button>
			{open && (
				<div className="vp-options-pop">
					<GridFar far={far} onFar={onFar} />
					<div className="vp-flat-acts">
						<RowChip label="Next plane" title="The next way it faces" keys="P" onClick={onNext} />
						<RowChip
							label={square ? "Back" : "Square on"}
							title={square ? "Where you were" : "Look square at it"}
							keys="O"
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
						{onAway && (
							<RowChip
								label="Put away"
								title="Lines lie on what is here again"
								keys="G"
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
				title="Show the tools (H)"
				aria-label="Show the tools"
				onClick={onShow}
			>
				<Icon name="collapseContent" size={20} />
			</button>
		</div>
	);
}
