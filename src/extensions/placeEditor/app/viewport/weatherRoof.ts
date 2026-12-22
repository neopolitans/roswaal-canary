/**
 * What lies over the air round the camera, for a WeatherEffect's falling
 * (weather.ts): one small depth map, looked along the way it falls, that
 * each streak and flake reads once a corner to stop at whatever is over it.
 *
 * Along the fall, not straight down: a drop then keeps to one texel of the
 * map from the top of its cube to the ground, however the wind slants it,
 * so rain blows in at a doorway as far as its slant takes it and a drop
 * stops where its own way down is cut. The sky's own maps (skyBlock) are
 * not read: the near ones are not drawn below Level 13, a texel of the far
 * ones is wider than a doorway, they leave out parts with CastShadow off
 * and see-through ones, and none of them follows the wind.
 *
 * The map is square, ROOF_MAP texels a side, 16 bits each (128 kB), and
 * holds the falling's reach and ROOF_SLACK studs round it, so it is drawn
 * again only as the eye goes ROOF_SLACK on, the parts or terrain change or
 * the wind turns. Its middle stands on whole texels: drawn round another,
 * each texel holds the same line of the world, and no edge jumps as the
 * camera moves past a doorway.
 *
 * What stops it: every part drawn, terrain, and Glass and other see-through
 * parts, CanCollide or CastShadow off or not. What does not: a part at
 * Transparency 1, which is not drawn, or over ROOF_THROUGH, which is a beam
 * of light or a zone's box far more often than a roof; grass; water (its
 * surface hides what is under it already); and anything over ROOF_UP studs
 * up the way, a sky dome or an island far overhead.
 *
 * From Level 22, where rain drips off edges (weather.ts's weatherDrips),
 * the map is ROOF_MAP_WIDE texels a side over twice the span, each texel
 * as wide as before, so drips are found farther off; and a second map
 * beside it holds what lies under the first, ROOF_PEEL studs or more below
 * it (ROOF_UNDER_WGSL): a lower roof under the eaves of a higher one, whose
 * edge the first map cannot show.
 */

/** The map's side, texels. */
export const ROOF_MAP = 256;
/** Its side where drips reach farther (weather.ts's WeatherQuality.mapTexels). */
export const ROOF_MAP_WIDE = 512;
/**
 * Studs under the first map's surface the second's starts: past a roof's
 * own tiles, battens and rafters, so what it holds is the next roof or
 * floor down, not the underside of the one over it.
 */
export const ROOF_PEEL = 2.5;
/** Studs the eye goes before the map is drawn again round it. */
export const ROOF_SLACK = 10;
/** Studs up the way it falls that a roof is looked for. */
export const ROOF_UP = 256;
/** The Transparency past which a part lets it through. */
export const ROOF_THROUGH = 0.9;
/** Studs round the eye that are looked at to tell how far under cover it is. */
const UNDER_STUDS = 3;
/** Words of the falling's uniform that say how the map is read: see RoofView.words. */
export const ROOF_BLOCK = 16;

