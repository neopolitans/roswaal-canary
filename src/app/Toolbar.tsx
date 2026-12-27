/**
 * The editor's floating chrome: the clusters along the top of the window.
 *
 * There is no bar. The graph fills the window and these float over it in small
 * groups, Procreate's way: what you work on at the left -- the mark, the
 * project, the open document and its tools -- and what you work with at the
 * right -- compiling, the Inspector, and the other windows.
 *
 * ## Why two components rather than one
 *
 * **Everything in `ProjectBar` is about the project**, everything in
 * `DocumentBar` is about the thing you have open, and the document's groups are
 * simply absent when you have nothing open. A control can only be added to one
 * of them, and the function it lands in says which it is. `ProjectBar` draws the
 * row and takes the document's groups as a slot, so the two still read as one
 * row on screen.
 *
 * ## Commands in, no state
 *
 * Both take their actions as named callbacks and hold nothing. A bar that knew
 * how to create a graph would be a second place that knows, and the first is
 * `App.tsx`, which owns the document. The one thing read from elsewhere is the
 * workspace, for the buttons that put the Project and Inspector cards out.
 *
 * ## On a phone
 *
 * The row keeps the mark, the open document, its primary action and a More
 * menu. The two cards are on the bar along the bottom instead, and a row that
 * repeated them would run off a 393-point screen.
 */

import type { ReactNode } from "react";
import type { RoswaalConfig } from "../core/schema.js";
import { GRAPH } from "./actions/graph.js";
import { hint, keyFor } from "./actions/keys.js";
import { PANELS } from "./actions/more.js";
import { type Offer, offersOf } from "./actions/offers.js";
import { useOffers } from "./actions/useOffers.js";
import { cx } from "./cx.js";
import { EXPORT_ANCHOR } from "./ExportMenu.jsx";
import { FloatingTools, ToolGroup } from "./FloatingTools.jsx";
import { Icon } from "./icons.jsx";
import { MarkMenu } from "./MarkMenu.jsx";
import { MenuButton } from "./Menu.jsx";
import { ModeStrip } from "./ModeStrip.jsx";
import type { MenuEntry, MenuSection } from "./menuModel.js";
import { useNextLayout } from "./nextLayout.js";
import { useNarrowBar, usePhone } from "./Popout.jsx";
import { PANEL_EMPTY, PANEL_ICONS, PANEL_TITLES, type PanelId } from "./panels.js";
import { WindowMark } from "./WindowMark.jsx";
import { useCompact, useWorkspaceControls, type WorkspaceControlsValue } from "./Workspace.jsx";

export interface ProjectBarProps {
	config: RoswaalConfig;
	/** Non-null while something long-running is in flight. */
	busy: string | null;
	/** The open document's groups: its tab and its tools. */
	document?: ReactNode;
	/**
	 * The place is in front: compiling and making graphs and maps are a
	 * graph's, and give way, and the right card is Properties.
	 */
	place?: boolean;
	/** The panels the Panels menu offers: `panelsFor` what is open. */
	panels: PanelId[];
	/**
	 * Opens a panel that is there only once something opens it -- Refactor as
	 * its button does, Code and Properties with a note of how to fill them --
	 * so the Panels menu opens it rather than greying it out.
	 */
	onOpenPanel?: Partial<Record<PanelId, () => void>>;
	/** While somebody draws the panels stand aside: one press for all of them, and the menu beside it for each. */
	aside?: { out: boolean; toggle: () => void };
	/** The left and right column buttons in the bar, as well as in the Panels menu. */
	panelButtons: boolean;
	/** The open document's primary action, at the end of the compile group. */
	action?: ReactNode;
	/** Script analysis' button, before compiling: `AnalysisPill`. */
	analysis?: ReactNode;
	/**
	 * The 1.2.0 layout: one Build button in place of the compile group. See
	 * `BuildGroup`. Absent draws 1.1.0's group.
	 */
	build?: BuildState;
	/** The document's tools as entries of the More menu, on a phone: `graphMenuEntries`. */
	phoneMenu?: MenuEntry[];
	onRefresh: () => void;
	onNewGraph: () => void;
	onNewMap: () => void;
	onCompileMode: (mode: RoswaalConfig["compileMode"]) => void;
	/** Live Sync in the compile-mode menu: given only while the code editor is in front. */
	liveSync?: LiveSyncToggle;
	onCompileProject: () => void;
	onOpenDocs: () => void;
	/** The node designer, in its own window: a form over a node definition. */
	onOpenDesigner: () => void;
	onOpenSettings: () => void;
	/** The Export menu, which drops from its button. */
	onExport: () => void;
	/**
	 * Open the introduction panel. No anchor: it is centred rather than dropped
	 * under the mark, because the same panel opens from a header in two other
	 * windows that have nothing to anchor it to.
	 */
	onOpenIntro: () => void;
	/** Beside Export where the row has room: the place editor's Capture, in the New Layout. */
	placeTools?: ReactNode;
	/** In the middle of the row where it has room: the place editor's modes, in the New Layout. */
	placeModes?: ReactNode;
	/** They are beside the mark instead: `drawRoom.ts`. */
	placeModesFirst?: boolean;
	/** New project…, in the 1.2.0 layout's menu from the mark. */
	onNewProject: () => void;
}

