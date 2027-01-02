/** The words of the rows in Settings that the place editor draws itself, page by page, in their order. */

import type { SettingWords } from "../../manifest.js";

/** Settings › Place Editor › Drawing, and Controls › Mouse, Pen and Touch. */
export const DRAWING = {
	room: {
		title: "Room",
		help: "Where the tools stand in Shape and Sketch.",
		words: [
			...["Shape and Sketch tools", "sculpt", "bars", "toolbar", "where the tools are", "sides"],
			...["above the bar", "layout", "desk", "scene", "table", "shelf"],
		],
		needs: ["nextLayout"],
	},
	toolNames: {
		title: "Names on Tools",
		help: "Under each tool in Shape and Sketch, where there is the height.",
		words: ["labels", "icons", "text under icons", "captions"],
		needs: ["nextLayout"],
	},
	toolRing: {
		title: "Tool Ring",
		help: "Your tools in a ring at the pointer. Off, its key does nothing.",
		words: ["pie menu", "radial menu", "quick tools", "arrange the ring", "pen button"],
		needs: ["nextLayout"],
	},
	ringArrange: {
		title: "What Is in the Ring",
		help: "Each way of working has a ring of its own. This takes you there.",
		words: [
			...["customise", "customize", "arrange the ring", "radial menu", "pie menu", "slots"],
			...["my tools", "favourites", "favorites", "change the tools"],
		],
		needs: ["nextLayout"],
	},
	ringMiddle: {
		title: "Tap Inside the Ring",
		help: "Puts it away, or goes back from More. Off, only the button in its middle does.",
		words: ["close the ring", "centre", "center", "dismiss", "radial"],
		needs: ["nextLayout"],
	},
	handMenu: {
		title: "Tool Plaza",
		help: "Every menu there is, in rows round the pointer. Off, its key does nothing.",
		words: [
			"space",
			"every tool",
			"menu at the cursor",
			"all tools",
			"tools menu",
			"big menu",
			"hand menu",
		],
		needs: ["nextLayout", "keyboard"],
	},
	menuIcons: {
		title: "Icons by the Words",
		help: "In the Tool Plaza's rows.",
		words: ["customise", "customize", "pictures", "text only", "menu"],
		needs: ["nextLayout"],
	},
	menuRows: {
		title: "Rows in the Tool Plaza",
		help: "Every way of working, or only the one you are in.",
		words: ["customise", "customize", "simple", "fewer", "modes", "menu"],
		needs: ["nextLayout"],
	},
	sizeShown: {
		title: "Size Number",
		help: "Where it stands while a brush's size follows your hand.",
		words: ["brush size", "readout", "pixels", "at the cursor", "screen centre", "hide", "F"],
		needs: ["nextLayout"],
	},
	drawingHand: {
		title: "Drawing hand",
		help: "In Desk, and everywhere on a tablet, the tools are at the other side, and the view's ball at this one.",
		words: ["left handed", "right handed", "lefty", "pen", "stylus"],
		needs: ["nextLayout"],
	},
	axisBall: {
		title: "Axis Ball Size",
		help: "The ball with X, Y and Z at the 3D view's top, which turns the view.",
		words: [
			...["orb", "axes", "axis", "compass", "gizmo size", "XYZ", "view cube", "bigger", "larger"],
			...["scale", "easier to tap", "touch"],
		],
		needs: ["nextLayout"],
	},
	touchControls: {
		title: "Touch controls",
		help: "Move the sticks and buttons to suit your thumbs.",
		words: ["joystick", "arrange", "thumb", "up and down"],
		needs: ["nextLayout", "touch"],
	},
} as const satisfies Readonly<Record<string, SettingWords>>;

/** Settings › Place Editor › Pencil Settings. */
export const PENCIL = {
	pencilTry: {
		title: "Try your pen",
		help: "Draw here, and see the line as it will be.",
		words: [
			...["pencil settings", "pen", "stylus", "tablet", "apple pencil", "pen display", "strip"],
			...["draw", "test", "handwriting", "artist"],
		],
	},
	pencilPressure: {
		title: "Pressure",
		help: "Soft for a light hand, firm for a heavy one.",
		words: ["press for darker", "sensitivity", "soft to firm", "curve", "pen", "stylus"],
		beside: "pencilTry",
	},
	pencilStart: {
		title: "Line Start",
		help: "How a line begins when you press before you move. If you are moving already, it always begins fine.",
		words: ["tapered", "as pressed", "taper", "thin", "firm", "begin", "pressure", "pen", "stylus"],
		beside: "pencilTry",
	},
	pencilLean: {
		title: "Lean",
		help: "How broad it shades when you lay it down.",
		words: ["tilt to shade", "tilt", "angle", "pen", "stylus"],
		beside: "pencilTry",
	},
	pencilGrain: {
		title: "Grain",
		help: "How much of the paper shows through a pencil's line.",
		words: ["texture", "tooth", "rough", "smooth", "firmness", "paper"],
	},
	pencilSteady: {
		title: "Stabiliser",
		help: "The line comes after your hand, and is evener for it. From S1 on, your hand pulls it on a string.",
		words: ["stabilizer", "smoothing", "steady", "delay", "lazy", "shaky", "calligraphy", "mouse"],
	},
	pencilJoin: {
		title: "Note Joining",
		help: "How near the end of a line in a note you can begin, to go on from it. Letters stay where you write them.",
		words: ["leeway", "latch", "snap", "join", "connect", "reach", "pixels", "ends", "note"],
	},
} as const satisfies Readonly<Record<string, SettingWords>>;

