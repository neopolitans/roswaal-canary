/**
 * The curve editor's graph: the line and its band, the points on them, and
 * the picked point's envelope handle; pressed, dragged and keyed. What it
 * shows of the values is `range`, and what a value may be is `limits`: see
 * `CurveEditor.tsx`, which it is a part of.
 */

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

import type { NumberKeypoint } from "../core/rbx/dom.js";
import { cx } from "./cx.js";
import {
	commonKeys,
	type Editing,
	FINE,
	isModifier,
	leaveField,
	usePress,
} from "./sequenceEditing.jsx";
import {
	added,
	type CurveLimits,
	clamp,
	decimalsFor,
	isEnd,
	keyAt,
	mostEnvelope,
	moved,
	nearest,
	nextAtSamePlace,
	rounded,
	shortNumber,
	valued,
} from "./sequenceMath.js";

/** Ctrl's step across the graph, and an arrow key's. */
const SNAP = 0.05;
const STEP = 0.01;
/** How far the envelope's handle stands off the band, in pixels: clear of the point's own target. */
const HANDLE = 30;

export function CurveGraph({
	edit,
	range: [lo, hi],
	limits,
	onRemove,
}: {
	edit: Editing<NumberKeypoint>;
	/** The values at its foot and its top. */
	range: readonly [number, number];
	limits: CurveLimits;
	/** Deletes the picked point. */
	onRemove: () => void;
}) {
	const { keys, at } = edit;
	const press = usePress();
	const plot = useRef<HTMLDivElement>(null);
	const points = useRef<HTMLDivElement>(null);
	/** While the envelope is dragged, the side its handle is on. */
	const [side, setSide] = useState<"above" | "below" | null>(null);
	/** A point picked from the keyboard takes the focus with it. */
	const focusNext = useRef(false);
	useEffect(() => {
		if (!focusNext.current) return;
		focusNext.current = false;
		points.current?.querySelectorAll<HTMLElement>(".seq-point")[at]?.focus();
	}, [at]);

	const span = hi - lo;
	const decimals = decimalsFor([lo, hi]);
	/** How far down the graph a value is, 0 to 1, held to its edges. */
	const down = (v: number) => clamp((hi - v) / span, 0, 1);
	const picked = keys[at];
	const above = side ? side === "above" : down(picked[1] + picked[2]) > 0.2;
	const room = mostEnvelope(picked[1], limits);

	const pressed = (e: PointerEvent<HTMLDivElement>) => {
		if (e.button !== 0 || !plot.current) return;
		e.preventDefault();
		leaveField();
		edit.settle();
		const keys = edit.read();
		const at = Math.min(edit.at, keys.length - 1);
		const box = plot.current.getBoundingClientRect();
		const finger = e.pointerType !== "mouse";
		const place = (k: NumberKeypoint) => ({
			x: box.left + k[0] * box.width,
			y: box.top + down(k[1]) * box.height,
		});
		const places = keys.map(place);
		const to = { x: e.clientX, y: e.clientY };
		const reach = finger ? 24 : 12;
		const hit = nearest(places, to, reach, at);

		// The envelope's handle, where it is nearer than any point.
		const own = keys[at];
		const edge = above ? own[1] + own[2] : own[1] - own[2];
		const handle = {
			x: places[at].x,
			y: box.top + down(edge) * box.height + (above ? -HANDLE : HANDLE),
		};
		const off = (p: { x: number; y: number }) => Math.hypot(p.x - to.x, p.y - to.y);
		if (
			Math.max(own[2], mostEnvelope(own[1], limits)) > 0 &&
			off(handle) <= reach &&
			(hit === undefined || off(handle) < off(places[hit]))
		) {
			points.current?.querySelectorAll<HTMLElement>(".seq-point")[at]?.focus({
				preventScroll: true,
			});
			setSide(above ? "above" : "below");
			let last = { keys: [...keys], at };
			press(e, {
				move: (m) => {
					const far = ((e.clientY - m.clientY) / box.height) * span * (above ? 1 : -1);
					const next = own[2] + far * (m.shiftKey ? FINE : 1);
					const wide = clamp(rounded(next, decimals), 0, mostEnvelope(own[1], limits));
					last = moved(keys, at, [own[0], own[1], wide]);
					edit.show(last);
				},
				up: (was) => {
					setSide(null);
					if (was) edit.commit(last);
				},
				cancel: () => {
					setSide(null);
					edit.cancel();
				},
			});
			return;
		}

		const t = clamp((e.clientX - box.left) / box.width, 0, 1);
		let fresh = null;
		if (hit === undefined) {
			const line = keyAt(keys, rounded(t, 3));
			// Put on the line where it is pressed near it, so the curve is as it was.
			const onLine = Math.abs(box.top + down(line[1]) * box.height - e.clientY) <= reach / 2;
			const v = hi - ((e.clientY - box.top) / box.height) * span;
			fresh = added(
				keys,
				onLine ? line : valued(line, rounded(clamp(v, lo, hi), decimals), limits),
			);
			if (!fresh) return;
		}
		const from = fresh ?? { keys: [...keys], at: hit as number };
		points.current?.querySelectorAll<HTMLElement>(".seq-point")[from.at]?.focus({
			preventScroll: true,
		});
		if (fresh) edit.show(fresh);
		else edit.pick(from.at);
		const start = from.keys[from.at];
		// Held to what the graph shows, or to where it started where that is past it.
		const [least, most] = [Math.min(lo, start[1]), Math.max(hi, start[1])];
		let last = from;
		press(e, {
			move: (m) => {
				const fine = m.shiftKey ? FINE : 1;
				const snap = m.ctrlKey || m.metaKey;
				const dx = ((m.clientX - e.clientX) / box.width) * fine;
				const dy = ((e.clientY - m.clientY) / box.height) * span * fine;
				const time = snap ? Math.round((start[0] + dx) / SNAP) * SNAP : start[0] + dx;
				const grid = span * SNAP;
				const v = snap ? lo + Math.round((start[1] + dy - lo) / grid) * grid : start[1] + dy;
				const key = valued(
					start,
					// Dragged along alone, it keeps its value to the last digit; and the other way.
					m.clientY === e.clientY ? start[1] : clamp(rounded(v, decimals), least, most),
					limits,
				);
				if (m.clientX !== e.clientX) key[0] = rounded(time, 3);
				last = moved(from.keys, from.at, key);
				edit.show(last);
			},
			up: (was) => {
				if (fresh || was) edit.commit(last);
				else if (from.at === at) edit.pick(nextAtSamePlace(places, at));
			},
			cancel: edit.cancel,
		});
	};

	const pick = (i: number) => {
		focusNext.current = i !== at;
		edit.pick(i);
	};
	const onKey = (e: KeyboardEvent) => {
		if (isModifier(e.key) || e.ctrlKey || e.metaKey) return;
		const fine = e.shiftKey ? FINE : 1;
		const across = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		const up = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
		if (across !== 0 && !e.altKey) {
			if (isEnd(keys, at)) return e.preventDefault();
			const t = rounded(picked[0] + across * STEP * fine, 4);
			const next = moved(keys, at, [t, picked[1], picked[2]]);
			focusNext.current = next.at !== at;
			edit.nudge(next);
		} else if (up !== 0) {
			const by = up * span * STEP * fine;
			const to = (n: number) => rounded(n + by, decimals + 1);
			const next = e.altKey
				? ([picked[0], picked[1], clamp(to(picked[2]), 0, Math.max(room, 0))] as NumberKeypoint)
				: valued(picked, to(picked[1]), limits);
			edit.nudge(moved(keys, at, next));
		} else {
			if (e.altKey) return;
			edit.settle();
			if (!commonKeys(e, { last: keys.length - 1, at, pick, remove: onRemove })) return;
		}
		e.preventDefault();
	};

	const at100 = (n: number) => +(n * 100).toFixed(3);
	const y = (v: number) => +(((hi - v) / span) * 100).toFixed(3);
	const line = keys.map((k) => `${at100(k[0])},${y(k[1])}`).join(" ");
	const band = [
		...keys.map((k) => `${at100(k[0])},${y(k[1] + k[2])}`),
		...[...keys].reverse().map((k) => `${at100(k[0])},${y(k[1] - k[2])}`),
	].join(" ");
	return (
		<div className="seq-area" onPointerDown={pressed} onContextMenu={(e) => e.preventDefault()}>
			<div ref={plot} className="seq-plot">
				<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
					<path className="seq-grid" d="M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100" />
					{lo < 0 && hi > 0 && <path className="seq-zero" d={`M0 ${y(0)}H100`} />}
					{keys.some((k) => k[2] > 0) && <polygon className="seq-band" points={band} />}
					<polyline className="seq-line" points={line} />
				</svg>
				<div
					className={cx("seq-envelope", above ? "above" : "below", room <= 0 && "none")}
					style={
						{
							left: `${picked[0] * 100}%`,
							top: `${down(above ? picked[1] + picked[2] : picked[1] - picked[2]) * 100}%`,
							"--stand": `${HANDLE}px`,
						} as React.CSSProperties
					}
					title="Drag to widen the envelope"
					aria-hidden="true"
				>
					<i />
				</div>
				<div ref={points}>
					{keys.map((k, i) => (
						<span
							// By place in the list, as GradientEditor's stops are.
							key={i}
							className={cx("seq-point", i === at && "on")}
							style={{ left: `${k[0] * 100}%`, top: `${down(k[1]) * 100}%` }}
							role="slider"
							tabIndex={0}
							aria-label={`Point ${i + 1} of ${keys.length}`}
							aria-valuemin={limits.min ?? lo}
							aria-valuemax={limits.max ?? hi}
							aria-valuenow={k[1]}
							aria-valuetext={`Time ${shortNumber(k[0])}, value ${shortNumber(k[1])}${k[2] > 0 ? `, envelope ${shortNumber(k[2])}` : ""}`}
							onFocus={() => edit.pick(i)}
							onKeyDown={onKey}
							onKeyUp={(e) => !isModifier(e.key) && edit.settle()}
							onBlur={edit.settle}
						/>
					))}
				</div>
			</div>
		</div>
	);
}
