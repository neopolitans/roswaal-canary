/**
 * Clouds drawn their own way on a SketchbookEffect's page: the outlines, the
 * shading and Keep a SketchbookStyle in Terrain's Clouds, a CloudEffect or a
 * CloudLayer gives them.
 *
 * The clouds are laid into the sky as one texture (clouds.ts), with no depth
 * and nothing to say which cloud a pixel is, and the page's lines are found
 * from depth, so it draws none in the sky. Rather than teach the page of
 * clouds, each sheet is drawn once more over the page's own two inputs, in
 * the sky's pixels alone: the edges, where its outline is another line's
 * strength, and the slots, where it says what it is drawn by as a part does
 * (sketchbook.ts's SketchbookSlotTable). So the pens, the waver, the boil,
 * the paper's tooth, the inks, the palette, the edge fade and the layers'
 * transparencies are a part's own, with nothing of a cloud's in the page.
 *
 * An outline is where the sheet's cloud passes the level its cover is cut
 * at. How far a pixel is from there is the cloud's value less the level over
 * how fast it changes a pixel, worked out at the view's own size from the
 * same two reads the sheet is made of: so a line is as wide in pixels at any
 * distance and any size of the clouds' texture, and moves with the cloud and
 * not from pixel to pixel. Toward the horizon, where clouds crowd into bands
 * a few pixels high, the lines go before the clouds do.
 *
 * The sheets are taken farthest first, as they were laid. One hides the
 * lines behind it by as much as it hides the sky, so a see-through cloud
 * shows the outlines of those beyond it. Those farther than the farthest
 * with a style are left out, and with no style on any nothing is drawn, no
 * pipeline is made and the page is the one drawn without this.
 */

import type {
	CloudsParams,
	CloudType,
	SketchbookLineStyle,
	SketchbookMaterialSettings,
} from "../../core/lighting.js";
import {
	CLOUD_CURVE,
	CLOUD_LOOKS,
	CLOUD_NOISE_SIZE,
	CLOUD_REACH,
	type CloudStackEntry,
	FINE_WEIGHT,
	SLOW_WEIGHT,
} from "./clouds.js";
import {
	SKETCHBOOK_KEPT_SLOT,
	SKETCHBOOK_SLOT_STEP,
	type SketchbookSettings,
} from "./sketchbook.js";

/**
 * What of a style a part's slot holds for some clouds: Keep, the lines'
 * style and ink, how the colour is laid and in what palette, how much of
 * each is laid, and the boil. The hatching and the spot blacks are laid on
 * surfaces and the line controls and LineDetail along edges, and a cloud has
 * neither (roswaalObjects.ts's `appliesTo`), so they are left out: clouds
 * alike but for those share a slot. LineStyle None is no outline, and no slot's.
 */
export function cloudInkSet(style: SketchbookMaterialSettings): SketchbookMaterialSettings {
	const { keep, lineStyle, lineColor, shadingStyle, wash } = style;
	return {
		...(keep !== undefined ? { keep } : {}),
		...(lineStyle && lineStyle !== "None" ? { lineStyle: lineStyle as SketchbookLineStyle } : {}),
		...(lineColor ? { lineColor } : {}),
		...(shadingStyle ? { shadingStyle } : {}),
		...(wash !== undefined ? { wash } : {}),
		...Object.fromEntries(
			CLOUD_LOOK.flatMap((name) => (style[name] !== undefined ? [[name, style[name]]] : [])),
		),
	};
}

/** The effect's other settings that mean something for a cloud. */
const CLOUD_LOOK = [
	"intensity",
	"lineInk",
	"outlinesTransparency",
	"colorTransparency",
	"palette",
	"duotoneDark",
	"duotoneLight",
	"aerialPerspective",
	"boil",
	"strokeSize",
	"strokeFlow",
	"impasto",
] as const;

