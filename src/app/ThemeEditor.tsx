/**
 * The theme editor: over Roswaal itself, which changes as a colour is turned.
 *
 * Three colours are enough, and the rest follows; All Colours has each, and
 * Fonts what it is written in. At the side on a desktop, at the foot on a
 * tablet and a sheet on a phone; its own menu moves it. Roswaal makes room for
 * it, so nothing one is judging by is under it.
 */

import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { VERSION } from "../cli/version.js";
import {
	type AnyRole,
	cleanFont,
	NAME_LONGEST,
	type OwnTheme,
	type Palette,
	paletteOf,
	THREE,
	type Three,
	themeFile,
	themeOfOwn,
} from "../core/ownTheme.js";
import type { FontUse, ThemeFont } from "../core/theme.js";
import { ColourPicker } from "./ColourPicker.jsx";
import { hexOfRgb, type Rgb, rgbOfHexText } from "./colourMath.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { LAYER } from "./layers.js";
import { MenuButton } from "./Menu.jsx";
import { keepTheme, ownThemes } from "./ownThemes.js";
import { useMedia } from "./Popout.jsx";
import { applyTheme } from "./theme.js";
import { cancelEditing, endEditing, type ThemeEditing } from "./themeEditing.js";
import {
	BROUGHT,
	familyOf,
	fontsFor,
	isEven,
	isHere,
	missingFonts,
	missingSaid,
} from "./themeFonts.js";
import { lostWires, readingOf } from "./themeReads.js";
import { download } from "./zip.js";
import "./themeEditor.css";

const PHONE = "(max-width: 599px)";
/** A tablet held in the hands, or any window with little width: the foot leaves more to see. */
const FOOT = "(pointer: coarse), (max-width: 999px)";
const AT_KEY = "roswaal.themeEditor.at";
type At = "side" | "foot" | "sheet";
/** How long after the last change it is written down. */
const SETTLES = 250;

const THREE_ROWS: readonly { key: keyof Three; label: string; what: string }[] = [
	{ key: "ground", label: "Ground", what: "Behind everything" },
	{ key: "text", label: "Text", what: "What you read" },
	{ key: "accent", label: "Accent", what: "What is chosen, and links" },
];

const LABELS: Record<AnyRole, string> = {
	panel: "Panels",
	app: "Window",
	canvas: "Graph",
	input: "Fields",
	text: "Text",
	subText: "Labels",
	dimText: "Hints",
	border: "Lines",
	borderStrong: "Strong lines",
	accent: "Accent",
	select: "Selected",
	ok: "Good",
	warning: "Take care",
	danger: "Wrong",
	nodeBody: "Node",
	nodeBorder: "Node outline",
	wireExec: "Flow wire",
	pure: "Value outline",
	capsule: "Chip",
	capsuleBorder: "Chip outline",
	"code.keyword": "Keywords",
	"code.string": "Text in quotes",
	"code.number": "Numbers",
	"code.comment": "Comments",
	"code.operator": "Signs",
	"code.property": "Properties",
	"code.global": "Globals",
	"code.function": "Functions",
	"code.type": "Types",
};
const GROUPS: readonly { title: string; roles: readonly AnyRole[] }[] = [
	{ title: "Grounds", roles: ["panel", "app", "canvas", "input"] },
	{ title: "Text and lines", roles: ["text", "subText", "dimText", "border", "borderStrong"] },
	{ title: "Marks", roles: ["accent", "select", "ok", "warning", "danger"] },
	{
		title: "Nodes",
		roles: ["nodeBody", "nodeBorder", "wireExec", "pure", "capsule", "capsuleBorder"],
	},
	{
		title: "Code",
		roles: [
			"code.keyword",
			"code.string",
			"code.number",
			"code.comment",
			"code.operator",
			"code.property",
			"code.global",
			"code.function",
			"code.type",
		],
	},
];
const LEAD_OF = Object.fromEntries(
	Object.entries(THREE).map(([key, role]) => [role, key]),
) as Partial<Record<AnyRole, keyof Three>>;

const FONT_ROWS: readonly { use: FontUse; label: string; usual: string }[] = [
	{ use: "ui", label: "Interface", usual: "Roswaal’s own" },
	{ use: "node", label: "Nodes", usual: "As the interface" },
	{ use: "code", label: "Code", usual: "Roswaal’s own" },
];

const rgbOf = (hex: string): Rgb => rgbOfHexText(hex) ?? [0, 0, 0];

