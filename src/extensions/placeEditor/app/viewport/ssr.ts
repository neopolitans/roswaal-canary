/**
 * SSREffect, Roswaal's own (roswaalObjects.ts): screen-space reflections.
 * What here is the renderer's arithmetic alone, so it is tested without a
 * GPU: which quality levels draw it and how finely, each material's weight
 * as the shader reads it, the uniform block, and what Properties says of it.
 *
 * How it is drawn (WebGPU; see webgpu.ts's SSR_SEEN and ssrSees): the frame
 * the place was last drawn into is kept, made small, with each pixel's
 * distance from the eye beside its light; a reflecting pixel of the next
 * frame follows its mirrored ray through that picture, and where the ray
 * goes behind something there, reflects it. Where it leaves the screen or
 * meets nothing, the reflection is the one round the camera, as without it.
 */

import type { PostEffects, SsrSettings } from "../../core/lighting.js";
import { MATERIAL_SHADE, MATERIALS } from "../../core/materials.js";
import { SCENE_STRIDE } from "../../core/scene.js";

/** How finely a quality level draws an SSREffect. */
export interface SsrQuality {
	/** The most samples along a reflected ray, evenly apart across the kept frame. */
	steps: number;
	/** Halvings between the last sample in front and the first behind. */
	refine: number;
	/** The kept frame's size, as the frame's divided by this. */
	scale: number;
	/** The kept frame's levels, each half the last: a rougher surface reads a smaller one. */
	levels: number;
	/** Reads of the kept frame where the ray lands: 1, or 3 spread along the ray, a streak. */
	taps: number;
	/**
	 * The most samples taken as a group, which one read of a smaller level
	 * passes over where the ray is in front of everything near them
	 * (ssrSees): fewer where the samples are too far apart for the smallest
	 * level to answer for so many. 1, each sample by itself. What is drawn
	 * is the same whatever this is; only what it costs differs.
	 */
	group: number;
}

/**
 * Below this level an SSREffect is not drawn: it is one of the reflections,
 * and Sky reflections is on from Level 19 (renderFeatures.ts), without
 * which litFor leaves the effect out and no pipeline is built for it. A
 * level below with the switch turned on by hand draws none either.
 */
export const SSR_FROM_LEVEL = 19;

/**
 * A level's SSR; null where it is not drawn. Levels 19 to 21: a half-size
 * picture and at most 48 samples a ray. Roswaal's own levels, from 22: the
 * frame's own size, 192, and the streak's three reads. 96 left a ray
 * crossing 1080p's width about 6 pixels a sample, so a thin edge was caught
 * or missed by each pixel's start, a speckled fringe along a reflection's
 * border (the author, 18 Dec 2026); 192 halves the stride. A ray is never
 * sampled more often than once a texel of the picture, so a short one
 * takes fewer; nor a faint or a rough reflection as often as a mirror's
 * (ssrSteps).
 * Every level takes them eight to a group where the kept frame's levels
 * reach that far (SsrQuality.group): the frame is the one drawn sample by
 * sample, byte for byte, and a floor that is all mirror cost a third of what
 * it did at Level 22 and three quarters at Level 21, whose half-size picture
 * has a level fewer and its samples further apart (timings, 18 Dec 2026).
 * Four to a group cost a little more, sixteen no less. With the samples a
 * texel apart, 768 a ray, a mirror cost three fifths of what 192 one by one
 * did, but a faint reflection and a place with little that reflects cost
 * more than they had, so 192 stands.
 */
export function ssrQuality(level: number): SsrQuality | null {
	if (!(level >= SSR_FROM_LEVEL)) return null;
	if (level <= 21) return { steps: 48, refine: 4, scale: 2, levels: 5, taps: 1, group: 8 };
	return { steps: 192, refine: 5, scale: 1, levels: 6, taps: 3, group: 8 };
}

/** The kept frame's size for a view's, and how many levels it has: never past a level 1 texel across. */
export function seenSize(
	width: number,
	height: number,
	quality: SsrQuality,
): { width: number; height: number; levels: number } {
	const w = Math.max(1, Math.ceil(width / quality.scale));
	const h = Math.max(1, Math.ceil(height / quality.scale));
	const most = Math.floor(Math.log2(Math.max(w, h))) + 1;
	return { width: w, height: h, levels: Math.max(1, Math.min(quality.levels, most)) };
}

