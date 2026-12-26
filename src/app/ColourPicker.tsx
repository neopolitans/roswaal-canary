/**
 * Roswaal's own colour picker: a square of saturation and value, a hue strip,
 * the three numbers, hex, and the colours picked lately.
 *
 * ## Why not the browser's
 *
 * iPadOS Safari's system colour picker closed Safari outright when the input
 * that opened it was disabled or replaced while it was open, which a write
 * from Properties does (rc.23, 22 Dec 2026). A picker of our own is drawn in
 * the page, so nothing outside the page can be left pointing at it.
 *
 * ## What it does
 *
 * Nothing is written while it is open. Dragging, typing and the recent
 * colours change what it shows; **Done** or `Enter` hands the colour to
 * `onCommit` once, and `Esc`, Cancel or a press outside hands nothing to
 * `onCancel`, as the value pickers in Properties close. Whichever comes first
 * is the only one heard.
 *
 * Its look is theme.css's alone: the colours it shows reach the stylesheet
 * as custom properties (`--pick-hue`, `--pick-x`, `--pick-y`, `--pick-new`,
 * `--pick-old`), so a restyle never touches this file.
 */

import {
	type KeyboardEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import {
	addRecent,
	byte,
	channelOfText,
	type Hsv,
	hexOfRgb,
	hsvToRgb,
	type Rgb,
	rgbOfHexText,
	rgbToHsv,
	sameRgb,
} from "./colourMath.js";
import { Icon } from "./icons.jsx";
import { LAYER } from "./layers.js";

export interface ColourPickerProps {
	/** The colour it opens on: three numbers from 0 to 255. */
	value: readonly number[];
	/** Each colour it shows on the way to Done, for a picture that follows it: nothing is picked yet. */
	onChange?: (rgb: Rgb) => void;
	/** Done: the colour picked, once. */
	onCommit: (rgb: Rgb) => void;
	/** Cancelled: nothing picked. */
	onCancel: () => void;
	/** What is being picked, for its heading and screen readers: "Color". */
	label?: string;
	/** What opened it, to stand beside; centred in the window without one. */
	anchor?: HTMLElement | null;
}

/** What the picker shows: the colour, and where it sits in the square and strip. */
export interface PickState {
	rgb: Rgb;
	hsv: Hsv;
}

export const pickStateOf = (value: readonly number[]): PickState => {
	const rgb: Rgb = [byte(value[0] ?? 0), byte(value[1] ?? 0), byte(value[2] ?? 0)];
	return { rgb, hsv: rgbToHsv(rgb) };
};

/** Dragged to a place in the square or strip. */
export function pickedHsv(state: PickState, hsv: Partial<Hsv>): PickState {
	const next = { ...state.hsv, ...hsv };
	return { rgb: hsvToRgb(next), hsv: next };
}

/** A colour given whole: typed as hex, or a recent one. The hue stays put for a grey. */
export function pickedRgb(state: PickState, rgb: readonly number[]): PickState {
	const next: Rgb = [byte(rgb[0]), byte(rgb[1]), byte(rgb[2])];
	return { rgb: next, hsv: rgbToHsv(next, state.hsv) };
}

/** One of the three numbers typed; the same state for text that is not 0 to 255. */
export function typedChannel(state: PickState, channel: 0 | 1 | 2, text: string): PickState {
	const n = channelOfText(text);
	if (n === null) return state;
	const rgb: Rgb = [...state.rgb];
	rgb[channel] = n;
	return pickedRgb(state, rgb);
}

/** Hex typed; the same state for text that is not a colour yet. */
export function typedHex(state: PickState, text: string): PickState {
	const rgb = rgbOfHexText(text);
	return rgb ? pickedRgb(state, rgb) : state;
}

/**
 * Done and cancel as one door: whichever is called first is heard, and
 * nothing after it. A press outside that lands as Done is pressed, or a
 * second Enter, does not write twice.
 */
export function closeOnce(onCommit: (rgb: Rgb) => void, onCancel: () => void) {
	let shut = false;
	return {
		commit(rgb: Rgb) {
			if (shut) return;
			shut = true;
			onCommit(rgb);
		},
		cancel() {
			if (shut) return;
			shut = true;
			onCancel();
		},
		get closed() {
			return shut;
		},
	};
}

const RECENT_KEY = "roswaal.recentColours";

/** The colours picked lately, newest first, from this browser. */
export function readRecentColours(): Rgb[] {
	try {
		const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
		if (!Array.isArray(raw)) return [];
		return raw
			.filter(
				(c): c is number[] =>
					Array.isArray(c) && c.length === 3 && c.every((n) => Number.isInteger(n)),
			)
			.map((c) => [byte(c[0]), byte(c[1]), byte(c[2])] as Rgb);
	} catch {
		return [];
	}
}

function keepRecentColour(rgb: Rgb) {
	try {
		localStorage.setItem(RECENT_KEY, JSON.stringify(addRecent(readRecentColours(), rgb)));
	} catch {
		// Private browsing or a full store: the colour is still picked.
	}
}

const CHANNELS = ["Red", "Green", "Blue"] as const;

/** Where a pointer is across a box, 0 to 1 each way. */
function fractionIn(box: HTMLElement, e: { clientX: number; clientY: number }) {
	const r = box.getBoundingClientRect();
	const x = r.width > 0 ? (e.clientX - r.left) / r.width : 0;
	const y = r.height > 0 ? (e.clientY - r.top) / r.height : 0;
	return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

/**
 * What the picker stands beside: `anchor`'s box, but reaching left to the
 * panel it is in (the outermost fixed ancestor), so a picker opened beside
 * a Properties row stands clear of the Properties panel rather than over
 * its edge (22 Dec 2026).
 */
function besideFrom(anchor: HTMLElement): {
	left: number;
	right: number;
	top: number;
	bottom: number;
} {
	const own = anchor.getBoundingClientRect();
	let host: Element | null = null;
	for (let at = anchor.parentElement; at && at !== document.body; at = at.parentElement)
		if (getComputedStyle(at).position === "fixed") host = at;
	if (!host) return own;
	const box = host.getBoundingClientRect();
	return { left: Math.min(own.left, box.left), right: own.right, top: own.top, bottom: own.bottom };
}

/**
 * Where the panel stands: under what opened it, else above, else beside it
 * to the left or right; always inside the window.
 */
export function placeBeside(
	anchor: { left: number; right: number; top: number; bottom: number },
	panel: { width: number; height: number },
	view: { width: number; height: number },
) {
	const gap = 6;
	const margin = 8;
	const clamp = (n: number, size: number, room: number) =>
		Math.min(Math.max(margin, n), Math.max(margin, room - size - margin));
	const below = anchor.bottom + gap;
	const above = anchor.top - gap - panel.height;
	if (below + panel.height <= view.height - margin)
		return { left: clamp(anchor.left, panel.width, view.width), top: below };
	if (above >= margin) return { left: clamp(anchor.left, panel.width, view.width), top: above };
	// Neither: beside it, level with it, so the row it opened from stays in sight.
	const leftOf = anchor.left - gap - panel.width;
	const left = leftOf >= margin ? leftOf : clamp(anchor.right + gap, panel.width, view.width);
	const top = clamp((anchor.top + anchor.bottom - panel.height) / 2, panel.height, view.height);
	return { left, top };
}

/**
 * The picker's contents, without the window it opens in: drawn by itself in
 * the tests, which have no page to open a portal on.
 */
export function ColourPickerPanel({
	value,
	label,
	state,
	recent,
	onChange,
	onDone,
	onCancel,
}: {
	value: readonly number[];
	label?: string;
	state: PickState;
	recent: readonly Rgb[];
	onChange: (next: PickState) => void;
	onDone: () => void;
	onCancel: () => void;
}) {
	const what = label ?? "Colour";
	const area = useRef<HTMLDivElement>(null);
	const strip = useRef<HTMLDivElement>(null);
	// A field being typed in shows what is typed, not the colour it makes.
	const [draft, setDraft] = useState<{ field: string; text: string } | null>(null);
	const { rgb, hsv } = state;
	const hex = hexOfRgb(rgb);
	const was = pickStateOf(value).rgb;

	const dragArea = (e: { clientX: number; clientY: number }) => {
		if (!area.current) return;
		const { x, y } = fractionIn(area.current, e);
		onChange(pickedHsv(state, { s: x, v: 1 - y }));
	};
	const dragStrip = (e: { clientX: number; clientY: number }) => {
		if (!strip.current) return;
		onChange(pickedHsv(state, { h: fractionIn(strip.current, e).x * 360 }));
	};
	const press =
		(drag: (e: PointerEvent<HTMLDivElement>) => void) => (e: PointerEvent<HTMLDivElement>) => {
			if (e.button !== 0) return;
			e.preventDefault();
			e.currentTarget.focus();
			e.currentTarget.setPointerCapture?.(e.pointerId);
			drag(e);
		};
	const move =
		(drag: (e: PointerEvent<HTMLDivElement>) => void) => (e: PointerEvent<HTMLDivElement>) => {
			if (e.currentTarget.hasPointerCapture?.(e.pointerId)) drag(e);
		};

	const areaKeys = (e: KeyboardEvent<HTMLDivElement>) => {
		const step = e.shiftKey ? 0.1 : 0.01;
		const dx = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
		const dy = e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
		if (dx === 0 && dy === 0) return;
		e.preventDefault();
		onChange(
			pickedHsv(state, {
				s: Math.min(1, Math.max(0, hsv.s + dx)),
				v: Math.min(1, Math.max(0, hsv.v + dy)),
			}),
		);
	};
	const stripKeys = (e: KeyboardEvent<HTMLDivElement>) => {
		const step = e.shiftKey ? 10 : 1;
		const d =
			e.key === "ArrowRight" || e.key === "ArrowUp"
				? step
				: e.key === "ArrowLeft" || e.key === "ArrowDown"
					? -step
					: 0;
		if (d === 0) return;
		e.preventDefault();
		onChange(pickedHsv(state, { h: Math.min(360, Math.max(0, hsv.h + d)) }));
	};

	const field = (name: string, shown: string, take: (text: string) => PickState) => ({
		value: draft?.field === name ? draft.text : shown,
		onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
			const text = e.currentTarget.value;
			setDraft({ field: name, text });
			onChange(take(text));
		},
		onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
		onBlur: () => setDraft(null),
	});

	const pct = (n: number) => `${Math.round(n * 100)}%`;
	return (
		<div
			className="colour-picker"
			role="dialog"
			aria-modal="true"
			aria-label={`Pick ${what}`}
			style={
				{
					"--pick-hue": `hsl(${hsv.h} 100% 50%)`,
					"--pick-x": hsv.s,
					"--pick-y": 1 - hsv.v,
					"--pick-h": hsv.h / 360,
					"--pick-new": hex,
					"--pick-old": hexOfRgb(was),
				} as React.CSSProperties
			}
			onKeyDown={(e) => {
				if (e.key === "Escape") {
					e.preventDefault();
					e.stopPropagation();
					onCancel();
				} else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
					e.preventDefault();
					e.stopPropagation();
					onDone();
				}
			}}
		>
			<div className="colour-picker-head">
				<strong className="colour-picker-title">{what}</strong>
				<button
					type="button"
					className="tb icon-only colour-picker-close"
					title="Cancel (Esc)"
					aria-label="Cancel"
					onClick={onCancel}
				>
					<Icon name="close" size={14} />
				</button>
			</div>

			<div
				ref={area}
				className="colour-picker-area"
				role="slider"
				tabIndex={0}
				aria-label="Saturation and brightness"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(hsv.s * 100)}
				aria-valuetext={`Saturation ${pct(hsv.s)}, brightness ${pct(hsv.v)}`}
				onPointerDown={press(dragArea)}
				onPointerMove={move(dragArea)}
				onKeyDown={areaKeys}
			>
				<span className="colour-picker-thumb" aria-hidden="true" />
			</div>

			<div
				ref={strip}
				className="colour-picker-hue"
				role="slider"
				tabIndex={0}
				aria-label="Hue"
				aria-valuemin={0}
				aria-valuemax={360}
				aria-valuenow={Math.round(hsv.h)}
				aria-valuetext={`Hue ${Math.round(hsv.h)}°`}
				onPointerDown={press(dragStrip)}
				onPointerMove={move(dragStrip)}
				onKeyDown={stripKeys}
			>
				<span className="colour-picker-thumb" aria-hidden="true" />
			</div>

			<div className="colour-picker-values">
				<span className="colour-picker-compare">
					<button
						type="button"
						className="colour-picker-was"
						title={`Back to ${was.join(", ")}`}
						aria-label={`Back to ${was.join(", ")}`}
						onClick={() => onChange(pickedRgb(state, was))}
					/>
					<span className="colour-picker-now" aria-hidden="true" />
				</span>
				{CHANNELS.map((name, i) => (
					<label key={name} className="colour-picker-field">
						<span aria-hidden="true">{name[0]}</span>
						<input
							className="tb"
							inputMode="numeric"
							spellCheck={false}
							aria-label={name}
							{...field(name, String(rgb[i]), (text) => typedChannel(state, i as 0 | 1 | 2, text))}
						/>
					</label>
				))}
				<label className="colour-picker-field colour-picker-hex">
					<span aria-hidden="true">#</span>
					<input
						className="tb"
						spellCheck={false}
						autoCapitalize="off"
						autoCorrect="off"
						aria-label="Hex"
						{...field("hex", hex.slice(1), (text) => typedHex(state, text))}
					/>
				</label>
			</div>

			<div className="colour-picker-recent" role="group" aria-label="Recent colours">
				<span className="colour-picker-recent-label">Recent</span>
				{recent.length === 0 ? (
					<span className="colour-picker-none">None yet</span>
				) : (
					recent.map((c) => (
						<button
							key={c.join()}
							type="button"
							className="colour-picker-swatch"
							style={{ "--pick-swatch": hexOfRgb(c) } as React.CSSProperties}
							title={c.join(", ")}
							aria-label={`Use ${c.join(", ")}`}
							aria-pressed={sameRgb(c, rgb)}
							onClick={() => onChange(pickedRgb(state, c))}
						/>
					))
				)}
			</div>

			<div className="colour-picker-actions">
				<span className="colour-picker-keys">Enter picks · Esc cancels</span>
				<button type="button" className="tb" onClick={onCancel}>
					Cancel
				</button>
				<button type="button" className="tb primary" onClick={onDone}>
					Done
				</button>
			</div>
		</div>
	);
}

