/**
 * What is being sculpted, before any of it is made: its shapes, which one is
 * picked, and the steps to undo.
 *
 * A shape is never written into: a change gives another in its place, so a
 * step is the list as it was, the same shapes in it, and what has changed is
 * told by which are others. A change under way (`put`) is no step until it is
 * `commit`ted, and `revert` takes it back.
 *
 * One is kept for each place for as long as the page is open, and in the
 * browser's storage for the next time it is: see `keeping.ts`.
 */

import { StepLine, stepped, steppedAt, undoneSince } from "../../../../app/stepOrder.js";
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
import { carryUses } from "./usedBy.js";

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

/** Shapes as they are kept, whatever window drew them: `opened`, the Models they were taken up from, and which of those each is of, or -1. */
export interface Lot {
	shapes: readonly FlowShape[];
	from: readonly number[];
	opened: readonly { name: string; was: string }[];
	collide: boolean;
	carry: boolean;
	real?: Record<string, string>;
}
/**
 * Shapes that Done put in the place, kept until the place's file has them: its
 * edits are in memory alone. `id`: the step that did it. `undone`: that was
 * undone, and `inFile`: a save wrote them.
 */
export interface Made extends Lot {
	id: string;
	undone: boolean;
	inFile: boolean;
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

	constructor(
		private readonly keep: (sculpture: Sculpture) => void = () => undefined,
		/** The steps of the place it is of, among which its own are. */
		private readonly line = new StepLine(),
	) {
		line.hold((work) => {
			this.on = undoneSince(this.on, work);
		});
	}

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
		carryUses(this.shapes[i], shape);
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
		this.commit(false);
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

	/**
	 * What has changed since the last step, as a step. Answers whether anything
	 * had. `work`: something new is made by it, and not only taken up or put away.
	 */
	commit(work = true): boolean {
		const { last } = this;
		if (last.shapes !== this.shapes) this.settling?.();
		this.last = this.now();
		if (last.shapes === this.shapes) return false;
		this.back.push(stepped(last));
		if (this.back.length > STEPS) this.back.shift();
		this.on = [];
		if (work) this.line.work();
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
		const kept = from.pop();
		if (!kept) return false;
		to.push(stepped(this.last));
		const was = this.last.shapes;
		this.hold(kept);
		this.choose(kept.pick);
		this.pickParts(partsIn(this.picked, kept.at));
		this.last = kept;
		this.keep(this);
		// Those that Done put in the place are not gone.
		this.wentTo?.(was, this.emptied.has(kept.shapes) ? was : kept.shapes);
		return true;
	}
	/** Hears which shapes there were before a step back or on, and which there are now: for what goes with them elsewhere. */
	wentTo: ((was: readonly FlowShape[], now: readonly FlowShape[]) => void) | null = null;

	/** What was put in the place and is not in its file. */
	made: Made[] = [];

	/** Nothing in it, as after Make, which the step `id` of the place was: a step, so that Undo here brings the shapes back. */
	empty(id?: string): void {
		if (id !== undefined && this.shapes.length > 0)
			this.made.push({ ...this.lot(), id, undone: false, inFile: false });
		this.hold({ ...this.last, shapes: [], from: [], opened: [] });
		this.choose(-1);
		this.commit(false);
		this.emptied.set(this.shapes, id ?? "");
	}
	/** Each time it was emptied so, by the shapes there were then: none, and no two the same none. */
	private readonly emptied = new WeakMap<readonly FlowShape[], string>();

	/**
	 * Only the first `count` of its shapes, those after them having been undone
	 * in the place one by one: and so goes a step back from here, a shape each.
	 */
	only(count: number): void {
		const { shapes, from, opened } = this.last;
		const own = this.back.map((one) => one.shapes.length === 0).lastIndexOf(true);
		const none: Kept = { ...this.last, shapes: [], from: [], opened: [], pick: -1, at: WHOLE };
		const upTo = (n: number): Kept =>
			n === 0
				? (this.back[own] ?? none)
				: { ...none, shapes: shapes.slice(0, n), from: from.slice(0, n), opened };
		const at = steppedAt(this.back.at(-1));
		const states = Array.from({ length: count }, (_, n) => stepped({ ...upTo(n) }, at));
		this.back = [...this.back.slice(0, Math.max(0, own)), ...states].slice(-STEPS);
		this.last = upTo(count);
		if (count === 0) this.on = [];
		this.hold(this.last);
		this.choose(-1);
		this.keep(this);
	}

