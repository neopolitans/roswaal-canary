/**
 * Motion: how a tool, a panel or a menu comes, goes and changes place.
 *
 * A burst and then still: most of it is over in the first tenth of a second,
 * and all of it in a quarter. It says where a thing came from and where it
 * went, and nothing moves for its own sake (the author, 27 Dec 2026).
 *
 * - **Nothing lies over another because of a motion.** Neighbours push, what
 *   is new opens where there is room, and what cannot come cleanly is there at
 *   once. It is worked out before anything moves (`motionPlan.ts`), against
 *   everything named in `SURFACES`: nobody who asks for a motion has to know
 *   what it might meet. What lies over things by nature says `over`.
 * - **What comes can be used from its first frame**: it is in its place, and
 *   drawn a little off it, or not all of it, for a moment.
 * - **A tool clicks into its place**: a little past it and back, once, in the
 *   same time (`CLICK`). A panel, a menu and what goes do not, and nor does
 *   what has no room to.
 * - **It turns round where it is.** Asked for the other way halfway, it goes
 *   on from what is seen.
 * - **What goes takes no press**, from the first frame of its going, and nor
 *   does anything in it.
 * - **No press is lost.** What is pressed while it moves holds still until it
 *   is let go of, with all that moves with it. A press anywhere else puts
 *   everything in its place at once, and nothing starts to move while a pen or
 *   a finger is down.
 *
 * `before` is for a change of place, `come` and `go` for one thing by itself.
 * React's ways to them are in `motionHooks.tsx`.
 *
 * Reduced UX Animations and Animation speed (Settings › Appearance › Motion) are heard
 * here, for these and for what the stylesheets move.
 */

import {
	type Box,
	between,
	CLICK,
	clicked,
	clickedBox,
	cross,
	curveOf,
	type Edge,
	outside,
	roomToClick,
	settled,
	shifted,
	shutAt,
	stack,
	swept,
	type Track,
} from "./motionPlan.js";

/** Milliseconds: a menu, a tool, what crosses half a screen, and anything on its way out. */
export const MOTION = { quick: 120, usual: 180, far: 240, leave: 100 } as const;
/** Arriving: at its quickest as it starts, and it settles without going past. */
export const COME = "cubic-bezier(0.16, 1, 0.3, 1)";
/** Leaving: slow for a moment, and away. */
export const GO = "cubic-bezier(0.4, 0, 1, 1)";

/**
 * Everything solid that stands over the canvas, for a motion to keep clear of.
 * A new one is added here, or says so itself with `data-surface`. One larger
 * than it looks says by how much at its sides: `data-surface="10"`.
 */
export const SURFACES = [
	".dock:not(.drawer) > .card",
	".float-layer > .card",
	".floating-tools > .tool-group",
	".vp-dock--next > .vp-bar",
	".vp-dock--next > .vp-row > *",
	".vp-dock--next > .vp-said > *",
	".vp-view--ball > .vp-gizmo",
	".vp-flat > .vp-chip",
	".vp-isolate-row > *",
	".mode-panel",
	".show-keys",
	"[data-surface]",
].join(", ");

export type { Edge };
/** Where a thing comes from: a side, or for one that lies over the rest a point it grows from. */
export type From = Edge | { x: number; y: number };

export interface Way {
	from: From;
	/** It lies over the rest by nature, as a menu does: solid from its first frame, it grows. */
	over?: boolean;
	ms?: number;
}

// -- less of it, and how fast ---------------------------------------------------------

const ASKS_LESS = "(prefers-reduced-motion: reduce)";
const systemReduces = (): boolean =>
	typeof matchMedia === "function" && matchMedia(ASKS_LESS).matches;

let chosen: boolean | null = null;
let watching = false;

/** How many times as fast as it is written: 0.1 to 2. */
let speed = 1;

/** Overshoot's steps, in per cent, and what it is until it is chosen (the author, 27 Dec 2026). */
export const OVERSHOOTS: readonly number[] = Array.from({ length: 16 }, (_, i) => i + 1);
export const OVERSHOOT = 8;
/** How far past its place a tool goes before it clicks in: the ring by this share of its size. */
let past = OVERSHOOT / 100;
/**
 * And the rest for each per cent of it: a bar from the side and one that goes
 * along by so many pixels at the most, and what grows by this share of its size.
 */
const PAST = { bar: 0.83, chip: 0.67, grown: 0.005, tile: 0.01 } as const;
const further = (each: number): number => each * past * 100;

/** Whether things are in their place at once now. */
export const motionReduced = (): boolean => chosen ?? systemReduces();
/** Hears the device's own setting change, for what shows which one is on. */
export const hearsDevice = (heard: () => void): (() => void) => {
	if (typeof matchMedia !== "function") return () => undefined;
	const asks = matchMedia(ASKS_LESS);
	asks.addEventListener("change", heard);
	return () => asks.removeEventListener("change", heard);
};
/**
 * A choice of less motion, as it is kept: null, which follows the device, where
 * the device says the same. Full pressed where it is full already was kept as a
 * choice against the device, and Reduce Motion turned on later went unheard.
 */
export const motionChoice = (less: boolean): boolean | null =>
	less === systemReduces() ? null : less;
/** How long `ms` takes at the speed that is set, for what waits for a motion by the clock. */
export const motionTime = (ms: number): number => (motionReduced() ? 0 : ms / speed);

/** Animation speed's steps, in per cent. */
export const SPEEDS: readonly number[] = Array.from({ length: 20 }, (_, i) => (i + 1) * 10);

/**
 * Reduced UX Animations as chosen, or null to follow the system; Animation
 * speed and Overshoot in per cent.
 */