function keptAt(): "side" | "foot" | null {
	try {
		const kept = localStorage.getItem(AT_KEY);
		return kept === "side" || kept === "foot" ? kept : null;
	} catch {
		return null;
	}
}

export function ThemeEditor({ editing }: { editing: ThemeEditing }) {
	const [own, setOwn] = useState<OwnTheme | undefined>(() =>
		ownThemes().find((one) => one.id === editing.id),
	);
	const [page, setPage] = useState<"three" | "all" | "fonts">("three");
	const [open, setOpen] = useState<AnyRole | null>("panel");
	/** Turned at each colour come to another way than by its picker, which then starts from it. */
	const [turn, setTurn] = useState(0);
	const [said, setSaid] = useState("");
	const [trouble, setTrouble] = useState(false);
	const phone = useMedia(PHONE);
	const foot = useMedia(FOOT);
	const [asked, setAsked] = useState(keptAt);
	const at: At = phone ? "sheet" : (asked ?? (foot ? "foot" : "side"));

	// Roswaal leaves the room it takes: see themeEditor.css.
	useEffect(() => {
		const root = document.documentElement;
		root.dataset.themeEditor = at;
		dispatchEvent(new Event("resize"));
		return () => {
			delete root.dataset.themeEditor;
			dispatchEvent(new Event("resize"));
		};
	}, [at]);

	// Painted at once, and written down once the hand rests.
	const latest = useRef(own);
	latest.current = own;
	const waiting = useRef<number | undefined>(undefined);
	const keepNow = useRef(() => {});
	keepNow.current = () => {
		if (waiting.current === undefined) return;
		window.clearTimeout(waiting.current);
		waiting.current = undefined;
		if (latest.current) setTrouble(!keepTheme(latest.current));
	};
	useEffect(() => {
		const keep = () => keepNow.current();
		window.addEventListener("pagehide", keep);
		return () => window.removeEventListener("pagehide", keep);
	}, []);
	const change = (to: Partial<OwnTheme>) => {
		if (!own) return;
		const next = { ...own, ...to };
		latest.current = next;
		setOwn(next);
		applyTheme(themeOfOwn(next));
		window.clearTimeout(waiting.current);
		waiting.current = window.setTimeout(() => keepNow.current(), SETTLES);
	};

	const palette = useMemo(() => own && paletteOf(own), [own]);
	if (!own || !palette) return null;

	const put = (role: AnyRole, hex: string) => {
		const lead = LEAD_OF[role];
		change(
			lead ? { three: { ...own.three, [lead]: hex } } : { hand: { ...own.hand, [role]: hex } },
		);
	};
	const mend = (role: AnyRole, hex: string) => {
		put(role, hex);
		setTurn((n) => n + 1);
		setSaid(`${LABELS[role]} mended.`);
	};
	const letFollow = (role: AnyRole) => {
		const { [role]: _was, ...hand } = own.hand;
		change({ hand });
		setTurn((n) => n + 1);
		setSaid(`${LABELS[role]} follows the others again.`);
	};
	const done = () => {
		window.clearTimeout(waiting.current);
		// No name is no name: as it was before, or what it was made from.
		const name = own.name.trim() || editing.before?.name || "My theme";
		if (!keepTheme({ ...own, name })) return setTrouble(true);
		endEditing();
	};
	const cancel = () => {
		window.clearTimeout(waiting.current);
		waiting.current = undefined;
		cancelEditing();
	};
	const toggle = (role: AnyRole) => setOpen(open === role ? null : role);
	const picker = (role: AnyRole) => (
		<div className="te-picker">
			<ColourPicker
				key={`${role} ${turn}`}
				inline
				live
				form="compact"
				value={rgbOf(palette[role])}
				label={LEAD_OF[role] ? labelOfLead(role) : LABELS[role]}
				onChange={(rgb) => put(role, hexOfRgb(rgb))}
				onCommit={(rgb) => put(role, hexOfRgb(rgb))}
				onCancel={() => setOpen(null)}
			/>
			<Read role={role} of={palette} onMend={(hex) => mend(role, hex)} />
		</div>
	);
	const lost = lostWires(palette.canvas);
	const pale = (["text", "accent"] as const).filter((role) => readingOf(role, palette)?.mended);
	const notes = (
		<>
			{pale
				.filter((role) => role !== open)
				.map((role) => (
					<Read key={role} role={role} of={palette} onMend={(hex) => mend(role, hex)} named />
				))}
			{lost.length > 0 && (
				<p className="te-note" role="note">
					<Icon name="warning" size={16} />
					<span>
						{lost.join(", ")} wires are hard to see on this graph. Their colours are the same in
						every theme. Another <b>Graph</b>, in All Colours, shows them.
					</span>
				</p>
			)}
		</>
	);

	const three =
		at === "side" ? (
			<ul className="te-rows">
				{THREE_ROWS.map(({ key, label, what }) => {
					const role = THREE[key];
					return (
						<li key={key}>
							<Colour
								label={label}
								hex={palette[role]}
								open={open === role}
								said={what}
								onOpen={() => toggle(role)}
							/>
							{open === role && picker(role)}
						</li>
					);
				})}
			</ul>
		) : (
			<>
				{at === "sheet" && <Chips of={palette} open={open} onOpen={setOpen} />}
				{open && LEAD_OF[open] && picker(open)}
			</>
		);
	const all = (
		<>
			{GROUPS.map(({ title, roles }) => (
				<section key={title} aria-label={title}>
					<h4>{title}</h4>
					<ul className="te-rows">
						{roles.map((role) => {
							const byHand = own.hand[role] !== undefined;
							return (
								<li key={role}>
									<Colour
										label={LABELS[role]}
										hex={palette[role]}
										open={open === role}
										said={LEAD_OF[role] ? undefined : byHand ? "Set by you" : "Follows"}
										onOpen={() => toggle(role)}
										onFollow={byHand ? () => letFollow(role) : undefined}
									/>
									{open === role && picker(role)}
								</li>
							);
						})}
					</ul>
				</section>
			))}
			<p className="te-quiet">
				The colours of pins and kinds of node are the same in every theme, so that anybody can read
				a graph.
			</p>
		</>
	);
	const body =
		page === "three" ? (
			<>
				{three}
				{notes}
				{at === "side" && <p className="te-quiet">The other colours follow these three.</p>}
			</>
		) : page === "all" ? (
			<>
				{notes}
				{all}
			</>
		) : (
			<Fonts of={own} onFonts={(fonts) => change({ fonts })} />
		);

	const go = (to: typeof page) => {
		setPage(to);
		if (to === "three" && !(open && LEAD_OF[open])) setOpen(at === "side" ? null : "panel");
	};
	const tabs = (
		<div className="segmented te-tabs" role="group" aria-label="What to change">
			{(
				[
					["three", "Three Colours"],
					["all", "All Colours"],
					["fonts", "Fonts"],
				] as const
			).map(([to, label]) => (
				<button
					key={to}
					type="button"
					className={cx(page === to && "on")}
					aria-pressed={page === to}
					onClick={() => go(to)}
				>
					{label}
				</button>
			))}
		</div>
	);
	const name = (
		<input
			className="te-name"
			aria-label="The theme’s name"
			value={own.name}
			maxLength={NAME_LONGEST}
			spellCheck={false}
			autoComplete="off"
			onChange={(e) => change({ name: e.target.value })}
		/>
	);
	const place = (to: "side" | "foot") => {
		setAsked(to);
		try {
			localStorage.setItem(AT_KEY, to);
		} catch {
			// Until the next reload, then.
		}
	};
	const more = (
		<MenuButton
			label={<Icon name="more" size={16} />}
			title="More for this theme"
			align="end"
			side={at === "foot" ? "above" : "below"}
			className="icon-only te-more"
			chevron={false}
			sections={[
				{
					entries: [
						!phone && {
							label: "At the Side",
							checked: at === "side",
							run: () => place("side"),
						},
						!phone && {
							label: "At the Foot",
							checked: at === "foot",
							run: () => place("foot"),
						},
					],
				},
				{
					entries: [
						{
							label: "Export…",
							icon: "export",
							run: () => {
								const file = themeFile(own, VERSION);
								download(new Blob([file.text], { type: "application/json" }), file.name);
							},
						},
					],
				},
			]}
		/>
	);
	const ends = (
		<>
			<button type="button" className="tb" onClick={cancel}>
				Cancel
			</button>
			<button type="button" className="tb primary" onClick={done}>
				Done
			</button>
		</>
	);
	// Its own words stay readable whatever is picked, so that there is always a way back.
	const words = readingOf("text", palette)?.mended;
	const safe = words
		? ({ "--fg": words, "--fg-muted": words, "--fg-faint": words } as CSSProperties)
		: {};
	const kept = trouble && (
		<p className="te-note" role="alert">
			<Icon name="warning" size={16} />
			<span>The browser would not keep this. Export it, or it is gone when the page closes.</span>
		</p>
	);
	return (
		<section
			className={cx("te", `te--${at}`)}
			style={{ zIndex: LAYER.menu - 1, ...safe }}
			aria-label="Theme editor"
		>
			{at === "foot" ? (
				<>
					<div className="te-over">
						{kept}
						{body}
					</div>
					<div className="te-bar">
						{name}
						<Chips
							of={palette}
							open={page === "three" ? open : null}
							onOpen={(role) => {
								setPage("three");
								setOpen(page === "three" && open === role ? null : role);
							}}
						/>
						{(
							[
								["all", "All Colours"],
								["fonts", "Fonts"],
							] as const
						).map(([to, label]) => (
							<button
								key={to}
								type="button"
								className={cx("tb te-page", page === to && "on")}
								aria-pressed={page === to}
								onClick={() => go(page === to ? "three" : to)}
							>
								{label}
							</button>
						))}
						{more}
						{ends}
					</div>
				</>
			) : (
				<>
					<header className="te-head">
						{at === "side" && <Icon name="palette" size={16} />}
						{name}
						{more}
						{at === "sheet" && ends}
					</header>
					{tabs}
					<div className="te-body">
						{kept}
						{body}
					</div>
					{at === "side" && <footer className="te-foot">{ends}</footer>}
				</>
			)}
			<span className="visually-hidden" role="status">
				{said}
			</span>
		</section>
	);
}

