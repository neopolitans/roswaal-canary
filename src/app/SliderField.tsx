/**
 * A number in Properties that is its own slider: the field fills from the
 * left as far as the value is through its range (see `sliderRange.ts`), a
 * drag sideways scrubs it, and a click or a tap without a drag types over it
 * in Properties' own field.
 *
 * A drag is written once, when it ends: the place is a file the host rewrites
 * and the view reads again, so the value is shown in the field, and in a
 * readout over the panel for a finger, while it moves. Each drag, typed value
 * and run of arrow-key presses is one change to undo.
 *
 * The place editor's modes have the same field for their sizes, where nothing
 * is written: `onLive` hears each value of a drag, and `said` puts its unit to
 * it. Upright (`up`) it is the field stood on its end: filled from the foot,
 * its number at the head, and a drag up makes it more.
 *
 * How the drag moves the value is in `scrub.ts`.
 */

import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";
import {
	fineWords,
	gestureOf,
	keyAction,
	nudged,
	readoutBy,
	readoutTop,
	refusesTouchMove,
	restText,
	type Scrub,
	scrubStep,
	startScrub,
} from "./scrub.js";
import { fillOf, nudgeStep, type SliderRange } from "./sliderRange.js";

/** How a change was made, for its undo: a drag, or one of a run of key presses. */
export type SlideHow = "drag" | "keys";

/** A touch screen, where every pointer is refined by distance, as a finger is. */
const TOUCH_LAYOUT = "(hover: none) and (pointer: coarse)";

/** What a field stands in that scrolls, and that its readout is laid over. */
const PANELS = ".card, .drawer, .place-properties";

let held = false;

/**
 * Whether a slider field is being pressed: a row in Properties that can be
 * dragged onto a graph refuses the drag then, so scrubbing never moves a row.
 */
export function sliderHeld(): boolean {
	return held;
}

/** Where a pointer is along the field and across it. */
const alongOf = (e: { clientX: number; clientY: number }, up: boolean): [number, number] =>
	up ? [-e.clientY, e.clientX] : [e.clientX, e.clientY];

interface Drag {
	id: number;
	x0: number;
	y0: number;
	lastX: number;
	moved: boolean;
	scrub: Scrub;
	value: number;
}

export interface Readout {
	value: string;
	fine: string;
	left: number;
	top: number;
}

/** Heard as a readout comes and goes: what else is said at the hand waits for it. */
const readers = new Set<() => void>();
let reading = 0;
const read = (by: 1 | -1) => {
	reading += by;
	for (const heard of readers) heard();
};
/** Whether one is over the page now. */
export const useSliderRead = (): boolean =>
	useSyncExternalStore(
		(heard) => {
			readers.add(heard);
			return () => readers.delete(heard);
		},
		() => reading > 0,
	);

/** The value over the page while a finger is on what it drags. */
export function SliderReadout({
	label,
	at,
	box,
}: {
	label: string;
	at: Readout;
	box?: React.RefObject<HTMLDivElement | null>;
}) {
	useLayoutEffect(() => {
		read(1);
		return () => read(-1);
	}, []);
	return createPortal(
		<div ref={box} className="num-readout" style={{ left: at.left, top: at.top }} aria-hidden>
			<span className="num-readout-name">{label}</span>
			<span className="num-readout-value">{at.value}</span>
			<span className="num-readout-fine">{at.fine}</span>
		</div>,
		document.body,
	);
}

