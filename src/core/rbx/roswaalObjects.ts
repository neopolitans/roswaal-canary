/**
 * Roswaal's own objects in a place: what a place holds for an effect Roblox
 * has no class for, kept as an ordinary Folder so Studio opens, saves and
 * publishes it like any other.
 *
 * A Roswaal object is a Folder tagged `RoswaalInstance`, with a `RoswaalClass`
 * attribute naming what it is, and its settings as attributes beside that.
 * Its ExplorerIconContent is Roswaal's mark, uploaded by its author as a public
 * image, so Studio's Explorer shows it as Roswaal's rather than as a folder.
 * Nothing here is a Roblox class, and nothing reads like one: Studio sees a
 * Folder, and Roswaal reads the tag.
 *
 * A setting missing, or of another type, is its default: a place made by an
 * older Roswaal, or edited by hand in Studio, still reads.
 */

import { attributeEdit, attributeEntries, tagsOf } from "./attributes.js";
import type { RbxInstance } from "./dom.js";

/** The tag every Roswaal object carries. */
export const ROSWAAL_TAG = "RoswaalInstance";
/** The attribute naming which Roswaal class an object is. */
export const ROSWAAL_CLASS_ATTRIBUTE = "RoswaalClass";
/**
 * Roswaal's mark, as the Explorer icon of a Roswaal object whose class has
 * none of its own (`explorerIcon`).
 */
export const ROSWAAL_ICON = "rbxassetid://85353969439166";

/**
 * A test of another setting of the same object, for when a setting does
 * anything (`appliesWhen`): an enum's item among `is` or not among `isNot`,
 * a number `above` or `below` a value, a boolean `on` or off. Data and not a
 * function, so Properties and the docs page say it in the same words
 * (`conditionText`).
 */
export type RoswaalCondition =
	| { setting: string; is: readonly string[] }
	| { setting: string; isNot: readonly string[] }
	| { setting: string; above: number }
	| { setting: string; below: number }
	| { setting: string; on: boolean };

/**
 * What every setting may have beside its kind's own: when it does anything.
 * Every condition holds where it does; under any other values it is kept,
 * shown and editable, and the drawing does not read it. Only what the
 * renderer is known not to read is said: a setting a material's own
 * settings may stand in for (a SketchbookMaterialProperties' HatchStyle) is
 * said by Properties only where the object holds no such material.
 */
interface RoswaalSettingBase {
	appliesWhen?: readonly RoswaalCondition[];
	/**
	 * Of a class that is the settings of parts and of clouds (a
	 * SketchbookStyle: `STYLE_HOSTS`, `CLOUD_STYLE_HOSTS`), the ones it does
	 * something for; left out, both. In the other it is kept, shown and
	 * editable, and Properties says it is not used there.
	 */
	appliesTo?: "parts" | "clouds";
}

/** One setting of a Roswaal class, kept as an attribute of the same name. */
export type RoswaalSetting = RoswaalSettingBase &
	(
		| { name: string; kind: "bool"; default: boolean; description: string }
		| {
				name: string;
				kind: "number";
				default: number;
				min: number;
				max: number;
				/** What the number counts, where it is a length or the like: "studs". */
				unit?: string;
				description: string;
		  }
		/**
		 * Materials and a weight from 0 to 1 for each, as one string attribute
		 * Studio shows and lets be edited: `Glass=1, SmoothPlastic=0.4`.
		 * Material names are Enum.Material's; one this Roswaal does not draw is
		 * kept and does nothing.
		 */
		| {
				name: string;
				kind: "materials";
				default: Readonly<Record<string, number>>;
				description: string;
		  }
		/**
		 * One of Enum.Material's items, kept by its name as a string attribute,
		 * which Studio shows and lets be typed: `SmoothPlastic`. A name this
		 * Roswaal does not draw is kept and does nothing.
		 */
		| { name: string; kind: "material"; default: string; description: string }
		/** A Color3 attribute, read as `[r, g, b]` from 0 to 255, as Properties shows a colour. */
		| {
				name: string;
				kind: "color";
				default: readonly [number, number, number];
				description: string;
		  }
		/**
		 * One of a list of names of Roswaal's own, kept as a string attribute,
		 * which Studio shows and lets be typed: `Crosshatch`. A name not in the
		 * list reads as the default, as a place made by a newer Roswaal may hold.
		 */
		| {
				name: string;
				kind: "enum";
				items: readonly string[];
				default: string;
				/** What it was written as before: see `RoswaalWas` and `settingHeld`. */
				was?: readonly RoswaalWas[];
				description: string;
		  }
	);

/**
 * A heading Properties lists a class's settings under, as Studio's
 * Properties has its categories, and the settings under it in the order
 * they are listed. Only how they are shown: the place keeps every setting
 * as an attribute of the Folder, as it always did.
 */
export interface RoswaalCategory {
	name: string;
	settings: readonly string[];
	/** Open in Properties until it is shut, as the first heading always is. */
	open?: boolean;
}

/**
 * What a setting was written as before it was renamed, or one of its items
 * was: the attribute's name then, and the item each of its values is now,
 * by the value as text (`true`, `Blueprint`). A value not listed says
 * nothing. Under another name it is read only where the object has no
 * attribute of the setting's own; under the setting's own name it is an
 * item's old name, read wherever it is held. Both are written as they now
 * are when the object's settings are next written (`withEverySetting`),
 * and an attribute under another name is taken out.
 */
export interface RoswaalWas {
	name: string;
	values: Readonly<Record<string, string>>;
}

/**
 * A setting's value as read: a materials setting's is its weights by material
 * name, a material's its name, an enum's the item's name, and a colour's its
 * `[r, g, b]` from 0 to 255.
 */
export type RoswaalValue =
	| boolean
	| number
	| string
	| readonly number[]
	| Readonly<Record<string, number>>;

export interface RoswaalClass {
	name: string;
	/**
	 * Where the editor offers to add one: the classes of the instances it is
	 * listed under, or the Roswaal class of a Roswaal object it is listed
	 * under (`roswaalHolder`). One may be moved anywhere after, as any Folder may.
	 */
	offeredUnder: readonly string[];
	/**
	 * The service it does something within, at any depth: anywhere else it is
	 * kept and shown, and does nothing.
	 */
	appliesWithin: string;
	/**
	 * The Roswaal class it does something as a child of, where it is a part
	 * of another's settings: directly inside one that itself applies. Anywhere
	 * else it is kept and shown, and does nothing.
	 */
	appliesUnder?: string;
	/**
	 * Of a class that applies under another (`appliesUnder`): several are
	 * each drawn, one over another (a CloudLayer), rather than the first for
	 * a material, so none is passed over for another, and none stands in
	 * for its parent's settings.
	 */
	layer?: boolean;
	/**
	 * The classes of the instances, and of the Roswaal objects
	 * (`roswaalHolder`), it does something directly inside, where it is the
	 * settings of what it is in (a SketchbookStyle in a Part, a Model or a
	 * CloudLayer). Anywhere else it is kept and shown, and does nothing.
	 */
	appliesInside?: readonly string[];
	/**
	 * Of what it applies inside, those that are in another service than
	 * `appliesWithin`, and which it is: a CloudEffect is in Lighting.
	 */
	insideWithin?: Readonly<Record<string, string>>;
	/**
	 * The effect it does something for, where it is not inside that effect: a
	 * SketchbookStyle is used only while a SketchbookEffect is drawn.
	 */
	needsEffect?: string;
	/**
	 * The effect drawn in its place where both are: a PainterlyEffect is not
	 * drawn while a SketchbookEffect is, each being the whole picture.
	 */
	yieldsTo?: string;
	/**
	 * Its icon: "effect" for a graphical effect, which wears Roswaal's class
	 * icon (a rounded square with the mark), "material" for a material's
	 * settings within one (a framed checker with the mark), and "style" for
	 * an instance's own settings for one (a page with a turned corner), each
	 * tinted as the classes of the service it applies within are; "clouds"
	 * for what Terrain's Clouds do (two clouds with the mark), and "cloud"
	 * for a layer more of them, which wears the Clouds class's own icon
	 * in that tint, "camera" for a camera's look, the Camera class's, and
	 * "mist" for low fog, which wears the Atmosphere class's own;
	 * "weather" for rain and snow, Material Symbols' rainy in that tint;
	 * "water" for a look for Terrain's water, Material Symbols' water, as
	 * the class catalogue gives BuoyancySensor, in that tint. Without one,
	 * Roswaal's mark alone.
	 */
	icon?:
		| "effect"
		| "material"
		| "style"
		| "clouds"
		| "cloud"
		| "camera"
		| "mist"
		| "weather"
		| "water";
	/**
	 * Its Explorer icon in Studio, an image its author uploaded: without one,
	 * Roswaal's mark (`ROSWAAL_ICON`).
	 */
	explorerIcon?: string;
	description: string;
	settings: readonly RoswaalSetting[];
	/**
	 * Its settings under headings, each listed once (`settingGroups`); a
	 * class with few is listed flat, in the order of `settings`.
	 */
	categories?: readonly RoswaalCategory[];
}

/**
 * What a SketchbookStyle is the settings of: the parts the Place Editor
 * draws (scene.ts's PARTS, and unions), and Models, whose style holds for
 * every part in them.
 */
export const STYLE_HOSTS: readonly string[] = [
	"Part",
	"WedgePart",
	"CornerWedgePart",
	"TrussPart",
	"SpawnLocation",
	"Seat",
	"VehicleSeat",
	"MeshPart",
	"UnionOperation",
	"IntersectOperation",
	"Model",
];

/**
 * The clouds a SketchbookStyle is the settings of: Terrain's Clouds (the
 * place's own), a CloudEffect (those and every CloudLayer in it) and a
 * CloudLayer. See roswaalDrawn.ts's `cloudStyles` for which is used.
 */
export const CLOUD_STYLE_HOSTS: readonly string[] = ["Clouds", "CloudEffect", "CloudLayer"];

