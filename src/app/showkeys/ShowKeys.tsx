/**
 * Show Keys: a small row over the work with the keys, buttons and gestures
 * that do something now, lit as they are held. For anybody whose keyboard is
 * out of sight, and for finding what nothing on the page gives away.
 *
 * It only shows: nothing in it can be pressed or focused, and a screen reader
 * is not told of it, as the Controls page lists the same. It is beside the
 * pages rather than in one, so drawing it draws nothing else; while the
 * setting is off it listens for `?` alone.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { asks } from "../actions/keys.js";
import { APP } from "../actions/more.js";
import { cx } from "../cx.js";
import { TOUCH_SCREEN } from "../insertObject.js";
import { isTextEntry } from "../keys.js";
import { onPlaces, placeOf } from "../motion.js";
import { isMac, onPreferencesWritten, readPreferences, SHOW_KEYS_CHOICES } from "../preferences.js";
import { onRoomChanged } from "../room.js";
import { codeGestures } from "./codeGestures.js";
import type { Act, Hand } from "./gestures.js";
import { type CapView, type HintView, type KeysView, KeysWatch } from "./keysWatch.js";
import { type Box, type Placed, placeKeys } from "./placeKeys.js";
import { keySurfaces, mainSurface, onKeySurfaces, surfaceAt } from "./surfaces.js";
import { toggleShowKeys } from "./toggle.js";

/** What stands over the work: the row goes nowhere any of it is. */
const COVERS = [
	".workspace > .dock > :not(.splitter)",
	".workspace .float-layer > *",
	".floating-tools > *",
	".side-strip",
	".vp-dock--next > :not(.vp-row)",
	".vp-row > *",
	".vp-dock:not(.vp-dock--next)",
	".vp-rail",
	".vp-view",
	".vp-flat",
	".draft-tray",
	".vp-col",
	".mode-panel",
	".vp-stick",
	".vp-rise",
	".vp-isolate-row > *",
	".vp-problem",
	".vp-render-badge",
	".vp-assets",
	".stats-overlay",
	".tiled",
	".drawer-toggles > *",
	".touch-bar",
	".selection-bar",
	".ref-pick",
	".toast",
	".watermark",
].join(",");

/** The row's own words under a dialog or a menu would be about what is behind it. */
const IN_FRONT = '[role$="dialog"], [role="menu"], dialog[open]';

/** How often the work is asked again while something in it moves or changes. */
const ASK_MS = 120;
/** It is placed so long after the last thing that may have moved the panels, and by then at the latest where they go on. */
const PLACE_MS = 320;
const PLACE_MOST = 640;

const PREFS = () => {
	const { showKeys, showKeysSide } = readPreferences();
	return { showKeys, showKeysSide };
};

export function ShowKeys() {
	const [prefs, setPrefs] = useState(PREFS);
	const watch = useRef<KeysWatch | null>(null);
	useEffect(
		() =>
			onPreferencesWritten(() =>
				setPrefs((was) => {
					const now = PREFS();
					const same = was.showKeys === now.showKeys && was.showKeysSide === now.showKeysSide;
					return same ? was : now;
				}),
			),
		[],
	);

	// ? turns it on and off, from anywhere but a field.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.repeat || !asks(e, APP.showKeys)) return;
			if (isTextEntry(e.target) || document.querySelector(IN_FRONT) || !mainSurface()) return;
			e.preventDefault();
			const next = toggleShowKeys();
			const label = SHOW_KEYS_CHOICES.find((c) => c.value === next)?.label ?? "";
			// Once what it turned on is listening; Off has nothing to say it with.
			setTimeout(() =>
				watch.current?.say({ mods: [], caps: [{ key: "?" }], say: `Show Keys: ${label}` }),
			);
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, []);

	if (prefs.showKeys === "off") return null;
	return (
		<KeysRow always={prefs.showKeys === "always"} side={prefs.showKeysSide} watchRef={watch} />
	);
}

interface KeysRowProps {
	always: boolean;
	side: "left" | "right";
	watchRef: { current: KeysWatch | null };
}

