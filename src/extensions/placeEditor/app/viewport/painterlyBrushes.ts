/**
 * The brushes a PainterlyEffect's strokes are drawn with (painterly.ts): one
 * texture of sixteen marks, made when the effect is first asked for. Red is
 * how much of the mark covers a texel, green how thick its paint lies there.
 *
 * The marks are of four kinds, as the brush set of "Dragon Valley" by
 * Mattydou and Opus 5.6 has flat bristle strokes, leaf clusters and cloud
 * dabs; the shapes here are worked out their own way:
 *
 * - a flat bristle brush pulled left to right: a row of tufts, each set down
 *   and lifted on its own, and each running out of paint in its own time;
 * - the same brush soft: one rounded stroke, feathered at its edges;
 * - a dab: a handful of short touches set round a middle, as foliage is;
 * - a cloud dab: one lumpy round touch, soft at its edge.
 */

/** One mark's side, in texels, and marks a side of the texture. */
export const PAINTERLY_BRUSH_CELL = 128;
export const PAINTERLY_BRUSH_CELLS = 4;
/** The texture's side. */
export const PAINTERLY_BRUSH_SIZE = PAINTERLY_BRUSH_CELL * PAINTERLY_BRUSH_CELLS;
/** Its sizes, each half the one before: down to a mark eight texels across. */
export const PAINTERLY_BRUSH_LEVELS = 5;

/** Which marks are of each kind: the first, and how many. */
export const PAINTERLY_BRUSH_KINDS = {
	bristle: [0, 6],
	soft: [6, 3],
	dab: [9, 4],
	cloud: [13, 3],
} as const;

