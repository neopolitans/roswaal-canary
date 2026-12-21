/**
 * How Roswaal works: Roswaal objects in a place file. What one is on disk,
 * why it is a Folder, how its settings are read, and where each class does
 * anything.
 *
 * The tables are built from `ROSWAAL_CLASSES`, the table the editor reads,
 * so a class or a rename added there is on this page too. The guide to
 * using them, with every setting, is the docs' *Roswaal objects* page.
 */

import {
	explorerIconOf,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_ICON,
	ROSWAAL_TAG,
	type RoswaalClass,
} from "../../rbx/roswaalObjects.js";
import { DOCS_SKETCHBOOK_IGNORE_TAG } from "../pages/roswaalObjects.js";
import type { Block, DocPage } from "../site.js";
import { sourceLink, sourceTable } from "./source.js";

/** Where a class does something, in a sentence. */
function appliesText(known: RoswaalClass): string {
	if (known.appliesUnder)
		return `Directly inside an enabled ${known.appliesUnder} that is itself drawn.`;
	if (known.appliesInside)
		return (
			`Directly inside a part, a Model or Terrain's Clouds in ${known.appliesWithin}` +
			(known.insideWithin
				? `, or a drawn ${Object.keys(known.insideWithin).join(" or ")} in ${[...new Set(Object.values(known.insideWithin))].join(" or ")}`
				: "") +
			(known.needsEffect ? `, while a ${known.needsEffect} is drawn.` : ".")
		);
	return `Anywhere inside ${known.appliesWithin}, at any depth.`;
}

/**
 * Old item names the docs don't print: a palette once named after another
 * engine's product was renamed so that name stays off pages that aren't about
 * it (tests/wiredocs.test.ts), and the page that records the rename keeps it off too.
 */
const UNPRINTED = /unreal|blueprint|epic games/i;

/** Every setting that was once written another way, a row each. */
function renamedRows(): string[][] {
	const rows: string[][] = [];
	for (const known of Object.values(ROSWAAL_CLASSES)) {
		for (const setting of known.settings) {
			if (setting.kind !== "enum") continue;
			for (const was of setting.was ?? []) {
				const values = Object.entries(was.values)
					.map(([from, to]) =>
						UNPRINTED.test(from)
							? `its former name reads as \`${to}\``
							: `\`${from}\` reads as \`${to}\``,
					)
					.join("; ");
				rows.push([
					`${known.name}.**${setting.name}**`,
					was.name === setting.name ? "Its own attribute" : `The attribute \`${was.name}\``,
					values,
				]);
			}
		}
	}
	return rows;
}

function renamedBlocks(): Block[] {
	const rows = renamedRows();
	if (rows.length === 0) return [];
	return [
		{ t: "p", text: "The settings read this way today:" },
		{ t: "table", head: ["Setting", "Old form read from", "Values"], rows },
	];
}

