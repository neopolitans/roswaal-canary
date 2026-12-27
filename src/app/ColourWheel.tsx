/**
 * What the colour picker is dragged in: the wheel, as a disc, a ring with a
 * triangle, or a square, and the sliders.
 *
 * ## Fine control
 *
 * A thumb that is pressed is dragged from where it is: only a press away from
 * it brings it there. A Pencil pressed lightly moves it slower than the hand
 * goes, down to a seventh, as does Shift with a mouse.
 *
 * ## Without a drag, and without sight of it
 *
 * Every wheel is tapped as well as dragged, and has its arrow keys. Every
 * slider has a − and a +, one step a press. What a screen reader is told of a
 * thumb stands still while it is dragged, so it is said once, when it is let
 * go, rather than at every step of the way.
 */

import {
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import { type Hsv, hexOfRgb, hsvToFloat, type Rgb } from "./colourMath.js";
import type { PenWay, WheelKind } from "./colourPrefs.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";

const clamp = (n: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, n));

type Point = readonly [number, number];

// -- Where a colour is on each wheel, 0 to 1 across the box and down it ------

/** The ring's inner edge, and the triangle's corners' distance from the middle, as shares of the box. */
const INNER = 0.4;
const CORNER = 0.372;
const corner = (degrees: number): Point => [
	0.5 + CORNER * Math.cos((degrees * Math.PI) / 180),
	0.5 + CORNER * Math.sin((degrees * Math.PI) / 180),
];
/**
 * The triangle's corners at red, whose mark on the ring is at the top: the hue
 * itself there, white at the right, black at the left. The whole of it turns
 * with the hue, so that its corner of full colour is always at the ring's mark.
 */
const HUE = corner(-90);
const BLACK = corner(150);
const WHITE = corner(30);

