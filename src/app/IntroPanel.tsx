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
import { EXAMPLE_PICTURES } from "./examplePictures.js";
import { chooseFolder } from "./folderDialog.js";
import { type RememberedFolder, useHostCan } from "./host.js";
import { Icon } from "./icons.jsx";
import { MenuButton } from "./Menu.jsx";
import type { MenuSection } from "./menuModel.js";
import { ProjectTags, ProjectTile } from "./ProjectTile.jsx";
import { type EditorOpener, liveEditorOpener, switchMode, whenEditorOpens } from "./pageHost.jsx";
import { IS_STATIC_HOST, type Page, pageHref } from "./pages.js";
import { MarkedLogo } from "./previewBuild.jsx";
import { projectPictures } from "./projectPictures.js";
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
	 * Open a project in this window, answering whether it opened. Only the
	 * editor can; the other two hand the root to the host and open the editor
	 * tab instead.
	 */
	onOpen?: (root: string) => Promise<boolean>;
	/**
	 * Open an example: a copy already made at `root`, or on the website its
	 * download, in place of the project the browser holds. The editor's, as
	 * `onOpen` is.
	 */
	onExample?: EditorOpener["example"];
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
	/** Open one, asking for permission if it needs it. Answers whether it did. */
	onOpenFolder?: (folder: RememberedFolder) => Promise<boolean>;
	/** Back to the picker, where this window has one. */
	onHome?: () => void;
	/** Export the open project, before an example takes its place. */
	onExport?: () => void;
	/** What the editor offers besides: the Open menu, New, and the rest under More. */
	open?: MenuSection[];
	onNew?: () => void;
	more?: MenuSection[];
	/** File inputs those need, which outlast the menu that presses them. */
	children?: ReactNode;
	onClose: () => void;
}

/** What to say when there is nothing to list: how a project is opened, or where. */
function emptyReason(surface: Page): string {
	return surface === "editor"
		? "Nothing opened yet. Open a folder to get started."
		: "No projects yet. The editor is where one is opened.";
}

