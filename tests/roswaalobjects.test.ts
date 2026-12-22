import { describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import {
	explorerIconOf,
	isRoswaalObject,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_ICON,
	ROSWAAL_TAG,
	readMaterialWeights,
	roswaalHolder,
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
/** A Color3 attribute, from parts of 0 to 255. */
const colour = (r: number, g: number, b: number) => ({
	type: 0x0f,
	value: new Uint8Array(new Float32Array([r / 255, g / 255, b / 255]).buffer),
});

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
	children: RbxInstance[] = [],
) {
	return inst(
		"Folder",
		{
			Tags: encodeTags(tagged ? ["Other", ROSWAAL_TAG] : ["Other"]),
			AttributesSerialize: encodeAttributes(
				Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(roswaalClass), ...attrs }).map(
					([name, v]) => ({ name, ...v }),
				),
			),
		},
		children,
	);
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

describe("SSRMaterialProperties, a material's settings in an SSREffect", () => {
	const effect = (attrs: Parameters<typeof folder>[1], ...children: RbxInstance[]) =>
		folder("SSREffect", attrs, true, children);
	const of = (attrs: Parameters<typeof folder>[1]) => folder("SSRMaterialProperties", attrs);
	const ssr = (...inside: RbxInstance[]) => readPostEffects([inst("Lighting", {}, inside)]).ssr;

	it("is a class of its own, offered under an SSREffect, with its own Explorer icon", () => {
		const known = ROSWAAL_CLASSES.SSRMaterialProperties;
		expect(Object.keys(ROSWAAL_CLASSES)).toEqual([
			"SSREffect",
			"SSRMaterialProperties",
			"SketchbookEffect",
			"SketchbookMaterialProperties",
			"SketchbookStyle",
			"CloudEffect",
			"CloudLayer",
			"PainterlyEffect",
			"LensEffect",
			"MistEffect",
			"WeatherEffect",
			"WaterEffect",
		]);
		expect(known.name).toBe("SSRMaterialProperties");
		expect(known.offeredUnder).toEqual(["SSREffect"]);
		expect(known.appliesUnder).toBe("SSREffect");
		expect(known.settings.map((s) => [s.name, s.kind])).toEqual([
			["Enabled", "bool"],
			["Material", "material"],
			["Reflectance", "number"],
			["Tint", "color"],
		]);
		expect(explorerIconOf(known)).toBe("rbxassetid://131271910473802");
		expect(explorerIconOf(ROSWAAL_CLASSES.SSREffect)).toBe(ROSWAAL_ICON);
		expect(ROSWAAL_ICON).toBe("rbxassetid://85353969439166");
	});

	it("reads its material by name and its tint as a colour, each its default where missing or mistyped", () => {
		expect(roswaalObject(of({}))?.values).toEqual({
			Enabled: true,
			Material: "SmoothPlastic",
			Reflectance: 0.5,
			Tint: [255, 255, 255],
		});
		expect(
			roswaalObject(
				of({ Material: text("Glass"), Reflectance: double(3), Tint: colour(255, 128, 0) }),
			)?.values,
		).toEqual({ Enabled: true, Material: "Glass", Reflectance: 1, Tint: [255, 128, 0] });
		// A number where a name is meant, a name that is none, text where a colour is meant.
		expect(roswaalObject(of({ Material: double(256), Tint: text("red") }))?.values).toMatchObject({
			Material: "SmoothPlastic",
			Tint: [255, 255, 255],
		});
		expect(roswaalObject(of({ Material: text("Smooth Plastic") }))?.values.Material).toBe(
			"SmoothPlastic",
		);
	});

	it("names a Roswaal object by its Roswaal class as a parent, and anything else by its class", () => {
		expect(roswaalHolder(folder("SSREffect"))).toBe("SSREffect");
		expect(roswaalHolder(folder("Unheard"))).toBe("Folder");
		expect(roswaalHolder(folder("SSREffect", {}, false))).toBe("Folder");
		expect(roswaalHolder(inst("Lighting"))).toBe("Lighting");
	});

	it("stands for its material over the SSREffect's Materials, which holds for the rest", () => {
		const read = ssr(
			effect(
				{ Materials: text("Glass=1, SmoothPlastic=0.4, Metal=0.2") },
				of({ Material: text("SmoothPlastic"), Reflectance: double(0.1) }),
				of({ Material: text("Slate"), Reflectance: double(0.7), Tint: colour(255, 0, 51) }),
			),
		);
		expect(read?.materials).toEqual({ Glass: 1, SmoothPlastic: 0.1, Metal: 0.2, Slate: 0.7 });
		// White is no tint: only Slate's is said.
		expect(read?.tints).toEqual({ Slate: [1, 0, 0.2] });
	});

	it("is the first of two for one material, and one off is passed over", () => {
		const read = ssr(
			effect(
				{ Materials: text("Glass=0.9") },
				of({ Material: text("Glass"), Enabled: bool(false), Reflectance: double(0.1) }),
				of({ Material: text("Glass"), Reflectance: double(0.3) }),
				of({ Material: text("Glass"), Reflectance: double(0.6), Tint: colour(0, 0, 255) }),
			),
		);
		expect(read?.materials).toEqual({ Glass: 0.3 });
		expect(read?.tints).toBeUndefined();
		// Every one off: the Materials' own weight.
		expect(
			ssr(
				effect(
					{ Materials: text("Glass=0.9") },
					of({ Material: text("Glass"), Enabled: bool(false) }),
				),
			)?.materials,
		).toEqual({ Glass: 0.9 });
	});

	it("does nothing anywhere but directly inside the SSREffect drawn", () => {
		const red = () =>
			of({ Material: text("Glass"), Reflectance: double(0.3), Tint: colour(255, 0, 0) });
		const plain = { intensity: 1, maxDistance: 256, thickness: 1.5, materials: {} };
		// Beside it in Lighting, a level deeper inside it, and inside a second SSREffect.
		expect(ssr(effect({}), red())).toEqual(plain);
		expect(ssr(effect({}, inst("Folder", {}, [red()])))).toEqual(plain);
		expect(ssr(effect({}), effect({}, red()))).toEqual(plain);
		// Inside an SSREffect that is off, nothing is drawn at all.
		expect(ssr(effect({ Enabled: bool(false) }, red()))).toBeUndefined();
		expect(ssr(effect({}, red()))).toEqual({
			...plain,
			materials: { Glass: 0.3 },
			tints: { Glass: [1, 0, 0] },
		});
	});
});
