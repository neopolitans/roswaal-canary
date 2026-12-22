/**
 * Presets for a Roswaal object (`roswaalObjects.ts`): a named look, as the
 * few settings that make it, applied in one step and changed freely after.
 *
 * A preset is an action and not a setting: the place keeps no record of
 * which was applied, only the attributes it wrote. Applying one writes every
 * setting of the class, each at its default unless the preset names it, so
 * the result is the same whatever the object held before, and a setting a
 * later Roswaal adds is at its default in every preset written before it.
 * `Enabled` alone is left as it is: a look is no reason to switch an effect
 * on or off.
 */

import { sameSettingValue, settingWrite } from "./roswaalEdit.js";
import { ROSWAAL_CLASSES, type RoswaalValue } from "./roswaalObjects.js";

/** A named look for a Roswaal class. */
export interface RoswaalPreset {
	name: string;
	/** One line, for the list that offers it. */
	description: string;
	/** The settings that make it, by name: every other is its default. */
	values: Readonly<Record<string, RoswaalValue>>;
}

/** The settings a preset leaves as the object has them. */
export const PRESET_KEEPS: readonly string[] = ["Enabled"];

/**
 * SketchbookEffect's presets. Each was drawn over the test scenes and tuned
 * by eye, so a value here is a judgement and not a derivation.
 */
export const SKETCHBOOK_PRESETS: readonly RoswaalPreset[] = [
	{
		name: "Watercolour",
		description: "Loose washes on rough paper, under a soft pencil line.",
		values: {
			ShadingStyle: "Wash",
			PaperType: "ColdPress",
			PaperTone: [250, 246, 236],
			LineStyle: "Pencil",
			LineWidth: 1,
			LineColor: [96, 84, 78],
			LineDetail: 0.3,
			Wash: 0.65,
			HatchStyle: "None",
			EdgeStyle: "Ragged",
			EdgeFade: 0.3,
			AerialPerspective: 0.5,
		},
	},
	{
		name: "Ink and wash",
		description: "A brush's black line over grey ink washes.",
		values: {
			ShadingStyle: "InkWash",
			Palette: "Duotone",
			DuotoneDark: [26, 24, 28],
			DuotoneLight: [244, 238, 224],
			PaperType: "HotPress",
			LineStyle: "Brush",
			LineWidth: 3,
			LineColor: [22, 20, 20],
			LineDetail: 0.4,
			Wash: 0.7,
			HatchStyle: "None",
			SpotBlacks: 0.15,
			EdgeStyle: "Brushed",
			EdgeFade: 0.35,
			AerialPerspective: 0.6,
		},
	},
	{
		name: "Manga",
		description: "A comic's page: a nib's line, tone sheets and solid blacks.",
		values: {
			ShadingStyle: "Screentone",
			Palette: "Monochrome",
			PaperType: "HotPress",
			PaperTone: [255, 255, 255],
			LineStyle: "GPen",
			LineWidth: 2,
			LineColor: [12, 12, 14],
			LineDetail: 0.6,
			HatchStyle: "Parallel",
			HatchBy: "Light",
			SpotBlacks: 0.5,
			FocusLines: 0.15,
			EdgeFade: 0,
		},
	},
	{
		name: "Pencil sketch",
		description: "Graphite alone: grey tones and crossed strokes, with no colour.",
		values: {
			ShadingStyle: "Pencil",
			Palette: "Duotone",
			DuotoneDark: [48, 48, 56],
			DuotoneLight: [244, 242, 236],
			ColorTransparency: 0.3,
			PaperType: "Sketchbook",
			LineStyle: "Pencil",
			LineWidth: 2.2,
			LineColor: [44, 44, 50],
			LineDetail: 0.7,
			HatchStyle: "Crosshatch",
			EdgeStyle: "Soft",
			EdgeFade: 0.25,
			AerialPerspective: 0.5,
		},
	},
	{
		name: "Sepia",
		description: "An old study in warm browns, on a sheet that has aged.",
		values: {
			ShadingStyle: "InkWash",
			Palette: "Sepia",
			PaperType: "Sketchbook",
			LineStyle: "Ink",
			LineWidth: 1.4,
			LineDetail: 0.6,
			Wash: 0.5,
			HatchStyle: "Crosshatch",
			EdgeStyle: "Torn",
			EdgeFade: 0.3,
			Age: 0.6,
			Fold: true,
			AerialPerspective: 0.3,
		},
	},
	{
		name: "Cyanotype",
		description: "A drafting pen's white lines on blue paper.",
		values: {
			ShadingStyle: "Flat",
			Palette: "Cyanotype",
			PaperType: "HotPress",
			LineStyle: "Technical",
			LineWidth: 1.4,
			LineDetail: 0.9,
			ColorTransparency: 0.8,
			HatchStyle: "Parallel",
			HatchBy: "Light",
			ShadingTransparency: 0.4,
			EdgeStyle: "Soft",
			EdgeFadeShape: "Margins",
			EdgeFade: 0.15,
			Fold: true,
		},
	},
	{
		name: "Red chalk",
		description: "A study in red-brown chalk on cream paper.",
		values: {
			ShadingStyle: "Pastel",
			Palette: "Sanguine",
			PaperType: "Sketchbook",
			LineStyle: "Charcoal",
			LineWidth: 1.6,
			LineDetail: 0.5,
			Wash: 0.5,
			HatchStyle: "Parallel",
			HatchBy: "Light",
			EdgeStyle: "Dry",
			EdgeFade: 0.3,
			AerialPerspective: 0.4,
		},
	},
	{
		name: "Moonlit",
		description: "Night in blues and silver: soft washes and engraved shade.",
		values: {
			ShadingStyle: "Wash",
			Palette: "Moonlight",
			PaperType: "HotPress",
			LineStyle: "Ink",
			LineWidth: 1.2,
			LineDetail: 0.5,
			Wash: 0.7,
			HatchStyle: "Engraving",
			HatchBy: "Light",
			EdgeStyle: "Soft",
			EdgeFade: 0.25,
			AerialPerspective: 0.6,
		},
	},
	{
		name: "Oil painting",
		description: "Brushstrokes of oil on canvas, following the forms, with no lines.",
		values: {
			ShadingStyle: "Oil",
			PaperType: "Canvas",
			OutlinesTransparency: 1,
			HatchStyle: "None",
			StrokeSize: 22,
			Impasto: 0.45,
			EdgeStyle: "Brushed",
			EdgeFade: 0.15,
			AerialPerspective: 0.15,
		},
	},
	{
		name: "Thick oil",
		description: "Broad strokes of thick oil, their ridges catching the light.",
		values: {
			ShadingStyle: "Oil",
			PaperType: "Canvas",
			PaperTone: [214, 196, 168],
			OutlinesTransparency: 1,
			HatchStyle: "None",
			Wash: 0.8,
			StrokeSize: 58,
			StrokeFlow: 0.7,
			Impasto: 0.8,
			EdgeStyle: "Brushed",
			EdgeFade: 0.2,
		},
	},
	{
		// After "Dragon Valley" by Mattydou and Opus 5.6 (1.1.0-rc.22): fitted by
		// eye against its frames over Cliffside Haven and the test town.
		name: "Painterly",
		description: "Strokes down each surface, in cool shade and warm light, with no lines.",
		values: {
			ShadingStyle: "Oil",
			PaperType: "Canvas",
			OutlinesTransparency: 1,
			HatchStyle: "None",
			StrokeSize: 18,
			StrokeAlong: "Slope",
			StrokeTaper: 1,
			Impasto: 0.3,
			PainterlyLight: 1,
			EdgeFade: 0,
			AerialPerspective: 0.15,
		},
	},
];