export function IntroPanel(props: IntroPanelProps) {
	const { surface, current, facts, onOpen, onForget, folders, onOpenFolder, onHome, onClose } =
		props;

	const [recent] = useState<string[]>(() => recentProjects());
	const [pictures] = useState(() => projectPictures());
	// What each recent project is, asked once. Absent until the host answers.
	const [looks, setLooks] = useState<Record<string, ProjectLook>>({});
	const canInspect = useHostCan("inspect");
	// Demo folder name -> its root here. Empty until the host answers.
	const [demoRoots, setDemoRoots] = useState<Record<string, string>>({});
	// The example whose sheet is open.
	const [sheet, setSheet] = useState<DemoProject | null>(null);
	// The example being opened, and why the last attempt did not finish.
	const [busy, setBusy] = useState(false);
	const [trouble, setTrouble] = useState<string | null>(null);
	// A recent project that would not open, and so is offered for removal.
	const [gone, setGone] = useState<string | null>(null);
	// Roots taken off the list in this panel, so the tile goes at once.
	const [dropped, setDropped] = useState<string[]>([]);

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
			if (e.key !== "Escape" || busy) return;
			if (sheet) setSheet(null);
			else onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, sheet, busy]);

	// Open a project from whichever window this is.
	//
	// In the editor that is a local matter. Anywhere else it is the host's:
	// point the daemon at it, then open the editor, which adopts what the
	// daemon has.
	const open = (root: string) => {
		if (onOpen) {
			setTrouble(null);
			void onOpen(root).then((opened) => {
				// Only on success. A project that would not open leaves the
				// panel where it is, with the entry still on screen to take off
				// the list — closing would hide the one thing left to do about
				// it behind opening the panel again.
				if (opened) onClose();
				else setGone(root);
			});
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

	const listed = recent.filter((root) => !dropped.includes(root));
	const offered = (folders ?? []).filter((one) => !dropped.includes(one.id));
	// The browser's own project is on no list: it is the one there is.
	const own = current && !listed.includes(current) ? current : null;
	const mine = (own ? 1 : 0) + listed.length + offered.length;

	// A remembered folder, which may have to ask before it can be read.
	const takeFolder = (folder: RememberedFolder) => {
		if (!onOpenFolder) return;
		setTrouble(null);
		void onOpenFolder(folder).then((opened) => {
			if (opened) onClose();
			else setGone(folder.id);
		});
	};
	const demos = DEMO_PROJECTS.filter((one) => IS_STATIC_HOST || demoRoots[one.dir] !== undefined);

	/**
	 * Opens an example.
	 *
	 * On the website it is downloaded, and takes the place of the project the
	 * browser holds. An installed Roswaal copies it, never opening the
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
		...(props.more ?? []),
		{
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

	return (
		<div className="intro-backdrop">
			<div className="intro-panel" role="dialog" aria-label="Projects">
				<header className="intro-head">
					<span className="logo">
						<MarkedLogo height={22} title="Roswaal" />
						Roswaal
					</span>
					<span className="version">{VERSION}</span>
					<span style={{ flex: 1 }} />
					{props.open && (
						<MenuButton label="Open" title="Open a project" align="end" sections={props.open} />
					)}
					{props.onNew && (
						<button
							type="button"
							className="tb icon-only intro-new"
							title="New project…"
							aria-label="New project…"
							onClick={props.onNew}
						>
							<Icon name="plus" size={18} />
						</button>
					)}
					<MenuButton label="More" title="More" align="end" sections={more} />
					<button type="button" className="tb intro-done" onClick={onClose}>
						Done
					</button>
				</header>
				{props.children}

				<div className="intro-body">
					{trouble !== null && !sheet && <p className="intro-trouble">{trouble}</p>}
					{mine > 0 && (
						<section className="intro-shelf">
							<h2>{IS_STATIC_HOST ? "In this browser" : "Recent"}</h2>
							<div className="project-grid">
								{own && (
									<ProjectTile
										name={projectName(own)}
										note="Open now"
										picture={pictures[own]}
										kind={facts && projectKind(facts)}
										tags={facts && projectTags(facts)}
										current
										onOpen={onClose}
									/>
								)}
								{offered.map((folder) => (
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
								{listed.map((root) => {
									const look: ProjectFacts & Partial<ProjectLook> =
										root === current && facts ? facts : (looks[root] ?? {});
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
						</section>
					)}

					{demos.length > 0 && (
						<section className="intro-shelf">
							<h2>Examples</h2>
							<div className="project-grid">
								{demos.map((demo) => (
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

				{sheet && (
					<ExampleSheet
						key={sheet.dir}
						demo={sheet}
						replaces={
							IS_STATIC_HOST ? (current ? projectName(current) : "the project there") : null
						}
						busy={busy}
						trouble={trouble}
						onExport={props.onExport}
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
	/** The project it takes the place of, on the website. */
	replaces: string | null;
	busy: boolean;
	trouble: string | null;
	onExport?: () => void;
	onOpen: () => void;
	onClose: () => void;
}) {
	const { demo, replaces, busy } = props;
	const pictures = EXAMPLE_PICTURES[demo.dir] ?? [];
	const [shown, setShown] = useState(pictures[0]);
	const size = replaces !== null && demo.size ? ` ${demo.size} to download.` : "";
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
					{replaces !== null && (
						<p className="example-replaces">
							This browser holds one project. Opening this replaces <b>{replaces}</b>.
						</p>
					)}
					{props.trouble !== null && <p className="intro-trouble">{props.trouble}</p>}
					<div className="example-foot">
						<button type="button" className="tb" autoFocus disabled={busy} onClick={props.onClose}>
							Cancel
						</button>
						{replaces !== null && props.onExport && (
							<button type="button" className="tb" disabled={busy} onClick={props.onExport}>
								Export {replaces} first…
							</button>
						)}
						<button type="button" className="tb primary" disabled={busy} onClick={props.onOpen}>
							{busy ? "Opening…" : replaces !== null ? "Open" : "Open a copy…"}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
