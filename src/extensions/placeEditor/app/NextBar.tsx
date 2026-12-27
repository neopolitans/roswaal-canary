/**
 * The 3D view's bar in the New Layout: one main bar of the most used tools,
 * one row above it for what is picked and the tool's options, and the View
 * chip at the top right for the camera's axes, readout and speed.
 *
 * The modes are tabs in the top row for a mouse (`ModeTabs.tsx`).
 *
 * Eleven tiles where there is room, named with a mouse and icons alone for a
 * finger; the six most used and More on a small screen, whose More holds the
 * rest. A phone held sideways has the same tiles and chips on two rails:
 * SideRails.tsx. The Legacy Layout's bar is `ViewportBar`.
 */

import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { useOffers } from "../../../app/actions/useOffers.js";
import { useCaptureOn } from "../../../app/captureOn.js";
import { cx } from "../../../app/cx.js";
import { Icon, type IconName } from "../../../app/icons.jsx";
import { requestInsert } from "../../../app/insertObject.js";
import { Menu } from "../../../app/Menu.jsx";
import type { MenuEntry } from "../../../app/menuModel.js";
import { knownAs } from "../../../app/motion.js";
import { Moves } from "../../../app/motionHooks.jsx";
import { useMedia } from "../../../app/Popout.jsx";
import { requestTreeAction } from "../../../app/placeActions.js";
import { onPlaceSteps, placeSteps, stepPlace } from "../../../app/placeHistory.js";
import { roomChanged } from "../../../app/room.js";
import { useWorkspaceControls } from "../../../app/Workspace.jsx";
import { touchScreen } from "../touch.js";
import { type Corner, over, SnapChip, useAway, useTold } from "./BarChips.jsx";
import { useBarRoom } from "./barRoom.js";
import { CaptureCountdown, CapturePop, RecordingBadge, useCapture } from "./CaptureMenu.jsx";
import { ModeTabs } from "./ModeTabs.jsx";
import { placeOffers } from "./placeOffers.js";
import { AtHand } from "./shapes/AtHand.jsx";
import { PHONE } from "./shapes/alone.jsx";
import { ModeFormOf, ROOMY, ROOMY_FOR_A_FINGER, WIDE } from "./shapes/modeForm.js";
import {
	SculptOver,
	SculptPut,
	SculptRow,
	SculptSteps,
	SculptTold,
	SculptTools,
	SculptView,
	sculptMore,
} from "./shapes/SculptBar.jsx";
import {
	SketchOver,
	SketchPut,
	SketchRow,
	SketchSteps,
	SketchTold,
	SketchTools,
	SketchView,
	sketchMore,
} from "./sketches/SketchBar.jsx";
import { TileDock } from "./TileDock.jsx";
import {
	AssetCard,
	GIZMO,
	RenderBadge,
	SnapFields,
	SpeedField,
	Tile,
	useKeyboardOver,
	useViewport,
} from "./Viewport.jsx";
import type { ViewportController, ViewportState } from "./viewport/controller.js";
import type { RenderSettings } from "./viewport/view.js";
import {
	type ActionView,
	barGroups,
	moreActions,
	toolOptions,
	type ViewActionId,
	viewAction,
} from "./viewport/viewActions.js";
import { modeOf, VIEW_MODES } from "./viewport/viewModes.js";

/** Too narrow for twelve tiles between two touch sticks: an iPad Mini held upright, and under. */
export const SMALL = "(max-width: 979px)";
/**
 * Too narrow for a tool's options in the row, between the touch sticks and
 * their Up and Down: an iPad Mini on its side, and a 13-inch iPad held upright.
 * An 11-inch one on its side has the room.
 */
export const TIGHT = "(max-width: 1179px) and (hover: none) and (pointer: coarse)";

