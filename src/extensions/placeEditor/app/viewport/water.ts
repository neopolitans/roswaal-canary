/**
 * Terrain's water in the 3D view, what both renderers share: its blocks and
 * look, whether the camera is under it, the uniforms its shaders read, the
 * fog that stands in for the water round the camera when it is under, and
 * the shaders' own words.
 *
 * Drawn by Roswaal's own shaders from the place's water properties:
 * WaterColor is the water's own, lit as a matt surface's by the sun, its
 * shadows and the sky; WaterTransparency is the share of what is under it
 * seen through that, however deep, as in Studio (a WaterEffect's own styles
 * go by the depth each vertex carries instead); WaterReflectance is how
 * much of the sky and the place round the camera it reflects (Schlick's
 * Fresnel, water's 2% head on), and WaterWaveSize and WaterWaveSpeed tilt
 * its normal by two layers of Roswaal's own tiling wave texture
 * (terrainWater.ts's waveSlopeMaps), scrolled. Nothing of Roblox's water is
 * used.
 */

import type { LightingParams } from "../../core/lighting.js";
import type { PlaceScene } from "../../core/scene.js";
import type { TerrainBlock } from "../../core/terrainBlocks.js";
import {
	type WaterBlock,
	type WaterLook,
	waterOver,
	waveSlopeMaps,
} from "../../core/terrainWater.js";
import { WATER_STYLES, type WaterEffectSettings } from "../../core/waterEffect.js";
import { type WaterMap, waterOverEye } from "../../core/waterMap.js";
import { FEATURE_BIT } from "./renderFeatures.js";
import { COST_FULL, OVERDRAW_FULL, SKY_GAIN, SUN_MAP_MIX, SUN_MAP_TINTS } from "./view.js";
import { type FoamField, FoamKeeper } from "./waterFoam.js";

/** Floats in the water's uniform block: four vec4s. */
export const WATER_UNIFORM = 16;

/** The wave texture's side, texels. */
export const WAVE_SIZE = 128;

/** The two wave layers' tiles, studs across, and how fast each scrolls for a WaterWaveSpeed of 1, studs a second. */
const LAYERS = [
	{ studs: 26, dir: [0.8, 0.6], speed: 0.12 },
	{ studs: 71, dir: [-0.5, 0.866], speed: 0.085 },
] as const;

/**
 * The power of WaterTransparency that is the share of what is under the
 * water seen through it. Studio lays the water over the place in linear
 * light, by WaterTransparency itself; the view lays it on the display's
 * scale, where the same share of a bright bed is more of it and of a dark
 * one less. Fitted to Studio's captures of grey strips at 0.3 and 0.6.
 */
const WATER_CLEAR = 0.75;

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * How far into a WaterEffect style's water the eye sees, studs: what lies that far through it
 * shows at about a third. None at a Transparency of 0, where it is opaque;
 * without end at 1, where only what it reflects shows.
 */
export const waterReach = (transparency: number): number =>
	(33 * transparency) / Math.max(1 - transparency, 0.002);

/** The fog's end round a camera under water, studs. */
export const underwaterFogEnd = (transparency: number): number => 20 + 180 * transparency;

let slopes: Uint8Array[] | null = null;
/** The wave texture's mip levels, RGBA8, made once. */
export function waveLevels(): Uint8Array[] {
	slopes ??= waveSlopeMaps(WAVE_SIZE);
	return slopes;
}

/**
 * What a renderer holds of the water: its blocks and look as the terrain
 * loader gives them, and what each frame needs from them.
 */
export class WaterState {
	blocks: readonly WaterBlock[] = [];
	look: WaterLook | null = null;
	private map: WaterMap | null = null;
	private underAt: number[] | null = null;
	private over: number | null = null;
	private readonly start = typeof performance === "undefined" ? 0 : performance.now();
	/** Set for a capture: the time, seconds, the waves are drawn at. */
	clock: number | null = null;
	/** Lighting's WaterEffect, where one is drawn (waterStyle.ts); null draws the water as without one. */
	effect: WaterEffectSettings | null = null;
	/** Where its foam goes: the field round the camera (waterFoam.ts). */
	readonly foam = new FoamKeeper();
	/** Terrain's ground as drawn, which the foam field takes the shore from where it stands over the water. */
	terrain: readonly TerrainBlock[] = [];

