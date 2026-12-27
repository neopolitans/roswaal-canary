/**
 * What is free of a view that panels stand over, and where a thing may stand
 * in it. The one place that knows: the 3D view's bars, chips and cards ask
 * (`barRoom.ts` in the place editor), and Show Keys hears when they moved.
 *
 * A panel takes the room it is drawn in, and not its whole column: one that is
 * folded, or shorter than the window, leaves what is under it. Boxes in, a
 * place out; all from the view's own top left corner, in pixels.
 */

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export type Side = "left" | "right";

/** Between any two things, and the window's edge. */
export const GAP = 10;
/** What goes a little out of its best place stays: so far down or up, and so far from its edge. */
const STAYS = 24;
const STAYS_OFF = 6;

/** The stretches of `from` to `to` that none of `taken` reaches into. */
function free(from: number, to: number, taken: readonly (readonly [number, number])[]) {
	const out: [number, number][] = [];
	let at = from;
	for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) {
		if (a > at) out.push([at, Math.min(a, to)]);
		at = Math.max(at, b);
		if (at >= to) return out;
	}
	if (at < to) out.push([at, to]);
	return out;
}

/** What is free across a view so `wide`, between `top` and `bottom`: each stretch, clear of all beside it. */
export function across(
	wide: number,
	covers: readonly Box[],
	top: number,
	bottom: number,
): [number, number][] {
	const beside = covers.filter((c) => c.y < bottom + GAP && c.y + c.h > top - GAP);
	return free(
		GAP,
		wide - GAP,
		beside.map((c) => [c.x - GAP, c.x + c.w + GAP]),
	);
}

/** Of those, the one for a bar that would be in the middle: that round the middle, where it is `least` wide, or the widest. */
export function middleOf(
	gaps: readonly [number, number][],
	wide: number,
	least: number,
): [number, number] | null {
	const round = gaps.find(([a, b]) => a < wide / 2 && b > wide / 2);
	if (round && round[1] - round[0] >= least) return round;
	return gaps.reduce<[number, number] | null>(
		(best, one) => (best && best[1] - best[0] >= one[1] - one[0] ? best : one),
		null,
	);
}

/** Something that stands at a side: how large, from where to where it may, and where it would best. */
export interface Standing {
	side: Side;
	w: number;
	h: number;
	from: number;
	to: number;
	wish: number;
}

export interface Stood {
	/** From the view's edge at its side. */
	off: number;
	y: number;
	/** Less than it asked for, where there is no room for all of it. */
	h: number;
}

/**
 * At the edge itself wherever there is room for all of it, above or below
 * what else is there; beside that only where there is none. It stays where it
 * `was` while that is free and but a little worse.
 */
export function stand(
	view: { w: number; h: number },
	covers: readonly Box[],
	{ side, w, h, from, to, wish }: Standing,
	was: Stood | null = null,
): Stood {
	const taken = covers.map((c) => ({
		a: side === "left" ? c.x : view.w - c.x - c.w,
		w: c.w,
		y: c.y,
		h: c.h,
	}));
	const gapsAt = (off: number) =>
		free(
			from,
			to,
			taken
				.filter((c) => c.a < off + w + GAP && c.a + c.w > off - GAP)
				.map((c) => [c.y - GAP, c.y + c.h + GAP]),
		);
	const offs = [GAP, ...taken.map((c) => c.a + c.w + GAP)]
		.filter((off) => off >= GAP && off + w + GAP <= view.w)
		.sort((a, b) => a - b);
	let most: Stood = { off: GAP, y: from, h: 0 };
	for (const off of offs) {
		let best: number | null = null;
		for (const [a, b] of gapsAt(off)) {
			if (b - a > most.h) most = { off, y: a, h: b - a };
			if (b - a < h) continue;
			const y = Math.min(b - h, Math.max(a, wish));
			if (best === null || Math.abs(y - wish) < Math.abs(best - wish)) best = y;
		}
		if (best === null) continue;
		if (was && was.off - off < STAYS_OFF && was.off >= off) {
			const holds = gapsAt(was.off).some(([a, b]) => was.y >= a && was.y + h <= b);
			const worse = Math.abs(was.y - wish) - Math.abs(best - wish);
			if (holds && worse < STAYS) return { off: was.off, y: was.y, h };
		}
		return { off, y: best, h };
	}
	return most;
}

// -- when it changes ----------------------------------------------------------------

const heard = new Set<() => void>();

/** A panel, or something that stands clear of one, has come, gone, moved or changed its size. */
export function roomChanged(): void {
	for (const one of [...heard]) one();
}

/** As something is taken away: once it is out of the page. */
export const roomLater = (): void => queueMicrotask(roomChanged);

export function onRoomChanged(run: () => void): () => void {
	heard.add(run);
	return () => {
		heard.delete(run);
	};
}

/** What drags a panel wider or narrower: that pushes what is beside it along, and would lie over it else. */
const PUSHES = ".splitter";
/** Pointers that are down: nothing moves under a hand. */
const down = new Set<number>();
let watching = false;

function watch(): void {
	if (watching || typeof window === "undefined") return;
	watching = true;
	const how = { capture: true, passive: true } as const;
	const up = (e: PointerEvent) => {
		if (!down.delete(e.pointerId) || down.size > 0) return;
		// Once what the press does has been done.
		setTimeout(roomChanged);
	};
	const press = (e: PointerEvent) => {
		if (e.target instanceof Element && e.target.closest(PUSHES)) return;
		down.add(e.pointerId);
	};
	window.addEventListener("pointerdown", press, how);
	window.addEventListener("pointerup", up, how);
	window.addEventListener("pointercancel", up, how);
	// A window left with a button down never hears it let go.
	addEventListener("blur", () => {
		if (down.size === 0) return;
		down.clear();
		setTimeout(roomChanged);
	});
}

/** Whether a hand is on something, and what stands has to stay. A change is told again once it is not. */
export function underHand(): boolean {
	watch();
	return down.size > 0;
}
