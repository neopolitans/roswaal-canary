/**
 * How Roswaal works: how SketchbookEffect draws a page. One frame followed
 * through the effect's passes, what each reads and writes, how a part's own
 * look reaches the GPU, and what it costs.
 *
 * The effect's code is the Place Editor's, which the core does not import,
 * so the few numbers this page states are written here (SKETCHBOOK_FIGURES)
 * and tests/sketchbookarticle.test.ts holds them equal to the code's. The
 * reasons it is not drawn are the core's own (`notDrawnText`), as
 * Properties says them.
 */

import { type NotDrawn, notDrawnText } from "../../rbx/roswaalDrawn.js";
import { ROSWAAL_CLASSES } from "../../rbx/roswaalObjects.js";
import { DOCS_EFFECTS_FROM_LEVEL } from "../pages/roswaalObjects.js";
import type { DocPage } from "../site.js";
import { sourceLink, sourceTable } from "./source.js";

/** The numbers this page states, as the effect's code has them. */
export const SKETCHBOOK_FIGURES = {
	/** Slots a page has: the page's own, the looks, and the kept one (SKETCHBOOK_SLOTS). */
	slots: 32,
	/** Floats a slot's settings take (SKETCHBOOK_SLOT_FLOATS). */
	slotFloats: 48,
	/** Floats in the page's uniform block (SKETCHBOOK_FLOATS). */
	uniformFloats: 164,
	/** A paper texture's side, and the bleed texture's (SKETCHBOOK_PAPER_SIZE, SKETCHBOOK_BLEED_SIZE). */
	textureSize: 512,
	/** Studs past which creases thin and strokes let go (SKETCHBOOK_DEFAULTS.lineReach). */
	lineReach: 400,
	/** How much of a line is the frame before's at full speed (SKETCHBOOK_TRAIL). */
	trail: 0.8,
	/** The selection's spread's rows (SKETCHBOOK_SPREAD_ROWS). */
	spreadRows: 64,
	/** A mesh's strokes only up to these (MESH_TRIANGLES, MESH_SEGMENTS). */
	meshTriangles: 20000,
	meshSegments: 2048,
	/** Edges shorter than this on screen are not stroked (STROKES_WGSL). */
	shortestEdgePx: 6,
	/** Stroked parts past which edges are not joined (webgpu.ts's STROKE_JOIN_PARTS). */
	joinParts: 25000,
} as const;

const F = SKETCHBOOK_FIGURES;
/** A whole number with its thousands marked: 20,000. */
const n = (v: number) => String(v).replace(/\B(?=(\d{3})+$)/g, ",");

/** Why a SketchbookEffect is not drawn, in the order the checks are made: each as Properties says it. */
function notDrawnRows(): string[][] {
	const effect = "SketchbookEffect";
	const within = ROSWAAL_CLASSES.SketchbookEffect.appliesWithin;
	const from = DOCS_EFFECTS_FROM_LEVEL;
	const reasons: [string, NotDrawn][] = [
		["Settings › Place Editor › Graphics › Roswaal objects is on", { why: "roswaalObjects" }],
		["Settings › Place Editor › Graphics › Sketchbook effect is on", { why: "sketchbookEffect" }],
		["Its Enabled is on", { why: "enabled" }],
		[`It is inside ${within}, at any depth`, { why: "outside", within }],
		["It is the first enabled one", { why: "second", first: [within, effect] }],
		["Its Intensity is above 0", { why: "intensity" }],
		["The view draws with WebGPU", { why: "renderer", backend: "WebGL2", from }],
		[`Quality is Level ${from} or above`, { why: "level", level: from - 1, auto: false, from }],
		["Post effects are on in Rendering", { why: "postEffects" }],
	];
	return reasons.map(([check, reason]) => [check, notDrawnText(effect, reason)]);
}

