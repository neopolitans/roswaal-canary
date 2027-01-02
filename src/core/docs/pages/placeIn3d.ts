/**
 * The Place Editor's pages of the documentation: what draws the
 * place in 3D. `buildSite` gathers them into a section of their own.
 *
 * One page per task rather than one page of everything: what it is, moving
 * round and picking, editing, what it draws, and one page for each of its
 * three panels. Editing the DataModel is on *Editing a place*.
 */

import type { DocPage } from "../site.js";

/** The section's first page: what the Place Editor is, and the way to its other pages. */
export function placeIn3dPage(): DocPage {
	return {
		slug: "place-in-3d",
		narrow: true,
		title: "The Place Editor",
		summary: "Your place drawn in 3D, in a tab of its own.",
		blocks: [
			{
				t: "p",
				text:
					"The **Place Editor** draws the place in 3D, in a tab of its own. " +
					"Browsing and editing the place's instances is on " +
					"[Editing a place](editing-a-place).",
			},
			{ t: "h", level: 2, text: "Opening the place" },
			{
				t: "p",
				text:
					"Open the place from **Files**, or with its row at the top of **DataModel**. Workspace opens in its own tab, lit by the place's Lighting and Atmosphere, with the place's saved camera drawn in yellow. While it is in front, only DataModel and Properties show, and " +
					"Properties describes the place until you pick something.",
			},
			{ t: "h", level: 2, text: "In this section" },
			{
				t: "table",
				head: ["Page", "Covers"],
				rows: [
					[
						"[Moving and picking](place-editor-moving)",
						"The camera, picking, and the keys for both",
					],
					[
						"[Editing in 3D](place-editor-editing)",
						"Moving, turning and setting down parts, snaps, saving",
					],
					[
						"[Sketch and Shape](sketch-and-shape)",
						"Notes and drawings in your place, and ropes, fences, cloth and water made by drawing",
					],
					[
						"[What it draws](place-editor-drawing)",
						"Materials, assets, lights, shadows and effects",
					],
					[
						"[The Rendering panel](place-editor-rendering)",
						"How the view is drawn, and views of what it costs",
					],
					[
						"[The Profiler panel](place-editor-performance)",
						"Frame times and the last frame's counts",
					],
					[
						"[The Mesh Debug panel](place-editor-mesh-debug)",
						"The meshes that cost the most to draw",
					],
				],
			},
			{ t: "h", level: 2, text: "Capturing your place" },
			{
				t: "note",
				kind: "info",
				text: "Capture is on by default. **Settings › Place Editor › Editing › Capture** turns it off.",
			},
			{
				t: "p",
				text:
					"**Capture** in the bar takes a screenshot or a video of the place as the view draws " +
					"it, effects and all. The selection, handles, pivot and gizmos are left out.",
			},
			{
				t: "table",
				head: ["To", "Do"],
				rows: [
					[
						"Save a picture",
						"**Screenshot › Save image**: the view's size, 2×, 4K, or **Custom**, as PNG or JPEG",
					],
					[
						"Type a size without stretching",
						"**Custom** with **Keep shape** on: the other side follows the view's shape",
					],
					["Copy a picture", "**Copy**, where the browser allows it: always a PNG"],
					[
						"Record a video",
						"**Video › Start recording**: the view's size or 720p to 4K, as MP4 or WebM, at the " +
							"view's rate or 24, 30 or 60 frames a second, at Standard, High or Max quality",
					],
					["Stop and save a video", "**Stop and save** on the badge, or **Stop** in the bar"],
					["Cancel a countdown", "**Cancel**, or Escape"],
				],
			},
			{
				t: "p",
				text:
					"A screenshot waits for the view to settle first. A video is drawn at its own size " +
					"while it records: the view keeps its size, with bars where the shapes differ. The " +
					"menu says what the browser records, and a rate above the display's becomes the " +
					"display's. Files are named for the place and the time.",
			},
			{
				t: "table",
				head: ["Video setting", "What it does"],
				rows: [
					[
						"**Format › Automatic**",
						"MP4 with H.264, in hardware where the device has it; otherwise what the browser records best, often WebM",
					],
					[
						"**Format › MP4** or **WebM**",
						"That file type. Only the types this browser records are shown",
					],
					["**Frame rate › Match view**", "Every frame the view draws, up to 60 a second"],
					[
						"**Frame rate › 24**, **30** or **60**",
						"That many frames a second, or the display's rate if lower",
					],
					["**Quality › Automatic**", "High, or Standard where the device encodes in software"],
					[
						"**Quality › Standard**, **High** or **Max**",
						"Fewer or more bits for each frame: a smaller or sharper file",
					],
				],
			},
			{
				t: "note",
				kind: "info",
				text: "A larger size needs more GPU memory: if one fails, try a smaller. Video sizes other than the view's need the WebGPU renderer.",
			},
			{ t: "h", level: 2, text: "Share View" },
			{
				t: "p",
				text:
					"Experimental, and in the installed Roswaal only. Tablets, phones and other computers in " +
					"your home network look at the open place from cameras of their own, and draw in its " +
					"sketch where you let them. Turn it on in **Settings › Place Editor › Editing › Share " +
					"View**.",
			},
			{
				t: "p",
				text:
					"**It is only ever your choice.** It is off, and Roswaal never turns it on, opens it or lets " +
					"a device in by itself. No project, update or imported file can. It closes with its own " +
					"window, and as Roswaal's window is closed or loaded again, and stays closed until you open " +
					"it again. A device from before is then let in anew.",
			},
			{
				t: "ol",
				items: [
					"Choose **Share View** in Roswaal's menu, then **Open Share View**. Windows may ask whether it may be reached from the network: without a yes no device gets in. Installed with npm it asks about **Node.js**, and a yes then holds for every Node program on your computer, also after Share View is closed. To take it back: Windows Security, Firewall & network protection, Allow an app through firewall.",
					"A new device first has to trust your computer, once: **New Device? Trust First**. Going past the browser's warning only opens a page with the steps, five on an iPad. Begin with its large button, compare the fingerprint before you install, and do not miss the switch in step 4.",
					"Scan the code with the device. It shows four digits.",
					"Press **Let In** beside the same digits, so that you let in the right device.",
					"**Let It Draw** lets it draw in Sketch. What a device rubs out, Undo on that device brings back, and not Undo in the editor.",
				],
			},
			{
				t: "ul",
				items: [
					"**What it opens.** While Share View's window is open, your computer answers in your home network, over https. Devices see the place, its sketch and what is picked. They cannot change the place, open other files or see scripts' source. Nothing goes to the internet.",
					"**How to close it.** Close its window, or press **Close Share View**. Opening another project closes it too, and so does switching it off in Settings. **Remove** lets one device go.",
					"**What goes on.** Share View's own window may be loaded again within five seconds, and a device may sleep for up to half an hour: both come back without a press.",
					"**Not Secure in the address bar** means that the device does not trust the computer yet. Share View works all the same, but somebody else in your network could then pretend to be your computer. Go through the steps again.",
					"**Where it works.** Up to six devices, in the same network as the computer. A guest network usually keeps devices apart.",
					"**Taking the trust back.** **Forget Trust…** throws away your computer's part. Each device still trusts it until you take it off there: Share View says how.",
				],
			},
			{ t: "h", level: 3, text: "In a studio or an office" },
			{
				t: "p",
				text: "For whoever looks after the network:",
			},
			{
				t: "ul",
				items: [
					"It answers with https on TCP port 4481, or the next free one up to 4485, on one private address of that computer, and only while its window is open.",
					"It is that one person's own door to their computer, and no shared server.",
					"A security scan finds one https port with a certificate the computer made for itself, called *Roswaal Share View*. It may go on knocking: that disturbs nobody.",
					"Nothing of it goes to the internet, or comes from there.",
					"To keep it off, block those ports for the computers, or say no as Windows asks.",
					"Everybody in that network can see that the door is there, and nothing behind it. For guests, a guest network of its own is the better place.",
				],
			},
			{ t: "h", level: 2, text: "Without the 3D" },
			{
				t: "p",
				text:
					"**Settings › Place Editor › Graphics › Show places in 3D**, turned off, saves memory. " +
					"The place's tab then says so, and the DataModel tree and Properties still work.",
			},
		],
	};
}