/**
 * Each material's weight, by its row in MATERIALS (the row a part's look
 * names): what the SSREffect's Materials gives its name, within 0 and 1,
 * and 0 for one not listed. A name MATERIALS has no row for does nothing.
 */
export function ssrWeights(materials: Readonly<Record<string, number>>): Float32Array {
	const out = new Float32Array(MATERIALS.length);
	MATERIALS.forEach((m, i) => {
		const w = Object.hasOwn(materials, m.name) ? materials[m.name] : 0;
		out[i] = Number.isFinite(w) ? Math.min(1, Math.max(0, w)) : 0;
	});
	return out;
}

/**
 * Each material's tint, by its row in MATERIALS, four floats a row (the
 * fourth unused): what the SSREffect's SSRMaterialProperties give its name,
 * each part within 0 and 1, and white for one with none.
 */
export function ssrTints(
	tints: Readonly<Record<string, readonly number[]>> | undefined,
): Float32Array {
	const out = new Float32Array(MATERIALS.length * 4).fill(1);
	MATERIALS.forEach((m, i) => {
		const tint = tints && Object.hasOwn(tints, m.name) ? tints[m.name] : undefined;
		for (let c = 0; c < 3; c++) {
			const v = tint?.[c] ?? 1;
			out[i * 4 + c] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
		}
	});
	return out;
}

/**
 * The weights' place in the block, in floats, a vec4 for every four
 * materials; the tints' after them, a vec4 each; the spreads' after those,
 * a vec4 for every four (ssrSpreads); and the block's length.
 */
export const SSR_WEIGHTS_AT = 32;
export const SSR_TINTS_AT = SSR_WEIGHTS_AT + Math.ceil(MATERIALS.length / 4) * 4;
export const SSR_SPREADS_AT = SSR_TINTS_AT + MATERIALS.length * 4;
export const SSR_BLOCK = SSR_SPREADS_AT + Math.ceil(MATERIALS.length / 4) * 4;

/**
 * The shader's block (SsrU): the view-projection the kept frame was drawn
 * with, the eye it was drawn from and whether there is one, the effect's
 * settings, how finely it is followed and in what groups, then the
 * materials' weights, their tints and their spreads.
 * `seen` null: no frame kept yet, so nothing is read from one. `focal`: 1
 * over the tangent of half the camera's FieldOfView, which with the kept
 * frame's height turns a width in studs at a distance into its texels.
 */
export function ssrBlock(
	settings: SsrSettings,
	quality: SsrQuality,
	seen: { viewProj: ArrayLike<number>; eye: readonly number[]; levels: number } | null,
	focal = 1,
): Float32Array {
	const out = new Float32Array(SSR_BLOCK);
	if (seen) {
		out.set(Array.from(seen.viewProj).slice(0, 16), 0);
		out.set([seen.eye[0], seen.eye[1], seen.eye[2], 1], 16);
	}
	out.set([settings.intensity, settings.maxDistance, settings.thickness, quality.steps], 20);
	out.set([quality.refine, Math.max(0, (seen?.levels ?? 1) - 1), quality.taps, focal], 24);
	out[28] = quality.group;
	out.set(ssrWeights(settings.materials), SSR_WEIGHTS_AT);
	out.set(ssrTints(settings.tints), SSR_TINTS_AT);
	out.set(ssrSpreads(), SSR_SPREADS_AT);
	return out;
}

/**
 * Whether an SSREffect is drawn: one in the lighting the view was given
 * (litFor leaves it out where Roswaal's own objects are off), post effects
 * on, at a level that draws it, with something of it to see.
 */
export function ssrDrawn(
	post: PostEffects | undefined,
	on: boolean,
	quality: SsrQuality | null | undefined,
): boolean {
	const s = on ? post?.ssr : undefined;
	return !!s && !!quality && s.intensity > 0 && s.maxDistance > 0;
}

/**
 * How wide a rough material's reflection is blurred, as the tangent of the
 * angle its mirrored ray is spread by, from its gloss, the tightness of its
 * highlight (MATERIALS): Plastic some two degrees, Concrete some seven.
 * The smooth materials have their own (SSR_SMOOTH).
 */
export function ssrSpread(gloss: number): number {
	return 0.35 / (1 + Math.max(0, gloss) * 0.25);
}