const SKETCHBOOK_LINE_STYLES = ["Ink", "Pencil", "Charcoal", "Brush", "Technical", "GPen"];
const SKETCHBOOK_HATCH_STYLES = [
	"Crosshatch",
	"Parallel",
	"Stipple",
	"Scribble",
	"Contour",
	"Halftone",
	"Woodcut",
	"None",
	"Wavy",
	"Zigzag",
	"Engraving",
	"CrossContour",
	"Dashed",
];
const SKETCHBOOK_SHADING_STYLES = [
	"Wash",
	"Flat",
	"Pencil",
	"Gouache",
	"InkWash",
	"Marker",
	"Pastel",
	"Screentone",
	"Oil",
];
/** A CloudLayer's CloudType's items, lowest-looking to thinnest: see clouds.ts's CLOUD_LOOKS. */
export const CLOUD_TYPES = [
	"Cumulus",
	"Stratocumulus",
	"Stratus",
	"Altocumulus",
	"Cirrus",
	"Cirrostratus",
] as const;
// Cyanotype: the photographic process blueprints were printed by.
const SKETCHBOOK_PALETTES = [
	"Natural",
	"Sepia",
	"Cyanotype",
	"Duotone",
	"Monochrome",
	"Sanguine",
	"Risograph",
	"Pastel",
	"Moonlight",
	"Vintage",
];
// Each first as the page was drawn before there was a choice.
const HATCH_BY = ["Tone", "Light"];
const LINE_INKS = ["Fixed", "Contrast"];
const LINE_FADES = ["None", "Ends", "Centre"];
const LINE_PRESSURES = ["Even", "Taper", "Swell"];
const BRUSH_TEXTURES = ["Smooth", "Dry", "Wet"];

/** A SketchbookEffect's line settings do nothing without lines. */
const WITH_LINES: readonly RoswaalCondition[] = [
	{ setting: "LineWidth", above: 0 },
	{ setting: "OutlinesTransparency", below: 1 },
];

/** What oil's strokes are read by. */
const IN_OIL: readonly RoswaalCondition[] = [{ setting: "ShadingStyle", is: ["Oil"] }];
/** What the painter's light's colours are read by. */
const PAINTERLY: readonly RoswaalCondition[] = [...IN_OIL, { setting: "PainterlyLight", above: 0 }];
/** Which way oil's strokes lie on a surface: StrokeAlong's items. */
const STROKE_ALONG = ["Contour", "Slope"];

/**
 * The settings a SketchbookStyle and a SketchbookMaterialProperties both
 * hold, the same names, kinds and items for both: `noun` is what they are
 * the settings of, `whose` its possessive, and `inherited` what a setting
 * left to inherit is. An enum's first item and default is `Inherit`; a
 * number or a colour has an `Override` switch before it, off by default.
 * Everything here does nothing while Keep leaves it as the place draws it.
 *
 * `clouds`: the class is the settings of clouds too (a SketchbookStyle),
 * whose lines are drawn from their edges alone: it has a LineWidth, which a
 * part's lines have the page's for, and what works along a part's edges or
 * on its surface is said to be the parts' (`appliesTo`).
 */
function perPartSettings(
	noun: string,
	whose: string,
	inherited: string,
	clouds = false,
): RoswaalSetting[] {
	const notKept: RoswaalCondition = { setting: "Keep", isNot: ["Keep"] };
	const override = (name: string, also: readonly RoswaalCondition[] = []): RoswaalSetting => ({
		name: `Override${name}`,
		appliesWhen: [notKept, ...also],
		kind: "bool",
		default: false,
		description: `Whether ${name} is used over ${inherited}.`,
	});
	const overridden = (name: string, also: readonly RoswaalCondition[] = []) => [
		notKept,
		...also,
		{ setting: `Override${name}`, on: true },
	];
	const inherit = `Inherit is ${inherited}`;
	const ofParts = new Set([
		"OverrideLineExtent",
		"LineExtent",
		"LineFade",
		"OverrideLineFadeLength",
		"LineFadeLength",
		"OverrideLineOvershoot",
		"LineOvershoot",
		"LinePressure",
		"BrushTexture",
		"HatchStyle",
		"OverrideLineDetail",
		"LineDetail",
		"HatchBy",
		"OverrideSpotBlacks",
		"SpotBlacks",
		"OverrideSpotColor",
		"SpotColor",
		"OverrideShadingTransparency",
		"ShadingTransparency",
	]);
	/** A share, 0 to 1, with its switch. */
	const share = (
		name: string,
		byDefault: number,
		description: string,
		also: readonly RoswaalCondition[] = [],
	): RoswaalSetting[] => [
		override(name, also),
		{
			name,
			appliesWhen: overridden(name, also),
			kind: "number",
			default: byDefault,
			min: 0,
			max: 1,
			description: `${description}, with Override${name} on.`,
		},
	];
	const ink = (
		name: string,
		byDefault: [number, number, number],
		description: string,
		also: readonly RoswaalCondition[] = [],
	): RoswaalSetting[] => [
		override(name, also),
		{
			name,
			appliesWhen: overridden(name, also),
			kind: "color",
			default: byDefault,
			description: `${description}, with Override${name} on.`,
		},
	];
	const oils: readonly RoswaalCondition[] = [{ setting: "ShadingStyle", is: ["Inherit", "Oil"] }];
	const duotone: readonly RoswaalCondition[] = [{ setting: "Palette", is: ["Inherit", "Duotone"] }];
	// The effect's other settings that a pixel can be told by what it shows
	// (sketchbook.ts's SketchbookSlotTable). The rest are the sheet's, the
	// screen's or the sky's; and Reflections is laid before there is a page,
	// by the place's own shader, one share for all of it.
	const others: RoswaalSetting[] = [
		...share("Intensity", 1, `How much of ${noun} is the page, over the frame as it was`),
		{
			name: "LineInk",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...LINE_INKS],
			default: "Inherit",
			description: `What ${whose} lines and hatching are inked in; ${inherit}.`,
		},
		...share("LineDetail", 0.5, `How many of ${whose} creases are drawn beside its silhouette`),
		...share("OutlinesTransparency", 0, `How far ${whose} lines are left out`),
		{
			name: "HatchBy",
			appliesWhen: [notKept, { setting: "HatchStyle", isNot: ["None"] }],
			kind: "enum",
			items: ["Inherit", ...HATCH_BY],
			default: "Inherit",
			description: `What ${whose} shade is hatched by; ${inherit}.`,
		},
		...share("SpotBlacks", 0, `How much of ${whose} shade is filled with solid ink`),
		...ink("SpotColor", [46, 38, 34], `The ink SpotBlacks fills ${whose} shade with`),
		...share("ShadingTransparency", 0, `How far ${whose} hatching is left out`),
		{
			name: "Palette",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...SKETCHBOOK_PALETTES],
			default: "Inherit",
			description: `The colours ${noun} is finished in; ${inherit}.`,
		},
		...ink(
			"DuotoneDark",
			[38, 34, 84],
			"With Palette Duotone, the colour of the ink and the darkest tones",
			duotone,
		),
		...ink(
			"DuotoneLight",
			[250, 226, 196],
			"With Palette Duotone, the colour of the bare paper and the lightest tones",
			duotone,
		),
		...share("ColorTransparency", 0, `How far ${whose} colour is left out`),
		...share("AerialPerspective", 0, `How far ${noun} lightens with distance`),
		...share("Boil", 0, `How far ${noun} is drawn anew at each step of the effect's BoilRate`),
		override("StrokeSize", oils),
		{
			name: "StrokeSize",
			appliesWhen: overridden("StrokeSize", oils),
			kind: "number",
			default: 26,
			min: 6,
			max: 120,
			unit: "px",
			description: `How broad ${whose} brushstrokes are in oil, with OverrideStrokeSize on.`,
		},
		...share("StrokeFlow", 1, `How far ${whose} brushstrokes follow what they paint in oil`, oils),
		...share("Impasto", 0.5, `How thick ${whose} oil paint is`, oils),
	];
	const width: RoswaalSetting[] = [
		{ ...override("LineWidth"), appliesTo: "clouds" },
		{
			name: "LineWidth",
			appliesWhen: overridden("LineWidth"),
			appliesTo: "clouds",
			kind: "number",
			default: 1.6,
			min: 0,
			max: 6,
			description:
				"The outline's width in pixels of a view 1080 high, with OverrideLineWidth on; 0 draws none. Parts' lines are the effect's LineWidth.",
		},
	];
	const all: RoswaalSetting[] = [
		{
			name: "Keep",
			kind: "enum",
			items: ["Inherit", "Keep", "Paint"],
			default: "Inherit",
			description: `Keep leaves ${noun} as the place draws it; Paint draws it as the page, inside something kept. ${inherit}.`,
		},
		{
			name: "LineStyle",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...SKETCHBOOK_LINE_STYLES, "None"],
			default: "Inherit",
			description: clouds
				? `What ${whose} lines are drawn with; None draws none. ${inherit}. Clouds have no lines until one of LineStyle, LineColor or LineWidth is set for them.`
				: `What ${whose} lines are drawn with; None draws none. ${inherit}.`,
		},
		...(clouds ? width : []),
		override("LineColor"),
		{
			name: "LineColor",
			appliesWhen: overridden("LineColor"),
			kind: "color",
			default: [46, 38, 34],
			description: `The ink on ${noun}, with OverrideLineColor on.`,
		},
		override("LineExtent"),
		{
			name: "LineExtent",
			appliesWhen: overridden("LineExtent"),
			kind: "number",
			default: 1,
			min: 0.05,
			max: 1,
			description: `How much of each of ${whose} edges its line covers, with OverrideLineExtent on.`,
		},
		{
			name: "LineFade",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...LINE_FADES],
			default: "Inherit",
			description: `Where ${whose} lines fade; ${inherit}.`,
		},
		override("LineFadeLength", [{ setting: "LineFade", isNot: ["None"] }]),
		{
			name: "LineFadeLength",
			appliesWhen: overridden("LineFadeLength", [{ setting: "LineFade", isNot: ["None"] }]),
			kind: "number",
			default: 0.15,
			min: 0,
			max: 1,
			description: `How much of ${whose} lines fades (with Ends, the share at each end; with Centre, the share either side of the middle), with OverrideLineFadeLength on.`,
		},
		override("LineOvershoot"),
		{
			name: "LineOvershoot",
			appliesWhen: overridden("LineOvershoot"),
			kind: "number",
			default: 0,
			min: 0,
			max: 24,
			unit: "px",
			description: `How far ${whose} lines run past their corners, with OverrideLineOvershoot on.`,
		},
		{
			name: "LinePressure",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...LINE_PRESSURES],
			default: "Inherit",
			description: `How ${whose} lines' weight runs along them; ${inherit}.`,
		},
		{
			name: "BrushTexture",
			appliesWhen: [notKept, { setting: "LineStyle", is: ["Inherit", "Brush"] }],
			kind: "enum",
			items: ["Inherit", ...BRUSH_TEXTURES],
			default: "Inherit",
			description: `The stroke of ${whose} brush lines; ${inherit}.`,
		},
		{
			name: "HatchStyle",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...SKETCHBOOK_HATCH_STYLES],
			default: "Inherit",
			description: `How ${whose} shade is drawn; ${inherit}.`,
		},
		{
			name: "ShadingStyle",
			appliesWhen: [notKept],
			kind: "enum",
			items: ["Inherit", ...SKETCHBOOK_SHADING_STYLES],
			default: "Inherit",
			description: `What ${whose} colour is laid in; ${inherit}.`,
		},
		override("Wash"),
		{
			name: "Wash",
			appliesWhen: overridden("Wash"),
			kind: "number",
			default: 0.6,
			min: 0,
			max: 1,
			description: `How heavy the hand that paints ${noun}, with OverrideWash on.`,
		},
		...others,
	];
	return clouds
		? all.map((setting) =>
				ofParts.has(setting.name) ? { ...setting, appliesTo: "parts" } : setting,
			)
		: all;
}

