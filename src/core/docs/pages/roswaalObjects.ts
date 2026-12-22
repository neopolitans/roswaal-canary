/**
 * Roswaal objects: the effects Roswaal draws that Roblox has no class for,
 * what each is in the place file, and every setting of each.
 *
 * The settings' tables and the presets' are built from the tables the editor
 * itself reads (`ROSWAAL_CLASSES`, `SKETCHBOOK_PRESETS`), so a setting added,
 * renamed or given another default is on this page as it is in Properties.
 */

import { settingGroups, usedOnText, usedWhenText } from "../../rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalSetting,
} from "../../rbx/roswaalObjects.js";
import {
	PRESET_KEEPS,
	type RoswaalPreset,
	SKETCHBOOK_PRESETS,
} from "../../rbx/sketchbookPresets.js";
import type { Block, DocPage } from "../site.js";
import { code } from "./blocks.js";

/**
 * The tag a part carries to be left as it is under a SketchbookEffect, and
 * the level both effects are drawn from: the Place Editor's own
 * (`SKETCHBOOK_IGNORE_TAG`, `SKETCHBOOK_FROM_LEVEL`), which the core does not
 * read from an extension. tests/roswaalobjectsdocs.test.ts holds them equal.
 */
export const DOCS_SKETCHBOOK_IGNORE_TAG = "SketchbookIgnore";
export const DOCS_EFFECTS_FROM_LEVEL = 19;
/**
 * The first level a PainterlyEffect lays every stroke at: painterly.ts's
 * PAINTERLY_FULL_LEVEL. tests/painterlyeffect.test.ts holds them equal.
 */
export const DOCS_PAINTERLY_FULL_LEVEL = 23;
/**
 * The levels a WeatherEffect's surfaces are drawn from, on a computer and on
 * a touch screen: weather.ts's WEATHER_COVER_FROM_LEVEL and
 * WEATHER_COVER_TOUCH_LEVEL. tests/weathereffect.test.ts holds them equal.
 */
export const DOCS_WEATHER_COVER_LEVELS = [10, 13] as const;
/**
 * The levels a WeatherEffect's drips reach farther from, and farther still:
 * weather.ts's WEATHER_MORE_FROM_LEVEL and WEATHER_FARTHEST_LEVEL.
 */
export const DOCS_WEATHER_MORE_LEVELS = [22, 24] as const;

/** A number as the page writes it: to the thousandth, as Properties shows one. */
const number = (n: number) => String(+n.toFixed(3));

/** What a setting's attribute holds, for its row. */
function holds(setting: RoswaalSetting): string {
	switch (setting.kind) {
		case "bool":
			return "boolean";
		case "number":
			return `number, ${number(setting.min)} to ${number(setting.max)}${setting.unit ? ` ${setting.unit}` : ""}`;
		case "color":
			return "Color3";
		case "material":
			return "string: a material's name";
		case "materials":
			return "string: materials and weights";
		case "enum":
			return `string: ${setting.items.map((item) => `\`${item}\``).join(", ")}`;
	}
}

/** A setting's value as its row writes it. */
function shown(setting: RoswaalSetting, value: unknown): string {
	if (setting.kind === "number") return number(value as number);
	if (setting.kind === "color") return (value as number[]).join(", ");
	if (setting.kind === "materials") {
		const weights = Object.entries(value as Record<string, number>);
		return weights.length === 0
			? "none"
			: `\`${weights.map(([name, weight]) => `${name}=${number(weight)}`).join(", ")}\``;
	}
	if (setting.kind === "bool") return String(value);
	return `\`${String(value)}\``;
}

/** What a setting sets, and when it does anything where only some values use it. */
function sets(setting: RoswaalSetting): string {
	const said = [setting.description];
	if (setting.appliesTo) said.push(usedOnText(setting.appliesTo));
	if (setting.appliesWhen?.length) said.push(usedWhenText(setting.appliesWhen));
	return said.join(" ");
}

/**
 * The settings of a Roswaal class under one of its headings, or every
 * setting of a class listed flat, a row each, in the order Properties lists
 * them (`settingGroups`).
 */
export function settingsTable(className: string, category: string | null = null): Block {
	const group = settingGroups(ROSWAAL_CLASSES[className]).find((g) => g.category === category);
	return {
		t: "table",
		head: ["Setting", "Attribute", "Default", "What it sets"],
		rows: (group?.settings ?? []).map((setting) => [
			`**${setting.name}**`,
			holds(setting),
			shown(setting, setting.default),
			sets(setting),
		]),
	};
}

