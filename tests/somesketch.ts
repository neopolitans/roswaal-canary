/** A small sketch with one of each thing, and a place with it in, for the tests. */

import type { Vec } from "../src/core/flow/recipe.js";
import { withSketchFolder } from "../src/core/rbx/sketchPlace.js";
import { keptLine, newLayer, type Sketch, type SketchLine } from "../src/core/sketches/sketch.js";
import { sketchInStudio } from "../src/core/sketches/toStudio.js";

/** A bending line of `n` points on the flat z = `z`, from `x`. */
export function line(x: number, z: number, more: Partial<SketchLine> = {}, n = 30): SketchLine {
	const points = new Float64Array(n * 5);
	for (let i = 0; i < n; i++) {
		const t = i / Math.max(1, n - 1);
		points.set([x + t * 6, 8 + Math.sin(t * 7) * 1.5, z, 0.35 + 0.5 * Math.sin(t * 3), 0], i * 5);
	}
	const lies = { out: [0, 0, 1] as Vec, eye: [x + 3, 8, z + 12] as Vec, group: 1 };
	return keptLine({
		kind: "pencil",
		colour: "#e8e4da",
		wide: 0.3,
		strong: 1,
		points,
		lies,
		...more,
	});
}
const at = (group: number) => ({ out: [0, 0, 1] as Vec, eye: [0, 8, 30] as Vec, group });
/** One of each: a drawing of two lines, a note of two, a dot, a paper with a line, and a hidden layer. */
export function some(): Sketch {
	const flat = line(-2, 0, { kind: "ink", lies: undefined, wide: 0.2 });
	const dot = line(0, 5, { note: true, wide: 0.05, lies: at(3) }, 1);
	const page = { id: 1, name: "In the place", hidden: false, paper: null };
	return {
		pages: [
			{
				...page,
				layers: [
					newLayer([
						line(0, 0),
						line(1, 0),
						line(0, 5, { note: true, wide: 0.05, colour: "#2fd5ff", lies: at(2) }),
						line(1, 5, { note: true, wide: 0.05, colour: "#2fd5ff", lies: at(2) }),
						dot,
						line(0, 9, { used: true, lies: at(4) }),
					]),
					{ ...newLayer([line(20, 0, { lies: at(5) })]), name: "Later", hidden: true, strong: 0.5 },
				],
			},
			{
				id: 2,
				name: "Front",
				hidden: false,
				paper: { at: [0, 9, -4], right: [1, 0, 0], up: [0, 1, 0], size: [18, 13], solid: 0.86 },
				layers: [newLayer([flat])],
			},
		],
	};
}
export const put = (bytes: Uint8Array, sketch = some(), choices = { notes: true }) =>
	withSketchFolder(bytes, sketchInStudio(sketch, choices));