/**
 * How wide some clouds' outline is, pixels of a view 1080 high; 0 for none.
 * The page has no lines on clouds, so a style says it wants some by setting
 * any of LineStyle, LineColor and LineWidth, and what it leaves out of
 * those is the page's. None with LineStyle None, on clouds left as they
 * are, or on a page whose lines are left out.
 */
export function cloudInkWidth(
	style: SketchbookMaterialSettings | undefined,
	page: Pick<SketchbookSettings, "lineWidth" | "outlinesTransparency">,
): number {
	if (!style || style.keep || style.lineStyle === "None") return 0;
	if ((style.outlinesTransparency ?? page.outlinesTransparency) >= 1) return 0;
	if (!style.lineStyle && !style.lineColor && style.lineWidth === undefined) return 0;
	return Math.max(0, style.lineWidth ?? page.lineWidth);
}

/** The styles of the clouds a view draws, as a page's slots are asked for: the Clouds' first, then each layer's. */
export function cloudInkStyles(
	clouds: CloudsParams | undefined,
	cap: number,
): (SketchbookMaterialSettings | undefined)[] {
	if (!clouds) return [];
	return [clouds.sketch, ...(clouds.layers ?? []).slice(0, Math.max(0, cap)).map((l) => l.sketch)];
}

/**
 * Some clouds' two slots: what they are drawn by, and the same with no pen
 * or ink of their own, for the sky beside a part. A pen reads the lines a
 * few pixels round where it draws (charcoal its smudge, a brush its
 * breadth), so a cloud's own there would draw the part's outline again.
 */
export interface CloudInkSlots {
	own: number;
	beside: number;
}

/** A style's slots, `slotOf` giving a set of settings its own. No style, the page's: 0. */
export function cloudInkSlots(
	style: SketchbookMaterialSettings | undefined,
	slotOf: (set: SketchbookMaterialSettings) => number,
): CloudInkSlots {
	if (!style) return { own: 0, beside: 0 };
	const set = cloudInkSet(style);
	const {
		lineStyle: _style,
		lineColor: _ink,
		lineInk: _by,
		outlinesTransparency: _laid,
		...fill
	} = set;
	const own = slotOf(set);
	return { own, beside: Object.keys(fill).length < Object.keys(set).length ? slotOf(fill) : own };
}

/** One sheet as it is inked: which, its slots (0 the page's), and its outline's width (0 none). */
export interface CloudInkSheet {
	entry: CloudStackEntry;
	slots: CloudInkSlots;
	width: number;
	/** 0 to 1: how firmly its outline is drawn, less for clouds nearly all see-through. */
	press: number;
	/** A small-celled sheet's clumps, outlined in place of its cells: see `cloudClumps`. */
	clumps?: CloudClumps;
}

/** How a small-celled sheet's clumps are read: the noise's size, and how far under the cells' own level their edge is. */
export interface CloudClumps {
	/** The mip level the shapes are read at. */
	lod: number;
	/** What the level is lowered by. */
	drop: number;
}

/** The size of the noise that has a sheet's few largest shapes and none of its small ones. */
const CLUMP_LOD = 4;
/** How many sizes smaller again the cells are read, so they only round the patch's edge. */
const CELLS_SMALLER = 2;
/** How much of them is left there: more, and a patch comes apart into rings again; none, and its edge is one long bare curve. */
const CELLS_KEPT = 0.45;
/** How far a cell stands above the sky between it and the next, as a share of the detail's weight. */
const CELL_RISE = 0.1;

/**
 * The clumps of a type of cloud made of small cells (its detail outweighs
 * its shapes, as an Altocumulus's does), whose outline goes round a patch of
 * cells and not each one: a line on every puff filled the sky with small
 * rings. A patch is where the shapes the cells are gathered by, read small
 * enough to have no cells of their own, pass the cells' level less what a
 * cell stands above the average, so its edge is about its outer cells. The
 * size is the sheet's own and not the screen's, so the patches are the same
 * ones wherever the camera is. Undefined for the other types, which are
 * outlined as they are.
 */
