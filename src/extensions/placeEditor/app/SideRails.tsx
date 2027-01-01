/**
 * The 3D view's tools on a phone held sideways, in the New Layout: two rails
 * down the sides, the most used at their feet under the thumbs, one row at the
 * foot between them, and touch sticks that appear where a thumb lands. The
 * app's top row is away meanwhile, and what it held is in More.
 *
 * The tiles and chips are the bar's (NextBar.tsx); what each rail holds, and
 * where a stick may start, is sideways.ts.
 */

import {
	type CSSProperties,
	Fragment,
	type MouseEvent,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useCaptureOn } from "../../../app/captureOn.js";
import { cx } from "../../../app/cx.js";
import { TabIcon, tabLabel } from "../../../app/GraphTabs.jsx";
import { Menu } from "../../../app/Menu.jsx";
import type { PanelId } from "../../../app/panels.js";
import type { FunctionTabs } from "../../../app/preferences.js";
import type { OpenDocument } from "../../../app/store.js";
import { type OpenPanels, panelMenuEntries } from "../../../app/Toolbar.jsx";
import { SnapChip } from "./BarChips.jsx";
import { modeSection } from "./ModeTabs.jsx";
import { CaptureTile, useViewTiles, type ViewTilesProps } from "./NextBar.jsx";
import { Shelf } from "./rooms/Blocks.jsx";
import { goFrom } from "./rooms/handMenu.js";
import { arrangeRails } from "./rooms/parts.js";
import { RING, sketchedTools } from "./rooms/shared.js";
import { ToolTile } from "./rooms/Tool.jsx";
import { WithMode } from "./rooms/WithMode.jsx";
import { AtHand } from "./shapes/AtHand.jsx";
import { HandTools } from "./shapes/HandTools.jsx";
import { ModeFormOf } from "./shapes/modeForm.js";
import { TileRails } from "./TileDock.jsx";
import { useRailRise } from "./TouchLayout.jsx";
import { ViewChip } from "./ViewBall.jsx";
import {
	AssetCard,
	RenderBadge,
	RiseButton,
	ShaderCard,
	Tile,
	useFade,
	useKeyboardOver,
	useViewport,
} from "./Viewport.jsx";
import type { Stick, ViewportController } from "./viewport/controller.js";
import {
	RAIL_WAKES,
	type RailItem,
	type RailOwn,
	railMore,
	rails,
	stickAt,
	stickZones,
} from "./viewport/sideways.js";
import { type ViewActionId, viewAction } from "./viewport/viewActions.js";
import { modeOf, VIEW_MODES, type ViewMode } from "./viewport/viewModes.js";

/** What the app's top row held, for the rails and More. */
export interface RailApp {
	/** The mark, with its menu. */
	mark: ReactNode;
	documents: OpenDocument[];
	functionTabs: FunctionTabs;
	onActivate: (key: string) => void;
	onClose: (key: string) => void;
	/** The place has changes to save, and is not saving them now. */
	canSave: boolean;
	onSave: () => void;
	panels: PanelId[];
	onOpenPanel?: OpenPanels;
	onExport: () => void;
	onRefresh: () => void;
	onSettings: () => void;
}

const RAILS = { finger: true, phone: false, rails: true };

const NONE_HELD: Record<Stick, boolean> = { move: false, look: false };