/** A class's settings tables: one, or one under each of its headings, as Properties has them. */
function settingsTables(className: string): Block[] {
	return settingGroups(ROSWAAL_CLASSES[className]).flatMap((group): Block[] =>
		group.category === null
			? [settingsTable(className)]
			: [{ t: "h", level: 4, text: group.category }, settingsTable(className, group.category)],
	);
}

/** The presets of a class, a row each: what it looks like, and the settings it names. */
export function presetsTable(className: string, presets: readonly RoswaalPreset[]): Block {
	const settings = new Map(ROSWAAL_CLASSES[className].settings.map((s) => [s.name, s]));
	return {
		t: "table",
		head: ["Preset", "The look", "Settings beside the defaults"],
		rows: presets.map((preset) => [
			`**${preset.name}**`,
			preset.description,
			Object.entries(preset.values)
				.map(([name, value]) => {
					const setting = settings.get(name);
					return `${name} ${setting ? shown(setting, value) : String(value)}`;
				})
				.join("; "),
		]),
	};
}

/**
 * A CloudLayer's CloudTypes, their look in a line and their own height:
 * the Place Editor's (clouds.ts's CLOUD_LOOKS), which the core does not
 * read from an extension. tests/cloudlayer.test.ts holds them equal.
 */
export const DOCS_CLOUD_TYPES: readonly (readonly [string, string, number])[] = [
	["Cumulus", "Puffy heaps apart, flat darker bases, bright edges.", 16000],
	["Stratocumulus", "A lumpy sheet of rolls lying across the drift, with gaps.", 13000],
	["Stratus", "A low, even, grey sheet.", 9000],
	["Altocumulus", "Small rounded patches in rows, higher up.", 30000],
	["Cirrus", "High wisps drawn out into streaks along the drift.", 52000],
	["Cirrostratus", "A thin, high, milky veil with a ring round the sun.", 56000],
];