/** The headings both per-part classes list their settings under: the effect's, as far as they go. */
function perPartCategories(effect: readonly string[], clouds = false): RoswaalCategory[] {
	return [
		{ name: "Effect", settings: [...effect, "OverrideIntensity", "Intensity"] },
		{
			name: "Lines",
			// Open with Effect: Effect alone holds little more than Keep.
			open: true,
			settings: [
				"LineStyle",
				...(clouds ? ["OverrideLineWidth", "LineWidth"] : []),
				"OverrideLineColor",
				"LineColor",
				"LineInk",
				"OverrideLineDetail",
				"LineDetail",
				"OverrideOutlinesTransparency",
				"OutlinesTransparency",
				"OverrideLineExtent",
				"LineExtent",
				"LineFade",
				"OverrideLineFadeLength",
				"LineFadeLength",
				"OverrideLineOvershoot",
				"LineOvershoot",
				"LinePressure",
				"BrushTexture",
			],
		},
		{
			name: "Hatching",
			settings: [
				"HatchStyle",
				"HatchBy",
				...["OverrideSpotBlacks", "SpotBlacks", "OverrideSpotColor", "SpotColor"],
				...["OverrideShadingTransparency", "ShadingTransparency"],
			],
		},
		{
			name: "Colour",
			settings: [
				...["ShadingStyle", "OverrideWash", "Wash", "OverrideStrokeSize", "StrokeSize"],
				...["OverrideStrokeFlow", "StrokeFlow", "OverrideImpasto", "Impasto", "Palette"],
				...["OverrideDuotoneDark", "DuotoneDark", "OverrideDuotoneLight", "DuotoneLight"],
				...["OverrideColorTransparency", "ColorTransparency"],
			],
		},
		{ name: "Depth", settings: ["OverrideAerialPerspective", "AerialPerspective"] },
		{ name: "Motion", settings: ["OverrideBoil", "Boil"] },
	];
}

/**
 * The settings an object of the per-part classes overrides (a
 * SketchbookStyle's or a SketchbookMaterialProperties'), by name: an enum
 * not `Inherit`, and the value of each setting whose `Override` switch is
 * on, under its own name. The switches themselves, Enabled and Material are
 * left out. In the class's order, so two alike are written alike.
 */
export function overriddenSettings(
	known: RoswaalClass,
	values: Readonly<Record<string, RoswaalValue>>,
): Record<string, RoswaalValue> {
	const out: Record<string, RoswaalValue> = {};
	const names = new Set(known.settings.map((setting) => setting.name));
	for (const setting of known.settings) {
		const value = values[setting.name];
		if (setting.kind === "enum" && setting.items[0] === "Inherit") {
			if (typeof value === "string" && value !== "Inherit") out[setting.name] = value;
		} else if (
			setting.kind !== "bool" &&
			names.has(`Override${setting.name}`) &&
			values[`Override${setting.name}`] === true &&
			value !== undefined
		)
			out[setting.name] = value;
	}
	return out;
}

