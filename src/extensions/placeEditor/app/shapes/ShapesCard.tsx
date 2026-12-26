/**
 * The card beside what is picked in Edit: its numbers to type, what can be
 * done with it, and of a ring its outline from above, to draw on. It stays
 * where it was put, or goes along with what is picked and keeps clear of it.
 */

import {
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import type { OutlineKind, RingsShape } from "../../../../core/flow/recipe.js";
import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import { PHONE } from "./alone.jsx";
import {
	DOTS_MOST,
	dotsInside,
	type OutlineView,
	outlineDragged,
	outlinePress,
	outlineView,
	type PlacedGrip,
} from "./outlineView.js";
import {
	areSharp,
	dotAdded,
	joined,
	levelOf,
	numbersOf,
	outlineAs,
	type PickedNumber,
	partsSaid,
	tapMark,
	withOutline,
} from "./picking.js";
import type { ShapesSession, ShapesState } from "./session.js";
import { nameOfShape } from "./settings.js";
import { between } from "./strokes.js";

const KEY = "roswaal.shapes.card";
/** What of the card is kept in this browser. */
export interface CardPlace {
	open: boolean;
	/** It goes along with what is picked. */
	beside: boolean;
	x: number;
	y: number;
}
function keptCard(open: boolean): CardPlace {
	try {
		const from = JSON.parse(localStorage.getItem(KEY) ?? "null");
		if (from)
			return {
				open: from.open !== false,
				beside: from.beside !== false,
				x: Number(from.x) || 0,
				y: Number(from.y) || 0,
			};
	} catch {
		// Storage that refuses, or something else's: as it starts.
	}
	return { open, beside: true, x: 0, y: 0 };
}
let place: CardPlace | null = null;
const listeners = new Set<() => void>();
/** Open to begin with, but on a phone, where it takes half of it. */
const placeNow = (): CardPlace => {
	place ??= keptCard(!matchMedia(PHONE).matches);
	return place;
};
const subscribe = (heard: () => void) => {
	listeners.add(heard);
	return () => listeners.delete(heard);
};
/** Where the card is and whether it is open, for whoever shows it or opens it. */
export const useCardPlace = (): [CardPlace, (card: CardPlace) => void] => [
	useSyncExternalStore(subscribe, placeNow, placeNow),
	putCard,
];
function putCard(card: CardPlace): void {
	place = card;
	for (const heard of listeners) heard();
	try {
		localStorage.setItem(KEY, JSON.stringify(card));
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

/** Room left between the card and what is beside it, and round the page. */
const GAP = 8;
const EDGE = 12;

export function ShapesCard({
	session,
	state,
	card,
	fixed,
	onCard,
	children,
}: {
	session: ShapesSession;
	state: ShapesState;
	/** What else is to be set of it, under its numbers. */
	children?: ReactNode;
	card: CardPlace;
	/** A phone: it is at the foot, and is not moved. */
	fixed: boolean;
	onCard: (card: CardPlace) => void;
}) {
	const { shapes, pick, at } = state;
	const f = shapes[pick];
	const box = useRef<HTMLElement>(null);
	const held = useRef<{ id: number; x: number; y: number } | null>(null);
	/** In the editor's own chrome: only what puts work in the place is called Done there. */
	const desk = session.roomy;
	useBeside(session, box, card, fixed, `${pick}/${JSON.stringify(at)}/${f?.type}/${state.open}`);
	if (!f) return null;
	const move = (e: PointerEvent) => {
		if (held.current?.id !== e.pointerId) return;
		onCard({
			...card,
			beside: false,
			x: e.clientX - held.current.x,
			y: e.clientY - held.current.y,
		});
	};
	const drop = () => {
		held.current = null;
	};
	return (
		<section
			ref={box}
			className={cx("shapes-card", fixed && "shapes-card--foot")}
			aria-label="What is picked"
		>
			<header
				onPointerDown={(e) => {
					if (fixed || (e.target as Element).closest("button")) return;
					const at_ = e.currentTarget.parentElement?.getBoundingClientRect();
					if (!at_) return;
					e.preventDefault();
					e.currentTarget.setPointerCapture(e.pointerId);
					held.current = { id: e.pointerId, x: e.clientX - at_.left, y: e.clientY - at_.top };
				}}
				onPointerMove={move}
				onPointerUp={drop}
				onPointerCancel={drop}
			>
				<b>{partsSaid(f, at, nameOfShape(f))}</b>
				{!fixed && (
					<button
						type="button"
						className={cx("tb", desk && "icon-only", card.beside && "on")}
						aria-label="Beside"
						aria-pressed={card.beside}
						title="Keep this beside what is picked"
						onClick={() => {
							const { left = 0, top = 0 } = box.current?.getBoundingClientRect() ?? {};
							onCard({ ...card, beside: !card.beside, x: left, y: top });
						}}
					>
						{desk ? <Icon name="pin" size={16} /> : "Beside"}
					</button>
				)}
				<button
					type="button"
					className={cx("tb", desk && "icon-only")}
					title={desk ? "Close. What is picked, in the row, opens it again" : undefined}
					aria-label={desk ? "Close" : undefined}
					onClick={() => onCard({ ...card, open: false })}
				>
					{desk ? <Icon name="close" size={16} /> : "Done"}
				</button>
			</header>
			<PickedBody session={session} state={state}>
				{children}
			</PickedBody>
		</section>
	);
}

/** What is picked: its numbers, what else is to be set of it, and what can be done with it. */
export function PickedBody({
	session,
	state,
	children,
}: {
	session: ShapesSession;
	state: ShapesState;
	children?: ReactNode;
}) {
	const { shapes, pick, at } = state;
	const f = shapes[pick];
	if (!f) return null;
	const ring = f.type === "rings" && at.parts.length > 0 ? at.parts[0] : -1;
	return (
		<>
			<div className="shapes-numbers">
				{numbersOf(f, at).map((number) => (
					<NumberBox key={number.label} number={number} session={session} />
				))}
			</div>
			{children}
			{state.shapes.length > 1 && (
				<label className="shapes-tick" title="What lies on this shape goes along as it is changed">
					<input
						type="checkbox"
						checked={state.carry}
						onChange={(e) => session.carry(e.target.checked)}
					/>
					<span>Move what's on it</span>
				</label>
			)}
			{at.dots.length === 0 && <Acts session={session} state={state} />}
			{ring >= 0 && f.type === "rings" && (
				<RingOutline session={session} state={state} f={f} ring={ring} />
			)}
		</>
	);
}

/** Puts the card where it goes with each frame that needs it: not while a hand is at work, and only where it is another thing's or in the way. */
function useBeside(
	session: ShapesSession,
	box: React.RefObject<HTMLElement | null>,
	{ beside, x, y }: CardPlace,
	fixed: boolean,
	what: string,
): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: `what` is when it is another thing's, or there is something else in the way, and is put anew.
	useLayoutEffect(() => {
		const el = box.current;
		if (!el) return;
		if (fixed) {
			el.style.left = "";
			el.style.top = "";
			return;
		}
		const put = (left: number, top: number) => {
			const { offsetWidth: w, offsetHeight: h } = el;
			el.style.left = `${between(left, EDGE, Math.max(EDGE, innerWidth - w - EDGE))}px`;
			el.style.top = `${between(top, EDGE, Math.max(EDGE, innerHeight - h - EDGE))}px`;
		};
		if (!beside) return put(x, y);
		let placed = false;
		const place = () => {
			if (session.hands.busy || el.contains(document.activeElement)) return;
			const picked = session.pickedBox();
			if (!picked) return;
			const at = el.getBoundingClientRect();
			const covers =
				at.left < picked[2] && at.right > picked[0] && at.top < picked[3] && at.bottom > picked[1];
			if (placed && !covers) return;
			placed = true;
			put(...besideOf(picked, at, roomOf(el)));
		};
		place();
		return session.onFrame(place);
	}, [session, box, beside, x, y, fixed, what]);
}

type Box = readonly [left: number, top: number, right: number, bottom: number];
type Rect = Pick<DOMRect, "left" | "top" | "right" | "bottom" | "height">;
interface Room {
	/** The tools, with what they have open under them; and the sliders. */
	hand: Rect | null;
	side: Rect | null;
	/** In the editor's own chrome: under the top row, above the bar's, and between the panels at the sides. */
	within?: { top: number; foot: number; panels: readonly Rect[] };
}

function roomOf(el: HTMLElement): Room {
	const mode = el.closest(".shapes-mode");
	const of = (name: string) => mode?.querySelector(name)?.getBoundingClientRect() ?? null;
	if (mode?.matches(".shapes-mode--desk")) {
		const all = (names: string) =>
			[...document.querySelectorAll(names)].map((one) => one.getBoundingClientRect());
		const [row] = all(".vp-dock--next .vp-row");
		const [top] = all(".workspace-chrome .floating-tools");
		const panels = all(".mode-panel, .workspace > .dock .card").filter(({ height }) => height > 0);
		return {
			hand: null,
			side: null,
			within: {
				top: (top?.bottom ?? 0) + GAP,
				foot: (row?.top ?? innerHeight) - GAP,
				panels,
			},
		};
	}
	return { hand: of(".shapes-hand"), side: of(".shapes-side") };
}

/** The tools with something open under them stand in the way from the side; without, only from above. */
const TALL = 200;

/** Where a card so large goes beside `picked`: to its right where there is room, else its left, else at the edge further off. */
export function besideOf(
	picked: Box,
	{ width, height }: { width: number; height: number },
	{ hand, side, within }: Room,
	page: readonly [number, number] = [innerWidth, innerHeight],
): [number, number] {
	const [l, t, r, b] = picked;
	const tall = hand !== null && hand.height > TALL;
	const walls = [side, tall ? hand : null, ...(within?.panels ?? [])].filter((one) => one !== null);
	const isLeft = (one: Rect) => one.left + one.right < page[0];
	const from = Math.max(EDGE, ...walls.filter(isLeft).map((one) => one.right + GAP));
	const to = Math.min(
		page[0] - EDGE,
		...walls.filter((one) => !isLeft(one)).map((one) => one.left - GAP),
	);
	let x = to - r > l - from ? to - width : from;
	if (r + GAP + width <= to) x = r + GAP;
	else if (l - GAP - width >= from) x = l - GAP - width;
	const under = hand && !tall && x < hand.right && x + width > hand.left;
	const top = under ? hand.bottom + GAP : (within?.top ?? EDGE);
	const foot = within?.foot ?? page[1] - EDGE;
	return [x, between((t + b - height) / 2, top, Math.max(top, foot - height))];
}

/** How much an arrow key changes a number by, and five times as much with Shift. */
const STEPS = { "": 0.5, "%": 5, "°": 5 } as const;

function NumberBox({ number, session }: { number: PickedNumber; session: ShapesSession }) {
	const { label, unit, value } = number;
	const [typed, setTyped] = useState<string | null>(null);
	const plain = `${Math.round(value * 100) / 100}`;
	const take = () => {
		const v = Number.parseFloat((typed ?? "").replace(",", "."));
		setTyped(null);
		if (Number.isFinite(v) && Math.abs(v - value) > 0.004) session.replace(number.set(v));
	};
	const key = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") e.currentTarget.blur();
		const way = { ArrowUp: 1, ArrowDown: -1 }[e.key];
		if (!way) return;
		e.preventDefault();
		session.replace(number.set(value + way * STEPS[unit] * (e.shiftKey ? 5 : 1)));
		setTyped(null);
	};
	return (
		<label>
			<span>{label}</span>
			<input
				inputMode="decimal"
				autoComplete="off"
				value={typed ?? `${plain}${unit}`}
				onFocus={(e) => {
					const field = e.currentTarget;
					setTyped(plain);
					requestAnimationFrame(() => field.select());
				}}
				onChange={(e) => setTyped(e.target.value)}
				onBlur={take}
				onKeyDown={key}
			/>
		</label>
	);
}

/** What can be done with what is picked. */
function Acts({ session, state }: { session: ShapesSession; state: ShapesState }) {
	const f = state.shapes[state.pick];
	const level = levelOf(state.at);
	const whole = level === "shape";
	const acts = [
		!whole &&
			level !== "dot" &&
			(["path", "wave", "rings"] as const).some((type) => type === f.type) &&
			([
				areSharp(f, state.at)
					? f.type === "rings"
						? "Rounded"
						: "Smooth"
					: f.type === "rings"
						? "Crease"
						: "Sharp",
				() => session.sharp(),
			] as const),
		f.type === "path" &&
			([
				f.closed ? "Open" : "Join ends",
				() => session.closed(!f.closed),
				f.pts.length < 3,
			] as const),
		f.type === "rings" && level !== "dot" && (["Add ring", () => session.addRing()] as const),
		whole && (["Duplicate", () => session.duplicate()] as const),
		whole && (["Mirror", () => session.mirror()] as const),
		["Delete", () => session.remove()] as const,
	];
	return (
		<div className="shapes-acts">
			{acts.map(
				(act) =>
					act && (
						<button
							key={act[0]}
							type="button"
							className="tb"
							disabled={state.making || act[2]}
							onClick={act[1]}
						>
							{act[0]}
						</button>
					),
			)}
		</div>
	);
}

const KINDS: readonly [OutlineKind, name: string, line: string][] = [
	["round", "Round", "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z"],
	["square", "Square", "M4.5 4.5h15v15h-15z"],
	["polygon", "Polygon", "M12 3.5l7.4 4.2v8.6L12 20.5l-7.4-4.2V7.7z"],
	["star", "Star", "M12 3l2.6 6 6.4.5-4.9 4.2 1.5 6.3-5.6-3.4L6.4 20l1.5-6.3L3 9.5 9.4 9z"],
	[
		"flower",
		"Flower",
		"M12 12c-4-3-2-8 0-8s4 5 0 8c3-4 8-2 8 0s-5 4-8 0c4 3 2 8 0 8s-4-5 0-8c-3 4-8 2-8 0s5-4 8 0z",
	],
	[
		"leaf",
		"Leaf",
		"M12 2.5c5 4 6.5 8 5.5 12-.7 3-3 5.5-5.5 7-2.5-1.5-4.8-4-5.5-7-1-4 .5-8 5.5-12z",
	],
	[
		"heart",
		"Heart",
		"M12 20.5C6 16 3.5 12.5 3.5 9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 3.5-2.5 7-8.5 11.5z",
	],
	["own", "Your own", "M4 15C3 9 8 3 12 6s8 0 8 5-4 4-6 7-9 3-10-3z"],
];
/** The kinds that have a number of points, and how many each starts with. */
const POINTS: Partial<Record<OutlineKind, number>> = { polygon: 6, star: 5, flower: 6 };

function RingOutline({
	session,
	state,
	f,
	ring,
}: {
	session: ShapesSession;
	state: ShapesState;
	f: RingsShape;
	ring: number;
}) {
	const { at } = state;
	const o = f.rings[ring].o ?? { kind: "round" as const };
	const count = POINTS[o.kind];
	const n = o.points ?? count ?? 0;
	const set = (next: typeof o, done = true) => {
		const shape = withOutline(f, at.parts, () => next);
		if (done) session.replace(shape, { parts: at.parts, dots: [] });
		else session.show((s) => s.put(shape));
	};
	return (
		<>
			<OutlineDrawing session={session} state={state} f={f} ring={ring} />
			<div className="shapes-outlines" role="radiogroup" aria-label="Outline">
				{KINDS.map(([kind, name, line]) => (
					<button
						key={kind}
						type="button"
						role="radio"
						aria-checked={kind === o.kind}
						aria-label={name}
						title={name}
						className={cx(kind === o.kind && "on")}
						onClick={() => set(outlineAs(o, kind))}
					>
						<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
							<path d={line} />
						</svg>
					</button>
				))}
			</div>
			{count !== undefined && (
				<label className="shapes-number">
					<span className="shapes-name">Points</span>
					<small>{n}</small>
					<input
						type="range"
						min={3}
						max={16}
						value={n}
						onChange={(e) => set({ ...o, points: Number(e.target.value) }, false)}
						onPointerUp={() => session.settle()}
						onPointerCancel={() => session.settle()}
						onKeyUp={() => session.settle()}
					/>
				</label>
			)}
			<div className="shapes-acts">
				<button
					type="button"
					className="tb"
					disabled={at.dots.length === 0}
					onClick={() => session.sharp()}
				>
					{at.dots.length > 0 && areSharp(f, at) ? "Smooth" : "Sharp"}
				</button>
				<button
					type="button"
					className="tb"
					disabled={at.dots.length === 0}
					onClick={() => session.remove()}
				>
					Remove
				</button>
				<button
					type="button"
					className="tb"
					title="Give every ring this outline"
					onClick={() =>
						session.replace(
							withOutline(
								f,
								f.rings.map((_, i) => i),
								() => o,
							),
						)
					}
				>
					All rings
				</button>
			</div>
		</>
	);
}

/** What a hand holds of the drawing: a grip, or a corner of a box drawn round some of its points. */
type Held = {
	id: number;
	from: [number, number];
	to: [number, number];
	far: boolean;
	more: boolean;
	view: OutlineView;
	was: RingsShape;
	/** Null for the box. */
	grip: PlacedGrip | null;
	/** What a press let go where it was leaves picked. */
	taps: readonly number[] | null;
};
/** How far a press goes before it is a drag, in pixels. */
const SLOP = 4;

function OutlineDrawing({
	session,
	state,
	f,
	ring,
}: {
	session: ShapesSession;
	state: ShapesState;
	f: RingsShape;
	ring: number;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const held = useRef<Held | null>(null);
	const [size, setSize] = useState(0);
	const [box, setBox] = useState<Held | null>(null);
	const { dots } = state.at;
	useLayoutEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const sized = new ResizeObserver(() => setSize(el.clientWidth));
		sized.observe(el);
		setSize(el.clientWidth);
		return () => sized.disconnect();
	}, []);
	// Whenever it is given again: with the gizmo's colours too.
	useEffect(() => {
		if (canvas.current && size > 0)
			drawOutline(
				canvas.current,
				outlineView(f, ring, size, held.current?.view.zoom),
				dots,
				box && { from: box.from, to: box.to },
			);
	});
	const place = (e: PointerEvent): [number, number] => {
		const { left = 0, top = 0 } = canvas.current?.getBoundingClientRect() ?? {};
		return [e.clientX - left, e.clientY - top];
	};
	const down = (e: PointerEvent<HTMLCanvasElement>) => {
		if (held.current || e.button !== 0) return;
		const view = outlineView(f, ring, size);
		const at = place(e);
		const more = e.shiftKey || e.ctrlKey || e.metaKey || state.several;
		const pressed = outlinePress(view, ...at, e.pointerType !== "mouse");
		e.currentTarget.setPointerCapture(e.pointerId);
		const base = { id: e.pointerId, from: at, to: at, far: false, more, view, was: f };
		if (!pressed) {
			held.current = { ...base, grip: null, taps: null };
			return;
		}
		let { was } = base;
		let grip: PlacedGrip;
		let taps: readonly number[] | null = null;
		if ("round" in pressed) {
			if (view.grips.filter(({ k }) => k === "dot").length >= DOTS_MOST)
				return session.say(`${DOTS_MOST} points is the most.`);
			// A point more, and that is what is held.
			const { shape, dot } = dotAdded(f, ring, pressed.round);
			was = shape as RingsShape;
			grip = { k: "dot", i: dot, at };
			session.show((s) => {
				s.put(shape);
				s.pickParts({ parts: [ring], dots: [dot] });
			});
		} else {
			grip = pressed.grip;
			if (grip.k === "dot") {
				const mark = { k: "dot" as const, i: ring, j: grip.i };
				taps = tapMark(state.at, mark, more).dots;
				if (!dots.includes(grip.i))
					session.pickParts({ parts: [ring], dots: more ? joined(dots, [grip.i]) : [grip.i] });
			}
		}
		held.current = { ...base, was, grip, taps };
	};
	const move = (e: PointerEvent) => {
		const now = held.current;
		if (now?.id !== e.pointerId) return;
		now.to = place(e);
		now.far ||= Math.hypot(now.to[0] - now.from[0], now.to[1] - now.from[1]) >= SLOP;
		if (!now.far) return;
		if (!now.grip) return setBox({ ...now });
		const { softly, reach, at } = session.getState();
		const shape = outlineDragged(now.was, at, now.view, now.grip, now.from, now.to, {
			reach: softly ? reach : 0,
			snap: session.snaps(e.shiftKey),
		});
		session.show((s) => s.put(shape));
	};
	const up = (e: PointerEvent) => {
		const now = held.current;
		if (now?.id !== e.pointerId) return;
		held.current = null;
		setBox(null);
		// The device took it away: as if it never happened.
		if (e.type === "pointercancel") return session.revert();
		if (!now.grip) {
			const some = now.far ? dotsInside(now.view, now.from, now.to) : [];
			session.pickParts({ parts: [ring], dots: now.more ? joined(dots, some) : some });
		} else if (!now.far && now.taps) session.pickParts({ parts: [ring], dots: now.taps });
		session.settle();
	};
	return (
		<canvas
			ref={canvas}
			className="shapes-outline"
			aria-label="The ring from above. Drag its points, press its line to add one, or drag a box round several."
			onPointerDown={down}
			onPointerMove={move}
			onPointerUp={up}
			onPointerCancel={up}
		/>
	);
}