export function roswaalObjectsPage(): DocPage {
	return {
		slug: "roswaal-objects",
		title: "Roswaal objects",
		summary:
			"Effects Roswaal draws that Roblox has no class for: SSREffect, SketchbookEffect, CloudEffect, PainterlyEffect, LensEffect, MistEffect, WeatherEffect and WaterEffect, their materials', parts' and cloud layers' own settings, and every setting of each.",
		blocks: [
			{
				t: "note",
				kind: "info",
				text:
					"Roswaal objects are on by default. **Settings › Experimental › Roswaal objects** and " +
					"**Sketchbook effect** turn them off.",
			},
			{
				t: "p",
				text:
					"A Roswaal object is an effect Roblox has no class for. Only Roswaal's 3D view draws " +
					"it: in Studio and in a game it does nothing.",
			},

			{ t: "h", level: 2, text: "What one is" },
			{
				t: "p",
				text:
					`In the place file a Roswaal object is a Folder tagged \`${ROSWAAL_TAG}\`, with a ` +
					`\`${ROSWAAL_CLASS_ATTRIBUTE}\` attribute naming what it is and each setting as an ` +
					"attribute beside it. Studio opens, saves and publishes it as a Folder, with Roswaal's " +
					"icon in its Explorer, and its settings show under **Attributes**.",
			},
			{
				t: "p",
				text:
					"In Roswaal, DataModel shows it by its class, and Properties has its settings under " +
					"that heading. Each one changed is its attribute written, and one step to undo.",
			},
			{
				t: "ul",
				items: [
					"A line under the heading says when the 3D view does not draw it, and why.",
					"A setting the others' values leave doing nothing is dimmed. Hover it for when it is used.",
					"A setting away from its default is in bold, with a button that puts it back.",
					"**Reset** puts back every setting but **Enabled**, as one step to undo.",
				],
			},

			{ t: "h", level: 2, text: "Adding one" },
			{
				t: "table",
				head: ["Class", "Add Child… offers it on", "It is drawn"],
				rows: Object.values(ROSWAAL_CLASSES).map((known) => [
					`**${known.name}**`,
					known.offeredUnder.join(known.offeredUnder.length > 2 ? ", " : " or "),
					known.appliesUnder
						? `Directly inside an enabled ${known.appliesUnder} that is itself drawn`
						: known.appliesInside
							? `Directly inside a part or a Model in ${known.appliesWithin}, while a ${known.needsEffect} is drawn`
							: `Anywhere inside ${known.appliesWithin}, at any depth`,
				]),
			},
			{
				t: "p",
				text:
					"An effect is under **Lighting and sky** in **Add Child…**. Once made it moves " +
					"anywhere, as a Folder does: outside the places above it is kept and shown, and does " +
					"nothing. With two of one effect, the first is drawn.",
			},
			{
				t: "p",
				text:
					`SSREffect, SketchbookEffect and PainterlyEffect are drawn by WebGPU, from **Level ${DOCS_EFFECTS_FROM_LEVEL}** of ` +
					"[Quality](place-editor-rendering). CloudEffect is drawn by WebGPU and WebGL2, " +
					"with or without Terrain's Clouds: its CloudLayers and Overcast need none. MistEffect and WeatherEffect are drawn by both at every level.",
			},
			{
				t: "note",
				kind: "info",
				text:
					"These effects are intended for a Mac or iPad with an M1, a Windows x86 PC as fast, or " +
					"better. Windows on Arm and ChromeOS are experimental.",
			},

			{ t: "h", level: 2, text: "SSREffect" },
			{ t: "p", text: ROSWAAL_CLASSES.SSREffect.description },
			...settingsTables("SSREffect"),
			{ t: "h", level: 3, text: "SSRMaterialProperties" },
			{
				t: "p",
				text:
					"How one material reflects, one object for each material. It stands for its material " +
					"over the SSREffect's **Materials**, which holds for the rest. With two for one " +
					"material, the first is used.",
			},
			...settingsTables("SSRMaterialProperties"),

			{ t: "h", level: 2, text: "SketchbookEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.SketchbookEffect.description },
			...settingsTables("SketchbookEffect"),
			{
				t: "p",
				text:
					"Under a page, what a part reflects of the sky is one soft tone, not the Sky's images; " +
					"**Reflections** says how much of its reflections is painted. **SkyStyle** leaves the " +
					"sky as the place draws it, as bare paper, or as one wash. **FocusDistance** and " +
					"**InFocusRadius** paint a ball round the point ahead (or, with **FocusShape** `Band`, " +
					"a band of distances) and leave the rest a drawing.",
			},
			{
				t: "p",
				text:
					"**EdgeFadeShape** `Splash` is the effect's own shape, the same each time the place is " +
					"opened; a copy of the effect has another. `Horizon` moves with the camera's pitch.",
			},
			{
				t: "p",
				text:
					"**ShadingStyle** `Oil` lays the picture in brushstrokes. **StrokeSize**, **StrokeFlow** " +
					"and **Impasto** are its own, and **Wash** is how flat each stroke's colour is. Lines and " +
					"hatching are still drawn over it: set **OutlinesTransparency** to 1 and **HatchStyle** " +
					"to `None` for paint alone. **PaperType** `Canvas` is under any ShadingStyle.",
			},
			{
				t: "p",
				text:
					"In oil, **StrokeAlong** `Slope` lays strokes down each surface, upright on a wall; " +
					"**StrokeTaper** makes each a bristle brush's, tapered and dry at its tail; and " +
					"**PainterlyLight** paints the light as a painter does: shade toward **ShadowTint**, " +
					"light toward **LightTint**, and **BandTint** where one turns to the other. The " +
					"**Painterly** preset sets all three, with **StrokeSize** for the strokes' width. It is after " +
					"*Dragon Valley* by Mattydou and Opus 5.6, used with their permission under 0BSD: " +
					"Roswaal's first community contribution.",
			},
			{
				t: "p",
				text:
					"**LineExtent**, **LineFade**, **LineOvershoot**, **LinePressure** and **BrushTexture** " +
					"shape each line along its edge. These stay plain lines:",
			},
			{
				t: "ul",
				items: [
					"Lines on anything more than 400 studs from the camera.",
					"Edges under 6 pixels long on screen.",
					"The outlines of balls and of cylinders' sides.",
					"See-through parts.",
					"Meshes of more than 20,000 triangles or 2,048 edge segments.",
				],
			},
			{ t: "p", text: "Where they shape a line:" },
			{
				t: "ul",
				items: [
					"A closed loop, such as a cylinder's rim, ignores **LineExtent**, **LineFade**, **LinePressure** and **LineOvershoot**.",
					"`Taper` runs one way along each edge. Straight edges of touching parts with the same look that line up are one stroke, and taper together.",
					"**LineOvershoot** is at most a quarter of the edge's length on screen.",
					"A line between two parts is drawn with the nearer part's **LineColor**, **LineStyle** and line settings above.",
					"**BrushTexture** needs **LineStyle** `Brush`.",
				],
			},
			{ t: "h", level: 3, text: "Presets" },
			{
				t: "p",
				text:
					"**Preset** at the top of a SketchbookEffect's settings applies a look in one step: " +
					`every setting but ${PRESET_KEEPS.map((name) => `**${name}**`).join(" and ")} is ` +
					"written, the preset's value or the default. Change any setting after. One undo puts " +
					"back what was there. The place keeps no record of which preset was applied: " +
					"**Preset** shows the one the settings match, `Defaults`, or `Custom`. `Defaults` " +
					"does what **Reset** does. `Custom` puts back the object's own settings from before " +
					"a preset or `Defaults` replaced them, kept in this browser for each project.",
			},
			presetsTable("SketchbookEffect", SKETCHBOOK_PRESETS),
			{ t: "h", level: 3, text: "SketchbookMaterialProperties" },
			{
				t: "p",
				text:
					"How one material is drawn, one object for each material. A setting left at " +
					"`Inherit`, or with its **Override** switch off, is the effect's own. With two for " +
					"one material, the first is used.",
			},
			...settingsTables("SketchbookMaterialProperties"),
			{ t: "h", level: 3, text: "SketchbookStyle" },
			{ t: "p", text: ROSWAAL_CLASSES.SketchbookStyle.description },
			{
				t: "p",
				text:
					"Add one with **Add Child…** on a part or a Model in Workspace, or on Terrain's Clouds, a " +
					"CloudEffect or a CloudLayer. In a Model it holds for every part inside, at any depth. A setting left at `Inherit`, or with its **Override** " +
					"switch off, is passed on. With two in one instance, the first is used.",
			},
			{
				t: "p",
				text:
					"The paper, the page's framing, its focus and fades, the sky, **Reflections**, " +
					"**NeonBloom**, **BoilRate** and parts' **LineWidth** are the whole page's, and stay " +
					"on the SketchbookEffect.",
			},
			{
				t: "p",
				text: "Each setting of a part is found on its own, the first of these that sets it:",
			},
			{
				t: "ol",
				items: [
					"A SketchbookStyle in the part itself.",
					"The SketchbookStyle of the nearest Model round it, then of each Model further out.",
					"The SketchbookMaterialProperties for the part's material.",
					"The SketchbookEffect's own setting.",
					"The setting's default.",
				],
			},
			{
				t: "p",
				text: "Each setting of some clouds, the first of these that sets it:",
			},
			{
				t: "ol",
				items: [
					"A SketchbookStyle in the CloudLayer; for Terrain's Clouds, in the Clouds.",
					"A SketchbookStyle in the CloudEffect, for the Clouds and every CloudLayer in it.",
					"The SketchbookEffect's own setting.",
				],
			},
			{
				t: "p",
				text:
					"The page draws no lines on clouds until a style sets **LineStyle**, **LineColor** or " +
					"**LineWidth** for them; `None` as LineStyle takes them off again. A cloud has no " +
					"surface to hatch and no edges to run along, so those settings are a part's alone. " +
					"**SkyStyle** `Paper` or `Wash` still says what the sky's colour is, clouds and all.",
			},
			...settingsTables("SketchbookStyle"),
			{ t: "h", level: 3, text: "Leaving parts as they are" },
			{
				t: "p",
				text:
					`An instance tagged \`${DOCS_SKETCHBOOK_IGNORE_TAG}\`, and everything in it, is drawn as ` +
					"the place draws it, not as the page. Add the tag under **Tags** in Properties, or in Studio. " +
					"**Keep** set to `Keep` does the same for a whole material on a SketchbookMaterialProperties, " +
					"and for a part or a Model on a SketchbookStyle. **Selection** set to `Ignore` does it for " +
					"whatever is selected. Past **EdgeFade** they fade to paper with the rest of the page.",
			},
			{
				t: "p",
				text:
					"The tag counts as **Keep** `Keep` on the instance it is on. A SketchbookStyle with " +
					"**Keep** `Paint` deeper inside draws its part as the page again; a tag cannot.",
			},

			{ t: "h", level: 2, text: "CloudEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.CloudEffect.description },
			...settingsTables("CloudEffect"),
			{
				t: "p",
				text:
					"It works on the Clouds under Workspace's Terrain. With none there, or none Enabled, it " +
					"does nothing.",
			},
			{
				t: "p",
				text:
					"GlobalWind moves clouds only in a running experience, so Studio's editor and Roswaal " +
					"show them still. **Settings › Experimental › Preview GlobalWind** moves them in the 3D " +
					"view as a running experience would. **Wind** `Off` keeps this effect's clouds still " +
					"with the preview on, and `Always` moves them with it off.",
			},
			{
				t: "p",
				text:
					"**Shadows** fall on terrain and parts, from Level 10 of Quality, where " +
					"**Cloud detail** is on. They follow the clouds' drift and **Height**, not **Evolve**. " +
					"**Evolve** moves which stretches of sky are cloudier as the shapes change.",
			},
			{
				t: "p",
				text:
					"**Overcast** dims the sun and softens its shadows, lights the place more from the sky, " +
					"turns the sky grey and raises the Cover of the Clouds and every CloudLayer. At `0` the " +
					"light is as it was. Pair it with a WeatherEffect for a rainy day.",
			},
			{
				t: "p",
				text:
					"**IgnoreTerrainClouds** draws this effect's CloudLayers without Terrain's Clouds, and " +
					"without their shadows. The Clouds must still be there and **Enabled**.",
			},

			{ t: "h", level: 3, text: "CloudLayer" },
			{ t: "p", text: ROSWAAL_CLASSES.CloudLayer.description },
			...settingsTables("CloudLayer"),
			{
				t: "table",
				head: ["CloudType", "The look", "Height"],
				rows: DOCS_CLOUD_TYPES.map(([type, look, height]) => [
					`\`${type}\``,
					look,
					`${height.toLocaleString("en-GB")} studs`,
				]),
			},
			{
				t: "p",
				text:
					"Add one with **Add Child…** on a CloudEffect. Each is a layer of the sky beside the " +
					"Clouds, which stay some 20,000 studs up: lower layers cover higher ones. Cover 0.25 or " +
					"less draws none, as for the Clouds; a sheet fills more of the sky than heaps at the same Cover.",
			},
			{
				t: "p",
				text:
					"A desktop draws the first 5 enabled layers, a touch screen or a device with 4 GB of " +
					"memory or less the first 3. Properties says which are not drawn.",
			},
			{
				t: "p",
				text:
					"With the CloudEffect's **Shadows**, the densest Cumulus, Stratocumulus or Stratus " +
					"layer below the Clouds casts shadows too. Higher and thinner layers cast none.",
			},

			{ t: "h", level: 2, text: "PainterlyEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.PainterlyEffect.description },
			...settingsTables("PainterlyEffect"),
			{
				t: "p",
				text:
					"Each stroke is laid on a surface and stays there as the camera moves. It runs down " +
					"the surface, upright on a wall, and along an edge of the picture where one is near. " +
					"As the camera nears, finer strokes come in between, one at a time.",
			},
			{
				t: "ul",
				items: [
					"With a SketchbookEffect drawn in the same place, the PainterlyEffect is not drawn: each is the whole picture.",
					`Fewer strokes are laid below Level ${DOCS_PAINTERLY_FULL_LEVEL}, and two sizes of them below Level 21.`,
					"On a touch screen fewer still, and the paint is half size on a frame over 1,400 pixels high.",
					"The selection's lines and the handles are drawn over the paint.",
				],
			},
			{
				t: "p",
				text:
					"It is after *Dragon Valley* by Mattydou and Opus 5.6, whose film lays strokes this " +
					"way, used with their permission under 0BSD. SketchbookEffect's **Painterly** preset " +
					"is the same look worked over the finished picture.",
			},

			{ t: "h", level: 2, text: "LensEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.LensEffect.description },
			...settingsTables("LensEffect"),
			{
				t: "p",
				text:
					"Drawn last, over the post effects, a SketchbookEffect's page and the selection, by " +
					"WebGPU or WebGL2 at any level, while Post effects are on in Rendering. A screenshot " +
					"and a video's frames have it.",
			},
			{
				t: "p",
				text:
					"**Grain** holds still while the camera does, so a still frame stays still. " +
					"**Distortion** moves the picture, not what a click picks.",
			},

			{ t: "h", level: 2, text: "MistEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.MistEffect.description },
			...settingsTables("MistEffect"),
			{
				t: "p",
				text:
					"Atmosphere's haze is the same at every height. A MistEffect is thick below " +
					"**Height** and thins above it, so it fills valleys and lies on water while " +
					"hilltops stand clear. **Density** says how much of something **Distance** away, " +
					"inside the mist, it hides.",
			},
			{
				t: "p",
				text:
					"It is laid over the place before beams, particles and the post effects. A " +
					"SketchbookEffect paints it as a wash. **Rendering › Mist** turns it off. The wisps " +
					"move only with **Speed** or **Wind**, as CloudEffect's clouds do.",
			},

			{ t: "h", level: 2, text: "WeatherEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.WeatherEffect.description },
			...settingsTables("WeatherEffect"),
			{
				t: "p",
				text:
					"Rain, snow and sleet fall round the camera at every level of Quality, fewer at the " +
					"lower ones and on a touch screen. They stop at whatever part or terrain is over " +
					"them, up to 256 studs overhead, Glass and parts with CanCollide off too. A part " +
					"over 0.9 Transparency lets them through.",
			},
			{
				t: "p",
				text:
					`**Wetness**, **SnowCover** and **Splashes** are drawn from **Level ${DOCS_WEATHER_COVER_LEVELS[0]}**, ` +
					`**Level ${DOCS_WEATHER_COVER_LEVELS[1]}** on a touch screen, where the sky reaches a surface: ` +
					"under a roof it stays dry. With an SSREffect too, wet ground and puddles " +
					"reflect the place.",
			},
			{
				t: "p",
				text:
					"**EdgeDrips**, at the same levels: rain runs off the edges of roofs, rails and " +
					"ledges near the camera, wherever what is overhead drops 1.5 studs or more. A line " +
					"of drops hangs along each edge and falls below it, splashing where it lands. " +
					"**DripAmount**, **Intensity** and **Wetness** each make more of them. Not with snow.",
			},
			{
				t: "p",
				text:
					`From **Level ${DOCS_WEATHER_MORE_LEVELS[0]}**, drips reach 50 studs from the camera, 75 from ` +
					`**Level ${DOCS_WEATHER_MORE_LEVELS[1]}** (40 and 60 on a touch screen), and fall from a lower ` +
					"roof's edge under a higher roof's eaves. Puddles are larger and deeper, form only on " +
					"level ground, and mirror the place near them.",
			},
			{
				t: "p",
				text:
					"**Wind** follows GlobalWind as a CloudEffect's does, with **Settings › Experimental › " +
					"Preview GlobalWind**. Under a SketchbookEffect, rain is inked as dashes and snow as rings.",
			},

			{ t: "h", level: 2, text: "WaterEffect" },
			{ t: "p", text: ROSWAAL_CLASSES.WaterEffect.description },
			...settingsTables("WaterEffect"),
			{
				t: "p",
				text:
					"It draws the water in Workspace's Terrain, by WebGPU or WebGL2 at any level of " +
					"[Quality](place-editor-rendering). Foam, bubbles and outlines follow the shore, and " +
					"parts in the water within about 200 studs of the camera; past that, the shore alone. " +
					"Colours by depth follow the floor smoothed over a few voxels, so a narrow pit does not show.",
			},
			{
				t: "p",
				text:
					"With a SketchbookEffect drawn, `Sketched` and `Painted` take its **PaperTone** and " +
					"**LineColor**. `Realistic` with a SketchbookEffect is drawn as without this effect.",
			},

			{ t: "h", level: 2, text: "Scripting one" },
			{
				t: "p",
				text:
					"A script sees a Folder. It finds a Roswaal object by its tag, and reads and sets its " +
					"attributes: a number, a boolean, a string or a Color3, as the tables above say.",
			},
			{
				t: "code",
				lang: "luau",
				text: code`
				local CollectionService = game:GetService("CollectionService")

				for _, object in CollectionService:GetTagged("${ROSWAAL_TAG}") do
					if object:GetAttribute("${ROSWAAL_CLASS_ATTRIBUTE}") == "SSREffect" then
						print(object:GetAttribute("Intensity"))
						object:SetAttribute("Enabled", false)
					end
				end
				`,
			},
			{
				t: "p",
				text:
					'`Instance.new("SSREffect")` is an error, since there is no such class to make. ' +
					'`IsA("SSREffect")`, `FindFirstChildOfClass("SSREffect")` and a value typed ' +
					"`SSREffect` are warnings, in a graph and in code: the object is a Folder. The same " +
					"holds for every class on this page.",
			},
			{
				t: "p",
				text:
					"A setting's attribute missing, or of another type, reads as its default. A name not " +
					"in a setting's list reads as the default too.",
			},
		],
	};
}