export function applyMotion(pref: boolean | null, percent = 100, overshoot = OVERSHOOT): void {
	chosen = pref;
	speed = percent / 100;
	past = overshoot / 100;
	const write = () => {
		document.documentElement.dataset.motion = motionReduced() ? "reduced" : "full";
		document.documentElement.dataset.motionSpeed = `${Math.round(speed * 100)}`;
		document.documentElement.dataset.overshoot = `${Math.round(past * 100)}`;
	};
	write();
	if (watching || typeof matchMedia !== "function") return;
	watching = true;
	matchMedia(ASKS_LESS).addEventListener("change", write);
	watchPresses();
	watchStyles();
}

/** Turned for as long as they are there, or once a second by the clock: at their own speed. */
const BY_THEMSELVES = [
	"status-spin",
	"walk-here",
	"walk-here-window",
	"vp-countdown-in",
	"theme-slot-in",
];
/** What a transition changes that is seen to move, or to come and go. A colour under the pointer is not. */
const MOVES =
	/^(?:transform|translate|scale|rotate|opacity|visibility|left|right|top|bottom|width|height|max-height|clip-path)$/;

/** What the stylesheets move, at the speed that is set, as each of them starts. */
function watchStyles(): void {
	const at = (e: AnimationEvent | TransitionEvent) => {
		if (speed === 1 || !(e.target instanceof Element)) return;
		if ("animationName" in e && BY_THEMSELVES.includes(e.animationName)) return;
		if ("propertyName" in e && !MOVES.test(e.propertyName)) return;
		for (const one of e.target.getAnimations({ subtree: e.pseudoElement !== "" })) {
			const of = one as Partial<CSSAnimation & CSSTransition>;
			const mine =
				"animationName" in e
					? of.animationName === e.animationName
					: of.transitionProperty === e.propertyName;
			if (mine) one.playbackRate = speed;
		}
	};
	document.addEventListener("animationstart", at, true);
	document.addEventListener("transitionrun", at, true);
}

// -- what is under way ------------------------------------------------------------

interface Run {
	el: HTMLElement;
	motion: Animation;
	/** Where it goes, by which it is known where it is; none for one that only grows. */
	track?: Track;
	/** Those that move together: held together, and home together. */
	with: Set<Run>;
	/** It keeps still, and is uncovered. */
	keep?: boolean;
	/** On its way out, by the name it left by. */
	gone?: { name?: string };
	/** Puts back what was changed of it for as long as it moves. */
	undo?: () => void;
}
const runs = new Map<HTMLElement, Run>();
/** Pointers that are down. */
const pressed = new Set<number>();
/** Pressed as it moved, and still until that is let go of. */
const held = new Set<Run>();

function end(run: Run): void {
	if (runs.get(run.el) === run) runs.delete(run.el);
	held.delete(run);
	run.with.delete(run);
	run.motion.onfinish = null;
	// One that left is held at its end: whoever has it still may put it back.
	run.motion.cancel();
	run.undo?.();
	if (!run.gone) return;
	// And the likenesses it stood in, once nothing stands in them.
	let like = run.el.parentElement;
	run.el.remove();
	while (like && !like.firstElementChild) {
		const next: HTMLElement | null = like.classList.contains("motion-gone")
			? null
			: like.parentElement;
		like.remove();
		like = next;
	}
}

/** Everything in its place now. */
export function settleMotion(): void {
	for (const run of [...runs.values()]) end(run);
}

/** Whether anything moves. */
export const inMotion = (): boolean => runs.size > 0;

/** A pointer goes down on `on`: exported for its test. */
export function pressDown(id: number, on: Node | null): void {
	pressed.add(id);
	const seen = new Set<Run>();
	for (const run of [...runs.values()]) {
		if (seen.has(run)) continue;
		const all = [...run.with];
		for (const one of all) seen.add(one);
		if (on && all.some((one) => !one.gone && one.el.contains(on)))
			for (const one of all) {
				one.motion.pause();
				held.add(one);
			}
		else for (const one of all) end(one);
	}
}

/** And up again. What was held goes on once the click of that press has been heard. */
export function pressUp(id: number): void {
	if (!pressed.delete(id) || pressed.size > 0) return;
	setTimeout(() => {
		for (const run of held) run.motion.play();
		held.clear();
		for (const wait of [...waits]) wait();
		waits.clear();
	});
}

const waits = new Set<() => void>();
/** Runs `then` now, or as soon as nothing is held down: a drag of a slider is over. */
export function whenLetGo(then: () => void): () => void {
	if (pressed.size === 0) {
		then();
		return () => undefined;
	}
	waits.add(then);
	return () => waits.delete(then);
}

function watchPresses(): void {
	const how = { capture: true, passive: true } as const;
	const on = (
		type: "pointerdown" | "pointerup" | "pointercancel",
		heard: (e: PointerEvent) => void,
	) => window.addEventListener(type, heard, how);
	on("pointerdown", (e) => pressDown(e.pointerId, e.target instanceof Node ? e.target : null));
	on("pointerup", (e) => pressUp(e.pointerId));
	on("pointercancel", (e) => pressUp(e.pointerId));
	// A window left with a button down never hears it let go.
	addEventListener("blur", () => {
		for (const id of [...pressed]) pressUp(id);
	});
}

/** Nothing is to travel now: less motion is asked for, or something is under a hand. */
const still = (): boolean => motionReduced() || pressed.size > 0;

// -- one thing on the page --------------------------------------------------------------

/** Its box as it is seen, less what it is larger than it looks. */
function boxOf(el: HTMLElement): Box {
	const { left, top, right, bottom } = el.getBoundingClientRect();
	const by = Number(el.dataset.surface) || 0;
	return { left: left + by, top, right: right - by, bottom };
}
const drawn = ({ left, right, top, bottom }: Box): boolean => right > left && bottom > top;

