/**
 * SketchbookEffect, a prototype: a finished frame and its depth redrawn as a
 * page from a sketchbook. Warm paper with a tooth, thin uneven washes that
 * pool darker at their borders, wavering ink lines on silhouettes and
 * creases, hatching that sits on the surfaces in shade, and the colour left
 * off toward the screen's edges, with distance, or away from a selection.
 *
 * Roswaal's own style, written from general, published non-photorealistic
 * rendering techniques: image-space edges from depth (Saito and Takahashi
 * 1990), tone-nested hatching (Praun et al. 2001) mapped in world space with
 * its scale stepped by distance (Bénard et al. 2009), and watercolour as
 * abstraction then pigment density (Bousseau et al. 2006). Its paper and its
 * strokes are made in the shaders here; nothing is a file.
 *
 * It reads two textures any frame already has (the finished colour and the
 * place's depth, reversed) and draws the page: into a target it is given, so
 * a test can run it over a captured frame (tests/sketchbookmockup.test.ts),
 * or into a pass the WebGPU view has begun, after its composite and under
 * its selection lines and handles. The steps:
 *
 * - edges: the line strength and the surface's normal, both from depth alone,
 *   into a target of its own, so the lines can be read back softened and
 *   offset, which is what makes them waver; and the depth beside them, one
 *   sample a pixel, for the page to read while the depth itself is the
 *   pass's own;
 * - kept: where the selection's boxes hold the surface on screen, when the
 *   selection is left as the frame has it;
 * - wash: the frame at half size, blurred across then down within a surface,
 *   for the flat washes and for where a wash's border lies;
 * - spread: how near the selection each part of the page is, when the edge
 *   fade is from the selection;
 * - page: everything else, in one pass over the output.
 *
 * A material may be drawn its own way, or left as the frame has it, and a
 * part left so: the caller says which each pixel is (a slot, see
 * SKETCHBOOK_SLOTS), and may hand Neon's glow to be painted as a bloom in
 * the paper. Both are read by a page of their own (`sketchbookPageWgsl`),
 * made when one is first asked for, so the page without them is as it was.
 *
 * The paper's tooth and the slow noises a page is uneven by are made once,
 * by `sketchbookPaper`, into a small texture that repeats: worked out for
 * every pixel they were most of the page's cost. Each type of paper is a
 * texture of its own, made when a page first asks for it, and a few numbers
 * for how it takes paint (SKETCHBOOK_PAPERS): the page reads one paper as it
 * reads another, so a type of paper costs a frame nothing.
 */

import type {
	SketchbookBrushTexture,
	SketchbookEdgeFadeShape,
	SketchbookEdgeStyle,
	SketchbookEffectSettings,
	SketchbookFocusShape,
	SketchbookHatchBy,
	SketchbookHatchStyle,
	SketchbookLineFade,
	SketchbookLineInk,
	SketchbookLinePressure,
	SketchbookLineStyle,
	SketchbookMaterialSettings,
	SketchbookPalette,
	SketchbookPaperType,
	SketchbookSelectionStyle,
	SketchbookShadingStyle,
	SketchbookSkyStyle,
	SketchbookStrokeAlong,
	SketchbookTransitionStyle,
} from "../../core/lighting.js";
import { MATERIALS } from "../../core/materials.js";
import { SCENE_STRIDE } from "../../core/scene.js";
import { paintKept } from "./paintTime.js";
import {
	oilPageWgsl,
	SKETCHBOOK_STROKES_SIZE,
	type SketchbookStrokeTile,
	sketchbookStrokeTile,
} from "./sketchOil.js";
import {
	type OilCut,
	oilCut,
	oilCutWgsl,
	oilHalfWgsl,
	oilHalves,
	oilLayWgsl,
	oilSoftWgsl,
	oilSurfaceWgsl,
} from "./sketchSmall.js";
import { GLOW_NARROW, GLOW_WIDE } from "./view.js";

/**
 * Everything a page is drawn by, each from 0 to 1 unless it says otherwise.
 * A SketchbookEffect sets a few of these (`sketchbookSettings`); the rest
 * are as SKETCHBOOK_DEFAULTS has them.
 */
export interface SketchbookSettings {
	/** How much of the picture is the page, over the frame as it was. */
	intensity: number;
	/** A line's width in pixels of a view 1080 high; 0 draws none. */
	lineWidth: number;
	/** The ink, as red, green and blue from 0 to 1. */
	lineColor: number[];
	/** How much a line takes the darkened colour under it, not the ink's. */
	lineTint: number;
	/** How far lines waver from the edge they follow, and how often they lift off the paper. */
	lineWobble: number;
	/** What the lines are drawn with: a pen, a pencil, charcoal, a brush, or a drafting pen. */
	lineStyle: SketchbookLineStyle;
	/**
	 * How many creases are drawn beside the silhouettes. A half is `creases`
	 * and `colorEdges` as they are; less, fewer and only the sharper folds,
	 * down to the silhouettes alone; more, gentler folds too.
	 */
	lineDetail: number;
	/**
	 * How far a part too thin on the page for its two outlines and a crease
	 * is drawn with less: its own pixels alone, and no crease. 0 draws it as
	 * any other part, a post a dark band of three lines run together.
	 */
	thinParts: number;
	/** How strongly a crease is drawn beside a silhouette's full line. */
	creases: number;
	/** How strongly a change of colour alone draws a line: between parts that lie in one plane. */
	colorEdges: number;
	/** Past this many studs, creases thin out, so a far crowd of parts is not a black mass. */
	lineReach: number;
	/** How strongly shade is hatched; 0 draws none. */
	hatching: number;
	/** The strokes' spacing in pixels of a view 1080 high, held at any distance. */
	hatchSpacing: number;
	/** How far a face turned from the sun is hatched whatever its paint: 0 hatches by tone alone. */
	hatchByLight: number;
	/** What shade is drawn in: crossed strokes, strokes one way, dots, or nothing. */
	hatchStyle: SketchbookHatchStyle;
	/** What colour is laid in: see SKETCHBOOK_PAGE_WGSL for each. */
	shadingStyle: SketchbookShadingStyle;
	/** The paper: its own tooth, its own colour under the tone, and how it takes paint. */
	paperType: SketchbookPaperType;
	/** How the painting ends within the edge fade. */
	edgeStyle: SketchbookEdgeStyle;
	/** How far colour is flattened into washes; 0 skips the wash step and its two passes. */
	wash: number;
	/** The washes' colour, from -1 (grey) to 1, on top of the frame's own. */
	saturation: number;
	/** How far dark tones are thinned toward the paper, the hatching left to carry them. */
	lift: number;
	/** How far a wash's tones gather into a few steps. */
	bands: number;
	/** Granulation, uneven washes and wet edges together. */
	pigment: number;
	/** How much of the paper's tooth shows. */
	paperTexture: number;
	/** Bare paper, as red, green and blue from 0 to 1. */
	paperColor: number[];
	/** How much of the page is left unpainted: none at 0, all of it at 1. See `sketchbookEdgeFade`. */
	edgeFade: number;
	/** What the edge fade leaves unpainted: see SKETCHBOOK_PAGE_WGSL for each. */
	edgeFadeShape: SketchbookEdgeFadeShape;
	/** How far the lines are left out, as Roblox's Transparency: 0 draws them whole, 1 none. */
	outlinesTransparency: number;
	/** How far the hatching is left out. */
	shadingTransparency: number;
	/** How far the colour is left out, the paper under it left: at 1 the page is a drawing. */
	colorTransparency: number;
	/** Past about this many studs the page is left as a sketch; 0 never. */
	distanceFade: number;
	/**
	 * The studs from the eye the page is painted about, as a
	 * DepthOfFieldEffect's FocusDistance: further than `inFocusRadius` from
	 * it (`focusShape`) the page is left as a sketch. 0 paints it all.
	 * Beside `distanceFade`, which stays a far cut of its own: a page with
	 * both is painted where neither leaves it out.
	 */
	focusDistance: number;
	/** The studs from the focus painted whole: a ball's radius, or either side of the distance. */
	inFocusRadius: number;
	/**
	 * What is painted about the focus. Sphere: a ball of `inFocusRadius`
	 * about the point `focusDistance` straight ahead of the eye, on the
	 * view's middle ray. Band: every distance from the eye within
	 * `inFocusRadius` of `focusDistance`, whichever way.
	 */
	focusShape: SketchbookFocusShape;
	/**
	 * How a painted region meets one left a drawing: at the selection under
	 * PaintOnly or PaintExcept, at a focus and at DistanceFade (not the edge
	 * fade, which has EdgeStyle). Automatic: each as it was first drawn,
	 * a focus and DistanceFade a broken wash edge, the selection a cut.
	 * Soft, Ragged, Hard, Hatched: see `meeting` in the page's shader.
	 */
	transitionStyle: SketchbookTransitionStyle;
	/**
	 * How wide a meeting is, from 0 to 1: a share of the border's distance
	 * from the eye (a focus's far side, DistanceFade), or of half the view's
	 * height round the selection.
	 */
	transitionWidth: number;
	/**
	 * What the sky is on the page, the sky being wherever the frame's depth
	 * holds no part. Scene: the frame's sky, painted as the rest is. Paper:
	 * left bare. Wash: one soft tone laid for it, the tone a reflection sees
	 * for a sky (`sketchbookSkyTone`, of SketchbookFrame.sky).
	 */
	skyStyle: SketchbookSkyStyle;
	/**
	 * What is made of the selection. None: nothing. PaintOnly: it alone is
	 * painted, and the rest left a drawing. Ignore: it is left as the frame
	 * has it, and the rest is the page. PaintExcept: it alone is left a
	 * drawing, and the rest painted.
	 */
	selection: SketchbookSelectionStyle;
	/** How far the hand is steadied while the camera moves: see SketchbookFrame.moving. 0 leaves it as at rest. */
	steadyHand: number;
	/** The finished page's colours: see SKETCHBOOK_PALETTE_COLOURS. */
	palette: SketchbookPalette;
	/** Duotone's two colours, each as red, green and blue from 0 to 1: the ink and darkest tones, and the bare paper. */
	duotoneDark: number[];
	duotoneLight: number[];
	/** How much of the shade is filled with solid ink, the darkest first; 0 fills none. */
	spotBlacks: number;
	/** The spot blacks' ink, as red, green and blue from 0 to 1: its own, not the lines'. */
	spotColor: number[];
	/**
	 * What the lines and the hatching are inked in. Fixed: LineColor. Contrast:
	 * LineColor where the page's colour under them is light, and its light
	 * counterpart (its luminance mirrored, its hue kept) where it is dark,
	 * crossing over softly about the middle; the darker of the two on the
	 * light, so a light LineColor goes dark there. Spot blacks keep SpotColor.
	 */
	lineInk: SketchbookLineInk;
	/** How many lines run in from the screen's edges toward SketchbookFrame.focus; 0 draws none. */
	focusLines: number;
	/**
	 * What shade is hatched by. Tone: how dark the frame is, and a face
	 * turned from the sun by `hatchByLight`, as the page was first drawn.
	 * Light: the sun's share alone, its shadow (SketchbookSunMaps) and the
	 * faces turned from it, so dark paint in full sun is left clear and
	 * light paint in shade is hatched.
	 */
	hatchBy: SketchbookHatchBy;
	/**
	 * How far the drawing lightens with distance, as an illustrator says
	 * depth: lines thinner and paler, washes nearer the paper, hatching
	 * looser and sparser. Gradual, where `distanceFade` cuts to a drawing.
	 */
	aerialPerspective: number;
	/**
	 * The studs over which `aerialPerspective` comes to about two thirds of
	 * its whole. With a `distanceFade`, half of that instead, so the far is
	 * pale by where it is left a drawing: see `sketchbookAerialReach`.
	 */
	aerialReach: number;
	/**
	 * How far the lines and the hatching are drawn anew at each step of
	 * `boilRate`, as a hand-drawn film's drawings differ from one to the
	 * next: the waver stronger, and where it lies moved further at each
	 * step. 0 holds them still. See `sketchbookBoil`.
	 */
	boil: number;
	/** The boil's steps a second: a film on twos is 12, on threes 8. */
	boilRate: number;
	/** The hatching's share of the boil beside the lines': shade drawn anew as far would be the loudest thing on the page. */
	boilHatching: number;
	/** How old the paper is: foxing, stains, and yellowing toward its edges. 0 is a new sheet. */
	age: number;
	/** The sheet was once folded: a crease down it, one side lit and one in shade. */
	fold: boolean;
	/** How far Neon's glow is painted as a bloom in the wet paper: read where the caller hands the glow (SketchbookExtras). */
	neonBloom: number;
	/**
	 * How each line is drawn along its edge: the share of the edge drawn,
	 * about its middle (1 the whole edge); how it fades (None, Ends, Centre)
	 * and over how much of it; pixels of a view 1080 high it runs on past
	 * each corner; how the hand presses along it (Even, Taper, Swell); and a
	 * brush's texture (Smooth, Dry, Wet), for LineStyle Brush. At their
	 * defaults a line is the edges' own, whole, and no stroke is drawn
	 * (sketchStrokes.ts).
	 */
	lineExtent: number;
	lineFade: SketchbookLineFade;
	lineFadeLength: number;
	lineOvershoot: number;
	linePressure: SketchbookLinePressure;
	brushTexture: SketchbookBrushTexture;
	/** ShadingStyle Oil: a stroke's breadth in pixels of a view 1080 high, how far strokes follow the form, and how thick the paint is. */
	strokeSize: number;
	strokeFlow: number;
	impasto: number;
	/** ShadingStyle Oil: which way a stroke lies on a surface, level or down its slope. */
	strokeAlong: SketchbookStrokeAlong;
	/**
	 * The painter's light over oil, after "Dragon Valley" by Mattydou and
	 * Opus 5.6 (the Painterly preset): how far, 0 to 1; and the hues shade,
	 * the light and the band between are turned to, each as red, green and
	 * blue from 0 to 1, their brightness not used. 0 leaves the frame's
	 * light as it is. See `painterly` in sketchOil.ts.
	 */
	painterlyLight: number;
	shadowTint: number[];
	lightTint: number[];
	bandTint: number[];
	/** ShadingStyle Oil: how far a stroke is a bristle brush's, tapered and dry at its tail; 0 oil's flat strokes. */
	strokeTaper: number;
	/** How a material is drawn over the rest: see SketchbookMaterial. Left out, or empty, for none. */
	materials?: readonly SketchbookMaterial[];
	/** The effect's own number from 0 to 1, what EdgeFadeShape Splash is drawn from. Left out, 0. */
	seed?: number;
}

/**
 * A material's own way of being drawn, each part left out the page's own:
 * a SketchbookMaterialProperties' settings (lighting.ts's
 * SketchbookMaterialSettings), by the material's row. Read where the caller
 * hands each pixel's slot (SketchbookExtras.slots).
 */
export interface SketchbookMaterial extends SketchbookMaterialSettings {
	/** The material's row in MATERIALS: what a part's look names. */
	row: number;
}

export const SKETCHBOOK_DEFAULTS: SketchbookSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineTint: 0.5,
	lineWobble: 0.4,
	lineStyle: "Ink",
	lineDetail: 0.5,
	thinParts: 1,
	creases: 0.7,
	colorEdges: 0.25,
	lineReach: 400,
	hatching: 0.6,
	hatchSpacing: 7,
	hatchByLight: 0.5,
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
	wash: 0.6,
	saturation: -0.15,
	lift: 0.6,
	bands: 0.3,
	pigment: 0.45,
	paperTexture: 0.5,
	paperColor: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0.3,
	edgeFadeShape: "Ellipse",
	outlinesTransparency: 0,
	shadingTransparency: 0,
	colorTransparency: 0,
	distanceFade: 0,
	focusDistance: 0,
	inFocusRadius: 10,
	focusShape: "Sphere",
	transitionStyle: "Automatic",
	transitionWidth: 0.25,
	skyStyle: "Scene",
	selection: "None",
	steadyHand: 0.7,
	palette: "Natural",
	duotoneDark: [38 / 255, 34 / 255, 84 / 255],
	duotoneLight: [250 / 255, 226 / 255, 196 / 255],
	spotBlacks: 0,
	spotColor: [46 / 255, 38 / 255, 34 / 255],
	lineInk: "Fixed",
	focusLines: 0,
	hatchBy: "Tone",
	aerialPerspective: 0,
	aerialReach: 320,
	boil: 0,
	boilRate: 8,
	boilHatching: 0.5,
	age: 0,
	fold: false,
	neonBloom: 0,
	lineExtent: 1,
	lineFade: "None",
	lineFadeLength: 0.15,
	lineOvershoot: 0,
	linePressure: "Even",
	brushTexture: "Smooth",
	strokeSize: 26,
	strokeFlow: 1,
	impasto: 0.5,
	strokeAlong: "Contour",
	painterlyLight: 0,
	shadowTint: [104 / 255, 124 / 255, 214 / 255],
	lightTint: [255 / 255, 244 / 255, 218 / 255],
	bandTint: [255 / 255, 226 / 255, 196 / 255],
	strokeTaper: 0,
};

/** The styles as the shaders are told them: each its place here. */
export const SKETCHBOOK_HATCH_STYLES: readonly SketchbookHatchStyle[] = [
	"Crosshatch",
	"Parallel",
	"Stipple",
	"Scribble",
	"Contour",
	"Halftone",
	"Woodcut",
	"None",
	"Wavy",
	"Zigzag",
	"Engraving",
	"CrossContour",
	"Dashed",
];
export const SKETCHBOOK_LINE_STYLES: readonly SketchbookLineStyle[] = [
	"Ink",
	"Pencil",
	"Charcoal",
	"Brush",
	"Technical",
	"GPen",
];
/** What a slot's line style is told as for LineStyle None: past the last of the list. */
export const SKETCHBOOK_NO_LINES = SKETCHBOOK_LINE_STYLES.length;
export const SKETCHBOOK_SHADING_STYLES: readonly SketchbookShadingStyle[] = [
	"Wash",
	"Flat",
	"Pencil",
	"Gouache",
	"InkWash",
	"Marker",
	"Pastel",
	"Screentone",
	"Oil",
];
export const SKETCHBOOK_PAPER_TYPES: readonly SketchbookPaperType[] = [
	"Sketchbook",
	"ColdPress",
	"HotPress",
	"Toned",
	"Newsprint",
	"Canvas",
];
export const SKETCHBOOK_EDGE_STYLES: readonly SketchbookEdgeStyle[] = [
	"Ragged",
	"Torn",
	"Brushed",
	"Soft",
	"Bleed",
	"Taped",
	"Dry",
	"Hatched",
	"Stipple",
	"Watercolour",
];
export const SKETCHBOOK_HATCH_BY: readonly SketchbookHatchBy[] = ["Tone", "Light"];
export const SKETCHBOOK_LINE_INKS: readonly SketchbookLineInk[] = ["Fixed", "Contrast"];
export const SKETCHBOOK_SELECTION_STYLES: readonly SketchbookSelectionStyle[] = [
	"None",
	"PaintOnly",
	"Ignore",
	"PaintExcept",
];

/**
 * What is made of the selection, as the page is told it: 0 nothing (None, or
 * nothing picked), 1 it alone is painted (PaintOnly), 2 it is left as the
 * frame has it (Ignore), 3 it alone is left a drawing (PaintExcept).
 */
export type SketchbookKeeping = 0 | 1 | 2 | 3;

/** What is made of the selection, as `sketchbookUniforms` is told it: see SketchbookKeeping. */
export function sketchbookKeeping(
	selection: SketchbookSelectionStyle,
	picked: boolean,
): SketchbookKeeping {
	if (!picked) return 0;
	return selection === "PaintOnly"
		? 1
		: selection === "Ignore"
			? 2
			: selection === "PaintExcept"
				? 3
				: 0;
}
export const SKETCHBOOK_SKY_STYLES: readonly SketchbookSkyStyle[] = ["Scene", "Paper", "Wash"];
export const SKETCHBOOK_FOCUS_SHAPES: readonly SketchbookFocusShape[] = ["Sphere", "Band"];
export const SKETCHBOOK_TRANSITION_STYLES: readonly SketchbookTransitionStyle[] = [
	"Automatic",
	"Soft",
	"Ragged",
	"Hard",
	"Hatched",
];

/**
 * Whether the page meets the selection by its spread: under PaintOnly or
 * PaintExcept with something picked (keeping 1 or 3), in a style that has
 * a width.
 */
export function sketchbookHaloed(
	settings: SketchbookSettings,
	keeping: SketchbookKeeping,
): boolean {
	return (
		(keeping === 1 || keeping === 3) &&
		(settings.transitionStyle === "Soft" ||
			settings.transitionStyle === "Ragged" ||
			settings.transitionStyle === "Hatched") &&
		settings.transitionWidth > 0
	);
}
export const SKETCHBOOK_EDGE_FADE_SHAPES: readonly SketchbookEdgeFadeShape[] = [
	"Ellipse",
	"Margins",
	"Corners",
	"Bands",
	"Selection",
	"Splash",
	"Diagonal",
	"Horizon",
	"Grounded",
];
export const SKETCHBOOK_PALETTES: readonly SketchbookPalette[] = [
	"Natural",
	"Sepia",
	"Cyanotype",
	"Duotone",
	"Monochrome",
	"Sanguine",
	"Risograph",
	"Pastel",
	"Moonlight",
	"Vintage",
];

/**
 * A palette's two colours, each part from 0 to 255: `dark` what the ink and
 * the darkest tones become, `light` the bare paper. Sepia is old brown ink
 * on a page gone yellow. Cyanotype, the photographic process blueprints
 * were printed by, is the other way up, as a print of a drawing is: `dark`
 * is its blue paper and `light` its lines. Monochrome is
 * black ink on white. Sanguine is red-brown chalk on cream. Risograph is
 * two inks printed one over the other, `dark` the teal the drawing is in
 * and `light` the pink the colour is in. Pastel and Vintage keep the page's
 * own colours, fewer of them, over their two tones: soft chalk, and a faded
 * print gone yellow. Moonlight is deep blue through a moonlit blue to
 * silver. Natural has none, and Duotone's are the settings'.
 */
export const SKETCHBOOK_PALETTE_COLOURS: Readonly<
	Record<
		Exclude<SketchbookPalette, "Natural" | "Duotone">,
		{ dark: readonly [number, number, number]; light: readonly [number, number, number] }
	>
> = {
	Sepia: { dark: [54, 32, 18], light: [240, 225, 194] },
	Cyanotype: { dark: [22, 58, 118], light: [236, 243, 252] },
	Monochrome: { dark: [8, 8, 8], light: [255, 255, 255] },
	Sanguine: { dark: [112, 38, 24], light: [243, 228, 208] },
	Risograph: { dark: [0, 120, 136], light: [255, 102, 158] },
	Pastel: { dark: [112, 104, 124], light: [250, 246, 238] },
	Moonlight: { dark: [12, 18, 44], light: [222, 230, 240] },
	Vintage: { dark: [66, 52, 42], light: [238, 226, 196] },
};

/** The two colours a page's palette changes it for, each part a whole number from 0 to 255; null for Natural. */
export function sketchbookPalette(
	settings: Pick<SketchbookSettings, "palette" | "duotoneDark" | "duotoneLight">,
): { dark: number[]; light: number[] } | null {
	const bytes = (c: readonly number[]) =>
		[0, 1, 2].map((k) => Math.round(Math.min(1, Math.max(0, c[k] ?? 0)) * 255));
	if (settings.palette === "Duotone")
		return { dark: bytes(settings.duotoneDark), light: bytes(settings.duotoneLight) };
	const known =
		SKETCHBOOK_PALETTE_COLOURS[settings.palette as keyof typeof SKETCHBOOK_PALETTE_COLOURS];
	return known ? { dark: [...known.dark], light: [...known.light] } : null;
}

/** How a type of paper takes what is laid on it, beside its own texture. */
export interface SketchbookPaperKind {
	/** What the paper's tone is multiplied by: 1 leaves it as it is set. */
	tint: readonly [number, number, number];
	/** How much more of its tooth shows, in the bare paper and in what skips over it. */
	tooth: number;
	/** How much more pigment settles in its valleys; under 1, a wash's borders dry crisper too. */
	granulation: number;
	/** A mid-tone paper: how far the lights are laid on in white, not left as paper. */
	heighten: number;
	/** How far it drinks the colour, leaving it greyer and its darks weaker. */
	dull: number;
}

/**
 * The papers. Sketchbook is cartridge paper, as the page was first drawn:
 * every number here leaves that page as it was. ColdPress is rough
 * watercolour paper, its tooth deep, where pigment granulates and pools.
 * HotPress is the smooth one: little tooth, even washes with crisp borders.
 * Toned is a mid-tone paper, the tone itself the middle value: paint only
 * darkens it, so the lights are put on in white. Newsprint is thin and
 * grey, of fine fibres, and drinks colour. Canvas is primed cloth, its weave
 * deep and even, and takes a wash with little granulation.
 */
export const SKETCHBOOK_PAPERS: Readonly<Record<SketchbookPaperType, SketchbookPaperKind>> = {
	Sketchbook: { tint: [1, 1, 1], tooth: 1, granulation: 1, heighten: 0, dull: 0 },
	ColdPress: { tint: [1.02, 1.03, 1.05], tooth: 1.5, granulation: 1.9, heighten: 0, dull: 0 },
	HotPress: { tint: [1.02, 1.02, 1.03], tooth: 0.3, granulation: 0.25, heighten: 0, dull: 0 },
	Toned: { tint: [0.74, 0.66, 0.56], tooth: 1.15, granulation: 1, heighten: 1, dull: 0 },
	Newsprint: { tint: [0.9, 0.9, 0.89], tooth: 0.8, granulation: 0.6, heighten: 0, dull: 0.3 },
	Canvas: { tint: [1.01, 1, 0.98], tooth: 1.1, granulation: 0.8, heighten: 0, dull: 0 },
};

/**
 * A SketchbookEffect's settings as a page is drawn by them. Wash is the one
 * hand: with it the colour is flattened, thinned toward the paper, gathered
 * into steps and made grainy together, in the shares the defaults have them.
 */
export function sketchbookSettings(effect: SketchbookEffectSettings): SketchbookSettings {
	const d = SKETCHBOOK_DEFAULTS;
	const hand = effect.wash / d.wash;
	// Each material by its row; one this Roswaal does not draw, or with nothing of its own, is left out.
	const materials: SketchbookMaterial[] = [];
	for (const [name, own] of Object.entries(effect.materials ?? {})) {
		const row = MATERIALS.findIndex((m) => m.name === name);
		if (row >= 0 && Object.keys(own).length > 0) materials.push({ row, ...own });
	}
	return {
		...d,
		age: effect.age ?? d.age,
		fold: effect.fold ?? d.fold,
		neonBloom: effect.neonBloom ?? d.neonBloom,
		...(materials.length > 0 ? { materials } : {}),
		intensity: effect.intensity,
		lineWidth: effect.lineWidth,
		lineColor: [...effect.lineColor],
		lineStyle: effect.lineStyle,
		lineDetail: effect.lineDetail,
		wash: effect.wash,
		lift: Math.min(1, d.lift * hand),
		bands: Math.min(1, d.bands * hand),
		pigment: Math.min(1, d.pigment * hand),
		paperColor: [...effect.paperTone],
		edgeFade: effect.edgeFade,
		distanceFade: effect.distanceFade,
		focusDistance: effect.focusDistance ?? d.focusDistance,
		inFocusRadius: effect.inFocusRadius ?? d.inFocusRadius,
		focusShape: effect.focusShape ?? d.focusShape,
		transitionStyle: effect.transitionStyle ?? d.transitionStyle,
		transitionWidth: effect.transitionWidth ?? d.transitionWidth,
		skyStyle: effect.skyStyle ?? d.skyStyle,
		...(effect.seed !== undefined ? { seed: effect.seed } : {}),
		selection: effect.selection,
		hatchStyle: effect.hatchStyle,
		shadingStyle: effect.shadingStyle,
		paperType: effect.paperType,
		edgeStyle: effect.edgeStyle,
		edgeFadeShape: effect.edgeFadeShape,
		outlinesTransparency: effect.outlinesTransparency,
		shadingTransparency: effect.shadingTransparency,
		colorTransparency: effect.colorTransparency,
		palette: effect.palette,
		duotoneDark: [...effect.duotoneDark],
		duotoneLight: [...effect.duotoneLight],
		spotBlacks: effect.spotBlacks,
		spotColor: [...(effect.spotColor ?? d.spotColor)],
		lineInk: effect.lineInk ?? d.lineInk,
		focusLines: effect.focusLines,
		hatchBy: effect.hatchBy,
		aerialPerspective: effect.aerialPerspective,
		boil: effect.boil,
		boilRate: effect.boilRate,
		lineExtent: effect.lineExtent ?? d.lineExtent,
		lineFade: effect.lineFade ?? d.lineFade,
		lineFadeLength: effect.lineFadeLength ?? d.lineFadeLength,
		lineOvershoot: effect.lineOvershoot ?? d.lineOvershoot,
		linePressure: effect.linePressure ?? d.linePressure,
		brushTexture: effect.brushTexture ?? d.brushTexture,
		strokeSize: effect.strokeSize ?? d.strokeSize,
		strokeFlow: effect.strokeFlow ?? d.strokeFlow,
		impasto: effect.impasto ?? d.impasto,
		strokeAlong: effect.strokeAlong ?? d.strokeAlong,
		painterlyLight: effect.painterlyLight ?? d.painterlyLight,
		shadowTint: [...(effect.shadowTint ?? d.shadowTint)],
		lightTint: [...(effect.lightTint ?? d.lightTint)],
		bandTint: [...(effect.bandTint ?? d.bandTint)],
		strokeTaper: effect.strokeTaper ?? d.strokeTaper,
	};
}

/** How much of a sky's own colour is taken out of the tone a page's reflections see for it. */
export const SKETCHBOOK_SKY_GREYED = 0.6;
/** How far that tone is then taken toward the bare paper. */
export const SKETCHBOOK_SKY_PAPER = 0.5;

/**
 * A page's own tone for a sky, in linear light: `sky` (a Sky's images'
 * mean, or the made sky's own colours' mean, linear) with most of its
 * colour taken out, then half way to the bare paper `paper` (each part 0 to
 * 1, as it is set), which lightens a dark sky's. What a reflection sees
 * for a sky under a page, and what SkyStyle Wash lays for one.
 */
export function sketchbookSkyTone(
	paper: readonly number[],
	sky: readonly number[],
): [number, number, number] {
	const unit = (v: number) => Math.min(1, Math.max(0, v));
	const grey = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2];
	return [0, 1, 2].map((k) => {
		const soft = sky[k] + (grey - sky[k]) * SKETCHBOOK_SKY_GREYED;
		return soft + (unit(paper[k]) ** 2.2 - soft) * SKETCHBOOK_SKY_PAPER;
	}) as [number, number, number];
}

/**
 * What the place reflects while a page is drawn of it, for the place's own
 * shader (webgpu.ts's U.page).
 *
 * `tone`: the sky as a reflection sees it, in place of the sky itself. A
 * Sky's images in a metal are a second picture inside the page, and a dark,
 * strongly coloured one floods every metal with its colour (a space Sky's
 * blue, a capture of 19 Dec 2026). So a reflection sees one soft tone that
 * belongs on the page: `sketchbookSkyTone`.
 *
 * `share`: how much of its reflections a part is drawn with, Reflections;
 * and by Intensity, as the frame under a faint page is the place's own.
 */
export function sketchbookReflected(
	effect: Pick<SketchbookEffectSettings, "reflections" | "intensity" | "paperTone">,
	sky: readonly number[],
): { tone: [number, number, number]; share: number } {
	const unit = (v: number) => Math.min(1, Math.max(0, v));
	const reflections = unit(effect.reflections ?? 1);
	return {
		tone: sketchbookSkyTone(effect.paperTone, sky),
		share: 1 + (reflections - 1) * unit(effect.intensity),
	};
}

/**
 * The studs over which a page's aerial perspective comes on: its own reach,
 * or half its DistanceFade where it has one, so what is about to be left a
 * drawing is pale already.
 */
export function sketchbookAerialReach(settings: SketchbookSettings): number {
	const reach = settings.distanceFade > 0 ? settings.distanceFade * 0.5 : settings.aerialReach;
	return Math.max(reach, 1);
}

/** How far a whole boil moves where the lines' waver lies at a step, in the waver's own features each way. */
const BOIL_REACH = 3;

/**
 * A boil at a time. A hand-drawn film is not drawn anew every frame of the
 * projector but every second or third, so the boil goes in steps: `step`
 * counts them from the clock's start, and `shift` is where that step's
 * drawing reads its waver, each of its two numbers a step's own from a hash
 * of the count alone. So a time is always the same drawing, every frame
 * within a step is that drawing again, and the next step's is another.
 * A boil of nothing is no shift at any time.
 */
export function sketchbookBoil(
	settings: SketchbookSettings,
	time: number,
): { step: number; shift: [number, number] } {
	const amount = Math.min(1, Math.max(0, settings.boil));
	if (amount <= 0) return { step: 0, shift: [0, 0] };
	const step = Math.floor(Math.max(0, time) * Math.max(settings.boilRate, 0.01));
	const way = (k: number) => (latticeValue(step, k, 77) * 2 - 1) * BOIL_REACH * amount;
	return { step, shift: [way(1), way(2)] };
}

/**
 * How long until a boiling page is another drawing, in milliseconds: what
 * the view waits before it draws a page at rest again. Null where nothing
 * boils, and a page at rest is drawn once and left.
 */
export function sketchbookBoilWait(
	settings: Pick<SketchbookSettings, "boil" | "boilRate">,
	time: number,
): number | null {
	if (settings.boil <= 0) return null;
	const rate = Math.max(settings.boilRate, 0.01);
	const next = (Math.floor(Math.max(0, time) * rate) + 1) / rate;
	return Math.max(0, (next - Math.max(0, time)) * 1000);
}

/** The edge fade at which its border is as wide as it grows: the default, the page as it was first drawn. */
export const SKETCHBOOK_EDGE_FADE_BORDER = 0.3;

/**
 * An edge fade's amount as the page is told it. Up to
 * SKETCHBOOK_EDGE_FADE_BORDER the border widens from nothing, as it always
 * did. Past it the border keeps that width and is moved in from its edge
 * (`push`, in the measure every shape is told by: 0 its edge, 1 the furthest
 * from it), slowly at first so nothing jumps where the two meet, until at 1
 * nothing of the page is painted: 1.3 is the whole measure and as far again
 * as the border's breaks reach past it.
 *
 * `grow`: how far the border has grown, from 0 at none to 1 at
 * SKETCHBOOK_EDGE_FADE_BORDER and past. Under 1, a shape whose measure is
 * under 0 inside the screen (Ellipse's corners, Splash's blob, Horizon's
 * far sky and near ground, what is away from the selection) is drawn out
 * toward the screen's edges by as much as it falls short, and an edge's
 * own widths in pixels (a tear's, a seep's, a bleed's) shrink with it: so a
 * little is a thin border, and nothing is none.
 */
export function sketchbookEdgeFade(amount: number): { border: number; push: number; grow: number } {
	const a = Math.min(1, Math.max(0, amount));
	const past = Math.max(0, a - SKETCHBOOK_EDGE_FADE_BORDER) / (1 - SKETCHBOOK_EDGE_FADE_BORDER);
	return {
		border: Math.min(a, SKETCHBOOK_EDGE_FADE_BORDER),
		push: 1.3 * past ** 1.5,
		grow: Math.min(1, a / SKETCHBOOK_EDGE_FADE_BORDER),
	};
}

/**
 * Below this level a SketchbookEffect is not drawn: as an SSREffect, from
 * the first level that is a desktop's alone (ssr.ts's SSR_FROM_LEVEL), while
 * it is tried and has no time taken on a tablet.
 */
export const SKETCHBOOK_FROM_LEVEL = 19;

/** Whether a level draws a SketchbookEffect. */
export function sketchbookAtLevel(level: number): boolean {
	return level >= SKETCHBOOK_FROM_LEVEL;
}

/**
 * Whether a SketchbookEffect is drawn: one in the lighting the view was
 * given (litFor leaves it out where Roswaal's own objects are off), post
 * effects on, at a level that draws it, with something of it to see.
 */