/** The project's Live Sync, as Settings › This Project › Compiling has it. */
export interface LiveSyncToggle {
	on: boolean;
	onChange: (on: boolean) => void;
}

/**
 * Live Sync, under the compile modes in their menu, in the code editor only
 * (the author, 18 Dec 2026): the same setting as Settings › This Project › Compiling's.
 */
export function liveSyncSections(toggle: LiveSyncToggle | undefined): MenuSection[] {
	if (!toggle) return [];
	return [
		{
			label: "Code editor",
			entries: [
				{
					label: "Live Sync",
					hint: "as you pause",
					title: toggle.on
						? "Applies this Luau to its graph as you pause. Turn off to apply with Apply to graph."
						: "Applies this Luau to its graph as you pause, with no preview. Undo from the graph.",
					checked: toggle.on,
					run: () => toggle.onChange(!toggle.on),
				},
			],
		},
	];
}

export type OpenPanels = ProjectBarProps["onOpenPanel"];

/** Each panel for what is open, to show or hide: the Panels menu's, and More's on a phone. */
export function panelMenuEntries(
	panels: PanelId[],
	onOpenPanel: OpenPanels,
	cards: WorkspaceControlsValue,
): MenuEntry[] {
	return panels.map((id) => {
		// Not there until opened: the menu opens it (see onOpenPanel).
		const open = onOpenPanel?.[id];
		if (open && !cards.available(id))
			return { label: PANEL_TITLES[id], icon: PANEL_ICONS[id], checked: false, run: open };
		return {
			label: PANEL_TITLES[id],
			icon: PANEL_ICONS[id],
			checked: cards.available(id) && cards.cardShown(id),
			disabled: !cards.available(id),
			title: cards.available(id) ? undefined : PANEL_EMPTY[id],
			run: () => cards.toggleCard(id),
		};
	});
}

/** Each panel, for the search for an action, as the Panels menu has it. */
export function usePanelOffers(panels: PanelId[], onOpenPanel: OpenPanels): void {
	const cards = useWorkspaceControls();
	useOffers(() => {
		const rows: Partial<Record<PanelId, Offer>> = {};
		for (const id of panels) {
			const open = onOpenPanel?.[id];
			const there = cards.available(id);
			rows[id] = {
				why: there || open ? undefined : PANEL_EMPTY[id].replace(/\.$/, ""),
				on: there && cards.cardShown(id),
				run: () => (open && !there ? open() : cards.toggleCard(id)),
			};
		}
		return offersOf(PANELS, rows);
	});
}