export function placeEditorMovingPage(): DocPage {
	return {
		slug: "place-editor-moving",
		narrow: true,
		title: "Moving and picking",
		summary: "The Place Editor's camera, and picking parts and models.",
		blocks: [
			{ t: "h", level: 2, text: "Picking" },
			{
				t: "table",
				head: ["To", "Do"],
				rows: [
					["Pick a model", "Click a part: the highest Model in Workspace that holds it"],
					["Pick the part itself", "{{`Alt` + click, or }}hold a finger on it"],
					[
						"Pick one Model further in each time",
						"{{`Alt` + click, or }}hold a finger on it, with **Settings › Place Editor › Editing › Step into Models** on",
					],
					[
						"Add to what is picked, or take out",
						"{{`Ctrl` or `Shift` + click, `Cmd` on a Mac, with `Alt` as above}}",
					],
					[
						"Add the part itself, or take it out",
						"{{`Ctrl` + `Alt` + click, `Cmd` + `Option` on a Mac, whether or not Step into Models is on}}",
					],
					["Pick every part in a box", "Drag a box: a part is in when its centre is"],
					["Add a box's parts", "{{`Shift` + drag a box}}"],
					[
						"Pick in a box on a touch screen",
						"**Box** in the bar, then drag a finger: it adds what the box takes in, and a tap adds or takes out",
					],
					[
						"Pick things the view does not draw, such as effects in Lighting",
						"Pick them in DataModel: what is picked there is picked here, and Properties shows what they share",
					],
					["Clear the selection", "{{`Esc`, or }}the cross beside what is picked, over the bar"],
					[
						"Open the menu for what is picked",
						"Right-click, or hold a finger still and let go. A right-drag still looks round",
					],
					["See what a click would pick", "Rest the pointer over it: it is outlined faintly"],
					[
						"Use the camera alone",
						"{{`1` with Select chosen, or click **Select**: clicks pick nothing. `1` again picks again}}",
					],
				],
			},
			{
				t: "p",
				text:
					"What is picked is outlined by a box that turns with it. **Settings › Place Editor › Editing › " +
					"Outline shape** keeps the box square to the world, or traces the edge of what is " +
					"picked. Parts in front hide the outline unless **See outline through parts** is on, " +
					"which shows it fainter there. " +
					"One thing picked shows its pivot as a white dot, over everything in front of it.",
			},
			{ t: "h", level: 2, text: "The menu" },
			{
				t: "p",
				text:
					"A right-click, or a finger held still and let go, opens a menu for what is picked. " +
					"It picks what is under it first, as a click does, unless that is picked already or " +
					"is in something picked: then everything picked stays picked. A held finger picks " +
					"the part{{ as `Alt` + click does}}, so the menu is for that part.",
			},
			{
				t: "table",
				head: ["Entry", "What it does"],
				rows: [
					[
						"Select …",
						"Picks the part under the press, or one Model further in{{, as `Alt` + click does}}. Shown when something else stayed picked",
					],
					[
						"Properties",
						"Shows it in Properties and brings the panel out, as a double-click in DataModel does",
					],
					[
						"Add Part",
						"Adds a Part in the picked instance the press was on, resting where you pressed, and picks it. With several picked, in the one pressed on",
					],
					["Insert…", "Opens the class picker for that instance"],
					["Insert Model…", "Puts a `.rbxm` or `.rbxmx` file in that instance, where you pressed"],
					[
						"Copy as JSON",
						"Copies it as JSON, to paste into Roblox Studio's Explorer. See [Editing a place](editing-a-place)",
					],
					["Isolate", "Shows only what is picked, on a grid. See **Isolate** below"],
					["Save as RBXM…", "Downloads what is picked as a model file, `.rbxm`"],
					[
						"Duplicate",
						"Copies everything picked to the nearest clear space above it, and picks the copies. One step to undo",
					],
					["Duplicate in Place", "The same, exactly where it is"],
					["Tile…", "Copies in a line, a grid, stairs or a ring. See **Tile** below"],
					[
						"Hierarchy",
						"Picks something else in place of what is picked: **Select Children**, **Select All Descendants**, **Select Parent** or **Select All Ancestors**. See [Editing a place](editing-a-place)",
					],
					[
						"Group, Group as Folder",
						"Puts everything picked in a new Model or Folder, and picks it. See [Editing a place](editing-a-place)",
					],
					["Ungroup", "For Models and Folders: takes what is in each out, and picks it"],
					[
						"Delete",
						"Deletes everything picked, as one step to undo. With **Enable Place Editing** off it asks to turn it on first",
					],
				],
			},
			{
				t: "p",
				text:
					"The three adds are under **Add to** and the instance's name. Each is one step to " +
					"undo, and with **Enable Place Editing** off each asks to turn it on first.",
			},
			{
				t: "p",
				text:
					"On empty space, Terrain or the sky, the same press opens a menu for adding to " +
					"Workspace, with a tool on. What it adds goes where you pressed, on what is there. " +
					"With **Enable Place Editing** off, each asks to turn it on first.",
			},
			{
				t: "table",
				head: ["Entry", "What it does"],
				rows: [
					["Add Part", "Adds a Part"],
					["Insert…", "Opens the class picker for Workspace"],
					["Insert Model…", "Puts a `.rbxm` or `.rbxmx` file in Workspace"],
				],
			},
			{ t: "h", level: 2, text: "Tile" },
			{
				t: "p",
				text:
					"**Tile…** in the menu, or **Tile** over the bar, shows the copies, tinted " +
					"and outlined, before they are made. Drag an arrow for more of them and the ball for the gap, " +
					"or press a number to type it. **Make**{{, or `Enter`,}} makes them; **Cancel**{{, or " +
					"`Esc`,}} changes nothing.",
			},
			{
				t: "table",
				head: ["Control", "What it does"],
				rows: [
					["Line", "Along X, Y or Z: press another arrow to change which"],
					["Grid", "Two ways at once, with one gap"],
					["Stairs", "Along and up: **Rise** is how far up each time"],
					["Ring", "A line bent all the way round, closed at any count"],
					["Gap", "The space between two. 0 is touching, and below 0 they overlap"],
					["Turn, On the spot", "Each copy turns where it stands"],
					["Turn, Bend", "Each copy starts where the last ends, so the line curves"],
					["Object, Global", "Along the piece's own axes, or the world's"],
					["Snap", "The gap and rise by the Move Snap, a turn by the Rotate Snap, a bend by 5°"],
				],
			},
			{
				t: "p",
				text:
					"The original goes into a new Folder with its copies and does not move in the world. " +
					"It is one step to undo. Several picked are tiled as one block. A tiling is 500 " +
					"at most with the original, and makes 2,000 instances at most.",
			},
			{ t: "h", level: 2, text: "Focus" },
			{
				t: "p",
				text:
					"**Focus**{{, or `F`,}} brings what is picked near. " +
					"A note or a drawing from **Sketch** is seen from where you drew it, and one made in **Shape** from where you made it. " +
					"Again brings it near, and once more goes back. " +
					"A shape made before 1.1.0 is seen from its front.",
			},
			{ t: "h", level: 2, text: "Isolate" },
			{
				t: "p",
				text:
					"**Isolate** in the menu{{, or `/`,}} shows what is picked by itself in plain grey: what " +
					"**Save as RBXM…** would save, and nothing else. It works in DataModel too, on " +
					"anything with parts in it, in any service. **Back to the place**{{, `/` or `Esc`}} " +
					"brings the whole place back, with the camera where it was.",
			},
			{
				t: "p",
				text:
					"These are the place's own instances, so every tool, Properties and Undo work on " +
					"them as ever. Isolating changes nothing in the place. What you duplicate, add or " +
					"tile there is shown with them.",
			},
			{
				t: "table",
				head: ["In the view", "What it is"],
				rows: [
					[
						"The grid",
						"A line every Move Snap step, stronger every 4 or 10 of them, through the piece's edges. Its button at the top picks another step, or hides it",
					],
					["The coloured lines", "X, Y and Z, through the middle of the piece"],
					["The numbers beside it", "Its size, in studs"],
					[
						"Looking along an axis",
						"Press an end of the axes: the view goes flat, with a grid behind the piece, so its edges can be read against the lines",
					],
					[
						"Tile",
						"**Isolate** over the numbers shows the piece and its copies alone, each in its cell",
					],
					[
						"Save as RBXM",
						"Saves what is shown. With notes or drawings by it, **With its notes** puts those in the file too",
					],
				],
			},
			{
				t: "p",
				text:
					"Lights, beams and particles in the piece are shown, and Neon glows. The place's sky, " +
					"weather, Terrain and effects are not. A weld or beam to something outside is left " +
					"out, as it is in the file. If what is isolated is deleted, the whole place comes back.",
			},
			{ t: "h", level: 2, text: "The camera" },
			{
				t: "table",
				head: ["To", "Do"],
				rows: [
					[
						"Orbit round the point looked at",
						"{{`Alt` + drag, `Space` + drag, or }}drag a finger or a pen.{{ `F` brings what is picked there first.}}",
					],
					["Look round", "Right-drag, or drag a pen with its side button held"],
					[
						"Pan",
						"Middle-drag{{, `Shift` + right-drag, or `Alt` or `Space` + `Shift` + drag. With a finger or a pen, `Shift` + drag}}",
					],
					[
						"Zoom",
						"Scroll, or pinch. It goes straight ahead, through the middle of the view, and stops before the first thing there. Lift your fingers and pinch again, or keep scrolling, to go through",
					],
					[
						"Zoom with no wheel",
						"{{`Ctrl` + drag, `Cmd` on a Mac, with a mouse or a pen: up or right is nearer, towards where the drag began. `Space` + `Alt` + drag does the same}}",
					],
					["Fly", "{{`W` `A` `S` `D`, `Q` down and `E` up; `Shift` + scroll sets the speed}}"],
					[
						"Fly on a touch screen",
						"The left stick moves and the right one looks round; the buttons beside it go up and down. They are in Shape and Sketch too, where a pen draws straight through them",
					],
					[
						"Move the touch controls",
						"**Settings › Controls › Mouse, Pen and Touch › Touch controls › Arrange…**: move the sticks and buttons, then Save. Upright and sideways are saved apart. On a phone held sideways, Up and Down alone move",
					],
					["Frame what is picked, or everything", "{{`F`, or `Home`}}"],
					[
						"Look square at one side",
						"Press an end of the axes. From above and below you go on facing the way you did.{{ On a number pad: `Num 1` front, `Num 3` right and `Num 7` top, and `Num 9` after `Num 1` or `Num 3` the side across from it. Installed as an app, `Ctrl` with `Num 1`, `Num 3` or `Num 7` is the opposite side; in a tab the browser has those keys. Front is -Z, as a part's Front face is}}",
					],
					[
						"Look with no perspective",
						"**Orthographic**, under the dots by the axes{{, or `Num 5`}}: near and far are one size, and lines that run one way stay so. Again, and the view is as it was. It is this window’s own, and in no file. It begins at the camera, so what stands behind that is not in the way. Clouds, mist, weather, depth of field, screen reflections, Sketchbook and Painterly are not drawn in it",
					],
					[
						"Turn the view in steps",
						"{{`Num 4`, `Num 6`, `Num 8` and `Num 2` go 15° left, right, up and down; `Num 9` goes round to the other side; `Num +` and `Num -` nearer and farther; `Num .` to what is picked}}",
					],
				],
			},
			{ t: "h", level: 3, text: "On a trackpad" },
			{
				t: "p",
				text:
					"With **Settings › Controls › Mouse, Pen and Touch › Scrolling** on Automatic or Pan, two fingers move " +
					"the camera, on a Windows laptop too. A mouse wheel's notch still zooms. **Settings › Controls › Mouse, Pen and Touch › Flip horizontal camera controls** and **Flip vertical camera controls** each turn it the other way.",
			},
			{
				t: "table",
				head: ["To", "Do"],
				rows: [
					["Orbit", "Scroll with two fingers"],
					["Pan", "{{`Shift` + scroll}}"],
					["Zoom", "Pinch{{, or `Ctrl` + scroll}}"],
					["Set the flying speed", "{{`Alt` + scroll}}"],
				],
			},
		],
	};
}

