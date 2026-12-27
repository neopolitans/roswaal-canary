/**
 * Writing values some of which the place does not store yet, and taking them
 * out again: a scale writes a Model's `ScaleFactor`, which a place Roswaal
 * wrote may lack, and its undo leaves the place without it as it was.
 *
 * A binary place keeps a property for every instance of a class or for none,
 * so one added is added to them all, each at its default, and is taken out
 * only while each still holds that. An XML place has it on the instances
 * asked for alone. A place changed so is read back whole and compared before
 * it is handed over.
 */

import { defaultsOf } from "./classDefaults.js";
import { documentDifference, exactly } from "./compare.js";
import { type Prop, type RbxDocument, RbxError, type RbxInstance } from "./dom.js";
import {
	keepReadBack,
	type PropertyWrite,
	takeReadBack,
	withoutProperty,
	withProperty,
	writeProperties,
} from "./edit.js";
import { readRbx } from "./index.js";
import { SCALE_FACTOR } from "./modelScale.js";

/** In place of a value: the property is not to be stored, as it was not before. */
export const UNSTORED: unique symbol = Symbol("not stored");

/** What an instance of `className` holds for a property its file leaves out; undefined where that is not known. */
export function unstoredDefault(className: string, stored: string): Prop | undefined {
	const known = defaultsOf(className).get(stored);
	// Every kind of Model has one: an Actor too, whose defaults are not listed.
	return known ?? (stored === SCALE_FACTOR ? { type: "Float32", value: 1 } : undefined);
}

/** What `inst` holds for `stored`: as the file has it, or the default where it does not. */
export function heldValue(inst: RbxInstance, stored: string): unknown {
	return (inst.props.get(stored) ?? unstoredDefault(inst.className, stored))?.value;
}

const lacks = ({ inst, stored }: PropertyWrite) => !inst.props.has(stored);

/** Of `writes`, those that give the place a property it lacks or take one out of it. */
export function changesWhatIsStored(writes: readonly PropertyWrite[]): PropertyWrite[] {
	return writes.filter((w) => lacks(w) !== (w.value === UNSTORED));
}

/** `writes` by the class and the property they are of. */
function byColumn(writes: readonly PropertyWrite[]): PropertyWrite[][] {
	const out = new Map<string, PropertyWrite[]>();
	for (const w of writes) {
		const key = `${w.inst.className}\0${w.stored}`;
		const list = out.get(key);
		if (list) list.push(w);
		else out.set(key, [w]);
	}
	return [...out.values()];
}

/**
 * The place with each of `writes` made, a property it lacks added and one
 * written as `UNSTORED` taken out. Throws `RbxError`, the place left as it
 * was, for anything that does not read back as meant.
 */
export function writeValues(
	bytes: Uint8Array,
	doc: RbxDocument,
	writes: readonly PropertyWrite[],
): Uint8Array {
	const differ = changesWhatIsStored(writes);
	const plain = writes.filter((w) => w.value !== UNSTORED);
	if (differ.length === 0) return writeProperties(bytes, doc, plain);

	const defaultOf = ({ inst, stored }: PropertyWrite): Prop => {
		const prop = unstoredDefault(inst.className, stored);
		if (!prop) throw new RbxError(`"${inst.name}" has no ${stored} in the file`);
		return prop;
	};
	const columns = byColumn(differ);
	const refs = (column: readonly PropertyWrite[]) => new Set(column.map((w) => w.inst.ref));

	let given = bytes;
	for (const column of columns)
		if (column[0].value !== UNSTORED)
			given = withProperty(
				given,
				doc,
				column[0].inst.className,
				column[0].stored,
				defaultOf(column[0]),
				refs(column),
			);
	const now = given === bytes ? doc : readRbx(given);
	const byRef = new Map(now.instances.map((inst) => [inst.ref, inst]));
	const inNow = (inst: RbxInstance) => {
		const found = byRef.get(inst.ref);
		if (!found) throw new RbxError(`"${inst.name}" was lost giving it a value`);
		return found;
	};
	const going = differ.filter((w) => w.value === UNSTORED);
	const written = writeProperties(
		given,
		now,
		[...plain, ...going.map((w) => ({ ...w, value: defaultOf(w).value }))].map((w) => ({
			...w,
			inst: inNow(w.inst),
		})),
		{ whole: true },
	);
	if (going.length === 0) return written;

	const meant = takeReadBack(written) ?? readRbx(written);
	let out = written;
	for (const column of byColumn(going)) {
		const { inst, stored } = column[0];
		const all = meant.instances.filter((other) => other.className === inst.className);
		const asked = refs(column);
		const of = meant.format === "binary" ? all : all.filter((other) => asked.has(other.ref));
		// Another was given a value since: they keep theirs, and these the default.
		const { value } = defaultOf(column[0]);
		if (!of.every((other) => exactly(other.props.get(stored)?.value, value))) continue;
		out = withoutProperty(out, meant, inst.className, stored, asked);
		for (const other of of) other.props.delete(stored);
	}
	const again = readRbx(out);
	const differs = documentDifference(meant, again);
	if (differs)
		throw new RbxError(`the place differed in ${differs} once written, so it was left as it was`);
	keepReadBack(out, again);
	return out;
}