export function SideRails({ app, ...props }: ViewTilesProps & { app: RailApp }) {
	const { controller } = props;
	const { state, view, cards, run, tile, chip, toolOut, picked, toolRow } = useViewTiles(props);
	const captureOffered = useCaptureOn();
	const [hidden, setHidden] = useState(false);
	const [open, setOpen] = useState<"more" | "modes" | null>(null);
	const [capturing, setCapturing] = useState(false);
	const [held, setHeld] = useState(NONE_HELD);
	const [card, setCard] = useState<"snap" | "view" | null>(null);
	const cardIs = (which: "snap" | "view") => (open: boolean) =>
		setCard((was) => (open ? which : was === which ? null : was));
	const asleep = { left: useAsleep(held.move), right: useAsleep(held.look) };
	const second = useSecondFinger(held.move || held.look);
	const root = useRef<HTMLDivElement>(null);
	const keyboard = useKeyboardOver(root);
	// A field low in the tool's options, brought over the keyboard with the rest.
	useEffect(() => {
		const field = document.activeElement;
		if (keyboard > 0 && root.current?.contains(field)) field?.scrollIntoView({ block: "nearest" });
	}, [keyboard]);
	const shut = () => setOpen(null);

	const mode = modeOf(state) !== "build";
	const own: Record<RailOwn, () => ReactNode> = {
		mark: () => app.mark,
		more: () => (
			<Tile
				icon="more"
				label="More"
				title="Panels, Capture, Export and Settings"
				on={open === "more"}
				onClick={() => setOpen("more")}
				aria-haspopup="menu"
				aria-expanded={open === "more"}
			/>
		),
		hide: () => (
			<Tile
				icon="expandContent"
				label="Hide"
				title="Hide the tools but Move, Rotate, Scale and Undo"
				onClick={() => {
					const session = state.shaping ?? state.sketching;
					if (session) return session.setBare(true);
					// Its chip goes too, and with it the way to turn it off.
					if (state.boxSelect) run("box");
					setHidden(true);
				}}
			/>
		),
		show: () => (
			<Tile
				icon="collapseContent"
				label="Show"
				title="Show the tools"
				onClick={() => setHidden(false)}
			/>
		),
		modes: () => {
			const now = VIEW_MODES.find(({ id }) => id === modeOf(state)) ?? VIEW_MODES[0];
			return (
				<Tile
					icon={now.icon}
					label={`Mode: ${now.label}`}
					title="The mode, and the open tabs"
					className={cx(!state.shaping && controller.hasShapes() && "shapes-kept")}
					on={open === "modes" || mode}
					onClick={() => setOpen("modes")}
					aria-haspopup="menu"
					aria-expanded={open === "modes"}
				/>
			);
		},
		save: () => (
			<Tile
				icon="save"
				label="Save"
				className={cx(app.canSave && "vp-tile--save")}
				title={app.canSave ? "Save your changes into the file" : "No changes to save"}
				disabled={!app.canSave}
				onClick={app.onSave}
			/>
		),
		view: () => {
			const chip = (tools?: ReturnType<typeof arrangeRails>["card"]) => (
				<ViewChip
					controller={controller}
					speed={state.speed}
					render={state.render}
					finger
					card={tools}
					onOpen={cardIs("view")}
				/>
			);
			return mode ? (
				<WithMode of={state} controller={controller}>
					{({ parts }) => chip(arrangeRails(parts, RING).card)}
				</WithMode>
			) : (
				chip()
			);
		},
	};
	const item = (id: RailItem) => (
		<Fragment key={id}>{id in own ? own[id as RailOwn]() : tile(id as ViewActionId)}</Fragment>
	);
	const rail = (side: "left" | "right", label: string) => {
		const { head, foot } = rails(hidden && !mode)[side];
		return (
			<div
				className={cx(
					"vp-bar vp-rail",
					`vp-rail--${side}`,
					head.length === 0 && "vp-rail--foot",
					foot.length === 0 && "vp-rail--head",
					asleep[side] && "vp-rail--asleep",
				)}
				role="toolbar"
				aria-label={label}
				aria-orientation="vertical"
			>
				{head.map(item)}
				{head.length > 0 && foot.length > 0 && <span className="spacer" />}
				{mode ? (
					<WithMode of={state} controller={controller}>
						{({ parts }) =>
							(side === "left" ? parts.tools : parts.steps).map((tool) => (
								<ToolTile key={tool.id} tool={tool} />
							))
						}
					</WithMode>
				) : (
					foot.map(item)
				)}
			</div>
		);
	};

	const pick = state.pick;
	const row = (
		<>
			{picked(true)}
			{!hidden && toolOut && (
				<SnapChip state={state} onOpen={cardIs("snap")}>
					{toolRow}
				</SnapChip>
			)}
			{!hidden && !toolOut && pick && (
				<>
					{chip("duplicate")}
					{chip("delete")}
				</>
			)}
			{!hidden && !toolOut && !pick && chip("insert", true)}
			{/* With nothing picked, only to turn it off. */}
			{!hidden && state.tool === "select" && (pick || state.boxSelect) && chip("box", true)}
		</>
	);

	return (
		<ModeFormOf.Provider value={RAILS}>
			<div
				className={cx("vp-sideways", hidden && !mode && "vp-sideways--hidden")}
				ref={root}
				style={keyboard > 0 ? ({ "--vp-keyboard": `${keyboard}px` } as CSSProperties) : undefined}
				{...second}
			>
				<FloatingStickPad
					root={root}
					controller={controller}
					held={held}
					onHeld={setHeld}
					covered={card !== null}
				/>
				<AtHand />
				{!state.tiling && rail("left", "Tools")}
				{!state.tiling && rail("right", "The place, and its history")}
				<div className="vp-said">
					<ShaderCard shaders={state.shaders} />
					<AssetCard assets={state.assets} boxed={state.summary?.unionBoxes ?? 0} />
					{(state.render.mode !== "lit" || state.render.freezeShadows) && (
						<RenderBadge render={state.render} />
					)}
					{state.handleNote && (
						<div className="vp-render-badge vp-handle-note" role="status">
							{state.handleNote}
						</div>
					)}
				</div>
				{state.tiling ? (
					<TileRails controller={controller} session={state.tiling} asleep={asleep} />
				) : (
					<div className="vp-dock vp-dock--next vp-dock--finger">
						{mode ? (
							<WithMode of={state} controller={controller}>
								{({ parts, moment, menus, over, bare }) => {
									const { ring, shelf } = arrangeRails(parts, RING);
									return (
										<>
											{createPortal(over, root.current ?? document.body)}
											{!bare && (
												<>
													<div className="vp-row">{moment}</div>
													<Shelf blocks={shelf} finger />
													<HandTools
														mode={parts.mode}
														given={parts.ring}
														rings={ring}
														go={goFrom(controller)}
														needed
														sizes={parts.sizes}
														there={sketchedTools(controller)}
													/>
													{menus}
												</>
											)}
										</>
									);
								}}
							</WithMode>
						) : (
							<div className="vp-row" role="toolbar" aria-label="What is picked, and the tool">
								{row}
							</div>
						)}
					</div>
				)}
				<CaptureTile
					controller={controller}
					offered={false}
					bare
					open={capturing}
					setOpen={setCapturing}
				/>
				{open === "more" && (
					<Menu
						at={{ x: 0, y: 0 }}
						sheet="side"
						label="More"
						className="vp-context-menu--touch"
						onClose={shut}
						sections={[
							{
								entries: [
									...railMore()
										.filter((id) => !mode || id !== "insert")
										.map((id) => {
											const { label, icon, title, on, disabled } = viewAction(id, view);
											return { label, icon, title, disabled, current: on, run: () => run(id) };
										}),
								],
							},
							{ label: "Panels", entries: panelMenuEntries(app.panels, app.onOpenPanel, cards) },
							{
								entries: [
									captureOffered &&
										state.capture === null && {
											label: "Capture…",
											icon: "vpCapture",
											title: "A screenshot or a video of the place",
											run: () => setCapturing(true),
										},
									{ label: "Export…", icon: "export", run: app.onExport },
									{ label: "Refresh", icon: "refresh", run: app.onRefresh },
									{ label: "Settings", icon: "settings", run: app.onSettings },
								],
							},
						]}
					/>
				)}
				{open === "modes" && (
					<ModesSheet
						app={app}
						mode={modeOf(state)}
						onMode={(to) => void controller.goTo(to)}
						onClose={shut}
					/>
				)}
			</div>
		</ModeFormOf.Provider>
	);
}

