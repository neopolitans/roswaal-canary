/**
 * Deleting picked instances, from DataModel's row menu or the 3D view's: what
 * goes, the question asked first, and the changes sent as one step to undo.
 * Apart from the tree that runs it, so each part is tested without a page.
 */

import { targetProblem } from "../core/rbx/instanceRules.js";
import type { PlaceInstanceChange } from "./api.js";
import type { DialogRequest, DialogResult } from "./Dialog.jsx";
import { groupedInstances, type InstanceStep, type PlaceStep } from "./placeHistory.js";

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = readonly (readonly [number, string, number, number])[];

export interface DeletePlan {
	/** What is deleted, each with what is in it: none inside another, highest number first. */
	tops: number[];
	/** Their names, in that order. */
	names: string[];
	/** How many instances are inside them. */
	inside: number;
	/** The project files whose scripts go with them: their links go. */
	owners: string[];
	/** The changes, in the order they are sent. */
	bodies: PlaceInstanceChange[];
}

/**
 * What deleting `indexes` takes: each that is not inside another of them, and
 * not a service, which stays. Sent highest number first, so each deletion
 * leaves the numbers of those still to go as they were: the outline numbers
 * an instance before everything inside it and after everything before it.
 * Null where nothing can go.
 */
export function deletePlan(
	nodes: Nodes,
	classOf: (index: number) => string,
	scripts: Readonly<Record<number, string>>,
	indexes: readonly number[],
): DeletePlan | null {
	const asked = new Set(indexes.filter((i) => nodes[i] !== undefined));
	const within = (i: number) => {
		for (let p = nodes[i][2]; p !== -1; p = nodes[p][2]) if (asked.has(p)) return true;
		return false;
	};
	const tops = [...asked]
		.filter((i) => !within(i) && !targetProblem(classOf(i), nodes[i][2] === -1))
		.sort((a, b) => b - a);
	if (tops.length === 0) return null;
	const children = new Map<number, number[]>();
	nodes.forEach((n, i) => {
		const list = children.get(n[2]);
		if (list) list.push(i);
		else children.set(n[2], [i]);
	});
	let inside = 0;
	const owners: string[] = [];
	const bodies = tops.map((index): PlaceInstanceChange => {
		const all = [index];
		for (let k = 0; k < all.length; k++) all.push(...(children.get(all[k]) ?? []));
		inside += all.length - 1;
		const own = all.map((i) => scripts[i]).filter((f): f is string => Boolean(f));
		owners.push(...own);
		return { kind: "delete", index, ...(own.length ? { unlink: true } : {}) };
	});
	return { tops, names: tops.map((i) => nodes[i][1]), inside, owners, bodies };
}

/** The question a deletion asks, of `file`'s instances. */
export function deleteQuestion(plan: DeletePlan, file: string): DialogRequest {
	const { names, inside, owners } = plan;
	const one = names.length === 1;
	const name = one ? names[0] : `${names.length} instances`;
	return {
		kind: "confirm",
		title: `Delete ${name}?`,
		message: inside
			? `${name} and the ${inside} instance${inside === 1 ? "" : "s"} in ${one ? "it" : "them"} are taken out of ${file}.`
			: `${name} ${one ? "is" : "are"} taken out of ${file}.`,
		...(owners.length
			? {
					items: owners,
					points: [
						owners.length === 1
							? "The file stays; only its link goes."
							: "The files stay; only their links go.",
						"A script a node map places comes back with the next export.",
					],
				}
			: one
				? {}
				: { items: names }),
		confirmLabel: "Delete",
		danger: true,
	};
}

/** What a deletion's label says, in the notice an undo shows. */
export function deleteLabel(plan: DeletePlan): string {
	return plan.names.length === 1
		? `Delete ${plan.names[0]}`
		: `Delete ${plan.names.length} instances`;
}

/**
 * Deletes what `plan` takes. `begin` first, which with Enable Place Editing
 * off asks to turn it on; then the question; then one change, or several
 * kept as one step to undo. Answers how far it went.
 */
export async function deleteInstances(
	plan: DeletePlan,
	file: string,
	how: {
		begin: () => Promise<boolean>;
		ask: (request: DialogRequest) => Promise<DialogResult>;
		one: (body: PlaceInstanceChange) => Promise<void>;
		many: (bodies: PlaceInstanceChange[], label: string) => Promise<void>;
		/**
		 * Whether to ask first: Settings › Editing places › Ask before deleting.
		 * Left out, it asks. A deletion that unlinks project files' scripts
		 * always asks, as those links are the project's, not the place's.
		 */
		confirm?: boolean;
	},
): Promise<"editing off" | "declined" | "deleted"> {
	if (!(await how.begin())) return "editing off";
	const asks = how.confirm !== false || plan.owners.length > 0;
	if (asks && (await how.ask(deleteQuestion(plan, file))) !== true) return "declined";
	if (plan.bodies.length === 1) await how.one(plan.bodies[0]);
	else await how.many(plan.bodies, deleteLabel(plan));
	return "deleted";
}

/**
 * Several changes to the tree sent one after another, each against the
 * version the one before left, and the one step that undoes them all.
 * `labelOf` names each for the notice. One refused part-way stops them:
 * what was made stays, with its step, and `failed` says why; refused at
 * the first, it throws, as one change does.
 */
export async function sendInOrder<A extends { stamp: string; undo?: PlaceInstanceChange }>(
	bodies: readonly PlaceInstanceChange[],
	against: string,
	send: (stamp: string, body: PlaceInstanceChange) => Promise<A>,
	labelOf: (body: PlaceInstanceChange) => string,
	label: string,
): Promise<{ stamp: string; step: PlaceStep | null; last: A; made: number; failed: unknown }> {
	let now = against;
	let last: A | null = null;
	const inverses: (InstanceStep | null)[] = [];
	let failed: unknown = null;
	for (const body of bodies) {
		try {
			const answer = await send(now, body);
			inverses.push(
				answer.undo ? { kind: "instance", change: answer.undo, label: labelOf(body) } : null,
			);
			now = answer.stamp;
			last = answer;
		} catch (err) {
			if (!last) throw err;
			failed = err;
			break;
		}
	}
	return {
		stamp: now,
		step: groupedInstances(inverses, label),
		last: last as A,
		made: inverses.length,
		failed,
	};
}

/** Where a key was pressed, for whether it deletes. */
export interface DeleteWhere {
	/**
	 * The place has the keys: DataModel's rows took the last click or focus,
	 * or the 3D view is in front (`placeHasKeys`), with its page showing.
	 */
	keys: boolean;
	/** In a field that takes typing: see `isTextEntry`. */
	typing: boolean;
	/** A dialog is open over the page. */
	dialog: boolean;
	/** Something is picked to delete. */
	picked: boolean;
}

/**
 * Whether a key press deletes what is picked: Delete alone, or on a Mac
 * Backspace, which its Delete key sends, as Studio takes either. Never while
 * typing, under a dialog, or with a modifier, which is something else's.
 */
export function deleteKey(
	e: { key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean },
	where: DeleteWhere,
	mac: boolean,
): boolean {
	if (e.key !== "Delete" && !(mac && e.key === "Backspace")) return false;
	if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return false;
	return where.keys && where.picked && !where.typing && !where.dialog;
}
