/**
 * What is sculpted, kept so that no page that closes, crashes or is reloaded
 * takes it along: what is not in the place yet, and what Done put there until
 * the place is saved, as its edits are nowhere but in memory till then.
 *
 * It is in the browser's storage (`keepStore.ts`), written as each step is made. Each window
 * writes under a name of its own and holds a lock of that name for as long as
 * it is there, so two on one place never write over each other. What a window
 * that is gone left behind is taken over by the next that opens the place
 * (`recover`), all of it together, but for what the place has already.
 */

import type { ShapeRead } from "../../../../app/api.js";
import { holdsMemory } from "../../../../app/heldMemory.js";
import { placeKeyIn } from "../../../../app/placeFile.js";
import { onPlaceSteps, stepsMadeBy } from "../../../../app/placeHistory.js";
import { onPlaceWritten } from "../../../../app/placeSave.js";
import { lineOf } from "../../../../app/stepOrder.js";
import { withinMost } from "../../../../core/flow/most.js";
import { PIECE_MIDDLE, PIECE_STRIDE, PieceWriter } from "../../../../core/flow/pieces.js";
import type { FlowShape } from "../../../../core/flow/recipe.js";
import { writeShape } from "../../../../core/flow/shape.js";
import { dropKept, getKept, keysKept, putKept } from "./keepStore.js";
import { type Lot, type Made, readLots, Sculpture } from "./sculpture.js";

/** One for each window and place; and the one there was for a place before windows had their own. */
const KEY = "roswaal.shapes.of:";
const OLD = "roswaal.shapes:";
/** This window, as long as its page is there: a page that is loaded again is another. */
const WINDOW = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const LOCK = "roswaal-shapes:";
/** Without locks to go by: another window's that was written so long ago is taken for one that is gone, in milliseconds. */
const LONG_GONE = 10 * 60_000;
/** A write that took longer than this is not done with every step, but once in so long: both in milliseconds. */
const SLOW = 8;
const SOON = 400;

const open = new Map<string, Sculpture>();
/** Each shape in bytes, about: three for a letter of it written, as its points are lists of numbers. */
const weighed = new WeakMap<FlowShape, number>();
function weigh(shape: FlowShape): number {
	let bytes = weighed.get(shape);
	if (bytes === undefined) {
		bytes = JSON.stringify(shape).length * 3;
		weighed.set(shape, bytes);
	}
	return bytes;
}
/** What the shapes being drawn take, for the memory bar, with the real parts their brushes lay. Not the steps back. */
holdsMemory("shapes", () => {
	let bytes = 0;
	for (const { shapes, made, real } of open.values()) {
		for (const shape of shapes) bytes += weigh(shape);
		for (const lot of made) for (const shape of lot.shapes) bytes += weigh(shape);
		for (const file of real.values()) bytes += file.length;
	}
	return { drawings: bytes };
});
const nameOf = (place: string) => `${KEY}${WINDOW}:${place}`;

/** Set where the storage refused: said once. */
let refused: (() => void) | null = null;
export function onKeepRefused(heard: (() => void) | null): void {
	refused = heard;
}

const waiting = new Map<string, Sculpture>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** How long the last write took. */
let took = 0;

/** Everything not written yet, written now. False once it is known that there was no room for some of it. */
export async function writeKept(): Promise<boolean> {
	clearTimeout(timer);
	timer = undefined;
	const from = performance.now();
	const all = [...waiting].map(([place, sculpture]) =>
		putKept(nameOf(place), sculpture.keeps ? sculpture.written() : null),
	);
	waiting.clear();
	took = performance.now() - from;
	const kept = (await Promise.all(all)).every(Boolean);
	if (!kept) {
		refused?.();
		refused = null;
	}
	return kept;
}
/** Another step: written with it, as the next moment may be the page's last. */
function keep(place: string, sculpture: Sculpture): void {
	waiting.set(place, sculpture);
	if (took < SLOW) void writeKept();
	else timer ??= setTimeout(() => void writeKept(), SOON);
}

