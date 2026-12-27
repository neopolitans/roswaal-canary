/**
 * The colours of everything drawn over a place to work with: the tools'
 * handles, the outline round what is picked, Tiled Duplicates' handles and
 * copies, Attachments, the saved camera and the probe's mark. One palette is
 * in use at a time (Settings › Place Editor › Gizmos › Gizmo colours), handed down
 * from here to the view, the corner's axes and the drag's readout, so an axis
 * is one colour wherever it is shown by colour.
 *
 * The two for colour blindness are Okabe and Ito's colours (Color Universal
 * Design, 2008), a few made lighter or darker so that every two a person
 * must tell apart are at least GIZMO_APART in CIEDE2000 as simulated, and
 * still read on their edge: tests/gizmocolours.test.ts measures them.
 * One serves deuteranopia and protanopia both: a palette for each alone put
 * its closest two no more than 3 further apart.
 *
 * Loaded with the editor, as Settings draws from it: nothing heavy here.
 */

/** What has a colour of its own. */
export const GIZMO_PARTS = [
	["x", "X axis"],
	["y", "Y axis"],
	["z", "Z axis"],
	["held", "Held handle"],
	["selection", "Selection"],
	["attachment", "Attachment"],
	["first", "Attachment axis, Gap"],
	["second", "Second axis, Turn"],
	["camera", "Saved camera"],
	["probe", "Probe"],
] as const;
export type GizmoPart = (typeof GIZMO_PARTS)[number][0];

/** A colour as it is seen on the screen, each of red, green and blue from 0 to 1. */
export type GizmoRgb = readonly [number, number, number];

export interface GizmoPalette extends Readonly<Record<GizmoPart, GizmoRgb>> {
	/** What is drawn round handles and lines. */
	readonly edge: GizmoEdge;
}

/** Setting `gizmoEdges`. */
export const GIZMO_EDGES = [
	{ value: "dark", label: "Dark" },
	{ value: "light", label: "Light" },
	{ value: "none", label: "None" },
] as const;
export type GizmoEdges = (typeof GIZMO_EDGES)[number]["value"];

/**
 * The edge round every mark: how wide, times its usual width, 0 for none; its
 * colour; and the other one, for a mark the colour would be lost on. A white
 * held handle or a yellow Gap has a dark edge whatever is chosen, and a mark
 * near black a light one: past `turn` in relative luminance, above it where
 * `side` is 1 and below it where it is -1 (`gizmoEdgeOf`).
 */
export interface GizmoEdge {
	readonly wide: number;
	readonly colour: GizmoRgb;
	readonly other: GizmoRgb;
	readonly turn: number;
	readonly side: 1 | -1;
}

/** The edges' colours: near black with a little blue, and near white. */
export const EDGE_DARK: GizmoRgb = [0.03, 0.04, 0.06];
export const EDGE_LIGHT: GizmoRgb = [0.97, 0.98, 1];
/** The least contrast (WCAG's) a mark has with its edge, and one of High contrast's. */
export const EDGE_APART = 1.5;
export const EDGE_APART_MOST = 7;

