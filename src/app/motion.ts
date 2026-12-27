/**
 * Motion: how a tool, a panel or a menu comes, goes and changes place.
 *
 * A burst and then still: most of it is over in the first tenth of a second,
 * and all of it in a quarter. It says where a thing came from and where it
 * went, and nothing moves for its own sake (the author, 27 Dec 2026).
 *
 * - **What comes can be used from its first frame.** It is in its place, and
 *   only drawn elsewhere for a moment: transform and opacity, nothing else.
 * - **It turns round where it is.** Asked for the other way halfway, it goes
 *   on from what is seen.
 * - **What goes takes no press**, from the first frame of its going, and nor
 *   does anything in it.
 * - **No press is lost.** What is pressed while it moves holds still until it
 *   is let go of. A press anywhere else puts everything in its place at once,
 *   and nothing starts to move while a pen or a finger is down.
 *
 * `before` is for a change of place, `come` and `go` for one thing by itself.
 * React's ways to them are in `motionHooks.tsx`. The same times and curves are
 * in theme.css as `--motion-…`, `--come` and `--go`, for what CSS moves.
 *
 * Reduced UX Animations (Settings › Workspace) is `data-motion` on the page:
 * what comes then fades in, and all else is in its place at once.
 */

/** One of many on its way out, whose place another takes: gone before that is read. */
const GIVES_WAY = 60;

/** Milliseconds: a menu, a tool, what crosses half a screen, anything on its way out, and a fade alone. */
export const MOTION = { quick: 120, usual: 180, far: 240, leave: 100, fade: 80 } as const;
/** Arriving: at its quickest as it starts, and it settles without going past. */
export const COME = "cubic-bezier(0.16, 1, 0.3, 1)";
/** Leaving: slow for a moment, and away. */
export const GO = "cubic-bezier(0.4, 0, 1, 1)";

export type Edge = "left" | "right" | "top" | "bottom";
/** Where a thing comes from: an edge it slides out of, or a point of the page it grows from. */
export type From = Edge | { x: number; y: number };

export interface Way {
	from: From;
	/** Only a little way, and not all of its own size: for one of many. */
	near?: boolean;
	ms?: number;
}

// -- less of it -------------------------------------------------------------------

const ASKS_LESS = "(prefers-reduced-motion: reduce)";
const systemReduces = (): boolean =>
	typeof matchMedia === "function" && matchMedia(ASKS_LESS).matches;

let chosen: boolean | null = null;
let watching = false;

/** Whether things are in their place at once now. */
export const motionReduced = (): boolean => chosen ?? systemReduces();

/** Reduced UX Animations as chosen, or null to follow the system, written on the page. */
export function applyMotion(pref: boolean | null): void {
	chosen = pref;
	const write = () => {
		document.documentElement.dataset.motion = motionReduced() ? "reduced" : "full";
	};
	write();
	if (watching || typeof matchMedia !== "function") return;
	watching = true;
	matchMedia(ASKS_LESS).addEventListener("change", write);
	watchPresses();
}

let rate = 1;
/** Every motion so many times as quick, for looking at one slowly: 0.25 is a quarter. */
export function setMotionRate(to: number): void {
	rate = to;
}

// -- what is under way ------------------------------------------------------------

interface Run {
	el: HTMLElement;
	motion: Animation;
	/** On its way out, by the name it left by. */
	gone?: { name?: string };
}
const runs = new Map<HTMLElement, Run>();
/** Pointers that are down. */
const pressed = new Set<number>();
/** Pressed as it moved, and still until that is let go of. */
const held = new Set<Run>();

