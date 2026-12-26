/**
 * Several instances of a place put under other parents as one change, with
 * instances made to hold them and instances taken out: what Group, Group as
 * Folder and Ungroup are, and what undoes each.
 *
 * An `Arrange` says it whole: what is made, what is taken out, and where each
 * instance goes. `groupArrange` and `ungroupArrange` work one out from what
 * was picked. Anything else that makes instances and moves others among them
 * in one step -- one original and many copies into a new Folder, say -- is an
 * `Arrange` too, its copies made as whole trees.
 *
 * Here is the change on the document; `instances.ts` writes it to the place.
 * Nothing is moved in the world: a part's CFrame and a Model's pivot are kept
 * in the world's space, and none is written.
 */

import { defaultCamera, type Prop, RbxError, type RbxInstance, walk } from "./dom.js";
import { groupedProblem, parentProblem, targetProblem } from "./instanceRules.js";
import { isRoswaalObject } from "./roswaalObjects.js";

/** The classes a group is made as. */
export type GroupClass = "Model" | "Folder";

/** One of an arrange's `makes`, by its place in them; with `at`, one inside it, by its place in the tree, parents first. */
export interface Made {
	made: number;
	at?: number;
}

/** A value an instance of the place is given. */
export interface Setting<T> {
	inst: T;
	prop: string;
	to: Prop;
}

/** A child the made instance it goes in came with, by its place among them. */
export interface CameWith {
	child: number;
}

/** Where one instance goes: in front of `before`, a child of `parent` that stays there, or last. */
export interface Put<T> {
	item: T | Made;
	parent: T | Made;
	before?: T | CameWith;
}

export interface Arrange<T> {
	kind: "arrange";
	/** Trees new to the place, or taken from it before: each is the item of one of `puts`. */
	makes: RbxInstance[];
	/** Several put in one place keep the order they have here. */
	puts: Put<T>[];
	/** Taken out, with whatever is still in them once `puts` has moved what it moves. */
	removes: T[];
	/** References elsewhere a removal cleared: each holder's property, at what in `makes`. */
	repoint?: { holder: T; prop: string; target: RbxInstance }[];
	/** The trees are new to the place, as a restore's that is `fresh` is. */
	fresh?: true;
	/** Of those taken out, which of `makes` each gives way to: what pointed at it points at that. */
	inPlaceOf?: ({ was: T } & Made)[];
	/** Values set on instances that stay, once all is where it goes: each one its instance has already. */
	sets?: Setting<T>[];
}

/** An arrange as it was made on the document. */
export interface Arranged {
	/** Each instance put, in order, and where. */
	puts: { inst: RbxInstance; parent: RbxInstance; before?: RbxInstance }[];
	/** What puts everything back where it was. Its `makes` are the instances taken out. */
	undo: Arrange<RbxInstance>;
}

// ---------------------------------------------------------------------------
// What was picked
// ---------------------------------------------------------------------------

/** The instances above `inst`, nearest first. */
function* above(inst: RbxInstance): Generator<RbxInstance> {
	for (let up = inst.parent; up; up = up.parent) yield up;
}

/** `targets` once each, without those inside another of them, in the order the place has them. */
export function topsOf(targets: readonly RbxInstance[]): RbxInstance[] {
	const asked = new Set(targets);
	const tops = [...asked].filter((inst) => {
		for (const up of above(inst)) if (asked.has(up)) return false;
		return true;
	});
	const places = new Map<RbxInstance, Map<RbxInstance, number>>();
	const at = (inst: RbxInstance): number => {
		if (!inst.parent) return 0;
		let among = places.get(inst.parent);
		if (!among) {
			among = new Map(inst.parent.children.map((child, i) => [child, i]));
			places.set(inst.parent, among);
		}
		return among.get(inst) ?? 0;
	};
	const paths = new Map(
		tops.map((inst) => [inst, [inst, ...above(inst)].map(at).reverse()] as const),
	);
	return tops.sort((a, b) => {
		const [p, q] = [paths.get(a)!, paths.get(b)!];
		for (let i = 0; i < p.length && i < q.length; i++) if (p[i] !== q[i]) return p[i] - q[i];
		return p.length - q.length;
	});
}

/** The nearest instance everything in `tops` is in, or undefined where they are in different services. */
export function sharedParent(tops: readonly RbxInstance[]): RbxInstance | undefined {
	if (tops.length === 0) return undefined;
	const chain = [...above(tops[0])];
	const depth = new Map(chain.map((inst, i) => [inst, i]));
	let shared = 0;
	for (const inst of tops) {
		let found = chain.length;
		for (const up of above(inst)) {
			const i = depth.get(up);
			if (i === undefined) continue;
			found = i;
			break;
		}
		shared = Math.max(shared, found);
	}
	return chain[shared];
}

