/**
 * What a hand on the 3D view did, written into the place: a drag, a part
 * resized or a pivot moved, a model scaled. Each waits its turn in the
 * place's queue (`placeQueue.ts`) and is one step to undo, as Properties'
 * edits are. For the view of this window, and for that of a second one, whose
 * edits are carried out here (`second/builtThere.ts`): they are told in words
 * what was not done, where this window has a notice.
 */

import type { PlaceInstanceInfo } from "../core/rbx/browse.js";
import type { PlaceInstanceChange, PlaceWritten } from "./api.js";
import { placeKeyAt } from "./placeFile.js";
import { grouped } from "./placeHistory.js";
import { type ChangeSent, PlaceRefusal, queueChange, refusalText } from "./placeQueue.js";

interface Asked {
	/** The version of the place its numbers are of. */
	stamp: string;
	/** For the undo notice: Drag Crate, Resize Wall. */
	label: string;
	/** Asked just before it takes its turn: why it is not to be done after all, or null. */
	check?: () => string | null;
	/** Told why it was not done, by whoever says that in place of this window. */
	refused?: (why: string) => void;
}
/** A drag let go: what moved, by what rigid move of the world. */
export interface MoveAsked extends Asked {
	items: number[];
	/** What was picked: a Folder whose parts and Models are `items`. Its undo picks it again. */
	picked?: number[];
	by: { position: number[]; rotation: number[] };
	/** What the view held of the dragged parts before the drag: what shows its undo at once (showKept). */
	before?: unknown;
}
/** Values written into one instance, worked out from what the place holds now: a part resized, a pivot moved. */
export interface EditAsked extends Asked {
	index: number;
	/**
	 * The properties to write, by the name the file stores each under, from
	 * their values now (a PropertyEdit's `value`, by its `stored`): written
	 * in this order, and one step to undo.
	 */
	writes: (now: ReadonlyMap<string, unknown>) => { property: string; value: unknown }[];
}
/** A model, or several things, scaled whole. */
export interface ScaleAsked extends Asked {
	items: number[];
	/** What was picked: see `MoveAsked`. */
	picked?: number[];
	/** The world point everything grows from. */
	about: number[];
	factor: number;
}

export interface PlaceWriters {
	/** Each answers the place's version after it, or null where it was not done. */
	move: (asked: MoveAsked) => Promise<string | null>;
	edit: (asked: EditAsked) => Promise<string | null>;
	scale: (asked: ScaleAsked) => Promise<string | null>;
}

/** What of the host they need. */
interface Host {
	placeInstance: (stamp: string, index: number) => Promise<Pick<PlaceInstanceInfo, "properties">>;
	placeProperty: (
		stamp: string,
		index: number,
		property: string,
		value: unknown,
	) => Promise<PlaceWritten>;
	placeChange: (
		stamp: string,
		change: PlaceInstanceChange,
	) => Promise<{ stamp: string; undo?: PlaceInstanceChange }>;
}

export function placeWriters(
	api: Host,
	on: {
		/** Whether the place may be edited: the first edit asks. */
		may: () => Promise<boolean>;
		/** A version made by this window, before anything else hears of it. */
		answered: (stamp: string) => void;
		/** It is made. */
		written: (stamp: string) => void;
		warn: (title: string, detail: string) => void;
	},
): PlaceWriters {
	const write = async (
		{ stamp, check, refused }: Asked,
		title: string,
		send: (against: string) => Promise<ChangeSent>,
		kept?: unknown,
	): Promise<string | null> => {
		if (!(await on.may())) {
			refused?.("Place editing is off in the editor's window.");
			return null;
		}
		// From here to its place in the queue nothing else is asked for.
		const no = check?.() ?? null;
		if (no !== null) {
			refused?.(no);
			return null;
		}
		try {
			const made = await queueChange(placeKeyAt(stamp), { kept, at: stamp, send });
			on.written(made);
			return made;
		} catch (err) {
			// Let go behind another change's refusal: that one's notice says so.
			// Otherwise said here, not sent while the place was still changing
			// included; the view puts the parts back either way.
			const behind = err instanceof PlaceRefusal && err.reason === "behind";
			if (refused) {
				refused(err instanceof Error ? err.message : refusalText(err));
				// What was let go with it was this window's, which hears of it nowhere else.
				if (err instanceof PlaceRefusal && err.behind)
					on.warn("Something from the other window was not done", refusalText(err));
			} else if (!behind) on.warn(title, refusalText(err));
			return null;
		}
	};
	const whole = async (
		{ label, items, picked }: Asked & { items: number[]; picked?: number[] },
		against: string,
		change: PlaceInstanceChange,
	): Promise<ChangeSent> => {
		const answer = await api.placeChange(against, change);
		on.answered(answer.stamp);
		return {
			stamp: answer.stamp,
			// With what was dragged, for its undo to pick again (placeReselect.ts).
			step: answer.undo
				? { kind: "instance", change: answer.undo, label, moved: [...(picked ?? items)] }
				: null,
		};
	};
	return {
		// `before` shows its own undo in the view at once.
		move: (asked) => {
			const { items, by } = asked;
			const change = { kind: "transform", index: items[0], items, by } as const;
			return write(
				asked,
				"Could not move it",
				(against) => whole(asked, against, change),
				asked.before,
			);
		},
		// One change, one step.
		scale: (asked) => {
			const { items, about, factor } = asked;
			const change = { kind: "scale", index: items[0], items, about, factor } as const;
			return write(asked, "Could not scale it", (against) => whole(asked, against, change));
		},
		// From the values the place holds, as Properties' are, one step to undo.
		edit: (asked) =>
			write(asked, "Could not change it", async (against) => {
				const { index, label } = asked;
				const info = await api.placeInstance(against, index);
				const now = new Map<string, unknown>();
				for (const p of info.properties)
					if (p.edit && !p.edit.attribute && !now.has(p.edit.stored))
						now.set(p.edit.stored, p.edit.value);
				const answers: PlaceWritten[] = [];
				let failed: unknown = null;
				for (const w of asked.writes(now)) {
					try {
						const at = answers.at(-1)?.stamp ?? against;
						answers.push(await api.placeProperty(at, index, w.property, w.value));
					} catch (err) {
						failed = err;
						break;
					}
				}
				const answer = answers.at(-1);
				if (!answer) throw failed;
				for (const a of answers) on.answered(a.stamp);
				const step = grouped(
					answers.map((a) =>
						a.undo
							? { kind: "property" as const, index: a.instance.index, ...a.undo, label }
							: null,
					),
					label,
				);
				return { stamp: answer.stamp, step };
			}),
	};
}