export function ProjectBar(props: ProjectBarProps) {
	usePanelOffers(props.panels, props.onOpenPanel);
	const phone = usePhone();
	// Narrower than the whole row: the rarely used half folds into More.
	const narrow = useNarrowBar();
	// 1.2.0: the mark's menu has the gallery and the other windows.
	const next = useNextLayout();
	// The strip is not on a phone: More has the other windows instead.
	const modes = phone && !next;
	const cards = useWorkspaceControls();
	const panelEntries = panelMenuEntries(props.panels, props.onOpenPanel, cards);
	const scripting = !props.place;
	const rightTitle = props.panels.includes("mapItem")
		? "Instance and This map — the picked row's fields, and the map's own"
		: scripting
			? "Inspector — the selected node, or the graph's own settings"
			: "Properties — the picked instance, or the place";
	// The Project and Inspector buttons, where Settings › Appearance › Layout and Size › Panel buttons says
	// so. On a tablet the columns are drawers, and the Panels menu's Left and
	// Right column slide them out as these would, so Hidden holds there too.
	// A phone has its own at the ends of the bottom bar.
	const columnButtons = props.panelButtons;
	const leftTitle = "Project — the files, the DataModel and Variables";
	const columnEntries: MenuEntry[] = [
		{
			label: "Left column",
			icon: "panelLeft",
			hint: "Project",
			title: leftTitle,
			checked: cards.isOpen("left"),
			disabled: !cards.has("left"),
			run: () => cards.toggle("left"),
		},
		{
			label: "Right column",
			icon: "panelRight",
			hint: props.panels.includes("mapItem") ? "Instance" : scripting ? "Inspector" : "Properties",
			title: rightTitle,
			checked: cards.isOpen("right"),
			disabled: !cards.has("right"),
			run: () => cards.toggle("right"),
		},
	];

	const compileMode = props.config.compileMode;
	// One button saying which, with the other in its menu: the two side by
	// side took a third of the room the tabs need.
	const modeMenu = (
		<MenuButton
			label={compileMode === "manual" ? "Manual" : "Dynamic"}
			title="How generated Luau reaches disk"
			sections={[
				{
					label: "Generated Luau reaches disk",
					entries: [
						{
							label: "Dynamic",
							hint: "on every edit",
							checked: compileMode === "hot",
							run: () => props.onCompileMode("hot"),
						},
						{
							label: "Manual",
							hint: "when you compile",
							checked: compileMode === "manual",
							run: () => props.onCompileMode("manual"),
						},
					],
				},
				...liveSyncSections(props.liveSync),
			]}
		/>
	);

	const buildProps: BuildGroupProps = {
		state: props.build ?? NO_BUILD,
		mode: compileMode,
		busy: props.busy,
		action: props.action,
		...(props.liveSync ? { liveSync: props.liveSync } : {}),
		onCompileMode: props.onCompileMode,
		onCompileProject: props.onCompileProject,
		onExport: props.onExport,
	};

	// In the More menu, where a menu has the room, the two side by side.
	const mode = (
		<span className="segmented" title="How generated Luau reaches disk">
			<button
				className={props.config.compileMode === "manual" ? "on" : ""}
				onClick={() => props.onCompileMode("manual")}
			>
				Manual
			</button>
			<button
				className={props.config.compileMode === "hot" ? "on" : ""}
				onClick={() => props.onCompileMode("hot")}
			>
				Dynamic
			</button>
		</span>
	);

	return (
		<FloatingTools label="Editor">
			{/* The way back out: the mark opens the introduction panel, which is
			    where an application's own icon is looked for, or in the 1.2.0
			    layout a menu with it. Its colour says which build this is -- see
			    `MarkedLogo`. */}
			<ToolGroup className="mark-group">
				{next ? (
					<MarkMenu
						window="editor"
						onProjects={props.onOpenIntro}
						onNewProject={props.onNewProject}
						onSettings={props.onOpenSettings}
					/>
				) : (
					<WindowMark window="editor" onOpen={props.onOpenIntro} />
				)}
			</ToolGroup>
			{!phone && props.placeModesFirst && props.placeModes}
			{/* Editor, Design and Docs: which window this is, and the way to the
			    others. Not on a phone, where More has them, nor in the 1.2.0
			    layout, where the mark's menu does. */}
			{!next && <ModeStrip current="editor" />}

			{!phone && (
				<ToolGroup>
					{props.aside && (
						<button
							type="button"
							className={cx("tb icon-only", props.aside.out && "on")}
							title={props.aside.out ? "Put the panels aside" : "Bring back the panels"}
							aria-label="Panels"
							aria-pressed={props.aside.out}
							onClick={props.aside.toggle}
						>
							<Icon name="layout" size={16} />
						</button>
					)}
					{columnButtons && !props.aside && (
						<button
							className={cx("tb icon-only", cards.isOpen("left") && "on")}
							title={leftTitle}
							aria-label="Show or hide the Project card"
							aria-pressed={cards.isOpen("left")}
							disabled={!cards.has("left")}
							onClick={() => cards.toggle("left")}
						>
							<Icon name="panelLeft" size={16} />
						</button>
					)}
					{/* The columns and the panels for what is open, to bring back
					    one that was closed or hide one. Always here, however narrow
					    the bar: it is the way back to a panel. New graph and New node
					    map are on each folder in the Project panel, where they say
					    where they make it. */}
					<MenuButton
						label={props.aside ? null : <Icon name="layout" size={16} />}
						className={props.aside && "icon-only panels-more"}
						title="Panels — show or hide each one, or a whole column"
						sections={[
							{ label: "Columns", entries: columnEntries },
							{ label: "Panels", entries: panelEntries },
						]}
					/>
					{!narrow && !props.aside && (
						<>
							<button
								className="tb icon-only"
								title="Refresh — re-read the project from disk"
								aria-label="Refresh the project"
								onClick={props.onRefresh}
							>
								<Icon name="refresh" size={16} />
							</button>
						</>
					)}
				</ToolGroup>
			)}

			{props.document}

			{(phone || (narrow && !props.placeModesFirst)) && props.placeModes}

			<span className="spacer" />

			{!phone && !narrow && !props.placeModesFirst && props.placeModes}

			{phone || narrow ? (
				<>
					{props.analysis}
					{props.build && scripting && !phone ? (
						<BuildGroup {...buildProps} />
					) : (
						props.action && <ToolGroup>{props.action}</ToolGroup>
					)}
					<ToolGroup>
						{!phone && columnButtons && !props.aside && (
							<button
								className={cx("tb icon-only", cards.isOpen("right") && "on")}
								title={rightTitle}
								aria-label="Show or hide the Inspector"
								aria-pressed={cards.isOpen("right")}
								disabled={!cards.has("right")}
								onClick={() => cards.toggle("right")}
							>
								<Icon name="panelRight" size={16} />
							</button>
						)}
						{!phone && (
							<button
								className="tb icon-only"
								title={hint(
									"Export — the project as a zip, or its place as .rbxl or .rbxlx",
									GRAPH.export,
								)}
								aria-label="Export"
								{...{ [EXPORT_ANCHOR]: "" }}
								onClick={props.onExport}
							>
								<Icon name="export" size={16} />
							</button>
						)}
						<MenuButton
							label={<Icon name="more" size={16} />}
							title="More"
							align="end"
							sections={[
								scripting
									? {
											content: mode,
											entries: [
												{
													label: "Compile Project",
													icon: "build",
													disabled: props.busy !== null,
													run: props.onCompileProject,
												},
											],
										}
									: { entries: [] },
								// The open graph's tools, on a phone: they act on the graph
								// on screen rather than the project.
								{ entries: phone ? (props.phoneMenu ?? []) : [] },
								// The panels, on a phone, where the bar has no Panels button.
								{ label: phone ? "Panels" : undefined, entries: phone ? panelEntries : [] },
								{
									entries: [
										{ label: "Refresh", icon: "refresh", run: props.onRefresh },
										scripting && { label: "New Graph", icon: "newFile", run: props.onNewGraph },
										scripting && { label: "New Node Map", icon: "map", run: props.onNewMap },
									],
								},
								{
									entries: [
										// The mode strip has them, where there is room for it, or
										// the mark's menu.
										modes && { label: "Docs", icon: "document", run: props.onOpenDocs },
										modes && { label: "Node Design", icon: "palette", run: props.onOpenDesigner },
										{ label: "Export…", icon: "export", run: props.onExport },
										{ label: "Settings", icon: "settings", run: props.onOpenSettings },
									],
								},
							]}
						/>
					</ToolGroup>
				</>
			) : (
				<>
					{props.analysis}
					{scripting && props.build && <BuildGroup {...buildProps} />}
					{scripting && !props.build && (
						<ToolGroup title="How generated Luau reaches disk">
							{modeMenu}
							<span className="divider" />
							<button
								className="tb with-icon tb-collapsible"
								title="Compile Project — every graph and node map in the project"
								disabled={props.busy !== null}
								onClick={props.onCompileProject}
							>
								{/* Drawn only where the row is short of room: see `tb-collapsible`. */}
								<Icon name="build" size={15} className="tb-icon-when-narrow" />
								<span className="tb-label">Compile Project</span>
							</button>
							{props.action}
						</ToolGroup>
					)}
					{/* The place's Save, alone: there is nothing to compile while it is in front. */}
					{!scripting && props.action && <ToolGroup>{props.action}</ToolGroup>}
					<ToolGroup>
						{columnButtons && !props.aside && (
							<>
								<button
									className={cx("tb icon-only", cards.isOpen("right") && "on")}
									title={rightTitle}
									aria-label="Show or hide the Inspector"
									aria-pressed={cards.isOpen("right")}
									disabled={!cards.has("right")}
									onClick={() => cards.toggle("right")}
								>
									<Icon name="panelRight" size={16} />
								</button>
								<span className="divider" />
							</>
						)}
						<button
							className="tb icon-only"
							title={hint(
								"Export — the project as a zip, or its place as .rbxl or .rbxlx",
								GRAPH.export,
							)}
							aria-label="Export"
							{...{ [EXPORT_ANCHOR]: "" }}
							onClick={props.onExport}
						>
							<Icon name="export" size={16} />
						</button>
						{props.placeTools}
						<button
							className="tb icon-only"
							title="Settings — the project's, this browser's, and themes"
							aria-label="Settings"
							onClick={props.onOpenSettings}
						>
							<Icon name="settings" size={16} />
						</button>
					</ToolGroup>
				</>
			)}
		</FloatingTools>
	);
}