export function placeEditorEditingPage(): DocPage {
	return {
		slug: "place-editor-editing",
		narrow: true,
		title: "Editing in 3D",
		summary: "Moving, turning and setting down parts in the Place Editor, and saving the place.",
		blocks: [
			{
				t: "p",
				text:
					"The editing tools need **Settings › Place Editor › Editing › Enable Place Editing** on. " +
					"Importing a place, or a Rojo project with one, asks whether to view it only or to " +
					"view and edit it.",
			},
			{
				t: "table",
				head: ["To", "Do"],
				rows: [
					["Show a tool's handles", "{{`1` to `4`: Select, Move, Rotate, Scale}}"],
					["Slide what is picked along an axis", "Move: drag an arrow"],
					[
						"Turn it",
						"Rotate: drag a ring. One thing turns about its pivot, several about their middle. The ring fills as far as it has turned, each full turn laid over the last",
					],
					[
						"Resize a part",
						"Scale: drag a ball. {{`Ctrl`, or }}**Both Sides** in the bar moves both sides",
					],
					[
						"Scale a model, or several things",
						"Scale: drag a ball. Everything grows together, from the far side, or from the middle with both sides",
					],
					[
						"Set a model's Scale",
						"**Scale** in Properties, under Pivot: the same number as in Roblox Studio. The model grows about its pivot, and its joints with it",
					],
					[
						"Move a part or a model onto a surface",
						"Drag it, with any tool: it rests on what is under the pointer, Terrain too, and turns flush with a sloped part. A Model stays on its ground past others of its size: to set it on one, hold still over it for a moment. A finger drags only what is picked",
					],
					[
						"Drag it at its own height",
						"**Plane** with the snaps: it slides across the level it was taken at",
					],
					[
						"Set it down by its pivot",
						"Drag the pivot's dot, ringed blue under the pointer: the pivot goes on the surface",
					],
					[
						"Turn what is dragged",
						"{{`R` turns it, `T` tilts it, a quarter each; `Esc` puts it back}}",
					],
					[
						"Add a part in front of the camera",
						"**Insert** in the bar{{, `Ctrl` + `I` or `Cmd` + `I` on a Mac}}: under what is picked, or Workspace",
					],
					["Take a drag back", "{{`Ctrl` + `Z`}}"],
					[
						"Delete what is picked",
						"{{`Delete`, `Backspace` on a Mac, or }}**Delete** in the menu: one step to undo",
					],
					[
						"Move or turn the pivot",
						"{{`P`, or }}**Edit Pivot** in the bar, then Move's arrows or Rotate's rings: a part's PivotOffset, or a model's pivot. Scale waits until it is off, and Select turns it off",
					],
					[
						"Switch Gizmos between Global and Local axes",
						"{{`Ctrl` + `L`, `Cmd` + `L` on a Mac, or }}**Object** in the bar",
					],
					["Save the place", "{{`Ctrl` + `S`, `Cmd` + `S` on a Mac, or }}**Save** in the bar"],
				],
			},
			{
				t: "p",
				text:
					"Move's and Rotate's handles stand at the pivot of one thing picked, square to the " +
					"pivot, or to the world with **Global**. Each drag is one step to undo. A finger " +
					"takes a handle from 22 pixels away. Handles that cannot drag are grey, and the " +
					"view says why. A picked Folder moves, turns and scales the parts and models in it " +
					"together, about their middle; it has no pivot to edit. **Settings › Place Editor › Gizmos › " +
					"Gizmo size** draws them larger or smaller. A Locked part stays put. While a " +
					"handle is dragged, how far it has gone shows by the pointer, above a finger: " +
					"`+12 X` studs, `+45° Z`, a part's change of size, or `×1.50` and the new Scale for a model.",
			},
			{
				t: "p",
				text:
					"The handle under the pointer is drawn thicker, and the one held turns white while the " +
					"others thin out. A handle behind a part shows fainter through it.",
			},
			{ t: "h", level: 2, text: "Gizmo colours" },
			{
				t: "p",
				text:
					"**Gizmo colours** sets the colours of handles, outlines, axes, Attachments and copies " +
					"not made yet. It is in **Settings › Place Editor › Gizmos**, and in the Rendering panel under " +
					"**Gizmos**. Changes show at once.",
			},
			{
				t: "table",
				head: ["Choice", "Its colours"],
				rows: [
					["Standard", "Red X, green Y, blue Z"],
					["Red-green colour blind", "Told apart with deuteranopia and protanopia"],
					["Blue-yellow colour blind", "Told apart with tritanopia"],
					["High contrast", "Bright colours with a thicker dark edge"],
					["Custom", "Your own: press any colour to change it"],
				],
			},
			{
				t: "p",
				text:
					"**Gizmo edges**, beside it, is the thin line round each: **Dark**, **Light** or **None**. " +
					"On Light, white and pale marks keep a dark edge, and so does High contrast. A white held " +
					"handle has one on None too.",
			},
			{ t: "h", level: 2, text: "Snaps" },
			{
				t: "p",
				text:
					"The bar's snaps set the steps a drag keeps to: Move's in studs, for moving and " +
					"resizing, and Rotate's in degrees. A handle goes in whole steps from where it was. " +
					"**Plane** drags a part across its own height. On a narrower screen they are behind " +
					"**Snap**.",
			},
		],
	};
}

