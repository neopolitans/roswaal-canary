/** The two pages of Settings that are not rows of settings: Themes, and About. */

import {
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { CARRIED_LICENCES } from "../core/licenceData.js";
import type { Theme } from "../core/theme.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { BundledNotices, LicenceDetail } from "./LicenceView.jsx";
import { nodeColor, pinColor } from "./palette.js";
import { noteChanged } from "./settingsChanged.js";
import type { Setters } from "./settingsControls.jsx";
import { matches, says } from "./settingsList.js";
import { Group, Search } from "./settingsParts.jsx";
import { WORDS } from "./settingWords.js";
import { BUILTIN_THEMES } from "./theme.js";

/** How long the empty place in the grid is held before what is behind it shows. */
const HOLD_TO_FIND_MS = 1200;

/** Settings › Appearance › Themes: every scheme as a card. */
export function ThemeCards({ prefs, onPrefs }: Pick<Setters, "prefs" | "onPrefs">) {
	const { query, page } = useContext(Search);
	const schemes = useMemo(
		() =>
			BUILTIN_THEMES.filter((t) => !t.hidden || prefs.foundThemes.includes(t.name)).sort(
				(a, b) => a.order - b.order || a.name.localeCompare(b.name),
			),
		[prefs.foundThemes],
	);
	const chosen = schemes.find((t) => t.name === prefs.theme);
	// A scheme kept as a surprise, still to be found: the grid's next place is
	// left empty for it, and holding that place, or Shift + Alt + F1 while
	// this page is open, finds it.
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
			// F1 is the browser's help otherwise.
			e.preventDefault();
			find();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [unfound, find]);
	useEffect(() => letGo, [letGo]);
	const wear = (theme: string | null) => {
		if (theme !== prefs.theme) noteChanged("theme");
		onPrefs({ theme });
	};
	if (query && !page && !says(WORDS.theme, query)) return null;

	return (
		<>
			<div className="theme-grid" data-setting="theme">
				<button
					className={cx("theme-card", prefs.theme === null && "on")}
					onClick={() => wear(null)}
				>
					<SystemSwatch />
					<span className="theme-name">Follow the system</span>
					<span className="theme-credit">Light or dark, whichever your OS is set to</span>
				</button>

				{schemes.map((theme) => (
					<button
						key={theme.name}
						className={cx("theme-card", prefs.theme === theme.name && "on")}
						onClick={() => wear(theme.name)}
					>
						<ThemeSwatch theme={theme} />
						<span className="theme-name">{theme.name}</span>
						<span className="theme-credit">{theme.credit ?? " "}</span>
					</button>
				))}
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
			</div>

			{found && (
				<div className="theme-found" role="status">
					<div className="theme-found-title">{found}</div>
					<p>A theme was in the empty place all along.</p>
					<div className="theme-found-actions">
						<button
							className="on"
							onClick={() => {
								wear(found);
								setFound(null);
							}}
						>
							Use it
						</button>
						<button onClick={() => setFound(null)}>Not now</button>
					</div>
				</div>
			)}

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
function ThemeSwatch({ theme }: { theme: Theme }) {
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

/** The one card that cannot draw a palette, because it has two. */
function SystemSwatch() {
	const light = BUILTIN_THEMES.find((t) => !t.dark) ?? BUILTIN_THEMES[0];
	const dark = BUILTIN_THEMES.find((t) => t.dark) ?? BUILTIN_THEMES[0];
	return (
		<span className="theme-swatch-pair">
			<span className="half">
				<ThemeSwatch theme={light} />
			</span>
			<span className="half right">
				<ThemeSwatch theme={dark} />
			</span>
		</span>
	);
}

/** Settings › About: how Roswaal is made, and the licences it carries. */
export function About() {
	return (
		<>
			<Made />
			<Licences />
		</>
	);
}

/**
 * A disclosure, not an attribution. Nothing of Anthropic's is in Roswaal and no
 * licence asks for this; it is said because a reader is owed it. The same two
 * sentences are under the attributions list in the docs and in the README.
 */
function Made() {
	const { query, page } = useContext(Search);
	if (query && !page && !matches(query, "How Roswaal is made maintainer Claude Anthropic AI"))
		return null;
	return (
		<Group title="How Roswaal Is Made">
			<div className="setting made-note">
				<p>
					Roswaal is designed and directed by its maintainer, and much of its code is written with
					Claude, Anthropic's AI model. The commits Claude helped write credit it as a co-author.
				</p>
				<p>
					Nothing of Anthropic's is in Roswaal, and Roswaal is not affiliated with or endorsed by
					Anthropic.
				</p>
			</div>
		</Group>
	);
}

/**
 * Everything of other people's that Roswaal carries, each licence in full.
 *
 * The licences kept by hand are compiled in (`src/core/licenceData.ts`); the
 * packages a build bundles are in the notices file beside that build, which
 * `BundledNotices` reads, so this page shows what this copy really carries.
 * One open at a time: a licence is read one at a time, and the page stays a
 * list to find yours in. The same list as the notices file and the docs, the
 * Luau logo's included: its row says what the logo is for.
 */
function Licences() {
	const { query, page } = useContext(Search);
	const [open, setOpen] = useState<string | null>(null);
	const toggle = (key: string) => setOpen((was) => (was === key ? null : key));
	// By its own name: a search for anything else is not for the packages' names.
	if (query && !page && !matches(query, "licences notices")) return null;

	const row = (key: string, name: string, spdx: string, holder: string, body: ReactNode) => (
		<div className="setting licence-row" key={key}>
			<button
				type="button"
				className="licence-head"
				aria-expanded={open === key}
				onClick={() => toggle(key)}
			>
				<Icon name="chevron" size={14} rotate={open === key ? 0 : -90} />
				<span className="licence-name">{name}</span>
				<span className="spdx">{spdx}</span>
				<span className="licence-holder">{holder}</span>
			</button>
			{open === key && body}
		</div>
	);

	return (
		<>
			<Group
				title="Licences Kept with Roswaal"
				note="Roswaal is 0BSD. What it carries of other people's, with each licence exactly as it was published."
			>
				{CARRIED_LICENCES.map((licence) =>
					row(
						licence.file,
						licence.name,
						licence.spdx,
						licence.holder,
						<LicenceDetail licence={licence} />,
					),
				)}
			</Group>
			<Group title="Bundled Packages">
				{row(
					"notices",
					"Third-party notices",
					"MIT · ISC · BSD",
					"Every package in this build",
					<BundledNotices />,
				)}
			</Group>
			<p className="settings-note">
				The schemes credited to <strong>neopolitans</strong> are the maintainer's own and carry no
				third-party claim. Who made what, and how Roswaal uses it, is on the Attributions page in
				the docs, and in <code>ATTRIBUTIONS.md</code>.
			</p>
		</>
	);
}