export function sketchbookDrawn(
	post: { sketchbook?: SketchbookEffectSettings } | undefined,
	on: boolean,
	atLevel: boolean | undefined,
): boolean {
	const s = on ? post?.sketchbook : undefined;
	return !!s && atLevel === true && s.intensity > 0;
}

/**
 * Properties' notes with the SketchbookEffect said among the post effects,
 * as ssrNotes says an SSREffect: by its name where it is drawn, and as not
 * drawn yet under WebGL2.
 */
export function sketchbookNotes(
	notes: [string, string][],
	post: { sketchbook?: SketchbookEffectSettings } | undefined,
	own: boolean,
	backend: "WebGPU" | "WebGL2" | null,
): [string, string][] {
	if (!own || !post?.sketchbook || backend === null) return notes;
	const word = backend === "WebGPU" ? "Sketchbook" : "Sketchbook (not drawn yet)";
	const at = notes.findIndex(([name]) => name === "Post effects");
	if (at < 0) return [...notes, ["Post effects", word]];
	return notes.map((n, i) => (i === at ? [n[0], `${n[1]}, ${word}`] : n));
}

/**
 * The tablet's share: lines, paper and the edge fade over the frame's own
 * colour, with no wash passes and no hatching.
 */
export const SKETCHBOOK_LINES_ONLY: Partial<SketchbookSettings> = {
	hatching: 0,
	wash: 0,
	pigment: 0,
	bands: 0,
};

/** The frame a page is drawn from. */
export interface SketchbookFrame {
	/** The frame's view and projection as one matrix, columns first: depth reversed, 0 the far end. */
	viewProjection: ArrayLike<number>;
	eye: number[];
	/** Towards the sun. */
	sun: number[];
	/** The output's size in pixels, which is the colour's and the depth's too. */
	width: number;
	height: number;
	/**
	 * How far the camera is moving, from 0 (at rest) to 1. The lines' waver
	 * and the pen's lifts are read from the screen, so a line crossing it
	 * changes shape and breaks as it goes: moving, the hand is steadied (the
	 * waver and the lifts eased most of the way out, and a pencilled sky's
	 * strokes evened), and is its own again at rest. The paper stays where it is, as
	 * paper does, and the hatching is on the surfaces either way.
	 */
	moving?: number;
	/**
	 * How many 60ths of a second have gone by since the page before
	 * (paintTime.ts's paintSteps): what the lines kept from it are weighed by.
	 * Without, one.
	 */
	steps?: number;
	/**
	 * The sky's colour, linear: a Sky's images' mean, or the made sky's own
	 * colours'. What SkyStyle Wash makes its tone of; without, white.
	 */
	sky?: readonly number[];
	/**
	 * Where focus lines run to, and how far round it they stop short: x and y
	 * as shares of the width and the height from the top left, the radius in
	 * the view's half heights. The selection's, from `sketchbookFocus`;
	 * without, the middle of the screen.
	 */
	focus?: SketchbookFocus | null;
	/** The time in seconds, from any start: what a boil steps by (`sketchbookBoil`). Not read where nothing boils. */
	time?: number;
}

export interface SketchbookFocus {
	x: number;
	y: number;
	radius: number;
}

/** What focus lines run to with nothing picked: the middle, a little over half the height left clear round it. */
export const SKETCHBOOK_FOCUS_MIDDLE: SketchbookFocus = { x: 0.5, y: 0.5, radius: 0.55 };

/**
 * What focus lines run to for a selection: the middle of its boxes on the
 * screen, and round it as far as they reach and a little more left clear,
 * never less than a third of the view's half height nor more than all of
 * it. `boxes` are rows as the view's selection lines are drawn from
 * (`sketchbookKeptWgsl`); what the pointer is only over is not the selection.
 * Null with nothing picked in front of the camera.
 */
export function sketchbookFocus(
	boxes: Float32Array | null | undefined,
	viewProjection: ArrayLike<number>,
	width: number,
	height: number,
): SketchbookFocus | null {
	if (!boxes) return null;
	const m = viewProjection;
	const alpha = new Uint8Array(boxes.buffer, boxes.byteOffset, boxes.byteLength);
	let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
	for (let row = 0; row + SCENE_STRIDE <= boxes.length; row += SCENE_STRIDE) {
		if (alpha[(row + 12) * 4 + 3] < 253) continue;
		for (let corner = 0; corner < 8; corner++) {
			const local = [(corner & 1) - 0.5, ((corner >> 1) & 1) - 0.5, ((corner >> 2) & 1) - 0.5];
			const at = [0, 1, 2].map(
				(a) =>
					boxes[row + a] * local[0] +
					boxes[row + 3 + a] * local[1] +
					boxes[row + 6 + a] * local[2] +
					boxes[row + 9 + a],
			);
			const w = m[3] * at[0] + m[7] * at[1] + m[11] * at[2] + m[15];
			// Behind the camera: no place on the screen.
			if (w <= 1e-6) continue;
			const x = (m[0] * at[0] + m[4] * at[1] + m[8] * at[2] + m[12]) / w;
			const y = (m[1] * at[0] + m[5] * at[1] + m[9] * at[2] + m[13]) / w;
			left = Math.min(left, x);
			right = Math.max(right, x);
			low = Math.min(low, y);
			high = Math.max(high, y);
		}
	}
	if (left > right) return null;
	// What of it is on the screen, or its nearest edge where none is.
	const held = (v: number) => Math.min(1, Math.max(-1, v));
	[left, right, low, high] = [left, right, low, high].map(held);
	const aspect = width / Math.max(1, height);
	const reach = Math.max(((right - left) / 2) * aspect, (high - low) / 2);
	return {
		x: (left + right) / 4 + 0.5,
		y: 0.5 - (low + high) / 4,
		radius: Math.min(1, Math.max(1 / 3, reach * 1.15 + 0.12)),
	};
}

/** A colour of three whole numbers from 0 to 255 as one number a single float holds exactly. */
const packed = (c: number[]) => c[0] + c[1] * 256 + c[2] * 65536;

/** The uniform block's length in floats: see `Sketch` in SKETCHBOOK_COMMON. */
export const SKETCHBOOK_FLOATS = 164;

/**
 * How much of a line is the frame before's while the camera moves at full
 * speed (SketchbookFrame.moving), for a frame a 60th of a second after it
 * (SketchbookFrame.steps): about the last twelfth of a second's lines, each
 * read where its surface was then.
 */
export const SKETCHBOOK_TRAIL = 0.8;

/**
 * The sun's shadow maps as the view draws and reads them, for a page
 * hatched by light: the cascades, a layer each, as one view of them all;
 * the block its own shaders read them by (view.ts's cascadeBlock, of
 * SKETCHBOOK_SUN_BLOCK floats); and a sampler that compares, less or equal.
 * The page reads the place's own maps where it stands, so the light costs
 * no target and no pass: one lookup a pixel that is hatched.
 */
export interface SketchbookSunMaps {
	maps: GPUTextureView;
	block: GPUBuffer;
	compare: GPUSampler;
}

/** The floats in the sun maps' block: view.ts's CASCADE_BLOCK, said here so this module needs nothing of the view's. */
export const SKETCHBOOK_SUN_BLOCK = 84;

/**
 * A pixel's slot says what it is drawn by where that is not the page's own:
 * 0 none, the page's; 1 up to SKETCHBOOK_KEPT_SLOT, a look of its own (a
 * SketchbookMaterialProperties' settings, a SketchbookStyle's, or both
 * worked out together: see SketchbookSlotTable); and SKETCHBOOK_KEPT_SLOT
 * itself, left as the frame has it (Keep, or the SketchbookIgnore tag). So
 * thirty looks of their own are drawn, and any number of parts kept.
 *
 * The slots' target holds a slot as SKETCHBOOK_SLOT_STEP times it over 255,
 * in red, with alpha whole: where the view has several samples a pixel the
 * two resolve to their share of the pixel, and red over alpha is the slot
 * again, which eight apart survives the rounding of a quarter's share.
 */
export const SKETCHBOOK_SLOTS = 32;
export const SKETCHBOOK_KEPT_SLOT = SKETCHBOOK_SLOTS - 1;
export const SKETCHBOOK_SLOT_STEP = 8;
/** The floats a slot's settings take: see SKETCHBOOK_SLOT_WGSL. */
export const SKETCHBOOK_SLOT_FLOATS = 48;
const SLOT_FLOATS = SKETCHBOOK_SLOT_FLOATS;

/**
 * Where slot 0 says what some slot asks for that the page does not: no lines
 * (LineStyle None: see PAGE_SLOT), a LineDetail of its own (the edges are
 * found by the slots then: sketchbookEdgesWgsl), and to be hatched by light
 * (HatchBy Light: the sun's maps are bound).
 */
const ANY_UNLINED = 13;
const ANY_DETAILED = 14;
const ANY_BY_LIGHT = 15;
/** Where a slot's boil is, and where the rest it shares with the page begins: see `lookBlock`. */
const SLOT_BOIL = 23;
const SLOT_LOOK = 24;
/** Where slot 0 says that it or some slot is laid in oil: the page that lays it is drawn then. */
const ANY_OIL = 47;

/** The line controls' items as the shaders are told them: each its place here. */
export const SKETCHBOOK_LINE_FADES: readonly SketchbookLineFade[] = ["None", "Ends", "Centre"];
export const SKETCHBOOK_LINE_PRESSURES: readonly SketchbookLinePressure[] = [
	"Even",
	"Taper",
	"Swell",
];
export const SKETCHBOOK_BRUSH_TEXTURES: readonly SketchbookBrushTexture[] = [
	"Smooth",
	"Dry",
	"Wet",
];

/** How a line is drawn along its edge, worked out: see SketchbookSettings.lineExtent. */
export interface SketchbookLineControls {
	extent: number;
	fade: SketchbookLineFade;
	fadeLength: number;
	overshoot: number;
	pressure: SketchbookLinePressure;
	brush: SketchbookBrushTexture;
	/** The line style they are drawn in: a brush's texture is a brush's alone. */
	lineStyle: SketchbookLineStyle | "None";
}

/** The line controls a page draws by, a part's own (a level's settings) over the page's. */
export function sketchbookLineControls(
	settings: SketchbookSettings,
	own: SketchbookMaterialSettings = {},
): SketchbookLineControls {
	return {
		extent: Math.min(1, Math.max(0.05, own.lineExtent ?? settings.lineExtent)),
		fade: own.lineFade ?? settings.lineFade,
		fadeLength: Math.min(1, Math.max(0, own.lineFadeLength ?? settings.lineFadeLength)),
		overshoot: Math.min(24, Math.max(0, own.lineOvershoot ?? settings.lineOvershoot)),
		pressure: own.linePressure ?? settings.linePressure,
		brush: own.brushTexture ?? settings.brushTexture,
		lineStyle: own.lineStyle ?? settings.lineStyle,
	};
}

/**
 * Whether lines so drawn are the edges' own, whole: a page whose every part
 * draws so needs no stroke (sketchStrokes.ts). A brush's texture counts only
 * under LineStyle Brush, and lines of LineStyle None are none to stroke.
 */
export function sketchbookLinesWhole(c: SketchbookLineControls): boolean {
	return (
		c.lineStyle === "None" ||
		(c.extent >= 1 &&
			c.fade === "None" &&
			c.overshoot <= 0 &&
			c.pressure === "Even" &&
			(c.brush === "Smooth" || c.lineStyle !== "Brush"))
	);
}

/** A slot's line controls, as its last eight floats: see `Slot` in the page's shader. */
function linesBlock(c: SketchbookLineControls): number[] {
	return [
		c.extent,
		Math.max(0, SKETCHBOOK_LINE_FADES.indexOf(c.fade)),
		c.fadeLength,
		c.overshoot,
		Math.max(0, SKETCHBOOK_LINE_PRESSURES.indexOf(c.pressure)),
		c.lineStyle === "Brush" ? Math.max(0, SKETCHBOOK_BRUSH_TEXTURES.indexOf(c.brush)) : 0,
		sketchbookLinesWhole(c) ? 0 : 1,
		0,
	];
}

/** How much of a layer its transparency leaves, 0 to 1. */
const laidBy = (transparency: number) => 1 - Math.min(1, Math.max(0, transparency));

/**
 * What a look has of the effect's other settings, worked out whole over the
 * page's, as a slot's last twenty-four floats: a slot that says nothing of one
 * holds the page's own number, to the bit, so nothing in the shader asks
 * whose it is. How much of the picture is the page, and of the hatching, the
 * colour and the lines how much is laid; the hatching's strength, whether it
 * is by light, LineInk and the aerial perspective; the spot blacks' ink and
 * share; the palette, as the page's uniforms have it (`paletteBlock`); what
 * LineDetail makes of the edges; and oil's strokes.
 */
function lookBlock(settings: SketchbookSettings, own: SketchbookMaterialSettings): number[] {
	const unit = (v: number) => Math.min(1, Math.max(0, v));
	const s = {
		...settings,
		palette: own.palette ?? settings.palette,
		duotoneDark: [...(own.duotoneDark ?? settings.duotoneDark)],
		duotoneLight: [...(own.duotoneLight ?? settings.duotoneLight)],
		lineDetail: own.lineDetail ?? settings.lineDetail,
	};
	const shading = laidBy(own.shadingTransparency ?? s.shadingTransparency);
	const detail = sketchbookLineDetail(s);
	return [
		own.intensity === undefined ? s.intensity : unit(own.intensity),
		shading,
		laidBy(own.colorTransparency ?? s.colorTransparency),
		laidBy(own.outlinesTransparency ?? s.outlinesTransparency),
		shading <= 0 ? 0 : s.hatching,
		(own.hatchBy ?? s.hatchBy) === "Light" ? 1 : 0,
		Math.max(0, SKETCHBOOK_LINE_INKS.indexOf(own.lineInk ?? s.lineInk)),
		unit(own.aerialPerspective ?? s.aerialPerspective),
		...(own.spotColor ?? s.spotColor).slice(0, 3),
		unit(own.spotBlacks ?? s.spotBlacks),
		...paletteBlock(s),
		detail.creases,
		detail.colorEdges,
		detail.bend,
		detail.folds,
		Math.max(1, own.strokeSize ?? s.strokeSize),
		unit(own.strokeFlow ?? s.strokeFlow),
		unit(own.impasto ?? s.impasto),
		0,
	];
}

/**
 * A palette as the page is told it: its place in its list (0 the page's own
 * colours), its two colours, each three bytes in one number, and the
 * luminance it reads as bare paper: the paper's as it is set, so a darker
 * type of paper is a darker sheet in the palette's colours too. A cyanotype's
 * paper is its blue whatever the type, so its measure is the type's own.
 */