export function cloudClumps(type: CloudType): CloudClumps | undefined {
	const [shapes, , fine, fibre] = CLOUD_LOOKS[type].weights;
	if (fine + fibre <= shapes) return undefined;
	return { lod: CLUMP_LOD, drop: (fine + fibre) * CELL_RISE };
}

/**
 * The sheets a page's clouds are inked from, of those laid (`order`,
 * farthest first): from the farthest that is drawn its own way, as those
 * nearer hide it. Null where none is. `slots`: each style's slot, as
 * `cloudInkStyles` lists them.
 */
export function cloudInkSheets(
	clouds: CloudsParams,
	order: readonly CloudStackEntry[],
	slots: readonly CloudInkSlots[],
	page: Pick<SketchbookSettings, "lineWidth" | "outlinesTransparency">,
): CloudInkSheet[] | null {
	const sheets = order.map((entry): CloudInkSheet => {
		const of = entry.base ? clouds.effect : clouds.layers?.[entry.layer];
		const style = entry.base ? clouds.sketch : clouds.layers?.[entry.layer]?.sketch;
		const clumps = entry.base ? undefined : cloudClumps(clouds.layers![entry.layer].type);
		return {
			entry,
			slots: slots[entry.base ? 0 : entry.layer + 1] ?? { own: 0, beside: 0 },
			width: cloudInkWidth(style, page),
			// Whole until it is mostly see-through, then let up to nothing at 1.
			press: Math.sqrt(1 - Math.min(1, Math.max(0, of?.transparency ?? 0))),
			...(clumps ? { clumps } : {}),
		};
	});
	const first = sheets.findIndex((sheet) => sheet.slots.own !== 0 || sheet.width > 0);
	return first < 0 ? null : sheets.slice(first);
}

/** Floats in a sheet's own uniform: see `Ink` in CLOUD_INK_WGSL. */
export const CLOUD_INK_BLOCK = 32;

/** How near a cloud's outline says its cloud is, in the edges' alpha: what a brush's width and the aerial perspective read. */
const NEARBY = 0.2;

/**
 * How many sizes smaller of the noise the clouds are read for their outline
 * than for the sky, in a view 1080 high: what of a cloud is under some
 * dozen of its pixels is left out, as a hand would leave it, near and far
 * alike. Without, each puff was
 * hung about with specks of a few pixels, each with a line of its own.
 * Clouds left as they are are read as they were laid.
 */
const SIMPLER = 2.5;

/** A sheet's uniform: the view inverted, the eye, its slot and outline. `bias`: the noise's mip bias. */
export function cloudInkBlock(
	sheet: CloudInkSheet,
	view: { inverse: ArrayLike<number>; eye: readonly number[]; height: number },
	page: Pick<SketchbookSettings, "lineWidth">,
	bias: number,
): Float32Array {
	const out = new Float32Array(CLOUD_INK_BLOCK);
	out.set(Array.from(view.inverse).slice(0, 16), 0);
	const kept = sheet.slots.own === SKETCHBOOK_KEPT_SLOT;
	const simpler = Math.max(0, SIMPLER + Math.log2(view.height / 1080));
	out.set([view.eye[0], view.eye[1], view.eye[2], bias + (kept ? 0 : simpler)], 16);
	const half = (sheet.width * view.height) / 1080 / 2;
	out.set(
		[
			(sheet.slots.own * SKETCHBOOK_SLOT_STEP) / 255,
			// Never under half a pixel each side: a line thinner than one comes and goes.
			sheet.width > 0 ? Math.max(half, 0.5) : 0,
			sheet.width > 0 ? sheet.press : 0,
			kept ? 1 : 0,
		],
		20,
	);
	// How far a part's own line reaches from it, as the edges find it: the
	// sky's pixels that near one are its outline's. And how far from that
	// line a pen reads it, with the hand's waver.
	const unit = view.height / 1080;
	const reach = Math.max(1, Math.round((page.lineWidth * unit) / 2));
	out.set(
		[
			reach,
			reach + Math.max(2, Math.ceil((3.5 + 2 * page.lineWidth) * unit)),
			(sheet.slots.beside * SKETCHBOOK_SLOT_STEP) / 255,
			0,
		],
		24,
	);
	const clumps = !kept && sheet.width > 0 ? sheet.clumps : undefined;
	if (clumps) out.set([clumps.lod, (0.6 * 2 ** clumps.lod) / CLOUD_NOISE_SIZE, clumps.drop, 1], 28);
	return out;
}

