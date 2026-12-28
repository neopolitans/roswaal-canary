/**
 * Tiling what is picked in the 3D view: the recipe as the handles and the
 * bar's numbers change it, its ghosts and handles, and Make.
 *
 * The maths is `core/tiling.ts`'s, the ghosts `tileGhosts.ts`'s and the bar
 * `TileDock.tsx`. The controller makes a session, gives it the pointer while
 * one of its handles is held, and asks it for its handles as it draws its
 * own. Nothing here changes the place: Make hands over the list of moves.
 */

import { asks } from "../../../../app/actions/keys.js";
import { TILE } from "../../../../app/actions/place.js";
import { duplicateTops } from "../../../../app/placeDuplicate.js";
import { padKey, whichKey } from "../../../../app/whichKey.js";
import { isSubclassOf } from "../../../../core/roblox.js";
import {
	firstTile,
	flatAxes,
	isRing,
	neat,
	nudged,
	TILE_INSTANCES,
	type TileAxis,
	type TileBlock,
	type TileField,
	type TileMove,
	type TileRecipe,
	type TileShape,
	tileBends,
	tileBy,
	tileFields,
	tileHalf,
	tileMost,
	tileMoves,
	tileSaid,
	tileSpots,
	tileStep,
	tileTotal,
	tileUp,
	tileWay,
	turnAboutAxis,
	upAxis,
	withAxis,
	withBend,
	withShape,
	withTile,
} from "../../../../core/tiling.js";
import { type PlaceScene, SCENE_STRIDE } from "../../core/scene.js";
import { type GizmoPalette, paletteAxes } from "../../gizmoColours.js";
import type { Cell } from "./alignGrid.js";
import { apply, type Mat3, rowMoved } from "./drag.js";
import { alongAxis, snapStep, toSegment } from "./handleDrag.js";
import type { HandleBuilder } from "./handles.js";
import { screenPoint, type ViewShot } from "./marquee.js";
import { boxPiece, GHOST_TRIANGLES, GhostScene, ghostPiece, pieceTriangles } from "./tileGhosts.js";
import type { ViewRenderer } from "./view.js";

/** What is tiled, read from the place once as it begins. */
export interface TilePiece {
	/** The rows picked, none inside another. */
	items: number[];
	/** Every row in them, theirs too. */
	ids: ReadonlySet<number>;
	name: string;
	/** How many of `ids` are scripts, and how many welds and constraints in it join something outside it. */
	scripts: number;
	joints: number;
}

/** What a session asks of the view it is in. */
export interface TileHost {
	view(): ViewRenderer | null;
	/** The place as the view draws it, without ghosts. */
	scene(): PlaceScene | null;
	/** The box round `items` on the axes chosen, as a scene row; empty for none. */
	box(items: readonly number[], world: boolean): Float32Array;
	world(): boolean;
	snap(): { move: number; rotate: number };
	shot(): ViewShot | null;
	/** Whether a point of the view, in CSS pixels from its corner, is on it with nothing over it. */
	clear(x: number, y: number): boolean;
	eye(): number[];
	/** The way into the view at a point of the page. */
	ray(x: number, y: number): number[];
	gizmoSize(): number;
	/** The colours of the marks over the place. */
	colours(): GizmoPalette;
	meshTriangles(slot: number): number;
	redraw(): void;
	/** Sends it; answers whether it was made. */
	make(moves: TileMove[]): Promise<boolean>;
	/** Over without making anything. */
	cancelled(): void;
}

/** What the bar shows. */
export interface TileState {
	recipe: TileRecipe;
	ring: boolean;
	total: number;
	most: number;
	fields: readonly TileField[];
	/** What it comes to, at length and in short. */
	said: string;
	saidShort: string;
	/** What Make will do that may not be wanted. */
	warnings: readonly string[];
	/** Made, and the place not yet drawn with it. */
	making: boolean;
}

/** A handle: which, and where it is in the world. */
interface TileGrip {
	id: TileHandle;
	/** An arrow's ends; a ball's middle twice. */
	from: number[];
	end: number[];
	/** The way it drags. */
	dir: number[];
	colour: readonly number[];
	/** Smaller: another way the line could go. */
	dim: boolean;
}