function paletteBlock(s: SketchbookSettings): [number, number, number, number] {
	const colours = sketchbookPalette(s);
	if (!colours) return [0, 0, 0, 0];
	const luminance = (c: number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
	const tint = (SKETCHBOOK_PAPERS[s.paperType] ?? SKETCHBOOK_PAPERS.Sketchbook).tint;
	const bare = luminance(
		s.palette === "Cyanotype"
			? s.paperColor.map((c, k) => Math.fround(Math.min(1, c * tint[k])))
			: s.paperColor,
	);
	return [
		SKETCHBOOK_PALETTES.indexOf(s.palette),
		packed(colours.dark),
		packed(colours.light),
		Math.max(bare, 0.05),
	];
}

/** What Wash makes of the hand's other shares, each as the defaults have them at the default Wash. */
function washHand(wash: number): { lift: number; bands: number; pigment: number } {
	const d = SKETCHBOOK_DEFAULTS;
	const hand = wash / d.wash;
	return {
		lift: Math.min(1, d.lift * hand),
		bands: Math.min(1, d.bands * hand),
		pigment: Math.min(1, d.pigment * hand),
	};
}

/**
 * The slots a page's parts are drawn by: each part's look worked out from
 * its own SketchbookStyle overrides (`sets`, the scene's SketchStyles read
 * by lighting.ts's sketchbookStyleOf, a part's and its Models' already one
 * set), then its material's SketchbookMaterialProperties, then the page's
 * own settings, setting by setting, the most specific first; each distinct
 * look given a slot once, as it is first asked for.
 *
 * A part whose look is the page's is slot 0. One kept (Keep at the most
 * specific level that says, or the SketchbookIgnore tag where its set says
 * nothing of Keep) is SKETCHBOOK_KEPT_SLOT; Paint at a level nearer it than
 * the tag or its material's Keep paints it. Past thirty looks a part is
 * drawn as the page and counted in `over`.
 *
 * A slot holds what of the page it changes (the ink, the line style, the
 * hatching, the shading, the wash, each marked its own or the page's), and
 * its line controls and the effect's other settings worked out whole
 * (`lookBlock`); slot 0's are the page's, whose line controls the strokes
 * read for a part with no slot.
 */
export class SketchbookSlotTable {
	/** The slots' settings as the shaders are told them. */
	readonly block = new Float32Array(SKETCHBOOK_SLOTS * SLOT_FLOATS);
	/** Looks refused a slot, past the thirtieth. */
	over = 0;
	/** Slots handed out, the page's and the kept one not counted. */
	looks = 0;
	/** The most any look boils, its own or the page's: whether the view steps a boil at all. */
	boil: number;
	private readonly materials = new Map<number, SketchbookMaterialSettings>();
	private readonly seen = new Map<number, number>();
	private readonly keys = new Map<string, number>();
	private readonly overKeys = new Set<string>();

	constructor(
		private readonly settings: SketchbookSettings,
		private readonly sets: readonly SketchbookMaterialSettings[] = [],
	) {
		for (const m of settings.materials ?? [])
			if (m.row >= 0 && m.row <= 255 && !this.materials.has(m.row)) this.materials.set(m.row, m);
		const page = sketchbookLineControls(settings);
		this.block.set([0, 0, 0, 0, -1, -1, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, ...linesBlock(page)], 0);
		this.boil = Math.min(1, Math.max(0, settings.boil));
		this.block[SLOT_BOIL] = this.boil;
		this.block.set(lookBlock(settings, {}), SLOT_LOOK);
		this.block[ANY_OIL] = settings.shadingStyle === "Oil" ? 1 : 0;
		// The kept slot: nothing of it is read but that it is kept.
		this.block[SKETCHBOOK_KEPT_SLOT * SLOT_FLOATS + 7] = 1;
	}

	/** Whether the page itself draws strokes: every part without a slot of its own does. */
	get pageStrokes(): boolean {
		return this.block[22] > 0.5;
	}

	/** Whether a slot's parts draw strokes. */
	strokes(slot: number): boolean {
		return slot !== SKETCHBOOK_KEPT_SLOT && this.block[slot * SLOT_FLOATS + 22] > 0.5;
	}

	/**
	 * A part's slot: by its set (-1 for none), its material's row, and
	 * whether the SketchbookIgnore tag leaves it alone.
	 */
	slotFor(set: number, materialRow: number, tagged = false): number {
		const key = ((set + 1) * 256 + (materialRow & 255)) * 2 + (tagged ? 1 : 0);
		let slot = this.seen.get(key);
		if (slot === undefined) {
			slot = this.resolve(this.sets[set], this.materials.get(materialRow & 255), tagged);
			this.seen.set(key, slot);
		}
		return slot;
	}

	private resolve(
		own: SketchbookMaterialSettings | undefined,
		material: SketchbookMaterialSettings | undefined,
		tagged: boolean,
	): number {
		const merged: SketchbookMaterialSettings = { ...material };
		for (const [name, value] of Object.entries(own ?? {}))
			if (value !== undefined) (merged as Record<string, unknown>)[name] = value;
		const kept = own?.keep ?? (tagged ? true : merged.keep);
		if (kept === true) return SKETCHBOOK_KEPT_SLOT;
		const m = merged;
		const out = new Array<number>(SLOT_FLOATS).fill(0);
		if (m.lineColor) out.splice(0, 4, ...m.lineColor.slice(0, 3), 1);
		const hatch = m.hatchStyle ? SKETCHBOOK_HATCH_STYLES.indexOf(m.hatchStyle) : -1;
		const shading = m.shadingStyle ? SKETCHBOOK_SHADING_STYLES.indexOf(m.shadingStyle) : -1;
		out.splice(4, 4, hatch, shading, m.wash === undefined ? 0 : 1, 0);
		if (m.wash !== undefined) {
			const wash = Math.min(1, Math.max(0, m.wash));
			const hand = washHand(wash);
			out.splice(8, 4, wash, hand.bands, hand.pigment, hand.lift);
		}
		out[12] = !m.lineStyle
			? -1
			: m.lineStyle === "None"
				? SKETCHBOOK_NO_LINES
				: SKETCHBOOK_LINE_STYLES.indexOf(m.lineStyle);
		out.splice(16, 8, ...linesBlock(sketchbookLineControls(this.settings, m)));
		const boil = Math.min(1, Math.max(0, m.boil ?? this.settings.boil));
		out[SLOT_BOIL] = boil;
		out.splice(SLOT_LOOK, SLOT_FLOATS - SLOT_LOOK, ...lookBlock(this.settings, m));
		// The page's own look: no slot.
		let page = true;
		for (let k = 0; k < SLOT_FLOATS && page; k++)
			page =
				(k >= ANY_UNLINED && k <= ANY_BY_LIGHT) ||
				k === ANY_OIL ||
				Math.fround(out[k]) === this.block[k];
		if (page) return 0;
		const key = out.join(",");
		const known = this.keys.get(key);
		if (known !== undefined) return known;
		const next = this.looks + 1;
		if (next >= SKETCHBOOK_KEPT_SLOT) {
			if (!this.overKeys.has(key)) {
				this.overKeys.add(key);
				this.over++;
			}
			return 0;
		}
		this.block.set(out, next * SLOT_FLOATS);
		if (m.lineStyle === "None") this.block[ANY_UNLINED] = 1;
		if (m.lineDetail !== undefined) this.block[ANY_DETAILED] = 1;
		if (m.hatchBy === "Light") this.block[ANY_BY_LIGHT] = 1;
		if (m.shadingStyle === "Oil") this.block[ANY_OIL] = 1;
		this.boil = Math.max(this.boil, boil);
		this.keys.set(key, next);
		this.looks = next;
		return next;
	}
}

/**
 * The materials' slots alone, with no part's own style: each material's by
 * its row (`byRow`, 0 for one drawn as the page), the slots' settings as
 * the page's shader is told them (`block`), and whether any material has a
 * slot at all. In the order the materials are given; materials alike share one.
 */
export function sketchbookSlots(settings: SketchbookSettings): {
	byRow: Uint8Array;
	block: Float32Array;
	any: boolean;
} {
	const table = new SketchbookSlotTable(settings);
	const byRow = new Uint8Array(256);
	let any = false;
	for (const m of settings.materials ?? []) {
		if (m.row < 0 || m.row > 255) continue;
		byRow[m.row] = table.slotFor(-1, m.row);
		any ||= byRow[m.row] !== 0;
	}
	return { byRow, block: table.block, any };
}

/** The slots with what is laid in oil laid in gouache: what is drawn while oil's page is made. */
function withoutOil(block: Float32Array): Float32Array {
	const out = Float32Array.from(block);
	const [oil, gouache] = [
		SKETCHBOOK_SHADING_STYLES.indexOf("Oil"),
		SKETCHBOOK_SHADING_STYLES.indexOf("Gouache"),
	];
	for (let at = 5; at < out.length; at += SLOT_FLOATS) if (out[at] === oil) out[at] = gouache;
	return out;
}

/** Neon's glow as the page's bloom reads it: see SketchbookExtras.glow. */
export interface SketchbookGlow {
	/** What the two blurs' sum is multiplied by, as the view's composite lays it. */
	gain: number;
	/** The pixels the blurs hold a glow in, from one corner to past the other: outside it they hold nothing to read. */
	rect: readonly [number, number, number, number];
}

/**
 * What a LineDetail makes of the creases: how strongly a fold and a change
 * of colour are drawn; how sharp a fold must be to be drawn at all, beside
 * what the settings have (`bend` multiplies the edges' thresholds); and how
 * far a fold seen nearly edge-on is drawn whole, as a silhouette (`folds`).
 * A half leaves all four as they are.
 */
export function sketchbookLineDetail(settings: SketchbookSettings): {
	creases: number;
	colorEdges: number;
	bend: number;
	folds: number;
} {
	const detail = Math.min(1, Math.max(0, settings.lineDetail));
	if (detail <= 0.5) {
		const share = detail * 2;
		return {
			creases: settings.creases * share,
			colorEdges: settings.colorEdges * share,
			bend: 1 + (1 - share) * 1.5,
			folds: share,
		};
	}
	const more = (detail - 0.5) * 2;
	return {
		creases: settings.creases + (1 - settings.creases) * more,
		colorEdges: settings.colorEdges * (1 + more),
		bend: 1 - 0.2 * more,
		folds: 1,
	};
}

/** A 4x4 matrix inverted, in doubles: the frame's own is kept in singles, too coarse to take lines from. */
function inverse(m: ArrayLike<number>): Float64Array | null {
	const a = Float64Array.from(m as ArrayLike<number>);
	const out = new Float64Array(16);
	const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
	const b00 = a00 * a11 - a01 * a10;
	const b01 = a00 * a12 - a02 * a10;
	const b02 = a00 * a13 - a03 * a10;
	const b03 = a01 * a12 - a02 * a11;
	const b04 = a01 * a13 - a03 * a11;
	const b05 = a02 * a13 - a03 * a12;
	const b06 = a20 * a31 - a21 * a30;
	const b07 = a20 * a32 - a22 * a30;
	const b08 = a20 * a33 - a23 * a30;
	const b09 = a21 * a32 - a22 * a31;
	const b10 = a21 * a33 - a23 * a31;
	const b11 = a22 * a33 - a23 * a32;
	const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
	if (!det) return null;
	const s = 1 / det;
	out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * s;
	out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * s;
	out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * s;
	out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * s;
	out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * s;
	out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * s;
	out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * s;
	out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * s;
	out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * s;
	out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * s;
	out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * s;
	out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * s;
	out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * s;
	out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * s;
	out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * s;
	out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * s;
	return out;
}

/** Where a point of the screen at a depth is in the place: x and y from -1 to 1, y up. */
function unproject(inv: Float64Array, x: number, y: number, depth: number): number[] {
	const at = [0, 1, 2, 3].map(
		(r) => inv[r] * x + inv[4 + r] * y + inv[8 + r] * depth + inv[12 + r],
	);
	return [at[0] / at[3], at[1] / at[3], at[2] / at[3]];
}

/**
 * What the shaders are told of a frame and its settings. Besides the settings
 * it carries what the lines need of the projection, worked out here once in
 * doubles: how a depth becomes one over the distance along the view (which a
 * flat surface holds in a straight line across the screen, however it leans,
 * so its second difference is zero on a floor seen edge-on), and the angle a
 * pixel covers, so a crease is the same crease at any size of view.
 */
export function sketchbookUniforms(
	settings: SketchbookSettings,
	frame: SketchbookFrame,
	/**
	 * What is made of the selection, where there is one: 0 nothing, 1 it
	 * alone is painted, 2 it is left as the frame has it, 3 it alone is left
	 * a drawing.
	 */
	keeping: SketchbookKeeping = 0,
	/** The edge fade is from the selection: there is one, and its spread is drawn. */
	spreading = false,
	/** Neon's glow, where the page is handed it: without, no bloom is painted. */
	glow?: SketchbookGlow | null,
	/** The sun's shadow maps are given: a page hatched by light reads them. */
	shadowed = false,
): Float32Array {
	const out = new Float32Array(SKETCHBOOK_FLOATS);
	const inv = inverse(frame.viewProjection);
	if (!inv) return out;
	out.set(inv, 0);
	const far = unproject(inv, 0, 0, 0.25);
	const near = unproject(inv, 0, 0, 0.75);
	const along = (p: number[]) => Math.hypot(...p.map((v, a) => v - frame.eye[a]));
	// One over the distance is a line in depth: through two depths of the middle ray.
	const slope = (1 / along(near) - 1 / along(far)) / 0.5;
	const base = 1 / along(far) - slope * 0.25;
	const up = unproject(inv, 0, 2 / frame.height, 0.75);
	const pixel = Math.hypot(...up.map((v, a) => v - near[a])) / along(near);
	// A view 1080 high is the one the widths and spacings are given for.
	const scale = frame.height / 1080;
	const s = settings;
	const detail = sketchbookLineDetail(s);
	// A paper not in the list is the sketchbook's: a setting is one of them, a test's may not be.
	const paper = SKETCHBOOK_PAPERS[s.paperType] ?? SKETCHBOOK_PAPERS.Sketchbook;
	out.set([...frame.eye, pixel], 16);
	out.set([...frame.sun, s.hatchByLight], 20);
	out.set([frame.width, frame.height, slope, base], 24);
	// The paper's own colour under its tone, and its own share of tooth:
	// told as the one colour and the one tooth, so lines and hatching skip
	// over a rough paper more with nothing said to them.
	out.set(
		[...s.paperColor.map((c, k) => Math.min(1, c * paper.tint[k])), s.paperTexture * paper.tooth],
		28,
	);
	out.set([...s.lineColor, s.lineTint], 32);
	out.set([s.lineWidth, s.lineWobble, detail.creases, detail.colorEdges], 36);
	out.set([s.wash, s.saturation, s.pigment, s.lift], 40);
	// Never under five and a half of the view's own pixels: in a small view
	// strokes closer than that are a grey, not strokes.
	out.set([s.hatching, Math.max(s.hatchSpacing, 5.5 / scale), s.bands, s.lineReach], 44);
	out.set([s.edgeFade, s.distanceFade, keeping, scale], 48);
	out.set(
		[
			Math.max(0, SKETCHBOOK_HATCH_STYLES.indexOf(s.hatchStyle)),
			Math.max(0, SKETCHBOOK_SHADING_STYLES.indexOf(s.shadingStyle)),
			s.intensity,
			Math.min(1, Math.max(0, frame.moving ?? 0)) * s.steadyHand,
		],
		52,
	);
	out.set(Array.from(frame.viewProjection).slice(0, 16), 56);
	out.set(
		[
			paper.granulation,
			paper.heighten,
			paper.dull,
			Math.max(0, SKETCHBOOK_EDGE_STYLES.indexOf(s.edgeStyle)),
		],
		72,
	);
	out.set(
		[
			Math.max(0, SKETCHBOOK_LINE_STYLES.indexOf(s.lineStyle)),
			detail.bend,
			Math.min(1, Math.max(0, s.thinParts)),
			detail.folds,
		],
		76,
	);
	// The layers, each told as how much of it is laid. Hatching wholly left
	// out is told as none, so its strokes are not worked out to be thrown
	// away; and a line takes less of the colour under it as that colour
	// goes, or a drawing with no colour would have coloured lines.
	const laid = laidBy;
	const fade = sketchbookEdgeFade(s.edgeFade);
	if (laid(s.shadingTransparency) <= 0) out[44] = 0;
	out[35] *= laid(s.colorTransparency);
	out[48] = fade.border;
	out.set(
		[
			laid(s.outlinesTransparency),
			laid(s.shadingTransparency),
			laid(s.colorTransparency),
			fade.push,
		],
		80,
	);
	// From the selection only with one to fade from: without, the first shape.
	// Its last number is a shape's own: Splash's seed, Horizon's line.
	const shape = SKETCHBOOK_EDGE_FADE_SHAPES.indexOf(s.edgeFadeShape);
	const looking = near.map((v, a) => v - frame.eye[a]);
	out.set(
		[
			s.edgeFadeShape === "Selection" && !spreading ? 0 : Math.max(0, shape),
			Math.max(0, s.focusDistance),
			s.focusDistance > 0 ? Math.max(0, s.inFocusRadius) : 0,
			s.edgeFadeShape === "Splash"
				? Math.min(1, Math.max(0, s.seed ?? 0))
				: s.edgeFadeShape === "Horizon"
					? sketchbookHorizon(frame.viewProjection, looking)
					: 0,
		],
		84,
	);
	const within = (v: number) => Math.min(1, Math.max(0, v));
	const [palette, paletteDark, paletteLight, bare] = paletteBlock(s);
	out.set([palette, paletteDark, paletteLight], 88);
	out[91] = within(s.spotBlacks);
	// Where the focus lines run to, x and y each twelve bits of one number,
	// from half a screen before the screen to half a screen past it: in 4094
	// steps, so the middle of the screen is one of them.
	const lines = within(s.focusLines);
	const focus = frame.focus ?? SKETCHBOOK_FOCUS_MIDDLE;
	const twelve = (v: number) => Math.round(within((v + 0.5) / 2) * 4094);
	out.set(
		[
			lines,
			lines > 0 ? twelve(focus.x) * 4096 + twelve(focus.y) : 0,
			lines > 0 ? focus.radius : 0,
			bare,
		],
		92,
	);
	// What shade is hatched by: by light, and with the sun's maps
	// only where it is by light: by tone the page reads none of them.
	const byLight = s.hatchBy === "Light";
	const boil = sketchbookBoil(s, frame.time ?? 0);
	out.set(
		[
			byLight ? 1 : 0,
			byLight && shadowed ? 1 : 0,
			Math.min(1, Math.max(0, s.aerialPerspective)),
			1 / sketchbookAerialReach(s),
		],
		96,
	);
	out.set(
		[
			Math.min(1, Math.max(0, s.boil)),
			...boil.shift,
			s.boil > 0 ? Math.min(1, Math.max(0, s.boilHatching)) : 0,
		],
		100,
	);
	// The paper's age and its fold; then the bloom, told as none where there is no glow to read.
	const unit = (v: number) => Math.min(1, Math.max(0, v || 0));
	const bloom = glow && glow.gain > 0 ? unit(s.neonBloom) : 0;
	out.set([unit(s.age), s.fold ? 1 : 0, bloom, bloom > 0 && glow ? glow.gain : 0], 104);
	if (bloom > 0 && glow) out.set(glow.rect, 108);
	// The sky's style, and for a wash its tone as the frame's colours are: the display's.
	const skyStyle = Math.max(0, SKETCHBOOK_SKY_STYLES.indexOf(s.skyStyle));
	if (skyStyle > 0) {
		const tone = sketchbookSkyTone(s.paperColor, frame.sky ?? [1, 1, 1]);
		out.set([...tone.map((c) => within(c) ** (1 / 2.2)), skyStyle], 112);
	}
	// A focus that is a ball: its middle, FocusDistance along the view's
	// middle ray; and 1 to say it is one. Nothing for a band or no focus.
	if (s.focusDistance > 0 && s.focusShape !== "Band") {
		const ahead = Math.hypot(...looking) || 1;
		out.set([...frame.eye.map((v, a) => v + (looking[a] / ahead) * s.focusDistance), 1], 136);
	}
	// How a painted region meets a drawing: nothing told where each border is as it was.
	const joining = Math.max(0, SKETCHBOOK_TRANSITION_STYLES.indexOf(s.transitionStyle));
	if (joining > 0)
		out.set(
			[joining, Math.min(1, Math.max(0, s.transitionWidth)), sketchbookHaloed(s, keeping) ? 1 : 0],
			140,
		);
	// The spot blacks' own ink, and what the lines and hatching are inked in.
	out.set([...s.spotColor.slice(0, 3), Math.max(0, SKETCHBOOK_LINE_INKS.indexOf(s.lineInk))], 144);
	// How far the edge fade's border has grown: see sketchbookEdgeFade.
	out[148] = fade.grow;
	// The painter's light, which oil alone lays, and which way oil's strokes
	// lie and how far they taper; and the sun's maps there for the light.
	// Nothing told where it is none.
	const painterly = within(s.painterlyLight);
	if (painterly > 0) {
		out.set([...s.shadowTint.slice(0, 3).map(within), painterly], 152);
		out.set(s.lightTint.slice(0, 3).map(within), 156);
		out.set(s.bandTint.slice(0, 3).map(within), 160);
		if (shadowed) out[97] = 1;
	}
	out[159] = s.strokeAlong === "Slope" ? 1 : 0;
	out[163] = within(s.strokeTaper);
	return out;
}

/**
 * What a page's slots ask of its uniforms beyond its own settings, told to
 * its block: where this step's drawing reads its waver for a boil of 1, and
 * the hatching's share, for looks with a Boil of their own; how much a line
 * takes the colour under it, for looks with less or more of that colour; and
 * that the sun's maps are there, for looks hatched by light on a page by tone. The
 * page's own numbers are left as they are.
 */
export function sketchbookSlotsTold(
	out: Float32Array,
	block: Float32Array,
	settings: SketchbookSettings,
	time: number,
	shadowed: boolean,
): Float32Array {
	out.set([...sketchbookBoil({ ...settings, boil: 1 }, time).shift, settings.boilHatching], 149);
	out[133] = settings.lineTint;
	if (shadowed && block[ANY_BY_LIGHT] > 0.5) out[97] = 1;
	return out;
}

/** Whether a page reads the sun's shadow maps: it is hatched by light, or some look of its slots is. */
const readsSun = (settings: SketchbookSettings, block: Float32Array | null) =>
	settings.hatchBy === "Light" ||
	(block !== null && block[ANY_BY_LIGHT] > 0.5) ||
	(settings.painterlyLight > 0 && block !== null && block[ANY_OIL] > 0.5);

/**
 * Where the horizon crosses the screen's middle for a view looking along
 * `looking`: as a share of the height from the top, what EdgeFadeShape
 * Horizon holds its band about. The horizon is where the level ways the
 * camera looks lie on the screen, so it is the level way ahead's point at
 * infinity. Looking straight down (or up), nothing level is ahead: far above
 * the screen (or below), as a camera pitched toward it has it. Held within
 * four screens of the middle.
 */
export function sketchbookHorizon(viewProjection: ArrayLike<number>, looking: number[]): number {
	const m = viewProjection;
	const level = Math.hypot(looking[0], looking[2]);
	const away = looking[1] < 0 ? -4 : 5;
	if (level < 1e-6 * Math.hypot(...looking)) return away;
	const [x, z] = [looking[0] / level, looking[2] / level];
	const w = m[3] * x + m[11] * z;
	if (w <= 1e-9) return away;
	const y = (m[1] * x + m[9] * z) / w;
	return Math.min(5, Math.max(-4, 0.5 - y / 2));
}

/**
 * The frame before's lines told to a uniform block, where the edges read
 * them (`SketchbookPasses` keeps them while the camera moves): the view and
 * projection it was drawn with, and how much of a line is its. Nothing at rest.
 */
export function sketchbookTrail(
	block: Float32Array,
	trail: { viewProjection: ArrayLike<number>; weight: number } | null,
): Float32Array {
	if (trail && trail.weight > 0) {
		block.set(Array.from(trail.viewProjection).slice(0, 16), 116);
		block[132] = Math.min(1, trail.weight);
	}
	return block;
}

/** The rows of the selection's spread: see `sketchbookSpreadWgsl`. */
export const SKETCHBOOK_SPREAD_ROWS = 64;

/**
 * How far from the selection an edge fade from it reaches before its push,
 * in the view's half heights: the border lies a little short of this at
 * EdgeFade's default.
 */
export const SKETCHBOOK_SPREAD_REACH = 1;

/** The spread's size for an output's: SKETCHBOOK_SPREAD_ROWS high, its texels square. */
export function sketchbookSpreadSize(width: number, height: number): [number, number] {
	const across = Math.round((SKETCHBOOK_SPREAD_ROWS * width) / Math.max(1, height));
	return [Math.max(1, across), SKETCHBOOK_SPREAD_ROWS];
}

/** One of a paper texture's sides, in texels: see `sketchbookPaper`. */
export const SKETCHBOOK_PAPER_SIZE = 512;

/** A whole-number lattice point's value from 0 to 1, the same for the same point and seed. */
function latticeValue(x: number, y: number, seed: number): number {
	let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1, one feature a unit, that repeats every `px` by `py` units. */
function tiledNoise(x: number, y: number, px: number, py: number, seed: number): number {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const fx = x - xi;
	const fy = y - yi;
	const ux = fx * fx * (3 - 2 * fx);
	const uy = fy * fy * (3 - 2 * fy);
	const at = (a: number, b: number) =>
		latticeValue(((a % px) + px) % px, ((b % py) + py) % py, seed);
	const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * ux;
	const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * ux;
	return top + (bottom - top) * uy;
}

/**
 * A paper's height at a texel, from 0 to 1 and about the middle: what its
 * type is to the eye. Sketchbook: a tooth of a few texels, long fibres, and
 * fine grain. ColdPress: the felt's mark, hollows five or so texels across
 * with flat tops between, on a slow swell. HotPress: the sketchbook's grain
 * pressed nearly flat. Toned: a wrapping paper's long fibres both ways, and
 * a fleck here and there. Newsprint: grain and short fibres, hardly a tooth.
 * Canvas: threads over and under each other, eight texels to a pair, each a
 * little thicker here and thinner there, the primer filling between.
 */
function paperHeight(type: SketchbookPaperType, x: number, y: number): number {
	const n = SKETCHBOOK_PAPER_SIZE;
	const u = (x + 0.5) / n;
	const v = (y + 0.5) / n;
	const noise = (across: number, down: number, seed: number) =>
		tiledNoise(u * across, v * down, across, down, seed);
	if (type === "ColdPress") {
		// Read a little off its place by a slower noise, or the hollows lie
		// in the rows and columns the noise is made on.
		const offX = noise(53, 53, 15) * 1.7;
		const offY = noise(53, 53, 16) * 1.7;
		const hollows =
			tiledNoise(u * 83 + offX, v * 83 + offY, 83, 83, 11) * 0.5 +
			tiledNoise(u * 191 + offY, v * 191 + offX, 191, 191, 12) * 0.22 +
			noise(29, 29, 13) * 0.28;
		// Steepened about the middle: tops and hollows, less between.
		const felt = 0.5 + (hollows - 0.5) * 1.7;
		return Math.min(1, Math.max(0, felt)) * 0.94 + (latticeValue(x, y, 14) - 0.5) * 0.06 + 0.03;
	}
	if (type === "HotPress") {
		const fine = noise(461, 461, 2) * 0.6 + noise(215, 215, 1) * 0.4;
		return 0.5 + (fine - 0.5) * 0.45 + (latticeValue(x, y, 5) - 0.5) * 0.05;
	}
	if (type === "Toned") {
		const laid = noise(23, 340, 21) * 0.22 + noise(301, 41, 22) * 0.1;
		const body = noise(215, 215, 1) * 0.42 + noise(461, 461, 2) * 0.26;
		const fleck = latticeValue(x >> 1, y, 23);
		return laid + body + (fleck > 0.985 ? 0.3 : fleck < 0.012 ? -0.3 : 0);
	}
	if (type === "Newsprint") {
		const fibres = noise(149, 419, 31) * 0.3 + noise(419, 167, 32) * 0.2;
		return fibres + noise(461, 461, 2) * 0.22 + latticeValue(x, y, 33) * 0.28;
	}
	if (type === "Canvas") {
		// A thread is up where the one across it is down, turn about.
		const [across, down] = [
			x / 4 + (noise(31, 31, 41) - 0.5) * 0.9,
			y / 4 + (noise(31, 31, 42) - 0.5) * 0.9,
		];
		const over = (at: number, along: number) =>
			Math.sin(at * Math.PI) ** 2 * (0.5 + 0.5 * Math.cos(along * Math.PI));
		const weave = Math.max(over(across, down), over(down, across + 1));
		const thread = noise(128, 9, 43) * 0.5 + noise(9, 128, 44) * 0.5;
		return 0.2 + weave * 0.4 + (thread - 0.5) * 0.44 + noise(461, 461, 2) * 0.2;
	}
	const tooth = noise(215, 215, 1) * 0.55 + noise(461, 461, 2) * 0.3;
	const fibre =
		tiledNoise(u * 31 + tiledNoise(u * 10, v * 10, 10, 10, 3) * 2, v * 282, 31, 282, 4) * 0.15;
	const grain = (latticeValue(x, y, 5) - 0.5) * 0.12;
	return tooth + fibre + grain;
}

/**
 * A paper, made once: SKETCHBOOK_PAPER_SIZE texels a side of red, green,
 * blue and alpha, repeating at every edge. Red is the paper's height, each
 * type's its own (`paperHeight`). Green is a slow cloud of three sizes,
 * sixteen of its largest to a side, read much enlarged for what is uneven
 * across a page. Blue and alpha are two plain noises, sixty-four features
 * to a side, for where a line strays and where a pen lifts; the three are
 * the same on every paper, so a page of one type is a page of another with
 * the paper changed under it. Roswaal's own, from arithmetic alone: no file.
 *
 * `into`, `from` and `to`: rows `from` up to `to` alone, written into a paper
 * begun before, for `sketchbookPaperLater` to make it a part at a time.
 */
export function sketchbookPaper(
	type: SketchbookPaperType = "Sketchbook",
	into?: Uint8Array,
	from = 0,
	to = SKETCHBOOK_PAPER_SIZE,
): Uint8Array {
	const n = SKETCHBOOK_PAPER_SIZE;
	const out = into ?? new Uint8Array(n * n * 4);
	const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
	for (let y = from; y < to; y++)
		for (let x = 0; x < n; x++) {
			const u = (x + 0.5) / n;
			const v = (y + 0.5) / n;
			const cloud =
				tiledNoise(u * 16, v * 16, 16, 16, 6) * 0.5 +
				tiledNoise(u * 32, v * 32, 32, 32, 7) * 0.3 +
				tiledNoise(u * 64, v * 64, 64, 64, 8) * 0.2;
			out.set(
				[
					byte(paperHeight(type, x, y)),
					byte(cloud),
					byte(tiledNoise(u * 64, v * 64, 64, 64, 9)),
					byte(tiledNoise(u * 64, v * 64, 64, 64, 10)),
				],
				(y * n + x) * 4,
			);
		}
	return out;
}

/** How many of the paper's rows `sketchbookPaperLater` makes at a time: a few milliseconds' work. */
const PAPER_ROWS_A_TURN = 24;

/**
 * The paper, made a few rows at a time with the page's other work let in
 * between: made at once it held a desktop's page for about 80 ms, a frame
 * dropped five times over, the first time an effect was drawn.
 */
export async function sketchbookPaperLater(
	type: SketchbookPaperType = "Sketchbook",
): Promise<Uint8Array> {
	const out = new Uint8Array(SKETCHBOOK_PAPER_SIZE * SKETCHBOOK_PAPER_SIZE * 4);
	for (let from = 0; from < SKETCHBOOK_PAPER_SIZE; from += PAPER_ROWS_A_TURN) {
		sketchbookPaper(type, out, from, Math.min(SKETCHBOOK_PAPER_SIZE, from + PAPER_ROWS_A_TURN));
		await new Promise((done) => setTimeout(done, 0));
	}
	return out;
}

/** One of the bleed texture's sides, in texels: see `sketchbookBleed`. */
export const SKETCHBOOK_BLEED_SIZE = 512;

/** The edge styles that read the bleed texture: Bleed's fringe, and the seeps under Taped's tape. */
export const SKETCHBOOK_BLEEDING: readonly SketchbookEdgeStyle[] = ["Bleed", "Taped"];

/**
 * Where a wash wicks into damp paper, made once as the paper is: one byte a
 * texel, SKETCHBOOK_BLEED_SIZE a side, repeating at every edge. High along
 * a network of thin winding channels, three sizes of them, each the line
 * where a smooth noise crosses its middle (so a channel forks where two
 * meet), the whole bent by a slower noise so no channel runs straight. Read
 * against a level that rises with the distance past a wash's edge, the
 * strongest channels reach furthest and taper as they go: the branching
 * fringe a wash leaves on wet paper. Roswaal's own, from arithmetic alone.
 *
 * `into`, `from` and `to`: rows `from` up to `to` alone, as `sketchbookPaper`.
 */
export function sketchbookBleed(
	into?: Uint8Array,
	from = 0,
	to = SKETCHBOOK_BLEED_SIZE,
): Uint8Array {
	const n = SKETCHBOOK_BLEED_SIZE;
	const out = into ?? new Uint8Array(n * n);
	const ridge = (x: number, y: number, period: number, seed: number) =>
		1 - Math.abs(2 * tiledNoise(x, y, period, period, seed) - 1);
	for (let y = from; y < to; y++)
		for (let x = 0; x < n; x++) {
			const u = (x + 0.5) / n;
			const v = (y + 0.5) / n;
			const bendX = (tiledNoise(u * 6, v * 6, 6, 6, 41) - 0.5) * 2.4;
			const bendY = (tiledNoise(u * 6, v * 6, 6, 6, 42) - 0.5) * 2.4;
			const [a, b] = [u * 14 + bendX, v * 14 + bendY];
			// Each size turned by a whole-numbered step, so it still repeats with
			// the texture and its noise's grid lies no way the others' does.
			const veins =
				ridge(a + b, b - a, 14, 43) ** 4 * 0.55 +
				ridge(2 * a + b + 0.37, 2 * b - a + 0.61, 14, 44) ** 4 * 0.3 +
				ridge(4 * a - b + 0.13, a + 4 * b + 0.29, 14, 45) ** 3 * 0.15;
			out[y * n + x] = Math.round(Math.min(1, Math.max(0, veins)) * 255);
		}
	return out;
}

/** The bleed texture made a few rows at a time, as `sketchbookPaperLater` makes a paper. */
export async function sketchbookBleedLater(): Promise<Uint8Array> {
	const out = new Uint8Array(SKETCHBOOK_BLEED_SIZE * SKETCHBOOK_BLEED_SIZE);
	for (let from = 0; from < SKETCHBOOK_BLEED_SIZE; from += PAPER_ROWS_A_TURN * 2) {
		sketchbookBleed(out, from, Math.min(SKETCHBOOK_BLEED_SIZE, from + PAPER_ROWS_A_TURN * 2));
		await new Promise((done) => setTimeout(done, 0));
	}
	return out;
}

/** One of the droplet texture's sides, in texels: see `sketchbookDroplets`. */
export const SKETCHBOOK_DROPLETS_SIZE = 512;

/** The droplet texture's cells, a side: one large drop to a cell or none, and smaller ones beside it. */
const DROPLET_CELLS = 16;

/** The highest a drop stands, in texels: the largest's radius with its wobble, what the red channel's 1 is. */
export const SKETCHBOOK_DROPLET_HEIGHT = 34;

interface Droplet {
	x: number;
	y: number;
	r: number;
	/** Its rim's three wobbles: each a phase and a share of the radius. */
	phase: [number, number, number];
	share: [number, number, number];
	/** How much pigment its water held, 0 to 1. */
	pigment: number;
}

/** The drops, by their cell: made once, the same for every page. */
let dropletCells: Droplet[][] | null = null;

function droplets(): Droplet[][] {
	if (dropletCells) return dropletCells;
	const n = SKETCHBOOK_DROPLETS_SIZE;
	const cells = DROPLET_CELLS;
	const size = n / cells;
	const out: Droplet[][] = Array.from({ length: cells * cells }, () => []);
	for (let cy = 0; cy < cells; cy++)
		for (let cx = 0; cx < cells; cx++)
			// A large drop most cells have, a middling one about half, and a speck.
			for (let k = 0; k < 3; k++) {
				const v = (s: number) => latticeValue(cx, cy, 300 + k * 17 + s);
				if (v(0) > [0.9, 0.55, 0.45][k]) continue;
				const r = k === 0 ? 9 + 25 * v(1) ** 1.6 : k === 1 ? 5 + 9 * v(1) : 2 + 4 * v(1);
				const x = (cx + v(2)) * size;
				const y = (cy + v(3)) * size;
				out[
					Math.min(cells - 1, Math.floor(y / size)) * cells +
						Math.min(cells - 1, Math.floor(x / size))
				].push({
					x,
					y,
					r,
					phase: [v(4) * Math.PI * 2, v(5) * Math.PI * 2, v(6) * Math.PI * 2],
					share: [0.05 + 0.06 * v(7), 0.03 + 0.05 * v(8), 0.015 + 0.02 * v(9)],
					pigment: v(10),
				});
			}
	dropletCells = out;
	return out;
}

/**
 * Drops of water along a wash's edge (EdgeStyle Watercolour), made once as
 * the paper is: SKETCHBOOK_DROPLETS_SIZE texels a side of red, green, blue
 * and alpha, repeating at every edge. Drops of many sizes scattered over it,
 * some overlapping, each round with a slightly wavering rim. Red: how high
 * the drops stand there as half balls, the highest of them, in
 * SKETCHBOOK_DROPLET_HEIGHT's: how far past the wash's edge a drop carries
 * it, so its edge is a run of round lobes. Green: each drop's rim, a ring
 * just inside its edge, where it is not under a drop standing much higher:
 * the lines where one bloom dried against another. Blue: the pigment the
 * highest drop held. Alpha: how near that drop's middle, 1 there and 0 at
 * its rim. Roswaal's own, from arithmetic alone.
 *
 * `into`, `from` and `to`: rows `from` up to `to` alone, as `sketchbookPaper`.
 */
export function sketchbookDroplets(
	into?: Uint8Array,
	from = 0,
	to = SKETCHBOOK_DROPLETS_SIZE,
): Uint8Array {
	const n = SKETCHBOOK_DROPLETS_SIZE;
	const out = into ?? new Uint8Array(n * n * 4);
	const cells = DROPLET_CELLS;
	const size = n / cells;
	const byCell = droplets();
	const smooth = (a: number, b: number, v: number) => {
		const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
		return t * t * (3 - 2 * t);
	};
	const heights: number[] = [];
	const rings: number[] = [];
	for (let y = from; y < to; y++)
		for (let x = 0; x < n; x++) {
			const cx = Math.floor(x / size);
			const cy = Math.floor(y / size);
			let top = 0;
			let pigment = 0;
			let middle = 0;
			heights.length = 0;
			rings.length = 0;
			// The drops of the cells about this one: none is wider than two cells' reach.
			for (let j = -2; j <= 2; j++)
				for (let i = -2; i <= 2; i++) {
					const cell = byCell[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
					for (const d of cell) {
						let dx = x + 0.5 - d.x;
						let dy = y + 0.5 - d.y;
						dx -= Math.round(dx / n) * n;
						dy -= Math.round(dy / n) * n;
						const apart = Math.hypot(dx, dy);
						if (apart >= d.r * 1.2) continue;
						const angle = Math.atan2(dy, dx);
						const rim =
							d.r *
							(1 +
								d.share[0] * Math.sin(3 * angle + d.phase[0]) +
								d.share[1] * Math.sin(5 * angle + d.phase[1]) +
								d.share[2] * Math.sin(9 * angle + d.phase[2]));
						const s = apart / rim;
						if (s >= 1) continue;
						const high = rim * Math.sqrt(1 - s * s);
						heights.push(high);
						rings.push(smooth(0.74, 0.93, s) * (1 - smooth(0.95, 1, s)));
						if (high > top) {
							top = high;
							pigment = d.pigment;
							middle = 1 - s;
						}
					}
				}
			let ring = 0;
			for (let k = 0; k < heights.length; k++)
				if (heights[k] >= top * 0.35) ring = Math.max(ring, rings[k]);
			const at = (y * n + x) * 4;
			out[at] = Math.round(Math.min(1, top / SKETCHBOOK_DROPLET_HEIGHT) * 255);
			out[at + 1] = Math.round(ring * 255);
			out[at + 2] = Math.round(pigment * 255);
			out[at + 3] = Math.round(middle * 255);
		}
	return out;
}

/** The droplet texture made a few rows at a time, as `sketchbookPaperLater` makes a paper. */
export async function sketchbookDropletsLater(): Promise<Uint8Array> {
	const out = new Uint8Array(SKETCHBOOK_DROPLETS_SIZE * SKETCHBOOK_DROPLETS_SIZE * 4);
	for (let from = 0; from < SKETCHBOOK_DROPLETS_SIZE; from += PAPER_ROWS_A_TURN) {
		sketchbookDroplets(out, from, Math.min(SKETCHBOOK_DROPLETS_SIZE, from + PAPER_ROWS_A_TURN));
		await new Promise((done) => setTimeout(done, 0));
	}
	return out;
}

/** Whether the wash step is drawn: its two passes are skipped where nothing reads them. */
export function sketchbookWashes(settings: SketchbookSettings): boolean {
	return (
		settings.wash > 0 ||
		settings.pigment > 0 ||
		// A material washed on its own page reads them too.
		(settings.materials ?? []).some((m) => !m.keep && (m.wash ?? 0) > 0)
	);
}

/** The uniform block, a triangle over the target, and the noise every step draws on. */
const SKETCHBOOK_COMMON = /* wgsl */ `
struct Sketch {
	inv: mat4x4f,
	// The eye, and the angle one pixel covers at the middle of the view.
	eye: vec4f,
	// Towards the sun, and how far a face turned from it is hatched.
	sun: vec4f,
	// The output's size, then a depth's slope and base to one over a distance.
	size: vec4f,
	// The paper's colour, and how much of its tooth shows.
	paper: vec4f,
	// The ink's colour, and how much a line takes the colour under it.
	ink: vec4f,
	// Line width, wobble, creases, colour edges.
	line: vec4f,
	// Wash, saturation, pigment, lift.
	wash: vec4f,
	// Hatching, its spacing, bands, the creases' reach.
	hatch: vec4f,
	// Edge fade, distance fade, what is made of the selection (1 it alone is painted, 2 it is left as the frame has it, 3 it alone is left a drawing), pixels to one of a view 1080 high.
	fade: vec4f,
	// The hatching's style and the shading's, each its place in its list, how much of the picture is the page, and how far the hand is steadied for the camera moving.
	style: vec4f,
	// The frame's view and projection, for the selection's boxes.
	viewProj: mat4x4f,
	// The paper's: how much pigment settles in it, how far lights are laid on
	// in white, how far it dulls colour. Then the edge's style, its place in its list.
	sheet: vec4f,
	// The lines' style, its place in its list; how sharp a fold must be beside the usual; how far thin parts are drawn with less; how far a fold seen edge-on is a silhouette.
	pen: vec4f,
	// How much of the lines, of the hatching and of the colour is laid, each
	// from 0 to 1; then how far the edge fade is moved in from its edge.
	layers: vec4f,
	// The edge fade's shape, its place in its list; then the studs from the
	// eye the page is painted about (0, all of it), and the studs either side
	// of that painted whole.
	shape: vec4f,
	// The palette, its place in its list (0 the page's own colours); its dark
	// colour and its light, each three bytes in one number; and how much of
	// the shade is filled with solid ink.
	palette: vec4f,
	// How many focus lines; where they run to, x and y twelve bits each of one
	// number; how far round it is left clear, in half heights; and the
	// luminance the palette reads as bare paper.
	focus: vec4f,
	// Whether shade is hatched by the sun's light and not the frame's tone;
	// whether the sun's shadow maps are there to read; how far the drawing
	// lightens with distance; and one over the studs that comes on in.
	light: vec4f,
	// How far the page boils; where this step's drawing reads its waver, in
	// the waver's features each way; and the hatching's share of both.
	boil: vec4f,
	// How old the paper is; whether it was folded; how far Neon's glow is
	// painted as a bloom, and what the glow's blurs are multiplied by.
	aged: vec4f,
	// The pixels the glow's blurs hold a glow in, from one corner to past the other.
	glow: vec4f,
	// The page's own tone for a sky, as the frame's colours are; and the sky's
	// style, its place in its list (0 the frame's own sky).
	sky: vec4f,
	// The view and projection the frame before this one was drawn with, where
	// the edges read that frame's lines while the camera moves.
	before: mat4x4f,
	// How much of a line is the frame before's, 0 at rest; and for slots
	// with a ColorTransparency of their own, how much a line takes the colour
	// under it where that is laid whole (sketchbookSlotsTold).
	// Then whether each pixel's slot is given (SketchbookExtras.slots).
	trail: vec4f,
	// A focus that is a ball: its middle, and 1; all 0 for a band.
	focal: vec4f,
	// How a painted region meets one left a drawing: the style, its place in
	// its list (0 Automatic, each border as it was); the width, a share; and
	// whether the selection's spread is there to meet the selection by.
	blend: vec4f,
	// The spot blacks' ink; and what the lines and hatching are inked in (LineInk: 0 Fixed, 1 Contrast).
	spot: vec4f,
	// How far the edge fade's border has grown, from 0 to 1: under 1 a shape
	// is drawn out toward the screen's edges and an edge's widths are less.
	// Then, for slots with a boil of their own (sketchbookSlotsTold): where a
	// boil of 1 reads its waver at this step, and the hatching's share.
	edge: vec4f,
	// The painter's light over oil (sketchOil.ts's \`painterly\`): the hue
	// shade is turned to, and how far, 0 none; the light's hue, and which
	// way oil's strokes lie (StrokeAlong: 0 Contour, 1 Slope); the band's hue,
	// and how far oil's strokes are a bristle brush's (StrokeTaper).
	painted: vec4f,
	paintLit: vec4f,
	paintBand: vec4f,
}
@group(0) @binding(0) var<uniform> sk: Sketch;

@vertex fn vsSketch(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}

fn hash1(p: vec2f) -> f32 {
	var q = fract(vec3f(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

/** Smooth noise from 0 to 1, one feature a unit. */
fn valueNoise(p: vec2f) -> f32 {
	let i = floor(p);
	let f = fract(p);
	let u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash1(i), hash1(i + vec2f(1.0, 0.0)), u.x),
		mix(hash1(i + vec2f(0.0, 1.0)), hash1(i + vec2f(1.0, 1.0)), u.x),
		u.y,
	);
}

fn cloud(p: vec2f) -> f32 {
	return valueNoise(p) * 0.5 + valueNoise(p * 2.03 + 17.1) * 0.3 + valueNoise(p * 4.01 + 5.3) * 0.2;
}

/** One over the distance along the view at a depth: 0 for the sky. */
fn nearness(depth: f32) -> f32 {
	return select(depth * sk.size.z + sk.size.w, 0.0, depth <= 0.0);
}

/** Where a pixel's middle at a depth is in the place. */
fn placeAt(pixel: vec2f, depth: f32) -> vec3f {
	let ndc = vec2f(pixel.x / sk.size.x * 2.0 - 1.0, 1.0 - pixel.y / sk.size.y * 2.0);
	let h = sk.inv * vec4f(ndc, depth, 1.0);
	return h.xyz / h.w;
}

fn luma(c: vec3f) -> f32 {
	return dot(c, vec3f(0.299, 0.587, 0.114));
}

// How far a light ink is laid over the page beneath as it is, by how much
// lighter than the page it is: whole for one clearly lighter, which the
// darkening a dark ink is laid with would leave grey. None for an ink darker
// than the page, or itself dark (LineColor's default and the like), which is
// laid as it always was, darkened by what it lies on, even on a page darker
// still: a nib's or a hatch's own darker line beneath.
fn lighterInk(ink: vec3f, beneath: vec3f) -> f32 {
	return smoothstep(0.04, 0.16, luma(ink) - luma(beneath)) * smoothstep(0.2, 0.35, luma(ink));
}

// LineInk Contrast: an ink and its light counterpart (or dark, for a light
// ink), its luminance mirrored and its hue kept, the darker of the two where
// the page's colour beneath (tone, its luminance) is light and the lighter
// where it is dark, crossing over softly about the middle so a tone near it
// does not flicker between the two.
fn contrastInk(ink: vec3f, tone: f32) -> vec3f {
	let mirrored = clamp(ink + vec3f(1.0 - 2.0 * luma(ink)), vec3f(0.0), vec3f(1.0));
	let inkDarker = luma(ink) <= luma(mirrored);
	return mix(select(ink, mirrored, inkDarker), select(mirrored, ink, inkDarker), smoothstep(0.36, 0.5, tone));
}

// A colour held to what it was made from: no more of colour than base
// has (its most part less its least), and no more saturated (that over its
// most). Taken toward its own grey, so its tone is the one it was given.
fn heldTo(c: vec3f, base: vec3f) -> vec3f {
	let most = max(c.r, max(c.g, c.b));
	let now = most - min(c.r, min(c.g, c.b));
	if (now <= 1e-5) {
		return c;
	}
	let baseMost = max(base.r, max(base.g, base.b));
	let was = baseMost - min(base.r, min(base.g, base.b));
	let grey = luma(c);
	var keep = min(1.0, was / now);
	// With a share k of its colour kept it is k * now over grey + k * (most - grey) saturated.
	let saturated = was / max(baseMost, 1e-5);
	let room = now - saturated * (most - grey);
	if (room > 1e-6) {
		keep = min(keep, saturated * grey / room);
	}
	return mix(vec3f(grey), c, keep);
}
`;

/** A slot's settings (SketchbookSlotTable), SKETCHBOOK_SLOT_FLOATS of them, as every step that reads slots has them. */
export const SKETCHBOOK_SLOT_WGSL = /* wgsl */ `struct Slot {
	// The ink, and whether it is this look's own.
	ink: vec4f,
	// The hatching's style and the shading's, each under 0 for the page's own; whether the wash is its own; whether it is kept as the frame has it.
	style: vec4f,
	// Wash, bands, pigment, lift.
	wash: vec4f,
	// The line style, under 0 for the page's own, and past the last for none; and of slot 0, whether any slot's is none, has a detail of its own, or is hatched by light.
	pen: vec4f,
	// The line controls, read by the strokes (sketchStrokes.ts): extent, fade, its length, overshoot.
	lines: vec4f,
	// Pressure, a brush's texture, whether its parts draw strokes; and how far it boils.
	press: vec4f,
	// From here each is the page's where the look says nothing of it.
	// How much of the picture is the page; and how much is laid of the hatching, the colour and the lines.
	layers: vec4f,
	// The hatching's strength, whether it is by light, LineInk, and the aerial perspective.
	shade: vec4f,
	// The spot blacks' ink, and how much of the shade is filled.
	spot: vec4f,
	// The palette, its two colours, and the luminance it reads as bare paper: see Sketch.palette and Sketch.focus.w.
	palette: vec4f,
	// What LineDetail makes of the edges: creases, colour edges, how sharp a fold must be, how far one seen edge-on is a silhouette.
	detail: vec4f,
	// Oil's StrokeSize, StrokeFlow and Impasto; and of slot 0, whether it or any slot is laid in oil.
	oil: vec4f,
}`;

/** The place's depth as a step reads it: every sample kept, or one a pixel. Sample 0 is read either way. */
function depthIn(samples: number): string {
	return `@group(0) @binding(1) var depthIn: ${
		samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"
	};`;
}

/**
 * The edges' target: red the line's strength, green and blue the surface's
 * normal folded onto a square, alpha how near the nearest surface its taps
 * found is (whole at a dozen studs, a half at four dozen, 0 for the sky),
 * which a brush's line is as thick as. Beside it, the depth itself, for the
 * page.
 *
 * A line is drawn where the second difference of nearness (one over the
 * distance along the view) is not zero. On a flat face it is zero however
 * the face leans, so a floor seen edge-on draws none. Taken beside the
 * nearness itself and the angle its taps span, what is left is how far the
 * surface's slope changes between them: about the same number for the same
 * crease at any distance and any size of view, small for a crease and large
 * for a silhouette, so one measure finds both and tells them apart.
 *
 * A part thin on the page (a post, a rail) is drawn with less. Each of its
 * outlines is a line on its own pixels and on those beside it, and it may
 * have a crease between: three lines in the width of one, a dark band its
 * colour is lost under. Eight taps more, two line widths out and five,
 * find it: a pixel with something behind it both ways is on such a part,
 * and draws no crease; a pixel beside a nearer surface that ends within
 * those five widths is beside one, and draws nothing. What is left is the
 * part's own edge pixels: two fine lines, or one where it is narrower still.
 *
 * `slotted`: the edges where a look has a LineDetail of its own. The one
 * thing of a line that must be asked as it is found: what a fold draws is
 * not in the target apart from what a silhouette does. Read at the line's
 * owner, the nearest of the five taps, as the page reads the rest. A module
 * of its own, made the first time one is asked for.
 */
export function sketchbookEdgesWgsl(samples = 1, slotted = false): string {
	const text = edgesWgsl(samples, slotted);
	if (!slotted) return text;
	const from = text.indexOf(SKETCHBOOK_EDGES_BY_SLOT) + SKETCHBOOK_EDGES_BY_SLOT.length;
	const own = EDGES_OWN.reduce((done, [was, now]) => done.replaceAll(was, now), text.slice(from));
	return text.slice(0, from) + own;
}

/** What LineDetail is told by, and the name SKETCHBOOK_EDGES_BY_SLOT gives the owner's own. */
const EDGES_OWN: readonly [string, string][] = [
	["sk.line.z", "detailNow.x"],
	["sk.line.w", "detailNow.y"],
	["sk.pen.y", "detailNow.z"],
	["sk.pen.w", "detailNow.w"],
];

export const SKETCHBOOK_EDGES_BY_SLOT = /* wgsl */ `	var detailNow = vec4f(sk.line.zw, sk.pen.yw);
	{
		var owner = p;
		if (most > c) {
			owner = p + select(
				select(vec2i(0, select(reach, -reach, u >= d)), vec2i(reach, 0), r >= max(u, d)),
				vec2i(-reach, 0),
				l >= max(r, max(u, d)),
			);
		}
		let tag = textureLoad(slotIn, clamp(owner, vec2i(0), vec2i(textureDimensions(slotIn)) - 1), 0);
		let slot = i32(tag.r / max(tag.a, 1e-4) * ${(255 / SKETCHBOOK_SLOT_STEP).toFixed(4)} + 0.5);
		if (slot > 0 && slot < ${SKETCHBOOK_KEPT_SLOT} && tag.a >= 0.5) {
			detailNow = slots[slot].detail;
		}
	}
`;

function edgesWgsl(samples: number, slotted: boolean): string {
	return /* wgsl */ `${SKETCHBOOK_COMMON}
${depthIn(samples)}
@group(0) @binding(2) var colourIn: texture_2d<f32>;
@group(0) @binding(3) var edgesBefore: texture_2d<f32>;
@group(0) @binding(4) var filtered: sampler;
${
	slotted
		? `${SKETCHBOOK_SLOT_WGSL}
@group(0) @binding(5) var slotIn: texture_2d<f32>;
@group(0) @binding(6) var<uniform> slots: array<Slot, ${SKETCHBOOK_SLOTS}>;
`
		: ""
}
struct Edges {
	@location(0) edge: vec4f,
	@location(1) depth: vec4f,
}

fn depthAt(p: vec2i) -> f32 {
	let most = vec2i(textureDimensions(depthIn)) - 1;
	return textureLoad(depthIn, clamp(p, vec2i(0), most), 0);
}

fn tone(p: vec2i) -> f32 {
	let most = vec2i(textureDimensions(colourIn)) - 1;
	return luma(textureLoad(colourIn, clamp(p, vec2i(0), most), 0).rgb);
}

/** A direction folded onto a square (octahedral), each of its two numbers from 0 to 1. */
fn fold(n: vec3f) -> vec2f {
	let m = n / (abs(n.x) + abs(n.y) + abs(n.z));
	let low = (1.0 - abs(m.yx)) * select(vec2f(-1.0), vec2f(1.0), m.xy >= vec2f(0.0));
	return select(low, m.xy, m.z >= 0.0) * 0.5 + 0.5;
}

/** How surely \`b\` lies behind \`a\`, each a nearness: by the step that draws a silhouette's line. */
fn behind(a: f32, b: f32, by: f32) -> f32 {
	return smoothstep(4.0, 14.0, (a - b) * by);
}

@fragment fn fsEdges(@builtin(position) at: vec4f) -> Edges {
	let p = vec2i(at.xy);
	let reach = max(1, i32(round(sk.line.x * sk.fade.w * 0.5)));
	let dc = depthAt(p);
	let dl = depthAt(p - vec2i(reach, 0));
	let dr = depthAt(p + vec2i(reach, 0));
	let du = depthAt(p - vec2i(0, reach));
	let dd = depthAt(p + vec2i(0, reach));
	let c = nearness(dc);
	let l = nearness(dl);
	let r = nearness(dr);
	let u = nearness(du);
	let d = nearness(dd);
	let most = max(max(max(l, r), max(u, d)), c);
	if (most <= 0.0) {
		return Edges(vec4f(0.0, 0.5, 0.5, 0.0), vec4f(0.0));
	}
${slotted ? SKETCHBOOK_EDGES_BY_SLOT : ""}	let bentAcross = l + r - 2.0 * c;
	let bentDown = u + d - 2.0 * c;
	let by = 1.0 / most / (sk.eye.w * f32(reach));
	let bend = (abs(bentAcross) + abs(bentDown)) * by;
	// A crease from where the slope changes by a third or so; a silhouette's
	// line whole. Far creases thin out, or a far street is a black mass.
	let far = clamp(sk.hatch.w * most, 0.0, 1.0);
	// A fold between two taps bends the second difference at each of them,
	// each by as much as it is near it, and the two add up to the whole fold
	// wherever it lies: so the crease is found from both, and drawn at each
	// by its share. Taken at this pixel alone, a fold half way between two
	// was half as sharp at each, under the mark at both, and its line came
	// and went as the camera moved it across a pixel (on a far wall, a line
	// popping in and out). The tap beside bent the same way is the one that
	// shares it; a silhouette's, far past a fold, shares nothing.
	let l0 = nearness(depthAt(p - vec2i(2 * reach, 0)));
	let r0 = nearness(depthAt(p + vec2i(2 * reach, 0)));
	let u0 = nearness(depthAt(p - vec2i(0, 2 * reach)));
	let d0 = nearness(depthAt(p + vec2i(0, 2 * reach)));
	let besideAcross = max(max(l0 + c - 2.0 * l, c + r0 - 2.0 * r) * sign(bentAcross), 0.0);
	let besideDown = max(max(u0 + c - 2.0 * u, c + d0 - 2.0 * d) * sign(bentDown), 0.0);
	let sharing = besideAcross * (1.0 - smoothstep(4.0, 14.0, besideAcross * by))
		+ besideDown * (1.0 - smoothstep(4.0, 14.0, besideDown * by));
	let whole = bend + sharing * by;
	let share = bend / max(whole, 1e-6);
	var crease = smoothstep(0.35 * sk.pen.y, 1.1 * sk.pen.y, whole) * share * sk.line.z * mix(0.25, 1.0, far);
	var beside = 0.0;
	var stepped = 1.0;
	if (sk.pen.z > 0.0 || sk.pen.w < 1.0) {
		// Two line widths out and five: the nearer finds a bar among bars, where
		// the further lands on the next one.
		let close = reach + max(2, i32(round(sk.line.x * sk.fade.w * 2.0)));
		let wide = reach + max(4, i32(round(sk.line.x * sk.fade.w * 5.0)));
		let l1 = nearness(depthAt(p - vec2i(close, 0)));
		let r1 = nearness(depthAt(p + vec2i(close, 0)));
		let u1 = nearness(depthAt(p - vec2i(0, close)));
		let d1 = nearness(depthAt(p + vec2i(0, close)));
		let l2 = nearness(depthAt(p - vec2i(wide, 0)));
		let r2 = nearness(depthAt(p + vec2i(wide, 0)));
		let u2 = nearness(depthAt(p - vec2i(0, wide)));
		let d2 = nearness(depthAt(p + vec2i(0, wide)));
		let slim = max(
			behind(c, min(l1, l2), by) * behind(c, min(r1, r2), by),
			behind(c, min(u1, u2), by) * behind(c, min(d1, d2), by),
		);
		crease *= 1.0 - slim * sk.pen.z;
		// Nothing beside a part that ends within the nearer taps; a faint line,
		// which keeps its own firm, beside one that ends within the further.
		let ends = vec4f(
			max(behind(l, l1, by), behind(l, l2, by) * 0.6),
			max(behind(r, r1, by), behind(r, r2, by) * 0.6),
			max(behind(u, u1, by), behind(u, u2, by) * 0.6),
			max(behind(d, d1, by), behind(d, d2, by) * 0.6),
		) * vec4f(behind(l, c, by), behind(r, c, by), behind(u, c, by), behind(d, c, by));
		beside = max(max(ends.x, ends.y), max(ends.z, ends.w)) * sk.pen.z;
		if (sk.pen.w < 1.0) {
			// With less LineDetail a silhouette is a step in depth and nothing
			// else: a fold with one face seen nearly edge-on bends as far, and
			// was drawn as one. Nearness lies in a line across a flat face, so
			// each side's two taps say what it would be here if the face came
			// this far; on a fold both are right to within what the two slopes
			// differ by over a pixel, and at a step one is out by the step.
			let span = f32(wide - close);
			let reachTo = f32(close);
			let slopes = vec4f(l1 - l2, r2 - r1, u1 - u2, d2 - d1) / span;
			let out = max(
				max(abs(c - (l1 + slopes.x * reachTo)), abs(c - (r1 - slopes.y * reachTo))) - abs(slopes.x - slopes.y),
				max(abs(c - (u1 + slopes.z * reachTo)), abs(c - (d1 - slopes.w * reachTo))) - abs(slopes.z - slopes.w),
			);
			stepped = mix(smoothstep(4.0, 14.0, out * by), 1.0, sk.pen.w);
		}
	}
	let outline = smoothstep(4.0, 14.0, bend) * mix(0.55, 1.0, far) * stepped;
	// A change of colour with no change of shape: two parts in one plane, a
	// shadow's edge. Light, since a texture's pattern draws it too.
	let shade = abs(tone(p - vec2i(reach, 0)) - tone(p + vec2i(reach, 0)))
		+ abs(tone(p - vec2i(0, reach)) - tone(p + vec2i(0, reach)));
	let painted = smoothstep(0.1, 0.3, shade) * sk.line.w;
	// The normal: across the nearer neighbour each way, so a silhouette's
	// pixel takes its own surface's and not the gap's.
	let here = placeAt(vec2f(p) + 0.5, dc);
	let px = vec2f(p) + 0.5;
	let f = f32(reach);
	var across = placeAt(px + vec2f(f, 0.0), dr) - here;
	if (abs(l - c) < abs(r - c)) {
		across = here - placeAt(px - vec2f(f, 0.0), dl);
	}
	var down = placeAt(px + vec2f(0.0, f), dd) - here;
	if (abs(u - c) < abs(d - c)) {
		down = here - placeAt(px - vec2f(0.0, f), du);
	}
	var n = cross(across, down);
	n = n / max(length(n), 1e-20);
	if (dot(n, sk.eye.xyz - here) < 0.0) {
		n = -n;
	}
	var line = select(max(max(crease, outline), painted) * (1.0 - beside), 0.0, sk.line.x <= 0.0);
	let nearby = clamp(sqrt(most * 12.0), 0.0, 1.0);
	// A line is the nearer surface's of the two it parts: on the sky beside a
	// tower, the tower's. So it is read where that surface was.
	let lineDepth = max(dc, max(max(dl, dr), max(du, dd)));
	if (sk.trail.x > 0.0 && lineDepth > 0.0) {
		// While the camera moves, a line is in part the one this surface had in
		// the frame before, read where the surface was then, between that
		// frame's pixels. Found from one sample a pixel, an edge steps a whole
		// pixel at a time as it crosses them, and a far one's few pixels go in
		// and out; read across frames, where it was between them is had back,
		// and a line on a far thing comes and goes over a few frames, not at
		// once. Where the surface there was another (nearer or further by
		// much, as what was behind a part comes out from it), its own alone.
		let was = sk.before * vec4f(placeAt(px, lineDepth), 1.0);
		let at = vec2f(was.x, -was.y) / max(was.w, 1e-6) * 0.5 + 0.5;
		if (was.w > 0.0 && all(at >= vec2f(0.0)) && all(at <= vec2f(1.0))) {
			let then = textureSampleLevel(edgesBefore, filtered, at, 0.0);
			let same = 1.0 - smoothstep(0.06, 0.2, abs(then.a - nearby) / max(nearby, 0.05));
			line = mix(line, then.r, sk.trail.x * same);
		}
	}
	return Edges(vec4f(line, fold(n), nearby), vec4f(dc, 0.0, 0.0, 1.0));
}
`;
}

/**
 * Where the selection holds the surface on screen: each of its boxes drawn
 * whole, with no depth to hide it, and a pixel kept where the surface the
 * frame shows there lies within that box. So a part behind another is not
 * kept through it, and the floor a part stands on is not kept with it: the
 * floor's top is the box's underside, which the part itself hides. A box is
 * a row as the view's selection lines are drawn from (SCENE_STRIDE words:
 * three axes with the size in them, the middle, and a colour whose alpha is
 * whole for what is picked and less for what the pointer is only over).
 * A Model's is its bounds, and a mesh's its box: what else lies in them is
 * kept as well.
 */
export function sketchbookKeptWgsl(samples = 1): string {
	return /* wgsl */ `${SKETCHBOOK_COMMON}
${depthIn(samples)}

struct Box {
	@location(0) c0: vec3f,
	@location(1) c1: vec3f,
	@location(2) c2: vec3f,
	@location(3) middle: vec3f,
	@location(4) colour: vec4f,
}
struct Kept {
	@builtin(position) clip: vec4f,
	@location(0) @interpolate(flat) c0: vec3f,
	@location(1) @interpolate(flat) c1: vec3f,
	@location(2) @interpolate(flat) c2: vec3f,
	@location(3) @interpolate(flat) middle: vec3f,
}

// A cube's twelve triangles, each corner three bits: which end of each axis.
const CORNERS = array<u32, 36>(
	0u, 1u, 3u, 0u, 3u, 2u, 4u, 6u, 7u, 4u, 7u, 5u,
	0u, 4u, 5u, 0u, 5u, 1u, 2u, 3u, 7u, 2u, 7u, 6u,
	0u, 2u, 6u, 0u, 6u, 4u, 1u, 5u, 7u, 1u, 7u, 3u,
);

@vertex fn vsKept(box: Box, @builtin(vertex_index) i: u32) -> Kept {
	let corner = CORNERS[i];
	let local = vec3f(f32(corner & 1u), f32((corner >> 1u) & 1u), f32((corner >> 2u) & 1u)) - 0.5;
	// A little past the box, so its own faces' pixels are all inside what is drawn.
	let world = mat3x3f(box.c0, box.c1, box.c2) * (local * 1.02) + box.middle;
	var out: Kept;
	out.clip = sk.viewProj * vec4f(world, 1.0);
	// What the pointer is only over is not the selection.
	if (box.colour.a < 0.99) {
		out.clip = vec4f(2.0, 2.0, 2.0, 1.0);
	}
	out.c0 = box.c0;
	out.c1 = box.c1;
	out.c2 = box.c2;
	out.middle = box.middle;
	return out;
}

@fragment fn fsKept(in: Kept) -> @location(0) vec4f {
	let depth = textureLoad(depthIn, vec2i(in.clip.xy), 0);
	if (depth <= 0.0) {
		discard;
	}
	let here = placeAt(in.clip.xy, depth);
	let off = here - in.middle;
	let sizes = vec3f(dot(in.c0, in.c0), dot(in.c1, in.c1), dot(in.c2, in.c2));
	let local = vec3f(dot(off, in.c0), dot(off, in.c1), dot(off, in.c2)) / max(sizes, vec3f(1e-12));
	// As far out of the box as a depth can place a surface that is on it.
	let slack = (0.03 + distance(here, sk.eye.xyz) * 0.002) / sqrt(max(sizes, vec3f(1e-12)));
	if (any(abs(local) > 0.5 + slack)) {
		discard;
	}
	return vec4f(1.0);
}
`;
}

/**
 * The wash, one way: seven taps of a blur along `STEP`, each weighed by how
 * near its nearness is to the middle's, so a wash stays within its surface
 * and a tower's colour is not laid over the sky behind it. Across reads the
 * frame, two of its pixels to one; down reads what across drew.
 */
export function sketchbookWashWgsl(across: boolean, samples = 1): string {
	return /* wgsl */ `${SKETCHBOOK_COMMON}
${depthIn(samples)}
@group(0) @binding(2) var colourIn: texture_2d<f32>;
@group(0) @binding(3) var filtered: sampler;

const STEP = vec2f(${across ? "1.0, 0.0" : "0.0, 1.0"});

fn nearAt(uv: vec2f) -> f32 {
	let size = vec2f(textureDimensions(depthIn));
	let p = clamp(vec2i(uv * size), vec2i(0), vec2i(size) - 1);
	return nearness(textureLoad(depthIn, p, 0));
}

/** A tap: its colour, weighed, and its weight. */
fn tap(uv: vec2f, offset: f32, weight: f32, middle: f32) -> vec4f {
	// A pixel and a half of the target apart, the sampler's blend between
	// them; wider on a bigger view, so a wash is as wide a share of the page.
	let to = uv + STEP * offset * 3.0 * max(sk.fade.w, 0.5) / sk.size.xy;
	let near = nearAt(to);
	let apart = abs(near - middle) / max(max(near, middle), 1e-9);
	let w = weight * (1.0 - smoothstep(0.02, 0.08, apart));
	return vec4f(textureSampleLevel(colourIn, filtered, to, 0.0).rgb * w, w);
}

@fragment fn fsWash(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let uv = at.xy * 2.0 / sk.size.xy;
	let middle = nearAt(uv);
	var sum = tap(uv, 0.0, 0.2, middle);
	sum += tap(uv, -1.0, 0.18, middle);
	sum += tap(uv, 1.0, 0.18, middle);
	sum += tap(uv, -2.0, 0.13, middle);
	sum += tap(uv, 2.0, 0.13, middle);
	sum += tap(uv, -3.0, 0.09, middle);
	sum += tap(uv, 3.0, 0.09, middle);
	return vec4f(sum.rgb / max(sum.a, 1e-5), 1.0);
}
`;
}

/**
 * How near the selection each part of the page is, for an edge fade from it:
 * 1 on the selection, less by the square of the distance from it, and 0 from
 * SKETCHBOOK_SPREAD_REACH out. Three steps into targets a few rows high,
 * since what is read from them is slow across the page. seed: the
 * selection's mask brought down, a texel whole where a sixteenth of it is
 * picked, so a part a few pixels wide still counts. across, then down: each
 * texel the most of its row's (then its column's) less the square of how
 * far off each is. Taken one way then the other, the squares add to the
 * distance's own, so the two give the nearest picked texel by a straight
 * line, and what is read is round a part, not square.
 */
export function sketchbookSpreadWgsl(step: "seed" | "across" | "down"): string {
	if (step === "seed")
		return /* wgsl */ `${SKETCHBOOK_COMMON}
@group(0) @binding(1) var maskIn: texture_2d<f32>;
@group(0) @binding(2) var filtered: sampler;

@fragment fn fsSeed(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let rows = ${SKETCHBOOK_SPREAD_ROWS}.0;
	let cells = vec2f(max(round(rows * sk.size.x / sk.size.y), 1.0), rows);
	// Eight taps each way over the texel, each the sampler's blend of four of the mask's.
	var sum = 0.0;
	for (var j = 0; j < 8; j++) {
		for (var i = 0; i < 8; i++) {
			let within = (vec2f(f32(i), f32(j)) + 0.5) / 8.0 - 0.5;
			sum += textureSampleLevel(maskIn, filtered, (at.xy + within) / cells, 0.0).r;
		}
	}
	return vec4f(clamp(sum / 4.0, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`;
	const reach = (SKETCHBOOK_SPREAD_ROWS / 2) * SKETCHBOOK_SPREAD_REACH;
	return /* wgsl */ `${SKETCHBOOK_COMMON}
@group(0) @binding(1) var nearIn: texture_2d<f32>;

const STEP = vec2i(${step === "across" ? "1, 0" : "0, 1"});
const REACH = ${Math.ceil(reach)};

@fragment fn fsSpread(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let most = vec2i(textureDimensions(nearIn)) - 1;
	let p = vec2i(at.xy);
	var best = 0.0;
	for (var i = -REACH; i <= REACH; i++) {
		let q = p + STEP * i;
		if (any(q < vec2i(0)) || any(q > most)) {
			continue;
		}
		let off = f32(i) / ${reach.toFixed(4)};
		best = max(best, textureLoad(nearIn, q, 0).r - off * off);
	}
	return vec4f(best, 0.0, 0.0, 1.0);
}
`;
}

/**
 * The page. In order: the paper; the colour, flattened toward the wash and
 * thinned; pigment gathered by the paper's valleys, by slow unevenness and
 * at a wash's borders; shade drawn in the hatching's style; the lines over
 * it; and how much of all that is painted here at all.
 *
 * The shading's style is how the colour is laid. Wash: thin, uneven, pooled
 * at its borders. Flat: one even coat that hides the paper, its tones in
 * hard steps. Pencil: laid in fine strokes one way that the paper's tooth
 * shows through, harder where the tone is darker. Gouache: opaque and
 * matte, its shapes flat, a little lighter where one meets the next, the
 * brush's unevenness in it. InkWash: the tones alone, in the ink let down
 * with water, in a few dilutions. Marker: clear strong colour in strokes
 * one way across the page, darker where two overlap, a second coat the
 * other way in the darks, its tones in hard steps. Pastel: chalk that
 * covers where it catches the paper's peaks and leaves the valleys bare.
 *
 * The paper is under all of it. A wash's pigment settles in its valleys by
 * as much as the paper granulates; lines, hatching, pencil and pastel skip
 * by as much as it has tooth. On a mid-tone paper what is laid thin only
 * darkens it, so where the frame is light white is put on, catching the
 * peaks as chalk does; what covers the paper needs none.
 *
 * The edge's style is how the painting ends inside the edge fade. Ragged:
 * a wash's hard broken border. Torn: the painted sheet torn away there, its
 * white core at the tear, over the page beneath and its shadow on it.
 * Brushed: the ends of dry brush strokes, long streaks one way that break
 * over the tooth. Soft: a wash let fade into the paper.
 *
 * The edge fade's shape is what is left unpainted, each a measure from 0 at
 * its edge to 1 at the furthest from it, which the edge's style then ends
 * the painting along. Ellipse: round the screen's edges, squarer than a
 * circle. Margins: a border as wide at the sides as at the top. Corners:
 * the four corners, each a quarter circle. Bands: the top and the bottom.
 * Selection: everything away from what is picked (the spread, and the
 * selection's own pixels whole), and the margin too, so what is picked by
 * the screen's edge fades there as well. The edge fade's amount is that border's
 * width, and past its widest how far it is moved in (Sketch.layers.w),
 * until nothing is painted.
 *
 * The lines, the hatching and the colour are three layers, each laid by as
 * much as it is asked for (Sketch.layers) over what is under it: the colour
 * over the bare paper, the hatching over that, the lines last. None of them
 * changes where the page is painted, so the edge fade ends a drawing with
 * no colour where it would end the painting.
 *
 * The hatching's style is what shade is drawn in. Crosshatch: strokes one
 * way, and across them in the darkest tones, the crossing arriving a patch
 * at a time so a dark place is not one even lattice. Parallel: one way
 * alone, more strokes between the first in the darkest. Stipple: dots, more
 * and larger with the dark. Scribble: rows of leaning loops run together, as
 * a hand fills a shape without lifting. Contour: Parallel's strokes, laid
 * along where a world axis holds its value on the surface, so they ring
 * what stands and wrap round a form. Halftone: a print's screen, dots on
 * a grid laid on the place, each as large as the tone is dark. Woodcut: bold
 * cuts one way that swell with the dark and taper to a point at each end.
 * Wavy: Parallel's strokes in one gentle wave. Zigzag: each row sharp back
 * and forth. Engraving: every line there, each as wide as the tone is dark,
 * crossed in the darkest. CrossContour: Contour's strokes, and along the
 * form too in the darker tones. Dashed: Parallel's broken into dashes that
 * lengthen with the dark.
 *
 * The lines' style is what they are drawn with. Ink: a pen, wavering, lifted
 * here and there. Pencil: graphite, grey and grainy on the paper's peaks,
 * broken, its pressure coming and going along a long edge. Charcoal: thick
 * and soft, smudged out from the surface it bounds. Brush: as thick as the
 * line is strong and near, so a silhouette is bold and a crease tapers out,
 * and dry in places. Technical: a drafting pen, of one width and unwavering.
 * GPen: a flexible nib, bold where it is pressed and a hair where it is not.
 *
 * A comic page's own ways, each a general technique of ink on paper. Tone
 * sheets (the shading's Screentone): the tones in printed sheets of dots and
 * lines, a few fixed densities and nothing between, laid on the place's
 * surfaces as the hatching is. Spot blacks: the
 * darkest shade filled with ink. Focus lines: strokes from the page's edges
 * toward what it is about. All three are in the ink, so they are a
 * palette's dark colour with everything else drawn in it.
 *
 * The palette is last, over the finished page: Natural leaves it; the rest
 * read how dark each pixel is beside the bare paper and give it one of two
 * colours' mix. Nothing before it knows of it, so every paper, every way
 * of laying colour and every line is in every palette. Cyanotype turns the
 * page over, white on blue, and keeps what is drawn whole and what is
 * painted faint.
 *
 * What shade is hatched by (Sketch.light). By tone, the frame's own
 * darkness says where: dark paint is hatched in full sun, and pale paint in
 * shadow is not. By light, the sun's share says: nothing of it on a face
 * turned away, and nothing in its shadow, which is read from the place's own
 * shadow maps at the surface the depth gives (`sunReaches`), so no target
 * is drawn for it. Past the maps' reach only the turn of a face is known.
 *
 * Aerial perspective (Sketch.light.z) is how an illustrator says depth
 * without drawing it: with distance the pen is pressed less, so lines thin
 * and pale and the faint ones go; the washes are let down toward the paper;
 * and the hatching is fewer strokes further apart. A line is as far as the
 * nearer of the two surfaces it parts, or a near thing's outline against
 * the sky would be the sky's.
 *
 * A boil (Sketch.boil) is the page drawn anew: the lines' waver and the
 * pen's lifts read from another place at each step, and stronger, and the
 * hatching's strokes wavering and lifting elsewhere by its share. The
 * paper, the washes' grain and a pencil's colour are the sheet's and stay.
 * A drafting pen's lines do not stray, so they do not boil; a print's
 * screen of dots is the plate's, and does not either.
 */
const styleConstants = (prefix: string, names: readonly string[]) =>
	names.map((name, place) => `const ${prefix}_${name.toUpperCase()} = ${place};`).join("\n");

/**
 * What the extended page reads beside the rest: each pixel's slot
 * (SKETCHBOOK_SLOTS), the slots' settings, and Neon's glow, blurred narrow
 * and wide as the view's composite reads it.
 */
const PAGE_EXTENDED_BINDINGS = /* wgsl */ `
${SKETCHBOOK_SLOT_WGSL}
@group(0) @binding(10) var slotIn: texture_2d<f32>;
@group(0) @binding(11) var<uniform> slots: array<Slot, ${SKETCHBOOK_SLOTS}>;
@group(0) @binding(12) var glowIn: texture_2d<f32>;
@group(0) @binding(13) var glowWide: texture_2d<f32>;

/** How far this pixel boils, as Sketch.boil: the page's, or its look's own. */
var<private> boilNow: vec4f;

// A look's boil as Sketch.boil has the page's: the page's own numbers where it boils as far.
fn boilOf(amount: f32) -> vec4f {
	let page = sk.boil;
	if (amount == page.x) {
		return page;
	}
	return vec4f(amount, sk.edge.yz * amount, select(0.0, sk.edge.w, amount > 0.0));
}

// Whether a pixel shows a surface nearer than another whose LineStyle is None.
fn unlinedAt(p: vec2i, than: f32) -> bool {
	let most = vec2i(textureDimensions(depthKept)) - 1;
	let q = clamp(p, vec2i(0), most);
	if (textureLoad(depthKept, q, 0).r <= than) {
		return false;
	}
	let tag = textureLoad(slotIn, min(q, vec2i(textureDimensions(slotIn)) - 1), 0);
	let slot = i32(tag.r / max(tag.a, 1e-4) * ${(255 / SKETCHBOOK_SLOT_STEP).toFixed(4)} + 0.5);
	return slot > 0 && slot < ${SKETCHBOOK_KEPT_SLOT} && tag.a >= 0.5 && slots[slot].pen.x > ${SKETCHBOOK_NO_LINES}.0 - 0.5;
}
`;

/**
 * The extended page's first lines: this pixel's slot, and the settings a
 * look may have of its own, each the page's unless its slot says
 * otherwise. A pixel a look holds half of or more is drawn its way; what
 * is kept is kept by its share.
 *
 * A line's own settings (its ink, its style, how much of it is laid, its
 * boil and its palette) are its owner's: the nearer of
 * the two surfaces it parts, as the edges have it (sketchbookEdgesWgsl's
 * lineDepth). So the line round a part on the floor is the part's, though
 * half its pixels are the floor's. The owner is found again here from the
 * kept depth at the edges' own reach, four loads, where the edges pass would
 * need a target more (its four channels are full) and a second pipeline;
 * at the very depths the edges read, sample 0's, so it is the same surface.
 */
const PAGE_SLOT = /* wgsl */ `	let tagged = textureLoad(slotIn, min(vec2i(at.xy), vec2i(textureDimensions(slotIn)) - 1), 0);
	let slot = i32(tagged.r / max(tagged.a, 1e-4) * ${(255 / SKETCHBOOK_SLOT_STEP).toFixed(4)} + 0.5);
	var inkNow = sk.ink.rgb;
	var styleNow = sk.style.xy;
	var washNow = sk.wash;
	var bandsNow = sk.hatch.z;
	var keptHere = 0.0;
	// The settings a slot holds whole, as Slot has them: the page's here.
	var layersNow = vec4f(sk.style.z, sk.layers.y, sk.layers.z, sk.layers.x);
	var shadeNow = vec4f(sk.hatch.x, sk.light.x, sk.spot.w, sk.light.z);
	var spotNow = vec4f(sk.spot.rgb, sk.palette.w);
	var paletteNow = vec4f(sk.palette.xyz, sk.focus.w);
	boilNow = sk.boil;
	if (slot > 0 && slot < ${SKETCHBOOK_SLOTS} && tagged.r > 0.0) {
		let mine = slots[slot];
		if (mine.style.w > 0.5) {
			// Clouds left as they were say how much of the pixel they are beside
			// the slot (cloudInk.ts): a cloud's edge is soft, a part's is not.
			keptHere = select(tagged.a, tagged.g, tagged.g > 0.0);
		} else if (tagged.a >= 0.5) {
			if (mine.ink.a > 0.5) {
				inkNow = mine.ink.rgb;
			}
			if (mine.style.x >= 0.0) {
				styleNow.x = mine.style.x;
			}
			if (mine.style.y >= 0.0) {
				styleNow.y = mine.style.y;
			}
			if (mine.style.z > 0.5) {
				washNow = vec4f(mine.wash.x, washNow.y, mine.wash.z, mine.wash.w);
				bandsNow = mine.wash.y;
			}
			layersNow = mine.layers;
			shadeNow = mine.shade;
			spotNow = mine.spot;
			paletteNow = mine.palette;
			boilNow = boilOf(mine.press.w);
		}
	}
	var lineInk = sk.ink.rgb;
	var penNow = sk.pen.x;
	var lineOn = 1.0;
	var linesLaid = sk.layers.x;
	var lineTint = sk.ink.a;
	var lineContrast = sk.spot.w;
	var lineAerial = sk.light.z;
	var lineBoil = sk.boil;
	var linePalette = vec4f(sk.palette.xyz, sk.focus.w);
	// Only where the caller gave slots (Sketch.trail.z): with none every
	// owner is slot 0, the page's own, and its five reads found nothing.
	if (sk.trail.z > 0.5) {
		let most = vec2i(textureDimensions(depthKept)) - 1;
		let here = vec2i(at.xy);
		let r = max(1, i32(round(sk.line.x * sk.fade.w * 0.5)));
		var owner = here;
		var nearest = textureLoad(depthKept, here, 0).r;
		let dl = textureLoad(depthKept, clamp(here - vec2i(r, 0), vec2i(0), most), 0).r;
		let dr = textureLoad(depthKept, clamp(here + vec2i(r, 0), vec2i(0), most), 0).r;
		let du = textureLoad(depthKept, clamp(here - vec2i(0, r), vec2i(0), most), 0).r;
		let dd = textureLoad(depthKept, clamp(here + vec2i(0, r), vec2i(0), most), 0).r;
		if (dl > nearest) { nearest = dl; owner = here - vec2i(r, 0); }
		if (dr > nearest) { nearest = dr; owner = here + vec2i(r, 0); }
		if (du > nearest) { nearest = du; owner = here - vec2i(0, r); }
		if (dd > nearest) { nearest = dd; owner = here + vec2i(0, r); }
		var ownerTag = tagged;
		if (any(owner != here)) {
			ownerTag = textureLoad(slotIn, clamp(owner, vec2i(0), vec2i(textureDimensions(slotIn)) - 1), 0);
		}
		let ownerSlot = i32(ownerTag.r / max(ownerTag.a, 1e-4) * ${(255 / SKETCHBOOK_SLOT_STEP).toFixed(4)} + 0.5);
		if (ownerSlot > 0 && ownerSlot < ${SKETCHBOOK_KEPT_SLOT} && ownerTag.a >= 0.5) {
			let theirs = slots[ownerSlot];
			if (theirs.ink.a > 0.5) {
				lineInk = theirs.ink.rgb;
			}
			if (theirs.pen.x >= 0.0) {
				penNow = theirs.pen.x;
			}
			linesLaid = theirs.layers.w;
			if (theirs.layers.z != sk.layers.z) {
				lineTint = sk.trail.y * theirs.layers.z;
			}
			lineContrast = theirs.shade.z;
			lineAerial = theirs.shade.w;
			lineBoil = boilOf(theirs.press.w);
			linePalette = theirs.palette;
			if (theirs.pen.x > ${SKETCHBOOK_NO_LINES}.0 - 0.5) {
				// LineStyle None: no lines on it, in no pen.
				penNow = 0.0;
				lineOn = 0.0;
			}
		}
		if (lineOn > 0.0 && slots[0].pen.y > 0.5) {
			// A line is read a little off its place (the hand's waver) and
			// softened, so what of an unlined surface's outline lies past its
			// own reach is found from as far again.
			let far = r + 1 + i32(ceil(1.5 * sk.fade.w));
			let near = textureLoad(depthKept, here, 0).r;
			if (
				unlinedAt(here - vec2i(far, 0), near) || unlinedAt(here + vec2i(far, 0), near)
				|| unlinedAt(here - vec2i(0, far), near) || unlinedAt(here + vec2i(0, far), near)
				|| unlinedAt(here + vec2i(-far, -far), near) || unlinedAt(here + vec2i(far, -far), near)
				|| unlinedAt(here + vec2i(-far, far), near) || unlinedAt(here + vec2i(far, far), near)
			) {
				lineOn = 0.0;
			}
		}
	}
`;

/**
 * The page's own lines reading a pixel's settings where they read the
 * page's: each a look may have of its own, by the name PAGE_SLOT gives it. Said to the text and not by a copy of the settings
 * under their own name, which is shorter: a copy is one value to the
 * compiler, so the torn edge's slope, which is asked of the GPU and so may
 * be reached only by what is the same at every pixel, would be refused for
 * being reached through the edge's style, a material's or not.
 */
const PAGE_OWN: readonly [string, string][] = [
	["sk.ink.rgb", "inkNow"],
	["sk.style.x", "styleNow.x"],
	["sk.style.y", "styleNow.y"],
	["sk.wash.", "washNow."],
	["sk.hatch.z", "bandsNow"],
	["sk.style.z", "layersNow.x"],
	["sk.layers.x", "linesLaid"],
	["sk.layers.y", "layersNow.y"],
	["sk.layers.z", "layersNow.z"],
	["sk.hatch.x", "shadeNow.x"],
	["sk.light.x", "shadeNow.y"],
	["sk.spot.w", "shadeNow.z"],
	["sk.light.z", "shadeNow.w"],
	["sk.spot.rgb", "spotNow.rgb"],
	["sk.palette.w", "spotNow.w"],
	["sk.palette.", "paletteNow."],
	["sk.focus.w", "paletteNow.w"],
	["sk.boil.", "boilNow."],
];

/** The same for the lines' own part of the page, whose settings are their owner's (PAGE_SLOT). */
const LINES_OWN: readonly [string | RegExp, string][] = [
	["i32(sk.pen.x + 0.5)", "i32(penNow + 0.5)"],
	["sk.ink.rgb", "lineInk"],
	["sk.ink.a", "lineTint"],
	["sk.spot.w", "lineContrast"],
	["sk.light.z", "lineAerial"],
	[/\bstray\b/g, "lineStray"],
	[/\bhand\b/g, "lineHand"],
	[/\blifted\b/g, "lineLifted"],
];

/** Before the lines: the hand's waver and lifts again, where a line's owner boils other than what lies here. */
const PAGE_LINES_BOIL = /* wgsl */ `	var lineHand = hand;
	var lineStray = stray;
	var lineLifted = lifted;
	if (any(lineBoil.xyz != boilNow.xyz)) {
		lineHand = sk.line.y * (1.0 - sk.style.w) + lineBoil.x * 0.3;
		lineStray = (twoNoises(q * 0.035 + lineBoil.yz) - 0.5) * lineHand * 5.0 * unit;
		lineLifted = twoNoises(q * 0.05 + 3.3 + lineBoil.yz).x * 0.6 + twoNoises(q * 0.21 + lineBoil.yz).y * 0.4;
	}
`;

/** After them: a pixel that is line more than not is in its owner's palette, so an outline is not half in each. */
const PAGE_LINES_PALETTE = /* wgsl */ `	if (ink * laid * linesLaid > 0.5) {
		paletteNow = linePalette;
	}
`;

/**
 * Neon's glow as a bloom: its colour bled into the wet paper round it. Read
 * off its place by the page's slow noises, so its edge is no even ring;
 * more of it where the paper pools; and grainy in the paper's valleys as
 * the paper granulates. Dropped into a wash still wet, a colour pushes
 * what was there aside: so the page goes toward the glow's hue on the bare
 * paper, lighter than a dark wash round it, and not toward light added to
 * it. At its rim, where a bloom dries last, the pigment gathers in a tide mark.
 * Laid by as much as the page is painted there, as its colour is.
 */
const PAGE_BLOOM = /* wgsl */ `	if (sk.aged.z > 0.0 && sk.aged.w > 0.0) {
		let run = (twoNoises(q * 0.012 + 2.7) - 0.5) * 34.0 * unit + (vec2f(slow, slower) - 0.5) * 40.0 * unit;
		let off = p + run;
		if (all(off >= sk.glow.xy) && all(off < sk.glow.zw)) {
			let to = off / sk.size.xy;
			let light = (textureSampleLevel(glowIn, filtered, to, 0.0).rgb * ${GLOW_NARROW.weight}
				+ textureSampleLevel(glowWide, filtered, to, 0.0).rgb * ${GLOW_WIDE.weight}) * sk.aged.w;
			let shone = pow(clamp(light, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
			let most = max(shone.r, max(shone.g, shone.b));
			let pooled = slowCloud(q * 0.009 + 5.5);
			let feathered = twoNoises(q * 0.06 + 14.1).y;
			// Only where the glow itself reaches: the far tail of its wide blur,
			// a few hundredths of the display's range across a whole frame,
			// was raised by the root below and the page's noises into tide
			// marks far from any Neon.
			let reached = smoothstep(0.03, 0.12, most);
			let wet = clamp(pow(most, 0.6) * sk.aged.z * reached * (0.6 + (pooled - 0.5) * 1.5 + (feathered - 0.5) * 0.5), 0.0, 1.0);
			let rim = smoothstep(0.05, 0.13, wet) * (1.0 - smoothstep(0.13, 0.3, wet));
			let grains = 1.0 + (0.5 - height) * 1.8 * sk.sheet.x;
			let laid = clamp(smoothstep(0.08, 0.75, wet) * grains, 0.0, 1.0);
			let hue = shone / max(most, 1e-3);
			// Only where the page is painted: past its edge, a distance or a
			// focus the paper is bare, and a bloom there was colour on a sheet
			// with none (a capture, 19 Dec 2026).
			page = mix(page, paper * mix(vec3f(1.0), hue, 0.85), laid * 0.9 * paint);
			page *= mix(vec3f(1.0), mix(hue, hue * hue, 0.5), rim * 0.45 * grains * paint);
		}
	}
`;

/**
 * The extended page's last lines: what is kept is the frame's own pixel, to
 * the bit where it is wholly kept. Within the page alone: past its edge a
 * kept part fades to the paper with everything else.
 */
const PAGE_KEPT = /* wgsl */ `	let left = max(keptHere * edged, alone);
	let shown = mix(frame, page, sk.style.z * (1.0 - left));
	return vec4f(select(shown, frame, left >= 1.0), 1.0);`;

/**
 * The page's shader. `extended`: the page that reads each pixel's slot, and
 * so draws a material its own way or leaves it as the frame has it, and
 * that reads Neon's glow for its bloom. A module of its own, made the first
 * time a page asks for either: the page without them reads no texture more
 * and does no work more than it did before there were any. `oil`: the
 * extended page that can lay oil too (sketchOil.ts), a third module, for a
 * page with ShadingStyle Oil on it or on a part.
 */
export function sketchbookPageWgsl(extended = false, oil = false): string {
	const plain = pageWgsl(extended, oil);
	if (!extended) return plain;
	const page = oil ? oilPageWgsl(plain, PAGE_SLOT) : plain;
	// Everything after the slot is read: see PAGE_OWN. The lines' own part
	// first, whose ink and style are their owner's (PAGE_SLOT).
	const from = page.indexOf(PAGE_SLOT) + PAGE_SLOT.length;
	const linesFrom = page.indexOf(PAGE_LINES_FROM, from);
	const linesTo = page.indexOf(PAGE_LINES_TO, linesFrom);
	const own = (text: string) =>
		PAGE_OWN.reduce((done, [was, now]) => done.replaceAll(was, now), text);
	const lines = LINES_OWN.reduce(
		(done, [was, now]) => done.replaceAll(was, now),
		page
			.slice(linesFrom, linesTo)
			.replace(PAGE_LINE_STRENGTH, `${PAGE_LINE_STRENGTH.slice(0, -1)} * lineOn;`),
	);
	return (
		// The marks' functions, before the page's own: a boil is the look's there too.
		page.slice(0, from).replaceAll("sk.boil.", "boilNow.") +
		own(page.slice(from, linesFrom)) +
		PAGE_LINES_BOIL +
		own(lines) +
		PAGE_LINES_PALETTE +
		own(page.slice(linesTo))
	);
}

/** Where the page's lines begin and end: their ink and style read at their owner (PAGE_SLOT). */
const PAGE_LINES_FROM = "\tlet pen = i32(sk.pen.x + 0.5);";
const PAGE_LINES_TO = "\t// The lines' layer, over the other two.";
/** A line's strength there: none where its owner's LineStyle is None. */
const PAGE_LINE_STRENGTH = "let strength = max(found - lineAir * 0.22, 0.0);";

/** The wash's border's reads: see where the page takes it. */
const PAGE_BORDER = `abs(luma(textureSampleLevel(washIn, filtered, washUv + vec2f(span.x, 0.0), 0.0).rgb)
			- luma(textureSampleLevel(washIn, filtered, washUv - vec2f(span.x, 0.0), 0.0).rgb))
		+ abs(luma(textureSampleLevel(washIn, filtered, washUv + vec2f(0.0, span.y), 0.0).rgb)
			- luma(textureSampleLevel(washIn, filtered, washUv - vec2f(0.0, span.y), 0.0).rgb))`;
/** Where the pen lifts: see where the page takes it. */
const PAGE_LIFTED =
	"twoNoises(q * 0.05 + 3.3 + sk.boil.yz).x * 0.6 + twoNoises(q * 0.21 + sk.boil.yz).y * 0.4";

/**
 * `lean`: the page that skips what it will multiply by none (the wash's
 * border, the pen's lifts and the lines) where a setting says so, at a
 * branch: oil's, whose preset lays no lines and no pigment, and which those
 * reads were a quarter of. The other pages read them whatever: on Dawn the
 * branches cost the default page some 4% (22 Dec 2026), as much as they saved.
 */
function pageWgsl(extended: boolean, lean: boolean): string {
	return /* wgsl */ `${SKETCHBOOK_COMMON}
${styleConstants("HATCH", SKETCHBOOK_HATCH_STYLES)}
${styleConstants("PEN", SKETCHBOOK_LINE_STYLES)}
${styleConstants("PALETTE", SKETCHBOOK_PALETTES)}
@group(0) @binding(1) var colourIn: texture_2d<f32>;
@group(0) @binding(2) var filtered: sampler;
@group(0) @binding(3) var edgesIn: texture_2d<f32>;
@group(0) @binding(4) var washIn: texture_2d<f32>;
@group(0) @binding(5) var depthKept: texture_2d<f32>;
@group(0) @binding(6) var keptIn: texture_2d<f32>;
@group(0) @binding(7) var paperIn: texture_2d<f32>;
@group(0) @binding(8) var tiled: sampler;
@group(0) @binding(9) var spreadIn: texture_2d<f32>;
@group(0) @binding(14) var bleedIn: texture_2d<f32>;
// The sun's shadow maps as the view reads them (SketchbookSunMaps): each
// cascade's matrix, how far from the eye each reaches, a texel's width in
// each with whether they are on, and where the shadows fade out. The soft
// cascade's part is the view's alone.
struct SunMaps {
	views: array<mat4x4f, 3>,
	far: vec4f,
	texel: vec4f,
	softView: mat4x4f,
	soft: vec4f,
	soft2: vec4f,
	fade: vec4f,
}
@group(0) @binding(16) var sunMaps: texture_depth_2d_array;
@group(0) @binding(17) var sunCompare: sampler_comparison;
@group(0) @binding(18) var<uniform> sunU: SunMaps;

/** Where this step of a boil reads the hatching's waver from: set once a pixel, nothing where nothing boils. */
var<private> boilAt: vec2f;
${extended ? PAGE_EXTENDED_BINDINGS : ""}
/** The hatching's style at this pixel: the page's, or its material's own. */
var<private> hatchNow: i32;

const PAPER_SIZE = ${SKETCHBOOK_PAPER_SIZE}.0;

/** The paper's height from 0 to 1, a texel of it to a pixel of a view 1080 high. */
fn paperHeight(q: vec2f) -> f32 {
	return textureSampleLevel(paperIn, tiled, q / PAPER_SIZE, 0.0).r;
}

/** The slow cloud, from 0 to 1, one of its largest features a unit. */
fn slowCloud(c: vec2f) -> f32 {
	return textureSampleLevel(paperIn, tiled, c / 16.0, 0.0).g;
}

/** Two plain noises from 0 to 1, one feature a unit. */
fn twoNoises(c: vec2f) -> vec2f {
	return textureSampleLevel(paperIn, tiled, c / 64.0, 0.0).ba;
}

fn unfold(e: vec2f) -> vec3f {
	let f = e * 2.0 - 1.0;
	var n = vec3f(f, 1.0 - abs(f.x) - abs(f.y));
	let t = max(-n.z, 0.0);
	n.x += select(t, -t, n.x >= 0.0);
	n.y += select(t, -t, n.y >= 0.0);
	return normalize(n);
}

fn turn(p: vec2f, angle: f32) -> vec2f {
	let c = cos(angle);
	let s = sin(angle);
	return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

/**
 * How much of the sun reaches a surface, 1 in its light and 0 in its
 * shadow, from the place's own maps: the map that holds this distance,
 * looked up once, the point pushed out along the normal as the view's own
 * lookup pushes it (webgpu.ts's cascadeSees). The map's one compare is four
 * texels blended, which is edge enough under strokes. turned: the normal
 * along the sun. Whole past the maps, eased in so their end is no line.
 */
fn sunReaches(p: vec3f, n: vec3f, turned: f32, away: f32) -> f32 {
	let on = sk.light.y > 0.5 && sunU.texel.w > 0.5 && sunU.texel.w < 1.5;
	let ends = select(sunU.far.z, min(sunU.far.z, sunU.fade.y), sunU.fade.y > 0.0);
	if (!on || away >= ends) {
		return 1.0;
	}
	let k = select(select(2, 1, away < sunU.far.y), 0, away < sunU.far.x);
	let texel = sunU.texel[k];
	let slope = sqrt(max(1.0 - turned * turned, 0.0));
	let c = sunU.views[k] * vec4f(p + n * texel * (0.5 + slope), 1.0);
	let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	let seen = textureSampleCompareLevel(sunMaps, sunCompare, uv, k, c.z - 0.00005);
	let eases = select(ends * 0.85, min(sunU.fade.x, ends * 0.85), sunU.fade.y > 0.0);
	return mix(seen, 1.0, smoothstep(eases, ends, away));
}

/**
 * Pencil strokes along x, one to a unit of y, for a darkness from 0 to 1.
 * Each row has a place in the order they are drawn in, so a darker tone has
 * every stroke of a lighter one and more: tones nest, and a stroke comes in
 * or goes out alone as the tone changes. grain is how many rows a pixel
 * covers: past about a third the strokes are too fine to draw, and their
 * mean tone is drawn instead.
 */
fn strokes(q: vec2f, dark: f32, grain: f32) -> f32 {
	let y = q.y + (valueNoise(q * vec2f(0.11, 0.6) + boilAt) - 0.5) * 0.9;
	let row = floor(y);
	let order = hash1(vec2f(row, 7.0));
	let drawn = smoothstep(order * 0.8, order * 0.8 + 0.15, dark);
	// Where the pencil lifts: more of the stroke left in a darker tone.
	let lifts = valueNoise(vec2f(q.x * 0.09 + order * 41.0, row * 3.7) + boilAt);
	let kept = smoothstep(0.3, 0.5, lifts + dark * 0.45);
	let width = mix(0.13, 0.3, dark);
	let soft = clamp(grain * 0.6, 0.02, 0.5);
	let stroke = 1.0 - smoothstep(width - soft, width + soft, abs(fract(y) - 0.5));
	let mean = dark * 0.5;
	return mix(drawn * kept * stroke, mean, smoothstep(0.2, 0.4, grain));
}

/**
 * Dots, one to a cell a unit and a quarter across and off its middle, for a
 * darkness from 0 to 1. Each cell has its place in the order, as a stroke's
 * row has, so tones nest; a dot is larger in a darker tone.
 */
fn dots(q: vec2f, dark: f32, grain: f32) -> f32 {
	let g = q * 0.8;
	let cell = floor(g);
	let order = hash1(cell + 3.0);
	var middle = 0.5 + (vec2f(hash1(cell + 17.0), hash1(cell + 41.0)) - 0.5) * 0.44;
	if (sk.boil.w > 0.0) {
		// A boil: each dot a little off its place, elsewhere at each step.
		let moved = cell * 0.71 + boilAt;
		middle += (vec2f(valueNoise(moved), valueNoise(moved + 31.7)) - 0.5) * 0.4 * sk.boil.x;
	}
	let drawn = smoothstep(order * 0.85, order * 0.85 + 0.1, dark);
	let radius = mix(0.16, 0.34, dark);
	let fine = grain * 0.8;
	let soft = clamp(fine * 0.7, 0.03, 0.5);
	let spot = 1.0 - smoothstep(radius - soft, radius + soft, distance(fract(g), middle));
	return mix(drawn * spot, dark * 0.4, smoothstep(0.2, 0.4, fine));
}

/**
 * One loop of a scribble: how far a point of a row is from an ellipse's
 * outline, the ellipse leaning as a hand's loops do and wider than its
 * cell, so each runs into the next. k is which cell's, beside the point's.
 */
fn loopAt(f: vec2f, cell: vec2f, k: f32) -> f32 {
	let id = cell + vec2f(k, 0.0);
	let a = hash1(id + 5.0);
	let b = hash1(id + 23.0);
	let d = f - vec2f(k + 0.5 + (a - 0.5) * 0.5, 0.5 + (b - 0.5) * 0.2);
	let radii = vec2f(mix(0.55, 0.9, b), mix(0.28, 0.42, a));
	return abs(length(vec2f(d.x - d.y * 0.6, d.y) / radii) - 1.0) * radii.y;
}

/**
 * Loops in rows, for a darkness from 0 to 1: each row its place in the
 * order, as a stroke's has, so tones nest; the rows pushed about by a slow
 * noise, which is what makes them loose, and left off where it lifts the
 * pencil.
 */
fn scribble(q: vec2f, dark: f32, grain: f32) -> f32 {
	let push = twoNoises(q * 0.17 + boilAt) - 0.5;
	let g = q * vec2f(0.5, 0.36) + push * vec2f(0.9, 0.7);
	let row = floor(g.y);
	let order = hash1(vec2f(row, 11.0));
	let drawn = smoothstep(order * 0.6, order * 0.6 + 0.15, dark);
	let x = g.x + order * 9.7;
	let cell = vec2f(floor(x), row);
	let f = vec2f(fract(x), fract(g.y));
	let near = min(loopAt(f, cell, 0.0), min(loopAt(f, cell, -1.0), loopAt(f, cell, 1.0)));
	let width = mix(0.04, 0.065, dark);
	let fine = grain * 0.45;
	let soft = clamp(fine * 0.6, 0.012, 0.5);
	let stroke = 1.0 - smoothstep(width - soft, width + soft, near);
	let kept = smoothstep(0.22, 0.42, push.y + 0.5 + dark * 0.4);
	return mix(drawn * kept * stroke, dark * 0.45, smoothstep(0.2, 0.4, fine));
}

/**
 * A woodcut's cuts along x, for a darkness from 0 to 1: lens-shaped, each
 * pointed at both ends, in rows a unit and two thirds apart. A cut is as
 * wide as the tone is dark, and in the darkest nearly meets the next row's,
 * a hair of paper left between; in a light tone the cuts thin, and some go.
 */
fn woodcut(q: vec2f, dark: f32, grain: f32) -> f32 {
	let g = q * vec2f(0.12, 0.6);
	let y = g.y + (valueNoise(q * vec2f(0.05, 0.21) + boilAt) - 0.5) * 0.5;
	let row = floor(y);
	let x = g.x + hash1(vec2f(row, 19.0)) * 13.0;
	let id = vec2f(floor(x), row);
	let order = hash1(id + 2.0);
	let along = fract(x);
	// A cut's length is its own; its outline a parabola each side of its middle.
	let reach = mix(0.7, 1.0, hash1(id + 31.0));
	let lens = max(1.0 - pow(abs(along * 2.0 - 1.0) / reach, 2.0), 0.0);
	let drawn = smoothstep(order * 0.45, order * 0.45 + 0.1, dark);
	let breadth = mix(0.03, 0.42, pow(dark, 1.3)) * lens * drawn;
	let fine = grain * 0.6;
	let soft = clamp(fine * 0.35, 0.012, 0.5);
	let cut = smoothstep(breadth + soft, breadth - soft, abs(fract(y) - 0.5)) * step(1e-4, breadth);
	return mix(cut, dark * 0.6, smoothstep(0.3, 0.5, fine));
}

/**
 * Strokes along rows a style bends, for a darkness from 0 to 1: as
 * \`strokes\`, each row its place in the order so tones nest, but the row's
 * middle where \`bent\` (q.y bent by the style) is a half, and a pixel's
 * distance across a stroke its distance in rows times \`across\`, so a steep
 * stroke is as wide on the surface as a level one. \`dash\`: the share of
 * each row's length laid, in dashes a row's own; 1, unbroken but where the
 * pen lifts. Too fine to draw, their mean tone.
 */
fn bentStrokes(q: vec2f, bent: f32, across: f32, dark: f32, grain: f32, dash: f32) -> f32 {
	let y = bent + (valueNoise(q * vec2f(0.11, 0.6) + boilAt) - 0.5) * 0.5;
	let row = floor(y);
	let order = hash1(vec2f(row, 7.0));
	let drawn = smoothstep(order * 0.8, order * 0.8 + 0.15, dark);
	// Rows a pixel, across the stroke.
	let fine = grain / across;
	var kept = 1.0;
	if (dash < 1.0) {
		// Dashes two units and a half apart with their gaps, the row's own way
		// along; a darker tone's the lighter's lengthened, so tones nest.
		let along = q.x / 2.6 + hash1(vec2f(row, 23.0)) * 7.0;
		let blur = clamp(grain / 2.6 * 0.6, 0.01, 0.5);
		kept = clamp((dash * 0.5 - abs(fract(along) - 0.5)) / (2.0 * blur) + 0.5, 0.0, 1.0);
	} else {
		let lifts = valueNoise(vec2f(q.x * 0.09 + order * 41.0, row * 3.7) + boilAt);
		kept = smoothstep(0.3, 0.5, lifts + dark * 0.45);
	}
	let width = mix(0.13, 0.3, dark) * mix(0.55, 1.0, across);
	let soft = clamp(fine * 0.6, 0.02, 0.5);
	let stroke = 1.0 - smoothstep(width - soft, width + soft, abs(fract(y) - 0.5) * across);
	return mix(drawn * kept * stroke, dark * 0.5 * dash, smoothstep(0.2, 0.4, fine));
}

/**
 * Wavy strokes: Parallel's, each row bent in one gentle wave along it, all
 * the rows alike so they stay parallel. \`rows\` and \`shift\`: the rows that
 * many to a unit and moved, the wave the same on the surface.
 */
fn wavy(q: vec2f, rows: f32, shift: f32, dark: f32, grain: f32) -> f32 {
	let bend = sin(q.x * 0.6 + sin(q.y * 0.05) * 1.3) * 0.4;
	return bentStrokes(vec2f(q.x, q.y * rows), (q.y + bend) * rows + shift, 1.0, dark, grain * rows, 1.0);
}

/**
 * Zigzag strokes: rows nine units apart in five, each sharp back and forth,
 * a turn every eleven tenths of a row and nineteen twentieths of a row
 * high: each leg steep across its row whichever way the rows run on the
 * page, so no pair of legs lies along the screen's rows and columns as a
 * staircase.
 */
fn zigzag(q: vec2f, dark: f32, grain: f32) -> f32 {
	let g = q / 1.8;
	let tooth = abs(fract(g.x / 1.1) - 0.5) * 2.0;
	// The stroke's slope along the row, the same on every leg.
	let steep = 0.95 * 2.0 / 1.1;
	return bentStrokes(g, g.y + (tooth - 0.5) * 0.95, inverseSqrt(1.0 + steep * steep), dark, grain / 1.8, 1.0);
}

/**
 * An engraving's lines along x, for a darkness from 0 to 1: rows two thirds
 * of a unit apart, every one of them there and each as wide as the tone is
 * dark, a hair in the lights and nearly closed in the darkest, as a burin's
 * cut swells as it is pressed. Gently curved, and on the plate: a boil
 * leaves them. Each line is taken over a pixel's width across it, so a thin
 * one is a faint grey and not a broken one; too fine to draw, their mean.
 */
fn engraving(q: vec2f, dark: f32, grain: f32) -> f32 {
	let g = q / 0.66;
	let y = g.y + sin(g.x * 0.09 + sin(g.y * 0.07) * 1.1) * 0.35;
	let fine = grain / 0.66;
	let d = abs(fract(y) - 0.5);
	let spread = 0.44 * pow(dark, 1.2);
	let soft = clamp(fine * 0.5, 0.02, 0.5);
	let line = clamp((min(d + soft, spread) - max(d - soft, -spread)) / (2.0 * soft), 0.0, 1.0);
	return mix(line, min(2.0 * spread, 1.0), smoothstep(0.25, 0.45, fine));
}

/**
 * A print's screen, for a darkness from 0 to 1: a dot at each crossing of a
 * grid, an eighth of a turn round, the dot's area as the tone's darkness:
 * nearly half its cell in the darkest, which is about the ink the other
 * styles lay. The grid is on the place as the other marks are. On the page
 * itself, as a printer's screen is, the dots stood still while the picture
 * moved under them, and every surface swam through them as the camera went.
 * A dot is at each whole number, so the grid twice as coarse has every
 * other dot of this one where it is: as the distance doubles, half the dots
 * go and the rest grow, and none moves. Too fine to draw, their mean tone.
 */
fn screenDots(q: vec2f, dark: f32, grain: f32) -> f32 {
	let g = turn(q, 0.7854) / 0.9;
	let radius = sqrt(dark) * 0.39;
	let fine = grain / 0.9;
	let soft = clamp(fine * 0.6, 0.02, 0.5);
	let spot = smoothstep(radius + soft, radius - soft, distance(fract(g + 0.5), vec2f(0.5)));
	return mix(spot, dark * 0.48, smoothstep(0.3, 0.5, fine)) * smoothstep(0.0, 0.06, dark);
}

/**
 * The plane a surface's marks are laid on, by the axis it most nearly
 * faces, each way of facing with its own direction of stroke.
 */
fn markPlane(here: vec3f, normal: vec3f) -> vec2f {
	let axes = abs(normal);
	var plane = turn(here.xz, 0.35);
	if (axes.x > axes.y && axes.x > axes.z) {
		plane = turn(here.zy, 0.9);
	} else if (axes.z > axes.y) {
		plane = turn(here.xy, -0.8);
	}
	return plane;
}

/** Across a coloured pencil's strokes on a surface: the place's measure that counts them, studs to one. */
fn pencilAcross(p: vec3f, normal: vec3f) -> f32 {
	return turn(markPlane(p, normal), 1.1).y;
}

/**
 * A coloured pencil's ridge from 0 to 1 across strokes along x, one to a
 * unit of y, wavering as a hand's. blend: how far toward the strokes twice
 * as far apart, which are every other one of these where it lies, so with
 * distance half the strokes go and none moves; their waver goes over to the
 * coarser set's with them.
 */
fn pencilRidge(q: vec2f, blend: f32) -> f32 {
	let slow = vec2f(0.07, 0.2);
	let waver = mix(valueNoise(q * slow) - 0.5, (valueNoise(q * 0.5 * slow) - 0.5) * 2.0, blend) * 0.6;
	let y = q.y + waver;
	return mix(abs(fract(y) - 0.5), abs(fract(y * 0.5) - 0.5), blend) * 2.0;
}

/**
 * Contour's plane: strokes run where one of the place's axes holds its
 * value on the surface, the axis the surface is most nearly along. That is
 * up for anything that stands, so a wall's strokes are level and a column's
 * ring it; a floor's run one way, and a barrel lying along x or z is
 * ringed too. The other number is how far along a stroke, taken off the
 * axes so that few walls hold it still.
 */
fn contourPlane(here: vec3f, normal: vec3f) -> vec2f {
	let a = abs(normal);
	// Up first and then x, by a little, so a flat face's rebuilt normal does not choose between two.
	if (a.y - 0.06 <= a.x && a.y - 0.06 <= a.z) {
		return vec2f(here.x * 0.94 + here.z * 0.34, here.y);
	}
	if (a.x - 0.03 <= a.z) {
		return vec2f(here.z * 0.94 + here.y * 0.34, here.x);
	}
	return vec2f(here.x * 0.94 + here.y * 0.34, here.z);
}

/**
 * A tone sheet's pattern, for a tone from 0 (black) to 1 (white): how far
 * inside its ink a point of the sheet is, in cells, and under 0 outside it.
 * Four sheets, each of one density and nothing between them: dots a tenth
 * of the sheet, dots a quarter, ruled lines two fifths, and for the darkest
 * a sheet three fifths black with white dots left in it. Which sheet is
 * the tone's alone, so one ends and the next begins at a hard edge where
 * the tone passes a mark. The lights have no sheet: see where it is laid.
 *
 * \`blend\` takes the pattern to the same one twice the size, with no grey
 * on the way: one dot in four grows to the larger's as the other three
 * close, by as much each as keeps the ink they cover between them the
 * same; a ruled sheet's every other line widens as the rest thin.
 */
fn toneSheet(g: vec2f, tone: f32, blend: f32) -> f32 {
	let cell = floor(g);
	// Which cells' marks close: all but those even both ways, where the larger pattern's lie.
	let odd = cell - 2.0 * floor(cell * 0.5);
	if (tone >= 0.2 && tone < 0.34) {
		let grown = 0.2 * (1.0 + blend) - abs(fract(g.y * 0.5 + 0.25) - 0.5) * 2.0;
		let closed = 0.2 * (1.0 - blend) - abs(fract(g.y) - 0.5);
		return max(grown, select(-1.0, closed, odd.y > 0.5));
	}
	var radius = select(0.178, 0.282, tone < 0.5);
	if (tone < 0.2) {
		radius = 0.357;
	}
	let grown = radius * sqrt(1.0 + 3.0 * blend) - distance(fract(g * 0.5 + 0.25), vec2f(0.5)) * 2.0;
	let closed = radius * sqrt(1.0 - blend) - distance(fract(g), vec2f(0.5));
	let spot = max(grown, select(-1.0, closed, odd.x + odd.y > 0.5));
	return select(spot, -spot, tone < 0.2);
}

/**
 * Focus lines: thin strokes from the screen's edges toward a point, each a
 * wedge that narrows to nothing where it stops short of it. A ring round
 * the point cut into \`count\` parts, one stroke at most to a part: which
 * parts have one, where in the part it lies, how wide it is and how far in
 * it runs are the part's own, and none of them the frame's, so the strokes
 * stand still. \`off\` is the pixel from the point, in half heights.
 */
fn focusStrokes(off: vec2f, count: f32, seed: f32, breadth: f32) -> f32 {
	let far = length(off);
	let round = (atan2(off.y, off.x) / 6.2831853 + 0.5) * count;
	let part = floor(round);
	let drawn = step(hash1(vec2f(part, seed)), sk.focus.x * 0.85);
	let lies = hash1(vec2f(part, seed + 3.0));
	let begins = sk.focus.z * (1.0 + hash1(vec2f(part, seed + 5.0)) * 0.9);
	// As wide as its part's share of the ring where it is whole, a wedge
	// toward the point; narrowed again to its tip over half a height.
	let wide = breadth * mix(0.35, 1.0, lies) * clamp((far - begins) / 0.5, 0.0, 1.0);
	let across = abs(fract(round) - 0.5 - (lies - 0.5) * 0.5);
	// A pixel, in parts of the ring here.
	let pixel = count / (6.2831853 * max(far, 1e-3) * sk.size.y * 0.5);
	return drawn * clamp((wide - across) / pixel + 0.5, 0.0, 1.0) * step(begins, far);
}

/** A colour of three bytes kept in one number (red lowest), each part from 0 to 1. */
fn threeBytes(c: f32) -> vec3f {
	let blue = floor(c / 65536.0);
	let green = floor((c - blue * 65536.0) / 256.0);
	return vec3f(c - blue * 65536.0 - green * 256.0, green, blue) / 255.0;
}

/** The shade's marks in the hatching's style: dark the tone's darkness, over what of it is darkest. */
fn marks(q: vec2f, dark: f32, over: f32, grain: f32) -> f32 {
	let style = hatchNow;
	if (style == HATCH_STIPPLE) {
		return max(dots(q, dark, grain), dots(turn(q, 0.7) * 1.31 + 7.3, over, grain * 1.31));
	}
	if (style == HATCH_PARALLEL || style == HATCH_CONTOUR) {
		// The strokes between, the same way: nearly twice as many in the darkest.
		return max(strokes(q, dark, grain), strokes(q * vec2f(1.0, 1.83) + vec2f(3.0, 0.37), over, grain * 1.83));
	}
	if (style == HATCH_SCRIBBLE) {
		// A second layer across the first, smaller, in the darkest.
		return max(scribble(q, dark, grain), scribble(turn(q, 1.9) * 1.3 + 9.0, over, grain * 1.3));
	}
	if (style == HATCH_WOODCUT) {
		return woodcut(q, dark, grain);
	}
	if (style == HATCH_WAVY) {
		// The strokes between, as Parallel's, bent the same way.
		return max(wavy(q, 1.0, 0.0, dark, grain), wavy(q, 1.83, 0.37, over, grain));
	}
	if (style == HATCH_ZIGZAG) {
		// A second zigzag across the first in the darkest.
		return max(zigzag(q, dark, grain), zigzag(turn(q, 1.2) + 7.0, over, grain));
	}
	if (style == HATCH_ENGRAVING) {
		// Crossed in the darkest by a second set, lighter, as a plate's shadows are.
		return max(engraving(q, dark, grain), engraving(turn(q, 0.55) + 3.0, over * 0.8, grain));
	}
	if (style == HATCH_CROSSCONTOUR) {
		// Round the form, then along it too from a third of the dark on.
		let along = clamp((dark - 0.3) * 1.45, 0.0, 1.0);
		return max(strokes(q, dark, grain), strokes(q.yx + vec2f(13.0, 5.0), along, grain));
	}
	if (style == HATCH_DASHED) {
		// Parallel's rows, broken into dashes; the rows between in the darkest, dashed too.
		return max(
			bentStrokes(q, q.y, 1.0, dark, grain, mix(0.5, 0.82, dark)),
			bentStrokes(q * vec2f(1.0, 1.83), q.y * 1.83 + 0.37, 1.0, over, grain * 1.83, mix(0.5, 0.82, over)),
		);
	}
	// The crossing a patch at a time: whole only where the tone is darkest.
	let clump = valueNoise(q * 0.09 + 4.7);
	let crossing = clamp(over * 2.2 - clump * 1.2, 0.0, 1.0);
	return max(strokes(q, dark, grain), strokes(turn(q, 1.25) + 13.0, crossing, grain));
}

/**
 * Paper that has aged, for a page-anchored place q and where on the screen
 * it is. Yellowed all over a little and most toward its edges, where air
 * and light reach a sheet first; a few faint stains with a tide mark at
 * their rims, as tea dries; and foxing, small rust-brown spots, each cell
 * of the page with one or none, more of them the older the sheet.
 */
fn agedPaper(paper: vec3f, q: vec2f, uv: vec2f, height: f32) -> vec3f {
	let age = sk.aged.x;
	let outward = abs(uv * 2.0 - 1.0);
	let uneven = slowCloud(q * 0.0027 + vec2f(21.7, 3.1));
	let rim = smoothstep(0.45, 1.05, max(outward.x, outward.y) + (uneven - 0.5) * 0.5);
	var tone = mix(vec3f(1.0), vec3f(0.96, 0.9, 0.76), age * (0.3 + 0.7 * rim));
	let blot = slowCloud(q * 0.0014 + vec2f(40.3, 12.9)) + (twoNoises(q * 0.02 + 11.0).x - 0.5) * 0.03;
	let level = mix(0.74, 0.65, age);
	let within = smoothstep(level, level + 0.015, blot);
	let tide = within * (1.0 - smoothstep(level + 0.015, level + 0.045, blot));
	tone *= mix(vec3f(1.0), vec3f(0.84, 0.72, 0.52), age * (within * 0.1 + tide * 0.2));
	// Foxing comes in patches, where the sheet was damp: few spots between them.
	let damp = smoothstep(0.42, 0.62, slowCloud(q * 0.0041 + vec2f(7.9, 27.3)));
	let cell = floor(q / 31.0);
	let middle = (cell + 0.5 + (vec2f(hash1(cell + 7.0), hash1(cell + 53.0)) - 0.5) * 0.8) * 31.0;
	let wide = hash1(cell + 29.0);
	let across = mix(1.2, 5.0, wide * wide * wide);
	let spot = (1.0 - smoothstep(across * 0.25, across, distance(q, middle) + (height - 0.5) * 3.0))
		* step(hash1(cell + 91.0), age * (0.04 + 0.3 * damp));
	tone *= mix(vec3f(1.0), vec3f(0.78, 0.56, 0.36), spot * mix(0.25, 0.5, hash1(cell + 61.0)));
	return paper * tone;
}

/**
 * A sheet once folded down its middle and opened again: the crease a
 * little off upright and not quite straight, the paper rising to it from
 * both sides, so one side is lit and the other in shade; and along the
 * crease itself the fibres pressed dark, broken to white on the peaks.
 */
fn foldShade(q: vec2f, height: f32) -> f32 {
	let size = sk.size.xy / sk.fade.w;
	let d = (q.x - size.x * 0.5) - (q.y - size.y * 0.5) * 0.03
		+ (slowCloud(vec2f(q.y * 0.003, 3.3)) - 0.5) * 5.0;
	let rise = exp(-abs(d) / 26.0) * select(-0.085, 0.05, d > 0.0);
	let pressed = exp(-d * d / 2.2) * (0.1 - smoothstep(0.55, 0.8, height) * 0.16);
	return 1.0 + rise - pressed;
}

/** How many of a view 1080 high's pixels the bleed texture is across: one to a texel. */
const BLEED_ACROSS = ${SKETCHBOOK_BLEED_SIZE}.0;
/** And the droplet texture: a texel and a quarter to each, so the largest drop is some forty pixels across its middle. */
const DROPLETS_ACROSS = ${SKETCHBOOK_DROPLETS_SIZE * 1.25}.0;
/** How high red's 1 is in the droplet texture, in pixels of a view 1080 high. */
const DROPLET_HEIGHT = ${SKETCHBOOK_DROPLET_HEIGHT * 1.25};

/**
 * The edge fade's shapes after Selection, each a measure from 0 at its edge
 * to 1 at the furthest from it. Splash: a blob, as a quick sketch's
 * vignette is, its lobes the effect's own (Sketch.shape.w) and still on the
 * screen. Diagonal: painted in from the lower left, toward the upper right,
 * across the screen's own diagonal. Horizon: about the horizon's line
 * (Sketch.shape.w), fading sooner up into the sky than down to the ground
 * before the camera. Grounded: from the bottom up, toward the top.
 */
fn laterShape(uv: vec2f) -> f32 {
	if (sk.shape.x > 7.5) {
		return uv.y;
	}
	if (sk.shape.x > 6.5) {
		let below = uv.y - sk.shape.w;
		return 1.0 - select(-below * 2.8, below * 1.8, below > 0.0);
	}
	if (sk.shape.x > 5.5) {
		let wide = sk.size.x / sk.size.y;
		return clamp(((1.0 - uv.x) * wide * wide + uv.y) / (wide * wide + 1.0), 0.0, 1.0);
	}
	let seed = sk.shape.w * 16.0;
	let off = uv * 2.0 - 1.0;
	let round = length(off);
	let lobes = slowCloud(off / max(round, 1e-4) * 0.85 + vec2f(seed, seed * 0.618 + 3.1));
	let wobble = slowCloud(off * 1.6 + vec2f(seed * 0.618 + 7.7, seed));
	let reach = 0.8 + (lobes - 0.5) * 1.6 + (wobble - 0.5) * 0.5;
	return 1.0 - round / max(reach, 0.2);
}

/**
 * Where a painted region meets one left a drawing (TransitionStyle), at a
 * measure t past the border in the meeting's widths (TransitionWidth): 0 at
 * the border, 1 a width past it, under 0 within what is painted. How much
 * is painted, and how far the pen carries on (Hatched). aa: a pixel, in
 * widths. Soft: let fade over the width, the page's slow unevenness in it.
 * Ragged: a wash's hard broken edge, somewhere within the width by the
 * page's slow breaks and the paper's tooth. Hard: cut at the border.
 * Hatched: the colour cut at the border, the hatching carried on over the
 * width and thinning away. Each reads only what the page has worked out
 * already here (slow, broken, tooth): no noise of its own.
 */
fn meeting(t: f32, aa: f32, slow: f32, broken: f32, tooth: f32) -> vec2f {
	let px = clamp(aa * 1.5, 1e-4, 0.5);
	if (sk.blend.x > 3.5) {
		let carry = 1.0 - smoothstep(0.0, 1.0, t + (slow - 0.5) * 0.2);
		return vec2f(1.0 - smoothstep(-px, px, t), carry * step(0.0, t));
	}
	if (sk.blend.x > 2.5) {
		return vec2f(1.0 - smoothstep(-px, px, t), 0.0);
	}
	if (sk.blend.x > 1.5) {
		let edge = t - 0.5 + broken * 0.8 + (slow - 0.5) * 0.4 + tooth * 0.1;
		return vec2f(1.0 - smoothstep(-px, px, edge), 0.0);
	}
	return vec2f(1.0 - smoothstep(0.0, 1.0, t + (slow - 0.5) * 0.3), 0.0);
}

@fragment fn fsPage(@builtin(position) at: vec4f) -> @location(0) vec4f {
${extended ? PAGE_SLOT : ""}	hatchNow = i32(sk.style.x + 0.5);
	let p = at.xy;
	let uv = p / sk.size.xy;
	let unit = sk.fade.w;
	let q = p / unit;
	let height = paperHeight(q);
	let tooth = (height - 0.5) * sk.paper.w;
	let slow = slowCloud(q * 0.006);
	let slower = slowCloud(q * 0.0023 + 9.1);
	let coat = sk.style.y > 0.5 && sk.style.y < 1.5;
	let pencil = sk.style.y > 1.5 && sk.style.y < 2.5;
	let gouache = sk.style.y > 2.5 && sk.style.y < 3.5;
	let inkWash = sk.style.y > 3.5 && sk.style.y < 4.5;
	let marker = sk.style.y > 4.5 && sk.style.y < 5.5;
	let pastel = sk.style.y > 5.5 && sk.style.y < 6.5;
	let screentone = sk.style.y > 6.5;
	// What covers the paper, and what is laid thin enough to be its colour over the paper's.
	let covers = coat || gouache || pastel;

	// The surface here.
	let pixel = vec2i(p);
	let depth = textureLoad(depthKept, pixel, 0).r;
	let sky = depth <= 0.0;
	let here = placeAt(p, depth);
	let away = select(distance(here, sk.eye.xyz), 1e9, sky);
	let edge = textureLoad(edgesIn, pixel, 0);
	let normal = unfold(edge.yz);
	// Aerial perspective: how far what is here is lightened for its distance, the sky wholly.
	let air = sk.light.z * (1.0 - exp(-away * sk.light.w));
	boilAt = sk.boil.yz * sk.boil.w;

	// How much is painted here: less toward the screen's edges (the border
	// broken as a loaded brush leaves it, and dry over the paper's peaks),
	// less with distance; or, with the selection alone painted, the selection alone.
	let outward = abs(uv * 2.0 - 1.0);
	var field = 1.0 - pow(pow(outward.x, 4.0) + pow(outward.y, 4.0), 0.25);
	// The other shapes: how far in from the screen's edges, in half heights
	// each way, so a margin is as wide at the sides as at the top.
	let margin = (1.0 - outward) * vec2f(sk.size.x / sk.size.y, 1.0);
	if (sk.shape.x > 4.5) {
		field = laterShape(uv);
	} else if (sk.shape.x > 3.5) {
		// Away from the selection, and in from the screen's edges as Margins
		// is, so a page about something by the frame's edge does not run into it.
		let near = textureSampleLevel(spreadIn, filtered, uv, 0.0).r;
		let about = max(1.0 - sqrt(clamp(1.0 - near, 0.0, 1.0)), textureLoad(keptIn, pixel, 0).r);
		field = min(about, min(min(margin.x, margin.y), 1.0));
	} else if (sk.shape.x > 2.5) {
		field = min(margin.y, 1.0);
	} else if (sk.shape.x > 1.5) {
		field = min(length(margin) * 0.4, 1.0);
	} else if (sk.shape.x > 0.5) {
		field = min(min(margin.x, margin.y), 1.0);
	}
	if (sk.edge.x < 1.0 && (sk.shape.x < 0.5 || (sk.shape.x > 3.5 && sk.shape.x < 5.5) || (sk.shape.x > 6.5 && sk.shape.x < 7.5))) {
		// A border not yet at its full width, of a shape whose measure is under
		// 0 within the screen (Ellipse's corners, what is away from the
		// selection, Splash's blob, Horizon's sky and ground): its measure taken
		// toward one that is 0 only at the screen's edges, Margins' (Bands' for
		// Horizon), by as much as the border falls short. So a little of it is a
		// thin border round the screen, and the shape comes in as it grows.
		let rim = select(min(min(margin.x, margin.y), 1.0), min(margin.y, 1.0), sk.shape.x > 6.5);
		field = mix(rim, max(field, -sk.edge.x), sk.edge.x);
	}
	let inward = field - sk.layers.w;
	let band = max(sk.fade.x * 0.6, 1e-4);
	let broken = slowCloud(turn(q, 0.5) * vec2f(0.004, 0.011)) - 0.5;
	let ragged = inward + broken * band * 1.3 + (slow - 0.5) * band * 0.5;
	// A wash ends at a hard edge, not a gradient: narrow, and dry at its rim.
	let brushed = ragged + tooth * band * 0.35;
	var paint = select(1.0, smoothstep(band * 0.6, band * 0.72, brushed), sk.fade.x > 0.0);
	var drawnTo = select(1.0, smoothstep(band * 0.05, band * 0.5, ragged), sk.fade.x > 0.0);
	// The other ways a painting ends. past: pixels of a view 1080 high into
	// the torn sheet from its tear, and 1e9 where nothing is torn.
	var past = 1e9;
	// How far a wash's colour is darkened where it dried last (Bleed, Taped);
	// how far past the colour's edge the pen goes on, from 0 there to 1 where
	// it stops (Hatched); and what of the page a kept part ends by, where not
	// by what is painted (under 0).
	var dried = 0.0;
	var penOut = 0.0;
	var edgedAt = -1.0;
	let edging = select(0.0, sk.sheet.w, sk.fade.x > 0.0);
	if (edging > 3.5) {
		// The later styles. Each ends about where Ragged's edge lies, by its
		// slow breaks: e is how far in from there, in the band's widths.
		let e = (ragged - band * 0.66) / band;
		let solid = smoothstep(band * 0.6, band * 0.72, ragged);
		if (edging > 8.5) {
			// Watercolour: drops of water let fall along the wash's edge
			// (Ragged's) while it was wet, each a bloom. A drop carries the wash
			// past the edge by as much as it stands high there (the droplet
			// texture's red), so the edge is a run of round lobes of every size,
			// overlapping; and as far inside it, so a bloom is whole across the
			// edge. Its water pushed the pigment out: its middle paler, its rim
			// darker where the pigment dried, and a line where it met another
			// bloom (green); and a little colour run on past the rim, paler as
			// it goes. Fixed to the screen as the paper is, and its widths those
			// of the border as it has grown (Sketch.edge).
			let drop = textureSampleLevel(bleedIn, tiled, q / DROPLETS_ACROSS, 0.0);
			// The view's pixels in from the edge, and how far a drop stands past
			// it. The finer derivatives: a coarse one is a quad's, and steps the
			// rim of a lobe in blocks of two pixels.
			let inPx = e / max(length(vec2f(dpdxFine(e), dpdyFine(e))), 1e-6);
			// Drops stand only along the edge: none where the border has been
			// moved in past everything (EdgeFade toward 1), a band's width and
			// more from where it was.
			let lobe = drop.r * DROPLET_HEIGHT * unit * sk.edge.x * smoothstep(-1.5, -1.0, e);
			let wet = inPx + lobe;
			// A pixel's width of softening, in the measure as it changes here: a
			// drop's side is steep, more than a pixel's worth of wet to a pixel.
			// Held to four: where the edge's own measure barely changes (a
			// shape's middle) a pixel is millions of pixels from it, and its
			// neighbour's softening would take that whole.
			let across = clamp(length(vec2f(dpdxFine(wet), dpdyFine(wet))), 1.0, 4.0);
			let inside = smoothstep(-0.5, 0.5, wet / across);
			// The bloom: inside, as far in as the drop stands out.
			let bloom = select(0.0, 1.0 - smoothstep(lobe * 0.7, lobe + 1.0, inPx), lobe > 0.5);
			let pale = bloom * smoothstep(0.1, 0.85, drop.a) * mix(0.3, 0.6, drop.b);
			let run = (1.0 - smoothstep(0.0, (2.0 + 6.0 * drop.b) * unit * sk.edge.x + 0.5, -wet)) * (1.0 - inside);
			paint = max(inside * (1.0 - pale), run * (0.3 + height * 0.3));
			// Darker where the water's pigment dried: at the lobes' rim, a few
			// pixels in from it, and along a bloom's lines.
			let atRim = clamp(wet + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.5, 3.5 * unit * sk.edge.x + 0.6, wet));
			dried = max(atRim * (0.7 + (height - 0.5) * 0.4), drop.g * bloom * 0.55);
			edgedAt = solid;
		} else if (edging > 7.5) {
			// Stipple: the colour breaks into dots toward its edge, fewer and
			// smaller the further out, until there are none. One dot a cell or
			// none, wholly within its cell.
			let g = q / 6.5;
			let cell = floor(g);
			let centre = cell + 0.5 + (vec2f(hash1(cell + 3.1), hash1(cell + 17.7)) - 0.5) * 0.36;
			let left = clamp((e + 0.9) / 1.2, 0.0, 1.0);
			let radius = mix(0.13, 0.32, left);
			let dotted = select(0.0, 1.0, hash1(cell + 41.3) < left * left) * clamp((radius - distance(g, centre)) * 6.5 * unit + 0.5, 0.0, 1.0);
			let whole = smoothstep(0.15, 0.35, e);
			paint = max(whole, dotted);
			edgedAt = whole;
		} else if (edging > 6.5) {
			// Hatched: the colour ends at Ragged's edge, and the pen goes on past
			// it, the hatching (the page's own, in its style) laid over a light
			// tone of its own there and thinning away over a band's width.
			penOut = clamp(-e / 1.1 + (slow - 0.5) * 0.25, 0.0, 1.0);
			drawnTo = 1.0 - smoothstep(0.55, 0.95, penOut + (twoNoises(q * 0.02 + 6.4).x - 0.5) * 0.3);
		} else if (edging > 5.5) {
			// Dry: a brush running out of paint as it nears the edge. The colour
			// skips, caught only on the tooth's peaks, in streaks along the
			// paper's grain across the screen, and more of the paper shows the
			// further out until the brush is dry.
			let grain = paperHeight(vec2f(q.x * 0.07, q.y * 0.85) + 17.0) * 0.75 + height * 0.25;
			let load = slowCloud(vec2f(q.x * 0.0021, q.y * 0.045) + 8.2);
			let left = e * 1.4 + 0.45 + (load - 0.5) * 1.1;
			paint = smoothstep(0.0, 0.2, left - (1.0 - grain) * 0.8);
			edgedAt = solid;
		} else if (edging > 4.5) {
			// Taped: masking tape laid along the edge and peeled away after. A
			// crisp edge where the tape's was, its slow breaks and the tooth not
			// in it; the wash a little darker where it stood against the tape;
			// and here and there, where the tape did not hold, a seep wicked a
			// few pixels under it. px: the view's pixels in from the tape's edge.
			let slope = max(length(vec2f(dpdx(inward), dpdy(inward))), 1e-6);
			let px = (inward - band * 0.66) / slope;
			let tape = clamp(px + 0.5, 0.0, 1.0);
			let loose = smoothstep(0.68, 0.86, twoNoises(q * 0.018 + 4.1).x);
			let veins = textureSampleLevel(bleedIn, tiled, q / BLEED_ACROSS, 0.0).r;
			// Its widths in pixels as wide as the border has grown.
			let grown = px / unit / max(sk.edge.x, 1e-3);
			let seep = loose * smoothstep(0.0, 0.2, veins * 1.4 - 0.2 + grown / 9.0);
			paint = max(tape, seep * 0.7);
			dried = (1.0 - smoothstep(0.5, 3.0, grown)) * tape * 0.6 + seep * (1.0 - tape) * 0.5;
			drawnTo = tape;
			edgedAt = tape;
		} else {
			// Bleed: the wash run into wet paper. Its own edge Ragged's, the
			// tooth not in it, as the paper was wet; past it the colour wicked
			// out along the paper's fibres in branching channels (the bleed
			// texture), the strongest furthest, paler and softer the further
			// they go; and darker at the rim, where the wash dried last: most
			// where the wash itself ends, little at the channels' tips.
			let veins = textureSampleLevel(bleedIn, tiled, q / BLEED_ACROSS, 0.0).r;
			let wet = e + max(veins * 0.7 - 0.12, 0.0);
			let out = smoothstep(0.0, 0.6, -e);
			// The view's pixels in from where it is wet to.
			let px = wet / max(length(vec2f(dpdx(wet), dpdy(wet))), 1e-6);
			paint = smoothstep(-0.5, 0.5 + out * 7.0 * unit * sk.edge.x, px) * mix(1.0, 0.5, out);
			// Near its edge by the measure too: within, where a channel's steep
			// sides make the pixels' measure short, is not near it.
			dried = clamp(px + 0.5, 0.0, 1.0) * (1.0 - smoothstep(1.0, 5.0, px / unit / max(sk.edge.x, 1e-3)))
				* (1.0 - smoothstep(0.02, 0.06, wet)) * (1.0 - out * 0.75);
			edgedAt = solid;
		}
	} else if (edging > 2.5) {
		// Soft: let fade, with only the page's slow unevenness in it.
		let faded = inward + (slow - 0.5) * band * 0.5;
		paint = smoothstep(band * 0.15, band * 1.2, faded);
		drawnTo = smoothstep(0.0, band * 0.6, faded);
	} else if (edging > 1.5) {
		// Brushed: long streaks along the stroke, fine ones within them, and
		// the tooth, which a brush nearly dry rides over.
		let along = turn(q, 0.12);
		let streak = slowCloud(vec2f(along.x * 0.0011, along.y * 0.043) + 3.7);
		let bristle = paperHeight(vec2f(along.x * 0.035, along.y * 1.1));
		let dry = inward + (streak - 0.5) * band * 1.5 + (bristle - 0.5) * band * 0.8
			+ tooth * band * 0.6;
		paint = smoothstep(band * 0.5, band * 0.8, dry);
	} else if (edging > 0.5) {
		// Torn: the border's slow shape, gentler, with a fine jag on it. How
		// far a pixel is past the tear is that measure over how fast it
		// changes a pixel here; where it hardly changes, nothing is near.
		let jag = (twoNoises(q * 0.017 + 1.9).x - 0.5) * 0.32 + (twoNoises(q * 0.08 + 5.0).y - 0.5) * 0.06;
		let tear = inward + (broken * 0.7 + jag) * band - band * 0.6;
		let slope = max(length(vec2f(dpdx(tear), dpdy(tear))), 2.0 / sk.size.y);
		past = tear / slope / unit;
		// The painted face comes away short of the tear in places, by a width of its own.
		let core = (max(13.0 * twoNoises(q * 0.022 + 8.3).y - 4.0, 0.0) + (height - 0.5) * 2.0) * sk.edge.x;
		paint = smoothstep(core, core + 1.5, past);
		drawnTo = paint;
	}
	// How much of the page is here by its edge alone: what is left as the
	// place draws it, or painted alone, ends where the page does.
	let edged = select(paint, edgedAt, edgedAt >= 0.0);
	// Where a painted region meets one left a drawing, other than as each
	// border was drawn (TransitionStyle Automatic): see meeting. carried:
	// how far Hatched's pen goes on past the colour there; between: a soft
	// meeting is partway here, where no wash's rim gathers.
	var carried = 0.0;
	var between = false;
	let softly = sk.blend.x > 0.5 && sk.blend.x < 1.5;
	if (sk.fade.y > 0.0) {
		if (sk.blend.x < 0.5) {
			let reach = away * (1.0 + (slow - 0.5) * 0.5);
			paint *= 1.0 - smoothstep(sk.fade.y * 0.85, sk.fade.y * 1.1, reach + tooth * sk.fade.y * 0.1);
		} else {
			// From DistanceFade on, over a share of it.
			let wide = max(sk.blend.y * sk.fade.y, 1e-3);
			let met = meeting((away - sk.fade.y) / wide, away * sk.eye.w / wide, slow, broken, tooth);
			carried = max(carried, met.y * paint);
			between = between || (softly && met.x > 0.0 && met.x < 1.0);
			paint *= met.x;
		}
	}
	if (sk.shape.y > 0.0) {
		// A focus: painted whole within its radius of the point ahead (a
		// ball), or of the distance (a band), and left a drawing outside. It
		// ends as a wash does, at a hard broken edge and not a gradient,
		// about a tenth as far again past it as its far side is from the
		// eye, and nowhere inside it. The sky is past any focus.
		var beyond = abs(away - sk.shape.y) - sk.shape.z;
		if (sk.focal.w > 0.5) {
			beyond = select(distance(here, sk.focal.xyz) - sk.shape.z, 1e9, sky);
		}
		if (sk.blend.x < 0.5) {
			// The edge is a line where painting stops, broken by up to a few
			// dozen pixels either way: measured in pixels from where the depth
			// crosses it, and not in studs. In studs the break was a band
			// tens of studs deep, and a wall or a floor lying in that band
			// was painted and left in screen-sized blotches.
			let outside = max(beyond, 0.0);
			let over = max((sk.shape.y + sk.shape.z) * 0.25, 1.0);
			let past = outside - over * 0.475;
			// Studs a pixel, no steeper than the pixel's own distance from the
			// edge allows: across a silhouette the depth jumps, and both sides
			// past the edge must not draw a painted line along it.
			let slope = min(max(length(vec2f(dpdx(past), dpdy(past))), 1e-5), abs(past) / 0.75 + 1e-5);
			let scale = sk.size.y / 1080.0;
			// The break, held within 7.5% of the edge's room in studs: on a floor
			// seen edge-on a few dozen pixels are many studs, and the break would
			// reach into the focus.
			let breakPx = (broken * 0.8 + (slow - 0.5) * 0.4) * 48.0 * scale + tooth * 6.0 * scale;
			let reach = over * 0.075 / slope;
			let edgePx = past / slope + clamp(breakPx, -reach, reach);
			paint *= 1.0 - smoothstep(-1.5, 1.5, edgePx);
		} else {
			// From the ball's surface (the band's sides) out, over a share of
			// how far its far side is from the eye.
			let wide = max(sk.blend.y * (sk.shape.y + sk.shape.z), 1e-3);
			let met = meeting(beyond / wide, away * sk.eye.w / wide, slow, broken, tooth);
			carried = max(carried, met.y * paint);
			between = between || (softly && met.x > 0.0 && met.x < 1.0);
			paint *= met.x;
		}
	}
	if (sky && sk.sky.w > 0.5 && sk.sky.w < 1.5) {
		// The sky left bare paper.
		paint = 0.0;
	}
	// The selection, where the page leaves it alone: what is being worked on
	// is seen as the place draws it, by as much of the pixel as is its own.
	// Past the page's edge it is the bare paper as the rest is.
	var alone = 0.0;
	if (sk.fade.z > 2.5) {
		// The selection alone left a drawing, as the rest is under PaintOnly,
		// and the rest painted as it would be.
		let picked = textureLoad(keptIn, pixel, 0).r;
		if (sk.blend.z > 0.5) {
			// Meeting the selection's drawing a width out from it, the
			// selection's spread saying how far (in half heights).
			let wide = max(sk.blend.y, 1e-3);
			let off = sqrt(clamp(1.0 - textureSampleLevel(spreadIn, filtered, uv, 0.0).r, 0.0, 1.0));
			let met = meeting(1.0 - off / wide, 2.0 / sk.size.y / wide, slow, broken, tooth);
			carried = max(carried, met.y * paint * (1.0 - picked));
			between = between || (softly && met.x > 0.0 && met.x < 1.0);
			paint *= met.x;
		}
		paint *= 1.0 - picked;
	} else if (sk.fade.z > 1.5) {
		alone = textureLoad(keptIn, pixel, 0).r * edged;
	} else if (sk.fade.z > 0.5) {
		// The selection alone painted: whole wherever it is on the page, as
		// it is what is being worked on, and the rest a drawing.
		var near = textureLoad(keptIn, pixel, 0).r;
		if (sk.blend.z > 0.5) {
			// Meeting the rest's drawing, from the selection out a width.
			let wide = max(sk.blend.y, 1e-3);
			let off = sqrt(clamp(1.0 - textureSampleLevel(spreadIn, filtered, uv, 0.0).r, 0.0, 1.0));
			let met = meeting(off / wide, 2.0 / sk.size.y / wide, slow, broken, tooth);
			carried = met.y * (1.0 - near) * edged;
			between = softly && met.x > 0.0 && met.x < 1.0;
			// Hatched's colour stops at the selection itself: the spread, a
			// few rows high, is whole a texel round it.
			near = select(max(near, met.x), near, sk.blend.x > 3.5);
		}
		paint = near * edged;
	}

	// The colour: the frame's, flattened toward the wash. The wash is read a
	// little off its place, the other way from the lines, so colour stops
	// short of a line here and runs over it there.
	let warp = twoNoises(q * 0.035 + sk.boil.yz) - 0.5;
	// The waver and the lifts are the screen's: steadied while the camera moves (Sketch.style.w).
	// A boil's share of them is not. Steadying is for a waver that stands
	// on the screen while a line crosses it; a boil's is drawn anew at every
	// step wherever the line is, which is what was asked for, moving or not.
	let hand = sk.line.y * (1.0 - sk.style.w) + sk.boil.x * 0.3;
	let stray = warp * hand * 5.0 * unit;
	let frame = textureLoad(colourIn, pixel, 0).rgb;
	let washUv = uv - stray * 0.6 / sk.size.xy;
	let washed = textureSampleLevel(washIn, filtered, washUv, 0.0).rgb;
	// A flat coat and pencil half as far: their edges are their own, not a
	// wash's. A marker less still, its edges crisp; gouache further, its shapes flat.
	var flatten = select(sk.wash.x, sk.wash.x * 0.5, coat || pencil);
	if (marker) {
		flatten = sk.wash.x * 0.3;
	}
	if (gouache || screentone) {
		flatten = min(sk.wash.x * 1.4, 1.0);
	}
	var colour = mix(frame, washed, flatten);
	if (sky && sk.sky.w > 1.5) {
		// The sky one soft wash of its tone, laid as any colour is.
		colour = sk.sky.rgb;
	}
	// What the colour is made from, for a coat's limit: see heldTo.
	let given = colour;
	let lit = luma(washed);
	// A wash's border: where the blurred frame changes across a few pixels.
	// Oil's page (lean) reads it only where it is laid by, a wash's pigment
	// (below) or gouache: elsewhere it is multiplied by none. See pageWgsl.
	let span = 3.0 * unit / sk.size.xy;
${
	lean
		? `\tvar border = 0.0;\n\tif (gouache || (sk.wash.z > 0.0 && !(coat || pencil || marker || pastel || oil))) {\n\t\tborder = ${PAGE_BORDER};\n\t}`
		: `\tlet border = ${PAGE_BORDER};`
}

	// Tones gathered into a few steps: softly in a wash, hard and whole in a
	// flat coat, not at all in pencil. A marker's are as hard, each a pen of
	// its own; ink is let down to a few dilutions; gouache is mixed to a
	// few; pastel is rubbed, and has none.
	let tone = max(luma(colour), 1e-4);
	let hard = coat || marker;
	let steps = select(5.0, 4.0, hard || inkWash);
	let within = fract(tone * steps);
	let rise = select(smoothstep(0.35, 0.65, within), smoothstep(0.44, 0.56, within), hard);
	let stepped = (floor(tone * steps) + rise) / steps;
	var gathered = select(select(sk.hatch.z, 0.0, pencil || pastel), max(sk.hatch.z, 0.8), hard);
	if (inkWash || gouache) {
		gathered = max(sk.hatch.z, 0.55);
	}
	colour *= mix(1.0, max(stepped, 0.5 / steps) / tone, gathered);
	// Thinned: dark tones most, as paint let down with water (its hue kept,
	// the hatching left to say how dark it was), then every tone a little
	// toward white, which is the paper showing through. A flat coat is not
	// thinned at all, nor gouache; pencil is always light. Ink keeps more
	// of its darks, being all a study in it has; a marker nearly all.
	var thin = select(select(sk.wash.w, max(sk.wash.w, 0.5), pencil), 0.0, coat || gouache);
	if (inkWash || pastel) {
		thin = sk.wash.w * 0.5;
	}
	if (marker) {
		thin = sk.wash.w * 0.3;
	}
	let thinned = mix(tone, 0.42 + 0.58 * tone, thin);
	colour = min(colour * (thinned / tone), vec3f(1.0));
	let firstStep = 0.5 / steps;
	if (tone < firstStep) {
		// Below the first step the two lifts above, each by its share of the
		// tone, came to hundreds of times a near-black's colour: the frame's
		// last bits of it (0, 1, 1 of 255) were raised whole to full cyan,
		// blue or magenta, and a darker pixel came out lighter than one less
		// dark (a capture, 20 Dec 2026). Here the step's tone is thinned, and
		// raised in grey: the colour by no more than at the first step, so
		// it is as continuous there and its hue the frame's.
		let toned = mix(tone, firstStep, gathered);
		let raised = mix(toned, 0.42 + 0.58 * toned, thin);
		colour = clamp(vec3f(raised) + (given - vec3f(luma(given))) * (raised / firstStep), vec3f(0.0), vec3f(1.0));
	}
	colour = mix(colour, vec3f(1.0), 0.1 * thin);
	var chroma = select(select(sk.wash.y, sk.wash.y - 0.1, pencil), 0.1, coat);
	if (marker) {
		chroma = sk.wash.y + 0.35;
	}
	if (gouache) {
		chroma = sk.wash.y + 0.2;
	}
	// A paper that drinks colour leaves it greyer.
	chroma -= sk.sheet.z * 0.6;
	colour = clamp(mix(vec3f(luma(colour)), colour, 1.0 + chroma), vec3f(0.0), vec3f(1.0));
	if (inkWash) {
		// The tones alone, in the ink: as dark as the ink where the tone is
		// black, as clear as water where it is white.
		colour = mix(sk.ink.rgb, vec3f(1.0), luma(colour));
	}
	if (gouache) {
		// Matte: its darks chalky, its lights short of white. Lighter where
		// one shape meets the next, the paint thinner at a stroke's side; and
		// uneven as a brush leaves it, in long streaks.
		let stroke = slowCloud(turn(q, -0.4) * vec2f(0.0016, 0.021) + 6.1);
		colour = colour * 0.84 + 0.09;
		colour = mix(colour, vec3f(1.0), smoothstep(0.015, 0.12, border) * 0.2 * sk.wash.x);
		colour *= 1.0 + (stroke - 0.5) * 0.14 + (slow - 0.5) * 0.06;
	}
	if (pastel) {
		// Chalk: every colour has white in it.
		colour = mix(colour, vec3f(1.0), 0.1);
	}
	// And leaves its darks weaker.
	colour = mix(colour, vec3f(1.0), sk.sheet.z * 0.22);

	// Pigment: a density about 1, more in the paper's valleys (most in dark
	// tones), uneven across the page, and gathered at a wash's border and at
	// the edge of what is painted. A wash's alone.
	// A wash let fade has no edge to gather at. The paper says how much
	// settles in its valleys; one that granulates little dries crisper at
	// a wash's border, the pigment carried there and not caught on the way.
	// The grain is the paper's, still on the screen while the place slides
	// under it: most of what shimmers in a wash as the camera moves, so it
	// is let down then with the hand's steadying, and whole at rest.
	let settled = sk.sheet.x * (1.0 - 0.75 * sk.style.w);
	let rim = smoothstep(0.0, 0.5, paint) * (1.0 - smoothstep(0.5, 1.0, paint))
		* select(1.0, 0.0, edging > 2.5 || between);
	let pigment = select(sk.wash.z, 0.0, coat || pencil || gouache || marker || pastel);
	var density = 1.0 + pigment * (
		(0.5 - height) * (0.5 + (1.0 - tone)) * 0.9 * settled
		+ (slower - 0.5) * 1.5 + (slow - 0.5) * 0.7
		+ smoothstep(0.015, 0.12, border) * 0.9 * mix(1.6, 1.0, min(sk.sheet.x, 1.0))
		+ rim * 0.5
	);
	if (marker) {
		// Strokes one way across the whole page, a nib wide, each a little
		// heavier or lighter than the last and darker where it laps the one
		// before. In the darks a second coat the other way, lapped as the first.
		let nib = 27.0;
		let stroked = turn(q, -0.5);
		// Not ruled: a hand's strokes drift, closer here and wider there.
		let first = stroked.y / nib + slow * 0.5 + broken * 0.7;
		let second = turn(q, 0.72).y / nib + slower * 0.5 - broken * 0.7;
		// A lap is the nib's width less the stroke's step: a sixth of it or so.
		let lap = smoothstep(0.66, 0.72, abs(fract(first) - 0.5) * 2.0);
		let lapped = smoothstep(0.66, 0.72, abs(fract(second) - 0.5) * 2.0);
		// The ink runs uneven along a stroke: fine streaks its own way.
		let streaks = paperHeight(vec2f(stroked.x * 0.018, stroked.y * 0.55) + 23.0);
		let again = 1.0 - smoothstep(0.24, 0.32, tone);
		density = 1.0 + (0.35 + sk.wash.z) * (
			lap * 0.28 + (hash1(vec2f(floor(first), 5.0)) - 0.5) * 0.26 + (streaks - 0.5) * 0.3
			+ again * (0.4 + lapped * 0.3 + (hash1(vec2f(floor(second), 9.0)) - 0.5) * 0.2)
		);
	}
	colour = clamp(colour * (1.0 - (1.0 - colour) * (density - 1.0)), vec3f(0.0), vec3f(1.0));
	if (dried > 0.0) {
		// Where a wash dried last its pigment gathered: darker in its own hue,
		// and a little darker whatever its hue.
		colour = clamp(colour * (1.0 - (1.0 - colour) * dried * 1.1) * (1.0 - dried * 0.09), vec3f(0.0), vec3f(1.0));
	}
	if (coat || gouache || marker) {
		// What steps tone into opaque coats is no more coloured than the frame
		// under it. A dark, strongly coloured surface (a deep blue has a
		// tenth of a grey's tone) was raised whole to its step, every part
		// by as much, and came out at full strength: flat electric blue
		// where the place was nearly black (a capture, 19 Dec 2026). Now the
		// step is raised in grey past the colour the frame has there.
		colour = heldTo(colour, given);
	}

	// Where the pen lifts, for the lines and a pencil's strokes: in oil's page
	// (lean) read only where either is laid.
${
	lean
		? `\tvar lifted = 0.0;\n\tif (pencil || sk.layers.x > 0.0) {\n\t\tlifted = ${PAGE_LIFTED};\n\t}`
		: `\tlet lifted = ${PAGE_LIFTED};`
}
	var paper = sk.paper.rgb * (1.0 + tooth * 0.14) * (0.985 + (slower - 0.5) * 0.03);
	if (sk.aged.x > 0.0) {
		paper = agedPaper(paper, q, uv, height);
	}
	var page = mix(paper, paper * colour, paint);
	if (coat || gouache) {
		// One coat that hides the paper: its white is white, and only a little of the tooth shows.
		page = mix(paper, colour * (1.0 + tooth * 0.05), paint);
	}
	if (pastel) {
		// Chalk catches the paper's peaks, and is pressed into its valleys
		// only for a dark tone; where it lies it covers. The grain twice: the
		// tooth, and the same paper read larger, for a stick's broad side. A
		// smooth paper takes it nearly even.
		let broad = paperHeight(q * 0.31 + 37.0);
		let pressed = 1.0 - tone;
		let caught = smoothstep(0.42 - pressed * 0.42, 0.6 - pressed * 0.35, height * 0.65 + broad * 0.35);
		let rubbed = 0.86 + (slow - 0.5) * 0.28;
		let cover = mix(1.0, caught, clamp(sk.paper.w * 1.7, 0.0, 1.0)) * rubbed;
		page = mix(paper, colour, paint * clamp(cover, 0.0, 1.0));
	}
	if (pencil) {
		// Strokes one way, wavering, three or so pixels apart; the pencil
		// skips the paper's valleys, and is pressed harder for a darker tone.
		let along = turn(q, -0.62);
		// The sky's strokes are the page's, and are held while the lines boil.
		var wavered = lifted;
		if (sk.boil.x > 0.0) {
			wavered = twoNoises(q * 0.05 + 3.3).x * 0.6 + twoNoises(q * 0.21).y * 0.4;
		}
		var ridge = abs(fract(along.y * 0.3 + (wavered - 0.5) * 0.8 + slow * 3.0) - 0.5) * 2.0;
		// Evened toward their mean while the camera moves, where they are the screen's.
		var evened = sk.style.w;
		if (!sky) {
			// On a surface the strokes are on the place, as the hatching's are,
			// and across them: they stay where they were laid while the camera
			// moves, so they are not evened for it. About as far apart on the
			// page at any distance, one set fading into the next.
			//
			// How far apart they are on the page is worked out for the way they
			// run, not for the surface's lean alone: a floor seen low squeezes
			// strokes that run across the view and leaves those that run away
			// from it as they were. squeeze is how many times more strokes a
			// pixel crosses than on a surface seen square on: the measure across
			// them, slid along the view's ray onto the surface.
			let rows = 3.8 * unit;
			let ray = normalize(here - sk.eye.xyz);
			let across = vec3f(
				pencilAcross(vec3f(1.0, 0.0, 0.0), normal),
				pencilAcross(vec3f(0.0, 1.0, 0.0), normal),
				pencilAcross(vec3f(0.0, 0.0, 1.0), normal),
			);
			let squeezed = length(across - normal * (dot(across, ray) / min(dot(normal, ray), -0.08)));
			let octave = log2(max(rows * away * sk.eye.w * clamp(squeezed, 0.5, 8.0), 1e-6));
			let on = turn(markPlane(here, normal), 1.1) / exp2(floor(octave));
			ridge = pencilRidge(on, fract(octave));
			// Squeezed past drawing, toward a floor's horizon: evened, as the sky's are moving.
			evened = smoothstep(5.0, 8.0, squeezed);
		}
		let pressed = 1.0 - tone;
		// The tooth the strokes skip over is the paper's, and stays on the
		// screen while they go with the place: most of what a pencilled wall
		// shimmers by as the camera moves. Let down then, as a wash's grain is.
		let skipped = mix(height, 0.5, select(0.0, sk.style.w, !sky));
		let laid = smoothstep(0.7 - pressed * 0.6, 1.0 - pressed * 0.45, ridge * 0.7 + skipped * 0.6);
		page = mix(paper, paper * colour, paint * mix(0.25, 1.0, mix(laid, 0.5, evened)));
	}
	if (screentone) {
		// Tone sheets: no colour, the tone alone in sheets of dots and lines
		// printed in the ink, cut to the shapes a wash would be laid in. A
		// lighter hand (the lift) leaves more of the page without one; the sky
		// has none, as a page's does unless it is drawn.
		//
		// On the place and not on the page, as the hatching is: on the plane
		// the surface faces, a cell twice as wide with each doubling of
		// distance, so a cell is four to eight pixels of a view 1080 high
		// anywhere and stays on its surface as the camera moves; wider still
		// on a surface seen edge-on, a floor's far side, or its dots would
		// close to a grey there. Between two sizes the pattern is not faded
		// into the next, which would grey it too: see toneSheet.
		let key = tone + sk.wash.w * 0.1;
		var cover = 0.0;
		if (!sky && key < 0.68) {
			let axes = abs(normal);
			var plane = here.xz;
			if (axes.x > axes.y && axes.x > axes.z) {
				plane = here.zy;
			} else if (axes.z > axes.y) {
				plane = here.xy;
			}
			let facing = dot(normal, normalize(sk.eye.xyz - here));
			let leaning = max(facing, 0.2);
			let wider = pow(leaning, -0.75);
			// Never finer than three of the view's own pixels: in a small view a screen closer than that is a grey.
			let across = max(4.0 * unit, 3.0);
			let octave = log2(max(across * away * sk.eye.w * wider, 1e-6));
			let blend = fract(octave);
			let inside = toneSheet(turn(plane, 0.7854) / exp2(floor(octave)), key, blend);
			// A pixel, in cells, the way the surface leans, by how far it truly
			// leans: past the cells' widening a floor's far side packs them
			// tighter still, toward none to a pixel at its horizon.
			let fine = exp2(blend) / (across * wider * max(facing, 1e-3));
			// What is seen of the sheet is its cells while the sizes are near,
			// and the larger's, twice as wide, as their dots take over: so a
			// pixel's share of what is seen changes little between two sizes.
			// Where a pixel nears half of one, two pixels to a cell, the dots
			// and the pixels beat in bands that swim as the camera moves
			// (moiré): the pattern is let go to its mean tone from a little
			// before that.
			let seen = fine * (1.0 - 0.5 * blend);
			var mean = select(0.1, 0.25, key < 0.5);
			if (key < 0.34) {
				mean = select(0.6, 0.4, key >= 0.2);
			}
			cover = mix(clamp(inside / fine + 0.5, 0.0, 1.0), mean, smoothstep(0.45, 0.7, seen));
		}
		page = mix(paper, sk.ink.rgb, cover * 0.94 * paint);
	}
	if (sk.sheet.y > 0.0 && !covers) {
		// A mid-tone paper under thin colour: white laid on where the frame
		// is light, on the paper's peaks and thinner in its valleys.
		let light = smoothstep(0.5, 0.86, lit) * sk.sheet.y;
		let chalked = light * smoothstep(0.3, 0.62, height + light * 0.25);
		page = mix(page, vec3f(0.98, 0.97, 0.94), chalked * 0.85 * paint);
	}
	if (sk.light.z > 0.0) {
		// Aerial perspective: the far is painted thinner, nearer the paper.
		page = mix(page, paper, air * 0.75);
	}
${extended ? PAGE_BLOOM : ""}	// The colour's layer, let down toward the bare paper. Whole, it is left
	// as it is and not mixed: a mix by 1 is not the same number to the last bit.
	page = select(mix(paper, page, sk.layers.z), page, sk.layers.z >= 1.0);
	let uncoloured = page;

	// Shade: by how dark the frame is here, and by a face turned from the sun
	// whatever its paint. Mapped on the place, on the plane the surface
	// faces, each way of facing with its own direction of stroke; the marks
	// twice as far apart with each doubling of distance, one set fading into
	// the next, so they are about as far apart on the page anywhere.
	let hatching = i32(sk.style.x + 0.5);
	if (sk.hatch.x > 0.0 && hatching != HATCH_NONE && !sky) {
		let facing = dot(normal, sk.sun.xyz);
		var shade = max(
			1.0 - smoothstep(0.08, 0.36, lit),
			sk.sun.w * (1.0 - smoothstep(-0.25, 0.2, facing)) * 0.75,
		);
		if (sk.light.x > 0.5) {
			// By light: what of the sun reaches the surface, by how it is turned
			// and by what stands between, and nothing of its paint. Short of the
			// darkest, which is kept for where two shadows would be.
			let turned = dot(normal, normalize(sk.sun.xyz));
			let reached = smoothstep(-0.05, 0.3, turned) * sunReaches(here, normal, turned, away);
			shade = (1.0 - reached) * 0.85;
		}
		// With aerial perspective, fewer strokes for the same shade.
		var dark = clamp(shade * (0.4 + sk.hatch.x) * (1.0 - air * 0.6), 0.0, 1.0);
		if (penOut > 0.0) {
			// Past the colour's edge (EdgeStyle Hatched): a light tone of its own
			// hatched just past it, and the shade's thinning away.
			let near = smoothstep(0.0, 0.12, penOut) * (1.0 - smoothstep(0.25, 0.9, penOut));
			dark = max(dark * (1.0 - smoothstep(0.35, 1.0, penOut)), 0.5 * near);
		}
		if (carried > 0.0) {
			// Past a colour's edge where a painted region meets a drawing
			// (TransitionStyle Hatched): a light tone of the pen's own, thinning
			// as the hatching does.
			dark = max(dark, 0.7 * carried);
		}
		var plane = markPlane(here, normal);
		if (hatching == HATCH_CONTOUR || hatching == HATCH_CROSSCONTOUR) {
			plane = contourPlane(here, normal);
		}
		// And further apart.
		let apart = sk.hatch.y * unit * (1.0 + air);
		let wanted = apart * away * sk.eye.w;
		let octave = log2(max(wanted, 1e-6));
		let spacing = exp2(floor(octave));
		let blend = fract(octave);
		let on = plane / spacing;
		// How many rows a pixel covers: more on a surface seen edge-on. Worked
		// out, not asked of the GPU, whose answer breaks at every silhouette.
		let leaning = max(dot(normal, normalize(sk.eye.xyz - here)), 0.25);
		let grain = exp2(blend) / apart / leaning;
		let over = clamp(dark * 2.0 - 1.0, 0.0, 1.0);
		// A print's marks are ink pressed on: whole, and over the paper's valleys too.
		let printed = hatching == HATCH_HALFTONE || hatching == HATCH_WOODCUT || hatching == HATCH_ENGRAVING;
		var hatch = 0.0;
		if (hatching == HATCH_HALFTONE) {
			// The coarser grid with no step aside: its dots are every other one of the finer.
			hatch = mix(screenDots(on, dark, grain), screenDots(on * 0.5, dark, grain * 0.5), blend) * sk.hatch.x;
		} else {
			let fine = marks(on, dark, over, grain);
			let coarse = marks(on * 0.5 + 5.0, dark, over, grain * 0.5);
			hatch = mix(fine, coarse, blend) * sk.hatch.x;
		}
		// A pencil skips the paper's valleys.
		let held = hatch * (1.0 - select(smoothstep(0.35, 0.75, (1.0 - height) * sk.paper.w * 1.6), 0.0, printed));
		var hatchInk = sk.ink.rgb;
		if (sk.spot.w > 0.5) {
			hatchInk = contrastInk(hatchInk, luma(uncoloured));
		}
		var lead = mix(hatchInk, page * 0.45, select(0.4, 0.12, printed));
		// A light ink is laid over the page, not darkened by it.
		let leadOver = lighterInk(hatchInk, page);
		if (leadOver > 0.0) {
			lead = mix(lead, hatchInk, leadOver);
		}
		let pressed = select(0.7, 0.9, printed);
		// Past the colour's edge, Hatched's pen as whole as within it.
		let inked = max(max(paint, carried), select(0.0, 1.0, penOut > 0.0));
		page = mix(page, lead, clamp(held * pressed * mix(0.3, 1.0, inked) * drawnTo * (1.0 - air * 0.4), 0.0, 1.0));
	}

	if (sk.palette.w > 0.0 && !sky) {
		// Spot blacks: the darkest of the shade filled with ink, their own
		// (SpotColor), and not hatched, to a hard edge. The tone is the
		// wash's, even within a surface, so a fill has a shape and no speckle.
		// Not by which way the face is turned: the normal is each triangle's
		// own, and dark ground was filled a triangle at a time. Part of the
		// shade's layer.
		let deep = 1.1 - lit;
		let mark = mix(1.02, 0.56, sk.palette.w) + (slow - 0.5) * 0.03;
		page = mix(page, sk.spot.rgb, smoothstep(mark - 0.006, mark + 0.006, deep) * 0.97 * smoothstep(0.35, 0.5, drawnTo));
	}

	// The hatching's layer, over the colour's.
	page = select(mix(uncoloured, page, sk.layers.y), page, sk.layers.y >= 1.0);
	let unlined = page;

	// The lines. In oil's page (lean) only where any are laid: with none the
	// page is as it was, their layer below laying none of them over it.
${lean ? "\tvar ink = 0.0;\n\tvar laid = 0.0;\n\tif (sk.layers.x > 0.0) {" : ""}
	// The lines: read softened, and off their place by a slow noise so they
	// waver as a hand does. Lighter where a second noise lifts the pen, and
	// where the paper is rough.
	let pen = i32(sk.pen.x + 0.5);
	// The lines' ink: LineColor, or by LineInk Contrast its counterpart where the page is dark.
	var lineHere = sk.ink.rgb;
	if (sk.spot.w > 0.5) {
		lineHere = contrastInk(lineHere, luma(uncoloured));
	}
	// A drafting pen follows a rule: it does not stray.
	let lineAt = (p + select(stray, vec2f(0.0), pen == PEN_TECHNICAL)) / sk.size.xy;
	let spread = 0.5 / sk.size.xy;
	let tap0 = textureSampleLevel(edgesIn, filtered, lineAt + vec2f(spread.x, spread.y), 0.0).ra;
	let tap1 = textureSampleLevel(edgesIn, filtered, lineAt + vec2f(-spread.x, spread.y), 0.0).ra;
	let tap2 = textureSampleLevel(edgesIn, filtered, lineAt + vec2f(spread.x, -spread.y), 0.0).ra;
	let tap3 = textureSampleLevel(edgesIn, filtered, lineAt + vec2f(-spread.x, -spread.y), 0.0).ra;
	let found = (tap0.x + tap1.x + tap2.x + tap3.x) * 0.25;
	// Aerial perspective for a line: as far as the nearer of the surfaces it
	// parts (the edges' alpha where the line is), so a near thing's outline
	// against the sky is not the sky's. The pen pressed less: thinner, the
	// faint lines gone, and what is left paler.
	var lineAir = 0.0;
	if (sk.light.z > 0.0) {
		let nearby = (tap0.x * tap0.y + tap1.x * tap1.y + tap2.x * tap2.y + tap3.x * tap3.y)
			/ max(tap0.x + tap1.x + tap2.x + tap3.x, 1e-4);
		let nearest = min(away, 12.0 / max(nearby * nearby, 1e-6));
		lineAir = sk.light.z * (1.0 - exp(-nearest * sk.light.w));
	}
	let strength = max(found - lineAir * 0.22, 0.0);
	let pressure = strength * (1.0 - hand * 0.9 * smoothstep(0.45, 0.8, lifted));
	${lean ? "" : "var "}ink = smoothstep(0.08, 0.55, pressure - (1.0 - height) * sk.paper.w * 0.22);
	// The ink takes the colour it lies on, darkened, so a thin post keeps its
	// brown between its two lines.
	// Under tone sheets there is no colour to take.
	let under = select(colour * colour * 0.45, lineHere, screentone);
	var lineColour = mix(lineHere, under, sk.ink.a);
	${lean ? "" : "var "}laid = 0.92;
	// How rough the paper is here whatever of its tooth is shown: what graphite, charcoal and a dry brush catch on.
	let rough = (0.5 - height) * (0.6 + sk.paper.w);
	if (pen == PEN_PENCIL) {
		// Graphite: grey whatever the ink, light, on the paper's peaks and not
		// in its valleys; lifted more often, and its pressure coming and going
		// along an edge, so a long one is not one even line.
		let press = mix(0.62, 1.0, smoothstep(0.3, 0.62, twoNoises(q * 0.013 + 7.7).x));
		let drawn = strength * press * (1.0 - (0.2 + hand * 0.9) * smoothstep(0.45, 0.8, lifted));
		ink = smoothstep(0.05, 0.42, drawn * (1.0 - rough * 2.6));
		lineColour = mix(mix(lineHere, vec3f(0.3, 0.3, 0.32), 0.6), under, sk.ink.a * 0.3);
		laid = 0.82;
	} else if (pen == PEN_CHARCOAL) {
		// Charcoal: the line again from further out, which is its thickness and
		// its softness, and that further ring pushed toward what lies behind,
		// as a finger smudges it off the form. Which way is behind is the way
		// nearness falls, from four of the depth's pixels.
		let most = vec2i(textureDimensions(depthKept)) - 1;
		let k = max(1, i32(round(2.0 * unit)));
		let nl = nearness(textureLoad(depthKept, clamp(pixel - vec2i(k, 0), vec2i(0), most), 0).r);
		let nr = nearness(textureLoad(depthKept, clamp(pixel + vec2i(k, 0), vec2i(0), most), 0).r);
		let nu = nearness(textureLoad(depthKept, clamp(pixel - vec2i(0, k), vec2i(0), most), 0).r);
		let nd = nearness(textureLoad(depthKept, clamp(pixel + vec2i(0, k), vec2i(0), most), 0).r);
		let fall = vec2f(nl - nr, nu - nd);
		let outward = fall / max(length(fall), max(max(nl, nr), max(nu, nd)) * 0.01 + 1e-12);
		let ring = (1.4 + sk.line.x) * unit;
		// Read from the other way: the smudge lies where the line is back toward the form.
		let back = lineAt - outward * ring * 0.8 / sk.size.xy;
		let w = ring / sk.size.xy;
		let smudge = (
			textureSampleLevel(edgesIn, filtered, back + vec2f(w.x, 0.0), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, back - vec2f(w.x, 0.0), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, back + vec2f(0.0, w.y), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, back - vec2f(0.0, w.y), 0.0).r
		) * 0.25;
		let drawn = (strength * 0.75 + smudge * 1.15) * (1.0 - hand * 0.5 * smoothstep(0.5, 0.85, lifted));
		ink = smoothstep(0.03, 0.8, drawn * (1.0 - rough * 2.8));
		lineColour = mix(lineHere * 0.8, under, sk.ink.a * 0.4);
		laid = 0.86;
	} else if (pen == PEN_BRUSH) {
		// A brush: the line again from further out, and inked where the two
		// together pass a mark, so a line is as wide as it is strong: a
		// silhouette bold, a crease fine and tapering out where it weakens.
		// Wider too for what is near (the edges' alpha), and as the brush is
		// pressed and let up along the stroke. Where it runs dry it leaves
		// ink on the paper's peaks alone.
		let nearby = textureSampleLevel(edgesIn, filtered, lineAt, 0.0).a;
		let ring = (1.0 + sk.line.x) * unit * mix(0.6, 1.25, nearby) / sk.size.xy;
		let about = (
			textureSampleLevel(edgesIn, filtered, lineAt + vec2f(ring.x, 0.0), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, lineAt - vec2f(ring.x, 0.0), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, lineAt + vec2f(0.0, ring.y), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, lineAt - vec2f(0.0, ring.y), 0.0).r
		) * 0.25;
		let swell = twoNoises(q * 0.017 + 5.1).y;
		let load = (strength * 0.6 + about * 1.5) * mix(0.75, 1.15, nearby) * mix(0.7, 1.3, swell);
		let dry = smoothstep(0.5, 0.78, lifted) * hand * 2.5;
		ink = smoothstep(0.36, 0.5, load - max(rough + 0.12, 0.0) * dry * 1.6);
		laid = 0.96;
	} else if (pen == PEN_TECHNICAL) {
		// A drafting pen: every line whole or not there, a crease as a
		// silhouette, in the ink's own colour, whatever the paper.
		ink = smoothstep(0.3, 0.46, strength);
		lineColour = lineHere;
		laid = 1.0;
	} else if (pen == PEN_GPEN) {
		// A flexible nib: its tines spread as it is pressed, so the line
		// swells, and close to a hair's width as it is let up. Read as a
		// brush's is, from further out and inked past a mark, but to a hard
		// edge and wider by far for what is near and for a silhouette than
		// for a crease, whose line is the hair alone and tapers out to
		// nothing. Wet ink: whole over the paper's tooth, never dry, and
		// darker than the ink's own colour laid thin.
		let nearby = textureSampleLevel(edgesIn, filtered, lineAt, 0.0).a;
		let ring = (0.7 + sk.line.x) * unit * mix(0.4, 1.35, nearby) / sk.size.xy;
		let about = (
			textureSampleLevel(edgesIn, filtered, lineAt + vec2f(ring.x, 0.0), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, lineAt - vec2f(ring.x, 0.0), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, lineAt + vec2f(0.0, ring.y), 0.0).r
			+ textureSampleLevel(edgesIn, filtered, lineAt - vec2f(0.0, ring.y), 0.0).r
		) * 0.25;
		let press = twoNoises(q * 0.011 + 2.3).x;
		let load = (strength * 0.45 + about * 1.75) * mix(0.45, 1.2, nearby) * mix(0.8, 1.2, press);
		let hair = smoothstep(0.52, 0.66, strength) * 0.85;
		ink = max(smoothstep(0.45, 0.52, load), hair);
		lineColour = lineHere * 0.55;
		laid = 1.0;
	}
	// A light ink is laid over what is beneath as it is: the darkening above
	// (the colour under it, a pen's own) is for an ink darker than the page.
	let lineOver = lighterInk(lineHere, unlined);
	if (lineOver > 0.0) {
		lineColour = mix(lineColour, lineHere, lineOver);
	}
	page = mix(page, lineColour, ink * laid * mix(0.6, 1.0, paint) * mix(0.0, 1.0, drawnTo) * (1.0 - lineAir * 0.6));
${lean ? "\t}" : ""}
	// The lines' layer, over the other two.
	page = select(mix(unlined, page, sk.layers.x), page, sk.layers.x >= 1.0);
	if (past < 1e8) {
		// Torn: the sheet's white core where its face came away, fibres in
		// it; and past the tear the page beneath, in the sheet's shadow.
		let onSheet = smoothstep(-0.7, 0.7, past);
		let fibres = paperHeight(q * 1.7 + 19.0);
		let core = min(paper * 1.5 + 0.2, vec3f(1.0)) * (0.93 + fibres * 0.09);
		let beneath = paper * (0.92 - 0.24 * exp(min(past, 0.0) * 0.2 / max(sk.edge.x, 1e-3)));
		page = mix(beneath, mix(core, page, paint), onSheet);
	}
	if (sk.focus.x > 0.0) {
		// Focus lines, in the ink over everything: many fine and a few broad.
		let twelve = floor(sk.focus.y / 4096.0);
		let to = vec2f(twelve, sk.focus.y - twelve * 4096.0) / 4094.0 * 2.0 - 0.5;
		let off = (p - to * sk.size.xy) / (sk.size.y * 0.5);
		let strokes = max(focusStrokes(off, 331.0, 2.0, 0.16), focusStrokes(off, 113.0, 9.0, 0.085));
		var focusInk = sk.ink.rgb * 0.55;
		let focusOver = lighterInk(sk.ink.rgb, page);
		if (focusOver > 0.0) {
			focusInk = mix(focusInk, sk.ink.rgb, focusOver);
		}
		page = mix(page, focusInk, strokes);
	}
	if (sk.palette.x > 0.5) {
		// The palette: the page as it was drawn, read by how dark it is beside
		// its bare paper, in two colours. From the ink's own darkness, so a
		// line is the dark colour whole; lighter than the paper (a torn
		// sheet's core, chalk) goes on toward white, but for Duotone, which
		// has its two colours and no third.
		let kind = i32(sk.palette.x + 0.5);
		let dark = threeBytes(sk.palette.y);
		let light = threeBytes(sk.palette.z);
		let least = min(luma(sk.ink.rgb), sk.focus.w * 0.5);
		let value = (luma(page) - least) / (sk.focus.w - least);
		var share = clamp(value, 0.0, 1.0);
		if (kind == PALETTE_CYANOTYPE) {
			// White on blue: what is drawn (the lines, the hatching, anything in
			// the ink) whole, and the colour under it a faint wash of the same
			// white. What of a pixel's darkness is drawn is how far it is darker
			// than its colour alone was.
			let drawn = clamp(1.0 - luma(page) / max(luma(uncoloured), 1e-3), 0.0, 1.0);
			share = (1.0 - share) * mix(0.3, 1.0, smoothstep(0.1, 0.5, drawn));
		}
		let above = select(clamp((value - 1.0) * 2.0, 0.0, 1.0), 0.0, kind == PALETTE_DUOTONE || kind == PALETTE_CYANOTYPE);
		var toned = mix(dark, light, share);
		if (kind == PALETTE_MOONLIGHT) {
			// Through a moonlit blue between the two, to silver in the lights.
			let blue = vec3f(0.25, 0.35, 0.56);
			toned = select(mix(blue, light, (share - 0.45) / 0.55), mix(dark, blue, share / 0.45), share < 0.45);
		} else if (kind == PALETTE_PASTEL || kind == PALETTE_VINTAGE) {
			// The page's own colours kept, fewer of them and held to its hue,
			// over the two colours' tones: soft chalk, or a faded print gone
			// yellow. The two colours tint the greys alone, so a coloured pixel
			// keeps its hue and a grey one is not given a strong colour.
			let grey = luma(page);
			let own = page - vec3f(grey);
			let tinted = mix(vec3f(luma(toned)), toned, 1.0 - smoothstep(0.02, 0.12, max(own.r, max(own.g, own.b)) - min(own.r, min(own.g, own.b))));
			toned = clamp(tinted + own * select(0.5, 0.7, kind == PALETTE_PASTEL), vec3f(0.0), vec3f(1.0));
		} else if (kind == PALETTE_RISOGRAPH) {
			// Two inks printed one over the other: the colour in the light ink
			// (light), what is drawn over it in the dark (dark), and both
			// multiplied where they overlap. Each ink a little uneven on the
			// paper's tooth, as a stencil print lays it.
			let colourTone = clamp((luma(uncoloured) - least) / (sk.focus.w - least), 0.0, 1.0);
			let drawn = clamp(1.0 - luma(page) / max(luma(uncoloured), 1e-3), 0.0, 1.0);
			let uneven = 1.0 + (height - 0.5) * 0.16;
			let lightInk = clamp(smoothstep(0.04, 0.85, 1.0 - colourTone) * 0.9 * uneven, 0.0, 1.0);
			let darkInk = clamp(max(smoothstep(0.08, 0.6, drawn), smoothstep(0.55, 0.95, 1.0 - share)) * uneven, 0.0, 1.0);
			let paperOf = vec3f(0.98, 0.96, 0.92);
			toned = paperOf * mix(vec3f(1.0), light, lightInk) * mix(vec3f(1.0), dark, darkInk);
		}
		page = mix(toned, vec3f(1.0), above);
	}
	if (sk.aged.y > 0.5) {
		page = min(page * foldShade(q, height), vec3f(1.0));
	}
${extended ? PAGE_KEPT : "\treturn vec4f(mix(frame, page, sk.style.z * (1.0 - alone)), 1.0);"}
}
`;
}

/** The page's shader as a page without a material's settings or a bloom is drawn by it. */
export const SKETCHBOOK_PAGE_WGSL = sketchbookPageWgsl();

/** A pass's GPU time asked for: what `SketchbookPasses` is given to have each pass timed. */
export type SketchbookStamp = (
	pass:
		| "edges"
		| "kept"
		| "washAcross"
		| "washDown"
		| "page"
		| "seed"
		| "spreadAcross"
		| "spreadDown",
) => GPURenderPassTimestampWrites | undefined;

/** The selection's boxes: rows as the view's selection lines are drawn from. See `sketchbookKeptWgsl`. */
export interface SketchbookSelection {
	buffer: GPUBuffer;
	count: number;
}

/**
 * The selection as the caller drew it: one sample a pixel, the output's
 * size, red whole where the selection is what the frame shows. The view's
 * own is its selected parts' shapes against the place's depth
 * (WebGpuView.drawKept), so a mesh keeps its own pixels and a Model its
 * parts', and nothing else that lies in their boxes.
 */
export interface SketchbookKeptMask {
	mask: GPUTextureView;
}

/**
 * What the extended page reads of the frame beside its colour and depth,
 * each where the caller has it. With neither, the page is the one drawn
 * before there was either.
 */
export interface SketchbookExtras {
	/**
	 * Each pixel's slot, the output's size and one sample a pixel, as
	 * SKETCHBOOK_SLOTS says a slot is held: a material's from
	 * `sketchbookSlots`, or SKETCHBOOK_KEPT_SLOT for what is left as the
	 * frame has it. The view's is its parts drawn again against the place's
	 * depth (WebGpuView.drawSlots).
	 */
	slots?: GPUTextureView | null;
	/**
	 * The slots' settings, where the caller worked them out with its parts'
	 * own styles (SketchbookSlotTable). Without, the materials' alone
	 * (`sketchbookSlots`).
	 */
	block?: Float32Array | null;
	/**
	 * The clouds that hold a SketchbookStyle, inked: their outlines drawn
	 * into the edges and what they are drawn by into `slots`, after the
	 * edges are found and before anything reads them (cloudInk.ts). None
	 * where no cloud has one: the page then has no lines for them.
	 */
	clouds?: SketchbookCloudInk | null;
	/** Neon's glow, blurred narrow and wide, in linear light: what a bloom is painted from. */
	glow?: (SketchbookGlow & { narrow: GPUTextureView; wide: GPUTextureView }) | null;
	/**
	 * The lines shaped along their edges (sketchStrokes.ts), after the edges
	 * are found and before anything reads them: given the edges, the depth
	 * beside them and the frame's uniforms (`Sketch`), what the page reads
	 * for its lines in their place; null to read the edges as they are.
	 */
	lines?: SketchbookLines | null;
}

/** See SketchbookExtras.clouds. */
export type SketchbookCloudInk = (
	encoder: GPUCommandEncoder,
	to: { edges: GPUTexture; depth: GPUTexture },
) => void;

/** See SketchbookExtras.lines. */
export type SketchbookLines = (
	encoder: GPUCommandEncoder,
	from: { edges: GPUTexture; depth: GPUTexture; uniforms: GPUBuffer },
) => GPUTextureView | null;

/**
 * The steps' targets for one size of output. `SketchbookPasses` makes and
 * keeps its own for the size it last drew; a caller that draws at more than
 * one size and comes back (the view, drawing smaller while the camera moves
 * fast) makes them with `sketchbookTargets`, keeps each size's with its own
 * targets of that size, and hands `prepare` the ones to draw into.
 */
export interface SketchbookTargets {
	width: number;
	height: number;
	edges: GPUTexture;
	depth: GPUTexture;
	/** The selection's boxes' mask: made the first time boxes are kept. */
	kept: GPUTexture | null;
	across: GPUTexture;
	down: GPUTexture;
	/** The selection's spread and what it is spread through: made the first time an edge fade is from the selection. */
	spread?: [GPUTexture, GPUTexture] | null;
	/** The edges of the frame before, where the camera moves: made the first time it does. */
	edgesBefore?: GPUTexture | null;
	/** When these were last drawn into (`SketchbookPasses`' count of its pages), and with what view. */
	drawn?: { at: number; viewProjection: Float32Array } | null;
	/** What a page painted at half this size is drawn into, made the first time one is. */
	half?: SketchbookHalfTargets | null;
	/** While pages are painted at half the size, the whole size's own above are a pixel each. */
	shrunk?: boolean;
}

/** The steps' targets of a page of oil at half the frame's size, its wash at a quarter: see oilHalfWgsl. */
export interface SketchbookHalfTargets {
	width: number;
	height: number;
	edges: GPUTexture;
	depth: GPUTexture;
	across: GPUTexture;
	down: GPUTexture;
	paint: GPUTexture;
	soft: GPUTexture;
}

function halfTargets(device: GPUDevice, width: number, height: number): SketchbookHalfTargets {
	const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
	const { edges, depth, across, down } = sketchbookTargets(device, w, h);
	const paint = () => device.createTexture({ size: [w, h], format: TARGET, usage: DRAWN_AND_READ });
	return { width: w, height: h, edges, depth, across, down, paint: paint(), soft: paint() };
}

export function sketchbookTargets(
	device: GPUDevice,
	width: number,
	height: number,
): SketchbookTargets {
	const make = (w: number, h: number, format: GPUTextureFormat = TARGET) =>
		device.createTexture({
			size: [Math.max(1, w), Math.max(1, h)],
			format,
			usage: DRAWN_AND_READ,
		});
	const half = [Math.ceil(width / 2), Math.ceil(height / 2)];
	return {
		width,
		height,
		edges: make(width, height),
		depth: make(width, height, "r32float"),
		kept: null,
		across: make(half[0], half[1]),
		down: make(half[0], half[1]),
	};
}

export function destroySketchbookTargets(t: SketchbookTargets | null | undefined): void {
	for (const texture of t
		? [t.edges, t.depth, t.kept, t.across, t.down, t.edgesBefore, ...(t.spread ?? [])]
		: [])
		texture?.destroy();
	destroyHalfTargets(t?.half);
}

function destroyHalfTargets(h: SketchbookHalfTargets | null | undefined): void {
	for (const texture of h ? [h.edges, h.depth, h.across, h.down, h.paint, h.soft] : [])
		texture.destroy();
}

/** The steps' pipelines, and the layout of the page's group. */
interface SketchbookPipelines {
	edges: GPURenderPipeline;
	kept: GPURenderPipeline;
	washAcross: GPURenderPipeline;
	washDown: GPURenderPipeline;
	page: GPURenderPipeline;
	pageLayout: GPUBindGroupLayout;
	seed: GPURenderPipeline;
	spreadAcross: GPURenderPipeline;
	spreadDown: GPURenderPipeline;
}

type Within = { samples: number; depth: GPUTextureFormat };

/** Under the selection and the handles, in their pass. */
const underMarks = (within: Within) => ({
	depthStencil: {
		format: within.depth,
		depthWriteEnabled: false,
		depthCompare: "always" as const,
	},
	multisample: { count: within.samples },
});

/**
 * The page's pipeline as described, and its group's layout: said, not left
 * to be worked out, since the depth beside the edges is 32-bit floats,
 * which no sampler filters. `extended`: the page that reads slots and a glow.
 */
function pageDescribed(
	device: GPUDevice,
	format: GPUTextureFormat,
	within: Within | undefined,
	extended: boolean,
	oil = false,
	/** The shader, where it is not the page's own, and the layout it shares with another. */
	code?: string,
	shared?: GPUBindGroupLayout,
): { layout: GPUBindGroupLayout; pipeline: GPURenderPipelineDescriptor } {
	const texture = (binding: number, sampleType: GPUTextureSampleType = "float") => ({
		binding,
		visibility: FRAGMENT,
		texture: { sampleType },
	});
	const layout =
		shared ??
		device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: FRAGMENT, buffer: {} },
				texture(1),
				{ binding: 2, visibility: FRAGMENT, sampler: {} },
				texture(3),
				texture(4),
				texture(5, "unfilterable-float"),
				texture(6),
				texture(7),
				{ binding: 8, visibility: FRAGMENT, sampler: {} },
				texture(9),
				// Where a wash wicks into wet paper: see sketchbookBleed.
				texture(14),
				...(extended
					? [
							texture(10),
							{ binding: 11, visibility: FRAGMENT, buffer: {} },
							texture(12),
							texture(13),
						]
					: []),
				// Oil's strokes: see sketchOil.ts.
				...(oil ? [texture(19), texture(20)] : []),
				// The sun's shadow maps, for a page hatched by light: see SketchbookSunMaps.
				{
					binding: 16,
					visibility: FRAGMENT,
					texture: { sampleType: "depth" as const, viewDimension: "2d-array" as const },
				},
				{ binding: 17, visibility: FRAGMENT, sampler: { type: "comparison" as const } },
				{ binding: 18, visibility: FRAGMENT, buffer: {} },
			],
		});
	const module = device.createShaderModule({
		code: code ?? (extended ? sketchbookPageWgsl(true, oil) : SKETCHBOOK_PAGE_WGSL),
	});
	return {
		layout,
		pipeline: {
			layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: { module, entryPoint: "vsSketch" },
			fragment: { module, entryPoint: "fsPage", targets: [{ format }] },
			...(within ? underMarks(within) : {}),
		},
	};
}

