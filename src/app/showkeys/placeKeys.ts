/**
 * Where Show Keys goes: over the work, in the corner on the side chosen, in
 * the lowest place where nothing else is. It wraps to as many as three lines,
 * and says less where there is no room for all of it. Sizes in, a place out.
 */

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface RowSizes {
	/** Each hint's width, in order. */
	widths: readonly number[];
	/** The held caps before them; 0 for none. */
	lead: number;
	line: number;
	gapX: number;
	gapY: number;
	/** Inside the card, each way. */
	padX: number;
	padY: number;
}

export interface Placed {
	x: number;
	y: number;
	w: number;
	h: number;
	/** How many of the hints there is room for. */
	count: number;
}

const MARGIN = 10;
const MOST_LINES = 3;
/** A line more is worth going this much further from the corner. */
const LINE_COST = 60;

/** Its foot is in this part of the view from its top on: rather fewer hints there than all of them amid the work. */
const LOWEST = 0.62;

/** And this much is worth staying where it was. */
const STAYS = 200;

/** The lines hints take in `room`, and the widest of them; null where one does not fit at all. */
export function wrapped(
	sizes: RowSizes,
	count: number,
	room: number,
): { lines: number; w: number } | null {
	const items = [...(sizes.lead > 0 ? [sizes.lead] : []), ...sizes.widths.slice(0, count)];
	let lines = 1;
	let at = 0;
	let widest = 0;
	for (const w of items) {
		if (w > room) return null;
		const next = at === 0 ? w : at + sizes.gapX + w;
		if (next > room) {
			lines++;
			at = w;
		} else at = next;
		widest = Math.max(widest, at);
	}
	return { lines, w: widest };
}

/** The stretches of `area` between y0 and y1 that no cover reaches into. */
function gaps(area: Box, covers: readonly Box[], y0: number, y1: number): [number, number][] {
	const over = covers
		.filter((c) => c.y < y1 + MARGIN && c.y + c.h > y0 - MARGIN)
		.map((c): [number, number] => [c.x - MARGIN, c.x + c.w + MARGIN])
		.sort((a, b) => a[0] - b[0]);
	const out: [number, number][] = [];
	let from = area.x + MARGIN;
	const end = area.x + area.w - MARGIN;
	for (const [a, b] of over) {
		if (a > from) out.push([from, Math.min(a, end)]);
		from = Math.max(from, b);
	}
	if (from < end) out.push([from, end]);
	return out;
}

export function placeKeys(
	area: Box,
	covers: readonly Box[],
	side: "left" | "right",
	sizes: RowSizes,
	/** Where it was: kept while there is room, so what it says changes and not where it is. */
	was: Placed | null = null,
): Placed | null {
	const floor = area.y + area.h - MARGIN;
	// On the page's own floor, or just over something that stands on it.
	const bottoms = [...new Set([floor, ...covers.map((c) => c.y - MARGIN)])].filter(
		(b) => b <= floor && b > area.y + area.h * LOWEST,
	);
	const least = sizes.widths.length > 0 ? 1 : 0;
	for (let count = sizes.widths.length; count >= least; count--) {
		let best: (Placed & { cost: number }) | null = null;
		for (const bottom of bottoms) {
			for (let lines = 1; lines <= MOST_LINES; lines++) {
				const h = sizes.padY * 2 + lines * sizes.line + (lines - 1) * sizes.gapY;
				for (const [a, b] of gaps(area, covers, bottom - h, bottom)) {
					const row = wrapped(sizes, count, b - a - sizes.padX * 2);
					if (!row || row.lines > lines) continue;
					const w = Math.ceil(row.w) + sizes.padX * 2;
					const x = side === "left" ? a : b - w;
					const across = side === "left" ? x - area.x : area.x + area.w - (x + w);
					const edge = side === "left" ? x : x + w;
					const kept =
						was &&
						Math.abs(was.y + was.h - bottom) < 1 &&
						Math.abs((side === "left" ? was.x : was.x + was.w) - edge) < 1;
					const cost = across + (floor - bottom) + (lines - 1) * LINE_COST - (kept ? STAYS : 0);
					if (!best || cost < best.cost) best = { x, y: bottom - h, w, h, count, cost };
				}
			}
		}
		if (best) {
			const { cost: _, ...placed } = best;
			return placed;
		}
	}
	return null;
}
