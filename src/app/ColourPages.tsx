/**
 * The colour picker's other two pages. Named: Roblox's colours by name, to
 * search and to pick from. Values: the colour as numbers, hex and Luau, each
 * typed or pasted, and what of it is kept.
 */

import { type KeyboardEvent, useMemo, useRef, useState } from "react";

import {
	type Hsv,
	hexOfRgb,
	inkOn,
	type Keeps,
	type Rgb,
	rgbOfHexText,
	sameRgb,
	storedAs,
} from "./colourMath.js";
import {
	type NamedColour,
	nearestByEye,
	nearestBySum,
	PALETTE,
	type PaletteOrder,
	paletteList,
} from "./colourNames.js";
import { setColourPrefs, useColourPrefs } from "./colourPrefs.js";
import {
	LUAU_WAYS,
	type LuauWay,
	luauOf,
	parseColour,
	typedValue,
	unitOf,
	VALUE_WAYS,
	type ValueWay,
	valuesOf,
} from "./colourText.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";

/** What the pages are given: the colour, and how to change it. */
export interface PageProps {
	/** The colour as dragged and typed, in fractions of 0 to 255. */
	rgb: Rgb;
	hsv: Hsv;
	keeps: Keeps;
	/** Values over 1 are on. */
	over: boolean;
	/** A colour given whole, and what to say of it. */
	onGive: (rgb: readonly number[], hsv?: Hsv) => void;
}

const ORDERS: readonly (readonly [PaletteOrder, string])[] = [
	["hue", "By hue"],
	["index", "By index"],
	["all", "All 208"],
];

const said = ({ name, n, index }: NamedColour): string =>
	`${name}, BrickColor ${n}${index === undefined ? "" : `, index ${index}`}`;

