/**
 * The `settings` page of the documentation. `buildSite` places it.
 */

import { defaultConfig } from "../../schema.js";
import { CODE_ROLES, ROLES } from "../../theme.js";
import { BUILTIN_THEMES } from "../../themeData.js";
import type { DocPage } from "../site.js";

/**
 * Settings and themes.
 *
 * Half of this page is generated, for the reason the node reference is: the
 * lists it carries are the real ones. The `roswaal.json` defaults come from
 * `defaultConfig()`, the theme roles from `ROLES`, and the table of shipped
 * schemes from the schemes themselves — so a default that changes, a role that
 * is added, or a palette that is dropped from a fork cannot leave this page
 * quietly describing the version before.
 */
export function settingsPage(): DocPage {
	const defaults = defaultConfig();

	return {
		slug: "settings",
		narrow: true,
		title: "Settings and themes",
		summary: "What is a project setting, what is yours, and how a colour scheme is written.",
		blocks: [
			{
				t: "p",
				text: "**Project settings** are in `roswaal.json`: shared by everyone on the project, and they change the Luau that is written. **Preferences** are yours: kept in this browser, and never written to the project.",
			},
			{
				t: "table",
				head: ["Category", "Page", "What is on it"],
				rows: [
					[
						"**General**",
						"Opening and Saving",
						"What opens first, and how soon and how carefully your work is saved",
					],
					[
						"",
						"Roblox Account",
						"Signing in, to load images and meshes from Roblox, and what it downloaded",
					],
					["**Appearance**", "Themes", "The colour scheme"],
					["", "Motion", "How tools and panels come and go"],
					[
						"",
						"Layout and Size",
						"The layout, row heights, class icons, and the docs' font and picture size",
					],
					[
						"**Controls**",
						"Keys",
						"Show Keys, what each action is on, and any key you would rather have",
					],
					[
						"",
						"Tool Ring and Plaza",
						"What is in the ring, what the Tool Plaza shows, and where a size's number stands",
					],
					[
						"",
						"Mouse, Pen and Touch",
						"Scrolling, the camera's way round, the colour picker, and the buttons on a phone or a tablet",
					],
					["**Graph Editor**", "", "The grid, wires, long names, and how new nodes start"],
					[
						"**Place Editor**",
						"Editing",
						"Whether your place can be changed, and how things are selected",
					],
					["", "Gizmos", "The handles' size and every colour drawn over a place"],
					["", "Drawing", "Where Shape's and Sketch's tools are, and which hand draws"],
					[
						"",
						"Pencil Settings",
						"How your pen, your finger and your mouse draw, and a sheet to try them on",
					],
					["", "Graphics", "How your place is drawn on this device"],
					["", "Benchmark", "How fast this device draws, and two results compared"],
					["**This Project**", "Compiling", "Folders, when to compile, and Live Sync"],
					["", "Luau Style", "How Luau is written, and naming conventions"],
					["", "Packages and Node Packs", "Where Wally packages go, and folders to add nodes from"],
					["", "Exporting", "What the Export menu starts with"],
					["**About**", "", "How Roswaal is made, and every licence in full"],
				],
			},
			{
				t: "p",
				text: "**This Project** is `roswaal.json`. Everything else is kept in this browser, but for the sign-in to Roblox, which is on this computer with the daemon.",
			},
			{
				t: "p",
				text: "Press **Search settings** and every setting is listed, A to Z, with those you changed last at the top. Type to narrow it to a name, or to what a setting does. Esc clears it, and Esc again closes Settings. Node Design's Settings has no project or place pages, and the docs' has only Themes and The Docs.",
			},

			{ t: "h", level: 2, text: "Project settings" },
			{
				t: "p",
				text: "Written to `roswaal.json` in the project's folder. Every key is optional.",
			},
			{
				t: "table",
				head: ["Key", "In Settings", "Default", "What it does"],
				rows: [
					[
						"`target`",
						"Compiles for",
						`\`${defaults.target}\``,
						"Where your Luau runs. New graphs start with this. `lune` is **experimental**, and leaves out Roblox's globals and nodes.",
					],
					[
						"`sourceDir`",
						"Graphs folder",
						`\`${defaults.sourceDir}\``,
						"Holds the project's graphs and node maps.",
					],
					[
						"`outDir`",
						"Luau folder",
						`\`${defaults.outDir}\``,
						"Where compiled Luau is saved. Rojo syncs this folder.",
					],
					[
						"`compileMode`",
						"Compile",
						`\`${defaults.compileMode}\``,
						"`hot`, **Dynamic** in Settings, compiles as you edit. `manual` waits for you.",
					],
					[
						"`format`",
						"Format with stylua",
						`\`${defaults.format}\``,
						"Formats compiled Luau, if stylua is installed.",
					],
					[
						"`comments`",
						"Comments in the Luau",
						"`true`",
						"Writes comment box titles above the code they cover: `-- like this`, or `--[[ ]]` for several lines.",
					],
					[
						"`castsByHierarchy`",
						"Skip unnecessary casts",
						"`false`",
						"After an **Is A** check, leaves out casts it already covers: a check for `Part` covers a cast to `BasePart`. A cast to the very class checked is always left out.",
					],
					[
						"`liveSync`",
						"Live Sync",
						"`false`",
						"Updates the graph as you type in its Luau, as one step to undo. Off, your typing is a draft until **Apply to graph**.",
					],
					[
						"`liveSyncPauseMs`",
						"Wait before applying",
						"`800`",
						"How long you stop typing for, in milliseconds.",
					],
					[
						"`liveSyncLarge`",
						"Large edits",
						"`false`",
						"Applies edits that remove 10 or more nodes or rebuild the graph too. Off, Roswaal asks first.",
					],
					[
						"`naming`",
						"Naming conventions",
						"unset",
						"The case names take as you type them: `constants`, `services`, `modules`, `variables`, `functions`, `parameters` and `loopVariables`, each `asTyped` (the default), `PascalCase`, `camelCase`, `snake_case` or `SCREAMING_SNAKE_CASE`. `parameters` and `loopVariables` follow `variables` unless set. `flowConstants: true` names const locals like constants. Existing names don't change. A name that clashes with another, or is a Luau keyword, is refused.",
					],
					[
						"`indentStyle`",
						"Indent with",
						`\`${defaults.indentStyle}\``,
						"`tab` or `space`. stylua uses it too, over its own `stylua.toml`.",
					],
					[
						"`indentWidth`",
						"Spaces per level",
						`\`${defaults.indentWidth}\``,
						"Spaces in each level. With tabs, how wide stylua counts one.",
					],
					[
						"`tags`",
						"",
						"none",
						"What was made in the project, for the projects panel: `Build`, `Shape`, `Sketch`, `Legendary` and words of your own, 12 at most. Change them there, with **⋯** on the project, then **Note and Tags…**.",
					],
					[
						"`note`",
						"",
						"none",
						"Your note on the project, 600 letters at most. It shows under its name in the projects panel, and is changed in the same window.",
					],
					[
						"`packageSync`",
						"Wally packages",
						"unset",
						"Where each kind of package goes in the place, such as `ReplicatedStorage.Packages`. New packages are added by themselves. Unset, you map them by hand.",
					],
					[
						"`flattenEmptyScripts`",
						"Tidy empty script folders",
						"`false`",
						"When a script loses its last child, its folder goes too. It works the same either way.",
					],
					[
						"`conditionalBindings`",
						"Use if local and while local",
						"`true`",
						"Newer, shorter Luau for **Bind**. Off writes the older form. StyLua needs 2.7.0 to format `while local`.",
					],
					[
						"`export`",
						"Exporting",
						"unset",
						"What the Export menu starts with: a zip or the place, compiling first, adding scripts to the place, and the place's file type.",
					],
					[
						"`nodePaths`",
						"Node packs",
						`\`${JSON.stringify(defaults.nodePaths)}\``,
						"Folders to add nodes from, as `.nodedef.json` files.",
					],
					[
						"`place`",
						"",
						"unset",
						"The project's place file, set by `roswaal import`. Unset, a `.rbxl` or `.rbxlx` in the project's folder, `place.rbxl` first.",
					],
					[
						"`rojoProject`",
						"",
						"unset",
						"No longer read. A node map's **Output** says where the Rojo project file goes.",
					],
					["`schemaVersion`", "", "set for you", "The version of the file's format."],
					[
						"`savedWith`",
						"",
						"set for you",
						"The newest Roswaal that has saved the project. An older one asks before opening it.",
					],
				],
			},

			{ t: "h", level: 2, text: "General" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					["Start with the last project", "Off by default: Roswaal starts at your projects."],
					[
						"Open projects in",
						"**Automatic**, the default, opens a project's graphs, or its place if it has none. **Place Editor** opens its place, if it has one. **Graph Editor** always opens its graphs.",
					],
					[
						"Save graphs",
						"How soon after an edit: **Immediately**, **After a moment**, the default, or after two or five seconds.",
					],
					[
						"Save places faster",
						"Off by default. On, saving skips the final check that the file matches what you see. Quicker on large places, but a mistake by Roswaal could go unnoticed.",
					],
					[
						"Roblox account",
						"Sign in to load images and meshes from Roblox. Signing out deletes what it downloaded.",
					],
					[
						"Downloaded assets",
						"How much was downloaded, and **Clear**. There while you are signed in.",
					],
				],
			},
			{ t: "h", level: 2, text: "Appearance" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Theme",
						"The colours of the whole of Roswaal. **Match System**, the default, is Harbour by day and Aemoria by night, as your device is. **Match High Contrast** has their High Contrast ones, easier to read. **Match Classic System** has Classic Day and Classic Night, the colours Roswaal had before. Each is there by itself too. See [Themes](#themes).",
					],
					[
						"Reduced UX Animations",
						"Follows your device until you choose otherwise. On, tools and panels are in their place at once.",
					],
					[
						"Animation speed",
						"10% to 200%, and 100% by default: how fast tools and panels come and go.",
					],
					[
						"Overshoot",
						"1% to 16%, and 8% by default: how far past their place tools go before they click in.",
					],
					["New Layout", "On by default. Off brings back the Legacy Layout."],
					[
						"Room",
						"Where the tools stand in Shape and Sketch. **Desk**, the default on a computer: every tool at one side, clear of the hand that draws. **Scene**: everything on a shelf under the scene. **Table**, the default on a tablet: a few tools, and the rest in the ring. On a tablet each has the sizes, the Tool Plaza, the Tool Ring, Undo and Redo over the touch stick of the hand that rests. A phone has Table.",
					],
					[
						"Names on Tools",
						"On by default: each tool in Shape and Sketch has its name under it, where there is the height.",
					],
					[
						"Variables panel",
						"**Docked** beside the graph, the default, or in its own **Window**.",
					],
					[
						"Panel buttons",
						"Hidden by default. Shown, Project and Inspector have buttons in the top bar. The Panels menu has both either way.",
					],
					[
						"Row height",
						"How tall each entry is in every menu and list of actions, 20 to 64 pixels. Until set, it fits the window and what you use: at least 44 for a pen or a finger. A finger never has less.",
					],
					[
						"Sketches and Shapes in DataModel",
						"On by default: what you drew in Sketch and made in Shape is listed under the place, with an eye to hide each. Double-click a note to go to where you drew it.",
					],
					[
						"DataModel row height",
						"How tall each row is in DataModel, 24 to 48 pixels. Until set, 36 on a touch screen and 24 with a mouse.",
					],
					["Class icons", "**Filled**, the default, or **Outline**."],
					[
						"Class icons on nodes",
						"Shown by default, on nodes that name a class, such as Get Service.",
					],
					[
						"Class icons in class pickers",
						"Hidden by default. Shown, each class's name has its icon beside it.",
					],
					[
						"Sort classes",
						"**By purpose**, the default, puts sounds together and interface together. **By family** sorts by the class each one comes from.",
					],
					[
						"Font",
						"**System**, the default, **Serif**, **Wide** or **Mono**, for the docs. Code keeps its own.",
					],
					[
						"Picture size",
						"How large the docs draw nodes and graphs, 50% to 300%. Drag a large picture to look around it.",
					],
				],
			},
			{ t: "h", level: 2, text: "Controls" },
			{ t: "h", level: 3, text: "Keys" },
			{
				t: "p",
				text:
					"What each action is on, and any key you would rather have. A phone or a tablet has this " +
					"page once a key is pressed on a keyboard.",
			},
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Show Keys",
						"The keys and gestures that work now, over the graph or the place. **While held**, the default, shows them as you hold a key. **Always** shows them all the time. `?` turns it on and off. See [Controls](controls).",
					],
					["Corner", "Which side Show Keys is on: **Left**, the default, or **Right**."],
					[
						"Every Key",
						"Press an action's key to change it. **By its key** shows what a key does. A key already used says what for, and **Use it here** takes it from there.",
					],
					[
						"Keys for",
						"**Both** hands, the default, or **Left** or **Right**, which puts every key under that hand. The ones you changed stay.",
					],
					[
						"One at a time",
						"Off by default. On, press Shift, Ctrl or Alt and let go, then the key.",
					],
					[
						"Keyboard layout",
						"Your keyboard's, so keys are shown as it has them printed. Found by itself until you choose.",
					],
					["Your keys", "**Save** them as a file, **Open** one, or **Reset all**."],
				],
			},
			{ t: "h", level: 3, text: "Tool Ring and Plaza" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					["Tool Ring", "On by default. Off, its key does nothing."],
					[
						"What Is in the Ring",
						"**Build**, **Shape**, **Sketch** or **Graphs**: goes there, to choose what is at each place.",
					],
					[
						"Tap Inside the Ring",
						"On by default: the middle puts it away, or goes back from More. Off, only its button does.",
					],
					["Tool Plaza", "On by default. Off, its key does nothing."],
					["Icons by the Words", "On by default."],
					[
						"Rows in the Tool Plaza",
						"**All** ways of working, the default, or **This One** alone.",
					],
					[
						"Size Number",
						"Where it stands as a size follows your hand: **At the Pointer**, the default, **In the Middle** or **Hidden**.",
					],
				],
			},
			{ t: "h", level: 3, text: "Mouse, Pen and Touch" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Scrolling",
						"**Automatic**, the default, pans on a Mac, iPad or Chromebook and zooms elsewhere. **Pan** zooms with a pinch, or Ctrl or ⌘ held. **Zoom** pans when you scroll sideways.",
					],
					[
						"Flip horizontal camera controls",
						"Off by default. On, swiping sideways on a trackpad turns the 3D view's camera the other way.",
					],
					[
						"Flip vertical camera controls",
						"Off by default. On, swiping up or down tilts it the other way.",
					],
					[
						"Colour wheel",
						"**Disc**, the default, **Ring + triangle** or **Square + sliders**. The colour picker's own menu has it too.",
					],
					[
						"Pencil",
						"How a Pencil drags in the colour picker. **Light is fine**, the default, moves slowly while you press lightly. **Always fine** always does, and **Direct** never.",
					],
					[
						"Touch controls",
						"On a touch screen, **Arrange…** moves the sticks and buttons to suit your thumbs. Upright and sideways are kept apart.",
					],
					[
						"Action buttons",
						"**Icons**, the default, or **Text**, on a phone or a tablet. Hold an icon to see its name.",
					],
					["Action row", "**Separate** buttons, the default, or **Unified**, all in one bar."],
				],
			},
			{ t: "h", level: 2, text: "Graph Editor" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Grid",
						"**Dots**, the default, puts a dot at every point Shift-drag snaps to. **Lines** draws lines, with every fifth one heavier.",
					],
					[
						"Grid contrast",
						"**Auto**, the default, is Light, or Strong if your system asks for more contrast. **Light** is faint, **Standard** easier to see, and **Strong** easiest.",
					],
					[
						"Wire shape",
						"**Curved**, the default, **Rigid**, with right angles, or **Angular**, right angles with cut corners.",
					],
					[
						"Wires under nodes",
						"**Dashed**, the default, shows a wire faintly where a node covers it. **Hidden** leaves that stretch out.",
					],
					[
						"Node corners",
						"Rounded, the default, or square. Getters and reroutes keep their own shape.",
					],
					[
						"Long names",
						"**Shorten**, the default, cuts a long name short, with all of it in the tooltip. **Widen** makes the node wide enough.",
					],
					[
						"Shorten function tabs",
						"**None**, the default, keeps both names, as in `ƒ hide (Occupancy)`. **Function name** and **Script name** keep one. The tooltip has both.",
					],
					[
						"New nodes › Logic",
						"Whether a new And, Or, Not or comparison has brackets. **None** by default. The Inspector changes one already placed.",
					],
					["New nodes › Cast", "Whether a new Cast shows `::`, the default, or its name."],
					[
						"New nodes › Concatenate",
						"Whether a new Concatenate joins text **With ..**, the default, or **As** `{text}`, an interpolated string. **Concatenation Type** in the Inspector changes one already placed.",
					],
				],
			},
			{
				t: "note",
				kind: "info",
				text: "**These change how a graph looks, never what it compiles to.** What a new node starts as is kept with the node.",
			},
			{ t: "h", level: 2, text: "Place Editor" },
			{ t: "h", level: 3, text: "Editing" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Enable Place Editing",
						"Off by default. On, you can add, move, change and delete things in your place, with a backup made first. Off, a change you try asks to turn it on. See [Editing a place](editing-a-place).",
					],
					[
						"Number repeated names",
						"Off by default. On, something added or duplicated gets a number if its name is taken: Part, Part2, Part3.",
					],
					[
						"Ask before deleting",
						"Off by default. Undo brings back what you delete either way. Scripts linked to your project always ask.",
					],
					[
						"Step into Models",
						"Off by default: a long press{{ or an Alt-click}} selects the part. On, each one goes one Model deeper.{{ `Ctrl` + `Alt` + click (`Cmd` + `Option` on a Mac) always adds the part.}}",
					],
					[
						"Outline width",
						"**Thin**, **Medium**, the default, or **Thick**, around what is selected.",
					],
					[
						"Outline shape",
						"**Box**, the default, turns with what is selected. **World box** stays square to the world. **Shape** traces its edge.",
					],
					[
						"See outline through parts",
						"Off by default. On, the outline shows behind other parts.",
					],
					[
						"Fit All includes Terrain",
						"On by default: **Fit All**{{ (`Home`)}} frames the Terrain and its water with your parts. Off, your parts alone.",
					],
					[
						"Capture",
						"On by default. Take pictures and videos of your place, from the 3D view's bar.",
					],
					[
						"Share View",
						"Off by default, experimental, and in the installed Roswaal only. Other devices in your home network look at the open project. It is only ever your choice: Roswaal never turns it on, opens it or lets a device in by itself. See [Share View](place-in-3d#h-share-view).",
					],
					[
						"Trust for Share View",
						"Throws away your computer's part of what your devices trust, and says how to take it off each of them.",
					],
				],
			},
			{ t: "h", level: 3, text: "Gizmos" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Gizmo size",
						"0.1× to 10×, and 1× by default, for Move, Rotate, Scale and Pivot. Larger handles are easier to grab.",
					],
					[
						"Axis Ball Size",
						"75% to 250%, for the ball with X, Y and Z at the 3D view's top. 100% is the default with a mouse, and 150% on a touch screen.",
					],
					[
						"Keep Pivot on after Select",
						"Off by default: choosing Select turns **Edit Pivot** off. On, it carries on when you go back to Move or Rotate. Select never moves a pivot.",
					],
					[
						"Gizmo colours",
						"**Standard**, the default, **Red-green colour blind**, **Blue-yellow colour blind**, **High contrast** or **Custom**, for handles, outlines, axes and other marks over a place.",
					],
					[
						"Each colour",
						"The colours in use, beside a picture of what they colour. Press one to change it: that makes a **Custom** set, and each can be reset. **See it with** shows them as a colour-blind eye does. Two that are hard to tell apart are marked.",
					],
					[
						"Gizmo edges",
						"The thin line round handles, outlines and other marks: **Dark**, the default, **Light** or **None**. On Light, white and pale marks keep a dark edge, and so does High contrast. A white held handle has one on **None** too.",
					],
				],
			},
			{ t: "h", level: 3, text: "Drawing" },
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Drawing hand",
						"**Right**, the default, or **Left**. In Desk every tool stands at the other side, clear of it, and the view's ball at this one. On a tablet that is so in Scene and Table too.",
					],
				],
			},
			{ t: "h", level: 3, text: "Pencil Settings" },
			{
				t: "p",
				text: "Draw on the sheet at the top: every line on it changes as you change a setting. Your pen has its own settings, and your finger or mouse has others. **Pencil Settings…** in Sketch's and Shape's **Pen** opens this page.",
			},
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Pressure",
						"Press for darker in Sketch, and wider in Shape. **Soft** for a light hand, **Firm** for a heavy one. Off, every line is as strong as its pencil.",
					],
					[
						"Line Start",
						"How a sketch's line begins when you press before you move. **Tapered**, the default, is as light as your first touch. **As Pressed** is as strong as you press. If you are moving already, it always begins fine.",
					],
					["Lean", "How broad a pencil shades when you lay it down, 0 to 200%."],
					["Grain", "How much of the paper shows through a pencil's line."],
					[
						"Stabiliser",
						"Off, the default, 1 to 15, or S1 to S5. The line comes after your hand, and is evener for it. From S1 on, your hand pulls it on a string.",
					],
					[
						"Note Joining",
						"How near the end of a line in a note you can begin, to go on from it: Off, or 4 to 64 pixels, and 16 to begin with. A finger has half as much again. Letters stay where you write them.",
					],
				],
			},
			{
				t: "p",
				text: "**Stabiliser** is in Sketch too, under Size and Strength. As you draw, a ring at your hand and one at the line's end show how large each is, with a thread between them. Let go, and the line runs on to where your hand was. Clean shapes, Rub Out and Edit go by your hand itself.",
			},
			{ t: "h", level: 3, text: "Graphics" },
			{
				t: "p",
				text: "Lower choices are faster. Start with **Quality** and **Render scale**. The [Rendering panel](place-editor-rendering) has most of these too.",
			},
			{
				t: "p",
				text: "The **Memory** bar at the foot of the page shows what Roswaal holds in memory, split by what it is for. The list under it names each part, the largest first: press the bar to close or open it. Plain parts are the 3D view's, striped ones everything else. The line below says about how much the 3D view uses and how much memory there is in total, and with Roswaal running on your computer, how much is in use.",
			},
			{
				t: "p",
				text: "The amounts are Roswaal's own count, and most are close guesses. Your browser uses more for itself, which it doesn't tell a page.",
			},
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Quality",
						"**Automatic**, the default, chooses Level 1, 5, 10, 15 or 21. It starts at 5 on a phone or a computer with four threads or fewer, 10 on a tablet, 15 on a laptop's built-in GPU, and 21 on others. Once the place has loaded it keeps that for a minute, then goes by how fast your device draws. Each device remembers the level for each project, and opens it there the next time. If your device can hardly draw at all, it comes down sooner. **Level 1** to **21** set distance, shadows and effects together. **Level 22** to **25** add extra detail.",
					],
					[
						"Render scale",
						"**Native**, the default, uses every pixel your screen has. **Dynamic** lowers it when your device can't keep up, and is the default with 4 GB of memory or less and on Windows laptops with Arm processors. **50%** to **150%** fix it: lower is faster and softer.",
					],
					[
						"Frame rate limit",
						"**VSync**, the default, matches your screen. **Steady** drops to an even slower rate if your device can't keep up. **24** to **240** set a limit. **Unlimited** has none, and uses the most power.",
					],
					[
						"Antialiasing",
						"Smooths jagged edges. **FXAA** is fastest and softest, **SMAA** is sharper, and **MSAA** costs the most (4× only on WebGPU). **Still-frame TAA** smooths only once you stop moving. **Automatic**, the default, follows Quality: off below Level 10, FXAA to 12, then SMAA.",
					],
					[
						"Dynamic optimization",
						"Off by default. On, lights, sky light and bloom soften when your device can't keep up, and come back when there is room. Needs WebGPU.",
					],
					[
						"Lower resolution while moving",
						"Off by default. On, fast moves are softer, and sharp again once you slow down. Keeps tablets cooler. Needs WebGPU.",
					],
					[
						"Upscaling",
						"Off by default. Sharpens the picture when Render scale is below Native: **When still**, once you stop moving, or **Always**. Needs WebGPU.",
					],
					[
						"Post effects",
						"On by default. Off leaves out the place's own ColorCorrection and Blur.",
					],
					["Glass hides see-through parts", "On by default. Off, they show through it."],
					[
						"Roswaal objects",
						"On by default. Roswaal's own effects, such as SSREffect. Off, they show as Folders. See [Roswaal objects](roswaal-objects).",
					],
					[
						"Sketchbook effect",
						"On by default. Draws a place's SketchbookEffect. Needs Roswaal objects.",
					],
					[
						"Preview GlobalWind",
						"Off by default. Moves clouds and grass with Workspace.GlobalWind.",
					],
				],
			},
			{
				t: "p",
				text: "The rest are under **In Detail**, each group shut until you press it.",
			},
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Light grid",
						"Works lights out in blocks of **4**, **8**, **16** or **32 studs**. Faster with many lights, and sharper with smaller blocks. **Off** is sharpest, and slowest. **Automatic**, the default, is 4 studs where the place's LightingStyle is Soft, on a touch screen, and with 4 GB of memory or less. It is Off elsewhere, and from Level 23.",
					],
					[
						"Light detail",
						"**Full**, the default, **Half** or **Quarter**, for PointLights, SpotLights and SurfaceLights. Lower helps where many lights overlap. Only used when Light grid is Off.",
					],
					[
						"Ambient lighting",
						"How soft shade from the sky is worked out. **Grid** is much faster, and **Realtime** is sharper far away. **Automatic**, the default, is Grid on a touch screen or with 4 GB of memory or less, and Realtime elsewhere and from Level 24.",
					],
					[
						"Sky shade distance",
						"How far away roofs and rooms are shaded: **128** to **512 studs**, or **Unlimited**. Shorter is faster. **Automatic**, the default, is 512 studs, and Unlimited from Level 24.",
					],
					[
						"Sky shade detail",
						"**Full**, the default, **Half** or **Quarter**. Lower is faster and softer, and helps most on tablets. Needs WebGPU.",
					],
					[
						"Sun shadow detail",
						"**Full**, the default, is sharpest. **Half**, one of the slower choices, makes shadow edges a little softer. Needs WebGPU.",
					],
					[
						"Sun shadow sharpness",
						"**512** to **4,096**. Larger is sharper, and uses more memory: 4,096 uses about 192 MB. **Automatic**, the default, follows Quality: 512 to Level 9, 1,024 to 12, then 2,048, or 1,024 with 4 GB of memory or less.",
					],
					[
						"Shadow map precision",
						"**Half** uses half the memory for shadows, about 75 MB less. Shadows may shift slightly in very large places. **Automatic**, the default, is Half on a touch screen or with 4 GB of memory or less, and **Full** elsewhere. Changing it restarts the view.",
					],
					[
						"Reflection accuracy",
						"**Exact** follows the camera, and costs the most. A **32**, **64** or **128-stud grid** updates less often. **Automatic**, the default, is Exact on a computer and from Level 22, and 64 studs on a touch screen or with 4 GB of memory or less.",
					],
					[
						"Bloom detail",
						"For Neon's glow and BloomEffect. **Automatic**, the default, follows Quality. **Quarter** is a little softer than **Half**, and fastest. **Full** is one of the slower choices.",
					],
					[
						"Particle detail",
						"For particles and beams. **Full** is the default. **Half** is faster when smoke or sparks fill the screen, and **Automatic** uses it only then.",
					],
					[
						"Particle animation rate",
						"How smoothly effects move while the camera is still: **Full**, **Half**, **Third** or **Quarter**. Lower keeps tablets cooler. **Automatic**, the default, is Half on a touch screen, and Full on a computer.",
					],
					[
						"Texture detail",
						"**Full**, the default, **Half** or **Quarter**, for materials, Decals and Textures. Lower can be faster on weaker devices. It doesn't save memory. On WebGL2, materials only.",
					],
					[
						"Texture compression",
						"**Automatic**, the default, uses a quarter of the memory for Decals and Textures on devices that support it, such as Apple's. **Off** never compresses them. Needs WebGPU. Changing it restarts the view.",
					],
					[
						"Renderer",
						"**Automatic**, the default, uses **WebGPU** if your browser has it, or **WebGL2**. WebGPU is faster and draws more effects.",
					],
					[
						"Build every shader, Build shaders now",
						"**Build now** builds every quality level's shaders, so changing level waits for none. **Build every shader** does it by itself after an update. It is on by default with a mouse. On older tablets it makes loading much longer. WebGPU only.",
					],
					[
						"Depth path (test)",
						"For testing. Leave on **Automatic**, which times both ways on your device and keeps the faster. Needs WebGPU.",
					],
					[
						"Show slower choices",
						"Off by default. On, adds choices that ran slower on devices we tested: **Half** Sun shadow detail and **Full** Bloom detail. Each one says what it did. Yours may differ.",
					],
					[
						"Open a settings file, Save as a file",
						"These Graphics settings as a file, to keep or send, and from one: a test may ask for exact settings.",
					],
				],
			},
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Show places in 3D",
						"On by default. Off, the 3D view is not loaded, which saves memory. DataModel and Properties still work, and every setting is kept.",
					],
				],
			},
			{
				t: "p",
				text: "**Experimental** beside a setting marks what is new, and still changing.",
			},

			{ t: "h", level: 2, text: "Themes" },
			{
				t: "p",
				text:
					"**Make a Copy** on any theme opens the theme editor, over Roswaal itself: what you change, " +
					"you see. It is at the side on a computer and at the foot on a tablet; **⋯** in it moves it.",
			},
			{
				t: "ul",
				items: [
					"**Three Colours** is enough: **Ground**, **Text** and **Accent**. The others follow.",
					"**All Colours** has each. One you set yourself follows no more, until you press its arrow.",
					"The picker's dropper takes a colour from your place, where the 3D view is open.",
					"Under a colour stands how well it can be read. **Mend It** moves it as far as it must, and no farther.",
					"**Fonts** has one for the interface, one for nodes and one for code: four that come with Roswaal, and those on your device. One that is missing is said, with what is used instead.",
					"**Done** keeps it. **Cancel** puts everything back, after a reload too.",
				],
			},
			{
				t: "p",
				text:
					"Your themes are kept in this browser. **Export…** saves one as a file, and **Import a Theme…** " +
					"reads one: colours and names only, and what it cannot use is said. A theme names its fonts and never carries them.",
			},
			{ t: "h", level: 3, text: "Roswaal's own" },
			{
				t: "p",
				text:
					"One JSON file per scheme, in `themes/` at the repository root, naming every " +
					"colour the scheme sets.",
			},
			{
				t: "table",
				head: ["Scheme", "Credit", "Licence"],
				rows: BUILTIN_THEMES.filter((t) => !t.hidden)
					.sort((a, b) => a.order - b.order)
					.map((t) => [
						t.name,
						t.credit ?? "—",
						t.licence
							? `${t.licence.spdx}, in full under Settings → About`
							: "0BSD, with the repository",
					]),
			},
			{
				t: "h",
				level: 3,
				text: "Adding one",
			},
			{
				t: "p",
				text:
					"Copy the closest scheme, rename it after the slug of its new name, and edit. " +
					"Every field is required — there is deliberately no inheritance, because a " +
					"half-defined palette silently borrowing another one's colours is far harder " +
					"to debug than a missing-key error.",
			},
			{
				t: "code",
				lang: "json",
				text: JSON.stringify(
					{
						name: "My Theme",
						order: 7,
						dark: true,
						credit: "You",
						colors: { app: "#16181d", panel: "#1b1e24", "…": "…" },
						code: { keyword: "#c98fd0", string: "#8fce9b", "…": "…" },
					},
					null,
					2,
				),
			},
			{
				t: "p",
				text:
					"`npm run build:themes` compiles `themes/` into the bundle and refuses to " +
					"build a scheme that would not work. What it checks is worth knowing before " +
					"you hit it:",
			},
			{
				t: "ul",
				items: [
					"Every role is present, and every colour is a full `#rrggbb`. No short form, no names, no alpha.",
					"`dark` agrees with the actual brightness of `app`. It is not a description — every overlay is derived from it — so a scheme claiming `true` on a light ground would paint white onto white and make every hover state invisible.",
					"A node is distinguishable from the canvas it sits on.",
					"Body text clears 4.5:1 against both `app` and `panel`, and the quieter text roles clear their own lower bars.",
					"The accent clears 3:1 on `panel`: links and headings are written in it.",
					"Syntax colours are visible on the surface code is shown on. `comment` is held to a lower bar than the rest on purpose — every serious syntax theme mutes its comments, and that is the author's decision rather than a mistake to correct for them.",
				],
			},

			{ t: "h", level: 3, text: "What a theme sets" },
			{
				t: "table",
				head: ["Role", "What it colours"],
				rows: [
					...ROLES.map((r) => [`\`${r.role}\``, r.what]),
					...CODE_ROLES.map((r) => [`\`code.${r.role}\``, r.what]),
				],
			},

			{ t: "h", level: 3, text: "What it does not" },
			{
				t: "p",
				text:
					"**Node category colours and pin type colours are fixed.** Red is a boolean, " +
					"green is a number, gold is a vector — that mapping is most of what makes a " +
					"Roswaal graph readable at a glance, and a scheme " +
					"that moved it would be trading the one thing the colours are for against a " +
					"matter of taste. They live in `palette.ts` and stay there.",
			},
			{
				t: "p",
				text:
					"**Hover, the grid, the watermark and the node shadow are not authored " +
					"either.** They are overlays — a translucent white or black over whatever is " +
					"underneath — and an overlay is the one kind of token an author gets wrong " +
					"without seeing it, because the mistake is invisible on the surface they " +
					"happened to be looking at. They are computed from `dark` instead, so a " +
					"palette cannot ship a hover state that does not show.",
			},
			{
				t: "note",
				kind: "warn",
				text: "A data wire takes its pin's colour, not a theme's. Themes have no data-wire role.",
			},
		],
	};
}
