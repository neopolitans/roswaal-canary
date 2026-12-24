/**
 * The way in, from whichever window you are already in.
 *
 * Roswaal is three surfaces — the editor, Node Design and the documentation —
 * and "click the Roswaal mark" has one answer in all of them: the projects you
 * were in, the projects that shipped, and the way to the other two windows.
 * The same panel in all three, because the question somebody has when they
 * reach for the mark is the same one in all three.
 *
 * ## What it shows depends on where it is
 *
 * Not on a flag, but on what the host can actually answer. A daemon has your
 * recent projects and the demos on disk beside it. The playground has one
 * project on a volume. Where there are none it has no Recent section rather
 * than an empty one, because a heading over nothing is a promise the page
 * cannot keep.
 *
 * ## Opening a project from a window that is not the editor
 *
 * Through the host, not through the URL. `api.openProject` points the daemon
 * at it and then the editor tab is opened, which adopts whatever the daemon
 * has open — the same path `roswaal serve <dir>` takes. Writing the choice
 * into local storage and hoping the editor read it would be a second
 * mechanism that disagrees with the first whenever somebody has turned
 * "reopen last project" off.
 */

import { type ReactNode, useEffect, useState } from "react";
import { VERSION } from "../cli/version.js";
import { DEMO_PROJECTS, type DemoProject } from "../core/demoProjects.js";
import { KIND_LABEL, type ProjectFacts, projectKind, projectTags } from "../core/projectKind.js";
import { api, type ProjectLook } from "./api.js";
import { cx } from "./cx.js";
import { evictionNoteHere, sizeText } from "./evictionNote.js";
import { EXAMPLE_PICTURES } from "./examplePictures.js";
import { chooseFolder } from "./folderDialog.js";
import {
	type KeptEntry,
	type KeptShelf,
	type RememberedFolder,
	useHostCan,
	useKeptHere,
} from "./host.js";
import { Icon } from "./icons.jsx";
import { MarkMenu } from "./MarkMenu.jsx";
import { MenuButton, MenuSurface } from "./Menu.jsx";
import type { MenuSection } from "./menuModel.js";
import { NewBuildBanner } from "./NewBuildBanner.jsx";
import { ProjectTags, ProjectTile } from "./ProjectTile.jsx";
import {
	type EditorOpener,
	liveEditorOpener,
	newProjectInEditor,
	switchMode,
	whenEditorOpens,
} from "./pageHost.jsx";
import { IS_STATIC_HOST, type Page, pageHref } from "./pages.js";
import { MarkedLogo } from "./previewBuild.jsx";
import { tilePictures } from "./projectPictures.js";
import { openedAt, projectName, recentProjects, sinceOpened } from "./recents.js";

/** What each surface calls itself, for the way to it. */
const SURFACE_NAME: Record<Page, string> = {
	editor: "Editor",
	docs: "Docs",
	designer: "Node Design",
};

/** The other two, in the order they are offered. */
const OTHERS: Record<Page, Page[]> = {
	editor: ["designer", "docs"],
	docs: ["editor", "designer"],
	designer: ["editor", "docs"],
};

/** The icons the toolbars already use for these, so they match. */
const SURFACE_ICON = {
	editor: "graph",
	docs: "document",
	designer: "palette",
} as const;

