/**
 * Settings › Appearance › Themes: one's own first, and Roswaal's. Every card
 * is a picture of the theme, put on at a press, with what can be done with it
 * under it. Nobody starts from an empty page: a theme is a copy of another.
 */

import {
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

import { VERSION } from "../cli/version.js";
import {
	copyOf,
	FILE_MOST,
	freeThemeName,
	type OwnTheme,
	ownKey,
	readThemeFile,
	THEMES_MOST,
	themeFile,
	themeOfOwn,
} from "../core/ownTheme.js";
import { type Theme, themeKey } from "../core/theme.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { MenuButton } from "./Menu.jsx";
import { dropTheme, keepTheme, newThemeId, onOwnThemes, ownThemes } from "./ownThemes.js";
import { nodeColor, pinColor } from "./palette.js";
import { BY_DAY_AND_NIGHT } from "./preferences.js";
import { noteChanged } from "./settingsChanged.js";
import type { Setters } from "./settingsControls.jsx";
import { says } from "./settingsList.js";
import { Search } from "./settingsParts.jsx";
import { WORDS } from "./settingWords.js";
import { showToast } from "./Toast.jsx";
import { BUILTIN_THEMES, DAY_AND_NIGHT, findTheme } from "./theme.js";
import { CLASSIC_SYSTEM, DEVICE_PAIR } from "./themeChoices.js";
import { editTheme } from "./themeEditing.js";
import { missingFonts, missingSaid } from "./themeFonts.js";
import { download } from "./zip.js";

/** How long the empty place in the grid is held before what is behind it shows. */
const HOLD_TO_FIND_MS = 1200;

const named = (name: string): Theme =>
	BUILTIN_THEMES.find((t) => t.name === name) ?? BUILTIN_THEMES[0];

/** What a file gave, waiting for a yes. */
type Offered = Extract<ReturnType<typeof readThemeFile>, { ok: true }>;

export function ThemeCards({
	prefs,
	onPrefs,
	onClose,
}: Pick<Setters, "prefs" | "onPrefs"> & { onClose: () => void }) {
	const { query, page } = useContext(Search);
	const mine = useSyncExternalStore(onOwnThemes, ownThemes, ownThemes);
	const schemes = useMemo(
		() =>
			BUILTIN_THEMES.filter((t) => !t.hidden || prefs.foundThemes.includes(t.name)).sort(
				(a, b) => a.order - b.order || a.name.localeCompare(b.name),
			),
		[prefs.foundThemes],
	);
	const chosen = schemes.find((t) => themeKey(t) === prefs.theme);
	const [asking, setAsking] = useState<string | null>(null);
	const [offered, setOffered] = useState<Offered | null>(null);
	const [trouble, setTrouble] = useState<string | null>(null);
	const file = useRef<HTMLInputElement>(null);

	const wear = (theme: string | null) => {
		if (theme !== prefs.theme) noteChanged("theme");
		onPrefs({ theme });
		for (const one of missingFonts(findTheme(theme)?.fonts))
			showToast({ title: missingSaid(one), tone: "warn", icon: "warning" });
	};
	const nameFree = (name: string) =>
		freeThemeName(name, [...mine.map((one) => one.name), ...schemes.map((one) => one.name)]);
	const edit = (own: OwnTheme, made: boolean) => {
		if (!editTheme(own, made)) return setTrouble(FULL);
		noteChanged("theme");
		onClose();
	};
	const copy = (theme: Theme) => edit(copyOf(theme, newThemeId(), nameFree(theme.name)), true);
	const read = async (from: File) => {
		setTrouble(null);
		// Not read at all where it could be no theme: a film picked by mistake is gigabytes.
		const found: ReturnType<typeof readThemeFile> =
			from.size > FILE_MOST
				? { ok: false, error: "This file is too large to be a theme." }
				: readThemeFile(await from.text(), newThemeId());
		if (found.ok) setOffered(found);
		else setTrouble(found.error);
	};
	const take = (own: OwnTheme) => {
		if (!keepTheme(own)) return setTrouble(FULL);
		setOffered(null);
		wear(ownKey(own.id));
	};
	if (query && !page && !says(WORDS.theme, query)) return null;

	const classic = schemes.findIndex((t) => t.name.startsWith("Classic"));
	const card = (theme: Theme) => (
		<Card
			key={theme.name}
			name={theme.name}
			what={theme.credit ?? " "}
			on={prefs.theme === themeKey(theme)}
			onWear={() => wear(themeKey(theme))}
			picture={<ThemeSwatch theme={theme} />}
		>
			<button type="button" onClick={() => copy(theme)} aria-label={`Make a copy of ${theme.name}`}>
				Make a Copy
			</button>
		</Card>
	);
	return (
		<div className="themes" data-setting="theme">
			<div className="themes-head">
				<h3>Yours</h3>
				<button type="button" className="tb" onClick={() => file.current?.click()}>
					Import a Theme…
				</button>
				<input
					ref={file}
					type="file"
					accept=".json,application/json"
					hidden
					onChange={(e) => {
						const from = e.target.files?.[0];
						e.target.value = "";
						if (from) void read(from);
					}}
				/>
			</div>
			{trouble && (
				<p className="themes-trouble" role="alert">
					{trouble}
				</p>
			)}
			{offered && (
				<Offer
					offered={offered}
					same={mine.find((one) => one.name.toLowerCase() === offered.own.name.toLowerCase())}
					free={nameFree(offered.own.name)}
					onTake={take}
					onClose={() => setOffered(null)}
				/>
			)}
			{mine.length === 0 ? (
				<p className="themes-none">
					None yet. Press Make a Copy on a theme below, and it is yours to change.
				</p>
			) : (
				<div className="theme-grid">
					{mine.map((own) => {
						const theme = themeOfOwn(own);
						const key = ownKey(own.id);
						return (
							<Card
								key={own.id}
								name={own.name}
								what={theme.credit ?? "Yours"}
								on={prefs.theme === key}
								onWear={() => wear(key)}
								picture={<ThemeSwatch theme={theme} />}
							>
								{asking === own.id ? (
									<>
										<button type="button" onClick={() => setAsking(null)}>
											Keep
										</button>
										<button
											type="button"
											className="danger"
											aria-label={`Delete ${own.name}: it cannot be brought back`}
											onClick={() => {
												setAsking(null);
												if (prefs.theme === key) wear(BY_DAY_AND_NIGHT);
												dropTheme(own.id);
											}}
										>
											Delete It
										</button>
									</>
								) : (
									<>
										<button
											type="button"
											aria-label={`Edit ${own.name}`}
											onClick={() => edit(own, false)}
										>
											Edit
										</button>
										<MenuButton
											label={<Icon name="more" size={16} />}
											title={`More for ${own.name}`}
											align="end"
											className="icon-only theme-more"
											chevron={false}
											sections={[
												{
													entries: [
														{ label: "Make a Copy", icon: "copy", run: () => copy(theme) },
														{
															label: "Export…",
															icon: "export",
															run: () => {
																const out = themeFile(own, VERSION);
																download(
																	new Blob([out.text], { type: "application/json" }),
																	out.name,
																);
															},
														},
													],
												},
												{
													entries: [
														{
															label: "Delete…",
															icon: "remove",
															danger: true,
															run: () => setAsking(own.id),
														},
													],
												},
											]}
										/>
									</>
								)}
							</Card>
						);
					})}
				</div>
			)}

			<div className="themes-head">
				<h3>With Roswaal</h3>
			</div>
			<div className="theme-grid">
				<Card
					name={DEVICE_PAIR.name}
					what={DEVICE_PAIR.what}
					on={prefs.theme === DEVICE_PAIR.key}
					onWear={() => wear(DEVICE_PAIR.key)}
					picture={<Pair day={named(DAY_AND_NIGHT.day)} night={named(DAY_AND_NIGHT.night)} />}
				/>
				{schemes.slice(0, classic).map(card)}
				<Card
					name={CLASSIC_SYSTEM.name}
					what={CLASSIC_SYSTEM.what}
					on={prefs.theme === null}
					onWear={() => wear(null)}
					picture={<Pair day={named("Classic Day")} night={named("Classic Night")} />}
				/>
				{schemes.slice(classic).map(card)}
				<EmptyPlace prefs={prefs} onPrefs={onPrefs} onWear={wear} />
			</div>

			{chosen?.source && (
				<p className="settings-note">
					<strong>{chosen.name}</strong> comes from{" "}
					<a href={chosen.source} target="_blank" rel="noreferrer">
						{chosen.source.replace(/^https:\/\//, "")}
					</a>
					{chosen.licence
						? ` and is ${chosen.licence.spdx}. Its licence is under About, in full.`
						: "."}
				</p>
			)}
		</div>
	);
}

const FULL = `The browser would not keep another theme. It keeps ${THEMES_MOST} at most: delete one, or free some space.`;

function Card({
	name,
	what,
	on,
	onWear,
	picture,
	children,
}: {
	name: string;
	what: string;
	on: boolean;
	onWear: () => void;
	picture: ReactNode;
	/** What can be done with it. */
	children?: ReactNode;
}) {
	return (
		<div className={cx("theme-card", on && "on")}>
			<button type="button" className="theme-wear" aria-pressed={on} onClick={onWear}>
				{picture}
				<span className="theme-name">{name}</span>
				<span className="theme-credit" title={what}>
					{what}
				</span>
			</button>
			<div className="theme-does">{children}</div>
		</div>
	);
}

/** A theme from a file, looked through: what it is, what was left out, and a yes. */
function Offer({
	offered: { own, left, missing },
	same,
	free,
	onTake,
	onClose,
}: {
	offered: Offered;
	/** One's own of the same name. */
	same: OwnTheme | undefined;
	/** The name it takes beside that one. */
	free: string;
	onTake: (own: OwnTheme) => void;
	onClose: () => void;
}) {
	const theme = themeOfOwn(own);
	const gone = missingFonts(own.fonts);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => box.current?.focus(), []);
	const lines = [
		...(missing > 0
			? [
					`${missing} ${missing === 1 ? "colour was" : "colours were"} missing, and worked out from the rest.`,
				]
			: []),
		...gone.map(missingSaid),
		...(left.length > 0 ? [`Left out, as Roswaal does not know it: ${left.join(", ")}.`] : []),
		...(same ? [`You have a theme called ${same.name} already.`] : []),
	];
	return (
		<div
			ref={box}
			className="theme-offer"
			role="group"
			aria-label={`Import ${own.name}`}
			tabIndex={-1}
		>
			<ThemeSwatch theme={theme} />
			<div>
				<b>{own.name}</b>
				{theme.credit && <span>{theme.credit}</span>}
				<ul>
					{lines.length === 0 && (
						<li>
							<Icon name="check" size={16} />
							All of it can be used.
						</li>
					)}
					{lines.map((line) => (
						<li key={line} className="warn">
							<Icon name="warning" size={16} />
							<span>{line}</span>
						</li>
					))}
				</ul>
				<div className="theme-offer-does">
					<button type="button" className="tb" onClick={onClose}>
						Cancel
					</button>
					{same && (
						<button type="button" className="tb" onClick={() => onTake({ ...own, id: same.id })}>
							Replace It
						</button>
					)}
					<button
						type="button"
						className="tb primary"
						onClick={() => onTake({ ...own, name: same ? free : own.name })}
					>
						{same ? `Add as ${free}` : "Add Theme"}
					</button>
				</div>
			</div>
		</div>
	);
}

/**
 * A scheme kept as a surprise, still to be found: the grid's last place is
 * left empty for it, and holding that place, or Shift + Alt + F1 while this
 * page is open, finds it.
 */
function EmptyPlace({
	prefs,
	onPrefs,
	onWear,
}: Pick<Setters, "prefs" | "onPrefs"> & { onWear: (theme: string) => void }) {
	const unfound = BUILTIN_THEMES.find((t) => t.hidden && !prefs.foundThemes.includes(t.name));
	const [holding, setHolding] = useState(false);
	const [found, setFound] = useState<string | null>(null);
	const hold = useRef<number | null>(null);
	const find = useCallback(() => {
		if (!unfound) return;
		onPrefs({ foundThemes: [...prefs.foundThemes, unfound.name] });
		setFound(unfound.name);
		setHolding(false);
	}, [unfound, prefs.foundThemes, onPrefs]);
	const letGo = useCallback(() => {
		if (hold.current !== null) window.clearTimeout(hold.current);
		hold.current = null;
		setHolding(false);
	}, []);
	useEffect(() => {
		if (!unfound) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "F1" || !e.shiftKey || !e.altKey) return;
			e.preventDefault();
			find();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [unfound, find]);
	useEffect(() => letGo, [letGo]);
	return (
		<>
			{unfound && (
				<div
					className={cx("theme-slot", holding && "holding")}
					aria-hidden
					onPointerDown={(e) => {
						if (e.button !== 0) return;
						setHolding(true);
						hold.current = window.setTimeout(find, HOLD_TO_FIND_MS);
					}}
					onPointerUp={letGo}
					onPointerLeave={letGo}
					onPointerCancel={letGo}
					onContextMenu={(e) => e.preventDefault()}
				>
					{holding && <DiskGlyph />}
				</div>
			)}
			{found && (
				<div className="theme-found" role="status">
					<div className="theme-found-title">{found}</div>
					<p>A theme was in the empty place all along.</p>
					<div className="theme-found-actions">
						<button
							className="on"
							onClick={() => {
								onWear(found);
								setFound(null);
							}}
						>
							Use it
						</button>
						<button onClick={() => setFound(null)}>Not now</button>
					</div>
				</div>
			)}
		</>
	);
}

/**
 * A miniature of the thing being themed.
 *
 * A row of swatches tells you the colours; it does not tell you what the editor
 * will look like, which is the actual question. So this draws the smallest
 * honest version of the canvas — ground, one node, both kinds of wire — using
 * the scheme's own values directly rather than through the custom properties,
 * which is what lets seven of them sit on one page at once.
 *
 * The node header is a category colour from `palette.ts` and deliberately does
 * not vary between cards: it is showing the reader the part a theme leaves
 * alone.
 */
export function ThemeSwatch({ theme }: { theme: Theme }) {
	const c = theme.colors;
	const header = nodeColor({ category: "Roblox" });
	return (
		<svg className="theme-swatch" viewBox="0 0 160 78" role="img" aria-hidden>
			<rect x="0" y="0" width="160" height="78" fill={c.canvas} />
			<rect x="0" y="0" width="160" height="14" fill={c.panel} />
			<rect x="0" y="13.5" width="160" height="0.5" fill={c.border} />
			<circle cx="8" cy="7" r="3" fill={c.accent} />
			<rect x="16" y="5" width="26" height="4" rx="2" fill={c.subText} />
			<rect x="46" y="5" width="16" height="4" rx="2" fill={c.dimText} />

			{/* An execution wire into the node, and a data wire out of it. */}
			<path d="M4 40 C 22 40, 24 34, 38 34" stroke={c.wireExec} strokeWidth="2" fill="none" />
			<path
				d="M110 46 C 126 46, 128 56, 150 56"
				stroke={pinColor("number", "data")}
				strokeWidth="1.5"
				fill="none"
			/>

			<g>
				<rect x="38" y="24" width="72" height="34" rx="4" fill={c.nodeBody} stroke={c.nodeBorder} />
				<path d="M38 28 a4 4 0 0 1 4 -4 h64 a4 4 0 0 1 4 4 v6 h-72 z" fill={header} />
				<rect x="44" y="27" width="30" height="4" rx="2" fill="#ffffff" opacity="0.8" />
				<rect x="44" y="40" width="22" height="3" rx="1.5" fill={c.subText} />
				<rect x="44" y="48" width="16" height="3" rx="1.5" fill={c.dimText} />
				<circle cx="110" cy="46" r="3" fill={pinColor("Instance", "data")} />
			</g>

			<rect x="0" y="64" width="160" height="14" fill={c.app} />
			<rect x="6" y="69" width="40" height="4" rx="2" fill={c.text} />
			<rect x="50" y="69" width="14" height="4" rx="2" fill={c.ok} />
			<rect x="68" y="69" width="14" height="4" rx="2" fill={c.danger} />
		</svg>
	);
}

/** A disk going in, drawn while the empty place is held. */
function DiskGlyph() {
	return (
		<svg className="theme-slot-disk" viewBox="0 0 32 32" aria-hidden>
			<rect x="4" y="3" width="24" height="26" fill="#ffffff" stroke="#000022" strokeWidth="1.5" />
			<rect x="9" y="3" width="14" height="9" fill="#000022" />
			<rect x="17" y="5" width="3" height="5" fill="#ffffff" />
			<rect x="8" y="16" width="16" height="10" fill="#ff8800" />
		</svg>
	);
}

/** A card for two themes, which is worn being the device's to say: both, split down the middle. */
function Pair({ day, night }: { day: Theme; night: Theme }) {
	return (
		<span className="theme-swatch-pair">
			<span className="half">
				<ThemeSwatch theme={day} />
			</span>
			<span className="half right">
				<ThemeSwatch theme={night} />
			</span>
		</span>
	);
}