/** The shell a ray meets, as clouds.ts's fsCloudLayer has it: `height` the sheet's. */
const SHELL = /* wgsl */ `	let far = ink.inv * vec4f(i.ndc, 1.0, 1.0);
	let dir = normalize(far.xyz / far.w - ink.eye.xyz);
	let b = (ink.eye.y + ${CLOUD_CURVE}.0) * dir.y;
	let c = (ink.eye.y - height) * (ink.eye.y + ${2 * CLOUD_CURVE}.0 + height);
	let disc = b * b - c;
	let s = sqrt(max(disc, 0.0));
	let inside = c < 0.0;
	let t = select(c / max(s - b, 1e-3), c / min(-b - s, -1e-3), inside);
	let hit = inside || (b < 0.0 && disc > 0.0);
	let reach = select(${CLOUD_REACH}.0, clamp(t, 0.0, ${CLOUD_REACH}.0), hit);
`;

/**
 * The sheets' WGSL: fsInkBase the Clouds' own, fsInkSheet a CloudLayer's.
 * The cloud's value, its cover and its alpha are clouds.ts's, term for term
 * but for the light, which nothing here is drawn by. Two targets: the edges
 * (red the line's strength, alpha how near), laid over what is there by how
 * much this cloud hides it; and the slots (red the slot, green how much of a
 * cloud left as it was a pixel is), written whole where this cloud is what
 * is seen.
 */
