/**
 * Whether two readings of a place are the same, to the last part of every
 * value: what a write is checked by, where the place is not read again whole.
 *
 * Stricter than the checks a write's new value gets (`edit.ts`'s `same`, a
 * float as its 32 bits): what a write did not touch reads back exactly as it
 * read before, so anything less is a difference.
 */

import type { Prop, RbxDocument, RbxInstance } from "./dom.js";

/** Whether two byte runs hold the same bytes. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * Whether two values a reader decoded are the same in every part. An
 * instance, where a value holds one, is the same if `sameInstance` says so:
 * by default only itself.
 */
export function exactly(
	a: unknown,
	b: unknown,
	sameInstance: (a: object, b: object) => boolean = (x, y) => x === y,
): boolean {
	// Not `===` first: that takes -0 for 0, and they are different bytes.
	if (typeof a === "number" || typeof b === "number") return Object.is(a, b);
	if (a === b) return true;
	if (a instanceof Uint8Array || b instanceof Uint8Array)
		return a instanceof Uint8Array && b instanceof Uint8Array && sameBytes(a, b);
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!exactly(a[i], b[i], sameInstance)) return false;
		return true;
	}
	if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
	// An instance, from a reference: never walked into, as its tree leads back to it.
	if ("children" in a || "children" in b) return sameInstance(a, b);
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	for (const k of keys) {
		if (!(k in b)) return false;
		const [x, y] = [(a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]];
		if (!exactly(x, y, sameInstance)) return false;
	}
	return true;
}

/**
 * Whether `read`, a value read from a file, is `meant`, the value a writer
 * was given for it: a float as its 32 bits, which is all the file keeps of
 * one, and an instance the same if the file names it the same.
 */
export function sameAsWritten(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a === "number" && typeof b === "number")
		return (Number.isNaN(a) && Number.isNaN(b)) || Math.fround(a) === Math.fround(b);
	if (a instanceof Uint8Array || b instanceof Uint8Array)
		return (
			a instanceof Uint8Array &&
			b instanceof Uint8Array &&
			a.length === b.length &&
			a.every((x, i) => x === b[i])
		);
	if (Array.isArray(a) || Array.isArray(b))
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((x, i) => sameAsWritten(x, b[i]))
		);
	if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
	// An instance, from a reference: the same one if the file names it the same.
	if ("children" in a || "children" in b) return (a as RbxInstance).ref === (b as RbxInstance).ref;
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	return [...keys].every((k) =>
		sameAsWritten((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
	);
}

/**
 * Where two readings of a place differ, in words, or undefined when they are
 * the same reading: the same instances in the same order, each with the same
 * name, class, referent, parent and children, and the same properties in the
 * same order, every value the same to its last part.
 */
export function documentDifference(a: RbxDocument, b: RbxDocument): string | undefined {
	if (a.format !== b.format) return "the format";
	if (a.instances.length !== b.instances.length) return "how many instances there are";
	const inA = new Map(a.instances.map((inst, i) => [inst, i]));
	const inB = new Map(b.instances.map((inst, i) => [inst, i]));
	// The same instance: at the same place in each reading's list.
	const sameInstance = (x: object | null, y: object | null) => {
		if (x === null || y === null) return x === y;
		const at = inA.get(x as RbxInstance);
		return at !== undefined && at === inB.get(y as RbxInstance);
	};
	const sameList = (x: readonly RbxInstance[], y: readonly RbxInstance[]) =>
		x.length === y.length && x.every((inst, i) => sameInstance(inst, y[i]));
	if (!sameList(a.roots, b.roots)) return "the top of the tree";
	for (let i = 0; i < a.instances.length; i++) {
		const [x, y] = [a.instances[i], b.instances[i]];
		if (x.className !== y.className || x.ref !== y.ref || x.service !== y.service)
			return `which instance is number ${i}`;
		if (x.name !== y.name) return `the name of ${x.name}`;
		if (!sameInstance(x.parent, y.parent)) return `what ${x.name} is in`;
		if (!sameList(x.children, y.children)) return `what is in ${x.name}`;
		if (x.props.size !== y.props.size) return `which properties ${x.name} has`;
		const others = y.props.entries();
		for (const [stored, prop] of x.props) {
			const [name, other] = others.next().value as [string, Prop];
			if (name !== stored) return `the order of ${x.name}'s properties`;
			if (prop.type !== other.type || !exactly(prop.value, other.value, sameInstance))
				return `${x.name}.${stored}`;
		}
	}
	if (a.undecoded.size !== b.undecoded.size) return "what was not decoded";
	for (const [type, count] of a.undecoded)
		if (b.undecoded.get(type) !== count) return "what was not decoded";
	return undefined;
}