/**
 * What the Build button needs to know about the open document.
 *
 * Only a graph has a state of its own. A node map, a Luau file or nothing open
 * keep their own primary action as the button, with the same menu beside it.
 */
export interface BuildState {
	/** A graph is in front, so the button speaks for its script. */
	graph: boolean;
	/** Luau is being written. */
	compiling: boolean;
	/** In Manual: the graph has changed since it was last compiled. */
	changes: boolean;
	/** The graph has a file to compile to. */
	canCompile: boolean;
	onCompileScript: () => void;
	/**
	 * A Luau file written from the graph is in front, not the graph: the state
	 * is its graph's, and the file's own actions (a draft's Apply to graph)
	 * follow it.
	 */
	keepAction?: boolean;
}

const NO_BUILD: BuildState = {
	graph: false,
	compiling: false,
	changes: false,
	canCompile: false,
	onCompileScript: () => {},
};

interface BuildGroupProps {
	state: BuildState;
	mode: RoswaalConfig["compileMode"];
	busy: string | null;
	/** The open document's own primary action, for anything but a graph. */
	action?: ReactNode;
	/** Live Sync, in the code editor: see `liveSyncSections`. */
	liveSync?: LiveSyncToggle;
	onCompileMode: (mode: RoswaalConfig["compileMode"]) => void;
	onCompileProject: () => void;
	onExport: () => void;
}

