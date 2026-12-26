/**
 * A model file as the place it is edited as, and back: what nobody changed
 * comes out as it went in, whichever format and wherever the file is from.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { chunkData, readChunks, sealChunk } from "../src/core/rbx/chunks.js";
import { exactly } from "../src/core/rbx/compare.js";
import type { RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { writeProperties } from "../src/core/rbx/edit.js";
import { RbxError, readRbx } from "../src/core/rbx/index.js";
import { changeInstances, type InstanceChange } from "../src/core/rbx/instances.js";
import { modelFileOf, openModelFile } from "../src/core/rbx/modelPlace.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { randomBatch, seeded } from "./placeedits.js";
import { buildPlace, folder, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
const text = new TextDecoder();
const file = (...at: string[]) =>
	new Uint8Array(readFileSync(path.join(import.meta.dirname, "..", ...at)));

const xmlOf = (bytes: Uint8Array) => utf8.encode(writeXmlPlace(readRbx(bytes)));
const TILES = file("examples", "cliffside-tiles", "CliffsideTiles.rbxm");
const M103 = file("examples", "m103", "M103_Model.rbxm");
const PROBE = file("tests", "fixtures", "studio-json", "probe.rbxm");
const FILES: [string, Uint8Array][] = [
	["CliffsideTiles.rbxm", TILES],
	["M103_Model.rbxm", M103],
	["probe.rbxm", PROBE],
	["probe.rbxmx", xmlOf(PROBE)],
	["M103_Model.rbxmx", xmlOf(M103)],
];

/** Throws unless two readings hold the same instances in the same order, value by value. */
function same(a: RbxDocument, b: RbxDocument): void {
	expect(b.format).toBe(a.format);
	const twin = new Map<object, object>();
	const pairs: [RbxInstance, RbxInstance][] = [];
	const add = (x: readonly RbxInstance[], y: readonly RbxInstance[]) => {
		expect(y.map((i) => i.name)).toEqual(x.map((i) => i.name));
		x.forEach((inst, i) => {
			twin.set(inst, y[i]);
			pairs.push([inst, y[i]]);
		});
	};
	add(a.roots, b.roots);
	for (let i = 0; i < pairs.length; i++) add(pairs[i][0].children, pairs[i][1].children);
	expect(pairs.length).toBe(a.instances.length);
	for (const [x, y] of pairs) {
		expect(y.className).toBe(x.className);
		expect([...y.props.keys()].sort()).toEqual([...x.props.keys()].sort());
		for (const [name, prop] of x.props) {
			const other = y.props.get(name)!;
			if (
				other.type !== prop.type ||
				!exactly(prop.value, other.value, (p, q) => twin.get(p) === q)
			)
				throw new Error(`${x.name}.${name}: ${String(prop.value)} became ${String(other.value)}`);
		}
	}
}