	/**
	 * The WaterEffect's style's number (waterEffect.ts's WATER_STYLES): 0,
	 * Realistic, with none, drawn by the water's own shader.
	 */
	style(): number {
		return this.effect ? WATER_STYLES.indexOf(this.effect.style) : 0;
	}

	/** The waves' size and speed as drawn: Terrain's, or as a WaterEffect's WaveStyle and WaveSpeed say. */
	private waves(): { size: number; speed: number } {
		const look = this.look!;
		const e = this.effect;
		if (!e) return { size: look.waveSize, speed: look.waveSpeed };
		return e.still
			? { size: 0, speed: 0 }
			: { size: look.waveSize, speed: look.waveSpeed * e.waveSpeed };
	}

	/**
	 * A new foam field for a styled water's frame from `eye`, where one is
	 * due (waterFoam.ts's FoamKeeper); null where the last stands or no
	 * style draws one. Made at once for a capture's clock.
	 */
	foamFor(eye: readonly number[], scene: PlaceScene | null): FoamField | null {
		if (!this.on || this.style() === 0) return null;
		const now = typeof performance === "undefined" ? 0 : performance.now();
		return this.foam.update(eye, this.blocks, scene, now, this.clock !== null, this.terrain);
	}

	/** Whether there is water to draw. */
	get on(): boolean {
		return this.blocks.length > 0 && this.look !== null;
	}

	setBlocks(blocks: readonly WaterBlock[]): void {
		this.blocks = blocks;
		this.underAt = null;
	}

	/** Where the grid's water is, voxel by voxel, or null: see isUnder. */
	setMap(map: WaterMap | null): void {
		this.map = map;
		this.underAt = null;
	}

	/** Whether the waves move, so each frame differs from the last. */
	moving(): boolean {
		if (!this.on) return false;
		// A foam field under way wants a frame for each piece of it.
		if (this.style() > 0 && this.foam.isMaking) return true;
		const { size, speed } = this.waves();
		// A style's foam and lines move with the waves' clock, calm or not.
		return speed > 0 && (size > 0 || this.style() > 0);
	}

	/** The view is orthographic: it looks from nowhere, so never from under the water, however low it is turned. */
	flat = false;

	/**
	 * Whether `eye` is in the water, worked out again only as it moves: by the
	 * grid's voxels and the surface as drawn (waterMap.ts), or, where no map
	 * was given, by the surface alone.
	 */
	isUnder(eye: readonly number[]): boolean {
		if (this.flat) return false;
		// A place's only water may fill a cave to its roof, with no surface to draw.
		if (!this.look || (this.blocks.length === 0 && !this.map)) return false;
		const a = this.underAt;
		if (a && a[0] === eye[0] && a[1] === eye[1] && a[2] === eye[2]) return this.over !== null;
		this.underAt = [...eye];
		this.over = this.map ? waterOverEye(this.map, this.blocks, eye) : waterOver(this.blocks, eye);
		return this.over !== null;
	}

	/** Seconds since this view began, or the capture's. */
	time(): number {
		if (this.clock !== null) return this.clock;
		return ((typeof performance === "undefined" ? 0 : performance.now()) - this.start) / 1000;
	}

	/**
	 * The water's uniforms: its colour (linear) and transparency; its waves'
	 * strength, reflectance, whether the eye is under, and how far it lets
	 * the eye see; the two layers' scroll; and their scales.
	 */
	uniforms(eye: readonly number[]): Float32Array {
		const out = new Float32Array(WATER_UNIFORM);
		const look = this.look;
		if (!look) return out;
		out.set([...look.colour.map(lin), look.transparency], 0);
		const waves = this.waves();
		out.set(
			[
				Math.min(1.2, waves.size * 1.6),
				look.reflectance,
				this.isUnder(eye) ? 1 : 0,
				waterReach(look.transparency),
			],
			4,
		);
		const t = this.time() * waves.speed;
		LAYERS.forEach((l, k) => {
			// Each layer's offset in its own tiles, kept within one so it stays exact.
			const along = (t * l.speed) / l.studs;
			out[8 + k * 2] = fract(along * l.dir[0]);
			out[9 + k * 2] = fract(along * l.dir[1]);
		});
		out.set([1 / LAYERS[0].studs, 1 / LAYERS[1].studs, 0, 0], 12);
		return out;
	}