/**
 * The picker, opened over the page: beside `anchor` when given. Unmount it
 * once either callback is heard.
 */
export function ColourPicker({
	value,
	onChange,
	onCommit,
	onCancel,
	label,
	anchor,
}: ColourPickerProps) {
	const [state, setState] = useState(() => pickStateOf(value));
	const [recent] = useState(readRecentColours);
	const panel = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	// The latest callbacks, behind one door that opens once.
	const calls = useRef({ onCommit, onCancel });
	calls.current = { onCommit, onCancel };
	const door = useMemo(
		() =>
			closeOnce(
				(rgb) => {
					keepRecentColour(rgb);
					calls.current.onCommit(rgb);
				},
				() => calls.current.onCancel(),
			),
		[],
	);
	const latest = useRef(state);
	latest.current = state;
	const done = useCallback(() => door.commit(latest.current.rgb), [door]);
	const cancel = useCallback(() => door.cancel(), [door]);

	// Stands beside what opened it, measured once it is drawn.
	useLayoutEffect(() => {
		const box = panel.current?.firstElementChild as HTMLElement | null;
		if (!anchor || !box) return;
		// Its laid-out size: its box is scaled down while it opens.
		setAt(
			placeBeside(
				besideFrom(anchor),
				{ width: box.offsetWidth, height: box.offsetHeight },
				{ width: window.innerWidth, height: window.innerHeight },
			),
		);
	}, [anchor]);

	// Opens with the square in hand rather than a field, so a touch screen
	// does not raise its keyboard; closes with the focus back where it was.
	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		panel.current?.querySelector<HTMLElement>(".colour-picker-area")?.focus();
		return () => {
			if (opener?.isConnected) opener.focus();
		};
	}, []);

	return createPortal(
		<div
			className={`colour-picker-backdrop${anchor ? " anchored" : ""}`}
			style={{ zIndex: LAYER.menu + 1 }}
			// A portal's events still reach the row that opened it in React's
			// tree: they stop here, so a press in the picker is not a press on
			// the Properties row under it.
			onPointerDown={(e) => {
				e.stopPropagation();
				if (e.target === e.currentTarget) cancel();
			}}
			onClick={(e) => e.stopPropagation()}
			onKeyDown={(e) => e.stopPropagation()}
			onContextMenu={(e) => e.stopPropagation()}
		>
			<div
				ref={panel}
				className="colour-picker-place"
				style={
					anchor
						? at
							? { left: at.left, top: at.top }
							: { left: 0, top: 0, opacity: 0 }
						: undefined
				}
			>
				<ColourPickerPanel
					value={value}
					label={label}
					state={state}
					recent={recent}
					onChange={(next) => {
						setState(next);
						onChange?.(next.rgb);
					}}
					onDone={done}
					onCancel={cancel}
				/>
			</div>
		</div>,
		document.body,
	);
}
