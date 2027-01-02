/**
 * The camera's own, at the view's top right: the ball, always in sight. A drag
 * on it turns the view, and a press on an end looks along it. Under it is what
 * else is done to a view all day, each a press or a drag; and behind the dots
 * the camera's speed, its readout and what the mode has of the view.
 *
 * A phone on its side has the same card behind a button of its rail.
 */

import {
	type CSSProperties,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { hint, keyFor } from "../../../app/actions/keys.js";
import { TURNS, VIEW } from "../../../app/actions/place.js";
import { cx } from "../../../app/cx.js";
import { heldZoom } from "../../../app/heldView.js";
import { Icon } from "../../../app/icons.jsx";
import { ifKeyed } from "../../../app/keyboardHere.js";
import { roomChanged } from "../../../app/room.js";
import { useBall } from "../axisBall.js";
import { useAway, useTold } from "./BarChips.jsx";
import { type Tool, ToolTile } from "./rooms/Tool.jsx";
import { CameraMark, useOtherTools } from "./second/otherTools.jsx";
import { sayAtHand } from "./shapes/AtHand.jsx";
import { GIZMO, RenderBadge, SpeedField, useViewport } from "./Viewport.jsx";
import type { ViewportController } from "./viewport/controller.js";
import type { RenderSettings } from "./viewport/view.js";

/** What stays on screen while the card is shut: each kept in this browser, off until asked for. */
const KEEP = {
	readout: "roswaal.view.readout",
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

interface CameraProps {
	controller: ViewportController;
	speed: number;
	render: RenderSettings;
	finger: boolean;
	/** What the mode it is in has of the view, seldom wanted. */
	card?: readonly Tool[];
	onOpen?: (open: boolean) => void;
}

/** The card's own, and the ball mounted to the controller, which draws it and writes the readout. */
function useCamera({ controller, onOpen }: Pick<CameraProps, "controller" | "onOpen">) {
	const [open, setOpen] = useState(false);
	const [readout, keepReadout] = useKept("readout");
	const [byCamera, keepByCamera] = useKept("rise");
	useEffect(() => controller.setRiseBy(byCamera ? "camera" : "vertical"), [controller, byCamera]);
	// Its card is another size: what is about it is asked for its place again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: each of them is a card more or less.
	useLayoutEffect(roomChanged, [open, readout]);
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
	return {
		...{ open, setOpen, readout, keepReadout, byCamera, keepByCamera },
		...{ wrap, gizmo, rotation, position, rate },
	};
}
type Camera = ReturnType<typeof useCamera>;

const Ball = ({ at, name }: { at: RefObject<HTMLDivElement | null>; name?: string }) => (
	<div className="vp-gizmo" ref={at} data-name={name}>
		<svg
			width={GIZMO}
			height={GIZMO}
			viewBox={`${-GIZMO / 2} ${-GIZMO / 2} ${GIZMO} ${GIZMO}`}
			aria-label="View axes: click an end to look along it, drag to orbit"
		/>
	</div>
);

/** Said for as long as the view has no perspective; a press gives it back. */
export function OrthoMark({ controller }: { controller: ViewportController }) {
	const { ortho } = useViewport(controller);
	if (!ortho) return null;
	return (
		<button
			type="button"
			className="vp-ortho"
			title={hint("Press for perspective", TURNS.ortho)}
			onClick={() => controller.setOrtho(false, true)}
		>
			Orthographic
		</button>
	);
}

/**
 * The readout, the speed and the rest. It stays mounted while it is shut: the
 * controller writes to it.
 */
function Card({
	of,
	children,
	...props
}: Omit<CameraProps, "onOpen"> & {
	of: Camera;
	children?: ReactNode;
}) {
	const { controller, speed, render, finger, card } = props;
	const { rotation, position, rate, byCamera, keepByCamera, readout, keepReadout } = of;
	const { ortho } = useViewport(controller);
	return (
		<div className="vp-view-card">
			{children}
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
				<label className="vp-snap" title="No perspective: near and far are one size">
					<input
						type="checkbox"
						checked={ortho}
						onChange={(e) => controller.setOrtho(e.target.checked)}
					/>
					<span>
						{ifKeyed(keyFor(TURNS.ortho) ?? "")
							? `Orthographic (${keyFor(TURNS.ortho)})`
							: "Orthographic"}
					</span>
				</label>
				<label className="vp-snap">
					<input
						type="checkbox"
						checked={readout}
						onChange={(e) => keepReadout(e.target.checked)}
					/>
					<span>Keep readout on screen</span>
				</label>
			</div>
			{card && (
				<div className="vp-view-mode" role="group" aria-label="In this mode">
					{card.map(({ id, icon, label, title, keys, on, run }) => (
						<button
							key={id}
							type="button"
							className={cx("menu-item", on && "on")}
							title={title}
							data-tool={id}
							aria-pressed={on}
							onClick={() => {
								run();
								// Under a finger it covers the scene: chosen from, it is done with.
								if (finger) of.setOpen(false);
							}}
						>
							{icon && <Icon name={icon} size={16} />}
							<span className="menu-text">{label}</span>
							<span className="menu-hint">{keys}</span>
						</button>
					))}
				</div>
			)}
		</div>
	);
}

/** A button of a rail that opens the ball and all that goes with it. */
export function ViewChip(props: CameraProps) {
	const { finger } = props;
	const of = useCamera(props);
	const { open, setOpen, readout, wrap } = of;
	const { ortho } = useViewport(props.controller);
	return (
		<div
			className={cx(
				"vp-view",
				finger && "vp-view--finger",
				open && "open",
				readout && "keep-readout",
			)}
			ref={wrap}
		>
			<button
				type="button"
				className={cx("vp-chip vp-view-button", (open || ortho) && "on")}
				title={`View: axes, position and camera speed${ortho ? ". Orthographic" : ""}`}
				aria-label="View"
				aria-expanded={open}
				onClick={() => setOpen((was) => !was)}
			>
				<Icon name="vpAxes" size={finger ? 24 : 20} />
			</button>
			<Card {...props} of={of}>
				<Ball at={of.gizmo} />
			</Card>
		</div>
	);
}

/** A button that is dragged: what it says is done to the view for as long as it goes on. */
function DragTile({
	controller,
	does,
	tool,
}: {
	controller: ViewportController;
	does: "move" | "zoom";
	tool: Omit<Tool, "run">;
}) {
	const drag = useRef<{ id: number; x: number; y: number; far: number; begins: boolean } | null>(
		null,
	);
	const end = (e: React.PointerEvent) => {
		if (drag.current?.id !== e.pointerId) return;
		const { far } = drag.current;
		drag.current = null;
		controller.steering(false);
		if (far < 4) sayAtHand({ words: `Drag it to ${does} the view`, ms: 1600 });
	};
	return (
		<ToolTile
			tool={{ ...tool, run: () => undefined }}
			className={`vp-side-drag vp-side-drag--${does}`}
			grip={{
				onPointerDown: (e) => {
					if (e.button !== 0 || drag.current) return;
					e.currentTarget.setPointerCapture(e.pointerId);
					drag.current = {
						...{ id: e.pointerId, x: e.clientX, y: e.clientY },
						...{ far: 0, begins: true },
					};
					controller.steering(true);
				},
				onPointerMove: (e) => {
					const { current: now } = drag;
					if (now?.id !== e.pointerId) return;
					const [dx, dy] = [e.clientX - now.x, e.clientY - now.y];
					if (dx === 0 && dy === 0) return;
					if (does === "move") controller.steerBy(dx, dy);
					else controller.steerNearer(heldZoom(dx, dy), now.begins);
					Object.assign(now, { x: e.clientX, y: e.clientY, begins: false });
					now.far += Math.hypot(dx, dy);
				},
				onPointerUp: end,
				onPointerCancel: end,
				onLostPointerCapture: end,
			}}
		/>
	);
}

/** The ball in sight, and what is under it. */
export function ViewBall({
	tools = [],
	bare = false,
	steers = true,
	side = "right",
	children,
	...props
}: CameraProps & {
	/** At which edge: with the drawing hand, whose side has nothing else that is needed while one draws. */
	side?: "left" | "right";
	/** The view is moved and zoomed by buttons too: not where a mouse has the whole view for that. */
	steers?: boolean;
	/** The mode's own, pressed all day. */
	tools?: readonly Tool[];
	/** What stands over the ball, in the same column. */
	children?: ReactNode;
	/** The ball and the dots alone: fingers move and zoom a view by themselves. */
	bare?: boolean;
}) {
	const { controller, finger } = props;
	const of = useCamera(props);
	const { open, setOpen, readout, wrap } = of;
	const all: Tool[] = [
		{
			id: "focus",
			icon: "locate",
			label: "Focus",
			title: hint(controller.focusSaid(), VIEW.focus),
			why: controller.focusOff(),
			run: () => controller.act("focus"),
		},
		{
			id: "fit",
			icon: "fit",
			label: "Fit All",
			title: hint("See all of the place", VIEW.fit),
			run: () => controller.act("fit"),
		},
		...tools,
	];
	const others = useOtherTools(controller);
	const { ortho } = useViewport(controller);
	const { size } = useBall();
	// Another button of the mode's is another height.
	// biome-ignore lint/correctness/useExhaustiveDependencies: it is asked for its place again.
	useLayoutEffect(roomChanged, [
		all.length,
		others.length,
		ortho,
		bare,
		steers,
		side,
		children,
		size,
	]);
	return (
		<div
			className={cx(
				"vp-view vp-view--ball",
				finger && "vp-view--finger",
				bare && "vp-view--bare",
				side === "left" && "vp-view--left",
				open && "open",
				readout && "keep-readout",
			)}
			style={{ "--ball-size": size } as CSSProperties}
			ref={wrap}
		>
			{children}
			<Ball at={of.gizmo} name="Drag to turn, press an end to look along it" />
			<OrthoMark controller={controller} />
			<div className="vp-view-box" role="toolbar" aria-label="The view" data-surface="0">
				{!bare && steers && (
					<>
						<DragTile
							controller={controller}
							does="move"
							tool={{
								id: "view.move",
								icon: "panToolAlt",
								label: "Move the View",
								short: "Move",
								title: `Drag this${ifKeyed(", or Shift and a drag in the view")}`,
							}}
						/>
						<DragTile
							controller={controller}
							does="zoom"
							tool={{
								id: "view.zoom",
								icon: "search",
								label: "Zoom",
								title: `Drag this${ifKeyed(", or Ctrl and a drag in the view")}`,
							}}
						/>
					</>
				)}
				{!bare && all.map((tool) => <ToolTile key={tool.id} tool={tool} />)}
				{others.map((tool) => (
					<ToolTile
						key={tool.id}
						tool={{
							...tool,
							...(tool.marks !== undefined && {
								face: (
									<>
										{tool.icon && <Icon name={tool.icon} size={22} />}
										<CameraMark number={tool.marks} />
									</>
								),
							}),
						}}
						className={cx("vp-side-other", tool.marks !== undefined && "vp-side-marked")}
					/>
				))}
				<button
					type="button"
					className={cx(
						"vp-side-tile vp-view-button",
						open && "on",
						(bare || (all.length + others.length) % 2 === 0) && "vp-view-button--wide",
					)}
					data-name="View"
					title="The camera's speed, where it is, and more"
					aria-label="View"
					aria-expanded={open}
					onClick={() => setOpen((was) => !was)}
				>
					<Icon name="more" size={18} />
				</button>
			</div>
			<Card {...props} of={of} />
		</div>
	);
}