/** The pipelines as described, for `SketchbookPasses` to build at once or away from the frame. */
function sketchbookPipelines(
	device: GPUDevice,
	format: GPUTextureFormat,
	samples: number,
	within: Within | undefined,
) {
	const described = (
		code: string,
		entry: string,
		to: GPUTextureFormat[],
		vertex = "vsSketch",
		buffers?: GPUVertexBufferLayout[],
	): GPURenderPipelineDescriptor => {
		const module = device.createShaderModule({ code });
		return {
			layout: "auto",
			vertex: { module, entryPoint: vertex, buffers },
			fragment: { module, entryPoint: entry, targets: to.map((f) => ({ format: f })) },
		};
	};
	const { layout: pageLayout, pipeline: page } = pageDescribed(device, format, within, false);
	return {
		pageLayout,
		edges: described(sketchbookEdgesWgsl(samples), "fsEdges", [TARGET, "r32float"]),
		kept: described(sketchbookKeptWgsl(samples), "fsKept", ["r8unorm"], "vsKept", [
			{
				arrayStride: SCENE_STRIDE * 4,
				stepMode: "instance",
				attributes: [
					{ shaderLocation: 0, offset: 0, format: "float32x3" },
					{ shaderLocation: 1, offset: 12, format: "float32x3" },
					{ shaderLocation: 2, offset: 24, format: "float32x3" },
					{ shaderLocation: 3, offset: 36, format: "float32x3" },
					{ shaderLocation: 4, offset: 48, format: "unorm8x4" },
				],
			},
		]),
		washAcross: described(sketchbookWashWgsl(true, samples), "fsWash", [TARGET]),
		washDown: described(sketchbookWashWgsl(false, samples), "fsWash", [TARGET]),
		page,
		seed: described(sketchbookSpreadWgsl("seed"), "fsSeed", [SPREAD]),
		spreadAcross: described(sketchbookSpreadWgsl("across"), "fsSpread", [SPREAD]),
		spreadDown: described(sketchbookSpreadWgsl("down"), "fsSpread", [SPREAD]),
	};
}