/** Settings › Place Editor › Graphics; and Roblox Account, for the first. */
export const GRAPHICS = {
	downloadedAssets: {
		title: "Downloaded assets",
		help: "Meshes and images fetched from Roblox. Any not used for 30 days are deleted by themselves.",
		words: ["clear", "downloads", "delete", "cache", "meshes", "images", "storage"],
		needs: ["roblox"],
		beside: "robloxAccount",
	},
	shadersNow: {
		title: "Build shaders now",
		help: "The shaders this browser keeps, and building them now.",
		detail:
			"The browser keeps the shaders it builds, so only the first start after an update that changes them is slower. Build now builds every quality level's for the open place, so changing level waits for none. WebGPU only.",
		words: ["compile shaders", "cache", "first start", "stutter"],
	},
	shadersAhead: {
		title: "Build every shader",
		help: "Built ahead, so changing a switch or level waits for none.",
		detail:
			"Builds the shaders for every switch at start, and every quality level's after an update. Off, each is built when first needed. On by default with a mouse: on older tablets it makes loading much longer.",
		words: ["compile shaders", "ahead", "stutter", "loading"],
	},
	memoryUsage: {
		title: "Memory",
		help: "What Roswaal holds in memory, and how much the 3D view uses.",
		asked: "Memory in use",
		words: ["ram", "in use", "total", "gpu", "breakdown"],
	},
	profileImport: {
		title: "Open a settings file",
		help: "Graphics set from a profile file, as a test asks.",
		detail:
			"A profile file, such as one sent for a test, sets the Graphics settings it names; the rest stay as they are. A setting this version does not have, or a value it does not offer, is left out and said.",
		words: ["graphics", "import a profile", "load"],
	},
	profileExport: {
		title: "Save as a file",
		help: "These Graphics settings, as a file to keep or send.",
		asked: "Save Graphics settings as a file",
		words: ["graphics", "export a profile", "settings file", "share"],
	},
} as const satisfies Readonly<Record<string, SettingWords>>;

/** Settings › Place Editor › Benchmark. */
export const BENCHMARK = {
	benchmarkRun: {
		title: "Roswaal Benchmark 5",
		help: "What each of seventeen test scenes costs the GPU and the CPU.",
		detail:
			"The scenes are made by Roswaal, the same on every device. With WebGPU the GPU is kept busy, two frames in flight, so it runs at full speed; WebGL2, which has no GPU timers, waits for each frame. The editor is hidden while it runs; the Roswaal logo or Esc stops it. Current settings takes about 2 minutes. Full sweep runs every quality level at Native, then every render scale at the level the view was at, about 45 minutes.",
		words: ["performance", "test", "speed", "score", "gpu"],
	},
	benchmarkSmoothness: {
		title: "Smoothness",
		help: "How smooth the same scenes look: the frames that reach the screen.",
		detail:
			"The same scenes and movements, paced by the display as in use, with nothing on the GPU timed. Each says the frames shown a second, the longest gap between two, and the refreshes that showed no new frame, against the display's own refresh. Where the benchmark says what a frame costs, this says how it looks. Its results compare only with another Smoothness run's. About 2 minutes.",
		asked: "Smoothness benchmark",
		words: ["stutter", "frames", "performance", "test"],
	},
	benchmarkSwitch: {
		title: "A/B a switch",
		help: "What one Rendering panel switch saves or costs.",
		detail:
			"Every station is measured with the switch on, off, on and off, back to back, so a warming device slows both alike, and each says what the switch saves or costs there. About 3 minutes.",
		asked: "Benchmark a switch, on and off",
		words: ["compare", "performance", "test", "saves"],
	},
	benchmarkPixels: {
		title: "Pixel cost",
		help: "What a frame costs at each render scale, and what each pixel adds.",
		detail:
			"Every station is measured at each render scale this screen has, from 50% to Native, shaded and as the parts' depth alone. Each says what a frame costs however few pixels it has and what each pixel adds, by GPU stage. About 10 minutes.",
		asked: "Pixel cost benchmark",
		words: ["render scale", "resolution", "performance", "test"],
	},
	benchmarkWarm: {
		title: "Warm pass",
		help: "Every station again once the device has warmed up.",
		detail:
			"After the whole first pass, every station is measured again and shows how much slower it is warm. Scores and comparisons stay the first pass's. A run takes twice as long.",
		asked: "Benchmark again once warm",
		words: ["heat", "hot", "throttle", "twice"],
	},
	benchmarkCompare: {
		title: "Compare two results",
		help: "Two downloaded results files, side by side, station by station.",
		detail:
			"The earlier file is taken as before. The change across all stations, as a warmer or cooler device makes it, is taken out of each, and what is within the noise is said. A Smoothness run compares only with another.",
		asked: "Compare two benchmark results",
		words: ["benchmark", "before", "after", "files"],
	},
} as const satisfies Readonly<Record<string, SettingWords>>;