export function placeEditorDrawingPage(): DocPage {
	return {
		slug: "place-editor-drawing",
		narrow: true,
		title: "What it draws",
		summary: "How the Place Editor draws parts, assets, lights and effects.",
		blocks: [
			{
				t: "table",
				head: ["What", "How it is drawn"],
				rows: [
					[
						"Parts",
						"In their colour and material, each material's pattern or texture tinted by the " +
							"part's Color, with their Transparency and Reflectance",
					],
					["Neon", "Glowing; the place's Bloom sets how much"],
					[
						"Glass",
						"Glass hides see-through parts behind it. **Settings › Place Editor › Graphics › Glass hides " +
							"see-through parts** can let them show",
					],
					[
						"Decals, Textures, meshes and the sky",
						"Downloaded once, when signed in with Roblox through `roswaal serve`. Until then, " +
							"and on the website, a face is its part's colour, a MeshPart its box, and the sky " +
							"Roswaal's own",
					],
					[
						"Lights",
						"PointLights, SpotLights and SurfaceLights light the place, and cast no shadows yet",
					],
					["The sun and sky", "The sun casts shadows; Ambient lights where the sky cannot reach"],
					[
						"Clouds",
						"Terrain's Clouds: Cover, Density and Color, lit by the sun. Still, unless **Settings › Place Editor › Graphics › Preview GlobalWind** is on, which drifts them with GlobalWind. A [CloudEffect](roswaal-objects) adds more, and its CloudLayers more layers of other types, each as see-through as its Transparency. Below Level 10, drawn smaller and lit more simply",
					],
					[
						"ColorCorrection and Blur",
						"Drawn; **Settings › Place Editor › Graphics** can turn them off",
					],
					["ColorGrading", "TonemapperPreset Retro: the brighter, flatter look from before 2019"],
					[
						"Beams and ParticleEmitters",
						"Moving; a particle whose image is not downloaded is a soft dot",
					],
					[
						"Fire, Smoke and Sparkles",
						"Moving, with every property; Roswaal's own images and look, not Roblox's",
					],
					[
						"Adornments",
						"SelectionBox, SelectionSphere, SurfaceSelection, the Box, Cone, Cylinder, Sphere and Line handle adornments, Handles and ArcHandles, flat in their Color3, round their Adornee in Workspace. With no Adornee set, Roswaal adorns the parent part (or Model, where the class takes one) and Properties shows **Auto: Parent**. That is Roswaal's own: a game draws nothing until Adornee is set. Not drawn yet: ImageHandleAdornment, PyramidHandleAdornment and WireframeHandleAdornment",
					],
					["ForceField", "Visible, in a Model: its parts wrapped in Roswaal's ForceField look"],
				],
			},
			{
				t: "p",
				text:
					"A card over the bar counts the assets in as they load, and any that failed or need " +
					"signing in.",
			},
			{
				t: "p",
				text:
					"It draws with WebGPU, or WebGL2 where the browser has no WebGPU. **Settings › " +
					"Place Editor › Graphics › Renderer** chooses.",
			},
			{ t: "h", level: 2, text: "Devices" },
			{
				t: "table",
				head: ["Device", "How the 3D view runs"],
				rows: [
					[
						"iPad mini (2021, A15) and iPad Pro (2018, A12X)",
						"Tuned for 60 Hz at Native resolution and Level 21, without Roswaal's own effects",
					],
					[
						"A Mac or iPad with an M1, a Windows x86 PC as fast, or better",
						"What [Roswaal objects](roswaal-objects)' effects are intended for",
					],
					["Windows on Arm and ChromeOS", "Experimental: it runs, and is not tuned yet"],
				],
			},
		],
	};
}

