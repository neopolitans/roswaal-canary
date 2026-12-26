/**
 * How wide and how thick a line is at its start, along its middle and at its
 * end, and how far in it tapers: drawn, and dragged on the drawing. The
 * geometry is `ends.ts`'s.
 */

import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PathShape, PathStyle } from "../../../../core/flow/recipe.js";
import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import { Choice } from "./BrushStudio.jsx";
import {
	ENDS_RANGE,
	type EndAt,
	type EndsGrip,
	type EndsOf,
	type EndsView,
	endSizes,
	endsAlike,
	endsAt,
	endsDragged,
	endsGrip,
	endsView,
	endsX,
	endsY,
	linkedEnds,
	taperOf,
	taperY,
	withEnd,
	withTaper,
} from "./ends.js";
import { SettingRow } from "./SettingRow.jsx";
import { CurveRow } from "./ShapesPanel.jsx";
import { stopsOf } from "./sculpture.js";
import type { ShapesSession } from "./session.js";

const NAMES = ["Start", "Middle", "End"] as const;
const OF: readonly (readonly [EndsOf, string])[] = [
	["width", "Width"],
	["thick", "Thickness"],
];

export function EndsEditor({
	session,
	f,
	change,
}: {
	session: ShapesSession;
	f: PathShape;
	change: (to: (s: PathStyle) => PathStyle) => void;
}) {
	const [of, setOf] = useState<EndsOf>("width");
	const [at, setAt] = useState<EndAt>(1);
	const { s } = f;
	const end = () => session.settle();
	const { start, end: last = start } = taperOf(s);
	const taper = at === 2 ? last : start;
	const [least, most] = ENDS_RANGE[of];
	const alike = endsAlike(s);
	return (
		<>
			<Choice label="What the ends change" all={OF} now={of} onPick={setOf} />
			<EndsDrawing f={f} of={of} at={at} onAt={setAt} change={change} onEnd={end} />
			<label className="shapes-tick">
				<input
					type="checkbox"
					checked={alike}
					onChange={(e) => {
						const on = e.target.checked;
						change((was) => linkedEnds(was, on));
						end();
					}}
				/>
				<span>Both ends alike</span>
			</label>
			<SettingRow
				label={NAMES[at]}
				min={least}
				max={most}
				step={0.01}
				limits={[0.01, 200]}
				unit="studs"
				value={endSizes(s, of)[at]}
				onChange={(v) => change((was) => withEnd(was, of, at, v))}
				onEnd={end}
			/>
			{at !== 1 && (
				<>
					<SettingRow
						label="Taper"
						min={0}
						max={1}
						step={0.01}
						limits={[0, 1]}
						unit="%"
						value={taper.studs ? 0.3 : taper.long}
						words={taper.studs ? `${taper.long} studs` : undefined}
						onChange={(long) => change((was) => withTaper(was, at, { long }))}
						onEnd={end}
					/>
					<SettingRow
						label="Fine to blunt"
						min={0}
						max={1}
						step={0.01}
						limits={[0, 1]}
						unit="%"
						value={taper.shape}
						words={taper.shape < 0.3 ? "Fine" : taper.shape > 0.7 ? "Blunt" : "Round"}
						onChange={(shape) => change((was) => withTaper(was, at, { shape }))}
						onEnd={end}
					/>
				</>
			)}
			<CurveRow session={session} f={f} curve={of}>
				<div className="shapes-number">
					<span className="shapes-name">
						{of === "width" ? "Width all along" : "Thickness all along"}
					</span>
					<small>by its ends</small>
				</div>
			</CurveRow>
		</>
	);
}

interface Held {
	id: number;
	grip: EndsGrip;
	from: [number, number];
	view: EndsView;
	was: PathStyle;
}

