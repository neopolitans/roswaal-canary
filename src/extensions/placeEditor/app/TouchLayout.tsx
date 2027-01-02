/**
 * The touch controls where the user put them, and the arranging mode that
 * puts them there: opened by Settings › Controls › Mouse, Pen and Touch › Touch controls, over
 * the live view, in the New Layout. The sticks, and Up and Down as a pair,
 * are dragged, or picked and moved a step at a time by the arrows.
 *
 * Until one is saved this draws nothing and theme.css alone places them. A
 * saved one goes on the same elements (Viewport.tsx's), as left and top. On a
 * phone held sideways the sticks are where the thumbs land, and Up and Down
 * alone are arranged: `useRailRise`, for SideRails.tsx.
 */

import {
	type KeyboardEvent,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { cx } from "../../../app/cx.js";
import { Icon } from "../../../app/icons.jsx";
import { useNextLayout } from "../../../app/nextLayout.js";
import { useMedia } from "../../../app/Popout.jsx";
import { roomChanged } from "../../../app/room.js";
import {
	draftArrangement,
	onTouchLayout,
	saveArrangements,
	setArranging,
	setTouchOpen,
	touchLayout,
} from "../touchLayout.js";
import { ghostBoxes, TouchGhosts } from "./TouchGhosts.jsx";
import { useViewport } from "./Viewport.jsx";
import type { ViewportController } from "./viewport/controller.js";
import { railsKept, riseArea, riseBox } from "./viewport/sideways.js";
import {
	type Arrangements,
	anchorOf,
	anchorsOf,
	arranged,
	type Box,
	type Boxes,
	boxAt,
	nearestClear,
	nudged,
	type ScreenShape,
	TOUCH_CONTROLS,
	type TouchControl,
} from "./viewport/touchPlace.js";

const NAMES: Record<TouchControl, string> = {
	move: "Move stick",
	look: "Look stick",
	rise: "Up and Down",
};

/** The touch controls' own elements, as Viewport.tsx draws them. */
function elementsIn(touch: Element): Record<TouchControl, HTMLElement> | null {
	const [move, look] = touch.querySelectorAll<HTMLElement>(".vp-stick");
	const rise = touch.querySelector<HTMLElement>(".vp-rise");
	return move && look && rise ? { move, look, rise } : null;
}

function place(touch: HTMLElement, boxes: Boxes | null): void {
	touch.classList.toggle("vp-touch--placed", boxes !== null);
	const els = elementsIn(touch);
	if (!els) return;
	for (const id of TOUCH_CONTROLS) {
		els[id].style.left = boxes ? `${boxes[id].x}px` : "";
		els[id].style.top = boxes ? `${boxes[id].y}px` : "";
	}
}

/** The view as it is measured. */
interface Measured {
	shape: ScreenShape;
	/** Where a control may stand at all: clear of the edges, the notch, the top row and a card at the side. */
	area: Box;
	/** The bar, the row at its widest, and the View button. */
	kept: Box[];
	/** The controls where theme.css places them. */
	defaults: Boxes;
	/** And once placed: a window too narrow for the default's row squeezes the sticks in it. */
	sizes: Boxes;
}

function measure(touch: HTMLElement, area: Element, ghosts: Element): Measured | null {
	const view = touch.parentElement?.getBoundingClientRect();
	const els = elementsIn(touch);
	if (!view || !els || touch.getClientRects().length === 0) return null;
	const from = (el: Element): Box => {
		const box = el.getBoundingClientRect();
		return { x: box.left - view.left, y: box.top - view.top, w: box.width, h: box.height };
	};
	// Back at the default for as long as it takes to read both; nothing is painted between.
	const placed = touch.classList.contains("vp-touch--placed");
	const styles = TOUCH_CONTROLS.map((id) => els[id].style.cssText);
	place(touch, null);
	const all = () => ({ move: from(els.move), look: from(els.look), rise: from(els.rise) });
	const defaults = all();
	touch.classList.add("vp-touch--placed");
	const sizes = all();
	touch.classList.toggle("vp-touch--placed", placed);
	TOUCH_CONTROLS.forEach((id, i) => {
		els[id].style.cssText = styles[i];
	});
	return {
		shape: view.width > view.height ? "sideways" : "upright",
		area: from(area),
		kept: ghostBoxes(ghosts, view),
		defaults,
		sizes,
	};
}

export function TouchLayout({
	touch,
	controller,
}: {
	touch: RefObject<HTMLDivElement | null>;
	controller: ViewportController;
}) {
	const { saved, draft } = useSyncExternalStore(onTouchLayout, touchLayout);
	const shown = draft ?? saved;
	const next = useNextLayout();
	const finger = useMedia("(hover: none) and (pointer: coarse)");
	const offered = next && finger;
	const custom = shown.upright !== undefined || shown.sideways !== undefined;

	// What Settings asks: whether there are touch controls to arrange.
	useEffect(() => {
		if (!offered) return;
		setTouchOpen(true);
		return () => {
			setTouchOpen(false);
			setArranging(false);
		};
	}, [offered]);

	if (!offered || !(custom || draft)) return null;
	return <Placed touch={touch} controller={controller} shown={shown} arranging={draft !== null} />;
}

/** Places the controls, and measures what they have to keep clear of; the arranging mode over them. */
function Placed({
	touch,
	controller,
	shown,
	arranging,
}: {
	touch: RefObject<HTMLDivElement | null>;
	controller: ViewportController;
	shown: Arrangements;
	arranging: boolean;
}) {
	const area = useRef<HTMLDivElement>(null);
	const ghosts = useRef<HTMLDivElement>(null);
	const [now, setNow] = useState<Measured | null>(null);

	useLayoutEffect(() => {
		const [el, within, away] = [touch.current, area.current, ghosts.current];
		if (!el || !within || !away) return;
		const look = () => {
			const seen = measure(el, within, away);
			setNow((was) => (JSON.stringify(was) === JSON.stringify(seen) ? was : seen));
		};
		look();
		// The area's box goes with the window, the safe areas and a card at the
		// side; the ghosts' with the bar's tiles and the font.
		const watch = new ResizeObserver(look);
		watch.observe(within);
		for (const box of away.querySelectorAll(".vp-row, .vp-bar--next")) watch.observe(box);
		return () => watch.disconnect();
	}, [touch]);

	// Tiling's numbers and buttons take more room than the bar: a control moved
	// near it stands clear of them until they go.
	const tiling = useViewport(controller).tiling !== null && !arranging;
	const [dock, setDock] = useState<Box[]>([]);
	useLayoutEffect(() => {
		const view = touch.current?.parentElement;
		if (!tiling || !view) return;
		const parts = [...view.ownerDocument.querySelectorAll(".tiled > .vp-row, .tiled > .vp-bar")];
		const look = () => {
			const at = view.getBoundingClientRect();
			setDock(
				parts.map((part) => {
					const box = part.getBoundingClientRect();
					return { x: box.left - at.left, y: box.top - at.top, w: box.width, h: box.height };
				}),
			);
		};
		look();
		const watch = new ResizeObserver(look);
		for (const part of [view, ...parts]) watch.observe(part);
		return () => {
			watch.disconnect();
			setDock([]);
		};
	}, [touch, tiling]);

	const kept = now && shown[now.shape];
	const boxes = now && kept ? arranged(kept, now.sizes, now.area, [...now.kept, ...dock]) : null;
	const stands = useRef("");
	useLayoutEffect(() => {
		if (!touch.current) return;
		place(touch.current, boxes);
		// The tools of Shape and Sketch go round them: barRoom.ts.
		const now = JSON.stringify(boxes);
		if (now !== stands.current) roomChanged();
		stands.current = now;
	});
	useLayoutEffect(() => {
		const el = touch.current;
		return () => {
			if (el) place(el, null);
		};
	}, [touch]);

	return (
		<>
			<div className="vp-touch-area" ref={area} aria-hidden />
			<TouchGhosts controller={controller} box={ghosts} />
			{arranging && now && (
				<Arrange
					area={now.area}
					kept={now.kept}
					boxes={boxes ?? now.defaults}
					custom={kept !== undefined}
					onMove={(moved) => draftArrangement({ [now.shape]: anchorsOf(moved, now.area) })}
					onReset={() => draftArrangement({ [now.shape]: undefined })}
				/>
			)}
		</>
	);
}

/** Up and Down on a phone held sideways, in a view `width` by `height`: where they stand, and their arranging mode. */
export function useRailRise(width: number, height: number): { box: Box; mode: ReactNode } {
	const { saved, draft } = useSyncExternalStore(onTouchLayout, touchLayout);
	const anchor = (draft ?? saved).rails;
	const start = riseBox(width, height);
	const area = riseArea(width, height);
	const box = (anchor && nearestClear(boxAt(anchor, start, area), area, [])) || start;
	const mode = draft && width > 0 && (
		<Arrange
			area={area}
			kept={railsKept(width, height)}
			boxes={{ rise: box }}
			custom={anchor !== undefined}
			onMove={({ rise }) => rise && draftArrangement({ rails: anchorOf(rise, area) })}
			onReset={() => draftArrangement({ rails: undefined })}
		/>
	);
	return { box, mode };
}

/** The arrows: a chevron points down as it is drawn. */
const STEPS = [
	{ label: "Left", key: "ArrowLeft", dx: -1, dy: 0, turn: 90 },
	{ label: "Up", key: "ArrowUp", dx: 0, dy: -1, turn: 180 },
	{ label: "Down", key: "ArrowDown", dx: 0, dy: 1, turn: 0 },
	{ label: "Right", key: "ArrowRight", dx: 1, dy: 0, turn: 270 },
] as const;

/** An arrow held: the wait before it repeats, and between one step and the next. */
const REPEAT_AFTER = 350;
const REPEAT_EVERY = 50;

/**
 * The mode itself: an outline on each control to drag it by, what they keep
 * clear of shaded, and its own buttons where the bar and row are, the one
 * place no control can be put.
 */
function Arrange<B extends Partial<Boxes>>({
	area,
	kept,
	boxes,
	custom,
	onMove,
	onReset,
}: {
	area: Box;
	/** What no control goes on. */
	kept: Box[];
	/** Every control there is to arrange. */
	boxes: B;
	/** This way up is not the default's. */
	custom: boolean;
	onMove: (boxes: B) => void;
	onReset: () => void;
}) {
	const root = useRef<HTMLDivElement>(null);
	const [picked, setPicked] = useState<TouchControl | null>(null);
	const drags = useRef(new Map<number, { id: TouchControl; dx: number; dy: number }>());
	// What the last move came to, for a step or a second finger's before the next draw.
	const latest = useRef(boxes);
	latest.current = boxes;

	// The live bar and its menus out of the way, and the controls themselves
	// asleep: theme.css, by this mark on the workspace.
	useLayoutEffect(() => {
		const workspace = root.current?.closest<HTMLElement>(".workspace");
		workspace?.setAttribute("data-arranging", "");
		root.current?.focus({ preventScroll: true });
		return () => workspace?.removeAttribute("data-arranging");
	}, []);

	const move = (id: TouchControl, to: (box: Box, taken: Box[]) => Box | null) => {
		const from = latest.current[id];
		if (!from) return;
		const others = TOUCH_CONTROLS.flatMap((o) => (o !== id && latest.current[o]) || []);
		const box = to(from, [...kept, ...others]);
		if (!box) return;
		latest.current = { ...latest.current, [id]: box };
		onMove(latest.current);
	};
	const step = (dx: number, dy: number) => {
		if (picked) move(picked, (box, taken) => nudged(box, dx, dy, area, taken));
	};
	const steps = useRef(step);
	steps.current = step;

	const down = (id: TouchControl, e: ReactPointerEvent<HTMLButtonElement>) => {
		e.currentTarget.setPointerCapture(e.pointerId);
		e.currentTarget.focus({ preventScroll: true });
		setPicked(id);
		const box = latest.current[id];
		if (!box) return;
		drags.current.set(e.pointerId, { id, dx: box.x - e.clientX, dy: box.y - e.clientY });
	};
	const drag = (e: ReactPointerEvent) => {
		const held = drags.current.get(e.pointerId);
		if (!held) return;
		const at = { x: e.clientX + held.dx, y: e.clientY + held.dy };
		move(held.id, (box, taken) => nearestClear({ ...box, ...at }, area, taken));
	};
	const up = (e: ReactPointerEvent) => drags.current.delete(e.pointerId);

	const keys = (e: KeyboardEvent) => {
		// Not the view's: W and the arrows would fly it.
		e.stopPropagation();
		const arrow = STEPS.find((s) => s.key === e.key);
		if (e.key === "Escape") setArranging(false);
		else if (arrow && picked) step(arrow.dx, arrow.dy);
		else return;
		e.preventDefault();
	};

	const spot = picked && boxes[picked];
	const at = spot && anchorOf(spot, area);
	const ids = TOUCH_CONTROLS.filter((id) => boxes[id]);
	return (
		<div
			className="vp-arrange"
			ref={root}
			role="dialog"
			aria-label="Arrange the touch controls"
			tabIndex={-1}
			onKeyDown={keys}
		>
			<Quiet className="vp-arrange-back" />
			{kept.map((box) => (
				<span key={`${box.x} ${box.y}`} className="vp-arrange-kept" style={styleOf(box)} />
			))}
			{ids.map((id) => (
				<Quiet key={id} className="vp-arrange-spot" style={styleOf(boxes[id])}>
					<button
						type="button"
						className={cx("vp-arrange-control", id !== "rise" && "round", picked === id && "on")}
						aria-label={NAMES[id]}
						aria-pressed={picked === id}
						onFocus={() => setPicked(id)}
						onPointerDown={(e) => down(id, e)}
						onPointerMove={drag}
						onPointerUp={up}
						onPointerCancel={up}
					>
						{/* On the knobs, which are the same once the sticks have changed sides. */}
						{id !== "rise" && <span aria-hidden>{id === "move" ? "Move" : "Look"}</span>}
					</button>
				</Quiet>
			))}
			<div className="vp-dock vp-dock--next vp-dock--finger vp-arrange-dock">
				<div className="vp-row" role="toolbar" aria-label="Move by steps">
					<span className="vp-chip vp-arrange-said" role="status">
						{picked && at ? (
							<span className="vp-pick-said">
								<b>{NAMES[picked]}</b>
								<small>
									{at.x} {at.h}, {at.y} {at.v === "bottom" ? "up" : "down"}
								</small>
							</span>
						) : (
							"Drag a control"
						)}
					</span>
					<span className="tool-group vp-arrange-steps">
						{STEPS.map(({ label, dx, dy, turn }) => (
							<StepButton
								key={label}
								label={label}
								turn={turn}
								disabled={!picked}
								onStep={() => steps.current(dx, dy)}
							/>
						))}
					</span>
				</div>
				<div className="tool-group vp-arrange-bar">
					<button type="button" className="tb" onClick={() => setArranging(false)}>
						Cancel
					</button>
					<button type="button" className="tb" disabled={!custom} onClick={onReset}>
						Reset to default
					</button>
					<button type="button" className="tb primary" onClick={saveArrangements}>
						Save
					</button>
				</div>
			</div>
		</div>
	);
}

const styleOf = (box?: Box) => box && { left: box.x, top: box.y, width: box.w, height: box.h };

/**
 * A box the browser's own press is kept off: Safari's selection, its loupe, a
 * zoom, a callout. As the sticks do it (Viewport.tsx's useFade).
 */
function useQuiet<T extends HTMLElement>() {
	const box = useRef<T>(null);
	useEffect(() => {
		const el = box.current;
		if (!el) return;
		const hold = (e: Event) => e.preventDefault();
		el.addEventListener("touchstart", hold, { passive: false });
		el.addEventListener("touchmove", hold, { passive: false });
		el.addEventListener("contextmenu", hold);
		return () => {
			el.removeEventListener("touchstart", hold);
			el.removeEventListener("touchmove", hold);
			el.removeEventListener("contextmenu", hold);
		};
	}, []);
	return box;
}

function Quiet(props: Omit<React.ComponentProps<"div">, "ref">) {
	return <div {...props} ref={useQuiet<HTMLDivElement>()} />;
}

/** One arrow: a step at a press, and more while it is held. */
function StepButton({
	label,
	turn,
	disabled,
	onStep,
}: {
	label: string;
	turn: number;
	disabled: boolean;
	onStep: () => void;
}) {
	const button = useQuiet<HTMLButtonElement>();
	const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
	const stop = useCallback(() => clearTimeout(waits.current), []);
	useEffect(() => stop, [stop]);
	const hold = (after: number) => {
		onStep();
		waits.current = setTimeout(() => hold(REPEAT_EVERY), after);
	};
	return (
		<button
			ref={button}
			type="button"
			className="tb icon-only"
			aria-label={`Move ${label.toLowerCase()}`}
			title={label}
			disabled={disabled}
			onPointerDown={(e) => {
				e.currentTarget.setPointerCapture(e.pointerId);
				stop();
				hold(REPEAT_AFTER);
			}}
			onPointerUp={stop}
			onPointerCancel={stop}
			// A key or a screen reader, which presses with no pointer.
			onClick={(e) => {
				if (e.detail === 0) onStep();
			}}
		>
			<Icon name="chevron" size={18} rotate={turn} />
		</button>
	);
}
