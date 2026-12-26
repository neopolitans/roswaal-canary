/**
 * The brushes to draw with, each shown as it draws: `brushes.ts`'s until the
 * library's own are here. Which is chosen, and what that does, is the
 * session's; nothing else of the mode knows of this but its two props.
 */

import { useEffect, useRef } from "react";
import { cx } from "../../../../app/cx.js";
import {
	FORM,
	PIECE_COLOUR,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	PieceWriter,
} from "../../../../core/flow/pieces.js";
import type { PathStyle } from "../../../../core/flow/recipe.js";
import { writeShape } from "../../../../core/flow/shape.js";
import { STARTERS } from "./brushes.js";

export function BrushLibrary({
	style,
	onPick,
}: {
	/** What a line drawn now looks like. */
	style: PathStyle;
	onPick: (s: PathStyle) => void;
}) {
	return (
		<div className="shapes-brushes" role="radiogroup" aria-label="Brushes">
			{STARTERS.map(({ id, name, s }) => {
				const on = s.shape === style.shape && s.c1 === style.c1 && s.locks === style.locks;
				return (
					<button
						key={id}
						type="button"
						role="radio"
						aria-checked={on}
						className={cx(on && "on")}
						onClick={() => onPick(s)}
					>
						<Stroke s={s} />
						<span>{name}</span>
					</button>
				);
			})}
		</div>
	);
}

const WIDE = 112;
const TALL = 40;
const pieces = new PieceWriter();

/** A line in the style `s`, seen from in front: each piece as its box's corners fall. */
function Stroke({ s }: { s: PathStyle }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const el = canvas.current;
		const pen = el?.getContext("2d");
		if (!el || !pen) return;
		const ratio = Math.min(devicePixelRatio || 1, 2);
		el.width = WIDE * ratio;
		el.height = TALL * ratio;
		pen.setTransform(ratio * 6.4, 0, 0, -ratio * 6.4, (WIDE / 2) * ratio, (TALL / 2) * ratio);
		pieces.clear();
		writeShape(
			{
				type: "path",
				pts: [
					{ p: [-7.4, -1.2, 0] },
					{ p: [-3, 1.4, 0] },
					{ p: [2.4, -1.2, 0] },
					{ p: [7.4, 1, 0] },
				],
				face: [0, 0.35, 1],
				s,
			},
			pieces,
		);
		const { data, kinds, count } = pieces;
		const order = Array.from({ length: count }, (_, i) => i).sort(
			(a, b) =>
				data[a * PIECE_STRIDE + PIECE_MIDDLE + 2] - data[b * PIECE_STRIDE + PIECE_MIDDLE + 2],
		);
		for (const i of order) {
			const o = i * PIECE_STRIDE;
			const [x, y] = [data[o + PIECE_MIDDLE], data[o + PIECE_MIDDLE + 1]];
			// Lit a little from above, by how its broadest face looks.
			const lit = 0.72 + 0.28 * Math.abs(data[o + 8]) + 0.1 * data[o + 7];
			const dye = [0, 1, 2].map((q) =>
				Math.round(Math.min(1, data[o + PIECE_COLOUR + q] * lit) * 255),
			);
			pen.fillStyle = `rgb(${dye.join(" ")})`;
			pen.beginPath();
			if ((kinds[i] & FORM) === 3) pen.arc(x, y, data[o + PIECE_SIZE] / 2, 0, 7);
			else
				for (const [a, b] of hullOf(data, o)) {
					pen.lineTo(x + a, y + b);
				}
			pen.fill();
		}
	}, [s]);
	return <canvas ref={canvas} style={{ width: WIDE, height: TALL }} aria-hidden="true" />;
}

/** The corners of a piece's box as seen from in front, round the outside of them. */
function hullOf(d: Float32Array, o: number): [number, number][] {
	const corners: [number, number][] = [];
	for (const i of [-0.5, 0.5])
		for (const j of [-0.5, 0.5])
			for (const k of [-0.5, 0.5]) {
				const at = (q: number) =>
					d[o + q] * i * d[o + PIECE_SIZE] +
					d[o + 3 + q] * j * d[o + PIECE_SIZE + 1] +
					d[o + 6 + q] * k * d[o + PIECE_SIZE + 2];
				corners.push([at(0), at(1)]);
			}
	corners.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const half = (list: [number, number][]) => {
		const out: [number, number][] = [];
		for (const p of list) {
			while (out.length > 1) {
				const [a, b] = [out[out.length - 2], out[out.length - 1]];
				if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
				out.pop();
			}
			out.push(p);
		}
		return out.slice(0, -1);
	};
	return [...half(corners), ...half([...corners].reverse())];
}
