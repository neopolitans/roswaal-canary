/**
 * Terrain's Clouds, drawn by Roswaal as one layer of the sky.
 *
 * The layer is a sheet at CLOUD_HEIGHT studs, far above any place, curving
 * down toward the horizon (CLOUD_CURVE): its
 * look and its height were fitted to Studio's captures (20 Dec 2026), in
 * which the clouds barely moved as the camera crossed 300 studs and grew a
 * little as it rose 4,200, which is what a sheet some 20,000 studs up does.
 * Each pixel's ray meets the sheet, and the sheet's cloud there is read from
 * a baked noise texture (CLOUD_NOISE_SIZE a side, made once, as a paper is:
 * Roswaal's own, from arithmetic alone), never worked out per pixel, which
 * a tablet could not afford. Cover sets how much of the sheet the clouds
 * fill, by a level read off the noise's own spread (cloudThreshold), so the
 * share filled is the share asked for; Density how thick and opaque they
 * are; Color tints them. They are lit by the sun (or the moon): one more
 * read along the sheet towards it finds the cloud in its way, so edges the
 * sun reaches are bright and the rest grey beneath, with a silver lining
 * round its disc; near overcast they close into one even grey sheet; and
 * they fade into the horizon's colour with distance.
 *
 * The layer is drawn at half the view's size (a quarter below Level 10,
 * without the sun-side read: cloudDetail) into a texture of its own, and
 * the sky's pass lays it over the sky, so the parts drawn after cover it
 * and nothing reads the depth. Still, as Studio's editor shows them,
 * unless the wind is previewed (Settings' Preview GlobalWind, or a
 * CloudEffect's Wind Always): then they drift with Workspace.GlobalWind.
 * A CloudEffect (cloudsAsDrawn) adds a drift of its own, shapes that
 * change in place (Evolve: the noise read at two places and cross-faded,
 * cloudBlock), another height, and shadows on the place (cloudShadeBlock).
 *
 * Its CloudLayers are more sheets of one type each (CLOUD_LOOKS), read
 * from the same noise at their own scale and stretch (fsCloudSheet), each
 * one more half-size pass into the same texture, farthest from the eye
 * first (cloudStack), so the sky lays them all over itself at once. A view
 * draws the first few (cloudLayerCap); the densest low one casts shadows
 * beside the Clouds' (cloudShadeCaster).
 *
 * Transparency, a CloudEffect's for the Clouds and each CloudLayer's own,
 * scales a sheet's alpha and nothing of its shading, so what is behind
 * shows through the same cloud: the sheets are laid over one another
 * premultiplied, so nothing more is asked of the stack. At 1 a sheet is
 * not drawn, nor is the Clouds' with a CloudEffect's IgnoreTerrainClouds
 * (cloudBaseOpacity). Its Overcast raises every sheet's Cover
 * (overcastCover); the light under it is lighting.ts's overcastLight.
 * A SketchbookStyle on some of them is drawn over the page's sky by
 * cloudInk.ts, and changes nothing here.
 */

import type {
	CloudEffectSettings,
	CloudLayerDrawn,
	CloudsParams,
	CloudType,
	CloudWind,
	LightingParams,
} from "../../core/lighting.js";

/** The sheet's height, in studs: see the module's note. */
export const CLOUD_HEIGHT = 20000;
/** Studs across the noise texture, once round: its largest shapes are a quarter of it. */
export const CLOUD_TILE = 80000;
/** How many times finer the detail is read than the shapes: its tile, CLOUD_TILE over this. */
export const CLOUD_DETAIL = 4;
/**
 * The sheet is not flat but a shell this many studs round about a point
 * below the camera, so it curves down to meet the horizon some 128,000
 * studs off: seen near the horizon it is foreshortened as a sky is, not
 * smeared into endless streaks as a flat sheet would be.
 */
export const CLOUD_CURVE = 400000;
/** How far along a ray the sheet is read, studs, at most: past it, the horizon's. */
export const CLOUD_REACH = 260000;
/** How far off the shell's clouds are gone into the horizon, studs: its horizon's distance. */
export const CLOUD_FADE = 128000;
/** Studs the sheet drifts a second for each stud a second of GlobalWind: far off, it would seem still at one. */
export const CLOUD_WIND = 40;
/** One of the noise texture's sides, in texels. */
export const CLOUD_NOISE_SIZE = 512;
/** Words in the layer's uniform: see cloudBlock. */
export const CLOUD_BLOCK = 24;
/**
 * How often, at Evolve 1, each of the two places the noise is read at for
 * changing shapes is moved, a second: each is seen fade in and out again
 * over ten seconds. Evolve scales it.
 */
export const CLOUD_EVOLVE_RATE = 0.1;

/**
 * How much of the sheet is cloud, by Cover: fitted to Studio's captures of
 * Cover 0.2, 0.5, 0.7 and 0.9 (a wisp, a few wisps, half the sky, overcast).
 */
const COVER_SHARE: readonly (readonly [number, number])[] = [
	[0, 0],
	[0.25, 0],
	[0.35, 0.006],
	[0.5, 0.07],
	[0.6, 0.22],
	[0.7, 0.5],
	[0.8, 0.82],
	[0.9, 0.995],
	[1, 1],
];

/** The share of the sheet that is cloud at a Cover, 0 to 1. */
export function coverShare(cover: number): number {
	const c = Math.min(1, Math.max(0, cover));
	for (let k = 1; k < COVER_SHARE.length; k++) {
		const [x1, y1] = COVER_SHARE[k];
		if (c <= x1) {
			const [x0, y0] = COVER_SHARE[k - 1];
			return y0 + ((y1 - y0) * (c - x0)) / Math.max(1e-9, x1 - x0);
		}
	}
	return 1;
}

/** How much of some clouds is laid over what lies behind them, 0 to 1: what their Transparency leaves. */
export function cloudOpacity(of: { transparency?: number } | undefined): number {
	return 1 - Math.min(1, Math.max(0, of?.transparency ?? 0));
}

/**
 * How much of Terrain's Clouds' own sheet is laid over what lies behind it:
 * what a CloudEffect's Transparency leaves, none with its IgnoreTerrainClouds.
 */
export function cloudBaseOpacity(clouds: CloudsParams): number {
	return clouds.effect?.ignoreTerrainClouds || clouds.noTerrainClouds
		? 0
		: cloudOpacity(clouds.effect);
}

/** Whether Terrain's Clouds' own sheet is drawn: not where a CloudEffect leaves none of it (cloudBaseOpacity). */
export function cloudBaseShown(clouds: CloudsParams): boolean {
	return cloudBaseOpacity(clouds) > 0;
}

/**
 * Whether a place's Clouds draw at all: their own sheet, on with some
 * cover, or a CloudEffect's CloudLayers, whatever the Clouds' Cover -- and
 * with no Clouds under Terrain at all (lighting.ts's noTerrainClouds).
 */
export function cloudsShown(clouds: CloudsParams | undefined): clouds is CloudsParams {
	if (!clouds) return false;
	const layers = (clouds.layers?.length ?? 0) > 0;
	return layers || (coverShare(clouds.cover) > 0 && cloudBaseShown(clouds));
}

/** The Cover a CloudEffect's Overcast 1 raises the clouds' to, and each CloudLayer's: an even grey sheet. */
export const OVERCAST_COVER = 0.9;

/** `cover` under Overcast `overcast`: raised towards OVERCAST_COVER, never lowered. */
export function overcastCover(cover: number, overcast: number): number {
	const o = Math.min(1, Math.max(0, overcast));
	return cover >= OVERCAST_COVER || !(o > 0) ? cover : cover + (OVERCAST_COVER - cover) * o;
}

// -- the noise ----------------------------------------------------------------