function EndsDrawing({
	f,
	of,
	at,
	onAt,
	change,
	onEnd,
}: {
	f: PathShape;
	of: EndsOf;
	at: EndAt;
	onAt: (at: EndAt) => void;
	change: (to: (s: PathStyle) => PathStyle) => void;
	onEnd: () => void;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const held = useRef<Held | null>(null);
	const [[width, height], setSize] = useState([0, 0]);
	useLayoutEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const measure = () => setSize([el.clientWidth, el.clientHeight]);
		const sized = new ResizeObserver(measure);
		sized.observe(el);
		measure();
		return () => sized.disconnect();
	}, []);
	useEffect(() => {
		const el = canvas.current;
		if (el && width > 0)
			drawEnds(el, endsView(f.s, of, width, height, held.current?.view.top), f, at);
	});
	const place = (e: PointerEvent): [number, number] => {
		const { left = 0, top = 0 } = canvas.current?.getBoundingClientRect() ?? {};
		return [e.clientX - left, e.clientY - top];
	};
	const up = (e: PointerEvent) => {
		const now = held.current;
		if (now?.id !== e.pointerId) return;
		held.current = null;
		// The device took it away: as if it never happened.
		if (e.type === "pointercancel") change(() => now.was);
		onEnd();
	};
	return (
		<canvas
			ref={canvas}
			className="shapes-ends"
			aria-label="The line from start to end. Drag an end or the middle up and down for its size, and a square along for how far it tapers."
			onPointerDown={(e) => {
				if (held.current || e.button !== 0) return;
				const view = endsView(f.s, of, width, height);
				const from = place(e);
				const grip = endsGrip(view, ...from, e.pointerType === "mouse" ? 22 : 34);
				if (!grip) return;
				e.currentTarget.setPointerCapture(e.pointerId);
				held.current = { id: e.pointerId, grip, from, view, was: f.s };
				onAt(grip.at);
			}}
			onPointerMove={(e) => {
				const now = held.current;
				if (now?.id !== e.pointerId) return;
				const to = place(e);
				change(() => endsDragged(now.was, of, now.view, now.grip, now.from, to));
			}}
			onPointerUp={up}
			onPointerCancel={up}
		/>
	);
}

const STEPS = 80;

function drawEnds(el: HTMLCanvasElement, view: EndsView, f: PathShape, at: EndAt): void {
	const pen = el.getContext("2d");
	if (!pen) return;
	const { width, height, longs, sizes } = view;
	const ratio = Math.min(devicePixelRatio || 1, 3);
	const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
	if (el.width !== w) el.width = w;
	if (el.height !== h) el.height = h;
	pen.setTransform(ratio, 0, 0, ratio, 0, 0);
	pen.clearRect(0, 0, width, height);
	const tapers = [endsX(view, longs[0]), endsX(view, 1 - longs[1])];
	pen.strokeStyle = "rgb(255 255 255 / 0.1)";
	pen.lineWidth = 1;
	pen.beginPath();
	pen.moveTo(8, height / 2);
	pen.lineTo(width - 8, height / 2);
	for (const x of tapers) {
		pen.moveTo(x, 8);
		pen.lineTo(x, height - 8);
	}
	pen.stroke();
	const dye = pen.createLinearGradient(endsX(view, 0), 0, endsX(view, 1), 0);
	for (const { t, c } of stopsOf(f)) dye.addColorStop(t, c);
	pen.fillStyle = dye;
	pen.beginPath();
	const edge = Array.from({ length: STEPS + 1 }, (_, i) => {
		const t = i / STEPS;
		return [endsX(view, t), endsY(view, endsAt(view, t))] as const;
	});
	for (const [x, y] of edge) pen.lineTo(x, y);
	for (const [x, y] of [...edge].reverse()) pen.lineTo(x, height - y);
	pen.closePath();
	pen.fill();
	pen.strokeStyle = "rgb(11 13 17 / 0.5)";
	pen.lineWidth = 1.5;
	pen.stroke();
	const { first, selection } = shownGizmos();
	const mark = (x: number, y: number, on: boolean, square: boolean) => {
		pen.beginPath();
		if (square) pen.rect(x - 6, y - 6, 12, 12);
		else pen.arc(x, y, on ? 9 : 7, 0, 7);
		pen.fillStyle = on ? "#fff" : gizmoCss(square ? selection : first);
		pen.fill();
		pen.lineWidth = 2.6;
		pen.strokeStyle = "#0b0d11";
		pen.stroke();
	};
	for (const x of tapers) mark(x, taperY(view), false, true);
	sizes.forEach((v, i) => mark(endsX(view, i / 2), endsY(view, v), i === at, false));
}
