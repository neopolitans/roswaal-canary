/**
 * The brush in hand, and those there are to take: Roswaal's own
 * (`core/flow/brushes.ts`), and a person's, kept in this browser as a brush
 * file. What a person changes of one stays with it until it is put back or
 * saved, so that taking another loses nothing; so do the size each was last
 * drawn at, the ones used last and the favourites.
 *
 * Nothing here knows of a page but for the storage it is given.
 */

import { type Brush, sizedStyle } from "../../../../core/flow/brush.js";
import { OWN_WATER } from "../../../../core/flow/brushes/waves.js";
import { OWN_BRUSHES } from "../../../../core/flow/brushes.js";
import {
	type AnyBrush,
	BRUSH_LIMITS,
	type BrushSet,
	idFrom,
	NEW_BRUSH,
	plainText,
	readBrushes,
	writeBrushes,
} from "../../../../core/flow/brushFile.js";
import type { PathStyle } from "../../../../core/flow/recipe.js";
import { between, widest } from "./strokes.js";
import { waterSize, waterSized } from "./water.js";

type Store = Pick<Storage, "getItem" | "setItem">;

const KEPT = "roswaal.shapes.brushes";
const HAND = "roswaal.shapes.hand";
/** The brush there is before one is chosen. */
const FIRST = "silk";
/** Brushes remembered as used, the last first. */
const RECENT = 12;
/** How far a brush is sized from what it is itself. */
const SIZES = [0.01, 100] as const;

/** Whether lines are drawn with it, and not water. */
export const isLine = (brush: AnyBrush): brush is Brush => !brush.kind;
/** Sets that are parts of a larger one, by their names: the library shows them under that. */
const WITHIN: Readonly<Record<string, string>> = { "Waves and Falls": "Water", Flowing: "Water" };
/** What a set is called among the parts of one that has its own name. */
const AS_PART: Readonly<Record<string, string>> = { Water: "Flowing" };
export const OWN_SETS: readonly {
	name: string;
	/** The larger set it is a part of. */
	within?: string;
	/** Words they are found by. */
	tags: readonly string[];
	brushes: readonly AnyBrush[];
}[] = OWN_BRUSHES.flatMap((set) => (set.name === "Water" ? [OWN_WATER, set] : [set])).map(
	({ name: own = "", tags = [], brushes }) => {
		const name = AS_PART[own] ?? own;
		const within = WITHIN[name];
		return { name, ...(within ? { within, tags: [...tags, within] } : { tags }), brushes };
	},
);
const OWN: ReadonlyMap<string, AnyBrush> = new Map(
	OWN_SETS.flatMap(({ brushes }) => brushes.map((one) => [one.id, one])),
);

/** The set of a person's own. */
export const MINE = "Mine";

interface Size {
	width: number;
	thick: number;
}
const ONE: Size = { width: 1, thick: 1 };