export interface IntroPanelProps {
	/** Which window this is, so it offers the other two. */
	surface: Page;
	/** The open project, where there is one, so its tile can say so. */
	current?: string | null;
	/** What the open project holds, where this window knows. */
	facts?: ProjectFacts;
	/**
	 * Open a project in this window, answering whether it opened: false where
	 * what is open was kept, by an answer or for a reason already said. Rejects
	 * where the project could not be opened. Only the editor can; the other two
	 * hand the root to the host and open the editor tab instead.
	 */
	onOpen?: (root: string) => Promise<boolean>;
	/**
	 * Open an example: a copy already made at `root`, or on the website its
	 * download, in place of the project the browser holds. The editor's, as
	 * `onOpen` is.
	 */
	onExample?: EditorOpener["example"];
	/** Open one of the projects this browser keeps, on the website. The editor's, as `onOpen` is. */
	onOpenKept?: EditorOpener["kept"];
	/**
	 * Take a project off the recent list.
	 *
	 * The list is roots from previous sessions, and a root can stop being a
	 * project between them — deleted, renamed, on a drive that is not plugged
	 * in, or in the browser build thrown away with the volume. Without this
	 * the entry sits there failing every time it is pressed, which is what the
	 * menu this panel replaced had a cross for.
	 */
	onForget?: (root: string) => void;
	/**
	 * Folders the browser remembers, which are projects with no path.
	 *
	 * The File System Access API never tells a page where a picked folder is —
	 * only its own name — so a folder-backed project cannot be a row on the
	 * recent list, which is paths. What is kept instead is the *handle*, and
	 * these are those: openable, by name, and usually needing the permission
	 * asked for again first.
	 */
	folders?: RememberedFolder[];
	/** Open one, asking for permission if it needs it. Answers, and rejects, as `onOpen` does. */
	onOpenFolder?: (folder: RememberedFolder) => Promise<boolean>;
	/** Back to the picker, where this window has one. */
	onHome?: () => void;
	/** What the editor offers besides: the Open menu, New, and the rest under More. */
	open?: MenuSection[];
	onNew?: () => void;
	more?: MenuSection[];
	/** Settings, opened over the gallery. */
	onSettings?: () => void;
	/**
	 * Where there is no project to go back to (the website, started at the
	 * gallery): Done is Back, to this, and More has no This project.
	 */
	onBack?: () => void;
	/** The 1.2.0 layout: the mark has its menu here too. */
	markMenu?: boolean;
	/** File inputs those need, which outlast the menu that presses them. */
	children?: ReactNode;
	onClose: () => void;
}

/** The width from which the search sits in the top bar; under it on its own row. */
const SEARCH_IN_BAR = "(min-width: 760px)";
/** A phone: Open, New and More in a bar at the foot, their menus as sheets. */
const PHONE = "(max-width: 599px)";

/** Whether a media query holds, kept up to date. */
function useMatches(query: string): boolean {
	const [on, setOn] = useState(() => typeof matchMedia === "function" && matchMedia(query).matches);
	useEffect(() => {
		if (typeof matchMedia !== "function") return;
		const list = matchMedia(query);
		const change = () => setOn(list.matches);
		change();
		list.addEventListener("change", change);
		return () => list.removeEventListener("change", change);
	}, [query]);
	return on;
}

/** A tile's tags a filter offers: its kind and what is in it, not its counts. */
function filterTags(kind: string | undefined, tags: readonly string[] = []): string[] {
	return [...(kind ? [kind] : []), ...tags.filter((tag) => !/^\d/.test(tag))];
}

/** What to say when there is nothing to list: how a project is opened, or where. */
function emptyReason(surface: Page): string {
	return surface === "editor"
		? "Nothing opened yet. Open a folder to get started."
		: "No projects yet. The editor is where one is opened.";
}

/**
 * Opens a tile's project: `opened` once it has, `failed` where it could not
 * be. Neither where the answer was no: to another Roswaal's project, or to
 * the browser asking for the folder. The tile then says what it said.
 */
export async function openingTile(
	open: () => Promise<boolean>,
	opened: () => void,
	failed: () => void,
): Promise<void> {
	let did: boolean;
	try {
		did = await open();
	} catch {
		failed();
		return;
	}
	if (did) opened();
}