/** How the map is looked at. */
export interface RoofView {
	/** What it was made for: the way it falls and how far it reaches. */
	key: string;
	/** Its three ways, square to each other: across, along, and the way it falls. */
	axes: [number[], number[], number[]];
	/** Its middle along each, on whole texels across and along. */
	at: number[];
	/** Studs across it. */
	size: number;
	/** Texels a side: ROOF_MAP, or ROOF_MAP_WIDE. */
	texels: number;
	/** ROOF_BLOCK words: a vec4 each for where a point is across, along and down the map, 0 to 1, and its depth in studs with 1 for a map to read and its texels a side. */
	words: Float32Array;
	/** The view it is drawn with, column by column: WebGPU's clip space, or WebGL2's. */
	viewProj: Float32Array;
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The map for what falls along `fall` (studs a second) within `reach` studs
 * of `eye`, `texels` a side: `was` itself while it still serves. `gl` for
 * WebGL2's clip space.
 */
export function roofView(
	fall: readonly number[],
	reach: number,
	eye: readonly number[],
	was: RoofView | null,
	gl = false,
	texels = ROOF_MAP,
): RoofView {
	const key = `${fall.map((v) => v.toFixed(3)).join(",")} ${reach} ${gl} ${texels}`;
	if (was?.key === key && was.axes.every((a, k) => Math.abs(dot(a, eye) - was.at[k]) <= ROOF_SLACK))
		return was;
	const l = Math.hypot(fall[0], fall[1], fall[2]) || 1;
	const f = fall.map((v) => v / l);
	// It never falls within 20 degrees of level (weather.ts's MOST_SLANT): +X is never along it.
	const across = [1 - f[0] * f[0], -f[0] * f[1], -f[0] * f[2]];
	const al = Math.hypot(across[0], across[1], across[2]);
	const u = across.map((v) => v / al);
	const v = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
	const size = 2 * (reach + ROOF_SLACK + 1);
	const texel = size / texels;
	const at = [
		Math.round(dot(u, eye) / texel) * texel,
		Math.round(dot(v, eye) / texel) * texel,
		dot(f, eye),
	];
	const deep = ROOF_UP + reach + ROOF_SLACK + 1;
	const words = new Float32Array(ROOF_BLOCK);
	const U = [...u.map((x) => x / size), 0.5 - at[0] / size];
	const V = [...v.map((x) => x / size), 0.5 - at[1] / size];
	const F = [...f.map((x) => x / deep), (ROOF_UP - at[2]) / deep];
	words.set([...U, ...V, ...F, deep, 1, texels, 0]);
	// A texture's rows run down from the top of WebGPU's clip space, up from the foot of WebGL2's.
	const flip = gl ? 1 : -1;
	const viewProj = new Float32Array(16);
	for (let c = 0; c < 4; c++) {
		viewProj[c * 4] = 2 * U[c] - (c === 3 ? 1 : 0);
		viewProj[c * 4 + 1] = flip * (2 * V[c] - (c === 3 ? 1 : 0));
		viewProj[c * 4 + 2] = gl ? 2 * F[c] - (c === 3 ? 1 : 0) : F[c];
	}
	viewProj[15] = 1;
	return { key, axes: [u, v, f], at, size, texels, words, viewProj };
}

/** Studs across the map of see-through roofs (coverView), and how deep it looks. */
export const COVER_STUDS = 512;
const COVER_DEEP = 1024;
/** Studs the eye goes before that map is drawn again round it. */
const COVER_SLACK = 32;
/** Studs under a see-through part's top before what is there is under it: its own top is not. */
const COVER_UNDER = 0.25;

/** How the map of see-through roofs is looked at. */
export interface CoverView {
	/** Its middle, x and z, and the height it looks down from. */
	at: [number, number, number];
	/** Four words: `at`, and 1 for a map to read. */
	words: Float32Array;
	viewProj: Float32Array;
}

/**
 * The map that keeps the ground dry under Glass and other see-through parts:
 * straight down, in a layer of the sky's maps of its own, as the sky's reach,
 * which wets a surface (weather.ts), goes through them. Solid parts are not
 * in it: the sky does not reach under those. `was` itself while it serves.
 */
export function coverView(eye: readonly number[], was: CoverView | null, gl = false): CoverView {
	const top = eye[1] + COVER_DEEP / 2;
	const near = (v: number, k: number) => !!was && Math.abs(v - was.at[k]) <= COVER_SLACK;
	if (was && near(eye[0], 0) && near(eye[2], 1) && near(top, 2)) return was;
	// On whole studs, a whole number of its texels: no edge moves as it is drawn again.
	const at: CoverView["at"] = [Math.round(eye[0]), Math.round(eye[2]), Math.round(top)];
	const across = 2 / COVER_STUDS;
	// A texture's rows run down from the top of WebGPU's clip space, up from the foot of WebGL2's.
	const along = gl ? across : -across;
	const deep = (gl ? 2 : 1) / COVER_DEEP;
	const viewProj = new Float32Array(16);
	viewProj[0] = across;
	viewProj[6] = -deep;
	viewProj[9] = along;
	viewProj[12] = -at[0] * across;
	viewProj[13] = -at[1] * along;
	viewProj[14] = at[2] * deep - (gl ? 1 : 0);
	viewProj[15] = 1;
	return { at, words: new Float32Array([...at, 1]), viewProj };
}

/**
 * 0 where a see-through part is over `p`, 1 where none is or past the map.
 * `layer`, the map's in skyMaps.
 */
export const coverReadWgsl = (layer: number) => /* wgsl */ `
fn weatherOpen(p: vec3f) -> f32 {
	let k = u.weather[3];
	if (k.w < 0.5) { return 1.0; }
	let at = (p.xz - k.xy) / ${COVER_STUDS}.0 + 0.5;
	let deep = (k.z - p.y - ${COVER_UNDER}) / ${COVER_DEEP}.0;
	if (any(at < vec2f(0.0)) || any(at > vec2f(1.0)) || deep <= 0.0 || deep >= 1.0) { return 1.0; }
	return textureSampleCompareLevel(skyMaps, skyCompare, at, ${layer}, deep);
}
`;

/** The same for WebGL2. */
export const coverReadGlsl = (layer: number) => `
float weatherOpen(vec3 p) {
	vec4 k = weather[3];
	if (k.w < 0.5) return 1.0;
	vec2 at = (p.xz - k.xy) / ${COVER_STUDS}.0 + 0.5;
	float deep = (k.z - p.y - ${COVER_UNDER}) / ${COVER_DEEP}.0;
	if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0))) || deep <= 0.0 || deep >= 1.0) return 1.0;
	return texture(skyMaps, vec4(at, ${layer}.0, deep));
}
`;

/** The map's own shader: a part's or a terrain block's corners, one past ROOF_THROUGH left out. */
export const ROOF_WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> roofView: mat4x4f;
struct RoofIn {
	@location(0) pos: vec3f,
	@location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f,
	@location(6) colour: vec4f,
};
@vertex fn vsRoof(v: RoofIn) -> @builtin(position) vec4f {
	if (v.colour.a < ${(1 - ROOF_THROUGH - 0.002).toFixed(3)}) { return vec4f(0.0, 0.0, 2.0, 1.0); }
	return roofView * vec4f(mat3x3f(v.c0, v.c1, v.c2) * v.pos + v.p, 1.0);
}
`;

/** The same for WebGL2. */
export const ROOF_VS_GLSL = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=2) in vec3 c0; layout(location=3) in vec3 c1; layout(location=4) in vec3 c2; layout(location=5) in vec3 p;
layout(location=6) in vec4 colour;
uniform mat4 viewProj;
void main() {
	if (colour.a < ${(1 - ROOF_THROUGH - 0.002).toFixed(3)}) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
	gl_Position = viewProj * vec4(mat3(c0, c1, c2) * pos + p, 1.0);
}`;
export const ROOF_FS_GLSL = `#version 300 es
precision highp float;
void main() {}`;

/**
 * The second map's shader (see the module's note): the first's corners,
 * and of what they cover only what is ROOF_PEEL studs or more under the
 * first map's surface there, `peel` (in its depth's units). One read of
 * the first map a pixel, in no loop.
 */
export const ROOF_UNDER_WGSL = /* wgsl */ `${ROOF_WGSL.replace(
	"var<uniform> roofView: mat4x4f;",
	"var<uniform> roofView: mat4x4f;\n@group(0) @binding(1) var roofFirst: texture_depth_2d;\n@group(0) @binding(2) var<uniform> peel: vec4f;",
)}@fragment fn fsRoofUnder(@builtin(position) at: vec4f) {
	if (at.z <= textureLoad(roofFirst, vec2i(at.xy), 0) + peel.x) { discard; }
}
`;

/** The same for WebGL2. */
export const ROOF_UNDER_FS_GLSL = `#version 300 es
precision highp float;
uniform highp sampler2D roofFirst;
uniform float peel;
void main() {
	if (gl_FragCoord.z <= texelFetch(roofFirst, ivec2(gl_FragCoord.xy), 0).r + peel) discard;
}`;

/** `peel` for `view`: ROOF_PEEL studs in its depth's units. */
export const roofPeel = (view: RoofView): number => ROOF_PEEL / view.words[12];

/**
 * Studs from `q` on down the way it falls to the first thing over its line:
 * below nought, `q` is under it. Read by vsWeather, whose uniform's `roof`
 * is RoofView.words. Nothing over it, no map or off its side: far.
 */
export const ROOF_READ_WGSL = /* wgsl */ `
@group(0) @binding(1) var roofMap: texture_depth_2d;
// What lies under it, from Level 22 (see weatherRoof.ts's note): a texel's stand-in elsewhere.
@group(0) @binding(2) var roofUnder: texture_depth_2d;
fn weatherRoom(q: vec3f) -> f32 {
	let at = vec2f(dot(q, wu.roof[0].xyz) + wu.roof[0].w, dot(q, wu.roof[1].xyz) + wu.roof[1].w);
	if (wu.roof[3].y < 0.5 || any(at < vec2f(0.0)) || any(at >= vec2f(1.0))) { return 10000.0; }
	let over = textureLoad(roofMap, vec2i(at * wu.roof[3].z), 0);
	if (over >= 1.0) { return 10000.0; }
	return (over - dot(q, wu.roof[2].xyz) - wu.roof[2].w) * wu.roof[3].x;
}
// How far under cover the eye is, 0 to 1: of it and four places ${UNDER_STUDS} studs round it, how many are.
fn weatherUnder() -> f32 {
	let u = normalize(wu.roof[0].xyz) * ${UNDER_STUDS}.0;
	let v = normalize(wu.roof[1].xyz) * ${UNDER_STUDS}.0;
	let e = wu.cam.xyz;
	return (step(weatherRoom(e), 0.0) + step(weatherRoom(e + u), 0.0) + step(weatherRoom(e - u), 0.0)
		+ step(weatherRoom(e + v), 0.0) + step(weatherRoom(e - v), 0.0)) / 5.0;
}
`;

/** The same for WebGL2, from the falling's uniform's words from `first`. */
export const roofReadGlsl = (first: number) => `
uniform highp sampler2D roofMap;
uniform highp sampler2D roofUnder;
float weatherRoom(vec3 q) {
	vec4 U = WU[${first}], V = WU[${first + 1}], F = WU[${first + 2}], K = WU[${first + 3}];
	vec2 at = vec2(dot(q, U.xyz) + U.w, dot(q, V.xyz) + V.w);
	if (K.y < 0.5 || any(lessThan(at, vec2(0.0))) || any(greaterThanEqual(at, vec2(1.0)))) return 10000.0;
	float over = texelFetch(roofMap, ivec2(at * K.z), 0).r;
	if (over >= 1.0) return 10000.0;
	return (over - dot(q, F.xyz) - F.w) * K.x;
}
float weatherUnder() {
	vec3 u = normalize(WU[${first}].xyz) * ${UNDER_STUDS}.0;
	vec3 v = normalize(WU[${first + 1}].xyz) * ${UNDER_STUDS}.0;
	vec3 e = WU[4].xyz;
	return (step(weatherRoom(e), 0.0) + step(weatherRoom(e + u), 0.0) + step(weatherRoom(e - u), 0.0)
		+ step(weatherRoom(e + v), 0.0) + step(weatherRoom(e - v), 0.0)) / 5.0;
}
`;
