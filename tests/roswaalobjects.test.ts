import { describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import {
	isRoswaalObject,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	readMaterialWeights,
	roswaalObject,
	writeMaterialWeights,
} from "../src/core/rbx/roswaalObjects.js";
import { readPostEffects } from "../src/extensions/placeEditor/core/lighting.js";

const utf8 = new TextEncoder();
const text = (s: string) => {
	const bytes = utf8.encode(s);
	const out = new Uint8Array(4 + bytes.length);
	new DataView(out.buffer).setUint32(0, bytes.length, true);
	out.set(bytes, 4);
	return { type: 0x02, value: out };
};
const double = (n: number) => {
	const out = new Uint8Array(8);
	new DataView(out.buffer).setFloat64(0, n, true);
	return { type: 0x06, value: out };
};
const bool = (b: boolean) => ({ type: 0x03, value: Uint8Array.of(b ? 1 : 0) });

function inst(
	className: string,
	props: Record<string, unknown> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	const made = {
		className,
		name: className,
		ref: className,
		props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
		children,
		parent: null,
	} as unknown as RbxInstance;
	return made;
}

/** A Folder as Roswaal writes one: tagged, its class named, `attrs` beside. */
function folder(
	roswaalClass: string,
	attrs: Record<string, { type: number; value: Uint8Array }> = {},
	tagged = true,
) {
	return inst("Folder", {
		Tags: encodeTags(tagged ? ["Other", ROSWAAL_TAG] : ["Other"]),
		AttributesSerialize: encodeAttributes(
			Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(roswaalClass), ...attrs }).map(
				([name, v]) => ({ name, ...v }),
			),
		),
	});
}

describe("Roswaal objects in a place", () => {
	it("is a tagged Folder, whatever its class says", () => {
		expect(isRoswaalObject(folder("SSREffect"))).toBe(true);
		expect(isRoswaalObject(folder("Unheard"))).toBe(true);
		expect(isRoswaalObject(folder("SSREffect", {}, false))).toBe(false);
		expect(isRoswaalObject(inst("Model", { Tags: encodeTags([ROSWAAL_TAG]) }))).toBe(false);
	});

	it("reads a known class's settings, a missing or mistyped one as its default, each within its range", () => {
		const read = roswaalObject(
			folder("SSREffect", {
				Intensity: double(0.4),
				MaxDistance: double(5000),
				Thickness: text("deep"),
			}),
		);
		expect(read?.known).toBe(ROSWAAL_CLASSES.SSREffect);
		expect(read?.values).toEqual({
			Enabled: true,
			Intensity: 0.4,
			MaxDistance: 1024,
			Thickness: 1.5,
			Materials: {},
		});
	});

	it("reads materials' weights as written in Studio, each within 0 and 1, an entry it cannot read left out", () => {
		const read = roswaalObject(
			folder("SSREffect", {
				Materials: text(" Glass=1, SmoothPlastic = 0.4,Metal=3, bad, Foil=x, Ice=-1"),
			}),
		);
		expect(read?.values.Materials).toEqual({ Glass: 1, SmoothPlastic: 0.4, Metal: 1, Ice: 0 });
		expect(writeMaterialWeights({ Glass: 1, SmoothPlastic: 0.4 })).toBe(
			"Glass=1, SmoothPlastic=0.4",
		);
		expect(readMaterialWeights(writeMaterialWeights({ Marble: 0.25, Slate: 2 }))).toEqual({
			Marble: 0.25,
			Slate: 1,
		});
		const lighting = inst("Lighting", {}, [folder("SSREffect", { Materials: text("Glass=0.8") })]);
		expect(readPostEffects([lighting]).ssr?.materials).toEqual({ Glass: 0.8 });
	});

	it("keeps a class this Roswaal does not know, with no settings read", () => {
		const read = roswaalObject(folder("PathTracingEffect", { Samples: double(8) }));
		expect(read).toMatchObject({ className: "PathTracingEffect", known: null, values: {} });
	});

	it("draws an enabled SSREffect in Lighting, the first of two, and nothing for one off or elsewhere", () => {
		const first = folder("SSREffect", { Intensity: double(0.5) });
		const second = folder("SSREffect", { Intensity: double(0.9) });
		const lighting = inst("Lighting", {}, [first, second]);
		expect(readPostEffects([lighting]).ssr).toEqual({
			intensity: 0.5,
			maxDistance: 256,
			thickness: 1.5,
			materials: {},
		});
		const off = inst("Lighting", {}, [folder("SSREffect", { Enabled: bool(false) })]);
		expect(readPostEffects([off]).ssr).toBeUndefined();
		const camera = inst("Camera", {}, [folder("SSREffect")]);
		expect(readPostEffects([camera]).ssr).toBeUndefined();
		// Inside Lighting at any depth, a Sky's or a Folder's: read. Roblox's own are not drawn from a Sky.
		const sky = inst("Sky", {}, [folder("SSREffect"), inst("BloomEffect")]);
		const fromSky = readPostEffects([inst("Lighting", {}, [sky])]);
		expect(fromSky.ssr).toEqual({ intensity: 1, maxDistance: 256, thickness: 1.5, materials: {} });
		expect(fromSky.bloom).toBeUndefined();
		const deep = inst("Lighting", {}, [
			inst("Folder", {}, [inst("Folder", {}, [folder("SSREffect")])]),
		]);
		expect(readPostEffects([deep]).ssr).toBeDefined();
		// Anywhere else it is kept, and does nothing: a Sky kept in storage, the Workspace.
		const stored = inst("ReplicatedStorage", {}, [inst("Sky", {}, [folder("SSREffect")])]);
		expect(readPostEffects([inst("Lighting"), stored]).ssr).toBeUndefined();
		// Not a post effect Roblox has, so never listed as one not drawn.
		expect(readPostEffects([lighting]).notDrawn).toEqual([]);
	});
});
