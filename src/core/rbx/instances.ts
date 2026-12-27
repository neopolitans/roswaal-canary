/**
 * Adding, deleting, moving, duplicating, grouping and tiling instances in a place.
 *
 * A binary place keeps each property of a class in one column, a value for
 * every instance of it, so a class that gains or loses an instance is written
 * again whole: its INST chunk and each of its PROP chunks, from the document,
 * by the serializer's own writers. Every other class's chunks go out as they
 * came in, bar the class number at the head of each where a class that lost
 * its last instance leaves a gap to close. The parent table is written again.
 * A class holding a property Roswaal does not read is refused rather than
 * written again without it.
 *
 * An XML place has the text of the instances concerned cut, copied or moved,
 * and the rest of the file left as written.
 *
 * Studio's rules come first, learnt by asking it to make every class there is
 * under every kind of parent: services stay where they are, a class it will
 * not make in a place is not made, and the few classes that need a particular
 * parent are only put in one. A new instance takes what a fresh one starts
 * with in Studio (`classDefaults.ts`), and its own UniqueId.
 *
 * The file written is checked against what was meant before it is handed
 * over, and refused unless the two agree: where the file changed, when the
 * change was made on a document the caller keeps (`instanceCheck.ts`), and
 * otherwise, or where that cannot say, read back whole and compared instance
 * by instance and value by value.
 */

import { classChain, isSubclassOf } from "../roblox.js";
import {
	type BinaryLayout,
	type GatheredColumn,
	gatheredOf,
	keepGathered,
	layoutOf,
	slotIn,
} from "./binary.js";
import {
	type Chunk,
	chunkData,
	FIRST_CHUNK,
	putU32,
	readChunks,
	readReferents,
	sealChunk,
	u32,
} from "./chunks.js";
import { baseDefaults, classDefaults } from "./classDefaults.js";
import { sameAsWritten, sameBytes } from "./compare.js";
import {
	type CFrameValue,
	type Prop,
	type RbxDocument,
	RbxError,
	type RbxInstance,
	walk,
} from "./dom.js";
import { keepReadBack, nameProblem, withSharedXml } from "./edit.js";
import { worldFrames } from "./frames.js";
import { readRbx } from "./index.js";
import {
	type Arrange,
	type Arranged,
	arrange,
	arrangeProblem,
	type GroupClass,
	groupArrange,
	groupProblem,
	type Made as MadeAt,
	madeIn,
	type Setting,
	sharedParent,
	topsOf,
	ungroupArrange,
	ungroupProblem,
} from "./instanceArrange.js";
import { applyChange, type CheckedChange, checkChange } from "./instanceCheck.js";
import { classProblem, nextFreeName, parentProblem, targetProblem } from "./instanceRules.js";
import { tileArrange, tileProblem } from "./instanceTile.js";
import {
	Bytes,
	blank,
	type Column,
	classChunks,
	float32Text,
	SharedStrings,
	xmlProperty,
} from "./serialize.js";
import { parseXml, type XmlElement } from "./xml.js";

/** An instance as the file names it: its referent. */
export type InstanceRef = number | string;

export {
	addableClasses,
	classProblem,
	nextFreeName,
	parentProblem,
	targetProblem,
} from "./instanceRules.js";

/**
 * One change to a place's tree, naming instances by `T`: a referent, or the
 * instance itself. A move or a restore with `before` puts the instance in
 * front of that child of `parent`, where an undo puts it back; without, last.
 *
 * An add or a duplicate that is `numbered` gives what it makes a name no
 * sibling has (`nextFreeName`): asked for by the editor's Number repeated
 * names. Nothing else is renamed by it, and no other change is numbered: a
 * restore puts back the name that was taken.
 */
export type InstanceChange<T = InstanceRef> =
	| {
			kind: "add";
			parent: T;
			className: string;
			name: string;
			/**
			 * Values the new instance holds over what a fresh one starts with: a
			 * Roswaal object's tag, class and icon, so that it is made whole and
			 * one undo takes it. Each as the place's type for the property, and as
			 * the type given where the place keeps none for the class.
			 */
			values?: ReadonlyMap<string, Prop>;
			numbered?: boolean;
	  }
	| { kind: "delete"; target: T }
	| { kind: "move"; target: T; parent: T; before?: T }
	/** `by` (X Y Z, studs) sets the copy that far from the original: its parts and its Models' pivots. */
	| { kind: "duplicate"; target: T; numbered?: boolean; by?: readonly number[] }
	| {
			kind: "restore";
			parent: T;
			before?: T;
			/** A deleted instance, everything in it, and every value it had. See `Outside`. */
			tree: RbxInstance;
			/**
			 * The tree is a model's, new to the place, rather than one taken from
			 * it: each instance is given its own ids, what a fresh one starts with
			 * where the file leaves a property out, and keeps every property it has.
			 */
			fresh?: boolean;
			/** References elsewhere the deletion cleared: each holder's property, at what in `tree`. */
			repoint?: { holder: T; prop: string; target: RbxInstance }[];
	  }
	/**
	 * `targets` put in one new `className`, in the nearest instance they are all
	 * in; one inside another goes along with it. `numbered` as for an add.
	 */
	| { kind: "group"; targets: readonly T[]; className: GroupClass; numbered?: boolean }
	/** Each Model or Folder of `targets` taken out, and what was in it put in what it was in. */
	| { kind: "ungroup"; targets: readonly T[] }
	/**
	 * `targets` put in a new Folder `name` with a copy of them at each of
	 * `places`, a move of the world each: tiled duplicates (`instanceTile.ts`).
	 */
	| { kind: "tile"; targets: readonly T[]; name: string; places: readonly CFrameValue[] }
	/** Several moved, made and taken out as one: what undoes a group or an ungroup. */
	| Arrange<T>;

/**
 * An instance outside a restored tree that a value in it points at, by its
 * referent, standing in a `Ref` (or a `Content`'s object) until it is found.
 */
export interface Outside {
	outside: InstanceRef;
}

const isOutside = (v: unknown): v is Outside =>
	typeof v === "object" && v !== null && "outside" in v && !("children" in v);

/**
 * The values that put a new `className` at `at` (X Y Z, studs), square to
 * the world: a part's CFrame, or a Model's pivot. Undefined for any other
 * class, and for `at` that is not three finite numbers: it is made where a
 * fresh one is. What Insert Object sends with an add (`insertObject.ts`).
 */