const locks = () => (globalThis.navigator as Navigator | undefined)?.locks;
let begun = false;
/** From the first shapes on: this window is there, and hears what becomes of those in the place. */
function begin(): void {
	if (begun) return;
	begun = true;
	// Held until the page is gone, however that is.
	void locks()
		?.request(`${LOCK}${WINDOW}`, () => new Promise(() => undefined))
		.catch(() => undefined);
	onPlaceSteps(() => {
		for (const [place, sculpture] of open) {
			let another = false;
			for (const one of sculpture.made) {
				const now = stepsMadeBy(one.id);
				if (!now || (now === "redo") === one.undone) continue;
				one.undone = now === "redo";
				another = true;
			}
			if (another) keep(place, sculpture);
		}
	});
	onPlaceWritten(({ root, file, saved }) => {
		const place = `${root}|${file}`;
		const sculpture = open.get(place);
		if (!sculpture || sculpture.made.length === 0) return;
		// The file has what was in the place; or the place is the file again.
		if (saved) for (const one of sculpture.made) one.inFile = !one.undone;
		else sculpture.made = sculpture.made.filter(({ inFile }) => inFile);
		for (const one of sculpture.made) if (!saved) one.undone = false;
		keep(place, sculpture);
	});
}

/** The sculpture of `place`, which is the project and the file: the one open, else an empty one. */
export function sculptureOf(place: string): Sculpture {
	begin();
	let own = open.get(place);
	if (!own) {
		const cut = place.lastIndexOf("|");
		const line = lineOf(placeKeyIn(place.slice(0, cut), place.slice(cut + 1)));
		own = new Sculpture((sculpture) => keep(place, sculpture), line);
		open.set(place, own);
	}
	return own;
}

/** Whether `place` has shapes not made yet, as far as this window knows. */
export const hasSculpture = (place: string): boolean => open.get(place)?.waits ?? false;

/** What was sculpted in the places of the project at `root` is gone, with it: another is there now. */
export async function forgetSculptures(root: string): Promise<void> {
	const its = (place: string) => place.startsWith(`${root}|`);
	for (const all of [open, waiting])
		for (const place of [...all.keys()]) if (its(place)) all.delete(place);
	for (const key of await keysKept()) {
		const place = key.startsWith(OLD)
			? key.slice(OLD.length)
			: key.startsWith(KEY)
				? key.slice(key.indexOf(":", KEY.length) + 1)
				: null;
		if (place !== null && its(place)) await dropKept(key);
	}
}

// -- what was left behind -------------------------------------------------------------