const ownOf = (el: HTMLElement): string => {
	const { transform } = getComputedStyle(el);
	return transform === "none" ? "" : transform;
};

/** Where a run has got to: by its curve, or for one that clicks in by the time. */
function trackAt({ motion, track }: Run & { track: Track }): Box {
	const share = motion.effect?.getComputedTiming().progress ?? 1;
	return track.peak ? clickedBox(track, share) : between(track.from, track.to, share);
}

/** Where it is seen now: on its way, or where it stands. */
function seenBox(el: HTMLElement): Box {
	const run = runs.get(el);
	return run?.track ? trackAt({ ...run, track: run.track }) : boxOf(el);
}

/** Where it stands once nothing moves it: its place in the page as it is laid out now. */
export function placeOf(el: HTMLElement): Box {
	const at = boxOf(el);
	const run = runs.get(el);
	if (!run?.track || run.gone) return at;
	const { to } = run.track;
	const seen = seenBox(el);
	const [x, y] = run.keep ? [0, 0] : [seen.left - to.left, seen.top - to.top];
	return {
		left: at.left - x,
		top: at.top - y,
		right: at.right - x,
		bottom: run.undo ? to.bottom : at.bottom - y,
	};
}

/** Its motion over, so that it is where it belongs. */
function stop(el: HTMLElement): void {
	const run = runs.get(el);
	if (run) end(run);
}

/** Room round what is shown of a thing, for its shadow. */
const SHADE = 24;

/** When each of three frames is, and how the next is come to; two have nothing to say. */
const clicks = (frames: number): Keyframe[] =>
	frames < 3
		? [{}, {}]
		: [{ easing: curveOf(CLICK.past) }, { offset: CLICK.at, easing: curveOf(CLICK.back) }, {}];

/** Grows to its own size in its own place, and to `by` more of it before it clicks in. */
function grown(own: string, from: number, by: number): Keyframe[] {
	const sizes = [from, 1 + by, 1];
	return sizes.map((size, i) => ({
		...clicks(3)[i],
		transform: size === 1 ? own || "none" : `${own} scale(${size})`.trim(),
	}));
}

/** The window, which nothing goes out of for the sake of a click. */
const viewBox = (): Box => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });

/** `to` and as much farther on the way from `from`: a share of that way, and no more than `most`. */
function beyond(from: Box, to: Box, most: number): Box {
	const [x, y] = [to.left - from.left, to.top - from.top];
	const far = Math.hypot(x, y);
	const by = far < STILL ? 0 : Math.min(further(most), far * past);
	return by === 0 ? to : shifted(to, (x / far) * by, (y / far) * by);
}

/**
 * A track as frames: `natural` is the box the element has by itself. It goes
 * with its upper left corner, unless it is to keep `still` and be uncovered.
 * What of it is outside the track's box is cut away, edge by edge. One that is
 * nowhere cut is moved by the graphics card alone, whatever else the page is
 * doing; `along` keeps it at the page's own pace, with neighbours that are cut.
 */
export function framesOf(
	{ from, to, peak }: Pick<Track, "from" | "to" | "peak">,
	natural: Box,
	{
		own = "",
		keep = false,
		round = 0,
		along = false,
	}: { own?: string; keep?: boolean; round?: number; along?: boolean } = {},
): Keyframe[] {
	const ends = (peak ? [from, peak, to] : [from, to]).map((at) => {
		// One that keeps still is only moved for the little it goes past its place.
		const stays = keep && at !== peak;
		const [x, y] = stays ? [0, 0] : [at.left - natural.left, at.top - natural.top];
		return {
			x,
			y,
			cut: [
				at.top - natural.top - y,
				natural.right + x - at.right,
				natural.bottom + y - at.bottom,
				at.left - natural.left - x,
			],
		};
	});
	// An edge that is nowhere cut has its shadow the whole way.
	const cuts = [0, 1, 2, 3].map((i) => ends.some(({ cut }) => cut[i] > 0.75));
	const px = (n: number) => `${Math.round(n * 100) / 100}px`;
	const clip = along || cuts.some(Boolean);
	const beats = clicks(ends.length);
	return ends.map(({ x, y, cut }, i) => ({
		...beats[i],
		transform: x || y || own ? `translate(${px(x)}, ${px(y)}) ${own}`.trim() : "none",
		...(clip
			? {
					clipPath: `inset(${cut.map((by, i) => (cuts[i] ? px(by) : px(-SHADE))).join(" ")}${round ? ` round ${px(round)}` : ""})`,
				}
			: {}),
	}));
}

interface Play {
	ms: number;
	easing: string;
	group: Set<Run>;
}

function start(
	el: HTMLElement,
	frames: Keyframe[],
	{ ms, easing, group }: Play,
	more: Pick<Run, "track" | "keep" | "gone" | "undo"> = {},
): void {
	const motion = el.animate(frames, {
		duration: ms,
		easing,
		fill: more.gone ? "forwards" : "none",
	});
	// All that move together are at the same share of their way in every frame.
	const { currentTime } = document.timeline;
	if (currentTime !== null) motion.startTime = currentTime;
	if (speed !== 1) motion.playbackRate = speed;
	const run: Run = { el, motion, with: group, ...more };
	group.add(run);
	runs.set(el, run);
	motion.onfinish = () => end(run);
}

const roundOf = (el: HTMLElement): number =>
	Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;

// -- what stands about it ----------------------------------------------------------------

