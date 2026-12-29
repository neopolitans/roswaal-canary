/**
 * A project as a tile: a small picture, its name, its note and its tags. The
 * projects panel lists your own and the examples with it, and the start page
 * its examples. On the picture stand a pin, and the sign of an example that
 * asks for strong hardware, and nothing else.
 */

import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";

import { DEMANDING, detailSaid } from "../core/demoProjects.js";
import type { ProjectKind } from "../core/projectKind.js";
import { TAG_GLYPH, type TagId, type TileTag, tileTags } from "../core/projectTags.js";
import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";

export interface ProjectTileProps {
	name: string;
	/** Its note, or an example's words: the start of it shows. */
	about?: string;
	/** When it was opened, or what is wrong with it. */
	note?: string;
	/** Its folder's path, in small letters and cut at its beginning, which most share. */
	folder?: string;
	picture?: string;
	/** Said in the picture's place when there is none. */
	noPicture?: string;
	/** What Roswaal sees in it. */
	kind?: ProjectKind;
	/** The tags it was given. */
	tags?: readonly string[];
	/** What else is known of it, after the tags: "2 graphs". */
	counts?: readonly string[];
	/** An example that asks for strong hardware: its sign on the picture. */
	demanding?: boolean;
	/** The one open now. */
	current?: boolean;
	/** Another tab has it open, said across its picture. */
	elsewhere?: boolean;
	/** It could not be opened, or is not where it was. */
	gone?: boolean;
	disabled?: boolean;
	title?: string;
	onOpen: () => void;
	/** One's own: whether it is pinned, and the press that changes it. */
	pin?: { on: boolean; onToggle: () => void };
	/** Over the picture, at its other corner: the menu, or taking it off the list. */
	action?: ReactNode;
	/** Under it, in place of its tags: what to do about one that is not there. */
	foot?: ReactNode;
	/** Shows every tag, where there are more than fit. */
	onMore?: () => void;
}

export function ProjectTile(props: ProjectTileProps) {
	const { name, note, picture, kind, tags = [], counts = [], current, gone, action, pin } = props;
	const shown = tileTags(kind, tags, counts);
	const id = useId();
	return (
		<div className={cx("project-tile", current && "on", gone && "gone")}>
			<button
				type="button"
				className="project-tile-open"
				disabled={props.disabled}
				title={props.title}
				aria-current={current || undefined}
				aria-describedby={shown.length > 0 && !props.foot ? id : undefined}
				onClick={props.onOpen}
			>
				<span
					className="project-tile-picture"
					style={picture ? { backgroundImage: `url("${picture}")` } : undefined}
				>
					{!picture && (props.noPicture ?? "No picture yet")}
					{props.demanding && <DemandingSign />}
					{props.elsewhere && (
						<span className="project-elsewhere">
							<Icon name="external" size={14} />
							Open in another tab
						</span>
					)}
				</span>
				<span className="project-tile-name">{name}</span>
				{props.about && <span className="project-tile-about">{props.about}</span>}
				{note && <span className="project-tile-note">{note}</span>}
				{props.folder && (
					<span className="project-tile-folder">
						<bdi dir="ltr">{props.folder}</bdi>
					</span>
				)}
			</button>
			{props.foot ? (
				<span className="project-tile-foot">{props.foot}</span>
			) : (
				<TileTags id={id} tags={shown} onMore={props.onMore} />
			)}
			{pin && (
				<button
					type="button"
					className={cx("tb icon-only project-pin", pin.on && "on")}
					aria-pressed={pin.on}
					title={pin.on ? `Unpin ${name}` : `Pin ${name}: it stands first`}
					aria-label={`Pin ${name}`}
					onClick={pin.onToggle}
				>
					<Icon name="pin" size={16} />
				</button>
			)}
			{action}
		</div>
	);
}

const Warning = () => (
	<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path d={DEMANDING.sign} fill="currentColor" fillRule="evenodd" />
	</svg>
);

/** The warning on an example that asks for strong hardware, on its sheet: a sign and words, in a shape no tag has. */
export function DemandingChip() {
	return (
		<span className="demanding-chip">
			<Warning />
			<span aria-hidden="true">{DEMANDING.label}</span>
			<span className="visually-hidden">{DEMANDING.spoken}</span>
		</span>
	);
}

