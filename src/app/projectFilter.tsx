/**
 * The projects list by tag: several at once, and what is shown has them all.
 * The menu that picks them, and the row that says which are picked.
 */

import type { KeyboardEvent } from "react";

import { KIND_LABEL } from "../core/projectKind.js";
import { hasTag, LEGENDARY, MADE_TAGS, type PictureTag } from "../core/projectTags.js";
import { Icon } from "./icons.jsx";
import { MenuSurface } from "./Menu.jsx";
import { TAG_ICON } from "./ProjectTile.jsx";

/** Whether a tile with `has` stays when `picked` are picked: it has every one. */
export const hasAll = (has: readonly string[], picked: readonly string[]): boolean =>
	picked.every((tag) => hasTag(has, tag));

const ROSWAALS = [...MADE_TAGS, LEGENDARY, KIND_LABEL.place, KIND_LABEL.graphs, KIND_LABEL.lune];

/** A tag in the menu, and how many tiles would show with it picked as well. */
export interface TagCount {
	tag: string;
	count: number;
}

/** Every tag the tiles have: Roswaal's own in their order, and the rest, the most used first. */
export function tagCounts(
	tiles: readonly (readonly string[])[],
	picked: readonly string[],
): { roswaals: TagCount[]; words: TagCount[] } {
	const spelt = new Map<string, { tag: string; uses: number }>();
	for (const tag of tiles.flat()) {
		const key = tag.toLowerCase();
		const known = spelt.get(key);
		if (known) known.uses++;
		else spelt.set(key, { tag, uses: 1 });
	}
	const counted = (tag: string): TagCount => ({
		tag,
		count: tiles.filter((has) => hasAll(has, [...picked, tag])).length,
	});
	const all = [...spelt.values()];
	return {
		roswaals: ROSWAALS.filter((one) => spelt.has(one.toLowerCase())).map(counted),
		words: all
			.filter(({ tag }) => !hasTag(ROSWAALS, tag))
			.sort((a, b) => b.uses - a.uses || a.tag.localeCompare(b.tag))
			.map(({ tag }) => counted(tag)),
	};
}

/** The words on `tiles` that are somebody's own, the most used first. */
export const wordsUsed = (tiles: readonly (readonly string[])[]): string[] =>
	tagCounts(tiles, []).words.map(({ tag }) => tag);

export const toggled = (picked: readonly string[], tag: string): string[] =>
	hasTag(picked, tag)
		? picked.filter((one) => one.toLowerCase() !== tag.toLowerCase())
		: [...picked, tag];

const idOf = (tag: string) => tag.toLowerCase() as PictureTag["id"];

/** Its sign, for one of Roswaal's own. */
function Sign({ tag }: { tag: string }) {
	if (hasTag([LEGENDARY], tag)) return <Icon name="star" size={14} className="legendary-star" />;
	const icon = hasTag(ROSWAALS, tag) ? TAG_ICON[idOf(tag)] : undefined;
	return icon ? <Icon name={icon} size={14} /> : null;
}

/** The arrows go from chip to chip, as they go down any menu. */
function byArrows(e: KeyboardEvent<HTMLElement>): void {
	const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
	if (!step && e.key !== "Home" && e.key !== "End") return;
	const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
	if (all.length === 0) return;
	e.preventDefault();
	const at = all.indexOf(document.activeElement as HTMLElement);
	const to = step
		? (at + step + all.length + (at < 0 && step < 0 ? 1 : 0)) % all.length
		: e.key === "Home"
			? 0
			: all.length - 1;
	all[to].focus();
}

export function TagFilterMenu({
	button,
	tiles,
	picked,
	onPick,
	onClose,
}: {
	button: HTMLElement;
	/** Each tile's tags. */
	tiles: readonly (readonly string[])[];
	picked: readonly string[];
	onPick: (picked: string[]) => void;
	onClose: () => void;
}) {
	const { roswaals, words } = tagCounts(tiles, picked);
	const chips = (label: string, all: TagCount[]) =>
		all.length > 0 && (
			<div role="group" aria-label={label}>
				<div className="menu-label">{label}</div>
				<div className="intro-chips">
					{all.map(({ tag, count }) => {
						const on = hasTag(picked, tag);
						return (
							<button
								key={tag}
								type="button"
								role="menuitemcheckbox"
								aria-checked={on}
								aria-label={`${tag}, ${count}`}
								className="intro-chip"
								// Nothing has it and those picked: pressing it would leave an empty list.
								disabled={!on && count === 0}
								onClick={() => onPick(toggled(picked, tag))}
							>
								{on ? <Icon name="check" size={14} /> : <Sign tag={tag} />}
								{tag}
								<small aria-hidden="true">{count}</small>
							</button>
						);
					})}
				</div>
			</div>
		);
	return (
		<MenuSurface
			at={{ element: button, side: "below", align: "end" }}
			label="Filter by tag"
			className="intro-filter-menu intro-menu"
			onClose={onClose}
			onKeyDown={byArrows}
		>
			{chips("Roswaal’s tags", roswaals)}
			{chips("Other tags", words)}
			<div className="intro-chips-foot">
				<button
					type="button"
					role="menuitem"
					className="tb"
					disabled={picked.length === 0}
					onClick={() => onPick([])}
				>
					Clear
				</button>
				<button type="button" role="menuitem" className="tb primary" onClick={onClose}>
					Done
				</button>
			</div>
		</MenuSurface>
	);
}

/** What is picked, over the tiles: each can be let go of, and all at once. */
export function PickedTags({
	picked,
	showing,
	onPick,
}: {
	picked: readonly string[];
	/** How many tiles show. */
	showing: number;
	onPick: (picked: string[]) => void;
}) {
	return (
		<>
			{picked.length > 0 && (
				<div className="intro-picked" role="group" aria-label="Shown by tag">
					{picked.map((tag) => (
						<button
							key={tag}
							type="button"
							className="intro-tag"
							title={`Show those without ${tag} too`}
							aria-label={`Show those without ${tag} too`}
							onClick={() => onPick(toggled(picked, tag))}
						>
							<Sign tag={tag} />
							{tag}
							<Icon name="close" size={11} />
						</button>
					))}
					<button type="button" className="tb intro-clear" onClick={() => onPick([])}>
						Clear
					</button>
				</div>
			)}
			<span className="visually-hidden" role="status">
				{picked.length > 0 ? `${showing} with ${picked.join(" and ")}` : ""}
			</span>
		</>
	);
}
