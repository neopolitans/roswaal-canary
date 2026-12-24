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
				text:
					"There are two kinds of setting and they behave differently, which is worth " +
					"getting straight before changing either. **Project settings** are " +
					"`roswaal.json`: committed, shared by everyone working on the repository, and " +
					"they change what the compiler does. **Preferences** are yours — stored in " +
					"your browser, never written to the project, and invisible to everybody else.",
			},
			{
				t: "note",
				kind: "info",
				text:
					"Both are edited from **Settings**, which lists its pages under where they are kept, " +
					"so a personal colour scheme stays out of pull requests.",
			},
			{
				t: "table",
				head: ["Page", "Kept in", "What is on it"],
				rows: [
					[
						"**Compiling**",
						"`roswaal.json`",
						"Where graphs and Luau live, how a graph compiles, indentation, where Wally's packages are kept synced, scripts with children, naming, Live Sync, and newer Luau syntax",
					],
					["**Node packs**", "`roswaal.json`", "The directories scanned for node packs"],
					[
						"**Roblox account**",
						"This computer, or this browser on the website",
						"Sign in with Roblox, for what Roswaal fetches from Roblox: today the meshes and images the Place Editor draws, kept in the project with `roswaal serve` or in this browser on the website",
					],
					["**Canvas**", "This browser", "The grid, wires, node corners, and what scrolling does"],
					[
						"**Nodes**",
						"This browser",
						"Long names, class icons on nodes, and what a new logic, cast or concatenate node starts as",
					],
					[
						"**Workspace**",
						"This browser",
						"New Layout, on by default: off is the Legacy Layout. Writing a graph, the Variables panel, function tabs, the action row, and what opens first",
					],
					[
						"**Editing places**",
						"This browser",
						"Changing a place: Enable Place Editing, Number repeated names, Ask before deleting and Fast Export; and, while the Place Editor extension is on, the selection outline, Outline Mode, Hidden edges, Alt-click, Gizmo size and, on a touch screen, Touch controls",
					],
					["**Themes**", "This browser", "The colour scheme"],
					["**Docs**", "This browser", "The docs' font and the size of their pictures"],
					[
						"**Place Editor**, under Extensions",
						"This browser",
						"An extension: its version, its switch, what it adds and its release notes. Its pages are listed under it while it is on",
					],
					[
						"**Graphics**",
						"This browser",
						"Under Place Editor. How a place is drawn in 3D: the renderer, Glass and post effects, the shaders, and what Sign in with Roblox downloaded into the project",
					],
					[
						"**Benchmark**",
						"This browser",
						"Under Place Editor. Roswaal Benchmark 5 at the view's settings, every quality level, a switch on and off or each render scale; Smoothness, the frames that reach the screen; two results files compared; and a settings profile, the Graphics settings as a file, exported or imported",
					],
				],
			},
			{
				t: "p",
				text:
					"**Search settings**, at the top of the list, finds a setting on any page by its name " +
					"or by what it does; Esc clears it, and Esc again closes Settings. Node Design has no " +
					"project to change, so its Settings has no project pages; the docs' has only Themes " +
					"and Docs, and says the rest is in the editor.",
			},

			{ t: "h", level: 2, text: "Project settings" },
			{
				t: "p",
				text:
					"Written to `roswaal.json` in the project root. `roswaal init` writes the " +
					"defaults out; every one of them is optional in a hand-written file.",
			},
			{
				t: "table",
				head: ["Key", "Default", "What it does"],
				rows: [
					[
						"`target`",
						`\`${defaults.target}\``,
						"Which flavour of Luau new graphs compile for. `lune` is **experimental**, and not yet tested by an experienced Lune developer; it drops the Roblox globals and nodes.",
					],
					[
						"`sourceDir`",
						`\`${defaults.sourceDir}\``,
						"Where `.nodescript` and `.nodemap` files are read from.",
					],
					[
						"`outDir`",
						`\`${defaults.outDir}\``,
						"Where generated `.luau` is written. This is the directory Rojo syncs.",
					],
					[
						"`compileMode`",
						`\`${defaults.compileMode}\``,
						"`hot` recompiles a graph every time it is written, which is every edit; `manual` waits to be asked. The editor shows these as **Dynamic** and **Manual** — the stored name is `hot` for the sake of every `roswaal.json` already written.",
					],
					[
						"`nodePaths`",
						`\`${JSON.stringify(defaults.nodePaths)}\``,
						"Directories scanned for `.nodedef.json` node packs.",
					],
					[
						"`format`",
						`\`${defaults.format}\``,
						"Run stylua over generated files when it is on PATH. When it is not, the file is written unformatted rather than not written.",
					],
					[
						"`comments`",
						"`true`",
						"Write each comment's header into the generated Luau, above the code of the nodes it is drawn around. A header of one line is written `-- like this`, one of several as a `--[[ ]]` block. Off keeps them in the editor, which is what other visual scripting tools do — see [Coming from Blueprints](coming-from-blueprints) if that is the habit you have.",
					],
					[
						"`castsByHierarchy`",
						"`false`",
						"An Implicit Cast inside an **Is A** branch is always left out when the branch proved exactly its classes. On, it is also left out when the branch proved a class derived from the one it casts to — **Is A** `Part` covering a cast to `BasePart`.",
					],
					[
						"`conditionalBindings`",
						"`true`",
						"**Settings › Compiling**, under Luau syntax. On, a Branch or While Loop with Bind on writes `if local`, `elseif local` and `while local`, which Roblox released on 2 December 2026. Off, Bind writes plain Luau: the value in a local, then the test. StyLua formats `while local` from 2.7.0.",
					],
					[
						"`naming`",
						"unset",
						"**Settings › Compiling › Naming conventions**. The case each kind of name takes as you enter it: `constants`, `services`, `modules`, `variables`, `functions`, `parameters` and `loopVariables`, each `asTyped` (the default), `PascalCase`, `camelCase`, `snake_case` or `SCREAMING_SNAKE_CASE`. `parameters` and `loopVariables` follow `variables` unless set. `flowConstants: true` names a const local in a flow as a constant. Names already in a graph stay as they are. A name that would clash with another, or become a Luau keyword, is refused.",
					],
					[
						"`indentStyle`",
						`\`${defaults.indentStyle}\``,
						"What one level of indentation is in the generated Luau: `tab`, or `space`. Handed to stylua as well when `format` is on, so this decides rather than whatever `stylua.toml` says.",
					],
					[
						"`indentWidth`",
						`\`${defaults.indentWidth}\``,
						"How many spaces one level is, when `indentStyle` is `space`. Ignored otherwise, except that stylua is told it so a tab still counts the right amount against its column limit.",
					],
					[
						"`rojoProject`",
						"unset",
						"No longer read. An older `roswaal.json` may carry it, and it still loads. The Rojo project file is written by a node map, at the map's own **Output** — `default.project.json` unless it says otherwise — and only over a file Roswaal wrote, or one you hand over with force.",
					],
					[
						"`place`",
						"unset",
						"The project's place file, set by `roswaal import`. Unset, a `.rbxl` or `.rbxlx` in the project root, `place.rbxl` first.",
					],
					[
						"`schemaVersion`",
						"set for you",
						"Which schema the file was written against. `migrate.ts` reads it.",
					],
					[
						"`savedWith`",
						"set for you",
						"The newest Roswaal that has saved the project. Another version asks before opening it.",
					],
				],
			},

			{ t: "h", level: 2, text: "Preferences" },
			{
				t: "p",
				text:
					"Stored in this browser under one key, and nowhere else. They do not follow " +
					"you to another machine, which is the right thing to give up: the " +
					"alternative is a per-developer file in a shared checkout.",
			},
			{
				t: "table",
				head: ["Preference", "What it does"],
				rows: [
					[
						"Theme",
						"The colour scheme, or **Follow the system** — which is the absence of a theme rather than a scheme of its own, so the app keeps changing with your OS.",
					],
					[
						"Wires",
						"**Curved** is a bezier out of each pin, and the default. **Rigid** turns at right angles only. **Angular** leaves the pin level, takes one straight run to the other end, and arrives level — a diagonal rather than a cut corner. Where the input is *behind* the output there is no straight line to take, so angular borrows rigid's lane out and back, with its corners cut.",
					],
					[
						"Wires under nodes",
						"**Dashed**, the default, draws a wire that passes under a node faint and dashed across it, so you can follow it. **Hidden** leaves that stretch out. Either way the wire stops short of the node's edges, so it never looks wired to a pin it passes.",
					],
					[
						"Node corners",
						"Rounded or square. Capsule getters and reroute knots keep their shapes either way — a pill and a circle are what say *this is a value* and *this is a bend in the wire*, and neither has a title to say it instead.",
					],
					[
						"Grid",
						"The pattern behind a graph, on the canvas, in Node Design and on the start page. **Dots**, the default, puts a dot at every point Shift-drag snaps a node to, and leaves the nodes and wires the strongest thing on the canvas. **Lines** rules the canvas as Roswaal did before 0.150.0, every fifth line heavier, for anyone who lines nodes up by eye. Zoomed far out either keeps only every fifth.",
					],
					[
						"Grid contrast",
						"How strongly the grid draws. **Auto**, the default, is light, and strong when your system asks for more contrast. **Light** is faint, there when you look for it; **Standard** is easier to see on a bright screen; **Strong** is clearly visible, with larger dots, for low vision or a washed-out display. The grid only decorates: nothing about a graph is shown by it alone.",
					],
					[
						"Flip trackpad sideways, Flip trackpad up and down",
						"Off by default. On, two fingers on a trackpad turn the 3D view the other way, sideways or up and down. Shift's pan, the speed and zooming are unchanged.",
					],
					[
						"Long names",
						"**Truncate** cuts a header too long for its node short, with the whole of it in the tooltip — what nodes have always done. **Widen** draws the node wide enough for its header instead. It is the one of these looks that moves *pins*, so the wire router and the pictures on these pages are computed from the same width: a node and its own picture are never two different sizes.",
					],
					[
						"New concatenate nodes",
						"What a new **Concatenate** writes: a **join** with `..`, or an **interpolated string**, where a part typed into the node is text and a part wired in is a hole in braces. The same string either way, and both are Luau, so the choice is about how the line reads. Stored **on the node**, as the brackets are — this only decides what one you drop today starts as, and **Concatenation Type** in the Inspector changes any of them.",
					],
					[
						"New logic nodes",
						"Whether a new **And**, **Or**, **Not**, comparison or arithmetic pill starts out bracketing its expression. Only the starting point: whether a node brackets is stored **on the node**, so it travels with the graph and reads the same on everybody's machine. Precedence is handled either way — this is about how the line reads, never about what it means. The casts are pills too and are not offered it: `(value :: T)` brackets itself already.",
					],
					[
						"Column buttons",
						"The Project and Inspector buttons in the top bar. **Hidden** by default: **Left column** and **Right column** are in the Panels menu either way. On a tablet they open the columns' drawers, and Hidden holds there too. A phone keeps its own at the ends of the bottom bar.",
					],
					[
						"Shorten function tabs",
						"What a function's tab says. **None** keeps `ƒ hide (Occupancy)`; **Function name** and **Script name** keep one of the two. The tooltip has both.",
					],
					[
						"Menu row height",
						"How tall each entry is in every menu, the 3D view's, DataModel's and Project's among them. 28 to 56 pixels, in steps of 4. Until it is set, 44 on a touch screen and 28 with a mouse.",
					],
					[
						"Class icons",
						"Every engine class and Roblox datatype has an icon in the colour of its purpose, in the type picker and the DataModel panel. **Filled**, the default, or **Outline**.",
					],
					[
						"Class icons on nodes",
						"A node that names a class shows its icon in the header, in the header's text colour: Get Service and Service Function show the service, New Instance and the Find Firsts the class. A class read off a wire shows none. **Shown** by default. A wide node keeps the icon's room either way, so turning it off moves no pin.",
					],
					[
						"Class icons in class pickers",
						"A node's class picker shows the class's icon before its name, in its purpose's colour. **Hidden** by default, as it shortens the name.",
					],
					[
						"Group classes",
						"How a list of classes is headed. **By purpose**, the default, puts every sound class together and every interface class together. **By family** puts each under its ancestor just below `Instance`, as before 0.221.0.",
					],
					[
						"Write a graph",
						"How long after your last edit a graph is written. A delay, not a switch — there is no unsaved copy of a graph, so switching it off would give you a document that quietly stops matching itself rather than a buffer.",
					],
					[
						"Exporting",
						"What the Export menu starts with: zip or place, compile first, Modify RBXL, and the place's format. Kept in `roswaal.json`.",
					],
					[
						"Enable Place Editing",
						"Off by default. On, **Properties** changes values in the place file and **DataModel** adds, moves and deletes instances, after a backup. Off, a change you try asks to turn it on. See Places and Rojo.",
					],
					[
						"Fast Export",
						"Off by default. Save and Export read a binary place whole and check it matches the place shown before writing it. On, they check only that the file is whole: faster on a large place, but a fault in Roswaal could reach your file unnoticed. Each edit is still checked as it is made. An XML place is always read whole.",
					],
					[
						"Ask before deleting",
						"Off by default: deleting instances, from DataModel, the 3D view's menu or the Delete key, takes them at once, as one step to undo. On, it asks first. Instances whose scripts are linked to project files always ask, as those links are the project's.",
					],
					[
						"Number repeated names",
						"Off by default. On, an instance made with **Add Child…** or **Duplicate** whose name a sibling already has gets the lowest free number at the end, from 2: Part, Part2, Part3. A name ending in a number carries on from it. Nothing already in the place is renamed, and a name you type is kept as typed.",
					],
					[
						"Show Negative-Impact Settings",
						"Off by default. Choices that made frames slower on the devices Roswaal was tested on are hidden unless this is on: **Half** Sun shadow resolution and **Full** Bloom resolution. Shown, each is marked with a warning saying what it did. A choice already made stays shown.",
					],
					[
						"Renderer",
						"What draws the place in 3D: **Automatic**, WebGPU where the browser has it and WebGL2 where it does not; **WebGPU**, falling back to WebGL2 where there is none; or **WebGL2**. The place's Properties has it too.",
					],
					[
						"Quality",
						"As Studio's quality levels: **Automatic**, the default, or **Level 1** to **Level 21**; or **Level 22** to **Level 25**, past Studio's, each adding one of Roswaal's own: realtime reflections, realtime light objects, realtime ambient lighting, then Roswaal's fixes. A level sets how far parts are drawn, how far the sun's shadows reach, which effects are on, and the render scale and antialiasing where those are Automatic. Automatic starts from the device (a phone at 5, a computer with four threads or fewer at 6, a tablet at 10, a laptop's built-in GPU at 15, other computers at 21) and moves a level down or up with how fast frames are drawn, four levels down at once when frames take over a tenth of a second, never past 21. The Rendering panel has it too.",
					],
					[
						"Frame rate",
						"The most the 3D view is drawn a second while it moves: 24 to 240, **VSync** to match the display, the default, **Steady**, VSync at half or a third of the display's rate while frames cannot keep up, or **Unlimited**. It is drawn only when something changes either way. The place's Properties has it too.",
					],
					[
						"Render scale",
						"How many pixels the place is drawn at, across and down, as a share of the page's own, whatever the quality level: **Dynamic**, fewer pixels while frames do not fit the display and more once they fit, from Native down to half of it (40% on a computer with 4 GB of memory or less and on a Windows laptop on Arm, where it is the default), a still view gathered back up to Native on WebGPU; **Native**, the default, every pixel the screen has, with what that comes to on your screen beside it (200% on a Retina screen, 100% on an ordinary one; browser zoom counts too); or **150%**, **100%**, **75%** or **50%**. A share past the screen's own pixels draws Native, and says so. Fewer is faster where filling pixels is the cost, as it is on a tablet.",
					],
					[
						"Shaders",
						"The browser keeps the shaders it builds, so only the first start after an update that changes them is slower; the view says so while it starts. **Build now** builds every quality level's shaders for the open place, so changing level, or Automatic doing so, waits for none. **Build every shader** builds the shaders for every switch at start, and every quality level's in the background after an update: on by default with a mouse. Off, as on a touch screen, each is built when first needed; on, older tablets take much longer to load. WebGPU only.",
					],
					[
						"Upscaling",
						"Where the render scale draws fewer pixels than the screen has, the view brings them up itself rather than the browser stretching them. **Off**, the default; **When still**: once the view stops moving, 16 frames drawn a fraction of a pixel apart are gathered into the screen's own pixels, about the detail Native draws, at the render scale's cost, and a moving view is stretched; or **Always**, which sharpens moving frames as well. WebGPU only; WebGL2 stretches as before.",
					],
					[
						"Lower resolution while moving",
						"Off by default. On, while the camera turns or zooms fast, the place is drawn at 70% of the render scale across, half the pixels, and brought up to the screen; it is drawn in full again once the camera slows. Saves GPU time and heat where the pixels are the cost, as on a tablet. Profiles and benchmarks draw in full, except their moving rows while it is on, which say how many frames were lowered. WebGPU. The Rendering panel has it too.",
					],
					[
						"Light objects resolution",
						"How many pixels the light of PointLights, SpotLights and SurfaceLights is worked out at: **Full**, the default, **Half** or **Quarter**. Fewer pixels pay where many lights reach the same pixels; **Dynamic optimization** takes it to half, then a quarter, while frames do not fit. Above 100% render scale, Half works it out at no fewer pixels than the screen has points, so surfaces stay sharp. Only with **Light object grid** Off: the grid is read at every pixel whatever this is set to. WebGPU and WebGL2.",
					],
					[
						"Light object grid",
						"Light objects worked out once into grids round the camera, of cells **4**, **8**, **16** or **32 studs** and each further one's cells twice the last's, again only when the lights change or the camera moves on, rather than by each pixel each frame. There are three grids, and more up to 64-stud cells, so 4-stud cells reach about 1,024 studs each way. The farthest take a few seconds to fill after a light kind is switched or the camera jumps. Each pixel blends the cells round it and turns the light to its own face, so edges stay sharp; the light's fall softens to the cells' size, and it costs the same however many lights there are. **Automatic**, the default, follows the place's LightingStyle: **Soft**, 4-stud cells with the light flat, a face lit whichever way it turns, as Studio draws it; **Realistic**, every pixel works out its own. On a touch screen, Automatic is **4-stud** cells for either, which a tablet keeps up with at Native with Ambient lighting on Grid. From quality Level 23, Automatic is Off on every screen. **Off** has every pixel work out its own. WebGPU, and WebGL2 where it draws to float textures.",
					],
					[
						"Ambient lighting",
						"How much of the sky each surface sees: OutdoorAmbient and the sky's light reach what the sky does, and rooms closed from it get Ambient alone. **Grid** reads it from the lighting cells, 4 studs a side round the camera, as Studio holds its own, then from cells 16 studs a side out to 768 studs, and past those four of the sky's maps a tap each: far fewer reads a pixel, the saving largest on a tablet at Native. **Realtime** works it out at every pixel from eight of the sky's maps, sharper past the cells. **Automatic**, the default, is Grid on a touch screen and Realtime elsewhere, and Realtime everywhere from quality Level 24.",
					],
					[
						"Sky light reach",
						"How far from the camera each surface looks up how much of the sky it sees: **128**, **192**, **256** or **512 studs**, or **Unlimited**. Past it, surfaces are lit as under open sky, eased in over a quarter more, so no edge shows. Outdoors it looks the same, as in Studio, where the sky's shade shows under roofs and in rooms; on a tablet it saves most of Ambient lighting's cost. **Automatic**, the default, is 512 studs, as far as Studio's, and Unlimited from quality Level 24. WebGPU and WebGL2.",
					],
					[
						"Sky light resolution",
						"How many pixels the sky's light and shadow, Ambient lighting's work, are worked out at. **Full**, the default, is every pixel; **Half** or **Quarter** works it out at fewer, in the same pass as Light objects resolution's, and reads it back where each pixel's distance agrees. It saves most on a tablet at a high render scale. WebGPU.",
					],
					[
						"Sun shadow resolution",
						"How many pixels the sun's shadow is worked out at. **Full**, the default, looks it up at every pixel, as Studio draws it; **Half** works it out at a quarter of the pixels, in the same pass as Light objects and Sky light resolution's, and reads it back where each pixel's distance and facing agree: a shadow's edge a little softer. WebGPU.",
					],
					[
						"Shadow map precision",
						"How finely the sun's shadow maps, and the sky's that Ambient lighting reads, hold depth; not the skybox, which is drawn as ever. **Full** is 32 bits a texel; **Half** is 16, half their memory (about 105 MB to 52 for the sky's, 48 MB to 24 for the sun's), with shadows that may shift a little in a very large place. **Automatic**, the default, is Half on a touch screen or a device with 4 GB of memory or less, and Full elsewhere. Changing it starts the view again. WebGPU.",
					],
					[
						"Bloom resolution",
						"How many pixels Neon's glow and the place's BloomEffect are worked out at. **Automatic**, the default, is the quality level's: half the pixels at Level 12 and below, and a quarter where the view has more pixels than the screen has points. **Full**, **Half** or **Quarter** set it; fewer pixels are a little softer.",
					],
					[
						"Depth of field",
						"A place's DepthOfFieldEffect blurs what is outside its focus, the sky too, as in Studio. On at every level; the Rendering panel's **Depth of field** switch turns it off. WebGPU.",
					],
					[
						"Shadow map size",
						"How many texels a side the maps the sun's shadows are drawn into have. **Automatic**, the default, is the quality level's: 512 to Level 9, 1,024 to 12, then 2,048. **512** to **4,096** set it: bigger is sharper and costs time and memory, 64 MB a map at 4,096.",
					],
					[
						"Particle animation rate",
						"How often moving particles and beams are drawn while the camera is still: every display frame (**Full**), or one in two, three or four (**Half**, **Third**, **Quarter**). Each of those frames draws the whole place, so fewer let a tablet rest between them and stay cool; moving the camera draws at full rate at once. **Automatic**, the default, is Half on a touch screen and Full on a computer.",
					],
					[
						"Particle resolution",
						"Pixels particles and beams are drawn at. **Half** draws them at half the pixels across and down, a quarter as many, into a layer laid over the place, smoothed: smoke and sparks that cover much of the view cost far less, and their edges against the parts in front soften a little. **Automatic** draws them at half size only while they cover much of the screen. **Full** is the default. On WebGL2, not with MSAA, nor where the place has no Neon glow, bloom or post effects.",
					],
					[
						"Surface reflection accuracy",
						"How closely reflections follow the camera. **Exact** draws the place round the camera again each 8 studs it moves, a cost while it moves; a **32**, **64** or **128-stud grid** draws one the first time the camera enters each cell, keeps the last eight and reads the one for where the camera is, which costs nothing once drawn and is less exact. **Automatic**, the default, is Exact on a computer and a 64-stud grid on a touch screen, and Exact everywhere from quality Level 22.",
					],
					[
						"Texture resolution",
						"The detail the material textures are read at. **Full**, the default, is their own size; **Half** and **Quarter** read their smaller copies, which a GPU short of memory bandwidth reads faster. On WebGPU, Decals and Textures too.",
					],
					[
						"Dynamic optimization",
						"Off by default. On, while frames do not fit the display, the view takes savings whatever the quality level, the least visible first: light objects at half the pixels, the sky's light at half, bloom at half and then a quarter, light objects at a quarter. It gives them back, the last first, once frames fit with room. With Render scale **Dynamic**, the savings go first. WebGPU. The Rendering panel offers it too, with Frame rate, Render scale, Upscaling and Renderer.",
					],
					[
						"Antialiasing",
						"Smooths parts' edges. **Automatic**, the default, is the quality level's: off below Level 10, FXAA to 12, then SMAA; no level multisamples, so MSAA is chosen here. Or **Off**; **FXAA** or **SMAA**, a pass over the finished frame, cheap on a tablet; **MSAA 2×**, **4×** or **8×**, samples a pixel, as far as the renderer goes (WebGPU has 4× only); or **Still-frame TAA**, which averages 16 frames a fraction of a pixel apart once the view is still. The Rendering panel has it too. The view is made again when it changes.",
					],
					[
						"Selection outline",
						"How wide the outline round what is picked is drawn: **Thin**, **Medium** or **Thick**.",
					],
					[
						"Outline Mode",
						"What the outline is drawn round. **Axis-Aligned Bounds Box**, the default, is a box on the picked thing's own axes: a part's sides, a model's pivot. **World Aligned Bounds Box** is a box square to the world. **Outline Silhouette** follows the picked parts' own shape on the screen, a model's outer edge only, and draws them once more while something is picked.",
					],
					[
						"Hidden edges",
						"Off by default: parts in front hide the outline. On, it shows through them, as Studio's does.",
					],
					[
						"Alt-click",
						"Off by default: `Alt` + click picks the part, as in Studio. On, each `Alt` + click, or long press, picks one Model further in, down to the part. `Ctrl` + `Alt` + click, `Cmd` + `Alt` on a Mac, adds the part itself either way.",
					],
					[
						"Gizmo size",
						"How large the Move, Rotate, Scale and Pivot handles are drawn, on a slider from 0.1× to 10× in tenths; 1× by default. A press takes a handle from further off as they grow; a finger never from less than 44 pixels across.",
					],
					[
						"Glass",
						"On by default. See-through Glass hides the see-through parts behind it, as Studio's does, and places are often built around that. Off, they show through it.",
					],
					[
						"Show last project on startup",
						"Off by default: Roswaal starts at the projects gallery, your projects first. On, it reopens the last one.",
					],
					[
						"Open a project on",
						"What a project opens on, when no tabs of it are put back. **Automatic**, the default: its place in the 3D view if it has a place and no graphs, otherwise its graphs. **The place, when there is one**: its place whenever it has one. **Its graphs**: its graphs, as before.",
					],
					[
						"Docs font",
						"The face the docs are read in: **System**, **Serif**, **Wide** or **Monospace**. Code keeps its own.",
					],
					[
						"Preview size",
						"How large node and graph pictures are drawn in the docs, from 50% to 300%. A graph bigger than its frame can be dragged around.",
					],
				],
			},

			{
				t: "note",
				kind: "info",
				text: "**Wires, node corners and the grid change how a graph looks, never what it compiles to.**",
			},

			{ t: "h", level: 2, text: "Experimental" },
			{
				t: "p",
				text:
					"New in Roswaal, and still changing. A switch moves to its own page once it is " +
					"settled. Kept in the browser, as preferences are.",
			},
			{
				t: "table",
				head: ["Setting", "What it does"],
				rows: [
					[
						"Roswaal objects",
						"On by default. Roswaal's own effects in a place, such as SSREffect, are shown by their class, added and drawn. Off, each shows as the Folder it is. See [Roswaal objects](roswaal-objects).",
					],
					[
						"Sketchbook effect",
						"On by default. A SketchbookEffect in a place is drawn in the 3D view. Needs Roswaal objects on.",
					],
					[
						"Capture",
						"On by default. A Capture button in the 3D view's bar takes a screenshot or a video of the place, without the editor's marks.",
					],
					[
						"Preview GlobalWind",
						"Off by default. Clouds drift and grass sways with Workspace.GlobalWind, as in a running experience.",
					],
				],
			},

			{ t: "h", level: 2, text: "Themes" },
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
							? `${t.licence.spdx}, in full under Settings → Licences`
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
