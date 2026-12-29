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

import { type ReactNode, useEffect, useRef, useState } from "react";
import { VERSION } from "../cli/version.js";
import { DEMO_PROJECTS, type DemoProject } from "../core/demoProjects.js";
import { errorMessage } from "../core/errorMessage.js";
import type { AboutChange, ProjectAbout } from "../core/projectAbout.js";
import { type ProjectFacts, projectCounts, projectKind } from "../core/projectKind.js";
import { findableTags } from "../core/projectTags.js";
import { api, type NewProjectChoice, type ProjectLook } from "./api.js";
import { cx } from "./cx.js";
import { ExampleSheet } from "./ExampleSheet.jsx";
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
import { MenuButton } from "./Menu.jsx";
import type { MenuEntry, MenuSection } from "./menuModel.js";
import { NewBuildBanner } from "./NewBuildBanner.jsx";
import { ProjectPathLine } from "./ProjectPathLine.jsx";
import { ProjectTile } from "./ProjectTile.jsx";
import {
	type EditorOpener,
	liveEditorOpener,
	newProjectInEditor,
	switchMode,
	whenEditorOpens,
} from "./pageHost.jsx";
import { guardLeave, IS_STATIC_HOST, type Page, pageHref, pageTarget } from "./pages.js";
import { MarkedLogo } from "./previewBuild.jsx";
import { hasAll, PickedTags, TagFilterMenu, wordsUsed } from "./projectFilter.jsx";
import { movePicture, tilePictures } from "./projectPictures.js";
import { folderPin, keptPin, pinnedFirst, pinProject, usePinned } from "./projectPins.js";
import { AboutWindow } from "./projectTagEditor.jsx";
import { moveRecent, openedAt, projectName, recentProjects, sinceOpened } from "./recents.js";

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
	/** Gives the open project its note or its tags, and answers with both as they now are. The editor's, whose project it is. */
	onAbout?: (change: AboutChange) => Promise<ProjectAbout>;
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
	/**
	 * The first page of an installed Roswaal, with no project open
	 * (`ProjectPicker`): no Done, a welcome where nothing was opened yet, and
	 * the ways on from here at the foot.
	 */
	start?: boolean;
	/**
	 * Opens, or makes, the project at a path that was typed, answering whether
	 * it did. An installed Roswaal's: the website is never told a path.
	 */
	onPath?: (root: string, how: boolean | NewProjectChoice) => Promise<boolean>;
	/** What the editor is doing, such as opening a project. */
	doing?: string | null;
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

/** What an example is found by: its tags, but not a count such as "2 graphs". */
const demoTags = (demo: DemoProject): string[] =>
	findableTags(
		{ target: demo.target, place: demo.kind === "place", graphs: demo.graphs },
		demo.tags.filter((tag) => !/^\d/.test(tag)),
	);

/** The project whose note and tags are being changed. */
interface Telling {
	name: string;
	when?: string;
	picture?: string;
	about: ProjectAbout;
	/** The open project, which can say what is in it. */
	open?: boolean;
	/** The button of the menu it was picked from. */
	opener: HTMLElement | null;
	save: (change: AboutChange) => Promise<ProjectAbout>;
}

/** What the menus and a lost project's tile call it. */
const TAKE_OFF = "Take off the List";

/** What the menus call the window. */
const TELL = "Note and Tags…";

/** How many recent projects are looked at together. */
const LOOKS_AT_ONCE = 6;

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
	failed: (why: unknown) => void,
): Promise<void> {
	let did: boolean;
	try {
		did = await open();
	} catch (err) {
		failed(err);
		return;
	}
	if (did) opened();
}