/** A whole-number lattice point's hash, 0 to 1, the same for the same point and seed. */
function hash(x: number, y: number, seed: number): number {
	let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Gradient noise (Perlin's, 1985 and 2002: a random slope at each lattice
 * point, the slopes' heights blended by a quintic), about -0.7 to 0.7, one
 * feature a unit, repeating every `period` units both ways.
 */
function gradient(x: number, y: number, period: number, seed: number): number {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const fx = x - xi;
	const fy = y - yi;
	const at = (a: number, b: number, dx: number, dy: number) => {
		const angle =
			hash(((a % period) + period) % period, ((b % period) + period) % period, seed) * Math.PI * 2;
		return Math.cos(angle) * dx + Math.sin(angle) * dy;
	};
	const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const ux = fade(fx);
	const uy = fade(fy);
	const a = at(xi, yi, fx, fy);
	const b = at(xi + 1, yi, fx - 1, fy);
	const c = at(xi, yi + 1, fx, fy - 1);
	const d = at(xi + 1, yi + 1, fx - 1, fy - 1);
	const top = a + (b - a) * ux;
	const bottom = c + (d - c) * ux;
	return top + (bottom - top) * uy;
}

/** Octaves of gradient noise over the tile (u, v from 0 to 1), `base` features across the first. */
function fbm(u: number, v: number, base: number, octaves: number, seed: number): number {
	let sum = 0;
	let amp = 1;
	let total = 0;
	for (let o = 0; o < octaves; o++) {
		const p = base * 2 ** o;
		sum += gradient(u * p, v * p, p, seed + o * 17) * amp;
		total += amp;
		amp *= 0.5;
	}
	return sum / total;
}

/** A texel's channels, from 0 to 1: see cloudNoise. */
function texel(x: number, y: number): [number, number, number] {
	const n = CLOUD_NOISE_SIZE;
	const u = (x + 0.5) / n;
	const v = (y + 0.5) / n;
	// The shapes bent a little by a slower noise, so none lies along the lattice.
	const bentU = u + fbm(u, v, 2, 3, 101) * 0.09;
	const bentV = v + fbm(u, v, 2, 3, 131) * 0.09;
	const shape = 0.5 + fbm(bentU, bentV, 3, 5, 11) * 1.3;
	// Fine detail for the edges, read CLOUD_DETAIL times finer.
	const fine = 0.5 + fbm(u, v, 8, 4, 41) * 1.3;
	const slow = 0.5 + gradient(u * 2, v * 2, 2, 71) * 1.2;
	const unit = (t: number) => Math.min(1, Math.max(0, t));
	return [unit(shape), unit(fine), unit(slow)];
}

/**
 * The noise, made once: CLOUD_NOISE_SIZE texels a side of red, green, blue
 * and alpha, repeating at every edge. Red: the clouds' shapes, six octaves
 * of gradient noise bent by a slower one. Green: billowed detail, read
 * CLOUD_DETAIL times finer, for their edges. Blue: one slow swell, so some
 * stretches of sky are cloudier than others. Alpha: 1.
 *
 * `into`, `from`, `to`: rows `from` up to `to` alone, for cloudNoiseLater.
 */
export function cloudNoise(into?: Uint8Array, from = 0, to = CLOUD_NOISE_SIZE): Uint8Array {
	const n = CLOUD_NOISE_SIZE;
	const out = into ?? new Uint8Array(n * n * 4);
	for (let y = from; y < to; y++)
		for (let x = 0; x < n; x++) {
			const [r, g, b] = texel(x, y);
			out.set(
				[Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255],
				(y * n + x) * 4,
			);
		}
	return out;
}

/** The noise made a few rows at a time with the page's other work let in between. */
export async function cloudNoiseLater(): Promise<Uint8Array> {
	const n = CLOUD_NOISE_SIZE;
	const out = new Uint8Array(n * n * 4);
	for (let from = 0; from < n; from += 16) {
		cloudNoise(out, from, Math.min(n, from + 16));
		await new Promise((done) => setTimeout(done, 0));
	}
	return out;
}

/** The noise's smaller sizes, each a box-filtered half of the one before, down to a texel: mip levels. */
export function cloudMips(top: Uint8Array): Uint8Array[] {
	const levels = [top];
	let size = CLOUD_NOISE_SIZE;
	let from = top;
	while (size > 1) {
		const half = size >> 1;
		const out = new Uint8Array(half * half * 4);
		for (let y = 0; y < half; y++)
			for (let x = 0; x < half; x++)
				for (let c = 0; c < 4; c++) {
					const at = (dx: number, dy: number) => from[((y * 2 + dy) * size + x * 2 + dx) * 4 + c];
					out[(y * half + x) * 4 + c] = Math.round((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
				}
		levels.push(out);
		from = out;
		size = half;
	}
	return levels;
}

/** How the shader makes one number of cloud from the noise: the same weights as CLOUD_WGSL's cloudOf. */
export const SLOW_WEIGHT = 0.6;
export const FINE_WEIGHT = 0.12;
function cloudOf(shape: number, slow: number, fine: number): number {
	return (shape + (slow - 0.5) * SLOW_WEIGHT) * (1 - FINE_WEIGHT) + fine * FINE_WEIGHT;
}

/**
 * The cloud's spread over the sheet: its value at each 256th of the way
 * from the least to the most, as the shader makes it from the noise (shape
 * and swell at a point, detail read CLOUD_DETAIL times finer).
 */
export function cloudSpread(noise: Uint8Array): Float32Array {
	const n = CLOUD_NOISE_SIZE;
	const samples = 256 * 256;
	const values = new Float32Array(samples);
	for (let k = 0; k < samples; k++) {
		const u = ((k % 256) + hash(k, 1, 5)) / 256;
		const v = (Math.floor(k / 256) + hash(k, 2, 5)) / 256;
		const at = (uu: number, vv: number, c: number) => {
			const x = Math.floor((((uu % 1) + 1) % 1) * n);
			const y = Math.floor((((vv % 1) + 1) % 1) * n);
			return noise[(y * n + x) * 4 + c] / 255;
		};
		values[k] = cloudOf(at(u, v, 0), at(u, v, 2), at(u * CLOUD_DETAIL, v * CLOUD_DETAIL, 1));
	}
	values.sort();
	const out = new Float32Array(257);
	for (let i = 0; i <= 256; i++)
		out[i] = values[Math.min(samples - 1, Math.round((i / 256) * (samples - 1)))];
	return out;
}

/** The level the cloud must pass to be drawn, for `share` of the sheet to be cloud. */
export function cloudThreshold(spread: Float32Array, share: number): number {
	const f = (1 - Math.min(1, Math.max(0, share))) * 256;
	const i = Math.min(255, Math.floor(f));
	return spread[i] + (spread[i + 1] - spread[i]) * (f - i);
}

/** How soft a cloud's edge is, in the cloud's own units: the level's ramp is twice this wide. */
const EDGE = 0.085;

/**
 * Where the sheet has drifted to by `seconds`, studs, with the wind:
 * Workspace.GlobalWind's x and z, CLOUD_WIND times over.
 */
export function cloudDrift(clouds: CloudsParams, seconds: number): [number, number] {
	return [-clouds.wind[0] * CLOUD_WIND * seconds, -clouds.wind[1] * CLOUD_WIND * seconds];
}

/**
 * Whether the clouds move with time alone: some wind or drift, shapes that
 * change (Evolve), or a CloudLayer drifting.
 */
export function cloudsDrift(clouds: CloudsParams | undefined): boolean {
	return (
		cloudsShown(clouds) &&
		((cloudBaseShown(clouds) &&
			(clouds.wind[0] !== 0 || clouds.wind[1] !== 0 || (clouds.effect?.evolve ?? 0) > 0)) ||
			(clouds.layers ?? []).some((layer) => layer.motion[0] !== 0 || layer.motion[1] !== 0))
	);
}

/**
 * A place's Clouds as the view draws them: `own`, Roswaal's own objects
 * drawn (the `roswaalObjects` preference), else a CloudEffect is left out;
 * `preview`, Settings' Preview GlobalWind. They follow GlobalWind where the
 * preview is on, unless the CloudEffect's Wind says otherwise (Always even
 * with it off, Off never), and drift by the effect's own Drift beside it.
 * With neither, they are as read: still.
 */
export function cloudsAsDrawn(clouds: CloudsParams, own: boolean, preview: boolean): CloudsParams {
	const { effect: read, layers: _drawn, sketch, ...kept } = clouds;
	const effect = own ? read : undefined;
	// A SketchbookStyle is one of Roswaal's own too.
	const rest = own && sketch ? { ...kept, sketch } : kept;
	const windOf = (mode: CloudWind, drift: readonly number[]): [number, number] => {
		const follows = mode === "Always" || (mode === "Preview" && preview);
		const global = follows ? (clouds.globalWind ?? [0, 0]) : [0, 0];
		return [global[0] + drift[0], global[1] + drift[1]];
	};
	const wind = windOf(effect?.wind ?? "Preview", effect?.drift ?? [0, 0]);
	if (!effect && wind[0] === 0 && wind[1] === 0) return { ...rest, wind: clouds.wind };
	// Each CloudLayer by its own Wind and Drift, as the effect by its.
	// Overcast raises the Clouds' Cover and each CloudLayer's: see overcastCover.
	const overcast = effect?.overcast ?? 0;
	const layers = effect?.layers?.map(
		(layer): CloudLayerDrawn => ({
			...layer,
			...(overcast > 0 ? { cover: overcastCover(layer.cover, overcast) } : {}),
			motion: windOf(layer.wind, layer.drift),
		}),
	);
	return {
		...rest,
		...(overcast > 0 ? { cover: overcastCover(rest.cover, overcast) } : {}),
		wind,
		...(effect ? { effect } : {}),
		...(layers ? { layers } : {}),
	};
}

/** The sheet's height, studs, with a CloudEffect's Height. */
export function cloudHeight(effect: CloudEffectSettings | undefined): number {
	return CLOUD_HEIGHT + (effect?.height ?? 0);
}

/** A whole number's two shares of the tile, 0 to 1, for Evolve's places: the same for the same number. */
function evolvePlace(k: number, seed: number): [number, number] {
	return [hash(k, 7, seed), hash(k, 13, seed)];
}

/**
 * Where Evolve reads the noise, by `seconds`: two places on it, each faded
 * in and out again in turn (a triangle), and moved to another only while
 * it is faded out, so the shapes change where they are and never jump.
 * The two are weighed so that their sum spreads as either alone does, and
 * the sheet stays as cloudy as Cover asks as they cross. The second place
 * is none at first, so a sky with Evolve starts as one without. Without
 * Evolve, nothing: the noise read where it is.
 */
export function cloudEvolve(evolve: number, seconds: number): Float32Array {
	const out = new Float32Array(8);
	if (!(evolve > 0)) return out;
	const phase = seconds * evolve * CLOUD_EVOLVE_RATE;
	const a = 1 - Math.abs(2 * (phase - Math.floor(phase)) - 1);
	const b = 1 - a;
	const kb = Math.floor(phase + 0.5);
	const [ax, ay] = evolvePlace(Math.floor(phase), 3);
	const [bx, by] = kb === 0 ? [0, 0] : evolvePlace(kb, 5);
	const spread = 1 / Math.hypot(a, b);
	out.set([ax, ay, bx, by, a * spread, b * spread, 0, 0]);
	return out;
}

/**
 * The layer's uniform, CLOUD_BLOCK words: the level and edge, the cloud's
 * thickness scale and Density; Color (linear); the drift, the sheet's
 * height and one over the tile; the step towards the sun for the
 * sun-side read, the detail's scale and the fade's distance; Evolve's
 * two places and their weights (cloudEvolve), none without it; and a
 * CloudEffect's Transparency.
 */
export function cloudBlock(
	clouds: CloudsParams,
	lighting: Pick<LightingParams, "sun">,
	spread: Float32Array,
	seconds: number,
): Float32Array {
	const share = coverShare(clouds.cover);
	const level = cloudThreshold(spread, share);
	const top = spread[256];
	const drift = cloudDrift(clouds, seconds);
	const evolve = cloudEvolve(clouds.effect?.evolve ?? 0, seconds);
	evolve[6] = 1 - cloudBaseOpacity(clouds);
	// A step along the sheet towards the sun, as a share of the tile: the
	// further, the lower the sun, as its light crosses more of the sheet.
	const [sx, sy, sz] = lighting.sun;
	const flat = Math.hypot(sx, sz) || 1;
	const step = Math.min(5000, 1500 / Math.max(0.3, Math.abs(sy))) / CLOUD_TILE;
	return new Float32Array([
		level,
		EDGE,
		1 / Math.max(0.03, (top - level) * 0.55),
		Math.min(1, Math.max(0, clouds.density)),
		...clouds.colour,
		// How overcast: a sheet that covers nearly all is grey, as Studio's at Cover 0.9.
		Math.min(1, Math.max(0, (share - 0.55) / 0.4)),
		drift[0],
		drift[1],
		cloudHeight(clouds.effect),
		1 / CLOUD_TILE,
		(sx / flat) * step,
		(sz / flat) * step,
		CLOUD_DETAIL,
		CLOUD_FADE,
		...evolve,
	]);
}

/**
 * Words of a CloudEffect's shadows in the place's uniform, after its
 * material table: the Clouds' eight, and a CloudLayer's sixteen (see
 * cloudShadeBlock).
 */
export const CLOUD_SHADE_BLOCK = 24;
/** The noise's mip level the shadows read: soft, a texel some 310 studs across. */
const SHADE_LOD = 1;
/** How many times softer the shadows' edges are than the clouds' own. */
const SHADE_SOFT = 1.5;

/** Whether the clouds cast shadows on the place: some drawn, and a CloudEffect's Shadows above none. */
export function cloudsShade(clouds: CloudsParams | undefined): clouds is CloudsParams {
	return cloudsShown(clouds) && (clouds.effect?.shadows ?? 0) > 0;
}

/**
 * A CloudEffect's shadows' uniform, CLOUD_SHADE_BLOCK words: the drift,
 * the sheet's height and one over the tile, as the layer has them; the
 * level and a softer edge; how dark (Shadows, the thinner for less
 * Density, and by what Transparency leaves of them); and the mip level read. The shadow is the sheet's cloud where
 * the sun's light through a point crosses it, its shapes and slow swell
 * alone (the detail is too fine to be seen in a shadow), and Evolve's
 * cross-fade left out: one read in the lit shaders (CLOUD_SHADE_WGSL).
 *
 * `caster`, the CloudLayer that casts too (cloudShadeCaster) and its
 * words (cloudSheetBlock): its shapes' read, where the drift has taken
 * it, its height and mip level; its weights; its level, a softer edge and
 * how dark, by Shadows, its Density and how opaque its type is. A read
 * more where it casts; none, and its darkness 0, without.
 */
export function cloudShadeBlock(
	clouds: CloudsParams,
	spread: Float32Array,
	seconds: number,
	caster?: { layer: CloudLayerDrawn; sheet: Float32Array },
): Float32Array {
	const level = cloudThreshold(spread, coverShare(clouds.cover));
	const drift = cloudDrift(clouds, seconds);
	const shadows = Math.min(1, Math.max(0, clouds.effect?.shadows ?? 0));
	const density = Math.min(1, Math.max(0, clouds.density));
	const out = new Float32Array(CLOUD_SHADE_BLOCK);
	out.set([
		drift[0],
		drift[1],
		cloudHeight(clouds.effect),
		1 / CLOUD_TILE,
		level,
		EDGE * SHADE_SOFT,
		shadows * (0.5 + 0.5 * density) * cloudBaseOpacity(clouds),
		SHADE_LOD,
	]);
	if (caster) {
		// The layer's own read as fsCloudSheet makes it, its shapes and swell
		// alone (the detail at its mean), as soft in studs as the Clouds'.
		const { layer, sheet } = caster;
		const look = CLOUD_LOOKS[layer.type];
		const [wr, wb, wg, wf] = look.weights;
		const layerDensity = Math.min(1, Math.max(0, layer.density));
		out.set(
			[
				...sheet.subarray(12, 16),
				sheet[20],
				sheet[21],
				sheet[32],
				Math.max(0, SHADE_LOD + Math.log2(CLOUD_TILE / look.tile)),
				wr,
				wb,
				0.5 * (wg + wf),
				0,
				sheet[0],
				sheet[1] * SHADE_SOFT,
				shadows * (0.5 + 0.5 * layerDensity) * look.veil * cloudOpacity(layer),
				0,
			],
			8,
		);
	}
	return out;
}

/**
 * The CloudLayer that casts shadows beside the Clouds, of the first `cap`
 * drawn: the densest of those below the Clouds' sheet that are not a thin
 * veil (Cumulus, Stratocumulus, Stratus), its index; -1 for none. One
 * only, so a shadowed pixel makes two reads at most.
 */
export function cloudShadeCaster(clouds: CloudsParams, cap: number): number {
	let best = -1;
	let most = 0;
	(clouds.layers ?? []).slice(0, Math.max(0, cap)).forEach((layer, k) => {
		const look = CLOUD_LOOKS[layer.type];
		if (look.veil < 0.96 || cloudLayerHeight(layer) >= cloudHeight(clouds.effect)) return;
		const weight = cloudLayerShare(layer) * (0.5 + 0.5 * layer.density) * cloudOpacity(layer);
		if (weight > most) {
			most = weight;
			best = k;
		}
	});
	return best;
}

/**
 * The shadows' WGSL, for a lit pipeline's module where a CloudEffect casts
 * them (webgpu.ts's cloudShadeShader): `u.cloudShade` the uniform above,
 * the clouds' noise bound in the Sky's sun image's place (`sunImage`, which
 * no lit pipeline reads), read with the materials' repeating sampler.
 */
export const CLOUD_SHADE_WGSL = /* wgsl */ `
// Terrain's Clouds' shadow on a point, 1 for none: a CloudEffect's
// Shadows. See clouds.ts's cloudShadeBlock.
fn cloudShadeAt(p: vec3f) -> f32 {
	let s = u.cloudShade[0];
	let k = u.cloudShade[1];
	let at = (p.xz + u.sun.xz * ((s.z - p.y) / max(u.sun.y, 0.05)) + s.xy) * s.w;
	let t = textureSampleLevel(sunImage, lookSampler, at, k.w);
	let d = (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + ${0.5 * FINE_WEIGHT};
	var shade = 1.0 - k.z * smoothstep(k.x - k.y, k.x + k.y, d);
	// A CloudLayer's too, where one casts (cloudShadeCaster): its own read.
	let lk = u.cloudShade[5];
	if (lk.z > 0.0) {
		let m = u.cloudShade[2];
		let o = u.cloudShade[3];
		let wv = u.cloudShade[4];
		let g = p.xz + u.sun.xz * ((o.z - p.y) / max(u.sun.y, 0.05));
		let t2 = textureSampleLevel(sunImage, lookSampler, vec2f(dot(m.xy, g), dot(m.zw, g)) + o.xy, o.w);
		let d2 = t2.r * wv.x + (t2.b - 0.5) * wv.y + wv.z;
		shade *= 1.0 - lk.z * smoothstep(lk.x - lk.y, lk.x + lk.y, d2);
	}
	return shade;
}
`;

/**
 * The shadows' GLSL, for WebGL2's main program where a CloudEffect casts
 * them: the same arithmetic, the uniform `cloudShade`, the noise `cloudShadeNoise`.
 */
export const CLOUD_SHADE_GLSL = `
uniform vec4 cloudShade[${CLOUD_SHADE_BLOCK / 4}]; uniform sampler2D cloudShadeNoise;
float cloudShadeAt(vec3 p) {
	vec4 s = cloudShade[0];
	vec4 k = cloudShade[1];
	vec2 at = (p.xz + L[0].xz * ((s.z - p.y) / max(L[0].y, 0.05)) + s.xy) * s.w;
	vec4 t = textureLod(cloudShadeNoise, at, k.w);
	float d = (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + ${0.5 * FINE_WEIGHT};
	float shade = 1.0 - k.z * smoothstep(k.x - k.y, k.x + k.y, d);
	vec4 lk = cloudShade[5];
	if (lk.z > 0.0) {
		vec4 m = cloudShade[2];
		vec4 o = cloudShade[3];
		vec4 wv = cloudShade[4];
		vec2 g = p.xz + L[0].xz * ((o.z - p.y) / max(L[0].y, 0.05));
		vec4 t2 = textureLod(cloudShadeNoise, vec2(dot(m.xy, g), dot(m.zw, g)) + o.xy, o.w);
		float d2 = t2.r * wv.x + (t2.b - 0.5) * wv.y + wv.z;
		shade *= 1.0 - lk.z * smoothstep(lk.x - lk.y, lk.x + lk.y, d2);
	}
	return shade;
}
`;

/**
 * The sky's mean colour with the clouds in it, linear: `sky` toward the
 * clouds' own lit colour by the share they cover and how opaque Density
 * makes them. What a SketchbookEffect's Wash and its reflections take for
 * the sky's tone.
 */
export function cloudySky(
	sky: readonly number[],
	clouds: CloudsParams | undefined,
	lighting: Pick<LightingParams, "sunColour" | "zenith" | "horizon">,
): number[] {
	if (!cloudsShown(clouds)) return [...sky];
	const share =
		coverShare(clouds.cover) * (0.55 + 0.45 * clouds.density) * cloudBaseOpacity(clouds);
	const litBy = (colour: readonly number[]) =>
		[0, 1, 2].map(
			(k) =>
				(lighting.sunColour[k] * 0.55 +
					(lighting.zenith[k] * 0.6 + lighting.horizon[k] * 0.4) * 0.9) *
				colour[k],
		);
	const lit = litBy(clouds.colour);
	let out = sky.map((c, k) => c + (lit[k] - c) * share);
	// Each CloudLayer over it in turn, by its share and how opaque its type is.
	for (const layer of clouds.layers ?? []) {
		const look = CLOUD_LOOKS[layer.type];
		const by =
			cloudLayerShare(layer) * (0.55 + 0.45 * layer.density) * look.veil * cloudOpacity(layer);
		const own = litBy(layer.colour ?? look.colour.map(srgbToLinear));
		out = out.map((c, k) => c + (own[k] - c) * by);
	}
	return out;
}

/**
 * The layer's WGSL, part of the place's shader module (webgpu.ts's SHADER):
 * fsCloudLayer draws the layer into its own texture, fsSkyClouds lays it
 * over the sky. Group 1 is the layer's: the noise, its sampler and the
 * uniform for the one; the layer and its sampler for the other.
 * CLOUD_SIDE: the sun-side read (cloudDetail); off, the clouds are lit by
 * their thickness alone, a read fewer. CLOUD_EVOLVE: a CloudEffect's
 * Evolve, each read of the shapes made at two places and cross-faded
 * (cloudEvolve), a read more for each.
 */
export const CLOUD_WGSL = /* wgsl */ `
struct CloudU { shape: vec4f, tint: vec4f, place: vec4f, light: vec4f, evolve: vec4f, blend: vec4f };
@group(1) @binding(0) var cloudNoise: texture_2d<f32>;
@group(1) @binding(1) var cloudRepeat: sampler;
@group(1) @binding(2) var<uniform> cloudU: CloudU;
@group(1) @binding(3) var cloudLayer: texture_2d<f32>;
@group(1) @binding(4) var cloudEdge: sampler;
override CLOUD_SIDE: bool = true;
override CLOUD_EVOLVE: bool = false;
// The noise's shapes at a point: with Evolve, read at its two places and
// cross-faded as they change (see clouds.ts's cloudEvolve).
fn cloudShapes(p: vec2f) -> vec4f {
	let a = textureSample(cloudNoise, cloudRepeat, p + cloudU.evolve.xy);
	if (!CLOUD_EVOLVE) { return a; }
	let b = textureSample(cloudNoise, cloudRepeat, p + cloudU.evolve.zw);
	return 0.5 + (a - 0.5) * cloudU.blend.x + (b - 0.5) * cloudU.blend.y;
}
// The cloud at a point: its shape and the slow swell from one read, the detail from another.
fn cloudOf(t: vec4f, fine: f32) -> f32 {
	return (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + fine * ${FINE_WEIGHT};
}
// The cloud layer in a pixel's direction: its colour on the display's scale,
// times its alpha, and its alpha. Every read is made whatever the ray, so
// each is in uniform control flow and its mip level is the pixel's own: far
// off, the sheet is read small, and does not shimmer as the camera turns.
@fragment fn fsCloudLayer(i: SOut) -> @location(0) vec4f {
	let far = u.invViewProj * vec4f(i.ndc, 1.0, 1.0);
	let dir = normalize(far.xyz / far.w - u.camPos.xyz);
	// Where the ray meets the shell (CLOUD_CURVE): its two roots' product is
	// c, so each is found without taking one large number from another.
	let b = (u.camPos.y + ${CLOUD_CURVE}.0) * dir.y;
	let c = (u.camPos.y - cloudU.place.z) * (u.camPos.y + ${2 * CLOUD_CURVE}.0 + cloudU.place.z);
	let disc = b * b - c;
	let s = sqrt(max(disc, 0.0));
	let inside = c < 0.0;
	let t = select(c / max(s - b, 1e-3), c / min(-b - s, -1e-3), inside);
	let hit = inside || (b < 0.0 && disc > 0.0);
	let reach = select(${CLOUD_REACH}.0, clamp(t, 0.0, ${CLOUD_REACH}.0), hit);
	let at = (u.camPos.xz + dir.xz * reach + cloudU.place.xy) * cloudU.place.w;
	let here = cloudShapes(at);
	let fine = textureSample(cloudNoise, cloudRepeat, at * cloudU.light.z + vec2f(0.31, 0.17)).g;
	let d = cloudOf(here, fine);
	let level = cloudU.shape.x;
	let density = cloudU.shape.w;
	let overcast = cloudU.tint.w;
	let cover = smoothstep(level - cloudU.shape.y, level + cloudU.shape.y, d);
	// Thicker inside, and near overcast one even sheet.
	let thick = mix(clamp((d - level) * cloudU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
	// The cloud between here and the sun: one read along the sheet towards
	// it. Where there is more, this is a shaded underside; where less, the
	// edge the sun lights.
	var toward = thick;
	var side = 0.5;
	if (CLOUD_SIDE) {
		let there = cloudOf(cloudShapes(at + cloudU.light.xy), fine);
		toward = mix(clamp((there - level) * cloudU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
		side = mix(clamp(0.5 + (d - there) * 6.0, 0.0, 1.0), 0.5, overcast);
	}
	let alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * density) * (0.3 + thick)), overcast);
	let shadow = exp(-(thick * 1.0 + toward * 1.5) * (1.0 + 1.2 * density));
	// A silver lining round the sun where the cloud is thin.
	let rim = pow(max(dot(dir, u.sun.xyz), 0.0), 6.0) * (1.0 - thick) * (1.0 - overcast);
	// The sky's light, greyer under an overcast sheet, which hides the blue.
	let blue = (u.zenith.rgb * 0.6 + u.horizon.rgb * 0.4) * 0.9;
	let skyLit = mix(blue, vec3f(dot(blue, vec3f(0.2126, 0.7152, 0.0722))), overcast * 0.65);
	// The sun on the horizon lights them less, as Studio's dusk does.
	let low = clamp(0.35 + u.sun.y * 7.0, 0.0, 1.0);
	// Color tints the sunlight they scatter, and the sky's light on them a little less.
	let sunLit = (0.1 + 0.72 * shadow) * mix(0.7, 1.3, side) * mix(1.0, 0.32, overcast);
	let lit = u.sunColour.rgb * cloudU.tint.rgb * low * (sunLit + rim * 1.6)
		+ skyLit * mix(vec3f(1.0), cloudU.tint.rgb, 0.7) * mix(1.0, 0.75, thick) * mix(1.0, 0.72, overcast);
	// Far off, into the horizon's colour, then gone at the shell's horizon.
	let off = clamp(reach / cloudU.light.w, 0.0, 1.0);
	let horizon = mix(u.zenith.rgb, u.horizon.rgb, clamp(1.0 - abs(dir.y) / 0.14, 0.0, 1.0));
	let seen = mix(lit, horizon, off * 0.5);
	// By what a CloudEffect's Transparency leaves of them, their shading as it is.
	let a = select(0.0, alpha * (1.0 - cloudU.blend.z) * (1.0 - smoothstep(0.72, 0.97, off)), hit);
	return vec4f(display(seen) * a, a);
}
// The sky with the cloud layer over it: fsSky's own (skyShownOf, see
// webgpu.ts's cloudShader), the layer laid over it on the display's scale.
@fragment fn fsSkyClouds(i: SOut) -> @location(0) vec4f {
	var c = textureSampleLevel(cloudLayer, cloudEdge, vec2f(i.ndc.x * 0.5 + 0.5, 0.5 - i.ndc.y * 0.5), 0.0);
	let s = skyShownOf(i);
	// Under water (fog.z 2 and how deep the eye is), through its surface over
	// the eye alone: none where that is met past the water's fog, nor below.
	if (u.fog.z > 1.5) {
		let far = u.invViewProj * vec4f(i.ndc, 1.0, 1.0);
		let up = normalize(far.xyz / far.w - u.camPos.xyz).y;
		c = c * (1.0 - smoothstep(0.6, 1.0, (u.fog.z - 2.0) / max(up, 1e-4) / u.fog.y)) * step(0.0, up);
	}
	return vec4f(s.rgb * (1.0 - c.a) + c.rgb, 1.0);
}
`;

/**
 * The layer's fragment shader for WebGL2, after its version line, precision,
 * `ndc` and `invViewProj`, and webgl2.ts's COMMON (L, display): the same
 * arithmetic as fsCloudLayer, line for line. `side`: with the sun-side read;
 * `evolve`: with Evolve's second reads (CLOUD_EVOLVE). The noise is
 * `cloudNoise`, the uniform's six vec4s `cloudU`.
 */
export function cloudLayerGlsl(side: boolean, evolve = false): string {
	return `
uniform sampler2D cloudNoise; uniform vec4 cloudU[${CLOUD_BLOCK / 4}];
out vec4 o;
vec4 cloudShapes(vec2 p) {
	vec4 a = texture(cloudNoise, p + cloudU[4].xy);
${
	evolve
		? `	vec4 b = texture(cloudNoise, p + cloudU[4].zw);
	return 0.5 + (a - 0.5) * cloudU[5].x + (b - 0.5) * cloudU[5].y;
`
		: `	return a;
`
}}
float cloudOf(vec4 t, float fine) {
	return (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + fine * ${FINE_WEIGHT};
}
void main() {
	vec4 far = invViewProj * vec4(ndc, 1.0, 1.0);
	vec3 dir = normalize(far.xyz / far.w - L[6].xyz);
	float b = (L[6].y + ${CLOUD_CURVE}.0) * dir.y;
	float c = (L[6].y - cloudU[2].z) * (L[6].y + ${2 * CLOUD_CURVE}.0 + cloudU[2].z);
	float disc = b * b - c;
	float s = sqrt(max(disc, 0.0));
	bool inside = c < 0.0;
	float t = inside ? c / min(-b - s, -1e-3) : c / max(s - b, 1e-3);
	bool hit = inside || (b < 0.0 && disc > 0.0);
	float reach = hit ? clamp(t, 0.0, ${CLOUD_REACH}.0) : ${CLOUD_REACH}.0;
	vec2 at = (L[6].xz + dir.xz * reach + cloudU[2].xy) * cloudU[2].w;
	vec4 here = cloudShapes(at);
	float fine = texture(cloudNoise, at * cloudU[3].z + vec2(0.31, 0.17)).g;
	float d = cloudOf(here, fine);
	float level = cloudU[0].x;
	float density = cloudU[0].w;
	float overcast = cloudU[1].w;
	float cover = smoothstep(level - cloudU[0].y, level + cloudU[0].y, d);
	float thick = mix(clamp((d - level) * cloudU[0].z, 0.0, 1.0), 0.7, overcast * 0.65);
	float toward = thick;
	float side = 0.5;
${
	side
		? `	float there = cloudOf(cloudShapes(at + cloudU[3].xy), fine);
	toward = mix(clamp((there - level) * cloudU[0].z, 0.0, 1.0), 0.7, overcast * 0.65);
	side = mix(clamp(0.5 + (d - there) * 6.0, 0.0, 1.0), 0.5, overcast);
`
		: ""
}	float alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * density) * (0.3 + thick)), overcast);
	float shadow = exp(-(thick * 1.0 + toward * 1.5) * (1.0 + 1.2 * density));
	float rim = pow(max(dot(dir, L[0].xyz), 0.0), 6.0) * (1.0 - thick) * (1.0 - overcast);
	vec3 blue = (L[3].rgb * 0.6 + L[4].rgb * 0.4) * 0.9;
	vec3 skyLit = mix(blue, vec3(dot(blue, vec3(0.2126, 0.7152, 0.0722))), overcast * 0.65);
	float low = clamp(0.35 + L[0].y * 7.0, 0.0, 1.0);
	float sunLit = (0.1 + 0.72 * shadow) * mix(0.7, 1.3, side) * mix(1.0, 0.32, overcast);
	vec3 lit = L[1].rgb * cloudU[1].rgb * low * (sunLit + rim * 1.6)
		+ skyLit * mix(vec3(1.0), cloudU[1].rgb, 0.7) * mix(1.0, 0.75, thick) * mix(1.0, 0.72, overcast);
	float off = clamp(reach / cloudU[3].w, 0.0, 1.0);
	vec3 horizon = mix(L[3].rgb, L[4].rgb, clamp(1.0 - abs(dir.y) / 0.14, 0.0, 1.0));
	vec3 seen = mix(lit, horizon, off * 0.5);
	float a = hit ? alpha * (1.0 - cloudU[5].z) * (1.0 - smoothstep(0.72, 0.97, off)) : 0.0;
	o = vec4(display(seen) * a, a);
}`;
}

// -- CloudLayers: more sheets of cloud, of a type each ------------------------

/**
 * A CloudType's look: what one layer of cloud of the type is made of from
 * the same baked noise as the Clouds' sheet (cloudNoise), read twice, never
 * worked out per pixel. Studs and shares, fitted by eye against the general
 * appearance of each type in photographs of the sky and against the Clouds
 * beside them; Roswaal's own.
 */
export interface CloudLook {
	/** Studs up, where the layer's Height is not overridden: the Clouds are CLOUD_HEIGHT. */
	height: number;
	/** Its sunlit tops' and shaded undersides' colours, where not overridden: sRGB, 0 to 255. */
	colour: readonly [number, number, number];
	shade: readonly [number, number, number];
	/** Studs across the noise's tile for the shapes' read, and how many times longer along the drift and across it. */
	tile: number;
	stretch: readonly [number, number];
	/** How many times finer the detail's read is than the shapes', and its own stretch, along and across. */
	detail: number;
	detailStretch: readonly [number, number];
	/**
	 * The cloud's sum: the shapes' red, the slow swell's blue (less a half),
	 * the detail's green (billowed) and the detail's red. Only how they are
	 * weighed one against another counts: the level is read off their own
	 * spread (cloudLookSpread), so Cover holds.
	 */
	weights: readonly [number, number, number, number];
	/** How soft an edge is, as a share of the cloud's spread between its tenth and ninetieth hundredths. */
	edge: number;
	/** How quickly it thickens inside its edge: larger, thinner for longer. */
	thick: number;
	/** How strongly the cloud between a point and the sun shades it: flat dark bases at 1 and more. */
	selfShade: number;
	/** How strongly the sun-side read lights the edges it reaches. */
	side: number;
	/** How bright it is about the sun, as thin ice cloud is. */
	forward: number;
	/** How much more of the sky it covers than the Clouds at the same Cover: a sheet's more. */
	fill: number;
	/** How opaque it can be, at most: a veil below 1. */
	veil: number;
	/** A ring some 22 degrees round the sun, as ice cloud makes. */
	halo: number;
}

/** Each CloudType's look: see CloudLook. */
export const CLOUD_LOOKS: Readonly<Record<CloudType, CloudLook>> = {
	// Heaps apart, with darker flat bases and bright billowed edges.
	Cumulus: {
		height: 16000,
		colour: [255, 255, 255],
		shade: [196, 202, 214],
		fill: 0,
		tile: 48000,
		stretch: [1, 1],
		detail: 5,
		detailStretch: [1, 1],
		weights: [1, 0.3, 0.32, 0],
		edge: 0.07,
		thick: 0.45,
		selfShade: 1.4,
		side: 1.2,
		forward: 0,
		veil: 1,
		halo: 0,
	},
	// A lumpy sheet of rolls lying across the drift, grey between them.
	Stratocumulus: {
		height: 13000,
		colour: [246, 246, 248],
		shade: [178, 183, 194],
		fill: 0.12,
		tile: 46000,
		stretch: [1, 2.2],
		detail: 4,
		detailStretch: [1, 1.5],
		weights: [0.8, 0.45, 0.35, 0],
		edge: 0.1,
		thick: 0.5,
		selfShade: 1.2,
		side: 0.9,
		forward: 0,
		veil: 1,
		halo: 0,
	},
	// A low, even, grey sheet with soft thinner patches.
	Stratus: {
		height: 9000,
		colour: [222, 224, 228],
		shade: [184, 187, 193],
		fill: 0.24,
		tile: 140000,
		stretch: [1.6, 1],
		detail: 3,
		detailStretch: [2, 1],
		weights: [0.3, 1, 0.08, 0],
		edge: 0.4,
		thick: 1.2,
		selfShade: 0.5,
		side: 0.25,
		forward: 0,
		veil: 0.97,
		halo: 0,
	},
	// Small rounded patches, higher, in rows across the drift.
	Altocumulus: {
		height: 30000,
		colour: [255, 255, 255],
		shade: [196, 202, 216],
		fill: 0.05,
		tile: 70000,
		stretch: [1, 3],
		detail: 5,
		detailStretch: [1, 1],
		weights: [0.45, 0.25, 0.85, 0],
		edge: 0.08,
		thick: 0.5,
		selfShade: 1,
		side: 1,
		forward: 0.15,
		veil: 0.95,
		halo: 0,
	},
	// High wisps drawn out into streaks along the drift, in patches.
	Cirrus: {
		height: 52000,
		colour: [255, 255, 255],
		shade: [222, 227, 238],
		fill: -0.02,
		tile: 90000,
		stretch: [4, 1],
		detail: 4,
		detailStretch: [8, 1],
		weights: [0.7, 0.6, 0, 0.5],
		edge: 0.3,
		thick: 1.5,
		selfShade: 0.25,
		side: 0.3,
		forward: 0.6,
		veil: 0.55,
		halo: 0,
	},
	// A thin, high, milky veil, faintly fibrous, with a ring round the sun.
	Cirrostratus: {
		height: 56000,
		colour: [255, 255, 255],
		shade: [228, 232, 240],
		fill: 0.24,
		tile: 220000,
		stretch: [3, 1],
		detail: 10,
		detailStretch: [8, 1],
		weights: [0.2, 1, 0, 0.18],
		edge: 0.6,
		thick: 2,
		selfShade: 0.1,
		side: 0,
		forward: 0.5,
		veil: 0.32,
		halo: 0.5,
	},
};

/** The share of the sky a layer covers: its Cover as the Clouds' (coverShare), moved by its type's fill. */
export function cloudLayerShare(layer: Pick<CloudLayerDrawn, "type" | "cover">): number {
	// None where the Clouds would draw none, whatever its type.
	if (coverShare(layer.cover) === 0) return 0;
	return coverShare(Math.min(1, layer.cover + CLOUD_LOOKS[layer.type].fill));
}

/** The most CloudLayers a view draws, on a desktop, and on a touch screen or with little memory. */
export const CLOUD_LAYERS_MOST = 5;
export const CLOUD_LAYERS_SMALL = 3;

/** How many CloudLayers a view draws at most: `small`, a touch screen or a device short of memory. */
export function cloudLayerCap(small: boolean): number {
	return small ? CLOUD_LAYERS_SMALL : CLOUD_LAYERS_MOST;
}

const srgbToLinear = (c: number) => {
	const v = c / 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** The lowest a layer is moved to by its CloudEffect's Height, studs. */
export const CLOUD_LAYER_LOWEST = 500;

/**
 * A layer's height, studs: its own where overridden, else its type's moved
 * by its CloudEffect's Height (never below CLOUD_LAYER_LOWEST).
 */
export function cloudLayerHeight(
	layer: Pick<CloudLayerDrawn, "type" | "height" | "raise">,
): number {
	return (
		layer.height ??
		Math.max(CLOUD_LAYER_LOWEST, CLOUD_LOOKS[layer.type].height + (layer.raise ?? 0))
	);
}

/**
 * Where a shell `height` studs up meets the horizon, studs off: its clouds
 * are gone into the horizon there. The Clouds' own is CLOUD_FADE.
 */
export function cloudLayerFade(height: number): number {
	return Math.sqrt(Math.max(1, height) * (2 * CLOUD_CURVE + Math.max(1, height)));
}

/**
 * A look's cloud's spread, as cloudSpread's: its value at each 256th of
 * the way from the least to the most, as fsCloudSheet sums it from the two
 * reads (each at a point of its own, as the stretched reads are).
 */
export function cloudLookSpread(noise: Uint8Array, look: CloudLook): Float32Array {
	const n = CLOUD_NOISE_SIZE;
	// A quarter of cloudSpread's samples: made as a type is first drawn, in a frame.
	const side = 128;
	const samples = side * side;
	const values = new Float32Array(samples);
	const at = (uu: number, vv: number, c: number) => {
		const x = Math.floor((((uu % 1) + 1) % 1) * n);
		const y = Math.floor((((vv % 1) + 1) % 1) * n);
		return noise[(y * n + x) * 4 + c] / 255;
	};
	const [wr, wb, wg, wf] = look.weights;
	for (let k = 0; k < samples; k++) {
		const u = ((k % side) + hash(k, 1, 5)) / side;
		const v = (Math.floor(k / side) + hash(k, 2, 5)) / side;
		const u2 = hash(k, 3, 9);
		const v2 = hash(k, 4, 9);
		values[k] =
			at(u, v, 0) * wr + (at(u, v, 2) - 0.5) * wb + at(u2, v2, 1) * wg + at(u2, v2, 0) * wf;
	}
	values.sort();
	const out = new Float32Array(257);
	for (let i = 0; i <= 256; i++)
		out[i] = values[Math.min(samples - 1, Math.round((i / 256) * (samples - 1)))];
	return out;
}

/** Words in a CloudLayer's uniform: see cloudSheetBlock. */
export const CLOUD_SHEET_BLOCK = 40;

/** A whole number's fractional part, kept in [0, 1). */
const fract = (x: number) => x - Math.floor(x);

/**
 * The way a layer's streaks and rolls lie, x and z, a unit: its Drift
 * Custom's, else Workspace.GlobalWind's (whether previewed or not, so it
 * does not turn as the preview does), else +X.
 */
export function cloudLayerAxis(
	layer: Pick<CloudLayerDrawn, "drift">,
	globalWind: readonly number[] | undefined,
): [number, number] {
	for (const v of [layer.drift, globalWind ?? [0, 0]]) {
		const len = Math.hypot(v[0], v[1]);
		if (len > 1e-6) return [v[0] / len, v[1] / len];
	}
	return [1, 0];
}

/**
 * A CloudLayer's uniform, CLOUD_SHEET_BLOCK words: the level, edge,
 * thickness scale and Density; its tops' colour (linear) and how
 * overcast; its undersides' colour; the shapes' read and the detail's,
 * each a 2x2 from studs to the noise's tile (its type's size, stretched
 * along the axis: cloudLayerAxis); where the drift has taken each read,
 * kept within a tile; the cloud's weights; the step towards the sun on the
 * shapes' read, how much the sun-side read lights and how bright it is
 * about the sun; its height, its fade's distance, how opaque it may be (its
 * type's, by what its Transparency leaves) and its halo; and how strongly it shades itself.
 */
export function cloudSheetBlock(
	layer: CloudLayerDrawn,
	clouds: Pick<CloudsParams, "globalWind">,
	lighting: Pick<LightingParams, "sun">,
	spread: Float32Array,
	seconds: number,
): Float32Array {
	const look = CLOUD_LOOKS[layer.type];
	const share = cloudLayerShare(layer);
	const level = cloudThreshold(spread, share);
	const top = spread[256];
	const range = Math.max(1e-3, spread[230] - spread[26]);
	const [ax, az] = cloudLayerAxis(layer, clouds.globalWind);
	const matrix = (tile: number, [along, across]: readonly number[]) => {
		const a = 1 / (tile * along);
		const c = 1 / (tile * across);
		return [ax * a, az * a, -az * c, ax * c];
	};
	const m1 = matrix(look.tile, look.stretch);
	const m2 = matrix(look.tile / look.detail, look.detailStretch);
	const drift = [-layer.motion[0] * CLOUD_WIND * seconds, -layer.motion[1] * CLOUD_WIND * seconds];
	const read = (m: number[]) => [
		fract(m[0] * drift[0] + m[1] * drift[1]),
		fract(m[2] * drift[0] + m[3] * drift[1]),
	];
	const [sx, sy, sz] = lighting.sun;
	const flat = Math.hypot(sx, sz) || 1;
	const step = Math.min(5000, 1500 / Math.max(0.3, Math.abs(sy))) * (look.tile / CLOUD_TILE);
	const toSun = [(sx / flat) * step, (sz / flat) * step];
	const colour = layer.colour ?? look.colour.map(srgbToLinear);
	const shade = layer.shade ?? look.shade.map(srgbToLinear);
	const height = cloudLayerHeight(layer);
	return new Float32Array([
		level,
		look.edge * range,
		1 / Math.max(0.03, (top - level) * look.thick),
		Math.min(1, Math.max(0, layer.density)),
		...colour,
		Math.min(1, Math.max(0, (share - 0.55) / 0.4)),
		...shade,
		0,
		...m1,
		...m2,
		...read(m1),
		...read(m2),
		...look.weights,
		m1[0] * toSun[0] + m1[1] * toSun[1],
		m1[2] * toSun[0] + m1[3] * toSun[1],
		(look.side * 1.8) / range,
		look.forward,
		height,
		cloudLayerFade(height),
		look.veil * cloudOpacity(layer),
		look.halo,
		look.selfShade,
		0,
		0,
		0,
	]);
}

/** What a frame's cloud layer is drawn from, farthest first: the Clouds' sheet, or a CloudLayer (its index). */
export type CloudStackEntry = { base: true } | { base: false; layer: number };

/**
 * The order the Clouds' sheet and the first `cap` CloudLayers are drawn in
 * for an eye `eyeY` studs up: the farthest from the eye's height first, so
 * each is laid over those beyond it (lower over higher, from beneath).
 * Without the Clouds' sheet where Transparency leaves none of it.
 */
export function cloudStack(clouds: CloudsParams, eyeY: number, cap: number): CloudStackEntry[] {
	const entries: { entry: CloudStackEntry; height: number }[] = cloudBaseShown(clouds)
		? [{ entry: { base: true }, height: cloudHeight(clouds.effect) }]
		: [];
	(clouds.layers ?? []).slice(0, Math.max(0, cap)).forEach((layer, k) => {
		entries.push({ entry: { base: false, layer: k }, height: cloudLayerHeight(layer) });
	});
	// Stable: of two as far off, the file's order.
	return entries
		.map((e, k) => ({ ...e, k }))
		.sort((a, b) => Math.abs(b.height - eyeY) - Math.abs(a.height - eyeY) || a.k - b.k)
		.map((e) => e.entry);
}

/**
 * The CloudLayers' WGSL, appended to CLOUD_WGSL in the clouds' module:
 * fsCloudSheet draws one layer into the clouds' own texture, over what is
 * there (the pipeline blends), with fsCloudLayer's shell, light and fade.
 * Group 1 is the noise and its sampler, as the Clouds' sheet has them, and
 * the layer's uniform at binding 5. CLOUD_SIDE as for the sheet.
 */
export const CLOUD_SHEET_WGSL = /* wgsl */ `
struct CloudSheetU { shape: vec4f, tint: vec4f, shade: vec4f, m1: vec4f, m2: vec4f, offs: vec4f, weights: vec4f, light: vec4f, look: vec4f, more: vec4f };
@group(1) @binding(5) var<uniform> sheetU: CloudSheetU;
// A layer's cloud from its two reads: see clouds.ts's CloudLook's weights.
fn sheetOf(t: vec4f, f: vec4f) -> f32 {
	return dot(vec4f(t.r, t.b - 0.5, f.g, f.r), sheetU.weights);
}
@fragment fn fsCloudSheet(i: SOut) -> @location(0) vec4f {
	let far = u.invViewProj * vec4f(i.ndc, 1.0, 1.0);
	let dir = normalize(far.xyz / far.w - u.camPos.xyz);
	let height = sheetU.look.x;
	let b = (u.camPos.y + ${CLOUD_CURVE}.0) * dir.y;
	let c = (u.camPos.y - height) * (u.camPos.y + ${2 * CLOUD_CURVE}.0 + height);
	let disc = b * b - c;
	let s = sqrt(max(disc, 0.0));
	let inside = c < 0.0;
	let t = select(c / max(s - b, 1e-3), c / min(-b - s, -1e-3), inside);
	let hit = inside || (b < 0.0 && disc > 0.0);
	let reach = select(${CLOUD_REACH}.0, clamp(t, 0.0, ${CLOUD_REACH}.0), hit);
	let w = u.camPos.xz + dir.xz * reach;
	let p = vec2f(dot(sheetU.m1.xy, w), dot(sheetU.m1.zw, w)) + sheetU.offs.xy;
	let q = vec2f(dot(sheetU.m2.xy, w), dot(sheetU.m2.zw, w)) + sheetU.offs.zw + vec2f(0.31, 0.17);
	let here = textureSample(cloudNoise, cloudRepeat, p);
	let fine = textureSample(cloudNoise, cloudRepeat, q);
	let d = sheetOf(here, fine);
	let level = sheetU.shape.x;
	let density = sheetU.shape.w;
	let overcast = sheetU.tint.w;
	let cover = smoothstep(level - sheetU.shape.y, level + sheetU.shape.y, d);
	let thick = mix(clamp((d - level) * sheetU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
	var toward = thick;
	var side = 0.5;
	if (CLOUD_SIDE) {
		let there = sheetOf(textureSample(cloudNoise, cloudRepeat, p + sheetU.light.xy), fine);
		toward = mix(clamp((there - level) * sheetU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
		side = mix(clamp(0.5 + (d - there) * sheetU.light.z, 0.0, 1.0), 0.5, overcast);
	}
	let alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * density) * (0.3 + thick)), overcast) * sheetU.look.z;
	let shadow = exp(-(thick * 1.0 + toward * 1.5) * (1.0 + 1.2 * density) * sheetU.more.x);
	let toSun = dot(dir, u.sun.xyz);
	let rim = pow(max(toSun, 0.0), 6.0) * (1.0 - thick) * (1.0 - overcast);
	// Thin ice cloud bright about the sun, and its ring some 22 degrees out.
	let glow = pow(max(toSun, 0.0), 12.0) * sheetU.light.w;
	let ringAt = (toSun - 0.927) * 90.0;
	let ring = sheetU.look.w * exp(-ringAt * ringAt);
	let blue = (u.zenith.rgb * 0.6 + u.horizon.rgb * 0.4) * 0.9;
	let skyLit = mix(blue, vec3f(dot(blue, vec3f(0.2126, 0.7152, 0.0722))), overcast * 0.65);
	let low = clamp(0.35 + u.sun.y * 7.0, 0.0, 1.0);
	let sunLit = (0.1 + 0.72 * shadow) * mix(0.7, 1.3, side) * mix(1.0, 0.32, overcast);
	// Color the sunlight on its tops; ShadeColor the sky's light, all its undersides see.
	let lit = u.sunColour.rgb * sheetU.tint.rgb * low * (sunLit + rim * 1.6 + glow + ring)
		+ skyLit * sheetU.shade.rgb * mix(1.0, 0.75, thick) * mix(1.0, 0.72, overcast);
	let off = clamp(reach / sheetU.look.y, 0.0, 1.0);
	let horizon = mix(u.zenith.rgb, u.horizon.rgb, clamp(1.0 - abs(dir.y) / 0.14, 0.0, 1.0));
	let seen = mix(lit, horizon, off * 0.5);
	let a = select(0.0, alpha * (1.0 - smoothstep(0.72, 0.97, off)), hit);
	return vec4f(display(seen) * a, a);
}
`;

/**
 * A CloudLayer's fragment shader for WebGL2, after the same head as
 * cloudLayerGlsl's: fsCloudSheet's arithmetic, line for line. The uniform's
 * ten vec4s are `sheetU`, the noise `cloudNoise`.
 */
export function cloudSheetGlsl(side: boolean): string {
	return `
uniform sampler2D cloudNoise; uniform vec4 sheetU[${CLOUD_SHEET_BLOCK / 4}];
out vec4 o;
float sheetOf(vec4 t, vec4 f) {
	return dot(vec4(t.r, t.b - 0.5, f.g, f.r), sheetU[6]);
}
void main() {
	vec4 far = invViewProj * vec4(ndc, 1.0, 1.0);
	vec3 dir = normalize(far.xyz / far.w - L[6].xyz);
	float height = sheetU[8].x;
	float b = (L[6].y + ${CLOUD_CURVE}.0) * dir.y;
	float c = (L[6].y - height) * (L[6].y + ${2 * CLOUD_CURVE}.0 + height);
	float disc = b * b - c;
	float s = sqrt(max(disc, 0.0));
	bool inside = c < 0.0;
	float t = inside ? c / min(-b - s, -1e-3) : c / max(s - b, 1e-3);
	bool hit = inside || (b < 0.0 && disc > 0.0);
	float reach = hit ? clamp(t, 0.0, ${CLOUD_REACH}.0) : ${CLOUD_REACH}.0;
	vec2 w = L[6].xz + dir.xz * reach;
	vec2 p = vec2(dot(sheetU[3].xy, w), dot(sheetU[3].zw, w)) + sheetU[5].xy;
	vec2 q = vec2(dot(sheetU[4].xy, w), dot(sheetU[4].zw, w)) + sheetU[5].zw + vec2(0.31, 0.17);
	vec4 here = texture(cloudNoise, p);
	vec4 fine = texture(cloudNoise, q);
	float d = sheetOf(here, fine);
	float level = sheetU[0].x;
	float density = sheetU[0].w;
	float overcast = sheetU[1].w;
	float cover = smoothstep(level - sheetU[0].y, level + sheetU[0].y, d);
	float thick = mix(clamp((d - level) * sheetU[0].z, 0.0, 1.0), 0.7, overcast * 0.65);
	float toward = thick;
	float side = 0.5;
${
	side
		? `	float there = sheetOf(texture(cloudNoise, p + sheetU[7].xy), fine);
	toward = mix(clamp((there - level) * sheetU[0].z, 0.0, 1.0), 0.7, overcast * 0.65);
	side = mix(clamp(0.5 + (d - there) * sheetU[7].z, 0.0, 1.0), 0.5, overcast);
`
		: ""
}	float alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * density) * (0.3 + thick)), overcast) * sheetU[8].z;
	float shadow = exp(-(thick * 1.0 + toward * 1.5) * (1.0 + 1.2 * density) * sheetU[9].x);
	float toSun = dot(dir, L[0].xyz);
	float rim = pow(max(toSun, 0.0), 6.0) * (1.0 - thick) * (1.0 - overcast);
	float glow = pow(max(toSun, 0.0), 12.0) * sheetU[7].w;
	float ringAt = (toSun - 0.927) * 90.0;
	float ring = sheetU[8].w * exp(-ringAt * ringAt);
	vec3 blue = (L[3].rgb * 0.6 + L[4].rgb * 0.4) * 0.9;
	vec3 skyLit = mix(blue, vec3(dot(blue, vec3(0.2126, 0.7152, 0.0722))), overcast * 0.65);
	float low = clamp(0.35 + L[0].y * 7.0, 0.0, 1.0);
	float sunLit = (0.1 + 0.72 * shadow) * mix(0.7, 1.3, side) * mix(1.0, 0.32, overcast);
	vec3 lit = L[1].rgb * sheetU[1].rgb * low * (sunLit + rim * 1.6 + glow + ring)
		+ skyLit * sheetU[2].rgb * mix(1.0, 0.75, thick) * mix(1.0, 0.72, overcast);
	float off = clamp(reach / sheetU[8].y, 0.0, 1.0);
	vec3 horizon = mix(L[3].rgb, L[4].rgb, clamp(1.0 - abs(dir.y) / 0.14, 0.0, 1.0));
	vec3 seen = mix(lit, horizon, off * 0.5);
	float a = hit ? alpha * (1.0 - smoothstep(0.72, 0.97, off)) : 0.0;
	o = vec4(display(seen) * a, a);
}`;
}