const TARGET = "rgba8unorm" as const;
/** The spread's: a nearness read back through a square root, which eight bits would step. */
const SPREAD = "r16float" as const;
/** GPUTextureUsage's RENDER_ATTACHMENT and TEXTURE_BINDING: the constants are not there before a GPU is. */
const DRAWN_AND_READ = 0x10 | 0x04;
/** GPUShaderStage's FRAGMENT. */
const FRAGMENT = 0x2;

/** How a page of oil is cut from its shader, or null for one that is not: see oilCut. */
export function sketchbookOilCut(told: ArrayLike<number>): OilCut | null {
	return oilCut(told, {
		hatchNone: SKETCHBOOK_HATCH_STYLES.indexOf("None"),
		oil: SKETCHBOOK_SHADING_STYLES.indexOf("Oil"),
		spread: SKETCHBOOK_EDGE_FADE_SHAPES.indexOf("Selection"),
	});
}

/** Oil's page for one page's settings alone. */
export function sketchbookSmallPageWgsl(cut: OilCut): string {
	return oilCutWgsl(sketchbookPageWgsl(true, true), cut);
}

/** The same at half the frame's size: see oilHalfWgsl. */
export function sketchbookHalfPageWgsl(cut: OilCut): string {
	return oilHalfWgsl(sketchbookPageWgsl(true, true), cut);
}