export type TileHandle = "n" | "nu" | "nv" | "gap" | "rise" | "turn" | "axis0" | "axis1" | "axis2";

const add = (a: readonly number[], b: readonly number[], k = 1) => a.map((v, i) => v + b[i] * k);

/** A scene row's box as the maths takes it: its axes to a millionth, so square ones are exactly so. */
export function blockOf(row: ArrayLike<number>): TileBlock {
	const fine = (v: number) => Math.round(v * 1e6) / 1e6 || 0;
	const cols = [0, 1, 2].map((a) => [row[a * 3], row[a * 3 + 1], row[a * 3 + 2]]);
	const size = cols.map((c) => Math.hypot(c[0], c[1], c[2]));
	const axes = cols.map((c, a) =>
		size[a] > 1e-6
			? c.map((v) => {
					const one = v / size[a];
					const whole = Math.round(one);
					return Math.abs(one - whole) < 1e-6 ? whole || 0 : one;
				})
			: [0, 1, 2].map((b) => (b === a ? 1 : 0)),
	);
	return { axes, size: size.map(fine), centre: [row[9], row[10], row[11]] };
}

/** An outline as `tilePiece` reads it. */
type Read = Pick<PlaceScene, "gizmos"> & {
	outline: {
		nodes: readonly (readonly [number, string, number, number])[];
		classes: readonly string[];
	};
};

/**
 * `items` as a piece to tile, or why they are not one: each not inside
 * another of them, all in Workspace, few enough to copy once.
 */
export function tilePiece(
	place: Read,
	items: readonly number[],
	rowsUnder: (rows: readonly number[]) => ReadonlySet<number>,
): TilePiece | string {
	const { nodes, classes } = place.outline;
	const classOf = (i: number) => classes[nodes[i][0]];
	const tops = duplicateTops(nodes, classOf, items);
	const inWorkspace = (i: number) => {
		let at = i;
		while (nodes[at][2] >= 0) at = nodes[at][2];
		return at !== i && classOf(at) === "Workspace";
	};
	if (tops.length === 0 || !tops.every(inWorkspace)) return "Only what is in Workspace tiles.";
	const ids = rowsUnder(tops);
	if (tileMost(ids.size) < 2)
		return `It is ${ids.size.toLocaleString("en-GB")} instances. A copy is ${TILE_INSTANCES.toLocaleString("en-GB")} at most.`;
	const last = items.filter((i) => tops.includes(i)).at(-1) ?? tops[0];
	let scripts = 0;
	for (const i of ids) if (isSubclassOf(classOf(i), "LuaSourceContainer")) scripts++;
	const joints = (place.gizmos?.joints ?? []).filter(
		(j) => ids.has(j.id) && j.ties.some((tied) => !ids.has(tied)),
	).length;
	return { items: tops, ids, name: nodes[last][1], scripts, joints };
}

/**
 * The keys while tiling: Enter makes and Esc puts a handle held back, or
 * cancels. Undo, Redo, the Groups and Delete wait, as they would change the place under
 * it. Heard until the returned function.
 */
export function listenTile(session: TileSession): () => void {
	const down = (e: KeyboardEvent) => {
		const target = e.target instanceof Element ? e.target : null;
		if (document.querySelector('[role$="dialog"], [role="menu"], dialog[open]')) return;
		const ours = target?.closest(".tiled") != null;
		const typing = target?.closest("input, textarea, select, [contenteditable]") != null;
		if (typing && !ours) return;
		const edits = (e.ctrlKey || e.metaKey) && ["z", "y", "g", "u", "d"].includes(whichKey(e));
		// The number pad's own, with Num Lock off, is the view's.
		const deletes = (e.key === "Delete" && !padKey(e.code)) || e.key === "Backspace";
		if (asks(e, TILE.cancel)) {
			if (!session.drop()) session.cancel();
		} else if (asks(e, TILE.make)) {
			// A button reached by the keys is what Enter presses.
			if (target?.matches("button:focus-visible")) return;
			// What is being typed is taken first.
			if (typing) (target as HTMLElement).blur();
			if (!e.repeat) void session.make();
		} else if (typing || !(edits || deletes)) return;
		e.preventDefault();
		e.stopImmediatePropagation();
	};
	addEventListener("keydown", down, true);
	return () => removeEventListener("keydown", down, true);
}

