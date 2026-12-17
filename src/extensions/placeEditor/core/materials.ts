/**
 * How the viewport draws each Enum.Material: our own numbers, chosen by eye
 * for what each material is, our own patterns drawn by the shaders in studs on
 * the part, and for some materials a texture from ambientCG (CC0) -- nothing
 * of Roblox's. A material's look is a highlight (how strong, how tight),
 * whether it is a metal, a grain of variation in its colour, and its pattern
 * or texture; Neon, Glass and ForceField are drawn their own ways.
 *
 * The values are Enum.Material's, from creator-docs. The host packs a part's
 * row here into its instance; the renderers read the rows as a uniform table.
 */

/** How a material is drawn, besides its numbers. */
export const MATERIAL_SHADE = { lit: 0, neon: 1, glass: 2, forceField: 3 } as const;
type Shade = (typeof MATERIAL_SHADE)[keyof typeof MATERIAL_SHADE];

/**
 * The pattern on a material's surface, as the shaders number them: wood's
 * grain, planks, brick, cobbles and pebbles, diamond plate, tiles, shingles,
 * a weave, speckle, stone, grass, blotches, CrackedLava's glowing cracks, and
 * marble's veins.
 */
export const MATERIAL_PATTERN = {
	none: 0,
	wood: 1,
	planks: 2,
	brick: 3,
	cobble: 4,
	pebble: 5,
	diamond: 6,
	tiles: 7,
	shingles: 8,
	weave: 9,
	speckle: 10,
	stone: 11,
	grass: 12,
	blotch: 13,
	lava: 14,
	marble: 15,
} as const;
type Pattern = keyof typeof MATERIAL_PATTERN;

export interface MaterialLook {
	name: string;
	/** Enum.Material's value. */
	value: number;
	/** How strong the sun's highlight is, 0 to 1. */
	spec: number;
	/** How tight it is: higher is glossier. */
	gloss: number;
	/** A metal's highlight takes its colour, and it lights less of its own. */
	metal: boolean;
	/** How much the colour varies across the surface, and the size of that variation in studs. */
	grain: number;
	grainSize: number;
	shade: Shade;
	pattern: Pattern;
}

const { lit, neon, glass, forceField } = MATERIAL_SHADE;
const row = (
	name: string,
	value: number,
	spec: number,
	gloss: number,
	metal: boolean,
	grain: number,
	grainSize: number,
	pattern: Pattern = "none",
	shade: Shade = lit,
): MaterialLook => ({ name, value, spec, gloss, metal, grain, grainSize, shade, pattern });

