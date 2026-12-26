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
	RINGS_STYLE,
	type RingsShape,
	readRecipe,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { tidyShape } from "../../../../core/flow/transform.js";
import { outwards, type Parts, partsIn, WHOLE } from "./picking.js";
import { between } from "./strokes.js";

export type SculptTool = "draw" | "edit" | "rub";
/** What the handles do; "pick" has none, and its marks still move. */
export type ArrangeMode = "pick" | "move" | "turn" | "size" | "pivot";

/**
 * A shape made before and taken up again: the Model it was made into, by its
 * row in the version `stamp` of the place (-1 where it is gone). What is
 * numbered anew is written here, for every step that has it.
 */
export interface Origin {
	row: number;
	stamp: string;
	readonly name: string;
	/** As it was read from the place, to know it by in another version. */
	readonly was: string;
	/** And as it was put here: still that one, nothing was done to it. */
	readonly shape: FlowShape;
}

interface Kept {
	readonly shapes: readonly FlowShape[];
	/** Which Model each of them is to take the place of; and every one that is taken up. */
	readonly from: readonly (Origin | null)[];
	readonly opened: readonly Origin[];
	readonly pick: number;
	readonly at: Parts;
}

/** The most steps kept. */
const STEPS = 200;

export class Sculpture {
	shapes: readonly FlowShape[] = [];
	from: readonly (Origin | null)[] = [];
	opened: readonly Origin[] = [];
	/** The shape picked, or -1. */
	pick = -1;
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
	/** Every point of a line is out to be moved, and not only those that matter. */
	every = false;
	collide = true;
	/** What lies on a shape goes along as that is changed. */
	carry = true;
	/** The real parts brushes lay, as model files in base64, by what recipes call them (`Tips.real`). */
	readonly real = new Map<string, string>();
	/** Hears that a change under way is about to be a step: `along.ts` has the last of it done. */
	settling: (() => void) | null = null;

	private last: Kept = this.now();
	private back: Kept[] = [];
	private on: Kept[] = [];

	constructor(private readonly keep: (sculpture: Sculpture) => void = () => undefined) {}

	private now(): Kept {
		const { shapes, from, opened, pick, at } = this;
		return { shapes, from, opened, pick, at };
	}

	get picked(): FlowShape | undefined {
		return this.shapes[this.pick];
	}

	/** Something of it is not in the place: a shape there is no Model of yet, one that was changed, or one that is to go. */
	get waits(): boolean {
		const { shapes, from, opened } = this;
		return shapes.some((f, i) => from[i]?.shape !== f) || opened.some((own) => !from.includes(own));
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
		this.from = [...this.from, null];
		this.choose(this.shapes.length - 1);
	}

	/** `f`, made before, taken up again from its Model, and picked. False for one that cannot be. */
	take(f: FlowShape, origin: Omit<Origin, "shape">): boolean {
		const { shape } = readRecipe(f);
		if (!shape) return false;
		const own = { ...origin, shape };
		this.shapes = [...this.shapes, shape];
		this.from = [...this.from, own];
		this.opened = [...this.opened, own];
		this.choose(this.shapes.length - 1);
		return true;
	}

	/** Lets go of those taken up that nothing was done to: they stay as they are in the place. */
	putBack(): void {
		const same = new Set(
			this.from.filter((own, i) => own !== null && own.shape === this.shapes[i]),
		);
		if (same.size === 0) return;
		const kept = this.from.map((own) => !same.has(own));
		const { picked } = this;
		this.shapes = this.shapes.filter((_, i) => kept[i]);
		this.from = this.from.filter((_, i) => kept[i]);
		this.opened = this.opened.filter((own) => !same.has(own));
		this.pick = picked ? this.shapes.indexOf(picked) : -1;
		this.pickParts(partsIn(this.picked, this.at));
		this.commit();
	}

	/** Every Model that a step here has taken up, whichever is the last. */
	get origins(): Set<Origin> {
		return new Set([this.last, ...this.back, ...this.on].flatMap(({ opened }) => opened));
	}

	/** `others` in place of the shape at `i`: under way. */
	swap(i: number, others: readonly FlowShape[]): void {
		const made = others.flatMap((f) => readRecipe(f).shape ?? []);
		// The first of them is what is left of the one that was.
		const own = made.map((_, k) => (k === 0 ? this.from[i] : null));
		this.from = [...this.from.slice(0, i), ...own, ...this.from.slice(i + 1)];
		this.shapes = [...this.shapes.slice(0, i), ...made, ...this.shapes.slice(i + 1)];
		this.choose(-1);
	}

	/** Every shape as the last step had it. */
	get kept(): readonly FlowShape[] {
		return this.last.shapes;
	}
	/** The shape picked as the last step had it: what a change under way is of. */
	get before(): FlowShape | undefined {
		return this.last.pick === this.pick ? this.last.shapes[this.pick] : undefined;
	}