export const CLOUD_INK_WGSL = /* wgsl */ `
struct Ink {
	inv: mat4x4f,
	// The eye, and the noise's mip bias: the clouds are laid at half the view's size or a quarter, a size or two smaller of the noise.
	eye: vec4f,
	// The slot as its target holds it, half the outline's width in pixels, how firmly it is drawn, and whether these clouds are left as the place draws them.
	line: vec4f,
	// How far from a part its own outline lies, how far from it a pen reads that, and the slot between the two.
	parts: vec4f,
	// A small-celled sheet's clumps: the noise's size they are read at, a texel of it, how much lower their edge is, and whether the line goes round them.
	clump: vec4f,
}
struct CloudU { shape: vec4f, tint: vec4f, place: vec4f, light: vec4f, evolve: vec4f, blend: vec4f }
struct CloudSheetU { shape: vec4f, tint: vec4f, shade: vec4f, m1: vec4f, m2: vec4f, offs: vec4f, weights: vec4f, light: vec4f, look: vec4f, more: vec4f }
@group(0) @binding(0) var<uniform> ink: Ink;
@group(0) @binding(1) var cloudNoise: texture_2d<f32>;
@group(0) @binding(2) var cloudRepeat: sampler;
@group(0) @binding(3) var depthKept: texture_2d<f32>;
@group(0) @binding(4) var<uniform> cloudU: CloudU;
@group(0) @binding(5) var<uniform> sheetU: CloudSheetU;
override CLOUD_EVOLVE: bool = false;

struct SOut { @builtin(position) at: vec4f, @location(0) ndc: vec2f }
@vertex fn vsInk(@builtin(vertex_index) i: u32) -> SOut {
	let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1));
	return SOut(vec4f(p, 0.0, 1.0), p);
}

struct Inked { @location(0) edge: vec4f, @location(1) slot: vec4f }

fn skyAt(p: vec2i, most: vec2i) -> bool {
	return textureLoad(depthKept, clamp(p, vec2i(0), most), 0).r <= 0.0;
}

// Whether a part is r pixels from a pixel of the sky, across or down.
fn besidePart(p: vec2i, most: vec2i, r: i32) -> bool {
	return !skyAt(p - vec2i(r, 0), most) || !skyAt(p + vec2i(r, 0), most) || !skyAt(p - vec2i(0, r), most) || !skyAt(p + vec2i(0, r), most);
}

// A pixel of one sheet: whether it is in a cloud, its value less the level its
// outline is at, how fast that changes a pixel, how much of the sky it hides,
// and how far off it is.
fn inked(at: vec4f, inside: bool, over: f32, slope: vec2f, seen: f32, hit: bool, off: f32) -> Inked {
	let p = vec2i(at.xy);
	let most = vec2i(textureDimensions(depthKept)) - 1;
	if (!hit || !skyAt(p, most)) {
		discard;
	}
	// Pixels from the outline. Where the cloud hardly changes, nothing is near one.
	let away = abs(over) / max(length(slope), 1e-9);
	// Gone before the clouds crowd toward the horizon.
	let near = 1.0 - smoothstep(0.5, 0.78, off);
	var line = ink.line.z * near * (1.0 - smoothstep(ink.line.y - 0.5, ink.line.y + 0.5, away));
	var hides = max(seen, line);
	if (besidePart(p, most, i32(ink.parts.x))) {
		// Beside a part, on the sky's half of its outline: the line there is the part's.
		line = 0.0;
		hides = 0.0;
	}
	var slot = vec4f(0.0);
	if (ink.line.w > 0.5) {
		// Left as they were: the frame's own pixel, by a cloud's soft edge.
		if (seen > 0.02) {
			slot = vec4f(ink.line.x, max(smoothstep(0.0, 0.4, seen), 1.0 / 255.0), 0.0, 1.0);
		}
	} else if ((inside && seen > 0.02) || (line > 0.0 && away < ink.line.y + 1.5)) {
		slot = vec4f(ink.line.x, 0.0, 0.0, 1.0);
		// Beside a part, no pen but on the cloud's own line.
		if (away > ink.line.y + 1.5 && besidePart(p, most, i32(ink.parts.y))) {
			slot.x = ink.parts.z;
		}
	}
	return Inked(vec4f(line, 0.5 * hides, 0.5 * hides, hides), slot);
}

fn shapesOf(p: vec2f) -> vec4f {
	let a = textureSampleBias(cloudNoise, cloudRepeat, p + cloudU.evolve.xy, ink.eye.w);
	if (!CLOUD_EVOLVE) { return a; }
	let b = textureSampleBias(cloudNoise, cloudRepeat, p + cloudU.evolve.zw, ink.eye.w);
	return 0.5 + (a - 0.5) * cloudU.blend.x + (b - 0.5) * cloudU.blend.y;
}

@fragment fn fsInkBase(i: SOut) -> Inked {
	let height = cloudU.place.z;
${SHELL}	let at = (ink.eye.xz + dir.xz * reach + cloudU.place.xy) * cloudU.place.w;
	let here = shapesOf(at);
	let fine = textureSampleBias(cloudNoise, cloudRepeat, at * cloudU.light.z + vec2f(0.31, 0.17), ink.eye.w).g;
	let d = (here.r + (here.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + fine * ${FINE_WEIGHT};
	let slope = vec2f(dpdxFine(d), dpdyFine(d));
	let level = cloudU.shape.x;
	let overcast = cloudU.tint.w;
	let cover = smoothstep(level - cloudU.shape.y, level + cloudU.shape.y, d);
	let thick = mix(clamp((d - level) * cloudU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
	let alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * cloudU.shape.w) * (0.3 + thick)), overcast) * (1.0 - cloudU.blend.z);
	let off = clamp(reach / cloudU.light.w, 0.0, 1.0);
	return inked(i.at, d >= level, d - level, slope, alpha * (1.0 - smoothstep(0.72, 0.97, off)), hit, off);
}

// A clump's shapes, swell and cells, for the sheet's weights. Four reads round
// the point of each, so the line bends where one alone would have corners.
fn clumpOf(p: vec2f, q: vec2f) -> vec4f {
	let r = ink.clump.y;
	let a = vec2f(r, 0.4 * r);
	let b = vec2f(-0.4 * r, r);
	let shapes = 0.25 * (textureSampleLevel(cloudNoise, cloudRepeat, p + a, ink.clump.x)
		+ textureSampleLevel(cloudNoise, cloudRepeat, p + b, ink.clump.x)
		+ textureSampleLevel(cloudNoise, cloudRepeat, p - a, ink.clump.x)
		+ textureSampleLevel(cloudNoise, cloudRepeat, p - b, ink.clump.x));
	let more = ${2 ** CELLS_SMALLER}.0;
	let lod = ink.clump.x + ${CELLS_SMALLER}.0;
	let cells = 0.25 * (textureSampleLevel(cloudNoise, cloudRepeat, q + a * more, lod)
		+ textureSampleLevel(cloudNoise, cloudRepeat, q + b * more, lod)
		+ textureSampleLevel(cloudNoise, cloudRepeat, q - a * more, lod)
		+ textureSampleLevel(cloudNoise, cloudRepeat, q - b * more, lod));
	return vec4f(shapes.r, shapes.b - 0.5, mix(vec2f(0.5), cells.gr, ${CELLS_KEPT}));
}

@fragment fn fsInkSheet(i: SOut) -> Inked {
	let height = sheetU.look.x;
${SHELL}	let w = ink.eye.xz + dir.xz * reach;
	let p = vec2f(dot(sheetU.m1.xy, w), dot(sheetU.m1.zw, w)) + sheetU.offs.xy;
	let q = vec2f(dot(sheetU.m2.xy, w), dot(sheetU.m2.zw, w)) + sheetU.offs.zw + vec2f(0.31, 0.17);
	let here = textureSampleBias(cloudNoise, cloudRepeat, p, ink.eye.w);
	let fine = textureSampleBias(cloudNoise, cloudRepeat, q, ink.eye.w);
	let d = dot(vec4f(here.r, here.b - 0.5, fine.g, fine.r), sheetU.weights);
	let level = sheetU.shape.x;
	// What the line goes round: the cloud, or the clump it is in.
	var over = d - level;
	if (ink.clump.w > 0.5) {
		over = dot(clumpOf(p, q), sheetU.weights) - (level - ink.clump.z);
	}
	let slope = vec2f(dpdxFine(over), dpdyFine(over));
	let overcast = sheetU.tint.w;
	let cover = smoothstep(level - sheetU.shape.y, level + sheetU.shape.y, d);
	let thick = mix(clamp((d - level) * sheetU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
	let alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * sheetU.shape.w) * (0.3 + thick)), overcast) * sheetU.look.z;
	let off = clamp(reach / sheetU.look.y, 0.0, 1.0);
	return inked(i.at, d >= level, over, slope, alpha * (1.0 - smoothstep(0.72, 0.97, off)), hit, off);
}
`;