export const ROSWAAL_CLASSES: Readonly<Record<string, RoswaalClass>> = {
	SSREffect: {
		name: "SSREffect",
		offeredUnder: ["Lighting", "Sky"],
		appliesWithin: "Lighting",
		icon: "effect",
		description:
			"Screen-space reflections: shiny surfaces reflect what is on screen near them, over the sky and the place round the camera.",
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is drawn." },
			{
				name: "Intensity",
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description:
					"How much of a reflection comes from the screen, over the one round the camera.",
			},
			{
				name: "MaxDistance",
				kind: "number",
				default: 256,
				min: 1,
				max: 1024,
				unit: "studs",
				description: "How far a reflected ray is followed.",
			},
			{
				name: "Thickness",
				kind: "number",
				default: 1.5,
				min: 0.05,
				max: 20,
				unit: "studs",
				description: "How deep a surface on screen is taken to be, for a ray passing behind it.",
			},
			{
				name: "Materials",
				kind: "materials",
				default: {},
				description:
					"Materials that reflect at least this much (0 to 1), whatever their parts' Reflectance: Glass=1, SmoothPlastic=0.4.",
			},
		],
	},
	SSRMaterialProperties: {
		name: "SSRMaterialProperties",
		offeredUnder: ["SSREffect"],
		appliesWithin: "Lighting",
		appliesUnder: "SSREffect",
		icon: "material",
		explorerIcon: "rbxassetid://131271910473802",
		description:
			"How one material reflects in the SSREffect it is in: how much, and in what colour. It stands for that material over the SSREffect's Materials.",
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "Material",
				kind: "material",
				default: "SmoothPlastic",
				description: "The material these settings are for.",
			},
			{
				name: "Reflectance",
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description:
					"The material reflects at least this much (0 to 1), whatever its parts' Reflectance.",
			},
			{
				name: "Tint",
				kind: "color",
				default: [255, 255, 255],
				description: "The colour the material's reflections are multiplied by.",
			},
		],
	},
	SketchbookEffect: {
		name: "SketchbookEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		icon: "effect",
		description:
			"The place drawn as a page from a sketchbook: ink lines, hatched shade and thin washes on paper.",
		// By what each does to the page, as the shader lays it: the lines, the
		// shade's marks, the colour, the sheet, where the painting ends, how
		// far it goes into the place, and its time.
		categories: [
			{ name: "Effect", settings: ["Enabled", "Intensity"] },
			{
				name: "Lines",
				settings: [
					"LineStyle",
					"LineWidth",
					"LineColor",
					"LineInk",
					"LineDetail",
					"OutlinesTransparency",
					"LineExtent",
					"LineFade",
					"LineFadeLength",
					"LineOvershoot",
					"LinePressure",
					"BrushTexture",
				],
			},
			{
				name: "Hatching",
				settings: ["HatchStyle", "HatchBy", "SpotBlacks", "SpotColor", "ShadingTransparency"],
			},
			{
				name: "Colour",
				settings: [
					"ShadingStyle",
					"Wash",
					"StrokeSize",
					"StrokeFlow",
					"StrokeAlong",
					"Impasto",
					"PainterlyLight",
					"ShadowTint",
					"LightTint",
					"BandTint",
					"StrokeTaper",
					"Palette",
					"DuotoneDark",
					"DuotoneLight",
					"ColorTransparency",
					"SkyStyle",
					"Reflections",
					"NeonBloom",
				],
			},
			{ name: "Paper", settings: ["PaperType", "PaperTone", "Age", "Fold"] },
			{
				name: "Framing",
				settings: ["EdgeFade", "EdgeFadeShape", "EdgeStyle", "Selection", "FocusLines"],
			},
			{
				name: "Depth",
				settings: [
					"FocusDistance",
					"InFocusRadius",
					"FocusShape",
					"DistanceFade",
					"AerialPerspective",
				],
			},
			{ name: "Transitions", settings: ["TransitionStyle", "TransitionWidth"] },
			{ name: "Motion", settings: ["Boil", "BoilRate"] },
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is drawn." },
			{
				name: "Intensity",
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description: "How much of the picture is the page, over the frame as it was.",
			},
			{
				name: "LineWidth",
				appliesWhen: [{ setting: "OutlinesTransparency", below: 1 }],
				kind: "number",
				default: 1.6,
				min: 0,
				max: 6,
				description: "The lines' width in pixels of a view 1080 high; 0 draws none.",
			},
			{
				name: "LineColor",
				kind: "color",
				default: [46, 38, 34],
				description: "The ink.",
			},
			{
				name: "LineStyle",
				appliesWhen: [
					{ setting: "LineWidth", above: 0 },
					{ setting: "OutlinesTransparency", below: 1 },
				],
				kind: "enum",
				items: ["Ink", "Pencil", "Charcoal", "Brush", "Technical", "GPen"],
				default: "Ink",
				description:
					"What the lines are drawn with: a pen, a grainy graphite pencil, soft smudged charcoal, a brush that swells and runs dry, a drafting pen of one even width, or a flexible nib that swells on near outlines and tapers to a hair.",
			},
			{
				name: "LineDetail",
				appliesWhen: [
					{ setting: "LineWidth", above: 0 },
					{ setting: "OutlinesTransparency", below: 1 },
				],
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description:
					"How many creases are drawn beside the silhouettes: 0 draws the silhouettes alone, 1 every fold and change of colour.",
			},
			{
				name: "Wash",
				kind: "number",
				default: 0.6,
				min: 0,
				max: 1,
				description: "How heavy the hand that paints: flatter, thinner, grainier colour.",
			},
			{
				name: "PaperTone",
				kind: "color",
				default: [244, 238, 226],
				description: "The bare paper.",
			},
			{
				name: "EdgeFade",
				kind: "number",
				default: 0.3,
				min: 0,
				max: 1,
				// An amount: nothing left bare at 0, the whole page at 1, and at its
				// default the border the page was first drawn with.
				description:
					"How much of the page is left unpainted, in from the edge EdgeFadeShape gives it: none at 0, all of it at 1.",
			},
			{
				name: "DistanceFade",
				kind: "number",
				default: 0,
				min: 0,
				max: 4096,
				unit: "studs",
				description: "Past this distance the page is left a drawing; 0 paints it all.",
			},
			// As a DepthOfFieldEffect's two: a band of the place about a
			// distance from the camera. DistanceFade is left a far cut of its
			// own beside them, so a place that has one is drawn as it was.
			{
				name: "FocusDistance",
				kind: "number",
				default: 0,
				min: 0,
				max: 4096,
				unit: "studs",
				description:
					"How far ahead of the camera the page is painted about: further than InFocusRadius from there (FocusShape), the page is left a drawing. 0 paints it all.",
			},
			{
				name: "InFocusRadius",
				appliesWhen: [{ setting: "FocusDistance", above: 0 }],
				kind: "number",
				default: 10,
				min: 0,
				max: 2048,
				unit: "studs",
				description:
					"With a FocusDistance, how far from it is painted whole: a ball's radius, or either side of the distance.",
			},
			{
				name: "Selection",
				kind: "enum",
				// None first: the author's call (19 Dec 2026). PaintOnly at every
				// click leaves the rest of the page a drawing, striking but tiring
				// for everyday editing. It was KeepSelection, a switch, on
				// canary.417; Ignore was IgnoreSelection for a day after.
				items: ["None", "PaintOnly", "Ignore", "PaintExcept"],
				default: "None",
				was: [
					{ name: "IgnoreSelection", values: { true: "Ignore" } },
					{ name: "KeepSelection", values: { true: "PaintOnly" } },
				],
				description:
					"What is made of the selection: nothing, as the rest of the page; it alone is painted and the rest left a drawing; it is left as the place draws it, as a part tagged SketchbookIgnore is; or it alone is left a drawing and the rest painted.",
			},
			{
				name: "HatchStyle",
				appliesWhen: [{ setting: "ShadingTransparency", below: 1 }],
				kind: "enum",
				items: [
					"Crosshatch",
					"Parallel",
					"Stipple",
					"Scribble",
					"Contour",
					"Halftone",
					"Woodcut",
					"None",
					"Wavy",
					"Zigzag",
					"Engraving",
					"CrossContour",
					"Dashed",
				],
				default: "Crosshatch",
				description:
					"How shade is drawn: crossed strokes, strokes one way, dots, loose loops, strokes that wrap round a form, a print's screen of dots, bold tapering cuts, not at all, strokes in a gentle wave, sharp zigzags, engraved lines that swell with the dark, strokes round a form both ways, or dashes.",
			},
			{
				name: "ShadingStyle",
				kind: "enum",
				// One setting for what the colour is laid in, a wash or not: a
				// WashStyle beside it would have had to say which of the two a page
				// goes by. Wash is watercolour, under the name places already keep.
				items: SKETCHBOOK_SHADING_STYLES,
				default: "Wash",
				description:
					"What colour is laid in: watercolour washes, flat fills, coloured pencil, gouache, ink wash, marker, pastel, a comic's tone sheets of dots and lines in the ink, or oil paint in brushstrokes that catch the light.",
			},
			{
				name: "PaperType",
				kind: "enum",
				items: ["Sketchbook", "ColdPress", "HotPress", "Toned", "Newsprint", "Canvas"],
				default: "Sketchbook",
				description:
					"The paper: a sketchbook's, rough or smooth watercolour paper, a mid-tone paper whose lights are added in white, newsprint, or canvas. PaperTone tints each.",
			},
			{
				name: "EdgeStyle",
				appliesWhen: [{ setting: "EdgeFade", above: 0 }],
				kind: "enum",
				items: [
					"Ragged",
					"Torn",
					"Brushed",
					"Soft",
					"Bleed",
					"Taped",
					"Dry",
					"Hatched",
					"Stipple",
					"Watercolour",
				],
				default: "Ragged",
				description:
					"Where the painting ends within EdgeFade: a wash's ragged edge, a torn sheet over the page beneath, brush strokes' streaky ends, a soft fade, a wash bled into wet paper and darker at its rim, a crisp edge where tape was peeled away, a brush run dry along the paper's grain, hatching carried on past the colour, scattered dots, or drops of water along the edge, each a round bloom paler within, its pigment pushed out to a darker rim and bled past it.",
			},
			{
				name: "EdgeFadeShape",
				appliesWhen: [{ setting: "EdgeFade", above: 0 }],
				kind: "enum",
				items: [
					"Ellipse",
					"Margins",
					"Corners",
					"Bands",
					"Selection",
					"Splash",
					"Diagonal",
					"Horizon",
					"Grounded",
				],
				default: "Ellipse",
				description:
					"What EdgeFade leaves unpainted: round the screen's edges, an even margin, the corners, the top and bottom, everything away from the selection and the screen's edges (with nothing selected, as Ellipse), outside an uneven blob of the effect's own, the upper right first, away from the horizon, or the top first.",
			},
			// Roblox's Transparency: 0 is all there, 1 is gone. All three at 0
			// is the page; colour gone is a drawing, and shading too its lines alone.
			{
				name: "OutlinesTransparency",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description: "How far the lines are left out: 0 draws them whole, 1 draws none.",
			},
			{
				name: "ShadingTransparency",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description: "How far the hatching is left out: 0 draws it whole, 1 draws none.",
			},
			{
				name: "ColorTransparency",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How far the colour is left out: 0 paints it whole, 1 leaves the paper, the lines and the hatching.",
			},
			// The finished page's colours changed for a few of its own: over
			// every paper and every way of laying colour, which are drawn as they
			// were and then read by how dark they are.
			{
				name: "Palette",
				kind: "enum",
				items: SKETCHBOOK_PALETTES,
				// The item's name on canary.418 and before.
				was: [{ name: "Palette", values: { Blueprint: "Cyanotype" } }],
				default: "Natural",
				description:
					"The page's colours: its own, warm browns, white lines on blue paper, the two colours DuotoneDark and DuotoneLight, black ink and greys on white, red-brown chalk, pink and teal inks printed one over the other, soft chalky colour, moonlit blues and silver, or a faded print gone yellow.",
			},
			{
				name: "DuotoneDark",
				appliesWhen: [{ setting: "Palette", is: ["Duotone"] }],
				kind: "color",
				default: [38, 34, 84],
				description: "With Palette Duotone, the colour of the ink and the darkest tones.",
			},
			{
				name: "DuotoneLight",
				appliesWhen: [{ setting: "Palette", is: ["Duotone"] }],
				kind: "color",
				default: [250, 226, 196],
				description: "With Palette Duotone, the colour of the bare paper and the lightest tones.",
			},
			{
				name: "SpotBlacks",
				appliesWhen: [{ setting: "ShadingTransparency", below: 1 }],
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How much of the shade is filled with solid ink, the darkest first: 0 fills none.",
			},
			{
				name: "FocusLines",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How many thin tapering lines run in from the screen's edges toward the selection, or the middle with nothing selected: 0 draws none.",
			},
			{
				name: "HatchBy",
				appliesWhen: [
					{ setting: "HatchStyle", isNot: ["None"] },
					{ setting: "ShadingTransparency", below: 1 },
				],
				kind: "enum",
				items: HATCH_BY,
				default: "Tone",
				description:
					"What shade is hatched by: how dark the picture is, or the sun's light alone, so its shadows and the faces turned from it are hatched whatever their paint.",
			},
			{
				name: "AerialPerspective",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How far the drawing lightens with distance: lines thinner and paler, washes nearer the paper, hatching looser. 0 draws the far as the near.",
			},
			{
				name: "Boil",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How far the lines and the hatching are drawn anew at each step of BoilRate, as a hand-drawn film's are from one drawing to the next. 0 holds them still.",
			},
			{
				name: "BoilRate",
				appliesWhen: [{ setting: "Boil", above: 0 }],
				kind: "number",
				default: 8,
				min: 1,
				max: 30,
				unit: "a second",
				description: "How many times a second a boiling page is drawn anew.",
			},
			{
				name: "Age",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How old the paper is: foxing, faint stains, and yellowing toward its edges; 0 is a new sheet.",
			},
			{
				name: "Fold",
				kind: "bool",
				default: false,
				description: "Whether the sheet was once folded: a soft crease across it.",
			},
			{
				name: "NeonBloom",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How far Neon's glow is painted instead, its colour bled into the wet paper round it; 0 leaves the glow as it is.",
			},
			{
				name: "Reflections",
				kind: "number",
				// Under 1: a mirror's whole reflection is a second picture inside
				// the first, and a page reads better with metals that only catch
				// the light (captures, 19 Dec 2026).
				default: 0.3,
				min: 0,
				max: 1,
				description:
					"How much of what the place reflects is painted: the sky, the place round the camera and an SSREffect's reflections. 1 paints them as the place has them, 0 none. The sky they show is the page's own soft tone, not the Sky's images.",
			},
			{
				name: "SkyStyle",
				kind: "enum",
				// Scene first: the page as it was drawn before there was a choice.
				items: ["Scene", "Paper", "Wash"],
				default: "Scene",
				description:
					"What the sky is on the page: the sky as the place draws it, painted as everything else is; bare paper; or one soft wash of its tone.",
			},
			// How each line runs along its edge (1.1.0-rc.2). At their defaults
			// the lines are drawn as they were before there were any.
			{
				name: "LineExtent",
				appliesWhen: WITH_LINES,
				kind: "number",
				default: 1,
				min: 0.05,
				max: 1,
				description: "How much of each edge its line covers, from its middle: 1 draws it whole.",
			},
			{
				name: "LineFade",
				appliesWhen: WITH_LINES,
				kind: "enum",
				items: LINE_FADES,
				default: "None",
				description: "Where the lines fade: nowhere, at their ends, or at their middles.",
			},
			{
				name: "LineFadeLength",
				appliesWhen: [{ setting: "LineFade", isNot: ["None"] }, ...WITH_LINES],
				kind: "number",
				default: 0.15,
				min: 0,
				max: 1,
				description:
					"How much of a line fades: with Ends, the share at each end; with Centre, the share either side of the middle.",
			},
			{
				name: "LineOvershoot",
				appliesWhen: WITH_LINES,
				kind: "number",
				default: 0,
				min: 0,
				max: 24,
				unit: "px",
				description:
					"How far lines run past their corners, in pixels of a view 1080 high, as construction lines do; 0 stops them there.",
			},
			{
				name: "LinePressure",
				appliesWhen: WITH_LINES,
				kind: "enum",
				items: LINE_PRESSURES,
				default: "Even",
				description:
					"How a line's weight runs along it: even, tapering to a point, or swelling in the middle.",
			},
			{
				name: "BrushTexture",
				appliesWhen: [{ setting: "LineStyle", is: ["Brush"] }, ...WITH_LINES],
				kind: "enum",
				items: BRUSH_TEXTURES,
				default: "Smooth",
				description:
					"The brush's stroke: smooth, dry and streaked, or wet with ink pooled at its ends.",
			},
			// A ball about the point ahead is what a focus was meant to be; Band
			// is how it was first drawn (1.1.0-rc.3), every distance within the
			// radius whichever way. A place with a focus is drawn as a ball from
			// here, unless it says Band.
			{
				name: "FocusShape",
				appliesWhen: [{ setting: "FocusDistance", above: 0 }],
				kind: "enum",
				items: ["Sphere", "Band"],
				default: "Sphere",
				description:
					"What is painted about the focus: a ball of InFocusRadius round the point FocusDistance straight ahead of the camera, or every distance from the camera within InFocusRadius of FocusDistance.",
			},
			// Where a painted region meets one left a drawing: at the selection
			// (PaintOnly, PaintExcept), a focus and DistanceFade. Not the edge
			// fade, which has EdgeStyle; not a kept part, which is the place's
			// own pixels to its outline. Automatic is each as it was drawn
			// before there was the setting.
			{
				name: "TransitionStyle",
				kind: "enum",
				items: ["Automatic", "Soft", "Ragged", "Hard", "Hatched"],
				default: "Automatic",
				description:
					"How what is painted meets what is left a drawing, at the selection (PaintOnly, PaintExcept), the focus and DistanceFade: each its own way (a broken wash edge, the selection a cut), a soft fade, a broken wash edge, a crisp cut, or the colour cut and the hatching carried on past it, thinning.",
			},
			{
				name: "TransitionWidth",
				appliesWhen: [{ setting: "TransitionStyle", isNot: ["Automatic", "Hard"] }],
				kind: "number",
				default: 0.25,
				min: 0,
				max: 1,
				description:
					"How wide the meeting is: a share of how far it is from the camera (the focus's far side, DistanceFade), or of half the screen's height round the selection.",
			},
			// The spot blacks' own ink (1.1.0-rc.8): they were in LineColor, so a
			// light LineColor lightened them too. Its default is LineColor's.
			{
				name: "SpotColor",
				appliesWhen: [
					{ setting: "SpotBlacks", above: 0 },
					{ setting: "ShadingTransparency", below: 1 },
				],
				kind: "color",
				default: [46, 38, 34],
				description: "The ink SpotBlacks fills the darkest shade with.",
			},
			// Oil's strokes (1.1.0-rc.12): read by ShadingStyle Oil alone.
			{
				name: "StrokeSize",
				appliesWhen: IN_OIL,
				kind: "number",
				default: 26,
				min: 6,
				max: 120,
				unit: "px",
				description:
					"With ShadingStyle Oil, how broad the brushstrokes are, in pixels of a view 1080 high. They are smaller at edges and detail.",
			},
			{
				name: "StrokeFlow",
				appliesWhen: IN_OIL,
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description:
					"With ShadingStyle Oil, how far the brushstrokes follow what they paint: 0 lays them all one way, 1 round forms and along edges.",
			},
			{
				name: "Impasto",
				appliesWhen: IN_OIL,
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description:
					"With ShadingStyle Oil, how thick the paint is, and so how much its ridges catch the light: 0 is smooth.",
			},
			{
				name: "LineInk",
				kind: "enum",
				items: LINE_INKS,
				default: "Fixed",
				description:
					"What the lines and hatching are inked in: LineColor everywhere, or LineColor on light paint and its light counterpart, the same hue, on dark paint, so lines show on both.",
			},
			// The Painterly preset's (1.1.0-rc.22), after "Dragon Valley" by
			// Mattydou and Opus 5.6: which way oil's strokes lie on a surface,
			// and the painter's light over the place's own. At their defaults
			// oil is laid as it was.
			{
				name: "StrokeAlong",
				appliesWhen: IN_OIL,
				kind: "enum",
				items: STROKE_ALONG,
				default: "Contour",
				description:
					"With ShadingStyle Oil, which way the brushstrokes lie on a surface: level, round what stands and along a slope's contours; or down each surface's slope, upright on a wall.",
			},
			{
				name: "PainterlyLight",
				appliesWhen: IN_OIL,
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"With ShadingStyle Oil, how far the light is painted as a painter has it: shade toward ShadowTint, deepest where it is darkest; light toward LightTint; BandTint where one turns to the other. 0 leaves the place's light as it is.",
			},
			{
				name: "ShadowTint",
				appliesWhen: PAINTERLY,
				kind: "color",
				default: [104, 124, 214],
				description:
					"With PainterlyLight, the hue shade is painted in. Its brightness is not used: a grey changes nothing, and the stronger the colour the further shade is turned to it.",
			},
			{
				name: "LightTint",
				appliesWhen: PAINTERLY,
				kind: "color",
				default: [255, 244, 218],
				description:
					"With PainterlyLight, the hue what the sun reaches is painted in, as ShadowTint is for shade.",
			},
			{
				name: "BandTint",
				appliesWhen: PAINTERLY,
				kind: "color",
				default: [255, 226, 196],
				description:
					"With PainterlyLight, the hue of the narrow band where light turns to shade, as ShadowTint is for shade.",
			},
			{
				name: "StrokeTaper",
				appliesWhen: IN_OIL,
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"With ShadingStyle Oil, how far each brushstroke is a bristle brush's: round where it was pressed down, tapering to its tail, the tail broken dry, and each a little narrower or wider. 0 lays oil's flat strokes.",
			},
		],
	},
	SketchbookMaterialProperties: {
		name: "SketchbookMaterialProperties",
		offeredUnder: ["SketchbookEffect"],
		appliesWithin: "Lighting",
		appliesUnder: "SketchbookEffect",
		icon: "material",
		description:
			"How one material is drawn in the SketchbookEffect it is in: its own lines, hatching, colour and wash, or left as it was.",
		categories: perPartCategories(["Enabled", "Material", "Keep"]),
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "Material",
				kind: "material",
				default: "SmoothPlastic",
				description: "The material these settings are for.",
			},
			...perPartSettings("this material", "this material's", "the effect's").map(
				(setting): RoswaalSetting =>
					// A switch until 1.1.0-rc.2: on kept the material, and off was the
					// effect's, which painted it.
					setting.name === "Keep" && setting.kind === "enum"
						? { ...setting, was: [{ name: "Keep", values: { true: "Keep", false: "Inherit" } }] }
						: setting,
			),
		],
	},
	SketchbookStyle: {
		name: "SketchbookStyle",
		offeredUnder: [...STYLE_HOSTS, ...CLOUD_STYLE_HOSTS],
		appliesWithin: "Workspace",
		appliesInside: [...STYLE_HOSTS, ...CLOUD_STYLE_HOSTS],
		insideWithin: { CloudEffect: "Lighting", CloudLayer: "Lighting" },
		needsEffect: "SketchbookEffect",
		icon: "style",
		explorerIcon: "rbxassetid://118337787755587",
		description:
			"How the part or the clouds it is in, or every part in the Model it is in, is drawn by the SketchbookEffect: its own lines, hatching and colour, or left as it was.",
		categories: perPartCategories(["Enabled", "Keep"], true),
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			...perPartSettings("what it is in", "its", "what holds round it", true),
		],
	},
	CloudEffect: {
		name: "CloudEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		icon: "clouds",
		explorerIcon: "rbxassetid://120044789498040",
		description:
			"More for Terrain's Clouds: whether they follow Workspace.GlobalWind, a drift of their own, shapes that change, their height and their shadows, and an overcast sky.",
		categories: [
			{ name: "Effect", settings: ["Enabled"] },
			{ name: "Motion", open: true, settings: ["Wind", "Drift", "Speed", "Direction", "Evolve"] },
			{
				name: "Layer",
				settings: ["Transparency", "IgnoreTerrainClouds", "Height", "Shadows"],
			},
			{ name: "Sky", settings: ["Overcast"] },
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "Wind",
				kind: "enum",
				items: ["Preview", "Always", "Off"],
				default: "Preview",
				description:
					"Whether the clouds drift with Workspace.GlobalWind: Preview while Settings' Preview GlobalWind is on, Always even with it off, Off never.",
			},
			{
				name: "Drift",
				kind: "enum",
				items: ["None", "Custom"],
				default: "None",
				description:
					"A drift of their own: Custom moves them at Speed towards Direction, beside any wind.",
			},
			{
				name: "Speed",
				appliesWhen: [{ setting: "Drift", is: ["Custom"] }],
				kind: "number",
				default: 10,
				min: 0,
				max: 200,
				unit: "studs/s",
				description: "How fast they drift, as GlobalWind counts it.",
			},
			{
				name: "Direction",
				appliesWhen: [{ setting: "Drift", is: ["Custom"] }],
				kind: "number",
				default: 0,
				min: 0,
				max: 360,
				unit: "degrees",
				description: "The way they drift: 0 towards +X, 90 towards +Z.",
			},
			{
				name: "Evolve",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How quickly their shapes change where they are, drifting or not: 0 never, 1 reformed about every ten seconds.",
			},
			{
				name: "Height",
				kind: "number",
				default: 0,
				min: -15000,
				max: 20000,
				unit: "studs",
				description:
					"How far above or below their usual height, some 20,000 studs up, they are; its CloudLayers move with them, where they keep their type's own height.",
			},
			{
				name: "Shadows",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How dark their soft shadows on terrain and parts are, where the sun's light crosses them: 0 none. Drawn with Cloud detail on in Rendering.",
			},
			{
				name: "Transparency",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How far the sky, the sun and the layers behind show through Terrain's Clouds, their shape and shading kept: 0 none, 1 leaves them out. Their shadows lighten with it. Each CloudLayer has its own.",
			},
			{
				name: "IgnoreTerrainClouds",
				kind: "bool",
				default: false,
				description:
					"Leaves Terrain's Clouds out, and their shadows: only this effect's CloudLayers are drawn. With no Clouds under Terrain, or none Enabled, that is so anyway.",
			},
			{
				name: "Overcast",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How overcast the sky is: the sun's light dimmed and its shadows softened, more light from the sky, the sky greyer and the clouds' Cover raised. 0 leaves the light as it is, 1 is a dull grey day.",
			},
		],
	},
	CloudLayer: {
		name: "CloudLayer",
		offeredUnder: ["CloudEffect"],
		appliesWithin: "Lighting",
		appliesUnder: "CloudEffect",
		layer: true,
		icon: "cloud",
		description:
			"Another layer of cloud in the sky over Terrain's Clouds, of one type: its height, cover, colours and drift. Several may be stacked, lower over higher.",
		categories: [
			{
				name: "Layer",
				open: true,
				settings: ["Enabled", "CloudType", "Cover", "Density", "Transparency"],
			},
			{ name: "Height", settings: ["OverrideHeight", "Height"] },
			{
				name: "Colour",
				settings: ["OverrideColor", "Color", "OverrideShadeColor", "ShadeColor"],
			},
			{ name: "Motion", settings: ["Wind", "Drift", "Speed", "Direction"] },
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is drawn." },
			{
				name: "CloudType",
				kind: "enum",
				items: CLOUD_TYPES,
				default: "Cumulus",
				description:
					"Its kind of cloud: Cumulus puffy with flat bases, Stratocumulus a lumpy sheet of rolls, Stratus a low even grey sheet, Altocumulus small patches in rows, Cirrus high wispy streaks, Cirrostratus a thin high veil.",
			},
			{
				name: "Cover",
				kind: "number",
				default: 0.6,
				min: 0,
				max: 1,
				description: "How much of the sky it covers, as the Clouds' Cover counts it.",
			},
			{
				name: "Density",
				kind: "number",
				default: 0.7,
				min: 0,
				max: 1,
				description: "How thick and opaque it is.",
			},
			{
				name: "Transparency",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How far the sky, the sun and the layers behind show through it, its shape and shading kept: 0 none, 1 draws none of it. Its shadow lightens with it.",
			},
			{
				name: "OverrideHeight",
				kind: "bool",
				default: false,
				description: "Whether Height is used over its type's own height.",
			},
			{
				name: "Height",
				appliesWhen: [{ setting: "OverrideHeight", on: true }],
				kind: "number",
				default: 16000,
				min: 1000,
				max: 80000,
				unit: "studs",
				description: "How high it is, with OverrideHeight on. The Clouds are some 20,000 studs up.",
			},
			{
				name: "OverrideColor",
				kind: "bool",
				default: false,
				description: "Whether Color is used over its type's own.",
			},
			{
				name: "Color",
				appliesWhen: [{ setting: "OverrideColor", on: true }],
				kind: "color",
				default: [255, 255, 255],
				description: "The colour of its sunlit tops, with OverrideColor on.",
			},
			{
				name: "OverrideShadeColor",
				kind: "bool",
				default: false,
				description: "Whether ShadeColor is used over its type's own.",
			},
			{
				name: "ShadeColor",
				appliesWhen: [{ setting: "OverrideShadeColor", on: true }],
				kind: "color",
				default: [150, 156, 170],
				description: "The colour of its shaded undersides, with OverrideShadeColor on.",
			},
			{
				name: "Wind",
				kind: "enum",
				items: ["Preview", "Always", "Off"],
				default: "Preview",
				description:
					"Whether it drifts with Workspace.GlobalWind: Preview while Settings' Preview GlobalWind is on, Always even with it off, Off never.",
			},
			{
				name: "Drift",
				kind: "enum",
				items: ["None", "Custom"],
				default: "None",
				description:
					"A drift of its own: Custom moves it at Speed towards Direction, beside any wind. Its streaks and rolls lie along it.",
			},
			{
				name: "Speed",
				appliesWhen: [{ setting: "Drift", is: ["Custom"] }],
				kind: "number",
				default: 10,
				min: 0,
				max: 200,
				unit: "studs/s",
				description: "How fast it drifts, as GlobalWind counts it.",
			},
			{
				name: "Direction",
				appliesWhen: [{ setting: "Drift", is: ["Custom"] }],
				kind: "number",
				default: 0,
				min: 0,
				max: 360,
				unit: "degrees",
				description: "The way it drifts: 0 towards +X, 90 towards +Z.",
			},
		],
	},
	// 1.1.0-rc.24, after "Dragon Valley" by Mattydou and Opus 5.6: strokes
	// laid one by one on the place's surfaces (painterly.ts), where a
	// SketchbookEffect's Painterly preset works the finished picture over.
	PainterlyEffect: {
		name: "PainterlyEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		yieldsTo: "SketchbookEffect",
		icon: "effect",
		description:
			"The place painted in brush strokes: each laid on a surface, one colour, broad ones first and finer ones over them where there is detail, under a painter's light. After Dragon Valley by Mattydou and Opus 5.6.",
		categories: [
			{ name: "Effect", settings: ["Enabled", "Intensity"] },
			{
				name: "Strokes",
				open: true,
				settings: [
					"StrokeSize",
					"StrokeSpread",
					"Layers",
					"StrokeLength",
					"Overlap",
					"Brush",
					"SkyStrokes",
				],
			},
			{
				name: "Palette",
				settings: ["PaletteStrength", "ShadowTint", "LightTint", "BandTint", "Saturation"],
			},
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is drawn." },
			{
				name: "Intensity",
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description: "How much of the picture is the painting: 0 leaves the place as it is drawn.",
			},
			{
				name: "StrokeSize",
				kind: "number",
				default: 32,
				min: 12,
				max: 96,
				unit: "px",
				description:
					"How broad the broadest strokes are, in pixels of a view 1080 high. Each finer size is half the one before. A device that draws fewer strokes lays them no finer than it can cover the picture with.",
			},
			{
				name: "StrokeSpread",
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description: "How far strokes of one size differ in size: 0 all alike.",
			},
			{
				name: "Layers",
				kind: "number",
				default: 3,
				min: 1,
				max: 3,
				description:
					"How many sizes of stroke are laid: the broadest everywhere, and each finer one only where the picture has detail.",
			},
			{
				name: "StrokeLength",
				kind: "number",
				default: 4,
				min: 1,
				max: 6,
				description: "How long a stroke is, in its own breadths.",
			},
			{
				name: "Overlap",
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description:
					"How far a stroke runs past the edge of what it paints, onto what is beside or behind it: 0 ends every stroke at the edge.",
			},
			{
				name: "Brush",
				kind: "enum",
				items: ["Bristle", "Soft", "Dab"],
				default: "Bristle",
				description:
					"The brush: a flat bristle brush, its strokes ragged at both ends and dry toward the tail; a soft one, feathered; or dabs, short touches set together.",
			},
			{
				name: "SkyStrokes",
				kind: "bool",
				default: true,
				description:
					"Whether the sky is painted in broad strokes too. Off, it is left smooth under the place's strokes.",
			},
			{
				name: "PaletteStrength",
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description:
					"How far the light is painted as a painter has it: shade toward ShadowTint, deepest where it is darkest; light toward LightTint; BandTint where one turns to the other. 0 leaves the place's light as it is.",
			},
			{
				name: "ShadowTint",
				appliesWhen: [{ setting: "PaletteStrength", above: 0 }],
				kind: "color",
				default: [104, 124, 214],
				description:
					"The hue shade is painted in. Its brightness is not used: a grey changes nothing, and the stronger the colour the further shade is turned to it.",
			},
			{
				name: "LightTint",
				appliesWhen: [{ setting: "PaletteStrength", above: 0 }],
				kind: "color",
				default: [255, 244, 218],
				description: "The hue what the sun reaches is painted in, as ShadowTint is for shade.",
			},
			{
				name: "BandTint",
				appliesWhen: [{ setting: "PaletteStrength", above: 0 }],
				kind: "color",
				default: [255, 226, 196],
				description:
					"The hue of the narrow band where light turns to shade, as ShadowTint is for shade.",
			},
			{
				name: "Saturation",
				kind: "number",
				default: 1.25,
				min: 0,
				max: 2,
				description: "How rich the colours are: 1 the place's own, 0 grey.",
			},
		],
	},
	LensEffect: {
		name: "LensEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		icon: "camera",
		description:
			"A camera's look over the finished picture: a vignette, film grain, colour fringes, a lens's bulge, dirt on the lens and bars for a wide picture. Screenshots and videos have it too.",
		categories: [
			{ name: "Effect", settings: ["Enabled"] },
			{ name: "Vignette", open: true, settings: ["Vignette", "VignetteColor", "VignetteShape"] },
			{ name: "Film", settings: ["Grain", "GrainSize"] },
			{ name: "Lens", settings: ["ChromaticAberration", "Distortion", "LensDirt"] },
			{ name: "Frame", settings: ["LetterBox"] },
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "Vignette",
				kind: "number",
				default: 0.35,
				min: 0,
				max: 1,
				description: "How far the corners darken to VignetteColor: 0 none, 1 the corners wholly.",
			},
			{
				name: "VignetteColor",
				appliesWhen: [{ setting: "Vignette", above: 0 }],
				kind: "color",
				default: [0, 0, 0],
				description: "The colour the corners go to.",
			},
			{
				name: "VignetteShape",
				appliesWhen: [{ setting: "Vignette", above: 0 }],
				kind: "enum",
				items: ["Round", "Wide"],
				default: "Round",
				description:
					"Round: a circle, darker at the sides of a wide picture. Wide: an oval that follows the picture's shape.",
			},
			{
				name: "Grain",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How strong the film's grain is. It moves while the camera does or a video is recorded, and holds still at rest. None over a SketchbookEffect's page.",
			},
			{
				name: "GrainSize",
				appliesWhen: [{ setting: "Grain", above: 0 }],
				kind: "enum",
				items: ["Fine", "Coarse"],
				default: "Fine",
				description: "Fine: a grain a pixel. Coarse: soft grains about two pixels across.",
			},
			{
				name: "ChromaticAberration",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description: "How far red and blue part towards the picture's edges: none in the middle.",
			},
			{
				name: "Distortion",
				kind: "number",
				default: 0,
				min: -1,
				max: 1,
				description:
					"A lens's bulge: above 0 barrel, the middle swelling; below 0 pincushion. Clicks still pick what is under the pointer without it.",
			},
			{
				name: "LensDirt",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"Smudges and specks on the lens, lit where bright light is: the sun, Neon's glow, bright sky.",
			},
			{
				name: "LetterBox",
				kind: "enum",
				items: ["None", "2.35", "2.39", "1.85", "Square"],
				default: "None",
				description:
					"Black bars that leave the picture this shape, its width over its height: above and below for a wider one, at the sides for a narrower one.",
			},
		],
	},
	MistEffect: {
		name: "MistEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		icon: "mist",
		description:
			"Fog that lies low: thick below a height and thinning above it, filling valleys and lying on water, lit brighter toward the sun, broken into drifting wisps.",
		categories: [
			{ name: "Effect", settings: ["Enabled"] },
			{ name: "Layer", open: true, settings: ["Height", "Falloff", "Density", "Distance"] },
			{ name: "Colour", settings: ["Color", "Glow", "SunColor"] },
			{ name: "Wisps", settings: ["Patchiness", "WispSize", "Wind", "Speed", "Direction"] },
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "Height",
				kind: "number",
				default: 20,
				min: -10000,
				max: 20000,
				unit: "studs",
				description: "The mist's top, as a height in the world: thick below it, thinning above.",
			},
			{
				name: "Falloff",
				kind: "number",
				default: 16,
				min: 1,
				max: 2000,
				unit: "studs",
				description:
					"How softly it thins round Height: the height over which it goes from thick to none.",
			},
			{
				name: "Density",
				kind: "number",
				default: 0.7,
				min: 0,
				max: 1,
				description:
					"How thick it is: the share of something Distance away, inside the mist, that it hides. 0 none.",
			},
			{
				name: "Distance",
				kind: "number",
				default: 250,
				min: 1,
				max: 50000,
				unit: "studs",
				description:
					"How far one sees into it: something this far away inside it is hidden as much as Density says.",
			},
			{
				name: "Color",
				kind: "color",
				default: [214, 222, 230],
				description: "Its colour, lit by the sky.",
			},
			{
				name: "Glow",
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description: "How much brighter it is looking toward the sun, lit from behind. 0 none.",
			},
			{
				name: "SunColor",
				appliesWhen: [{ setting: "Glow", above: 0 }],
				kind: "color",
				default: [255, 214, 170],
				description: "The colour it glows toward the sun.",
			},
			{
				name: "Patchiness",
				kind: "number",
				default: 0.35,
				min: 0,
				max: 1,
				description: "How much it breaks into wisps with clear gaps between: 0 even.",
			},
			{
				name: "WispSize",
				appliesWhen: [{ setting: "Patchiness", above: 0 }],
				kind: "number",
				default: 60,
				min: 4,
				max: 2000,
				unit: "studs",
				description: "About how far across a wisp is.",
			},
			{
				name: "Wind",
				appliesWhen: [{ setting: "Patchiness", above: 0 }],
				kind: "enum",
				items: ["Preview", "Always", "Off"],
				default: "Preview",
				description:
					"Whether the wisps drift with Workspace.GlobalWind: Preview while Settings' Preview GlobalWind is on, Always even with it off, Off never.",
			},
			{
				name: "Speed",
				appliesWhen: [{ setting: "Patchiness", above: 0 }],
				kind: "number",
				default: 0,
				min: 0,
				max: 100,
				unit: "studs/s",
				description: "A slow drift of their own, beside any wind: 0 none.",
			},
			{
				name: "Direction",
				appliesWhen: [
					{ setting: "Patchiness", above: 0 },
					{ setting: "Speed", above: 0 },
				],
				kind: "number",
				default: 0,
				min: 0,
				max: 360,
				unit: "degrees",
				description: "The way they drift: 0 towards +X, 90 towards +Z.",
			},
		],
	},
	WeatherEffect: {
		name: "WeatherEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		icon: "weather",
		description:
			"Rain, snow or sleet falling round the camera, and surfaces wet or under snow: drawn in the 3D view alone.",
		categories: [
			{ name: "Effect", settings: ["Enabled"] },
			{ name: "Precipitation", open: true, settings: ["Precipitation", "Intensity", "Color"] },
			{ name: "Wind", settings: ["Wind", "Angle", "Direction"] },
			{
				name: "Surfaces",
				settings: ["Wetness", "SnowCover", "Splashes", "EdgeDrips", "DripAmount"],
			},
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "Precipitation",
				kind: "enum",
				items: ["None", "Rain", "Snow", "Sleet"],
				default: "Rain",
				description:
					"What falls: rain in streaks, snow in flakes, sleet as both; None, only the surfaces' settings.",
			},
			{
				name: "Intensity",
				appliesWhen: [{ setting: "Precipitation", isNot: ["None"] }],
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description: "How heavily it falls: 0 none, 1 a downpour or a blizzard.",
			},
			{
				name: "Color",
				appliesWhen: [{ setting: "Precipitation", isNot: ["None"] }],
				kind: "color",
				default: [255, 255, 255],
				description: "A tint over what falls, and over the snow lying on surfaces.",
			},
			{
				name: "Wind",
				appliesWhen: [{ setting: "Precipitation", isNot: ["None"] }],
				kind: "enum",
				items: ["Preview", "Always", "Off"],
				default: "Preview",
				description:
					"Whether it is blown by Workspace.GlobalWind: Preview while Settings' Preview GlobalWind is on, Always even with it off, Off never. With no wind blowing, it falls at Angle.",
			},
			{
				name: "Angle",
				appliesWhen: [{ setting: "Precipitation", isNot: ["None"] }],
				kind: "number",
				default: 0,
				min: 0,
				max: 60,
				unit: "degrees",
				description: "How far from straight down it falls where no wind blows it.",
			},
			{
				name: "Direction",
				appliesWhen: [
					{ setting: "Precipitation", isNot: ["None"] },
					{ setting: "Angle", above: 0 },
				],
				kind: "number",
				default: 0,
				min: 0,
				max: 360,
				unit: "degrees",
				description: "The way it slants at Angle: 0 towards +X, 90 towards +Z.",
			},
			{
				name: "Wetness",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How wet surfaces are: darker and glossier, with puddles on flat ground that an SSREffect reflects in. Not under a roof.",
			},
			{
				name: "SnowCover",
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
				description:
					"How much snow lies on what faces up, terrain and parts, thinning on slopes. Not under a roof.",
			},
			{
				name: "Splashes",
				appliesWhen: [{ setting: "Precipitation", is: ["Rain", "Sleet"] }],
				kind: "bool",
				default: true,
				description: "Rings where rain lands on wet, flat surfaces near the camera.",
			},
			{
				name: "EdgeDrips",
				appliesWhen: [
					{ setting: "Precipitation", is: ["Rain", "Sleet"] },
					{ setting: "Wetness", above: 0 },
				],
				kind: "bool",
				default: true,
				description:
					"Rain running off roof edges, rails and ledges near the camera, falling below them in lines of drips that splash where they land.",
			},
			{
				name: "DripAmount",
				appliesWhen: [
					{ setting: "Precipitation", is: ["Rain", "Sleet"] },
					{ setting: "Wetness", above: 0 },
					{ setting: "EdgeDrips", on: true },
				],
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description:
					"How many drips run off an edge: more, and more often, with Intensity and Wetness too.",
			},
		],
	},
	WaterEffect: {
		name: "WaterEffect",
		offeredUnder: ["Lighting"],
		appliesWithin: "Lighting",
		icon: "water",
		description:
			"A drawn look for Terrain's water: anime, cartoon, a pen sketch or a watercolour painting, with foam where it meets the shore and parts.",
		categories: [
			{ name: "Effect", settings: ["Enabled"] },
			{
				name: "Look",
				open: true,
				settings: ["WaterStyle", "Bands", "BandDepth", "BandSoftness", "BandWobble", "Outline"],
			},
			{
				name: "Foam",
				settings: [
					"FoamColor",
					"FoamWidth",
					"FoamSoftness",
					"FoamBreakup",
					"FoamLines",
					"FoamSpeed",
				],
			},
			{ name: "Sparkle", settings: ["Bubbles", "BubbleSize", "HighlightStyle", "Highlights"] },
			{ name: "Colour", settings: ["OverrideWaterColor", "ShallowColor", "DeepColor"] },
			{ name: "Waves", settings: ["WaveStyle", "WaveSpeed"] },
		],
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is used." },
			{
				name: "WaterStyle",
				kind: "enum",
				items: ["Realistic", "Anime", "Cartoon", "Sketched", "Painted"],
				default: "Anime",
				description:
					"How the water is drawn: Realistic as without this effect; Anime in bands of colour with crisp foam lines, bubbles and highlights; Cartoon flat, outlined, with bubbly foam; Sketched in ink lines and hatching on paper; Painted in watercolour washes.",
			},
			{
				name: "Bands",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime"] }],
				kind: "number",
				default: 3,
				min: 2,
				max: 6,
				description: "How many flat colours the water is drawn in, shallow to deep.",
			},
			{
				name: "BandDepth",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Cartoon"] }],
				kind: "number",
				default: 20,
				min: 4,
				max: 100,
				unit: "studs",
				description: "How deep the water is where its colour is deepest.",
			},
			{
				name: "BandSoftness",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Cartoon"] }],
				kind: "number",
				default: 0.15,
				min: 0,
				max: 1,
				description: "How soft the edges between the colours are: 0 crisp, 1 a smooth blend.",
			},
			{
				name: "BandWobble",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Cartoon"] }],
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description:
					"How far the edges between the colours wander from where the depth puts them, up to 3 studs: 0 none.",
			},
			{
				name: "Outline",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Cartoon", "Sketched"] }],
				kind: "number",
				default: 0.5,
				min: 0,
				max: 1,
				description: "How heavy the line along the shore and round parts in the water is: 0 none.",
			},
			{
				name: "FoamColor",
				appliesWhen: [{ setting: "WaterStyle", isNot: ["Realistic"] }],
				kind: "color",
				default: [255, 255, 255],
				description: "The foam's colour.",
			},
			{
				name: "FoamWidth",
				appliesWhen: [{ setting: "WaterStyle", isNot: ["Realistic"] }],
				kind: "number",
				default: 1.5,
				min: 0,
				max: 6,
				unit: "studs",
				description:
					"How far the foam reaches out from the shore and from parts in the water: 0 none.",
			},
			{
				name: "FoamSoftness",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Cartoon", "Painted"] }],
				kind: "number",
				default: 0.25,
				min: 0,
				max: 1,
				description: "How soft the foam's outer edge is: 0 crisp.",
			},
			{
				name: "FoamBreakup",
				appliesWhen: [{ setting: "WaterStyle", isNot: ["Realistic"] }],
				kind: "number",
				default: 0.4,
				min: 0,
				max: 1,
				description:
					"How ragged the foam's edge is, and how broken into dashes its lines are: 0 smooth.",
			},
			{
				name: "FoamLines",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Sketched"] }],
				kind: "number",
				default: 2,
				min: 0,
				max: 3,
				description: "How many lines of foam move out from the shore and from parts at once.",
			},
			{
				name: "FoamSpeed",
				appliesWhen: [{ setting: "WaterStyle", isNot: ["Realistic"] }],
				kind: "number",
				default: 1,
				min: 0,
				max: 4,
				description: "How fast the foam's lines and the bubbles move, times the waves: 0 still.",
			},
			{
				name: "Bubbles",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime", "Cartoon"] }],
				kind: "number",
				default: 0.35,
				min: 0,
				max: 1,
				description: "How many bubbles and specks float near the shore and parts: 0 none.",
			},
			{
				name: "BubbleSize",
				appliesWhen: [
					{ setting: "WaterStyle", is: ["Anime", "Cartoon"] },
					{ setting: "Bubbles", above: 0 },
				],
				kind: "number",
				default: 0.6,
				min: 0.1,
				max: 3,
				unit: "studs",
				description: "How large the bubbles are at most.",
			},
			{
				name: "HighlightStyle",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime"] }],
				kind: "enum",
				items: ["Sparkles", "Stars", "Streaks"],
				default: "Sparkles",
				description:
					"The sun's highlights: sparkles over the waves, four-pointed stars, or streaks drawn out across the view.",
			},
			{
				name: "Highlights",
				appliesWhen: [{ setting: "WaterStyle", is: ["Anime"] }],
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description: "How many of the sun's highlights show: 0 none.",
			},
			{
				name: "OverrideWaterColor",
				appliesWhen: [{ setting: "WaterStyle", isNot: ["Realistic"] }],
				kind: "bool",
				default: false,
				description:
					"Draw the water in ShallowColor and DeepColor rather than colours made from Terrain's WaterColor.",
			},
			{
				name: "ShallowColor",
				appliesWhen: [
					{ setting: "WaterStyle", isNot: ["Realistic"] },
					{ setting: "OverrideWaterColor", on: true },
				],
				kind: "color",
				default: [112, 214, 214],
				description: "The water's colour where it is shallow, with OverrideWaterColor on.",
			},
			{
				name: "DeepColor",
				appliesWhen: [
					{ setting: "WaterStyle", isNot: ["Realistic"] },
					{ setting: "OverrideWaterColor", on: true },
				],
				kind: "color",
				default: [24, 94, 140],
				description: "The water's colour where it is deep, with OverrideWaterColor on.",
			},
			{
				name: "WaveStyle",
				kind: "enum",
				items: ["Terrain", "Still"],
				default: "Terrain",
				description:
					"Terrain's WaterWaveSize and WaterWaveSpeed, at WaveSpeed times the speed; or Still, a flat surface that does not move.",
			},
			{
				name: "WaveSpeed",
				appliesWhen: [{ setting: "WaveStyle", is: ["Terrain"] }],
				kind: "number",
				default: 1,
				min: 0,
				max: 4,
				description: "How many times Terrain's WaterWaveSpeed the waves and foam move at: 0 still.",
			},
		],
	},
};