	remove(i = this.pick): void {
		if (!this.shapes[i]) return;
		this.shapes = this.shapes.filter((_, j) => j !== i);
		this.from = this.from.filter((_, j) => j !== i);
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
		if (last.shapes !== this.shapes) this.settling?.();
		this.last = this.now();
		if (last.shapes === this.shapes) return false;
		this.back.push(last);
		if (this.back.length > STEPS) this.back.shift();
		this.on = [];
		this.keep(this);
		return true;
	}

	/** What has changed since the last step, as part of it: a change of mind right after. */
	amend(): void {
		if (this.last.shapes === this.shapes) return;
		this.last = this.now();
		this.on = [];
		this.keep(this);
	}

	/** Back to the last step: what a change under way did is gone. */
	revert(): void {
		this.hold(this.last);
		this.choose(this.last.pick);
		this.pickParts(partsIn(this.picked, this.last.at));
	}

	private hold({ shapes, from, opened }: Kept): void {
		this.shapes = shapes;
		this.from = from;
		this.opened = opened;
	}

	/** One step back, or on. Answers whether there was one. */
	step(which: "undo" | "redo"): boolean {
		this.commit();
		const [from, to] = which === "undo" ? [this.back, this.on] : [this.on, this.back];
		const { placed } = this;
		const kept = from.pop();
		if (!kept) return false;
		to.push(this.last);
		// Not made again but by Make.
		if (placed) this.on = [];
		this.hold(kept);
		this.choose(kept.pick);
		this.pickParts(partsIn(this.picked, kept.at));
		this.last = kept;
		this.keep(this);
		return true;
	}

	/** Nothing in it, as after Make: a step, so that Undo here brings the shapes back. */
	empty(): void {
		this.hold({ ...this.last, shapes: [], from: [], opened: [] });
		this.choose(-1);
		this.commit();
		this.emptied = this.shapes;
	}
	private emptied: readonly FlowShape[] | null = null;
	/** The last step put them in the place: to undo it, they are taken from there. */
	get placed(): boolean {
		return this.last.shapes === this.emptied;
	}

	/** Begins with `shapes`, and no steps. */
	open(
		shapes: readonly FlowShape[],
		pick: number,
		from: readonly (Origin | null)[] = shapes.map(() => null),
		opened: readonly Origin[] = [],
	): void {
		this.hold({ ...this.last, shapes, from, opened });
		this.choose(shapes.length > 0 ? between(pick, -1, shapes.length - 1) : -1);
		this.last = this.now();
		this.back = [];
		this.on = [];
	}

	/** Those of the parts that `shapes` are made of, as a record; undefined for none. */
	realOf(shapes: readonly FlowShape[]): Record<string, string> | undefined {
		const names = shapes.flatMap((f) => (f.type === "path" ? (f.s.tips?.real ?? []) : []));
		const all = [...new Set(names)].flatMap((name) => {
			const model = this.real.get(name);
			return model ? [[name, model] as const] : [];
		});
		return all.length > 0 ? Object.fromEntries(all) : undefined;
	}

	/** As text, for the browser's storage. */
	written(): string {
		const { shapes, pick, collide, carry, opened } = this;
		return JSON.stringify({
			v: 1,
			shapes,
			pick,
			collide,
			...(carry ? {} : { carry }),
			real: this.realOf(shapes),
			...(opened.length > 0
				? {
						opened: opened.map(({ name, was }) => ({ name, was })),
						from: this.from.map((own) => (own ? opened.indexOf(own) : -1)),
					}
				: {}),
		});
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
		// The Models they were taken up from are looked for once the place is read: row -1 till then.
		const opened = (Array.isArray(from.opened) ? from.opened : []).flatMap((one): Origin[] => {
			const shape = shapeIn(one?.was);
			if (!shape || typeof one.name !== "string") return [];
			return [{ row: -1, stamp: "", name: one.name, was: one.was, shape }];
		});
		const own = Array.isArray(from.from) ? from.from : [];
		const origins: (Origin | null)[] = [];
		const shapes = given.flatMap((one, i) => {
			const { shape } = readRecipe(one);
			if (!shape) return [];
			origins.push(opened[own[i]] ?? null);
			return [shape];
		});
		this.collide = from.collide !== false;
		this.carry = from.carry !== false;
		for (const [name, model] of Object.entries(from.real ?? {}))
			if (typeof model === "string") this.real.set(name, model);
		this.open(shapes, typeof from.pick === "number" ? from.pick : 0, origins, opened);
		return given.length - shapes.length;
	}
}

function shapeIn(text: unknown): FlowShape | null {
	try {
		return (typeof text === "string" && readRecipe(JSON.parse(text)).shape) || null;
	} catch {
		return null;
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
			if (sculpture.shapes.length + sculpture.opened.length === 0)
				localStorage.removeItem(nameOf(place));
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
	if (had) return had.waits;
	try {
		return localStorage.getItem(nameOf(place)) !== null;
	} catch {
		return false;
	}
}
