/**
 * The viewport's renderer where WebGPU is not: WebGL2, with the same shading,
 * outline and picking as WebGpuView.
 *
 * Nothing here is Roblox's. The shaders are written for Roswaal; where a
 * number makes a place look as it does in Studio, it was fitted to Studio's
 * screen captures of test parts, taken from the same camera as Roswaal's view
 * and compared pixel for pixel. Roblox's engine, shaders and files were never
 * read.
 */

import { lensDoesAnything } from "../../core/lens.js";
import {
	type CloudType,
	type LightingParams,
	lightingBlock,
	NEON_LIGHT,
	NEON_LIGHT_FADE,
	SKY_TILT_GLSL,
	SUN_BACK_GLSL,
} from "../../core/lighting.js";
import {
	MATERIAL_SHADE,
	MATERIALS,
	materialBlock,
	TINT_HUE,
	TINT_LEAST,
	TINT_LEVEL,
} from "../../core/materials.js";
import {
	HIGHLIGHT_LIMIT,
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneHighlight,
} from "../../core/scene.js";
import {
	BLADE_BIT,
	BLADE_THROUGH,
	BLADE_UP,
	type GrassLook,
	PLAIN_BIT,
} from "../../core/terrainGrass.js";
import { type TerrainBlock, terrainRow } from "../../core/terrainScene.js";
import { WATER_VERTEX, type WaterBlock, type WaterLook } from "../../core/terrainWater.js";
import type { WaterMap } from "../../core/waterMap.js";
import { gizmoEdgeOf, STANDARD_GIZMOS } from "../../gizmoColours.js";
import { ADORN_GLSL_FRAGMENT, ADORN_GLSL_VERTEX, adornDraws, adornMesh } from "./adornments.js";
import { GRID_VS_GLSL, type GridLook, gridFsGlsl, MARK_VS_GLSL, markFsGlsl } from "./alignGrid.js";
import { GridGl } from "./alignGridGl.js";
import {
	AA_GLSL,
	AA_VS,
	type AntialiasMode,
	antialiasInfo,
	antialiasModes,
	jitterClip,
	StillFrames,
} from "./antialias.js";
import {
	boxesWith,
	CELL_PAD,
	COARSE_PAD,
	cellBlock,
	forgetBoxes,
	innerSpans,
	lightKeepLayers,
} from "./cellSpans.js";
import {
	CLOUD_BLOCK,
	CLOUD_LAYERS_MOST,
	CLOUD_LOOKS,
	CLOUD_NOISE_SIZE,
	CLOUD_SHADE_GLSL,
	CLOUD_SHEET_BLOCK,
	cloudBlock,
	cloudLayerGlsl,
	cloudLookSpread,
	cloudMips,
	cloudNoiseLater,
	cloudShadeBlock,
	cloudShadeCaster,
	cloudSheetBlock,
	cloudSheetGlsl,
	cloudSpread,
	cloudStack,
	cloudsDrift,
	cloudsShade,
	cloudsShown,
} from "./clouds.js";
import { cloudLayerSize } from "./cloudsGpu.js";
import { RETRO_GLSL } from "./colorGrading.js";
import {
	boxHidden,
	boxInView,
	type Chunk,
	type DepthImage,
	depthCells,
	depthFits,
	EyeTrack,
	occlusionTests,
	rowRuns,
	sameView,
	sidePlanes,
	visibleRuns,
	WEBGL2_RUN_GAP,
} from "./culling.js";
import type { DeepRead } from "./deepShot.js";
import { GlEffects } from "./effectsGl.js";
import {
	featureEdges,
	glowBoxes,
	glowPlaces,
	glowSpheres,
	meshFor,
	sceneGlows,
} from "./geometry.js";
import { GIZMO_EDGE_ALPHA, GIZMO_PROGRAMS, gizmoEdge } from "./gizmoDraw.js";
import { GizmosGl } from "./gizmosGl.js";
import { glowSpan } from "./glowRect.js";
import { canvasBytes, GpuMemory, trackWebGl2 } from "./gpuMemory.js";
import { GrassState } from "./grass.js";
import type { Handles } from "./handles.js";
import {
	type BoxRows,
	highlightBoxes,
	highlightPlaces,
	meshReach,
	type PixelRect,
	screenRect,
} from "./highlightRect.js";
import { grainSeed, lensBlock, sunLight, sunOnScreen } from "./lens.js";
import { LensGl } from "./lensGl.js";
import { invert } from "./math.js";
import { mistMoves, mistShown } from "./mist.js";
import { MistGl } from "./mistGl.js";
import {
	OCC_CELL,
	OCC_COARSE_SIZE,
	OCC_MARGIN,
	OCC_SIZE,
	OCC_STEPS,
	Occupancy,
	OccupancyCoarse,
	occupancyWrites,
} from "./occupancy.js";
import { ParticleAuto } from "./particleAuto.js";
import {
	DEEP_FS_GLSL,
	KEPT_FS_GLSL,
	KEPT_VS_GLSL,
	LINE_FS_GLSL,
	LINE_VS_GLSL,
	type PencilFrame,
	type PencilLook,
	SHEET_FS_GLSL,
	SHEET_VS_GLSL,
	VEIL_FS_GLSL,
} from "./pencil.js";
import { PencilGl, type PencilPrograms } from "./pencilGl.js";
import { lightGridFor } from "./prepare.js";
import { type Probe, type StageSink, WaitingClock } from "./profile.js";
import {
	FEATURE_BIT,
	featureBits,
	featureOn,
	lightObjectsOn,
	passesOf,
	type RenderFeatures,
} from "./renderFeatures.js";
import {
	DENSITY_FS_GLSL,
	DENSITY_GLSL,
	HEAT_GLSL,
	OVERDRAW_GLSL,
	VIEWS_GLSL,
} from "./renderViews.js";
import {
	type BoxMove,
	type GlowMove,
	type ListMove,
	listMove,
	moveBoxes,
	moveGlow,
	moveList,
	partGroups,
	type RowList,
	sameRows,
	type Touched,
} from "./rowMoves.js";
import {
	MASK_PICKED,
	SILHOUETTE_RING,
	SILHOUETTE_TAPS,
	type Silhouette,
	silhouetteRows,
	silhouetteTapList,
} from "./silhouette.js";
import { SMAA_AREA, SMAA_SEARCH, smaaTables } from "./smaaTables.js";
import { chunkSmall } from "./smallParts.js";
import type { TerrainFill } from "./terrainFill.js";
import { UNTILE_GLSL } from "./terrainUntile.js";
import { TEXTURE_LEVELS, TEXTURE_SIZE } from "./textures.js";
import {
	autoLightGrid,
	backOf,
	backToFront,
	blurSigma,
	boxBeyond,
	CASCADE_BLOCK,
	CASCADE_MAP,
	type Camera,
	CameraHeading,
	CascadeCadence,
	type CascadeFit,
	COST_FULL,
	cameraKey,
	cascadeBlock,
	coarseOrigin,
	coarseRestarts,
	DEFAULT_RENDER,
	depthStuds,
	FADE_AT,
	FOV,
	FULL_QUALITY,
	fingerprint,
	forgetSceneBox,
	GLASS_BEHIND,
	GLASS_BEHIND_SHOWN,
	GLASS_GLOW,
	GLASS_LIT,
	GLASS_MIRROR,
	GLASS_SHINE,
	GLASS_TINT,
	GLOW_NARROW,
	GLOW_THIN,
	GLOW_WIDE,
	type GlowShape,
	GRID_HIDDEN_AT,
	GridFillPlan,
	glowShape,
	glowSpread,
	gradeBlock,
	halfPassStep,
	hasSoftCascade,
	IMAGE_VERTEX,
	type ImageLayer,
	type ImageQuad,
	imageOrder,
	imageQuads,
	keptSceneBox,
	LIGHT_AT,
	LIGHT_CELL,
	LIGHT_CHANGES_MOST,
	LIGHT_GLOSS,
	LIGHT_GRID_CASCADES,
	LIGHT_GRID_CELLS,
	LIGHT_TABLE,
	LIGHT_TABLE_SIDE,
	LIGHTS_FULL,
	type LightGridState,
	lightChanges,
	lightGridFilling,
	lightsOfKinds,
	logFarOf,
	METAL_DIFFUSE_CUT,
	METAL_FILL_CUT,
	METAL_LAMP_CUT,
	METAL_LIGHT_GLOSS,
	METAL_SEEN,
	METAL_SUN_GLOSS,
	METAL_SUN_SHINE,
	type MeshGeometry,
	nearOpenGrow,
	nearReadRect,
	nearSkyCentre,
	nearSkyInto,
	OVERDRAW_FULL,
	PROBE_LEVELS,
	PROBE_RADIUS,
	PROBE_ROUGH,
	PROBE_SIZE,
	PROBE_STEP,
	planLightGrid,
	postActive,
	probeFaces,
	pulledTo,
	REFLECT_THROUGH,
	REFLECT_THROUGH_MOST,
	REFLECTION_CACHE,
	type Redrawn,
	type RenderSettings,
	type RenderStats,
	reflectionCell,
	renderDebug,
	SELECT_WIDTH,
	SKY_BLOCK,
	SKY_CELL,
	SKY_CELLS,
	SKY_COARSE_CELLS,
	SKY_COARSE_EDGE,
	SKY_COARSE_SIZE,
	SKY_COARSE_SLICES,
	SKY_COUNTS,
	SKY_GAIN,
	SKY_LAYERS,
	SKY_LEAK,
	SKY_LIGHT_REACH_FADE,
	SKY_MAP,
	SKY_NEAR,
	SKY_NEAR_LAYER,
	SKY_OPEN,
	SKY_REACH,
	SKY_SEEN_LEAST,
	SKY_SOFT,
	SKY_VIEWS,
	SOFT_AT,
	SOFT_MAP,
	type StudBox,
	SUN_CASCADES,
	SUN_GAIN,
	sceneFingerprint,
	sharesComposite,
	sharesView,
	skyBlock,
	sortedFrom,
	splitByMesh,
	surfaceTriangles,
	TEXTURE_FILTER,
	terrainBox,
	terrainBoxesOf,
	unionBox,
	type ViewQuality,
	type ViewRenderer,
	viewProjection,
} from "./view.js";
import {
	FOG_AT,
	WATER_FS_GLSL,
	WATER_VS_GLSL,
	WAVE_SIZE,
	WaterState,
	waveLevels,
} from "./water.js";
import { FOAM_SIDE } from "./waterFoam.js";
import { WATER_STYLE_FS_GLSL, waterStyleUniforms } from "./waterStyle.js";
import {
	WEATHER_FS_GLSL,
	WEATHER_VS_GLSL,
	weatherBlock,
	weatherCount,
	weatherCoverBlock,
	weatherCovers,
	weatherDrips,
	weatherFallLine,
	weatherFalls,
	weatherGlsl,
	weatherSplashes,
	weatherUnderDrawn,
} from "./weather.js";
import {
	type CoverView,
	coverView,
	ROOF_FS_GLSL,
	ROOF_UNDER_FS_GLSL,
	ROOF_VS_GLSL,
	type RoofView,
	roofPeel,
	roofView,
} from "./weatherRoof.js";

/**
 * A bit of the main program's FEATURES that no Rendering panel switch has:
 * whether the light grid is read (see WebGl2View.mainFor).
 */
const LIT_GRID = 1 << 28;
/** The coarse cells' texture unit, past every other: see SKY_COARSE_SIZE. */
const COARSE_UNIT = 28;
/** Terrain's Clouds' noise and their layer, read by the layer's program and the sky's. */
const CLOUD_NOISE_UNIT = 30;
const CLOUD_LAYER_UNIT = 31;
/** The cells-worth-filling mask's unit, while a fill reads it: see cellSpans. */
const MASK_UNIT = 29;
/**
 * A WaterEffect's foam field's unit (waterStyle.ts): the images' own, used by
 * no program the water's draw is between; its texture there before is bound
 * again after.
 */
const WATER_FIELD_UNIT = 2;
/** The most errors a view keeps: see WebGl2View.gpuErrors. */
const GPU_ERRORS = 8;

/** A WebGL enum's name, for an error said: one of those it gives, or its number. */
function glName(gl: WebGL2RenderingContext, value: number): string {
	for (const name of [
		"INVALID_ENUM",
		"INVALID_VALUE",
		"INVALID_OPERATION",
		"INVALID_FRAMEBUFFER_OPERATION",
		"OUT_OF_MEMORY",
		"CONTEXT_LOST_WEBGL",
		"FRAMEBUFFER_INCOMPLETE_ATTACHMENT",
		"FRAMEBUFFER_INCOMPLETE_MISSING_ATTACHMENT",
		"FRAMEBUFFER_INCOMPLETE_DIMENSIONS",
		"FRAMEBUFFER_UNSUPPORTED",
		"FRAMEBUFFER_INCOMPLETE_MULTISAMPLE",
	] as const)
		if ((gl as unknown as Record<string, number>)[name] === value) return name;
	return `0x${value.toString(16)}`;
}

// The display curve, as WebGpuView's aces and display.
const DISPLAY = `vec3 aces(vec3 colour) {
	vec3 a = colour * (colour + 0.0245786) - 0.000090537;
	vec3 b = colour * (0.983729 * colour + 0.4329510) + 0.238081;
	return clamp(a / b, 0.0, 1.0);
}
vec3 display(vec3 c) { vec3 t = aces(c * L[3].w); return pow(t, vec3(1.0 / 2.2)); }`;
// What see-through Glass multiplies the light behind it by, and that on the
// display scale, as WebGpuView's glassLets and glassTint.
const GLASS_LETS = `vec3 glassLets(vec3 colour, float alpha) {
	return 1.0 - (1.0 - pow(max(colour, vec3(0.0)), vec3(${(GLASS_TINT / 2.2).toFixed(4)}))) * min(2.0 * alpha, 1.0);
}
vec3 glassTint(vec3 lets) {
	return pow(aces(lets * ${GLASS_BEHIND[1].toFixed(3)}), vec3(1.0 / 2.2)) * ${(1 / GLASS_BEHIND_SHOWN[1]).toFixed(4)};
}`;
const COMMON = `
uniform vec4 L[11];${SUN_BACK_GLSL}${SKY_TILT_GLSL}
// The Rendering panel: its view (RENDER_MODE_CODE), its switches' bits
// (renderFeatures.ts), whether the heatmaps are linear, and the view drawn
// over it: see renderDebug.
uniform vec4 R;
// Whether a switch is on, as WebGpuView's has: its bit in R.y, and in
// FEATURES, the program's own define where it is built for one set of
// switches (see WebGl2View.mainFor). Then what is off is known when it
// compiles and its code is left out, which on a tablet's GPU costs even when
// its branches are not taken. Every bit otherwise.
#ifndef FEATURES
#define FEATURES 0x7fffffff
#endif
bool has(int bit) { return (FEATURES & bit) != 0 && (int(R.y + 0.5) & bit) != 0; }
// As WebGpuView's sunLight.
vec3 sunLight(vec3 dir) {
	float a = dot(dir, L[0].xyz);
	float disc = smoothstep(L[1].w - 0.00002, L[1].w + 0.00008, a);
	float glow = pow(max(a, 0.0), 48.0) * (0.18 + L[5].w * 0.6) + pow(max(a, 0.0), 6.0) * 0.06;
	return L[1].rgb * (disc * 4.0 + glow);
}
vec3 sky(vec3 dir) {
	vec3 c = dir.y >= 0.0 ? mix(L[3].rgb, L[4].rgb, clamp(1.0 - dir.y / 0.14, 0.0, 1.0)) : mix(L[4].rgb, L[5].rgb, min(1.0, -dir.y * 5.0));
	// The sun made here, unless the Sky has a sun image of its own.
	return c + (L[6].w > 0.0 ? vec3(0.0) : sunLight(dir));
}
// Stephen Hill's fit of the ACES curve, as BakingLab (MIT) has it.
${DISPLAY}
// Atmosphere's haze the same at every height, as WebGpuView's air.
vec3 air(vec3 c, float d, float y) {
	if (L[8].z > 0.5) return mix(c, L[9].rgb, clamp((d - L[8].x) / max(L[8].y - L[8].x, 1.0), 0.0, 1.0));
	return mix(c, L[10].rgb, 1.0 - exp(-d * L[4].w));
}
// The Atmosphere's haze over Neon and Glass, as WebGpuView's hazy, curve and neonAir.
bool hazy() { return L[8].z <= 0.5 && L[4].w > 0.0; }
vec3 curve(vec3 x) {
	return clamp((x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081), 0.0, 1.0);
}
vec3 neonAir(vec3 shown, vec3 colour, float alpha, float d) {
	float left = exp(-d * L[4].w);
	vec3 light = ${NEON_LIGHT} * colour * colour * exp(-${NEON_LIGHT_FADE.toFixed(1)} * (1.0 - alpha));
	return max(curve(light * left) + (shown - curve(light)) * left * left, 0.0);
}
`;
// A material's pattern, as WebGpuView's \`pattern\` draws it.
const PATTERNS = `
// Neon as measured from Studio's captures, as WebGpuView's neonLevel and neonAlpha.
vec3 neonLevel(vec3 colour, float alpha) {
	float t = 1.0 - alpha;
	return 2.74 * pow(colour, vec3(1.0 / 2.2)) * (1.0 - 0.2 * t * sqrt(t)) - 0.545;
}
float neonAlpha(float alpha) {
	float t = 1.0 - alpha;
	return pow(1.0 - t * t, 0.75);
}
// Roswaal's own hash, as WebGpuView's \`mixBits\`: see \`scripts/find-hash.mjs\`.
uint mixBits(uint v) {
	uint x = v;
	x ^= x >> 18u;
	x *= 0xe71d6283u;
	x ^= x >> 15u;
	x *= 0x1f04730du;
	x ^= x >> 18u;
	return x;
}
float toUnit(uint h) { return float(h >> 8u) / 16777216.0; }
uint cellBits(vec2 p) { uvec2 q = uvec2(ivec2(p)); return mixBits(q.x ^ mixBits(q.y)); }
float hash1(vec2 p) { return toUnit(cellBits(p)); }
vec2 hash2(vec2 p) { uint h = cellBits(p); return vec2(toUnit(h), toUnit(mixBits(h))); }
float noise2(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 w = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), w.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), w.x), w.y);
}
vec2 cells(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	float d1 = 8.0;
	float d2 = 8.0;
	float id = 0.0;
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 g = vec2(float(x), float(y));
			vec2 r = g + hash2(i + g) - f;
			float d = dot(r, r);
			if (d < d1) { d2 = d1; d1 = d; id = hash1(i + g); } else if (d < d2) { d2 = d; }
		}
	}
	return vec2(sqrt(d2) - sqrt(d1), id);
}
float edgeOf(float v) { return min(fract(v), 1.0 - fract(v)); }
vec3 pattern(int kind, vec2 uv, float size) {
	switch (kind) {
		case 1: {
			float g = noise2(uv * vec2(0.5, 4.0) / size);
			float s = sin(uv.y * 10.0 / size + g * 7.0) * 0.5 + 0.5;
			return vec3(0.86 + 0.24 * s, 1.0, 0.0);
		}
		case 2: {
			float row = floor(uv.y);
			float x = uv.x + hash1(vec2(row, 7.0)) * 4.0;
			float line = 1.0 - smoothstep(0.02, 0.05, min(edgeOf(uv.y), edgeOf(x / 4.0) * 4.0));
			float g = noise2(vec2(x * 0.5, uv.y * 4.0) / size);
			float s = sin(uv.y * 14.0 + g * 6.0) * 0.5 + 0.5;
			float tint = 0.9 + 0.18 * hash1(vec2(row, floor(x / 4.0)));
			return vec3(tint * (0.88 + 0.16 * s) * (1.0 - 0.5 * line), 1.0 - line, 0.0);
		}
		case 3: {
			float row = floor(uv.y);
			float x = uv.x / 2.0 + 0.5 * (row - 2.0 * floor(row / 2.0));
			float mortar = 1.0 - smoothstep(0.05, 0.09, min(edgeOf(x) * 2.0, edgeOf(uv.y)));
			float tint = 0.86 + 0.24 * hash1(vec2(floor(x), row));
			return vec3(mix(tint, 1.3, mortar), 1.0 - 0.7 * mortar, 0.0);
		}
		case 4:
		case 5: {
			vec2 c = cells(uv * (kind == 5 ? 2.6 : 0.9) / size);
			float edge = 1.0 - smoothstep(0.03, 0.14, c.x);
			return vec3((0.82 + 0.3 * c.y) * (1.0 - 0.55 * edge), 1.0 - edge, 0.0);
		}
		case 6: {
			vec2 r = vec2(uv.x + uv.y, uv.x - uv.y) * 1.2;
			vec2 q = abs(fract(r) - 0.5);
			float bump = 1.0 - smoothstep(0.12, 0.18, q.x * 0.45 + q.y);
			return vec3(0.9 + 0.22 * bump, 1.0 + 0.8 * bump, 0.0);
		}
		case 7: {
			vec2 t = uv / 2.0;
			float grout = 1.0 - smoothstep(0.03, 0.06, min(edgeOf(t.x), edgeOf(t.y)) * 2.0);
			float tint = 0.94 + 0.1 * hash1(floor(t));
			return vec3(mix(tint, 0.68, grout), 1.0 - grout, 0.0);
		}
		case 8: {
			float row = floor(uv.y * 1.5);
			float x = uv.x + 0.5 * (row - 2.0 * floor(row / 2.0));
			float line = 1.0 - smoothstep(0.02, 0.05, edgeOf(x));
			float tint = 0.92 + 0.12 * hash1(vec2(floor(x), row));
			return vec3((0.72 + 0.34 * fract(uv.y * 1.5)) * tint * (1.0 - 0.35 * line), 1.0, 0.0);
		}
		case 9: {
			float w = sin(uv.x * 30.0 / size) * sin(uv.y * 30.0 / size);
			return vec3(0.93 + 0.1 * w, 1.0, 0.0);
		}
		case 10: {
			float n = noise2(uv * 4.0 / size) * 0.5 + hash1(floor(uv * 20.0 / size)) * 0.5;
			return vec3(0.86 + 0.26 * n, 1.0, 0.0);
		}
		case 11: {
			float n = noise2(uv * 0.7 / size) * 0.6 + noise2(uv * 3.0 / size) * 0.4;
			return vec3(0.78 + 0.4 * n, 1.0, 0.0);
		}
		case 12: {
			float n = noise2(uv * 0.6 / size);
			float s = hash1(floor(uv * 28.0 / size));
			return vec3((0.82 + 0.26 * n) * (0.86 + 0.26 * s), 1.0, 0.0);
		}
		case 13: {
			float n = noise2(uv * 1.1 / size) * 0.7 + noise2(uv * 5.0 / size) * 0.3;
			float b = smoothstep(0.42, 0.62, n);
			return vec3(1.0 - 0.32 * b, 1.0 - 0.6 * b, 0.0);
		}
		case 14: {
			vec2 c = cells(uv * 0.8 / size);
			float crack = 1.0 - smoothstep(0.02, 0.08, c.x);
			return vec3((0.4 + 0.25 * c.y) * (1.0 - crack), 1.0 - crack, crack);
		}
		case 15: {
			float n = noise2(uv * 0.5 / size) * 3.0 + noise2(uv * 2.0 / size);
			float vein = 1.0 - smoothstep(0.0, 0.1, abs(sin((uv.x + uv.y) * 0.7 + n * 2.0)));
			return vec3(1.0 - 0.35 * vein, 1.0, 0.0);
		}
	}
	return vec3(1.0, 1.0, 0.0);
}
vec2 faceUv(vec3 local, vec3 ln) {
	vec3 a = abs(ln);
	if (a.y >= a.x && a.y >= a.z) return local.xz;
	if (a.x >= a.z) return local.zy;
	return local.xy;
}
#ifdef TERRAIN
${UNTILE_GLSL}
// Terrain's texture from three sides, each looked up only where it shows:
// as WebGpuView's terrainLook. Gradients given, the branches not uniform.
vec4 terrainLook(vec3 p, vec3 n, float studs, float layer, vec3 dpx, vec3 dpy, bool vary) {
	// On a sharp spur, the triangle's own face picks the side.
	vec3 f = cross(dpx, dpy);
	vec3 face = f / max(length(f), 1e-20);
	float near = dot(face, n);
	vec3 w = mix(face * sign(near), n, max(smoothstep(0.75, 0.92, abs(near)), step(length(f), 1e-20)));
	w = w * w;
	w = w * w;
	w /= w.x + w.y + w.z;
	w = mix(vec3(0.0), w, step(vec3(0.03), w));
	vec3 q = p / studs;
	vec3 dx = dpx / studs;
	vec3 dy = dpy / studs;
	vec4 c = vec4(0.0);
	if (w.y > 0.0) c += w.y * sideLook(q.xz, dx.xz, dy.xz, layer, vary, true);
	if (w.x > 0.0) c += w.x * sideLook(q.zy, dx.zy, dy.zy, layer, vary, false);
	if (w.z > 0.0) c += w.z * sideLook(q.xy, dx.xy, dy.xy, layer, vary, false);
	return c / max(w.x + w.y + w.z, 1e-4);
}
// A terrain look's colour (terrainScene.ts's packTerrainLook), in linear light.
vec3 terrainColour(uint k) {
	return pow(vec3(float((k >> 6u) & 63u), float((k >> 12u) & 63u), float((k >> 18u) & 63u)) / 63.0, vec3(2.2));
}
#endif
const vec3 LAVA = vec3(1.0, 0.1, 0.02);
const vec3 LAVA_HOT = vec3(1.0, 0.45, 0.1);
vec3 lavaLight(float m) { return mix(LAVA, LAVA_HOT, m * m) * m; }
`;
// A surface in its material, as WebGpuView's \`surface\` draws it.
// The place's depth from each sky direction, and the sun's last, as WebGpuView's skySees.
const SKY_VIS = `
// A shadow map's one level, read as it is. On Direct3D 11 (LEVEL_TAPS: see
// source) texture() is a gradient read, and ANGLE runs both ways of every
// branch round one: each pixel worked out the heatmaps' lights, the sun's
// shadow on faces turned from it and the far and near sky maps both, and threw
// them away. Gradients of nothing read the same texels, and branch.
#ifdef LEVEL_TAPS
#define shadowTap(map, at) textureGrad(map, at, vec2(0.0), vec2(0.0))
#else
#define shadowTap(map, at) texture(map, at)
#endif
uniform highp sampler2DArrayShadow skyMaps;
uniform mat4 skyViews[${SKY_LAYERS}];
uniform vec4 skyInfo;
// The near maps' texel and depth, and their box, as WebGpuView's SkyU.
uniform vec4 skyNear;
uniform vec4 skyNearAt;
float skySeesIn(int k, vec3 p, vec4 info);
float skySees(int k, vec3 p) { return skySeesIn(k, p, skyInfo); }
float skySeesIn(int k, vec3 p, vec4 info) {
	vec4 c = skyViews[k] * vec4(p, 1.0);
	vec3 q = c.xyz * 0.5 + 0.5;
	if (any(lessThan(q.xy, vec2(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
	// Four taps SKY_SOFT studs apart, as WebGpuView's skySees.
	float a = float(k) * 0.785;
	float spread = clamp(${SKY_SOFT}.0 / max(info.x, 1e-3), 1.0, 6.0) * info.z;
	vec2 o = vec2(cos(a), sin(a)) * spread;
	vec2 h = vec2(-o.y, o.x) * 0.5;
	float depth = q.z - info.y * 0.25;
	float seen = 0.25 * (shadowTap(skyMaps, vec4(q.xy + o, float(k), depth)) + shadowTap(skyMaps, vec4(q.xy - o, float(k), depth)) + shadowTap(skyMaps, vec4(q.xy + h, float(k), depth)) + shadowTap(skyMaps, vec4(q.xy - h, float(k), depth)));
	// Only parts within SKY_REACH above the camera, as WebGpuView's skySeesIn.
	if (k == ${SKY_VIEWS}) return seen;
	float rise = (k == 0 || k == ${SKY_NEAR_LAYER}) ? 1.0 : 0.70711;
	float along = (L[6].y + ${SKY_REACH}.0 - p.y) / rise;
	if (along <= 0.0) return 1.0;
	float within = shadowTap(skyMaps, vec4(q.xy, float(k), q.z - along * info.y * 0.5));
	return clamp(seen + 1.0 - within, 0.0, 1.0);
}
// As skySeesIn with one tap, not four: Ambient lighting's Grid past the cells.
float skySeesOne(int k, vec3 p, vec4 info) {
	vec4 c = skyViews[k] * vec4(p, 1.0);
	vec3 q = c.xyz * 0.5 + 0.5;
	if (any(lessThan(q.xy, vec2(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
	float seen = shadowTap(skyMaps, vec4(q.xy, float(k), q.z - info.y * 0.25));
	if (k == ${SKY_VIEWS}) return seen;
	float rise = (k == 0 || k == ${SKY_NEAR_LAYER}) ? 1.0 : 0.70711;
	float along = (L[6].y + ${SKY_REACH}.0 - p.y) / rise;
	if (along <= 0.0) return 1.0;
	float within = shadowTap(skyMaps, vec4(q.xy, float(k), q.z - along * info.y * 0.5));
	return clamp(seen + 1.0 - within, 0.0, 1.0);
}
// The place's lights, as WebGpuView's partLights: five texels a light, a row
// each; and which reach a cell, LIGHT_TABLE_SIDE hashes a row, see lightGrid.
uniform highp sampler2D lightData;
uniform highp usampler2D lightTable;
uniform highp usampler2D lightIndex;
// The light grid's switches, as WebGpuView's GridU.info: x, the grid is
// read (see GRID_READ); y, Soft: light objects flat, partLights' too.
uniform vec4 gridInfo;
// Soft's fall over a light's Range, and a SpotLight's share under Soft, as
// WebGpuView's SOFT_FALL.
float softFall(float x) {
	return clamp(1.0 - 1.53 * (x - 0.5), 0.0, 1.0) * (1.0 - smoothstep(0.92, 1.0, x)) * 0.72;
}
float softSpot(float angle) {
	return (1.0 - cos(angle)) * 0.5;
}
// The angle off a light's axis, as WebGpuView's coneAngle: acos(c) by
// Abramowitz and Stegun 4.4.45, atan2 of the cross product's length for a
// cone of a few degrees or less, where acos near 1 is coarse.
float coneAngle(float c, vec3 way, vec3 axis, float cone) {
	if (cone < 0.05) return atan(length(cross(way, axis)), c);
	return sqrt(max(1.0 - c, 0.0)) * (1.5707288 + c * (-0.2121144 + c * (0.0742610 - 0.0187293 * c)));
}
uint lightCell(vec3 p) {
	ivec3 c = ivec3(floor(p / 16.0));
	uint h = (uint(c.x) * 73856093u) ^ (uint(c.y) * 19349663u) ^ (uint(c.z) * 83492791u);
	return h & ${LIGHT_TABLE - 1}u;
}
// Each light's highlight too, into shine, as WebGpuView's partLights.
vec3 partLights(vec3 p, vec3 n, vec3 v, float gloss, out vec3 shine) {
	uint h = lightCell(p);
	uvec2 b = texelFetch(lightTable, ivec2(int(h & ${LIGHT_TABLE_SIDE - 1}u), int(h >> ${Math.log2(LIGHT_TABLE_SIDE)}u)), 0).xy;
	vec3 sum = vec3(0.0);
	shine = vec3(0.0);
	uint count = min(b.y, 64u);
	for (uint j = 0u; j < count; j++) {
		uint idx = b.x + j;
		int i = int(texelFetch(lightIndex, ivec2(int(idx & 1023u), int(idx >> 10u)), 0).r);
		vec4 a = texelFetch(lightData, ivec2(0, i), 0);
		vec4 col = texelFetch(lightData, ivec2(1, i), 0);
		vec4 d = texelFetch(lightData, ivec2(2, i), 0);
		// Only the kinds switched on are here: see lightsOfKinds.
		vec3 at = a.xyz;
		if (col.w > 1.5) {
			// Only in front of its face, and within its Range of its plane, as
			// WebGpuView's partLights.
			float h = dot(p - a.xyz, d.xyz);
			if (h < 0.05 || h >= a.w) continue;
			vec3 u = texelFetch(lightData, ivec2(3, i), 0).xyz;
			vec3 v = texelFetch(lightData, ivec2(4, i), 0).xyz;
			vec3 off = p - a.xyz;
			at = a.xyz + u * clamp(dot(off, u) / max(dot(u, u), 1e-6), -1.0, 1.0) + v * clamp(dot(off, v) / max(dot(v, v), 1e-6), -1.0, 1.0);
		}
		vec3 to = at - p;
		float dist = length(to);
		if (dist >= a.w) continue;
		vec3 l = to / max(dist, 1e-4);
		// Soft (gridInfo.y): flat, a face lit whichever way it turns, as WebGpuView's.
		bool soft = gridInfo.y > 0.5;
		float k = soft ? softFall(dist / a.w) : max(dot(n, l), 0.0) * (1.0 - smoothstep(0.7, 1.0, dist / a.w));
		if (soft && col.w > 0.5 && col.w < 1.5) {
			k *= softSpot(d.w);
		} else if (col.w > 0.5) {
			float c = dot(-l, d.xyz);
			if (c <= 0.0) continue;
			// Outside its cone: nothing more worked out, as WebGpuView's.
			float cone = max(d.w, 1e-3);
			float angle = coneAngle(c, -l, d.xyz, d.w);
			if (angle >= cone) continue;
			k *= 1.0 - smoothstep(0.0, 1.0, angle / cone);
		}
		sum += col.rgb * k;
		if (!soft && has(${FEATURE_BIT.lightHighlights})) shine += col.rgb * k * pow(max(dot(n, normalize(l + v)), 0.0), gloss);
	}
	shine *= 1.25;
	return sum * 1.25;
}
// The Rendering panel's heatmaps, as WebGpuView's lightWork: the lights p is
// tested against, those that reach it, and those weighed by how strongly.
vec3 lightWork(vec3 p, vec3 n) {
	uint h = lightCell(p);
	uvec2 b = texelFetch(lightTable, ivec2(int(h & ${LIGHT_TABLE_SIDE - 1}u), int(h >> ${Math.log2(LIGHT_TABLE_SIDE)}u)), 0).xy;
	uint count = min(b.y, 64u);
	float reached = 0.0;
	float weight = 0.0;
	for (uint j = 0u; j < count; j++) {
		uint idx = b.x + j;
		int i = int(texelFetch(lightIndex, ivec2(int(idx & 1023u), int(idx >> 10u)), 0).r);
		vec4 a = texelFetch(lightData, ivec2(0, i), 0);
		vec4 col = texelFetch(lightData, ivec2(1, i), 0);
		vec4 d = texelFetch(lightData, ivec2(2, i), 0);
		vec3 at = a.xyz;
		if (col.w > 1.5) {
			float h = dot(p - a.xyz, d.xyz);
			if (h < 0.05 || h >= a.w) continue;
			vec3 su = texelFetch(lightData, ivec2(3, i), 0).xyz;
			vec3 sv = texelFetch(lightData, ivec2(4, i), 0).xyz;
			vec3 off = p - a.xyz;
			at = a.xyz + su * clamp(dot(off, su) / max(dot(su, su), 1e-6), -1.0, 1.0) + sv * clamp(dot(off, sv) / max(dot(sv, sv), 1e-6), -1.0, 1.0);
		}
		vec3 to = at - p;
		float dist = length(to);
		if (dist >= a.w || dot(n, to) <= 0.0) continue;
		float k = 1.0 - smoothstep(0.7, 1.0, dist / a.w);
		if (col.w > 0.5) {
			float c = dot(-to / max(dist, 1e-4), d.xyz);
			if (c <= cos(d.w)) continue;
			k *= 1.0 - smoothstep(0.0, 1.0, coneAngle(c, -to / max(dist, 1e-4), d.xyz, d.w) / max(d.w, 1e-3));
		}
		reached += 1.0;
		weight += k;
	}
	return vec3(float(count), reached, weight);
}
// The lights tested at p, blended between the eight nearest cells, as WebGpuView's testedSmooth.
float testedSmooth(vec3 p) {
	vec3 q = p / 16.0 - 0.5;
	vec3 c = floor(q);
	vec3 f = q - c;
	float sum = 0.0;
	for (int k = 0; k < 8; k++) {
		vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
		float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * mix(1.0 - f.z, f.z, o.z);
		uint h = lightCell((c + o + 0.5) * 16.0);
		sum += w * float(min(texelFetch(lightTable, ivec2(int(h & ${LIGHT_TABLE_SIDE - 1}u), int(h >> ${Math.log2(LIGHT_TABLE_SIDE)}u)), 0).y, 64u));
	}
	return sum;
}
// cheap: Ambient lighting's Grid, four directions a tap each (see FEATURE_BIT.skyGrid).
float skyVisibilityMapsAt(vec3 p, vec3 n, bool cheap) {
	if (skyInfo.w < 0.5 || !has(${FEATURE_BIT.skyShadows})) return 1.0;
	int step = cheap ? 2 : 1;
	float around = cheap ? ${((SKY_COUNTS.round * 7) / 3).toFixed(4)} : ${SKY_COUNTS.round};
	// The near maps near the camera, as WebGpuView's skyVisibility.
	float edge = 2.0;
	if (skyNear.w > 0.5 && has(${FEATURE_BIT.nearSky})) {
		vec3 off = abs(p - skyNearAt.xyz);
		edge = max(off.x, max(off.y, off.z)) / skyNearAt.w;
	}
	float near = 0.0;
	if (edge < 1.0) {
		vec3 qn = p + n * skyNear.x * 1.5;
		for (int k = 0; k < 8; k += step)
			near += (k == 0 ? ${SKY_COUNTS.up} : around) * (cheap ? skySeesOne(${SKY_NEAR_LAYER} + k, qn, skyNear) : skySeesIn(${SKY_NEAR_LAYER} + k, qn, skyNear));
		near = min(near, 1.0);
		if (edge < 0.75) return near;
	}
	vec3 q = p + n * skyInfo.x * 1.5;
	float seen = 0.0;
	for (int k = 0; k < 8; k += step) seen += (k == 0 ? ${SKY_COUNTS.up} : around) * (cheap ? skySeesOne(k, q, skyInfo) : skySees(k, q));
	seen = min(seen, 1.0);
	if (edge >= 1.0) return seen;
	return mix(near, seen, smoothstep(0.75, 1.0, edge));
}
// Every direction, every tap: the lighting cells are filled from this.
float skyVisibilityMaps(vec3 p, vec3 n) { return skyVisibilityMapsAt(p, n, false); }
// Ambient lighting's Grid past the lighting cells: the coarse cells (see
// SKY_COARSE_SIZE), easing to the maps a tap each at their edge; w, they are filled.
uniform highp sampler3D skyCoarse;
uniform vec4 skyCoarseAt;
// The maps are called from one place alone: each call is inlined whole, and
// skyVisibility reached them through ten, most of what made the main program
// take a tablet's WebGL2 many seconds to build (2 Dec 2026). coarse: the
// coarse cells are read at all (Thin walls block sky off, the maps alone).
float skyFarAt(vec3 p, vec3 n, bool coarse) {
	float seen = 1.0;
	float k = 0.0;
	if (coarse && skyCoarseAt.w > 0.5) {
		vec3 uvw = (p + n * vec3(${SKY_COARSE_SIZE[0] / 2}.0, ${SKY_COARSE_SIZE[1] / 2}.0, ${SKY_COARSE_SIZE[2] / 2}.0) - skyCoarseAt.xyz) / vec3(${SKY_COARSE_CELLS[0] * SKY_COARSE_SIZE[0]}.0, ${SKY_COARSE_CELLS[1] * SKY_COARSE_SIZE[1]}.0, ${SKY_COARSE_CELLS[2] * SKY_COARSE_SIZE[2]}.0);
		if (all(greaterThanEqual(uvw, vec3(0.0))) && all(lessThanEqual(uvw, vec3(1.0)))) {
			seen = texture(skyCoarse, vec3(uvw.x, uvw.z, uvw.y)).r;
			// Eased to the maps over SKY_COARSE_BAND studs in from the sides, past the reach.
			vec3 e = min(uvw, vec3(1.0) - uvw) * vec3(${SKY_COARSE_EDGE});
			k = smoothstep(0.0, 1.0, min(e.x, min(e.y, e.z)));
		}
	}
	if (k >= 1.0) return seen;
	return mix(skyVisibilityMapsAt(p, n, true), seen, k);
}
// The lighting cells round the near maps' centre, as WebGpuView's skyVisibility reads them.
uniform highp sampler3D skyCells;
vec3 cellOrigin() { return skyNearAt.xyz - vec3(${(SKY_CELLS[0] * SKY_CELL) / 2}.0, ${(SKY_CELLS[1] * SKY_CELL) / 2}.0, ${(SKY_CELLS[2] * SKY_CELL) / 2}.0); }
// Sky light reach, studs from the eye (0, unlimited): as WebGpuView's skyVisibility.
uniform float skyReach;
float skyVisibility(vec3 p, vec3 n) {
	// Past the reach open sky, no lookup; eased over a band, as skyReachOpen.
	float open = 0.0;
	if (skyReach > 0.0) {
		open = smoothstep(skyReach, skyReach * ${SKY_LIGHT_REACH_FADE}, length(p - L[6].xyz));
		if (open >= 1.0) return 1.0;
	}
	// Fixed when the program is built for its switches (mainFor), so Grid's
	// program holds none of Realtime's taps: carried and never run, they cost
	// an iPad's WebGL2 about 8 ms a frame at Native (26 Nov 2026). The program
	// for every switch asks each frame.
	bool cheap = FEATURES != 0x7fffffff ? (FEATURES & ${FEATURE_BIT.skyGrid}) != 0 : has(${FEATURE_BIT.skyGrid});
	// Thin walls block sky: the maps, a tap each in Grid; the cells let it through.
	bool cells = has(${FEATURE_BIT.leak});
	float seen = 0.0;
	float k = 0.0;
	if (cells && skyNear.w > 0.5) {
		vec3 uvw = (p + n * ${SKY_CELL / 2}.0 - cellOrigin()) / vec3(${SKY_CELLS[0] * SKY_CELL}.0, ${SKY_CELLS[1] * SKY_CELL}.0, ${SKY_CELLS[2] * SKY_CELL}.0);
		if (all(greaterThanEqual(uvw, vec3(0.0))) && all(lessThanEqual(uvw, vec3(1.0)))) {
			seen = texture(skyCells, vec3(uvw.x, uvw.z, uvw.y)).r * ${SKY_LEAK.toFixed(3)};
			// As WebGpuView's: the cells' alone, easing to the maps at their edge,
			// which are read only where they show.
			float edge = min(min(uvw.x, 1.0 - uvw.x), min(min(uvw.y, 1.0 - uvw.y), min(uvw.z, 1.0 - uvw.z)));
			// Grid eases over a narrower band: the maps and the cells both read there.
			k = smoothstep(0.0, cheap ? 0.03 : 0.08, edge);
		}
	}
	if (k >= 1.0) return mix(seen, 1.0, open);
	// Past the cells, or with none: Grid's coarse cells (with the cells on) and
	// maps a tap each, or the maps whole; called once, see skyFarAt.
	return mix(mix(cheap ? skyFarAt(p, n, cells) : skyVisibilityMapsAt(p, n, false), seen, k), 1.0, open);
}
// The sun's shadow near the camera, as WebGpuView's cascadeSees.
uniform highp sampler2DArrayShadow sunMaps;
uniform mat4 cascViews[3];
uniform vec4 cascFar;
uniform vec4 cascTexel;
// The soft cascade past the sharp ones, as WebGpuView's: its matrix, then its
// reach, texel, blur (studs) and its map's share of the layer (SOFT_AT).
uniform mat4 cascSoftView;
uniform vec4 cascSoft;
// Where the sun's shadows start to fade out and where they are gone (0, they go on): see FADE_AT.
uniform vec4 cascFade;
const vec2 POISSON[8] = vec2[8](
	vec2(-0.840, -0.074), vec2(0.962, -0.195), vec2(-0.203, 0.621), vec2(0.185, -0.893),
	vec2(-0.326, -0.406), vec2(-0.696, 0.457), vec2(0.473, -0.480), vec2(0.519, 0.767));
float cascadeSees(int k, vec3 p, vec3 n) {
	// k 3: the soft cascade, its map a corner of the fourth layer.
	bool soft = k == 3;
	float texel = soft ? cascSoft.y : cascTexel[k];
	// As WebGpuView's cascadeSees: out along the normal by less where the sun
	// is square on, and blurred over a texel and a half at least.
	vec3 l = normalize(L[0].xyz);
	float slope = sqrt(max(1.0 - dot(n, l) * dot(n, l), 0.0));
	vec4 at = vec4(p + n * texel * (0.5 + slope), 1.0);
	vec4 c;
	if (soft) c = cascSoftView * at;
	else c = cascViews[k] * at;
	vec3 q = c.xyz * 0.5 + 0.5;
	if (soft) q.xy *= cascSoft.w;
	float r = max((soft ? cascSoft.z : cascFar.w) / texel, 1.5) / float(textureSize(sunMaps, 0).x);
	// As WebGpuView's: four taps, and the other four only at a shadow's soft edge.
	float seen = 0.0;
	for (int j = 0; j < 4; j++) seen += shadowTap(sunMaps, vec4(q.xy + POISSON[j] * r, float(k), q.z - 0.00005));
	if (seen < 0.001 || seen > 3.999) return seen / 4.0;
	for (int j = 4; j < 8; j++) seen += shadowTap(sunMaps, vec4(q.xy + POISSON[j] * r, float(k), q.z - 0.00005));
	return seen / 8.0;
}
float sunSeesAt(vec3 p, vec3 n, float d);
float sunSees(vec3 p, vec3 n) {
	if (skyInfo.w < 0.5 || cascTexel.w > 1.5) return 1.0;
	float d = length(p - L[6].xyz);
	// No sun shadow past Studio's own end, and a fade up to it, as WebGpuView's sunSees.
	if (cascFade.y > 0.0 && d >= cascFade.y) return 1.0;
	float seen = sunSeesAt(p, n, d);
	if (cascFade.y > 0.0) return mix(seen, 1.0, clamp((d - cascFade.x) / max(cascFade.y - cascFade.x, 0.001), 0.0, 1.0));
	return seen;
}
float sunSeesAt(vec3 p, vec3 n, float d) {
	if (cascTexel.w > 0.5) {
		// The cascade chosen first, then one call, as WebGpuView's: each call is
		// inlined whole. Past the sharp ones, the soft cascade where the level has one.
		int k = d < cascFar.x ? 0 : d < cascFar.y ? 1 : d < cascFar.z ? 2 : d < cascSoft.x ? 3 : -1;
		if (k >= 0) return cascadeSees(k, p, n);
	}
	if (!has(${FEATURE_BIT.farShadows})) return 1.0;
	vec3 q = p + n * skyInfo.x * 1.5;
	float s = skyInfo.x * 0.5;
	return 0.25 * (skySees(8, q + vec3(s, 0.0, s)) + skySees(8, q + vec3(-s, 0.0, s)) + skySees(8, q + vec3(s, 0.0, -s)) + skySees(8, q + vec3(-s, 0.0, -s)));
}
`;
const VS_DEPTH = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=2) in vec3 c0; layout(location=3) in vec3 c1; layout(location=4) in vec3 c2; layout(location=5) in vec3 p;
layout(location=8) in uint look;
uniform mat4 viewProj;
void main() {
	// A part with CastShadow off (NO_SHADOW) is left out, past the far plane.
	if ((look & 0x80000000u) != 0u) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
	gl_Position = viewProj * vec4(mat3(c0, c1, c2) * pos + p, 1.0);
}`;
const FS_DEPTH = `#version 300 es
precision highp float;
void main() {}`;
// The lights' light from the half-size pass (FEATURE_BIT.halfLamps), as
// WebGpuView's lampsAt reads it: the four nearest samples, weighted as
// bilinear filtering would, each only where it stands for this pixel, at its
// distance from the eye and facing within about 25 degrees of it (lampAgrees);
// where none does, as at an edge or a corner, worked out here. The passes
// that draw the half-size pass and the reflection cube work it out alone.
const LAMP_READ = `
#if !defined(LAMP_PASS) && !defined(REFL_PASS)
uniform highp sampler2D lampLight;
uniform highp sampler2D lampShine;
uniform highp sampler2D lampNormal;
// The pass's size over the frame's, across and down.
uniform vec2 lampScale;
bool lampAgrees(ivec2 p, float dist, float near, vec3 n) {
	if (abs(texelFetch(lampLight, p, 0).a - dist) >= near) return false;
	return dot(texelFetch(lampNormal, p, 0).xyz * 2.0 - 1.0, n) > 0.9;
}
#endif
vec3 lampsAt(vec3 world, vec3 n, vec3 v, float gloss, out vec3 shine) {
#if !defined(LAMP_PASS) && !defined(REFL_PASS)
	if (has(${FEATURE_BIT.halfLamps})) {
		ivec2 size = textureSize(lampLight, 0);
		vec2 at = gl_FragCoord.xy * lampScale - 0.5;
		ivec2 base = ivec2(floor(at));
		vec2 f = fract(at);
		float dist = length(L[6].xyz - world);
		float near = max(0.05, dist * 0.015);
		vec3 diffuse = vec3(0.0);
		vec3 spec = vec3(0.0);
		float total = 0.0;
		for (int k = 0; k < 4; k++) {
			ivec2 o = ivec2(k & 1, k >> 1);
			ivec2 p = clamp(base + o, ivec2(0), size - ivec2(1));
			if (lampAgrees(p, dist, near, n)) {
				float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y);
				diffuse += texelFetch(lampLight, p, 0).rgb * w;
				spec += texelFetch(lampShine, p, 0).rgb * w;
				total += w;
			}
		}
		if (total > 0.01) {
			shine = spec / total;
			return diffuse / total;
		}
	}
#endif
	return partLights(world, n, v, gloss, shine);
}
`;
const SURFACE = `
uniform vec4 M[${MATERIALS.length * 3}];
uniform mediump sampler2DArray looks;
// A Sky's six images, for reflections: 1 or more in reflSkyOn when it has
// them, 2 when Roblox's own sun is drawn over them. As WebGpuView's skyLight.
uniform mediump sampler2DArray reflSky; uniform float reflSkyOn;
vec3 reflSkyFace(vec3 d) {
	vec3 a = abs(d);
	if (a.x >= a.y && a.x >= a.z) return d.x > 0.0 ? vec3(d.z / a.x, -d.y / a.x, 3.0) : vec3(-d.z / a.x, -d.y / a.x, 4.0);
	if (a.z >= a.y) return d.z > 0.0 ? vec3(-d.x / a.z, -d.y / a.z, 0.0) : vec3(d.x / a.z, -d.y / a.z, 2.0);
	return d.y > 0.0 ? vec3(-d.z / a.y, -d.x / a.y, 5.0) : vec3(-d.z / a.y, d.x / a.y, 1.0);
}
vec3 skyLight(vec3 dir) {
	if (reflSkyOn < 0.5) return sky(dir);
	vec3 f = reflSkyFace(dir);
	vec3 c = textureLod(reflSky, vec3(f.xy * 0.5 + 0.5, f.z), 0.0).rgb;
	return pow(c, vec3(2.2)) * ${SKY_GAIN} + (reflSkyOn > 1.5 ? sunLight(dir) : vec3(0.0));
}
// Scene reflections' cube, read where the ray from p meets a sphere round the
// camera: see WebGpuView's sceneSees. Left out of the program that draws it.
#ifndef REFL_PASS
uniform highp samplerCube reflCube;
// Where the cube was drawn from: the camera's place then, or on the
// reflection grid, where the camera entered the cell.
uniform vec3 reflCentre;
#endif
vec4 sceneSees(vec3 p, vec3 dir, float lod) {
#ifdef REFL_PASS
	return vec4(0.0);
#else
	vec3 o = p - reflCentre;
	float radius = max(${PROBE_RADIUS}.0, length(o) + 50.0);
	float b = dot(o, dir);
	float t = -b + sqrt(max(b * b - dot(o, o) + radius * radius, 0.0));
	return textureLod(reflCube, o + dir * t, lod);
#endif
}
vec3 envSees(vec3 p, vec3 dir, float vis, float lod) {
	vec3 s = skyLight(dir) * max(vis, 0.05);
	if (!has(${FEATURE_BIT.sceneReflect})) return s;
	vec4 e = sceneSees(p, dir, lod);
	return s * (1.0 - e.a) + e.rgb;
}
${PATTERNS}
float hash3(vec3 p) { uvec3 q = uvec3(ivec3(p)); return toUnit(mixBits(q.x ^ mixBits(q.y ^ mixBits(q.z)))); }
float noise3(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	vec3 w = f * f * (3.0 - 2.0 * f);
	float x0 = mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), w.x), mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), w.x), w.y);
	float x1 = mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), w.x), mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), w.x), w.y);
	return mix(x0, x1, w.z);
}
// A material's tint of its part's Color, as WebGpuView's tintOf.
vec3 tintOf(uint bits) {
	float level = exp2(float((bits >> 1u) & 255u) / ${TINT_LEVEL.toFixed(1)} - ${TINT_LEAST.toFixed(1)});
	return level * vec3(exp2(float((bits >> 9u) & 127u) / ${TINT_HUE.toFixed(1)} - 1.0), 1.0, exp2(float((bits >> 16u) & 127u) / ${TINT_HUE.toFixed(1)} - 1.0));
}
// What see-through Glass multiplies the light behind it by, and what it shows
// over that, among the other see-through parts too (glassMix), as
// WebGpuView's glassLets and glassOver.
uniform float glassMix;
${GLASS_LETS}
vec4 glassOver(vec3 light, float took, vec3 colour, float alpha, float left) {
	vec3 lets = glassLets(colour, alpha);
	vec3 keep = lets * ((1.0 - took) * left / max(L[3].w, 1e-3));
	vec3 dark = display(light + keep * ${GLASS_BEHIND[0].toFixed(3)});
	vec3 bright = display(light + keep * ${GLASS_BEHIND[1].toFixed(3)});
	vec3 start = max(dark - (bright - dark) * ${(GLASS_BEHIND_SHOWN[0] / (GLASS_BEHIND_SHOWN[1] - GLASS_BEHIND_SHOWN[0])).toFixed(4)}, vec3(0.0));
	vec3 slope = (bright - start) * ${(1 / GLASS_BEHIND_SHOWN[1]).toFixed(4)};
	vec3 tint = glassMix > 0.5 ? vec3(1.0) : glassTint(lets);
	float through = clamp(dot(slope / max(tint, vec3(1e-3)), vec3(1.0 / 3.0)), 0.0, 1.0);
	vec3 shown = max(start + (slope - tint * through) * 0.5, vec3(0.0));
	if (glassMix < 0.5) return vec4(shown, 1.0 - through);
	float cover = clamp(max(1.0 - through, max(shown.r, max(shown.g, shown.b))), 1e-3, 1.0);
	return vec4(shown / cover, cover);
}
vec4 surface(vec3 colour, vec3 n, vec3 world, float alpha, uint look, vec3 local, vec3 ln) {
#ifdef TERRAIN
	// Terrain: its two strongest materials here, by how near each corner of a
	// triangle whose materials differ (ln holds the weights), the second
	// blended in below: as WebGpuView's terrainMix.
	uint mixRow2 = look & 255u;
	vec3 mixColour2 = colour;
	float mixW2 = 0.0;
	// A blade of terrain's grass, lit as a blade below; a plain one with no
	// texture, grain or pattern: as WebGpuView's surface.
	bool isBlade = (vBlend.x >> 24u) == 0u && (vBlend.y & ${BLADE_BIT}u) != 0u;
	bool plainBlade = isBlade && (vBlend.y & ${PLAIN_BIT}u) != 0u;
	if ((vBlend.x >> 24u) != 0u) {
		vec3 w = ln;
		uint k1 = vBlend.x & 0xffffffu;
		uint k2 = vBlend.y & 0xffffffu;
		int ia = 0;
		if (w.y > w.x) ia = 1;
		if (w.z > w[ia]) ia = 2;
		int ib = ia == 0 ? 1 : 0;
		int ic = 3 - ia - ib;
		if (w[ic] > w[ib]) ib = ic;
		uint ka = ia == 1 ? k1 : k2;
		uint kb = ib == 1 ? k1 : k2;
		if (ia != 0) {
			look = ka & 63u;
			colour = terrainColour(ka);
		}
		if (ib != 0) {
			mixRow2 = kb & 63u;
			mixColour2 = terrainColour(kb);
		}
		mixW2 = w[ib] / max(w[ia] + w[ib], 1e-4);
	}
	// Its own normal for its textures' sides.
	ln = n;
	vec3 dwx = dFdx(world);
	vec3 dwy = dFdy(world);
#endif
	int row = int(look & 255u);
	float shine = float((look >> 8u) & 255u) / 255.0;
	vec4 a = M[row * 3];
	vec4 b = M[row * 3 + 1];
	vec4 tex = M[row * 3 + 2];
	vec3 toEye = L[6].xyz - world;
	float d = length(toEye);
	vec3 v = toEye / max(d, 1e-4);
	vec3 albedo = colour;
	float grain = 0.0;
#ifdef TERRAIN
	bool plainHere = plainBlade;
	bool bladeHere = isBlade;
#else
	bool plainHere = false;
	bool bladeHere = false;
#endif
	if (a.w > 0.0 && has(${FEATURE_BIT.grain}) && !plainHere) {
		float g = noise3(local / b.x) * 0.65 + noise3(local / b.x * 3.1) * 0.35;
		grain = (g - 0.5) * 2.0;
		albedo *= 1.0 + a.w * (g - 0.5) * 2.0;
	}
	// A texture once its layer has loaded; the material's own pattern until then.
	vec2 uv = faceUv(local, ln);
	int layer = int(b.w) - 1;
#ifdef TERRAIN
	vec4 lk = vec4(0.5);
	if (!plainHere) lk = terrainLook(local, ln, tex.x, float(max(layer, 0)), dwx, dwy, untiled(int(b.z)));
#else
	vec4 lk = texture(looks, vec3(uv / tex.x, float(max(layer, 0))));
#endif
	// The pattern only where something reads it, as WebGPU's: its x and y for
	// grain, its z for CrackedLava's light, which only CrackedLava's (14) gives.
	// Every pixel worked out its material's pattern, whatever the switches.
	bool textured = layer >= 0 && has(${FEATURE_BIT.textures}) && !plainHere;
	vec3 pat = vec3(1.0, 1.0, 0.0);
	if ((has(${FEATURE_BIT.grain}) || (has(${FEATURE_BIT.lava}) && int(b.z) == 14)) && !textured && !plainHere) {
		pat = pattern(int(b.z), uv, b.x);
		if (!has(${FEATURE_BIT.grain})) pat = vec3(1.0, 1.0, pat.z);
	}
	// The texture's glow and the material's tint, packed: see tintOf.
	uint tintBits = uint(tex.z + 0.5);
	if (textured) pat = vec3(max(mix(1.0, lk.r * 2.0, tex.y), 0.0), 1.0, float(tintBits & 1u) * lk.g);
	albedo *= tintOf(tintBits);
	// Without its texture's light and dark, for a metal's ambient, as WebGpuView's.
	vec3 plain = albedo;
	albedo *= pat.x;
#ifdef TERRAIN
	// Terrain's second material, where a triangle's differ, as WebGpuView's.
	if (mixW2 > 0.004) {
		int row2 = int(mixRow2);
		vec4 a2 = M[row2 * 3];
		vec4 b2 = M[row2 * 3 + 1];
		vec4 tex2 = M[row2 * 3 + 2];
		uint tint2 = uint(tex2.z + 0.5);
		int layer2 = int(b2.w) - 1;
		vec3 pat2 = vec3(1.0, 1.0, 0.0);
		if (layer2 >= 0 && has(${FEATURE_BIT.textures})) {
			vec4 lk2 = terrainLook(local, ln, tex2.x, float(layer2), dwx, dwy, untiled(int(b2.z)));
			pat2 = vec3(max(mix(1.0, lk2.r * 2.0, tex2.y), 0.0), 1.0, float(tint2 & 1u) * lk2.g);
		}
		vec3 other = mixColour2 * (1.0 + a2.w * grain) * tintOf(tint2) * pat2.x;
		albedo = mix(albedo, other, mixW2);
		pat.z = mix(pat.z, pat2.z, mixW2);
	}
#endif
	vec3 c;
	// Neon in the haze is faded its own way, by neonAir.
	bool faded = false;
	if (b.y > 0.5 && b.y < 1.5 && has(${FEATURE_BIT.neon})) {
		c = pow(clamp(neonLevel(albedo, alpha), 0.0, 1.0), vec3(2.2));
		if (hazy()) {
			c = neonAir(c, albedo, alpha, d);
			faded = true;
		}
		alpha = neonAlpha(alpha);
	} else if (b.y > 2.5) {
		float edge = 1.0 - abs(dot(n, v));
		float rim = edge * edge;
		c = albedo * (0.6 + rim * 2.5);
		alpha *= clamp(0.15 + rim * 0.85, 0.0, 1.0);
	} else if (has(${FEATURE_BIT.unlit})) {
		// No light at all: the colour and material as they are.
		c = albedo;
	} else {
		vec3 l = L[0].xyz;
		float ndl = max(dot(n, l), 0.0);
		// A grass blade lit by the side turned to the sun, and through it, as WebGpuView's.
		vec3 sunN = n;
		if (bladeHere) {
			float fl = dot(n, l);
			sunN = normalize((fl < 0.0 ? -n : n) + vec3(0.0, ${BLADE_UP.toFixed(2)}, 0.0));
			ndl = max(dot(sunN, l), 0.0) * (fl < 0.0 ? ${BLADE_THROUGH.toFixed(2)} : 1.0);
		}
		vec3 h = normalize(l + v);
		float spec = has(${FEATURE_BIT.highlights}) ? pow(max(dot(n, h), 0.0), a.y * (a.z > 0.5 ? ${METAL_SUN_GLOSS.toFixed(2)} : 1.0)) * a.x * pat.y : 0.0;
		// Glass's is sharp, with a long tail, as WebGpuView's.
		bool glass = b.y > 1.5;
		if (glass && has(${FEATURE_BIT.highlights})) {
			float nh = max(dot(n, h), 0.0);
			float off = 1.0 + (1.0 - nh * nh) * ${(1 / GLASS_SHINE[1]).toFixed(1)};
			spec = ${GLASS_SHINE[0].toFixed(2)} / (off * off) * pat.y;
		}
		// A metal's sun highlight, whatever its Reflectance, as WebGpuView's.
		if (a.z > 0.5) spec *= ${METAL_SUN_SHINE.toFixed(2)};
		// Ambient everywhere, OutdoorAmbient and the sky as far as the sky
		// reaches, and the sun where it does, as WebGpuView's surface; the
		// switches as it leaves them out.
		float vis = skyVisibility(world, n);
		// Turned from the sun, its light is nothing whatever the shadow: not looked up.
		float sunK = 0.0;
		if (ndl > 0.0) sunK = sunSees(world, sunN);
		vec3 lit = L[1].rgb * ndl * sunK;
		vec3 fill = (vec3(L[8].w, L[9].w, L[10].w) + L[2].rgb * max(vis, ${SKY_SEEN_LEAST})) * (0.9 + 0.1 * n.y) + skyTilt(n.y) * max(vis, ${SKY_SEEN_LEAST});
		if (ndl <= 0.0 && L[7].w > 0.0) fill += sunBack(-dot(n, l));
		vec3 lampShine = vec3(0.0);
		vec3 lamps = vec3(0.0);
		if (has(${FEATURE_BIT.pointLights} | ${FEATURE_BIT.spotLights} | ${FEATURE_BIT.surfaceLights})) {
			float lampGloss = a.y * (a.z > 0.5 ? ${METAL_LIGHT_GLOSS.toFixed(1)} : ${LIGHT_GLOSS.toFixed(1)});
			if ((FEATURES & ${LIT_GRID}) != 0 && gridInfo.x > 0.5) lamps = gridLamps(world, n, v, lampGloss, lampShine);
			else lamps = lampsAt(world, n, v, lampGloss, lampShine);
		}
		if (!has(${FEATURE_BIT.lightHighlights})) lampShine = vec3(0.0);
		// How much of a metal's light is a metal's, as WebGpuView's.
		float metalShare = max(a.z * 2.0 - 1.0, 0.0);
		// No sky sheen on a grass blade, as WebGpuView's.
		c = albedo * ((1.0 - metalShare * ${METAL_DIFFUSE_CUT.toFixed(2)}) * lit + (1.0 - metalShare * ${METAL_LAMP_CUT.toFixed(2)}) * lamps) + mix(albedo, plain, metalShare) * (1.0 - metalShare * ${METAL_FILL_CUT.toFixed(2)}) * fill + (bladeHere ? 0.0 : 1.0 - metalShare) * max(vis, ${SKY_SEEN_LEAST}) * L[7].rgb + mix(vec3(1.0), albedo, metalShare) * (spec * lit + lampShine * a.x * pat.y * 4.6 * tex.w);
		// See-through Glass's own light, premultiplied from here, as WebGpuView's.
		bool clearGlass = glass && alpha < 0.999;
		float body = max(2.0 * alpha - 1.0, 0.0);
		vec3 glint = vec3(0.0);
		if (clearGlass) {
			glint = spec * lit + lampShine * a.x * pat.y * 4.6 * tex.w;
			c = (c - glint) * pow(max(body, 1e-6), ${GLASS_LIT.toFixed(2)}) + glint;
		}
		if (has(${FEATURE_BIT.reflections})) {
			// As WebGpuView's: Reflectance as the material shows it (a metal mixes
			// in none), Glass's own by its angle, and what see-through parts let through.
			float mirror = a.z > 0.5 ? 0.0 : shine;
			if (glass) {
				float edge = 1.0 - abs(dot(n, v));
				float own = ${GLASS_MIRROR[0].toFixed(2)} + ${GLASS_MIRROR[1].toFixed(2)} * pow(max(edge, 1e-6), ${GLASS_MIRROR[2].toFixed(2)});
				if (clearGlass) {
					float seen = (own - ${GLASS_MIRROR[0].toFixed(2)}) * alpha * alpha;
					c -= (c - glint) * min(shine, 1.0);
					mirror = min(seen + mirror * body, 0.98);
					c /= max(1.0 - mirror, 0.02);
					alpha = 1.0 - (1.0 - body) * (1.0 - seen);
				} else mirror = own + (1.0 - own) * mirror;
			} else if (alpha < 0.999) {
				alpha *= 1.0 - ${REFLECT_THROUGH.toFixed(2)} * (1.0 - alpha) * min(mirror, ${REFLECT_THROUGH_MOST.toFixed(2)});
			}
			// Only what reflects reads what is round it: see the WebGPU shader.
			vec3 r = reflect(-v, n);
			// A metal shows what is round it, blurred, in its own colour.
			if (a.z > 0.5) c += envSees(world, r, vis, ${PROBE_ROUGH.toFixed(1)}) * albedo * a.x * metalShare * ${METAL_SEEN.toFixed(2)};
			if (mirror > 0.001) c = mix(c, envSees(world, r, vis, 0.0), mirror);
		} else if (clearGlass) alpha = body;
		if (has(${FEATURE_BIT.lava})) c += lavaLight(pat.z) * 2.2;
	}
	if (!faded) c = air(c, d, world.y);
	return vec4(c, alpha);
}
`;
const VS = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm;
layout(location=2) in vec3 c0; layout(location=3) in vec3 c1; layout(location=4) in vec3 c2; layout(location=5) in vec3 p;
layout(location=6) in vec4 colour; layout(location=7) in uint id; layout(location=8) in uint look;
uniform mat4 viewProj; uniform vec3 eye;
// Triangle density: the draw's triangles, or 0 in every other view; see drawDensity.
uniform float tris;
out vec3 vColour; out vec3 vWorld; out vec3 vNormal; flat out uint vId; out float vAlpha; flat out uint vLook; out vec3 vLocal; out vec3 vLNormal;
out float vDepthW;
#ifdef TERRAIN
// Terrain's blend words (terrainBlocks.ts's packBlock), as WebGpuView's vsTerrain reads them.
layout(location=9) in uvec2 blend;
flat out uvec2 vBlend;
#endif
${DENSITY_GLSL}
#ifndef LOG_DEPTH
// Invariant: the depth pre-pass and the lit pass must land on the very same depths.
invariant gl_Position;
#endif
#ifdef GLOW_PASS
// A Neon part thin on the screen, in the glow's source, as WebGpuView's
// vsGlow: its edges that lie across the screen and are thinner than thin.x
// of the source's pixels (thin.yz, its size) are widened to that, across the
// screen only, and it is dimmed by the area it gained (vK), so it gives off
// the light it did; it no longer flickers in and out as the camera moves.
// Only a part thin on the screen: a Neon panel is left as it is.
uniform vec4 M[${MATERIALS.length * 3}];
uniform vec3 thin;
flat out float vK;
// Its glow as thin as it is on the screen: see GLOW_THIN.
flat out float vFade;
vec3 screenPx(vec3 q) {
	vec4 c = viewProj * vec4(q, 1.0);
	return vec3(c.xy / max(c.w, 1e-6) * 0.5 * thin.yz, c.w);
}
float crossArea(vec2 a, vec2 b) { return abs(a.x * b.y - a.y * b.x); }
#endif
void main() {
	mat3 m = mat3(c0, c1, c2);
	vec3 s = vec3(length(c0), length(c1), length(c2));
	vNormal = normalize(m * (nrm / max(s * s, vec3(1e-6))));
	vec3 origin = p;
#ifdef GLOW_PASS
	vK = 1.0;
	vFade = 1.0;
	float shadeKind = M[int(look & 255u) * 3 + 1].y;
	if (shadeKind > 0.5 && shadeKind < 1.5 && thin.x > 0.0) {
		vec3 o0 = screenPx(p);
		vec3 e0 = screenPx(p + c0);
		vec3 e1 = screenPx(p + c1);
		vec3 e2 = screenPx(p + c2);
		if (o0.z > 0.1 && e0.z > 0.1 && e1.z > 0.1 && e2.z > 0.1) {
			vec2 a0 = e0.xy - o0.xy;
			vec2 a1 = e1.xy - o0.xy;
			vec2 a2 = e2.xy - o0.xy;
			vec3 len = vec3(length(a0), length(a1), length(a2));
			float area = crossArea(a0, a1) + crossArea(a1, a2) + crossArea(a2, a0);
			float longest = max(len.x, max(len.y, len.z));
			if (longest > 0.0) vFade = smoothstep(${GLOW_THIN[0]}, ${GLOW_THIN[1]}, area / longest);
			// How long each edge would be across the screen, were it square to the eye.
			vec3 away = normalize(eye - p);
			vec3 along = vec3(dot(c0, away) / max(s.x, 1e-6), dot(c1, away) / max(s.y, 1e-6), dot(c2, away) / max(s.z, 1e-6));
			vec3 across = sqrt(max(vec3(1.0) - along * along, vec3(0.0)));
			if (longest > 0.0 && area / longest < thin.x) {
				bvec3 grows = bvec3(len.x < thin.x && across.x > 0.5, len.y < thin.x && across.y > 0.5, len.z < thin.x && across.z > 0.5);
				vec3 grow = mix(vec3(1.0), clamp(vec3(thin.x) / max(len, vec3(1e-3)), vec3(1.0), vec3(8.0)), vec3(grows));
				// Across the screen only, at its distance from the eye: a strip set
				// into a surface spreads beside it rather than coming out of it.
				vec3 flat0 = c0 - away * dot(c0, away);
				vec3 flat1 = c1 - away * dot(c1, away);
				vec3 flat2 = c2 - away * dot(c2, away);
				origin = p + pos.x * (grow.x - 1.0) * flat0 + pos.y * (grow.y - 1.0) * flat1 + pos.z * (grow.z - 1.0) * flat2;
				vec2 b0 = a0 * grow.x;
				vec2 b1 = a1 * grow.y;
				vec2 b2 = a2 * grow.z;
				float wide = crossArea(b0, b1) + crossArea(b1, b2) + crossArea(b2, b0);
				vK = clamp(area / max(wide, 1e-6), 0.0, 1.0);
			}
		}
	}
#endif
	vWorld = m * pos + origin;
	gl_Position = viewProj * vec4(vWorld, 1.0);
	vColour = pow(colour.rgb, vec3(2.2));
	// Triangle density's share, in the colour's red, as WebGpuView's vsDensity.
	if (tris > 0.5) vColour = vec3(densityShare(tris, s), 0.0, 0.0);
	vId = id;
	vAlpha = colour.a;
	vLook = look;
	vLocal = pos * s;
	vLNormal = nrm;
	// A terrain vertex: its normal, material and colour in its normal's slot,
	// as WebGpuView's shade reads them (terrainScene.ts's packTerrainLook).
	if (nrm.z < -1.5) {
		uint k = uint(-nrm.z - 1.5);
		vec3 tn = vec3(nrm.xy, 1.0 - abs(nrm.x) - abs(nrm.y));
		float t = max(-tn.z, 0.0);
		tn.x += tn.x >= 0.0 ? -t : t;
		tn.y += tn.y >= 0.0 ? -t : t;
		tn = normalize(tn);
		vNormal = tn;
		vLNormal = tn;
		vLook = k & 63u;
		// Not over triangle density's share.
		if (tris < 0.5) vColour = pow(vec3(float((k >> 6u) & 63u), float((k >> 12u) & 63u), float((k >> 18u) & 63u)) / 63.0, vec3(2.2));
		vLocal = vWorld;
#ifdef TERRAIN
		// A skirt's lower vertex lit as the surface above it, as WebGpuView's vsTerrain.
		uint skirt = blend.y >> 24u;
		if (skirt > 0u) {
			vWorld += vNormal * float(8u << ((skirt & 7u) - 1u)) * (1.0 - float(skirt >> 3u) / 32.0);
			vLocal = vWorld;
		}
		// Its corner of a triangle whose materials differ, as a weight, and the triangle's other looks.
		uint corner = blend.x >> 24u;
		vLNormal = vec3(corner == 0u || corner == 3u ? 1.0 : 0.0, corner == 1u ? 1.0 : 0.0, corner == 2u ? 1.0 : 0.0);
		vBlend = uvec2((blend.x & 0xffffffu) | (corner == 3u ? 0u : (1u << 24u)), blend.y);
		// A blade of terrain's grass, as WebGpuView's vsTerrain: its normal turned with its tuft.
		if (corner == 3u && (blend.y & ${BLADE_BIT}u) != 0u) vNormal = normalize(m * (tn / max(s * s, vec3(1e-6))));
#endif
	}
	vDepthW = 1.0 + gl_Position.w;
}`;
// Depth by the logarithm of distance, written by every pass that draws the
// place where the browser cannot reverse depth (no EXT_clip_control): WebGL2's
// depth buffer is 24 fixed bits, which the usual depth spends close to the
// camera, so two faces a thousandth of a stud apart fought a few hundred studs
// out. Spread evenly by distance, the same bits hold them apart across the
// place. Written depth turns off the early depth test, so where the browser
// can, depth is reversed into a float buffer instead, as WebGpuView's is, and
// the shaders write none: see WebGl2View's clipControl. Each program's source has
// LOG_DEPTH defined in the first case only.
const LOG_DEPTH = `
#ifdef LOG_DEPTH
in float vDepthW; uniform float logFar;
float logDepth() { return logFar < 0.0 ? gl_FragCoord.z : log2(max(vDepthW, 1e-6)) * logFar; }
#endif
`;
/** Occlusion's depth image: each solid part's distance from the eye, nearest kept. */
const FS_DIST = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 eye;
${LOG_DEPTH}
out vec4 o;
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	o = vec4(distance(vWorld, eye), 0.0, 0.0, 1.0);
}`;
/** A triangle over the whole target, for the depth image's reduction. */
const VS_FULL_CELLS = `#version 300 es
void main() {
	vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
/** Each cell the farthest of the distances over its pixels, as WebGpuView's fsFar. */
const FS_FAR_CELLS = `#version 300 es
precision highp float;
uniform highp sampler2D dist;
uniform vec4 size;
out vec4 o;
void main() {
	vec2 cell = floor(gl_FragCoord.xy);
	int x0 = int(floor(cell.x * size.x / size.z));
	int x1 = max(int(floor((cell.x + 1.0) * size.x / size.z)), x0 + 1);
	int y0 = int(floor(cell.y * size.y / size.w));
	int y1 = max(int(floor((cell.y + 1.0) * size.y / size.w)), y0 + 1);
	float far = 0.0;
	for (int y = y0; y < y1; y++) {
		for (int x = x0; x < x1; x++) far = max(far, texelFetch(dist, ivec2(x, y), 0).r);
	}
	o = vec4(far, 0.0, 0.0, 1.0);
}`;
// The light grid (Light object grid), as WebGpuView's: cascades round
// the camera, LIGHT_GRID_CELLS a side, x along s, z along t, y along r
// within the cascade's third, each cell where its place in the world falls.
// gridA holds the light arriving at a cell, alpha its luminance; gridB the
// luminance-weighted middle of where it comes from, from the cell's middle
// in cells, times that luminance. gridC: each cascade's lowest corner and
// its cell, in studs. Units 22 and 23: see WebGl2View.gridUnits.
const GRID_READ = `
uniform highp sampler3D gridA;
uniform highp sampler3D gridB;
uniform vec4 gridC[${LIGHT_GRID_CASCADES}];
// LIGHT_GRID_CELLS is a power of two: the mask wraps below zero too, without a division.
int gridWrap(int v) { return v & ${LIGHT_GRID_CELLS - 1}; }
// A cascade's light at p, as WebGpuView's gridLight: across, wrapped by the
// sampler; up and down, the two layers either side read at their middles
// and blended here, which a sampler cannot do within a third.
vec3 gridLight(int k, vec3 p, vec3 n, vec3 v, float gloss, out vec3 shine) {
	vec4 g = gridC[k];
	vec2 uv = p.xz / (g.w * ${LIGHT_GRID_CELLS}.0);
	float f = p.y / g.w - 0.5;
	float low = floor(f);
	float third = float(k) * ${LIGHT_GRID_CELLS}.0;
	float depth = ${LIGHT_GRID_CELLS}.0 * ${LIGHT_GRID_CASCADES}.0;
	float lo = (float(gridWrap(int(low))) + third + 0.5) / depth;
	float hi = (float(gridWrap(int(low) + 1)) + third + 0.5) / depth;
	float t = f - low;
	vec4 a = mix(textureLod(gridA, vec3(uv, lo), 0.0), textureLod(gridA, vec3(uv, hi), 0.0), t);
	shine = vec3(0.0);
	if (a.a <= 1e-5) return vec3(0.0);
	// Soft (gridInfo.y): flat, as Studio's, and no highlight; where it comes from is not read.
	if (gridInfo.y > 0.5) return a.rgb * 1.25;
	vec4 b = mix(textureLod(gridB, vec3(uv, lo), 0.0), textureLod(gridB, vec3(uv, hi), 0.0), t);
	vec3 to = g.w * b.xyz / a.a;
	vec3 l = to / max(length(to), 1e-3);
	vec3 lit = a.rgb * max(dot(n, l), 0.0);
	shine = lit * pow(max(dot(n, normalize(l + v)), 0.0), gloss) * 1.25;
	return lit * 1.25;
}
// The finest cascade p is a cell inside, eased into the next over two cells
// before its edge; past the coarsest, every light worked out here. Read half
// a cell out from the face, on its air side, as WebGpuView's gridLamps.
vec3 gridLamps(vec3 surface, vec3 n, vec3 v, float gloss, out vec3 shine) {
	vec3 p = surface + n * (gridC[0].w * 0.5);
	for (int k = 0; k < ${LIGHT_GRID_CASCADES}; k++) {
		vec4 g = gridC[k];
		float side = g.w * ${LIGHT_GRID_CELLS}.0 * 0.5;
		vec3 off = abs(p - (g.xyz + vec3(side)));
		float edge = side - max(off.x, max(off.y, off.z));
		if (edge <= g.w) continue;
		vec3 hereShine;
		vec3 here = gridLight(k, p, n, v, gloss, hereShine);
		float ease = clamp(1.0 - (edge - g.w) / (2.0 * g.w), 0.0, 1.0);
		// Not into a cascade hidden while it is filled again: see GRID_HIDDEN_AT.
		if (ease <= 0.0 || k + 1 >= ${LIGHT_GRID_CASCADES} || gridC[k + 1].x > ${GRID_HIDDEN_AT / 10}.0) {
			shine = hereShine;
			return here;
		}
		vec3 nextShine;
		vec3 next = gridLight(k + 1, p, n, v, gloss, nextShine);
		shine = mix(hereShine, nextShine, ease);
		return mix(here, next, ease);
	}
	return partLights(p, n, v, gloss, shine);
}
`;
// The light grid's cells, a layer of a region at a time, as WebGpuView's
// GRID_FILL: drawn n by n over the layer, x across and z up, each fragment
// the cell of the region that falls on its texel (the rest discarded).
// gSize: the cell in studs, the cascade, Soft, and the layer's cell up;
// gLo and gCount: the region's lowest cell and its cells along x, y and z,
// gLo.w the finest cascade's cell (see GRID_FILL's lift);
// gOcc: the occupancy window's lowest cell, and w whether to read it (the
// finest cascade alone): see occupancy.ts.
const FS_GRID = `#version 300 es
precision highp float;
precision highp int;
${COMMON}
${SKY_VIS}
uniform vec4 gSize;
uniform vec4 gLo;
uniform vec4 gCount;
uniform vec4 gOcc;
// The layer's cells to fill, a word a wrapped z and a bit a wrapped x
// (lightKeepLayers): the rest are given no light.
uniform highp uvec4 gKeep[${LIGHT_GRID_CELLS / 4}];
uniform highp sampler3D occ;
// Its coarse level, as WebGpuView's GRID_FILL's: see OccupancyCoarse.
uniform highp sampler3D occCoarse;
bool blockEmpty(ivec3 b) { return texelFetch(occCoarse, b & ivec3(${OCC_COARSE_SIZE - 1}), 0).r == 0.0; }
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;
int wrapBy(int v, int n) { return v - n * int(floor(float(v) / float(n))); }
// What parts fill of the cell at p, 0 to 1: wrapped round as the grid is,
// and nothing outside the window the GPU holds.
float filled(vec3 p) {
	ivec3 c = ivec3(floor(p / ${OCC_CELL}.0));
	ivec3 rel = c - ivec3(gOcc.xyz);
	if (any(lessThan(rel, ivec3(0))) || any(greaterThanEqual(rel, ivec3(${OCC_SIZE})))) return 0.0;
	// OCC_SIZE is a power of two: the mask wraps negative cells too.
	return texelFetch(occ, c & ivec3(${OCC_SIZE - 1}), 0).r;
}
void main() {
	ivec3 lo = ivec3(gLo.xyz);
	int cx = lo.x + wrapBy(int(gl_FragCoord.x) - lo.x, ${LIGHT_GRID_CELLS});
	int cz = lo.z + wrapBy(int(gl_FragCoord.y) - lo.z, ${LIGHT_GRID_CELLS});
	if (cx - lo.x >= int(gCount.x) || cz - lo.z >= int(gCount.z)) discard;
	float size = gSize.x;
	vec3 corner = vec3(float(cx), gSize.w, float(cz)) * size;
	float st = min(size, ${LIGHT_CELL}.0);
	int m = int(round(size / st));
	float r = st * 0.5;
	bool soft = gSize.z > 0.5;
	// A cell partly inside a part keeps the light of only the air round it;
	// one wholly inside, none, so none is worked out for it.
	float airK = 1.0;
	if (gOcc.w > 0.5) airK = 1.0 - filled(corner + vec3(size * 0.5));
	int sx = int(gl_FragCoord.x);
	int sz = int(gl_FragCoord.y);
	bool kept = ((gKeep[sz >> 2][sz & 3] >> uint(sx)) & 1u) != 0u;
	int samplesDone = (airK <= 0.0 || !kept) ? 0 : m * m * m;
	vec3 light = vec3(0.0);
	vec3 lightBehind = vec3(0.0);
	vec3 weighted = vec3(0.0);
	float weight = 0.0;
	for (int s = 0; s < samplesDone; s++) {
		vec3 p = corner + (vec3(float(s % m), float((s / m) % m), float(s / (m * m))) + 0.5) * st;
		uint h = lightCell(p);
		uvec2 b = texelFetch(lightTable, ivec2(int(h & ${LIGHT_TABLE_SIDE - 1}u), int(h >> ${Math.log2(LIGHT_TABLE_SIDE)}u)), 0).xy;
		uint count = min(b.y, 64u);
		for (uint j = 0u; j < count; j++) {
			uint idx = b.x + j;
			int i = int(texelFetch(lightIndex, ivec2(int(idx & 1023u), int(idx >> 10u)), 0).r);
			vec4 a = texelFetch(lightData, ivec2(0, i), 0);
			vec4 col = texelFetch(lightData, ivec2(1, i), 0);
			vec4 d = texelFetch(lightData, ivec2(2, i), 0);
			int kind = col.w > 1.5 ? ${FEATURE_BIT.surfaceLights} : col.w > 0.5 ? ${FEATURE_BIT.spotLights} : ${FEATURE_BIT.pointLights};
			if (!has(kind)) continue;
			vec3 at = a.xyz;
			// A SurfaceLight's light as the face turned to it that reads this
			// cell gets it, \`lift\` further out along its axis; behind its plane
			// within that, its light without direction: as WebGpuView's GRID_FILL.
			float lift = 0.0;
			bool behind = false;
			if (col.w > 1.5) {
				// Behind its face, or as far from its plane as its Range: none of
				// its light, as WebGpuView's GRID_FILL.
				float h = dot(p - a.xyz, d.xyz);
				lift = soft ? 0.0 : gLo.w * 0.5;
				if (h + lift < 0.0 || h - max(r - a.w, 0.0) >= a.w) continue;
				behind = h < 0.0;
				vec3 u = texelFetch(lightData, ivec2(3, i), 0).xyz;
				vec3 v = texelFetch(lightData, ivec2(4, i), 0).xyz;
				vec3 off = p - a.xyz;
				at = a.xyz + u * clamp(dot(off, u) / max(dot(u, u), 1e-6), -1.0, 1.0) + v * clamp(dot(off, v) / max(dot(v, v), 1e-6), -1.0, 1.0);
			}
			vec3 to = at - p;
			float dist = length(to);
			// A light smaller than the cube reaches its middle from anywhere in
			// it; a larger one falls off where it does.
			float reach = max(dist - max(r - a.w, 0.0), 0.0);
			if (reach >= a.w) continue;
			float k2 = soft ? softFall(reach / a.w) : 1.0 - smoothstep(0.7, 1.0, reach / a.w);
			if (soft && col.w > 0.5 && col.w < 1.5) {
				k2 *= softSpot(d.w);
			} else if (col.w > 0.5) {
				// From \`lift\` out along the axis: a SpotLight's is 0, from p.
				vec3 aim = to - d.xyz * lift;
				float along = length(aim);
				if (along > ${LIGHT_AT}) {
					vec3 l = aim / along;
					float c = dot(-l, d.xyz);
					if (c <= 0.0) continue;
					k2 *= 1.0 - smoothstep(0.0, 1.0, coneAngle(c, -l, d.xyz, d.w) / max(d.w, 1e-3));
				}
			}
			// A light smaller than the sample's cube: spread over it, its total kept.
			k2 *= min(1.0, 0.52 * pow(a.w / r, 3.0));
			// Too faint to show: not stepped to, nor added.
			if (max(col.r, max(col.g, col.b)) * k2 < 0.001) continue;
			// On the way to it, each cell lets through what parts leave of it.
			if (gOcc.w > 0.5 && k2 > 0.0) {
				vec3 dir = to / max(dist, 1e-4);
				int steps = min(int(dist / ${OCC_CELL}.0), ${OCC_STEPS});
				float through = 1.0;
				for (int q = 1; q < steps; q++) {
					vec3 at = p + dir * float(q) * ${OCC_CELL}.0;
					ivec3 block = ivec3(floor(at / ${OCC_CELL}.0)) >> 1;
					// Nothing in its block: on past the block's last step, none read.
					if (blockEmpty(block)) {
						while (q + 1 < steps && (ivec3(floor((p + dir * float(q + 1) * ${OCC_CELL}.0) / ${OCC_CELL}.0)) >> 1) == block) q++;
						continue;
					}
					through *= 1.0 - filled(at);
					if (through < 0.02) break;
				}
				k2 *= through;
			}
			vec3 lit = col.rgb * k2;
			float lum = dot(lit, vec3(0.2126, 0.7152, 0.0722));
			if (behind) {
				lightBehind += lit;
				continue;
			}
			light += lit;
			weighted += (at - d.xyz * lift) * lum;
			weight += lum;
		}
	}
	float samples = float(m * m * m);
	light = light / samples * airK + lightBehind / samples;
	float w = weight / samples * airK;
	vec3 middle = corner + vec3(size * 0.5);
	vec3 source = vec3(0.0);
	if (weight > 0.0) source = (weighted / weight - middle) / size * w;
	oA = vec4(light, w);
	oB = vec4(source, 0.0);
}`;
/** A slice of the lighting cells, as WebGpuView's vsCell. */
const VS_CELL = `#version 300 es
void main() {
	vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
}`;
/**
 * The lighting cells in two steps, as WebGpuView's fsCellOwn and
 * fsCellAround: each cell's own share of the sky, once, with a cell's border
 * round them; then each cell the average of its own and its 26 neighbours'.
 * A 27th of the samples of the maps of each cell sampling all 27 itself,
 * which took an iPad's WebGL2 85 ms each time the near maps moved (26 Nov 2026).
 * Texel (x, z, y) of the own cells holds cell (x - 1, y - 1, z - 1).
 */
const FS_CELL_OWN = `#version 300 es
precision highp float;
precision highp int;
${COMMON}
${SKY_VIS}
uniform float cellSlice;
// The cells worth filling (see cellSpans), where masked: the rest the open sky, the maps not read.
uniform highp sampler3D cellMask;
uniform float masked;
out vec4 o;
void main() {
	if (masked > 0.5 && texelFetch(cellMask, ivec3(int(gl_FragCoord.x), int(gl_FragCoord.y), int(cellSlice)), 0).r < 0.5) {
		o = vec4(1.0, 0.0, 0.0, 1.0);
		return;
	}
	vec3 cell = vec3(floor(gl_FragCoord.x) - 1.0, cellSlice - 1.0, floor(gl_FragCoord.y) - 1.0);
	vec3 p = cellOrigin() + (cell + 0.5) * ${SKY_CELL}.0;
	o = vec4(skyVisibilityMaps(p, vec3(0.0, 1.0, 0.0)), 0.0, 0.0, 1.0);
}`;
/** A coarse cell (see SKY_COARSE_SIZE): the share of the sky its middle sees, from every map and tap. */
const FS_COARSE = `#version 300 es
precision highp float;
precision highp int;
${COMMON}
${SKY_VIS}
uniform float cellSlice;
uniform highp sampler3D cellMask;
uniform float masked;
// The cells being filled, not those read: see SKY_COARSE_SLICES.
uniform vec4 skyCoarseFill;
out vec4 o;
void main() {
	if (masked > 0.5 && texelFetch(cellMask, ivec3(int(gl_FragCoord.x), int(gl_FragCoord.y), int(cellSlice)), 0).r < 0.5) {
		o = vec4(1.0, 0.0, 0.0, 1.0);
		return;
	}
	vec3 cell = vec3(floor(gl_FragCoord.x), cellSlice, floor(gl_FragCoord.y));
	vec3 p = skyCoarseFill.xyz + (cell + 0.5) * vec3(${SKY_COARSE_SIZE[0]}.0, ${SKY_COARSE_SIZE[1]}.0, ${SKY_COARSE_SIZE[2]}.0);
	o = vec4(skyVisibilityMaps(p, vec3(0.0, 1.0, 0.0)), 0.0, 0.0, 1.0);
}`;
const FS_CELL_AROUND = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler3D cellsOwn;
uniform float cellSlice;
out vec4 o;
void main() {
	ivec3 c = ivec3(int(gl_FragCoord.x), int(cellSlice), int(gl_FragCoord.y));
	float sum = 0.0;
	for (int dx = 0; dx <= 2; dx++)
		for (int dy = 0; dy <= 2; dy++)
			for (int dz = 0; dz <= 2; dz++) sum += texelFetch(cellsOwn, ivec3(c.x + dx, c.z + dz, c.y + dy), 0).r;
	o = vec4(sum / 27.0, 0.0, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vColour; in vec3 vWorld; in vec3 vNormal; flat in uint vId; in float vAlpha; flat in uint vLook; in vec3 vLocal; in vec3 vLNormal;
#ifdef TERRAIN
flat in uvec2 vBlend;
#endif
${COMMON}
${SKY_VIS}
${GRID_READ}
${LAMP_READ}
${SURFACE}
${LOG_DEPTH}
${VIEWS_GLSL}
#ifdef LAMP_PASS
// The half-size pass, as WebGpuView's fsLamps: each solid part's lights at
// half or a quarter of the frame's pixels, its distance from the eye, and the
// direction it faces, for lampsAt to read.
layout(location=0) out vec4 oLight;
layout(location=1) out vec4 oShine;
layout(location=2) out vec4 oFacing;
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	vec3 n = normalize(vNormal);
	vec3 faceN = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
	if (!has(${FEATURE_BIT.smooth})) n = dot(faceN, n) >= 0.0 ? faceN : -faceN;
	vec4 a = M[int(vLook & 255u) * 3];
	vec3 toEye = L[6].xyz - vWorld;
	float d = length(toEye);
	vec3 shine = vec3(0.0);
	vec3 light = vec3(0.0);
	if (has(${FEATURE_BIT.halfLamps})) light = partLights(vWorld, n, toEye / max(d, 1e-4), a.y * 2.0, shine);
	oLight = vec4(light, d);
	oShine = vec4(shine, 1.0);
	oFacing = vec4(n * 0.5 + 0.5, 1.0);
}
#else
out vec4 o;
${DENSITY_FS_GLSL}
float heat(vec3 n) {
	// Overdraw: one share for each surface drawn.
	if (R.w > 0.5 && R.w < 1.5) return ${1 / OVERDRAW_FULL};
	int row = int(vLook & 255u);
	vec4 a = M[row * 3];
	vec4 b = M[row * 3 + 1];
	bool linear = R.z > 0.5;
	if (R.x > 5.5) {
		vec3 lw = lightWork(vWorld, n);
		return (linear ? lw.z : lw.y) / ${LIGHTS_FULL}.0;
	}
	float cost = 2.0;
	if (a.w > 0.0) cost += 2.0;
	if (b.w > 0.5) cost += 1.0;
	if (b.y > 0.5 && b.y < 1.5) return cost / ${COST_FULL}.0;
	cost += 7.0;
	vec3 w = lightWork(vWorld, n);
	if (linear) return (cost + testedSmooth(vWorld) + w.z * 1.5) / ${COST_FULL}.0;
	return (cost + w.x + w.y * 1.5) / ${COST_FULL}.0;
}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	vec3 n = normalize(vNormal);
	// Smooth shading off: each triangle's own face, as WebGpuView's surface.
	vec3 faceN = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
	if (!has(${FEATURE_BIT.smooth})) n = dot(faceN, n) >= 0.0 ? faceN : -faceN;
	if (R.w > 1.5 && R.w < 2.5) o = densityOut(n);
	else if (R.x > 4.5) o = vec4(heat(n), 0.0, 0.0, 1.0);
	else {
		vec4 s = surface(vColour, n, vWorld, vAlpha, vLook, vLocal, vLNormal);
		// Neon past the display curve, each channel capped, as WebGpuView's fs draws it.
		float shade = M[int(vLook & 255u) * 3 + 1].y;
		o = vec4(shade > 0.5 && shade < 1.5 ? pow(min(s.rgb, vec3(1.0)), vec3(1.0 / 2.2)) : display(s.rgb), s.a);
		// See-through Glass over what its tint left, and the Atmosphere's haze
		// over Neon, as WebGpuView's fs.
		bool clearGlass = shade > 1.5 && shade < 2.5 && vAlpha < 0.999;
		if (clearGlass && has(${FEATURE_BIT.unlit})) {
			if (glassMix < 0.5) o.rgb *= o.a;
		} else if (clearGlass) {
			float left = hazy() ? exp(-length(L[6].xyz - vWorld) * L[4].w) : 1.0;
			o = glassOver(s.rgb, s.a, vColour, vAlpha, left);
		} else if (hazy() && shade > 0.5 && shade < 1.5 && has(${FEATURE_BIT.neon})) {
			float left = exp(-length(L[6].xyz - vWorld) * L[4].w);
			vec3 haze = display(L[10].rgb);
			o.rgb = pow(min(s.rgb + pow(haze, vec3(2.2)) * (1.0 - left), vec3(1.0)), vec3(1.0 / 2.2));
		}
		// Hidden by the water's fog, as WebGpuView's fs.
		if (L[8].z > 1.5 && (clearGlass || (shade > 0.5 && shade < 1.5))) {
			float hidden = clamp(length(L[6].xyz - vWorld) / L[8].y, 0.0, 1.0);
			o.rgb = mix(o.rgb, display(L[9].rgb), hidden);
			if (clearGlass) o.a = mix(o.a, 1.0, hidden);
		}
		// The Shadow maps view: tinted by the sun's map that shades it. The views
		// after it are WebGPU's alone: here the picture as ever.
		if (R.w > 2.5 && R.w < 3.5) o.rgb = sunMapTint(o.rgb, vWorld);
	}
}
#endif`;
// Terrain's water, as WebGpuView's fsWater (water.ts): the place's sky,
// reflections, air and display curve, and the water's own shading.
const FS_WATER = `#version 300 es
precision highp float;
precision highp int;
in vec3 vWorld;
${COMMON}
${SKY_VIS}
${GRID_READ}
${LAMP_READ}
${SURFACE}
${LOG_DEPTH}
${WATER_FS_GLSL}`;
// A WaterEffect's style (waterStyle.ts), as WebGpuView's fsWaterStyled: the
// same, the water's own part swapped for the style's, a program a style.
const fsWaterStyled = (style: number) =>
	FS_WATER.replace(
		"#version 300 es\n",
		() => `#version 300 es\n#define WATER_STYLE ${style}\n`,
	).replace(WATER_FS_GLSL, () => WATER_STYLE_FS_GLSL);
// Wireframe only: each part's edges, as WebGpuView's fsWire.
const FS_WIRE = `#version 300 es
precision highp float;
in vec3 vColour;
out vec4 o;
void main() { o = vec4(pow(mix(vColour, vec3(1.0), 0.3), vec3(1.0 / 2.2)), 0.85); }`;
// A Decal's or Texture's image on its face, as WebGpuView's vsImage and fsImage draw it.
const VS_IMAGE = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm; layout(location=2) in vec2 uv; layout(location=3) in vec4 tint;
uniform mat4 viewProj;
out vec3 vWorld; out vec3 vNormal; out vec2 vUv; out vec4 vTint; out float vDepthW;
void main() {
	vWorld = pos;
	vNormal = nrm;
	vUv = uv;
	vTint = tint;
	gl_Position = viewProj * vec4(pos, 1.0);
	vDepthW = 1.0 + gl_Position.w;
}`;
const FS_IMAGE = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec4 vTint;
uniform sampler2D image; uniform float veil; uniform float cut;
${COMMON}
${SKY_VIS}
${LOG_DEPTH}
${VIEWS_GLSL}
out vec4 o;
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	vec4 t = texture(image, vUv);
	// Into the depth where mostly opaque, as WebGpuView's fsImageDepth.
	if (t.a * vTint.a < cut) discard;
	// Overdraw: one share, added, for each of its fragments, as WebGpuView's fsCount.
	if (R.w > 0.5 && R.w < 1.5) {
		o = vec4(${1 / OVERDRAW_FULL}, 0.0, 0.0, 0.0);
		return;
	}
	// In the glow's pass, covering what glows beneath it, as WebGpuView's fsImageVeil.
	if (veil > 0.5) {
		o = vec4(0.0, 0.0, 0.0, t.a * vTint.a);
		return;
	}
	vec3 albedo = pow(t.rgb, vec3(2.2)) * pow(vTint.rgb, vec3(2.2));
	vec3 n = normalize(vNormal);
	float ndl = max(dot(n, L[0].xyz), 0.0);
	float vis = skyVisibility(vWorld, n);
	float sunK = 0.0;
	if (ndl > 0.0) sunK = sunSees(vWorld, n);
	vec3 fill = (vec3(L[8].w, L[9].w, L[10].w) + L[2].rgb * max(vis, ${SKY_SEEN_LEAST})) * (0.9 + 0.1 * n.y) + skyTilt(n.y) * max(vis, ${SKY_SEEN_LEAST});
	if (ndl <= 0.0 && L[7].w > 0.0) fill += sunBack(-dot(n, L[0].xyz));
	vec3 lampShine;
	vec3 lamps = vec3(0.0);
	if (has(${FEATURE_BIT.pointLights} | ${FEATURE_BIT.spotLights} | ${FEATURE_BIT.surfaceLights})) lamps = partLights(vWorld, n, n, 1.0, lampShine);
	vec3 c = albedo * (fill + L[1].rgb * ndl * sunK + lamps);
	if (has(${FEATURE_BIT.unlit})) c = albedo;
	c = air(c, length(L[6].xyz - vWorld), vWorld.y);
	o = vec4(display(c), t.a * vTint.a);
	if (R.w > 2.5 && R.w < 3.5) o.rgb = sunMapTint(o.rgb, vWorld);
}`;
// skyZ: the far plane's depth when the sky is drawn behind the parts (drawSky's
// \`behind\`), 1 or, where depth is reversed, 0; anything with the depth test off.
const VS_SKY = `#version 300 es
out vec2 ndc; uniform float skyZ;
void main() {
	vec2 xy = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
	ndc = xy;
	gl_Position = vec4(xy, skyZ, 1.0);
}`;
const FS_SKY = `#version 300 es
precision highp float;
in vec2 ndc; uniform mat4 invViewProj;
uniform mediump sampler2DArray skyImages; uniform float hasSky; uniform sampler2D sunImage;
${COMMON}
out vec4 o;
// As WebGpuView's skyFace.
vec3 skyFace(vec3 d) {
	vec3 a = abs(d);
	if (a.x >= a.y && a.x >= a.z) return d.x > 0.0 ? vec3(d.z / a.x, -d.y / a.x, 3.0) : vec3(-d.z / a.x, -d.y / a.x, 4.0);
	if (a.z >= a.y) return d.z > 0.0 ? vec3(-d.x / a.z, -d.y / a.z, 0.0) : vec3(d.x / a.z, -d.y / a.z, 2.0);
	return d.y > 0.0 ? vec3(-d.z / a.y, -d.x / a.y, 5.0) : vec3(-d.z / a.y, d.x / a.y, 1.0);
}
// A Sky's own sun image in a direction, as WebGpuView's sunImageLight.
vec3 sunImageLight(vec3 dir) {
	float half_ = L[6].w;
	vec3 s = L[0].xyz;
	float k = dot(dir, s);
	if (half_ <= 0.0 || k <= 0.0) return vec3(0.0);
	vec3 across = cross(s, vec3(0.0, 1.0, 0.0));
	vec3 right = length(across) < 1e-4 ? vec3(1.0, 0.0, 0.0) : normalize(across);
	vec3 up = cross(right, s);
	vec3 p = dir / k - s;
	vec2 uv = vec2(-dot(p, right), dot(p, up)) / half_;
	if (max(abs(uv.x), abs(uv.y)) >= 1.0) return vec3(0.0);
	vec4 t = textureLod(sunImage, vec2(uv.x * 0.5 + 0.5, 0.5 - uv.y * 0.5), 0.0);
	return pow(t.rgb, vec3(2.2)) * t.a * ${SUN_GAIN.toFixed(3)} * L[3].w;
}
void main() {
	// Under terrain's water (L[8].z 2, water.ts's underFog): its fog all the way.
	if (L[8].z > 1.5) {
		o = vec4(display(L[9].rgb), 1.0);
		return;
	}
	vec4 far = invViewProj * vec4(ndc, 1.0, 1.0);
	vec3 dir = normalize(far.xyz / far.w - L[6].xyz);
	vec3 seen;
	if (hasSky > 0.5) {
		vec3 f = skyFace(dir);
		vec3 c = textureLod(skyImages, vec3(f.xy * 0.5 + 0.5, f.z), 0.0).rgb;
		vec3 sun = hasSky > 1.5 ? sunLight(dir) : vec3(0.0);
		seen = aces((pow(c, vec3(2.2)) * ${SKY_GAIN} + sun) * L[3].w);
	} else seen = pow(display(sky(dir)), vec3(2.2));
	o = vec4(pow(min(seen + sunImageLight(dir), vec3(1.0)), vec3(1.0 / 2.2)), 1.0);
}`;
// Terrain's Clouds' layer (clouds.ts): drawn at half or a quarter size into
// its own texture before the place, \`side\` with the sun-side read,
// \`evolve\` with a CloudEffect's Evolve.
const FS_CLOUD_LAYER = (side: boolean, evolve = false) => `#version 300 es
precision highp float;
in vec2 ndc; uniform mat4 invViewProj;
${COMMON}
${cloudLayerGlsl(side, evolve)}`;
// A CloudLayer (clouds.ts's cloudSheetGlsl): drawn over the layer's texture.
const FS_CLOUD_SHEET = (side: boolean) => `#version 300 es
precision highp float;
in vec2 ndc; uniform mat4 invViewProj;
${COMMON}
${cloudSheetGlsl(side)}`;
// The sky with the layer laid over it: FS_SKY's own text, its last line
// taking the layer, so the two skies cannot part (as WebGpuView's cloudShader).
const SKY_SHOWN =
	"\to = vec4(pow(min(seen + sunImageLight(dir), vec3(1.0)), vec3(1.0 / 2.2)), 1.0);\n}";
function skyCloudsGlsl(): string {
	if (!FS_SKY.includes(SKY_SHOWN)) throw new Error("FS_SKY's last line is not as clouds expect");
	return FS_SKY.replace("out vec4 o;", "out vec4 o;\nuniform sampler2D cloudLayer;").replace(
		SKY_SHOWN,
		`\to = vec4(pow(min(seen + sunImageLight(dir), vec3(1.0)), vec3(1.0 / 2.2)), 1.0);
	vec4 c = textureLod(cloudLayer, ndc * 0.5 + 0.5, 0.0);
	o.rgb = o.rgb * (1.0 - c.a) + c.rgb;
}`,
	);
}
// A place's adornments and ForceFields, as WebGpuView's vsAdorn and fsAdorn
// (adornments.ts): over everything with \`top\`, between the place and the
// handles' front hundredth.
const VS_ADORN = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm;
layout(location=2) in vec3 c0; layout(location=3) in vec3 c1; layout(location=4) in vec3 c2; layout(location=5) in vec3 p;
layout(location=6) in vec4 colour; layout(location=8) in uint look;
uniform mat4 viewProj; uniform vec3 screen; uniform vec3 eye; uniform float top;
out vec3 vWorld; out vec3 vNormal; out vec4 vColour; flat out uint vLook; out float vDepthW;
${ADORN_GLSL_VERTEX}
void main() {
	adorn();
#ifdef LOG_DEPTH
	if (top > 0.5) gl_Position.z = ((gl_Position.z / gl_Position.w + 1.0) * 0.01 - 1.0) * gl_Position.w;
#else
	if (top > 0.5) gl_Position.z = gl_Position.w * 0.98 + gl_Position.z * 0.01;
#endif
	vDepthW = 1.0 + gl_Position.w;
}`;
const FS_ADORN = `#version 300 es
precision highp float;
precision highp int;
in vec3 vWorld; in vec3 vNormal; in vec4 vColour; flat in uint vLook;
uniform vec3 eye; uniform float top;
${LOG_DEPTH}
out vec4 o;
${ADORN_GLSL_FRAGMENT}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = top > 0.5 ? 0.01 + logDepth() * 0.01 : logDepth();
#endif
	o = adornColour();
}`;
const VS_FULL = `#version 300 es
out vec2 uv;
void main() {
	vec2 xy = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
	uv = xy * 0.5 + 0.5;
	gl_Position = vec4(xy, 0.0, 1.0);
}`;
// The near sky maps opened, as WebGpuView's makeSkyOpen: the farthest depth
// across and down, then the nearest, a pass each. Reading a near map's depth...
const FS_OPEN_DEPTH = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2DArray srcDepth;
uniform int layer;
uniform vec4 f;
out vec4 o;
void main() {
	ivec2 c = ivec2(gl_FragCoord.xy);
	ivec2 st = ivec2(f.xy);
	int r = int(f.z);
	float m = 0.0;
	for (int j = -r; j <= r; j++)
		m = max(m, texelFetch(srcDepth, ivec3(clamp(c + st * j, ivec2(0), ivec2(${SKY_MAP - 1})), layer), 0).r);
	o = vec4(m, 0.0, 0.0, 1.0);
}`;
// ...and the scratch maps, the last pass into the near map's depth.
const FS_OPEN_FLOAT = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D srcFloat;
uniform vec4 f;
uniform float toDepth;
out vec4 o;
void main() {
	ivec2 c = ivec2(gl_FragCoord.xy);
	ivec2 st = ivec2(f.xy);
	int r = int(f.z);
	bool least = f.w > 0.5;
	float m = least ? 2.0 : 0.0;
	for (int j = -r; j <= r; j++) {
		float v = texelFetch(srcFloat, clamp(c + st * j, ivec2(0), ivec2(${SKY_MAP - 1})), 0).r;
		m = least ? min(m, v) : max(m, v);
	}
	o = vec4(m, 0.0, 0.0, 1.0);
	gl_FragDepth = toDepth > 0.5 ? m : gl_FragCoord.z;
}`;
// The glow round what gives light, as WebGpuView's POST blurs and adds it.
const FS_BLUR = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D tex; uniform vec4 p; out vec4 o;
void main() {
	float s = max(p.w, 0.5);
	vec3 c = textureLod(tex, uv, 0.0).rgb;
	float total = 1.0;
	for (float k = 1.0; k <= 3.0 * s; k += 2.0) {
		float a = exp(-k * k / (2.0 * s * s));
		float b = exp(-(k + 1.0) * (k + 1.0) / (2.0 * s * s));
		vec2 d = p.xy * ((k * a + (k + 1.0) * b) / (a + b));
		c += (textureLod(tex, uv + d, 0.0).rgb + textureLod(tex, uv - d, 0.0).rgb) * (a + b);
		total += 2.0 * (a + b);
	}
	// The alpha, what images cover, is carried through unblurred, as in WebGpuView.
	o = vec4(c / total, textureLod(tex, uv, 0.0).a);
}`;
// The glow's source averaged down to half, as WebGpuView's fsDown.
// Particle resolution's half-size layer, as WebGpuView's fxHalfDepth and
// FX_UP: the frame's depth made half size, each pixel the nearest of its
// four, and the layer laid over the frame, smoothed.
const FS_FX_DEPTH = `#version 300 es
precision highp float;
uniform highp sampler2D depthIn;
// Whether nearer is greater, as where depth is reversed.
uniform float greater;
void main() {
	ivec2 size = textureSize(depthIn, 0);
	ivec2 at = ivec2(gl_FragCoord.xy) * 2;
	float d = greater > 0.5 ? 0.0 : 1.0;
	for (int k = 0; k < 4; k++) {
		ivec2 p = min(at + ivec2(k & 1, k >> 1), size - ivec2(1));
		float s = texelFetch(depthIn, p, 0).r;
		d = greater > 0.5 ? max(d, s) : min(d, s);
	}
	gl_FragDepth = d;
}`;
const FS_FX_UP = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D layer; out vec4 o;
void main() { o = textureLod(layer, uv, 0.0); }`;
const FS_DOWN = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D tex; out vec4 o;
void main() {
	vec2 size = vec2(textureSize(tex, 0));
	vec2 t = 1.0 / size;
	// Down to a quarter, four samples, one in each corner of the sixteen texels.
	if (abs(dFdx(uv.x)) * size.x < 3.0) { o = textureLod(tex, uv, 0.0); return; }
	o = 0.25 * (textureLod(tex, uv + vec2(-t.x, -t.y), 0.0) + textureLod(tex, uv + vec2(t.x, -t.y), 0.0)
		+ textureLod(tex, uv + vec2(-t.x, t.y), 0.0) + textureLod(tex, uv + t, 0.0));
}`;
// The frame with the glow laid over it as a screen, as WebGpuView's fsComposite.
const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D tex; uniform sampler2D frame; uniform sampler2D wide; uniform vec4 p;
uniform vec4 grade0; uniform vec4 grade1; out vec4 o;
${HEAT_GLSL}
${OVERDRAW_GLSL}
${RETRO_GLSL}
void main() {
	// Glow source (p.w 5): the glow alone, over black, as WebGpuView's fsComposite.
	if (p.w > 4.5) {
		vec3 g0 = (texture(tex, uv).rgb * ${GLOW_NARROW.weight} + texture(wide, uv).rgb * ${GLOW_WIDE.weight}) * p.z;
		o = vec4(clamp(pow(min(g0, vec3(1.0)), vec3(1.0 / 2.2)), 0.0, 1.0), 1.0);
		return;
	}
	vec3 f = texelFetch(frame, ivec2(gl_FragCoord.xy), 0).rgb;
	// Triangle density (p.w 4): shares and shading.
	if (p.w > 3.5) {
		o = vec4(densityColour(f), 1.0);
		return;
	}
	// Overdraw (p.w 3): the frame holds counts' shares.
	if (p.w > 2.5) {
		o = vec4(overdrawColour(f.r), 1.0);
		return;
	}
	// A heatmap (p.w 1, or 2 for lights): the frame holds shares, not colours.
	if (p.w > 0.5) {
		o = vec4(heatColour(f.r, p.w > 1.5), 1.0);
		return;
	}
	// The glow spreads over Decals and Textures too, as WebGpuView's fsComposite.
	// Narrow and wide blurs added, as WebGpuView's fsComposite.
	vec3 g = (texture(tex, uv).rgb * ${GLOW_NARROW.weight} + texture(wide, uv).rgb * ${GLOW_WIDE.weight}) * p.z;
	// In display values, c + g (1 - c), dithered, as WebGpuView's glowOver.
	float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	vec3 s = clamp(pow(min(g, vec3(1.0)), vec3(1.0 / 2.2)) + n / 255.0 * step(1.0 / 512.0, max(g.r, max(g.g, g.b))), 0.0, 1.0);
	vec3 c = f + s * (1.0 - f);
	// A ColorGradingEffect's Retro (grade1.w), as WebGpuView's retro composite lays it.
	if (grade1.w > 0.5) { c = retroGrade(c); }
	// ColorCorrection, as WebGpuView's fsComposite applies it.
	if (grade0.w > 0.5) {
		c = clamp(c + grade0.x, 0.0, 1.0);
		c = clamp((c - 0.5) * (1.0 + grade0.y) + 0.5, 0.0, 1.0);
		float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
		c = clamp(grey + (c - grey) * (1.0 + grade0.z), 0.0, 1.0);
		c *= grade1.rgb;
	}
	o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
const FS_GLOW = `#version 300 es
precision highp float;
in vec3 vColour; in vec3 vWorld; in vec3 vNormal; flat in uint vId; in float vAlpha; flat in uint vLook; in vec3 vLocal; in vec3 vLNormal;
uniform vec4 M[${MATERIALS.length * 3}];
uniform mediump sampler2DArray looks;
uniform float seen;
// The lighting, for the Atmosphere's haze: see main.
uniform vec4 L[11];
// A thin Neon part's share of the light it gives off, widened: see VS's GLOW_PASS.
flat in float vK;
flat in float vFade;
uniform vec4 R;
bool has(int bit) { return (int(R.y + 0.5) & bit) != 0; }
// Neon's glow: see glowShape's gate.
uniform vec4 bloom;
${PATTERNS}
${LOG_DEPTH}
out vec4 o;
void main() {
#ifdef LOG_DEPTH
	// A hair nearer than the place's own, which it is tested against: see drawGlowSources.
	gl_FragDepth = logDepth() - 1e-6;
#endif
	// See-through Glass over what glows behind it, as WebGpuView's fsGlowGlass.
	if (seen > 1.5) {
		o = vec4(vec3(pow(min(2.0 - 2.0 * vAlpha, 1.0), ${GLASS_GLOW.toFixed(1)})), 1.0);
		return;
	}
	int row = int(vLook & 255u);
	vec4 b = M[row * 3 + 1];
	vec4 tex = M[row * 3 + 2];
	vec2 uv = faceUv(vLocal, vLNormal);
	int layer = int(b.w) - 1;
	vec3 e = vec3(0.0);
	// In linear light, as WebGpuView's glowSource gives it.
	if (b.y > 0.5 && b.y < 1.5) {
		// In the Atmosphere's haze it glows as a Neon of a dimmer colour would, as WebGpuView's glowSource.
		float dim = L[8].z <= 0.5 && L[4].w > 0.0 ? exp(-0.5 * length(L[6].xyz - vWorld) * L[4].w) : 1.0;
		vec3 lit = has(${FEATURE_BIT.neonGlow}) ? pow(max(neonLevel(vColour * dim, vAlpha), 0.0), vec3(2.2)) : vec3(0.0);
		float most = max(lit.r, max(lit.g, lit.b));
		// As WebGpuView's glowSource: gone from 0.3, easing as Studio's captures show.
		float fade = pow(max(1.0 - (1.0 - vAlpha) / bloom.z, 0.0), 1.1);
		e = (1.0 - exp(-max(lit - bloom.y, 0.0))) * smoothstep(bloom.x, bloom.x + 0.3, most) * fade;
	}
	else if (!has(${FEATURE_BIT.lavaHalo})) e = vec3(0.0);
	else if ((uint(tex.z + 0.5) & 1u) == 1u && layer >= 0) e = min(lavaLight(texture(looks, vec3(uv / tex.x, float(layer))).g), vec3(1.0)) * 0.2;
	else if (int(b.z) == 14) e = min(lavaLight(pattern(14, uv, b.x).z), vec3(1.0)) * 0.2;
	// Under water, gone where its fog ends, as WebGpuView's glowSource.
	if (L[8].z > 1.5) e *= 1.0 - clamp(length(L[6].xyz - vWorld) / L[8].y, 0.0, 1.0);
	// A see-through part over what glows behind it, as WebGpuView's fsGlowSeen.
	bool neon = b.y > 0.5 && b.y < 1.5;
	float a = neon ? neonAlpha(vAlpha) : vAlpha;
	// A solid part's alpha, 0, clears what images cover, as WebGpuView's fsGlow.
	o = seen > 0.5 ? vec4(e * (neon ? 1.0 : vAlpha) * vK * vFade, a * vK) : vec4(e * vK * vFade, 0.0);
}`;
/** The scene's vertex shader for the glow's source: thin Neon parts widened. */
const VS_GLOW = VS.replace("#version 300 es\n", "#version 300 es\n#define GLOW_PASS\n");
// See-through Glass's tint, multiplied into what is behind it before its
// colour is blended over that, as WebGpuView's fsGlassTint.
const FS_GLASS_TINT = `#version 300 es
precision highp float; in vec3 vColour; in float vAlpha; out vec4 o;
uniform vec4 L[11];
${DISPLAY}
${GLASS_LETS}
${LOG_DEPTH}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth() - 1e-6;
#endif
	o = vec4(glassTint(glassLets(vColour, vAlpha)), 1.0);
}`;
const FS_ID = `#version 300 es
precision highp float; precision highp int; in vec3 vColour; flat in uint vId; out uint o;
${LOG_DEPTH}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	o = vId + 1u;
}`;
// Highlight instances' mask, as WebGpuView's fsMask: each pixel the Highlight
// of the part there, 1 to 31; 0, none. hlRows, by part row (4096 a line): its
// Highlight, 256 for a part with a Transparency, 512 for DepthMode
// AlwaysOnTop. hlPass.x: this pass draws AlwaysOnTop's; .y: parts with a
// Transparency drawn too (Roswaal's switch); .z: the rows' count. Written log
// depth is pulled a little nearer, as the place's own was written by another
// program. See WebGl2View.drawHighlightMask.
const FS_HL_MASK = `#version 300 es
precision highp float; precision highp int; flat in uint vId;
uniform highp usampler2D hlRows;
uniform vec4 hlPass;
${LOG_DEPTH}
out vec4 o;
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth() - 1e-6;
#endif
	if (float(vId) >= hlPass.z) discard;
	uint r = texelFetch(hlRows, ivec2(int(vId & 4095u), int(vId >> 12u)), 0).r;
	uint slot = r & 255u;
	if (slot == 0u || ((r & 256u) != 0u && hlPass.y < 0.5) || ((r & 512u) != 0u) != (hlPass.x > 0.5)) discard;
	o = vec4(float(slot) / 255.0, 0.0, 0.0, 1.0);
}`;
/**
 * A byte of Highlights' mask or rows, as the whole number it holds. They are
 * RGBA8, not whole-number textures: an iPad's WebGL2 (A12X, Safari 26)
 * neither drew into an R8UI target nor read one back (1.1.0-canary.144's
 * self-test), where an RGBA8 one took the same draws.
 */
const HL_BYTE = `uint hlByte(float v) { return uint(v * 255.0 + 0.5); }`;
/** Along each row the nearest highlighted pixel within the outline's width, as WebGpuView's fsRows. */
const FS_HL_ROWS = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D mask;
uniform float wide;
out vec4 o;
${HL_BYTE}
uint at(ivec2 c) {
	ivec2 size = textureSize(mask, 0);
	if (any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, size))) return 0u;
	return hlByte(texelFetch(mask, c, 0).r);
}
void main() {
	ivec2 c = ivec2(gl_FragCoord.xy);
	int n = int(ceil(wide));
	uint best = 0u;
	int far = 1000;
	for (int dx = -4; dx <= 4; dx++) {
		if (abs(dx) > n) continue;
		uint t = at(c + ivec2(dx, 0));
		if (t != 0u && abs(dx) < far) { best = t; far = abs(dx); }
	}
	o = vec4(float(best) / 255.0, best != 0u ? float(far + 1) / 255.0 : 0.0, 0.0, 1.0);
}`;
/**
 * Over the finished picture, as WebGpuView's: a Highlight's fill where its
 * parts are, its outline `wide` pixels round them, the nearest Highlight's,
 * from the rows' nearest up and down.
 */
const FS_HL_OVER = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D mask;
uniform highp sampler2D rows;
uniform vec4 fill[32];
uniform vec4 outline[32];
uniform float wide;
out vec4 o;
${HL_BYTE}
void main() {
	ivec2 c = ivec2(gl_FragCoord.xy);
	uint s = hlByte(texelFetch(mask, c, 0).r);
	if (s != 0u) {
		vec4 f = fill[int(s)];
		if (f.a <= 0.0) discard;
		o = f;
		return;
	}
	float r = wide;
	int n = int(ceil(r));
	ivec2 size = textureSize(rows, 0);
	uint best = 0u;
	float near = 1e9;
	for (int dy = -4; dy <= 4; dy++) {
		if (abs(dy) > n) continue;
		ivec2 q = c + ivec2(0, dy);
		if (q.y < 0 || q.y >= size.y) continue;
		vec4 rowf = texelFetch(rows, q, 0);
		uint far = hlByte(rowf.g);
		if (far == 0u) continue;
		float dx = float(far - 1u);
		float d = dx * dx + float(dy * dy);
		if (d > r * r + 0.5 || d >= near) continue;
		best = hlByte(rowf.r);
		near = d;
	}
	if (best == 0u) discard;
	vec4 l = outline[int(best)];
	if (l.a <= 0.0) discard;
	o = l;
}`;

/**
 * Outline Silhouette's line over the finished picture, as WebGpuView's: in
 * each pixel outside the mask (FS_HL_MASK's, its parts 1 if picked and 2 if
 * the pointer is over them) where any of it is within `wide` pixels, looked
 * for along SILHOUETTE_TAPS. See silhouette.ts.
 */
const FS_SIL_OVER = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D mask;
uniform vec4 picked;
uniform vec4 hover;
uniform float wide; uniform float edge; uniform vec3 rimColour;
out vec4 o;
${HL_BYTE}
const vec2 TAPS[${SILHOUETTE_TAPS.length}] = vec2[${SILHOUETTE_TAPS.length}](${silhouetteTapList("vec2")});
uint at(ivec2 c) {
	ivec2 size = textureSize(mask, 0);
	if (any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, size))) return 0u;
	return hlByte(texelFetch(mask, c, 0).r);
}
void main() {
	ivec2 c = ivec2(gl_FragCoord.xy);
	if (at(c) != 0u) discard;
	uint best = 0u;
	for (int k = 0; k < ${SILHOUETTE_TAPS.length}; k++) {
		uint s = at(c + ivec2(round(TAPS[k] * wide)));
		if (s == ${MASK_PICKED}u) { best = s; break; }
		if (s != 0u) best = s;
	}
	// Just past the line: its edge, where it has one.
	bool rim = best == 0u && edge > 0.0;
	if (rim) for (int k = 0; k < ${SILHOUETTE_RING}; k++) {
		uint s = at(c + ivec2(round(TAPS[k] * (wide + edge))));
		if (s != 0u) { best = s; break; }
	}
	if (best == 0u) discard;
	o = best == ${MASK_PICKED}u ? picked : hover;
	if (rim) o = vec4(rimColour, o.a * ${GIZMO_EDGE_ALPHA});
}`;

interface Program {
	program: WebGLProgram;
	viewProj: WebGLUniformLocation | null;
	sun: WebGLUniformLocation | null;
	block: WebGLUniformLocation | null;
	invViewProj: WebGLUniformLocation | null;
	screen: WebGLUniformLocation | null;
}

/** One instanced draw of a mesh. */
/** The highlights' rows a line: see FS_HL_MASK. */
const HL_ROW_WIDTH = 4096;

/**
 * The chunks holding a part that glows (Neon, or CrackedLava, as sceneGlows
 * says) put in `into`; whether any does. Rows as chunkRows ordered them.
 */
function markGlowing(data: Float32Array, chunks: readonly Chunk[], into: WeakSet<Chunk>): boolean {
	const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
	let any = false;
	for (const chunk of chunks)
		for (let i = chunk.first; i < chunk.first + chunk.count; i++) {
			// A row's look: its 15th word (see scene.ts), the material in its low byte.
			const m = MATERIALS[words[i * SCENE_STRIDE + 14] & 255];
			if (m && (m.shade === MATERIAL_SHADE.neon || m.pattern === "lava")) {
				into.add(chunk);
				any = true;
				break;
			}
		}
	return any;
}

/** Whether any of `count` rows in `data` is a part in `ids`, as WebGpuView's. */
function rowsIn(data: Float32Array, count: number, ids: ReadonlySet<number>): boolean {
	if (ids.size === 0 || count === 0) return false;
	const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	// A row's id: its 14th word (see scene.ts).
	for (let i = 0; i < count; i++) if (ids.has(words[i * SCENE_STRIDE + 13])) return true;
	return false;
}

/** The bound texture read texel by texel, as an integer one must be. */
function integerSampling(gl: WebGL2RenderingContext): void {
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

type Draw = {
	vao: WebGLVertexArrayObject;
	indexCount: number;
	type: number;
	count: number;
	wire: WireSource;
};

/** EXT_clip_control, which TypeScript's DOM types do not list. */
interface ClipControl {
	readonly LOWER_LEFT_EXT: number;
	readonly NEGATIVE_ONE_TO_ONE_EXT: number;
	readonly ZERO_TO_ONE_EXT: number;
	clipControlEXT(origin: number, depth: number): void;
}

/** A draw's mesh and buffers, for its wireframe's edges, and those edges once made. */
/** One block of the water's, and it as a part is drawn, once a view has asked for that. */
interface WaterDraw {
	block: WaterBlock;
	vao: WebGLVertexArrayObject;
	buffers: WebGLBuffer[];
	count: number;
	part?: WebGl2View["draws"][number];
}

interface WireSource {
	mesh: { vertices: Float32Array; indices: Uint16Array | Uint32Array };
	vertices: WebGLBuffer;
	instances: WebGLBuffer;
	edges?: { vao: WebGLVertexArrayObject; count: number };
}

/** The wide glow blur's size: a quarter of the view's, from the glow's half. */
function quarterOf(w: number, h: number): [number, number] {
	return [Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2))];
}

/** The water's program's sources and the sky's, as the view links them: for tests. */
export function waterSources(): {
	vs: string;
	fs: string;
	skyVs: string;
	skyFs: string;
	/** A WaterEffect's styles' programs, Anime to Painted. */
	styled: string[];
} {
	const styled = [1, 2, 3, 4].map(fsWaterStyled);
	return { vs: WATER_VS_GLSL, fs: FS_WATER, skyVs: VS_SKY, skyFs: FS_SKY, styled };
}

/** The main program's sources, as mainFor builds them for `bits` (every switch with none): for tests and measuring. */
/** The main program's vertex shader for terrain's own: TERRAIN, its blend words read. */
const terrainVs = (): string =>
	VS.replace("#version 300 es\n", "#version 300 es\n#define TERRAIN\n");

export function mainSources(
	bits?: number,
	terrain = false,
	shade = false,
	weather = false,
	untile = false,
): { vs: string; fs: string } {
	const fs =
		bits === undefined ? FS : FS.replace("#version 300 es\n", mainDefines(bits, terrain, untile));
	const shaded = shade ? cloudShadeFs(fs) : fs;
	// A WeatherEffect's surfaces: weather.ts's weatherGlsl.
	return {
		vs: terrain ? terrainVs() : VS,
		fs: weather ? weatherGlsl(shaded, SURFACE_FN, SKY_LAYERS) : shaded,
	};
}

/**
 * The main program's first lines for these switches: FEATURES, and for
 * terrain's own TERRAIN, with UNTILE where the level varies its textures
 * (ViewQuality.terrainUntile, terrainUntile.ts).
 */
function mainDefines(bits: number, terrain: boolean, untile: boolean): string {
	const own = terrain ? `#define TERRAIN\n${untile ? "#define UNTILE\n" : ""}` : "";
	return `#version 300 es\n#define FEATURES ${bits}\n${own}`;
}

/** The sun's share as the main program's lighting reads it, and the function it calls. */
const SUN_OF_MAIN = "if (ndl > 0.0) sunK = sunSees(world, sunN);";
const SUN_SEES_FN = "float sunSees(vec3 p, vec3 n) {";
/** The main program's surface function: a WeatherEffect's surfaces' function goes before it, after the noise. */
const SURFACE_FN =
	"vec4 surface(vec3 colour, vec3 n, vec3 world, float alpha, uint look, vec3 local, vec3 ln) {";

/**
 * The main program's fragment shader where a CloudEffect's clouds cast
 * shadows, as WebGpuView's ownShader: the sun's share taken down by the
 * clouds where its light crosses them (clouds.ts's CLOUD_SHADE_GLSL), one
 * read more. FS itself is left as it is.
 */
function cloudShadeFs(fs: string): string {
	const out = fs
		.replace(SUN_SEES_FN, CLOUD_SHADE_GLSL + SUN_SEES_FN)
		.replace(SUN_OF_MAIN, "if (ndl > 0.0) sunK = sunSees(world, sunN) * cloudShadeAt(world);");
	if (out.split("cloudShadeAt(").length !== 3)
		throw new Error("the sun's share is not in the main program as the clouds' shadows expect");
	return out;
}

/**
 * Terrain's Clouds' GLSL, as WebGl2View links it: the sky's vertex shader,
 * the layer's with and without the sun-side read (and each with a
 * CloudEffect's Evolve), and the sky with the layer over it beside the bare sky's. For tests, and for a browser to compile.
 */
export function cloudSources(): {
	vs: string;
	side: string;
	flat: string;
	sideEvolve: string;
	flatEvolve: string;
	sheetSide: string;
	sheetFlat: string;
	sky: string;
	bare: string;
} {
	return {
		vs: VS_SKY,
		side: FS_CLOUD_LAYER(true),
		flat: FS_CLOUD_LAYER(false),
		sideEvolve: FS_CLOUD_LAYER(true, true),
		flatEvolve: FS_CLOUD_LAYER(false, true),
		sheetSide: FS_CLOUD_SHEET(true),
		sheetFlat: FS_CLOUD_SHEET(false),
		sky: skyCloudsGlsl(),
		bare: FS_SKY,
	};
}

/** How long after a start WebGl2View's LATER programs begin compiling, ms. */
export const LINK_LATER_MS = 4000;

/** holdNear: how long the camera stays put before the near sky maps are drawn round it again, ms. */
export const NEAR_REST_MS = 250;

export class WebGl2View implements ViewRenderer {
	readonly backend = "WebGL2" as const;
	/**
	 * Whether the near sky maps wait for the camera to rest before they are
	 * drawn round it again (NEAR_REST_MS), rather than in the frame it moves:
	 * where the GPU shares 4 GB or less (lowMemory), set by the controller.
	 * A re-centre draws every near layer, opens all eight whole and fills the
	 * lighting cells in one frame. A Chromebook's HD 400 orbiting a place
	 * re-centred every other frame, and those frames took about 90 ms more
	 * (canary.356). Meanwhile the old maps are read; past them, the coarse
	 * cells and far maps answer, as anywhere beyond the near box.
	 */
	static holdNear = false;

	/** Samples a pixel asked for: as far as the GPU goes, see drawnSamples. */
	readonly samples: number;
	/** A pipeline or table the view waited on is ready: draw again. */
	onRedraw?: () => void;

	/** Texture resolution's levels smaller: the material textures' base mip level. */
	private lookStep = 0;

	setTextureDetail(step: number): void {
		const level = Math.min(step, TEXTURE_LEVELS - 1);
		if (level === this.lookStep) return;
		this.lookStep = level;
		const gl = this.gl;
		if (gl && this.looks) {
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.looks);
			gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BASE_LEVEL, level);
			gl.activeTexture(gl.TEXTURE0);
		}
		this.onRedraw?.();
	}

	/**
	 * The antialiasing asked for (see antialias.ts), and each sun shadow
	 * map's side, in texels, as the quality level sets them.
	 */
	constructor(antialias: AntialiasMode = "msaa4", shadowMap: number = CASCADE_MAP) {
		this.asked = antialias;
		this.mapSide = shadowMap;
		this.samples = antialiasInfo(antialias).samples;
	}

	/** The antialiasing drawn, which setAntialias may change. */
	private asked: AntialiasMode;
	/** Each sun shadow map's side, which setShadowMap may change. */
	private mapSide: number;

	get antialias(): AntialiasMode {
		return this.asked;
	}

	get shadowMap(): number {
		return this.mapSide;
	}

	/** In place where the samples stay: MSAA's 4x is the canvas's own, made with the context. */
	setAntialias(mode: AntialiasMode): boolean {
		if (antialiasInfo(mode).samples !== this.samples) return false;
		if (mode === this.asked) return true;
		this.asked = mode;
		if (this.gl) {
			this.makeAntialias();
			this.makeAaTargets();
			this.onRedraw?.();
		}
		return true;
	}

	setShadowMap(size: number): void {
		if (size === this.mapSide) return;
		this.mapSide = size;
		this.remakeCascades();
	}

	/** The sun's maps made again, at a new size or with the soft cascade's layer come or gone. */
	private remakeCascades(): void {
		if (!this.gl || !this.sunMaps) return;
		this.gl.deleteTexture(this.sunMaps);
		this.makeCascades();
		this.cascadeLast = new Float32Array(CASCADE_BLOCK);
		this.cadence = new CascadeCadence();
		this.onRedraw?.();
	}

	/** The modes this renderer draws: MSAA as far as the GPU's MAX_SAMPLES. */
	antialiasModes(): AntialiasMode[] {
		return antialiasModes("WebGL2", (this.gl?.getParameter(this.gl.MAX_SAMPLES) as number) ?? 4);
	}
	private gl!: WebGL2RenderingContext;
	/**
	 * Where the browser has EXT_clip_control, depth runs 0 to 1 and is
	 * reversed, near at 1, into float buffers, as WebGpuView's: the shaders
	 * then write no depth of their own, and the solid parts are drawn for their
	 * depth first and lit only where nearest. Null elsewhere: log depth.
	 */
	private clipControl: ClipControl | null = null;
	/** The browser draws WebGL through Direct3D 11, as ANGLE says in the renderer's name. */
	private direct3d11 = false;
	/** The depth test that keeps the nearer surface, and the one that keeps an equal one too. */
	private nearer = 0x0201;
	private nearerOrEqual = 0x0203;
	/** The depth a target is cleared to: the far plane. */
	private farDepth = 1;
	/** The solid parts' depth alone, before they are lit: only where depth is reversed. */
	private pre: Program | null = null;
	/** The main program for the frame being drawn: built for its switches once linked (mainFor). */
	private main!: Program;
	/** The main program for every switch, drawing while one built for the switches links. */
	private generic!: Program;
	/** The main program for each set of switches, once linked; and those still linking. */
	private mains = new Map<number, Program>();
	private mainsBuilding = new Set<number>();
	/** The material table as last sent, for a main program linked after it. */
	private lookBlock: Float32Array | null = null;
	/** Whether the last frame drew with the program for every switch, its own still linking. */
	genericFrame = false;
	private reflProgram!: Program;
	private reflCube: WebGLTexture | null = null;
	private reflFbo: WebGLFramebuffer | null = null;
	/** Where the cube was last drawn from; null, to be drawn again. */
	private reflAt: number[] | null = null;
	/** Where the cube read now was drawn from, for the shader: see reflCentre. */
	private reflCentre: number[] | null = null;
	/** The reflection grid's cell, in studs; null, the cube follows the camera. */
	private reflGrid: number | null = null;
	/** Cubes kept on the grid, by cell: each with where it was drawn from, and when last read. */
	private reflCache = new Map<string, { cube: WebGLTexture; at: number[]; used: number }>();
	/** Cubes no cell keeps, to draw the next into. */
	private reflSpare: WebGLTexture[] = [];
	/** The cell whose cube is read now. */
	private reflShown: string | null = null;
	private reflUses = 0;

	setReflectionGrid(cell: number | null): void {
		if (cell === this.reflGrid) return;
		this.reflGrid = cell;
		this.reflStale();
		this.onRedraw?.();
	}

	/** What the cube shows changed: drawn again; every kept cube spare but the one read now. */
	private reflStale(): void {
		this.reflDropFill();
		this.reflAt = null;
		for (const e of this.reflCache.values())
			if (e.cube !== this.reflCube) this.reflSpare.push(e.cube);
		this.reflCache.clear();
		this.reflShown = null;
	}

	/** A cube of half floats with its smaller levels, for the reflections. */
	private newCube(): WebGLTexture {
		const gl = this.gl;
		const cube = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE14);
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
		gl.texStorage2D(gl.TEXTURE_CUBE_MAP, PROBE_LEVELS, gl.RGBA16F, PROBE_SIZE, PROBE_SIZE);
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.reflCube);
		gl.activeTexture(gl.TEXTURE0);
		return cube;
	}

	/** The cube now read, the latest drawn: kept for its cell, the least used dropped past REFLECTION_CACHE. */
	private keepCube(key: string, cube: WebGLTexture, at: number[]): void {
		this.reflCache.set(key, { cube, at, used: ++this.reflUses });
		if (this.reflCache.size <= REFLECTION_CACHE) return;
		let oldest: string | null = null;
		let least = Number.POSITIVE_INFINITY;
		for (const [k, e] of this.reflCache) {
			if (e.cube === this.reflCube || e.used >= least) continue;
			oldest = k;
			least = e.used;
		}
		if (oldest === null) return;
		const dropped = this.reflCache.get(oldest);
		this.reflCache.delete(oldest);
		if (dropped) this.reflSpare.push(dropped.cube);
	}

	/** A cube read from here on, on unit 14, and where it was drawn from. */
	private showCube(cube: WebGLTexture, at: number[]): void {
		const gl = this.gl;
		this.reflCube = cube;
		this.reflCentre = at;
		gl.activeTexture(gl.TEXTURE14);
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
		gl.activeTexture(gl.TEXTURE0);
	}

	/** Scene reflections' cube and what draws into it: see PROBE_SIZE. Half floats, where they can be drawn into. */
	private makeReflections(): void {
		const gl = this.gl;
		if (!gl.getExtension("EXT_color_buffer_float")) {
			// Nothing to draw into: a clear cube, so reflections show the sky alone.
			const blank = gl.createTexture();
			gl.activeTexture(gl.TEXTURE14);
			gl.bindTexture(gl.TEXTURE_CUBE_MAP, blank);
			gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA8, 1, 1);
			gl.activeTexture(gl.TEXTURE0);
			return;
		}
		this.reflCube = gl.createTexture();
		gl.activeTexture(gl.TEXTURE14);
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.reflCube);
		gl.texStorage2D(gl.TEXTURE_CUBE_MAP, PROBE_LEVELS, gl.RGBA16F, PROBE_SIZE, PROBE_SIZE);
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.activeTexture(gl.TEXTURE0);
		this.reflFbo = gl.createFramebuffer();
		const depth = gl.createRenderbuffer();
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, PROBE_SIZE, PROBE_SIZE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflFbo);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	/**
	 * The cube's faces, as WebGpuView's drawReflections: when scene
	 * reflections are on and the camera is PROBE_STEP studs from where it was
	 * last drawn (or, on the grid, enters a cell with no cube kept), or what
	 * it shows changed. The first cube whole, so the place never reflects an
	 * empty one; after it, a face a frame into a cube of its own, the one
	 * read until then shown until all six are drawn. Drawn whole in one frame,
	 * every part into every face, an iPad's WebGL2 took 145 ms a frame while
	 * the camera crossed cells (25 Nov 2026). Each face draws the chunks in
	 * its own view; then the cube's smaller levels, for a metal's blur.
	 */
	private drawReflections(camera: Camera): void {
		const gl = this.gl;
		const shown = this.reflCube;
		if (!shown || !this.reflFbo || !featureOn(this.render.features, "sceneReflections")) return;
		const grid = this.reflGrid;
		const key = grid === null ? null : reflectionCell(camera.eye, grid);
		// Another cell before the cube for the last was done: that one is left.
		if (this.reflFill && key !== null && this.reflFill.key !== key) this.reflDropFill();
		if (!this.reflFill) {
			if (key === null) {
				const at = this.reflAt;
				if (at && Math.hypot(...camera.eye.map((v, a) => v - at[a])) < PROBE_STEP) return;
			} else {
				// The grid, as WebGpuView's: the cell's own cube, kept once drawn,
				// from where the camera entered the cell, not its middle, which may
				// be inside a wall and reflect only darkness.
				if (this.reflAt && this.reflShown === key) return;
				const kept = this.reflCache.get(key);
				if (kept) {
					kept.used = ++this.reflUses;
					// The cube read until now, where no cell keeps it, goes spare.
					if (![...this.reflCache.values()].some((e) => e.cube === shown))
						this.reflSpare.push(shown);
					this.showCube(kept.cube, kept.at);
					this.reflAt = kept.at;
					this.reflShown = key;
					return;
				}
			}
			// The first cube into the one read; after it, a cube of its own.
			const cube = this.reflEver ? (this.reflSpare.pop() ?? this.newCube()) : shown;
			this.reflFill = { key, at: [...camera.eye], cube, face: 0 };
		}
		const fill = this.reflFill;
		const until = this.reflEver ? fill.face + 1 : 6;
		const faces = probeFaces(fill.at, true);
		this.redrawn.probeFaces += until - fill.face;
		// The solid parts' Decals and Textures go on each face too: the image
		// program's lighting set for this camera, its view swapped per face.
		const images =
			this.imageVao && passesOf(this.render.features).images
				? imageOrder(this.imageList, "solid", fill.at, (asset) => this.imageTextures.has(asset))
				: [];
		if (images.length > 0) this.use(this.imageProgram, camera);
		this.use(this.reflProgram, camera);
		this.usualDepth(true);
		gl.depthFunc(gl.LESS);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflFbo);
		gl.viewport(0, 0, PROBE_SIZE, PROBE_SIZE);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.clearColor(0, 0, 0, 0);
		gl.clearDepth(1);
		const culled = this.runs;
		for (let k = fill.face; k < until; k++) {
			const face = faces[k];
			gl.framebufferTexture2D(
				gl.FRAMEBUFFER,
				gl.COLOR_ATTACHMENT0,
				gl.TEXTURE_CUBE_MAP_POSITIVE_X + k,
				fill.cube,
				0,
			);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			gl.uniformMatrix4fv(this.reflProgram.viewProj, false, face);
			// The chunks this face sees, of every part: as mapSolids, its four sides.
			const planes = sidePlanes(face);
			this.runs = new Map();
			for (const d of this.draws)
				if (d.chunks)
					this.runs.set(
						d,
						visibleRuns(d.chunks, (c) => boxInView(planes, c.min, c.max), WEBGL2_RUN_GAP),
					);
			// The grass is the camera's alone.
			if (this.grassDraw) this.runs.set(this.grassDraw, []);
			this.solids();
			if (images.length > 0) this.reflectImages(images, face);
		}
		this.runs = culled;
		fill.face = until;
		gl.framebufferTexture2D(
			gl.FRAMEBUFFER,
			gl.COLOR_ATTACHMENT0,
			gl.TEXTURE_CUBE_MAP_POSITIVE_X,
			null,
			0,
		);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.enable(gl.CULL_FACE);
		gl.viewport(0, 0, this.width, this.height);
		// Faces still to draw: the next frame, the cube read until now shown meanwhile.
		if (fill.face < 6) {
			this.onRedraw?.();
			return;
		}
		this.reflFill = null;
		this.reflEver = true;
		gl.activeTexture(gl.TEXTURE14);
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, fill.cube);
		gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
		gl.activeTexture(gl.TEXTURE0);
		// The cube read until now, where no cell keeps it, goes spare.
		if (fill.cube !== shown && ![...this.reflCache.values()].some((e) => e.cube === shown))
			this.reflSpare.push(shown);
		this.showCube(fill.cube, fill.at);
		this.reflAt = fill.at;
		if (fill.key !== null) {
			this.reflShown = fill.key;
			this.keepCube(fill.key, fill.cube, fill.at);
		}
	}

	/** A cube being drawn a face a frame: see drawReflections. */
	private reflFill: { key: string | null; at: number[]; cube: WebGLTexture; face: number } | null =
		null;
	/** Whether a whole cube has been drawn yet: until then, one is drawn whole. */
	private reflEver = false;

	/** The cube being drawn left part way: spare again, unless it is the one read. */
	private reflDropFill(): void {
		const fill = this.reflFill;
		if (!fill) return;
		if (fill.cube !== this.reflCube) this.reflSpare.push(fill.cube);
		this.reflFill = null;
	}
	private ids!: Program;
	private skyProgram!: Program;
	private lighting!: LightingParams;
	/** What is drawn over the place to work with it: see gizmoDraw.ts. */
	private marks!: GizmosGl;
	private sceneBuffers: WebGLBuffer[] = [];
	/** The adornments' draws, those against the depth first: see adornments.ts. */
	private adornList: {
		vao: WebGLVertexArrayObject;
		buffer: WebGLBuffer;
		indexCount: number;
		count: number;
		top: boolean;
	}[] = [];
	/** What adornList was made from. */
	private adornFrom: PlaceScene["adornments"];
	/** Whether any of them is tested against the place's depth. */
	private adornDepth = false;
	/** Those were drawn this frame, into the place's target before its composite. */
	private adornDepthDrawn = false;
	/** Their program, once linked: see drawAdornments. */
	private adornProgram: Program | null = null;
	/** Each shape's mesh, made once the place has an adornment of it. */
	private adornMeshes = new Map<
		string,
		{ vertices: WebGLBuffer; indices: WebGLBuffer; indexCount: number }
	>();
	/** `type` is 16 bits an index for the shapes made here, 32 for a mesh. */
	private draws: {
		vao: WebGLVertexArrayObject;
		indexCount: number;
		type: number;
		count: number;
		/** What a wireframe's edges are found from, and its edges once asked for. */
		wire: WireSource;
		/** The solid parts' chunks, for culling: see culling.ts. */
		chunks?: Chunk[];
		/** The rows in its instances and where the scene has them, for a drag to move them there: see moveRows. */
		rows?: RowList;
		/** A block of terrain or its water, whose row is no box: see surfaceTriangles. */
		ground?: boolean;
	}[] = [];
	private clear: {
		vao: WebGLVertexArrayObject;
		indexCount: number;
		type: number;
		count: number;
		/** What a wireframe's edges are found from, and its edges once asked for. */
		wire: WireSource;
		instances: WebGLBuffer;
		source: Float32Array;
		sorted: Float32Array;
		rows?: RowList;
		/** Its rows have moved (moveRows): sorted again though the camera has not moved. */
		resort?: boolean;
	}[] = [];
	private clearEye: number[] | null = null;
	/** See-through Glass: its depth first, then its colour, so nothing see-through shows behind it. */
	private glass: {
		vao: WebGLVertexArrayObject;
		indexCount: number;
		type: number;
		count: number;
		/** What a wireframe's edges are found from, and its edges once asked for. */
		wire: WireSource;
		/** Its chunks, as the solid parts': see culling.ts. */
		chunks?: Chunk[];
		rows?: RowList;
	}[] = [];
	private glassHides = true;
	/** Its tint's program, once linked: see FS_GLASS_TINT. */
	private glassTintProgram: Program | null = null;
	/**
	 * Fully transparent parts a Highlight covers, drawn only into the
	 * highlights' mask, with "Transparent parts show Highlight" on.
	 */
	private ghosts: Draw[] = [];
	/** The draws with a part a Highlight covers: drawn into the highlights' mask. */
	private hlDraws: Draw[] = [];
	/** The highlights' rows (see FS_HL_MASK) and colours; null, none in the place. */
	private hl: {
		rows: WebGLTexture;
		count: number;
		fill: Float32Array;
		outline: Float32Array;
		onTop: boolean;
		occluded: boolean;
	} | null = null;
	/** The mask, its depth and the rows' nearest, made when first drawn: see drawHighlightMask. */
	private hlTargets: {
		width: number;
		height: number;
		mask: WebGLTexture;
		depth: WebGLRenderbuffer;
		fbo: WebGLFramebuffer;
		rows: WebGLTexture;
		rowsFbo: WebGLFramebuffer;
	} | null = null;
	private hlPrograms: { mask: Program; rows: WebGLProgram; over: WebGLProgram } | null = null;
	/** What Outline Silhouette lines; null, none. See silhouette.ts. */
	private silhouette: Silhouette | null = null;
	/** Its rows by id (FS_HL_MASK's hlRows), and the draws that hold one: found once a selection and a scene. */
	private sil: {
		picked: ReadonlySet<number>;
		hover: ReadonlySet<number>;
		rows: WebGLTexture;
		count: number;
		draws: unknown;
		lists: Draw[];
	} | null = null;
	/** Its mask and the mask's depth at the view's size, and its programs, made when first drawn. */
	private silTargets: {
		width: number;
		height: number;
		mask: WebGLTexture;
		depth: WebGLRenderbuffer;
		fbo: WebGLFramebuffer;
	} | null = null;
	private silPrograms: { mask: Program; over: WebGLProgram } | null = null;
	/** Its programs did not build: not tried again. */
	private silFailed = false;
	/** This frame's: where the mask was drawn, for the line; null, nothing to line. */
	private silRect: PixelRect | null = null;
	/**
	 * The place's depth, copied from the scene's target before the composite
	 * lets it go, for what is drawn over it to be tested against (gizmosGl.ts);
	 * and whether this frame copied it.
	 */
	private marksDepth: {
		width: number;
		height: number;
		tex: WebGLTexture;
		fbo: WebGLFramebuffer;
	} | null = null;
	private marksDepthNow = false;
	private scene?: PlaceScene;
	// The glow: what gives light drawn small, blurred, and added over the
	// finished frame, which is drawn off screen first for it.
	private glowing = false;
	private glowProgram!: Program;
	private blurProgram!: Program;
	private downProgram!: Program;
	private compositeProgram!: Program;
	private sceneFbo!: WebGLFramebuffer;
	private sceneColour!: WebGLRenderbuffer;
	private sceneDepth!: WebGLRenderbuffer;
	private frameFbo!: WebGLFramebuffer;
	private frameTex!: WebGLTexture;
	/**
	 * Unsampled, the place is drawn straight into frameTex, which is what the
	 * glow and the composite read: the full-size copy from the scene's target
	 * into it, once or twice a frame, is not made.
	 */
	private sceneIsFrame = false;
	/** The frame blurred across, on its way to being blurred down: a BlurEffect. */
	private acrossFbo!: WebGLFramebuffer;
	private acrossTex!: WebGLTexture;
	/**
	 * The glow's source, drawn after the place against the place's own depth
	 * (drawGlowSources): its colour at the place's samples, resolved into
	 * acrossTex where they are more than one, drawn into it where not.
	 */
	private glowSrcFbo!: WebGLFramebuffer;
	private glowSrcColour!: WebGLRenderbuffer;
	/** The solid parts' draws holding a part that glows, and their chunks that do. */
	private glowDraws: WebGl2View["draws"] = [];
	private glowChunks = new WeakSet<Chunk>();
	/** This frame draws what glows with the place: see glowSolids. */
	private glowNow = false;
	/** Where the glowing parts are, see-through ones too, moved with a drag's rows: see glowInView. */
	private glowAt: Record<"spheres" | "boxes", { neon: Float32Array; lava: Float32Array }> = {
		spheres: { neon: new Float32Array(0), lava: new Float32Array(0) },
		boxes: { neon: new Float32Array(0), lava: new Float32Array(0) },
	};
	/** This frame's test for a box being drawn (cull's): the glow's source keeps to it. */
	private seenNow: ((min: readonly number[], max: readonly number[]) => boolean) | null = null;
	private postOn = true;

	/** The glow the place's BloomEffect asks for: see `glowShape`. */
	private shape: GlowShape = glowShape(undefined, false);
	setPostEffects(on: boolean): void {
		this.postOn = on;
	}

	/** The quality level's render distance and sun shadows. */
	private quality: ViewQuality = FULL_QUALITY;
	setQuality(quality: ViewQuality): void {
		const coarse = this.quality.glowCoarse === true;
		this.quality = quality;
		this.grass.quality = quality.grass ?? null;
		this.weatherQ = quality.weather ?? null;
		if (hasSoftCascade(quality) !== this.softLayer) this.remakeCascades();
		// The glow's targets sized again for the screen: see ViewQuality.glowCoarse.
		if (this.gl && (quality.glowCoarse === true) !== coarse) {
			this.glowSize = [0, 0];
			this.sizeGlow();
		}
	}

	/** The Rendering panel's mode and switches: see `RenderSettings`. */
	private render: RenderSettings = DEFAULT_RENDER;

	setRender(render: RenderSettings): void {
		// Thin parts' switch changes what the near sky maps hold: draw them again.
		// What the near maps and the lighting cells hold changed: draw them again.
		const held = (r: RenderSettings) =>
			`${passesOf(r.features).thinParts} ${featureBits(r.features) & (FEATURE_BIT.skyShadows | FEATURE_BIT.nearSky)}`;
		if (held(render) !== held(this.render)) this.nearCentre = null;
		if (render.features !== this.render.features) this.reflStale();
		// A light kind switched on or off: the lights the shaders walk, again
		// (lightsOfKinds), and the grid filled again whole; the rest of the
		// switches leave what it holds as it was, as WebGpuView's.
		const kinds = (f: RenderFeatures) =>
			`${featureOn(f, "pointLights")} ${featureOn(f, "spotLights")} ${featureOn(f, "surfaceLights")}`;
		const kindsChanged = kinds(render.features) !== kinds(this.render.features);
		if (kindsChanged) this.gridStale = true;
		// Far light grid: the cascades past the first three, or none (lightGridCascades).
		const far = featureOn(render.features, "farLightGrid");
		if (far !== this.gridFar) {
			this.gridFar = far;
			this.gridStale = true;
		}
		const smallChanged =
			featureOn(render.features, "smallPartsTest") !==
			featureOn(this.render.features, "smallPartsTest");
		this.render = render;
		// Chunks by size, or no longer: the parts sorted again, as after an edit.
		if (smallChanged && this.scene) this.setScene(this.scene);
		if (kindsChanged && this.lightKey !== -1) this.setLights(this.kindLights());
	}

	/** This frame's draw calls, instances and triangles, and the last frame's. */
	private tally = { draws: 0, instances: 0, triangles: 0 };
	private lastTally = { draws: 0, instances: 0, triangles: 0 };
	private cpuMs = 0;

	/** WebGL2 does not time the GPU here. */
	stats(): RenderStats {
		const fx = this.effects?.last;
		return {
			...this.lastTally,
			culled: this.culled,
			beams: fx?.beams ?? 0,
			particles: fx?.particles ?? 0,
			cpu: this.cpuMs,
			gpu: null,
			memory: this.memory.use(
				canvasBytes(
					this.gl?.drawingBufferWidth ?? 0,
					this.gl?.drawingBufferHeight ?? 0,
					this.samples === 4 ? 4 : 1,
				),
			),
			...(this.particleHalf || this.particleAuto
				? {
						particleFrames: {
							...this.particleFrames,
							...(this.particleAuto ? { cover: fx?.cover ?? 0 } : {}),
						},
					}
				: {}),
		};
	}

	/** What the view has made on the GPU: see gpuMemory.ts. */
	private readonly memory = new GpuMemory();

	/** The place's Beams and ParticleEmitters: see `effectsGl.ts`. */
	private effects?: GlEffects;

	// -- Particle resolution's half-size layer ---------------------------------------

	/** Particle resolution Half: effects drawn at half size, where the frame has a pass of its own. */
	private particleHalf = false;
	/** The layer, its depth, the frame's depth as a texture, and the passes that use them. */
	private fxLayer: {
		width: number;
		height: number;
		/** The frame's size it was made for. */
		full: [number, number];
		fbo: WebGLFramebuffer;
		colour: WebGLTexture;
		depth: WebGLRenderbuffer;
		fullFbo: WebGLFramebuffer;
		fullDepth: WebGLTexture;
	} | null = null;
	private fxPrograms: { down: Program; up: Program; vao: WebGLVertexArrayObject } | null = null;

	setParticleHalf(on: boolean): void {
		if (on === this.particleHalf) return;
		this.particleHalf = on;
		if (!on && !this.autoHalf.half) this.dropFxLayer();
		this.onRedraw?.();
	}

	/** Particle resolution Automatic: see particleAuto.ts, and WebGpuView's. */
	private particleAuto = false;
	private autoHalf = new ParticleAuto();
	/** See RenderStats.particleFrames. */
	private particleFrames = { half: 0, full: 0 };

	setParticleAuto(on: boolean): void {
		if (on === this.particleAuto) return;
		this.particleAuto = on;
		this.autoHalf.reset();
		if (!on && !this.particleHalf) this.dropFxLayer();
		this.onRedraw?.();
	}

	/** Whether this frame draws the effects at half size: Half, or Automatic by the last frame's cover. Once a frame. */
	private particleHalfNow(): boolean {
		if (this.particleHalf) return true;
		if (!this.particleAuto) return false;
		const was = this.autoHalf.half;
		const half = this.autoHalf.update(this.effects?.last.cover ?? 0, performance.now());
		if (was && !half) this.dropFxLayer();
		return half;
	}

	private dropFxLayer(): void {
		const l = this.fxLayer;
		if (!l || !this.gl) return;
		const gl = this.gl;
		gl.deleteFramebuffer(l.fbo);
		gl.deleteFramebuffer(l.fullFbo);
		gl.deleteTexture(l.colour);
		gl.deleteTexture(l.fullDepth);
		gl.deleteRenderbuffer(l.depth);
		this.fxLayer = null;
	}

	/** The layer's targets, made again for a new frame size. */
	private makeFxLayer(): NonNullable<WebGl2View["fxLayer"]> {
		const gl = this.gl;
		const width = Math.max(1, Math.ceil(this.width / 2));
		const height = Math.max(1, Math.ceil(this.height / 2));
		const was = this.fxLayer;
		if (was && was.full[0] === this.width && was.full[1] === this.height) return was;
		this.dropFxLayer();
		const colour = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, colour);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const depth = gl.createRenderbuffer()!;
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, this.depthFormat(), width, height);
		const fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		// The frame's depth, resolved where it has samples, to be read.
		const fullDepth = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, fullDepth);
		gl.texStorage2D(gl.TEXTURE_2D, 1, this.depthFormat(), this.width, this.height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		const fullFbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fullFbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, fullDepth, 0);
		gl.bindTexture(gl.TEXTURE_2D, null);
		this.fxLayer = {
			width,
			height,
			full: [this.width, this.height],
			fbo,
			colour,
			depth,
			fullFbo,
			fullDepth,
		};
		return this.fxLayer;
	}

	/**
	 * Beams and particles at half the frame's size across and down, as
	 * WebGpuView's drawHalfEffects: against the frame's depth made half size,
	 * the nearest of each four, into a layer of their own, laid over the
	 * frame, smoothed. Their blend is premultiplied, so one blend lays it over.
	 */
	private drawHalfEffects(camera: Camera, into: WebGLFramebuffer | null): void {
		const gl = this.gl;
		const l = this.makeFxLayer();
		this.fxPrograms ??= {
			down: this.link(VS_FULL, FS_FX_DEPTH),
			up: this.link(VS_FULL, FS_FX_UP),
			vao: gl.createVertexArray()!,
		};
		const p = this.fxPrograms;
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, into);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, l.fullFbo);
		gl.blitFramebuffer(
			0,
			0,
			this.width,
			this.height,
			0,
			0,
			this.width,
			this.height,
			gl.DEPTH_BUFFER_BIT,
			gl.NEAREST,
		);
		gl.bindFramebuffer(gl.FRAMEBUFFER, l.fbo);
		gl.viewport(0, 0, l.width, l.height);
		gl.disable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.ALWAYS);
		gl.depthMask(true);
		gl.colorMask(false, false, false, false);
		gl.useProgram(p.down.program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, l.fullDepth);
		gl.uniform1i(gl.getUniformLocation(p.down.program, "depthIn"), 0);
		gl.uniform1f(
			gl.getUniformLocation(p.down.program, "greater"),
			this.nearer === gl.GREATER ? 1 : 0,
		);
		gl.bindVertexArray(p.vao);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
		gl.colorMask(true, true, true, true);
		gl.depthFunc(this.nearer);
		gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
		this.drawEffects(camera);
		gl.bindFramebuffer(gl.FRAMEBUFFER, into);
		gl.viewport(0, 0, this.width, this.height);
		gl.disable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		gl.useProgram(p.up.program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, l.colour);
		gl.uniform1i(gl.getUniformLocation(p.up.program, "layer"), 0);
		gl.bindVertexArray(p.vao);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.disable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
	}

	private drawEffects(camera: Camera): void {
		// A WeatherEffect's falling, before the place's own effects: see drawWeather.
		this.drawWeather(camera);
		const fx = this.effects;
		if (!fx) return;
		const show = passesOf(this.render.features);
		const on = { beams: show.beams, particles: show.particles };
		// Beams and particles past the render distance are not drawn, as parts are not.
		fx.reach = this.quality.distance;
		fx.cover = this.particleAuto;
		fx.draw(
			camera,
			this.width,
			this.height,
			this.lighting && this.water.underLight(this.lighting, camera.eye),
			this.render,
			on,
			performance.now() / 1000,
		);
		this.tally.draws += fx.last.draws;
		this.tally.triangles += fx.last.quads * 2;
	}

	animates(): boolean {
		return (
			(this.effects?.last.moving ?? false) ||
			this.occlusionStale ||
			(passesOf(this.render.features).clouds && cloudsDrift(this.lighting?.clouds)) ||
			// Waves moving: each frame differs from the last.
			this.water.moving() ||
			// Grass swaying in the GlobalWind preview: so does it.
			this.grass.swaying() ||
			// A MistEffect's wisps drifting.
			mistMoves(this.lighting?.mist) ||
			// A WeatherEffect falling, or ringing wet surfaces.
			this.weatherMoving() ||
			// A held re-centre: frames go on until the camera has rested and it is drawn.
			this.nearWaiting ||
			this.terrainHeld ||
			(antialiasInfo(this.antialias).pass === "taa" && this.still.settling)
		);
	}

	// -- antialiasing by a pass over the frame: see antialias.ts --------------------------

	/** Where the frame is drawn: the passes' input while one is on, else the canvas. */
	private outFbo: WebGLFramebuffer | null = null;
	private aaFbo: WebGLFramebuffer | null = null;
	private aaColour: WebGLTexture | null = null;
	private aaDepth: WebGLRenderbuffer | null = null;
	private aaEdges: { tex: WebGLTexture; fbo: WebGLFramebuffer } | null = null;
	private aaWeights: { tex: WebGLTexture; fbo: WebGLFramebuffer } | null = null;
	private aaHistory: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] = [];
	private aaHistoryRead = 0;
	private aaArea: WebGLTexture | null = null;
	private aaSearch: WebGLTexture | null = null;
	private aaPrograms: Partial<Record<keyof typeof AA_GLSL, WebGLProgram>> = {};
	private still = new StillFrames();
	private jitter: [number, number] = [0, 0];
	private taaWeight = 1;

	/** The passes' programs, and SMAA's tables once they are unpacked; the targets come with resize. */
	private makeAntialias(): void {
		const gl = this.gl;
		const pass = antialiasInfo(this.antialias).pass;
		if (pass === "none") return;
		const program = (fs: string) => {
			const compile = (type: number, src: string) => {
				const s = gl.createShader(type)!;
				gl.shaderSource(s, src);
				gl.compileShader(s);
				if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
					throw new Error(gl.getShaderInfoLog(s) ?? "antialiasing shader");
				return s;
			};
			const prog = gl.createProgram()!;
			gl.attachShader(prog, compile(gl.VERTEX_SHADER, AA_VS));
			gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
			gl.linkProgram(prog);
			if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
				throw new Error(gl.getProgramInfoLog(prog) ?? "antialiasing program");
			// The passes' textures on units of their own, past the ones the place keeps.
			gl.useProgram(prog);
			const names = ["colourTex", "edgesTex", "blendTex", "areaTex", "searchTex", "historyTex"];
			names.forEach((n, k) => gl.uniform1i(gl.getUniformLocation(prog, n), 16 + k));
			return prog;
		};
		const wanted: (keyof typeof AA_GLSL)[] =
			pass === "fxaa"
				? ["copy", "fxaa"]
				: pass === "smaa"
					? ["copy", "edges", "weights", "blend"]
					: ["copy", "taa"];
		for (const name of wanted) this.aaPrograms[name] = program(AA_GLSL[name]);
		if (pass === "smaa")
			void smaaTables().then(({ area, search }) => {
				const upload = (
					bytes: Uint8Array,
					size: { width: number; height: number },
					internal: number,
					format: number,
					filter: number,
				) => {
					const tex = gl.createTexture()!;
					gl.activeTexture(gl.TEXTURE16);
					gl.bindTexture(gl.TEXTURE_2D, tex);
					gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
					gl.texImage2D(
						gl.TEXTURE_2D,
						0,
						internal,
						size.width,
						size.height,
						0,
						format,
						gl.UNSIGNED_BYTE,
						bytes,
					);
					gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
					gl.bindTexture(gl.TEXTURE_2D, null);
					gl.activeTexture(gl.TEXTURE0);
					return tex;
				};
				this.aaArea = upload(area, SMAA_AREA, gl.RG8, gl.RG, gl.LINEAR);
				this.aaSearch = upload(search, SMAA_SEARCH, gl.R8, gl.RED, gl.NEAREST);
				this.onRedraw?.();
			});
	}

	/** The passes' targets, the canvas's size: the frame's, with depth, and SMAA's or TAA's own. */
	private makeAaTargets(): void {
		const gl = this.gl;
		const pass = antialiasInfo(this.antialias).pass;
		for (const t of [
			this.aaColour,
			this.aaEdges?.tex,
			this.aaWeights?.tex,
			...this.aaHistory.map((h) => h.tex),
		])
			if (t) gl.deleteTexture(t);
		for (const f of [
			this.aaFbo,
			this.aaEdges?.fbo,
			this.aaWeights?.fbo,
			...this.aaHistory.map((h) => h.fbo),
		])
			if (f) gl.deleteFramebuffer(f);
		if (this.aaDepth) gl.deleteRenderbuffer(this.aaDepth);
		this.aaColour = null;
		this.aaFbo = null;
		this.aaDepth = null;
		this.aaEdges = null;
		this.aaWeights = null;
		this.aaHistory = [];
		if (pass === "none") return;
		const texture = (internal: number, filter: number) => {
			const tex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE16);
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, internal, this.width, this.height);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.activeTexture(gl.TEXTURE0);
			return tex;
		};
		const target = (internal: number, filter: number) => {
			const tex = texture(internal, filter);
			const fbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
			return { tex, fbo };
		};
		const frame = target(gl.RGBA8, gl.LINEAR);
		this.aaColour = frame.tex;
		this.aaFbo = frame.fbo;
		this.aaDepth = gl.createRenderbuffer();
		gl.bindRenderbuffer(gl.RENDERBUFFER, this.aaDepth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.width, this.height);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.aaDepth);
		this.aaEdges = pass === "smaa" ? target(gl.RG8, gl.LINEAR) : null;
		this.aaWeights = pass === "smaa" ? target(gl.RGBA8, gl.LINEAR) : null;
		const half = gl.getExtension("EXT_color_buffer_float") !== null;
		this.aaHistory =
			pass === "taa" ? [0, 1].map(() => target(half ? gl.RGBA16F : gl.RGBA8, gl.NEAREST)) : [];
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.still.reset();
	}

	/** The pass over the frame, onto the canvas: FXAA's, SMAA's three, or TAA's average and its copy. */
	private antialiasPasses(): void {
		const gl = this.gl;
		const pass = antialiasInfo(this.antialias).pass;
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.disable(gl.CULL_FACE);
		gl.depthMask(false);
		gl.viewport(0, 0, this.width, this.height);
		const bind = (textures: (WebGLTexture | null)[]) =>
			textures.forEach((tex, k) => {
				gl.activeTexture(gl.TEXTURE16 + k);
				gl.bindTexture(gl.TEXTURE_2D, tex);
			});
		const run = (
			prog: WebGLProgram | undefined,
			into: WebGLFramebuffer | null,
			textures: (WebGLTexture | null)[],
		): boolean => {
			if (!prog) return false;
			gl.bindFramebuffer(gl.FRAMEBUFFER, into);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(prog);
			gl.uniform4f(
				gl.getUniformLocation(prog, "rt"),
				1 / this.width,
				1 / this.height,
				this.width,
				this.height,
			);
			gl.uniform1f(gl.getUniformLocation(prog, "taa"), this.taaWeight);
			bind(textures);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			return true;
		};
		const p = this.aaPrograms;
		const colour = this.aaColour;
		// The canvas, or the LensEffect's frame in its place.
		const shown = this.shownFbo;
		const copy = () => run(p.copy, shown, [colour]);
		if (pass === "fxaa") {
			if (!run(p.fxaa, shown, [colour])) copy();
		} else if (pass === "smaa") {
			if (
				!p.edges ||
				!p.weights ||
				!p.blend ||
				!this.aaArea ||
				!this.aaSearch ||
				!this.aaEdges ||
				!this.aaWeights
			)
				copy();
			else {
				run(p.edges, this.aaEdges.fbo, [colour]);
				run(p.weights, this.aaWeights.fbo, [
					null,
					this.aaEdges.tex,
					null,
					this.aaArea,
					this.aaSearch,
				]);
				run(p.blend, shown, [colour, null, this.aaWeights.tex]);
			}
		} else {
			const from = this.aaHistory[this.aaHistoryRead];
			const into = this.aaHistory[1 - this.aaHistoryRead];
			if (!p.taa || !from || !into) copy();
			else {
				run(p.taa, into.fbo, [colour, null, null, null, null, from.tex]);
				this.aaHistoryRead = 1 - this.aaHistoryRead;
				run(p.copy, shown, [into.tex]);
			}
		}
		bind([null, null, null, null, null, null]);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.depthMask(true);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
	}

	// -- the lighting cells: see SKY_CELL, and WebGpuView's fillCells ------------------

	private cellTex: WebGLTexture[] = [];
	private cellsRead = 0;
	private cellFbo: WebGLFramebuffer | null = null;
	private cellVao: WebGLVertexArrayObject | null = null;
	private cellProg?: Program;
	/** The cells' second step, and their own shares with a cell's border: see FS_CELL_OWN. */
	private cellAround?: Program;
	private cellOwn: WebGLTexture | null = null;

	/** Each lighting cell from the maps just drawn, into the cells not read; then read, on unit 13. */
	private fillCells(camera: Camera): void {
		const gl = this.gl;
		if (!this.cellProg) {
			this.cellProg = this.link(VS_CELL, FS_CELL_OWN);
			this.cellAround = this.link(VS_CELL, FS_CELL_AROUND);
			this.cellOwn = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_3D, this.cellOwn);
			gl.texStorage3D(
				gl.TEXTURE_3D,
				1,
				gl.R8,
				SKY_CELLS[0] + 2,
				SKY_CELLS[2] + 2,
				SKY_CELLS[1] + 2,
			);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.bindTexture(gl.TEXTURE_3D, null);
			this.cellFbo = gl.createFramebuffer();
			this.cellVao = gl.createVertexArray();
			for (let k = 0; k < 2; k++) {
				const t = gl.createTexture()!;
				gl.activeTexture(gl.TEXTURE13);
				gl.bindTexture(gl.TEXTURE_3D, t);
				gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, SKY_CELLS[0], SKY_CELLS[2], SKY_CELLS[1]);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
					gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
				this.cellTex.push(t);
			}
		}
		const target = this.cellTex[1 - this.cellsRead];
		// Unit 13 holds the cells read, never the ones drawn into.
		gl.activeTexture(gl.TEXTURE13);
		gl.bindTexture(gl.TEXTURE_3D, this.cellTex[this.cellsRead]);
		gl.activeTexture(gl.TEXTURE0);
		this.use(this.cellProg, camera);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.cellFbo);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(this.cellVao);
		// Each cell's own share, a cell's border round them, a slice a draw:
		// only the cells near a part (see cellSpans).
		const near = this.skyData.subarray(16 * SKY_LAYERS + 8, 16 * SKY_LAYERS + 12);
		const origin = [
			near[0] - (SKY_CELLS[0] * SKY_CELL) / 2,
			near[1] - (SKY_CELLS[1] * SKY_CELL) / 2,
			near[2] - (SKY_CELLS[2] * SKY_CELL) / 2,
		];
		const ownDims = [SKY_CELLS[0] + 2, SKY_CELLS[1] + 2, SKY_CELLS[2] + 2] as const;
		const own = this.scene
			? cellBlock(
					boxesWith(this.scene, this.terrainBoxes),
					origin.map((v) => v - SKY_CELL),
					ownDims,
					SKY_CELL,
					CELL_PAD,
				)
			: null;
		const ownSpans = own?.spans ?? [];
		this.cellsMarked = own ? own.marked / own.mask.length : 0;
		this.useMask(this.cellProg, own?.mask ?? null, ownDims, "own");
		const ownSlice = gl.getUniformLocation(this.cellProg.program, "cellSlice");
		gl.viewport(0, 0, SKY_CELLS[0] + 2, SKY_CELLS[2] + 2);
		gl.enable(gl.SCISSOR_TEST);
		for (let y = 0; y < SKY_CELLS[1] + 2; y++) {
			const s = ownSpans[y];
			if (!s) continue;
			gl.scissor(s.x0, s.z0, s.x1 - s.x0 + 1, s.z1 - s.z0 + 1);
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.cellOwn, 0, y);
			gl.uniform1f(ownSlice, y);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		// Then each the average round it, read from unit 0 for these draws alone.
		const around = this.cellAround!;
		gl.useProgram(around.program);
		gl.uniform1i(this.loc(around.program, "cellsOwn"), 0);
		const aroundSlice = this.loc(around.program, "cellSlice");
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_3D, this.cellOwn);
		gl.viewport(0, 0, SKY_CELLS[0], SKY_CELLS[2]);
		const spans = innerSpans(ownSpans, SKY_CELLS);
		for (let y = 0; y < SKY_CELLS[1]; y++) {
			const s = spans[y];
			if (!s) continue;
			gl.scissor(s.x0, s.z0, s.x1 - s.x0 + 1, s.z1 - s.z0 + 1);
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, 0, y);
			gl.uniform1f(aroundSlice, y);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.disable(gl.SCISSOR_TEST);
		gl.bindTexture(gl.TEXTURE_3D, null);
		gl.bindVertexArray(null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.width, this.height);
		gl.enable(gl.DEPTH_TEST);
		this.cellsRead = 1 - this.cellsRead;
		this.redrawn.skyCells++;
		gl.activeTexture(gl.TEXTURE13);
		gl.bindTexture(gl.TEXTURE_3D, this.cellTex[this.cellsRead]);
		gl.activeTexture(gl.TEXTURE0);
	}

	// -- the cells worth filling: see cellSpans ------------------------------------------

	/** The masks, one for each block's size, on MASK_UNIT while a fill reads one. */
	private masks: { own?: WebGLTexture; coarse?: WebGLTexture } = {};
	/** Whether this device has a unit for them; without, a fill draws only each slice's rectangle. */
	private maskAble = false;
	/** The share of the lighting cells last marked worth filling, for a profile. */
	cellsMarked = 0;

	/** `mask` into the program's cellMask on MASK_UNIT, or masked off where there is none or no unit for it. */
	private useMask(
		program: Program,
		mask: Uint8Array | null,
		dims: readonly [number, number, number],
		kind: "own" | "coarse",
		upload = true,
		first = 0,
	): void {
		const gl = this.gl;
		const on = this.maskAble && mask !== null;
		gl.useProgram(program.program);
		gl.uniform1f(this.loc(program.program, "masked"), on ? 1 : 0);
		if (!on) return;
		let tex = this.masks[kind];
		gl.activeTexture(gl.TEXTURE0 + MASK_UNIT);
		if (!tex) {
			tex = gl.createTexture()!;
			this.masks[kind] = tex;
			gl.bindTexture(gl.TEXTURE_3D, tex);
			gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, dims[0], dims[2], dims[1]);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		} else gl.bindTexture(gl.TEXTURE_3D, tex);
		// One byte a cell, 1 where marked: R8 reads it as 1/255, under a half, so
		// 255. `mask` may be some of the block's slices, from slice `first`: a
		// spread refill marks each frame's alone.
		if (upload) {
			const bytes = mask.map((v) => (v ? 255 : 0));
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
			gl.texSubImage3D(
				gl.TEXTURE_3D,
				0,
				0,
				0,
				first,
				dims[0],
				dims[2],
				mask.length / (dims[0] * dims[2]),
				gl.RED,
				gl.UNSIGNED_BYTE,
				bytes,
			);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		}
		gl.uniform1i(this.loc(program.program, "cellMask"), MASK_UNIT);
		gl.activeTexture(gl.TEXTURE0);
	}

	// -- the coarse cells: Ambient lighting's Grid past the lighting cells -------------

	/** Their first corner, and w 1 once filled for Grid: the shaders' skyCoarseAt. */
	private coarseAt = new Float32Array(4);
	private coarseProg?: Program;
	/** Whether this device has a unit for them (COARSE_UNIT); without, Grid reads the maps a tap each. */
	private coarseAble = false;

	/** The coarse cells, again where the parts moved or the camera crossed a step; dropped outside Grid. */
	private updateCoarse(camera: Camera, partsMoved: boolean): boolean {
		const want =
			this.ambientGrid && this.coarseAble && featureOn(this.render.features, "skyShadows");
		if (!want) {
			this.coarseAt[3] = 0;
			this.coarseFill = null;
			return false;
		}
		const origin = coarseOrigin(camera.eye);
		const filling = this.coarseFill;
		// The parts moved while a refill was under way: another once it is done.
		if (partsMoved && filling) filling.again = true;
		const there = filling ? filling.origin : [...this.coarseAt];
		const moved = origin.some((v, a) => v !== there[a]);
		if (!filling) {
			if (!partsMoved && !moved && this.coarseAt[3] > 0.5) return false;
			this.coarseFill = this.startCoarse(origin);
		} else if (moved) {
			// As WebGpuView's: finished, then filled again, unless barely begun or a jump.
			if (coarseRestarts(filling.origin, origin, filling.next))
				this.coarseFill = this.startCoarse(origin);
			else filling.again = true;
		}
		this.fillCoarse(camera);
		return true;
	}

	/** A coarse refill under way: where, the next slice, and whether the parts or the camera moved meanwhile. */
	private coarseFill: {
		origin: number[];
		next: number;
		again: boolean;
	} | null = null;
	/** The coarse cells' two textures: one read on COARSE_UNIT while the other is filled. */
	private coarseTexs: WebGLTexture[] = [];
	private coarseRead = 0;

	private startCoarse(origin: number[]): NonNullable<WebGl2View["coarseFill"]> {
		return { origin, next: 0, again: false };
	}

	/**
	 * SKY_COARSE_SLICES slices of the refill under way, a slice a draw, into
	 * the texture not read; read from once all are filled.
	 */
	private fillCoarse(camera: Camera): void {
		const gl = this.gl;
		const fill = this.coarseFill;
		if (!fill) return;
		if (!this.coarseProg) {
			this.coarseProg = this.link(VS_CELL, FS_COARSE);
			for (let k = 0; k < 2; k++) {
				const tex = gl.createTexture()!;
				gl.activeTexture(gl.TEXTURE0 + COARSE_UNIT);
				gl.bindTexture(gl.TEXTURE_3D, tex);
				gl.texStorage3D(
					gl.TEXTURE_3D,
					1,
					gl.R8,
					SKY_COARSE_CELLS[0],
					SKY_COARSE_CELLS[2],
					SKY_COARSE_CELLS[1],
				);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
					gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
				this.coarseTexs.push(tex);
			}
			gl.bindTexture(gl.TEXTURE_3D, this.coarseTexs[this.coarseRead]);
			gl.activeTexture(gl.TEXTURE0);
		}
		const target = this.coarseTexs[1 - this.coarseRead];
		this.use(this.coarseProg, camera);
		gl.uniform4f(
			this.loc(this.coarseProg.program, "skyCoarseFill"),
			fill.origin[0],
			fill.origin[1],
			fill.origin[2],
			1,
		);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.cellFbo);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(this.cellVao);
		const slice = this.loc(this.coarseProg.program, "cellSlice");
		gl.viewport(0, 0, SKY_COARSE_CELLS[0], SKY_COARSE_CELLS[2]);
		// Only the cells near a part (see cellSpans), marked a frame's slices at a time.
		const from = fill.next;
		const to = Math.min(SKY_COARSE_CELLS[1], from + SKY_COARSE_SLICES);
		const marked = this.scene
			? cellBlock(
					boxesWith(this.scene, this.terrainBoxes),
					[fill.origin[0], fill.origin[1] + from * SKY_COARSE_SIZE[1], fill.origin[2]],
					[SKY_COARSE_CELLS[0], to - from, SKY_COARSE_CELLS[2]],
					SKY_COARSE_SIZE,
					COARSE_PAD,
				)
			: null;
		this.useMask(this.coarseProg, marked?.mask ?? null, SKY_COARSE_CELLS, "coarse", true, from);
		gl.enable(gl.SCISSOR_TEST);
		for (let y = from; y < to; y++) {
			const s = marked?.spans[y - from];
			if (!s) continue;
			gl.scissor(s.x0, s.z0, s.x1 - s.x0 + 1, s.z1 - s.z0 + 1);
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, 0, y);
			gl.uniform1f(slice, y);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.disable(gl.SCISSOR_TEST);
		gl.bindVertexArray(null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.width, this.height);
		gl.enable(gl.DEPTH_TEST);
		fill.next = to;
		if (to < SKY_COARSE_CELLS[1]) {
			this.onRedraw?.();
			return;
		}
		// All filled: read from here on.
		this.coarseRead = 1 - this.coarseRead;
		gl.activeTexture(gl.TEXTURE0 + COARSE_UNIT);
		gl.bindTexture(gl.TEXTURE_3D, this.coarseTexs[this.coarseRead]);
		gl.activeTexture(gl.TEXTURE0);
		this.coarseAt.set([...fill.origin, 1]);
		this.redrawn.coarseCells++;
		this.coarseFill = fill.again ? this.startCoarse(coarseOrigin(camera.eye)) : null;
		if (this.coarseFill) this.onRedraw?.();
	}

	// -- occlusion: the solid parts' distances, small, read back a frame late -------

	private far: {
		dist: Program;
		cells: WebGLProgram;
		cellsSize: WebGLUniformLocation | null;
		vao: WebGLVertexArrayObject;
		distFbo: WebGLFramebuffer;
		distTex: WebGLTexture;
		distDepth: WebGLRenderbuffer;
		cellFbo: WebGLFramebuffer;
		cellTex: WebGLTexture;
		pbo: WebGLBuffer;
		size: number[];
		cols: number;
		rows: number;
		/** The read under way: its fence, and the view it was drawn from. */
		pending: {
			fence: WebGLSync;
			vp: Float32Array;
			eye: number[];
			cols: number;
			rows: number;
			/** rowMoves when it was drawn. */
			moves: number;
		} | null;
	} | null = null;
	private cullView: { vp: Float32Array; eye: number[] } | null = null;
	private occlusionStale = false;
	/** The camera's eye frame to frame: occlusion's image is not made while it moves. */
	private eyes = new EyeTrack();
	private eyeMoving = true;
	/** Whether this frame's culling tests anything against occlusion's image. */
	private occludable = false;

	/** Takes up a read the GPU has finished, as the depth image for the next culling. */
	private pollFar(): void {
		const gl = this.gl;
		const pend = this.far?.pending;
		if (!this.far || !pend) return;
		const status = gl.getSyncParameter(pend.fence, gl.SYNC_STATUS);
		if (status !== gl.SIGNALED) return;
		gl.deleteSync(pend.fence);
		this.far.pending = null;
		const rgba = new Float32Array(pend.cols * pend.rows * 4);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.far.pbo);
		gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rgba);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
		// Read bottom row first; the image is top row first.
		const far = new Float32Array(pend.cols * pend.rows);
		for (let r = 0; r < pend.rows; r++)
			for (let c = 0; c < pend.cols; c++)
				far[r * pend.cols + c] = rgba[((pend.rows - 1 - r) * pend.cols + c) * 4];
		// Drawn before a drag last moved its rows: of parts where they no longer are.
		if (pend.moves !== this.rowMoves) return;
		this.depthImage = { cols: pend.cols, rows: pend.rows, far, viewProj: pend.vp, eye: pend.eye };
	}

	/**
	 * The solid parts in view, each pixel its distance from the eye, into a
	 * target of its own (WebGL2 cannot read the multisampled depth), made
	 * small and read back without waiting: see pollFar.
	 */
	private drawFar(camera: Camera): void {
		const gl = this.gl;
		if (!this.cullView || this.far?.pending) return;
		if (!this.far) {
			if (!gl.getExtension("EXT_color_buffer_float")) return;
			const cells = gl.createProgram()!;
			const compile = (type: number, src: string) => {
				const sh = gl.createShader(type)!;
				gl.shaderSource(sh, src);
				gl.compileShader(sh);
				gl.attachShader(cells, sh);
			};
			compile(gl.VERTEX_SHADER, VS_FULL_CELLS);
			compile(gl.FRAGMENT_SHADER, FS_FAR_CELLS);
			gl.linkProgram(cells);
			if (!gl.getProgramParameter(cells, gl.LINK_STATUS)) return;
			const tex = () => {
				const t = gl.createTexture()!;
				gl.bindTexture(gl.TEXTURE_2D, t);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
				return t;
			};
			this.far = {
				dist: this.link(VS, FS_DIST),
				cells,
				cellsSize: gl.getUniformLocation(cells, "size"),
				vao: gl.createVertexArray()!,
				distFbo: gl.createFramebuffer()!,
				distTex: tex(),
				distDepth: gl.createRenderbuffer()!,
				cellFbo: gl.createFramebuffer()!,
				cellTex: tex(),
				pbo: gl.createBuffer()!,
				size: [0, 0],
				cols: 0,
				rows: 0,
				pending: null,
			};
			gl.bindTexture(gl.TEXTURE_2D, null);
		}
		const f = this.far;
		const { cols, rows } = depthCells(this.width, this.height);
		if (f.size[0] !== this.width || f.size[1] !== this.height) {
			gl.bindTexture(gl.TEXTURE_2D, f.distTex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, this.width, this.height, 0, gl.RED, gl.FLOAT, null);
			gl.bindRenderbuffer(gl.RENDERBUFFER, f.distDepth);
			gl.renderbufferStorage(gl.RENDERBUFFER, this.depthFormat(), this.width, this.height);
			gl.bindFramebuffer(gl.FRAMEBUFFER, f.distFbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.distTex, 0);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, f.distDepth);
			f.size = [this.width, this.height];
		}
		if (f.cols !== cols || f.rows !== rows) {
			gl.bindTexture(gl.TEXTURE_2D, f.cellTex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, f.cellFbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.cellTex, 0);
			gl.bindBuffer(gl.PIXEL_PACK_BUFFER, f.pbo);
			gl.bufferData(gl.PIXEL_PACK_BUFFER, cols * rows * 16, gl.STREAM_READ);
			gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
			f.cols = cols;
			f.rows = rows;
		}
		gl.bindTexture(gl.TEXTURE_2D, null);
		// The distances, nearest kept by the depth test as the place's own.
		gl.bindFramebuffer(gl.FRAMEBUFFER, f.distFbo);
		gl.viewport(0, 0, this.width, this.height);
		gl.clearBufferfv(gl.COLOR, 0, [1e30, 0, 0, 0]);
		gl.clearDepth(this.farDepth);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		this.use(f.dist, camera);
		gl.uniform3fv(gl.getUniformLocation(f.dist.program, "eye"), camera.eye);
		this.solids();
		// Each cell the farthest over its pixels.
		gl.bindFramebuffer(gl.FRAMEBUFFER, f.cellFbo);
		gl.viewport(0, 0, cols, rows);
		gl.disable(gl.DEPTH_TEST);
		gl.useProgram(f.cells);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, f.distTex);
		gl.uniform1i(gl.getUniformLocation(f.cells, "dist"), 0);
		gl.uniform4f(f.cellsSize, this.width, this.height, cols, rows);
		gl.bindVertexArray(f.vao);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, f.pbo);
		gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.FLOAT, 0);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
		const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		if (fence)
			f.pending = {
				fence,
				vp: this.cullView.vp,
				eye: this.cullView.eye,
				cols,
				rows,
				moves: this.rowMoves,
			};
		gl.enable(gl.DEPTH_TEST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.width, this.height);
	}

	private count(draws: { indexCount: number; count: number }[]): void {
		for (const d of draws) {
			const n = this.shown(d);
			this.tally.instances += n;
			this.tally.triangles += (n * d.indexCount) / 3;
		}
	}

	/** Each solid draw's runs of instances the camera's passes draw: see culling.ts. */
	private runs = new Map<object, number[]>();
	/** The last frame's depth, small, for occlusion; and what culling left. */
	depthImage: DepthImage | null = null;
	private culled: { drawn: number; of: number } | null = null;

	/**
	 * Which of the solid parts' chunks the camera's passes draw: in view, and
	 * not hidden behind the last frame's solid parts. Found after the shadow
	 * and sky maps, which draw every part, and cleared when the frame is done.
	 */
	private cull(
		camera: Camera,
		draws: readonly { chunks?: Chunk[]; count: number; indexCount: number }[],
	): void {
		this.runs.clear();
		this.seenNow = null;
		const passes = passesOf(this.render.features);
		const distance = this.quality.distance;
		if (!passes.frustum && !passes.occlusion && distance === null) {
			this.culled = null;
			this.occlusionStale = false;
			return;
		}
		const vp = viewProjection(camera, this.width / this.height, true, true);
		const planes = sidePlanes(vp);
		this.pollFar();
		// Occlusion's image is made only where a draw is tested against it (see
		// occlusionTests), and not while the eye moves, which leaves it unusable.
		this.eyeMoving = this.eyes.moved(camera.eye);
		// Not with no perspective: see WebGpuView's cull.
		this.occludable =
			passes.occlusion &&
			!camera.ortho &&
			draws.some((d) => d.chunks && occlusionTests(d.indexCount));
		const depth =
			this.occludable && depthFits(this.depthImage, camera.eye) ? this.depthImage : null;
		this.cullView = { vp, eye: [...camera.eye] };
		// Drawn with another view's depth: draw again once this view's arrives.
		this.occlusionStale = this.occludable && !sameView(depth?.viewProj, vp);
		// Past the quality level's render distance nothing is drawn, as in Studio.
		const seen = (min: readonly number[], max: readonly number[], occlude = true) =>
			(distance === null || !boxBeyond(camera.eye, min, max, distance)) &&
			(!passes.frustum || boxInView(planes, min, max)) &&
			!(occlude && depth && boxHidden(depth, min, max));
		this.seenNow = (min, max) => seen(min, max, false);
		// A test switch (smallPartsTest): pixels a stud covers one stud away.
		const small = featureOn(this.render.features, "smallPartsTest")
			? this.height / 2 / Math.tan((camera.fovY ?? FOV) / 2)
			: 0;
		let drawn = 0;
		let of = 0;
		for (const draw of draws) {
			of += draw.count;
			if (!draw.chunks) {
				drawn += draw.count;
				continue;
			}
			// Only a shape of many triangles is tested for occlusion; the rest keep their runs whole.
			const occlude = occlusionTests(draw.indexCount);
			const runs = visibleRuns(
				draw.chunks,
				(c) => seen(c.min, c.max, occlude) && !(small > 0 && chunkSmall(c, vp, small)),
				WEBGL2_RUN_GAP,
			);
			this.runs.set(draw, runs);
			for (let i = 1; i < runs.length; i += 2) drawn += runs[i];
		}
		// The see-through parts one by one, in the order they are drawn, back to front.
		this.sortClear(sortedFrom(camera));
		for (const c of this.clear) {
			of += c.count;
			const runs = rowRuns(c.sorted, c.count, seen);
			this.runs.set(c, runs);
			for (let i = 1; i < runs.length; i += 2) drawn += runs[i];
		}
		this.culled = { drawn, of };
	}

	/** How many of a draw's instances this frame draws. */
	private shown(draw: { count: number }): number {
		const runs = this.runs.get(draw);
		if (!runs) return draw.count;
		let n = 0;
		for (let i = 1; i < runs.length; i += 2) n += runs[i];
		return n;
	}

	/**
	 * Draws a draw's runs, or all of it: WebGL2 has no first instance to start
	 * a draw at, so each run points the instance attributes `first` rows on,
	 * and they are pointed back after.
	 */
	private drawRuns(
		vao: WebGLVertexArrayObject,
		instances: WebGLBuffer,
		key: object,
		mode: number,
		indexCount: number,
		type: number,
		count: number,
	): void {
		const gl = this.gl;
		gl.bindVertexArray(vao);
		const runs = this.runs.get(key);
		if (!runs) {
			gl.drawElementsInstanced(mode, indexCount, type, 0, count);
			this.tally.draws++;
			return;
		}
		if (runs.length === 0) return;
		gl.bindBuffer(gl.ARRAY_BUFFER, instances);
		for (let i = 0; i < runs.length; i += 2) {
			this.pointInstances(runs[i]);
			gl.drawElementsInstanced(mode, indexCount, type, 0, runs[i + 1]);
		}
		this.pointInstances(0);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		this.tally.draws += runs.length / 2;
	}

	/** The bound VAO's instance attributes, `first` rows into the bound buffer: as vao() sets them. */
	private pointInstances(first: number): void {
		const gl = this.gl;
		const stride = SCENE_STRIDE * 4;
		const base = first * stride;
		for (let i = 0; i < 4; i++)
			gl.vertexAttribPointer(2 + i, 3, gl.FLOAT, false, stride, base + i * 12);
		gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, stride, base + 48);
		gl.vertexAttribIPointer(7, 1, gl.UNSIGNED_INT, stride, base + 52);
		gl.vertexAttribIPointer(8, 1, gl.UNSIGNED_INT, stride, base + 56);
	}

	/** Wireframe only: each draw's edges, found the first time they are asked for. */
	private wireProgram?: Program;
	private edgeCache = new WeakMap<object, Uint32Array>();
	private drawWires(
		camera: Camera,
		draws: { count: number; indexCount: number; wire: WireSource }[],
	): void {
		const gl = this.gl;
		this.wireProgram ??= this.link(VS, FS_WIRE);
		this.use(this.wireProgram, camera);
		gl.disable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		for (const d of draws) {
			const w = d.wire;
			if (!w.edges) {
				let found = this.edgeCache.get(w.mesh);
				if (!found) {
					found = featureEdges(w.mesh);
					this.edgeCache.set(w.mesh, found);
				}
				// Made with no VAO bound, so none takes its index buffer.
				gl.bindVertexArray(null);
				const eb = this.buffer(gl.ELEMENT_ARRAY_BUFFER, found);
				this.sceneBuffers.push(eb);
				w.edges = { vao: this.vao(w.vertices, w.instances, eb), count: found.length };
			}
			if (w.edges.count === 0) continue;
			this.drawRuns(w.edges.vao, w.instances, d, gl.LINES, w.edges.count, gl.UNSIGNED_INT, d.count);
		}
		gl.bindVertexArray(null);
		gl.disable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		this.count(draws);
	}
	private glowTex: WebGLTexture[] = [];
	private glowFbo: WebGLFramebuffer[] = [];
	private glowSize: [number, number] = [0, 0];
	private pickFbo!: WebGLFramebuffer;
	private pickColour!: WebGLRenderbuffer;
	private pickDepth!: WebGLRenderbuffer;
	private width = 1;
	private height = 1;

	private canvas: HTMLCanvasElement | null = null;
	private outlineWidth = SELECT_WIDTH;
	/** The edge round it and the other marks. */
	private outlineEdge = STANDARD_GIZMOS.edge;
	private hideBehind = false;

	setOutline(width: number, hideBehind: boolean, edge = STANDARD_GIZMOS.edge): void {
		this.outlineWidth = width;
		this.outlineEdge = edge;
		this.hideBehind = hideBehind;
	}

	setGlassHides(on: boolean): void {
		if (on === this.glassHides) return;
		this.glassHides = on;
		if (this.scene) this.setScene(this.scene);
	}

	async init(
		canvas: HTMLCanvasElement,
		scene: PlaceScene,
		progress?: (shaders: number) => void,
	): Promise<void> {
		this.canvas = canvas;
		const gl = canvas.getContext("webgl2", {
			antialias: this.samples === 4,
			powerPreference: "high-performance",
			// Opaque, as WebGpuView's canvas is: with an alpha channel, the
			// browser blends the whole canvas over the page each frame, a cost
			// no setting of ours lowers. An iPad's WebGL2 held at 44-45 frames
			// a second whatever the quality, the pixels or the draws (28 Nov 2026).
			alpha: false,
		});
		if (!gl) throw new Error("no WebGL2");
		this.gl = gl;
		const named = gl.getExtension("WEBGL_debug_renderer_info");
		this.direct3d11 =
			named !== null && /Direct3D11/.test(String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)));
		// A triangle's flat values from its first corner, as Metal takes them.
		// WebGL's own is the last, and Safari's Metal then rewrites the indices
		// of each draw from a program with flat values into buffers of its own.
		// Ours are the same at every corner (a part's id and look), so nothing
		// drawn changes.
		const provoking = gl.getExtension("WEBGL_provoking_vertex") as {
			FIRST_VERTEX_CONVENTION_WEBGL: number;
			provokingVertexWEBGL(convention: number): void;
		} | null;
		provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);
		// Before anything is made, so all of it is counted.
		trackWebGl2(gl, this.memory);
		this.nearer = gl.LESS;
		this.nearerOrEqual = gl.LEQUAL;
		const clip = gl.getExtension("EXT_clip_control") as ClipControl | null;
		if (clip) {
			clip.clipControlEXT(clip.LOWER_LEFT_EXT, clip.ZERO_TO_ONE_EXT);
			this.clipControl = clip;
			this.nearer = gl.GREATER;
			this.nearerOrEqual = gl.GEQUAL;
			this.farDepth = 0;
		}
		await this.linkAhead(progress);
		// The rest a while after the first frames, in the background: see LATER.
		setTimeout(() => this.linkLater(), LINK_LATER_MS);
		this.generic = this.link(VS, FS);
		this.main = this.generic;
		// The reflection cube's faces: the same shading, without reading the cube.
		this.reflProgram = this.link(
			VS,
			FS.replace("#version 300 es\n", "#version 300 es\n#define REFL_PASS\n"),
		);
		// The half-size pass: the lights alone, at the pass's pixels.
		this.lampProgram = this.link(
			VS,
			FS.replace("#version 300 es\n", "#version 300 es\n#define LAMP_PASS\n"),
		);
		this.lampAble =
			gl.getExtension("EXT_color_buffer_float") !== null &&
			(gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) as number) >= 28;
		this.coarseAble =
			(gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) as number) > COARSE_UNIT;
		this.maskAble = (gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) as number) > MASK_UNIT;
		this.makeReflections();
		this.makeAntialias();
		if (clip) this.pre = this.link(VS, FS_DEPTH);
		// The material table: the same for every frame, so set once.
		gl.useProgram(this.main.program);
		gl.uniform4fv(gl.getUniformLocation(this.main.program, "M[0]"), materialBlock());
		// The material textures, on unit 1 for good: the glow's passes use unit 0.
		gl.uniform1i(gl.getUniformLocation(this.main.program, "looks"), 1);
		for (const prog of [this.main, this.reflProgram, this.lampProgram]) {
			gl.useProgram(prog.program);
			gl.uniform4fv(gl.getUniformLocation(prog.program, "M[0]"), materialBlock());
			gl.uniform1i(gl.getUniformLocation(prog.program, "looks"), 1);
			// The Sky's images stay on unit 4 from the sky's pass; the cube on 14.
			gl.uniform1i(gl.getUniformLocation(prog.program, "reflSky"), 4);
			gl.uniform1i(gl.getUniformLocation(prog.program, "reflCube"), 14);
		}
		gl.useProgram(this.main.program);
		this.makeLooks(1);
		this.ids = this.link(VS, FS_ID);
		this.skyProgram = this.link(VS_SKY, FS_SKY);
		gl.useProgram(this.skyProgram.program);
		gl.uniform1i(gl.getUniformLocation(this.skyProgram.program, "skyImages"), 4);
		gl.uniform1i(gl.getUniformLocation(this.skyProgram.program, "sunImage"), 5);
		this.sunTexture = gl.createTexture()!;
		this.setSunImage(null);
		this.skyImages = gl.createTexture()!;
		this.setSky(null);
		this.imageProgram = this.link(VS_IMAGE, FS_IMAGE);
		this.effects = new GlEffects({
			gl,
			reversed: this.clipControl !== null,
			nearer: this.nearer,
			imageTexture: (asset) => this.imageTextures.get(asset),
		});
		gl.useProgram(this.imageProgram.program);
		gl.uniform1i(gl.getUniformLocation(this.imageProgram.program, "image"), 2);
		this.glowProgram = this.link(VS_GLOW, FS_GLOW);
		this.makeSkyMaps();
		this.makeCascades();
		this.setLights(undefined);
		gl.useProgram(this.glowProgram.program);
		gl.uniform4fv(gl.getUniformLocation(this.glowProgram.program, "M[0]"), materialBlock());
		gl.uniform1i(gl.getUniformLocation(this.glowProgram.program, "looks"), 1);
		this.blurProgram = this.link(VS_FULL, FS_BLUR);
		this.downProgram = this.link(VS_FULL, FS_DOWN);
		this.compositeProgram = this.link(VS_FULL, FS_COMPOSITE);
		gl.useProgram(this.compositeProgram.program);
		gl.uniform1i(gl.getUniformLocation(this.compositeProgram.program, "tex"), 0);
		gl.uniform1i(gl.getUniformLocation(this.compositeProgram.program, "frame"), 3);
		gl.uniform1i(gl.getUniformLocation(this.compositeProgram.program, "wide"), 11);
		this.sceneFbo = gl.createFramebuffer()!;
		this.sceneColour = gl.createRenderbuffer()!;
		this.sceneDepth = gl.createRenderbuffer()!;
		this.frameFbo = gl.createFramebuffer()!;
		this.frameTex = gl.createTexture()!;
		this.acrossFbo = gl.createFramebuffer()!;
		this.acrossTex = gl.createTexture()!;
		this.glowSrcFbo = gl.createFramebuffer()!;
		this.glowSrcColour = gl.createRenderbuffer()!;
		// Three half the view's size; the last two a quarter, for the wide blur (see sizeGlow).
		this.glowTex = Array.from({ length: 5 }, () => gl.createTexture()!);
		this.glowFbo = Array.from({ length: 5 }, () => gl.createFramebuffer()!);
		this.setScene(scene);
		this.marks = new GizmosGl(gl, {
			link: (vs, fs) => this.link(vs, fs).program,
			nearerOrEqual: this.nearerOrEqual,
			further: this.clipControl ? gl.LESS : gl.GREATER,
		});
		this.pickFbo = gl.createFramebuffer()!;
		this.pickColour = gl.createRenderbuffer()!;
		this.pickDepth = gl.createRenderbuffer()!;
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
		gl.enable(gl.CULL_FACE);
		this.resize(canvas.width, canvas.height);
		// Every program linked, ahead or here.
		progress?.(1);
	}

	// -- the light grid, as WebGpuView's: see GRID_READ and FS_GRID ---------------------

	/** The setting, Automatic resolved against the place's style: see autoLightGrid. */
	private gridSetting: number | null | "auto" = null;
	/** The finest cell, in studs; null, off. */
	private gridCell: number | null = null;
	/** The style the grid was filled for: its light falls as Soft's or Realistic's. */
	private gridSoft = false;
	/**
	 * Whether this device can draw the grid: its cells are half floats, which
	 * WebGL2 draws into only with EXT_color_buffer_float, and it needs texture
	 * units 22 to 24. Where it cannot, the grid stays off and every light is
	 * worked out at each pixel.
	 */
	private gridAble: boolean | null = null;
	private gridTex: [WebGLTexture, WebGLTexture] | null = null;
	private gridBlank: WebGLTexture | null = null;
	private gridFbo: WebGLFramebuffer | null = null;
	private gridVao: WebGLVertexArrayObject | null = null;
	private gridProg: Program | null = null;
	private gridFill: Record<
		"size" | "lo" | "count" | "occ" | "occTex" | "occCoarse" | "keep",
		WebGLUniformLocation | null
	> | null = null;
	/** Where each cascade stands now, its lowest cell in whole cells; null, not yet filled. */
	private gridOrigins: (number[] | null)[] = [];
	/** Cascades filled again whole after a jump, not read until they are: see GRID_WHOLE_BUDGET. */
	private gridHidden: boolean[] = [];
	/** Cascades to fill again where they stand, the parts having changed. */
	private gridRefill: boolean[] = [];

	/** Far light grid: the cascades past the first three (lightGridCascades). */
	private gridFar = true;
	/** The cascades' state, as planLightGrid and lightGridFilling read and change it. */
	private gridState(): LightGridState {
		return {
			origins: this.gridOrigins,
			hidden: this.gridHidden,
			refill: this.gridRefill,
			plan: this.gridPlan,
		};
	}

	/** Whether the light grid is still being filled where it is read: see lightGridFilling. */
	lightGridFilling(): boolean {
		if (!this.hasLights || !this.gridTex) return false;
		return lightGridFilling(this.gridState(), this.gridCell, this.gridStale, this.gridFar);
	}
	/** The lights or their switches changed: every cascade filled again. */
	private gridStale = true;
	/** The light grid's steps as the eye moves, filled a budget a frame: see GridFillPlan. */
	private gridPlan = new GridFillPlan();
	/** gridC's cascades, then gridInfo: see writeGridUniform. */
	private gridBlock = new Float32Array(4 * (LIGHT_GRID_CASCADES + 1));
	private gridLocations = new Map<
		WebGLProgram,
		Record<"a" | "b" | "c" | "info", WebGLUniformLocation | null>
	>();
	/** Whether the place has any PointLight, SpotLight or SurfaceLight: see setLights. */
	private hasLights = false;
	/** The place's lights, every kind: those of the kinds switched on are given the shaders (lightsOfKinds). */
	private sceneLights: readonly number[] | undefined;

	/** The place's lights of the kinds the switches have on. */
	private kindLights(): readonly number[] | undefined {
		const f = this.render.features;
		return lightsOfKinds(this.sceneLights, {
			point: featureOn(f, "pointLights"),
			spot: featureOn(f, "spotLights"),
			surface: featureOn(f, "surfaceLights"),
		});
	}
	/** What the place's parts fill, built when the grid first needs it: see occupancy.ts. */
	private occ: Occupancy | null = null;
	/** The cells round the finest cascade, on unit 24, wrapped round. */
	private occTex: WebGLTexture | null = null;
	/** The window's coarse level, on unit 15, and the mirror it is reduced from: see OccupancyCoarse. */
	private occCoarseTex: WebGLTexture | null = null;
	private occCoarse = new OccupancyCoarse();
	/** The occupancy window's lowest cell; null, to be uploaded whole. */
	private occAt: number[] | null = null;
	private occBuilding = false;
	/**
	 * What has been drawn again, counted since the view began: the reflection
	 * cube's faces, the near and whole place's sky maps, the sun's, the light
	 * grid's cells, and the lighting and coarse cells' refills. A benchmark
	 * reads them round a motion, and Smoothness round its slowest frame.
	 */
	private redrawn = {
		probeFaces: 0,
		nearMaps: 0,
		farMaps: 0,
		sunMaps: 0,
		lightGrid: 0,
		skyCells: 0,
		coarseCells: 0,
		particlesHalf: 0,
	};

	redraws(): Redrawn {
		return { ...this.redrawn };
	}

	setLightGrid(setting: number | null | "auto"): void {
		this.gridSetting = setting;
		this.applyLightGrid();
	}

	/** The grid the setting and the place's style come to, and whether its light is flat. */
	private applyLightGrid(): void {
		const soft = this.lighting?.soft === true;
		if (soft !== this.gridSoft) {
			this.gridSoft = soft;
			this.gridStale = true;
		}
		const gl = this.gl;
		let cell = autoLightGrid(this.gridSetting, soft);
		if (gl && cell !== null) {
			this.gridAble ??=
				gl.getExtension("EXT_color_buffer_float") !== null &&
				gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) >= 25;
			if (!this.gridAble) cell = null;
		}
		if (cell === this.gridCell || !gl) {
			this.writeGridUniform();
			return;
		}
		this.gridCell = cell;
		this.gridOrigins = [];
		this.gridHidden = [];
		this.gridRefill = [];
		this.gridStale = true;
		if (cell !== null && !this.gridTex) {
			const make = (unit: number) => {
				const t = gl.createTexture()!;
				gl.activeTexture(gl.TEXTURE0 + unit);
				gl.bindTexture(gl.TEXTURE_3D, t);
				gl.texStorage3D(
					gl.TEXTURE_3D,
					1,
					gl.RGBA16F,
					LIGHT_GRID_CELLS,
					LIGHT_GRID_CELLS,
					LIGHT_GRID_CELLS * LIGHT_GRID_CASCADES,
				);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
				// Repeats across, so the grid wraps round; up and down, gridLight blends itself.
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT);
				gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
				return t;
			};
			this.gridTex = [make(22), make(23)];
			gl.activeTexture(gl.TEXTURE0);
		}
		this.writeGridUniform();
		this.onRedraw?.();
	}

	/** Units 22 and 23 hold the grid, or a blank while there is none, so the place's shader always reads a texture. */
	private gridUnits(): void {
		if (this.gridTex || this.gridBlank) return;
		const gl = this.gl;
		this.gridBlank = gl.createTexture()!;
		for (const unit of [22, 23]) {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_3D, this.gridBlank);
		}
		gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 1, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null);
		gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.activeTexture(gl.TEXTURE0);
	}

	private gridAt(program: WebGLProgram) {
		let at = this.gridLocations.get(program);
		if (!at) {
			const gl = this.gl;
			at = {
				a: gl.getUniformLocation(program, "gridA"),
				b: gl.getUniformLocation(program, "gridB"),
				c: gl.getUniformLocation(program, "gridC"),
				info: gl.getUniformLocation(program, "gridInfo"),
			};
			this.gridLocations.set(program, at);
		}
		return at;
	}

	/** Where the cascades stand, and whether the grid is read: only once each is filled. */
	private writeGridUniform(): void {
		const block = this.gridBlock;
		block.fill(0);
		const cell = this.gridCell;
		let filled = cell !== null && this.hasLights && this.gridTex !== null;
		// A cascade hidden or not yet filled stands where no pixel is inside it:
		// the shaders read the next coarser past it, as past its edge.
		let ready = false;
		for (let k = 0; k < LIGHT_GRID_CASCADES; k++) {
			if (cell === null) continue;
			const at = this.gridOrigins[k];
			const size = cell * 2 ** k;
			if (!at || this.gridHidden[k]) {
				block.set([GRID_HIDDEN_AT, GRID_HIDDEN_AT, GRID_HIDDEN_AT, size], k * 4);
				continue;
			}
			ready = true;
			block.set([...at.map((c) => c * size), size], k * 4);
		}
		filled = filled && ready;
		block[LIGHT_GRID_CASCADES * 4] = filled ? 1 : 0;
		block[LIGHT_GRID_CASCADES * 4 + 1] = this.lighting?.soft ? 1 : 0;
	}

	/**
	 * The occupancy window round the finest cascade, its lowest cell at `at`:
	 * whole, or only the slabs it newly takes in (occupancyWrites).
	 */
	private syncOccupancy(at: number[]): void {
		const gl = this.gl;
		const n = OCC_SIZE;
		if (!this.occTex) {
			this.occTex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE24);
			gl.bindTexture(gl.TEXTURE_3D, this.occTex);
			gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, n, n, n);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			// Its coarse level, made with it, on unit 15.
			const m = OCC_COARSE_SIZE;
			this.occCoarseTex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE15);
			gl.bindTexture(gl.TEXTURE_3D, this.occCoarseTex);
			gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, m, m, m);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.activeTexture(gl.TEXTURE0);
		}
		// Built in a task of its own, never inside a frame: a large place's
		// parts take a while. The finest cascade is filled again with it.
		if (!this.occ) {
			const scene = this.scene;
			if (scene && !this.occBuilding) {
				this.occBuilding = true;
				setTimeout(() => {
					this.occBuilding = false;
					if (this.scene !== scene) return;
					this.occ = Occupancy.fromScene(scene, this.terrainFill);
					this.occAt = null;
					this.gridRefill[0] = true;
					this.onRedraw?.();
				}, 0);
			}
			return;
		}
		const writes = occupancyWrites(this.occ, this.occAt, at);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.activeTexture(gl.TEXTURE15);
		gl.bindTexture(gl.TEXTURE_3D, this.occCoarseTex);
		for (const piece of this.occCoarse.apply(writes))
			gl.texSubImage3D(
				gl.TEXTURE_3D,
				0,
				piece.to[0],
				piece.to[1],
				piece.to[2],
				piece.size[0],
				piece.size[1],
				piece.size[2],
				gl.RED,
				gl.UNSIGNED_BYTE,
				piece.bytes,
			);
		gl.activeTexture(gl.TEXTURE24);
		gl.bindTexture(gl.TEXTURE_3D, this.occTex);
		for (const piece of writes)
			gl.texSubImage3D(
				gl.TEXTURE_3D,
				0,
				piece.to[0],
				piece.to[1],
				piece.to[2],
				piece.size[0],
				piece.size[1],
				piece.size[2],
				gl.RED,
				gl.UNSIGNED_BYTE,
				piece.bytes,
			);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		gl.activeTexture(gl.TEXTURE0);
		this.occAt = [...at];
	}

	/**
	 * The light grid's cells that are due, as WebGpuView's fillLightGrid:
	 * every cascade when the lights or their switches changed; otherwise only
	 * the cells a cascade newly takes in as the eye moves (lightGridMove), and
	 * a whole cascade when the eye jumps past it, one a frame and only where
	 * `wholeAllowed`, the rest after. Whether any were filled.
	 */
	private fillLightGrid(camera: Camera, wholeAllowed: boolean): boolean {
		const cell = this.gridCell;
		if (cell === null || !this.gridTex || !this.hasLights) return false;
		const gl = this.gl;
		const stale = this.gridStale;
		this.gridStale = false;
		const dirty = this.gridDirty;
		this.gridDirty = [];
		const { jobs, more } = planLightGrid(
			this.gridState(),
			camera.eye,
			cell,
			stale,
			wholeAllowed,
			dirty,
			this.gridFar,
		);
		if (more) this.onRedraw?.();
		const n = LIGHT_GRID_CELLS;
		if (jobs.length === 0) return false;
		// What parts fill round the finest cascade, before its cells are filled:
		// round where it is going, while it steps.
		const finest = this.gridPlan.target(0) ?? this.gridOrigins[0];
		const occAt = finest
			? [finest[0] - OCC_MARGIN, finest[1] - OCC_MARGIN, finest[2] - OCC_MARGIN]
			: null;
		if (occAt) this.syncOccupancy(occAt);
		if (!this.gridProg) {
			this.gridProg = this.link(VS_CELL, FS_GRID);
			this.gridFbo = gl.createFramebuffer();
			this.gridVao = gl.createVertexArray();
			const at = (name: string) => gl.getUniformLocation(this.gridProg!.program, name);
			this.gridFill = {
				size: at("gSize"),
				lo: at("gLo"),
				count: at("gCount"),
				occ: at("gOcc"),
				occTex: at("occ"),
				keep: at("gKeep"),
				occCoarse: at("occCoarse"),
			};
		}
		const u = this.gridFill!;
		this.use(this.gridProg, camera);
		// The lights' units: use sets them only beside the sky's maps, which this does not read.
		const sky = this.skyAt(this.gridProg.program);
		gl.uniform1i(sky.lightData, 7);
		gl.uniform1i(sky.lightTable, 8);
		gl.uniform1i(sky.lightIndex, 9);
		gl.uniform1i(u.occTex, 24);
		gl.activeTexture(gl.TEXTURE24);
		gl.bindTexture(gl.TEXTURE_3D, this.occTex);
		gl.uniform1i(u.occCoarse, 15);
		gl.activeTexture(gl.TEXTURE15);
		gl.bindTexture(gl.TEXTURE_3D, this.occCoarseTex);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.gridFbo);
		gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
		gl.viewport(0, 0, LIGHT_GRID_CELLS, LIGHT_GRID_CELLS);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(this.gridVao);
		const soft = this.lighting?.soft ? 1 : 0;
		const boxes = this.scene ? boxesWith(this.scene, this.terrainBoxes) : null;
		for (const { k, region } of jobs) {
			const size = cell * 2 ** k;
			const keep = lightKeepLayers(boxes, region.min, region.count, size, n);
			// w: the finest cascade's cell, as GRID_FILL's lift reads it.
			gl.uniform4f(u.lo, region.min[0], region.min[1], region.min[2], cell);
			gl.uniform4f(u.count, region.count[0], region.count[1], region.count[2], 0);
			// Blocking and what each cell keeps: the finest cascade alone.
			const blocking = k === 0 && occAt && this.occ ? 1 : 0;
			gl.uniform4f(u.occ, occAt?.[0] ?? 0, occAt?.[1] ?? 0, occAt?.[2] ?? 0, blocking);
			for (let y = 0; y < region.count[1]; y++) {
				const up = region.min[1] + y;
				const layer = (((up % n) + n) % n) + k * n;
				gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.gridTex[0], 0, layer);
				gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, this.gridTex[1], 0, layer);
				gl.uniform4f(u.size, size, k, soft, up);
				gl.uniform4uiv(u.keep, keep[y]);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			this.redrawn.lightGrid += region.count[0] * region.count[1] * region.count[2];
		}
		gl.bindVertexArray(null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.width, this.height);
		gl.enable(gl.DEPTH_TEST);
		this.writeGridUniform();
		return true;
	}

	setLighting(lighting: LightingParams): void {
		this.lighting = lighting;
		// A WaterEffect's style for Terrain's water: see waterStyle.ts.
		this.water.effect = lighting.water ?? null;
		this.reflStale();
		this.applyLightGrid();
		const sun = lighting.sun.join(",");
		if (sun !== this.sunKey) {
			this.sunKey = sun;
			this.sunDirty = true;
		}
	}

	retuneEffects(effects: PlaceScene["effects"]): boolean {
		return this.effects?.retuneEffects(effects) ?? false;
	}

	setScene(scene: PlaceScene, moving = false): void {
		const gl = this.gl;
		for (const d of [...this.draws, ...this.clear, ...this.glass, ...this.ghosts]) {
			// Terrain's are kept, as they are not the scene's: see setTerrain.
			if (this.terrainOwn.has(d)) continue;
			gl.deleteVertexArray(d.vao);
			if (d.wire.edges) gl.deleteVertexArray(d.wire.edges.vao);
		}
		for (const b of this.sceneBuffers) gl.deleteBuffer(b);
		this.scene = scene;
		forgetSceneBox(scene);
		// The sky's maps again only when the parts moved, not for an edit to Lighting,
		// and not while a drag is moving them: once, when it is let go.
		const key = sceneFingerprint(scene);
		if (!moving && key !== this.skyKey) {
			this.skyKey = key;
			this.partsAnother();
		}
		this.sceneLights = scene.lights;
		this.setLights(this.kindLights());
		this.setImages(scene);
		this.effects?.setEffects(scene.effects);
		this.draws = [];
		this.clear = [];
		this.glass = [];
		this.clearEye = null;
		this.moved = null;
		this.glowing = sceneGlows(scene);
		this.glowAt = { spheres: glowSpheres(scene), boxes: glowBoxes(scene) };
		this.sceneBuffers = [];
		this.hlDraws = [];
		this.glowDraws = [];
		this.glowChunks = new WeakSet();
		const lit = new Set<number>();
		for (const h of scene.highlights ?? [])
			for (const id of [...h.parts, ...h.seeThrough]) lit.add(id);
		type Rows = { data: Float32Array; count: number };
		// Each kind's own shape; a MeshPart or FileMesh whose mesh is here draws it, the rest their box.
		const groups = partGroups(scene, {
			glassHides: this.glassHides,
			slots: this.meshes.keys(),
			glow: false,
			bySize: featureOn(this.render.features, "smallPartsTest"),
		});
		// The highlighted parts' rows, each with its mesh's reach: see highlightRect.ts.
		const hlSets: BoxRows[] = [];
		for (const group of groups) {
			const mesh = group.slot === null ? meshFor(group.kind) : this.meshes.get(group.slot);
			if (!mesh) continue;
			if (lit.size > 0) {
				const reach = meshReach(mesh.vertices);
				for (const rows of group.sets) hlSets.push({ ...rows, reach });
			}
			const type = mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
			for (const set of ["solid", "clear", "glass"] as const) {
				// The solid parts sorted into chunks of nearby parts, for culling.
				// Glass too; the see-through parts keep their order, and are culled one by one.
				const list = group[set];
				if (!list) continue;
				const { data, count, chunks } = list;
				const seeThrough = set === "clear";
				const vb = this.buffer(gl.ARRAY_BUFFER, mesh.vertices);
				const eb = this.buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
				const ib = this.buffer(gl.ARRAY_BUFFER, data);
				this.sceneBuffers.push(vb, eb, ib);
				// The list's rows are kept with its draw (`rows`), for a drag to move them where they are.
				const draw = {
					vao: this.vao(vb, ib, eb),
					indexCount: mesh.indices.length,
					type,
					count,
					wire: { mesh, vertices: vb, instances: ib },
					chunks,
					rows: list,
				};
				const made = seeThrough
					? { ...draw, instances: ib, source: data, sorted: new Float32Array(data.length) }
					: draw;
				if (seeThrough) this.clear.push(made as (typeof this.clear)[number]);
				else if (set === "glass") this.glass.push(made);
				else this.draws.push(made);
				if (rowsIn(data, count, lit)) this.hlDraws.push(made);
				if (set === "solid" && chunks && markGlowing(data, chunks, this.glowChunks))
					this.glowDraws.push(made);
			}
		}
		// Terrain's blocks after the parts, drawn by every pass as they are.
		for (const d of this.terrainOwn) this.draws.push(d);
		this.ghosts = [];
		const ghost = (
			mesh: { vertices: Float32Array; indices: Uint16Array | Uint32Array },
			rows: Rows,
		) => {
			if (rows.count === 0) return;
			// In neither of the scene's sets: a drag leaves them where they are (`from` null).
			if (lit.size > 0)
				hlSets.push({
					data: rows.data,
					count: rows.count,
					reach: meshReach(mesh.vertices),
					from: null,
				});
			const vb = this.buffer(gl.ARRAY_BUFFER, mesh.vertices);
			const eb = this.buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
			const ib = this.buffer(gl.ARRAY_BUFFER, rows.data);
			this.sceneBuffers.push(vb, eb, ib);
			this.ghosts.push({
				vao: this.vao(vb, ib, eb),
				indexCount: mesh.indices.length,
				type: mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
				count: rows.count,
				wire: { mesh, vertices: vb, instances: ib },
			});
		};
		const ghosts = scene.ghosts;
		if (ghosts)
			for (const kind of SCENE_KINDS) {
				if (kind !== "mesh") {
					ghost(meshFor(kind), ghosts[kind]);
					continue;
				}
				const split = splitByMesh(ghosts.mesh, (slot) => this.meshes.has(slot));
				ghost(meshFor("mesh"), split.rest);
				for (const [slot, mesh] of this.meshes) {
					const rows = split.meshes.get(slot);
					if (rows) ghost(mesh, rows);
				}
			}
		this.hlBoxes = highlightBoxes(hlSets, lit);
		this.hlSets = hlSets;
		this.hlIds = lit;
		this.setHighlights(scene.highlights);
		this.setAdornments(scene.adornments);
	}

	/** The adornments' draws, made again only when the scene's are others. */
	private setAdornments(adornments: PlaceScene["adornments"]): void {
		if (adornments === this.adornFrom) return;
		this.adornFrom = adornments;
		const gl = this.gl;
		for (const d of this.adornList) {
			gl.deleteVertexArray(d.vao);
			gl.deleteBuffer(d.buffer);
		}
		this.adornList = [];
		for (const draw of adornDraws(adornments)) {
			let mesh = this.adornMeshes.get(draw.shape);
			if (!mesh) {
				const m = adornMesh(draw.shape);
				mesh = {
					vertices: this.buffer(gl.ARRAY_BUFFER, m.vertices),
					indices: this.buffer(gl.ELEMENT_ARRAY_BUFFER, m.indices),
					indexCount: m.indices.length,
				};
				this.adornMeshes.set(draw.shape, mesh);
			}
			const buffer = this.buffer(gl.ARRAY_BUFFER, draw.data);
			this.adornList.push({
				vao: this.vao(mesh.vertices, buffer, mesh.indices),
				buffer,
				indexCount: mesh.indexCount,
				count: draw.count,
				top: draw.top,
			});
		}
		this.adornDepth = this.adornList.some((d) => !d.top);
	}

	/** The highlighted parts' rows and ids `hlBoxes` was made from, for a drag to move its boxes: see moveRows. */
	private hlSets: BoxRows[] = [];
	private hlIds: ReadonlySet<number> = new Set();

	/**
	 * The rows a drag moves, by the list each is in, and their places among
	 * the Highlights' boxes: found at the drag's first move (moveRows), and
	 * dropped when the scene is given whole (setScene).
	 */
	private moved: {
		ids: ReadonlySet<number>;
		lists: { move: ListMove; buffer: WebGLBuffer }[];
		clear: { move: ListMove; draw: WebGl2View["clear"][number] }[];
		boxes: BoxMove;
		glow: GlowMove;
	} | null = null;
	/** How many times moveRows has moved rows: an occlusion image read back from before the last is not used. */
	private rowMoves = 0;

	/** The parts are others: every map and cell found from them, again. */
	private partsAnother(): void {
		this.skyDirty = true;
		this.box = this.placeBounds();
		// What parts fill, again, and every cascade with it, as which of their
		// cells are filled follows the parts: not while a drag moves them.
		this.occ = null;
		this.occAt = null;
		this.gridRefill = Array(LIGHT_GRID_CASCADES).fill(true);
	}

	castersMoved(): void {
		if (!this.scene) return;
		forgetBoxes(this.scene);
		forgetSceneBox(this.scene);
		// No scene's: the next one given has the maps drawn without what they have now.
		this.skyKey = -1;
		this.partsAnother();
	}

	moveRows(scene: PlaceScene, ids: ReadonlySet<number>, touched?: Touched): boolean {
		const was = this.scene;
		if (!was || !sameRows(was, scene)) return false;
		let moved = this.moved;
		// Other rows than those moved so far: the scene whole, which starts afresh.
		if (moved && moved.ids !== ids) return false;
		if (!moved) {
			const boxes = highlightPlaces(this.hlSets, this.hlIds, ids);
			// A highlighted row whose place in the scene is not known: the scene whole.
			if (!boxes) return false;
			const lists: NonNullable<WebGl2View["moved"]>["lists"] = [];
			for (const draw of [...this.draws, ...this.glass]) {
				const move = draw.rows ? listMove(draw.rows, ids) : null;
				if (!move) continue;
				lists.push({ move, buffer: draw.wire.instances });
				// Its chunks cut round the moved rows (cutChunks): the draw's, and
				// those of them that hold what glows marked again, being new.
				const chunks = move.list.chunks;
				if (!draw.chunks || !chunks) continue;
				draw.chunks = chunks;
				if (this.glowDraws.includes(draw)) markGlowing(move.list.data, chunks, this.glowChunks);
			}
			const clear: NonNullable<WebGl2View["moved"]>["clear"] = [];
			for (const draw of this.clear) {
				const move = draw.rows ? listMove(draw.rows, ids) : null;
				if (move) clear.push({ move, draw });
			}
			moved = { ids, lists, clear, boxes, glow: glowPlaces(was, ids) };
			this.moved = moved;
		}
		this.scene = scene;
		forgetSceneBox(scene);
		// Occlusion's image is of the parts where they were: none until one of
		// them as they now are is read back, as WebGpuView's moveRows.
		this.rowMoves++;
		this.depthImage = null;
		const gl = this.gl;
		for (const { move, buffer } of moved.lists) {
			const runs = moveList(move, scene, touched);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			for (let i = 0; i < runs.length; i += 2)
				gl.bufferSubData(
					gl.ARRAY_BUFFER,
					runs[i] * SCENE_STRIDE * 4,
					move.list.data,
					runs[i] * SCENE_STRIDE,
					runs[i + 1] * SCENE_STRIDE,
				);
		}
		// The see-through parts are sorted for the view from their rows: sorted again (sortClear).
		for (const { move, draw } of moved.clear) {
			moveList(move, scene, touched);
			draw.resort = true;
		}
		moveBoxes(moved.boxes, this.hlBoxes, scene);
		moveGlow(moved.glow, this.glowAt.spheres, this.glowAt.boxes, scene);
		return true;
	}

	/** The highlighted parts' boxes, for the screen rectangle their passes keep to. */
	private hlBoxes: Float32Array = new Float32Array(0);
	/** This frame's: where the Highlights' passes draw, or null, none in view. */
	private hlRect: PixelRect | null = null;

	/** The rectangle as the scissor takes it, from the canvas's bottom left. */
	private scissorTo(rect: PixelRect): void {
		const gl = this.gl;
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(rect.x0, this.height - rect.y1, rect.x1 - rect.x0, rect.y1 - rect.y0);
	}

	// -- Highlight instances: a mask of the parts each covers, then its fill and outline --

	private setHighlights(list: readonly SceneHighlight[] | undefined): void {
		const gl = this.gl;
		this.hlChecked = "mask";
		if (this.hl) gl.deleteTexture(this.hl.rows);
		this.hl = null;
		if (!list || list.length === 0) return;
		const shown = list.slice(0, HIGHLIGHT_LIMIT);
		let top = 0;
		for (const h of shown) for (const id of [...h.parts, ...h.seeThrough]) top = Math.max(top, id);
		const lines = Math.ceil((top + 1) / HL_ROW_WIDTH);
		const rows = new Uint16Array(lines * HL_ROW_WIDTH);
		// Slot 0 unused; then each slot's fill and outline.
		const fill = new Float32Array(32 * 4);
		const outline = new Float32Array(32 * 4);
		shown.forEach((h, i) => {
			const slot = i + 1;
			const onTop = h.onTop ? 512 : 0;
			for (const id of h.parts) rows[id] = slot | onTop;
			for (const id of h.seeThrough) rows[id] = slot | onTop | 256;
			fill.set([...h.fill, 1 - h.fillTransparency], slot * 4);
			outline.set([...h.outline, 1 - h.outlineTransparency], slot * 4);
		});
		const tex = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.R16UI,
			HL_ROW_WIDTH,
			lines,
			0,
			gl.RED_INTEGER,
			gl.UNSIGNED_SHORT,
			rows,
		);
		integerSampling(gl);
		gl.bindTexture(gl.TEXTURE_2D, null);
		this.hl = {
			rows: tex,
			count: top + 1,
			fill,
			outline,
			onTop: shown.some((h) => h.onTop),
			occluded: shown.some((h) => !h.onTop),
		};
	}

	/** The mask and the rows' nearest at the view's size. */
	private highlightTargets(): NonNullable<WebGl2View["hlTargets"]> {
		const gl = this.gl;
		const was = this.hlTargets;
		if (was && was.width === this.width && was.height === this.height) return was;
		if (was) {
			gl.deleteTexture(was.mask);
			gl.deleteTexture(was.rows);
			gl.deleteRenderbuffer(was.depth);
			gl.deleteFramebuffer(was.fbo);
			gl.deleteFramebuffer(was.rowsFbo);
		}
		const { width, height } = this;
		const texture = (format: number) => {
			const tex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
			integerSampling(gl);
			gl.bindTexture(gl.TEXTURE_2D, null);
			return tex;
		};
		// RGBA8, not R8UI and RG8UI: see HL_BYTE.
		const mask = texture(gl.RGBA8);
		const rows = texture(gl.RGBA8);
		// The place's depth format, for its depth to be copied in.
		const depth = gl.createRenderbuffer()!;
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, this.depthFormat(), width, height);
		gl.bindRenderbuffer(gl.RENDERBUFFER, null);
		const fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mask, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		const rowsFbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, rowsFbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rows, 0);
		this.hlTargets = { width, height, mask, depth, fbo, rows, rowsFbo };
		for (const [name, f] of [
			["mask", fbo],
			["rows", rowsFbo],
		] as const) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, f);
			const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
			if (status !== gl.FRAMEBUFFER_COMPLETE)
				this.noteGpuError(`Highlights' ${name} target is not complete (${glName(gl, status)})`);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return this.hlTargets;
	}

	/**
	 * The parts each Highlight covers into the mask, tested against the
	 * place's depth where it is Occluded: that depth copied from `from`, the
	 * target the place was drawn into, or drawn again where that is the
	 * canvas, whose depth cannot be copied. As WebGpuView's drawHighlights;
	 * the fill and outline are drawn over the finished frame by
	 * drawHighlightOver. Leaves no target bound.
	 */
	private drawHighlightMask(camera: Camera, from: WebGLFramebuffer | null): void {
		const hl = this.hl;
		if (!hl) return;
		const gl = this.gl;
		const t = this.highlightTargets();
		// Not built here: said once, and Highlights left undrawn, not the frame.
		if (this.hlFailed) return;
		try {
			this.hlPrograms ??= {
				mask: this.link(VS, FS_HL_MASK),
				rows: this.link(VS_FULL_CELLS, FS_HL_ROWS).program,
				over: this.link(VS_FULL_CELLS, FS_HL_OVER).program,
			};
		} catch (err) {
			this.hlFailed = true;
			this.noteGpuError(`Highlights' shaders did not build: ${String(err)}`);
			return;
		}
		const prog = this.hlPrograms.mask;
		const { width: w, height: h } = this;
		// Only where the highlighted parts are on the screen, the outline's
		// width round them: none of the three passes where none is in view.
		const css = this.canvas?.clientWidth || this.width;
		const wide = Math.max(1, Math.min(4, (2 * this.width) / Math.max(1, css)));
		this.hlRect = screenRect(this.hlBoxes, this.viewProj(camera), w, h, Math.ceil(wide) + 2);
		const rect = this.hlRect;
		if (!rect) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
		gl.viewport(0, 0, w, h);
		gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
		if (hl.occluded) {
			if (from) {
				gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
				gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo);
				gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
				gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
			} else {
				gl.clearDepth(this.farDepth);
				gl.depthMask(true);
				gl.clear(gl.DEPTH_BUFFER_BIT);
				gl.enable(gl.DEPTH_TEST);
				gl.depthFunc(this.nearer);
				// Depth alone: the place's program's colour is not the mask's.
				gl.drawBuffers([gl.NONE]);
				this.scissorTo(rect);
				this.depthOnly(camera, [...this.draws, ...this.glass]);
				gl.disable(gl.SCISSOR_TEST);
				gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
			}
		}
		const seeThrough = featureOn(this.render.features, "seeThroughHighlights");
		this.use(prog, camera);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, hl.rows);
		gl.uniform1i(this.loc(prog.program, "hlRows"), 0);
		gl.depthMask(false);
		gl.disable(gl.BLEND);
		gl.enable(gl.CULL_FACE);
		const lists = [...this.hlDraws, ...(seeThrough ? this.ghosts : [])];
		this.scissorTo(rect);
		if (lists.length === 0) this.noteHighlightCheck("no parts to draw into the mask");
		for (const onTop of [false, true]) {
			if (!(onTop ? hl.onTop : hl.occluded)) continue;
			gl.uniform4f(
				this.loc(prog.program, "hlPass"),
				onTop ? 1 : 0,
				seeThrough ? 1 : 0,
				hl.count,
				0,
			);
			// Occluded: where the part is the nearest thing drawn, as the place's own depth says.
			if (onTop) gl.disable(gl.DEPTH_TEST);
			else {
				gl.enable(gl.DEPTH_TEST);
				gl.depthFunc(this.nearerOrEqual);
			}
			// Every part, as WebGpuView's: one behind another is still AlwaysOnTop's.
			for (const d of lists) {
				gl.bindVertexArray(d.vao);
				gl.drawElementsInstanced(gl.TRIANGLES, d.indexCount, d.type, 0, d.count);
				this.tally.draws++;
			}
			gl.bindVertexArray(null);
		}
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.disable(gl.SCISSOR_TEST);
		if (this.hlChecked === "mask") {
			const n = this.countedPixels(w, h).count;
			if (n === 0) {
				this.noteHighlightCheck(`nothing drawn into the mask (${lists.length} draws)`);
				this.highlightSelfTest(camera, lists, t.fbo);
			} else this.hlChecked = "rows";
		}
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
		gl.depthMask(true);
		// Its depth is not read again.
		gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	/**
	 * The Highlights' fill and outline blended over the finished frame on the
	 * canvas, from the mask drawHighlightMask drew: the outline 2 of the
	 * page's pixels wide, as Studio's at 100%.
	 */
	private drawHighlightOver(): void {
		const hl = this.hl;
		const t = this.hlTargets;
		const progs = this.hlPrograms;
		const rect = this.hlRect;
		if (!hl || !t || !progs || !rect) return;
		const gl = this.gl;
		const css = this.canvas?.clientWidth || this.width;
		const wide = Math.max(1, Math.min(4, (2 * this.width) / Math.max(1, css)));
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.BLEND);
		gl.depthMask(false);
		gl.viewport(0, 0, this.width, this.height);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, t.mask);
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.rowsFbo);
		// Cleared whole: the overlay reads rows a few pixels past the rectangle.
		gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
		this.scissorTo(rect);
		gl.useProgram(progs.rows);
		gl.uniform1i(this.loc(progs.rows, "mask"), 0);
		gl.uniform1f(this.loc(progs.rows, "wide"), wide);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		if (this.hlChecked === "rows") {
			if (this.countedPixels(this.width, this.height).count === 0)
				this.noteHighlightCheck("the mask drawn, but nothing in the outline's rows");
			this.hlChecked = "done";
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.shownFbo);
		gl.useProgram(progs.over);
		gl.activeTexture(gl.TEXTURE12);
		gl.bindTexture(gl.TEXTURE_2D, t.rows);
		gl.uniform1i(this.loc(progs.over, "mask"), 0);
		gl.uniform1i(this.loc(progs.over, "rows"), 12);
		gl.uniform4fv(this.loc(progs.over, "fill"), hl.fill);
		gl.uniform4fv(this.loc(progs.over, "outline"), hl.outline);
		gl.uniform1f(this.loc(progs.over, "wide"), wide);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.disable(gl.BLEND);
		gl.disable(gl.SCISSOR_TEST);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.depthMask(true);
		gl.enable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
	}

	// -- Outline Silhouette: the picked parts into a mask, then a line round it (silhouette.ts) --

	setSilhouette(silhouette: Silhouette | null): void {
		this.silhouette = silhouette;
		const was = this.sil;
		if (was && silhouette && was.picked === silhouette.picked && was.hover === silhouette.hover)
			return;
		const gl = this.gl;
		if (was) gl.deleteTexture(was.rows);
		this.sil = null;
		if (!silhouette) return;
		// As setHighlights' rows: R16UI, HL_ROW_WIDTH a line.
		const slots = silhouetteRows(silhouette);
		const lines = Math.ceil(slots.length / HL_ROW_WIDTH);
		const rows = new Uint16Array(lines * HL_ROW_WIDTH);
		rows.set(slots);
		const tex = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.R16UI,
			HL_ROW_WIDTH,
			lines,
			0,
			gl.RED_INTEGER,
			gl.UNSIGNED_SHORT,
			rows,
		);
		integerSampling(gl);
		gl.bindTexture(gl.TEXTURE_2D, null);
		this.sil = {
			picked: silhouette.picked,
			hover: silhouette.hover,
			rows: tex,
			count: slots.length,
			draws: null,
			lists: [],
		};
	}

	/** Outline Silhouette's mask and its depth at the view's size, as highlightTargets'. */
	private silhouetteTargets(): NonNullable<WebGl2View["silTargets"]> {
		const gl = this.gl;
		const was = this.silTargets;
		if (was && was.width === this.width && was.height === this.height) return was;
		if (was) {
			gl.deleteTexture(was.mask);
			gl.deleteRenderbuffer(was.depth);
			gl.deleteFramebuffer(was.fbo);
		}
		const { width, height } = this;
		// RGBA8, not R8UI: see HL_BYTE.
		const mask = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, mask);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
		integerSampling(gl);
		gl.bindTexture(gl.TEXTURE_2D, null);
		const depth = gl.createRenderbuffer()!;
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, this.depthFormat(), width, height);
		gl.bindRenderbuffer(gl.RENDERBUFFER, null);
		const fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mask, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
		if (status !== gl.FRAMEBUFFER_COMPLETE)
			this.noteGpuError(`The Shape outline's mask is not complete (${glName(gl, status)})`);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.silTargets = { width, height, mask, depth, fbo };
		return this.silTargets;
	}

	/**
	 * Outline Silhouette's mask: the parts it lines, tested against the
	 * place's depth where Hidden edges is off (setOutline's hideBehind), that
	 * depth copied from `from` or drawn again where that is the canvas, as
	 * drawHighlightMask's; else whole. Kept to their rectangle on the screen,
	 * the line's width round it. Leaves no target bound.
	 */
	private drawSilhouetteMask(camera: Camera, from: WebGLFramebuffer | null): void {
		this.silRect = null;
		const s = this.silhouette;
		const sil = this.sil;
		if (!s || !sil || this.silFailed) return;
		const gl = this.gl;
		try {
			this.silPrograms ??= {
				mask: this.hlPrograms?.mask ?? this.link(VS, FS_HL_MASK),
				over: this.link(VS_FULL_CELLS, FS_SIL_OVER).program,
			};
		} catch (err) {
			this.silFailed = true;
			this.noteGpuError(`The Shape outline's shaders did not build: ${String(err)}`);
			return;
		}
		const { width: w, height: h } = this;
		const ratio = w / (this.canvas?.clientWidth || w);
		const wide = this.outlineWidth * ratio;
		const edge = gizmoEdge(this.outlineEdge, ratio);
		const rect = screenRect(s.bounds, this.viewProj(camera), w, h, Math.ceil(wide + edge) + 2);
		if (!rect) return;
		// Only the draws that hold one of its parts: found once for a selection and a scene.
		if (sil.draws !== this.draws) {
			sil.draws = this.draws;
			sil.lists = [...this.draws, ...this.glass, ...this.clear].filter(
				(d) =>
					!!d.rows &&
					(rowsIn(d.rows.data, d.rows.count, s.picked) ||
						rowsIn(d.rows.data, d.rows.count, s.hover)),
			);
		}
		const t = this.silhouetteTargets();
		const occluded = this.hideBehind;
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
		gl.viewport(0, 0, w, h);
		gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
		if (occluded) {
			if (from) {
				gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
				gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo);
				gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
				gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
			} else {
				gl.clearDepth(this.farDepth);
				gl.depthMask(true);
				gl.clear(gl.DEPTH_BUFFER_BIT);
				gl.enable(gl.DEPTH_TEST);
				gl.depthFunc(this.nearer);
				gl.drawBuffers([gl.NONE]);
				this.scissorTo(rect);
				this.depthOnly(camera, [...this.draws, ...this.glass]);
				gl.disable(gl.SCISSOR_TEST);
				gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
			}
		}
		const prog = this.silPrograms.mask;
		this.use(prog, camera);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, sil.rows);
		gl.uniform1i(this.loc(prog.program, "hlRows"), 0);
		// Not AlwaysOnTop's pass, no see-through flag: every slot of the rows drawn.
		gl.uniform4f(this.loc(prog.program, "hlPass"), 0, 0, sil.count, 0);
		gl.depthMask(false);
		gl.disable(gl.BLEND);
		// Every face: a single-sided mesh seen from behind is still its shape.
		gl.disable(gl.CULL_FACE);
		if (occluded) {
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(this.nearerOrEqual);
		} else gl.disable(gl.DEPTH_TEST);
		this.scissorTo(rect);
		for (const d of sil.lists) {
			gl.bindVertexArray(d.vao);
			gl.drawElementsInstanced(gl.TRIANGLES, d.indexCount, d.type, 0, d.count);
			this.tally.draws++;
		}
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.disable(gl.SCISSOR_TEST);
		gl.enable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
		gl.depthMask(true);
		// Its depth is not read again.
		gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.silRect = rect;
	}

	/** Outline Silhouette's line blended over the finished frame, from the mask drawSilhouetteMask drew. */
	private drawSilhouetteOver(): void {
		const s = this.silhouette;
		const t = this.silTargets;
		const progs = this.silPrograms;
		const rect = this.silRect;
		if (!s || !t || !progs || !rect) return;
		const gl = this.gl;
		const ratio = this.width / (this.canvas?.clientWidth || this.width);
		const wide = this.outlineWidth * ratio;
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.depthMask(false);
		gl.viewport(0, 0, this.width, this.height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.shownFbo);
		gl.useProgram(progs.over);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, t.mask);
		gl.uniform1i(this.loc(progs.over, "mask"), 0);
		gl.uniform4f(this.loc(progs.over, "picked"), s.colour[0], s.colour[1], s.colour[2], s.alpha[0]);
		gl.uniform4f(this.loc(progs.over, "hover"), s.colour[0], s.colour[1], s.colour[2], s.alpha[1]);
		gl.uniform1f(this.loc(progs.over, "wide"), wide);
		gl.uniform1f(this.loc(progs.over, "edge"), gizmoEdge(this.outlineEdge, ratio));
		gl.uniform3fv(this.loc(progs.over, "rimColour"), gizmoEdgeOf(this.outlineEdge, s.colour));
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		this.scissorTo(rect);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		this.tally.draws++;
		gl.disable(gl.SCISSOR_TEST);
		gl.disable(gl.BLEND);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.depthMask(true);
		gl.enable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
	}

	/** The see-through parts sorted again when the camera has moved. */
	private sortClear(eye: number[]): void {
		const was = this.clearEye;
		// The camera where it was: only the lists a drag has moved rows of.
		const same = !!was && Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) < 0.01;
		if (!same) this.clearEye = [...eye];
		const gl = this.gl;
		for (const c of this.clear) {
			if (same && !c.resort) continue;
			c.resort = false;
			backToFront(c.source, c.count, eye, c.sorted);
			gl.bindBuffer(gl.ARRAY_BUFFER, c.instances);
			// Fresh storage, not written over: the last frame may still be reading it.
			gl.bufferData(gl.ARRAY_BUFFER, c.sorted, gl.DYNAMIC_DRAW);
		}
	}

	setHandles(handles: Handles, onTop = false): void {
		this.marks.setHandles(handles, onTop);
	}

	/** Isolate's grid, and what draws it, made the first time one is given: see alignGrid.ts. */
	private grid: GridLook | null = null;
	private gridGl: GridGl | null = null;
	private gridPlane: Program | null = null;
	private gridMark: Program | null = null;
	/** Drawn this frame, into the place's target before its composite, as the adornments are. */
	private gridDrawn = false;

	setGrid(grid: GridLook | null): void {
		this.grid = grid;
	}

	/** The grid, against the place's depth, once its programs are linked. */
	private drawGrid(camera: Camera): void {
		this.gridPlane ??= this.linkSoon(GRID_VS_GLSL, gridFsGlsl(LOG_DEPTH));
		this.gridMark ??= this.linkSoon(MARK_VS_GLSL, markFsGlsl(LOG_DEPTH));
		const { gridPlane: plane, gridMark: mark } = this;
		if (!this.grid || !plane || !mark) return;
		this.gridGl ??= new GridGl(this.gl);
		const { width, height } = this;
		this.gridGl.draw(
			{ plane: plane.program, mark: mark.program },
			this.grid,
			this.nearer,
			this.viewProj(camera),
			camera,
			{ width, height, pixel: width / (this.canvas?.clientWidth || width) },
		);
	}

	/** What is sketched, and what draws it, made the first time there is any: see pencil.ts. */
	private pencil: PencilLook | null = null;
	private pencilGl: PencilGl | null = null;
	private readonly pencilLinked: { [K in keyof PencilPrograms]?: Program | null } = {};
	/** The last frame, for the line in hand to be drawn over its kept picture; null with none kept. */
	private pencilOn: { frame: PencilFrame; logFar: number } | null = null;
	/** How the last frame that copied its depth for one was seen. */
	private pencilNear: Pick<Camera, "near" | "far" | "ortho"> | null = null;

	setPencil(look: PencilLook | null): void {
		this.pencil = look;
		this.pencilOn = null;
		if (!look?.keeps) this.pencilGl?.letGo();
	}

	/** The sketch's programs, once they are linked. */
	private pencilPrograms(): PencilPrograms | null {
		const p = this.pencilLinked;
		p.lines ??= this.linkSoon(LINE_VS_GLSL, LINE_FS_GLSL);
		p.sheets ??= this.linkSoon(SHEET_VS_GLSL, SHEET_FS_GLSL);
		p.veil ??= this.linkSoon(KEPT_VS_GLSL, VEIL_FS_GLSL);
		p.under ??= this.linkSoon(KEPT_VS_GLSL, KEPT_FS_GLSL);
		p.deep ??= this.linkSoon(KEPT_VS_GLSL, DEEP_FS_GLSL);
		if (!p.lines || !p.sheets || !p.veil || !p.under || !p.deep) return null;
		return {
			lines: p.lines.program,
			sheets: p.sheets.program,
			veil: p.veil.program,
			under: p.under.program,
			deep: p.deep.program,
		};
	}

	/** The sketch over the finished picture, against the copy of the place's depth. */
	private laySketch(camera: Camera): void {
		const { gl, width, height, pencil, marksDepth } = this;
		if (!pencil || !marksDepth || !this.marksDepthNow) return;
		const programs = this.pencilPrograms();
		if (!programs) return;
		this.pencilGl ??= new PencilGl(gl, { test: this.nearer, clear: this.farDepth });
		const logFar = logFarOf(camera);
		const frame: PencilFrame = {
			viewProj: this.viewProj(camera),
			eye: camera.eye,
			back: camera.ortho ? backOf(camera) : undefined,
			width,
			height,
			deepWidth: marksDepth.width,
			deepHeight: marksDepth.height,
			ratio: width / (this.canvas?.clientWidth || width),
		};
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, width, height);
		this.pencilNear = { near: camera.near, far: camera.far, ortho: camera.ortho };
		this.pencilGl.draw(programs, marksDepth.tex, logFar, pencil, frame);
		if (pencil.keeps) this.pencilOn = { frame, logFar };
	}

	readDeep(width: number, height: number): Promise<DeepRead | null> {
		const { pencilGl, marksDepth, pencilNear } = this;
		const programs = this.pencil && this.pencilPrograms();
		if (!programs || !pencilGl || !marksDepth || !pencilNear) return Promise.resolve(null);
		const { far, ortho } = pencilNear;
		const depth = pencilGl.read(programs, marksDepth.tex, marksDepth, width, height);
		// Reversed as WebGPU's is, or by the logarithm of the distance: see LOG_DEPTH.
		const studs =
			this.clipControl || ortho
				? depthStuds(pencilNear, !!this.clipControl)
				: (d: number) => (d < 1 ? (far + 1) ** d - 1 : Infinity);
		this.gl.viewport(0, 0, this.width, this.height);
		return Promise.resolve({ width, height, depth, studs });
	}

	drawPencil(): boolean {
		const { gl, pencil, pencilOn, pencilGl, marksDepth } = this;
		const programs = pencil?.keeps && pencilOn && this.pencilPrograms();
		if (!pencil || !programs || !pencilGl || !marksDepth) return false;
		const { frame, logFar } = pencilOn;
		if (frame.width !== this.width || frame.height !== this.height) return false;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, frame.width, frame.height);
		return pencilGl.over(programs, marksDepth.tex, logFar, pencil, frame);
	}

	setOverlay(lines: Float32Array, over = 0): void {
		this.marks.setLines(lines, over);
	}

	private buffer(target: number, data: ArrayBufferView): WebGLBuffer {
		const gl = this.gl;
		const b = gl.createBuffer()!;
		gl.bindBuffer(target, b);
		gl.bufferData(target, data, gl.STATIC_DRAW);
		return b;
	}

	private vao(
		vertices: WebGLBuffer,
		instances: WebGLBuffer,
		indices: WebGLBuffer,
	): WebGLVertexArrayObject {
		const gl = this.gl;
		const vao = gl.createVertexArray()!;
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
		gl.bindBuffer(gl.ARRAY_BUFFER, instances);
		const stride = SCENE_STRIDE * 4;
		for (let i = 0; i < 4; i++) {
			gl.enableVertexAttribArray(2 + i);
			gl.vertexAttribPointer(2 + i, 3, gl.FLOAT, false, stride, i * 12);
			gl.vertexAttribDivisor(2 + i, 1);
		}
		gl.enableVertexAttribArray(6);
		gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, stride, 48);
		gl.vertexAttribDivisor(6, 1);
		gl.enableVertexAttribArray(7);
		gl.vertexAttribIPointer(7, 1, gl.UNSIGNED_INT, stride, 52);
		gl.vertexAttribDivisor(7, 1);
		gl.enableVertexAttribArray(8);
		gl.vertexAttribIPointer(8, 1, gl.UNSIGNED_INT, stride, 56);
		gl.vertexAttribDivisor(8, 1);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
		gl.bindVertexArray(null);
		return vao;
	}

	/**
	 * The programs init links, linked side by side before it starts where the
	 * browser can (KHR_parallel_shader_compile), and waited for between tasks:
	 * asking a program whether it linked holds the page until the driver has
	 * compiled it, which is most of a second for these. A pair not listed
	 * links when it is asked for, as every one did before.
	 */
	private static readonly PROGRAMS: readonly (readonly [string, string])[] = [
		[VS, FS],
		[VS, FS_ID],
		[VS_SKY, FS_SKY],
		[VS_IMAGE, FS_IMAGE],
		[VS_GLOW, FS_GLOW],
		[VS_FULL, FS_BLUR],
		[VS_FULL, FS_DOWN],
		[VS_FULL, FS_COMPOSITE],
		[VS_DEPTH, FS_DEPTH],
		...GIZMO_PROGRAMS,
	];
	/**
	 * Programs first linked in the middle of a frame (the highlight's, the
	 * near maps' opening, the lighting cells', the light grid's, occlusion's,
	 * the depth of field's): link reads their status at once, so the frame
	 * that first wanted one waited for the driver. Begun LINK_LATER_MS after
	 * the start where the browser compiles in parallel, not waited on, so the
	 * start is no longer and the frame finds them ready (a Chromebook's
	 * Celeron compiles slowly, Dec 2026).
	 */
	private static readonly LATER: readonly (readonly [string, string])[] = [
		[VS, FS_HL_MASK],
		[VS_FULL_CELLS, FS_HL_ROWS],
		[VS_FULL_CELLS, FS_HL_OVER],
		[VS_FULL, FS_OPEN_DEPTH],
		[VS_FULL, FS_OPEN_FLOAT],
		[VS_CELL, FS_CELL_OWN],
		[VS_CELL, FS_CELL_AROUND],
		[VS_CELL, FS_COARSE],
		[VS_CELL, FS_GRID],
		[VS, FS_DIST],
		[VS_FULL, FS_FX_DEPTH],
		[VS_FULL, FS_FX_UP],
		[VS_FULL_CELLS, FS_SIL_OVER],
	];
	private linked = new Map<string, { program: WebGLProgram; shaders: WebGLShader[] }>();

	/** LATER's programs, compiled in the background: none where the browser cannot (no KHR_parallel_shader_compile). */
	private linkLater(): void {
		const gl = this.gl;
		if (!gl || gl.isContextLost() || !gl.getExtension("KHR_parallel_shader_compile")) return;
		for (const [vs, fs] of WebGl2View.LATER) {
			const key = `${vs}\0${fs}`;
			if (this.linked.has(key)) continue;
			const program = gl.createProgram()!;
			const shaders = (
				[
					[gl.VERTEX_SHADER, vs],
					[gl.FRAGMENT_SHADER, fs],
				] as const
			).map(([type, src]) => {
				const sh = gl.createShader(type)!;
				gl.shaderSource(sh, this.source(src));
				gl.compileShader(sh);
				gl.attachShader(program, sh);
				return sh;
			});
			gl.linkProgram(program);
			this.linked.set(key, { program, shaders });
		}
	}

	depthKind(): string {
		return this.clipControl
			? "reversed (EXT_clip_control)"
			: "logarithmic, written by each pixel (no EXT_clip_control)";
	}

	/**
	 * A shader's source with LOG_DEPTH defined where depth is not reversed, and
	 * LEVEL_TAPS where the browser draws through Direct3D 11 (Chrome and Edge on
	 * Windows): see shadowTap. Elsewhere texture() stays, untested otherwise.
	 */
	private source(src: string): string {
		const defines = [
			...(this.clipControl ? [] : ["LOG_DEPTH"]),
			...(this.direct3d11 ? ["LEVEL_TAPS"] : []),
		];
		if (defines.length === 0) return src;
		return src.replace(
			"#version 300 es\n",
			`#version 300 es\n${defines.map((name) => `#define ${name}\n`).join("")}`,
		);
	}

	/** `progress` hears the share linked as it polls, or 0 where they link one by one in init. */
	private async linkAhead(progress?: (shaders: number) => void): Promise<void> {
		const gl = this.gl;
		const parallel = gl.getExtension("KHR_parallel_shader_compile");
		if (!parallel) {
			progress?.(0);
			return;
		}
		const programs = [...WebGl2View.PROGRAMS];
		if (this.clipControl) programs.push([VS, FS_DEPTH]);
		for (const [vs, fs] of programs) {
			const program = gl.createProgram()!;
			const shaders = (
				[
					[gl.VERTEX_SHADER, vs],
					[gl.FRAGMENT_SHADER, fs],
				] as const
			).map(([type, src]) => {
				const s = gl.createShader(type)!;
				gl.shaderSource(s, this.source(src));
				gl.compileShader(s);
				gl.attachShader(program, s);
				return s;
			});
			gl.linkProgram(program);
			this.linked.set(`${vs}\0${fs}`, { program, shaders });
		}
		const done = () =>
			[...this.linked.values()].filter(({ program }) =>
				gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR),
			).length;
		for (let n = done(); ; n = done()) {
			progress?.(n / this.linked.size);
			if (n === this.linked.size) break;
			await new Promise((resolve) => setTimeout(resolve, 8));
		}
	}

	/**
	 * A program first wanted in the middle of a frame, linked away from it
	 * where the browser can (KHR_parallel_shader_compile): null until it has,
	 * the frame going on without what it draws and drawn again once it is.
	 * Linked at once where the browser cannot, as link does. A WeatherEffect's
	 * falling and its maps were linked by the frame that first drew them.
	 */
	private linkSoon(vs: string, fs: string): Program | null {
		const gl = this.gl;
		const parallel = gl.getExtension("KHR_parallel_shader_compile") as {
			COMPLETION_STATUS_KHR: number;
		} | null;
		if (!parallel) return this.link(vs, fs);
		const key = `${vs}\0${fs}`;
		const job = this.linked.get(key);
		if (!job) {
			const program = gl.createProgram()!;
			const shaders = (
				[
					[gl.VERTEX_SHADER, vs],
					[gl.FRAGMENT_SHADER, fs],
				] as const
			).map(([type, src]) => {
				const sh = gl.createShader(type)!;
				gl.shaderSource(sh, this.source(src));
				gl.compileShader(sh);
				gl.attachShader(program, sh);
				return sh;
			});
			gl.linkProgram(program);
			this.linked.set(key, { program, shaders });
			const look = () => {
				if (gl.isContextLost()) return;
				if (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) this.onRedraw?.();
				else setTimeout(look, 16);
			};
			setTimeout(look, 16);
			return null;
		}
		if (!gl.getProgramParameter(job.program, parallel.COMPLETION_STATUS_KHR)) return null;
		return this.link(vs, fs);
	}

	private link(vs: string, fs: string): Program {
		const gl = this.gl;
		const compile = (type: number, src: string) => {
			const s = gl.createShader(type)!;
			gl.shaderSource(s, this.source(src));
			gl.compileShader(s);
			if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
				throw new Error(gl.getShaderInfoLog(s) ?? "shader");
			return s;
		};
		const ahead = this.linked.get(`${vs}\0${fs}`);
		this.linked.delete(`${vs}\0${fs}`);
		const program = ahead?.program ?? gl.createProgram()!;
		if (!ahead) {
			gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
			gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
			gl.linkProgram(program);
		}
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			for (const s of ahead?.shaders ?? [])
				if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
					throw new Error(gl.getShaderInfoLog(s) ?? "shader");
			throw new Error(gl.getProgramInfoLog(program) ?? "link");
		}
		const at = (n: string) => gl.getUniformLocation(program, n);
		return {
			program,
			viewProj: at("viewProj"),
			sun: at("sun"),
			block: at("L[0]") ?? at("L"),
			invViewProj: at("invViewProj"),
			screen: at("screen"),
		};
	}

	/** Float depth where it is reversed, which keeps its precision out to the horizon. */
	private depthFormat(): number {
		return this.clipControl ? this.gl.DEPTH_COMPONENT32F : this.gl.DEPTH_COMPONENT24;
	}

	/**
	 * The sky's and the sun's maps keep the usual depth, -1 to 1 with the
	 * nearer less, whatever the view's; `on` false goes back to the view's.
	 */
	private usualDepth(on: boolean): void {
		const clip = this.clipControl;
		if (!clip) return;
		clip.clipControlEXT(
			clip.LOWER_LEFT_EXT,
			on ? clip.NEGATIVE_ONE_TO_ONE_EXT : clip.ZERO_TO_ONE_EXT,
		);
		this.gl.depthFunc(on ? this.gl.LESS : this.nearer);
	}

	/**
	 * Draws' depth alone: by the pre-pass's program where depth is reversed,
	 * by the main one, which writes its log depth, elsewhere.
	 */
	private depthOnly(camera: Camera, draws: Draw[]): void {
		const gl = this.gl;
		this.use(this.pre ?? this.main, camera);
		gl.colorMask(false, false, false, false);
		this.solids(draws);
		gl.colorMask(true, true, true, true);
	}

	resize(width: number, height: number): void {
		const gl = this.gl;
		this.width = Math.max(1, width);
		this.height = Math.max(1, height);
		this.lampTargets = null;
		this.makeAaTargets();
		gl.bindRenderbuffer(gl.RENDERBUFFER, this.pickColour);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.R32UI, this.width, this.height);
		gl.bindRenderbuffer(gl.RENDERBUFFER, this.pickDepth);
		gl.renderbufferStorage(gl.RENDERBUFFER, this.depthFormat(), this.width, this.height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
		gl.framebufferRenderbuffer(
			gl.FRAMEBUFFER,
			gl.COLOR_ATTACHMENT0,
			gl.RENDERBUFFER,
			this.pickColour,
		);
		gl.framebufferRenderbuffer(
			gl.FRAMEBUFFER,
			gl.DEPTH_ATTACHMENT,
			gl.RENDERBUFFER,
			this.pickDepth,
		);
		// The place drawn off screen, antialiased, and resolved into a texture
		// for the glow to be added to.
		const samples = this.drawnSamples();
		this.sceneIsFrame = samples === 0;
		gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneColour);
		// Unused while the place is drawn into frameTex: a pixel, not a frame.
		gl.renderbufferStorageMultisample(
			gl.RENDERBUFFER,
			samples,
			gl.RGBA8,
			this.sceneIsFrame ? 1 : this.width,
			this.sceneIsFrame ? 1 : this.height,
		);
		gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepth);
		gl.renderbufferStorageMultisample(
			gl.RENDERBUFFER,
			samples,
			this.depthFormat(),
			this.width,
			this.height,
		);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
		gl.framebufferRenderbuffer(
			gl.FRAMEBUFFER,
			gl.COLOR_ATTACHMENT0,
			gl.RENDERBUFFER,
			this.sceneColour,
		);
		gl.framebufferRenderbuffer(
			gl.FRAMEBUFFER,
			gl.DEPTH_ATTACHMENT,
			gl.RENDERBUFFER,
			this.sceneDepth,
		);
		gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA8,
			this.width,
			this.height,
			0,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			null,
		);
		// Filtered, for the glow's source to be averaged down from it.
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.frameTex, 0);
		if (this.sceneIsFrame) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
			gl.framebufferTexture2D(
				gl.FRAMEBUFFER,
				gl.COLOR_ATTACHMENT0,
				gl.TEXTURE_2D,
				this.frameTex,
				0,
			);
		}
		gl.bindTexture(gl.TEXTURE_2D, this.acrossTex);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA8,
			this.width,
			this.height,
			0,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			null,
		);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.acrossFbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.acrossTex, 0);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowSrcFbo);
		if (this.sceneIsFrame)
			gl.framebufferTexture2D(
				gl.FRAMEBUFFER,
				gl.COLOR_ATTACHMENT0,
				gl.TEXTURE_2D,
				this.acrossTex,
				0,
			);
		else {
			gl.bindRenderbuffer(gl.RENDERBUFFER, this.glowSrcColour);
			gl.renderbufferStorageMultisample(
				gl.RENDERBUFFER,
				samples,
				gl.RGBA8,
				this.width,
				this.height,
			);
			gl.framebufferRenderbuffer(
				gl.FRAMEBUFFER,
				gl.COLOR_ATTACHMENT0,
				gl.RENDERBUFFER,
				this.glowSrcColour,
			);
		}
		gl.framebufferRenderbuffer(
			gl.FRAMEBUFFER,
			gl.DEPTH_ATTACHMENT,
			gl.RENDERBUFFER,
			this.sceneDepth,
		);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.sizeGlow();
	}

	/** The glow's two targets, half the view's size; the first with depth. */
	private sizeGlow(): void {
		const gl = this.gl;
		// A quarter of the view where it is drawn at more pixels than the screen has points.
		const share = this.quality.glowCoarse ? 4 : 2;
		const w = Math.max(1, Math.round(this.width / share));
		const h = Math.max(1, Math.round(this.height / share));
		if (this.glowSize[0] === w && this.glowSize[1] === h) return;
		this.glowSize = [w, h];
		// Half floats where the browser can draw into them, so the blur's long
		// fall does not round into steps; bytes elsewhere.
		const half = gl.getExtension("EXT_color_buffer_float") !== null;
		// The wide blur at a quarter of the view's size, as WebGpuView's sizeGlow.
		const [qw, qh] = quarterOf(w, h);
		this.glowTex.forEach((tex, i) => {
			const [tw, th] = i < 3 ? [w, h] : [qw, qh];
			gl.bindTexture(gl.TEXTURE_2D, tex);
			if (half)
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, th, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[i]);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
		});
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.bindTexture(gl.TEXTURE_2D, null);
	}

	/** The screen's own pixels down the view: see ViewQuality.screenHigh. */
	private screenHigh(): number {
		return this.quality.screenHigh ?? this.height;
	}

	/**
	 * GLOW_PASS's `thin`, as WebGpuView's glowLeast: the width a thin Neon
	 * part is drawn no thinner than, a pixel and a half of the source, and the
	 * source's size across and down, all in the screen's own pixels, as
	 * GLOW_THIN is.
	 */
	private glowThin(): void {
		const gl = this.gl;
		const screen = this.screenHigh() / this.height;
		gl.uniform3f(
			gl.getUniformLocation(this.glowProgram.program, "thin"),
			1.5 * screen,
			this.width * screen,
			this.height * screen,
		);
	}

	/**
	 * What glows, drawn once the place is, in the light it gives off: the
	 * chunks holding a part that glows (as the camera's culling leaves them),
	 * tested against the place's own depth, so what stands in front hides it
	 * as before; the see-through parts and the Decals and Textures over it
	 * after, as they cover it. Then averaged down to the glow's size.
	 *
	 * Drawn before the place, with every part for its depth, it drew the whole
	 * place a second time: an iPad's WebGL2 spent 10 to 14 ms a frame on it at
	 * every level with glow (28 Nov 2026), where WebGPU's cost little.
	 *
	 * In two: the solid parts that glow here, from drawPlace once the solid
	 * parts are drawn and before the glass's depth, so what glows inside or
	 * behind glass is there for it to be laid over; the rest in glowRest. Leaves the
	 * place's own target bound, as the place goes on drawing into it.
	 */
	private glowSolids(camera: Camera): void {
		const gl = this.gl;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowSrcFbo);
		gl.viewport(0, 0, this.width, this.height);
		gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
		this.use(this.glowProgram, camera);
		gl.uniform4fv(gl.getUniformLocation(this.glowProgram.program, "bloom"), this.shape.gate);
		this.glowThin();
		const seen = gl.getUniformLocation(this.glowProgram.program, "seen");
		gl.uniform1f(seen, 0);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearerOrEqual);
		gl.depthMask(false);
		// A hair nearer than the place's own depth: a thin Neon strip widened
		// over the surface it is set into (GLOW_PASS) is not lost to it.
		// Reversed depth is nearer as it grows; log depth is pulled in FS_GLOW.
		const nearer = this.clipControl ? 1 : -1;
		gl.enable(gl.POLYGON_OFFSET_FILL);
		gl.polygonOffset(nearer, nearer * 4);
		// Only the glowing chunks the camera draws.
		const camera_ = this.runs;
		this.runs = new Map();
		const shown = this.seenNow;
		for (const d of this.glowDraws)
			if (d.chunks)
				this.runs.set(
					d,
					visibleRuns(
						d.chunks,
						(c) => this.glowChunks.has(c) && (!shown || shown(c.min, c.max)),
						WEBGL2_RUN_GAP,
					),
				);
		this.solids(this.glowDraws);
		this.runs = camera_;
		gl.disable(gl.POLYGON_OFFSET_FILL);
		gl.depthMask(true);
		gl.depthFunc(this.nearer);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
	}

	/**
	 * The glow's source finished once the place is drawn: the see-through
	 * parts over what glows, and the images that cover it, against the
	 * place's depth with its glass; then averaged down to the glow's size.
	 * Leaves the place's own target bound.
	 */
	private glowRest(camera: Camera, seeThrough: boolean): void {
		const gl = this.gl;
		const [w, h] = this.glowSize;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowSrcFbo);
		gl.viewport(0, 0, this.width, this.height);
		this.use(this.glowProgram, camera);
		gl.uniform4fv(gl.getUniformLocation(this.glowProgram.program, "bloom"), this.shape.gate);
		this.glowThin();
		const seen = gl.getUniformLocation(this.glowProgram.program, "seen");
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearerOrEqual);
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		// See-through Glass over what glows behind it, at the depth it left.
		if (seeThrough && this.glass.length > 0) {
			const nearer = this.clipControl ? 1 : -1;
			gl.enable(gl.POLYGON_OFFSET_FILL);
			gl.polygonOffset(nearer, nearer * 4);
			gl.uniform1f(seen, 2);
			gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
			this.solids(this.glass);
			gl.disable(gl.POLYGON_OFFSET_FILL);
			gl.uniform1f(seen, 0);
		}
		// A see-through part over what glows behind it dims it, or glows itself.
		gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		if (seeThrough && this.clear.length > 0) {
			gl.uniform1f(seen, 1);
			this.solids(this.clear);
		}
		// An image over what glows covers it.
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		this.veilImages(camera);
		gl.disable(gl.BLEND);
		gl.depthMask(true);
		gl.depthFunc(this.nearer);
		// Resolved, where it has samples of its own, into acrossTex.
		if (!this.sceneIsFrame) {
			const { width: fw, height: fh } = this;
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.glowSrcFbo);
			gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.acrossFbo);
			gl.blitFramebuffer(0, 0, fw, fh, 0, 0, fw, fh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.glowSrcFbo);
			gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
		}
		gl.disable(gl.DEPTH_TEST);
		gl.viewport(0, 0, w, h);
		gl.activeTexture(gl.TEXTURE0);
		gl.useProgram(this.downProgram.program);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[0]);
		gl.bindTexture(gl.TEXTURE_2D, this.acrossTex);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.enable(gl.DEPTH_TEST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
		gl.viewport(0, 0, this.width, this.height);
	}

	/**
	 * Whether any part that glows is on the screen, by its box as WebGpuView's
	 * glowSpan finds it. However far: WebGL2 fades no far Neon's glow out.
	 */
	private glowInView(camera: Camera): boolean {
		const { width: w, height: h } = this;
		const lava = this.render.features.lavaHalo;
		const far = Number.POSITIVE_INFINITY;
		return !!glowSpan(this.glowAt.boxes, lava, this.viewProj(camera), w, h, camera.eye, far, 0);
	}

	/** No glow's source: none glows over a debugging view. Leaves the place's target bound. */
	private clearGlowSource(): void {
		const gl = this.gl;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[0]);
		gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
	}

	/**
	 * The glow blurred, once the place is drawn and in frameTex, as
	 * WebGpuView's blurGlow: narrow across and down into 0, and on across and
	 * down into 2, the wide blur.
	 */
	private blurGlow(): void {
		const gl = this.gl;
		const [w, h] = this.glowSize;
		gl.viewport(0, 0, w, h);
		gl.disable(gl.DEPTH_TEST);
		gl.useProgram(this.blurProgram.program);
		const p = gl.getUniformLocation(this.blurProgram.program, "p");
		const spread = glowSpread(h, this.shape, this.screenHigh());
		const narrow = spread * GLOW_NARROW.width;
		const more = spread * Math.sqrt(GLOW_WIDE.width ** 2 - GLOW_NARROW.width ** 2);
		const [qw, qh] = quarterOf(w, h);
		const moreQ = (more * qh) / h;
		// Narrow at half the view's size; the wide blur's two at a quarter, into 3 and 4.
		for (const [from, into, step, sigma, size] of [
			[0, 1, [1 / w, 0], narrow, [w, h]],
			[1, 0, [0, 1 / h], narrow, [w, h]],
			[0, 3, [1 / qw, 0], moreQ, [qw, qh]],
			[3, 4, [0, 1 / qh], moreQ, [qw, qh]],
		] as const) {
			gl.viewport(0, 0, size[0], size[1]);
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[into]);
			gl.bindTexture(gl.TEXTURE_2D, this.glowTex[from]);
			gl.uniform4f(p, step[0], step[1], 0, sigma);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.width, this.height);
	}

	/**
	 * The place, drawn off screen, resolved and put on screen with the glow
	 * added; then its depth again, without colour, for the selection to be
	 * hidden behind it.
	 */
	private addGlow(
		camera: Camera,
		post: boolean,
		glowing: boolean,
		postOn: boolean,
		heat: number,
	): void {
		const gl = this.gl;
		const { width: w, height: h } = this;
		// What marks the place is tested against its depth: copied out before it
		// is let go (drawMarks), and only while there is something to test.
		this.marksDepthNow = (this.marks.testsDepth || !!this.pencil) && this.copyMarksDepth();
		// The place's depth is not read again: not written out. Then its colour
		// into the frame's texture, where it is not drawn there already.
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
		gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
		if (!this.sceneIsFrame) {
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFbo);
			gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.frameFbo);
			gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFbo);
			gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
		// The blur a stage of its own while profiled, as WebGpuView's: the
		// copy of the place before it stays the composite's.
		if (glowing) {
			this.clock?.mark("composite");
			this.blurGlow();
			this.clock?.mark("glowBlur");
		}
		gl.viewport(0, 0, w, h);
		gl.disable(gl.DEPTH_TEST);
		// A BlurEffect: the frame blurred across into its spare, and back down into itself.
		const blur = post ? (this.lighting?.post.blur ?? 0) : 0;
		if (blur > 0) {
			const sigma = blurSigma(blur, h);
			gl.useProgram(this.blurProgram.program);
			const p = gl.getUniformLocation(this.blurProgram.program, "p");
			gl.activeTexture(gl.TEXTURE0);
			for (const [from, into, step] of [
				[this.frameTex, this.acrossFbo, [1 / w, 0]],
				[this.acrossTex, this.frameFbo, [0, 1 / h]],
			] as const) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, into);
				gl.bindTexture(gl.TEXTURE_2D, from);
				gl.uniform4f(p, step[0], step[1], 0, sigma);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.bindTexture(gl.TEXTURE_2D, null);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFbo);
		// As the canvas is each frame, which what is drawn over the place is
		// tested against: the far depth, which is 0 where depth is reversed (1
		// there hid every line and handle drawn over a frame with antialiasing).
		gl.clearDepth(this.farDepth);
		if (this.outFbo) gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.useProgram(this.compositeProgram.program);
		const at = (name: string) => gl.getUniformLocation(this.compositeProgram.program, name);
		gl.uniform4f(at("p"), 0, 0, glowing ? this.shape.gain : 0, heat);
		const grade = gradeBlock(this.lighting?.post, postOn);
		gl.uniform4fv(at("grade0"), grade.subarray(0, 4));
		gl.uniform4fv(at("grade1"), grade.subarray(4, 8));
		gl.activeTexture(gl.TEXTURE3);
		gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
		gl.activeTexture(gl.TEXTURE11);
		gl.bindTexture(gl.TEXTURE_2D, this.glowTex[4]);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.glowTex[0]);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE11);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE3);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
		gl.enable(gl.DEPTH_TEST);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		// The place's depth drawn again only where it could not be copied.
		if (this.marks.testsDepth && !this.marksDepthNow)
			this.depthOnly(camera, [...this.draws, ...this.glass]);
	}

	/**
	 * The scene's depth copied into marksDepth, a texture of the same format
	 * (resolved from its samples, as drawHighlightMask's copy is), and the
	 * lines' program ready. False where either failed: the depth is then
	 * drawn again, as before.
	 */
	private copyMarksDepth(): boolean {
		const gl = this.gl;
		const { width: w, height: h } = this;
		let t = this.marksDepth;
		if (!t || t.width !== w || t.height !== h) {
			if (t) {
				gl.deleteTexture(t.tex);
				gl.deleteFramebuffer(t.fbo);
			}
			const tex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, this.depthFormat(), w, h);
			integerSampling(gl);
			gl.bindTexture(gl.TEXTURE_2D, null);
			const fbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
			const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			t = { width: w, height: h, tex, fbo };
			this.marksDepth = t;
			if (status !== gl.FRAMEBUFFER_COMPLETE) {
				this.noteGpuError(`The selection's depth copy is not complete (${glName(gl, status)})`);
				return false;
			}
		}
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFbo);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo);
		gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return true;
	}

	setSelection(boxes: Float32Array): void {
		this.marks.setBoxes(boxes);
	}

	// -- sky visibility: see skyBlock ------------------------------------------------

	private skyMaps: WebGLTexture | null = null;
	private skyFbo: WebGLFramebuffer | null = null;
	private depthProgram!: Program;
	/** What the shaders read, as skyBlock gives it; all 0, the maps are off. */
	private skyData: Float32Array = new Float32Array(SKY_BLOCK);
	/** All the maps are drawn again before the next frame: the parts moved. */
	private skyDirty = true;
	/** The sun's map alone is drawn again: the sun moved. */
	private sunDirty = true;
	/** Where the near maps were last drawn round: see nearSkyCentre. */
	private nearCentre: number[] | null = null;
	/** holdNear: a re-centre waiting for the camera to rest, the eye last seen, and when it last moved. */
	private nearWaiting = false;
	/** holdNear: terrain's nodes changed, the sky's maps not yet drawn again; the sun's due next frame. */
	private terrainHeld = false;
	private cascadesDue = false;
	private nearEye: number[] | null = null;
	private eyeMovedAt = 0;
	/** The camera's recent way, which the near maps are put ahead along. */
	private heading = new CameraHeading();
	private skyKey = -1;
	private sunKey = "";
	private lightKey = -1;
	/** The place's lights and the grid that finds them, on units 7 to 9: see lightGrid. */
	private lightTextures: WebGLTexture[] = [];

	/** The lights the grid was last filled for, to tell which changed: see lightChanges. */
	private lightsNow: readonly number[] | undefined;
	/** What changed lights reach, to fill again before the next frame: see lightGridDirty. */
	private gridDirty: StudBox[] = [];
	/**
	 * The lights changed: only the cells those that changed reach are filled
	 * again, unless the grid is filled whole anyway or too many changed.
	 */
	private lightsChanged(lights: readonly number[] | undefined, had: boolean): void {
		const changes = had && !this.gridStale ? lightChanges(this.lightsNow, lights) : null;
		this.lightsNow = lights ? [...lights] : undefined;
		if (changes && this.gridDirty.length + changes.length <= LIGHT_CHANGES_MOST)
			this.gridDirty.push(...changes);
		else {
			this.gridStale = true;
			this.gridDirty = [];
		}
	}

	private setLights(lights: readonly number[] | undefined): void {
		const gl = this.gl;
		// The same lights again, after an edit elsewhere: the grid already holds them.
		const key = fingerprint(lights);
		if (key === this.lightKey && this.lightKey !== -1) return;
		const had = this.hasLights && this.lightKey !== -1;
		this.lightKey = key;
		this.hasLights = !!lights && lights.length > 0;
		this.lightsChanged(lights, had);
		this.writeGridUniform();
		for (const t of this.lightTextures) gl.deleteTexture(t);
		const grid = lightGridFor(lights);
		const count = Math.max(1, (lights?.length ?? 0) / LIGHT_STRIDE);
		const data = new Float32Array(count * LIGHT_STRIDE);
		if (lights) data.set(lights);
		const rows = Math.max(1, Math.ceil(grid.index.length / 1024));
		const index = new Uint32Array(rows * 1024);
		index.set(grid.index);
		const make = (
			unit: number,
			internal: number,
			format: number,
			type: number,
			w: number,
			h: number,
			pixels: ArrayBufferView,
		) => {
			const t = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, pixels);
			return t;
		};
		this.lightTextures = [
			make(7, gl.RGBA32F, gl.RGBA, gl.FLOAT, 5, count, data),
			make(
				8,
				gl.RG32UI,
				gl.RG_INTEGER,
				gl.UNSIGNED_INT,
				LIGHT_TABLE_SIDE,
				LIGHT_TABLE_SIDE,
				grid.table,
			),
			make(9, gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, 1024, rows, index),
		];
		gl.activeTexture(gl.TEXTURE0);
	}
	private skyLocations = new Map<
		WebGLProgram,
		Record<
			| "views"
			| "info"
			| "near"
			| "nearAt"
			| "maps"
			| "lightData"
			| "lightTable"
			| "lightIndex"
			| "sunMaps"
			| "cells"
			| "cascViews"
			| "cascFar"
			| "cascTexel"
			| "cascSoftView"
			| "cascSoft"
			| "cascFade"
			| "coarse"
			| "coarseAt"
			| "reach",
			WebGLUniformLocation | null
		>
	>();

	private skyAt(program: WebGLProgram) {
		let at = this.skyLocations.get(program);
		if (!at) {
			const gl = this.gl;
			at = {
				views: gl.getUniformLocation(program, "skyViews"),
				info: gl.getUniformLocation(program, "skyInfo"),
				near: gl.getUniformLocation(program, "skyNear"),
				nearAt: gl.getUniformLocation(program, "skyNearAt"),
				maps: gl.getUniformLocation(program, "skyMaps"),
				lightData: gl.getUniformLocation(program, "lightData"),
				lightTable: gl.getUniformLocation(program, "lightTable"),
				lightIndex: gl.getUniformLocation(program, "lightIndex"),
				sunMaps: gl.getUniformLocation(program, "sunMaps"),
				cells: gl.getUniformLocation(program, "skyCells"),
				coarse: gl.getUniformLocation(program, "skyCoarse"),
				coarseAt: gl.getUniformLocation(program, "skyCoarseAt"),
				reach: gl.getUniformLocation(program, "skyReach"),
				cascViews: gl.getUniformLocation(program, "cascViews"),
				cascFar: gl.getUniformLocation(program, "cascFar"),
				cascTexel: gl.getUniformLocation(program, "cascTexel"),
				cascSoftView: gl.getUniformLocation(program, "cascSoftView"),
				cascSoft: gl.getUniformLocation(program, "cascSoft"),
				cascFade: gl.getUniformLocation(program, "cascFade"),
			};
			this.skyLocations.set(program, at);
		}
		return at;
	}

	/**
	 * Shadow map precision Half, or Automatic on a touch screen or with little
	 * memory (skyMapsHalf), as WebGpuView's skyHalf and sunMapsHalf: the sky's
	 * and the sun's maps at 16 bits a texel, half their memory and half what
	 * each of their taps reads. Set before the view starts.
	 */
	mapsHalf = false;

	private mapFormat(): number {
		return this.mapsHalf ? this.gl.DEPTH_COMPONENT16 : this.gl.DEPTH_COMPONENT32F;
	}

	private makeSkyMaps(): void {
		const gl = this.gl;
		this.depthProgram = this.link(VS_DEPTH, FS_DEPTH);
		this.skyMaps = gl.createTexture();
		gl.activeTexture(gl.TEXTURE6);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.skyMaps);
		// A layer past the sky's: a WeatherEffect's map of see-through roofs (drawWeatherCover).
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, this.mapFormat(), SKY_MAP, SKY_MAP, SKY_LAYERS + 1);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
		gl.activeTexture(gl.TEXTURE0);
		this.skyFbo = gl.createFramebuffer();
	}

	// -- the sun's cascades: see cascadeBlock ----------------------------------------

	private sunMaps: WebGLTexture | null = null;
	/** The cascades last drawn: what the shaders read, and to draw them again only when they moved. */
	private cascadeLast: Float32Array = new Float32Array(CASCADE_BLOCK);
	private cadence = new CascadeCadence();
	/** The sun's maps are of a view with no perspective. */
	private shadowsOrtho = false;
	/** The place's box, kept with its fingerprint. */
	private box: { min: number[]; max: number[] } | null = null;

	/** Whether the sun's maps hold the soft cascade's layer: as WebGpuView's softLayer. */
	private softLayer = false;

	private makeCascades(): void {
		const gl = this.gl;
		this.softLayer = hasSoftCascade(this.quality);
		this.sunMaps = gl.createTexture();
		gl.activeTexture(gl.TEXTURE10);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sunMaps);
		gl.texStorage3D(
			gl.TEXTURE_2D_ARRAY,
			1,
			this.mapFormat(),
			this.shadowMap,
			this.shadowMap,
			// A layer a sharp cascade, and the soft one's in a corner of a fourth.
			SUN_CASCADES.length + (this.softLayer ? 1 : 0),
		);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
		gl.activeTexture(gl.TEXTURE0);
	}

	/** The sun's cascades for this view, drawn again when they or the parts moved. */
	private drawCascades(camera: Camera, partsMoved: boolean): void {
		// Shadows frozen from the Rendering panel: the maps drawn last are sampled as they are.
		if (this.render.freezeShadows) return;
		const gl = this.gl;
		const l = this.lighting;
		const fits: CascadeFit[] = [];
		const block = cascadeBlock(
			camera,
			this.width / this.height,
			l?.sun ?? [0, 1, 0],
			this.box,
			l?.shadowSoftness ?? 0.2,
			l?.sunShadows ?? true,
			false,
			this.quality,
			this.shadowMap,
			fits,
		);
		// While only the camera moves, only the maps whose slice left them: see CascadeCadence.
		// All of them as the perspective comes or goes, so that it has the very shadows it had.
		const turned = this.shadowsOrtho !== !!camera.ortho;
		this.shadowsOrtho = !!camera.ortho;
		const step = this.cadence.next(
			block,
			fits,
			this.cascadeLast,
			l?.sun ?? [0, 1, 0],
			partsMoved || turned,
		);
		if (!step) return;
		const due = step.due;
		this.cascadeLast = step.block;
		if (step.block[SUN_CASCADES.length * 16 + 7] !== 1 || !this.sunMaps) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
		gl.drawBuffers([gl.NONE]);
		gl.readBuffer(gl.NONE);
		gl.viewport(0, 0, this.shadowMap, this.shadowMap);
		gl.useProgram(this.depthProgram.program);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.clearDepth(1);
		due.forEach((drawn, k) => {
			// The soft cascade (k 3): its matrix past the sharp ones', its map a corner of its layer.
			const soft = k === SUN_CASCADES.length;
			if (!drawn || (soft && !this.softLayer)) return;
			this.redrawn.sunMaps++;
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.sunMaps, 0, k);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			const side = soft ? Math.min(SOFT_MAP, this.shadowMap) : this.shadowMap;
			gl.viewport(0, 0, side, side);
			const at = soft ? SOFT_AT : k * 16;
			const viewProj = step.block.subarray(at, at + 16);
			gl.uniformMatrix4fv(this.depthProgram.viewProj, false, viewProj);
			this.mapSolids(viewProj);
		});
		gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, null, 0, 0);
		gl.enable(gl.CULL_FACE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	/** The maps, as WebGpuView's drawSkyMaps: the whole place's, the sun's, the near ones. */
	private drawSkyMaps(
		which: { far: boolean; sun: boolean; near: boolean },
		centre: number[],
	): void {
		// Shadows frozen from the Rendering panel: the maps drawn last are sampled as they are.
		if (this.render.freezeShadows) return;
		const gl = this.gl;
		this.skyDirty = false;
		this.sunDirty = false;
		this.nearCentre = centre;
		// With Near sky maps off (Levels 1 to 12) no pixel and no cell reads
		// the near maps (has(nearSky)): none is drawn or opened, and only the
		// lighting cells are found again, from the far maps, as WebGpuView's.
		// Eight maps of the whole place near the camera were drawn at every
		// re-centre and thrown away.
		const nearMaps = which.near && featureOn(this.render.features, "nearSkyMaps");
		if (nearMaps) this.redrawn.nearMaps++;
		if (which.far) {
			this.redrawn.farMaps++;
			// Terrain held for the camera to rest is in these.
			this.terrainHeld = false;
		}
		const box = this.placeBounds();
		this.skyData = skyBlock(box, this.lighting?.sun ?? [0, 1, 0], false);
		if (box) nearSkyInto(this.skyData, box, centre, false);
		if (!box || !this.skyMaps) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
		gl.drawBuffers([gl.NONE]);
		gl.readBuffer(gl.NONE);
		gl.viewport(0, 0, SKY_MAP, SKY_MAP);
		gl.useProgram(this.depthProgram.program);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.clearDepth(1);
		for (let k = 0; k < SKY_LAYERS; k++) {
			const drawn = k < SKY_VIEWS ? which.far : k === SKY_VIEWS ? which.sun : nearMaps;
			if (!drawn) continue;
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.skyMaps, 0, k);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			const viewProj = this.skyData.subarray(k * 16, k * 16 + 16);
			gl.uniformMatrix4fv(this.depthProgram.viewProj, false, viewProj);
			this.mapSolids(viewProj);
		}
		gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, null, 0, 0);
		if (nearMaps && passesOf(this.render.features).thinParts) this.openNearMaps();
		gl.enable(gl.CULL_FACE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.activeTexture(gl.TEXTURE6);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.skyMaps);
		gl.activeTexture(gl.TEXTURE0);
	}

	/** The near maps' opening, made once: see WebGpuView's makeSkyOpen. Null where floats can't be drawn into. */
	private skyOpen?: {
		fromDepth: WebGLProgram;
		float: WebGLProgram;
		scratch: [WebGLTexture, WebGLTexture];
		fbos: [WebGLFramebuffer, WebGLFramebuffer];
		raw: WebGLSampler;
	} | null;

	private makeSkyOpen(): typeof this.skyOpen {
		const gl = this.gl;
		if (!gl.getExtension("EXT_color_buffer_float")) return null;
		const scratch = [0, 1].map(() => {
			const t = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, SKY_MAP, SKY_MAP);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			return t;
		}) as [WebGLTexture, WebGLTexture];
		gl.bindTexture(gl.TEXTURE_2D, null);
		const fbos = scratch.map((t) => {
			const fbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
			return fbo;
		}) as [WebGLFramebuffer, WebGLFramebuffer];
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		// The near maps read as depths, not compared: a sampler of their own.
		const raw = gl.createSampler()!;
		gl.samplerParameteri(raw, gl.TEXTURE_COMPARE_MODE, gl.NONE);
		gl.samplerParameteri(raw, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.samplerParameteri(raw, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		return {
			fromDepth: this.link(VS_FULL, FS_OPEN_DEPTH).program,
			float: this.link(VS_FULL, FS_OPEN_FLOAT).program,
			scratch,
			fbos,
			raw,
		};
	}

	/** A uniform's location in a program, looked up once: use() sets these each frame. */
	private locations = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
	private loc(program: WebGLProgram, name: string): WebGLUniformLocation | null {
		let names = this.locations.get(program);
		if (!names) {
			names = new Map();
			this.locations.set(program, names);
		}
		let at = names.get(name);
		if (at === undefined) {
			at = this.gl.getUniformLocation(program, name);
			names.set(name, at);
		}
		return at;
	}

	/** Opens the near maps just drawn, as WebGpuView's openNearMaps. */
	private openNearMaps(): void {
		const gl = this.gl;
		if (this.skyOpen === undefined) this.skyOpen = this.makeSkyOpen();
		const o = this.skyOpen;
		if (!o || !this.skyMaps) return;
		const texel = (2 * SKY_NEAR * 1.75) / SKY_MAP;
		const r = Math.max(1, Math.round(SKY_OPEN / 2 / texel));
		const at = (prog: WebGLProgram, name: string) => gl.getUniformLocation(prog, name);
		const func = gl.getParameter(gl.DEPTH_FUNC) as number;
		const grow = nearOpenGrow(r);
		gl.disable(gl.CULL_FACE);
		gl.viewport(0, 0, SKY_MAP, SKY_MAP);
		// Only the texels read, and enough round them for those to come out as
		// the whole map's opening gives them, as WebGpuView's openNearMaps: a
		// third or so of the map (nearReadRect). Its rows count from the top;
		// GL's from the bottom. The rest of the layer keeps the depth as drawn,
		// which no lookup reaches.
		gl.enable(gl.SCISSOR_TEST);
		for (let k = 0; k < SKY_VIEWS; k++) {
			const [x, top, w, h] = nearReadRect(this.skyData, k, grow);
			gl.scissor(x, SKY_MAP - top - h, w, h);
			// The farthest across, from the map's depth, into scratch 0.
			gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbos[0]);
			gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
			gl.disable(gl.DEPTH_TEST);
			gl.useProgram(o.fromDepth);
			gl.activeTexture(gl.TEXTURE12);
			gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.skyMaps);
			gl.bindSampler(12, o.raw);
			gl.uniform1i(at(o.fromDepth, "srcDepth"), 12);
			gl.uniform1i(at(o.fromDepth, "layer"), SKY_NEAR_LAYER + k);
			gl.uniform4f(at(o.fromDepth, "f"), 1, 0, r, 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindSampler(12, null);
			gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
			// The farthest down, then the nearest across, between the scratch maps.
			gl.useProgram(o.float);
			gl.uniform1i(at(o.float, "srcFloat"), 12);
			for (const [into, from, step] of [
				[1, 0, [0, 1, r, 0]],
				[0, 1, [1, 0, r, 1]],
			] as const) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbos[into]);
				gl.bindTexture(gl.TEXTURE_2D, o.scratch[from]);
				gl.uniform4f(at(o.float, "f"), step[0], step[1], step[2], step[3]);
				gl.uniform1f(at(o.float, "toDepth"), 0);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			// The nearest down, back into the map's depth.
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
			gl.drawBuffers([gl.NONE]);
			gl.framebufferTextureLayer(
				gl.FRAMEBUFFER,
				gl.DEPTH_ATTACHMENT,
				this.skyMaps,
				0,
				SKY_NEAR_LAYER + k,
			);
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.ALWAYS);
			gl.depthMask(true);
			gl.bindTexture(gl.TEXTURE_2D, o.scratch[0]);
			gl.uniform4f(at(o.float, "f"), 0, 1, r, 1);
			gl.uniform1f(at(o.float, "toDepth"), 1);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, null, 0, 0);
			gl.bindTexture(gl.TEXTURE_2D, null);
		}
		gl.disable(gl.SCISSOR_TEST);
		gl.activeTexture(gl.TEXTURE0);
		gl.depthFunc(func);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
	}

	/** The camera's view and projection, reversed or not. */
	private projection(camera: Camera, reverse: boolean): Float32Array {
		return viewProjection(camera, this.width / this.height, reverse, reverse);
	}

	/** The parts' view and projection, as this view draws them. */
	private viewProj(camera: Camera): Float32Array {
		return jitterClip(
			this.projection(camera, this.clipControl !== null),
			this.jitter,
			this.width,
			this.height,
		);
	}

	private use(prog: Program, camera: Camera): void {
		const gl = this.gl;
		gl.useProgram(prog.program);
		const reversed = this.clipControl !== null;
		const projection = (reverse: boolean) => this.projection(camera, reverse);
		const vp = this.viewProj(camera);
		gl.uniformMatrix4fv(prog.viewProj, false, vp);
		const debug = renderDebug(this.render);
		debug[1] = this.lampBit(debug[1]);
		gl.uniform4fv(this.loc(prog.program, "R"), debug);
		gl.uniform1f(this.loc(prog.program, "logFar"), logFarOf(camera));
		// The sky's rays through the usual projection's far plane, the same in either depth.
		if (prog.invViewProj)
			gl.uniformMatrix4fv(prog.invViewProj, false, invert(reversed ? projection(false) : vp));
		if (prog.block) {
			const block = lightingBlock(this.lighting, camera.eye, 1);
			// Under the water: its fog round the camera (water.ts's underFog).
			this.water.underFog(block, FOG_AT, this.lighting, camera.eye);
			gl.uniform4fv(prog.block, block);
		}
		const sky = this.skyAt(prog.program);
		if (sky.views) {
			gl.uniformMatrix4fv(sky.views, false, this.skyData.subarray(0, 16 * SKY_LAYERS));
			gl.uniform4fv(sky.info, this.skyData.subarray(16 * SKY_LAYERS, 16 * SKY_LAYERS + 4));
			gl.uniform4fv(sky.near, this.skyData.subarray(16 * SKY_LAYERS + 4, 16 * SKY_LAYERS + 8));
			gl.uniform4fv(sky.nearAt, this.skyData.subarray(16 * SKY_LAYERS + 8, 16 * SKY_LAYERS + 12));
			gl.uniform1i(sky.maps, 6);
			gl.uniform1i(sky.lightData, 7);
			gl.uniform1i(sky.lightTable, 8);
			gl.uniform1i(sky.lightIndex, 9);
			gl.uniform1i(sky.sunMaps, 10);
			gl.uniform1i(sky.cells, 13);
			gl.uniform1i(sky.coarse, COARSE_UNIT);
			gl.uniform4fv(sky.coarseAt, this.coarseAt);
			gl.uniform1f(sky.reach, this.skyReach);
			const n = SUN_CASCADES.length * 16;
			gl.uniformMatrix4fv(sky.cascViews, false, this.cascadeLast.subarray(0, n));
			gl.uniform4fv(sky.cascFar, this.cascadeLast.subarray(n, n + 4));
			gl.uniform4fv(sky.cascTexel, this.cascadeLast.subarray(n + 4, n + 8));
			gl.uniformMatrix4fv(
				sky.cascSoftView,
				false,
				this.cascadeLast.subarray(SOFT_AT, SOFT_AT + 16),
			);
			gl.uniform4fv(sky.cascSoft, this.cascadeLast.subarray(SOFT_AT + 16, SOFT_AT + 20));
			gl.uniform4fv(sky.cascFade, this.cascadeLast.subarray(FADE_AT, FADE_AT + 4));
		}
		gl.uniform3f(prog.screen, this.width, this.height, 0);
		gl.uniform3f(this.loc(prog.program, "eye"), camera.eye[0], camera.eye[1], camera.eye[2]);
		const grid = this.gridAt(prog.program);
		if (grid.info) gl.uniform4fv(grid.info, this.gridBlock.subarray(4 * LIGHT_GRID_CASCADES));
		if (grid.a) {
			this.gridUnits();
			gl.uniform1i(grid.a, 22);
			gl.uniform1i(grid.b, 23);
			gl.uniform4fv(grid.c, this.gridBlock.subarray(0, 4 * LIGHT_GRID_CASCADES));
		}
		// A CloudEffect's shadows, in a program built for them: the clouds' noise on its own unit.
		const shadeAt = this.shadeNow && this.loc(prog.program, "cloudShade");
		if (shadeAt && this.shadeNow) {
			gl.uniform4fv(shadeAt, this.shadeNow);
			gl.uniform1i(this.loc(prog.program, "cloudShadeNoise"), CLOUD_NOISE_UNIT);
			gl.activeTexture(gl.TEXTURE0 + CLOUD_NOISE_UNIT);
			gl.bindTexture(gl.TEXTURE_2D, this.cloudNoise);
			gl.activeTexture(gl.TEXTURE0);
		}
		// A WeatherEffect's surfaces, in a program built for them.
		const weatherAt = this.weatherCoverNow && this.loc(prog.program, "weather");
		if (weatherAt && this.weatherCoverNow) gl.uniform4fv(weatherAt, this.weatherCoverNow);
		if (prog === this.main) {
			this.lampUnits(prog);
			const c = this.reflCentre ?? camera.eye;
			gl.uniform3f(this.loc(prog.program, "reflCentre"), c[0], c[1], c[2]);
		}
		const reflSky = this.loc(prog.program, "reflSkyOn");
		if (reflSky)
			gl.uniform1f(
				reflSky,
				this.skyOn && passesOf(this.render.features).skyImages
					? this.lighting.skyboxSun
						? 2
						: 1
					: 0,
			);
	}

	private solids(
		draws: {
			vao: WebGLVertexArrayObject;
			indexCount: number;
			type: number;
			count: number;
			wire: WireSource;
		}[] = this.draws,
	): void {
		const gl = this.gl;
		for (const d of draws)
			this.drawRuns(d.vao, d.wire.instances, d, gl.TRIANGLES, d.indexCount, d.type, d.count);
		gl.bindVertexArray(null);
	}

	/**
	 * The solid parts a sun or sky map sees, drawn: the chunks within its four
	 * sides, as WebGpuView's mapSolids. Its near and far are not tested, so
	 * what stands between the light and the map's box, and casts into it, is
	 * drawn too. The camera's own runs are kept aside meanwhile.
	 */
	private mapSolids(
		viewProj: Float32Array,
		draws: (Draw & { chunks?: Chunk[] })[] = this.draws,
	): void {
		const planes = sidePlanes(viewProj);
		const camera = this.runs;
		this.runs = new Map();
		for (const d of draws)
			if (d.chunks)
				this.runs.set(
					d,
					visibleRuns(d.chunks, (c) => boxInView(planes, c.min, c.max), WEBGL2_RUN_GAP),
				);
		// No sun or sky map sees the grass: it is the camera's alone.
		if (this.grassDraw) this.runs.set(this.grassDraw, []);
		this.solids(draws);
		this.runs = camera;
	}

	/** WebGL2's own swap already waits for the GPU, so there is nothing to wait on. */
	settled(): Promise<void> {
		return Promise.resolve();
	}

	/**
	 * Once the GPU has done everything asked of it so far: a fence, looked at
	 * every millisecond or so. For Automatic's light objects resolution to
	 * time a frame by, as WebGPU's frames are timed by settled; settled itself
	 * stays at once, as everything else here paces by it.
	 */
	gpuDone(): Promise<void> {
		const gl = this.gl;
		const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		if (!sync) return Promise.resolve();
		gl.flush();
		return new Promise((resolve) => {
			const look = () => {
				const state = gl.clientWaitSync(sync, 0, 0);
				if (state === gl.TIMEOUT_EXPIRED) {
					setTimeout(look, 1);
					return;
				}
				gl.deleteSync(sync);
				resolve();
			};
			look();
		});
	}

	// -- the lamp light at half size: see lampsAt ---------------------------------------

	private lampProgram!: Program;
	/** Float colour targets and the units for them: else light objects stay full. */
	private lampAble = false;
	/** Light objects' resolution: full, the half-size pass not drawn; half or quarter its share. */
	private lampModeNow: "full" | "half" | "quarter" = "full";
	private lampTargets: {
		fbo: WebGLFramebuffer;
		light: WebGLTexture;
		shine: WebGLTexture;
		normal: WebGLTexture;
		depth: WebGLRenderbuffer;
		width: number;
		height: number;
	} | null = null;
	/** A texel of nothing, for the lamp units while the pass is not drawn. */
	private lampBlank: WebGLTexture | null = null;

	setLampMode(mode: "full" | "half" | "quarter"): void {
		if (mode === this.lampModeNow) return;
		this.lampModeNow = mode;
		this.lampTargets = null;
		this.onRedraw?.();
	}

	/** The half-size pass's bit: as the lamp mode says, where the place has lights and the grid is off. */
	private lampBit(bits: number): number {
		let out = bits & ~(FEATURE_BIT.halfLamps | FEATURE_BIT.skyGrid);
		if (this.ambientGrid && bits & FEATURE_BIT.skyShadows) out |= FEATURE_BIT.skyGrid;
		return this.lampAble &&
			this.lampModeNow !== "full" &&
			this.hasLights &&
			this.gridCell === null &&
			lightObjectsOn(this.render.features)
			? out | FEATURE_BIT.halfLamps
			: out;
	}

	/** Ambient lighting's Grid (Settings): see FEATURE_BIT.skyGrid. */
	private ambientGrid = false;

	/**
	 * What WebGL refused, each once, at most GPU_ERRORS, as WebGpuView's:
	 * a program that did not build, a target not complete, and the error
	 * WebGL last kept, read when asked (a benchmark asks a few times a
	 * station), not every frame, which would wait on the GPU.
	 */
	private seenErrors: string[] = [];
	/** Highlights' shaders did not build: they are not tried again. */
	private hlFailed = false;
	/**
	 * The first frame a place's Highlights are drawn in, what their mask and
	 * the outline's rows came to is read back, once: an iPad's WebGL2 drew
	 * neither fill nor outline and said no error (1.1.0-canary.141).
	 */
	private hlChecked: "mask" | "rows" | "done" = "done";

	private noteHighlightCheck(what: string): void {
		this.noteGpuError(`Highlights: ${what}`);
		this.hlChecked = "done";
	}

	/**
	 * The bound RGBA8 target's pixels whose red byte is not 0, of every 8th
	 * row, and how many of each byte: a row at a time, to keep the copy small.
	 */
	private countedPixels(w: number, h: number): { count: number; values: Map<number, number> } {
		const gl = this.gl;
		const row = new Uint8Array(w * 4);
		const values = new Map<number, number>();
		let count = 0;
		for (let y = 0; y < h; y += 8) {
			gl.readPixels(0, y, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
			for (let x = 0; x < w; x++) {
				const v = row[x * 4];
				if (v === 0) continue;
				count++;
				values.set(v, (values.get(v) ?? 0) + 1);
			}
		}
		const e = gl.getError();
		if (e !== gl.NO_ERROR)
			this.noteGpuError(`Highlights' check could not read back (${glName(gl, e)})`);
		return { count, values };
	}

	/**
	 * Where an iPad's mask came out empty (1.1.0-canary.142): the same parts
	 * drawn into it again, once, by shaders that each stop sooner, no depth
	 * test and no culling, and what each wrote said. A constant; the part's
	 * id plus one; and the row read for it plus 100 (its slot in the low
	 * byte). Which one first writes nothing is where the mask pass fails.
	 */
	private highlightSelfTest(camera: Camera, lists: readonly Draw[], fbo: WebGLFramebuffer): void {
		const gl = this.gl;
		const hl = this.hl;
		if (!hl) return;
		const head = `#version 300 es
precision highp float; precision highp int; flat in uint vId;
uniform highp usampler2D hlRows;
out vec4 o;
void main() {
`;
		const byte = (v: string) => `o = vec4(float(${v}) / 255.0, 0.0, 0.0, 1.0); }`;
		const tests: [string, string][] = [
			["constant", byte("7u")],
			["ids", byte("min(vId + 1u, 255u)")],
			[
				"rows",
				`uint r = texelFetch(hlRows, ivec2(int(vId & 4095u), int(vId >> 12u)), 0).r; ${byte("(r & 255u) + 100u")}`,
			],
		];
		const said: string[] = [];
		gl.disable(gl.SCISSOR_TEST);
		// Reading back: the mask cleared to 9 and read, so an empty mask is the mask's, not the read's.
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.clearBufferfv(gl.COLOR, 0, new Float32Array([9 / 255, 0, 0, 0]));
		const cleared = this.countedPixels(this.width, this.height);
		said.push(`read back ${cleared.count}${cleared.values.has(9) ? " (9)" : ""}`);
		for (const [name, body] of tests) {
			let prog: Program;
			try {
				prog = this.link(VS, head + body);
			} catch (err) {
				said.push(`${name} did not build (${String(err).slice(0, 80)})`);
				continue;
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.viewport(0, 0, this.width, this.height);
			gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
			this.use(prog, camera);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, hl.rows);
			gl.uniform1i(this.loc(prog.program, "hlRows"), 0);
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.CULL_FACE);
			gl.disable(gl.BLEND);
			gl.disable(gl.SCISSOR_TEST);
			gl.colorMask(true, true, true, true);
			for (const d of lists) {
				gl.bindVertexArray(d.vao);
				gl.drawElementsInstanced(gl.TRIANGLES, d.indexCount, d.type, 0, d.count);
			}
			gl.bindVertexArray(null);
			const { count, values } = this.countedPixels(this.width, this.height);
			const top = [...values]
				.sort((a, b) => b[1] - a[1])
				.slice(0, 6)
				.map(([v, n]) => `${v}×${n}`)
				.join(" ");
			said.push(`${name} ${count}${top ? ` (${top})` : ""}`);
			gl.deleteProgram(prog.program);
		}
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.enable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
		gl.depthMask(true);
		const scissor = gl.getParameter(gl.SCISSOR_BOX) as Int32Array;
		const front = gl.getParameter(gl.FRONT_FACE) === gl.CW ? "CW" : "CCW";
		this.noteGpuError(
			`Highlights' self-test, pixels written (every 8th row): ${said.join("; ")}. Rows texture ${HL_ROW_WIDTH}×${Math.ceil(hl.count / HL_ROW_WIDTH)}, ids under ${hl.count}; front face ${front}, scissor ${[...scissor].join(",")}`,
		);
	}

	gpuErrors(): readonly string[] {
		const gl = this.gl;
		const e = gl.isContextLost() ? gl.NO_ERROR : gl.getError();
		if (e !== gl.NO_ERROR) this.noteGpuError(`WebGL error ${glName(gl, e)}`);
		return this.seenErrors;
	}

	private noteGpuError(message: string): void {
		const text = message.trim().replace(/\s+/g, " ").slice(0, 900);
		if (this.seenErrors.length >= GPU_ERRORS || this.seenErrors.includes(text)) return;
		this.seenErrors.push(text);
	}

	setAmbientGrid(on: boolean): void {
		if (on === this.ambientGrid) return;
		this.ambientGrid = on;
		this.onRedraw?.();
	}

	/** Sky light reach (Settings), studs from the eye; 0, unlimited: the shaders' skyReach. */
	private skyReach = 0;

	setSkyReach(studs: number): void {
		if (studs === this.skyReach) return;
		this.skyReach = studs;
		this.onRedraw?.();
	}

	/** The half-size pass's step across the render: see halfPassStep. */
	private lampStep(): number {
		return halfPassStep(
			this.lampModeNow === "quarter" ? 4 : 2,
			this.width,
			this.canvas?.clientWidth ?? 0,
		);
	}

	/** The pass's targets, made again when the frame or the mode changed. */
	private makeLampTargets(): NonNullable<WebGl2View["lampTargets"]> {
		const gl = this.gl;
		const was = this.lampTargets;
		const step = this.lampStep();
		const width = Math.max(1, Math.ceil(this.width / step));
		const height = Math.max(1, Math.ceil(this.height / step));
		if (was && was.width === width && was.height === height) return was;
		if (was) {
			for (const t of [was.light, was.shine, was.normal]) gl.deleteTexture(t);
			gl.deleteRenderbuffer(was.depth);
			gl.deleteFramebuffer(was.fbo);
		}
		const texture = (format: number, type: number, base: number) => {
			const t = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, base, type, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			return t;
		};
		const light = texture(gl.RGBA16F, gl.HALF_FLOAT, gl.RGBA);
		const shine = texture(gl.RGBA16F, gl.HALF_FLOAT, gl.RGBA);
		const normal = texture(gl.RGBA8, gl.UNSIGNED_BYTE, gl.RGBA);
		const depth = gl.createRenderbuffer()!;
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, this.depthFormat(), width, height);
		const fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, light, 0);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, shine, 0);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, normal, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
		this.lampTargets = { fbo, light, shine, normal, depth, width, height };
		return this.lampTargets;
	}

	/** The solid parts' lamp light at half size, for the camera's pass to read. */
	private drawLamps(camera: Camera): void {
		const gl = this.gl;
		const t = this.makeLampTargets();
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
		gl.viewport(0, 0, t.width, t.height);
		// Its own state: a clear of depth does nothing while depth writes are
		// off, as a pass before may leave them, and the last frame's depth then
		// refused every fragment at the same depth.
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.depthFunc(this.nearer);
		gl.colorMask(true, true, true, true);
		gl.disable(gl.BLEND);
		// No distance agrees with -1: nothing drawn there is worked out where it is read.
		gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, -1]);
		gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
		gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]);
		gl.clearBufferfv(gl.DEPTH, 0, [this.farDepth]);
		// Its own pixels are the frame's at the pass's size: the jitter is the frame's own.
		this.use(this.lampProgram, camera);
		// Its light textures' units by hand: use() sets them only with the sky
		// maps, which this program reads none of, and left on unit 0 the three
		// are of two types, which refuses every draw.
		const at = (name: string) => gl.getUniformLocation(this.lampProgram.program, name);
		gl.uniform1i(at("lightData"), 7);
		gl.uniform1i(at("lightTable"), 8);
		gl.uniform1i(at("lightIndex"), 9);
		this.solids();
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.width, this.height);
	}

	/** The pass's textures on units 25 to 27 for the main program, or a blank where it is not drawn. */
	private lampUnits(prog: Program): void {
		const gl = this.gl;
		const t = this.lampTargets;
		if (!this.lampBlank) {
			this.lampBlank = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, this.lampBlank);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		}
		const textures = t && this.lampBit(0) ? [t.light, t.shine, t.normal] : null;
		["lampLight", "lampShine", "lampNormal"].forEach((name, k) => {
			gl.activeTexture(gl.TEXTURE0 + 25 + k);
			gl.bindTexture(gl.TEXTURE_2D, textures?.[k] ?? this.lampBlank);
			gl.uniform1i(gl.getUniformLocation(prog.program, name), 25 + k);
		});
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform2f(
			gl.getUniformLocation(prog.program, "lampScale"),
			(t?.width ?? 1) / this.width,
			(t?.height ?? 1) / this.height,
		);
	}

	/** The frame has no perspective, as WebGpuView's. */
	private ortho = false;

	draw(camera: Camera, still = false): void {
		this.water.flat = camera.ortho === true;
		const gl = this.gl;
		const started = performance.now();
		this.ortho = !!camera.ortho;
		this.grassFrame(camera.eye);
		// The main program built for this frame's switches, once linked: see mainFor.
		this.shadeNow = this.cloudShadeNow();
		this.weatherCoverNow = this.weatherCoverBlockNow();
		this.main = this.mainFor(
			this.litBits(),
			false,
			this.shadeNow !== null,
			this.weatherCoverNow !== null,
		);
		this.genericFrame = this.main === this.generic;
		// Still-frame TAA, as WebGpuView's.
		const aaPass = antialiasInfo(this.antialias).pass;
		this.taaWeight = 1;
		this.jitter = [0, 0];
		if (aaPass === "taa") {
			const moving = this.effects?.last.moving ?? false;
			const step = this.still.next(
				still,
				`${cameraKey(camera)} ${this.width}x${this.height}`,
				moving,
			);
			this.jitter = step.jitter;
			this.taaWeight = step.weight;
		}
		this.outFbo = aaPass !== "none" && this.aaFbo ? this.aaFbo : null;
		// Copied again by addGlow where this frame draws the place off screen.
		this.marksDepthNow = false;
		this.tally = { draws: 0, instances: 0, triangles: 0 };
		const { mode } = this.render;
		const show = passesOf(this.render.features);
		const heat = sharesView(mode);
		const wire = mode === "wireframe";
		// The heatmaps and the wireframe are the place's shapes alone; the sun
		// maps' tints are left as they are drawn.
		const tinted = mode === "sunMaps";
		// Highlight instances, over the picture as Studio draws them: not on a heatmap or the wireframe.
		const hlOn =
			this.hl !== null && !heat && !wire && featureOn(this.render.features, "highlightObjects");
		const postOn = this.postOn && show.post && !heat && !wire && !tinted;
		// A BloomEffect is Neon's glow's strength and spread alone, as WebGpuView's (glowShape).
		const glowOn = this.glowing && show.glow && !heat && !wire && !tinted;
		// With its test switch (glowInViewTest), none of the glow's passes where
		// nothing that glows is on the screen: its source and its blurred copies
		// would hold nothing, and each broke the place's own pass to be drawn.
		// How the place is drawn (composite) goes by glowOn still, so the
		// picture's own path does not turn with the camera.
		const glowing =
			glowOn && (!featureOn(this.render.features, "glowInViewTest") || this.glowInView(camera));
		// A LensEffect: everything drawn into its frame in the canvas's place,
		// and laid into the canvas last (lensPass), as WebGpuView's.
		this.shownFbo = this.lensFrameFor(postOn, mode);
		if (this.shownFbo && !this.outFbo) this.outFbo = this.shownFbo;
		// holdNear: how long the camera has rested, and terrain's nodes that
		// changed while it moved drawn into the sky's maps once it has.
		let rested = true;
		if (WebGl2View.holdNear) {
			const now = performance.now();
			const eye = camera.eye;
			if (!this.nearEye || eye.some((v, a) => v !== this.nearEye![a])) this.eyeMovedAt = now;
			this.nearEye = [...eye];
			rested = now - this.eyeMovedAt >= NEAR_REST_MS;
			if (this.terrainHeld && rested) {
				this.terrainHeld = false;
				this.skyDirty = true;
			}
		}
		const partsMoved = this.skyDirty;
		const clock = this.clock;
		clock?.start();
		if (this.probe === "empty") {
			// A profile's empty frame: the screen cleared, nothing drawn.
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, this.width, this.height);
			gl.clearColor(0.16, 0.17, 0.19, 1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			clock?.mark("place");
			clock?.end();
			this.lastTally = this.tally;
			this.cpuMs = performance.now() - started;
			return;
		}
		this.usualDepth(true);
		const centre = nearSkyCentre(
			camera.eye,
			this.nearCentre,
			this.heading.update(camera.eye),
			camera.at,
		);
		let nearMoved = !this.nearCentre || centre.some((v, a) => v !== this.nearCentre![a]);
		if (WebGl2View.holdNear) {
			// Held while the camera has moved lately; the parts moving draws them at once.
			this.nearWaiting = nearMoved && this.nearCentre !== null && !this.skyDirty && !rested;
			if (this.nearWaiting) nearMoved = false;
		}
		const nearDrawn = this.skyDirty || nearMoved;
		if (this.skyDirty || this.sunDirty || nearMoved) {
			this.drawSkyMaps(
				{
					far: this.skyDirty,
					sun: this.skyDirty || this.sunDirty,
					near: this.skyDirty || nearMoved,
				},
				centre,
			);
			clock?.mark("skyMaps");
		}
		// While the stages are profiled, the sun's maps are drawn every frame,
		// as when the camera moves: a still camera draws them only once.
		// Every frame profiled still; on their own cadence profiled moving: see WebGpuView.
		this.drawCascades(
			camera,
			partsMoved || this.cascadesDue || (this.clock !== null && !this.profileCadence),
		);
		this.cascadesDue = false;
		this.drawWeatherRoof(camera);
		this.drawWeatherCover(camera);
		clock?.mark("shadows");
		if (nearDrawn) {
			this.fillCells(camera);
			clock?.mark("skyCells");
		}
		// The coarse cells come after the lighting cells, whose framebuffer and draw they share.
		if (this.cellFbo && this.updateCoarse(camera, partsMoved)) clock?.mark("skyCells");
		// Not a whole cascade in a frame that drew the near maps: the next.
		if (this.fillLightGrid(camera, !nearDrawn)) clock?.mark("lightGrid");
		// The parts moved or the light changed: the cube shows them again.
		// Not on the reflection grid for the near maps alone, as WebGpuView's:
		// they follow the camera, and every kept cube was thrown away as it moved.
		if (partsMoved || (nearDrawn && this.reflGrid === null)) this.reflStale();
		this.drawReflections(camera);
		// The camera's passes from here draw only the chunks in view.
		this.cull(camera, [...this.draws, ...this.glass]);
		const culling = passesOf(this.render.features);
		// For occlusion alone: none while nothing is tested against it or the eye moves.
		if (culling.occlusion && this.occludable && !this.eyeMoving) {
			this.drawFar(camera);
			clock?.mark("occlusion");
		}
		this.usualDepth(false);
		gl.clearDepth(this.farDepth);
		// The lights at half size, before the passes that read them, in the
		// camera's own depth (reversed where it can be).
		if (this.lampBit(0) && !heat && !wire && !tinted && mode !== "overdraw" && mode !== "density") {
			this.drawLamps(camera);
			clock?.mark("lamps");
		}
		this.shape = glowShape(this.lighting?.post, postOn);

		// The place is drawn off screen first when anything is added to it
		// after: Neon's glow, or a post effect; and always where depth is
		// reversed, which needs the float depth only a target of its own has.
		const post = postActive(this.lighting?.post, postOn);
		// A MistEffect reads the place's depth: the place drawn into a frame of its own (drawMist).
		const mistOn =
			mistShown(this.lighting?.mist) &&
			!this.ortho &&
			// None under water, as WebGpuView's.
			!this.water.isUnder(camera.eye) &&
			(mode === "lit" || mode === "glowArea") &&
			!heat &&
			!wire &&
			!tinted &&
			!this.probe;
		// MSAA other than the canvas's own 4x is drawn in the scene's target.
		const composite =
			glowOn ||
			post ||
			mistOn ||
			heat ||
			this.clipControl !== null ||
			(this.samples !== 1 && this.samples !== 4) ||
			// The canvas's own 4x is not the lens's frame's: drawn in the scene's target.
			(!!this.shownFbo && this.samples === 4) ||
			// Outline Silhouette's mask with Hidden edges off copies the place's
			// depth from the scene's target: drawn into the canvas, it would have to
			// draw the place's depth again, every one of its draws a second time,
			// where the composite is one draw.
			(!!this.silhouette && this.hideBehind && !heat) ||
			// A sketch reads the depth the scene's target has.
			!!this.pencil;
		// Terrain's Clouds: their layer drawn before the place, for its sky to lay over.
		this.cloudsOver =
			show.sky && show.clouds && !heat && !wire && this.drawCloudLayer(camera, show.cloudDetail);
		if (this.cloudsOver) clock?.mark("sky");
		gl.bindFramebuffer(gl.FRAMEBUFFER, composite ? this.sceneFbo : this.outFbo);
		gl.viewport(0, 0, this.width, this.height);
		if (heat) gl.clearColor(0, 0, 0, 1);
		else if (wire) gl.clearColor(0.06, 0.07, 0.09, 1);
		else if (show.sky) gl.clearColor(0.56, 0.71, 0.86, 1);
		else gl.clearColor(0.16, 0.17, 0.19, 1);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		const sky = show.sky && !heat && !wire;
		// Behind the parts in the place's own drawing (drawPlace); first, under
		// everything, in the debugging views, which test no depth against it.
		const skyBehind = sky && mode !== "overdraw" && mode !== "density";
		if (sky && !skyBehind) this.drawSky(camera);
		clock?.mark("sky");
		const images = show.images && !heat;
		// What glows is drawn with the place, against its depth: see glowSolids.
		this.glowNow = glowing && !wire && mode !== "overdraw" && mode !== "density";
		if (wire)
			this.drawWires(camera, [
				...this.draws,
				...(show.seeThrough ? [...this.glass, ...this.clear] : []),
				...this.waterParts(),
			]);
		else if (mode === "overdraw") this.drawOverdraw(camera);
		else if (mode === "density") this.drawDensity(camera);
		else this.drawPlace(camera, images, show.seeThrough, heat, skyBehind);
		// The mist over the place and what is seen through, before its beams and particles.
		if (mistOn) this.drawMist(camera);
		clock?.mark("place");
		// What glows, against the place's depth just drawn: only the parts that
		// glow, not the whole place again. None over the debugging views, which
		// leave no depth of the place's to test against.
		if (glowing) {
			if (this.glowNow) this.glowRest(camera, show.seeThrough);
			else this.clearGlowSource();
			clock?.mark("glowSources");
		}
		// Beams and particles, over everything see-through, farthest first; none in the wireframe.
		// At half size where Particle resolution says so and the frame is drawn
		// into a target of its own, as WebGpuView's: else into the frame. Not
		// with MSAA: WebGL2 reads a multisampled depth only by resolving it
		// every frame, which cost more than half-size particles saved (a
		// desktop at 4x: 99th percentile frame 8.5 ms against 4.4 ms).
		// Automatic: by the last frame's cover, as WebGpuView's.
		const halfFx =
			this.particleHalfNow() &&
			composite &&
			this.drawnSamples() <= 1 &&
			!heat &&
			!wire &&
			this.gl.getExtension("EXT_color_buffer_float") !== null;
		if ((this.effects?.last.quads ?? 0) > 0 && (this.particleHalf || this.particleAuto)) {
			if (halfFx) this.particleFrames.half++;
			else this.particleFrames.full++;
		}
		if (halfFx) {
			this.redrawn.particlesHalf++;
			this.drawHalfEffects(camera, this.sceneFbo);
		} else this.drawEffects(camera);
		clock?.mark("effects");
		// Adornments tested against the place's depth, into the place's own
		// target while it holds that depth: past the composite the canvas has
		// none of it, and drawing the solid parts' depth again for them would
		// cost every one of their draws a second time. Without a composite,
		// with the rest of what marks the place.
		this.adornDepthDrawn = composite && this.adornDepth;
		this.gridDrawn = composite && this.grid !== null;
		if (this.adornDepthDrawn || this.gridDrawn) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
			gl.viewport(0, 0, this.width, this.height);
			if (this.gridDrawn) this.drawGrid(camera);
			if (this.adornDepthDrawn) this.drawAdornments(camera, false);
		}
		// Highlight instances' mask, and Outline Silhouette's, against the place's depth before it is let go.
		if (this.silhouette) {
			this.drawSilhouetteMask(camera, composite ? this.sceneFbo : this.outFbo);
			if (!composite && !hlOn) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFbo);
				gl.viewport(0, 0, this.width, this.height);
			}
		}
		if (hlOn) {
			this.drawHighlightMask(camera, composite ? this.sceneFbo : this.outFbo);
			if (!composite) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFbo);
				gl.viewport(0, 0, this.width, this.height);
			}
		}
		// The glow is part of the place, added once the place is drawn: what
		// marks the place is drawn over it.
		if (composite) {
			this.addGlow(camera, post, glowing, postOn, sharesComposite(mode));
			clock?.mark("composite");
		}
		this.drawMarks(camera);
		if (this.outFbo && this.outFbo !== this.shownFbo) this.antialiasPasses();
		// Over the finished frame, as Studio draws them.
		if (hlOn) this.drawHighlightOver();
		if (this.silhouette) this.drawSilhouetteOver();
		if (this.shownFbo) this.lensPass(camera, glowing);
		this.pencilOn = null;
		if (this.pencil && !this.probe) this.laySketch(camera);
		clock?.mark("marks");
		clock?.end();
		this.lastTally = this.tally;
		this.runs.clear();
		this.cpuMs = performance.now() - started;
	}

	/** Profiling, stage by stage: see `profile.ts`. WebGL2 waits for its GPU with `finish`. */
	private clock: WaitingClock | null = null;
	/** While profiled: the sun's maps on their own cadence, as in use (see setProfiling). */
	private profileCadence = false;

	setProfiling(sink: StageSink | null, _gpu: StageSink | null = null, cadence = false): void {
		this.clock = sink ? new WaitingClock(() => this.gpuWait(), sink) : null;
		this.profileCadence = cadence;
	}

	/**
	 * Once the GPU has done everything drawn so far: a pixel read back, there
	 * and then. Not a fence: Safari's WebGL2 says a fence is passed before the
	 * GPU has done the frame, so an iPad's frames timed by one read 8 ms where
	 * the screen showed 22 (canary.117 to .121; a Smoothness run, 26 Nov 2026).
	 * Without timers, a benchmark times WebGL2 frame by frame (no busy run),
	 * the page given its turn between frames, so they are shown as they go.
	 */
	finished(): Promise<void> {
		this.gpuWait();
		return Promise.resolve();
	}

	/** The off-screen frame's samples: as asked, as far as the GPU goes; 0 is none. */
	private drawnSamples(): number {
		if (this.samples <= 1) return 0;
		return Math.min(this.samples, this.gl.getParameter(this.gl.MAX_SAMPLES) as number);
	}

	/** Resolves once the main program for the switches as they are now has linked: see mainFor. */
	async pipelinesReady(): Promise<void> {
		const bits = this.litBits();
		const shade = this.cloudShadeNow() !== null;
		const wet = this.weatherCoverBlockNow() !== null;
		const more = (shade ? 2 ** 33 : 0) + (wet ? 2 ** 34 : 0);
		while (
			this.mainFor(bits, false, shade, wet) === this.generic &&
			this.mainsBuilding.has(bits + more)
		)
			await new Promise((resolve) => setTimeout(resolve, 8));
		// Terrain's own, where the place has terrain.
		const untile = this.quality.terrainUntile === true ? 2 ** 35 : 0;
		if (this.terrainOwn.size > 0)
			while (
				this.mainFor(bits, true, shade, wet) === this.generic &&
				this.mainsBuilding.has(bits + 2 ** 32 + more + untile)
			)
				await new Promise((resolve) => setTimeout(resolve, 8));
	}

	/** A CloudEffect's shadows' words for this frame (cloudShadeBlock), as the main program reads them. */
	private shadeNow: Float32Array | null = null;

	/**
	 * The shadows' words where the main program takes them, as WebGpuView's
	 * cloudShadeWanted: some Shadows, the clouds drawn in detail, the place
	 * lit and the noise made. Null otherwise.
	 */
	private cloudShadeNow(): Float32Array | null {
		const clouds = this.lighting?.clouds;
		const passes = passesOf(this.render.features);
		if (
			!passes.sky ||
			!passes.clouds ||
			!passes.cloudDetail ||
			!cloudsShade(clouds) ||
			this.render.mode !== "lit" ||
			!this.cloudNoise ||
			!this.cloudSpreadKept
		)
			return null;
		const seconds = cloudsDrift(clouds) ? (performance.now() - this.cloudsFrom) / 1000 : 0;
		// A CloudLayer's too, where one casts.
		const k = cloudShadeCaster(clouds, WebGl2View.cloudLayers);
		const layer = k >= 0 ? clouds.layers?.[k] : undefined;
		const spread = layer && this.lookSpread(layer.type);
		const caster =
			layer && spread
				? { layer, sheet: cloudSheetBlock(layer, clouds, this.lighting!, spread, seconds) }
				: undefined;
		return cloudShadeBlock(clouds, this.cloudSpreadKept, seconds, caster);
	}

	/**
	 * The switches' bits the main program is built for: those on as the frame
	 * draws them (R.y, with the half-size lamp pass's), less the lights' where
	 * the place has none, and the grid's where it is read.
	 */
	private litBits(): number {
		let bits = this.lampBit(featureBits(this.render.features));
		if (!this.hasLights)
			bits &= ~(
				FEATURE_BIT.pointLights |
				FEATURE_BIT.spotLights |
				FEATURE_BIT.surfaceLights |
				FEATURE_BIT.lightHighlights
			);
		if (this.gridCell !== null) bits |= LIT_GRID;
		return bits;
	}

	/**
	 * The main program built for these switches, as WebGpuView's litFor: once
	 * linked, a set kept; meanwhile the one for every switch draws, and the
	 * view is drawn again once it has. Linked in the background where the
	 * browser can (KHR_parallel_shader_compile); otherwise here, once a set.
	 */
	private mainFor(bits: number, terrain = false, shade = false, weather = false): Program {
		// Terrain's own (TERRAIN, its textures from three sides) kept apart, past a
		// u32's bits; a CloudEffect's shadows' past those, and a WeatherEffect's
		// surfaces'; and terrain's with its textures varied (UNTILE).
		const untile = terrain && this.quality.terrainUntile === true;
		const key =
			(terrain ? bits + 2 ** 32 : bits) +
			(shade ? 2 ** 33 : 0) +
			(weather ? 2 ** 34 : 0) +
			(untile ? 2 ** 35 : 0);
		const built = this.mains.get(key);
		if (built) return built;
		const gl = this.gl;
		const plain = FS.replace("#version 300 es\n", mainDefines(bits, terrain, untile));
		const shaded = shade ? cloudShadeFs(plain) : plain;
		const fs = weather ? weatherGlsl(shaded, SURFACE_FN, SKY_LAYERS) : shaded;
		// Terrain's reads its blend words too: the parts' is left as it is.
		const vs = terrain ? terrainVs() : VS;
		const parallel = gl.getExtension("KHR_parallel_shader_compile") as {
			COMPLETION_STATUS_KHR: number;
		} | null;
		if (parallel && !this.mainsBuilding.has(key)) {
			this.mainsBuilding.add(key);
			const program = gl.createProgram()!;
			const shaders = (
				[
					[gl.VERTEX_SHADER, vs],
					[gl.FRAGMENT_SHADER, fs],
				] as const
			).map(([type, src]) => {
				const s = gl.createShader(type)!;
				gl.shaderSource(s, this.source(src));
				gl.compileShader(s);
				gl.attachShader(program, s);
				return s;
			});
			gl.linkProgram(program);
			this.linked.set(`${vs}\0${fs}`, { program, shaders });
			const look = () => {
				if (gl.isContextLost()) return;
				if (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) this.onRedraw?.();
				else setTimeout(look, 16);
			};
			setTimeout(look, 16);
		}
		const job = this.linked.get(`${vs}\0${fs}`);
		if (parallel && job && !gl.getProgramParameter(job.program, parallel.COMPLETION_STATUS_KHR))
			return this.generic;
		this.mainsBuilding.delete(key);
		let prog = this.generic;
		try {
			prog = this.link(vs, fs);
			gl.useProgram(prog.program);
			gl.uniform4fv(gl.getUniformLocation(prog.program, "M[0]"), this.lookBlock ?? materialBlock());
			gl.uniform1i(gl.getUniformLocation(prog.program, "looks"), 1);
			gl.uniform1i(gl.getUniformLocation(prog.program, "reflSky"), 4);
			gl.uniform1i(gl.getUniformLocation(prog.program, "reflCube"), 14);
		} catch (err) {
			// Not built: the program for every switch goes on drawing these.
			console.warn("Place Editor: the main program for these switches did not build.", err);
			this.noteGpuError(`The program for switches ${bits} did not build: ${String(err)}`);
		}
		this.mains.set(key, prog);
		return prog;
	}

	/** A profile's probe: WebGL2 has the empty frame; the parts' depth alone is WebGPU's. */
	private probe: Probe | null = null;

	setProbe(probe: Probe | null): boolean {
		this.probe = probe === "empty" ? probe : null;
		return probe === null || probe === "empty";
	}

	/** A pixel of its own, cleared and read back to wait for the GPU: see `gpuWait`. */
	private waitPixel: { fbo: WebGLFramebuffer; texture: WebGLTexture; read: Uint8Array } | null =
		null;

	/**
	 * Waits for the GPU to finish everything asked of it so far. `finish` is
	 * not enough: Chrome's returns before the GPU is done. So a pixel of its own
	 * is cleared, after everything else, and read back, which cannot happen
	 * until the clear is done, and so all before it: the GPU works in order.
	 */
	private gpuWait(): void {
		const gl = this.gl;
		if (!this.waitPixel) {
			const texture = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			const fbo = gl.createFramebuffer()!;
			const was = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			gl.bindFramebuffer(gl.FRAMEBUFFER, was);
			this.waitPixel = { fbo, texture, read: new Uint8Array(4) };
		}
		const { fbo, read } = this.waitPixel;
		const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
		const readFrom = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
		const scissor = gl.isEnabled(gl.SCISSOR_TEST);
		const mask = gl.getParameter(gl.COLOR_WRITEMASK) as boolean[];
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.disable(gl.SCISSOR_TEST);
		gl.colorMask(true, true, true, true);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, read);
		gl.colorMask(mask[0], mask[1], mask[2], mask[3]);
		if (scissor) gl.enable(gl.SCISSOR_TEST);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFrom);
	}

	deviceFacts(): { gpu: string; timers: boolean; samples: number } {
		const gl = this.gl;
		const info = gl.getExtension("WEBGL_debug_renderer_info");
		const gpu = info
			? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
			: String(gl.getParameter(gl.RENDERER));
		return {
			gpu,
			// Its passes are not timed (stats' gpu is null), offered or not: said
			// so, or a benchmark ran it busy, two frames in flight, waiting on
			// fences (see finished) or at every stage, as though it had times.
			timers: false,
			// The off-screen frame's, which the place is drawn into: see `resize`.
			samples: Math.max(1, this.drawnSamples()),
		};
	}

	/** The sky behind the place. */
	/**
	 * The sky, over the whole frame; `behind`, after the solid parts, only
	 * where none was drawn: at the far plane's depth and tested against
	 * theirs, so its shader runs for the sky that shows, not under every part.
	 * It writes no depth of its own, so the early depth test holds for it
	 * though the parts write theirs (log depth).
	 */
	private drawSky(camera: Camera, behind = false): void {
		const gl = this.gl;
		const program = this.cloudsOver && this.skyClouds ? this.skyClouds : this.skyProgram;
		this.use(program, camera);
		gl.uniform1f(this.loc(program.program, "skyZ"), behind && !this.clipControl ? 1 : 0);
		if (program === this.skyClouds) {
			gl.activeTexture(gl.TEXTURE0 + CLOUD_LAYER_UNIT);
			gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
		}
		const sky =
			this.skyOn && passesOf(this.render.features).skyImages
				? this.lighting.skyboxSun
					? 2
					: 1
				: 0;
		gl.uniform1f(gl.getUniformLocation(program.program, "hasSky"), sky);
		gl.activeTexture(gl.TEXTURE4);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.skyImages);
		gl.activeTexture(gl.TEXTURE5);
		gl.bindTexture(gl.TEXTURE_2D, this.sunTexture);
		gl.activeTexture(gl.TEXTURE0);
		if (behind) gl.depthFunc(this.nearerOrEqual);
		else gl.disable(gl.DEPTH_TEST);
		gl.depthMask(false);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.depthMask(true);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
	}

	/**
	 * The place's parts and images; in a heatmap, the see-through parts each
	 * add their share to what is behind them.
	 */
	private drawPlace(
		camera: Camera,
		images: boolean,
		seeThrough: boolean,
		heat: boolean,
		sky = false,
	): void {
		const gl = this.gl;
		// Terrain with its own program once linked (mainFor's TERRAIN); with the parts' until then.
		const terrain =
			this.terrainOwn.size > 0
				? this.mainFor(this.litBits(), true, this.shadeNow !== null, this.weatherCoverNow !== null)
				: this.generic;
		const own = terrain !== this.generic;
		const parts = own ? this.draws.filter((d) => !this.terrainOwn.has(d)) : this.draws;
		const shade = () => {
			this.use(this.main, camera);
			this.solids(parts);
			if (!own) return;
			this.use(terrain, camera);
			this.solids([...this.terrainOwn]);
			this.use(this.main, camera);
		};
		if (this.pre) {
			// The solid parts' depth first, then lit only where nearest: each
			// pixel shaded once, for the surface it shows.
			this.depthOnly(camera, this.draws);
			gl.depthFunc(gl.EQUAL);
			gl.depthMask(false);
			shade();
			gl.depthMask(true);
			gl.depthFunc(this.nearer);
		} else shade();
		this.count(this.draws);
		if (images && this.drawImages(camera, "solid")) this.use(this.main, camera);
		// What glows among the solid parts, against their depth and their
		// images', before the glass's: see glowSolids.
		if (this.glowNow) {
			this.glowSolids(camera);
			this.use(this.main, camera);
		}
		// The sky where no solid part is: before the see-through parts, which
		// blend over it.
		if (sky) {
			this.drawSky(camera, true);
			this.use(this.main, camera);
		}
		// The see-through parts' images before them, into the depth, as the
		// solid parts' are: see WebGpuView's scene pass. Before Glass where there
		// is any, else after the water.
		const seeThroughImages = () => {
			if (images && this.drawImages(camera, "seeThrough")) this.use(this.main, camera);
		};
		// See-through Glass before the water, so none shows behind it: see
		// WebGpuView's drawCovers. The nearest's depth, then at that depth its
		// tint multiplied into what is behind it, and its colour blended over that.
		const glassFirst = seeThrough && !heat && this.glass.length > 0;
		if (glassFirst) {
			seeThroughImages();
			this.depthOnly(camera, this.glass);
			gl.enable(gl.BLEND);
			gl.depthFunc(this.nearerOrEqual);
			gl.depthMask(false);
			const tint = (this.glassTintProgram ??= this.linkSoon(VS, FS_GLASS_TINT));
			if (tint) {
				this.use(tint, camera);
				gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
				this.solids(this.glass);
			}
			this.use(this.main, camera);
			// Its colour is premultiplied: see WebGpuView's glassOver.
			gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			this.solids(this.glass);
			gl.depthMask(true);
			gl.depthFunc(this.nearer);
			gl.disable(gl.BLEND);
			this.count(this.glass);
		}
		// Terrain's water, before the rest of what is seen through: a part over it blends over it.
		// In the Render heatmap its share alone; none of it in the Lighting one, as no light object lights it.
		if ((!heat || this.render.mode === "cost") && this.drawWater(camera, heat))
			this.use(this.main, camera);
		if (!seeThrough) return;
		if (heat) {
			this.use(this.main, camera);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE);
			gl.depthMask(false);
			this.solids(this.glass);
			this.solids(this.clear);
			gl.depthMask(true);
			gl.disable(gl.BLEND);
			this.count(this.glass);
			this.count(this.clear);
			return;
		}
		if (!glassFirst) seeThroughImages();
		// The see-through parts: blended, farthest first, hiding nothing themselves.
		if (this.clear.length > 0) {
			this.sortClear(sortedFrom(camera));
			gl.enable(gl.BLEND);
			gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.depthMask(false);
			// Glass among them, with no tint pass: see glassMix.
			const mixed = this.glassHides ? null : this.loc(this.main.program, "glassMix");
			if (mixed) gl.uniform1f(mixed, 1);
			this.solids(this.clear);
			if (mixed) gl.uniform1f(mixed, 0);
			gl.depthMask(true);
			gl.disable(gl.BLEND);
			this.count(this.clear);
		}
	}

	/**
	 * Overdraw, as WebGpuView's drawOverdraw: every fragment of the solid
	 * parts, before the depth test hides any; then, in front of them, each
	 * see-through part and image; each adding one. Beams and particles follow.
	 */
	private drawOverdraw(camera: Camera): void {
		const gl = this.gl;
		const show = passesOf(this.render.features);
		this.use(this.main, camera);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.depthFunc(gl.ALWAYS);
		gl.depthMask(false);
		this.solids();
		gl.depthMask(true);
		gl.depthFunc(this.nearer);
		gl.disable(gl.BLEND);
		this.depthOnly(camera, this.draws);
		this.count(this.draws);
		if (show.images) this.drawImages(camera, "solid", true);
		this.drawWater(camera, true);
		if (show.seeThrough) {
			this.use(this.main, camera);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE);
			gl.depthMask(false);
			this.solids(this.glass);
			this.solids(this.clear);
			gl.depthMask(true);
			gl.disable(gl.BLEND);
			this.count(this.glass);
			this.count(this.clear);
		}
		if (show.images) this.drawImages(camera, "seeThrough", true);
	}

	/**
	 * Triangle density, as WebGpuView's drawDensity: every part, see-through
	 * ones as if solid, coloured by its mesh's triangles against its size.
	 */
	private drawDensity(camera: Camera): void {
		const gl = this.gl;
		const all = passesOf(this.render.features).seeThrough
			? [...this.draws, ...this.glass, ...this.clear, ...this.waterParts()]
			: [...this.draws, ...this.waterParts()];
		this.use(this.main, camera);
		const tris = gl.getUniformLocation(this.main.program, "tris");
		this.tally.draws += all.length;
		for (const d of all) {
			gl.uniform1f(
				tris,
				"ground" in d && d.ground ? surfaceTriangles(d.wire.mesh) : d.indexCount / 3,
			);
			gl.bindVertexArray(d.vao);
			gl.drawElementsInstanced(gl.TRIANGLES, d.indexCount, d.type, 0, d.count);
		}
		gl.bindVertexArray(null);
		gl.uniform1f(tris, 0);
		this.count(all);
	}

	/** What marks the place, over it: its adornments, the selection, the handles, the overlay. */
	private drawMarks(camera: Camera): void {
		const gl = this.gl;
		if (this.grid && !this.gridDrawn) this.drawGrid(camera);
		if (this.adornList.length > 0)
			this.drawAdornments(camera, this.adornDepthDrawn ? true : undefined);
		// Against the place's depth: the target's own, or the copy kept where it was drawn off screen.
		this.marks.draw(
			{
				viewProj: this.viewProj(camera),
				...pulledTo(camera),
				width: this.width,
				height: this.height,
				ratio: this.width / (this.canvas?.clientWidth || this.width),
				outline: this.outlineWidth,
				edge: this.outlineEdge,
			},
			!this.hideBehind,
			this.marksDepthNow ? (this.marksDepth?.tex ?? null) : null,
			logFarOf(camera),
		);
		gl.depthFunc(this.nearer);
	}

	/**
	 * The place's adornments and ForceFields, as WebGpuView's: against the
	 * place's depth, never writing it, and then those over everything; `top`
	 * one or the other alone. Linked the first frame a place has any, and
	 * drawn from the next.
	 */
	private drawAdornments(camera: Camera, top?: boolean): void {
		const gl = this.gl;
		this.adornProgram ??= this.linkSoon(VS_ADORN, FS_ADORN);
		const prog = this.adornProgram;
		if (!prog) return;
		this.use(prog, camera);
		const over = this.loc(prog.program, "top");
		// Tested and culled whatever the pass before left on, and left as it was.
		const depthWas = gl.isEnabled(gl.DEPTH_TEST);
		const cullWas = gl.isEnabled(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
		gl.depthFunc(this.nearer);
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		for (const d of this.adornList) {
			if (top !== undefined && d.top !== top) continue;
			gl.uniform1f(over, d.top ? 1 : 0);
			gl.bindVertexArray(d.vao);
			gl.drawElementsInstanced(gl.TRIANGLES, d.indexCount, gl.UNSIGNED_SHORT, 0, d.count);
			this.tally.draws++;
		}
		gl.bindVertexArray(null);
		gl.disable(gl.BLEND);
		gl.depthMask(true);
		if (!depthWas) gl.disable(gl.DEPTH_TEST);
		if (!cullWas) gl.disable(gl.CULL_FACE);
	}

	private looks!: WebGLTexture;
	private loaded = new Set<number>();

	private imageProgram!: Program;
	private imageVao: WebGLVertexArrayObject | null = null;
	private imageBuffer: WebGLBuffer | null = null;
	private imageList: ImageQuad[] = [];
	private imageTextures = new Map<string, WebGLTexture>();

	/** The scene's Decals and Textures, as triangles grouped by image. */
	private setImages(scene: PlaceScene): void {
		const gl = this.gl;
		if (this.imageVao) gl.deleteVertexArray(this.imageVao);
		if (this.imageBuffer) gl.deleteBuffer(this.imageBuffer);
		this.imageVao = null;
		this.imageBuffer = null;
		const { vertices, quads } = imageQuads(scene.images ?? []);
		this.imageList = quads;
		if (vertices.length === 0) return;
		this.imageVao = gl.createVertexArray();
		this.imageBuffer = gl.createBuffer();
		gl.bindVertexArray(this.imageVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.imageBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
		const stride = IMAGE_VERTEX * 4;
		const attribs: [number, number, number][] = [
			[0, 3, 0],
			[1, 3, 12],
			[2, 2, 24],
			[3, 4, 32],
		];
		for (const [loc, size, offset] of attribs) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
		}
		gl.bindVertexArray(null);
	}

	private skyImages!: WebGLTexture;
	private skyOn = false;
	private sunTexture!: WebGLTexture;

	/** Terrain's blocks and their draws, by block: see setTerrain. */
	private terrainDraws = new Map<
		string,
		{ block: TerrainBlock; draw: WebGl2View["draws"][number]; buffers: WebGLBuffer[] }
	>();
	/** The terrain's draws, kept across setScene, which leaves them to setTerrain to delete. */
	private terrainOwn = new Set<WebGl2View["draws"][number]>();
	/** The box round terrain's blocks. */
	private terrainBounds: { min: number[]; max: number[] } | null = null;
	/** Each drawn block's box, six numbers: where the light grid's cells are lit for it (boxesWith). */
	private terrainBoxes: Float32Array | null = null;
	/** What terrain fills of the light grid's cells, for its paths to lights: see terrainFill.ts. */
	private terrainFill: TerrainFill | null = null;

	setTerrainFill(fill: TerrainFill | null): void {
		this.terrainFill = fill;
		if (this.occ) this.occ.terrain = fill;
		this.terrainFillChanged();
	}

	terrainFillChanged(): void {
		// The window uploaded whole again, and the finest cascade filled again with it.
		this.occAt = null;
		this.gridRefill[0] = true;
		this.onRedraw?.();
	}

	/** The place's box, its parts' and its terrain's. */
	private placeBounds(): { min: number[]; max: number[] } | null {
		return unionBox(this.scene ? keptSceneBox(this.scene) : null, this.terrainBounds);
	}

	setTerrain(blocks: readonly TerrainBlock[], swap = false): void {
		const gl = this.gl;
		if (!gl) return;
		// The ground a WaterEffect's foam takes the shore from (waterFoam.ts).
		this.water.terrain = blocks;
		const next = new Map<
			string,
			{ block: TerrainBlock; draw: WebGl2View["draws"][number]; buffers: WebGLBuffer[] }
		>();
		for (const block of blocks) {
			const had = this.terrainDraws.get(block.key);
			if (had && had.block === block) {
				next.set(block.key, had);
				continue;
			}
			const vb = this.buffer(gl.ARRAY_BUFFER, block.vertices);
			const eb = this.buffer(gl.ELEMENT_ARRAY_BUFFER, block.indices);
			const ib = this.buffer(gl.ARRAY_BUFFER, terrainRow(block.origin));
			const bb = this.buffer(gl.ARRAY_BUFFER, block.blend);
			const vao = this.vao(vb, ib, eb);
			// Its blend words, read by terrain's own program alone (TERRAIN).
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, bb);
			gl.enableVertexAttribArray(9);
			gl.vertexAttribIPointer(9, 2, gl.UNSIGNED_INT, 8, 0);
			gl.bindVertexArray(null);
			next.set(block.key, {
				block,
				buffers: [vb, eb, ib, bb],
				draw: {
					vao,
					indexCount: block.indices.length,
					type: gl.UNSIGNED_INT,
					count: 1,
					ground: true,
					wire: {
						mesh: { vertices: block.vertices, indices: block.indices },
						vertices: vb,
						instances: ib,
					},
					chunks: [{ first: 0, count: 1, min: [...block.min], max: [...block.max] }],
				},
			});
		}
		for (const [key, had] of this.terrainDraws) {
			if (next.get(key) === had) continue;
			gl.deleteVertexArray(had.draw.vao);
			if (had.draw.wire.edges) gl.deleteVertexArray(had.draw.wire.edges.vao);
			for (const b of had.buffers) gl.deleteBuffer(b);
		}
		const old = this.terrainOwn;
		this.terrainDraws = next;
		this.terrainOwn = new Set([...next.values()].map((t) => t.draw));
		// The grass on it kept, its tufts found again for the nodes now drawn (grass.ts).
		this.grass.setBlocks(blocks);
		if (this.grassDraw) this.terrainOwn.add(this.grassDraw);
		this.terrainBounds = terrainBox(blocks);
		// Into the scene's draws where the old ones were: no part's buffers made again.
		this.draws = [...this.draws.filter((d) => !old.has(d)), ...this.terrainOwn];
		this.terrainBoxes = terrainBoxesOf(blocks);
		// The sky's and sun's maps and the reflections, as for parts moved; the
		// light grid's cells too, unless the same ground is drawn at other
		// levels only (swap). What parts fill is the parts' alone.
		this.box = this.placeBounds();
		// holdNear: the sun's maps at once, as the ground near the camera is
		// drawn from them; the sky's, all seventeen of the whole place, once
		// the camera rests. A terrain node meshed while it moves gave a frame
		// that drew them all every eighth of a second or so (SHOW_EVERY).
		if (WebGl2View.holdNear) {
			this.terrainHeld = true;
			this.cascadesDue = true;
		} else this.skyDirty = true;
		if (!swap) this.gridRefill = Array(LIGHT_GRID_CASCADES).fill(true);
		this.depthImage = null;
		this.onRedraw?.();
	}

	// -- terrain's water: see water.ts ------------------------------------------------

	/** The water's blocks and look, and whether the eye is under it. */
	readonly water = new WaterState();
	private waterDraws = new Map<string, WaterDraw>();
	/** The water's program, linked the first time there is water; null if it did not link. */
	private waterProgram: Program | null | undefined;
	private waveTexture: WebGLTexture | null = null;

	setWater(blocks: readonly WaterBlock[]): void {
		const gl = this.gl;
		if (!gl) return;
		const next = new Map<string, WaterDraw>();
		for (const block of blocks) {
			const had = this.waterDraws.get(block.key);
			if (had && had.block === block) {
				next.set(block.key, had);
				continue;
			}
			const vb = this.buffer(gl.ARRAY_BUFFER, block.vertices);
			const vao = gl.createVertexArray()!;
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, vb);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 3, gl.FLOAT, false, WATER_VERTEX * 4, 0);
			gl.enableVertexAttribArray(1);
			gl.vertexAttribPointer(1, 3, gl.FLOAT, false, WATER_VERTEX * 4, 12);
			const eb = gl.createBuffer()!;
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, block.indices, gl.STATIC_DRAW);
			gl.bindVertexArray(null);
			next.set(block.key, { block, vao, buffers: [vb, eb], count: block.indices.length });
		}
		for (const [key, had] of this.waterDraws) {
			if (next.get(key) === had) continue;
			gl.deleteVertexArray(had.vao);
			if (had.part) {
				gl.deleteVertexArray(had.part.vao);
				if (had.part.wire.edges) gl.deleteVertexArray(had.part.wire.edges.vao);
			}
			for (const b of had.buffers) gl.deleteBuffer(b);
		}
		this.waterDraws = next;
		this.water.setBlocks(blocks);
		this.onRedraw?.();
	}

	/** The row the water's blocks are drawn by where a view draws them as parts: see waterParts. */
	private waterRow: WebGLBuffer | null = null;

	/** The water's blocks as draws of the parts' own program, for Wireframe and Triangle density, as WebGpuView's. */
	private waterParts(): WebGl2View["draws"] {
		const gl = this.gl;
		if (!this.water.on) return [];
		this.waterRow ??= this.buffer(gl.ARRAY_BUFFER, terrainRow([0, 0, 0]));
		const instances = this.waterRow;
		return [...this.waterDraws.values()].map((w) => {
			w.part ??= {
				vao: this.vao(w.buffers[0], instances, w.buffers[1]),
				indexCount: w.count,
				type: gl.UNSIGNED_INT,
				count: 1,
				ground: true,
				wire: { mesh: w.block, vertices: w.buffers[0], instances },
			};
			return w.part;
		});
	}

	setWaterMap(map: WaterMap | null): void {
		this.water.setMap(map);
		this.onRedraw?.();
	}

	setWaterLook(look: WaterLook | null): void {
		this.water.look = look;
		this.onRedraw?.();
	}

	// -- terrain's grass: see grass.ts ------------------------------------------------

	/** The grass's look, the wind and the tufts drawn from where the camera is. */
	readonly grass = new GrassState();
	/** The grass's draw, one tuft's shape for every tuft: in terrainOwn, drawn by terrain's program. */
	private grassDraw: WebGl2View["draws"][number] | null = null;
	private grassBuffers: WebGLBuffer[] = [];
	private grassShape: unknown = null;
	private grassRoom = 0;

	setGrass(look: GrassLook | null, wind: [number, number, number], preview: boolean): void {
		this.grass.look = look;
		this.grass.wind = wind;
		this.grass.preview = preview;
		this.onRedraw?.();
	}

	grassShown(): { tufts: number; reach: number } | null {
		const q = this.grass.quality;
		return this.grass.on && q ? { tufts: this.grass.drawn, reach: q.reach } : null;
	}

	/** The grass's rows for this frame from `eye` into its draw, as WebGpuView's grassFrame. */
	private grassFrame(eye: readonly number[]): void {
		const gl = this.gl;
		if (!gl) return;
		// Rendering's Textured grass: the blades in the Grass material's texture (grass.ts).
		this.grass.textured = featureOn(this.render.features, "texturedGrass");
		const got = this.grass.rows(eye);
		// Tufts still to be made, a few a frame: drawn again for them, though nothing moves.
		if (this.grass.on && this.grass.waiting > 0) this.onRedraw?.();
		if (got === undefined) return;
		const shape = this.grass.mesh();
		if (!got || !shape) {
			this.dropGrass();
			return;
		}
		if (this.grassShape !== shape) this.dropGrass();
		let d = this.grassDraw;
		if (!d) {
			const vb = this.buffer(gl.ARRAY_BUFFER, shape.vertices);
			const eb = this.buffer(gl.ELEMENT_ARRAY_BUFFER, shape.indices);
			const ib = this.buffer(gl.ARRAY_BUFFER, new Float32Array(SCENE_STRIDE));
			const bb = this.buffer(gl.ARRAY_BUFFER, shape.blend);
			const vao = this.vao(vb, ib, eb);
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, bb);
			gl.enableVertexAttribArray(9);
			gl.vertexAttribIPointer(9, 2, gl.UNSIGNED_INT, 8, 0);
			gl.bindVertexArray(null);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
			d = {
				vao,
				indexCount: shape.indices.length,
				type: gl.UNSIGNED_SHORT,
				count: 0,
				wire: {
					mesh: { vertices: shape.vertices, indices: shape.indices },
					vertices: vb,
					instances: ib,
				},
				chunks: [],
			};
			this.grassDraw = d;
			this.grassBuffers = [vb, eb, ib, bb];
			this.grassShape = shape;
			this.grassRoom = 1;
			this.terrainOwn.add(d);
			this.draws = [...this.draws, d];
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, d.wire.instances);
		if (got.count > this.grassRoom) {
			this.grassRoom = Math.max(got.count, Math.ceil(this.grassRoom * 1.5));
			gl.bufferData(gl.ARRAY_BUFFER, this.grassRoom * SCENE_STRIDE * 4, gl.DYNAMIC_DRAW);
		}
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, got.rows, 0, got.count * SCENE_STRIDE);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		d.count = got.count;
		d.chunks = got.runs.map((r) => ({
			first: r.first,
			count: r.count,
			min: [r.min[0], r.min[1], r.min[2]],
			max: [r.max[0], r.max[1], r.max[2]],
		}));
	}

	/** The grass's draw and its buffers let go. */
	private dropGrass(): void {
		const d = this.grassDraw;
		if (!d) return;
		const gl = this.gl;
		gl.deleteVertexArray(d.vao);
		if (d.wire.edges) gl.deleteVertexArray(d.wire.edges.vao);
		for (const b of this.grassBuffers) gl.deleteBuffer(b);
		this.terrainOwn.delete(d);
		this.draws = this.draws.filter((x) => x !== d);
		this.grassDraw = null;
		this.grassBuffers = [];
		this.grassShape = null;
		this.grassRoom = 0;
	}

	/** The water's program and wave texture, made the first time they are drawn. */
	private waterReady(): Program | null {
		if (this.waterProgram !== undefined) return this.waterProgram;
		const gl = this.gl;
		try {
			this.waterProgram = this.link(WATER_VS_GLSL, FS_WATER);
			gl.useProgram(this.waterProgram.program);
			gl.uniform1i(gl.getUniformLocation(this.waterProgram.program, "reflSky"), 4);
			gl.uniform1i(gl.getUniformLocation(this.waterProgram.program, "reflCube"), 14);
			gl.uniform1i(gl.getUniformLocation(this.waterProgram.program, "waveMap"), 0);
		} catch (err) {
			this.waterProgram = null;
			this.noteGpuError(`The water's program did not build: ${String(err)}`);
			return null;
		}
		const levels = waveLevels();
		this.waveTexture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.waveTexture);
		levels.forEach((data, mip) => {
			const side = Math.max(1, WAVE_SIZE >> mip);
			gl.texImage2D(gl.TEXTURE_2D, mip, gl.RGBA8, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
		});
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
		return this.waterProgram;
	}

	/**
	 * The water, over the solid parts and under the see-through ones, as
	 * WebGpuView's drawWater: blended, into the depth, back faces left out
	 * from above and front ones from under it. Whether it drew. `shares`: its
	 * share alone added to what is under it, for a view that adds them up.
	 */
	private drawWater(camera: Camera, shares = false): boolean {
		if (!this.water.on || this.waterDraws.size === 0) return false;
		const own = this.waterReady();
		// In a WaterEffect's style; as without one where its program did not link.
		const styled =
			!shares && own && this.water.style() > 0 ? this.waterStyledReady(this.water.style()) : null;
		const prog = styled ?? own;
		if (!prog) return false;
		const gl = this.gl;
		this.use(prog, camera);
		const c = this.reflCentre ?? camera.eye;
		gl.uniform3f(this.loc(prog.program, "reflCentre"), c[0], c[1], c[2]);
		gl.uniform4fv(this.loc(prog.program, "W[0]"), this.water.uniforms(camera.eye));
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.waveTexture);
		const held = styled ? this.waterStyleBind(styled, camera) : null;
		gl.enable(gl.BLEND);
		if (shares) {
			gl.blendFunc(gl.ONE, gl.ONE);
			gl.depthMask(false);
		} else
			gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const culled = gl.isEnabled(gl.CULL_FACE);
		// Put back to BACK, the only face culled anywhere else: asking for it
		// was a wait on the GPU's process every frame in Chrome.
		gl.enable(gl.CULL_FACE);
		gl.cullFace(this.water.isUnder(camera.eye) ? gl.FRONT : gl.BACK);
		for (const w of this.waterDraws.values()) {
			gl.bindVertexArray(w.vao);
			gl.drawElements(gl.TRIANGLES, w.count, gl.UNSIGNED_INT, 0);
		}
		gl.bindVertexArray(null);
		gl.cullFace(gl.BACK);
		if (!culled) gl.disable(gl.CULL_FACE);
		gl.disable(gl.BLEND);
		if (shares) gl.depthMask(true);
		if (held !== null) {
			gl.activeTexture(gl.TEXTURE0 + WATER_FIELD_UNIT);
			gl.bindTexture(gl.TEXTURE_2D, held);
		}
		return true;
	}

	/** A WaterEffect's styles' programs, by style, each linked the first time it is drawn; null if it did not link. */
	private waterStyled = new Map<number, Program | null>();
	/** Its foam field (waterFoam.ts), made the first time a style is drawn. */
	private foamTexture: WebGLTexture | null = null;

	private waterStyledReady(style: number): Program | null {
		const had = this.waterStyled.get(style);
		if (had !== undefined) return had;
		const gl = this.gl;
		let prog: Program | null = null;
		try {
			prog = this.link(WATER_VS_GLSL, fsWaterStyled(style));
			gl.useProgram(prog.program);
			gl.uniform1i(gl.getUniformLocation(prog.program, "reflSky"), 4);
			gl.uniform1i(gl.getUniformLocation(prog.program, "reflCube"), 14);
			gl.uniform1i(gl.getUniformLocation(prog.program, "waveMap"), 0);
			gl.uniform1i(gl.getUniformLocation(prog.program, "foamField"), WATER_FIELD_UNIT);
		} catch (err) {
			prog = null;
			this.noteGpuError(`The water's style did not build: ${String(err)}`);
		}
		this.waterStyled.set(style, prog);
		if (prog && !this.foamTexture) {
			this.foamTexture = gl.createTexture();
			gl.activeTexture(gl.TEXTURE0 + WATER_FIELD_UNIT);
			const was = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
			gl.bindTexture(gl.TEXTURE_2D, this.foamTexture);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA8,
				FOAM_SIDE,
				FOAM_SIDE,
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				null,
			);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindTexture(gl.TEXTURE_2D, was);
		}
		return prog;
	}

	/**
	 * A style's uniforms, and its foam field (made again where due) bound to
	 * WATER_FIELD_UNIT, whose texture before is given back to be bound again.
	 */
	private waterStyleBind(prog: Program, camera: Camera): WebGLTexture | null {
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE0 + WATER_FIELD_UNIT);
		const was = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
		gl.bindTexture(gl.TEXTURE_2D, this.foamTexture);
		const field = this.water.foamFor(camera.eye, this.scene ?? null);
		if (field) {
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				0,
				0,
				FOAM_SIDE,
				FOAM_SIDE,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				field.bytes,
			);
		}
		// After the field, whose place they say.
		gl.uniform4fv(this.loc(prog.program, "WS[0]"), waterStyleUniforms(this.water, null));
		return was;
	}

	/** The meshes rows name, by their place in the scene's list. */
	private meshes: ReadonlyMap<number, MeshGeometry> = new Map();

	setMeshes(meshes: ReadonlyMap<number, MeshGeometry>): void {
		this.meshes = meshes;
		this.skyDirty = true;
		if (this.scene) this.setScene(this.scene);
	}

	setSunImage(image: ImageBitmap | null): void {
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE5);
		gl.bindTexture(gl.TEXTURE_2D, this.sunTexture);
		if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
		else
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA,
				1,
				1,
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				new Uint8Array(4),
			);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.activeTexture(gl.TEXTURE0);
	}

	setSky(faces: readonly ImageBitmap[] | null): void {
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE4);
		gl.deleteTexture(this.skyImages);
		this.skyImages = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.skyImages);
		const [w, h] = faces ? [faces[0].width, faces[0].height] : [1, 1];
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, w, h, 6);
		faces?.forEach((face, layer) => {
			gl.texSubImage3D(
				gl.TEXTURE_2D_ARRAY,
				0,
				0,
				0,
				layer,
				w,
				h,
				1,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				face,
			);
		});
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		// Clamped, so a face's edge does not wrap round to its other side.
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.activeTexture(gl.TEXTURE0);
		this.skyOn = faces !== null;
	}

	setImage(asset: string, image: ImageBitmap): void {
		if (this.imageTextures.has(asset)) return;
		const gl = this.gl;
		const texture = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE2);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.activeTexture(gl.TEXTURE0);
		this.imageTextures.set(asset, texture);
		// The reflection cube shows the images too: drawn again with this one.
		if (this.imageList.some((quad) => quad.asset === asset)) this.reflStale();
	}

	/** `order`'s images on a face of the reflection cube, over its parts; the reflection program left in use. */
	private reflectImages(order: number[], face: Float32Array): void {
		const gl = this.gl;
		gl.useProgram(this.imageProgram.program);
		gl.uniformMatrix4fv(this.imageProgram.viewProj, false, face);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(false);
		gl.bindVertexArray(this.imageVao);
		gl.activeTexture(gl.TEXTURE2);
		let bound = "";
		for (const q of order) {
			const asset = this.imageList[q].asset;
			if (asset !== bound) {
				gl.bindTexture(gl.TEXTURE_2D, this.imageTextures.get(asset) ?? null);
				bound = asset;
			}
			gl.drawArrays(gl.TRIANGLES, q * 6, 6);
		}
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(null);
		gl.depthMask(true);
		gl.depthFunc(gl.LESS);
		gl.disable(gl.BLEND);
		gl.useProgram(this.reflProgram.program);
	}

	/** One layer's images whose texture has arrived, onto their faces, farthest first; whether any was drawn. */
	private drawImages(camera: Camera, layer: ImageLayer, added = false): boolean {
		const gl = this.gl;
		if (!this.imageVao) return false;
		// Past the render distance, as the parts are.
		const order = imageOrder(
			this.imageList,
			layer,
			camera.eye,
			(asset) => this.imageTextures.has(asset),
			null,
			this.quality.distance,
		);
		if (order.length === 0) return false;
		this.use(this.imageProgram, camera);
		gl.enable(gl.BLEND);
		// Overdraw's counts are added up; colours blend over what is behind.
		if (added) gl.blendFunc(gl.ONE, gl.ONE);
		else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthMask(false);
		gl.bindVertexArray(this.imageVao);
		gl.activeTexture(gl.TEXTURE2);
		const draw = () => {
			let bound = "";
			for (const q of order) {
				const asset = this.imageList[q].asset;
				if (asset !== bound) {
					gl.bindTexture(gl.TEXTURE_2D, this.imageTextures.get(asset) ?? null);
					bound = asset;
				}
				gl.drawArrays(gl.TRIANGLES, q * 6, 6);
			}
		};
		draw();
		// Then into the depth, as WebGpuView's imageDepth: Overdraw's, the solid parts' only.
		if (!added || layer === "solid") {
			const cut = gl.getUniformLocation(this.imageProgram.program, "cut");
			gl.colorMask(false, false, false, false);
			gl.depthMask(true);
			gl.uniform1f(cut, 0.5);
			draw();
			gl.uniform1f(cut, 0);
			gl.colorMask(true, true, true, true);
		}
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(null);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		return true;
	}

	/** Every image whose texture has arrived, over what glows, in the glow's pass. */
	private veilImages(camera: Camera): void {
		const gl = this.gl;
		if (!this.imageVao) return;
		this.use(this.imageProgram, camera);
		const veil = gl.getUniformLocation(this.imageProgram.program, "veil");
		gl.uniform1f(veil, 1);
		gl.bindVertexArray(this.imageVao);
		gl.activeTexture(gl.TEXTURE2);
		this.imageList.forEach((quad, q) => {
			const texture = this.imageTextures.get(quad.asset);
			if (!texture) return;
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.drawArrays(gl.TRIANGLES, q * 6, 6);
		});
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(null);
		gl.uniform1f(veil, 0);
	}

	/** Where each material texture layer is in `looks`: only the ones the place uses. */
	private lookSlots = new Map<number, number>();

	/**
	 * The material textures' array, `count` layers, on unit 1; empty until each
	 * is given. Two channels, as WebGpuView's: the grey map (r) and
	 * CrackedLava's glow (g) are all the shaders read.
	 */
	private makeLooks(count: number): void {
		const gl = this.gl;
		if (this.looks) gl.deleteTexture(this.looks);
		this.looks = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.looks);
		gl.texStorage3D(
			gl.TEXTURE_2D_ARRAY,
			TEXTURE_LEVELS,
			gl.RG8,
			TEXTURE_SIZE,
			TEXTURE_SIZE,
			Math.max(1, count),
		);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
		const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
		if (aniso && TEXTURE_FILTER.anisotropy > 1)
			gl.texParameterf(
				gl.TEXTURE_2D_ARRAY,
				aniso.TEXTURE_MAX_ANISOTROPY_EXT,
				TEXTURE_FILTER.anisotropy,
			);
		gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BASE_LEVEL, this.lookStep);
		gl.activeTexture(gl.TEXTURE0);
		this.loaded = new Set();
	}

	setLookLayers(layers: readonly number[]): boolean {
		const fresh = layers.filter((l) => !this.lookSlots.has(l));
		if (fresh.length === 0) return false;
		for (const l of fresh) this.lookSlots.set(l, this.lookSlots.size);
		this.makeLooks(this.lookSlots.size);
		this.sendLookBlock();
		return true;
	}

	/** The material table, with each texture's slot, to every program that reads it. */
	private sendLookBlock(): void {
		const gl = this.gl;
		const block = materialBlock(this.loaded, (layer) => this.lookSlots.get(layer) ?? 0);
		this.lookBlock = block;
		for (const prog of [this.generic, ...this.mains.values(), this.glowProgram, this.reflProgram]) {
			if (!prog) continue;
			gl.useProgram(prog.program);
			gl.uniform4fv(gl.getUniformLocation(prog.program, "M[0]"), block);
		}
	}

	setLook(layer: number, levels: readonly (HTMLCanvasElement | ImageBitmap)[]): void {
		const slot = this.lookSlots.get(layer);
		// Not one the place said it uses: no room kept for it.
		if (slot === undefined) return;
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.looks);
		levels.forEach((source, level) => {
			gl.texSubImage3D(
				gl.TEXTURE_2D_ARRAY,
				level,
				0,
				0,
				slot,
				source.width,
				source.height,
				1,
				gl.RG,
				gl.UNSIGNED_BYTE,
				source,
			);
		});
		gl.activeTexture(gl.TEXTURE0);
		this.loaded.add(layer);
		this.sendLookBlock();
		// The reflection cube was drawn with the material's plain pattern: again, with its texture.
		this.reflStale();
	}

	destroy(): void {
		this.effects?.destroy();
		if (this.weatherVao) this.gl?.deleteVertexArray(this.weatherVao);
		if (this.weatherRoof) this.dropWeatherRoof(this.weatherRoof);
		this.lens?.destroy();
		this.pencilGl?.destroy();
		this.mistGl?.destroy();
		if (this.foamTexture) this.gl?.deleteTexture(this.foamTexture);
		this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
	}

	// -- LensEffect: a camera's look over the finished picture; see lens.ts -------

	private lens?: LensGl;
	/** The LensEffect's frame, drawn into in the canvas's place this frame; null for the canvas. */
	private shownFbo: WebGLFramebuffer | null = null;
	/** Frames the grain has stepped, and the camera it last stepped for: see lensPass. */
	private lensStep = 0;
	private lensCamera = "";

	/**
	 * The LensEffect's frame for this frame: where the place has one that
	 * draws anything, the post effects are on and the view is the picture
	 * itself. Null otherwise, when the frame is drawn as without one, and a
	 * frame kept from before is given back.
	 */
	private lensFrameFor(postOn: boolean, mode: string): WebGLFramebuffer | null {
		const lens = postOn && mode === "lit" ? this.lighting?.post.lens : undefined;
		if (!lensDoesAnything(lens)) {
			this.lens?.dropFrame();
			return null;
		}
		this.lens ??= new LensGl(this.gl, (message) => this.noteGpuError(message));
		return this.lens.ready() ? this.lens.frame(this.width, this.height) : null;
	}

	/**
	 * The LensEffect's pass, as WebGpuView's lensPass: the grain steps only
	 * while the camera moves; the dirt is lit by the sun on the screen and by
	 * the glow's wide blur where the frame lays one.
	 */
	private lensPass(camera: Camera, glowing: boolean): void {
		const lens = this.lighting?.post.lens;
		if (!this.lens || !lens) return;
		const key = cameraKey(camera);
		if (key !== this.lensCamera) this.lensStep++;
		this.lensCamera = key;
		const sunAt = this.lighting ? sunOnScreen(this.viewProj(camera), this.lighting.sun) : null;
		const glow = glowing && lens.lensDirt > 0 ? (this.glowTex[4] ?? null) : null;
		const block = lensBlock(lens, {
			width: this.width,
			height: this.height,
			seed: grainSeed(this.lensStep),
			paged: false,
			sun: sunAt && this.lighting ? { at: sunAt, light: sunLight(this.lighting.sunColour) } : null,
			glow: glow ? { gain: this.shape.gain, rect: [0, 0, this.width, this.height] } : null,
		});
		this.lens.draw(block, glow);
		this.shownFbo = null;
	}

	// -- A MistEffect: see mist.ts and mistGl.ts ------------------------------------

	private mistGl: MistGl | null = null;

	/** The mist laid over the scene's frame, the place drawn into it: see MistGl. */
	private drawMist(camera: Camera): void {
		const mist = this.lighting?.mist;
		if (!mist) return;
		this.mistGl ??= new MistGl(this.gl, (fs) => this.link(VS_FULL, fs).program, this.depthFormat());
		this.mistGl.draw(
			this.sceneFbo,
			this.width,
			this.height,
			mist,
			this.lighting,
			this.viewProj(camera),
			camera.eye,
			(2 * Math.tan((camera.fovY ?? FOV) / 2)) / this.height,
			this.clipControl !== null,
		);
	}

	// -- A WeatherEffect: see weather.ts -------------------------------------------

	/** How a WeatherEffect is drawn at this level on this device: setQuality's. */
	private weatherQ: ViewQuality["weather"] = null;
	/** Its surfaces' words for this frame (weatherCoverBlock), as the main program reads them; null without. */
	private weatherCoverNow: Float32Array | null = null;
	/** Its falling's program and an empty vertex array, made the first time a place has one falling. */
	private weatherProg: Program | null = null;
	private weatherVao: WebGLVertexArrayObject | null = null;
	/** When the view was made: what falls, and the splashes, are timed from it. */
	private weatherFrom = performance.now();

	private weatherSeconds(): number {
		return (performance.now() - this.weatherFrom) / 1000;
	}

	/**
	 * The surfaces' words where the main program takes them, as WebGpuView's
	 * weatherCoverWanted: some Wetness or SnowCover, a level that draws them,
	 * the place lit. Null otherwise.
	 */
	private weatherCoverBlockNow(): Float32Array | null {
		const w = this.lighting?.weather;
		if (!weatherCovers(w) || !this.weatherQ?.cover || this.render.mode !== "lit") return null;
		return weatherCoverBlock(
			w,
			this.weatherSeconds(),
			this.coverDrawn?.view ?? null,
			this.weatherQ,
		);
	}

	/** Whether a WeatherEffect moves each frame: something falling, or rain ringing wet surfaces. */
	private weatherMoving(): boolean {
		return (
			this.weatherFallsNow() ||
			(this.weatherCoverBlockNow() !== null && weatherSplashes(this.lighting?.weather))
		);
	}

	/** Whether anything falls in the view as it is drawn now. */
	private weatherFallsNow(): boolean {
		const mode = this.render.mode;
		return (
			weatherFalls(this.lighting?.weather) &&
			!!this.weatherQ &&
			!this.ortho &&
			(mode === "lit" || mode === "glowArea")
		);
	}

	/** The map of what lies over the falling: its texture, its program, how it is looked at, and what it was drawn of. */
	private weatherRoof: {
		map: WebGLTexture;
		fbo: WebGLFramebuffer;
		/** The map under it (weatherRoof.ts's note), a texel's stand-in where it is not drawn, and its framebuffer. */
		under: WebGLTexture;
		underFbo: WebGLFramebuffer;
		/** Their texels a side, and whether the map under is drawn. */
		texels: number;
		underOn: boolean;
		/** Null while it links: see linkSoon. */
		prog: Program | null;
		view: RoofView | null;
		/** The view the map under holds: drips read it only while it is `view`. */
		underView: RoofView | null;
		draws: Draw[] | null;
		moves: number;
	} | null = null;
	/** The map under's program: see weatherRoof.ts's ROOF_UNDER_FS_GLSL. */
	private weatherUnderProg: Program | null = null;

	private dropWeatherRoof(roof: NonNullable<WebGl2View["weatherRoof"]>): void {
		const gl = this.gl;
		gl?.deleteTexture(roof.map);
		gl?.deleteTexture(roof.under);
		gl?.deleteFramebuffer(roof.fbo);
		gl?.deleteFramebuffer(roof.underFbo);
	}

	/** That map (weatherRoof.ts), drawn again when what it shows has changed: as WebGpuView's drawWeatherRoof. */
	private drawWeatherRoof(camera: Camera): void {
		const w = this.lighting?.weather;
		if (!w || !this.weatherQ || !this.weatherFallsNow()) return;
		const gl = this.gl;
		const { fall, reach, texels } = weatherFallLine(w, this.weatherQ);
		const underOn = weatherUnderDrawn(w, this.weatherQ);
		const had = this.weatherRoof;
		if (!had || had.texels !== texels || had.underOn !== underOn) {
			if (had) this.dropWeatherRoof(had);
			const depthMap = (side: number) => {
				const map = gl.createTexture()!;
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, map);
				gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, side, side);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
				gl.bindTexture(gl.TEXTURE_2D, null);
				const fbo = gl.createFramebuffer()!;
				gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
				gl.drawBuffers([gl.NONE]);
				gl.readBuffer(gl.NONE);
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				return { map, fbo };
			};
			const first = depthMap(texels);
			const below = depthMap(underOn ? texels : 1);
			this.weatherRoof = {
				...first,
				under: below.map,
				underFbo: below.fbo,
				texels,
				underOn,
				prog: had?.prog ?? null,
				view: null,
				underView: null,
				draws: null,
				moves: 0,
			};
		}
		const roof = this.weatherRoof;
		if (!roof) return;
		// Nothing falls until the map is drawn: see weatherRoof.ts.
		roof.prog ??= this.linkSoon(ROOF_VS_GLSL, ROOF_FS_GLSL);
		const prog = roof.prog;
		if (!prog) return;
		const view = roofView(fall, reach, camera.eye, roof.view, true, texels);
		if (view === roof.view && roof.draws === this.draws && roof.moves === this.rowMoves) {
			this.drawWeatherUnder(roof);
			return;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, roof.fbo);
		gl.viewport(0, 0, texels, texels);
		gl.useProgram(prog.program);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.clearDepth(1);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.uniformMatrix4fv(prog.viewProj, false, view.viewProj);
		for (const draws of [this.draws, this.glass, this.clear]) this.mapSolids(view.viewProj, draws);
		gl.enable(gl.CULL_FACE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		roof.view = view;
		roof.draws = this.draws;
		roof.moves = this.rowMoves;
		this.drawWeatherUnder(roof);
	}

	/** From Level 22, the map under the first, after it, or once its program links: as WebGpuView's drawWeatherRoof. */
	private drawWeatherUnder(roof: NonNullable<WebGl2View["weatherRoof"]>): void {
		const view = roof.view;
		if (!roof.underOn || !view || roof.underView === view) return;
		const gl = this.gl;
		this.weatherUnderProg ??= this.linkSoon(ROOF_VS_GLSL, ROOF_UNDER_FS_GLSL);
		const prog = this.weatherUnderProg;
		if (!prog) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, roof.underFbo);
		gl.viewport(0, 0, roof.texels, roof.texels);
		gl.useProgram(prog.program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, roof.map);
		gl.uniform1i(this.loc(prog.program, "roofFirst"), 0);
		gl.uniform1f(this.loc(prog.program, "peel"), roofPeel(view));
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.clearDepth(1);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.uniformMatrix4fv(prog.viewProj, false, view.viewProj);
		for (const draws of [this.draws, this.glass, this.clear]) this.mapSolids(view.viewProj, draws);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.enable(gl.CULL_FACE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		roof.underView = view;
	}

	/** The map of see-through roofs as last drawn, of which parts, and the program that draws it. */
	private coverDrawn: { view: CoverView; draws: Draw[]; moves: number } | null = null;
	private coverProg: Program | null = null;

	/** See-through parts from straight above, into a layer of the sky's maps: as WebGpuView's drawWeatherCover. */
	private drawWeatherCover(camera: Camera): void {
		const over = [...this.glass, ...this.clear];
		if (!this.weatherCoverNow || over.length === 0 || !this.skyMaps) {
			this.coverDrawn = null;
			return;
		}
		const had = this.coverDrawn;
		const same = had?.draws === this.draws && had.moves === this.rowMoves;
		const view = coverView(camera.eye, had?.view ?? null, true);
		if (same && view === had?.view) return;
		const gl = this.gl;
		this.coverProg ??= this.linkSoon(ROOF_VS_GLSL, ROOF_FS_GLSL);
		// Until it links, nothing is under cover: the map's words left at none.
		if (!this.coverProg) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo);
		gl.drawBuffers([gl.NONE]);
		gl.readBuffer(gl.NONE);
		gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.skyMaps, 0, SKY_LAYERS);
		gl.viewport(0, 0, SKY_MAP, SKY_MAP);
		gl.useProgram(this.coverProg.program);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.clearDepth(1);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.uniformMatrix4fv(this.coverProg.viewProj, false, view.viewProj);
		this.mapSolids(view.viewProj, over);
		gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, null, 0, 0);
		gl.enable(gl.CULL_FACE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.coverDrawn = { view, draws: this.draws, moves: this.rowMoves };
		// Read this frame: its words were worked out before.
		this.weatherCoverNow.set(view.words, 12);
	}

	/** What falls, into the framebuffer bound, against its depth: as WebGpuView's drawWeather. */
	private drawWeather(camera: Camera): void {
		const w = this.lighting?.weather;
		const q = this.weatherQ;
		if (!w || !q || !this.lighting || !this.weatherFallsNow()) return;
		// None under water: its surface hides what falls above it.
		if (this.water.isUnder(camera.eye)) return;
		const count = weatherCount(w, q);
		if (count <= 0) return;
		const gl = this.gl;
		// Nothing falls until the map of what lies over it is drawn, as WebGPU's: its program links first.
		if (!this.weatherRoof?.view) return;
		this.weatherProg ??= this.linkSoon(WEATHER_VS_GLSL, WEATHER_FS_GLSL);
		if (!this.weatherProg) return;
		this.weatherVao ??= gl.createVertexArray();
		const reversed = this.clipControl !== null;
		const fovY = camera.fovY ?? FOV;
		const viewProj = this.projection(camera, reversed);
		const f = [0, 1, 2].map((k) => camera.at[k] - camera.eye[k]);
		const fl = Math.hypot(f[0], f[1], f[2]) || 1;
		const fw = f.map((x) => x / fl);
		let right = [-fw[2], 0, fw[0]];
		const rl = Math.hypot(right[0], right[2]);
		right = rl > 1e-6 ? right.map((x) => x / rl) : [1, 0, 0];
		const up = [
			right[1] * fw[2] - right[2] * fw[1],
			right[2] * fw[0] - right[0] * fw[2],
			right[0] * fw[1] - right[1] * fw[0],
		];
		const roof = this.weatherRoof;
		const drips = weatherDrips(
			w,
			roof.underView === roof.view ? q : { ...q, under: false },
			roof.view,
			count,
		);
		const block = weatherBlock(
			w,
			q,
			this.lighting,
			{ viewProj, eye: camera.eye, right, up, height: this.height, fovY },
			this.weatherSeconds(),
			null,
			this.weatherRoof?.view,
			drips,
		);
		const program = this.weatherProg.program;
		gl.useProgram(program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, roof.map);
		gl.uniform1i(this.loc(program, "roofMap"), 0);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, roof.under);
		gl.uniform1i(this.loc(program, "roofUnder"), 1);
		gl.uniform4fv(this.loc(program, "WU"), block);
		const logFar = this.loc(program, "logFar");
		if (logFar) gl.uniform1f(logFar, logFarOf(camera));
		gl.bindVertexArray(this.weatherVao);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(this.nearer);
		gl.depthMask(false);
		gl.disable(gl.CULL_FACE);
		const all = count + (drips?.count ?? 0);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, all);
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.enable(gl.CULL_FACE);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		this.tally.draws += 1;
		this.tally.triangles += all * 2;
	}

	// -- Terrain's Clouds: see clouds.ts ------------------------------------------

	/** Whether this frame's sky lays the clouds' layer over it. */
	private cloudsOver = false;
	private cloudNoise: WebGLTexture | null = null;
	private cloudSpreadKept: Float32Array | null = null;
	private cloudMaking = false;
	private cloudTex: WebGLTexture | null = null;
	private cloudFbo: WebGLFramebuffer | null = null;
	private cloudSize: [number, number] = [0, 0];
	private cloudProgs: {
		side?: Program;
		flat?: Program;
		sideEvolve?: Program;
		flatEvolve?: Program;
	} = {};
	private skyClouds?: Program;
	private cloudKey = "";
	private readonly cloudsFrom = performance.now();
	/** CloudLayers' programs, with and without the sun-side read; the noise's texels, for each type's spread. */
	private sheetProgs: { side?: Program; flat?: Program } = {};
	private cloudTop: Uint8Array | null = null;
	private readonly lookSpreads = new Map<CloudType, Float32Array>();
	/**
	 * The most CloudLayers a view draws (clouds.ts's cloudLayerCap): the
	 * controller sets it for a touch screen or a device short of memory.
	 */
	static cloudLayers = CLOUD_LAYERS_MOST;

	/**
	 * The clouds' layer drawn for this frame, where the place has Clouds and
	 * their noise is made (a few rows at a time, asked here the first time):
	 * true when the sky is to lay it over itself. Its programs are linked the
	 * first time, and it is drawn again only when what it shows changes.
	 */
	private drawCloudLayer(camera: Camera, detail: boolean): boolean {
		const clouds = this.lighting?.clouds;
		if (!cloudsShown(clouds) || this.ortho) return false;
		const gl = this.gl;
		if (!this.cloudNoise) {
			if (!this.cloudMaking) {
				this.cloudMaking = true;
				void cloudNoiseLater().then((top) => {
					if (this.gl.isContextLost()) return;
					const levels = cloudMips(top);
					const noise = gl.createTexture()!;
					gl.activeTexture(gl.TEXTURE0 + CLOUD_NOISE_UNIT);
					gl.bindTexture(gl.TEXTURE_2D, noise);
					gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
					levels.forEach((texels, level) => {
						const size = Math.max(1, CLOUD_NOISE_SIZE >> level);
						gl.texImage2D(
							gl.TEXTURE_2D,
							level,
							gl.RGBA8,
							size,
							size,
							0,
							gl.RGBA,
							gl.UNSIGNED_BYTE,
							texels,
						);
					});
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
					gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
					gl.activeTexture(gl.TEXTURE0);
					this.cloudNoise = noise;
					this.cloudSpreadKept = cloudSpread(top);
					this.cloudTop = top;
					this.onRedraw?.();
				});
			}
			return false;
		}
		const spread = this.cloudSpreadKept!;
		const evolve = (clouds.effect?.evolve ?? 0) > 0;
		const prog = detail
			? evolve
				? (this.cloudProgs.sideEvolve ??= this.cloudProgram(true, true))
				: (this.cloudProgs.side ??= this.cloudProgram(true))
			: evolve
				? (this.cloudProgs.flatEvolve ??= this.cloudProgram(false, true))
				: (this.cloudProgs.flat ??= this.cloudProgram(false));
		if (!this.skyClouds) {
			this.skyClouds = this.link(VS_SKY, skyCloudsGlsl());
			gl.useProgram(this.skyClouds.program);
			gl.uniform1i(gl.getUniformLocation(this.skyClouds.program, "skyImages"), 4);
			gl.uniform1i(gl.getUniformLocation(this.skyClouds.program, "sunImage"), 5);
			gl.uniform1i(gl.getUniformLocation(this.skyClouds.program, "cloudLayer"), CLOUD_LAYER_UNIT);
		}
		const [w, h] = cloudLayerSize(this.width, this.height, detail);
		if (!this.cloudTex || this.cloudSize[0] !== w || this.cloudSize[1] !== h) {
			if (this.cloudTex) gl.deleteTexture(this.cloudTex);
			this.cloudTex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE0 + CLOUD_LAYER_UNIT);
			gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.activeTexture(gl.TEXTURE0);
			this.cloudFbo ??= gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloudFbo);
			gl.framebufferTexture2D(
				gl.FRAMEBUFFER,
				gl.COLOR_ATTACHMENT0,
				gl.TEXTURE_2D,
				this.cloudTex,
				0,
			);
			this.cloudSize = [w, h];
			this.cloudKey = "";
		}
		const seconds = cloudsDrift(clouds) ? (performance.now() - this.cloudsFrom) / 1000 : 0;
		const block = cloudBlock(clouds, this.lighting, spread, seconds);
		// CloudLayers, the first so many: their words in the file's order, drawn farthest first.
		const top = this.cloudTop;
		const layers = top ? (clouds.layers ?? []).slice(0, WebGl2View.cloudLayers) : [];
		const sheets = layers.map((layer) =>
			cloudSheetBlock(layer, clouds, this.lighting!, this.lookSpread(layer.type)!, seconds),
		);
		let key = `${camera.eye.join(",")}|${camera.at.join(",")}|${camera.fovY}|${Array.from(block).join(",")}|${detail}|${lightingBlock(this.lighting, camera.eye, 1).join(",")}`;
		if (sheets.length > 0) key += `|${sheets.map((b) => Array.from(b).join(",")).join("|")}`;
		if (key === this.cloudKey) return true;
		this.cloudKey = key;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloudFbo);
		gl.viewport(0, 0, w, h);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		// The noise bound after each program is taken up, as rc.9 drew the Clouds alone.
		const noise = () => {
			gl.activeTexture(gl.TEXTURE0 + CLOUD_NOISE_UNIT);
			gl.bindTexture(gl.TEXTURE_2D, this.cloudNoise);
			gl.activeTexture(gl.TEXTURE0);
		};
		const drawBase = () => {
			this.use(prog, camera);
			gl.uniform1f(this.loc(prog.program, "skyZ"), 0);
			gl.uniform4fv(this.loc(prog.program, "cloudU"), block.subarray(0, CLOUD_BLOCK));
			noise();
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		if (sheets.length === 0) drawBase();
		else {
			// Farthest first, each laid over those before it (premultiplied).
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			const sheet = detail
				? (this.sheetProgs.side ??= this.sheetProgram(true))
				: (this.sheetProgs.flat ??= this.sheetProgram(false));
			for (const entry of cloudStack(clouds, camera.eye[1], WebGl2View.cloudLayers)) {
				if (entry.base) {
					drawBase();
					continue;
				}
				this.use(sheet, camera);
				gl.uniform1f(this.loc(sheet.program, "skyZ"), 0);
				gl.uniform4fv(
					this.loc(sheet.program, "sheetU"),
					sheets[entry.layer].subarray(0, CLOUD_SHEET_BLOCK),
				);
				noise();
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.disable(gl.BLEND);
		}
		gl.enable(gl.DEPTH_TEST);
		return true;
	}

	/** A CloudType's spread (cloudLookSpread), made the first time; none before the noise is. */
	private lookSpread(type: CloudType): Float32Array | undefined {
		if (!this.cloudTop) return undefined;
		let spread = this.lookSpreads.get(type);
		if (!spread) {
			spread = cloudLookSpread(this.cloudTop, CLOUD_LOOKS[type]);
			this.lookSpreads.set(type, spread);
		}
		return spread;
	}

	/** A CloudLayer's program, with or without the sun-side read. */
	private sheetProgram(side: boolean): Program {
		const prog = this.link(VS_SKY, FS_CLOUD_SHEET(side));
		this.gl.useProgram(prog.program);
		this.gl.uniform1i(this.gl.getUniformLocation(prog.program, "cloudNoise"), CLOUD_NOISE_UNIT);
		return prog;
	}

	/** The layer's program, with or without the sun-side read, and with or without Evolve's reads. */
	private cloudProgram(side: boolean, evolve = false): Program {
		const prog = this.link(VS_SKY, FS_CLOUD_LAYER(side, evolve));
		this.gl.useProgram(prog.program);
		this.gl.uniform1i(this.gl.getUniformLocation(prog.program, "cloudNoise"), CLOUD_NOISE_UNIT);
		return prog;
	}

	async pick(camera: Camera, x: number, y: number): Promise<number> {
		const gl = this.gl;
		const px = Math.min(x, this.width - 1);
		const py = this.height - 1 - Math.min(y, this.height - 1);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
		gl.viewport(0, 0, this.width, this.height);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(px, py, 1, 1);
		gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array([0, 0, 0, 0]));
		gl.clearDepth(this.farDepth);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		this.use(this.ids, camera);
		this.solids();
		this.solids(this.clear);
		this.solids(this.glass);
		const out = new Uint32Array(4);
		gl.readPixels(px, py, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out);
		gl.disable(gl.SCISSOR_TEST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return out[0] - 1;
	}
}
