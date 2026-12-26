/**
 * A model file as a place, and back: how a `.rbxm` or `.rbxmx` is opened and
 * edited on its own with everything that edits a place.
 *
 * `openModelFile` puts one instance over the file's roots, a stand-in for
 * Workspace named for the file, and answers a place that holds that and
 * nothing else. `modelFileOf` takes it out again. Neither writes the file
 * anew: the stand-in is put into the file's own bytes and taken out of them,
 * as `instances.ts` puts any instance in, so what nobody changed goes out as
 * it came in, what this reader does not decode with it.
 *
 * `modelFileOf` reads back what it made and holds it to the place given, value
 * by value: a file is never written that is not the one that was on screen.
 */

import { layoutOf } from "./binary.js";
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
import { exactly } from "./compare.js";
import { asRbxError, type RbxDocument, RbxError, type RbxInstance } from "./dom.js";
import { readRbx } from "./index.js";
import { Bytes, TYPE_BYTE, writeBinaryPlace, writeXmlPlace } from "./serialize.js";
import { parseXml, type XmlElement } from "./xml.js";

/** The stand-in's class: what every tool that edits a place looks for parts in. */
const STAND_IN = "Workspace";
const REFERENT = "ROSWAALMODEL";
/** The sections a binary file is known to have: any other holds something that is not read. */
const KNOWN_CHUNKS = new Set(["META", "SSTR", "INST", "PROP", "PRNT", "SIGN", "END\0"]);

const utf8 = new TextEncoder();

/** A model file opened as a place. */
export interface ModelPlace {
	/** The place: one Workspace, holding what the file has at its top, in its order. */
	bytes: Uint8Array;
	/** What the file holds that is not read, as `Part.Thing`: kept in the bytes, and not shown. */
	unread: string[];
	/** The reading of those bytes, for a caller that wants it next. */
	doc: RbxDocument;
}

/** What a file's stand-in is called: the file's name without its ending. */
export function modelName(file: string): string {
	const base = file.split(/[\\/]/).pop() ?? "";
	return base.replace(/\.rbxmx?$/i, "") || "Model";
}

/** The place a model file is edited as. Throws `RbxError` for one that is broken, newer, or no model. */
export function openModelFile(bytes: Uint8Array, file: string): ModelPlace {
	if (bytes.length === 0) throw new RbxError("the file is empty");
	try {
		let doc = readRbx(bytes);
		const place = doc.instances.find((inst) => inst.service || inst.className === STAND_IN);
		if (place)
			throw new RbxError(`it holds ${place.className}, which a place has and a model does not`);
		const unread = unreadIn(bytes, doc);
		const read = doc;
		let own = bytes;
		if (!plain(doc)) {
			// Laid out as nothing here writes a file: written anew, and then as any other.
			if (unread.length > 0)
				throw new RbxError(`it is laid out in a way Roswaal cannot edit, and holds ${unread[0]}`);
			own = doc.format === "binary" ? writeBinaryPlace(doc) : utf8.encode(writeXmlPlace(doc));
			doc = readRbx(own);
		}
		const made =
			doc.format === "binary"
				? coverBinary(own, doc, modelName(file))
				: utf8.encode(coverXml(new TextDecoder().decode(own), modelName(file)));
		const covered = readRbx(made);
		held(covered, read);
		return { bytes: made, unread, doc: covered };
	} catch (err) {
		throw asRbxError(err, "the file is damaged");
	}
}

/**
 * The model file of a place `openModelFile` made, edits and all: in the format
 * it had, with the same instances at its top in the same order. A reference to
 * the stand-in is nil. Throws rather than answer a file that reads otherwise.
 */
export function modelFileOf(place: Uint8Array): Uint8Array {
	const doc = readRbx(place);
	const top = standIn(doc);
	const made =
		doc.format === "binary"
			? uncoverBinary(place, doc, top)
			: utf8.encode(uncoverXml(new TextDecoder().decode(place)));
	held(doc, readRbx(made));
	return made;
}

/** How many instances are at the top of the model a place is of. */
export function modelRootCount(place: RbxDocument): number {
	return standIn(place).children.length;
}

