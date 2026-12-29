/** "and it's yours!", in the author's own hand: written stroke by stroke as the card opens, or there at once where less motion is asked for. */

import { useEffect, useRef } from "react";
import { motionReduced } from "../motion.js";
import note from "./yours.json";

/** Room round the words for the widest stroke, in pixels. */
const PAD = 14;
/** Until the pen is put down, and how long it writes, in milliseconds. */
const WAITS = 500;
export const WRITES = 2600;

interface Stroke {
	points: [x: number, y: number, wide: number][];
	/** How far along it each point is. */
	at: number[];
	long: number;
	/** How far the pen has gone before it. */
	from: number;
}
function strokesAt(k: number): { strokes: Stroke[]; whole: number } {
	let whole = 0;
	const strokes = note.strokes.map((flat): Stroke => {
		const points: Stroke["points"] = [];
		for (let i = 0; i < flat.length; i += 3)
			points.push([flat[i] * k, flat[i + 1] * k, Math.max(1.5, flat[i + 2] * k)]);
		const at = [0];
		for (let i = 1; i < points.length; i++)
			at.push(
				at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]),
			);
		const long = Math.max(at[at.length - 1], 6);
		const from = whole;
		// A little of the way is through the air, from one to the next.
		whole += long + 9;
		return { points, at, long, from };
	});
	return { strokes, whole };
}

export function Yours({ width }: { width: number }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const g = canvas.current?.getContext("2d");
		if (!g || !canvas.current) return;
		const k = width / note.w;
		const { strokes, whole } = strokesAt(k);
		const density = Math.min(2, devicePixelRatio || 1);
		const [w, h] = [width + 2 * PAD, note.h * k + 2 * PAD];
		canvas.current.width = Math.round(w * density);
		canvas.current.height = Math.round(h * density);
		g.setTransform(density, 0, 0, density, PAD * density, PAD * density);
		g.lineCap = "round";
		g.lineJoin = "round";
		g.strokeStyle = "#fbfeff";
		g.fillStyle = "#fbfeff";
		const draw = (gone: number) => {
			g.clearRect(-PAD, -PAD, w, h);
			for (const { points, at, long, from } of strokes) {
				if (gone <= from) break;
				const far = Math.min(long, gone - from);
				if (points.length < 2 || at[at.length - 1] < 1) {
					g.beginPath();
					g.arc(points[0][0], points[0][1], points[0][2] / 2, 0, 7);
					g.fill();
					continue;
				}
				for (let i = 1; i < points.length && at[i - 1] < far; i++) {
					const [a, b] = [points[i - 1], points[i]];
					const part = Math.min(1, (far - at[i - 1]) / Math.max(0.001, at[i] - at[i - 1]));
					g.lineWidth = (a[2] + b[2]) / 2;
					g.beginPath();
					g.moveTo(a[0], a[1]);
					g.lineTo(a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part);
					g.stroke();
				}
			}
		};
		if (motionReduced()) return draw(whole);
		let asked = 0;
		let start = 0;
		const step = (now: number) => {
			start ||= now + WAITS;
			const part = Math.max(0, Math.min(1, (now - start) / WRITES));
			draw(part * whole);
			if (part < 1) asked = requestAnimationFrame(step);
		};
		asked = requestAnimationFrame(step);
		return () => cancelAnimationFrame(asked);
	}, [width]);
	return (
		<canvas
			ref={canvas}
			className="greet-yours"
			role="img"
			aria-label="And it's yours!"
			style={{ width: width + 2 * PAD, height: note.h * (width / note.w) + 2 * PAD }}
		/>
	);
}