/**
 * Where every surface stands that is not one of `mine`, nor in or about one.
 * What is on its way elsewhere is where it is going, once it is out of the
 * way: what leaves gives way at once to `tracks`, and so is no hindrance.
 */
function standing(mine: readonly HTMLElement[], tracks: readonly Track[]): Box[] {
	for (const run of [...runs.values()]) {
		if (!run.gone || !run.track || mine.includes(run.el)) continue;
		const at = swept(run.track);
		if (tracks.some((track) => cross(at, swept(track)))) end(run);
	}
	const out: Box[] = [];
	for (const el of document.querySelectorAll<HTMLElement>(SURFACES)) {
		if (mine.some((one) => one === el || one.contains(el) || el.contains(one))) continue;
		if (el.closest(".motion-gone")) continue;
		const run = runs.get(el);
		const at = run?.track ? swept({ from: seenBox(el), to: run.track.to }) : boxOf(el);
		if (drawn(at) && getComputedStyle(el).visibility !== "hidden") out.push(at);
	}
	return out;
}

/** Those that find their own place beside the rest, as the keys shown do. */
const placers = new Set<() => void>();
/**
 * Has `place` run in each change of place, before anything is measured: what
 * finds itself room among the others is then out of their way as they come.
 */
export function onPlaces(place: () => void): () => void {
	placers.add(place);
	return () => placers.delete(place);
}

/** What of its own size a thing over the rest grows from, and a thing in its own place. */
const SMALL = 0.5;
const NEARLY = 0.92;

/** Grows out of a point, solid: for what lies over the rest. */
export function outOf(box: Box, from: From): string {
	if (typeof from === "string") {
		const [x, y] = { left: [-8, 0], right: [8, 0], top: [0, -8], bottom: [0, 8] }[from];
		return `translate(${x}px, ${y}px) scale(0.96)`;
	}
	const x = (from.x - (box.left + box.right) / 2) * (1 - SMALL);
	const y = (from.y - (box.top + box.bottom) / 2) * (1 - SMALL);
	return `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${SMALL})`;
}

/** Which ways there are for a thing by itself, the best first: out of its edge, or opened from it. */
const waysFrom = (box: Box, edge: Edge): { far: Box; keep: boolean }[] => [
	{ far: outside(box, edge), keep: false },
	{ far: shutAt(box, edge), keep: true },
];

/** Of what is on its way out, the one that left by `name`: where it is seen, and it goes. */
function takeBack(name: string | undefined): Box | null {
	const run = name ? [...runs.values()].find((one) => one.gone?.name === name) : undefined;
	if (!run) return null;
	const at = seenBox(run.el);
	end(run);
	return at;
}

/** Brings in what is in the page already. By the name it left by, it turns round where it is. */
export function come(el: HTMLElement, { from, over, ms = MOTION.usual }: Way, name?: string): void {
	const seen = takeBack(name) ?? (runs.get(el)?.track ? seenBox(el) : null);
	stop(el);
	if (!over) for (const place of placers) place();
	if (still()) return;
	const box = boxOf(el);
	const play: Play = { ms, easing: COME, group: new Set() };
	if (over || typeof from !== "string") {
		const own = ownOf(el);
		start(
			el,
			[{ transform: `${outOf(box, from)} ${own}`.trim() }, { transform: own || "none" }],
			play,
		);
		return;
	}
	for (const { far, keep } of waysFrom(box, from)) {
		const track: Track = { from: far, to: box, is: "new" };
		if (settled([track], standing([el], [track])).size === 0) continue;
		// Turned round, from where it was; if that is not on this way, from the start of it.
		const way: Track = seen && keep === inside(seen, box) ? { ...track, from: seen } : track;
		// A little farther the way it comes, and in: off the edge or the panel it came from.
		const by = further(PAST.bar);
		const [x, y] = { left: [by, 0], right: [-by, 0], top: [0, by], bottom: [0, -by] }[from];
		const [on] = roomToClick(
			[{ ...way, peak: shifted(box, x, y) }],
			standing([el], [way]),
			viewBox(),
		);
		const clicksIn = on.peak !== undefined;
		start(
			el,
			framesOf(on, box, { own: ownOf(el), keep, round: roundOf(el) }),
			clicksIn ? { ...play, easing: "linear" } : play,
			{ track: on, keep },
		);
		return;
	}
}

const inside = (a: Box, b: Box): boolean =>
	a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;

/** What is needed of a thing before it is taken out of the page, for it to be seen going. */
export interface Leaving {
	el: HTMLElement;
	/** Where it is seen. */
	box: Box;
	/** All it stands in, the nearest first. */
	within: readonly HTMLElement[];
}
export function leaving(el: HTMLElement): Leaving {
	const within: HTMLElement[] = [];
	for (let at = el.parentElement; at; at = at.parentElement) within.push(at);
	return { el, box: seenBox(el), within };
}

/**
 * Puts what has been taken out of the page back into it for a moment, out of
 * every layout and pressed by nothing. The thing itself: nothing is copied, so
 * a long list costs no more than a button. Answers whether it is there.
 *
 * It stands in empty likenesses of what it stood in, for the styles it has
 * from them, and beside the real ones, so that they count no more children.
 */
function putBack({ el, box, within }: Leaving, size: { width: number; height: number }): boolean {
	if (el.isConnected || !drawn(box)) return false;
	const near = within.findIndex((one) => one.isConnected);
	const home = within[near]?.parentElement;
	if (!home) return false;
	let all: HTMLElement = el;
	for (const one of within.slice(0, near + 1)) {
		const like = one.cloneNode(false) as HTMLElement;
		like.removeAttribute("id");
		like.style.cssText = "display: contents !important";
		like.append(all);
		all = like;
	}
	// From this first frame on it takes no press, nor does anything in it.
	all.inert = true;
	all.classList.add("motion-gone");
	all.setAttribute("aria-hidden", "true");
	Object.assign(el.style, {
		position: "fixed",
		inset: "0 auto auto 0",
		width: `${size.width}px`,
		height: `${size.height}px`,
		margin: "0",
		boxSizing: "border-box",
		transform: "none",
	});
	home.append(all);
	return true;
}