const FRAGMENT = 0x2;
const TARGET = "rgba8unorm" as const;
/** GPUBufferUsage's UNIFORM and COPY_DST. */
const UNIFORM = 0x40 | 0x08;

/** What a sheet is read from: what the clouds were last laid with (cloudsGpu.ts's `inkFrom`). */
export interface CloudInkSource {
	noise: GPUTextureView;
	repeat: GPUSampler;
	/** The sheet's own words: cloudBlock's for the Clouds, cloudSheetBlock's for a layer. */
	words: GPUBuffer;
}

/** The inking's pipelines and the sheets' uniforms, for one device: made the first time some clouds have a style. */
export class CloudInk {
	private uniforms: GPUBuffer[] = [];
	private constructor(
		private readonly device: GPUDevice,
		private readonly base: GPURenderPipeline,
		private readonly evolve: GPURenderPipeline,
		private readonly sheet: GPURenderPipeline,
	) {}

	/** The three pipelines built away from the frame. */
	static async build(device: GPUDevice): Promise<CloudInk> {
		const module = device.createShaderModule({ code: CLOUD_INK_WGSL });
		const described = (words: 4 | 5, evolve: boolean): GPURenderPipelineDescriptor => ({
			layout: device.createPipelineLayout({
				bindGroupLayouts: [
					device.createBindGroupLayout({
						entries: [
							{ binding: 0, visibility: FRAGMENT, buffer: {} },
							{ binding: 1, visibility: FRAGMENT, texture: {} },
							{ binding: 2, visibility: FRAGMENT, sampler: {} },
							{
								binding: 3,
								visibility: FRAGMENT,
								texture: { sampleType: "unfilterable-float" },
							},
							{ binding: words, visibility: FRAGMENT, buffer: {} },
						],
					}),
				],
			}),
			vertex: { module, entryPoint: "vsInk" },
			fragment: {
				module,
				entryPoint: words === 4 ? "fsInkBase" : "fsInkSheet",
				constants: evolve ? { CLOUD_EVOLVE: 1 } : {},
				targets: [
					{
						format: TARGET,
						// The line over what is there, by how much the cloud hides it;
						// how near it is, one number wherever it is laid whole.
						blend: {
							color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
							alpha: { srcFactor: "constant", dstFactor: "one-minus-src-alpha", operation: "add" },
						},
					},
					{
						format: TARGET,
						// Written whole, or left: its alpha is 1 or 0.
						blend: {
							color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list" },
		});
		const [base, evolve, sheet] = await Promise.all([
			device.createRenderPipelineAsync(described(4, false)),
			device.createRenderPipelineAsync(described(4, true)),
			device.createRenderPipelineAsync(described(5, false)),
		]);
		return new CloudInk(device, base, evolve, sheet);
	}

	/**
	 * The sheets inked, farthest first, into the edges found and the slots
	 * (`fresh`: nothing else is in them, and they are cleared first). One
	 * pass, a triangle a sheet.
	 */
	draw(
		encoder: GPUCommandEncoder,
		to: { edges: GPUTextureView; depth: GPUTextureView; slots: GPUTextureView; fresh: boolean },
		sheets: readonly { block: Float32Array; source: CloudInkSource; base: boolean }[],
		evolve: boolean,
		timestampWrites?: GPURenderPassTimestampWrites,
	): void {
		const d = this.device;
		const pass = encoder.beginRenderPass({
			...(timestampWrites ? { timestampWrites } : {}),
			colorAttachments: [
				{ view: to.edges, loadOp: "load", storeOp: "store" },
				{
					view: to.slots,
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: to.fresh ? "clear" : "load",
					storeOp: "store",
				},
			],
		});
		pass.setBlendConstant({ r: 0, g: 0, b: 0, a: NEARBY });
		sheets.forEach(({ block, source, base }, k) => {
			this.uniforms[k] ??= d.createBuffer({ size: CLOUD_INK_BLOCK * 4, usage: UNIFORM });
			d.queue.writeBuffer(this.uniforms[k], 0, block as Float32Array<ArrayBuffer>);
			const pipeline = !base ? this.sheet : evolve ? this.evolve : this.base;
			pass.setPipeline(pipeline);
			pass.setBindGroup(
				0,
				d.createBindGroup({
					layout: pipeline.getBindGroupLayout(0),
					entries: [
						{ binding: 0, resource: { buffer: this.uniforms[k] } },
						{ binding: 1, resource: source.noise },
						{ binding: 2, resource: source.repeat },
						{ binding: 3, resource: to.depth },
						{ binding: base ? 4 : 5, resource: { buffer: source.words } },
					],
				}),
			);
			pass.draw(3);
		});
		pass.end();
	}

	destroy(): void {
		for (const uniform of this.uniforms) uniform.destroy();
		this.uniforms = [];
	}
}