/** A class's Explorer icon in Studio: its own, or Roswaal's mark. */
export function explorerIconOf(known: RoswaalClass): string {
	return known.explorerIcon ?? ROSWAAL_ICON;
}

/** A Roswaal object found in a place: its class, where known, and its settings read. */
export interface RoswaalObject {
	inst: RbxInstance;
	/** The `RoswaalClass` attribute as written: a class this Roswaal may not know. */
	className: string;
	/** The class, where this Roswaal knows it. */
	known: RoswaalClass | null;
	/** Each of the known class's settings: the attribute's value, or the default. */
	values: Readonly<Record<string, RoswaalValue>>;
}

/** `Glass=1, SmoothPlastic=0.4` read: each weight within 0 and 1, an entry not of that shape left out. */
export function readMaterialWeights(text: string): Record<string, number> {
	const out: Record<string, number> = {};
	for (const part of text.split(",")) {
		const match = /^\s*([A-Za-z]+)\s*=\s*(-?[0-9]*\.?[0-9]+)\s*$/.exec(part);
		if (!match) continue;
		const weight = Number(match[2]);
		if (Number.isFinite(weight)) out[match[1]] = Math.min(1, Math.max(0, weight));
	}
	return out;
}

/** Weights written as `readMaterialWeights` reads them, in the order given. */
export function writeMaterialWeights(weights: Readonly<Record<string, number>>): string {
	return Object.entries(weights)
		.map(([name, weight]) => `${name}=${+Math.min(1, Math.max(0, weight)).toFixed(3)}`)
		.join(", ");
}