export function placeEditorRenderingPage(): DocPage {
	return {
		slug: "place-editor-rendering",
		narrow: true,
		title: "The Rendering panel",
		summary: "How the Place Editor's view is drawn, switch by switch, and views of what it costs.",
		blocks: [
			{
				t: "p",
				text:
					"The **Rendering** panel, in the **Panels** menu while the place is in front, changes " +
					"how the view draws the place, never the place. **Picture** holds the quality level and " +
					"the Graphics settings, **Switches** a switch for each part of the picture, and " +
					"**Inspect** the tools for looking into a frame. On a touch screen held upright it comes " +
					"up from the bottom: drag or tap its grab for **Peek**, which shows the switches changed " +
					"last, **Half** or **Full**. The bar at the panel's foot is the memory Roswaal holds, " +
					"as in [Settings](settings): press it for what each part is.",
			},
			{
				t: "p",
				text:
					"Inspect has two halves. **Your place** holds the tools for your own place: **Probe**, " +
					"armed, says what a tap on the view finds (the part, its material, the light objects " +
					"reaching it, the sun, the sky it sees and what it costs) and marks the spot; **What's " +
					"costly here** turns each switch off alone at this view and names the three that save " +
					"most; **Compare**, held, turns back the switch changed last until it is let go; " +
					"**Views** shows the wireframe, overdraw, triangle density and heatmaps as tiles; and " +
					"**Gizmos** and **Light ranges**. **Renderer** holds the tools for Roswaal's own " +
					"renderer: **This frame**, its time stage by stage; **Automatic's choices**, what the " +
					"view measured and chose in this place, with the times behind each; the **Shadow maps** " +
					"view and **Freeze shadows**; the **Start log**, each step of opening a place with its " +
					"time (if the page froze or was closed before a start finished, the next start says " +
					"which step it stopped after); and **Copy report**, the version, the browser, the " +
					"choices and the start log for an issue.",
			},
			{
				t: "p",
				text:
					"**Stats Overlay**, at the top of Renderer{{ or `Shift` + `F2`}}, shows the frame, the GPU's " +
					"stages and what was drawn again in the view's corner as you fly. **Record** logs them " +
					"four times a second for up to 10 minutes, to download as JSON and CSV. Its row of " +
					"buttons switches the view: **Final**, **Light** (the Lighting heatmap), **Sky**, " +
					"**Reflect**, **Glow**, **Haze** and **Shadow**, the same views as Inspect's tiles.",
			},
			{
				t: "p",
				text:
					"While a view is up, a key in the view's top right corner names it and its colours, so a " +
					"screenshot explains itself. Every view's colours read with colour blindness, and the " +
					"heatmaps, dark purple to yellow, in greyscale too.",
			},
			{ t: "h", level: 2, text: "Quality levels" },
			{
				t: "p",
				text:
					"Settings' **Quality**, and Picture's **Quality**, draws at one of 25 levels. Each sets how far parts are drawn, and which effects are on. Levels 22 to 25 draw as 21 and each adds one of Roswaal's own; " +
					"Automatic never picks them.",
			},
			{
				t: "table",
				head: ["Levels", "Draws"],
				rows: [
					["1–5", "Parts to 500–1,550 studs, soft blurred sun shadows, no glow"],
					["6–9", "Neon glow, then beams, highlights and bloom"],
					["10–12", "Sharp sun shadows near the camera, at the page's own resolution, FXAA"],
					["13–16", "Parts to 2,200–6,000 studs, SMAA, shadows reaching further"],
					[
						"17–21",
						"Every part, soft edges, the sky in reflections, blur; sun shadows end about 600 studs from the camera; 21 draws everything but Roswaal's extras. No level turns on MSAA: Settings' Antialiasing does",
					],
					[
						"22",
						"Realtime reflections: the place round the camera in reflections as well as the sky, exact on every screen. Far shadows: the sun's shadows go on into the distance. Material grain: Roswaal's own fine noise and patterns. CrackedLava glow: a halo round its cracks",
					],
					["23", "Realtime light objects: every pixel lit by each light, in any LightingStyle"],
					["24", "Realtime ambient lighting: Realtime on every screen"],
					[
						"25",
						"Roswaal fixes: Thin walls block sky, Transparent parts show Highlight, and Textured grass",
					],
				],
			},
			{ t: "h", level: 2, text: "Switches" },
			{
				t: "p",
				text:
					"Every part of the picture has its own switch, in groups: surfaces, light, shadows, " +
					"lights, glow and effects, sky and air, post effects. A switch changes only itself. A " +
					"dot marks one changed from the preset; **Reset** puts them back. The **i** beside a " +
					"switch or a setting opens what it does in full; a switch held off by another says which. " +
					"The search finds a switch by its name or what it does, and a group's count turns the " +
					"whole group on or off.",
			},
			{ t: "h", level: 2, text: "Quality and Show" },
			{
				t: "p",
				text:
					"Picture's **Quality** sets the switches as Settings' Quality does: **Level 21** is everything but the **Roswaal Exclusive** Levels, 22 to 25, and each level down takes away what costs most. A switch changed by hand shows **Custom (from " +
					"Level N)**. **Show** chooses what is shown, and stays as the level changes: **Final " +
					"output**; **For your place**, the wireframe, overdraw, triangle density and the " +
					"heatmaps, the place as the switches leave it, so the wireframe shows what culling left; " +
					"and **Roswaal's renderer**, the sun's shadow maps and one feature of the picture alone. " +
					"Under one feature alone, the arrows step through the ten steps a frame is built in. " +
					"**Antialiasing** under them is Settings' own: the quality level's, or a mode this " +
					"renderer draws.",
			},
			{
				t: "table",
				head: ["Show", "Shows"],
				rows: [
					["Final output", "The place as the switches leave it"],
					["Wireframe", "The edges of parts, terrain and its water, those behind others too"],
					[
						"Render heatmap",
						"What each pixel costs to draw, dark purple to yellow: its textures, shadows and the " +
							"lights tested for it. See-through parts, water, beams and particles add theirs to what is behind them",
					],
					[
						"Lighting heatmap",
						"How many lights reach each pixel, 0 to 8 or more; black for none. Terrain's water takes " +
							"none, so the ground under it shows",
					],
					[
						"Overdraw",
						"How many surfaces are drawn over each pixel, 1 to 32 or more. Green and yellow " +
							"find stacked or buried parts",
					],
					[
						"Triangle density",
						"Each part's triangles for each square stud of its box, ¼ to 64 or more; terrain's and " +
							"its water's, of their own surface. Green and " +
							"yellow parts are heavy meshes or unions to simplify",
					],
					[
						"Shadow maps",
						"Which of the sun's maps shades each pixel: three cascades out to 64, 256 and 1,024 " +
							"studs, then the whole place's map. A white line marks the edge of the sky's near maps",
					],
					[
						"Sky light path",
						"How each pixel's share of the sky was found: open past the reach, the lighting cells, " +
							"the coarse cells, or the costlier sky maps. WebGPU",
					],
					[
						"Reflections",
						"Which pixels read reflections, and how much of their colour they make. WebGPU",
					],
					["Glow area", "The part of the screen the glow is drawn in, outlined. WebGPU"],
					[
						"Atmosphere haze",
						"How much of each pixel's light the Atmosphere's haze, or Lighting's fog, took. WebGPU",
					],
				],
			},
			{
				t: "p",
				text:
					"**Heat** draws a heatmap as **Linear heat**, blended, each light weighed by how " +
					"strongly it reaches, or as **Cubespots**, the 16-stud cells the lights are sorted into.",
			},
			{ t: "h", level: 2, text: "Tools" },
			{
				t: "table",
				head: ["Switch", "Does"],
				rows: [
					[
						"**Gizmos**",
						"Draws Attachments, welds and constraints over the view, and those of what is picked. Saved camera shows where the camera was when the place was saved. Behind parts, all but the saved camera show fainter. **Colours** sets the gizmos' colours",
					],
					[
						"**Performance**",
						"Frustum culling: parts out of view are not drawn. Occlusion culling, off at every level, leaves out meshes behind solid parts while the camera is still: turn it on where a place hides many detailed meshes behind walls. Far light grid: the light grid's coarser layers, out to about 1,024 studs; off, it ends about 256 studs away.",
					],
					[
						"**Light ranges**",
						"Draws the reach of the lights near the camera as wire shapes, in their colour",
					],
					[
						"**Freeze shadows**",
						"Stops redrawing the sun's and sky's shadow maps, so their cost can be compared",
					],
				],
			},
			{ t: "h", level: 2, text: "Roswaal fixes" },
			{
				t: "p",
				text: "These change how your place looks, and start off. **Thin walls block sky** keeps closed rooms dark whatever their walls' thickness; off, sky light comes through walls thinner than 4 studs. **Textured grass** draws Terrain's grass blades in the Grass material's texture; off, they are one flat colour.",
			},
			{
				t: "p",
				text: "What the panel shows, and the step its switches stop at, show over the bar's left end.",
			},
		],
	};
}