/** Plastic first: what an unknown material is drawn as. */
export const MATERIALS: readonly MaterialLook[] = [
	row("Plastic", 256, 0.1, 30, false, 0, 1),
	row("SmoothPlastic", 272, 0.12, 40, false, 0, 1),
	row("Neon", 288, 0, 1, false, 0, 1, "none", neon),
	row("Wood", 512, 0.05, 12, false, 0.08, 0.6, "wood"),
	row("WoodPlanks", 528, 0.05, 12, false, 0.09, 0.5, "planks"),
	row("Marble", 784, 0.25, 60, false, 0.06, 1.5, "marble"),
	row("Basalt", 788, 0.05, 10, false, 0.08, 0.8, "stone"),
	row("Slate", 800, 0.08, 14, false, 0.08, 1, "stone"),
	row("CrackedLava", 804, 0.05, 8, false, 0.12, 1, "lava"),
	row("Concrete", 816, 0.04, 8, false, 0.06, 0.5, "speckle"),
	row("Limestone", 820, 0.05, 10, false, 0.06, 1, "stone"),
	row("Granite", 832, 0.08, 20, false, 0.1, 0.4, "stone"),
	row("Pavement", 836, 0.05, 10, false, 0.07, 0.6, "tiles"),
	row("Brick", 848, 0.04, 8, false, 0.1, 0.8, "brick"),
	row("Pebble", 864, 0.06, 12, false, 0.12, 0.3, "pebble"),
	row("Cobblestone", 880, 0.06, 12, false, 0.12, 0.8, "cobble"),
	row("Rock", 896, 0.05, 10, false, 0.1, 1, "stone"),
	row("Sandstone", 912, 0.04, 8, false, 0.07, 0.8, "stone"),
	row("CorrodedMetal", 1040, 0.003, 20, true, 0.12, 0.5, "blotch"),
	row("DiamondPlate", 1056, 0.277, 13.3, true, 0.04, 0.3, "diamond"),
	row("Foil", 1072, 0.369, 13.3, true, 0.05, 0.2, "speckle"),
	row("Metal", 1088, 0.35, 24, true, 0.03, 1),
	row("Grass", 1280, 0.03, 6, false, 0.1, 0.5, "grass"),
	row("LeafyGrass", 1284, 0.03, 6, false, 0.12, 0.5, "grass"),
	row("Sand", 1296, 0.03, 6, false, 0.08, 0.3, "speckle"),
	row("Fabric", 1312, 0.02, 4, false, 0.05, 0.2, "weave"),
	row("Snow", 1328, 0.15, 10, false, 0.04, 0.8, "speckle"),
	row("Mud", 1344, 0.08, 12, false, 0.08, 0.6, "blotch"),
	row("Ground", 1360, 0.03, 6, false, 0.08, 0.7, "speckle"),
	row("Asphalt", 1376, 0.04, 8, false, 0.07, 0.3, "speckle"),
	row("Salt", 1392, 0.1, 10, false, 0.06, 0.4, "speckle"),
	row("Ice", 1536, 0.5, 80, false, 0.03, 1),
	row("Glacier", 1552, 0.45, 70, false, 0.04, 1),
	row("Glass", 1568, 0.9, 120, false, 0, 1, "none", glass),
	row("ForceField", 1584, 0, 1, false, 0, 1, "none", forceField),
	row("Air", 1792, 0.1, 30, false, 0, 1),
	row("Water", 2048, 0.6, 90, false, 0, 1),
	row("Cardboard", 2304, 0.03, 6, false, 0.06, 0.4, "speckle"),
	row("Carpet", 2305, 0.02, 4, false, 0.06, 0.15, "weave"),
	row("CeramicTiles", 2306, 0.3, 60, false, 0.03, 1, "tiles"),
	row("ClayRoofTiles", 2307, 0.08, 14, false, 0.06, 0.8, "shingles"),
	row("RoofShingles", 2308, 0.05, 10, false, 0.08, 0.5, "shingles"),
	row("Leather", 2309, 0.15, 20, false, 0.04, 0.3, "blotch"),
	row("Plaster", 2310, 0.04, 8, false, 0.04, 0.6, "speckle"),
	row("Rubber", 2311, 0.08, 10, false, 0.02, 1, "speckle"),
];

/**
 * The materials drawn from a texture rather than a pattern, in the order the
 * renderers' texture array holds them. Each is a grey detail map: brightness
 * only, averaging middle grey, so the part's Color gives the hue and the
 * texture its light and dark. Most are made from ambientCG's maps -- the
 * colour map's brightness, and for the later ones its occlusion and the
 * crevices of its displacement too -- and a few from Roswaal's own.
 * `studs` is how far one copy of it spans; `strength` how much it shows.
 */
export interface MaterialTexture {
	material: string;
	/** What it was made from: ambientCG assets by id, Roswaal's own maps by name. */
	source: string;
	studs: number;
	strength: number;
	/** Its green channel is light of its own, CrackedLava's cracks, which the shaders draw lava-yellow. */
	glows?: boolean;
}