const labelOfLead = (role: AnyRole): string =>
	THREE_ROWS.find(({ key }) => THREE[key] === role)?.label ?? LABELS[role];

/** One colour's row: its name, the colour, and what it goes by. */
function Colour({
	label,
	hex,
	open,
	said,
	onOpen,
	onFollow,
}: {
	label: string;
	hex: string;
	open: boolean;
	said?: string;
	onOpen: () => void;
	/** Set by hand: has it follow the others again. */
	onFollow?: () => void;
}) {
	return (
		<div className={cx("te-row", open && "on")}>
			<button type="button" className="te-pick" aria-expanded={open} onClick={onOpen}>
				<i style={{ background: hex }} aria-hidden="true" />
				<b>{label}</b>
				<small>
					{said && <span>{said}</span>}
					{hex}
				</small>
			</button>
			{onFollow && (
				<button
					type="button"
					className="te-follow"
					title="Follow the others again"
					aria-label={`${label}: follow the others again`}
					onClick={onFollow}
				>
					<Icon name="undo" size={16} />
				</button>
			)}
		</div>
	);
}

/** The three in a line, where there is no room for rows. */
function Chips({
	of,
	open,
	onOpen,
}: {
	of: Palette;
	open: AnyRole | null;
	onOpen: (role: AnyRole) => void;
}) {
	return (
		<div className="te-chips" role="group" aria-label="Three colours">
			{THREE_ROWS.map(({ key, label }) => (
				<button
					key={key}
					type="button"
					className={cx("te-chip", open === THREE[key] && "on")}
					aria-pressed={open === THREE[key]}
					onClick={() => onOpen(THREE[key])}
				>
					<i style={{ background: of[THREE[key]] }} aria-hidden="true" />
					{label}
				</button>
			))}
		</div>
	);
}

