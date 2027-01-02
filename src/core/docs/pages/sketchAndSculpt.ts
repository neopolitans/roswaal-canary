/** The `sketch-and-shape` page of the documentation: drawing in the place, and making parts by drawing. `buildSite` places it. */

import type { DocPage } from "../site.js";

/** How many brushes Shape comes with, and in how many sets its library has them: `docs.test.ts` holds both to the library itself. */
export const DOCS_BRUSHES = { count: 177, sets: 14, water: 42 };

export function sketchAndSculptPage(): DocPage {
	return {
		slug: "sketch-and-shape",
		narrow: true,
		title: "Sketch and Shape",
		summary:
			"Draw and write in your place, and make ropes, fences, cloth and water by drawing them.",
		blocks: [
			{
				t: "p",
				text:
					"**Sketch** is for notes and drawings, in the 3D view itself. They are kept beside your " +
					"place, and are no part of it. **Shape** makes parts: you draw a line, and a brush " +
					"lays pieces along it.",
			},
			{
				t: "p",
				text:
					"Open a place in the [Place Editor](place-in-3d), and press **Shape** or **Sketch** beside **Build** at the top{{, or `5` and `6` in Build}}. " +
					"A mouse, a pen and a finger all draw. Once you have used a pen, fingers move the view instead; " +
					"**Fingers draw too**, in **Pen**, changes that. " +
					"{{`Space` and a drag turn the view, and `Enter` goes back to Build.}}",
			},
			{ t: "h", level: 2, text: "Sketch" },
			{
				t: "table",
				head: ["Tool", "What it does"],
				rows: [
					[
						"**Pencil**{{, `6`}}",
						"Draws with a paper's grain, darker as a pen is pressed and broader as it leans",
					],
					["**Ink**{{, `7`}}", "A smooth line, thin to thick"],
					["**Highlight**{{, `8`}}", "Marks what is there"],
					["**Wash**{{, `9`}}", "A soft, wide shade"],
					[
						"**Rub Out**{{, `X`}}",
						"**Part of it** takes what you rub over. **All of it** takes whole lines",
					],
					[
						"**Edit**{{, `1`}}",
						"Press a line, then drag its points or the line. Twice on it puts a point, twice on a point takes it. Move, Rotate and Scale are for the whole line",
					],
				],
			},
			{
				t: "p",
				text: "Where a line goes is under **Draw On**{{; `G` goes to the next of the last three}}:",
			},
			{
				t: "table",
				head: ["Draw on", "Where the line is"],
				rows: [
					[
						"**Note**{{, `N`}}",
						"Right where you write, as far off as what you write over, or as what a ring goes round. It faces you, and is always seen. {{`G` and scroll moves it nearer or further. }}Again begins a new note",
					],
					["**In 3D**", "In the air, on walls and from corner to corner"],
					["**Paper**", "On a flat sheet: facing you, front, side, top, or on a wall you tap"],
					["**Surface**", "On what is there: ground, walls, parts"],
				],
			},
			{
				t: "ul",
				items: [
					"**A clean shape**: keep still at the end of a line, and it becomes the line, circle or other shape you meant. **As drawn** gives yours back.",
					"**Going on**: begin on or near a line, and yours joins it there. A ring shows where.{{ `J` turns that off and on.}}",
					"**Several at once**: in **Edit**, {{`Shift` and a tap picks a note or a drawing too, `Ctrl` and a tap one line, and `Shift` and a drag goes round many. }}**Several** has each tap add, and a drag go round. Then move, scale, colour, duplicate or delete them together.",
					"**Layers** has the layers of what you draw on: name, hide, lock, order and strength. **Fade the scene** pales the place behind your drawing.",
					"**Drafting** lays a tool in the place: an arm of two rulers, a ruler, a right angle, a protractor or a compass. Begin a line at its edge and it runs true along it, in studs. Go on without lifting: round a corner, onto the next tool, or away by hand. It goes by the way your hand heads, so you need not see the edge under it. A small ring shows where a line will begin; near the end or a corner of another line, it begins on that{{ (`J` turns that off)}}. **Move**, **Rotate** and **Scale** in the bar give it the handles everything else has: along an arrow, round a ring, or larger by the middle. Pull a ruler's end to make it longer. The arm's rulers swing about their corner, from square to straight, and say the angle between them; the protractor is all of 360° at a second press, or in Options. **Options** turns a tool by numbers, X, Y and Z. {{`1` puts the handles away. }}Several can be out, each in a place of its own.{{ `G` and a scroll take one nearer or further.}} Undo puts it back. It is never part of the drawing.",
					"**How a tool lies** is yours to say, in the bar at the foot: **Overlay**, right in front of you whatever is behind; **Facing** you, as far off as what you look at; **Level** as on a table, **Upright** as on a wall, or against a **Surface**. While a tool is out, every line is on its sheet; with Surface, lines land on what is there. **My View** brings the tool in hand to what you see now, and **Its View** takes you square before it.",
					"**Draw From**, in Options, says where a line along a tool lands: **Overlay**, right in front of you; **Surface**, on what you see behind it; or **Tool Transform**, on the tool itself.",
					"**Options**, in the same bar, has their steps, how fine their marks are, how clear their glass is, and whether the bar is shown. Several tools lie beside each other; press one again to put it away.{{ `Shift` goes freely where a tool goes by steps, and by steps where it goes freely.}}",
					"**Go to Sketch View**, in Layers and in a note's menu, takes you to where you drew it, to go on with it. **Go Back** returns you.",
				],
			},
			{ t: "h", level: 2, text: "Shape" },
			{
				t: "p",
				text: "Draw a line, and build along it. In release candidate 33 this was called Sculpt.",
			},
			{
				t: "ol",
				items: [
					"Choose a brush with **Brushes**{{, `B`}}.",
					"Drag to draw. Or tap to set points one by one.",
					"Press **Done**{{, `Enter`}}. Each line is now a Model of anchored parts, in a **Shapes** folder in Workspace. Undo takes them out again, the last one first.",
				],
			},
			{
				t: "p",
				text:
					`There are ${DOCS_BRUSHES.count} brushes in ${DOCS_BRUSHES.sets} sets: cloth, festival, hair, fur and feathers, rope, water, leaves, trees, sea, weather and fire, stone, building, ornament and ink. ` +
					`Water has ${DOCS_BRUSHES.water} of them, for waves, foam, falls and streams. They are made of parts, beside Terrain's own water. ` +
					"For a brush of your own, choose **Use as Brush Tip** in the menu of a part or a Model.",
			},
			{
				t: "table",
				head: ["Tool", "What it does"],
				rows: [
					["**Draw**{{, `5`}}", "Draws a line of the brush in hand"],
					["**Rub Out**{{, `X`}}", "Takes part of a line, or all of it"],
					[
						"**Edit**{{, `1`}}",
						"Press a shape, then drag its points. Move, Rotate and Scale are for all of it, and **Numbers** has its values",
					],
					["**Grid**{{, `G`}}", "A flat to draw on, which you can turn and move"],
				],
			},
			{
				t: "p",
				text:
					"A line follows what it begins on. The button that says **Follows** has **Lies on**, **In the air** and **On the grid** too, " +
					"and **Follow Sketched Lines**: tap a line from your sketch, and the brush is laid along it.",
			},
			{
				t: "p",
				text:
					"With flags, lanterns, posts and the like, the button beside it says **Straight** or **Follow Line**: " +
					"they go straight down or up, or turn as the line bends. Each brush remembers which, and so does each shape.",
			},
			{ t: "h", level: 3, text: "Changing one later" },
			{
				t: "p",
				text:
					"Pick it and choose **Edit Shape** in its menu, or press it in Shape with **Edit**. It is a line again, with its " +
					"brush, colours and width. If its parts were changed by hand since, Roswaal says so.",
			},
			{ t: "h", level: 2, text: "In both" },
			{
				t: "ul",
				items: [
					"**The Tool Ring** has every tool, right at your hand{{: `V`, or a right-click}}. A pen's button opens it too. It is in Build, in graphs and in node maps as well{{, on the same key}}. **More**, then **Arrange**, lets you choose what is at each place, for each mode by itself.{{ Move towards a tool and press `V` again to take it.}}",
					"**The Tool Plaza** has every menu there is, in rows round the pointer, wherever you work{{: tap `Space`, or hold it with the pointer still}}. On a tablet, press **Tool Plaza** over the touch stick. Press a word, slide to what you want and let go. A line under them says what a thing does. The rows never move, so your hand learns them; the grip at the top moves all of it. **Build**, **Shape**, **Sketch** and **Script** have a row each{{, and `1` to `4` go to them}}; what is of another goes there first. {{Type to search all of it. A drag with `Space` turns the view. }}Settings can turn it off.",
					"**Pencil Settings** has pressure, lean, grain and the Stabiliser. See [Settings](settings#h-place-editor).",
					"**DataModel** lists your sketches and shapes under the place, each with a small picture. **Focus**{{, `F`,}} goes to where you made the one you pick.",
				],
			},
			{ t: "h", level: 2, text: "What is kept where" },
			{
				t: "table",
				head: ["What", "Where it is"],
				rows: [
					[
						"A sketch",
						"In your project, in a file beside the place: under `.roswaal/sketches`, by the place's own path. It is written as you draw",
					],
					[
						"A sketch in Roblox Studio",
						"Only if you ask: **Sketches in Studio** as you export the place, or **With its notes** in **Save as RBXM…** for the notes by a model",
					],
					[
						"A shape after Done",
						"In the place, as parts. Its Model keeps how it was drawn in an attribute, so it can be changed after Studio has saved it too",
					],
					["A shape before Done", "In this browser, until you go on with it"],
				],
			},
			{ t: "h", level: 2, text: "Second View" },
			{
				t: "p",
				text:
					"**Open Second View**, in Roswaal's menu, opens another window on the same place with a camera of its own, for a second " +
					"screen. It has **Look**, **Build** and **Sketch**, and what you do in one window shows in the other. Keep the editor's window " +
					"open: it is the one that saves. For another device, see [Share View](place-in-3d#h-share-view).",
			},
		],
	};
}