/** Relative luminance, 0 to 1. */
const light = (c: GizmoRgb): number => {
	const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function edgeFor(edges: string | undefined, contrast: boolean): GizmoEdge {
	const wide = edges === "none" ? 0 : contrast ? 2 : 1;
	if (edges !== "light")
		return {
			wide,
			colour: EDGE_DARK,
			other: EDGE_LIGHT,
			turn: (light(EDGE_DARK) + 0.05) * EDGE_APART - 0.05,
			side: -1,
		};
	const apart = contrast ? EDGE_APART_MOST : EDGE_APART;
	return {
		wide,
		colour: EDGE_LIGHT,
		other: EDGE_DARK,
		turn: (light(EDGE_LIGHT) + 0.05) / apart - 0.05,
		side: 1,
	};
}

/** The edge round a mark of `colour`. The shaders' `rimOf` is the same. */
export const gizmoEdgeOf = ({ colour, other, turn, side }: GizmoEdge, mark: GizmoRgb): GizmoRgb =>
	(light(mark) - turn) * side > 0 ? other : colour;

/** Setting `gizmoColours`. */
export const GIZMO_PRESETS = [
	{ value: "standard", label: "Standard" },
	{ value: "redGreen", label: "Red-green colour blind" },
	{ value: "blueYellow", label: "Blue-yellow colour blind" },
	{ value: "contrast", label: "High contrast" },
	{ value: "custom", label: "Custom" },
] as const;
export type GizmoPreset = (typeof GIZMO_PRESETS)[number]["value"];

/** A preset's colours, in GIZMO_PARTS' order. */
const HEX: Readonly<Record<Exclude<GizmoPreset, "custom">, readonly string[]>> = {
	standard: [
		"ff5252",
		"59e659",
		"4d8cff",
		"ffffff",
		"0d99ff",
		"4de061",
		"ffdb33",
		"ff8529",
		"ffd661",
		"ff59f2",
	],
	// Vermillion, bluish green, blue, white, sky blue, bluish green, yellow, orange, yellow, reddish purple.
	redGreen: [
		"d55e00",
		"009e73",
		"2687be",
		"ffffff",
		"89cbf0",
		"009e73",
		"f9f4b3",
		"eaad26",
		"f9f4b3",
		"cc79a7",
	],
	// The same but blue: sky blue stands for Z, and a paler one for the selection.
	blueYellow: [
		"d55e00",
		"008662",
		"56b4e9",
		"ffffff",
		"bbe1f6",
		"008662",
		"f0e442",
		"e69f00",
		"f0e442",
		"cc79a7",
	],
	contrast: [
		"ff7070",
		"00ff66",
		"5cb8ff",
		"ffffff",
		"ffff00",
		"00ff66",
		"ffb000",
		"ff9dff",
		"ffb000",
		"ff9dff",
	],
};

/** The least two colours of a colour-blind preset may be apart, in CIEDE2000, as that eye sees them. */
export const GIZMO_APART = 14;

/** Setting `gizmoCustom`'s default: Standard's. */
export const GIZMO_CUSTOM_DEFAULT = HEX.standard.join();

/** Whether a stored `gizmoCustom` is one: a colour for each of GIZMO_PARTS. */
export function gizmoCustomValid(value: unknown): value is string {
	return (
		typeof value === "string" &&
		/^[0-9a-f]{6}(,[0-9a-f]{6})*$/.test(value) &&
		value.split(",").length === GIZMO_PARTS.length
	);
}

/** The settings a palette is made from. */
export interface GizmoColourSettings {
	gizmoColours?: string;
	gizmoCustom?: string;
	gizmoEdges?: string;
}

const hexes = ({ gizmoColours, gizmoCustom }: GizmoColourSettings): readonly string[] => {
	if (gizmoColours === "custom")
		return gizmoCustomValid(gizmoCustom) ? gizmoCustom.split(",") : HEX.standard;
	return HEX[gizmoColours as keyof typeof HEX] ?? HEX.standard;
};

const channels = (hex: string): [number, number, number] => [
	Number.parseInt(hex.slice(0, 2), 16),
	Number.parseInt(hex.slice(2, 4), 16),
	Number.parseInt(hex.slice(4, 6), 16),
];

/** The preset whose colours these are, exactly; undefined for a set of its own. */
const presetOf = (all: readonly string[]): GizmoPreset | undefined =>
	(Object.keys(HEX) as (keyof typeof HEX)[]).find((preset) => HEX[preset].join() === all.join());

/**
 * What a set was made from: the preset it is, or the one it shares the most
 * colours with, and which of its colours are not that one's.
 */
export function gizmoMadeFrom(settings: GizmoColourSettings): {
	preset: Exclude<GizmoPreset, "custom">;
	changed: readonly boolean[];
} {
	const all = hexes(settings);
	const presets = Object.keys(HEX) as (keyof typeof HEX)[];
	const own = settings.gizmoColours as keyof typeof HEX;
	const changedFrom = (preset: keyof typeof HEX) => all.map((c, i) => c !== HEX[preset][i]);
	const count = (changed: readonly boolean[]) => changed.filter(Boolean).length;
	const preset = presets.includes(own)
		? own
		: presets.reduce((best, one) =>
				count(changedFrom(one)) < count(changedFrom(best)) ? one : best,
			);
	return { preset, changed: changedFrom(preset) };
}

/** One colour back as the preset it was made from has it. */
export function gizmoReset(
	settings: GizmoColourSettings,
	index: number,
): { gizmoColours: string; gizmoCustom: string } {
	return gizmoRecoloured(settings, index, channels(HEX[gizmoMadeFrom(settings).preset][index]));
}

/** Handles drawn side by side, and the outline they stand on; and an Attachment's own three with it. */
const TOGETHER: readonly (readonly GizmoPart[])[] = [
	["x", "y", "z", "held", "selection", "first", "second"],
	["attachment", "first", "second", "selection"],
];
/** Every two that are seen together and must be told apart, by their place in GIZMO_PARTS. */
export const GIZMO_PAIRS: readonly (readonly [number, number])[] = [
	...new Map(
		TOGETHER.flatMap((parts) => {
			const at = parts.map((part) => GIZMO_PARTS.findIndex(([one]) => one === part));
			at.sort((a, b) => a - b);
			return at.flatMap((a, i) =>
				at.slice(i + 1).map((b) => [`${a} ${b}`, [a, b] as const] as const),
			);
		}),
	).values(),
];

/** Each part's name and colour as set, 0 to 255: what Settings shows as swatches. */
export function gizmoSwatches(
	settings: GizmoColourSettings,
): { label: string; rgb: [number, number, number] }[] {
	const all = hexes(settings);
	return GIZMO_PARTS.map(([, label], i) => ({ label, rgb: channels(all[i]) }));
}

/** One colour changed: Custom from here on, the rest as they were shown; or a preset again, where they are one. */
export function gizmoRecoloured(
	settings: GizmoColourSettings,
	index: number,
	rgb: readonly number[],
): { gizmoColours: string; gizmoCustom: string } {
	const all = [...hexes(settings)];
	all[index] = rgb
		.slice(0, 3)
		.map((c) => Math.round(c).toString(16).padStart(2, "0"))
		.join("");
	return { gizmoColours: presetOf(all) ?? "custom", gizmoCustom: all.join() };
}

/** The palette in use. */
export function gizmoPalette(settings: GizmoColourSettings = {}): GizmoPalette {
	const all = hexes(settings);
	const colours = Object.fromEntries(
		GIZMO_PARTS.map(([part], i) => [part, channels(all[i]).map((c) => c / 255)]),
	) as unknown as Record<GizmoPart, GizmoRgb>;
	const contrast = settings.gizmoColours === "contrast";
	return { ...colours, edge: edgeFor(settings.gizmoEdges, contrast) };
}

export const STANDARD_GIZMOS: GizmoPalette = gizmoPalette();

/** X's, Y's and Z's, by axis number. */
export const paletteAxes = (p: GizmoPalette): readonly GizmoRgb[] => [p.x, p.y, p.z];

/** A colour for a stylesheet, times `k`. */
export const gizmoCss = (c: GizmoRgb, k = 1): string =>
	`rgb(${c.map((v) => Math.round(Math.min(1, v * k) * 255)).join(" ")})`;

/** Black or white, whichever reads better written on `c`. */
export function gizmoInk(c: GizmoRgb): "#111" | "#fff" {
	const own = light(c);
	// Where black's contrast and white's meet, #111's own light in it.
	return (own + 0.05) / 0.0561 >= 1.05 / (own + 0.05) ? "#111" : "#fff";
}

let shown = STANDARD_GIZMOS;

/** The palette in use now, for what is drawn along the axes away from the handles: see axisColours.ts. */
export const shownGizmos = (): GizmoPalette => shown;

/** `p` is in use from now on; its axes are custom properties on the page too, for the corner's axes and the drag's readout. */
export function showGizmoColours(p: GizmoPalette): void {
	shown = p;
	const style = typeof document === "undefined" ? undefined : document.documentElement?.style;
	if (!style?.setProperty) return;
	for (const axis of ["x", "y", "z"] as const) {
		style.setProperty(`--gizmo-${axis}`, gizmoCss(p[axis]));
		style.setProperty(`--gizmo-${axis}-dark`, gizmoCss(p[axis], 0.55));
		style.setProperty(`--gizmo-${axis}-ink`, gizmoInk(p[axis]));
	}
}