/** The hue at a point round the middle: red at the top, clockwise. */
const hueAt = ([x, y]: Point): number =>
	((Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI + 90 + 360) % 360;

/** A point as it is with the triangle turned from red to hue `by`; turned back, with less than none. */
function turned([x, y]: Point, by: number): Point {
	const a = (by * Math.PI) / 180;
	const [dx, dy] = [x - 0.5, y - 0.5];
	return [0.5 + dx * Math.cos(a) - dy * Math.sin(a), 0.5 + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** How much of each corner a point is, adding up to 1; less than 0 outside. */
function shares([x, y]: Point): [number, number, number] {
	const [ax, ay] = HUE;
	const v0 = [WHITE[0] - ax, WHITE[1] - ay];
	const v1 = [BLACK[0] - ax, BLACK[1] - ay];
	const p = [x - ax, y - ay];
	const across = v0[0] * v1[1] - v1[0] * v0[1];
	const white = (p[0] * v1[1] - v1[0] * p[1]) / across;
	const black = (v0[0] * p[1] - p[0] * v0[1]) / across;
	return [1 - white - black, white, black];
}

/** The nearest point of the triangle's edge. */
function onEdge(p: Point): Point {
	let best = p;
	let least = Number.POSITIVE_INFINITY;
	for (const [a, b] of [
		[HUE, WHITE],
		[WHITE, BLACK],
		[BLACK, HUE],
	]) {
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy));
		const q: Point = [a[0] + t * dx, a[1] + t * dy];
		const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
		if (d < least) {
			least = d;
			best = q;
		}
	}
	return best;
}

/**
 * How large the ring's mark is, of its own size: at a vivid colour the
 * triangle's stands on it, and it is a ring round that one.
 */
export function ringMark(hsv: Hsv): number {
	const [a, b] = [pointOf("hue", hsv), pointOf("triangle", hsv)];
	const apart = Math.hypot(a[0] - b[0], a[1] - b[1]);
	return 1 + 0.45 * clamp((0.2 - apart) / 0.12);
}

/** What of a wheel a press is on. */
export type WheelPart = "disc" | "hue" | "triangle" | "square";

export const partAt = (wheel: WheelKind, [x, y]: Point): WheelPart =>
	wheel !== "ring" ? wheel : Math.hypot(x - 0.5, y - 0.5) >= INNER - 0.012 ? "hue" : "triangle";

/** The colour at a point of a wheel, from the colour it is at: a point outside is taken at the edge. */
export function hsvAt(part: WheelPart, p: Point, was: Hsv): Hsv {
	if (part === "hue") return { ...was, h: hueAt(p) };
	if (part === "square") return { h: was.h, s: clamp(p[0]), v: clamp(1 - p[1]) };
	if (part === "disc") {
		const d = Math.hypot(p[0] - 0.5, p[1] - 0.5);
		return { h: d > 0.004 ? hueAt(p) : was.h, s: clamp(d / 0.5), v: was.v };
	}
	const at = turned(p, -was.h);
	let of = shares(at);
	if (of.some((share) => share < 0)) of = shares(onEdge(at));
	const v = clamp(of[0] + of[1]);
	return { h: was.h, s: v > 1e-4 ? clamp(of[0] / v) : was.s, v };
}

/** Where a colour's thumb is on a part of a wheel. */
export function pointOf(part: WheelPart, { h, s, v }: Hsv): Point {
	const value = clamp(v);
	const turn = ((h - 90) * Math.PI) / 180;
	const round = (r: number): Point => [0.5 + r * Math.cos(turn), 0.5 + r * Math.sin(turn)];
	if (part === "hue") return round((0.5 + INNER) / 2);
	if (part === "disc") return round(clamp(s) * 0.5);
	if (part === "square") return [clamp(s), 1 - value];
	const [hue, white, black] = [clamp(s) * value, (1 - clamp(s)) * value, 1 - value];
	const at: Point = [
		hue * HUE[0] + white * WHITE[0] + black * BLACK[0],
		hue * HUE[1] + white * WHITE[1] + black * BLACK[1],
	];
	return turned(at, h);
}

// -- Drags -------------------------------------------------------------------

/** How far a thumb goes for how far the pointer does: 1, with it. */
export function dragRate(
	e: { pointerType: string; pressure: number; shiftKey: boolean },
	pen: PenWay,
): number {
	if (e.pointerType === "pen") {
		if (pen === "direct") return 1;
		if (pen === "fine") return 0.35;
		// A pen with no pressure to tell says 0: as one pressed as usual.
		const pressure = e.pressure > 0 ? e.pressure : 0.5;
		return 0.15 + 0.85 * clamp((pressure - 0.05) / 0.45);
	}
	return e.pointerType === "mouse" && e.shiftKey ? 0.25 : 1;
}

/** How near a thumb's middle a press is on the thumb, in CSS pixels. */
const GRAB = { mouse: 12, pen: 14, touch: 24 } as const;

interface Hold<P> {
	id: number;
	part: P;
	at: [number, number];
	last: [number, number];
}

/**
 * A box whose thumbs are dragged. `find` says what a press is on, `thumb`
 * where that one's thumb is, and `pick` takes where it is now, all from 0 to
 * 1 across the box.
 */
function useThumbs<P>({
	pen,
	find,
	thumb,
	pick,
	onHold,
}: {
	pen: PenWay;
	find: (p: Point) => P;
	thumb: (part: P) => Point;
	pick: (part: P, p: Point) => void;
	onHold: (held: boolean) => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	const hold = useRef<Hold<P> | null>(null);
	const [fine, setFine] = useState(false);
	const held = useRef(onHold);
	held.current = onHold;

	// Safari's own selection, loupe and scroll start from the touch, which a
	// pointer's preventDefault does not stop; React's own listener is passive.
	useEffect(() => {
		const el = box.current;
		if (!el) return;
		const mine = (e: TouchEvent) => {
			if (e.cancelable) e.preventDefault();
		};
		el.addEventListener("touchstart", mine, { passive: false });
		el.addEventListener("touchmove", mine, { passive: false });
		return () => {
			el.removeEventListener("touchstart", mine);
			el.removeEventListener("touchmove", mine);
			// Gone while it was held: a slider taken away, or the picker shut.
			if (hold.current) held.current(false);
			hold.current = null;
		};
	}, []);

	const end = (e: PointerEvent) => {
		if (hold.current?.id !== e.pointerId) return;
		hold.current = null;
		setFine(false);
		held.current(false);
	};
	return {
		fine,
		box,
		on: {
			onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
				if (e.button !== 0 || hold.current) return;
				e.preventDefault();
				const r = e.currentTarget.getBoundingClientRect();
				const p: [number, number] = [
					(e.clientX - r.left) / r.width,
					(e.clientY - r.top) / r.height,
				];
				const part = find(p);
				const is = thumb(part);
				const reach = GRAB[e.pointerType as keyof typeof GRAB] ?? GRAB.touch;
				const onThumb = Math.hypot((p[0] - is[0]) * r.width, (p[1] - is[1]) * r.height) <= reach;
				hold.current = {
					id: e.pointerId,
					part,
					at: onThumb ? [is[0], is[1]] : p,
					last: [e.clientX, e.clientY],
				};
				try {
					e.currentTarget.setPointerCapture(e.pointerId);
				} catch {
					// The pointer went before it was caught: its up ends it all the same.
				}
				held.current(true);
				if (!onThumb) pick(part, p);
			},
			onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
				const h = hold.current;
				if (h?.id !== e.pointerId) return;
				const r = e.currentTarget.getBoundingClientRect();
				const rate = dragRate(e, pen);
				if (rate < 1 !== fine) setFine(rate < 1);
				h.at = [
					h.at[0] + ((e.clientX - h.last[0]) / r.width) * rate,
					h.at[1] + ((e.clientY - h.last[1]) / r.height) * rate,
				];
				h.last = [e.clientX, e.clientY];
				pick(h.part, h.at);
			},
			onPointerUp: end,
			onPointerCancel: end,
			onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
		},
	};
}

