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
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { PLACE_MORE } from "../../../app/actions/more.js";
import { offersOf } from "../../../app/actions/offers.js";
import { setTaker } from "../../../app/actions/takers.js";
import { useOffers } from "../../../app/actions/useOffers.js";
import { useCaptureOn } from "../../../app/captureOn.js";
import { cx } from "../../../app/cx.js";
import { useRoom } from "../../../app/drawRoom.js";
import { Icon, type IconName } from "../../../app/icons.jsx";
import { requestInsert } from "../../../app/insertObject.js";
import { Menu } from "../../../app/Menu.jsx";
import { MENU_TOUCH } from "../../../app/menuRow.js";
import { knownAs } from "../../../app/motion.js";
import { Moves, useComes } from "../../../app/motionHooks.jsx";
import { useMedia } from "../../../app/Popout.jsx";
import { requestTreeAction } from "../../../app/placeActions.js";
import { onPlaceSteps, stepHere, stepsHere } from "../../../app/placeHistory.js";
import { useRowScreen } from "../../../app/rowNow.js";
import { useWorkspaceControls } from "../../../app/Workspace.jsx";
import { touchScreen } from "../touch.js";
import { type Corner, over, SnapChip, useAway } from "./BarChips.jsx";
import { CaptureCountdown, CapturePop, RecordingBadge, useCapture } from "./CaptureMenu.jsx";
import { ModeTabs } from "./ModeTabs.jsx";
import { placeOffers } from "./placeOffers.js";
import { BuildRing } from "./rooms/BuildRing.jsx";
import { Dock } from "./rooms/Dock.jsx";
import { ModeRoom } from "./rooms/ModeRoom.jsx";
import { useNamesShown } from "./rooms/Tool.jsx";
import { WithMode } from "./rooms/WithMode.jsx";
import { AtHand } from "./shapes/AtHand.jsx";
import { PHONE } from "./shapes/alone.jsx";
import { ModeFormOf } from "./shapes/modeForm.js";
import { TileDock } from "./TileDock.jsx";
import { ViewBall } from "./ViewBall.jsx";
import { SnapFields, Tile, useViewport } from "./Viewport.jsx";
import type { ViewportController } from "./viewport/controller.js";
import type { RenderMode } from "./viewport/view.js";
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
	const [undoCount, redoCount] = useSyncExternalStore(onPlaceSteps, stepsHere).split("|");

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
				return stepHere(id);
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

/** A tile by its name alone, whatever key is written on it: Undo is the same one whatever is out. */
const tileKnownAs = (el: HTMLElement): string =>
	el.querySelector(".vp-tile-label")?.textContent ?? knownAs(el);

/**
 * All that stands round the view: in Build its bar at the foot and the ball,
 * and in Sculpt and Sketch the room they are drawn in.
 */
export function NextViewportBar({
	captureSlot,
	modesSlot,
	...props
}: ViewTilesProps & {
	/** Where Capture goes in the top row; without it, it is at the bar's end. */
	captureSlot?: HTMLElement | null;
	/** Where the modes' tabs go in the top row; without it, they are among the tools. */
	modesSlot?: HTMLElement | null;
}) {
	const { controller } = props;
	const little = useMedia(SMALL);
	// A finger is how it is pointed at: tiles of 44 points, with icons alone.
	const coarse = useMedia(MENU_TOUCH);
	const phone = useMedia(PHONE);
	const [room] = useRoom();
	const tiles = useViewTiles(props);
	const { state } = tiles;
	const [capturing, setCapturing] = useState(false);
	const captureOffered = useCaptureOn();
	// The menu at the hand has every way of seeing the place by its name.
	useEffect(
		() =>
			setTaker("shows", {
				now: () => controller.getState().render.mode,
				can: () => true,
				take: (mode) => {
					const { render } = controller.getState();
					controller.setRender({ ...render, mode: mode as RenderMode });
				},
			}),
		[controller],
	);
	useOffers(() =>
		captureOffered ? offersOf(PLACE_MORE, { capture: { run: () => setCapturing(true) } }) : {},
	);
	const now = modeOf(state);
	const away = now !== "build";
	useLayoutEffect(() => {
		// A finger has no keys to be told of.
		controller.saysKeys(!coarse);
		const { dataset } = document.documentElement;
		if (!away) return;
		dataset.viewMode = now;
		dataset.drawRoom = room;
		return () => {
			delete dataset.viewMode;
			delete dataset.drawRoom;
		};
	}, [controller, away, now, room, coarse]);
	useNamesShown();
	const form = useMemo(() => ({ finger: coarse, phone, rails: false }), [coarse, phone]);
	const tabs = modesSlot
		? createPortal(
				<ModeTabs
					form={phone ? "one" : little ? "short" : "full"}
					first={room === "desk"}
					mode={now}
					waits={controller.hasShapes()}
					disabled={state.tiling !== null || state.profiling !== null}
					onMode={(mode) => void controller.goTo(mode)}
				/>,
				modesSlot,
			)
		: null;
	const bare = coarse;
	// In Build a mouse moves and zooms the view by itself; a pen, which has no wheel, by the buttons.
	const { hand } = useRowScreen();
	const ball = (
		<ViewBall
			controller={controller}
			speed={state.speed}
			render={state.render}
			finger={coarse}
			bare={bare}
			steers={hand !== "mouse"}
		/>
	);

	// Tiling's numbers have the bar's place until it is made or cancelled.
	if (state.tiling)
		return (
			<>
				{tabs}
				<TileDock controller={controller} session={state.tiling} />
				{ball}
			</>
		);
	const capture = {
		id: "capture",
		icon: "vpCapture" as const,
		label: "Capture…",
		title: "A screenshot or a video of the place",
		run: () => setCapturing(true),
	};
	const hasSlot = captureSlot && !little;
	return (
		<ModeFormOf.Provider value={form}>
			<AtHand />
			{tabs}
			{away ? (
				<WithMode of={state} controller={controller}>
					{(mode) => (
						<ModeRoom
							controller={controller}
							state={state}
							room={room}
							{...mode}
							more={captureOffered && !hasSlot && state.capture === null ? [capture] : []}
							// With no tabs to go by, in the Legacy Layout.
							modes={
								tabs
									? undefined
									: VIEW_MODES.map(({ id, icon, label, title }) => ({
											...{ id: `mode.${id}`, icon, label, title, on: id === now },
											run: () => id !== now && void controller.goTo(id),
										}))
							}
						>
							{mode.over}
						</ModeRoom>
					)}
				</WithMode>
			) : (
				<>
					<BuildBar
						{...{ tiles, little, coarse, tabs: tabs !== null, framed: !bare }}
						onCapture={captureOffered && state.capture === null ? capture.run : undefined}
						end={(small) =>
							hasSlot || small ? null : (
								<CaptureTile
									controller={controller}
									offered={captureOffered}
									open={capturing}
									setOpen={setCapturing}
								/>
							)
						}
					/>
					{ball}
					<BuildRing controller={controller} />
				</>
			)}
			{(hasSlot || away || little) && (
				<CaptureTile
					controller={controller}
					offered={captureOffered && !!hasSlot}
					bare={!hasSlot}
					open={capturing}
					setOpen={setCapturing}
					slot={hasSlot ? captureSlot : null}
				/>
			)}
		</ModeFormOf.Provider>
	);
}