const sizeOf = ({ left, top, right, bottom }: Box) => ({
	width: right - left,
	height: bottom - top,
});

/** `at`: where it stands now that it is put back; fixed to the page, or to what about it is moved. */
function standAt({ el, box }: Leaving, at: Box): void {
	const by = Number(el.dataset.surface) || 0;
	el.style.width = `${box.right - box.left + by * 2}px`;
	el.style.left = `${box.left - at.left}px`;
	el.style.top = `${box.top - at.top}px`;
}

/** Sends off what was `leaving`, once it is out of the page: `from` is where it goes to. */
export function go(what: Leaving, { from, over, ms = MOTION.leave }: Way, name?: string): void {
	const { el, box } = what;
	stop(el);
	if (still()) return;
	const play: Play = { ms, easing: GO, group: new Set() };
	const send = (frames: () => Keyframe[], track?: Track) => {
		if (!putBack(what, sizeOf(box))) return;
		standAt(what, boxOf(el));
		start(el, frames(), play, { track, gone: { name } });
	};
	if (over || typeof from !== "string")
		return send(() => [{ transform: "none" }, { transform: outOf(box, from) }]);
	for (const { far, keep } of waysFrom(box, from)) {
		const track: Track = { from: box, to: far, is: "gone" };
		if (settled([track], standing([el], [])).size === 0) continue;
		return send(() => framesOf(track, box, { keep, round: roundOf(el) }), track);
	}
}

// -- several, that change place ------------------------------------------------------

/** What a thing is known by, before and after: drawn anew, it may still be the same. */
export const knownAs = (el: HTMLElement): string =>
	el.dataset.card ?? el.dataset.name ?? el.getAttribute("aria-label") ?? el.textContent ?? "";

export interface Moving {
	/** What each is known by. */
	by?: (el: HTMLElement) => string;
	/**
	 * Which of them stand under one another in what they are in, and push: one
	 * that comes opens between the others, and one that goes shuts.
	 */
	stacked?: string;
	/** Where a whole column of them comes from, and goes to. */
	edge?: (el: HTMLElement) => Edge;
	/** What of a stacked one is hidden as it is folded, and shown until it is. */
	keeps?: string;
	/** They are what stands on `root`, one solid surface, and none of them is one itself: tiles of a bar. */
	onOne?: boolean;
}

/** Less than this is no change of place, in pixels; and more than this is far. */
const STILL = 1.5;
const FAR = 320;

interface Was extends Leaving {
	/** The column it stands in. */
	column: Element | null;
	/** What of it is shown that folding hides, and how. */
	shown: { el: HTMLElement; display: string }[];
	stacked: boolean;
	edge: Edge;
}

/**
 * Call before a change, make it, and call what this answers with. What is
 * there both times goes from where it was seen to where it is; what is new
 * comes in, and what is there no more goes, if it can be done with nothing
 * lying over another. `of`: which of what is in `root`; without it, `root`
 * itself.
 */
export function before(
	root: HTMLElement | null,
	of?: string,
	{ by = knownAs, stacked, edge = () => "bottom", keeps, onOne }: Moving = {},
): () => void {
	// With less motion asked for, nothing is even read.
	if (!root || motionReduced()) return settleMotion;
	const all = (): HTMLElement[] =>
		(of ? [...root.querySelectorAll<HTMLElement>(of)] : [root]).filter(
			(el) => !el.closest(".motion-gone"),
		);
	const ground = onOne ? boxOf(root) : null;
	const were = new Map<string, Was>();
	for (const el of all()) {
		const what = leaving(el);
		if (!drawn(what.box)) continue;
		const isStacked = stacked !== undefined && el.matches(stacked);
		were.set(by(el), {
			...what,
			column: el.parentElement,
			stacked: isStacked,
			edge: isStacked ? edge(el) : "bottom",
			shown:
				isStacked && keeps
					? [...el.querySelectorAll<HTMLElement>(keeps)].flatMap((one) => {
							const { display } = getComputedStyle(one);
							return display === "none" ? [] : [{ el: one, display }];
						})
					: [],
		});
	}
	return () => {
		const now = all();
		for (const el of now) stop(el);
		for (const { el } of were.values()) stop(el);
		for (const place of placers) place();
		if (still()) return;
		const here = new Map(now.map((el) => [by(el), el] as const));
		if (ground) return tilesMove(root, ground, were, here);
		surfacesMove(were, here, stacked, edge);
	};
}