	/**
	 * The lighting block (lighting.ts's lightingBlock, at `at` in `block`)
	 * with the camera under the water: Lighting's fog in the water's colour,
	 * from the eye to underwaterFogEnd, and flagged (2, and how deep the eye
	 * is) so the sky is drawn in it too, and what gives light of its own, and
	 * clouds show only through the surface near over it. Nothing where the eye
	 * is not under.
	 */
	underFog(
		block: Float32Array,
		at: number,
		lighting: LightingParams,
		eye: readonly number[],
	): void {
		const fog = this.fogUnder(lighting, eye);
		if (!fog) return;
		block[at] = fog.start;
		block[at + 1] = fog.end;
		block[at + 2] = 2 + (this.over ?? 0);
		block.set(fog.colour, at + 4);
	}

	/** Whether the water over `eye` is so deep that its fog ends before its surface: nothing of the sky shows. */
	hidesSky(eye: readonly number[]): boolean {
		return (
			!!this.look &&
			this.isUnder(eye) &&
			(this.over ?? 0) >= underwaterFogEnd(this.look.transparency)
		);
	}

	/** `lighting` as beams and particles are drawn in it: with that fog, where the eye is under; else itself. */
	underLight(lighting: LightingParams, eye: readonly number[]): LightingParams {
		const fog = this.fogUnder(lighting, eye);
		return fog ? { ...lighting, fog } : lighting;
	}

	private fogUnder(lighting: LightingParams, eye: readonly number[]): LightingParams["fog"] | null {
		if (!this.look || !this.isUnder(eye)) return null;
		const light = Math.min(
			2,
			Math.max(
				0.05,
				0.15 + lum(lighting.ambient) + 0.5 * lum(lighting.sunColour) * Math.max(lighting.sun[1], 0),
			),
		);
		return {
			start: 0,
			end: underwaterFogEnd(this.look.transparency),
			colour: this.look.colour.map((v) => lin(v) * light),
			on: true,
			under: true,
		};
	}
}

const fract = (v: number) => v - Math.floor(v);

/** The water's estimated work for the Render heatmap, as `heat` counts a part's: its colour and the haze, two waves, the sky and what is round it. */
const WATER_COST = 6;

/** The Shadow maps view's tint for what no map shades, which the water is: no shadow is looked up for it. */
const NO_MAP = SUN_MAP_TINTS[SUN_MAP_TINTS.length - 1];

/** Where the fog sits in lighting.ts's lightingBlock: its ninth vec4. */
export const FOG_AT = 32;

/**
 * The water's shading, in WGSL, appended to the place's shader (webgpu.ts's
 * SHADER) for a module of its own, which reads its sky, reflections, air and
 * display curve. Group 1 is the water's own.
 */