/** Build's bar along the foot, and the row over it for what is picked and the tool that is out. */
function BuildBar({
	tiles,
	little,
	coarse,
	tabs,
	framed,
	onCapture,
	end,
}: {
	tiles: ReturnType<typeof useViewTiles>;
	/** A small window: the bar is short, and More has the rest. */
	little: boolean;
	coarse: boolean;
	/** The modes are tabs in the top row. */
	tabs: boolean;
	/** Focus and Fit All are under the view's ball. */
	framed: boolean;
	/** Offers Capture in More, where the bar is short. */
	onCapture?: () => void;
	end: (small: boolean) => ReactNode;
}) {
	const { state, view, run, tile, chip, toolOut, picked, toolRow } = tiles;
	const tight = useMedia(TIGHT);
	// Any screen that takes a finger, for Box: a laptop's, or an iPad with a trackpad attached.
	const finger =
		touchScreen() || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
	const bar = useRef<HTMLDivElement>(null);
	const dock = useRef<HTMLDivElement>(null);
	// A small window, or one with little room between its panels: the rest is in More.
	const [few, setFew] = useState(false);
	const small = little || few;
	const [more, setMore] = useState<Corner | null>(null);
	useComes(bar, "bar", { from: "bottom" });
	const pick = state.pick;
	const rowShown = pick !== null || toolOut || small || (state.tool === "select" && finger);
	const row = rowShown && (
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
	return (
		<>
			<Moves inside={bar} of=".vp-tile" when={`${toolOut}`} by={tileKnownAs} onOne />
			<Moves inside={dock} of=".vp-bar, .vp-row > *" when={`${toolOut}`} />
			<Dock
				at={dock}
				state={state}
				tool={toolOut}
				fits={!coarse}
				onFew={setFew}
				moment={row}
				label="What is picked, and the tool"
			>
				<div
					ref={bar}
					className="side-strip tool-group vp-bar vp-bar--next"
					role="toolbar"
					aria-label="Tools"
				>
					{barGroups(small, tabs, framed).map((group) => (
						<span
							key={group[0]}
							className="vp-group"
							{...(group[0] === "select" ? { role: "radiogroup", "aria-label": "Tool" } : {})}
						>
							{group.map(tile)}
						</span>
					))}
					{small && (
						<span className="vp-group vp-more-group">
							<Tile
								icon="more"
								label="More"
								title="The tools with no room on the bar"
								on={more !== null}
								onClick={() => {
									const at = bar.current?.querySelector(".vp-more-group");
									setMore((was) => (was || !at ? null : over(at)));
								}}
							/>
						</span>
					)}
					{end(small)}
				</div>
			</Dock>
			{more && (
				<Menu
					at={more}
					label="More"
					className={cx(coarse && "vp-context-menu--touch")}
					onClose={() => setMore(null)}
					sections={[
						{
							entries: moreActions(tabs, framed).map((id) => {
								const { label, icon, title, on, disabled } = viewAction(id, view);
								return { label, icon, title, disabled, current: on, run: () => run(id) };
							}),
						},
						{
							entries: [
								onCapture && {
									label: "Capture…",
									icon: "vpCapture",
									title: "A screenshot or a video of the place",
									run: onCapture,
								},
							],
						},
					]}
				/>
			)}
		</>
	);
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