/**
 * The smooth materials' spreads, which are mirrors' or near them: what
 * ssrSpread gives for a gloss is the width of a highlight, and a reflection
 * that wide was soft where a pane of Glass or a polished floor is sharp.
 * By its gloss of 40 SmoothPlastic's was 0.032, near two degrees: read
 * from the kept frame's third or fourth level, its rays turned enough to
 * ripple, a Neon panel's checker came out of a SmoothPlastic floor as soft
 * blots, with some two thirds of the detail the same floor in Glass showed;
 * Foil's, at 0.08, a smear. With these, a sharp reflection in all of them
 * (captures, 20 Dec 2026). Glass and Water are mirrors; Ice and Marble near
 * them; glazed CeramicTiles and SmoothPlastic a hair softer; Glacier and
 * Foil a little more. Mostly under a texel at 1080p, so the kept frame's
 * own level is read, and the streak is not drawn (ssrSees).
 */
export const SSR_SMOOTH: Readonly<Record<string, number>> = {
	Glass: 0.0005,
	Water: 0.0005,
	Ice: 0.001,
	Marble: 0.0015,
	CeramicTiles: 0.002,
	SmoothPlastic: 0.002,
	Glacier: 0.003,
	Foil: 0.004,
};

/** A material's spread by its name: SSR_SMOOTH's, or else ssrSpread's of its gloss. */
export function ssrSpreadOf(name: string): number {
	if (Object.hasOwn(SSR_SMOOTH, name)) return SSR_SMOOTH[name];
	return ssrSpread(MATERIALS.find((m) => m.name === name)?.gloss ?? 0);
}

/** Each material's spread, by its row in MATERIALS (ssrSpreadOf), as the shader reads them; worked out once. */
export function ssrSpreads(): Float32Array {
	spreads ??= Float32Array.from(MATERIALS, (m) => ssrSpreadOf(m.name));
	return spreads;
}
let spreads: Float32Array | undefined;

/**
 * How far from the kept frame's edges a reflection begins to give way to
 * the one round the camera, as a share of the frame's height; its sides by
 * as many texels as its top and bottom. Past an edge the ray sees nothing,
 * so what it meets near one is faded out by the time it is gone, and a
 * reflection runs out softly where the camera turns what it reflects off
 * the screen. At 0.06 of each side's own length, 65 pixels at 1080p's top,
 * a wall that ran off the top of the screen went from its reflection in a
 * floor to the sky's in some 28 pixels at Level 19, near enough a line:
 * what a floor shows of a wall is squeezed on the screen, and the fade with
 * it. At 0.15, some 85 (captures, 20 Dec 2026).
 */
export const SSR_EDGE_FADE = 0.15;

/**
 * The least of a level's samples a reflection is followed with, as a share
 * of them, and in samples: Levels 19 to 21's own count, so those levels
 * follow every reflection with all they have, and no level's faintest with
 * fewer than they do. At a third of them, 16 across a half-size picture,
 * a twentieth's reflection of a Neon block lost its top to the sky's and
 * grew a speckled fringe below (captures, 18 Dec 2026): what Neon gives a
 * reflection is many times a lit surface's, and faint it is still plain.
 */
export const SSR_STEPS_LEAST = 0.25;
export const SSR_STEPS_FLOOR = 48;
/**
 * The spread up to which a reflection is a mirror's, followed with every
 * sample: Plastic's and tighter. A wider one is followed with fewer, by as
 * much as it is wider.
 */
export const SSR_MIRROR_SPREAD = 0.045;

/**
 * The most samples one pixel's ray is followed with, of the level's
 * `steps`: fewer the fainter its reflection and the rougher its material.
 * What more samples buy is a thin thing's reflection caught and a clean edge
 * round it (see ssrQuality), and little of either shows in a reflection
 * that is a twentieth of the pixel's colour, or one turned and blurred as
 * Concrete's is; the samples were most of the effect's cost on a desktop
 * GPU, the same for a faint reflection as for a mirror's (a timing, 18 Dec
 * 2026: a 1080p floor reflecting a twentieth, 0.69 ms at Level 22). By the
 * square root of `weight`, the share of the pixel that is its reflection
 * (Intensity by the greater of what it reflects and its material's weight),
 * so half the samples at a quarter; and by how far the material's spread
 * (ssrSpreadOf) is past a mirror's. A whole reflection in Plastic or anything
 * glossier keeps them all, so a mirror is drawn as it was. Where the ray
 * meets something is halved down as finely either way (SsrQuality.refine):
 * fewer samples miss more, they place nothing worse.
 * The shader's own arithmetic, in ssrSees.
 */