/** What such a page is smoothed by, and brought up by: see oilSoftWgsl and oilLayWgsl. */
export const SKETCHBOOK_SOFT_WGSL = oilSoftWgsl(SKETCHBOOK_COMMON);
export const SKETCHBOOK_LAY_WGSL = oilLayWgsl(SKETCHBOOK_COMMON);

/** The normal and depth such a page reads, found without its lines: see oilSurfaceWgsl. */
export function sketchbookSurfaceWgsl(samples = 1, step: 1 | 2 = 1): string {
	return oilSurfaceWgsl(SKETCHBOOK_COMMON, depthIn(samples), step);
}

/** The most small pages kept: each is one combination of a page's choices. */
const MOST_SMALL = 8;

/** What `SketchbookPasses.build` makes away from the frame, and the extended page once made: see `reusable`. */
export interface SketchbookBuilt {
	pipelines: SketchbookPipelines;
	paper: Uint8Array;
	wide?: { pipeline: GPURenderPipeline; layout: GPUBindGroupLayout };
	/** The edges found by the slots, once a look has had a LineDetail of its own. */
	detailed?: GPURenderPipeline;
	/** The page that lays oil, once one has been asked for. */
	oiled?: { pipeline: GPURenderPipeline; layout: GPUBindGroupLayout };
	/** Oil's pages in shaders of their own, once asked for: see `trial`. */
	small?: SmallPages;
}