/** What stands on one surface: what was there goes to its new place on it, and what is new comes to be seen. */
function tilesMove(
	root: HTMLElement,
	ground: Box,
	were: ReadonlyMap<string, Was>,
	here: ReadonlyMap<string, HTMLElement>,
): void {
	const play: Play = { ms: MOTION.usual, easing: "linear", group: new Set() };
	const at = boxOf(root);
	const places = [...here].flatMap(([key, el]) => {
		const box = boxOf(el);
		if (!drawn(box)) return [];
		const was = were.get(key);
		const x = was ? was.box.left - ground.left - (box.left - at.left) : 0;
		const y = was ? was.box.top - ground.top - (box.top - at.top) : 0;
		return [{ el, was, box, ink: inkOf(el, box), own: ownOf(el), x, y, far: Math.hypot(x, y) }];
	});
	// What is to be seen of each keeps to its own place on the bar, and all of them click as far.
	const tracks = places.map(({ was, box, ink, x, y, far }): Track => {
		if (!was)
			return { from: ink, to: ink, peak: swollenIn(ink, box, further(PAST.tile)), is: "new" };
		if (far < STILL) return { from: ink, to: ink, is: "moved" };
		const by = Math.min(further(PAST.chip) / far, past);
		return { from: shifted(ink, x, y), to: ink, peak: shifted(ink, -x * by, -y * by), is: "moved" };
	});
	const clicking = roomToClick(tracks, [], at);
	for (const [i, { el, was, box, own, ink, x, y, far }] of places.entries()) {
		const { peak } = clicking[i];
		if (!was) {
			// Its share of the room, by how much larger what is seen of it became.
			const by = peak ? (ink.left - peak.left) / Math.max(1, middleOf(box) - ink.left) : 0;
			start(el, seenGrowing(own, TILE, by), play);
			continue;
		}
		if (far < STILL) continue;
		// They stand on one surface and go the same way together: a few pixels farther, and in.
		const [ax, ay] = peak ? [peak.left - ink.left, peak.top - ink.top] : [0, 0];
		const to = (dx: number, dy: number) =>
			dx || dy ? `translate(${dx}px, ${dy}px) ${own}`.trim() : own || "none";
		start(
			el,
			[to(x, y), to(ax, ay), to(0, 0)].map((transform, k) => ({ ...clicks(3)[k], transform })),
			play,
		);
	}
}

const middleOf = ({ left, right }: Box): number => (left + right) / 2;

/** What of a tile is seen: all of it while it is the one chosen, or else its glyph and its name. */
function inkOf(el: HTMLElement, box: Box): Box {
	const { backgroundColor } = getComputedStyle(el);
	if (!/^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(backgroundColor ?? "")) return box;
	const parts = [...el.children].map((one) => one.getBoundingClientRect());
	const seen = parts.filter(({ width }) => width > 0);
	if (seen.length === 0) return box;
	return {
		left: Math.min(...seen.map(({ left }) => left)),
		top: Math.min(...seen.map(({ top }) => top)),
		right: Math.max(...seen.map(({ right }) => right)),
		bottom: Math.max(...seen.map(({ bottom }) => bottom)),
	};
}

/** `ink` as `box`, which it is in, is made larger about its own middle. */
const swollenIn = (ink: Box, box: Box, by: number): Box => {
	const [x, y] = [middleOf(box), (box.top + box.bottom) / 2];
	return {
		left: ink.left + (ink.left - x) * by,
		top: ink.top + (ink.top - y) * by,
		right: ink.right + (ink.right - x) * by,
		bottom: ink.bottom + (ink.bottom - y) * by,
	};
};

/** What a tile grows from. */
const TILE = 0.86;

/** Seen as it grows, and clicks in. */
const seenGrowing = (own: string, from: number, by: number): Keyframe[] => {
	const sizes = grown(own, from, by);
	return [
		{ ...sizes[0], opacity: 0 },
		{ opacity: 1, offset: 0.3 },
		{ ...sizes[1], opacity: 1 },
		{ ...sizes[2], opacity: 1 },
	];
};

/** One that has just come among others that stay: a button there is now something to press for. */
export function pop(el: HTMLElement): void {
	stop(el);
	if (still()) return;
	const box = boxOf(el);
	const track: Track = { from: box, to: box, peak: swollen(box, further(PAST.tile)), is: "new" };
	const [{ peak }] = roomToClick([track], standing([el], [track]), viewBox());
	start(
		el,
		seenGrowing(ownOf(el), TILE, peak ? (peak.right - peak.left) / (box.right - box.left) - 1 : 0),
		{ ms: MOTION.usual, easing: "linear", group: new Set() },
	);
}

/** `box` larger by `by` of its size, about its middle. */
const swollen = ({ left, top, right, bottom }: Box, by: number): Box => {
	const [x, y] = [((right - left) * by) / 2, ((bottom - top) * by) / 2];
	return { left: left - x, top: top - y, right: right + x, bottom: bottom + y };
};

interface Going extends Track {
	el: HTMLElement;
	was?: Was;
	/** One by itself, that grows where it stands. */
	grows?: boolean;
	/** It keeps still, and is uncovered. */
	keep?: boolean;
	/** It stands in a column, whose others it pushes. */
	column?: boolean;
	key: string;
}

function surfacesMove(
	were: ReadonlyMap<string, Was>,
	here: ReadonlyMap<string, HTMLElement>,
	stacked: string | undefined,
	edge: (el: HTMLElement) => Edge,
): void {
	const now = new Map([...here].map(([key, el]) => [key, { el, box: boxOf(el) }] as const));
	for (const [key, { box }] of now) if (!drawn(box)) now.delete(key);
	const tracks: Going[] = [];
	const columns = new Map<Element, string[]>();
	const into = (column: Element | null, key: string, after?: string) => {
		if (!column) return;
		const keys = columns.get(column) ?? [];
		columns.set(column, keys);
		if (keys.includes(key)) return;
		keys.splice(after === undefined ? 0 : keys.indexOf(after) + 1, 0, key);
	};
	for (const [key, { el, box }] of now) {
		const was = were.get(key);
		if (stacked !== undefined && el.matches(stacked) && (!was || was.column === el.parentElement)) {
			const keys = columns.get(el.parentElement!) ?? [];
			into(el.parentElement, key, keys.at(-1));
		} else if (was) {
			// Only as large as it is now: a thing that is smaller is so at once.
			const { width, height } = sizeOf(box);
			const { left, top, right, bottom } = was.box;
			tracks.push({
				key,
				el,
				was,
				is: "moved",
				from: {
					left,
					top,
					right: Math.min(right, left + width),
					bottom: Math.min(bottom, top + height),
				},
				to: box,
			});
		} else tracks.push({ key, el, is: "new", from: box, to: box, grows: true });
	}
	// What has gone stands where it stood among the others: after the one it was after.
	const last = new Map<Element, string>();
	for (const [key, was] of were) {
		if (!was.stacked || !was.column) continue;
		if (!now.has(key)) into(was.column, key, last.get(was.column));
		last.set(was.column, key);
	}
	for (const [, keys] of columns) {
		const first = now.get(keys[0])?.el;
		const column = keys.map((key) => ({ key, was: were.get(key)?.box, now: now.get(key)?.box }));
		const side = were.get(keys[0])?.edge ?? (first ? edge(first) : "bottom");
		stack(column, side).forEach((track, i) => {
			const { key } = column[i];
			tracks.push({
				...track,
				key,
				el: now.get(key)?.el ?? were.get(key)!.el,
				was: were.get(key),
				column: true,
			});
		});
	}
	setOff(tracks);
}