export function NamedColours({ rgb, keeps, onGive }: PageProps) {
	const { order } = useColourPrefs().prefs;
	const [search, setSearch] = useState("");
	const list = useMemo(() => paletteList(search, order), [search, order]);
	const kept = storedAs(rgb, keeps);
	const on = list.findIndex((one) => sameRgb(one.rgb, kept));
	// One stop for Tab: the colour picked, or the last one gone to by arrow.
	const [at, setAt] = useState(-1);
	const stop = list[at] ? at : Math.max(0, on);
	const grid = useRef<HTMLDivElement>(null);
	const [over, setOver] = useState<NamedColour | null>(null);
	const shown = over ?? list[on];

	const keys = (e: KeyboardEvent<HTMLDivElement>) => {
		const cells = [...(grid.current?.children ?? [])] as HTMLElement[];
		if (cells.length === 0) return;
		const across = Math.max(1, cells.filter((c) => c.offsetTop === cells[0].offsetTop).length);
		const by: Record<string, number> = {
			ArrowRight: 1,
			ArrowLeft: -1,
			ArrowDown: across,
			ArrowUp: -across,
			Home: -stop,
			End: list.length - 1 - stop,
		};
		if (by[e.key] === undefined) return;
		e.preventDefault();
		const to = Math.min(list.length - 1, Math.max(0, stop + by[e.key]));
		setAt(to);
		cells[to]?.focus();
	};
	return (
		<>
			<div className="cp-search">
				<input
					type="search"
					placeholder="Name or number"
					aria-label="Search named colours"
					autoCapitalize="off"
					autoCorrect="off"
					spellCheck={false}
					value={search}
					onChange={(e) => {
						setSearch(e.target.value);
						setAt(-1);
					}}
				/>
				<select
					aria-label="Order"
					value={order}
					onChange={(e) => setColourPrefs({ order: e.target.value as PaletteOrder })}
				>
					{ORDERS.map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</div>
			<p className="cp-note" aria-hidden="true">
				{shown ? `${shown.name} · ${shown.n}` : `${list.length} colours`}
			</p>
			{/* The count, for a search by ear: the note above follows the pointer. */}
			<span className="visually-hidden" role="status">
				{search ? `${list.length} found` : ""}
			</span>
			<div
				ref={grid}
				className="cp-grid"
				role="group"
				aria-label="Named colours"
				onKeyDown={keys}
				onPointerLeave={() => setOver(null)}
			>
				{list.map((one, i) => (
					<button
						key={one.n}
						type="button"
						className={cx("cp-cell", i === on && "cp-cell--on")}
						tabIndex={i === stop ? 0 : -1}
						style={{ background: hexOfRgb(one.rgb), color: inkOn(one.rgb) }}
						aria-label={said(one)}
						aria-pressed={i === on}
						title={one.name}
						onFocus={() => setOver(one)}
						onBlur={() => setOver(null)}
						onPointerEnter={(e) => e.pointerType !== "touch" && setOver(one)}
						onClick={() => {
							setAt(i);
							onGive(one.rgb);
						}}
					>
						{i === on && <Icon name="check" size={16} />}
					</button>
				))}
			</div>
			{list.length === 0 && <p className="cp-note">No colour called that.</p>}
		</>
	);
}

/** A field that shows what is typed while it is typed in, and else what it is given. */
export function ColourField({
	label,
	name,
	shown,
	unit,
	hex = false,
	onType,
}: {
	/** Beside the field, and what a screen reader calls it. */
	label: string;
	name: string;
	shown: string;
	unit?: string;
	/** Letters too: the whole keyboard on a touch screen. */
	hex?: boolean;
	/** Answers whether the text was taken. */
	onType: (text: string) => boolean;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const [bad, setBad] = useState(false);
	return (
		<label className={cx("cp-field", hex && "cp-field--hex", bad && "cp-field--bad")}>
			<span aria-hidden="true">{label}</span>
			<input
				value={draft ?? shown}
				aria-label={unit === "%" ? `${name}, percent` : unit ? `${name}, degrees` : name}
				aria-invalid={bad || undefined}
				inputMode={hex ? undefined : "decimal"}
				autoCapitalize="off"
				autoCorrect="off"
				autoComplete="off"
				spellCheck={false}
				onFocus={(e) => e.currentTarget.select()}
				onChange={(e) => {
					setDraft(e.target.value);
					setBad(!onType(e.target.value));
				}}
				onBlur={() => {
					setDraft(null);
					setBad(false);
				}}
			/>
			{unit && <i aria-hidden="true">{unit}</i>}
		</label>
	);
}

export function HexField({ rgb, onGive }: Pick<PageProps, "rgb" | "onGive">) {
	return (
		<ColourField
			label="#"
			name="Hex"
			hex
			shown={hexOfRgb(rgb).slice(1)}
			onType={(text) => {
				const to = rgbOfHexText(text);
				if (to) onGive(to);
				return to !== null;
			}}
		/>
	);
}

/** The colour's three or four numbers, one way, each typed over. */
export function NumberFields({
	rgb,
	hsv,
	keeps,
	over,
	way,
	one,
	onGive,
}: PageProps & { way: ValueWay; one: boolean }) {
	const values = valuesOf(storedAs(rgb, keeps), hsv, way, one);
	return (
		<>
			{VALUE_WAYS[way].map((name, i) => (
				<ColourField
					key={`${way}:${name}`}
					label={name[0]}
					name={name}
					unit={unitOf(way, i)}
					shown={values[i]}
					onType={(text) => {
						const to = typedValue(rgb, hsv, way, one, i, text, over);
						if (to) onGive(to.rgb, to.hsv);
						return to !== null;
					}}
				/>
			))}
		</>
	);
}

/** Copied, or not: where copying is refused the text is left to select. */
async function copied(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		return false;
	}
}

export function ColourValues({
	stores,
	brick,
	...page
}: PageProps & {
	/** What it is picked for, as it is written: "Part.Color". */
	stores?: string;
	/** The BrickColor kept in place of the colour. */
	brick: NamedColour | null;
}) {
	const { way, one, luau } = useColourPrefs().prefs;
	const { rgb, keeps, onGive } = page;
	const [paste, setPaste] = useState("");
	const read = paste.trim() ? parseColour(paste) : null;
	const [did, setDid] = useState("");
	const code = luauOf(rgb, luau, keeps);
	return (
		<>
			<div className="segmented cp-seg" role="group" aria-label="Numbers as">
				{(Object.keys(VALUE_WAYS) as ValueWay[]).map((value) => (
					<button
						key={value}
						type="button"
						className={cx(value === way && "on")}
						aria-pressed={value === way}
						onClick={() => setColourPrefs({ way: value })}
					>
						{value.toUpperCase()}
					</button>
				))}
			</div>
			<div className="cp-fields">
				<NumberFields {...page} way={way} one={one} />
			</div>
			<div className="cp-fields">
				<HexField rgb={rgb} onGive={onGive} />
				{way === "rgb" && (
					<div className="segmented cp-seg" role="group" aria-label="RGB from">
						{([false, true] as const).map((ones) => (
							<button
								key={String(ones)}
								type="button"
								className={cx(ones === one && "on")}
								aria-pressed={ones === one}
								onClick={() => setColourPrefs({ one: ones })}
							>
								{ones ? "0–1" : "0–255"}
							</button>
						))}
					</div>
				)}
			</div>

			<div className="cp-line">
				<select
					aria-label="Luau, written with"
					value={luau}
					onChange={(e) => {
						setColourPrefs({ luau: e.target.value as LuauWay });
						setDid("");
					}}
				>
					{LUAU_WAYS.map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
				<button
					type="button"
					className="tb"
					onClick={async () => setDid((await copied(code)) ? "Copied" : "Select it to copy")}
				>
					Copy
				</button>
			</div>
			<code className="cp-code">{code}</code>
			<span className="cp-note cp-note--said" role="status">
				{did}
			</span>
			<input
				className="cp-paste"
				placeholder="Paste Luau, hex or a name"
				aria-label="Paste Luau, hex or a name"
				autoCapitalize="off"
				autoCorrect="off"
				autoComplete="off"
				spellCheck={false}
				value={paste}
				onChange={(e) => {
					setPaste(e.target.value);
					const to = parseColour(e.target.value);
					if (to) onGive(to.rgb);
				}}
				onKeyDown={(e) => {
					// Read as it was typed: Enter is for whoever expects to have to say so.
					if (e.key !== "Enter") return;
					e.preventDefault();
					e.stopPropagation();
				}}
			/>
			<span className="cp-note cp-note--said" role="status">
				{!paste.trim()
					? ""
					: read
						? `Read as ${read.as}${read.rgb.some((c) => c < 0) ? ", what was under 0 as 0" : ""}`
						: "That isn't a colour yet"}
			</span>
			{stores && <Stores {...page} stores={stores} brick={brick} />}
		</>
	);
}

/** What is kept of the colour, and the named one nearest to it. */
function Stores({
	rgb,
	keeps,
	stores,
	brick,
	onGive,
}: PageProps & { stores: string; brick: NamedColour | null }) {
	const kept = storedAs(rgb, keeps);
	const whole = storedAs(rgb, "bytes");
	const { colour: near, off } = nearestByEye(kept, PALETTE);
	const reads = nearestBySum(whole);
	const notes = storeNotes(rgb, keeps);
	return (
		<dl className="cp-stores">
			<dt>{stores}</dt>
			<dd>{brick ? `${brick.name} (${brick.n})` : keptText(rgb, keeps)}</dd>
			{notes && (
				<>
					<dt>Note</dt>
					<dd>{notes}</dd>
				</>
			)}
			{keeps === "bytes" && !brick && (
				<>
					<dt>BrickColor</dt>
					<dd>
						{reads.name} ({reads.n})
					</dd>
				</>
			)}
			{off >= 0.05 && (
				<>
					<dt>Nearest</dt>
					<dd>
						<button type="button" className="tb" onClick={() => onGive(near.rgb)}>
							<i style={{ background: hexOfRgb(near.rgb) }} aria-hidden="true" />
							{near.name}
						</button>
						{off < 2 ? " looks the same" : ""}
					</dd>
				</>
			)}
		</dl>
	);
}

/** The numbers kept: bytes as Properties shows them, floats as a script reads them. */
export const keptText = (rgb: readonly number[], keeps: Keeps): string =>
	storedAs(rgb, keeps)
		.map((c) => (keeps === "bytes" ? c : +(c / 255).toFixed(4)))
		.join(", ");

/** What of a colour is not kept, in a few words; "" when all of it is. */
export function storeNotes(rgb: readonly number[], keeps: Keeps): string {
	const past = rgb.some((c) => c > 255 + 1e-6);
	if (past) return keeps === "float" ? "Over 1, and kept so" : "Over 1, held to 1";
	if (keeps === "bytes" && rgb.some((c) => Math.abs(c - Math.round(c)) > 0.01))
		return "Fractions are dropped";
	return "";
}