export function SliderField({
	label,
	range,
	value,
	text,
	whole,
	focus,
	begin,
	commit,
	onType,
	up = false,
	glyph,
	disabled = false,
	long = 0,
	keys,
	said,
	onLive,
}: {
	label: string;
	range: SliderRange;
	/** The value in the place. */
	value: number;
	/** The value as Properties shows it. */
	text: string;
	/** A whole-number property. */
	whole: boolean;
	/** Takes the focus when shown: back from typing over it. */
	focus?: boolean;
	begin: () => Promise<boolean>;
	commit: (value: number, how: SlideHow) => Promise<void>;
	/** Types over the value in Properties' own field. */
	onType: () => void;
	/** Stood on its end. */
	up?: boolean;
	/** What it is, at the foot of one that stands: it has no room for its name. */
	glyph?: IconName;
	disabled?: boolean;
	/** The least a drag over the whole range takes, in pixels, where the field is short. */
	long?: number;
	/** The keys that change it, for its hint. */
	keys?: string;
	/** The value in words, to so many decimals while it is dragged. */
	said?: (value: number, decimals?: number) => string;
	/** Hears each value of a drag as it moves. `commit` then has every drag, one taken away as it began. */
	onLive?: (value: number) => void;
}) {
	const field = useRef<HTMLDivElement>(null);
	const readoutBox = useRef<HTMLDivElement>(null);
	/** A value shown in place of the place's while it is dragged or being written. */
	const [local, setLocal] = useState<number | null>(null);
	/** While dragging: the decimals shown, and the word Shift or Ctrl puts at the start. */
	const [live, setLive] = useState<{ decimals: number; mode: string } | null>(null);
	const [readout, setReadout] = useState<Readout | null>(null);
	const drag = useRef<Drag | null>(null);
	const justDragged = useRef(false);
	/** The value still to be written, and whether a write is under way. */
	const wanted = useRef<{ value: number; how: SlideHow } | null>(null);
	const writing = useRef(false);
	const allowed = useRef<Promise<boolean> | null>(null);

	useEffect(() => {
		if (focus) field.current?.focus({ preventScroll: true });
	}, [focus]);

	// Let go of the hold if the field goes while pressed.
	useEffect(
		() => () => {
			if (drag.current) held = false;
		},
		[],
	);

	// A finger's sideways move is the field's, not the panel's scroll, which
	// would cancel the pointer mid-drag. Not passive, as React's own would be.
	useEffect(() => {
		const el = field.current;
		if (!el) return;
		const keep = (e: TouchEvent) => {
			const d = drag.current;
			const touch = e.changedTouches[0];
			if (!d || !touch || !e.cancelable) return;
			const [x, y] = alongOf(touch, up);
			if (refusesTouchMove(x - d.x0, y - d.y0, d.moved)) e.preventDefault();
		};
		el.addEventListener("touchmove", keep, { passive: false });
		return () => el.removeEventListener("touchmove", keep);
	}, [up]);

	/** Asks once whether the place may be changed; a refusal asks again next time. */
	const mayChange = useCallback(() => {
		allowed.current ??= begin().then((yes) => {
			if (!yes) allowed.current = null;
			return yes;
		});
		return allowed.current;
	}, [begin]);

	/**
	 * Writes the latest value wanted, one write at a time: key presses made
	 * while one is written are written together after it, as one value.
	 */
	const write = useCallback(
		async (to: number, how: SlideHow) => {
			wanted.current = { value: to, how };
			if (writing.current) return;
			writing.current = true;
			try {
				if (!(await mayChange())) return;
				let done: number | null = null;
				while (wanted.current && wanted.current.value !== done) {
					const next = wanted.current;
					await commit(next.value, next.how);
					done = next.value;
				}
			} finally {
				wanted.current = null;
				writing.current = false;
				// A drag begun meanwhile shows its own value.
				if (!drag.current) setLocal(null);
			}
		},
		[commit, mayChange],
	);

	const shown = local ?? value;
	const over = shown > range.max;
	const past = over || shown < range.min;
	const fill = fillOf(range, shown);
	const dragged = (v: number, decimals: number) => said?.(v, decimals) ?? v.toFixed(decimals);
	const words = live
		? dragged(shown, live.decimals)
		: local !== null
			? (said?.(local) ?? restText(range, local))
			: text;

	const end = () => {
		const d = drag.current;
		drag.current = null;
		held = false;
		document.documentElement.style.cursor = "";
		setLive(null);
		setReadout(null);
		return d;
	};

	const placeReadout = (y: number, valueText: string, speed: number) => {
		const el = field.current;
		if (!el) return;
		const height = readoutBox.current?.offsetHeight || 80;
		const width = readoutBox.current?.offsetWidth || 150;
		const panel = el.closest(PANELS)?.getBoundingClientRect();
		const at = panel
			? { left: panel.left + panel.width / 2, top: readoutTop(panel, y, height) }
			: readoutBy(el.getBoundingClientRect(), { width, height }, up, window.innerWidth);
		setReadout({ value: valueText, fine: fineWords(speed), ...at });
	};

	const nudge = (by: number) => {
		const from = local ?? value;
		const to = nudged(range, from, by, whole);
		if (to === from) return;
		setLocal(to);
		void write(to, "keys");
	};

	return (
		<>
			<div
				ref={field}
				className={cx(
					"num-field",
					up && "num-field-up",
					disabled && "num-field-off",
					fill <= 0 && "num-field-empty",
					fill >= 1 && "num-field-full",
					// Its number is at the head: the fill's edge is not drawn through it.
					up && fill > 0.8 && "num-field-crossed",
					over && "num-field-over",
					live && "num-field-dragging",
				)}
				style={{ "--num-f": String(fill) } as React.CSSProperties}
				tabIndex={disabled ? -1 : 0}
				role="slider"
				aria-orientation={up ? "vertical" : undefined}
				aria-disabled={disabled || undefined}
				data-name={glyph && label}
				draggable={false}
				aria-label={label}
				aria-valuemin={range.min}
				aria-valuemax={range.max}
				aria-valuenow={shown}
				aria-valuetext={words}
				title={
					past
						? `${label}: ${words}, past the usual ${range.min} to ${range.max}`
						: `${label}: ${said?.(range.min) ?? range.min} to ${said?.(range.max) ?? range.max}. Drag, or click to type${keys ? ` (${keys})` : "."}`
				}
				onDragStart={(e) => e.preventDefault()}
				onContextMenu={(e) => {
					// A finger held still before it scrubs is not asking for a menu.
					if (drag.current) e.preventDefault();
				}}
				onPointerDown={(e) => {
					if (e.button !== 0 || (e.target as Element).closest(".num-field-step")) return;
					if (disabled || drag.current) return;
					const el = e.currentTarget;
					const r = el.getBoundingClientRect();
					const finger = e.pointerType !== "mouse" || matchMedia(TOUCH_LAYOUT).matches;
					const from = local ?? value;
					const [x, y] = alongOf(e, up);
					drag.current = {
						id: e.pointerId,
						x0: x,
						y0: y,
						lastX: x,
						moved: false,
						scrub: startScrub(
							range,
							from,
							up
								? { width: Math.max(long, r.height), trackY: r.left + r.width / 2 }
								: { width: Math.max(long, r.width), trackY: r.top + r.height / 2 },
							finger,
							whole,
						),
						value: from,
					};
					held = true;
					justDragged.current = false;
					if (e.pointerType === "mouse") {
						// No text selection, and the keys are the field's.
						e.preventDefault();
						el.focus({ preventScroll: true });
					}
					try {
						el.setPointerCapture(e.pointerId);
					} catch {
						// A pointer the page no longer has: the drag ends with it.
					}
				}}
				onPointerMove={(e) => {
					const d = drag.current;
					if (!d || e.pointerId !== d.id) return;
					const [x, y] = alongOf(e, up);
					if (!d.moved) {
						// In no panel there is nothing to scroll: a hand that sets off askew is still heard.
						const scrolls = e.currentTarget.closest(PANELS) !== null;
						const gesture = gestureOf(x - d.x0, scrolls ? y - d.y0 : 0, d.scrub.finger);
						if (gesture === "wait") return;
						if (gesture === "scroll") {
							// Set off up or down: the panel's scroll, which the field leaves alone.
							end();
							return;
						}
						d.moved = true;
						d.lastX = x;
						if (!d.scrub.finger)
							document.documentElement.style.cursor = up ? "ns-resize" : "ew-resize";
					}
					const dx = x - d.lastX;
					d.lastX = x;
					const step = scrubStep(d.scrub, range, {
						dx,
						y,
						shift: e.shiftKey,
						ctrl: e.ctrlKey || e.metaKey,
					});
					d.scrub.raw = step.raw;
					if (step.value !== d.value) onLive?.(step.value);
					d.value = step.value;
					setLocal(step.value);
					setLive({ decimals: step.decimals, mode: step.mode });
					if (d.scrub.finger)
						placeReadout(e.clientY, dragged(step.value, step.decimals), step.speed);
				}}
				onPointerUp={(e) => {
					const d = drag.current;
					if (!d || e.pointerId !== d.id) return;
					end();
					justDragged.current = d.moved;
					if (!d.moved) {
						if (!writing.current) setLocal(null);
						return;
					}
					if (d.value === d.scrub.start && !onLive) {
						if (!writing.current) setLocal(null);
						return;
					}
					// Asked here, the first time, rather than under a moving finger.
					void write(d.value, "drag");
				}}
				onPointerCancel={() => {
					// The browser took the gesture, a scroll: the value goes back.
					if (drag.current?.moved && !writing.current) setLocal(null);
					const d = end();
					if (d?.moved && onLive) void write(d.scrub.start, "drag");
				}}
				onClick={(e) => {
					if ((e.target as Element).closest(".num-field-step")) return;
					if (justDragged.current) {
						justDragged.current = false;
						return;
					}
					if (!disabled) onType();
				}}
				onKeyDown={(e) => {
					const act = keyAction(e.key, e.shiftKey, range, local ?? value);
					if (!act || disabled) return;
					if (act === "type") onType();
					else nudge(act.by);
					// The keys are the field's, not the view's camera or the graph's.
					e.preventDefault();
					e.stopPropagation();
				}}
			>
				<span className="num-field-fill" />
				{over && <span className="num-field-past" />}
				{live?.mode && <span className="num-field-mode">{live.mode}</span>}
				{glyph && <Icon name={glyph} size={18} />}
				<span className="num-field-text">{words}</span>
				{(["down", "up"] as const).map((way) => (
					<button
						key={way}
						type="button"
						className={`num-field-step num-field-step-${way}`}
						tabIndex={-1}
						aria-hidden
						draggable={false}
						onPointerDown={(e) => e.stopPropagation()}
						onClick={(e) => {
							e.stopPropagation();
							const by = nudgeStep(range, local ?? value) * (e.shiftKey ? 0.1 : 1);
							nudge(way === "up" ? by : -by);
						}}
					>
						<Icon name="chevron" size={12} rotate={(way === "up" ? -90 : 90) - (up ? 90 : 0)} />
					</button>
				))}
			</div>
			{readout && <SliderReadout label={label} at={readout} box={readoutBox} />}
		</>
	);
}
