/**
 * Tiled duplicates: where each copy of a piece goes, as a line, a grid or
 * stairs, with a gap between them and a turn a copy.
 *
 * A piece is a box: how far it reaches along each of the chosen axes, its own
 * or the world's, and its middle. Each place is a rigid move of the world, so
 * everything in the piece goes with it, a Model's pivot too. The view draws
 * the copies from the same list the place is written from.
 *
 * The up axis is the chosen axis nearest straight up, not always Y: a part
 * modelled on its side has another. Stairs rise along it, turns are about it,
 * and the other two are the ones a grid goes along.
 */

/** Copies at most, the original included. */
export const TILE_MOST = 500;
/** Instances made at most. */
export const TILE_INSTANCES = 2000;
/** The most a copy turns from the last: in a bend, and on the spot. */
const BEND_MOST = 120;
const TURN_MOST = 360;
/** The least a copy goes from the last, in studs: a gap below 0 overlaps them. */
const LEAST_STEP = 0.1;

export type TileShape = "line" | "grid" | "stairs";
/** 0 X, 1 Y, 2 Z, of the chosen axes. */
export type TileAxis = 0 | 1 | 2;
type V = readonly number[];

/** A rigid move of the world: each point `x` to `r x + t`, `r` row-major. */
export interface TileMove {
	r: number[];
	t: number[];
}

/** The piece: its box along the chosen axes. */
export interface TileBlock {
	/** The axes, each one stud long and square to the others. */
	axes: V[];
	/** How far it reaches along each. */
	size: V;
	centre: V;
}

export interface TileRecipe {
	shape: TileShape;
	/** A line's and stairs' count, with the original. */
	n: number;
	/** The axis they go along, and which way. */
	axis: TileAxis;
	dir: 1 | -1;
	/** A grid's counts along its two axes, and which way each goes. */
	nu: number;
	nv: number;
	du: 1 | -1;
	dv: 1 | -1;
	/** Between two copies, in studs: 0, touching. */
	gap: number;
	/** Up each time, for stairs. */
	rise: number;
	/** Degrees a copy: on the spot, or with `bend` the whole line turning. */
	turn: number;
	bend: boolean;
	/** The bend goes all the way round, whatever the count. */
	closed: boolean;
}

/** The numbers a recipe has, by the names the fields go by. */
export type TileField = "n" | "nu" | "nv" | "gap" | "rise" | "turn";

const rad = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** To a hundredth, and never -0. */
export const neat = (v: number): number => Math.round(v * 100) / 100 || 0;
const add = (a: V, b: V, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mulV = (m: V, v: V) =>
	[0, 1, 2].map((i) => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]);

/** The axis nearest straight up, and which way along it that is; Y where two are as near. */
export function upAxis(block: TileBlock): { axis: TileAxis; sign: 1 | -1 } {
	let axis: TileAxis = 1;
	for (const a of [0, 2] as const)
		if (Math.abs(block.axes[a][1]) > Math.abs(block.axes[axis][1]) + 1e-6) axis = a;
	return { axis, sign: block.axes[axis][1] < 0 ? -1 : 1 };
}

const upOf = (block: TileBlock): number[] => {
	const { axis, sign } = upAxis(block);
	return block.axes[axis].map((v) => v * sign);
};

/** The two axes that are not up, in order: a grid's. */
export function flatAxes(block: TileBlock): [TileAxis, TileAxis] {
	const up = upAxis(block).axis;
	return up === 0 ? [1, 2] : up === 1 ? [0, 2] : [0, 1];
}

const otherFlat = (block: TileBlock, axis: TileAxis): TileAxis => {
	const [u, v] = flatAxes(block);
	return axis === u ? v : u;
};

/** A turn of `degrees` about the unit `axis`, right-handed; exact at every quarter. */
export function turnAboutAxis(axis: V, degrees: number): number[] {
	const quarter = degrees / 90;
	const whole = Number.isInteger(quarter) ? ((quarter % 4) + 4) % 4 : -1;
	const c = whole >= 0 ? [1, 0, -1, 0][whole] : Math.cos(degrees * rad);
	const s = whole >= 0 ? [0, 1, 0, -1][whole] : Math.sin(degrees * rad);
	const k = 1 - c;
	const [x, y, z] = axis;
	return [
		c + x * x * k,
		x * y * k - z * s,
		x * z * k + y * s,
		y * x * k + z * s,
		c + y * y * k,
		y * z * k - x * s,
		z * x * k - y * s,
		z * y * k + x * s,
		c + z * z * k,
	].map((v) => v || 0);
}

/** The fields a shape has. */
export function tileFields(shape: TileShape): TileField[] {
	return shape === "grid"
		? ["nu", "nv", "gap"]
		: shape === "stairs"
			? ["n", "gap", "rise", "turn"]
			: ["n", "gap", "turn"];
}