describe("a model file opened and saved", () => {
	it.each(FILES)("%s: nothing changed, and the file is what it was", (name, bytes) => {
		const { bytes: place, unread, doc } = openModelFile(bytes, name);
		expect(unread).toEqual([]);
		expect(doc.roots).toHaveLength(1);
		expect(doc.roots[0].className).toBe("Workspace");
		expect(doc.roots[0].children.map((i) => i.name)).toEqual(
			readRbx(bytes).roots.map((i) => i.name),
		);
		const out = modelFileOf(place);
		same(readRbx(bytes), readRbx(out));
		if (doc.format === "xml") expect(text.decode(out)).toBe(text.decode(bytes));
		// Every column of the file in its own bytes, not written again.
		else {
			const props = (from: Uint8Array) =>
				readChunks(from)
					.filter((chunk) => chunk.name !== "PRNT")
					.map((chunk) => Buffer.from(chunk.whole).toString("base64"));
			expect(props(out)).toEqual(props(bytes));
		}
	});

	it("keeps several roots in the file's order, not the tree's", () => {
		const doc = readRbx(PROBE);
		const roots = ["Zed", "alpha", "Middle", "alpha"].map(
			(name): RbxInstance => ({
				className: "Folder",
				name,
				parent: null,
				children: [],
				props: new Map([["Name", { type: "String", value: utf8.encode(name) }]]),
				service: false,
				ref: undefined,
			}),
		);
		for (const format of ["binary", "xml"] as const) {
			const made = { ...doc, format, roots, instances: roots, undecoded: new Map() };
			const bytes = format === "binary" ? writeBinaryPlace(made) : utf8.encode(writeXmlPlace(made));
			const out = modelFileOf(openModelFile(bytes, "a.rbxm").bytes);
			expect(readRbx(out).roots.map((i) => i.name)).toEqual(["Zed", "alpha", "Middle", "alpha"]);
		}
	});

	it.each(FILES.filter(([, b]) => readRbx(b).format === "binary"))(
		"%s: edited at random, and saved as the place then holds it",
		(name, bytes) => {
			const next = seeded(name.length * 77);
			let { bytes: place } = openModelFile(bytes, name);
			const undos: InstanceChange[] = [];
			for (let i = 0; i < 24; i++) {
				const doc = readRbx(place);
				const inside = doc.instances.filter((inst) => inst.parent);
				const pick = () => inside[Math.floor(next() * inside.length)];
				const roll = next();
				if (roll < 0.4) {
					const writes = randomBatch(doc, next).filter((w) => w.inst.parent);
					if (writes.length) place = writeProperties(place, doc, writes);
				} else {
					const top = doc.roots[0].ref!;
					const change: InstanceChange =
						roll < 0.6
							? {
									kind: "add",
									parent: next() < 0.5 ? top : pick().ref!,
									className: "Seat",
									name: "S",
								}
							: roll < 0.75
								? { kind: "delete", target: pick().ref! }
								: roll < 0.9
									? { kind: "duplicate", target: pick().ref! }
									: { kind: "move", target: pick().ref!, parent: top };
					try {
						place = changeInstances(place, change).bytes;
						undos.push(change);
					} catch (err) {
						expect(err).toBeInstanceOf(RbxError);
					}
				}
				const doc2 = readRbx(place);
				const model = readRbx(modelFileOf(place));
				expect(model.roots.map((r) => r.name)).toEqual(doc2.roots[0].children.map((r) => r.name));
				expect(model.instances.length).toBe(doc2.instances.length - 1);
				// Numbered from 0 with none left out, as Studio needs.
				expect(model.instances.map((r) => r.ref as number).sort((a, b) => a - b)).toEqual(
					model.instances.map((_, n) => n),
				);
				// And opened again, it is the place it was.
				same(readRbx(modelFileOf(openModelFile(modelFileOf(place), name).bytes)), model);
			}
			expect(undos.length).toBeGreaterThan(3);
		},
		30_000,
	);

	it("adds to and empties an XML file's place", () => {
		const start = xmlOf(PROBE);
		let { bytes: place } = openModelFile(start, "probe.rbxmx");
		const add = changeInstances(place, {
			kind: "add",
			parent: "ROSWAALMODEL",
			className: "Folder",
			name: "New & <old>",
		});
		place = add.bytes;
		const out = readRbx(modelFileOf(place));
		expect(out.roots.map((r) => r.name)).toEqual([
			...readRbx(start).roots.map((r) => r.name),
			"New & <old>",
		]);
		place = changeInstances(place, { kind: "delete", target: add.ref! }).bytes;
		expect(text.decode(modelFileOf(place))).toBe(text.decode(start));
		for (const root of readRbx(place).roots[0].children)
			place = changeInstances(place, { kind: "delete", target: root.ref! }).bytes;
		expect(readRbx(modelFileOf(place)).instances).toEqual([]);
	});

	it("writes a reference to the stand-in as nothing", () => {
		for (const start of [PROBE, xmlOf(PROBE)]) {
			let { bytes: place } = openModelFile(start, "probe.rbxm");
			const top = readRbx(place).roots[0].ref!;
			const made = changeInstances(place, {
				kind: "add",
				parent: top,
				className: "ObjectValue",
				name: "O",
			});
			place = made.bytes;
			const doc = readRbx(place);
			const inst = doc.instances.find((i) => i.ref === made.ref)!;
			place = writeProperties(place, doc, [{ inst, stored: "Value", value: doc.roots[0] }]);
			const out = readRbx(modelFileOf(place));
			expect(out.instances.find((i) => i.name === "O")?.props.get("Value")?.value).toBeNull();
		}
	});
});

