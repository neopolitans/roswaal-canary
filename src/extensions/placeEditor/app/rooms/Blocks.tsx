/** What `arrange` puts together, drawn: standing in a column, or lying along the shelf. */

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import { onRoomChanged } from "../../../../app/room.js";
import { SizeFlat, SizeTall } from "../shapes/SizeNumber.jsx";
import { Dyes } from "./Dyes.jsx";
import type { Block, BrushCard } from "./parts.js";
import { type Tool, ToolTile } from "./Tool.jsx";

/** The most of each beside what is in hand, in a column; rooms.css takes some away where it is low. */
const KIN = 4;
const DYES = 5;

const Line = () => <span className="vp-side-line" aria-hidden="true" />;

const Card = ({ card, className }: { card: BrushCard; className: string }) => (
	<button
		type="button"
		className={cx(className, card.on && "on")}
		data-name={card.name}
		aria-label={card.name}
		aria-pressed={card.on}
		onClick={card.take}
	>
		{card.picture}
		{className === "vp-brush-card" && <span>{card.name}</span>}
	</button>
);

/** One box of a column: its blocks from the top down, with a line between any two. */
export function Standing({ blocks, glyphs }: { blocks: readonly Block[]; glyphs?: boolean }) {
	return blocks.map((block, i) => (
		<span key={`${block.kind}-${i}`} className={`vp-block vp-block--${block.kind}`}>
			{i > 0 && <Line />}
			{block.kind === "tools" && block.title && <b className="vp-box-title">{block.title}</b>}
			{block.kind === "sizes" && block.tool && <ToolTile tool={block.tool} className="vp-steady" />}
			{block.kind === "sizes"
				? block.sizes.map((size) => <SizeTall key={size.label} {...size} />)
				: block.kind === "tools"
					? block.tools.map((tool) => <ToolTile key={tool.id} tool={tool} glyph={glyphs} />)
					: null}
			{block.kind === "brushes" && (
				<>
					<ToolTile tool={block.tool} className="vp-brush-now" />
					{block.cards
						.filter(({ on }) => !on)
						.slice(0, KIN)
						.map((card) => (
							<Card key={card.id} card={card} className="vp-kin" />
						))}
				</>
			)}
			{block.kind === "colours" && (
				<>
					<ToolTile tool={block.tool} className="vp-well" />
					<Dyes last={block.last.slice(0, DYES)} />
				</>
			)}
			{block.kind === "layers" && <ToolTile tool={block.tool} />}
		</span>
	));
}

const Heart = () => (
	<svg className="vp-heart" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M12 20.5C6 16 3.5 12.5 3.5 9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 3.5-2.5 7-8.5 11.5z" />
	</svg>
);

/** A brush on the shelf, and the room between two. */
const WIDE = 92;
const BETWEEN = 6;
/** What the two rails of a phone on its side have, with the room beside them. */
const RAILS = 148;
/** Between two groups where there are lines of them, and with the line drawn between where there are none: rooms.css. */
const LINES_GAP = 14;
const GROUPS_GAP = 21;
/** With fewer than these beside all else, they have a line of their own. */
const FEW = 3;

/**
 * How many brushes the shelf has room for: `free` across, of which all else
 * takes `others`. `lines`: not all of it goes on one line, and `beside` them
 * on theirs is what opens the library, and `after` them the steps and Done.
 * `passing`: of the others, what is there only for the tool in hand. Whether
 * there are lines goes by the rest, so that no tool moves as it is taken up.
 */
export function shelfFits(
	free: number,
	others: number,
	brushes: { most: number; beside: number; after: number } | null,
	passing = 0,
): { lines: boolean; cards: number } {
	if (!brushes) return { lines: others > free, cards: 0 };
	const { most, beside, after } = brushes;
	const fits = (room: number) =>
		Math.max(0, Math.min(most, Math.floor((room + BETWEEN) / (WIDE + BETWEEN))));
	const one = fits(free - others);
	if (fits(free - others + passing) >= Math.min(FEW, most))
		return { lines: false, cards: Math.max(passing > 0 ? 1 : 0, one) };
	const two = fits(free - beside - after);
	// On a phone the steps have a line of their own.
	return { lines: true, cards: Math.max(1, two >= FEW ? two : fits(free - beside)) };
}

/** A colour used before, under a finger. */
const DOT = 44;
/** How many of those stand beside the one in hand, where `over` is free of a line. */
export const dyesFit = (over: number, most: number): number =>
	Math.max(0, Math.min(most, Math.floor(over / DOT)));

