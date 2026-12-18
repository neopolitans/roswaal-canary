/**
 * An instance of the place as a panel read it: the number it had, and the
 * version of the place that number is of.
 *
 * The place names its instances by number, and a change to the tree or to a
 * Name may give a number to another instance. A change is sent against a
 * version, and refused when the place has moved on from it by such a change
 * (`ChangeHow.at`, placeQueue.ts). That only holds while the number and the
 * version were read together. Read apart -- the number before a dialog, a
 * menu or a drag, the version after it -- a tree change answered in between
 * sent the old number with the new version, and the change was made to
 * another instance (the review of 18 Dec 2026). So the two are kept as one
 * here, and travel as one.
 */

import { type ChangeSent, onPlaceServer, queueChange } from "./placeQueue.js";

export interface PlaceRead {
	/** The version of the place `index` is of. */
	stamp: string;
	index: number;
}

/**
 * What was read in one version, in the one now shown: renumbered by `map`
 * where the panel follows its own instances there (a version written here,
 * see `renumber`), and null where it does not or the instance is gone.
 * Unchanged in the version it was read in.
 */
export function carried<T extends PlaceRead>(
	read: T | null,
	stamp: string,
	map: ((index: number) => number | undefined) | null,
): T | null {
	if (read === null || read.stamp === stamp) return read;
	const index = map?.(read.index);
	return index === undefined ? null : { ...read, stamp, index };
}

/** A reading from `Reading`, with which showing of the panel it was made in. */
export interface PanelRead extends PlaceRead {
	showing: number;
}

const pair = (from: PlaceRead): PlaceRead => ({ stamp: from.stamp, index: from.index });
const same = (a: PlaceRead, b: PlaceRead) => a.stamp === b.stamp && a.index === b.index;

/**
 * The instance Properties shows, as its changes name it.
 *
 * Its own answer is the newest reading there is: a Name set sorts the
 * instance elsewhere, and the answer has both its new number and the version
 * that gave it. The panel is told the same only once it is drawn again, so
 * a change made in between reads from here.
 */
export class Reading {
	/** The target the panel was last given. */
	private shown: PlaceRead;
	/** The same instance as the last answer here left it, or `shown`. */
	private now: PlaceRead;
	/** Counts the targets given that were news to this. */
	private showing = 0;

	constructor(target: PlaceRead) {
		this.shown = pair(target);
		this.now = this.shown;
	}

	/**
	 * Number and version together, for one change: read once, before anything
	 * is waited for. `target` is the one the asker was drawn with. Where that
	 * is not the one last given -- a field of the instance shown before, or of
	 * one this has not been told of yet -- the reading is of `target` itself,
	 * never of another instance.
	 */
	read(target: PlaceRead): PanelRead {
		return same(target, this.shown)
			? { ...this.now, showing: this.showing }
			: { ...pair(target), showing: -1 };
	}

	/** The panel was given another instance, or the same one in another version. */
	show(target: PlaceRead): void {
		this.shown = pair(target);
		if (same(target, this.now)) return;
		this.now = this.shown;
		this.showing++;
	}

	/** A change begun at `read` was answered: news of the instance shown, if that is still the one. */
	wrote(read: PanelRead, answer: { stamp: string; instance: { index: number } }): void {
		if (read.showing !== this.showing) return;
		this.now = { stamp: answer.stamp, index: answer.instance.index };
	}
}

/**
 * A panel's reading of the place, made up for once the place's changes have
 * been answered.
 *
 * A panel does not read the place between two changes on their way: the
 * version it would get is one the history has not been told of. So a
 * reading asked for then is skipped -- and was never made up for. After a
 * refusal, which leaves no answer to show, the panel stayed on a version the
 * place had moved on from, and every change made from it was refused for
 * that (the review of 18 Dec 2026).
 *
 * `missed` notes a reading skipped. `read` is then called once nothing
 * waits; and after every refusal, skipped or not, since what the panel shows
 * may be ahead of a place that refused it.
 */
export function readOnceSettled(
	project: () => string,
	read: () => void,
): { missed: () => void; stop: () => void } {
	let missed = false;
	const stop = onPlaceServer((event) => {
		if (event.project !== project() || event.kind === "answered") return;
		if (!missed && event.kind !== "refused") return;
		missed = false;
		read();
	});
	return {
		missed: () => {
			missed = true;
		},
		stop,
	};
}

/**
 * A change to the tree -- an instance added, deleted, duplicated or moved --
 * sent in its turn, naming its instances by the numbers of version `at`.
 * Every one may number what follows it anew, so nothing that names an
 * instance by number is sent behind it.
 */
export function queueTreeChange(
	project: string,
	at: string,
	send: (against: string) => Promise<ChangeSent>,
): Promise<string> {
	return queueChange(project, { at, renumbers: true, send });
}