	/** The last step put them in the place, by this name: to undo it, they are taken from there. */
	get placed(): string | null {
		return this.emptied.get(this.last.shapes) ?? null;
	}
	/** Redo would put them there again, by this name. */
	get places(): string | null {
		return this.emptied.get(this.on.at(-1)?.shapes ?? []) ?? null;
	}
	/** Every step of the place that is one of these steps too. */
	get puts(): Set<string> {
		const all = [this.last, ...this.back, ...this.on];
		return new Set(all.flatMap(({ shapes }) => this.emptied.get(shapes) ?? []));
	}

	/** When the step that `which` would take was done, or undone. */
	steppedAt(which: "undo" | "redo"): number {
		this.commit();
		return steppedAt((which === "undo" ? this.back : this.on).at(-1));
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

	private lot(): Lot {
		const { shapes, collide, carry, opened } = this;
		const real = this.realOf(shapes);
		return {
			shapes,
			from: this.from.map((own) => (own ? opened.indexOf(own) : -1)),
			opened: opened.map(({ name, was }) => ({ name, was })),
			collide,
			carry,
			...(real ? { real } : {}),
		};
	}

	/** Something in it is to be there the next time. */
	get keeps(): boolean {
		return this.shapes.length + this.opened.length > 0 || this.made.some(isLoose);
	}

	/** As text, for the browser's storage. */
	written(): string {
		const made = this.made.filter(isLoose);
		return JSON.stringify({
			v: 1,
			...this.lot(),
			...(made.length > 0 ? { made } : {}),
		});
	}

	private has({ real = {} }: Lot): void {
		for (const [name, model] of Object.entries(real)) this.real.set(name, model);
	}

	/** `lots`, kept from another time or by another window, beside what is in it: a step, where there are any. */
	join(lots: readonly Lot[]): void {
		if (lots.length === 0) return;
		const first = this.shapes.length + this.opened.length === 0;
		if (first) {
			this.collide = lots.every(({ collide }) => collide);
			this.carry = lots.every(({ carry }) => carry);
		}
		const steps = this.back.length + this.on.length > 0;
		if (steps) this.commit(false);
		const [shapes, from, opened] = [[...this.shapes], [...this.from], [...this.opened]];
		for (const lot of lots) {
			this.has(lot);
			const [origins, own] = originsOf(lot);
			shapes.push(...lot.shapes);
			from.push(...origins);
			opened.push(...own);
		}
		if (!steps) return this.open(shapes, this.pick, from, opened);
		this.hold({ ...this.last, shapes, from, opened });
		this.commit(false);
	}
}

/** Whether it is in the place, and nowhere else. */
const isLoose = ({ undone, inFile }: Made): boolean => !undone && !inFile;

/** The Models a lot was taken up from are looked for once the place is read: row -1 till then. */
function originsOf(lot: Lot): [(Origin | null)[], Origin[]] {
	const all = lot.opened.map(({ name, was }): Origin | null => {
		const shape = shapeIn(was);
		return shape && { row: -1, stamp: "", name, was, shape };
	});
	return [lot.from.map((i) => all[i] ?? null), all.flatMap((own) => own ?? [])];
}

/** Shapes that cannot be read are left out. */
function readLot(from: Record<string, unknown>): Lot {
	const given = Array.isArray(from.shapes) ? from.shapes : [];
	const own = Array.isArray(from.from) ? from.from : [];
	const kept: number[] = [];
	const shapes = given.flatMap((one, i) => {
		const { shape } = readRecipe(one);
		if (!shape) return [];
		kept.push(Number.isInteger(own[i]) ? own[i] : -1);
		return [shape];
	});
	const opened = (Array.isArray(from.opened) ? from.opened : []).map((one) => ({
		name: typeof one?.name === "string" ? one.name : "Shape",
		was: typeof one?.was === "string" ? one.was : "",
	}));
	const real = Object.entries(from.real ?? {}).filter(
		(one): one is [string, string] => typeof one[1] === "string",
	);
	return {
		shapes,
		from: kept,
		opened,
		collide: from.collide !== false,
		carry: from.carry !== false,
		...(real.length > 0 ? { real: Object.fromEntries(real) } : {}),
	};
}

/** What `Sculpture.written` gave: null where it is no such text. */
export function readLots(text: string): { lot: Lot | null; made: Made[] } {
	let from: Record<string, unknown> | null = null;
	try {
		from = JSON.parse(text);
	} catch {
		// Not one of ours.
	}
	if (typeof from !== "object" || from === null) return { lot: null, made: [] };
	const lot = readLot(from);
	const made = (Array.isArray(from.made) ? from.made : []).flatMap((one): Made[] =>
		typeof one?.id === "string"
			? [{ ...readLot(one), id: one.id, undone: false, inFile: false }]
			: [],
	);
	return { lot, made };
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
