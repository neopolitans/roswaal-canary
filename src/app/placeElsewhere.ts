/**
 * Delete, Duplicate and Insert asked for by a hand in another window of this
 * browser (`placeEditor/app/second/`). DataModel's tree does them, as it does
 * its own: the same changes, in the same queue, one step to undo. Nothing is
 * picked, asked or said in this window for it; what came of it is answered.
 */

import type { DialogRequest } from "./Dialog.jsx";

export type TreeAsked = {
	/** The version of the place its numbers are of. */
	stamp: string;
	/** Asked just before it takes its turn: why it is not to be done after all, or null. */
	check: () => string | null;
} & (
	| {
			kind: "delete";
			items: readonly number[];
			/** The question that was answered for it has been asked, and the answer was yes. */
			agreed: boolean;
	  }
	/** `step`: what a copy above keeps to; null puts it where the original is. */
	| { kind: "duplicate"; items: readonly number[]; step: number | null }
	/** `parent`: null for Workspace. `spot`: where one of so large goes, for what stands in the world. */
	| {
			kind: "insert";
			className: string;
			parent: number | null;
			spot: (size: readonly number[]) => Promise<number[] | null>;
	  }
);

export interface TreeDid {
	ok: boolean;
	why?: string;
	/** The place's version after it, and what was made, by its numbers. */
	stamp?: string;
	made?: number[];
	/** Not done, and nothing is wrong: this is to be asked first, where the hand is. */
	asks?: DialogRequest;
	/** The tree is not at that version yet, or any more. */
	behind?: boolean;
}

/** What a change done for another window is told by, in place of this window's own notices. */
export interface Elsewhere {
	check: () => string | null;
	did: (stamp: string, made: readonly number[]) => void;
	/** `failed`: only some of it was made. */
	refused: (why: string) => void;
}

export type TreeWorker = (asked: TreeAsked) => Promise<TreeDid>;
let worker: TreeWorker | null = null;

/** DataModel's tree does them: set while one is mounted, until the returned function. */
export function setTreeWorker(work: TreeWorker): () => void {
	worker = work;
	return () => {
		if (worker === work) worker = null;
	};
}

/** Null where there is no tree to do it, or none that has read the place. */
export const treeWork = (asked: TreeAsked): Promise<TreeDid> =>
	worker ? worker(asked) : Promise.resolve({ ok: false, behind: true });

/** A change run for another window, as its answer. */
export async function answered(
	check: () => string | null,
	run: (from: Elsewhere) => Promise<unknown>,
): Promise<TreeDid> {
	let did: TreeDid = { ok: false, why: "It was not done." };
	let part: string | undefined;
	await run({
		check,
		did: (stamp, made) => {
			did = { ok: true, stamp, made: [...made] };
		},
		refused: (why) => {
			part = why;
		},
	});
	if (part === undefined) return did;
	// Some of it was made, which stands, and the rest is said.
	return did.ok ? { ...did, why: part } : { ok: false, why: part };
}