/** Works that out for the shelf as it stands, and again as its room changes. */
function useShelf(shelf: RefObject<HTMLElement | null>, most: number, dyes: number) {
	const [fits, setFits] = useState({ lines: false, cards: Math.min(FEW, most), dyes: 0 });
	useLayoutEffect(() => {
		const el = shelf.current;
		const dock = el?.closest<HTMLElement>(".vp-dock");
		if (!el || !dock) return;
		const measure = () => {
			// Between the rails of a phone on its side there is what its dock may have.
			const free =
				Number.parseFloat(dock.style.getPropertyValue("--vp-free")) ||
				(dock.closest(".vp-sideways")?.clientWidth ?? 0) - RAILS;
			if (free <= 0) return;
			const style = getComputedStyle(el);
			const px = Number.parseFloat;
			// The same however it is drawn now, or it would be drawn the one way and the other for ever.
			const wide = (group: HTMLElement) => {
				const { paddingLeft, borderLeftWidth } = getComputedStyle(group);
				return group.offsetWidth - (px(paddingLeft) || 0) - (px(borderLeftWidth) || 0);
			};
			const groups = [...el.children] as HTMLElement[];
			const dots = dyes > 0 ? el.querySelector<HTMLElement>(".vp-dyes-in") : null;
			const round = (px(style.paddingLeft) || 0) * 2 + 2;
			const cards = el.querySelector<HTMLElement>(".vp-brush-cards");
			const all = groups.reduce((sum, one) => sum + wide(one), 0) - (dots?.offsetWidth ?? 0);
			const others = all - (cards?.offsetWidth ?? 0) + GROUPS_GAP * (groups.length - 1) + round;
			const own = cards?.closest<HTMLElement>(".vp-group-in");
			const beside = round + (own && cards ? wide(own) - cards.offsetWidth : 0);
			const last = groups.at(-1);
			const after = last && last !== own ? wide(last) + LINES_GAP : 0;
			const comes = el.querySelector<HTMLElement>(".vp-group-in--passing");
			const passing = comes ? wide(comes) + GROUPS_GAP : 0;
			// Of two lines the first has the tools and the colours, and what comes and goes where that fits too.
			const first =
				groups.slice(0, 2).reduce((sum, one) => sum + wide(one), 0) - (dots?.offsetWidth ?? 0);
			const under = first + passing > free - round ? passing : 0;
			const on = shelfFits(
				free,
				others,
				cards ? { most, beside: beside + under, after } : null,
				passing,
			);
			// What is over goes to the colours: of the one line, or of the first of two, which has the tools and them.
			const brushes = cards ? on.cards * (WIDE + BETWEEN) - BETWEEN : 0;
			const over = on.lines ? free - round - first - LINES_GAP : free - others - brushes;
			const now = { ...on, dyes: dyesFit(over, dyes) };
			setFits((was) =>
				was.lines === now.lines && was.cards === now.cards && was.dyes === now.dyes ? was : now,
			);
		};
		// Once whoever knows the room has said it: that is whoever this stands in.
		queueMicrotask(measure);
		return onRoomChanged(() => queueMicrotask(measure));
	});
	return fits;
}

/** The shelf along the foot: every block a group, the brushes as pictures. */
export function Shelf({
	blocks,
	finger,
	between = false,
}: {
	blocks: readonly Block[];
	finger: boolean;
	/** It stands between the touch sticks, and has as many of the last colours as there is room for. */
	between?: boolean;
}) {
	const shelf = useRef<HTMLDivElement>(null);
	const brushes = blocks.find((block) => block.kind === "brushes");
	const last = blocks.find((block) => block.kind === "colours")?.last.length ?? 0;
	const { lines, cards, dyes } = useShelf(
		shelf,
		brushes?.cards.length ?? 0,
		between ? Math.min(DYES, last) : 0,
	);
	return (
		<div
			ref={shelf}
			className={cx("vp-shelf", lines && "vp-shelf--lines")}
			role="toolbar"
			aria-label="Tools"
			data-surface="0"
		>
			{blocks.map((block, i) => (
				<span
					key={`${block.kind}-${i}`}
					className={cx(
						`vp-group-in vp-group-in--${block.kind}`,
						block.kind === "tools" && block.passing && "vp-group-in--passing",
					)}
				>
					{block.kind === "tools" &&
						block.tools.map((tool) => <ToolTile key={tool.id} tool={tool} />)}
					{block.kind === "sizes" &&
						block.sizes.map((size) => <SizeFlat key={size.label} finger={finger} {...size} />)}
					{block.kind === "sizes" && block.tool && (
						<ToolTile tool={block.tool} className="vp-steady" />
					)}
					{block.kind === "brushes" && (
						<>
							<ToolTile tool={{ ...block.tool, ...libraryFace(block.liked) }} />
							{block.cards.length > 0 && (
								<span className="vp-brush-cards">
									{block.cards.slice(0, cards).map((card) => (
										<Card key={card.id} card={card} className="vp-brush-card" />
									))}
								</span>
							)}
						</>
					)}
					{block.kind === "colours" && (
						<>
							<ToolTile tool={block.tool} className="vp-well" />
							<Dyes last={between ? block.last.slice(0, dyes) : block.last} />
						</>
					)}
					{block.kind === "layers" && (
						<>
							<ToolTile tool={block.tool} />
							{block.rows.length > 1 && (
								<span className="vp-layer-rows">
									{block.rows.map(({ id, name, on, take }) => (
										<button
											key={id}
											type="button"
											className={cx(on && "on")}
											aria-pressed={on}
											onClick={take}
										>
											{name}
										</button>
									))}
								</span>
							)}
						</>
					)}
				</span>
			))}
		</div>
	);
}

/** On the shelf the brush in hand is among the pictures: what opens the rest is a heart, once one is liked. */
const libraryFace = (liked: boolean): Partial<Tool> => ({
	label: "Brushes",
	face: liked ? <Heart /> : <Icon name="shapesBrush" size={22} />,
});