/**
 * Compile mode, Compile project and Compile script as one split button.
 *
 * The button says how the script stands rather than offering what is rarely
 * needed: a quiet Compiled with the mode's icon while there is nothing to do,
 * Compiling while Luau is written, and the blue Compile script, with a dot,
 * only when Manual has changes waiting. Its arrow holds the rest: both
 * compiles, the mode, and Export. That frees the room the row's tabs need.
 */
function BuildGroup({
	state,
	mode,
	busy,
	action,
	liveSync,
	onCompileMode,
	onCompileProject,
	onExport,
}: BuildGroupProps) {
	const touch = useCompact();
	const manual = mode === "manual";
	let main: ReactNode = action;
	if (state.graph) {
		if (state.compiling) {
			main = (
				<button type="button" className="tb with-icon build-state" disabled aria-live="polite">
					<Icon name="progressActivity" size={15} className="build-spin" />
					<span className="tb-label">Compiling…</span>
				</button>
			);
		} else if (manual && state.changes) {
			main = (
				<button
					type="button"
					className="tb primary with-icon"
					title={hint("Compile Script — this graph has changes not compiled yet", GRAPH.compile)}
					disabled={!state.canCompile || busy !== null}
					onClick={state.onCompileScript}
				>
					<Icon name="codeBlocks" size={15} />
					<span className="tb-label">Compile Script</span>
					<span className="build-dot" aria-label="Changes not compiled yet" />
				</button>
			);
		} else {
			main = (
				<button
					type="button"
					className="tb with-icon build-state"
					title={
						manual
							? hint("Manual — nothing new to compile. Compile it again anyway", GRAPH.compile)
							: hint("Dynamic — compiled on every edit. Compile it now anyway", GRAPH.compile)
					}
					disabled={!state.canCompile || busy !== null}
					onClick={state.onCompileScript}
				>
					<Icon name={manual ? "panToolAlt" : "autorenew"} size={15} className="build-mode-icon" />
					<span className="tb-label">Compiled</span>
				</button>
			);
		}
		if (state.keepAction && action)
			main = (
				<>
					{main}
					{action}
				</>
			);
	}
	return (
		<ToolGroup title="Build — compiling, and how generated Luau reaches disk">
			{main}
			{main && <span className="divider" />}
			<MenuButton
				label={null}
				className="icon-only build-more"
				title="Compile Script, Compile Project, Dynamic or Manual, Export"
				align="end"
				sections={[
					{
						entries: [
							state.graph && {
								label: "Compile Script",
								icon: "codeBlocks",
								hint: touch ? "this graph" : keyFor(GRAPH.compile),
								disabled: !state.canCompile || busy !== null,
								run: state.onCompileScript,
							},
							{
								label: "Compile Project",
								icon: "folderCode",
								hint: touch ? "every graph and map" : undefined,
								disabled: busy !== null,
								run: onCompileProject,
							},
						],
					},
					{
						label: "Generated Luau reaches disk",
						entries: [
							{
								label: "Dynamic",
								icon: "autorenew",
								hint: "on every edit",
								checked: !manual,
								run: () => onCompileMode("hot"),
							},
							{
								label: "Manual",
								icon: "panToolAlt",
								hint: "when you compile",
								checked: manual,
								run: () => onCompileMode("manual"),
							},
						],
					},
					...liveSyncSections(liveSync),
					{
						entries: [
							{
								label: "Export…",
								icon: "export",
								hint: touch ? undefined : keyFor(GRAPH.export),
								run: onExport,
							},
						],
					},
				]}
			/>
		</ToolGroup>
	);
}