function KeysRow({ always, side, watchRef }: KeysRowProps) {
	const [view, setView] = useState<KeysView | null>(null);
	// Moved as the panels move, without anything new to say.
	const [moved, setMoved] = useState(0);
	const row = useRef<HTMLDivElement>(null);
	const at = useRef<{ side: "left" | "right"; placed: Placed } | null>(null);
	const alwaysNow = useRef(always);
	alwaysNow.current = always;

	useEffect(() => {
		const watch = listen({
			always: (hand) => alwaysNow.current || (mainSurface()?.stays?.(hand) ?? false),
			show: setView,
			moved: setMoved,
			row,
			at,
		});
		watchRef.current = watch.keys;
		return () => {
			watchRef.current = null;
			watch.stop();
		};
	}, [watchRef]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Always changed is when to ask again.
	useEffect(() => watchRef.current?.update(), [always, watchRef]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `moved` is when to measure again.
	useLayoutEffect(() => {
		const el = row.current;
		if (!el || !view) return;
		if (at.current?.side !== side) at.current = null;
		const placed = settle(el, side, at.current?.placed ?? null);
		at.current = placed && { side, placed };
	}, [view, side, moved]);

	if (!view) return null;
	return (
		<div className="show-keys" ref={row} aria-hidden="true">
			{view.lead.length > 0 && (
				<span className="show-keys-lead">
					{view.lead.map((cap) => (
						<Key key={cap.text} cap={cap} hand={view.hand} />
					))}
				</span>
			)}
			{view.hints.map((hint) => (
				<Hint key={hint.say} hint={hint} hand={view.hand} />
			))}
		</div>
	);
}

function Hint({ hint, hand }: { hint: HintView; hand: Hand }) {
	return (
		<span className={cx("show-keys-hint", hint.done && "show-keys-hint--done")}>
			<span className="show-keys-caps">
				{hint.caps.map((cap, i) => (
					<Key key={i} cap={cap} hand={hand} />
				))}
			</span>
			<span className="show-keys-say">{hint.say}</span>
		</span>
	);
}

function Key({ cap, hand }: { cap: CapView; hand: Hand }) {
	if (!cap.act) return <kbd className={cx("keycap", cap.lit && "keycap--lit")}>{cap.text}</kbd>;
	return (
		<span className={cx("keyact", cap.lit && "keyact--lit")}>
			{hand === "mouse" ? <Mouse act={cap.act} /> : hand === "pen" ? <Pen act={cap.act} /> : null}
			{cap.text}
		</span>
	);
}

/** A mouse, with the button or the wheel the gesture uses filled. */
function Mouse({ act }: { act: Act }) {
	const right = act === "rightDrag" || act === "rightClick";
	const wheel = act === "middleDrag" || act === "scroll";
	return (
		<svg className="keyact-art" viewBox="0 0 12 16" width="12" height="16" aria-hidden="true">
			{right && <path className="on" d="M6.6 1.2a4.8 4.8 0 0 1 4.2 4.8v.8H6.6z" />}
			{!right && !wheel && <path className="on" d="M5.4 1.2A4.8 4.8 0 0 0 1.2 6v.8h4.2z" />}
			<rect x="1" y="1" width="10" height="14" rx="5" />
			{wheel ? <rect className="on" x="4.6" y="3.4" width="2.8" height="4.6" rx="1.4" /> : null}
		</svg>
	);
}

/** A pen, with its tip or its side button filled. */
function Pen({ act }: { act: Act }) {
	const side = act === "rightDrag" || act === "rightClick";
	return (
		<svg className="keyact-art" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
			<path d="M11.4 1.6 14.4 4.6 5.6 13.4 1.6 14.4 2.6 10.4z" />
			{side ? (
				<path className="on" d="M9.2 4.9 11.1 6.8 8.3 9.6 6.4 7.7z" />
			) : (
				<path className="on" d="M2.6 10.4 5.6 13.4 1.6 14.4z" />
			)}
		</svg>
	);
}

/** The code editor being typed in: the work itself, where no canvas is. */
const codeTyped = (): Element | null => document.activeElement?.closest(".cm-editor") ?? null;

const rectOf = (el: Element): Box => {
	const r = el.getBoundingClientRect();
	return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/** Puts the row where there is room for it, with as much of it as fits. */
function settle(el: HTMLElement, side: "left" | "right", was: Placed | null): Placed | null {
	const work = mainSurface()?.element() ?? codeTyped();
	// A second window is all one page.
	const page = work?.closest(".page-layer, .sv");
	if (!work || !page) {
		el.style.visibility = "hidden";
		return null;
	}
	const at = rectOf(work);
	const area = {
		x: Math.max(0, at.x),
		y: Math.max(0, at.y),
		w: Math.min(innerWidth, at.x + at.w) - Math.max(0, at.x),
		h: Math.min(innerHeight, at.y + at.h) - Math.max(0, at.y),
	};
	// Where each stands once it has come, not where it is seen on its way.
	const covers = [...page.querySelectorAll<HTMLElement>(COVERS)]
		.filter((c) => !c.contains(work) && getComputedStyle(c).visibility !== "hidden")
		.map((c) => {
			const { left, top, right, bottom } = placeOf(c);
			return { x: left, y: top, w: right - left, h: bottom - top };
		})
		.filter((r) => r.w > 0 && r.h > 0);
	const hints = [...el.querySelectorAll<HTMLElement>(".show-keys-hint")];
	for (const hint of hints) hint.hidden = false;
	el.style.width = "max-content";
	const style = getComputedStyle(el);
	const px = (v: string) => Number.parseFloat(v) || 0;
	const lead = el.querySelector(".show-keys-lead");
	const sizes = {
		widths: hints.map((h) => h.getBoundingClientRect().width),
		lead: lead?.getBoundingClientRect().width ?? 0,
		line: Math.max(...[...el.children].map((c) => c.getBoundingClientRect().height)),
		gapX: px(style.columnGap),
		gapY: px(style.rowGap),
		padX: (px(style.paddingLeft) + px(style.paddingRight)) / 2 + px(style.borderLeftWidth),
		padY: px(style.paddingTop) + px(style.borderTopWidth),
	};
	const placed = placeKeys(area, covers, side, sizes, was);
	if (!placed) {
		el.style.visibility = "hidden";
		return null;
	}
	hints.forEach((hint, i) => {
		hint.hidden = i >= placed.count;
	});
	Object.assign(el.style, {
		visibility: "",
		// A pixel over: a line's widths are parts of one, and would wrap.
		width: `${placed.w + 1}px`,
		left: `${Math.round(placed.x)}px`,
		top: `${Math.round(placed.y)}px`,
	});
	return placed;
}

/** The page's events to a `KeysWatch`, until `stop`. */
function listen(to: {
	always: (hand: Hand) => boolean;
	show: (view: KeysView | null) => void;
	moved: (at: number) => void;
	row: { current: HTMLElement | null };
	at: { current: { placed: Placed } | null };
}): { keys: KeysWatch; stop: () => void } {
	/** Where the pointer last was, and when it last moved there and a key last went to a field. */
	let over: Element | null = null;
	let movedAt = 0;
	let typedAt = 0;
	const touch = matchMedia(TOUCH_SCREEN);

	const keys = new KeysWatch({
		always: to.always,
		mac: isMac(),
		touch: () => touch.matches,
		show: to.show,
		gestures: (ask) => {
			if (document.querySelector(IN_FRONT)) return null;
			const field = isTextEntry(document.activeElement);
			const typing = field && typedAt >= movedAt;
			if (typing) {
				if (!codeTyped()) return null;
				const list = codeGestures({ ...ask, typing });
				return list.length > 0 ? { list, doing: false } : null;
			}
			const surface = surfaceAt(over) ?? mainSurface();
			if (!surface) return null;
			return {
				list: surface.gestures({ ...ask, typing: field }),
				doing: surface.doing?.() ?? false,
			};
		},
	});

	let soon: ReturnType<typeof setTimeout> | undefined;
	let askedAt = 0;
	/** Once everything else has heard the event: a press has begun what it begins. */
	const update = (after = 0) => {
		if (soon !== undefined) return;
		soon = setTimeout(() => {
			soon = undefined;
			askedAt = Date.now();
			keys.update();
		}, after);
	};
	/** The panels may have moved with what was just done, some of them slowly. */
	let placing: ReturnType<typeof setTimeout> | undefined;
	let placeBy = 0;
	const place = () => {
		const now = performance.now();
		if (placing === undefined) placeBy = now + PLACE_MOST;
		clearTimeout(placing);
		placing = setTimeout(
			() => {
				placing = undefined;
				if (to.row.current) to.moved(performance.now());
				update();
			},
			Math.max(0, Math.min(PLACE_MS, placeBy - now)),
		);
	};

	/** As they move, and not after: out of the way of a panel that opens where this stands. */
	const placeNow = () => {
		if (to.row.current) flushSync(() => to.moved(performance.now()));
	};
	// One that has just come finds its own height some frames later.
	const grown = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(placeNow);
	const unplace = onPlaces(() => {
		placeNow();
		grown?.disconnect();
		for (const card of document.querySelectorAll(".workspace > .dock > .card"))
			grown?.observe(card);
		place();
	});

	const onKeyDown = (e: KeyboardEvent) => {
		if (!e.isTrusted) return;
		if (isTextEntry(e.target)) typedAt = Date.now();
		const heard = e.repeat ? null : keys.keyDown(e);
		if (heard) setTimeout(() => heard(e.defaultPrevented));
		update();
	};
	const onKeyUp = (e: KeyboardEvent) => {
		if (!e.isTrusted) return;
		keys.keyUp(e);
		update();
		place();
	};
	const pointer = (e: PointerEvent) => {
		// None comes while something is dragged in: one means that is over, however it ended.
		const dropped = keys.drop(null);
		const changed = keys.inputs.pointer(e) || dropped;
		if (changed) keys.note();
		return changed;
	};
	const onMove = (e: PointerEvent) => {
		if (!e.isTrusted) return;
		movedAt = Date.now();
		near(e.clientX, e.clientY);
		const target = e.target instanceof Element ? e.target : null;
		const elsewhere = target !== over && surfaceAt(target) !== surfaceAt(over);
		over = target;
		if (pointer(e) || elsewhere) update();
		// A drag begins some way after its press, and says nothing as it does.
		else if (e.buttons !== 0 && movedAt - askedAt > ASK_MS) update();
	};
	const onPress = (e: PointerEvent) => {
		if (!e.isTrusted) return;
		movedAt = Date.now();
		over = e.target instanceof Element ? e.target : null;
		pointer(e);
		update();
		if (e.type === "pointerup") place();
	};
	/** A pen lifted out of reach, or a pointer the browser took back. */
	const onGone = (e: PointerEvent) => {
		if (e.type === "pointerout" && (e.relatedTarget !== null || e.pointerType === "mouse")) return;
		if (keys.inputs.pointerGone()) {
			keys.note();
			update();
		}
	};
	const onWheel = (e: WheelEvent) => {
		if (!e.isTrusted) return;
		// A pinch on a trackpad comes as Ctrl and a scroll: Ctrl is not down.
		const pinch = e.ctrlKey && !keys.inputs.holding.mods.includes("ctrl");
		const changed = !pinch && keys.inputs.flags(e);
		if (changed) keys.note();
		if (keys.wheel() || changed) update(20);
	};
	/** A drag from a panel sends no key events, but says what is held as it goes. */
	const onDragOver = (e: DragEvent) => {
		over = e.target instanceof Element ? e.target : null;
		const kinds = keys.drop([...(e.dataTransfer?.types ?? [])]);
		if (keys.inputs.flags(e) || kinds) {
			keys.note();
			update();
		}
	};
	const onDropped = () => {
		if (keys.drop(null)) update();
	};
	const letGo = () => {
		keys.letGo();
		update();
	};
	const onHidden = () => {
		if (document.hidden) letGo();
	};
	/** A browser's own menu takes the releases of what was held when it opened. */
	const onMenu = (e: Event) => setTimeout(() => e.defaultPrevented || letGo());

	/** Over the row, the pointer sees what is under it. */
	const near = (x: number, y: number) => {
		const el = to.row.current;
		const r = to.at.current?.placed;
		if (!el || !r) return;
		const on = x > r.x - 12 && x < r.x + r.w + 12 && y > r.y - 12 && y < r.y + r.h + 12;
		if (on !== el.classList.contains("show-keys--near")) el.classList.toggle("show-keys--near", on);
	};

	/** What each surface says of itself, asked again at most every so often. */
	let deaf: (() => void)[] = [];
	const hear = () => {
		for (const stop of deaf) stop();
		deaf = keySurfaces().flatMap((s) => (s.subscribe ? [s.subscribe(() => update(ASK_MS))] : []));
		update();
		place();
	};
	hear();

	const off = new AbortController();
	const { signal } = off;
	const first = { capture: true, signal } as const;
	const watching = { capture: true, passive: true, signal } as const;
	addEventListener("keydown", onKeyDown, first);
	addEventListener("keyup", onKeyUp, first);
	addEventListener("pointermove", onMove, watching);
	addEventListener("pointerdown", onPress, watching);
	addEventListener("pointerup", onPress, watching);
	addEventListener("pointercancel", onGone, watching);
	addEventListener("pointerout", onGone, watching);
	addEventListener("wheel", onWheel, watching);
	addEventListener("dragover", onDragOver, watching);
	addEventListener("drop", onDropped, watching);
	addEventListener("dragend", onDropped, watching);
	addEventListener("contextmenu", onMenu, first);
	addEventListener("blur", letGo, { signal });
	addEventListener("focus", letGo, { signal });
	addEventListener("resize", place, { signal });
	document.addEventListener("visibilitychange", onHidden, { signal });
	const closeSurfaces = onKeySurfaces(hear);
	const closeRoom = onRoomChanged(place);
	void keys.layout
		.ask(navigator as Parameters<typeof keys.layout.ask>[0])
		.then((known) => known && update());

	return {
		keys,
		stop: () => {
			off.abort();
			closeSurfaces();
			closeRoom();
			for (const stop of deaf) stop();
			clearTimeout(soon);
			clearTimeout(placing);
			unplace();
			grown?.disconnect();
			keys.stop();
		},
	};
}