/** The most copies of a piece of `instances`, the original included. */
export function tileMost(instances: number): number {
	return Math.min(TILE_MOST, Math.floor(TILE_INSTANCES / Math.max(1, instances)) + 1);
}

/** What tiling opens with: a line of five, touching. */
export function firstTile(block: TileBlock, most: number): TileRecipe {
	return {
		shape: "line",
		n: clamp(5, 2, Math.max(2, most)),
		axis: flatAxes(block)[0],
		dir: 1,
		nu: Math.min(4, Math.max(2, Math.floor(most / 2))),
		nv: Math.max(1, Math.min(3, Math.floor(most / 4))),
		du: 1,
		dv: 1,
		gap: 0,
		rise: 0,
		turn: 0,
		bend: false,
		closed: false,
	};
}

export const tileTotal = (r: TileRecipe): number => (r.shape === "grid" ? r.nu * r.nv : r.n);

/** From one to the next along `axis`, in studs. */
export const tileStep = (r: TileRecipe, block: TileBlock, axis: TileAxis): number =>
	block.size[axis] + r.gap;

/** Whether the line curves. */
export function tileBends(r: TileRecipe, block: TileBlock): boolean {
	return r.bend && r.shape !== "grid" && r.axis !== upAxis(block).axis && r.turn !== 0;
}

/** Whether it is the Ring: a line that closes. */
export const isRing = (r: TileRecipe): boolean => r.closed && r.shape === "line";

/**
 * Half of one copy's way to the next. In a bend the near corners of two meet,
 * so nothing overlaps on the inside of it.
 */
export function tileHalf(r: TileRecipe, block: TileBlock): number {
	const step = tileStep(r, block, r.axis) / 2;
	if (!tileBends(r, block)) return step;
	const across = block.size[otherFlat(block, r.axis)];
	return step + (across / 2) * Math.tan((Math.abs(r.turn) * rad) / 2);
}

/** A bend's radius, to the middles of its copies. */
export const tileRadius = (r: TileRecipe, block: TileBlock): number =>
	tileHalf(r, block) / Math.tan((Math.abs(r.turn) * rad) / 2);

/** Which way the line runs at copy `i`. */
export function tileWay(r: TileRecipe, block: TileBlock, i: number): number[] {
	const way = block.axes[r.axis].map((v) => v * r.dir);
	return tileBends(r, block) ? mulV(turnAboutAxis(upOf(block), i * r.turn), way) : way;
}

/** The up the copies rise along and turn about. */
export const tileUp = upOf;

/** Each copy's middle and its turn in degrees, the original first. */
export function tileSpots(r: TileRecipe, block: TileBlock): { at: number[]; turn: number }[] {
	const out: { at: number[]; turn: number }[] = [];
	if (r.shape === "grid") {
		const [a, b] = flatAxes(block);
		const u = r.du * tileStep(r, block, a);
		const v = r.dv * tileStep(r, block, b);
		for (let j = 0; j < r.nv; j++)
			for (let i = 0; i < r.nu; i++)
				out.push({
					at: add(add(block.centre, block.axes[a], i * u), block.axes[b], j * v),
					turn: 0,
				});
		return out;
	}
	const up = upOf(block);
	const rise = r.shape === "stairs" ? r.rise : 0;
	const half = tileHalf(r, block);
	const bends = tileBends(r, block);
	let p = [...block.centre];
	for (let i = 0; i < r.n; i++) {
		// Straight, from the original each time: no sum of steps to drift.
		const flat = bends ? p : add(block.centre, block.axes[r.axis], i * r.dir * half * 2);
		out.push({ at: add(flat, up, i * rise), turn: i * r.turn });
		if (bends) p = add(add(p, tileWay(r, block, i), half), tileWay(r, block, i + 1), half);
	}
	return out;
}

/** The world's move that puts the piece at each of its places, the original's (none) first. */
export function tileMoves(r: TileRecipe, block: TileBlock): TileMove[] {
	const up = upOf(block);
	return tileSpots(r, block).map(({ at, turn }) => {
		const m = turnAboutAxis(up, turn);
		return { r: m, t: add(at, mulV(m, block.centre), -1) };
	});
}

// -- changing one ----------------------------------------------------------------

/** A ring's turn follows its count. */
const settled = (r: TileRecipe): TileRecipe =>
	r.closed ? { ...r, turn: ((r.turn < 0 ? -1 : 1) * 360) / r.n } : r;