/** How well a colour can be read, and the press that mends it. */
function Read({
	role,
	of,
	onMend,
	named,
}: {
	role: AnyRole;
	of: Palette;
	onMend: (hex: string) => void;
	/** Not under its own picker, and so said whose it is. */
	named?: boolean;
}) {
	const read = readingOf(role, of);
	if (!read) return null;
	const { ratio, on, needs, mended } = read;
	const by = `${ratio.toFixed(1)} to 1 on ${LABELS[on]}`;
	if (!mended)
		return (
			<p className="te-read">
				<Icon name="check" size={16} />
				{by}: easy to {needs >= 4.5 ? "read" : "see"}
			</p>
		);
	return (
		<div className="te-read low">
			<Icon name="warning" size={16} />
			<span>
				{named && `${labelOfLead(role)}: `}
				{by}. {needs} is easy to {needs >= 4.5 ? "read" : "see"}.
			</span>
			<i style={{ background: of[role] }} aria-hidden="true" />
			<Icon name="chevron" size={12} rotate={-90} />
			<i style={{ background: mended }} aria-hidden="true" />
			<button type="button" className="tb" onClick={() => onMend(mended)}>
				Mend It
			</button>
		</div>
	);
}

/** The three fonts, and the list one of them is picked from. */
function Fonts({ of, onFonts }: { of: OwnTheme; onFonts: (fonts: OwnTheme["fonts"]) => void }) {
	const [picking, setPicking] = useState<FontUse | null>(null);
	const missing = missingFonts(of.fonts);
	if (picking) {
		const { label, usual } = FONT_ROWS.find(({ use }) => use === picking)!;
		return (
			<FontList
				use={picking}
				label={label}
				usual={usual}
				font={of.fonts[picking]}
				onBack={() => setPicking(null)}
				onPick={(font) => {
					const { [picking]: _was, ...rest } = of.fonts;
					onFonts(font ? { ...rest, [picking]: font } : rest);
				}}
			/>
		);
	}
	return (
		<>
			{FONT_ROWS.map(({ use, label, usual }) => {
				const font = of.fonts[use];
				const gone = missing.find((one) => one.use === use);
				return (
					<section key={use} aria-label={label}>
						<h4>{label}</h4>
						<button type="button" className="te-font" onClick={() => setPicking(use)}>
							<span style={font && !gone ? { fontFamily: familyOf(font.name) } : undefined}>
								{font?.name ?? usual}
							</span>
							<Icon name="chevron" size={14} rotate={-90} />
						</button>
						{gone && (
							<p className="te-note" role="note">
								<Icon name="warning" size={16} />
								<span>{missingSaid(gone)}</span>
							</p>
						)}
					</section>
				);
			})}
			<p className="te-quiet">
				A theme only names its fonts. Whoever has none of that name sees what you pick instead of
				it.
			</p>
		</>
	);
}