const count = (n: number, one: string) =>
	`${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

export class TileSession {
	private recipe!: TileRecipe;
	private block: TileBlock;
	private readonly most: number;
	/** A line's way was chosen, not only begun with. */
	private aimed = false;
	private ghosts: GhostScene | null = null;
	/** The scene the ghosts are in was given to the view. */
	private given = false;
	private queued = false;
	private making = false;
	private over = false;
	private held: {
		id: TileHandle;
		was: TileRecipe;
		origin: number[];
		dir: number[];
		from: number | null;
		/** What one step of a count comes to along `dir`. */
		each: number;
	} | null = null;
	private state: TileState;
	private readonly listeners = new Set<() => void>();

	constructor(
		readonly piece: TilePiece,
		private readonly host: TileHost,
	) {
		this.most = tileMost(piece.ids.size);
		this.block = this.readBlock();
		this.recipe = this.inSight(firstTile(this.block, this.most));
		this.state = this.stateNow();
		this.show();
	}

	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	getState = (): TileState => this.state;

	/**
	 * A first line whose arrow can be taken hold of: the other way, or
	 * shorter, where five that way run off the screen or under a panel. As it
	 * was where none can.
	 */
	private inSight(first: TileRecipe): TileRecipe {
		const shot = this.host.shot();
		if (!shot) return first;
		for (let n = first.n; n >= 2; n--)
			for (const dir of [1, -1] as const) {
				this.recipe = { ...first, n, dir };
				const end = this.grips(this.host.eye()).find((g) => g.id === "n")?.end;
				const at = end && screenPoint(shot, end);
				if (at && this.host.clear(at[0], at[1])) return this.recipe;
			}
		return first;
	}

	private readBlock(): TileBlock {
		return blockOf(this.host.box(this.piece.items, this.host.world()));
	}

	private stateNow(): TileState {
		const { recipe, block, most, piece } = this;
		const total = tileTotal(recipe);
		const warnings: string[] = [];
		if (piece.scripts > 0)
			warnings.push(`${count(piece.scripts * (total - 1), "script")} will be copied`);
		if (piece.joints > 0)
			warnings.push(
				`${count(piece.joints, "joint")} ${piece.joints === 1 ? "reaches" : "reach"} outside: copies will join the same parts`,
			);
		return {
			recipe,
			ring: isRing(recipe),
			total,
			most,
			fields: tileFields(recipe.shape),
			said: tileSaid(recipe, block, false),
			saidShort: tileSaid(recipe, block, true),
			warnings,
			making: this.making,
		};
	}

	/** The recipe changed: the bar now, the ghosts and the handles at the next frame. */
	private become(next: TileRecipe): void {
		if (this.over || this.making) return;
		this.recipe = next;
		this.tell();
		if (this.queued) return;
		this.queued = true;
		requestAnimationFrame(() => {
			this.queued = false;
			if (!this.over) this.show();
		});
	}

	private tell(): void {
		this.state = this.stateNow();
		for (const heard of this.listeners) heard();
	}

	/** The ghosts where the recipe has them, given to the view. */
	private show(): void {
		const view = this.host.view();
		const base = this.host.scene();
		if (!view || !base) return;
		const moves = tileMoves(this.recipe, this.block).slice(1);
		let ghosts = this.ghosts;
		const piece = this.drawnAs(base, moves.length);
		if (!ghosts || ghosts.base !== base || ghosts.room < moves.length || ghosts.piece !== piece) {
			ghosts = new GhostScene(base, piece, GhostScene.roomFor(moves.length, this.most - 1));
			this.ghosts = ghosts;
			this.given = false;
		}
		const scene = ghosts.show(moves);
		// Rows only, as in a drag: the sky's maps and the light grid stay the place's.
		if (!this.given || !view.moveRows?.(scene, ghosts.ids)) view.setScene(scene, true);
		this.given = true;
		this.host.redraw();
	}

	/** One copy as it is drawn: its parts, or past GHOST_TRIANGLES its box. */
	private drawnAs(base: PlaceScene, copies: number): ReturnType<typeof ghostPiece> {
		if (this.parts?.base !== base) {
			const piece = ghostPiece(base, this.piece.ids, this.host.colours().selection);
			this.parts = {
				base,
				piece,
				triangles: pieceTriangles(piece, (slot) => this.host.meshTriangles(slot)),
			};
		}
		if (copies * this.parts.triangles <= GHOST_TRIANGLES && this.parts.piece.length > 0)
			return this.parts.piece;
		this.boxed ??= boxPiece(
			this.host.box(this.piece.items, this.host.world()),
			this.host.colours().selection,
		);
		return this.boxed;
	}
	private parts: {
		base: PlaceScene;
		piece: ReturnType<typeof ghostPiece>;
		triangles: number;
	} | null = null;
	private boxed: ReturnType<typeof ghostPiece> | null = null;

	/** The place was given to the view again, without the ghosts: into it with them. */
	placeDrawn(): void {
		if (this.over || this.making) return;
		this.parts = null;
		this.given = false;
		this.show();
	}

	/** A box round each copy there would be, as scene rows, for its outline; none once it is over. */
	copyBoxes(): Float32Array {
		const box = this.over ? null : this.host.box(this.piece.items, this.host.world());
		if (!box || box.length < SCENE_STRIDE) return new Float32Array();
		const moves = tileMoves(this.recipe, this.block).slice(1);
		const out = new Float32Array(moves.length * SCENE_STRIDE);
		moves.forEach((move, i) => {
			rowMoved(box, 0, out, i * SCENE_STRIDE, move);
		});
		return out;
	}

	/** The colours are others: the copies painted again. */
	recoloured(): void {
		if (this.over || this.making) return;
		this.parts = null;
		this.boxed = null;
		this.show();
	}

	/** The chosen axes are others: the piece's box is another. */
	spaceChanged(): void {
		this.block = this.readBlock();
		this.boxed = null;
		this.ghosts = null;
		// What the recipe's axis was may be up on these.
		const up = upAxis(this.block).axis;
		const { recipe } = this;
		const next =
			recipe.axis === up && (recipe.bend || recipe.shape === "stairs")
				? { ...recipe, axis: flatAxes(this.block)[0] }
				: recipe;
		this.become(withTile(next, this.block, this.most, "gap", next.gap));
	}

	// -- from the bar ----------------------------------------------------------------

	set(field: TileField, value: number): void {
		this.become(withTile(this.recipe, this.block, this.most, field, value));
	}

	nudge(field: TileField, way: 1 | -1): void {
		const by = tileBy(this.recipe, field, this.host.snap());
		this.set(field, nudged(this.recipe[field], by, way));
	}

	shape(shape: TileShape | "ring"): void {
		this.become(withShape(this.recipe, this.block, this.most, shape, this.aimed));
	}

	bend(on: boolean): void {
		this.become(withBend(this.recipe, this.block, on));
	}

	cancel(): void {
		if (this.over || this.making) return;
		this.host.cancelled();
	}

	async make(): Promise<void> {
		if (this.over || this.making) return;
		this.held = null;
		this.making = true;
		this.tell();
		this.host.redraw();
		const made = await this.host
			.make(tileMoves(this.recipe, this.block).slice(1))
			.catch(() => false);
		if (made || this.over) return;
		this.making = false;
		this.tell();
		this.host.redraw();
	}

	/** Each copy's box where it will be, the original's first: Isolate marks them on its grid. */
	cells(): Cell[] {
		const { axes, size, centre } = this.block;
		return tileMoves(this.recipe, this.block).map(({ r, t }) => ({
			centre: add(apply(r as Mat3, centre), t),
			halves: axes.map((axis, a) =>
				apply(
					r as Mat3,
					axis.map((v) => (v * size[a]) / 2),
				),
			),
		}));
	}

	/** No more is drawn or asked for. */
	end(): void {
		this.over = true;
		this.held = null;
		this.ghosts = null;
		this.parts = null;
	}

	// -- the handles -------------------------------------------------------------------

	private grips(eye: readonly number[]): TileGrip[] {
		const { recipe: r, block } = this;
		const out: TileGrip[] = [];
		const size = this.host.gizmoSize();
		const colours = this.host.colours();
		const axes = paletteAxes(colours);
		const unit = (at: readonly number[]) =>
			Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]) * 0.016 * size;
		const arrow = (
			id: TileHandle,
			from: number[],
			dir: number[],
			colour: readonly number[],
			dim = false,
		) => {
			const k = unit(from) * (dim ? 0.7 : 1);
			out.push({
				id,
				from: add(from, dir, k * 0.8),
				end: add(from, dir, k * 9),
				dir,
				colour,
				dim,
			});
		};
		const ball = (id: TileHandle, at: number[], dir: number[]) =>
			out.push({ id, from: at, end: at, dir, colour: colours.first, dim: false });
		const spots = tileSpots(r, block);
		if (r.shape === "grid") {
			const [a, b] = flatAxes(block);
			const across = block.axes[a].map((v) => v * r.du);
			const back = block.axes[b].map((v) => v * r.dv);
			const wide = (r.nu - 1) * tileStep(r, block, a);
			const deep = (r.nv - 1) * tileStep(r, block, b);
			const side = (dir: number[], far: number, axis: TileAxis, other: number[], half: number) =>
				add(add(block.centre, dir, far + block.size[axis] / 2), other, half);
			arrow("nu", side(across, wide, a, back, deep / 2), across, axes[a]);
			arrow("nv", side(back, deep, b, across, wide / 2), back, axes[b]);
			if (r.nu > 1) ball("gap", spots[1].at, across);
			else ball("gap", spots[1].at, back);
			return out;
		}
		const up = tileUp(block);
		const upIs = upAxis(block).axis;
		for (const a of [0, 1, 2] as const) {
			if (a === r.axis || (r.shape === "stairs" && a === upIs)) continue;
			const dir = [...(a === upIs ? up : block.axes[a])];
			// Never further off than this on screen, as Move's arrows.
			const half = Math.min(block.size[a] / 2, unit(block.centre) * 12);
			arrow(`axis${a}`, add(block.centre, dir, half), dir, axes[a], true);
		}
		const last = spots[spots.length - 1].at;
		const way = tileWay(r, block, r.n - 1);
		arrow("n", add(last, way, block.size[r.axis] / 2), way, axes[r.axis]);
		if (tileBends(r, block)) {
			const side = apply(turnAboutAxis(up, 90), way);
			const other = flatAxes(block).find((a) => a !== r.axis)!;
			arrow("turn", add(last, side, block.size[other] / 2), side, colours.second);
		}
		ball("gap", spots[1].at, tileWay(r, block, 0));
		if (r.shape === "stairs")
			arrow("rise", add(spots[1].at, up, block.size[upIs] / 2), up, axes[upIs]);
		return out;
	}

	/** Its handles among the tool's, for a camera at `eye`. */
	draw(built: HandleBuilder, eye: readonly number[], hover?: TileHandle): void {
		if (this.over || this.making) return;
		const size = this.host.gizmoSize();
		for (const g of this.grips(eye)) {
			const at = g.end;
			const k =
				Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]) *
				0.016 *
				size *
				(g.dim ? 0.7 : 1);
			const mine = (this.held?.id ?? hover) === g.id;
			built.state = mine ? "hot" : this.held ? "aside" : "rest";
			const colour = [...(mine && this.held ? this.host.colours().held : g.colour)];
			if (g.from === g.end) {
				built.ball(g.end, k * 2.4, colour);
				continue;
			}
			const neck = add(g.end, g.dir, -k * 2.5);
			built.along("cylinder", g.from, neck, k * 0.36, colour);
			built.along("cone", neck, g.end, k * 1.6, colour);
		}
	}

	/** The handle within `reach` of a point of the view, in CSS pixels from its corner; null for none. */
	at(x: number, y: number, reach: number): TileHandle | null {
		const shot = this.host.shot();
		if (!shot || this.over || this.making) return null;
		let best: TileHandle | null = null;
		let near = reach;
		for (const g of this.grips(this.host.eye())) {
			const a = screenPoint(shot, g.from);
			const b = screenPoint(shot, g.end);
			if (!a || !b) continue;
			// A smaller one gives way where two are as near.
			const d = toSegment([x, y], a, b) + (g.dim ? 3 : 0);
			if (d < near) {
				near = d;
				best = g.id;
			}
		}
		return best;
	}

	/** A press on an arrow let go where it was: the line goes that way, as many as it had. */
	tap(id: TileHandle): void {
		if (!id.startsWith("axis")) return;
		const { n } = this.recipe;
		this.aimed = true;
		this.become({ ...withAxis(this.recipe, this.block, Number(id[4]) as TileAxis), n });
	}

	/** A handle pressed at the page's `x`, `y` is dragged. */
	begin(id: TileHandle, x: number, y: number): void {
		if (this.over || this.making) return;
		const grip = this.grips(this.host.eye()).find((g) => g.id === id);
		if (!grip) return;
		let r = this.recipe;
		let handle = id;
		if (id.startsWith("axis")) {
			r = withAxis(r, this.block, Number(id[4]) as TileAxis);
			handle = "n";
			this.aimed = true;
			this.become(r);
		}
		const { block } = this;
		let { dir } = grip;
		let each = 1;
		if (handle === "n") {
			if (tileBends(r, block)) each = tileHalf(r, block) * 2;
			else {
				// Along the line as its copies go: up with each one, for stairs.
				const rise = r.shape === "stairs" ? r.rise : 0;
				const step = add(
					block.axes[r.axis].map((v) => v * tileStep(r, block, r.axis)),
					tileUp(block),
					rise * r.dir,
				);
				each = Math.hypot(...step);
				dir = step.map((v) => v / each);
			}
		} else if (handle === "nu" || handle === "nv") {
			const a = flatAxes(block)[handle === "nu" ? 0 : 1];
			dir = [...block.axes[a]];
			each = tileStep(r, block, a);
		}
		const origin = grip.end;
		this.held = {
			id: handle,
			was: r,
			origin,
			dir,
			each,
			from: alongAxis(this.host.eye(), this.host.ray(x, y), origin, dir),
		};
		this.tell();
		this.host.redraw();
	}

	/** The handle held follows the pointer. */
	dragTo(x: number, y: number): void {
		const held = this.held;
		if (!held) return;
		const now = alongAxis(this.host.eye(), this.host.ray(x, y), held.origin, held.dir);
		if (now === null) return;
		held.from ??= now;
		const moved = now - held.from;
		const { was, id, each } = held;
		const { block, most } = this;
		const { move } = this.host.snap();
		const studs = (v: number) => (move > 0 ? snapStep(v, move) : Math.round(v * 10) / 10);
		switch (id) {
			case "n": {
				if (tileBends(was, block)) {
					this.set("n", Math.max(2, Math.round(was.n + moved / each)));
					return;
				}
				const to = Math.round((was.n - 1) * was.dir + moved / each);
				const dir = to === 0 ? was.dir : to < 0 ? -1 : 1;
				this.become(withTile({ ...was, dir }, block, most, "n", Math.abs(to) + 1));
				return;
			}
			case "nu":
			case "nv": {
				const way = id === "nu" ? "du" : "dv";
				const to = Math.round((was[id] - 1) * was[way] + moved / each);
				const dir = to === 0 ? was[way] : to < 0 ? -1 : 1;
				this.become(withTile({ ...was, [way]: dir }, block, most, id, Math.abs(to) + 1));
				return;
			}
			case "gap":
			case "rise":
				this.set(id, studs(was[id] + moved));
				return;
			case "turn": {
				// The end of the line goes about as far as the pointer.
				const reach = tileStep(was, block, was.axis) * Math.max(1, (was.n - 1) ** 2 / 2);
				const by = tileBy(was, "turn", this.host.snap());
				const turn = was.turn + (moved / reach) * (180 / Math.PI);
				this.set("turn", neat(Math.round(turn / by) * by) || by * Math.sign(was.turn));
			}
		}
	}

	/** The handle let go: it stays where it was brought. */
	release(): void {
		if (!this.held) return;
		this.held = null;
		this.tell();
		this.host.redraw();
	}

	/** The handle put back where it was taken. */
	drop(): boolean {
		if (!this.held) return false;
		const { was } = this.held;
		this.held = null;
		this.become(was);
		return true;
	}
}