describe("what cannot be read", () => {
	/** The probe with one column of a type nothing here knows. */
	function newer(): { bytes: Uint8Array; whole: Uint8Array } {
		let whole: Uint8Array = new Uint8Array(0);
		const parts = readChunks(PROBE).map((chunk) => {
			if (chunk.name !== "PROP" || whole.length) return chunk.whole;
			const data = chunkData(chunk).slice();
			const at = 8 + data[4];
			if (text.decode(data.subarray(8, at)) === "Name") return chunk.whole;
			data[at] = 77;
			whole = sealChunk("PROP", data);
			return whole;
		});
		const out = new Uint8Array(32 + parts.reduce((n, p) => n + p.length, 0));
		out.set(PROBE.subarray(0, 32));
		let at = 32;
		for (const part of parts) {
			out.set(part, at);
			at += part.length;
		}
		return { bytes: out, whole };
	}

	it("is named, and is still in the file saved", () => {
		const { bytes, whole } = newer();
		const opened = openModelFile(bytes, "probe.rbxm");
		expect(opened.unread).toHaveLength(1);
		expect(opened.unread[0]).toMatch(/^\w+\.\w+$/);
		const out = modelFileOf(opened.bytes);
		expect(readChunks(out).some((c) => Buffer.from(c.whole).equals(Buffer.from(whole)))).toBe(true);
	});

	it("is named in XML too, and is still there", () => {
		const start = text
			.decode(xmlOf(PROBE))
			.replace("<Properties>", '<Properties><Novel name="Thing"><A>1</A></Novel>');
		const opened = openModelFile(utf8.encode(start), "probe.rbxmx");
		expect(opened.unread).toEqual([`${readRbx(PROBE).roots[0].className}.Thing`]);
		expect(text.decode(modelFileOf(opened.bytes))).toBe(start);
	});

	it("a section of a kind not known is named", () => {
		const odd = sealChunk("NEWC", utf8.encode("something newer"));
		const end = PROBE.length - 25;
		const out = new Uint8Array(PROBE.length + odd.length);
		out.set(PROBE.subarray(0, end));
		out.set(odd, end);
		out.set(PROBE.subarray(end), end + odd.length);
		const opened = openModelFile(out, "probe.rbxm");
		expect(opened.unread).toEqual(["a NEWC section"]);
		expect(readChunks(modelFileOf(opened.bytes)).map((c) => c.name)).toContain("NEWC");
	});

	it("a file that is broken, empty, newer or a place is refused in words", () => {
		const refused = (bytes: Uint8Array) => {
			try {
				openModelFile(bytes, "x.rbxm");
			} catch (err) {
				expect(err).toBeInstanceOf(RbxError);
				return (err as Error).message;
			}
			throw new Error("it opened");
		};
		expect(refused(new Uint8Array(0))).toBe("the file is empty");
		expect(refused(utf8.encode("hello"))).toBe("not a Roblox place or model");
		expect(refused(utf8.encode("<roblox><Item class='Part'>"))).toMatch(/XML ends inside/);
		for (const cut of [20, 40, 300, PROBE.length - 30]) refused(PROBE.slice(0, cut));
		const later = PROBE.slice();
		later[14] = 1;
		expect(refused(later)).toMatch(/version 1/);
		expect(refused(buildPlace([service("Workspace", [folder("A")]), service("Lighting")]))).toMatch(
			/a model does not/,
		);
		// Bytes turned at random: refused, or the same file again, never anything else thrown.
		const next = seeded(4);
		for (let i = 0; i < 150; i++) {
			const bytes = PROBE.slice();
			for (let k = 0; k < 3; k++)
				bytes[Math.floor(next() * bytes.length)] = Math.floor(next() * 256);
			try {
				const { bytes: place } = openModelFile(bytes, "x.rbxm");
				modelFileOf(place);
			} catch (err) {
				expect(err).toBeInstanceOf(RbxError);
			}
		}
	});

	it("a file with nothing in it opens with nothing in it", () => {
		const nothing = { format: "binary", roots: [], instances: [], undecoded: new Map() } as const;
		const made = openModelFile(
			writeBinaryPlace({ ...nothing, roots: [], instances: [] }),
			"x.rbxm",
		);
		expect(made.doc.instances).toHaveLength(1);
		expect(readRbx(modelFileOf(made.bytes)).instances).toEqual([]);
	});
});