export function ssrSteps(steps: number, weight: number, spread: number): number {
	const rough = Math.min(1, SSR_MIRROR_SPREAD / Math.max(spread, 1e-6));
	const share = Math.max(Math.sqrt(Math.min(1, Math.max(0, weight))) * rough, SSR_STEPS_LEAST);
	return Math.min(steps, Math.max(Math.ceil(steps * share), SSR_STEPS_FLOOR));
}

/**
 * How many frames an SSREffect goes on being drawn in full after the last
 * that drew a part which reflects: see ssrRowsBefore. A part at the view's
 * edge, or one the occlusion test hides and shows by turns, would otherwise
 * give up its kept frame and take a frame to have one again each time, its
 * reflection the sky's and the cube's for that frame: a flicker. Half a
 * second at 60 Hz, which the kept frame's passes cost for nothing once.
 */
export const SSR_LINGER_FRAMES = 30;

/**
 * Whether a part can show anything of an SSREffect: its look (a row's 15th
 * word, the material's row in its low byte and its Reflectance as shown in
 * the next), the effect's Intensity, and each material's weight
 * (ssrWeights). As the shader has it (SSR_MIRROR), on the safe side: a
 * Glass part always reflects something, a ForceField never, and a metal is
 * taken at its Reflectance though most show none. A part this says no of
 * draws no pixel that reads the kept frame.
 */
export function ssrReflects(look: number, intensity: number, weights: ArrayLike<number>): boolean {
	const row = look & 255;
	const m = MATERIALS[row];
	if (!m) return true;
	if (m.shade === MATERIAL_SHADE.forceField) return false;
	const mirror = m.shade === MATERIAL_SHADE.glass ? 1 : ((look >>> 8) & 255) / 255;
	// The shader's own least is 0.001, in 32-bit floats.
	return intensity * Math.max(mirror, weights[row] ?? 0) > 0.0009;
}

/**
 * For `count` rows of a list, how many of the rows before each can reflect
 * (ssrReflects), and after the last, how many of them all: a run of rows
 * holds one that reflects where the count after it is more than the count
 * before. For the view to know, from the runs a frame draws, whether
 * anything on screen reflects: where nothing does, the frame is drawn as
 * without an SSREffect, none kept and none composited, which is what the
 * effect cost a place whose reflecting parts are out of view.
 */
export function ssrRowsBefore(
	data: Float32Array,
	count: number,
	intensity: number,
	weights: ArrayLike<number>,
): Uint32Array {
	const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	const before = new Uint32Array(count + 1);
	for (let i = 0; i < count; i++)
		before[i + 1] =
			before[i] + (ssrReflects(words[i * SCENE_STRIDE + 14], intensity, weights) ? 1 : 0);
	return before;
}

/** Whether any of a draw's runs (first row and count, by turns) holds a row that reflects. */
export function ssrInRuns(before: Uint32Array, runs: readonly number[]): boolean {
	for (let i = 0; i < runs.length; i += 2)
		if (before[runs[i] + runs[i + 1]] > before[runs[i]]) return true;
	return false;
}

/**
 * Properties' notes with the SSREffect said among the post effects, where
 * Roswaal's own objects are on and the place has one: by its name where it
 * is drawn, and as not drawn yet under WebGL2, which leaves it out. Off, or
 * with none, the notes as they are.
 */
export function ssrNotes(
	notes: [string, string][],
	post: PostEffects | undefined,
	own: boolean,
	backend: "WebGPU" | "WebGL2" | null,
): [string, string][] {
	// A place's lighting always has its post effects; a stand-in may not, and a
	// note is never worth the 3D view.
	if (!own || !post?.ssr || backend === null) return notes;
	const word = backend === "WebGPU" ? "SSR" : "SSR (not drawn yet)";
	const at = notes.findIndex(([name]) => name === "Post effects");
	if (at < 0) return [...notes, ["Post effects", word]];
	return notes.map((n, i) => (i === at ? [n[0], `${n[1]}, ${word}`] : n));
}
