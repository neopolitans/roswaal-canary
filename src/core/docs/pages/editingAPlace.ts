/**
 * The `editing-a-place` page of the documentation. `buildSite` places it.
 */

import { GUIDE_SCENES } from "../examples.js";
import { STABLE_SITE } from "../links.js";
import type { DocPage } from "../site.js";
import { DATAMODEL_BROWSER, EXPORT_PANEL, PROPERTIES_PANEL } from "../toolbars.js";
import { code } from "./blocks.js";

/**
 * A place file in the project: starting from one, browsing and editing its
 * DataModel, dragging from it, and writing scripts back into it. Drawing it in
 * 3D is the Place Editor's, on *The Place Editor*.
 */
export function editingAPlacePage(): DocPage {
	return {
		slug: "editing-a-place",
		narrow: true,
		title: "Editing a place",
		summary:
			"Starting from a place file, browsing and changing its instances, and writing your scripts back into it.",
		blocks: [
			{
				t: "p",
				text:
					"A project can keep its place, a `.rbxl` or `.rbxlx` file. This page is " +
					"bringing one in, browsing and changing its instances, and writing your scripts into " +
					"it. Drawing it in 3D is on [The Place Editor](place-in-3d); Rojo projects are on " +
					"[Rojo projects and node maps](rojo-projects).",
			},

			{ t: "h", level: 2, text: "Starting from a place" },
			{
				t: "p",
				text:
					"`roswaal import place.rbxl` makes a new project from a `.rbxl` or `.rbxlx`. Scripts " +
					"Rojo can sync go under `src/`, and every service in the node map it writes has " +
					"**Ignore unknown**, so Rojo never removes a part it was not given. The place is " +
					"copied into the project.",
			},
			{
				t: "p",
				text:
					"A script inside a part, a model or a GUI stays in the place: Rojo cannot sync it " +
					"without owning its parent. `--scripts all` brings those out too, under `place/`, " +
					"where Rojo does not look. Identical copies become one file unless you pass " +
					"`--no-merge`.",
			},
			{
				t: "p",
				text:
					"In the web app, **Project → Open place…** does the same, and asks the same questions " +
					"with the counts in front of you. The place is kept with the project, and " +
					"**Export** includes it.",
			},

			{ t: "h", level: 2, text: "Browsing the place" },
			{
				t: "p",
				text:
					"When the project has a place, the Project panel switches between **Files** and " +
					"**DataModel**. DataModel lists the place's instances: its usual services first, and children by name. It lists the services that hold something " +
					"and those the project's Luau reaches. **Add Service to Explorer** opens the rest, " +
					"grouped and searchable, and the one picked is listed from then on. Filter by name, " +
					"or by a class name typed in full.",
			},
			{ t: "toolbar", bar: DATAMODEL_BROWSER, hint: true },
			{
				t: "p",
				text:
					"{{`Ctrl` + click, `Cmd` on a Mac, adds an instance to what is picked, or takes it out. `Shift` + click picks every row from the last one you picked, and " +
					"`Ctrl` + `Shift` + click adds them. }}On a touch screen, turn " +
					"on **Add to selection** beside the filter, and each tap adds a row or takes it out. " +
					"What is picked here is picked in the 3D view too.",
			},
			{
				t: "p",
				text:
					"Double-click or double-tap an instance to open the **Properties** panel on the right: its properties, tags and attributes, in groups. A script opens as a graph instead, made for it where it has none, with the folder and node map it needs; the place stays as it is until you add scripts to it. While Properties is open it follows " +
					"what you pick, and a reference goes to what it names. For a script a project file " +
					"writes, **Open** opens that file, and its graph when one generates it. An asset id " +
					"links to its page on the Creator Store. The pin in its header keeps what it shows in a " +
					"window of its own, which you can move and resize, and Properties goes on following " +
					"what you pick: pin as many as you like.",
			},
			{ t: "toolbar", bar: PROPERTIES_PANEL },

			{ t: "h", level: 2, text: "Changing properties" },
			{
				t: "p",
				text:
					"Turn on **Settings → Place Editor → Editing → Enable Place Editing**, or say yes when a change asks, and Properties changes " +
					"values as well as showing them. Click a value to type over it, tick a box, pick from a " +
					"list, or pick a colour from its swatch.{{ `Enter` writes it; `Esc` puts it back.}} A " +
					"value with a lock is read-only.",
			},
			{
				t: "p",
				text:
					"A colour's swatch opens Roswaal's colour picker. Pick on the wheel, by name, or by typing " +
					"numbers, hex or Luau; the button at its top right changes the wheel. The 3D view shows a " +
					"part's colour as you pick. **Done**{{, `Enter`}} or a tap outside writes it, as one step to " +
					"undo; **Cancel**{{ or `Esc`}} leaves the colour as it was.",
			},
			{
				t: "p",
				text:
					"A gradient or a curve over time, as a ParticleEmitter's **Color** and **Size** are, shows as " +
					"a small picture. Click or tap it to edit it. The 3D view follows as you drag, and " +
					"each drag is one step to undo.",
			},
			{
				t: "table",
				head: ["In a gradient or a curve", "What it does"],
				rows: [
					[
						"Press the bar or the graph",
						"Adds a stop or a point there. Keep dragging to place it. 20 at most.",
					],
					["Drag one", "Moves it. The two ends stay at 0 and 1."],
					[
						"Drag the handle over a curve's point",
						"Widens its envelope: how far the value may vary.",
					],
					[
						"The numbers at a graph's left",
						"Set the values it shows. **Fit** goes back to all of them.",
					],
					["{{`Delete`}}", "Deletes the picked one."],
					[
						"Arrow keys",
						"Move it. In a curve, up and down change its value{{, and with `Alt` its envelope}}.",
					],
					["{{`Shift` or `Ctrl` as you drag}}", "Finer, or in even steps."],
					["**Reset**", "Back to what a new instance has."],
				],
			},
			{
				t: "p",
				text:
					"A part's MaterialVariant lists the MaterialVariants in MaterialService, and None. " +
					"Picking one sets Material to its base material too; one undo puts back both.",
			},
			{
				t: "p",
				text:
					"With several picked, Properties shows the properties they all have, of the same type, " +
					"and a Roswaal object's settings meet properties of the same name: pick a BloomEffect " +
					"and a SketchbookEffect and **Enabled** turns both off. Where values differ the field " +
					"shows —. A value set there is set on every one, and one undo puts them all back. Name, " +
					"tags, references and MaterialVariant are left as they are.",
			},
			{
				t: "p",
				text:
					"Changes show at once and reach the place file when you save: {{`Ctrl` + `S`, or }}**Save** " +
					"in the bar. Until then the place's tab has a dot, and closing it or leaving the page " +
					"asks first. A save keeps a copy of the file as it was in `.roswaal/backups`, unless " +
					"Roswaal saved it last. If another app saves the file meanwhile, you pick which to keep.",
			},
			{
				t: "table",
				head: ["Can be changed", "Not yet"],
				rows: [
					[
						"True or false, numbers, text, enums, colours and BrickColors; vectors, sizes, UDims, " +
							"UDim2s, ranges and rects, a field a component; gradients and curves; Faces and Axes, a toggle each; " +
							"CFrames, as a Position and an Orientation in degrees; and references, picked from " +
							"a list of the place's instances of the class they take, or tapped in the 3D view " +
							"or DataModel after the pick button beside them, or dragged on from a DataModel row, " +
							"and cleared with ×. A Model's " +
							"PrimaryPart is one of its own parts. On properties a script can set. Attributes " +
							"and tags too, added and removed with the + and × beside them, and names, on " +
							"anything but a service",
						"Scripts' source, which is the project's to write; and attributes that are gradients or curves",
					],
				],
			},
			{
				t: "note",
				kind: "warn",
				text: "**Close the place in Roblox Studio first.** Its next save puts back the old values.",
			},

			{ t: "h", level: 2, text: "Adding, moving and deleting instances" },
			{
				t: "p",
				text:
					"With the same setting on, an instance's menu in DataModel adds a child, renames it, " +
					"duplicates it, groups it, deletes it, copies it as JSON, takes a model in or out of it, or picks what is inside or above it. Right-click it, or pick it and press its **⋯**. Drag an instance onto " +
					"another to move it there. The 3D view has the same menu for what is picked: see " +
					"[Moving and picking](place-editor-moving).",
			},
			{
				t: "table",
				head: ["Change", "What happens"],
				rows: [
					[
						"Insert…",
						"Pick a class. The new instance is named after it and starts with that class's defaults. With the place's 3D view open, a part or a Model goes in front of the camera",
					],
					[
						"{{`Ctrl` + `I`, `Cmd` + `I` on a Mac}}",
						"Insert… under the instance picked, or Workspace with none picked, from DataModel or the 3D view. A part or a Model goes in front of the camera, on a part or Terrain if one is near, kept to the Move Snap",
					],
					[
						"Rename",
						"{{`F2`, from DataModel or the 3D view: }}type over its name in the row, or in a box over the 3D view where DataModel is not on screen. {{`Enter` or }}clicking away writes it{{, `Esc` leaves it}}. A service keeps its name",
					],
					[
						"Duplicate",
						"A copy of it, or of every one picked, as one step to undo. In Workspace it goes to the nearest clear space straight above the original, within 10 studs, or else on top of it, kept to the Move Snap. It has new ids, and references inside it point into it.{{ `Ctrl` + `D`, `Cmd` + `D` on a Mac}}",
					],
					["Duplicate in Place", "The same, exactly where the original is"],
					[
						"Hierarchy › Select Children",
						"Picks everything directly inside the instance, or inside every one picked, in place of what was picked. All four Hierarchy entries work with editing off",
					],
					["Hierarchy › Select All Descendants", "Picks everything inside, at any depth"],
					["Hierarchy › Select Parent", "Picks what it is in, or what each one picked is in"],
					[
						"Hierarchy › Select All Ancestors",
						"Picks everything it is in, up to and including the service",
					],
					[
						"Group",
						"Everything picked goes in one new Model, in the nearest instance they are all in. Nothing moves in the world, and links to scripts in it follow. Workspace's own Camera cannot be grouped. One step to undo.{{ `Ctrl` + `G`, `Cmd` + `G` on a Mac}}",
					],
					[
						"Group as Folder",
						"The same, in a Folder.{{ `Ctrl` + `Alt` + `G`, `Cmd` + `Option` + `G` on a Mac}}",
					],
					[
						"Ungroup",
						"For Models and Folders: what is in each comes out, and it is removed. What pointed at it points at nothing.{{ `Ctrl` + `U`, `Cmd` + `U` on a Mac}}",
					],
					[
						"Insert Model…",
						"Puts a `.rbxm` or `.rbxmx` in the instance. Dragging the file onto its row does the same, and onto the 3D view puts it in Workspace. In Workspace it goes in front of the camera, moved by whole studs; anywhere else it stays where the file has it. Several instances at the file's top come in a Folder. Notes saved with it become part of your sketch",
					],
					[
						"Isolate",
						"Shows the instance, or every one picked, alone in the 3D view on a grid, as its `.rbxm` would hold it. The place is unchanged. See [The Place Editor](place-in-3d)",
					],
					[
						"Save as RBXM…",
						"Downloads the instance, or every one picked, as a model file (`.rbxm`) with everything inside. The place is unchanged. With notes or drawings by it, **With its notes** puts those in too, for Roblox Studio to show. Off unless you turn it on",
					],
					[
						"Copy as JSON",
						"Copies the instance, or every one picked, as JSON, to paste into Roblox Studio's Explorer. Children, references, fonts, BrickColors and mesh data are left out, and a notice names them. Works with editing off",
					],
					[
						"Delete",
						"It goes, with everything in it, or every one picked goes, as one step to undo.{{ `Delete` does the same, `Backspace` on a Mac.}} What pointed at it points at nothing. A script a project file writes is unlinked; the file stays",
					],
					["Drag onto another", "It moves there, and links to scripts in it follow"],
				],
			},
			{
				t: "p",
				text:
					`For something to insert, [Cliffside tiles](${STABLE_SITE}examples/CliffsideTiles.rbxm) is ` +
					"the free set of 107 building tiles Quiet Shrine is made from. Move them with a " +
					"snap of 4 studs and they meet.",
			},
			{
				t: "p",
				text: "Services stay where they are, and a class that only goes in one kind of parent, such as a **WrapLayer** in a MeshPart, is only offered there.",
			},
			{
				t: "p",
				text:
					"**Undo**{{, or `Ctrl` + `Z`,}} takes back the last change to the place, a deletion included, and " +
					"**Redo**{{, or `Ctrl` + `Y`,}} makes it again, from the place's tab, DataModel or Properties, saved or not. On a graph " +
					"they undo the graph. Both are in the 3D view's bar too.",
			},

			{ t: "h", level: 2, text: "Roswaal objects" },
			{
				t: "p",
				text:
					"On by default, and turned off under **Settings → Place Editor → Graphics → Roswaal objects**. A " +
					"Roswaal object is an effect Roblox has no class for, such as **SSREffect** or " +
					"**SketchbookEffect**. In the place file it is a Folder tagged `RoswaalInstance`, so the place opens anywhere, and it is kept as a Folder. Add one with **Insert…** on Lighting, under " +
					"Lighting and sky, and a **SketchbookStyle** on a part, a Model or clouds. " +
					"[Roswaal objects](roswaal-objects) has each, its settings, and how a script reads one.",
			},

			{ t: "h", level: 2, text: "Dragging onto a graph" },
			{
				t: "table",
				head: ["Drag from Properties", "What it makes"],
				rows: [
					[
						"A property",
						"An **Instance** node at the instance's path, cast to its class, wired into **Get Member**, typed as the property is",
					],
					[
						"{{A property, with `Ctrl` held as you drop}}",
						"The same, into **Set Property**. A read-only property stays a Get Member",
					],
					["An attribute", "**Get Attribute**{{, or **Set Attribute** with `Ctrl`}}"],
					["The instance's name", "The Instance node alone"],
				],
			},
			{
				t: "p",
				text: "An instance dragged from the DataModel list makes the Instance node alone too.",
			},
			{
				t: "tabs",
				label: "Dropped from Properties",
				tabs: [
					{
						id: "drop-property",
						title: "A property",
						blocks: [
							{
								t: "graph",
								script: GUIDE_SCENES.dropProperty(),
								caption: "Anchored, dropped: Get Member, typed boolean, printed here.",
							},
							{
								t: "code",
								lang: "luau",
								text: code`
								local Workspace = game:GetService("Workspace")

								print(Workspace.House.Door.Anchored)
								`,
							},
						],
					},
					{
						id: "drop-property-set",
						title: "With Ctrl",
						blocks: [
							{
								t: "graph",
								script: GUIDE_SCENES.dropPropertySet(),
								caption: "The same drop{{ with `Ctrl` held}}, for Set Property.",
							},
							{
								t: "code",
								lang: "luau",
								text: code`
								local Workspace = game:GetService("Workspace")

								Workspace.House.Door.Anchored = false
								`,
							},
						],
					},
					{
						id: "drop-attribute",
						title: "An attribute",
						blocks: [
							{
								t: "graph",
								script: GUIDE_SCENES.dropAttribute(),
								caption: "IsOpen, an attribute: Get Attribute.",
							},
							{
								t: "code",
								lang: "luau",
								text: code`
								local Workspace = game:GetService("Workspace")

								print(Workspace.House.Door:GetAttribute("IsOpen"))
								`,
							},
						],
					},
				],
			},

			{ t: "h", level: 2, text: "An Instance node's path" },
			{
				t: "p",
				text:
					"An **Instance** node shows its path as steps, and its title names the instance it " +
					"reaches: **Instance (TankExit)**. A long path folds its first steps into **…**; " +
					"hover for the whole path, or set **Long names** to **Widen** to show every step. A " +
					"step neither the project nor the place has is dashed in amber: it may be made while " +
					"the game runs.",
			},
			{
				t: "p",
				text:
					"Click a step, or **…**, to browse from there. The browser lists the place with what " +
					"your node maps put in it: a graph as the script it compiles to, and what only the " +
					"place has marked **place**. Pick to set the path, or type one and press Enter, " +
					"found or not. The node's output takes the class of what it reaches. Drag a file " +
					"from the project tree, or an instance from the DataModel, onto the node to set its " +
					"**In** and **Path** at once.",
			},

			{ t: "h", level: 2, text: "Dragging into code" },
			{
				t: "p",
				text:
					"Drop an instance, a property or an attribute into **Code Block**'s editor, or into " +
					"a Luau file open in the Code Editor, and it writes the Luau that reaches it, where " +
					"you let go. The DataModel and Properties stay above the editor while it is open, " +
					"to drag from.",
			},
			{
				t: "table",
				head: ["Dropped on", "What it writes"],
				rows: [
					[
						"A blank line of Code Block",
						'`local Tank = game:GetService("ReplicatedStorage").Tank`',
					],
					["Anywhere else, or a box that holds one value", "The path alone"],
				],
			},
			{
				t: "p",
				text:
					"From **Project**, a graph or a ModuleScript dropped into the Code Editor writes a " +
					'`require` of it, `local Config = require(game:GetService("ReplicatedStorage").Tank.Config)`, ' +
					"and a Script writes its path. A ModuleScript dragged from the DataModel is required " +
					"too, in Code Block as in the Code Editor. In a Lune file, a module is required by " +
					'its path from the file: `require("./Config")`.',
			},

			{ t: "h", level: 2, text: "Writing scripts into the place" },
			{
				t: "p",
				text:
					"**Export**, beside Settings in the top bar, takes the project out as a zip, or its " +
					"place file alone.{{ `Ctrl` + `Shift` + `E` opens it too, and}} **Project → Export…** is " +
					"still there. For a project with a place it says what **Add scripts** would write and " +
					"add before you choose; **Leave as it is** sends the place as it was. The project's " +
					"own place file is not changed either way. `roswaal export out.rbxl` writes the " +
					"modified place to a file.",
			},
			{
				t: "p",
				text:
					"**Save as** writes the place as `.rbxl`, or as the older `.rbxlx`, whichever the project " +
					"keeps. A place saved in the other format leaves out the kinds of property Roswaal " +
					"cannot write yet, and the menu names them first. When a graph has changed since it was " +
					"compiled, **Compile first** compiles it before the export. Ticked, **Start with these " +
					"choices** keeps them in `roswaal.json`, and Settings → This Project → Exporting shows them.",
			},
			{ t: "toolbar", bar: EXPORT_PANEL },
			{
				t: "p",
				text:
					"A script is found by the id the import recorded, or by its path, and a merged file is " +
					"written into every copy. A file whose script is not in the place yet — a graph made " +
					"since — is added, with a Folder for each part of its path the place does not have. " +
					"Nothing else in the place changes.",
			},
			{
				t: "table",
				head: ["Export says", "Why the file was not written"],
				rows: [
					["No service in the place for", "Its path starts at a service the place does not have"],
					[
						"More than one script with that path",
						"Two siblings share a name, so which one is meant is not certain",
					],
					[
						"A different kind of script in the place",
						"Module code where the place has a Script, or the other way round",
					],
					[
						"Still in the place, with no file now",
						"The file was removed or renamed. The script stays until **Remove from the place…** lists it and takes it out; the menu then offers Save and Undo",
					],
				],
			},
			{
				t: "p",
				text:
					"Renaming a graph or folder in Roswaal asks whether its script in the place takes the new name too. " +
					"Yes, and the next export writes that same script. No, and the old one stays.",
			},
		],
	};
}