export interface ViewTilesProps {
	controller: ViewportController;
	/** An action waits for DataModel's tree, and none is mounted: mount one. */
	onTreeWanted?: () => void;
	/** An editing tool was pressed with editing off: asks to turn it on, and answers whether it is. */
	onEditingWanted: () => Promise<boolean>;
}

/** The view's actions as tiles and chips, and what presses them: the bar's and the rails'. */
export function useViewTiles({ controller, onTreeWanted, onEditingWanted }: ViewTilesProps) {
	const state = useViewport(controller);
	const cards = useWorkspaceControls();
	const [undoCount, redoCount] = useSyncExternalStore(onPlaceSteps, placeSteps).split("|");

	const view: ActionView = {
		tool: state.tool,
		editable: state.editable,
		pivotEdit: state.pivotEdit,
		pivotNote: state.pivotNote,
		space: state.space,
		boxSelect: state.boxSelect,
		scaleBoth: state.scaleBoth,
		picked: state.pick?.count ?? 0,
		canUndo: undoCount !== "0",
		canRedo: redoCount !== "0",
		statsOverlay: state.statsOverlay,
		shapesKept: controller.hasShapes(),
		dataModelShown: cards.cardShown("datamodel"),
		propertiesShown: cards.cardShown("properties"),
	};

	const run = (id: ViewActionId) => {
		switch (id) {
			case "undo":
			case "redo":
				return stepPlace(id);
			case "insert":
				if (requestInsert(controller.picked()) === "waiting") onTreeWanted?.();
				return;
			case "duplicate":
			case "delete": {
				const picked = controller.pickedIn();
				if (
					picked &&
					requestTreeAction({ action: id, stamp: picked.stamp, indexes: picked.items }) ===
						"waiting"
				)
					onTreeWanted?.();
				return;
			}
			case "tile":
				return controller.startTile();
			case "datamodel":
			case "properties":
				return cards.toggleCard(id);
			default:
				return controller.act(id);
		}
	};

	// An action pressed with editing off, run once the view hears it is on.
	const waiting = useRef<ViewActionId | null>(null);
	const press = (id: ViewActionId, needsEditing: boolean) => {
		if (!needsEditing) return run(id);
		waiting.current = id;
		void onEditingWanted().then((on) => {
			if (!on) waiting.current = null;
		});
	};
	useEffect(() => {
		const id = waiting.current;
		if (!state.editable || !id) return;
		waiting.current = null;
		run(id);
	});

	useOffers(() => placeOffers({ controller, view, press, onTreeWanted, onEditingWanted }));

	/** The action as this bar offers it: one that only waits on editing can be pressed, which asks. */
	const offered = (id: ViewActionId) => {
		const shown = viewAction(id, view);
		return shown.needsEditing
			? { ...shown, disabled: false, title: `${shown.label}. Editing is off: press to turn it on` }
			: shown;
	};

	const tile = (id: ViewActionId) => {
		const shown = offered(id);
		const tool = id === "select" || id === "move" || id === "rotate" || id === "scale";
		return (
			<Tile
				key={id}
				icon={shown.icon}
				label={shown.label}
				short={shown.short}
				title={shown.title}
				on={shown.on}
				disabled={shown.disabled}
				onClick={() => press(id, shown.needsEditing)}
				className={cx(id === "shapes" && view.shapesKept && "shapes-kept")}
				{...(tool
					? { role: "radio", "aria-checked": shown.on }
					: id === "datamodel" || id === "properties"
						? { "aria-pressed": shown.on }
						: {})}
			/>
		);
	};

	/** An action in the row: its icon, or its name beside it. */
	const chip = (id: ViewActionId, named = false) => {
		const shown = offered(id);
		// Global and Object are the two ends of one switch, neither of them "on".
		const toggles = id === "box" || id === "bothSides" || id === "pivot";
		return (
			<button
				key={id}
				type="button"
				className={cx("vp-chip", shown.on && "on")}
				title={shown.title}
				aria-label={shown.label}
				aria-pressed={toggles ? shown.on : undefined}
				disabled={shown.disabled}
				onClick={() => press(id, shown.needsEditing)}
			>
				<Icon name={shown.icon} size={18} />
				{named && <span>{shown.label}</span>}
			</button>
		);
	};

	const pick = state.pick;
	const toolOut = state.tool === "move" || state.tool === "rotate" || state.tool === "scale";
	/** What is picked, with its menu, and the cross that clears it. */
	const picked = (finger: boolean) =>
		pick && (
			<span className="vp-picked">
				<button
					type="button"
					className="vp-chip vp-pick"
					title="What is picked: its menu"
					aria-haspopup="menu"
					onClick={(e) => {
						const at = over(e.currentTarget);
						controller.menuForPicked(at.x, at.y, finger);
					}}
				>
					<Icon name="instance" size={18} />
					<span className="vp-pick-said">
						<b>{pick.count > 1 ? `${pick.count} picked` : pick.name}</b>
						<small>{pick.count > 1 ? `Last: ${pick.name}` : pick.className}</small>
					</span>
					<Icon name="chevron" size={12} />
				</button>
				{/* A finger has no Esc, and with Box on its tap on empty space leaves what is picked. */}
				{chip("clear")}
			</span>
		);
	/** The options of the tool that is out. */
	const toolRow = (
		<>
			<SnapFields snap={state.snap} controller={controller} plane={state.tool === "move"} />
			{toolOptions(state.tool).map((id) => chip(id, true))}
		</>
	);
	return { state, view, cards, run, tile, chip, toolOut, picked, toolRow };
}