/** The modes and the open tabs, from the side their chip is on, and closing the tab in front. */
function ModesSheet({
	app,
	mode,
	onMode,
	onClose,
}: {
	app: RailApp;
	mode: ViewMode;
	onMode: (mode: ViewMode) => void;
	onClose: () => void;
}) {
	const front = app.documents.find((doc) => doc.active);
	return (
		<Menu
			at={{ x: 0, y: 0 }}
			sheet="end"
			label="Mode and tabs"
			className="vp-context-menu--touch"
			onClose={onClose}
			sections={[
				modeSection(mode, onMode),
				{
					label: "Open tabs",
					entries: app.documents.map((doc) => ({
						key: doc.key,
						label: tabLabel(doc, app.functionTabs),
						glyph: <TabIcon doc={doc} size={15} />,
						title: doc.path,
						current: doc.active,
						hint: doc.dirty ? <span className="menu-dot" aria-label="Not saved" /> : undefined,
						run: () => app.onActivate(doc.key),
					})),
				},
				{
					entries: [
						front && {
							key: "close",
							label: `Close ${tabLabel(front, app.functionTabs)}`,
							icon: "close",
							run: () => app.onClose(front.key),
						},
					],
				},
			]}
		/>
	);
}

/** Whether a stick's rail takes no touches: while it is held, and a moment after, so a thumb lifting off it presses nothing. */
function useAsleep(held: boolean): boolean {
	const [asleep, setAsleep] = useState(false);
	useEffect(() => {
		if (held) {
			setAsleep(true);
			return undefined;
		}
		const wake = setTimeout(() => setAsleep(false), RAIL_WAKES);
		return () => clearTimeout(wake);
	}, [held]);
	return held || asleep;
}

/**
 * A button pressed by one finger while another holds a stick. Safari sends a
 * click for one finger alone, so the button is clicked here as the finger
 * lifts, on the button it came down on; a browser that sends its own as well
 * has that one dropped.
 */
