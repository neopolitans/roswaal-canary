/**
 * A project as a tile: a small picture, its kind on it, its name, and tags
 * for what is in it. The projects panel lists your own and the examples with
 * it, and the start page its examples.
 */

import type { ReactNode } from "react";

import { DEMANDING, detailSaid } from "../core/demoProjects.js";
import type { ProjectKind } from "../core/projectKind.js";
import { LEGENDARY, type PictureTag, shownTags, TAG_GLYPH } from "../core/projectTags.js";
import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";

export interface ProjectTileProps {
	name: string;
	/** Its note, or an example's words: the start of it shows. */
	about?: string;
	/** When it was opened, or what is wrong with it. */
	note?: string;
	picture?: string;
	/** Said in the picture's place when there is none. */
	noPicture?: string;
	/** What Roswaal sees in it. */
	kind?: ProjectKind;
	/** The tags it was given: Roswaal's own are on the picture, the rest under the name. */
	tags?: readonly string[];
	/** What else is known of it, after the tags: "2 graphs". */
	counts?: readonly string[];
	/** An example that asks for strong hardware: a warning on its picture. */
	demanding?: boolean;
	/** How much detail a technical demo draws, said on its picture. */
	detail?: string;
	/** The one open now. */
	current?: boolean;
	/** Another tab has it open, said across its picture. */
	elsewhere?: boolean;
	/** It could not be opened, or is not where it was. */
	gone?: boolean;
	disabled?: boolean;
	title?: string;
	onOpen: () => void;
	/** Beside the name: taking it off the list. */
	action?: ReactNode;
}

export function ProjectTile(props: ProjectTileProps) {
	const { name, note, picture, kind, tags = [], counts = [], current, gone, action } = props;
	const shown = shownTags(kind, tags);
	return (
		<div className={cx("project-tile", current && "on", gone && "gone")}>
			<button
				type="button"
				className="project-tile-open"
				disabled={props.disabled}
				title={props.title}
				aria-current={current || undefined}
				onClick={props.onOpen}
			>
				<span
					className="project-tile-picture"
					style={picture ? { backgroundImage: `url("${picture}")` } : undefined}
				>
					{!picture && (props.noPicture ?? "No picture yet")}
					{(shown.picture.length > 0 || props.detail !== undefined || shown.legendary) && (
						<span className="project-picture-foot">
							<PictureTags tags={shown.picture} />
							{props.detail !== undefined && <span className="detail-chip">{props.detail}</span>}
							{shown.legendary && props.demanding && <LegendaryChip bare />}
						</span>
					)}
					{props.demanding && <DemandingChip />}
					{shown.legendary && !props.demanding && <LegendaryChip />}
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
				<ProjectTags tags={[...shown.under, ...counts]} />
			</button>
			{action}
		</div>
	);
}

/** The warning on an example that asks for strong hardware: a sign and words, in a shape no tag has. */
export function DemandingChip() {
	return (
		<span className="demanding-chip">
			<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
				<path d={DEMANDING.sign} fill="currentColor" fillRule="evenodd" />
			</svg>
			<span aria-hidden="true">{DEMANDING.label}</span>
			<span className="visually-hidden">{DEMANDING.spoken}</span>
		</span>
	);
}

/**
 * Roswaal's golden tag: a star and its name, on a dark ground of its own in
 * every theme. `bare`, the star alone, beside a warning that says the word.
 */
export function LegendaryChip({ bare }: { bare?: boolean }) {
	return (
		<span className={cx("legendary-chip", bare && "bare")}>
			<Icon name="star" size={12} />
			{!bare && LEGENDARY}
		</span>
	);
}

/** What a technical demo is, on its sheet: quiet, for it is a name and no warning. */
export function DetailChip({ detail }: { detail: string }) {
	return <span className="detail-chip">{detailSaid(detail)}</span>;
}

/** Each tag's sign. */
export const TAG_ICON: Record<PictureTag["id"], IconName> = TAG_GLYPH;

/** What a project is, on its picture: a sign, a word and a colour each. */
export function PictureTags({ tags }: { tags: readonly PictureTag[] }) {
	if (tags.length === 0) return null;
	return (
		<span className="project-kinds">
			{tags.map(({ id, label }) => (
				<span key={id} className={cx("project-kind", id)}>
					<Icon name={TAG_ICON[id]} size={12} />
					{label}
				</span>
			))}
		</span>
	);
}

export function ProjectTags({ tags }: { tags: readonly string[] }) {
	if (tags.length === 0) return null;
	return (
		<span className="project-tags">
			{tags.map((tag) =>
				tag === LEGENDARY ? <LegendaryChip key={tag} /> : <span key={tag}>{tag}</span>,
			)}
		</span>
	);
}