/** What either mode's session says of a pen. */
interface PenSession {
	subscribe: (heard: () => void) => () => void;
	getState: () => { penSeen: boolean };
}

/** The row of a mode. For a pen it looks as it does, and each thing in it takes a press from further round. */
export function ModeRow({ session, children }: { session: PenSession; children: ReactNode }) {
	const pen = useSyncExternalStore(session.subscribe, () => session.getState().penSeen);
	return (
		<div className={cx("vp-row", pen && "vp-row--pen")} role="toolbar" aria-label="What is in hand">
			{children}
		</div>
	);
}

/** Whether the view is so wide that bars at its sides are far from a hand, or too small for them. */
function useViewSize(
	controller: ViewportController,
	finger: boolean,
): { wide: boolean; tight: boolean } {
	const [size, setSize] = useState({ wide: false, tight: false });
	useEffect(() => {
		const host = controller.captureHost();
		if (!host || typeof ResizeObserver === "undefined") return;
		const measure = () => {
			const { clientWidth: across, clientHeight: down } = host;
			const wide = across > WIDE;
			const least = finger ? ROOMY_FOR_A_FINGER : ROOMY;
			const tight = across < least.width || down < least.height;
			setSize((was) => (was.wide === wide && was.tight === tight ? was : { wide, tight }));
		};
		measure();
		const watch = new ResizeObserver(measure);
		watch.observe(host);
		return () => watch.disconnect();
	}, [controller, finger]);
	return size;
}

/** What a mode has in the place of Build's: the bar's first three groups, the row, and what is over the view. */
interface ModeChrome {
	groups: readonly ReactNode[];
	row: ReactNode;
	session: PenSession;
	/** What More has of it, where the bar is short. */
	more: () => MenuEntry[];
	/** Says at the hand what the rest shows. */
	told: ReactNode;
	view: ReactNode;
	over: ReactNode;
}

/** A tile by its name alone, whatever key is written on it: Undo is the same one in every mode. */
const tileKnownAs = (el: HTMLElement): string =>
	el.querySelector(".vp-tile-label")?.textContent ?? knownAs(el);