export const MATERIAL_TEXTURES: readonly MaterialTexture[] = [
	{ material: "Brick", source: "Bricks105", studs: 8, strength: 3.41 },
	{ material: "Cobblestone", source: "PavingStones138", studs: 8, strength: 1.15 },
	{ material: "Pavement", source: "PavingStones152", studs: 10, strength: 0.63 },
	{ material: "WoodPlanks", source: "WoodFloor064", studs: 8, strength: 2.98 },
	{ material: "Wood", source: "Wood095", studs: 6, strength: 3.8 },
	{ material: "Concrete", source: "Concrete049", studs: 8, strength: 0.57 },
	{ material: "Grass", source: "Grass005", studs: 6, strength: 4.84 },
	{ material: "LeafyGrass", source: "Grass001", studs: 6, strength: 4.42 },
	{ material: "Ground", source: "Ground037", studs: 8, strength: 2.09 },
	{ material: "Marble", source: "Marble012", studs: 10, strength: 4.33 },
	{ material: "Granite", source: "Granite005A", studs: 6, strength: 2.97 },
	{ material: "Asphalt", source: "Asphalt031", studs: 8, strength: 0.32 },
	{ material: "Basalt", source: "Rock031", studs: 8, strength: 0.32 },
	{ material: "Cardboard", source: "Cardboard002", studs: 4, strength: 0.69 },
	{ material: "Carpet", source: "Carpet012", studs: 4, strength: 0.4 },
	{ material: "CeramicTiles", source: "Tiles141", studs: 8, strength: 0.66 },
	{ material: "ClayRoofTiles", source: "RoofingTiles012A", studs: 6, strength: 0.77 },
	{ material: "CorrodedMetal", source: "Metal022", studs: 6, strength: 0.55 },
	{
		material: "CrackedLava",
		source: "Rock050 and Roswaal Lava 1",
		studs: 10,
		strength: 0.41,
		glows: true,
	},
	{ material: "DiamondPlate", source: "DiamondPlate008B", studs: 4, strength: 2 },
	{ material: "Fabric", source: "Fabric086", studs: 4, strength: 0.38 },
	{ material: "Foil", source: "Foil001", studs: 4, strength: 3 },
	{ material: "Glacier", source: "Snow006", studs: 10, strength: 3.15 },
	{ material: "Glass", source: "Plastic010", studs: 6, strength: 0.5 },
	{ material: "Ice", source: "Roswaal Ice 2 and Granite003A", studs: 10, strength: 1.29 },
	{ material: "Leather", source: "Leather037", studs: 4, strength: 3.45 },
	{ material: "Limestone", source: "Rock018", studs: 8, strength: 0.89 },
	{ material: "Metal", source: "Metal055A", studs: 6, strength: 0.7 },
	{ material: "Mud", source: "Ground106", studs: 8, strength: 0.85 },
	{ material: "Pebble", source: "PavingStones141", studs: 6, strength: 1.13 },
	{ material: "Plaster", source: "Plaster001", studs: 8, strength: 0.58 },
	{ material: "Plastic", source: "Plastic013A", studs: 4, strength: 0.5 },
	{ material: "Rock", source: "Rock048", studs: 8, strength: 1.89 },
	{ material: "RoofShingles", source: "RoofingTiles003", studs: 6, strength: 1.01 },
	{ material: "Rubber", source: "Rubber004", studs: 4, strength: 0.94 },
	{ material: "Salt", source: "Snow010A and Roswaal Salt 2", studs: 10, strength: 2.3 },
	{ material: "Sand", source: "Ground093C", studs: 8, strength: 0.46 },
	{ material: "Sandstone", source: "Rock061", studs: 8, strength: 1.67 },
	{ material: "Slate", source: "Rock058", studs: 8, strength: 1.01 },
	{ material: "Snow", source: "Snow010A", studs: 8, strength: 0.52 },
];

const BY_VALUE = new Map(MATERIALS.map((m, i) => [m.value, i]));
const TEXTURE_OF = new Map(MATERIAL_TEXTURES.map((t, layer) => [t.material, { ...t, layer }]));

/** Floats a material takes in the shaders' table: three vec4s. */
export const MATERIAL_ROW = 12;

/** A material's row, by Enum.Material's value: Plastic's for one this table does not know. */
export function materialIndex(value: unknown): number {
	return typeof value === "number" ? (BY_VALUE.get(value) ?? 0) : 0;
}