function useSecondFinger(stickHeld: boolean) {
	const down = useRef(new Map<number, HTMLButtonElement>());
	const clicked = useRef<{ button: HTMLButtonElement; until: number } | null>(null);
	const buttonAt = (target: EventTarget | null) =>
		(target as Element | null)?.closest?.<HTMLButtonElement>("button") ?? null;
	return {
		onPointerDownCapture: (e: ReactPointerEvent) => {
			const button = buttonAt(e.target);
			// Up and Down are held rather than clicked.
			if (stickHeld && e.pointerType === "touch" && button && !button.matches(".vp-rise-button"))
				down.current.set(e.pointerId, button);
		},
		onPointerUpCapture: (e: ReactPointerEvent) => {
			const button = down.current.get(e.pointerId);
			down.current.delete(e.pointerId);
			if (!button || buttonAt(document.elementFromPoint(e.clientX, e.clientY)) !== button) return;
			clicked.current = { button, until: performance.now() + 500 };
			button.click();
		},
		onPointerCancelCapture: (e: ReactPointerEvent) => {
			down.current.delete(e.pointerId);
		},
		onClickCapture: (e: MouseEvent) => {
			const last = clicked.current;
			if (!e.isTrusted || !last || last.button !== buttonAt(e.target)) return;
			clicked.current = null;
			if (performance.now() > last.until) return;
			e.preventDefault();
			e.stopPropagation();
		},
	};
}

/**
 * The floating sticks: tells the controller where a touch may start one, draws
 * each where its thumb landed, and hints at the zones while neither is held.
 * Up and Down stand beside the look stick's zone, dimmed as they are on a
 * tablet while they are left alone, and not while a stick is held.
 */
function FloatingStickPad({
	root,
	controller,
	held,
	onHeld,
	covered,
}: {
	root: React.RefObject<HTMLDivElement | null>;
	controller: ViewportController;
	held: Record<Stick, boolean>;
	onHeld: (change: (was: Record<Stick, boolean>) => Record<Stick, boolean>) => void;
	/** A card is open over where Up and Down stand. */
	covered: boolean;
}) {
	const { boxSelect, tool } = useViewport(controller);
	const boxes = boxSelect && tool === "select";
	const [size, setSize] = useState({ width: 0, height: 0 });
	const rings = {
		move: useRef<HTMLSpanElement>(null),
		look: useRef<HTMLSpanElement>(null),
	};
	const ringsNow = useRef(rings);
	// After the root's ref, which is its parent's to set.
	useEffect(() => {
		const el = root.current;
		if (!el) return;
		const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
		measure();
		const watch = new ResizeObserver(measure);
		watch.observe(el);
		return () => watch.disconnect();
	}, [root]);
	useEffect(
		() =>
			controller.floatSticks({
				at: (x, y) => {
					const box = root.current?.getBoundingClientRect();
					return box ? stickAt(x - box.left, y - box.top, box.width, box.height) : null;
				},
				show: (stick, thumb) => {
					onHeld((was) =>
						was[stick] === (thumb !== null) ? was : { ...was, [stick]: !was[stick] },
					);
					const ring = ringsNow.current[stick].current;
					const box = root.current?.getBoundingClientRect();
					if (!ring || !box) return;
					ring.classList.toggle("held", thumb !== null);
					if (!thumb) return;
					ring.style.left = `${thumb.x - box.left}px`;
					ring.style.top = `${thumb.y - box.top}px`;
					const knob = ring.firstElementChild as HTMLElement;
					knob.style.transform = `translate(${thumb.dx}px, ${thumb.dy}px)`;
				},
			}),
		[controller, root, onHeld],
	);

	const zones = stickZones(size.width, size.height);
	const { box, mode } = useRailRise(size.width, size.height);
	const rise = useFade<HTMLSpanElement>();
	return (
		<>
			{(["move", "look"] as const).map((stick) => {
				const z = zones[stick];
				return (
					<Fragment key={stick}>
						{/* Box draws from anywhere, so there is no stick to hint at. */}
						<span
							className={cx("vp-zone", (held.move || held.look || boxes) && "away")}
							style={{
								left: z.left,
								top: z.top,
								width: z.right - z.left,
								height: Math.max(0, z.bottom - z.top),
							}}
							aria-hidden
						/>
						<span className="vp-stick vp-stick--floating" ref={rings[stick]} aria-hidden>
							<span className="vp-stick-knob" />
						</span>
					</Fragment>
				);
			})}
			<span
				className="vp-rise vp-rise--beside"
				ref={rise}
				style={{ left: box.x, top: box.y }}
				hidden={covered}
				// Not a class: useFade writes those on the element itself.
				data-awake={held.move || held.look || undefined}
			>
				<RiseButton rise={1} label="Up" controller={controller} />
				<RiseButton rise={-1} label="Down" controller={controller} />
			</span>
			{mode}
		</>
	);
}