/** What was so when a drag began, for as long as it goes on. */
function useStill<T>(value: T, held: boolean): T {
	const still = useRef(value);
	if (!held) still.current = value;
	return still.current;
}

/** An arrow key as a step right and a step up; null for any other key. */
const arrow = (key: string): Point | null =>
	key === "ArrowRight"
		? [1, 0]
		: key === "ArrowLeft"
			? [-1, 0]
			: key === "ArrowUp"
				? [0, 1]
				: key === "ArrowDown"
					? [0, -1]
					: null;

const css = (rgb: Rgb): string => hexOfRgb(rgb);
const turn = (h: number): number => ((h % 360) + 360) % 360;

// -- The wheel ---------------------------------------------------------------

/** The triangle, drawn as it is, so much of the hue and so much of white, added up; and turned to its hue. */
function Triangle({ hue }: { hue: number }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const el = canvas.current;
		const pen = el?.getContext("2d");
		if (!el || !pen) return;
		const n = el.width;
		const at = ([x, y]: Point): [number, number] => [x * n, y * n];
		/** From a corner to the middle of the side facing it, which it is none of. */
		const from = (of: Point, a: Point, b: Point, colour: string) => {
			const to: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
			const fill = pen.createLinearGradient(...at(of), ...at(to));
			fill.addColorStop(0, colour);
			fill.addColorStop(1, "#000");
			return fill;
		};
		pen.clearRect(0, 0, n, n);
		pen.beginPath();
		pen.moveTo(...at(HUE));
		pen.lineTo(...at(WHITE));
		pen.lineTo(...at(BLACK));
		pen.closePath();
		pen.globalCompositeOperation = "source-over";
		pen.fillStyle = from(HUE, WHITE, BLACK, css(hsvToFloat({ h: hue, s: 1, v: 1 })));
		pen.fill();
		pen.globalCompositeOperation = "lighter";
		pen.fillStyle = from(WHITE, HUE, BLACK, "#fff");
		pen.fill();
	}, [hue]);
	return (
		<canvas
			ref={canvas}
			width={560}
			height={560}
			className="cp-triangle"
			style={{ transform: `rotate(${hue}deg)` }}
			aria-hidden="true"
		/>
	);
}

const NAMES: Record<WheelPart, string> = {
	disc: "Hue and saturation",
	hue: "Hue",
	triangle: "Saturation and brightness",
	square: "Saturation and brightness",
};

const percent = (n: number): string => `${Math.round(n * 100)}%`;

export function ColourWheel({
	wheel,
	hsv,
	rgb,
	name,
	pen,
	held,
	onPick,
	onHold,
}: {
	wheel: WheelKind;
	hsv: Hsv;
	/** The colour as it is seen. */
	rgb: Rgb;
	/** What it is called, for a screen reader. */
	name: string;
	pen: PenWay;
	/** Something in the picker is being dragged. */
	held: boolean;
	onPick: (hsv: Hsv) => void;
	onHold: (held: boolean) => void;
}) {
	const { box, fine, on } = useThumbs<WheelPart>({
		pen,
		find: (p) => partAt(wheel, p),
		thumb: (part) => pointOf(part, hsv),
		pick: (part, p) => onPick(hsvAt(part, p, hsv)),
		onHold,
	});
	const parts: WheelPart[] = wheel === "ring" ? ["hue", "triangle"] : [wheel];

	const keys = (part: WheelPart) => (e: KeyboardEvent) => {
		const by = arrow(e.key);
		if (!by) return;
		e.preventDefault();
		const step = e.shiftKey ? 0.1 : 0.01;
		const { h, s, v } = hsv;
		if (part === "hue") onPick({ h: turn(h + (by[0] + by[1]) * step * 100), s, v });
		else if (part === "disc")
			onPick({ h: turn(h + by[0] * step * 100), s: clamp(s + by[1] * step), v });
		else onPick({ h, s: clamp(s + by[0] * step), v: clamp(clamp(v) + by[1] * step) });
	};
	const { h, s, v } = hsv;
	const words: Record<WheelPart, string> = {
		disc: `Hue ${Math.round(h)}°, saturation ${percent(s)}. ${name}`,
		hue: `${Math.round(h)}°. ${name}`,
		triangle: `Saturation ${percent(s)}, brightness ${percent(v)}. ${name}`,
		square: `Saturation ${percent(s)}, brightness ${percent(v)}. ${name}`,
	};
	const said = useStill({ words, h: Math.round(h), s: Math.round(s * 100) }, held);

	return (
		<div
			ref={box}
			className={cx("cp-wheel", `cp-wheel--${wheel}`)}
			style={
				{
					"--cp-hue": `hsl(${h} 100% 50%)`,
					"--cp-dark": 1 - clamp(v),
				} as React.CSSProperties
			}
			{...on}
		>
			{wheel === "ring" && (
				<>
					<span className="cp-ring" aria-hidden="true" />
					<Triangle hue={h} />
				</>
			)}
			{parts.map((part) => {
				const [x, y] = pointOf(part, hsv);
				return (
					<span
						key={part}
						className={cx("cp-thumb", fine && part !== "hue" && "cp-thumb--fine")}
						style={{
							left: `${x * 100}%`,
							top: `${y * 100}%`,
							background: part === "hue" ? "var(--cp-hue)" : css(rgb),
							...(part === "hue"
								? {
										width: `calc(var(--cp-thumb) * ${ringMark(hsv)})`,
										height: `calc(var(--cp-thumb) * ${ringMark(hsv)})`,
									}
								: {}),
						}}
						role="slider"
						tabIndex={0}
						data-cp-first={part === parts[0] || undefined}
						aria-label={NAMES[part]}
						aria-valuemin={0}
						aria-valuemax={part === "hue" ? 360 : 100}
						aria-valuenow={part === "hue" ? said.h : said.s}
						aria-valuetext={said.words[part]}
						onKeyDown={keys(part)}
					/>
				);
			})}
		</div>
	);
}