/**
 * What is open, and the tools that only mean anything while it is.
 *
 * `kind` decides the whole group. A node map is a tree rather than a graph and
 * shares almost nothing with one, so it gets its name and none of the graph
 * tools -- rather than a graph's tools with six things disabled, which reads
 * as "broken" instead of "not applicable".
 *
 * The graph's name is its tab, drawn by `GraphTabs` beside this; its settings
 * are the Inspector's while nothing is selected. What is left here acts.
 */
export type DocumentBarProps = {
	kind: "graph";
	/** The graph is being compiled and must not be edited. */
	locked: boolean;
	/** How many nodes are selected; none previews the graph on screen. */
	selected: number;
	/** A function's graph is on screen, so an empty selection previews it. */
	inFunction: boolean;
	onAddNode: () => void;
	onRealign: () => void;
	/** Shows the Refactor panel, or hides it when it is showing. */
	onRefactor: () => void;
	/** The Refactor panel is showing. */
	refactorOpen: boolean;
	onPreview: () => void;
	/**
	 * The buttons alone, for the 1.2.0 layout's one bar for the graph
	 * (`CanvasStrip`'s `tools`), rather than a group of their own in the row.
	 */
	bare?: boolean;
};

/**
 * The graph's tools as entries of the More menu, on a phone, where the row has
 * no room for them as buttons.
 */