/** The presets offered for a Roswaal class, by its name: none for most. */
export function presetsFor(className: string): readonly RoswaalPreset[] {
	return className === "SketchbookEffect" ? SKETCHBOOK_PRESETS : [];
}

/**
 * Every setting of `className` as `preset` leaves it: the preset's value
 * where it names one, and the default otherwise. A value the preset names
 * for no setting of the class is left out.
 */
export function presetValues(
	className: string,
	preset: RoswaalPreset,
): Record<string, RoswaalValue> {
	const out: Record<string, RoswaalValue> = {};
	for (const setting of ROSWAAL_CLASSES[className]?.settings ?? [])
		out[setting.name] = Object.hasOwn(preset.values, setting.name)
			? preset.values[setting.name]
			: setting.default;
	return out;
}

/**
 * What applies `preset` to an object of `className`, as `POST
 * /place/attribute` takes its `sets`: every setting but those a preset
 * keeps (`PRESET_KEEPS`), written in the class's own order.
 */
export function presetWrites(
	className: string,
	preset: RoswaalPreset,
): ReturnType<typeof settingWrite>[] {
	const values = presetValues(className, preset);
	return (ROSWAAL_CLASSES[className]?.settings ?? [])
		.filter((setting) => !PRESET_KEEPS.includes(setting.name))
		.map((setting) => settingWrite(setting, values[setting.name]));
}

/** Every setting at its default: what Reset to defaults applies, as a preset is applied. */
export const DEFAULTS_PRESET: RoswaalPreset = {
	name: "Defaults",
	description: "Every setting at its default.",
	values: {},
};

/**
 * What resets an object of `className` to its defaults, as `presetWrites`
 * applies a preset: every setting but those a preset keeps, at its default.
 */
export function defaultWrites(className: string): ReturnType<typeof settingWrite>[] {
	return presetWrites(className, DEFAULTS_PRESET);
}

/**
 * Whether an object's `values`, its settings as read, are what applying
 * `preset` leaves: every setting a preset writes (all but `PRESET_KEEPS`)
 * the preset's value or the default, as `presetWrites` writes it.
 */
export function matchesPreset(
	className: string,
	preset: RoswaalPreset,
	values: Readonly<Record<string, RoswaalValue>>,
): boolean {
	const wanted = presetValues(className, preset);
	return (ROSWAAL_CLASSES[className]?.settings ?? []).every(
		(setting) =>
			PRESET_KEEPS.includes(setting.name) ||
			sameSettingValue(setting, values[setting.name], wanted[setting.name]),
	);
}

/**
 * The preset an object's values are, as the preset row shows it: the first
 * of the class's presets they match, `DEFAULTS_PRESET` where they are all
 * at their defaults, or null for values of the object's own ("Custom").
 */
export function presetShown(
	className: string,
	values: Readonly<Record<string, RoswaalValue>>,
): RoswaalPreset | null {
	return (
		presetsFor(className).find((preset) => matchesPreset(className, preset, values)) ??
		(matchesPreset(className, DEFAULTS_PRESET, values) ? DEFAULTS_PRESET : null)
	);
}