/** Oil's small pages by their cuts' keys, and the passes round them, each made once. */
interface SmallPages {
	pages: Map<string, GPURenderPipeline>;
	/** Finds only what they read; and for a page at half size. */
	surface?: GPURenderPipeline;
	halfSurface?: GPURenderPipeline;
	/** A half-size page smoothed, and brought up. */
	soft?: GPURenderPipeline;
	lay?: GPURenderPipeline;
}

/**
 * The steps' pipelines and their targets, for one device, one output format
 * and one count of samples a pixel of the depth read.
 *
 * `within`: the page is drawn in a pass of the caller's, begun with that
 * many samples a pixel and that depth attached (the view's, with its
 * selection lines and handles drawn after in the same pass). Without it,
 * `draw` begins a pass of its own into a target.
 *
 * `new` builds everything where it stands, which holds the page while five
 * shaders compile and the paper is made: a test's way. `SketchbookPasses.build`
 * does both away from the frame, and is the view's.
 */
export class SketchbookPasses {
	private readonly uniforms: GPUBuffer;
	private readonly sampler: GPUSampler;
	private readonly tiled: GPUSampler;
	/** Each type of paper a page has asked for. */
	private readonly papers = new Map<SketchbookPaperType, GPUTexture>();
	/** Each type of paper being made, or made: see `papered`. */
	private readonly papering = new Map<SketchbookPaperType, Promise<void>>();
	/** Destroyed: a paper still being made is not kept. */
	private gone = false;
	/** The bleed texture (`sketchbookBleed`), made the first time an edge asks for it; and its making. */
	private bleedMade: GPUTexture | null = null;
	private bleeding: Promise<void> | null = null;
	/** The droplet texture (`sketchbookDroplets`), made the first time Watercolour asks for it; and its making. */
	private dropletsMade: GPUTexture | null = null;
	private wetting: Promise<void> | null = null;
	/**
	 * Told when a texture a page asked for is made, a few frames after it
	 * asked (a paper, the bleed texture): until then the page is drawn without
	 * it, and a page at rest is not drawn again unless something asks.
	 */
	onMade?: () => void;
	/** What the page reads where no selection is kept: one texel. */
	private readonly blank: GPUTexture;
	/** What the page is given where it reads no shadow maps: one texel, and a block that says there are none. */
	private readonly noSun: { maps: GPUTexture; block: GPUBuffer; compare: GPUSampler };
	private readonly edges: GPURenderPipeline;
	private readonly kept: GPURenderPipeline;
	private readonly washAcross: GPURenderPipeline;
	private readonly washDown: GPURenderPipeline;
	private readonly page: GPURenderPipeline;
	private readonly pageLayout: GPUBindGroupLayout;
	private readonly seed: GPURenderPipeline;
	private readonly spreadAcross: GPURenderPipeline;
	private readonly spreadDown: GPURenderPipeline;
	private pageGroup: GPUBindGroup | null = null;
	/** The pipeline `pageGroup` is for: the page's, or the extended page's. */
	private pageNow: GPURenderPipeline | null = null;
	private targets: SketchbookTargets | null = null;
	/** What the page's pipelines are made for, kept for the extended page's. */
	private readonly made: { format: GPUTextureFormat; within?: Within; later: boolean };
	/** Samples a pixel of the depth read. */
	private readonly samples: number;
	/** What `build` made away from the frame: see `reusable`. */
	private readonly builtWith: SketchbookBuilt | null;
	/**
	 * The pipelines and the first paper's texels these passes were built
	 * with (by `build`), for passes made again from them once these are
	 * destroyed: nothing compiled or made again. Null for passes made by `new`.
	 */
	reusable(): SketchbookBuilt | null {
		const built = this.builtWith;
		if (!built) return null;
		const wide = this.wide
			? { pipeline: this.wide.pipeline, layout: this.wide.layout }
			: built.wide;
		const detailed = this.detailed ?? built.detailed;
		return {
			...built,
			...(wide ? { wide } : {}),
			...(detailed ? { detailed } : {}),
			...(this.oiled ? { oiled: this.oiled } : {}),
			small: this.small,
		};
	}