const fixed = (inst: RbxInstance) => targetProblem(inst.className, !inst.parent || inst.service);

/** Whether `inst` is the Camera of the Workspace it is in. */
function isOwnCamera(inst: RbxInstance): boolean {
	if (inst.className !== "Camera") return false;
	const top = [...above(inst)].at(-1);
	return top?.className === "Workspace" && defaultCamera(top) === inst;
}

/** Why `targets` cannot be put in a new `className`, or undefined if they can: all of them, or none. */
export function groupProblem(
	targets: readonly RbxInstance[],
	className: string,
): string | undefined {
	if (className !== "Model" && className !== "Folder") return "A group is a Model or a Folder";
	if (targets.length === 0) return "Nothing is picked";
	const tops = topsOf(targets);
	for (const inst of tops) {
		const problem =
			groupedProblem(
				inst.className,
				!inst.parent || inst.service,
				inst.parent?.className ?? "",
				isOwnCamera(inst),
			) ?? parentProblem(inst.className, className);
		if (problem) return problem;
	}
	if (!sharedParent(tops)) return "These are in different services";
	return undefined;
}

/** Why `targets` cannot be ungrouped, or undefined if they can: all of them, or none. */
export function ungroupProblem(targets: readonly RbxInstance[]): string | undefined {
	if (targets.length === 0) return "Nothing is picked";
	for (const inst of topsOf(targets)) {
		const problem = fixed(inst);
		if (problem) return problem;
		if (inst.className !== "Model" && inst.className !== "Folder")
			return `${inst.name} is not a Model or a Folder`;
		if (isRoswaalObject(inst)) return `${inst.name} is a Roswaal object, not a group`;
		for (const child of inst.children) {
			const why = parentProblem(child.className, inst.parent!.className);
			if (why) return why;
		}
	}
	return undefined;
}

/** `targets` in `group`, a new instance, which goes last in the nearest instance they are all in. */
export function groupArrange(
	targets: readonly RbxInstance[],
	group: RbxInstance,
): Arrange<RbxInstance> {
	const tops = topsOf(targets);
	const parent = sharedParent(tops);
	if (!parent) throw new RbxError("These are in different services");
	return {
		kind: "arrange",
		makes: [group],
		puts: [
			{ item: { made: 0 }, parent },
			...tops.map((item): Put<RbxInstance> => ({ item, parent: { made: 0 } })),
		],
		removes: [],
	};
}

/** What is in each of `targets` put last in what that one is in, and `targets` taken out. */
export function ungroupArrange(targets: readonly RbxInstance[]): Arrange<RbxInstance> {
	const tops = topsOf(targets);
	return {
		kind: "arrange",
		makes: [],
		puts: tops.flatMap((group) =>
			group.children.map((item): Put<RbxInstance> => ({ item, parent: group.parent! })),
		),
		removes: tops,
	};
}

// ---------------------------------------------------------------------------
// The change, on the document
// ---------------------------------------------------------------------------

/** Finds what a `Made` names among `makes`, as they are when each is first asked for. */
export function madeIn(makes: readonly RbxInstance[]): (one: Made) => RbxInstance | undefined {
	const trees = new Map<number, RbxInstance[]>();
	return ({ made, at }) => {
		if (!at) return makes[made];
		let tree = trees.get(made);
		if (!tree) {
			tree = makes[made] ? [...walk([makes[made]])] : [];
			trees.set(made, tree);
		}
		return tree[at];
	};
}

/** `change`'s puts with each instance itself, undefined where it names one there is not. */
function resolved({ makes, puts }: Arrange<RbxInstance>) {
	const made = madeIn(makes);
	const real = (one: RbxInstance | Made): RbxInstance | undefined =>
		"made" in one ? made(one) : one;
	return puts.map(({ item, parent, before }) => {
		const into = real(parent);
		const next = before && ("child" in before ? into?.children[before.child] : before);
		return {
			inst: real(item),
			parent: into,
			...(before ? { before: next } : {}),
			named: before === undefined || next !== undefined,
		};
	});
}

/**
 * Why `change` cannot be made, or undefined if it can: every instance in one
 * place once it is, under what may hold it, and none inside itself.
 */