export function graphMenuEntries(
	props: Pick<
		Extract<DocumentBarProps, { kind: "graph" }>,
		"locked" | "onAddNode" | "onRealign" | "onRefactor" | "refactorOpen" | "onPreview"
	>,
): MenuEntry[] {
	return [
		{ label: "Add Node", icon: "search", disabled: props.locked, run: props.onAddNode },
		{ label: "Realign", icon: "layout", disabled: props.locked, run: props.onRealign },
		{ label: "Refactor", icon: "straighten", checked: props.refactorOpen, run: props.onRefactor },
		{ label: "Preview Luau", icon: "terminal", run: props.onPreview },
	];
}

export function DocumentBar(props: DocumentBarProps) {
	// On a phone the graph's tools are rows of the More menu instead.
	const phone = usePhone();
	const previewTitle =
		props.selected > 0
			? hint("Preview Luau — what these nodes produced, in the generated file", GRAPH.preview)
			: props.inFunction
				? hint("Preview Luau — this function's", GRAPH.preview)
				: hint("Preview Luau — the whole script's", GRAPH.preview);

	if (phone) return null;

	const buttons = (
		<>
			<button
				className="tb icon-only"
				disabled={props.locked}
				title="Add Node — at the centre of the view. Right-clicking the canvas does the same, where you click."
				aria-label="Add Node"
				onClick={props.onAddNode}
			>
				<Icon name="search" size={16} />
			</button>
			<button
				className={cx("tb icon-only", props.refactorOpen && "on")}
				title={`Refactor — ${hint("Realign", GRAPH.realign)}, Split into rows, and Gets shared or one per reader`}
				aria-label="Refactor"
				aria-pressed={props.refactorOpen}
				onClick={props.onRefactor}
			>
				<Icon name="layout" size={16} />
			</button>
			{/* With a selection it picks out what those nodes produced; without
			    one it is the whole script. `P` does the same. */}
			<button
				className="tb icon-only"
				title={previewTitle}
				aria-label="Preview Luau"
				onClick={props.onPreview}
			>
				<Icon name="terminal" size={16} />
			</button>
		</>
	);
	return props.bare ? buttons : <ToolGroup>{buttons}</ToolGroup>;
}

/**
 * The open document's primary action, at the end of the compile group: a
 * graph compiles, a node map writes its project file, and the place saves
 * its changes -- `hasPath` there is whether it has any. A model file by
 * itself saves as the place does.
 */
export function DocumentAction({
	kind,
	busy,
	hasPath,
	onCompile,
}: {
	kind: "graph" | "map" | "place" | "model";
	busy: string | null;
	hasPath: boolean;
	onCompile: () => void;
}) {
	const saves = kind === "place" || kind === "model";
	return (
		<button
			className="tb primary with-icon tb-collapsible"
			title={
				saves
					? hasPath
						? hint(`Save the ${kind}'s changes into its file`, GRAPH.compile)
						: "No changes to save"
					: kind === "map"
						? hint("Write project file — the Rojo project this map describes", GRAPH.compile)
						: hint("Compile Script — just this document", GRAPH.compile)
			}
			disabled={!hasPath || busy !== null}
			onClick={onCompile}
		>
			<Icon name={saves ? "save" : "build"} size={15} />
			<span className="tb-label">
				{saves ? "Save" : kind === "map" ? "Write project file" : "Compile Script"}
			</span>
		</button>
	);
}
