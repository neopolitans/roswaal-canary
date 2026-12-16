/**
 * Random property writes of every kind a place takes, and a document as plain
 * data to compare: for the tests that hold one way of writing a place, or of
 * keeping its document, to another.
 */

import { chunkData, FIRST_CHUNK, readChunks, sealChunk } from "../src/core/rbx/chunks.js";
import type { CFrameValue, PropType, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { type PropertyWrite, rotationOf } from "../src/core/rbx/edit.js";

/** The same numbers every run, from 0 up to 1: mulberry32. */
export function seeded(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The types `writeProperties` writes into a binary place. */
export const WRITTEN: readonly PropType[] = [
	"String",
	"Bool",
	"Int32",
	"Int64",
	"Float32",
	"Float64",
	"Enum",
	"BrickColor",
	"Color3",
	"Color3uint8",
	"Vector2",
	"Vector3",
	"UDim",
	"UDim2",
	"NumberRange",
	"Rect",
	"CFrame",
	"OptionalCFrame",
	"Ref",
	"SharedString",
];

const utf8 = new TextEncoder();

/** A value of `type` in the form `storedValue` gives, unlike `was` more often than not. */
export function randomValue(
	type: PropType,
	was: unknown,
	doc: RbxDocument,
	next: () => number,
	stored = "",
): unknown {
	const whole = (span: number) => Math.floor(next() * span);
	const real = () => (next() - 0.5) * 2000;
	const letters = () =>
		Array.from({ length: 1 + whole(24) }, () => "abcXYZ é✓09_ "[whole(13)]).join("");
	// Now and then the value it holds already: a write that changes nothing.
	if (next() < 0.06 && type !== "OptionalCFrame") return was;
	switch (type) {
		case "String":
			return utf8.encode(
				stored === "Name" ? `N${letters().trim()}` : next() < 0.1 ? "" : letters(),
			);
		case "SharedString":
			return next() < 0.3 ? new Uint8Array(0) : utf8.encode(letters());
		case "Bool":
			return next() < 0.5;
		case "Int32":
			return next() < 0.1 ? [-(2 ** 31), 2 ** 31 - 1, 0, -1][whole(4)] : whole(20001) - 10000;
		case "Int64":
			return BigInt(whole(2 ** 31)) * BigInt(whole(2 ** 20) - 2 ** 19);
		case "Float32":
			return next() < 0.05 ? -0 : Math.fround(real());
		case "Float64":
			return real() / 3;
		case "Enum":
			return whole(2048);
		case "BrickColor":
			return 1 + whole(1032);
		case "Color3":
			return [whole(256) / 255, whole(256) / 255, whole(256) / 255];
		case "Color3uint8":
			return [whole(256), whole(256), whole(256)];
		case "Vector2":
			return [real(), real()];
		case "Vector3":
			return [real(), real(), real()];
		case "UDim":
			return [real() / 1000, whole(2001) - 1000];
		case "UDim2":
			return [real() / 1000, whole(2001) - 1000, real() / 1000, whole(2001) - 1000];
		case "NumberRange": {
			const [a, b] = [real(), real()];
			return [Math.min(a, b), Math.max(a, b)];
		}
		case "Rect":
			return [real(), real(), real(), real()];
		case "CFrame":
		case "OptionalCFrame": {
			const kept = (was as CFrameValue | null)?.rotation;
			const turn = next();
			return {
				position: [real(), real(), real()],
				rotation:
					kept && turn < 0.4
						? [...kept]
						: turn < 0.6
							? [1, 0, 0, 0, 1, 0, 0, 0, 1]
							: rotationOf([real(), real(), real()]),
			} satisfies CFrameValue;
		}
		case "Ref": {
			const held = doc.instances.filter((inst) => typeof inst.ref === "number");
			return next() < 0.2 ? null : held[whole(held.length)];
		}
		default:
			throw new Error(`no random ${type}`);
	}
}

/** One write to a random property of a random instance: of `type`, when given and the place has one. */
export function randomWrite(
	doc: RbxDocument,
	next: () => number,
	type?: PropType,
): PropertyWrite | undefined {
	const wanted = (t: PropType) => (type ? t === type : WRITTEN.includes(t));
	const all: [RbxInstance, string][] = [];
	for (const inst of doc.instances) {
		if (inst.ref === undefined) continue;
		for (const [stored, prop] of inst.props) if (wanted(prop.type)) all.push([inst, stored]);
	}
	if (all.length === 0) return undefined;
	const [inst, stored] = all[Math.floor(next() * all.length)];
	const prop = inst.props.get(stored)!;
	return { inst, stored, value: randomValue(prop.type, prop.value, doc, next, stored) };
}

/**
 * Several writes made at once, as a drag makes them: to one column of one
 * class as often as not, each property of each instance once, and never a
 * shared string, which is written alone.
 */
export function randomBatch(doc: RbxDocument, next: () => number): PropertyWrite[] {
	const first = randomWrite(doc, next);
	if (!first) return [];
	const type = first.inst.props.get(first.stored)!.type;
	if (type === "SharedString") return [first];
	const seen = new Set<string>();
	const out: PropertyWrite[] = [];
	const column = next() < 0.6;
	for (let i = 1 + Math.floor(next() * 12); i > 0; i--) {
		let write = randomWrite(doc, next, column ? type : undefined);
		if (!write) continue;
		// Kept to the first one's column, where one is meant.
		if (column && write.stored !== first.stored) {
			const peers = doc.instances.filter(
				(inst) => inst.className === first.inst.className && inst.ref !== undefined,
			);
			const inst = peers[Math.floor(next() * peers.length)];
			const prop = inst.props.get(first.stored)!;
			write = {
				inst,
				stored: first.stored,
				value: randomValue(prop.type, prop.value, doc, next, first.stored),
			};
		}
		if (write.inst.props.get(write.stored)!.type === "SharedString") continue;
		const key = `${write.inst.ref}\0${write.stored}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(write);
	}
	return out.length ? out : [first];
}

/** `writes` naming the same instances in `other`, a second reading of the same place. */
export function writesIn(
	writes: readonly PropertyWrite[],
	doc: RbxDocument,
	other: RbxDocument,
): PropertyWrite[] {
	const index = new Map(doc.instances.map((inst, i) => [inst, i]));
	const there = (inst: RbxInstance) => other.instances[index.get(inst) as number];
	return writes.map((w) => ({
		inst: there(w.inst),
		stored: w.stored,
		value:
			w.value && typeof w.value === "object" && "children" in w.value
				? there(w.value as RbxInstance)
				: w.value,
	}));
}

/**
 * A document as plain data, every part of it: the instances in their order,
 * each one's name, class, referent, parent and children, and its properties
 * in the order its map has them, with -0 and NaN told from 0. Two documents
 * are the same reading of a place exactly when these are equal.
 */
export function plain(doc: RbxDocument): unknown {
	const index = new Map(doc.instances.map((inst, i) => [inst, i]));
	const value = (v: unknown): unknown => {
		if (v instanceof Uint8Array) return { bytes: Buffer.from(v).toString("base64") };
		if (typeof v === "bigint") return { big: v.toString() };
		if (typeof v === "number")
			return Object.is(v, -0) ? { number: "-0" } : Number.isNaN(v) ? { number: "NaN" } : v;
		if (Array.isArray(v)) return v.map(value);
		if (v && typeof v === "object") {
			if ("children" in v) return { instance: index.get(v as RbxInstance) ?? "not in the place" };
			return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)]));
		}
		return v;
	};
	return {
		format: doc.format,
		undecoded: [...doc.undecoded],
		roots: doc.roots.map((r) => index.get(r)),
		instances: doc.instances.map((inst) => ({
			className: inst.className,
			name: inst.name,
			service: inst.service,
			ref: inst.ref,
			parent: inst.parent ? index.get(inst.parent) : null,
			children: inst.children.map((c) => index.get(c)),
			props: [...inst.props].map(([stored, prop]) => [stored, prop.type, value(prop.value)]),
		})),
	};
}

/**
 * A binary place with chunk `at`'s opened payload put through `change` and
 * sealed again: a fault, for a check to find.
 */
export function withChunk(
	bytes: Uint8Array,
	at: number,
	change: (data: Uint8Array) => Uint8Array,
): Uint8Array {
	const parts = [bytes.subarray(0, FIRST_CHUNK)];
	readChunks(bytes).forEach((chunk, i) => {
		parts.push(i === at ? sealChunk(chunk.name, change(chunkData(chunk).slice())) : chunk.whole);
	});
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}