export function IntroPanel(props: IntroPanelProps) {
	const { surface, current, facts, onOpen, onForget, folders, onOpenFolder, onHome, onClose } =
		props;

	const { start } = props;
	const [recent, setRecent] = useState<string[]>(() => recentProjects());
	const [pictures, setPictures] = useState(() => tilePictures(EXAMPLE_PICTURES));
	// What each recent project is, asked once. Absent until the host answers.
	const [looks, setLooks] = useState<Record<string, ProjectLook>>({});
	const canInspect = useHostCan("inspect");
	const canBrowse = useHostCan("browse");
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
	// The one being opened, whose tile says so.
	const [opening, setOpening] = useState<string | null>(null);
	// The line a path is typed in.
	const [pathOpen, setPathOpen] = useState(false);
	// Roots taken off the list in this panel, so the tile goes at once.
	const [dropped, setDropped] = useState<string[]>([]);
	// What the search and the filter keep.
	const [query, setQuery] = useState("");
	const [picked, setPicked] = useState<string[]>([]);
	// The project whose note and tags are being changed, and those changed in this panel, by root.
	const [telling, setTelling] = useState<Telling | null>(null);
	const [given, setGiven] = useState<Record<string, ProjectAbout>>({});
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

	// The tiles' details, one question each and a few at once: with those that
	// are pinned the list can be long.
	useEffect(() => {
		if (!canInspect) return;
		let live = true;
		const waiting = [...recent];
		const ask = async () => {
			for (let root = waiting.shift(); live && root !== undefined; root = waiting.shift()) {
				const at = root;
				try {
					const look = await api.inspectProject(at);
					if (live) setLooks((all) => ({ ...all, [at]: look }));
				} catch {
					// Unanswered, the tile shows its name alone.
				}
			}
		};
		for (let i = 0; i < LOOKS_AT_ONCE; i++) void ask();
		return () => {
			live = false;
		};
	}, [canInspect, recent]);

	// Whether a menu was open as a key went down. The menu's own listener shuts
	// it before the panel hears the key, so it is noted ahead of both.
	const menuWasOpen = useRef(false);
	useEffect(() => {
		const note = () => {
			menuWasOpen.current = document.querySelector(".menu") !== null;
		};
		window.addEventListener("keydown", note, true);
		return () => window.removeEventListener("keydown", note, true);
	}, []);

	// Escape closes a menu, or a window over the panel, and then the panel.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || busy || menuWasOpen.current) return;
			if (telling) setTelling(null);
			else if (deleting) setDeleting(null);
			else if (sheet) setSheet(null);
			else if (pathOpen) setPathOpen(false);
			else onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, sheet, deleting, telling, busy, pathOpen]);

	// Open a project from whichever window this is.
	//
	// In the editor that is a local matter. Anywhere else it is the host's:
	// point the daemon at it, then open the editor, which adopts what the
	// daemon has.
	const open = (root: string) => {
		if (opening !== null) return;
		if (onOpen) {
			setTrouble(null);
			// A project that would not open leaves the panel where it is, with
			// the entry still on screen to take off the list — closing would
			// hide the one thing left to do about it behind opening the panel
			// again.
			setOpening(root);
			void openingTile(
				() => onOpen(root),
				onClose,
				(err) => {
					setGone(root);
					// The first page has nothing else that says why.
					if (start) setTrouble(`${projectName(root)} was not opened. ${errorMessage(err)}`);
				},
			).finally(() => setOpening(null));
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
			pinProject(keptPin(entry.id), false);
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

	// The search and the filter: a tile stays when its name, its note or a tag
	// holds the search, and it has every tag picked.
	const words = query.trim().toLowerCase();
	const kept = (name: string, tags: readonly string[], ...said: readonly (string | undefined)[]) =>
		hasAll(tags, picked) &&
		(!words || [name, ...tags, ...said].join(" ").toLowerCase().includes(words));
	const lookOf = (root: string): ProjectFacts & Partial<ProjectLook> => {
		const look = root === current && facts ? facts : (looks[root] ?? {});
		return given[root] ? { ...look, ...given[root] } : look;
	};
	const ownFacts: ProjectFacts = own ? lookOf(own) : {};
	const found = (look: ProjectFacts) => findableTags(look, look.tags ?? []);
	const ownShown =
		own && kept(projectName(own), found(ownFacts), ownFacts.note, ...projectCounts(ownFacts));
	const othersShown = others.filter((one) => kept(one.name, one.tags, one.note));
	const offeredShown = offered.filter((folder) => kept(folder.name, []));
	const listedShown = listed.filter((root) => {
		const look = lookOf(root);
		return kept(projectName(root), found(look), look.note, ...projectCounts(look));
	});
	const demosShown = demos.filter((demo) =>
		kept(demo.name, demoTags(demo), demo.what, ...demo.tags),
	);
	const mineShown =
		(ownShown ? 1 : 0) + othersShown.length + offeredShown.length + listedShown.length;
	// What every tile here is found by, for the filter, and the words on one's own.
	const mineTags = [
		...(own ? [found(ownFacts)] : []),
		...others.map((one) => one.tags),
		...listed.map((root) => found(lookOf(root))),
	];
	const tagsHere = [...mineTags, ...demos.map(demoTags)];
	const filters = tagsHere.some((tags) => tags.length > 0);
	const nothing = [
		"Nothing here",
		words ? ` matching “${query.trim()}”` : "",
		picked.length > 0 ? `${words ? " and" : ""} tagged ${picked.join(" and ")}` : "",
		".",
	].join("");

	// Both are kept in a project's roswaal.json by the host: the open one's by
	// the editor, which holds its settings, and any other's by its root.
	const saveAbout = async (root: string, change: AboutChange) => {
		const now =
			root === current && props.onAbout
				? await props.onAbout(change)
				: await api.saveAbout(change, root);
		setGiven((all) => ({ ...all, [root]: now }));
		return now;
	};
	const openMenu = () =>
		document.querySelector<HTMLElement>('.intro-panel button[aria-expanded="true"]');
	const tellRoot = (root: string, when?: string) => {
		const { tags = [], note = "" } = lookOf(root);
		setTelling({
			opener: openMenu(),
			name: projectName(root),
			when,
			picture: pictures[root],
			about: { tags: [...tags], note },
			open: root === current,
			save: (change) => saveAbout(root, change),
		});
	};
	const tellKept = (entry: KeptEntry, when?: string) => {
		const { tags, note } = entry;
		setTelling({
			opener: openMenu(),
			name: entry.name,
			when,
			picture: pictures[entry.root],
			about: { tags, note },
			save: async (change) => {
				if (!keptHere) return { tags, note };
				const next = await keptHere.about(entry.id, change);
				setShelf(next);
				return next.projects.find((one) => one.id === entry.id) ?? { tags, note };
			},
		});
	};
	// Pinned ones stand first. A key is null for what has no lasting place on a list yet.
	const pins = usePinned();
	const pinOf = (key: string | null) =>
		key === null
			? undefined
			: { on: pins.includes(key), onToggle: () => pinProject(key, !pins.includes(key)) };
	/** A tile's own menu: its note and tags, its pin, and taking it off the list or deleting it. */
	const tileMenu = (
		name: string,
		tell: () => void,
		pin: ReturnType<typeof pinOf>,
		last?: MenuEntry,
	) => (
		<MenuButton
			label={<Icon name="more" size={16} />}
			title={`More for ${name}`}
			align="end"
			className="icon-only project-more"
			chevron={false}
			sections={[
				{
					entries: [
						{ label: TELL, icon: "note", run: tell },
						pin && { label: pin.on ? "Unpin" : "Pin", icon: "pin", run: pin.onToggle },
					],
				},
				{ entries: [last] },
			]}
		/>
	);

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

	/** A recent project that was moved or renamed: its folder is chosen, and its tile stands for that. */
	const findIt = async (root: string) => {
		setTrouble(null);
		try {
			const { path } = await chooseFolder();
			if (path === null) return;
			const look = await api.inspectProject(path);
			if (!look.initialised) {
				setTrouble(`There is no Roswaal project in ${path}.`);
				return;
			}
			moveRecent(root, look.root);
			movePicture(root, look.root);
			setPictures(tilePictures(EXAMPLE_PICTURES));
			setDropped((was) => was.filter((one) => one !== look.root));
			setRecent(recentProjects());
			setGone(null);
		} catch (err) {
			setTrouble(errorMessage(err));
		}
	};
	const takePath = async (root: string, how: boolean | NewProjectChoice) => {
		if (await props.onPath?.(root, how)) onClose();
	};
	const openSections: MenuSection[] | undefined = props.open && [
		...props.open,
		{
			entries: [
				!!props.onPath && {
					label: "Type a Path…",
					icon: "keyboard" as const,
					run: () => setPathOpen(true),
				},
			],
		},
	];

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
		// The open project's, its note and tags first: none where there is no project to go back to.
		...(props.onBack ? [] : (props.more ?? [{ entries: [] }])).map((section, i) => ({
			...section,
			label: section.label ?? "This project",
			entries: [
				i === 0 &&
					!!current && {
						label: TELL,
						icon: "note" as const,
						run: () => tellRoot(current, "Open now"),
					},
				...section.entries,
			],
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
			{filters && (
				<button
					ref={setFilterButton}
					type="button"
					className={cx("tb icon-only intro-filter", (filterOpen || picked.length > 0) && "on")}
					title={picked.length > 0 ? `Filter by tag: ${picked.join(", ")}` : "Filter by tag"}
					aria-label={picked.length > 0 ? `Filter by tag: ${picked.join(", ")}` : "Filter by tag"}
					aria-haspopup="menu"
					aria-expanded={filterOpen}
					onClick={() => setFilterOpen((was) => !was)}
				>
					<Icon name="filter" size={16} />
					{picked.length > 0 && (
						<i className="intro-count" aria-hidden="true">
							{picked.length}
						</i>
					)}
				</button>
			)}
		</div>
	);

	// New project from another window: the editor asks, so this one closes.
	const newElsewhere = () => {
		onClose();
		void newProjectInEditor();
	};
	const wordmark = <span className="intro-name">Roswaal</span>;

	// One's own, the open one first, in one list so that a pin counts the same for all.
	const ownPin = own ? pinOf(openEntry ? keptPin(openEntry.id) : keptHere ? null : own) : undefined;
	const mineTiles = pinnedFirst(
		[
			...(own && ownShown
				? [
						{
							key: openEntry ? keptPin(openEntry.id) : own,
							tile: (
								<ProjectTile
									key={own}
									name={projectName(own)}
									note={
										openEntry
											? `Open now · ${sizeText(openEntry.bytes)}`
											: shelf?.folder
												? "Open now · A folder"
												: "Open now"
									}
									about={ownFacts.note}
									picture={pictures[own]}
									kind={projectKind(ownFacts)}
									tags={ownFacts.tags}
									counts={projectCounts(ownFacts)}
									current
									onOpen={onClose}
									pin={ownPin}
									onMore={() => tellRoot(own, "Open now")}
									action={
										facts && tileMenu(projectName(own), () => tellRoot(own, "Open now"), ownPin)
									}
								/>
							),
						},
					]
				: []),
			...othersShown.map((one) => {
				const tell = () =>
					tellKept(one, one.savedAt === null ? undefined : sinceOpened(one.savedAt));
				return {
					key: keptPin(one.id),
					tile: (
						<ProjectTile
							key={one.id}
							name={one.name}
							note={[one.savedAt === null ? null : sinceOpened(one.savedAt), sizeText(one.bytes)]
								.filter(Boolean)
								.join(" · ")}
							about={one.note}
							picture={pictures[one.root]}
							tags={one.tags}
							disabled={busy}
							elsewhere={one.elsewhere}
							title={
								one.elsewhere
									? `${one.name} is open in another tab. Open it here instead…`
									: `Open ${one.name}`
							}
							onOpen={() => void takeKept(one)}
							pin={pinOf(keptPin(one.id))}
							onMore={one.elsewhere ? undefined : tell}
							// Not changed or deleted from under the tab that has it.
							action={
								!one.elsewhere &&
								tileMenu(one.name, tell, pinOf(keptPin(one.id)), {
									label: "Delete…",
									icon: "remove",
									danger: true,
									disabled: busy,
									run: () => setDeleting(one),
								})
							}
						/>
					),
				};
			}),
			...offeredShown.map((folder) => ({
				key: folderPin(folder.id),
				tile: (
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
						pin={pinOf(folderPin(folder.id))}
						action={forgetButton(folder.name, () => {
							pinProject(folderPin(folder.id), false);
							void folder.forget();
							setDropped((was) => [...was, folder.id]);
						})}
					/>
				),
			})),
			...listedShown.map((root) => {
				const look = lookOf(root);
				const missing = look.exists === false || look.directory === false;
				// Nothing to open is at its path: it is looked for, or let go of.
				const lost = missing || (look.initialised === false && root !== current);
				const at = openedAt(root);
				const tell = () => tellRoot(root, at === null ? undefined : sinceOpened(at));
				const drop = () => {
					onForget?.(root);
					setDropped((was) => [...was, root]);
					if (gone === root) setGone(null);
				};
				return {
					key: root,
					tile: (
						<ProjectTile
							key={root}
							name={projectName(root)}
							note={
								root === current
									? "Open now"
									: root === opening
										? "Opening…"
										: missing
											? "Not found at this path"
											: lost
												? "No Roswaal project here now"
												: root === gone
													? "Could not be opened"
													: at === null
														? undefined
														: sinceOpened(at)
							}
							folder={root}
							about={look.note}
							picture={pictures[root]}
							kind={projectKind(look)}
							tags={look.tags}
							counts={projectCounts(look)}
							current={root === current}
							gone={lost || root === gone}
							title={root}
							onOpen={() => (root === current ? onClose() : open(root))}
							pin={lost ? undefined : pinOf(root)}
							onMore={tell}
							// What is not there says what can be done about it, at once.
							foot={
								(lost || root === gone) && (
									<>
										{lost && canBrowse && (
											<button type="button" className="tb" onClick={() => void findIt(root)}>
												Find It…
											</button>
										)}
										{onForget && (
											<button type="button" className="tb" onClick={drop}>
												{TAKE_OFF}
											</button>
										)}
									</>
								)
							}
							action={
								!lost &&
								root !== gone &&
								tileMenu(
									projectName(root),
									tell,
									pinOf(root),
									onForget && { label: TAKE_OFF, icon: "close", run: drop },
								)
							}
						/>
					),
				};
			}),
		],
		pins,
		({ key }) => key,
	);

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
						{openSections && (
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
								sections={openSections ?? []}
							/>
						)}
						{props.onNew && (
							<button
								type="button"
								className="tb with-icon intro-new"
								title="New Project…"
								aria-label="New Project…"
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
					{start ? null : props.onBack ? (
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
					<TagFilterMenu
						button={filterButton}
						tiles={tagsHere}
						picked={picked}
						onPick={setPicked}
						onClose={() => setFilterOpen(false)}
					/>
				)}
				<PickedTags picked={picked} showing={mineShown + demosShown.length} onPick={setPicked} />
				{pathOpen && (
					<ProjectPathLine
						busy={props.doing ?? null}
						onOpen={(root, how) => void takePath(root, how)}
						onClose={() => setPathOpen(false)}
					/>
				)}
				{props.children}

				<div className="intro-body">
					{trouble !== null && !sheet && <p className="intro-trouble">{trouble}</p>}
					{start && !pathOpen && mine === 0 && !words && picked.length === 0 && (
						<Welcome open={openSections ?? []} onNew={props.onNew} />
					)}
					{mine > 0 && (
						<section className="intro-shelf">
							<h2>{IS_STATIC_HOST ? "In this browser" : "Recent"}</h2>
							{mineShown === 0 && <p className="intro-none">{nothing}</p>}
							<div className="project-grid">{mineTiles.map(({ tile }) => tile)}</div>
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
							{demosShown.length === 0 && <p className="intro-none">{nothing}</p>}
							<div className="project-grid">
								{demosShown.map((demo) => (
									<ProjectTile
										key={demo.dir}
										name={demo.name}
										about={demo.what}
										picture={EXAMPLE_PICTURES[demo.dir]?.[0]}
										kind={demo.kind}
										tags={demo.tags}
										demanding={demo.demanding !== undefined}
										onOpen={() => {
											setTrouble(null);
											setSheet(demo);
										}}
										onMore={() => {
											setTrouble(null);
											setSheet(demo);
										}}
									/>
								))}
							</div>
						</section>
					)}

					{!start && mine === 0 && demos.length === 0 && (
						<p className="intro-empty">{emptyReason(surface)}</p>
					)}
					{start && <StartFoot />}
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
				{telling && (
					<AboutWindow
						key={telling.name}
						name={telling.name}
						when={telling.when}
						picture={telling.picture}
						about={telling.about}
						others={wordsUsed(mineTags)}
						seen={telling.open ? () => api.seenTags().then(({ seen }) => seen) : undefined}
						opener={telling.opener}
						onSave={telling.save}
						onClose={() => setTelling(null)}
					/>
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

/** The first page before anything was opened: a line, and the ways to begin. */
function Welcome({ open, onNew }: { open: MenuSection[]; onNew?: () => void }) {
	const ways = open.flatMap(({ entries }) => entries.filter((one) => !!one));
	return (
		<section className="intro-welcome">
			<h1>The flow of creation, in your palms.</h1>
			<div className="intro-ways">
				{onNew && (
					<button type="button" className="tb primary with-icon" onClick={onNew}>
						<Icon name="plus" size={16} />
						New Project…
					</button>
				)}
				{ways.map((way) => (
					<button key={way.label} type="button" className="tb with-icon" onClick={way.run}>
						{way.icon && <Icon name={way.icon} size={16} />}
						{way.label}
					</button>
				))}
			</div>
		</section>
	);
}

/** Where to read on, and how a project is made in a terminal. */
function StartFoot() {
	const page = (slug: string, words: string) => (
		<a href={pageHref("docs", slug)} target={pageTarget("docs")} onClick={guardLeave}>
			{words}
		</a>
	);
	return (
		<footer className="start-foot">
			{page("getting-started", "Getting started")}
			{page("command-line", "Command line")}
			{page("release-notes", `What is new in ${VERSION}`)}
			<span className="spacer" />
			<span>
				In a terminal: <code>roswaal new &lt;folder&gt;</code>
			</span>
		</footer>
	);
}