/** `r` with one number set, kept to what it may be. */
export function withTile(
	r: TileRecipe,
	block: TileBlock,
	most: number,
	field: TileField,
	value: number,
): TileRecipe {
	if (!Number.isFinite(value)) return r;
	switch (field) {
		case "n":
			return settled({ ...r, n: clamp(Math.round(value), r.closed ? 3 : 2, most) });
		case "nu":
		case "nv": {
			const other = field === "nu" ? r.nv : r.nu;
			const count = clamp(Math.round(value), 1, Math.floor(most / other));
			return { ...r, [field]: count * other < 2 ? 2 : count };
		}
		case "gap": {
			const least =
				r.shape === "grid"
					? Math.min(...flatAxes(block).map((a) => block.size[a]))
					: block.size[r.axis];
			return { ...r, gap: neat(clamp(value, LEAST_STEP - least, 200)) };
		}
		case "rise":
			return { ...r, rise: neat(clamp(value, -100, 100)) };
		case "turn": {
			const far = r.bend ? BEND_MOST : TURN_MOST;
			return { ...r, closed: false, turn: neat(clamp(value, -far, far)) };
		}
	}
}

/** `r` along another axis, as pressing that axis's arrow starts it. */
export function withAxis(r: TileRecipe, block: TileBlock, axis: TileAxis): TileRecipe {
	const up = upAxis(block).axis === axis;
	return {
		...r,
		axis,
		dir: 1,
		n: 2,
		gap: Math.max(r.gap, neat(LEAST_STEP - block.size[axis])),
		closed: false,
		bend: r.bend && !up,
		turn: r.closed ? 0 : r.turn,
	};
}

/** `r` as another shape. Stairs go along the piece's short side, a step's own way, from a line not yet aimed. */
export function withShape(
	r: TileRecipe,
	block: TileBlock,
	most: number,
	shape: TileShape | "ring",
	aimed: boolean,
): TileRecipe {
	const up = upAxis(block);
	const flat = flatAxes(block);
	const ring = isRing(r);
	const axis = r.axis === up.axis ? flat[0] : r.axis;
	if (shape === "ring")
		return settled({
			...r,
			shape: "line",
			axis,
			bend: true,
			closed: true,
			n: clamp(Math.max(r.n, 8), 3, most),
		});
	if (shape === "stairs")
		return {
			...r,
			shape,
			axis: aimed || ring ? axis : block.size[flat[1]] < block.size[flat[0]] ? flat[1] : flat[0],
			rise: r.rise || neat(block.size[up.axis]),
		};
	return {
		...r,
		shape,
		closed: false,
		turn: 0,
		...(shape === "grid" ? { nu: Math.min(r.nu, Math.max(1, Math.floor(most / r.nv))) } : {}),
	};
}

/** Turn on the spot, or bend. A line going up has no bend: it goes along instead. */
export function withBend(r: TileRecipe, block: TileBlock, on: boolean): TileRecipe {
	if (!on) return { ...r, bend: false, closed: false, turn: neat(r.turn) };
	const flat = flatAxes(block);
	return {
		...r,
		bend: true,
		axis: r.axis === upAxis(block).axis ? flat[0] : r.axis,
		turn: clamp(r.turn || 15, -BEND_MOST, BEND_MOST),
	};
}

/** What a press of a field's plus or minus goes by. */
export function tileBy(
	r: TileRecipe,
	field: TileField,
	snap: { move: number; rotate: number },
): number {
	if (field === "n" || field === "nu" || field === "nv") return 1;
	if (field === "turn") return snap.rotate > 0 ? (r.bend ? 5 : snap.rotate) : 1;
	return snap.move > 0 ? snap.move : 0.1;
}

/** One press of plus or minus: to the next whole step from where it is. */
export function nudged(value: number, by: number, way: 1 | -1): number {
	const steps = value / by;
	const near = Math.round(steps);
	if (Math.abs(steps - near) < 1e-6) return neat((near + way) * by);
	return neat((way > 0 ? Math.ceil(steps) : Math.floor(steps)) * by);
}

/** What the shape comes to, in words: how far apart, how long, how far round. */
export function tileSaid(r: TileRecipe, block: TileBlock, short: boolean): string {
	if (r.shape === "grid") {
		const [a, b] = flatAxes(block);
		return `${neat(r.nu * tileStep(r, block, a) - r.gap)} × ${neat(r.nv * tileStep(r, block, b) - r.gap)} studs`;
	}
	const step = tileStep(r, block, r.axis);
	const long = neat((r.n - 1) * step + block.size[r.axis]);
	let said: string;
	if (tileBends(r, block)) {
		const all = Math.abs(r.turn) * r.n;
		const round =
			Math.abs(all - 360) < 0.01
				? "a full circle"
				: all > 360 && !(r.shape === "stairs" && r.rise)
					? "past a full circle"
					: `${neat(Math.abs(r.turn) * (r.n - 1))}° round`;
		said = `${neat(tileRadius(r, block))} studs radius, ${round}`;
	} else
		said = short
			? `${long} studs long`
			: `${neat(step)} studs from one to the next, ${long} in all`;
	return r.shape === "stairs" ? `${said}, ${neat(r.rise * (r.n - 1))} up` : said;
}
