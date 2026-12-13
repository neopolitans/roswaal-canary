/**
 * Pieces every inspecting panel shares: a section's heading, and what the
 * panel is showing at its top.
 *
 * One heading for the Inspector's lists and pins, Properties' groups, the
 * Project panel's two halves and the type picker's groups: its name in the
 * accent colour with a line running on from it, a count, and a fold. It
 * replaced a handful of grey capitals that sat too close to the rows under
 * them to tell apart. `docs/toolbars.ts` draws the same markup.
 */

import { type CSSProperties, type MouseEvent, type ReactNode, useState } from "react";
import { mixable } from "./colourChannels.js";
import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";

export interface SectionHeadProps {
	title: string;
	/** How many things the section holds, beside its name. */
	count?: number;
	/** Folded or not. Without `onToggle` the heading is a heading and nothing else. */
	open?: boolean;
	onToggle?: () => void;
	/** Buttons at the far end of the line, such as Add. */
	children?: ReactNode;
	hint?: string;
}

export function SectionHead({
	title,
	count,
	open = true,
	onToggle,
	children,
	hint,
}: SectionHeadProps) {
	const inner = (
		<>
			{onToggle && <Icon name="chevron" size={14} className="pane-fold" />}
			<span className="pane-title">{title}</span>
			{count !== undefined && <span className="pane-count">{count}</span>}
		</>
	);
	return (
		<div className="pane-head" title={hint}>
			{onToggle ? (
				<button type="button" className="pane-toggle" aria-expanded={open} onClick={onToggle}>
					{inner}
				</button>
			) : (
				<span className="pane-toggle">{inner}</span>
			)}
			<span className="pane-line" />
			{children && <span className="pane-tools">{children}</span>}
		</div>
	);
}

/** A section that folds, open to begin with. Not remembered: it is tidying, not a setting. */
export function useFold(initial = true): [boolean, () => void] {
	const [open, setOpen] = useState(initial);
	return [open, () => setOpen((was) => !was)];
}

/** Add, at the end of a heading's line: "Add", or what it adds when the heading does not say. */
export function AddButton({
	onClick,
	title,
	label = "Add",
}: {
	onClick: (event: MouseEvent<HTMLButtonElement>) => void;
	title?: string;
	label?: string;
}) {
	return (
		<button type="button" className="tb pane-add" title={title} onClick={onClick}>
			<Icon name="plus" size={13} />
			{label}
		</button>
	);
}

export interface IdentProps {
	name: string;
	/** What kind of thing it is: a node's category, an instance's class. */
	kind: string;
	/** The badge's colour: the node's, the folder's. */
	color: string;
	icon?: IconName;
	/** A glyph drawn some other way, in place of `icon`: a class's icon. */
	glyph?: ReactNode;
	children?: ReactNode;
	className?: string;
}

/** What the panel is showing: a badge in its colour, its name, and its kind. */
export function Ident({ name, kind, color, icon, glyph, children, className }: IdentProps) {
	return (
		<div className={cx("ident", className)}>
			<span className="ident-badge" style={{ background: color }}>
				{glyph ?? (icon && <Icon name={icon} size={17} />)}
			</span>
			<span className="ident-text">
				<span className="ident-name">{name}</span>
				<span className="ident-kind">{kind}</span>
			</span>
			{children && <span className="ident-tools">{children}</span>}
		</div>
	);
}

/**
 * A row's indent, and its depth for the guides: a hairline under each open
 * folder, drawn by `.tree-row::before`.
 *
 * `from` is the first depth that has a folder row to hang a line from. The
 * Project panel's top folders sit under a section heading rather than a
 * folder, so their level draws no line; a place's services are its top rows.
 */
/**
 * One level of a tree's indent: a chevron and the gap after it, so a row's
 * chevron sits under its parent's icon rather than between its parent's
 * chevron and icon. The indent guides in theme.css step by the same.
 */
export const INDENT = 20;

export function depthStyle(depth: number, from = 0): CSSProperties {
	return {
		paddingLeft: 6 + depth * INDENT,
		"--depth": Math.max(0, depth - from),
		"--guide-from": from,
	} as CSSProperties;
}

