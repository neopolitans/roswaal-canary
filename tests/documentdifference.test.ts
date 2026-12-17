/**
 * `documentDifference`, the check a release build makes of a place's edits
 * before they are saved or exported: two readings of the same place report
 * nothing, and each way two readings can differ is reported, in its words.
 */

import { describe, expect, it } from "vitest";

import { documentDifference } from "../src/core/rbx/compare.js";
import type { Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { buildPlace, type FixtureInstance, folder, service } from "./rbxfixture.js";

const part = (name: string, n: number, link: number): FixtureInstance => ({
	className: "Part",
	name,
	props: {
		Anchored: { type: 2, value: n % 2 === 0 },
		Transparency: { type: 4, value: n / 10 },
		Size: { type: 14, value: [n, 1, 1] },
		Target: { type: 19, value: link },
	},
});

/** Referents 0 Workspace, 1-3 A B C, 4 Stuff, 5 Inner: A points at C, B at nothing, C at A. */
const bytes = buildPlace([
	service("Workspace", [part("A", 1, 3), part("B", 2, -1), part("C", 3, 1)]),
	folder("Stuff", [folder("Inner")]),
]);

/** Two readings of the same place. */
const two = (): [RbxDocument, RbxDocument] => [readRbx(bytes), readRbx(bytes)];

const named = (doc: RbxDocument, name: string): RbxInstance =>
	doc.instances.find((i) => i.name === name)!;

const float = (value: number): Prop => ({ type: "Float32", value });

describe("where two readings of a place differ", () => {
	it("is nowhere for two readings of the same place, or a reading and itself", () => {
		const [a, b] = two();
		expect(a).not.toBe(b);
		expect(documentDifference(a, b)).toBeUndefined();
		expect(documentDifference(a, a)).toBeUndefined();
		// A Ref is the same instance when it is at the same place in each list.
		expect(named(a, "A").props.get("Target")?.value).toBe(named(a, "C"));
	});

	it("is nowhere for NaN against NaN, which are the same bytes", () => {
		const [a, b] = two();
		named(a, "B").props.set("Transparency", float(Number.NaN));
		named(b, "B").props.set("Transparency", float(Number.NaN));
		expect(documentDifference(a, b)).toBeUndefined();
	});

	/** Each change made to the second reading, and the words the difference is reported in. */
	const DIFFERENCES: [string, (b: RbxDocument) => void, string][] = [
		["another format", (b) => Object.assign(b, { format: "xml" }), "the format"],
		["an instance fewer", (b) => b.instances.pop(), "how many instances there are"],
		["the roots in another order", (b) => b.roots.reverse(), "the top of the tree"],
		[
			"an instance of another class",
			(b) => Object.assign(named(b, "Inner"), { className: "Model" }),
			"which instance is number 5",
		],
		[
			"an instance under another referent",
			(b) => Object.assign(named(b, "Inner"), { ref: 9 }),
			"which instance is number 5",
		],
		[
			"an instance a service",
			(b) => Object.assign(named(b, "Inner"), { service: true }),
			"which instance is number 5",
		],
		[
			"an instance's name, its Name unchanged",
			(b) => Object.assign(named(b, "Inner"), { name: "Outer" }),
			"the name of Inner",
		],
		[
			"an instance in another parent",
			(b) => Object.assign(named(b, "Inner"), { parent: named(b, "Workspace") }),
			"what Inner is in",
		],
		[
			"children in another order",
			(b) => named(b, "Workspace").children.reverse(),
			"what is in Workspace",
		],
		["a property fewer", (b) => named(b, "B").props.delete("Anchored"), "which properties B has"],
		[
			"the same properties in another order",
			(b) => {
				const props = named(b, "B").props;
				const entries = [...props];
				[entries[1], entries[2]] = [entries[2], entries[1]];
				props.clear();
				for (const [k, v] of entries) props.set(k, v);
			},
			"the order of B's properties",
		],
		["a value", (b) => named(b, "B").props.set("Transparency", float(0.5)), "B.Transparency"],
		[
			"a value of another type",
			(b) => {
				const was = named(b, "B").props.get("Transparency")!;
				named(b, "B").props.set("Transparency", { type: "Float64", value: was.value });
			},
			"B.Transparency",
		],
		["-0 for 0", (b) => named(b, "B").props.set("Transparency", float(-0)), "B.Transparency"],
		[
			"-0 for 0 inside a vector",
			(b) => named(b, "B").props.set("Size", { type: "Vector3", value: [2, -0, 1] }),
			"B.Size",
		],
		[
			"a reference to another instance",
			(b) => named(b, "A").props.set("Target", { type: "Ref", value: named(b, "B") }),
			"A.Target",
		],
		[
			"a reference to nothing",
			(b) => named(b, "A").props.set("Target", { type: "Ref", value: null }),
			"A.Target",
		],
		["a type more left undecoded", (b) => b.undecoded.set("Font", 1), "what was not decoded"],
	];

	for (const [what, change, said] of DIFFERENCES) {
		it(`is said for ${what}`, () => {
			const [a, b] = two();
			// The 0 to be told from -0, and the vector it is in.
			named(a, "B").props.set("Transparency", float(0));
			named(b, "B").props.set("Transparency", float(0));
			named(a, "B").props.set("Size", { type: "Vector3", value: [2, 0, 1] });
			named(b, "B").props.set("Size", { type: "Vector3", value: [2, 0, 1] });
			expect(documentDifference(a, b)).toBeUndefined();
			change(b);
			expect(documentDifference(a, b)).toBe(said);
		});
	}

	it("is said for the same undecoded types counted differently", () => {
		const [a, b] = two();
		a.undecoded.set("Font", 1);
		b.undecoded.set("Font", 2);
		expect(documentDifference(a, b)).toBe("what was not decoded");
	});
});