/** The same on its tile: the sign alone, whose words are read aloud and are its tooltip. */
export function DemandingSign() {
	return (
		<span className="demanding-chip bare" title={DEMANDING.spoken}>
			<Warning />
			<span className="visually-hidden">{DEMANDING.spoken}</span>
		</span>
	);
}

/** What a technical demo is, on its sheet: quiet, for it is a name and no warning. */
export function DetailChip({ detail }: { detail: string }) {
	return <span className="detail-chip">{detailSaid(detail)}</span>;
}

/** Each tag's sign. */
export const TAG_ICON: Record<TagId, IconName> = TAG_GLYPH;

function TagChip({ id, label }: TileTag) {
	if (id === undefined) return <span>{label}</span>;
	return (
		<span className={id === "legendary" ? "legendary-chip" : `project-kind ${id}`}>
			<Icon name={TAG_ICON[id]} size={12} />
			{label}
		</span>
	);
}

/** The rows of tags a tile has, and the room "+2" takes with the gap before it, in pixels. */
const ROWS = 2;
const MORE_ROOM = 40;

/**
 * How many of a row of chips are shown, by where each stands with none left
 * out: all, where they take no more than `ROWS` rows, and else as many as
 * leave room for "+2" after them.
 */
export function chipsShown(
	chips: readonly { top: number; right: number }[],
	width: number,
): number {
	const rows = [...new Set(chips.map(({ top }) => top))];
	if (rows.length <= ROWS) return chips.length;
	const last = rows[ROWS - 1];
	let n = chips.findIndex(({ top }) => top > last);
	while (n > 1 && chips[n - 1].top === last && chips[n - 1].right + MORE_ROOM > width) n--;
	return n;
}

/** A tile's tags, on two rows at most, and how many more there are. */
export function TileTags({
	id,
	tags,
	onMore,
}: {
	id?: string;
	tags: readonly TileTag[];
	/** Shows them all; where nothing does, the number is only said. */
	onMore?: () => void;
}) {
	const row = useRef<HTMLSpanElement>(null);
	const [shown, setShown] = useState(tags.length);
	const all = tags.map(({ label }) => label).join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: other tags take other room.
	useLayoutEffect(() => {
		const el = row.current;
		if (!el) return;
		const fit = () => {
			// Every one is laid out for the measure, and those over are put away again before a paint.
			const chips = [...el.querySelectorAll<HTMLElement>("[data-tag] > span")];
			const holders = chips.map((chip) => chip.parentElement as HTMLElement);
			for (const holder of holders) holder.hidden = false;
			const n = chipsShown(
				chips.map((chip) => ({ top: chip.offsetTop, right: chip.offsetLeft + chip.offsetWidth })),
				el.clientWidth,
			);
			holders.forEach((holder, i) => {
				holder.hidden = i >= n;
			});
			setShown(n);
		};
		fit();
		if (typeof ResizeObserver === "undefined") return;
		let wide = el.clientWidth;
		const watch = new ResizeObserver(() => {
			if (el.clientWidth === wide) return;
			wide = el.clientWidth;
			fit();
		});
		watch.observe(el);
		return () => watch.disconnect();
	}, [all]);
	if (tags.length === 0) return null;
	const over = tags.slice(shown).map(({ label }) => label);
	const said = `${over.length} more: ${over.join(", ")}`;
	return (
		<span ref={row} id={id} className="project-tags project-tags--tile">
			{tags.map((tag) => (
				<span key={tag.label} data-tag="">
					<TagChip {...tag} />
				</span>
			))}
			{over.length > 0 &&
				(onMore ? (
					<button
						type="button"
						className="project-tags-more"
						title={said}
						aria-label={said}
						onClick={onMore}
					>
						+{over.length}
					</button>
				) : (
					<span className="project-tags-more" title={said}>
						+{over.length}
					</span>
				))}
		</span>
	);
}

/** An example's tags on its sheet, all of them and as plain words. */
export function ProjectTags({ tags }: { tags: readonly string[] }) {
	if (tags.length === 0) return null;
	return (
		<span className="project-tags">
			{tags.map((tag) => (
				<span key={tag}>{tag}</span>
			))}
		</span>
	);
}