/**
 * The table as the shaders read it: three vec4s a row --
 * (spec, gloss, metal, grain), (grain size, shade, pattern, texture) and
 * (the texture's studs, its strength, its tint and whether it glows, packed
 * by packLook, its light highlight: LIGHT_SHINE). `texture` is its layer + 1 once
 * that layer has loaded, and 0 until then, when the pattern is drawn instead.
 */
/**
 * `loaded`: the texture layers in the view; `slot`: where each one is in its
 * array, which holds only the materials the place uses (the layer itself
 * when every material has one). 0 for a material with none loaded.
 */
/**
 * How strong a light object's highlight is on a material, against its sun
 * highlight's `spec`, where Studio's differ: fitted to Studio's captures of
 * plates under PointLights (Future lighting, 1 Dec 2026). SmoothPlastic
 * matched as it was (1); Plastic shows almost none; Metal's is a sharp spot
 * bright enough to clip to white at its middle, in its own colour round it.
 * Every other material as before: DiamondPlate's and Foil's `spec` was
 * lowered for their sun highlight (17 Dec 2026), and theirs here keeps their
 * light highlight as strong as it was.
 */
export const LIGHT_SHINE: Readonly<Record<string, number>> = {
	Plastic: 0.17,
	Metal: 14,
	DiamondPlate: 2.17,
	Foil: 2.17,
};

/**
 * How much of a part's Reflectance its material shows, fitted to Studio's
 * captures of test plates, same camera (17 Dec 2026): 42 materials at
 * Reflectance 0 to 1, Level 21, under the place's Sky, seen from three
 * heights. Plastic, SmoothPlastic and Glass mix in what they reflect by it
 * (Plastic and SmoothPlastic keep a trace of their own light at 1); every
 * other material looks the same at 1 as at 0, metals too: their sun
 * highlight is the same at any Reflectance (view.ts's METAL_SUN_SHINE).
 */
export const REFLECTANCE_SHOWN: Readonly<Record<string, number>> = {
	Plastic: 0.965,
	SmoothPlastic: 0.99,
	Glass: 1,
};

/**
 * What each material multiplies its part's Color by, red, green and blue,
 * fitted to Studio's captures of test plates, same camera (17 Dec 2026):
 * every material in mid grey, a saturated red and a near-white, at
 * Reflectance 0, Level 21, sunlit from above and shaded at the side. Most of
 * Studio's are darker than Plastic, a few warmer or cooler; one not here is
 * its Color as it is. MATERIAL_TEXTURES' `strength` was fitted from the same
 * captures, to how far each plate's light and dark parts spread.
 */
export const MATERIAL_TINT: Readonly<Record<string, readonly [number, number, number]>> = {
	Wood: [0.665, 0.599, 0.599],
	WoodPlanks: [0.59, 0.59, 0.59],
	Marble: [0.441, 0.469, 0.53],
	Basalt: [0.441, 0.441, 0.441],
	Slate: [0.817, 0.817, 0.817],
	CrackedLava: [0.073, 0.107, 0.131],
	Concrete: [0.729, 0.729, 0.729],
	Limestone: [1, 1, 0.942],
	Granite: [0.601, 0.57, 0.521],
	Pavement: [0.882, 0.882, 0.882],
	Brick: [1.101, 0.96, 0.832],
	Pebble: [0.819, 0.819, 0.777],
	Cobblestone: [0.797, 0.797, 0.797],
	Rock: [0.715, 0.715, 0.715],
	Sandstone: [1.106, 1, 0.927],
	CorrodedMetal: [1.703, 1.081, 0.765],
	DiamondPlate: [1.21, 1.21, 1.21],
	Foil: [1.4, 1.4, 1.4],
	Grass: [0.653, 0.653, 0.588],
	LeafyGrass: [0.618, 0.568, 0.528],
	Sand: [0.879, 0.879, 0.789],
	Fabric: [0.708, 0.708, 0.708],
	Snow: [0.834, 0.834, 0.834],
	Mud: [0.528, 0.528, 0.528],
	Ground: [0.47, 0.47, 0.435],
	Asphalt: [1.075, 1.075, 1.075],
	Salt: [0.956, 0.956, 0.956],
	Ice: [1.059, 1.059, 1.124],
	Glacier: [0.812, 0.885, 0.885],
	Cardboard: [0.365, 0.365, 0.365],
	Carpet: [0.937, 0.937, 0.937],
	CeramicTiles: [0.876, 0.876, 0.876],
	ClayRoofTiles: [0.423, 0.423, 0.423],
	RoofShingles: [0.561, 0.561, 0.511],
	Leather: [0.748, 0.748, 0.748],
	Plaster: [0.72, 0.72, 0.72],
	Rubber: [0.589, 0.589, 0.589],
};