export interface HeadingProps {
	name: string;
	/** What kind of thing it is, quieter, after the name: a node's category, a class. */
	kind: string;
	/** The tile's colour: the node's, the script's. */
	color: string;
	icon?: IconName;
	/** A glyph drawn some other way, in place of `icon`: a class's icon. */
	glyph?: ReactNode;
	/**
	 * Renames it: a pencil beside the name, which turns the name into a field.
	 * Absent, there is no pencil.
	 */
	rename?: {
		/** What the field holds: the label, which may be empty. */
		value: string;
		/** What it is called while the label is empty. */
		placeholder: string;
		onChange: (value: string) => void;
		disabled?: boolean;
	};
	/** Read-only: a lock in the pencil's place. */
	readOnly?: boolean;
	/** The tile is a button that opens and closes About, for Properties. */
	onTile?: () => void;
	tileOn?: boolean;
	tileTitle?: string;
	/** A word in a pill after the name, kept when the kind gives way: a graph's runtime where it is not the project's. */
	tag?: string;
}

/**
 * The 1.2.0 heading: what the panel shows, on one line in the card's header.
 *
 * Its colour tile, its name with a pencil to rename it, and its kind, which
 * gives way first when the line is short. The name is the node's label, so
 * the Label field goes; the big name card under the header goes too.
 */
export function Heading({
	name,
	kind,
	color,
	icon,
	glyph,
	rename,
	readOnly,
	onTile,
	tileOn,
	tileTitle,
	tag,
}: HeadingProps) {
	const [editing, setEditing] = useState(false);
	const tileGlyph = glyph ?? (icon && <Icon name={icon} size={14} />);
	return (
		<span className="heading">
			{onTile ? (
				<button
					type="button"
					className={cx("heading-tile", tileOn && "on")}
					style={{ background: color }}
					title={tileTitle}
					aria-label={tileTitle}
					aria-expanded={tileOn}
					onClick={onTile}
				>
					{tileGlyph}
				</button>
			) : (
				<span className="heading-tile" style={{ background: color }} aria-hidden>
					{tileGlyph}
				</span>
			)}
			{editing && rename ? (
				<input
					className="tb heading-field"
					// The field replaces the name it renames, where the eye already is.
					// biome-ignore lint/a11y/noAutofocus: opened by the pencil, for typing at once.
					autoFocus
					value={rename.value}
					placeholder={rename.placeholder}
					aria-label="Name"
					onChange={(e) => rename.onChange(e.target.value)}
					onBlur={() => setEditing(false)}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === "Escape") setEditing(false);
					}}
				/>
			) : (
				<span className="heading-name" title={name}>
					{name}
				</span>
			)}
			{readOnly ? (
				<span className="heading-lock" title="Read-only" role="img" aria-label="Read-only">
					<Icon name="lock" size={13} />
				</span>
			) : (
				rename &&
				!editing && (
					<button
						type="button"
						className="tb icon-only heading-rename"
						title="Rename"
						aria-label="Rename"
						disabled={rename.disabled}
						onClick={() => setEditing(true)}
					>
						<Icon name="rename" size={13} />
					</button>
				)
			)}
			{tag && <span className="heading-tag">{tag}</span>}
			<span className="heading-kind" title={kind}>
				{kind}
			</span>
		</span>
	);
}

/** (?), first of the card's own buttons: folds the description and the docs open. */
export function AboutButton({
	open,
	onToggle,
	title,
}: {
	open: boolean;
	onToggle: () => void;
	title: string;
}) {
	return (
		<button
			type="button"
			className={cx("tb icon-only", open && "on")}
			title={title}
			aria-label={title}
			aria-expanded={open}
			onClick={onToggle}
		>
			<Icon name="help" size={15} />
		</button>
	);
}

/** What (?) folds open: the description whole, and a link to the docs page. */
export function AboutBox({
	children,
	docs,
	note,
	color,
}: {
	children?: ReactNode;
	/** The docs page, by its address. */
	docs?: { href: string; target?: string };
	/** A quieter line at the foot beside the link: a kind, a path. */
	note?: ReactNode;
	/** The box's tint: the node's colour. */
	color?: string;
}) {
	return (
		<div
			className="about-box"
			style={color ? (mixable({ "--about": color }) as CSSProperties) : undefined}
		>
			{children}
			{(docs || note) && (
				<span className="about-foot">
					<span className="about-note">{note}</span>
					{docs && (
						<a className="about-docs" href={docs.href} target={docs.target}>
							Docs page
							<Icon name="external" size={12} />
						</a>
					)}
				</span>
			)}
		</div>
	);
}
