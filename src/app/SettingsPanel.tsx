/**
 * Settings: seven categories by what a person comes to do, their pages, and a
 * search over all of them.
 *
 * Two kinds of setting, kept visibly apart because they behave differently and
 * confusing them is expensive. **This Project**'s are `roswaal.json`: they are
 * committed, every developer on the repository shares them, and changing one
 * changes what the compiler does. The rest are this browser's, stored locally,
 * and nobody else ever sees them. The list says which over each kind, and each
 * page says it again under its title.
 *
 * One category is open at a time, so the list never outgrows its window. On a
 * phone the list is a screen of its own, and a page has the way back to it.
 *
 * What each setting says is `settingWords.ts`'s, where it stands is
 * `settingsSorting.ts`'s, and what it is set with is `settingsControls.tsx`'s.
 */

import {
	type ComponentType,
	createContext,
	Fragment,
	lazy,
	type ReactNode,
	Suspense,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { RoswaalConfig } from "../core/schema.js";
import {
	EXTENSIONS,
	type ExtensionManifest,
	type ExtensionRows,
	NEGATIVE_IMPACT_KEY,
	PLACE_EDITOR,
} from "../extensions/index.js";
import type { Where } from "./actions/action.js";
import { withKey } from "./actions/keys.js";
import { cx } from "./cx.js";
import { DeclaredSetting } from "./DeclaredSetting.jsx";
import { ErrorBoundary } from "./ErrorBoundary.jsx";
import { type ExtensionControls, useExtension } from "./extensionSettings.js";
import { Icon } from "./icons.jsx";
import { EveryKey, KeysFile, KeysHands, KeysLayout, KeysMatch } from "./KeysPage.jsx";
import { useKeyboardHere } from "./keyboardHere.js";
import { LAYER } from "./layers.js";
import { useMedia } from "./Popout.jsx";
import type { Preferences } from "./preferences.js";
import { RobloxAccountRow } from "./RobloxAccountRow.jsx";
import { useRobloxStatus } from "./robloxAccount.js";
import { SettingsIndex } from "./SettingsIndex.jsx";
import { SettingsNav } from "./SettingsNav.jsx";
import { noteChanged } from "./settingsChanged.js";
import { type Controls, useControls } from "./settingsControls.jsx";
import { settingsNow } from "./settingsHere.js";
import {
	besideOf,
	categoriesFor,
	declOf,
	isThere,
	matches,
	openingPage,
	type PlacedPage,
	pagesIn,
	pageWith,
	type SettingsNow,
	type SettingsScope,
	settingsIn,
	wordsFor,
} from "./settingsList.js";
import { readSettingsPage, rememberSettingsPage } from "./settingsPageKept.js";
import { About } from "./settingsPages.jsx";
import { Group, Row, rowOf, Search } from "./settingsParts.jsx";
import type { Kept, SortedGroup } from "./settingsSorting.js";
import { ThemeCards } from "./themesPage.jsx";
import "./settings.css";

export interface SettingsPanelProps {
	/**
	 * The project's root and settings. Absent where there is no project to
	 * change, and then its pages are not offered.
	 */
	root?: string;
	config?: RoswaalConfig;
	prefs: Preferences;
	/** Patches `roswaal.json`. Writes through the daemon, so it can fail. */
	onConfig?: (patch: Partial<RoswaalConfig>) => void;
	onPrefs: (patch: Partial<Preferences>) => void;
	onClose: () => void;
	/** Which page to open on, by any id it ever had. The one last open in this browser, otherwise. */
	initialTab?: string;
	/**
	 * A setting to open at and mark, by its id: what a Read-only button points
	 * to. Its page is looked up. It stays open until the user taps out of it.
	 */
	mark?: string;
	/** What it opens with looked for, as its search has it. */
	look?: string;
	/** What Keys begins with: where the person was. */
	keysFrom?: Where;
	/** The window it is in; the editor's, unless said. */
	scope?: SettingsScope;
	/** The editor's address, for the docs' note saying the rest is there. */
	editorHref?: string;
}

const storage = typeof localStorage === "undefined" ? undefined : localStorage;

/** So narrow that the list is a screen of its own: settings.css has the same. */
const NARROW = "(max-width: 640px)";

/** What every page is drawn with. */
interface Drawn {
	now: SettingsNow;
	controls: Controls;
	place: ExtensionControls;
	/** The groups under In Detail that are open, by their titles. */
	unfolded: ReadonlySet<string>;
	onFold: (title: string) => void;
	panel: SettingsPanelProps;
}
const DrawnWith = createContext<Drawn | null>(null);
/** Only ever drawn inside the panel, which gives it. */
const useDrawn = (): Drawn => useContext(DrawnWith) as Drawn;

export function SettingsPanel(props: SettingsPanelProps) {
	const { config, prefs } = props;
	const scope = props.scope ?? "editor";
	const keyboard = useKeyboardHere();
	const narrow = useMedia(NARROW);
	useRobloxStatus();
	const now = settingsNow(config !== undefined, prefs);
	const categories = categoriesFor(scope, now.hasProject, keyboard);
	const pages = pagesIn(categories);

	const [opened] = useState(() => {
		const last = readSettingsPage(storage);
		return {
			page: openingPage(pages, { tab: props.initialTab, mark: props.mark }, last),
			/** Nothing says where: on a phone, the list. */
			anew: !props.initialTab && !props.mark && !props.look && last === null,
		};
	});
	const [tab, setTab] = useState(opened.page.id);
	const [listed, setListed] = useState(opened.anew);
	const [query, setQuery] = useState(props.look ?? "");
	/** The search box is open with nothing in it: every setting is listed. */
	const [finding, setFinding] = useState(false);
	const [marked, setMarked] = useState({ id: props.mark, seq: 0 });
	const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(
		() => new Set(foldOf(opened.page, props.mark)),
	);
	const searching = query.trim() !== "";
	const panel = useRef<HTMLDivElement>(null);
	const current = pages.find((page) => page.id === tab) ?? pages[0];

	// A page picked here: opening Settings writes nothing. The docs' sheet
	// always opens on its own page, and leaves the editor's alone.
	const keep = (id: string) => {
		if (scope !== "docs") rememberSettingsPage(storage, id);
	};
	const show = (page: PlacedPage, mark?: string) => {
		setQuery("");
		setFinding(false);
		setListed(false);
		setTab(page.id);
		keep(page.id);
		if (mark) setUnfolded((was) => new Set([...was, ...foldOf(page, mark)]));
		setMarked(({ seq }) => ({ id: mark, seq: seq + 1 }));
	};

	useEffect(() => panel.current?.focus(), []);
	useEffect(
		() => (marked.id && panel.current ? markSetting(panel.current, marked.id) : undefined),
		[marked],
	);

	const drawn: Drawn = {
		now,
		controls: useControls(props),
		place: useExtension(PLACE_EDITOR),
		unfolded,
		onFold: (title) =>
			setUnfolded(
				(was) => new Set(was.has(title) ? [...was].filter((t) => t !== title) : [...was, title]),
			),
		panel: props,
	};
	/** Which of its screens a phone is on. */
	const screen = searching || finding ? "at-find" : listed ? "at-list" : "at-page";
	const toList = () => {
		setQuery("");
		setFinding(false);
		setListed(true);
	};

	return (
		<div className="docs-backdrop" style={{ zIndex: LAYER.menu + 1 }} onPointerDown={props.onClose}>
			<div
				className={cx("settings-sheet settings-sorted", narrow && screen)}
				role="dialog"
				aria-modal="true"
				aria-label="Settings"
				ref={panel}
				tabIndex={-1}
				onPointerDown={(e) => e.stopPropagation()}
				onKeyDown={(e) => {
					// Not a key in a menu of its own, which stands beside it on the page.
					if (e.key !== "Escape" || !panel.current?.contains(e.target as Node)) return;
					e.preventDefault();
					// Esc clears a search first, then closes.
					if (searching || finding) {
						setQuery("");
						setFinding(false);
						panel.current?.focus();
					} else props.onClose();
				}}
			>
				<SettingsNav
					categories={categories}
					current={searching || finding ? null : current}
					near={current.category.id}
					alone={narrow}
					query={query}
					onQuery={(text) => {
						setQuery(text);
						setFinding(true);
					}}
					onFind={() => setFinding(true)}
					onBack={toList}
					onClose={props.onClose}
					onShow={(id) => {
						const page = pages.find((one) => one.id === id);
						if (page) show(page);
					}}
				>
					{scope === "docs" && (
						<p className="settings-elsewhere">
							The Settings for your Project and the Editors are in Editor Mode.{" "}
							{props.editorHref && <a href={props.editorHref}>Switch to Editor Mode</a>}
						</p>
					)}
				</SettingsNav>

				<div className="settings-main">
					<button
						type="button"
						className="tb icon-only settings-close"
						onClick={props.onClose}
						title={withKey("Close", "Esc")}
						aria-label="Close"
					>
						<Icon name="close" size={15} />
					</button>
					<DrawnWith.Provider value={drawn}>
						{searching ? (
							<div className="settings-results">
								{pages.map((page) => (
									<Search.Provider
										key={page.id}
										value={{ query, page: matches(query, page.title) }}
									>
										<Page page={page} />
									</Search.Provider>
								))}
								<p className="settings-empty">Nothing in Settings matches “{query.trim()}”.</p>
							</div>
						) : finding ? (
							<SettingsIndex
								settings={settingsIn(scope, now).filter(({ id }) => id !== "")}
								onPick={(id) => {
									const page = pageWith(pages, id);
									if (page) show(page, id);
								}}
							/>
						) : (
							// By its page, so that each opens at its top.
							<div key={tab} className="settings-current">
								<Page page={current} onBack={toList} onShow={show} />
							</div>
						)}
					</DrawnWith.Provider>
				</div>
			</div>
		</div>
	);
}

/** The group `mark` is folded away in, by its title. */
const foldOf = ({ groups }: PlacedPage, mark: string | undefined): string[] =>
	mark ? groups.flatMap(({ title, ids, folds }) => (folds && ids.includes(mark) ? title : [])) : [];

/** How long a page's own rows may take to load and still be marked, in milliseconds. */
const MARK_WITHIN_MS = 4000;

/** Brings setting `id` into view and marks it, as soon as it is drawn: some rows load after their page. */
function markSetting(panel: HTMLElement, id: string): () => void {
	const mark = () => {
		const of = (one: string) =>
			panel.querySelector<HTMLElement>(`[data-setting="${CSS.escape(one)}"]`);
		const beside = besideOf(id);
		const row = of(id) ?? (beside ? of(beside) : null);
		row?.classList.add("setting-marked");
		row?.scrollIntoView({ block: "center" });
		return row !== null;
	};
	if (mark()) return () => undefined;
	const drawn = new MutationObserver(() => mark() && drawn.disconnect());
	drawn.observe(panel, { childList: true, subtree: true });
	const enough = setTimeout(() => drawn.disconnect(), MARK_WITHIN_MS);
	return () => {
		clearTimeout(enough);
		drawn.disconnect();
	};
}

// -- a page --------------------------------------------------------------------------

const KEPT: Record<Kept, { icon: "vpGlobe" | "vpPerformance" | "folder"; says: ReactNode }> = {
	browser: { icon: "vpGlobe", says: "Kept in this browser" },
	device: { icon: "vpPerformance", says: "For this device, kept in this browser" },
	project: {
		icon: "folder",
		says: (
			<>
				Shared by everyone on the project, in <code>roswaal.json</code>
			</>
		),
	},
};

/**
 * One page: its title and whose it is, then its groups. While searching, one
 * section of the results, shown only when something in it matched.
 */
function Page({
	page,
	onBack,
	onShow,
}: {
	page: PlacedPage;
	/** To the list, on a phone; absent while searching, as `onShow` is. */
	onBack?: () => void;
	/** To another page of its category, on a phone. */
	onShow?: (page: PlacedPage) => void;
}) {
	const { query, page: whole } = useContext(Search);
	const { category, title, kept, groups } = page;
	const shown = groups.filter(({ folds }) => !folds);
	const deep = groups.filter(({ folds }) => folds);
	/** In Detail stands where the first of what it holds does. */
	const before = groups.findIndex(({ folds }) => folds);
	return (
		<section className={cx("settings-section", query && whole && "matched")} data-page={page.id}>
			<header className="settings-page-head">
				<h2>
					{onBack && (
						<button
							type="button"
							className="settings-back"
							aria-label="All settings"
							onClick={onBack}
						>
							<Icon name="back" size={18} />
						</button>
					)}
					{category.title !== title && <span className="settings-path">{category.title}</span>}
					{title}
				</h2>
				{onShow && category.pages.length > 1 && (
					<div className="settings-near">
						{category.pages.map((one) => (
							<button
								key={one.id}
								type="button"
								aria-current={one.id === page.id ? "page" : undefined}
								className={cx(one.id === page.id && "on")}
								onClick={() => onShow({ ...one, category })}
							>
								{one.title}
							</button>
						))}
					</div>
				)}
				{kept && !query && (
					<p className={cx("settings-note settings-kept", kept)}>
						<Icon name={KEPT[kept].icon} size={16} />
						<span>{KEPT[kept].says}</span>
					</p>
				)}
			</header>
			{!query && <OnThisPage />}
			{page.id === "about" && <About />}
			{shown.slice(0, before < 0 ? undefined : before).map(groupOf)}
			{deep.length > 0 &&
				(query ? (
					deep.map(groupOf)
				) : (
					<div className="settings-group">
						<h3>In Detail</h3>
						{deep.map((group) => (
							<Folded key={group.title} group={group} />
						))}
					</div>
				))}
			{before >= 0 && shown.slice(before).map(groupOf)}
		</section>
	);
}
const groupOf = (group: SortedGroup) => <Sorted key={group.title || group.ids[0]} group={group} />;

/** A group as it stands: a box of rows under its heading, or what draws itself. */
function Sorted({ group }: { group: SortedGroup }) {
	const { now, panel } = useDrawn();
	const { query, page } = useContext(Search);
	const { title, note, ids, bare } = group;
	if (title === "Every Key") {
		if (query && !page && !matches(query, "every key keyboard shortcuts")) return null;
		return (
			<div className="settings-group">
				<h3>{title}</h3>
				<EveryKey from={panel.keysFrom ?? (panel.scope === "designer" ? "design" : undefined)} />
			</div>
		);
	}
	const there = ids.filter((id) => isThere(id, now));
	if (there.length === 0) return null;
	const rows = <Rows ids={there} />;
	return bare ? (
		rows
	) : (
		<Group title={title} note={note}>
			{rows}
		</Group>
	);
}

/** A group few come for, shut until it is pressed: its heading says what is in it. */
function Folded({ group: { title, ids } }: { group: SortedGroup }) {
	const { unfolded, onFold } = useDrawn();
	const open = unfolded.has(title);
	return (
		<>
			<button
				type="button"
				className="settings-fold"
				aria-expanded={open}
				onClick={() => onFold(title)}
			>
				<b>{title}</b>
				<span>{ids.map((id) => wordsFor(id).title).join(", ")}</span>
				<Icon name="chevron" size={14} rotate={open ? 0 : -90} />
			</button>
			{open && (
				<div className="settings-box">
					<Rows ids={ids} />
				</div>
			)}
		</>
	);
}

// -- its rows ---------------------------------------------------------------------------

/** What draws itself, by the first setting it has. */
const OWN: Readonly<Record<string, ComponentType>> = {
	robloxAccount: RobloxAccountRow,
	keysMatch: KeysMatch,
	keysHands: KeysHands,
	keysLayout: KeysLayout,
	keysFile: KeysFile,
};
const OWN_ROWS: readonly { manifest: ExtensionManifest; rows: ExtensionRows }[] =
	EXTENSIONS.flatMap((manifest) => manifest.rows.map((rows) => ({ manifest, rows })));

/** Each setting's row, by whatever draws it. */
function Rows({ ids }: { ids: readonly string[] }) {
	const { controls, place, panel } = useDrawn();
	const { query } = useContext(Search);
	return ids.map((id, i) => {
		if (id === "theme")
			return (
				<ThemeCards key={id} prefs={panel.prefs} onPrefs={panel.onPrefs} onClose={panel.onClose} />
			);
		const Own = OWN[id];
		if (Own) return <Own key={id} />;
		const decl = declOf(id);
		if (decl)
			return (
				<DeclaredSetting
					key={id}
					decl={decl}
					showNegative={place.values[NEGATIVE_IMPACT_KEY] === true}
					value={place.values[id]}
					values={place.values}
					onChange={(value, key = id) => {
						if (place.values[key] !== value) noteChanged(id);
						place.set(key, value);
					}}
					onReset={() => {
						noteChanged(id);
						place.reset(id);
					}}
				/>
			);
		const theirs = OWN_ROWS.find(({ rows }) => rows.ids.includes(id));
		if (theirs)
			// Several of one drawing are drawn at the first of them.
			return i > 0 && theirs.rows.ids.includes(ids[i - 1]) ? null : (
				<TheirRows key={id} {...theirs} onClose={panel.onClose} />
			);
		const set = controls[id];
		if (!set) return null;
		const words = wordsFor(id);
		const { control, after, help = words.help, detail = words.detail, ...rest } = set;
		return (
			<Fragment key={id}>
				<Row {...rowOf(id, words)} {...rest} help={help} detail={detail} isNew={NEW_YET.has(id)}>
					{control}
				</Row>
				{!query && after}
			</Fragment>
		);
	});
}
/** Still changing: marked, so that one need not move once it is settled. */
const NEW_YET: ReadonlySet<string> = new Set([
	"roswaalObjects",
	"sketchbookEffect",
	"capture",
	"previewGlobalWind",
	"shareView",
]);

/** Rows drawn by the 3D view's own code, in a chunk of their own. */
function TheirRows({
	manifest,
	rows,
	onClose,
}: {
	manifest: ExtensionManifest;
	rows: ExtensionRows;
	onClose: () => void;
}) {
	const Theirs = useMemo(() => lazy(rows.load), [rows]);
	return (
		// Their own boundary: rows that will not load stop themselves, not Settings.
		<ErrorBoundary what={manifest.name}>
			<Suspense fallback={null}>
				<Theirs onClose={onClose} />
			</Suspense>
		</ErrorBoundary>
	);
}

// -- what is on the page -------------------------------------------------------------------

/** How much longer than its window a page is before it says what is on it. */
const LONGER = 1.12;

/** The page's headings under its title, each to be gone to: only where the page is longer than its window. */
function OnThisPage() {
	const here = useRef<HTMLElement>(null);
	const [heads, setHeads] = useState<readonly string[]>([]);
	useLayoutEffect(() => {
		const nav = here.current;
		const section = nav?.closest<HTMLElement>(".settings-section");
		const page = nav?.closest<HTMLElement>(".settings-current");
		if (!nav || !section || !page) return;
		const look = () => {
			const titles = [...section.querySelectorAll(".settings-group > h3")].map(
				(head) => head.textContent ?? "",
			);
			const long = page.scrollHeight - nav.offsetHeight > page.clientHeight * LONGER;
			const next = long && titles.length > 1 ? titles : [];
			setHeads((was) => (was.join("\n") === next.join("\n") ? was : next));
		};
		look();
		// Some rows load after their page, and a fold makes it longer.
		const watch = new ResizeObserver(look);
		watch.observe(section);
		watch.observe(page);
		return () => watch.disconnect();
	}, []);
	return (
		<nav ref={here} className="settings-on" aria-label="On this page" hidden={heads.length === 0}>
			{heads.map((title, i) => (
				<button
					key={title}
					type="button"
					onClick={() =>
						here.current
							?.closest(".settings-section")
							?.querySelectorAll(".settings-group > h3")
							[i]?.scrollIntoView({ block: "start" })
					}
				>
					{title}
				</button>
			))}
		</nav>
	);
}