function standIn(doc: RbxDocument): RbxInstance {
	const [top] = doc.roots;
	if (doc.roots.length !== 1 || top.className !== STAND_IN)
		throw new RbxError("that is not a model opened as a place");
	return top;
}

/** Whether a file is laid out so that an instance can be put in it: each class, column and referent once. */
function plain(doc: RbxDocument): boolean {
	if (doc.format === "binary") {
		const layout = layoutOf(doc);
		return layout !== undefined && layout.chunks.some((chunk) => chunk.name === "PRNT");
	}
	const refs = new Set(doc.instances.map((inst) => inst.ref));
	return refs.size === doc.instances.length && !refs.has(undefined) && !refs.has(REFERENT);
}

/** Everything in a file its reader leaves out, by name, each once. */
function unreadIn(bytes: Uint8Array, doc: RbxDocument): string[] {
	const out = new Set<string>();
	if (doc.format === "binary") {
		for (const chunk of readChunks(bytes))
			if (!KNOWN_CHUNKS.has(chunk.name)) out.add(`a ${chunk.name.trim()} section`);
		if (doc.undecoded.size === 0) return [...out].sort();
		const names = new Map<number, { name: string; first?: RbxInstance }>();
		const layout = layoutOf(doc);
		for (const [id, { name, instances }] of layout?.classes ?? [])
			names.set(id, { name, first: instances[0] });
		for (const { name, classId, prop } of layout?.chunks ?? []) {
			const of = classId === undefined ? undefined : names.get(classId);
			if (name !== "PROP" || !of || prop === undefined || of.first?.props.has(prop)) continue;
			if (of.first) out.add(`${of.name}.${prop}`);
		}
	} else if (doc.undecoded.size > 0) {
		const byRef = new Map(doc.instances.map((inst) => [inst.ref, inst]));
		const visit = (el: XmlElement) => {
			if (el.name === "Item") {
				const inst = byRef.get(el.attrs.referent);
				for (const prop of el.children.find((c) => c.name === "Properties")?.children ?? [])
					if (inst && prop.attrs.name !== undefined && !inst.props.has(prop.attrs.name))
						out.add(`${inst.className}.${prop.attrs.name}`);
			}
			for (const child of el.children) visit(child);
		};
		visit(parseXml(new TextDecoder().decode(bytes)));
	}
	// Counted, and not found by name: its type, rather than nothing said.
	if (out.size === 0) for (const type of doc.undecoded.keys()) out.add(type);
	return [...out].sort();
}

/**
 * Throws unless `model` holds what `place` holds under its stand-in: the same
 * instances in the same order, with the same properties, each the same to its
 * last part.
 */
function held(place: RbxDocument, model: RbxDocument): void {
	const top = standIn(place);
	const differ = (what: string): never => {
		throw new RbxError(`${what} would not be the same in the file`);
	};
	const pairs: [RbxInstance, RbxInstance][] = [];
	const twin = new Map<object, object>();
	const pair = (a: readonly RbxInstance[], b: readonly RbxInstance[], of: string) => {
		if (a.length !== b.length) differ(`What is in ${of}`);
		for (let i = 0; i < a.length; i++) {
			pairs.push([a[i], b[i]]);
			twin.set(a[i], b[i]);
		}
	};
	pair(top.children, model.roots, "the model");
	for (let at = 0; at < pairs.length; at++)
		pair(pairs[at][0].children, pairs[at][1].children, pairs[at][0].name);
	if (pairs.length !== model.instances.length) differ("How many instances there are");
	for (const [a, b] of pairs) {
		if (a.className !== b.className || a.name !== b.name) differ(a.name);
		if (a.props.size !== b.props.size) differ(`Which properties ${a.name} has`);
		for (const [name, prop] of a.props) {
			const other = b.props.get(name);
			const value = prop.value === top ? null : prop.value;
			if (
				!other ||
				other.type !== prop.type ||
				!exactly(value, other.value, (x, y) => twin.get(x) === y)
			)
				differ(`${a.name}.${name}`);
		}
	}
	for (const type of new Set([...place.undecoded.keys(), ...model.undecoded.keys()]))
		if (place.undecoded.get(type) !== model.undecoded.get(type)) differ("What is not read");
}