/** Lines of the grid are so many studs apart, further where they would be too close. */
const GRID = [1, 4, 16, 64, 256];
const GRID_LEAST = 14;

function drawOutline(
	el: HTMLCanvasElement,
	{ size, zoom, middle, line, box, grips }: OutlineView,
	picked: readonly number[],
	round: { from: readonly number[]; to: readonly number[] } | null,
): void {
	const pen = el.getContext("2d");
	if (!pen) return;
	const ratio = Math.min(devicePixelRatio || 1, 3);
	const dots = Math.round(size * ratio);
	if (el.width !== dots) el.width = el.height = dots;
	pen.setTransform(ratio, 0, 0, ratio, 0, 0);
	pen.clearRect(0, 0, size, size);
	const { first, second, selection } = shownGizmos();
	const [own, one, side] = [gizmoCss(first), gizmoCss(second), gizmoCss(selection)];
	const every = (GRID.find((n) => n * zoom >= GRID_LEAST) ?? 256) * zoom;
	pen.strokeStyle = "rgb(255 255 255 / 0.08)";
	pen.lineWidth = 1;
	pen.beginPath();
	for (let i = -Math.ceil(size / every); i * every <= size; i++) {
		pen.moveTo(middle[0] + i * every, 0);
		pen.lineTo(middle[0] + i * every, size);
		pen.moveTo(0, middle[1] + i * every);
		pen.lineTo(size, middle[1] + i * every);
	}
	pen.stroke();
	pen.beginPath();
	for (const [x, y] of line) pen.lineTo(x, y);
	pen.closePath();
	pen.fillStyle = "rgb(143 185 214 / 0.2)";
	pen.fill();
	pen.lineWidth = 2;
	pen.strokeStyle = side;
	pen.stroke();
	const [l, t, r, b] = box;
	pen.lineWidth = 1.3;
	pen.strokeRect(l, t, r - l, b - t);
	const turn = grips.find(({ k }) => k === "turn");
	if (turn) {
		pen.beginPath();
		pen.moveTo(middle[0], t);
		pen.lineTo(...turn.at);
		pen.stroke();
	}
	for (const grip of grips) {
		const [x, y] = grip.at;
		const mine = grip.k === "dot";
		const special = grip.k === "inner" || grip.k === "corner";
		pen.beginPath();
		if (grip.sharp) pen.rect(x - 5, y - 5, 10, 10);
		else pen.arc(x, y, mine ? 5.5 : special ? 6.5 : 5, 0, 7);
		const plain = mine ? own : special ? one : "#1b1e24";
		pen.fillStyle = mine && picked.includes(grip.i) ? "#fff" : plain;
		pen.fill();
		pen.lineWidth = 2.4;
		pen.strokeStyle = mine || special ? "#0b0d11" : side;
		pen.stroke();
	}
	if (!round) return;
	const [[a, c], [d, e]] = [round.from, round.to];
	pen.setLineDash([5, 4]);
	pen.lineWidth = 1.5;
	pen.strokeStyle = "rgb(207 230 255)";
	pen.strokeRect(Math.min(a, d), Math.min(c, e), Math.abs(d - a), Math.abs(e - c));
	pen.setLineDash([]);
}
