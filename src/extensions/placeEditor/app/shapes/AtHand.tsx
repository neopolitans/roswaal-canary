/**
 * What is said where the hand is. Whoever draws looks at what they draw, and
 * sees no button come or go grey at an edge (the author, on a pen display,
 * 26 Dec 2026): so anything that changes what the next touch does, or what
 * became of the last, is said here as well, in a few words that go by
 * themselves. One look, for every mode.
 *
 * `sayAtHand` is a module's own channel, as `showToast` is: a mode that ends
 * still has a last word.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import { useSliderRead } from "../../../../app/SliderField.jsx";

export interface HandWords {
	words: string;
	/** A colour in hand, shown before them, as CSS paints it. */
	paint?: string;
	/** Something was refused, or is about to be lost. */
	warns?: boolean;
	/** Said once and never again: what is said meanwhile waits until it has been read. */
	stays?: boolean;
	/** How long, in milliseconds; left out, as long as they take to read. */
	ms?: number;
}

type Heard = (said: HandWords | null, only?: string) => void;
const listeners = new Set<Heard>();
/** Says it, in the place of what was said before. */
export function sayAtHand(said: HandWords): void {
	for (const heard of listeners) heard(said);
}
/** Those words are over, where nothing else has been said since. */
export function hushAtHand(words: string): void {
	for (const heard of listeners) heard(null, words);
}

/** How long words take to read, at a glance and off the work, in milliseconds. */
export const readingTime = (words: string): number =>
	Math.min(6500, Math.max(1500, 900 + words.length * 55));

/** How far off the pointer they stand, in pixels: over a finger and the hand behind it, beside a pen's tip. */
const OFF = { touch: { x: 0, y: -84 }, other: { x: 22, y: -44 } };
/** Kept clear of the window's edges. */
const EDGE = 12;

/** Where words so large go for a hand at `at`: by it, and wholly in the window. */
export function besideHand(
	at: { x: number; y: number; touch: boolean },
	size: { width: number; height: number },
	page: { width: number; height: number },
): [left: number, top: number] {
	const off = at.touch ? OFF.touch : OFF.other;
	const start = at.touch ? at.x - size.width / 2 : at.x + off.x;
	// No room on the right of a pen: on its left, off the tip as far.
	const flipped =
		!at.touch && start + size.width > page.width - EDGE ? at.x - off.x - size.width : start;
	const left = Math.max(EDGE, Math.min(page.width - EDGE - size.width, flipped));
	const over = at.y + off.y - size.height / 2;
	// None over it: under it.
	const top = over < EDGE ? at.y + (at.touch ? 60 : 26) : over;
	return [left, Math.min(page.height - EDGE - size.height, top)];
}

/** The words, wherever the hand is. Placed once, over the view. */
export function AtHand() {
	const [said, setSaid] = useState<(HandWords & { seq: number }) | null>(null);
	const [shown, setShown] = useState(false);
	// A size being dragged is read there: words wait for it, and then have their time.
	const waits = useSliderRead();
	const box = useRef<HTMLDivElement>(null);
	const hand = useRef<{ x: number; y: number; touch: boolean } | null>(null);
	useEffect(() => {
		let seq = 0;
		let now = "";
		let staying: ReturnType<typeof setTimeout> | undefined;
		let after: HandWords | null = null;
		const heard: Heard = (next, only) => {
			if (!next) {
				if (only === after?.words) after = null;
				if (only === now) setShown(false);
				return;
			}
			if (staying) {
				after = next;
				return;
			}
			if (next.stays)
				staying = setTimeout(() => {
					staying = undefined;
					const last = after;
					after = null;
					if (last) heard(last);
				}, readingTime(next.words));
			now = next.words;
			setSaid({ ...next, seq: ++seq });
			setShown(true);
		};
		listeners.add(heard);
		return () => {
			clearTimeout(staying);
			listeners.delete(heard);
		};
	}, []);
	useEffect(() => {
		if (!said || waits) return;
		const timer = setTimeout(() => setShown(false), said.ms ?? readingTime(said.words));
		return () => clearTimeout(timer);
	}, [said, waits]);
	const place = () => {
		const el = box.current;
		if (!el) return;
		const page = { width: innerWidth, height: innerHeight };
		// No pointer yet: in the middle, where the eyes are.
		const at = hand.current ?? { x: page.width / 2, y: page.height / 2, touch: false };
		const [left, top] = besideHand(at, { width: el.offsetWidth, height: el.offsetHeight }, page);
		el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
	};
	const latest = useRef(place);
	latest.current = place;
	useEffect(() => {
		const moved = (e: PointerEvent) => {
			hand.current = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" };
			latest.current();
		};
		const how = { capture: true, passive: true } as const;
		addEventListener("pointermove", moved, how);
		addEventListener("pointerdown", moved, how);
		return () => {
			removeEventListener("pointermove", moved, how);
			removeEventListener("pointerdown", moved, how);
		};
	}, []);
	useNames();
	// biome-ignore lint/correctness/useExhaustiveDependencies: other words have another size.
	useLayoutEffect(() => latest.current(), [said]);
	return (
		<div
			ref={box}
			className={cx("vp-at-hand", shown && !waits && "shown", said?.warns && "warns")}
			role="status"
		>
			{said?.paint && <i style={{ background: said.paint }} />}
			{said?.words}
		</div>
	);
}