/** What is kept for `place` by others than this window: each by its name in the storage, and the window it is of, "" for none. */
async function leftFor(place: string): Promise<{ key: string; of: string }[]> {
	const out = (await keysKept()).flatMap((key) => {
		if (key === `${OLD}${place}`) return { key, of: "" };
		if (!key.startsWith(KEY)) return [];
		const cut = key.indexOf(":", KEY.length);
		const of = key.slice(KEY.length, cut);
		return of !== WINDOW && key.slice(cut + 1) === place ? { key, of } : [];
	});
	return out.sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** `take` while no window `of` is there, nor another that takes what it left. */
async function whileGone(of: string, take: () => Promise<void>): Promise<void> {
	const held = locks();
	if (of === "") return take();
	if (!held) {
		const since = Number.parseInt(of, 36);
		return Date.now() - since > LONG_GONE ? take() : undefined;
	}
	await held.request(`${LOCK}${of}`, { ifAvailable: true }, (lock) => (lock ? take() : undefined));
}

/** How far apart the pieces of two shapes may be and be the same ones, studs: what is kept in a place is rounded. */
const SAME = 0.03;
const pieces = [new PieceWriter(), new PieceWriter()];
/** Whether two shapes are the same one, where they are: one as it was drawn, perhaps, and one read back from the place. */
export function sameShape(a: FlowShape, b: FlowShape): boolean {
	if (a.type !== b.type || a.brush !== b.brush) return false;
	if ("seed" in a && "seed" in b && (a.seed ?? 0) !== (b.seed ?? 0)) return false;
	const [p, q] = [a, b].map((f, i) => {
		pieces[i].clear();
		writeShape(withinMost(f), pieces[i]);
		return pieces[i];
	});
	if (p.count !== q.count) return false;
	for (let i = 0; i < p.count * PIECE_STRIDE; i += PIECE_STRIDE)
		for (let k = PIECE_MIDDLE; k < PIECE_MIDDLE + 3; k++)
			if (Math.abs(p.data[i + k] - q.data[i + k]) > SAME) return false;
	return true;
}

/** `lot` without those of its shapes that are `there`, in the place, or `here` already; null for nothing left. A Model taken up and gone is still to go, where it is there. */
function lacking(lot: Lot, there: readonly FlowShape[], here: readonly FlowShape[]): Lot | null {
	const has = (f: FlowShape) => there.some((one) => sameShape(one, f));
	const stays = lot.shapes.map((f) => !has(f) && !here.some((one) => sameShape(one, f)));
	const was = lot.opened.map(({ was }) => {
		try {
			return has(JSON.parse(was) as FlowShape);
		} catch {
			return false;
		}
	});
	const goes = lot.opened.some((_, i) => was[i] && !lot.from.includes(i));
	if (!stays.some(Boolean) && !goes) return null;
	const taken = lot.opened.map(
		(_, i) => was[i] && !lot.from.some((of, k) => of === i && !stays[k]),
	);
	const at = taken.map((is, i) => (is ? taken.slice(0, i).filter(Boolean).length : -1));
	return {
		...lot,
		shapes: lot.shapes.filter((_, i) => stays[i]),
		from: lot.from.filter((_, i) => stays[i]).map((i) => at[i] ?? -1),
		opened: lot.opened.filter((_, i) => taken[i]),
	};
}

/**
 * What windows that are gone left for `place`, into this one's: to be put in
 * the place again, but for what that has. `read`: the shapes there. Where
 * those are not in its file yet, as `unsaved` says, they are kept on. Answers
 * how many shapes came.
 */
export async function recover(
	place: string,
	read: () => Promise<readonly (ShapeRead | null)[]>,
	unsaved: () => boolean,
): Promise<number> {
	let left: { key: string; of: string }[] = [];
	try {
		left = await leftFor(place);
	} catch {
		// Storage that refuses has kept nothing.
	}
	if (left.length === 0) return 0;
	const sculpture = sculptureOf(place);
	let there: FlowShape[] | null = null;
	let came = 0;
	for (const { key, of } of left)
		await whileGone(of, async () => {
			const text = await getKept(key);
			if (text === null) return dropKept(key);
			there ??= (await read()).flatMap((one) =>
				one && !one.problem && "shape" in one ? one.shape : [],
			);
			const { lot, made } = readLots(text);
			const lots: Lot[] = [];
			const inPlace: Made[] = [];
			for (const one of [...(lot ? [lot] : []), ...made]) {
				const here = [...sculpture.shapes, ...lots.flatMap(({ shapes }) => shapes)];
				const less = lacking(one, there, here);
				if (less) lots.push(less);
				else if ("id" in one && unsaved()) inPlace.push(one as Made);
			}
			sculpture.made.push(...inPlace);
			sculpture.join(lots);
			came += lots.reduce((n, { shapes, opened }) => n + Math.max(shapes.length, opened.length), 0);
			// This window's first, and only then the other's away.
			waiting.set(place, sculpture);
			if (await writeKept()) await dropKept(key);
		}).catch(() => undefined);
	return came;
}