// -- A slider ----------------------------------------------------------------

export function ColourSlider({
	label,
	at,
	text,
	track,
	thumb,
	step = 0.01,
	mark,
	pen,
	held,
	onSlide,
	onHold,
	children,
}: {
	label: string;
	/** Where it is, 0 to 1 along. */
	at: number;
	/** Its value in words: "77%". */
	text: string;
	/** What its track is painted with, and its thumb. */
	track: string;
	thumb: string;
	/** How far one press of − or + goes, or of an arrow key. */
	step?: number;
	/** A place along it to mark: where 1 is, of one that goes past it. */
	mark?: number;
	pen: PenWay;
	held: boolean;
	onSlide: (at: number) => void;
	onHold: (held: boolean) => void;
	/** Beside its name: the switch for Over 1. */
	children?: ReactNode;
}) {
	const { box, fine, on } = useThumbs<null>({
		pen,
		find: () => null,
		// Anywhere up and down is on it: only across counts.
		thumb: () => [at, 0.5],
		pick: (_, p) => onSlide(clamp(p[0])),
		onHold,
	});
	const by = (n: number) => onSlide(clamp(at + n));
	const said = useStill({ now: Math.round(at * 100), text }, held);
	return (
		<div className="cp-slide" data-cp-row="">
			<div className="cp-slide-head">
				<span>{label}</span>
				{children}
				<b>{text}</b>
			</div>
			<div className="cp-slide-row">
				<button
					type="button"
					className="cp-step"
					tabIndex={-1}
					aria-label={`Less ${label.toLowerCase()}`}
					disabled={at <= 0}
					onClick={() => by(-step)}
				>
					<Icon name="minus" size={14} />
				</button>
				<div
					ref={box}
					className="cp-track"
					style={{ "--cp-track": track } as React.CSSProperties}
					{...on}
				>
					{mark !== undefined && (
						<span className="cp-mark" style={{ left: `${mark * 100}%` }} aria-hidden="true" />
					)}
					<span
						className={cx("cp-thumb", fine && "cp-thumb--fine")}
						style={{ left: `${clamp(at) * 100}%`, background: thumb }}
						role="slider"
						tabIndex={0}
						aria-label={label}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={said.now}
						aria-valuetext={said.text}
						onKeyDown={(e) => {
							const way = arrow(e.key);
							const big = e.key === "PageUp" ? 10 : e.key === "PageDown" ? -10 : 0;
							if (way) by((way[0] + way[1]) * step * (e.shiftKey ? 10 : 1));
							else if (big) by(big * step);
							else if (e.key === "Home") onSlide(0);
							else if (e.key === "End") onSlide(1);
							else return;
							e.preventDefault();
						}}
					/>
				</div>
				<button
					type="button"
					className="cp-step"
					tabIndex={-1}
					aria-label={`More ${label.toLowerCase()}`}
					disabled={at >= 1}
					onClick={() => by(step)}
				>
					<Icon name="plus" size={14} />
				</button>
			</div>
		</div>
	);
}