/** How long a hand rests on a glyph before its name is said, and a finger holds one, in milliseconds. */
const RESTS = 380;
const HOLDS = 450;
/** What has a glyph and no word: the bars at the sides, and a tablet's along the foot. */
const NAMED = ".vp-side [data-name], .vp-dock--finger :is([data-name], .vp-tile)";

/**
 * The name of a glyph, said by the hand that rests over it, or that holds it:
 * a finger that held one to know it has not pressed it.
 */
function useNames(): void {
	useEffect(() => {
		let on: Element | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let held = false;
		let said = "";
		const name = (el: Element) => {
			const words = el.getAttribute("data-name") ?? el.getAttribute("aria-label");
			const keys = el.getAttribute("aria-keyshortcuts");
			if (!words) return;
			said = keys ? `${words} · ${keys}` : words;
			sayAtHand({ words: said, ms: 1600 });
		};
		const at = (e: PointerEvent) => (e.target instanceof Element ? e.target.closest(NAMED) : null);
		const over = (e: PointerEvent) => {
			const el = at(e);
			if (e.pointerType === "touch" || el === on || e.buttons !== 0) return;
			on = el;
			clearTimeout(timer);
			if (el) timer = setTimeout(() => name(el), RESTS);
		};
		const down = (e: PointerEvent) => {
			clearTimeout(timer);
			held = false;
			// Pressed, what it does is said, and not what it is called.
			hushAtHand(said);
			const el = at(e);
			// A slider held is a slider moved.
			if (e.pointerType !== "touch" || !el || el.matches("[role=slider], [data-holds]")) return;
			timer = setTimeout(() => {
				held = true;
				name(el);
			}, HOLDS);
		};
		const up = () => clearTimeout(timer);
		const click = (e: Event) => {
			if (!held) return;
			held = false;
			e.preventDefault();
			e.stopPropagation();
		};
		const heard = [
			["pointerover", over],
			["pointerdown", down],
			["pointerup", up],
			["pointercancel", up],
			["click", click],
		] as const;
		for (const [type, run] of heard) addEventListener(type, run as EventListener, true);
		return () => {
			clearTimeout(timer);
			for (const [type, run] of heard) removeEventListener(type, run as EventListener, true);
		};
	}, []);
}

/** What a session says of itself, for as long as it does. */
export function useSessionSaid(said: string | null): void {
	const last = useRef<string | null>(null);
	useEffect(() => {
		if (last.current && !said) hushAtHand(last.current);
		last.current = said;
		// The session's own timer ends it, or the end of the drag it is of.
		if (said) sayAtHand({ words: said, ms: 30_000 });
	}, [said]);
}

/** Says what `value` has become each time it changes, and not what it was to begin with. */
export function useSaidAtHand<T>(value: T, say: (value: T, was: T) => HandWords | string | null) {
	const was = useRef(value);
	useEffect(() => {
		const before = was.current;
		if (Object.is(before, value)) return;
		was.current = value;
		const words = say(value, before);
		if (words) sayAtHand(typeof words === "string" ? { words } : words);
	});
}
