/**
 * Roswaal's own colour picker, the one every colour is picked in: a wheel in
 * three layouts, Roblox's named colours, and the colour as numbers, hex and
 * Luau, with the colours picked lately, saved, and in the place.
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
 * Nothing is written while it is open. `onChange` hears every colour on the
 * way, for whoever can show it at once; **Done**, `Enter` or a press outside
 * hands the colour to `onCommit`, once, however many drags it took, so it is
 * one step to undo; Cancel and `Esc` hand nothing to `onCancel`, which puts
 * back what `onChange` showed. Whichever comes first is the only one heard.
 *
 * ## Its two forms
 *
 * Full has the numbers under the wheel. Compact, for a small place and for
 * every phone, has them on the Values page: nothing is left out of it, only
 * put one press further away.
 *
 * It opens beside what it belongs to (`placeFrom`), as a sheet where there
 * is no beside, or, with `inline`, where it is written.
 *
 * Its look is colourPicker.css's alone, by `cp-` classes.
 */

import {
	type CSSProperties,
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { ColourDropper } from "./ColourDropper.jsx";
import {
	ColourValues,
	HexField,
	keptText,
	NamedColours,
	NumberFields,
	storeNotes,
} from "./ColourPages.jsx";
import { ColourSlider, ColourWheel } from "./ColourWheel.jsx";
import {
	type Hsv,
	hexOfRgb,
	hsvToFloat,
	inkOn,
	type Keeps,
	type Rgb,
	rgbOfHexText,
	rgbToHsv,
	sameRgb,
	storedAs,
} from "./colourMath.js";
import {
	colourName,
	type NamedColour,
	namedColour,
	nearestByEye,
	PALETTE,
	spokenColour,
} from "./colourNames.js";
import { type Box, heightFor, heldIn, MARGIN, placeFrom, SMALL, useSeen } from "./colourPlace.js";
import {
	keepRecentColour,
	PEN_WAYS,
	SWATCH_ROWS,
	type SwatchRow,
	setColourPrefs,
	toggleSavedColour,
	useColourPrefs,
	WHEELS,
	type WheelKind,
} from "./colourPrefs.js";
import { type ColourSource, useColourSource } from "./colourSource.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { LAYER } from "./layers.js";
import { motionReduced } from "./motion.js";
import { useMedia } from "./Popout.jsx";

/** What is picked beside the colour, where it was asked for. */
export interface PickedWith {
	/** With `brick`: the BrickColor's number. */
	brick?: number;
	/** With `opacity`: 0 to 1. */
	opacity?: number;
}

export interface ColourPickerProps {
	/** The colour it opens on, 0 to 255 a channel. */
	value: readonly number[];
	/** Each colour on the way to Done, for a picture that follows it: nothing is picked yet. */
	onChange?: (rgb: Rgb, more: PickedWith) => void;
	/** The colour picked, once. */
	onCommit: (rgb: Rgb, more: PickedWith) => void;
	/** Cancelled: nothing picked. */
	onCancel: () => void;
	/** What is being picked, for its heading and screen readers: "Color". */
	label?: string;
	/** What opened it, to stand beside; centred in the window without one. */
	anchor?: HTMLElement | null;
	/** How the colour is kept (`Keeps`); whole bytes unless said. */
	keeps?: Keeps;
	/** What it is kept in, as it is written, to say what will be: "Part.Color". */
	stores?: string;
	/** A BrickColor's number is what is picked: this one now. */
	brick?: number;
	/** Has opacity too, now this, 0 to 1. */
	opacity?: number;
	/** Colours of the caller's own to offer first: the pencil's. */
	swatches?: { label: string; colours: readonly Rgb[] };
	/** Small where there is little room. A phone's is, whatever this says. */
	form?: "full" | "compact";
	/** Drawn where it is written, not over the page. */
	inline?: boolean;
	/**
	 * With `inline`: each colour is kept as it is come to, and there is no Done.
	 * `onCommit` hears one each time the hand lets go.
	 */
	live?: boolean;
	/** False where the 3D view is not to be seen, so there is nothing to take a colour from. */
	dropper?: boolean;
}

/** What the picker shows: the colour, in fractions of 0 to 255, and where it is on the wheel. */
export interface PickState {
	rgb: Rgb;
	hsv: Hsv;
}

export const pickStateOf = (value: readonly number[]): PickState => {
	const rgb = storedAs([value[0] ?? 0, value[1] ?? 0, value[2] ?? 0], "float");
	return { rgb, hsv: rgbToHsv(rgb) };
};

/** Dragged to a place on the wheel or a slider: for bytes, whole numbers. */
export function pickedHsv(state: PickState, hsv: Partial<Hsv>, keeps: Keeps = "bytes"): PickState {
	const next = { ...state.hsv, ...hsv };
	const rgb = hsvToFloat(next);
	return { rgb: keeps === "bytes" ? storedAs(rgb, keeps) : rgb, hsv: next };
}

/** A colour given whole: typed, pasted, or a swatch. The hue stays put for a grey. */
export function pickedRgb(state: PickState, rgb: readonly number[], hsv?: Hsv): PickState {
	const next = storedAs(rgb, "float");
	return { rgb: next, hsv: hsv ?? rgbToHsv(next, state.hsv) };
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
export function closeOnce<T extends unknown[]>(
	onCommit: (...args: T) => void,
	onCancel: () => void,
) {
	let shut = false;
	return {
		commit(...args: T) {
			if (shut) return;
			shut = true;
			onCommit(...args);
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

/** The BrickColor a colour is kept as: its own, or the palette's nearest by eye. */
export function brickFor(rgb: readonly number[], now?: number): NamedColour {
	const is = now === undefined ? undefined : namedColour(now);
	if (is && sameRgb(is.rgb, rgb)) return is;
	const any = nearestByEye(rgb);
	return any.off < 0.05 ? any.colour : nearestByEye(rgb, PALETTE).colour;
}

// -- The panel -----------------------------------------------------------------

const PAGES = [
	["colour", "Colour"],
	["named", "Named"],
	["values", "Values"],
] as const;
type PageId = (typeof PAGES)[number][0];

const WHEEL_ART: Record<WheelKind, ReactNode> = {
	disc: (
		<>
			<circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.35" />
			<circle cx="12" cy="12" r="9" />
		</>
	),
	ring: (
		<>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 6.5 16.8 15H7.2Z" />
		</>
	),
	square: (
		<>
			<rect x="4" y="3" width="16" height="12" rx="1" />
			<path d="M4 19h16M4 22h16" />
		</>
	),
};
const WheelArt = ({ wheel }: { wheel: WheelKind }) => (
	<svg
		width="20"
		height="20"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		aria-hidden="true"
	>
		{WHEEL_ART[wheel]}
	</svg>
);

/** How far a value over 1 is dragged: four times it. Typed, it goes further. */
const DRAG_OVER = 4;

const percent = (n: number) => `${Math.round(n * 100)}%`;

/** The wheel's layouts, and how the Pencil drags: the menu under the button that shows which. */
function LayoutMenu({ onClose }: { onClose: () => void }) {
	const { wheel, pen } = useColourPrefs().prefs;
	const menu = useRef<HTMLDivElement>(null);
	useEffect(() => {
		menu.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
	}, []);
	const item = (label: string, on: boolean, pick: () => void, art?: ReactNode) => (
		<button
			key={label}
			type="button"
			role="menuitemradio"
			aria-checked={on}
			tabIndex={-1}
			onClick={() => {
				pick();
				onClose();
			}}
		>
			{art}
			<span>{label}</span>
			{on && <Icon name="check" size={16} />}
		</button>
	);
	return (
		<>
			<div className="cp-menu-shade" aria-hidden="true" onPointerDown={onClose} />
			<div
				ref={menu}
				className="cp-menu"
				role="menu"
				aria-label="Picker layout"
				onKeyDown={(e) => {
					const items = [...(menu.current?.querySelectorAll("button") ?? [])];
					const at = items.indexOf(document.activeElement as HTMLButtonElement);
					const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
					if (by) items[(at + by + items.length) % items.length]?.focus();
					else if (e.key === "Escape" || e.key === "Tab") onClose();
					else return;
					e.preventDefault();
					e.stopPropagation();
				}}
			>
				<div role="group" aria-label="Wheel">
					{WHEELS.map(([value, label]) =>
						item(
							label,
							value === wheel,
							() => setColourPrefs({ wheel: value }),
							<WheelArt wheel={value} />,
						),
					)}
				</div>
				<div role="group" aria-label="Pencil">
					<p aria-hidden="true">Pencil</p>
					{PEN_WAYS.map(([value, label]) =>
						item(label, value === pen, () => setColourPrefs({ pen: value })),
					)}
				</div>
			</div>
		</>
	);
}

/** Colours to pick again: the caller's own, the latest, the place's, and the saved. */
function Swatches({
	now,
	own,
	source,
	compact,
	onGive,
}: {
	now: Rgb;
	own?: ColourPickerProps["swatches"];
	source: ColourSource | null;
	compact: boolean;
	onGive: (rgb: readonly number[]) => void;
}) {
	const { prefs, recent, saved } = useColourPrefs();
	const [mine, setMine] = useState(own !== undefined);
	const place = useMemo(() => source?.used(16) ?? [], [source]);
	const rows: { id: SwatchRow | "own"; label: string; colours: readonly Rgb[] }[] = [
		...(own ? [{ id: "own" as const, ...own }] : []),
		...SWATCH_ROWS.filter(([id]) => id !== "place" || place.length > 0).map(([id, label]) => ({
			id,
			label,
			colours: id === "recent" ? recent : id === "saved" ? saved : place,
		})),
	];
	const row = rows.find(({ id }) => id === (mine && own ? "own" : prefs.row)) ?? rows[0];
	const pick = (id: SwatchRow | "own") => {
		setMine(id === "own");
		if (id !== "own") setColourPrefs({ row: id });
	};
	const kept = saved.some((c) => sameRgb(c, now));
	return (
		<div className={cx("cp-swatches", own && "cp-swatches--own")}>
			{compact ? (
				<select
					aria-label="Swatches"
					value={row.id}
					onChange={(e) => pick(e.target.value as SwatchRow)}
				>
					{rows.map(({ id, label }) => (
						<option key={id} value={id}>
							{label}
						</option>
					))}
				</select>
			) : (
				<div className="segmented cp-seg" role="group" aria-label="Swatches">
					{rows.map(({ id, label }) => (
						<button
							key={id}
							type="button"
							className={cx(id === row.id && "on")}
							aria-pressed={id === row.id}
							onClick={() => pick(id)}
						>
							{label}
						</button>
					))}
				</div>
			)}
			<div className="cp-swatch-row" role="group" aria-label={`${row.label} colours`}>
				{row.id === "saved" && (
					<button
						type="button"
						className="cp-swatch cp-swatch--add"
						title={kept ? "Take it out of Saved" : "Save this colour"}
						aria-label={kept ? "Take this colour out of Saved" : "Save this colour"}
						onClick={() => toggleSavedColour(now)}
					>
						<Icon name={kept ? "minus" : "plus"} size={16} />
					</button>
				)}
				{row.colours.map((c) => {
					const on = sameRgb(c, now);
					return (
						<button
							key={c.join()}
							type="button"
							className={cx("cp-swatch", on && "cp-swatch--on")}
							title={spokenColour(c)}
							aria-label={`${spokenColour(c)}, ${hexOfRgb(c)}`}
							aria-pressed={on}
							onClick={() => onGive(c)}
						>
							<i style={{ background: hexOfRgb(c), color: inkOn(c) }}>
								{on && <Icon name="check" size={14} />}
							</i>
						</button>
					);
				})}
				{row.colours.length === 0 && (
					<span className="cp-note">{row.id === "saved" ? "None saved yet" : "None yet"}</span>
				)}
			</div>
		</div>
	);
}

/**
 * Where a page is longer than there is room for, it is cut between two rows
 * and never through one: a row half seen reads as broken, not as more below.
 * The edge it is cut at is shaded while there is more (colourPicker.css), and
 * a button there says so. Answers whether there is more below now.
 */
function useWholeRows(body: React.RefObject<HTMLDivElement | null>, page: string): boolean {
	const [below, setBelow] = useState(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another page has other rows.
	useLayoutEffect(() => {
		const el = body.current;
		if (!el) return;
		const fit = () => {
			el.style.maxHeight = "";
			el.classList.remove("cp-body--more");
			if (el.scrollHeight <= el.clientHeight + 1) return setBelow(false);
			const top = el.getBoundingClientRect().top - el.scrollTop;
			const rows = [...el.querySelectorAll<HTMLElement>("[data-cp-row], .cp-cell, .cp-body > *")]
				.filter((row) => !row.querySelector("[data-cp-row], .cp-cell"))
				.map((row) => row.getBoundingClientRect().bottom - top)
				.filter((bottom) => bottom <= el.clientHeight);
			const last = Math.max(0, ...rows);
			// Less than half of the room: one tall row, and cut it must be.
			if (last > el.clientHeight / 2) el.style.maxHeight = `${Math.ceil(last) + 3}px`;
			el.classList.add("cp-body--more");
			look();
		};
		const look = () => setBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 12);
		fit();
		el.addEventListener("scroll", look, { passive: true });
		window.addEventListener("resize", fit);
		return () => {
			el.removeEventListener("scroll", look);
			window.removeEventListener("resize", fit);
		};
	}, [page]);
	return below;
}

export interface ColourPickerPanelProps
	extends Omit<ColourPickerProps, "anchor" | "onChange" | "onCommit"> {
	state: PickState;
	/** The opacity now, where there is one. */
	alpha?: number;
	compact?: boolean;
	onState: (next: PickState, alpha?: number) => void;
	onDone: () => void;
	/** Takes a colour from the 3D view, where there is one. */
	onDrop?: () => void;
}

/**
 * The picker's contents, without the window it opens in: drawn by itself in
 * the tests, which have no page to open a portal on.
 */
export function ColourPickerPanel({
	value,
	label = "Colour",
	state,
	alpha,
	keeps = "bytes",
	stores,
	brick,
	opacity,
	swatches,
	compact = false,
	inline = false,
	live = false,
	dropper = true,
	onState,
	onDone,
	onCancel,
	onDrop,
}: ColourPickerPanelProps) {
	const { prefs } = useColourPrefs();
	const source = useColourSource();
	const id = useId();
	const [page, setPage] = useState<PageId>(brick === undefined ? "colour" : "named");
	const [menu, setMenu] = useState(false);
	const menuButton = useRef<HTMLButtonElement>(null);
	const [held, setHeld] = useState(false);
	const [over, setOver] = useState(() => keeps === "float" && value.some((c) => c > 255));
	const { rgb, hsv } = state;
	const body = useRef<HTMLDivElement>(null);
	const below = useWholeRows(body, `${page}/${prefs.wheel}/${prefs.steps}`);
	const kept = storedAs(rgb, keeps);
	const was = pickStateOf(value).rgb;
	const hex = hexOfRgb(kept);
	const { name, exact } = colourName(kept);
	const asBrick = brick === undefined ? null : brickFor(kept, brick);

	// Said when a colour is come to, not at every step of the way there.
	const [say, setSay] = useState("");
	const latest = useRef(kept);
	latest.current = kept;
	const hold = useCallback((on: boolean) => {
		setHeld(on);
		if (!on) setSay(spokenColour(latest.current));
	}, []);

	const give = (to: readonly number[], next?: Hsv) => {
		const given = pickedRgb(state, to, next);
		if (given.rgb.some((c) => c > 255) && keeps === "float") setOver(true);
		onState(given, alpha);
		setSay(spokenColour(storedAs(given.rgb, keeps)));
	};
	const drag = (to: Partial<Hsv>) => onState(pickedHsv(state, to, keeps), alpha);

	const top = over ? DRAG_OVER : 1;
	const tones = [0, 60, 120, 180, 240, 300, 360].map((h) => `hsl(${h} 100% 50%)`).join(", ");
	const seen = (to: Partial<Hsv>) => hexOfRgb(hsvToFloat({ ...hsv, v: Math.min(1, hsv.v), ...to }));
	const slider = { pen: prefs.pen, held, onHold: hold };
	const page_ = { rgb, hsv, keeps, over, onGive: give };
	const steps = prefs.wheel === "square" || prefs.steps;
	const note = storeNotes(rgb, keeps);

	const keys = (e: KeyboardEvent) => {
		if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			onCancel();
		} else if (
			e.key === "Enter" &&
			!(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement)
		) {
			e.preventDefault();
			e.stopPropagation();
			onDone();
		}
	};
	return (
		<div
			className={cx("cp", compact && "cp--compact", inline && "cp--inline")}
			role={inline ? "group" : "dialog"}
			aria-modal={inline ? undefined : true}
			aria-label={`Pick ${label}`}
			onKeyDown={keys}
		>
			<div className="cp-head">
				<span className="cp-compare">
					<button
						type="button"
						style={{ background: hexOfRgb(was), opacity: opacity }}
						title="Back to how it was"
						aria-label={`Before: ${spokenColour(was)}. Go back to it`}
						onClick={() => {
							onState(pickStateOf(was), opacity);
							setSay(spokenColour(was));
						}}
					/>
					<span style={{ background: hex, opacity: alpha }} aria-hidden="true" />
				</span>
				<div className="cp-title">
					<span>
						<strong title={label}>{label}</strong>
						<small>{asBrick ? asBrick.n : hex}</small>
					</span>
					<span title={name}>{asBrick ? asBrick.name : `${exact ? "" : "≈ "}${name}`}</span>
				</div>
				{dropper && source && onDrop && (
					<button
						type="button"
						className="cp-tool"
						title="Take a colour from the view"
						aria-label="Dropper: take a colour from the view"
						onClick={onDrop}
					>
						<svg width="20" height="20" viewBox="0 -960 960 960" aria-hidden="true">
							<path
								d="M600-760 760-600M540-660 660-540 360-240H240v-120ZM700-840l140 140"
								fill="none"
								stroke="currentColor"
								strokeWidth="64"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
					</button>
				)}
				<button
					ref={menuButton}
					type="button"
					className="cp-tool"
					title="Layout"
					aria-label={`Layout: ${WHEELS.find(([w]) => w === prefs.wheel)?.[1]}`}
					aria-haspopup="menu"
					aria-expanded={menu}
					onClick={() => setMenu(!menu)}
				>
					<WheelArt wheel={prefs.wheel} />
				</button>
			</div>
			{menu && (
				<LayoutMenu
					onClose={() => {
						setMenu(false);
						menuButton.current?.focus();
					}}
				/>
			)}

			<div
				className="segmented cp-seg cp-tabs"
				role="tablist"
				aria-label="Pick by"
				onKeyDown={(e) => {
					const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
					if (!by) return;
					e.preventDefault();
					const at = PAGES.findIndex(([one]) => one === page);
					const next = (at + by + PAGES.length) % PAGES.length;
					setPage(PAGES[next][0]);
					(e.currentTarget.children[next] as HTMLElement).focus();
				}}
			>
				{PAGES.map(([one, words]) => (
					<button
						key={one}
						id={`${id}-${one}`}
						type="button"
						role="tab"
						className={cx(one === page && "on")}
						aria-selected={one === page}
						aria-controls={`${id}-page`}
						tabIndex={one === page ? 0 : -1}
						onClick={() => setPage(one)}
					>
						{words}
					</button>
				))}
			</div>

			<div
				ref={body}
				className="cp-body"
				id={`${id}-page`}
				role="tabpanel"
				aria-labelledby={`${id}-${page}`}
			>
				{page === "colour" && (
					<>
						<ColourWheel
							wheel={prefs.wheel}
							hsv={hsv}
							rgb={kept}
							name={spokenColour(kept)}
							pen={prefs.pen}
							held={held}
							onPick={drag}
							onHold={hold}
						/>
						<div className="cp-slides">
							{steps && (
								<>
									<ColourSlider
										{...slider}
										label="Hue"
										at={hsv.h / 360}
										step={1 / 360}
										text={`${Math.round(hsv.h)}°`}
										track={`linear-gradient(to right, ${tones})`}
										thumb={`hsl(${hsv.h} 100% 50%)`}
										onSlide={(at) => drag({ h: at * 360 })}
									/>
									<ColourSlider
										{...slider}
										label="Saturation"
										at={hsv.s}
										text={percent(hsv.s)}
										track={`linear-gradient(to right, ${seen({ s: 0 })}, ${seen({ s: 1 })})`}
										thumb={hex}
										onSlide={(s) => drag({ s })}
									/>
								</>
							)}
							<ColourSlider
								{...slider}
								label="Brightness"
								at={hsv.v / top}
								step={0.01 / top}
								text={hsv.v > 1.0001 ? `×${+hsv.v.toFixed(2)}` : percent(hsv.v)}
								track={
									over
										? `linear-gradient(to right, #000, ${seen({ v: 1 })} 25%, ${seen({ v: 1, s: hsv.s * 0.35 })})`
										: `linear-gradient(to right, #000, ${seen({ v: 1 })})`
								}
								thumb={hex}
								mark={over ? 1 / DRAG_OVER : undefined}
								onSlide={(at) => drag({ v: at * top })}
							>
								{keeps === "float" && (
									<label className="cp-over">
										<input
											type="checkbox"
											checked={over}
											onChange={(e) => {
												setOver(e.target.checked);
												if (!e.target.checked && hsv.v > 1) drag({ v: 1 });
											}}
										/>
										Over 1
									</label>
								)}
							</ColourSlider>
							{alpha !== undefined && (
								<ColourSlider
									{...slider}
									label="Opacity"
									at={alpha}
									text={percent(alpha)}
									track={`linear-gradient(to right, transparent, ${hex}), var(--cp-check)`}
									thumb={hex}
									onSlide={(at) => onState(state, Math.round(at * 100) / 100)}
								/>
							)}
							{prefs.wheel !== "square" && (
								<button
									type="button"
									data-cp-row=""
									className="cp-more"
									aria-expanded={prefs.steps}
									onClick={() => setColourPrefs({ steps: !prefs.steps })}
								>
									<Icon name="chevron" size={12} rotate={prefs.steps ? 180 : 0} />
									{prefs.steps ? "Fewer sliders" : "Hue and saturation sliders"}
								</button>
							)}
						</div>
						{!compact && (
							<div className="cp-fields">
								<HexField rgb={kept} onGive={give} />
								<NumberFields {...page_} way={prefs.way} one={prefs.one} />
							</div>
						)}
					</>
				)}
				{page === "named" && <NamedColours {...page_} />}
				{page === "values" && <ColourValues {...page_} stores={stores} brick={asBrick} />}
				{page === "colour" && (
					<Swatches now={kept} own={swatches} source={source} compact={compact} onGive={give} />
				)}
			</div>

			{below && (
				<button
					type="button"
					className="cp-below"
					tabIndex={-1}
					onClick={() => {
						const el = body.current;
						el?.scrollBy({
							top: el.clientHeight * 0.8,
							behavior: motionReduced() ? "auto" : "smooth",
						});
					}}
				>
					{page === "colour" ? "More colours" : "More"}
					<Icon name="chevron" size={12} />
				</button>
			)}

			{!live && (
				<div className="cp-foot">
					<span className={cx("cp-kept", note && "cp-kept--note")}>
						{note && <Icon name="warning" size={12} />}
						{note ||
							(stores &&
								page !== "values" &&
								`Stores ${asBrick ? asBrick.n : keptText(rgb, keeps)}${
									alpha !== undefined && alpha < 1 ? `, ${percent(alpha)}` : ""
								}`)}
						{!inline && !sameRgb(kept, was) && <small>Press outside to keep it</small>}
					</span>
					<button type="button" className="tb" onClick={onCancel}>
						Cancel
					</button>
					<button
						type="button"
						className="tb primary"
						title={inline ? undefined : "Done (Enter). A press outside keeps it too."}
						onClick={onDone}
					>
						Done
					</button>
				</div>
			)}
			<span className="visually-hidden" role="status">
				{say}
			</span>
		</div>
	);
}

/** How far outside the picker a finger's tap is still one that missed it. */
const STRAY = 32;

/**
 * Whether a press outside was meant for the picker: a finger's, or a pen's,
 * near its edge. A mouse is exact.
 */
export function isStray(
	at: { pointerType: string; clientX: number; clientY: number },
	box: Box | undefined,
): boolean {
	if (!box || at.pointerType === "mouse") return false;
	return (
		at.clientX > box.left - STRAY &&
		at.clientX < box.right + STRAY &&
		at.clientY > box.top - STRAY &&
		at.clientY < box.bottom + STRAY
	);
}

/** Tab goes round inside the picker, as in any dialog. */
function keepTab(e: KeyboardEvent<HTMLElement>): void {
	if (e.key !== "Tab") return;
	const stops = [
		...e.currentTarget.querySelectorAll<HTMLElement>(
			"button, input, select, [tabindex='0'], [role=slider]",
		),
	].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.offsetParent !== null);
	const [first, last] = [stops[0], stops[stops.length - 1]];
	const from = document.activeElement;
	if (e.shiftKey ? from !== first : from !== last) return;
	e.preventDefault();
	(e.shiftKey ? last : first)?.focus();
}

/** The picker: over the page beside `anchor`, or, `inline`, here. Unmount it once either callback is heard. */
export function ColourPicker(props: ColourPickerProps) {
	const { value, onChange, onCommit, onCancel, anchor, keeps = "bytes", brick, opacity } = props;
	const { form = "full", inline = false, live = false } = props;
	const [state, setState] = useState(() => pickStateOf(value));
	const [alpha, setAlpha] = useState(opacity);
	const [dropping, setDropping] = useState(false);
	const source = useColourSource();
	const panel = useRef<HTMLDivElement>(null);
	const small = useMedia(SMALL);
	const seen = useSeen();
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	/** Neither beside its anchor nor under it is there room. */
	const [crowded, setCrowded] = useState(false);
	/** Moved by its heading: it stays where it is put. */
	const moved = useRef(false);
	const grip = useRef<{ id: number; x: number; y: number } | null>(null);
	/** The press going on began outside the picker. */
	const outside = useRef(false);
	const sheet = !inline && (small || crowded);

	/** The colour as it would be kept: as it was given, to the last digit, where nothing changed it. */
	const [untouched] = useState(state);
	const picked = (from: PickState, a = alpha): [Rgb, PickedWith] => {
		if (sameRgb(from.rgb, untouched.rgb))
			return [[value[0], value[1], value[2]], { brick, opacity: a }];
		const kept = storedAs(from.rgb, keeps);
		if (brick === undefined) return [kept, { opacity: a }];
		const one = brickFor(kept, brick);
		return [[...one.rgb], { brick: one.n, opacity: a }];
	};

	// The latest callbacks, behind one door that opens once.
	const calls = useRef({ onCommit, onCancel });
	calls.current = { onCommit, onCancel };
	const door = useMemo(
		() =>
			closeOnce(
				(rgb: Rgb, more: PickedWith) => {
					keepRecentColour(rgb);
					calls.current.onCommit(rgb, more);
				},
				() => calls.current.onCancel(),
			),
		[],
	);
	const done = () => door.commit(...picked(state));
	const latest = useRef(() => picked(state));
	latest.current = () => picked(state);
	const cancel = useCallback(() => door.cancel(), [door]);
	const show = (next: PickState, a = alpha) => {
		setState(next);
		setAlpha(a);
		const [rgb, more] = picked(next, a);
		const [was, wasMore] = picked(state);
		if (!sameRgb(rgb, was) || more.brick !== wasMore.brick || more.opacity !== wasMore.opacity)
			onChange?.(rgb, more);
	};

	// Stands beside what opened it, measured once it is drawn, and again when
	// the window or its own size is another.
	useLayoutEffect(() => {
		const box = panel.current;
		if (inline || small || !box) return;
		const place = () => {
			const size = { width: box.offsetWidth, height: box.offsetHeight };
			if (moved.current) return setAt((was) => was && heldIn(was, size, seen));
			if (!anchor?.isConnected) {
				setAt({
					left: Math.max(MARGIN, (seen.width - size.width) / 2),
					top: Math.max(MARGIN, (seen.height - size.height) / 2),
				});
				return;
			}
			const to = placeFrom(anchor, size, seen);
			if (to) setAt(to);
			else setCrowded(true);
		};
		place();
		const watch = new ResizeObserver(place);
		watch.observe(box);
		return () => watch.disconnect();
	}, [anchor, inline, small, seen]);

	// Opens with the wheel in hand rather than a field, so a touch screen does
	// not raise its keyboard; closes with the focus back where it was.
	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		const box = panel.current;
		const first =
			box?.querySelector<HTMLElement>("[data-cp-first]") ??
			box?.querySelector<HTMLElement>(".cp-cell--on") ??
			box?.querySelector<HTMLElement>("[role=tab][tabindex='0']");
		first?.focus({ preventScroll: true });
		return () => {
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	}, []);

	const contents = (
		<ColourPickerPanel
			{...props}
			state={state}
			alpha={alpha}
			compact={form === "compact" || sheet}
			onState={show}
			onDone={done}
			onCancel={cancel}
			onDrop={() => setDropping(true)}
		/>
	);
	const dropped = (next?: PickState) => {
		if (next) show(next);
		setDropping(false);
		// Seen again first, to be able to take the focus.
		requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(".cp-tool")?.focus());
	};
	const zIndex = LAYER.menu + 1;
	const dropper = dropping && source && (
		<ColourDropper
			source={source}
			zIndex={zIndex + 1}
			onTake={(rgb) => dropped(pickedRgb(state, rgb))}
			onPixel={(hex) => dropped(typedHex(state, hex))}
			onEnd={() => dropped()}
		/>
	);
	if (inline) {
		// Kept once the hand is off it, and once what it pressed has been done.
		const settles = () => live && setTimeout(() => calls.current.onCommit(...latest.current()));
		return (
			<div ref={panel} className="cp-inline" onPointerUp={settles} onKeyUp={settles}>
				{contents}
				{dropper}
			</div>
		);
	}
	const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
	const place: CSSProperties = sheet
		? { bottom: seen.foot }
		: at
			? { left: at.left, top: at.top }
			: // Unseen until it is measured, and still able to take the focus.
				{ left: 0, top: 0, opacity: 0 };
	return createPortal(
		<div
			className={cx("cp-over-page", sheet && "cp-over-page--sheet")}
			style={{ zIndex }}
			// A portal's events still reach the row that opened it in React's
			// tree: they stop here, so a press in the picker is not a press on
			// the Properties row under it.
			onPointerDown={(e) => {
				e.stopPropagation();
				outside.current =
					e.isPrimary &&
					e.target === e.currentTarget &&
					!isStray(e, panel.current?.getBoundingClientRect());
			}}
			// Shut by the whole press, not its start: shut at once, the rest of
			// a tap would land on what is under it. What is seen is what is
			// kept: only Cancel and Escape put it back.
			onClick={(e) => {
				e.stopPropagation();
				if (outside.current && e.target === e.currentTarget) done();
			}}
			onDoubleClick={stop}
			onKeyDown={stop}
			onKeyUp={stop}
			onContextMenu={stop}
		>
			<div
				ref={panel}
				className="cp-place"
				hidden={dropping}
				style={
					{
						"--cp-room": `${heightFor(sheet ? null : anchor, seen)}px`,
						...place,
					} as CSSProperties
				}
				onKeyDown={keepTab}
				onPointerDown={(e) => {
					const on = e.target as Element;
					if (sheet || !at || e.button !== 0 || !on.closest(".cp-head") || on.closest("button"))
						return;
					grip.current = { id: e.pointerId, x: e.clientX - at.left, y: e.clientY - at.top };
					e.currentTarget.setPointerCapture?.(e.pointerId);
				}}
				onPointerMove={(e) => {
					const by = grip.current;
					if (by?.id !== e.pointerId) return;
					const { offsetWidth: width, offsetHeight: height } = e.currentTarget;
					moved.current = true;
					setAt(heldIn({ left: e.clientX - by.x, top: e.clientY - by.y }, { width, height }, seen));
				}}
				onPointerUp={() => {
					grip.current = null;
				}}
				onPointerCancel={() => {
					grip.current = null;
				}}
			>
				{contents}
			</div>
			{dropper}
		</div>,
		document.body,
	);
}