export function arrangeProblem(change: Arrange<RbxInstance>): string | undefined {
	const { makes, removes } = change;
	const unfit = "That is not a change to the place";
	const fresh = new Set(makes);
	const gone = new Set(removes);
	if (fresh.size !== makes.length || gone.size !== removes.length) return unfit;
	const puts = resolved(change);
	/** What is made in another made. */
	const deep = new Set(puts.filter((p) => p.parent && fresh.has(p.parent)).map((p) => p.inst));
	/** Each instance put, and what it is then in. */
	const now = new Map<RbxInstance, RbxInstance>();
	for (const { inst, parent, named } of puts) {
		if (!inst || !parent || !named || now.has(inst) || gone.has(inst)) return unfit;
		// One the place has goes no deeper than in a made one itself put in the
		// place: its undo takes it straight out of what it takes away.
		if (!fresh.has(inst) && deep.has(parent)) return unfit;
		now.set(inst, parent);
	}
	for (const inst of makes) {
		const problem = targetProblem(inst.className, false);
		if (problem) return problem;
		if (!now.has(inst)) return unfit;
	}
	const leaving = (inst: RbxInstance) => gone.has(inst) || (now.has(inst) && !fresh.has(inst));
	for (const inst of [...removes, ...now.keys()]) {
		if (fresh.has(inst)) continue;
		const problem = fixed(inst);
		if (problem) return problem;
		// Each on its own: none inside another, but for what comes out of one taken out.
		for (const up of above(inst))
			if (leaving(up) && !(gone.has(up) && !gone.has(inst))) return unfit;
	}
	const sound = new Set<RbxInstance>();
	for (const put of puts) {
		const [inst, parent] = [put.inst!, put.parent!];
		if (put.before && (put.before.parent !== parent || leaving(put.before)))
			return `${put.before.name} is not in ${parent.name}`;
		const problem = parentProblem(inst.className, parent.className);
		if (problem) return problem;
		// Up from where it goes: to the top of the place, and through nothing twice.
		const seen = new Set<RbxInstance>();
		for (let at: RbxInstance | null = parent; at && !sound.has(at); at = now.get(at) ?? at.parent) {
			if (seen.has(at)) return "An instance cannot go inside itself";
			if (gone.has(at)) return unfit;
			seen.add(at);
		}
		for (const at of seen) sound.add(at);
	}
	return undefined;
}

/** Makes `change`, which `arrangeProblem` has nothing against, on the instances themselves. */
export function arrange(change: Arrange<RbxInstance>): Arranged {
	const { makes, removes } = change;
	const puts = resolved(change).map(({ inst, parent, before }) => ({
		inst: inst!,
		parent: parent!,
		...(before ? { before } : {}),
	}));
	const fresh = new Set(makes);
	const gone = new Map(removes.map((inst, made) => [inst, { made }]));
	const leaving = new Set(removes);
	for (const { inst } of puts) if (!fresh.has(inst)) leaving.add(inst);

	// Out of where each is, noting the next of its siblings that stays: in one
	// pass of each parent's children, however many leave it.
	const back: Put<RbxInstance>[] = [];
	/** Homes inside one taken out, each named by where in it it then is. */
	const within: { home: RbxInstance; taken: Made }[] = [];
	const takenWith = (home: RbxInstance): Made | undefined => {
		let taken = gone.get(home);
		for (const up of taken ? [] : above(home)) {
			const { made } = gone.get(up) ?? {};
			if (made === undefined) continue;
			taken = { made };
			within.push({ home, taken });
			break;
		}
		return taken;
	};
	const homes = [...new Set([...leaving].map((inst) => inst.parent!))].map(
		(home) => [home, takenWith(home)] as const,
	);
	for (const [home, taken] of homes) {
		const stay = home.children.filter((child) => !leaving.has(child));
		let next = 0;
		for (const child of home.children) {
			if (child === stay[next]) {
				next++;
				continue;
			}
			const before = taken ? { child: next } : stay[next];
			back.push({
				item: gone.get(child) ?? child,
				parent: taken ?? home,
				...(next < stay.length ? { before } : {}),
			});
		}
		home.children = stay;
	}
	for (const inst of removes) inst.parent = null;
	// Numbered as the trees now are, with what left them gone.
	const numbered = new Map<number, Map<RbxInstance, number>>();
	for (const { home, taken } of within) {
		let tree = numbered.get(taken.made);
		if (!tree) {
			tree = new Map([...walk([removes[taken.made]])].map((inst, at) => [inst, at]));
			numbered.set(taken.made, tree);
		}
		taken.at = tree.get(home);
	}

	// And into where each goes.
	const into = new Map<
		RbxInstance,
		{ ahead: Map<RbxInstance, RbxInstance[]>; last: RbxInstance[] }
	>();
	for (const { inst, parent, before } of puts) {
		inst.parent = parent;
		let at = into.get(parent);
		if (!at) {
			at = { ahead: new Map(), last: [] };
			into.set(parent, at);
		}
		const list = before ? at.ahead.get(before) : at.last;
		if (list) list.push(inst);
		else at.ahead.set(before!, [inst]);
	}
	for (const [parent, { ahead, last }] of into)
		parent.children = [
			...parent.children.flatMap((child) => [...(ahead.get(child) ?? []), child]),
			...last,
		];
	return {
		puts,
		undo: {
			kind: "arrange",
			makes: [...removes],
			puts: back,
			// One made in another made goes with it.
			removes: makes.filter((inst) => !fresh.has(inst.parent!)),
		},
	};
}