export function placeFileObjectsPage(): DocPage {
	const classes = Object.values(ROSWAAL_CLASSES);
	return {
		slug: "technical/place-file-objects",
		title: "Roswaal objects in a place file",
		summary:
			"How an effect Roblox has no class for is kept in a .rbxl: a tagged Folder with its settings as attributes.",
		blurb:
			"What a Roswaal object is on disk, why it is a Folder, how its settings are read, and where each class does anything.",
		blocks: [
			{
				t: "p",
				text:
					"Roswaal's 3D view draws effects Roblox has no class for, such as screen-space " +
					"reflections and a sketchbook look. They are saved in the place file itself, so they " +
					"travel with the place. This page is how. To use them, see " +
					"[Roswaal objects](roswaal-objects).",
			},

			{ t: "h", level: 2, text: "A Roswaal object is a tagged Folder" },
			{ t: "p", text: "In the place file, every Roswaal object is an ordinary `Folder` with:" },
			{
				t: "ul",
				items: [
					`The tag \`${ROSWAAL_TAG}\`. This is what marks it as Roswaal's.`,
					`A string attribute \`${ROSWAAL_CLASS_ATTRIBUTE}\` naming its class, such as \`SSREffect\`.`,
					"One attribute per setting, named as the setting is: `Intensity`, `MaxDistance`.",
					`\`ExplorerIconContent\` set to its class's image, or Roswaal's mark (\`${ROSWAAL_ICON}\`), so Studio's Explorer shows it as Roswaal's.`,
				],
			},
			{
				t: "p",
				text:
					"A Folder without the tag is a Folder, whatever its attributes say. A new object is " +
					"written with every setting, at its default, so Studio's Attributes and a script's " +
					"`GetAttribute` see all of them from the start.",
			},
			{
				t: "table",
				head: ["Class", "Offered under", "Explorer icon"],
				rows: classes.map((known) => [
					`**${known.name}**`,
					known.offeredUnder.join(", "),
					`\`${explorerIconOf(known)}\``,
				]),
			},

			{ t: "h", level: 2, text: "A Folder, so Studio and games need nothing new" },
			{
				t: "ul",
				items: [
					"Studio opens, saves and publishes a Folder as it is. No plugin is needed, and nothing is lost on a round trip.",
					"A Folder does nothing by itself, so in Studio and in a game a Roswaal object has no effect. Only Roswaal's 3D view draws it.",
					"Tags and attributes are things Studio already shows and edits, and scripts can already read.",
					"No Roswaal class shares a name with a Roblox class, so the two are never confused.",
				],
			},

			{ t: "h", level: 2, text: "A setting that is missing or wrong reads as its default" },
			{
				t: "p",
				text:
					"A place may come from an older Roswaal, a newer one, or a hand edit in Studio. So " +
					"each setting is read on its own, and anything it cannot use falls back to the default:",
			},
			{
				t: "table",
				head: ["Kind", "Read as", "Otherwise"],
				rows: [
					["Boolean", "A boolean attribute.", "The default."],
					["Number", "A number attribute, held within the setting's range.", "The default."],
					["Colour", "A Color3 attribute, as 0 to 255 per channel.", "The default."],
					[
						"Choice",
						"A string attribute naming one of the setting's items: `Crosshatch`.",
						"The default, for a name not in the list.",
					],
					["Material", "A string attribute with a material's name: `Glass`.", "The default."],
					[
						"Materials",
						"A string attribute of names and weights: `Glass=1, SmoothPlastic=0.4`. Weights are held within 0 and 1.",
						"An entry not of that shape is left out.",
					],
				],
			},
			{
				t: "p",
				text:
					`A \`${ROSWAAL_CLASS_ATTRIBUTE}\` this Roswaal does not know, perhaps from a newer one, ` +
					"is kept as written. The object shows as the Folder it is, and its attributes are left " +
					"alone.",
			},

			{ t: "h", level: 2, text: "A renamed setting is still read under its old form" },
			{
				t: "p",
				text:
					"When a setting is renamed, or one of its items is, the class records what it was " +
					"(`was`). The old form is read when the object has no value in the new one. The next " +
					"time the object's settings are written, they are written in the new form and the old " +
					"attribute is removed.",
			},
			...renamedBlocks(),

			{ t: "h", level: 2, text: "Each class does something only in its place" },
			{
				t: "p",
				text:
					"An object can be moved anywhere, as any Folder can. Outside its place it is kept and " +
					"shown, and does nothing.",
			},
			{
				t: "table",
				head: ["Class", "Does something"],
				rows: classes.map((known) => [`**${known.name}**`, appliesText(known)]),
			},
			{
				t: "ul",
				items: [
					"With two of one effect, the first enabled one is drawn, depth first in the order the file keeps them. The second is kept and does nothing, as a second BloomEffect does.",
					"With two material objects for one material in an effect, the first is used.",
					"With two SketchbookStyles in one part, Model or cloud's object, the first is used.",
				],
			},

			{ t: "h", level: 2, text: "A part's look is found one setting at a time" },
			{
				t: "p",
				text:
					"A SketchbookEffect draws the whole place one way. SketchbookMaterialProperties and " +
					"SketchbookStyle change that for one material, or one part or Model. Each setting of a " +
					"part comes from the first of these that sets it:",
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
				text:
					"A choice left at `Inherit`, or a number or colour whose `Override` switch is off, sets " +
					"nothing, so it is passed on. Because each setting is found on its own, a Model can set " +
					"the line colour while a part inside it sets the hatching, and the part gets both.",
			},
			{
				t: "p",
				text:
					`An instance tagged \`${DOCS_SKETCHBOOK_IGNORE_TAG}\` counts as **Keep** set to \`Keep\` at its own ` +
					"level, so it and everything in it is drawn as the place draws it. A SketchbookStyle " +
					"deeper inside with **Keep** set to `Paint` draws its part as the page again.",
			},
			{
				t: "p",
				text:
					`The walk is \`sketchbookStyled\` in ${sourceLink("src/extensions/placeEditor/core/scene.ts")}. ` +
					"It works out each part's chain once, and parts with the same chain share it.",
			},
			{
				t: "p",
				text:
					"Clouds have a chain of two. For a CloudLayer, its own SketchbookStyle, then its " +
					"CloudEffect's; for Terrain's Clouds, the one in the Clouds, then the CloudEffect's; " +
					"then the SketchbookEffect's own settings for both. It is `cloudStyle` in " +
					`${sourceLink("src/core/rbx/roswaalDrawn.ts")}.`,
			},

			{ t: "h", level: 2, text: "Scripts see a Folder" },
			{
				t: "p",
				text:
					"In a game there is no SSREffect class. A script finds a Roswaal object by its tag and " +
					"reads its settings as attributes:",
			},
			{
				t: "code",
				lang: "luau",
				text: [
					'local CollectionService = game:GetService("CollectionService")',
					"",
					`for _, object in CollectionService:GetTagged("${ROSWAAL_TAG}") do`,
					`\tif object:GetAttribute("${ROSWAAL_CLASS_ATTRIBUTE}") == "SSREffect" then`,
					'\t\tobject:SetAttribute("Enabled", false)',
					"\tend",
					"end",
				].join("\n"),
			},
			{
				t: "p",
				text:
					'Code that treats one as a Roblox class does not do what it reads as doing. `Instance.new("SSREffect")` ' +
					'throws. `IsA("SSREffect")` and `FindFirstChildOfClass("SSREffect")` never match. ' +
					"`SSREffect` is not a type. Roswaal says so, with what works instead, in a graph and " +
					"in code.",
			},

			{ t: "h", level: 2, text: "Where to read more" },
			sourceTable([
				["src/core/rbx/roswaalObjects.ts", "Every class, its settings, and how each is read."],
				["src/core/rbx/roswaalEdit.ts", "Making an object, and writing its settings."],
				["src/core/rbx/roswaalDrawn.ts", "Which effect is drawn, and why one is not."],
				["src/extensions/placeEditor/core/scene.ts", "Each part's SketchbookStyle chain."],
				[
					"src/core/luau/roswaalClasses.ts",
					"What Roswaal says about a Roswaal class used as a Roblox one.",
				],
			]),
		],
	};
}