const SAMPLE = "Stopped at the second bridge, 24 lamps";

function FontList({
	use,
	label,
	usual,
	font,
	onBack,
	onPick,
}: {
	use: FontUse;
	label: string;
	usual: string;
	font: ThemeFont | undefined;
	onBack: () => void;
	onPick: (font: ThemeFont | undefined) => void;
}) {
	const { brought, here } = useMemo(() => fontsFor(use), [use]);
	const known = font && (brought.includes(font.name) || here.includes(font.name));
	const [typed, setTyped] = useState(font && !known ? font.name : "");
	const name = cleanFont(typed);
	const found = name !== undefined && isHere(name);
	const pick = (to: string) =>
		onPick({ name: to, ...(font?.instead ? { instead: font.instead } : {}) });
	const face = (one: string) => (
		<button
			key={one}
			type="button"
			className={cx("te-face", font?.name === one && "on")}
			aria-pressed={font?.name === one}
			onClick={() => pick(one)}
		>
			<small>{one}</small>
			<span style={{ fontFamily: familyOf(one) }}>{SAMPLE}</span>
		</button>
	);
	const code = use === "code";
	const stands = BROUGHT.filter((one) => !!one.code === code && one.name !== font?.name);
	return (
		<>
			<div className="te-back">
				<button
					type="button"
					className="tb icon-only"
					title="Back"
					aria-label="Back"
					onClick={onBack}
				>
					<Icon name="back" size={16} />
				</button>
				<b>{label}</b>
			</div>
			<button
				type="button"
				className={cx("te-face", !font && "on")}
				aria-pressed={!font}
				onClick={() => onPick(undefined)}
			>
				<small>{usual}</small>
			</button>
			<section aria-label="Comes with Roswaal">
				<h4>Comes with Roswaal</h4>
				{brought.map(face)}
			</section>
			<section aria-label="On this device">
				<h4>On this device</h4>
				{here.map(face)}
				<form
					className="te-type"
					onSubmit={(e) => {
						e.preventDefault();
						if (name) pick(name);
					}}
				>
					<input
						value={typed}
						placeholder="Another, by its name"
						aria-label="Another font, by its name"
						autoComplete="off"
						spellCheck={false}
						maxLength={60}
						onChange={(e) => setTyped(e.target.value)}
					/>
					<button type="submit" className="tb" disabled={!name}>
						Use
					</button>
				</form>
				{name && (
					<p className="te-quiet" role="status">
						{found
							? code && !isEven(familyOf(name))
								? `${name} is here, but its letters differ in width: code will not line up.`
								: `${name} is on this device.`
							: `${name} isn’t on this device.`}
					</p>
				)}
			</section>
			{font && !BROUGHT.some((one) => one.name === font.name) && (
				<label className="te-instead">
					<span>Where it is missing</span>
					<select
						className="tb"
						value={font.instead ?? ""}
						onChange={(e) =>
							onPick({
								name: font.name,
								...(e.target.value ? { instead: e.target.value } : {}),
							})
						}
					>
						<option value="">Roswaal’s own</option>
						{stands.map((one) => (
							<option key={one.name} value={one.name}>
								{one.name}
							</option>
						))}
					</select>
				</label>
			)}
		</>
	);
}
