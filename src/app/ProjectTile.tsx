/**
 * A project as a tile: a small picture, its kind on it, its name, and tags
 * for what is in it. The projects panel lists your own and the examples with
 * it, and the start page its examples.
 */

import type { ReactNode } from "react";

import { KIND_LABEL, type ProjectKind } from "../core/projectKind.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";

export interface ProjectTileProps {
	name: string;
	/** When it was opened, or what is wrong with it. */
	note?: string;
	picture?: string;
	/** Said in the picture's place when there is none. */
	noPicture?: string;
	kind?: ProjectKind;
	tags?: string[];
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
	const { name, note, picture, kind, tags = [], current, gone, action } = props;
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
					{kind && <span className={cx("project-kind", kind)}>{KIND_LABEL[kind]}</span>}
					{props.elsewhere && (
						<span className="project-elsewhere">
							<Icon name="external" size={14} />
							Open in another tab
						</span>
					)}
				</span>
				<span className="project-tile-name">{name}</span>
				{note && <span className="project-tile-note">{note}</span>}
				<ProjectTags tags={tags} />
			</button>
			{action}
		</div>
	);
}

export function ProjectTags({ tags }: { tags: string[] }) {
	if (tags.length === 0) return null;
	return (
		<span className="project-tags">
			{tags.map((tag) => (
				<span key={tag}>{tag}</span>
			))}
		</span>
	);
}
