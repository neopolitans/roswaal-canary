/**
 * What each of the editor's own settings is called and says, and what else it
 * is found by. Those of the 3D view are with it (`placeEditor/settings.ts`,
 * `ownWords.ts`); where each stands is `settingsSorting.ts`'s.
 */

import type { SettingWords } from "../extensions/index.js";

/** The cases names are written in, as each is typed. */
const CASES = ["naming", "case", "camelCase", "PascalCase", "snake_case", "convention"] as const;

export const WORDS = {
	showLastProject: {
		title: "Start with the last project",
		help: "Off, Roswaal starts at your projects.",
		words: ["startup", "open", "reopen", "recent"],
	},
	openProjectOn: {
		title: "Open projects in",
		help: "Whether a project opens at its graphs or its place.",
		asked: "Open projects in graphs or place",
		words: ["startup", "place editor", "graphs"],
	},
	autosaveMs: {
		title: "Save graphs",
		help: "How soon after an edit.",
		words: ["autosave", "automatic", "delay"],
	},
	fastExport: {
		title: "Save places faster",
		help: "Skips the final check that the file matches what you see. Quicker on large places, but a mistake by Roswaal could go unnoticed.",
		words: ["quick save", "slow save", "check", "verify", "faster saving"],
	},
	robloxAccount: {
		title: "Roblox account",
		help: "Sign in to load images and meshes from Roblox.",
		words: ["sign in", "sign out", "log in", "login", "user"],
	},
	theme: {
		title: "Theme",
		help: "The colours of the whole of Roswaal.",
		words: [
			"dark",
			"light",
			"colour scheme",
			"color scheme",
			"night",
			"dark mode",
			"system",
			"classic",
			"font",
			"import",
			"export",
		],
	},
	lessMotion: {
		title: "Reduced UX Animations",
		help: "Tools and panels are in their place at once.",
		words: [
			"animation",
			"animations",
			"motion",
			"dizzy",
			"motion sickness",
			"movement",
			"transitions",
			"instant",
		],
	},
	motionSpeed: {
		title: "Animation speed",
		help: "How fast tools and panels come and go.",
		words: ["animation", "animations", "motion", "slower", "faster", "slow", "fast"],
	},
	overshoot: {
		title: "Overshoot",
		help: "How far past their place tools go before they click in.",
		words: ["bounce", "click", "spring", "animation", "motion", "wobble"],
	},
	nextLayout: {
		title: "New Layout",
		help: "Off brings back the Legacy Layout.",
		words: ["old layout", "legacy", "interface"],
	},
	variablesFloat: {
		title: "Variables panel",
		help: "Beside the graph, or in its own window.",
		words: ["docked", "floating", "window"],
	},
	barPanelButtons: {
		title: "Panel buttons",
		help: "Project and Inspector in the top bar.",
		words: ["hide", "show", "toolbar"],
	},
	menuRow: {
		title: "Row height",
		help: "In menus and lists of actions.",
		detail:
			"20 to 64 pixels. Until you set it, a mouse has 20 to 40 by the size of the window, a pen 44 or 48, and a finger 44 to 56. Larger text in your browser or device makes rows taller.",
		words: [
			"menu size",
			"bigger menus",
			"compact",
			"taller",
			"text size",
			"font size",
			"bigger text",
			"bigger buttons",
		],
	},
	treeRow: {
		title: "DataModel row height",
		help: "How tall each instance's row is in DataModel.",
		words: ["tree", "explorer", "compact", "taller"],
	},
	classIcons: {
		title: "Class icons",
		help: "Filled or outlined.",
		words: ["solid", "outline", "glyphs", "pictures"],
	},
	nodeClassIcons: {
		title: "Class icons on nodes",
		help: "On nodes that name a class, such as Get Service.",
		words: ["picture", "glyph"],
	},
	pickerClassIcons: {
		title: "Class icons in class pickers",
		help: "Beside each class's name.",
		words: ["picture", "glyph", "list"],
	},
	classGroups: {
		title: "Sort classes",
		help: "How lists of classes are grouped.",
		words: ["order", "group", "family", "purpose"],
	},
	docsFont: {
		title: "Font",
		help: "What the docs are written in.",
		asked: "Font of the docs",
		words: ["serif", "mono", "typeface", "reading", "text"],
	},
	docsPreviewScale: {
		title: "Picture size",
		help: "Drag a large picture to look around it.",
		asked: "Picture size in the docs",
		words: ["larger", "zoom", "graphs", "scale"],
	},
	showKeys: {
		title: "Show Keys",
		help: "Whether the keys you can press are shown over your work.",
		words: ["shortcuts", "hints", "while held", "always"],
		needs: ["keyboard"],
	},
	showKeysSide: {
		title: "Corner",
		help: "Where the keys are shown.",
		asked: "Corner for Show Keys",
		words: ["left", "right", "shortcuts"],
		needs: ["keyboard"],
		beside: "showKeys",
	},
	keysMatch: {
		title: "Match",
		help: "Keys and mouse buttons you know from elsewhere. Those you changed stay.",
		asked: "Which shortcuts match your background",
		words: ["preset", "profile", "keymap", "shortcuts", "switching", "background", "mouse"],
	},
	keysHands: {
		title: "Keys for",
		help: "Left or Right puts every key under that hand. Those you changed stay.",
		asked: "Keys for one hand",
		words: ["left handed", "right handed", "one handed", "shortcuts"],
	},
	keysOneAtATime: {
		title: "One at a time",
		help: "Press Shift and let go, then the key.",
		asked: "Press keys one at a time",
		words: ["sticky keys", "modifier", "accessibility"],
	},
	keysLayout: {
		title: "Keyboard layout",
		help: "Keys are shown as yours has them printed.",
		words: ["azerty", "qwertz", "qwerty", "dvorak"],
	},
	keysFile: {
		title: "Your keys",
		help: "As a file, to keep or to share.",
		asked: "Keep, share or reset your keys",
		words: ["export", "import", "save", "reset", "shortcuts"],
	},
	wheel: {
		title: "Scrolling",
		help: "Whether scrolling pans or zooms.",
		words: ["scroll", "wheel", "trackpad", "pan", "zoom"],
	},
	flipOrbitX: {
		title: "Flip horizontal camera controls",
		help: "Swiping sideways turns the camera the other way.",
		words: ["invert", "reverse", "orbit", "camera left right"],
	},
	flipOrbitY: {
		title: "Flip vertical camera controls",
		help: "Swiping up or down tilts the camera the other way.",
		words: ["invert", "reverse", "orbit", "camera up down"],
	},
	colourWheel: {
		title: "Colour wheel",
		help: "Also in the picker, at its top right.",
		words: ["color wheel", "picker", "square", "triangle"],
	},
	colourPencil: {
		title: "Pencil",
		help: "Light is fine: press lightly to move slowly.",
		asked: "Pencil in the colour picker",
		words: ["pressure", "pen", "stylus", "color"],
	},
	actionLabels: {
		title: "Action buttons",
		help: "Icons alone, or with their names.",
		words: ["text", "labels", "phone", "tablet"],
	},
	actionRow: {
		title: "Action row",
		help: "Where the row of action buttons is.",
		words: ["buttons", "phone", "tablet", "bar"],
	},
	gridPattern: {
		title: "Grid",
		help: "Dots or lines behind a graph.",
		asked: "Grid behind graphs",
		words: ["dots", "lines", "pattern", "background"],
	},
	gridContrast: {
		title: "Grid contrast",
		help: "How strongly the grid is drawn.",
		words: ["faint", "strong", "bright light"],
	},
	wireStyle: {
		title: "Wire shape",
		help: "How a wire goes from pin to pin.",
		words: ["wire style", "curved", "rigid", "angular", "straight", "connection"],
	},
	underpassShown: {
		title: "Wires under nodes",
		help: "Whether a wire is seen where a node covers it.",
		words: ["dashed", "hidden", "behind"],
	},
	roundedNodes: {
		title: "Node corners",
		help: "Getters and reroutes keep their own shape.",
		words: ["rounded", "square", "sharp"],
	},
	wideNodes: {
		title: "Long names",
		help: "Shorten them, or widen the node to fit.",
		asked: "Long names on nodes",
		words: ["shorten", "widen", "wide", "cut off"],
	},
	functionTabs: {
		title: "Shorten function tabs",
		help: "Show only one of the two names on a tab.",
		words: ["tab name", "long tabs"],
	},
	logicParens: {
		title: "Logic",
		help: "Brackets on a new And, Or, Not or comparison.",
		asked: "Brackets on new logic nodes",
		words: ["parentheses", "and", "or", "not", "compare"],
	},
	castNames: {
		title: "Cast",
		help: "What a new Cast shows.",
		asked: "What a new Cast shows",
		words: ["type", "::"],
	},
	concatInterpolate: {
		title: "Concatenate",
		help: "How a new Concatenate joins text.",
		asked: "How a new Concatenate joins text",
		words: ["string", "interpolate", "backticks", "join"],
	},
	modifyDataModel: {
		title: "Enable Place Editing",
		help: "Add, move, change and delete things in your place. Roswaal backs it up first.",
		words: ["read only", "edit", "change the place", "allow"],
	},
	numberRepeatedNames: {
		title: "Number repeated names",
		help: "Part, Part2, Part3.",
		words: ["rename", "duplicate names", "same name"],
	},
	askBeforeDelete: {
		title: "Ask before deleting",
		help: "Off, Undo still brings them back. Scripts linked to your project always ask.",
		words: ["confirm", "warning", "delete"],
	},
	capture: {
		title: "Capture",
		help: "Take pictures and videos of your place.",
		asked: "Capture pictures and videos",
		words: ["screenshot", "record", "camera", "photo"],
	},
	roswaalObjects: {
		title: "Roswaal objects",
		help: "Roswaal's own effects, such as SSREffect. Off, they show as Folders.",
		words: ["effects", "weather", "clouds", "reflections"],
	},
	sketchbookEffect: {
		title: "Sketchbook effect",
		help: "Draws a place's SketchbookEffect. Needs Roswaal objects.",
		words: ["drawing", "paper", "painterly", "cartoon", "style"],
	},
	previewGlobalWind: {
		title: "Preview GlobalWind",
		help: "Moves clouds and grass with Workspace.GlobalWind.",
		words: ["wind", "clouds", "grass"],
	},
	shareView: {
		title: "Share View",
		help: "Tablets and phones at home look at your place, and draw where you let them. It is only ever your choice: Roswaal never turns it on, opens it or lets a device in by itself.",
		detail:
			"On, it is in Roswaal's menu. While its window is open, Roswaal can be reached from your home network: by devices you let in, one by one. Nothing goes to the internet. Closing the window closes it.",
		words: ["camera", "iPad", "tablet", "phone", "QR code", "network", "another device"],
		needs: ["shareSeen"],
	},
	shareTrust: {
		title: "Trust for Share View",
		help: "Throws away the computer's part. Each device still trusts it until you take it off there.",
		words: ["certificate", "https", "fingerprint", "forget", "remove"],
		needs: ["shareHere"],
	},
	placeEditor: {
		title: "Show places in 3D",
		help: "Off saves memory. DataModel and Properties still work, and every setting is kept.",
		words: ["3D view", "extension", "place editor", "turn on", "turn off"],
	},
	target: {
		title: "Compiles for",
		help: "Where your Luau runs. New graphs start with this.",
		asked: "What graphs are compiled for",
		words: ["roblox", "lune", "target", "runtime", "builds for"],
	},
	sourceDir: {
		title: "Graphs folder",
		help: "Holds the project's graphs and node maps.",
		words: ["path", "directory", "source"],
	},
	outDir: {
		title: "Luau folder",
		help: "Where compiled Luau is saved. Rojo syncs this folder.",
		words: ["path", "directory", "output", "src", "lua", "built"],
	},
	flattenEmptyScripts: {
		title: "Tidy empty script folders",
		help: "When a script loses its last child, its folder goes too. It works the same either way.",
		words: ["init", "flatten"],
	},
	compileMode: {
		title: "Compile",
		help: "Dynamic compiles as you edit. Manual waits for you to press Compile.",
		asked: "Compile as you edit, or when you say",
		words: ["dynamic", "manual", "automatic", "build"],
	},
	liveSync: {
		title: "Live Sync",
		help: "Updates the graph as you type in its Luau.",
		detail:
			"Off, your typing is a draft until you press Apply to graph. On, it applies each time you pause, as one step to undo.",
		words: ["code to graph", "apply"],
	},
	liveSyncPauseMs: {
		title: "Wait before applying",
		help: "How long you stop typing for.",
		asked: "How long Live Sync waits",
		words: ["delay", "pause", "seconds"],
	},
	liveSyncLarge: {
		title: "Large edits",
		help: "Edits that remove 10 or more nodes or rebuild the graph.",
		asked: "Large edits in Live Sync",
		words: ["ask first", "remove nodes"],
	},
	format: {
		title: "Format with stylua",
		help: "Formats compiled Luau, if stylua is installed.",
		words: ["style", "tidy", "prettify"],
	},
	indentStyle: {
		title: "Indent with",
		help: "Used in compiled Luau, and by stylua.",
		asked: "Indent with tabs or spaces",
		words: ["tab", "tabs", "spaces", "indentation"],
	},
	indentWidth: {
		title: "Spaces per level",
		help: "Spaces in each level.",
		words: ["indent", "indentation", "tab width"],
		beside: "indentStyle",
	},
	comments: {
		title: "Comments in the Luau",
		help: "Writes comment box titles above the code they cover.",
		words: ["comment boxes", "titles", "code"],
	},
	castsByHierarchy: {
		title: "Skip unnecessary casts",
		help: "After an Is A check, leaves out casts it already covers.",
		words: ["type", "is a"],
	},
	conditionalBindings: {
		title: "Use if local and while local",
		help: "Newer, shorter Luau for Bind. Off writes the older form.",
		words: ["beta", "new syntax"],
	},
	constants: {
		title: "Constants",
		help: "Constants for the whole script.",
		asked: "How constants are named",
		words: CASES,
	},
	services: {
		title: "Services",
		help: "The variable each service is kept in.",
		asked: "How services are named",
		words: CASES,
	},
	modules: {
		title: "Modules",
		help: "The variable each required module is kept in.",
		asked: "How modules are named",
		words: CASES,
	},
	variables: {
		title: "Variables",
		help: "Script variables and locals.",
		asked: "How variables are named",
		words: CASES,
	},
	functions: {
		title: "Functions",
		help: "Function names.",
		asked: "How functions are named",
		words: CASES,
	},
	parameters: {
		title: "Parameters",
		help: "Function parameters.",
		asked: "How parameters are named",
		words: CASES,
	},
	loopVariables: {
		title: "Loop variables",
		help: "A loop's counter, key and value.",
		asked: "How loop variables are named",
		words: CASES,
	},
	flowConstants: {
		title: "Const locals",
		help: "Name them like constants or like variables.",
		asked: "How const locals are named",
		words: CASES,
	},
	packagesShared: {
		title: "Shared",
		help: "Adds new packages to the place by itself. Off, you map them by hand.",
		asked: "Where shared Wally packages go",
		words: ["Packages", "sync"],
	},
	packagesServer: {
		title: "Server",
		help: "Adds new packages to the place by itself. Off, you map them by hand.",
		asked: "Where server Wally packages go",
		words: ["ServerPackages", "sync"],
	},
	packagesDev: {
		title: "Dev",
		help: "Adds new packages to the place by itself. Off, you map them by hand.",
		asked: "Where dev Wally packages go",
		words: ["DevPackages", "sync"],
	},
	nodePaths: {
		title: "Folders",
		help: "Paths start at the project's folder. Removing one deletes nothing.",
		asked: "Folders of node packs",
		words: ["custom nodes", "path", "directory", "add a pack"],
	},
	exportShape: {
		title: "Export starts as",
		help: "What the Export menu offers first.",
		asked: "What Export starts as",
		words: ["zip", "place", "project"],
	},
	exportCompile: {
		title: "Before exporting",
		help: "Compile any graphs that are out of date.",
		asked: "Compile before exporting",
		words: ["compile first", "export as it is", "build first"],
	},
	exportScripts: {
		title: "Scripts in the place",
		help: "Put your project's scripts into the exported place.",
		words: ["export", "add scripts"],
	},
	exportTrim: {
		title: "Editor data",
		help: "Trimmed, shapes are plain parts, and players load less.",
		asked: "Editor data in an exported place",
		words: ["trim", "smaller file", "shapes"],
	},
	exportSketches: {
		title: "Sketches in Studio",
		help: "Puts your sketch in the exported place, for Studio to show.",
		words: ["export", "layers", "beams"],
	},
	exportSketchNotes: {
		title: "Notes in Studio",
		help: "The writing in your sketch goes too.",
		words: ["export", "sketches", "writing"],
		beside: "exportSketches",
	},
	exportSketchEdge: {
		title: "Dark Edge",
		help: "A dark line round the notes, easier to read.",
		asked: "Dark Edge on notes in Studio",
		words: ["export", "sketches", "outline"],
		beside: "exportSketches",
	},
	exportFormat: {
		title: "Place file type",
		help: ".rbxlx leaves out a few properties. The Export menu lists them.",
		words: ["rbxl", "rbxlx", "xml", "export"],
	},
} as const satisfies Readonly<Record<string, SettingWords>>;
export type WordsId = keyof typeof WORDS;