export const WATER_WGSL = /* wgsl */ `
struct WaterU { colour: vec4f, look: vec4f, scroll: vec4f, scale: vec4f };
@group(1) @binding(0) var<uniform> wu: WaterU;
@group(1) @binding(1) var waveMap: texture_2d<f32>;
@group(1) @binding(2) var waveSampler: sampler;
struct WIn { @location(0) pos: vec3f, @location(1) packed: vec3f };
struct WOut { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) depth: f32 };
@vertex fn vsWater(v: WIn) -> WOut {
	var o: WOut;
	o.clip = u.viewProj * vec4f(v.pos, 1.0);
	o.world = v.pos;
	o.normal = terrainNormal(v.packed.xy);
	o.depth = v.packed.z;
	return o;
}
// What the water reflects: the sky without its sun (the glint below is the
// sun's), or a page's tone for one, and the place round the camera over it.
fn waterSky(dir: vec3f) -> vec3f {
	if (u.screen.w < 0.5) {
		if (dir.y >= 0.0) { return mix(u.zenith.rgb, u.horizon.rgb, clamp(1.0 - dir.y / 0.14, 0.0, 1.0)); }
		return mix(u.horizon.rgb, u.ground.rgb, min(1.0, -dir.y * 5.0));
	}
	let f = skyFace(dir);
	return pow(textureSampleLevel(skyImages, skySampler, f.xy * 0.5 + 0.5, i32(f.z), 0.0).rgb, vec3f(2.2)) * ${SKY_GAIN};
}
fn waterSees(p: vec3f, dir: vec3f) -> vec3f {
	var above = u.page.rgb;
	if (u.bloom.w < 0.5) { above = waterSky(dir); }
	if (!has(${FEATURE_BIT.sceneReflect}u)) { return above; }
	let e = sceneSees(p, dir, 0.0);
	return above * (1.0 - e.a) + e.rgb;
}
// The waves' slope at a point on the water: two layers of the wave texture,
// each looked up once, scrolled their own ways.
fn waveSlope(p: vec2f) -> vec2f {
	// Each layer turned off the grid, and off the other, so their waves'
	// crests line up with neither: no checks where they cross.
	let pa = vec2f(p.x * 0.96 - p.y * 0.28, p.x * 0.28 + p.y * 0.96);
	let pb = vec2f(p.x * 0.6 - p.y * 0.8, p.x * 0.8 + p.y * 0.6);
	let a = textureSample(waveMap, waveSampler, pa * wu.scale.x + wu.scroll.xy).xy * 2.0 - 1.0;
	let b = textureSample(waveMap, waveSampler, pb * wu.scale.y + wu.scroll.zw).xy * 2.0 - 1.0;
	// Back from each layer's turn to the world's.
	let wa = vec2f(a.x * 0.96 + a.y * 0.28, -a.x * 0.28 + a.y * 0.96);
	let wb = vec2f(b.x * 0.6 + b.y * 0.8, -b.x * 0.8 + b.y * 0.6);
	return (wa + wb * 0.6) * wu.look.x;
}
// The water's colour \`c\`, on the display scale, as the Rendering panel's views
// tint it (debug.w): no shadow map shades it, it takes the open sky's light
// with no lookup, \`mirrored\` of its colour is reflected (under 0, nothing was
// read), and the haze takes its share as of any surface.
fn waterView(c: vec3f, mirrored: f32) -> vec3f {
	if (u.debug.w < 2.5) { return c; }
	if (u.debug.w < 3.5) { return mix(c, vec3f(${NO_MAP.join(", ")}), ${SUN_MAP_MIX.toFixed(2)}); }
	skyPath = 1.0;
	reflSeen = select(0.0, 1.0 + clamp(mirrored, 0.0, 1.0), mirrored >= 0.0);
	return viewTint(c);
}
// The views that add up shares: one surface for Overdraw, else its work.
@fragment fn fsWaterShare() -> @location(0) vec4f {
	return vec4f(select(${(WATER_COST / COST_FULL).toFixed(8)}, ${(1 / OVERDRAW_FULL).toFixed(8)}, u.debug.w > 0.5), 0.0, 0.0, 0.0);
}
@fragment fn fsWater(i: WOut) -> @location(0) vec4f {
	let slope = waveSlope(i.world.xz);
	let toEye = u.camPos.xyz - i.world;
	let d = length(toEye);
	let v = toEye / max(d, 1e-4);
	var n = normalize(i.normal);
	// From under the water, its surface's underside.
	let below = wu.look.z > 0.5;
	if (below) { n = -n; }
	// The waves tilt what faces up or down; a side keeps its own.
	n = normalize(n - vec3f(slope.x, 0.0, slope.y) * n.y);
	if (dot(n, v) < 0.0) { n = normalize(n + v * (0.01 - dot(n, v))); }
	// Its own colour is lit as a matt surface's: by the sun, where nothing
	// stands in its way, and the open sky. By the surface and not its waves,
	// which show in what it reflects.
	let flat = select(normalize(i.normal), -normalize(i.normal), below);
	let ndl = max(dot(flat, u.sun.xyz), 0.0);
	var sunK = 0.0;
	if (ndl > 0.0) { sunK = sunSees(i.world, flat); }
	let fill = (vec3f(u.fog.w, u.fogColour.w, u.hazeColour.w) + u.ambient.rgb) * (0.9 + 0.1 * flat.y);
	let body = wu.colour.rgb * (u.sunColour.rgb * ndl * sunK + fill);
	let cosv = clamp(dot(n, v), 0.0, 1.0);
	let fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
	var c: vec3f;
	var cover: f32;
	var mirrored = -1.0;
	if (below) {
		// Looking up through it: the sky past it, within the circle light comes
		// through (water's critical angle, about 49 degrees from straight up),
		// the water's own colour past that.
		let through = smoothstep(0.62, 0.72, cosv);
		let outDir = refract(-v, n, 1.33);
		c = mix(body, skyLight(normalize(outDir + vec3f(0.0, 1e-4, 0.0))), through * (1.0 - fres));
		cover = mix(1.0, 1.0 - wu.colour.w * 0.6, through);
	} else {
		let mirror = fres * wu.look.y;
		let seen = waterSees(i.world, reflect(-v, n));
		// How much of what is under it the water hides: WaterTransparency's
		// share, however deep, as in Studio's captures (a strip a quarter of a
		// stud down and one 80 down show alike). Within a quarter of a stud of
		// the shore it fades out rather than ending in an edge.
		let a = (1.0 - pow(wu.colour.w, ${WATER_CLEAR})) * clamp(i.depth * 4.0, 0.0, 1.0);
		// The sun's glint, whatever WaterReflectance is, where the sun reaches.
		let h = normalize(u.sun.xyz + v);
		let glint = u.sunColour.rgb * pow(max(dot(n, h), 0.0), 300.0) * 2.5 * fres * sunK * step(0.0, u.sun.y);
		cover = a * (1.0 - mirror) + mirror;
		let all = body * a * (1.0 - mirror) + seen * mirror + glint;
		c = all / max(cover, 0.02);
		let lum = vec3f(0.2126, 0.7152, 0.0722);
		mirrored = dot(seen * mirror + glint, lum) / max(dot(all, lum), 1e-4);
	}
	c = air(c, d, i.world.y);
	return vec4f(waterView(display(c), mirrored), clamp(cover, 0.0, 1.0));
}`;