/**
 * How much of a metal's light is a metal's, from the same captures: the
 * share of view.ts's METAL_DIFFUSE_CUT and METAL_FILL_CUT it takes, and of
 * its reflection; the rest is lit as a plain material. A metal's ambient
 * shows its texture's light and dark only as far as it is not a metal's, as
 * Studio's shaded sides of Metal, DiamondPlate and Foil showed none. Carried
 * in the table as 0.5 + half of it, so every metal reads as one above 0.5.
 */
export const METAL_SHARE: Readonly<Record<string, number>> = {
	CorrodedMetal: 0.32,
	DiamondPlate: 0.6,
};

/**
 * A tint as the shaders' table carries it, with a texture's glow, in one
 * float: the glow in bit 0, the green's level in the next eight bits as
 * 2^(n / TINT_LEVEL - TINT_LEAST), red and blue against it in seven bits each
 * as 2^(n / TINT_HUE - 1). Under 2^24, so a float holds it exactly.
 */
export const TINT_LEVEL = 42.5;
export const TINT_LEAST = 4;
export const TINT_HUE = 64;
export function packLook(tint: readonly [number, number, number], glows: boolean): number {
	const step = (x: number, scale: number, least: number, most: number) =>
		Math.max(0, Math.min(most, Math.round((Math.log2(Math.max(x, 1e-6)) + least) * scale)));
	const g = Math.max(tint[1], 1e-6);
	const level = step(g, TINT_LEVEL, TINT_LEAST, 255);
	const red = step(tint[0] / g, TINT_HUE, 1, 127);
	const blue = step(tint[2] / g, TINT_HUE, 1, 127);
	return (glows ? 1 : 0) + 2 * level + 512 * red + 65536 * blue;
}
/** A packed look's tint, as the shaders unpack it. */
export function tintOf(packed: number): [number, number, number] {
	const level = 2 ** (((packed >> 1) & 255) / TINT_LEVEL - TINT_LEAST);
	return [
		level * 2 ** (((packed >> 9) & 127) / TINT_HUE - 1),
		level,
		level * 2 ** (((packed >> 16) & 127) / TINT_HUE - 1),
	];
}

/** A part's Reflectance as its look carries it to the shaders: see REFLECTANCE_SHOWN. */
export function reflectanceShown(material: number, reflectance: number): number {
	const m = MATERIALS[material] ?? MATERIALS[0];
	return reflectance * (REFLECTANCE_SHOWN[m.name] ?? 0);
}

export function materialBlock(
	loaded: ReadonlySet<number> = new Set(),
	slot: (layer: number) => number = (layer) => layer,
): Float32Array {
	const out = new Float32Array(MATERIALS.length * MATERIAL_ROW);
	MATERIALS.forEach((m, i) => {
		const t = TEXTURE_OF.get(m.name);
		const layer = t && loaded.has(t.layer) ? slot(t.layer) + 1 : 0;
		out.set(
			[
				m.spec,
				m.gloss,
				m.metal ? 0.5 + 0.5 * (METAL_SHARE[m.name] ?? 1) : 0,
				m.grain,
				m.grainSize,
				m.shade,
				MATERIAL_PATTERN[m.pattern],
				layer,
				t?.studs ?? 1,
				t?.strength ?? 0,
				packLook(MATERIAL_TINT[m.name] ?? [1, 1, 1], t?.glows === true),
				LIGHT_SHINE[m.name] ?? 1,
			],
			i * MATERIAL_ROW,
		);
	});
	return out;
}