const words = (v: unknown): string[] =>
	Array.isArray(v) ? v.filter((one) => typeof one === "string") : [];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export class BrushHand {
	/** The one in hand, as it has been changed. */
	brush: AnyBrush;
	private kept: AnyBrush[] = [];
	/** Of a kind this Roswaal does not know: written back with the others. */
	private others: BrushSet["others"];
	private edits = new Map<string, AnyBrush>();
	private sizes = new Map<string, Size>();
	private usedLast: string[] = [];
	private likes: string[] = [];
	private timer: ReturnType<typeof setTimeout> | undefined;

	/** `refused`: the storage would not keep them. */
	constructor(
		private readonly store: Store | null,
		private readonly refused: () => void = () => undefined,
	) {
		let id = FIRST;
		try {
			const file = store?.getItem(KEPT);
			const { set } = file ? readBrushes(file) : {};
			this.kept = set?.brushes ?? [];
			this.others = set?.others;
			const from = JSON.parse(store?.getItem(HAND) ?? "null") ?? {};
			if (typeof from.id === "string") id = from.id;
			this.usedLast = words(from.recent);
			this.likes = words(from.liked);
			for (const text of words(from.edits)) {
				const [one] = readBrushes(text).set?.brushes ?? [];
				if (one) this.edits.set(one.id, one);
			}
			for (const [of, one] of Object.entries<Partial<Size>>(from.sizes ?? {})) {
				const [width, thick] = [Number(one?.width), Number(one?.thick)];
				if (width > 0 && thick > 0) this.sizes.set(of, sizeIn({ width, thick }));
			}
		} catch {
			// Storage that refuses, or something else's: as they start.
		}
		this.brush = this.edits.get(id) ?? this.saved(id) ?? (OWN.get(FIRST) as AnyBrush);
	}

	// -- those there are ------------------------------------------------------------------------

	/** A person's own come first: one of Roswaal's saved over is theirs. */
	saved(id: string): AnyBrush | undefined {
		return this.mine.find((one) => one.id === id) ?? OWN.get(id);
	}
	get mine(): readonly AnyBrush[] {
		return this.kept;
	}

	/** Every set there is, and a person's own last. */
	get sets(): readonly { name: string; within?: string; brushes: readonly AnyBrush[] }[] {
		return [
			...OWN_SETS.map(({ brushes, ...set }) => ({
				...set,
				brushes: this.those(brushes.map(({ id }) => id)),
			})),
			...(this.mine.length > 0 ? [{ name: MINE, brushes: this.mine }] : []),
		];
	}
	/** The brushes used last, the last first; and the favourites. */
	get recent(): readonly AnyBrush[] {
		return this.those(this.usedLast);
	}
	get liked(): readonly AnyBrush[] {
		return this.those(this.likes);
	}
	private those(ids: readonly string[]): AnyBrush[] {
		return ids.flatMap((id) => this.saved(id) ?? []);
	}

	/** Those that every word of `text` is said of: by name, words of their own, their set or their note. Those so named come first. */
	find(text: string): readonly AnyBrush[] {
		const wanted = text.toLowerCase().split(/\s+/).filter(Boolean);
		const found = new Map<string, { one: AnyBrush; named: boolean }>();
		const look = (one: AnyBrush, set: readonly string[]) => {
			const name = one.name.toLowerCase();
			const said = [name, ...(one.tags ?? []), ...set, one.note ?? ""].join(" ").toLowerCase();
			if (!wanted.every((word) => said.includes(word)) || found.has(one.id)) return;
			found.set(one.id, { one, named: wanted.some((word) => name.includes(word)) });
		};
		for (const { name, within = name, tags, brushes } of OWN_SETS)
			for (const one of brushes) look(this.saved(one.id) ?? one, [name, within, ...tags]);
		for (const one of this.mine) look(one, [MINE]);
		const all = [...found.values()];
		return [...all.filter(({ named }) => named), ...all.filter(({ named }) => !named)].map(
			({ one }) => one,
		);
	}

	isLiked(id: string): boolean {
		return this.likes.includes(id);
	}
	isMine(id: string): boolean {
		return this.mine.some((one) => one.id === id);
	}
	/** It has been changed, and not saved. */
	isEdited(id: string): boolean {
		return this.edits.has(id);
	}
	/** As it was before a person did anything to it, or saved it, there is another to go back to. */
	get canPutBack(): boolean {
		const { id } = this.brush;
		return this.isEdited(id) || (OWN.has(id) && this.isMine(id)) || this.sizes.has(id);
	}

	// -- the one in hand ------------------------------------------------------------------------

	get size(): Size {
		return this.sizes.get(this.brush.id) ?? ONE;
	}
	/** It as it draws: at the size it is drawn. */
	get sized(): AnyBrush {
		const { brush } = this;
		const { width, thick } = this.size;
		if (isLine(brush)) return { ...brush, s: sizedStyle(brush.s, width, thick) };
		return { ...brush, s: waterSized(brush.kind, brush.s, width, thick) } as AnyBrush;
	}
	/** What a line drawn with it looks like; null for water. */
	get style(): PathStyle | null {
		const { sized } = this;
		return isLine(sized) ? sized.s : null;
	}
	/** How wide it draws, or how large water is, studs. */
	get wide(): number {
		const { sized } = this;
		return isLine(sized) ? widest(sized.s) : waterSize(sized.kind, sized.s);
	}

	take(id: string): void {
		this.brush = this.edits.get(id) ?? this.saved(id) ?? this.brush;
		this.keep();
	}

	change(to: (brush: AnyBrush) => AnyBrush): void {
		const { id } = this.brush;
		this.brush = { ...to(this.brush), id };
		if (same(this.brush, this.saved(id))) this.edits.delete(id);
		else this.edits.set(id, this.brush);
		this.keep();
	}

	/** Drawn so many times as wide, and as thick, as it is now. */
	resize({ width = 1, thick = 1 }: Partial<Size>): void {
		const { size } = this;
		const next = sizeIn({ width: size.width * width, thick: size.thick * thick });
		if (same(next, ONE)) this.sizes.delete(this.brush.id);
		else this.sizes.set(this.brush.id, next);
		this.keep();
	}

	/** A line has been drawn with it. */
	used(): void {
		const { id } = this.brush;
		if (this.usedLast[0] === id) return;
		this.usedLast = [id, ...this.usedLast.filter((one) => one !== id)].slice(0, RECENT);
		this.keep();
	}

	like(id: string): void {
		this.likes = this.isLiked(id) ? this.likes.filter((one) => one !== id) : [id, ...this.likes];
		this.keep();
	}

	/** As Roswaal has it, or as it was saved. */
	putBack(): void {
		const { id } = this.brush;
		// Nothing left to undo of a saved one but that it was saved over Roswaal's.
		if (!this.edits.delete(id) && !this.sizes.has(id) && OWN.has(id)) this.drop(id);
		this.sizes.delete(id);
		this.brush = this.saved(id) ?? this.brush;
		this.keep();
	}

	// -- a person's own ---------------------------------------------------------------------------

	/** What it now is, in place of what was saved. */
	saveOver(): void {
		const { brush } = this;
		const i = this.kept.findIndex((one) => one.id === brush.id);
		this.kept = i < 0 ? [...this.kept, brush] : this.kept.map((one, k) => (k === i ? brush : one));
		this.edits.delete(brush.id);
		this.keepOwn();
	}

	/** Kept as another, and taken: the one in hand at the size it is drawn, or one of the look of a shape. Answers its name. */
	saveNew(
		of?: Pick<AnyBrush, "kind" | "s"> & Partial<Pick<Brush, "pen" | "model">>,
		called = "My Brush",
	): string {
		const { brush } = this;
		const name = this.freeName(
			of ? plainText(called, BRUSH_LIMITS.name) || "My Brush" : brush.name,
		);
		const { pen, steady } = brush;
		const from = of ? ({ ...NEW_BRUSH, pen, steady, ...of } as AnyBrush) : this.sized;
		if (!of) this.edits.delete(brush.id);
		// By way of a file, so that it is what it will be when the page is next opened.
		const text = writeBrushes({ brushes: [{ ...from, name, id: this.freeId(name) }] });
		const [made] = readBrushes(text).set?.brushes ?? [];
		if (!made) return "";
		this.kept = [...this.kept, made];
		this.brush = made;
		this.keepOwn();
		return made.name;
	}

	rename(to: string): void {
		const name = plainText(to, BRUSH_LIMITS.name);
		const { id } = this.brush;
		if (!name || !this.isMine(id)) return;
		this.kept = this.kept.map((one) => (one.id === id ? { ...one, name } : one));
		this.brush = { ...this.brush, name };
		const edited = this.edits.get(id);
		if (edited) this.edits.set(id, { ...edited, name });
		this.keepOwn();
	}

	/** The one in hand is thrown away, and the first is in hand. */
	remove(): void {
		const { id } = this.brush;
		this.drop(id);
		this.edits.delete(id);
		this.sizes.delete(id);
		if (!OWN.has(id)) {
			this.usedLast = this.usedLast.filter((one) => one !== id);
			this.likes = this.likes.filter((one) => one !== id);
		}
		this.brush = this.saved(id) ?? (OWN.get(FIRST) as AnyBrush);
		this.keepOwn();
	}
	private drop(id: string): void {
		this.kept = this.kept.filter((one) => one.id !== id);
		this.keepOwn();
	}

	/** The brushes of files, or of text pasted, added to a person's own. Answers how many, and what there is to say of them. */
	add(texts: readonly string[]): { added: number; said: string } {
		let added = 0;
		let problem = "";
		for (const text of texts) {
			const read = readBrushes(text);
			if (!read.set) {
				problem = `${read.problem}.`;
				continue;
			}
			for (const one of read.set.brushes) {
				const taken = OWN.has(one.id) || this.kept.some(({ id }) => id === one.id);
				const name = taken ? this.freeName(one.name) : one.name;
				this.kept = [...this.kept, { ...one, name, id: taken ? this.freeId(name) : one.id }];
				added++;
			}
			if (read.set.others) this.others = [...(this.others ?? []), ...read.set.others];
			if (read.notes.length > 0) problem = `${read.notes[0]}.`;
		}
		if (added > 0) this.keepOwn();
		const how = added === 1 ? "1 brush" : `${added} brushes`;
		return { added, said: added > 0 ? `${how} added under Mine. ${problem}`.trim() : problem };
	}

	/** The one in hand as a file, at the size it is drawn. */
	get text(): string {
		return writeBrushes({ brushes: [this.sized] });
	}

	private freeName(name: string): string {
		const taken = new Set([...OWN.values(), ...this.kept].map((one) => one.name));
		const plain = name.replace(/ \d+$/, "");
		let free = name;
		for (let n = 2; taken.has(free); n++) free = `${plain} ${n}`;
		return free;
	}
	private freeId(name: string): string {
		const id = idFrom(name);
		let free = id;
		for (let n = 2; OWN.has(free) || this.kept.some((one) => one.id === free); n++)
			free = `${id}-${n}`;
		return free;
	}

	// -- kept ---------------------------------------------------------------------------------------

	private keepOwn(): void {
		this.write(KEPT, writeBrushes({ brushes: this.kept, others: this.others }));
		this.keep();
	}

	/** Which is in hand and what of it is changed: a moment later, as a slider moves. */
	private keep(): void {
		this.timer ??= setTimeout(() => this.writeHand(), 300);
	}
	writeHand(): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		const { usedLast: recent, likes: liked } = this;
		const edits = [...this.edits.values()].map((one) => writeBrushes({ brushes: [one] }));
		const sizes = Object.fromEntries(this.sizes);
		this.write(HAND, JSON.stringify({ id: this.brush.id, recent, liked, edits, sizes }));
	}
	private write(key: string, text: string): void {
		try {
			this.store?.setItem(key, text);
		} catch {
			this.refused();
		}
	}
}

const sizeIn = ({ width, thick }: Size): Size => ({
	width: Math.round(between(width, ...SIZES) * 1e4) / 1e4,
	thick: Math.round(between(thick, ...SIZES) * 1e4) / 1e4,
});

let hand: BrushHand | null = null;
/** The one hand of the page, whatever place is drawn in. */
export function brushHand(): BrushHand {
	if (hand) return hand;
	let store: Store | null = null;
	try {
		store = localStorage;
	} catch {
		// Storage that refuses: they last as long as the page.
	}
	hand = new BrushHand(store, () => refusal?.());
	return hand;
}
let refusal: (() => void) | null = null;
/** Heard where the storage would not keep the brushes. */
export function onBrushesRefused(heard: (() => void) | null): void {
	refusal = heard;
}