export function IntroPanel(props: IntroPanelProps) {
	const { surface, current, facts, onOpen, onForget, folders, onOpenFolder, onHome, onClose } =
		props;

	const [recent] = useState<string[]>(() => recentProjects());
	const [pictures] = useState(() => tilePictures(EXAMPLE_PICTURES));
	// What each recent project is, asked once. Absent until the host answers.
	const [looks, setLooks] = useState<Record<string, ProjectLook>>({});
	const canInspect = useHostCan("inspect");
	// Demo folder name -> its root here. Empty until the host answers.
	const [demoRoots, setDemoRoots] = useState<Record<string, string>>({});
	// The kept project a Delete is being asked about.
	const [deleting, setDeleting] = useState<KeptEntry | null>(null);
	// The example whose sheet is open.
	const [sheet, setSheet] = useState<DemoProject | null>(null);
	// The example being opened, and why the last attempt did not finish.
	const [busy, setBusy] = useState(false);
	const [trouble, setTrouble] = useState<string | null>(null);
	// A recent project or folder that could not be opened, and so is offered for removal.
	const [gone, setGone] = useState<string | null>(null);
	// Roots taken off the list in this panel, so the tile goes at once.
	const [dropped, setDropped] = useState<string[]>([]);
	// What the search and the filter keep.
	const [query, setQuery] = useState("");
	const [tag, setTag] = useState<string | null>(null);
	const [filterButton, setFilterButton] = useState<HTMLButtonElement | null>(null);
	const [filterOpen, setFilterOpen] = useState(false);
	const wide = useMatches(SEARCH_IN_BAR);
	const phone = useMatches(PHONE);
	const roomy = useMatches("(min-width: 1000px)");

	useEffect(() => {
		// The website has them all, as downloads.
		if (IS_STATIC_HOST) return;
		let live = true;
		void api
			.demos()
			.then((answer) => {
				if (live) setDemoRoots(answer.demos ?? {});
			})
			// A host with no demos route is an older daemon. Not an error worth
			// showing: there are simply none.
			.catch(() => {});
		return () => {
			live = false;
		};
	}, []);

	// The tiles' details. One question each, all at once: six at most.
	useEffect(() => {
		if (!canInspect) return;
		let live = true;
		for (const root of recent) {
			void api.inspectProject(root).then(
				(look) => live && setLooks((all) => ({ ...all, [root]: look })),
				() => {
					// Unanswered, the tile shows its name alone.
				},
			);
		}
		return () => {
			live = false;
		};
	}, [canInspect, recent]);

	// Escape closes the example's sheet, and then the panel.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || busy || filterOpen) return;
			if (deleting) setDeleting(null);
			else if (sheet) setSheet(null);
			else onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, sheet, deleting, busy, filterOpen]);

	// Open a project from whichever window this is.
	//
	// In the editor that is a local matter. Anywhere else it is the host's:
	// point the daemon at it, then open the editor, which adopts what the
	// daemon has.
	const open = (root: string) => {
		if (onOpen) {
			setTrouble(null);
			// A project that would not open leaves the panel where it is, with
			// the entry still on screen to take off the list — closing would
			// hide the one thing left to do about it behind opening the panel
			// again.
			void openingTile(
				() => onOpen(root),
				onClose,
				() => setGone(root),
			);
			return;
		}
		// The editor is open behind this mode: it opens the project itself, so
		// that what it has open is saved and closed first.
		const editor = liveEditorOpener();
		if (editor) {
			onClose();
			void switchMode("editor").then(() => editor.open(root));
			return;
		}
		void api
			.openProject(root)
			.then(() => {
				void switchMode("editor");
				onClose();
			})
			.catch(() => {
				// The daemon refused or is not there. The editor can still be
				// opened, and will say why better than a panel can.
				void switchMode("editor");
			});
	};

	// The website's own projects, each kept in this browser until it is deleted.
	const keptHere = useKeptHere();
	const [shelf, setShelf] = useState<KeptShelf | null>(null);
	// Read again when another project opens: the gallery stays up while one does.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `current` is why it reads again.
	useEffect(() => {
		if (!keptHere) return;
		let live = true;
		const read = () =>
			keptHere.list().then(
				(found) => live && setShelf(found),
				(err: Error) =>
					live && setTrouble(`The projects kept here could not be listed: ${err.message}`),
			);
		void read();
		// Another tab may have opened or let go of one since.
		const back = () => {
			if (document.visibilityState === "visible") void read();
		};
		document.addEventListener("visibilitychange", back);
		return () => {
			live = false;
			document.removeEventListener("visibilitychange", back);
		};
	}, [keptHere, current]);
	const takeKept = async (entry: KeptEntry) => {
		setBusy(true);
		setTrouble(null);
		try {
			if (props.onOpenKept) {
				if (await props.onOpenKept(entry.id)) onClose();
				return;
			}
			// From another window: the editor opens it, once it is in front.
			onClose();
			await switchMode("editor");
			await (await whenEditorOpens())?.kept(entry.id);
		} catch (err) {
			setTrouble(`${entry.name} was not opened. ${(err as Error).message}`);
		} finally {
			setBusy(false);
		}
	};
	const deleteKept = async (entry: KeptEntry) => {
		setDeleting(null);
		setTrouble(null);
		try {
			if (keptHere) setShelf(await keptHere.remove(entry.id));
		} catch (err) {
			setTrouble(`${entry.name} was not deleted. ${(err as Error).message}`);
		}
	};
	const clearDownloads = async () => {
		setTrouble(null);
		try {
			await api.clearDownloads();
			if (keptHere) setShelf(await keptHere.list());
		} catch (err) {
			setTrouble(`The downloads were not cleared. ${(err as Error).message}`);
		}
	};
	// The open one has its own tile, first, with what is known of it.
	const others = (shelf?.projects ?? []).filter((one) => !one.open);
	const openEntry = shelf?.projects.find((one) => one.open);

	const listed = recent.filter((root) => !dropped.includes(root));
	const offered = (folders ?? []).filter((one) => !dropped.includes(one.id));
	// On no list of recent projects: the website's, which has its own.
	const own = current && !listed.includes(current) ? current : null;
	const mine = (own ? 1 : 0) + others.length + listed.length + offered.length;

	// A remembered folder, which may have to ask before it can be read.
	const takeFolder = (folder: RememberedFolder) => {
		if (!onOpenFolder) return;
		setTrouble(null);
		void openingTile(
			() => onOpenFolder(folder),
			onClose,
			() => setGone(folder.id),
		);
	};
	const demos = DEMO_PROJECTS.filter((one) => IS_STATIC_HOST || demoRoots[one.dir] !== undefined);

	// The search and the filter: a tile stays when its name or a tag holds the
	// search, and it has the tag picked.
	const words = query.trim().toLowerCase();
	const kept = (name: string, kind: string | undefined, tags?: readonly string[]) => {
		const all = filterTags(kind, tags);
		if (tag && !all.includes(tag)) return false;
		return (
			!words ||
			[name, ...(tags ?? []), ...(kind ? [kind] : [])].join(" ").toLowerCase().includes(words)
		);
	};
	const lookOf = (root: string): ProjectFacts & Partial<ProjectLook> =>
		root === current && facts ? facts : (looks[root] ?? {});
	const kindName = (kind: ReturnType<typeof projectKind>) => (kind ? KIND_LABEL[kind] : undefined);
	const ownFacts = facts ?? {};
	const ownShown =
		own && kept(projectName(own), kindName(projectKind(ownFacts)), projectTags(ownFacts));
	const othersShown = others.filter((one) => kept(one.name, undefined));
	const offeredShown = offered.filter((folder) => kept(folder.name, undefined));
	const listedShown = listed.filter((root) => {
		const look = lookOf(root);
		return kept(projectName(root), kindName(projectKind(look)), projectTags(look));
	});
	const demosShown = demos.filter((demo) => kept(demo.name, KIND_LABEL[demo.kind], demo.tags));
	const mineShown =
		(ownShown ? 1 : 0) + othersShown.length + offeredShown.length + listedShown.length;
	// Every tag a tile here has, kinds first, for the filter.
	const tagsHere = [
		...new Set([
			...(own ? filterTags(kindName(projectKind(ownFacts)), projectTags(ownFacts)) : []),
			...listed.flatMap((root) => {
				const look = lookOf(root);
				return filterTags(kindName(projectKind(look)), projectTags(look));
			}),
			...demos.flatMap((demo) => filterTags(KIND_LABEL[demo.kind], demo.tags)),
		]),
	];
	const kinds = Object.values(KIND_LABEL);
	tagsHere.sort((a, b) => Number(!kinds.includes(a)) - Number(!kinds.includes(b)));
	const nothing = (what: string) =>
		`Nothing here${words ? ` matching “${query.trim()}”` : ""}${tag ? `${words ? " and" : ""} tagged ${tag}` : ""}.${what}`;

	/**
	 * Opens an example.
	 *
	 * On the website it is downloaded, and added to the projects the browser
	 * keeps. An installed Roswaal copies it, never opening the
	 * original: those are files that shipped beside the tool, so editing one
	 * would change what the next person to open it sees. The developer picks
	 * where the copy goes, because a copy they cannot find again is barely
	 * better than one they could not take.
	 */
	const take = async (demo: DemoProject) => {
		setBusy(true);
		setTrouble(null);
		try {
			let root: string | null = null;
			if (!IS_STATIC_HOST) {
				const { path: into } = await chooseFolder();
				if (into === null) return;
				root = (await api.duplicateDemo(demo.dir, into)).root;
			}
			if (props.onExample) {
				if (await props.onExample(demo, root)) onClose();
				return;
			}
			// From another window: the editor opens it, once it is in front.
			onClose();
			await switchMode("editor");
			await (await whenEditorOpens())?.example(demo, root);
		} catch (err) {
			setTrouble((err as Error).message || "It could not be opened.");
		} finally {
			setBusy(false);
		}
	};

	const forgetButton = (name: string, forget: () => void) => (
		<button
			type="button"
			className="tb icon-only project-forget"
			title={`Take ${name} off this list`}
			aria-label={`Take ${name} off this list`}
			onClick={forget}
		>
			<Icon name="close" size={13} />
		</button>
	);
	const more: MenuSection[] = [
		{
			entries: [
				props.onSettings && {
					label: "Settings…",
					icon: "settings",
					run: props.onSettings,
				},
			],
		},
		// The open project's: none where there is no project to go back to.
		...(props.onBack ? [] : (props.more ?? [])).map((section) => ({
			...section,
			label: section.label ?? "This project",
		})),
		{
			label: "Go to",
			entries: [
				...OTHERS[surface].map((page) => ({
					label: SURFACE_NAME[page],
					icon: SURFACE_ICON[page],
					link: { href: pageHref(page) },
					run: (e: { preventDefault: () => void }) => {
						e.preventDefault();
						onClose();
						void switchMode(page);
					},
				})),
				onHome && {
					label: IS_STATIC_HOST ? "Front page" : "Start page",
					icon: "folder",
					title: IS_STATIC_HOST
						? "Back to the front page"
						: "Close this project and go back to the start",
					run: () => {
						onHome();
						onClose();
					},
				},
			],
		},
	];

	const find = (
		<div className={cx("intro-find", wide && "in-bar")}>
			<label className="intro-search">
				<Icon name="search" size={16} />
				<input
					type="search"
					value={query}
					placeholder={roomy || !wide ? "Search projects and examples" : "Search"}
					aria-label="Search projects and examples"
					onChange={(e) => setQuery(e.target.value)}
				/>
			</label>
			{tag && roomy && (
				<span className="intro-tag">
					{tag}
					<button type="button" aria-label="Clear the filter" onClick={() => setTag(null)}>
						<Icon name="close" size={11} />
					</button>
				</span>
			)}
			<button
				ref={setFilterButton}
				type="button"
				className={cx("tb icon-only intro-filter", filterOpen && "on")}
				title={tag ? `Filter by tag: ${tag}` : "Filter by tag"}
				aria-label={tag ? `Filter by tag: ${tag}` : "Filter by tag"}
				aria-haspopup="menu"
				aria-expanded={filterOpen}
				onClick={() => setFilterOpen((was) => !was)}
			>
				<Icon name="filter" size={16} />
				{tag && <i className="intro-dot" />}
			</button>
		</div>
	);

	// New project from another window: the editor asks, so this one closes.
	const newElsewhere = () => {
		onClose();
		void newProjectInEditor();
	};
	const wordmark = <span className="intro-name">Roswaal</span>;

	return (
		<div className="intro-backdrop">
			<div className="intro-panel" role="dialog" aria-label="Projects">
				<NewBuildBanner />
				<header className="intro-head">
					<span className="intro-brand">
						{props.markMenu ? (
							<MarkMenu
								window={surface}
								height={22}
								onNewProject={props.onNew ?? newElsewhere}
								onSettings={() => props.onSettings?.()}
								// Kept where it is all there is: started at the gallery.
								onLeave={(to) => {
									if (to !== surface || !props.onBack) onClose();
								}}
							>
								{wordmark}
							</MarkMenu>
						) : (
							<span className="logo">
								<MarkedLogo height={22} title="Roswaal" />
								{wordmark}
							</span>
						)}
						<span className="version">{VERSION}</span>
					</span>
					{wide ? find : <span className="intro-gap" />}
					<div className="intro-actions">
						{props.open && (
							<MenuButton
								label={
									<>
										<Icon name="folderOpen" size={16} />
										<span className="intro-label">Open</span>
									</>
								}
								title="Open a project"
								align="end"
								side={phone ? "above" : "below"}
								className="intro-open"
								menuClassName="intro-menu"
								chevron={!phone && roomy}
								sections={props.open}
							/>
						)}
						{props.onNew && (
							<button
								type="button"
								className="tb with-icon intro-new"
								title="New project…"
								aria-label="New project…"
								onClick={props.onNew}
							>
								<Icon name="plus" size={16} />
								<span className="intro-label">New</span>
							</button>
						)}
						<MenuButton
							label={
								<>
									<Icon name="more" size={18} />
									<span className="intro-label intro-phone-label">More</span>
								</>
							}
							title="More"
							align="end"
							side={phone ? "above" : "below"}
							className="intro-more"
							menuClassName="intro-menu"
							chevron={false}
							sections={more}
						/>
					</div>
					{props.onSettings && (
						<button
							type="button"
							className="tb icon-only intro-settings"
							title="Settings"
							aria-label="Settings"
							onClick={props.onSettings}
						>
							<Icon name="settings" size={16} />
						</button>
					)}
					{props.onBack ? (
						<button
							type="button"
							className="tb primary with-icon intro-done"
							title="Back to the front page"
							onClick={props.onBack}
						>
							<Icon name="back" size={16} />
							Back
						</button>
					) : (
						<button
							type="button"
							className={cx("tb primary intro-done", phone && "icon-only")}
							title="Done: back to the project"
							aria-label="Done"
							onClick={onClose}
						>
							{phone ? <Icon name="close" size={18} /> : "Done"}
						</button>
					)}
				</header>
				{!wide && find}
				{filterOpen && filterButton && (
					<MenuSurface
						at={{ element: filterButton, side: "below", align: "end" }}
						label="Filter by tag"
						className="intro-filter-menu intro-menu"
						onClose={() => setFilterOpen(false)}
					>
						<div className="menu-label">Show</div>
						<div className="intro-chips">
							{[null, ...tagsHere].map((one) => (
								<button
									key={one ?? "all"}
									type="button"
									className="intro-chip"
									aria-pressed={tag === one}
									onClick={() => {
										setTag(one);
										if (phone) setFilterOpen(false);
									}}
								>
									{one ?? "All"}
								</button>
							))}
						</div>
						<div className="intro-chips-foot">
							<button
								type="button"
								className="tb"
								onClick={() => {
									setTag(null);
									setFilterOpen(false);
								}}
							>
								Clear
							</button>
						</div>
					</MenuSurface>
				)}
				{props.children}

				<div className="intro-body">
					{trouble !== null && !sheet && <p className="intro-trouble">{trouble}</p>}
					{mine > 0 && (
						<section className="intro-shelf">
							<h2>{IS_STATIC_HOST ? "In this browser" : "Recent"}</h2>
							{mineShown === 0 && <p className="intro-none">{nothing("")}</p>}
							<div className="project-grid">
								{own && ownShown && (
									<ProjectTile
										name={projectName(own)}
										note={
											openEntry
												? `Open now · ${sizeText(openEntry.bytes)}`
												: shelf?.folder
													? "Open now · A folder on your machine"
													: "Open now"
										}
										picture={pictures[own]}
										kind={facts && projectKind(facts)}
										tags={facts && projectTags(facts)}
										current
										onOpen={onClose}
									/>
								)}
								{othersShown.map((one) => (
									<ProjectTile
										key={one.id}
										name={one.name}
										note={[
											one.savedAt === null ? null : sinceOpened(one.savedAt),
											sizeText(one.bytes),
										]
											.filter(Boolean)
											.join(" · ")}
										picture={pictures[one.root]}
										disabled={busy}
										elsewhere={one.elsewhere}
										title={
											one.elsewhere
												? `${one.name} is open in another tab. Open it here instead…`
												: `Open ${one.name}`
										}
										onOpen={() => void takeKept(one)}
										// Not deleted from under the tab that has it.
										action={
											!one.elsewhere && (
												<button
													type="button"
													className="tb icon-only project-forget"
													title={`Delete ${one.name}…`}
													aria-label={`Delete ${one.name}…`}
													disabled={busy}
													onClick={() => setDeleting(one)}
												>
													<Icon name="remove" size={14} />
												</button>
											)
										}
									/>
								))}
								{offeredShown.map((folder) => (
									<ProjectTile
										key={folder.id}
										name={folder.name}
										note={
											folder.id === gone
												? "Could not be opened"
												: folder.granted
													? "A folder on your machine"
													: "Needs permission"
										}
										noPicture="Folder"
										gone={folder.id === gone}
										title={
											folder.granted
												? `Open ${folder.name} again`
												: `Open ${folder.name} again. Your browser will ask first.`
										}
										onOpen={() => takeFolder(folder)}
										action={forgetButton(folder.name, () => {
											void folder.forget();
											setDropped((was) => [...was, folder.id]);
										})}
									/>
								))}
								{listedShown.map((root) => {
									const look = lookOf(root);
									const missing = look.exists === false || look.directory === false;
									const at = openedAt(root);
									return (
										<ProjectTile
											key={root}
											name={projectName(root)}
											note={
												root === current
													? "Open now"
													: missing
														? "Not found at its path"
														: root === gone
															? "Could not be opened"
															: at === null
																? undefined
																: sinceOpened(at)
											}
											picture={pictures[root]}
											kind={projectKind(look)}
											tags={projectTags(look)}
											current={root === current}
											gone={missing || root === gone}
											title={root}
											onOpen={() => (root === current ? onClose() : open(root))}
											action={
												onForget &&
												forgetButton(projectName(root), () => {
													onForget(root);
													setDropped((was) => [...was, root]);
													if (gone === root) setGone(null);
												})
											}
										/>
									);
								})}
							</div>
							{shelf && (
								<div className="intro-kept">
									{shelf.trouble && <p className="intro-trouble">{shelf.trouble}</p>}
									<p>{evictionNoteHere()}</p>
									{shelf.downloads > 0 && (
										<p>
											Downloaded Roblox assets: {sizeText(shelf.downloads)}
											<button type="button" className="tb" onClick={() => void clearDownloads()}>
												Clear
											</button>
										</p>
									)}
								</div>
							)}
						</section>
					)}

					{demos.length > 0 && (
						<section className="intro-shelf">
							<h2>Examples</h2>
							{demosShown.length === 0 && <p className="intro-none">{nothing("")}</p>}
							<div className="project-grid">
								{demosShown.map((demo) => (
									<ProjectTile
										key={demo.dir}
										name={demo.name}
										picture={EXAMPLE_PICTURES[demo.dir]?.[0]}
										kind={demo.kind}
										tags={demo.tags}
										onOpen={() => {
											setTrouble(null);
											setSheet(demo);
										}}
									/>
								))}
							</div>
						</section>
					)}

					{mine === 0 && demos.length === 0 && (
						<p className="intro-empty">{emptyReason(surface)}</p>
					)}
				</div>

				{deleting && (
					<div
						className="example-scrim"
						onPointerDown={(e) => {
							if (e.target === e.currentTarget) setDeleting(null);
						}}
					>
						<div
							className="example-sheet"
							role="alertdialog"
							aria-label={`Delete ${deleting.name}?`}
						>
							<div className="example-text">
								<h3>Delete {deleting.name}?</h3>
								<p>
									It is deleted from this browser, {sizeText(deleting.bytes)}, and cannot be brought
									back. To keep a copy, open it and export it first.
								</p>
								<div className="example-foot">
									<button type="button" className="tb" autoFocus onClick={() => setDeleting(null)}>
										Cancel
									</button>
									<button
										type="button"
										className="tb danger"
										onClick={() => void deleteKept(deleting)}
									>
										Delete
									</button>
								</div>
							</div>
						</div>
					</div>
				)}
				{sheet && (
					<ExampleSheet
						key={sheet.dir}
						demo={sheet}
						busy={busy}
						trouble={trouble}
						onOpen={() => void take(sheet)}
						onClose={() => setSheet(null)}
					/>
				)}
			</div>
		</div>
	);
}

