/**
 * What is being sculpted, before any of it is made: its shapes, which one is
 * picked, and the steps to undo.
 *
 * A shape is never written into: a change gives another in its place, so a
 * step is the list as it was, the same shapes in it, and what has changed is
 * told by which are others. A change under way (`put`) is no step until it is
 * `commit`ted, and `revert` takes it back.
 *
 * One is kept for each place for as long as the page is open, so shutting the
 * dock or another tab loses nothing, and in the browser's storage for the
 * next time the page is.
 */

import { met } from "../../../../core/flow/along.js";
import {
	type FlowShape,
	PATH_STYLE,
	type PathStyle,
	RINGS_STYLE,
	type RingsShape,
	readRecipe,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { tidyShape } from "../../../../core/flow/transform.js";
import { outwards, type Parts, partsIn, WHOLE } from "./picking.js";
import { between } from "./strokes.js";

export type SculptTool = "draw" | "edit" | "rub";
export type ArrangeMode = "move" | "turn" | "size" | "pivot";

interface Kept {
	readonly shapes: readonly FlowShape[];
	readonly pick: number;
	readonly at: Parts;
}

/** The most steps kept. */
const STEPS = 200;

export class Sculpture {
	shapes: readonly FlowShape[] = [];
	/** The shape picked, or -1. */
	pick = -1;
	/** What the next path looks like while no path is picked. */
	style: PathStyle = { ...PATH_STYLE };
	tool: SculptTool = "draw";
	mode: ArrangeMode = "move";
	/** What of the shape is picked, and where its handles were put: in the shape's own space, null at its middle. */
	at: Parts = WHOLE;
	spot: Vec | null = null;
	/** A tap adds to what is picked. */
	several = false;
	/** What is within `reach` studs of what is picked follows it. */
	softly = false;
	reach = 5;
	collide = true;

	private last: Kept = { shapes: this.shapes, pick: this.pick, at: this.at };
	private back: Kept[] = [];
	private on: Kept[] = [];

	constructor(private readonly keep: (sculpture: Sculpture) => void = () => undefined) {}

	get picked(): FlowShape | undefined {
		return this.shapes[this.pick];
	}

	/** What a line drawn now looks like: as the path picked. */
	get styleNow(): PathStyle {
		const f = this.picked;
		return f?.type === "path" ? f.s : this.style;
	}

	get canUndo(): boolean {
		return this.back.length > 0;
	}
	get canRedo(): boolean {
		return this.on.length > 0;
	}

	/**
	 * `f` in place of the shape at `i`: a change under way. Its numbers are
	 * rounded as they are made from. False, with nothing changed, for one that
	 * could not be made.
	 */
	put(f: FlowShape, i = this.pick): boolean {
		const { shape } = readRecipe(f);
		if (!shape || !this.shapes[i]) return false;
		const next = [...this.shapes];
		next[i] = shape;
		this.shapes = next;
		if (i === this.pick) this.at = partsIn(shape, this.at);
		return true;
	}

	/** `f` after the others, and picked. */
	add(f: FlowShape): void {
		this.shapes = [...this.shapes, tidyShape(f)];
		this.choose(this.shapes.length - 1);
	}

	/** `others` in place of the shape at `i`: under way. */
	swap(i: number, others: readonly FlowShape[]): void {
		const made = others.flatMap((f) => readRecipe(f).shape ?? []);
		this.shapes = [...this.shapes.slice(0, i), ...made, ...this.shapes.slice(i + 1)];
		this.choose(-1);
	}

	/** The shape picked as the last step had it: what a change under way is of. */
	get before(): FlowShape | undefined {
		return this.last.pick === this.pick ? this.last.shapes[this.pick] : undefined;
	}

	remove(i = this.pick): void {
		if (!this.shapes[i]) return;
		this.shapes = this.shapes.filter((_, j) => j !== i);
		this.choose(Math.min(this.pick, this.shapes.length - 1));
	}

	choose(i: number): void {
		if (i === this.pick) return;
		this.pick = i;
		this.pickParts(WHOLE);
	}

	/** Other parts of the shape picked. */
	pickParts(at: Parts): void {
		const same = (a: readonly number[], b: readonly number[]) =>
			a.length === b.length && a.every((v, i) => v === b[i]);
		if (same(at.parts, this.at.parts) && same(at.dots, this.at.dots)) return;
		this.at = at;
		this.spot = null;
	}

	/** A step out: from a part to its shape, and from that to none. */
	pickOut(): void {
		const next = outwards(this.at);
		if (next) this.pickParts(next);
		else this.choose(-1);
	}

	/** What has changed since the last step, as a step. Answers whether anything had. */
	commit(): boolean {
		const { last } = this;
		const { shapes, pick, at } = this;
		const f = this.picked;
		if (f?.type === "path") this.style = f.s;
		this.last = { shapes, pick, at };
		if (last.shapes === shapes) return false;
		this.back.push(last);
		if (this.back.length > STEPS) this.back.shift();
		this.on = [];
		this.keep(this);
		return true;
	}

	/** Back to the last step: what a change under way did is gone. */
	revert(): void {
		this.shapes = this.last.shapes;
		this.choose(this.last.pick);
		this.pickParts(partsIn(this.picked, this.last.at));
	}

	/** One step back, or on. Answers whether there was one. */
	step(which: "undo" | "redo"): boolean {
		this.commit();
		const [from, to] = which === "undo" ? [this.back, this.on] : [this.on, this.back];
		const kept = from.pop();
		if (!kept) return false;
		to.push(this.last);
		this.shapes = kept.shapes;
		this.choose(kept.pick);
		this.pickParts(partsIn(this.picked, kept.at));
		this.last = kept;
		this.keep(this);
		return true;
	}

	/** Nothing in it, as after Make: a step, so that Undo here brings the shapes back. */
	empty(): void {
		this.shapes = [];
		this.choose(-1);
		this.commit();
	}

	/** Begins with `shapes`, and no steps. */
	open(shapes: readonly FlowShape[], pick: number): void {
		this.shapes = shapes;
		this.choose(shapes.length > 0 ? between(pick, 0, shapes.length - 1) : -1);
		this.last = { shapes: this.shapes, pick: this.pick, at: this.at };
		this.back = [];
		this.on = [];
		const f = this.picked;
		if (f?.type === "path") this.style = f.s;
	}

	/** As text, for the browser's storage. */
	written(): string {
		const { shapes, pick, style, collide } = this;
		return JSON.stringify({ v: 1, shapes, pick, style, collide });
	}

	/** Begins with what `written` gave: shapes that cannot be read are left out, and their number answered. */
	read(text: string): number {
		let from: Record<string, unknown>;
		try {
			from = JSON.parse(text);
		} catch {
			return 0;
		}
		if (typeof from !== "object" || from === null) return 0;
		const given = Array.isArray(from.shapes) ? from.shapes : [];
		const shapes = given.flatMap((one) => readRecipe(one).shape ?? []);
		this.collide = from.collide !== false;
		// A style is read as the style of the shortest path there is.
		const styled = readRecipe({
			type: "path",
			pts: [{ p: [0, 0, 0] }, { p: [1, 0, 0] }],
			s: from.style ?? {},
		}).shape;
		if (styled?.type === "path") this.style = styled.s;
		this.open(shapes, typeof from.pick === "number" ? from.pick : 0);
		return given.length - shapes.length;
	}
}

/** Three rings round `at`, their foot there: what Rings begins with. `size` 1 is 8 studs tall. */
export function firstRings(at: readonly number[], size: number): RingsShape {
	const ring = (y: number, r: number) => ({
		y: y * size,
		rx: r * size,
		rz: r * 0.9 * size,
		x: 0,
		z: 0,
	});
	return {
		type: "rings",
		rings: [ring(8, 1.4), ring(5, 2.6), ring(0, 4)],
		s: {
			...RINGS_STYLE,
			rows: 7,
			thick: RINGS_STYLE.thick * size,
			c1: "#e8b36a",
			c2: "#a8483f",
		},
		o: [at[0], at[1], at[2]],
	};
}

/** The colours along a shape as an editor has them: at least two, round a loop the last as the first. */
export function stopsOf(f: FlowShape): { t: number; c: string }[] {
	if (f.type === "blocks") return [];
	const { colours, c1, c2 } = f.s;
	const loop = f.type === "path" && !!f.closed;
	if (colours && colours.length > 1) return loop ? met(colours) : [...colours];
	return loop
		? [
				{ t: 0, c: c1 },
				{ t: 0.5, c: c2 },
				{ t: 1, c: c1 },
			]
		: [
				{ t: 0, c: c1 },
				{ t: 1, c: c2 },
			];
}

// -- kept by place -------------------------------------------------------------------

const KEY = "roswaal.shapes";
const open = new Map<string, Sculpture>();
/** Set where the storage refused: said once. */
let refused: (() => void) | null = null;
export function onKeepRefused(heard: (() => void) | null): void {
	refused = heard;
}

const nameOf = (place: string) => `${KEY}:${place}`;

/** Written a moment after the last change, and at once as the page goes. */
const waiting = new Map<string, Sculpture>();
let timer: ReturnType<typeof setTimeout> | undefined;
export function writeKept(): void {
	clearTimeout(timer);
	timer = undefined;
	for (const [place, sculpture] of waiting)
		try {
			if (sculpture.shapes.length === 0) localStorage.removeItem(nameOf(place));
			else localStorage.setItem(nameOf(place), sculpture.written());
		} catch {
			refused?.();
		}
	waiting.clear();
}

/** The sculpture of `place`, which is the project and the file: the one open, else the one stored. */
export function sculptureOf(place: string): Sculpture {
	const had = open.get(place);
	if (had) return had;
	const made = new Sculpture((sculpture) => {
		waiting.set(place, sculpture);
		timer ??= setTimeout(writeKept, 400);
	});
	try {
		const text = localStorage.getItem(nameOf(place));
		if (text) made.read(text);
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
	open.set(place, made);
	return made;
}

/** Whether `place` has shapes not made yet, without reading them. */
export function hasSculpture(place: string): boolean {
	const had = open.get(place);
	if (had) return had.shapes.length > 0;
	try {
		return localStorage.getItem(nameOf(place)) !== null;
	} catch {
		return false;
	}
}