/** The chrome of the mode a view is in; null in Build. */
export function modeChrome(
	{ shaping, sketching }: Pick<ViewportState, "shaping" | "sketching">,
	controller: ViewportController,
): ModeChrome | null {
	if (sketching)
		return {
			groups: [
				<SketchTools key="tools" session={sketching} />,
				<SketchSteps key="steps" session={sketching} />,
				<SketchPut key="put" session={sketching} />,
			],
			row: <SketchRow session={sketching} />,
			told: <SketchTold session={sketching} />,
			session: sketching,
			more: () => sketchMore(sketching),
			view: <SketchView session={sketching} />,
			over: <SketchOver session={sketching} />,
		};
	if (!shaping) return null;
	return {
		groups: [
			<SculptTools key="tools" session={shaping} />,
			<SculptSteps key="steps" session={shaping} />,
			<SculptPut key="put" session={shaping} />,
		],
		row: <SculptRow session={shaping} controller={controller} />,
		told: <SculptTold session={shaping} controller={controller} />,
		session: shaping,
		more: () => sculptMore(shaping),
		view: <SculptView session={shaping} controller={controller} />,
		over: <SculptOver session={shaping} controller={controller} />,
	};
}

export function NextViewportBar({
	captureSlot,
	modesSlot,
	...props
}: ViewTilesProps & {
	/** Where Capture goes in the top row; without it, it is at the bar's end. */
	captureSlot?: HTMLElement | null;
	/** Where the modes' tabs go in the top row; without it, they are tiles of the bar. */
	modesSlot?: HTMLElement | null;
}) {
	const { controller } = props;
	const little = useMedia(SMALL);
	const tight = useMedia(TIGHT);
	// A finger is how it is pointed at: tiles of 44 points, with icons alone.
	const coarse = useMedia("(hover: none) and (pointer: coarse)");
	// Any screen that takes a finger, for Box: a laptop's, or an iPad with a trackpad attached.
	const finger =
		touchScreen() || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
	const { state, view, run, tile, chip, toolOut, picked, toolRow } = useViewTiles(props);
	const dock = useRef<HTMLDivElement>(null);
	const bar = useRef<HTMLDivElement>(null);
	// A small window, or one with little room between its panels: the rest is in More.
	const few = useBarRoom(dock, !coarse);
	const small = little || few;
	const keyboard = useKeyboardOver(dock);
	const [more, setMore] = useState<Corner | null>(null);
	const [capturing, setCapturing] = useState(false);
	const captureOffered = useCaptureOn();
	const mode = modeChrome(state, controller);
	const away = mode !== null;
	useLayoutEffect(() => {
		// A finger has no keys to be told of.
		controller.saysKeys(!coarse);
		// The row is as wide as a small window: the panels at the sides stop above it (shapes.css).
		document.documentElement.toggleAttribute("data-view-mode", away);
		return () => {
			document.documentElement.removeAttribute("data-view-mode");
		};
	}, [controller, away, coarse]);
	const size = useViewSize(controller, coarse);
	const phone = useMedia(PHONE);
	const form = useMemo(
		() => ({ finger: coarse, phone, rails: false, small, ...size }),
		[coarse, phone, small, size],
	);
	const tabs = modesSlot
		? createPortal(
				<ModeTabs
					form={phone ? "one" : little ? "short" : "full"}
					mode={modeOf(state)}
					waits={controller.hasShapes()}
					disabled={state.tiling !== null || state.profiling !== null}
					onMode={(mode) => void controller.goTo(mode)}
				/>,
				modesSlot,
			)
		: null;

	const pick = state.pick;
	const row = (
		<>
			{picked(coarse)}
			{toolOut && (small || tight ? <SnapChip state={state}>{toolRow}</SnapChip> : toolRow)}
			{!toolOut && pick && (
				<>
					{chip("duplicate")}
					{!small && chip("tile", true)}
					{chip("delete")}
				</>
			)}
			{!toolOut && !pick && small && chip("insert", true)}
			{state.tool === "select" && finger && chip("box", !small)}
		</>
	);
	const rowShown = pick !== null || toolOut || small || (state.tool === "select" && finger);

	// Tiling's numbers have the bar's place until it is made or cancelled.
	if (state.tiling)
		return (
			<>
				{tabs}
				<TileDock controller={controller} session={state.tiling} />
				<ViewChip
					controller={controller}
					speed={state.speed}
					render={state.render}
					finger={coarse}
				/>
			</>
		);

	return (
		<ModeFormOf.Provider value={form}>
			<AtHand />
			{tabs}
			{mode?.over}
			<Moves
				inside={bar}
				of=".vp-tile"
				when={`${modeOf(state)} ${toolOut}`}
				by={tileKnownAs}
				onOne
			/>
			<Moves inside={dock} of=".vp-bar, .vp-row > *" when={`${modeOf(state)} ${toolOut}`} />
			<div
				className={cx(
					"vp-dock vp-dock--next",
					coarse && "vp-dock--finger",
					toolOut && "vp-dock--tool",
				)}
				ref={dock}
				style={keyboard > 0 ? ({ "--vp-keyboard": `${keyboard}px` } as CSSProperties) : undefined}
			>
				<div className="vp-said">
					<AssetCard assets={state.assets} boxed={state.summary?.unionBoxes ?? 0} />
					{/* How it is drawn is in the View card; over the view, only what is not the picture itself. */}
					{(state.render.mode !== "lit" || state.render.freezeShadows) && (
						<RenderBadge render={state.render} />
					)}
					{state.handleNote && (
						<div className="vp-render-badge vp-handle-note" role="status">
							{state.handleNote}
						</div>
					)}
				</div>
				{mode?.told}
				{mode ? (
					<ModeRow session={mode.session}>{mode.row}</ModeRow>
				) : (
					rowShown && (
						<div className="vp-row" role="toolbar" aria-label="What is picked, and the tool">
							{row}
						</div>
					)
				)}
				<div
					ref={bar}
					className="side-strip tool-group vp-bar vp-bar--next"
					role="toolbar"
					aria-label="Tools"
				>
					{barGroups(small, tabs !== null).map((group, i) => (
						<span
							key={group[0]}
							className="vp-group"
							{...(group[0] === "select" ? { role: "radiogroup", "aria-label": "Tool" } : {})}
						>
							{mode?.groups[i] ?? group.map(tile)}
						</span>
					))}
					{/* With no tabs to go by, in the Legacy Layout: the other two modes. */}
					{mode && !tabs && (
						<span className="vp-group">
							{VIEW_MODES.filter(({ id }) => id !== modeOf(state)).map(
								({ id, icon, label, title }) => (
									<Tile
										key={id}
										icon={icon}
										label={label}
										title={title}
										onClick={() => void controller.goTo(id)}
									/>
								),
							)}
						</span>
					)}
					{small && (
						<span className="vp-group vp-more-group">
							<Tile
								icon="more"
								label="More"
								title="The tools with no room on the bar"
								on={more !== null}
								onClick={() => {
									const at = dock.current?.querySelector(".vp-bar .vp-more-group");
									setMore((was) => (was || !at ? null : over(at)));
								}}
							/>
						</span>
					)}
					<CaptureTile
						controller={controller}
						offered={captureOffered && !small}
						open={capturing}
						setOpen={setCapturing}
						slot={small ? null : captureSlot}
					/>
				</div>
			</div>
			{more && (
				<Menu
					at={more}
					label="More"
					className={cx(coarse && "vp-context-menu--touch")}
					onClose={() => setMore(null)}
					sections={[
						{
							entries: [
								...(mode?.more() ?? []),
								...moreActions(tabs !== null || mode !== null)
									.filter((id) => !mode || id !== "insert")
									.map((id) => {
										const { label, icon, title, on, disabled } = viewAction(id, view);
										return { label, icon, title, disabled, current: on, run: () => run(id) };
									}),
							],
						},
						{
							entries: [
								captureOffered &&
									state.capture === null && {
										label: "Capture…",
										icon: "vpCapture",
										title: "A screenshot or a video of the place",
										run: () => setCapturing(true),
									},
							],
						},
					]}
				/>
			)}
			<ViewChip
				controller={controller}
				speed={state.speed}
				render={state.render}
				finger={coarse}
				more={mode?.view}
			/>
		</ModeFormOf.Provider>
	);
}