/**
 * A setting's value from what its attribute holds: `value` where it is of the
 * setting's kind, a number within its range; otherwise the default.
 */
export function roswaalValue(setting: RoswaalSetting, value: unknown): RoswaalValue {
	if (setting.kind === "materials")
		return typeof value === "string" ? readMaterialWeights(value) : setting.default;
	if (setting.kind === "bool") return typeof value === "boolean" ? value : setting.default;
	if (setting.kind === "material")
		return typeof value === "string" && /^[A-Za-z]+$/.test(value) ? value : setting.default;
	if (setting.kind === "enum")
		return typeof value === "string" && setting.items.includes(value) ? value : setting.default;
	if (setting.kind === "color")
		return Array.isArray(value) &&
			value.length === 3 &&
			value.every((c) => typeof c === "number" && Number.isFinite(c))
			? value.map((c) => Math.min(255, Math.max(0, Math.round(c))))
			: setting.default;
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(setting.max, Math.max(setting.min, value))
		: setting.default;
}

/**
 * What an object holds for `setting`, of its attributes' values by name:
 * its own attribute's, or what it was written as before (`RoswaalWas`),
 * the first of those that says anything. Its own name comes before any
 * other it had.
 */
export function settingHeld(setting: RoswaalSetting, held: ReadonlyMap<string, unknown>): unknown {
	const own = held.get(setting.name);
	for (const was of setting.kind === "enum" ? (setting.was ?? []) : []) {
		if (own !== undefined && was.name !== setting.name) continue;
		const value = held.get(was.name);
		if (value !== undefined && Object.hasOwn(was.values, String(value)))
			return was.values[String(value)];
	}
	return own;
}

