/** Lines a hand could have drawn, as many as are asked for and the same each time. */

import { keptLine, type LineKind, type SketchLine } from "../src/core/sketches/sketch.js";

export function randomOf(seed: number): () => number {
	let s = seed * 7919 + 1;
	return () => {
		s = (s * 16807) % 2147483647;
		return s / 2147483647;
	};
}

const WIDE: Record<LineKind, number> = { pencil: 0.1, ink: 0.2, highlight: 0.5, wash: 1.4 };

/** Within some eight studs of the middle, on many flats. */
export function manyLines(count: number, seed: number): SketchLine[] {
	const random = randomOf(seed);
	return Array.from({ length: count }, () => {
		const r = random();
		const kind = r < 0.06 ? "wash" : r < 0.14 ? "highlight" : r < 0.3 ? "ink" : "pencil";
		let [x, y] = [random() * 14 - 7, random() * 10 - 5];
		const z = random() * 6 - 3;
		let way = random() * 6.28;
		const points: number[] = [];
		const n = 6 + Math.floor(random() * 10);
		for (let i = 0; i < n; i++) {
			points.push(x, y, z, 0.3 + random() * 0.6, 0);
			way += random() - 0.5;
			x += Math.cos(way) * 0.25;
			y += Math.sin(way) * 0.25;
		}
		return keptLine({
			kind,
			colour: ["#c02020", "#2060c0", "#208040", "#f0e8d8"][Math.floor(random() * 4)],
			wide: WIDE[kind],
			strong: kind === "ink" && random() < 0.5 ? 0.6 : 1,
			points: new Float64Array(points),
		});
	});
}