/** A whole-number point's value from 0 to 1, the same for the same point and seed. */
function value(x: number, y: number, seed: number): number {
	let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
	h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
	return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1, one feature a unit. */
function noise(x: number, y: number, seed: number): number {
	const [xi, yi] = [Math.floor(x), Math.floor(y)];
	const [fx, fy] = [x - xi, y - yi];
	const [ux, uy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
	const top = value(xi, yi, seed) * (1 - ux) + value(xi + 1, yi, seed) * ux;
	const low = value(xi, yi + 1, seed) * (1 - ux) + value(xi + 1, yi + 1, seed) * ux;
	return top * (1 - uy) + low * uy;
}

const ramp = (a: number, b: number, v: number) => {
	const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** A mark: its cover and its paint's thickness at a point, each axis from -1 to 1. */
type Mark = (x: number, y: number) => [number, number];

/** How many tufts a flat brush has across it. */
const TUFTS = 19;

/**
 * A flat bristle brush pulled from left to right. Each tuft is a band of
 * its own: where it is set down, where it lifts, and how much paint it
 * holds differ from its neighbours' a little and from the brush's mean a
 * lot, so both ends are ragged; once a tuft's paint is spent it skips, and
 * the ground shows in streaks toward the tail.
 */
function bristle(seed: number): Mark {
	const bow = (value(seed, 1, 5) - 0.5) * 0.24;
	const lean = (value(seed, 2, 5) - 0.5) * 0.16;
	const breadth = 0.66 + 0.1 * value(seed, 3, 5);
	return (x, y0) => {
		// The stroke bows a little, and its brush is held a little askew.
		const y = y0 + bow * (x * x - 0.3) + lean * x * 0.3;
		const across = (y / breadth) * 0.5 + 0.5;
		if (across <= 0 || across >= 1) return [0, 0.5];
		const tuft = Math.floor(across * TUFTS);
		const within = across * TUFTS - tuft;
		const own = value(tuft, seed, 11);
		const held = 0.45 + 0.55 * value(tuft, seed, 13);
		// Set down nearly together, the middle tufts first; lifted raggedly.
		const middle = 1 - Math.abs(across * 2 - 1);
		const down = -0.9 + 0.1 * own + 0.13 * (1 - middle) + 0.05 * noise(across * 4, 0.5, seed);
		const up = 0.92 - 0.34 * value(tuft, seed, 17) - 0.16 * noise(across * 3 + 9, 1.5, seed);
		const ends = ramp(down - 0.03, down + 0.04, x) * ramp(up + 0.02, up - 0.07, x);
		// The brush's sides: the outer tufts splay, and hold less.
		const sides = ramp(0, 0.06, across) * ramp(1, 0.94, across);
		// Spent paint: a tuft with little skips sooner, in dashes along its band.
		const spent = (x + 1) * 0.5 - held * 0.62;
		const dash = noise(x * 3.1 + tuft * 7.7, tuft * 1.3, seed + 3);
		const dry = spent > 0 ? ramp(0.02, 0.2, spent * (0.55 + dash)) : 0;
		// A furrow between tufts, deeper where the paint is thin.
		const furrow = 1 - 0.3 * ramp(0.3, 0, Math.min(within, 1 - within)) * (0.4 + dry);
		const cover = ends * sides * (1 - 0.96 * dry) * furrow;
		// Thick where it was set down and along the tufts that held most.
		const thick =
			0.5 +
			(held - 0.72) * 1.1 +
			0.2 * ramp(-0.55, -0.9, x) -
			0.16 * ramp(0, 0.9, x) +
			(noise(x * 1.4 + seed, tuft * 0.9, seed + 7) - 0.5) * 0.5;
		return [cover, thick];
	};
}

/** The same stroke from a soft brush: one rounded band, feathered, with a trace of its hairs. */
function soft(seed: number): Mark {
	const bow = (value(seed, 4, 5) - 0.5) * 0.3;
	return (x, y0) => {
		const y = y0 + bow * (x * x - 0.3);
		const half = 0.56 * (1 - 0.22 * ramp(0.1, 1, x));
		// A capsule: how far past its middle line a point lies, in half breadths.
		const past = Math.max(Math.abs(x) - (0.86 - half), 0);
		const out = Math.hypot(past, y) / half;
		const hairs = noise(x * 1.6 + seed, y * 13, seed + 31);
		const cover = ramp(1, 0.42, out + (hairs - 0.5) * 0.22);
		return [cover, 0.5 + (hairs - 0.5) * 0.36 - 0.1 * ramp(0.3, 1, out)];
	};
}

/** A dab: short touches of the brush's corner set round a middle, each a little teardrop. */
function dab(seed: number): Mark {
	const touches: number[][] = [];
	const count = 13 + Math.floor(value(seed, 6, 5) * 7);
	for (let k = 0; k < count; k++) {
		const v = (n: number) => value(k, seed, 40 + n);
		// Evenly round the middle by the golden angle, then nudged.
		const far = Math.sqrt((k + 0.5) / count) * 0.66;
		const round = k * 2.39996 + v(0) * 0.9;
		touches.push([
			Math.cos(round) * far,
			Math.sin(round) * far,
			v(1) * Math.PI * 2,
			0.2 + 0.14 * v(2),
			0.3 + 0.5 * v(3),
		]);
	}
	return (x, y) => {
		let cover = 0;
		let thick = 0.5;
		for (const [cx, cy, turn, long, load] of touches) {
			const [c, s] = [Math.cos(turn), Math.sin(turn)];
			const u = ((x - cx) * c + (y - cy) * s) / long;
			if (u < -1 || u > 1) continue;
			// Broad where it was pressed, drawn to a point where it left.
			const wide = long * 0.52 * Math.sqrt(1 - u * u) * (1 - 0.38 * u);
			const out = Math.abs((y - cy) * c - (x - cx) * s) / Math.max(wide, 1e-4);
			const here = ramp(1.04, 0.82, out);
			if (here > cover) {
				cover = here;
				thick = load;
			}
		}
		return [cover, thick];
	};
}

/** A cloud dab: one round touch, its edge lumpy and soft, turned as it was pressed. */
function cloud(seed: number): Mark {
	return (x, y) => {
		const lumps = (noise(x * 2.6 + seed * 9, y * 2.6, seed) - 0.5) * 0.3;
		const fine = (noise(x * 8 + seed, y * 8, seed + 5) - 0.5) * 0.14;
		const out = Math.hypot(x, y * 1.12) + lumps + fine;
		const swirl = noise(x * 2 + y * 3 + seed, y * 9 - x * 2, seed + 9);
		return [ramp(0.86, 0.38, out) * (0.84 + 0.16 * swirl), 0.5 + (swirl - 0.5) * 0.5];
	};
}

/** The sixteen marks, in the texture's order. */
function marks(): Mark[] {
	const out: Mark[] = [];
	const { bristle: b, soft: s, dab: d, cloud: c } = PAINTERLY_BRUSH_KINDS;
	for (let k = 0; k < b[1]; k++) out.push(bristle(101 + k * 17));
	for (let k = 0; k < s[1]; k++) out.push(soft(211 + k * 13));
	for (let k = 0; k < d[1]; k++) out.push(dab(307 + k * 19));
	for (let k = 0; k < c[1]; k++) out.push(cloud(401 + k * 23));
	return out;
}

/** A mark's margin in its cell, so no size of the texture blends one mark into the next. */
const MARGIN = 1.07;

/**
 * The brushes' texture and its smaller sizes, RGBA bytes each: red cover,
 * green thickness. A mark at a time with the page's other work let in
 * between; `atOnce` for a test.
 */
export async function painterlyBrushes(atOnce = false): Promise<Uint8Array[]> {
	const n = PAINTERLY_BRUSH_SIZE;
	const cell = PAINTERLY_BRUSH_CELL;
	const top = new Uint8Array(n * n * 4);
	const rest = () =>
		atOnce ? Promise.resolve() : new Promise<void>((done) => setTimeout(done, 0));
	const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
	for (const [k, mark] of marks().entries()) {
		const [x0, y0] = [
			(k % PAINTERLY_BRUSH_CELLS) * cell,
			Math.floor(k / PAINTERLY_BRUSH_CELLS) * cell,
		];
		for (let j = 0; j < cell; j++)
			for (let i = 0; i < cell; i++) {
				// Four points a texel, so a tuft's edge is not a stair.
				let [cover, thick] = [0, 0];
				for (const [dx, dy] of [
					[0.25, 0.25],
					[0.75, 0.25],
					[0.25, 0.75],
					[0.75, 0.75],
				]) {
					const [a, g] = mark(
						(((i + dx) / cell) * 2 - 1) * MARGIN,
						(((j + dy) / cell) * 2 - 1) * MARGIN,
					);
					cover += a;
					thick += g;
				}
				const at = ((y0 + j) * n + x0 + i) * 4;
				top.set([byte(cover / 4), byte(thick / 4), 0, 255], at);
			}
		await rest();
	}
	const levels = [top];
	for (let size = n; levels.length < PAINTERLY_BRUSH_LEVELS; size >>= 1) {
		const from = levels[levels.length - 1];
		const half = size >> 1;
		const out = new Uint8Array(half * half * 4);
		for (let y = 0; y < half; y++)
			for (let x = 0; x < half; x++)
				for (let c = 0; c < 4; c++) {
					const at = (y * 2 * size + x * 2) * 4 + c;
					out[(y * half + x) * 4 + c] =
						(from[at] + from[at + 4] + from[at + size * 4] + from[at + size * 4 + 4] + 2) >> 2;
				}
		levels.push(out);
	}
	return levels;
}

/** The least of a mark's cover a stroke is ever laid by, with room: painterly.ts lays from 0.42 less a soft edge. */
const LAID_FROM = 0.35;

/**
 * The box each mark's paint lies in within its cell, from 0 to 1 each way:
 * its left, top, right and bottom, a mark after another, from the brushes'
 * texture at its full size (`painterlyBrushes`). A mark fills under half of
 * its cell on average, and a stroke's quad past this box draws nothing.
 */
export function painterlyMarkBoxes(top: Uint8Array): number[][] {
	const [n, cell] = [PAINTERLY_BRUSH_SIZE, PAINTERLY_BRUSH_CELL];
	return Array.from({ length: PAINTERLY_BRUSH_CELLS ** 2 }, (_, k) => {
		const [x0, y0] = [
			(k % PAINTERLY_BRUSH_CELLS) * cell,
			Math.floor(k / PAINTERLY_BRUSH_CELLS) * cell,
		];
		const box = [cell, cell, 0, 0];
		for (let y = 0; y < cell; y++)
			for (let x = 0; x < cell; x++) {
				if (top[((y0 + y) * n + x0 + x) * 4] < LAID_FROM * 255) continue;
				box[0] = Math.min(box[0], x);
				box[1] = Math.min(box[1], y);
				box[2] = Math.max(box[2], x + 1);
				box[3] = Math.max(box[3], y + 1);
			}
		return box.map((v) => v / cell);
	});
}