export function placedAt(className: string, at: unknown): ReadonlyMap<string, Prop> | undefined {
	if (!Array.isArray(at) || at.length !== 3 || !at.every((n) => Number.isFinite(n)))
		return undefined;
	const frame = { position: at.map(Number), rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
	if (isSubclassOf(className, "BasePart"))
		return new Map([["CFrame", { type: "CFrame", value: frame }]]);
	if (isSubclassOf(className, "Model") && !isSubclassOf(className, "WorldRoot"))
		return new Map([["WorldPivotData", { type: "OptionalCFrame", value: frame }]]);
	return undefined;
}

// ---------------------------------------------------------------------------
// Studio's rules
// ---------------------------------------------------------------------------

/** Why `change` cannot be made, or undefined if it can. */
export function changeProblem(change: InstanceChange<RbxInstance>): string | undefined {
	if (change.kind === "add")
		return (
			classProblem(change.className) ??
			parentProblem(change.className, change.parent.className) ??
			nameProblem(change.name)
		);
	if (
		(change.kind === "move" || change.kind === "restore") &&
		change.before &&
		change.before.parent !== change.parent
	)
		return `${change.before.name} is not in ${change.parent.name}`;
	if (change.kind === "restore") {
		// Put back where it was: what a deletion may take, under what may hold it.
		for (const inst of walk([change.tree])) {
			const problem = targetProblem(inst.className, false);
			if (problem) return problem;
		}
		return parentProblem(change.tree.className, change.parent.className);
	}
	if (change.kind === "group") return groupProblem(change.targets, change.className);
	if (change.kind === "ungroup") return ungroupProblem(change.targets);
	if (change.kind === "tile")
		return nameProblem(change.name) ?? tileProblem(change.targets, change.places);
	if (change.kind === "arrange") return arrangeProblem(change);
	const { target } = change;
	const problem = targetProblem(target.className, !target.parent || target.service);
	if (problem || change.kind !== "move") return problem;
	for (let at: RbxInstance | null = change.parent; at; at = at.parent)
		if (at === target) return "An instance cannot go inside itself";
	if (change.parent === target.parent) return `${target.name} is in ${change.parent.name} already`;
	return parentProblem(target.className, change.parent.className);
}

// ---------------------------------------------------------------------------
// The change, on the document
// ---------------------------------------------------------------------------

const utf8 = new TextEncoder();
const text = new TextDecoder();

/** What a fresh instance's HistoryId holds. */
const NO_HISTORY = "0".repeat(32);

function randomHex(bytes: number): string {
	const out = new Uint8Array(bytes);
	crypto.getRandomValues(out);
	return Array.from(out, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A GUID in the form Studio gives a script, braced and upper case. */
function scriptGuid(): string {
	const hex = randomHex(16).toUpperCase().split("");
	hex[12] = "4";
	hex[16] = "89AB"[parseInt(hex[16], 16) & 3];
	const h = hex.join("");
	return `{${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}}`;
}

/** Names for the instances a change makes. */
interface Ids {
	ref(): InstanceRef;
	uniqueId(): string;
}

/**
 * New referents, past every one in the file, and new UniqueIds as Studio
 * makes them in a session: one random part and the time, counting up after.
 */
function idsFor(doc: RbxDocument): Ids {
	const taken = new Set(doc.instances.map((inst) => inst.ref));
	let last = -1;
	for (const inst of doc.instances)
		if (typeof inst.ref === "number" && inst.ref > last) last = inst.ref;
	const since2021 = Math.floor((Date.now() - Date.UTC(2021, 0, 1)) / 1000);
	const session = randomHex(8) + (since2021 >>> 0).toString(16).padStart(8, "0");
	let index = 0;
	return {
		ref() {
			if (doc.format === "binary") return ++last;
			for (;;) {
				const ref = `RBX${randomHex(16).toUpperCase()}`;
				if (!taken.has(ref)) {
					taken.add(ref);
					return ref;
				}
			}
		},
		uniqueId: () => session + (++index).toString(16).padStart(8, "0"),
	};
}

/** A new instance's own identity, wherever its other values came from. */
function renew(props: Map<string, Prop>, ids: Ids) {
	if (props.has("UniqueId")) props.set("UniqueId", { type: "UniqueId", value: ids.uniqueId() });
	if (props.has("HistoryId")) props.set("HistoryId", { type: "UniqueId", value: NO_HISTORY });
	const guid = props.get("ScriptGuid");
	if (guid) props.set("ScriptGuid", { type: guid.type, value: utf8.encode(scriptGuid()) });
}

/**
 * What a new `className` holds. In a place with one already, that one's
 * properties, as a binary place has a column for each: the default where
 * there is one, nothing in a reference, and otherwise its value. In a place
 * with none, the defaults.
 */
function newProps(doc: RbxDocument, className: string, name: string, ids: Ids): Map<string, Prop> {
	const chain = classChain(className);
	const defaults = classDefaults(className, chain) ?? baseDefaults(chain);
	const peer = doc.instances.find((inst) => inst.className === className);
	const props = new Map<string, Prop>();
	if (peer) {
		for (const [key, prop] of peer.props) {
			const given = defaults.get(key);
			if (given)
				props.set(
					key,
					given.type === prop.type ? given : { type: prop.type, value: blank(prop.type) },
				);
			else props.set(key, prop.type === "Ref" ? { type: "Ref", value: null } : prop);
		}
	} else {
		for (const [key, prop] of defaults) props.set(key, prop);
		if (doc.instances.some((inst) => inst.props.has("UniqueId")))
			props.set("UniqueId", { type: "UniqueId", value: "" });
		if (isSubclassOf(className, "LuaSourceContainer"))
			props.set("ScriptGuid", { type: "String", value: new Uint8Array(0) });
	}
	props.set("Name", { type: props.get("Name")?.type ?? "String", value: utf8.encode(name) });
	renew(props, ids);
	return props;
}

const isBytes = (type: Prop["type"]): boolean => type === "String" || type === "SharedString";

/**
 * Makes new trees `doc`'s own: see a restore's `fresh`. A binary place
 * keeps one column for each property of a class, so a property only the model
 * has is given to the place's others of the class too, as each starts with it.
 */
function freshen(doc: RbxDocument, trees: readonly RbxInstance[], ids: Ids): void {
	const made = new Map<string, RbxInstance[]>();
	for (const inst of walk(trees)) {
		const list = made.get(inst.className);
		if (list) list.push(inst);
		else made.set(inst.className, [inst]);
	}
	for (const [className, list] of made) {
		const start = newProps(doc, className, className, ids);
		const chain = classChain(className);
		const defaults = classDefaults(className, chain) ?? baseDefaults(chain);
		const types = new Map([...start].map(([key, prop]) => [key, prop.type]));
		for (const inst of list)
			for (const [key, prop] of inst.props) if (!types.has(key)) types.set(key, prop.type);
		const given = (key: string, type: Prop["type"]): Prop => {
			const held = start.get(key) ?? defaults.get(key);
			return held?.type === type ? held : { type, value: blank(type) };
		};
		for (const inst of list) {
			for (const [key, type] of types) {
				const own = inst.props.get(key);
				if (own?.type === type) continue;
				// The same bytes, kept another way: a place may have its Tags as shared strings.
				const same = own && isBytes(own.type) && isBytes(type) && own.value instanceof Uint8Array;
				inst.props.set(key, same ? { type, value: own.value } : given(key, type));
			}
			inst.props.set("Name", { type: types.get("Name")!, value: utf8.encode(inst.name) });
			renew(inst.props, ids);
		}
		if (doc.format !== "binary") continue;
		for (const other of doc.instances)
			if (other.className === className)
				for (const [key, type] of types)
					if (!other.props.has(key)) other.props.set(key, given(key, type));
	}
}

/** `name`, or `name` numbered where a child of `parent` has it already. */
const freeNameIn = (parent: RbxInstance, name: string) =>
	nextFreeName(
		name,
		parent.children.map((child) => child.name),
	);

/** What a change did to the document, which is then what the file should hold. */
interface Applied {
	/** Instances it made, each parent before its children. */
	added: RbxInstance[];
	/** Instances it took out, with everything under them. */
	removed: Set<RbxInstance>;
	/**
	 * Instances whose references changed: to a removed one, now pointing at
	 * nothing, or for a restore, at what is back.
	 */
	cleared: Set<RbxInstance>;
	/** Each reference a deletion cleared, for the restore that undoes it. */
	clearedRefs: { holder: RbxInstance; prop: string; target: RbxInstance }[];
	/** For a duplicate, each instance copied and its copy, parents first. */
	copies: Map<RbxInstance, RbxInstance>;
	/** The instance made or moved. */
	focus: RbxInstance | undefined;
	/** Instances put in front of a sibling, rather than after the rest, and that sibling. */
	placed?: { moving: RbxInstance[]; before: RbxInstance };
	/** Instances the place had that are put in another now. */
	moved: Set<RbxInstance>;
	/** For a group, an ungroup or an arrange: where each instance went, and what undoes it. */
	arranged?: Arranged;
	/** Of those taken out, which new one what pointed at each points at now. */
	instead?: ReadonlyMap<RbxInstance, RbxInstance>;
	/** The properties set on each instance that has another value now. */
	edited: Map<RbxInstance, Set<string>>;
	/** Where a deleted or moved instance was: its parent, and the child after it. */
	was?: { parent: RbxInstance; next: RbxInstance | undefined };
}

/** Takes `inst` out of its parent's children, and says where it was. */
function detach(inst: RbxInstance): { parent: RbxInstance; next: RbxInstance | undefined } {
	const parent = inst.parent!;
	const siblings = parent.children;
	const at = siblings.indexOf(inst);
	siblings.splice(at, 1);
	return { parent, next: siblings[at] };
}

/** `inst` among `parent`'s children: in front of `before`, or last. */
function attach(inst: RbxInstance, parent: RbxInstance, before: RbxInstance | undefined) {
	inst.parent = parent;
	const at = before ? parent.children.indexOf(before) : -1;
	if (at === -1) parent.children.push(inst);
	else parent.children.splice(at, 0, inst);
}

/** What pointed at an instance `applied` removed points at nothing, as Studio does. */
function clearRefs(
	doc: RbxDocument,
	applied: Applied,
	refers: (className: string) => boolean,
): void {
	for (const inst of doc.instances) {
		if (!refers(inst.className)) continue;
		for (const [name, prop] of inst.props)
			if (prop.type === "Ref" && applied.removed.has(prop.value as RbxInstance)) {
				inst.props.set(name, { type: "Ref", value: null });
				applied.cleared.add(inst);
				applied.clearedRefs.push({
					holder: inst,
					prop: name,
					target: prop.value as RbxInstance,
				});
			}
	}
}

/** What an instance of `className` starts with. */
function startOf(className: string): Map<string, Prop> {
	const chain = classChain(className);
	return classDefaults(className, chain) ?? baseDefaults(chain);
}

/**
 * What an instance holds of a property its file says nothing of: what its
 * class starts with. Nothing is not that: a part would stop colliding.
 */
function unsaid(starts: ReadonlyMap<string, Prop>, key: string, type: Prop["type"]): Prop {
	const held = starts.get(key);
	return held?.type === type ? held : { type, value: blank(type) };
}

/**
 * Trees taken from the place, or a file, made `doc`'s again, each instance
 * noted as added. Peers in a binary place share one column for each property:
 * an instance back takes the columns its class has now, as a new one does.
 */
function readmit(doc: RbxDocument, trees: readonly RbxInstance[], ids: Ids, applied: Applied) {
	const peers = new Map<string, RbxInstance>();
	for (const inst of doc.instances) if (!peers.has(inst.className)) peers.set(inst.className, inst);
	// A column its class was given since holds what one without it had, as it did for the others.
	const starts = new Map<string, Map<string, Prop>>();
	const start = (className: string): Map<string, Prop> => {
		let own = starts.get(className);
		if (!own) starts.set(className, (own = startOf(className)));
		return own;
	};
	for (const inst of walk(trees)) {
		inst.service = false;
		inst.ref = ids.ref();
		const peer = doc.format === "binary" ? peers.get(inst.className) : undefined;
		if (peer) {
			for (const [key, { type }] of peer.props) {
				if (inst.props.has(key)) continue;
				inst.props.set(key, unsaid(start(inst.className), key, type));
			}
			for (const key of [...inst.props.keys()]) if (!peer.props.has(key)) inst.props.delete(key);
		}
		applied.added.push(inst);
	}
}

/** `change` made on the document, its `makes` among `applied.added` already: see `instanceArrange.ts`. */
function applyArrange(
	doc: RbxDocument,
	change: Arrange<RbxInstance>,
	applied: Applied,
	refers: (className: string) => boolean,
): void {
	const problem = arrangeProblem(change);
	if (problem) throw new RbxError(problem);
	// Before anything is put in them, which would number them otherwise.
	const made = madeIn(change.makes);
	for (const one of change.inPlaceOf ?? []) made(one);
	const arranged = arrange(change);
	applied.arranged = arranged;
	const fresh = new Set(change.makes);
	for (const { inst } of arranged.puts) if (!fresh.has(inst)) applied.moved.add(inst);
	if (change.removes.length) {
		for (const inst of walk(change.removes)) applied.removed.add(inst);
		doc.instances = doc.instances.filter((inst) => !applied.removed.has(inst));
		clearRefs(doc, applied, refers);
		if (applied.clearedRefs.length) arranged.undo.repoint = applied.clearedRefs;
	}
	const instead = new Map<RbxInstance, RbxInstance>();
	for (const { was, ...one } of change.inPlaceOf ?? []) {
		const now = made(one);
		if (now) instead.set(was, now);
	}
	for (const { holder, prop, target } of applied.clearedRefs) {
		const now = instead.get(target);
		if (now) holder.props.set(prop, { type: "Ref", value: now });
	}
	for (const { holder, prop, target } of change.repoint ?? []) {
		const was = applied.clearedRefs.find((ref) => ref.holder === holder && ref.prop === prop);
		if (was) instead.set(was.target, target);
		holder.props.set(prop, { type: "Ref", value: target });
		applied.cleared.add(holder);
	}
	applied.instead = instead;
	const were = (change.sets ?? []).map(({ inst, prop, to }): Setting<RbxInstance> => {
		const was = inst.props.get(prop);
		if (was?.type !== to.type || applied.removed.has(inst))
			throw new RbxError(`${inst.name} has no ${prop} to set`);
		inst.props.set(prop, to);
		const own = applied.edited.get(inst);
		if (own) own.add(prop);
		else applied.edited.set(inst, new Set([prop]));
		return { inst, prop, to: was };
	});
	// Last first: one set twice is what it was before the first.
	if (were.length) arranged.undo.sets = were.reverse();
	applied.focus = change.makes[0];
}

/**
 * Makes `change` on `doc`. `refers` says whether an instance of a class may
 * hold a reference, where the file's index knows: on a large place nearly
 * none does, and every property of every instance was looked at to find the
 * few that pointed at what a deletion took.
 */
function apply(
	doc: RbxDocument,
	change: InstanceChange<RbxInstance>,
	ids: Ids,
	refers: (className: string) => boolean = () => true,
): Applied {
	const applied: Applied = {
		added: [],
		removed: new Set(),
		cleared: new Set(),
		clearedRefs: [],
		copies: new Map(),
		moved: new Set(),
		edited: new Map(),
		focus: undefined,
	};
	switch (change.kind) {
		case "add": {
			const { parent, className } = change;
			const name = change.numbered ? freeNameIn(parent, change.name) : change.name;
			const props = newProps(doc, className, name, ids);
			for (const [key, given] of change.values ?? []) {
				const held = props.get(key);
				props.set(key, { type: held?.type ?? given.type, value: given.value });
				// A binary place keeps one column for each property of a class: the
				// others of the class hold, in one this instance brings, what they
				// had while the file said nothing of it.
				if (!held && doc.format === "binary") {
					const had = unsaid(startOf(className), key, given.type);
					for (const other of doc.instances)
						if (other.className === className && !other.props.has(key)) other.props.set(key, had);
				}
			}
			const inst: RbxInstance = {
				className,
				name,
				parent,
				children: [],
				props,
				service: false,
				ref: ids.ref(),
			};
			parent.children.push(inst);
			applied.added.push(inst);
			applied.focus = inst;
			break;
		}
		case "delete": {
			for (const inst of walk([change.target])) applied.removed.add(inst);
			applied.was = detach(change.target);
			doc.instances = doc.instances.filter((inst) => !applied.removed.has(inst));
			clearRefs(doc, applied, refers);
			break;
		}
		case "move": {
			const { target, parent, before } = change;
			applied.was = detach(target);
			attach(target, parent, before);
			if (before) applied.placed = { moving: [target], before };
			applied.moved.add(target);
			applied.focus = target;
			break;
		}
		case "restore": {
			const { tree, parent, before } = change;
			if (change.fresh) freshen(doc, [tree], ids);
			attach(tree, parent, before);
			readmit(doc, [tree], ids, applied);
			for (const { holder, prop, target } of change.repoint ?? []) {
				holder.props.set(prop, { type: "Ref", value: target });
				applied.cleared.add(holder);
			}
			if (before) applied.placed = { moving: [...applied.added], before };
			applied.focus = tree;
			break;
		}
		case "duplicate": {
			const copy = (from: RbxInstance, parent: RbxInstance): RbxInstance => {
				const props = new Map(from.props);
				renew(props, ids);
				const inst: RbxInstance = {
					className: from.className,
					name: from.name,
					parent,
					children: [],
					props,
					service: false,
					ref: ids.ref(),
				};
				applied.copies.set(from, inst);
				applied.added.push(inst);
				for (const child of from.children) inst.children.push(copy(child, inst));
				return inst;
			};
			const { target } = change;
			const siblings = target.parent!.children;
			const root = copy(target, target.parent!);
			// The copy alone is numbered, never what is inside it: those have
			// the siblings the originals have.
			const name = change.numbered ? freeNameIn(target.parent!, target.name) : target.name;
			if (name !== target.name) {
				root.name = name;
				root.props.set("Name", {
					type: root.props.get("Name")?.type ?? "String",
					value: utf8.encode(name),
				});
			}
			siblings.splice(siblings.indexOf(target) + 1, 0, root);
			const { by } = change;
			if (by)
				for (const { inst, stored, value } of worldFrames([root])) {
					const frame = value as CFrameValue;
					// As the file keeps it, 32 bits a number.
					const position = frame.position.map((v, a) =>
						Math.fround(v + by[a]),
					) as CFrameValue["position"];
					inst.props.set(stored, {
						type: inst.props.get(stored)!.type,
						value: { ...frame, position },
					});
				}
			// A reference inside the copied tree points into the copy.
			for (const inst of applied.added)
				for (const [name, prop] of inst.props) {
					const to =
						prop.type === "Ref" ? applied.copies.get(prop.value as RbxInstance) : undefined;
					if (to) inst.props.set(name, { type: "Ref", value: to });
				}
			applied.focus = root;
			break;
		}
		case "group": {
			const { targets, className } = change;
			const parent = sharedParent(topsOf(targets))!;
			const name = change.numbered ? freeNameIn(parent, className) : className;
			const group: RbxInstance = {
				className,
				name,
				parent: null,
				children: [],
				props: newProps(doc, className, name, ids),
				service: false,
				ref: ids.ref(),
			};
			applied.added.push(group);
			applyArrange(doc, groupArrange(targets, group), applied, refers);
			break;
		}
		case "ungroup":
			applyArrange(doc, ungroupArrange(change.targets), applied, refers);
			break;
		case "tile": {
			const made = (className: string, name: string, props: Map<string, Prop>): RbxInstance => ({
				className,
				name,
				parent: null,
				children: [],
				props,
				service: false,
				ref: ids.ref(),
			});
			const folder = made("Folder", change.name, newProps(doc, "Folder", change.name, ids));
			const tiled = tileArrange(change.targets, folder, change.places, (from, parent) => {
				const props = new Map(from.props);
				renew(props, ids);
				return { ...made(from.className, from.name, props), parent };
			});
			applied.added.push(folder);
			for (const inst of tiled.copies) applied.added.push(inst);
			applyArrange(doc, tiled.change, applied, refers);
			break;
		}
		case "arrange":
			if (change.fresh) freshen(doc, change.makes, ids);
			readmit(doc, change.makes, ids, applied);
			applyArrange(doc, change, applied, refers);
			break;
	}
	for (const inst of applied.added) doc.instances.push(inst);
	return applied;
}

// ---------------------------------------------------------------------------
// The change, in the file
// ---------------------------------------------------------------------------

/**
 * A document a caller keeps as the reading of a place, given to
 * `changeInstances` with that place's bytes so the place is not read again
 * to change it. The change is made on the document itself. `changed` is set
 * once it has been touched: from then the caller keeps it no longer, whether
 * `changeInstances` returns or throws. When it returns, `takeReadBack` has
 * the reading of the place written: this document, where the write could be
 * checked without reading the place, and otherwise a reading of it.
 */
export interface KeptDocument {
	doc: RbxDocument;
	changed?: boolean;
}

/** What `changeInstances` answers. */
interface Made {
	bytes: Uint8Array;
	ref: InstanceRef | undefined;
	undo: InstanceChange<RbxInstance>;
	/** For a group, an ungroup or an arrange: each instance it put elsewhere, and its referent before. */
	moved?: { was: InstanceRef; inst: RbxInstance }[];
	/** Those of the place an arrange set a value of. */
	edited?: RbxInstance[];
}

/** `doc`'s layout, when `doc` is the reading of these bytes. */
function layoutFor(doc: RbxDocument, bytes: Uint8Array): BinaryLayout | undefined {
	const layout = doc.format === "binary" ? layoutOf(doc) : undefined;
	return layout && sameBytes(layout.source, bytes) ? layout : undefined;
}

/**
 * The place with `change` made, the referent of the instance it made or
 * moved, and the change that undoes it, naming instances as the new file
 * does. Throws `RbxError`, leaving nothing changed, for a change Studio would
 * not make or a place this cannot write it into.
 *
 * `kept`, the caller's reading of `bytes`, is changed in place of a new
 * reading of them, where it is a binary place's and still the reading of
 * these bytes: see `KeptDocument`. The place written from it is checked where
 * it changed (`instanceCheck.ts`). Where that check says nothing, or the
 * place could not be written from it, the document is let go and the change
 * is made again from the bytes alone, as it is without one: read, written
 * and read back whole.
 */
export function changeInstances(
	bytes: Uint8Array,
	change: InstanceChange,
	kept?: KeptDocument,
): Made {
	const layout = kept ? layoutFor(kept.doc, bytes) : undefined;
	if (kept && layout) {
		// A tree put back is fitted to the document it goes into. Each of its
		// instances is given a map of its own for that, and has the one it came
		// with again if the change is to be made a second time.
		const tree = [...walk(broughtBy(change))].map(
			(inst) => [inst, inst.props, inst.children] as const,
		);
		for (const [inst, props, children] of tree) {
			inst.props = new Map(props);
			inst.children = [...children];
		}
		const made = changeDocument(bytes, change, kept.doc, { layout, kept });
		if (made) return made;
		for (const [inst, props, children] of tree) {
			inst.props = props;
			inst.children = children;
		}
	}
	return changeDocument(bytes, change, readRbx(bytes)) as Made;
}

/** The trees a change brings to the place from outside it. */
function broughtBy(change: InstanceChange): readonly RbxInstance[] {
	if (change.kind === "restore") return [change.tree];
	return change.kind === "arrange" ? change.makes : [];
}

/**
 * `change` made on `doc`, the reading of `bytes`, and in the place. With
 * `own`, the document is one a caller keeps and `own.layout` its layout:
 * undefined, the document spoilt, where the place could not be written from
 * it or what was written could not be checked. Without, never undefined.
 */
function changeDocument(
	bytes: Uint8Array,
	change: InstanceChange,
	doc: RbxDocument,
	own?: { layout: BinaryLayout; kept: KeptDocument },
): Made | undefined {
	const layout = own?.layout;
	const byRef: ReadonlyMap<InstanceRef, RbxInstance> = layout
		? layout.byRef
		: new Map(doc.instances.map((inst) => [inst.ref as InstanceRef, inst]));
	const find = (ref: InstanceRef) => {
		const inst = ref === undefined ? undefined : byRef.get(ref);
		if (!inst) throw new RbxError("That instance is no longer in the place");
		return inst;
	};
	const maybe = (ref: InstanceRef | undefined) => (ref === undefined ? undefined : find(ref));
	// What a tree brought points at outside itself, found in this reading of the file.
	for (const inst of walk(broughtBy(change)))
		for (const [name, prop] of inst.props) {
			if (prop.type === "Ref" && isOutside(prop.value))
				inst.props.set(name, { type: "Ref", value: find(prop.value.outside) });
			const content = prop.value as { object?: unknown } | null;
			if (prop.type === "Content" && content && isOutside(content.object))
				inst.props.set(name, {
					type: "Content",
					value: { ...content, object: find(content.object.outside) },
				});
		}
	const pointed = (repoint: { holder: InstanceRef; prop: string; target: RbxInstance }[] = []) =>
		repoint.map((r) => ({ ...r, holder: find(r.holder) }));
	let resolved: InstanceChange<RbxInstance>;
	switch (change.kind) {
		case "add":
			resolved = { ...change, parent: find(change.parent) };
			break;
		case "move":
			resolved = {
				...change,
				target: find(change.target),
				parent: find(change.parent),
				before: maybe(change.before),
			};
			break;
		case "restore":
			resolved = {
				...change,
				parent: find(change.parent),
				before: maybe(change.before),
				repoint: pointed(change.repoint),
			};
			break;
		case "group":
		case "ungroup":
		case "tile":
			resolved = { ...change, targets: change.targets.map(find) };
			break;
		case "arrange": {
			const one = (item: InstanceRef | MadeAt) => (typeof item === "object" ? item : find(item));
			resolved = {
				...change,
				puts: change.puts.map(({ item, parent, before }) => ({
					item: one(item),
					parent: one(parent),
					...(before === undefined
						? {}
						: { before: typeof before === "object" ? before : find(before) }),
				})),
				removes: change.removes.map(find),
				repoint: pointed(change.repoint),
				inPlaceOf: change.inPlaceOf?.map((one) => ({ ...one, was: find(one.was) })),
				sets: change.sets?.map((one) => ({ ...one, inst: find(one.inst) })),
			};
			break;
		}
		default:
			resolved = { ...change, target: find(change.target) };
	}
	const problem = changeProblem(resolved);
	if (problem) throw new RbxError(problem);

	const before = [...doc.instances];
	let applied: Applied;
	let out: Uint8Array;
	let moved: Made["moved"];
	const make = (refers?: (className: string) => boolean): Applied => {
		const made = apply(doc, resolved, idsFor(doc), refers);
		// Now, as writing the place may give an instance another referent.
		if (made.arranged) moved = [...made.moved].map((inst) => ({ was: inst.ref!, inst }));
		return made;
	};
	if (own && layout) {
		// From here the document kept is the reading of neither place, until
		// the place written has been checked and the document made its reading.
		own.kept.changed = true;
		const columns = new Map<string, Column[]>();
		try {
			applied = make(refersBy(layout));
			out = writeBinary(bytes, before, doc, applied, layout, columns);
		} catch {
			// Whatever it was, a new reading of the place meets it too, or does not.
			return undefined;
		}
		const checked = checkChange(bytes, out, doc, layout, applied);
		if (!checked) return undefined;
		applyChange(checked);
		keepColumns(checked, columns);
		keepReadBack(out, doc);
	} else {
		applied = make();
		out =
			doc.format === "binary"
				? writeBinary(bytes, before, doc, applied)
				: utf8.encode(writeXml(text.decode(bytes), resolved, applied));
		// The reading that checked the write is the host's next one of these bytes.
		keepReadBack(out, readsBack(out, doc));
	}
	// Read after writing: a binary place's referents may have moved to close a gap.
	let undo: InstanceChange<RbxInstance>;
	if (applied.arranged) undo = applied.arranged.undo;
	else if (resolved.kind === "delete") {
		const { parent, next } = applied.was!;
		undo = {
			kind: "restore",
			parent,
			...(next ? { before: next } : {}),
			tree: resolved.target,
			...(applied.clearedRefs.length ? { repoint: applied.clearedRefs } : {}),
		};
	} else if (resolved.kind === "move") {
		const { parent, next } = applied.was!;
		undo = { kind: "move", target: resolved.target, parent, ...(next ? { before: next } : {}) };
	} else undo = { kind: "delete", target: applied.focus! };
	return {
		bytes: out,
		ref: applied.focus?.ref,
		undo,
		...(moved ? { moved } : {}),
		...(applied.edited.size ? { edited: [...applied.edited.keys()] } : {}),
	};
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

/**
 * Keeps the columns each class was just written from, for the next change to
 * write it from (`gatheredOf`): all but its references, which a change sets,
 * and each new instance's value as the file reads it, which the document now
 * has.
 */
function keepColumns(checked: CheckedChange, columns: ReadonlyMap<string, Column[]>): void {
	const { to } = checked;
	const classOf = (className: string) => {
		const id = to.ids.get(className);
		return id === undefined ? undefined : to.classes.get(id);
	};
	for (const [className, written] of columns) {
		const cls = classOf(className);
		if (!cls) continue;
		const kept = new Map<string, GatheredColumn>();
		for (const { name, type, values } of written)
			if (type !== "Ref" && values.length === cls.instances.length)
				kept.set(name, { type, values });
		keepGathered(cls, kept);
	}
	for (const inst of checked.names.keys()) {
		const cls = classOf(inst.className);
		const kept = cls && gatheredOf(cls);
		const slot = cls && slotIn(cls, inst);
		if (!kept || slot === undefined) continue;
		for (const [name, column] of kept) column.values[slot] = inst.props.get(name)?.value;
	}
}

/**
 * Whether an instance of a class may hold a reference, by the file's index:
 * its class has a column of them, or is not one the file has, which a new
 * instance's may be.
 */
function refersBy(layout: BinaryLayout): (className: string) => boolean {
	const referring = new Set<string>();
	for (const entry of layout.chunks)
		if (entry.name === "PROP" && entry.type === 19) {
			const cls = layout.classes.get(entry.classId as number);
			if (cls) referring.add(cls.name);
		}
	return (className) => referring.has(className) || !layout.ids.has(className);
}

/**
 * `layout`, the index of `bytes`' chunks that came with the document, when
 * the file is framed as it says: the same chunks, each where it has it.
 */
function indexOf(
	chunks: readonly Chunk[],
	bytes: Uint8Array,
	layout: BinaryLayout | undefined,
): BinaryLayout | undefined {
	if (layout?.chunks.length !== chunks.length) return undefined;
	for (let at = 0; at < chunks.length; at++)
		if (
			chunks[at].name !== layout.chunks[at].name ||
			chunks[at].whole.byteOffset - bytes.byteOffset !== layout.at[at] ||
			chunks[at].whole.length !== layout.sizes[at]
		)
			return undefined;
	return layout;
}

/**
 * The binary place with the change `applied` to `doc` made in it. `layout`
 * is the document's, where it came with one. `columns` is given each class
 * written again, by name, with the columns it was written from.
 */
function writeBinary(
	bytes: Uint8Array,
	before: readonly RbxInstance[],
	doc: RbxDocument,
	applied: Applied,
	layout?: BinaryLayout,
	columns?: Map<string, Column[]>,
): Uint8Array {
	const chunks = readChunks(bytes);
	// What each chunk is, by the index where there is one: a chunk is opened
	// only where its payload is wanted, not every chunk of the place to find
	// which class each is of.
	const index = indexOf(chunks, bytes, layout);
	const opened: (Uint8Array | undefined)[] = [];
	const open = (at: number): Uint8Array => {
		opened[at] ??= chunkData(chunks[at]);
		return opened[at] as Uint8Array;
	};
	const label = (data: Uint8Array) => text.decode(data.subarray(8, 8 + u32(data, 4)));

	// The file's classes by number, and a property of each the reader skipped.
	const classOf = new Map<number, string>();
	const unread = new Map<string, string>();
	const sample = new Map<string, RbxInstance>();
	for (const inst of before) if (!sample.has(inst.className)) sample.set(inst.className, inst);
	/** The class each INST and PROP chunk is of, by its number. */
	const classIds: (number | undefined)[] = [];
	chunks.forEach((chunk, at) => {
		if (chunk.name !== "INST" && chunk.name !== "PROP") return;
		const entry = index?.chunks[at];
		const id = entry?.classId ?? u32(open(at), 0);
		classIds[at] = id;
		if (chunk.name === "INST") {
			classOf.set(id, index?.classes.get(id)?.name ?? label(open(at)));
			return;
		}
		const className = classOf.get(id);
		const prop = entry?.prop ?? label(open(at));
		const one = className === undefined ? undefined : sample.get(className);
		if (className && one && !one.props.has(prop) && !unread.has(className))
			unread.set(className, prop);
	});
	const idOfFile = new Map([...classOf].map(([id, name]) => [name, id]));

	// Every class with an instance left, and those this change touched.
	const members = new Map<string, RbxInstance[]>();
	for (const inst of doc.instances) {
		const list = members.get(inst.className);
		if (list) list.push(inst);
		else members.set(inst.className, [inst]);
	}
	const touched = new Set<string>();
	for (const inst of [...applied.added, ...applied.removed, ...applied.cleared])
		touched.add(inst.className);
	/** Columns of each class with a value set: written from the document, not from what the last change kept. */
	const set = new Map<string, Set<string>>();
	for (const [inst, props] of applied.edited) {
		touched.add(inst.className);
		set.set(inst.className, new Set([...(set.get(inst.className) ?? []), ...props]));
	}

	// Referents run from nought to one short of the count, or Studio will not
	// open the file: one past the end moves into the gap a deleted one left,
	// and its class, and every class pointing at it, is written again.
	const count = doc.instances.length;
	const byFileRef = new Map(doc.instances.map((inst) => [inst.ref as number, inst]));
	const usedRefs = new Set<number>();
	for (const inst of doc.instances)
		if ((inst.ref as number) < count) usedRefs.add(inst.ref as number);
	const gaps: number[] = [];
	for (let r = 0; r < count; r++) if (!usedRefs.has(r)) gaps.push(r);
	const renumbered = new Set<RbxInstance>();
	for (const inst of doc.instances)
		if ((inst.ref as number) >= count) {
			inst.ref = gaps.shift()!;
			renumbered.add(inst);
			touched.add(inst.className);
		}
	if (renumbered.size) {
		const refers = index ? refersBy(index) : () => true;
		for (const inst of doc.instances) {
			if (touched.has(inst.className) || !refers(inst.className)) continue;
			for (const prop of inst.props.values())
				if (prop.type === "Ref" && renumbered.has(prop.value as RbxInstance)) {
					touched.add(inst.className);
					break;
				}
		}
	}
	const rewritten = [...touched].filter((name) => members.has(name));
	// One taken out by an ungroup is put back by its undo, from what was read of it.
	const held = applied.arranged ? [...applied.removed].map((inst) => inst.className) : [];
	for (const name of new Set([...rewritten, ...held])) {
		const prop = unread.get(name);
		if (prop)
			throw new RbxError(
				`${name}.${prop} is stored in a way Roswaal does not read yet, so the place was left as it was`,
			);
	}

	// Class numbers run from nought with no gaps: a new class takes the place
	// of an emptied one, and a class numbered past the end moves into the rest.
	const total = members.size;
	const idOf = new Map<string, number>();
	for (const [name, id] of idOfFile) if (members.has(name)) idOf.set(name, id);
	const used = new Set(idOf.values());
	const holes: number[] = [];
	for (let id = 0; id < total; id++) if (!used.has(id)) holes.push(id);
	const newClasses = [...members.keys()].filter((name) => !idOfFile.has(name));
	for (const name of newClasses) idOf.set(name, holes.shift()!);
	for (const [name, id] of idOf) if (id >= total) idOf.set(name, holes.shift()!);

	// The shared strings the file has, in its order, so the indices it holds stay right.
	// Opened when a class written again holds a shared string, and not before.
	const shared = new SharedStrings();
	const tableAt = chunks.findIndex((chunk) => chunk.name === "SSTR");
	if (tableAt !== -1)
		shared.seedWhenAsked(() => {
			const data = open(tableAt);
			let p = 8;
			const entries: { bytes: Uint8Array; hash: Uint8Array }[] = [];
			for (let i = 0; i < u32(data, 4); i++) {
				const hash = data.subarray(p, p + 16);
				const length = u32(data, p + 16);
				entries.push({ hash, bytes: data.subarray(p + 20, p + 20 + length) });
				p += 20 + length;
			}
			return entries;
		});

	const ref = new Map(doc.instances.map((inst) => [inst, inst.ref as number]));
	const written = new Map(
		rewritten.map((name) => {
			// The values of the instances the class had, where the last change kept them.
			const was = index?.classes.get(idOfFile.get(name) ?? -1);
			const all = was && gatheredOf(was);
			const kept = all && new Map([...all].filter(([prop]) => !set.get(name)?.has(prop)));
			const chunks = classChunks(
				idOf.get(name)!,
				name,
				members.get(name)!,
				ref,
				shared,
				was && kept ? { slot: (inst) => slotIn(was, inst), columns: kept } : undefined,
			);
			columns?.set(name, chunks.columns);
			return [name, chunks];
		}),
	);

	let table: Uint8Array | undefined;
	if (shared.added > 0) {
		const t = new Bytes();
		t.u32(tableAt === -1 ? 0 : u32(open(tableAt), 0));
		t.u32(shared.values.length);
		for (const v of shared.values) {
			t.bytes(v.hash);
			t.string(v.bytes);
		}
		table = sealChunk("SSTR", t.done());
	}

	// A copy: a Buffer's own `slice` is a view, and the counts were written
	// into the caller's bytes, which a document kept is then not the reading of.
	const header = new Uint8Array(bytes.subarray(0, FIRST_CHUNK));
	putU32(header, 16, total);
	putU32(header, 20, doc.instances.length);
	const parts: Uint8Array[] = [header];
	const lastInst = chunks.map((chunk) => chunk.name).lastIndexOf("INST");
	let parented = false;
	chunks.forEach((chunk, at) => {
		if (chunk.name === "SSTR") {
			parts.push(table ?? chunk.whole);
			table = undefined;
		} else if (chunk.name === "INST" || chunk.name === "PROP") {
			if (table && chunk.name === "INST") {
				parts.push(table);
				table = undefined;
			}
			const was = classIds[at] as number;
			const name = classOf.get(was)!;
			const again = written.get(name);
			const id = idOf.get(name);
			if (chunk.name === "INST" && again) parts.push(again.inst);
			else if (!again && id !== undefined) {
				// A class this change left alone, renumbered if it moved.
				if (id === was) parts.push(chunk.whole);
				else {
					const copy = open(at).slice();
					putU32(copy, 0, id);
					parts.push(sealChunk(chunk.name, copy));
				}
			}
			if (at === lastInst) for (const name of newClasses) parts.push(written.get(name)!.inst);
		} else if (chunk.name === "PRNT") {
			for (const again of written.values()) parts.push(...again.props);
			parts.push(parents(open(at), byFileRef, applied));
			parented = true;
		} else parts.push(chunk.whole);
	});
	if (!parented) throw new RbxError("the file has no PRNT chunk");
	return joined(parts);
}

/**
 * The parent table again: each pair the file had, with its parent as it now
 * is, then the new ones. Children are listed in the order of their pairs, so
 * what is placed before a sibling has its pairs moved in front of that one's.
 */
function parents(data: Uint8Array, live: Map<number, RbxInstance>, applied: Applied): Uint8Array {
	const count = u32(data, 1);
	const children = readReferents(data, 5, count);
	const added = new Set(applied.added);
	let pairs: RbxInstance[] = [];
	for (const child of children) {
		const inst = live.get(child);
		if (inst && !added.has(inst)) pairs.push(inst);
	}
	for (const inst of applied.added) pairs.push(inst);
	if (applied.arranged) pairs = arrangedPairs(pairs, applied.arranged);
	else if (applied.placed) {
		const moving = new Set(applied.placed.moving);
		pairs = pairs.filter((inst) => !moving.has(inst));
		const at = pairs.indexOf(applied.placed.before);
		pairs.splice(at === -1 ? pairs.length : at, 0, ...applied.placed.moving);
	}
	const w = new Bytes();
	w.u8(data[0]);
	w.u32(pairs.length);
	w.referents(pairs.map((inst) => inst.ref as number));
	w.referents(pairs.map((inst) => (inst.parent ? (inst.parent.ref as number) : -1)));
	return sealChunk("PRNT", w.done());
}

/** `pairs` with each instance put in front of the sibling it goes before, or after everything. */
function arrangedPairs(pairs: readonly RbxInstance[], { puts }: Arranged): RbxInstance[] {
	const moving = new Set(puts.map((put) => put.inst));
	const ahead = new Map<RbxInstance, RbxInstance[]>();
	const last: RbxInstance[] = [];
	for (const { inst, before } of puts) {
		const list = before ? ahead.get(before) : last;
		if (list) list.push(inst);
		else ahead.set(before!, [inst]);
	}
	const out: RbxInstance[] = [];
	for (const inst of pairs) {
		if (moving.has(inst)) continue;
		for (const one of ahead.get(inst) ?? []) out.push(one);
		out.push(inst);
	}
	for (const inst of last) out.push(inst);
	return out;
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

function itemsByRef(root: XmlElement): Map<string, XmlElement> {
	const out = new Map<string, XmlElement>();
	const visit = (el: XmlElement) => {
		if (el.name === "Item" && el.attrs.referent) out.set(el.attrs.referent, el);
		el.children.forEach(visit);
	};
	visit(root);
	return out;
}

/** Where an Item's text is: its opening tag to past its closing one, and the indent of its line. */
function itemSpan(source: string, el: XmlElement): { from: number; to: number; indent: string } {
	const from = source.lastIndexOf("<Item", el.start);
	const lineStart = source.lastIndexOf("\n", from) + 1;
	const lead = source.slice(lineStart, from);
	return { from, to: el.end + "</Item>".length, indent: /^[ \t]*$/.test(lead) ? lead : "" };
}

/** `from` to `to` widened to take the line break and indent before it, when it has a line of its own. */
function wholeLine(source: string, from: number, to: number, indent: string): [number, number] {
	let start = from - indent.length;
	if (source[start - 1] === "\n") start--;
	if (source[start - 1] === "\r") start--;
	return source.slice(start, from).trim() === "" ? [start, to] : [from, to];
}

/** A name as XML text. It holds no control characters (`nameProblem`). */
const escapeName = (name: string) =>
	name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The source with `item(indent)` as the last child of the Item `parent` names. */
function insertChild(
	source: string,
	parent: string,
	item: (indent: string, newline: string) => string,
): string {
	const el = itemsByRef(parseXml(source)).get(parent);
	if (!el) throw new RbxError("That instance is no longer in the place");
	const { indent } = itemSpan(source, el);
	const at = el.end;
	const newline = source.includes("\r\n") ? "\r\n" : "\n";
	const laidOut = source.slice(at - indent.length - 1, at) === `\n${indent}`;
	if (!laidOut) return source.slice(0, at) + item("", "") + source.slice(at);
	return `${source.slice(0, at)}\t${item(`${indent}\t`, newline)}${newline}${indent}${source.slice(at)}`;
}

/** The source with `item(indent)` just in front of the Item `sibling` names, on a line of its own where that is. */
function insertBefore(
	source: string,
	sibling: string,
	item: (indent: string, newline: string) => string,
): string {
	const el = itemsByRef(parseXml(source)).get(sibling);
	if (!el) throw new RbxError("That instance is no longer in the place");
	const { from, indent } = itemSpan(source, el);
	const newline = source.includes("\r\n") ? "\r\n" : "\n";
	const laidOut = source.slice(from - indent.length - 1, from) === `\n${indent}`;
	if (!laidOut) return source.slice(0, from) + item("", "") + source.slice(from);
	return `${source.slice(0, from)}${item(indent, newline)}${newline}${indent}${source.slice(from)}`;
}

/** The source with `item` as a child of `parent`: in front of `before`, or last. */
function placeChild(
	source: string,
	parent: RbxInstance,
	before: RbxInstance | undefined,
	item: (indent: string, newline: string) => string,
): string {
	return before
		? insertBefore(source, String(before.ref), item)
		: insertChild(source, String(parent.ref), item);
}

/** Splices, made from the last back so each one's place stays right. */
function spliced(source: string, edits: { from: number; to: number; text: string }[]): string {
	let out = source;
	for (const e of [...edits].sort((a, b) => b.from - a.from))
		out = out.slice(0, e.from) + e.text + out.slice(e.to);
	return out;
}

/**
 * An instance as an Item of its own, what is in it as `child` writes each: the
 * same way, or as the file has it.
 */
function xmlItem(
	inst: RbxInstance,
	indent: string,
	nl: string,
	shared: SharedStrings,
	child: (inst: RbxInstance, indent: string) => string = (one, at) => xmlItem(one, at, nl, shared),
): string {
	const referent = (i: RbxInstance) => (typeof i.ref === "string" ? i.ref : undefined);
	const tab = nl ? "\t" : "";
	const props = [...inst.props]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([name, prop]) => xmlProperty(inst.className, name, prop, referent, shared));
	return [
		`<Item class="${inst.className}" referent="${inst.ref}">`,
		`${indent}${tab}<Properties>`,
		...props.map((p) => `${indent}${tab}${tab}${p}`),
		`${indent}${tab}</Properties>`,
		...inst.children.map((one) => `${indent}${tab}${child(one, indent + tab)}`),
		`${indent}</Item>`,
	].join(nl);
}

interface Splice {
	from: number;
	to: number;
	text: string;
}

/** `spliced` in one pass, for several thousand edits of a large file: none over another. */
function splicedOnce(source: string, edits: readonly Splice[]): string {
	const parts: string[] = [];
	let at = 0;
	for (const e of [...edits].sort((a, b) => a.from - b.from || a.to - b.to)) {
		parts.push(source.slice(at, e.from), e.text);
		at = e.to;
	}
	parts.push(source.slice(at));
	return parts.join("");
}

/**
 * The XML place with its instances put where `arranged` put them, in one
 * reading of its text. An Item moved is the text it was, the layout's lines
 * indented to where it is now; no line inside a value is touched.
 */
function arrangeXml(source: string, applied: Applied, arranged: Arranged): string {
	const items = itemsByRef(parseXml(source));
	const elementOf = (inst: RbxInstance) => {
		const el = items.get(String(inst.ref));
		if (!el) throw new RbxError(`${inst.name} has no referent in the file`);
		return el;
	};
	const propsOf = (el: XmlElement) =>
		el.children.find((c) => c.name === "Properties")?.children ?? [];
	const nl = source.includes("\r\n") ? "\r\n" : "\n";
	const { puts, undo } = arranged;
	const added = new Set(applied.added);

	// The references this change sets: to one taken out, and back to one put back.
	const refs: Splice[] = [];
	for (const holder of applied.cleared)
		for (const el of propsOf(elementOf(holder))) {
			const prop = holder.props.get(el.attrs.name);
			if (el.name !== "Ref" || prop?.type !== "Ref") continue;
			const to = prop.value as RbxInstance | null;
			const now = to ? String(to.ref) : "null";
			if (el.text.trim() !== now) refs.push({ from: el.start, to: el.end, text: now });
		}
	// And the values it sets, each the text its element then holds.
	for (const [inst, props] of applied.edited)
		for (const prop of props) {
			const el = propsOf(elementOf(inst)).find((one) => one.attrs.name === prop);
			if (!el) throw new RbxError(`${inst.name} has no ${prop} in the file`);
			const now = inst.props.get(prop) as Prop;
			const text = xmlProperty(inst.className, prop, now, () => undefined, new SharedStrings());
			refs.push({
				from: el.start,
				to: el.end,
				text: text.slice(text.indexOf(">") + 1, text.lastIndexOf("<")),
			});
		}
	refs.sort((a, b) => a.from - b.from);

	/** Where the text of each value in `el` is, in order: a line break in one is not the layout's. */
	const valuesIn = (el: XmlElement, out: [number, number][]) => {
		if (el.children.length === 0) out.push([el.start, el.end]);
		for (const child of el.children) valuesIn(child, out);
	};
	/** A moved Item's text, laid out at `indent`, with any reference in it that this change sets. */
	const textOf = (inst: RbxInstance, indent: string): string => {
		const el = elementOf(inst);
		const span = itemSpan(source, el);
		const edits: Splice[] = [];
		if (span.indent && span.indent !== indent) {
			const values: [number, number][] = [];
			valuesIn(el, values);
			const line = `\n${span.indent}`;
			let k = 0;
			for (
				let at = source.indexOf(line, span.from);
				at !== -1 && at < span.to;
				at = source.indexOf(line, at + 1)
			) {
				while (k < values.length && values[k][1] <= at) k++;
				if (k < values.length && values[k][0] <= at) continue;
				if (refs.some((edit) => edit.from <= at && at < edit.to)) continue;
				edits.push({ from: at + 1, to: at + line.length, text: indent });
			}
		}
		for (const edit of refs) if (edit.from >= span.from && edit.to <= span.to) edits.push(edit);
		const text = source.slice(span.from, span.to);
		if (edits.length === 0) return text;
		return splicedOnce(
			text,
			edits.map((e) => ({ from: e.from - span.from, to: e.to - span.from, text: e.text })),
		);
	};

	const shared = new SharedStrings();
	const itemOf = (inst: RbxInstance, indent: string, lines: string): string =>
		added.has(inst)
			? xmlItem(inst, indent, lines, shared, (child, at) => itemOf(child, at, lines))
			: textOf(inst, indent);

	// One taken out is written again by the undo, from what was read of it.
	for (const inst of applied.removed)
		for (const el of propsOf(elementOf(inst)))
			if (el.attrs.name !== undefined && !inst.props.has(el.attrs.name))
				throw new RbxError(
					`${inst.className}.${el.attrs.name} is stored in a way Roswaal does not read yet, so the place was left as it was`,
				);

	// Everything that leaves its parent is cut out; what is in one taken out goes with it.
	const cuts: Splice[] = [];
	for (const { item, parent } of undo.puts) {
		if ("made" in parent) continue;
		const span = itemSpan(source, elementOf("made" in item ? undo.makes[item.made] : item));
		const [from, to] = wholeLine(source, span.from, span.to, span.indent);
		cuts.push({ from, to, text: "" });
	}
	cuts.sort((a, b) => a.from - b.from);

	// What goes to one place goes there together, in order.
	const ahead = new Map<RbxInstance, RbxInstance[]>();
	const last = new Map<RbxInstance, RbxInstance[]>();
	for (const { inst, parent, before } of puts) {
		if (added.has(parent)) continue;
		const spot = before ? ahead : last;
		const here = spot.get(before ?? parent);
		if (here) here.push(inst);
		else spot.set(before ?? parent, [inst]);
	}
	const edits = [...cuts];
	const putIn = (by: RbxInstance, here: readonly RbxInstance[], inFront: boolean) => {
		const el = elementOf(by);
		const { from, indent } = itemSpan(source, el);
		const at = inFront ? from : el.end;
		const laidOut = source.slice(at - indent.length - 1, at) === `\n${indent}`;
		const each = (inst: RbxInstance) => {
			if (!laidOut) return itemOf(inst, "", "");
			const text = inFront ? itemOf(inst, indent, nl) : `\t${itemOf(inst, `${indent}\t`, nl)}`;
			return `${text}${nl}${indent}`;
		};
		edits.push({ from: at, to: at, text: here.map(each).join("") });
	};
	for (const [before, here] of ahead) putIn(before, here, true);
	for (const [parent, here] of last) putIn(parent, here, false);
	// A reference in an Item that moved was set in the text it moved with.
	let k = 0;
	for (const edit of refs) {
		while (k < cuts.length && cuts[k].to <= edit.from) k++;
		if (!(k < cuts.length && cuts[k].from <= edit.from)) edits.push(edit);
	}
	let out = splicedOnce(source, edits);
	for (const v of shared.values) out = withSharedXml(out, v.key, v.bytes);
	return out;
}

function writeXml(source: string, change: InstanceChange<RbxInstance>, applied: Applied): string {
	if (applied.arranged) return arrangeXml(source, applied, applied.arranged);
	const items = itemsByRef(parseXml(source));
	const elementOf = (inst: RbxInstance) => {
		const el = items.get(String(inst.ref));
		if (!el) throw new RbxError(`${inst.name} has no referent in the file`);
		return el;
	};

	switch (change.kind) {
		case "group":
		case "ungroup":
		case "tile":
		case "arrange":
			// Always `arranged`, above.
			throw new RbxError("The change was not made");
		case "add": {
			const inst = applied.focus!;
			const shared = new SharedStrings();
			const referent = (i: RbxInstance) => (typeof i.ref === "string" ? i.ref : undefined);
			const props = [...inst.props]
				.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
				.map(([name, prop]) => xmlProperty(inst.className, name, prop, referent, shared));
			let out = insertChild(source, String(change.parent.ref), (indent, nl) =>
				[
					`<Item class="${inst.className}" referent="${inst.ref}">`,
					`${indent}\t<Properties>`,
					...props.map((p) => `${indent}\t\t${p}`),
					`${indent}\t</Properties>`,
					`${indent}</Item>`,
				].join(nl),
			);
			for (const v of shared.values) out = withSharedXml(out, v.key, v.bytes);
			return out;
		}
		case "delete": {
			const span = itemSpan(source, elementOf(change.target));
			const [from, to] = wholeLine(source, span.from, span.to, span.indent);
			const gone = new Set([...applied.removed].map((inst) => String(inst.ref)));
			const edits = [{ from, to, text: "" }];
			// What pointed at a deleted instance points at nothing.
			const visit = (el: XmlElement) => {
				if (el.name === "Ref" && gone.has(el.text.trim()) && (el.start < from || el.start > to))
					edits.push({ from: el.start, to: el.end, text: "null" });
				el.children.forEach(visit);
			};
			visit(parseXml(source));
			return spliced(source, edits);
		}
		case "move": {
			const span = itemSpan(source, elementOf(change.target));
			const item = source.slice(span.from, span.to);
			const [from, to] = wholeLine(source, span.from, span.to, span.indent);
			const without = source.slice(0, from) + source.slice(to);
			return placeChild(without, change.parent, change.before, (indent) =>
				span.indent ? item.split(`\n${span.indent}`).join(`\n${indent}`) : item,
			);
		}
		case "restore": {
			const shared = new SharedStrings();
			let out = placeChild(source, change.parent, change.before, (indent, nl) =>
				xmlItem(change.tree, indent, nl, shared),
			);
			// What pointed into the tree before it was deleted points at it again.
			if (change.repoint?.length) {
				const items = itemsByRef(parseXml(out));
				const edits: { from: number; to: number; text: string }[] = [];
				for (const { holder, prop, target } of change.repoint) {
					const props = items
						.get(String(holder.ref))
						?.children.find((c) => c.name === "Properties");
					const el = props?.children.find((c) => c.name === "Ref" && c.attrs.name === prop);
					if (!el) throw new RbxError(`${holder.name} has no ${prop} in the file`);
					edits.push({ from: el.start, to: el.end, text: String(target.ref) });
				}
				out = spliced(out, edits);
			}
			for (const v of shared.values) out = withSharedXml(out, v.key, v.bytes);
			return out;
		}
		case "duplicate": {
			const span = itemSpan(source, elementOf(change.target));
			const original = source.slice(span.from, span.to);
			const fragment = parseXml(original);
			const pairs = [...applied.copies];
			const renamed = new Map(pairs.map(([from, to]) => [String(from.ref), String(to.ref)]));
			const edits: { from: number; to: number; text: string }[] = [];
			let n = 0;
			const visit = (el: XmlElement, copy: RbxInstance | undefined) => {
				if (el.name === "Item") {
					copy = pairs[n++]?.[1];
					if (!copy) throw new RbxError("the copy does not match the file");
					const open = original.lastIndexOf("<Item", el.start);
					const tag = original.slice(open, el.start);
					edits.push({
						from: open,
						to: el.start,
						text: tag.replace(/referent="[^"]*"/, `referent="${copy.ref}"`),
					});
				} else if (copy && el.attrs.name !== undefined) {
					const prop = el.attrs.name;
					if (el.name === "Ref" && renamed.has(el.text.trim()))
						edits.push({ from: el.start, to: el.end, text: renamed.get(el.text.trim())! });
					// A copy numbered apart from its original: its own Name, the others' as copied.
					else if (prop === "Name" && el.name === "string" && copy.name !== el.text)
						edits.push({ from: el.start, to: el.end, text: escapeName(copy.name) });
					else if ((prop === "UniqueId" || prop === "HistoryId") && el.name === "UniqueId")
						edits.push({ from: el.start, to: el.end, text: String(copy.props.get(prop)!.value) });
					else if (prop === "ScriptGuid" && copy.props.get(prop)?.type === "String")
						edits.push({
							from: el.start,
							to: el.end,
							text: text.decode(copy.props.get(prop)!.value as Uint8Array),
						});
					else if (change.by && (prop === "CFrame" || prop === "WorldPivotData")) {
						// Set beside its original: the X, Y and Z of where it is now.
						const at = (copy.props.get(prop)?.value as CFrameValue | null)?.position;
						const frame = prop === "CFrame" ? el : el.children.find((c) => c.name === "CFrame");
						["X", "Y", "Z"].forEach((axis, a) => {
							const part = frame?.children.find((c) => c.name === axis);
							if (part && at)
								edits.push({ from: part.start, to: part.end, text: float32Text(at[a]) });
						});
					}
				}
				for (const child of el.children) visit(child, copy);
			};
			visit(fragment, undefined);
			const copied = spliced(original, edits);
			const nl = source.includes("\r\n") ? "\r\n" : "\n";
			const lead = span.indent || source[span.from - 1] === "\n" ? `${nl}${span.indent}` : "";
			return source.slice(0, span.to) + lead + copied + source.slice(span.to);
		}
	}
}

// ---------------------------------------------------------------------------
// Reading back
// ---------------------------------------------------------------------------

/** Throws unless `out` reads back as `doc`: the same instances, parents and values. Answers that reading. */
function readsBack(out: Uint8Array, doc: RbxDocument): RbxDocument {
	const fail = (what: string): never => {
		throw new RbxError(`${what} did not read back as written, so the place was left as it was`);
	};
	const again = readRbx(out);
	if (again.instances.length !== doc.instances.length) fail("The place's instances");
	const byRef = new Map(again.instances.map((inst) => [inst.ref, inst]));
	for (const inst of doc.instances) {
		if (inst.ref === undefined) continue;
		const now = byRef.get(inst.ref);
		if (!now || now.className !== inst.className || now.parent?.ref !== inst.parent?.ref)
			fail(inst.name);
		if (now!.props.size !== inst.props.size) fail(inst.name);
		for (const [name, prop] of inst.props) {
			const read = now!.props.get(name);
			if (!read || !sameAsWritten(prop.value, read.value)) fail(`${inst.name}.${name}`);
		}
	}
	return again;
}