/** What stays on screen while the View card is shut: each kept in this browser, off until asked for. */
const KEEP = {
	readout: "roswaal.view.readout",
	axes: "roswaal.view.axes",
	/** Up and Down along the camera's own up, and not the world's. */
	rise: "roswaal.view.rise",
} as const;

function useKept(which: keyof typeof KEEP): [boolean, (on: boolean) => void] {
	const [on, setOn] = useState(() => {
		try {
			return localStorage.getItem(KEEP[which]) === "on";
		} catch {
			return false;
		}
	});
	const keep = (next: boolean) => {
		setOn(next);
		try {
			localStorage.setItem(KEEP[which], next ? "on" : "off");
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
	};
	return [on, keep];
}

/**
 * Capture's tile, where Settings has it on and there is room; Stop or Cancel
 * while one is under way. A small screen opens it from More.
 */
export function CaptureTile({
	controller,
	offered,
	bare = false,
	open,
	setOpen,
	slot,
}: {
	controller: ViewportController;
	offered: boolean;
	/** What it opens and no button, for the rails: More opens it there, and the badge stops it. */
	bare?: boolean;
	open: boolean;
	setOpen: (open: boolean) => void;
	/** The top row's place for it, where the row has one. */
	slot?: HTMLElement | null;
}) {
	const state = useViewport(controller);
	const capture = useCapture(controller);
	const wrap = useRef<HTMLSpanElement>(null);
	useAway(open, wrap, () => setOpen(false));
	const recording = state.capture?.kind === "video";
	const counting = state.capture?.kind === "countdown";
	const host = recording || counting ? controller.captureHost() : null;
	if (!offered && !open && !recording && !counting) return null;
	/** One button, drawn as the row it is in draws them. */
	const button = (icon: IconName, label: string, title: string, on: boolean, run: () => void) =>
		slot ? (
			<button
				type="button"
				className={cx("tb icon-only", on && "on")}
				title={title}
				aria-label={label}
				onClick={run}
			>
				<Icon name={icon} size={16} />
			</button>
		) : (
			<Tile icon={icon} label={label} title={title} on={on} onClick={run} />
		);
	const shown = (
		<span className={cx("vp-capture", slot && "vp-capture--top")} ref={wrap}>
			{host &&
				createPortal(
					<>
						<RecordingBadge
							state={state.capture}
							said={capture.recordingAs}
							onStop={() => void capture.stop()}
						/>
						<CaptureCountdown at={counting ? capture.counting : null} onCancel={capture.cancel} />
					</>,
					host,
				)}
			{bare
				? null
				: counting
					? button(
							"close",
							"Cancel",
							"Cancel the countdown: nothing is recorded",
							true,
							capture.cancel,
						)
					: recording
						? button(
								"close",
								"Stop",
								"Stop recording, and save the video",
								true,
								() => void capture.stop(),
							)
						: button("vpCapture", "Capture", "A screenshot or a video of the place", open, () =>
								setOpen(!open),
							)}
			{open && !recording && !counting && (
				<CapturePop
					controller={controller}
					capture={capture}
					busy={state.capture !== null || state.profiling !== null}
					onClose={() => setOpen(false)}
				/>
			)}
		</span>
	);
	return slot ? createPortal(shown, slot) : shown;
}

/**
 * The camera's axes, readout and speed, at the view's top right and off the
 * touch sticks: one button that opens them all, with a mouse as for a finger.
 * The axes and the readout can each stay on screen while it is shut, with
 * nothing behind them.
 *
 * The readout stays mounted while it is shut: the controller writes to it.
 */
export function ViewChip({
	controller,
	speed,
	render,
	finger,
	more,
	onOpen,
}: {
	controller: ViewportController;
	speed: number;
	render: RenderSettings;
	finger: boolean;
	/** What the mode it is in has of the view. */
	more?: ReactNode;
	onOpen?: (open: boolean) => void;
}) {
	const [open, setOpen] = useState(false);
	const [readout, keepReadout] = useKept("readout");
	const [axes, keepAxes] = useKept("axes");
	const [byCamera, keepByCamera] = useKept("rise");
	useEffect(() => controller.setRiseBy(byCamera ? "camera" : "vertical"), [controller, byCamera]);
	// Its card is another size: what is about it is asked for its place again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: each of them is a card more or less.
	useLayoutEffect(roomChanged, [open, readout, axes]);
	const wrap = useRef<HTMLDivElement>(null);
	const gizmo = useRef<HTMLDivElement>(null);
	const rotation = useRef<HTMLSpanElement>(null);
	const position = useRef<HTMLSpanElement>(null);
	const rate = useRef<HTMLSpanElement>(null);
	useAway(open, wrap, () => setOpen(false));
	useTold(open, onOpen);
	useEffect(() => {
		if (!gizmo.current || !rotation.current || !rate.current) return;
		return controller.mountCorner({
			gizmo: gizmo.current,
			rotation: rotation.current,
			position: position.current ?? undefined,
			rate: rate.current,
		});
	}, [controller]);
	return (
		<div
			className={cx(
				"vp-view",
				finger && "vp-view--finger",
				open && "open",
				readout && "keep-readout",
				axes && "keep-axes",
			)}
			ref={wrap}
		>
			<button
				type="button"
				className={cx("vp-chip vp-view-button", open && "on")}
				title="View: axes, position and camera speed"
				aria-label="View"
				aria-expanded={open}
				onClick={() => setOpen((was) => !was)}
			>
				<Icon name="vpAxes" size={finger ? 24 : 20} />
			</button>
			<div className="vp-view-card">
				<div className="vp-gizmo" ref={gizmo}>
					<svg
						width={GIZMO}
						height={GIZMO}
						viewBox={`${-GIZMO / 2} ${-GIZMO / 2} ${GIZMO} ${GIZMO}`}
						aria-label="View axes: click an end to look along it, drag to orbit"
					/>
				</div>
				<span
					className="vp-view-rate"
					ref={rate}
					title="Frames a second while the view moves, and what draws it. Nothing is drawn while nothing changes."
				/>
				<div className="vp-view-more">
					<span ref={rotation} title="The camera's rotation, X, Y, Z, in degrees" />
					<span ref={position} title="Where the camera is, X, Y, Z, in studs" />
					{byCamera && <span>Up: Camera</span>}
					<RenderBadge render={render} />
				</div>
				<div className="vp-view-controls">
					<SpeedField speed={speed} controller={controller} />
					<div
						className="vp-view-set"
						role="group"
						aria-label="Up and Down"
						title="Straight up and down, or along the camera's own up"
					>
						<span>{finger ? "Up and Down" : "Up and Down (E, Q)"}</span>
						<div className="vp-two">
							{(
								[
									["Vertical", false],
									["Camera", true],
								] as const
							).map(([label, camera]) => (
								<button
									key={label}
									type="button"
									aria-pressed={byCamera === camera}
									onClick={() => keepByCamera(camera)}
								>
									{label}
								</button>
							))}
						</div>
					</div>
					{(
						[
							["Keep axes on screen", axes, keepAxes],
							["Keep readout on screen", readout, keepReadout],
						] as const
					).map(([label, on, keep]) => (
						<label key={label} className="vp-snap">
							<input type="checkbox" checked={on} onChange={(e) => keep(e.target.checked)} />
							<span>{label}</span>
						</label>
					))}
				</div>
				{more}
			</div>
		</div>
	);
}