// -- binary --------------------------------------------------------------------------

/** The file with `classes` and `instances` in its header, and `parts` after it. */
function binaryFile(
	source: Uint8Array,
	classes: number,
	instances: number,
	parts: readonly Uint8Array[],
): Uint8Array {
	const out = new Uint8Array(FIRST_CHUNK + parts.reduce((n, part) => n + part.length, 0));
	out.set(source.subarray(0, FIRST_CHUNK), 0);
	putU32(out, 16, classes);
	putU32(out, 20, instances);
	let at = FIRST_CHUNK;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** A parent table: each instance and what it is in, -1 at the top. */
function parentTable(version: number, pairs: readonly (readonly [number, number])[]): Uint8Array {
	const w = new Bytes();
	w.u8(version);
	w.u32(pairs.length);
	w.referents(pairs.map(([child]) => child));
	w.referents(pairs.map(([, parent]) => parent));
	return sealChunk("PRNT", w.done());
}

/** The parent table `chunk` holds, pair by pair. */
function pairsOf(chunk: Chunk): { version: number; pairs: [number, number][] } {
	const data = chunkData(chunk);
	const count = u32(data, 1);
	if (5 + count * 8 > data.length) throw new RbxError("the PRNT chunk ends too soon");
	const children = readReferents(data, 5, count);
	const parents = readReferents(data, 5 + count * 4, count);
	return { version: data[0], pairs: children.map((child, i) => [child, parents[i]]) };
}

function coverBinary(bytes: Uint8Array, doc: RbxDocument, name: string): Uint8Array {
	const layout = layoutOf(doc)!;
	const id = Math.max(-1, ...layout.classes.keys()) + 1;
	let ref = 0;
	for (const at of layout.byRef.keys()) ref = Math.max(ref, at + 1);

	const inst = new Bytes();
	inst.u32(id);
	inst.string(STAND_IN);
	inst.u8(1);
	inst.u32(1);
	inst.referents([ref]);
	inst.u8(1);
	const prop = new Bytes();
	prop.u32(id);
	prop.string("Name");
	prop.u8(TYPE_BYTE.String);
	prop.string(name);

	const chunks = readChunks(bytes);
	const parts: Uint8Array[] = [];
	const firstProp = chunks.findIndex((chunk) => chunk.name === "PROP" || chunk.name === "PRNT");
	chunks.forEach((chunk, at) => {
		if (at === firstProp) parts.push(sealChunk("INST", inst.done()));
		if (chunk.name !== "PRNT") return parts.push(chunk.whole);
		parts.push(sealChunk("PROP", prop.done()));
		const { version, pairs } = pairsOf(chunk);
		const listed = new Set(pairs.map(([child]) => child));
		const under = (parent: number) => (layout.byRef.has(parent) ? parent : ref);
		parts.push(
			parentTable(version, [
				[ref, -1],
				...pairs.map(([child, parent]) => [child, under(parent)] as const),
				// One the table does not list is at the top, after those it does, as it is read.
				...[...layout.byRef.keys()]
					.filter((at) => !listed.has(at))
					.map((child) => [child, ref] as const),
			]),
		);
		return undefined;
	});
	return binaryFile(bytes, layout.classes.size + 1, doc.instances.length + 1, parts);
}

function uncoverBinary(bytes: Uint8Array, doc: RbxDocument, top: RbxInstance): Uint8Array {
	const id = layoutOf(doc)?.ids.get(STAND_IN);
	const gone = top.ref as number;
	if (id === undefined) throw new RbxError("that is not a model opened as a place");
	// Classes and instances are numbered from 0 with none left out, as Studio needs them.
	const ref = (at: number) => (at === gone ? -1 : at > gone ? at - 1 : at);
	const last = doc.instances.every((inst) => (inst.ref as number) <= gone);
	const lastClass = id === Math.max(...layoutOf(doc)!.classes.keys());
	const parts: Uint8Array[] = [];
	for (const chunk of readChunks(bytes)) {
		// A signature is of the file as it was.
		if (chunk.name === "SIGN") continue;
		if (chunk.name === "PRNT") {
			const { version, pairs } = pairsOf(chunk);
			parts.push(
				parentTable(
					version,
					pairs
						.filter(([child]) => child !== gone)
						.map(([child, parent]) => [ref(child), ref(parent)] as const),
				),
			);
			continue;
		}
		if (chunk.name !== "INST" && chunk.name !== "PROP") {
			parts.push(chunk.whole);
			continue;
		}
		const data = chunkData(chunk);
		const was = u32(data, 0);
		if (was === id) continue;
		// Past the class's id and its name, or the property's.
		const after = 8 + u32(data, 4);
		const refsAt =
			chunk.name === "INST" ? after + 5 : data[after] === TYPE_BYTE.Ref ? after + 1 : -1;
		const refs =
			refsAt === -1
				? null
				: readReferents(
						data,
						refsAt,
						chunk.name === "INST" ? u32(data, after + 1) : (data.length - refsAt) >>> 2,
					);
		const moves = refs?.some((at) => at === gone || (!last && at > gone)) ?? false;
		if (!moves && (lastClass || was < id)) {
			parts.push(chunk.whole);
			continue;
		}
		const again = data.slice();
		if (was > id) putU32(again, 0, was - 1);
		if (refs && moves) {
			const w = new Bytes();
			w.referents(refs.map(ref));
			again.set(w.done(), refsAt);
		}
		parts.push(sealChunk(chunk.name, again));
	}
	return binaryFile(bytes, layoutOf(doc)!.classes.size - 1, doc.instances.length - 1, parts);
}

// -- XML -----------------------------------------------------------------------------

const escapeXml = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CLOSE = "</Item>";

function robloxOf(source: string): XmlElement {
	const roblox = parseXml(source).children.find((el) => el.name === "roblox");
	if (!roblox) throw new RbxError("there is no <roblox> element");
	return roblox;
}

function coverXml(source: string, name: string): string {
	const roblox = robloxOf(source);
	const items = roblox.children.filter((el) => el.name === "Item");
	const nl = source.includes("\r\n") ? "\r\n" : "\n";
	// On lines of its own, so an instance added at the top is laid out as the others are.
	const open =
		`<Item class="${STAND_IN}" referent="${REFERENT}">${nl}<Properties>` +
		`<string name="Name">${escapeXml(name)}</string></Properties>${nl}`;
	const close = `${nl}${CLOSE}`;
	if (items.length === 0)
		return source.slice(0, roblox.end) + open + close + source.slice(roblox.end);
	const tag = source.lastIndexOf("<Item", items[0].start);
	const line = source.lastIndexOf("\n", tag) + 1;
	const from = source.slice(line, tag).trim() === "" ? line : tag;
	const to = source.indexOf(">", items[items.length - 1].end) + 1;
	return source.slice(0, from) + open + source.slice(from, to) + close + source.slice(to);
}

function uncoverXml(source: string): string {
	const el = robloxOf(source).children.find((c) => c.attrs.referent === REFERENT);
	const properties = el?.children.find((c) => c.name === "Properties");
	if (!el || !properties) throw new RbxError("that is not a model opened as a place");
	const from = source.lastIndexOf("<Item", el.start);
	const nl = source.includes("\r\n") ? "\r\n" : "\n";
	let open = source.indexOf(">", properties.end) + 1;
	if (source.startsWith(nl, open)) open += nl.length;
	const body = source.slice(open, el.end);
	const rest = source.slice(el.end + CLOSE.length);
	const inside = body.endsWith(nl) ? body.slice(0, -nl.length) : body;
	return source.slice(0, from) + withoutTop(inside, el) + rest;
}

/** A reference to the stand-in, in what was under it, made one to nothing. */
function withoutTop(body: string, el: XmlElement): string {
	let refers = false;
	const visit = (at: XmlElement) => {
		if (at.name === "Ref" && at.text.trim() === REFERENT) refers = true;
		for (const child of at.children) visit(child);
	};
	visit(el);
	if (!refers) return body;
	return body.replace(new RegExp(`(<Ref\\b[^>]*>)\\s*${REFERENT}\\s*(</Ref>)`, "g"), "$1null$2");
}