	/** The test switches a page is drawn with: "Oil: small shader" and "Oil: half-size paint". */
	trial = { small: false, half: false };
	/** Which of them the last page was drawn with. */
	drew = { small: false, half: false };
	/** What a half-size page's steps are told. */
	private halfUniforms: GPUBuffer | null = null;
	private readonly small: SmallPages;
	/** The small pages being made, or that could not be, by their keys: each asked for once. */
	private readonly smallAsked = new Map<string, Promise<void>>();

	/** A pipeline made away from the frame, once whatever asks for it: `ready` is given it, and the page is drawn again. */
	private smallLater(
		key: string,
		described: () => GPURenderPipelineDescriptor,
		ready: (made: GPURenderPipeline) => void,
	): void {
		if (this.smallAsked.has(key)) return;
		this.smallAsked.set(
			key,
			this.device.createRenderPipelineAsync(described()).then(
				(made) => {
					ready(made);
					if (!this.gone) this.onMade?.();
				},
				() => undefined,
			),
		);
	}

	/** A small page by its cut, at the frame's size or half of it; null while it is made. */
	private smallPage(cut: OilCut, half: boolean): GPURenderPipeline | null {
		const { pages } = this.small;
		const key = half ? `half ${cut.key}` : cut.key;
		const page = pages.get(key);
		if (page) return page;
		this.smallLater(
			key,
			() => {
				const code = half ? sketchbookHalfPageWgsl(cut) : sketchbookSmallPageWgsl(cut);
				const { format, within } = this.made;
				// At half size into a target of its own, under nothing.
				const to = half ? TARGET : format;
				return pageDescribed(
					this.device,
					to,
					half ? undefined : within,
					true,
					true,
					code,
					this.oiled?.layout,
				).pipeline;
			},
			(made) => {
				if (pages.size >= MOST_SMALL) {
					const oldest = pages.keys().next().value as string;
					pages.delete(oldest);
					this.smallAsked.delete(oldest);
				}
				pages.set(key, made);
			},
		);
		return null;
	}

	/** One of the passes round the small pages; null while it is made. */
	private smallStep(name: Exclude<keyof SmallPages, "pages">): GPURenderPipeline | null {
		const { small, device: d } = this;
		const made = small[name];
		if (made) return made;
		this.smallLater(
			name,
			() => {
				const surface = name === "surface" || name === "halfSurface";
				const code = surface
					? sketchbookSurfaceWgsl(this.samples, name === "surface" ? 1 : 2)
					: name === "soft"
						? SKETCHBOOK_SOFT_WGSL
						: SKETCHBOOK_LAY_WGSL;
				const module = d.createShaderModule({ code });
				const { format, within } = this.made;
				const to: GPUTextureFormat[] = surface
					? [TARGET, "r32float"]
					: [name === "lay" ? format : TARGET];
				return {
					layout: "auto",
					vertex: { module, entryPoint: "vsSketch" },
					fragment: {
						module,
						entryPoint: surface ? "fsSurface" : name === "soft" ? "fsSoft" : "fsLay",
						targets: to.map((f) => ({ format: f })),
					},
					...(name === "lay" && within ? underMarks(within) : {}),
				};
			},
			(pipeline) => {
				small[name] = pipeline;
			},
		);
		return null;
	}

	/** A page's small shader and its surface pass; null while either is made, when the page is drawn as any other. */
	private smallFor(cut: OilCut): { page: GPURenderPipeline; surface: GPURenderPipeline } | null {
		const [page, surface] = [this.smallPage(cut, false), this.smallStep("surface")];
		return page && surface ? { page, surface } : null;
	}

	/** The same for a page at half size, and the two passes after it. */
	private halfFor(cut: OilCut) {
		const page = this.smallPage(cut, true);
		const [surface, soft, lay] = [
			this.smallStep("halfSurface"),
			this.smallStep("soft"),
			this.smallStep("lay"),
		];
		return page && surface && soft && lay ? { page, surface, soft, lay } : null;
	}

	/** The whole size's targets as they are, or a pixel each while none is drawn into. */
	private wholeTargets(t: SketchbookTargets, wanted: boolean): void {
		if (!!t.shrunk === !wanted) return;
		const made = sketchbookTargets(this.device, wanted ? t.width : 1, wanted ? t.height : 1);
		for (const was of [t.edges, t.depth, t.across, t.down, t.edgesBefore]) was?.destroy();
		Object.assign(t, {
			edges: made.edges,
			depth: made.depth,
			across: made.across,
			down: made.down,
			edgesBefore: null,
			drawn: null,
			shrunk: !wanted,
		});
	}
	/** The edges by the slots (`sketchbookEdgesWgsl`), made when a look first has a LineDetail of its own; and being made. */
	private detailed: GPURenderPipeline | null = null;
	private detailing: Promise<void> | null = null;
	/** The page that lays oil, and the tile of strokes it reads (sketchOil.ts); and their making. */
	private oiled: NonNullable<SketchbookBuilt["oiled"]> | null = null;
	private strokeTile: { whose: GPUTexture; relief: GPUTexture } | null = null;
	private oiling: Promise<void> | null = null;
	/** The extended page (`sketchbookPageWgsl`), its layout and the slots' settings: made when a page first asks. */
	private wide: {
		pipeline: GPURenderPipeline;
		layout: GPUBindGroupLayout;
		slots: GPUBuffer;
	} | null = null;
	/** The extended page being made away from the frame: see `extended`. */
	private widening: Promise<void> | null = null;
	/** How many pages have been prepared: what says a size's targets were drawn into the frame before. */
	private pages = 0;

	/**
	 * The passes with their pipelines compiled and their paper made away from
	 * the frame: nothing here waits on a shader. Rejects where one does not build.
	 */
	static async build(
		device: GPUDevice,
		format: GPUTextureFormat,
		samples = 1,
		within?: Within,
	): Promise<SketchbookPasses> {
		const d = sketchbookPipelines(device, format, samples, within);
		const [edges, kept, washAcross, washDown, page, paper, seed, spreadAcross, spreadDown] =
			await Promise.all([
				device.createRenderPipelineAsync(d.edges),
				device.createRenderPipelineAsync(d.kept),
				device.createRenderPipelineAsync(d.washAcross),
				device.createRenderPipelineAsync(d.washDown),
				device.createRenderPipelineAsync(d.page),
				sketchbookPaperLater(),
				device.createRenderPipelineAsync(d.seed),
				device.createRenderPipelineAsync(d.spreadAcross),
				device.createRenderPipelineAsync(d.spreadDown),
			]);
		const pageLayout = d.pageLayout;
		return new SketchbookPasses(device, format, samples, within, {
			pipelines: {
				...{ edges, kept, washAcross, washDown, page, pageLayout },
				...{ seed, spreadAcross, spreadDown },
			},
			paper,
		});
	}

	constructor(
		private readonly device: GPUDevice,
		format: GPUTextureFormat,
		samples = 1,
		within?: Within,
		/** Built already: see `build`. */
		built?: SketchbookBuilt,
	) {
		this.uniforms = device.createBuffer({
			size: SKETCHBOOK_FLOATS * 4,
			// UNIFORM and COPY_DST.
			usage: 0x40 | 0x08,
		});
		this.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
		this.tiled = device.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			addressModeU: "repeat",
			addressModeV: "repeat",
		});
		this.paperMade(
			SKETCHBOOK_DEFAULTS.paperType,
			built?.paper ?? sketchbookPaper(SKETCHBOOK_DEFAULTS.paperType),
		);
		this.blank = device.createTexture({ size: [1, 1], format: "r8unorm", usage: 0x04 | 0x02 });
		this.noSun = {
			maps: device.createTexture({ size: [1, 1, 1], format: "depth16unorm", usage: 0x04 }),
			// UNIFORM: zeroes, which is the maps off.
			block: device.createBuffer({ size: SKETCHBOOK_SUN_BLOCK * 4, usage: 0x40 }),
			compare: device.createSampler({
				compare: "less-equal",
				magFilter: "linear",
				minFilter: "linear",
			}),
		};
		this.made = { format, within, later: !!built };
		this.builtWith = built ?? null;
		this.samples = samples;
		this.detailed = built?.detailed ?? null;
		this.oiled = built?.oiled ?? null;
		this.small = built?.small ?? { pages: new Map() };
		if (built?.wide)
			this.wide = {
				...built.wide,
				// UNIFORM and COPY_DST.
				slots: device.createBuffer({
					size: SKETCHBOOK_SLOTS * SLOT_FLOATS * 4,
					usage: 0x40 | 0x08,
				}),
			};
		let pipes = built?.pipelines;
		if (!pipes) {
			const d = sketchbookPipelines(device, format, samples, within);
			pipes = {
				edges: device.createRenderPipeline(d.edges),
				kept: device.createRenderPipeline(d.kept),
				washAcross: device.createRenderPipeline(d.washAcross),
				washDown: device.createRenderPipeline(d.washDown),
				page: device.createRenderPipeline(d.page),
				pageLayout: d.pageLayout,
				seed: device.createRenderPipeline(d.seed),
				spreadAcross: device.createRenderPipeline(d.spreadAcross),
				spreadDown: device.createRenderPipeline(d.spreadDown),
			};
		}
		this.edges = pipes.edges;
		this.kept = pipes.kept;
		this.washAcross = pipes.washAcross;
		this.washDown = pipes.washDown;
		this.page = pipes.page;
		this.pageLayout = pipes.pageLayout;
		this.seed = pipes.seed;
		this.spreadAcross = pipes.spreadAcross;
		this.spreadDown = pipes.spreadDown;
	}

	/**
	 * The extended page's pipeline; null while it builds, when the page drawn
	 * is the one without a material's settings or a bloom. Built where it
	 * stands by passes that were (`new`), and away from the frame by passes
	 * that were built so (`build`).
	 */
	private extended(): NonNullable<SketchbookPasses["wide"]> | null {
		if (this.wide || this.widening) return this.wide;
		const d = this.device;
		const described = pageDescribed(d, this.made.format, this.made.within, true);
		const ready = (pipeline: GPURenderPipeline) => {
			if (this.gone) return;
			this.wide = {
				pipeline,
				layout: described.layout,
				// UNIFORM and COPY_DST.
				slots: d.createBuffer({ size: SKETCHBOOK_SLOTS * SLOT_FLOATS * 4, usage: 0x40 | 0x08 }),
			};
		};
		if (this.made.later)
			this.widening = d.createRenderPipelineAsync(described.pipeline).then(ready, () => undefined);
		else ready(d.createRenderPipeline(described.pipeline));
		return this.wide;
	}

	/** The edges found by the slots; null while they build, when a line is found by the page's LineDetail. */
	private edgesBySlot(): GPURenderPipeline | null {
		if (this.detailed || this.detailing) return this.detailed;
		const d = this.device;
		const module = d.createShaderModule({ code: sketchbookEdgesWgsl(this.samples, true) });
		const described: GPURenderPipelineDescriptor = {
			layout: "auto",
			vertex: { module, entryPoint: "vsSketch" },
			fragment: {
				module,
				entryPoint: "fsEdges",
				targets: [{ format: TARGET }, { format: "r32float" }],
			},
		};
		if (this.made.later)
			this.detailing = d.createRenderPipelineAsync(described).then(
				(made) => {
					if (this.gone) return;
					this.detailed = made;
					this.onMade?.();
				},
				() => undefined,
			);
		else this.detailed = d.createRenderPipeline(described);
		return this.detailed;
	}

	/**
	 * The page that lays oil and its strokes; null while either is made, when
	 * what is laid in oil is laid in gouache. Always made away from the frame,
	 * as the tile is some 100 ms of work.
	 */
	private oil(): {
		page: NonNullable<SketchbookBuilt["oiled"]>;
		tile: NonNullable<SketchbookPasses["strokeTile"]>;
	} | null {
		if (this.oiled && this.strokeTile) return { page: this.oiled, tile: this.strokeTile };
		if (this.oiling) return null;
		const d = this.device;
		const pageMade = async () => {
			if (this.oiled) return this.oiled;
			const { layout, pipeline } = pageDescribed(d, this.made.format, this.made.within, true, true);
			return { layout, pipeline: await d.createRenderPipelineAsync(pipeline) };
		};
		this.oiling = Promise.all([pageMade(), sketchbookStrokeTile()]).then(
			([page, tile]) => {
				if (this.gone) return;
				this.oiled = page;
				this.strokeTile = this.strokesMade(tile);
				this.onMade?.();
			},
			() => undefined,
		);
		return null;
	}

	/** The tile's two textures, the relief with its smaller sizes. */
	private strokesMade(tile: SketchbookStrokeTile): { whose: GPUTexture; relief: GPUTexture } {
		const texture = (levels: readonly Uint8Array[]) => {
			const side = SKETCHBOOK_STROKES_SIZE;
			const made = this.device.createTexture({
				size: [side, side],
				format: TARGET,
				mipLevelCount: levels.length,
				// TEXTURE_BINDING and COPY_DST.
				usage: 0x04 | 0x02,
			});
			levels.forEach((texels, mipLevel) => {
				const size = side >> mipLevel;
				this.device.queue.writeTexture(
					{ texture: made, mipLevel },
					texels as Uint8Array<ArrayBuffer>,
					{ bytesPerRow: size * 4 },
					[size, size],
				);
			});
			return made;
		};
		return { whose: texture([tile.whose]), relief: texture(tile.relief) };
	}

	/** Whatever of the passes is being made away from the frame, made: the extended page, the edges by the slots, and oil. */
	async settled(): Promise<void> {
		await Promise.all([this.widening, this.detailing, this.oiling, ...this.smallAsked.values()]);
	}

	/** A paper's texels as a texture, kept for every page on that type of paper. */
	private paperMade(type: SketchbookPaperType, texels: Uint8Array): GPUTexture {
		const side = SKETCHBOOK_PAPER_SIZE;
		const paper = this.device.createTexture({
			size: [side, side],
			format: TARGET,
			// TEXTURE_BINDING and COPY_DST.
			usage: 0x04 | 0x02,
		});
		this.device.queue.writeTexture(
			{ texture: paper },
			texels as Uint8Array<ArrayBuffer>,
			{ bytesPerRow: side * 4 },
			[side, side],
		);
		this.papers.set(type, paper);
		return paper;
	}

	/**
	 * A type of paper made, a few rows at a time as the first is
	 * (`sketchbookPaperLater`): begun the first time a page is on it. A test
	 * waits on this to draw a page on its own paper at once.
	 */
	papered(type: SketchbookPaperType): Promise<void> {
		const known = SKETCHBOOK_PAPER_TYPES.includes(type) ? type : SKETCHBOOK_DEFAULTS.paperType;
		let making = this.papering.get(known);
		if (!making) {
			making = this.papers.has(known)
				? Promise.resolve()
				: sketchbookPaperLater(known).then((texels) => {
						if (this.gone) return;
						this.paperMade(known, texels);
						this.onMade?.();
					});
			this.papering.set(known, making);
		}
		return making;
	}

	/**
	 * A type of paper's texture; until it is made, the first paper's, so a
	 * page whose paper is changed is on the old sheet for the few frames the
	 * new one takes and never waits for it.
	 */
	private paperOf(type: SketchbookPaperType): GPUTexture {
		const made = this.papers.get(type);
		if (made) return made;
		void this.papered(type);
		return this.papers.get(SKETCHBOOK_DEFAULTS.paperType) as GPUTexture;
	}

	/**
	 * The bleed texture made, a few rows at a time as a paper is: begun the
	 * first time an edge reads it. A test waits on this to draw one at once.
	 */
	bled(): Promise<void> {
		this.bleeding ??= sketchbookBleedLater().then((texels) => {
			if (this.gone) return;
			const side = SKETCHBOOK_BLEED_SIZE;
			const made = this.device.createTexture({
				size: [side, side],
				format: "r8unorm",
				// TEXTURE_BINDING and COPY_DST.
				usage: 0x04 | 0x02,
			});
			this.device.queue.writeTexture(
				{ texture: made },
				texels as Uint8Array<ArrayBuffer>,
				{ bytesPerRow: side },
				[side, side],
			);
			this.bleedMade = made;
			this.onMade?.();
		});
		return this.bleeding;
	}

	/**
	 * The droplet texture (`sketchbookDroplets`) made, a few rows at a time as
	 * the bleed texture is: begun the first time Watercolour reads it.
	 */
	wetted(): Promise<void> {
		this.wetting ??= sketchbookDropletsLater().then((texels) => {
			if (this.gone) return;
			const side = SKETCHBOOK_DROPLETS_SIZE;
			const made = this.device.createTexture({
				size: [side, side],
				format: "rgba8unorm",
				// TEXTURE_BINDING and COPY_DST.
				usage: 0x04 | 0x02,
			});
			this.device.queue.writeTexture(
				{ texture: made },
				texels as Uint8Array<ArrayBuffer>,
				{ bytesPerRow: side * 4 },
				[side, side],
			);
			this.dropletsMade = made;
			this.onMade?.();
		});
		return this.wetting;
	}

	/**
	 * The edge's own texture: the bleed texture for an edge that reads it, the
	 * droplets for Watercolour, each the blank while it is made; for any
	 * other, the blank.
	 */
	private bleedOf(style: SketchbookEdgeStyle): GPUTexture {
		if (style === "Watercolour") {
			if (!this.dropletsMade) void this.wetted();
			return this.dropletsMade ?? this.blank;
		}
		if (!SKETCHBOOK_BLEEDING.includes(style)) return this.blank;
		if (!this.bleedMade) void this.bled();
		return this.bleedMade ?? this.blank;
	}

	private sized(width: number, height: number): SketchbookTargets {
		const t = this.targets;
		if (t && t.width === width && t.height === height) return t;
		this.destroyTargets();
		this.targets = sketchbookTargets(this.device, width, height);
		return this.targets;
	}

	/**
	 * The selection's spread for an edge fade from it, from its mask: three
	 * small passes (`sketchbookSpreadWgsl`), and what the page reads of them.
	 */
	private spread(
		encoder: GPUCommandEncoder,
		t: SketchbookTargets,
		mask: GPUTextureView,
		stamp?: SketchbookStamp,
	): GPUTextureView {
		const d = this.device;
		t.spread ??= [0, 1].map(() =>
			d.createTexture({
				size: sketchbookSpreadSize(t.width, t.height),
				format: SPREAD,
				usage: DRAWN_AND_READ,
			}),
		) as [GPUTexture, GPUTexture];
		const [first, second] = t.spread.map((texture) => texture.createView());
		const step = (
			name: Parameters<SketchbookStamp>[0],
			pipeline: GPURenderPipeline,
			to: GPUTextureView,
			entries: GPUBindGroupEntry[],
		) => {
			const drawn = encoder.beginRenderPass({
				colorAttachments: [{ view: to, loadOp: "clear", storeOp: "store" }],
				timestampWrites: stamp?.(name),
			});
			drawn.setPipeline(pipeline);
			drawn.setBindGroup(0, d.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }));
			drawn.draw(3);
			drawn.end();
		};
		step("seed", this.seed, first, [
			{ binding: 0, resource: { buffer: this.uniforms } },
			{ binding: 1, resource: mask },
			{ binding: 2, resource: this.sampler },
		]);
		step("spreadAcross", this.spreadAcross, second, [{ binding: 1, resource: first }]);
		step("spreadDown", this.spreadDown, first, [{ binding: 1, resource: second }]);
		return first;
	}

	/**
	 * Everything but the page, each in a pass of its own, from a frame's
	 * colour (one sample a pixel) and its depth (as many as this was made
	 * for), both the output's size, and the sun's shadow maps where the
	 * caller has them, for a page hatched by light. `selection`: the boxes of what is
	 * selected, where there is something picked among them, or a mask of it
	 * the caller drew; it is left as the frame has it where the settings say so,
	 * and is what an edge fade shaped by the selection fades from.
	 * `into`: the targets to draw into, the output's size, where the caller
	 * keeps them (`sketchbookTargets`). Then `lay` draws the page.
	 */
	prepare(
		encoder: GPUCommandEncoder,
		from: { colour: GPUTextureView; depth: GPUTextureView; sun?: SketchbookSunMaps | null },
		asked: SketchbookSettings,
		frame: SketchbookFrame,
		selection?: SketchbookSelection | SketchbookKeptMask | null,
		stamp?: SketchbookStamp,
		into?: SketchbookTargets,
		extras?: SketchbookExtras | null,
	): void {
		const d = this.device;
		const t = into ?? this.sized(frame.width, frame.height);
		// Oil, where the page or a look is laid in it: until it can be, gouache.
		const slotted = extras?.slots ?? null;
		let block = slotted ? (extras?.block ?? sketchbookSlots(asked).block) : null;
		const oily = asked.shadingStyle === "Oil" || (block !== null && block[ANY_OIL] > 0.5);
		const oil = oily && this.extended() ? this.oil() : null;
		const settings: SketchbookSettings =
			oily && !oil && asked.shadingStyle === "Oil" ? { ...asked, shadingStyle: "Gouache" } : asked;
		if (oil) block ??= sketchbookSlots(settings).block;
		else if (oily && block) block = withoutOil(block);
		const mask = selection && "mask" in selection ? selection.mask : null;
		const boxes = selection && "buffer" in selection && selection.count > 0 ? selection : null;
		const picked = !!mask || !!boxes;
		const keeping = sketchbookKeeping(settings.selection, picked);
		const spreading =
			settings.edgeFadeShape === "Selection" && settings.edgeFade > 0 && (!!mask || !!boxes);
		// The extended page, where there are slots to read or a glow to paint.
		const glow =
			settings.neonBloom > 0 && extras?.glow && extras.glow.gain > 0 ? extras.glow : null;
		const wide = slotted || glow || oil ? this.extended() : null;
		const slotBlock = wide ? block : null;
		// The sun's maps only for a page that reads them: any other is given the blank.
		const sun = readsSun(settings, slotBlock) ? (from.sun ?? null) : null;
		if (wide && slotBlock)
			d.queue.writeBuffer(wide.slots, 0, slotBlock as Float32Array<ArrayBuffer>);
		const told = sketchbookUniforms(settings, frame, keeping, spreading, wide ? glow : null, !!sun);
		if (slotBlock) sketchbookSlotsTold(told, slotBlock, settings, frame.time ?? 0, !!sun);
		// Each pixel's slot given: where it is not, the page looks for no line's owner.
		told[134] = slotted ? 1 : 0;
		// Oil alone, with nothing of a part's or a cloud's own: a shader of the
		// page's own where one is asked for and made, at half the size or the whole.
		const { trial } = this;
		const plain = oil && !slotted && !extras?.clouds && !extras?.lines;
		const cut = plain && (trial.small || trial.half) ? sketchbookOilCut(told) : null;
		const half = cut && trial.half && oilHalves(cut) ? this.halfFor(cut) : null;
		const small = cut && trial.small && !half ? this.smallFor(cut) : null;
		this.drew = { small: !!small, half: !!half };
		this.wholeTargets(t, !half);
		if (!trial.half && t.half) {
			destroyHalfTargets(t.half);
			t.half = null;
		}
		// The frame before's lines, while the camera moves and these targets
		// drew it: its edges kept aside, and this frame's drawn into the other.
		// At rest none is read, and a line is this frame's alone. A small page
		// lays none, so none is kept.
		const moving = Math.min(1, Math.max(0, frame.moving ?? 0));
		const before = t.drawn?.at === this.pages - 1 ? t.drawn.viewProjection : null;
		let trail: { viewProjection: Float32Array; weight: number } | null = null;
		const lineless = !!small || !!half;
		if (moving > 0 && before && !lineless) {
			t.edgesBefore ??= d.createTexture({
				size: [Math.max(1, t.width), Math.max(1, t.height)],
				format: TARGET,
				usage: DRAWN_AND_READ,
			});
			[t.edges, t.edgesBefore] = [t.edgesBefore, t.edges];
			trail = { viewProjection: before, weight: paintKept(SKETCHBOOK_TRAIL, frame.steps) * moving };
		}
		const at = this.pages++;
		t.drawn = lineless ? null : { at, viewProjection: Float32Array.from(frame.viewProjection) };
		sketchbookTrail(told, trail);
		d.queue.writeBuffer(this.uniforms, 0, told as Float32Array<ArrayBuffer>);
		const pass = (
			name: Parameters<SketchbookStamp>[0],
			pipeline: GPURenderPipeline,
			to: GPUTextureView[],
			entries: GPUBindGroupEntry[],
			boxes?: SketchbookSelection,
			/** What it is told, where not the page's own; null for one told nothing. */
			by: GPUBuffer | null = this.uniforms,
		) => {
			const drawn = encoder.beginRenderPass({
				colorAttachments: to.map((view) => ({
					view,
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear" as const,
					storeOp: "store" as const,
				})),
				timestampWrites: stamp?.(name),
			});
			drawn.setPipeline(pipeline);
			drawn.setBindGroup(
				0,
				d.createBindGroup({
					layout: pipeline.getBindGroupLayout(0),
					entries: [...(by ? [{ binding: 0, resource: { buffer: by } }] : []), ...entries],
				}),
			);
			if (boxes) {
				drawn.setVertexBuffer(0, boxes.buffer);
				drawn.draw(36, boxes.count);
			} else drawn.draw(3);
			drawn.end();
		};
		const depth = { binding: 1, resource: from.depth };
		const filtered = { binding: 3, resource: this.sampler };
		/** The page's group, with what differs between a page at the whole size and one at half. */
		const groupOf = (
			layout: GPUBindGroupLayout,
			of: { by: GPUBuffer; edges: GPUTextureView; wash: GPUTextureView; depth: GPUTextureView },
			kept?: GPUTextureView | null,
			spread?: GPUTextureView | null,
		) =>
			d.createBindGroup({
				layout,
				entries: [
					{ binding: 0, resource: { buffer: of.by } },
					{ binding: 1, resource: from.colour },
					{ binding: 2, resource: this.sampler },
					{ binding: 3, resource: of.edges },
					{ binding: 4, resource: of.wash },
					{ binding: 5, resource: of.depth },
					{ binding: 6, resource: kept ?? this.blank.createView() },
					{ binding: 7, resource: this.paperOf(settings.paperType).createView() },
					{ binding: 8, resource: this.tiled },
					{ binding: 9, resource: spread ?? this.blank.createView() },
					{ binding: 14, resource: this.bleedOf(settings.edgeStyle).createView() },
					{
						binding: 16,
						resource: sun?.maps ?? this.noSun.maps.createView({ dimension: "2d-array" }),
					},
					{ binding: 17, resource: sun?.compare ?? this.noSun.compare },
					{ binding: 18, resource: { buffer: sun?.block ?? this.noSun.block } },
					...(wide
						? [
								{ binding: 10, resource: slotted ?? this.blank.createView() },
								{ binding: 11, resource: { buffer: wide.slots } },
								{ binding: 12, resource: glow?.narrow ?? this.blank.createView() },
								{ binding: 13, resource: glow?.wide ?? this.blank.createView() },
							]
						: []),
					...(oil
						? [
								{ binding: 19, resource: oil.tile.whose.createView() },
								{ binding: 20, resource: oil.tile.relief.createView() },
							]
						: []),
				],
			});
		if (half && oil) {
			// Painted at half the frame's size, its wash at a quarter, smoothed,
			// and brought up by `lay`: the frame's own size is read once a pixel.
			t.half ??= halfTargets(d, t.width, t.height);
			const h = t.half;
			this.halfUniforms ??= d.createBuffer({
				size: SKETCHBOOK_FLOATS * 4,
				// UNIFORM and COPY_DST.
				usage: 0x40 | 0x08,
			});
			const by = this.halfUniforms;
			const sized = { ...frame, width: h.width, height: h.height };
			const toldHalf = sketchbookUniforms(settings, sized, 0, false, null, !!sun);
			d.queue.writeBuffer(by, 0, toldHalf as Float32Array<ArrayBuffer>);
			const views = {
				edges: h.edges.createView(),
				depth: h.depth.createView(),
				across: h.across.createView(),
				wash: h.down.createView(),
				paint: h.paint.createView(),
				soft: h.soft.createView(),
			};
			pass("edges", half.surface, [views.edges, views.depth], [depth]);
			const [frameIn, acrossIn] = [from.colour, views.across].map((resource) => [
				depth,
				{ binding: 2, resource },
				filtered,
			]);
			pass("washAcross", this.washAcross, [views.across], frameIn, undefined, by);
			pass("washDown", this.washDown, [views.wash], acrossIn, undefined, by);
			const drawn = encoder.beginRenderPass({
				colorAttachments: [{ view: views.paint, loadOp: "clear", storeOp: "store" }],
				timestampWrites: stamp?.("page"),
			});
			drawn.setPipeline(half.page);
			drawn.setBindGroup(0, groupOf(oil.page.layout, { by, ...views }));
			drawn.draw(3);
			drawn.end();
			const sampled = (view: GPUTextureView) => [
				{ binding: 1, resource: view },
				{ binding: 2, resource: this.sampler },
			];
			pass("page", half.soft, [views.soft], sampled(views.paint), undefined, null);
			this.pageNow = half.lay;
			this.pageGroup = d.createBindGroup({
				layout: half.lay.getBindGroupLayout(0),
				entries: [{ binding: 0, resource: { buffer: this.uniforms } }, ...sampled(views.soft)],
			});
			return;
		}
		// Found by the slots where a look has a LineDetail of its own. Only a
		// part has one, so the slots' target is drawn by here; the clouds', which
		// it is given after the edges, have none.
		const bySlot =
			wide && slotted && slotBlock && slotBlock[ANY_DETAILED] > 0.5 ? this.edgesBySlot() : null;
		if (small) pass("edges", small.surface, [t.edges.createView(), t.depth.createView()], [depth]);
		else
			pass(
				"edges",
				bySlot ?? this.edges,
				[t.edges.createView(), t.depth.createView()],
				[
					depth,
					{ binding: 2, resource: from.colour },
					{
						binding: 3,
						resource: trail && t.edgesBefore ? t.edgesBefore.createView() : this.blank.createView(),
					},
					{ binding: 4, resource: this.sampler },
					...(bySlot && wide && slotted
						? [
								{ binding: 5, resource: slotted },
								{ binding: 6, resource: { buffer: wide.slots } },
							]
						: []),
				],
			);
		extras?.clouds?.(encoder, { edges: t.edges, depth: t.depth });
		// The lines shaped along their edges, where the caller draws any: the
		// page reads them in the edges' place, which stay as found for the
		// frame after's trail.
		const shaped =
			extras?.lines?.(encoder, { edges: t.edges, depth: t.depth, uniforms: this.uniforms }) ?? null;
		let kept = mask;
		if ((keeping > 0 || spreading) && boxes) {
			t.kept ??= d.createTexture({
				size: [Math.max(1, t.width), Math.max(1, t.height)],
				format: "r8unorm",
				usage: DRAWN_AND_READ,
			});
			kept = t.kept.createView();
			pass("kept", this.kept, [kept], [depth], boxes);
		}
		const haloed = sketchbookHaloed(settings, keeping);
		const spread = (spreading || haloed) && kept ? this.spread(encoder, t, kept, stamp) : null;
		// Oil picks its colours up from the wash, whatever Wash is.
		const washes = sketchbookWashes(settings) || !!oil;
		if (washes) {
			pass(
				"washAcross",
				this.washAcross,
				[t.across.createView()],
				[depth, { binding: 2, resource: from.colour }, filtered],
			);
			pass(
				"washDown",
				this.washDown,
				[t.down.createView()],
				[depth, { binding: 2, resource: t.across.createView() }, filtered],
			);
		}
		this.pageNow = small?.page ?? oil?.page.pipeline ?? wide?.pipeline ?? this.page;
		this.pageGroup = groupOf(
			oil?.page.layout ?? wide?.layout ?? this.pageLayout,
			{
				by: this.uniforms,
				edges: shaped ?? t.edges.createView(),
				// With no wash drawn the frame stands in: every wash it reads is the frame's own colour.
				wash: washes ? t.down.createView() : from.colour,
				depth: t.depth.createView(),
			},
			keeping > 0 || spread ? kept : null,
			spread,
		);
	}

	/** The page, over the whole of a pass begun: what `prepare` made ready. */
	lay(pass: GPURenderPassEncoder): void {
		if (!this.pageGroup) return;
		pass.setPipeline(this.pageNow ?? this.page);
		pass.setBindGroup(0, this.pageGroup);
		pass.draw(3);
	}

	/** A page drawn into `target`, in a pass of its own: `prepare`, then `lay`. */
	draw(
		encoder: GPUCommandEncoder,
		from: { colour: GPUTextureView; depth: GPUTextureView; sun?: SketchbookSunMaps | null },
		target: GPUTextureView,
		settings: SketchbookSettings,
		frame: SketchbookFrame,
		selection?: SketchbookSelection | SketchbookKeptMask | null,
		stamp?: SketchbookStamp,
		extras?: SketchbookExtras | null,
	): void {
		this.prepare(encoder, from, settings, frame, selection, stamp, undefined, extras);
		const pass = encoder.beginRenderPass({
			colorAttachments: [{ view: target, loadOp: "clear", storeOp: "store" }],
			timestampWrites: stamp?.("page"),
		});
		this.lay(pass);
		pass.end();
	}

	private destroyTargets(): void {
		destroySketchbookTargets(this.targets);
		this.targets = null;
		this.pageGroup = null;
	}

	destroy(): void {
		this.destroyTargets();
		this.uniforms.destroy();
		this.halfUniforms?.destroy();
		this.gone = true;
		for (const paper of this.papers.values()) paper.destroy();
		this.papers.clear();
		this.bleedMade?.destroy();
		this.bleedMade = null;
		this.dropletsMade?.destroy();
		this.dropletsMade = null;
		this.strokeTile?.whose.destroy();
		this.strokeTile?.relief.destroy();
		this.strokeTile = null;
		this.blank.destroy();
		this.noSun.maps.destroy();
		this.noSun.block.destroy();
		this.wide?.slots.destroy();
		this.wide = null;
	}
}