/** An example on its own sheet: its pictures, what it is, and what opening it does. */
function ExampleSheet(props: {
	demo: DemoProject;
	busy: boolean;
	trouble: string | null;
	onOpen: () => void;
	onClose: () => void;
}) {
	const { demo, busy } = props;
	const pictures = EXAMPLE_PICTURES[demo.dir] ?? [];
	const [shown, setShown] = useState(pictures[0]);
	const size = IS_STATIC_HOST && demo.size ? ` ${demo.size} to download.` : "";
	return (
		<div
			className="example-scrim"
			onPointerDown={(e) => {
				if (e.target === e.currentTarget && !busy) props.onClose();
			}}
		>
			<div className="example-sheet" role="dialog" aria-label={demo.name}>
				{shown && (
					<div className="example-picture" style={{ backgroundImage: `url("${shown}")` }} />
				)}
				{pictures.length > 1 && (
					<div className="example-pictures">
						{pictures.map((picture, i) => (
							<button
								key={picture}
								type="button"
								className={cx(picture === shown && "on")}
								aria-label={`Picture ${i + 1}`}
								aria-pressed={picture === shown}
								style={{ backgroundImage: `url("${picture}")` }}
								onClick={() => setShown(picture)}
							/>
						))}
					</div>
				)}
				<div className="example-text">
					<h3>{demo.name}</h3>
					<p>
						{demo.what}
						{size}
					</p>
					<ProjectTags tags={[KIND_LABEL[demo.kind], ...demo.tags]} />
					{IS_STATIC_HOST && (
						<p className="example-replaces">It is added to the projects kept in this browser.</p>
					)}
					{props.trouble !== null && <p className="intro-trouble">{props.trouble}</p>}
					<div className="example-foot">
						<button type="button" className="tb" autoFocus disabled={busy} onClick={props.onClose}>
							Cancel
						</button>
						<button type="button" className="tb primary" disabled={busy} onClick={props.onOpen}>
							{busy ? "Opening…" : IS_STATIC_HOST ? "Open" : "Open a copy…"}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