/** Whether `inst` is tagged as a Roswaal object, whatever its class says. */
export function isRoswaalObject(inst: RbxInstance): boolean {
	if (inst.className !== "Folder") return false;
	const tags = inst.props.get("Tags")?.value;
	return tags instanceof Uint8Array && tagsOf(tags).includes(ROSWAAL_TAG);
}

/** `inst` read as a Roswaal object, or null where it is not one. */
export function roswaalObject(inst: RbxInstance): RoswaalObject | null {
	if (!isRoswaalObject(inst)) return null;
	const blob = inst.props.get("AttributesSerialize")?.value;
	const entries = (blob instanceof Uint8Array ? attributeEntries(blob) : []) ?? [];
	const read = new Map<string, boolean | number | string | number[]>();
	for (const entry of entries) {
		const edit = attributeEdit(entry);
		if (
			edit &&
			(edit.kind === "bool" ||
				edit.kind === "number" ||
				edit.kind === "int" ||
				edit.kind === "string" ||
				edit.kind === "color")
		)
			read.set(entry.name, edit.value as boolean | number | string | number[]);
	}
	const named = read.get(ROSWAAL_CLASS_ATTRIBUTE);
	const className = typeof named === "string" ? named : "";
	const known = Object.hasOwn(ROSWAAL_CLASSES, className) ? ROSWAAL_CLASSES[className] : null;
	const values: Record<string, RoswaalValue> = {};
	for (const setting of known?.settings ?? [])
		values[setting.name] = roswaalValue(setting, settingHeld(setting, read));
	return { inst, className, known, values };
}

/**
 * What a class's `offeredUnder` is matched against for `inst` as a parent:
 * the Roswaal class of a Roswaal object this Roswaal knows, and the class
 * of anything else. No Roswaal class has a Roblox class's name, so the two
 * are told apart by the name alone.
 */
export function roswaalHolder(inst: RbxInstance): string {
	return roswaalObject(inst)?.known?.name ?? inst.className;
}