/**
 * Sends each to its place, as far as none of them comes to lie over another or
 * over what stands. One that would, on its way, is not seen to go: it opens
 * where it is now, or is there at once.
 */
function setOff(tracks: readonly Going[]): void {
	const going = tracks.filter(({ from, to, grows }) => grows || farthest(from, to) >= STILL);
	const others = standing(
		tracks.map(({ el }) => el),
		going,
	);
	const may = settled(going, others);
	for (const one of going) {
		if (may.has(one) || one.is !== "moved") continue;
		const { from, to } = one;
		const across = Math.abs(to.left - from.left) >= Math.abs(to.top - from.top);
		const edge: Edge = across
			? to.left > from.left
				? "right"
				: "left"
			: to.top > from.top
				? "bottom"
				: "top";
		// From the side it was going to: what it went round is on the other.
		const opens: Going = { ...one, is: "new", from: shutAt(to, edge), was: undefined, keep: true };
		const all = [...may, opens];
		const stay = going.filter((it) => it !== one && !may.has(it) && it.is !== "gone");
		if (settled(all, [...others, ...stay.map(({ to }) => to)]).size === all.length) may.add(opens);
	}

	// Panels push to where they stand, and all that goes with them; tools by themselves click in.
	if (!tracks.some(({ column }) => column)) {
		const all = [...may].map((one) => ({
			...one,
			peak: one.grows
				? swollen(one.to, further(PAST.grown))
				: one.keep
					? undefined
					: beyond(one.from, one.to, PAST.chip),
		}));
		may.clear();
		const stay = tracks.filter(({ el, is }) => is !== "gone" && !all.some((one) => one.el === el));
		for (const one of roomToClick(all, [...others, ...stay.map(({ to }) => to)], viewBox()))
			may.add(one);
	}

	const back = [...may].filter(
		({ is, was }) => is === "gone" && was && putBack(was, sizeOf(was.box)),
	);
	const stood = back.map(({ el }) => boxOf(el));
	back.forEach(({ was }, i) => {
		standAt(was!, stood[i]);
	});
	const far = Math.max(0, ...[...may].map(({ from, to }) => farthest(from, to)));
	const clicksIn = [...may].some(({ peak }) => peak);
	const play: Play = {
		ms: far > FAR ? MOTION.far : MOTION.usual,
		easing: clicksIn ? "linear" : COME,
		group: new Set(),
	};
	// All that is read is read before the first of them moves, which would have it worked out anew each time.
	const looks = new Map([...may].map(({ el }) => [el, { own: ownOf(el), round: roundOf(el) }]));
	const pushes = [...may].some(
		({ from, to, column }) =>
			column && Math.abs(from.bottom - from.top - (to.bottom - to.top)) > STILL,
	);
	for (const one of may) {
		const { el, from, to, is, was, key, keep, column } = one;
		// Together, one with no room to go past its place still keeps the others' time.
		const peak = clicksIn ? (one.peak ?? to) : undefined;
		const { own, round } = looks.get(el)!;
		const along = pushes && column;
		if (is === "gone") {
			if (!el.isConnected) continue;
			start(el, framesOf(one, was!.box, { round, along }), play, {
				track: { from, to, is },
				gone: { name: key },
			});
			continue;
		}
		if (one.grows) {
			const by = peak ? (peak.right - peak.left) / (to.right - to.left) - 1 : 0;
			start(el, seenGrowing(own, NEARLY, by), { ...play, easing: "linear" });
			continue;
		}
		// Folding, it is as tall as it was until its lower edge has come up, and what was in it is seen till then.
		const tall = column && was ? from.bottom - from.top - (to.bottom - to.top) : 0;
		const undo = was && tall > STILL ? standTall(el, was, tall) : undefined;
		const natural = undo ? { ...to, bottom: to.bottom + tall } : to;
		start(el, framesOf({ from, to, peak }, natural, { own, keep, round, along }), play, {
			track: { from, to, is, peak },
			keep,
			undo,
		});
	}
}

/**
 * For one who sets places and knows them all already: `el` was seen at `from`
 * and is now at `to`, boxes of the page. As `before`, with nothing read twice.
 */
export function travel(moves: readonly { el: HTMLElement; from: Box; to: Box }[]): void {
	// One that is on its way goes on from where it is seen.
	const all = moves.map(({ el, from, to }) => ({
		el,
		from: runs.get(el)?.track ? seenBox(el) : from,
		to,
	}));
	for (const { el } of all) stop(el);
	if (still()) return;
	setOff(all.map((one) => ({ ...one, is: "moved" as const, key: knownAs(one.el) })));
}

