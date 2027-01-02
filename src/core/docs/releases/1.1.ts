/**
 * Release notes for 1.1: 1.1.0, its patches, and the canary builds leading to
 * each, newest first.
 *
 * One of the files `../releases.ts` puts together, a minor version each.
 */

import type { Release } from "../releases.js";

export const RELEASES_1_1: Release[] = [
	{
		version: "1.1.0-rc.34",
		date: "2027-01-01",
		headline:
			"Release candidate 34: every tool at your hand, wherever you work, and a drafting desk in Sketch.",
		added: [
			"**The Tool Plaza.** Tap `Space`, or hold it, and every menu there is stands round your pointer, in rows that never move: tools, brushes as they draw, nodes, effects, views and Settings. Press a word, slide to what you want and let go. Build, Shape, Sketch and Script have a row each, and it stays open as you go from one to the next. Its middle does the last thing again, Search leads back to it, and Brushes has the library and your recent ones.",
			"**The Tool Ring everywhere**, on `V`: in Build, in graphs and in node maps too. Choose what is at each place of it, for each way of working.",
			"**Drafting tools** in Sketch: an arm of two rulers, a ruler, a right angle, a protractor and a compass. Lay one in the place and begin a line at its edge: it runs true, in studs, and goes on round a corner, onto the next tool or away by hand, all in one. A ring shows where a line will begin, and it joins the ends and corners of others. Move, Rotate and Scale each tool by the same handles as everything else, or turn it by X, Y and Z, and Undo puts it back. The arm's rulers swing to any angle. Bring a tool to your view, or go back to the one you put it from. Several can lie beside each other. It lies right in front of you, or as you say: facing you, level, upright, or against a surface, where lines land too.",
			"**Getting Started**, a first card for whoever is new, and in Roswaal's menu: a theme, the hand you draw with, and shortcuts that match your background.",
			"**Shortcuts that match your background**: five sets of keys and mouse buttons. In Settings › Controls › Keys.",
			"**A script in DataModel opens as a graph** with a double tap.",
			"**Bamboo Blind** and **Rolled Blind** in Shape: 177 brushes in 14 sets.",
			"**Harbour High Contrast**, and **Match High Contrast**, which goes by day and by night.",
			"**Follow Line** in Shape: what hangs from a line can turn with it, or hang straight down.",
			"The search finds the sky, the weather, water, light and every effect by name, and puts one in the place where there is none.",
			"A note says how far off it is, on a faint paper round the pen. `G` and a scroll moves it nearer or further.",
			"**Several sketches at once.** In Edit, `Shift` and a tap picks a note or a drawing too, `Ctrl` and a tap one line, and `Shift` and a drag goes round many; **Several** does it for a pen or a finger. Move, scale, colour, duplicate or delete them together. In DataModel, pick rows with `Ctrl` and `Shift`, and hide them all with one eye.",
			"**Draw From**, in the drafting tools' Options: lines along a tool land right in front of you, on the surface behind it, or on the tool itself.",
			"**Compiling shaders**, a card with a bar over the place, while its shaders are built for the first time.",
			"On a tablet **the touch sticks are in Shape and Sketch too**, in every room. A pen draws straight through them, and the hand that holds it does not move them.",
			"On a tablet **the Tool Plaza has a button of its own** in Shape and Sketch. It is over the stick of the hand that rests, with the Tool Ring, Undo and Redo, in the same place in every room.",
			"**Axis Ball Size**, in Settings › Place Editor › Gizmos: the ball with X, Y and Z, from 75% to 250%. On a touch screen it starts larger, and a finger near one of its ends takes that end.",
		],
		changed: [
			"**Curves by**, in the drafting tools' Options: a curve along the protractor or the compass sweeps any number of degrees at a time, 7.5 or 180 as you like. It was 15, or whole degrees with `Shift`.",
			"A drafting tool shows what of it is in a wall or behind one, in orange, with a dot where it goes in.",
			"**Arm at** and **Open by** set the compass before you draw, by number. Undo after a line brings its arm back too.",
			"**Sculpt is now Shape.** You draw a line, and it takes shape. What you made stays as it is, and so do your keys.",
			"A ring drawn round something in a note is as far off as what is in it.",
			"A wire connects to a pin near where you let go of it.",
			"The Tool Ring and the Tool Plaza have a page of their own: Settings › Controls › Tool Ring and Plaza.",
			"On a tablet, **Desk, Scene and Table are laid out anew**, held either way. There is one column, at the side of the hand that rests, and the other side has the view alone: **Focus, Fit All, Square on** and the dots, whose menu has Grid, Layers and DataModel. Scene's shelf lies between the touch sticks. What the tool in hand has of its own is at the foot, and **Done** over it.",
			"In Sketch and Shape, Layers and DataModel stand under the view's own buttons, and Pen is **Pen Setup**.",
			"**Match System** and **Match Classic System** are the new names of the two themes that go with your device.",
			"In a note only what is surely a shape is made clean. Large handwriting stays as you wrote it.",
			"`F` and `T` go by the circle: in towards its middle is smaller, out is larger.",
			"In Edit in Sketch, `Shift` and a drag goes round several, as in Shape. `Space`, `Shift` and a drag moves the view.",
			"A protractor is made larger round its centre.",
			"**Automatic** quality chooses among Levels 1, 5, 10, 15 and 21. It waits until the place has loaded, and then keeps a level for at least a minute. Each device remembers the level for each project.",
			"A long line begun near the end of another long one in a note joins it, from the same view too. Letters stay where you write them. **Note Joining** in Pencil Settings says how near, or turns it off.",
			"Shapes are picked several at once in DataModel too, and the eye hides or shows all that are.",
			"With Move in hand, a sketched line moves by any place of it.",
			"The website's front page moves at an even 30 Hz on a battery, or where 60 cannot be held. A device too slow for it is shown a film.",
		],
		fixed: [
			"On a tablet held upright the drafting tools come up small enough to be clear of the tools beside them.",
			"A reference in Properties, such as Adornee, has its name on one line on a tablet, and the list to choose from says each part's own name first.",
			"Swiped on quickly, the front page's film goes from one place to the next. It spun round Aemoria in between.",
			"Two fingers that slide together only move the 3D view. It bobbed nearer and further, as each small change between them was a pinch.",
			"The front page stands still where less motion is asked for, also once it is open, and hears Roswaal's own **Reduced UX Animations**.",
			"**Motion** in Getting Started and in Settings follows your device until you choose otherwise. Pressing the one that was on already stopped it.",
			"DataModel, open beside Sketch, shows each note and drawing as it is drawn. It said that there were none.",
			"`Shift` and a click in Shape and Sketch **only picks** with a mouse, and no longer takes the view along when the click slips. A pen still moves the view with `Shift`.",
			"**Search for a node as you would write it**: `.Name`, `:Connect` and `GetPlayers()` find what the name alone does, and a function's name in full comes first.",
			"A curtain or a string of flags held still at its end fell off its posts, to the wall behind.",
			"A pen held over the view turned it by shaking, with `Space` down.",
			"A drag that moves the view crept after zooming in. It goes as far as what is under the hand is.",
			"The view halted as it was turned by styled water, the more so with many parts standing in it.",
			"The browser's own menu opened over panels and bars, by a right-click or a resting pen.",
			"On an iPad, Automatic quality went through level after level as a place loaded. Each had shaders to compile, which slowed it to a crawl.",
			"The view shook while `F` was held.",
			"In Edit in Sketch, two taps on a line with a pen that moved a little pulled the line, and put no point there.",
			"Seen from low down in Orthographic, a place with water was drawn as if under it.",
			"The front page's Script step kept its two large cards in a window that had grown.",
			"Parts made in Roswaal had no collision group, which Roblox Studio logged as an error for each.",
		],
	},
	{
		version: "1.1.0-rc.33",
		date: "2026-12-29",
		headline:
			"Release candidate 33: draw in 3D with Sketch, make with Sculpt, and look from every device you own.",
		added: [
			"**Sketch**, beside Build at the top: write notes and draw in the 3D view itself, in the air, on surfaces and on papers, with layers. It is kept beside your place, and is never part of it unless you ask for that.",
			"**Sculpt**: draw a line, and a brush lays parts along it. 175 brushes in 14 sets, from rope, cloth and hair to fences, walls and trees. What you make can be changed again later, by its line.",
			"**Waves, foam, falls and streams** in Sculpt: 42 water brushes, made of parts.",
			"**Stabiliser** in Sketch, under Size and Strength: Off, 1 to 15, then S1 to S5, in a list that shows each one drawing. The line comes after your hand and is evener for it. A ring at your hand and one at the line's end show the brush's size, with a thread between them.",
			"**Share View (experimental), in the installed Roswaal.** Tablets, phones and other computers in your home network look at the open place from cameras of their own, each by a code and a press on your computer, and draw in its sketch where you let them. While its window is open your computer can be reached from your home network; closing the window closes it. It is only ever your choice: Roswaal never turns it on, opens it or lets a device in by itself. Switch it on in Settings › Place Editor › Editing › Share View.",
			"**Open Second View**, in Roswaal's menu: another window on the same place, for a second screen, with a camera of its own. You can build and sketch in it too.",
			"**The theme editor.** Make a Copy on any theme, and change it over Roswaal itself. Three colours are enough and the rest follows, or set each one; the dropper takes a colour from your place. It says how well text can be read, and mends it at a press. In Settings › Appearance › Themes.",
			"**Harbour** and **Aemoria**, by day and by night: what somebody new to Roswaal starts with. If you used Roswaal before, your colours stay as they are.",
			"**Aemoria High Contrast**, a theme after her lighter shade of blue and her golden detailing.",
			"**Focus**, on `F`, takes you to a note, a drawing or a sculpture as you saw it when you made it. `F` again brings it near.",
			"The docs have a page on drawing and making: **Sketch and Sculpt**.",
			"**Gradients and curves** can be edited in Properties: the Color, Size, Transparency and more of ParticleEmitters, Beams, Trails and UIGradients. Drag stops and points, and the 3D view follows for particles and beams.",
			"`Ctrl` + `D` duplicates what is picked in the place: `Cmd` + `D` on a Mac.",
			"A dot in Sketch, over an i or after a word, is as strong as you press it. It was faint.",
			"**Pencil Settings**, in Settings › Place Editor: Pressure, Line Start, Lean, Grain and Stabiliser, on a sheet to try them on. Your pen has its own, and your finger or mouse has others.",
			"**Fonts of your own choosing**, for the interface, for nodes and for code: those on your device, and four that come with Roswaal. Where one is missing, it says what is used instead.",
			"**Themes as files**: export one, and import one somebody gave you.",
			"Each sculpture in DataModel has a small picture of the brush or the shape it was made with, in its own colours.",
			"**A note on a project**: what it is, or where you stopped. **⋯** on a project, then **Note and Tags…**. The start of it shows under the name. It is kept in the project, so whoever you give the project to can read it.",
			"**Tags on your projects**, in the same window: Build, Sculpt and Sketch, each with a sign and a colour, and words of your own. They are kept in the project and go with it.",
			"**Legendary**, a golden tag with a star, for whatever you think has earned it.",
			"On the website, **Share View** in Roswaal's menu says what it is and leads to installing Roswaal, which it needs.",
			"The Privacy Policy says what Share View opens and keeps on your computer.",
			"**Pin a project**, at the corner of its picture or in its menu, and it stands first in your list.",
			"**The first page of an installed Roswaal is the projects panel**, as on the website: your projects with their pictures, notes, tags and pins, a search over them and the examples, and Settings. **Open** has your computer's folder dialog and a line for a path. A project that was moved can be found again from its tile.",
			"Filter the projects panel by several tags at once, your own projects and the examples together. Each says how many it would leave.",
			"`P` turns **Pivot** on and off in the 3D view.",
			"**A new colour picker**, everywhere a colour is picked: three wheels, Roblox's named colours, numbers, hex and Luau typed or pasted, a dropper for the 3D view, and saved colours. A part shows its colour as you pick it, and the whole of it is one step to undo.",
			"Settings shows the gizmo colours on a picture of the handles, with large rows, a reset for each and for all, and a mark on any two that are hard to tell apart, to colour-blind eyes too. The picker opens in the page, under the picture on a tablet or phone.",
			"Properties edits a colour past 1, such as a light's at 2, 2, 2, where Roblox keeps one.",
			"`F2` renames what is picked from the 3D view too, and so does **Rename** in its menu. With DataModel closed, the name is typed in a box over the view.",
			"**Fit all** frames the Terrain too. Settings › Editing places › Fit all includes Terrain turns that off.",
			"**Gizmo colours**: presets for red-green and blue-yellow colour blindness, High contrast, or your own. In Settings › Editing places, and under Gizmos in the Rendering panel.",
			"**Gizmo edges**: Dark, Light or None, for the thin line round handles and outlines. In the same places as Gizmo colours.",
			"**Hierarchy**, in DataModel's menu and the 3D view's: Select Children, Select All Descendants, Select Parent and Select All Ancestors.",
			"**Isolate**, in the menu of anything in a place or on `/`: only what is picked, in plain grey on an alignment grid, with its size in studs. Every tool works on it there. `Esc` or **Back to the place** leaves.",
			"**Sketches and Sculptures in DataModel**: what you drew in Sketch and made in Sculpt is listed under the place. Each note has a small picture, and can be named, hidden and deleted there. A setting turns it off.",
			"**Go to Sketch View** takes you to where you drew a note or a drawing, and what you draw next goes on with it. It is in the menu on the note, and in Layers, which shows a small picture of each. **Go Back** returns you.",
			"**Lines join from any side.** In Sketch, start on or near a line and yours goes on from that very place, whichever way you turned the view since. A ring shows where, before the pen is down. `J` turns it off and on.",
			"An open ring, kept still, becomes part of a circle, or of an ellipse where it is seen aslant, and stays as open as you drew it. **Circle** or **Ellipse** closes it, and a closed one can be opened.",
			"**Edit** in Sketch, on `1`: press a line and a few points show. Drag one, or pull the line anywhere; twice on it puts a point more, twice on a point takes it. Move, Rotate and Scale are for all of it, on `2`, `3` and `4`, and its colour, size and strength change with the usual buttons. Lines joined to it stay joined.",
			"**With its notes**, in Save as RBXM: the notes and drawings by a model go into its file, Roblox Studio shows them, and they are in your sketch again when you put it in a place. Off unless you turn it on.",
			"**Scale** in a model's Properties, the same number as in Roblox Studio. The Scale tool writes it too, and its hint shows it. A rig's joints now grow with it, so it holds together in the game.",
			"Isolated and looked at straight along an axis, a piece is drawn flat, with the grid behind it.",
			"Tiled duplicates has an **Isolate** button: the piece and its copies alone, each in its cell.",
			"**Show keys**: hold a key and a row in the corner shows what it does with the mouse or pen there. `?` shows them all the time. Settings › Workspace › Show keys.",
			"**Orthographic**, on `Num 5` and in the 3D view's menu under the axes: no perspective, to check what lines up. What you look at keeps its size, and `Num 5` again gives your view back.",
			"**Speed** counts for moving the view by a drag too: `Shift` and a drag, the middle button, and Move beside the axes.",
			"**The number pad turns the 3D view**, in every mode: `Num 1` front, `Num 3` right, `Num 7` top, `Num 9` round to the other side, and steps, nearer and farther on the rest. It no longer picks tools there: the number row does.",
		],
		changed: [
			"New examples: **Aemoria**, in legendary detail for enthusiast workstations, and **Aemoria (Low Detail)** for every other device; and **Cliffside Haven Sketches**, a city with its sketches still in it.",
			"Roswaal Light and Roswaal Dark are now **Classic Day** and **Classic Night**, and Follow the system is **Classic System**. Only the names are new.",
			"Words on a button in the accent's colour are dark where white was hard to read, in every theme but the Classic ones.",
			"The example Cliffside Haven is now **Quiet Shrine**, and its stilts reach down into the lake. A project you made from it stays as it is.",
			"Aemoria, Aemoria (Low Detail), Cliffside Haven Sketches and Quiet Shrine are by MayLizbeth and Claude, under CC BY 4.0: do anything you like with them, and keep the credit. Each says so on its sheet, and has the licence in its folder. The same goes for Aemoria on the front page.",
			"Handles, outlines, light ranges and other gizmos are solid, with a dark edge, and show clearly on any background. Behind parts, they show fainter.",
			"The handle under the pointer is drawn thicker. The one held turns white, and the others thin out.",
			"Tiled Duplicates outlines each copy before it is made.",
			"Undoing or redoing a property shows in the 3D view as you press.",
			"Several undos pressed quickly are made together, and the place is written once.",
			"Changes to a place take less time, most of all to one property.",
			"Duplicating, grouping, tiling, deleting and moving, and undoing them, send the 3D view only what changed.",
			"The 3D view's readout names the quality level by its number alone.",
			"**Save as model…** is now **Save as RBXM…**.",
			"New in the Rendering panel's Tests, off: Leave out parts under a pixel. It aims to make large places seen from afar faster. WebGPU and WebGL2.",
		],
		fixed: [
			"On the website, a change made just before you open a folder stays in its own project. It was written into the folder, over a graph of the same name.",
			"A line drawn just before you open another project on the website is kept with its own place, and not put into the other one's sketch.",
			"A new project with the name of one you deleted starts empty. The old one's sketch and shapes lay in it, and what you drew there was not kept.",
			"With two tabs open on an installed Roswaal, a change made in one just before the other opened another project was written into that project, over a graph of the same name. It no longer is, and the tab says which change was not saved.",
			"Opening another project no longer ends in a message that the daemon moved to it. A second tab is still told, in fewer words.",
			"A Model dragged past others stays on its ground, and is no longer put on the roof the pointer happens to be on. Hold still over the roof for a moment to set it there. Nor is it put on what Terrain hides, and in a second window it rests on Terrain too.",
			"A second window no longer says that a part was changed meanwhile, where the change was undone.",
			"The docs and Node Design open where Roswaal is installed under a folder whose name starts with a dot, as `nvm` has it.",
			"`Ctrl` + `S`, easily pressed while flying, no longer opens the browser's Save As.",
			"**⋯** on a theme of your own, in Settings, opens its menu. The menu opened behind Settings.",
			"`Esc` closes a menu in the projects panel, and no longer the panel with it.",
			"Exporting a very large place with its sketches takes less memory and less time. The second export could close the page. Memory no longer grows with each edit.",
			"A project exported as .zip opens again with its place when the place is over 8 MB. The place was left out.",
			"The pencil can be read on an iPad: lines by an Apple Pencil are firmer and no longer full of gaps.",
			"In 3D, a ring kept still stays as you see it, also where it began on a hillside: seen from above it lies level.",
			"`Alt`, let go of after turning the view, no longer opens the browser's own menu.",
			"**Sketch** or **Sculpt** pressed while a large place is still opening goes there as soon as it can.",
			"Tiled duplicates' arrows keep their size as the camera moves nearer or further.",
			"**Pen** in Sketch and Sculpt has **Pencil Settings…** where Pressure and Tilt were. What you had set there is kept.",
			"A place's last light, image or effect goes from the 3D view as soon as it is turned off.",
			"Undo and Redo work with DataModel closed. Delete, Duplicate, Group and Insert no longer open it.",
			"A part inside another part moves with the handles when both are picked, and Delete and Duplicate work on what is picked along with a service.",
			"A pivot can no longer be moved with Select out: Select turns Pivot off. Settings › Editing places › Keep Pivot on after Select has it carry on with Move or Rotate.",
			"A Camera can be grouped or tiled. Only Workspace's own Camera cannot.",
			"Below the map, inside a hill or in an empty cave under a lake, the 3D view is no longer drawn as if under water.",
			"In a place where nothing moves, the light from the sky is right after an edit without moving the camera, and shaded sides no longer open dark for a moment. WebGPU.",
		],
	},
	{
		version: "1.1.0-rc.32",
		date: "2026-12-24",
		headline: "Release candidate 32: a memory bar, and speed to try.",
		added: [
			"**Memory bar**: Settings › Graphics and the Rendering panel show the memory in use, about how much the 3D view uses, and the total. On the website, the 3D view's part, and a rough total where the browser gives one.",
		],
		changed: [
			"Undo and Redo pressed back and forth quickly keep up: a pair that cancels out is not written to the place.",
			"Quality's Levels 22 to 25 are headed Roswaal Exclusive, and Level 21 is Standard.",
			"The app and docs say more plainly what each thing does, in their own words.",
			"New in the Rendering panel's Tests, all off: Tight strokes, Oil: small shader, Oil: half-size paint and Rest painted views. They aim to make painted looks faster and cooler on tablets. WebGPU.",
			"Five more in Tests, all off: Terrain lights from the grid, Shaders without debug views, Rest under moving water, Water built for its switches, and Skip glow with no Neon in view (WebGL2).",
			"Automatic picks the depth path for a still camera more accurately. Each device measures again once.",
			"The Rendering panel's steps and debugging presets no longer turn Tests on.",
		],
		fixed: [
			"Sketch lines no longer leave ghosts behind them when the view runs slowly.",
			"PainterlyEffect's strokes settle as quickly at a low frame rate as at a high one.",
			"With a folder open on the website, the browser's last project is listed under its own name. It had been shown as the folder, as if it were gone. No project was lost.",
			"A refresh on the website opens the project you were in, and not a folder you had left.",
			"The projects list stops saying that your last project is open in another tab once it is not.",
			"Duplicate finds the nearest clear space above in a place with Terrain.",
			"Terrain gets wet, snowy or shaded by clouds as soon as you turn them on.",
			"A search in Settings that finds nothing says so.",
		],
	},
	{
		version: "1.1.0-rc.31",
		date: "2026-12-24",
		headline:
			"Release candidate 31: tiled duplicates, groups, phone layouts, and Settings in fewer words.",
		added: [
			"A phone held upright has the 3D view's bar: the four tools, Undo, Redo and More.",
			"**Tiled duplicates**: repeat what is picked as a line, a grid, stairs or a ring. Drag the arrows or type the numbers, and see the copies before you make them. They go in a Folder with the original, in one step to undo.",
			"**Group**, **Group as Folder** and **Ungroup**, in the 3D view's menu and DataModel's, or with Ctrl+G, Ctrl+Alt+G and Ctrl+U (Cmd on a Mac). One step to undo.",
			"A phone held sideways has the 3D view's tools down its two sides, and touch sticks appear where your thumbs land.",
			"Hide, on a phone held sideways, leaves Move, Rotate, Scale and Undo, for more of the view.",
			"On a touch screen, the sticks and Up and Down can be moved to where your thumbs rest: Settings › Editing places › Touch controls. Upright and sideways are saved apart.",
			"On a Windows laptop's trackpad, two fingers turn the 3D view's camera, with Shift pan it, and a pinch zooms. Alt, Shift and a drag pans too.",
			"Up and Down can follow the camera's own up, with E and Q: Vertical or Camera, in the card behind the axes button.",
			"A project open in another tab says so across its picture in the gallery.",
			"A banner says when the website was updated while a page was open, with Refresh, which saves first.",
		],
		changed: [
			"Settings says what each setting gives you, in fewer words, and some have clearer names.",
			"On WebGL2 in Chrome and Edge on Windows, each pixel of the 3D view takes less work to draw.",
			"On a Windows laptop with a Snapdragon processor, Render scale is Dynamic by default.",
			"On WebGL2, Dynamic render scale holds the display's frame rate, and no longer goes back and forth between two sizes.",
			"On an iPad held upright, the row over the 3D view's bar is in the middle, as the bar is.",
			"Duplicate puts the copy in the nearest clear space straight above the original, and not to one side of it.",
		],
		fixed: [
			"Branch, While Loop and the Inspector no longer call `if local` and `while local` a beta.",
			"A change made right after picking hundreds of instances no longer waits for Properties.",
			"Undo is no longer greyed out after an edit when a project's place is opened again.",
			"How many are picked is said in full beside the cross, on a full-size iPad too.",
			"With Start with the last project on, a second tab opens on the gallery when another has the last project, and not on an empty one.",
			"An old copy of the website kept by the browser opens on the projects gallery, and not on the start page of an installed Roswaal.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-rc.30",
		date: "2026-12-23",
		headline:
			"Release candidate 30: one tab to a project on the website, Duplicate for several, and a deletion that no longer picks others.",
		added: [
			"The website opens a project in one tab at a time. A second tab says where it is open and can take it over, and the first then saves nothing more.",
			"Duplicate puts the copy beside the original, where you can see it. Duplicate in place puts it exactly where the original is. Both are in the 3D view's and DataModel's menus, and take several at once as one step to undo.",
			"A cross beside what is picked clears the selection.",
			"Settings › Canvas › Flip trackpad sideways and Flip trackpad up and down, each on its own, in place of Invert orbit.",
			"Keep axes on screen, in the View card: the axes alone, with nothing behind them.",
		],
		changed: [
			"With a mouse too, the 3D view's axes are behind their button.",
			"The website keeps the newest five backups of each place.",
			"The website keeps a project once something in it changes, and not the demo it opens with.",
		],
		fixed: [
			"Deleting several parts no longer picks others with the same name, which the next Delete would have taken.",
			"Undoing and redoing quickly no longer outlines the wrong part.",
			"A project imported beside a copy of itself draws its place at once, and so does the first when you go back to it.",
			"The last project, picked from the gallery after a reload, opens on its place where Open a project on says to.",
			"Two quick taps on rows next to each other in DataModel no longer open Properties and let go of what was picked.",
			"The row over the 3D view's bar stays clear of the touch sticks, on a 13-inch iPad held upright and an iPad Mini on its side too.",
			"A project you choose not to open no longer says it could not be opened.",
			"The website says so when the project kept before rc.29 could not be moved, and gives a moved one no date.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.29",
		date: "2026-12-23",
		headline:
			"Release candidate 29: the website keeps every project until you delete it, and fixes from trying the New Layout on an M2 iPad.",
		added: [
			"The website keeps your projects side by side in this browser, with the size of each and a Delete. Opening an example, a zip or a new project no longer deletes the one before it.",
			"The projects list says how long the browser keeps them: Safari can delete them after 7 days of use without opening Roswaal. It also shows the size of downloaded Roblox assets, with Clear.",
			"A project records the newest Roswaal that has saved it, as `savedWith` in `roswaal.json`. Opening one saved by a newer Roswaal asks first, and a canary or release candidate asks before opening an older release's.",
			"The View card says how the view is drawn, and Keep readout on screen shows its figures while you fly.",
			"Settings › Workspace › DataModel row height, from 24 to 48 pixels.",
		],
		changed: [
			"In the New Layout, a tap on the 3D view puts the Rendering panel away, as it does the others.",
			"The New Layout's Build menu says Build project.",
			"Box belongs to Select: choosing another tool turns it off.",
		],
		fixed: [
			"The website says so when the browser refuses to store a project, and asks before leaving one it could not keep.",
			"A place's save cut off part-way leaves whole files: backups are written as safely as the place, and a place open in another program keeps the new version beside it until it is written.",
			"A stored project whose place could not be read is left as it is, where its next change could have deleted the place.",
			"The picked row in DataModel is as tall as the others on a touch screen, so the rows under it stay put.",
			"The buttons beside DataModel's filter are the same size.",
			"The buttons over the 3D view's bar are solid while pressed.",
			"A graph's selection bar sits by what is picked with an iPad held upright.",
			"The node menu stays above the on-screen keyboard.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.28",
		date: "2026-12-23",
		headline:
			"Release candidate 28: several instances changed at once in Properties, picked by a tap in DataModel, and Studio's keys for picking several.",
		added: [
			"The New Layout is on by default, in the graph editor and the place editor. Settings › Workspace › New Layout switches back to the Legacy Layout, and a one-time notice says so.",
			"The 3D view has a new bar in the New Layout: the most used tools in one bar, a row over it for what is picked and the tool's options, and the axes, camera position and speed at the top right.",
			"Duplicate, Delete and Insert are on the 3D view's bar.",
			"In the New Layout, the Roswaal mark opens a menu: Projects, New project, the Editor, Node Design and Docs windows, and Settings. It replaces the three buttons beside it, and is a sheet on a phone.",
			"New project… can be started from Node Design and Docs.",
			"Several instances picked: Properties shows what they share and changes them all at once, as one step to undo. Values that differ show —. A Roswaal object's setting and a property of the same name are one row, so a BloomEffect and a SketchbookEffect are turned off together.",
			"DataModel on a touch screen: Add to selection beside the filter, and each tap adds a row or takes it out.",
		],
		changed: [
			"Settings opens on the page you had open last.",
			"Settings' close button has a strip of its own beside the page's title, and is larger on a touch screen.",
			"DataModel picks as Studio does: Ctrl or Cmd adds a row or takes it out, Shift picks a run, and Ctrl + Shift adds the run.",
			"In the 3D view, Shift + click adds to what is picked or takes out, as Ctrl + click does and as in Studio. Alt + click picks the part.",
			"In the 3D view, Ctrl + Alt + click, Cmd + Alt on a Mac, adds the part itself or takes it out, also with Settings › Editing places › Alt-click stepping in a Model at a time.",
		],
		fixed: [
			"The 3D view's bar rises above the on-screen keyboard as it slides up, not only once something is typed (an A12X iPad).",
			"WeatherEffect: on a touch screen, edge drips reach a roof's edge seen from the ground from Level 13, not only from Level 22.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.27",
		date: "2026-12-23",
		headline:
			"Release candidate 27: drips along a top roof's edge again; adornments show every property and an unset Adornee adorns the parent; references picked in the 3D view; Outline Mode for the selection; a project with a place and no graphs opens on its place; adding to a picked part from its menu; and one row height for every menu.",
		added: [
			"An adornment with no Adornee is drawn round its parent part, or its parent Model where the class takes one, and Properties shows Adornee as Auto: Parent. In a game it draws nothing until Adornee is set.",
			"A reference in Properties has a pick button: tap or click an instance in the 3D view or DataModel to set it, or Cancel. Only instances it can take are picked, and a Model's PrimaryPart only among its own parts. × clears it.",
			"A DataModel row dragged onto a reference in Properties sets it, when the reference can take that instance.",
			"Faces and Axes are changed in Properties, a toggle for each face or axis.",
			"Settings › Workspace › Open a project on: a project with a place and no graphs opens on its place; or always on the place, or always on the graphs.",
			"The 3D view's menu for what is picked has Add Part, Add… and Insert model…, under Add to and the instance's name. What they add goes in the instance the press was on, where you pressed, and is picked.",
			"Settings › Workspace › Menu row height: 28 to 56 pixels, in steps of 4, for every menu at once. 44 on a touch screen and 28 with a mouse until it is set.",
			"Settings › Editing places › Outline Mode: Outline Silhouette, Axis-Aligned Bounds Box (as before) or World Aligned Bounds Box.",
		],
		changed: [
			"Every menu has rows of one height: DataModel's and Project's are 44 pixels tall on a touch screen, as the 3D view's are.",
			"Hidden edges is off by default.",
		],
		fixed: [
			"SelectionBox, SelectionSphere, SurfaceSelection, the handle adornments, Handles, ArcHandles and ForceField show their whole property list in Properties, Adornee and Visible among them, with Studio's defaults for a new one.",
			"A SelectionBox or other 3D adornment added in Roswaal no longer gets a 2D GUI's AutoLocalize and SelectionBehavior properties.",
			"On WebGL2 with FXAA, SMAA or TAA, the selection outline no longer disappears with Hidden edges off.",
			"WeatherEffect from Level 22: drips hang along a top roof's edge as along a lower one's, fall onto the lower roof and drip again from its edge, and no longer fall from a steep roof's tiles farther off.",
			"On Windows, a capture, a benchmark's results or a settings profile downloads, instead of opening Windows' share sheet, which saved nothing.",
			"A thumb held hard on a touch stick no longer starts a text selection, its loupe or a zoom in Safari.",
			"A colour past 0 to 1, such as a light's Color at 2, 2, 2, is shown in Properties and no longer clamped to 1 by the colour picker.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.26",
		date: "2026-12-22",
		headline:
			"Release candidate 26: the 3D view opens where you left it; no rain inside a house from Level 22; soft shadows on a WaterEffect's water; SelectionBoxes, handle adornments and ForceFields drawn; and Settings' Editing places page.",
		added: [
			"SelectionBox, SelectionSphere, SurfaceSelection and the handle adornments are drawn in the 3D view: Box, Cone, Cylinder, Sphere and LineHandleAdornment, Handles and ArcHandles, with their Adornee, Color3, Transparency, AlwaysOnTop, Shading and ZIndex.",
			"A ForceField with Visible on wraps its Model's parts in Roswaal's ForceField look.",
		],
		changed: [
			"Settings' Place Editor page is now Editing places, in three groups: The place, Saving and In the 3D view. The Place Editor page under Extensions keeps its switch and the renderer's settings.",
		],
		fixed: [
			"The 3D view opens where you left it, after saving and reopening a place or reloading the page, instead of at the place's starting camera. Kept in this browser for each project and place.",
			"Rain no longer falls inside a house from Level 22, and drips hang from every roof's edge, a lower roof's under a higher one's included.",
			"With a WaterEffect, shadows on water are soft, as Studio draws them, not stepped, and the shadow on the ground under the water shows through it less.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.25",
		date: "2026-12-22",
		headline:
			"Release candidate 25: PainterlyEffect holds still; rain reaches further and puddles mirror the place from Level 22; the pond's water level as Studio's; Defaults and Custom in every preset list; and deleting without a question.",
		added: [
			"Settings › Place Editor › Ask before deleting, off by default: deleting instances no longer asks first, as a deletion is one step to undo. Instances whose scripts are linked to project files still ask.",
			"WeatherEffect from Level 22: drips reach 50 studs from the camera, 75 from Level 24, and fall from a lower roof's edge under a higher roof.",
			"WeatherEffect from Level 22: puddles are larger and deeper, form only on level ground, and mirror the place near them.",
		],
		fixed: [
			"The colour picker keeps inside its own edge on an iPad, and opens clear of the Properties panel beside it.",
			"A Roswaal object's Preset list always has Defaults and Custom. Custom puts back its own settings from before a preset replaced them, kept in this browser for each project.",
			"Terrain's water stays level where it meets the shore, as Studio's does: Cliffside Haven's garden pond no longer slopes down into the rock at its back, and its shallows show over the rock under them instead of fading out.",
			"PainterlyEffect holds still as the camera moves: strokes on lanterns, lit window panes and other small bright or thin things no longer flicker, turn or change colour from frame to frame.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.24",
		date: "2026-12-22",
		headline:
			"Release candidate 24: PainterlyEffect; a menu on empty space and a readout while dragging; Roswaal's own colour picker; rain off the eaves; videos that keep up on an iPad; and a garden pond that looks like one.",
		added: [
			"PainterlyEffect: the place painted in brush strokes laid on its surfaces, broad ones first and finer ones where there is detail, after Dragon Valley by Mattydou and Opus 5.6.",
			"Rendering › Inspect's start log says how each video recording went: the frames drawn, encoded and dropped, and each step's time a frame.",
			"A menu on empty space in the 3D view, with a tool on: right-click, or hold a finger still and let go. Add Part, Add… and Insert model… put what they add where you pressed.",
			"While a Move, Rotate or Scale handle is dragged, how far it has gone shows by the pointer, signed on its axis: +12 X, −4.5 Y, +45° Z, or ×1.50 for a model scaled whole.",
			"Settings › Place Editor: Enable Place Editing, Number repeated names, Fast Export, Selection outline, Hidden edges, Alt-click and Gizmo size, moved from Workspace and Graphics.",
			"WeatherEffect's EdgeDrips and DripAmount: rain runs off roof edges, rails and ledges in lines of drops that fall and splash below them.",
		],
		fixed: [
			"Copy as JSON writes what Studio's own writes for the same instances: each property a new instance does not hold, a script's Source, an attachment's frames and a decal's Texture.",
			"A browser too old for Roswaal, such as Safari 14, is told so in words, with what to update, instead of stopping on a script error.",
			"Automatic starts a computer with four threads or fewer, such as a 2015 MacBook, at Level 6, and goes four levels down at once when frames take over a tenth of a second.",
			"A CloudEffect's Height moves its CloudLayers too, where they keep their type's own height; with IgnoreTerrainClouds it moved nothing.",
			"WebGL2 at Levels 1 to 12 no longer draws the eight near sky maps, which nothing there reads, each time the camera goes somewhere new or the place changes.",
			"On a computer with four threads or fewer, such as a 2015 MacBook, WebGL2 no longer draws the sky's maps again in the middle of a camera move each time terrain's detail changes or the camera goes somewhere new: they are drawn once it rests, and the sun's shadows one map a frame while it moves.",
			"Moving the camera costs the page less on every frame: the corner's axes are moved rather than built again, and the list of what is held on the GPU is made only when something reads it.",
			"A video recorded with WebGPU, as in Safari on an iPad, keeps up with the view instead of recording about 3 frames a second.",
			"Changing a colour in Properties no longer closes Safari on an iPad: colours are picked in Roswaal's own colour picker, written once when you press Done.",
			"WaterEffect draws a small pond, such as Cliffside Haven's garden pond, with foam along its shore and its bed showing through, not as a white sheet from bank to bank.",
			"The 3D view's menus have rows 44 points tall when a finger opens them.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.23",
		date: "2026-12-22",
		headline:
			"Release candidate 23: A menu for what is picked, the Delete key and Copy as JSON; grass as Studio draws it; a picked Folder's handles; and skies of your own.",
		added: [
			"A Rotate ring dragged fills from its middle to the ring as far as it has turned, snapped, each full turn laid over the last.",
			"A menu for what is picked in the 3D view: hold a finger still and let go, or right-click. Properties, Copy as JSON, Save as model… and Delete, as in DataModel.",
			"Copy as JSON, in both menus: what is picked as Studio's Copy as JSON writes it, to paste into Studio.",
			"Delete takes every instance picked, as one step to undo.",
		],
		fixed: [
			"The Delete key deletes what is picked in DataModel or the 3D view, and Backspace on a Mac.",
			"The class picker's rows, groups and search are 44 points tall on a touch screen, and taller on a computer.",
			"DataModel opened after a pick in the 3D view picks that instance and scrolls to it; rc.20's fix for this never took effect.",
			"CloudEffect draws its CloudLayers and Overcast with no Clouds under Terrain, with them off, or with their Cover too low: a sky of one's own no longer needs Terrain's Clouds showing.",
			"A picked Folder, such as the one a model file inserts, moves, turns and scales the parts and models in it as one, and a tap on a handle no longer picks what is under it. Edit Pivot is greyed for a Folder, which has no pivot.",
			"Textured grass, a Roswaal fix in Rendering, on at Level 25: Terrain's grass blades in the Grass material's texture.",
			"Terrain's grass matches Studio's: large flat blades in the Grass colour, untextured, darker at the root, as tall as Studio's for the GrassLength, and drawn to 240 studs from Level 15, 120 on a touch screen.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.22",
		date: "2026-12-22",
		headline:
			"Release candidate 22: SketchbookEffect's Painterly preset, Roswaal's first community contribution; Scale for models, a pivot that turns, and parts that rest where they are dragged.",
		added: [
			"SketchbookEffect's Painterly preset: oil strokes down each surface in cool shade and warm light, with no lines, after Dragon Valley by Mattydou and Opus 5.6, Roswaal's first community contribution.",
			"SketchbookEffect's StrokeAlong (Contour or Slope) and StrokeTaper for oil, and PainterlyLight with ShadowTint, LightTint and BandTint.",
			"Scale's handles scale a model, or several things, whole, from the far side or the middle, as one step to undo.",
			"Edit Pivot's Rotate rings turn the pivot, and Move's and Rotate's handles stand at the pivot, turned as it is.",
			"Plane, with the snaps: a part dragged by itself slides across its own height.",
			"Settings › Graphics › Gizmo size: the handles from 0.1× to 10×.",
		],
		fixed: [
			"Scale's handles drag on an iPad: a model picked was grey, and Both sides now shows whenever Scale is chosen.",
			"A part dragged over Terrain rests on it, and one dragged onto a sloped part turns flush with it.",
			"Scale is greyed while Edit Pivot is on, and handles that cannot drag say why over the view.",
			"Box shows on an iPad with a trackpad attached.",
			"The 3D view's bar rises above the on-screen keyboard while one of its fields is being typed in.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.21",
		date: "2026-12-22",
		headline:
			"Release candidate 21: Move, Rotate and Scale handles that drag, box select with a finger, terrain without repeating rows, and a cheaper oil painting.",
		added: [
			"The Move, Rotate and Scale handles drag, snapped to the bar's steps: Move slides what is picked, Rotate turns it, and Scale resizes one part, both sides with Ctrl or Both sides. Each drag is one step to undo.",
			"Edit Pivot's arrows move a part's PivotOffset or a model's pivot.",
			"Box in the 3D view's bar, on a touch screen: one finger draws a box that adds to what is picked, and a tap adds or takes out.",
		],
		fixed: [
			"Edit Pivot draws one gizmo at the pivot, not Move's and Rotate's handles and the pivot's own axes at once.",
			"A finger on a part inside what is picked drags everything picked.",
			"Terrain's natural materials, such as Grass, Rock and Sand, no longer show their texture repeating in rows, from Quality Level 10 (Level 22 on a touch screen).",
			"SketchbookEffect costs less GPU time with ShadingStyle Oil: the Oil painting and Thick oil presets' page takes 15 to 25% less on a desktop GPU.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.20",
		date: "2026-12-22",
		headline:
			"Release candidate 20: No more freezes on an iPad's first start or a new level, a redrawn WaterEffect, Overcast, video at the view's frame rate, and place editing that asks only when it is off.",
		added: [
			"WaterEffect: BandDepth, BandSoftness and BandWobble for the water's colours; FoamSoftness, FoamBreakup, FoamLines and FoamSpeed for its foam; Bubbles and BubbleSize; and HighlightStyle (Sparkles, Stars or Streaks) with Highlights.",
			"Anime water takes Outline, and up to six Bands.",
			"CloudEffect's Overcast, 0 to 1: dims the sun, softens shadows, greys the sky and thickens the clouds.",
			"CloudEffect's IgnoreTerrainClouds: draws its CloudLayers without Terrain's Clouds.",
		],
		fixed: [
			"Turning on a WeatherEffect's Wetness or SnowCover, or a CloudEffect's Shadows, no longer stutters while their shaders build: the place is drawn without them until they are ready.",
			"A project started from an example shows the example's picture in the gallery until it has one of its own.",
			"The gallery's Settings button keeps its size on an iPad held upright, and the bar's buttons no longer overlap there.",
			"Quality Levels 22 to 25 draw terrain in finer detail farther from the camera, up to 2.5 times the triangles at Level 25.",
			"The editor's host rejects a malformed binary request instead of reading it.",
			"Modify DataModel Instances is now Enable Place Editing. With it on, a change no longer asks first; with it off, a change you try asks to turn it on.",
			"An instance you add, duplicate or insert from a model file is picked in DataModel and the 3D view, and shown in Properties.",
			"WaterEffect no longer draws sheets of foam over a lawn or bank beside the water, or out on the water under a cliff that leans over it.",
			"Anime and Cartoon water's colours have smooth edges: a narrow pit in a lake's floor no longer shows as a dark block.",
			"Signed out, Studio's default Sky no longer counts as 4 assets needing Sign in with Roblox, which the asset card said again after an edit.",
			"Signed out, a place with Studio's default Sky draws a sun again: the sun made by Roswaal stands in for the default sun image until it can be downloaded.",
			"The 3D view orbits round the point it looks at, not round what is picked. F brings what is picked there.",
			"DataModel scrolls to what is picked in the 3D view, also when it was hidden or not yet open at the time.",
			"On an iPad or a Mac, a quality level's shaders are compiled one at a time: compiled together on a first start at Automatic, they stopped the whole page for about 15 seconds.",
			"On an iPad or a Mac, every shader is compiled one at a time, whatever asks for it: choosing Level 25 with Safari's cache cleared no longer freezes the page.",
			"The camera's Speed is a slider, as Properties' numbers are: drag it, or tap it to type.",
			"Capture records video at the view's frame rate, up to 60 a second, in the format the device encodes best, with Format, Match view and Automatic quality in its settings: an iPad recorded 12 frames a second.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.19",
		date: "2026-12-22",
		headline:
			"Release candidate 19: A safer first start after an update, and SketchbookEffect's focus.",
		fixed: [
			"A place's textures wait while its shaders are still being built, however long that takes: on an iPad, the first start after an update could freeze when they loaded over shaders still compiling.",
			"SketchbookEffect's focus ends in one broken line at TransitionStyle Automatic: a large ball no longer leaves walls and floors near its edge in painted and bare patches.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-rc.18",
		date: "2026-12-22",
		headline:
			"Release candidate 18: A projects gallery for every screen, with search and Settings.",
		added: [
			"Search the projects gallery by name or tag, and filter it by tag with the button beside the search.",
			"Settings in the gallery: the gear beside Done, and the first entry under More.",
		],
		changed: [
			"Roswaal starts at the projects gallery. To reopen the last project instead, turn on Show last project on startup in Settings (it was On opening Roswaal).",
			"On a phone, Open, New and More sit in a bar at the foot of the gallery, and their menus open as sheets.",
			"Done is blue. On the website, before a project is chosen, it is Back, to the front page.",
			"More lists the open project's entries only while there is one, under This project, and the other windows under Go to.",
		],
		fixed: [
			"The gallery's top bar fits a phone: Done is no longer cut off.",
			"The gallery's menus stay on screen on an iPad.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.17",
		date: "2026-12-21",
		headline:
			"Release candidate 17: Models in and out of a place, and a set of tiles to build with.",
		added: [
			"Insert model… on an instance's menu in DataModel puts a .rbxm or .rbxmx in it. A file can be dragged onto a row or onto the 3D view too.",
			"Save as model… downloads an instance, or every one picked, as a .rbxm.",
			"Cliffside tiles: the 107 building tiles Cliffside Haven is made from, as a .rbxm under 0BSD.",
		],
		changed: [
			"Cliffside Haven has a second floor, a spiral stair, furnished rooms and a garden. It is an example in progress: more of it comes in later versions.",
			"Roswaal objects, Sketchbook effect, Capture and Preview GlobalWind are on a page of their own in Settings, Experimental.",
		],
		fixed: [
			"Dark walls no longer stand in water, or out of other thin terrain, along straight lines.",
			"WeatherEffect's wet and snowy surfaces, and CloudEffect's shadows, are drawn in places with lights in them (WebGPU).",
			"Corner wedges face the same way as in Studio.",
			"Terrain's textures no longer smear into streaks on sharp ridges and spurs.",
			"Water is lit by the sun and takes shadows, and WaterTransparency hides what is under it as in Studio, at any depth.",
			"MistEffect seen from above fades in below the horizon instead of starting in a line.",
			"SpotBlacks fills dark terrain in brushed shapes, not in triangles.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.16",
		date: "2026-12-21",
		headline: "Release candidate 16: A gallery of projects and examples, on the Roswaal mark.",
		added: [
			"Examples in the web app, on any device: Cliffside Haven, a mountain house over a lake in 3D; First graph; and Lune scripts. None needs a Roblox sign-in.",
			"Projects show a small picture, their kind and what is in them.",
		],
		changed: [
			"The Roswaal mark opens a full-window gallery: your projects, then the examples. Open, New project and More are at its top; Export, Start again and the start page are under More.",
			"Opening an example shows its place or its first graph.",
		],
		fixed: ["The start page opens again from an open project, in an installed Roswaal."],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.15",
		date: "2026-12-21",
		headline: "Release candidate 15: Steep Grass shows bare earth, as in Studio.",
		changed: [
			"Grass terrain is drawn as bare earth where it is too steep to hold grass, as in Studio.",
		],
		fixed: ["Rain no longer leaves pale patches on hillsides."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-rc.14",
		date: "2026-12-21",
		headline:
			"Release candidate 14: Ground stays dry under Glass roofs, and which devices the 3D view is for.",
		added: [
			"The docs say which devices the 3D view is tuned for. Roswaal's effects are intended for a Mac or iPad with an M1, a Windows x86 PC as fast, or better. Windows on Arm and ChromeOS are experimental.",
		],
		fixed: ["Ground under Glass and other see-through roofs stays dry, and free of snow."],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.13",
		date: "2026-12-21",
		headline: "Release candidate 13: Oil paint for SketchbookEffect.",
		added: [
			"SketchbookEffect paints in Oil, a ShadingStyle whose brushstrokes follow each surface. StrokeSize, StrokeFlow and Impasto set the strokes and how thick the paint is, for the page or for a part by SketchbookStyle.",
			"The PaperType Canvas, and two presets: Oil painting and Thick oil.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.12",
		date: "2026-12-21",
		headline:
			"Release candidate 12: Studio's colours and shade, more SketchbookStyle settings, grass under SketchbookEffect, and rain that stops at roofs.",
		added: [
			"SketchbookStyle and SketchbookMaterialProperties set more of SketchbookEffect's look for a part, model, material or cloud: Intensity, Palette, LineInk, LineDetail, HatchBy, SpotBlacks, SpotColor, Boil, AerialPerspective and the transparencies.",
			"Grass is painted under a SketchbookEffect.",
			"CrackedLava terrain glows from Level 22, by WebGPU.",
			"The Rendering panel's views show terrain's water.",
		],
		changed: [
			"Colours match Studio's more closely: vivid colours are deeper, and shade under open sky is bluer.",
			"Places saved with Compatibility lighting are drawn in the Retro look, as Studio opens them. The file is unchanged.",
			"An Altocumulus layer's outlines go round patches of cloud, not each small one.",
		],
		fixed: [
			"Rain, snow and sleet stop at roofs, bridges and terrain, and blow in at doorways with the wind.",
			"Caves and overhangs in terrain were as bright as open ground.",
			"Ambient and OutdoorAmbient were too strong outdoors in 1.1.0-rc.11 where EnvironmentDiffuseScale is low, and its light on faces turned from the sun showed outside the Retro look.",
			"Moving over grass no longer stalls the view for a moment.",
			"Triangle density showed all terrain as the heaviest possible.",
		],
		watch: ["Ground under a Glass roof still looks wet.", "Expanded Terrain is not drawn."],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.11",
		date: "2026-12-21",
		headline:
			"Release candidate 11: Terrain where Studio puts it, smooth WaterEffect bands, ColorShift, and Transparency and SketchbookStyle for clouds.",
		added: [
			"Terrain materials take Studio's shapes: Brick and WoodPlanks in cubes, Concrete, Pavement and Cobblestone in steps, and Rock, Basalt, Ice, Slate and CrackedLava rough.",
			"ColorShift_Top tints the sunlight. With GlobalShadows off, ColorShift_Bottom tints the light on faces turned from the sun.",
			"CloudEffect and CloudLayer have Transparency.",
			"A SketchbookStyle in Clouds, a CloudEffect or a CloudLayer gives those clouds their own lines, width, hatching and colour, or none: LineStyle None, for parts too.",
			"CloudEffect has its own icon.",
		],
		fixed: [
			"Terrain's surface was up to two studs inside Studio's. Hills, shores and distant ground now match, and a part inserted on Terrain rests on it.",
			"WaterEffect's colours and foam ran in square steps, and slid over the water as the camera turned.",
			"Shade was too dark in places whose Ambient is darker than their OutdoorAmbient.",
		],
		watch: [
			"Rock's bumps are as rough as Studio's but not the same ones, so a spot can be a stud or so higher or lower.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.10",
		date: "2026-12-20",
		headline:
			"Release candidate 10: Fire, Smoke and Sparkles, ColorGradingEffect, cloud layers, weather, mist, a lens and styled water, and Ctrl+I to insert.",
		added: [
			"Fire, Smoke and Sparkles are drawn, and ColorGradingEffect's Retro tonemapper.",
			"CloudLayer, inside a CloudEffect: stack more clouds of six types (Cumulus, Stratocumulus, Stratus, Altocumulus, Cirrus, Cirrostratus), each with its own height, colours and drift.",
			"WeatherEffect: rain, snow or sleet, wet ground with puddles, settling snow and splashes.",
			"MistEffect: mist that lies low in valleys and on water, glows toward the sun and drifts in wisps.",
			"LensEffect: vignette, film grain, colour fringes, lens dirt, distortion and letterbox bars, in screenshots and videos too.",
			"WaterEffect: Anime, Cartoon, Sketched and Painted terrain water, with foam at shores and round parts.",
			"Ctrl+I (Cmd+I on a Mac) in the 3D view or the DataModel tree adds an object to the selection, or Workspace; a new part lands in front of the camera, on a part or the terrain. Add Child does the same while a 3D view is open.",
		],
		fixed: [
			"A Clouds shows Cover, Density, Color and Enabled in Properties, and Workspace shows GlobalWind.",
			"Fire, Smoke and Sparkles show Heat, Size, Opacity and RiseVelocity in Properties.",
		],
		watch: ["Rain falls through roofs; the ground under them stays dry."],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.9",
		date: "2026-12-20",
		headline:
			"Release candidate 9: Terrain at every distance with its grass, Preview GlobalWind, CloudEffect, and SketchbookEffect's SpotColor, light inks and Watercolour edge.",
		added: [
			"Terrain and its water draw at every distance in coarser levels, so a whole map fits a tablet; materials blend softly into each other, and terrain blocks point lights.",
			"Grass on Grass terrain where Terrain.Decoration is on, near the camera.",
			"Settings › Workspace › Preview GlobalWind: clouds drift and grass sways with Workspace.GlobalWind, as in a running experience.",
			"CloudEffect, a Roswaal object in Lighting: Wind (Preview, Always or Off), a Drift of its own, Evolve, Height and soft cloud Shadows on terrain and parts.",
			"SketchbookEffect: SpotColor for spot blacks, LineInk Contrast (light lines over dark paint), and the EdgeStyle Watercolour.",
		],
		fixed: [
			"A light LineColor, SpotColor or hatching ink shows on the page instead of vanishing.",
			"A small EdgeFade leaves a thin border instead of a wide band, with every EdgeStyle and EdgeFadeShape.",
		],
		watch: [
			"Grass is not drawn under a SketchbookEffect yet. SpotBlacks no longer take LineColor: set SpotColor for a coloured fill.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.8",
		date: "2026-12-20",
		headline:
			"Release candidate 8: Terrain's water, steadier settings changes, a 30 Hz browser cap named, and captures that keep the selection's look.",
		added: [
			"Terrain's water, from WaterColor, WaterTransparency, WaterReflectance, WaterWaveSize and WaterWaveSpeed, with shorelines and a view from under it, by WebGPU and WebGL2.",
			'Live, the Profiler and the frame rate say when the browser holds the 3D view at 30 Hz: "Capped at 30 Hz by the browser: Low Power Mode may be on." Automatic doesn\'t step down for it, and a Benchmark run under it is marked.',
		],
		changed: [
			"Clouds stay still, as Studio's editor shows them; GlobalWind moves them only in a running experience.",
		],
		fixed: [
			"Changing antialiasing, half-size effects or adding a SketchbookEffect again no longer builds shaders it already has, and switching to SMAA no longer leaves its tables behind each time.",
			"A screenshot or video keeps what SketchbookEffect makes of the selection, and the view keeps it after the capture.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.7",
		date: "2026-12-20",
		headline: "Release candidate 7: the 3D view draws Terrain and Clouds.",
		added: [
			"Terrain: Workspace.Terrain's surface, built from the place file a block at a time, nearest the camera first, in its materials and MaterialColors, lit, shadowed and under SketchbookEffect and SSREffect, by WebGPU and WebGL2. Far blocks past what a device can hold are left out, and Properties says so.",
			"Clouds: a Clouds object under Terrain draws a cloud layer from its Cover, Density and Color, lit by the sun and moving with GlobalWind, at every Quality level.",
		],
		changed: [
			"On a Mac, a trackpad's sideways orbit turns the other way; up and down are as before.",
		],
		watch: [
			"Terrain water, detail at a distance, grass and blending between materials are still to come in later release candidates. Terrain can't be picked or edited yet.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.6",
		date: "2026-12-20",
		headline:
			"Release candidate 6: zooming in carries on through the orbit point, and Invert orbit.",
		added: [
			"Settings › Canvas › Moving around › Invert orbit: two fingers on a trackpad turn the 3D view the other way.",
		],
		changed: [
			"Zooming in past the orbit point carries the camera on forward instead of stopping 2 studs from it, so orbiting turns the same way close up as far out.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.5",
		date: "2026-12-20",
		headline:
			"Release candidate 5: a trackpad pinch zooms the 3D view smoothly in Safari on a Mac.",
		fixed: [
			"In Safari on a Mac, a trackpad pinch zooms the 3D view with the fingers instead of one step a pinch.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-rc.4",
		date: "2026-12-20",
		headline:
			"Release candidate 4: SketchbookEffect paints all but the selection, focuses on a point, and gains hatch styles, palettes and softer region borders.",
		added: [
			"Selection PaintExcept: the selection is drawn as the sketch alone and everything else is painted.",
			"FocusShape: Sphere paints a ball round the point FocusDistance ahead of the camera; Band keeps the earlier band of distances.",
			"TransitionStyle and TransitionWidth, under Transitions: how painted areas meet sketched ones at the selection, the focus and DistanceFade, from Automatic (as before) to Soft, Ragged, Hard or Hatched.",
			"HatchStyle Wavy, Zigzag, Engraving, CrossContour and Dashed.",
			"Palette Sanguine, Risograph, Pastel, Moonlight and Vintage, and the presets Red chalk and Moonlit.",
		],
		changed: [
			"LineFade Centre is solid at both ends and fades toward the middle; Ends still fades at the ends.",
		],
		watch: [
			"A SketchbookEffect focus now paints a ball round the point FocusDistance ahead of the camera. Places that already use FocusDistance are drawn this way unless FocusShape is set to Band, which keeps the earlier band of distances.",
			"Lines set to LineFade Centre in rc.2 or rc.3 now fade at their middles instead of their ends.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.3",
		date: "2026-12-20",
		headline:
			"Release candidate 3: large places with thousands of unions load, and SketchbookEffect keeps dark colours true.",
		fixed: [
			"A place with thousands of unions no longer stops the web editor's tab after Sign in with Roblox: each union asset is built once for all its copies, a slice at a time, and an edit reuses them.",
			"Past what a tab can hold, the rest of a place's unions are drawn as boxes in their colour and material, and the asset card says how many.",
			"SketchbookEffect no longer turns dark surfaces cyan, deep blue or magenta. Near-black tones are lightened in grey and keep the scene's hue.",
		],
		watch: [
			"Very dark surfaces under SketchbookEffect are a little paler and greyer than in rc.2.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-rc.2",
		date: "2026-12-20",
		headline:
			"Release candidate 2: SketchbookEffect's lines drawn as strokes, a style for each model, and new page edges.",
		added: [
			"Line controls on SketchbookEffect, under Lines: LineExtent stops a line short of its corners, LineFade fades it toward its ends or from its centre, LineOvershoot runs it past them, LinePressure tapers or swells it, and BrushTexture makes a Brush line Dry or Wet.",
			"SketchbookStyle, a Roswaal object for a Part or Model: Add Child… on one gives it and everything in it its own lines, hatching, colour and Keep, setting by setting. The nearest style wins, then the material's SketchbookMaterialProperties, then the effect.",
			"SketchbookMaterialProperties offers the same settings as SketchbookStyle. Keep is now Inherit, Keep or Paint, so a style can paint a part inside a kept model.",
			"EdgeStyle Bleed, Taped, Dry, Hatched and Stipple, and EdgeFadeShape Splash, Diagonal, Horizon and Grounded.",
			"Docs: Roswaal Technical, technical writing about how Roswaal works, with the specification as one part, and an article on how SketchbookEffect draws a page.",
		],
		changed: [
			"Touching parts' edges along one line are drawn as one stroke.",
			"A line takes the ink and style of the part in front.",
		],
		fixed: ["The strokes' drawing targets are let go when nothing on the page is stroked."],
		watch: [
			"A SketchbookMaterialProperties saved by this build keeps Keep as text. rc.1 and earlier canary builds read it as off.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-rc.1",
		date: "2026-12-20",
		headline:
			"Release candidate 1 for 1.1.0: Capture, SSREffect and SketchbookEffect in every build, and their Properties finished.",
		added: [
			"Capture, SSREffect and SketchbookEffect are on in every build, stable included. Settings › Workspace turns each off.",
			"A Roswaal effect's Properties say when the 3D view does not draw it, and what would: WebGPU, a higher Quality level, a setting in Settings, Enabled, or a place inside Lighting.",
			"With two effects of one kind, the first in Lighting is drawn and the others say which one it is. The same for two material objects for one material.",
			"SketchbookEffect's settings are under headings: Effect, Lines, Hatching, Colour, Paper, Framing, Depth and Motion. A closed heading shows a dot when a setting in it is changed.",
			"A setting that does nothing with the others as they are is dimmed, with when it is used written under it.",
			"The preset row names the preset the settings match, or Custom. Reset puts every setting but Enabled back in one step; a changed setting's name is bold, with a reset of its own.",
		],
		changed: [
			"SSREffect reflects sharply in Glass, Water, Ice, Marble, CeramicTiles, SmoothPlastic, Glacier and Foil.",
			"SSREffect's reflections fade out over a wider band toward the screen's edges instead of ending in a line.",
			"Versions can be release candidates: 1.1.0-rc.1 comes after every canary build and before 1.1.0.",
		],
		fixed: [
			"Parts left as they are by SketchbookIgnore or Keep, and an Ignore or PaintOnly selection, end at the page's edge instead of showing in the bare margin.",
			"The Selection fade shape fades at the screen's edges too.",
			"Screentone no longer shimmers on large floors in the distance.",
			"Lines on far and creased parts flicker less while the camera moves.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.420",
		date: "2026-12-19",
		headline: "SketchbookEffect: presets, quieter reflections, a sky style and a focus.",
		added: [
			"Presets for SketchbookEffect in Properties: Watercolour, Ink and wash, Manga, Pencil sketch, Sepia and Cyanotype, applied as one step and then edited freely.",
			"Reflections sets how much reflected light a page keeps, 0.3 to start; under a page, reflections show a soft tone of the sky instead of its images.",
			"SkyStyle leaves the sky as paper, paints it as a soft wash, or keeps it as the scene has it.",
			"FocusDistance and InFocusRadius paint the page fully only within a band ahead of the camera, ending in a broken wash edge nearer and farther.",
			"Selection: PaintOnly paints the selection alone, as KeepSelection did; Ignore leaves the selection as it is and paints the rest.",
			"A Roswaal objects page in the docs, with every setting.",
		],
		changed: [
			"The blue palette and its preset are named Cyanotype; places saved with the old names open as before.",
			"Flat, Gouache and Marker no longer push colour past the scene's own.",
		],
		fixed: ["NeonBloom no longer paints the bare paper past the page's edge."],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.419",
		date: "2026-12-19",
		headline: "Capture: video at a size and frame rate you choose, with a countdown.",
		added: [
			"Capture has a Screenshot tab and a Video tab. Screenshot: the view's size, 2×, 4K or a size of your own, which can keep the view's shape; PNG or JPEG; Save image or Copy.",
			"Video: 720p to 4K, 24, 30 or 60 fps, and Standard, High or Max quality, recorded at that size while the view on screen stays as it is. Sizes other than the view's need WebGPU. A 3-second countdown over the view, not in the video, comes first unless switched off.",
			"While recording, a badge at the top shows the time and settings, with Stop and save. The choices are remembered.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.418",
		date: "2026-12-19",
		headline:
			"Benchmark stations for SSREffect and SketchbookEffect, and a switch for Studio's camera.",
		added: [
			"Benchmark › Current settings, canary builds only: two stations after the seventeen measure SSREffect and SketchbookEffect, each against the same scene without it, from Level 19 by WebGPU. Their costs appear in a section of the report and the results file, outside the score.",
			"Rendering › Gizmos › Studio's camera shows or hides the frame marking where Studio's camera was when the place was saved.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.417",
		date: "2026-12-19",
		headline: "SketchbookEffect: the 3D view as an illustration, as a canary test.",
		added: [
			"SketchbookEffect, a Roswaal object added with Add Child… on Lighting: the 3D view drawn as an illustration, with ink lines, hatching and washes on paper. Canary builds only, under Settings › Workspace › Sketchbook effect, by WebGPU from Level 19.",
			"Its settings choose the paper, how colour is laid (watercolour, gouache, ink wash, marker, pastel, pencil, screentone and more), the line and hatching styles, a palette, how far each layer shows, how the page fades at its edges, hatching by light, aerial perspective and a deliberate boil.",
			"SketchbookMaterialProperties sets the look of one material; parts tagged SketchbookIgnore are drawn as they are.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.416",
		date: "2026-12-19",
		headline: "A lit place no longer carries SSR's shader, and edits under a Sky stay light.",
		fixed: [
			"A place with lights had its parts drawn by shaders that carried SSR's code, unused, on every device. They no longer do.",
			"Once a Sky's images were in, each edit gave the 3D view its lighting again, redrawing reflections and the light grid. Only a real lighting change does now.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.415",
		date: "2026-12-19",
		headline: "Capture: screenshots and videos of the 3D view.",
		added: [
			"A Capture button in the 3D view's bar, canary builds only: Capture Screenshot saves a PNG of the place alone, without outlines or handles, at the view's size, 2x, 4K or a size of your own, once the picture has settled; Capture Video records the view until Stop.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.414",
		date: "2026-12-19",
		headline: "Undo and Redo select what they changed.",
		changed: [
			"Undo and Redo in the place editor select what the step changed, as Studio does: the instance a value was put back on, the parts a drag moved, or what was restored or made. The camera stays where it is.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.413",
		date: "2026-12-19",
		headline: "A pinned Properties window moves again on a computer.",
		fixed: [
			"Dragging a pinned Properties window by its heading slid it aside rather than moving it. Its whole header moves it now.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.412",
		date: "2026-12-19",
		headline: "Older Roswaal objects are made whole when changed.",
		fixed: [
			"An SSREffect or SSRMaterialProperties made before canary.409 kept only the settings changed on it, so Studio and scripts saw the rest missing. Changing any of its settings now stores them all, and Properties offers Store all settings.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.411",
		date: "2026-12-19",
		headline: "SSREffect costs about a third as much from Level 22.",
		changed: [
			"SSR skips stretches of the screen a reflection cannot meet, and takes its samples only where it might: the same picture, at about a third of the cost from Level 22 and a fifth less at Levels 19 to 21.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.410",
		date: "2026-12-18",
		headline: "SSREffect costs less, and its edges are cleaner from Level 22.",
		changed: [
			"From Level 22, SSR follows a ray in up to 192 samples rather than 96, so a thin edge no longer speckles a reflection's border; a faint or rough reflection takes fewer.",
			"With nothing in view that reflects, an SSREffect costs nothing.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.409",
		date: "2026-12-18",
		headline: "F2 renames in DataModel, and repeated names can be numbered.",
		added: [
			"F2 renames the instance picked in DataModel where it is, as Studio's Explorer does; Rename is in its menu too. Enter or leaving the field writes it, Escape puts it back.",
			"Settings › Workspace › DataModel › Number repeated names: an instance added or duplicated beside one of the same name is numbered, Part2, Part3. Off by default.",
		],
		changed: [
			"A new SSREffect or SSRMaterialProperties holds every setting as an attribute from the start, so Studio and scripts see them all.",
		],
		fixed: [
			"A change made while a save wrote the file could be refused, or kept and then refused by the next save as the file changed on disk.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.408",
		date: "2026-12-18",
		headline: "A colour picked in Properties is written.",
		fixed: [
			"A colour chosen with Properties' colour picker was never written: the picker showed it, and the place kept its colour.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.407",
		date: "2026-12-18",
		headline: "SSRMaterialProperties: a material's reflection, with a tint.",
		added: [
			"SSRMaterialProperties, added with Add Child… on an SSREffect: Material, Reflectance and Tint for one material's reflections. It takes precedence over the SSREffect's Materials, which stays as the fallback.",
		],
		fixed: [
			"With an SSREffect, a see-through part's Texture broke into stripes.",
			"At Levels 22 and above, a reflection showed as stepped copies of itself rather than one streak.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.406",
		date: "2026-12-18",
		headline: "Meshes draw again in places a recent Studio saved.",
		fixed: [
			"In a place saved by a recent Studio, every MeshPart and SpecialMesh was drawn as its box and every union as its box: their meshes are kept as MeshContent and Content there, which were not read.",
			"MeshContent and TextureContent are under Properties' Mesh heading.",
			"An SSREffect reflected a surface's own Texture in it as stripes.",
		],
		changed: [
			"SSREffect is added from Add Child… on Lighting or a Sky, under Lighting and sky, rather than from the row menu. It wears Roswaal's class icon.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.405",
		date: "2026-12-18",
		headline: "Roswaal objects, and SSREffect: screen-space reflections, as a canary test.",
		added: [
			"Roswaal objects: effects Roblox has no class for, kept in the place as a Folder tagged RoswaalInstance, with a RoswaalClass attribute and its settings as attributes. Studio opens, saves and publishes it as the Folder it is. Canary builds only, under Settings › Workspace › Roswaal objects.",
			"SSREffect: shiny surfaces reflect what is on screen, rough ones broken up. Add it from the row menu of Lighting or a Sky. It is drawn inside Lighting, by WebGPU from Level 19. Materials lists materials that reflect at least so much, whatever their parts' Reflectance.",
			"A Roswaal object shows as its class with Roswaal's mark in the DataModel, and its settings as fields in Properties.",
			"Graphs and code say when a Roswaal class is used as a Roblox class: Instance.new of one is an error, and IsA, FindFirstChildOfClass and a type naming one are warnings.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.404",
		date: "2026-12-18",
		headline: "The 3D view's reading of the place, tested on its own.",
		changed: [
			"How the 3D view reads the place after each change is its own part of the editor now, with tests, as is how an undo of a drag is shown at once. Nothing changes on screen.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.403",
		date: "2026-12-18",
		headline: "No page zoom on iPad, and a place left behind is let go.",
		fixed: [
			"On iPad, a pinch on anything but the 3D view or a canvas zoomed the whole page. The documentation window still zooms.",
			"After the 3D view was open, opening another project or reverting the place kept the old place in memory for the rest of the session.",
			"A change confirmed in a dialog was refused as the place still changing when another change had been made meanwhile.",
			"Export's Remove from the place could be refused while a change was still on its way. It now waits for it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.402",
		date: "2026-12-18",
		headline: "Up to date with Studio 0.751, Luau 0.750 and StyLua 2.7.0.",
		changed: [
			"The Roblox catalogue is Studio 0.751's: UIBlur and PluginService, SerializationService's SerializeValue and DeserializeValue, new properties such as Atmosphere.StartDistance and Player.Presence, and five new enums.",
			"Luau 0.750's @noinline attribute is read. StyLua 2.7.0 formats while local and while const, which Bind writes; 2.6.0 does not.",
			"The Lune catalogue is Lune 0.11.2's.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.401",
		date: "2026-12-18",
		headline: "The Panels menu opens Refactor, Code and Properties.",
		fixed: [
			"Refactor, Code and Properties were greyed out in the Panels menu until something else opened them. The menu opens each now: Refactor as its button does, and Code and Properties with a note of how to fill them.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.400",
		date: "2026-12-18",
		headline: "Undo is instant, and each edit is one request.",
		changed: [
			"Undo and Redo of a drag move the parts at once, before the place answers, and quick presses are all taken. Changes from Properties, Explorer and the 3D view go to the place in the order made.",
			"Each change to the place answers with the 3D view's update, in one request rather than three, and the editor and its host send binary data as bytes rather than text.",
			"Save, Export and Revert wait for changes still on their way. A change that could not be made says so, and what was let go after it.",
			"Naming conventions cover Functions, a For Loop's index can be renamed, and a loop's default names follow Loop variables. A rename to a name already in use is refused.",
			"Live Sync is in the code editor's compile menu, and a change that rebuilds the graph always waits for Apply.",
		],
		fixed: [
			"A service used only by a Require Module node read as unused, and a service's local kept a converted name when Services went back to As typed.",
			"Live Sync named the wrong line for a word half typed, and refused a half-typed table or call.",
			"With a Services style set, an ordinary Live Sync edit could rebuild the graph.",
			"A change chosen from a menu or a dialog could reach another instance if the place had changed meanwhile.",
			"The Refactor panel could not be opened on a narrow screen.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.399",
		date: "2026-12-18",
		headline: "Fast Export, and no pause after edits on canary.",
		added: [
			"Settings › Workspace › DataModel › Fast Export: Save and Export check only that a binary place file is whole, rather than reading it whole and comparing it with the place shown. Off by default.",
		],
		changed: [
			"Canary builds no longer read the whole place again once edits pause, which held up an edit made while it ran.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.398",
		date: "2026-12-17",
		headline: "Dragging a large model is fast.",
		changed: [
			"While a model is dragged in the 3D view, only its own parts are written to the GPU each frame, rather than the whole place: a 600-part model drags about as smoothly as the camera orbits.",
			"Adding a tag or an attribute, an edit to a place in XML, and edits in a place with Highlights update the 3D view without building it again.",
		],
		fixed: [
			"A place with a Highlight over a fully transparent part did not open in the 3D view.",
			"A change to a Highlight, or to a part under one, did not show in the 3D view until the place was opened again.",
			"In Safari, the 3D view could drop a frame when a place's materials, lights or sky changed while the sky's light was being worked out.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.397",
		date: "2026-12-17",
		headline: "A benchmark that meets a GPU error names the shader behind it.",
		changed: [
			"Where a benchmark's frame was refused by the GPU, its results add the compile errors of the shaders built just before, each with its line, as Safari's own error does not say which.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.396",
		date: "2026-12-17",
		headline: "A Stats recording times each change to the place.",
		added: [
			"While a Stats recording runs, its events list each change to the place (a property, a drag, an add, a delete, a save) with how long it took, and the 3D view's update after it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.395",
		date: "2026-12-17",
		headline: "Each material looks closer to how it does in Studio.",
		changed: [
			"Materials carry their own tint and show their texture as strongly as in Studio: Wood warmer, Marble bluer, Cardboard and the darker stones no longer pale.",
			"Metal, DiamondPlate, Foil and CorrodedMetal keep their light on a shaded side, and Metal's sun highlight is brighter and tighter. A metal's Reflectance changes nothing, as in Studio.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.394",
		date: "2026-12-17",
		headline: "Editing a place is much faster.",
		changed: [
			"A change to a property, its Undo and Redo, and a drag no longer read the whole place again, and the 3D view changes only what an edit touched. On a place of 22,000 instances a property change takes about 12 ms, down from about 280, and adding, deleting or duplicating about 130 ms, down from about 980.",
			"Save and Export read the whole place before writing it, and refuse if it is not the place shown. Your edits stay held.",
			"Undo keeps up to a thousand steps, held to a size on a touch screen or a device with 4 GB or less.",
		],
		fixed: ["A change made while a save was writing could be lost."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.393",
		date: "2026-12-17",
		headline: "Reflectance shows on each material as it does in Studio.",
		fixed: [
			"Only Plastic, SmoothPlastic and Glass mix in the sky's reflection as Reflectance rises. Metal, DiamondPlate, CorrodedMetal and Foil only dim the sun's highlight, and every other material looks the same at any Reflectance. Before, each turned into a dark sky mirror.",
			"Glass reflects less square-on and more at a glancing angle, and see-through Glass and Plastic let through what is behind them as they do in Studio.",
			"With WebGL2, a part with Reflectance 1 could come out black on some GPUs.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.392",
		date: "2026-12-17",
		headline: "A place saved by today's Studio keeps its sky.",
		fixed: [
			"A Sky saved by a recent Studio names its images in its Content properties (SkyboxBackContent, SunTextureContent and the rest), so the 3D view drew the made-up sky in its place. Both are read now, the Content first.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.391",
		date: "2026-12-17",
		headline: "Particles are drawn as large and as bright as in Studio.",
		fixed: [
			"ParticleEmitters were drawn at half their Size across, and nearly see-through particles came out almost black, so most emitters were hard to see. Size is now each particle's half width, and faint particles add up to light as they do in Studio, in both renderers, with Particles on the GPU on or off. Fitted to Studio's captures of test emitters.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.390",
		date: "2026-12-17",
		headline: "ARM Chromebooks start the 3D view at Level 15.",
		changed: [
			"Automatic starts at Level 15 on a PowerVR, Mali or Adreno GPU, as in ARM Chromebooks, as it already did on Intel's, rather than at Level 21.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.389",
		date: "2026-12-17",
		headline: "The colour scheme is applied before the page draws again.",
		fixed: [
			"From canary.347, the small script that applies the chosen colour scheme before anything is drawn failed on every load, so each page showed a moment of the wrong colours, and the documentation site's settings could fail to open. It runs again.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.388",
		date: "2026-12-17",
		headline:
			"True or false in Properties is a switch on a touch screen, and read-only rows sit a shade darker.",
		changed: [
			"On a touch screen, a property that is true or false is a switch across its value, with the word beside it, and the whole value is the target.",
			"A row Properties cannot change is a shade darker than the rest until it is pointed at or touched.",
			"MaterialVariant's field has a box like the fields beside it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.387",
		date: "2026-12-17",
		headline:
			"A part's MaterialVariant is picked from the place's MaterialService, and sets its Material too.",
		changed: [
			"MaterialVariant in Properties opens a list of the MaterialVariants in the place's MaterialService, narrowed as you type, with <None>. Picking one also sets the part's Material to the variant's own, which Studio leaves as it was, so the variant shows; one Undo puts both back. A name typed that is not on the list sets MaterialVariant alone.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.386",
		date: "2026-12-17",
		headline:
			"A change in Properties shows at once, and comes back with a warning if it could not be made.",
		changed: [
			"A value set in Properties shows in its field straight away, rather than when the place has been written, which on a large place took a moment. If the change could not be made, the field goes back to what it was and a warning says why.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.385",
		date: "2026-12-17",
		headline:
			"Reflections show the sky alone up to Level 21, as Studio's do; the place in them is Level 22's.",
		changed: [
			"Reflectance, Metal and Glass reflect only the sky at Levels 1 to 21 and on Automatic, as in Studio, which shows no part of the place in them at any level. The place round the camera in reflections comes with Level 22's Realtime reflections, or by turning on Scene reflections. Places with reflective parts are faster to draw at Studio's levels.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.384",
		date: "2026-12-16",
		headline:
			"Live Sync asks before an edit takes 10 or more nodes out, and the code editor keeps its Undo after a check.",
		changed: [
			"Live Sync leaves an edit that would take 10 or more nodes out of the graph for Apply's preview, as it does one that re-imports the whole file, unless Apply large edits too is on. Deleting most of a long function went through unasked.",
		],
		fixed: [
			"The code editor lost its Undo and Redo when it was built again for the same file, as Script analysis's Check could make it: Undo looked ready and did nothing. The editor now keeps its text, cursor and history.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.383",
		date: "2026-12-16",
		headline: "The test switch Glow source in the place's pass is retired.",
		changed: [
			"Glow source in the place's pass (test) is gone from the 3D view's Rendering switches: measured on an iPad Pro (2018), it made no difference. It was off by default, so nothing changes in how places are drawn.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.382",
		date: "2026-12-16",
		headline:
			"Particles are worked out on the GPU by default, about a millisecond or two faster where they are in view.",
		changed: [
			"Particles on the GPU, tried since canary.305, is now on by default and sits under Performance in the 3D view's Rendering switches. With particles in view on an iPad Pro (2018), frames took 0.4–1.3 ms less on the GPU and 0.9–1.6 ms less on the CPU, and looked the same. It can still be turned off there.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.381",
		date: "2026-12-16",
		headline:
			"Properties is easier to use with a finger: bigger controls, sliders that stay where you leave them, and read-only values marked.",
		changed: [
			"On a touch screen, every control in Properties is at least 44 points square, rows have more room between them, and a vector, a CFrame's Position and Orientation, and a colour put their name above fields that run the panel's width, so their values show in full.",
			"A value Properties cannot change has a lock beside it and muted text.",
		],
		fixed: [
			"On an iPad, dragging a slider in Properties could end mid-drag and put the value back, as the row it sits in, or the panel's scroll, took the finger. A slider now holds its row still and keeps a sideways drag from scrolling the panel.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.380",
		date: "2026-12-16",
		headline: "Scripts are written into places saved by today's Studio again.",
		fixed: [
			"Writing the project's scripts into a place left out every script that needed a new folder when the place was saved by a recent Studio, which stores an Explorer icon on every folder. Roswaal now adds folders and scripts to such a place, and Studio opens the result.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.379",
		date: "2026-12-16",
		headline: "On the website, moving a part while assets load no longer holds up the editor.",
		fixed: [
			"On the website, a part moved while a place's meshes and images were still downloading waited for the downloads to finish, and so did Undo, Properties, Clear and opening another project. Downloads now run beside everything else, and stop once another project is opened or Clear is pressed.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.378",
		date: "2026-12-16",
		headline:
			"Dynamic mode compiles again after a reload with a draft open, and Sign in with Roblox says why when it is not offered.",
		fixed: [
			"Reloading the editor while a graph's Luau was open as a draft left Roswaal on your machine holding that graph's Dynamic compiles until the project was opened again. A page that loads now lets go of any draft from before, and compiles what waited.",
			'Settings › Roblox account said only "Not offered here" when the editor could not ask about the sign-in, and never asked again in that visit. It now says what went wrong, asks again each time the page opens, and has Try again.',
			"A stable build no longer opens in the 1.2.0 layout because a canary build was used at the same address.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.377",
		date: "2026-12-16",
		headline:
			"A ModuleScript dragged from the DataModel into code is required, and one finger no longer pinches a function's graph after a double tap.",
		changed: [
			"A ModuleScript dragged from the DataModel into Code Block or the Code Editor writes a `require` of it, as one dragged from Project does. A property or attribute of it still writes its path.",
		],
		fixed: [
			"Double-tapping a Declare Function to open its graph left the graph treating every touch after it as a second finger, so dragging one finger zoomed instead of panning. The same is guarded against on a node map.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.376",
		date: "2026-12-16",
		headline: "Graphs, scripts and instances drop into the Code Editor.",
		changed: [
			"A graph or a ModuleScript dragged from Project into a Luau file open in the Code Editor writes a `require` of it, and a Script its path; in a Lune file, a module is required by its path from the file. An instance or a property dragged from the DataModel or Properties writes the path that reaches it, as in Code Block. On a blank line the whole `local` is written.",
			"A drop on an empty line, or past a line's end, in Code Block or the Code Editor lands on that line, not where the cursor was.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.375",
		date: "2026-12-16",
		headline:
			"A panel you drag out of slides aside while the drag is over the editor, and back when it ends.",
		changed: [
			"Dragging a file, an instance or a variable out of a tablet's drawer, or a card floating over the graph, slides that panel aside to a strip once the drag leaves it, so the graph or the code it is headed for is in sight. It slides back when the drag ends, with its scroll, selection and open folders as they were, ready for the next. A drawer no longer closes as a drag leaves it.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.374",
		date: "2026-12-16",
		headline: "The bars along the foot of the screen keep clear of a tablet's gesture bar.",
		fixed: [
			"On an iPad, the 3D view's bar, the graph's bars and the code editor's strip sit above the gesture bar, so a tap on them is never taken as a swipe home. The page now covers the whole screen and keeps to its safe areas.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.373",
		date: "2026-12-16",
		headline: "A node's fields are edited at any zoom from 45% up, except while the graph moves.",
		changed: [
			"From 45% zoom up, a node's fields, lists and buttons take a tap again, as they did before canary.372. While the graph pans or pinches, they take none, so a finger landing on one does not edit it.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.372",
		date: "2026-12-16",
		headline: "Nodes simplify in two steps as a graph zooms out: below 65% and below 45%.",
		changed: [
			"Below 65% zoom, a node shows its pins, labels and values, without type chips, and its fields are not edited: a tap or a drag on one goes to the node. Below 45%, a node shows only its title bar, as below 40% did.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.371",
		date: "2026-12-16",
		headline:
			"Zoomed out below 40%, nodes show only their title bars, and a large graph pans far more lightly.",
		changed: [
			"Below 40% zoom, a node shows its box, its title bar and its flow arrows, an operator its symbol and a getter its name, and not its pins, labels or fields. Zoom in and they come back.",
			"Zoomed out that far, a drag that starts on a pin moves its node rather than lifting the wire.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.370",
		date: "2026-12-16",
		headline: "Nodes drop their shadows while a graph is panned or pinched.",
		changed: [
			"While a graph is panned or pinched, nodes are drawn without their soft shadows, which come back when it stops. A selected node keeps its ring.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.369",
		date: "2026-12-16",
		headline:
			"An edit to one of several same-named parts keeps it selected, and a large graph pans more lightly.",
		fixed: [
			"After an edit, the selection stays on the instance edited. With several siblings of one name, such as parts all called Part, it moved to the first of them.",
			"An edit, undo or redo to a large place reads the place once, not twice: about 40% quicker on a large place.",
			"A large graph slides as one picture while it is panned or pinched, and wires and the hidden + and − of operators no longer each need a layer of their own.",
			"The 3D view's bar leaves out Part, Material, Color, Group, Lock and Anchor until they work.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.368",
		date: "2026-12-15",
		headline: "The 3D view's bar has Undo and Redo, and an edit to a part redraws less.",
		fixed: [
			"The 3D view's bar has Undo and Redo for changes to the place, where a touch screen has no Ctrl+Z.",
			"A SpawnLocation, Seat or other class made from Part is drawn with its Shape, where it was always a block.",
			"An edit to a part on a place with unions builds the scene once, where it built it, and its meshes, up to four times. An edit that leaves the lighting alone no longer redoes the reflections and the sky.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.367",
		date: "2026-12-15",
		headline:
			"A place, zip or new project that replaces the browser's project closes the old project's tabs.",
		fixed: [
			"Opening a place, a zip or a new project in place of the project kept in this browser closes every tab of the project it replaces. They stayed open, as the new project has the same place in the browser. Waiting edits are written first, so nothing is lost if opening fails.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.366",
		date: "2026-12-15",
		headline: "Import as graph gives an operator between datatypes its datatype's node.",
		fixed: [
			"An operator between datatypes imports as the datatype's own node, such as CFrame × for `part.CFrame * CFrame.fromEulerAnglesXYZ(0, 0.05, 0)`, where it was Multiply with a number result. A datatype's constructor, such as `CFrame.new` or `Vector3.new`, is known to give that datatype. The Luau written is the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.365",
		date: "2026-12-15",
		headline: "Wires under nodes can be hidden, and a hand-written Luau tab imports as a graph.",
		added: [
			"Settings › Canvas › Wires under nodes: Dashed, the default, or Hidden, which leaves out a wire's dashed stretch across a node it passes under, on the canvas and in the docs' graphs.",
			"A hand-written Luau tab's More menu has Import as graph, or Reimport as graph, as the Project tree does.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.364",
		date: "2026-12-15",
		headline: "The tab list button keeps its place at the end of a full row of tabs.",
		fixed: [
			"When the top row is full and the tabs scroll sideways, the tab list button stays at the end of the row with its margin, and the tab in front is kept clear of it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.363",
		date: "2026-12-15",
		headline: "A Luau tab has the Analysis button, and the Build button speaks for its graph.",
		changed: [
			"In a Luau tab, the Analysis button shows and hides Script analysis under the code, with the file's count.",
			"In the 1.2.0 layout, a Luau file written from a graph has its graph's Compiled, Compiling or Compile script on the Build button, before the file's own actions. A hand-written file no longer leaves a divider beside the Build arrow.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.362",
		date: "2026-12-15",
		headline: "The code editor's strip keeps the on-screen keyboard up.",
		fixed: [
			"Tapping Undo, Redo or another button on the code editor's strip no longer closes and reopens the on-screen keyboard.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.361",
		date: "2026-12-15",
		headline: "A Luau tab shows whether its file has problems.",
		changed: [
			"The Luau tab in front has a dot beside its name: red with errors, amber with warnings, as the editor marks them. It stays in sight while the on-screen keyboard is up.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.360",
		date: "2026-12-15",
		headline: "The code editor ends above the on-screen keyboard.",
		changed: [
			"While the on-screen keyboard is up, the code, the Project column and the strip along the foot end above it. Script analysis makes room, and the strip shows its count of errors and warnings; tap the count to go to the next one.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.359",
		date: "2026-12-13",
		headline:
			"Lighter Automatic choices on computers with 4 GB of memory or less, and a lighter WebGL2 frame everywhere.",
		changed: [
			"On a computer with 4 GB of memory or less, such as a Chromebook, Automatic takes Ambient lighting Grid, Light object grid 4 studs and surface reflections from the grid, as a touch screen does, FXAA in place of SMAA, and textures without anisotropic filtering. Rendering's Automatic section lists them. Each still follows a setting chosen by hand.",
			"With WebGL2, Shadow map precision Half, and its Automatic on a touch screen or a computer with 4 GB or less, holds the sky's and sun's shadow maps at 16 bits, as with WebGPU.",
			"With WebGL2, the sky is drawn only where no part covers it, the sky light near the camera is worked out only where it is read, and shaders first needed mid-frame are prepared in the background after the view starts. The picture is the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.358",
		date: "2026-12-13",
		headline: "Dynamic render scale goes lower on computers with 4 GB of memory or less.",
		changed: [
			"On a computer with 4 GB of memory or less, such as a Chromebook, Dynamic render scale goes down to 40% of Native across, rather than half, where frames still do not fit.",
		],
		fixed: [
			"A benchmark with Dynamic render scale or Dynamic optimization on, on a GPU that cannot time its own work (WebGL2's, a Chromebook's), never let them settle, so it measured Native.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.357",
		date: "2026-12-13",
		headline:
			"Moving the camera on a computer with 4 GB of memory or less no longer stalls every other frame.",
		changed: [
			"On a computer with 4 GB of memory or less, such as a Chromebook, the sky light close to the camera is worked out again once the camera rests, rather than while it moves.",
		],
		fixed: [
			"A drag, scroll or key while a benchmark ran moved its camera or picked parts. The benchmark's view now only shows.",
			"Settings' Naming conventions note sat against the top of its box.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.356",
		date: "2026-12-13",
		headline: "Computers with 4 GB of memory or less draw lighter sun shadows.",
		changed: [
			"On a computer with 4 GB of memory or less, such as a Chromebook, sun shadow maps are at most 1024 pixels a side when Shadow map size is Automatic, and while only the camera moves one is drawn again a frame. Shadows far from the camera may trail it by a frame or two.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.355",
		date: "2026-12-13",
		headline:
			"Tabs stay with their project, switching modes no longer stalls on Chrome 103, and the 1.2.0 layout puts a graph's target in Options.",
		fixed: [
			"On Chrome 103, switching between Editor, Design and Docs froze the page two or three times over, as the stand-in for :has() searched the whole page for every rule. It now searches only inside each element.",
			"Opening another project through Open folder, Open .zip, an import, a new project or a folder the browser remembers left the last project's tabs open. Every way in now saves what is unsaved and closes them.",
			"The open graphs' tabs stopped at about 560 pixels wide with room to spare. They now take the room the top row has.",
		],
		changed: [
			"In the 1.2.0 layout, Target is Runs on, in the script's Options, with the project's target marked. A graph that runs on something other than the project's target says so in a tag beside its name.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.354",
		date: "2026-12-13",
		headline:
			"Trackpads move the 3D view's camera, and Chromebooks start at a render scale they can keep up with.",
		added: [
			"In the 3D view, where Scrolling the graph pans (Automatic on a Mac, an iPad or a Chromebook), two-finger scrolling orbits, Shift + scroll pans, Alt + scroll sets the flying speed, and a pinch zooms. A mouse wheel still zooms.",
		],
		changed: [
			"Render scale starts at Dynamic on a computer with 4 GB of memory or less, such as a Chromebook. Native stays the default elsewhere.",
		],
		fixed: [
			"Automatic quality never stepped down where every frame took over 100 ms, as on a Chromebook while orbiting.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.353",
		date: "2026-12-13",
		headline: "Chromebooks on Chrome 103 draw the editor and the docs as newer browsers do.",
		fixed: [
			"On Chrome 103, which older Chromebooks keep, the editor and the docs lost borders, tints, guide lines, the canvas toolbar's place and several panel layouts. They now look as they do in current browsers.",
			"Scrolling the graph set to Automatic pans on a Chromebook, as on a Mac or iPad, rather than zooming.",
			"In the 1.2.0 layout, the Inspector's heading takes the place of the word Inspector on Chrome 103 too, and comments and doc comments get a heading of their own.",
		],
		changed: [
			"The Attributions page names Chrome, ChromeOS and Chromebook as trademarks of Google LLC, and says Roswaal is not affiliated with Google LLC or Alphabet Inc.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.352",
		date: "2026-12-12",
		headline: "Dynamic render scale no longer waits on savings that cannot help the place.",
		fixed: [
			"With Dynamic optimization on, Dynamic render scale waited for all five of its savings to be taken first, about half a second each, even where one could change nothing: light objects' savings in a place with no lights, bloom's with no Neon or CrackedLava, the sky's with Sky shadows off. Those are now skipped, so the resolution drops as soon as the savings that apply are taken. Reported by Zelanight.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.351",
		date: "2026-12-12",
		headline: "The 1.2.0 layout splits DataModel from Project.",
		added: [
			"With the 1.2.0 layout on, DataModel is a panel of its own, beside Project in the Panels menu, in every editor of a Roblox project. Project keeps the files, without the Files and DataModel switch.",
			"Project comes first in the left column, with DataModel under it; with the place in front, DataModel comes first.",
			"In a project with no place, DataModel says so and offers Add a place file… and Start from a baseplate.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.350",
		date: "2026-12-12",
		headline:
			"The 1.2.0 layout's Properties: one line of heading, and Read-only opens the setting.",
		added: [
			"With the 1.2.0 layout on, Properties' heading is the instance: its class icon, its name, a lock when the place is read-only, and its class. Drag it onto a graph for an Instance node, as the name card did.",
			"The class icon opens About: the class's description, its path, and a link to its page in Roblox's reference.",
			"Pin in a window and Stop showing moved into the card's ⋯ menu, under About and Docs page. A tablet's drawer has a ⋯ for them.",
			"About's Read-only button opens Settings at Workspace, with Modify DataModel Instances marked. Settings stays open until you tap out of it.",
			"Right-clicking an instance in DataModel offers Pin in a window.",
			"On a computer, the graph's Inspector folds to its heading while an instance is open in Properties, and unfolds when it closes.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.349",
		date: "2026-12-12",
		headline:
			"The 1.2.0 layout's Inspector: the node is the heading, and what is rarely changed folds away.",
		added: [
			"With the 1.2.0 layout on, the Inspector's heading is the node: its colour tile, its name with a pencil to rename it, and its kind. The name is the label, so the Label field and the name card go.",
			"(?) at the right of the heading folds open the node's description and a link to its docs page.",
			"Arguments, Results and Outputs are steppers. Result name and Cast result fold into an Options row that says what is in it; on a computer a set one is its own row, on a touch screen they stay folded and the row shows their values. Pins start folded.",
			"With nothing picked, the script's settings take the same heading; Optimization and Compile mode fold into Options, and (?) has the node and function counts.",
			"On a tablet the Inspector's drawer is as tall as what it holds, so the graph shows below it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.348",
		date: "2026-12-12",
		headline:
			"The 1.2.0 layout puts the graph's tools in one bar, and the selection gets a bar of its own.",
		added: [
			"With Settings › Workspace › 1.2.0 layout on (canary builds), Add node, Refactor and Preview move from the top row into the bar with zoom, Fit, Undo and Redo: down the left edge on a touch screen, along the foot on a computer.",
			"A bar over the selection: Copy, Cut, Duplicate, Delete, Align for two or more, Convert to Code Block, and More for the node menu. Keys and the right-click menu still work.",
			"On a tablet, Add to selection is in the left bar, and the bar along the bottom is gone. The Panels menu's Left and Right column open the drawers. A phone is unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.347",
		date: "2026-12-12",
		headline: "Canary builds try 1.2.0's Build button and tab dots.",
		added: [
			"Settings › Workspace › 1.2.0 layout, in canary builds only and on by default. It replaces the compile buttons with one Build button and marks tabs whose graph has warnings or errors. Turn it off to compare with 1.1.0.",
			"The Build button reads Compiled, quietly, with Dynamic's or Manual's icon; Compiling while Luau is written; and a blue Compile script with a dot when Manual has changes to compile. Its arrow has Compile script, Compile project, Dynamic or Manual, and Export.",
			"A tab shows a red dot when its graph has errors and an amber one when it has warnings.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.346",
		date: "2026-12-12",
		headline: "Script analysis and folded cards keep their full height in a crowded column.",
		fixed: [
			"In a side column too short for its cards, Script analysis and folded cards shrank with the rest, and their bottoms were cut off, such as Script analysis' Check button. They keep their height now, and cards with their own scrolling, such as Project, take less room instead.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.345",
		date: "2026-12-12",
		headline:
			"The Analysis button closes Script analysis and brings it back; its window fits what it lists.",
		changed: [
			"On a computer, the Analysis button closes Script analysis, wherever it is, and brings it back where it was, docked or as a window, with its list unfolded.",
		],
		fixed: [
			"Script analysis dragged out as a window was 420 pixels tall whatever it listed, leaving empty space under a short list. As a window it is now as tall as its list, up to about five problems, then the list scrolls. Dragging its edges changes that limit.",
			"Float over the graph put Script analysis behind the left column. It now floats from where the card was, clear of the column, and wide enough for its header.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.344",
		date: "2026-12-12",
		headline:
			"Script analysis has an Analysis button in the top row; on touch screens its card opens from it.",
		added: [
			"An Analysis button before the compile buttons shows the open graph's or map's problems: amber with a warning, red with an error, with a count. On a phone it shows the icon and the count only.",
		],
		changed: [
			"On a phone or a tablet, Script analysis is no longer on the graph. Tap Analysis to open it under the button; tap anywhere else, pan, or pick a problem to close it.",
			"On a computer, the Analysis button shows or hides the Script analysis card wherever it is docked.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.343",
		date: "2026-12-11",
		headline: "Dragging a node redraws only that node; a finger panning redraws no nodes.",
		fixed: [
			"Dragging a node redrew every node on every step. Only the node moved is redrawn now.",
			"A finger panning the graph, or a mouse crossing it, redrew every node on every move. Neither redraws any now.",
			"The zoom strip redrew all its buttons on every frame of a pan or zoom, and the grid read its colours from the stylesheet on every frame. Only the slider and the percentage follow the zoom now, and the grid reads its colours when the theme changes.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.342",
		date: "2026-12-11",
		headline: "Convert to Code Block takes a variable declared in the nodes with them.",
		fixed: [
			"Convert to Code Block refused steps whose Initialize Variable declared a script variable, such as code converted to nodes and back: the variable stayed in Variables and was declared again at the top. It now goes with the steps, and the Code Block declares it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.341",
		date: "2026-12-11",
		headline:
			"Panning and zooming a graph no longer redraws every node; menus for several nodes on touch.",
		fixed: [
			"Panning and zooming a graph redrew every node on every frame, and slowed on an iPad. Only the grid and the graph's position change now, and the grid's dots draw several times faster.",
			"With Add to selection on, pressing and holding a picked node took it out of the selection, so its menu was for it alone. The menu is for every node picked, and says how many; a tap still takes one out.",
			"An Instance node's Path field ran to the node's edge, and its In dropdown sat against the Instance type.",
		],
		changed: [
			"Add to selection's icon is the select arrow with a plus.",
			"Pin, in a node's menu, pins every node picked.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.340",
		date: "2026-12-11",
		headline: "Add to selection on the touch bar: Shift for a finger.",
		added: [
			"Add to selection, on the bar along the bottom of a touch screen: on, a tap adds a node or a comment to the selection or takes it out, and a held finger's marquee adds what it takes in. Tap it again to turn it off.",
		],
		changed: [
			"The Attributions, the Terms of Service and the Privacy Policy were read in full again and are marked reviewed on 11 December 2026.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.339",
		date: "2026-12-11",
		headline: "Convert to Code Block and Convert to Expression: nodes become code, and back.",
		added: [
			"Convert to Code Block, in a step's node menu: the steps picked, what runs inside them and what feeds only them become one Code Block. A comment box over them goes into the code; a service or a module they read is declared for the script.",
			"Convert to Expression, in a value's node menu: the values picked and what feeds only them become one Luau Expression, read where they were.",
			"Each writes the same Luau as before, or changes nothing and says why: a name read outside, a value read in two places, steps with something else between them. Convert to Nodes takes either back.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.338",
		date: "2026-12-11",
		headline: "Operators become nodes, and Convert to Nodes works on Luau Expressions.",
		added: [
			"Convert to Nodes is in a Luau Expression's node menu too: `#parts` becomes Table Length, written back the same.",
		],
		changed: [
			"Importing Luau, Live Sync and Apply to graph make nodes of operators: `+`, `-`, `*`, `/`, `%`, `^`, comparisons, `and`, `or`, `not`, `..` and `#`. A run of one operator is one node, `a + b + c` one Add, and brackets in the file stay on the node. An operator stays a Luau Expression where no node writes it as the file does: `//`, an operand that is not a number for the number nodes, a cast, or one written over several lines.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.337",
		date: "2026-12-11",
		headline: "Rest the cursor on a name for what it is, as hovering shows: on a tablet too.",
		added: [
			"In any Luau editor, the card hovering shows -- a property's type, a function's signature, its Roblox docs page -- now also shows when the cursor rests on a name after a tap, a click or the arrow keys. Typing takes it away.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.336",
		date: "2026-12-11",
		headline: "Four finished test switches retired from the Rendering panel.",
		changed: [
			"The Tests group no longer has Project refreshed every half second, Sky maps redrawn only at rest, SurfaceLight side spread off or Lighting cells eased in off. Each was measured and made no difference worth keeping; the view behaves as it did with them off.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.335",
		date: "2026-12-10",
		headline:
			"Properties lists what a place does not store, and every value is its editor at once.",
		fixed: [
			"Properties lists a class's properties at their defaults where the place does not store them, as in a place Roswaal made: a SpawnLocation's Transparency, Color, Material and CanCollide among them. Changing one adds it to the file.",
			"With place editing on, each value is its editor from the start, one click or tap to change it, as in Studio's Properties. Enter or leaving the field writes it; Escape puts it back.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.334",
		date: "2026-12-10",
		headline: "The code editor's foot: Script analysis under the code, and a strip for the text.",
		added: [
			"A strip along the bottom of a Luau tab: text size, Undo, Redo, Wrap lines, and where the cursor is. The text size is kept for next time.",
			"Script analysis lists a Luau file's problems as This File, each by its line; click one to go to it.",
		],
		changed: [
			"In a Luau tab, Script analysis sits under the code, folding to its header, rather than floating over the corner. The Project panel runs down to the same line.",
			"The file's name sits in the corner beside the strip. On a tablet the strip runs along the bottom, clear of the gesture bar.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.333",
		date: "2026-12-10",
		headline: "A Luau tab's controls move into the top bar: the editor is all code.",
		changed: [
			"A Luau tab's head and note are gone, so the code has the whole card. Open the graph and a More menu (Copy, Show in folder, Open in VS Code) follow the tabs, where a graph has its tools.",
			"Apply to graph and Discard sit where a graph has Compile script, Apply greyed until you type. A hand-written file shows Saved there, and orphaned output Delete and Recover graph.",
			"The file's name is in the corner, as a graph's is: Luau of Main, Luau, or Orphaned output.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.332",
		date: "2026-12-10",
		headline: "A wire along a node's top or bottom edge runs on behind it, uncut.",
		fixed: [
			"A wire running along a node's top or bottom edge, where no pin is, was cut back well short of the node on both sides, with nothing drawn across. It now runs into the node's corner and on behind it. A wire level with a pin is still cut back round the node, as before.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.331",
		date: "2026-12-10",
		headline: "The sun's shadow maps take 16 bits on a tablet, as the sky's do: 24 MB less.",
		changed: [
			"Sky shadow precision is now Shadow map precision, and holds the sun's shadow maps too. Automatic, the default, keeps both at 16 bits on a touch screen or a device with 4 GB of memory or less, and 32 elsewhere: about 24 MB less on a tablet, with shadows that look the same.",
			"The Sun shadow maps at 16 bits (test) switch is gone: Shadow map precision holds it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.330",
		date: "2026-12-10",
		headline: "Rendering panel dropdowns fit on an iPad.",
		fixed: [
			"On a touch screen, a dropdown in the Rendering panel sits under its setting's name and line, across the panel, as the button choices do. It ran off the panel's edge beside a long name, such as Particle animation rate.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.329",
		date: "2026-12-10",
		headline: "A long press on a node opens its menu on an iPad.",
		fixed: [
			"A long press on a node, such as on its title, opens the node menu, with Convert to Nodes on a Code Block. On an iPad the press selected the node's text instead. Text on the canvas no longer selects; fields on nodes still take typing.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.328",
		date: "2026-12-10",
		headline: "Convert to Nodes for Code Blocks, and a cast after a call goes on the call's node.",
		added: [
			"Convert to Nodes, in a Code Block's node menu, makes nodes of its code, which still writes the same Luau. Select several to convert them together. Code with no nodes stays a Code Block, and Undo puts it back.",
		],
		changed: [
			'Imported or synced back, a cast written after a call goes on its node, on the result pin: `workspace:QueryDescendants("Part") :: { BasePart }` is Query Descendants, its selector set, with its result cast to `{ BasePart }`.',
			"Editing the Luau beside a Code Block, or converting one, changes only those lines. A local declared in a Code Block left as it is was taken for a new variable, and the whole file re-imported.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.327",
		date: "2026-12-10",
		headline: "Live Sync makes nodes of what you type, not a Code Block of a half-typed word.",
		fixed: [
			"Live Sync applied a half-typed word, such as the l of local, as a Code Block, and the lines typed after it went into that block instead of becoming nodes. It now waits while a line is not Luau yet, and says which line.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.326",
		date: "2026-12-10",
		headline:
			"Roswaal names no age limit: it is for anyone, and Sign in with Roblox follows Roblox's rules.",
		changed: [
			"The Terms of Service and the first-run notice no longer say Roswaal is designed for people aged 18 and over. Roswaal is for anyone making Roblox and Luau projects: it has no content of its own, no accounts, and collects nothing. Sign in with Roblox follows Roblox's own rules for younger users. Anyone under 18 is asked to read the terms with a parent or guardian.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.325",
		date: "2026-12-10",
		headline: "The Privacy Policy says plainly that Roswaal's author holds nothing about you.",
		changed: [
			"The Privacy Policy's rights section says Roswaal's author holds nothing about you to give you, correct or delete, where what Roswaal keeps is and how to remove it, to ask the services for what they hold, and that you may complain to the Information Commissioner's Office.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.324",
		date: "2026-12-10",
		headline:
			"A node map's folders reach Graphs as soon as it is saved, and Graphs has a New folder button.",
		changed: [
			"A folder a node map syncs gets its folder in Graphs as soon as the map is saved, so graphs can be made there at once. The folder Rojo syncs is still made when the project file is written.",
		],
		added: ["A New folder button beside New graph, at the top of Graphs, on every screen."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.323",
		date: "2026-12-10",
		headline: "Naming conventions: names take the project's case as you enter them.",
		added: [
			"Naming conventions, in Settings → Compiling: Constants, Services, Module requires, Variables, Parameters and Loop variables, each As typed (the default), PascalCase, camelCase, snake_case or SCREAMING_SNAKE_CASE. Parameters and Loop variables follow Variables unless set. Const locals in a flow follow Variables, or Constants if you choose.",
			"A name takes its convention when you finish entering it, or when a variable is made constant. Names already in a graph, and imported graphs, stay as they are. A name that would clash with another, or become a Luau keyword, is refused with a message.",
			"A service's local follows the Services convention where the graph names none.",
		],
		fixed: [
			"Live Sync's pause steps through 0.5, 0.8, 1, 1.5, 2, 3, 4 and 5 seconds, and its warning is one line, in line with the settings above it.",
		],
		changed: [
			"A new variable or module beside one with the same words, such as newVariable beside new_variable, is numbered rather than given the same name.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.322",
		date: "2026-12-09",
		headline:
			"Sign in with Roblox downloads only what Roswaal draws, and the legal pages are brought up to date.",
		changed: [
			"Sign in with Roblox downloads only images, decals, meshes and the geometry of unions. Sounds, videos, models and every other kind of asset are never downloaded, even when a place refers to them.",
			"Assets made by Roblox's two official groups are treated as Roblox's own, and not downloaded, as Roblox's account's are.",
			"The Terms of Service are governed by the law of England and Wales.",
			"The Privacy Policy names your rights and the Information Commissioner's Office, says what Cloudflare's traffic figures show Roswaal's author, and is corrected where it was out of date: the command line reaches Roblox when you sign in, and Sign in with Roblox is no longer described as coming.",
		],
		fixed: [
			"The Attributions page and ATTRIBUTIONS.md list the VT323 font, and ATTRIBUTIONS.md's paths name the Place Editor's folder as it is now.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.321",
		date: "2026-12-09",
		headline: "Live Sync: a graph's Luau applied to the graph as you pause.",
		added: [
			"Live Sync, in Settings → Compiling, off by default: a graph's Luau typed into in the code editor is applied to the graph at each pause, one step of the graph's undo, with a warning while it is on. The graph opens in a tab of its own behind the editor; the file is written when you leave the editor.",
			"Pause before applying: 0.5, 0.8 or 5 seconds, on a stepped slider; 0.8 by default.",
			"An edit that re-imports the whole file waits for Apply to graph and its preview, unless Large edits is set to Applied too. Luau that does not read waits, saying where.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.320",
		date: "2026-12-09",
		headline: "Sky shadows at 16 bits on low-memory devices, and a test switch for the sun's.",
		changed: [
			"Sky shadow precision's Automatic is Half on a device with 4 GB of memory or less, where Chrome says how much, as on a touch screen: about 50 MB less on a Chromebook.",
		],
		added: [
			"A Profiler test switch, Sun shadow maps at 16 bits, holds the sun's shadow maps in half their memory, about 24 MB less at 2048 a side, to see whether their shadows hold up. Off at every level.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.319",
		date: "2026-12-09",
		headline: "The Profiler lists each texture and buffer the GPU memory holds.",
		added: [
			"Under the Profiler's GPU memory bar, Each texture and buffer lists what holds the memory, largest first: what made each, its format and size, and how many alike. A profile's report lists them too.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.318",
		date: "2026-12-09",
		headline:
			"Metal reflects less and takes little light from light objects, nearer Studio's look.",
		changed: [
			"Metal shows about a fifth as much of what it reflects, and keeps a tenth of the light from PointLights, SpotLights and SurfaceLights. Metal parts in rooms lit by light objects are dark, as in Studio, where they were light grey; in sunlight they look as before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.317",
		date: "2026-12-09",
		headline: "A profile times moving at full size, and a comment at a line's end applies as one.",
		fixed: [
			"A profile's moving rows, and its memory, were measured at a quarter of the pixels after its resolution rows, unless it rebuilt the view. With Lower resolution while moving on they were measured at full size, so the setting looked three times as slow while moving. Both are now measured at the render scale.",
			"Apply to graph keeps a comment typed at the end of a line as a comment box over that statement, and patches only that statement. It re-imported the whole file before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.316",
		date: "2026-12-09",
		headline: "Compiling no longer sends the 3D view the whole place again.",
		fixed: [
			"With a place's 3D view open, each Dynamic compile, and any other read of the project, no longer sends the view the whole place to find it unchanged. In a place of 22,000 instances that doubled the browser's work for each compile.",
		],
		added: [
			"A Profiler test switch, Project refreshed every half second, reads the project again as each Dynamic compile does, so an A/B can weigh what compiling costs while the camera moves. Off at every level.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.315",
		date: "2026-12-09",
		headline:
			"The main action comes last in the code editor's bars, and Recover graph has its own icon.",
		changed: [
			"The draft bar reads Discard, then Apply to graph; orphaned output's bar reads Delete, Discard, then Recover graph.",
			"Recover graph in the tree's menu has its own icon: the graph, with an arrow turning back.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.314",
		date: "2026-12-09",
		headline: "Apply to graph finds its graph, and Luau whose graph is gone can make it again.",
		fixed: [
			"Apply to graph and Open the graph in the code editor, and Open its graph in the place's properties, open the graph that writes the file. They looked for a file named after the graph's id and failed.",
			"Dynamic compiles of a graph wait while its Luau is a draft, as they were meant to.",
			"A draft of a graph's Luau no longer says Saved.",
		],
		added: [
			"Orphaned output: generated Luau that no graph writes any more opens with Recover graph and Delete. Recover graph makes the graph again, from your edits if you typed, where compiling it writes the same file.",
			"A Luau tab left open after its graph and file were deleted offers Recover graph, from the text it still holds.",
			"Recover graph in the tree's menu on stale Luau, beside Remove stale Luau.",
		],
		changed: [
			"Roswaal's Luau outside the output folder opens as orphaned output, not as a hand-written file whose saves were refused.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.313",
		date: "2026-12-09",
		headline: "Edit a graph's Luau in the code editor and apply it to the graph.",
		added: [
			"A graph's generated Luau can be typed into in the code editor as a draft: a bar says whose Luau it is, with Apply to graph and Discard. Nothing is written until Apply, and Dynamic compiles of that graph wait while the draft is open.",
			"Apply to graph keeps every node the edit leaves alone, with its place, colour and comment box, and brings in only the statements that changed, or the block around them where it must. What cannot be nodes becomes Code nodes. A preview first lists the nodes added, removed and changed, the lines, and anything lost; Apply is one undo step.",
			"Syncback reads variables' groups and descriptions back from the comment lines above them.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.312",
		date: "2026-12-09",
		headline: "The light grid lights faces turned towards a SurfaceLight close to it.",
		fixed: [
			"With the Light object grid on, a face turned towards a SurfaceLight a few studs from it is no longer dimmed: at 8-stud cells it is lit as per-pixel lighting lights it, and at 4-stud cells nearly so.",
			"At 16-stud cells, a SurfaceLight narrower than a cell lights what faces it, where it lit nothing before.",
		],
		changed: [
			"Walls beside a SurfaceLight, near the edge of its cone, take a little more of its light from the grid.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.311",
		date: "2026-12-09",
		headline: "Particle resolution Half works everywhere, and an Automatic choice.",
		added: [
			"Particle resolution Automatic: beams and particles are drawn at half size while they cover about twice the screen or more, and at full size again a second after they cover less than one. The Profiler's Live view and A/B reports say how many frames were drawn at half size. Full stays the default.",
		],
		fixed: [
			"Particle resolution Half draws beams and particles at half size in every place, not only where a glow, post effect or heatmap is drawn. WebGPU.",
			"Particles in haze or fog take less work where the air is the same across a particle, the picture unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.310",
		date: "2026-12-09",
		headline: "Lower resolution while moving holds less memory; DataModel redraws less.",
		fixed: [
			"Lower resolution while moving no longer keeps the smaller size's working images after the first fast move: about 63 MB less held at an iPad Pro's Native while drawing at full size. WebGPU.",
			"DataModel no longer reads the whole place again, or every script for its services, each time a file in the project changes, as it did at every compile.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.309",
		date: "2026-12-09",
		headline: "32-bit glow targets on by default; the depth path measured again after each update.",
		changed: [
			"32-bit glow targets is on by default, in the Rendering panel's Performance: Neon's glow is blurred in half the memory, the same to the eye. WebGPU, where the GPU can draw into them.",
			"Automatic's depth path is measured again by each new version, rather than kept from the first version that measured it on this device. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.308",
		date: "2026-12-09",
		headline: "Faster culling, and a Depth path test setting.",
		added: [
			"Depth path (test) in Settings › Graphics and the Rendering panel: Automatic, the default, measures it per device as before; Full or Lean sets it for every frame, to compare the two in a profile. WebGPU.",
		],
		changed: [
			"The view decides which parts are in sight about twice as fast in places with many parts, the result unchanged. WebGPU.",
			"Changing which light kinds are drawn no longer builds the light grid again on the page each time. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.307",
		date: "2026-12-09",
		headline: "Two fixes for an iPad GPU error with the new test switches.",
		fixed: [
			'Particles kept on the GPU (test) no longer sends work to the GPU in the middle of a frame: new particles are written straight into place. Safari once reported "Invalid CommandEncoder" with it on. WebGPU.',
			"The glow's working images are cleared when made, so a frame never reads one before it is drawn into, as after turning 32-bit HDR targets (test) on or off. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.306",
		date: "2026-12-09",
		headline: "A test switch for drawing Neon's glow source in the place's own pass.",
		added: [
			"Glow source in the place's pass (test) in the Rendering panel's Tests, off: while the camera moves on the lean depth path, the place's pass draws Neon's glow source into a second target rather than stopping for it and starting again. The picture is the same. WebGPU, one sample a pixel.",
			"Profiler › Live counts the frames drawn that way, and any draws they dropped.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.305",
		date: "2026-12-09",
		headline: "A test switch for particles kept on the GPU.",
		added: [
			"Particles kept on the GPU (test) in the Rendering panel's Tests, off: particles are sent to the GPU once, when born, and moved there, for less work a frame on the page. Each emitter's particles are drawn oldest or newest first rather than sorted, so dense see-through smoke can overlap in a different order. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.304",
		date: "2026-12-09",
		headline: "A test switch for 32-bit glow targets.",
		added: [
			"32-bit HDR targets (test) in the Rendering panel's Tests, off: Neon's glow is blurred in 32-bit targets rather than 64-bit, half the memory and traffic, where the GPU can draw into them. A/B reports say whether it can. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.303",
		date: "2026-12-08",
		headline: "About 100 MB less GPU memory on an iPad Pro.",
		changed: [
			"The view makes its working images only while it draws into them: the half-size lighting pass's, BlurEffect's, multisampling's, and click picking's depth, which the glow's now lends it. About 100 MB less at an iPad Pro's Native render scale, the picture unchanged. WebGPU.",
			"Depth of field, Highlights and half-size particles give their memory back when turned off.",
			"Profiler › Live's memory bar counts the frame and its depth as Frame targets, and the skybox as Images.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.302",
		date: "2026-12-08",
		headline: "Numbers with a range are sliders in Properties.",
		added: [
			"In Properties, a number with a known range, such as Transparency, Brightness, a light's Range or Atmosphere's Density, is a slider: drag it sideways, or click or tap it to type. Shift drags finer and Ctrl snaps to round steps; on a touch screen, moving your finger away from the row drags finer, and the value shows large at the top of the panel. A value typed past a soft range, such as Brightness 15, is kept.",
			"Each drag, typed value or run of arrow-key presses is one step to undo.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.301",
		date: "2026-12-08",
		headline: "Panels over the place cost the view less.",
		fixed: [
			"Docked panels are solid, without the blur behind them that was worked out again under each panel every frame the place's view changed.",
			"DataModel's tree draws only the rows in sight, and no longer draws itself again whenever the editor around it does.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.300",
		date: "2026-12-08",
		headline: "GPU memory as a bar, split by what holds it.",
		added: [
			"Profiler › Live shows GPU memory as one bar split by kind, as a phone's storage page does, with each kind's amount and share beneath it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.299",
		date: "2026-12-08",
		headline: "The sky's shadow maps take half the memory on tablets.",
		changed: [
			"Sky shadow precision is Automatic by default: Half on a touch screen, about 70 MB less in a large place, and Full elsewhere as before. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.298",
		date: "2026-12-08",
		headline: "Decals and Textures take a quarter of the memory on iPads.",
		added: [
			"Settings › Scene view › Texture compression. Automatic, the default, keeps Decals and Textures compressed on GPUs that read ASTC, as Apple's do: a quarter of the memory, the same to the eye. Off keeps them uncompressed. WebGPU.",
		],
		changed: [
			"The test switch Decals and Textures compressed is gone: it is Texture compression now.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.297",
		date: "2026-12-08",
		headline: "A test switch for compressed Decals and Textures.",
		added: [
			"A test switch, off: Decals and Textures compressed, a quarter of the memory on GPUs that read ASTC, as Apple's do. While on trial each image's uncompressed copy is kept too. WebGPU.",
			"A/B results say whether the GPU reads ASTC images.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.296",
		date: "2026-12-08",
		headline: "The light grid's layers blend narrower by default.",
		changed: [
			"Light grid layers blended narrower is on by default, in the Rendering panel's Performance: a little faster on tablets, and a little nearer Studio. WebGPU.",
			"The test switch Light grid without direction is gone.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.295",
		date: "2026-12-08",
		headline: "Two more test switches for the light grid.",
		added: [
			"Two test switches, both off: Light grid without direction, a measurement that lights faces wrongly on purpose, and Light grid cascades blended narrower. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.294",
		date: "2026-12-08",
		headline: "Light objects cost tablets less by default.",
		changed: [
			"Light grid looked up once and Light objects from the grid alone are on by default, in the Rendering panel's Performance: faster on tablets. Past about 1,024 studs, parts get no light from light objects while the Light object grid is on. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.293",
		date: "2026-12-07",
		headline: "Two test switches for the light grid.",
		added: [
			"Two test switches, both off: Light grid looked up once, and Light objects from the grid alone. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.292",
		date: "2026-12-07",
		headline: "Neon's glow is as wide as Studio's on large screens.",
		fixed: [
			"Neon's glow no longer grows with the screen's height above about 1,050 pixels: it is as many pixels wide as Studio's, so a BloomEffect's Size looks the same on an iPad or a large monitor, and the blur costs less there.",
			"Thin Neon keeps its glow at a lower render scale.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.291",
		date: "2026-12-07",
		headline: "Fewer draws by default.",
		changed: [
			"Decals and Textures by texture, culled parts' draws joined and reflections' images by texture are on by default, in the Rendering panel's Performance. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.290",
		date: "2026-12-07",
		headline: "Three test switches for lighter flying.",
		added: [
			"Three test switches, all off: Sky maps redrawn only at rest, SurfaceLight side spread off, and Lighting cells eased in off. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.289",
		date: "2026-12-07",
		headline: "Six test switches are retired, and the place's shader is smaller.",
		changed: [
			"Soft sun shadows in one lookup, Skip sun shadow lookups, Skip sky light lookups, Glow laid after the frame and Glow path marker are removed from the Rendering panel's Tests, each as it was off. WebGPU.",
			"Far sky light in one lookup is no longer a switch: it is always on, as it was at every level. WebGPU.",
			"The place's shader is about 4.5 KB smaller, and every frame is drawn as in canary.288. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.288",
		date: "2026-12-07",
		headline: "The blur kept in the picture is taken out.",
		changed: [
			'The Depth of field test switch "blur kept in the picture" is removed, and the place is drawn as in canary.285. WebGPU.',
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.287",
		date: "2026-12-07",
		headline: "Fewer draws for Decals and Textures.",
		changed: ["Decals and Textures take fewer draws in places with many of them. WebGPU."],
		added: [
			"Three test switches for fewer draws, all off: Decals and Textures by texture, culled parts' draws joined, and reflections' images by texture. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.286",
		date: "2026-12-07",
		headline: "A fourth depth of field test switch.",
		added: [
			"A Depth of field test switch, blur kept in the picture, off: moving frames no longer write and read the full-size depth for it. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.285",
		date: "2026-12-07",
		headline: "Depth of field's speed-ups return as test switches.",
		added: [
			"Three Depth of field test switches in the Rendering panel's Tests, all off: composite without the depth, slight blurs not gathered, and no composite while moving. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.284",
		date: "2026-12-07",
		headline: "Depth of field no longer stalls iPads.",
		fixed: [
			"Depth of field no longer stalls the view for seconds at a time and heats the device on iPad. It is drawn as in canary.280. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.283",
		date: "2026-12-07",
		headline: "The frame graph no longer slows the view.",
		fixed: [
			"The frame graph in Inspect › Renderer and the Profiler no longer slows the view while it shows.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.282",
		date: "2026-12-07",
		headline: "Sealed rooms under a high roof stay dark.",
		fixed: [
			"Sky light no longer leaks into sealed rooms whose cover sits just past the Sky light reach. WebGPU.",
			"SurfaceLights light faces turned at right angles to a wide light face, as in Studio. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.281",
		date: "2026-12-07",
		headline: "Depth of field costs less.",
		changed: [
			"Depth of field costs less, most of all while the camera moves and where its blur is slight. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.280",
		date: "2026-12-07",
		headline: "Every view's colours read with colour blindness.",
		changed: [
			"Sky light path, Shadow maps, Reflections and Atmosphere haze use colours that read with colour blindness.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.279",
		date: "2026-12-07",
		headline: "Switch views from the stats overlay, with a key on screen.",
		added: [
			"The stats overlay has a button for each view: Final, Lights, Sky light path, Reflections, Glow area, Haze and Shadow maps.",
			"While a view is shown, a key in the corner names it and labels its colours.",
		],
		changed: [
			"The heatmaps, Overdraw and Density run from dark purple to yellow, readable with colour blindness.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.278",
		date: "2026-12-07",
		headline: "Depth of field is drawn.",
		added: [
			"A place's DepthOfFieldEffect blurs what is outside its focus, the sky too, as in Studio. The Rendering panel's Depth of field switch turns it off. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.277",
		date: "2026-12-07",
		headline: "Shading eases over after flying a distance, at no cost at rest.",
		changed: [
			"After flying a distance, the sky's shading eases over in half a second instead of switching, now worked out in the lighting cells themselves: nothing more is drawn once it settles. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.276",
		date: "2026-12-07",
		headline: "Back to full speed: the shading blend after flying is taken out for now.",
		changed: [
			"The sky's shading switches over after flying a distance again, as in canary.274: easing it over cost a tablet several frames a second even at rest. It will come back in a form that costs nothing at rest.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.275",
		date: "2026-12-07",
		headline: "Shading eases over after flying a distance, and flying with the sticks stays sharp.",
		changed: [
			"After flying a distance, the sky's shading near the camera and far off eases over in half a second instead of switching. WebGPU.",
		],
		fixed: [
			"With Lower resolution while moving on, flying with the sticks or keys at 1x or 2x, or turning with the look stick, no longer lowers the resolution.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.274",
		date: "2026-12-07",
		headline: "Sky light reach is 512 studs by default everywhere, with a 192-stud choice.",
		added: ["Sky light reach has a 192-stud choice."],
		changed: [
			"Sky light reach's Automatic is 512 studs on every screen, as far as Studio's, and Unlimited from quality Level 24.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.273",
		date: "2026-12-07",
		headline: "Lower resolution while moving sharpens again sooner.",
		changed: [
			"With Lower resolution while moving on, the view is sharp again about 0.05 s after the camera slows, instead of 0.2 s.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.272",
		date: "2026-12-07",
		headline:
			"Smoother camera drags and pinches, steadier frames while moving, and assets that ease in.",
		added: [
			"Lower resolution while moving, in Settings and the Rendering panel: fewer pixels during fast turns and zooms, sharp again when you slow down. Off by default. WebGPU.",
		],
		changed: [
			"Camera drags and pinches move evenly from frame to frame.",
			"Background redraws are spread across moving frames, and turning redraws sun shadows far less often. WebGPU.",
			"Decals and Textures ease in as they load, and meshes dissolve in from their boxes. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.271",
		date: "2026-12-07",
		headline: "Lights fade in where you look after a jump, instead of slowing the view.",
		changed: [
			"After the camera jumps somewhere new, PointLights, SpotLights and SurfaceLights fade in as their light is worked out, nearest and in view first, rather than slowing every frame until it is. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.270",
		date: "2026-12-07",
		headline:
			"Smoother flying past the sky's near maps, and profiles always measure the finished picture.",
		changed: [
			"The sky's near maps are refilled over more, lighter frames, working only on the part that is read, so flying causes fewer slow frames. WebGPU.",
		],
		fixed: [
			"A profile, benchmark, A/B or soak taken with a view such as a heatmap up measures the finished picture, and the view comes back after.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.269",
		date: "2026-12-07",
		headline: "Tall and wide rooms find their sky light in one lookup.",
		changed: [
			"With Ambient lighting's Grid, everything within the Sky light reach now takes its share of the sky from the coarse lighting cells, one lookup, rather than looking up the sky's maps for each pixel: walls, floors and ceilings of large halls are much cheaper to draw. Their far walls may read a shade darker.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.268",
		date: "2026-12-07",
		headline: "Three more views into the renderer: reflections, glow area and haze.",
		added: [
			"Reflections, Glow area and Atmosphere haze join Show's views for Roswaal's renderer: which pixels read reflections and how much, the part of the screen the glow is drawn in, and how much light the haze took. WebGPU.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.267",
		date: "2026-12-07",
		headline: "A view of how each pixel's sky light is found.",
		added: [
			"Sky light path, among Show's views for Roswaal's renderer, tints the picture by how each pixel's share of the sky was found: open sky past the reach, the lighting cells, the coarse cells, or the costlier sky maps. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.266",
		date: "2026-12-06",
		headline: "The test switches have a group of their own, at the top.",
		changed: [
			"The Rendering panel's test switches are together in a Tests group at the top of Switches.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.265",
		date: "2026-12-06",
		headline: "A stats overlay to watch and record while flying.",
		added: [
			"Stats overlay, in the Rendering panel's Inspect tab or Shift+F2: frame times, quality, GPU stages, what is redrawn each second, and assets, over the view. Record keeps a sample every quarter second, saved as JSON or CSV.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.264",
		date: "2026-12-06",
		headline: "Neon and Glass in Atmosphere's haze as Studio draws them.",
		changed: [
			"Under Atmosphere, Neon keeps its brightness far into the haze, as Studio's does, and its glow fades with it; what is seen through Glass dims as in Studio. WebGPU and WebGL2.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.263",
		date: "2026-12-06",
		headline: "Sun shadows end where Studio's do, and Atmosphere dims far parts as Studio's does.",
		changed: [
			"Sun shadows fade out at the distance Studio's do at each quality level, about 588 studs at Level 21. Levels 22 and up keep them at every distance.",
			"Atmosphere's Density dims parts with distance toward the sky behind them, as Studio does, rather than greying them; Offset sets how much the sky shows through. Beams, particles, Decals and Textures take the same haze.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.262",
		date: "2026-12-06",
		headline: "Glow works only where it can be seen, and the Profiler times it.",
		changed: [
			"Neon's glow is drawn, blurred and laid over only in the part of the screen its halos can reach, rather than across the whole screen. WebGPU.",
			"The Profiler times the glow's sources and its blur as stages of their own, and says what share of the screen the glow covered.",
			"The test switch Soft sun shadows in sixteen lookups is gone; one lookup remains.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.261",
		date: "2026-12-06",
		headline: "Sky light reaches as far as Studio's, and far sky light is one lookup.",
		changed: [
			"Sky light reach's Automatic is 512 studs on a touch screen, as far as Studio's.",
			"Far sky light in one lookup is on at every level: far shade without detail, as Studio draws it, and cheaper. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.260",
		date: "2026-12-06",
		headline: "A first start after an update builds its shaders before loading the place's assets.",
		fixed: [
			"After an update, an iPad could freeze while a place's assets loaded: its shaders are now built one at a time, and before the assets load rather than beside them. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.259",
		date: "2026-12-06",
		headline: "Soft sun shadows on trial.",
		added: [
			"Two test switches under Sun shadows draw a shadow's edge soft, the width Studio's is: Soft sun shadows in one lookup, the candidate for every device, and Soft sun shadows in sixteen lookups, the reference. Both are off by default. WebGPU, Level 10 and up.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.258",
		date: "2026-12-06",
		headline: "Sky light reach: tablets work out the sky's shade near the camera only.",
		added: [
			"Sky light reach, in the Rendering panel, sets how far from the camera the sky's shade is worked out; past it surfaces see the open sky, as outdoors they almost all do. Automatic is 192 studs on a touch screen and unlimited on a desktop.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.257",
		date: "2026-12-06",
		headline:
			"Tablets build their glow, reflection and lighting-cell shaders for the switches in use.",
		changed: [
			"With Build every shader off, the glow, reflection and lighting-cell shaders are built for the Rendering switches in use, after the first frame, instead of for every switch at start. WebGPU.",
			"The start log says Redrawn for each redraw, and Pipelines ready once, when every shader the view draws with is built.",
		],
		fixed: [
			"In the DataModel view, Workspace's Camera and Terrain come first, as in Studio's Explorer.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.256",
		date: "2026-12-06",
		headline: "The start log can time each shader.",
		added: [
			"Time each shader at the next start, in the Rendering panel's start log, builds every shader from scratch one at a time on the next start and lists each one's time. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.255",
		date: "2026-12-06",
		headline: "A wire running past a node is no longer cut short.",
		fixed: [
			"A wire that runs close past a node, without crossing it, is drawn whole again; on the landing page the wire into Print had lost its middle.",
		],
		affects: ["editor", "designer", "docs"],
	},
	{
		version: "1.1.0-canary.254",
		date: "2026-12-05",
		headline: "A second polish pass, from a second look at the same screens.",
		changed: [
			"Collection Callbacks for a property or attribute read On Anchored Changed and On Health Attribute Changed again; events keep Roblox's names, such as On TouchEnded. Either spelling finds them.",
			"Old spellings such as connect, wait and magnitude sit beside the member in use, in its colour, and every row in a search names a member the same way.",
			"Long overloads keep their type's name whole and shorten the arguments instead.",
			"Enum and constructor rows in node search say what they place.",
			"A wire passing under a node is drawn faintly across it, so it no longer looks joined to that node's pins.",
			"Steps in a row of the flow layout line up their pins, so wires between them run straight.",
			"Fit centres the graph in the space the panels leave, with a margin all round.",
			"The Inspector's Label field sits under its heading on every node.",
			"Service Functions that return a list are typed by what it holds, such as { Player } from GetPlayers.",
			"Compile mode reads Default (Interpreted) or Native.",
			"Rename offers to rename the place's script for a hand-written Luau file too.",
			"Settings' This browser row says its state in words.",
		],
		affects: ["editor", "designer", "docs"],
	},
	{
		version: "1.1.0-canary.253",
		date: "2026-12-05",
		headline: "A polish pass over the newest parts of visual scripting.",
		changed: [
			"Node search puts the type you typed first (make Vector3 gives Vector3.new), tags every Roblox constructor, and says what a class row places.",
			"Old lowercase spellings such as magnitude, lookVector and connect are offered in node search, struck through as deprecated.",
			"The Construct and Enum Item pickers show code in their descriptions, keep long names readable, tell overloads apart by their parameters, open on the current choice, and say which item is chosen.",
			"An Enum Item's pin is typed as its enum, in a colour of its own for enums.",
			"A deprecated member is struck through on its node too, and its note names a current replacement when Roblox's points to another deprecated one.",
			"Collection Callbacks are titled by the name they are assigned under, such as On TouchEnded and On PropertyChanged.Anchored.",
			"A wire stops short of a node it passes under, so it no longer looks joined to that node's pins.",
			"Fit keeps clear of floating windows and the bottom strip, and a new graph opens with its start in view.",
			"Remove from the place uses a delete's red button, counts what it will remove as you switch rows, names scripts by where they are in the place, and offers Save and Undo once done; the place's row shows when it has unsaved changes.",
			"Deleting a file whose script is in the place says the script stays there until removed.",
			"Luau import counts Doc comments in its report, and an empty table becomes a New Table node.",
			"Settings' Shaders rows read as the other rows do.",
		],
		affects: ["editor", "designer", "docs"],
	},
	{
		version: "1.1.0-canary.252",
		date: "2026-12-05",
		headline: "Renaming a script can rename it in the place too.",
		added: [
			"Renaming a graph or folder whose script is in the project's place asks whether the place's script takes the new name too. On, the next export writes that same script instead of adding a second beside the old one. Each rename is its own undo step in the place.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.251",
		date: "2026-12-05",
		headline: "Build every shader is a switch like Settings' others.",
		changed: ["Build every shader, in Settings, is a switch like the other on/off settings."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.250",
		date: "2026-12-05",
		headline: "Tablets start with only the shaders they draw with.",
		changed: [
			"Build after an update, in Settings, is now Build every shader. Off, as by default on a touch screen, a start builds only the shaders for the Rendering switches in use, and a switch changed waits a moment for its own. On, as with a mouse, the shaders for every switch are built at start too: on older tablets that makes loading much longer. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.249",
		date: "2026-12-05",
		headline: "A second fix for Neon's glow dropping out on older iPads.",
		fixed: [
			"Neon's glow while the camera moves allows for small differences in how a GPU works out depth, as it already did at rest. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.248",
		date: "2026-12-05",
		headline: "Neon's glow no longer drops out for single frames on older iPads.",
		fixed: [
			"Neon's whole glow no longer vanishes for single frames while the camera moves on an A12X iPad Pro. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.247",
		date: "2026-12-04",
		headline: "Fewer shaders to build before the first frame.",
		changed: [
			"The Rendering panel's Wireframe, heatmap, Overdraw and Triangle density views build their shaders the first time they are shown, not at every start. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.246",
		date: "2026-12-04",
		headline: "A lighter first start after an update, and the start log names slow shaders.",
		changed: [
			"The largest shader, a fallback for filling the sky's lighting cells, is built only on a browser that needs it, so the first start after an update has less to build. WebGPU.",
			"The start log, in the Rendering panel's Inspect tab, lists the shaders that took longest to build.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.245",
		date: "2026-12-04",
		headline: "Tablets no longer build every quality level's shaders after an update.",
		changed: [
			"Build after an update, in Settings, is off by default on a touch screen and stays on with a mouse. A tablet builds the shaders it draws with as it needs them; turn it on there to build them all ahead.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.244",
		date: "2026-12-04",
		headline:
			"Collection Callback nodes are headed by their callback, and the shader build no longer freezes tablets.",
		changed: [
			"A Collection Callback node's header is its callback, such as On Added or On Touched, with Collection Callback beneath.",
		],
		fixed: [
			"The shaders built ahead for every quality level are built one set at a time, so an iPad no longer freezes a few seconds after a place opens following an update.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.243",
		date: "2026-12-04",
		headline: "A marker for how each frame lays Neon's glow.",
		added: [
			"Glow path marker (test), in the Rendering panel and off at every level: a square in the top left of each frame, green if it added the glow while moving, blue if it laid it after the frame, red or magenta if the glow's strength was zero. For finding a flicker in a screen recording. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.242",
		date: "2026-12-04",
		headline: "The Profiler's Live view counts how frames lay Neon's glow.",
		added: [
			"The Profiler's Live view counts frames by how they laid Neon's glow, and any that drew none with the reason. For finding a flicker. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.241",
		date: "2026-12-04",
		headline: "A Glow source view, and Decals and Textures off leaves the glow alone too.",
		added: [
			"A Glow source view in the Rendering panel: the glow alone over black.",
			"Glow laid after the frame (test), in the Rendering panel and off at every level: moving frames lay the glow as still ones do. For finding a flicker. WebGPU.",
		],
		fixed: ["With Decals and Textures off, a Texture over Neon no longer dims its glow."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.240",
		date: "2026-12-04",
		headline: "The Profiler's stages show GPU time, and a test switch for sky light's cost.",
		added: [
			"Skip sky light lookups (test), in the Rendering panel's Ambient lighting group and off at every level: no pixel looks its share of the sky up, so every surface sees the whole sky. For an A/B. WebGPU.",
		],
		fixed: [
			"The Profiler's Stages show the GPU's own time for each stage on WebGPU. The time each was waited for put the whole frame's wait on the first stage, so Sky maps could read 29.5 ms when it took 0.14.",
		],
		changed: ["The Full depth path only test switch is gone."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.239",
		date: "2026-12-04",
		headline: "A test switch that keeps the view on one depth path.",
		added: [
			"Full depth path only (test), in the Rendering panel's Shadows group and off at every level: every frame takes the full depth path, so the view never switches between paths. For finding a flicker. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.238",
		date: "2026-12-04",
		headline: "Neon at the edge of a Texture no longer flickers while the camera moves.",
		fixed: [
			"Neon seen along the edge of a Decal or Texture no longer flickers, with its glow, while the camera moves. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.237",
		date: "2026-12-04",
		headline:
			"Textures, beams and particles stop at the render distance, and the old datatype spellings are deprecated.",
		added: [
			"The old lowercase datatype spellings, such as magnitude, unit, p, lookVector and inverse, struck through like other deprecated members.",
			"Far sky light in one lookup (test), in the Rendering panel's Ambient lighting group and off at every level: past the lighting cells, the sky's shadow is looked up once. For an A/B. WebGPU.",
		],
		fixed: [
			"Decals, Textures, beams and particles past a quality level's render distance are no longer drawn, as parts past it are not.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.236",
		date: "2026-12-04",
		headline:
			"Type new, create or make to build an instance, datatype or enum, and deprecated members are tagged.",
		added: [
			"Search for new, create or make and a class, datatype or enum: new Part gives New Instance set to Part, make CFrame lists every CFrame constructor, new Material gives an Enum Item set to Enum.Material.",
			"A Construct node for the Roblox constructors no other node writes, with optional parameters as optional inputs.",
			"An Enum Item node: pick an enum, then its item.",
			"The old lowercase connect, wait and disconnect, struck through like other deprecated members.",
		],
		changed: [
			"Deprecated members carry a Deprecated tag in menus, pickers and completions, and their tooltips lead with what to use instead.",
		],
		watch: [
			"A connection's methods import as their nodes now that the connection is typed, so c:Disconnect() after sig:Connect(f) becomes the Disconnect node.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.235",
		date: "2026-12-04",
		headline:
			"Remove scripts with no file from the place, Moonwave imports as Doc comments, and Collection callbacks in the node picker.",
		added: [
			"Export's Remove from the place… lists the scripts left in the place whose files were removed or renamed, and takes out the ones left ticked. Undo puts them back.",
			"Importing Luau turns a Moonwave comment on a function or type into a Doc comment when it writes back the same.",
			"The node picker lists a Collection's ready-made callbacks, opened with Ctrl off its wire or with its node selected.",
		],
		watch: [
			"An imported module's Moonwave comments that became Doc comments are written even with comment headers off.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.234",
		date: "2026-12-04",
		headline: "Sun shadows with crisper edges, 1 to 3 ms faster on an iPad Pro.",
		changed: [
			"Simpler sun shadows, on by default, looks each pixel's sun shadow up once near the camera from Level 10 up, rather than four times. Edges are crisper, closer to Studio's. WebGPU.",
			"The Sun shadows in one tap and Sun shadow maps at 16 bits test switches are gone.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.233",
		date: "2026-12-03",
		headline: "A third test switch for sun shadows' cost.",
		added: [
			"Sun shadow maps at 16 bits (test), in the Rendering panel's Shadows group and off at every level: the sun's shadow maps at half their memory, with the same lookups. For an A/B. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.232",
		date: "2026-12-03",
		headline: "A second test switch for sun shadows' cost.",
		added: [
			"Sun shadows in one tap (test), in the Rendering panel's Shadows group and off at every level: each pixel near the camera looks its sun shadow up once rather than four times. For an A/B. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.231",
		date: "2026-12-03",
		headline: "Small Neon glows steadily while the camera moves.",
		fixed: ["Small Neon parts' glow no longer flickers while the camera moves. WebGPU."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.230",
		date: "2026-12-03",
		headline: "A test switch for sun shadows' cost.",
		added: [
			"Skip sun shadow lookups (test), in the Rendering panel's Shadows group and off at every level: the sun's maps are drawn, but no pixel looks its shadow up. For an A/B against Sun shadows off. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.229",
		date: "2026-12-03",
		headline: "Simpler sun shadows by default.",
		changed: [
			"Simpler sun shadows is on at every level: a little less GPU time on every device, with shadows that look the same. It can still be turned off in the Rendering panel's Shadows group.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.228",
		date: "2026-12-03",
		headline: "Collection queries are checked, and each callback has its own node.",
		added: [
			"Create Collection's query is checked as you type it: a bracket left open, a class or property Roblox does not have, or a filter it does not know is warned about on the node.",
			"Dragging a wire off a Collection offers a node for each callback its query's classes have, such as On Touched, On Color Changed, On Added and On Heartbeat, wired and typed. Events only some of a union's classes have are marked.",
		],
		changed: [
			"A Collection Callback's instance in a union such as Part, MeshPart is typed as the classes' nearest common ancestor.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.227",
		date: "2026-12-03",
		headline: "Quick Connect.",
		added: [
			"Shift+Q wires the selected nodes up in the order you picked them, each into the next: the step, and the first value that fits. Wires already there are left alone. On a touch screen it is in a selected node's long-press menu, when more than one node is selected.",
		],
		changed: ["A box selection is taken left to right, so Align's anchor is its leftmost node."],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.226",
		date: "2026-12-03",
		headline: "Collections.",
		added: [
			"A Collection Callback node for Roblox's Collections: Added, Removed, the five RunService steps, any event, a property changing or an attribute changing, on every instance a collection's query matches. It writes function collection.OnTouched(…) and the rest, typed from the query's class.",
			"Collection nodes under Engine Types: Count, For Each, Enabled, Query, Root, Set Enabled and Destroy.",
			"Warnings for a callback assigned twice on one collection, a wait inside a RunService callback or For Each, and an event or property the query's class does not have.",
			"Luau with collection callbacks imports as these nodes. The Services page explains Collections, with an example graph.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.225",
		date: "2026-12-03",
		headline: "Neon glows again with the camera still.",
		fixed: [
			"On an iPad, Neon's glow went away when the camera stopped or only turned, and came back only while it moved. Since canary.222.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.224",
		date: "2026-12-03",
		headline: "If local and while local by default.",
		changed: [
			"A Branch or While Loop with Bind on now writes if local, elseif local and while local, as Roblox has released them for live experiences. Settings › Compiling › Luau syntax turns it off.",
			"StyLua does not format while local yet, so a script with one is written unformatted, with a note saying so.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.223",
		date: "2026-12-03",
		headline: "Deprecated Roblox members are shown, struck through.",
		added: [
			"Deprecated methods, properties and events now appear in the node menu, the node picker, the event and property pickers and code completion, struck through and listed last, as in Roblox Studio's script editor.",
			"A node that uses a deprecated member shows a warning saying what to use instead, where Roblox's documentation says.",
		],
		changed: ["Roblox's engine data is updated to Studio 0.749."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.222",
		date: "2026-12-03",
		headline: "A switch for simpler sun shadows, and a lighter glow.",
		added: [
			"Simpler sun shadows, in the Rendering panel's Shadows group and off at every level: sun shadows take fewer samples at their soft edges and far from the camera. WebGPU.",
		],
		changed: [
			"Neon's glow costs less with the camera still, and on the lean depth path. It looks the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.221",
		date: "2026-12-03",
		headline: "Neon glows as Fast glow drew it, always.",
		changed: [
			"Neon's glow is always drawn the Fast glow way, which matches Studio more closely and costs less while the camera moves. The Fast glow switch is gone.",
			"A BloomEffect now sets only the strength and size of Neon's glow, as in Studio. It no longer blooms other bright parts, and costs nothing in a place with no Neon in view.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.220",
		date: "2026-12-03",
		headline: "Fast glow, an experimental switch.",
		added: [
			"Fast glow, in the Rendering panel's Performance group and off at every level: Neon's glow is added straight onto the picture while the camera moves, with no full-size copy of the frame. A BloomEffect then blooms only Neon, and the glow is a little brighter over lit surfaces than Studio's. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.219",
		date: "2026-12-03",
		headline: "The far light grid can be switched off.",
		added: [
			"Far light grid, in the Rendering panel's Performance group: the light object grid's coarser layers out to about 1,024 studs. Off, the grid ends about 256 studs away, as in canary.217.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.218",
		date: "2026-12-03",
		headline: "The light object grid reaches four times as far.",
		changed: [
			"With Light object grid at 4 or 8 studs, the grid now reaches about 1,024 studs from the camera, with coarser cells past where it used to end. Less of a large place works out each light at every pixel.",
			"The farthest part of the grid takes a few seconds to fill after a light kind is switched or the camera jumps. Profiles and A/Bs wait for it before timing.",
			"Switching anything in the Rendering panel other than the light kinds no longer refills the light grid.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.217",
		date: "2026-12-03",
		headline: "Lighting switches take effect at once again.",
		fixed: [
			"Turning PointLights, SpotLights or SurfaceLights on or off with the camera still left the view unchanged in WebGPU, and the light grid kept the old lights.",
		],
		changed: [
			"WebGL2 gets the lighting speed-ups from the last two builds: a light kind that is off is left out entirely, and SurfaceLights cost less to draw.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.216",
		date: "2026-12-03",
		headline: "Faster lighting in places with many SurfaceLights.",
		changed: [
			"Lights cost less to draw past the light grid's reach, most of all SurfaceLights on large faces.",
			"Parts beside a SurfaceLight's face but out of its reach are drawn as unlit, without the light code.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.215",
		date: "2026-12-03",
		headline: "Turning a light kind off no longer slows the view.",
		fixed: [
			"Turning PointLights, SpotLights or SurfaceLights off in the Rendering panel made the view slower on an iPad, not faster. Lights of a kind that is off are now left out entirely.",
			"Profiles and A/Bs wait for every shader a change needs before timing it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.214",
		date: "2026-12-03",
		headline: "Soak runs in the Profiler, and longer A/Bs.",
		added: [
			"Profiler › Profile › Soak draws the view without a break for 5, 10 or 20 minutes and says each minute's time, and when the device first ran 10% slower as it warmed.",
			"The A/B runs 6, 12 or 24 rounds.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.213",
		date: "2026-12-03",
		headline: "A/B in the Profiler.",
		added: [
			"Profiler › Profile › A/B: Mark A, change any Rendering switch or Graphics setting, then Run A/B. A and B take turns at the camera, so a device warming slows both alike, and each row says what B saves or costs.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.212",
		date: "2026-12-03",
		headline: "Sun through thin parts is a switch, off by default.",
		changed: [
			"The sun through thin parts in soft shadows (Levels 10 to 16) is now a Rendering switch, Sun through thin parts, off at every level. Off, those levels are as fast as before canary.210.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.211",
		date: "2026-12-03",
		headline: "Quality levels without soft shadows no longer pay for them.",
		changed: [
			"Levels 1 to 9 and 17 to 21 leave the soft shadows' work out of their shaders, which canary.210 had made slower on tablets.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.210",
		date: "2026-12-03",
		headline: "Soft shadows let the sun through thin parts, as Studio's do.",
		changed: [
			"At Levels 10 to 16, far shadows under parts thinner than about 3.5 studs let some sun through, as Studio's do; thick parts' shadows stay dark.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.209",
		date: "2026-12-03",
		headline: "Sky through thin walls, tuned against Studio.",
		changed: [
			"The Sky through thin walls switch, still on trial, now lights rooms walled 1 or 2 studs thick about as Studio does near their walls, and keeps the middle of the room and thick-walled rooms dark.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.208",
		date: "2026-12-03",
		headline: "Large places draw at full speed again.",
		fixed: [
			"The WebGPU renderer no longer draws large places more slowly since canary.207. The picture is unchanged.",
		],
		added: [
			"A Rendering switch, Sky through thin walls, on trial and off at every level: the sky's light comes through walls thinner than 4 studs into rooms, as in Studio. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.207",
		date: "2026-12-03",
		headline: "Sky light kept out from under things further from the camera.",
		fixed: [
			"In large places, the ground under slabs, overhangs and bridges up to about 600 studs from the camera is shaded from the sky as in Studio, where it was lit as open ground past about 150 studs. At Quality Levels 1 to 12 this now happens near the camera too.",
			"With Ambient lighting on Grid, the ground under low things is shaded further from the camera.",
		],
		changed: [
			"Large places use up to 16 MB more GPU memory for this (32 MB with Sky shadow precision at Full). Places on a standard Baseplate are unaffected.",
			"At Quality Levels 1 to 12, maps that are never read are no longer drawn as the camera moves.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.206",
		date: "2026-12-03",
		headline: "Thin and distant Neon glows as in Studio.",
		fixed: [
			"Neon that is thin on screen, such as a strip far from the camera, no longer keeps a full glow. Its glow fades as it thins, as in Studio. Wider Neon glows as before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.205",
		date: "2026-12-03",
		headline: "WebGL2 builds its shaders in less than half the time.",
		fixed: [
			"The WebGL2 renderer's main shader builds in less than half the time it did, so changing quality or a Rendering switch waits far less, notably on iPads. The picture is unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.204",
		date: "2026-12-02",
		headline: "Particles are worked out on the GPU.",
		changed: [
			"Each particle's size, transparency, squash, colour and flipbook frame are worked out on the GPU instead of the processor, so particles take about a third less processor time each frame. The picture is unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.203",
		date: "2026-12-02",
		headline: "Particles take less of the processor each frame.",
		changed: ["Particles' colours are worked out faster each frame. The picture is unchanged."],
		fixed: [
			"With Bloom on and no Neon near the camera, parts of the view where Neon had been no longer miss their bloom.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.202",
		date: "2026-12-02",
		headline: "Soft shadows at Levels 10 to 16 in WebGL2 too.",
		changed: [
			"The WebGL2 renderer draws soft sun shadows past the sharp ones at Quality Levels 10 to 16, as WebGPU does.",
			"Sun shadows no longer keep an unused 16 MB map at Level 17 and above.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.201",
		date: "2026-12-02",
		headline: "Thin Neon glows steadily as the camera moves.",
		fixed: [
			"With Bloom resolution at Quarter, as Automatic picks at Native on high-density screens, thin Neon's glow no longer flickers on and off as the camera moves.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.200",
		date: "2026-12-02",
		headline: "Soft shadows past the sharp ones at Levels 10 to 16.",
		changed: [
			"At Quality Levels 10 to 16, sun shadows past the sharp shadows' reach are drawn soft out to 512 studs, as in Studio, where before there were none. WebGPU only.",
			"Below Level 10, soft shadows reach 512 studs, up from 384.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.199",
		date: "2026-12-02",
		headline: "A still view redraws only what moves.",
		changed: [
			"With the camera still, frames drawn for moving particles and beams keep the rest of the place as it was and draw only the particles and beams over it. The picture is unchanged.",
		],
		added: ["Profiles time one frame held as at rest, and say how many frames kept the place."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.198",
		date: "2026-12-02",
		headline: "The CrackedLava switch no longer slows every surface.",
		fixed: [
			"With CrackedLava on, every surface without a texture worked out its material's pattern and then threw it away. Only CrackedLava does now, in both renderers. The picture is unchanged.",
			"Neon's glow, kept at rest since canary.196, was let go every frame by a setting given each frame: it is kept now.",
		],
		added: ["Profiles say in how many frames each row drew the glow again."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.197",
		date: "2026-12-02",
		headline: "A lighter blur for Neon's glow and Bloom.",
		changed: [
			"The blur behind Neon's glow and Bloom does less arithmetic and reads each pixel's centre once. The picture is unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.196",
		date: "2026-12-02",
		headline: "Neon's glow is drawn once while the camera rests.",
		changed: [
			"With the camera still and only particles or beams moving, Neon's glow is kept from the frame before rather than drawn again. The picture is unchanged.",
		],
		added: ["Profiles time one frame with the glow kept, as at rest, beside the frame as set."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.195",
		date: "2026-12-02",
		headline: "Neon's glow costs nothing where no Neon is near.",
		changed: [
			"With no Neon within 400 studs of the camera, the glow is left out of the frame; a BloomEffect still blooms. The picture is unchanged.",
			"One less full-screen depth save each frame where Neon glows on the full depth path.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.194",
		date: "2026-12-02",
		headline: "Changing quality or sky switches no longer stalls a frame.",
		changed: [
			"A quality level change, or switching sky shadows or thin parts in the Rendering panel, redraws the sky's shadows near the camera over a few frames, as edits do.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.193",
		date: "2026-12-02",
		headline: "Even frames under a frame-rate cap, and fairer frame timing.",
		fixed: [
			"A frame-rate cap no longer drops an uneven frame every few seconds on a display running a little faster than its rate.",
			"Dynamic, Steady and the depth path's measurement no longer count the wait behind a frame still on the GPU as the next frame's own time.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.192",
		date: "2026-12-02",
		headline: "Edits no longer stall a frame redrawing the sky's shadows.",
		changed: [
			"After an edit, or as meshes arrive, the sky's shadows near the camera are redrawn over a few frames rather than in one, so the view no longer stalls. They catch up a few frames after the edit.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.191",
		date: "2026-12-02",
		headline: "Decals and Textures out of view are no longer drawn.",
		changed: [
			"Decals and Textures outside the view are left out of each frame, and those next to each other with the same image are drawn together. Their draws now count in the frame's totals.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.190",
		date: "2026-12-02",
		headline: "Less page work a frame, and the sticks and keys a frame sooner.",
		changed: [
			"The camera's corner readouts and axis gizmo are rewritten only when the camera turns or moves.",
			"A selection's box and handles are no longer worked out and rebuilt from scratch every frame.",
			"The touch sticks and movement keys move the camera in the frame they draw, a display frame sooner.",
			"Particle emitters coming into view no longer stall a frame catching up.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.189",
		date: "2026-12-02",
		headline: "Profiles time the page around the 3D view.",
		added: [
			"Profiles time the page's own work for each frame on screen: the renderer, the overlays drawn over the view, and the browser's work before and after. One frame waited for gives averages, with the time in neither the GPU nor the renderer.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.188",
		date: "2026-12-02",
		headline: "The depth path's measurement catches smaller savings.",
		fixed: [
			"Automatic now keeps the lean depth path where it saves half a millisecond or more. It needed 5% before, which a slow device's frames rarely showed. Each device measures again once.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.187",
		date: "2026-12-02",
		headline: "Choices that slowed tested devices are hidden unless asked for.",
		added: [
			"**Show Negative-Impact Settings** in Settings › Graphics, off by default. Choices that made frames slower on tested devices are hidden unless it is on, and marked with a warning where shown: Half Sun shadow resolution and Full Bloom resolution. A choice already made stays shown.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.186",
		date: "2026-12-02",
		headline: "The depth path is measured with the camera still as well as moving.",
		changed: [
			"Automatic measures the depth path for still frames as well as moving ones, and draws each with the faster of the two. The Rendering panel's Inspect tab shows both.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.185",
		date: "2026-12-02",
		headline: "Neon glow costs less with Occlusion culling on and the camera still.",
		changed: [
			"With **Occlusion culling** on, a still camera draws Neon's glow alongside the parts' depth instead of in passes of its own. The picture is unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.184",
		date: "2026-12-02",
		headline: "Profiles no longer count extra frames while the camera moves.",
		fixed: [
			"The Profiler's moving rows timed some frames twice, which made orbiting and panning look about twice as slow as they are.",
			"On a touch screen, a camera at rest no longer redraws for a quarter of a second while it waits to update reflections.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.183",
		date: "2026-12-02",
		headline: "Sky shadows redrawn with less work on iPads.",
		changed: [
			"On Apple devices, redrawing the sky's shadows after an edit runs a quarter as many pixel shader invocations. The picture is unchanged.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.182",
		date: "2026-12-02",
		headline: "Lighter orbiting on touch screens, and Sky shadow precision renamed.",
		changed: [
			"**Sky map precision** is now **Sky shadow precision**. It changes the sky's shadow maps, not the skybox.",
			"On a touch screen, reflections for a new spot are drawn once the camera stays there for a quarter of a second, so orbiting no longer redraws them nearly every frame.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.181",
		date: "2026-12-02",
		headline: "Sun shadows at half size and lighter sky maps, as choices in Settings.",
		added: [
			"**Sun shadow resolution** in Settings › Scene view: Half works the sun's shadow out at fewer pixels, edges a little softer. Full, the default, is as before.",
			"**Sky map precision** in Settings › Scene view: Half keeps the sky's shadow maps in half the memory. Full, the default, is as before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.180",
		date: "2026-12-02",
		headline:
			"Orbiting no longer redraws the near sky maps over and over, and profiles time moving frames as they are used.",
		changed: [
			"**Orbiting the camera keeps the near sky maps where they are** when it circles a point close by: they were drawn again within every quarter turn.",
			"**A profile's moving rows draw the sun's shadow maps as in use, and show the page's own time a frame**: they drew all three every frame.",
			"**WebGPU does less work refilling the near sky maps.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.179",
		date: "2026-12-01",
		headline: "Neon's glow moves far less memory a frame on devices that draw depth first.",
		changed: [
			"**Neon's glow no longer makes WebGPU store and reload the whole frame mid-draw** where the parts' depth is drawn first, as on an iPad Pro: the glow is found alongside that depth. The picture is the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.178",
		date: "2026-12-01",
		headline: "Steady steps down to a half or a third of the display's rate, and sooner.",
		changed: [
			"**Steady goes to a third of the display's rate where half is still too fast**, and steps back up a step at a time.",
			"**Steady halves as soon as the GPU's frames do not fit a refresh**: frames a little over one refresh missed too few to make it halve, and stuttered.",
		],
		fixed: [
			"**Steady's halved rate no longer lets a frame through a refresh early** every couple of seconds.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.177",
		date: "2026-12-01",
		headline: "The light object grid is read with half the samples.",
		changed: [
			"**WebGPU reads the light object grid with one sample of each of its two textures**, not two. The picture is the same to within a level or two.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.176",
		date: "2026-12-01",
		headline: "Profiles time the light grid's filling.",
		fixed: [
			"**A profile's Light grid stage shows what filling the grid costs the GPU**: it read nothing before, as that pass was not timed.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.175",
		date: "2026-12-01",
		headline: "Parts no light reaches skip the light objects' work.",
		changed: [
			"**WebGPU draws parts that no PointLight, SpotLight or SurfaceLight reaches without any of the lights' work.** The picture is the same; places with lights in only some areas gain most.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.174",
		date: "2026-12-01",
		headline: "CrackedLava's glow is Roswaal's own, from Level 22.",
		changed: [
			"**CrackedLava glow is a switch of its own, on from Level 22**: Studio lights the cracks, shadow or not, but draws no glow round them, so Levels 1 to 21 now do the same.",
		],
		fixed: [
			"**WebGPU makes far less garbage each frame while the camera moves**: canary.173 made new lists for every part of the place on every frame, the likeliest cause of the pauses its profiles showed.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.173",
		date: "2026-12-01",
		headline: "Parts lit from the light object grid use a smaller shader.",
		changed: [
			"**WebGPU draws parts inside the light object grid with a smaller shader**, leaving out the per-pixel light loop they never reach. The picture is the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.172",
		date: "2026-12-01",
		headline: "WebGPU does less for Decals, Textures and Glass, and for each light grid read.",
		changed: [
			"**WebGPU draws Decals, Textures and Glass with less shader work, and reads the light grid with less arithmetic.** The picture is the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.171",
		date: "2026-12-01",
		headline: "Light highlights fitted to Studio: fainter on Plastic, much brighter on Metal.",
		changed: [
			"**Light objects' highlights match Studio's more closely**: Plastic's are much fainter, and Metal's are a small, bright spot. SmoothPlastic's were already right.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.170",
		date: "2026-12-01",
		headline: "Bloom follows its own switch.",
		fixed: [
			"**The Bloom switch turns the place's BloomEffect on and off by itself.** It ran only while Neon glow or CrackedLava was on, so CrackedLava's switch made bright Neon bloom.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.169",
		date: "2026-12-01",
		headline:
			"Neon under a cap glows as a ring again, glow fades with distance, and iPad profiles skip the rebuilds.",
		changed: [
			"**Neon's glow fades out between 250 and 400 studs from the camera.**",
			"**Profiles on a touch screen leave out the antialiasing and precision sweeps**, which build the view again, unless Antialiasing and precision sweeps is ticked in the Profile tab.",
			"**Bloom resolution Half now draws as Full**: the parts that glow are drawn at the view's own pixels.",
		],
		fixed: [
			"**Neon set just under another part glowed through it** since canary.167: a hex floor's Neon under its caps glowed whole, not as rings.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.168",
		date: "2026-12-01",
		headline: "A glow pass that will not build leaves out the glow, not the picture.",
		fixed: [
			"**An iPad showed a black view** with canary.167. The glow's new depth copy now writes a colour as well, which Safari may need, and if it still does not build, the glow is left out rather than the whole picture.",
		],
		added: ["**The Rendering panel's Copy report lists the GPU's errors.**"],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.167",
		date: "2026-12-01",
		headline:
			"Neon's glow no longer draws the place twice, frames wait for the GPU, and a profile keeps one GPU device.",
		changed: [
			"**Neon's glow draws only the parts that glow**, against the depth the place already drew. Before, it drew every part a second time.",
			"**Frames wait for the GPU** at every frame rate, as Unlimited did: no more than two are queued, so a rate the GPU cannot keep no longer stutters as the queue fills and drains.",
		],
		fixed: [
			"**A profile builds the view again on the same GPU device**, not a new one each time: an iPad's page was closed while the sixth to eighth was being made.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.166",
		date: "2026-12-01",
		headline: "Frame rate can be capped at 40.",
		added: ["**Frame rate offers 40**, every third refresh on a 120 Hz display."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.165",
		date: "2026-12-01",
		headline: "A profile the page was closed during says where it stopped.",
		added: [
			"**The Profiler says where the last profile stopped** when the page was closed during it, with each step it reached and the GPU memory then, to download.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.164",
		date: "2026-12-01",
		headline: "A profile gives back each view's GPU memory as it builds the next.",
		fixed: [
			"**WebGPU gives back every texture and buffer when its view is built again**, and waits for the old one to go before making the next: a second profile in a row could still close an iPad's page for its memory.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.163",
		date: "2026-12-01",
		headline: "The light object grid is read with half the texture fetches.",
		changed: [
			"**WebGPU reads the light object grid as layers**, half the texels a pixel fetched before. The picture is the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.162",
		date: "2026-12-01",
		headline: "Material grain moves past Studio's levels.",
		changed: [
			"**Material grain is on from Level 22**, with realtime reflections. Studio draws no grain over its materials at any level, and it cost a tablet 3 to 5 ms a frame.",
		],
		fixed: [
			"**A profile's Base rows measure the view's own switches**: they turned Occlusion culling on, which Apple GPUs never run.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.161",
		date: "2026-12-01",
		headline: "WebGPU works out less for each pixel.",
		changed: [
			"**WebGPU's lit shaders skip work the picture does not use**: tests for switches that are on, the glow's colour round trip where there is no glow, a textured material's own pattern, and the debug views' extra work. The picture is the same.",
		],
		fixed: [
			"**Decals and Textures read the light object grid where the parts do** (WebGPU), so an image is lit as the face under it, and every light is no longer worked out again for it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.160",
		date: "2026-12-01",
		headline: "Images are let go of once the view has them.",
		fixed: [
			"**WebGPU lets go of its copy of each image once the view has it**: each of the ten or so views a profile builds held a copy of every Decal, Texture and Sky image, which an iPad's memory ran out under.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.159",
		date: "2026-12-01",
		headline: "Profiles say what they were taken with, and a WebGPU view gives back its canvas.",
		changed: [
			"**A profile records the Graphics settings and the switches changed from the level**, and says the phase each GPU error appeared in.",
			"**Half-size lights are a profile stage of their own**, no longer timed as Glow sources.",
			"**The 8-bit light grid switch is gone**: on an iPad it was slower than the grid as it was.",
		],
		fixed: [
			"**A WebGPU view gives back its canvas when it is replaced**, as a profile does about ten times. An iPad closed the page for its memory on a second profile.",
			"**The half-size light pass no longer runs with every light object switched off.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.158",
		date: "2026-12-01",
		headline: "Light objects resolution says when it applies.",
		fixed: [
			"**Light objects resolution says it applies only with Light object grid Off**, on WebGPU as on WebGL2. With the grid on, every pixel reads the grid whatever it is set to.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.157",
		date: "2026-12-01",
		headline: "An 8-bit light grid switch, to measure what it saves.",
		added: [
			"**8-bit light grid**, a Performance switch in the Rendering panel, keeps the light object grid in half the bytes (WebGPU). It is off at every level; turn it on to compare, or A/B it in Settings › Benchmark.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.156",
		date: "2026-12-01",
		headline: "The Profiler: profiles taken from an exact camera, saved and opened again.",
		added: [
			"**The Performance panel is now the Profiler**, in three tabs: Live, Profile and Benchmark.",
			"**A profile is taken from a camera you set**: type its position, rotation and orbit, or paste the camera line from an older report or the view corner into any field.",
			"**Download results saves a profile, and Open results shows one again** with its camera set in the fields.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.155",
		date: "2026-12-01",
		headline: "Material textures take half the memory.",
		changed: [
			"**Material textures take half the GPU memory they did**, in both renderers, and look the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.154",
		date: "2026-11-28",
		headline: "Sky light near the camera catches up more gently as it moves.",
		changed: [
			"**WebGPU catches up the sky light near the camera every other frame while the camera moves**, and every frame once it stops.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.153",
		date: "2026-11-28",
		headline: "Neon's glow on WebGL2 without drawing the place twice.",
		changed: [
			"**WebGL2 finds what glows from the parts that glow alone**, not by drawing the whole place a second time.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.152",
		date: "2026-11-28",
		headline: "WebGPU builds its later shaders away from the frame.",
		changed: [
			"**WebGPU builds the shaders it needs later on, such as Highlights' and the light grid's, without holding up the frame**, and makes less garbage each frame.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.151",
		date: "2026-11-28",
		headline: "Two waits taken out of Safari's WebGL2.",
		changed: [
			"**WebGL2 no longer waits on the GPU in Safari** to write particles and see-through parts each frame, nor has Safari redo each draw's triangles to Metal's order.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.150",
		date: "2026-11-28",
		headline: "WebGL2's view drawn opaque, as WebGPU's.",
		changed: [
			"**WebGL2's view is drawn opaque**, as WebGPU's is, so the browser no longer blends it over the page each frame.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.149",
		date: "2026-11-28",
		headline: "Fewer draws a frame on WebGL2.",
		changed: [
			"**WebGL2 draws large places in far fewer draws**, a few parts out of view drawn with their neighbours rather than apart: a quarter of the draws in one test place.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.148",
		date: "2026-11-28",
		headline: "The Rendering panel's Quality, Show and Inspect, sorted by who they are for.",
		changed: [
			"**The Rendering panel's View is now Quality and Show.** Show holds the views for your place, and those for Roswaal's renderer, apart.",
			"**Inspect has two tabs, Your place and Renderer.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.147",
		date: "2026-11-28",
		headline: "Quality Levels 22 to 25, past Studio's.",
		added: [
			"**Quality Levels 22 to 25**, past Studio's 21, each adding one of Roswaal's own: realtime reflections, realtime light objects, realtime ambient lighting, then Roswaal's fixes. Automatic never picks them.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.146",
		date: "2026-11-28",
		headline: "The light grid works out only cells near parts.",
		changed: [
			"**The light grid works out light only in cells near parts**, the ones a surface reads, not in the open air.",
			"**The light grid fills again over a few frames**, not one, after the camera jumps or parts change.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.145",
		date: "2026-11-28",
		headline: "Highlights on WebGL2 on iPad.",
		fixed: ["**Highlights draw on iPad with WebGL2.** Their fill and outline never showed there."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.144",
		date: "2026-11-28",
		headline: "Highlights draw only where their parts are on the screen.",
		changed: [
			"**Highlights' fill and outline are worked out only where their parts are on the screen**, not across the whole frame, and not at all when none is in view.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.143",
		date: "2026-11-26",
		headline: "A self-test where WebGL2's Highlights draw nothing.",
		added: [
			"**Where Highlights draw nothing on WebGL2, a benchmark says which step fails**, from a self-test run once.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.142",
		date: "2026-11-26",
		headline: "A WebGL2 benchmark says how it keeps depth.",
		added: [
			"**A WebGL2 benchmark or profile says how depth is kept**: reversed, as on WebGPU, or written by each pixel where the browser cannot reverse it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.141",
		date: "2026-11-26",
		headline: "A benchmark says where Highlights stop.",
		added: [
			"**A benchmark or profile reports GPU errors from before it began** as well, and on WebGL2 whether Highlights drew nothing, checked once when a place's Highlights are first drawn.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.140",
		date: "2026-11-26",
		headline: "WebGL2 errors in a benchmark's results.",
		added: [
			"**A benchmark or profile on WebGL2 says what it could not draw**, as on WebGPU: a shader that did not build, a target not complete, an error WebGL kept, with the station it was first seen at.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.139",
		date: "2026-11-26",
		headline:
			"Ambient lighting's coarse cells over four frames, and a Smoothness run names its slowest frames.",
		changed: [
			"**Ambient lighting's coarse cells are worked out again over four frames** as the camera moves on, not in one, the old cells read until the new are done.",
		],
		added: [
			"**Smoothness names its slowest frames**: each over three refreshes, with the page's time and what was drawn again in it, in the report and the results file.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.138",
		date: "2026-11-26",
		headline: "The light grid at 4 studs on a tablet.",
		changed: [
			"**On a touch screen, Light object grid Automatic is 4-stud cells**, not 8: an iPad Mini holds 60 Hz at Native with them, and a SpotLight's or SurfaceLight's light spreads half as far past its cone.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.137",
		date: "2026-11-26",
		headline: "The light grid keeps a light off what faces away from it.",
		fixed: [
			"**The light grid no longer lights what is behind a SurfaceLight**, or round a SpotLight outside its cone, within half a cell of it: a light on a wall lit the wall it was on.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.136",
		date: "2026-11-26",
		headline: "Ambient lighting's cells worked out only near parts.",
		changed: [
			"**Ambient lighting's cells are worked out only near parts** as the camera moves: the open air over a place and empty ground are left as open sky, about half the work in a dense town and more in open places, for the same picture.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.135",
		date: "2026-11-26",
		headline: "A profile goes on where shaders never finish.",
		fixed: [
			"**A profile or benchmark no longer stops for good** where the browser never finishes the view's shaders, as an iPad's profile did at Antialiasing FXAA: after 45 seconds it measures what is drawn, and a profile says so, with any GPU errors.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.134",
		date: "2026-11-26",
		headline: "Ambient lighting's Grid shaders leave Realtime out.",
		fixed: [
			"**Ambient lighting on Grid** draws with shaders that hold only Grid's work, not Realtime's as well, which a tablet's GPU paid for though it never ran.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.133",
		date: "2026-11-26",
		headline: "A benchmark says the GPU errors it met.",
		added: [
			"**GPU errors in a benchmark's results**: with WebGPU, anything the browser refused to draw is listed in the report, the results file and on the end screen, with the station it was first seen at.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.132",
		date: "2026-11-26",
		headline: "File buttons that look like buttons.",
		fixed: [
			"**The Benchmark page's file buttons** (Choose two files, Choose a file, Compare with a file) look and size as every other button, a touch screen's too.",
			"**A note written into a Settings box**, such as what a profile import set, lines up with the rows above it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.131",
		date: "2026-11-26",
		headline: "Graphics settings as a file, to send or import.",
		added: [
			"**Settings profile, on the Benchmark page**: Export saves the Graphics settings as a file; Import sets them from one, such as a profile sent for a test, and says anything this version does not offer.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.130",
		date: "2026-11-26",
		headline: "Ambient lighting's Grid reaches 768 studs.",
		changed: [
			"**Ambient lighting on Grid** reads coarser 16-stud cells past the 4-stud ones, out to 768 studs round the camera, in place of the sky's maps; they are worked out again only when parts move or the camera moves on 128 studs.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.129",
		date: "2026-11-26",
		headline: "Ambient lighting from the lighting cells, on a tablet.",
		added: [
			"**Ambient lighting in Graphics**: Grid reads where the sky's light reaches from the lighting cells round the camera, and past them far fewer of the sky's maps; Realtime works it out at every pixel, as before. Automatic is Grid on a touch screen and Realtime elsewhere.",
		],
		changed: [
			"**Sky shadows is Ambient lighting** in the Rendering panel: rooms closed from the sky get Ambient, not OutdoorAmbient.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.128",
		date: "2026-11-26",
		headline: "Open Luau wears the Luau logo.",
		changed: [
			"**Open Luau** on a graph's menu shows the Luau logo, as a Luau file does in the Project panel.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.127",
		date: "2026-11-26",
		headline: "Benchmark results save as one file on an iPad.",
		fixed: [
			"**Benchmark results saved to Files on an iPad or iPhone** are the results file alone, without a text file of its name beside it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.126",
		date: "2026-11-26",
		headline: "Compile mode in a list, and a deprecation that says what to use.",
		changed: [
			"**Compile mode, Interpreted or Native**, in a graph's settings and a function's Inspector, in place of the Native code box. A function in a script that is Native as a whole says so.",
		],
		added: [
			"**Use instead and Reason on a deprecated function**: written as `@[deprecated {use = …, reason = …}]`, so the Luau linter's warning says them. Import as graph reads them back, with `@native` in the same brackets.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.125",
		date: "2026-11-26",
		headline: "Benchmark files named for what they measured.",
		changed: [
			"**A benchmark's results file says what kind of run it was** and the renderer: roswaal-benchmark-5-smoothness-webgl2-2026-11-26T08-09.json, or pixel-cost, full-sweep, current, and ab with the switch's name.",
		],
		fixed: [
			"**A benchmark no longer stops when the site fails to send a model for a moment**: it asks again.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.124",
		date: "2026-11-26",
		headline: "Highlights on WebGL2.",
		fixed: [
			"**Highlights draw with WebGL2**, as with WebGPU: fill, outline, AlwaysOnTop and Occluded.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.123",
		date: "2026-11-26",
		headline: "Benchmark settings in a line each, and room on an iPad Mini.",
		changed: [
			"**Settings, Benchmark** says each run in a line, as Graphics does, with an i for the rest.",
			"**Settings on an iPad Mini** puts each control under its name, so the words have the page's width.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.122",
		date: "2026-11-26",
		headline: "WebGL2 benchmark times as the screen shows them.",
		fixed: [
			"**A WebGL2 benchmark times each frame until the GPU is done with it**, one at a time: since canary.117 it took Safari's word that a frame was done before it was, and read an iPad's frames at less than half what they took. Its times from canary.117 to .121 are too low.",
			"**Smoothness counts the refreshes missed against the display's own refresh**, measured with nothing drawn: where nearly every frame was late, it counted none missed.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.121",
		date: "2026-11-26",
		headline: "Smoothness: a benchmark of the frames that reach the screen.",
		added: [
			"**Smoothness, on the Benchmark page**: the same scenes and movements, paced by the display as in use, with nothing on the GPU timed. Each station says the frames that reached the screen each second, the longest gap between two, and the refreshes that showed no new frame: how smooth it looks, where the benchmark says what it costs. Its results compare with another Smoothness run's.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.120",
		date: "2026-11-26",
		headline:
			"Less measuring while you move: light objects are set, and the depth path is measured once.",
		changed: [
			"**Light objects resolution is Full, Half or Quarter**, Full by default; Automatic is gone, and a saved Automatic reads as Full. It measured as the view moved, afresh for every place and size, and cost more than it saved. Dynamic optimization still takes it to half, then a quarter, while frames do not fit.",
			"**The depth path is measured once on each device and kept**, rather than again for every place, size and benchmark station (WebGPU).",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.119",
		date: "2026-11-26",
		headline: "Settings: Graphics, and the benchmark on a page of its own.",
		changed: [
			"**Settings › Scene view is now Graphics.**",
			"**The benchmark has its own page in Settings**, under Place Editor beside Graphics: its runs, and comparing two results.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.118",
		date: "2026-11-26",
		headline:
			"Moving through a busy place hitches far less: reflections and the sky's light are spread out and cheaper.",
		changed: [
			"**Each face of the reflection cube draws only what it sees**, not the whole place six times over.",
			"**WebGL2 draws a new reflection cube a face a frame**, as WebGPU does, the last one shown until it is done, rather than all six in one frame.",
			"**WebGL2 works out the sky's light through thin walls in two steps**, as WebGPU does, with a 27th of the work it took each time the camera moved on.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.117",
		date: "2026-11-25",
		headline: "A WebGL2 benchmark shows its frames as it times them.",
		fixed: [
			"**A benchmark on WebGL2 shows each frame it draws**, rather than one in the middle of each motion and one near its end, and keeps two frames in flight as WebGPU's does: it waited for the GPU by reading a pixel back, which gave the page no turn to show anything and emptied the GPU each frame.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.116",
		date: "2026-11-25",
		headline: "WebGL2 benchmarks no longer stall on every moving frame.",
		fixed: [
			"**A benchmark on WebGL2 no longer stalls each moving frame**: it waited for the GPU to finish at every stage of every frame, which on an iPad took 60 to 137 ms a frame and skipped the camera to the end of each movement. Nothing it measured that way was kept.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.115",
		date: "2026-11-25",
		headline:
			"A tablet keeps up at Native with light objects: a coarser grid by default, filled more cheaply as you move.",
		changed: [
			"**On a touch screen, Light object grid Automatic is 8-stud cells** for Soft and Realistic places alike: an iPad Mini kept 60 Hz at Native with it. On a computer, Automatic stays 4-stud cells for Soft and light at every pixel for Realistic.",
			"**Moving fills the light grid's new cells over a few frames** rather than all in one, so crossing a cell does not cost a frame; until they are filled, the grid is read where it was.",
			"**Light objects' paths through the parts skip empty space** 8 studs at a time, so filling the grid costs less where the place is open.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.114",
		date: "2026-11-25",
		headline: "WebGL2 leaves out what is switched off, and draws the place without copying it.",
		changed: [
			"**WebGL2 builds its shaders for the switches that are on**, as WebGPU does, leaving out the code for what is off: the light grid, lights in a place with none, and the rest. Until one is built, the shader for every switch draws.",
			"**WebGL2 without multisampling draws the place straight into the texture the glow and post effects read**, rather than copying it there once or twice a frame, and leaves depth it no longer reads in the GPU's tile memory.",
			"**A benchmark run records the depth path and light objects resolution Automatic measured**, which it runs with too, so a comparison says when they differ.",
		],
		fixed: [
			"**Hovering a reroute knot shows the ring that moves it**, not the middle that starts a wire.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.113",
		date: "2026-11-25",
		headline: "Knots and wildcard pins are easier to drag a wire from, and show where.",
		changed: [
			"**Most of a reroute knot starts a wire**, not only its middle; the ring round it, now wider, moves the knot.",
			"**A wildcard pin can be grabbed further out**, off the node's edge, without reaching into the next row.",
			"**Hovering a knot or a wildcard pin shows where a drag starts**: its grab area, behind the dot, in the pin's colour.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.112",
		date: "2026-11-25",
		headline: "Shadow maps draw only what they cover, and moving a light refills only round it.",
		changed: [
			"**The sun's shadow maps and the sky's maps draw only the parts within their sides**, not the whole place each time (WebGPU and WebGL2).",
			"**Moving, adding or removing a light fills the light grid again only where that light reaches**, not all of it (WebGPU and WebGL2).",
			"**Occlusion culling draws its own depth pass only on frames it reads back**: while the camera moves, the place's pass draws its depth itself.",
			"**The light grid fills in rows of 32 cells**, so a thin strip of new cells leaves no part of the GPU idle.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.111",
		date: "2026-11-25",
		headline: "Less work for the GPU each frame, with the same picture.",
		added: [
			"**A benchmark run records the Scene view settings it ran with**: the quality level, render scale and each effect's resolution. Comparing two runs says which settings differ.",
		],
		changed: [
			"**The GPU's passes are timed only as often as something reads the times**: every frame for a benchmark, a profile or the Performance panel's graph, one frame in four for Automatic quality, and otherwise not at all. Reading the times makes Safari wait for the GPU.",
			"**The frame's depth stays on the GPU's chip** when nothing reads it after the glow, instead of being written out and read back each frame.",
			"**Light objects cost less on the light grid**: under Soft, each pixel reads one grid texture rather than two; the grid's cells inside parts and lights too faint to show are not worked out; and its wrapping costs no division (WebGPU and WebGL2).",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.110",
		date: "2026-11-25",
		headline:
			"WebGL2 catches up with WebGPU's savings: half-size lights and particles, and the reflection grid.",
		added: [
			"**Light object resolution on WebGL2**: light objects worked out at half or a quarter of the pixels, as on WebGPU, where the light grid is off. Automatic measures which one the device keeps up with.",
			"**Reflection grid on WebGL2**: scene reflections drawn once a cell and kept, as on WebGPU.",
			"**Particle resolution on WebGL2**: beams and particles at half size, where antialiasing is not MSAA.",
		],
		fixed: [
			"**Thin Neon parts no longer flicker in the glow on WebGL2**, as on WebGPU.",
			"**Reflections on WebGL2 are read from where they were drawn**, not from the camera.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.109",
		date: "2026-11-25",
		headline: "A canary's version stays inside its box on the landing page.",
		fixed: [
			"**A long version no longer breaks out of its box** beside the name on the landing page, as a canary's did in Safari on an iPad. Where there is no room beside the name, it goes under it.",
		],
		affects: ["docs"],
	},
	{
		version: "1.1.0-canary.108",
		date: "2026-11-25",
		headline: "The light object grid on WebGL2, with Soft.",
		added: [
			"**Light object grid on WebGL2**, as on WebGPU: cascades of cells round the camera, parts blocking light in the finest, and Soft's light where the place is Soft. Where the device cannot draw to float textures, light objects are worked out per pixel as before.",
		],
		fixed: [
			"**A place whose light objects are all removed no longer keeps their light** on the light grid (WebGPU).",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.107",
		date: "2026-11-25",
		headline:
			"Hand-written Luau is edited in its tab, and a hand-edited generated file can come back into its graph.",
		added: [
			"**A hand-written Luau file is edited in its tab**, saved as you type, on leaving it and on Ctrl+S, with completion and hover: on a tablet there is no other editor to hand it to. Generated Luau stays read-only.",
			"**Syncback: bring into graph.** Where a compile skips a generated file edited since it was written, the compile results offer to rebuild its graph from the file, as Import as graph builds one, and compile it over the file. Undo puts the graph back.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.106",
		date: "2026-11-25",
		headline: "Render scale is its own setting, and a Full sweep measures each one.",
		added: [
			"**A Full sweep ends with every render scale**, from 50% to Native, at the level the view was at: what a pixel costs at each station. It is left out of the sweep's score.",
		],
		changed: [
			"**The quality level no longer sets the render scale.** Render scale is Native by default; a saved Automatic reads as Native. Dynamic still draws fewer pixels while frames do not fit.",
			"**A Full sweep runs every quality level at Native**, so its levels differ only in what each level sets.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.105",
		date: "2026-11-25",
		headline: "The light grid catches up going up and down as it does going across.",
		changed: [
			"**Going up or down fills only the light grid's new layers**, as going across does: about half the cells on a long descent, and no cascade filled whole again.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.104",
		date: "2026-11-25",
		headline: "Native code and optimization, for a graph and for its functions.",
		added: [
			"**Optimization and Native code in a graph's settings**, beside Type checking: they write `--!optimize` with its level and `--!native` at the top of the file.",
			"**Native code and Deprecated on a function**, in the Inspector: they write `@native` and `@deprecated` above it.",
			"**Import as graph reads them back**: the file's `--!native` and `--!optimize`, and a function's `@native` and `@deprecated`. A function with any other attribute stays as code.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.103",
		date: "2026-11-25",
		headline: "Cast To on an output pin, a wider drop to grow a pin, and fixes.",
		added: [
			"**Cast To on an output pin's menu**: the palette opens on its casts, and the one picked arrives wired to the pin.",
			"**A wire can be let go just outside a node to grow it a pin**, and while it is dragged, the node it would join is outlined with what it would add.",
		],
		changed: [
			"**Random BrickColor and Now are values**, as Random is: each wire they feed reads its own. A graph with execution wires through them has those wires joined when it opens.",
		],
		fixed: [
			"**A Luau file's tab shows the file as it is now** when you go back to it, and when a compile rewrites it: it showed the file as it was when its tab was opened.",
			"**A CylinderMesh is round**, as wide as the narrower of its part's X and Z, as Studio draws it: it was drawn oval.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.102",
		date: "2026-11-25",
		headline: "Reaching a new area spreads its catching up over frames.",
		changed: [
			"**Reaching a new area no longer stacks its catching up into the same frames**: a share of the near sky maps, a face of the reflection cube and a whole light object grid each draw the whole place, and now at most one goes in a frame, the rest the frames after.",
		],
		added: [
			"**Light object grid and Reflection cube** have their own rows in the Performance panel's stages, apart from the sun's shadows.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.101",
		date: "2026-11-25",
		headline: "The 4-stud light grid no longer darkens MeshParts and turned parts.",
		fixed: [
			"**The 4-stud light object grid no longer darkens MeshParts and turned parts**: each part counted as the whole box round it, so a mesh's hull or a part turned at an angle darkened and blocked the air round it. Turned parts now count as what they fill, wedges, balls and cylinders by their shape, and MeshParts not at all.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.100",
		date: "2026-11-25",
		headline: "Parts block light objects on the light object grid, and darken the cells they fill.",
		added: [
			"**Parts block light objects on the light object grid** near the camera, and the cells they partly fill keep only the light of the air round them, as Studio's Soft voxels do: a room's corners darker, walls between a light and what is behind them. A surface takes its light from the air in front of it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.99",
		date: "2026-11-25",
		headline: "The light object grid fills only what the camera newly reaches.",
		changed: [
			"**The light object grid fills only the cells the camera newly reaches** as it goes across, rather than a whole grid each time it moved on: walking costs a sliver of what it did, and the grid no longer hitches when it catches up.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.98",
		date: "2026-11-25",
		headline: "SpotLights in a Soft place light as Studio's do.",
		fixed: [
			"**SpotLights in a Soft place light as Studio's do**: their light goes every way, as a PointLight's, dimmed by how much of the sphere their cone covers, so the parts beside one are lit and the floor under a narrow one hardly is. Fitted to Studio's screen captures at 60, 120 and 180 degrees.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.97",
		date: "2026-11-25",
		headline: "Soft light objects as bright as Studio's, and falling off as theirs do.",
		fixed: [
			"**Light objects in a Soft place are as bright as Studio's and fall off as theirs do**: they were brighter, and kept their strength out to most of their Range. Fitted to Studio's screen captures of a PointLight's walls under Soft.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.96",
		date: "2026-11-25",
		headline: "The view takes the place's Camera field of view.",
		added: [
			"**The view takes the place's Camera field of view**, as Studio's does: FieldOfView, and the angle FieldOfViewMode holds as the view is resized, Vertical, Diagonal or MaxAxis. A place without a Camera is 70 degrees vertical, as before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.95",
		date: "2026-11-25",
		headline: "Light objects follow the place's LightingStyle: Soft or Realistic.",
		added: [
			"**Light objects follow the place's LightingStyle**, which replaced Technology: Soft, the default for a new place in Studio, lights them flat in 4-stud cells, a face lit whichever way it turns, as Studio draws it; Realistic, each pixel works out its own. A place from before LightingStyle follows its Technology: Voxel and Compatibility as Soft, ShadowMap and Future as Realistic.",
			"**Light object grid** has Automatic, now the default, which follows LightingStyle, and 4 studs.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.94",
		date: "2026-11-25",
		headline: "Properties leaves out deprecated properties; the place's panel shows what it draws.",
		changed: [
			"**Properties leaves out deprecated properties**, as Studio's does: Lighting's Technology, which LightingStyle replaced, Outlines and the like. The place keeps them as they are.",
			"**The place's own panel shows what it draws**: Renderer, Frame rate and the lighting notes are gone from it. Renderer and Frame rate are in Settings › Scene view and the Rendering panel.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.93",
		date: "2026-11-25",
		headline: "Particle resolution: beams and particles at half size.",
		added: [
			"**Particle resolution**, in Settings › Scene view and the Rendering panel: Half draws beams and particles at half the pixels across and down, a quarter as many, into a layer laid over the place, so smoke and sparks that cover much of the view cost far less. Where the place has no Neon glow, bloom or post effects, they stay at Full, the default. WebGPU.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.92",
		date: "2026-11-25",
		headline: "Light object grid: light objects worked out once round the camera.",
		added: [
			"**Light object grid**, in Settings › Scene view and the Rendering panel: light objects worked out into three grids round the camera, of cells 8, 16 or 32 studs and twice and four times that, again only when the lights change or the camera moves on. Each pixel blends the cells round it and turns the light to its own face, so edges stay sharp; the light's fall softens to the cells' size, and the cost no longer grows with the lights. Off by default. WebGPU.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.91",
		date: "2026-11-25",
		headline: "Thin Neon's glow flickers less as the camera moves.",
		fixed: [
			"**Neon thinner than a pixel glows more steadily as the camera moves**: in the glow's pass it is drawn at least a pixel and a half wide across the screen and dimmed to match, so it is no longer caught on some frames and missed on others. Neon panels and the Textures over them are as before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.90",
		date: "2026-11-25",
		headline: "Light objects and Sky light at Half or Quarter keep edges and corners sharp.",
		fixed: [
			"**Light objects and Sky light at Half or Quarter no longer step along edges and corners**: where two faces met, a pixel took light worked out for the other face. Each pixel now takes only light worked out for a face turned its way, and works out its own along the line where faces meet.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.89",
		date: "2026-11-25",
		headline: "Particle animation rate, and Surface reflection accuracy.",
		changed: [
			"**Effects while still is now Particle animation rate**, with Third and Quarter beside Full and Half: particles and beams drawn every display frame, or one in two, three or four, while the camera is still. Automatic is Half on a touch screen and Full on a computer.",
			"**Reflection updates is now Surface reflection accuracy**, and its Following choice is Exact.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.88",
		date: "2026-11-25",
		headline:
			"A tablet stays cooler: fewer frames with the camera still, and sun shadow maps drawn only when needed.",
		added: [
			"**Effects while still**, in Settings › Scene view and the Rendering panel: moving particles and beams drawn at half rate while the camera is still, so a tablet rests between frames. Automatic halves them on a touch screen; moving the camera draws at full rate at once.",
		],
		changed: [
			"**Sun shadow maps are drawn again only when the view moves past them**: each is drawn a little wider than it needs and kept while the camera stays inside it, rather than redrawn as the camera moves. Shadow texels are an eighth wider.",
		],
		fixed: [
			"**Decals and Textures on see-through parts sit behind see-through parts in front of them**: they showed over every see-through part, and Glass in front cut them off.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.87",
		date: "2026-11-25",
		headline: "Light objects at Half stay sharp above 100% render scale.",
		fixed: [
			"**Light objects and Sky light at Half no longer soften surfaces above 100% render scale**: at 150% they were worked out at fewer pixels than the screen has. Half now never goes below the screen's own detail; at Native and at 100% and below it is as before.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.86",
		date: "2026-11-25",
		headline: "Roswaal Benchmark 5: Reflections and Bloom stations.",
		added: [
			"**Roswaal Benchmark 5** adds two stations: **Reflections**, Metal blocks, Glass panes and reflective balls over a reflective floor; and **Bloom**, a BloomEffect over bright parts with no Neon. Scores compare with Benchmark 5 runs only.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.85",
		date: "2026-11-25",
		headline: "Only what reflects reads reflections, and reflections can be kept on a grid.",
		fixed: [
			"**Parts that reflect nothing no longer read the sky and the reflection cube**: every pixel read them to mix in none of it, a large share of a frame on a tablet at Native. Reflective parts, Glass and Metal look as before.",
		],
		added: [
			"**Reflection updates**, in Settings › Scene view and the Rendering panel: the place round the camera drawn again as the camera moves, or kept on a 32, 64 or 128-stud grid, drawn once for each cell the camera enters and read while it stays. Automatic keeps a 64-stud grid on a touch screen and follows on a computer. WebGPU.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.84",
		date: "2026-11-25",
		headline: "The sky's light at half or a quarter of the pixels.",
		added: [
			"**Sky light resolution**, in Settings › Scene view and the Rendering panel: how much of the sky each surface sees, Sky shadows' work, at every pixel or at Half or Quarter, in the same pass as Light objects resolution's. It saves most on a tablet at a high render scale.",
		],
		changed: [
			"**Dynamic optimization takes the sky's light at half second**, after light objects at half and before bloom.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.83",
		date: "2026-11-25",
		headline: "Hiding one panel from the Panels menu hides only it.",
		fixed: [
			"**Hiding a docked panel from the Panels menu closes only that panel** where others share its side. It hid the whole side, so panels merged into one card and taken apart again hid and showed together. A panel alone on its side still takes the side with it, as before.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.82",
		date: "2026-11-25",
		headline: "Neon glows the same with MSAA, and the corner says where the camera is.",
		fixed: [
			"**With MSAA, Neon's glow is as tight as with every other antialiasing mode, and costs less**: its source is drawn one sample a pixel, and at half size where the quality level or Bloom resolution asks. WebGPU.",
		],
		added: [
			"**Where the camera is, under its rotation in the view's corner**, as Roblox writes a Position, and in Inspect's Copy report: a view in a report can be put back exactly.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.81",
		date: "2026-11-25",
		headline: "Dynamic optimization takes bloom and light objects down a step at a time.",
		changed: [
			"**Dynamic optimization takes four savings in turn while frames do not fit**: light objects at half the pixels, bloom at half, bloom at a quarter, then light objects at a quarter. It gives them back, the last first, once frames fit with room, and never raises a resolution set lower in Settings.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.80",
		date: "2026-11-25",
		headline: "Bloom, shadow maps and textures each have a resolution of their own.",
		added: [
			"**Bloom resolution**, in Settings › Scene view and the Rendering panel: Neon's glow and BloomEffect at the quality level's pixels, or at Full, Half or Quarter.",
			"**Shadow map size**: the sun's maps at the quality level's size, or at 512 to 4,096 texels a side.",
			"**Texture resolution**: the material textures read at their own size, or at Half or Quarter, which a GPU short of memory bandwidth reads faster.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.79",
		date: "2026-11-25",
		headline:
			"Occlusion culling costs nothing where it cannot help, and Auto where Automatic does not fit.",
		changed: [
			"**Occlusion culling tests only meshes**, where leaving out what is hidden saves work; parts keep being drawn together, and a place without meshes pays nothing for the switch.",
			"**Occlusion culling does no work while the camera moves**, when what it measured could not be used.",
			"**Automatic reads Auto in the Rendering panel where a dropdown or a choice has not the room**, and in full where it has.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.78",
		date: "2026-11-25",
		headline: "Occlusion culling is off at every level.",
		changed: [
			"**Occlusion culling is off at every quality level, on every GPU**: the depth pass it needs measured slower than what it saved on an iPad Mini and on an RTX 40. It stays in Rendering › Switches › Performance, for a place that hides much behind walls.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.77",
		date: "2026-11-25",
		headline: "Probe a spot in the view, and find what is costly at this view.",
		added: [
			"**Probe, in the Rendering panel's Inspect tab**: armed, a tap on the view says which part and material is there, how many light objects reach it and of which kinds, whether the sun reaches it, how much of the sky it sees, and what it costs to shade, and marks the spot.",
			"**What's costly here**: each switch that is on, turned off alone at this view, and the three that save most, each with Turn off.",
		],
		changed: [
			"**The view is no longer dimmed under the Rendering panel on a touch screen**, and still takes a touch to move the camera or probe a spot; its button or the sheet's grab puts the panel away.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.76",
		date: "2026-11-25",
		headline: "Inspect shows what Automatic chose, this frame's time, and a held comparison.",
		added: [
			"**Automatic's choices, in the Rendering panel's Inspect tab**: the renderer, the quality level, the depth path, light objects' resolution and Dynamic, each with what was measured in this place.",
			"**Hold to compare**: pressed and held, it turns back the switch changed last, and lets it go on release.",
			"**This frame**, the frame's time stage by stage, and **Views** as tiles with their legends, in Inspect.",
			"**Copy report**: the version, the browser, Automatic's choices and the start log, to paste into an issue.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.75",
		date: "2026-11-25",
		headline: "A start log says where opening a place stopped, after a freeze.",
		added: [
			"**Start log, in the Rendering panel's Inspect tab**: each step of opening a place or starting the view, with its time, kept in this browser for the last three starts. A start that never finished, because the page froze or was closed, is named at the next start with the step it stopped after. **Copy log** copies it for a report.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.74",
		date: "2026-11-25",
		headline:
			"The Rendering panel has three tabs, and comes up from the bottom on a tablet held upright.",
		added: [
			"**Picture, Switches and Inspect tabs in the Rendering panel**: the quality level and Scene view settings, the switches and steps, and the gizmos and tools.",
			"**On a touch screen held upright, the Rendering panel is a sheet from the bottom**, so the view stays in sight above it. Drag or tap its grab for Peek, which shows the three switches changed last, Half or Full.",
			"**A search over the switches**, by name or by what they do, and **a group's count turns the whole group on or off**.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.73",
		date: "2026-11-25",
		headline: "The Rendering panel fits a finger, and says what each switch does on a tap.",
		changed: [
			"**Every setting and switch in the Rendering panel has an i** that opens what it does in full, where the panel said it only under a pointer. Scene view's settings say what they are in one line, in Settings and the panel, with the rest behind the same i.",
			"**On a touch screen, every row, choice and button in the Rendering panel is 44 points**, and a tap anywhere on a switch's row turns it on or off.",
			"**Upscaling, Light objects resolution and Renderer show all their choices side by side**, and Dynamic optimization is a switch.",
			"**A switch held off by another says which**: Needs Sky reflections.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.72",
		date: "2026-11-25",
		headline: "Other sites cannot load the daemon's pages.",
		changed: [
			"**The daemon refuses a page that another site embeds or fetches**, as an image, a script or a fetch, before reading any file. Following a link to the editor from anywhere still opens it.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.71",
		date: "2026-11-25",
		headline: "The daemon holds up against unusual requests.",
		fixed: [
			"**The daemon answers a request for a route it does not have with No such route, whatever the name**, and reads an Origin header in time that grows with its length, where a long run of slashes took far longer.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.70",
		date: "2026-11-25",
		headline: "Reports go to Roswaal's own issues.",
		changed: [
			"**Report this, Report something and every docs page's edit button open an issue on Roswaal**, where they opened one on the separate feedback repository.",
		],
		added: [
			"**A Code of Conduct and a security policy**, linked from Contributing: security problems are reported privately through GitHub.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.69",
		date: "2026-11-25",
		headline: "Light objects resolution: measured per place, or Full, Half or Quarter.",
		added: [
			"**Light objects resolution**, in Settings › Scene view and the Rendering panel. Automatic, the default, measures as the view moves whether working out the light of PointLights, SpotLights and SurfaceLights at half the pixels is faster in this place, and keeps it only if so; Full, Half or Quarter set it.",
		],
		changed: [
			"**Levels 1 to 17 no longer halve the light of light objects whatever the place**: half pays only where many lights reach the same pixels, and costs a little elsewhere, so Automatic measures it.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.68",
		date: "2026-11-25",
		headline: "The Rendering panel's light groups say which light they mean.",
		changed: [
			"**The Rendering panel's Light and Lights groups are Environment light and Light objects**: the sun, the sky and Ambient in one, PointLights, SpotLights and SurfaceLights in the other. The step through a frame that adds the second is Light objects too.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.67",
		date: "2026-11-24",
		headline: "The GPU holds only the material textures a place uses.",
		changed: [
			"**Material textures take room on the GPU only for the materials the place uses**, where all forty were kept: a place with three textured materials holds 4 MB of them where it held 54 MB on a computer (14 MB on a touch screen).",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.66",
		date: "2026-11-24",
		headline: "Automatic's depth path is measured in use, and the faster kept.",
		changed: [
			"**The depth path is measured rather than assumed**: the first moving frames in a place alternate drawing the parts' depth first and drawing them in one pass, and the faster is kept, measured again for another place, size or view. Which is faster depends on the GPU and the place. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.65",
		date: "2026-11-24",
		headline: "The sun's far shadows are drawn less often while only the camera moves.",
		changed: [
			"**While only the camera moves, the sun's shadow maps are drawn on a cadence**: the near one every frame, the middle one every second frame, the far one every third, each read as it was drawn. Once the camera stops, the next frame brings them all up to date; the place or the sun changing draws them all at once.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.64",
		date: "2026-11-24",
		headline:
			"Benchmarks measure Dynamic render scale and Dynamic optimization as they work in use.",
		fixed: [
			"**A benchmark with Render scale Dynamic or Dynamic optimization on measures them**: each station starts at Native with no savings, its motions let them settle for three seconds before they are timed, and the report says where each station settled. They had no say in a benchmark, which measured Native.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.63",
		date: "2026-11-24",
		headline: "Neon's glow costs at 150% and Native what it does at 100%.",
		changed: [
			"**Neon's glow and bloom are worked out at the screen's own size, not the render scale's**: where the view draws more pixels than the screen has points, as at 150% or Native on a Retina screen, the glow is found at half the view's size and blurred at a quarter and an eighth. It looks the same, a little softer, for about a quarter of the cost.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.62",
		date: "2026-11-24",
		headline: "Dynamic optimization, and the Scene view settings in the Rendering panel.",
		added: [
			"**Dynamic optimization**, in Settings › Scene view. Off by default. On, while frames do not fit the display, the view takes savings whatever the quality level, the least visible first: today, the lights worked out at half the pixels. It gives them back once frames fit with room. With Render scale Dynamic, the savings go first. WebGPU.",
			"**The Rendering panel offers Frame rate, Render scale, Upscaling, Renderer and Dynamic optimization** beside Quality and Antialiasing, each saved as Settings saves it.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.61",
		date: "2026-11-24",
		headline: "Lamp light at half the pixels at Levels 1 to 17, for speed at high render scales.",
		added: [
			"**Full-resolution light**, a Rendering switch under Lights, on from Level 18. Off, the light of PointLights, SpotLights and SurfaceLights is worked out at half the pixels across and down and filled in, with each edge worked out at full size, so it costs about a quarter as much. WebGPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.60",
		date: "2026-11-24",
		headline: "Render scale: Dynamic, fewer pixels while frames do not fit and more once they do.",
		added: [
			"**Render scale: Dynamic.** While the view moves, the place is drawn at fewer pixels when frames do not fit the display's refresh and at more once they fit with room, from Native down to half of it, in five steps and at most twice a second. A still view keeps its step, and on WebGPU the upscaler gathers it back up to Native, so stopping costs no detail. Upscaling comes on, when still, if it was off.",
			"**With Automatic quality, Dynamic moves first**: the level changes only once Dynamic is at Native or at its least.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.59",
		date: "2026-11-24",
		headline: "Steady frame rate: VSync at half the display's rate while frames cannot keep up.",
		added: [
			"**Frame rate: Steady.** VSync, halved while frames miss the display's refresh, so a view the GPU draws at 40 a second shows a smooth 30 rather than stuttering between 60 and 30. It comes back to full rate once frames fit with room to spare.",
		],
		fixed: [
			"**A frame rate the display's refresh does not divide keeps its average**: 24 on a 60 Hz display draws 24 a second, two refreshes and three in turn, where it drew 20.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.58",
		date: "2026-11-24",
		headline: "The Performance panel estimates the GPU memory the view holds.",
		added: [
			"**GPU memory (estimate) in the Performance panel**: the total, and what it is for: frame targets, shadow and sky maps, reflections, images and materials, meshes and parts, other buffers, and the canvas's own. Counted from every texture and buffer the view makes; the browser's own use is not seen, so it is a floor.",
			"**Benchmark and profile reports give it too**, for each station.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.57",
		date: "2026-11-24",
		headline: "Reflections show Decals, Textures and material textures.",
		fixed: [
			"**Scene reflections show the Decals and Textures on solid parts.** The reflections drew the parts alone, as though their images were not there.",
			"**Reflections take on a material's texture once it has loaded, and an image once it has downloaded.** They kept the plain pattern or the bare face until the camera moved on.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.56",
		date: "2026-11-24",
		headline:
			"Settings change the view without sending every asset to the GPU again; panels keep their scroll; downloads keep Roblox's pace.",
		fixed: [
			"**Changing antialiasing between Off, FXAA, SMAA and TAA, or the quality level, keeps the view.** It built the view again, and every mesh and image went to the GPU once more. Only a change to or from MSAA, or of renderer, still does that.",
			"**Two or more panels open in one column no longer jump back to the top** when anything in them changes, such as Performance's numbers.",
		],
		changed: [
			"**Downloads keep to Roblox's pace**: at most four calls at once, and when Roblox says to slow down, every download waits as long as it asks, up to 30 seconds, then tries again, three times at most.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.55",
		date: "2026-11-24",
		headline:
			"The website may download from contentdelivery.roblox.com, where Roblox sends some meshes.",
		fixed: [
			"**Meshes Roblox serves from contentdelivery.roblox.com download on the website.** Its security policy allowed only Roblox's API and CDN, so the browser stopped these before they started.",
		],
		affects: ["editor", "designer", "docs"],
	},
	{
		version: "1.1.0-canary.54",
		date: "2026-11-24",
		headline: "Assets kept already draw first; only the missing ones download.",
		changed: [
			"**A place draws the meshes and images it already has before downloading any.** Roswaal asks which are kept, without asking Roblox, and draws those at once; only the rest download.",
			"**Downloads arrive in small batches, each drawn as it lands**, rather than once all have.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.53",
		date: "2026-11-24",
		headline: "A download that never got an answer says which step and which host.",
		fixed: [
			'**A download the browser or the network stopped names the step and the host**, such as "The download could not be reached (https://…)", where it said only "Failed to fetch". One that timed out says so.',
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.52",
		date: "2026-11-24",
		headline: "Meshes and images download on the website, as canary.50 meant.",
		fixed: [
			'**Downloads on the website no longer fail with "Illegal invocation".** The browser refused how the downloader called its own fetch, which the daemon never minds.',
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.51",
		date: "2026-11-24",
		headline: "Failed downloads say why, and occlusion culling is off on Apple's GPUs as meant.",
		fixed: [
			"**The asset card says why downloads failed**: the commonest reason and how many it stopped, beside the count. The browser's console lists every reason with an asset it happened to.",
			"**A batch of downloads Roswaal refuses as a whole no longer stops the batches after it.**",
			"**Occlusion culling is off on Apple's GPUs unless turned on by hand**, as 1.1.0-canary.28 meant. A mistyped word test matched no GPU, so iPads and Macs had it on.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.50",
		date: "2026-11-24",
		headline: "Meshes and images download on the website too.",
		added: [
			"**Signed in with Roblox on the website, a place's meshes and images are downloaded and drawn**, as with the daemon. Copies are kept in the browser's own storage for the site, shared by the projects you open there, and never written into a project folder. Signing out deletes them all.",
		],
		changed: [
			"**The Privacy Policy says where the website keeps downloads**, and that Settings › Scene view clears them.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.49",
		date: "2026-11-24",
		headline: "The Privacy Policy is right about Cloudflare, and a failed sign-in says why.",
		fixed: [
			"**The Privacy Policy says Cloudflare passes roswaal.app's traffic on**, adding its security headers, and so receives each visit's IP address and request, as GitHub does. It said Cloudflare only answered the domain's DNS.",
			'**A sign-in Roswaal could not finish for lack of a connection to Roblox says so**, where it said only "Failed to fetch".',
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.48",
		date: "2026-11-24",
		headline: "Sign in with Roblox on the website.",
		added: [
			"**Sign in with Roblox works on the website**, from Settings › Roblox account: Roblox's page opens in a new tab, which comes back to roswaal.app's own sign-in page and closes. The sign-in is kept in the browser's own storage for the site; Roswaal has no server that sees it. Downloading a place's meshes and images on the website comes next.",
		],
		changed: [
			"**The Privacy Policy says where the website keeps the sign-in**, beside where the daemon keeps it.",
			"**Render scale's help says browser zoom counts too**, as Native follows it.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.47",
		date: "2026-11-24",
		headline: "The Roblox account is Roswaal's own, and Render scale says what Native is here.",
		changed: [
			"**Settings › Roblox account is first under This browser**, Roswaal's own rather than the Place Editor's, so whatever fetches from Roblox can use it. What it downloaded for the Place Editor is listed on Scene view.",
			"**Render scale says what Native comes to on your screen**: Native (200%) on a Retina screen, Native (100%) on an ordinary one. A share your screen cannot reach says it draws Native.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.46",
		date: "2026-11-24",
		headline: 'No false "Roswaal stopped while starting" when coming from the docs.',
		fixed: [
			'**Opening the editor from the docs no longer flashes "Roswaal stopped while starting".** The browser sometimes gives up on the crossfade between the pages and says so, which the start-up check took for a failure while the editor was still opening.',
		],
		affects: ["editor", "designer"],
	},
	{
		version: "1.1.0-canary.45",
		date: "2026-11-24",
		headline: "Fewer and smaller hitches while the camera flies.",
		changed: [
			"**The sky's maps round the camera are drawn again less often, and in smaller pieces.** They move once the camera is 64 studs from their middle, to a place ahead of where it is going, about every 120 studs where it was every 48; and WebGPU draws them one map a frame, where it was two.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.44",
		date: "2026-11-24",
		headline: "Neon's glow costs less, and an A/B run's status line is right.",
		changed: [
			"**Neon's glow and bloom cost less**: their wide blur is worked out at a quarter of the view's size, where it was half. It looks the same.",
		],
		fixed: [
			"**An A/B run's status line shows each time beside the switch it was measured with.** It showed the last time beside the next switch's name.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.43",
		date: "2026-11-24",
		headline: "Sun shadows cost less where they are plain.",
		changed: [
			"**The sun's sharp shadows read the shadow map less**: a face turned from the sun does not look its shadow up at all, and a point plainly in sun or shade takes four of the eight samples, the soft edges of shadows all eight. The pictures are the same.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.42",
		date: "2026-11-24",
		headline: "Particles' quads are built on the GPU.",
		changed: [
			"**Particles take less of the page's time each frame**: each is sent to the GPU once, and the GPU builds its quad, turned by its Orientation and rotation, in both renderers. 20,000 particles went from 3.4 to 2.6 ms on a desktop, and send less to the GPU.",
			"**Particles with LightEmission 1 are no longer sorted**: drawn added, they look the same in any order.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.41",
		date: "2026-11-24",
		headline: "The open place's 3D view lets go of the GPU while a benchmark runs.",
		fixed: [
			"**A benchmark run beside a large open place no longer runs a tablet out of memory.** The place's 3D view is let go while the run draws and built again after it; on an iPad, the two together had kept WebGPU from starting and the tab crashed.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.40",
		date: "2026-11-24",
		headline: "A benchmark run says when it was drawn by WebGL2 instead of WebGPU.",
		added: [
			"**A benchmark run drawn by WebGL2 because WebGPU did not start says so**, with the reason, on its end screen and in its report. Its times do not compare with a WebGPU run's.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.39",
		date: "2026-11-24",
		headline: "Profiles and benchmark runs say when a place's meshes were not drawn.",
		added: [
			"**A profile and a benchmark station say how many meshes, unions and images were not loaded.** Those parts are drawn as boxes, so the times leave their cost out: on the website, which has no Sign in with Roblox, that is every mesh.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.38",
		date: "2026-11-24",
		headline: "Particles sorted faster, and the benchmark splits their CPU time.",
		changed: [
			"**Particles take less of the page's time each frame**: they are put in drawing order by one number each, which the browser sorts much faster. 20,000 particles went from 4.6 to 3.4 ms on a desktop.",
		],
		added: [
			"**The benchmark's report splits the effects' CPU time** into stepping the particles, sorting them, laying out their quads and sending them to the GPU.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.37",
		date: "2026-11-23",
		headline: "Shaders built ahead after an update, and a start that says why it is slow.",
		added: [
			"**Shaders**, in Settings › Scene view: whether the last update changed them, and **Build now**, which builds every quality level's shaders for the open place, so changing level waits for none.",
			"**Build after an update**, on by default, builds them in the background a few seconds after a place opens, once after each update that changed them.",
		],
		changed: [
			'**The 3D view\'s start says "new in this update"** while it builds shaders the browser does not have yet.',
		],
		fixed: [
			"**Pixel cost's depth-only times no longer include the glow and post pass**, which made the parts' depth look twice as costly at stations with Neon or post effects.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.36",
		date: "2026-11-23",
		headline: "The benchmark waits for its view to start after an update.",
		fixed: [
			'**A benchmark run no longer stops with "The view did not start" after an update.** On an iPad the browser builds every shader afresh, which took longer than the 20 seconds the run waited. It now waits while the view is starting, says so, and names the reason if the view fails.',
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.35",
		date: "2026-11-23",
		headline: "Upscaling: a still view at the screen's own detail, drawn at a lower render scale.",
		added: [
			"**Upscaling**, in Settings › Scene view: where the render scale draws fewer pixels than the screen has, the view brings them up itself. **When still** gathers 16 frames, each a fraction of a pixel aside, into the screen's own pixels once the view stops, close to Native's detail at the render scale's cost; a moving view is stretched. **Always** also sharpens moving frames. WebGPU only; off by default.",
			"**Upscaling** is a stage of its own in the profile and the benchmark's GPU times.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.34",
		date: "2026-11-23",
		headline: "Quality Level 18 draws at 150%, and the benchmark measures what a pixel costs.",
		changed: [
			"**Quality Level 18 draws at 150%** of the page's pixels, Native from Level 19. On a Retina screen Native is four times 100%'s pixels, and an iPad's frame time quadrupled at Level 18.",
			"**Render scale** has 150%.",
		],
		added: [
			"**Pixel cost**, in Settings › Scene view › Benchmark, times every station at each render scale the screen has, shaded and as the parts' depth alone, and reports what a frame costs however few pixels it has and what each pixel adds, by GPU stage.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.33",
		date: "2026-11-23",
		headline: "Converting a place keeps its Expanded Terrain.",
		fixed: [
			"**Converting a place between .rbxl and .rbxlx keeps its Expanded Terrain.** Roswaal now reads and writes AssetContentMap, where Roblox keeps the terrain's voxels; a converted place lost them. A map only in an uploaded bundle cannot be written to .rbxlx, and the export says so.",
		],
		changed: ["**Properties** shows an AssetContentMap as its number of entries and their size."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.32",
		date: "2026-11-23",
		headline: "A place's AssetContentMap properties are named in what Roswaal leaves out.",
		fixed: [
			"**A place file's AssetContentMap properties** are named as such where Roswaal lists what it left out, rather than as type 35.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.31",
		date: "2026-11-23",
		headline: "A web page that fails to start says so, rather than staying blank.",
		changed: [
			"**The editor, the designer and the docs show what went wrong when they fail to start**: an error, a file that did not load, or a start that has not finished 10 seconds after the page loaded. The screen gives the details to copy, a reload and, for a stuck start, a way to forget the folders remembered from earlier visits.",
		],
		affects: ["editor", "designer", "docs"],
	},
	{
		version: "1.1.0-canary.30",
		date: "2026-11-23",
		headline:
			"The web editor starts again in Edge 158 with a folder remembered from an earlier visit.",
		changed: [
			"**The web editor no longer waits on a remembered folder the browser does not answer for.** Edge 158 stopped answering for a folder kept from an earlier session, and try.html and the designer stayed blank. After two seconds the editor starts, and the folder is offered by name to open with a click.",
		],
		affects: ["editor", "designer"],
	},
	{
		version: "1.1.0-canary.29",
		date: "2026-11-22",
		headline: "The Place Editor is 0.22.0: DoubleSided MeshParts, and Roswaal Benchmark 4.",
		changed: [
			"**A MeshPart with DoubleSided on is drawn from behind too**, in both renderers, as Studio draws it: a single sheet, such as a tank's side skirt, no longer disappears when seen from its back.",
			"**Roswaal Benchmark 4** is Benchmark 3 with the tanks' skirts and tracks DoubleSided, as their models have them. Its scores do not compare with Benchmark 3's.",
			"**The Place Editor is 0.22.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.28",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.21.0: Occlusion culling starts off on Apple's GPUs, and a benchmark's second pass is its warm pass.",
		changed: [
			"**Occlusion culling starts off on Apple's GPUs** at every quality level. Measured on an iPad, it cost 0.7 to 2.6 ms at almost every benchmark station and saved nothing at any. It can still be turned on in the Rendering panel.",
			"**Each station twice is now Warm pass.** Scores and comparisons come from the first pass, and the report shows how much slower each station was once the device had warmed up.",
			"**The Place Editor is 0.21.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.27",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.20.0: a benchmark A/B of one render switch, and mipmapped Decals and Textures.",
		changed: [
			"**A/B a switch**, in Settings › Scene view, measures every benchmark station with one Rendering panel switch on, off, on and off, back to back, and says what the switch saves or costs at each.",
			"**The benchmark draws with the Rendering panel's switches**, where it drew with every switch on. Its report names any that are off.",
			"**Decals and Textures are mipmapped in WebGPU**, as in WebGL2: a far face no longer sparkles, and its image costs less to draw.",
			"**The Place Editor is 0.20.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.26",
		date: "2026-11-22",
		headline: "The Place Editor is 0.19.0: Roswaal Benchmark 3, with real models and textures.",
		changed: [
			"**Roswaal Benchmark 3** adds two stations. Meshes draws 96 tanks as 1,788 MeshParts, Teensy Tiny Tankery models by MayLizbeth (\"extraclear\") under CC BY 4.0. Textures puts Kenney's prototype textures, CC0, on every face of a wall of blocks. Its scores do not compare with Benchmark 2's.",
			"**The benchmark carries its own models and textures**, fetched when a run first needs them. They are never asked of Roblox, and no sign-in is needed.",
			"**Roswaal reads binary glTF (.glb) files**: their meshes, with positions, normals and texture coordinates, for the benchmark's tanks.",
			"**The Place Editor is 0.19.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.25",
		date: "2026-11-22",
		headline: "The Place Editor is 0.18.1: Benchmark 2 reads times between a coarse clock's steps.",
		changed: [
			"**Benchmark 2's times are the mean of each set's middle 80%**, not its median, so they fall between a clock's steps: Safari counts in whole milliseconds, and a fast GPU's timer in steps of about 0.067 ms.",
			"**Comparing runs of two different benchmarks** now says they cannot be compared, rather than giving a drift and noise for scenes measured differently.",
			"**The Place Editor is 0.18.1.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.24",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.18.0: Roswaal Benchmark 2, which times its scenes with the GPU kept busy.",
		changed: [
			"**Roswaal Benchmark 2** draws Benchmark 1's scenes with two frames in flight, the next always queued, rather than one at a time. An iPad's GPU slowed itself in the gaps, so 1 light and 100 took the same time, and an empty scene 7.7 ms in one pass and 13.8 ms in the next. Its scores do not compare with Benchmark 1's.",
			"**Its report gives the time between frames**, rather than a frame waited for, beside the GPU's own time.",
			"**The camera moves by the clock in a benchmark and a profile**: each motion runs for one second at the same speed on every device. It moved a set step each frame, so a GPU drawing 280 frames a second spun it four times as fast as an iPad.",
			"**The Place Editor is 0.18.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.23",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.17.1: a benchmark comparison calls a change only past three deviations of the noise.",
		changed: [
			"**A benchmark comparison's noise band is three deviations, not two**, and a run measured once is taken to be as noisy as the other run's two passes, the two noises added. Comparing two iPad runs where nothing drawn had changed, two of eighteen stations were called changed; now none are.",
			"**The Place Editor is 0.17.1.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.22",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.17.0: benchmark runs compared, with the drift between them taken out and the noise said.",
		added: [
			"**Compare with last run** and **Compare with a file** at the end of a benchmark, and **Compare two results** in Settings › Scene view: each station's change before and after the run's drift, and whether it is past the noise.",
			"**Each station twice**, in Settings › Scene view: a second pass over the stations, so each has its own noise. Twice as long.",
			"**The last five runs are kept in this browser**, to compare a new run with.",
		],
		changed: ["**The Place Editor is 0.17.0.**"],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.21",
		date: "2026-11-22",
		headline: "The Place Editor is 0.16.1: a Highlight's outline costs a fraction of what it did.",
		changed: [
			"**A Highlight's outline is found in two short passes**, along each row and then up and down, rather than by every pixel searching the square round it. The same outline; on an iPad's screen, 18 reads a pixel rather than 81.",
			"**The Place Editor is 0.16.1.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.20",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.16.0: Roswaal Benchmark 1, and the CPU's part of a frame in the profile.",
		added: [
			"**Roswaal Benchmark 1**: thirteen test scenes Roswaal makes for itself, the same on every device, each timed on the GPU and the CPU, still and while the camera orbits. Current settings or a full sweep of every quality level. From Settings › Scene view, or the Rendering panel's Profile.",
			"**The editor hidden while it runs**: the Roswaal logo or Esc stops it; at the end, its score, Copy report and Download results.",
			"**The page's own work a frame in the profile**: effects, culling and the rest.",
		],
		changed: ["**The Place Editor is 0.16.0.**"],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.19",
		date: "2026-11-22",
		headline: "The Place Editor is 0.15.0: Highlight instances are drawn, as Studio draws them.",
		added: [
			"**Highlights**: a Highlight's FillColor over the parts it covers and a 2 pixel OutlineColor line round them, over what is in front with DepthMode AlwaysOnTop, where they are seen with Occluded. A Highlight covers its Adornee, or its parent, and every part in it; parts with a Transparency are left out, as in Studio. With WebGPU.",
			"**The Rendering panel's Highlights switch**, under Post effects.",
			"**Transparent parts show Highlight**, a Roswaal fix in the Rendering panel, off unless chosen: parts with a Transparency keep their Highlight, fully transparent ones too, for carousels and scene renders.",
		],
		changed: ["**The Place Editor is 0.15.0.**"],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.18",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.14.0: orbiting far out no longer redraws the near sky maps every frame.",
		changed: [
			"**The near sky maps follow a moving camera a share a frame**: two maps a frame with their thin parts, then the lighting cells in two halves, into a second set that is read once complete. A place or sun change still redraws them at once.",
			"**Apple's GPUs take the near maps' thin parts out in four render passes again**: in compute it measured slower on an iPad.",
			"**The Place Editor is 0.14.0.**",
		],
		fixed: [
			"**The reflection cube is drawn again once the near sky maps have moved**, so reflections are not left shaded by maps the camera has left.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.17",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.13.0: no quality level multisamples, and the near sky maps' thin parts are taken out in compute.",
		changed: [
			"**No quality level turns on MSAA**: SMAA from Level 13 to 21. MSAA is chosen in Settings' Antialiasing.",
			"**The near sky maps' thin parts are taken out in one compute pass a map**, rather than four render passes. The picture is the same.",
			"**The Place Editor is 0.13.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.16",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.12.0: the profile times multisampling with one draw, and says what a sky map redraw costs.",
		added: [
			"**The profile's MSAA 4×, one draw row**: multisampling with the parts shaded and depth-tested in one draw.",
			"**The sky maps' redraw in three stages**: the maps, the thin parts taken out of the near ones, and the lighting cells.",
		],
		changed: ["**The Place Editor is 0.12.0.**"],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.15",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.11.0: dragging the camera is lighter at the higher levels, and the profile's GPU times can be trusted on Safari.",
		added: [
			"**The profile's Camera moving rows**: an orbit, a pan, a pinch and each touch stick, with the GPU's stages and what was drawn again.",
			"**The GPU's own time beside every row of the profile**, where it has timers.",
		],
		changed: [
			"**The reflection cube is drawn a face a frame**, from one place, and read once all six are done. An orbit drew all six, and their smaller levels, every frame.",
			"**The lighting cells are found in two steps, eight slices a pass**: each cell's own share of the sky once, then the average round it. The same cells, with a 27th of the samples, where the browser allows it.",
			"**The reflection cube is no longer drawn again when only the near sky maps move.**",
			"**The Place Editor is 0.11.0.**",
		],
		fixed: [
			"**The GPU's timers no longer count overlapping passes twice**: on Safari, Glow, bloom and post read longer than the whole frame. Automatic reads the same times.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.14",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.10.0: the profile says what each quality level draws, and where its time goes.",
		added: [
			"**Each quality level's stages in the profile**, with what the level drew at: the canvas, antialiasing, the sun's map and reach, the glow's size, draw calls and the switches it adds.",
			"**The GPU's own time for each stage** where it has timers, beside the waited times.",
			"**The level, antialiasing and camera the profile began from**, at the top of the report, so two profiles can be taken from the same spot.",
		],
		changed: [
			"**The profile's steps add only the switches the view has on**, so the last step is the view as set.",
			"**The sun's maps are drawn every frame while the stages are profiled**, as when the camera moves.",
			"**The Place Editor is 0.10.0.**",
		],
		fixed: [
			"**The report's Antialiasing names the mode drawn** (FXAA, SMAA), not only its samples.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.13",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.9.1: Apple's GPUs draw the parts' depth first again, as it measured faster.",
		changed: [
			"**Every GPU draws the parts' depth first again.** On an iPad the one-draw path measured 9 ms a frame to the pre-pass's 6. The profile's Depth path rows still time both.",
			"**The Place Editor is 0.9.1.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.12",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.9.0: lighter work for Apple's GPUs, a half size glow at the lower levels, and half precision where the device has it.",
		added: [
			"**The profile's Depth path rows**: one frame with the parts' depth drawn first, and one with them shaded and depth-tested in one draw.",
			"**The profile's Shader precision rows**, where the device has half precision.",
		],
		changed: [
			"**On Apple's GPUs the parts are shaded and depth-tested in one draw**, and occlusion's depth is drawn small: a tile-based GPU hides what is behind before it shades. Other GPUs draw the parts' depth first, as before.",
			"**Neon's glow is found at half the view's size at Quality Levels 6 to 12**, where it is drawn at one sample a pixel.",
			"**The colour arithmetic runs in half precision with WebGPU where the device has it**: the tone curve and the lights' sums. The picture is the same.",
			"**A few powers in the shaders are multiplications**, and an image's tint is worked out once a corner rather than once a pixel.",
			"**The Place Editor is 0.9.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.11",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.8.0: render scale is a share of the page's own pixels, and Native draws a Retina screen's every pixel.",
		added: [
			"**Native** in Render scale: every pixel the screen has, twice as many each way on a Retina screen.",
		],
		changed: [
			"**Render scale is a share of the page's own pixels**, before a Retina screen doubles them. Quality Levels 10 to 17 draw at 100% of them, a quarter of an iPad's pixels, and Native from Level 18. A screen with one pixel to the page's draws as before.",
			"**The profile times still-frame TAA and moving beams and particles alone**: their own frames wait while it runs.",
			"**The Place Editor is 0.8.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.10",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.7.0: antialiasing by FXAA, SMAA, MSAA 2×, 4× or 8×, or still-frame TAA, chosen in the Rendering panel.",
		added: [
			"**Antialiasing modes**: Off, FXAA, SMAA, MSAA 2×, 4× and 8×, and Still-frame TAA, in Settings › Scene view and in the Rendering panel. Each renderer offers what it draws: WebGPU has MSAA 4× only, WebGL2 as many samples as the GPU has.",
			"**Still-frame TAA**: once the view is still it draws 16 frames a fraction of a pixel apart and averages them. While beams or particles move, it keeps a running average.",
			"**The profile's antialiasing rows** time every mode this device draws.",
		],
		changed: [
			"**Quality levels antialias by a pass first**: FXAA at Levels 10 to 12, SMAA at 13 to 17, MSAA 4× from 18, as a tablet pays most for MSAA.",
			"**SMAA uses the reference implementation's tables**, under its MIT licence, now in Settings › Licences and the attributions.",
			"**The Place Editor is 0.7.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.9",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.6.0: Metal, Glass and Reflectance reflect the place round them, and a dark Sky dims what is in its shade less.",
		added: [
			"**Scene reflections**, a Rendering switch under Sky reflections, on from Quality Level 19: Metal, Glass and Reflectance show the place round the camera, drawn into a small cube again as the camera moves. A metal shows it blurred, in its own colour.",
		],
		changed: [
			"**Metal is lit as Studio's is**: less of its colour's own light, and more of what it reflects, fitted to Studio's captures of a Metal block on a lit floor.",
			"**Reflections show a Sky's own images** where it has them, so a dark space Sky is dark in a metal too.",
			"**Under a Sky of six images, the shade is darker**, as Studio's captures of a floor in shadow under open sky show.",
			"**The Place Editor is 0.6.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.8",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.5.0: the sun's shadows reach as far as Studio's at each quality level, and the profile measures every level.",
		added: [
			"**The profile's quality levels**: one frame at each level, 1 to 21, with the level's own render scale and antialiasing. The view goes back to its own level after.",
		],
		changed: [
			"**The sun's sharp shadows reach as far as Studio's at each quality level**, from about 90 studs at Level 10 to 578 from Level 19, as measured in Studio. Parts far above still cast them, as they do in Studio.",
			"**Below Level 10 the blurred shadows reach further**, as Studio's soft shadows do without a shadow map.",
			"**Level 15 is named Level 15** in the Rendering panel's View.",
			"**The Place Editor is 0.5.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.7",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.4.0: quality levels, Automatic and Level 1 to 21, as Studio's.",
		added: [
			"**Quality** in Settings › Scene view and at the top of the Rendering panel's View: Automatic, or Level 1 to Level 21. A level sets the switches, how far parts are drawn, how far the sun's shadows reach and their maps' size, and the render scale and antialiasing where those are Automatic.",
			"**Render distance**: parts past a level's distance are not drawn, from 500 studs at Level 1 to every part from Level 17, as measured in Studio.",
			"**Automatic** starts from the device, a phone at Level 5, a tablet at 10, a laptop's built-in GPU at 15 and other computers at 21, then moves a level down after two seconds of slow frames and up after five of fast ones.",
			"**Soft sun shadows below Level 10**, from a small blurred map, where Studio draws soft shadows without a shadow map.",
		],
		changed: [
			"**The Rendering panel's performance presets are the quality levels.** Level 15 has Fast (iPad)'s switches, and Level 21 is As Studio. A switch changed by hand shows Custom (from Level N).",
			"**Render scale and Antialiasing are Automatic by default**, the quality level's. Antialiasing is a new setting, so a choice made in canary.6 is not kept.",
			"**The Place Editor is 0.4.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.6",
		date: "2026-11-22",
		headline:
			"The Place Editor is 0.3.0: antialiasing can be turned off, and the profile measures it.",
		added: [
			"**Antialiasing** in Settings › Scene view: 4×, the default, or Off, one sample a pixel. The view is made again when it changes.",
			"**The profile's antialiasing rows**: one frame with the view built at one sample a pixel and at four.",
		],
		changed: [
			"**The sky's shadow is read in one loop over its sixteen maps**, and materials' grain and patterns are left out of a place with none, as one of Plastic and SmoothPlastic is. The picture is unchanged.",
			"**The Place Editor is 0.3.0.**",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.5",
		date: "2026-11-21",
		headline: "The Place Editor's shader is smaller on WebGPU, for a tablet's GPU.",
		changed: [
			"**The parts' shader leaves out what the place has none of**: the lights' code where it has no PointLight, SpotLight or SurfaceLight, and Neon's and CrackedLava's where it has neither. The picture is unchanged.",
			"**The sun's shadow is read in one place** rather than once a cascade, and the far shadow's four taps in a loop. The picture is unchanged.",
			"**The Place Editor is 0.2.2.**",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.4",
		date: "2026-11-21",
		headline:
			"The Place Editor draws faster on a tablet: a shader for the switches in use, and cheaper sky shadows.",
		changed: [
			"**The parts are shaded by a shader built for the Rendering panel's switches as they are**, with the code for what is off left out. It is built the first time a set of switches is used, and kept; the picture is unchanged.",
			"**Sky shadows** read the lighting cells first, and the sky's maps only where the cells' edge needs them. The picture is unchanged.",
			"**The Place Editor is 0.2.1.**",
		],
		fixed: ["**The profile's report** rounds the pixel ratio."],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.3",
		date: "2026-11-21",
		headline: "The Place Editor is 0.2.0: a deeper profile, and a render scale.",
		added: [
			"**Render scale** in Settings › Scene view: the place drawn at 100%, 75% or 50% of the screen's pixels across and down. Automatic is 75% on a touch screen and 100% elsewhere.",
			"**The profile's base**: with every feature off, the frame with nothing drawn, the parts' depth alone (WebGPU), and the parts shaded.",
			"**Light and Shadows, each off alone**: each switch of those groups turned off by itself, and what the frame saves without it.",
		],
		changed: [
			"**The Place Editor is 0.2.0.**",
			"**The profile's report** names the render scale, and a GPU whose browser gives one word for its vendor, architecture and description once.",
		],
		affects: ["editor", "docs"],
	},
	{
		version: "1.1.0-canary.2",
		date: "2026-11-21",
		headline: "Rendering, Performance and Mesh Debug open on a tablet.",
		fixed: [
			"**Rendering, Performance and Mesh Debug** open in the right-hand drawer on an iPad or a phone. Opened from the Panels menu there, they dimmed the view and showed nothing.",
		],
		affects: ["editor"],
	},
	{
		version: "1.1.0-canary.1",
		date: "2026-11-21",
		headline: "The Performance panel profiles the frame stage by stage, on any device.",
		added: [
			"**Profile this view**, in the Place Editor's Performance panel: the frame rate on screen, one frame waited for, each stage of the frame timed with the GPU waited for at its end, the Rendering panel's steps added one at a time, and the frame at a half and a quarter of the pixels. It works where the browser cannot time the GPU, as Safari on an iPad cannot.",
			"**Copy report** puts the whole profile, with the renderer, the GPU's name and the canvas size, on the clipboard as text.",
		],
		affects: ["editor", "docs"],
	},
];