/** The water's vertex shader in GLSL, as vsWater; LOG_DEPTH's depth too. */
export const WATER_VS_GLSL = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec3 packed;
uniform mat4 viewProj;
out vec3 vWorld; out vec3 vNormal; out float vDepth; out float vDepthW;
void main() {
	vec3 n = vec3(packed.xy, 1.0 - abs(packed.x) - abs(packed.y));
	float t = max(-n.z, 0.0);
	n.x += n.x >= 0.0 ? -t : t;
	n.y += n.y >= 0.0 ? -t : t;
	vNormal = normalize(n);
	vWorld = pos;
	vDepth = packed.z;
	gl_Position = viewProj * vec4(pos, 1.0);
	vDepthW = 1.0 + gl_Position.w;
}`;

/** As WATER_WGSL's fsWaterShare and waterView, of the views WebGL2 draws: whether a view of shares is drawn, its share then in `o`. */
export const WATER_VIEW_GLSL = `
bool waterShares() {
	bool one = R.w > 0.5 && R.w < 1.5;
	if (!one && R.x < 4.5) return false;
	o = vec4(one ? ${(1 / OVERDRAW_FULL).toFixed(8)} : ${(WATER_COST / COST_FULL).toFixed(8)}, 0.0, 0.0, 0.0);
	return true;
}
vec3 waterView(vec3 c) {
	return R.w > 2.5 && R.w < 3.5 ? mix(c, vec3(${NO_MAP.join(", ")}), ${SUN_MAP_MIX.toFixed(2)}) : c;
}`;

/** The water's fragment shader's own part in GLSL, as fsWater: after the place's COMMON and SURFACE. */
export const WATER_FS_GLSL = `
in vec3 vNormal; in float vDepth;
uniform vec4 W[4];
uniform sampler2D waveMap;
out vec4 o;
vec3 waterSky(vec3 dir) {
	if (reflSkyOn < 0.5) return dir.y >= 0.0 ? mix(L[3].rgb, L[4].rgb, clamp(1.0 - dir.y / 0.14, 0.0, 1.0)) : mix(L[4].rgb, L[5].rgb, min(1.0, -dir.y * 5.0));
	vec3 f = reflSkyFace(dir);
	return pow(textureLod(reflSky, vec3(f.xy * 0.5 + 0.5, f.z), 0.0).rgb, vec3(2.2)) * ${SKY_GAIN};
}
vec3 waterSees(vec3 p, vec3 dir) {
	vec3 s = waterSky(dir);
	if (!has(${FEATURE_BIT.sceneReflect})) return s;
	vec4 e = sceneSees(p, dir, 0.0);
	return s * (1.0 - e.a) + e.rgb;
}
${WATER_VIEW_GLSL}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	if (waterShares()) return;
	vec2 p = vWorld.xz;
	vec2 pa = vec2(p.x * 0.96 - p.y * 0.28, p.x * 0.28 + p.y * 0.96);
	vec2 pb = vec2(p.x * 0.6 - p.y * 0.8, p.x * 0.8 + p.y * 0.6);
	vec2 sa = texture(waveMap, pa * W[3].x + W[2].xy).xy * 2.0 - 1.0;
	vec2 sb = texture(waveMap, pb * W[3].y + W[2].zw).xy * 2.0 - 1.0;
	vec2 wa = vec2(sa.x * 0.96 + sa.y * 0.28, -sa.x * 0.28 + sa.y * 0.96);
	vec2 wb = vec2(sb.x * 0.6 + sb.y * 0.8, -sb.x * 0.8 + sb.y * 0.6);
	vec2 slope = (wa + wb * 0.6) * W[1].x;
	vec3 toEye = L[6].xyz - vWorld;
	float d = length(toEye);
	vec3 v = toEye / max(d, 1e-4);
	vec3 n = normalize(vNormal);
	bool below = W[1].z > 0.5;
	if (below) n = -n;
	n = normalize(n - vec3(slope.x, 0.0, slope.y) * n.y);
	if (dot(n, v) < 0.0) n = normalize(n + v * (0.01 - dot(n, v)));
	vec3 flatN = normalize(vNormal);
	if (below) flatN = -flatN;
	float ndl = max(dot(flatN, L[0].xyz), 0.0);
	float sunK = 0.0;
	if (ndl > 0.0) sunK = sunSees(vWorld, flatN);
	vec3 fill = (vec3(L[8].w, L[9].w, L[10].w) + L[2].rgb) * (0.9 + 0.1 * flatN.y);
	vec3 body = W[0].rgb * (L[1].rgb * ndl * sunK + fill);
	float cosv = clamp(dot(n, v), 0.0, 1.0);
	float fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
	vec3 c;
	float cover;
	if (below) {
		float through = smoothstep(0.62, 0.72, cosv);
		vec3 outDir = refract(-v, n, 1.33);
		c = mix(body, skyLight(normalize(outDir + vec3(0.0, 1e-4, 0.0))), through * (1.0 - fres));
		cover = mix(1.0, 1.0 - W[0].w * 0.6, through);
	} else {
		float mirror = fres * W[1].y;
		vec3 seen = waterSees(vWorld, reflect(-v, n));
		float a = (1.0 - pow(W[0].w, ${WATER_CLEAR})) * clamp(vDepth * 4.0, 0.0, 1.0);
		vec3 h = normalize(L[0].xyz + v);
		vec3 glint = L[1].rgb * pow(max(dot(n, h), 0.0), 300.0) * 2.5 * fres * sunK * step(0.0, L[0].y);
		cover = a * (1.0 - mirror) + mirror;
		c = (body * a * (1.0 - mirror) + seen * mirror + glint) / max(cover, 0.02);
	}
	c = air(c, d, vWorld.y);
	o = vec4(waterView(display(c)), clamp(cover, 0.0, 1.0));
}`;