export function sketchbookPage(): DocPage {
	return {
		slug: "technical/sketchbook-effect",
		title: "How SketchbookEffect draws a page",
		summary:
			"A complete non-photorealistic renderer, pass by pass: lines from depth, strokes along edges, hatching laid on the surfaces, washes, baked paper, the page's edge, and a look for each part.",
		blurb:
			"SketchbookEffect end to end: each pass and what it reads and writes, how a part's own look reaches the GPU, and what it costs.",
		blocks: [
			{
				t: "p",
				text:
					"SketchbookEffect redraws Roswaal's 3D view as a page from a sketchbook: ink lines, " +
					"hatching in the shade, thin washes of colour, and paper showing through. It is a post " +
					"effect. It reads the finished frame and its depth, and draws the page over them.",
			},
			{
				t: "p",
				text:
					"This page follows one frame through it, pass by pass, then shows how each part gets a " +
					"look of its own and what it all costs. It is Roswaal's own code, written from " +
					"general, published techniques, and under 0BSD as the rest of Roswaal is: take any " +
					"part of it. To use the effect, see [Roswaal objects](roswaal-objects).",
			},

			{ t: "h", level: 2, text: "It is a Roswaal object, drawn by WebGPU" },
			{
				t: "p",
				text:
					"A SketchbookEffect is a Folder in Lighting, tagged as Roswaal's, with its settings as " +
					"attributes ([Roswaal objects in a place file](technical/place-file-objects)). " +
					`${sourceLink("src/extensions/placeEditor/core/lighting.ts")} reads them into the ` +
					"view's post effects, and `sketchbookSettings` turns them into the numbers the " +
					"shaders read.",
			},
			{
				t: "p",
				text:
					"The view draws it only when every check below holds. The first that fails is the " +
					"line Properties shows under the effect's heading. Otherwise the frame is exactly the " +
					"frame drawn without it.",
			},
			{ t: "table", head: ["Drawn when", "Otherwise Properties says"], rows: notDrawnRows() },
			{
				t: "p",
				text:
					"Two more: a debug view of the 3D view draws no page, and the first time a page is " +
					"asked for, its pipelines are built away from the frame. Until they are ready the " +
					"frame is drawn without it.",
			},

			{ t: "h", level: 2, text: "A frame goes through seven steps" },
			{
				t: "p",
				text:
					"The view draws its composite into a frame of its own, not the screen. The effect's " +
					"passes read that frame and the place's depth. The page is then the first thing drawn " +
					"in the pass the selection's lines and the handles are drawn in, so they lie over it.",
			},
			{
				t: "table",
				head: ["#", "Step", "Reads", "Writes", "Runs when"],
				rows: [
					[
						"1",
						"Selection mask (the view's)",
						"The selected parts, drawn again against the depth",
						"A mask, full size",
						"Selection is not `None`, or EdgeFadeShape is `Selection` with EdgeFade above 0",
					],
					[
						"2",
						"Slots (the view's)",
						"The parts with a look of their own, drawn again against the depth",
						"Each pixel's slot, full size",
						"A part has a look of its own, or is kept",
					],
					[
						"3",
						"Edges",
						"The depth, the frame, and the frame before's lines while moving",
						"Lines, normals and nearness (RGBA8), and a copy of the depth (R32F), full size",
						"Always",
					],
					[
						"4",
						"Strokes, then combine",
						"Stroked parts' edges, the edges, the depth copy",
						"Strokes, then the shaped lines (RGBA8 each), full size",
						"A part's line controls are not whole lines",
					],
					[
						"5",
						"Spread (three steps)",
						"The selection mask",
						`How near the selection each place is (R16F), ${F.spreadRows} rows high`,
						"Something is selected, and EdgeFadeShape is `Selection` or Selection `PaintOnly` or `PaintExcept` meets the rest in a TransitionStyle with a width",
					],
					[
						"6",
						"Wash, across then down",
						"The frame and the depth",
						"The frame blurred within each surface (RGBA8), half size",
						"Wash is above 0, a SketchbookMaterialProperties sets its own Wash, or something is laid in oil",
					],
					[
						"7",
						"Page",
						"All of the above, the paper, the bleed texture, oil's strokes, the sun's shadow maps",
						"The screen",
						"Always",
					],
				],
			},
			{
				t: "p",
				text:
					"A step with nothing to do is skipped, and its targets are not made. Every pass but " +
					"the view's two and the strokes is one triangle over the whole target.",
			},

			{ t: "h", level: 2, text: "Lines come from depth alone" },
			{
				t: "p",
				text:
					"The edges pass finds lines from the depth, with no mesh data. It reads nearness, one " +
					"over the distance along the view, at a pixel and at four neighbours, and takes the " +
					"second difference. On a flat face nearness changes in a straight line across the " +
					"screen however the face leans, so the second difference is zero: a floor seen " +
					"edge-on draws no line.",
			},
			{
				t: "p",
				text:
					"Divided by the nearness and the angle the taps span, the second difference is how " +
					"far the surface's slope changes. That is about the same number for the same crease " +
					"at any distance and any size of view. It is small for a crease and large for a " +
					"silhouette, so one measure finds both and tells them apart.",
			},
			{
				t: "ul",
				items: [
					"**A crease is shared by the two pixels it lies between.** A fold half way between two pixels bends each by half, which fell under the mark at both, and the line flickered as the camera moved. Four more taps find the neighbour bent the same way, and the crease is drawn at each pixel by its share.",
					"**Thin parts are drawn with less.** A post's two outlines and a crease would be a dark band. Eight more taps, two and five line widths out, find it: the crease is dropped, and so are lines beside a nearer part that ends close by.",
					"**LineDetail** sets how many creases are drawn beside the silhouettes, down to the silhouettes alone.",
					"**A change of colour draws a faint line**, for two parts in one plane or a shadow's edge.",
					`**Far creases thin out** past ${F.lineReach} studs, so a far street is not a black mass.`,
					"**With several samples a pixel, sample 0 is read.** The depth is copied beside the edges, one sample a pixel, and every later pass reads the copy, never the pass's own depth.",
				],
			},
			{
				t: "p",
				text:
					"The normal is rebuilt from the depth, across the nearer neighbour each way so a " +
					"silhouette's pixel takes its own surface's. The edges target holds the line's " +
					"strength in red, the normal folded onto a square in green and blue, and in alpha how " +
					"near the surface is (whole at 12 studs, a half at 48), which a brush's width reads.",
			},

			{ t: "h", level: 2, text: "Strokes give a line a start and an end" },
			{
				t: "p",
				text:
					"The edges pass knows where a line is, but not where along its edge. LineExtent, " +
					"LineFade, LinePressure, LineOvershoot and BrushTexture need that. So where any part " +
					"asks for them, its edges are drawn again as strokes, in " +
					`${sourceLink("src/extensions/placeEditor/app/viewport/sketchStrokes.ts")}.`,
			},
			{
				t: "ol",
				items: [
					"**Feature edges, once a shape.** From the same unit meshes the view draws: an edge with one face, or between two faces that turn by more than 30°. Edges join end to end through a point where only two meet and turn by less than 25°. A box has twelve chains and a cylinder's rim is one loop. A ball and a cylinder's side have none, as their outline turns with the view.",
					"**Instanced over the view's rows.** Each draw's strokes use the instance buffer the view already holds, one quad of six vertices a segment. Nothing is copied for a part. Only parts whose look strokes are drawn, and only the runs of them on screen.",
					`**Culled in the vertex shader.** A segment is dropped when its part's look does not stroke, both ends are behind the eye, it is past ${F.lineReach} studs, or its whole edge is under ${F.shortestEdgePx} pixels on screen.`,
					"**Its place along the edge.** Each fragment works out u, 0 to 1 along the edge, corrected for perspective from one over w at each end.",
					"**Only on a line, where it is seen.** A stroke draws only where the edges pass found a line, where the depth shows its edge is not hidden, and where its surface is the nearer of the two the line parts.",
				],
			},
			{
				t: "p",
				text:
					"Strokes are blended by max into one target: how much of the edges' line to keep, how " +
					"much of the pixel a stroke claims, and ink of its own. A stroke lays its own ink only " +
					"past a corner (LineOvershoot) and where a wet brush pools. A combine pass then writes " +
					"the shaped lines, which the page reads in place of the edges. The edges are left as " +
					"found, for the next frame.",
			},
			{
				t: "p",
				text:
					"Straight edges of touching parts with the same look that lie on one line are one " +
					"stroke: a stair, a brick wall. The host finds them, within a hundredth of a stud, and " +
					"tells each edge where it lies along the whole and the whole's one seed, so Taper runs " +
					`one way along it. Past ${n(F.joinParts)} stroked parts, each edge is its own stroke.`,
			},
			{
				t: "p",
				text:
					"A dry brush's streaks are held to the edge in studs, with their scale stepped by " +
					"octaves of the screen's, so they do not swim as the camera moves. At the defaults no " +
					"stroke pipeline is built and no stroke pass runs.",
			},
			{ t: "p", text: "These stay the edges' own plain lines:" },
			{
				t: "ul",
				items: [
					`Anything more than ${F.lineReach} studs away. Strokes let go of a line over the last quarter of that.`,
					`Edges under ${F.shortestEdgePx} pixels long on screen.`,
					"Balls' and cylinders' sides, and see-through parts.",
					`Meshes of more than ${n(F.meshTriangles)} triangles or ${n(F.meshSegments)} edge segments: a sculpted mesh's creases are its every triangle.`,
					"Lines with no feature edge under them, such as a shadow's edge.",
				],
			},
			{
				t: "p",
				text:
					"A closed loop has no ends, so it ignores LineExtent, LineFade, LinePressure and " +
					"LineOvershoot. An overshoot is at most a quarter of the edge on screen, and only at a " +
					"stroke's own two ends.",
			},

			{ t: "h", level: 2, text: "Hatching is laid on the surfaces, not the screen" },
			{
				t: "p",
				text:
					"Shade is found one of two ways (HatchBy). By tone: how dark the frame is, and how far " +
					"a face is turned from the sun. By light: how much of the sun reaches the surface, " +
					"read from the place's own sun shadow maps at the point the depth gives. That is one " +
					"lookup a hatched pixel, and no target of its own. Past the maps, only the turn of a " +
					"face is known.",
			},
			{
				t: "p",
				text:
					"The marks are mapped in the place. Each surface uses the plane of the axis it most " +
					"nearly faces, and each way of facing has its own stroke direction. Contour uses " +
					"where one axis holds its value instead, so strokes ring a column. Marks stay on " +
					"their surface as the camera moves.",
			},
			{
				t: "p",
				text:
					"With distance the marks would crowd together. So their spacing doubles each time " +
					"the distance doubles: two sets are drawn, one twice as far apart as the other, and " +
					"blended by where the distance falls between two doublings. Every stroke of the " +
					"coarser set is a stroke of the finer, so strokes fade out and none moves.",
			},
			{
				t: "p",
				text:
					"A stroke finer than a pixel beats with the pixels in swimming bands (moiré). So the " +
					"marks are band-limited: the page works out how many rows a pixel covers, from the " +
					"distance and how far the surface leans, and draws the mean tone in place of strokes " +
					"too fine to draw. It works this out itself; the GPU's own derivatives break at every " +
					"silhouette. Strokes are never closer than five and a half of the view's own pixels.",
			},
			{
				t: "p",
				text:
					"Tones nest. Each row of strokes has a place in an order, so a darker tone has every " +
					"stroke of a lighter one and more. A stroke comes and goes alone as the tone changes. " +
					"The HatchStyles are Crosshatch, Parallel, Stipple, Scribble, Contour, Halftone and " +
					"Woodcut, or None. SpotBlacks fills the darkest shade with solid ink to a hard edge.",
			},

			{ t: "h", level: 2, text: "Colour is the frame, washed and thinned" },
			{
				t: "p",
				text:
					"The wash passes blur the frame at half size, across then down, seven taps each. Each " +
					"tap is weighed by how near its depth is to the middle's, so a wash stays within its " +
					"surface and a tower's colour is not laid over the sky.",
			},
			{ t: "p", text: "The page then lays the colour in steps:" },
			{
				t: "ol",
				items: [
					"Flattened from the frame toward the wash, by Wash.",
					"Gathered into a few tones.",
					"Thinned: dark tones toward the paper, as paint let down with water, the hatching left to say how dark it was.",
					"Pigment: denser in the paper's valleys, uneven across the page, and darker at a wash's border.",
					"Multiplied over the paper, which shows through.",
				],
			},
			{
				t: "p",
				text:
					"Wash is one hand: the thinning, the tones and the pigment scale with it together. " +
					"ShadingStyle changes the steps. Flat and Gouache cover the paper. Pencil lays strokes " +
					"mapped on the place, and Marker strokes across the page. InkWash keeps the tones alone, in the ink. Pastel " +
					"catches on the paper's peaks. Screentone lays sheets of dots, which go to their mean " +
					"tone before they beat with the pixels.",
			},
			{
				t: "p",
				text:
					"Colour, hatching and lines are three layers, laid in that order, each by its own " +
					"Transparency. Palette comes last, over the finished page: it reads how dark each " +
					"pixel is beside the bare paper and gives it a mix of two colours. Nothing before it " +
					"knows of it, so every style works in every palette.",
			},

			{ t: "h", level: 2, text: "Oil is laid a stroke at a time" },
			{
				t: "p",
				text:
					"ShadingStyle Oil lays the frame again in brushstrokes. No stroke is worked out for a " +
					"pixel. A tile of overlapping strokes, 1,024 texels a side, is baked the first time a " +
					"page asks for oil. Each texel holds the way to the middle of the stroke on top there, " +
					"that stroke's own number, and the paint's height. " +
					`${sourceLink("src/extensions/placeEditor/app/viewport/sketchOil.ts")} is all of it.`,
			},
			{
				t: "ol",
				items: [
					"**Where.** The pixel reads the tile on the plane its surface most nearly faces, so strokes are stuck to the place. The sky's plane is the directions round the horizon and up, unrolled without changing a stroke's shape.",
					"**Which way.** StrokeFlow turns strokes along the form: round what stands, along a slope, level in the sky. Near an edge or a shadow they run along it, by the wash's gradient. The tile's strokes lie one way, so four turns of it stand for every direction, and strokes of the nearest two are mixed.",
					"**How broad.** StrokeSize on the page at any distance, under half that where the tone changes fast. Two sizes are mixed, as the hatching's are.",
					"**What colour.** The wash, read once at the middle of the stroke, so a stroke is one colour along its length. If the middle is hidden or off the screen, the wash at the pixel.",
					"**What light.** The height's slope is lit by the sun where it falls on the surface, and by the sky's light where it does not. Impasto scales it.",
				],
			},
			{
				t: "p",
				text:
					"Mixing two sets is always by a stroke's own number: it is wholly there or not. So " +
					"nothing fades, and as the camera moves one stroke comes or goes at a time. At rest " +
					"the page is the same every frame.",
			},

			{ t: "h", level: 3, text: "Painterly" },
			{
				t: "p",
				text:
					"The Painterly preset is after *Dragon Valley* by Mattydou and Opus 5.6, used with " +
					"their permission under 0BSD. Their film was rendered frame by frame; here it is two " +
					"changes to oil.",
			},
			{
				t: "ul",
				items: [
					"**StrokeAlong Slope.** A stroke lies down its surface, the way up taken out of the normal: upright on a wall, down a slope. Only the normal says which way, so strokes hold still as the camera moves.",
					"**StrokeTaper.** A bristle brush's footprint over each stroke of the tile: round at its head, tapering to its tail, the tail broken dry. Where the brush missed, the next size's stroke shows thinly. It reads nothing more.",
					"**PainterlyLight.** A grade of the place's own light, not a light of its own. The sun's share is read once, from the shadow maps, at the surface under the stroke's middle, so a stroke is wholly lit or wholly in shade. Shade turns the colour's own hue toward ShadowTint at its own value, nearly all the way only in the darkest few percent; light lifts the value and turns pale colours toward LightTint; BandTint lies where one turns to the other. AerialPerspective fades to a pale haze of ShadowTint's hue, not the paper.",
				],
			},
			{
				t: "p",
				text:
					"The page that lays oil is a third shader module, built with the tile, away from the " +
					"frame. Until both are ready, what is laid in oil is laid in gouache. A page without " +
					"oil reads none of it.",
			},

			{ t: "h", level: 2, text: "The paper is baked once" },
			{
				t: "p",
				text:
					"The paper's tooth and the slow noises a page is uneven by were once worked out for " +
					"every pixel, and were most of the page's cost. Now they are made once, into a texture " +
					`${F.textureSize} texels a side that repeats at every edge:`,
			},
			{
				t: "table",
				head: ["Channel", "Holds", "Read for"],
				rows: [
					["Red", "The paper's height, each PaperType its own", "Tooth, granulation, what skips"],
					[
						"Green",
						"A slow cloud of three sizes",
						"What is uneven across a page, read much enlarged",
					],
					["Blue, alpha", "Two plain noises", "Where a line wavers, and where the pen lifts"],
				],
			},
			{
				t: "ul",
				items: [
					"Green, blue and alpha are the same on every paper, so changing PaperType changes only the tooth under the page.",
					"It is made from arithmetic: there is no image file.",
					"Each paper is made the first time a page asks for it, a few rows at a time between other work. Made at once, it held a desktop's page for about 80 ms. Until it is ready the page is drawn without it, and the view draws again when it is.",
					"One texel is one pixel of a view 1080 high. The paper stays on the screen while the place moves under it, as paper does.",
				],
			},
			{
				t: "p",
				text:
					"Each PaperType adds a few numbers for how it takes paint: a tint, how much tooth " +
					"shows, how much pigment settles, how far the lights are laid on in white (Toned), and " +
					"how far it dulls colour (Newsprint). The page reads one paper as it reads another, so " +
					"a type of paper costs a frame nothing. Age and Fold are drawn over it.",
			},

			{ t: "h", level: 2, text: "The page's edge is a shape and a style" },
			{
				t: "p",
				text:
					"EdgeFadeShape gives every pixel a measure: 0 at the shape's edge, 1 at the furthest " +
					"from it. EdgeFade's amount sets a border on that measure. Up to 0.3 the border " +
					"widens. Past 0.3 it keeps its width and moves in, until at 1 nothing is painted. " +
					"Under 0.3, a shape whose measure falls below 0 inside the screen (Ellipse's corners, " +
					"Selection, Splash, Horizon) is drawn out toward the screen's edges by as much as the " +
					"border falls short, and each EdgeStyle's widths in pixels narrow with it, so a little " +
					"is a thin border and none is none.",
			},
			{
				t: "table",
				head: ["EdgeFadeShape", "The measure"],
				rows: [
					["`Ellipse`", "In from the screen's edges, squarer than a circle."],
					["`Margins`", "In from the nearest edge, as wide at the sides as at the top."],
					["`Corners`", "Out from the four corners."],
					["`Bands`", "In from the top and the bottom."],
					[
						"`Selection`",
						`Near the selection, from the spread: ${F.spreadRows} rows, the nearest selected place found across then down, so it is round, not square. With nothing selected, Ellipse.`,
					],
					[
						"`Splash`",
						"Inside a blob whose lobes come from the effect's own seed (its UniqueId, else its name), fixed to the screen.",
					],
					["`Diagonal`", "From the lower left toward the upper right."],
					[
						"`Horizon`",
						"About the horizon line, worked out on the host from the camera's pitch, fading sooner up into the sky than down to the ground.",
					],
					["`Grounded`", "From the bottom up."],
				],
			},
			{
				t: "p",
				text:
					"EdgeStyle then ends the painting along that border. Ragged breaks it with the page's " +
					"slow noise, into a wash's hard edge. Torn draws the sheet torn away over the page " +
					"beneath. Brushed, Soft, Dry, Hatched and Stipple are each a few lines of the page " +
					"shader on the same measure.",
			},
			{
				t: "p",
				text:
					"Bleed wicks the wash out past its edge into branching channels. They come from a " +
					`second baked texture, ${F.textureSize} texels a side and one byte each: thin winding ` +
					"channels of three sizes, bent by a slower noise. Read against a level that rises " +
					"past the edge, the strongest channels reach furthest and taper. The rim is darker, " +
					"where the wash dried last. Taped reads the same texture for the rare seep under its " +
					"tape. It is made the first time either style asks for it.",
			},
			{
				t: "p",
				text:
					"Watercolour drops water along the wash's edge. A third baked texture, " +
					`${F.textureSize} texels a side in four bytes, holds drops of many sizes, some overlapping: ` +
					"how high they stand as half balls, their rims, each drop's pigment, and how near its " +
					"middle. Each drop carries the wash past the edge as far as it stands high, so the edge " +
					"is a run of round lobes, paler within and darker at the rim where the pigment dried, " +
					"with a little colour run on past it. It is made the first time the style asks for it.",
			},
			{
				t: "ul",
				items: [
					"Each later style is one branch on a uniform, with at most two texture reads and no loops.",
					"Torn, Taped and Bleed measure their edge in pixels with the GPU's derivatives, which WGSL allows only where every pixel takes the same branch. So EdgeStyle is the same for every pixel: it is the page's, and no part has its own.",
					"Kept parts, and a kept selection, end where the page does.",
				],
			},

			{ t: "h", level: 2, text: "Distance and focus leave the far a drawing" },
			{
				t: "ul",
				items: [
					"**DistanceFade** stops the painting past about that many studs, at a broken edge, and leaves the drawing.",
					"**FocusDistance** and **InFocusRadius** paint a ball whole round the point FocusDistance straight ahead, on the view's middle ray, and leave the rest a drawing. **FocusShape** `Band` paints every distance within the radius instead, whichever way. Either ends as a wash does, at a hard broken edge.",
					"**TransitionStyle** says how a painted region meets a drawing at the selection, the focus and DistanceFade: `Automatic` as above, or one way for all of them over **TransitionWidth**. Outside the selection the selection's spread says how far; the other borders are measured in studs. Only the noises the page has already worked out are read.",
					"**AerialPerspective** lightens gradually: lines thinner and paler, washes nearer the paper, hatching sparser. It comes to about two thirds of its whole over 320 studs, or over half the DistanceFade where there is one, so the far is pale before it is cut. A line is as far as the nearer of the two surfaces it parts, or a tower's outline against the sky would be the sky's.",
					"**SkyStyle** paints the sky as the rest, leaves it bare paper, or lays one soft wash of its tone.",
				],
			},

			{ t: "h", level: 2, text: "Lines hold still while the camera moves" },
			{
				t: "p",
				text:
					"A line's waver and its lifts are read from noise fixed to the screen, so a line " +
					"crossing the screen would change shape as it went. Two things steady it.",
			},
			{
				t: "ul",
				items: [
					"**The hand is steadied.** The view counts how far the camera is moving, 0 to 1: up over three frames of a move, down over twenty at rest. Moving, the waver and the lifts are eased most of the way out, and the paper's grain in a wash is let down. At rest they come back.",
					`**A line is partly the frame before's.** Found from one depth sample a pixel, an edge steps a whole pixel at a time, and a far line's few pixels pop in and out. While moving, the edges pass reads the frame before's lines where this surface was then, with that frame's view, and takes up to ${F.trail} of a line from it at full speed. Where the surface there was another one, it takes nothing. At rest nothing of the frame before is read.`,
				],
			},
			{
				t: "p",
				text:
					"In the test that added it, moving 0.07 studs a frame past posts 150 to 440 studs " +
					"away at 1920×1080, the lines' popping from frame to frame fell by more than half. " +
					"When the view draws " +
					"smaller during a fast move, it keeps the effect's targets for each size, so coming " +
					"back makes none of them again.",
			},
			{
				t: "p",
				text:
					"Boil is the opposite on purpose: the lines and hatching drawn anew, BoilRate times a " +
					"second. Each step reads its waver from a place given by a hash of the step's count, " +
					"so a moment is always the same drawing. The view asks for a frame when the next step " +
					"is due, and none when nothing boils. The paper and the washes do not boil, nor do " +
					"Technical lines or a Halftone screen.",
			},

			{ t: "h", level: 2, text: "Each part's look is one of thirty slots" },
			{
				t: "p",
				text:
					"SketchbookStyle and SketchbookMaterialProperties give parts a look of their own: an " +
					"ink, a line style, hatching, shading, a wash and the line controls. Each setting of a " +
					"part comes from the first of these that sets it:",
			},
			{
				t: "ol",
				items: [
					"A SketchbookStyle in the part itself.",
					"The SketchbookStyle of the nearest Model round it, then of each Model further out.",
					"The SketchbookMaterialProperties for the part's material.",
					"The SketchbookEffect's own setting.",
					"The setting's default.",
				],
			},
			{
				t: "p",
				text:
					"All of this is worked out on the host, never on the GPU. " +
					`${sourceLink("src/extensions/placeEditor/core/scene.ts")} walks Workspace once when ` +
					"the place changes and gives each part the set of overrides from its own chain, each " +
					"set kept once. `SketchbookSlotTable` merges a set over its material's settings and " +
					"the effect's, setting by setting. Two parts with the same result share a slot.",
			},
			{
				t: "table",
				head: ["Slot", "Is"],
				rows: [
					["0", "The page's own look."],
					[
						`1 to ${F.slots - 2}`,
						"A look of its own, given out in the order looks are first asked for.",
					],
					[
						`${F.slots - 1}`,
						"Kept: left as the place draws it (Keep, or the SketchbookIgnore tag).",
					],
				],
			},
			{
				t: "p",
				text:
					`Past ${F.slots - 2} looks a part is drawn as the page, and the view's stats count it. ` +
					"Keep is taken from the most specific level that says. The tag counts as Keep at its " +
					"own level, so a SketchbookStyle with Keep `Paint` deeper inside paints its part again.",
			},
			{ t: "p", text: "The GPU reads a part's look in three places:" },
			{
				t: "ul",
				items: [
					"A storage buffer of each part's slot by its row, which the strokes' vertex shader reads.",
					"The slots target: the view draws the parts with a look of their own again, against the depth, each writing its slot in red, eight steps apart, with alpha whole. After multisampling resolves a pixel, red over alpha is still the slot.",
					`A uniform array of ${F.slots} slots, ${F.slotFloats} floats each, beside the page's own block of ${F.uniformFloats} floats.`,
				],
			},
			{
				t: "p",
				text:
					"A slot holds each setting worked out, the page's own number where the look says " +
					"nothing of it. A look can have every setting of the effect that a pixel can be told " +
					"by the surface it shows. The paper, the framing, the fades and the sky are the whole " +
					"page's. So is Reflections: the place's own shader paints it into the frame before " +
					"there is a page, with one share for all of it.",
			},
			{
				t: "p",
				text:
					"The page that reads slots is a second shader module, built the first time a place " +
					"has a look of its own or a glow to paint. A page without them reads no texture more " +
					"and does no work more.",
			},

			{ t: "h", level: 3, text: "A line takes the nearer part's look" },
			{
				t: "p",
				text:
					"A line lies across two surfaces' pixels: half of a box's outline is on the floor " +
					"behind it. The edges pass reads a line where the nearer surface is. So the page " +
					"finds that owner again: it loads the depth copy at four neighbours, at the edges' " +
					"own reach, takes the nearest of those and the pixel itself, and reads that pixel's " +
					"slot for the line's ink, line style, transparency, boil and palette. The " +
					"strokes do the same, claiming a pixel only where their surface is the nearer one. " +
					"The hatching and colour stay the pixel's own.",
			},
			{
				t: "p",
				text:
					"The edges pass cannot say the owner itself: its four channels are full, and a fifth " +
					"would need another target and another pipeline. So the page finds it, in four loads. " +
					"LineDetail is the exception. It says which folds are lines at all, so where a look " +
					"has its own, a second edges pipeline reads the slot of the nearest of its taps.",
			},

			{ t: "h", level: 3, text: "Clouds are inked into the same two inputs" },
			{
				t: "p",
				text:
					"The sky has no depth, so the edges pass finds no lines in it, and the clouds are laid " +
					"into it as one texture that does not say which cloud a pixel is. Without a " +
					"SketchbookStyle in them the page draws no line on a cloud, and no pass runs.",
			},
			{
				t: "p",
				text:
					"With one, each sheet of cloud from the farthest styled one on is drawn again, in the " +
					"sky's pixels alone, over the edges and the slots target. Its outline is a line's " +
					"strength like any other, and its slot a part's, so every pen, the waver, the paper, " +
					"the palette and the page's edge treat a cloud as they do a part. " +
					`${sourceLink("src/extensions/placeEditor/app/viewport/cloudInk.ts")} is the pass.`,
			},
			{
				t: "ul",
				items: [
					"**The line is as wide at any distance.** A pixel's distance from the outline is the cloud's value less the level its edge is at, over how fast that value changes a pixel. It is worked out at the view's own size, not the clouds' half size, and it moves with the cloud between pixels, so it does not shimmer.",
					"**It is simpler than the cloud.** The baked noise is read two and a half sizes smaller than the sky reads it, so specks of a few pixels get no outline. On an Altocumulus layer, whose cells are small, the line goes round patches of cells.",
					"**Nearer sheets hide lines by as much as they hide the sky**, so a cloud with some Transparency shows the outlines behind it.",
					"**Lines go before the clouds do** toward the horizon, where clouds are bands a few pixels high.",
					"**Beside a part** the cloud's pen is let go, or it would draw the part's outline again.",
				],
			},

			{ t: "h", level: 2, text: "Its cost follows the pixels, not the parts" },
			{
				t: "p",
				text:
					"Desktop measurements: an RTX 5080 through Dawn in Roswaal's own tests, GPU timestamp " +
					"queries, median of 40 or 60 frames at rest, 20 Dec 2026. The post passes include " +
					"the view's composite.",
			},
			{
				t: "table",
				head: ["Measured", "1920×1080", "2732×2048"],
				rows: [
					["Post passes, a few shapes, lines whole", "0.155 ms", "0.411 ms"],
					["Post passes, a city of 19,600 blocks, lines whole", "0.150 ms", "0.400 ms"],
					["Strokes and combine, every block stroked (19,601 parts)", "0.156 ms", "0.265 ms"],
					["Strokes and combine, one block in seven stroked (2,800 parts)", "0.048 ms", "0.070 ms"],
					["Page pass alone, Ragged on Ellipse", "0.091 ms", "0.226 ms"],
					["Page pass alone, Bleed on Splash", "0.102 ms", "0.256 ms"],
					["Page pass alone, Oil at its defaults (21 Dec 2026)", "0.36 ms", "1.02 ms"],
				],
			},
			{
				t: "p",
				text:
					"The city costs the same post passes as a few shapes: with no slots, every pass but " +
					"the strokes is per pixel. The strokes grow with the edges they draw. Each EdgeStyle and shape adds a " +
					"few hundredths of a millisecond to the page pass at most. To measure again, set " +
					"`SKETCHBOOK_STROKES` or `SKETCHBOOK_EDGES` to a folder and run " +
					"`tests/sketchbookstrokes.test.ts` or `tests/sketchbookedges.test.ts`.",
			},
			{
				t: "p",
				text:
					`The effect is drawn from Level ${DOCS_EFFECTS_FROM_LEVEL}, the first level for ` +
					"desktops alone. Its shaders still keep the rules Roswaal's renderer follows for " +
					"Apple's GPUs, where each call to a function is inlined whole, so a shader pays for " +
					"every call site, even one a branch skips:",
			},
			{
				t: "ul",
				items: [
					"Each heavy lookup has one call. The sun's shadow maps are read in one place, once a hatched pixel.",
					"The page shader has no loops. The spread's steps loop, over a target 64 rows high.",
					"The costly noises are baked: the paper's tooth, its slow clouds, the noises lines waver and lift by, and Bleed's channels are each a texture read.",
					"Targets are made when first needed and given back when not: a frame with nothing to stroke gives back the strokes' two full-size targets.",
				],
			},

			{ t: "h", level: 2, text: "The techniques it builds on" },
			{
				t: "p",
				text: "Each is a published technique, worked out again in Roswaal's own code:",
			},
			{
				t: "table",
				head: ["Technique", "Used for"],
				rows: [
					["Image-space edges from depth (Saito and Takahashi, 1990)", "The edges pass."],
					["Tone-nested hatching (Praun et al., 2001)", "Strokes that nest from light to dark."],
					[
						"Hatching mapped in world space, its scale stepped by distance (Bénard et al., 2009)",
						"Marks on the surfaces, doubling with distance.",
					],
					[
						"Watercolour as abstraction, then pigment density (Bousseau et al., 2006)",
						"The washes, then the pigment over the paper.",
					],
					[
						"Strokes with one colour, picked up at a point (Haeberli, 1990), laid along the gradient (Litwinowicz, 1997), smaller at detail (Hertzmann, 1998)",
						"Oil's strokes.",
					],
					["Strokes stuck to surfaces (Meier, 1996)", "Oil that holds still as the camera moves."],
					["Paint as a lit height field (Hertzmann, 2002)", "Impasto."],
				],
			},

			{ t: "h", level: 2, text: "Where to read the code" },
			sourceTable([
				[
					"src/extensions/placeEditor/app/viewport/sketchbook.ts",
					"Every pass and its WGSL, the paper and bleed bakes, the uniform block, the slot table, the temporal lines.",
				],
				[
					"src/extensions/placeEditor/app/viewport/sketchStrokes.ts",
					"Feature edges, joins, and the strokes and combine passes.",
				],
				[
					"src/extensions/placeEditor/app/viewport/sketchOil.ts",
					"Oil: the tile of strokes, and the page's lines that lay them.",
				],
				[
					"src/extensions/placeEditor/app/viewport/cloudInk.ts",
					"The clouds that hold a SketchbookStyle, inked into the edges and the slots.",
				],
				[
					"src/extensions/placeEditor/app/viewport/webgpu.ts",
					"Where the view runs the effect: its frame, the selection mask, the slots target, the moving count.",
				],
				[
					"src/extensions/placeEditor/core/lighting.ts",
					"The effect's settings read, and a style's or material's overrides.",
				],
				[
					"src/extensions/placeEditor/core/scene.ts",
					"Each part's SketchbookStyle chain, and the SketchbookIgnore tag.",
				],
				["src/core/rbx/roswaalObjects.ts", "The three classes and every setting."],
				["src/core/rbx/roswaalDrawn.ts", "Which effect is drawn, and why one is not."],
			]),
		],
	};
}