function end(run: Run): void {
	if (runs.get(run.el) === run) runs.delete(run.el);
	held.delete(run);
	if (!run.gone) return;
	// It was held at nothing to the end: whoever has it still may put it back.
	run.motion.cancel();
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

function finish(run: Run): void {
	run.motion.onfinish = null;
	run.motion.finish();
	run.motion.cancel();
	end(run);
}

/** Everything in its place now. */
export function settleMotion(): void {
	for (const run of [...runs.values()]) finish(run);
}

/** Whether anything moves. */
export const inMotion = (): boolean => runs.size > 0;

/** A pointer goes down on `on`: exported for its test. */
export function pressDown(id: number, on: Node | null): void {
	pressed.add(id);
	for (const run of [...runs.values()]) {
		if (on && !run.gone && run.el.contains(on)) {
			run.motion.pause();
			held.add(run);
		} else finish(run);
	}
}

/** And up again. What was held goes on once the click of that press has been heard. */
export function pressUp(id: number): void {
	pressed.delete(id);
	if (pressed.size > 0 || held.size === 0) return;
	setTimeout(() => {
		for (const run of held) run.motion.play();
		held.clear();
	});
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

// -- one thing --------------------------------------------------------------------

interface Seen {
	/** Its transform, whole. */
	transform: string;
	opacity: number;
}

function seenOf(el: HTMLElement): Seen {
	const { transform, opacity } = getComputedStyle(el);
	return { transform: transform === "none" ? "" : transform, opacity: Number(opacity) };
}

/** Its motion stopped, so that it is where it belongs. */
function stop(el: HTMLElement): void {
	const run = runs.get(el);
	if (!run) return;
	run.motion.onfinish = null;
	run.motion.cancel();
	end(run);
}

function start(
	el: HTMLElement,
	frames: Keyframe[],
	duration: number,
	easing: string,
	gone?: Run["gone"],
): void {
	const motion = el.animate(frames, { duration, easing, fill: gone ? "forwards" : "none" });
	if (rate !== 1) motion.playbackRate = rate;
	const run: Run = { el, motion, gone };
	runs.set(el, run);
	motion.onfinish = () => end(run);
}

/** How far beyond its own size a thing stands before it comes, and how far one of many does. */
const OUT = 14;
/** What a thing grows from, of its own size. */
const SMALL = 0.7;

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** Where `box` is drawn as it sets out: beside its place, or smaller and about a point. */
export function away(box: Box, from: From, near = false): string {
	if (typeof from === "object") {
		const x = (from.x - (box.left + box.width / 2)) * (1 - SMALL);
		const y = (from.y - (box.top + box.height / 2)) * (1 - SMALL);
		return `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${SMALL})`;
	}
	const wide = Math.round(near ? OUT : box.width + OUT);
	const tall = Math.round(near ? OUT : box.height + OUT);
	const [x, y] = { left: [-wide, 0], right: [wide, 0], top: [0, -tall], bottom: [0, tall] }[from];
	return `translate(${x}px, ${y}px)`;
}

const fadeIn = (el: HTMLElement, from: number): void =>
	start(el, [{ opacity: from }, { opacity: 1 }], MOTION.fade, "linear");

function arrive(el: HTMLElement, box: Box, { from, near, ms }: Way, seen: Seen | null): void {
	if (still()) return fadeIn(el, seen?.opacity ?? 0);
	const own = seenOf(el).transform;
	// Moved over the page, and made small about its own middle, whatever it is moved by already.
	const [move, ...small] = away(box, from, near).split(/ (?=scale)/);
	start(
		el,
		[
			{
				transform: seen ? seen.transform || "none" : [move, own, ...small].join(" ").trim(),
				opacity: seen?.opacity ?? 0,
			},
			// Seen whole well before it has settled.
			{ opacity: 1, offset: 0.35 },
			{ transform: own || "none", opacity: 1 },
		],
		ms ?? MOTION.usual,
		COME,
	);
}

/** Of what is on its way out, the one that left by `name`: how it is seen, and it goes. */
function takeBack(name: string | undefined): Seen | null {
	const run = name ? [...runs.values()].find((one) => one.gone?.name === name) : undefined;
	if (!run) return null;
	const seen = seenOf(run.el);
	stop(run.el);
	return seen;
}

/** Brings in what is in the page already. By the name it left by, it turns round where it is. */
export function come(el: HTMLElement, way: Way, name?: string): void {
	const seen = takeBack(name) ?? (runs.has(el) ? seenOf(el) : null);
	stop(el);
	arrive(el, el.getBoundingClientRect(), way, seen);
}

/** What is needed of a thing before it is taken out of the page, for it to be seen going. */
export interface Leaving {
	el: HTMLElement;
	box: Box;
	/** All it stands in, the nearest first. */
	within: readonly HTMLElement[];
	seen: Seen | null;
}
export function leaving(el: HTMLElement): Leaving {
	const within: HTMLElement[] = [];
	for (let at = el.parentElement; at; at = at.parentElement) within.push(at);
	return {
		el,
		box: el.getBoundingClientRect(),
		within,
		seen: runs.has(el) ? seenOf(el) : null,
	};
}

/**
 * Puts what has been taken out of the page back into it for a moment, out of
 * every layout and pressed by nothing. The thing itself: nothing is copied, so
 * a long list costs no more than a button. Answers whether it is there.
 *
 * It stands in empty likenesses of what it stood in, for the styles it has
 * from them, and beside the real ones, so that they count no more children.
 * What stood in the same one shares its likeness: `likes`, by the real one.
 */
function putBack(
	{ el, box, within }: Leaving,
	likes = new Map<HTMLElement, HTMLElement>(),
): boolean {
	if (el.isConnected || box.width === 0) return false;
	stop(el);
	const near = within.findIndex((one) => one.isConnected);
	const home = within[near]?.parentElement;
	if (!home) return false;
	const shared = likes.get(within[0]);
	let all: HTMLElement = el;
	for (const one of shared ? [] : within.slice(0, near + 1)) {
		const like = one.cloneNode(false) as HTMLElement;
		like.removeAttribute("id");
		like.style.cssText = "display: contents !important";
		like.append(all);
		all = like;
	}
	Object.assign(el.style, {
		position: "fixed",
		inset: "0 auto auto 0",
		width: `${box.width}px`,
		height: `${box.height}px`,
		margin: "0",
		boxSizing: "border-box",
		transform: "none",
	});
	if (shared) shared.append(el);
	else {
		// From this first frame on it takes no press, nor does anything in it.
		all.inert = true;
		all.classList.add("motion-gone");
		all.setAttribute("aria-hidden", "true");
		likes.set(within[0], el.parentElement!);
		home.append(all);
	}
	return true;
}

/** `at`: where it stands now that it is put back; fixed to the page, or to what about it is moved. */
function sendOff({ el, box, seen }: Leaving, at: Box, way: Way, name?: string) {
	el.style.left = `${box.left - at.left}px`;
	el.style.top = `${box.top - at.top}px`;
	start(
		el,
		[
			{ transform: "none", opacity: seen?.opacity ?? 1 },
			{ transform: way.near ? "none" : away(box, way.from), opacity: 0 },
		],
		way.ms ?? (way.near ? GIVES_WAY : MOTION.leave),
		GO,
		{ name },
	);
}

/** Sends off what was `leaving`, once it is out of the page: `from` is where it goes to. */
export function go(what: Leaving, way: Way, name?: string): void {
	if (still()) return stop(what.el);
	if (putBack(what)) sendOff(what, what.el.getBoundingClientRect(), way, name);
}

// -- several, that change place ------------------------------------------------------

/** What a thing is known by, before and after: drawn anew, it may still be the same. */
export const knownAs = (el: HTMLElement): string =>
	el.dataset.card ?? el.dataset.name ?? el.getAttribute("aria-label") ?? el.textContent ?? "";

export interface Moving {
	/** Which edge each comes from and goes to; from under its place, unless said. */
	edge?: (el: HTMLElement) => From;
	/** All of its own size, and not a little way: panels. */
	whole?: boolean;
	/** What each is known by. */
	by?: (el: HTMLElement) => string;
}

/** Less than this is no change of place, in pixels; and more than this is far. */
const STILL = 1.5;
const FAR = 320;

/**
 * Call before a change, make it, and call what this answers with. What is
 * there both times goes from where it was seen to where it is; what is new
 * comes in, and what is there no more goes. `of`: which of what is in `root`;
 * without it, `root` itself. The page is laid out once for all of them.
 */
export function before(
	root: HTMLElement | null,
	of?: string,
	{ edge = () => "bottom", whole, by = knownAs }: Moving = {},
): () => void {
	// With less motion asked for, nothing is even read.
	if (!root || motionReduced()) return settleMotion;
	const all = (): HTMLElement[] =>
		of
			? [...root.querySelectorAll<HTMLElement>(of)].filter((el) => !el.closest(".motion-gone"))
			: [root];
	const were = new Map(all().map((el) => [by(el), { ...leaving(el), from: edge(el) }]));
	return () => {
		const now = all();
		// Each where it belongs, before any is read; and what goes put back among them.
		for (const el of now) stop(el);
		if (still()) return;
		const here = new Set(now.map(by));
		const likes = new Map<HTMLElement, HTMLElement>();
		const going = [...were].filter(([key, was]) => !here.has(key) && putBack(was, likes));
		const places = now.map((el) => ({ el, key: by(el), box: el.getBoundingClientRect() }));
		const stood = going.map(([, was]) => was.el.getBoundingClientRect());

		going.forEach(([key, was], i) => {
			sendOff(was, stood[i], { from: was.from, near: !whole }, key);
		});
		for (const { el, key, box } of places) {
			if (box.width === 0) continue;
			const was = were.get(key);
			if (!was || was.box.width === 0) {
				arrive(el, box, { from: edge(el), near: !whole }, takeBack(key));
				continue;
			}
			glide(el, was, box);
		}
	};
}

/** From where it was seen to where it is. */
function glide(el: HTMLElement, { box: was, seen }: Leaving, box: Box): void {
	const x = was.left - box.left;
	const y = was.top - box.top;
	const dim = seen !== null && seen.opacity < 0.99;
	const far = Math.hypot(x, y);
	if (far < STILL && !dim) return;
	const own = seenOf(el).transform;
	start(
		el,
		[
			{
				transform: `translate(${x}px, ${y}px) ${own}`.trim(),
				...(dim ? { opacity: seen.opacity } : {}),
			},
			{ transform: own || "none", ...(dim ? { opacity: 1 } : {}) },
		],
		far > FAR ? MOTION.far : MOTION.usual,
		COME,
	);
}
