/**
 * The tools that come to the hand: a ring of eight round it, and a size that
 * follows it without a slider. Nobody who draws has to go to the bars for them.
 *
 * The ring opens at the pointer with its key, or over the brush held down. A
 * hand that goes on towards a part and lets go has picked it, before it is
 * even read; one that lets go where it was may look, and press.
 */

import {
	type CSSProperties,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { asks } from "../../../../app/actions/keys.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import { SCULPT, SKETCH } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { kept } from "../../../../app/drawRoom.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { LAYER } from "../../../../app/layers.js";
import { bloom, type Flower, leaving, wilt } from "../../../../app/motion.js";
import { type Readout, SliderReadout } from "../../../../app/SliderField.jsx";
import { fineWords } from "../../../../app/scrub.js";
import { useHandMenu } from "../rooms/handMenu.js";
import type { RowMode } from "../rooms/menuRows.js";
import { placed, type RingMode, useOwnRing, useToolRing } from "../rooms/ownRing.js";
import { inRings } from "../rooms/parts.js";
import type { Tool } from "../rooms/Tool.jsx";
import { ArrangeRing } from "./ArrangeRing.jsx";
import { sayAtHand } from "./AtHand.jsx";
import { ringIsHere } from "./arrangeAsk.js";
import { HandMenu, menuGoesOn } from "./HandMenu.jsx";
import { type HandAsk, handAt, handWas, onHandAsk } from "./handAsks.js";
import { useHandKey } from "./handKey.js";
import {
	FLICK,
	MIDDLE,
	partPath,
	partTowards,
	type RingSize,
	ringAt,
	ringSize,
	wayTo,
} from "./ringPlace.js";
import { type SizeOf, sizeSaid } from "./SizeNumber.jsx";
import { middleBeside, sizeRound } from "./sizeRound.js";

/** A hand that is gone from nearer to the window's edge than this went over it, in pixels. */
const EDGE = 12;

/** A part of the ring. `opens`: another ring, in the same place. */
interface RingPart {
	icon: IconName;
	/** What it is set to, in the place of its glyph. */
	face?: ReactNode;
	label: string;
	on?: boolean;
	/** A press does nothing just now. */
	off?: boolean;
	run: () => void;
}
interface At {
	x: number;
	y: number;
}

const RING_KEYS = [SCULPT.ring, SKETCH.ring, PLACE_MORE.ring];

/** Whether a tap in the ring's middle, beside its button, puts it away: some rest the pen there (May, 30 Dec 2026). */
export const useRingMiddle = kept<"on" | "off">(
	"roswaal.hand.ringMiddle",
	["on", "off"],
	() => "on",
);

/** Where the number stands as a size follows the hand. */
export const useSizeShown = kept<"hand" | "middle" | "hidden">(
	"roswaal.hand.sizeShown",
	["hand", "middle", "hidden"],
	() => "hand",
);

type Rings = readonly (readonly Tool[])[];

/** `rings`: each opens from the last part of the one before it. `sizes`: what its two keys change, the width first. */
export function HandTools({
	mode,
	given,
	go,
	rings: said,
	every,
	needed = false,
	there,
	sizes,
}: {
	mode: RingMode;
	/** The first ring as it comes, by the ids of its tools. */
	given: readonly string[];
	/** Goes to another way of working, for the menu. */
	go: (mode: RowMode) => void;
	/** As a function, asked for each time it opens. */
	rings: Rings | (() => Rings);
	/** All that can be put in the ring, where that is more than is in the rings. */
	every?: () => readonly Tool[];
	/** Tools here are in the ring alone: it opens though it is turned off. */
	needed?: boolean;
	/** What can be done with what is at a place of the page: first behind More. */
	there?: (x: number, y: number) => readonly Tool[];
	sizes: readonly SizeOf[];
}) {
	const [open, setOpen] = useState<(HandAsk & { nth?: number }) | null>(null);
	// This way of working was chosen in the menu, which goes on where it was.
	// biome-ignore lint/correctness/useExhaustiveDependencies: Sculpt becomes Sketch in the same place.
	useEffect(() => {
		const at = menuGoesOn(mode === "graph" || mode === "map" ? "script" : mode);
		if (at) setOpen({ what: "menu", at });
	}, [mode]);
	const [arranging, setArranging] = useState(false);
	const goes = useRef(go);
	goes.current = go;
	useEffect(
		() =>
			ringIsHere({
				mode,
				go: (to) => goes.current(to),
				arrange: () => setArranging(true),
			}),
		[mode],
	);
	const own = useOwnRing(mode);
	const [ringOn] = useToolRing();
	const [menuOn] = useHandMenu();
	const opens = useRef(true);
	opens.current = needed || ringOn === "on";
	useHandKey(menuOn === "on");
	useEffect(() => {
		handWas({ x: innerWidth / 2, y: innerHeight / 2 });
		const moved = (e: PointerEvent) => handWas({ x: e.clientX, y: e.clientY });
		const how = { capture: true, passive: true } as const;
		addEventListener("pointermove", moved, how);
		addEventListener("pointerdown", moved, how);
		// Gone from the page, it is nowhere: what a key opens then is in the middle, and not at the edge it left by.
		const left = (e: MouseEvent) => {
			if (e.relatedTarget) return;
			const { clientX: x, clientY: y } = e;
			const pen = (e as PointerEvent).pointerType !== "mouse";
			// A pen that is lifted leaves too, and is still where it was.
			if (pen && x > EDGE && y > EDGE && x < innerWidth - EDGE && y < innerHeight - EDGE) return;
			handWas({ x: innerWidth / 2, y: innerHeight / 2 });
		};
		addEventListener("pointerout", left, how);
		// Its own key again puts it away.
		const unhear = onHandAsk((ask) => {
			if (ask.what !== "ring" || opens.current)
				setOpen((was) => (was?.what === ask.what ? null : ask));
		});
		return () => {
			removeEventListener("pointermove", moved, how);
			removeEventListener("pointerdown", moved, how);
			removeEventListener("pointerout", left, how);
			unhear();
		};
	}, []);
	if (!open && !arranging) return null;
	/** The first ring as somebody has it, all the rest, and all there is to choose from. */
	const now = () => {
		const [is = [], ...others] = typeof said === "function" ? said() : said;
		const all = [...is, ...others.flat()];
		const choice = every?.() ?? all;
		const first = placed(choice, given, own);
		return { first, choice, rest: all.filter(({ id }) => !first.some((one) => one.id === id)) };
	};
	if (!open) {
		const { first, choice } = now();
		return (
			<ArrangeRing {...{ mode, first, given }} all={choice} onClose={() => setArranging(false)} />
		);
	}
	const close = () => setOpen(null);
	if (open.what === "menu")
		return <HandMenu go={go} from={open.at ?? handAt()} keyed={open.keyed} onClose={close} />;
	if (open.what === "ring") {
		const { nth = 0, held } = open;
		const from = open.at ?? held ?? handAt();
		const { first, rest } = now();
		const arrange: Tool = {
			id: "arrange",
			icon: "settings",
			label: "Arrange the Ring",
			short: "Arrange",
			title: "Choose what is at each place",
			run: () => setArranging(true),
		};
		const all = [first, ...inRings([...(there?.(from.x, from.y) ?? []), ...rest, arrange])];
		const parts: RingPart[] = (all[nth] ?? []).map((tool) => ({
			icon: tool.icon ?? "more",
			face: tool.tells ? tool.face : undefined,
			label: tool.short ?? tool.label,
			on: tool.on,
			off: tool.disabled || !!tool.why,
			run: () => {
				if (tool.why) sayAtHand({ words: tool.why, ms: 1800 });
				else if (!tool.disabled) tool.run();
			},
		}));
		if ((all[nth + 1]?.length ?? 0) > 0)
			parts.push({
				icon: "more",
				label: "More",
				run: () => setOpen({ what: "ring", nth: nth + 1, at: from }),
			});
		return (
			<ToolRing
				key={nth}
				parts={parts}
				held={held}
				from={from}
				onClose={close}
				onMoved={(at) => setOpen((was) => was && { ...was, at })}
				onBack={nth > 0 ? () => setOpen({ what: "ring", nth: nth - 1, at: from }) : undefined}
			/>
		);
	}
	const size = sizes[open.what === "size" ? 0 : 1];
	return size && size.value !== null && !size.disabled ? (
		<SizeByHand key={open.what} size={size} from={handAt()} onClose={close} />
	) : null;
}

function ToolRing({
	parts,
	held,
	from,
	onClose,
	onMoved,
	onBack,
}: {
	parts: readonly RingPart[];
	held?: { id: number };
	from: At;
	onClose: () => void;
	/** Taken by its grip: where its middle is now. */
	onMoved: (at: At) => void;
	/** To the ring it was opened from, by its More. */
	onBack?: () => void;
}) {
	const [middleOn] = useRingMiddle();
	const [start] = useState(from);
	/** Where its grip has taken it. */
	const [gone, setGone] = useState<At | null>(null);
	const stands = useRef(from);
	const gripped = useRef(false);
	const ring = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState<RingSize | null>(null);
	const sized = useRef<RingSize | null>(null);
	sized.current = size;
	const near = useRef(from === handAt() || !!held);
	const [way, setWay] = useState(-1);
	const latest = useRef({ parts, way, onClose });
	latest.current = { parts, way, onClose };

	// Its words are measured as the page writes them, whatever the theme and the size of text.
	useLayoutEffect(() => {
		const said = [...(ring.current?.querySelectorAll<HTMLElement>(".tool-ring-said") ?? [])];
		const boxes = said.map((one) => one.getBoundingClientRect());
		setSize(
			ringSize(
				{
					width: Math.ceil(Math.max(...boxes.map(({ width }) => width))),
					height: Math.ceil(Math.max(...boxes.map(({ height }) => height))),
				},
				Math.min(innerWidth, innerHeight) - 12,
			),
		);
	}, []);

	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		ring.current?.focus({ preventScroll: true });
		const pick = (i: number) => {
			const { parts, onClose } = latest.current;
			chosen.current = i;
			onClose();
			parts[i]?.run();
		};
		const step = (by: number) => {
			const all = [...(ring.current?.querySelectorAll<HTMLElement>(".tool-ring-part") ?? [])];
			const now = all.indexOf(document.activeElement as HTMLElement);
			all[(Math.max(now, by < 0 ? 0 : -1) + by + all.length) % all.length]?.focus();
		};
		// The page's own keys wait while a menu is open, and this is one.
		const keyDown = (e: KeyboardEvent) => {
			if (["Enter", " ", "Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.repeat) return;
			if (e.key === "ArrowRight" || e.key === "ArrowDown") step(1);
			else if (e.key === "ArrowLeft" || e.key === "ArrowUp") step(-1);
			// Its own key again takes what the hand has gone towards, as letting go of it held does.
			else if (latest.current.way >= 0 && RING_KEYS.some((one) => asks(e, one)))
				pick(latest.current.way);
			else latest.current.onClose();
		};
		const move = (e: PointerEvent) => {
			if (held && e.pointerId !== held.id) return;
			if (gripped.current) return;
			const [dx, dy] = [e.clientX - stands.current.x, e.clientY - stands.current.y];
			const far = Math.hypot(dx, dy);
			const { r0 = 0, r1 = 0 } = sized.current ?? {};
			// Opened by a button, the hand is not at it yet: nowhere is towards anything until it is.
			near.current ||= far < r1;
			// The whole of the middle is to put it away by. A finger held down flicks, and does not see it.
			setWay(near.current && (held || far > r0) ? partTowards(dx, dy) : -1);
		};
		/** The press or the key it was opened with is over: gone towards a part, that is the one. */
		const over = () => {
			end();
			if (latest.current.way >= 0) pick(latest.current.way);
		};
		const up = (e: PointerEvent) => {
			if (held && e.pointerId === held.id) over();
		};
		const keyUp = (e: KeyboardEvent) => {
			if (!held && !["Shift", "Control", "Alt", "Meta"].includes(e.key)) over();
		};
		const end = () => {
			removeEventListener("pointerup", up, true);
			removeEventListener("pointercancel", up, true);
			removeEventListener("keyup", keyUp, true);
		};
		addEventListener("keydown", keyDown, true);
		addEventListener("pointermove", move, true);
		addEventListener("pointerup", up, true);
		addEventListener("pointercancel", up, true);
		addEventListener("keyup", keyUp, true);
		const lost = () => latest.current.onClose();
		addEventListener("blur", lost);
		return () => {
			end();
			removeEventListener("keydown", keyDown, true);
			removeEventListener("pointermove", move, true);
			removeEventListener("blur", lost);
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	}, [held, start]);

	// Its chips come out of the dot at the pen as it opens, all at once, and go back into it.
	const chosen = useRef(-1);
	useLayoutEffect(() => {
		const el = ring.current;
		if (!el || !size) return;
		const flower: Flower = {
			root: el,
			petals: [...el.querySelectorAll<HTMLElement>(".tool-ring-part")],
			middle: el.querySelector<HTMLElement>(".tool-ring-off")!,
			words: [...el.querySelectorAll<HTMLElement>(".tool-ring-said > span")],
			// The dot, and a little room about it.
			fills: (MIDDLE / 2 + 2) / size.r0,
		};
		bloom(flower);
		return () => {
			const what = leaving(el);
			queueMicrotask(() => {
				if (!el.isConnected) wilt(what, flower, chosen.current);
			});
		};
	}, [size]);

	const r = size ? Math.ceil(size.r1) + 1 : 0;
	// Over the thumb that holds the brush at the foot of the view.
	const at = ringAt(gone ?? (held ? { x: start.x, y: start.y - r - 40 } : start), r, {
		width: innerWidth,
		height: innerHeight,
	});
	const grip = (e: ReactPointerEvent<HTMLElement>) => {
		if (e.button !== 0) return;
		e.preventDefault();
		const el = e.currentTarget;
		const by = { x: e.clientX - at.x, y: e.clientY - at.y };
		el.setPointerCapture(e.pointerId);
		gripped.current = true;
		setWay(-1);
		const move = ({ clientX, clientY }: PointerEvent) => {
			stands.current = { x: clientX - by.x, y: clientY - by.y };
			setGone(stands.current);
		};
		const end = () => {
			el.removeEventListener("pointermove", move);
			el.removeEventListener("lostpointercapture", end);
			gripped.current = false;
			onMoved(stands.current);
		};
		el.addEventListener("pointermove", move);
		el.addEventListener("lostpointercapture", end);
	};
	return createPortal(
		<div
			className="tool-ring-ground"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => {
				e.stopPropagation();
				if (e.target === e.currentTarget) onClose();
			}}
			onContextMenu={(e) => e.preventDefault()}
		>
			<div
				ref={ring}
				className={cx("tool-ring", !size && "measured", size?.bare && "bare")}
				role="menu"
				aria-label="Tools"
				tabIndex={-1}
				style={{ left: at.x - r, top: at.y - r, width: 2 * r, height: 2 * r }}
				// All of the middle does what the button in it does.
				onClick={(e) => {
					if (middleOn === "on" && !(e.target as Element).closest("button, .hand-grip"))
						(onBack ?? onClose)();
				}}
			>
				{!held && (
					<div className="hand-grip ring-grip" title="Move the ring" onPointerDown={grip}>
						<span />
					</div>
				)}
				{size?.bare && <output className="tool-ring-says">{parts[way]?.label}</output>}
				{parts.map(({ icon, face, label, on, off, run }, i) => {
					const path = size && partPath(r, size.r0, size.r1, i);
					const middle: CSSProperties | undefined = size
						? {
								left: r + Math.cos(wayTo(i)) * size.mid,
								top: r + Math.sin(wayTo(i)) * size.mid,
							}
						: undefined;
					return (
						<button
							key={label}
							type="button"
							role="menuitemradio"
							aria-checked={on ?? false}
							className={cx("tool-ring-part", on && "now", off && "off", i === way && "on")}
							aria-label={label}
							aria-disabled={off || undefined}
							style={path ? { clipPath: `path('${path}')` } : undefined}
							onClick={() => {
								chosen.current = i;
								onClose();
								run();
							}}
						>
							{path && (
								<svg viewBox={`0 0 ${2 * r} ${2 * r}`} aria-hidden="true">
									<path d={path} />
								</svg>
							)}
							<span className="tool-ring-said" style={middle}>
								{face ? (
									<span className="tool-ring-face">{face}</span>
								) : (
									<Icon name={icon} size={26} />
								)}
								{!size?.bare && <span>{label}</span>}
							</span>
						</button>
					);
				})}
				<button
					type="button"
					className="tool-ring-off"
					aria-label={onBack ? "Back" : "Close"}
					style={{ width: MIDDLE, height: MIDDLE }}
					onClick={onBack ?? onClose}
				>
					<Icon name={onBack ? "back" : "close"} size={18} />
				</button>
			</div>
		</div>,
		document.body,
	);
}

/** A key let go of sooner was tapped, in milliseconds. */
const TAPPED = 260;

/**
 * A size that follows the hand: in towards the middle of its circle is smaller
 * and out is larger (`sizeRound.ts`), finer with Shift, in round steps with Ctrl. A press or its key keeps it, held or pressed again; Esc and
 * the other button put it back.
 */
function SizeByHand({
	size,
	from: opened,
	onClose,
}: {
	size: SizeOf;
	from: At;
	onClose: () => void;
}) {
	const [from] = useState(opened);
	/** The middle of the circle, and the hand. */
	const [reach, setReach] = useState<{ x: number; y: number; to: At } | null>(null);
	const latest = useRef({ size, onClose });
	latest.current = { size, onClose };
	const [readout, setReadout] = useState<Readout>(() => ({
		value: sizeSaid(size, size.value ?? 0),
		fine: "",
		left: from.x,
		top: Math.max(4, from.y - 120),
	}));
	const [shown] = useSizeShown();
	useEffect(() => {
		const { size } = latest.current;
		const was = size.value ?? 0;
		const onView = (x: number) =>
			document
				.elementsFromPoint(x, from.y)
				.find((el, i) => i === 0 && el instanceof HTMLCanvasElement);
		const round = sizeRound(size);
		const middle = middleBeside(from.x, round.from, (x) => !!onView(x));
		setReach({ x: middle, y: from.y, to: from });
		// The brush's own circle stands there. The ring it was asked for from took it away: the view shows it again.
		const view = document
			.elementsFromPoint(from.x, from.y)
			.find((el) => el instanceof HTMLCanvasElement);
		view?.dispatchEvent(
			new PointerEvent("pointermove", {
				...{ clientX: middle, clientY: from.y, pointerType: "mouse", pointerId: 1 },
				bubbles: true,
			}),
		);
		const since = performance.now();
		let last = from;
		let now = was;
		const show = (v: number) => {
			now = v;
			latest.current.size.onChange(v);
		};
		const end = (keep: boolean) => {
			if (!keep && now !== was) show(was);
			latest.current.size.onEnd();
			latest.current.onClose();
		};
		const own = (e: Event) => {
			e.preventDefault();
			e.stopImmediatePropagation();
		};
		const move = (e: PointerEvent) => {
			own(e);
			last = { x: e.clientX, y: e.clientY };
			const step = round.to(Math.hypot(last.x - middle, last.y - from.y), {
				fine: e.shiftKey,
				round: e.ctrlKey || e.metaKey,
			});
			setReach({ x: middle, y: from.y, to: last });
			if (step.value !== now) show(step.value);
			setReadout({
				value: sizeSaid(size, step.value, step.decimals),
				fine: fineWords(step.speed),
				left: Math.max(80, Math.min(innerWidth - 80, e.clientX)),
				top: Math.max(4, e.clientY - 120),
			});
		};
		const down = (e: PointerEvent) => {
			own(e);
			end(e.button === 0);
		};
		const keyDown = (e: KeyboardEvent) => {
			if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
			// Held down, its own key is heard again and again: let on, each went to the view, whose F brings near what is picked, and the picture shook (May, 1 Jan 2027).
			own(e);
			if (!e.repeat) end(e.key !== "Escape");
		};
		const keyUp = (e: KeyboardEvent) => {
			if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
			// Held while the hand moved: let go, it is kept. Only pressed, it goes on following.
			removeEventListener("keyup", keyUp, true);
			const far = Math.hypot(last.x - from.x, last.y - from.y);
			// A pen is never still: what it wandered in a tap is no size drawn out.
			if (far > (e.timeStamp - since < TAPPED ? FLICK : FLICK / 4)) end(true);
		};
		const lost = () => end(true);
		addEventListener("pointermove", move, true);
		addEventListener("pointerdown", down, true);
		addEventListener("contextmenu", own, true);
		addEventListener("keydown", keyDown, true);
		addEventListener("keyup", keyUp, true);
		addEventListener("blur", lost);
		return () => {
			removeEventListener("pointermove", move, true);
			removeEventListener("pointerdown", down, true);
			removeEventListener("keydown", keyDown, true);
			removeEventListener("keyup", keyUp, true);
			removeEventListener("blur", lost);
			// The other button's menu comes after its press.
			setTimeout(() => removeEventListener("contextmenu", own, true), 300);
		};
	}, [from]);
	return (
		<div data-own-keys="">
			{reach && (
				<svg className="size-reach" aria-hidden="true">
					<line x1={reach.x} y1={reach.y} x2={reach.to.x} y2={reach.to.y} />
					<circle cx={reach.x} cy={reach.y} r={3} />
				</svg>
			)}
			{shown !== "hidden" && (
				<SliderReadout
					label={size.label}
					at={
						shown === "middle"
							? { ...readout, left: innerWidth / 2, top: innerHeight / 2 - 40 }
							: readout
					}
				/>
			)}
		</div>
	);
}