const farthest = (a: Box, b: Box): number =>
	Math.max(
		Math.abs(a.left - b.left),
		Math.abs(a.top - b.top),
		Math.abs(a.right - b.right),
		Math.abs(a.bottom - b.bottom),
	);

/** Makes `el` taller by `by`, and takes up no more room for it; answers with what puts it back. */
function standTall(el: HTMLElement, { shown, box }: Was, by: number): () => void {
	const kept = el.getAttribute("style");
	el.style.setProperty("height", `${box.bottom - box.top}px`, "important");
	el.style.setProperty("max-height", "none", "important");
	el.style.setProperty("flex", "none", "important");
	el.style.setProperty("margin-bottom", `${-by}px`, "important");
	const were = shown.map((one) => [one.el, one.el.getAttribute("style")] as const);
	for (const one of shown) one.el.style.setProperty("display", one.display, "important");
	const back = (one: HTMLElement, style: string | null) =>
		style === null ? one.removeAttribute("style") : one.setAttribute("style", style);
	return () => {
		back(el, kept);
		for (const [one, style] of were) back(one, style);
	};
}

// -- a flower, that opens about its middle ----------------------------------------------

export interface Flower {
	/** What it is all in: its middle is the middle of each petal's own box. */
	root: HTMLElement;
	petals: readonly HTMLElement[];
	middle: HTMLElement;
	/** Their words, which come once there is room to read them. */
	words: readonly HTMLElement[];
	/** The middle's size as a share of the room the open petals leave for it. */
	fills: number;
}

/** How large the petals are as they set out, of their own size. */
export const BUD = 0.24;

/** How often the middle is worked out on its way, which no one curve describes. */
const STEPS = 24;

/**
 * How the petals and the middle grow. All petals are made larger about the one
 * middle, so each stays in its own slice of the circle, with the same share of
 * a gap to the next: past their size by `by`, and in. The middle is as large
 * as the room they leave it, until it is of its own size: so it opens first,
 * and nothing ever lies over it. As they click in, it answers with a beat.
 */
export function bloomFrames(
	fills: number,
	own = "",
	by = 0,
): { petal: Keyframe[]; middle: Keyframe[] } {
	const scaled = (size: number) => ({ transform: `${own} scale(${size.toFixed(4)})`.trim() });
	return {
		petal: grown("", BUD, by),
		middle: Array.from({ length: STEPS + 1 }, (_, i) => {
			const time = i / STEPS;
			const opens = Math.min(1, clicked(BUD, 1 + by, 1, time) / fills);
			const beat = time <= CLICK.at ? 0 : Math.sin(((time - CLICK.at) / (1 - CLICK.at)) * Math.PI);
			return { offset: time, ...scaled(i === STEPS ? 1 : opens + beat * by) };
		}),
	};
}

/** Opens it, all at once. Not even a pen that is down waits for it: it opens about the pen, not under it. */
export function bloom({ root, petals, middle, words, fills }: Flower): void {
	for (const el of [...petals, middle, ...words]) stop(el);
	if (motionReduced()) return;
	const play: Play = { ms: MOTION.usual, easing: "linear", group: new Set() };
	// By the window's edge it has less room to go past its size, or none.
	const { left, top, right, bottom } = boxOf(root);
	const view = viewBox();
	const room = Math.min(left, top, view.right - right, view.bottom - bottom);
	const by = Math.max(0, Math.min(past, room / ((right - left) / 2)));
	const frames = bloomFrames(fills, ownOf(middle), by);
	for (const petal of petals) start(petal, frames.petal, play);
	start(middle, frames.middle, play);
	const read = [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }];
	for (const word of words) start(word, read, { ...play, easing: "linear" });
}

/** The one chosen stays for as long as this once the rest have gone. */
const BREATH = 110;

/**
 * Shuts it once it is out of the page: back into its middle, or where one was
 * `chosen`, all but that one gone at once, and that one a moment after.
 */
export function wilt(what: Leaving, { root, petals, middle, fills }: Flower, chosen = -1): void {
	for (const el of [root, ...petals, middle]) stop(el);
	if (motionReduced() || !putBack(what, sizeOf(what.box))) return;
	standAt(what, boxOf(root));
	const play: Play = {
		ms: chosen < 0 ? MOTION.leave : BREATH,
		easing: chosen < 0 ? GO : "linear",
		group: new Set(),
	};
	// The whole of it is what goes: it stands as it is, for as long as they take.
	start(root, [{ transform: "none" }, { transform: "none" }], play, { gone: {} });
	if (chosen >= 0) {
		for (const [i, el] of [...petals, middle].entries())
			if (i !== chosen) el.style.visibility = "hidden";
		return;
	}
	const own = ownOf(middle);
	const size = (by: number, of = "") => ({ transform: `${of} scale(${by})`.trim() });
	for (const petal of petals) start(petal, [size(1), size(BUD)], play);
	// As large as they leave it room for.
	const full = Math.min(1, Math.max(0, (1 - fills) / (1 - BUD)));
	start(
		middle,
		[size(1, own), { ...size(1, own), offset: full }, size(Math.min(1, BUD / fills), own)],
		play,
	);
}

/** `el` goes `far` pixels to where it stands, and clicks in by the ring's own share of that way: an example. */
export function clicksInto(el: HTMLElement, far: number): void {
	stop(el);
	start(
		el,
		[-far, far * past, 0].map((x, i) => ({
			...clicks(3)[i],
			transform: x === 0 ? "none" : `translateX(${x}px)`,
		})),
		{ ms: MOTION.usual, easing: "linear", group: new Set() },
	);
}