export function placeEditorPerformancePage(): DocPage {
	return {
		slug: "place-editor-performance",
		narrow: true,
		title: "The Profiler panel",
		summary:
			"What drawing the place costs: the last frame, a profile taken from an exact camera, and the benchmark.",
		blocks: [
			{
				t: "p",
				text:
					"The **Profiler** panel, in the **Panels** menu beside **Rendering**, shows what " +
					"drawing the place costs, in three tabs: **Live**, **Profile** and **Benchmark**.",
			},
			{ t: "h", level: 2, text: "Live" },
			{
				t: "p",
				text: "The last frame's counts and the frame graph. It updates twice a second while the tab is open.",
			},
			{ t: "h", level: 3, text: "The graph" },
			{
				t: "p",
				text:
					"The last 240 frames' times, with lines at 16.7 ms and 33.3 ms: a frame at 60 and at 30 " +
					"a second. Where the browser times the GPU, each frame splits into its passes: " +
					"shadows, the place and effects. Otherwise the graph shows the page's own time.",
			},
			{
				t: "p",
				text: "If the frame rate sits at 30 Hz on a Mac or iPad, turn off Low Power Mode.",
			},
			{ t: "h", level: 3, text: "The last frame" },
			{
				t: "table",
				head: ["Row", "Counts"],
				rows: [
					["Draw calls", "Batches sent to the GPU"],
					["Instances", "Copies those calls drew"],
					["Solid parts drawn", "How many of the solid parts culling left; All with culling off"],
					["Triangles", "Triangles drawn"],
					["Beams and Particles", "How many were drawn"],
					["Page", "The page's own time for the frame"],
					[
						"GPU, shadows, place and effects",
						"Each pass's time, where the browser times them. WebGL2 does not",
					],
					[
						"Assets",
						"How many of the place's assets are loaded, and any that failed or need signing in",
					],
				],
			},
			{ t: "h", level: 2, text: "Profile" },
			{
				t: "p",
				text:
					"**Profile from the camera** goes to the camera set above it, then measures the frame in about a minute, on any device, " +
					"including ones whose browser cannot time the GPU, as Safari on an iPad cannot. Keep the " +
					"view still while it runs; the view is put back as it was when it ends.",
			},
			{
				t: "table",
				head: ["Camera", "Does"],
				rows: [
					[
						"Position, Rotation, Orbit",
						"Where the camera stands, in studs; its X and Y turn, in degrees, as the view's corner shows them; and how far ahead the point it orbits is",
					],
					[
						"Paste",
						"A report's camera line, or the view's corner, pasted into any field fills them all",
					],
					["Use this view", "Fills the fields from the camera as it is"],
					["Go there", "Puts the camera where the fields say"],
				],
			},
			{
				t: "table",
				head: ["Part", "What it measures"],
				rows: [
					["On screen", "The frame rate the view gets, at the display's pace"],
					[
						"One frame",
						"One frame drawn and waited for until the GPU has finished it, and the page's own work for it: effects, culling and the rest. Where the GPU has timers, every row also gives its own time, which leaves out waiting for the screen",
					],
					[
						"Stages",
						"Each stage of the frame, the GPU waited for at the end of each: shadows, glow, the parts, post effects and the rest. Their median, and the time 95 frames in 100 come in under. Where the GPU has timers, the same stages by its own clock, which leaves out the waits; the sun's maps are drawn every frame here, as when the camera moves. When the sky maps are drawn again, the thin parts taken out of the near ones and the lighting cells are stages of their own",
					],
					[
						"Base",
						"With every feature off: the frame cleared and nothing drawn, the parts' depth alone (WebGPU), and the parts shaded. Apart, they say whether the cost is the screen's pixels, the parts or their shading",
					],
					[
						"Light and Shadows",
						"Each switch of those groups turned off alone, and what the frame saves without it",
					],
					[
						"Steps",
						"The frame with the Rendering panel's steps added one at a time, of the switches the view has on; each step's cost is how much slower it got",
					],
					[
						"Resolution",
						"The frame at all, half and a quarter of the pixels. Much faster with fewer means filling pixels is the cost",
					],
					[
						"Antialiasing",
						"One frame in each antialiasing this device draws, the view built again for each, so they compare. Multisampling also with the parts shaded and depth-tested in one draw",
					],
					[
						"Shader precision",
						"With WebGPU where the device has half precision: one frame with the colour arithmetic in half, and in full, the view built again for each",
					],
					[
						"Depth path",
						"With WebGPU: one frame with the parts' depth drawn first, and with them shaded and depth-tested in one draw, as a tile-based GPU (Apple's) wants",
					],
					[
						"Camera moving",
						"The camera orbited, panned and zoomed as a drag and a pinch move it, and moved by each touch stick, for one second each from where it was, at the same speed on every device: the frame, the GPU's stages, and how often the reflection cube and the near sky maps were drawn again",
					],
					[
						"Quality levels",
						"Each level, 1 to 21, with its own antialiasing: its frame, its stages (by the GPU's timers where it has them), and what it drew at: the canvas, antialiasing, the sun's map and reach, the glow's size, draw calls, and the switches it adds. The view goes back to its own level after",
					],
					[
						"Device",
						"The renderer, the GPU's name, the canvas size, the level and antialiasing the view was at, the switches changed from the level, the Graphics settings, and the camera, to take the next profile from the same spot. Each GPU error says the phase it appeared in",
					],
				],
			},
			{
				t: "note",
				kind: "info",
				text:
					"Waiting for each stage stops the CPU and GPU working at once, so the stages can add up " +
					"to more than one frame. Compare stages with each other, not with the frame.",
			},
			{
				t: "p",
				text:
					"**Copy report** copies the whole profile as text, to paste into an issue or a message. " +
					"**Download results** saves it as a file. **Open results…** shows a saved one and sets the camera fields to where it was taken.",
			},
			{ t: "h", level: 3, text: "A/B" },
			{
				t: "p",
				text:
					"**Mark A** keeps the view as it is. Change any Rendering switch or Graphics setting, then **Run A/B**: " +
					"A and B take turns at the camera above, 6, 12 or 24 rounds of 30 frames each, so a device warming as it runs slows both alike. " +
					"Each row gives A, B and what B saves or costs, called only where every round agrees, by more than 0.15 ms. The view is left as B.",
			},
			{ t: "h", level: 3, text: "Soak" },
			{
				t: "p",
				text:
					"**Run soak** draws the view without a break at the camera above for 5, 10 or 20 minutes, timed a second at a time, " +
					"and gives each minute's GPU time and frame, and the first minute 10% slower than the first: when the device slows as it warms. " +
					"The screen is kept on where the browser allows. **Stop** keeps what was measured.",
			},
			{ t: "h", level: 2, text: "Benchmark" },
			{
				t: "p",
				text:
					"**Roswaal Benchmark 5** draws seventeen test scenes that Roswaal makes for itself, the same on " +
					"every device, and times each on the GPU and the CPU. With WebGPU the GPU is kept busy, two frames in " +
					"flight, so a GPU that slows itself when lightly worked runs at full speed; WebGL2, which has no GPU timers, waits for each frame. Start it from Settings › Place Editor › Benchmark or " +
					"the Profiler's Benchmark tab: **Current settings** runs the view as it is set, about 2 minutes; " +
					"**Full sweep** runs every quality level at Native, then every render scale at the level the view was at, about 45 minutes. " +
					"**Smoothness** draws the same scenes and movements paced by the display, as in use, with nothing on the GPU timed, and says the frames that reached the screen each second, the longest gap between two and the refreshes that showed no new frame: how smooth it looks, where the others say what it costs. The editor is hidden while it runs. " +
					"The Roswaal logo, or Esc, stops it and brings the editor back as it was.",
			},
			{
				t: "table",
				head: ["Station", "What it measures"],
				rows: [
					["Empty", "What every frame costs"],
					["Materials", "Every material in three colours, at three Reflectances"],
					["Textures", "Kenney's prototype textures as Textures on every face, and a tiled floor"],
					["Shapes", "1,200 parts of every shape"],
					[
						"Meshes",
						"96 tanks of MayLizbeth's, 1,788 MeshParts, their skirts and tracks DoubleSided",
					],
					["Sky light", "Closed rooms with walls 1 to 8 studs thick, high roofs, struts and rails"],
					["Sun shadows", "Towers to 400 studs and a field of thin poles"],
					["Lights", "10, 20, 50 and 100 lights in one area"],
					["See-through", "Glass stacks, Transparency in steps, ForceField"],
					["Glow", "Neon in colours and sizes, behind glass and through a seam; CrackedLava"],
					["Effects", "100 Beams; 1,000, 10,000 and 20,000 particles"],
					["Highlights", "Both depth modes, a Model, an Adornee, a transparent part"],
					["Air and post", "Atmosphere, fog, Bloom, ColorCorrection and Blur"],
					[
						"Reflections",
						"Metal blocks, Glass panes and balls at Reflectance 0.25 to 1 over a reflective floor",
					],
					["Bloom", "A BloomEffect over bright white parts in the sun, with no Neon"],
					["Dense", "19,600 parts in a city grid"],
					["Moving", "The Dense grid with each control's motion"],
				],
			},
			{
				t: "p",
				text:
					"Each station's score is the frames a second its GPU time allows, beside the rate its waited " +
					"frame allows; the run's is their geometric mean. Scores compare within one benchmark version. " +
					'The tanks are Teensy Tiny Tankery models by MayLizbeth ("extraclear"), CC BY 4.0. ' +
					"A run draws with the Rendering panel's switches as they are, and its report names any that are off. " +
					"**A/B a switch**, in Settings, measures every station with one switch on, off, on and off, back to " +
					"back, so a warming device slows both alike, and says what the switch saves or costs at each. " +
					"**Pixel cost** measures every station at each render scale the screen has, from 50% to Native, " +
					"shaded and as the parts' depth alone, and fits what a frame costs however few pixels it has and " +
					"what each pixel adds, for the whole frame and each GPU stage. " +
					"**Copy report** gives the text; **Download results** saves the whole run as JSON.",
			},
			{
				t: "p",
				text:
					"**Compare with last run**, at the end of a run, or **Compare two results** in Settings, sets two " +
					"runs side by side. A warm tablet is slower everywhere, so the change across all the stations (their " +
					"median) is taken as the run's drift and taken out of each station's; a change inside the noise, how " +
					"far the stations scatter, is called within noise. **Warm pass**, in Settings, measures every " +
					"station again after the whole first pass, when the device has warmed up, and shows how much slower " +
					"each is warm; scores and comparisons stay the first pass's. It takes twice as long.",
			},
			{ t: "h", level: 2, text: "Finding a spike" },
			{
				t: "p",
				text:
					"Fly round and watch the graph for frames over the 33 ms line. Then, in " +
					"[Rendering](place-editor-rendering), turn switches off one at a time, or freeze the " +
					"shadows, and see which brings the time down. [Mesh Debug](place-editor-mesh-debug) " +
					"names the meshes to simplify. To watch the place through a panel, pick " +
					"**See-through** in its **⋯** menu.",
			},
		],
	};
}

export function placeEditorMeshDebugPage(): DocPage {
	return {
		slug: "place-editor-mesh-debug",
		narrow: true,
		title: "The Mesh Debug panel",
		summary: "The meshes that cost the place the most to draw, and picking every copy.",
		blocks: [
			{
				t: "p",
				text:
					"The **Mesh Debug** panel, in the **Panels** menu beside **Rendering**, lists the " +
					"meshes that cost the most to draw.",
			},
			{
				t: "table",
				head: ["List", "Shows"],
				rows: [
					[
						"By triangles",
						"The ten meshes costing the most triangles: each mesh's own count times the copies " +
							"drawing it, with ×n for the copies",
					],
					["By copies", "The ten meshes drawn most often, of those drawn more than once"],
				],
			},
			{
				t: "p",
				text:
					"Copies are one mesh when they share an asset. Click a row to pick every copy and " +
					"frame them; rest the pointer on it for the class, the copies and each copy's triangles.",
			},
			{
				t: "p",
				text:
					"A heavy mesh with many copies is the first to simplify. **Triangle density** in " +
					"[Rendering](place-editor-rendering) shows the same meshes in place.",
			},
		],
	};
}
