/**
 * The viewport's renderer where WebGPU is: sized to its canvas, drawn only
 * when asked, with the selection outlined over everything.
 *
 * Nothing here is Roblox's. The shaders are written for Roswaal; where a
 * number makes a place look as it does in Studio, it was fitted to Studio's
 * screen captures of test parts, taken from the same camera as Roswaal's view
 * and compared pixel for pixel. Roblox's engine, shaders and files were never
 * read.
 */

import { lensDoesAnything } from "../../core/lens.js";
import {
	type LightingParams,
	lightingBlock,
	NEON_LIGHT,
	NEON_LIGHT_FADE,
	SKY_TILT_WGSL,
	type SketchbookMaterialSettings,
	SUN_BACK_WGSL,
	sketchbookStyleOf,
} from "../../core/lighting.js";
import {
	MATERIALS,
	materialBlock,
	TINT_HUE,
	TINT_LEAST,
	TINT_LEVEL,
} from "../../core/materials.js";
import {
	HIGHLIGHT_LIMIT,
	IMAGE_LIFT,
	isInstanceId,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneHighlight,
	sizeless,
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
import { shaderHash } from "../../shaderEvent.js";
import {
	ADORN_UNIFORM_BYTES,
	ADORN_WGSL,
	adornDraws,
	adornMesh,
	adornUniform,
} from "./adornments.js";
import type { GridLook } from "./alignGrid.js";
import { GridGpu } from "./alignGridGpu.js";
import {
	AA_WGSL,
	type AntialiasMode,
	antialiasFor,
	antialiasInfo,
	antialiasModes,
	jitterClip,
	StillFrames,
} from "./antialias.js";
import { ASTC_ENCODE, ASTC_UNIFORM_STEP, astcFits, astcLayout } from "./astc.js";
import { containScale, RECORD_WGSL } from "./capture.js";
import {
	anyBoxIn,
	boxesWith,
	CELL_PAD,
	COARSE_PAD,
	cellBlock,
	forgetBoxes,
	innerSpans,
	lightKeepBits,
	unionSpan,
} from "./cellSpans.js";
import {
	CloudInk,
	type CloudInkSheet,
	type CloudInkSlots,
	cloudInkBlock,
	cloudInkSheets,
	cloudInkSlots,
	cloudInkStyles,
} from "./cloudInk.js";
import {
	CLOUD_LAYERS_MOST,
	CLOUD_SHADE_BLOCK,
	CLOUD_SHADE_WGSL,
	CLOUD_SHEET_WGSL,
	CLOUD_WGSL,
	cloudsDrift,
	cloudsShade,
	cloudsShown,
	cloudySky,
} from "./clouds.js";
import { type CloudStackPipes, CloudsGpu } from "./cloudsGpu.js";
import { withRetroWgsl } from "./colorGrading.js";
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
import { EFFECT_SHADER, GpuEffects, HALF_LAYER } from "./effectsGpu.js";
import {
	featureEdges,
	GLOW_BOX,
	glowBoxes,
	glowPlaces,
	glowSpheres,
	meshFor,
	rowsGlow,
	sceneGlows,
	sceneGrainy,
} from "./geometry.js";
import { GIZMO_EDGE_ALPHA, type GizmoFrame, gizmoEdge } from "./gizmoDraw.js";
import { GizmosGpu } from "./gizmosGpu.js";
import { type GlowSpan, glowReach, glowSpan, rectIn, rectShare, sameRect } from "./glowRect.js";
import {
	canvasBytes,
	GpuMemory,
	memoryLabel,
	type ShaderLog,
	shaderErrors,
	trackedDevice,
} from "./gpuMemory.js";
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
import {
	cullInto,
	type ImageBatch,
	imageBatch,
	screenLayers,
	screenRects,
	textureGroups,
	textureRuns,
	unitPlanes,
	zIndexOrder,
} from "./imageBatch.js";
import { grainSeed, lensBlock, sunLight, sunOnScreen } from "./lens.js";
import { LensGpu } from "./lensGpu.js";
import { invert } from "./math.js";
import { mistMoves, mistShown } from "./mist.js";
import { MistGpu } from "./mistGpu.js";
import {
	OCC_CELL,
	OCC_COARSE_SIZE,
	OCC_MARGIN,
	OCC_SIZE,
	OCC_STEPS,
	Occupancy,
	OccupancyCoarse,
	type OccupancyWrite,
	occupancyWrites,
} from "./occupancy.js";
import {
	destroyPainterlyTargets,
	PAINTERLY_TALL,
	type PainterlyBuilt,
	PainterlyPasses,
	type PainterlyTargets,
	painterlyDrawn,
	painterlyTargets,
	painterlyTargetsFit,
} from "./painterly.js";
import {
	dropPaintTests,
	PAINT_TEST_LATE,
	type PaintTest,
	paintTestOn,
	paintTestsDrew,
} from "./paintTests.js";
import { paintMoving, paintSteps } from "./paintTime.js";
import { ParticleAuto } from "./particleAuto.js";
import type { PencilFrame, PencilLook } from "./pencil.js";
import { PencilGpu } from "./pencilGpu.js";
import { linedDevice, secondLines } from "./pipelineLine.js";
import { lightGridFor } from "./prepare.js";
import {
	type Probe,
	passTimes,
	QueueClock,
	type Stage,
	type StageFrame,
	type StageSink,
} from "./profile.js";
import {
	FEATURE_BIT,
	featureBits,
	featureOn,
	lightObjectsOn,
	passesOf,
	type RenderFeatures,
} from "./renderFeatures.js";
import { drawnBare, HEAT_WGSL, OVERDRAW_WGSL, VIEWS_WGSL } from "./renderViews.js";
import {
	type BoxMove,
	type GlowMove,
	type ListMove,
	listMove,
	moveBoxes,
	moveGlow,
	moveList,
	type PartGroup,
	partGroups,
	type RowList,
	sameRows,
	type Touched,
} from "./rowMoves.js";
import { ShaderCount, type ShadersNow } from "./shaderCount.js";
import {
	MASK_PICKED,
	SILHOUETTE_RING,
	SILHOUETTE_TAPS,
	type Silhouette,
	silhouetteRows,
	silhouetteTapList,
} from "./silhouette.js";
import {
	destroySketchbookTargets,
	SKETCHBOOK_SLOT_STEP,
	type SketchbookCloudInk,
	type SketchbookLines,
	SketchbookPasses,
	type SketchbookSettings,
	SketchbookSlotTable,
	type SketchbookTargets,
	sketchbookBoilWait,
	sketchbookDrawn,
	sketchbookFocus,
	sketchbookReflected,
	sketchbookSettings,
	sketchbookTargets,
} from "./sketchbook.js";
import {
	chainsOf,
	type JoinPart,
	runsWithin,
	SketchStrokes,
	type StrokeDraw,
	type StrokeTargets,
	strokeJoins,
	strokeTargets,
} from "./sketchStrokes.js";
import { SMAA_AREA, SMAA_SEARCH, smaaTables } from "./smaaTables.js";
import { chunkSmall } from "./smallParts.js";
import {
	SSR_BLOCK,
	SSR_EDGE_FADE,
	SSR_LINGER_FRAMES,
	SSR_MIRROR_SPREAD,
	SSR_SPREADS_AT,
	SSR_STEPS_FLOOR,
	SSR_STEPS_LEAST,
	SSR_TINTS_AT,
	SSR_WEIGHTS_AT,
	seenSize,
	ssrBlock,
	ssrDrawn,
	ssrInRuns,
	ssrRowsBefore,
} from "./ssr.js";
import { logStep, startOpen } from "./startLog.js";
import type { TerrainFill } from "./terrainFill.js";
import {
	lavaBoxes,
	lavaSpheres,
	type TerrainLava,
	terrainGlowWgsl,
	terrainLava,
} from "./terrainGlow.js";
import { UNTILE_WGSL } from "./terrainUntile.js";
import { TEXTURE_LEVELS, TEXTURE_SIZE } from "./textures.js";
import { MOVING_DECAY, UPSCALE_WGSL, type UpscaleMode } from "./upscale.js";
import type { Nv12Reader } from "./videoRead.js";
import {
	autoLightGrid,
	backOf,
	backToFront,
	blurSigma,
	boundsExtent,
	boundsReach,
	boxBeyond,
	CASCADE_BLOCK,
	CASCADE_MAP,
	type Camera,
	CameraHeading,
	CascadeCadence,
	type CascadeFit,
	CELL_EASE_PARTS,
	CellEase,
	COST_FULL,
	cameraKey,
	cascadeBlock,
	coarseOrigin,
	coarseRestarts,
	DEFAULT_RENDER,
	DOF_GATHERED,
	DOF_HALF,
	DOF_QUARTERED,
	depthStuds,
	dofActive,
	dofBlock,
	type EffectSteps,
	FOV,
	FULL_QUALITY,
	fadeShare,
	farSkyCentre,
	fingerprint,
	forgetSceneBox,
	GLASS_BEHIND,
	GLASS_BEHIND_SHOWN,
	GLASS_GLOW,
	GLASS_LIT,
	GLASS_MIRROR,
	GLASS_SHINE,
	GLASS_TINT,
	GLOW_AREA_EDGE,
	GLOW_AREA_WIDTH,
	GLOW_NARROW,
	GLOW_THIN,
	GLOW_WIDE,
	type GlowFrames,
	type GlowShape,
	GRID_FADE,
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
	imageOrderInto,
	imageQuads,
	keptSceneBox,
	LIGHT_AT,
	LIGHT_BOUNDS_STRIDE,
	LIGHT_CELL,
	LIGHT_CHANGES_MOST,
	LIGHT_GLOSS,
	LIGHT_GRID_CASCADES,
	LIGHT_GRID_CELLS,
	LIGHT_TABLE,
	LIGHTS_FULL,
	type LightGridState,
	lightBounds,
	lightChanges,
	lightGridCascades,
	lightGridFilling,
	lightGridOuter,
	lightGridRank,
	lightsOfKinds,
	METAL_DIFFUSE_CUT,
	METAL_FILL_CUT,
	METAL_LAMP_CUT,
	METAL_LIGHT_GLOSS,
	METAL_SEEN,
	METAL_SUN_GLOSS,
	METAL_SUN_SHINE,
	type MeshGeometry,
	MOTION_COST,
	MOTION_JUMP,
	MotionBudget,
	NearCadence,
	nearOpenGrow,
	nearReadRect,
	nearSkyCentre,
	nearSkyInto,
	nearStepCost,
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
	quadRuns,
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
	SKY_COARSE_BAND,
	SKY_COARSE_CELLS,
	SKY_COARSE_EDGE,
	SKY_COARSE_SIZE,
	SKY_COARSE_SLICES,
	SKY_COARSE_SNAP,
	SKY_COUNTS,
	SKY_FAR_BOX,
	SKY_FAR_EASE,
	SKY_FAR_TALL,
	SKY_GAIN,
	SKY_LAYERS,
	SKY_LEAK,
	SKY_MAP,
	SKY_NEAR,
	SKY_NEAR_LAYER,
	SKY_OPEN,
	SKY_PATH_TINTS,
	SKY_REACH_SLACK,
	SKY_REACH_WGSL,
	SKY_SEEN_LEAST,
	SKY_SOFT,
	SKY_SPREAD,
	SKY_VIEWS,
	SKY_WHOLE_MAP,
	SOFT_AT,
	SOFT_LEAK,
	SOFT_MAP,
	SOFT_REACH,
	type StudBox,
	SUN_CASCADES,
	SUN_GAIN,
	sceneFingerprint,
	sharesComposite,
	sharesView,
	skyBlock,
	skyBoxed,
	skyBoxNear,
	skyReachAt,
	skyReachMoved,
	sortedFrom,
	splitByMesh,
	sunMapInfo,
	surfaceTriangles,
	TEXTURE_FILTER,
	TIMER_SAMPLE,
	type TimerMode,
	terrainBox,
	terrainBoxesOf,
	unionBox,
	type ViewQuality,
	type ViewRenderer,
	viewProjection,
	wholeSkyBlock,
} from "./view.js";
import { FOG_AT, WATER_UNIFORM, WATER_WGSL, WAVE_SIZE, WaterState, waveLevels } from "./water.js";
import { WaterStyleGpu } from "./waterStyleGpu.js";
import {
	WEATHER_COVER_BLOCK,
	WEATHER_INKED,
	weatherBlock,
	weatherCount,
	weatherCoverBlock,
	weatherCovers,
	weatherDrips,
	weatherFallLine,
	weatherFalls,
	weatherShader,
	weatherSplashes,
	weatherUnderDrawn,
} from "./weather.js";
import { WeatherGpu, type WeatherTarget } from "./weatherGpu.js";
import { type CoverView, coverView, roofView } from "./weatherRoof.js";

/**
 * The WebGPU shaders' fingerprint: their text, hashed. The browser keeps what
 * it compiled by the text, so a new fingerprint is a build from nothing.
 * The small passes written where they are made are left out: the main
 * shader and its passes are where the time goes.
 */
export function shaderFingerprint(): string {
	return shaderHash(
		[SHADER, POST, AA_WGSL, UPSCALE_WGSL, OVERDRAW_WGSL, VIEWS_WGSL, EFFECT_SHADER].join(
			"\n\u0000\n",
		),
	);
}

/**
 * The place's shader as its pipelines compile it (shaderModule, untraced):
 * every lit pipeline, the cells' and coarse cells' fills and the cube's
 * faces are built from this one module. `half`: with f16 on. A test holds
 * it to the text canary.276 shipped, which the lighting cells' ease after
 * a refill (CellEase) leaves alone.
 */
export function placeShaderText(half: boolean): string {
	return (half ? HALF.on : HALF.off) + SHADER;
}

/**
 * The place's shader with GRID_LAMPS_ONCE for gridLamps: the lit pipelines'
 * module where the switch gridOnceTest is on (LIT_GRID_ONCE). `half`:
 * with f16 on, as the place's own module was built.
 */
export function gridOnceShader(half: boolean): string {
	const text = SHADER.replace(GRID_LAMPS, GRID_LAMPS_ONCE);
	if (text === SHADER) throw new Error("gridLamps is not in the place's shader");
	return (half ? HALF.on : HALF.off) + text;
}

/**
 * The place's shader with Terrain's Clouds' entry points (clouds.ts's
 * CLOUD_WGSL), a module of its own made only for a place with Clouds: the
 * place's own, and every pipeline that has no Clouds, are as they were.
 * CloudLayers' entry point (CLOUD_SHEET_WGSL) is in it too. Its
 * sky is fsSky's own text, taken as it is and made a function (skyShownOf)
 * that fsSkyClouds lays the layer over, so the two skies cannot part.
 */
export function cloudShader(half: boolean): string {
	const head = "@fragment fn fsSky(i: SOut) -> @location(0) vec4f {";
	const start = SHADER.indexOf(head);
	const end = SHADER.indexOf("\n}\n", start);
	if (start < 0 || end < 0) throw new Error("fsSky is not in the place's shader");
	const sky = SHADER.slice(start, end + 3).replace(head, "fn skyShownOf(i: SOut) -> vec4f {");
	return `${half ? HALF.on : HALF.off}${SHADER}${sky}${CLOUD_WGSL}${CLOUD_SHEET_WGSL}`;
}

/**
 * The mirror's share of a surface, as surface() mixes it in: what an
 * SSREffect's shader has its own of (SSR_MIRROR).
 */
const MIRROR_WGSL = /* wgsl */ `			if (mirror > 0.001) {
				c = mix(c, envSees(i.world, r, vis, 0.0), mirror);
				if (noted) { reflSeen = 1.0 + mix(max(reflSeen - 1.0, 0.0), 1.0, mirror); }
			}
`;
const SSR_MIRROR = /* wgsl */ `			// An SSREffect: a part reflects the more of what it does already and
			// its material's weight, by Intensity, and that share of its
			// reflection is the kept frame's where the ray meets it (ssrSees).
			// With Intensity 0, the mirror's own share, of the sky and the cube, as ever.
			// What it reflects is multiplied by its material's tint (ssrTint), white
			// for most: the sky's and the cube's with the kept frame's, so a
			// reflection is one colour where a ray leaves the screen.
			let wet = ssrU.opt.x * max(mirror, ssrWeight(row));
			let most = max(mirror, wet);
			if (most > 0.001) {
				var seen = envSees(i.world, r, vis, 0.0);
				if (wet > 0.001) {
					let s = ssrSees(i, n, r, ssrSpreadOf(row), wet);
					seen = mix(seen, s.rgb, s.a * wet / most);
				}
				c = mix(c, seen * ssrTint(row), most);
				if (noted) { reflSeen = 1.0 + mix(max(reflSeen - 1.0, 0.0), 1.0, most); }
			}
`;
/** Where an SSREffect's shader declares what it reads: after the cube's own read. */
const SSR_AFTER = /* wgsl */ `	return textureSampleLevel(reflCube, reflSampler, o + dir * t, lod);
}
`;
const SSR_WGSL = /* wgsl */ `// An SSREffect, Roswaal's own (ssr.ts): the frame the place was last drawn
// into, kept small (WebGpuView.keepSeen), its light as surface() gives it
// and in its alpha each pixel's distance from that frame's eye; SSR_FAR
// where nothing was drawn. A smaller level's alpha is the nearest of the
// distances it stands for and those round them (fsHalve). A blank one, a
// texel across, wherever none is kept: the cube's faces, the lamps' pass,
// and until a frame has been.
@group(0) @binding(27) var ssrSeen: texture_2d<f32>;
// vp, eye: what the kept frame was drawn with and from; eye.w 0, none kept.
// opt: Intensity, MaxDistance, Thickness, the samples along a ray.
// how: the halvings after them, the kept frame's smallest level, the reads
// where the ray lands, and the view's height over its distance (1 / tan of
// half FieldOfView). more: the most samples a group of them has (1, each
// taken by itself). mats: each material's weight, by its row (ssrWeights).
// tints: each material's tint, by its row (ssrTints). spreads: each
// material's spread, by its row (ssrSpreads).
struct SsrU { vp: mat4x4f, eye: vec4f, opt: vec4f, how: vec4f, more: vec4f, mats: array<vec4f, ${(SSR_TINTS_AT - SSR_WEIGHTS_AT) / 4}>, tints: array<vec4f, ${(SSR_SPREADS_AT - SSR_TINTS_AT) / 4}>, spreads: array<vec4f, ${(SSR_BLOCK - SSR_SPREADS_AT) / 4}> };
@group(0) @binding(28) var<uniform> ssrU: SsrU;
fn ssrWeight(row: u32) -> f32 { return ssrU.mats[row >> 2u][row & 3u]; }
fn ssrTint(row: u32) -> vec3f { return ssrU.tints[row].rgb; }
fn ssrSpreadOf(row: u32) -> f32 { return ssrU.spreads[row >> 2u][row & 3u]; }
// A mirrored ray as the kept frame sees it: where it starts and the way it
// goes, how far it is followed, and its two ends on that frame's screen
// (-1 to 1) with 1 over their depths, between which a straight line on the
// screen is the ray.
struct SsrRay { origin: vec3f, dir: vec3f, reach: f32, s0: vec2f, s1: vec2f, k0: f32, k1: f32 };
// The ray a share s of the way along its line on the screen: where that is
// in the kept frame, 0 to 1 across and down; how far the ray is behind what
// the frame shows there, in studs (under 0, in front); and how far along
// the ray it is.
fn ssrBehind(r: SsrRay, s: f32, size: vec2f) -> vec4f {
	let t = r.reach * s * r.k1 / mix(r.k0, r.k1, s);
	let ndc = mix(r.s0, r.s1, s);
	let uv = clamp(vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5), vec2f(0.0), vec2f(1.0) - 0.5 / size);
	let there = textureLoad(ssrSeen, vec2i(uv * size), 0).a;
	return vec4f(uv, distance(r.origin + r.dir * t, ssrU.eye.xyz) - there, t);
}
// What a reflecting pixel sees of the kept frame along its mirrored ray,
// and in alpha how much of its reflection that is: 0 where the ray leaves
// the frame, goes behind something deeper than Thickness, or meets nothing
// within MaxDistance, and the reflection round the camera stands.
// The ray is followed across the kept frame's screen, its samples evenly
// apart there and no closer than a texel, so what a part stands on is found
// as finely as what is far off; then the crossing is halved down. A rougher
// material (a wider spread, ssrSpreadOf) spreads the ray: it is turned a little by a
// noise fixed to the part, so the reflection breaks up and, on a floor seen
// at a low angle, runs into streaks toward the eye as a wet one's does; and
// what it lands on is read from a smaller level of the kept frame, the
// wider its spread there. The turn falls off faster than the spread, so
// Glass and SmoothPlastic stay mirrors: at the spread's own width their
// reflections' edges rippled like water's (a capture, 18 Dec 2026). Nothing
// in it changes from frame to frame, so a still camera's reflection is still.
// weight: the share of the pixel its reflection is. A faint or a rough one
// is followed with fewer samples, a whole mirror's with them all (ssrSteps).
fn ssrSees(i: VOut, n: vec3f, mirrored: vec3f, spread: f32, weight: f32) -> vec4f {
	let size = vec2f(textureDimensions(ssrSeen));
	if (ssrU.eye.w < 0.5 || size.x < 1.5) { return vec4f(0.0); }
	let q = i.local * 2.5;
	let turn = vec3f(noise3(q), noise3(q.yzx + vec3f(19.7)), noise3(q.zxy + vec3f(47.3))) - vec3f(0.5);
	var dir = normalize(mirrored + turn * min(spread * 2.0, spread * spread * 12.0));
	// Never into its own surface.
	dir = normalize(dir + n * max(0.03 - dot(dir, n), 0.0));
	// Clear of its own surface, by what the kept distances can tell apart.
	let slack = 0.02 + distance(i.world, u.camPos.xyz) * 0.004;
	var ray: SsrRay;
	ray.origin = i.world + n * slack;
	ray.dir = dir;
	let h0 = ssrU.vp * vec4f(ray.origin, 1.0);
	if (h0.w <= 0.05) { return vec4f(0.0); }
	let dh = ssrU.vp * vec4f(dir, 0.0);
	// As far as MaxDistance, and never to behind the kept frame's eye.
	ray.reach = ssrU.opt.y;
	if (dh.w < 0.0) { ray.reach = min(ray.reach, (h0.w - 0.05) / -dh.w); }
	let h1 = h0 + dh * ray.reach;
	ray.k0 = 1.0 / h0.w;
	ray.k1 = 1.0 / h1.w;
	ray.s0 = h0.xy * ray.k0;
	ray.s1 = h1.xy * ray.k1;
	// Only as far as the frame's edge: past it there is nothing kept.
	let run = ray.s1 - ray.s0;
	var last = 1.0;
	if (abs(run.x) > 1e-6) { last = min(last, (sign(run.x) - ray.s0.x) / run.x); }
	if (abs(run.y) > 1e-6) { last = min(last, (sign(run.y) - ray.s0.y) / run.y); }
	if (last <= 0.0) { return vec4f(0.0); }
	let rough = min(${SSR_MIRROR_SPREAD} / spread, 1.0);
	let part = max(sqrt(clamp(weight, 0.0, 1.0)) * rough, ${SSR_STEPS_LEAST});
	let most = min(max(i32(ceil(ssrU.opt.w * part)), ${SSR_STEPS_FLOOR}), i32(ssrU.opt.w));
	let count = clamp(i32(ceil(length(run * last * size * 0.5))), 1, most);
	let stride = last / f32(count);
	// Each pixel's samples begin a little apart, so where they miss is grain, not bands.
	let start = stride * (0.25 + 0.75 * hash1(i.clip.xy));
	// The samples are taken a group at a time. One read of a smaller level,
	// which holds the nearest distance over its texels and those round them
	// (fsHalve), says whether the ray can be behind anything at any of a
	// group's samples: where it cannot, the group is passed over, and where it
	// can, each of its samples is taken as it would have been. So the ray
	// meets what it met sample by sample, at a share of the reads. per: the
	// samples a group, no more than the smallest level reaches: a texel of
	// level L answers for 2^L - 1 texels to every side of the one read, and a
	// group's samples lie within half its length and a texel of its middle.
	// A ray whose samples are too far apart for two to a group is followed
	// sample by sample, as one group.
	let apart = max(length(run * last * size * 0.5) / f32(count), 0.01);
	let per = clamp(i32((exp2(ssrU.how.y) - 2.5) * 2.0 / apart) + 1, 1, i32(ssrU.more.x));
	let small = i32(ceil(log2(0.5 * f32(per - 1) * apart + 2.0)));
	let grouped = per > 1 && small <= i32(ssrU.how.y);
	let each = select(count, per, grouped);
	let groups = (count + each - 1) / each;
	let cells = vec2i(textureDimensions(ssrSeen, select(0, small, grouped))) - vec2i(1);
	var before = vec2f(0.0);
	var found = -1.0;
	// How far from the eye the ray is where the group begins: where the last ended.
	var begun = 0.0;
	if (grouped) { begun = distance(ray.origin + ray.dir * (ray.reach * start * ray.k1 / mix(ray.k0, ray.k1, start)), ssrU.eye.xyz); }
	for (var g = 0; g < groups; g++) {
		let first = g * each;
		let end = min(first + each, count);
		if (grouped) {
			// The ray is farthest from the eye at one end of the group or the
			// other: from its first sample to the next group's, or the ray's end.
			let sa = start + stride * f32(first);
			let sb = min(start + stride * f32(end), last);
			let tb = ray.reach * sb * ray.k1 / mix(ray.k0, ray.k1, sb);
			let ended = distance(ray.origin + ray.dir * tb, ssrU.eye.xyz);
			let farthest = max(begun, ended);
			begun = ended;
			let ndc = mix(ray.s0, ray.s1, 0.5 * (sa + start + stride * f32(end - 1)));
			let uv = clamp(vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5), vec2f(0.0), vec2f(1.0) - 0.5 / size);
			let nearest = textureLoad(ssrSeen, min(vec2i(uv * size) >> vec2u(u32(small)), cells), small).a;
			// A little under the samples' own test, for what the two sums round apart.
			if (farthest - nearest < slack * 0.99) { continue; }
			// The sample before the group's, as the last taken would have left it.
			if (first > 0) {
				let sp = start + stride * f32(first - 1);
				before = vec2f(sp, ray.reach * sp * ray.k1 / mix(ray.k0, ray.k1, sp));
			}
		}
		for (var k = first; k < end; k++) {
			let s = start + stride * f32(k);
			let at = ssrBehind(ray, s, size);
			// Behind something no deeper than Thickness, or than the ray came since it was last in front.
			if (at.z > slack && at.z < ssrU.opt.z + (at.w - before.y)) {
				found = s;
				break;
			}
			before = vec2f(s, at.w);
		}
		if (found >= 0.0) { break; }
	}
	if (found < 0.0) { return vec4f(0.0); }
	var near = before.x;
	var far = found;
	let halvings = i32(ssrU.how.x);
	for (var k = 0; k < halvings; k++) {
		let mid = 0.5 * (near + far);
		if (ssrBehind(ray, mid, size).z > slack) { far = mid; } else { near = mid; }
	}
	let at = ssrBehind(ray, far, size);
	// Halved down to an edge it passed behind, not onto a surface: nothing met.
	if (at.z > ssrU.opt.z + slack) { return vec4f(0.0); }
	// The spread where it lands, in the kept frame's texels, picks the level.
	let landed = max(distance(ray.origin + dir * at.w, ssrU.eye.xyz), 0.1);
	let wide = spread * at.w / landed * ssrU.how.w * size.y * 0.5;
	let level = clamp(log2(max(wide, 1.0)), 0.0, ssrU.how.y);
	var light = textureSampleLevel(ssrSeen, reflSampler, at.xy, level).rgb;
	if (ssrU.how.z > 1.5 && wide > 0.25) {
		// Twice more along the ray's way across the screen: the streak, drawn out.
		// Half the level's texel from the middle read, so the three run together:
		// a texel and a half apart, a Texture was reflected as three copies of
		// itself, a step from one another (a capture, 18 Dec 2026). Narrower
		// where the spread is under a texel, and none where it is a mirror's:
		// a texel either side blurred Glass's reflection when nothing else did.
		let along = run * vec2f(0.5, -0.5);
		let off = along / max(length(along), 1e-5) * (wide * 0.5 + min(wide, 1.0)) / size;
		light = 0.5 * light + 0.25 * (textureSampleLevel(ssrSeen, reflSampler, at.xy + off, level).rgb + textureSampleLevel(ssrSeen, reflSampler, at.xy - off, level).rgb);
	}
	// Given back to the reflection round the camera as what it met nears the
	// kept frame's edges, past which the ray sees nothing (SSR_EDGE_FADE: a
	// share of the frame's height, the sides by as many texels as the top),
	// rounded at the corners; as the ray nears MaxDistance; and as it nears
	// being too far behind what it met to have met it (Thickness), so what
	// is met only just is met faintly, not wholly or not at all.
	let toEdge = vec2f(min(at.x, 1.0 - at.x) * size.x / size.y, min(at.y, 1.0 - at.y));
	let inside = smoothstep(vec2f(0.0), vec2f(${SSR_EDGE_FADE}), toEdge);
	let deep = 1.0 - smoothstep(0.6, 1.0, at.z / (ssrU.opt.z + slack));
	let share = inside.x * inside.y * deep * (1.0 - smoothstep(0.75, 1.0, at.w / ssrU.opt.y));
	return vec4f(light, share);
}
`;

/**
 * The place's shader with an SSREffect drawn (ssr.ts): the lit pipelines'
 * module where the place has one and the level draws it (FEATURE_BIT.ssr),
 * and no other's. The place's own shader is left as it is, text and
 * bindings: an SSREffect's kept frame is one sampled texture more than the
 * images' pipelines have room for beside their own (16 a stage), so only
 * the parts' pipelines are built from this, with a layout of their own
 * (WebGpuView.ssrLayouts). `once`: over gridOnceShader's text.
 */
export function ssrShader(half: boolean, once = false): string {
	return ownShader(half, once, true, false);
}

/** The place's uniform's struct as it ends: its material table, then its close. */
const U_END = `\tmats: array<vec4f, ${MATERIALS.length * 3}>,\n};`;
/** Its end with the clouds' shadows' words (ownShader's `shade`): the Clouds' and a CloudLayer's. */
const SHADE_END = `\tcloudShade: array<vec4f, ${CLOUD_SHADE_BLOCK / 4}>,\n};`;
/** The sun's share as the parts' lighting reads it, and as the images' does. */
const SUN_OF_PARTS = "if (ndl > 0.0) { sunK = sunAt(i, sunN); }";
const SUN_OF_IMAGES = "if (ndl > 0.0) { sunK = sunSees(i.world, n); }";

/**
 * A lit pipeline's module where it is not the place's own: with an
 * SSREffect (`ssr`, see ssrShader), and where a CloudEffect's clouds cast
 * shadows (`shade`): the sun's share on parts, terrain and images taken
 * down by the clouds where its light crosses them (clouds.ts's
 * CLOUD_SHADE_WGSL), one read more. The place's own shader is left as it
 * is, text and bindings: the shadows' few words are read past the end of
 * its uniform's struct (CLOUD_SHADE_AT), and the noise is bound in the
 * Sky's sun image's place, which only the sky's pipelines read, so the
 * place's layout serves (WebGpuView.ownGroup). `once`: over
 * gridOnceShader's text.
 */
export function ownShader(
	half: boolean,
	once: boolean,
	ssr: boolean,
	shade: boolean,
	weather = false,
): string {
	let text = once ? SHADER.replace(GRID_LAMPS, GRID_LAMPS_ONCE) : SHADER;
	if (ssr) {
		text = text.replace(SSR_AFTER, SSR_AFTER + SSR_WGSL).replace(MIRROR_WGSL, SSR_MIRROR);
		if (!text.includes(SSR_WGSL) || !text.includes(SSR_MIRROR))
			throw new Error("the mirror's read is not in the place's shader");
	}
	if (shade) {
		const shaded = text
			.replace(
				U_END,
				`\tmats: array<vec4f, ${MATERIALS.length * 3}>,\n\tcloudShade: array<vec4f, ${CLOUD_SHADE_BLOCK / 4}>,\n};`,
			)
			.replace(SUN_OF_PARTS, "if (ndl > 0.0) { sunK = sunAt(i, sunN) * cloudShadeAt(i.world); }")
			.replace(
				SUN_OF_IMAGES,
				"if (ndl > 0.0) { sunK = sunSees(i.world, n) * cloudShadeAt(i.world); }",
			);
		if (
			shaded.split("cloudShadeAt(i.world)").length !== 3 ||
			!shaded.includes(`cloudShade: array<vec4f, ${CLOUD_SHADE_BLOCK / 4}>`)
		)
			throw new Error("the sun's share is not in the place's shader as the clouds' shadows expect");
		text = shaded + CLOUD_SHADE_WGSL;
	}
	// A WeatherEffect's surfaces, wet or under snow: weather.ts's weatherShader.
	if (weather) text = weatherShader(text, U_END, SHADE_END, shade, COVER_LAYER);
	return (half ? HALF.on : HALF.off) + text;
}

/** An image's texture and the group it is drawn with; `astc` once compressed (see compressImage). */
interface ImageHeld {
	texture: GPUTexture;
	group: GPUBindGroup;
	astc: boolean;
}

/** What a frame is to upscaling: the first since a move, the history full, beams or particles moving. */
interface UpStep {
	fresh: boolean;
	settled: boolean;
	moving: boolean;
}

// WebGPU's flags, as the spec numbers them: TypeScript's DOM types have the
// interfaces but not these namespaces.
const BUFFER = {
	MAP_READ: 0x1,
	COPY_SRC: 0x4,
	COPY_DST: 0x8,
	INDEX: 0x10,
	VERTEX: 0x20,
	UNIFORM: 0x40,
	STORAGE: 0x80,
	QUERY_RESOLVE: 0x200,
} as const;
const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2, COMPUTE: 0x4 } as const;
const TEXTURE = {
	COPY_SRC: 0x1,
	COPY_DST: 0x2,
	TEXTURE_BINDING: 0x4,
	STORAGE_BINDING: 0x8,
	RENDER_ATTACHMENT: 0x10,
} as const;
const MAP_READ = 0x1;

/** The box round every light's reach (lightBounds'). Null with none. */
function lightReach(bounds: Float32Array | null): { min: number[]; max: number[] } | null {
	if (!bounds) return null;
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (let k = 0; k < bounds.length / LIGHT_BOUNDS_STRIDE; k++) {
		for (let a = 0; a < 3; a++) {
			const mid = bounds[k * LIGHT_BOUNDS_STRIDE + a];
			const reach = boundsExtent(bounds, k, a);
			min[a] = Math.min(min[a], mid - reach);
			max[a] = Math.max(max[a], mid + reach);
		}
	}
	return { min, max };
}

/** A run of instances `first` to `first + count` onto `runs`, joined to the last where they meet: as visibleRuns builds them. */
function addRun(runs: number[], first: number, count: number): void {
	const n = runs.length;
	if (n > 0 && runs[n - 2] + runs[n - 1] === first) runs[n - 1] += count;
	else runs.push(first, count);
}

/** Whether `box` holds the box `min` to `max` whole. */
function boxHolds(
	box: { min: readonly number[]; max: readonly number[] },
	min: readonly number[],
	max: readonly number[],
): boolean {
	return (
		min[0] >= box.min[0] &&
		min[1] >= box.min[1] &&
		min[2] >= box.min[2] &&
		max[0] <= box.max[0] &&
		max[1] <= box.max[1] &&
		max[2] <= box.max[2]
	);
}

/** A chunk cull draws this frame: see testChunks. */
export const CHUNK_SHOWN = 1;
/** A chunk left out only for lying out of view, which a joined run may draw over: see joinRuns. */
export const CHUNK_OUT_OF_VIEW = 2;

/** Chunks a box is kept round in testChunks, next to each other in their list. */
export const CHUNK_GROUP = 8;

/**
 * A chunk list's boxes, six numbers a chunk (its min, then its max), and its
 * groups' of CHUNK_GROUP: a group's NaN where one of its chunks' boxes is not
 * finite, so it is never tested whole. Found once for a list, which is never
 * changed once made (chunkRows).
 */
const boxesKept = new WeakMap<readonly Chunk[], { box: Float64Array; group: Float64Array }>();

function chunkBoxes(chunks: readonly Chunk[]): { box: Float64Array; group: Float64Array } {
	const kept = boxesKept.get(chunks);
	if (kept) return kept;
	const box = new Float64Array(chunks.length * 6);
	const group = new Float64Array(Math.ceil(chunks.length / CHUNK_GROUP) * 6);
	for (let g = 0; g * CHUNK_GROUP < chunks.length; g++) {
		const lo = [Infinity, Infinity, Infinity];
		const hi = [-Infinity, -Infinity, -Infinity];
		let finite = true;
		const end = Math.min(chunks.length, (g + 1) * CHUNK_GROUP);
		for (let i = g * CHUNK_GROUP; i < end; i++) {
			const { min, max } = chunks[i];
			for (let a = 0; a < 3; a++) {
				box[i * 6 + a] = min[a];
				box[i * 6 + 3 + a] = max[a];
				if (!Number.isFinite(min[a]) || !Number.isFinite(max[a])) finite = false;
				// Both ends each way, so a box given the wrong way round is inside it too.
				lo[a] = Math.min(lo[a], min[a], max[a]);
				hi[a] = Math.max(hi[a], min[a], max[a]);
			}
		}
		group.set(finite ? [...lo, ...hi] : [Number.NaN, 0, 0, 0, 0, 0], g * 6);
	}
	const made = { box, group };
	boxesKept.set(chunks, made);
	return made;
}

/**
 * Each of `chunks` tested once, into `out`: CHUNK_SHOWN where within the
 * render `distance` (null, none), in view of `planes` (null, frustum culling
 * off) and not hidden by `depth` (null, not tested); CHUNK_OUT_OF_VIEW where
 * within the distance but out of view; 0 otherwise. The tests cull made
 * through a closure for each chunk, with a chunk out of view tested twice
 * where runs are joined, were most of its time (Dec 2026).
 *
 * The answers are boxInView's, boxBeyond's and boxHidden's exactly. Each
 * group of CHUNK_GROUP chunks is tested against the planes first: a group
 * wholly outside one plane has every chunk out of view, and one wholly
 * inside all four every chunk in view. Its box being the least and the
 * most of its chunks' own numbers, and a product or a sum in floating point
 * never smaller for a larger operand, a chunk's plane test in the same order
 * of operations is never past its group's either way. Chunks in a group
 * across a plane are tested one by one, by boxInView's sums in its order.
 * tests/lightcull.test.ts holds each answer to those functions'.
 */
export function testChunks(
	chunks: readonly Chunk[],
	out: Uint8Array,
	eye: readonly number[],
	distance: number | null,
	planes: Float32Array | null,
	depth: DepthImage | null,
): void {
	const n = chunks.length;
	if (!planes) {
		for (let i = 0; i < n; i++) {
			const { min, max } = chunks[i];
			if (distance !== null && boxBeyond(eye, min, max, distance)) out[i] = 0;
			else out[i] = depth && boxHidden(depth, min, max) ? 0 : CHUNK_SHOWN;
		}
		return;
	}
	const { box, group } = chunkBoxes(chunks);
	// Each plane's numbers, and which of a box's corners lies furthest along
	// its normal (boxInView's): +3 for the max, else the min.
	const a0 = planes[0];
	const b0 = planes[1];
	const c0 = planes[2];
	const w0 = planes[3];
	const a1 = planes[4];
	const b1 = planes[5];
	const c1 = planes[6];
	const w1 = planes[7];
	const a2 = planes[8];
	const b2 = planes[9];
	const c2 = planes[10];
	const w2 = planes[11];
	const a3 = planes[12];
	const b3 = planes[13];
	const c3 = planes[14];
	const w3 = planes[15];
	const xa0 = a0 >= 0 ? 3 : 0;
	const ya0 = b0 >= 0 ? 4 : 1;
	const za0 = c0 >= 0 ? 5 : 2;
	const xa1 = a1 >= 0 ? 3 : 0;
	const ya1 = b1 >= 0 ? 4 : 1;
	const za1 = c1 >= 0 ? 5 : 2;
	const xa2 = a2 >= 0 ? 3 : 0;
	const ya2 = b2 >= 0 ? 4 : 1;
	const za2 = c2 >= 0 ? 5 : 2;
	const xa3 = a3 >= 0 ? 3 : 0;
	const ya3 = b3 >= 0 ? 4 : 1;
	const za3 = c3 >= 0 ? 5 : 2;
	// With no render distance and no occlusion (an iPad's, Occlusion culling
	// being off on Apple's GPUs), a group decided whole is filled whole.
	const plain = distance === null && depth === null;
	for (let g = 0, start = 0; start < n; g++, start += CHUNK_GROUP) {
		const end = start + CHUNK_GROUP < n ? start + CHUNK_GROUP : n;
		// 1: every chunk out of view; 2: every chunk in view; 0: each tested.
		// boxInView's sums at the group's corner furthest along each normal
		// (xa, ya, za); then at the nearest, the other of each pair (3 - xa
		// and so on, the max being the min's +3). A NaN passes a plane, as in
		// boxInView, so decides nothing here: its group's chunks are tested.
		let whole = 0;
		const o = g * 6;
		if (!Number.isNaN(group[o])) {
			const f0 = a0 * group[o + xa0] + b0 * group[o + ya0] + c0 * group[o + za0] + w0;
			const f1 = a1 * group[o + xa1] + b1 * group[o + ya1] + c1 * group[o + za1] + w1;
			const f2 = a2 * group[o + xa2] + b2 * group[o + ya2] + c2 * group[o + za2] + w2;
			const f3 = a3 * group[o + xa3] + b3 * group[o + ya3] + c3 * group[o + za3] + w3;
			if (f0 < 0 || f1 < 0 || f2 < 0 || f3 < 0) whole = 1;
			else if (
				a0 * group[o + 3 - xa0] + b0 * group[o + 5 - ya0] + c0 * group[o + 7 - za0] + w0 >= 0 &&
				a1 * group[o + 3 - xa1] + b1 * group[o + 5 - ya1] + c1 * group[o + 7 - za1] + w1 >= 0 &&
				a2 * group[o + 3 - xa2] + b2 * group[o + 5 - ya2] + c2 * group[o + 7 - za2] + w2 >= 0 &&
				a3 * group[o + 3 - xa3] + b3 * group[o + 5 - ya3] + c3 * group[o + 7 - za3] + w3 >= 0
			)
				whole = 2;
		}
		if (plain && whole !== 0) {
			const flag = whole === 1 ? CHUNK_OUT_OF_VIEW : CHUNK_SHOWN;
			for (let i = start; i < end; i++) out[i] = flag;
			continue;
		}
		for (let i = start; i < end; i++) {
			let inView = whole === 2;
			if (whole === 0) {
				// boxInView, its four sums each in its order.
				const p = i * 6;
				const d0 = a0 * box[p + xa0] + b0 * box[p + ya0] + c0 * box[p + za0] + w0;
				const d1 = a1 * box[p + xa1] + b1 * box[p + ya1] + c1 * box[p + za1] + w1;
				const d2 = a2 * box[p + xa2] + b2 * box[p + ya2] + c2 * box[p + za2] + w2;
				const d3 = a3 * box[p + xa3] + b3 * box[p + ya3] + c3 * box[p + za3] + w3;
				inView = !(d0 < 0 || d1 < 0 || d2 < 0 || d3 < 0);
			}
			if (plain) {
				out[i] = inView ? CHUNK_SHOWN : CHUNK_OUT_OF_VIEW;
				continue;
			}
			const c = chunks[i];
			if (distance !== null && boxBeyond(eye, c.min, c.max, distance)) out[i] = 0;
			else if (!inView) out[i] = CHUNK_OUT_OF_VIEW;
			else out[i] = depth && boxHidden(depth, c.min, c.max) ? 0 : CHUNK_SHOWN;
		}
	}
}

/**
 * The run `first` to `first + count` onto `runs`, joined to its last across
 * a gap of WEBGL2_RUN_GAP parts or fewer where the list's last chunk was
 * taken at `after` and nothing that breaks a join lies past it (`brk`).
 */
function joinRun(runs: number[], after: number, brk: number, first: number, count: number): void {
	const n = runs.length;
	if (after >= 0 && brk <= after && first - (runs[n - 2] + runs[n - 1]) <= WEBGL2_RUN_GAP)
		runs[n - 1] = first + count - runs[n - 2];
	else addRun(runs, first, count);
}

/** The runs of `chunks` marked CHUNK_SHOWN in `flags`, neighbours joined: visibleRuns' with no gap. */
function shownRuns(chunks: readonly Chunk[], flags: Uint8Array): number[] {
	const runs: number[] = [];
	for (let i = 0; i < chunks.length; i++) {
		if ((flags[i] & CHUNK_SHOWN) === 0) continue;
		const chunk = chunks[i];
		const n = runs.length;
		const end = n > 0 ? runs[n - 2] + runs[n - 1] : -Infinity;
		if (n > 0 && chunk.first - end <= 0) runs[n - 1] = chunk.first + chunk.count - runs[n - 2];
		else runs.push(chunk.first, chunk.count);
	}
	return runs;
}

/** The switches' bits a part no light reaches is drawn without: see darkFor. */
const DARK_BITS =
	FEATURE_BIT.pointLights |
	FEATURE_BIT.spotLights |
	FEATURE_BIT.surfaceLights |
	FEATURE_BIT.lightHighlights |
	FEATURE_BIT.halfLamps;
/** The bits whose shares the half-size pass draws (drawLamps), and the only ones that read its targets. */
const HALF_PASS_BITS = FEATURE_BIT.halfLamps | FEATURE_BIT.halfSky | FEATURE_BIT.halfSun;
/** A draw's runs where a group has none of it this frame: never added to. */
const NO_RUNS: number[] = [];
/** Light-against-chunk tests a frame at most, finding which parts a light reaches: see chunksLit. */
const LIT_TESTS_A_FRAME = 400_000;
/** How long the lights must be still before a part is told dark: not through a drag. */
const LIGHTS_SETTLE_MS = 400;

/** The near maps' opening four texels a fragment: see WebGpuView.makePackedOpen. */
interface PackedOpen {
	acrossFar: GPURenderPipeline;
	downFar: GPURenderPipeline;
	acrossNear: GPURenderPipeline;
	downNear: GPURenderPipeline;
	unpack: GPURenderPipeline;
	/** The map a quarter as wide, four texels a texel: the passes go from one to the other. */
	a: GPUTexture;
	b: GPUTexture;
	/** The first pass, from each near layer (either set's). */
	first: GPUBindGroup[];
	fromA: GPUBindGroup;
	fromB: GPUBindGroup;
}

/**
 * The near maps' opening a texel a fragment, or by compute: two r32float
 * maps the size of a near map, 8 MiB, and the groups reading them. Apple's
 * GPUs open by the packed passes (PackedOpen), which never need them.
 */
interface SkyScratch {
	maps: [GPUTexture, GPUTexture];
	/** Pass 1 a near layer: its own depth into map 0. */
	first: GPUBindGroup[];
	/** Passes 2, 3 and 4: map 0 into 1, 1 into 0, 0 into the layer. */
	rest: [GPUBindGroup, GPUBindGroup, GPUBindGroup];
	/** Map 1 into the layer as it is: the compute version's last step. */
	copy: GPUBindGroup;
}

interface SolidPair {
	solid: GPURenderPipeline;
	solidWrite: GPURenderPipeline;
}

/** The page's GPU device and what its adapter offers: see gpuForPage. */
interface PageGpu {
	device: GPUDevice;
	/** The adapter's words for itself; Safari's are all "apple". */
	name: string;
	timed: boolean;
	half: boolean;
	/** Whether the device reads ASTC textures (texture-compression-astc): Apple's GPUs. */
	astc: boolean;
	/** Whether the device draws into rg11b10ufloat (rg11b10ufloat-renderable): see hdrTargetFormat. */
	rg11b10: boolean;
}

let pageGpu: Promise<PageGpu> | null = null;

/**
 * One GPU device for the page, kept while views come and go. A profile builds
 * the view again about ten times, and each asked Safari for a device of its
 * own: an A12X iPad Pro's page was closed every time while the sixth to
 * eighth was being made (1 Dec 2026), each destroyed one let go of though it
 * was. Every feature the adapter has is asked for, so any view can use
 * timestamps or half floats on it. Lost, the next view asks for another.
 */
function gpuForPage(): Promise<PageGpu> {
	if (pageGpu) return pageGpu;
	const asked = (async (): Promise<PageGpu> => {
		const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
		if (!adapter) throw new Error("no WebGPU adapter");
		const info = (
			adapter as { info?: { vendor?: string; architecture?: string; description?: string } }
		).info;
		const name =
			[...new Set([info?.vendor, info?.architecture, info?.description].filter((s) => !!s))].join(
				" ",
			) || "Not given";
		const timed = adapter.features.has("timestamp-query");
		const half = adapter.features.has("shader-f16");
		const astc = adapter.features.has("texture-compression-astc");
		const rg11b10 = adapter.features.has("rg11b10ufloat-renderable");
		const features: GPUFeatureName[] = [];
		if (timed) features.push("timestamp-query");
		if (half) features.push("shader-f16");
		if (astc) features.push("texture-compression-astc");
		if (rg11b10) features.push("rg11b10ufloat-renderable");
		const device = await adapter.requestDevice(
			features.length > 0 ? { requiredFeatures: features } : undefined,
		);
		void device.lost.then(() => {
			if (pageGpu === asked) pageGpu = null;
			// What the next view is told, as this one's may be what lost it.
			dropPaintTests("the GPU was lost");
		});
		return { device, name, timed, half, astc, rg11b10 };
	})();
	pageGpu = asked;
	asked.catch(() => {
		if (pageGpu === asked) pageGpu = null;
	});
	return asked;
}

/**
 * How much farther the glow's copy of the place's depth is put, as a share
 * of the distance: a glowing part drawn again at its own depth passes against
 * itself, and fails against anything nearer. Kept small: a Neon hex sits
 * 0.029 studs under the cap over it, and at 0.004, and at half size, its
 * glow showed through the cap.
 */
const GLOW_DEPTH_BACK = 0.00001;
/**
 * GLOW_DEPTH_BACK in a 32-bit float depth's constant bias steps (one step
 * 2^-23 of the depth's power of two, about 1.2e-7 of it): the full path's
 * glow (glowOnDepth) given the same room as the lean path's.
 */
const GLOW_BIAS = Math.round(GLOW_DEPTH_BACK * 2 ** 23);

/**
 * The format of a light target that keeps no alpha and holds no value below
 * 0: rgba16float, or with `compact` rg11b10ufloat, half the bytes held,
 * written and read. The test switch hdr32Test, where the device can draw
 * into it (PageGpu.rg11b10). Its 6-bit mantissas (5 in blue) are about 0.8%
 * (1.6%) apart, under one step of the frame's 8 bits once in display values.
 *
 * Of the rgba16float targets only the glow's blur (sizeGlow) qualifies: its
 * alpha is carried but never read (fsDown, fsBlur, glowAt), its values are
 * the 8-bit source's blurred, 0 to 1. The others keep alpha with meaning (the
 * lamp targets' depth and sky, the reflection cube's and the effects layer's
 * cover, the depth of field's blur and share, the upscale history's weight),
 * or average 8-bit display values over many frames (TAA's history), finer
 * than rg11b10's steps near white.
 */
export function hdrTargetFormat(compact: boolean): GPUTextureFormat {
	return compact ? "rg11b10ufloat" : "rgba16float";
}

/** Neon's glow fades out between these distances from the eye, in studs: see glowSource. */
const GLOW_NEAR = 250;
const GLOW_FAR = 400;
/**
 * The sky block's halves (see skyBlock, nearSkyInto): the far and sun maps'
 * views and their scale; the near maps' views, scale and centre. Each
 * written alone where only its maps were drawn.
 */
function writeFarHalf(q: GPUQueue, buffer: GPUBuffer, block: Float32Array): void {
	q.writeBuffer(buffer, 0, block, 0, SKY_NEAR_LAYER * 16);
	q.writeBuffer(buffer, 16 * SKY_LAYERS * 4, block, 16 * SKY_LAYERS, 4);
}
function writeNearHalf(q: GPUQueue, buffer: GPUBuffer, block: Float32Array): void {
	q.writeBuffer(buffer, SKY_NEAR_LAYER * 16 * 4, block, SKY_NEAR_LAYER * 16, SKY_VIEWS * 16);
	q.writeBuffer(buffer, (16 * SKY_LAYERS + 4) * 4, block, 16 * SKY_LAYERS + 4, 8);
}

/** Whether two far sky map centres are the same: both the whole place (null), or the same point. */
function sameCentre(a: readonly number[] | null, b: readonly number[] | null): boolean {
	return a === b || (!!a && !!b && a.every((v, i) => v === b[i]));
}

/**
 * Whether far sky maps boxed round `far` (null, the whole place's) reach the
 * lighting cells' box round `near` before they ease to the open sky.
 */
function farCovers(far: readonly number[] | null, near: readonly number[]): boolean {
	if (!far) return true;
	const side = SKY_FAR_BOX * SKY_FAR_EASE - (SKY_CELLS[0] * SKY_CELL) / 2;
	const tall = SKY_FAR_TALL * SKY_FAR_EASE - (SKY_CELLS[1] * SKY_CELL) / 2;
	return (
		Math.abs(near[0] - far[0]) <= side &&
		Math.abs(near[2] - far[2]) <= side &&
		Math.abs(near[1] - far[1]) <= tall
	);
}

/** Whether two matrices are the same, element for element. */
function sameMatrix(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
	for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
	return true;
}

/** The world's origin, for what needs a point and no particular one. */
const ORIGIN: readonly number[] = [0, 0, 0];
/**
 * On the reflection grid, how long the camera stays in a cell before its cube
 * is drawn: the cube read until then is the last cell's (see drawReflections).
 */
const REFL_DWELL_MS = 250;

/**
 * The place's depth copied into the glow's own, pixel for pixel (under MSAA,
 * the average of a pixel's samples), pushed back by GLOW_DEPTH_BACK. Reverse
 * depth, near/w: a share farther is that share less.
 */
function glowDepthWgsl(multisampled: boolean): string {
	return `
@group(0) @binding(0) var placeDepth: ${multisampled ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
struct CopyParams { k: vec4f };
@group(0) @binding(1) var<uniform> cp: CopyParams;
@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
// A colour too, though none is kept (the pipeline's writeMask is 0): Safari
// may refuse a target with no output to go to it.
struct Copied { @builtin(frag_depth) depth: f32, @location(0) colour: vec4f };
@fragment fn fsCopy(@builtin(position) at: vec4f) -> Copied {
	let most = vec2i(textureDimensions(placeDepth)) - vec2i(1);
	let px = min(vec2i(floor(at.xy * cp.k.xy)), most);
${
	multisampled
		? `	// The samples' average: on a flat surface, its depth at the pixel's middle.
	let n = textureNumSamples(placeDepth);
	var d = 0.0;
	for (var s = 0u; s < n; s++) { d += textureLoad(placeDepth, px, i32(s)); }
	d /= f32(n);`
		: "	let d = textureLoad(placeDepth, px, 0);"
}
	return Copied(d / (1.0 + cp.k.z), vec4f(0.0));
}
`;
}

/** Where the kept frame has nothing drawn, its distance: past any a half float's steps tell apart. */
const SSR_FAR = 60000;

/**
 * An SSREffect's kept frame (ssr.ts): the frame the place was drawn into,
 * made small, with each pixel's distance from the eye in its alpha, then
 * each smaller level from the one above. The frame holds what the screen
 * shows, after the display's curve; a reflection is mixed into a surface's
 * light before that curve, so the curve is undone here (shownBack), and a
 * mirror shows what it reflects as the screen shows it. The brightest the
 * curve can give is held under its limit: undone, pure white is a light no
 * number says, and just under it one about twelve times mid white. A colour
 * the curve never gives, as Neon's, which is drawn past it, comes back with
 * a channel under 0, and is kept so: put through the curve again it is
 * the colour it was, where held at 0 it came out near white.
 * Depth 0, nothing drawn: SSR_FAR, which no ray goes behind.
 */
function ssrSeenWgsl(multisampled: boolean): string {
	return `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var srcSampler: sampler;
@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
// A level from the one above: a texel's four, averaged by the sampler halfway between them.
// Its alpha is not their average but the nearest distance among them and
// the ring of texels round them, four across each way: so a texel of level
// L holds the nearest of everything within 2^L - 1 of the first level's
// texels it covers, to every side, and one read of it says how near
// anything is to a run of a ray's samples (ssrSees). The ring is what lets
// one texel answer for samples either side of its border, and takes in the
// last row or column of a level of an odd size, which no texel below
// covers. SSR_FAR's "nothing drawn" is the farthest there is, so the sky
// only stays far where nothing nearer is beside it.
// Four gathers, each a square of four texels read at their shared corner:
// 2x-1 to 2x+2 across for the level's texel x, held at the edges.
@fragment fn fsHalve(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let dims = vec2f(textureDimensions(src));
	let light = textureSampleLevel(src, srcSampler, at.xy / max(floor(dims * 0.5), vec2f(1.0)), 0.0).rgb;
	let corner = floor(at.xy) * 2.0;
	let a = textureGather(3, src, srcSampler, corner / dims);
	let b = textureGather(3, src, srcSampler, (corner + vec2f(2.0, 0.0)) / dims);
	let c = textureGather(3, src, srcSampler, (corner + vec2f(0.0, 2.0)) / dims);
	let d = textureGather(3, src, srcSampler, (corner + vec2f(2.0, 2.0)) / dims);
	let m = min(min(a, b), min(c, d));
	return vec4f(light, min(min(m.x, m.y), min(m.z, m.w)));
}
@group(0) @binding(2) var placeDepth: ${multisampled ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
// inv: the frame's view-projection, inverted. eye: the eye, and in w the
// exposure the display's curve was drawn with. size: this target's.
struct KeepU { inv: mat4x4f, eye: vec4f, size: vec4f };
@group(0) @binding(3) var<uniform> ku: KeepU;
fn shownBack(shown: vec3f) -> vec3f {
	let y = clamp(pow(shown, vec3f(2.2)), vec3f(0.0), vec3f(0.98));
	let p = vec3f(1.0) - 0.983729 * y;
	let q = vec3f(0.0245786) - 0.4329510 * y;
	let r = vec3f(0.000090537) + 0.238081 * y;
	let v = (sqrt(q * q + 4.0 * p * r) - q) / (2.0 * p);
	return v / max(ku.eye.w, 1e-4);
}
@fragment fn fsKeep(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let uv = at.xy / ku.size.xy;
	let shown = textureSampleLevel(src, srcSampler, uv, 0.0).rgb;
	let full = vec2f(textureDimensions(placeDepth));
	let px = min(vec2i(uv * full), vec2i(full) - vec2i(1));
	let depth = textureLoad(placeDepth, px, 0);
	var away = ${SSR_FAR}.0;
	if (depth > 0.0) {
		let mid = (vec2f(px) + vec2f(0.5)) / full;
		let w = ku.inv * vec4f(mid.x * 2.0 - 1.0, 1.0 - mid.y * 2.0, depth, 1.0);
		away = min(distance(w.xyz / w.w, ku.eye.xyz), ${SSR_FAR}.0);
	}
	return vec4f(shownBack(shown), away);
}
`;
}

/**
 * A DepthOfFieldEffect, at half the view's size: the frame made small with
 * each pixel's blur from its depth (fsDofDown), then blurred by it
 * (fsDofBlur); the composite lays it over the frame (fsComposite). Its
 * uniform is dofBlock's. The curve, its size and the slight blurs' sharp
 * edge with a soft foot were fitted to Studio's screen captures (see
 * DOF_SIGMA); the order to its glow too: an in-focus Neon keeps its glow
 * whole over a blurred background.
 */
function dofWgsl(multisampled: boolean): string {
	return `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var placeDepth: ${multisampled ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@group(0) @binding(2) var<uniform> dof: array<vec4f, 3>;
@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
// A pixel's blur from its depth, a Gaussian's sigma in the view's pixels:
// far positive, near negative. Reverse depth: 1 at the camera's near plane,
// 0 at its far one, where the sky is, and the sky is as far as can be.
fn blurAt(d: f32) -> f32 {
	let near = dof[1].x;
	let far = dof[1].y;
	let z = near * far / max(d * (far - near) + near, 1e-6);
	let u = select(clamp(1.0 - dof[0].x / z, 0.0, 1.0), 1.0, d <= 0.0);
	let n = select(0.0, dof[0].y / z - 1.0, dof[0].y > 0.0);
	let t = clamp((n - 0.15) / 0.55, 0.0, 1.0);
	return dof[0].z * u * sqrt(u) - dof[0].w * t * t * (3.0 - 2.0 * t);
}
// How much of the blurred picture a pixel takes: all of it from DOF_PART up.
fn partOf(s: f32) -> f32 {
	let k = abs(s) / dof[2].x;
	return min(k * k, 1.0);
}
// Light from display values: the blur is of light, as Studio's edges fall,
// their middles leaning to the dark side.
fn lit(c: vec3f) -> vec3f { return pow(max(c, vec3f(0.0)), vec3f(2.2)); }
// A pixel's depth: its first sample, where the view keeps several.
fn depthOf(p: vec2i) -> f32 { return textureLoad(placeDepth, p, 0); }

struct Down { @location(0) colour: vec4f, @location(1) parts: vec4f };
// Four of the frame's pixels into one: the farthest one's blur, and the
// colour of those blurred as it is, so a sharp part in front is left out of
// what is blurred behind it, and no halo of it spreads there. And each of
// the four's own share of the blur, for the composite, pixel by pixel: a
// sharp part's edge stays sharp, and the blurred background runs up to it.
@fragment fn fsDofDown(@builtin(position) at: vec4f) -> Down {
	let most = vec2i(textureDimensions(src)) - vec2i(1);
	let q = vec2i(floor(at.xy)) * 2;
	let p0 = min(q, most);
	let p1 = min(q + vec2i(1, 0), most);
	let p2 = min(q + vec2i(0, 1), most);
	let p3 = min(q + vec2i(1, 1), most);
	let d = vec4f(depthOf(p0), depthOf(p1), depthOf(p2), depthOf(p3));
	let s = vec4f(blurAt(d.x), blurAt(d.y), blurAt(d.z), blurAt(d.w));
	let farthest = min(min(d.x, d.y), min(d.z, d.w));
	let sf = select(select(select(s.w, s.z, d.z == farthest), s.y, d.y == farthest), s.x, d.x == farthest);
	let k = vec4f(1.0) - smoothstep(vec4f(0.5), vec4f(1.5), abs(s - vec4f(sf)));
	let c = lit(textureLoad(src, p0, 0).rgb) * k.x
		+ lit(textureLoad(src, p1, 0).rgb) * k.y
		+ lit(textureLoad(src, p2, 0).rgb) * k.z
		+ lit(textureLoad(src, p3, 0).rgb) * k.w;
	let parts = vec4f(partOf(s.x), partOf(s.y), partOf(s.z), partOf(s.w));
	return Down(vec4f(c / max(dot(k, vec4f(1.0)), 1e-4), sf), parts);
}

// The small frame blurred, each pixel by its own blur, from taps in a disc
// round it (a sunflower's spiral), each weighed as a Gaussian. Far: a tap
// counts only where its own blur reaches the pixel, so a sharp part beside
// a blurred background is left out of it, and one farther than the pixel
// reaches no further than twice the pixel's blur, so the far does not
// spread over the near. Near: what is round a part blurred nearer than the
// focus blurs with it, sharp or not, by its blur less as it is farther off,
// as Studio's captures show both sides of its edge alike. Alpha: the near
// blur's share, which the composite takes where it is more than the pixel's own.
@fragment fn fsDofBlur(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let most = vec2i(textureDimensions(src)) - vec2i(1);
	let q = vec2i(floor(at.xy));
	let centre = textureLoad(src, q, 0);
	// Each tap the texel it falls in, not a mix of the four round it: a mix
	// of a sharp part and the blurred background behind it would count as
	// half blurred, and spread the part's colour over the background.
	// In this target's texels, half the view's pixels.
	let sp = centre.a * 0.5;
	let nearOn = dof[2].y > 0.0;
	// A sharp texel: the composite reads it between its neighbours' pixels
	// too, so it holds a blurred neighbour's colour where it has one, and no
	// sharp part in front bleeds into the blurred background round it.
	if (abs(sp) < 0.25 && !nearOn) {
		var fill = vec3f(0.0);
		var filled = 0.0;
		for (var j = 0; j < 4; j++) {
			let o = select(vec2i(0, j * 2 - 5), vec2i(j * 2 - 1, 0), j < 2);
			let t = textureLoad(src, clamp(q + o, vec2i(0), most), 0);
			let blurred = select(0.0, 1.0, abs(t.a) >= 0.5);
			fill += t.rgb * blurred;
			filled += blurred;
		}
		return vec4f(select(centre.rgb, fill / max(filled, 1.0), filled > 0.0), 0.0);
	}
	// The golden angle's turn.
	let turn = vec2f(-0.7373688, 0.6754903);
	// The widest near blur round the pixel, less by how far off it is.
	var sn = max(-sp, 0.0);
	if (nearOn) {
		let search = 2.5 * dof[2].y;
		let count = clamp(ceil(search * 3.5), 8.0, 28.0);
		var dir = vec2f(1.0, 0.0);
		for (var i = 0.0; i < count; i += 1.0) {
			let r = search * sqrt((i + 0.5) / count);
			let a = textureLoad(src, clamp(vec2i(floor(at.xy + dir * r)), vec2i(0), most), 0).a * 0.5;
			dir = vec2f(dir.x * turn.x - dir.y * turn.y, dir.x * turn.y + dir.y * turn.x);
			sn = max(sn, -a - r / 2.5);
		}
	}
	let byNear = sn > max(sp, 0.0);
	let wide = max(max(sp, 0.0), sn);
	// The near blur's share, for the composite (DOF_PART).
	let w = partOf(2.0 * sn);
	if (wide < 0.25) { return vec4f(centre.rgb, w); }
	// No narrower than half a texel: with the texels' own spread, about the
	// blur the composite takes this for (DOF_PART).
	let own = max(wide, 0.5);
	let reach = 2.5 * own;
	let n = clamp(ceil(reach * 3.5), 8.0, 28.0);
	let k = -0.5 / (own * own);
	var sum = centre.rgb;
	var total = 1.0;
	var dir = vec2f(1.0, 0.0);
	for (var i = 0.0; i < n; i += 1.0) {
		let r = reach * sqrt((i + 0.5) / n);
		let s = textureLoad(src, clamp(vec2i(floor(at.xy + dir * r)), vec2i(0), most), 0);
		dir = vec2f(dir.x * turn.x - dir.y * turn.y, dir.x * turn.y + dir.y * turn.x);
		let ss = s.a * 0.5;
		var spread = abs(ss);
		if (ss > sp) { spread = min(spread, 2.0 * abs(sp)); }
		let reaches = select(clamp(2.5 * spread - r + 0.5, 0.0, 1.0), 1.0, byNear);
		let g = exp(k * r * r) * reaches;
		sum += s.rgb * g;
		total += g;
	}
	return vec4f(sum / total, w);
}
`;
}

/**
 * The glow round what gives light of its own: blurred one way and then the
 * other at half the view's size, then added over the finished frame.
 */
const POST = /* wgsl */ `
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
// One step along the blur, in the source's own units, and how strong the glow is.
@group(0) @binding(2) var<uniform> p: vec4f;
// The finished frame, for the glow to be added to.
@group(0) @binding(3) var frame: texture_2d<f32>;
// A ColorCorrectionEffect: brightness, contrast, saturation, on; then the tint;
// then the rectangle the glow can be in, in the frame's pixels (x0, y0, x1, y1;
// see glowRect.ts), none where the frame lays no glow.
@group(0) @binding(4) var<uniform> grade: array<vec4f, 3>;
// The glow's wide blur; tex holds its narrow one: see GLOW_NARROW and GLOW_WIDE.
@group(0) @binding(5) var wide: texture_2d<f32>;
// A DepthOfFieldEffect's blurred frame and each pixel's share of it (see
// dofWgsl), and whether it is laid (x).
@group(1) @binding(0) var dofBlurred: texture_2d<f32>;
@group(1) @binding(1) var<uniform> dofOn: vec4f;
@group(1) @binding(2) var dofParts: texture_2d<f32>;
struct Out { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> Out {
	let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
	var o: Out;
	o.clip = vec4f(xy, 0.0, 1.0);
	o.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
	return o;
}
// The glow's source, drawn at the view's size, averaged down to half: one
// sample between four texels weighs them evenly. Down to a quarter
// (glowCoarse), four such samples, one in each corner of the sixteen: one
// alone weighed the middle four and none of the rest, so a thin Neon line
// glowed or went dark as it crossed the blocks (glow review item 6). Its
// alpha is how much of each pixel a Decal or Texture covers, carried along
// for the composite.
@fragment fn fsDown(i: Out) -> @location(0) vec4f {
	let size = vec2f(textureDimensions(tex));
	let texel = 1.0 / size;
	// The source's texels across one of these pixels.
	if (abs(dpdx(i.uv.x)) * size.x < 3.0) { return textureSampleLevel(tex, samp, i.uv, 0.0); }
	return 0.25 * (textureSampleLevel(tex, samp, i.uv + vec2f(-texel.x, -texel.y), 0.0)
		+ textureSampleLevel(tex, samp, i.uv + vec2f(texel.x, -texel.y), 0.0)
		+ textureSampleLevel(tex, samp, i.uv + vec2f(-texel.x, texel.y), 0.0)
		+ textureSampleLevel(tex, samp, i.uv + texel, 0.0));
}
// A Gaussian \`p.w\` texels wide along \`p.xy\`, one texel, out to three times
// that, at every texel: a fetch between two texels weighs both, so each pair
// costs one. Taps further apart than a texel left ripples round a thin source.
// Each tap's weight from the one before (g(k + 1) = g(k) e^-(2k + 1)/2s²),
// three exp() a pixel rather than two a pair of taps (glow review item 4);
// the centre read once, its alpha (what images cover) carried unblurred.
@fragment fn fsBlur(i: Out) -> @location(0) vec4f {
	let s = max(p.w, 0.5);
	let i2 = 1.0 / (2.0 * s * s);
	let r = exp(-2.0 * i2);
	var g = exp(-i2);
	var step = exp(-3.0 * i2);
	let centre = textureSampleLevel(tex, samp, i.uv, 0.0);
	var c = centre.rgb;
	var total = 1.0;
	for (var k = 1.0; k <= 3.0 * s; k += 2.0) {
		let a = g;
		let b = g * step;
		let next = step * r;
		g = b * next;
		step = next * r;
		let o = p.xy * ((k * a + (k + 1.0) * b) / (a + b));
		c = c + (textureSampleLevel(tex, samp, i.uv + o, 0.0).rgb + textureSampleLevel(tex, samp, i.uv - o, 0.0).rgb) * (a + b);
		total = total + 2.0 * (a + b);
	}
	return vec4f(c / total, centre.a);
}
// The heatmaps' colours, from the share each pixel holds in red: see renderViews.ts.
${HEAT_WGSL}
${OVERDRAW_WGSL}
// Neon's glow in display values, laid over the picture as a screen,
// c + g (1 - c): blending does it in the place's own pass, with no copy of
// the frame, while the camera moves (glowAdd), and the composite the same at
// rest. Side by side with Studio, nearer its glow than one added in linear
// light (the author's comparison, 3 Dec 2026). A dither under one step of the
// frame's 8 bits keeps its long soft fall from coming out in bands.
fn glowOver(g: vec3f, clip: vec2f) -> vec3f {
	let n = fract(52.9829189 * fract(dot(clip, vec2f(0.06711056, 0.00583715)))) - 0.5;
	let d = n / 255.0 * step(1.0 / 512.0, max(g.r, max(g.g, g.b)));
	return clamp(pow(min(g, vec3f(1.0)), vec3f(1.0 / 2.2)) + d, vec3f(0.0), vec3f(1.0));
}
// At level 0, the targets' only one: the same as textureSample, and allowed
// inside the composite's branch on the pixel (glowHere).
fn glowAt(uv: vec2f) -> vec3f {
	return (textureSampleLevel(tex, samp, uv, 0.0).rgb * ${GLOW_NARROW.weight} + textureSampleLevel(wide, samp, uv, 0.0).rgb * ${GLOW_WIDE.weight}) * p.z;
}
// Whether the pixel is inside the glow's rectangle: past it the blurred glow
// is nothing, and the composite, which covers every pixel for the rest of the
// post pass, leaves its two reads out there.
fn glowHere(clip: vec2f) -> bool { return all(clip >= grade[2].xy) && all(clip < grade[2].zw); }
// The moving frame's glow, blended over the place in its own pass: see glowAdd.
// The Glow area view (p.y): the glow's rectangle outlined just inside its
// edge, so the moving frame's add, scissored to the rectangle, draws it as
// the composite does. A frame that lays no glow has no rectangle (grade[2]
// all 0), so nothing is outlined.
fn glowEdge(clip: vec2f) -> bool {
	let inLow = clip - grade[2].xy;
	let inHigh = grade[2].zw - clip;
	let least = min(min(inLow.x, inLow.y), min(inHigh.x, inHigh.y));
	return p.y > 0.5 && glowHere(clip) && least < ${GLOW_AREA_WIDTH.toFixed(1)};
}
const GLOW_EDGE = vec3f(${GLOW_AREA_EDGE.map((v) => v.toFixed(1)).join(", ")});
@fragment fn fsGlowAdd(i: Out) -> @location(0) vec4f {
	// Sampled first: a branch on the pixel before a sample is not allowed.
	let g = glowOver(glowAt(i.uv), i.clip.xy);
	// Blended as a screen, c + g (1 - c): the edge's full channels come out full.
	if (glowEdge(i.clip.xy)) { return vec4f(GLOW_EDGE, 0.0); }
	return vec4f(g, 0.0);
}
@fragment fn fsComposite(i: Out) -> @location(0) vec4f {
	// Glow source (p.w 5): the glow alone, over black, as it would be laid over the place.
	if (p.w > 4.5) { return vec4f(glowOver(glowAt(i.uv), i.clip.xy), 1.0); }
	let f = textureLoad(frame, vec2i(i.clip.xy), 0).rgb;
	// Triangle density (p.w 4): shares and shading.
	if (p.w > 3.5) { return vec4f(densityColour(f), 1.0); }
	// Overdraw (p.w 3): the frame holds counts' shares.
	if (p.w > 2.5) { return vec4f(overdrawColour(f.r), 1.0); }
	// A heatmap (p.w 1, or 2 for lights): the frame holds shares, not colours.
	if (p.w > 0.5) { return vec4f(heatColour(f.r, p.w > 1.5), 1.0); }
	// The glow spreads over Decals and Textures too: one over Neon has already
	// kept the Neon beneath it from glowing, in the glow's pass, and the author's
	// captures show the glow of the Neon left showing laid over the image round it.
	// As the moving frames lay it (glowOver), so stopping changes nothing.
	var c = f;
	// The depth of field before the glow: in Studio's captures an in-focus
	// Neon keeps its glow whole over a blurred background.
	if (dofOn.x > 0.5) {
		let b = textureSampleLevel(dofBlurred, samp, i.uv, 0.0);
		let px = vec2i(i.clip.xy);
		let parts = textureLoad(dofParts, px / 2, 0);
		let odd = (px % 2) == vec2i(1);
		let mine = select(select(parts.x, parts.y, odd.x), select(parts.z, parts.w, odd.x), odd.y);
		c = mix(f, pow(max(b.rgb, vec3f(0.0)), vec3f(1.0 / 2.2)), clamp(max(mine, b.a), 0.0, 1.0));
	}
	if (glowHere(i.clip.xy)) { c = c + glowOver(glowAt(i.uv), i.clip.xy) * (1.0 - c); }
	if (glowEdge(i.clip.xy)) { return vec4f(GLOW_EDGE, 1.0); }
	// ColorCorrection on the display values, as fitted to Studio's captures:
	// brightness adds, contrast scales round mid-grey, saturation away from
	// grey, and the tint multiplies.
	if (grade[0].w > 0.5) {
		c = clamp(c + grade[0].x, vec3f(0.0), vec3f(1.0));
		c = clamp((c - 0.5) * (1.0 + grade[0].y) + 0.5, vec3f(0.0), vec3f(1.0));
		let grey = dot(c, vec3f(0.2126, 0.7152, 0.0722));
		c = clamp(grey + (c - grey) * (1.0 + grade[0].z), vec3f(0.0), vec3f(1.0));
		c = c * grade[1].rgb;
	}
	return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/**
 * The shaders of the depth of field's test switches (dofSlightTest,
 * dofOverTest), in modules of their own, made the first time a switch asks:
 * with every test switch off, POST and dofWgsl are as they were before there
 * were any, to the character (tests/posteffects.test.ts pins both), and no
 * module, pipeline or layout is made that was not made then. canary.281
 * changed both for every frame, tested or not.
 */

/**
 * A slight blur's frame (view.ts's dofQuarter): the small frame made a
 * quarter of the view's size, in place of the gather (dofWgsl's fsDofBlur),
 * drawn with its layout, the small frame and dofBlock's uniform.
 */
const DOF_QUARTER_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(2) var<uniform> dof: array<vec4f, 3>;
@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
// Each texel weighs the 4 x 4 small texels round it, the outer ring's by
// dof[2].w a side, so the composite, reading it between four, blurs by
// dof[2].x. A sharp part in front of a blurred background is left out of
// the background's texels, as in fsDofDown; a texel of sharp pixels holds
// its blurred neighbours' colour, for the composite reads it between
// theirs, as in fsDofBlur.
@fragment fn fsDofQuarter(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let most = vec2i(textureDimensions(src)) - vec2i(1);
	let q = vec2i(floor(at.xy)) * 2;
	// The widest blur of the four the texel is made from.
	var widest = 0.0;
	for (var j = 0; j < 4; j++) {
		widest = max(widest, abs(textureLoad(src, min(q + vec2i(j & 1, j >> 1), most), 0).a));
	}
	var sum = vec3f(0.0);
	var total = 0.0;
	var fill = vec3f(0.0);
	var filled = 0.0;
	for (var j = 0; j < 16; j++) {
		let o = vec2i(j & 3, j >> 2) - vec2i(1);
		let t = textureLoad(src, clamp(q + o, vec2i(0), most), 0);
		let s = abs(t.a);
		// The outer ring's weight, a side: o is -1 or 2 there.
		let outer = select(vec2f(1.0), vec2f(dof[2].w), (o < vec2i(0)) | (o > vec2i(1)));
		let w = outer.x * outer.y;
		let like = w * (1.0 - smoothstep(0.5, 1.5, widest - s));
		sum += t.rgb * like;
		total += like;
		let blurred = w * step(0.5, s);
		fill += t.rgb * blurred;
		filled += blurred;
	}
	let own = sum / max(total, 1e-4);
	return vec4f(select(own, fill / max(filled, 1e-4), widest < 0.5 && filled > 0.0), 1.0);
}
`;

/** The composite's depth of field in POST, as it is with every test switch off: what postDofTestsWgsl replaces. */
const POST_DOF_LAID = `	if (dofOn.x > 0.5) {
		let b = textureSampleLevel(dofBlurred, samp, i.uv, 0.0);
		let px = vec2i(i.clip.xy);
		let parts = textureLoad(dofParts, px / 2, 0);
		let odd = (px % 2) == vec2i(1);
		let mine = select(select(parts.x, parts.y, odd.x), select(parts.z, parts.w, odd.x), odd.y);
		c = mix(f, pow(max(b.rgb, vec3f(0.0)), vec3f(1.0 / 2.2)), clamp(max(mine, b.a), 0.0, 1.0));
	}
`;

/**
 * POST for the depth of field's test switches: its composite reads the
 * half-size or quarter-size frame as well as the gathered one (dofOn.y and
 * dofOn.z: view.ts's dofBlock), and fsDofOver blends the depth of field over
 * a place drawn straight into the canvas. The rest is POST's own text.
 */
export function postDofTestsWgsl(): string {
	if (!POST.includes(POST_DOF_LAID)) throw new Error("POST's depth of field is not as kept");
	return `${POST.replace(
		POST_DOF_LAID,
		() => `	if (dofOn.x > 0.5) {
		let m = dofLaid(i, dofMine(vec2i(i.clip.xy)));
		c = mix(f, m.rgb, m.a);
	}
`,
	)}
// A pixel's own share of the depth of field's blurred frame (dofParts).
fn dofMine(px: vec2i) -> f32 {
	let parts = textureLoad(dofParts, px / 2, 0);
	let odd = (px % 2) == vec2i(1);
	return select(select(parts.x, parts.y, odd.x), select(parts.z, parts.w, odd.x), odd.y);
}
// A DepthOfFieldEffect's blurred frame at a pixel, in display values, and
// the pixel's share of it: its own (mine, dofMine at the pixel, looked up
// once by whichever asks), or the near blur's spread over it where more. The
// half or quarter-size frame (dofOn.y) holds no near share; the quarter-size
// one (dofOn.z) is read where the pixel's centre falls in it.
fn dofLaid(i: Out, mine: f32) -> vec4f {
	let at = select(i.uv, i.clip.xy / (4.0 * vec2f(textureDimensions(dofBlurred))), dofOn.z > 0.5);
	let b = textureSampleLevel(dofBlurred, samp, at, 0.0);
	let share = clamp(max(mine, select(b.a, 0.0, dofOn.y > 0.5)), 0.0, 1.0);
	return vec4f(pow(max(b.rgb, vec3f(0.0)), vec3f(1.0 / 2.2)), share);
}
// The depth of field over the place drawn straight into the screen, where
// no composite runs (see dofOver in draw): blended by its share, in a pass
// that loads the place, before the glow is added as the moving frames add it.
// A pixel in focus, with no near blur spread over it (none but the
// gather's), is left as it is, its blurred frame not read.
@fragment fn fsDofOver(i: Out) -> @location(0) vec4f {
	let mine = dofMine(vec2i(i.clip.xy));
	if (dofOn.y > 0.5 && mine <= 0.0) { return vec4f(0.0); }
	return dofLaid(i, mine);
}
`;
}

/**
 * POST's text and the depth of field's own (dofWgsl), as the view compiles
 * them with every test switch off: pinned by tests/posteffects.test.ts.
 */
export function postShaderTexts(): { post: string; dof: string; dofMulti: string } {
	return { post: POST, dof: dofWgsl(false), dofMulti: dofWgsl(true) };
}

/** Antialiasing's samples a pixel, unless the view is made with another count. */
const SAMPLES = 4;

/**
 * Bits of a lit pipeline's FEATURES that no Rendering panel switch has:
 * whether the light grid is read and whether the place is Soft, known when
 * it compiles (see litFor); and LIT_ASK, set only in the pipelines for every
 * switch, which read Soft from the grid's uniform instead.
 */
const LIT_GRID = 1 << 28;
/**
 * A pipeline built for parts wholly inside the light grid's coarsest
 * cascade (see gridOnlyBox), filled or not: its light objects are the
 * grid's alone, and the per-pixel loop the others keep past the coarsest
 * cascade is left out of it. Compiled in, that loop cost a tablet's GPU
 * though it never ran (canary.5's finding).
 */
const LIT_GRID_ONLY = 1 << 27;
/** The grid uniform's vec4s of cascades' fade times, four a vec4: see gridLight. */
const GRID_FADE_VECS = Math.ceil(LIGHT_GRID_CASCADES / 4);
/**
 * The stamp a light grid cell keeps in gridB's w (see gridLight): filled
 * other than by a jump's fresh fill, so read whole while its cascade eases
 * in; and cleared, so read as none. Fresh cells keep the seconds from their
 * cascade's clearing to their fill. Both well inside rgba16float's range.
 */
const GRID_STAMP_DONE = -60000;
const GRID_STAMP_EMPTY = 60000;
/** The most GPU errors a view keeps: see WebGpuView.gpuErrors. */
const GPU_ERRORS = 8;
/** The depth of field's test paths a frame drew with: see WebGpuView.watchDofTests. */
const DOF_TEST = { slight: 1, over: 2 } as const;
const LIT_SOFT = 1 << 29;
const LIT_ASK = 1 << 30;
/**
 * The level has the soft cascade (Levels 10 to 16: see hasSoftCascade). The
 * pipelines for the others leave its code out, its sun through thin parts
 * (SOFT_LEAK) with it: carried and not run, it cost the A12X about 0.35 ms at
 * Native on Level 21 (canary.210's profiles).
 */
const LIT_SOFT_CASCADE = 1 << 26;
/** And Sun through thin parts is on: the soft cascade's leak (SOFT_LEAK), in its pipelines alone. */
const LIT_SOFT_LEAK = 1 << 25;
/**
 * Simpler sun shadows (a switch, on at every level from canary.229): four taps at a
 * shadow's soft edge, not eight, and past the cascades one a corner of the
 * sun's whole-place map, not four. Sun shadows were the largest step left at
 * an iPad's Native, about 4 ms with Sun shadows off (3 Dec 2026's profiles),
 * most of it each pixel's lookups rather than drawing the maps; in the
 * pipelines built for it alone, so the eight-tap code is left out of them.
 * Measured on the A12X (canary.227 A/Bs): 0.2 to 0.32 ms, the edges no
 * different to the developer's eye; so on by default.
 */
const LIT_SUN_SIMPLE = 1 << 24;
/**
 * The switch gridOnceTest (on by default), with the light grid on: the lit pipelines
 * are built from gridOnceShader's module, not the place's (see
 * GRID_LAMPS_ONCE). No code reads the bit; it keeps their pipelines apart.
 *
 * The top bit, the one left: at 1 << 23 it was FEATURE_BIT.ssr's own, and
 * every place with a light in the grid was drawn as one with an SSREffect,
 * its parts' pipelines built from ssrShader and bound with its group,
 * Roswaal's own objects on or off. It makes the bits negative here, which
 * the pipelines' FEATURES takes as a u32 (`>>> 0`).
 */
export const LIT_GRID_ONCE = 1 << 31;

/** Between one set of the lit pipelines built ahead and the next: see warmShaders. */
const WARM_PAUSE_MS = 100;

/** A pipeline this long to build goes in the start log, up to so many: see noteSlowBuild. */
const SLOW_BUILD_MS = 400;
const SLOW_BUILDS_LOGGED = 12;

/**
 * An image drawn on its face (vsImage) comes before the face in the depth
 * test by this much: depth32float units at the face's depth, so a constant
 * share of its distance; with a slope's worth on faces seen at a slant. A
 * face and its image are placed apart, the face on the GPU and the image's
 * corners on the CPU, so they need a margin; 256 holds at the far end of
 * Level 21's view in the place it was fitted in, Textures and Decals all shown.
 */
const IMAGE_DEPTH_BIAS = { depthBias: 256, depthBiasSlopeScale: 2 };

/**
 * Lists of every image quad's indices the ring groupedDraws writes a frame's
 * draws into holds: a frame writes up to six (colour and depth of both
 * layers, the veil, overdraw), so none is written over before it is drawn.
 */
const IMAGE_INDEX_LISTS = 16;

/** The pipelines built again for one set of switches: see WebGpuView.litFor. */
type LitKind = "solid" | "solidWrite" | "blended" | "glassBlended" | "lamps" | "image";
/** The group a lit pipeline draws with in the place's stead: see WebGpuView.ownGroupOf. */
type OwnGroup = "ssr" | "shade" | "ssrShade";
/**
 * The other passes whose shaders read the switches (FEATURES, through the
 * lighting and glow functions they share with the lit shader): the reflection
 * cube's parts and images, the coarse cells' fill, and the glow's source.
 * Built for one set of switches each: see WebGpuView.passFor.
 */
type PassKind = "refl" | "reflImage" | "coarse" | "glowSolid" | "glowOnDepth" | "glowSeen";
/** A pass's pipeline for one set of switches, as kept: see WebGpuView.passBuilt. */
/**
 * A pass's pipeline by kind and switches. The lighting cells' fill is one for
 * every switch set (see everySwitch): its key ignores the bits.
 */
const passKey = (kind: PassKind, bits: number) =>
	everySwitch(kind) ? `${kind} every` : `${kind} ${plainBits(bits)}`;
/**
 * The passes built with FEATURES left for every switch, not fixed to the
 * frame's. The cells' fill: fixed, its sixteen-map sky loop lost the switch
 * tests that kept it rolled, and the A15 built it in 5.4 s against 1.1 s for
 * every switch (traced start, canary.257); and a fill must never take the
 * one-lookup far sky, which every set's own pipelines take (skyVisibilityMapsAt).
 */
const everySwitch = (kind: PassKind) => kind === "coarse";
/** The water's pipelines, from above (back faces left out) and from under (front faces), for so many samples. */
interface WaterPipes {
	samples: number;
	/** Built without the debugging views: see LIT_BARE. */
	bare: boolean;
	above: GPURenderPipeline;
	under: GPURenderPipeline;
}
/** The glow source's pipelines a frame draws with: see WebGpuView.glowPipesFor. */
interface GlowPipes {
	solid: GPURenderPipeline;
	seen: GPURenderPipeline;
	onDepth: GPURenderPipeline | null;
	exact: boolean;
}
/** Where the material table starts in the frame's uniforms, in bytes: after `U`'s two matrices and fifteen vec4s. */
const UNIFORM_MATERIALS = 384;
/** Where a CloudEffect's shadows' words are in the place's uniform, bytes: after its material table (see ownShader). */
const CLOUD_SHADE_AT = UNIFORM_MATERIALS + MATERIALS.length * 48;
/** Where a WeatherEffect's surfaces' words are, bytes: after the shadows' room (see weather.ts's weatherShader). */
const WEATHER_AT = CLOUD_SHADE_AT + CLOUD_SHADE_BLOCK * 4;
/** The layer of the sky's maps see-through roofs are in, past both sets of near ones: see drawWeatherCover. */
const COVER_LAYER = SKY_LAYERS + SKY_VIEWS;
/**
 * A lit set's key with a CloudEffect's shadows: past a u32's bits, as
 * WebGL2's terrain is, so `&`, `|` and `>>> 0` read the switches as they
 * were. See cloudShaded and keepShade.
 */
export const LIT_CLOUD_SHADE = 2 ** 33;
/** A lit set's key with a WeatherEffect's surfaces, wet or under snow: past the shadows'. */
export const LIT_WEATHER = 2 ** 34;
/**
 * A lit set's key built without the Rendering panel's debugging views (VIEWS
 * false), with their test switch on: past the weather's.
 */
export const LIT_BARE = 2 ** 35;
/** What of a lit key is past a u32's bits: the clouds' shadows, the weather and LIT_BARE. */
const pastBits = (bits: number) => (bits >= 2 ** 32 ? Math.floor(bits / 2 ** 32) * 2 ** 32 : 0);
/**
 * Switches with what is past them (`past`). LIT_GRID_ONCE is a u32's top bit,
 * which makes them negative: added as they were, a place with a light in the
 * grid lost its weather and its clouds' shadows, as the sum's parts past
 * them were one fewer.
 */
export const withPast = (bits: number, past: number) => (past ? (bits >>> 0) + past : bits);
/** Whether a lit key is built with the clouds' shadows. */
export const cloudShaded = (bits: number) =>
	((pastBits(bits) / 2 ** 32) & (LIT_CLOUD_SHADE / 2 ** 32)) !== 0;
/** Whether a lit key is built with a WeatherEffect's surfaces. */
export const weathered = (bits: number) =>
	((pastBits(bits) / 2 ** 32) & (LIT_WEATHER / 2 ** 32)) !== 0;
/** Whether a lit key is built without the debugging views. */
export const isBare = (bits: number) => ((pastBits(bits) / 2 ** 32) & (LIT_BARE / 2 ** 32)) !== 0;
/** A lit key with the debugging views left out, or with them. */
export const asBare = (bits: number, bare: boolean) =>
	isBare(bits) === bare
		? bits
		: withPast(plainBits(bits), pastBits(bits) + (bare ? LIT_BARE : -LIT_BARE));
/**
 * What a lit key fixes when its pipeline compiles: the switches, as a u32 (a
 * bit at 2^31 would make them negative here), and whether the debugging views
 * are in it.
 */
const litConstants = (bits: number) => ({
	FEATURES: bits >>> 0,
	...(isBare(bits) ? { VIEWS: 0 } : {}),
});
/** `to`, bits worked out from the key `from`, with its shadows and weather kept. */
const keepShade = (from: number, to: number) => withPast(to, pastBits(from));
/** A lit key's for what is drawn from the light grid alone: see gridOnlyFor. */
const gridOnlyBits = (bits: number) => keepShade(bits, bits | LIT_GRID_ONLY);
/** A lit key's for what no light reaches: see darkFor. */
const darkBits = (bits: number) => keepShade(bits, bits & ~DARK_BITS);
/** A key's switches without the shadows or the weather: what the other passes are built for. */
const plainBits = (bits: number) => (pastBits(bits) ? bits | 0 : bits);
/**
 * Half precision: the shader's colour arithmetic (the tone curve, the
 * lights' sums) in f16 where the device has shader-f16, which on Apple's
 * GPUs halves the registers it takes; f32 elsewhere, the same source.
 */
const HALF = {
	on: "enable f16;\nalias hf = f16;\nalias hv3 = vec3<f16>;\n",
	off: "alias hf = f32;\nalias hv3 = vec3f;\n",
};
/** The two kinds of lighting cells a refill eases over (CellEase): the near set, and Grid's coarse one. */
type CellKind = keyof typeof CELL_EASE_PARTS;
/** The near cells' first corner for a sky block, in studs: its near box's centre less half their reach, as fillCells finds it. */
function cellsCornerOf(block: Float32Array): number[] {
	return [0, 1, 2].map((a) => block[16 * SKY_LAYERS + 8 + a] - (SKY_CELLS[a] * SKY_CELL) / 2);
}
/**
 * A refill's cells easing over from the set they replace (CellEase), into
 * the eased set of one kind, a module of its own so the place's shader is
 * untouched (placeShaderText). A slice of cells a draw, as the cells' fill:
 * a texel's x and y are the cell's x and z, the slice its y.
 *
 * fsFirst: what the shaders showed at each new cell's middle before the
 * swap, as near as the cells tell it: the old set there, blended between
 * its cells, eased at its edge to what lay past it as skyVisibility and
 * skyFarAt ease it (edge, a side's scale); past its box, what lay past it.
 * That is the coarse cells for the near set at Grid (info.y 1: coarse,
 * coarseAt, coarseSpan), which skyFarAt read there; otherwise the new cell,
 * standing in for the maps it was found from (see beginEase). fsEase: the
 * new cell, which the pipeline blends over the eased set by a constant
 * (CellEase.step), so the old set need not be kept. The 8 forms draw eight
 * slices a pass, info.x apart (CELL_EASE_PARTS). Every read is an explicit
 * level or a load: nothing here takes a derivative.
 */
const CELL_EASE_WGSL = /* wgsl */ `
struct EaseU { freshAt: vec4f, oldAt: vec4f, size: vec4f, span: vec4f, info: vec4f, edge: vec4f, coarseAt: vec4f, coarseSpan: vec4f };
@group(0) @binding(0) var fresh: texture_3d<f32>;
@group(0) @binding(1) var old: texture_3d<f32>;
@group(0) @binding(2) var cellLinear: sampler;
@group(0) @binding(3) var<uniform> m: EaseU;
@group(0) @binding(4) var coarse: texture_3d<f32>;
struct EaseOut { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) slice: u32 };
@vertex fn vsEase(@builtin(vertex_index) i: u32, @builtin(instance_index) s: u32) -> EaseOut {
	var o: EaseOut;
	let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	o.pos = vec4f(q * 2.0 - 1.0, 0.0, 1.0);
	o.slice = s;
	return o;
}
fn freshCell(c: vec2i, y: u32) -> vec4f {
	return vec4f(textureLoad(fresh, vec3i(c.x, c.y, i32(y)), 0).r, 0.0, 0.0, 1.0);
}
fn firstCell(c: vec2i, y: u32) -> vec4f {
	let p = m.freshAt.xyz + (vec3f(f32(c.x), f32(y), f32(c.y)) + 0.5) * m.size.xyz;
	// Past the old set: the coarse cells at Grid, where they are, or the new cell.
	let cw = (p - m.coarseAt.xyz) / m.coarseSpan.xyz;
	let far = textureSampleLevel(coarse, cellLinear, vec3f(cw.x, cw.z, cw.y), 0.0).r;
	let inCoarse = m.info.y > 0.5 && all(cw >= vec3f(0.0)) && all(cw <= vec3f(1.0));
	let past = select(freshCell(c, y).r, far, inCoarse);
	let uvw = (p - m.oldAt.xyz) / m.span.xyz;
	let was = textureSampleLevel(old, cellLinear, vec3f(uvw.x, uvw.z, uvw.y), 0.0).r;
	let inside = all(uvw >= vec3f(0.0)) && all(uvw <= vec3f(1.0));
	let e = min(uvw, vec3f(1.0) - uvw) * m.edge.xyz;
	let k = smoothstep(0.0, 1.0, min(e.x, min(e.y, e.z)));
	return vec4f(select(past, mix(past, was, k), inside), 0.0, 0.0, 1.0);
}
struct Ease8 { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec4f, @location(5) f: vec4f, @location(6) g: vec4f, @location(7) h: vec4f };
@fragment fn fsFirst(e: EaseOut) -> @location(0) vec4f { return firstCell(vec2i(e.pos.xy), e.slice); }
@fragment fn fsEase(e: EaseOut) -> @location(0) vec4f { return freshCell(vec2i(e.pos.xy), e.slice); }
@fragment fn fsFirst8(e: EaseOut) -> Ease8 {
	let c = vec2i(e.pos.xy);
	let k = u32(m.info.x);
	var o: Ease8;
	o.a = firstCell(c, e.slice);
	o.b = firstCell(c, e.slice + k);
	o.c = firstCell(c, e.slice + 2u * k);
	o.d = firstCell(c, e.slice + 3u * k);
	o.e = firstCell(c, e.slice + 4u * k);
	o.f = firstCell(c, e.slice + 5u * k);
	o.g = firstCell(c, e.slice + 6u * k);
	o.h = firstCell(c, e.slice + 7u * k);
	return o;
}
@fragment fn fsEase8(e: EaseOut) -> Ease8 {
	let c = vec2i(e.pos.xy);
	let k = u32(m.info.x);
	var o: Ease8;
	o.a = freshCell(c, e.slice);
	o.b = freshCell(c, e.slice + k);
	o.c = freshCell(c, e.slice + 2u * k);
	o.d = freshCell(c, e.slice + 3u * k);
	o.e = freshCell(c, e.slice + 4u * k);
	o.f = freshCell(c, e.slice + 5u * k);
	o.g = freshCell(c, e.slice + 6u * k);
	o.h = freshCell(c, e.slice + 7u * k);
	return o;
}
`;
/**
 * The light grid's fill (see gridLamps): each cell of a cascade, the light
 * the light objects bring it, averaged over samples a lighting cell apart
 * (lightGridSamples), each reading its own cell's lights as partLights
 * does, without the face's turn, which each pixel works out for itself. A
 * light smaller than a sample's cube is spread over it, its total kept, so
 * it does not fall between samples; a larger one falls off where it does.
 */
/**
 * LightingStyle Soft's fall with distance, as a share of the light's Range,
 * and its strength: fitted to Studio's screen captures of a PointLight's
 * walls under Soft and Realistic at once (25 Nov 2026), turned back into
 * light: near straight from half the Range, gone at it, at 0.72 of
 * Realistic's.
 */
const SOFT_FALL = /* wgsl */ `
fn softFall(x: f32) -> f32 {
	return clamp(1.0 - 1.53 * (x - 0.5), 0.0, 1.0) * (1.0 - smoothstep(0.92, 1.0, x)) * 0.72;
}
// A SpotLight under Soft: its light every way, as a PointLight's, by the
// share of the sphere its cone covers, half its Angle across (Studio's
// captures at 60, 120 and 180 degrees: 0.05, 0.29 and 0.52 of a PointLight's).
fn softSpot(half: f32) -> f32 {
	return (1.0 - cos(half)) * 0.5;
}
// The angle between \`way\` and a light's \`axis\` (both of length 1), \`c\` their
// dot, \`half\` the cone's half-angle: acos(c) within 0.00007 radians (Abramowitz
// and Stegun 4.4.45), in the grid's fill and the parts' shaders both, where
// atan2 of the cross product's length took a cross product, a length and an
// arctangent at every light. Near c = 1 acos is coarse, about 0.0004
// radians: a cone of a few degrees or less keeps the exact form.
fn coneAngle(c: f32, way: vec3f, axis: vec3f, half: f32) -> f32 {
	if (half < 0.05) { return atan2(length(cross(way, axis)), c); }
	return sqrt(max(1.0 - c, 0.0)) * (1.5707288 + c * (-0.2121144 + c * (0.0742610 - 0.0187293 * c)));
}
`;

/** The grid fill's cells a workgroup: see GRID_FILL's fill. */
const FILL_GROUP = 32;

/** The light grid's fill, a module of its own: exported for the shader tests to build. */
export const GRID_FILL = /* wgsl */ `${SOFT_FALL}
@group(0) @binding(0) var<storage, read> lightData: array<vec4f>;
@group(0) @binding(1) var<storage, read> lightTable: array<vec2u>;
@group(0) @binding(2) var<storage, read> lightIndex: array<u32>;
// origin: the region's lowest corner and the cell in studs; info: the cascade,
// the switches, Soft, and the stamp each cell keeps in gridB's w (see
// GRID_STAMP_DONE); region: its cells along x, y and z, and w the finest
// cascade's cell, half of which a pixel reads out from its face (gridLamps).
// Stored wrapped round, each cell where its place in the world falls: x
// along u, z along v, and y along w within the cascade's third.
// occ: the occupancy window's lowest cell (x, y, z), and w whether to read it
// (the finest cascade alone): see occupancy.ts.
struct GridP { origin: vec4f, info: vec4f, region: vec4f, occ: vec4f };
@group(0) @binding(3) var<uniform> gp: GridP;
@group(0) @binding(4) var gridA: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var gridB: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var occ: texture_3d<f32>;
// Its coarse level: each 2 x 2 x 2 cells' most, so a path steps past an
// empty block unread (see OccupancyCoarse).
@group(0) @binding(7) var occCoarse: texture_3d<f32>;
// A bit a cell of the region, as it counts them: set where a part is near
// enough for a pixel to read it (lightKeepBits). The rest are given no light.
@group(0) @binding(8) var<storage, read> keep: array<u32>;
fn blockEmpty(b: vec3i) -> bool {
	return textureLoad(occCoarse, b & vec3i(${OCC_COARSE_SIZE - 1}), 0).r == 0.0;
}
// What parts fill of the cell at p, 0 to 1: wrapped round as the grid is,
// and nothing outside the window the GPU holds.
fn filled(p: vec3f) -> f32 {
	let s = ${OCC_SIZE};
	let c = vec3i(floor(p / ${OCC_CELL}.0));
	let rel = c - vec3i(gp.occ.xyz);
	if (any(rel < vec3i(0)) || any(rel >= vec3i(s))) { return 0.0; }
	// OCC_SIZE is a power of two: the mask wraps negative cells too.
	return textureLoad(occ, c & vec3i(s - 1), 0).r;
}
fn lightCell(p: vec3f) -> u32 {
	let c = vec3i(floor(p / ${LIGHT_CELL}.0));
	let h = (bitcast<u32>(c.x) * 73856093u) ^ (bitcast<u32>(c.y) * 19349663u) ^ (bitcast<u32>(c.z) * 83492791u);
	return h & ${LIGHT_TABLE - 1}u;
}
// A row of FILL_GROUP cells a group, a SIMD group's width on Apple's GPUs,
// the region's cells in turn: a slab a cell or three thick leaves none of a
// group's lanes idle, as 4 x 4 x 4 groups did.
@compute @workgroup_size(${FILL_GROUP}) fn fill(@builtin(global_invocation_id) gid: vec3u) {
	let cells = ${LIGHT_GRID_CELLS}u;
	let rc = vec3u(gp.region.xyz);
	if (gid.x >= rc.x * rc.y * rc.z) { return; }
	let id = vec3u(gid.x % rc.x, (gid.x / rc.x) % rc.y, gid.x / (rc.x * rc.y));
	let size = gp.origin.w;
	let step = min(size, ${LIGHT_CELL}.0);
	let m = u32(round(size / step));
	let r = step * 0.5;
	let bits = u32(gp.info.y);
	let corner = gp.origin.xyz + vec3f(id) * size;
	// A cell partly inside a part keeps the light of only the air round it;
	// one wholly inside, none, so none is worked out for it.
	var air = 1.0;
	if (gp.occ.w > 0.5) { air = 1.0 - filled(corner + vec3f(size * 0.5)); }
	let kept = (keep[gid.x >> 5u] & (1u << (gid.x & 31u))) != 0u;
	let samples = select(m * m * m, 0u, air <= 0.0 || !kept);
	var light = vec3f(0.0);
	var weighted = vec3f(0.0);
	var weight = 0.0;
	var turned = 0.0;
	var lightBehind = vec3f(0.0);
	for (var s = 0u; s < samples; s++) {
		let p = corner + (vec3f(f32(s % m), f32((s / m) % m), f32(s / (m * m))) + 0.5) * step;
		let b = lightTable[lightCell(p)];
		for (var j = 0u; j < min(b.y, 64u); j++) {
			let k = lightIndex[b.x + j] * 5u;
			let a = lightData[k];
			let col = lightData[k + 1u];
			let d = lightData[k + 2u];
			let kind = select(select(${FEATURE_BIT.pointLights}u, ${FEATURE_BIT.spotLights}u, col.w > 0.5), ${FEATURE_BIT.surfaceLights}u, col.w > 1.5);
			if ((bits & kind) == 0u) { continue; }
			var at = a.xyz;
			// A SurfaceLight's spread onto faces turned from it: see partLights.
			var spread = 0.0;
			// A SurfaceLight's light as the face turned to it that reads this cell
			// gets it: \`lift\` further out along its axis, as a pixel reads the
			// grid half the finest cell out from its face (gridLamps). Judged at
			// the cell, nearer the light than that face, its cone was narrower
			// than at the face, and within half a cell of its plane the cell was
			// behind it: a face 4 studs under a wide SurfaceLight had three
			// quarters of its light at 4-stud cells, half at 8, and at 16, whose
			// cells' middles lay in its plane, none (9 Dec 2026). Its spread is
			// still the cell's own, for the faces turned from it that read it.
			// Not under Soft, whose light is flat, the same to every face.
			var lift = 0.0;
			// A cell behind its plane that a face before it reads (within
			// \`lift\`): its light, but no direction or spread, so a face that
			// reads it alone, one behind the light, gets none of it, and one that
			// reads it with the cell before it is lit from that cell's direction.
			var behind = false;
			if (col.w > 1.5) {
				// Behind its face: none of its light, as a pixel there gets none.
				// Within half a sample of it did, and a light on a wall lit the wall
				// (a window's SurfaceLight, 26 Nov 2026).
				// Its face's plane first: as far from it as its Range, none of its
				// face is nearer, and its sides are not read.
				let h = dot(p - a.xyz, d.xyz);
				lift = select(gp.region.w * 0.5, 0.0, gp.info.z > 0.5);
				if (h + lift < 0.0 || h - max(r - a.w, 0.0) >= a.w) { continue; }
				behind = h < 0.0;
				let su = lightData[k + 3u];
				let u = su.xyz;
				spread = su.w;
				let v = lightData[k + 4u].xyz;
				let off = p - a.xyz;
				at = a.xyz + u * clamp(dot(off, u) / max(dot(u, u), 1e-6), -1.0, 1.0) + v * clamp(dot(off, v) / max(dot(v, v), 1e-6), -1.0, 1.0);
			}
			let to = at - p;
			let dist = length(to);
			// A light smaller than the cube reaches its middle from anywhere in
			// it; a larger one falls off where it does.
			let reach = max(dist - max(r - a.w, 0.0), 0.0);
			if (reach >= a.w) { continue; }
			// Soft (info.z): its own fall, as Studio's Soft lights.
			var k2 = select(1.0 - smoothstep(0.7, 1.0, reach / a.w), softFall(reach / a.w), gp.info.z > 0.5);
			let soft = gp.info.z > 0.5;
			// The light the face turned to it gets (see \`lift\`): k2 but for a
			// SurfaceLight's cone, which k2 has from the cell, for its spread.
			var seen = k2;
			if (soft && col.w > 0.5 && col.w < 1.5) {
				k2 = k2 * softSpot(d.w);
			} else if (col.w > 0.5) {
				if (dist > ${LIGHT_AT}) {
					let l = to / dist;
					let c = dot(-l, d.xyz);
					k2 = select(0.0, k2 * (1.0 - smoothstep(0.0, 1.0, coneAngle(c, -l, d.xyz, d.w) / max(d.w, 1e-3))), c > 0.0);
				}
				if (lift > 0.0) {
					let aim = to - d.xyz * lift;
					let along = length(aim);
					if (along > ${LIGHT_AT}) {
						let l = aim / along;
						let c = dot(-l, d.xyz);
						seen = select(0.0, seen * (1.0 - smoothstep(0.0, 1.0, coneAngle(c, -l, d.xyz, d.w) / max(d.w, 1e-3))), c > 0.0);
					}
				}
			}
			if (lift <= 0.0) { seen = k2; }
			// A light smaller than the sample's cube: spread over it, its total kept.
			let small = min(1.0, 0.52 * pow(a.w / r, 3.0));
			k2 = k2 * small;
			seen = seen * small;
			// Too faint to show: not stepped to, nor added.
			if (max(col.r, max(col.g, col.b)) * max(k2, seen) < 0.001) { continue; }
			// On the way to it, each cell lets through what parts leave of it:
			// the light's own cell and the sample's are not in the way.
			if (gp.occ.w > 0.5) {
				let dir = to / max(dist, 1e-4);
				let steps = min(i32(dist / ${OCC_CELL}.0), ${OCC_STEPS});
				var through = 1.0;
				for (var s = 1; s < steps; s++) {
					let q = p + dir * f32(s) * ${OCC_CELL}.0;
					let block = vec3i(floor(q / ${OCC_CELL}.0)) >> vec3u(1u);
					// Nothing in its block: on past the block's last step, none read,
					// each of which would let all the light through.
					if (blockEmpty(block)) {
						loop {
							if (s + 1 >= steps) { break; }
							let next = vec3i(floor((p + dir * f32(s + 1) * ${OCC_CELL}.0) / ${OCC_CELL}.0)) >> vec3u(1u);
							if (any(next != block)) { break; }
							s++;
						}
						continue;
					}
					through = through * (1.0 - filled(q));
					if (through < 0.02) { break; }
				}
				k2 = k2 * through;
				seen = seen * through;
			}
			let lit = col.rgb * seen;
			let lum = dot(lit, vec3f(0.2126, 0.7152, 0.0722));
			// Behind the plane: kept apart, not lessened by the cell's air, which
			// is for light a face reads from the cell alone (see \`behind\`).
			if (behind) {
				lightBehind = lightBehind + lit;
				continue;
			}
			light = light + lit;
			// Where it comes from as that face sees it, \`lift\` behind \`at\`. From
			// the cell, one whose middle lay in the light's plane had it from the
			// side, which a face turned to the light read as none; and a wall
			// turned to it reads the more light from further out at the steeper
			// way in from there, as at its face.
			weighted = weighted + (at - d.xyz * lift) * lum;
			weight = weight + lum;
			// Past 2 it changes nothing: a face turned wholly away is then lit
			// whole. By the light at the cell, which faces turned from it read.
			turned = turned + min(spread / max(dist, 1e-4), 2.0) * dot(col.rgb * k2, vec3f(0.2126, 0.7152, 0.0722));
		}
	}
	let n = f32(m * m * m);
	light = light / n * air + lightBehind / n;
	let w = weight / n * air;
	// The light's own luminance is w (light's, blended alike): gridA's alpha
	// holds the spread's share of it instead, read over it at a pixel.
	let spreadShare = turned / n * air;
	// Where it comes from, from the cell's middle in cells, times its weight:
	// a wrapped grid has no middle of its own to measure from.
	let middle = corner + vec3f(size * 0.5);
	var source = vec3f(0.0);
	if (weight > 0.0) { source = (weighted / weight - middle) / size * w; }
	// LIGHT_GRID_CELLS is a power of two: the mask wraps negative cells too.
	let c = vec3i(round(corner / size)) & vec3i(i32(cells) - 1);
	// Each cascade's slices, then a guard slice holding its first again: the
	// sampler blends a slice with the next, and the last's next wraps round.
	let third = u32(gp.info.x) * (cells + 1u);
	let at = vec3u(u32(c.x), u32(c.z), third + u32(c.y));
	textureStore(gridA, at, vec4f(light, spreadShare));
	textureStore(gridB, at, vec4f(source, gp.info.w));
	if (c.y == 0) {
		let guard = vec3u(u32(c.x), u32(c.z), third + cells);
		textureStore(gridA, guard, vec4f(light, spreadShare));
		textureStore(gridB, guard, vec4f(source, gp.info.w));
	}
}
`;

/**
 * Particle resolution's half-size layer (see drawHalfEffects): the frame's
 * depth made half size, each pixel the nearest of its four, which reverse
 * depth makes the greatest; and the layer laid over the frame, smoothed.
 */
const FX_FULL_TRIANGLE = /* wgsl */ `
struct VO { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vsUp(@builtin(vertex_index) k: u32) -> VO {
	let p = vec2f(f32((k << 1u) & 2u), f32(k & 2u));
	var o: VO;
	o.clip = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
	o.uv = vec2f(p.x, 1.0 - p.y);
	return o;
}
`;
const fxHalfDepth = (samples: number) => /* wgsl */ `${FX_FULL_TRIANGLE}
@group(0) @binding(0) var depthIn: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@fragment fn fsDepth(i: VO) -> @builtin(frag_depth) f32 {
	let size = vec2i(textureDimensions(depthIn));
	let at = vec2i(i.clip.xy) * 2;
	var d = 0.0;
	for (var k = 0; k < 4; k++) {
		let p = min(at + vec2i(k & 1, k >> 1u), size - vec2i(1));
		d = max(d, textureLoad(depthIn, p, 0));
	}
	return d;
}
`;
const FX_UP = /* wgsl */ `${FX_FULL_TRIANGLE}
@group(0) @binding(0) var layer: texture_2d<f32>;
@group(0) @binding(1) var layerSampler: sampler;
@fragment fn fsUp(i: VO) -> @location(0) vec4f { return textureSampleLevel(layer, layerSampler, i.uv, 0.0); }
`;

/**
 * The place's shader's gridLamps, as every lit pipeline has it: the lookups
 * (gridLight) inside the loop over the cascades. See GRID_LAMPS_ONCE.
 */
const GRID_LAMPS = /* wgsl */ `// The finest cascade p is a cell inside, eased into the next over two
// cells before its edge; past the coarsest, every light worked out here:
// the one per-pixel loop left with the grid on, for parts the grid's
// cascades do not reach (Far light grid's are 1,024 studs each way).
fn gridLamps(surface: vec3f, n: vec3f, v: vec3f, gloss: f32) -> Lamps {
	// Read half a cell out from the face, on its air side, as Studio's Soft
	// voxels light a surface: not averaged with the cells inside its part.
	let p = surface + n * (gridU.cascades[0].w * 0.5);
	for (var k = 0u; k < ${LIGHT_GRID_CASCADES}u; k++) {
		let g = gridU.cascades[k];
		let half = g.w * f32(${LIGHT_GRID_CELLS}) * 0.5;
		let off = abs(p - (g.xyz + vec3f(half)));
		let edge = half - max(off.x, max(off.y, off.z));
		if (edge <= g.w) { continue; }
		let here = gridLight(k, p, n, v, gloss);
		let ease = clamp(1.0 - (edge - g.w) / (2.0 * g.w), 0.0, 1.0);
		// A cell easing in after a jump blends from the next cascade's light,
		// itself easing in, as an edge does; with every cell in (fade 1), t is
		// ease and each light is as it was.
		let t = max(ease, 1.0 - here.fade);
		if (t <= 0.0) { return Lamps(here.diffuse, here.spec); }
		// Not into a cascade hidden while it is filled again (see
		// GRID_HIDDEN_AT), nor past the last: from none.
		if (k + 1u >= ${LIGHT_GRID_CASCADES}u || gridU.cascades[k + 1u].x > ${GRID_HIDDEN_AT / 10}) { return Lamps(here.diffuse * here.fade, here.spec * here.fade); }
		let next = gridLight(k + 1u, p, n, v, gloss);
		return Lamps(mix(here.diffuse, next.diffuse * next.fade, t), mix(here.spec, next.spec * next.fade, t));
	}
	// Built for parts inside the coarsest cascade, none reaches here.
	if (gridOnly()) { return Lamps(vec3f(0.0), vec3f(0.0)); }
	return partLights(p, n, v, gloss);
}`;

/**
 * gridLamps for the switch gridOnceTest (LIT_GRID_ONCE): the same
 * light, worked out in the same order, with the cascade found first and its
 * two lookups written once each after the loop. In GRID_LAMPS they sit in
 * the loop's body, which a compiler that unrolls the loop's five turns may
 * copy into each: up to nine copies of gridLight's two texture reads, where
 * the A12X pays for the code a shader carries whether it runs or not (see
 * skyFarAt, canary.208). Only the pipelines built with the bit compile it
 * (gridOnceShader); the place's shader itself is unchanged.
 */
const GRID_LAMPS_ONCE = /* wgsl */ `// The finest cascade p is a cell inside, eased into the next over two
// cells before its edge; past the coarsest, every light worked out here.
// The cascade and its ease are found first, the lookups made after.
fn gridLamps(surface: vec3f, n: vec3f, v: vec3f, gloss: f32) -> Lamps {
	let p = surface + n * (gridU.cascades[0].w * 0.5);
	var k = ${LIGHT_GRID_CASCADES}u;
	var ease = 0.0;
	for (var c = 0u; c < ${LIGHT_GRID_CASCADES}u; c++) {
		let g = gridU.cascades[c];
		let half = g.w * f32(${LIGHT_GRID_CELLS}) * 0.5;
		let off = abs(p - (g.xyz + vec3f(half)));
		let edge = half - max(off.x, max(off.y, off.z));
		if (edge <= g.w) { continue; }
		k = c;
		ease = clamp(1.0 - (edge - g.w) / (2.0 * g.w), 0.0, 1.0);
		break;
	}
	if (k >= ${LIGHT_GRID_CASCADES}u) {
		if (gridOnly()) { return Lamps(vec3f(0.0), vec3f(0.0)); }
		return partLights(p, n, v, gloss);
	}
	// Light grid layers blended narrower (gridNarrowTest, gridU.info.z 1,
	// else 2): over the cell nearest the edge alone, not the two.
	if (gridU.info.z < 1.5) { ease = clamp(2.0 * ease - 1.0, 0.0, 1.0); }
	let here = gridLight(k, p, n, v, gloss);
	let t = max(ease, 1.0 - here.fade);
	if (t <= 0.0) { return Lamps(here.diffuse, here.spec); }
	if (k + 1u >= ${LIGHT_GRID_CASCADES}u || gridU.cascades[k + 1u].x > ${GRID_HIDDEN_AT / 10}) { return Lamps(here.diffuse * here.fade, here.spec * here.fade); }
	let next = gridLight(k + 1u, p, n, v, gloss);
	return Lamps(mix(here.diffuse, next.diffuse * next.fade, t), mix(here.spec, next.spec * next.fade, t));
}`;

const SHADER = /* wgsl */ `${SOFT_FALL}
struct U {
	viewProj: mat4x4f, invViewProj: mat4x4f,
	sun: vec4f, sunColour: vec4f, ambient: vec4f, zenith: vec4f, horizon: vec4f, ground: vec4f,
	camPos: vec4f, sheen: vec4f, fog: vec4f, fogColour: vec4f, hazeColour: vec4f,
	screen: vec4f,
	// Neon's glow: see \`glowShape\`'s gate.
	bloom: vec4f,
	// The Rendering panel: its lighting (RENDER_MODE_CODE), whether haze is
	// drawn, whether the heatmaps are linear rather than by cell, and the view
	// drawn over it: see view.ts's renderDebug.
	debug: vec4f,
	// x: the textures' mip bias, below 0 while upscaling gathers still frames,
	// so they are as sharp as the screen's pixels rather than the frame's.
	// y: the pixels of the glow's source a thin Neon part is drawn no
	// thinner than; zw, the source's size (see vsGlow).
	lod: vec4f,
	// A SketchbookEffect's page drawn over the frame (bloom.w 1, and 0 with
	// none): the tone its reflections see for a sky, in linear light, and
	// how much of its reflections a part is drawn with (1 with no page). See
	// sketchbook.ts's sketchbookReflected.
	page: vec4f,
	// The material table: two rows a material, as \`materialBlock\` writes it.
	mats: array<vec4f, ${MATERIALS.length * 3}>,
};
@group(0) @binding(0) var<uniform> u: U;
// Whether a Rendering panel switch is on. A pipeline built for one set of
// switches (see WebGpuView.litFor) has them in FEATURES, its own constant: what
// is on and what is off are both known when it compiles, so the code for what
// is off is left out and the tests for what is on fold away, which on a
// tablet's GPU is most of the shader's cost even when branches are not taken.
// Every bit set, the pipelines used until those are built: the switches are
// read from debug.y. The two agree whenever a built one is drawn with, as
// litBits and debug.y both come from the same switches through lampBit.
override FEATURES: u32 = 0xffffffffu;
// Terrain's own pipelines (WebGpuView.terrainPairFor): its textures mapped
// from three sides. False in every other, so none of its code is in theirs.
override TERRAIN: bool = false;
// Whether see-through Glass is drawn among the other see-through parts, with
// no tint pass before it (fsGlassTint): it then covers in its tint's place.
override GLASS_MIXED: bool = false;
// And at the levels that vary its textures (ViewQuality.terrainUntile): see
// terrainUntile.ts. False, terrainLook's lookups are the plain ones.
override UNTILE: bool = false;
// The Rendering panel's heatmaps and tints (debug.x past 4.5, debug.w past
// 2.5). False only in the pipelines built without them (LIT_BARE), which draw
// no view that needs them.
override VIEWS: bool = true;
fn has(bit: u32) -> bool {
	if (FEATURES == 0xffffffffu) { return (u32(u.debug.y) & bit) != 0u; }
	return (FEATURES & bit) != 0u;
}
// The material textures, a layer each, tinted by the part's Color.
@group(0) @binding(1) var looks: texture_2d_array<f32>;
@group(0) @binding(2) var lookSampler: sampler;
// A Sky's six images, a layer each in SKY_FACES order, when \`screen.w\` is 1 or
// more; at 2, the sun made here is drawn over them, for a Sky that shows
// Roblox's built-in sun.
@group(0) @binding(3) var skyImages: texture_2d_array<f32>;
@group(0) @binding(4) var skySampler: sampler;
// A Sky's own sun image, when \`camPos.w\`, its half width as a tangent, is more than 0.
@group(0) @binding(5) var sunImage: texture_2d<f32>;
// The place's depth from each sky direction, and the sun's last: see skyBlock.
// Then the near maps' views, their vec4 and their box: see nearSkyInto.
// nearSet.x: how many layers on the near maps the shaders read are, 0 or
// SKY_VIEWS: their other set is drawn a few a frame, then read (nearFillStep).
// nearSet.y: 1 where those layers hold the maps the near views are of: with
// Near sky maps off they are not drawn, and stay unread until they are.
// nearSet.z: Sky light reach, studs from the eye (0, unlimited): see skyVisibility.
// sunInfo: the sun's map's own vec4, as info is the sky's eight's. farAt: the
// box those eight hold in a large place, its centre and half its width; w 0,
// the whole place (see SKY_FAR_BOX). whole, wholeInfo: the whole place's maps
// past that box, in skyWhole (see SKY_WHOLE_MAP).
struct SkyU { views: array<mat4x4f, 17>, info: vec4f, near: vec4f, nearAt: vec4f, probeAt: vec4f, nearSet: vec4f, coarse: vec4f, coarseFill: vec4f, sunInfo: vec4f, farAt: vec4f, whole: array<mat4x4f, ${SKY_VIEWS}>, wholeInfo: vec4f };
@group(0) @binding(6) var skyMaps: texture_depth_2d_array;
@group(0) @binding(26) var skyWhole: texture_depth_2d_array;
@group(0) @binding(7) var skyCompare: sampler_comparison;
@group(0) @binding(8) var<uniform> skyU: SkyU;
// 1 where the sun's map (k 8) sees p, with nothing between it and the sun; 1 off the map.
fn skySees(k: i32, p: vec3f) -> f32 { return skySeesIn(k, p, skyU.sunInfo); }
// As skySees, for a map whose texel and depth \`info\` gives.
fn skySeesIn(k: i32, p: vec3f, info: vec4f) -> f32 {
	let c = skyU.views[k] * vec4f(p, 1.0);
	// The near maps' layers are in the set being read; k keeps their view and taps.
	let layer = select(k, k + i32(skyU.nearSet.x), k >= ${SKY_NEAR_LAYER});
	let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z > 1.0) { return 1.0; }
	// Four taps SKY_SOFT studs apart, turned with k, so each direction's
	// shadow is soft and the eight blend into one shade (see SKY_SOFT).
	let a = f32(k) * 0.785;
	let spread = clamp(${SKY_SOFT}.0 / max(info.x, 1e-3), 1.0, 6.0) * info.z;
	let o = vec2f(cos(a), sin(a)) * spread;
	let q = vec2f(-o.y, o.x) * 0.5;
	let depth = c.z - info.y * 0.5;
	// The sun's map shades from any height; the sky's only from parts within
	// SKY_REACH above the camera, as Studio's do, which are all they hold:
	// what lies above it was left out as they were drawn (skyReachAt).
	return 0.25 * (textureSampleCompareLevel(skyMaps, skyCompare, uv + o, layer, depth) + textureSampleCompareLevel(skyMaps, skyCompare, uv - o, layer, depth) + textureSampleCompareLevel(skyMaps, skyCompare, uv + q, layer, depth) + textureSampleCompareLevel(skyMaps, skyCompare, uv - q, layer, depth));
}
// The whole place's map k past the far maps' box (SKY_WHOLE_MAP), a tap, as skySeesOne.
fn skyWholeSees(k: i32, p: vec3f) -> f32 {
	let c = skyU.whole[k] * vec4f(p, 1.0);
	let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z > 1.0) { return 1.0; }
	return textureSampleCompareLevel(skyWhole, skyCompare, uv, k, c.z - skyU.wholeInfo.y * 0.5);
}
// As skySeesIn with one tap, not four: Ambient lighting's Grid past the cells.
fn skySeesOne(k: i32, p: vec3f, info: vec4f) -> f32 {
	let c = skyU.views[k] * vec4f(p, 1.0);
	let layer = select(k, k + i32(skyU.nearSet.x), k >= ${SKY_NEAR_LAYER});
	let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z > 1.0) { return 1.0; }
	return textureSampleCompareLevel(skyMaps, skyCompare, uv, layer, c.z - info.y * 0.5);
}
// The place's lights: five vec4s each, see sceneLights; and which reach a
// cell of the world, by its hash, see lightGrid.
@group(0) @binding(9) var<storage, read> lightData: array<vec4f>;
@group(0) @binding(10) var<storage, read> lightTable: array<vec2u>;
@group(0) @binding(11) var<storage, read> lightIndex: array<u32>;
fn lightCell(p: vec3f) -> u32 {
	let c = vec3i(floor(p / 16.0));
	let h = (bitcast<u32>(c.x) * 73856093u) ^ (bitcast<u32>(c.y) * 19349663u) ^ (bitcast<u32>(c.z) * 83492791u);
	return h & ${LIGHT_TABLE - 1}u;
}
// What the place's lights add at p, on a face turned to n, before the albedo.
// Fitted to Studio's captures of each kind over a grey floor: a light keeps
// its strength out to 0.7 of its Range and is gone at it, a SpotLight's or
// SurfaceLight's cone eases from its middle to nothing at half its Angle, a
// SurfaceLight shines from the nearest point of its face, and Brightness 1
// adds 1.25, Brightness b, b to the 1.25 (sceneLights). A SurfaceLight's cone
// fitted again to boards round a face at Angles 15 to 180 (7 Dec 2026): the
// ease, from the nearest point, is Studio's within a few hundredths
// (cos squared of a quarter turn times the angle's share of half the Angle),
// and the face's area is lit whole, as here. Measured over a light
// and a dark floor at once, through this display curve, to 4.3 levels rms.
// Each light's highlight too, as a gloss of the material's: on SmoothPlastic
// Studio's is 0.55 of the light where it mirrors to the eye, four times the
// sun's, and sharper (gloss twice the material's), from the same captures.
struct Lamps { diffuse: vec3f, spec: vec3f };
fn partLights(p: vec3f, n: vec3f, v: vec3f, gloss: f32) -> Lamps {
	let b = lightTable[lightCell(p)];
	// The sums in half precision where the shader is built so: see HALF.
	var sum = hv3(0.0);
	var shine = hv3(0.0);
	for (var j = 0u; j < min(b.y, 64u); j++) {
		let k = lightIndex[b.x + j] * 5u;
		let a = lightData[k];
		let col = lightData[k + 1u];
		let d = lightData[k + 2u];
		// Only the kinds switched on are here: see lightsOfKinds.
		var at = a.xyz;
		var spread = 0.0;
		if (col.w > 1.5) {
			// Only in front of its face: a point on the face itself, as the part
			// the light is on, found the light's direction in rounding error.
			// As far from its face's plane as its Range: none of the face is
			// nearer, and its sides are not read (a baseplate's light, 1,500
			// studs below, was worked out at every pixel its hash held it).
			let h = dot(p - a.xyz, d.xyz);
			if (h < 0.05 || h >= a.w) { continue; }
			let su = lightData[k + 3u];
			let u = su.xyz;
			spread = su.w;
			let v = lightData[k + 4u].xyz;
			let off = p - a.xyz;
			at = a.xyz + u * clamp(dot(off, u) / max(dot(u, u), 1e-6), -1.0, 1.0) + v * clamp(dot(off, v) / max(dot(v, v), 1e-6), -1.0, 1.0);
		}
		let to = at - p;
		let dist = length(to);
		if (dist >= a.w) { continue; }
		let l = to / max(dist, 1e-4);
		// Soft (gridU.info.y): flat, a face lit whichever way it turns. Else
		// the cosine, and a SurfaceLight's spread (SURFACE_SPREAD) over the
		// distance: a face at right angles to a wide one is lit as Studio's.
		var k2 = select(
			clamp(dot(n, l) + spread / max(dist, 1e-4), 0.0, 1.0) * (1.0 - smoothstep(0.7, 1.0, dist / a.w)),
			softFall(dist / a.w),
			softLight(),
		);
		if (softLight() && col.w > 0.5 && col.w < 1.5) {
			k2 = k2 * softSpot(d.w);
		} else if (col.w > 0.5) {
			let c = dot(-l, d.xyz);
			if (c <= 0.0) { continue; }
			// Outside its cone: nothing more worked out. A cone of 0 degrees is
			// a thousandth of a radian, as the ease's: a SurfaceLight's still
			// lights what lies straight out from its face.
			let angle = coneAngle(c, -l, d.xyz, d.w);
			let half = max(d.w, 1e-3);
			if (angle >= half) { continue; }
			k2 = k2 * (1.0 - smoothstep(0.0, 1.0, angle / half));
		}
		let lit = hv3(col.rgb * k2);
		sum = sum + lit;
		// The highlight only where Light highlights is on, as gridLight's.
		if (has(${FEATURE_BIT.lightHighlights}u) && !softLight()) {
			shine = shine + lit * hf(pow(max(dot(n, normalize(l + v)), 0.0), gloss));
		}
	}
	return Lamps(vec3f(sum) * 1.25, vec3f(shine) * 1.25);
}
// The lights' light from the half-size pass (FEATURE_BIT.halfLamps): rgb
// the diffuse and the highlight, a the pass's distance from the eye.
@group(0) @binding(18) var lampLight: texture_2d<f32>;
@group(0) @binding(19) var lampShine: texture_2d<f32>;
// The half-size pass's surface direction, as n * 0.5 + 0.5: a sample is read
// only where it faces as the pixel does (lampAgrees).
@group(0) @binding(20) var lampNormal: texture_2d<f32>;
// The light grid (Light object grid): cascades round the camera (three, or
// more up to 64-stud cells: lightGridCascades), each
// LIGHT_GRID_CELLS a side, stacked along z. Each cell holds the light that
// arrives there from the light objects, alpha its luminance, and in gridB
// the luminance-weighted middle of where it comes from, from the cascade's
// middle over its extent, times that luminance, so cells blend as weights.
// info: x, whether the grid is on; y, Soft: light objects flat (partLights too).
// fade: each cascade's seconds since it was cleared after a jump while its
// cells ease in (see gridLight), -1 once they all have: four a vec4.
struct GridU { cascades: array<vec4f, ${LIGHT_GRID_CASCADES}>, info: vec4f, fade: array<vec4f, ${GRID_FADE_VECS}> };
@group(0) @binding(21) var<uniform> gridU: GridU;
// The light grid and Soft, in FEATURES where a pipeline is built for them (see
// WebGpuView.litFor): known when it compiles, so the code for the other is
// left out. The pipelines for every switch have LIT_ASK, and read gridU.
fn softLight() -> bool {
	if ((FEATURES & ${LIT_ASK}u) != 0u) { return gridU.info.y > 0.5; }
	return (FEATURES & ${LIT_SOFT}u) != 0u;
}
// Read wherever it is on, filled or not: a cell not yet filled gives no light
// (gridLamps), where every light was worked out at each pixel until the grid
// was filled. Known when a pipeline is built for it, so a part's pipeline
// with the grid on has no per-pixel loop but past the coarsest cascade.
fn gridRead() -> bool {
	if (gridOnly()) { return true; }
	if ((FEATURES & ${LIT_ASK}u) != 0u) { return gridU.info.x > 0.5; }
	return (FEATURES & ${LIT_GRID}u) != 0u;
}
// Built for parts inside the grid alone (LIT_GRID_ONLY): never in the
// pipelines for every switch, whose FEATURES has every bit.
fn gridOnly() -> bool {
	return FEATURES != 0xffffffffu && (FEATURES & ${LIT_GRID_ONLY}u) != 0u;
}
// A layer for each slice up and down, each cascade's LIGHT_GRID_CELLS in turn:
// a layer is read bilinearly across, four texels, where a 3D texture's read
// took eight, half of them weighing nothing at a slice's middle.
@group(0) @binding(22) var gridA: texture_3d<f32>;
@group(0) @binding(23) var gridB: texture_3d<f32>;
// Repeats across (u, v), so the grid wraps round; up and down (w) it wraps
// within a cascade's third, which a sampler cannot do: see gridLight.
@group(0) @binding(24) var gridSampler: sampler;
// Where p.y falls in a cascade's slices, wrapped round within its third, for
// the sampler to blend the slice below with the one above: the third's guard
// slice, a copy of its first, above its last. One read of each texture, where
// two layers each, blended here, took twice the sampling (canary.163-176).
fn gridDepth(k: u32, y: f32, size: f32) -> f32 {
	let n = i32(${LIGHT_GRID_CELLS});
	let f = y / size - 0.5;
	let low = floor(f);
	// n is a power of two: the mask wraps below zero too, without a division.
	let slice = f32((i32(low) & (n - 1)) + i32(k) * (n + 1));
	return (slice + 0.5 + (f - low)) / f32((n + 1) * ${LIGHT_GRID_CASCADES});
}
// A cascade's light at p, its cells blended, and where it comes from: the
// direction is worked out from p itself, so near one light each pixel has
// its own, and faces and corners keep their edges however large the cells.
// fade: how far its cells have eased in, 1 but while it fills after a jump.
struct GridLit { diffuse: vec3f, spec: vec3f, fade: f32 };
fn gridLight(k: u32, p: vec3f, n: vec3f, v: vec3f, gloss: f32) -> GridLit {
	let g = gridU.cascades[k];
	let extent = g.w * f32(${LIGHT_GRID_CELLS});
	// Where p's place in the world falls: across, wrapped by the sampler; up
	// and down, between two slices (gridDepth). gridLamps reads a cascade only
	// more than a cell inside it, so both slices are ones it holds.
	let at = vec3f(vec2f(p.x, p.z) / extent, gridDepth(k, p.y, g.w));
	let a = textureSampleLevel(gridA, gridSampler, at, 0.0);
	// While the cascade fills after a jump, each cell's light eases in over
	// GRID_FADE from when it was filled, its stamp in gridB's w: one cleared
	// (GRID_STAMP_EMPTY) none, one filled before (GRID_STAMP_DONE) all. A
	// branch on the uniform alone, so a steady grid reads gridB as before.
	let since = gridU.fade[k >> 2u][k & 3u];
	var fade = 1.0;
	var b = vec4f(0.0);
	if (since >= 0.0) {
		b = textureSampleLevel(gridB, gridSampler, at, 0.0);
		fade = clamp((since - b.w) * ${(1 / GRID_FADE).toFixed(1)}, 0.0, 1.0);
	}
	// Its luminance, the source's weight (alpha holds the spread's share).
	let lum = dot(a.rgb, vec3f(0.2126, 0.7152, 0.0722));
	if (lum <= 1e-5) { return GridLit(vec3f(0.0), vec3f(0.0), fade); }
	// Soft: flat, as Studio's, and no highlight; where it comes from is not read.
	if (softLight()) { return GridLit(a.rgb * 1.25, vec3f(0.0), fade); }
	if (since < 0.0) { b = textureSampleLevel(gridB, gridSampler, at, 0.0); }
	// The weighted source, each cell's from its own middle: near enough from
	// p's. Its way from p is the offset alone (p + o - p), not worked out
	// through the source; the same length floor as before (0.001).
	let to = b.xyz * (g.w / lum);
	let l = to * inverseSqrt(max(dot(to, to), 1e-6));
	// The cosine, and the SurfaceLights' spread onto faces turned from them,
	// their share weighed by their light: see partLights.
	let lit = a.rgb * clamp(dot(n, l) + a.a / lum, 0.0, 1.0);
	// The highlight only where Light highlights is on: in a pipeline built
	// for the switches, its pow is then left out.
	var shine = 0.0;
	if (has(${FEATURE_BIT.lightHighlights}u)) { shine = pow(max(dot(n, normalize(l + v)), 0.0), gloss); }
	return GridLit(lit * 1.25, lit * shine * 1.25, fade);
}
${GRID_LAMPS}
// Whether the half-size pass's sample at p stands for this pixel: at its
// distance from the eye, and facing within about 25 degrees of it. On
// distance alone, where two faces met a pixel took the light worked out for
// the other face, and the light stepped along the pass's pixels.
fn lampAgrees(p: vec2i, dist: f32, near: f32, n: vec3f) -> bool {
	if (abs(textureLoad(lampLight, p, 0).a - dist) >= near) { return false; }
	return dot(textureLoad(lampNormal, p, 0).xyz * 2.0 - 1.0, n) > 0.9;
}
// A pixel's lamp light: the four nearest of the half-size pass, weighted as
// bilinear filtering would, each only where it stands for this pixel
// (lampAgrees); where none does, as at an edge or a corner, worked out here.
fn lampsAt(i: VOut, n: vec3f, v: vec3f, gloss: f32) -> Lamps {
	if (gridRead()) { return gridLamps(i.world, n, v, gloss); }
	if (has(${FEATURE_BIT.halfLamps}u)) {
		let size = vec2i(textureDimensions(lampLight));
		// Half or a quarter of the frame across and down: its share from the two sizes.
		let at = i.clip.xy * (vec2f(size) / u.screen.xy) - 0.5;
		let base = vec2i(floor(at));
		let f = fract(at);
		let dist = length(u.camPos.xyz - i.world);
		let near = max(0.05, dist * 0.015);
		// The surface's own direction, as the pass stored it, not a pattern's bumps.
		let facing = normalize(i.normal);
		var diffuse = vec3f(0.0);
		var shine = vec3f(0.0);
		var total = 0.0;
		for (var k = 0; k < 4; k++) {
			let o = vec2i(k & 1, k >> 1u);
			let p = clamp(base + o, vec2i(0), size - vec2i(1));
			if (lampAgrees(p, dist, near, facing)) {
				let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
				diffuse = diffuse + textureLoad(lampLight, p, 0).rgb * w;
				shine = shine + textureLoad(lampShine, p, 0).rgb * w;
				total = total + w;
			}
		}
		if (total > 0.01) { return Lamps(diffuse / total, shine / total); }
	}
	return partLights(i.world, n, v, gloss);
}
// A pixel's share of the sky from the half-size pass (FEATURE_BIT.halfSky),
// read as lampsAt reads the lights: the four nearest that stand for this
// pixel (lampAgrees), weighted as bilinear filtering would; where none does,
// as at an edge or a corner, worked out here.
fn skyAt(i: VOut, n: vec3f) -> f32 {
	if (has(${FEATURE_BIT.halfSky}u)) {
		let size = vec2i(textureDimensions(lampLight));
		let at = i.clip.xy * (vec2f(size) / u.screen.xy) - 0.5;
		let base = vec2i(floor(at));
		let f = fract(at);
		let dist = length(u.camPos.xyz - i.world);
		let near = max(0.05, dist * 0.015);
		let facing = normalize(i.normal);
		var sky = 0.0;
		var total = 0.0;
		for (var k = 0; k < 4; k++) {
			let o = vec2i(k & 1, k >> 1u);
			let p = clamp(base + o, vec2i(0), size - vec2i(1));
			if (lampAgrees(p, dist, near, facing)) {
				let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
				sky = sky + textureLoad(lampShine, p, 0).a * w;
				total = total + w;
			}
		}
		if (total > 0.01) { return sky / total; }
	}
	return skyVisibility(i.world, n);
}
// The sun's shadow from the half-size pass (FEATURE_BIT.halfSun), read as
// skyAt reads the sky's: the four nearest that stand for this pixel, weighted
// as bilinear filtering would; where none does, looked up here. Sun shadows'
// lookups at every pixel were most of their cost on an iPad at Native
// (shadow review, 1 Dec 2026): Sun shadow resolution, Full by default.
fn sunAt(i: VOut, n: vec3f) -> f32 {
	if (has(${FEATURE_BIT.halfSun}u)) {
		let size = vec2i(textureDimensions(lampLight));
		let at = i.clip.xy * (vec2f(size) / u.screen.xy) - 0.5;
		let base = vec2i(floor(at));
		let f = fract(at);
		let dist = length(u.camPos.xyz - i.world);
		let near = max(0.05, dist * 0.015);
		let facing = normalize(i.normal);
		var sun = 0.0;
		var total = 0.0;
		for (var k = 0; k < 4; k++) {
			let o = vec2i(k & 1, k >> 1u);
			let p = clamp(base + o, vec2i(0), size - vec2i(1));
			if (lampAgrees(p, dist, near, facing)) {
				let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
				sun = sun + textureLoad(lampNormal, p, 0).a * w;
				total = total + w;
			}
		}
		if (total > 0.01) { return sun / total; }
	}
	return sunSees(i.world, n);
}
// The Rendering panel's heatmaps: the lights p is tested against, as
// partLights walks them; those that reach it; and those weighed by how
// strongly, by Range and cone as partLights eases them.
fn lightWork(p: vec3f, n: vec3f) -> vec3f {
	let b = lightTable[lightCell(p)];
	let tested = min(b.y, 64u);
	var reached = 0.0;
	var weight = 0.0;
	for (var j = 0u; j < tested; j++) {
		let k = lightIndex[b.x + j] * 5u;
		let a = lightData[k];
		let col = lightData[k + 1u];
		let d = lightData[k + 2u];
		var at = a.xyz;
		if (col.w > 1.5) {
			let h = dot(p - a.xyz, d.xyz);
			if (h < 0.05 || h >= a.w) { continue; }
			let su = lightData[k + 3u].xyz;
			let sv = lightData[k + 4u].xyz;
			let off = p - a.xyz;
			at = a.xyz + su * clamp(dot(off, su) / max(dot(su, su), 1e-6), -1.0, 1.0) + sv * clamp(dot(off, sv) / max(dot(sv, sv), 1e-6), -1.0, 1.0);
		}
		let to = at - p;
		let dist = length(to);
		if (dist >= a.w || dot(n, to) <= 0.0) { continue; }
		var strength = 1.0 - smoothstep(0.7, 1.0, dist / a.w);
		if (col.w > 0.5) {
			let c = dot(-to / max(dist, 1e-4), d.xyz);
			if (c <= cos(d.w)) { continue; }
			strength = strength * (1.0 - smoothstep(0.0, 1.0, coneAngle(c, -to / max(dist, 1e-4), d.xyz, d.w) / max(d.w, 1e-3)));
		}
		reached = reached + 1.0;
		weight = weight + strength;
	}
	return vec3f(f32(tested), reached, weight);
}
// The lights tested at p, blended between the eight cells nearest, for the
// linear render heatmap: one cell's list against the next is a step otherwise.
fn testedSmooth(p: vec3f) -> f32 {
	let q = p / 16.0 - 0.5;
	let c = floor(q);
	let f = q - c;
	var sum = 0.0;
	for (var k = 0u; k < 8u; k++) {
		let o = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32((k >> 2u) & 1u));
		let w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * mix(1.0 - f.z, f.z, o.z);
		sum = sum + w * f32(min(lightTable[lightCell((c + o + 0.5) * 16.0)].y, 64u));
	}
	return sum;
}
// A pixel's share of what shows white: for the render heatmap, its estimated
// work in texture reads and light tests; for the lighting heatmap, the
// lights that reach it.
fn heat(i: VOut) -> f32 {
	// Overdraw: one share for each surface drawn.
	if (u.debug.w > 0.5 && u.debug.w < 1.5) { return ${1 / OVERDRAW_FULL}; }
	let row = i.look & 255u;
	let a = u.mats[row * 3u];
	let b = u.mats[row * 3u + 1u];
	let n = normalize(i.normal);
	let blend = u.debug.z > 0.5;
	if (u.debug.x > 5.5) {
		let lw = lightWork(i.world, n);
		return select(lw.y, lw.z, blend) / ${LIGHTS_FULL}.0;
	}
	// The surface, its colour and the haze; a pattern's noise; a texture.
	var cost = 2.0;
	if (a.w > 0.0) { cost = cost + 2.0; }
	if (b.w > 0.5) { cost = cost + 1.0; }
	if (b.y > 0.5 && b.y < 1.5) { return cost / ${COST_FULL}.0; }
	// The sky's maps, two taps of eight; the sun's eight taps; the sky's
	// reflection; then each light tested, and more for each that reaches.
	cost = cost + 7.0;
	let w = lightWork(i.world, n);
	if (blend) { return (cost + testedSmooth(i.world) + w.z * 1.5) / ${COST_FULL}.0; }
	return (cost + w.x + w.y * 1.5) / ${COST_FULL}.0;
}
// How much of the sky reaches p, on a face turned to n: the share of the maps that see it.
// The lighting cells round the near maps' centre: see SKY_CELL.
@group(0) @binding(14) var skyCells: texture_3d<f32>;
@group(0) @binding(15) var skyCellSampler: sampler;
fn cellOrigin() -> vec3f { return skyU.nearAt.xyz - vec3f(${(SKY_CELLS[0] * SKY_CELL) / 2}.0, ${(SKY_CELLS[1] * SKY_CELL) / 2}.0, ${(SKY_CELLS[2] * SKY_CELL) / 2}.0); }
// Ambient lighting's Grid past the lighting cells: the coarse cells (see
// SKY_COARSE_SIZE, skyU.coarse their first corner, w they are filled), read
// half a cell out from the face, easing to the maps a tap each at their edge.
@group(0) @binding(25) var skyCoarse: texture_3d<f32>;
// The maps are called from one place on each path: each call is inlined
// whole, and skyVisibility reached them through a dozen (skyFar three times
// over, and the maps besides), which canary.207's whole-place loop made the
// A12X pay about 3.5 ms a frame for at Native, never run or not. coarse: the
// coarse cells are read at all (Thin walls block sky off: the maps alone).
fn skyFarAt(p: vec3f, n: vec3f, coarse: bool) -> f32 {
	var seen = 1.0;
	var k = 0.0;
	if (coarse && skyU.coarse.w > 0.5) {
		let uvw = (p + n * vec3f(${SKY_COARSE_SIZE[0] / 2}.0, ${SKY_COARSE_SIZE[1] / 2}.0, ${SKY_COARSE_SIZE[2] / 2}.0) - skyU.coarse.xyz) / vec3f(${SKY_COARSE_CELLS[0] * SKY_COARSE_SIZE[0]}.0, ${SKY_COARSE_CELLS[1] * SKY_COARSE_SIZE[1]}.0, ${SKY_COARSE_CELLS[2] * SKY_COARSE_SIZE[2]}.0);
		if (all(uvw >= vec3f(0.0)) && all(uvw <= vec3f(1.0))) {
			seen = textureSampleLevel(skyCoarse, skyCellSampler, vec3f(uvw.x, uvw.z, uvw.y), 0.0).r;
			// Eased to the maps over SKY_COARSE_BAND studs in from the sides, past the reach.
			let e = min(uvw, vec3f(1.0) - uvw) * vec3f(${SKY_COARSE_EDGE});
			k = smoothstep(0.0, 1.0, min(e.x, min(e.y, e.z)));
		}
	}
	if (k >= 1.0) { skyPath = 3.0; return seen; }
	skyPath = 4.0;
	return mix(skyVisibilityMapsAt(p, n, true), seen, k);
}
${SKY_REACH_WGSL}
// Which way skyVisibility found a pixel's share, for the Sky light path view
// (debug.w 4; SKY_PATH_TINTS): 1 open past the reach, 2 the lighting cells,
// 3 the coarse cells, 4 the maps, 5 the cells blending into the maps. Set as
// it goes, read only by that view.
var<private> skyPath: f32;
fn skyPathTint(c: vec3f) -> vec3f {
	var t = vec3f(0.5);
	if (skyPath > 4.5) { t = vec3f(${SKY_PATH_TINTS[4][0].join(", ")}); }
	else if (skyPath > 3.5) { t = vec3f(${SKY_PATH_TINTS[3][0].join(", ")}); }
	else if (skyPath > 2.5) { t = vec3f(${SKY_PATH_TINTS[2][0].join(", ")}); }
	else if (skyPath > 1.5) { t = vec3f(${SKY_PATH_TINTS[1][0].join(", ")}); }
	else if (skyPath > 0.5) { t = vec3f(${SKY_PATH_TINTS[0][0].join(", ")}); }
	return mix(c, t, 0.6);
}
// How much of the sky reaches p: the maps', and at least what the lighting
// cells round it see, blended between their middles, as Studio's lighting is.
fn skyVisibility(p: vec3f, n: vec3f) -> f32 {
	// Sky light reach (nearSet.z, studs; 0 unlimited): past it open sky, no
	// lookup. On an A12X at Level 21 outdoors the lookups were 11 to 16 ms of
	// a 25 ms place pass (Dec 2026), and Studio's screen captures of
	// exteriors look the same without the sky's shade, which shows under roofs
	// and in rooms near the camera. Eased over a band (skyReachOpen): no ring.
	var open = 0.0;
	if (skyU.nearSet.z > 0.0) {
		open = skyReachOpen(distance(p, u.camPos.xyz), skyU.nearSet.z);
		if (open >= 1.0) { skyPath = 1.0; return 1.0; }
	}
	// Fixed when the pipeline is built for its switches (litFor), so Grid's
	// holds none of Realtime's taps; the pipeline for every switch asks each frame.
	let cheap = select(has(${FEATURE_BIT.skyGrid}u), (FEATURES & ${FEATURE_BIT.skyGrid}u) != 0u, FEATURES != 0xffffffffu);
	// Thin walls block sky: the maps, a tap each in Grid; the cells let it through.
	let cells = has(${FEATURE_BIT.leak}u);
	var seen = 0.0;
	var k = 0.0;
	if (cells && skyU.near.w > 0.5) {
		// Read half a cell out from the face, where the light it gathers is.
		let uvw = (p + n * ${SKY_CELL / 2}.0 - cellOrigin()) / vec3f(${SKY_CELLS[0] * SKY_CELL}.0, ${SKY_CELLS[1] * SKY_CELL}.0, ${SKY_CELLS[2] * SKY_CELL}.0);
		if (all(uvw >= vec3f(0.0)) && all(uvw <= vec3f(1.0))) {
			seen = textureSampleLevel(skyCells, skyCellSampler, vec3f(uvw.x, uvw.z, uvw.y), 0.0).r * ${SKY_LEAK.toFixed(3)};
			// Studio's sky light is its cells', blended between their middles, so a
			// beam overhead casts no sharp sky shadow: the cells' alone, then, easing
			// to the maps at the cells' edge. The maps are read only where they show.
			let edge = min(min(uvw.x, 1.0 - uvw.x), min(min(uvw.y, 1.0 - uvw.y), min(uvw.z, 1.0 - uvw.z)));
			// Grid eases over a narrower band: the maps and the cells both read there.
			k = smoothstep(0.0, select(0.08, 0.03, cheap), edge);
		}
	}
	if (k >= 1.0) { skyPath = 2.0; return mix(seen, 1.0, open); }
	// Past the cells, or with none: Grid's coarse cells (with the cells on) and
	// maps a tap each, or the maps whole; each called once, see skyFarAt.
	var far: f32;
	if (cheap) { far = skyFarAt(p, n, cells); } else { skyPath = 4.0; far = skyVisibilityMapsAt(p, n, false); }
	if (k > 0.0) { skyPath = 5.0; }
	return mix(mix(far, seen, k), 1.0, open);
}
// A lighting cell: the share of the sky its middle sees, a slice of cells a draw.
struct CellOut { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) slice: u32 };
@vertex fn vsCell(@builtin(vertex_index) i: u32, @builtin(instance_index) s: u32) -> CellOut {
	var o: CellOut;
	let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	o.pos = vec4f(q * 2.0 - 1.0, 0.0, 1.0);
	o.slice = s;
	return o;
}
@fragment fn fsCell(c: CellOut) -> @location(0) vec4f {
	let cell = vec3f(floor(c.pos.x), f32(c.slice), floor(c.pos.y));
	let p = cellOrigin() + (cell + 0.5) * ${SKY_CELL}.0;
	// The light a cell gathers from its neighbours as well as its middle.
	var sum = 0.0;
	for (var x = -1; x <= 1; x++) {
		for (var y = -1; y <= 1; y++) {
			for (var z = -1; z <= 1; z++) {
				sum = sum + skyVisibilityMaps(p + vec3f(f32(x), f32(y), f32(z)) * ${SKY_CELL}.0, vec3f(0.0, 1.0, 0.0));
			}
		}
	}
	return vec4f(sum / 27.0, 0.0, 0.0, 1.0);
}
// The cells as fsCell finds them, in two steps and a 27th of its samples of
// the maps: each cell's own share, once, with a cell's border round them, as
// the average reaches a cell out; then each cell the average of its own and
// its 26 neighbours', read back. Eight slices a draw, each its own target.
// The cells worth filling (see cellSpans): the rest the open sky, the maps not read.
@group(1) @binding(0) var cellMask: texture_3d<f32>;
fn cellOwn(x: f32, y: f32, z: f32) -> vec4f {
	if (textureLoad(cellMask, vec3i(i32(x) + 1, i32(z) + 1, i32(y) + 1), 0).r < 0.5) {
		return vec4f(1.0, 0.0, 0.0, 1.0);
	}
	let p = cellOrigin() + (vec3f(x, y, z) + 0.5) * ${SKY_CELL}.0;
	return vec4f(skyVisibilityMaps(p, vec3f(0.0, 1.0, 0.0)), 0.0, 0.0, 1.0);
}
// A coarse cell (see SKY_COARSE_SIZE): the share of the sky its middle sees, from every map and tap.
@fragment fn fsCoarse(c: CellOut) -> @location(0) vec4f {
	let cell = vec3f(floor(c.pos.x), f32(c.slice), floor(c.pos.y));
	if (textureLoad(cellMask, vec3i(i32(cell.x), i32(cell.z), i32(cell.y)), 0).r < 0.5) {
		return vec4f(1.0, 0.0, 0.0, 1.0);
	}
	// The cells being filled, not those read: see SKY_COARSE_SLICES.
	let p = skyU.coarseFill.xyz + (cell + 0.5) * vec3f(${SKY_COARSE_SIZE[0]}.0, ${SKY_COARSE_SIZE[1]}.0, ${SKY_COARSE_SIZE[2]}.0);
	return vec4f(skyVisibilityMaps(p, vec3f(0.0, 1.0, 0.0)), 0.0, 0.0, 1.0);
}
struct Cells8 { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec4f, @location(5) f: vec4f, @location(6) g: vec4f, @location(7) h: vec4f };
@fragment fn fsCellOwn(c: CellOut) -> Cells8 {
	// Texel (x, z, y) holds cell (x - 1, y - 1, z - 1).
	let x = floor(c.pos.x) - 1.0;
	let z = floor(c.pos.y) - 1.0;
	let y = f32(c.slice * 8u) - 1.0;
	var o: Cells8;
	o.a = cellOwn(x, y + 0.0, z);
	o.b = cellOwn(x, y + 1.0, z);
	o.c = cellOwn(x, y + 2.0, z);
	o.d = cellOwn(x, y + 3.0, z);
	o.e = cellOwn(x, y + 4.0, z);
	o.f = cellOwn(x, y + 5.0, z);
	o.g = cellOwn(x, y + 6.0, z);
	o.h = cellOwn(x, y + 7.0, z);
	return o;
}
@group(1) @binding(1) var cellsOwn: texture_3d<f32>;
// Sky through thin walls: the cells' own shares spread sideways (see SKY_SPREAD).
@group(1) @binding(2) var cellsFill: texture_3d<f32>;
fn cellSpread(x: i32, y: i32, z: i32) -> vec4f {
	let own = textureLoad(cellsOwn, vec3i(x, z, y), 0).r;
	let f = textureLoad(cellsFill, vec3i(x, z, y), 0).r;
	let open = 1.0 - f * f;
	let dims = vec3i(textureDimensions(cellsOwn));
	var best = 0.0;
	for (var k = 0; k < 4; k++) {
		let n = vec3i(x + select(select(0, -1, k == 1), 1, k == 0), z + select(select(0, -1, k == 3), 1, k == 2), y);
		if (any(n < vec3i(0)) || any(n >= dims)) { continue; }
		let nf = textureLoad(cellsFill, n, 0).r;
		best = max(best, textureLoad(cellsOwn, n, 0).r * (1.0 - nf * nf));
	}
	return vec4f(max(own, ${SKY_SPREAD[0]} * best * open), 0.0, 0.0, 1.0);
}
@fragment fn fsCellSpread(c: CellOut) -> Cells8 {
	let x = i32(c.pos.x);
	let z = i32(c.pos.y);
	let y = i32(c.slice * 8u);
	var o: Cells8;
	o.a = cellSpread(x, y + 0, z);
	o.b = cellSpread(x, y + 1, z);
	o.c = cellSpread(x, y + 2, z);
	o.d = cellSpread(x, y + 3, z);
	o.e = cellSpread(x, y + 4, z);
	o.f = cellSpread(x, y + 5, z);
	o.g = cellSpread(x, y + 6, z);
	o.h = cellSpread(x, y + 7, z);
	return o;
}
fn cellAround(x: i32, y: i32, z: i32) -> vec4f {
	var sum = 0.0;
	for (var dx = 0; dx <= 2; dx++) {
		for (var dy = 0; dy <= 2; dy++) {
			for (var dz = 0; dz <= 2; dz++) {
				sum = sum + textureLoad(cellsOwn, vec3i(x + dx, z + dz, y + dy), 0).r;
			}
		}
	}
	return vec4f(sum / 27.0, 0.0, 0.0, 1.0);
}
// Sky through thin walls: a cell's own share and its 26 neighbours' at
// SKY_SPREAD[2] each, so the spread's edge is kept (see SKY_SPREAD).
fn cellBlend(x: i32, y: i32, z: i32) -> vec4f {
	var sum = 0.0;
	for (var dx = 0; dx <= 2; dx++) {
		for (var dy = 0; dy <= 2; dy++) {
			for (var dz = 0; dz <= 2; dz++) {
				sum = sum + textureLoad(cellsOwn, vec3i(x + dx, z + dz, y + dy), 0).r;
			}
		}
	}
	let own = textureLoad(cellsOwn, vec3i(x + 1, z + 1, y + 1), 0).r;
	let w = ${SKY_SPREAD[2]};
	return vec4f((own + w * (sum - own)) / (1.0 + 26.0 * w), 0.0, 0.0, 1.0);
}
@fragment fn fsCellBlend(c: CellOut) -> Cells8 {
	let x = i32(c.pos.x);
	let z = i32(c.pos.y);
	let y = i32(c.slice * 8u);
	var o: Cells8;
	o.a = cellBlend(x, y + 0, z);
	o.b = cellBlend(x, y + 1, z);
	o.c = cellBlend(x, y + 2, z);
	o.d = cellBlend(x, y + 3, z);
	o.e = cellBlend(x, y + 4, z);
	o.f = cellBlend(x, y + 5, z);
	o.g = cellBlend(x, y + 6, z);
	o.h = cellBlend(x, y + 7, z);
	return o;
}
@fragment fn fsCellAround(c: CellOut) -> Cells8 {
	let x = i32(c.pos.x);
	let z = i32(c.pos.y);
	let y = i32(c.slice * 8u);
	var o: Cells8;
	o.a = cellAround(x, y + 0, z);
	o.b = cellAround(x, y + 1, z);
	o.c = cellAround(x, y + 2, z);
	o.d = cellAround(x, y + 3, z);
	o.e = cellAround(x, y + 4, z);
	o.f = cellAround(x, y + 5, z);
	o.g = cellAround(x, y + 6, z);
	o.h = cellAround(x, y + 7, z);
	return o;
}
// Every direction, every tap: the lighting cells are filled from this.
fn skyVisibilityMaps(p: vec3f, n: vec3f) -> f32 { return skyVisibilityMapsAt(p, n, false); }
// cheap: Ambient lighting's Grid, four directions a tap each (see FEATURE_BIT.skyGrid).
fn skyVisibilityMapsAt(p: vec3f, n: vec3f, cheap: bool) -> f32 {
	if (skyU.info.w < 0.5 || !has(${FEATURE_BIT.skyShadows}u)) { return 1.0; }
	// Near the camera the near maps, a texel well under a wall's width; the
	// whole place's further off, blended over the box's last quarter.
	var edge = 2.0;
	if (skyU.near.w > 0.5 && skyU.nearSet.y > 0.5 && has(${FEATURE_BIT.nearSky}u)) {
		let off = abs(p - skyU.nearAt.xyz);
		edge = max(off.x, max(off.y, off.z)) / skyU.nearAt.w;
	}
	// The near maps where edge < 1, the whole place's where edge >= 0.75: one
	// loop over all sixteen, so the lookup is written once rather than once a
	// loop, which a tablet's GPU pays for whether or not it is run.
	let qn = p + n * skyU.near.x * 1.5;
	let q = p + n * skyU.info.x * 1.5;
	// In a large place the far maps hold a box round the camera (SKY_FAR_BOX):
	// towards its sides they ease to the whole place's maps (SKY_WHOLE_MAP),
	// read past them, a tap a direction.
	var past = 0.0;
	if (skyU.farAt.w > 0.5) {
		let fo = abs(p - skyU.farAt.xyz);
		past = smoothstep(${SKY_FAR_EASE}, 1.0, max(max(fo.x, fo.z) / skyU.farAt.w, fo.y / ${SKY_FAR_TALL}.0));
	}
	let nearOn = edge < 1.0;
	let farOn = edge >= 0.75 && past < 1.0;
	var near = 0.0;
	var seen = 0.0;
	// Far sky light in one lookup: each set's straight-up map alone, a tap.
	// Never in the pipelines for every switch, which fill the lighting cells.
	let one = FEATURES != 0xffffffffu;
	for (var j = 0; j < 16; j++) {
		let isNear = j < 8;
		if ((isNear && !nearOn) || (!isNear && !farOn)) { continue; }
		if (one && (j & 7) != 0) { continue; }
		if (cheap && (j & 1) == 1) { continue; }
		let kk = select(j - 8, ${SKY_NEAR_LAYER} + j, isNear);
		let pp = select(q, qn, isNear);
		let info = select(skyU.info, skyU.near, isNear);
		var s: f32;
		if (cheap || one) { s = skySeesOne(kk, pp, info); } else { s = skySeesIn(kk, pp, info); }
		// One way alone is the whole share; Grid's three of the seven round stand for them all.
		s = s * select(select(${SKY_COUNTS.round}, ${((SKY_COUNTS.round * 7) / 3).toFixed(4)}, cheap), select(${SKY_COUNTS.up}, 1.0, one), (j & 7) == 0);
		if (isNear) { near = near + s; } else { seen = seen + s; }
	}
	near = min(near, 1.0);
	seen = min(seen, 1.0);
	if (past > 0.0) {
		let qw = p + n * skyU.wholeInfo.x * 1.5;
		var whole = 0.0;
		for (var j = 0; j < ${SKY_VIEWS}; j++) {
			if (one && j != 0) { continue; }
			if (cheap && (j & 1) == 1) { continue; }
			whole = whole + skyWholeSees(j, qw) * select(select(${SKY_COUNTS.round}, ${((SKY_COUNTS.round * 7) / 3).toFixed(4)}, cheap), select(${SKY_COUNTS.up}, 1.0, one), j == 0);
		}
		seen = mix(seen, min(whole, 1.0), past);
	}
	if (edge < 0.75) { return near; }
	if (edge >= 1.0) { return seen; }
	return mix(near, seen, smoothstep(0.75, 1.0, edge));
}
// Whether the sun reaches p: its own map, four taps a texel apart.
// The sun's shadow near the camera, sharp close by: see cascadeBlock.
// soft: the soft cascade's reach, texel, blur (studs) and its map's share of the layer: see SOFT_AT.
// soft2: the soft map's depth range in studs, whether its back faces' map is beside it (SOFT_LEAK),
// and 1 for Simpler sun shadows' one lookup in a sharp cascade.
// fade: where the sun's shadows start to fade out, in studs from the camera, and where they are gone
// (0, they go on): see FADE_AT.
struct CascU { views: array<mat4x4f, 3>, far: vec4f, texel: vec4f, softView: mat4x4f, soft: vec4f, soft2: vec4f, fade: vec4f };
@group(0) @binding(12) var sunMaps: texture_depth_2d_array;
@group(0) @binding(13) var<uniform> cascU: CascU;
// The first four round the edge, one each way, so they can stand for all eight (see cascadeSees).
var<private> POISSON: array<vec2f, 8> = array<vec2f, 8>(
	vec2f(-0.840, -0.074), vec2f(0.962, -0.195), vec2f(-0.203, 0.621), vec2f(0.185, -0.893),
	vec2f(-0.326, -0.406), vec2f(-0.696, 0.457), vec2f(0.473, -0.480), vec2f(0.519, 0.767));
// Cascade k's share of the sun reaching p: eight taps over ShadowSoftness's width,
// or four where those four agree, as they do wherever p is plainly in sun or shade.
fn softCascade() -> bool {
	return (FEATURES & ${LIT_SOFT_CASCADE}u) != 0u;
}
// Simpler sun shadows (LIT_SUN_SIMPLE): never in the pipelines for every
// switch, whose FEATURES has every bit.
fn sunSimple() -> bool {
	return FEATURES != 0xffffffffu && (FEATURES & ${LIT_SUN_SIMPLE}u) != 0u;
}
// The soft cascade lets the sun through a thin part (SOFT_LEAK): its
// thickness the back faces' depth less the front's, beside them. uv: in its layer.
fn softThrough(seen: f32, uv: vec2f) -> f32 {
	if ((FEATURES & ${LIT_SOFT_LEAK}u) == 0u || cascU.soft2.y < 0.5 || seen >= 0.999) { return seen; }
	let dims = vec2f(textureDimensions(sunMaps));
	let t = vec2i(uv * dims);
	let front = textureLoad(sunMaps, t, 3, 0);
	let back = textureLoad(sunMaps, t + vec2i(i32(round(cascU.soft.w * dims.x)), 0), 3, 0);
	let thick = (back - front) * cascU.soft2.x;
	// A face drawn both ways (no thickness), or no back face found: no light through.
	if (back < 1.0 && thick > 0.1) {
		let through = clamp(1.0 - thick / ${SOFT_LEAK.toFixed(2)}, 0.0, 1.0);
		return seen + (1.0 - seen) * through * through;
	}
	return seen;
}
fn cascadeSees(k: i32, p: vec3f, n: vec3f) -> f32 {
	// k 3: the soft cascade, its map a corner of the fourth layer (SOFT_AT);
	// in the pipelines built for a level with one (LIT_SOFT_CASCADE).
	let soft = softCascade() && k == 3;
	let texel = select(cascU.texel[min(k, 2)], cascU.soft.y, soft);
	// Pushed out along the normal by a texel or so, less where the sun is
	// square on, so a shadow cast from a few studs away is not lost.
	let l = normalize(u.sun.xyz);
	let slope = sqrt(max(1.0 - dot(n, l) * dot(n, l), 0.0));
	let at = vec4f(p + n * texel * (0.5 + slope), 1.0);
	var c = cascU.softView * at;
	if (!soft) { c = cascU.views[k] * at; }
	var uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	if (soft) { uv = uv * cascU.soft.w; }
	// Simpler sun shadows from Level 10 up (soft2.z): a sharp cascade's one
	// lookup, the map's own four-texel compare, rather than four over
	// ShadowSoftness's width. Each lookup took about 1 ms of an A12X's GPU at
	// Native (3 Dec 2026), and the one is closer to Studio's edges by the
	// developer's eye. Not the soft cascade's: its blur is Studio's far softness.
	if (cascU.soft2.z > 0.5 && !soft) { return textureSampleCompareLevel(sunMaps, skyCompare, uv, k, c.z - 0.00005); }
	// ShadowSoftness's width (the soft cascade's own blur), and never under a
	// texel and a half, so the map's texels blur into a straight edge rather than steps.
	let r = max(select(cascU.far.w, cascU.soft.z, soft) / texel, 1.5) / f32(textureDimensions(sunMaps).x);
	var seen = 0.0;
	for (var j = 0; j < 4; j++) {
		seen = seen + textureSampleCompareLevel(sunMaps, skyCompare, uv + POISSON[j] * r, k, c.z - 0.00005);
	}
	// Only a shadow's soft edge takes the other four; none with Simpler sun shadows.
	if (sunSimple() || seen < 0.001 || seen > 3.999) {
		seen = seen / 4.0;
	} else {
		for (var j = 4; j < 8; j++) {
			seen = seen + textureSampleCompareLevel(sunMaps, skyCompare, uv + POISSON[j] * r, k, c.z - 0.00005);
		}
		seen = seen / 8.0;
	}
	if (soft) { seen = softThrough(seen, uv); }
	return seen;
}
fn sunSees(p: vec3f, n: vec3f) -> f32 {
	if (skyU.info.w < 0.5 || cascU.texel.w > 1.5) { return 1.0; }
	let d = length(p - u.camPos.xyz);
	// Studio's levels draw no sun shadow past a distance from the camera
	// (cascU.fade, fitted to its screen captures: see quality.ts's
	// SHADOW_END): past it no map is looked up at all, and up to it the
	// shadow fades out. One call still, for the lookups' sake.
	if (cascU.fade.y > 0.0 && d >= cascU.fade.y) { return 1.0; }
	let seen = sunSeesAt(p, n, d);
	if (cascU.fade.y > 0.0) {
		return mix(seen, 1.0, clamp((d - cascU.fade.x) / max(cascU.fade.y - cascU.fade.x, 0.001), 0.0, 1.0));
	}
	return seen;
}
fn sunSeesAt(p: vec3f, n: vec3f, d: f32) -> f32 {
	if (cascU.texel.w > 0.5) {
		// One call, the cascade chosen first: written once, not once a cascade,
		// which a tablet's GPU pays for in every pixel whichever is taken.
		// Past them, the soft cascade (3) where the level has one.
		if (d < cascU.far.z || (softCascade() && d < cascU.soft.x)) {
			let k = select(select(select(3, 2, d < cascU.far.z), 1, d < cascU.far.y), 0, d < cascU.far.x);
			return cascadeSees(k, p, n);
		}
	}
	if (!has(${FEATURE_BIT.farShadows}u)) { return 1.0; }
	let q = p + n * skyU.sunInfo.x * 1.5;
	let s = skyU.sunInfo.x * 0.5;
	// The four corners, (s, s), (-s, s), (s, -s) and (-s, -s), in a loop for the same reason.
	// Simpler sun shadows: one tap a corner (skySeesOne) rather than four.
	var sum = 0.0;
	for (var j = 0; j < 4; j++) {
		let corner = q + vec3f(select(-s, s, (j & 1) == 0), 0.0, select(-s, s, j < 2));
		if (sunSimple()) { sum = sum + skySeesOne(8, corner, skyU.sunInfo); }
		else { sum = sum + skySees(8, corner); }
	}
	return 0.25 * sum;
}
struct VIn {
	@location(0) pos: vec3f, @location(1) nrm: vec3f,
	@location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f,
	@location(6) colour: vec4f, @location(7) id: u32, @location(8) look: u32,
};
struct VOut {
	// Invariant: the depth pre-pass and the lit pass must land on the very same depths.
	@builtin(position) @invariant clip: vec4f, @location(0) colour: vec3f, @location(1) @interpolate(flat) id: u32,
	@location(2) world: vec3f, @location(3) normal: vec3f,
	@location(4) alpha: f32, @location(5) @interpolate(flat) look: u32,
	@location(6) local: vec3f, @location(7) lnormal: vec3f,
	// Terrain's (vsTerrain): its triangle's second and third looks, the first
	// word's bit 24 set where they differ from its own. 0 for a part.
	@location(8) @interpolate(flat) blend: vec2u,
};
@vertex fn vs(v: VIn) -> VOut { return shade(v); }
// Terrain in its own pipelines (WebGpuView.terrainPairFor): each vertex's
// blend words (terrainBlocks.ts's packBlock), its corner of a triangle whose
// materials differ as a weight in lnormal, which terrain's own surface does
// not read, and the triangle's other looks, flat. Terrain's local is its
// world; a skirt's moved world is lit, its true one is drawn.
@vertex fn vsTerrain(v: VIn, @location(9) blend: vec2u) -> VOut {
	var o = shade(v);
	// A skirt's lower vertex (SKIRT_SHIFT): lit as the surface above it, where
	// it hangs from, not in the ground's shadow. Its depth is the clip's alone.
	let skirt = blend.y >> 24u;
	if (skirt > 0u) {
		o.world = o.world + o.normal * f32(8u << ((skirt & 7u) - 1u)) * (1.0 - f32(skirt >> 3u) / 32.0);
		o.local = o.world;
	}
	let corner = blend.x >> 24u;
	// A blade of terrain's grass (terrainGrass.ts's BLADE_BIT): its normal
	// turned with its tuft's row, as a part's is; a block's row turns nothing.
	if (corner == 3u && (blend.y & ${BLADE_BIT}u) != 0u) {
		let s = vec3f(length(v.c0), length(v.c1), length(v.c2));
		o.normal = normalize(mat3x3f(v.c0, v.c1, v.c2) * (o.normal / max(s * s, vec3f(1e-6))));
	}
	o.lnormal = vec3f(select(0.0, 1.0, corner == 0u || corner == 3u), select(0.0, 1.0, corner == 1u), select(0.0, 1.0, corner == 2u));
	o.blend = vec2u((blend.x & 0xffffffu) | select(1u << 24u, 0u, corner == 3u), blend.y);
	return o;
}
// A face of the reflection cube: the parts as the camera's view lights them,
// seen from the cube's middle. See drawReflections.
struct ReflU { viewProj: mat4x4f };
@group(1) @binding(0) var<uniform> reflU: ReflU;
@vertex fn vsRefl(v: VIn) -> VOut {
	var o = shade(v);
	o.clip = reflU.viewProj * vec4f(o.world, 1.0);
	return o;
}
@fragment fn fsRefl(i: VOut) -> @location(0) vec4f { return vec4f(surface(i).rgb, 1.0); }
// The half-size pass: each solid part's lights at half the frame's pixels,
// as surface() works them out, its distance from the eye, and where the sky's
// share is read from here too, that in the highlight's alpha.
struct LampOut { @location(0) light: vec4f, @location(1) shine: vec4f, @location(2) facing: vec4f };
@fragment fn fsLamps(i: VOut) -> LampOut {
	let a = u.mats[(i.look & 255u) * 3u];
	let faceN = normalize(cross(dpdx(i.world), dpdy(i.world)));
	var n = normalize(i.normal);
	if (!has(${FEATURE_BIT.smooth}u)) { n = select(-faceN, faceN, dot(faceN, n) >= 0.0); }
	let toEye = u.camPos.xyz - i.world;
	let d = length(toEye);
	var l = Lamps(vec3f(0.0), vec3f(0.0));
	if (has(${FEATURE_BIT.halfLamps}u)) { l = partLights(i.world, n, toEye / max(d, 1e-4), a.y * 2.0); }
	var sky = 1.0;
	if (has(${FEATURE_BIT.halfSky}u)) { sky = skyVisibility(i.world, n); }
	// The sun's shadow, in the facing target's spare channel: see sunAt.
	var sun = 1.0;
	if (has(${FEATURE_BIT.halfSun}u) && dot(n, u.sun.xyz) > 0.0) { sun = sunSees(i.world, n); }
	var o: LampOut;
	o.light = vec4f(l.diffuse, d);
	o.shine = vec4f(l.spec, sky);
	o.facing = vec4f(normalize(i.normal) * 0.5 + 0.5, sun);
	return o;
}
// Highlight instances' mask: each pixel the Highlight of the part there, 1 to
// 31; 0, none. hlRows, by part row: its Highlight, 256 for a part with a
// Transparency, 512 for DepthMode AlwaysOnTop. hl.info.x: parts with a
// Transparency drawn too (Roswaal's switch). See WebGpuView.drawHighlights.
struct HlSlot { fill: vec4f, outline: vec4f };
struct HlU { slots: array<HlSlot, 32>, info: vec4f };
@group(1) @binding(2) var<storage, read> hlRows: array<u32>;
@group(1) @binding(3) var<uniform> hl: HlU;
override HL_ON_TOP: bool = false;
struct MOut { @builtin(position) @invariant clip: vec4f, @location(0) @interpolate(flat) slot: u32 };
@vertex fn vsMask(v: VIn) -> MOut {
	let s = shade(v);
	var r = 0u;
	if (v.id < arrayLength(&hlRows)) { r = hlRows[v.id]; }
	var o: MOut;
	o.slot = r & 255u;
	o.clip = s.clip;
	// Not this pass's: off the view, so nothing of it is drawn.
	if (o.slot == 0u || ((r & 256u) != 0u && hl.info.x < 0.5) || ((r & 512u) != 0u) != HL_ON_TOP) {
		o.clip = vec4f(2.0, 2.0, 2.0, 1.0);
	}
	return o;
}
@fragment fn fsMask(i: MOut) -> @location(0) u32 { return i.slot; }
// The picked parts for a SketchbookEffect that keeps the selection, found as a
// Highlight's are, hlRows 1 for each: see WebGpuView.drawKept.
@fragment fn fsPicked(i: MOut) -> @location(0) vec4f { return vec4f(1.0); }
// A SketchbookEffect's slots, found the same way, hlRows each part's slot:
// red the slot as sketchbook.ts holds one, alpha whole. See WebGpuView.drawSlots.
@fragment fn fsSlot(i: MOut) -> @location(0) vec4f { return vec4f(f32(i.slot) * ${(SKETCHBOOK_SLOT_STEP / 255).toFixed(8)}, 0.0, 0.0, 1.0); }
// The parts' transform, shared by the parts and the handles: an entry point cannot call another.
fn shade(v: VIn) -> VOut {
	let m = mat3x3f(v.c0, v.c1, v.c2);
	let s = vec3f(length(v.c0), length(v.c1), length(v.c2));
	var o: VOut;
	o.world = m * v.pos + v.p;
	o.clip = u.viewProj * vec4f(o.world, 1.0);
	o.normal = normalize(m * (v.nrm / max(s * s, vec3f(1e-6))));
	o.colour = pow(v.colour.rgb, vec3f(2.2));
	o.id = v.id;
	o.alpha = v.colour.a;
	o.look = v.look;
	// Where on the part, in studs from its middle, for its material's pattern.
	o.local = v.pos * s;
	o.lnormal = v.nrm;
	// A terrain vertex (terrainScene.ts's packTerrainLook): its normal folded
	// into x and y, its material and colour in a z below -1.5, which no
	// part's unit normal reaches. Its pattern by where it is in the world, so
	// one block's meets the next's.
	if (v.nrm.z < -1.5) {
		let k = u32(-v.nrm.z - 1.5);
		let n = terrainNormal(v.nrm.xy);
		o.normal = n;
		o.lnormal = n;
		o.look = k & 63u;
		o.colour = pow(vec3f(f32((k >> 6u) & 63u), f32((k >> 12u) & 63u), f32((k >> 18u) & 63u)) / 63.0, vec3f(2.2));
		o.local = o.world;
	}
	return o;
}
// A normal folded onto an octahedron (terrainScene.ts's octahedron), unfolded.
fn terrainNormal(e: vec2f) -> vec3f {
	var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y));
	let t = max(-n.z, 0.0);
	n.x = n.x + select(t, -t, n.x >= 0.0);
	n.y = n.y + select(t, -t, n.y >= 0.0);
	return normalize(n);
}
// Scene reflections: the place round the camera, its alpha 0 where nothing
// was drawn and the sky shows. A blank cube while the cube itself is drawn.
@group(0) @binding(16) var reflCube: texture_cube<f32>;
@group(0) @binding(17) var reflSampler: sampler;
// What a reflection sees in a direction: the sky as far as it reaches p, and
// over it the place round the camera, where scene reflections are on, as
// blurred as \`lod\` says. The cube's alpha is how much of its texel the place
// covers, and its colour is the place's share of it, so the sky shows through
// the rest.
// The cube is read where the ray from p meets a sphere round where it was
// drawn from (skyU.probeAt, near the camera), not along the ray's direction
// alone, so a part reflects what is beside it rather than what the camera
// would see that way (see PROBE_RADIUS).
fn envSees(p: vec3f, dir: vec3f, vis: f32, lod: f32) -> vec3f {
	// Under a SketchbookEffect's page the sky is the page's own tone for one,
	// not a Sky's images nor the sky made here: see U.page.
	var above = u.page.rgb;
	if (u.bloom.w < 0.5) { above = skyLight(dir); }
	let s = above * max(vis, 0.05);
	if (!has(${FEATURE_BIT.sceneReflect}u)) { return s; }
	let e = sceneSees(p, dir, lod);
	return s * (1.0 - e.a) + e.rgb;
}
// The place in the cube from p along dir: its light, already weighted by how
// much of the texel it covers, and that cover.
fn sceneSees(p: vec3f, dir: vec3f, lod: f32) -> vec4f {
	let o = p - skyU.probeAt.xyz;
	let radius = max(${PROBE_RADIUS}.0, length(o) + 50.0);
	let b = dot(o, dir);
	let t = -b + sqrt(max(b * b - dot(o, o) + radius * radius, 0.0));
	return textureSampleLevel(reflCube, reflSampler, o + dir * t, lod);
}
// The sky in a direction: blue overhead, the haze colour at the horizon,
// darker below it, and the sun's disc and glow.
fn sky(dir: vec3f) -> vec3f {
	var c: vec3f;
	if (dir.y >= 0.0) {
		c = mix(u.zenith.rgb, u.horizon.rgb, clamp(1.0 - dir.y / 0.14, 0.0, 1.0));
	} else {
		c = mix(u.horizon.rgb, u.ground.rgb, min(1.0, -dir.y * 5.0));
	}
	// The sun made here, unless the Sky has a sun image of its own.
	return c + select(sunLight(dir), vec3f(0.0), u.camPos.w > 0.0);
}
// A Sky's own sun image in a direction, in linear light: centred on the sun,
// SunAngularSize across, and upright to the sky, as Studio's captures show it.
// Its light is added after the display curve, so its colours stay its own.
fn sunImageLight(dir: vec3f) -> vec3f {
	let half = u.camPos.w;
	let s = u.sun.xyz;
	let k = dot(dir, s);
	var across = cross(s, vec3f(0.0, 1.0, 0.0));
	if (length(across) < 1e-4) { across = vec3f(1.0, 0.0, 0.0); }
	let right = normalize(across);
	let up = cross(right, s);
	let p = dir / max(k, 1e-4) - s;
	// Its left on the sky's right, as Studio's captures show it.
	let uv = vec2f(-dot(p, right), dot(p, up)) / max(half, 1e-4);
	let t = textureSampleLevel(sunImage, skySampler, vec2f(uv.x * 0.5 + 0.5, 0.5 - uv.y * 0.5), 0.0);
	let inside = half > 0.0 && k > 0.0 && max(abs(uv.x), abs(uv.y)) < 1.0;
	return select(vec3f(0.0), pow(t.rgb, vec3f(2.2)) * t.a * ${SUN_GAIN.toFixed(3)} * u.zenith.w, inside);
}
// The sun's disc and the glow round it, in a direction.
fn sunLight(dir: vec3f) -> vec3f {
	let a = dot(dir, u.sun.xyz);
	let disc = smoothstep(u.sunColour.w - 0.00002, u.sunColour.w + 0.00008, a);
	let glow = pow(max(a, 0.0), 48.0) * (0.18 + u.ground.w * 0.6) + pow(max(a, 0.0), 6.0) * 0.06;
	return u.sunColour.rgb * (disc * 4.0 + glow);
}
${SUN_BACK_WGSL.trim()}
${SKY_TILT_WGSL.trim()}
// Stephen Hill's fit of the ACES curve, as BakingLab (MIT) has it.
// Channel by channel, without that fit's two colour matrices: so Studio shows colours (a chart of 24, 21 Dec 2026: 3 levels off, 26 with them).
fn aces(colour: vec3f) -> vec3f {
	// In half precision where the shader is built so (hf, hv3: see HALF).
	let v = hv3(min(colour, vec3f(60000.0)));
	let a = v * (v + 0.0245786) - 0.000090537;
	let b = v * (0.983729 * v + 0.4329510) + 0.238081;
	return vec3f(clamp(a / b, hv3(0.0), hv3(1.0)));
}
// What see-through Glass multiplies the light behind it by, for its colour and
// opacity: view.ts's glassTint.
fn glassLets(colour: vec3f, alpha: f32) -> vec3f {
	return 1.0 - (1.0 - pow(max(colour, vec3f(0.0)), vec3f(${(GLASS_TINT / 2.2).toFixed(4)}))) * min(2.0 * alpha, 1.0);
}
// What see-through Glass shows, its own light \`light\` over what fsGlassTint
// left of what is behind it, as colour and cover on the display scale: right
// for things behind it as bright as either of GLASS_BEHIND, and between them
// near it. \`took\`: how much it covers, before its tint. \`left\`: what the
// haze leaves at the Glass. Among the other see-through parts (GLASS_MIXED)
// there is no tint pass: the cover takes the tint's mean, the colour the rest.
fn glassOver(light: vec3f, took: f32, colour: vec3f, alpha: f32, left: f32) -> vec4f {
	let lets = glassLets(colour, alpha);
	let keep = lets * ((1.0 - took) * left / max(u.zenith.w, 1e-3));
	let dark = display(light + keep * ${GLASS_BEHIND[0].toFixed(3)});
	let bright = display(light + keep * ${GLASS_BEHIND[1].toFixed(3)});
	// The line through both, which starts no lower than black.
	let start = max(dark - (bright - dark) * ${(GLASS_BEHIND_SHOWN[0] / (GLASS_BEHIND_SHOWN[1] - GLASS_BEHIND_SHOWN[0])).toFixed(4)}, vec3f(0.0));
	let slope = (bright - start) * ${(1 / GLASS_BEHIND_SHOWN[1]).toFixed(4)};
	var tint = vec3f(1.0);
	if (!GLASS_MIXED) { tint = glassTint(lets); }
	let through = clamp(dot(slope / max(tint, vec3f(1e-3)), vec3f(1.0 / 3.0)), 0.0, 1.0);
	let shown = max(start + (slope - tint * through) * 0.5, vec3f(0.0));
	if (!GLASS_MIXED) { return vec4f(shown, 1.0 - through); }
	let cover = clamp(max(1.0 - through, max(shown.r, max(shown.g, shown.b))), 1e-3, 1.0);
	return vec4f(shown / cover, cover);
}
// Its tint on the display scale, as fsGlassTint multiplies it in: for what lets \`lets\` of the light through.
fn glassTint(lets: vec3f) -> vec3f {
	return pow(aces(lets * ${GLASS_BEHIND[1].toFixed(3)}), vec3f(1.0 / 2.2)) * ${(1 / GLASS_BEHIND_SHOWN[1]).toFixed(4)};
}
// No lift: in Studio's captures of a dark room its blacks reach 0.
fn display(c: vec3f) -> vec3f {
	let t = aces(c * u.zenith.w);
	return pow(t, vec3f(1.0 / 2.2));
}
// The air between a surface and the camera: Lighting's fog, or the
// Atmosphere's haze, the same at every height as in Studio's screen
// captures (see lighting.ts's hazePerStud): a part fades into the sky's colour.
// What it takes is noted in airTook for the Atmosphere haze view.
fn air(c: vec3f, d: f32, y: f32) -> vec3f {
	if (u.fog.z > 0.5) {
		let fogged = clamp((d - u.fog.x) / max(u.fog.y - u.fog.x, 1.0), 0.0, 1.0);
		airTook = fogged;
		return mix(c, u.fogColour.rgb, fogged);
	}
	let took = 1.0 - exp(-d * u.horizon.w);
	airTook = took;
	return mix(c, u.hazeColour.rgb, took);
}
// Whether the Atmosphere's haze is what fades the parts: some Density, and no fog of Lighting's.
fn hazy() -> bool { return u.fog.z <= 0.5 && u.horizon.w > 0.0; }
// The display curve before its gamma, as aces() in full precision.
fn curve(x: vec3f) -> vec3f {
	return clamp((x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081), vec3f(0.0), vec3f(1.0));
}
// A Neon face in the haze (see lighting.ts's neonLight and neonInHaze, fitted
// to Studio's screen captures): the haze dims the light it gives, which runs
// far past the display curve's top, so a bright Neon stays full until most of
// that light is gone. \`shown\` is the face with no haze, and what it differs
// from the curve by goes with the square of what is left, so with no haze it
// is as it was. The haze's own colour is added by fs. The haze took what is
// not left, as air() notes for a lit part.
fn neonAir(shown: vec3f, colour: vec3f, alpha: f32, d: f32) -> vec3f {
	let left = exp(-d * u.horizon.w);
	airTook = 1.0 - left;
	let light = ${NEON_LIGHT} * colour * colour * exp(-${NEON_LIGHT_FADE.toFixed(1)} * (1.0 - alpha));
	return max(curve(light * left) + (shown - curve(light)) * left * left, vec3f(0.0));
}
// Roswaal's own hash, for a random-looking value per cell of a pattern. The
// shifts and multipliers were found by \`scripts/find-hash.mjs\`, which says how.
// Every caller passes whole numbers: a cell's corner, after \`floor\`.
fn mixBits(v: u32) -> u32 {
	var x = v;
	x ^= x >> 18u;
	x *= 0xe71d6283u;
	x ^= x >> 15u;
	x *= 0x1f04730du;
	x ^= x >> 18u;
	return x;
}
// Its top 24 bits as a number from 0 up to 1, which a float holds exactly.
fn toUnit(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn cellBits(p: vec2f) -> u32 { let q = bitcast<vec2u>(vec2i(p)); return mixBits(q.x ^ mixBits(q.y)); }
fn hash1(p: vec2f) -> f32 { return toUnit(cellBits(p)); }
fn hash2(p: vec2f) -> vec2f { let h = cellBits(p); return vec2f(toUnit(h), toUnit(mixBits(h))); }
fn noise2(p: vec2f) -> f32 {
	let i = floor(p);
	let f = fract(p);
	let w = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash1(i), hash1(i + vec2f(1.0, 0.0)), w.x), mix(hash1(i + vec2f(0.0, 1.0)), hash1(i + vec2f(1.0, 1.0)), w.x), w.y);
}
// How far a point is from the nearest edge between cells, and its cell's own
// random value: stones, pebbles and cracks.
fn cells(p: vec2f) -> vec2f {
	let i = floor(p);
	let f = fract(p);
	var d1 = 8.0;
	var d2 = 8.0;
	var id = 0.0;
	for (var y = -1; y <= 1; y++) {
		for (var x = -1; x <= 1; x++) {
			let g = vec2f(f32(x), f32(y));
			let r = g + hash2(i + g) - f;
			let d = dot(r, r);
			if (d < d1) { d2 = d1; d1 = d; id = hash1(i + g); } else if (d < d2) { d2 = d; }
		}
	}
	return vec2f(sqrt(d2) - sqrt(d1), id);
}
fn edgeOf(v: f32) -> f32 { return min(fract(v), 1.0 - fract(v)); }
// Neon as measured from Studio's captures of test parts. Its face, on the
// sRGB scale, is 2.74 times its
// colour less 0.545: a dark Neon is darker than its colour, and a bright one
// runs past full, which is what glows. Transparency dims it a little.
fn neonLevel(colour: vec3f, alpha: f32) -> vec3f {
	let t = 1.0 - alpha;
	return 2.74 * pow(colour, vec3f(1.0 / 2.2)) * (1.0 - 0.2 * t * sqrt(t)) - 0.545;
}
// A see-through Neon part is more opaque than its Transparency says: at 0.5
// it draws at an opacity of 0.81, at 0.8 at 0.47, blended as the frame is.
fn neonAlpha(alpha: f32) -> f32 {
	let t = 1.0 - alpha;
	return pow(1.0 - t * t, 0.75);
}
// A material's pattern at a point on its face, in studs: x scales its colour,
// y its highlight, z is light of its own.
fn pattern(kind: u32, uv: vec2f, size: f32) -> vec3f {
	switch kind {
		case 1u: {
			let g = noise2(uv * vec2f(0.5, 4.0) / size);
			let s = sin(uv.y * 10.0 / size + g * 7.0) * 0.5 + 0.5;
			return vec3f(0.86 + 0.24 * s, 1.0, 0.0);
		}
		case 2u: {
			let row = floor(uv.y);
			let x = uv.x + hash1(vec2f(row, 7.0)) * 4.0;
			let line = 1.0 - smoothstep(0.02, 0.05, min(edgeOf(uv.y), edgeOf(x / 4.0) * 4.0));
			let g = noise2(vec2f(x * 0.5, uv.y * 4.0) / size);
			let s = sin(uv.y * 14.0 + g * 6.0) * 0.5 + 0.5;
			let tint = 0.9 + 0.18 * hash1(vec2f(row, floor(x / 4.0)));
			return vec3f(tint * (0.88 + 0.16 * s) * (1.0 - 0.5 * line), 1.0 - line, 0.0);
		}
		case 3u: {
			let row = floor(uv.y);
			let x = uv.x / 2.0 + 0.5 * (row - 2.0 * floor(row / 2.0));
			let mortar = 1.0 - smoothstep(0.05, 0.09, min(edgeOf(x) * 2.0, edgeOf(uv.y)));
			let tint = 0.86 + 0.24 * hash1(vec2f(floor(x), row));
			return vec3f(mix(tint, 1.3, mortar), 1.0 - 0.7 * mortar, 0.0);
		}
		case 4u, 5u: {
			let c = cells(uv * select(0.9, 2.6, kind == 5u) / size);
			let edge = 1.0 - smoothstep(0.03, 0.14, c.x);
			return vec3f((0.82 + 0.3 * c.y) * (1.0 - 0.55 * edge), 1.0 - edge, 0.0);
		}
		case 6u: {
			let r = vec2f(uv.x + uv.y, uv.x - uv.y) * 1.2;
			let q = abs(fract(r) - 0.5);
			let bump = 1.0 - smoothstep(0.12, 0.18, q.x * 0.45 + q.y);
			return vec3f(0.9 + 0.22 * bump, 1.0 + 0.8 * bump, 0.0);
		}
		case 7u: {
			let t = uv / 2.0;
			let grout = 1.0 - smoothstep(0.03, 0.06, min(edgeOf(t.x), edgeOf(t.y)) * 2.0);
			let tint = 0.94 + 0.1 * hash1(floor(t));
			return vec3f(mix(tint, 0.68, grout), 1.0 - grout, 0.0);
		}
		case 8u: {
			let row = floor(uv.y * 1.5);
			let x = uv.x + 0.5 * (row - 2.0 * floor(row / 2.0));
			let line = 1.0 - smoothstep(0.02, 0.05, edgeOf(x));
			let tint = 0.92 + 0.12 * hash1(vec2f(floor(x), row));
			return vec3f((0.72 + 0.34 * fract(uv.y * 1.5)) * tint * (1.0 - 0.35 * line), 1.0, 0.0);
		}
		case 9u: {
			let w = sin(uv.x * 30.0 / size) * sin(uv.y * 30.0 / size);
			return vec3f(0.93 + 0.1 * w, 1.0, 0.0);
		}
		case 10u: {
			let n = noise2(uv * 4.0 / size) * 0.5 + hash1(floor(uv * 20.0 / size)) * 0.5;
			return vec3f(0.86 + 0.26 * n, 1.0, 0.0);
		}
		case 11u: {
			let n = noise2(uv * 0.7 / size) * 0.6 + noise2(uv * 3.0 / size) * 0.4;
			return vec3f(0.78 + 0.4 * n, 1.0, 0.0);
		}
		case 12u: {
			let n = noise2(uv * 0.6 / size);
			let s = hash1(floor(uv * 28.0 / size));
			return vec3f((0.82 + 0.26 * n) * (0.86 + 0.26 * s), 1.0, 0.0);
		}
		case 13u: {
			let n = noise2(uv * 1.1 / size) * 0.7 + noise2(uv * 5.0 / size) * 0.3;
			let b = smoothstep(0.42, 0.62, n);
			return vec3f(1.0 - 0.32 * b, 1.0 - 0.6 * b, 0.0);
		}
		case 14u: {
			let c = cells(uv * 0.8 / size);
			let crack = 1.0 - smoothstep(0.02, 0.08, c.x);
			return vec3f((0.4 + 0.25 * c.y) * (1.0 - crack), 1.0 - crack, crack);
		}
		case 15u: {
			let n = noise2(uv * 0.5 / size) * 3.0 + noise2(uv * 2.0 / size);
			let vein = 1.0 - smoothstep(0.0, 0.1, abs(sin((uv.x + uv.y) * 0.7 + n * 2.0)));
			return vec3f(1.0 - 0.35 * vein, 1.0, 0.0);
		}
		default: { return vec3f(1.0, 1.0, 0.0); }
	}
}
// A face's own two directions, in studs on the part: the plane square to the
// way it faces on the unit shape.
fn faceUv(local: vec3f, ln: vec3f) -> vec2f {
	let a = abs(ln);
	if (a.y >= a.x && a.y >= a.z) { return local.xz; }
	if (a.x >= a.z) { return local.zy; }
	return local.xy;
}
${UNTILE_WGSL}
// Terrain's texture, mapped from the three sides (triplanar): each side's
// map weighted by how squarely the surface faces it, so a slope blends from
// one to the next where a part's face takes one. Each side looked up only
// where it shows: a flat field one lookup, a slope two, a corner three.
// Gradients given, as the branches are not uniform, the mip bias in them.
// On a sharp spur the smooth normal leans far from the triangle's own face,
// and the side it picks would be drawn out into streaks: there the face's own
// normal picks, and on ordinary ground nothing changes. A natural material's
// sides varied (\`vary\`, with UNTILE): see sideLook.
fn terrainLook(p: vec3f, n: vec3f, studs: f32, layer: i32, dpx: vec3f, dpy: vec3f, vary: bool) -> vec4f {
	let f = cross(dpx, dpy);
	let face = f / max(length(f), 1e-20);
	let near = dot(face, n);
	let a = mix(face * sign(near), n, max(smoothstep(0.75, 0.92, abs(near)), step(length(f), 1e-20)));
	var w = a * a;
	w = w * w;
	w = w / (w.x + w.y + w.z);
	let w0 = select(vec3f(0.0), w, w > vec3f(0.03));
	let q = p / studs;
	let k = exp2(u.lod.x) / studs;
	let dx = dpx * k;
	let dy = dpy * k;
	var c = vec4f(0.0);
	if (w0.y > 0.0) { c = c + w0.y * sideLook(q.xz, dx.xz, dy.xz, layer, vary, true); }
	if (w0.x > 0.0) { c = c + w0.x * sideLook(q.zy, dx.zy, dy.zy, layer, vary, false); }
	if (w0.z > 0.0) { c = c + w0.z * sideLook(q.xy, dx.xy, dy.xy, layer, vary, false); }
	return c / max(w0.x + w0.y + w0.z, 1e-4);
}
// A terrain look's colour (terrainScene.ts's packTerrainLook), in linear light.
fn terrainColour(k: u32) -> vec3f {
	return pow(vec3f(f32((k >> 6u) & 63u), f32((k >> 12u) & 63u), f32((k >> 18u) & 63u)) / 63.0, vec3f(2.2));
}
// A terrain pixel's two strongest materials, its rows and colours, and the
// second's share: by how near the pixel is to each corner of a triangle
// whose materials differ (vsTerrain's weights in lnormal). Only two of the
// three, so no pixel looks up more than two textures.
struct TerrainMix { row: u32, colour: vec3f, row2: u32, colour2: vec3f, w2: f32 };
fn terrainMix(i: VOut) -> TerrainMix {
	var m: TerrainMix;
	m.row = i.look & 255u;
	m.colour = i.colour;
	m.row2 = m.row;
	m.colour2 = m.colour;
	m.w2 = 0.0;
	if ((i.blend.x >> 24u) == 0u) { return m; }
	let w = i.lnormal;
	let k1 = i.blend.x & 0xffffffu;
	let k2 = i.blend.y & 0xffffffu;
	// The strongest slot, then the stronger of the other two.
	var ia = 0u;
	if (w.y > w.x) { ia = 1u; }
	if (w.z > w[ia]) { ia = 2u; }
	var ib = select(0u, 1u, ia == 0u);
	let ic = 3u - ia - ib;
	if (w[ic] > w[ib]) { ib = ic; }
	// Slot 0 is the vertex's own look; 1 and 2 the blend's.
	let ka = select(k2, k1, ia == 1u);
	let kb = select(k2, k1, ib == 1u);
	if (ia != 0u) { m.row = ka & 63u; m.colour = terrainColour(ka); }
	if (ib != 0u) { m.row2 = kb & 63u; m.colour2 = terrainColour(kb); }
	m.w2 = w[ib] / max(w[ia] + w[ib], 1e-4);
	return m;
}
// CrackedLava's light, where its cracks are: deep red at their edges, orange at their hearts.
const LAVA = vec3f(1.0, 0.1, 0.02);
const LAVA_HOT = vec3f(1.0, 0.45, 0.1);
fn lavaLight(m: f32) -> vec3f { return mix(LAVA, LAVA_HOT, m * m) * m; }
// A material's tint of its part's Color, as materials.ts's packLook packs it
// beside its texture's glow (bit 0): green's level, and red and blue against it.
fn tintOf(bits: u32) -> vec3f {
	let level = exp2(f32((bits >> 1u) & 255u) / ${TINT_LEVEL.toFixed(1)} - ${TINT_LEAST.toFixed(1)});
	return level * vec3f(exp2(f32((bits >> 9u) & 127u) / ${TINT_HUE.toFixed(1)} - 1.0), 1.0, exp2(f32((bits >> 16u) & 127u) / ${TINT_HUE.toFixed(1)} - 1.0));
}
// A cheap value noise, for a material's grain.
fn hash3(p: vec3f) -> f32 { let q = bitcast<vec3u>(vec3i(p)); return toUnit(mixBits(q.x ^ mixBits(q.y ^ mixBits(q.z)))); }
fn noise3(p: vec3f) -> f32 {
	let i = floor(p);
	let f = fract(p);
	let w = f * f * (3.0 - 2.0 * f);
	let x0 = mix(mix(hash3(i), hash3(i + vec3f(1.0, 0.0, 0.0)), w.x), mix(hash3(i + vec3f(0.0, 1.0, 0.0)), hash3(i + vec3f(1.0, 1.0, 0.0)), w.x), w.y);
	let x1 = mix(mix(hash3(i + vec3f(0.0, 0.0, 1.0)), hash3(i + vec3f(1.0, 0.0, 1.0)), w.x), mix(hash3(i + vec3f(0.0, 1.0, 1.0)), hash3(i + vec3f(1.0, 1.0, 1.0)), w.x), w.y);
	return mix(x0, x1, w.z);
}
// A surface in its material: the sun's light and highlight, the sky's fill, a
// metal's tinted highlight, the material's grain, what it reflects, and the
// air in front of it. Neon is lit by neonLevel, below; ForceField glows at
// its rim.
fn surface(i: VOut) -> vec4f {
	// Terrain: its strongest material here, and the next blended in below.
	var row = i.look & 255u;
	var colour = i.colour;
	var mix2 = TerrainMix(row, colour, row, colour, 0.0);
	// A blade of terrain's grass (terrainGrass.ts's BLADE_BIT), lit as a
	// blade below; a plain one (PLAIN_BIT) with no texture, grain or pattern,
	// as Studio draws its grass.
	var blade = false;
	var plainBlade = false;
	if (TERRAIN) {
		mix2 = terrainMix(i);
		row = mix2.row;
		colour = mix2.colour;
		blade = (i.blend.x >> 24u) == 0u && (i.blend.y & ${BLADE_BIT}u) != 0u;
		plainBlade = blade && (i.blend.y & ${PLAIN_BIT}u) != 0u;
	}
	let shine = f32((i.look >> 8u) & 255u) / 255.0;
	let a = u.mats[row * 3u];
	let b = u.mats[row * 3u + 1u];
	let tex = u.mats[row * 3u + 2u];
	// Smooth shading off: each triangle's own face, turned the way its normal is.
	let dwx = dpdx(i.world);
	let dwy = dpdy(i.world);
	let faceN = normalize(cross(dwx, dwy));
	var n = normalize(i.normal);
	if (!has(${FEATURE_BIT.smooth}u)) { n = select(-faceN, faceN, dot(faceN, n) >= 0.0); }
	let toEye = u.camPos.xyz - i.world;
	let d = length(toEye);
	let v = toEye / max(d, 1e-4);
	var albedo = colour;
	var grain = 0.0;
	if (a.w > 0.0 && has(${FEATURE_BIT.grain}u) && !plainBlade) {
		let g = noise3(i.local / b.x) * 0.65 + noise3(i.local / b.x * 3.1) * 0.35;
		grain = (g - 0.5) * 2.0;
		albedo = albedo * (1.0 + a.w * (g - 0.5) * 2.0);
	}
	// Terrain's lnormal holds its blend's weights: its own normal is i.normal.
	let ln = select(i.lnormal, i.normal, TERRAIN);
	// A texture once its layer has loaded; the material's own pattern until then.
	let uv = faceUv(i.local, ln);
	let layer = i32(b.w) - 1;
	var look = vec4f(0.5);
	if (TERRAIN) {
		if (!plainBlade) { look = terrainLook(i.local, ln, tex.x, max(layer, 0), dwx, dwy, untiled(u32(b.z))); }
	} else {
		look = textureSampleBias(looks, lookSampler, uv / tex.x, max(layer, 0), u.lod.x);
	}
	// The pattern only where something reads it: its x and y for grain, its z
	// for CrackedLava's light, which only CrackedLava's own (14) gives. Left
	// out of a place with neither, and with grain off out of every material
	// but CrackedLava: the CrackedLava switch worked out every untextured
	// pixel's pattern and kept none of it, most of the Glow step's cost on an
	// A12X at Native (2 Dec 2026; every other pattern's z is 0).
	var pat = vec3f(1.0, 1.0, 0.0);
	// A loaded texture takes the pattern's place whole, below: none worked out for it.
	let textured = layer >= 0 && has(${FEATURE_BIT.textures}u) && !plainBlade;
	if ((has(${FEATURE_BIT.grain}u) || (has(${FEATURE_BIT.lava}u) && u32(b.z) == 14u)) && !textured && !plainBlade) {
		pat = pattern(u32(b.z), uv, b.x);
		if (!has(${FEATURE_BIT.grain}u)) { pat = vec3f(1.0, 1.0, pat.z); }
	}
	// The texture's glow and the material's tint, packed: see tintOf.
	let tintBits = u32(tex.z + 0.5);
	if (textured) {
		pat = vec3f(max(mix(1.0, look.r * 2.0, tex.y), 0.0), 1.0, f32(tintBits & 1u) * look.g);
	}
	albedo = albedo * tintOf(tintBits);
	// Without its texture's light and dark, for a metal's ambient: see METAL_SHARE.
	let plain = albedo;
	albedo = albedo * pat.x;
	// Terrain's second material, where a triangle's differ: its own texture,
	// tint and grain, blended in by its share. One more texture's lookups,
	// only on such triangles' pixels; its light is the first's.
	if (TERRAIN && mix2.w2 > 0.004) {
		let a2 = u.mats[mix2.row2 * 3u];
		let b2 = u.mats[mix2.row2 * 3u + 1u];
		let tex2 = u.mats[mix2.row2 * 3u + 2u];
		let tint2 = u32(tex2.z + 0.5);
		let layer2 = i32(b2.w) - 1;
		var pat2 = vec3f(1.0, 1.0, 0.0);
		if (layer2 >= 0 && has(${FEATURE_BIT.textures}u)) {
			let look2 = terrainLook(i.local, ln, tex2.x, layer2, dwx, dwy, untiled(u32(b2.z)));
			pat2 = vec3f(max(mix(1.0, look2.r * 2.0, tex2.y), 0.0), 1.0, f32(tint2 & 1u) * look2.g);
		}
		let other = mix2.colour2 * (1.0 + a2.w * grain) * tintOf(tint2) * pat2.x;
		albedo = mix(albedo, other, mix2.w2);
		pat.z = mix(pat.z, pat2.z, mix2.w2);
	}
	var alpha = i.alpha;
	var c: vec3f;
	// Neon in the haze is faded its own way, by neonAir.
	var faded = false;
	if (b.y > 0.5 && b.y < 1.5 && has(${FEATURE_BIT.neon}u)) {
		c = pow(clamp(neonLevel(albedo, i.alpha), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
		if (hazy()) {
			c = neonAir(c, albedo, i.alpha, d);
			faded = true;
		}
		alpha = neonAlpha(i.alpha);
	} else if (b.y > 2.5) {
		let edge = 1.0 - abs(dot(n, v));
		let rim = edge * edge;
		c = albedo * (0.6 + rim * 2.5);
		alpha = alpha * clamp(0.15 + rim * 0.85, 0.0, 1.0);
	} else if (has(${FEATURE_BIT.unlit}u)) {
		// No light at all: the colour and material as they are.
		c = albedo;
	} else {
		let l = u.sun.xyz;
		var ndl = max(dot(n, l), 0.0);
		// A grass blade, its normal its face's: lit by the side turned to the
		// sun, leant BLADE_UP toward up, and through it, BLADE_THROUGH as
		// much again, where it is the far side that is seen (terrainGrass.ts).
		var sunN = n;
		if (blade) {
			let fl = dot(n, l);
			sunN = normalize(select(n, -n, fl < 0.0) + vec3f(0.0, ${BLADE_UP.toFixed(2)}, 0.0));
			ndl = max(dot(sunN, l), 0.0) * select(1.0, ${BLADE_THROUGH.toFixed(2)}, fl < 0.0);
		}
		let h = normalize(l + v);
		var spec = 0.0;
		if (has(${FEATURE_BIT.highlights}u)) { spec = pow(max(dot(n, h), 0.0), a.y * select(1.0, ${METAL_SUN_GLOSS.toFixed(2)}, a.z > 0.5)) * a.x * pat.y; }
		// Glass's is sharp, with a long tail: see GLASS_SHINE.
		let glass = b.y > 1.5;
		if (glass && has(${FEATURE_BIT.highlights}u)) {
			let nh = max(dot(n, h), 0.0);
			let off = 1.0 + (1.0 - nh * nh) * ${(1 / GLASS_SHINE[1]).toFixed(1)};
			spec = ${GLASS_SHINE[0].toFixed(2)} / (off * off) * pat.y;
		}
		// A metal's sun highlight, whatever its Reflectance: see METAL_SUN_SHINE.
		if (a.z > 0.5) { spec = spec * ${METAL_SUN_SHINE.toFixed(2)}; }
		// Ambient everywhere, OutdoorAmbient and the sky as far as the sky
		// reaches, and the sun where it does. A switch off leaves its light out
		// of the lighting (renderFeatures.ts's litFor) or its bit unset.
		let vis = skyAt(i, n);
		// Turned from the sun, its light is nothing whatever the shadow: not looked up.
		var sunK = 0.0;
		if (ndl > 0.0) { sunK = sunAt(i, sunN); }
		let lit = u.sunColour.rgb * ndl * sunK;
		var fill = (vec3f(u.fog.w, u.fogColour.w, u.hazeColour.w) + u.ambient.rgb * max(vis, ${SKY_SEEN_LEAST})) * (0.9 + 0.1 * n.y) + skyTilt(n.y) * max(vis, ${SKY_SEEN_LEAST});
		// With GlobalShadows off, the light on what faces from the sun.
		if (ndl <= 0.0 && u.sheen.w > 0.0) { fill = fill + sunBack(-dot(n, l)); }
		var lamps = Lamps(vec3f(0.0), vec3f(0.0));
		if (has(${FEATURE_BIT.pointLights}u | ${FEATURE_BIT.spotLights}u | ${FEATURE_BIT.surfaceLights}u)) { lamps = lampsAt(i, n, v, a.y * select(${LIGHT_GLOSS.toFixed(1)}, ${METAL_LIGHT_GLOSS.toFixed(1)}, a.z > 0.5)); }
		let lampShine = select(0.0, 1.0, has(${FEATURE_BIT.lightHighlights}u));
		// How much of a metal's light is a metal's: see METAL_DIFFUSE_CUT.
		let metalShare = max(a.z * 2.0 - 1.0, 0.0);
		// No sky sheen on a grass blade: at their roots Studio's blades are
		// less blue than a black part beside them, which shows the sheen alone
		// (22 Dec 2026).
		c = albedo * ((1.0 - metalShare * ${METAL_DIFFUSE_CUT.toFixed(2)}) * lit + (1.0 - metalShare * ${METAL_LAMP_CUT.toFixed(2)}) * lamps.diffuse) + mix(albedo, plain, metalShare) * (1.0 - metalShare * ${METAL_FILL_CUT.toFixed(2)}) * fill + select(1.0 - metalShare, 0.0, blade) * max(vis, ${SKY_SEEN_LEAST}) * u.sheen.rgb + mix(vec3f(1.0), albedo, metalShare) * (spec * lit + lamps.spec * a.x * pat.y * 4.6 * lampShine * tex.w);
		// See-through Glass's own light by how much of it is not see-through,
		// its highlights whole: see GLASS_TINT. Its colour is premultiplied from
		// here, and its alpha what it takes of what is behind it, before its tint.
		let clearGlass = glass && alpha < 0.999;
		let body = max(2.0 * alpha - 1.0, 0.0);
		var glint = vec3f(0.0);
		if (clearGlass) {
			glint = spec * lit + lamps.spec * a.x * pat.y * 4.6 * lampShine * tex.w;
			c = (c - glint) * pow(max(body, 1e-6), ${GLASS_LIT.toFixed(2)}) + glint;
		}
		if (has(${FEATURE_BIT.reflections}u)) {
			// Reflectance as the material shows it (materials.ts's
			// reflectanceShown; a metal mixes in none), and Glass's own, stronger
			// at a glancing angle. See-through, Glass shows less of both (GLASS_TINT),
			// and a Plastic lets more through the more it reflects: see GLASS_MIRROR.
			var mirror = select(shine, 0.0, a.z > 0.5);
			if (glass) {
				let edge = 1.0 - abs(dot(n, v));
				let own = ${GLASS_MIRROR[0].toFixed(2)} + ${GLASS_MIRROR[1].toFixed(2)} * pow(max(edge, 1e-6), ${GLASS_MIRROR[2].toFixed(2)});
				// Its light stays whole beside what it mirrors, where it is see-through.
				if (clearGlass) {
					let seen = (own - ${GLASS_MIRROR[0].toFixed(2)}) * alpha * alpha * u.page.w;
					c = c - (c - glint) * min(shine * u.page.w, 1.0);
					mirror = min(seen + mirror * body, 0.98);
					c = c / max(1.0 - mirror * u.page.w, 0.02);
					alpha = 1.0 - (1.0 - body) * (1.0 - seen);
				} else {
					mirror = own + (1.0 - own) * mirror;
				}
			} else if (alpha < 0.999) {
				alpha = alpha * (1.0 - ${REFLECT_THROUGH.toFixed(2)} * (1.0 - alpha) * min(mirror, ${REFLECT_THROUGH_MOST.toFixed(2)}));
			}
			// Less of a mirror under a SketchbookEffect's page, by its Reflections
			// (U.page.w, 1 with no page): the metal's share below with it, and an
			// SSREffect's by its Intensity (WebGpuView.holdSeen).
			mirror = mirror * u.page.w;
			// Only what reflects reads what is round it: most parts reflect nothing,
			// and reading the sky and the cube to mix in none of it was a pixel's
			// costliest work on an iPad at Native (canary.84).
			let r = reflect(-v, n);
			// A metal shows what is round it, blurred, in its own colour.
			// The Reflections view (debug.w 5, a uniform) notes what each read
			// gave in reflSeen: the metal's share of the colour by its luminance,
			// then the mirror's by how much of the colour it replaces.
			let noted = VIEWS && u.debug.w > 4.5 && u.debug.w < 5.5;
			if (a.z > 0.5) {
				let metal = envSees(i.world, r, vis, ${PROBE_ROUGH.toFixed(1)}) * albedo * a.x * metalShare * ${METAL_SEEN.toFixed(2)} * u.page.w;
				c = c + metal;
				let lum = vec3f(0.2126, 0.7152, 0.0722);
				if (noted) { reflSeen = 1.0 + dot(metal, lum) / max(dot(c, lum), 1e-4); }
			}
			if (mirror > 0.001) {
				c = mix(c, envSees(i.world, r, vis, 0.0), mirror);
				if (noted) { reflSeen = 1.0 + mix(max(reflSeen - 1.0, 0.0), 1.0, mirror); }
			}
		}
		else if (clearGlass) { alpha = body; }
		if (has(${FEATURE_BIT.lava}u)) { c = c + lavaLight(pat.z) * 2.2; }
	}
	if (!faded) { c = air(c, d, i.world.y); }
	return vec4f(c, alpha);
}
// What gives light of its own, for the glow round it, in linear light. Neon
// as measured from Studio's captures: each channel by how far its light runs
// past 0.3, easing off, once its brightest channel nears full; so a dark
// Neon, as dark blue or mid grey, does not glow, and olive glows greener than
// itself. A see-through part glows less the more see-through it
// is, and not at all from a Transparency of 0.3. CrackedLava's cracks glow
// a little where its halo is on (lavaHalo, Roswaal's own, from Level 22).
// Faded out between GLOW_NEAR and GLOW_FAR studs from the eye: far off, a
// Neon part's halo is a few pixels wide and reads as noise, as the dashes of
// a Texture over Neon did (the author, 1 Dec 2026), and it is drawn plain.
// In the Atmosphere's haze a Neon part glows as one of a dimmer colour would:
// its light is the square of its colour (lighting.ts's neonLight), so with
// \`left\` of it left it is the Neon of its colour times the root of \`left\`,
// and in Studio's screen captures its glow went as that Neon's does.
fn glowSource(i: VOut) -> vec3f {
	let away = distance(i.world, u.camPos.xyz);
	let dim = select(1.0, exp(-0.5 * away * u.horizon.w), hazy());
	var left = 1.0 - smoothstep(${GLOW_NEAR}.0, ${GLOW_FAR}.0, away);
	// Under water, gone where its fog ends.
	if (u.fog.z > 1.5) { left = left * (1.0 - clamp(away / u.fog.y, 0.0, 1.0)); }
	return glowNear(i, dim) * left;
}
fn glowNear(i: VOut, dim: f32) -> vec3f {
	let row = i.look & 255u;
	let b = u.mats[row * 3u + 1u];
	let tex = u.mats[row * 3u + 2u];
	let uv = faceUv(i.local, i.lnormal);
	let layer = i32(b.w) - 1;
	// Sampled before any branch: WGSL samples only in uniform control flow.
	let look = textureSampleBias(looks, lookSampler, uv / tex.x, max(layer, 0), u.lod.x);
	if (b.y > 0.5 && b.y < 1.5) {
		if (!has(${FEATURE_BIT.neonGlow}u)) { return vec3f(0.0); }
		let e = pow(max(neonLevel(i.colour * dim, i.alpha), vec3f(0.0)), vec3f(2.2));
		let most = max(e.r, max(e.g, e.b));
		// Gone from a Transparency of 0.3, easing as Studio's screen captures of a
		// Neon part at 0.1, 0.2 and 0.25 show: 0.82, 0.5 and 0.29 of its glow.
		let fade = pow(max(1.0 - (1.0 - i.alpha) / u.bloom.z, 0.0), 1.1);
		return (1.0 - exp(-max(e - u.bloom.y, vec3f(0.0)))) * smoothstep(u.bloom.x, u.bloom.x + 0.3, most) * fade;
	}
	if (!has(${FEATURE_BIT.lavaHalo}u)) { return vec3f(0.0); }
	if ((u32(tex.z + 0.5) & 1u) == 1u && layer >= 0) { return min(lavaLight(look.g), vec3f(1.0)) * 0.2; }
	if (u32(b.z) == 14u) { return min(lavaLight(pattern(14u, uv, b.x).z), vec3f(1.0)) * 0.2; }
	return vec3f(0.0);
}
// The glow's source as vsGlow draws it: a part's light scaled by \`k\`.
struct GOut {
	// Invariant, as VOut's: the glow's source is tested against the depth the
	// pre-pass drew for the same parts (glowOnDepth, a hair nearer), so the
	// two must come to the very same depths. Without it an A12X iPad's
	// compiler worked vsGlow's out a few steps farther on some frames, every
	// Neon part failed its own depth, and the whole glow went for that frame
	// while the camera moved (a marked recording, 5 Dec 2026).
	@builtin(position) @invariant clip: vec4f, @location(0) colour: vec3f, @location(1) @interpolate(flat) id: u32,
	@location(2) world: vec3f, @location(3) normal: vec3f,
	@location(4) alpha: f32, @location(5) @interpolate(flat) look: u32,
	@location(6) local: vec3f, @location(7) lnormal: vec3f, @location(8) @interpolate(flat) k: vec2f,
	// Where on the part as it is, in its unit box's own coordinates (a face's
	// sides at -0.5 and 0.5), though the drawn face reaches past them: see glowCover.
	@location(9) unit: vec3f,
	// 1 for a part drawn as a box (GLOW_BOX), whose faces glowCover can measure.
	@location(10) @interpolate(flat) box: f32,
};
fn glowIn(g: GOut) -> VOut {
	var o: VOut;
	o.clip = g.clip;
	o.colour = g.colour;
	o.id = g.id;
	o.world = g.world;
	o.normal = g.normal;
	o.alpha = g.alpha;
	o.look = g.look;
	o.local = g.local;
	o.lnormal = g.lnormal;
	return o;
}
// A Neon part thin on the screen, in the glow's source: drawn one sample a
// pixel, a strip thinner than a pixel was caught on some frames and missed
// on others, and its glow flickered as the camera moved. Its edges that lie
// across the screen and are thinner than a pixel and a half of the source
// (u.lod.y) are widened to that, and it is dimmed by the area it gained on
// the screen, so it gives off the light it did. Only a part thin on the
// screen (its area over its longest edge there under that): a Neon panel is
// left as it is, so the Textures over it still cover it; and no edge
// pointing at the camera, so nothing is pushed out towards it. Every other
// part is drawn as it is: it hides what glows behind it.
fn screenPx(q: vec3f) -> vec3f {
	let c = u.viewProj * vec4f(q, 1.0);
	return vec3f(c.xy / max(c.w, 1e-6) * 0.5 * u.lod.zw, c.w);
}
fn crossArea(a: vec2f, b: vec2f) -> f32 { return abs(a.x * b.y - a.y * b.x); }
@vertex fn vsGlow(v: VIn) -> GOut {
	var w = v;
	var k = 1.0;
	// Its glow as thin as it is on the screen: see GLOW_THIN.
	var fade = 1.0;
	let shadeKind = u.mats[(v.look & 255u) * 3u + 1u].y;
	if (shadeKind > 0.5 && shadeKind < 1.5 && u.lod.y > 0.0) {
		// Each edge as the screen shows it, in the source's pixels.
		let o0 = screenPx(v.p);
		let e0 = screenPx(v.p + v.c0);
		let e1 = screenPx(v.p + v.c1);
		let e2 = screenPx(v.p + v.c2);
		if (o0.z > 0.1 && e0.z > 0.1 && e1.z > 0.1 && e2.z > 0.1) {
			let a = array<vec2f, 3>(e0.xy - o0.xy, e1.xy - o0.xy, e2.xy - o0.xy);
			let len = vec3f(length(a[0]), length(a[1]), length(a[2]));
			let area = crossArea(a[0], a[1]) + crossArea(a[1], a[2]) + crossArea(a[2], a[0]);
			let longest = max(len.x, max(len.y, len.z));
			if (longest > 0.0) { fade = smoothstep(${GLOW_THIN[0]}, ${GLOW_THIN[1]}, area / longest); }
			// How long each edge would be across the screen, were it square to the eye.
			let away = normalize(u.camPos.xyz - v.p);
			let s = vec3f(length(v.c0), length(v.c1), length(v.c2));
			let along = vec3f(dot(v.c0, away) / max(s.x, 1e-6), dot(v.c1, away) / max(s.y, 1e-6), dot(v.c2, away) / max(s.z, 1e-6));
			let across = sqrt(max(vec3f(1.0) - along * along, vec3f(0.0)));
			let thin = longest > 0.0 && area / longest < u.lod.y;
			let face = abs(v.nrm);
			if (longest > 0.0 && (v.look & ${GLOW_BOX}u) != 0u) {
				// A box's face, lit by where on it each pixel is (glowCover), so
				// that it gives off the same light wherever it lands: drawn one
				// sample a pixel, a part a few pixels across covered more pixels
				// or fewer as it moved, and its glow flickered, a 3-pixel cube's
				// by a fifth to a third (3 Dec 2026). A thin one grown to a pixel
				// and a half, along its own edges so it stays in its plane; any
				// other drawn as it is, its depth the place's to the bit, as a
				// face grown even a pixel and tested against it is not.
				let grow = select(vec3f(1.0), clamp(vec3f(u.lod.y) / max(len, vec3f(1e-3)), vec3f(1.0), vec3f(8.0)), vec3<bool>(thin) & (len < vec3f(u.lod.y)) & (across > vec3f(0.5)) & (face < vec3f(0.5)));
				w.p = v.p + v.pos.x * (grow.x - 1.0) * v.c0 + v.pos.y * (grow.y - 1.0) * v.c1 + v.pos.z * (grow.z - 1.0) * v.c2;
			} else if (thin) {
				let grow = select(vec3f(1.0), clamp(vec3f(u.lod.y) / max(len, vec3f(1e-3)), vec3f(1.0), vec3f(8.0)), (len < vec3f(u.lod.y)) & (across > vec3f(0.5)));
				// Each edge grown across the screen only, at its distance from
				// the eye: a strip set into a surface spreads beside it, rather
				// than coming out of it towards the eye and showing more.
				let flat0 = v.c0 - away * dot(v.c0, away);
				let flat1 = v.c1 - away * dot(v.c1, away);
				let flat2 = v.c2 - away * dot(v.c2, away);
				w.p = v.p + v.pos.x * (grow.x - 1.0) * flat0 + v.pos.y * (grow.y - 1.0) * flat1 + v.pos.z * (grow.z - 1.0) * flat2;
				let b0 = a[0] * grow.x;
				let b1 = a[1] * grow.y;
				let b2 = a[2] * grow.z;
				let wide = crossArea(b0, b1) + crossArea(b1, b2) + crossArea(b2, b0);
				k = clamp(area / max(wide, 1e-6), 0.0, 1.0);
			}
		}
	}
	let o = shade(w);
	var g: GOut;
	// The part as it is: its unit box's coordinates at the drawn point.
	g.box = select(0.0, 1.0, (v.look & ${GLOW_BOX}u) != 0u);
	let off = w.p - v.p;
	let s2 = max(vec3f(dot(v.c0, v.c0), dot(v.c1, v.c1), dot(v.c2, v.c2)), vec3f(1e-12));
	g.unit = v.pos + vec3f(dot(off, v.c0), dot(off, v.c1), dot(off, v.c2)) / s2;
	g.clip = o.clip;
	g.colour = o.colour;
	g.id = o.id;
	g.world = o.world;
	g.normal = o.normal;
	g.alpha = o.alpha;
	g.look = o.look;
	g.local = o.local;
	g.lnormal = o.lnormal;
	g.k = vec2f(k, fade);
	return g;
}
// A pixel's share of the part's light. A box's face: by how far the pixel is
// from its nearer side each way, d in pixels, d + 0.5 within a pixel of it
// and 1 past that. The pixel nearest a side takes the part the next one out,
// not drawn, would have covered as well, so a face's pixels add up to its
// width on the screen wherever it lands. Another shape's face: the share of
// the drawn area that is the part's (k.x), as vsGlow worked it out.
fn glowCover(g: GOut) -> f32 {
	let n = abs(g.lnormal);
	let across = select(select(g.unit.yz, g.unit.xz, n.y > 0.5), g.unit.xy, n.z > 0.5);
	let d = (vec2f(0.5) - abs(across)) / max(fwidth(across), vec2f(1e-6));
	let c = select(vec2f(1.0), clamp(d + 0.5, vec2f(0.0), vec2f(1.5)), d < vec2f(1.0));
	return select(g.k.x, c.x * c.y, g.box > 0.5);
}
@fragment fn fsGlowWide(g: GOut) -> @location(0) vec4f { return vec4f(glowSource(glowIn(g)) * glowCover(g) * g.k.y, 0.0); }
// A see-through part over what glows behind it, as it lies over it in the
// frame. A see-through Neon part's own glow already fades with it.
fn glowSeen(i: VOut) -> vec4f {
	let shade = u.mats[(i.look & 255u) * 3u + 1u].y;
	let neon = shade > 0.5 && shade < 1.5;
	let a = select(i.alpha, neonAlpha(i.alpha), neon);
	return vec4f(glowSource(i) * select(i.alpha, 1.0, neon), a);
}
@fragment fn fsGlowSeen(i: VOut) -> @location(0) vec4f { return glowSeen(i); }
// As fsGlowSeen, drawn by vsGlow: a widened Neon part also covers less of what is behind it.
@fragment fn fsGlowSeenWide(g: GOut) -> @location(0) vec4f {
	let c = glowSeen(glowIn(g));
	// Its light by its fade as well; what it covers by how much of the pixel it does.
	let cover = glowCover(g);
	return vec4f(c.rgb * cover * g.k.y, c.a * cover);
}
// Neon past the display curve, each channel capped: in Studio's captures, red
// Neon stays pure red, and dark blue comes out three times its colour.
// The depth pre-pass: the solid parts' depth only, so the lit pass shades
// each pixel once, for the surface it shows, rather than for every surface
// drawn over it on the way.
// See-through Glass's tint, before its reflection and its own colour (fs, over
// it): what is behind it multiplied by its colour, on the display scale the
// frame is blended on. See view.ts's glassTint.
@fragment fn fsGlassTint(i: VOut) -> @location(0) vec4f {
	return vec4f(glassTint(glassLets(i.colour, i.alpha)), 1.0);
}
@fragment fn fsNothing() -> @location(0) vec4f { return vec4f(0.0); }
// See-through Glass over the glow's source: what it leaves of the glow behind it. See view.ts's GLASS_GLOW.
@fragment fn fsGlowGlass(i: VOut) -> @location(0) vec4f {
	return vec4f(vec3f(pow(min(2.0 - 2.0 * i.alpha, 1.0), ${GLASS_GLOW.toFixed(1)})), 1.0);
}
${VIEWS_WGSL}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
	// The heatmaps: a share in red, added up and coloured by the composite.
	if (VIEWS && u.debug.x > 4.5) { return vec4f(heat(i), 0.0, 0.0, 1.0); }
	let s = surface(i);
	let shade = u.mats[(i.look & 255u) * 3u + 1u].y;
	let neon = shade > 0.5 && shade < 1.5;
	// One curve or the other: a select works out both.
	var shown: vec3f;
	if (neon) { shown = pow(min(s.rgb, vec3f(1.0)), vec3f(1.0 / 2.2)); }
	else { shown = display(s.rgb); }
	var alpha = s.a;
	// The Atmosphere's haze over Neon, on the display scale as the frame is
	// blended: Neon (faded by neonAir) takes the haze's colour by what the haze
	// took. Over see-through Glass, whose own colour is hazed as any part's: it
	// dims what shows through it again, by its own distance, as Studio's
	// screen captures have it (see lighting.ts's glassHazeLeft).
	let clearGlass = shade > 1.5 && shade < 2.5 && i.alpha < 0.999;
	if (clearGlass && has(${FEATURE_BIT.unlit}u)) {
		if (!GLASS_MIXED) { shown = shown * alpha; }
	} else if (clearGlass) {
		var left = 1.0;
		if (hazy()) { left = exp(-distance(i.world, u.camPos.xyz) * u.horizon.w); }
		let over = glassOver(s.rgb, s.a, i.colour, i.alpha, left);
		shown = over.rgb;
		alpha = over.a;
	} else if (neon && hazy() && has(${FEATURE_BIT.neon}u)) {
		let left = exp(-distance(i.world, u.camPos.xyz) * u.horizon.w);
		let haze = display(u.hazeColour.rgb);
		shown = pow(min(s.rgb + pow(haze, vec3f(2.2)) * (1.0 - left), vec3f(1.0)), vec3f(1.0 / 2.2));
	}
	// Under water its fog hides them as it does all else: Neon's light is off
	// the display curve the fog is on, and Glass lets through what is behind it.
	if (u.fog.z > 1.5 && (neon || clearGlass)) {
		let hidden = clamp(distance(i.world, u.camPos.xyz) / u.fog.y, 0.0, 1.0);
		shown = mix(shown, display(u.fogColour.rgb), hidden);
		if (clearGlass) { alpha = mix(alpha, 1.0, hidden); }
	}
	// Sky light path, Reflections and Atmosphere haze: tinted by what this
	// pixel's way here noted (viewTint); Glow area leaves it as it is.
	let pre = select(1.0, max(alpha, 1e-3), clearGlass && !GLASS_MIXED);
	if (VIEWS && u.debug.w > 3.5) { return vec4f(viewTint(shown / pre) * pre, alpha); }
	// The Shadow maps view: the near sky maps' box edge, found only for it. Its
	// test reads a uniform, so the derivative is taken in uniform control flow.
	if (VIEWS && u.debug.w > 2.5) {
		let edge = nearEdge(i.world);
		let wide = fwidth(edge);
		return vec4f(sunMapTint(shown / pre, i.world, edge, wide) * pre, alpha);
	}
	return vec4f(shown, alpha);
}
// Wireframe only: each part's edges, in its own colour lifted toward white.
@fragment fn fsWire(i: VOut) -> @location(0) vec4f {
	return vec4f(pow(mix(i.colour, vec3f(1.0), 0.3), vec3f(1.0 / 2.2)), 0.85);
}
// The sky behind everything: a triangle that covers the screen, each pixel's ray worked out from where it is.
struct SOut { @builtin(position) clip: vec4f, @location(0) ndc: vec2f };
@vertex fn vsSky(@builtin(vertex_index) i: u32) -> SOut {
	let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
	var o: SOut;
	o.clip = vec4f(xy, 0.0, 1.0);
	o.ndc = xy;
	return o;
}
// Where a direction meets a Sky's images: u and v from -1 to 1, and the
// face's layer. As view.ts's skyLookup, which says how it was measured.
fn skyFace(d: vec3f) -> vec3f {
	let a = abs(d);
	if (a.x >= a.y && a.x >= a.z) {
		if (d.x > 0.0) { return vec3f(d.z / a.x, -d.y / a.x, 3.0); }
		return vec3f(-d.z / a.x, -d.y / a.x, 4.0);
	}
	if (a.z >= a.y) {
		if (d.z > 0.0) { return vec3f(-d.x / a.z, -d.y / a.z, 0.0); }
		return vec3f(d.x / a.z, -d.y / a.z, 2.0);
	}
	if (d.y > 0.0) { return vec3f(-d.z / a.y, -d.x / a.y, 5.0); }
	return vec3f(-d.z / a.y, d.x / a.y, 1.0);
}
// The sky's light in a direction, as a reflection sees it: a Sky's own six
// images where it has them, so a dark space Sky is dark in a metal too; the
// sky made here where it has none.
fn skyLight(dir: vec3f) -> vec3f {
	if (u.screen.w < 0.5) { return sky(dir); }
	let f = skyFace(dir);
	let c = textureSampleLevel(skyImages, skySampler, f.xy * 0.5 + 0.5, i32(f.z), 0.0).rgb;
	return pow(c, vec3f(2.2)) * ${SKY_GAIN} + select(vec3f(0.0), sunLight(dir), u.screen.w > 1.5);
}
@fragment fn fsSky(i: SOut) -> @location(0) vec4f {
	// Under terrain's water (fog.z 2, water.ts's underFog): its fog all the way.
	if (u.fog.z > 1.5) { return vec4f(display(u.fogColour.rgb), 1.0); }
	let far = u.invViewProj * vec4f(i.ndc, 1.0, 1.0);
	let dir = normalize(far.xyz / far.w - u.camPos.xyz);
	if (u.screen.w > 0.5) {
		// Through the display curve, without the lift a lit surface's shadows
		// have: a dark sky stays nearly black, as Studio's captures of one do.
		let f = skyFace(dir);
		let c = textureSampleLevel(skyImages, skySampler, f.xy * 0.5 + 0.5, i32(f.z), 0.0).rgb;
		let sun = select(vec3f(0.0), sunLight(dir), u.screen.w > 1.5);
		let seen = aces((pow(c, vec3f(2.2)) * ${SKY_GAIN} + sun) * u.zenith.w);
		return vec4f(pow(min(seen + sunImageLight(dir), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
	}
	let seen = pow(display(sky(dir)), vec3f(2.2));
	return vec4f(pow(min(seen + sunImageLight(dir), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
}
@fragment fn fsId(i: VOut) -> @location(0) u32 { return i.id + 1u; }
// A Decal's or Texture's image on its face: lit as a matte face is, by the
// sun and the sky's fill, through the same air, in its Color3 and Transparency.
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var imageSampler: sampler;
struct IOut {
	@builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f,
	@location(2) uv: vec2f, @location(3) tint: vec4f,
};
fn imageOut(pos: vec3f, nrm: vec3f, uv: vec2f, tint: vec4f) -> IOut {
	var o: IOut;
	o.world = pos;
	o.clip = u.viewProj * vec4f(pos, 1.0);
	o.normal = nrm;
	o.uv = uv;
	// Its colour in linear light once a corner, not once a pixel; alpha as it is.
	o.tint = vec4f(pow(tint.rgb, vec3f(2.2)), tint.a);
	return o;
}
// Back on its face (the scene lifts it IMAGE_LIFT off), kept in front by the
// pipelines' IMAGE_DEPTH_BIAS: lifted, a Texture left a sliver of its face in
// view under its edge when seen at a slant, a few hundredths of a stud, and
// over Neon that sliver lit whichever pixels it crossed and the glow they
// gave, so a textured grate's seams flickered as the camera moved (4 Dec 2026).
@vertex fn vsImage(@location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) tint: vec4f) -> IOut {
	return imageOut(pos - nrm * ${IMAGE_LIFT}, nrm, uv, tint);
}
// A Decal or Texture on a face of the reflection cube, seen from its middle
// as vsRefl sees the parts. Its own group: the image's texture is group 1.
@group(2) @binding(0) var<uniform> reflFace: ReflU;
@vertex fn vsImageRefl(@location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) tint: vec4f) -> IOut {
	var o = imageOut(pos, nrm, uv, tint);
	o.clip = reflFace.viewProj * vec4f(pos, 1.0);
	return o;
}
// The image lit, in linear light, and its alpha: the view's and the cube's.
fn imageLit(i: IOut, t: vec4f) -> vec4f {
	let albedo = pow(t.rgb, vec3f(2.2)) * i.tint.rgb;
	let n = normalize(i.normal);
	let ndl = max(dot(n, u.sun.xyz), 0.0);
	let vis = skyVisibility(i.world, n);
	var sunK = 0.0;
	if (ndl > 0.0) { sunK = sunSees(i.world, n); }
	var lamps = vec3f(0.0);
	// From the light grid where the parts read it, so an image is lit as the
	// face under it; every light worked out here only where they are too.
	if (gridRead()) { lamps = gridLamps(i.world, n, n, 1.0).diffuse; }
	else if (has(${FEATURE_BIT.pointLights}u | ${FEATURE_BIT.spotLights}u | ${FEATURE_BIT.surfaceLights}u)) { lamps = partLights(i.world, n, n, 1.0).diffuse; }
	var fill = (vec3f(u.fog.w, u.fogColour.w, u.hazeColour.w) + u.ambient.rgb * max(vis, ${SKY_SEEN_LEAST})) * (0.9 + 0.1 * n.y) + skyTilt(n.y) * max(vis, ${SKY_SEEN_LEAST});
	if (ndl <= 0.0 && u.sheen.w > 0.0) { fill = fill + sunBack(-dot(n, u.sun.xyz)); }
	var c = albedo * (fill + u.sunColour.rgb * ndl * sunK + lamps);
	if (has(${FEATURE_BIT.unlit}u)) { c = albedo; }
	let d = length(u.camPos.xyz - i.world);
	c = air(c, d, i.world.y);
	return vec4f(c, t.a * i.tint.a);
}
@fragment fn fsImage(i: IOut) -> @location(0) vec4f {
	let t = textureSampleBias(image, imageSampler, i.uv, u.lod.x);
	var edge = 0.0;
	var wide = 0.0;
	if (VIEWS) {
		edge = nearEdge(i.world);
		wide = fwidth(edge);
	}
	let lit = imageLit(i, t);
	// The views after Shadow maps tint an image as its part (viewTint): its
	// sky light path and haze; it reads no reflection, so Reflections leaves it.
	if (VIEWS && u.debug.w > 3.5) { return vec4f(viewTint(display(lit.rgb)), lit.a); }
	if (VIEWS && u.debug.w > 2.5) { return vec4f(sunMapTint(display(lit.rgb), i.world, edge, wide), lit.a); }
	return vec4f(display(lit.rgb), lit.a);
}
// The cube keeps linear light, as fsRefl gives it.
@fragment fn fsImageRefl(i: IOut) -> @location(0) vec4f {
	return imageLit(i, textureSampleBias(image, imageSampler, i.uv, u.lod.x));
}
// A Decal or Texture, where it is mostly opaque, into the depth: a see-through
// part behind it is then hidden by it, one in front blends over it.
@fragment fn fsImageDepth(i: IOut) -> @location(0) vec4f {
	if (textureSample(image, imageSampler, i.uv).a * i.tint.a < 0.5) { discard; }
	return vec4f(0.0);
}
// A Decal or Texture in the glow's pass: it covers what glows beneath it.
@fragment fn fsImageVeil(i: IOut) -> @location(0) vec4f {
	return vec4f(0.0, 0.0, 0.0, textureSample(image, imageSampler, i.uv).a * i.tint.a);
}
`;

/**
 * A mesh coming in over its part's box, as a screen door: the depth of
 * whichever of the two holds each pixel at this step of the fade, both
 * opaque, then each lit where its depth is (the lit pipelines' depth test
 * "equal"), so the dither is decided once, here, and the colour agrees with
 * it. Its own module, the parts' vertex shader beside it: the lit shaders,
 * and every pipeline drawn at rest, are as they were. x: how far in, 0 to 1;
 * y: 1 for the box going, 0 for the mesh coming. The pixel's step is a 4 by
 * 4 Bayer matrix's (view.ts's bayerStep), the same for both shapes, so each
 * pixel is the one's or the other's, never both or neither.
 */
const FADE_DITHER = /* wgsl */ `
@group(1) @binding(0) var<uniform> fade: vec4f;
@fragment fn fsDither(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let p = vec2u(at.xy) & vec2u(3u);
	let a = p.x ^ p.y;
	let step = ((a & 1u) << 3u) | ((p.y & 1u) << 2u) | (a & 2u) | (p.y >> 1u);
	let shown = (f32(step) + 0.5) / 16.0 < fade.x;
	if (shown == (fade.y > 0.5)) { discard; }
	return vec4f(0.0);
}
`;

/** One mesh fading in over its box: see FADE_DITHER and WebGpuView.drawFades. */
interface MeshFade {
	/** The mesh's slot in the scene's list, and when it arrived, by gridClock. */
	slot: number;
	from: number;
	/** Its rows as the mesh, a draw in `draws`, and as the box, a draw of its own on the same rows. */
	mesh: Draw;
	box: Draw;
	/** The fade's two uniforms, the mesh's at 0 and the box's at FADE_BOX_AT, and their groups. */
	buffer: GPUBuffer;
	meshGroup: GPUBindGroup;
	boxGroup: GPUBindGroup;
}

/** Where the box's uniform is in a MeshFade's buffer: a uniform's offset is 256-byte aligned. */
const FADE_BOX_AT = 256;

/** One block of the water's buffers, and it as a part is drawn, once a view has asked for that. */
interface WaterDraw {
	block: WaterBlock;
	vertices: GPUBuffer;
	indices: GPUBuffer;
	count: number;
	part?: Draw;
}

/** Terrain's blend words as a vertex buffer, its pipelines' third: see Draw.blend. */
const TERRAIN_BLEND: GPUVertexBufferLayout = {
	arrayStride: 8,
	attributes: [{ shaderLocation: 9, offset: 0, format: "uint32x2" }],
};

interface Draw {
	/** The shape's own arrays: a wireframe's edges are found from them. */
	mesh: { vertices: Float32Array; indices: Uint16Array | Uint32Array };
	/** Its edges, once a wireframe has asked for them. */
	edges?: { buffer: GPUBuffer; count: number };
	vertices: GPUBuffer;
	indices: GPUBuffer;
	indexCount: number;
	/** 16 bits an index for the shapes made here, 32 for a mesh. */
	format: GPUIndexFormat;
	instances: GPUBuffer;
	count: number;
	/** The solid parts' chunks, for culling: see culling.ts. */
	chunks?: Chunk[];
	/** Whether a Highlight covers any of its parts: drawn into the highlights' mask. */
	highlighted?: boolean;
	/** The rows in `instances` and where the scene has them, for a drag to move them there: see moveRows. */
	rows?: RowList;
	/** Terrain's blend words, two a vertex, read by its own pipelines alone (vsTerrain). */
	blend?: GPUBuffer;
	/** A block of terrain or its water, whose row is no box: see surfaceTriangles. */
	ground?: boolean;
	/** Drawn by the camera alone: no sun or sky map sees it (terrain's grass). */
	mapless?: boolean;
}

/**
 * A texture's whole view, made once and kept with it. Each view made is an
 * object in the browser's GPU process too, and Safari frees them only once
 * the page collects them: made afresh every frame, a dozen a frame were
 * garbage for nothing (28 Nov 2026). The view of a texture never changes,
 * so one is always right; the canvas's own texture is new each frame and
 * keeps making its own.
 */
const wholeViews = new WeakMap<GPUTexture, GPUTextureView>();
function viewOf(texture: GPUTexture): GPUTextureView {
	let view = wholeViews.get(texture);
	if (!view) {
		view = texture.createView();
		wholeViews.set(texture, view);
	}
	return view;
}

/**
 * Past this many stroked parts their edges are not joined into strokes
 * (SketchStrokes' strokeJoins, worked out on the page's thread when the
 * parts' looks or the scene change): each part's edge is its own stroke.
 */
const STROKE_JOIN_PARTS = 25000;

/** Whether any of `count` rows in `data` is a part in `ids`. */
function rowsIn(data: Float32Array, count: number, ids: ReadonlySet<number>): boolean {
	if (ids.size === 0 || count === 0) return false;
	const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	// A row's id: its 14th word (see scene.ts).
	for (let i = 0; i < count; i++) if (ids.has(words[i * SCENE_STRIDE + 13])) return true;
	return false;
}

/**
 * The depth image for occlusion: each cell the farthest of the solid parts'
 * depths over its pixels, as a distance from the eye; 1e30 where nothing is.
 */
const farShader = (samples: number) => /* wgsl */ `
struct FarU { invViewProj: mat4x4f, eye: vec4f, size: vec4f };
@group(0) @binding(0) var depthTex: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@group(0) @binding(1) var<uniform> fu: FarU;
@vertex fn vsFar(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fsFar(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let cell = floor(at.xy);
	let x0 = i32(floor(cell.x * fu.size.x / fu.size.z));
	let x1 = max(i32(floor((cell.x + 1.0) * fu.size.x / fu.size.z)), x0 + 1);
	let y0 = i32(floor(cell.y * fu.size.y / fu.size.w));
	let y1 = max(i32(floor((cell.y + 1.0) * fu.size.y / fu.size.w)), y0 + 1);
	var far = 0.0;
	for (var y = y0; y < y1; y++) {
		for (var x = x0; x < x1; x++) {
			let d = textureLoad(depthTex, vec2i(x, y), 0);
			if (d <= 0.0) { return vec4f(1e30, 0.0, 0.0, 1.0); }
			let ndc = vec2f((f32(x) + 0.5) / fu.size.x * 2.0 - 1.0, 1.0 - (f32(y) + 0.5) / fu.size.y * 2.0);
			let w = fu.invViewProj * vec4f(ndc, d, 1.0);
			far = max(far, distance(w.xyz / w.w, fu.eye.xyz));
		}
	}
	return vec4f(far, 0.0, 0.0, 1.0);
}
`;

export class WebGpuView implements ViewRenderer {
	readonly backend = "WebGPU" as const;

	/** Samples a pixel the place is drawn with: 1, or 4, WebGPU's only other. */
	readonly samples: number;

	/**
	 * The antialiasing asked for (MSAA 2x or 8x is drawn at 4x, the only
	 * other WebGPU has), and each sun shadow map's side, in texels, as the
	 * quality level sets them.
	 */
	constructor(antialias: AntialiasMode = "msaa4", shadowMap: number = CASCADE_MAP) {
		this.asked = antialias;
		this.mapSide = shadowMap;
		this.aaMode = antialiasFor(antialias, "WebGPU", SAMPLES);
		this.samples = antialiasInfo(this.aaMode).samples;
	}

	/** The antialiasing asked for, which setAntialias may change. */
	private asked: AntialiasMode;
	/** Each sun shadow map's side, which setShadowMap may change. */
	private mapSide: number;

	get antialias(): AntialiasMode {
		return this.asked;
	}

	get shadowMap(): number {
		return this.mapSide;
	}

	setAntialias(mode: AntialiasMode): boolean {
		const next = antialiasFor(mode, "WebGPU", SAMPLES);
		if (antialiasInfo(next).samples !== this.samples) return false;
		this.asked = mode;
		if (next === this.aaMode) return true;
		if (!this.device) {
			this.aaMode = next;
			return true;
		}
		// The new mode's pipelines first, the old mode drawing until they are
		// compiled, as a view built afresh waits for its own before a frame.
		const switching = ++this.aaSwitches;
		this.makeAntialias(next, false);
		void this.compiled().then(() => {
			if (switching !== this.aaSwitches || this.destroyed) return;
			this.aaMode = next;
			this.makeAaTargets();
			this.onRedraw?.();
		});
		return true;
	}

	/** Each setAntialias counted, so only the last one's pipelines are switched to. */
	private aaSwitches = 0;

	setShadowMap(size: number): void {
		if (size === this.mapSide) return;
		this.mapSide = size;
		this.remakeSunMaps();
	}

	/** The sun's maps made again, at a new size or with the soft cascade's layer come or gone. */
	private remakeSunMaps(): void {
		if (!this.device || !this.sunMaps) return;
		this.sunMaps.destroy();
		this.makeSunMaps();
		this.rebind();
		// A near sky refill under way holds a group made with the old maps.
		this.nearFill = null;
		this.cascadeLast = new Float32Array(CASCADE_BLOCK);
		this.cadence = new CascadeCadence();
		this.onRedraw?.();
	}

	/** The antialiasing drawn. */
	private aaMode: AntialiasMode;

	/** Whether to build the shader in half precision where it can be: see HALF. */
	half = true;
	/**
	 * Shadow map precision Half: the sky's shadow maps at 16 bits a texel, half their
	 * memory (about 105 MB to 52 at 1024 square and 25 layers). The sun's
	 * cascades stay at 32: their bias is too fine for 16. Set before init.
	 */
	skyHalf = false;

	/** The sky maps' depth format: see skyHalf. */
	private skyFormat(): GPUTextureFormat {
		return this.skyHalf ? "depth16unorm" : "depth32float";
	}
	/** The soft cascade's back faces: see SOFT_LEAK. */
	private skyBackDepth?: GPURenderPipeline;
	/** The sky maps' own depth pipeline, in their format; the cascades keep skyDepth. */
	private skyMapDepth!: GPURenderPipeline;
	/** As skyMapDepth, leaving out what is above the reach in its buffer: see mapSolidsBelow. */
	private skyReachDepth!: GPURenderPipeline;
	/** Whether it was. */
	private halfOn = false;

	/** The place's shader, in half precision where asked and it compiles; else in full. */
	private async shaderModule(): Promise<GPUShaderModule> {
		const d = this.device;
		// Traced, a text the browser has never seen, so nothing comes from its cache.
		const text = this.traceShaders
			? `${SHADER}
// traced ${Date.now()}
`
			: SHADER;
		const from = performance.now();
		if (this.halfOn) {
			const module = d.createShaderModule({ code: HALF.on + text });
			const info = await module.getCompilationInfo();
			if (!info.messages.some((m) => m.type === "error")) return this.moduleTimed(module, from);
			this.halfOn = false;
		}
		return this.moduleTimed(d.createShaderModule({ code: HALF.off + text }), from);
	}

	/**
	 * Traced (traceShaders), the module's own time in the start log, apart from
	 * the pipelines': the A15's traced start gave its first pipeline, the
	 * reflection cube's four-line halving shader, 4151 ms (6 Dec 2026), most
	 * likely the module's checking paid by whichever pipeline came first.
	 */
	private async moduleTimed(module: GPUShaderModule, from: number): Promise<GPUShaderModule> {
		if (!this.traceShaders) return module;
		await module.getCompilationInfo();
		logStep(
			"Shader module",
			`${this.halfOn ? "f16" : "f32"}, ${Math.round(performance.now() - from)} ms`,
		);
		return module;
	}

	/** The modes this renderer draws: see antialias.ts. */
	antialiasModes(): AntialiasMode[] {
		return antialiasModes("WebGPU", SAMPLES);
	}

	/**
	 * A pass's colour going to `target`: drawn antialiased and resolved into
	 * it, the samples let go; or, one sample a pixel, drawn into it and kept.
	 */
	private into(target: GPUTextureView): {
		view: GPUTextureView;
		resolveTarget?: GPUTextureView;
		storeOp: GPUStoreOp;
	} {
		return this.samples > 1
			? { view: viewOf(this.msaa!), resolveTarget: target, storeOp: "discard" }
			: { view: target, storeOp: "store" };
	}
	private device!: GPUDevice;
	private context!: GPUCanvasContext;
	private format!: GPUTextureFormat;
	private solid?: GPURenderPipeline;
	private solidWrite?: GPURenderPipeline;
	private farDepthPipe: GPURenderPipeline | null = null;
	/** The lean path's occlusion depth, about DEPTH_COLS * 4 texels across. */
	private farSmall: GPUTexture | null = null;

	/**
	 * The depth path. Full: the parts' depth drawn first, then each pixel
	 * shaded once against it, which saves an immediate-mode GPU (NVIDIA,
	 * AMD, Intel) shading what is hidden. Lean: occlusion's depth drawn
	 * small, and the parts shaded and depth-tested in one draw, for a
	 * tile-based GPU (Apple's), which hides what is behind on its own
	 * before it shades, so the full pass would draw the place twice.
	 * Automatic is full until the controller has measured both on moving
	 * frames (depthChoice.ts), and then the faster: on an iPad Mini (A15)
	 * lean measured 9 ms a frame to full's 6 in one place (22 Nov 2026) and
	 * 2.7 ms faster in another (24 Nov). A profile times both.
	 */
	private depthPath: "auto" | "full" | "lean" = "auto";
	setDepthPath(
		path: "auto" | "full" | "lean",
		still: "auto" | "full" | "lean" = path,
		{ measuring = false }: { measuring?: boolean } = {},
	): void {
		// Given every frame (the controller's applyDepthPaths): the glow's held
		// source let go only when a path changes, or it was never held at rest.
		// Not while the two take turns to be timed: let go at each turn, the
		// source was drawn again in 39 of 40 timed frames, by lean in a pass that
		// splits the place's, where a frame at rest draws none (24 Dec 2026).
		if (path !== this.depthPath || still !== this.stillDepthPath) {
			if (!measuring) this.glowHeld = false;
			this.placeHeld = false;
		}
		this.depthMeasured = measuring;
		this.depthPath = path;
		this.stillDepthPath = still;
	}
	/**
	 * The path for a frame whose eye has not moved: measured apart, as which
	 * is faster differs. On the author's A12X at Native, lean was 1.0 ms
	 * faster with the camera still in three profiles (2 Dec 2026), where the
	 * moving frames Automatic measures had chosen full.
	 */
	private stillDepthPath: "auto" | "full" | "lean" = "auto";
	/**
	 * The paths take turns on still frames to be timed (setDepthPath): the
	 * glow's source is held whichever drew it, and the place is not kept, as a
	 * place held at rest is drawn by neither.
	 */
	private depthMeasured = false;
	leanDepth(): boolean {
		return (this.eyeMoving ? this.depthPath : this.stillDepthPath) === "lean";
	}
	private solidDepth!: GPURenderPipeline;
	private ids!: GPURenderPipeline;
	/**
	 * The place's adornments and ForceFields (adornments.ts): their pipeline,
	 * built the first time a place has any; a uniform and its group for those
	 * against the depth and for those over everything; and the draws, those
	 * against the depth first.
	 */
	private adorn: {
		pipeline: GPURenderPipeline | null;
		groups: [GPUBindGroup, GPUBindGroup];
		uniforms: [GPUBuffer, GPUBuffer];
	} | null = null;
	private adornList: {
		vertices: GPUBuffer;
		indices: GPUBuffer;
		indexCount: number;
		instances: GPUBuffer;
		count: number;
		top: boolean;
	}[] = [];
	/** What adornList was made from. */
	private adornFrom: PlaceScene["adornments"];
	/** Whether any of them is tested against the place's depth, which is then kept past the place's pass. */
	private adornDepth = false;
	/** Each shape's mesh, made once the place has an adornment of it. */
	private adornMeshes = new Map<
		string,
		{ vertices: GPUBuffer; indices: GPUBuffer; indexCount: number }
	>();
	private adornWords = new Float32Array(ADORN_UNIFORM_BYTES / 4);
	private skyPipeline!: GPURenderPipeline;
	private lighting!: LightingParams;
	/** What is drawn over the place to work with it: see gizmoDraw.ts. */
	private marks!: GizmosGpu;
	private uniform!: GPUBuffer;
	private bind!: GPUBindGroup;
	private draws: Draw[] = [];
	/** The see-through parts, drawn last and blended, re-sorted as the camera moves; `resort`, as its rows have moved. */
	private clear: (Draw & { source: Float32Array; sorted: Float32Array; resort?: boolean })[] = [];
	private clearEye: number[] | null = null;
	private blended?: GPURenderPipeline;
	/** See-through Glass: its depth first, then its tint and its colour, so nothing see-through shows behind it. */
	private glass: Draw[] = [];
	/** Fully transparent parts a Highlight covers: the highlights' mask alone draws them. */
	private ghosts: Draw[] = [];
	/** The solid parts that can glow, Neon and CrackedLava, alone: the glow's source draws only these. */
	private glowDraws: Draw[] = [];
	private glassHides = true;
	private scene?: PlaceScene;
	private glassDepth!: GPURenderPipeline;
	private glassTint: GPURenderPipeline | null = null;
	private glassBlended?: GPURenderPipeline;
	/** See-through Glass over the glow's source, writing its depth and not: see fsGlowGlass. */
	private glowGlass: GPURenderPipeline | null = null;
	private glowGlassOn: GPURenderPipeline | null = null;
	/** Whether a see-through part can glow: see drawGlowGlass. */
	private clearGlows = false;
	// The glow: what gives light drawn small, blurred, and added over the
	// finished frame, which is drawn into its own texture first for it.
	private glowing = false;
	/** The place held before its effects: see heldPlace. */
	private placeHeld = false;
	/** Whether it was kept before its water, which then goes over it anew each frame: see restWater in draw. */
	private placeDry = false;
	private placeVp = new Float32Array(16);
	private placeLean = false;
	private placeWork = -1;
	private placeKept: { colour: GPUTexture; depth: GPUTexture } | null = null;

	/**
	 * What the frame's own work before the place has redrawn, all told: a
	 * map, a cube face, the grid or the cells drawn since the place was kept
	 * changes what it shows. The glow's source is left out: it is drawn after.
	 */
	private placeWorkNow(): number {
		const r = this.redrawn;
		return (
			r.probeFaces + r.nearMaps + r.farMaps + r.sunMaps + r.lightGrid + r.skyCells + r.coarseCells
		);
	}

	/** The held place's textures, the frame's size and format: made when first kept. */
	private placeTextures(): { colour: GPUTexture; depth: GPUTexture } {
		const frame = this.frame!;
		const kept = this.placeKept;
		if (kept && kept.colour.width === frame.width && kept.colour.height === frame.height)
			return kept;
		kept?.colour.destroy();
		kept?.depth.destroy();
		const size = [frame.width, frame.height];
		const usage = TEXTURE.COPY_SRC | TEXTURE.COPY_DST;
		// Frame targets, though copied into: see memoryLabel.
		this.placeKept = {
			colour: this.device.createTexture({
				size,
				format: this.format,
				usage,
				label: memoryLabel("frame", "the held place"),
			}),
			depth: this.device.createTexture({
				size,
				format: "depth32float",
				usage,
				label: memoryLabel("frame", "the held place's depth"),
			}),
		};
		return this.placeKept;
	}

	/** The place's pass taken up again where it was, into the frame, depth and all. */
	private placeGoesOn(encoder: GPUCommandEncoder, depthAfter: boolean): GPURenderPassEncoder {
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [{ view: viewOf(this.frame!), loadOp: "load", storeOp: "store" }],
			depthStencilAttachment: {
				view: viewOf(this.depth!),
				depthLoadOp: "load",
				depthStoreOp: depthAfter ? "store" : "discard",
			},
		});
		pass.setBindGroup(0, this.bind);
		return pass;
	}

	/** The place as drawn, before its effects, kept: its pass ended, copied, and taken up again. */
	private keepPlace(
		encoder: GPUCommandEncoder,
		pass: GPURenderPassEncoder,
		depthAfter: boolean,
		lean: boolean,
		work: number,
		dry: boolean,
	): GPURenderPassEncoder {
		pass.end();
		const kept = this.placeTextures();
		const size = [this.frame!.width, this.frame!.height];
		encoder.copyTextureToTexture({ texture: this.frame! }, { texture: kept.colour }, size);
		encoder.copyTextureToTexture({ texture: this.depth! }, { texture: kept.depth }, size);
		this.placeHeld = true;
		this.placeDry = dry;
		this.placeVp.set(this.frameVp!);
		this.placeLean = lean;
		this.placeWork = work;
		return this.placeGoesOn(encoder, depthAfter);
	}

	/** The held place's textures given back: made again when a place is next kept. */
	private dropPlace(): void {
		this.placeHeld = false;
		this.placeKept?.colour.destroy();
		this.placeKept?.depth.destroy();
		this.placeKept = null;
	}

	/** The held place, copied back into the frame and its depth, for the effects to be drawn over. */
	private heldPlace(encoder: GPUCommandEncoder, depthAfter: boolean): GPURenderPassEncoder {
		const kept = this.placeTextures();
		const size = [this.frame!.width, this.frame!.height];
		encoder.copyTextureToTexture({ texture: kept.colour }, { texture: this.frame! }, size);
		encoder.copyTextureToTexture({ texture: kept.depth }, { texture: this.depth! }, size);
		this.redrawn.placesHeld++;
		return this.placeGoesOn(encoder, depthAfter);
	}

	/** The glow's full-size source holds what it was last drawn from: see `held` in draw. */
	private glowHeld = false;
	/**
	 * The blur's targets hold the source as it is, blurred: a held source is
	 * not made small and blurred again, the same, every still frame. Cleared
	 * wherever the source is drawn, the targets are made, or the blur's width changes.
	 */
	private glowBlurred = false;
	/** The glow blended over the place in the place's own pass, the camera moving: see fsGlowAdd. */
	private glowAdd: GPURenderPipeline | null = null;
	/** The depth of field blended over the place where no composite runs: see fsDofOver. */
	private dofOver: GPURenderPipeline | null = null;
	/** Whether the canvas is configured to be read as well as drawn into: see readCanvas. */
	private canvasRead = false;
	/**
	 * The depth of field's test switches (dofSlightTest, dofOverTest) turned
	 * off for the session by their guard: the canvas could not be made
	 * readable, the GPU refused a frame while one was drawing, or the GPU was
	 * late with two frames drawn with one (dofTestLate). canary.281 drew every
	 * moving frame as if the canvas were readable when its configure had
	 * thrown, and each was refused whole, with nothing to stop it (6 Dec 2026).
	 */
	private dofTestOff = { slight: false, over: false };
	/** Which of them this frame drew with (DOF_TEST's bits), and any frame since the view began. */
	private dofTestNow = 0;
	private dofTestSeen = 0;
	private dofTestLateFrames = 0;
	/** How long the GPU may take over a frame drawn with one, in milliseconds, before the frame counts as late. */
	dofTestLate = 250;

	/**
	 * The canvas configured to be read by a shader as well as drawn into
	 * (dofOverTest), or as init left it. With the page's device itself:
	 * configure takes no stand-in for it, and throws for the view's own
	 * (trackedDevice's Proxy). `canvasRead` is never what was asked for: it
	 * is set last, from the usage the canvas's own texture then has, and stays
	 * false where that cannot be read. Where the canvas cannot be made
	 * readable, the test is off for the session.
	 */
	private readCanvas(read: boolean): void {
		const device = this.pageDevice;
		const plain = { format: this.format, alphaMode: "opaque" as const };
		let why = "";
		try {
			if (!device) throw new Error("no device");
			this.context.configure({
				device,
				...plain,
				...(read ? { usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING } : {}),
			});
		} catch (err) {
			why = `the canvas could not be configured: ${String(err)}`;
			// A configure that failed part way leaves none: as init left it.
			try {
				if (device) this.context.configure({ device, ...plain });
			} catch {
				// Nothing more to try: the frame's own getCurrentTexture says so.
			}
		}
		let readable = false;
		try {
			readable = (this.context.getCurrentTexture().usage & TEXTURE.TEXTURE_BINDING) !== 0;
		} catch {
			// No texture to ask: not readable.
		}
		this.canvasRead = read && readable;
		if (read && !readable && !why) why = "the canvas was configured, but not to be read";
		if (why) this.dropDofTests(DOF_TEST.over, why);
	}

	/** The depth of field's test paths in `which` off for the session, said among the GPU's errors. */
	private dropDofTests(which: number, why: string): void {
		const off = this.dofTestOff;
		const names: string[] = [];
		if (which & DOF_TEST.slight && !off.slight) names.push("slight blurs not gathered");
		if (which & DOF_TEST.over && !off.over) names.push("no composite while moving");
		off.slight ||= (which & DOF_TEST.slight) !== 0;
		off.over ||= (which & DOF_TEST.over) !== 0;
		if (names.length === 0) return;
		this.placeHeld = false;
		this.noteGpuError(
			`Depth of field tests turned off for this session (${names.join(", ")}): ${why}`,
		);
		this.onRedraw?.();
	}

	/**
	 * The guard on a frame drawn with one of the depth of field's test paths,
	 * once it is sent: the GPU late with two of them (not done within
	 * dofTestLate), and the paths the second drew with are off for the
	 * session. The first is let by, as a pipeline's first use may be slow. The
	 * timer does not wait for the frame: one that takes seconds is counted a
	 * quarter of a second in.
	 */
	private watchDofTests(): void {
		const used = this.dofTestNow;
		if (!used) return;
		this.dofTestSeen |= used;
		let done = false;
		const settle = () => {
			done = true;
		};
		this.device.queue.onSubmittedWorkDone().then(settle, settle);
		setTimeout(() => {
			// A hidden page's frames wait for it to be shown: not the GPU's lateness.
			if (done || this.destroyed || (typeof document !== "undefined" && document.hidden)) return;
			if (++this.dofTestLateFrames < 2) return;
			this.dropDofTests(used, `the GPU took more than ${this.dofTestLate} ms over two frames`);
		}, this.dofTestLate);
	}

	/** The painted looks' test switches this frame drew with: see paintTests.ts. */
	private readonly paintTestNow: PaintTest[] = [];
	/** Frames in a row the GPU was late with that drew with one. */
	private paintTestLateFrames = 0;
	/** How long it may take over one: a test's own where it sets one. */
	paintTestLate = PAINT_TEST_LATE;

	/** The painted looks' tests that have drawn, off until the page is reloaded, said among the GPU's errors. */
	private dropPaintTests(why: string): void {
		const said = dropPaintTests(why);
		if (!said) return;
		this.noteGpuError(said);
		this.onRedraw?.();
	}

	/**
	 * The guard on a frame drawn with one of the painted looks' tests, once it
	 * is sent: the GPU late with two of them running, and all that have drawn
	 * are off. As watchDofTests, the timer does not wait for the frame.
	 */
	private watchPaintTests(): void {
		if (this.paintTestNow.length === 0) return;
		paintTestsDrew(this.paintTestNow);
		let done = false;
		const settle = () => {
			done = true;
		};
		this.device.queue.onSubmittedWorkDone().then(settle, settle);
		setTimeout(() => {
			if (this.destroyed || (typeof document !== "undefined" && document.hidden)) return;
			this.paintTestLateFrames = done ? 0 : this.paintTestLateFrames + 1;
			if (this.paintTestLateFrames < 2) return;
			this.dropPaintTests(`the GPU took more than ${this.paintTestLate} ms over two frames`);
		}, this.paintTestLate);
	}
	private glowHeldVp = new Float32Array(16);
	private glowHeldLean = false;
	/** For the Profiler's row: the source held on every frame that allows it, still or not. */
	holdGlowAlways = false;
	/** The glowing parts' boxes, for the glow's rectangle: see glowBoxes and glowSpan. */
	private glowBoxes: { neon: Float32Array; lava: Float32Array } = {
		neon: new Float32Array(0),
		lava: new Float32Array(0),
	};
	/**
	 * This frame's glow rectangles (glowSpan): its source drawn, made small,
	 * blurred and laid over the frame inside them alone. null with no glow.
	 */
	private glowSpanNow: GlowSpan | null = null;
	/** The rectangle the held source and the blur's targets were made in: see `held` in draw. */
	private glowHeldRect: PixelRect | null = null;
	/** The share of the screen the last frame's glow rectangle covered: see RenderStats.glowArea. */
	private glowShare: number | undefined = undefined;
	/** For tests: the glow's passes over the whole screen, as before its rectangle (canary.262). */
	glowWhole = false;

	/**
	 * Where the glow can be this frame, from the glowing parts' boxes and
	 * the blur's reach: see glowRect.ts. The whole screen before the camera
	 * or the blur's targets are made.
	 */
	private glowSpanFor(eye: readonly number[]): GlowSpan | null {
		const whole = { x0: 0, y0: 0, x1: this.width, y1: this.height };
		const g = this.glow;
		if (this.glowWhole || !this.frameVp || !g) return { source: whole, reach: whole };
		const view = { width: this.width, height: this.height };
		const reach = glowReach(view, g, glowSpread(g.h, this.shape, this.screenHigh()));
		const { neon, lava } = this.glowBoxes;
		const ground = this.lavaDraws.map((d) => d.lava);
		return glowSpan(
			ground.length > 0 ? { neon, lava: lavaBoxes(lava, ground) } : this.glowBoxes,
			this.render.features.lavaHalo,
			this.frameVp,
			this.width,
			this.height,
			eye,
			GLOW_FAR,
			reach,
		);
	}

	/** Where the glowing parts are: see glowSpheres and glowWithin. */
	private glowAt: { neon: Float32Array; lava: Float32Array } = {
		neon: new Float32Array(0),
		lava: new Float32Array(0),
	};

	/**
	 * Whether any glowing part comes within GLOW_FAR of the eye: past it the
	 * glow's source is faded to nothing (glowSource), so a frame with none
	 * nearer draws none. CrackedLava's only with its halo on. The screen's
	 * sides are glowSpan's, from the parts' boxes.
	 */
	private glowWithin(eye: readonly number[]): boolean {
		const near = (s: Float32Array) => {
			for (let i = 0; i < s.length; i += 4) {
				const d = Math.hypot(s[i] - eye[0], s[i + 1] - eye[1], s[i + 2] - eye[2]);
				if (d - s[i + 3] < GLOW_FAR) return true;
			}
			return false;
		};
		return (
			near(this.glowAt.neon) ||
			(this.render.features.lavaHalo && (near(this.glowAt.lava) || near(this.lavaAt)))
		);
	}
	private imageVeil!: GPURenderPipeline;
	private down!: GPURenderPipeline;
	private blur!: GPURenderPipeline;
	/** The two again for the compact targets (hdrTargetFormat), built the first time hdr32Test is on. */
	private down32: GPURenderPipeline | null = null;
	private blur32: GPURenderPipeline | null = null;
	private composite!: GPURenderPipeline;
	private postLayout!: GPUBindGroupLayout;
	private compositeLayout!: GPUBindGroupLayout;
	private compositeGroup?: GPUBindGroup;
	private sampler!: GPUSampler;
	private postParams: GPUBuffer[] = [];
	private frame?: GPUTexture;
	/** The frame blurred across, on its way to being blurred down: a BlurEffect. */
	private frameAcross?: GPUTexture;
	private frameBlurGroups: GPUBindGroup[] = [];
	private blurFrame!: GPURenderPipeline;
	private gradeBuffer!: GPUBuffer;
	/** A DepthOfFieldEffect's two passes (see dofWgsl): none drawn till both are built. */
	private dofDown: GPURenderPipeline | null = null;
	private dofBlur: GPURenderPipeline | null = null;
	/**
	 * The depth of field's test switches' own, none of it made till one asks
	 * (askDofTests): a slight blur's pass in the gather's place
	 * (DOF_QUARTER_WGSL) and the composite that reads the half-size or
	 * quarter-size frame, with the two buffers that tell it which
	 * (dofSlightTest); and POST's module for them and for fsDofOver.
	 */
	private dofQuarter: GPURenderPipeline | null = null;
	private dofComposite: GPURenderPipeline | null = null;
	private dofSlightParams: { quarter: GPUBuffer; half: GPUBuffer } | null = null;
	private dofTestPost: GPUShaderModule | null = null;
	/** The composite with a ColorGradingEffect's Retro (colorGrading.ts), made the first time a place has one. */
	private retroComposite: GPURenderPipeline | null = null;
	private dofDownLayout!: GPUBindGroupLayout;
	private dofBlurLayout!: GPUBindGroupLayout;
	private dofCompositeLayout!: GPUBindGroupLayout;
	private dofParams!: GPUBuffer;
	/** The composite's second group while no depth of field is laid: a texel, and off. */
	private dofOff!: GPUBindGroup;
	/** The composite's switch for the depth of field, on. */
	private dofOnParams!: GPUBuffer;
	/**
	 * The depth of field's targets, half the frame's size, made the first time
	 * a place has one: the small frame, each pixel's share of the blur, and
	 * the blurred frame; and the groups that read them. One set for each of
	 * the last two frames drawn into, as resize keeps two sizes (see `aside`),
	 * the latest last: going down and up again makes none again. `slight`: the
	 * quarter-size frame and the groups for a blur not gathered, made the
	 * first time a frame takes one (dofSlightTest), its texture given back
	 * with the rest.
	 */
	private dofKept: {
		frame: GPUTexture;
		depth: GPUTexture;
		textures: GPUTexture[];
		down: GPUBindGroup;
		blur: GPUBindGroup;
		composite: GPUBindGroup;
		slight?: { quarter: GPUTexture; compositeQuarter: GPUBindGroup; compositeHalf: GPUBindGroup };
	}[] = [];
	/** The composite's second group for this frame: see blurByDepth. */
	private dofGroup: GPUBindGroup | null = null;
	private postOn = true;

	setPostEffects(on: boolean): void {
		this.glowHeld = false;
		this.placeHeld = false;
		this.postOn = on;
	}

	/** The quality level's render distance and sun shadows. */
	private quality: ViewQuality = FULL_QUALITY;
	setQuality(quality: ViewQuality): void {
		this.glowHeld = false;
		this.placeHeld = false;
		const was = this.glowHalf();
		const coarse = this.quality.glowCoarse === true;
		this.quality = quality;
		this.grass.quality = quality.grass ?? null;
		this.weatherQ = quality.weather ?? null;
		if (hasSoftCascade(quality) !== this.softLayer) this.remakeSunMaps();
		if (this.device && (this.glowHalf() !== was || (quality.glowCoarse === true) !== coarse))
			this.makeGlowSource();
	}

	/**
	 * Whether the glow's source is drawn at half the view's size: never since
	 * canary.169. Its parts are tested against the place's depth, copied pixel
	 * for pixel; at half size a pixel's depth had to be let past by its
	 * surface's slope, and a Neon hex 0.029 studs under the cap over it then
	 * glowed whole (an iPad, 1 Dec 2026). Only the parts that glow are drawn
	 * into it, and the blur still works at half or a quarter (sizeGlow).
	 */
	private glowHalf(): boolean {
		return false;
	}

	/** The screen's own pixels down the view: see ViewQuality.screenHigh. */
	private screenHigh(): number {
		return this.quality.screenHigh ?? this.height;
	}

	/**
	 * What vsGlow measures a thin Neon part in: the source's size across and
	 * down, in the screen's own pixels (GLOW_THIN is), and the width it is
	 * drawn no thinner than, a pixel and a half of the source, in the same.
	 */
	private glowLeast(): [number, number, number] {
		const half = this.glowHalf();
		const across = half ? Math.max(1, Math.round(this.width / 2)) : this.width;
		const down = half ? Math.max(1, Math.round(this.height / 2)) : this.height;
		const screen = this.screenHigh() / down;
		return [1.5 * screen, across * screen, down * screen];
	}

	/**
	 * The glow's full-size source's format, its pipelines' alike: the one
	 * place it is chosen.
	 */
	private glowSourceFormat(): GPUTextureFormat {
		return this.format;
	}

	/** The half size glow source's own depth. */
	private glowDepth: GPUTexture | null = null;

	/** The glow's source, the view's size or half it, and the blur's targets that read it. */
	private makeGlowSource(): void {
		const d = this.device;
		this.glowFull?.destroy();
		this.glowDepth?.destroy();
		this.glowDepth = null;
		const half = this.glowHalf();
		const size = half
			? [Math.max(1, Math.round(this.width / 2)), Math.max(1, Math.round(this.height / 2))]
			: [this.width, this.height];
		this.glowFull = d.createTexture({
			size,
			format: this.glowSourceFormat(),
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		// Its own depth, filled from the place's once the place is drawn: see drawGlow.
		this.glowDepth = d.createTexture({
			size,
			format: "depth32float",
			usage: TEXTURE.RENDER_ATTACHMENT,
		});
		// The blur's groups name the source, and the composite the blur's
		// targets: made again with it.
		this.makeGlowBlur();
	}

	/** The glow's blur targets made again, and the composite's group that reads them. */
	private makeGlowBlur(): void {
		const d = this.device;
		for (const t of [this.glow?.a, this.glow?.b, this.glow?.c, this.glow?.d]) t?.destroy();
		this.glow = undefined;
		this.sizeGlow();
		if (!this.frame || !this.glow) return;
		const glow = this.glow as { a: GPUTexture; c: GPUTexture };
		this.compositeGroup = d.createBindGroup({
			layout: this.compositeLayout,
			entries: [
				{ binding: 0, resource: viewOf(glow.a) },
				{ binding: 1, resource: this.sampler },
				{ binding: 2, resource: { buffer: this.postParams[2] } },
				{ binding: 3, resource: viewOf(this.frame) },
				{ binding: 4, resource: { buffer: this.gradeBuffer } },
				{ binding: 5, resource: viewOf(glow.c) },
			],
		});
	}

	/** The Rendering panel's mode and switches: see `RenderSettings`. */
	private render: RenderSettings = DEFAULT_RENDER;
	private heatAdded?: GPURenderPipeline;
	private wire?: GPURenderPipeline;

	/**
	 * What setRender was asked for while its view waits for shaders that have
	 * it, and that wait (see viewsWait); null with none.
	 */
	private renderAsked: RenderSettings | null = null;
	private viewsPending: Promise<void> | null = null;

	setRender(asked: RenderSettings): void {
		this.renderAsked = null;
		this.viewsPending = null;
		// Its switches now; its view once it can be drawn.
		const render = this.viewsWait(asked) ? { ...asked, mode: this.render.mode } : asked;
		this.applyRender(render);
	}

	/**
	 * Whether a debugging view asked for has to wait: the picture is drawn by
	 * shaders built without the views (bareShadersTest), and those with them
	 * are still to be built. The view shown goes on meanwhile, whole, and the
	 * one asked for is taken up once every shader it draws with is there (or
	 * could not be built): a heatmap drawn by shaders that count nothing would
	 * colour the picture itself.
	 */
	private viewsWait(asked: RenderSettings): boolean {
		if (!this.device || drawnBare(asked.mode) || !drawnBare(this.render.mode)) return false;
		if (!featureOn(this.render.features, "bareShadersTest")) return false;
		const bits = asBare(this.litBits(asked.features), false);
		this.litFor(bits);
		const waits: (Promise<unknown> | undefined)[] = [];
		if (!this.litBuilt.get(bits)) waits.push(this.litPending.get(bits));
		if (this.terrainOwn.size > 0 && !this.terrainPairFor(bits))
			waits.push(this.terrainPending.get(this.terrainKey(bits)));
		if (this.waterDraws.size > 0 && featureOn(asked.features, "waterSwitchesTest")) {
			const water = this.waterOwnFor(this.waterBits(bits));
			if (!water.pipes) waits.push(water.done);
		}
		if (waits.length === 0) return false;
		this.renderAsked = asked;
		this.viewsPending = Promise.all(waits).then(() => {
			if (this.renderAsked !== asked) return;
			this.renderAsked = null;
			if (this.destroyed) return;
			this.applyRender(asked);
			this.onRedraw?.();
		});
		return true;
	}

	private applyRender(render: RenderSettings): void {
		const rests = (r: RenderSettings) => featureOn(r.features, "restWaterTest");
		if (rests(this.render) && !rests(render)) this.dropPlace();
		this.glowHeld = false;
		this.placeHeld = false;
		// Thin parts' switch changes what the near sky maps hold: draw them again.
		// What the near maps and the lighting cells hold changed: draw them again.
		const held = (r: RenderSettings) =>
			`${passesOf(r.features).thinParts} ${passesOf(r.features).skyThroughWalls} ${featureBits(r.features) & (FEATURE_BIT.skyShadows | FEATURE_BIT.nearSky)}`;
		// Drawn again a share a frame where they were drawn already, as after an
		// edit (see `spread` in draw): all at once, as this did, it cost the
		// A12X 36-40 ms in the frame a quality level or a switch changed them.
		if (held(render) !== held(this.render) && this.nearCentre) {
			if (this.nearFill) this.nearFill.again = true;
			else this.nearAgain = true;
		}
		if (render.features !== this.render.features) this.reflStale();
		// A light kind switched on or off: the lights the shaders walk, again
		// (lightsOfKinds), and the grid filled again whole. The rest of the
		// switches leave what it holds as it was: each filled it again, and
		// its costlier cascades take some frames (planLightGrid).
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
		// Sun through thin parts: the soft map's back faces drawn, or no longer, from the next frame.
		// Simpler sun shadows too: the cascades' block written again.
		if (
			passesOf(render.features).sunThroughThin !== passesOf(this.render.features).sunThroughThin ||
			featureOn(render.features, "simpleSunShadows") !==
				featureOn(this.render.features, "simpleSunShadows")
		) {
			this.cascadeLast = new Float32Array(CASCADE_BLOCK);
			this.cadence = new CascadeCadence();
		}
		const narrow = featureOn(render.features, "gridNarrowTest");
		const narrowChanged = narrow !== featureOn(this.render.features, "gridNarrowTest");
		const smallChanged =
			featureOn(render.features, "smallPartsTest") !==
			featureOn(this.render.features, "smallPartsTest");
		this.render = render;
		// Chunks by size, or no longer: the parts sorted again, as after an edit.
		if (smallChanged && this.scene) this.setScene(this.scene);
		if (kindsChanged && this.lightBuffers) this.setLights(this.kindLights());
		// Light grid layers blended narrower: the grid's uniform holds the blend's width.
		else if (narrowChanged) this.writeGridUniform();
		// The glow's blur in 32-bit targets (hdr32Test): made again in the format asked for.
		if (this.hdr32Ok) this.syncGlowFormat();
		// The sun's maps at 16 bits (sunMapsHalf), once their pipelines are there.
		this.syncSunFormat();
	}

	/** This frame's draw calls, instances and triangles, and the last frame's. */
	private tally = { draws: 0, instances: 0, triangles: 0 };
	private lastTally = { draws: 0, instances: 0, triangles: 0 };
	private cpuMs = 0;
	/** This frame's CPU time on effects and on culling: see RenderStats.cpuSteps. */
	private cpuEffects = 0;
	private cpuCulling = 0;
	private cpuSteps: { effects: number; culling: number; fx?: EffectSteps } = {
		effects: 0,
		culling: 0,
	};

	stats(): RenderStats {
		const fx = this.effects?.last;
		return {
			...this.lastTally,
			culled: this.culled,
			beams: fx?.beams ?? 0,
			particles: fx?.particles ?? 0,
			cpu: this.cpuMs,
			cpuSteps: { ...this.cpuSteps },
			gpu: this.gpuTimes,
			memory: this.memory.use(canvasBytes(this.canvas?.width ?? 0, this.canvas?.height ?? 0)),
			glowFrames: { ...this.glowFrames },
			...(this.glowShare !== undefined ? { glowArea: this.glowShare } : {}),
			...(this.sketchStyleStats ? { sketchStyles: { ...this.sketchStyleStats } } : {}),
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

	/** See RenderStats.glowFrames. */
	private glowFrames: GlowFrames = { moving: 0, laidAfter: 0, none: 0, noSource: 0, why: "" };

	/** What the view has made on the GPU: see gpuMemory.ts. */
	private readonly memory = new GpuMemory();

	/** Each draw's instances and triangles, toward the frame's stats. */
	private count(draws: Draw[]): void {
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
	/** Each chunk's test in cull, a draw at a time: see testChunks. Kept, grown as needed. */
	private chunkFlags = new Uint8Array(0);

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
		this.runsGrid.clear();
		this.runsDark.clear();
		this.runsRest.clear();
		this.litBudget = LIT_TESTS_A_FRAME;
		// The test switch gridOnlyTest: every part grid-only wherever the grid is
		// read, as when every light lies inside it (gridOnlyAll).
		this.gridOnlyForced =
			!this.gridOnlyAll &&
			this.gridOnlyBox !== null &&
			featureOn(this.render.features, "gridOnlyTest");
		// Occlusion's image is made only where a draw is tested against it (see
		// occlusionTests), and not while the eye moves, which leaves it
		// unusable; the depth path is chosen by it too (leanDepth).
		this.eyeMoving = this.eyes.moved(camera.eye);
		// The parts no light reaches are told apart only while there is light
		// code to leave out, and not while lights are moving (a drag), when
		// every part is drawn as lit.
		const dark =
			(this.litBits() & DARK_BITS) !== 0 &&
			this.lightSpheres !== null &&
			performance.now() - this.lightsMovedAt > LIGHTS_SETTLE_MS;
		const darkKey = this.lightKey * 31 + (this.gridCell ?? 0);
		const passes = passesOf(this.render.features);
		const distance = this.quality.distance;
		if (!passes.frustum && !passes.occlusion && distance === null) {
			this.culled = null;
			this.occlusionStale = false;
			return;
		}
		const vp = viewProjection(camera, this.width / this.height, true, true);
		const planes = sidePlanes(vp);
		// By how far from the eye things are, which says nothing with no perspective.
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
		// A test switch (runsJoinedTest): a run joined to the last across a gap of
		// WEBGL2_RUN_GAP parts or fewer that lie only out of view, which the GPU
		// clips, so the picture is the same; never across parts past the render
		// distance, hidden, or another group's. Each run is a draw, and the full
		// depth path's first pass draws them all again: at a showcase place's
		// auditorium a moving frame on it was 1,660 draws, a still one on the
		// lean path 987, and joined about a third of either (6 Dec 2026).
		const join = featureOn(this.render.features, "runsJoinedTest");
		const frustum = passes.frustum ? planes : null;
		let flags = this.chunkFlags;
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
			// Each chunk tested once, its result read by the walks below.
			const chunks = draw.chunks;
			if (flags.length < chunks.length) this.chunkFlags = flags = new Uint8Array(chunks.length * 2);
			testChunks(chunks, flags, camera.eye, distance, frustum, occlude ? depth : null);
			// Out for good, not merely out of view: a run joined over one would lay
			// its depth (runs) with no group to colour it.
			if (small > 0)
				for (let i = 0; i < chunks.length; i++)
					if (flags[i] === CHUNK_SHOWN && chunkSmall(chunks[i], vp, small)) flags[i] = 0;
			if (join) {
				const runs = this.joinRuns(draw, flags, dark ? darkKey : null);
				this.runs.set(draw, runs);
				for (let i = 1; i < runs.length; i += 2) drawn += runs[i];
				continue;
			}
			// Split into the parts drawn grid-only, those no light reaches (drawn
			// with no light objects' code), and the rest, only where it is needed;
			// in one walk, into lists kept from frame to frame. A Set and three
			// lists a draw each frame, as first written (canary.173), were garbage
			// on every frame: the likeliest cause of the 80 to 100 ms frames an
			// iPad then showed while the camera moved, not on its GPU.
			const every = this.gridOnlyAll || this.gridOnlyForced;
			const box = every ? null : this.gridOnlyBox;
			const lit = dark ? this.chunksLit(draw.chunks, darkKey) : null;
			let runs: number[];
			if (!box && !lit) {
				runs = shownRuns(chunks, flags);
				// Drawn with the rest, by its runs, where other draws are split;
				// grid-only with gridOnlyTest, and none of it with the rest.
				if (this.gridOnlyForced) {
					this.runsGrid.set(draw, runs);
					this.runsRest.set(draw, NO_RUNS);
				} else this.runsRest.set(draw, runs);
			} else {
				let kept = this.splitKept.get(draw);
				if (!kept) this.splitKept.set(draw, (kept = { all: [], grid: [], dark: [], rest: [] }));
				kept.all.length = 0;
				kept.grid.length = 0;
				kept.dark.length = 0;
				kept.rest.length = 0;
				for (let i = 0; i < chunks.length; i++) {
					if ((flags[i] & CHUNK_SHOWN) === 0) continue;
					const c = chunks[i];
					addRun(kept.all, c.first, c.count);
					const group =
						lit && lit[i] === 0
							? kept.dark
							: every || (box && boxHolds(box, c.min, c.max))
								? kept.grid
								: kept.rest;
					addRun(group, c.first, c.count);
				}
				runs = kept.all;
				this.runsGrid.set(draw, kept.grid);
				this.runsDark.set(draw, kept.dark);
				this.runsRest.set(draw, kept.rest);
			}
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

	/**
	 * A draw's runs as cull makes them, with its test switch runsJoinedTest:
	 * each run joined to the one before it in its list across a gap of
	 * WEBGL2_RUN_GAP parts or fewer whose chunks are all CHUNK_OUT_OF_VIEW
	 * alone in `flags` (see testChunks); for the grid-only, dark and other
	 * groups, only where no chunk of another group is drawn between. What a
	 * joined run draws past its own chunks lies outside the view, where the
	 * GPU draws nothing of it.
	 */
	private joinRuns(
		draw: { chunks?: Chunk[] },
		flags: Uint8Array,
		darkKey: number | null,
	): number[] {
		const chunks = draw.chunks ?? [];
		const every = this.gridOnlyAll || this.gridOnlyForced;
		const box = every ? null : this.gridOnlyBox;
		const lit = darkKey !== null ? this.chunksLit(chunks, darkKey) : null;
		let kept = this.splitKept.get(draw);
		if (!kept) this.splitKept.set(draw, (kept = { all: [], grid: [], dark: [], rest: [] }));
		const { all, grid, dark, rest } = kept;
		all.length = 0;
		grid.length = 0;
		dark.length = 0;
		rest.length = 0;
		const split = !!box || !!lit;
		// The last chunk each list took; the last chunk left out that is not
		// merely out of view (hard), and the last drawn or hard (any).
		let lastAll = -1;
		let lastGrid = -1;
		let lastDark = -1;
		let lastRest = -1;
		let hard = -1;
		let any = -1;
		for (let i = 0; i < chunks.length; i++) {
			const f = flags[i];
			if ((f & CHUNK_SHOWN) === 0) {
				if ((f & CHUNK_OUT_OF_VIEW) === 0) {
					hard = i;
					any = i;
				}
				continue;
			}
			const c = chunks[i];
			joinRun(all, lastAll, hard, c.first, c.count);
			lastAll = i;
			if (split) {
				if (lit && lit[i] === 0) {
					joinRun(dark, lastDark, any, c.first, c.count);
					lastDark = i;
				} else if (every || (box && boxHolds(box, c.min, c.max))) {
					joinRun(grid, lastGrid, any, c.first, c.count);
					lastGrid = i;
				} else {
					joinRun(rest, lastRest, any, c.first, c.count);
					lastRest = i;
				}
			}
			any = i;
		}
		if (split) {
			this.runsGrid.set(draw, grid);
			this.runsDark.set(draw, dark);
			this.runsRest.set(draw, rest);
		} else if (this.gridOnlyForced) {
			// gridOnlyTest: grid-only, and none of it with the rest.
			this.runsGrid.set(draw, all);
			this.runsRest.set(draw, NO_RUNS);
		} else this.runsRest.set(draw, all);
		return all;
	}

	/** How many of a draw's instances this frame draws. */
	private shown(draw: { count: number }): number {
		const runs = this.runs.get(draw);
		if (!runs) return draw.count;
		let n = 0;
		for (let i = 1; i < runs.length; i += 2) n += runs[i];
		return n;
	}

	/** Wireframe only: each draw's edges, found the first time they are asked for. */
	private edgeCache = new WeakMap<object, Uint32Array>();
	private wires(pass: GPURenderPassEncoder, draws: Draw[]): void {
		for (const draw of draws) {
			if (!draw.edges) {
				let found = this.edgeCache.get(draw.mesh);
				if (!found) {
					found = featureEdges(draw.mesh);
					this.edgeCache.set(draw.mesh, found);
				}
				draw.edges = { buffer: this.make(found, BUFFER.INDEX), count: found.length };
			}
			if (draw.edges.count === 0) continue;
			pass.setVertexBuffer(0, draw.vertices);
			pass.setVertexBuffer(1, draw.instances);
			pass.setIndexBuffer(draw.edges.buffer, "uint32");
			const runs = this.runs.get(draw);
			if (!runs) {
				pass.drawIndexed(draw.edges.count, draw.count);
				this.tally.draws++;
				continue;
			}
			for (let i = 0; i < runs.length; i += 2)
				pass.drawIndexed(draw.edges.count, runs[i + 1], 0, 0, runs[i]);
			this.tally.draws += runs.length / 2;
		}
		this.count(draws);
	}

	/**
	 * The GPU's time for each pass, where the browser can time passes: a pair
	 * of stamps a pass, read back a frame or so later and summed by kind.
	 */
	private static readonly STAMPS = 128;
	/**
	 * The stamps' query set and resolve buffer, and buffers to read them back
	 * in: a few, so a frame's stamps are read while the last frame's still are.
	 */
	private timing?: { set: GPUQuerySet; resolve: GPUBuffer; free: GPUBuffer[]; made: number };
	private static readonly STAMP_READS = 4;
	/**
	 * Each stamped pass's kind, for Automatic (null: stamped only for a
	 * profile), and its profile stage, given when the stage is cut.
	 */
	private stamps: ("shadows" | "scene" | "post" | null)[] = [];
	private stampStages: (Stage | undefined)[] = [];
	private gpuTimes: RenderStats["gpu"] = null;
	/** The last timed frame's GPU time by stage, and when it was read: see stageTimes. */
	private lastStages: { stages: StageFrame; at: number } | null = null;
	stageTimes(): { stages: StageFrame; at: number } | null {
		return this.lastStages;
	}
	/** While profiling: each frame's GPU time by stage, from the stamps. */
	private gpuSink: StageSink | null = null;
	/** How often the passes are timed (see setTimers), and whether this frame is. */
	private timerMode: TimerMode = "every";
	private timedFrames = 0;
	private stampThis = true;
	setTimers(mode: TimerMode): void {
		if (mode === this.timerMode) return;
		this.timerMode = mode;
		// No times now, rather than the last ones standing for every frame after.
		if (mode === "off") this.gpuTimes = null;
	}
	private stamp(
		kind: "shadows" | "scene" | "post" | null,
	): GPURenderPassTimestampWrites | undefined {
		const t = this.timing;
		if (kind === null && !this.gpuSink) return undefined;
		if (!this.stampThis && !this.gpuSink) return undefined;
		if (!t || (this.stamps.length + 1) * 2 > WebGpuView.STAMPS) return undefined;
		const at = this.stamps.length * 2;
		this.stamps.push(kind);
		return { querySet: t.set, beginningOfPassWriteIndex: at, endOfPassWriteIndex: at + 1 };
	}
	/** The passes stamped since the last cut belong to `stage`. */
	private stampsAre(stage: Stage): void {
		for (let i = this.stampStages.length; i < this.stamps.length; i++) this.stampStages[i] = stage;
	}
	private readStamps(encoder: GPUCommandEncoder): (() => void) | undefined {
		const t = this.timing;
		const kinds = this.stamps;
		const stages = this.stampStages;
		const gpuSink = this.gpuSink;
		this.stamps = [];
		this.stampStages = [];
		if (!t || kinds.length === 0) return undefined;
		let read = t.free.pop();
		if (!read && t.made < WebGpuView.STAMP_READS) {
			t.made++;
			read = this.device.createBuffer({
				size: WebGpuView.STAMPS * 8,
				usage: BUFFER.MAP_READ | BUFFER.COPY_DST,
			});
		}
		// Every buffer still being read: this frame goes untimed.
		if (!read) return undefined;
		const into = read;
		const bytes = kinds.length * 16;
		encoder.resolveQuerySet(t.set, 0, kinds.length * 2, t.resolve, 0);
		encoder.copyBufferToBuffer(t.resolve, 0, into, 0, bytes);
		return () => {
			into.mapAsync(MAP_READ, 0, bytes).then(
				() => {
					const ns = new BigUint64Array(into.getMappedRange(0, bytes));
					const sum = { shadows: 0, scene: 0, post: 0 };
					const byStage: StageFrame = {};
					// Each pass from where the one before it ended: see passTimes.
					const times = passTimes(ns);
					kinds.forEach((kind, j) => {
						const took = times[j];
						if (!Number.isFinite(took)) return;
						if (kind) sum[kind] += took;
						const stage = stages[j];
						if (stage) byStage[stage] = (byStage[stage] ?? 0) + took;
					});
					into.unmap();
					t.free.push(into);
					this.gpuTimes = sum;
					this.lastStages = { stages: byStage, at: performance.now() };
					gpuSink?.(byStage);
				},
				() => {
					t.free.push(into);
				},
			);
		};
	}
	/** The glow the place's BloomEffect asks for: see `glowShape`. */
	private shape: GlowShape = glowShape(undefined, false);
	/** The glow's width the blur's parameters were last written for: glowSpread's for one texel. */
	private shapeSpread = -1;
	/** The glow's source at the view's size, resolved, before it is averaged down. */
	private glowFull?: GPUTexture;
	private glow?: {
		a: GPUTexture;
		b: GPUTexture;
		/** The wide blur, and its spare: a quarter of the view's size (qw x qh). */
		c: GPUTexture;
		d: GPUTexture;
		qw: number;
		qh: number;
		groups: GPUBindGroup[];
		w: number;
		h: number;
		/** The four's format: see glowFormat. */
		format: GPUTextureFormat;
	};
	private msaa?: GPUTexture;
	private depth?: GPUTexture;
	private pickTarget?: GPUTexture;
	private pickDepth?: GPUTexture;
	private pickRead!: GPUBuffer;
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
		this.glowHeld = false;
		this.placeHeld = false;
		if (on === this.glassHides) return;
		this.glassHides = on;
		if (this.scene) this.setScene(this.scene);
	}

	/** What the marks over the place are drawn by this frame. */
	private marksFrame(viewProj: Float32Array, camera: Camera): GizmoFrame {
		return {
			viewProj,
			...pulledTo(camera),
			width: this.width,
			height: this.height,
			ratio: this.width / (this.canvas?.clientWidth || this.width),
			outline: this.outlineWidth,
			edge: this.outlineEdge,
		};
	}

	/** The outline's width in the canvas's own pixels, and its edge's. */
	private band(): number {
		return this.outlineWidth * (this.width / (this.canvas?.clientWidth || this.width));
	}
	private rim(): number {
		return gizmoEdge(this.outlineEdge, this.band() / this.outlineWidth);
	}

	/**
	 * The lit pipelines -- the solid parts, the see-through ones and Glass --
	 * as described, to build them again for one set of switches; and those
	 * built, by the switches' bits. Null while one compiles: the pipelines
	 * built for every switch draw meanwhile.
	 */
	private litDescs: Partial<Record<LitKind, GPURenderPipelineDescriptor>> = {};
	private litBuilt = new Map<number, Record<LitKind, GPURenderPipeline> | null>();
	private litPending = new Map<number, Promise<void>>();

	pipelinesReady(): Promise<void> {
		// A view waiting for its shaders is drawn first: they are the ones asked about.
		if (this.renderAsked && this.viewsPending)
			return this.viewsPending.then(() => this.pipelinesReady());
		const bits = this.litBits();
		this.litFor(bits);
		const waits: Promise<unknown>[] = [this.litPending.get(bits) ?? Promise.resolve()];
		// The parts drawn grid-only, and those no light reaches, have pipelines
		// of their own (gridOnlyFor, darkFor), built the first time they are
		// asked for: those too, or what is measured after a switch changes is
		// those parts drawn with the switches' own, the light loop at each
		// pixel, until they are built (a light kind turned off, Dec 2026).
		if (this.gridCell !== null && this.hasLights) {
			this.gridOnlyFor(bits);
			waits.push(this.solidPending.get(gridOnlyBits(bits)) ?? Promise.resolve());
		}
		if ((bits & DARK_BITS) !== 0) {
			this.darkFor(bits);
			waits.push(this.solidPending.get(darkBits(bits)) ?? Promise.resolve());
		}
		// The water's, where there is water.
		if (this.waterDraws.size > 0) {
			this.waterPipesNow();
			waits.push(this.waterPending ?? Promise.resolve());
			if (featureOn(this.render.features, "waterSwitchesTest"))
				waits.push(this.waterOwnFor(this.waterBits(bits)).done);
		}
		// Terrain's own, where the place has terrain (terrainPairFor).
		if (this.terrainOwn.size > 0) {
			const wait = (b: number) => {
				this.terrainPairFor(b);
				waits.push(this.terrainPending.get(this.terrainKey(b)) ?? Promise.resolve());
			};
			wait(bits);
			// And those its test switch draws it by (drawTerrain).
			if (featureOn(this.render.features, "terrainGridTest")) {
				if (this.gridCell !== null && this.hasLights) wait(gridOnlyBits(bits));
				if ((bits & DARK_BITS) !== 0) wait(darkBits(bits));
			}
		}
		// The passes built for the switches too (passFor), those the switches
		// and the place draw, and the cube's halving where it waits for its
		// first use: what is timed is drawn with them, not with what stands in.
		// An SSREffect's kept frame's pipelines, where one is drawn.
		if (bits & FEATURE_BIT.ssr) {
			this.wantSeenPipes();
			waits.push(this.ssrSeenPending ?? Promise.resolve());
		}
		// A SketchbookEffect's passes, where one is asked for.
		if (this.sketchWanted(this.postOn) && !this.sketchReady())
			waits.push(this.sketchPending ?? Promise.resolve());
		// And its extended page, where a frame has asked for it.
		if (this.sketch) waits.push(this.sketch.passes.settled());
		// A PainterlyEffect's, the same.
		if (this.paintWanted(this.postOn) && !this.paint)
			waits.push(this.paintPending ?? Promise.resolve());
		if (this.paint) waits.push(this.paint.passes.settled());
		for (const kind of this.passesWanted()) {
			this.passFor(kind, bits);
			waits.push(this.passPending.get(passKey(kind, bits)) ?? Promise.resolve());
		}
		if (featureOn(this.render.features, "sceneReflections")) {
			this.wantPipelines("reflHalve");
			waits.push(this.deferred.get("reflHalve")?.done ?? Promise.resolve());
		}
		// See-through Glass's tint, where the place has such Glass.
		if (this.glass.length > 0) {
			this.wantPipelines("glassTint");
			waits.push(this.deferred.get("glassTint")?.done ?? Promise.resolve());
		}
		// The depth of field's test switches' own, built at their first use.
		this.dofTests();
		for (const name of ["dofQuarter", "dofComposite", "dofOver"])
			waits.push(this.deferred.get(name)?.done ?? Promise.resolve());
		// The glow's compact blur (hdr32Test): what is timed blurs into its targets.
		if (this.hdr32On()) {
			this.wantPipelines("glowDown32", "glowBlur32");
			for (const name of ["glowDown32", "glowBlur32"])
				waits.push(this.deferred.get(name)?.done ?? Promise.resolve());
		}
		return Promise.all(waits).then(() => undefined);
	}

	/** Asked for when something it waited for is ready: a pipeline built for the switches. */
	onRedraw?: () => void;

	/** Whether any of the place's materials has grain or a pattern: see sceneGrainy. */
	private grainy = true;

	/** Whether the place has any PointLight, SpotLight or SurfaceLight of a kind switched on: see setLights. */
	private hasLights = true;
	/** The place's lights, every kind: those of the kinds switched on are given the shaders (lightsOfKinds). */
	private sceneLights: readonly number[] | undefined;

	/**
	 * kindLights' lists for the place's lights `from`, by the switches they
	 * were made for: the same list each time a switch comes back, so its grid
	 * is made once (lightGridFor keeps one a list), not again on the page at
	 * every turn of a light kind's switch (a large place's took about 12 to
	 * 47 ms of a desktop CPU each time, Dec 2026).
	 */
	private kindKept: {
		from: readonly number[] | undefined;
		lists: Map<string, readonly number[] | undefined>;
	} | null = null;

	/** The place's lights of the kinds the switches have on. */
	private kindLights(
		features: RenderFeatures = this.render.features,
	): readonly number[] | undefined {
		const point = featureOn(features, "pointLights");
		const spot = featureOn(features, "spotLights");
		const surface = featureOn(features, "surfaceLights");
		const key = `${point} ${spot} ${surface}`;
		let kept = this.kindKept;
		if (!kept || kept.from !== this.sceneLights)
			this.kindKept = kept = { from: this.sceneLights, lists: new Map() };
		const lists = kept.lists;
		if (lists.has(key)) return lists.get(key);
		const lights = lightsOfKinds(this.sceneLights, { point, spot, surface });
		lists.set(key, lights);
		return lights;
	}

	/**
	 * The switches' bits the lit pipelines are built for: those on, less the
	 * ones for what the place has none of -- lights, Neon, CrackedLava -- whose
	 * code would only take room.
	 */
	private litBits(features: RenderFeatures = this.render.features): number {
		let bits = featureBits(features);
		// The light grid and Soft, for the pipeline's own constants (see litFor):
		// bits no switch has.
		if (this.gridCell !== null) bits |= LIT_GRID;
		if (this.lighting?.soft) bits |= LIT_SOFT;
		if (this.softLayer) bits |= LIT_SOFT_CASCADE;
		if (this.softLayer && passesOf(features).sunThroughThin) bits |= LIT_SOFT_LEAK;
		if (passesOf(features).simpleSun) bits |= LIT_SUN_SIMPLE;
		if (this.gridCell !== null && this.hasLights && featureOn(features, "gridOnceTest"))
			bits |= LIT_GRID_ONCE;
		if (!this.hasLights)
			bits &= ~(
				FEATURE_BIT.pointLights |
				FEATURE_BIT.spotLights |
				FEATURE_BIT.surfaceLights |
				FEATURE_BIT.lightHighlights
			);
		if (!this.glowing)
			bits &= ~(
				FEATURE_BIT.neon |
				FEATURE_BIT.neonGlow |
				// CrackedLava's own light kept for terrain's: its halo is not the lit pipelines'.
				(this.terrainLava ? 0 : FEATURE_BIT.lava) |
				FEATURE_BIT.lavaHalo
			);
		// Every terrain material has a grain.
		if (!this.grainy && this.terrainOwn.size === 0) bits &= ~FEATURE_BIT.grain;
		// An SSREffect drawn: a bit no switch has, as the grid's are.
		if (bits & FEATURE_BIT.reflections && this.ssrWanted()) bits |= FEATURE_BIT.ssr;
		const out = this.lampBit(bits);
		// A CloudEffect's shadows: past the bits, see LIT_CLOUD_SHADE.
		const shade = this.cloudShadeWanted(features) ? LIT_CLOUD_SHADE : 0;
		// A WeatherEffect's surfaces: past those, see LIT_WEATHER.
		const past = shade + (this.weatherCoverWanted() ? LIT_WEATHER : 0);
		// And without the debugging views, while none that needs them is drawn.
		const bare = featureOn(features, "bareShadersTest") && drawnBare(this.render.mode);
		return withPast(out, past + (bare ? LIT_BARE : 0));
	}

	private lit(kind: LitKind, desc: GPURenderPipelineDescriptor): GPURenderPipelineDescriptor {
		this.litDescs[kind] = desc;
		return desc;
	}

	/**
	 * The lit pipelines for these switches: built for them once compiled, the
	 * ones for every switch until then. A set built is kept, so turning a
	 * switch back is no wait.
	 */
	private litFor(bits: number): Record<LitKind, GPURenderPipeline> | null {
		const built = this.litBuilt.get(bits);
		if (built) return built;
		if (built === undefined) {
			this.litBuilt.set(bits, null);
			const d = this.device;
			const from = performance.now();
			const kinds = Object.keys(this.litDescs) as LitKind[];
			// The lamps' and the images' read nothing of a WeatherEffect's
			// surfaces (ownDesc): with them, the set without them has the same.
			const dry = weathered(bits) ? this.litBuilt.get(bits - LIT_WEATHER) : null;
			const run = this.lineFor(bits);
			const pending = Promise.all(
				kinds.map((kind) => {
					const same = dry && (kind === "lamps" || kind === "image") ? dry[kind] : null;
					if (same) return Promise.resolve(same);
					// Its module made in its turn too: Safari parses one in its GPU process.
					return run(() => {
						const desc = this.ownDesc(kind, this.litDescs[kind]!, bits);
						const fragment = desc.fragment!;
						const built = {
							...desc,
							fragment: {
								...fragment,
								module:
									desc === this.litDescs[kind]
										? this.litModule(fragment.module, bits)
										: fragment.module,
								constants: { ...fragment.constants, ...litConstants(bits) },
							},
						};
						return this.traceShaders
							? this.traced(`lit ${kind} (set ${bits})`, built)
							: d.createRenderPipelineAsync(built);
					});
				}),
			).then(
				(pipes) => {
					this.noteSlowBuild(`lit set ${bits}`, from);
					const set = Object.fromEntries(kinds.map((k, i) => [k, pipes[i]])) as Record<
						LitKind,
						GPURenderPipeline
					>;
					// An SSREffect's own, and the clouds' shadows', draw with their group: see litGroup.
					kinds.forEach((k, i) => {
						const own = this.ownGroupOf(k, bits);
						if (own) this.ownPipes.set(pipes[i], own);
					});
					this.litBuilt.set(bits, set);
					this.litLast = set;
					if (!isBare(bits)) this.litLastViews = set;
					// The passes for the same switches next, after the set the
					// first frame waits for rather than beside it.
					if (bits === this.litBits())
						for (const kind of this.passesWanted()) this.passFor(kind, bits);
					this.noteReady();
					this.onRedraw?.();
				},
				// Not built: the pipelines for every switch go on drawing, and it
				// is said among the GPU's errors (a console warning alone left the
				// Dawn test passing on a pipeline set that never built).
				(err) => {
					this.buildsFailed++;
					console.warn("Place Editor: the pipelines for these switches did not build.", err);
					this.noteGpuError(`The pipelines for switches ${bits} did not build: ${String(err)}`);
				},
			);
			this.litPending.set(bits, pending);
		}
		return this.litMeanwhile(bits);
	}

	/**
	 * Whether init builds the lit pipelines for every switch (FEATURES all
	 * set, LIT_ASK), drawn while a set for the switches compiles. Settings'
	 * "Build every shader" (autoBuildWanted): on, by default, with a mouse.
	 * Off, as on a touch screen, a start builds only the set for its own
	 * switches: on an A15 iPad the catch-all set was half a cold start's
	 * 27 s, built only to be replaced (start log, 4 Dec 2026). The same for the
	 * other passes that read the switches (passPipeline): the reflection cube,
	 * the coarse cells and the glow's source, 7.4 s of the A15's 11.7 s traced
	 * start (6 Dec 2026). Set before init.
	 */
	buildCatchAll = true;
	/** It opens beside another window that is worked in, which comes first: see pipelineLine.ts. */
	beside = false;

	/** One of init's lit pipelines: described always, built only with buildCatchAll. */
	private litPipeline(
		set: (p: GPURenderPipeline) => void,
		desc: GPURenderPipelineDescriptor,
	): void {
		if (this.buildCatchAll) this.pipeline(set, desc);
	}

	/**
	 * What draws while the set for the switches compiles: the same switches'
	 * set with the debugging views or without (LIT_BARE), whose picture is the
	 * same; the catch-all set where built; without it, the set last built (the
	 * switches before a change, for a moment); before any, none, and the frame
	 * is left empty. A debugging view is never drawn by a set without them.
	 */
	private litMeanwhile(bits: number): Record<LitKind, GPURenderPipeline> | null {
		const bare = drawnBare(this.render.mode);
		const twin = bare ? this.litBuilt.get(asBare(bits, !isBare(bits))) : null;
		if (twin) return twin;
		if (
			this.solid &&
			this.solidWrite &&
			this.blended &&
			this.glassBlended &&
			this.lampsPipe &&
			this.imagePipeline
		)
			return {
				solid: this.solid,
				solidWrite: this.solidWrite,
				blended: this.blended,
				glassBlended: this.glassBlended,
				lamps: this.lampsPipe,
				image: this.imagePipeline,
			};
		return bare ? this.litLast : this.litLastViews;
	}
	/** The lit set last built for some switches, and the last with the debugging views: see litMeanwhile. */
	private litLast: Record<LitKind, GPURenderPipeline> | null = null;
	private litLastViews: Record<LitKind, GPURenderPipeline> | null = null;

	/**
	 * How the pipelines for a lit key are built (litFor, solidPairFor,
	 * terrainPairFor): side by side, or, for a key with a WeatherEffect's
	 * surfaces or a CloudEffect's shadows once a set has drawn, one at a
	 * time in the passes' line (passChain), a moment after each that took
	 * long. Turned on in a place already drawn, their dozen pipelines built
	 * side by side in Safari's GPU process stalled the frames behind them
	 * all at once: a large stutter on an M2 iPad as rain's wet surfaces
	 * compiled (1.1.0-rc.19, 22 Dec 2026). One at a time, the frames go on
	 * between them, drawn with the set before until the new one is built.
	 *
	 * On an Apple GPU every key's are, the first too: Automatic's Level 10
	 * set, cold in Safari's cache, compiled side by side after the first
	 * frame, and the whole page stopped for about 15 seconds on an M2 iPad
	 * (1.1.0-rc.19, 22 Dec 2026), as test 10's start had on rc.18 and the
	 * A12X at canary.259. The pipelines for every switch draw meanwhile.
	 */
	private lineFor(bits: number): <T>(make: () => Promise<T>) => Promise<T> {
		if (/apple/i.test(this.gpuName)) return (make) => this.inLine(make);
		if (this.litLast === null || !(weathered(bits) || cloudShaded(bits))) return (make) => make();
		return (make) => this.inLine(make);
	}

	/** One build in the passes' line (passChain): after those asked for before, a pause after it if it took long. */
	private inLine<T>(make: () => Promise<T>): Promise<T> {
		let took = 0;
		const job = this.passChain.then(async () => {
			const start = performance.now();
			try {
				return await make();
			} finally {
				took = performance.now() - start;
			}
		});
		const pause = () =>
			took < 50 ? undefined : new Promise<void>((wait) => setTimeout(wait, WARM_PAUSE_MS));
		this.passChain = job.then(pause, pause);
		return job;
	}

	/**
	 * The lit pipelines for each set of switches, built ahead (a quality
	 * level's, for this place), and upscaling's: so changing level later
	 * waits for none. `progress` hears each set as it is built. Answers how
	 * many pipelines were asked for.
	 */
	async warmShaders(
		sets: readonly RenderFeatures[],
		progress?: (done: number, of: number) => void,
	): Promise<number> {
		// Each set's bits, with the passes those switches draw (passesWanted).
		const wanted = new Map<number, PassKind[]>();
		for (const f of sets) {
			const b = this.litBits(f);
			if (!wanted.has(b)) wanted.set(b, this.passesWanted(f));
		}
		this.makeUpscale();
		const upscale = this.compiling.splice(0);
		const of = wanted.size + upscale.length;
		let done = 0;
		let passes = 0;
		progress?.(0, of);
		const step = () => progress?.(++done, of);
		// One set at a time, a moment between: asked for all at once, a dozen
		// sets of the lit pipelines at a time compiled in Safari's GPU process
		// together, and an A15 iPad froze a few seconds after the place came up
		// whenever the shaders had changed (4 Dec 2026).
		for (const [b, kinds] of wanted) {
			this.litFor(b);
			for (const kind of kinds) this.passFor(kind, b);
			passes += kinds.length;
			await Promise.all([
				this.litPending.get(b),
				...kinds.map((kind) => this.passPending.get(passKey(kind, b))),
			]).then(step, step);
			await new Promise((wait) => setTimeout(wait, WARM_PAUSE_MS));
		}
		await Promise.all(upscale.map((job) => job.then(step, step)));
		return (
			wanted.size * Object.keys(this.litDescs).length + passes + Object.keys(this.upPipes).length
		);
	}

	/**
	 * The other passes' pipelines as described (passPipeline): the reflection
	 * cube's, the coarse cells' fill and the glow's source, whose shaders read
	 * FEATURES through the lighting and glow functions. On the A15's traced
	 * start (6 Dec 2026) the six built for every switch took 1.1 to 1.7 s each,
	 * where the lit set built for its switches took 3 to 23 ms a pipeline: with
	 * FEATURES a constant, Safari leaves out the code for what is off. So they
	 * are built for the switches too, and those for every switch only with
	 * buildCatchAll, to draw while the switches' own compile.
	 */
	private passDescs: Partial<Record<PassKind, GPURenderPipelineDescriptor>> = {};
	/** Those built for every switch at init (buildCatchAll). */
	private passGeneric: Partial<Record<PassKind, GPURenderPipeline>> = {};
	/** Those built for one set of switches, by passKey; null while compiling. */
	private passBuilt = new Map<string, GPURenderPipeline | null>();
	/** Each asked for, done when built or failed: see pipelinesReady. */
	private passPending = new Map<string, Promise<void>>();
	/** The one last built for some switches, by kind: drawn while another set's compiles. */
	private passLast: Partial<Record<PassKind, GPURenderPipeline>> = {};
	/** The switches' bits of the frame being drawn: the passes ask for their pipelines with these. */
	private frameBits = 0;
	/** Whether "Pipelines ready" is in the start log: see noteReady. */
	private readyLogged = false;

	/** One of the passes' pipelines (see passDescs): described always, built at init only with buildCatchAll. */
	private passPipeline(kind: PassKind, desc: GPURenderPipelineDescriptor): void {
		this.passDescs[kind] = desc;
		if (this.buildCatchAll) this.pipeline((p) => (this.passGeneric[kind] = p), desc);
	}

	/**
	 * A pass's pipeline for these switches once built; until then, the one for
	 * every switch where built, or the one last built for other switches (as
	 * litMeanwhile); before any, null, and the pass is not drawn that frame.
	 */
	/** The passes' builds, in a line: see passFor. */
	private passChain: Promise<unknown> = Promise.resolve();

	private passFor(kind: PassKind, bits: number): GPURenderPipeline | null {
		const key = passKey(kind, bits);
		const built = this.passBuilt.get(key);
		if (built) return built;
		const desc = this.passDescs[kind];
		// For every switch and built at init (Build every shader): that one.
		const generic = this.passGeneric[kind];
		if (everySwitch(kind) && generic) return generic;
		if (built === undefined && desc) {
			this.passBuilt.set(key, null);
			const fragment = desc.fragment!;
			const own = everySwitch(kind)
				? desc
				: {
						...desc,
						// As a u32: see litFor.
						fragment: { ...fragment, constants: { ...fragment.constants, FEATURES: bits >>> 0 } },
					};
			const from = performance.now();
			// One at a time, a moment between, after any already asked for: asked
			// for together as the lit set landed, six of these compiled side by
			// side in Safari's GPU process while the place's assets loaded, and an
			// A12X iPad froze at 72 of 122 assets (canary.259, 6 Dec 2026), as
			// the A15 had over the quality levels' sets (see warmShaders).
			let took = 0;
			const job = this.passChain.then(async () => {
				const start = performance.now();
				try {
					return await (this.traceShaders
						? this.traced(`${kind} (set ${bits})`, own)
						: this.device.createRenderPipelineAsync(own));
				} finally {
					took = performance.now() - start;
				}
			});
			// The pause only after a real compile: one the browser kept is no strain.
			const pause = () =>
				took < 50 ? undefined : new Promise<void>((wait) => setTimeout(wait, WARM_PAUSE_MS));
			this.passChain = job.then(pause, pause);
			this.passPending.set(
				key,
				job.then(
					(p) => {
						this.noteSlowBuild(`${kind} for set ${bits}`, from);
						this.passBuilt.set(key, p);
						this.passLast[kind] = p;
						this.passLanded(kind, bits);
						this.noteReady();
						this.onRedraw?.();
					},
					// Not built: what stands in goes on drawing, said among the GPU's errors.
					(err) => {
						this.buildsFailed++;
						this.noteGpuError(
							`The ${kind} pipeline for switches ${bits} did not build: ${String(err)}`,
						);
					},
				),
			);
		}
		return this.passGeneric[kind] ?? this.passLast[kind] ?? null;
	}

	/**
	 * Whether `used` stands in for the pass's own pipeline for these switches:
	 * one built for other switches, or none. The one for every switch draws
	 * the same as the switches' own, so it does not.
	 */
	private passStandIn(kind: PassKind, bits: number, used: GPURenderPipeline | null): boolean {
		if (!this.passDescs[kind]) return false;
		const own = this.passBuilt.get(passKey(kind, bits));
		if (own && used === own) return false;
		return used === null || used !== this.passGeneric[kind];
	}

	/** A pass's own pipeline built: what was drawn with a stand-in for these switches, drawn again. */
	private passLanded(kind: PassKind, bits: number): void {
		if (plainBits(bits) !== plainBits(this.litBits())) return;
		if ((kind === "refl" || kind === "reflImage") && this.reflStandIn) {
			this.reflStandIn = false;
			this.reflStale();
		}
		if (kind === "coarse" && this.coarseStandIn) {
			this.coarseStandIn = false;
			this.coarseStale = true;
		}
	}

	/**
	 * The passes these switches draw in this place: the reflection cube's with
	 * scene reflections on, the coarse cells' with Grid and sky shadows, the
	 * glow's source with a glowing part and its glow on.
	 */
	private passesWanted(features: RenderFeatures = this.render.features): PassKind[] {
		const kinds: PassKind[] = [];
		if (featureOn(features, "sceneReflections")) kinds.push("refl", "reflImage");
		if (this.ambientGrid && featureOn(features, "skyShadows")) kinds.push("coarse");
		if ((this.glowing || this.lavaGlows(features)) && passesOf(features).glow)
			kinds.push("glowSolid", "glowSeen", "glowOnDepth");
		return kinds.filter((kind) => !!this.passDescs[kind]);
	}

	/**
	 * "Pipelines ready" in the start log, once: when the lit set and the
	 * passes for the switches as they are now are all built. The controller's
	 * count of redraws asked for (Redrawn) is mostly textures and meshes
	 * arriving: 1171 on the A15's start (6 Dec 2026).
	 */
	private noteReady(): void {
		if (this.readyLogged || !startOpen()) return;
		const bits = this.litBits();
		if (!this.litBuilt.get(bits)) return;
		if (this.passesWanted().some((kind) => !this.passBuilt.get(passKey(kind, bits)))) return;
		this.readyLogged = true;
		logStep("Pipelines ready", `set ${bits}`);
	}

	/** The pipelines init asked for, compiling side by side: see pipeline. */
	private compiling: Promise<void>[] = [];

	/**
	 * A pipeline compiled away from the page, put where `set` puts it once it
	 * is: for init's pipelines only, as init waits for them. One the device
	 * turns down is made as before, so it fails as it did.
	 */
	private pipeline(set: (p: GPURenderPipeline) => void, desc: GPURenderPipelineDescriptor): void {
		const d = this.device;
		const from = performance.now();
		const name = desc.fragment?.entryPoint ?? desc.vertex.entryPoint ?? "?";
		if (this.traceShaders) {
			this.compiling.push(this.traced(`${desc.vertex.entryPoint}/${name}`, desc).then(set));
			return;
		}
		this.compiling.push(
			d
				.createRenderPipelineAsync(desc)
				.then(set, () => set(d.createRenderPipeline(desc)))
				.then(() => this.noteSlowBuild(name, from)),
		);
	}

	/**
	 * A pipeline a view of the Rendering panel's draws with alone (Wireframe,
	 * the heatmaps, Overdraw, Triangle density), described now and built the
	 * first time a frame asks for it (wantPipelines). Built at every start,
	 * they were five more of the shaders a tablet compiled before its first
	 * frame, one a copy of the lit shader (shader review, 4 Dec 2026).
	 */
	private deferPipeline(
		name: string,
		set: (p: GPURenderPipeline) => void,
		desc: GPURenderPipelineDescriptor,
	): void {
		this.deferred.set(name, { set, desc, asked: false });
	}
	private deferred = new Map<
		string,
		{
			set: (p: GPURenderPipeline) => void;
			desc: GPURenderPipelineDescriptor;
			asked: boolean;
			/** Settled once built or failed: see pipelinesReady. */
			done?: Promise<void>;
		}
	>();

	/** The deferred pipelines named, built if not yet asked for; the view drawn again once each is. */
	private wantPipelines(...names: string[]): void {
		for (const name of names) {
			const job = this.deferred.get(name);
			if (!job || job.asked) continue;
			job.asked = true;
			const d = this.device;
			const from = performance.now();
			// Traced, in the start log with the rest (traceShaders).
			const built = this.traceShaders
				? this.traced(`${name} (first use)`, job.desc)
				: d.createRenderPipelineAsync(job.desc);
			job.done = built.then(
				(p) => {
					job.set(p);
					this.noteSlowBuild(name, from);
					this.onRedraw?.();
				},
				(err) => this.noteGpuError(`The ${name} pipeline did not build: ${String(err)}`),
			);
		}
	}

	/**
	 * A pipeline that took long to build, into the start log: which, and how
	 * long from being asked for (several build side by side, so a time includes
	 * waiting its turn). A few only, so the start's own steps still fit.
	 */
	private noteSlowBuild(name: string, from: number): void {
		const ms = performance.now() - from;
		if (ms < SLOW_BUILD_MS || this.slowBuilds >= SLOW_BUILDS_LOGGED) return;
		this.slowBuilds++;
		logStep("Slow pipeline", `${name}, ${Math.round(ms)} ms`);
	}
	private slowBuilds = 0;

	/**
	 * "Time each shader at the next start" (takeShaderTrace): the shader's text
	 * made new to the browser (shaderModule), and every pipeline built alone,
	 * after the last, each one's own time in the start log. Built side by side,
	 * Safari answered a start's pipelines all at the same moment (13.3 s for
	 * fsNothing as for fs), which said nothing of what each costs, or whether a
	 * pipeline pays for the whole module or only the code it reaches: what
	 * splitting the module turns on (6 Dec 2026). Set before init.
	 */
	traceShaders = false;
	private traceChain: Promise<unknown> = Promise.resolve();

	/** One pipeline built after the last, timed: see traceShaders. */
	private traced(label: string, desc: GPURenderPipelineDescriptor): Promise<GPURenderPipeline> {
		const d = this.device;
		const run = this.traceChain.then(async () => {
			const from = performance.now();
			const p = await d.createRenderPipelineAsync(desc).catch(() => d.createRenderPipeline(desc));
			logStep("Pipeline", `${label}, ${Math.round(performance.now() - from)} ms`);
			return p;
		});
		this.traceChain = run.catch(() => undefined);
		return run;
	}

	/** Waits for the pipelines asked for, telling `progress` the share compiled as each is. */
	private async compiled(progress?: (shaders: number) => void): Promise<void> {
		const all = this.compiling;
		this.compiling = [];
		let done = 0;
		progress?.(0);
		await Promise.all(all.map((p) => p.then(() => progress?.(++done / all.length))));
	}

	async init(
		canvas: HTMLCanvasElement,
		scene: PlaceScene,
		progress?: (shaders: number) => void,
	): Promise<void> {
		this.canvas = canvas;
		const gpu = await gpuForPage();
		this.gpuName = gpu.name;
		this.astcOk = gpu.astc;
		this.hdr32Ok = gpu.rg11b10;
		// Timestamps where the adapter has them, for the Rendering panel's GPU times.
		const timed = gpu.timed;
		this.halfOn = this.half && gpu.half;
		this.pageDevice = gpu.device;
		// The page's device, what this view makes on it counted as its own, to
		// give back when it goes (see destroy).
		// Its pipelines are counted where they are asked for: in the lines below, where there are any.
		const apple = /apple/i.test(this.gpuName);
		const lined = apple || this.beside;
		this.device = trackedDevice(
			gpu.device,
			this.memory,
			this.shaderLog,
			lined ? undefined : this.shaderCount,
		);
		// An Apple GPU's pipelines compiled one at a time, from wherever asked: see pipelineLine.ts.
		if (apple) this.device = linedDevice(this.device, WARM_PAUSE_MS, 1, this.shaderCount);
		else if (this.beside)
			this.device = linedDevice(this.device, 0, secondLines(), this.shaderCount);
		gpu.device.addEventListener("uncapturederror", this.onGpuError);
		if (timed) {
			const n = WebGpuView.STAMPS;
			this.timing = {
				set: this.device.createQuerySet({ type: "timestamp", count: n }),
				resolve: this.device.createBuffer({
					size: n * 8,
					usage: BUFFER.QUERY_RESOLVE | BUFFER.COPY_SRC,
				}),
				free: [],
				made: 0,
			};
		}
		this.context = canvas.getContext("webgpu") as GPUCanvasContext;
		if (!this.context) throw new Error("no WebGPU context");
		this.format = navigator.gpu.getPreferredCanvasFormat();
		// The device itself: configure takes no stand-in for it.
		this.context.configure({ device: gpu.device, format: this.format, alphaMode: "opaque" });
		this.canvasRead = false;

		const d = this.device;
		const module = await this.shaderModule();
		const buffers: GPUVertexBufferLayout[] = [
			{
				arrayStride: 24,
				attributes: [
					{ shaderLocation: 0, offset: 0, format: "float32x3" },
					{ shaderLocation: 1, offset: 12, format: "float32x3" },
				],
			},
			{
				arrayStride: SCENE_STRIDE * 4,
				stepMode: "instance",
				attributes: [
					{ shaderLocation: 2, offset: 0, format: "float32x3" },
					{ shaderLocation: 3, offset: 12, format: "float32x3" },
					{ shaderLocation: 4, offset: 24, format: "float32x3" },
					{ shaderLocation: 5, offset: 36, format: "float32x3" },
					{ shaderLocation: 6, offset: 48, format: "unorm8x4" },
					{ shaderLocation: 7, offset: 52, format: "uint32" },
					{ shaderLocation: 8, offset: 56, format: "uint32" },
				],
			},
		];
		const groupEntries: GPUBindGroupLayoutEntry[] = [
			{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: {} },
			{ binding: 1, visibility: STAGE.FRAGMENT, texture: { viewDimension: "2d-array" } },
			{ binding: 2, visibility: STAGE.FRAGMENT, sampler: {} },
			{ binding: 3, visibility: STAGE.FRAGMENT, texture: { viewDimension: "2d-array" } },
			{ binding: 4, visibility: STAGE.FRAGMENT, sampler: {} },
			{ binding: 5, visibility: STAGE.FRAGMENT, texture: {} },
			{
				binding: 6,
				visibility: STAGE.FRAGMENT,
				texture: { sampleType: "depth", viewDimension: "2d-array" },
			},
			{ binding: 7, visibility: STAGE.FRAGMENT, sampler: { type: "comparison" } },
			{ binding: 8, visibility: STAGE.FRAGMENT, buffer: {} },
			{ binding: 9, visibility: STAGE.FRAGMENT, buffer: { type: "read-only-storage" } },
			{ binding: 10, visibility: STAGE.FRAGMENT, buffer: { type: "read-only-storage" } },
			{ binding: 11, visibility: STAGE.FRAGMENT, buffer: { type: "read-only-storage" } },
			{
				binding: 12,
				visibility: STAGE.FRAGMENT,
				texture: { sampleType: "depth", viewDimension: "2d-array" },
			},
			{ binding: 13, visibility: STAGE.FRAGMENT, buffer: {} },
			{ binding: 14, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
			{ binding: 15, visibility: STAGE.FRAGMENT, sampler: {} },
			{ binding: 16, visibility: STAGE.FRAGMENT, texture: { viewDimension: "cube" } },
			{ binding: 17, visibility: STAGE.FRAGMENT, sampler: {} },
			{ binding: 18, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
			{ binding: 19, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
			{ binding: 20, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
			{ binding: 21, visibility: STAGE.FRAGMENT, buffer: {} },
			{ binding: 22, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
			{ binding: 23, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
			{ binding: 24, visibility: STAGE.FRAGMENT, sampler: {} },
			{ binding: 25, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
			{
				binding: 26,
				visibility: STAGE.FRAGMENT,
				texture: { sampleType: "depth", viewDimension: "2d-array" },
			},
		];
		const layout = d.createBindGroupLayout({ entries: groupEntries });
		this.layout = layout;
		// Kept for an SSREffect's own layout, these and two more: see ssrLayoutsNow.
		this.layoutEntries = groupEntries;
		this.ssrUniform = d.createBuffer({
			size: SSR_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		// Bound where the half-size pass's targets are not held: see holdLampTargets.
		this.lampBlank = d.createTexture({
			size: [1, 1],
			format: "rgba16float",
			usage: TEXTURE.TEXTURE_BINDING,
		});
		this.makeReflections(module, layout, buffers);
		this.makeAntialias();
		// The lighting cells, two: one read while the other is filled. See fillCells.
		// Open to the sky until filled: their pipelines are built after the first
		// frame, and as made they read as shut from it, a place opening dark.
		const open = new Uint8Array(SKY_CELLS[0] * SKY_CELLS[1] * SKY_CELLS[2]).fill(255);
		this.cells = [0, 1].map(() => {
			const size = [SKY_CELLS[0], SKY_CELLS[2], SKY_CELLS[1]];
			const texture = d.createTexture({
				size,
				dimension: "3d",
				format: "r8unorm",
				usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT | TEXTURE.COPY_DST,
			});
			d.queue.writeTexture(
				{ texture },
				open,
				{ bytesPerRow: SKY_CELLS[0], rowsPerImage: SKY_CELLS[2] },
				size,
			);
			return texture;
		});
		this.cellSampler = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		// The coarse cells, two, as the lighting cells: see updateCoarse.
		this.coarse = [0, 1].map(() =>
			d.createTexture({
				size: [SKY_COARSE_CELLS[0], SKY_COARSE_CELLS[2], SKY_COARSE_CELLS[1]],
				dimension: "3d",
				format: "r8unorm",
				usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT,
			}),
		);
		this.passPipeline("coarse", {
			layout: d.createPipelineLayout({
				bindGroupLayouts: [
					layout,
					this.maskFor("coarse", [SKY_COARSE_CELLS[0], SKY_COARSE_CELLS[2], SKY_COARSE_CELLS[1]])
						.layout,
				],
			}),
			vertex: { module, entryPoint: "vsCell" },
			fragment: { module, entryPoint: "fsCoarse", targets: [{ format: "r8unorm" }] },
			primitive: { topology: "triangle-list" },
		});
		// The one-slice-a-pass fill (fsCell) is built by makeCellSteps, and only
		// where its two steps are refused.
		void this.makeCellSteps(module, layout);
		this.makeSkyMaps(buffers);
		this.setLights(undefined);
		const pipelineLayout = d.createPipelineLayout({ bindGroupLayouts: [layout] });
		const depth = {
			format: "depth32float" as const,
			depthWriteEnabled: true,
			depthCompare: "greater" as const,
		};
		this.pipeline((p) => (this.solidDepth = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			fragment: {
				module,
				entryPoint: "fsNothing",
				targets: [{ format: this.format, writeMask: 0 }],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: depth,
			multisample: { count: this.samples },
		});
		// Lit only where the pre-pass found it nearest.
		this.litPipeline(
			(p) => (this.solid = p),
			this.lit("solid", {
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vs", buffers },
				fragment: { module, entryPoint: "fs", targets: [{ format: this.format }] },
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "equal" },
				multisample: { count: this.samples },
			}),
		);
		// The half-size lamp pass (see lampsAt): one sample, its own depth.
		this.litPipeline(
			(p) => (this.lampsPipe = p),
			this.lit("lamps", {
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vs", buffers },
				fragment: {
					module,
					entryPoint: "fsLamps",
					targets: [{ format: "rgba16float" }, { format: "rgba16float" }, { format: "rgba8unorm" }],
				},
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
			}),
		);
		// The lean path's (see leanDepth): shaded and depth-tested in one draw,
		// for a tile-based GPU that hides what is behind before it shades.
		this.litPipeline(
			(p) => (this.solidWrite = p),
			this.lit("solidWrite", {
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vs", buffers },
				fragment: { module, entryPoint: "fs", targets: [{ format: this.format }] },
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
				multisample: { count: this.samples },
			}),
		);
		// The lean path's occlusion depth: small, one sample, no colour.
		this.pipeline((p) => (this.farDepthPipe = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
		});
		// The see-through parts: blended over what is behind them, hidden by
		// what is in front, and hiding nothing themselves.
		this.litPipeline(
			(p) => (this.blended = p),
			this.lit("blended", {
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vs", buffers },
				fragment: {
					module,
					entryPoint: "fs",
					constants: { GLASS_MIXED: 1 },
					targets: [
						{
							format: this.format,
							blend: {
								color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
				multisample: { count: this.samples },
			}),
		);
		// The heatmaps' see-through parts: each one's share added to what is behind it.
		this.deferPipeline("heatAdded", (p) => (this.heatAdded = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			fragment: {
				module,
				entryPoint: "fs",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "one", dstFactor: "one" },
							alpha: { srcFactor: "one", dstFactor: "one" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
			multisample: { count: this.samples },
		});
		// Wireframe only: every edge, those behind others included.
		this.deferPipeline("wire", (p) => (this.wire = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			fragment: {
				module,
				entryPoint: "fsWire",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
						},
					},
				],
			},
			primitive: { topology: "line-list" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
			multisample: { count: this.samples },
		});
		// Decals and Textures: blended onto their faces, hidden by what is in
		// front, hiding nothing. Their own vertices, and their image in group 1.
		this.imageLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
			],
		});
		// Mipmapped, as the material textures are: a 1024 image on a far face
		// sampled at full size sparkled, and cost the iPad 3.7 ms for 162 faces.
		this.imageSampler = d.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			mipmapFilter: "linear",
			maxAnisotropy: TEXTURE_FILTER.anisotropy,
			addressModeU: "repeat",
			addressModeV: "repeat",
		});
		// Built for the switches too (litFor): it reads the light grid and the
		// sun's maps as the parts do, and with every switch's code in it a
		// Decal's pixel cost as much as the parts' generic pipeline.
		this.litPipeline(
			(p) => (this.imagePipeline = p),
			this.lit("image", {
				layout: d.createPipelineLayout({ bindGroupLayouts: [layout, this.imageLayout] }),
				vertex: {
					module,
					entryPoint: "vsImage",
					buffers: [
						{
							arrayStride: IMAGE_VERTEX * 4,
							attributes: [
								{ shaderLocation: 0, offset: 0, format: "float32x3" },
								{ shaderLocation: 1, offset: 12, format: "float32x3" },
								{ shaderLocation: 2, offset: 24, format: "float32x2" },
								{ shaderLocation: 3, offset: 32, format: "float32x4" },
							],
						},
					],
				},
				fragment: {
					module,
					entryPoint: "fsImage",
					targets: [
						{
							format: this.format,
							blend: {
								color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: "greater",
					...IMAGE_DEPTH_BIAS,
				},
				multisample: { count: this.samples },
			}),
		);
		// Described once: an SSREffect's kept frame has one of its own from it (wantSeenPipes).
		this.imageDepthDesc = {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout, this.imageLayout] }),
			vertex: {
				module,
				entryPoint: "vsImage",
				buffers: [
					{
						arrayStride: IMAGE_VERTEX * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
							{ shaderLocation: 2, offset: 24, format: "float32x2" },
							{ shaderLocation: 3, offset: 32, format: "float32x4" },
						],
					},
				],
			},
			fragment: {
				module,
				entryPoint: "fsImageDepth",
				targets: [{ format: this.format, writeMask: 0 }],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: {
				format: "depth32float",
				depthWriteEnabled: true,
				depthCompare: "greater",
				...IMAGE_DEPTH_BIAS,
			},
			multisample: { count: this.samples },
		};
		this.pipeline((p) => (this.imageDepth = p), this.imageDepthDesc);
		// The same images on the reflection cube's faces: its formats, and both
		// sides, as the faces mirror some triangles' winding (see makeReflections).
		if (this.reflFaceLayout)
			this.passPipeline("reflImage", {
				layout: d.createPipelineLayout({
					bindGroupLayouts: [layout, this.imageLayout, this.reflFaceLayout],
				}),
				vertex: {
					module,
					entryPoint: "vsImageRefl",
					buffers: [
						{
							arrayStride: IMAGE_VERTEX * 4,
							attributes: [
								{ shaderLocation: 0, offset: 0, format: "float32x3" },
								{ shaderLocation: 1, offset: 12, format: "float32x3" },
								{ shaderLocation: 2, offset: 24, format: "float32x2" },
								{ shaderLocation: 3, offset: 32, format: "float32x4" },
							],
						},
					],
				},
				fragment: {
					module,
					entryPoint: "fsImageRefl",
					targets: [
						{
							format: "rgba16float",
							blend: {
								color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				primitive: { topology: "triangle-list", cullMode: "none" },
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: "less-equal",
				},
			});
		this.viewPipelines(module, layout, buffers);
		this.effects = new GpuEffects({
			device: d,
			format: this.format,
			samples: this.samples,
			imageLayout: this.imageLayout,
			imageSampler: this.imageSampler,
			pipeline: (set, desc) => this.pipeline(set, desc),
			imageGroup: (asset) => this.imageGroups.get(asset)?.group,
			later: (key, make, done) => this.buildLater(key, make, done),
		});
		// See-through Glass: the nearest's depth, then at that depth its tint
		// multiplied into what is behind it, and its colour blended over that.
		// Depth alone: the lit shader here worked out every Glass pixel's colour
		// for a target that keeps none of it, with every switch's code.
		this.pipeline((p) => (this.glassDepth = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			fragment: {
				module,
				entryPoint: "fsNothing",
				targets: [{ format: this.format, writeMask: 0 }],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: depth,
			multisample: { count: this.samples },
		});
		// Built once a place has such Glass (setScene): most have none.
		this.glassTint = null;
		const tinted = (p: GPURenderPipeline) => {
			this.glassTint = p;
			// A place kept from before it was built has its Glass untinted.
			this.placeHeld = false;
		};
		this.deferPipeline("glassTint", tinted, {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			fragment: {
				module,
				entryPoint: "fsGlassTint",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "dst", dstFactor: "zero" },
							alpha: { srcFactor: "zero", dstFactor: "one" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: {
				format: "depth32float",
				depthWriteEnabled: false,
				depthCompare: "greater-equal",
			},
			multisample: { count: this.samples },
		});
		if (this.glass.length > 0) this.wantPipelines("glassTint");
		// See-through Glass over the glow's source: into its own depth too
		// (glowGlass), so a see-through Neon part behind it gives no glow, as it
		// is not drawn; over the place's (glowGlassOn), as what is nearest there
		// is still to be the solid parts'.
		this.glowGlass = this.glowGlassOn = null;
		for (const own of [true, false]) {
			this.deferPipeline(
				own ? "glowGlass" : "glowGlassOn",
				(p) => {
					if (own) this.glowGlass = p;
					else this.glowGlassOn = p;
					this.glowHeld = false;
				},
				{
					layout: pipelineLayout,
					vertex: { module, entryPoint: "vs", buffers },
					fragment: {
						module,
						entryPoint: "fsGlowGlass",
						targets: [
							{
								format: this.glowSourceFormat(),
								blend: {
									color: { srcFactor: "dst", dstFactor: "zero" },
									alpha: { srcFactor: "zero", dstFactor: "one" },
								},
							},
						],
					},
					primitive: { topology: "triangle-list", cullMode: "back" },
					depthStencil: {
						format: "depth32float",
						depthWriteEnabled: own,
						depthCompare: "greater",
					},
				},
			);
		}
		this.litPipeline(
			(p) => (this.glassBlended = p),
			this.lit("glassBlended", {
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vs", buffers },
				fragment: {
					module,
					entryPoint: "fs",
					targets: [
						{
							format: this.format,
							blend: {
								// Its colour is premultiplied: see glassOver.
								color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: "greater-equal",
				},
				multisample: { count: this.samples },
			}),
		);
		this.marks ??= new GizmosGpu(d);
		this.marks.pipelines(this.format, this.samples, (set, desc) => this.pipeline(set, desc));
		this.partModule = module;
		this.partBuffers = buffers;
		this.pipeline((p) => (this.ids = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vs", buffers },
			fragment: { module, entryPoint: "fsId", targets: [{ format: "r32uint" }] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: depth,
		});
		this.pipeline((p) => (this.skyPipeline = p), {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vsSky", buffers: [] },
			fragment: { module, entryPoint: "fsSky", targets: [{ format: this.format }] },
			primitive: { topology: "triangle-list" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
			multisample: { count: this.samples },
		});
		// The glow's passes: the place drawn small in what it gives off, then blurred and added.
		// Half floats, so six passes of blur do not round the glow's fall into steps.
		// One sample a pixel, whatever the frame's antialiasing: the glow is
		// blurred, so more samples only cost, and drawing it through the frame's
		// multisampled targets made MSAA's glow wider than every other mode's
		// (canary.81). Its own target and depth, at the view's size or half.
		const glowTarget = { format: this.glowSourceFormat() };
		const glowSamples = { count: 1 };
		// Thin Neon widened to a pixel and a half and dimmed to match: see vsGlow.
		this.passPipeline("glowSolid", {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vsGlow", buffers },
			fragment: { module, entryPoint: "fsGlowWide", targets: [glowTarget] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: depth,
			multisample: glowSamples,
		});
		// The same, drawn over the solid parts' depth as the full path's first
		// draw left it (drawGlowFirst): tested, not written, and a part against
		// its own depth passes, a hair nearer to be sure: GLOW_BIAS steps, the
		// lean path's GLOW_DEPTH_BACK, so the two paths allow the same. At 2
		// steps the A12X iPad lost every Neon part's glow on single frames
		// while moving (5 Dec 2026). No slope bias: with one, Neon behind a
		// cover a little in front on a steep face glowed through.
		if (this.samples === 1)
			this.passPipeline("glowOnDepth", {
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vsGlow", buffers },
				fragment: { module, entryPoint: "fsGlowWide", targets: [glowTarget] },
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: "greater-equal",
					depthBias: GLOW_BIAS,
					depthBiasSlopeScale: 0,
				},
				multisample: glowSamples,
			});
		// Over what is behind it, as in the frame: what glows behind a
		// see-through part is dimmed by it, and a see-through Neon part adds its own.
		const over = {
			color: { srcFactor: "one" as const, dstFactor: "one-minus-src-alpha" as const },
			alpha: { srcFactor: "one" as const, dstFactor: "one-minus-src-alpha" as const },
		};
		this.passPipeline("glowSeen", {
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vsGlow", buffers },
			fragment: {
				module,
				entryPoint: "fsGlowSeenWide",
				// What images cover is left as it is: a see-through part is not an image.
				targets: [
					{
						...glowTarget,
						blend: { color: over.color, alpha: { srcFactor: "zero", dstFactor: "one" } },
					},
				],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
			multisample: glowSamples,
		});
		// The place's depth into the glow's own, at its size (see drawGlow).
		{
			const multi = this.samples > 1;
			this.glowDepthLayout = d.createBindGroupLayout({
				entries: [
					{
						binding: 0,
						visibility: STAGE.FRAGMENT,
						texture: { sampleType: "depth", multisampled: multi },
					},
					{ binding: 1, visibility: STAGE.FRAGMENT, buffer: {} },
				],
			});
			this.glowDepthParams = d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			const copy = d.createShaderModule({ code: glowDepthWgsl(multi) });
			// Not through `pipeline`, whose fallback is an invalid pipeline that
			// would void every frame drawing with it: one that does not build
			// leaves the glow out, said among the GPU's errors.
			this.compiling.push(
				d
					.createRenderPipelineAsync({
						layout: d.createPipelineLayout({ bindGroupLayouts: [this.glowDepthLayout] }),
						vertex: { module: copy, entryPoint: "vsWhole" },
						fragment: {
							module: copy,
							entryPoint: "fsCopy",
							targets: [{ ...glowTarget, writeMask: 0 }],
						},
						primitive: { topology: "triangle-list" },
						depthStencil: {
							format: "depth32float",
							depthWriteEnabled: true,
							depthCompare: "always",
						},
						multisample: glowSamples,
					})
					.then(
						(p) => {
							this.glowDepthPipe = p;
						},
						(err) => this.noteGpuError(`The glow's depth copy did not build: ${String(err)}`),
					),
			);
		}
		// Decals and Textures in the glow's pass: what they cover glows no more.
		this.pipeline((p) => (this.imageVeil = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout, this.imageLayout] }),
			vertex: {
				module,
				entryPoint: "vsImage",
				buffers: [
					{
						arrayStride: IMAGE_VERTEX * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
							{ shaderLocation: 2, offset: 24, format: "float32x2" },
							{ shaderLocation: 3, offset: 32, format: "float32x4" },
						],
					},
				],
			},
			fragment: { module, entryPoint: "fsImageVeil", targets: [{ ...glowTarget, blend: over }] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: {
				format: "depth32float",
				depthWriteEnabled: false,
				depthCompare: "greater",
				...IMAGE_DEPTH_BIAS,
			},
			multisample: glowSamples,
		});
		const post = d.createShaderModule({ code: POST });
		const postEntries: GPUBindGroupLayoutEntry[] = [
			{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
			{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
			{ binding: 2, visibility: STAGE.FRAGMENT, buffer: {} },
		];
		this.postLayout = d.createBindGroupLayout({ entries: postEntries });
		this.compositeLayout = d.createBindGroupLayout({
			entries: [
				...postEntries,
				{ binding: 3, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 4, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 5, visibility: STAGE.FRAGMENT, texture: {} },
			],
		});
		const postPipeline = d.createPipelineLayout({ bindGroupLayouts: [this.postLayout] });
		// Half floats, so the blur's long soft fall does not round into steps.
		const halfTarget = { format: "rgba16float" as const };
		this.pipeline((p) => (this.down = p), {
			layout: postPipeline,
			vertex: { module: post, entryPoint: "vsFull" },
			fragment: { module: post, entryPoint: "fsDown", targets: [halfTarget] },
			primitive: { topology: "triangle-list" },
		});
		this.pipeline((p) => (this.blur = p), {
			layout: postPipeline,
			vertex: { module: post, entryPoint: "vsFull" },
			fragment: { module: post, entryPoint: "fsBlur", targets: [halfTarget] },
			primitive: { topology: "triangle-list" },
		});
		// The same two for the compact targets (hdr32Test), described only where
		// the device can draw into them and built the first time the switch is on.
		if (this.hdr32Ok) {
			const compact = { format: hdrTargetFormat(true) };
			const built = () => {
				if (this.down32 && this.blur32) this.syncGlowFormat();
			};
			this.deferPipeline(
				"glowDown32",
				(p) => {
					this.down32 = p;
					built();
				},
				{
					layout: postPipeline,
					vertex: { module: post, entryPoint: "vsFull" },
					fragment: { module: post, entryPoint: "fsDown", targets: [compact] },
					primitive: { topology: "triangle-list" },
				},
			);
			this.deferPipeline(
				"glowBlur32",
				(p) => {
					this.blur32 = p;
					built();
				},
				{
					layout: postPipeline,
					vertex: { module: post, entryPoint: "vsFull" },
					fragment: { module: post, entryPoint: "fsBlur", targets: [compact] },
					primitive: { topology: "triangle-list" },
				},
			);
		}
		// The depth of field's blurred frame and its switch, the composite's second group.
		this.dofCompositeLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 2, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
			],
		});
		this.pipeline((p) => (this.composite = p), {
			layout: d.createPipelineLayout({
				bindGroupLayouts: [this.compositeLayout, this.dofCompositeLayout],
			}),
			vertex: { module: post, entryPoint: "vsFull" },
			fragment: { module: post, entryPoint: "fsComposite", targets: [{ format: this.format }] },
			primitive: { topology: "triangle-list" },
			// Under the selection and the handles, in their pass: see draw.
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
			multisample: { count: this.samples },
		});
		// The glow blended over the place in its own pass, a screen
		// (one-minus-dst, one), its alpha left as it was. See fsGlowAdd.
		this.pipeline((p) => (this.glowAdd = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [this.compositeLayout] }),
			vertex: { module: post, entryPoint: "vsFull" },
			fragment: {
				module: post,
				entryPoint: "fsGlowAdd",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "one-minus-dst", dstFactor: "one" },
							alpha: { srcFactor: "zero", dstFactor: "one" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
			multisample: { count: this.samples },
		});
		this.sampler = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		// Across, down, and the strength the glow is added at.
		// The glow's blur across and down, the strength it is added at, and a
		// BlurEffect's blur of the frame across and down.
		this.postParams = [0, 1, 2, 3, 4, 5, 6].map(() =>
			d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }),
		);
		// The grade's two, then the glow's rectangle: see fsComposite.
		this.gradeBuffer = d.createBuffer({ size: 48, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		this.pipeline((p) => (this.blurFrame = p), {
			layout: postPipeline,
			vertex: { module: post, entryPoint: "vsFull" },
			fragment: { module: post, entryPoint: "fsBlur", targets: [{ format: this.format }] },
			primitive: { topology: "triangle-list" },
		});
		this.makeDofPipelines(halfTarget);
		this.uniform = d.createBuffer({
			// With room after it for a CloudEffect's shadows: see CLOUD_SHADE_AT.
			size: WEATHER_AT + WEATHER_COVER_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		d.queue.writeBuffer(this.uniform, UNIFORM_MATERIALS, materialBlock());
		this.makeLooks(1);
		this.lookSampler = d.createSampler({
			addressModeU: "repeat",
			addressModeV: "repeat",
			magFilter: "linear",
			minFilter: "linear",
			mipmapFilter: "linear",
			maxAnisotropy: TEXTURE_FILTER.anisotropy,
		});
		// Clamped, so a face's edge does not wrap round to its other side.
		this.skySampler = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		this.setSunImage(null);
		this.setSky(null);

		this.setScene(scene);
		this.pickRead = d.createBuffer({ size: 256, usage: BUFFER.COPY_DST | BUFFER.MAP_READ });
		this.resize(canvas.width, canvas.height);
		await this.compiled(progress);
		// hdr32Test set before the start: its pipelines asked for now.
		if (this.hdr32Ok) this.syncGlowFormat();
	}

	setLighting(lighting: LightingParams): void {
		this.glowHeld = false;
		this.placeHeld = false;
		this.lighting = lighting;
		// A WaterEffect's style for Terrain's water: see waterStyle.ts.
		this.water.effect = lighting.water ?? null;
		// What an effect no longer there drew with, given back: made again if one comes back.
		if ((lighting.post.blur ?? 0) <= 0) this.dropFrameAcross();
		if (!dofActive(lighting.post, true)) this.dropAllDof();
		this.reflStale();
		this.applyLightGrid();
		const sun = lighting.sun.join(",");
		if (sun !== this.sunKey) {
			this.sunKey = sun;
			this.sunDirty = true;
		}
	}

	setHandles(handles: Handles, onTop = false): void {
		this.marks.setHandles(handles, onTop);
	}

	/** Isolate's grid, and what draws it, made the first time one is given: see alignGrid.ts. */
	private grid: GridLook | null = null;
	private gridGpu: GridGpu | null = null;

	setGrid(grid: GridLook | null): void {
		this.grid = grid;
		if (!grid || this.gridGpu) return;
		this.gridGpu = new GridGpu(
			this.device,
			{ format: this.format, samples: this.samples },
			() => this.onRedraw?.(),
			(why) => this.noteGpuError(`The grid's pipelines did not build: ${why}`),
		);
	}

	/** The grid, in the pass the handles are drawn in and before them, against the place's depth. */
	private drawGrid(pass: GPURenderPassEncoder, camera: Camera): void {
		if (!this.grid || !this.gridGpu || !this.frameVp) return;
		const width = this.depth?.width ?? this.width;
		const pixel = width / (this.canvas?.clientWidth || width);
		const target = { width, height: this.depth?.height ?? this.height, pixel };
		this.gridGpu.draw(pass, this.grid, this.frameVp, camera, target);
		pass.setBindGroup(0, this.bind);
	}

	/** What is sketched, and what draws it, made the first time there is any: see pencil.ts. */
	private pencil: PencilLook | null = null;
	private pencilGpu: PencilGpu | null = null;
	/** The last frame, for the line in hand to be drawn over its kept picture; null with none kept. */
	private pencilOn: PencilFrame | null = null;
	/** How the last frame that kept its depth for one was seen. */
	private pencilNear: Pick<Camera, "near" | "far" | "ortho"> | null = null;

	setPencil(look: PencilLook | null): void {
		this.pencil = look;
		this.pencilOn = null;
		if (!look?.keeps) this.pencilGpu?.letGo();
		if (!look || this.pencilGpu) return;
		this.pencilGpu = new PencilGpu(
			this.device,
			{ format: this.format, samples: this.samples },
			() => this.onRedraw?.(),
			(why) => this.noteGpuError(`The sketch's pipelines did not build: ${why}`),
		);
	}

	private pencilFrame(camera: Camera, width: number, height: number): PencilFrame | null {
		const { depth, frameVp } = this;
		if (!depth || !frameVp) return null;
		return {
			viewProj: frameVp,
			eye: camera.eye,
			back: camera.ortho ? backOf(camera) : undefined,
			width,
			height,
			deepWidth: depth.width,
			deepHeight: depth.height,
			ratio: width / (this.canvas?.clientWidth || width),
		};
	}

	async readDeep(width: number, height: number): Promise<DeepRead | null> {
		const { pencilGpu, depth, pencilNear } = this;
		if (!this.pencil || !pencilGpu || !depth || !pencilNear) return null;
		const studs = depthStuds(pencilNear);
		const read = await pencilGpu.read(depth, width, height);
		return read && { ...read, height, studs };
	}

	drawPencil(): boolean {
		const { pencil, pencilGpu, pencilOn, depth } = this;
		if (!pencil?.keeps || !pencilGpu || !pencilOn || !depth) return false;
		const shown = this.context.getCurrentTexture();
		if (shown.width !== pencilOn.width || shown.height !== pencilOn.height) return false;
		const encoder = this.device.createCommandEncoder();
		pencilGpu.over(encoder, shown.createView(), depth, pencil, pencilOn);
		this.device.queue.submit([encoder.finish()]);
		return true;
	}

	retuneEffects(effects: PlaceScene["effects"]): boolean {
		return this.effects?.retuneEffects(effects) ?? false;
	}

	setScene(scene: PlaceScene, moving = false): void {
		this.glowHeld = false;
		this.placeHeld = false;
		for (const d of [
			...this.draws,
			...this.clear,
			...this.glass,
			...this.ghosts,
			...this.glowDraws,
		]) {
			// Terrain's are kept, as they are not the scene's: see setTerrain.
			if (this.terrainOwn.has(d)) continue;
			for (const b of [d.vertices, d.indices, d.instances]) b.destroy();
			d.edges?.buffer.destroy();
		}
		// A fade's box shares its mesh's instances, destroyed with the mesh's draw.
		for (const f of this.fades)
			for (const b of [f.box.vertices, f.box.indices, f.buffer]) b.destroy();
		this.fades = [];
		// Another place, or the same one edited: no mesh it had is still coming.
		if (scene !== this.scene) this.meshFades.clear();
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
		if (this.skyImages && this.sunTexture) this.rebind();
		this.setImages(scene);
		this.effects?.setEffects(scene.effects);
		this.draws = [];
		this.clear = [];
		this.glass = [];
		this.clearGlows = false;
		this.glowDraws = [];
		this.clearEye = null;
		this.moved = null;
		this.glowing = sceneGlows(scene);
		this.glowAt = glowSpheres(scene);
		this.glowBoxes = glowBoxes(scene);
		this.grainy = sceneGrainy(scene);
		const lit = new Set<number>();
		for (const h of scene.highlights ?? [])
			for (const id of [...h.parts, ...h.seeThrough]) lit.add(id);
		// The highlighted parts' rows, each with its mesh's reach: see highlightRect.ts.
		const hlSets: BoxRows[] = [];
		const add = (
			mesh: { vertices: Float32Array; indices: Uint16Array | Uint32Array },
			{ sets, solid, clear: seen, glass, glow }: PartGroup,
		) => {
			if (lit.size > 0) {
				const reach = meshReach(mesh.vertices);
				for (const rows of sets) hlSets.push({ ...rows, reach });
			}
			const shape = () => ({
				mesh,
				vertices: this.make(mesh.vertices, BUFFER.VERTEX),
				indices: this.make(mesh.indices, BUFFER.INDEX),
				indexCount: mesh.indices.length,
				format: (mesh.indices instanceof Uint32Array ? "uint32" : "uint16") as GPUIndexFormat,
			});
			// Each list's rows are kept with its draw (`rows`), for a drag to move them where they are.
			if (glass)
				this.glass.push({
					...shape(),
					instances: this.make(glass.data, BUFFER.VERTEX),
					count: glass.count,
					highlighted: rowsIn(glass.data, glass.count, lit),
					chunks: glass.chunks,
					rows: glass,
				});
			if (glow)
				this.glowDraws.push({
					...shape(),
					instances: this.make(glow.data, BUFFER.VERTEX),
					count: glow.count,
					rows: glow,
				});
			let drawn: Draw | undefined;
			if (solid) {
				// Sorted into chunks of nearby parts, for culling.
				drawn = {
					...shape(),
					instances: this.make(solid.data, BUFFER.VERTEX),
					count: solid.count,
					highlighted: rowsIn(solid.data, solid.count, lit),
					chunks: solid.chunks,
					rows: solid,
				};
				this.draws.push(drawn);
			}
			if (seen) this.clearGlows ||= rowsGlow(seen);
			if (seen)
				this.clear.push({
					...shape(),
					instances: this.make(seen.data, BUFFER.VERTEX),
					count: seen.count,
					highlighted: rowsIn(seen.data, seen.count, lit),
					source: seen.data,
					sorted: new Float32Array(seen.data.length),
					rows: seen,
				});
			return drawn;
		};
		// Fades done, or with no pipeline to draw them: the meshes drawn as ever.
		const now = this.gridClock();
		for (const [slot, from] of this.meshFades)
			if (fadeShare(from, now) >= 1 || !this.fadeDepth) this.meshFades.delete(slot);
		this.fadeWanted = !!scene.meshes?.some((use) => !use.made);
		// Each kind's own shape; a MeshPart or FileMesh whose mesh is here draws it, the rest their box.
		const groups = partGroups(scene, {
			glassHides: this.glassHides,
			slots: this.meshes.keys(),
			glow: this.glowing,
			bySize: featureOn(this.render.features, "smallPartsTest"),
		});
		for (const group of groups) {
			const slot = group.slot;
			if (slot === null) {
				add(meshFor(group.kind), group);
				continue;
			}
			const mesh = this.meshes.get(slot);
			if (!mesh) continue;
			const drawn = add(mesh, group);
			// Its solid rows come in over their boxes; see-through ones, and every
			// pass but the camera's own, take the mesh at once.
			const from = this.meshFades.get(slot);
			const fade = this.fadeDepth;
			if (drawn && fade && from !== undefined)
				this.fades.push(this.meshFade(slot, from, drawn, fade.layout));
		}
		if (this.glass.length > 0) this.wantPipelines("glassTint");
		// Terrain's blocks after the parts, drawn by every pass as they are.
		for (const d of this.terrainOwn) this.draws.push(d);
		this.steady = this.fades.length > 0 ? this.draws.filter((d) => !this.fading(d)) : this.draws;
		this.ghosts = [];
		const ghost = (
			mesh: { vertices: Float32Array; indices: Uint16Array | Uint32Array },
			rows: { data: Float32Array; count: number },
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
			this.ghosts.push({
				mesh,
				vertices: this.make(mesh.vertices, BUFFER.VERTEX),
				indices: this.make(mesh.indices, BUFFER.INDEX),
				indexCount: mesh.indices.length,
				format: mesh.indices instanceof Uint32Array ? "uint32" : "uint16",
				instances: this.make(rows.data, BUFFER.VERTEX),
				count: rows.count,
				highlighted: true,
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
		for (const d of this.adornList) d.instances.destroy();
		this.adornList = [];
		for (const draw of adornDraws(adornments)) {
			let mesh = this.adornMeshes.get(draw.shape);
			if (!mesh) {
				const m = adornMesh(draw.shape);
				mesh = {
					vertices: this.make(m.vertices, BUFFER.VERTEX),
					indices: this.make(m.indices, BUFFER.INDEX),
					indexCount: m.indices.length,
				};
				this.adornMeshes.set(draw.shape, mesh);
			}
			this.adornList.push({
				...mesh,
				instances: this.make(draw.data, BUFFER.VERTEX),
				count: draw.count,
				top: draw.top,
			});
		}
		this.adornDepth = this.adornList.some((d) => !d.top);
		if (this.adornList.length > 0 && !this.adorn) this.askAdorn();
	}

	/** The adornments' pipeline, built away from the frame, which draws them from when it is. */
	private askAdorn(): void {
		const d = this.device;
		const layout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: {} }],
		});
		const uniform = () =>
			d.createBuffer({ size: ADORN_UNIFORM_BYTES, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		const uniforms: [GPUBuffer, GPUBuffer] = [uniform(), uniform()];
		const group = (buffer: GPUBuffer) =>
			d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] });
		const adorn: NonNullable<WebGpuView["adorn"]> = {
			pipeline: null,
			groups: [group(uniforms[0]), group(uniforms[1])],
			uniforms,
		};
		this.adorn = adorn;
		const module = d.createShaderModule({ code: ADORN_WGSL });
		const desc: GPURenderPipelineDescriptor = {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: {
				module,
				entryPoint: "vsAdorn",
				buffers: [
					{
						arrayStride: 24,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
						],
					},
					{
						arrayStride: SCENE_STRIDE * 4,
						stepMode: "instance",
						attributes: [
							{ shaderLocation: 2, offset: 0, format: "float32x3" },
							{ shaderLocation: 3, offset: 12, format: "float32x3" },
							{ shaderLocation: 4, offset: 24, format: "float32x3" },
							{ shaderLocation: 5, offset: 36, format: "float32x3" },
							{ shaderLocation: 6, offset: 48, format: "unorm8x4" },
							{ shaderLocation: 7, offset: 52, format: "uint32" },
							{ shaderLocation: 8, offset: 56, format: "uint32" },
						],
					},
				],
			},
			fragment: {
				module,
				entryPoint: "fsAdorn",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			// Tested against the place's depth, never written: see adornments.ts.
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
			multisample: { count: this.samples },
		};
		const from = performance.now();
		void d.createRenderPipelineAsync(desc).then(
			(p) => {
				adorn.pipeline = p;
				this.noteSlowBuild("adorn", from);
				this.onRedraw?.();
			},
			(err) => this.noteGpuError(`The adorn pipeline did not build: ${String(err)}`),
		);
	}

	/** The adornments, in the pass the selection and the handles are drawn in, before them. */
	private drawAdornments(pass: GPURenderPassEncoder, camera: Camera): void {
		const adorn = this.adorn;
		if (!adorn?.pipeline || !this.frameVp || this.adornList.length === 0) return;
		const w = this.depth?.width ?? this.width;
		const h = this.depth?.height ?? this.height;
		for (const top of [false, true])
			this.device.queue.writeBuffer(
				adorn.uniforms[top ? 1 : 0],
				0,
				adornUniform(this.frameVp, camera.eye, w, h, top, this.adornWords),
			);
		pass.setPipeline(adorn.pipeline);
		for (const d of this.adornList) {
			pass.setBindGroup(0, adorn.groups[d.top ? 1 : 0]);
			pass.setVertexBuffer(0, d.vertices);
			pass.setVertexBuffer(1, d.instances);
			pass.setIndexBuffer(d.indices, "uint16");
			pass.drawIndexed(d.indexCount, d.count);
		}
		pass.setBindGroup(0, this.bind);
	}

	/** The highlighted parts' rows and ids `hlBoxes` was made from, for a drag to move its boxes: see moveRows. */
	private hlSets: BoxRows[] = [];
	private hlIds: ReadonlySet<number> = new Set();

	/**
	 * The rows a drag moves, by the list each is in, and their places among
	 * the Highlights' boxes and the glow's spheres and boxes: found at the
	 * drag's first move (moveRows), and dropped when the scene is given whole
	 * (setScene).
	 */
	private moved: {
		ids: ReadonlySet<number>;
		lists: { move: ListMove; draw: Draw }[];
		clear: { move: ListMove; draw: WebGpuView["clear"][number] }[];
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
		this.spreadAt = null;
		this.gridRefill = Array(LIGHT_GRID_CASCADES).fill(true);
	}

	castersMoved(): void {
		if (!this.scene) return;
		forgetBoxes(this.scene);
		forgetSceneBox(this.scene);
		// No scene's: the next one given has the maps drawn without what they have now.
		this.skyKey = -1;
		this.partsAnother();
		this.glowHeld = false;
		this.placeHeld = false;
	}

	moveRows(scene: PlaceScene, ids: ReadonlySet<number>, touched?: Touched): boolean {
		const was = this.scene;
		if (!this.device || !was || !sameRows(was, scene)) return false;
		let moved = this.moved;
		// Other rows than those moved so far: the scene whole, which starts afresh.
		if (moved && moved.ids !== ids) return false;
		if (!moved) {
			const boxes = highlightPlaces(this.hlSets, this.hlIds, ids);
			// A highlighted row whose place in the scene is not known: the scene whole.
			if (!boxes) return false;
			const lists: NonNullable<WebGpuView["moved"]>["lists"] = [];
			for (const draw of [...this.draws, ...this.glass, ...this.glowDraws]) {
				const move = draw.rows ? listMove(draw.rows, ids) : null;
				if (!move) continue;
				lists.push({ move, draw });
				// Its chunks cut round the moved rows (cutChunks): the draw's, and its fade's box's.
				if (!draw.chunks) continue;
				draw.chunks = move.list.chunks;
				for (const f of this.fades) if (f.mesh === draw) f.box.chunks = draw.chunks;
			}
			const clear: NonNullable<WebGpuView["moved"]>["clear"] = [];
			for (const draw of this.clear) {
				const move = draw.rows ? listMove(draw.rows, ids) : null;
				if (move) clear.push({ move, draw });
			}
			moved = { ids, lists, clear, boxes, glow: glowPlaces(was, ids) };
			this.moved = moved;
		}
		// No frame held while the picture changes: see heldPlace and glowHeld.
		this.glowHeld = false;
		this.placeHeld = false;
		this.scene = scene;
		forgetSceneBox(scene);
		// Occlusion's image is of the parts where they were: a moved part hidden
		// behind where another had been stayed out of the picture until
		// something else drew it again. None until one of them as they now are
		// is read back (occlusionStale asks for the frame that uses it).
		this.rowMoves++;
		this.depthImage = null;
		const queue = this.device.queue;
		for (const { move, draw } of moved.lists) {
			const runs = moveList(move, scene, touched);
			const { data, chunks } = move.list;
			for (let i = 0; i < runs.length; i += 2)
				queue.writeBuffer(
					draw.instances,
					runs[i] * SCENE_STRIDE * 4,
					data,
					runs[i] * SCENE_STRIDE,
					runs[i + 1] * SCENE_STRIDE,
				);
			if (!chunks) continue;
			// The moved rows' chunks' boxes have moved: their kept copies are made
			// again, and a chunk of moved parts is drawn as lit, wherever it now is.
			boxesKept.delete(chunks);
			const lit = this.chunksLitKept.get(chunks)?.lit;
			if (lit) for (const own of move.own) lit[own.at] = 1;
		}
		// The see-through parts are sorted for the view from their rows: sorted again (sortClear).
		for (const { move, draw } of moved.clear) {
			moveList(move, scene, touched);
			draw.resort = true;
		}
		moveBoxes(moved.boxes, this.hlBoxes, scene);
		moveGlow(moved.glow, this.glowAt, this.glowBoxes, scene);
		return true;
	}

	// -- Highlight instances: a mask of the parts each covers, then its fill and outline --

	/** The highlights' rows and colours on the GPU; null, none in the place. */
	private hl: {
		rows: GPUBuffer;
		params: GPUBuffer;
		data: Float32Array;
		onTop: boolean;
		occluded: boolean;
	} | null = null;
	/** The mask, its pipelines and their groups, made when first drawn. */
	private hlMask?: GPUTexture;
	private hlPipes?: {
		samples: number;
		onTop: GPURenderPipeline;
		occluded: GPURenderPipeline;
		rows: GPURenderPipeline;
		overlay: GPURenderPipeline;
		maskLayout: GPUBindGroupLayout;
		rowsLayout: GPUBindGroupLayout;
		overlayLayout: GPUBindGroupLayout;
	};
	/**
	 * Along each row, the nearest highlighted pixel within the outline's
	 * width: its Highlight, and how far plus one (0, none). The overlay looks
	 * up and down these, so the outline is 2 x (2r + 1) reads a pixel rather
	 * than (2r + 1)^2: 81 at a Retina screen's 4 pixel outline, about 5 ms of
	 * an iPad Mini's frame (Benchmark 1).
	 */
	private hlRows?: GPUTexture;
	private hlGroups: { mask: GPUBindGroup; rows: GPUBindGroup; overlay: GPUBindGroup } | null = null;
	/** The parts' shader module and vertex buffers, for pipelines made later. */
	private partModule?: GPUShaderModule;
	private partBuffers?: GPUVertexBufferLayout[];

	/** The highlighted parts' boxes, for the screen rectangle their passes keep to. */
	private hlBoxes: Float32Array = new Float32Array(0);
	/** This frame's view and projection, as the parts are drawn with it. */
	private frameVp: Float32Array | null = null;
	/** The eye's height this frame: CloudLayers are drawn farthest from it first. */
	private frameEyeY = 0;

	private setHighlights(list: readonly SceneHighlight[] | undefined): void {
		this.hl?.rows.destroy();
		this.hl?.params.destroy();
		this.hl = null;
		this.hlGroups = null;
		if (!list || list.length === 0) {
			// None left: the mask and its rows given back, this size's and any
			// kept aside (at 2732 x 1876 about 14.7 MiB with one sample a pixel).
			this.hlMask?.destroy();
			this.hlRows?.destroy();
			this.hlMask = undefined;
			this.hlRows = undefined;
			const aside = this.aside;
			if (aside) {
				aside.hlMask?.destroy();
				aside.hlRows?.destroy();
				aside.hlMask = undefined;
				aside.hlRows = undefined;
			}
			return;
		}
		const shown = list.slice(0, HIGHLIGHT_LIMIT);
		let top = 0;
		for (const h of shown) for (const id of [...h.parts, ...h.seeThrough]) top = Math.max(top, id);
		const rows = new Uint32Array(top + 1);
		// Slot 0 unused; then each slot's fill and outline, then the info vec4.
		const data = new Float32Array(32 * 8 + 4);
		shown.forEach((h, i) => {
			const slot = i + 1;
			const top = h.onTop ? 512 : 0;
			for (const id of h.parts) rows[id] = slot | top;
			for (const id of h.seeThrough) rows[id] = slot | top | 256;
			data.set(
				[...h.fill, 1 - h.fillTransparency, ...h.outline, 1 - h.outlineTransparency],
				slot * 8,
			);
		});
		const params = this.device.createBuffer({
			size: data.byteLength,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.hl = {
			rows: this.make(rows, BUFFER.STORAGE),
			params,
			data,
			onTop: shown.some((h) => h.onTop),
			occluded: shown.some((h) => !h.onTop),
		};
	}

	/** The mask's two pipelines and the overlay's, for this view's samples. */
	private highlightPipes(): NonNullable<WebGpuView["hlPipes"]> | null {
		if (this.hlPipes?.samples === this.samples) return this.hlPipes;
		if (this.building.has(`Highlights' pipelines (${this.samples} samples)`)) return null;
		const module = this.partModule;
		const buffers = this.partBuffers;
		if (!module || !buffers) return null;
		const d = this.device;
		const maskLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 2, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
				{ binding: 3, visibility: STAGE.VERTEX, buffer: {} },
			],
		});
		const mask = (onTop: boolean) =>
			d.createRenderPipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout, maskLayout] }),
				vertex: { module, entryPoint: "vsMask", buffers, constants: { HL_ON_TOP: onTop ? 1 : 0 } },
				fragment: { module, entryPoint: "fsMask", targets: [{ format: "r8uint" }] },
				primitive: { topology: "triangle-list", cullMode: "back" },
				// Occluded: where the part is the nearest thing drawn, as the parts' own depths say.
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: onTop ? "always" : "greater-equal",
				},
				multisample: { count: this.samples },
			});
		const many = this.samples > 1;
		const overlayModule = d.createShaderModule({
			code: /* wgsl */ `
struct HlSlot { fill: vec4f, outline: vec4f };
struct HlU { slots: array<HlSlot, 32>, info: vec4f };
@group(0) @binding(0) var mask: ${many ? "texture_multisampled_2d<u32>" : "texture_2d<u32>"};
@group(0) @binding(1) var<uniform> hl: HlU;
@group(0) @binding(2) var rows: texture_2d<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(q * 2.0 - 1.0, 0.0, 1.0);
}
fn at(c: vec2i) -> u32 {
	let size = vec2i(textureDimensions(mask));
	if (any(c < vec2i(0)) || any(c >= size)) { return 0u; }
	return textureLoad(mask, c, 0).r;
}
// Along the row: the nearest highlighted pixel within the outline's width,
// its Highlight and how far, plus one; (0, 0) where there is none.
@fragment fn fsRows(@builtin(position) pos: vec4f) -> @location(0) vec4u {
	let c = vec2i(pos.xy);
	let n = i32(ceil(hl.info.y));
	var best = 0u;
	var far = 1000;
	for (var dx = -n; dx <= n; dx++) {
		let t = at(c + vec2i(dx, 0));
		if (t != 0u && abs(dx) < far) { best = t; far = abs(dx); }
	}
	return vec4u(best, select(0u, u32(far) + 1u, best != 0u), 0u, 0u);
}
// Over the finished picture: the fill where a Highlight's parts are; its
// outline in the pixels just outside them, hl.info.y wide (2 of the page's
// pixels, as Studio's), the nearest Highlight's: the rows' nearest, up and
// down, by their distance.
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
	let c = vec2i(pos.xy);
	let s = at(c);
	if (s != 0u) {
		let f = hl.slots[s].fill;
		if (f.a <= 0.0) { discard; }
		return f;
	}
	let r = hl.info.y;
	let n = i32(ceil(r));
	let size = vec2i(textureDimensions(rows));
	var best = 0u;
	var near = 1e9;
	for (var dy = -n; dy <= n; dy++) {
		let q = c + vec2i(0, dy);
		if (q.y < 0 || q.y >= size.y) { continue; }
		let row = textureLoad(rows, q, 0);
		if (row.g == 0u) { continue; }
		let dx = f32(row.g - 1u);
		let d = dx * dx + f32(dy * dy);
		if (d > r * r + 0.5 || d >= near) { continue; }
		best = row.r;
		near = d;
	}
	if (best == 0u) { discard; }
	let o = hl.slots[best].outline;
	if (o.a <= 0.0) { discard; }
	return o;
}`,
		});
		const rowsLayout = d.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: STAGE.FRAGMENT,
					texture: { sampleType: "uint", multisampled: many },
				},
				{ binding: 1, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		const rows = d.createRenderPipelineAsync({
			layout: d.createPipelineLayout({ bindGroupLayouts: [rowsLayout] }),
			vertex: { module: overlayModule, entryPoint: "vs" },
			fragment: { module: overlayModule, entryPoint: "fsRows", targets: [{ format: "rg8uint" }] },
			primitive: { topology: "triangle-list" },
		});
		const overlayLayout = d.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: STAGE.FRAGMENT,
					texture: { sampleType: "uint", multisampled: many },
				},
				{ binding: 1, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 2, visibility: STAGE.FRAGMENT, texture: { sampleType: "uint" } },
			],
		});
		const overlay = d.createRenderPipelineAsync({
			layout: d.createPipelineLayout({ bindGroupLayouts: [overlayLayout] }),
			vertex: { module: overlayModule, entryPoint: "vs" },
			fragment: {
				module: overlayModule,
				entryPoint: "fs",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "zero", dstFactor: "one" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list" },
		});
		const samples = this.samples;
		this.buildLater(
			`Highlights' pipelines (${samples} samples)`,
			() => Promise.all([mask(true), mask(false), rows, overlay]),
			([onTop, occluded, rowsPipe, overlayPipe]) => {
				if (this.samples !== samples) return;
				this.hlPipes = {
					samples,
					onTop,
					occluded,
					rows: rowsPipe,
					overlay: overlayPipe,
					maskLayout,
					rowsLayout,
					overlayLayout,
				};
				this.hlGroups = null;
			},
		);
		// Built away from the frame: none drawn until they are.
		return null;
	}

	/**
	 * The Highlights over the finished picture in `target`: the parts each
	 * covers into the mask, tested against the parts' depth where it is
	 * Occluded, then its fill and outline blended over. As Studio's, measured.
	 */
	private drawHighlights(encoder: GPUCommandEncoder, target: GPUTextureView): void {
		const hl = this.hl;
		const pipes = this.highlightPipes();
		if (!hl || !pipes || !this.depth) return;
		const d = this.device;
		const mask = this.hlMask;
		if (
			!mask ||
			mask.width !== this.width ||
			mask.height !== this.height ||
			mask.sampleCount !== this.samples
		) {
			mask?.destroy();
			this.hlRows?.destroy();
			this.hlMask = d.createTexture({
				size: [this.width, this.height],
				format: "r8uint",
				sampleCount: this.samples,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
			this.hlRows = d.createTexture({
				size: [this.width, this.height],
				format: "rg8uint",
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
			this.hlGroups = null;
		}
		const view = viewOf(this.hlMask!);
		const rowsView = viewOf(this.hlRows!);
		if (!this.hlGroups)
			this.hlGroups = {
				mask: d.createBindGroup({
					layout: pipes.maskLayout,
					entries: [
						{ binding: 2, resource: { buffer: hl.rows } },
						{ binding: 3, resource: { buffer: hl.params } },
					],
				}),
				rows: d.createBindGroup({
					layout: pipes.rowsLayout,
					entries: [
						{ binding: 0, resource: view },
						{ binding: 1, resource: { buffer: hl.params } },
					],
				}),
				overlay: d.createBindGroup({
					layout: pipes.overlayLayout,
					entries: [
						{ binding: 0, resource: view },
						{ binding: 1, resource: { buffer: hl.params } },
						{ binding: 2, resource: rowsView },
					],
				}),
			};
		const seeThrough = featureOn(this.render.features, "seeThroughHighlights");
		// The outline 2 of the page's pixels wide, as Studio's at 100%: more of the canvas's on a Retina screen.
		const css = this.canvas?.clientWidth || this.width;
		const wide = Math.max(1, Math.min(4, (2 * this.width) / Math.max(1, css)));
		// Only where the highlighted parts are on the screen, the outline's
		// width round them: none of the three passes where none is in view.
		const rect = this.frameVp
			? screenRect(this.hlBoxes, this.frameVp, this.width, this.height, Math.ceil(wide) + 2)
			: { x0: 0, y0: 0, x1: this.width, y1: this.height };
		if (!rect) return;
		const scissor = (p: GPURenderPassEncoder) =>
			p.setScissorRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
		hl.data.set([seeThrough ? 1 : 0, wide, 0, 0], 32 * 8);
		d.queue.writeBuffer(hl.params, 0, hl.data);
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [
				{ view, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" },
			],
			depthStencilAttachment: {
				view: viewOf(this.depth),
				depthLoadOp: "load",
				depthStoreOp: "discard",
			},
		});
		scissor(pass);
		pass.setBindGroup(0, this.bind);
		pass.setBindGroup(1, this.hlGroups.mask);
		const lists = [this.draws, this.glass, this.clear, ...(seeThrough ? [this.ghosts] : [])].map(
			(list) => list.filter((draw) => draw.highlighted),
		);
		for (const [on, pipe] of [
			[hl.occluded, pipes.occluded],
			[hl.onTop, pipes.onTop],
		] as const) {
			if (!on) continue;
			pass.setPipeline(pipe);
			for (const list of lists) this.solids(pass, list, true);
		}
		pass.end();
		const along = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [
				{
					view: rowsView,
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
			],
		});
		scissor(along);
		along.setPipeline(pipes.rows);
		along.setBindGroup(0, this.hlGroups.rows);
		along.draw(3);
		along.end();
		const over = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [{ view: target, loadOp: "load", storeOp: "store" }],
		});
		scissor(over);
		over.setPipeline(pipes.overlay);
		over.setBindGroup(0, this.hlGroups.overlay);
		over.draw(3);
		over.end();
	}

	// -- Outline Silhouette: the picked parts into a mask, then a line round it (silhouette.ts) --

	/** What Outline Silhouette lines; null, none. */
	private silhouette: Silhouette | null = null;
	/** Its rows by id (vsMask's hlRows), their group, and the draws that hold one: found once a selection and a scene. */
	private sil: {
		picked: ReadonlySet<number>;
		hover: ReadonlySet<number>;
		rows: GPUBuffer;
		group: GPUBindGroup | null;
		layout: GPUBindGroupLayout | null;
		draws: Draw[] | null;
		lists: Draw[][];
	} | null = null;
	/** The mask at the drawn size, and its overlay's group, made when first drawn. */
	private silMask?: GPUTexture;
	private silOverGroup: {
		group: GPUBindGroup;
		mask: GPUTexture;
		layout: GPUBindGroupLayout;
	} | null = null;
	/** Highlights' block for vsMask, nothing in it asked of; and the line's colours and width. */
	private silBlocks?: { hl: GPUBuffer; line: GPUBuffer };
	private silPipes?: {
		samples: number;
		occluded: GPURenderPipeline;
		through: GPURenderPipeline;
		overlay: GPURenderPipeline;
		maskLayout: GPUBindGroupLayout;
		overlayLayout: GPUBindGroupLayout;
	};
	/** This frame's: where the mask was drawn, for the line; null, nothing to line. */
	private silRect: PixelRect | null = null;

	setSilhouette(silhouette: Silhouette | null): void {
		this.silhouette = silhouette;
		const was = this.sil;
		if (was && silhouette && was.picked === silhouette.picked && was.hover === silhouette.hover)
			return;
		was?.rows.destroy();
		this.sil = silhouette
			? {
					picked: silhouette.picked,
					hover: silhouette.hover,
					rows: this.make(silhouetteRows(silhouette), BUFFER.STORAGE),
					group: null,
					layout: null,
					draws: null,
					lists: [],
				}
			: null;
	}

	/** The mask's two pipelines, against the place's depth and through it, and the line's, for this view's samples. */
	private silhouettePipes(): NonNullable<WebGpuView["silPipes"]> | null {
		if (this.silPipes?.samples === this.samples) return this.silPipes;
		const samples = this.samples;
		const key = `The Shape outline's pipelines (${samples} samples)`;
		if (this.building.has(key)) return null;
		const module = this.partModule;
		const buffers = this.partBuffers;
		if (!module || !buffers) return null;
		const d = this.device;
		const maskLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 2, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
				{ binding: 3, visibility: STAGE.VERTEX, buffer: {} },
			],
		});
		// Every face: a single-sided mesh seen from behind is still its shape.
		const mask = (occluded: boolean) =>
			d.createRenderPipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout, maskLayout] }),
				vertex: { module, entryPoint: "vsMask", buffers, constants: { HL_ON_TOP: 0 } },
				fragment: { module, entryPoint: "fsMask", targets: [{ format: "r8uint" }] },
				primitive: { topology: "triangle-list", cullMode: "none" },
				// Hidden edges off: where the part is the nearest thing drawn, as Highlights' Occluded.
				...(occluded
					? {
							depthStencil: {
								format: "depth32float" as const,
								depthWriteEnabled: false,
								depthCompare: "greater-equal" as const,
							},
						}
					: {}),
				multisample: { count: samples },
			});
		const many = samples > 1;
		const taps = SILHOUETTE_TAPS.length;
		const overlayModule = d.createShaderModule({
			code: /* wgsl */ `
struct SilU { picked: vec4f, hover: vec4f, info: vec4f, rim: vec4f };
@group(0) @binding(0) var mask: ${many ? "texture_multisampled_2d<u32>" : "texture_2d<u32>"};
@group(0) @binding(1) var<uniform> su: SilU;
var<private> TAPS: array<vec2f, ${taps}> = array<vec2f, ${taps}>(${silhouetteTapList("vec2f")});
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	return vec4f(q * 2.0 - 1.0, 0.0, 1.0);
}
fn at(c: vec2i) -> u32 {
	let size = vec2i(textureDimensions(mask));
	if (any(c < vec2i(0)) || any(c >= size)) { return 0u; }
	return textureLoad(mask, c, 0).r;
}
// Outside the mask, the line where any of it is within su.info.x pixels,
// looked for along TAPS: round what is picked where that is near, else
// round what the pointer is over.
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
	let c = vec2i(pos.xy);
	if (at(c) != 0u) { discard; }
	var best = 0u;
	for (var k = 0; k < ${taps}; k++) {
		let s = at(c + vec2i(round(TAPS[k] * su.info.x)));
		if (s == ${MASK_PICKED}u) { best = s; break; }
		if (s != 0u) { best = s; }
	}
	// Just past the line: its edge, where it has one.
	let rim = best == 0u && su.info.y > 0.0;
	if (rim) {
		for (var k = 0; k < ${SILHOUETTE_RING}; k++) {
			let s = at(c + vec2i(round(TAPS[k] * (su.info.x + su.info.y))));
			if (s != 0u) { best = s; break; }
		}
	}
	if (best == 0u) { discard; }
	let line = select(su.hover, su.picked, best == ${MASK_PICKED}u);
	return select(line, vec4f(su.rim.rgb, line.a * ${GIZMO_EDGE_ALPHA}), rim);
}`,
		});
		const overlayLayout = d.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: STAGE.FRAGMENT,
					texture: { sampleType: "uint", multisampled: many },
				},
				{ binding: 1, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		const overlay = d.createRenderPipelineAsync({
			layout: d.createPipelineLayout({ bindGroupLayouts: [overlayLayout] }),
			vertex: { module: overlayModule, entryPoint: "vs" },
			fragment: {
				module: overlayModule,
				entryPoint: "fs",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "zero", dstFactor: "one" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list" },
		});
		this.buildLater(
			key,
			() => Promise.all([mask(true), mask(false), overlay]),
			([occluded, through, overlayPipe]) => {
				if (this.samples !== samples) return;
				this.silPipes = {
					samples,
					occluded,
					through,
					overlay: overlayPipe,
					maskLayout,
					overlayLayout,
				};
				this.silOverGroup = null;
			},
		);
		// Built away from the frame: none drawn until they are.
		return null;
	}

	/**
	 * Outline Silhouette's mask: the parts it lines, tested against the
	 * place's depth where Hidden edges is off (setOutline's hideBehind), else
	 * whole. Kept to their rectangle on the screen, the line's width round it.
	 * `keepDepth`: Highlights read the depth after.
	 */
	private drawSilhouetteMask(encoder: GPUCommandEncoder, keepDepth: boolean): void {
		this.silRect = null;
		const s = this.silhouette;
		const sil = this.sil;
		const occluded = this.hideBehind;
		if (!s || !sil || !this.frameVp || (occluded && !this.depth)) return;
		const pipes = this.silhouettePipes();
		if (!pipes) return;
		const rect = screenRect(
			s.bounds,
			this.frameVp,
			this.width,
			this.height,
			Math.ceil(this.band() + this.rim()) + 2,
		);
		if (!rect) return;
		const d = this.device;
		let mask = this.silMask;
		if (
			!mask ||
			mask.width !== this.width ||
			mask.height !== this.height ||
			mask.sampleCount !== this.samples
		) {
			mask?.destroy();
			mask = d.createTexture({
				size: [this.width, this.height],
				format: "r8uint",
				sampleCount: this.samples,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
			this.silMask = mask;
		}
		this.silBlocks ??= {
			hl: this.make(new Float32Array(32 * 8 + 4), BUFFER.UNIFORM),
			line: this.make(new Float32Array(16), BUFFER.UNIFORM),
		};
		if (!sil.group || sil.layout !== pipes.maskLayout) {
			sil.layout = pipes.maskLayout;
			sil.group = d.createBindGroup({
				layout: pipes.maskLayout,
				entries: [
					{ binding: 2, resource: { buffer: sil.rows } },
					{ binding: 3, resource: { buffer: this.silBlocks.hl } },
				],
			});
		}
		// Only the draws that hold one of its parts: found once for a selection and a scene.
		if (sil.draws !== this.draws) {
			sil.draws = this.draws;
			sil.lists = [this.draws, this.glass, this.clear].map((list) =>
				list.filter(
					(draw) =>
						!!draw.rows &&
						(rowsIn(draw.rows.data, draw.rows.count, s.picked) ||
							rowsIn(draw.rows.data, draw.rows.count, s.hover)),
				),
			);
		}
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [
				{
					view: viewOf(mask),
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
			],
			...(occluded
				? {
						depthStencilAttachment: {
							view: viewOf(this.depth!),
							depthLoadOp: "load" as const,
							depthStoreOp: keepDepth ? ("store" as const) : ("discard" as const),
						},
					}
				: {}),
		});
		pass.setScissorRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
		pass.setPipeline(occluded ? pipes.occluded : pipes.through);
		pass.setBindGroup(0, this.bind);
		pass.setBindGroup(1, sil.group);
		for (const list of sil.lists) this.solids(pass, list, true);
		pass.end();
		this.silRect = rect;
	}

	/** Outline Silhouette's line over the finished picture in `target`, from the mask drawSilhouetteMask drew. */
	private drawSilhouetteOver(encoder: GPUCommandEncoder, target: GPUTextureView): void {
		const s = this.silhouette;
		const rect = this.silRect;
		const pipes = this.silPipes;
		const mask = this.silMask;
		const blocks = this.silBlocks;
		if (!s || !rect || !pipes || !mask || !blocks) return;
		const d = this.device;
		let group = this.silOverGroup;
		if (!group || group.mask !== mask || group.layout !== pipes.overlayLayout) {
			group = {
				mask,
				layout: pipes.overlayLayout,
				group: d.createBindGroup({
					layout: pipes.overlayLayout,
					entries: [
						{ binding: 0, resource: viewOf(mask) },
						{ binding: 1, resource: { buffer: blocks.line } },
					],
				}),
			};
			this.silOverGroup = group;
		}
		d.queue.writeBuffer(
			blocks.line,
			0,
			new Float32Array([
				...s.colour,
				s.alpha[0],
				...s.colour,
				s.alpha[1],
				this.band(),
				this.rim(),
				0,
				0,
				...gizmoEdgeOf(this.outlineEdge, s.colour),
				0,
			]),
		);
		const over = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [{ view: target, loadOp: "load", storeOp: "store" }],
		});
		over.setScissorRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
		over.setPipeline(pipes.overlay);
		over.setBindGroup(0, group.group);
		over.draw(3);
		over.end();
	}

	/** Terrain's blocks and their draws, by block: see setTerrain. */
	private terrainDraws = new Map<string, { block: TerrainBlock; draw: Draw }>();
	/** The terrain's draws, kept across setScene, which leaves them to setTerrain to destroy. */
	private terrainOwn = new Set<Draw>();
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
	/** Whether terrain has CrackedLava, whose cracks light themselves (litBits). */
	private terrainLava = false;
	/** The blocks' CrackedLava for the glow's source, found where its halo is drawn: see terrainGlow.ts. */
	private lavaDraws: { block: TerrainBlock; lava: TerrainLava; indices: GPUBuffer }[] = [];
	private lavaFor: ReadonlyMap<string, { block: TerrainBlock; draw: Draw }> | null = null;
	private lavaAt: Float32Array = new Float32Array(0);
	/** Its pipelines, over the lean path's copied depth and the full path's own, once built. */
	private lavaPipes = new Map<PassKind, GPURenderPipeline>();
	private lavaModule: GPUShaderModule | null = null;

	/** The place's box, its parts' and its terrain's. */
	private placeBounds(): { min: number[]; max: number[] } | null {
		return unionBox(this.scene ? keptSceneBox(this.scene) : null, this.terrainBounds);
	}

	setTerrain(blocks: readonly TerrainBlock[], swap = false): void {
		if (!this.device) return;
		// The ground a WaterEffect's foam takes the shore from (waterFoam.ts).
		this.water.terrain = blocks;
		const next = new Map<string, { block: TerrainBlock; draw: Draw }>();
		for (const block of blocks) {
			const had = this.terrainDraws.get(block.key);
			if (had && had.block === block) {
				next.set(block.key, had);
				continue;
			}
			const mesh = { vertices: block.vertices, indices: block.indices };
			next.set(block.key, {
				block,
				draw: {
					mesh,
					vertices: this.make(block.vertices, BUFFER.VERTEX),
					indices: this.make(block.indices, BUFFER.INDEX),
					indexCount: block.indices.length,
					format: "uint32",
					instances: this.make(terrainRow(block.origin), BUFFER.VERTEX),
					blend: this.make(block.blend, BUFFER.VERTEX),
					ground: true,
					count: 1,
					chunks: [{ first: 0, count: 1, min: [...block.min], max: [...block.max] }],
				},
			});
		}
		for (const [key, had] of this.terrainDraws) {
			if (next.get(key) === had) continue;
			for (const b of [had.draw.vertices, had.draw.indices, had.draw.instances]) b.destroy();
			had.draw.blend?.destroy();
			had.draw.edges?.buffer.destroy();
		}
		const old = this.terrainOwn;
		this.terrainDraws = next;
		this.terrainOwn = new Set([...next.values()].map((t) => t.draw));
		// The grass on it kept, its tufts found again for the nodes now drawn (grass.ts).
		this.grass.setBlocks(blocks);
		if (this.grassDraw && !this.grassPaged) this.terrainOwn.add(this.grassDraw);
		this.terrainBounds = terrainBox(blocks);
		const lava = MATERIALS.findIndex((m) => m.name === "CrackedLava");
		this.terrainLava = blocks.some((b) => b.rows.includes(lava));
		// Into the scene's draws where the old ones were: no part's buffers made again.
		this.draws = [...this.draws.filter((d) => !old.has(d)), ...this.terrainOwn];
		this.steady = this.fades.length > 0 ? this.draws.filter((d) => !this.fading(d)) : this.draws;
		this.terrainBoxes = terrainBoxesOf(blocks);
		// The sky's and sun's maps and the reflections, as for parts moved. The
		// light grid's cells too, unless the same ground is drawn at other
		// levels of detail only (swap): what the cells keep follows the ground,
		// not its triangles. What parts fill is the parts' alone.
		this.box = this.placeBounds();
		// Only the ground's detail: the sky's maps one at a time (landBegins).
		if (
			swap &&
			this.nearCentre &&
			!this.skyDirty &&
			!featureOn(this.render.features, "skyAtOnceTest") &&
			skyBoxNear(this.placeBox, this.box)
		)
			this.land.due = true;
		else this.skyDirty = true;
		if (!swap) {
			this.spreadAt = null;
			this.gridRefill = Array(LIGHT_GRID_CASCADES).fill(true);
		}
		this.glowHeld = false;
		this.placeHeld = false;
		this.depthImage = null;
		this.onRedraw?.();
	}

	// -- CrackedLava terrain's halo: see terrainGlow.ts ---------------------------------

	/** Whether CrackedLava terrain gives a halo with these switches. */
	private lavaGlows(features: RenderFeatures = this.render.features): boolean {
		return this.terrainLava && featureOn(features, "lavaHalo");
	}

	/** Whether anything in the place can glow: its parts, or CrackedLava terrain. */
	private anyGlow(): boolean {
		return this.glowing || this.lavaGlows();
	}

	/** The drawn blocks' CrackedLava as it is now: found once for each block, let go where none is drawn. */
	private lavaNow(): void {
		const blocks = this.lavaGlows() ? this.terrainDraws : null;
		if (this.lavaFor === blocks) return;
		this.lavaFor = blocks;
		const had = new Map(this.lavaDraws.map((d) => [d.block, d]));
		this.lavaDraws = [];
		for (const { block } of blocks?.values() ?? []) {
			const kept = had.get(block);
			had.delete(block);
			const lava = kept ? null : terrainLava(block);
			if (kept) this.lavaDraws.push(kept);
			else if (lava)
				this.lavaDraws.push({ block, lava, indices: this.make(lava.indices, BUFFER.INDEX) });
		}
		for (const gone of had.values()) gone.indices.destroy();
		this.lavaAt = lavaSpheres(this.lavaDraws.map((d) => d.lava));
	}

	/** Its pipeline beside the parts' `kind` (glowSolid or glowOnDepth); null while compiling. */
	private lavaPipe(kind: PassKind): GPURenderPipeline | null {
		const built = this.lavaPipes.get(kind);
		const desc = built ? null : this.passDescs[kind];
		if (!desc) return built ?? null;
		this.lavaModule ??= this.device.createShaderModule({
			code: (this.halfOn ? HALF.on : HALF.off) + SHADER + terrainGlowWgsl(GLOW_NEAR, GLOW_FAR),
		});
		const module = this.lavaModule;
		this.buildLater(
			`CrackedLava terrain's ${kind}`,
			() =>
				this.device.createRenderPipelineAsync({
					...desc,
					vertex: {
						module,
						entryPoint: "vsTerrain",
						buffers: [...(desc.vertex.buffers ?? []), TERRAIN_BLEND],
					},
					fragment: { ...desc.fragment!, module, entryPoint: "fsTerrainGlow" },
				}),
			(pipe) => {
				this.lavaPipes.set(kind, pipe);
				this.glowHeld = false;
			},
		);
		return null;
	}

	/** Its cracks' light into the glow's source, against the depth its parts are drawn against. */
	private drawLavaGlow(pass: GPURenderPassEncoder, kind: PassKind): void {
		if (this.lavaDraws.length === 0) return;
		const pipe = this.lavaPipe(kind);
		if (!pipe) return;
		pass.setPipeline(pipe);
		for (const { block, lava, indices } of this.lavaDraws) {
			const had = this.terrainDraws.get(block.key);
			if (had?.block !== block || this.runs.get(had.draw)?.length === 0) continue;
			const { draw } = had;
			this.drawRuns(
				pass,
				{ ...draw, indices, indexCount: lava.indices.length, format: "uint32" },
				undefined,
			);
		}
	}

	// -- terrain's water: see water.ts ------------------------------------------------

	/** The water's blocks and look, and whether the eye is under it. */
	readonly water = new WaterState();
	/** Each water block's buffers, by block. */
	private waterDraws = new Map<string, WaterDraw>();
	/** The water's pipelines, from above (back faces left out) and from under (front faces), for these samples. */
	private waterPipes: WaterPipes | null = null;
	private waterPending: Promise<unknown> | null = null;
	/** How they are made, for these samples: see drawWaterShare. */
	private waterDesc: ((cull: GPUCullMode) => GPURenderPipelineDescriptor) | null = null;
	private waterDescSamples = 0;
	/** And those built for one set of switches (waterSwitchesTest), by samples and switches: see waterOwnFor. */
	private waterOwn = new Map<string, { pipes: WaterPipes | null; done: Promise<unknown> }>();
	/** The last of them built, drawn while another set's compile. */
	private waterOwnLast: WaterPipes | null = null;
	private waterGroup: { group: GPUBindGroup; uniform: GPUBuffer } | null = null;

	setWater(blocks: readonly WaterBlock[]): void {
		if (!this.device) return;
		const next = new Map<string, WaterDraw>();
		for (const block of blocks) {
			const had = this.waterDraws.get(block.key);
			if (had && had.block === block) {
				next.set(block.key, had);
				continue;
			}
			next.set(block.key, {
				block,
				vertices: this.make(block.vertices, BUFFER.VERTEX),
				indices: this.make(block.indices, BUFFER.INDEX),
				count: block.indices.length,
			});
		}
		for (const [key, had] of this.waterDraws) {
			if (next.get(key) === had) continue;
			had.vertices.destroy();
			had.indices.destroy();
			had.part?.edges?.buffer.destroy();
		}
		this.waterDraws = next;
		this.placeHeld = false;
		this.water.setBlocks(blocks);
		if (blocks.length > 0) this.waterPipesNow();
		this.onRedraw?.();
	}

	/** The row the water's blocks are drawn by where a view draws them as parts: their vertices are the world's. */
	private waterRow: GPUBuffer | null = null;

	/** The water's blocks as draws of the parts' own pipelines, for Wireframe and Triangle density. */
	private waterParts(): Draw[] {
		if (!this.water.on) return [];
		this.waterRow ??= this.make(terrainRow([0, 0, 0]), BUFFER.VERTEX);
		const instances = this.waterRow;
		return [...this.waterDraws.values()].map((w) => {
			w.part ??= {
				mesh: w.block,
				vertices: w.vertices,
				indices: w.indices,
				indexCount: w.count,
				format: "uint32",
				instances,
				count: 1,
				ground: true,
			};
			return w.part;
		});
	}

	/** The water's pipelines for the views that add up shares (fsWaterShare), from above and under. */
	private waterShare: {
		samples: number;
		above: GPURenderPipeline;
		under: GPURenderPipeline;
	} | null = null;

	/**
	 * The water's share into the Overdraw view and the Render heatmap, over
	 * the solid parts as any see-through surface's is. The Lighting heatmap
	 * leaves it out: no light object lights it.
	 */
	private drawWaterShare(pass: GPURenderPassEncoder, eye: readonly number[]): void {
		if (!this.water.on || this.waterDraws.size === 0 || !this.waterPipesNow()) return;
		const samples = this.samples;
		const desc = this.waterDesc;
		if (this.waterShare?.samples !== samples) {
			if (!desc) return;
			const one = { srcFactor: "one", dstFactor: "one" } as const;
			const shares = (cull: GPUCullMode) => {
				const from = desc(cull);
				return this.device.createRenderPipelineAsync({
					...from,
					fragment: {
						...from.fragment!,
						entryPoint: "fsWaterShare",
						targets: [{ format: this.format, blend: { color: one, alpha: one } }],
					},
					depthStencil: { ...from.depthStencil!, depthWriteEnabled: false },
				});
			};
			this.buildLater(
				`The water's shares (${samples} samples)`,
				() => Promise.all([shares("back"), shares("front")]),
				([above, under]) => {
					this.waterShare = { samples, above, under };
				},
			);
			return;
		}
		pass.setPipeline(this.water.isUnder(eye) ? this.waterShare.under : this.waterShare.above);
		pass.setBindGroup(1, this.waterGroup!.group);
		for (const w of this.waterDraws.values()) {
			pass.setVertexBuffer(0, w.vertices);
			pass.setIndexBuffer(w.indices, "uint32");
			pass.drawIndexed(w.count);
		}
	}

	setWaterMap(map: WaterMap | null): void {
		this.water.setMap(map);
		this.onRedraw?.();
	}

	setWaterLook(look: WaterLook | null): void {
		this.placeHeld = false;
		this.water.look = look;
		this.onRedraw?.();
	}

	// -- terrain's grass: see grass.ts ------------------------------------------------

	/** The grass's look, the wind and the tufts drawn from where the camera is. */
	readonly grass = new GrassState();
	/** The grass's draw, one tuft's shape for every tuft: in terrainOwn, drawn by terrain's pipelines. */
	private grassDraw: Draw | null = null;
	/** The tuft's shape the draw was made from, and how many rows its instance buffer holds. */
	private grassShape: unknown = null;
	private grassRoom = 0;
	/** Whether the draw is one under a SketchbookEffect's page, and so in none of the view's lists: see drawPagedGrass. */
	private grassPaged = false;
	/** Its pipelines there, by the switches' bits, once built. */
	private grassPipes = new Map<number, GPURenderPipeline>();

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

	/**
	 * The grass's rows for this frame from `eye` (GrassState.rows), into its
	 * draw: made the first time there is grass, its instance buffer grown
	 * as needed, its runs the culling's chunks; let go where none is drawn.
	 * Nothing written where the rows stand as they were. Under a
	 * SketchbookEffect's page (`paged`) it is a draw apart: see drawPagedGrass.
	 */
	private grassFrame(eye: readonly number[], paged: boolean): void {
		if (!this.device) return;
		if (paged !== this.grassPaged) {
			this.dropGrass();
			this.grassPaged = paged;
		}
		// Rendering's Textured grass: the blades in the Grass material's texture (grass.ts).
		this.grass.textured = featureOn(this.render.features, "texturedGrass");
		const got = this.grass.rows(eye, paged);
		// Tufts still to be made, a few a frame: drawn again for them, though nothing moves.
		if (this.grass.on && this.grass.waiting > 0) this.onRedraw?.();
		if (got === undefined) return;
		this.placeHeld = false;
		const shape = this.grass.mesh();
		if (!got || !shape) {
			this.dropGrass();
			return;
		}
		if (this.grassShape !== shape) this.dropGrass();
		let d = this.grassDraw;
		if (!d) {
			d = {
				mesh: { vertices: shape.vertices, indices: shape.indices },
				vertices: this.make(shape.vertices, BUFFER.VERTEX),
				indices: this.make(shape.indices, BUFFER.INDEX),
				indexCount: shape.indices.length,
				format: "uint16",
				instances: this.make(new Float32Array(SCENE_STRIDE), BUFFER.VERTEX),
				blend: this.make(shape.blend, BUFFER.VERTEX),
				count: 0,
				chunks: [],
				mapless: true,
			};
			this.grassDraw = d;
			this.grassShape = shape;
			this.grassRoom = 1;
			if (!paged) {
				this.terrainOwn.add(d);
				this.draws = [...this.draws, d];
				this.steady =
					this.fades.length > 0 ? this.draws.filter((x) => !this.fading(x)) : this.draws;
			}
		}
		if (got.count > this.grassRoom) {
			d.instances.destroy();
			this.grassRoom = Math.max(got.count, Math.ceil(this.grassRoom * 1.5));
			d.instances = this.device.createBuffer({
				size: this.grassRoom * SCENE_STRIDE * 4,
				usage: BUFFER.VERTEX | BUFFER.COPY_DST,
			});
		}
		this.device.queue.writeBuffer(d.instances, 0, got.rows, 0, got.count * SCENE_STRIDE);
		d.count = got.count;
		d.chunks = got.runs.map((r) => ({
			first: r.first,
			count: r.count,
			min: [r.min[0], r.min[1], r.min[2]],
			max: [r.max[0], r.max[1], r.max[2]],
		}));
	}

	/**
	 * The grass under a SketchbookEffect's page: its colour laid over the
	 * solid parts where it stands before them, and nothing of it in the
	 * depth. The page finds its lines, its hatching, its fades and what is
	 * selected from the depth, so the grass is painted as the ground it
	 * stands on is, and no blade is inked. With no depth to sort the blades
	 * by, its rows come farthest first (GrassState.rows).
	 */
	private drawPagedGrass(pass: GPURenderPassEncoder, features: number): void {
		const d = this.grassDraw;
		if (!d || !this.grassPaged) return;
		const pipe = this.grassPipeFor(features);
		if (!pipe) return;
		this.setLit(pass, pipe);
		this.solids(pass, [d]);
		this.count([d]);
	}

	/** Terrain's own pipeline, tested against the depth and written into none: see drawPagedGrass. */
	private grassPipeFor(features: number): GPURenderPipeline | null {
		const key = this.terrainKey(features);
		const untile = this.quality.terrainUntile === true;
		const built = this.grassPipes.get(key);
		const desc = built ? null : this.terrainDesc("solidWrite", features, untile);
		if (built || !desc?.depthStencil) return built ?? null;
		const depthStencil = { ...desc.depthStencil, depthWriteEnabled: false };
		this.buildLater(
			`The page's grass (${features})`,
			() => this.device.createRenderPipelineAsync({ ...desc, depthStencil }),
			(pipe) => {
				const own = this.ownGroupOf("solid", features);
				if (own) this.ownPipes.set(pipe, own);
				this.grassPipes.set(key, pipe);
			},
		);
		return null;
	}

	/** The grass's draw and its buffers let go. */
	private dropGrass(): void {
		const d = this.grassDraw;
		if (!d) return;
		for (const b of [d.vertices, d.indices, d.instances]) b.destroy();
		d.blend?.destroy();
		if (!this.grassPaged) {
			this.terrainOwn.delete(d);
			this.draws = this.draws.filter((x) => x !== d);
			this.steady = this.fades.length > 0 ? this.draws.filter((x) => !this.fading(x)) : this.draws;
		}
		this.grassDraw = null;
		this.grassShape = null;
		this.grassRoom = 0;
	}

	/**
	 * The water's pipelines, built the first time there is water, in a
	 * module of their own: the place's shader and the water's (water.ts),
	 * so no part's pipeline carries the water's code. Null while compiling.
	 */
	private waterPipesNow(): WaterPipes | null {
		const samples = this.samples;
		const every = this.waterPipes?.samples === samples ? this.waterPipes : null;
		const own = this.waterOwnLast;
		const shows = own && (!own.bare || drawnBare(this.render.mode));
		const last = own?.samples === samples && shows ? own : null;
		// Its test switch (waterSwitchesTest): built for the switches, those for
		// every one drawing meanwhile where they are built.
		if (featureOn(this.render.features, "waterSwitchesTest"))
			return this.waterOwnFor(this.waterBits(this.litBits())).pipes ?? every ?? last;
		if (every) return every;
		if (this.waterPending) return last;
		const desc = this.waterMade();
		this.waterPending = this.waterBuilds(desc, false).then(
			(pipes) => {
				this.waterPending = null;
				// The samples changed while they were built: built again for these.
				this.waterPipes = pipes;
				this.onRedraw?.();
			},
			(err) => {
				this.buildsFailed++;
				this.noteGpuError(`The water's pipelines did not build: ${String(err)}`);
			},
		);
		return last;
	}

	/** The switches of a lit key that the water's shader reads, no light object lighting it. */
	private waterBits(bits: number): number {
		const read = bits & ~(DARK_BITS | LIT_GRID | LIT_GRID_ONCE);
		return withPast(read, isBare(bits) ? LIT_BARE : 0);
	}

	/**
	 * The water's pipelines built for one set of switches (FEATURES a
	 * constant, as litFor's), null while compiling. Built for every switch, a
	 * pixel of water carried 13 lookups of the sun's shadow for the 5 its
	 * switches need, and over a quarter more code (24 Dec 2026).
	 */
	private waterOwnFor(bits: number): { pipes: WaterPipes | null; done: Promise<unknown> } {
		const key = `${this.samples} ${bits}`;
		const kept = this.waterOwn.get(key);
		if (kept) return kept;
		const made: { pipes: WaterPipes | null; done: Promise<unknown> } = {
			pipes: null,
			done: Promise.resolve(),
		};
		this.waterOwn.set(key, made);
		const plain = this.waterMade();
		const desc = (cull: GPUCullMode) => {
			const from = plain(cull);
			return { ...from, fragment: { ...from.fragment!, constants: litConstants(bits) } };
		};
		made.done = this.waterBuilds(desc, isBare(bits)).then(
			(pipes) => {
				made.pipes = pipes;
				this.waterOwnLast = pipes;
				this.onRedraw?.();
			},
			(err) => {
				this.buildsFailed++;
				this.noteGpuError(`The water's pipelines for ${bits} did not build: ${String(err)}`);
			},
		);
		return made;
	}

	/** The two pipelines `desc` describes, built. */
	private async waterBuilds(
		desc: (cull: GPUCullMode) => GPURenderPipelineDescriptor,
		bare: boolean,
	): Promise<WaterPipes> {
		const samples = this.samples;
		const [above, under] = await Promise.all([
			this.device.createRenderPipelineAsync(desc("back")),
			this.device.createRenderPipelineAsync(desc("front")),
		]);
		return { samples, bare, above, under };
	}

	/** Its module, and what its shader reads, made once for these samples; how a pipeline is described from them. */
	private waterMade(): (cull: GPUCullMode) => GPURenderPipelineDescriptor {
		const samples = this.samples;
		if (this.waterDesc && this.waterDescSamples === samples) return this.waterDesc;
		const d = this.device;
		const module = d.createShaderModule({
			code: (this.halfOn ? HALF.on : HALF.off) + SHADER + WATER_WGSL,
		});
		const waterLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 2, visibility: STAGE.FRAGMENT, sampler: {} },
			],
		});
		if (!this.waterGroup) {
			const levels = waveLevels();
			const texture = d.createTexture({
				size: [WAVE_SIZE, WAVE_SIZE],
				format: "rgba8unorm",
				mipLevelCount: levels.length,
				usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
			});
			levels.forEach((data, mip) => {
				const side = Math.max(1, WAVE_SIZE >> mip);
				d.queue.writeTexture({ texture, mipLevel: mip }, data, { bytesPerRow: side * 4 }, [
					side,
					side,
				]);
			});
			const uniform = d.createBuffer({
				size: WATER_UNIFORM * 4,
				usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
			});
			const sampler = d.createSampler({
				addressModeU: "repeat",
				addressModeV: "repeat",
				magFilter: "linear",
				minFilter: "linear",
				mipmapFilter: "linear",
				maxAnisotropy: 4,
			});
			this.waterGroup = {
				uniform,
				group: d.createBindGroup({
					layout: waterLayout,
					entries: [
						{ binding: 0, resource: { buffer: uniform } },
						{ binding: 1, resource: texture.createView() },
						{ binding: 2, resource: sampler },
					],
				}),
			};
		}
		const desc = (cullMode: GPUCullMode): GPURenderPipelineDescriptor => ({
			layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout, waterLayout] }),
			vertex: {
				module,
				entryPoint: "vsWater",
				buffers: [
					{
						arrayStride: WATER_VERTEX * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
						],
					},
				],
			},
			fragment: {
				module,
				entryPoint: "fsWater",
				targets: [
					{
						format: this.format,
						blend: {
							color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list", cullMode },
			// Into the depth: what is drawn after it and under it is hidden, and
			// the passes that read the depth (a SketchbookEffect's page, the
			// depth of field) take it as the surface it is.
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
			multisample: { count: samples },
		});
		this.waterDesc = desc;
		this.waterDescSamples = samples;
		return desc;
	}

	/** The water into `pass`, over the solid parts and under the see-through ones. */
	private drawWater(pass: GPURenderPassEncoder, eye: readonly number[]): void {
		if (!this.water.on || this.waterDraws.size === 0) return;
		// In a WaterEffect's style; as without one while its pipelines build.
		if (this.water.style() > 0 && this.drawWaterStyled(pass, eye)) return;
		const pipes = this.waterPipesNow();
		if (!pipes || !this.waterGroup) return;
		this.device.queue.writeBuffer(this.waterGroup.uniform, 0, this.water.uniforms(eye));
		pass.setPipeline(this.water.isUnder(eye) ? pipes.under : pipes.above);
		pass.setBindGroup(0, this.bind);
		pass.setBindGroup(1, this.waterGroup.group);
		for (const w of this.waterDraws.values()) {
			pass.setVertexBuffer(0, w.vertices);
			pass.setIndexBuffer(w.indices, "uint32");
			pass.drawIndexed(w.count);
		}
	}

	/** A WaterEffect's styles' pipelines and textures: see waterStyleGpu.ts. */
	private waterStyled: WaterStyleGpu | null = null;

	/** The water in its WaterEffect's style, with a SketchbookEffect's page's paper and ink where one is drawn. Whether it drew. */
	private drawWaterStyled(pass: GPURenderPassEncoder, eye: readonly number[]): boolean {
		this.waterStyled ??= new WaterStyleGpu(
			this.device,
			(message) => {
				this.buildsFailed++;
				this.noteGpuError(message);
			},
			() => this.onRedraw?.(),
		);
		const page = this.pageShare === null ? undefined : this.lighting?.post.sketchbook;
		return this.waterStyled.draw(
			pass,
			{
				code: (this.halfOn ? HALF.on : HALF.off) + SHADER,
				variant: this.halfOn ? "f16" : "f32",
				layout: this.layout,
				bind: this.bind,
				samples: this.samples,
				format: this.format,
			},
			this.water,
			eye,
			this.scene ?? null,
			page ? { paper: page.paperTone, ink: page.lineColor } : null,
			this.waterDraws.values(),
		);
	}

	/** The meshes rows name, by their place in the scene's list. */
	private meshes: ReadonlyMap<number, MeshGeometry> = new Map();

	setMeshes(meshes: ReadonlyMap<number, MeshGeometry>): void {
		// A mesh downloaded once its box is on the screen comes in over it
		// (drawFades). Not one whose asset the last frame drew as a mesh: after
		// an edit the controller hands the view the made ones alone, then all,
		// and a slot's number can change with an edit.
		const uses = this.scene?.meshes ?? [];
		if (this.shownMeshes && this.fadeDepth) {
			const now = this.gridClock();
			for (const slot of meshes.keys()) {
				const use = uses[slot];
				if (!use || use.made || this.meshFades.has(slot) || this.shownAssets.has(use.asset))
					continue;
				this.meshFades.set(slot, now);
			}
		}
		this.meshes = meshes;
		this.skyDirty = true;
		if (this.scene) this.setScene(this.scene);
	}

	/** The meshes the last frame drew, and their assets: what a mesh arriving fades in from. */
	private shownMeshes: ReadonlyMap<number, MeshGeometry> | null = null;
	private shownAssets = new Set<string>();
	/** Whether this view has drawn the place yet: an image given before then is not faded. */
	private placeShown = false;
	/** Each image given once the place was on the screen, from when, by gridClock: see stepFades. */
	private imageFades = new Map<string, number>();
	/** Each mesh slot coming in over its box, from when, by gridClock. */
	private meshFades = new Map<number, number>();
	/** The fading meshes' draws, made by setScene. */
	private fades: MeshFade[] = [];
	/** `draws` without the fading meshes': the camera's own passes draw those in drawFades. */
	private steady: Draw[] = [];
	/** The fade's screen-door depth (FADE_DITHER) and its uniform's layout, once built. */
	private fadeDepth: { pipe: GPURenderPipeline; layout: GPUBindGroupLayout } | null = null;
	/** A fade's two uniforms as written: see MeshFade. */
	private readonly fadeBlock = new Float32Array(FADE_BOX_AT / 4 + 4);

	private fading(draw: Draw): boolean {
		for (const f of this.fades) if (f.mesh === draw) return true;
		return false;
	}

	/** Whether the place has meshes to download, which fade in: see wantFadeDepth. */
	private fadeWanted = false;
	/** Whether wantFadeDepth has asked for the pipeline. */
	private fadeAsked = false;

	/**
	 * The fade's depth pipeline, built away from the frame once a place with
	 * meshes to come is drawn with its own lit pipelines, so it waits on none
	 * of a start's compiling (meshes are asked for after the shaders): until it
	 * is, a mesh arrives at once, as it always has.
	 */
	private wantFadeDepth(): void {
		const module = this.partModule;
		const buffers = this.partBuffers;
		if (this.fadeAsked || !this.device || !module || !buffers) return;
		this.fadeAsked = true;
		const d = this.device;
		const layout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.FRAGMENT, buffer: {} }],
		});
		const desc: GPURenderPipelineDescriptor = {
			layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout, layout] }),
			vertex: { module, entryPoint: "vs", buffers },
			fragment: {
				module: d.createShaderModule({ code: FADE_DITHER }),
				entryPoint: "fsDither",
				targets: [{ format: this.format, writeMask: 0 }],
			},
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
			multisample: { count: this.samples },
		};
		this.buildLater(
			"The mesh fade's depth",
			() => d.createRenderPipelineAsync(desc),
			(pipe) => {
				this.fadeDepth = { pipe, layout };
			},
		);
	}

	/** Slot `slot`'s mesh draw coming in over a box draw of the same rows, by `layout`. */
	private meshFade(slot: number, from: number, mesh: Draw, layout: GPUBindGroupLayout): MeshFade {
		const d = this.device;
		const shape = meshFor("mesh");
		const box: Draw = {
			mesh: shape,
			vertices: this.make(shape.vertices, BUFFER.VERTEX),
			indices: this.make(shape.indices, BUFFER.INDEX),
			indexCount: shape.indices.length,
			format: "uint16",
			instances: mesh.instances,
			count: mesh.count,
			chunks: mesh.chunks,
		};
		const buffer = d.createBuffer({
			size: FADE_BOX_AT + 16,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		const group = (offset: number) =>
			d.createBindGroup({
				layout,
				entries: [{ binding: 0, resource: { buffer, offset, size: 16 } }],
			});
		const fade = {
			slot,
			from,
			mesh,
			box,
			buffer,
			meshGroup: group(0),
			boxGroup: group(FADE_BOX_AT),
		};
		this.writeFade(fade, fadeShare(from, this.gridClock()));
		return fade;
	}

	private writeFade(fade: MeshFade, share: number): void {
		const block = this.fadeBlock;
		block[0] = share;
		block[FADE_BOX_AT / 4] = share;
		block[FADE_BOX_AT / 4 + 1] = 1;
		this.device.queue.writeBuffer(fade.buffer, 0, block);
	}

	/**
	 * The fades a step on, at the start of a frame that draws the place: each
	 * image's alpha eased toward its own, each mesh's screen door a step
	 * further, and those done back as they are at rest. Drawn again while any
	 * runs, so frames come though nothing else moves. Notes what this frame
	 * shows, which a later arrival fades in from.
	 */
	private stepFades(): void {
		this.placeShown = true;
		if (this.fadeWanted && !this.fadeDepth && !this.genericFrame) this.wantFadeDepth();
		if (this.shownMeshes !== this.meshes) {
			this.shownMeshes = this.meshes;
			const uses = this.scene?.meshes ?? [];
			this.shownAssets = new Set([...this.meshes.keys()].map((slot) => uses[slot]?.asset ?? ""));
		}
		if (this.imageFades.size === 0 && this.meshFades.size === 0) return;
		const now = this.gridClock();
		let more = false;
		for (const [asset, from] of this.imageFades) {
			const share = fadeShare(from, now);
			this.writeImageAlpha(asset, share);
			if (share < 1) {
				more = true;
				continue;
			}
			this.imageFades.delete(asset);
			// The reflection cube shows the images too: drawn again with this one in.
			if (this.imageRuns.has(asset)) this.reflStale();
		}
		for (const [slot, from] of this.meshFades) {
			if (fadeShare(from, now) < 1) more = true;
			else this.meshFades.delete(slot);
		}
		let ended = false;
		for (const f of this.fades) {
			if (this.meshFades.has(f.slot)) this.writeFade(f, fadeShare(f.from, now));
			else ended = true;
		}
		if (ended) {
			// Done: its box gone, its mesh back among the parts as at rest.
			for (const f of this.fades)
				if (!this.meshFades.has(f.slot))
					for (const b of [f.box.vertices, f.box.indices, f.buffer]) b.destroy();
			this.fades = this.fades.filter((f) => this.meshFades.has(f.slot));
			this.steady = this.fades.length > 0 ? this.draws.filter((d) => !this.fading(d)) : this.draws;
		}
		// No frame held while the picture changes: see heldPlace and glowHeld.
		this.placeHeld = false;
		this.glowHeld = false;
		if (more) this.onRedraw?.();
	}

	/** The see-through parts sorted again when the camera has moved. */
	private sortClear(eye: number[]): void {
		const was = this.clearEye;
		// The camera where it was: only the lists a drag has moved rows of.
		const same = !!was && Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) < 0.01;
		if (!same) this.clearEye = [...eye];
		for (const c of this.clear) {
			if (same && !c.resort) continue;
			c.resort = false;
			backToFront(c.source, c.count, eye, c.sorted);
			this.device.queue.writeBuffer(c.instances, 0, c.sorted);
		}
	}

	setOverlay(lines: Float32Array, over = 0): void {
		this.marks.setLines(lines, over);
	}

	// Writes are in whole words, and an index list can end halfway through one.
	private make(bytes: ArrayBufferView, usage: number): GPUBuffer {
		const size = Math.max(4, Math.ceil(bytes.byteLength / 4) * 4);
		const b = this.device.createBuffer({ size, usage: usage | BUFFER.COPY_DST });
		const padded = new Uint8Array(size);
		padded.set(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		this.device.queue.writeBuffer(b, 0, padded);
		return b;
	}

	/**
	 * The view drawn at `width` x `height`. `keep`: the size is a moment's
	 * (the controller's MotionDrop, drawing smaller while the camera moves
	 * fast, and back). Going down, this size's targets are kept aside rather
	 * than destroyed; coming back to the size kept, it is taken up again
	 * rather than made, and the smaller one is given back. So the return,
	 * as the camera slows and the eye can see a stall, makes nothing on the
	 * GPU; each drop makes the smaller targets, on a frame already moving
	 * fast; and at full size the view holds exactly what it holds with the
	 * setting off. Keeping the smaller size too (canary.272-309) held about
	 * 63 MiB more at an iPad Pro's Native (111 with TAA; the frame targets'
	 * own estimate) on every full-size frame after the first fast move. Any
	 * other size drops what is kept.
	 */
	resize(width: number, height: number, keep = false): void {
		const w = Math.max(1, width);
		const h = Math.max(1, height);
		if (keep && this.device && this.frame) {
			if (w === this.width && h === this.height) return;
			const back = this.aside;
			const fits = !!back && back.width === w && back.height === h && back.key === this.sizedKey();
			// Only the larger size is kept to come back to: never the smaller.
			const down = w * h < this.width * this.height;
			if (fits || down) {
				const leaving = {
					...this.sizedNow(),
					width: this.width,
					height: this.height,
					key: this.sizedKey(),
				};
				this.detachSized();
				this.aside = down ? leaving : null;
				if (!down) this.destroySized(leaving);
				if (fits && back) {
					this.width = w;
					this.height = h;
					this.putSized(back);
					return;
				}
				if (back) this.destroySized(back);
			} else if (back) {
				// Up to a size not kept: made as any other size is, nothing kept.
				this.destroySized(back);
				this.aside = null;
			}
		} else if (this.aside) {
			this.destroySized(this.aside);
			this.aside = null;
		}
		this.width = w;
		this.height = h;
		// Only where the half-size pass is drawn: see holdLampTargets.
		if (this.lampLight) this.makeLampTargets();
		if (this.bind) this.rebind();
		this.makeAaTargets();
		this.makeUpTargets();
		this.dropDof(this.frame);
		// A SketchbookEffect's are made at this size when one is next drawn.
		this.dropSketchSized();
		this.dropPaintSized();
		for (const t of [
			this.msaa,
			this.depth,
			this.pickTarget,
			this.pickDepth,
			this.frame,
			this.frameAcross,
			this.glowFull,
		])
			t?.destroy();
		const size = [this.width, this.height];
		const d = this.device;
		// The samples' colour, only where there are several a pixel: with one,
		// every pass draws straight into its target (into, kept). Occlusion's
		// depth pass makes its own stand-in where it is on (drawFar).
		this.msaa =
			this.samples > 1
				? d.createTexture({
						size,
						sampleCount: this.samples,
						format: this.format,
						usage: TEXTURE.RENDER_ATTACHMENT,
					})
				: undefined;
		this.depth = d.createTexture({
			size,
			sampleCount: this.samples,
			format: "depth32float",
			// Read by occlusion's depth image (drawFar); copied to and from the held place.
			usage:
				TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_SRC | TEXTURE.COPY_DST,
			label: memoryLabel("frame", "the place's depth"),
		});
		// The place drawn and resolved, for the glow to be added to, and the
		// glow's own source, resolved the same way.
		this.frame = d.createTexture({
			size,
			format: this.format,
			// Copied to and from the held place: see heldPlace.
			usage:
				TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_SRC | TEXTURE.COPY_DST,
			label: memoryLabel("frame", "the frame"),
		});
		// A BlurEffect's spare, made when one first blurs the frame: see frameAcrossNow.
		this.frameAcross = undefined;
		this.frameBlurGroups = [];
		// Its bind groups name the source just made: made again with it.
		for (const t of [this.glow?.a, this.glow?.b, this.glow?.c, this.glow?.d]) t?.destroy();
		this.glow = undefined;
		this.pickTarget = d.createTexture({
			size,
			format: "r32uint",
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.COPY_SRC,
		});
		// The pick's depth is the glow's source's own, made only where that is not the frame's size: see pick.
		this.pickDepth = undefined;
		this.makeGlowSource();
	}

	/**
	 * The full size's targets, kept while the view draws smaller for a fast
	 * move: see resize's `keep`. Only while it is smaller: back at full size
	 * nothing is kept, so a frame there holds and draws what it does with
	 * the setting off. It is given up with the next resize too, or when the
	 * setting is turned off (dropKept).
	 */
	private aside:
		| (ReturnType<WebGpuView["sizedNow"]> & { width: number; height: number; key: string })
		| null = null;

	/** The size kept aside given back: see resize's `keep`. */
	dropKept(): void {
		if (!this.aside) return;
		this.destroySized(this.aside);
		this.aside = null;
	}

	/** What the size's targets were made for besides the size: taken up again only while the same. */
	private sizedKey(): string {
		return `${this.samples} ${this.format} ${this.aaMode} ${this.halfShare()} ${this.glowHalf()} ${this.quality.glowCoarse === true} ${this.glowFormat()}`;
	}

	/** Every texture and group that is the drawn size's, as they are now. */
	private sizedNow() {
		return {
			lamp: [this.lampLight, this.lampShine, this.lampNormal, this.lampDepth] as const,
			aa: {
				colour: this.aaColour,
				edges: this.aaEdges,
				weights: this.aaWeights,
				history: this.aaHistory,
			},
			upIn: this.upIn,
			msaa: this.msaa,
			depth: this.depth,
			pickTarget: this.pickTarget,
			pickDepth: this.pickDepth,
			frame: this.frame,
			frameAcross: this.frameAcross,
			frameBlurGroups: this.frameBlurGroups,
			glowFull: this.glowFull,
			glowDepth: this.glowDepth,
			glow: this.glow,
			compositeGroup: this.compositeGroup,
			hlMask: this.hlMask,
			hlRows: this.hlRows,
			fxLayer: this.fxLayer,
			fxLayerDepth: this.fxLayerDepth,
			placeKept: this.placeKept,
			farSmall: this.farSmall,
			sketch: this.sketchSized,
			paint: this.paintSized,
		};
	}

	/** The drawn size's targets let go of without destroying them, as they are kept aside. */
	private detachSized(): void {
		this.putSized({
			lamp: [
				undefined as unknown as GPUTexture,
				undefined as unknown as GPUTexture,
				undefined as unknown as GPUTexture,
				undefined as unknown as GPUTexture,
			],
			aa: { colour: null, edges: null, weights: null, history: [] },
			upIn: null,
			msaa: undefined,
			depth: undefined,
			pickTarget: undefined,
			pickDepth: undefined,
			frame: undefined,
			frameAcross: undefined,
			frameBlurGroups: [],
			glowFull: undefined,
			glowDepth: null,
			glow: undefined,
			compositeGroup: undefined,
			hlMask: undefined,
			hlRows: undefined,
			fxLayer: null,
			fxLayerDepth: null,
			placeKept: null,
			farSmall: null,
			sketch: null,
			paint: null,
		});
	}

	/** A size's targets taken up as the drawn size's, and what reads them made again. */
	private putSized(s: ReturnType<WebGpuView["sizedNow"]>): void {
		[this.lampLight, this.lampShine, this.lampNormal, this.lampDepth] = s.lamp;
		this.aaColour = s.aa.colour;
		this.aaEdges = s.aa.edges;
		this.aaWeights = s.aa.weights;
		this.aaHistory = s.aa.history;
		this.upIn = s.upIn;
		this.msaa = s.msaa;
		this.depth = s.depth;
		this.pickTarget = s.pickTarget;
		this.pickDepth = s.pickDepth;
		this.frame = s.frame;
		this.frameAcross = s.frameAcross;
		this.frameBlurGroups = s.frameBlurGroups;
		this.glowFull = s.glowFull;
		this.glowDepth = s.glowDepth;
		this.glow = s.glow;
		this.compositeGroup = s.compositeGroup;
		this.hlMask = s.hlMask;
		this.hlRows = s.hlRows;
		this.fxLayer = s.fxLayer;
		this.fxLayerDepth = s.fxLayerDepth;
		this.placeKept = s.placeKept;
		this.farSmall = s.farSmall;
		this.sketchSized = s.sketch;
		this.paintSized = s.paint;
		if (!this.frame) return;
		// The highlights' groups name the old size's mask and depth.
		this.hlGroups = null;
		// Nothing held or gathered at the other size is this one's.
		this.glowHeld = false;
		this.glowBlurred = false;
		this.placeHeld = false;
		this.shapeSpread = -1;
		this.aaHistoryRead = 0;
		if (this.bind) this.rebind();
		this.makeUpTargets();
	}

	/** A kept size's targets given back. */
	private destroySized(s: ReturnType<WebGpuView["sizedNow"]>): void {
		this.dropDof(s.frame);
		for (const t of [
			...s.lamp,
			s.aa.colour,
			s.aa.edges,
			s.aa.weights,
			...s.aa.history,
			s.upIn,
			s.msaa,
			s.depth,
			s.pickTarget,
			s.pickDepth,
			s.frame,
			s.frameAcross,
			s.glowFull,
			s.glowDepth,
			s.glow?.a,
			s.glow?.b,
			s.glow?.c,
			s.glow?.d,
			s.hlMask,
			s.hlRows,
			s.fxLayer,
			s.fxLayerDepth,
			s.placeKept?.colour,
			s.placeKept?.depth,
			s.farSmall,
		])
			t?.destroy();
		this.dropSketchSized(s.sketch);
		this.dropPaintSized(s.paint);
	}

	/** The glow's targets, half the view's size, and what reads them. */
	private sizeGlow(): void {
		this.glowHeld = false;
		this.glowBlurred = false;
		this.placeHeld = false;
		// A quarter of the view where it is drawn at more pixels than the screen has points.
		const share = this.quality.glowCoarse ? 4 : 2;
		const w = Math.max(1, Math.round(this.width / share));
		const h = Math.max(1, Math.round(this.height / share));
		const format = this.glowFormat();
		if (this.glow && this.glow.w === w && this.glow.h === h && this.glow.format === format) return;
		const d = this.device;
		for (const t of [this.glow?.a, this.glow?.b, this.glow?.c, this.glow?.d]) t?.destroy();
		const target = () =>
			d.createTexture({
				size: [w, h],
				format,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
		const a = target();
		const b = target();
		// The wide blur at a quarter of the view's size: its input is the narrow
		// blur, with nothing fine left to lose, and a quarter of the pixels at
		// half the taps cost an eighth. At an iPad's Native it was 27 reads a
		// half-size pixel each way, most of what Neon's glow cost a frame.
		const qw = Math.max(1, Math.round(w / 2));
		const qh = Math.max(1, Math.round(h / 2));
		const quarter = () =>
			d.createTexture({
				size: [qw, qh],
				format,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
		const c = quarter();
		const spare = quarter();
		this.shapeSpread = -1;
		const group = (tex: GPUTexture, params: GPUBuffer) =>
			d.createBindGroup({
				layout: this.postLayout,
				entries: [
					{ binding: 0, resource: viewOf(tex) },
					{ binding: 1, resource: this.sampler },
					{ binding: 2, resource: { buffer: params } },
				],
			});
		// The source averaged down into A, A across into B, and B down into A,
		// which is added over the frame.
		// The source down to a; blurred narrow across into b and down into a;
		// then a blurred on across into the quarter-size spare and down into c,
		// the wide blur.
		const groups = [
			group(this.glowFull!, this.postParams[0]),
			group(a, this.postParams[0]),
			group(b, this.postParams[1]),
			group(a, this.postParams[5]),
			group(spare, this.postParams[6]),
		];
		this.glow = { a, b, c, d: spare, qw, qh, groups, w, h, format };
		this.glowUnwritten = true;
	}

	/**
	 * Whether the glow's blur targets were made since a frame last began: a
	 * frame can read them (the composite's group names them) before anything
	 * has drawn into them, as when a DepthOfFieldEffect composites with no
	 * Neon in view. See clearNewGlow.
	 */
	private glowUnwritten = false;

	/**
	 * The glow's blur targets cleared once, at the start of the first frame
	 * after they are made, in that frame's own encoder: none is read before it
	 * is written, so the device never has to fill one in behind the frame.
	 */
	private clearNewGlow(encoder: GPUCommandEncoder): void {
		const glow = this.glow;
		if (!this.glowUnwritten || !glow) return;
		this.glowUnwritten = false;
		for (const target of [glow.a, glow.b, glow.c, glow.d]) {
			encoder
				.beginRenderPass({
					colorAttachments: [
						{ view: viewOf(target), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
					],
				})
				.end();
		}
	}

	/** Whether the glow's blur is to be in the compact format: hdr32Test on, where the device can. */
	private hdr32On(): boolean {
		return this.hdr32Ok && featureOn(this.render.features, "hdr32Test");
	}

	/**
	 * The glow's blur targets' format: the compact one (hdrTargetFormat) only
	 * once its pipelines are built, so no frame blurs into targets it has no
	 * pipeline for; till then, and with the switch off, rgba16float.
	 */
	private glowFormat(): GPUTextureFormat {
		return hdrTargetFormat(this.hdr32On() && !!this.down32 && !!this.blur32);
	}

	/**
	 * The glow's targets made again where the switch (or its pipelines being
	 * built) changed their format; the compact pipelines asked for the first
	 * time it is on. Both formats' pipelines are kept, so flipping it back
	 * and forth (an A/B) remakes only the targets.
	 */
	private syncGlowFormat(): void {
		// Its pipelines may finish building after the view is given back.
		if (this.destroyed) return;
		if (this.hdr32On()) this.wantPipelines("glowDown32", "glowBlur32");
		if (this.glowFull && this.glow && this.glow.format !== this.glowFormat()) {
			this.makeGlowBlur();
			this.onRedraw?.();
		}
	}

	/**
	 * The place drawn in the light it gives off, under the see-through parts
	 * and the Decals and Textures that cover it, in the frame's own targets
	 * before the frame is; then averaged down to half and blurred both ways.
	 */
	private drawGlow(encoder: GPUCommandEncoder): void {
		this.redrawn.glowSources++;
		this.glowBlurred = false;
		const glow = this.glow;
		const pipes = this.glowNow;
		if (!glow || !this.glowFull || !this.glowDepth || !pipes) return;
		const down = this.glowDepthGroup();
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp("post"),
			// Straight into its own target: one sample a pixel, never the frame's multisampled one.
			colorAttachments: [
				{
					view: viewOf(this.glowFull),
					storeOp: "store",
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
				},
			],
			depthStencilAttachment: {
				view: viewOf(this.glowDepth),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "discard",
			},
		});
		// Inside the glow's source rectangle alone: none glows past it, and on
		// the lean path the depth copied below is a pass over every pixel.
		const r = this.glowSpanNow?.source;
		if (r) pass.setScissorRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
		// Copied, not the place's own attached read-only with the parts tested
		// against it as drawGlowFirst's are: canary.222 did that, and on an
		// iPad's Safari every frame on the lean depth path (turning, and at
		// rest) lost the glow, though Dawn drew it (3 Dec 2026).
		// The place's depth as its pass left it, Glass and the images in it:
		// what hides a glowing part hides its glow. This pass drew every solid
		// part again before, only to find what hid the few that glow, which
		// doubled an iPad Pro's draws whenever Neon glowed (1 Dec 2026).
		if (down && this.glowDepthPipe) {
			pass.setPipeline(this.glowDepthPipe);
			pass.setBindGroup(0, down);
			pass.draw(3);
			pass.setBindGroup(0, this.bind);
			pass.setPipeline(pipes.solid);
			this.solids(pass, this.glowDraws, true);
			this.drawLavaGlow(pass, "glowSolid");
			this.drawGlowGlass(pass, true);
			if (this.clear.length > 0) {
				pass.setPipeline(pipes.seen);
				this.solids(pass, this.clear);
			}
			this.veilImages(pass);
		}
		pass.end();
	}

	/**
	 * See-through Glass over what glows behind it; `own`, into the glow's own
	 * depth, for the see-through parts after it to be hidden by. The pipeline is
	 * built the first time a place has both, and until then none is dimmed.
	 */
	private drawGlowGlass(pass: GPURenderPassEncoder, own: boolean): void {
		if (this.glass.length === 0 || !passesOf(this.render.features).seeThrough) return;
		this.wantPipelines(own ? "glowGlass" : "glowGlassOn");
		const pipe = own ? this.glowGlass : this.glowGlassOn;
		if (!pipe) return;
		pass.setPipeline(pipe);
		this.solids(pass, this.glass);
	}

	/**
	 * The glow's source pipelines this frame draws with (glowPipesFor), null
	 * where none is built yet and the frame lays no glow.
	 */
	private glowNow: GlowPipes | null = null;

	/**
	 * The glow's source pipelines for these switches, or what draws while they
	 * compile (passFor); null while there is none, and the frame has no glow.
	 * `exact` only when all are the switches' own: a source drawn with others
	 * is not held for the still frames after (glowHeld).
	 */
	private glowPipesFor(bits: number): GlowPipes | null {
		const solid = this.passFor("glowSolid", bits);
		const seen = this.passFor("glowSeen", bits);
		const onDepth = this.passDescs.glowOnDepth ? this.passFor("glowOnDepth", bits) : null;
		if (!solid || !seen) return null;
		const kinds: PassKind[] = onDepth
			? ["glowSolid", "glowSeen", "glowOnDepth"]
			: ["glowSolid", "glowSeen"];
		const exact = kinds.every((k) => !!this.passBuilt.get(passKey(k, bits)));
		return { solid, seen, onDepth, exact };
	}

	/**
	 * The full depth path's first draw, the solid parts' depth, in a pass of
	 * its own with the glow's source: what glows drawn over that depth, which
	 * holds the solid parts alone, as the glow wants it. The place's pass then
	 * takes the depth up and draws everything in one go. Without it, the glow
	 * copied the depth from the place's pass, which had to stop before the
	 * images and Glass and start again, storing and reloading the whole frame
	 * and its depth: about 120 MB a frame at an iPad Pro's 2732x1876 (1 Dec
	 * 2026). One sample a pixel: the glow's target and the depth must agree.
	 */
	private drawGlowFirst(encoder: GPUCommandEncoder): void {
		const glow = this.glow;
		const pipes = this.glowNow;
		if (!glow || !this.glowFull || !this.depth || !pipes?.onDepth) return;
		this.redrawn.glowSources++;
		this.glowBlurred = false;
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp("post"),
			colorAttachments: [
				{
					view: viewOf(this.glowFull),
					storeOp: "store",
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
				},
			],
			depthStencilAttachment: {
				view: viewOf(this.depth),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setBindGroup(0, this.bind);
		// The solid parts' depth: its colour target is the glow's, left as cleared.
		pass.setPipeline(this.solidDepth);
		this.solids(pass);
		this.drawFades(pass, null, true);
		pass.setPipeline(pipes.onDepth);
		this.solids(pass, this.glowDraws, true);
		this.drawLavaGlow(pass, "glowOnDepth");
		this.drawGlowGlass(pass, false);
		if (this.clear.length > 0) {
			pass.setPipeline(pipes.seen);
			this.solids(pass, this.clear);
		}
		this.veilImages(pass);
		pass.end();
	}

	/**
	 * A pass's colour going to `target` with its samples kept, to be taken up
	 * by another pass: resolved only by that one (see `into`).
	 */
	private kept(target: GPUTextureView): { view: GPUTextureView; storeOp: GPUStoreOp } {
		return this.samples > 1
			? { view: viewOf(this.msaa!), storeOp: "store" }
			: { view: target, storeOp: "store" };
	}

	/**
	 * The place's pass ended once its solid parts are in, the glow's source
	 * drawn against their depth then, and the pass taken up again where it
	 * was, into the frame, for the images and the see-through parts.
	 */
	private glowBeforeCovers(
		encoder: GPUCommandEncoder,
		pass: GPURenderPassEncoder,
		depthAfter: boolean,
		target: GPUTextureView,
		fast: boolean,
		/** Its samples kept at its end, for a pass taken up again after it (mistOver). */
		keep = false,
	): { pass: GPURenderPassEncoder; encoder: GPUCommandEncoder } {
		pass.end();
		// Each its own stage, the place's before and after it (cut submits
		// only while profiling): on the lean path the glow was timed as part
		// of the place's, and Glow's 1.9 ms on an A12X could not be told
		// apart into source and blur (5 Dec 2026).
		let at = this.cut(encoder, "place");
		this.drawGlow(at);
		at = this.cut(at, "glowSources");
		// Moving: blurred here, for the pass taken up again to blend at its end.
		if (fast) {
			this.blurGlow(at);
			at = this.cut(at, "glowBlur");
		}
		const next = at.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [
				{ ...this.into(target), loadOp: "load", ...(keep ? { storeOp: "store" as const } : {}) },
			],
			depthStencilAttachment: {
				view: viewOf(this.depth!),
				depthLoadOp: "load",
				depthStoreOp: depthAfter ? "store" : "discard",
			},
		});
		next.setBindGroup(0, this.bind);
		return { pass: next, encoder: at };
	}

	/** Copies the place's depth into the glow's, a hair farther: see GLOW_DEPTH_BACK. */
	private glowDepthPipe: GPURenderPipeline | null = null;
	private glowDepthLayout: GPUBindGroupLayout | null = null;
	private glowDepthParams: GPUBuffer | null = null;
	/** The bind group reading the place's depth, made again with it. */
	private glowDepthBound: { depth: GPUTexture; group: GPUBindGroup } | null = null;

	/** The place's depth for the glow's pass to copy, and its size against the glow's. */
	private glowDepthGroup(): GPUBindGroup | null {
		const depth = this.depth;
		const glow = this.glowFull;
		if (!depth || !glow || !this.glowDepthLayout || !this.glowDepthParams) return null;
		this.device.queue.writeBuffer(
			this.glowDepthParams,
			0,
			new Float32Array([
				depth.width / glow.width,
				depth.height / glow.height,
				GLOW_DEPTH_BACK,
				this.samples > 1 ? 1 : 0,
			]),
		);
		if (this.glowDepthBound?.depth !== depth)
			this.glowDepthBound = {
				depth,
				group: this.device.createBindGroup({
					layout: this.glowDepthLayout,
					entries: [
						{ binding: 0, resource: depth.createView() },
						{ binding: 1, resource: { buffer: this.glowDepthParams } },
					],
				}),
			};
		return this.glowDepthBound.group;
	}

	/**
	 * The glow's source made small, then blurred: narrow across and down,
	 * then on to the wide. Together, as the profile's Glow blur stage.
	 */
	private blurGlow(encoder: GPUCommandEncoder): void {
		const glow = this.glow;
		if (!glow) return;
		// The targets' own format's pipelines: the compact ones exist before any
		// target is made in it (glowFormat).
		const compact = glow.format !== "rgba16float";
		const down = compact && this.down32 ? this.down32 : this.down;
		const blur = compact && this.blur32 ? this.blur32 : this.blur;
		const steps: [GPURenderPipeline, number, GPUTexture, boolean][] = [];
		steps.push([down, 0, glow.a, false]);
		steps.push([blur, 1, glow.b, false], [blur, 2, glow.a, false]);
		steps.push([blur, 3, glow.d, false], [blur, 4, glow.c, false]);
		this.glowSteps(encoder, steps);
		this.glowBlurred = true;
	}

	private glowSteps(
		encoder: GPUCommandEncoder,
		steps: readonly (readonly [GPURenderPipeline, number, GPUTexture, boolean])[],
	): void {
		const glow = this.glow;
		if (!glow) return;
		for (const [pipeline, from, into, add] of steps) {
			const step = encoder.beginRenderPass({
				timestampWrites: this.stamp("post"),
				colorAttachments: [
					{
						view: viewOf(into),
						loadOp: add ? "load" : "clear",
						storeOp: "store",
						clearValue: { r: 0, g: 0, b: 0, a: 1 },
					},
				],
			});
			// Inside the glow's rectangle, in this target's texels. Each target is
			// cleared whole first, so what the blur reads past the edge is black,
			// as the glow is there: nothing stale from an earlier rectangle.
			const r = this.glowSpanNow?.reach;
			if (r) {
				const t = rectIn(r, this.width, this.height, into.width, into.height);
				step.setScissorRect(t.x0, t.y0, t.x1 - t.x0, t.y1 - t.y0);
			}
			step.setPipeline(pipeline);
			step.setBindGroup(0, glow.groups[from]);
			step.draw(3);
			step.end();
		}
	}

	/**
	 * The depth of field's pipelines, built as the glow's depth copy is: one
	 * that does not build leaves the depth of field out, said among the GPU's
	 * errors, rather than voiding every frame.
	 */
	private makeDofPipelines(half: GPUColorTargetState): void {
		const d = this.device;
		const multi = this.samples > 1;
		const frag = STAGE.FRAGMENT;
		this.dofDownLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: frag, texture: { sampleType: "unfilterable-float" } },
				{ binding: 1, visibility: frag, texture: { sampleType: "depth", multisampled: multi } },
				{ binding: 2, visibility: frag, buffer: {} },
			],
		});
		this.dofBlurLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: frag, texture: {} },
				{ binding: 2, visibility: frag, buffer: {} },
			],
		});
		this.dofParams = d.createBuffer({ size: 48, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		const off = d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		this.dofOnParams = d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		d.queue.writeBuffer(this.dofOnParams, 0, new Float32Array([1, 0, 0, 0]));
		const texel = d.createTexture({
			size: [1, 1],
			format: "rgba16float",
			usage: TEXTURE.TEXTURE_BINDING,
		});
		const share = d.createTexture({
			size: [1, 1],
			format: "rgba8unorm",
			usage: TEXTURE.TEXTURE_BINDING,
		});
		this.dofOff = d.createBindGroup({
			layout: this.dofCompositeLayout,
			entries: [
				{ binding: 0, resource: viewOf(texel) },
				{ binding: 1, resource: { buffer: off } },
				{ binding: 2, resource: viewOf(share) },
			],
		});
		const module = d.createShaderModule({ code: dofWgsl(multi) });
		const build = (
			layout: GPUBindGroupLayout,
			entryPoint: string,
			targets: GPUColorTargetState[],
			done: (p: GPURenderPipeline) => void,
		) =>
			this.compiling.push(
				d
					.createRenderPipelineAsync({
						layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
						vertex: { module, entryPoint: "vsWhole" },
						fragment: { module, entryPoint, targets },
						primitive: { topology: "triangle-list" },
					})
					.then(done, (err) =>
						this.noteGpuError(`The depth of field's ${entryPoint} did not build: ${String(err)}`),
					),
			);
		build(this.dofDownLayout, "fsDofDown", [half, { format: "rgba8unorm" }], (p) => {
			this.dofDown = p;
		});
		build(this.dofBlurLayout, "fsDofBlur", [half], (p) => {
			this.dofBlur = p;
		});
	}

	/**
	 * The depth of field's test switches as they stand for a frame: on in the
	 * Rendering panel, and not turned off for the session by their guard
	 * (dropDofTests). `slight` only once its pipelines are built: gathered
	 * and composited as ever till then.
	 */
	private dofTests(): { depth: boolean; slight: boolean; over: boolean } {
		const f = this.render.features;
		const slight = featureOn(f, "dofSlightTest") && !this.dofTestOff.slight;
		const over = featureOn(f, "dofOverTest") && !this.dofTestOff.over;
		if (slight || over) this.askDofTests(slight, over);
		return {
			depth: featureOn(f, "dofDepthTest"),
			slight: slight && !!this.dofQuarter && !!this.dofComposite,
			over,
		};
	}

	/**
	 * The composite with Retro laid in (colorGrading.ts's withRetroWgsl), its
	 * module and pipeline made the first time a place has Retro on; drawn
	 * with POST's own composite until it is built.
	 */
	private askRetro(): void {
		if (!this.deferred.has("retroComposite")) {
			const module = this.device.createShaderModule({ code: withRetroWgsl(POST) });
			this.deferPipeline("retroComposite", (p) => (this.retroComposite = p), {
				layout: this.device.createPipelineLayout({
					bindGroupLayouts: [this.compositeLayout, this.dofCompositeLayout],
				}),
				vertex: { module, entryPoint: "vsFull" },
				fragment: { module, entryPoint: "fsComposite", targets: [{ format: this.format }] },
				primitive: { topology: "triangle-list" },
				depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
				multisample: { count: this.samples },
			});
		}
		this.wantPipelines("retroComposite");
	}

	/**
	 * The test switches' modules, buffers and pipelines, made the first time
	 * each is on: nothing of them exists in a view that never turns one on.
	 */
	private askDofTests(slight: boolean, over: boolean): void {
		const d = this.device;
		const post = () => {
			this.dofTestPost ??= d.createShaderModule({ code: postDofTestsWgsl() });
			return this.dofTestPost;
		};
		const laid = () =>
			d.createPipelineLayout({ bindGroupLayouts: [this.compositeLayout, this.dofCompositeLayout] });
		// Under the selection and the handles, in their pass, as the composite is.
		const under = {
			primitive: { topology: "triangle-list" as const },
			depthStencil: {
				format: "depth32float" as const,
				depthWriteEnabled: false,
				depthCompare: "always" as const,
			},
			multisample: { count: this.samples },
		};
		if (slight && !this.deferred.has("dofQuarter")) {
			const uniform = (values: number[]) => {
				const buffer = d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
				d.queue.writeBuffer(buffer, 0, new Float32Array(values));
				return buffer;
			};
			// dofOn: laid, not gathered, and the quarter-size frame or the half-size one.
			this.dofSlightParams = { quarter: uniform([1, 1, 1, 0]), half: uniform([1, 1, 0, 0]) };
			const module = d.createShaderModule({ code: DOF_QUARTER_WGSL });
			this.deferPipeline("dofQuarter", (p) => (this.dofQuarter = p), {
				layout: d.createPipelineLayout({ bindGroupLayouts: [this.dofBlurLayout] }),
				vertex: { module, entryPoint: "vsWhole" },
				fragment: { module, entryPoint: "fsDofQuarter", targets: [{ format: "rgba16float" }] },
				primitive: { topology: "triangle-list" },
			});
			this.deferPipeline("dofComposite", (p) => (this.dofComposite = p), {
				layout: laid(),
				vertex: { module: post(), entryPoint: "vsFull" },
				fragment: {
					module: post(),
					entryPoint: "fsComposite",
					targets: [{ format: this.format }],
				},
				...under,
			});
		}
		// The depth of field blended over the place, by each pixel's share, its
		// alpha left as it was: see fsDofOver.
		if (over && !this.deferred.has("dofOver"))
			this.deferPipeline("dofOver", (p) => (this.dofOver = p), {
				layout: laid(),
				vertex: { module: post(), entryPoint: "vsFull" },
				fragment: {
					module: post(),
					entryPoint: "fsDofOver",
					targets: [
						{
							format: this.format,
							blend: {
								color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "zero", dstFactor: "one" },
							},
						},
					],
				},
				...under,
			});
		if (slight) this.wantPipelines("dofQuarter", "dofComposite");
		if (over) this.wantPipelines("dofOver");
	}

	/** The quarter-size frame and the groups for a blur not gathered, made for `t` the first time a frame takes one. */
	private dofSlightTargets(
		t: WebGpuView["dofKept"][number],
	): NonNullable<WebGpuView["dofKept"][number]["slight"]> | null {
		if (t.slight) return t.slight;
		const params = this.dofSlightParams;
		if (!params) return null;
		const d = this.device;
		const [small, parts] = t.textures;
		const quarter = d.createTexture({
			size: [Math.ceil(small.width / 2), Math.ceil(small.height / 2)],
			format: "rgba16float",
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		// Given back with the rest (dropDof, dofTargetsNow).
		t.textures.push(quarter);
		const group = (blurred: GPUTexture, buffer: GPUBuffer) =>
			d.createBindGroup({
				layout: this.dofCompositeLayout,
				entries: [
					{ binding: 0, resource: viewOf(blurred) },
					{ binding: 1, resource: { buffer } },
					{ binding: 2, resource: viewOf(parts) },
				],
			});
		t.slight = {
			quarter,
			compositeQuarter: group(quarter, params.quarter),
			compositeHalf: group(small, params.half),
		};
		return t.slight;
	}

	/** The depth of field's targets made for `frame`, given back with it. */
	private dropDof(frame: GPUTexture | undefined): void {
		if (!frame) return;
		this.dofKept = this.dofKept.filter((k) => {
			if (k.frame !== frame) return true;
			for (const t of k.textures) t.destroy();
			return false;
		});
	}

	/**
	 * Every size's depth of field targets given back, once the place has no
	 * DepthOfFieldEffect drawing, rather than kept till the next resize: at
	 * 2732 x 1876 about 27 MiB a size, the quarter-size frame included, and
	 * two sizes may be kept.
	 */
	private dropAllDof(): void {
		for (const k of this.dofKept) for (const t of k.textures) t.destroy();
		this.dofKept = [];
		this.dofGroup = null;
	}

	/** The depth of field's targets for the frame and depth as they are now: see dofKept. */
	private dofTargetsNow(): WebGpuView["dofKept"][number] | null {
		const frame = this.frame;
		const depth = this.depth;
		if (!frame || !depth) return null;
		const kept = this.dofKept;
		const at = kept.findIndex((k) => k.frame === frame && k.depth === depth);
		if (at >= 0) {
			const [found] = kept.splice(at, 1);
			kept.push(found);
			return found;
		}
		while (kept.length >= 2) for (const t of kept.shift()?.textures ?? []) t.destroy();
		const d = this.device;
		const size = [Math.ceil(frame.width / 2), Math.ceil(frame.height / 2)];
		const usage = TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING;
		const small = d.createTexture({ size, format: "rgba16float", usage });
		const parts = d.createTexture({ size, format: "rgba8unorm", usage });
		const blurred = d.createTexture({ size, format: "rgba16float", usage });
		const made = {
			frame,
			depth,
			textures: [small, parts, blurred],
			down: d.createBindGroup({
				layout: this.dofDownLayout,
				entries: [
					{ binding: 0, resource: viewOf(frame) },
					{ binding: 1, resource: depth.createView() },
					{ binding: 2, resource: { buffer: this.dofParams } },
				],
			}),
			blur: d.createBindGroup({
				layout: this.dofBlurLayout,
				entries: [
					{ binding: 0, resource: viewOf(small) },
					{ binding: 2, resource: { buffer: this.dofParams } },
				],
			}),
			composite: d.createBindGroup({
				layout: this.dofCompositeLayout,
				entries: [
					{ binding: 0, resource: viewOf(blurred) },
					{ binding: 1, resource: { buffer: this.dofOnParams } },
					{ binding: 2, resource: viewOf(parts) },
				],
			}),
		};
		kept.push(made);
		return made;
	}

	/**
	 * A DepthOfFieldEffect: the frame made half size with each pixel's blur
	 * from its depth, then blurred by it, for the composite to lay over the
	 * frame; a slight one with no gather, the half-size frame laid as it is
	 * or made a quarter of the size (view.ts's dofBlock and dofQuarter).
	 * False where its pipelines or targets are not there yet.
	 */
	private blurByDepth(
		encoder: GPUCommandEncoder,
		camera: Camera,
		slight: boolean,
		canvas: GPUTextureView | null = null,
	): boolean {
		const t = this.dofTargetsNow();
		if (!t || !this.dofDown || !this.dofBlur) return false;
		// Read from the canvas, where the place was drawn straight into it
		// (dofOver in draw): its texture is a new one each frame.
		const down = canvas
			? this.device.createBindGroup({
					layout: this.dofDownLayout,
					entries: [
						{ binding: 0, resource: canvas },
						{ binding: 1, resource: viewOf(t.depth) },
						{ binding: 2, resource: { buffer: this.dofParams } },
					],
				})
			: t.down;
		const [small, parts, blurred] = t.textures;
		// Not gathered only with the quarter-size frame's targets and pipeline there.
		const less = slight && this.dofQuarter ? this.dofSlightTargets(t) : null;
		const block = dofBlock(
			this.lighting?.post,
			camera.near,
			camera.far,
			this.width,
			this.height,
			!!less,
		);
		this.device.queue.writeBuffer(this.dofParams, 0, block);
		const how = less ? block[10] : DOF_GATHERED;
		// What the frame's guard watches: see watchDofTests.
		if (how !== DOF_GATHERED) this.dofTestNow |= DOF_TEST.slight;
		if (canvas) this.dofTestNow |= DOF_TEST.over;
		const steps: [GPURenderPipeline, GPUBindGroup, GPUTexture[]][] = [
			[this.dofDown, down, [small, parts]],
		];
		if (less && how === DOF_QUARTERED && this.dofQuarter)
			steps.push([this.dofQuarter, t.blur, [less.quarter]]);
		else if (how === DOF_GATHERED) steps.push([this.dofBlur, t.blur, [blurred]]);
		for (const [pipeline, group, into] of steps) {
			const step = encoder.beginRenderPass({
				timestampWrites: this.stamp("post"),
				colorAttachments: into.map((target) => ({
					view: viewOf(target),
					loadOp: "clear" as const,
					storeOp: "store" as const,
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
				})),
			});
			step.setPipeline(pipeline);
			step.setBindGroup(0, group);
			step.draw(3);
			step.end();
		}
		this.redrawn.depthOfField++;
		if (how === DOF_GATHERED) this.redrawn.depthOfFieldGathered++;
		this.dofGroup =
			less && how === DOF_HALF
				? less.compositeHalf
				: less && how === DOF_QUARTERED
					? less.compositeQuarter
					: t.composite;
		return true;
	}

	/** The moving frame's glow blended over the place, inside its rectangle alone: see fsGlowAdd. */
	private addGlow(pass: GPURenderPassEncoder, span: GlowSpan | null): void {
		if (!this.glowAdd || !this.compositeGroup) return;
		const r = span?.reach;
		if (r) pass.setScissorRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
		pass.setPipeline(this.glowAdd);
		pass.setBindGroup(0, this.compositeGroup);
		pass.draw(3);
		pass.setBindGroup(0, this.bind);
		pass.setScissorRect(0, 0, this.width, this.height);
	}

	/** A BlurEffect: the frame blurred across into its spare, and back down into itself. */
	private blurTheFrame(encoder: GPUCommandEncoder): void {
		const size = this.lighting?.post.blur ?? 0;
		if (size <= 0 || !this.frame) return;
		const across = this.frameAcrossNow(this.frame);
		const sigma = blurSigma(size, this.height);
		const q = this.device.queue;
		q.writeBuffer(this.postParams[3], 0, new Float32Array([1 / this.width, 0, 0, sigma]));
		q.writeBuffer(this.postParams[4], 0, new Float32Array([0, 1 / this.height, 0, sigma]));
		for (const [from, into] of [
			[0, across],
			[1, this.frame],
		] as const) {
			const step = encoder.beginRenderPass({
				timestampWrites: this.stamp("post"),
				colorAttachments: [
					{
						view: viewOf(into),
						loadOp: "clear",
						storeOp: "store",
						clearValue: { r: 0, g: 0, b: 0, a: 1 },
					},
				],
			});
			step.setPipeline(this.blurFrame);
			step.setBindGroup(0, this.frameBlurGroups[from]);
			step.draw(3);
			step.end();
		}
	}

	/**
	 * The frame's spare for a BlurEffect, and the blur's groups reading the
	 * frame and it: made the first time the frame at this size is blurred,
	 * not with every size, as only a BlurEffect draws into it (about 19.6 MiB
	 * at 2732 x 1876, bgra8unorm). Given back with the size, or once no
	 * BlurEffect is left (dropFrameAcross).
	 */
	private frameAcrossNow(frame: GPUTexture): GPUTexture {
		if (this.frameAcross && this.frameBlurGroups.length === 2) return this.frameAcross;
		this.frameAcross?.destroy();
		const d = this.device;
		const across = d.createTexture({
			size: [frame.width, frame.height],
			format: this.format,
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		const blurGroup = (tex: GPUTexture, params: GPUBuffer) =>
			d.createBindGroup({
				layout: this.postLayout,
				entries: [
					{ binding: 0, resource: viewOf(tex) },
					{ binding: 1, resource: this.sampler },
					{ binding: 2, resource: { buffer: params } },
				],
			});
		this.frameAcross = across;
		this.frameBlurGroups = [
			blurGroup(frame, this.postParams[3]),
			blurGroup(across, this.postParams[4]),
		];
		return across;
	}

	/** A BlurEffect's spare given back, this size's and any kept aside: none is left to blur the frame. */
	private dropFrameAcross(): void {
		this.frameAcross?.destroy();
		this.frameAcross = undefined;
		this.frameBlurGroups = [];
		const aside = this.aside;
		if (aside?.frameAcross) {
			aside.frameAcross.destroy();
			aside.frameAcross = undefined;
			aside.frameBlurGroups = [];
		}
	}

	setSelection(boxes: Float32Array, parts?: ReadonlySet<number>, picked = boxes): void {
		this.marks.setBoxes(boxes);
		this.selectionBoxes = picked.length >= SCENE_STRIDE ? picked : null;
		this.pickedIds = parts && parts.size > 0 ? parts : null;
	}

	// -- PainterlyEffect, Roswaal's own: see painterly.ts ----------------------------

	/**
	 * A PainterlyEffect's passes for the view's samples: built away from the
	 * frame the first time one is asked for (paintReady), and given back
	 * once none is.
	 */
	private paint: { passes: PainterlyPasses; samples: number } | null = null;
	/** Their build, settled once built or failed: see pipelinesReady. */
	private paintPending: Promise<void> | null = null;
	/** What the passes were built with, kept once the effect is gone, so one added again compiles nothing. */
	private paintKept: { samples: number; built: PainterlyBuilt } | null = null;
	/**
	 * What of a PainterlyEffect is the drawn size's: the frame its steps
	 * read (the composite's, drawn into it and not the screen) and the steps'
	 * own targets. Kept aside with the size's other targets (sizedNow).
	 */
	private paintSized: {
		frame: GPUTexture;
		targets: PainterlyTargets;
		/** When they were last painted, by paintClock: their strokes are kept by the time since. */
		at: number | null;
	} | null = null;
	/** The sun's maps as one view of them all, for the texture it is of. */
	private paintSun: { of: GPUTexture; view: GPUTextureView } | null = null;

	/**
	 * Whether a PainterlyEffect is asked for: the place has one (and litFor
	 * left it in), the level draws it, the view is the picture itself, and
	 * no SketchbookEffect's page is asked for, which is drawn in its place.
	 */
	private paintWanted(postOn: boolean): boolean {
		return (
			painterlyDrawn(this.lighting?.post, postOn, !!this.quality.painterly) &&
			this.render.mode === "lit" &&
			!this.ortho &&
			!this.sketchWanted(postOn)
		);
	}

	/** The effect's passes for the view's samples; null while they build, when the frame is the one drawn without it. */
	private paintReady(): NonNullable<WebGpuView["paint"]> | null {
		const was = this.paint;
		if (was && was.samples === this.samples) return was;
		const samples = this.samples;
		const again = this.paintKept;
		if (again && again.samples === samples && !this.destroyed) {
			was?.passes.destroy();
			const passes = new PainterlyPasses(this.device, again.built);
			passes.onMade = () => this.onRedraw?.();
			this.paint = { passes, samples };
			return this.paint;
		}
		const key = `PainterlyEffect's pipelines (${samples} samples)`;
		if (this.building.has(key)) return null;
		const made = PainterlyPasses.build(
			this.device,
			this.format,
			samples,
			{ samples, depth: "depth32float" },
			this.quality.painterly?.samples ?? 4,
		);
		this.buildLater(
			key,
			() => made,
			(passes) => {
				if (this.samples !== samples || this.destroyed) {
					passes.destroy();
					return;
				}
				this.paint?.passes.destroy();
				passes.onMade = () => this.onRedraw?.();
				this.paint = { passes, samples };
			},
		);
		this.paintPending = made.then(
			() => undefined,
			() => undefined,
		);
		return null;
	}

	/** The drawn size's frame and targets for the effect, made when one is first drawn at it or the level's caps are others. */
	private paintSizedNow(): NonNullable<WebGpuView["paintSized"]> {
		const was = this.paintSized;
		const caps = this.quality.painterly ?? { strokes: 20_000, layers: 2, samples: 4, scale: 1 };
		if (was && painterlyTargetsFit(was.targets, this.width, this.height, caps)) {
			was.targets.caps = caps;
			return was;
		}
		this.dropPaintSized(was);
		this.paintSized = {
			frame: this.device.createTexture({
				size: [this.width, this.height],
				format: this.format,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
				label: memoryLabel("frame", "the frame a PainterlyEffect reads"),
			}),
			targets: painterlyTargets(this.device, this.width, this.height, caps),
			at: null,
		};
		return this.paintSized;
	}

	/** A size's frame and targets for the effect given back: the drawn size's, unless told another's. */
	private dropPaintSized(sized = this.paintSized): void {
		if (sized) {
			sized.frame.destroy();
			destroyPainterlyTargets(sized.targets);
		}
		if (sized === this.paintSized) this.paintSized = null;
	}

	/** Everything of the effect given back, this size's and any kept aside: none is drawn. */
	private dropPaint(): void {
		const was = this.paint;
		if (was) this.paintKept = { samples: was.samples, built: was.passes.reusable() };
		was?.passes.destroy();
		this.paint = null;
		this.dropPaintSized();
		const aside = this.aside;
		if (aside?.paint) {
			this.dropPaintSized(aside.paint);
			aside.paint = null;
		}
		this.paintSun = null;
	}

	// -- SketchbookEffect, Roswaal's own: see sketchbook.ts --------------------------

	/**
	 * A SketchbookEffect's passes, and the pipeline its selection is drawn
	 * with, for the view's samples: built away from the frame the first time
	 * one is asked for (sketchReady), and given back once none is.
	 */
	private sketch: {
		passes: SketchbookPasses;
		kept: GPURenderPipeline;
		/** As `kept`, each part's slot drawn and not a mask of whole and none: see drawSlots. */
		slots: GPURenderPipeline;
		keptLayout: GPUBindGroupLayout;
		samples: number;
	} | null = null;
	/** Their build, settled once built or failed: see pipelinesReady. */
	private sketchPending: Promise<void> | null = null;
	/**
	 * What the passes were built with, kept once the effect is gone (dropSketch):
	 * its pipelines and its first paper, so a SketchbookEffect added again,
	 * or its level come back, compiles nothing. Each add built its ten
	 * pipelines (eleven with the extended page) and eight shaders again
	 * (Dec 2026). Only its textures and buffers are given back.
	 */
	private sketchKept: {
		samples: number;
		built: NonNullable<ReturnType<SketchbookPasses["reusable"]>>;
		kept: GPURenderPipeline;
		slots: GPURenderPipeline;
		keptLayout: GPUBindGroupLayout;
	} | null = null;
	/**
	 * What of a SketchbookEffect is the drawn size's: the frame its steps
	 * read (the composite's, drawn into it and not the screen), the steps'
	 * own targets, and the selection's mask, with its samples where the view
	 * has several a pixel. Kept aside with the size's other targets while
	 * the view draws smaller for a fast move (sizedNow), so coming back makes
	 * none of them again.
	 */
	private sketchSized: {
		frame: GPUTexture;
		targets: SketchbookTargets;
		kept: GPUTexture | null;
		keptFlat: GPUTexture | null;
		/** The slots' target, as the selection's mask has its two: see drawSlots. */
		slots?: GPUTexture | null;
		slotsFlat?: GPUTexture | null;
		/** The line controls' strokes and the lines they shape: see drawStrokes. */
		strokes?: StrokeTargets | null;
	} | null = null;
	/**
	 * How far a SketchbookEffect's hand is steadied for the camera moving,
	 * from 0 to 1 (SketchbookFrame.moving): up over a 20th of a second of a
	 * move, and down over a third of one at rest (paintMoving), each frame of
	 * which asks for the next.
	 */
	private sketchMoving = 0;
	/** When the last page was drawn, by paintClock: the lines kept from it are weighed by the time since. */
	private sketchAt: number | null = null;
	/** The clock what is kept from frame to frame is timed by, in ms: a test's own where it sets one. */
	private paintClock = () => performance.now();
	/** The selection's boxes as they were given, for where a SketchbookEffect's focus lines run to. */
	private selectionBoxes: Float32Array | null = null;
	/** The clock a SketchbookEffect's boil steps by, in ms: a test's own where it sets one. */
	private sketchClock = () => performance.now();
	/**
	 * The frame asked for at a boiling page's next step. A page at rest is
	 * drawn once and left; one that boils is another drawing a few times a
	 * second, so it asks for a frame when the next is due and no sooner, and
	 * with no boil asks for none.
	 */
	private sketchTimer: ReturnType<typeof setTimeout> | undefined;
	/** The parts picked, by their rows' ids: see setSelection. Null, none. */
	private pickedIds: ReadonlySet<number> | null = null;
	/**
	 * The picked parts as the selection's mask is drawn from them: each row's
	 * id marked, as a Highlight's are, and the draws that hold any of them.
	 * Made when a SketchbookEffect first keeps the selection, and again when
	 * the selection or the scene's draws are others.
	 */
	private pickedGpu: {
		ids: ReadonlySet<number>;
		rows: GPUBuffer;
		params: GPUBuffer;
		group: GPUBindGroup | null;
		layout: GPUBindGroupLayout | null;
		draws: Draw[] | null;
		lists: Draw[][];
	} | null = null;
	/**
	 * The parts with a slot, as the slots' target is drawn from them: each
	 * row's id marked with its slot, and the draws that hold any. Made when a
	 * SketchbookEffect first has a material's settings or the place a part
	 * it leaves alone, and again when the materials' slots, those parts or
	 * the scene's draws are others.
	 */
	private slotsGpu: {
		/** What they were worked out from: the settings a slot reads, the scene's styles and tagged parts, the draws. */
		key: string;
		styles: PlaceScene["sketchStyles"];
		ignored: readonly number[] | undefined;
		draws: Draw[];
		table: SketchbookSlotTable;
		/** Each part's slot by its row's id; one word of nought where every part is the page's. */
		rows: GPUBuffer;
		params: GPUBuffer;
		group: GPUBindGroup | null;
		layout: GPUBindGroupLayout | null;
		/** The draws that hold a part with a slot, for the slots' target. */
		lists: Draw[][];
		/** The solid draws that hold a part to stroke, each with its runs of them (null, all). */
		stroked: { draw: Draw; runs: number[] | null }[];
		/** Parts drawn as the page for want of a slot, past thirty looks. */
		overParts: number;
		/** Stroked parts, and of their edges how many are one stroke with another's. */
		strokedParts: number;
		joined: number;
		/** The clouds' slots, as cloudInkStyles lists them; null where no cloud has a style. */
		clouds: CloudInkSlots[] | null;
	} | null = null;
	/** The clouds' outlines' pipelines, built away from the frame the first time a page has some to ink. */
	private cloudInk: CloudInk | null = null;
	/** Whether the place as last drawn has the clouds in its sky: a frame held is the one it was. */
	private cloudsLaid = false;
	/** The line controls' strokes, built away from the frame the first time one is asked for. */
	private sketchStrokes: SketchStrokes | null = null;
	/** What of a SketchbookEffect's styles the last page drew by: see RenderStats.sketchStyles. */
	private sketchStyleStats: NonNullable<RenderStats["sketchStyles"]> | null = null;

	/**
	 * Whether a SketchbookEffect is asked for: the place has one (and litFor
	 * left it in), the level draws it, and the view is the picture itself.
	 * `postOn`: the frame's own, off for a debug view or a profile's probe.
	 */
	private sketchWanted(postOn: boolean): boolean {
		return (
			sketchbookDrawn(this.lighting?.post, postOn, this.quality.sketchbook) &&
			this.render.mode === "lit" &&
			!this.ortho
		);
	}

	/**
	 * The effect's passes for the view's samples; null while they build, when
	 * nothing of the effect is drawn and the frame is the one drawn without
	 * it. Built as every pipeline made on first need is (buildLater): made
	 * where they were first wanted, five shaders and the paper held the
	 * frame that asked.
	 */
	private sketchReady(): NonNullable<WebGpuView["sketch"]> | null {
		const was = this.sketch;
		if (was && was.samples === this.samples) return was;
		const samples = this.samples;
		const again = this.sketchKept;
		if (again && again.samples === samples && !this.destroyed) {
			was?.passes.destroy();
			const within = { samples, depth: "depth32float" } as const;
			const passes = new SketchbookPasses(this.device, this.format, samples, within, again.built);
			passes.onMade = () => this.onRedraw?.();
			const { kept, slots, keptLayout } = again;
			this.sketch = { passes, kept, slots, keptLayout, samples };
			return this.sketch;
		}
		const key = `SketchbookEffect's pipelines (${samples} samples)`;
		if (this.building.has(key)) return null;
		const module = this.partModule;
		const buffers = this.partBuffers;
		if (!module || !buffers) return null;
		const d = this.device;
		const keptLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 2, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
				{ binding: 3, visibility: STAGE.VERTEX, buffer: {} },
			],
		});
		const made = Promise.all([
			SketchbookPasses.build(d, this.format, samples, { samples, depth: "depth32float" }),
			// The picked parts' own shapes, where each is the nearest thing drawn: the
			// Highlights' mask's vertices (vsMask), into a mask of whole and none.
			d.createRenderPipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout, keptLayout] }),
				vertex: { module, entryPoint: "vsMask", buffers, constants: { HL_ON_TOP: 0 } },
				fragment: { module, entryPoint: "fsPicked", targets: [{ format: "r8unorm" }] },
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: "greater-equal",
				},
				multisample: { count: samples },
			}),
			// The same shapes, each its slot: what a material's settings and what is left alone are found by.
			d.createRenderPipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout, keptLayout] }),
				vertex: { module, entryPoint: "vsMask", buffers, constants: { HL_ON_TOP: 0 } },
				fragment: { module, entryPoint: "fsSlot", targets: [{ format: "rgba8unorm" }] },
				primitive: { topology: "triangle-list", cullMode: "back" },
				depthStencil: {
					format: "depth32float",
					depthWriteEnabled: false,
					depthCompare: "greater-equal",
				},
				multisample: { count: samples },
			}),
		]);
		this.buildLater(
			key,
			() => made,
			([passes, kept, slots]) => {
				if (this.samples !== samples || this.destroyed) {
					passes.destroy();
					return;
				}
				this.sketch?.passes.destroy();
				// A paper or the bleed texture made after it was asked for: the page again with it.
				passes.onMade = () => this.onRedraw?.();
				this.sketch = { passes, kept, slots, keptLayout, samples };
			},
		);
		this.sketchPending = made.then(
			() => undefined,
			() => undefined,
		);
		return null;
	}

	/** The drawn size's frame and targets for the effect, made when one is first drawn at it. */
	private sketchSizedNow(): NonNullable<WebGpuView["sketchSized"]> {
		const was = this.sketchSized;
		if (was && was.frame.width === this.width && was.frame.height === this.height) return was;
		this.dropSketchSized(was);
		this.sketchSized = {
			frame: this.device.createTexture({
				size: [this.width, this.height],
				format: this.format,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
				label: memoryLabel("frame", "the frame a SketchbookEffect reads"),
			}),
			targets: sketchbookTargets(this.device, this.width, this.height),
			kept: null,
			keptFlat: null,
		};
		return this.sketchSized;
	}

	/** A size's frame and targets for the effect given back: the drawn size's, unless told another's. */
	private dropSketchSized(sized = this.sketchSized): void {
		if (sized) {
			sized.frame.destroy();
			sized.kept?.destroy();
			sized.keptFlat?.destroy();
			sized.slots?.destroy();
			sized.slotsFlat?.destroy();
			sized.strokes?.strokes.destroy();
			sized.strokes?.shaped.destroy();
			destroySketchbookTargets(sized.targets);
		}
		if (sized === this.sketchSized) this.sketchSized = null;
	}

	/** Everything of the effect given back, this size's and any kept aside: none is drawn. */
	private dropSketch(): void {
		const was = this.sketch;
		const built = was?.passes.reusable();
		if (was && built)
			this.sketchKept = {
				samples: was.samples,
				built,
				kept: was.kept,
				slots: was.slots,
				keptLayout: was.keptLayout,
			};
		was?.passes.destroy();
		this.sketch = null;
		this.dropSketchSized();
		const aside = this.aside;
		if (aside?.sketch) {
			this.dropSketchSized(aside.sketch);
			aside.sketch = null;
		}
		this.pickedGpu?.rows.destroy();
		this.pickedGpu?.params.destroy();
		this.pickedGpu = null;
		this.slotsGpu?.rows.destroy();
		this.slotsGpu?.params.destroy();
		this.slotsGpu = null;
		this.sketchStrokes?.destroy();
		this.sketchStrokes = null;
		this.building.delete("SketchbookEffect's strokes");
		this.cloudInk?.destroy();
		this.cloudInk = null;
		this.building.delete("the clouds' outlines");
		this.sketchStyleStats = null;
		this.sketchMoving = 0;
		this.sketchAt = null;
		clearTimeout(this.sketchTimer);
		this.sketchTimer = undefined;
	}

	/**
	 * The selection's mask for a SketchbookEffect that leaves it alone: the picked
	 * parts' own shapes, drawn against the place's depth, so a pixel is kept
	 * where one of them is what the frame shows there. A mesh keeps its own
	 * pixels and not its box's, a Model its parts' and not what else stands
	 * within its bounds, and the floor under either is no part of it. With
	 * several samples a pixel the mask is their share, so its rim is as
	 * smooth as the part's own. Null where nothing picked is a part.
	 */
	private drawKept(
		encoder: GPUCommandEncoder,
		sketch: NonNullable<WebGpuView["sketch"]>,
		sized: NonNullable<WebGpuView["sketchSized"]>,
	): GPUTextureView | null {
		const ids = this.pickedIds;
		if (!ids || !this.depth) return null;
		const d = this.device;
		let gpu = this.pickedGpu;
		if (!gpu || gpu.ids !== ids) {
			gpu?.rows.destroy();
			gpu?.params.destroy();
			let top = 0;
			for (const id of ids) top = Math.max(top, id);
			const rows = new Uint32Array(top + 1);
			for (const id of ids) rows[id] = 1;
			gpu = {
				ids,
				rows: this.make(rows, BUFFER.STORAGE),
				// The Highlights' own block, which their vertices read: nothing in it is asked of.
				params: this.make(new Float32Array(32 * 8 + 4), BUFFER.UNIFORM),
				group: null,
				layout: null,
				draws: null,
				lists: [],
			};
			this.pickedGpu = gpu;
		}
		if (!gpu.group || gpu.layout !== sketch.keptLayout) {
			gpu.layout = sketch.keptLayout;
			gpu.group = d.createBindGroup({
				layout: sketch.keptLayout,
				entries: [
					{ binding: 2, resource: { buffer: gpu.rows } },
					{ binding: 3, resource: { buffer: gpu.params } },
				],
			});
		}
		// Only the draws that hold a picked part: found once for a selection and a scene.
		if (gpu.draws !== this.draws) {
			gpu.draws = this.draws;
			gpu.lists = [this.draws, this.glass, this.clear].map((list) =>
				list.filter((draw) => !!draw.rows && rowsIn(draw.rows.data, draw.rows.count, ids)),
			);
		}
		const size = [this.width, this.height];
		const many = this.samples > 1;
		sized.keptFlat ??= d.createTexture({
			size,
			format: "r8unorm",
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		if (many && sized.kept?.sampleCount !== this.samples) {
			sized.kept?.destroy();
			sized.kept = d.createTexture({
				size,
				format: "r8unorm",
				sampleCount: this.samples,
				usage: TEXTURE.RENDER_ATTACHMENT,
			});
		}
		const flat = viewOf(sized.keptFlat);
		const clearValue = { r: 0, g: 0, b: 0, a: 0 };
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp("post"),
			colorAttachments: [
				many && sized.kept
					? {
							view: viewOf(sized.kept),
							resolveTarget: flat,
							clearValue,
							loadOp: "clear",
							storeOp: "discard",
						}
					: { view: flat, clearValue, loadOp: "clear", storeOp: "store" },
			],
			// The page's pass reads the depth after: kept.
			depthStencilAttachment: {
				view: viewOf(this.depth),
				depthLoadOp: "load",
				depthStoreOp: "store",
			},
		});
		pass.setPipeline(sketch.kept);
		pass.setBindGroup(0, this.bind);
		pass.setBindGroup(1, gpu.group);
		for (const list of gpu.lists) this.solids(pass, list, true);
		pass.end();
		return flat;
	}

	/**
	 * Each part's slot for a SketchbookEffect (sketchbook.ts's
	 * SketchbookSlotTable): its look worked out from its own SketchbookStyle
	 * overrides (the scene's SketchStyles), its material's settings and the
	 * effect's, or kept (Keep, the SketchbookIgnore tag). Worked out again
	 * only when what it reads is another. Null where every part is drawn as
	 * the page and none strokes: nothing of the slots or the strokes is drawn.
	 */
	private sketchSlotsNow(settings: SketchbookSettings): NonNullable<WebGpuView["slotsGpu"]> | null {
		const styles = this.scene?.sketchStyles;
		const ignored = this.scene?.sketchIgnore;
		const cloudStyles = cloudInkStyles(this.lighting?.clouds, WebGpuView.cloudLayers);
		const clouded = cloudStyles.some((style) => style);
		const styled = clouded || !!styles?.sets.length || !!settings.materials?.length;
		// What a slot is worked out from beside the scene's: the settings it reads.
		const key = JSON.stringify([
			settings.materials ?? null,
			settings.lineStyle,
			settings.lineExtent,
			settings.lineFade,
			settings.lineFadeLength,
			settings.lineOvershoot,
			settings.linePressure,
			settings.brushTexture,
			// No lines, no strokes.
			settings.lineWidth > 0 && settings.outlinesTransparency < 1,
			// The page's own that a look holds beside its own: not asked where none has one.
			styled
				? [
						...[settings.intensity, settings.boil, settings.lineDetail],
						...[settings.outlinesTransparency, settings.shadingTransparency],
						...[settings.colorTransparency, settings.aerialPerspective],
						...[settings.hatchBy, settings.lineInk, settings.spotBlacks, settings.spotColor],
						...[settings.palette, settings.duotoneDark, settings.duotoneLight],
						...[settings.paperType, settings.paperColor, settings.shadingStyle === "Oil"],
						...[settings.strokeSize, settings.strokeFlow, settings.impasto],
					]
				: null,
			clouded ? cloudStyles.map((style) => style ?? null) : null,
		]);
		let gpu = this.slotsGpu;
		if (
			gpu &&
			gpu.key === key &&
			gpu.styles === styles &&
			gpu.ignored === ignored &&
			gpu.draws === this.draws
		)
			return gpu.lists.some((l) => l.length > 0) || gpu.stroked.length > 0 || gpu.clouds
				? gpu
				: null;
		gpu?.rows.destroy();
		gpu?.params.destroy();
		this.slotsGpu = null;
		const sets: SketchbookMaterialSettings[] = (styles?.sets ?? []).map((set) =>
			sketchbookStyleOf(set),
		);
		const table = new SketchbookSlotTable(settings, sets);
		// The clouds' slots first, a few at most, their sets after the parts'.
		// A cloud has no material: the last row there could be, which none is.
		const cloudSlots = clouded
			? cloudStyles.map((style) =>
					cloudInkSlots(style, (set) => table.slotFor(sets.push(set) - 1, 255)),
				)
			: null;
		// Lines somewhere: the page's, or those of a look that has them on a page without.
		const lined =
			settings.lineWidth > 0 &&
			[settings, ...sets, ...(settings.materials ?? [])].some(
				(of) => (of.outlinesTransparency ?? 1) < 1,
			);
		const setOf = new Map<number, number>();
		const pairs = styles?.rows ?? [];
		for (let i = 0; i + 1 < pairs.length; i += 2) setOf.set(pairs[i], pairs[i + 1]);
		const tagged = new Set(ignored);
		const plain = setOf.size === 0 && tagged.size === 0 && !settings.materials?.length;
		const marks: number[] = [];
		let top = 0;
		const stroked: { draw: Draw; runs: number[] | null }[] = [];
		const joinParts: JoinPart[] = [];
		let strokedParts = 0;
		let overParts = 0;
		const lists = [this.draws, this.glass, this.clear].map((list, which) =>
			list.filter((draw) => {
				if (!draw.rows) return false;
				const { data, count } = draw.rows;
				// The strokes only for solid parts with edges of their own to stroke:
				// a shape's are worked out the first time one of its parts strokes.
				let strokable: boolean | null = which === 0 && lined ? null : false;
				const strokes = () => (strokable ??= chainsOf(draw.mesh).length > 0);
				if (plain) {
					// Every part the page's: slot 0, stroked wherever the page strokes.
					if (table.pageStrokes && strokes()) {
						stroked.push({ draw, runs: null });
						// Not the rows kept for what may come: they are no parts yet.
						for (let i = 0; i < count; i++) if (!sizeless(data, i * SCENE_STRIDE)) strokedParts++;
					}
					return false;
				}
				const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
				let held = false;
				const runs: number[] = [];
				for (let i = 0; i < count; i++) {
					// A row's id is its 14th word, and its material the low byte of its 15th.
					const at = i * SCENE_STRIDE;
					const id = words[at + 13];
					const set = setOf.get(id) ?? -1;
					const overBefore = table.over;
					const slot = table.slotFor(set, words[at + 14] & 255, tagged.has(id));
					if (table.over > overBefore) overParts++;
					if (table.strokes(slot) && strokes()) {
						const last = runs.length - 2;
						if (last >= 0 && runs[last] + runs[last + 1] === i) runs[last + 1]++;
						else runs.push(i, 1);
						if (!sizeless(data, at)) strokedParts++;
						if (strokedParts <= STROKE_JOIN_PARTS && isInstanceId(id))
							joinParts.push({
								id,
								axes: data.subarray(at, at + 9),
								at: data.subarray(at + 9, at + 12),
								slot,
								chains: chainsOf(draw.mesh),
							});
					}
					// A copy or a shape not made yet is the page's own: it has no place to be told by.
					if (slot === 0 || !isInstanceId(id)) continue;
					marks.push(id, slot);
					top = Math.max(top, id);
					held = true;
				}
				if (runs.length > 0)
					stroked.push({ draw, runs: runs.length === 2 && runs[1] === count ? null : runs });
				return held;
			}),
		);
		// Parts on the page's look that stroke join too: a wall all one look is one stroke an edge.
		if (plain && stroked.length > 0 && strokedParts <= STROKE_JOIN_PARTS)
			for (const { draw, runs } of stroked) {
				const { data } = draw.rows as RowList;
				const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
				const each = runs ?? [0, draw.count];
				for (let r = 0; r < each.length; r += 2)
					for (let i = each[r]; i < each[r] + each[r + 1]; i++) {
						const at = i * SCENE_STRIDE;
						if (!isInstanceId(words[at + 13])) continue;
						joinParts.push({
							id: words[at + 13],
							axes: data.subarray(at, at + 9),
							at: data.subarray(at + 9, at + 12),
							slot: 0,
							chains: chainsOf(draw.mesh),
						});
					}
			}
		const rows = new Uint32Array(marks.length > 0 ? top + 1 : 1);
		for (let i = 0; i < marks.length; i += 2) rows[marks[i]] = marks[i + 1];
		// One stroke an edge where touching parts' edges run on: past
		// STROKE_JOIN_PARTS stroked parts, each part's edge its own.
		const joins =
			stroked.length > 0 && strokedParts <= STROKE_JOIN_PARTS
				? strokeJoins(joinParts)
				: { at: new Map<number, number>(), table: new Float32Array(0), joined: 0 };
		this.sketchStrokes?.setJoins(joins);
		gpu = {
			key,
			styles,
			ignored,
			draws: this.draws,
			table,
			rows: this.make(rows, BUFFER.STORAGE),
			// The Highlights' own block, which their vertices read: nothing in it is asked of.
			params: this.make(new Float32Array(32 * 8 + 4), BUFFER.UNIFORM),
			group: null,
			layout: null,
			lists,
			stroked,
			overParts,
			strokedParts,
			joined: joins.joined,
			clouds: cloudSlots,
		};
		this.slotsJoins = joins;
		this.slotsGpu = gpu;
		return lists.some((l) => l.length > 0) || stroked.length > 0 || cloudSlots ? gpu : null;
	}

	/** The last joins worked out, for strokes built after them. */
	private slotsJoins: Parameters<SketchStrokes["setJoins"]>[0] | null = null;

	/**
	 * Each pixel's slot for a SketchbookEffect (SKETCHBOOK_SLOTS): the parts
	 * with a look of their own, and the parts left alone, drawn again
	 * against the place's depth as the selection's mask is, each its slot.
	 * Only those parts are drawn, and nothing at all where there are none:
	 * null then, and the page is the one that reads no slots.
	 */
	private drawSlots(
		encoder: GPUCommandEncoder,
		sketch: NonNullable<WebGpuView["sketch"]>,
		sized: NonNullable<WebGpuView["sketchSized"]>,
		gpu: NonNullable<WebGpuView["slotsGpu"]> | null,
	): GPUTextureView | null {
		if (!this.depth || !gpu || gpu.lists.every((list) => list.length === 0)) return null;
		const d = this.device;
		if (!gpu.group || gpu.layout !== sketch.keptLayout) {
			gpu.layout = sketch.keptLayout;
			gpu.group = d.createBindGroup({
				layout: sketch.keptLayout,
				entries: [
					{ binding: 2, resource: { buffer: gpu.rows } },
					{ binding: 3, resource: { buffer: gpu.params } },
				],
			});
		}
		const size = [this.width, this.height];
		const many = this.samples > 1;
		const slotsFlat = this.slotsFlatOf(sized);
		if (many && sized.slots?.sampleCount !== this.samples) {
			sized.slots?.destroy();
			sized.slots = d.createTexture({
				size,
				format: "rgba8unorm",
				sampleCount: this.samples,
				usage: TEXTURE.RENDER_ATTACHMENT,
			});
		}
		const flat = viewOf(slotsFlat);
		const clearValue = { r: 0, g: 0, b: 0, a: 0 };
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp("post"),
			colorAttachments: [
				many && sized.slots
					? {
							view: viewOf(sized.slots),
							resolveTarget: flat,
							clearValue,
							loadOp: "clear",
							storeOp: "discard",
						}
					: { view: flat, clearValue, loadOp: "clear", storeOp: "store" },
			],
			// The page's pass reads the depth after: kept.
			depthStencilAttachment: {
				view: viewOf(this.depth),
				depthLoadOp: "load",
				depthStoreOp: "store",
			},
		});
		pass.setPipeline(sketch.slots);
		pass.setBindGroup(0, this.bind);
		pass.setBindGroup(1, gpu.group);
		for (const list of gpu.lists) this.solids(pass, list, true);
		pass.end();
		return flat;
	}

	/** The slots' target at the drawn size, one sample a pixel: made the first time a part or a cloud has a slot. */
	private slotsFlatOf(sized: NonNullable<WebGpuView["sketchSized"]>): GPUTexture {
		sized.slotsFlat ??= this.device.createTexture({
			size: [this.width, this.height],
			format: "rgba8unorm",
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		return sized.slotsFlat;
	}

	/**
	 * The clouds' outlines and slots for a page (cloudInk.ts), as its steps
	 * ask once its edges are found: the sheets the sky was laid from, those
	 * from the farthest with a SketchbookStyle. `slots`: the parts', where
	 * any has one, which the clouds' go in beside. Null where no cloud drawn
	 * is drawn its own way, or while the pipelines build.
	 */
	private cloudInkFor(
		sized: NonNullable<WebGpuView["sketchSized"]>,
		gpu: NonNullable<WebGpuView["slotsGpu"]> | null,
		page: SketchbookSettings,
		eye: readonly number[],
		slots: GPUTextureView | null,
	): { ink: SketchbookCloudInk; slots: GPUTextureView } | null {
		const clouds = this.lighting?.clouds;
		const from = this.clouds;
		const laid = from?.laid;
		// Under water they are only what light comes down through its surface: no lines round them.
		if (this.water.isUnder(eye)) return null;
		if (!gpu?.clouds || !this.cloudsLaid || !cloudsShown(clouds) || !from || !laid || !this.frameVp)
			return null;
		const sheets = cloudInkSheets(clouds, laid.order, gpu.clouds, page);
		if (!sheets) return null;
		const drawer = this.cloudInk;
		if (!drawer) {
			const key = "the clouds' outlines";
			if (!this.building.has(key))
				this.buildLater(
					key,
					() => CloudInk.build(this.device),
					(made) => {
						if (this.destroyed) made.destroy();
						else this.cloudInk = made;
					},
				);
			return null;
		}
		const view = { inverse: invert(this.frameVp), eye, height: this.height };
		const inked = sheets.flatMap((sheet: CloudInkSheet) => {
			const source = from.inkFrom(sheet.entry);
			return source
				? [
						{
							block: cloudInkBlock(sheet, view, page, Math.log2(laid.step)),
							source,
							base: sheet.entry.base,
						},
					]
				: [];
		});
		const into = viewOf(this.slotsFlatOf(sized));
		return {
			slots: into,
			ink: (encoder, to) =>
				drawer.draw(
					encoder,
					{
						edges: to.edges.createView(),
						depth: to.depth.createView(),
						slots: into,
						fresh: !slots,
					},
					inked,
					laid.evolve,
					this.stamp("post"),
				),
		};
	}

	/**
	 * The line controls' strokes for a page (sketchStrokes.ts), as the
	 * page's steps ask once its edges are found: the stroked parts' runs on
	 * screen, into the drawn size's targets. Null where no part strokes, or
	 * while the strokes' pipelines build, when the lines are the edges' own.
	 */
	private strokesFor(
		sized: NonNullable<WebGpuView["sketchSized"]>,
		gpu: NonNullable<WebGpuView["slotsGpu"]> | null,
	): SketchbookLines | null {
		// Nothing to stroke this frame: the two full-size targets are given
		// back (about 45 MB at 2732×2048), and made again when a frame strokes.
		const none = () => {
			sized.strokes?.strokes.destroy();
			sized.strokes?.shaped.destroy();
			sized.strokes = null;
			return null;
		};
		if (!gpu || gpu.stroked.length === 0) return none();
		const strokes = this.sketchStrokesReady();
		if (!strokes) return null;
		const draws: StrokeDraw[] = [];
		for (const { draw, runs } of gpu.stroked) {
			const seen = runsWithin(runs, this.runs.get(draw) ?? null);
			if (seen && seen.length === 0) continue;
			draws.push({ mesh: draw.mesh, instances: draw.instances, runs: seen, count: draw.count });
		}
		if (draws.length === 0) return none();
		return (encoder, from) => {
			const t = sized.strokes;
			if (!t || t.strokes.width !== from.edges.width || t.strokes.height !== from.edges.height) {
				t?.strokes.destroy();
				t?.shaped.destroy();
				sized.strokes = strokeTargets(this.device, from.edges.width, from.edges.height);
			}
			return strokes.draw(
				encoder,
				from,
				sized.strokes as StrokeTargets,
				draws,
				gpu.rows,
				gpu.table.block,
				this.stamp("post"),
				this.stamp("post"),
			);
		};
	}

	/** The strokes' pipelines; null while they build, built the first time a page strokes. */
	private sketchStrokesReady(): SketchStrokes | null {
		if (this.sketchStrokes) return this.sketchStrokes;
		const key = "SketchbookEffect's strokes";
		if (this.building.has(key)) return null;
		this.buildLater(
			key,
			() => SketchStrokes.build(this.device),
			(strokes) => {
				if (this.destroyed) {
					strokes.destroy();
					return;
				}
				this.sketchStrokes?.destroy();
				this.sketchStrokes = strokes;
				if (this.slotsJoins) strokes.setJoins(this.slotsJoins);
			},
		);
		return null;
	}

	/** The textures' mip bias: see U.lod. */
	private lodBias = 0;
	/**
	 * How much of its reflections the place is drawn with under a
	 * SketchbookEffect's page (its Reflections: sketchbookReflected); null
	 * while no page is drawn over the frame, and the place is as it ever was.
	 */
	private pageShare: number | null = null;
	/** The sky's colour as a page reads it, linear: a Sky's images' mean where they are drawn, else the made sky's two colours'. */
	private skyAbove: number[] = [1, 1, 1];
	/** Texture resolution's levels smaller, added to the bias: see setTextureDetail. */
	private lookStep = 0;

	setTextureDetail(step: number): void {
		this.glowHeld = false;
		this.placeHeld = false;
		if (step === this.lookStep) return;
		this.lookStep = step;
		this.onRedraw?.();
	}

	private setCamera(camera: Camera): void {
		const vp = jitterClip(
			viewProjection(camera, this.width / this.height, true, true),
			this.jitter,
			this.width,
			this.height,
		);
		this.frameVp = vp;
		this.frameEyeY = camera.eye[1];
		const u = new Float32Array(UNIFORM_MATERIALS / 4);
		u.set(vp, 0);
		u.set(invert(vp), 16);
		const block = lightingBlock(this.lighting, camera.eye, 1);
		// Under the water: its fog round the camera (water.ts's underFog).
		this.water.underFog(block, FOG_AT, this.lighting, camera.eye);
		u.set(block, 32);
		const skyImages = this.skyOn && passesOf(this.render.features).skyImages;
		const sky = skyImages ? (this.lighting.skyboxSun ? 2 : 1) : 0;
		u.set([this.width, this.height, this.band(), sky], 76);
		u.set(this.shape.gate, 80);
		const debug = renderDebug(this.render);
		debug[1] = this.lampBit(debug[1]);
		u.set(debug, 84);
		u.set([this.lodBias + this.lookStep, ...this.glowLeast()], 88);
		// A page's reflections: see U.page. The sky they see is a Sky's images'
		// mean where those are drawn, and else the made sky's own two colours'.
		const page = this.pageShare === null ? null : this.lighting.post.sketchbook;
		const l = this.lighting;
		this.skyAbove =
			skyImages && l.skyMean ? l.skyMean : l.zenith.map((c, k) => (c + l.horizon[k]) / 2);
		// Clouds are part of the sky: its tone has them in it.
		if (cloudsShown(l.clouds) && passesOf(this.render.features).clouds)
			this.skyAbove = cloudySky(this.skyAbove, l.clouds, l);
		if (page) {
			u[83] = 1;
			u.set([...sketchbookReflected(page, this.skyAbove).tone, this.pageShare ?? 1], 92);
		} else {
			u[95] = 1;
		}
		this.device.queue.writeBuffer(this.uniform, 0, u);
		// For the frame kept for an SSREffect: zenith.w, and the view's height over its distance.
		this.exposureNow = u[47];
		this.focalNow = 1 / Math.tan((camera.fovY ?? FOV) / 2);
	}

	/**
	 * Draws by their runs. By default the solid parts the camera's own depth
	 * and colour passes draw whole: `steady`, the meshes fading in left to
	 * drawFades. A pass that shows the place as it now is (a map, the lamps,
	 * picking) is given `draws`, which has them.
	 */
	private solids(
		pass: GPURenderPassEncoder,
		draws: Draw[] = this.steady,
		all = false,
		by: Map<object, number[]> = this.runs,
		only = false,
	): void {
		for (const draw of draws) {
			const runs = all ? undefined : by.get(draw);
			// A group's own draws alone: one it has no list for is another's.
			if (only && !runs) continue;
			this.drawRuns(pass, draw, runs);
		}
	}

	/** One draw's runs of instances; with none, all of them. */
	private drawRuns(pass: GPURenderPassEncoder, draw: Draw, runs: number[] | undefined): void {
		if (runs && runs.length === 0) return;
		pass.setVertexBuffer(0, draw.vertices);
		pass.setVertexBuffer(1, draw.instances);
		if (draw.blend) pass.setVertexBuffer(2, draw.blend);
		pass.setIndexBuffer(draw.indices, draw.format);
		if (!runs) {
			pass.drawIndexed(draw.indexCount, draw.count);
			this.tally.draws++;
			return;
		}
		for (let i = 0; i < runs.length; i += 2)
			pass.drawIndexed(draw.indexCount, runs[i + 1], 0, 0, runs[i]);
		this.tally.draws += runs.length / 2;
	}

	/**
	 * The meshes fading in over their boxes (see FADE_DITHER), after the
	 * solid parts' depth: each one's screen door into the depth, with
	 * `depth`; then, given `lit`, each shape shaded where its depth held, by
	 * the lit pipeline whose depth test is "equal". Both opaque and in the
	 * solid parts' passes: the see-through pass would cost an Apple GPU more
	 * and draw both shapes blended. Nothing at rest, when none fades.
	 */
	private drawFades(
		pass: GPURenderPassEncoder,
		lit: GPURenderPipeline | null,
		depth: boolean,
	): void {
		const pipe = this.fadeDepth?.pipe;
		if (this.fades.length === 0 || !pipe) return;
		// The box's rows are the mesh's, so the mesh's culled runs are its own.
		if (depth) {
			pass.setPipeline(pipe);
			for (const f of this.fades) {
				const runs = this.runs.get(f.mesh);
				pass.setBindGroup(1, f.boxGroup);
				this.drawRuns(pass, f.box, runs);
				pass.setBindGroup(1, f.meshGroup);
				this.drawRuns(pass, f.mesh, runs);
			}
		}
		if (!lit) return;
		pass.setPipeline(lit);
		for (const f of this.fades) {
			const runs = this.runs.get(f.mesh);
			this.drawRuns(pass, f.box, runs);
			this.drawRuns(pass, f.mesh, runs);
		}
	}

	/**
	 * The solid parts a sun or sky map sees, drawn: the chunks within its
	 * four sides. Its near and far are not tested, so what stands between the
	 * light and the map's box, and casts into it, is drawn too. Before, every
	 * map drew the whole place: its passes come before the camera's culling.
	 */
	private mapSolids(
		pass: GPURenderPassEncoder,
		viewProj: Float32Array,
		draws: readonly Draw[] = this.draws,
	): void {
		const planes = sidePlanes(viewProj);
		for (const draw of draws) {
			if (draw.mapless) continue;
			const runs = draw.chunks
				? visibleRuns(draw.chunks, (c) => boxInView(planes, c.min, c.max))
				: null;
			if (runs && runs.length === 0) continue;
			pass.setVertexBuffer(0, draw.vertices);
			pass.setVertexBuffer(1, draw.instances);
			pass.setIndexBuffer(draw.indices, draw.format);
			if (!runs) {
				pass.drawIndexed(draw.indexCount, draw.count);
				continue;
			}
			for (let i = 0; i < runs.length; i += 2)
				pass.drawIndexed(draw.indexCount, runs[i + 1], 0, 0, runs[i]);
		}
	}

	/**
	 * The solid parts a sky map sees under `reach` (skyReachAt), drawn as
	 * mapSolids draws them, into a pass whose group holds the map's view and
	 * the reach. A chunk wholly above it is not drawn; one wholly under it with
	 * skyMapDepth; only one across it with skyReachDepth, whose fragments past
	 * the reach are thrown away, which leaves early depth tests off for it.
	 */
	private mapSolidsBelow(pass: GPURenderPassEncoder, viewProj: Float32Array, reach: number): void {
		const planes = sidePlanes(viewProj);
		const across = this.skyReachDepth;
		for (const crossing of [false, true]) {
			pass.setPipeline(crossing ? across : this.skyMapDepth);
			for (const draw of this.draws) {
				if (draw.mapless) continue;
				// No chunks to tell by: the whole draw as crossing.
				if (!draw.chunks && !crossing) continue;
				const runs = draw.chunks
					? visibleRuns(
							draw.chunks,
							(c) =>
								(crossing ? c.max[1] > reach : c.max[1] <= reach) &&
								c.min[1] <= reach &&
								boxInView(planes, c.min, c.max),
						)
					: null;
				if (runs && runs.length === 0) continue;
				pass.setVertexBuffer(0, draw.vertices);
				pass.setVertexBuffer(1, draw.instances);
				pass.setIndexBuffer(draw.indices, draw.format);
				if (!runs) {
					pass.drawIndexed(draw.indexCount, draw.count);
					continue;
				}
				for (let i = 0; i < runs.length; i += 2)
					pass.drawIndexed(draw.indexCount, runs[i + 1], 0, 0, runs[i]);
			}
		}
	}

	/** A sky map's view and its reach into its group's buffer: see mapSolidsBelow. */
	private writeMapView(buffer: GPUBuffer, view: Float32Array, reach: number): void {
		const q = this.device.queue;
		q.writeBuffer(buffer, 0, view);
		q.writeBuffer(buffer, 64, new Float32Array([reach, 0, 0, 0]));
	}

	/** The frame has no perspective: what goes by where the eye is, and by a distance read from the depth, is not drawn. */
	private ortho = false;

	draw(camera: Camera, still = false): void {
		this.water.flat = camera.ortho === true;
		const started = performance.now();
		this.ortho = !!camera.ortho;
		this.stampThis =
			this.timerMode === "every" ||
			(this.timerMode === "sampled" && this.timedFrames++ % TIMER_SAMPLE === 0);
		this.cpuEffects = 0;
		this.cpuCulling = 0;
		// Still-frame TAA: a frame aside by a fraction of a pixel, while the
		// camera and the place are as they were; otherwise a fresh one.
		const aaPass = antialiasInfo(this.aaMode).pass;
		// Upscaling gathers still frames' samples itself: TAA's own average is not drawn as well.
		const up = this.upscaling();
		// Drawn smaller only while the camera moves fast: each frame stretched,
		// none jittered or gathered, and TAA's own average at the drawn size.
		const gather = this.gathering();
		this.taaWeight = 1;
		this.jitter = [0, 0];
		let upStep: UpStep = { fresh: true, settled: false, moving: false };
		if (aaPass === "taa" || gather) {
			const moving = this.effects?.last.moving ?? false;
			const step = this.still.next(
				still,
				`${cameraKey(camera)} ${this.width}x${this.height} ${up ? `${this.upOut?.width}x${this.upOut?.height}` : ""}`,
				moving,
			);
			this.jitter = step.jitter;
			this.taaWeight = step.weight;
			if (gather) upStep = { fresh: this.still.count <= 1, settled: step.weight === 0, moving };
		}
		// Gathered still frames: textures as sharp as the screen's pixels, and
		// no pass over each frame, as the gathering smooths the edges itself.
		const gathering = gather && !upStep.fresh;
		this.lodBias = gathering ? Math.log2(this.width / (this.upOut?.width ?? this.width)) : 0;
		this.tally = { draws: 0, instances: 0, triangles: 0 };
		const { mode } = this.render;
		const show = passesOf(this.render.features);
		const heat = sharesView(mode);
		// The views' own pipelines, built the first time a view asks: see deferPipeline.
		if (heat) this.wantPipelines("heatAdded");
		if (mode === "wireframe") this.wantPipelines("wire");
		if (mode === "overdraw") this.wantPipelines("countSolid", "imageCount", "heatAdded");
		if (mode === "density") this.wantPipelines("density");
		const wire = mode === "wireframe";
		// Highlight instances, over the picture as Studio draws them: not on a heatmap or the wireframe.
		const hlOn =
			this.hl !== null && !heat && !wire && featureOn(this.render.features, "highlightObjects");
		// Outline Silhouette's mask is tested against the place's depth with
		// Hidden edges off: the depth kept to the end, as for Highlights.
		// And so is a sketch, laid over the picture last of all.
		const pencil = this.pencilGpu?.ready && !this.probe ? this.pencil : null;
		const maskDepth = hlOn || (!!this.silhouette && this.hideBehind) || !!pencil;
		// The heatmaps and the wireframe are the place's shapes alone; the sun
		// maps' tints are left as they are drawn.
		const tinted = mode === "sunMaps";
		// A probe is the parts alone: no glow or post pass over them.
		const postOn = this.postOn && show.post && !heat && !wire && !tinted && !this.probe;
		this.shape = glowShape(this.lighting?.post, postOn);
		// Whether a SketchbookEffect's page is drawn over this frame, as is found
		// again below: the place is drawn for it with less of its reflections
		// (pageShare), so what was drawn or kept with another share is drawn anew.
		const paged = this.sketchWanted(postOn) && !!this.compositeGroup && !!this.sketchReady();
		const pageDrawn = paged ? this.lighting?.post.sketchbook : undefined;
		const pageShare = pageDrawn ? sketchbookReflected(pageDrawn, [0, 0, 0]).share : null;
		if (pageShare !== this.pageShare) {
			this.pageShare = pageShare;
			this.glowHeld = false;
			this.placeHeld = false;
			this.reflStale();
		}
		this.setCamera(camera);
		// Under a SketchbookEffect's page, apart from the solid parts: the page's
		// lines, found from the depth, would ink every blade (drawPagedGrass).
		this.grassFrame(camera.eye, !!pageDrawn);
		const litBits = this.litBits();
		// Before anything of the frame is encoded: see releaseIdle.
		this.holdLampTargets(litBits);
		this.holdSeen(litBits);
		if (cloudShaded(litBits)) this.writeCloudShade();
		if (weathered(litBits)) this.writeWeatherCover();
		this.releaseIdle();
		let encoder = this.device.createCommandEncoder();
		this.clearNewGlow(encoder);
		const lit = this.litFor(litBits);
		this.genericFrame = !this.litBuilt.get(litBits);
		// The passes' own pipelines are asked for with these bits (passFor).
		this.frameBits = litBits;
		const clock = this.clock;
		clock?.start();
		// The depth of field's test switches, and what this frame draws with of
		// them, for their guard (watchDofTests).
		const dofTests = this.dofTests();
		this.dofTestNow = 0;
		this.paintTestNow.length = 0;
		// With its test switch on (dofOverTest), a DepthOfFieldEffect reads the
		// place drawn straight into the canvas (dofOver, below): the canvas is
		// made readable while a place has one, and configured as before once it
		// has none. Never otherwise.
		// Not while a video is recorded: the frame is then another canvas's.
		const rec = this.recTo;
		const canvasRead =
			dofTests.over && !up && !rec && !this.ortho && dofActive(this.lighting?.post, postOn);
		if (canvasRead !== this.canvasRead) this.readCanvas(canvasRead);
		const shown = this.context.getCurrentTexture();
		// A video's frame is its own canvas's, the video's size, and the view's
		// canvas is drawn from it last of all (recordPass).
		const recFrame = rec
			? "context" in rec
				? rec.context.getCurrentTexture()
				: this.recFrameOf(rec, shown)
			: null;
		// Drawn to be kept while a hand sketches, and from there into the canvas (pencilGpu.ts).
		this.pencilOn = null;
		const keptView =
			pencil?.keeps && lit && !recFrame && !this.canvasRead
				? this.pencilGpu?.keep(shown.width, shown.height)
				: null;
		const canvasView = keptView ?? (recFrame ?? shown).createView();
		const toShown = recFrame ? { frame: recFrame, shown } : null;
		// A LensEffect: everything is drawn into its frame, the canvas's size,
		// in the canvas's place, and its pass lays that into the canvas last
		// (lensPass). Not over an empty frame, nor a view of the Rendering panel's.
		const lensFrame =
			lit && this.probe !== "empty" ? this.lensFrameFor(postOn, recFrame ?? shown) : null;
		const pictureView = lensFrame ? lensFrame.createView() : canvasView;
		// Everything is drawn into the frame the render scale's size; upscaled, that is not the canvas.
		const final = up ? viewOf(this.upIn!) : pictureView;
		// No lit pipelines yet (buildCatchAll off, the switches' set compiling):
		// an empty frame, drawn again once the set is built (onRedraw).
		if (this.probe === "empty" || !lit) {
			this.drawEmpty(encoder, started, final, up ? canvasView : null, toShown);
			return;
		}
		// Images and meshes arriving, a step further in: before any pass draws them.
		this.stepFades();
		this.cellNow = this.cellClock();
		// Terrain drawn at other levels of detail (landBegins), and nothing else of the sky's to do at once.
		const { land } = this;
		if (land.due && this.sunDirty) this.skyDirty = true;
		const landMoved = land.due && !this.skyDirty && !this.render.freezeShadows;
		const partsMoved = this.skyDirty;
		const sunMoved = this.sunDirty;
		const centre = nearSkyCentre(
			camera.eye,
			this.nearFill?.centre ?? this.nearCentre,
			this.heading.update(camera.eye),
			camera.at,
		);
		const nearMoved = !this.nearCentre || centre.some((v, a) => v !== this.nearCentre![a]);
		// The reach the sky's maps leave parts out above (skyReachAt) follows the
		// eye up and down: each set drawn again once it has gone past its slack
		// (SKY_REACH_SLACK), a share a frame as when the camera moves on.
		const eyeY = camera.eye[1];
		const eyeStill =
			!!this.motionEye && camera.eye.every((v, a) => v === (this.motionEye as number[])[a]);
		const slack = (moving: number) => (eyeStill ? SKY_REACH_SLACK.rest : moving);
		if (
			!this.render.freezeShadows &&
			this.nearCentre &&
			!this.nearFill &&
			skyReachMoved(this.nearReach, eyeY, slack(SKY_REACH_SLACK.near))
		) {
			this.nearAgain = true;
		}
		const farReachMoved =
			!this.farFill &&
			!!this.placeBox &&
			skyReachMoved(this.farReach, eyeY, slack(SKY_REACH_SLACK.far));
		// The place or the sun changed, or nothing drawn yet: every map at once.
		// The camera moved on alone: the near maps a share a frame (nearFillStep).
		const mapsDue = this.skyDirty || this.sunDirty || !this.nearCentre;
		// The parts moved, with near maps drawn already: the far and sun maps
		// now, the near ones into the other set a share a frame (nearFillStep),
		// read once all are drawn. All in one frame, the near maps and their
		// thin parts taken out cost the A12X 36-40 ms after every edit and as
		// meshes arrived (canary.183-188). A fill under way goes on, and is
		// drawn again once done, as what it drew first is from before.
		const spread = this.skyDirty && !!this.nearCentre && !this.render.freezeShadows;
		if (spread) {
			if (this.nearFill) this.nearFill.again = true;
			else this.nearAgain = true;
		}
		// Catching up as the camera reaches somewhere new: at most one piece
		// of work that draws the whole place a frame (a near map's share, a
		// face of the reflection cube, a whole light grid), the rest the
		// frames after. Several in one frame were what a tablet paid for in
		// a new area (the author, 25 Nov 2026).
		const nearDue = !mapsDue && !landMoved && !!(nearMoved || this.nearFill || this.nearAgain);
		// The far sky maps' box round the camera (SKY_FAR_BOX): moved on with
		// it, a map a frame (farFillStep). Between the whole place and a box the
		// eight share one scale, so all are drawn at once: only as the camera
		// first comes within the box's reach of a part, or leaves every one.
		const frozen = this.render.freezeShadows;
		if (landMoved) this.landBegins();
		if (partsMoved || this.placeBox === undefined) {
			this.placeBox = this.placeBounds();
			this.farAsked = null;
			this.coarseStale = true;
		}
		const farWant = this.farCentreFor(camera.eye);
		const farNow = this.farFill ? this.farFill.centre : this.farCentre;
		const farMoved = !sameCentre(farWant, farNow);
		const farKind =
			!mapsDue && !landMoved && !frozen && farMoved && (farWant === null) !== (farNow === null);
		const farDue =
			!mapsDue &&
			!landMoved &&
			!frozen &&
			!farKind &&
			(farMoved || !!this.farFill || farReachMoved || (land.far && !this.wholeNext()));
		// The far maps in use do not reach the lighting cells' box (the camera
		// jumped): they are drawn first, as the near maps' cells are found from
		// them at their edges, and at Levels 1 to 12 everywhere.
		const farFirst = farDue && !farCovers(this.farCentre, centre);
		if (farFirst && this.nearFill) this.nearFill.again = true;
		// While the stages are profiled, the sun's maps are drawn every frame,
		// as when the camera moves: a still camera draws them only once.
		// Profiled still, every frame, so its stages price them; profiled moving,
		// as in use: drawn every frame there, a profile's moving rows drew all
		// three a frame where use draws about one a few frames (shadow review,
		// 1 Dec 2026).
		const everyMap = this.clock !== null && !this.profileCadence;
		// The background redraws shared out while the camera moves (MotionBudget):
		// not on a frame that redraws what it must, the parts or the sun having
		// changed, the far maps jumped past, or the eye jumped.
		const eyeStep = this.motionEye
			? Math.hypot(...camera.eye.map((v, a) => v - (this.motionEye as number[])[a]))
			: Number.POSITIVE_INFINITY;
		const pose = cameraKey(camera);
		const cameraMoved = pose !== this.motionKey;
		this.motionKey = pose;
		this.motionEye = [...camera.eye];
		const forced = mapsDue || farKind || farFirst || eyeStep > MOTION_JUMP || everyMap;
		const budget = this.motion;
		budget.begin(cameraMoved && !forced && !frozen);
		// The sun's maps the view's slices need first, never held back: a stale
		// one is a shadow cut off. Charged, so the rest fit round them.
		const sunStep = this.planCascades(camera, partsMoved || landMoved || everyMap);
		if (sunStep && sunStep.maps > 0) budget.charge("sun", sunStep.maps * MOTION_COST.sunMap);
		// While the eye moves, a step every other frame (NEAR_MOVING_EVERY);
		// a frame passed over draws the next. Under the budget, as it allows,
		// and not while a far map's step has waited its limit.
		const moving = this.nearEyes.moved(camera.eye);
		let nearStep: boolean;
		if (budget.on) {
			const { cost, heavy } = nearStepCost(
				this.nearFill,
				featureOn(this.render.features, "nearSkyMaps"),
				passesOf(this.render.features).thinParts,
			);
			if (nearDue && farDue && budget.overdue("far")) budget.pass("near");
			nearStep = nearDue && !budget.overdue("far") && budget.take("near", cost, heavy);
		} else nearStep = !farFirst && this.nearCadence.take(nearDue, moving);
		if (nearDue && !nearStep) this.onRedraw?.();
		if (nearStep) encoder = this.nearFillStep(encoder, centre, eyeY);
		if (mapsDue && !spread) this.nearFill = null;
		// The sun's map of the whole place at once, as its cascades are.
		if (landMoved) {
			const which = { far: false, sun: true, near: false };
			encoder = this.drawSkyMaps(encoder, which, centre, farWant, eyeY);
			// One of these frames after another does not have the maps wait from the start.
			budget.pass("far");
			this.onRedraw?.();
		}
		if (mapsDue || farKind)
			encoder = this.drawSkyMaps(
				encoder,
				{
					far: this.skyDirty || farKind,
					sun: mapsDue && (this.skyDirty || this.sunDirty),
					near: mapsDue && (spread ? false : this.skyDirty || nearMoved),
				},
				centre,
				farWant,
				eyeY,
			);
		// The lighting cells were found from the far maps as they were.
		if (farKind && !!this.nearCentre) {
			if (this.nearFill) this.nearFill.again = true;
			else this.nearAgain = true;
		}
		// A refill of the near maps goes on by itself, as the far maps' does. It
		// asked for no frame after a step: where nothing else moved, the view
		// came to rest with it part drawn, a place just opened with no light
		// from the sky, until the camera was moved.
		if (!frozen && this.placeBox && (this.nearFill || this.nearAgain)) this.onRedraw?.();
		// A far map in a frame that drew no near map's share; every other frame
		// while the eye moves, as the near maps' steps are.
		// Under the budget, a far map passed over for a near map's step waits as any job.
		if (budget.on && farDue && nearStep) budget.pass("far");
		const farStep = budget.on
			? farDue && !nearStep && budget.take("far", MOTION_COST.skyMap, true)
			: this.farCadence.take(farDue && !nearStep, moving);
		if (farDue && !farStep) this.onRedraw?.();
		if (farStep) encoder = this.farFillStep(encoder, farWant, eyeY);
		// A large place's whole maps past the far box, a map a frame once the
		// eye has gone past their slack: drawn whole only as the parts change.
		if (!frozen && !mapsDue && !landMoved) {
			// For terrain's detail, only in a frame that draws no other of the sky's maps.
			const may = () => {
				if (budget.on && nearStep) budget.pass("far");
				return !nearStep && !farDue && (!budget.on || budget.take("far", MOTION_COST.skyMap, true));
			};
			encoder = this.wholeReachStep(encoder, eyeY, may);
			this.landEnds();
		}
		// The coarse cells are found from the far maps: after them.
		const farPending = !sameCentre(farWant, this.farCentre) || !!this.farFill;
		this.drawCascades(encoder, sunStep);
		this.drawWeatherRoof(encoder, camera);
		this.drawWeatherCover(encoder, camera);
		encoder = this.cut(encoder, "shadows");
		// A refill's cells easing over (CellEase), a step a frame while one runs,
		// before the passes that read them; through, the new set read itself.
		// Under the budget a light job: passed over, a step catches up the next
		// frame (the near set then every other frame). At rest, nothing.
		this.finishEases();
		if (this.easing()) {
			this.onRedraw?.();
			if (this.easeDue() && (!budget.on || budget.take("ease", MOTION_COST.ease)))
				encoder = this.stepEases(encoder);
		}
		// Not in a frame that drew a near or far map's share, unless every map
		// was drawn; under the budget, as it allows, with what they cost.
		const mapStep = (nearStep || farStep) && !budget.on;
		// The parts moved or the light changed: the cube shows them again. Not
		// when only the near maps moved with the camera: the cube follows it
		// by PROBE_STEP, and the near maps changed what it showed by little.
		if (partsMoved || sunMoved) this.reflStale();
		// The cube's face is asked for before the cells and the grid, though
		// drawn after them: a reflection left behind is the more visible.
		const probeOk =
			!budget.on || !this.reflWants(camera) || budget.take("probe", MOTION_COST.probe);
		if (
			(!mapStep || mapsDue) &&
			(!farPending || frozen) &&
			this.updateCoarse(encoder, camera, this.coarseStale, (cost) => budget.take("cells", cost))
		)
			encoder = this.cut(encoder, "skyCells");
		// A whole cascade's share of the light grid, last: its step's cells
		// are taken as the eye moves whatever the budget, a few hundredths of
		// a millisecond, so the grid goes on following the eye. Cells cleared
		// by a jump give no light until filled: charged, as the sun's maps
		// are, so lights pop in at canary.271's pace (0.27 ms a frame).
		const gridPending = budget.on ? this.gridWholePending() : null;
		const gridOk =
			!budget.on ||
			gridPending === "popping" ||
			(gridPending === "whole"
				? budget.take("grid", MOTION_COST.grid)
				: budget.fits("grid", MOTION_COST.grid));
		const whole = this.fillLightGrid(encoder, camera.eye, (!mapStep || mapsDue) && gridOk);
		if (whole && budget.on && gridPending !== "whole") budget.charge("grid", MOTION_COST.grid);
		encoder = this.cut(encoder, "lightGrid");
		this.drawReflections(encoder, camera, budget.on ? probeOk : !mapStep && !whole);
		encoder = this.cut(encoder, "reflections");
		// The camera's passes from here draw only the chunks in view.
		const culling = performance.now();
		const pagedGrass = this.grassDraw && this.grassPaged ? [this.grassDraw] : [];
		this.cull(camera, [...this.draws, ...this.glass, ...pagedGrass]);
		this.cpuCulling += performance.now() - culling;
		// The lights at half size, before the passes that read them.
		if (this.litBits() & HALF_PASS_BITS && !this.probe && !heat && !wire) {
			this.drawLamps(encoder, lit.lamps);
			encoder = this.cut(encoder, "lamps");
		}
		// Occlusion: the solid parts' depth first, in a pass of its own.
		const passes = passesOf(this.render.features);
		// Made in every view, so occlusion works in each; only the picture's
		// and the wireframe's passes go on from its depth.
		const lean = this.leanDepth();
		// The full path's depth in a pass of its own only on a frame whose image
		// is read back: moving, or with nothing to test, the main pass draws it
		// first itself, one pass fewer and no depth written out and read back.
		const early = passes.occlusion && !lean && this.occludable && !this.eyeMoving;
		const load = early && mode !== "overdraw" && mode !== "density";
		// Antialiasing by a pass over the frame: everything is drawn into its
		// input, and the pass draws the canvas.
		const aaOn =
			aaPass !== "none" &&
			!(aaPass === "taa" && gather) &&
			!gathering &&
			!!this.aaColour &&
			!this.probe;
		const screen = aaOn ? viewOf(this.aaColour!) : final;
		// A BloomEffect is Neon's glow's strength and spread alone (glowShape):
		// its bloom of the whole picture's bright pixels drew nothing Studio
		// does at Threshold 2, and needed the frame drawn into its own texture.
		// The glow's source only where a part can glow within its reach: a place
		// whose BloomEffect was on with no Neon in reach drew the source, split
		// its pass and copied its depth to make black (glow review item 3).
		// None while no glow pipeline is built (a start without every shader,
		// before the switches' own): the frame lays no glow until one is.
		this.lavaNow();
		const anyGlow = this.anyGlow();
		const glowPipes = anyGlow && show.glow ? this.glowPipesFor(litBits) : null;
		this.glowNow = glowPipes;
		// And only inside the screen rectangle the glowing parts' halos can
		// reach (glowSpan): none drawn where none of it is on the screen.
		const span = glowPipes && this.glowWithin(camera.eye) ? this.glowSpanFor(camera.eye) : null;
		this.glowSpanNow = span;
		const sourced = !!glowPipes && !!span;
		// The source as the last frame drew it, where nothing it is drawn from
		// has changed: a frame drawn for moving particles alone (still), from
		// the same view-projection, on the same depth path, with no setter
		// since that could change it (glowHeld). At rest, with particles alive,
		// every frame drew it again the same (glow review item 1).
		const held =
			sourced &&
			(still || this.holdGlowAlways) &&
			this.glowHeld &&
			(this.glowHeldLean === lean || this.depthMeasured) &&
			!!this.frameVp &&
			sameMatrix(this.frameVp, this.glowHeldVp) &&
			// Drawn in another rectangle: the held source and the blurred glow
			// stop at its edges, so both are made again rather than trusted.
			sameRect(span?.reach ?? null, this.glowHeldRect);
		const glowing = sourced && !!this.glow && !heat && !wire && !tinted && !this.probe;
		const post = postActive(this.lighting?.post, postOn);
		// A DepthOfFieldEffect, once its pipelines are built: the place drawn
		// into the frame, which it reads with the place's depth (see blurByDepth).
		const dof =
			!this.ortho && dofActive(this.lighting?.post, postOn) && !!this.dofDown && !!this.dofBlur;
		// The Glow area view draws the place as the final output does, so it
		// lays the glow the same ways, moving and still, and outlines the
		// rectangle in whichever does (glowEdge).
		const asLit = mode === "lit" || mode === "glowArea";
		// The camera moving: the place drawn straight into the screen, and the
		// glow, made small and blurred before the place's pass ends, blended
		// over it at its end (glowAdd). No frame drawn into its own texture, and
		// none composited: Glow or Bloom alone cost the A12X 40 Hz in a corridor
		// that held 60 without (3 Dec 2026). At rest the frame is kept, so the
		// place is held (heldPlace), the composite laying the glow alike.
		// An SSREffect: the frame is kept for the next one's reflections, so
		// the place is drawn into its own texture, moving or still, and its
		// depth is kept to be read with it (keepSeen).
		// Only while a part that can reflect is drawn, or was a moment ago:
		// with none on screen no pixel reads the kept frame, and the frame is
		// drawn as without the effect (ssrShowing).
		const ssrOn = (litBits & FEATURE_BIT.ssr) !== 0 && this.seenReady() && this.ssrShowing();
		this.ssrKeeping = ssrOn;
		// A SketchbookEffect: the page is drawn from the composite's frame and
		// the place's depth, so the place is drawn into its own texture, moving
		// or still, and its depth kept (sketchbook.ts).
		const sketchAsked = this.sketchWanted(postOn) && !!this.compositeGroup;
		if (!sketchAsked && (this.sketch || this.sketchSized)) this.dropSketch();
		// Its passes are built away from the frame: until they are, nothing of
		// it is drawn, and the frame is the one drawn without it.
		const sketchBuilt = sketchAsked ? this.sketchReady() : null;
		const sketchOn = !!sketchBuilt;
		// A PainterlyEffect, where no page is asked for: the paint is laid from
		// the composite's frame and the place's depth, as a page is (painterly.ts).
		const paintAsked = !sketchAsked && this.paintWanted(postOn) && !!this.compositeGroup;
		if (!paintAsked && (this.paint || this.paintSized)) this.dropPaint();
		const paintBuilt = paintAsked ? this.paintReady() : null;
		const paintOn = !!paintBuilt;
		// A WeatherEffect's falling then drawn as ink over the page, not into the place.
		this.weatherInked = sketchOn && !!this.lighting?.post.sketchbook;
		// How far it paints Neon's glow itself (NeonBloom), the composite laying the rest.
		const bloomed = sketchOn
			? Math.min(1, Math.max(0, this.lighting?.post.sketchbook?.neonBloom ?? 0))
			: 0;
		const moveBase =
			!post &&
			!ssrOn &&
			!sketchOn &&
			!paintOn &&
			!still &&
			!this.holdGlowAlways &&
			this.samples === 1 &&
			asLit;
		// The camera moving with a DepthOfFieldEffect and nothing else to lay
		// after the place but the glow: the place drawn straight into the
		// canvas as without one, its pass ended to read it, and the depth of
		// field blended over it in a pass that then adds the glow (fsDofOver).
		// No frame drawn into its own texture and composited: that pass cost
		// the A12X 1.5 ms at Native (6 Dec 2026). At rest the frame is kept for
		// the place to be held, and the composite lays it.
		const dofOver =
			dof &&
			moveBase &&
			!lensFrame &&
			this.canvasRead &&
			!aaOn &&
			!up &&
			!heat &&
			!wire &&
			!tinted &&
			!this.probe &&
			!!this.dofOver &&
			!!this.compositeGroup &&
			(!glowing || !!this.glowAdd);
		const fastMove =
			glowing && moveBase && (!dof || dofOver) && !!this.glowAdd && !!this.compositeGroup;
		// The place the same from this view as in the last still frame, but for
		// what is drawn over it (heldPlace): no clouds drifting, no grass
		// swaying, no rain ringing wet surfaces.
		const placeStill =
			!cloudsDrift(this.lighting?.clouds) &&
			!this.grass.swaying() &&
			!(this.weatherCoverWanted() && weatherSplashes(this.lighting?.weather));
		// A test switch (restWaterTest): at rest over moving water, the place is
		// held as it was before its water, and the water and what is seen through
		// are drawn over it each frame, the waves changing nothing under them.
		// Without it a place with water in it was drawn whole for every frame at
		// rest, in view or not, about three quarters of the GPU's work
		// (24 Dec 2026). Not with an SSREffect, whose reflections show the waves,
		// nor TAA, whose frames are each drawn from a little aside.
		const restWater =
			(still || this.holdGlowAlways) &&
			featureOn(this.render.features, "restWaterTest") &&
			this.water.moving() &&
			placeStill &&
			this.samples === 1 &&
			asLit &&
			!heat &&
			!wire &&
			!tinted &&
			!this.probe &&
			!ssrOn &&
			!up &&
			aaPass !== "taa";
		// The place is drawn into its own texture first when anything is added
		// to it after: Neon's glow, or a post effect, or a depth of field not
		// blended over it; or a heatmap's colours; or for it to be held, as the
		// canvas cannot be copied to.
		const glow =
			(glowing && !fastMove) ||
			post ||
			(dof && !dofOver) ||
			heat ||
			ssrOn ||
			sketchOn ||
			paintOn ||
			restWater
				? this.compositeGroup
				: undefined;
		const q = this.device.queue;
		q.writeBuffer(
			this.postParams[2],
			0,
			new Float32Array([
				// Unused: the glow path marker's until canary.289.
				0,
				// The Glow area view: the rectangle outlined (glowEdge).
				mode === "glowArea" ? 1 : 0,
				// Less of it laid as a SketchbookEffect paints it as a bloom instead.
				glowing ? this.shape.gain * (1 - bloomed) : 0,
				sharesComposite(mode),
			]),
		);
		const widthNow = glowSpread(1, this.shape, this.screenHigh());
		if (this.glow && this.shapeSpread !== widthNow) {
			const { w, h, qw, qh } = this.glow;
			const spread = glowSpread(h, this.shape, this.screenHigh());
			// The narrow blur, then what takes it on to the wide one.
			const narrow = spread * GLOW_NARROW.width;
			const more = spread * Math.sqrt(GLOW_WIDE.width ** 2 - GLOW_NARROW.width ** 2);
			q.writeBuffer(this.postParams[0], 0, new Float32Array([1 / w, 0, 0, narrow]));
			q.writeBuffer(this.postParams[1], 0, new Float32Array([0, 1 / h, 0, narrow]));
			// The wide blur's own, a quarter of the view: its texels twice as wide.
			const moreQ = (more * qh) / h;
			q.writeBuffer(this.postParams[5], 0, new Float32Array([1 / qw, 0, 0, moreQ]));
			q.writeBuffer(this.postParams[6], 0, new Float32Array([0, 1 / qh, 0, moreQ]));
			this.shapeSpread = widthNow;
			this.glowBlurred = false;
		}
		// The grade, then the rectangle the composite lays the glow in: none
		// where this frame lays none.
		const grade = new Float32Array(12);
		grade.set(gradeBlock(this.lighting?.post, postOn));
		const laid = glowing && span ? span.reach : null;
		if (laid) grade.set([laid.x0, laid.y0, laid.x1, laid.y1], 8);
		q.writeBuffer(this.gradeBuffer, 0, grade);
		if (anyGlow && show.glow) this.glowShare = rectShare(laid, this.width, this.height);
		else this.glowShare = undefined;
		// The glow's source is drawn once the place is, against its depth: below.
		// After the glow, which clears the same depth for its own pass.
		// The lean path's small depth is for occlusion alone: none while nothing
		// is tested against it or the eye moves. The full path's is the main
		// pass's depth as well, and is drawn; only its image is left unmade.
		// On the full depth path, one sample a pixel: the depth drawn first in a
		// pass of its own with the glow (drawGlowFirst), and no split. With
		// occlusion's image to make, a camera at rest, that pass is the one it
		// is made from, in drawFar's place: it was left out there, and a still
		// frame, the one profiles time, drew the depth alone, then the place's
		// pass split before the images and Glass to copy it for the glow.
		const glowFirst =
			glowing &&
			sourced &&
			!held &&
			!lean &&
			this.samples === 1 &&
			!!glowPipes?.onDepth &&
			// A see-through Neon part behind Glass is hidden by it, which the
			// place's own depth cannot hold yet: see drawGlowGlass.
			!(this.clearGlows && this.glass.length > 0) &&
			mode !== "overdraw" &&
			mode !== "density";
		if (glowFirst) {
			this.drawGlowFirst(encoder);
			encoder = this.cut(encoder, "glowSources");
			// Moving: blurred now, to be blended over the place at its pass's end.
			if (fastMove) {
				this.blurGlow(encoder);
				encoder = this.cut(encoder, "glowBlur");
			}
		}
		const readBack =
			passes.occlusion &&
			(lean
				? this.occludable && !this.eyeMoving && this.drawFarSmall(encoder)
				: early &&
					(glowFirst
						? this.reduceFar(encoder, this.depth!, this.width, this.height, this.samples)
						: this.drawFar(encoder)));
		if (passes.occlusion) encoder = this.cut(encoder, "occlusion");
		// What reads the place's depth once its pass ends: a Highlight with
		// DepthMode Occluded; and past the glow, beams and particles at half
		// size, and handles and selection lines hidden behind parts, drawn in
		// a pass of their own. With none, the depth stays in the GPU's tile
		// memory, never written out and read back.
		// The depth of field reads it once the pass ends, but nothing in the
		// composite's pass does: there it is cleared, not loaded, unless
		// something else wants it, as with no depth of field. Blended over the
		// place instead (dofOver), the handles and selection lines drawn in the
		// place's pass without it are drawn after it, against the depth.
		// Particle resolution Half: beams and particles drawn at half size once
		// the place's pass ends, in every lit view, glow or none, moving or
		// still (see halfFxOver); only where the last frame drew any, so a
		// view with none splits no pass for them. Automatic: by the last
		// frame's cover (particleHalfNow).
		const fxDrawn = (this.effects?.last.quads ?? 0) > 0;
		const halfFx =
			this.particleHalfNow() &&
			!wire &&
			mode !== "overdraw" &&
			mode !== "density" &&
			this.probe !== "depth" &&
			fxDrawn &&
			this.halfFxReady();
		if (fxDrawn && (this.particleHalf || this.particleAuto)) {
			if (halfFx) this.particleFrames.half++;
			else this.particleFrames.full++;
		}
		if (halfFx) this.redrawn.particlesHalf++;
		const depthPast =
			maskDepth ||
			halfFx ||
			(!!glow && (this.adornDepth || !!this.grid || this.marks.testsDepth)) ||
			(dofOver && (this.adornDepth || !!this.grid || this.marks.testsDepth));
		const depthAfter = depthPast || dof || ssrOn || sketchOn || paintOn;
		// What the composite's pass loads: cleared where only the depth of field
		// read it with its test switch on (dofDepthTest), loaded as before without.
		const depthLater = dofTests.depth ? depthPast : depthAfter;
		// The glow's source is drawn against the solid parts' depth alone, as it
		// was when it drew them itself, and Glass laid over it (drawGlowGlass); a Texture over
		// Neon is laid over its glow after (veilImages), its part a lift behind
		// it. So with either to draw, the place's pass ends once the solid parts
		// are in and is taken up again, its samples kept between (see glowBeforeCovers).
		const images = show.images && !heat;
		if (sourced && !held && this.frameVp) {
			this.glowHeldVp.set(this.frameVp);
			this.glowHeldRect = span?.reach ?? null;
			this.glowHeldLean = lean;
			// Drawn with another set's pipelines while its own compile: drawn
			// again with them, not held as it is.
			this.glowHeld = glowing && !!glowPipes?.exact;
		} else if (!sourced) this.glowHeld = false;
		// Moving on the lean path: split after the solid parts, the glow's
		// source drawn and blurred there, so it is ready by the pass's end.
		const glowSplit =
			glowing &&
			sourced &&
			!held &&
			!glowFirst &&
			(fastMove || images || (show.seeThrough && this.glass.length > 0));
		// Half-size effects with no frame of the place's own to lay them over:
		// laid over the screen in the place's pass taken up again (halfFxOver).
		const halfOver = halfFx && !glow;
		// The place's depth kept once its pass ends: see the pass below.
		const placeDepthStore = depthAfter || (sourced && !held && !glowFirst);
		// A MistEffect, once its pipeline is built: laid over the place once its
		// see-through parts are in, before its beams and particles, reading the
		// place's depth, which is kept for it. Where the place is drawn into a
		// frame of its own, one sample a pixel, and no beams or particles are
		// drawn in its pass, once that pass ends (mistLaid); else the pass is
		// ended for it, its samples kept, and taken up again (mistOver), which
		// on a tiled GPU stores and loads the frame once more.
		const mistPipe =
			asLit &&
			!heat &&
			!wire &&
			!tinted &&
			!this.ortho &&
			!this.probe &&
			mistShown(this.lighting?.mist) &&
			// None under water: it lies on the ground in the open.
			!this.water.isUnder(camera.eye)
				? this.mistPipeNow()
				: null;
		const mistNow = !!mistPipe && !!this.frameVp;
		const mistAfter = mistNow && !!glow && this.samples === 1 && !(fxDrawn && !halfFx);
		const mistSplit = mistNow && !mistAfter;
		// Counted for the Profiler's Live view: how this frame lays its glow.
		if (anyGlow && show.glow) {
			const counts = this.glowFrames;
			if (!glowing) {
				counts.none++;
				counts.why = !glowPipes
					? "its pipelines still building"
					: !sourced
						? "nothing glowing within reach"
						: !this.glow
							? "no glow targets"
							: this.probe
								? "a profile's probe"
								: "a view other than the final output";
			} else if (fastMove) {
				counts.moving++;
				if (!glowFirst && !glowSplit) counts.noSource++;
			} else counts.laidAfter++;
		}
		// The place held as the last still frame left it, before its beams and
		// particles: a frame drawn for them alone (still), from the same view
		// and depth path, with nothing since that changes the place (no setter,
		// no map, cube face or grid drawn again, every pipeline built). Only
		// the effects are drawn over it, then the glow and the rest as ever.
		// At rest with particles alive, every frame drew the whole place again
		// the same: about 13 ms of an A12X's GPU at Native (2 Dec 2026). Into
		// the offscreen frame alone (glow or post effects), one sample a pixel.
		const holdable =
			!!glow &&
			this.samples === 1 &&
			asLit &&
			!heat &&
			!wire &&
			!tinted &&
			!this.probe &&
			// A pass over the frame reads the composite, not the place: allowed
			// for the switch, and otherwise left as it was measured.
			(!aaOn || restWater) &&
			!up &&
			!!this.frame &&
			!!this.depth &&
			!!this.frameVp &&
			// Its reflections are a frame behind what they reflect: held only
			// once two frames from this view have been kept, so they are this view's.
			(!ssrOn || this.ssrSeenStill >= 2) &&
			placeStill &&
			// Moving waves are drawn again each frame, the place under them with
			// them, unless it is held without them.
			(restWater || !this.water.moving());
		const work = this.placeWorkNow();
		const resting = still || this.holdGlowAlways;
		const placeHeld =
			holdable &&
			resting &&
			this.placeHeld &&
			!this.genericFrame &&
			this.placeDry === restWater &&
			this.placeLean === lean &&
			this.placeWork === work &&
			sameMatrix(this.frameVp!, this.placeVp) &&
			(!sourced || held);
		// Nor kept under moving water while parts are still hidden by another
		// view's depth (occlusionStale), as it would go on being shown so.
		const capture =
			holdable &&
			resting &&
			!placeHeld &&
			!this.genericFrame &&
			!this.depthMeasured &&
			!(restWater && this.occlusionStale);
		if (!placeHeld && !capture) this.placeHeld = false;
		// Terrain's Clouds: their layer drawn before the place's pass, for its sky to lay over.
		const cloudOver =
			!placeHeld && show.sky && show.clouds && !heat && !wire && !this.water.hidesSky(camera.eye)
				? this.cloudLayer(encoder, show.cloudDetail)
				: null;
		if (!placeHeld) this.cloudsLaid = !!cloudOver;
		let pass: GPURenderPassEncoder;
		if (placeHeld) {
			pass = this.heldPlace(encoder, depthAfter || mistNow);
			if (restWater) this.drawCovers(pass, camera.eye, lit, heat);
			if (mistSplit)
				pass = this.mistOver(
					encoder,
					pass,
					viewOf(this.frame!),
					camera,
					mistPipe,
					depthAfter,
					false,
				);
			this.fxLater = halfFx;
			if (!this.fxLater) this.drawEffects(pass, camera);
		} else {
			pass = encoder.beginRenderPass({
				timestampWrites: this.stamp("scene"),
				colorAttachments: [
					{
						...(glowSplit
							? this.kept(fastMove ? screen : viewOf(this.frame!))
							: this.into(glow ? viewOf(this.frame!) : screen)),
						// Its samples kept for the pass taken up again (halfFxOver, mistOver).
						...((halfOver || mistSplit) && this.samples > 1 ? { storeOp: "store" as const } : {}),
						clearValue: heat
							? { r: 0, g: 0, b: 0, a: 1 }
							: wire
								? { r: 0.06, g: 0.07, b: 0.09, a: 1 }
								: show.sky
									? { r: 0.56, g: 0.71, b: 0.86, a: 1 }
									: { r: 0.16, g: 0.17, b: 0.19, a: 1 },
						loadOp: "clear",
					},
				],
				depthStencilAttachment: {
					view: viewOf(this.depth!),
					depthClearValue: 0,
					depthLoadOp: load || glowFirst ? "load" : "clear",
					// Kept for the glow's source too, which is drawn against it after:
					// not where it was drawn first (glowFirst), which stored a depth
					// nothing read (glow review item 2).
					depthStoreOp: placeDepthStore || capture || mistNow ? "store" : "discard",
				},
			});
			pass.setBindGroup(0, this.bind);
			if (show.sky && !heat && !wire) {
				if (cloudOver) {
					pass.setPipeline(cloudOver.pipeline);
					pass.setBindGroup(1, cloudOver.group);
				} else pass.setPipeline(this.skyPipeline);
				pass.draw(3);
			}
			if (wire) {
				// Built the first time it is drawn with (deferPipeline): none drawn till then.
				if (this.wire) {
					pass.setPipeline(this.wire);
					this.wires(
						pass,
						show.seeThrough ? [...this.draws, ...this.glass, ...this.clear] : this.draws,
					);
					this.wires(pass, this.waterParts());
				}
				// The wireframe is the place's shapes alone: no effects, and nothing to animate.
				this.drawEffects(pass, camera);
			} else if (mode === "overdraw") {
				this.drawOverdraw(pass, camera);
			} else if (mode === "density") {
				this.drawDensity(pass);
				// None drawn: the parts alone; this only clears the last frame's count.
				this.drawEffects(pass, camera);
			} else if (this.probe === "depth") {
				// A profile's: the parts' depth alone, no colour worked out for any pixel.
				pass.setPipeline(this.solidDepth);
				this.solids(pass);
				this.drawFades(pass, null, true);
			} else {
				// The solid parts' depth, unless occlusion's pass has drawn it, or
				// the lean path shades and tests depth in one draw.
				if (!load && !lean && !glowFirst) {
					pass.setPipeline(this.solidDepth);
					this.solids(pass);
				}
				// The meshes fading in, and their boxes: their screen door into the
				// depth before the solid parts are shaded, unless drawFar or
				// drawGlowFirst drew it with theirs; shaded after them.
				if (!load && !glowFirst) this.drawFades(pass, null, true);
				// Parts wholly inside the light grid, filled or not, with pipelines that read it
				// alone; the rest, and every part until those are built, as they were.
				// A draw with no chunks (culling off) is left to the rest, whole.
				// And parts no light reaches with no light objects' code at all.
				const grid = this.gridOnlyBox ? this.gridOnlyFor(litBits) : null;
				const pick = (p: SolidPair | null) => {
					const use = p ?? lit;
					return lean ? use.solidWrite : use.solid;
				};
				// Terrain with its own texture lookups once they are built (see
				// terrainPairFor); with the parts' until then.
				const terrainPipes = this.terrainOwn.size > 0 ? this.terrainPairNow(litBits) : null;
				const parts = terrainPipes ? this.steadyParts() : this.steady;
				if (this.runsGrid.size === 0 && this.runsDark.size === 0) {
					this.setLit(pass, pick(this.gridOnlyAll || this.gridOnlyForced ? grid : null));
					this.solids(pass, parts);
				} else {
					this.setLit(pass, pick(grid));
					this.solids(pass, parts, false, this.runsGrid, true);
					this.setLit(pass, pick(this.darkFor(litBits)));
					this.solids(pass, parts, false, this.runsDark, true);
					// The rest, and every draw no group has (one with no chunks), whole.
					this.setLit(pass, pick(null));
					this.solids(pass, parts, false, this.runsRest);
				}
				if (terrainPipes) this.drawTerrain(pass, litBits, terrainPipes, lean);
				if (pagedGrass.length > 0) this.drawPagedGrass(pass, litBits);
				this.litGroup(pass, lit.solid);
				this.drawFades(pass, lit.solid, false);
				// The place's own group again, for all that is drawn after the parts.
				this.litDone(pass);
				this.count(this.draws);
				if (glowSplit)
					({ pass, encoder } = this.glowBeforeCovers(
						encoder,
						pass,
						depthAfter || capture || mistNow,
						fastMove ? screen : viewOf(this.frame!),
						fastMove,
						mistSplit && this.samples > 1,
					));
				// The images, the see-through parts' too, before any see-through
				// part, and into the depth where mostly opaque: one in front blends
				// over them, one behind is hidden, and their own part, a lift
				// behind them, stays under them. Drawn after them all, an image on
				// a see-through part showed through every see-through part nearer.
				if (images) {
					// With the clouds' shadows, the images' own group: see ownGroupOf.
					this.litGroup(pass, lit.image);
					this.drawImages(pass, "solid", camera.eye, lit.image);
					this.drawImages(pass, "seeThrough", camera.eye, lit.image);
					this.litDone(pass);
				}
				// The place as it is now, kept for the still frames after: before
				// its water where that goes over it anew each time (restWater), else
				// with all but its effects. See heldPlace.
				const keep = () => {
					// Its depth on past the pass for what reads it then, the glow's
					// source among it where that is drawn after (drawGlow).
					const glowAfter = sourced && !held && !glowSplit && !glowFirst;
					const depthOn = depthAfter || mistNow || glowAfter;
					pass = this.keepPlace(encoder, pass, depthOn, lean, work, restWater);
				};
				if (capture && restWater) keep();
				this.drawCovers(pass, camera.eye, lit, heat);
				if (capture && !restWater) keep();
				// A MistEffect over the place and what is seen through, before its effects.
				if (mistSplit)
					pass = this.mistOver(
						encoder,
						pass,
						glowSplit && fastMove ? screen : glow ? viewOf(this.frame!) : screen,
						camera,
						mistPipe,
						placeDepthStore,
						halfOver && this.samples > 1,
					);
				// Beams and particles, over everything see-through, farthest first:
				// here, or at half size: once the pass ends, over the frame the
				// composite reads (drawHalfEffects); else over the screen, the
				// pass ended and taken up again here (halfFxOver).
				this.fxLater = halfFx && !!glow;
				if (halfOver) pass = this.halfFxOver(encoder, pass, camera, screen, placeDepthStore);
				else if (!this.fxLater) this.drawEffects(pass, camera);
				// Moving: the glow over the place, beams and particles, as the composite lays it.
				// Inside the glow's rectangle alone: past it there is none to lay.
				// Its time stays in the place's stage: a pass of its own would
				// store and load the whole frame for it, which it never does in use.
				// With the depth of field blended over the place, after it (dofOver).
				if (fastMove && !dofOver) this.addGlow(pass, span);
			}
		}
		// The depth of field blended over the place drawn into the canvas: the
		// place's pass ended to read it, then taken up again for the depth of
		// field, the glow over it as the moving frames add it, and what marks
		// the place. Its passes and this one are the depth of field's stage.
		if (dofOver) {
			pass.end();
			encoder = this.cut(encoder, "place");
			const dofLaid = this.blurByDepth(encoder, camera, dofTests.slight, canvasView);
			pass = encoder.beginRenderPass({
				timestampWrites: this.stamp("post"),
				colorAttachments: [{ view: screen, loadOp: "load", storeOp: "store" }],
				depthStencilAttachment: {
					view: viewOf(this.depth!),
					depthClearValue: 0,
					depthLoadOp: depthPast ? "load" : "clear",
					depthStoreOp: maskDepth ? "store" : "discard",
				},
			});
			if (dofLaid && this.dofOver && this.compositeGroup && this.dofGroup) {
				pass.setPipeline(this.dofOver);
				pass.setBindGroup(0, this.compositeGroup);
				pass.setBindGroup(1, this.dofGroup);
				pass.draw(3);
			}
			if (fastMove) this.addGlow(pass, span);
			pass.setBindGroup(0, this.bind);
		}
		// The glow is part of the place, added once the place is drawn; what
		// marks the place goes over it, against the place's own depth.
		let pageLaid = false;
		let paintLaid = false;
		if (glow) {
			pass.end();
			if (mistAfter) this.mistPass(encoder, viewOf(this.frame!), camera, mistPipe);
			if (this.fxLater) {
				this.fxLater = false;
				this.drawHalfEffects(encoder, camera);
			}
			encoder = this.cut(encoder, "place");
			// A held place is the kept frame's own, but for its effects: not kept again.
			if (ssrOn && !placeHeld) {
				this.keepSeen(encoder, camera);
				encoder = this.cut(encoder, "ssrFrame");
			}
			if (glowing) {
				// Its see-through parts sorted by the place's pass, for this frame's eye.
				// Held: its full-size source as it was, made small again for the blur.
				// Held: made small and blurred again only where the blur's targets
				// do not hold it so already (glowBlurred).
				const blurred = held && this.glowBlurred;
				if (!held && !glowSplit && !glowFirst) {
					this.drawGlow(encoder);
					encoder = this.cut(encoder, "glowSources");
				}
				if (!blurred) {
					this.blurGlow(encoder);
					encoder = this.cut(encoder, "glowBlur");
				}
			}
			// The depth of field before a BlurEffect, and a stage of its own.
			const dofLaid = dof && this.blurByDepth(encoder, camera, dofTests.slight);
			if (dofLaid) encoder = this.cut(encoder, "depthOfField");
			if (post) this.blurTheFrame(encoder);
			// With a SketchbookEffect the composite goes into a frame of its own
			// for the page to be drawn from, and the depth is kept past it.
			const drawnBy = sketchOn ? this.lighting?.post.sketchbook : undefined;
			const sketch =
				drawnBy && sketchBuilt && this.frameVp
					? { ...sketchBuilt, sized: this.sketchSizedNow() }
					: null;
			// A PainterlyEffect the same way: its frame, and the depth kept.
			const paintedBy = paintOn ? this.lighting?.post.painterly : undefined;
			const painted =
				paintedBy && paintBuilt && this.frameVp
					? { ...paintBuilt, sized: this.paintSizedNow() }
					: null;
			pass = encoder.beginRenderPass({
				timestampWrites: this.stamp("post"),
				colorAttachments: [
					{
						...this.into(
							sketch ? viewOf(sketch.sized.frame) : painted ? viewOf(painted.sized.frame) : screen,
						),
						clearValue: { r: 0, g: 0, b: 0, a: 1 },
						loadOp: "clear",
					},
				],
				depthStencilAttachment: {
					view: viewOf(this.depth!),
					depthClearValue: 0,
					depthLoadOp: depthLater || sketch || painted ? "load" : "clear",
					depthStoreOp: maskDepth || sketch || painted ? "store" : "discard",
				},
			});
			// A blur not gathered (dofSlightTest) is laid by the composite that reads
			// the half-size or quarter-size frame: POST's own reads the gathered one.
			const notGathered = dofLaid && (this.dofTestNow & DOF_TEST.slight) !== 0;
			// A ColorGradingEffect's Retro: the composite with it laid in, once built.
			const retro = postOn && this.lighting?.post.tonemapper === "Retro";
			if (retro) this.askRetro();
			pass.setPipeline(
				notGathered && this.dofComposite
					? this.dofComposite
					: retro && this.retroComposite
						? this.retroComposite
						: this.composite,
			);
			pass.setBindGroup(0, glow);
			pass.setBindGroup(1, dofLaid && this.dofGroup ? this.dofGroup : this.dofOff);
			pass.draw(3);
			if (sketch && drawnBy && this.frameVp) {
				// The composite's pass ends here, and the page's steps read what
				// it drew and the depth; the page itself is then the first thing
				// in the pass the selection's lines and the handles are drawn in,
				// so they lie over it as they do over any frame. A stage of its
				// own from here, the selection's lines and the handles with it.
				pass.end();
				encoder = this.cut(encoder, "composite");
				pageLaid = true;
				// The picked parts' mask: for what alone is painted or is left alone, and for an edge fade from them.
				const fromPicked = drawnBy.edgeFadeShape === "Selection" && drawnBy.edgeFade > 0;
				const kept =
					drawnBy.selection !== "None" || fromPicked
						? this.drawKept(encoder, sketch, sketch.sized)
						: null;
				const drawnAt = this.paintClock();
				const steps = paintSteps(drawnAt, this.sketchAt);
				this.sketchAt = drawnAt;
				this.sketchMoving = paintMoving(this.sketchMoving, cameraMoved, steps);
				if (!cameraMoved && this.sketchMoving > 0) this.onRedraw?.();
				const pageBy = sketchbookSettings(drawnBy);
				// Each part's slot, where it has a look of its own or is left alone,
				// and each pixel's; and the lines shaped along their edges, where
				// any part's line controls are not the edges' own whole lines.
				const slotted = this.sketchSlotsNow(pageBy);
				const partSlots = this.drawSlots(encoder, sketch, sketch.sized, slotted);
				const lines = this.strokesFor(sketch.sized, slotted);
				// And the clouds that hold a SketchbookStyle, in the sky's pixels.
				const inked = this.cloudInkFor(sketch.sized, slotted, pageBy, camera.eye, partSlots);
				const slots = inked?.slots ?? partSlots;
				this.sketchStyleStats = slotted
					? {
							looks: slotted.table.looks,
							over: slotted.overParts,
							overLooks: slotted.table.over,
							stroked: lines ? slotted.strokedParts : 0,
							joined: lines ? slotted.joined : 0,
						}
					: null;
				// Neon's glow, where this frame has one, for the page to paint as a bloom.
				const bloom =
					bloomed > 0 && glowing && laid && this.glow
						? {
								narrow: viewOf(this.glow.a),
								wide: viewOf(this.glow.c),
								gain: this.shape.gain,
								rect: [laid.x0, laid.y0, laid.x1, laid.y1] as const,
							}
						: null;
				// A boil steps by the clock: this frame is its step's drawing, and
				// the next step's is asked for when it is due. Nothing boiling, no
				// clock is read and no frame asked for.
				const boil = Math.max(pageBy.boil, slotted?.table.boil ?? 0);
				const time = boil > 0 ? this.sketchClock() / 1000 : 0;
				const wait = sketchbookBoilWait({ boil, boilRate: pageBy.boilRate }, time);
				clearTimeout(this.sketchTimer);
				this.sketchTimer =
					wait === null ? undefined : setTimeout(() => this.onRedraw?.(), wait + 1);
				const trial = this.render.features;
				// Half size where a PainterlyEffect's paint is: a tall touch screen's own pixels.
				const tablet = (this.quality.painterly?.scale ?? 1) < 1 && this.height > PAINTERLY_TALL;
				sketch.passes.trial = {
					small: paintTestOn(trial, "oilSmallTest"),
					half: tablet && paintTestOn(trial, "oilHalfTest"),
				};
				sketch.passes.prepare(
					encoder,
					{
						colour: viewOf(sketch.sized.frame),
						depth: viewOf(this.depth!),
						// The sun's own maps, as the place's pass read them this frame.
						sun: {
							maps: this.sunMaps.createView({ dimension: "2d-array" }),
							block: this.cascadeUniform,
							compare: this.skyCompare,
						},
					},
					pageBy,
					{
						viewProjection: this.frameVp,
						eye: camera.eye,
						sun: this.lighting.sun,
						width: this.width,
						height: this.height,
						moving: this.sketchMoving,
						steps,
						sky: this.skyAbove,
						focus:
							drawnBy.focusLines > 0
								? sketchbookFocus(this.selectionBoxes, this.frameVp, this.width, this.height)
								: null,
						time,
					},
					kept ? { mask: kept } : null,
					() => this.stamp("post"),
					sketch.sized.targets,
					slots || bloom || lines
						? {
								slots,
								glow: bloom,
								block: slotted?.table.block ?? null,
								lines,
								clouds: inked?.ink ?? null,
							}
						: null,
				);
				if (sketch.passes.drew.small) this.paintTestNow.push("oilSmallTest");
				if (sketch.passes.drew.half) this.paintTestNow.push("oilHalfTest");
				pass = encoder.beginRenderPass({
					timestampWrites: this.stamp("post"),
					colorAttachments: [
						{
							...this.into(screen),
							clearValue: { r: 0, g: 0, b: 0, a: 1 },
							loadOp: "clear",
						},
					],
					depthStencilAttachment: {
						view: viewOf(this.depth!),
						depthLoadOp: "load",
						depthStoreOp: maskDepth ? "store" : "discard",
					},
				});
				sketch.passes.lay(pass);
				// A WeatherEffect's rain and snow in the page's ink: see drawWeather.
				this.drawWeather(pass, camera, "ink");
			} else if (painted && paintedBy && this.frameVp) {
				// As a page: the composite's pass ends here, the effect's steps read
				// what it drew and the depth, and the paint is the first thing in
				// the pass the selection's lines and the handles are drawn in.
				pass.end();
				encoder = this.cut(encoder, "composite");
				paintLaid = true;
				const maps = this.sunMaps;
				if (maps && this.paintSun?.of !== maps)
					this.paintSun = { of: maps, view: maps.createView({ dimension: "2d-array" }) };
				const paintedAt = this.paintClock();
				painted.passes.tight = paintTestOn(this.render.features, "strokesTightTest");
				const laidPaint = painted.passes.prepare(
					encoder,
					{
						colour: viewOf(painted.sized.frame),
						depth: viewOf(this.depth!),
						sun:
							maps && this.paintSun
								? { maps: this.paintSun.view, block: this.cascadeUniform, compare: this.skyCompare }
								: null,
					},
					paintedBy,
					{
						viewProjection: this.frameVp,
						eye: camera.eye,
						sun: this.lighting.sun,
						width: this.width,
						height: this.height,
						steps: paintSteps(paintedAt, painted.sized.at),
					},
					painted.sized.targets,
					() => this.stamp("post"),
				);
				if (laidPaint) painted.sized.at = paintedAt;
				if (painted.passes.drewTight) this.paintTestNow.push("strokesTightTest");
				pass = encoder.beginRenderPass({
					timestampWrites: this.stamp("post"),
					colorAttachments: [
						{
							...this.into(screen),
							clearValue: { r: 0, g: 0, b: 0, a: 1 },
							loadOp: "clear",
						},
					],
					depthStencilAttachment: {
						view: viewOf(this.depth!),
						depthLoadOp: "load",
						depthStoreOp: maskDepth ? "store" : "discard",
					},
				});
				painted.passes.lay(pass);
			}
			pass.setBindGroup(0, this.bind);
		}
		if (this.grid) this.drawGrid(pass, camera);
		if (this.adornList.length > 0) this.drawAdornments(pass, camera);
		if (this.frameVp)
			this.marks.draw(pass, this.marksFrame(this.frameVp, camera), !this.hideBehind);
		pass.end();
		if (aaOn) this.antialiasPasses(encoder, final);
		// The silhouette's mask before Highlights' pass lets the depth go; its line over them.
		if (this.silhouette) this.drawSilhouetteMask(encoder, hlOn);
		if (hlOn) this.drawHighlights(encoder, final);
		if (this.silhouette) this.drawSilhouetteOver(encoder, final);
		let last: Stage = pageLaid
			? "sketchbook"
			: paintLaid
				? "painterly"
				: glow
					? "composite"
					: dofOver
						? "depthOfField"
						: "place";
		if (up) {
			this.stampsAre(last);
			encoder = this.cut(encoder, last);
			this.upscalePasses(encoder, pictureView, upStep);
			last = "upscale";
		}
		if (lensFrame)
			this.lensPass(encoder, canvasView, lensFrame, {
				moved: cameraMoved,
				paged: pageLaid,
				glow: glowing && laid && this.glow ? { tex: this.glow.c, rect: laid } : null,
			});
		if (pencil && this.depth) {
			const { width, height } = recFrame ?? shown;
			const frame = this.pencilFrame(camera, width, height);
			this.pencilNear = { near: camera.near, far: camera.far, ortho: camera.ortho };
			const look = keptView ? pencil : { ...pencil, keeps: false };
			if (frame) this.pencilGpu?.draw(encoder, canvasView, this.depth, look, frame);
			if (frame && keptView) {
				this.pencilGpu?.over(encoder, shown.createView(), this.depth, pencil, frame);
				this.pencilOn = frame;
			}
		}
		if (toShown) this.recordPass(encoder, toShown.frame, toShown.shown);
		const videoRead = toShown && this.recRead?.encode(this.device, encoder, toShown.frame);
		this.stampsAre(last);
		const read = this.readStamps(encoder);
		this.device.queue.submit([encoder.finish()]);
		videoRead?.();
		if (clock) {
			clock.submitted(last, this.device.queue.onSubmittedWorkDone());
			clock.end();
		}
		this.watchDofTests();
		this.paintedLast = pageLaid || paintLaid;
		if (this.restsPainted()) this.paintTestNow.push("paintRestTest");
		this.watchPaintTests();
		read?.();
		if (readBack) this.readFar();
		this.lastTally = this.tally;
		this.runs.clear();
		this.cpuMs = performance.now() - started;
		this.cpuSteps = {
			effects: this.cpuEffects,
			culling: this.cpuCulling,
			...(this.effects && this.cpuEffects > 0 ? { fx: this.effects.steps() } : {}),
		};
	}

	/**
	 * What lies over the solid parts and their images: see-through Glass
	 * first, into the depth, so terrain's water behind it is not drawn, as in
	 * Studio's screen captures of Glass over a sea, which show the sky and the
	 * sea bed through it and no water; then the water, and the rest of what is
	 * seen through, so a part over the water blends over it. In a heatmap,
	 * each layer's own share.
	 */
	private drawCovers(
		pass: GPURenderPassEncoder,
		eye: number[],
		lit: Record<LitKind, GPURenderPipeline>,
		heat: boolean,
	): void {
		const seeThrough = passesOf(this.render.features).seeThrough;
		if (heat) {
			if (this.render.mode === "cost") this.drawWaterShare(pass, eye);
			// Each see-through layer adds its own share, Glass's included:
			// once its pipeline is built (deferPipeline).
			if (!seeThrough || !this.heatAdded) return;
			pass.setPipeline(this.heatAdded);
			this.solids(pass, this.glass);
			this.solids(pass, this.clear);
			this.count(this.glass);
			this.count(this.clear);
			return;
		}
		if (seeThrough && this.glass.length > 0) {
			pass.setPipeline(this.glassDepth);
			this.solids(pass, this.glass);
			if (this.glassTint) {
				pass.setPipeline(this.glassTint);
				this.solids(pass, this.glass);
			}
			this.setLit(pass, lit.glassBlended);
			this.solids(pass, this.glass);
			this.litDone(pass);
			this.count(this.glass);
		}
		this.drawWater(pass, eye);
		if (!seeThrough) return;
		if (this.clear.length > 0) {
			this.sortClear(eye);
			this.setLit(pass, lit.blended);
			this.solids(pass, this.clear);
			this.litDone(pass);
			this.count(this.clear);
		}
	}

	settled(): Promise<void> {
		return this.device.queue.onSubmittedWorkDone();
	}

	/**
	 * Profiling, stage by stage: see `profile.ts`. Each stage's commands are
	 * submitted on their own, and the queue says when each is done. The sky,
	 * the parts, the images and the effects share one pass here, so they are
	 * one stage; the steps sweep tells them apart.
	 */
	private clock: QueueClock | null = null;
	/** While profiled: the sun's maps on their own cadence, as in use (see setProfiling). */
	private profileCadence = false;
	private gpuName = "";
	/** Whether the page's device reads ASTC textures: see compressImage. */
	private astcOk = false;
	/** Whether the page's device draws into rg11b10ufloat: see hdrTargetFormat. */
	private hdr32Ok = false;
	/** Settings' Texture compression: Decals and Textures as ASTC where the device reads it (compressImage). Set before start. */
	compressImages = true;

	setProfiling(sink: StageSink | null, gpu: StageSink | null = null, cadence = false): void {
		this.clock = sink ? new QueueClock(sink) : null;
		this.profileCadence = cadence;
		// The GPU's times alone (no sink) leave the frame in one submission.
		this.gpuSink = this.timing ? gpu : null;
	}

	finished(): Promise<void> {
		return this.device.queue.onSubmittedWorkDone();
	}

	private probe: Probe | null = null;

	setProbe(probe: Probe | null): boolean {
		this.probe = probe;
		return true;
	}

	/** A profile's empty frame: the targets cleared and resolved to the screen, nothing drawn. */
	private drawEmpty(
		encoder: GPUCommandEncoder,
		started: number,
		target: GPUTextureView,
		upTo: GPUTextureView | null,
		toShown: { frame: GPUTexture; shown: GPUTexture } | null = null,
	): void {
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [
				{
					...this.into(target),
					clearValue: { r: 0.16, g: 0.17, b: 0.19, a: 1 },
					loadOp: "clear",
				},
			],
			depthStencilAttachment: {
				view: viewOf(this.depth!),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "discard",
			},
		});
		pass.end();
		if (upTo) this.upscalePasses(encoder, upTo, { fresh: true, settled: false, moving: false });
		if (toShown) this.recordPass(encoder, toShown.frame, toShown.shown);
		const videoRead = toShown && this.recRead?.encode(this.device, encoder, toShown.frame);
		this.device.queue.submit([encoder.finish()]);
		videoRead?.();
		if (this.clock) {
			this.clock.submitted("place", this.device.queue.onSubmittedWorkDone());
			this.clock.end();
		}
		this.lastTally = this.tally;
		this.cpuMs = performance.now() - started;
		this.cpuSteps = {
			effects: this.cpuEffects,
			culling: this.cpuCulling,
			...(this.effects && this.cpuEffects > 0 ? { fx: this.effects.steps() } : {}),
		};
	}

	deviceFacts(): {
		gpu: string;
		timers: boolean;
		samples: number;
		half?: boolean;
		glowHalf?: boolean;
		astc?: boolean;
		hdr32?: boolean;
	} {
		return {
			gpu: this.gpuName,
			astc: this.astcOk,
			hdr32: this.hdr32Ok,
			timers: !!this.timing,
			samples: this.samples,
			half: this.halfOn,
			glowHalf: this.glowHalf(),
		};
	}

	/**
	 * Ends a stage: the passes timed since the last cut are put to it, so
	 * the GPU's own times come by stage (an A/B's, a profile's); while
	 * profiling, what it encoded is submitted too, and drawing goes on in a
	 * new encoder.
	 */
	private cut(encoder: GPUCommandEncoder, stage: Stage): GPUCommandEncoder {
		this.stampsAre(stage);
		const clock = this.clock;
		if (!clock) return encoder;
		this.device.queue.submit([encoder.finish()]);
		clock.submitted(stage, this.device.queue.onSubmittedWorkDone());
		return this.device.createCommandEncoder();
	}

	/** The place's Beams and ParticleEmitters: see `effectsGpu.ts`. */
	private effects?: GpuEffects;

	private drawEffects(pass: GPURenderPassEncoder, camera: Camera, half = false): void {
		// A WeatherEffect's falling, before the place's own effects: see drawWeather.
		this.drawWeather(pass, camera, half ? "half" : "full");
		const fx = this.effects;
		if (!fx) return;
		const show = passesOf(this.render.features);
		const on = { beams: show.beams, particles: show.particles };
		const simulating = performance.now();
		// Beams and particles past the render distance are not drawn, as parts are not.
		fx.reach = this.quality.distance;
		fx.cover = this.particleAuto;
		fx.draw(
			pass,
			camera,
			this.width,
			this.height,
			this.lighting && this.water.underLight(this.lighting, camera.eye),
			this.render,
			on,
			performance.now() / 1000,
			half,
		);
		this.cpuEffects += performance.now() - simulating;
		if (fx.last.draws === 0) return;
		pass.setBindGroup(0, this.bind);
		this.tally.draws += fx.last.draws;
		this.tally.triangles += fx.last.quads * 2;
	}

	// -- Particle resolution's half-size layer ---------------------------------------

	/** Particle resolution Half: effects drawn at half size, where the frame has a glow pass. */
	private particleHalf = false;
	/** This frame's effects are left for drawHalfEffects. */
	private fxLater = false;
	private fxLayer: GPUTexture | null = null;
	private fxLayerDepth: GPUTexture | null = null;
	private fxDepthPipe: GPURenderPipeline | null = null;
	private fxDepthSamples = 0;
	private fxUpPipe: GPURenderPipeline | null = null;
	/** The layer laid over in the place's pass taken up again (halfFxOver): its samples, against its depth. */
	private fxOverPipe: GPURenderPipeline | null = null;
	private fxOverSamples = 0;

	setParticleHalf(on: boolean): void {
		if (on === this.particleHalf) return;
		this.particleHalf = on;
		if (!on && !this.autoHalf.half) this.dropFxLayer();
		this.onRedraw?.();
	}

	/** Particle resolution Automatic: see particleAuto.ts. Its cover estimated by the effects each frame. */
	private particleAuto = false;
	private autoHalf = new ParticleAuto();
	/** Frames with effects drawn, at half size and at full, while Half or Automatic: RenderStats.particleFrames. */
	private particleFrames = { half: 0, full: 0 };

	setParticleAuto(on: boolean): void {
		if (on === this.particleAuto) return;
		this.particleAuto = on;
		this.autoHalf.reset();
		if (!on && !this.particleHalf) this.dropFxLayer();
		this.onRedraw?.();
	}

	/**
	 * Whether this frame draws the effects at half size, as Particle
	 * resolution says: Half, or Automatic by the last frame's cover. Called
	 * once a frame. Automatic going back to full size gives the layer back.
	 */
	private particleHalfNow(): boolean {
		if (this.particleHalf) return true;
		if (!this.particleAuto) return false;
		const was = this.autoHalf.half;
		const half = this.autoHalf.update(this.effects?.last.cover ?? 0, performance.now());
		if (was && !half) this.dropFxLayer();
		return half;
	}

	/** Back to full size: the layer and its depth given back, this size's and any kept aside. */
	private dropFxLayer(): void {
		this.fxLayer?.destroy();
		this.fxLayerDepth?.destroy();
		this.fxLayer = null;
		this.fxLayerDepth = null;
		const aside = this.aside;
		if (aside) {
			aside.fxLayer?.destroy();
			aside.fxLayerDepth?.destroy();
			aside.fxLayer = null;
			aside.fxLayerDepth = null;
		}
	}

	/**
	 * Beams and particles at half the frame's size across and down, a quarter
	 * of the pixels: against the frame's depth made half size, the nearest of
	 * each four, into a layer of their own, which is laid over the frame,
	 * smoothed, before the glow and the grade read it, as they were drawn
	 * into it. Their blend is premultiplied, so one blend lays it over.
	 */
	/**
	 * Whether the half-size effects' pipelines are built for these samples;
	 * building them, away from the frame, where they are not. Until they
	 * are, the effects are drawn at full size, in the frame's own pass.
	 */
	private halfFxReady(): boolean {
		const d = this.device;
		const samples = this.samples;
		if (
			this.fxDepthPipe &&
			this.fxDepthSamples === samples &&
			this.fxUpPipe &&
			this.fxOverPipe &&
			this.fxOverSamples === samples
		)
			return true;
		const laid: GPUColorTargetState = {
			format: this.format,
			blend: {
				color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
				alpha: { srcFactor: "zero", dstFactor: "one" },
			},
		};
		// Each shader made in its build, which buildLater calls once: made
		// here, each frame while they built made three more (680 in a Dawn
		// test's few seconds, Dec 2026), each parsed and checked by Safari.
		if (!this.fxOverPipe || this.fxOverSamples !== samples) {
			this.buildLater(
				`Half-size effects' layer in the place's pass (${samples} samples)`,
				() => {
					const module = d.createShaderModule({ code: FX_UP });
					return d.createRenderPipelineAsync({
						layout: "auto",
						vertex: { module, entryPoint: "vsUp" },
						fragment: { module, entryPoint: "fsUp", targets: [laid] },
						primitive: { topology: "triangle-list" },
						depthStencil: {
							format: "depth32float",
							depthWriteEnabled: false,
							depthCompare: "always",
						},
						multisample: { count: samples },
					});
				},
				(pipe) => {
					if (this.samples !== samples) return;
					this.fxOverPipe = pipe;
					this.fxOverSamples = samples;
				},
			);
		}
		if (!this.fxDepthPipe || this.fxDepthSamples !== samples) {
			this.buildLater(
				`Half-size effects' depth (${samples} samples)`,
				() => {
					const module = d.createShaderModule({ code: fxHalfDepth(samples) });
					return d.createRenderPipelineAsync({
						layout: "auto",
						vertex: { module, entryPoint: "vsUp" },
						fragment: { module, entryPoint: "fsDepth", targets: [] },
						primitive: { topology: "triangle-list" },
						depthStencil: {
							format: "depth32float",
							depthWriteEnabled: true,
							depthCompare: "always",
						},
					});
				},
				(pipe) => {
					if (this.samples !== samples) return;
					this.fxDepthPipe = pipe;
					this.fxDepthSamples = samples;
				},
			);
		}
		if (!this.fxUpPipe) {
			this.buildLater(
				"Half-size effects' layer",
				() => {
					const module = d.createShaderModule({ code: FX_UP });
					return d.createRenderPipelineAsync({
						layout: "auto",
						vertex: { module, entryPoint: "vsUp" },
						fragment: {
							module,
							entryPoint: "fsUp",
							targets: [laid],
						},
						primitive: { topology: "triangle-list" },
					});
				},
				(pipe) => {
					this.fxUpPipe = pipe;
				},
			);
		}
		return false;
	}

	/** The effects at half size, laid over the frame the composite reads (the glow's path). */
	private drawHalfEffects(encoder: GPUCommandEncoder, camera: Camera): void {
		if (!this.frame || !this.fxUpPipe || !this.drawHalfLayer(encoder, camera)) return;
		const up = encoder.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [{ view: viewOf(this.frame), loadOp: "load", storeOp: "store" }],
		});
		up.setPipeline(this.fxUpPipe);
		up.setBindGroup(0, this.fxLayerGroup(this.fxUpPipe));
		up.draw(3);
		up.end();
	}

	private fxLayerGroup(pipe: GPURenderPipeline): GPUBindGroup {
		return this.device.createBindGroup({
			layout: pipe.getBindGroupLayout(0),
			entries: [
				{ binding: 0, resource: viewOf(this.fxLayer!) },
				{ binding: 1, resource: this.sampler },
			],
		});
	}

	/**
	 * The effects at half size where the place is drawn straight into the
	 * screen (no glow or post effect, or the camera moving): the place's pass
	 * ended, the layer drawn, and the pass taken up again where it was, the
	 * layer laid over first; what the pass drew after the effects is drawn
	 * in it. Until canary.309 these frames drew them at full size whatever
	 * Particle resolution said. With several samples a pixel the place's pass
	 * kept them (see frame), and they are laid over at each sample.
	 */
	private halfFxOver(
		encoder: GPUCommandEncoder,
		pass: GPURenderPassEncoder,
		camera: Camera,
		target: GPUTextureView,
		depthStore: boolean,
	): GPURenderPassEncoder {
		pass.end();
		const drawn = this.drawHalfLayer(encoder, camera);
		const next = encoder.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [{ ...this.into(target), loadOp: "load" }],
			depthStencilAttachment: {
				view: viewOf(this.depth!),
				depthLoadOp: "load",
				depthStoreOp: depthStore ? "store" : "discard",
			},
		});
		if (drawn && this.fxOverPipe) {
			next.setPipeline(this.fxOverPipe);
			next.setBindGroup(0, this.fxLayerGroup(this.fxOverPipe));
			next.draw(3);
		} else this.drawEffects(next, camera);
		next.setBindGroup(0, this.bind);
		return next;
	}

	/**
	 * The half-size layer drawn: the frame's depth made half size, then the
	 * effects into the layer against it. False, with nothing drawn, until
	 * its pipelines are built.
	 */
	private drawHalfLayer(encoder: GPUCommandEncoder, camera: Camera): boolean {
		const d = this.device;
		if (!this.depth) return false;
		const size = [Math.max(1, Math.ceil(this.width / 2)), Math.max(1, Math.ceil(this.height / 2))];
		if (!this.fxLayer || this.fxLayer.width !== size[0] || this.fxLayer.height !== size[1]) {
			this.fxLayer?.destroy();
			this.fxLayerDepth?.destroy();
			this.fxLayer = d.createTexture({
				size,
				format: HALF_LAYER,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
			this.fxLayerDepth = d.createTexture({
				size,
				format: "depth32float",
				usage: TEXTURE.RENDER_ATTACHMENT,
			});
		}
		const layerDepth = this.fxLayerDepth!;
		if (!this.halfFxReady() || !this.fxDepthPipe) return false;
		const down = encoder.beginRenderPass({
			colorAttachments: [],
			depthStencilAttachment: {
				view: viewOf(layerDepth),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		down.setPipeline(this.fxDepthPipe);
		down.setBindGroup(
			0,
			d.createBindGroup({
				layout: this.fxDepthPipe.getBindGroupLayout(0),
				entries: [{ binding: 0, resource: this.depth.createView({ aspect: "depth-only" }) }],
			}),
		);
		down.draw(3);
		down.end();
		// Timed with the place, the depth made small with it (see passTimes):
		// untimed, both fell to the next pass timed, the glow's or the composite's.
		const fx = encoder.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [
				{
					view: viewOf(this.fxLayer!),
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
			],
			depthStencilAttachment: {
				view: viewOf(layerDepth),
				depthLoadOp: "load",
				depthStoreOp: "discard",
			},
		});
		this.drawEffects(fx, camera, true);
		fx.end();
		return true;
	}

	/** Whether the last frame drawn was a page's or a painting's. */
	private paintedLast = false;

	restsPainted(): boolean {
		return this.paintedLast && paintTestOn(this.render.features, "paintRestTest");
	}

	animates(): boolean {
		return (
			(this.effects?.last.moving ?? false) ||
			(passesOf(this.render.features).clouds && cloudsDrift(this.lighting?.clouds)) ||
			this.occlusionStale ||
			// Waves moving: each frame differs from the last.
			this.water.moving() ||
			// Grass swaying in the GlobalWind preview: so does it.
			this.grass.swaying() ||
			// A MistEffect's wisps drifting.
			mistMoves(this.lighting?.mist) ||
			// A WeatherEffect falling, or ringing wet surfaces.
			this.weatherMoving() ||
			((antialiasInfo(this.aaMode).pass === "taa" || this.gathering()) && this.still.settling)
		);
	}

	// -- A WeatherEffect: see weather.ts and weatherGpu.ts --------------------------

	/** How a WeatherEffect is drawn at this level on this device: setQuality's. */
	private weatherQ: ViewQuality["weather"] = null;
	/** Its falling's pipelines and uniform, made the first time a place has one falling. */
	private weatherGpu?: WeatherGpu;
	/** When the view was made: what falls, and the splashes, are timed from it. */
	private weatherFrom = performance.now();
	/** This frame's is drawn as ink on a SketchbookEffect's page, after it, not in the place. */
	private weatherInked = false;

	/** Seconds since the view was made, as the weather counts them. */
	private weatherSeconds(): number {
		return (performance.now() - this.weatherFrom) / 1000;
	}

	/**
	 * Whether the lit pipelines take a WeatherEffect's surfaces (ownShader):
	 * some Wetness or SnowCover, a level that draws them (weather.ts's
	 * WEATHER_COVER_FROM_LEVEL), and the place lit.
	 */
	private weatherCoverWanted(): boolean {
		return (
			weatherCovers(this.lighting?.weather) &&
			!!this.weatherQ?.cover &&
			this.render.mode === "lit" &&
			!this.probe
		);
	}

	/** The surfaces' words for this frame, in the place's uniform past the shadows' room: see WEATHER_AT. */
	private writeWeatherCover(): void {
		const w = this.lighting?.weather;
		if (!w) return;
		this.device.queue.writeBuffer(
			this.uniform,
			WEATHER_AT,
			weatherCoverBlock(
				w,
				this.weatherSeconds(),
				this.coverDrawn?.view ?? null,
				this.weatherQ,
			) as BufferSource,
		);
	}

	/** Whether anything falls in the view as it is drawn now. */
	private weatherFallsNow(): boolean {
		const mode = this.render.mode;
		return (
			weatherFalls(this.lighting?.weather) &&
			!!this.weatherQ &&
			(mode === "lit" || mode === "glowArea") &&
			!this.ortho &&
			!this.probe
		);
	}

	/** Whether a WeatherEffect moves each frame: something falling, or rain ringing wet surfaces. */
	private weatherMoving(): boolean {
		return (
			this.weatherFallsNow() ||
			(this.weatherCoverWanted() && weatherSplashes(this.lighting?.weather))
		);
	}

	private weatherGpuNow(): WeatherGpu {
		this.weatherGpu ??= new WeatherGpu({
			device: this.device,
			format: this.format,
			samples: this.samples,
			later: (key, make, done) => this.buildLater(key, make, done),
		});
		return this.weatherGpu;
	}

	/** The parts the map of what lies over the falling was drawn of: their draws, and how often moved. */
	private weatherRoofOf: { draws: readonly Draw[]; moves: number } | null = null;

	/**
	 * The map of what lies over the falling (weatherRoof.ts), drawn again when
	 * the eye has gone on, the wind has turned, or the parts or terrain are
	 * others or have moved. The see-through parts whole: their rows are sorted
	 * for the camera each frame, so no run of them can be told here.
	 */
	private drawWeatherRoof(encoder: GPUCommandEncoder, camera: Camera): void {
		const w = this.lighting?.weather;
		if (!w || !this.weatherQ || !this.weatherFallsNow()) return;
		const gpu = this.weatherGpuNow();
		const { fall, reach, texels } = weatherFallLine(w, this.weatherQ);
		const under = weatherUnderDrawn(w, this.weatherQ);
		gpu.size(texels, under);
		const view = roofView(fall, reach, camera.eye, gpu.roofDrawn, false, texels);
		const of = this.weatherRoofOf;
		const same = of?.draws === this.draws && of.moves === this.rowMoves;
		if (view !== gpu.roofDrawn || !same) {
			const pass = gpu.roofPass(encoder, view, SCENE_STRIDE * 4, this.stamp("shadows"));
			if (!pass) return;
			for (const draws of [this.draws, this.glass, this.clear])
				this.mapSolids(pass, view.viewProj, draws);
			pass.end();
			this.weatherRoofOf = { draws: this.draws, moves: this.rowMoves };
		}
		// From Level 22, the map under it: after it, or once its pipeline is built.
		if (!under || gpu.underDrawn === gpu.roofDrawn) return;
		const below = gpu.underPass(encoder, view, SCENE_STRIDE * 4, this.stamp("shadows"));
		if (!below) return;
		for (const draws of [this.draws, this.glass, this.clear])
			this.mapSolids(below, view.viewProj, draws);
		below.end();
	}

	/** The map of see-through roofs as last drawn, and of which parts. */
	private coverDrawn: { view: CoverView; draws: readonly Draw[]; moves: number } | null = null;

	/**
	 * The see-through parts seen from straight above, into a layer of the
	 * sky's maps (weatherRoof.ts's coverView), for the surfaces a
	 * WeatherEffect wets to stay dry under them; drawn again as
	 * drawWeatherRoof's is. Nothing in a place with none.
	 */
	private drawWeatherCover(encoder: GPUCommandEncoder, camera: Camera): void {
		const w = this.lighting?.weather;
		const over = [...this.glass, ...this.clear];
		if (!w || !this.weatherCoverWanted() || over.length === 0) {
			this.coverDrawn = null;
			return;
		}
		const had = this.coverDrawn;
		const same = had?.draws === this.draws && had.moves === this.rowMoves;
		const view = coverView(camera.eye, had?.view ?? null);
		if (same && view === had?.view) return;
		const pass = this.weatherGpuNow().coverPass(
			encoder,
			view,
			this.skyMaps.createView({ dimension: "2d", baseArrayLayer: COVER_LAYER, arrayLayerCount: 1 }),
			this.skyFormat(),
			SCENE_STRIDE * 4,
			this.stamp("shadows"),
		);
		if (!pass) return;
		this.mapSolids(pass, view.viewProj, over);
		pass.end();
		this.coverDrawn = { view, draws: this.draws, moves: this.rowMoves };
		// Read this frame: its words were written before.
		this.device.queue.writeBuffer(this.uniform, WEATHER_AT + 48, view.words as BufferSource);
	}

	/**
	 * What falls, into `pass`: the frame's, the half-size effects' layer, or
	 * as ink over a SketchbookEffect's page (`target`). Under a page it is
	 * drawn as ink alone: drawn into the place too, the page painted it.
	 * Leaves the place's group bound.
	 */
	private drawWeather(pass: GPURenderPassEncoder, camera: Camera, target: WeatherTarget): void {
		const w = this.lighting?.weather;
		const q = this.weatherQ;
		if (!w || !q || !this.lighting || !this.weatherFallsNow()) return;
		// None under water: its surface hides what falls above it.
		if (this.water.isUnder(camera.eye)) return;
		if (this.weatherInked !== (target === "ink")) return;
		// As ink, fewer: a page with every streak inked is more ink than page.
		const count = Math.round(weatherCount(w, q) * (target === "ink" ? WEATHER_INKED : 1));
		if (count <= 0) return;
		const gpu = this.weatherGpuNow();
		const fovY = camera.fovY ?? FOV;
		const viewProj = this.frameVp ?? viewProjection(camera, this.width / this.height, true, true);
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
		const ink =
			target === "ink" ? (this.lighting.post.sketchbook?.lineColor ?? [0.18, 0.15, 0.13]) : null;
		// Rain off edges after it, but not as ink: see weather.ts's weatherDrips.
		const drips = ink
			? null
			: weatherDrips(
					w,
					gpu.underDrawn === gpu.roofDrawn ? q : { ...q, under: false },
					gpu.roofDrawn,
					count,
				);
		const block = weatherBlock(
			w,
			q,
			this.lighting,
			{ viewProj, eye: camera.eye, right, up, height: this.height, fovY },
			this.weatherSeconds(),
			ink,
			gpu.roofDrawn,
			drips,
		);
		const all = count + (drips?.count ?? 0);
		if (!gpu.draw(pass, target, block, all)) return;
		pass.setBindGroup(0, this.bind);
		this.tally.draws += 1;
		this.tally.triangles += all * 2;
	}

	// -- A MistEffect: see mist.ts and mistGpu.ts ----------------------------------

	private mistGpu?: MistGpu;

	/** The mist's pipeline for this frame's samples, built away from the frame: null till it is. */
	private mistPipeNow(): GPURenderPipeline | null {
		this.mistGpu ??= new MistGpu(this.device, this.format);
		return this.mistGpu.pipeline(this.samples, (key, make, done) =>
			this.buildLater(key, make, done),
		);
	}

	/**
	 * The mist laid over the place: the place's pass ended (its samples and
	 * depth kept), the mist drawn over `target` in a pass of its own reading
	 * the depth, and the place's pass taken up again for what is drawn after,
	 * storing its depth as `depthStore` says and its samples where `keep`.
	 * Timed with the place.
	 */
	private mistOver(
		encoder: GPUCommandEncoder,
		pass: GPURenderPassEncoder,
		target: GPUTextureView,
		camera: Camera,
		pipe: GPURenderPipeline,
		depthStore: boolean,
		keep: boolean,
	): GPURenderPassEncoder {
		pass.end();
		this.mistPass(encoder, target, camera, pipe);
		const next = encoder.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [
				{ ...this.into(target), loadOp: "load", ...(keep ? { storeOp: "store" as const } : {}) },
			],
			depthStencilAttachment: {
				view: viewOf(this.depth!),
				depthLoadOp: "load",
				depthStoreOp: depthStore ? "store" : "discard",
			},
		});
		next.setBindGroup(0, this.bind);
		return next;
	}

	/** The mist's own pass over `target` (its samples, where it has them), reading the place's depth. */
	private mistPass(
		encoder: GPUCommandEncoder,
		target: GPUTextureView,
		camera: Camera,
		pipe: GPURenderPipeline,
	): void {
		const mist = encoder.beginRenderPass({
			timestampWrites: this.stamp("scene"),
			colorAttachments: [{ ...this.kept(target), loadOp: "load" }],
		});
		this.mistGpu!.draw(
			mist,
			pipe,
			this.depth!,
			this.lighting.mist!,
			this.lighting,
			this.frameVp!,
			camera.eye,
			(2 * Math.tan((camera.fovY ?? FOV) / 2)) / this.height,
		);
		mist.end();
	}

	// -- Terrain's Clouds: see clouds.ts and cloudsGpu.ts ------------------------

	/**
	 * Whether the lit pipelines take a CloudEffect's shadows (ownShader):
	 * some Shadows, the clouds drawn in detail (from Level 10, Cloud detail),
	 * the place lit, and the noise made.
	 */
	private cloudShadeWanted(features: RenderFeatures = this.render.features): boolean {
		const passes = passesOf(features);
		return (
			passes.sky &&
			passes.clouds &&
			passes.cloudDetail &&
			cloudsShade(this.lighting?.clouds) &&
			this.render.mode === "lit" &&
			!this.probe &&
			!!this.clouds?.noiseView()
		);
	}

	/** The shadows' words for this frame, in the place's uniform past its struct: see CLOUD_SHADE_AT. */
	private writeCloudShade(): void {
		const clouds = this.lighting?.clouds;
		if (!clouds || !this.clouds) return;
		const seconds = cloudsDrift(clouds) ? (performance.now() - this.cloudsFrom) / 1000 : 0;
		const block = this.clouds.shadeBlock(clouds, seconds, this.lighting!, WebGpuView.cloudLayers);
		if (block) this.device.queue.writeBuffer(this.uniform, CLOUD_SHADE_AT, block);
	}

	// -- LensEffect: a camera's look over the finished picture; see lens.ts -----------

	/** Made the first time a place has a LensEffect that draws anything. */
	private lens?: LensGpu;
	/** Frames the grain has stepped: one a frame while the camera moves or a video is recorded. */
	private lensStep = 0;

	/**
	 * The frame everything is drawn into in the canvas's place this frame, the
	 * canvas's size: where the place has a LensEffect that draws anything,
	 * the post effects are on, the view is the picture itself and the pass is
	 * built (asked for here the first time). Null otherwise, when the frame is
	 * drawn as without one, and a frame kept from before is given back.
	 */
	private lensFrameFor(postOn: boolean, canvas: GPUTexture): GPUTexture | null {
		const lens = postOn && this.render.mode === "lit" ? this.lighting?.post.lens : undefined;
		if (!lensDoesAnything(lens)) {
			this.lens?.dropFrame();
			return null;
		}
		this.lens ??= new LensGpu(this.device, this.format);
		const gpu = this.lens;
		if (!gpu.pipeline) {
			this.buildLater(
				"LensEffect's pass",
				() => gpu.build(),
				(p) => gpu.use(p),
			);
			return null;
		}
		return gpu.frame(canvas.width, canvas.height);
	}

	/**
	 * The LensEffect's pass: its frame laid into the canvas. The grain steps
	 * only while the camera moves or a video is recorded, so a frame at rest
	 * is the same frame. The dirt is lit by the sun where it is on the screen
	 * and by the glow's wide blur where this frame lays one; no grain over a
	 * SketchbookEffect's page, whose paper has its own tooth.
	 */
	private lensPass(
		encoder: GPUCommandEncoder,
		into: GPUTextureView,
		frame: GPUTexture,
		at: {
			moved: boolean;
			paged: boolean;
			glow: { tex: GPUTexture; rect: { x0: number; y0: number; x1: number; y1: number } } | null;
		},
	): void {
		const lens = this.lighting?.post.lens;
		if (!this.lens || !lens) return;
		if (at.moved || this.recTo) this.lensStep++;
		const vp = this.frameVp;
		const sunAt = vp && this.lighting ? sunOnScreen(vp, this.lighting.sun) : null;
		// The glow's rectangle is in the drawn frame's pixels; the lens's are the canvas's.
		const k = frame.width / this.width;
		const g = at.glow;
		const block = lensBlock(lens, {
			width: frame.width,
			height: frame.height,
			seed: grainSeed(this.lensStep),
			paged: at.paged,
			sun: sunAt && this.lighting ? { at: sunAt, light: sunLight(this.lighting.sunColour) } : null,
			glow: g
				? {
						gain: this.shape.gain,
						rect: [g.rect.x0 * k, g.rect.y0 * k, g.rect.x1 * k, g.rect.y1 * k],
					}
				: null,
		});
		this.lens.draw(encoder, into, block, g && lens.lensDirt > 0 ? g.tex : null, this.stamp("post"));
	}

	private clouds?: CloudsGpu;
	/** cloudShader's module and its pipelines, made the first time a place has Clouds. */
	private cloudModule?: GPUShaderModule;
	private cloudPipes: {
		layer?: GPURenderPipeline;
		flat?: GPURenderPipeline;
		over?: GPURenderPipeline;
		/** With a CloudEffect's Evolve: asked the first time one has it. */
		layerEvolve?: GPURenderPipeline;
		flatEvolve?: GPURenderPipeline;
	} = {};
	private cloudEvolveAsked = false;
	/**
	 * With CloudLayers: the Clouds' sheet's pipelines laid over what is drawn,
	 * by `detail evolve`, and the layers' own by `detail`; each asked the
	 * first time a place has a CloudLayer drawn with it.
	 */
	private cloudStackPipes = new Map<string, GPURenderPipeline>();
	private cloudStackAsked = new Set<string>();
	/**
	 * The most CloudLayers a view draws (clouds.ts's cloudLayerCap): the
	 * controller sets it for a touch screen or a device short of memory.
	 */
	static cloudLayers = CLOUD_LAYERS_MOST;
	/** When the view was made: the clouds' drift is counted from it. */
	private readonly cloudsFrom = performance.now();

	/**
	 * The clouds' layer drawn for this frame where the place has Clouds and
	 * all they need is made (their noise, a few rows at a time, and their
	 * pipelines, asked here the first time): the sky's pipeline and group to
	 * lay it over the sky with. Null with no Clouds, or until then: the sky
	 * is drawn bare, as with none.
	 */
	private cloudLayer(
		encoder: GPUCommandEncoder,
		detail: boolean,
	): { pipeline: GPURenderPipeline; group: GPUBindGroup } | null {
		const clouds = this.lighting?.clouds;
		if (!cloudsShown(clouds) || !this.frameVp || this.ortho) return null;
		this.clouds ??= new CloudsGpu(this.device);
		const gpu = this.clouds;
		if (!this.cloudModule) {
			const module = this.device.createShaderModule({ code: cloudShader(this.halfOn) });
			this.cloudModule = module;
			this.cloudPipeline("The clouds' layer", gpu.layerDesc(module, this.layout, true), (p) => {
				this.cloudPipes.layer = p;
			});
			this.cloudPipeline(
				"The clouds' flat layer",
				gpu.layerDesc(module, this.layout, false),
				(p) => {
					this.cloudPipes.flat = p;
				},
			);
			this.cloudPipeline(
				"The clouds laid over the sky",
				gpu.overDesc(module, this.layout, this.format, this.samples),
				(p) => {
					this.cloudPipes.over = p;
				},
			);
		}
		const made = gpu.ready(() => {
			this.placeHeld = false;
			this.onRedraw?.();
		});
		const evolve = (clouds.effect?.evolve ?? 0) > 0;
		if (evolve && !this.cloudEvolveAsked) {
			this.cloudEvolveAsked = true;
			const module = this.cloudModule;
			for (const side of [true, false])
				this.cloudPipeline(
					`The clouds' ${side ? "" : "flat "}layer with Evolve`,
					gpu.layerDesc(module, this.layout, side, true),
					(p) => {
						if (side) this.cloudPipes.layerEvolve = p;
						else this.cloudPipes.flatEvolve = p;
					},
				);
		}
		// Until Evolve's are built, the clouds without it: still shapes, not none.
		const layer =
			(evolve ? (detail ? this.cloudPipes.layerEvolve : this.cloudPipes.flatEvolve) : undefined) ??
			(detail ? this.cloudPipes.layer : this.cloudPipes.flat);
		const over = this.cloudPipes.over;
		if (!made || !layer || !over) return null;
		const stack = (clouds.layers?.length ?? 0) > 0 ? this.cloudStackFor(detail, evolve) : undefined;
		const seconds = (performance.now() - this.cloudsFrom) / 1000;
		const drawn = gpu.drawLayer(
			encoder,
			layer,
			this.bind,
			{ width: this.width, height: this.height, viewProj: this.frameVp },
			detail,
			clouds,
			this.lighting,
			cloudsDrift(clouds) ? seconds : 0,
			undefined,
			stack,
		);
		const group = gpu.overGroup();
		return drawn && group ? { pipeline: over, group } : null;
	}

	/**
	 * A pipeline of the clouds', built on first need away from the frame and
	 * counted as building until it is (buildLater): built with `pipeline`,
	 * which is init's, a frame drawn meanwhile went without it uncounted, and
	 * a frame read as settled could be the clouds without their layers.
	 */
	private cloudPipeline(
		key: string,
		desc: GPURenderPipelineDescriptor,
		set: (p: GPURenderPipeline) => void,
	): void {
		const d = this.device;
		this.buildLater(
			key,
			() => d.createRenderPipelineAsync(desc).catch(() => d.createRenderPipeline(desc)),
			set,
		);
	}

	/**
	 * The pipelines CloudLayers are drawn with, asked here the first time:
	 * undefined until both are built, and the Clouds' sheet is drawn alone.
	 */
	private cloudStackFor(detail: boolean, evolve: boolean): CloudStackPipes | undefined {
		const module = this.cloudModule;
		const gpu = this.clouds;
		if (!module || !gpu) return undefined;
		const baseKey = `base ${detail} ${evolve}`;
		const sheetKey = `sheet ${detail}`;
		const ask = (key: string, desc: () => GPURenderPipelineDescriptor) => {
			if (this.cloudStackAsked.has(key)) return;
			this.cloudStackAsked.add(key);
			this.cloudPipeline(`The CloudLayers' ${key}`, desc(), (p) => {
				this.cloudStackPipes.set(key, p);
				// The place's frame is drawn again for them, not held as it was.
				this.placeHeld = false;
			});
		};
		ask(baseKey, () => gpu.layerDesc(module, this.layout, detail, evolve, true));
		ask(sheetKey, () => gpu.sheetDesc(module, this.layout, detail));
		const base = this.cloudStackPipes.get(baseKey);
		const sheet = this.cloudStackPipes.get(sheetKey);
		return base && sheet
			? { base, sheet, cap: WebGpuView.cloudLayers, eyeY: this.frameEyeY }
			: undefined;
	}

	// -- occlusion: the solid parts' depth, small, read back a frame late ----------

	private farTex?: GPUTexture;
	private farUniform?: GPUBuffer;
	private farRead?: GPUBuffer;
	private farBusy = false;
	private farCells = { cols: 0, rows: 0, bytesPerRow: 0 };
	/** The view the culling used this frame, and whether its depth image was another view's. */
	private cullView: { vp: Float32Array; eye: number[] } | null = null;
	private occlusionStale = false;
	/** The camera's eye frame to frame: occlusion's image is not made while it moves. */
	private eyes = new EyeTrack();
	private eyeMoving = true;
	/** Whether this frame's culling tests anything against occlusion's image. */
	private occludable = false;

	/**
	 * The solid parts' depth in a pass of its own, so Glass and the rest drawn
	 * after do not hide what is behind them; then made small. The main pass
	 * goes on from this depth. Returns whether the image is to be read back.
	 */
	private drawFar(encoder: GPUCommandEncoder): boolean {
		// The pass's colour, cleared and let go: the samples' own target, or
		// with one sample a pixel a stand-in made here, as only this pass
		// needs it (releaseIdle gives it back once occlusion is off).
		this.msaa ??= this.device.createTexture({
			size: [this.width, this.height],
			sampleCount: this.samples,
			format: this.format,
			usage: TEXTURE.RENDER_ATTACHMENT,
		});
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [
				{
					view: viewOf(this.msaa),
					loadOp: "clear",
					storeOp: "discard",
					clearValue: { r: 0, g: 0, b: 0, a: 1 },
				},
			],
			depthStencilAttachment: {
				view: viewOf(this.depth!),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setBindGroup(0, this.bind);
		pass.setPipeline(this.solidDepth);
		this.solids(pass);
		// The main pass goes on from this depth: the fades' screen door in it.
		this.drawFades(pass, null, true);
		pass.end();
		return this.reduceFar(encoder, this.depth!, this.width, this.height, this.samples);
	}

	/**
	 * The lean path's occlusion depth: the solid parts into a small target of
	 * their own, one sample, no colour, then reduced as the full one is.
	 */
	private drawFarSmall(encoder: GPUCommandEncoder): boolean {
		if (!this.farDepthPipe) return false;
		const { cols } = depthCells(this.width, this.height);
		const w = Math.min(this.width, cols * 4);
		const h = Math.max(1, Math.round((w * this.height) / this.width));
		if (!this.farSmall || this.farSmall.width !== w || this.farSmall.height !== h) {
			this.farSmall?.destroy();
			this.farSmall = this.device.createTexture({
				size: [w, h],
				format: "depth32float",
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
		}
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [],
			depthStencilAttachment: {
				view: viewOf(this.farSmall),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setBindGroup(0, this.bind);
		pass.setPipeline(this.farDepthPipe);
		this.solids(pass);
		pass.end();
		return this.reduceFar(encoder, this.farSmall, w, h, 1);
	}

	/** The far reduction's pipelines, by samples a pixel of the depth it reads. */
	private farPipes = new Map<number, { pipe: GPURenderPipeline; layout: GPUBindGroupLayout }>();

	/** A depth texture reduced into occlusion's image, and copied out to read back. */
	private reduceFar(
		encoder: GPUCommandEncoder,
		depth: GPUTexture,
		width: number,
		height: number,
		samples: number,
	): boolean {
		const d = this.device;
		if (!this.cullView) return false;
		const { cols, rows } = depthCells(this.width, this.height);
		let far = this.farPipes.get(samples);
		if (!far) {
			const module = d.createShaderModule({ code: farShader(samples) });
			const layout = d.createBindGroupLayout({
				entries: [
					{
						binding: 0,
						visibility: STAGE.FRAGMENT,
						texture: { sampleType: "depth", multisampled: samples > 1 },
					},
					{ binding: 1, visibility: STAGE.FRAGMENT, buffer: {} },
				],
			});
			const desc: GPURenderPipelineDescriptor = {
				layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
				vertex: { module, entryPoint: "vsFar" },
				fragment: { module, entryPoint: "fsFar", targets: [{ format: "r32float" }] },
				primitive: { topology: "triangle-list" },
			};
			this.buildLater(
				`The far depth's reduction (${samples} samples)`,
				() => d.createRenderPipelineAsync(desc),
				(pipe) => this.farPipes.set(samples, { pipe, layout }),
			);
			return false;
		}
		this.farUniform ??= d.createBuffer({ size: 96, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		if (this.farCells.cols !== cols || this.farCells.rows !== rows) {
			this.farTex?.destroy();
			if (!this.farBusy) this.farRead?.destroy();
			const bytesPerRow = Math.ceil((cols * 4) / 256) * 256;
			this.farTex = d.createTexture({
				size: [cols, rows],
				format: "r32float",
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.COPY_SRC,
			});
			this.farRead = d.createBuffer({
				size: bytesPerRow * rows,
				usage: BUFFER.MAP_READ | BUFFER.COPY_DST,
			});
			this.farBusy = false;
			this.farCells = { cols, rows, bytesPerRow };
		}
		const { vp, eye } = this.cullView;
		const u = new Float32Array(24);
		u.set(invert(vp), 0);
		u.set([eye[0], eye[1], eye[2], 0], 16);
		u.set([width, height, cols, rows], 20);
		d.queue.writeBuffer(this.farUniform!, 0, u);
		const group = d.createBindGroup({
			layout: far.layout,
			entries: [
				{ binding: 0, resource: viewOf(depth) },
				{ binding: 1, resource: { buffer: this.farUniform! } },
			],
		});
		const reduce = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [
				{
					view: viewOf(this.farTex!),
					loadOp: "clear",
					storeOp: "store",
					clearValue: { r: 1e30, g: 0, b: 0, a: 1 },
				},
			],
		});
		reduce.setPipeline(far.pipe);
		reduce.setBindGroup(0, group);
		reduce.draw(3);
		reduce.end();
		if (this.farBusy) return false;
		encoder.copyTextureToBuffer(
			{ texture: this.farTex! },
			{ buffer: this.farRead!, bytesPerRow: this.farCells.bytesPerRow },
			[cols, rows],
		);
		return true;
	}

	/** Reads the image just made back, once the GPU is done with it, for the next frame's culling. */
	private readFar(): void {
		const buffer = this.farRead;
		const view = this.cullView;
		if (!buffer || !view) return;
		const { cols, rows, bytesPerRow } = this.farCells;
		const moves = this.rowMoves;
		this.farBusy = true;
		buffer
			.mapAsync(MAP_READ)
			.then(() => {
				const bytes = new Float32Array(buffer.getMappedRange());
				const far = new Float32Array(cols * rows);
				const stride = bytesPerRow / 4;
				for (let r = 0; r < rows; r++)
					far.set(bytes.subarray(r * stride, r * stride + cols), r * cols);
				buffer.unmap();
				// Drawn before a drag last moved its rows: of parts where they no longer are.
				if (moves !== this.rowMoves) return;
				this.depthImage = { cols, rows, far, viewProj: view.vp, eye: view.eye };
			})
			.catch(() => {})
			.finally(() => {
				if (this.farRead === buffer) this.farBusy = false;
				else buffer.destroy();
			});
	}

	// The Overdraw and Triangle density views: see renderViews.ts.
	private countSolid?: GPURenderPipeline;
	private imageCount?: GPURenderPipeline;
	private density?: GPURenderPipeline;
	private densityLayout!: GPUBindGroupLayout;
	private densityTris?: { buffer: GPUBuffer; group: GPUBindGroup; room: number };

	/** The views' pipelines: overdraw's counts, added up, and triangle density's colours. */
	private viewPipelines(
		module: GPUShaderModule,
		layout: GPUBindGroupLayout,
		buffers: GPUVertexBufferLayout[],
	): void {
		const d = this.device;
		const added: GPUColorTargetState = {
			format: this.format,
			blend: {
				color: { srcFactor: "one", dstFactor: "one" },
				alpha: { srcFactor: "one", dstFactor: "one" },
			},
		};
		// Every fragment of the solid parts, as the depth pre-pass draws them, before its depth test.
		this.deferPipeline("countSolid", (p) => (this.countSolid = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: { module, entryPoint: "vs", buffers },
			fragment: { module, entryPoint: "fsCount", targets: [added] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
			multisample: { count: this.samples },
		});
		// Every fragment of an image in front of the solid parts.
		this.deferPipeline("imageCount", (p) => (this.imageCount = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout, this.imageLayout] }),
			vertex: {
				module,
				entryPoint: "vsImage",
				buffers: [
					{
						arrayStride: IMAGE_VERTEX * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
							{ shaderLocation: 2, offset: 24, format: "float32x2" },
							{ shaderLocation: 3, offset: 32, format: "float32x4" },
						],
					},
				],
			},
			fragment: { module, entryPoint: "fsCount", targets: [added] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
			multisample: { count: this.samples },
		});
		// Each draw's triangles, at its own offset: a draw is one mesh.
		this.densityLayout = d.createBindGroupLayout({
			entries: [
				{
					binding: 2,
					visibility: STAGE.VERTEX,
					buffer: { hasDynamicOffset: true, minBindingSize: 16 },
				},
			],
		});
		this.deferPipeline("density", (p) => (this.density = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout, this.densityLayout] }),
			vertex: { module, entryPoint: "vsDensity", buffers },
			fragment: { module, entryPoint: "fsDensity", targets: [{ format: this.format }] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
			multisample: { count: this.samples },
		});
	}

	/**
	 * Overdraw: every fragment of the solid parts, as the depth pre-pass draws
	 * them before its depth test hides any; then, in front of them, each
	 * see-through part, image, beam and particle; each adding one.
	 */
	private drawOverdraw(pass: GPURenderPassEncoder, camera: Camera): void {
		const show = passesOf(this.render.features);
		if (!this.countSolid || !this.imageCount || !this.heatAdded) return;
		// A mesh fading in counted whole, as it will be drawn.
		pass.setPipeline(this.countSolid);
		this.solids(pass, this.draws);
		pass.setPipeline(this.solidDepth);
		this.solids(pass, this.draws);
		this.count(this.draws);
		if (show.images) this.drawImages(pass, "solid", camera.eye, this.imageCount);
		this.drawWaterShare(pass, camera.eye);
		if (show.seeThrough) {
			pass.setPipeline(this.heatAdded);
			this.solids(pass, this.glass);
			this.solids(pass, this.clear);
			this.count(this.glass);
			this.count(this.clear);
		}
		if (show.images) this.drawImages(pass, "seeThrough", camera.eye, this.imageCount);
		this.drawEffects(pass, camera);
	}

	/**
	 * Triangle density: every part, see-through ones as if solid, coloured by
	 * its mesh's triangles against its size (vsDensity); terrain and its
	 * water, against their surface's (surfaceTriangles).
	 */
	private drawDensity(pass: GPURenderPassEncoder): void {
		const all = passesOf(this.render.features).seeThrough
			? [...this.draws, ...this.glass, ...this.clear, ...this.waterParts()]
			: [...this.draws, ...this.waterParts()];
		if (!this.density || all.length === 0) return;
		// A slot a draw, at the 256 bytes dynamic offsets keep to.
		const slot = 256;
		const d = this.device;
		if (!this.densityTris || this.densityTris.room < all.length) {
			this.densityTris?.buffer.destroy();
			const room = Math.max(all.length, (this.densityTris?.room ?? 0) * 2, 64);
			const buffer = d.createBuffer({ size: room * slot, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			const group = d.createBindGroup({
				layout: this.densityLayout,
				entries: [{ binding: 2, resource: { buffer, size: 16 } }],
			});
			this.densityTris = { buffer, group, room };
		}
		const tris = new Float32Array((all.length * slot) / 4);
		all.forEach((draw, k) => {
			tris[(k * slot) / 4] = draw.ground ? surfaceTriangles(draw.mesh) : draw.indexCount / 3;
		});
		d.queue.writeBuffer(this.densityTris.buffer, 0, tris);
		pass.setPipeline(this.density);
		all.forEach((draw, k) => {
			// Culled as the picture is: see cull.
			const runs = this.runs.get(draw);
			if (runs && runs.length === 0) return;
			pass.setBindGroup(1, this.densityTris!.group, [k * slot]);
			pass.setVertexBuffer(0, draw.vertices);
			pass.setVertexBuffer(1, draw.instances);
			pass.setIndexBuffer(draw.indices, draw.format);
			if (!runs) {
				pass.drawIndexed(draw.indexCount, draw.count);
				this.tally.draws++;
				return;
			}
			for (let i = 0; i < runs.length; i += 2)
				pass.drawIndexed(draw.indexCount, runs[i + 1], 0, 0, runs[i]);
			this.tally.draws += runs.length / 2;
		});
		this.count(all);
	}

	private imageLayout!: GPUBindGroupLayout;
	private imageSampler!: GPUSampler;
	private imagePipeline?: GPURenderPipeline;
	private imageDepth!: GPURenderPipeline;
	private imageDepthDesc: GPURenderPipelineDescriptor | null = null;
	/**
	 * The images' depth as this frame writes it. Where the frame is kept for
	 * an SSREffect (ssrKeeping), with the margin before the face that does
	 * not grow with its slant, and no more: the kept frame's distances are
	 * read from this depth (keepSeen), and the margin's other part
	 * (IMAGE_DEPTH_BIAS's slope) grows to studs on a floor seen low. Under
	 * each Texture the floor was kept that much nearer than it is, and a ray
	 * from the floor beside it went behind it at once: the floor reflected
	 * its own Texture, in specks and broken bands (the author's capture, 18
	 * Dec 2026). The fixed part stays, and the floor reflects none of its
	 * Texture for it: a see-through part is drawn after its Textures and
	 * hidden under them by this depth, and with no margin at all its face
	 * came through them in stripes, at one depth with them to a rounding.
	 */
	private imageDepthNow(): GPURenderPipeline {
		return (this.ssrKeeping && this.ssrSeenPipes?.imageDepth) || this.imageDepth;
	}
	private imageVertices: GPUBuffer | null = null;
	private imageList: ImageQuad[] = [];
	private imageGroups = new Map<string, ImageHeld>();

	/** The scene's Decals and Textures, as triangles grouped by image. */
	private setImages(scene: PlaceScene): void {
		this.glowHeld = false;
		this.placeHeld = false;
		this.imageVertices?.destroy();
		this.imageVertices = null;
		this.imageIndex?.destroy();
		this.imageIndex = null;
		const { vertices, quads } = imageQuads(scene.images ?? []);
		this.imageList = quads;
		this.imageFar = new Float64Array(quads.length);
		const textures = new Map<string, number>();
		this.imageTexture = Int32Array.from(quads, (q) => {
			let n = textures.get(q.asset);
			if (n === undefined) textures.set(q.asset, (n = textures.size));
			return n;
		});
		this.imageData = vertices;
		this.imageRuns = quadRuns(quads);
		// Laid as the scene gives them; by texture once its switch asks (imagesBatched).
		this.slotOf = Int32Array.from(quads, (_, i) => i);
		this.quadAt = this.slotOf.slice();
		this.batch = null;
		this.batched = false;
		if (vertices.length === 0) return;
		this.imageVertices = this.device.createBuffer({
			size: vertices.byteLength,
			usage: BUFFER.VERTEX | BUFFER.COPY_DST,
		});
		// An image fading in, its quads as far in as it is: see stepFades.
		const now = this.gridClock();
		for (const [asset, from] of this.imageFades)
			this.writeImageAlpha(asset, fadeShare(from, now), false);
		this.device.queue.writeBuffer(this.imageVertices, 0, vertices);
	}

	/**
	 * The image vertices as imageQuads made them, each alpha its own, in the
	 * buffer's order; and each image's places in it, in runs.
	 */
	private imageData: Float32Array = new Float32Array(0);
	private imageRuns = new Map<string, number[]>();
	/** Each quad's place in the buffer, and the quad at each place: the scene's order, or the batch's. */
	private slotOf = new Int32Array(0);
	private quadAt = new Int32Array(0);
	/** The images by texture (imagesByTextureTest), made the first time it is on; and whether the buffer is laid so. */
	private batch: ImageBatch | null = null;
	private batched = false;

	/**
	 * The batch, with the buffer laid out by it, while imagesByTextureTest is
	 * on; null, the buffer as the scene gives the images, while it is off.
	 */
	private imagesBatched(): ImageBatch | null {
		const on = featureOn(this.render.features, "imagesByTextureTest");
		if (on !== this.batched && this.imageVertices) {
			if (on && !this.batch) {
				const blocks = new Set<number>();
				const block = this.scene?.kinds.block;
				if (block) {
					const words = new Uint32Array(
						block.data.buffer,
						block.data.byteOffset,
						block.data.length,
					);
					for (let i = 0; i < block.count; i++) blocks.add(words[i * SCENE_STRIDE + 13]);
				}
				this.batch = imageBatch(this.imageList, this.scene?.images ?? [], (part) =>
					blocks.has(part),
				);
			}
			const n = this.imageList.length;
			const quadAt =
				on && this.batch ? this.batch.quadAt : Int32Array.from({ length: n }, (_, i) => i);
			const per = 6 * IMAGE_VERTEX;
			const data = new Float32Array(this.imageData.length);
			for (let s = 0; s < n; s++) {
				const from = this.slotOf[quadAt[s]];
				data.set(this.imageData.subarray(from * per, (from + 1) * per), s * per);
			}
			this.imageData = data;
			this.quadAt = quadAt.slice();
			this.slotOf = new Int32Array(n);
			this.quadAt.forEach((quad, slot) => {
				this.slotOf[quad] = slot;
			});
			this.imageRuns = quadRuns(Array.from(this.quadAt, (q) => this.imageList[q]));
			this.device.queue.writeBuffer(this.imageVertices, 0, data);
			this.batched = on;
		}
		return this.batched ? this.batch : null;
	}

	/**
	 * `asset`'s quads drawn `share` of their own alpha: the image over its
	 * face's own colour, from none of it to all. The alpha a corner carries is
	 * what each image pass reads (fsImage's blend, fsImageDepth's cut-off,
	 * fsImageVeil's cover), so the shaders and pipelines are as they were,
	 * and the image is the one drawn from the start once the share is 1.
	 * Written into the GPU's copy too unless `upload` is false.
	 */
	private writeImageAlpha(asset: string, share: number, upload = true): void {
		const runs = this.imageRuns.get(asset);
		const images = this.scene?.images;
		const data = this.imageData;
		if (!runs || !images) return;
		const per = 6 * IMAGE_VERTEX;
		for (let r = 0; r < runs.length; r += 2) {
			// By place in the buffer, each the scene's image quadAt says.
			for (let q = runs[r]; q < runs[r] + runs[r + 1]; q++) {
				const alpha = images[this.quadAt[q]].alpha * Math.min(share, 1);
				for (let v = 0; v < 6; v++) data[q * per + v * IMAGE_VERTEX + 11] = alpha;
			}
			if (upload && this.imageVertices)
				this.device.queue.writeBuffer(
					this.imageVertices,
					runs[r] * per * 4,
					data,
					runs[r] * per,
					runs[r + 1] * per,
				);
		}
	}

	setImage(asset: string, image: ImageBitmap): void {
		this.glowHeld = false;
		this.placeHeld = false;
		if (this.imageGroups.has(asset)) return;
		// Given once the place is on the screen, onto faces it shows: faded in
		// over them (stepFades), not popped on.
		const fades = this.placeShown && this.imageRuns.has(asset);
		if (fades) this.imageFades.set(asset, this.gridClock());
		const levels = Math.floor(Math.log2(Math.max(image.width, image.height, 1))) + 1;
		const texture = this.device.createTexture({
			size: [image.width, image.height],
			format: "rgba8unorm",
			mipLevelCount: levels,
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
		});
		this.device.queue.copyExternalImageToTexture(
			{ source: image },
			{ texture, premultipliedAlpha: false },
			[image.width, image.height],
		);
		this.makeImageMips(texture, levels);
		const group = this.device.createBindGroup({
			layout: this.imageLayout,
			entries: [
				{ binding: 0, resource: viewOf(texture) },
				{ binding: 1, resource: this.imageSampler },
			],
		});
		this.imageGroups.set(asset, { texture, group, astc: false });
		if (this.compressImages) this.compressImage(asset);
		// The reflection cube shows the images too: drawn again with this one,
		// or, fading, once it is in (stepFades).
		if (!fades && this.imageRuns.has(asset)) this.reflStale();
	}

	private imageHalve: { pipe: GPURenderPipeline; layout: GPUBindGroupLayout } | null = null;

	/** The ASTC encoder's pipeline once built: see compressImage. */
	private astcEncoder: { pipe: GPUComputePipeline; layout: GPUBindGroupLayout } | null = null;
	private astcBuilding = false;
	/** Images waiting for the encoder or their mip levels before they are compressed. */
	private astcWaiting = new Set<string>();

	/**
	 * Settings' Texture compression, Automatic: `asset`'s image made again as
	 * ASTC 4 x 4 blocks by the GPU (astc.ts), every mip level from the one
	 * the view made, a byte a texel where rgba8unorm takes four, and drawn
	 * from them; its own texture is then let go. Only on a device that reads
	 * ASTC, and for images whose sides are whole blocks; the rest are drawn
	 * as before. On the A12X it drew no slower and looked the same (canary.297).
	 */
	private compressImage(asset: string): void {
		const held = this.imageGroups.get(asset);
		if (!held || held.astc || !this.astcOk) return;
		const { texture } = held;
		const width = texture.width;
		const height = texture.height;
		const levels = texture.mipLevelCount;
		if (!astcFits(width, height)) return;
		if (!this.astcEncoder || this.mipsWaiting.some(([t]) => t === texture)) {
			this.astcWaiting.add(asset);
			this.buildAstcEncoder();
			return;
		}
		const d = this.device;
		const { pipe, layout } = this.astcEncoder;
		const plan = astcLayout(width, height, levels);
		const out = d.createBuffer({ size: plan.bytes, usage: BUFFER.STORAGE | BUFFER.COPY_SRC });
		const uniform = d.createBuffer({
			size: ASTC_UNIFORM_STEP * plan.levels.length,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		for (const l of plan.levels)
			d.queue.writeBuffer(
				uniform,
				l.level * ASTC_UNIFORM_STEP,
				new Uint32Array([l.blocks[0], l.blocks[1], l.rowBytes / 4, l.level, l.offset / 4, 0, 0, 0]),
			);
		const group = d.createBindGroup({
			layout,
			entries: [
				{ binding: 0, resource: viewOf(texture) },
				{ binding: 1, resource: { buffer: out } },
				{ binding: 2, resource: { buffer: uniform, size: 32 } },
			],
		});
		const astc = d.createTexture({
			size: [width, height],
			format: "astc-4x4-unorm",
			mipLevelCount: levels,
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
		});
		const encoder = d.createCommandEncoder();
		const pass = encoder.beginComputePass();
		pass.setPipeline(pipe);
		for (const l of plan.levels) {
			pass.setBindGroup(0, group, [l.level * ASTC_UNIFORM_STEP]);
			pass.dispatchWorkgroups(Math.ceil(l.blocks[0] / 8), Math.ceil(l.blocks[1] / 8));
		}
		pass.end();
		// Each level whole blocks, past a small level's own size as WebGPU allows.
		for (const l of plan.levels)
			encoder.copyBufferToTexture(
				{ buffer: out, offset: l.offset, bytesPerRow: l.rowBytes, rowsPerImage: l.blocks[1] },
				{ texture: astc, mipLevel: l.level },
				[l.blocks[0] * 4, l.blocks[1] * 4],
			);
		d.queue.submit([encoder.finish()]);
		out.destroy();
		uniform.destroy();
		held.group = d.createBindGroup({
			layout: this.imageLayout,
			entries: [
				{ binding: 0, resource: viewOf(astc) },
				{ binding: 1, resource: this.imageSampler },
			],
		});
		held.texture = astc;
		held.astc = true;
		// Its own texture's last use, the encoder's, was submitted above.
		texture.destroy();
		if (this.imageRuns.has(asset)) this.reflStale();
	}

	/** The ASTC encoder's pipeline, built once, off the frame: the images waiting are compressed then. */
	private buildAstcEncoder(): void {
		if (this.astcEncoder || this.astcBuilding) return;
		this.astcBuilding = true;
		const d = this.device;
		const layout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.COMPUTE, texture: {} },
				{ binding: 1, visibility: STAGE.COMPUTE, buffer: { type: "storage" } },
				{
					binding: 2,
					visibility: STAGE.COMPUTE,
					buffer: { type: "uniform", hasDynamicOffset: true },
				},
			],
		});
		const module = d.createShaderModule({ code: ASTC_ENCODE });
		this.buildLater(
			"Image compression",
			() =>
				d.createComputePipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
					compute: { module, entryPoint: "encode" },
				}),
			(pipe) => {
				this.astcEncoder = { pipe, layout };
				this.flushAstc();
			},
		);
	}

	/** The images waiting to be compressed, compressed now where they can be. */
	private flushAstc(): void {
		if (this.astcWaiting.size === 0) return;
		const waiting = [...this.astcWaiting];
		this.astcWaiting.clear();
		for (const asset of waiting) this.compressImage(asset);
	}

	/**
	 * An image's mip levels, each from the one above it: a texel's four,
	 * averaged by the sampler halfway between them, as WebGL2's
	 * generateMipmap makes them.
	 */
	/** Images whose mip levels wait for the halving pipeline: see makeImageMips. */
	private mipsWaiting: [GPUTexture, number][] = [];

	private makeImageMips(texture: GPUTexture, levels: number): void {
		if (levels < 2) return;
		const d = this.device;
		if (!this.imageHalve) {
			const module = d.createShaderModule({
				code: `@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
	var o: O;
	let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	o.pos = vec4f(q * 2.0 - 1.0, 0.0, 1.0);
	o.uv = vec2f(q.x, 1.0 - q.y);
	return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f { return textureSampleLevel(src, samp, o.uv, 0.0); }`,
			});
			const layout = d.createBindGroupLayout({
				entries: [
					{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
					{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
				],
			});
			const desc: GPURenderPipelineDescriptor = {
				layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
				vertex: { module, entryPoint: "vs" },
				fragment: { module, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
				primitive: { topology: "triangle-list" },
			};
			// The images' levels made once it is built: until then they read as none.
			this.mipsWaiting.push([texture, levels]);
			this.buildLater(
				"Image mip levels",
				() => d.createRenderPipelineAsync(desc),
				(pipe) => {
					this.imageHalve = { pipe, layout };
					const waiting = this.mipsWaiting;
					this.mipsWaiting = [];
					for (const [tex, n] of waiting) this.makeImageMips(tex, n);
					// Their ASTC copies, made from the levels just made.
					this.flushAstc();
				},
			);
			return;
		}
		const { pipe, layout } = this.imageHalve;
		const encoder = d.createCommandEncoder();
		for (let level = 1; level < levels; level++) {
			const group = d.createBindGroup({
				layout,
				entries: [
					{
						binding: 0,
						resource: texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }),
					},
					{ binding: 1, resource: this.skySampler },
				],
			});
			const pass = encoder.beginRenderPass({
				colorAttachments: [
					{
						view: texture.createView({ baseMipLevel: level, mipLevelCount: 1 }),
						loadOp: "clear",
						storeOp: "store",
						clearValue: { r: 0, g: 0, b: 0, a: 0 },
					},
				],
			});
			pass.setPipeline(pipe);
			pass.setBindGroup(0, group);
			pass.draw(3);
			pass.end();
		}
		d.queue.submit([encoder.finish()]);
	}

	/**
	 * One layer's images whose texture has arrived and that the view sees,
	 * onto their faces, farthest first; then into the depth, for the
	 * see-through parts drawn after. Every image in the place was drawn, both
	 * times, seen or not, and counted in no draw total (page review, 2 Dec
	 * 2026: Decals and Textures cost the A12X 2-6 ms of page and browser time
	 * for 0-2 ms of the GPU's).
	 */
	private drawImages(
		pass: GPURenderPassEncoder,
		layer: ImageLayer,
		eye: number[],
		colour: GPURenderPipeline,
	): void {
		if (!this.imageVertices || this.imageList.length === 0) return;
		const batch = this.imagesBatched();
		if (batch && layer === "solid") {
			this.drawBatched(pass, batch, eye, colour);
			return;
		}
		const order = this.imageOrder;
		if (batch)
			cullInto(
				order,
				this.imageFar,
				this.imageList,
				batch.seeThrough,
				eye,
				this.imageReady,
				this.unitPlanes(),
				{ from: eye, distance: this.quality.distance },
			);
		else
			imageOrderInto(
				order,
				this.imageFar,
				this.imageList,
				layer,
				eye,
				this.imageReady,
				this.viewPlanes(),
				{ from: eye, distance: this.quality.distance },
			);
		if (order.length === 0) return;
		pass.setVertexBuffer(0, this.imageVertices);
		pass.setPipeline(colour);
		if (batch) {
			// The see-through parts' images (imagesByTextureTest): farthest first
			// where two may cover one pixel, else by texture; the depth by texture.
			this.groupedDraws(pass, order, true);
			pass.setPipeline(this.imageDepthNow());
			this.groupedDraws(pass, order, false);
			return;
		}
		this.imageDraws(pass, order);
		// The depth by texture, each run that follows on in the buffer one draw:
		// it writes only the nearest depth, the same in any order. Farthest
		// first, as the colour is laid, it was a draw and often a texture bound
		// for nearly every quad: 537 draws a frame for 541 quads at a showcase
		// place's auditorium, where by texture it is 189 (6 Dec 2026).
		pass.setPipeline(this.imageDepthNow());
		this.imageDraws(pass, this.byTexture(order));
	}

	/**
	 * drawImages' opaque parts' images by texture (imagesByTextureTest): the
	 * free ones a draw or so a texture, then the stacked ones and those on
	 * parts that are not blocks farthest first, ZIndex first on a face; then
	 * all of them into the depth, by texture. See imageBatch.
	 */
	private drawBatched(
		pass: GPURenderPassEncoder,
		batch: ImageBatch,
		eye: number[],
		colour: GPURenderPipeline,
	): void {
		const planes = this.viewPlanes();
		const reach = { from: eye, distance: this.quality.distance };
		pass.setVertexBuffer(0, this.imageVertices!);
		pass.setPipeline(colour);
		const free = this.freeRuns;
		this.textureDraws(pass, batch, planes, reach, free, true);
		const order = this.imageOrder;
		cullInto(
			order,
			this.imageFar,
			this.imageList,
			batch.ordered,
			eye,
			this.imageReady,
			this.unitPlanes(),
			reach,
		);
		zIndexOrder(batch, order);
		this.groupedDraws(pass, order, true);
		pass.setPipeline(this.imageDepthNow());
		this.replayRuns(pass, batch, free);
		this.groupedDraws(pass, order, false);
	}

	/**
	 * `order`'s quads (imagesByTextureTest) in as few draws as keep their
	 * order where it matters: `layered`, in screenLayers' layers, so where two
	 * may cover one pixel the one first in `order` is drawn first; otherwise
	 * by texture alone, for a pass any order draws the same. Each draw is an
	 * indexed run of this frame's index list (imageIndex), the quads written
	 * in draw order; without room there, as imageDraws draws them.
	 */
	private groupedDraws(
		pass: GPURenderPassEncoder,
		order: readonly number[],
		layered: boolean,
		counted = true,
	): void {
		const n = order.length;
		if (n === 0) return;
		const per = this.imageList.length * 6;
		if (!this.imageIndex) {
			this.imageIndex = this.device.createBuffer({
				size: Math.max(4, per * IMAGE_INDEX_LISTS * 4),
				usage: BUFFER.INDEX | BUFFER.COPY_DST,
			});
			this.imageIndexAt = 0;
		}
		const seq = this.groupSeq;
		const groups = this.groupList;
		if (layered && this.frameVp) {
			if (this.groupRects.length < n * 4) {
				this.groupRects = new Float64Array(n * 4);
				this.groupLayer = new Int32Array(n);
			}
			// Two pixels round each, for the samples and the sub-pixel jitter.
			const pad: [number, number] = [4 / Math.max(1, this.width), 4 / Math.max(1, this.height)];
			screenRects(order, this.scene?.images ?? [], this.frameVp, IMAGE_LIFT, pad, this.groupRects);
			screenLayers(order, this.groupRects, this.imageTexture, this.groupLayer, seq, groups);
		} else if (layered) {
			this.imageDraws(pass, order, counted);
			return;
		} else textureGroups(order, this.imageTexture, seq, groups);
		const count = n * 6;
		if (this.imageIndexAt + count > per * IMAGE_INDEX_LISTS) this.imageIndexAt = 0;
		const first = this.imageIndexAt;
		this.imageIndexAt += count;
		if (this.groupIndices.length < count) this.groupIndices = new Uint32Array(per);
		const idx = this.groupIndices;
		const slot = this.slotOf;
		for (let k = 0; k < n; k++) {
			const v = slot[seq[k]] * 6;
			for (let j = 0; j < 6; j++) idx[k * 6 + j] = v + j;
		}
		this.device.queue.writeBuffer(this.imageIndex, first * 4, idx, 0, count);
		pass.setIndexBuffer(this.imageIndex, "uint32");
		let bound = "";
		for (let g = 0; g < groups.length; g += 3) {
			const asset = this.imageList[seq[groups[g]]].asset;
			if (asset !== bound) {
				const held = this.imageGroups.get(asset);
				if (!held) continue;
				pass.setBindGroup(1, held.group);
				bound = asset;
			}
			pass.drawIndexed(groups[g + 1] * 6, 1, first + groups[g] * 6);
			if (counted) this.tally.draws++;
		}
	}

	/** groupedDraws' index lists, a ring of IMAGE_INDEX_LISTS lists of every quad, and where the next starts. */
	private imageIndex: GPUBuffer | null = null;
	private imageIndexAt = 0;
	private groupSeq: number[] = [];
	private groupList: number[] = [];
	private groupRects = new Float64Array(0);
	private groupLayer = new Int32Array(0);
	private groupIndices = new Uint32Array(0);

	/** The free quads' runs this frame, texture, first place and count in turn: drawn again into the depth. */
	private freeRuns: number[] = [];
	private textureRunsNow: number[] = [];

	/**
	 * Each texture's free quads that have arrived, as textureRuns gives them,
	 * kept in `into` (texture, first, count) when it is given.
	 */
	private textureDraws(
		pass: GPURenderPassEncoder,
		batch: ImageBatch,
		planes: Float32Array | null,
		reach: { from: readonly number[]; distance: number | null } | null,
		into: number[] | null,
		counted: boolean,
	): void {
		if (into) into.length = 0;
		const runs = this.textureRunsNow;
		for (let t = 0; t < batch.textures.length; t++) {
			const held = this.imageGroups.get(batch.textures[t].asset);
			if (!held) continue;
			textureRuns(batch, t, this.imageList, planes, reach, runs);
			if (runs.length === 0) continue;
			pass.setBindGroup(1, held.group);
			for (let r = 0; r < runs.length; r += 2) {
				pass.draw(6 * runs[r + 1], 1, runs[r] * 6);
				into?.push(t, runs[r], runs[r + 1]);
			}
			if (counted) this.tally.draws += runs.length / 2;
		}
	}

	/** Runs textureDraws kept, drawn again with the pipeline set. */
	private replayRuns(pass: GPURenderPassEncoder, batch: ImageBatch, runs: readonly number[]): void {
		let bound = -1;
		for (let r = 0; r < runs.length; r += 3) {
			if (runs[r] !== bound) {
				bound = runs[r];
				const held = this.imageGroups.get(batch.textures[bound].asset);
				if (held) pass.setBindGroup(1, held.group);
			}
			pass.draw(6 * runs[r + 2], 1, runs[r + 1] * 6);
			this.tally.draws++;
		}
	}

	/** Each quad's texture, numbered in the order they first appear: see byTexture. */
	private imageTexture = new Int32Array(0);
	/** byTexture's list, kept from frame to frame. */
	private imageSorted: number[] = [];

	/**
	 * `order`'s quads by texture, then in the buffer's order: for a pass that
	 * draws the same whatever its order, so imageDraws joins every run of one
	 * texture that follows on in the buffer and binds each texture once.
	 */
	private byTexture(order: readonly number[]): number[] {
		const out = this.imageSorted;
		out.length = 0;
		for (let i = 0; i < order.length; i++) out.push(order[i]);
		const t = this.imageTexture;
		const slot = this.slotOf;
		out.sort((a, b) => t[a] - t[b] || slot[a] - slot[b]);
		return out;
	}

	/**
	 * Quads in `order`, a draw for each run of them that follows on in the
	 * vertex buffer with one image, the image bound only when it changes.
	 */
	private imageDraws(pass: GPURenderPassEncoder, order: readonly number[], counted = true): void {
		let bound = "";
		const slot = this.slotOf;
		for (let i = 0; i < order.length; ) {
			const first = slot[order[i]];
			const asset = this.imageList[order[i]].asset;
			let n = 1;
			while (
				i + n < order.length &&
				slot[order[i + n]] === first + n &&
				this.imageList[order[i + n]].asset === asset
			)
				n++;
			if (asset !== bound) {
				const held = this.imageGroups.get(asset);
				if (!held) {
					i += n;
					continue;
				}
				pass.setBindGroup(1, held.group);
				bound = asset;
			}
			pass.draw(6 * n, 1, first * 6);
			if (counted) this.tally.draws++;
			i += n;
		}
	}

	/** The images drawn this frame, by quad, and each one's distance: see imageOrderInto. */
	private imageOrder: number[] = [];
	private imageFar = new Float64Array(0);
	private readonly imageReady = (asset: string) => this.imageGroups.has(asset);

	/** The view's side planes for this frame's camera, worked out once: see sidePlanes. */
	private viewPlanes(): Float32Array | null {
		const vp = this.frameVp;
		if (!vp) return null;
		if (this.planesOf !== vp) {
			this.planesOf = vp;
			this.planesNow = sidePlanes(vp);
		}
		return this.planesNow;
	}
	private planesOf: Float32Array | null = null;
	private planesNow: Float32Array | null = null;

	/** viewPlanes at unit length (cullInto's), worked out once a frame. */
	private unitPlanes(): Float64Array | null {
		const planes = this.viewPlanes();
		if (!planes) return null;
		if (this.unitOf !== planes) {
			this.unitOf = planes;
			unitPlanes(planes, this.unitNow);
		}
		return this.unitNow;
	}
	private unitOf: Float32Array | null = null;
	private readonly unitNow = new Float64Array(16);

	/**
	 * The solid parts' Decals and Textures on a face of the reflection cube,
	 * over the parts just drawn, farthest from its middle first.
	 */
	private reflectImages(
		pass: GPURenderPassEncoder,
		face: GPUBindGroup,
		at: number[],
		pipe: GPURenderPipeline,
	): void {
		if (!this.imageVertices || this.imageList.length === 0) return;
		if (!passesOf(this.render.features).images) return;
		const byTexture = featureOn(this.render.features, "reflImagesTest");
		const batch = this.imagesBatched();
		if (batch && !byTexture) {
			// By texture (imagesByTextureTest), as the view lays them: every free
			// quad, the cube's faces seeing all round; then the rest farthest first.
			pass.setPipeline(pipe);
			pass.setBindGroup(2, face);
			pass.setVertexBuffer(0, this.imageVertices);
			this.textureDraws(pass, batch, null, null, null, false);
			const order = this.imageOrder;
			cullInto(
				order,
				this.imageFar,
				this.imageList,
				batch.ordered,
				at,
				this.imageReady,
				null,
				null,
			);
			zIndexOrder(batch, order);
			this.imageDraws(pass, order, false);
			return;
		}
		const order = imageOrder(this.imageList, "solid", at, (asset) => this.imageGroups.has(asset));
		if (order.length === 0) return;
		pass.setPipeline(pipe);
		pass.setBindGroup(2, face);
		pass.setVertexBuffer(0, this.imageVertices);
		// Farthest first, each run that follows on in the buffer one draw; not
		// counted in the frame's draws, as the cube's parts are not. A test
		// switch (reflImagesTest): by texture, which lays images on one face in
		// another order. A face was a draw for each of 541 quads at a showcase
		// place's auditorium, a face every few frames while flying (6 Dec 2026).
		this.imageDraws(pass, byTexture ? this.byTexture(order) : order, false);
	}

	private reflFaceLayout: GPUBindGroupLayout | null = null;

	/** Every image whose texture has arrived and the view sees, over what glows, in the glow's pass. */
	private veilImages(pass: GPURenderPassEncoder): void {
		if (!this.imageVertices || this.imageList.length === 0) return;
		// Decals and Textures off: none drawn, so none over the glow either.
		if (!passesOf(this.render.features).images) return;
		const order = this.imageOrder;
		const planes = this.viewPlanes();
		const reach = this.cullView
			? { from: this.cullView.eye, distance: this.quality.distance }
			: null;
		const batch = this.imagesBatched();
		if (batch) {
			// By texture (imagesByTextureTest): the free quads, then the rest in
			// the scene's order among themselves, as they were.
			pass.setPipeline(this.imageVeil);
			pass.setVertexBuffer(0, this.imageVertices);
			this.textureDraws(pass, batch, planes, reach, null, true);
			// In the scene's order, kept ascending.
			cullInto(
				order,
				this.imageFar,
				this.imageList,
				batch.kept,
				null,
				this.imageReady,
				this.unitPlanes(),
				reach,
			);
			this.groupedDraws(pass, order, true);
			return;
		}
		// Both layers, in the buffer's order: the veil writes no colour to blend.
		imageOrderInto(
			order,
			this.imageFar,
			this.imageList,
			null,
			ORIGIN,
			this.imageReady,
			planes,
			reach,
		);
		if (order.length === 0) return;
		order.sort((a, b) => a - b);
		pass.setPipeline(this.imageVeil);
		pass.setVertexBuffer(0, this.imageVertices);
		this.imageDraws(pass, order);
	}

	private looks!: GPUTexture;
	private loaded = new Set<number>();
	private layout!: GPUBindGroupLayout;
	private lookSampler!: GPUSampler;
	private skySampler!: GPUSampler;
	private skyImages?: GPUTexture;
	private skyOn = false;

	setSky(faces: readonly ImageBitmap[] | null): void {
		const d = this.device;
		this.skyImages?.destroy();
		const [w, h] = faces ? [faces[0].width, faces[0].height] : [1, 1];
		this.skyImages = d.createTexture({
			size: [w, h, 6],
			format: "rgba8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
			// Six layers, but a Sky's images, not a reflection cube.
			label: memoryLabel("images", "the Sky's faces"),
		});
		faces?.forEach((source, layer) => {
			d.queue.copyExternalImageToTexture(
				{ source },
				{ texture: this.skyImages!, origin: [0, 0, layer], premultipliedAlpha: false },
				[w, h],
			);
		});
		this.skyOn = faces !== null;
		this.rebind();
	}

	private sunTexture?: GPUTexture;

	setSunImage(image: ImageBitmap | null): void {
		const d = this.device;
		this.sunTexture?.destroy();
		const [w, h] = image ? [image.width, image.height] : [1, 1];
		this.sunTexture = d.createTexture({
			size: [w, h],
			format: "rgba8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
		});
		if (image)
			d.queue.copyExternalImageToTexture(
				{ source: image },
				{ texture: this.sunTexture, premultipliedAlpha: false },
				[w, h],
			);
		if (this.skyImages) this.rebind();
	}

	// -- antialiasing by a pass over the frame: see antialias.ts --------------------------

	private aaPipes: Partial<
		Record<"copy" | "fxaa" | "edges" | "weights" | "blend" | "taa", GPURenderPipeline>
	> = {};
	private aaLayout: GPUBindGroupLayout | null = null;
	private aaUniform: GPUBuffer | null = null;
	private aaLinear: GPUSampler | null = null;
	private aaPoint: GPUSampler | null = null;
	/** The frame as drawn, before the pass: in the canvas's format. */
	private aaColour: GPUTexture | null = null;
	private aaEdges: GPUTexture | null = null;
	private aaWeights: GPUTexture | null = null;
	/** TAA's average, two to read one and write the other. */
	private aaHistory: GPUTexture[] = [];
	private aaHistoryRead = 0;
	private aaArea: GPUTexture | null = null;
	private aaSearch: GPUTexture | null = null;
	/**
	 * The passes' shader and pipelines asked for, and SMAA's tables: each
	 * made once a view and kept, so switching modes back and forth builds
	 * nothing again. Made at every switch, each SMAA switch uploaded its
	 * tables again (180 KB) and dropped the last undestroyed, and each mode
	 * compiled its pipelines again (Dec 2026).
	 */
	private aaModule: GPUShaderModule | null = null;
	private aaPipeLayout: GPUPipelineLayout | null = null;
	private aaAsked = new Set<string>();
	private aaTablesAsked = false;
	private aaBlank: GPUTexture | null = null;
	private still = new StillFrames();
	private jitter: [number, number] = [0, 0];
	private taaWeight = 1;

	/**
	 * Whether the sun's maps hold the soft cascade's layer: only at a level
	 * with one (ViewQuality.softReach), as at 2,048 texels it is 16 MB.
	 */
	private softLayer = false;

	/**
	 * Shadow map precision Half, or Automatic on a touch screen or with little
	 * memory (skyMapsHalf): the sun's maps at 16 bits a texel, half their
	 * memory, as skyHalf holds the sky's. Set before the view starts.
	 */
	sunMapsHalf = false;

	/**
	 * The sun's maps as drawn: 16 bits only once their own depth pipelines are
	 * built (sunPipes16), so no frame draws a 16-bit map with a 32-bit pipeline.
	 */
	private sunHalf = false;
	private sunDepth16?: GPURenderPipeline;
	private sunBack16?: GPURenderPipeline;
	private sunPipes16?: () => void;
	private sunPipesAsked = false;

	/** The sun's maps in the format sunMapsHalf asks for, once its pipelines are there. */
	private syncSunFormat(): void {
		const want = this.sunMapsHalf;
		if (want && !this.sunDepth16) {
			if (this.sunPipes16 && !this.sunPipesAsked) {
				this.sunPipesAsked = true;
				this.sunPipes16();
			}
			return;
		}
		if (want === this.sunHalf) return;
		this.sunHalf = want;
		this.remakeSunMaps();
	}

	/** The sun's cascades, one layer each, `shadowMap` texels a side. */
	private makeSunMaps(): void {
		this.softLayer = hasSoftCascade(this.quality);
		this.sunMaps = this.device.createTexture({
			// A layer a sharp cascade, and the soft one's in a corner of a fourth.
			size: [this.mapSide, this.mapSide, SUN_CASCADES.length + (this.softLayer ? 1 : 0)],
			format: this.sunHalf ? "depth16unorm" : "depth32float",
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
	}

	/** What every pass shares: the layout, the uniform, the samplers, a blank texture. */
	private makeAaShared(tex: { readonly texture: object }): void {
		const d = this.device;
		this.aaLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, ...tex },
				{ binding: 2, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 3, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 4, visibility: STAGE.FRAGMENT, ...tex },
				{ binding: 5, visibility: STAGE.FRAGMENT, ...tex },
				{ binding: 6, visibility: STAGE.FRAGMENT, ...tex },
				{ binding: 7, visibility: STAGE.FRAGMENT, ...tex },
				{ binding: 8, visibility: STAGE.FRAGMENT, ...tex },
			],
		});
		this.aaUniform = d.createBuffer({ size: 32, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		this.aaLinear = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		this.aaPoint = d.createSampler({ magFilter: "nearest", minFilter: "nearest" });
		this.aaBlank = d.createTexture({
			size: [1, 1],
			format: "rgba8unorm",
			usage: TEXTURE.TEXTURE_BINDING,
		});
	}

	/**
	 * The passes' pipelines for `mode`, and SMAA's tables once they are
	 * unpacked; then its targets, unless `targets` is false (setAntialias
	 * makes them once the pipelines are compiled). The layout, uniform and
	 * samplers every pass shares are made once, so a mode still drawing keeps
	 * working while another's pipelines compile.
	 */
	private makeAntialias(mode: AntialiasMode = this.aaMode, targets = true): void {
		const pass = antialiasInfo(mode).pass;
		if (pass === "none") return;
		const d = this.device;
		const tex = { texture: {} } as const;
		if (!this.aaLayout) this.makeAaShared(tex);
		this.aaModule ??= d.createShaderModule({ code: AA_WGSL });
		this.aaPipeLayout ??= d.createPipelineLayout({ bindGroupLayouts: [this.aaLayout!] });
		const module = this.aaModule;
		const layout = this.aaPipeLayout;
		const make = (entry: string, format: GPUTextureFormat, key: keyof WebGpuView["aaPipes"]) => {
			if (this.aaAsked.has(key)) return;
			this.aaAsked.add(key);
			this.pipeline((p) => (this.aaPipes[key] = p), {
				layout,
				vertex: { module, entryPoint: "vs" },
				fragment: { module, entryPoint: entry, targets: [{ format }] },
				primitive: { topology: "triangle-list" },
			});
		};
		make("fsCopy", this.format, "copy");
		if (pass === "fxaa") make("fsFxaa", this.format, "fxaa");
		if (pass === "smaa") {
			make("fsEdges", "rg8unorm", "edges");
			make("fsWeights", "rgba8unorm", "weights");
			make("fsBlend", this.format, "blend");
		}
		if (pass === "smaa" && !this.aaTablesAsked) {
			this.aaTablesAsked = true;
			void smaaTables().then(({ area, search }) => {
				if (this.destroyed) return;
				const upload = (
					bytes: Uint8Array,
					size: { width: number; height: number; channels: number },
					format: GPUTextureFormat,
				) => {
					const texture = d.createTexture({
						size: [size.width, size.height],
						format,
						usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
					});
					d.queue.writeTexture({ texture }, bytes, { bytesPerRow: size.width * size.channels }, [
						size.width,
						size.height,
					]);
					return texture;
				};
				this.aaArea = upload(area, SMAA_AREA, "rg8unorm");
				this.aaSearch = upload(search, SMAA_SEARCH, "r8unorm");
				this.onRedraw?.();
			});
		}
		if (pass === "taa") make("fsTaa", "rgba16float", "taa");
		if (targets) this.makeAaTargets();
	}

	/** The passes' targets, the canvas's size; none, with no pass. */
	private makeAaTargets(): void {
		const pass = antialiasInfo(this.aaMode).pass;
		for (const t of [this.aaColour, this.aaEdges, this.aaWeights, ...this.aaHistory]) t?.destroy();
		this.aaColour = null;
		this.aaEdges = null;
		this.aaWeights = null;
		this.aaHistory = [];
		if (pass === "none" || !this.aaLayout) return;
		const d = this.device;
		const size = [this.width, this.height];
		const target = (format: GPUTextureFormat) =>
			d.createTexture({ size, format, usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING });
		this.aaColour = target(this.format);
		this.aaEdges = pass === "smaa" ? target("rg8unorm") : null;
		this.aaWeights = pass === "smaa" ? target("rgba8unorm") : null;
		this.aaHistory = pass === "taa" ? [target("rgba16float"), target("rgba16float")] : [];
		this.still.reset();
	}

	/** The pass over the frame, into the canvas: FXAA's, SMAA's three, or TAA's average and its copy. */
	private antialiasPasses(encoder: GPUCommandEncoder, canvas: GPUTextureView): void {
		const d = this.device;
		const pass = antialiasInfo(this.aaMode).pass;
		const blank = viewOf(this.aaBlank!);
		d.queue.writeBuffer(
			this.aaUniform!,
			0,
			new Float32Array([
				1 / this.width,
				1 / this.height,
				this.width,
				this.height,
				this.taaWeight,
				0,
				0,
				0,
			]),
		);
		const group = (t: {
			colour?: GPUTexture;
			edges?: GPUTexture;
			blend?: GPUTexture;
			history?: GPUTexture;
			tables?: boolean;
		}) =>
			d.createBindGroup({
				layout: this.aaLayout!,
				entries: [
					{ binding: 0, resource: { buffer: this.aaUniform! } },
					{ binding: 1, resource: t.colour ? viewOf(t.colour) : blank },
					{ binding: 2, resource: this.aaLinear! },
					{ binding: 3, resource: this.aaPoint! },
					{ binding: 4, resource: t.edges ? viewOf(t.edges) : blank },
					{ binding: 5, resource: t.blend ? viewOf(t.blend) : blank },
					{ binding: 6, resource: t.tables ? viewOf(this.aaArea!) : blank },
					{ binding: 7, resource: t.tables ? viewOf(this.aaSearch!) : blank },
					{ binding: 8, resource: t.history ? viewOf(t.history) : blank },
				],
			});
		const run = (
			pipe: GPURenderPipeline | undefined,
			into: GPUTextureView,
			bind: GPUBindGroup,
			clear = false,
		): boolean => {
			if (!pipe) return false;
			const p = encoder.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [
					{
						view: into,
						loadOp: clear ? "clear" : "load",
						clearValue: { r: 0, g: 0, b: 0, a: 0 },
						storeOp: "store",
					},
				],
			});
			p.setPipeline(pipe);
			p.setBindGroup(0, bind);
			p.draw(3);
			p.end();
			return true;
		};
		const colour = this.aaColour!;
		const copy = () => run(this.aaPipes.copy, canvas, group({ colour }), true);
		if (pass === "fxaa") {
			if (!run(this.aaPipes.fxaa, canvas, group({ colour }), true)) copy();
			return;
		}
		if (pass === "smaa") {
			const { edges, weights, blend } = this.aaPipes;
			if (!edges || !weights || !blend || !this.aaArea || !this.aaSearch) {
				copy();
				return;
			}
			run(edges, viewOf(this.aaEdges!), group({ colour }), true);
			run(weights, viewOf(this.aaWeights!), group({ edges: this.aaEdges!, tables: true }), true);
			run(blend, canvas, group({ colour, blend: this.aaWeights! }), true);
			return;
		}
		// TAA: this frame into the average, then the average onto the canvas.
		const from = this.aaHistory[this.aaHistoryRead];
		const into = this.aaHistory[1 - this.aaHistoryRead];
		if (!this.aaPipes.taa || !from || !into) {
			copy();
			return;
		}
		run(this.aaPipes.taa, viewOf(into), group({ colour, history: from }), true);
		this.aaHistoryRead = 1 - this.aaHistoryRead;
		run(this.aaPipes.copy, canvas, group({ colour: into }), true);
	}

	// -- recording: the frame drawn into a video's canvas; see capture.ts -------------------

	/** The canvas a video is recorded from, or the texture it is read back from, while one is: see setRecordTarget. */
	private recTo: { context: GPUCanvasContext } | { texture: GPUTexture; follows: boolean } | null =
		null;
	/** The frames asked for read back from recTo's texture: see setRecordRead. */
	private recRead: Nv12Reader | null = null;
	private recPipe: {
		pipeline: GPURenderPipeline;
		layout: GPUBindGroupLayout;
		uniform: GPUBuffer;
		linear: GPUSampler;
	} | null = null;

	/**
	 * A video's canvas: every frame is drawn into it, the size it is, which
	 * resize is then told, and shown in the view's own canvas from there,
	 * fitted whole inside it with bars where the shapes differ. So the video
	 * is its own size whatever the view's is, the view's canvas stays the
	 * size it was, and the place is drawn once a frame, not twice. The canvas
	 * is configured to be read, for that last pass. A size: a texture that
	 * size in place of the canvas, which the frames asked for are read back
	 * from (setRecordRead), whatever the view's canvas is configured for;
	 * "view": one the size of the view's canvas, frame by frame. Null: the
	 * view's own canvas again.
	 */
	setRecordTarget(
		canvas: HTMLCanvasElement | { width: number; height: number } | "view" | null,
	): void {
		const was = this.recTo;
		this.recTo = null;
		try {
			if (was && "context" in was) was.context.unconfigure();
			else was?.texture.destroy();
		} catch {
			// Its device already gone.
		}
		if (!canvas) return;
		if (canvas === "view" || !("getContext" in canvas)) {
			const size = canvas === "view" ? this.context.canvas : canvas;
			this.recTo = { texture: this.recTexture(size), follows: canvas === "view" };
			return;
		}
		const device = this.pageDevice;
		if (!device) throw new Error("no device");
		const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
		if (!context) throw new Error("no WebGPU context");
		// The device itself, as the view's own canvas: configure takes no stand-in.
		context.configure({
			device,
			format: this.format,
			alphaMode: "opaque",
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		this.recTo = { context };
	}

	/** A texture a video's frame is drawn into and read back from: see setRecordTarget. */
	private recTexture(size: { width: number; height: number }): GPUTexture {
		return this.device.createTexture({
			label: "video frame",
			size: [size.width, size.height],
			format: this.format,
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
	}

	/** The texture a video's frame is drawn into this frame: the view's canvas's size, where it follows it. */
	private recFrameOf(
		rec: { texture: GPUTexture; follows: boolean },
		shown: GPUTexture,
	): GPUTexture {
		if (rec.follows && (rec.texture.width !== shown.width || rec.texture.height !== shown.height)) {
			rec.texture.destroy();
			rec.texture = this.recTexture(shown);
		}
		return rec.texture;
	}

	/** The frames asked for read back as NV12 (videoRead.ts), from a size's texture (setRecordTarget); null: none. */
	setRecordRead(read: Nv12Reader | null): void {
		this.recRead = read;
	}

	/** The video's frame into the view's canvas: see RECORD_WGSL. */
	private recordPass(encoder: GPUCommandEncoder, frame: GPUTexture, shown: GPUTexture): void {
		const d = this.device;
		if (!this.recPipe) {
			const module = d.createShaderModule({ code: RECORD_WGSL });
			const layout = d.createBindGroupLayout({
				entries: [
					{ binding: 0, visibility: STAGE.FRAGMENT, buffer: {} },
					{ binding: 1, visibility: STAGE.FRAGMENT, texture: {} },
					{ binding: 2, visibility: STAGE.FRAGMENT, sampler: {} },
				],
			});
			this.recPipe = {
				layout,
				// Built at once, not behind the others: a frame without it would
				// leave the view's canvas blank.
				pipeline: d.createRenderPipeline({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
					vertex: { module, entryPoint: "vs" },
					fragment: { module, entryPoint: "fs", targets: [{ format: this.format }] },
					primitive: { topology: "triangle-list" },
				}),
				uniform: d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }),
				linear: d.createSampler({ magFilter: "linear", minFilter: "linear" }),
			};
		}
		const { pipeline, layout, uniform, linear } = this.recPipe;
		const [sx, sy] = containScale(shown, frame);
		d.queue.writeBuffer(uniform, 0, new Float32Array([sx, sy, 1 / shown.width, 1 / shown.height]));
		const pass = encoder.beginRenderPass({
			colorAttachments: [{ view: shown.createView(), loadOp: "clear", storeOp: "store" }],
		});
		pass.setPipeline(pipeline);
		pass.setBindGroup(
			0,
			d.createBindGroup({
				layout,
				entries: [
					{ binding: 0, resource: { buffer: uniform } },
					{ binding: 1, resource: frame.createView() },
					{ binding: 2, resource: linear },
				],
			}),
		);
		pass.draw(3);
		pass.end();
	}

	// -- upscaling: the frame brought up to the screen's pixels; see upscale.ts -----------

	private upOut: { width: number; height: number } | null = null;
	private upMode: UpscaleMode = "off";
	/** The frame as drawn, the render scale's size, before it is brought up. */
	private upIn: GPUTexture | null = null;
	/** Still frames' samples so far, the screen's size: two, to read one and write the other. */
	private upHistory: GPUTexture[] = [];
	private upRead = 0;
	private upPipes: Partial<
		Record<"stretch" | "sharp" | "accumulate" | "resolve", GPURenderPipeline>
	> = {};
	private upLayout: GPUBindGroupLayout | null = null;
	private upUniform: GPUBuffer | null = null;
	private upLinear: GPUSampler | null = null;

	/**
	 * Still frames' samples gathered into the history: false while the frame
	 * is drawn smaller only for a fast camera move (the controller's
	 * MotionDrop), when every frame is stretched and the history's two
	 * screen-sized textures would be memory for nothing.
	 */
	private upGather = true;

	setUpscale(
		output: { width: number; height: number } | null,
		mode: UpscaleMode,
		gather = true,
	): void {
		const same =
			this.upMode === mode &&
			this.upGather === gather &&
			this.upOut?.width === output?.width &&
			this.upOut?.height === output?.height;
		this.upOut = output;
		this.upMode = mode;
		this.upGather = gather;
		if (!same) this.makeUpTargets();
	}

	/**
	 * Whether a frame can be brought up now: the passes are built the first
	 * time this is asked, and until they are, a frame drawn smaller would
	 * leave the canvas blank.
	 */
	upscaleReady(): boolean {
		if (!this.device) return false;
		this.makeUpscale();
		return !!this.upPipes.stretch && !!this.upPipes.sharp;
	}

	/** Whether the frame is drawn smaller than the canvas and brought up to it. */
	private upscaling(): boolean {
		const out = this.upOut;
		return (
			this.upMode !== "off" &&
			out !== null &&
			(out.width > this.width || out.height > this.height) &&
			!!this.upIn
		);
	}

	/** Upscaling that gathers still frames' samples, rather than only stretching each frame. */
	private gathering(): boolean {
		return this.upGather && this.upscaling();
	}

	private makeUpscale(): void {
		if (this.upLayout) return;
		const d = this.device;
		const module = d.createShaderModule({ code: UPSCALE_WGSL });
		this.upLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 2, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 3, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
			],
		});
		this.upUniform = d.createBuffer({ size: 48, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		this.upLinear = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		const layout = d.createPipelineLayout({ bindGroupLayouts: [this.upLayout] });
		const make = (entry: string, format: GPUTextureFormat, key: keyof WebGpuView["upPipes"]) =>
			this.pipeline((p) => (this.upPipes[key] = p), {
				layout,
				vertex: { module, entryPoint: "vs" },
				fragment: { module, entryPoint: entry, targets: [{ format }] },
				primitive: { topology: "triangle-list" },
			});
		make("fsStretch", this.format, "stretch");
		make("fsSharp", this.format, "sharp");
		make("fsAccumulate", "rgba16float", "accumulate");
		make("fsResolve", this.format, "resolve");
	}

	/**
	 * The frame the render scale's size, and the history the canvas's: each
	 * made again only where its own size changed, so a frame drawn smaller
	 * for a moment (resize's `keep`) leaves the history as it was.
	 */
	private makeUpTargets(): void {
		const out = this.upOut;
		const wanted =
			!!this.device &&
			this.upMode !== "off" &&
			out !== null &&
			(out.width > this.width || out.height > this.height);
		if (!wanted || this.upIn?.width !== this.width || this.upIn?.height !== this.height) {
			this.upIn?.destroy();
			this.upIn = null;
		}
		const history = this.upHistory[0];
		if (
			!wanted ||
			!this.upGather ||
			history?.width !== out?.width ||
			history?.height !== out?.height
		) {
			for (const t of this.upHistory) t.destroy();
			this.upHistory = [];
		}
		this.still.reset();
		if (!wanted || !out) return;
		this.makeUpscale();
		const d = this.device;
		this.upIn ??= d.createTexture({
			size: [this.width, this.height],
			format: this.format,
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		const target = () =>
			d.createTexture({
				size: [out.width, out.height],
				format: "rgba16float",
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
		if (this.upGather && this.upHistory.length === 0) this.upHistory = [target(), target()];
	}

	/**
	 * The frame onto the canvas: a moving frame stretched (or sharpened,
	 * Always); a still one's samples into the history, which is drawn. The
	 * first still frame after a move is not jittered: it is shown stretched,
	 * and the history starts from the next.
	 */
	private upscalePasses(encoder: GPUCommandEncoder, canvas: GPUTextureView, step: UpStep): void {
		const out = this.upOut;
		const frame = this.upIn;
		if (!out || !frame) return;
		const d = this.device;
		const second = !step.fresh && this.still.count === 2;
		d.queue.writeBuffer(
			this.upUniform!,
			0,
			new Float32Array([
				this.width,
				this.height,
				1 / this.width,
				1 / this.height,
				out.width,
				out.height,
				1 / out.width,
				1 / out.height,
				// The jitter moves clip space up, so the picture down: rows run down the frame.
				this.jitter[0],
				-this.jitter[1],
				step.moving ? MOVING_DECAY : 1,
				second ? 1 : 0,
			]),
		);
		const group = (history: GPUTexture) =>
			d.createBindGroup({
				layout: this.upLayout!,
				entries: [
					{ binding: 0, resource: { buffer: this.upUniform! } },
					{ binding: 1, resource: viewOf(frame) },
					{ binding: 2, resource: this.upLinear! },
					{ binding: 3, resource: viewOf(history) },
				],
			});
		const run = (pipe: GPURenderPipeline | undefined, into: GPUTextureView, bind: GPUBindGroup) => {
			if (!pipe) return false;
			const p = encoder.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [
					{ view: into, loadOp: "clear", clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: "store" },
				],
			});
			p.setPipeline(pipe);
			p.setBindGroup(0, bind);
			p.draw(3);
			p.end();
			return true;
		};
		const [from, into] = [this.upHistory[this.upRead], this.upHistory[1 - this.upRead]];
		const moving = this.upMode === "always" ? this.upPipes.sharp : this.upPipes.stretch;
		if (step.fresh || !from || !into) {
			if (!run(moving, canvas, group(from ?? frame)))
				run(this.upPipes.stretch, canvas, group(frame));
			return;
		}
		if (!step.settled && run(this.upPipes.accumulate, viewOf(into), group(from)))
			this.upRead = 1 - this.upRead;
		if (!run(this.upPipes.resolve, canvas, group(this.upHistory[this.upRead])))
			run(this.upPipes.stretch, canvas, group(from));
	}

	/** The shaders' textures and samplers, made again when one is replaced. */
	private rebind(): void {
		this.bind = this.bindWith(this.reflCube, this.skyUniform, true, true);
		this.ssrBind = null;
		this.ssrShadeBind = null;
		this.shadeBind = null;
		this.lampBind = this.bindWith(this.reflCube, this.skyUniform, false, true);
		// The cube's own faces are drawn with a blank one in its place, and
		// with the new cells, not an ease's: drawn at the swap, as before,
		// they show the cells the picture lands on, and no face keeps a
		// share of the old set once the ease is through.
		this.reflBind = this.bindWith(this.reflBlank);
		// A near refill under way reads what was just made again too: its group,
		// made when it began, still names what was destroyed, and the frame
		// would be refused (Safari: "Invalid CommandEncoder"). Drawn again once
		// through, as what it drew so far was drawn with the old.
		if (this.nearFill) {
			this.nearFill.bind = this.bindWith(this.reflCube, this.skyUniformNext);
			this.nearFill.again = true;
		}
	}

	/**
	 * `lamps`: the half-size lamp pass's textures, for the camera's passes;
	 * otherwise blank ones, for a pass that draws them or never reads them.
	 * `eased`: the camera's and the lamps' passes, which read the cells an
	 * ease after a refill holds while it runs (CellEase); every other pass
	 * reads the cells last filled.
	 */
	private bindWith(
		cube: GPUTexture,
		sky: GPUBuffer = this.skyUniform,
		lamps = false,
		eased = false,
	): GPUBindGroup {
		return this.device.createBindGroup({
			layout: this.layout,
			entries: this.bindEntries(cube, sky, lamps, eased),
		});
	}

	/** bindWith's group, entry by entry: an SSREffect's own group has these and two more (ssrBindNow). */
	private bindEntries(
		cube: GPUTexture,
		sky: GPUBuffer,
		lamps: boolean,
		eased: boolean,
	): GPUBindGroupEntry[] {
		// Blank too where the half-size pass is not drawn and its targets are not held.
		const light = (lamps && this.lampLight) || this.lampBlank;
		const shine = (lamps && this.lampShine) || this.lampBlank;
		const facing = (lamps && this.lampNormal) || this.lampBlank;
		const nearEase = eased && this.easeNear.running ? this.easeSets.near : undefined;
		const coarseEase = eased && this.easeCoarse.running ? this.easeSets.coarse : undefined;
		return [
			{ binding: 0, resource: { buffer: this.uniform } },
			{ binding: 1, resource: this.looks.createView({ dimension: "2d-array" }) },
			{ binding: 2, resource: this.lookSampler },
			{ binding: 3, resource: this.skyImages!.createView({ dimension: "2d-array" }) },
			{ binding: 4, resource: this.skySampler },
			{ binding: 5, resource: viewOf(this.sunTexture!) },
			{ binding: 6, resource: this.skyMaps.createView({ dimension: "2d-array" }) },
			{ binding: 7, resource: this.skyCompare },
			{ binding: 8, resource: { buffer: sky } },
			{ binding: 9, resource: { buffer: this.lightBuffers.data } },
			{ binding: 10, resource: { buffer: this.lightBuffers.table } },
			{ binding: 11, resource: { buffer: this.lightBuffers.index } },
			{ binding: 12, resource: this.sunMaps.createView({ dimension: "2d-array" }) },
			{ binding: 13, resource: { buffer: this.cascadeUniform } },
			{
				binding: 14,
				resource: (nearEase ?? this.cells[this.cellsRead]).createView({ dimension: "3d" }),
			},
			{ binding: 15, resource: this.cellSampler },
			{ binding: 16, resource: cube.createView({ dimension: "cube" }) },
			{ binding: 17, resource: this.reflSampler },
			{ binding: 18, resource: viewOf(light) },
			{ binding: 19, resource: viewOf(shine) },
			{ binding: 20, resource: viewOf(facing) },
			...this.gridEntries(),
			{
				binding: 25,
				resource: (coarseEase ?? this.coarse[this.coarseRead]).createView({ dimension: "3d" }),
			},
			{ binding: 26, resource: this.skyWhole.createView({ dimension: "2d-array" }) },
		];
	}

	// -- SSREffect, Roswaal's own: see ssr.ts and ssrShader --------------------------------

	private ssrUniform!: GPUBuffer;
	/** The place's group's layout, entry by entry: see init. */
	private layoutEntries: GPUBindGroupLayoutEntry[] = [];
	/**
	 * An SSREffect's parts' pipelines read the place's group and two
	 * bindings more, the kept frame and its block (ssrShader): a layout of
	 * their own, made when the first is built, and no other pipeline's.
	 */
	private ssrLayouts: { group: GPUBindGroupLayout; pipeline: GPUPipelineLayout } | null = null;
	private ssrLayoutsNow(): { group: GPUBindGroupLayout; pipeline: GPUPipelineLayout } {
		if (this.ssrLayouts) return this.ssrLayouts;
		const d = this.device;
		const group = d.createBindGroupLayout({
			entries: [
				...this.layoutEntries,
				{ binding: 27, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 28, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		this.ssrLayouts = { group, pipeline: d.createPipelineLayout({ bindGroupLayouts: [group] }) };
		return this.ssrLayouts;
	}
	/** ownShader's modules, by what they hold (ownModuleKey): made when a pipeline first asks. */
	private ownModules = new Map<string, GPUShaderModule>();
	/** The pipelines built from them, and the group each draws with in the place's stead: see litGroup. */
	private ownPipes = new WeakMap<GPURenderPipeline, OwnGroup>();
	/** The SSREffect's group as it is now: made again after the place's is (rebind). */
	private ssrBind: GPUBindGroup | null = null;
	/** The clouds' shadows' groups, the place's and the SSREffect's with the noise: as ssrBind. */
	private shadeBind: GPUBindGroup | null = null;
	private ssrShadeBind: GPUBindGroup | null = null;
	/** The noise view those were made with: made again when it is another. */
	private shadeNoise: GPUTextureView | null = null;
	/** Which own group the pass being drawn has at group 0, null for the place's: see litGroup. */
	private ownBound: OwnGroup | null = null;

	/**
	 * The group a lit pipeline of `kind` built for `bits` draws with in the
	 * place's stead, or null for the place's: an SSREffect's for the parts'
	 * four kinds (the lamps' pass and the images read nothing of it), and
	 * the clouds' shadows' for those and the images (the lamps' pass, which
	 * works out no sun on a face, as it is).
	 */
	private ownGroupOf(kind: LitKind, bits: number): OwnGroup | null {
		const ssr = (bits & FEATURE_BIT.ssr) !== 0 && kind !== "lamps" && kind !== "image";
		const shade = cloudShaded(bits) && kind !== "lamps";
		return ssr ? (shade ? "ssrShade" : "ssr") : shade ? "shade" : null;
	}

	/**
	 * A lit pipeline's descriptor where it is not the place's own: built
	 * from ownShader's module, with the SSREffect's layout where it reads
	 * the kept frame. As it is for any other (ownGroupOf).
	 */
	private ownDesc(
		kind: LitKind,
		desc: GPURenderPipelineDescriptor,
		bits: number,
	): GPURenderPipelineDescriptor {
		const own = this.ownGroupOf(kind, bits);
		// A WeatherEffect's surfaces: the parts' and terrain's, with the place's group.
		const weather = weathered(bits) && kind !== "lamps" && kind !== "image";
		if (!own && !weather) return desc;
		const once = (bits & LIT_GRID_ONCE) !== 0;
		const ssr = own === "ssr" || own === "ssrShade";
		const shade = own === "shade" || own === "ssrShade";
		const key = `${once} ${ssr} ${shade}${weather ? " weather" : ""}`;
		let module = this.ownModules.get(key);
		if (!module) {
			module = this.device.createShaderModule({
				code: ownShader(this.halfOn, once, ssr, shade, weather),
			});
			this.ownModules.set(key, module);
		}
		return {
			...desc,
			...(ssr ? { layout: this.ssrLayoutsNow().pipeline } : {}),
			fragment: { ...desc.fragment!, module },
		};
	}

	/** The group an SSREffect's pipelines draw with: the place's own entries, the kept frame and its block. */
	private ssrBindNow(): GPUBindGroup {
		this.ssrBind ??= this.device.createBindGroup({
			layout: this.ssrLayoutsNow().group,
			entries: [
				...this.bindEntries(this.reflCube, this.skyUniform, true, true),
				// A blank one where none is kept: a set built for an SSREffect drawn a moment after it went.
				{ binding: 27, resource: viewOf(this.ssrSeen?.texture ?? this.lampBlank) },
				{ binding: 28, resource: { buffer: this.ssrUniform } },
			],
		});
		return this.ssrBind;
	}

	/**
	 * The group the clouds' shadows' pipelines draw with, `ssr` the
	 * SSREffect's: its own entries with the clouds' noise in the Sky's sun
	 * image's place (see ownShader). The sun image where there is no noise
	 * yet: a set built for them drawn a moment before it is made.
	 */
	private shadeBindNow(ssr: boolean): GPUBindGroup {
		const noise = this.clouds?.noiseView() ?? null;
		if (noise !== this.shadeNoise) {
			this.shadeNoise = noise;
			this.shadeBind = null;
			this.ssrShadeBind = null;
		}
		const swap = (entries: GPUBindGroupEntry[]) =>
			entries.map((e) => (e.binding === 5 && noise ? { binding: 5, resource: noise } : e));
		if (ssr) {
			this.ssrShadeBind ??= this.device.createBindGroup({
				layout: this.ssrLayoutsNow().group,
				entries: swap([
					...this.bindEntries(this.reflCube, this.skyUniform, true, true),
					{ binding: 27, resource: viewOf(this.ssrSeen?.texture ?? this.lampBlank) },
					{ binding: 28, resource: { buffer: this.ssrUniform } },
				]),
			});
			return this.ssrShadeBind;
		}
		this.shadeBind ??= this.device.createBindGroup({
			layout: this.layout,
			entries: swap(this.bindEntries(this.reflCube, this.skyUniform, true, true)),
		});
		return this.shadeBind;
	}

	/** Group 0 as a lit pipeline reads it: its own where it has one (ownGroupOf), else the place's. */
	private litGroup(pass: GPURenderPassEncoder, pipe: GPURenderPipeline): void {
		const own = this.ownPipes.get(pipe) ?? null;
		if (own === this.ownBound) return;
		pass.setBindGroup(
			0,
			own === "ssr"
				? this.ssrBindNow()
				: own === "shade" || own === "ssrShade"
					? this.shadeBindNow(own === "ssrShade")
					: this.bind,
		);
		this.ownBound = own;
	}
	private setLit(pass: GPURenderPassEncoder, pipe: GPURenderPipeline): void {
		this.litGroup(pass, pipe);
		pass.setPipeline(pipe);
	}
	/** The place's group back at group 0, for what is drawn after the parts. */
	private litDone(pass: GPURenderPassEncoder): void {
		if (this.ownBound === null) return;
		pass.setBindGroup(0, this.bind);
		this.ownBound = null;
	}
	/**
	 * The frame kept for the next one's reflections: its levels' views, the
	 * groups each is drawn from (the first from the frame and depth named),
	 * and its pass's block.
	 */
	private ssrSeen: {
		texture: GPUTexture;
		levels: GPUTextureView[];
		groups: (GPUBindGroup | null)[];
		frame: GPUTexture | null;
		depth: GPUTexture | null;
		params: GPUBuffer;
	} | null = null;
	/** What the kept frame was drawn with and from; null, none kept yet. */
	private ssrSeenFrom: { viewProj: Float32Array; eye: number[] } | null = null;
	/** Frames in a row kept from the same view: see `holdable` in draw. */
	private ssrSeenStill = 0;
	/**
	 * The kept frame's two pipelines, for a depth of as many samples, and the
	 * images' depth a kept frame is drawn with (imageDepthNow); null while
	 * they build.
	 */
	private ssrSeenPipes: {
		layouts: [GPUBindGroupLayout, GPUBindGroupLayout];
		keep: GPURenderPipeline;
		halve: GPURenderPipeline;
		imageDepth: GPURenderPipeline | null;
		samples: number;
	} | null = null;
	/** Whether the frame being drawn is kept for an SSREffect: see imageDepthNow. */
	private ssrKeeping = false;
	private ssrSeenBuilding = 0;
	/** Their build, settled once built or failed: see pipelinesReady. */
	private ssrSeenPending: Promise<void> | null = null;
	/** The exposure the frame's display curve is drawn with: see setCamera. */
	private exposureNow = 1;
	/** 1 / tan of half the camera's FieldOfView: see ssrSees's how.w. */
	private focalNow = 1;

	/**
	 * Whether an SSREffect is drawn: the place has one (and litFor left it
	 * in), the level draws it, and the view is the picture itself, not a
	 * debug view or a profile's probe.
	 */
	private ssrWanted(): boolean {
		return (
			ssrDrawn(this.lighting?.post, this.postOn, this.quality.ssr) &&
			this.render.mode === "lit" &&
			!this.probe
		);
	}

	/**
	 * The kept frame's texture held only while an SSREffect is drawn, at the
	 * size its level and the view's give, and its pipelines asked for. Called
	 * before anything of the frame is encoded, as holdLampTargets is.
	 */
	private holdSeen(bits: number): void {
		const q = this.quality.ssr;
		const settings = this.lighting?.post.ssr;
		if ((bits & FEATURE_BIT.ssr) === 0 || !q || !settings) {
			if (this.ssrSeen) {
				this.dropSeen();
				this.ssrBind = null;
				this.ssrShadeBind = null;
				// Intensity 0: a set built for it, drawn until the next is ready, mixes none in.
				this.device.queue.writeBuffer(this.ssrUniform, 0, new Float32Array(SSR_BLOCK));
			}
			return;
		}
		this.wantSeenPipes();
		const size = seenSize(this.width, this.height, q);
		const was = this.ssrSeen?.texture;
		if (
			!was ||
			was.width !== size.width ||
			was.height !== size.height ||
			was.mipLevelCount !== size.levels
		) {
			this.dropSeen();
			const texture = this.device.createTexture({
				size: [size.width, size.height],
				mipLevelCount: size.levels,
				format: "rgba16float",
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
				label: memoryLabel("frame", "the frame kept for SSR"),
			});
			this.ssrSeen = {
				texture,
				levels: Array.from({ length: size.levels }, (_, k) =>
					texture.createView({ baseMipLevel: k, mipLevelCount: 1 }),
				),
				groups: Array.from({ length: size.levels }, () => null),
				frame: null,
				depth: null,
				params: this.device.createBuffer({ size: 96, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }),
			};
			this.ssrBind = null;
			this.ssrShadeBind = null;
		}
		const from = this.ssrSeenFrom;
		// Under a SketchbookEffect's page, less of it by the page's Reflections.
		const shown =
			this.pageShare === null
				? settings
				: { ...settings, intensity: settings.intensity * this.pageShare };
		const block = ssrBlock(shown, q, from && { ...from, levels: size.levels }, this.focalNow);
		this.device.queue.writeBuffer(this.ssrUniform, 0, block as Float32Array<ArrayBuffer>);
		// What says which parts reflect, Intensity and the weights: kept apart,
		// and numbered anew when either changes, for ssrRows.
		const looks = this.ssrLooks;
		let same = looks.intensity === block[20];
		for (let i = 0; same && i < looks.weights.length; i++)
			same = looks.weights[i] === block[SSR_WEIGHTS_AT + i];
		if (!same) {
			looks.intensity = block[20];
			looks.weights.set(block.subarray(SSR_WEIGHTS_AT, SSR_WEIGHTS_AT + looks.weights.length));
			looks.key++;
		}
	}

	/** The effect's Intensity and each material's weight as last written, and a number for them: see holdSeen. */
	private ssrLooks = { intensity: 0, weights: new Float32Array(MATERIALS.length), key: 0 };
	/** Each list of rows' counts of those that reflect (ssrRowsBefore), for the settings `key` numbers. */
	private ssrRows = new WeakMap<Float32Array, { key: number; before: Uint32Array }>();
	/** Frames drawn since one drew a part that reflects; from SSR_LINGER_FRAMES, the effect's frame work is left out. */
	private ssrQuiet = SSR_LINGER_FRAMES;

	private ssrRowsOf(data: Float32Array, count: number): Uint32Array {
		const { intensity, weights, key } = this.ssrLooks;
		let kept = this.ssrRows.get(data);
		if (!kept || kept.key !== key || kept.before.length !== count + 1) {
			kept = { key, before: ssrRowsBefore(data, count, intensity, weights) };
			this.ssrRows.set(data, kept);
		}
		return kept.before;
	}

	/** Whether this frame draws a part that can reflect: after cull, by the runs it left. */
	private ssrSeesAny(): boolean {
		// A WeatherEffect's wet surfaces: any flat one may hold a puddle that mirrors.
		if (this.weatherCoverWanted() && (this.lighting?.weather?.wetness ?? 0) > 0) return true;
		for (const list of [this.draws, this.glass])
			for (const draw of list) {
				// No rows kept to tell by: taken as reflecting.
				if (!draw.rows) return true;
				const before = this.ssrRowsOf(draw.rows.data, draw.count);
				if (before[draw.count] === 0) continue;
				const runs = this.runs.get(draw);
				if (!runs || ssrInRuns(before, runs)) return true;
			}
		// The see-through parts are drawn in another order each frame: any of a list's, with any drawn.
		for (const draw of this.clear) {
			if (this.ssrRowsOf(draw.source, draw.count)[draw.count] === 0) continue;
			const runs = this.runs.get(draw);
			if (!runs || runs.length > 0) return true;
		}
		return false;
	}

	/**
	 * Whether an SSREffect's frame work is done this frame: the frame drawn
	 * into its own texture and kept, as draw has it. Not where no part on
	 * screen can reflect, when no pixel would read what was kept: a place
	 * whose shiny parts are out of view then pays for the effect's shader
	 * alone, which mixes none in (the kept frame's passes and the
	 * composite were its whole cost there, 18 Dec 2026). It lingers
	 * SSR_LINGER_FRAMES after the last such part, so one coming and going at
	 * the view's edge does not flicker. Once left out, the kept frame is
	 * forgotten: it is no longer the frame before, and the first frame a
	 * part reflects again reads none, as the effect's first frame does.
	 * Called once a frame, after cull.
	 */
	private ssrShowing(): boolean {
		if (this.ortho) this.ssrQuiet = SSR_LINGER_FRAMES;
		else if (this.ssrSeesAny()) this.ssrQuiet = 0;
		else if (this.ssrQuiet < SSR_LINGER_FRAMES) this.ssrQuiet++;
		if (this.ssrQuiet < SSR_LINGER_FRAMES) return true;
		this.ssrSeenFrom = null;
		this.ssrSeenStill = 0;
		return false;
	}

	private dropSeen(): void {
		this.ssrSeen?.texture.destroy();
		this.ssrSeen?.params.destroy();
		this.ssrSeen = null;
		this.ssrSeenFrom = null;
		this.ssrSeenStill = 0;
		this.ssrQuiet = SSR_LINGER_FRAMES;
	}

	/** The kept frame's pipelines, built once for the depth's samples: none drawn with till both are. */
	private wantSeenPipes(): void {
		const samples = this.samples;
		if (this.ssrSeenPipes?.samples === samples || this.ssrSeenBuilding === samples) return;
		this.ssrSeenPipes = null;
		this.ssrSeenBuilding = samples;
		const d = this.device;
		const module = d.createShaderModule({ code: ssrSeenWgsl(samples > 1) });
		const halveLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
			],
		});
		const keepLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
				{
					binding: 2,
					visibility: STAGE.FRAGMENT,
					texture: { sampleType: "depth", multisampled: samples > 1 },
				},
				{ binding: 3, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		const pipe = (layout: GPUBindGroupLayout, entryPoint: string) =>
			d.createRenderPipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
				vertex: { module, entryPoint: "vsWhole" },
				fragment: { module, entryPoint, targets: [{ format: "rgba16float" }] },
				primitive: { topology: "triangle-list" },
			});
		// The images' depth with the margin's fixed part alone: see imageDepthNow.
		const images = this.imageDepthDesc;
		const flat = images
			? d.createRenderPipelineAsync({
					...images,
					depthStencil: {
						format: "depth32float",
						depthWriteEnabled: true,
						depthCompare: "greater",
						depthBias: IMAGE_DEPTH_BIAS.depthBias,
					},
				})
			: null;
		// Not through `pipeline`: one that does not build leaves the effect out, said among the GPU's errors.
		this.ssrSeenPending = Promise.all([
			pipe(keepLayout, "fsKeep"),
			pipe(halveLayout, "fsHalve"),
			flat,
		]).then(
			([keep, halve, imageDepth]) => {
				if (this.ssrSeenBuilding !== samples || this.destroyed) return;
				this.ssrSeenBuilding = 0;
				this.ssrSeenPipes = {
					layouts: [keepLayout, halveLayout],
					keep,
					halve,
					imageDepth,
					samples,
				};
				this.onRedraw?.();
			},
			(err) => this.noteGpuError(`SSR's kept frame did not build: ${String(err)}`),
		);
		this.compiling.push(this.ssrSeenPending);
	}

	/** Whether this frame can be kept, and so is drawn into the frame's own texture: see draw. */
	private seenReady(): boolean {
		return (
			!!this.ssrSeen &&
			!!this.frame &&
			!!this.depth &&
			!!this.compositeGroup &&
			this.ssrSeenPipes?.samples === this.samples
		);
	}

	/**
	 * The frame, the place and its effects drawn into it, kept for the next
	 * one's reflections: made small with each pixel's distance, then halved
	 * level by level. Before the glow and the post effects are laid, so a
	 * reflection has them laid over it once, as everything else has.
	 */
	private keepSeen(encoder: GPUCommandEncoder, camera: Camera): void {
		const s = this.ssrSeen;
		const pipes = this.ssrSeenPipes;
		const frame = this.frame;
		const depth = this.depth;
		const vp = this.frameVp;
		if (!s || !pipes || !frame || !depth || !vp) return;
		const d = this.device;
		if (s.frame !== frame || s.depth !== depth || !s.groups[0]) {
			s.frame = frame;
			s.depth = depth;
			s.groups[0] = d.createBindGroup({
				layout: pipes.layouts[0],
				entries: [
					{ binding: 0, resource: viewOf(frame) },
					{ binding: 1, resource: this.reflSampler },
					{ binding: 2, resource: viewOf(depth) },
					{ binding: 3, resource: { buffer: s.params } },
				],
			});
		}
		const block = new Float32Array(24);
		block.set(invert(vp), 0);
		block.set([camera.eye[0], camera.eye[1], camera.eye[2], this.exposureNow], 16);
		block.set([s.texture.width, s.texture.height, 0, 0], 20);
		d.queue.writeBuffer(s.params, 0, block);
		s.levels.forEach((view, k) => {
			if (k > 0)
				s.groups[k] ??= d.createBindGroup({
					layout: pipes.layouts[1],
					entries: [
						{ binding: 0, resource: s.levels[k - 1] },
						{ binding: 1, resource: this.reflSampler },
					],
				});
			const pass = encoder.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [{ view, loadOp: "clear", storeOp: "store" }],
			});
			pass.setPipeline(k === 0 ? pipes.keep : pipes.halve);
			pass.setBindGroup(0, s.groups[k]);
			pass.draw(3);
			pass.end();
		});
		const from = this.ssrSeenFrom;
		this.ssrSeenStill = from && sameMatrix(from.viewProj, vp) ? this.ssrSeenStill + 1 : 0;
		this.ssrSeenFrom = { viewProj: new Float32Array(vp), eye: [...camera.eye] };
		this.redrawn.ssrKept++;
	}

	// -- the light grid: see gridLamps ---------------------------------------------------

	/** The Light object grid's finest cell, in studs; null, off. */
	private gridCell: number | null = null;
	/** The setting, Automatic resolved against the place's style: see autoLightGrid. */
	private gridSetting: number | null | "auto" = null;
	/** What the place's parts fill, built when the grid first needs it: see occupancy.ts. */
	private occ: Occupancy | null = null;
	/** The cells round the finest cascade on the GPU, wrapped across. */
	private occTex: GPUTexture | null = null;
	/** The window's coarse level, and the mirror it is reduced from: see OccupancyCoarse. */
	private occCoarseTex: GPUTexture | null = null;
	private occCoarse = new OccupancyCoarse();
	/** The occupancy window's lowest cell; null, to be uploaded whole. */
	private occAt: number[] | null = null;
	private occBuilding = false;

	/**
	 * The occupancy window round the finest cascade, its lowest cell at `at`:
	 * whole, or only the slices across it newly takes in, each written where
	 * its place in the world falls (wrapped round in x and z).
	 */
	private syncOccupancy(at: number[]): void {
		const d = this.device;
		const n = OCC_SIZE;
		this.occTex ??= d.createTexture({
			size: [n, n, n],
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
		});
		// Its coarse level, made with it: the fill binds both from its first frame.
		const m = OCC_COARSE_SIZE;
		this.occCoarseTex ??= d.createTexture({
			size: [m, m, m],
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
		});
		// Built in a task of its own, never inside a frame: a large place's
		// parts take a while, and a long frame while the place loads let a
		// texture be replaced under one still being sent. The finest cascade
		// is filled again with it once it is ready.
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
				}, 0);
			}
			return;
		}
		const writes = occupancyWrites(this.occ, this.occAt, at);
		const upload = (texture: GPUTexture, pieces: readonly OccupancyWrite[]) => {
			for (const piece of pieces)
				d.queue.writeTexture(
					{ texture, origin: piece.to },
					piece.bytes,
					{ bytesPerRow: piece.size[0], rowsPerImage: piece.size[1] },
					piece.size,
				);
		};
		upload(this.occTex, writes);
		upload(this.occCoarseTex, this.occCoarse.apply(writes));
		this.occAt = [...at];
	}

	/** The style the grid was filled for: its light falls as Soft's or Realistic's. */
	private gridSoft = false;
	private gridA: GPUTexture | null = null;
	private gridB: GPUTexture | null = null;
	private gridBlank: GPUTexture | null = null;
	private gridSampler!: GPUSampler;
	private gridUniform: GPUBuffer | null = null;
	private gridParams: GPUBuffer[] = [];
	/** Each fill job's cells to fill, a bit each: see lightKeepBits. */
	private gridKeep: GPUBuffer[] = [];
	/** No cell kept: a cascade cleared by the fill (see fillLightGrid). */
	private gridKeepNone: GPUBuffer | null = null;
	private gridPipe: GPUComputePipeline | null = null;
	/** Where each cascade stands now, its lowest cell in whole cells; null, not yet filled. */
	private gridOrigins: (number[] | null)[] = [];
	/** Cascades hidden while filled again after a jump: never here, where they pop in (planLightGrid). */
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

	/** Whether the light grid is still being filled where it is read, or easing in: see lightGridFilling. */
	lightGridFilling(): boolean {
		if (!this.hasLights || !this.gridA) return false;
		return (
			lightGridFilling(this.gridState(), this.gridCell, this.gridStale, this.gridFar) ||
			this.gridFading(this.gridClock())
		);
	}
	/** The clock the grid's fade is timed by, in ms: a test's own where it sets one. */
	private gridClock = () => performance.now();
	/** When each cascade was last cleared after a jump: its fresh cells' stamps count from it. */
	private gridEpoch: number[] = [];
	/** Until when each cascade's cells are still easing in: its last fresh fill, and GRID_FADE. */
	private gridFadeUntil: number[] = [];
	/** Whether the uniform last written had a cascade easing in: written once more when none is. */
	private gridFadeShown = false;
	/** Whether cascade `k` is easing in at `now`: a fresh fill under way, or its last cells' fade. */
	private gridFadingAt(k: number, now: number): boolean {
		return this.gridPlan.fresh(k) || now < (this.gridFadeUntil[k] ?? Number.NEGATIVE_INFINITY);
	}
	private gridFading(now: number): boolean {
		for (let k = 0; k < LIGHT_GRID_CASCADES; k++) if (this.gridFadingAt(k, now)) return true;
		return false;
	}
	/** The lights or their switches changed: every cascade filled again. */
	private gridStale = true;
	/** The light grid's steps as the eye moves, filled a budget a frame: see GridFillPlan. */
	private gridPlan = new GridFillPlan();

	/**
	 * A light grid cascade part way through a whole fill, for MotionBudget:
	 * "popping" where it was cleared after a jump and is read as it fills,
	 * its cells not yet filled giving no light (LightGridPop); "whole" where
	 * it is read as it was meanwhile; null with none.
	 */
	private gridWholePending(): "popping" | "whole" | null {
		if (this.gridCell === null || !this.hasLights) return null;
		let whole = false;
		for (let k = 0; k < LIGHT_GRID_CASCADES; k++) {
			if (this.gridPlan.fresh(k)) return "popping";
			if (this.gridPlan.whole(k)) whole = true;
		}
		return whole ? "whole" : null;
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
		const cell = autoLightGrid(this.gridSetting, soft);
		if (cell === this.gridCell || !this.device) {
			this.writeGridUniform();
			return;
		}
		this.gridCell = cell;
		this.gridOrigins = [];
		this.gridHidden = [];
		this.gridRefill = [];
		this.gridStale = true;
		if (cell !== null && !this.gridA) {
			// Each cascade's slices up and down in turn, each followed by a guard
			// slice (see gridDepth).
			const size = [
				LIGHT_GRID_CELLS,
				LIGHT_GRID_CELLS,
				(LIGHT_GRID_CELLS + 1) * LIGHT_GRID_CASCADES,
			];
			const make = () =>
				this.device.createTexture({
					size,
					dimension: "3d",
					format: "rgba16float",
					usage: TEXTURE.STORAGE_BINDING | TEXTURE.TEXTURE_BINDING,
				});
			this.gridA = make();
			this.gridB = make();
		}
		this.writeGridUniform();
		if (this.bind) this.rebind();
		this.onRedraw?.();
	}

	/** Group 0's grid entries: the cascades, or blanks while the grid is off. */
	private gridEntries(): GPUBindGroupEntry[] {
		const d = this.device;
		this.gridUniform ??= d.createBuffer({
			size: 16 * (LIGHT_GRID_CASCADES + 1 + GRID_FADE_VECS),
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.gridSampler ??= d.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			addressModeU: "repeat",
			addressModeV: "repeat",
			addressModeW: "clamp-to-edge",
		});
		this.gridBlank ??= d.createTexture({
			size: [1, 1, 1],
			dimension: "3d",
			format: "rgba16float",
			usage: TEXTURE.TEXTURE_BINDING,
		});
		const a = this.gridA ?? this.gridBlank;
		const b = this.gridB ?? this.gridBlank;
		return [
			{ binding: 21, resource: { buffer: this.gridUniform } },
			{ binding: 22, resource: a.createView({ dimension: "3d" }) },
			{ binding: 23, resource: b.createView({ dimension: "3d" }) },
			{ binding: 24, resource: this.gridSampler },
		];
	}

	/** The box round every light's reach: see lightReach. */
	private lightReach: { min: number[]; max: number[] } | null = null;
	/**
	 * Every light reaches only inside gridOnlyBox: a part's pixels past it get
	 * no light from the per-pixel loop either, so every solid part is drawn
	 * grid-only, a floor wider than the grid too.
	 */
	private gridOnlyAll = false;
	/**
	 * The test switch gridOnlyTest, this frame (see cull): every solid part is
	 * drawn grid-only as with gridOnlyAll, though some light lies past the
	 * grid, whose light then reaches no pixel past the coarsest cascade.
	 */
	private gridOnlyForced = false;
	/** The box a part must be wholly inside to be drawn grid-only (LIT_GRID_ONLY); null while it cannot be. */
	private gridOnlyBox: { min: number[]; max: number[] } | null = null;
	/** Each draw's lists for the split, kept and emptied each frame: see cull. */
	private splitKept = new WeakMap<
		object,
		{ all: number[]; grid: number[]; dark: number[]; rest: number[] }
	>();
	/** Each draw's runs drawn grid-only, with no light objects, and as before, this frame: see cull. */
	private runsGrid = new Map<object, number[]>();
	private runsDark = new Map<object, number[]>();
	private runsRest = new Map<object, number[]>();
	/** The solid parts' pipelines built for one FEATURES each; null while compiling. */
	private solidPairs = new Map<number, SolidPair | null>();
	/** Each pair asked for, done when built or failed: see pipelinesReady. */
	private solidPending = new Map<number, Promise<void>>();

	/**
	 * The solid parts' pipelines built for `features` (the switches' bits, and
	 * LIT_GRID_ONLY or less the lights'); null until compiled, when the parts
	 * draw with the switches' own.
	 */
	private solidPairFor(features: number): SolidPair | null {
		const built = this.solidPairs.get(features);
		if (built !== undefined) return built;
		this.solidPairs.set(features, null);
		const run = this.lineFor(features);
		const make = (kind: "solid" | "solidWrite") =>
			run(() => {
				const plain = this.litDescs[kind];
				if (!plain) return Promise.reject(new Error(`no ${kind}`));
				const desc = this.ownDesc(kind, plain, features);
				const fragment = desc.fragment!;
				return this.device.createRenderPipelineAsync({
					...desc,
					fragment: {
						...fragment,
						module: desc === plain ? this.litModule(fragment.module, features) : fragment.module,
						constants: { ...fragment.constants, ...litConstants(features) },
					},
				});
			});
		const pending = Promise.all([make("solid"), make("solidWrite")]).then(
			([solid, solidWrite]) => {
				const own = this.ownGroupOf("solid", features);
				if (own) for (const p of [solid, solidWrite]) this.ownPipes.set(p, own);
				this.solidPairs.set(features, { solid, solidWrite });
				this.onRedraw?.();
			},
			// Not built: those parts go on drawing with the switches' own pipelines.
			(err) => {
				this.buildsFailed++;
				this.noteGpuError(`The parts' pipelines for ${features} did not build: ${String(err)}`);
			},
		);
		this.solidPending.set(features, pending);
		return null;
	}

	/** Terrain's lit pipelines, by terrainKey: see terrainPairFor. */
	private terrainPairs = new Map<number, SolidPair | null>();
	private terrainPending = new Map<number, Promise<unknown>>();

	/**
	 * Terrain's pipelines' key: the switches' bits as a u32, and past them
	 * whether the level varies its textures (UNTILE), and all a lit key has
	 * there. Without a WeatherEffect's and the clouds' shadows' bits, which it
	 * left out until 1.1.0-rc.32, ground drawn before one was turned on stayed
	 * dry, and unshaded, until the place was opened again.
	 */
	private terrainKey(features: number): number {
		const untile = this.quality.terrainUntile === true ? 2 ** 32 : 0;
		return (features >>> 0) + untile + pastBits(features);
	}

	/**
	 * terrainPairFor's, or while they compile the same switches' with the
	 * debugging views or without, as litMeanwhile, or without the weather and
	 * the clouds' shadows: the parts' pipelines, drawn for want of any, map
	 * terrain's textures another way.
	 */
	private terrainPairNow(features: number): SolidPair | null {
		const own = this.terrainPairFor(features);
		if (own) return own;
		const kept = (bits: number) => this.terrainPairs.get(this.terrainKey(bits));
		const plain = plainBits(features);
		const bare = drawnBare(this.render.mode)
			? (kept(asBare(features, !isBare(features))) ?? kept(asBare(plain, true)))
			: null;
		return bare ?? kept(plain) ?? null;
	}

	/**
	 * Terrain's solid pipelines for these switches: the parts' own, built
	 * with TERRAIN, which maps its textures from three sides (terrainLook)
	 * where the parts' map from one. Null while compiling. Only a place with
	 * terrain asks; the parts' pipelines never carry its lookups.
	 */
	private terrainPairFor(features: number): SolidPair | null {
		const key = this.terrainKey(features);
		const untile = this.quality.terrainUntile === true;
		const built = this.terrainPairs.get(key);
		if (built !== undefined) return built;
		this.terrainPairs.set(key, null);
		const run = this.lineFor(features);
		const make = (kind: "solid" | "solidWrite") =>
			run(() => {
				const desc = this.terrainDesc(kind, features, untile);
				if (!desc) return Promise.reject(new Error(`no ${kind}`));
				return this.device.createRenderPipelineAsync(desc);
			});
		const pending = Promise.all([make("solid"), make("solidWrite")]).then(
			([solid, solidWrite]) => {
				const own = this.ownGroupOf("solid", features);
				if (own) for (const p of [solid, solidWrite]) this.ownPipes.set(p, own);
				this.terrainPairs.set(key, { solid, solidWrite });
				this.onRedraw?.();
			},
			// Not built: terrain goes on drawing with the parts' pipelines.
			(err) => {
				this.buildsFailed++;
				this.noteGpuError(`Terrain's pipelines for ${features} did not build: ${String(err)}`);
			},
		);
		this.terrainPending.set(key, pending);
		return null;
	}

	/** One of terrainPairFor's pipelines, described; null before the parts' own is. */
	private terrainDesc(
		kind: "solid" | "solidWrite",
		features: number,
		untile: boolean,
	): GPURenderPipelineDescriptor | null {
		const plain = this.litDescs[kind];
		if (!plain) return null;
		const desc = this.ownDesc(kind, plain, features);
		const fragment = desc.fragment!;
		return {
			...desc,
			// Its blend words, a third buffer the parts' pipelines have none of.
			vertex: {
				...desc.vertex,
				entryPoint: "vsTerrain",
				buffers: [...(desc.vertex.buffers ?? []), TERRAIN_BLEND],
			},
			fragment: {
				...fragment,
				module: desc === plain ? this.litModule(fragment.module, features) : fragment.module,
				constants: {
					...fragment.constants,
					...litConstants(features),
					TERRAIN: 1,
					UNTILE: untile ? 1 : 0,
				},
			},
		};
	}

	/**
	 * Terrain's blocks and its grass, by terrain's own pipelines (`own`). With
	 * its test switch (terrainGridTest), split as cull split the parts: what is
	 * inside the light grid drawn grid-only, what no light reaches with no
	 * light objects' code, and the rest as before; each by `own` until its
	 * pipelines are built. A block is one draw of one chunk, so the split adds
	 * no draws. Cliffside Haven's ground covers 58 to 96% of a view and no
	 * light reaches 56 of its 82 blocks, yet every pixel of it was drawn by a
	 * program holding the loop over the light objects (24 Dec 2026).
	 */
	private drawTerrain(
		pass: GPURenderPassEncoder,
		features: number,
		own: SolidPair,
		lean: boolean,
	): void {
		const pick = (p: SolidPair | null) => {
			const use = p ?? own;
			return lean ? use.solidWrite : use.solid;
		};
		const ground = [...this.terrainOwn];
		const split = featureOn(this.render.features, "terrainGridTest");
		if (!split) {
			this.setLit(pass, pick(own));
			this.solids(pass, ground);
			return;
		}
		const grid = this.gridOnlyBox ? this.terrainGridFor(features) : null;
		if (this.runsGrid.size === 0 && this.runsDark.size === 0) {
			this.setLit(pass, pick(this.gridOnlyAll || this.gridOnlyForced ? grid : null));
			this.solids(pass, ground);
			return;
		}
		// A group with none of the ground in view is passed over, its pipeline not set.
		const drawn = (by: Map<object, number[]>) => ground.filter((d) => (by.get(d)?.length ?? 0) > 0);
		const inGrid = drawn(this.runsGrid);
		if (inGrid.length > 0) {
			this.setLit(pass, pick(grid));
			this.solids(pass, inGrid, false, this.runsGrid);
		}
		const dark = drawn(this.runsDark);
		if (dark.length > 0) {
			this.setLit(pass, pick(this.terrainPairFor(darkBits(features))));
			this.solids(pass, dark, false, this.runsDark);
		}
		// The rest, and a draw in no group, whole.
		const rest = ground.filter((d) => this.runsRest.get(d)?.length !== 0);
		if (rest.length > 0) {
			this.setLit(pass, pick(own));
			this.solids(pass, rest, false, this.runsRest);
		}
	}

	/** Terrain's pipelines for these switches, grid-only, as gridOnlyFor; null with no grid or while compiling. */
	private terrainGridFor(bits: number): SolidPair | null {
		return (bits & LIT_GRID) === 0 ? null : this.terrainPairFor(gridOnlyBits(bits));
	}

	/** The camera's draws without terrain's, kept for the list they were taken from. */
	private partsOf: { from: Draw[]; parts: Draw[] } | null = null;
	private steadyParts(): Draw[] {
		if (this.partsOf?.from !== this.steady)
			this.partsOf = {
				from: this.steady,
				parts: this.steady.filter((d) => !this.terrainOwn.has(d)),
			};
		return this.partsOf.parts;
	}

	/** gridOnceShader's module, made the first time a pipeline asks for it. */
	private gridOnceModule?: GPUShaderModule;

	/**
	 * The module a lit pipeline built for `bits` compiles: the place's own
	 * (`module`), or with LIT_GRID_ONCE, gridOnceShader's, in the same
	 * precision.
	 */
	private litModule(module: GPUShaderModule, bits: number): GPUShaderModule {
		if ((bits & LIT_GRID_ONCE) === 0) return module;
		this.gridOnceModule ??= this.device.createShaderModule({
			code: gridOnceShader(this.halfOn),
		});
		return this.gridOnceModule;
	}

	/** The solid parts' pipelines for these switches, grid-only (LIT_GRID_ONLY); null with no grid or while compiling. */
	private gridOnlyFor(bits: number): SolidPair | null {
		return (bits & LIT_GRID) === 0 ? null : this.solidPairFor(gridOnlyBits(bits));
	}

	/** The solid parts' pipelines for these switches less every light object's code; null while compiling. */
	private darkFor(bits: number): SolidPair | null {
		return this.solidPairFor(darkBits(bits));
	}

	/** Where each light can light (lightBounds), before the grid's spread. */
	private lightSpheres: Float32Array | null = null;
	/** When the lights last changed: a part is told dark only once they have been still a while. */
	private lightsMovedAt = Number.NEGATIVE_INFINITY;
	/** Each chunk list's lit marks (1 where some light reaches), for the lights and grid they were found for. */
	private chunksLitKept = new WeakMap<readonly Chunk[], { key: number; lit: Uint8Array }>();
	/** Light-against-chunk tests left this frame: see chunksLit. */
	private litBudget = 0;

	/**
	 * Which of `chunks` some light reaches: its sphere round the chunk's box,
	 * grown by the grid's spread (two of its coarsest cells, and a finest one:
	 * light read between cells blurs that far). Found once for the lights and
	 * grid `key` names, LIT_TESTS_A_FRAME tests a frame at most across the
	 * place; null for a list not yet done, whose parts are drawn as lit.
	 */
	private chunksLit(chunks: readonly Chunk[], key: number): Uint8Array | null {
		const kept = this.chunksLitKept.get(chunks);
		if (kept && kept.key === key) return kept.lit;
		const spheres = this.lightSpheres;
		if (!spheres) return null;
		const n = spheres.length / LIGHT_BOUNDS_STRIDE;
		if (this.litBudget < chunks.length * n) return null;
		this.litBudget -= chunks.length * n;
		const cell = this.gridCell;
		const spread =
			cell === null ? 0 : cell * 2 ** (lightGridCascades(cell, this.gridFar) - 1) * 2 + cell;
		const lit = new Uint8Array(chunks.length);
		for (let i = 0; i < chunks.length; i++) {
			const { min, max } = chunks[i];
			for (let k = 0; k < n; k++) {
				if (boundsReach(spheres, k, min, max, spread)) {
					lit[i] = 1;
					break;
				}
			}
		}
		this.chunksLitKept.set(chunks, { key, lit });
		return lit;
	}

	/**
	 * Where the cascades stand, whether the grid is on, and which cascades'
	 * cells are easing in: read wherever it is on, a cell not yet filled
	 * giving no light (see gridRead).
	 */
	private writeGridUniform(): void {
		if (!this.gridUniform) return;
		const block = new Float32Array(4 * (LIGHT_GRID_CASCADES + 1 + GRID_FADE_VECS));
		const cell = this.gridCell;
		const on = cell !== null && this.hasLights;
		// A cascade hidden or not yet filled stands where no pixel is inside it:
		// the shaders read the next coarser past it, as past its edge.
		for (let k = 0; k < LIGHT_GRID_CASCADES; k++) {
			if (cell === null) continue;
			const at = this.gridOrigins[k];
			const size = cell * 2 ** k;
			if (!at || this.gridHidden[k]) {
				block.set([GRID_HIDDEN_AT, GRID_HIDDEN_AT, GRID_HIDDEN_AT, size], k * 4);
				continue;
			}
			block.set([...at.map((c) => c * size), size], k * 4);
		}
		block[LIGHT_GRID_CASCADES * 4] = on ? 1 : 0;
		// Each cascade's seconds since it was cleared, while its cells ease in;
		// -1, steady, read as before.
		const now = this.gridClock();
		this.gridFadeShown = false;
		for (let k = 0; k < LIGHT_GRID_CASCADES; k++) {
			const fading = on && this.gridFadingAt(k, now);
			if (fading) this.gridFadeShown = true;
			block[(LIGHT_GRID_CASCADES + 1) * 4 + k] = fading
				? (now - (this.gridEpoch[k] ?? now)) / 1000
				: -1;
		}
		// Where a part's every pixel reads the coarsest cascade or a finer one:
		// gridLamps reads a cascade a cell in from its edge, half the finest
		// cell out from the face; a cell more besides, to be sure. Filled or
		// not: a cell not yet filled gives no light, with no loop to fall to.
		const outer = on && cell !== null ? lightGridOuter(this.gridState(), cell, this.gridFar) : null;
		if (outer && cell !== null) {
			const { at, size } = outer;
			const inset = size * 2 + cell * 0.5;
			const min = at.map((c) => c * size + inset);
			const max = at.map((c) => c * size + size * LIGHT_GRID_CELLS - inset);
			this.gridOnlyBox = { min, max };
		} else this.gridOnlyBox = null;
		const reach = this.lightReach;
		const box = this.gridOnlyBox;
		this.gridOnlyAll =
			!!box &&
			!!reach &&
			reach.min.every((v, a) => v >= box.min[a]) &&
			reach.max.every((v, a) => v <= box.max[a]);
		block[LIGHT_GRID_CASCADES * 4 + 1] = this.lighting?.soft ? 1 : 0;
		// The cascades' blend in cells, read in gridOnceShader's module alone.
		block[LIGHT_GRID_CASCADES * 4 + 2] = featureOn(this.render.features, "gridNarrowTest") ? 1 : 2;
		this.device.queue.writeBuffer(this.gridUniform, 0, block);
	}

	/**
	 * The light grid's cells that are due, filled by a compute pass: every
	 * cascade when the lights or their switches changed; otherwise only the
	 * cells a cascade newly takes in as the eye moves (lightGridMove), and a
	 * whole cascade when the eye jumps past it: moved at once and cleared, its
	 * cells filled in view first and eased in (planLightGrid's pop-in).
	 */
	private fillLightGrid(encoder: GPUCommandEncoder, eye: number[], wholeAllowed: boolean): boolean {
		const cell = this.gridCell;
		if (cell === null || !this.gridA || !this.gridB || !this.hasLights) return false;
		const d = this.device;
		// Built away from the frame (see buildLater): until it is, nothing is
		// planned, so no cascade is read and the light objects are worked out
		// at each pixel; once built, every cascade is filled (gridStale).
		if (!this.gridPipe) {
			this.buildLater(
				"The light grid's fill",
				() =>
					d.createComputePipelineAsync({
						layout: "auto",
						compute: { module: d.createShaderModule({ code: GRID_FILL }), entryPoint: "fill" },
					}),
				(pipe) => {
					this.gridPipe = pipe;
					this.gridStale = true;
				},
			);
			return false;
		}
		const stale = this.gridStale;
		this.gridStale = false;
		const dirty = this.gridDirty;
		this.gridDirty = [];
		// A jump's bricks in or near the view first, nearest first: see lightGridRank.
		const planes = this.viewPlanes();
		const rank = lightGridRank(
			this.gridState(),
			eye,
			cell,
			planes ? (min, max) => boxInView(planes, min, max) : undefined,
		);
		const { jobs, clears, whole, more } = planLightGrid(
			this.gridState(),
			eye,
			cell,
			stale,
			wholeAllowed,
			dirty,
			this.gridFar,
			{ rank },
		);
		const now = this.gridClock();
		for (const k of clears) {
			this.gridEpoch[k] = now;
			this.gridFadeUntil[k] = Number.NEGATIVE_INFINITY;
		}
		for (const { k, fresh } of jobs) if (fresh) this.gridFadeUntil[k] = now + GRID_FADE * 1000;
		const fading = this.gridFading(now);
		if (more || fading) this.onRedraw?.();
		if (jobs.length === 0 && clears.length === 0) {
			// Easing in: the uniform's times each frame, and once more when done.
			if (fading || this.gridFadeShown) this.writeGridUniform();
			return false;
		}
		// What parts fill round the finest cascade, before its cells are filled:
		// round where it is going, while it steps.
		const finest = this.gridPlan.target(0) ?? this.gridOrigins[0];
		const occAt = finest
			? [finest[0] - OCC_MARGIN, finest[1] - OCC_MARGIN, finest[2] - OCC_MARGIN]
			: null;
		if (occAt) this.syncOccupancy(occAt);
		// Not yet made (no finest cascade yet): the next frame, every cascade
		// filled again, as one moved here would hold the light of where it was.
		if (!this.occTex) {
			this.gridStale = true;
			return false;
		}
		// The cascades cleared first, every cell's light none and its stamp
		// GRID_STAMP_EMPTY, by the fill with no cell kept (gridKeepNone).
		const n = LIGHT_GRID_CELLS;
		const work = [
			...clears.map((k) => ({
				k,
				region: { min: this.gridOrigins[k] as number[], count: [n, n, n] },
				stamp: GRID_STAMP_EMPTY,
			})),
			...jobs.map(({ k, region, fresh }) => ({
				k,
				region,
				stamp: fresh ? (now - (this.gridEpoch[k] ?? now)) / 1000 : GRID_STAMP_DONE,
			})),
		];
		this.gridKeepNone ??= d.createBuffer({
			size: LIGHT_GRID_CELLS ** 3 / 8,
			usage: BUFFER.STORAGE,
		});
		const keepNone = this.gridKeepNone;
		// A block each: all are written before the pass runs.
		while (this.gridParams.length < work.length)
			this.gridParams.push(d.createBuffer({ size: 64, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }));
		// And a bit a cell of which to fill, a whole cascade's at most.
		while (this.gridKeep.length < work.length)
			this.gridKeep.push(
				d.createBuffer({
					size: LIGHT_GRID_CELLS ** 3 / 8,
					usage: BUFFER.STORAGE | BUFFER.COPY_DST,
				}),
			);
		const boxes = this.scene ? boxesWith(this.scene, this.terrainBoxes) : null;
		const bits = this.render ? renderDebug(this.render)[1] : 0;
		const soft = this.lighting?.soft ? 1 : 0;
		// Timed as its own stage (lightGrid), as the sky's compute pass is: a
		// profile showed it at nothing before, as no pass of it was stamped.
		const pass = encoder.beginComputePass({
			timestampWrites: this.stamp(null) as GPUComputePassTimestampWrites | undefined,
		});
		pass.setPipeline(this.gridPipe);
		work.forEach(({ k, region, stamp }, j) => {
			const size = cell * 2 ** k;
			const clear = stamp === GRID_STAMP_EMPTY;
			d.queue.writeBuffer(
				this.gridParams[j],
				0,
				new Float32Array([
					...region.min.map((c) => c * size),
					size,
					k,
					bits,
					soft,
					stamp,
					...region.count,
					// The finest cascade's cell: see GRID_FILL's lift.
					cell,
					...(occAt ?? [0, 0, 0]),
					// Blocking and what each cell keeps: the finest cascade alone.
					k === 0 && occAt && this.occ && !clear ? 1 : 0,
				]),
			);
			if (!clear)
				d.queue.writeBuffer(
					this.gridKeep[j],
					0,
					lightKeepBits(boxes, region.min, region.count, size),
				);
			pass.setBindGroup(
				0,
				d.createBindGroup({
					layout: this.gridPipe!.getBindGroupLayout(0),
					entries: [
						{ binding: 0, resource: { buffer: this.lightBuffers.data } },
						{ binding: 1, resource: { buffer: this.lightBuffers.table } },
						{ binding: 2, resource: { buffer: this.lightBuffers.index } },
						{ binding: 3, resource: { buffer: this.gridParams[j] } },
						{ binding: 4, resource: this.gridA!.createView({ dimension: "3d" }) },
						{ binding: 5, resource: this.gridB!.createView({ dimension: "3d" }) },
						{ binding: 6, resource: this.occTex!.createView({ dimension: "3d" }) },
						{ binding: 7, resource: this.occCoarseTex!.createView({ dimension: "3d" }) },
						{ binding: 8, resource: { buffer: clear ? keepNone : this.gridKeep[j] } },
					],
				}),
			);
			const [x, y, z] = region.count;
			pass.dispatchWorkgroups(Math.ceil((x * y * z) / FILL_GROUP));
			if (!clear) this.redrawn.lightGrid += region.count[0] * region.count[1] * region.count[2];
		});
		pass.end();
		this.writeGridUniform();
		return whole;
	}

	// -- the lamp light at half size: see lampsAt ---------------------------------------

	/**
	 * The half-size pass's targets, held only while a frame draws it (see
	 * holdLampTargets): about 29 MiB at 2732 x 1876 that every frame at
	 * Full resolution held for nothing. The camera's passes read lampBlank
	 * in their place while they are absent.
	 */
	private lampLight?: GPUTexture;
	private lampShine?: GPUTexture;
	/** Each sample's surface direction: see lampAgrees. */
	private lampNormal?: GPUTexture;
	private lampDepth?: GPUTexture;
	private lampBlank!: GPUTexture;
	/** Group 0 for the lamp pass, with blank lamp textures: it draws the real ones. */
	private lampBind!: GPUBindGroup;
	private lampsPipe?: GPURenderPipeline;

	/** Light objects' resolution: full, the lamp pass not drawn; half or quarter its share. */
	private lampModeNow: "full" | "half" | "quarter" = "full";

	/** The sky's share at half or a quarter of the pixels: see skyAt. */
	private skyModeNow: "full" | "half" | "quarter" = "full";

	/** Ambient lighting's Grid (Settings): see FEATURE_BIT.skyGrid. */
	private ambientGrid = false;

	/**
	 * The device's uncaptured errors, each message once, at most GPU_ERRORS:
	 * a pass the browser refuses draws nothing and says so only here, which a
	 * tablet's user never sees (Highlights on an iPad, 26 Nov 2026). A
	 * benchmark's results carry them.
	 */
	private seenErrors: string[] = [];

	gpuErrors(): readonly string[] {
		return this.seenErrors;
	}

	/**
	 * Pipelines built on first need, compiled away from the frame: the key of
	 * each being built, or that could not be. Safari compiles a pipeline made
	 * synchronously in its GPU process's own turn, which the frame then waits
	 * on; built asynchronously, the frame goes on without it (skipping or
	 * standing in for what needs it) and is drawn again once it is ready.
	 */
	private building = new Set<string>();
	/** Pipelines that did not build: kept as building, so they are not tried again, and left out of pipelinesBuilding. */
	private buildsFailed = 0;

	/** Pipelines asked for and still compiling: see RenderView.pipelinesBuilding. */
	pipelinesBuilding(): number {
		let n = this.building.size;
		for (const built of [this.litBuilt, this.passBuilt, this.solidPairs])
			for (const v of built.values()) if (v === null) n++;
		return Math.max(0, n - this.buildsFailed);
	}

	private buildLater<T>(key: string, make: () => Promise<T>, done: (built: T) => void): void {
		if (this.building.has(key)) return;
		this.building.add(key);
		make().then(
			(built) => {
				this.building.delete(key);
				done(built);
				this.onRedraw?.();
			},
			// Kept as building, so it is not tried again each frame.
			(err) => {
				this.buildsFailed++;
				this.noteGpuError(`${key} did not build: ${String(err)}`);
			},
		);
	}

	private noteGpuError(message: string): void {
		const text = message.trim().replace(/\s+/g, " ").slice(0, 400);
		// Each message once in the list, and how often it came: a refused frame
		// again reads the same, and would otherwise be one where it was many.
		this.errorTimes.set(text, (this.errorTimes.get(text) ?? 0) + 1);
		if (this.seenErrors.length >= GPU_ERRORS || this.seenErrors.includes(text)) return;
		this.seenErrors.push(text);
	}

	private readonly errorTimes = new Map<string, number>();

	/** How many times each message in gpuErrors came. */
	gpuErrorTimes(): ReadonlyMap<string, number> {
		return this.errorTimes;
	}

	setAmbientGrid(on: boolean): void {
		if (on === this.ambientGrid) return;
		this.ambientGrid = on;
		this.onRedraw?.();
	}

	/** Sky light reach (Settings), studs from the eye; 0, unlimited: see skyVisibility. */
	private skyReach = 0;

	setSkyReach(studs: number): void {
		if (studs === this.skyReach) return;
		this.skyReach = studs;
		this.writeSkyReach();
		this.placeHeld = false;
		// The reflection cube's faces are lit through it too.
		this.reflStale();
		this.onRedraw?.();
	}

	/**
	 * skyU.nearSet.z, in both sky blocks. The near set's own writes leave it
	 * be (x and y alone), so it is written only here.
	 */
	private writeSkyReach(): void {
		if (!this.skyUniform) return;
		for (const b of [this.skyUniform, this.skyUniformNext])
			this.device.queue.writeBuffer(b, SKY_BLOCK * 4 + 24, new Float32Array([this.skyReach]));
	}

	/** Sun shadow resolution: Settings', half or full. */
	private sunModeNow: "full" | "half" = "full";

	setSunMode(mode: "full" | "half"): void {
		if (mode === this.sunModeNow) return;
		this.sunModeNow = mode;
		this.onRedraw?.();
	}

	setSkyMode(mode: "full" | "half" | "quarter"): void {
		if (mode === this.skyModeNow) return;
		const was = this.halfShare();
		this.skyModeNow = mode;
		if (this.halfShare() !== was && this.device && this.lampLight) {
			this.makeLampTargets();
			if (this.bind) this.rebind();
		}
		this.onRedraw?.();
	}

	/** The half-size pass's share of the frame across: a quarter where the lights or the sky ask for it. */
	private halfShare(): number {
		return this.lampModeNow === "quarter" || this.skyModeNow === "quarter" ? 4 : 2;
	}

	/** The half-size pass's step across the render: see halfPassStep. */
	private halfStep(): number {
		return halfPassStep(this.halfShare(), this.width, this.canvas?.clientWidth ?? 0);
	}

	setLampMode(mode: "full" | "half" | "quarter"): void {
		if (mode === this.lampModeNow) return;
		const was = this.halfShare();
		this.lampModeNow = mode;
		if (this.halfShare() !== was && this.device && this.lampLight) {
			this.makeLampTargets();
			if (this.bind) this.rebind();
		}
	}

	/**
	 * The half-size pass's bits: the lights' as the lamp mode says, where the
	 * place has lights; the sky's as the sky mode says, where Sky shadows is on.
	 */
	private lampBit(bits: number): number {
		let out =
			bits &
			~(FEATURE_BIT.halfLamps | FEATURE_BIT.halfSky | FEATURE_BIT.halfSun | FEATURE_BIT.skyGrid);
		// The sun's shadow at half size, where it is drawn at all.
		if (this.sunModeNow === "half" && this.render.features.sunShadows && this.lighting?.sunShadows)
			out |= FEATURE_BIT.halfSun;
		if (this.ambientGrid && bits & FEATURE_BIT.skyShadows) out |= FEATURE_BIT.skyGrid;
		if (
			this.lampModeNow !== "full" &&
			this.hasLights &&
			this.gridCell === null &&
			lightObjectsOn(this.render.features)
		)
			out |= FEATURE_BIT.halfLamps;
		if (this.skyModeNow !== "full" && bits & FEATURE_BIT.skyShadows) out |= FEATURE_BIT.halfSky;
		return out;
	}

	/** Whether the last frame drew with the pipelines for every switch, its own still being built. */
	genericFrame = false;

	/**
	 * The lamp pass's targets made where the frame's bits draw the half-size
	 * pass and they are not there, and given back where it does not: the
	 * shaders read them only under those bits, built in or read from debug.y
	 * alike (has), so a pass without them reads lampBlank and draws the same.
	 * Called before anything of the frame is encoded, so nothing waiting to be
	 * submitted names what is destroyed; the groups naming them are made again.
	 */
	private holdLampTargets(bits: number): void {
		const want = (bits & HALF_PASS_BITS) !== 0;
		if (want === !!this.lampLight) return;
		if (want) this.makeLampTargets();
		else this.dropLampTargets();
		if (this.bind) this.rebind();
	}

	private dropLampTargets(): void {
		for (const t of [this.lampLight, this.lampShine, this.lampNormal, this.lampDepth]) t?.destroy();
		this.lampLight = this.lampShine = this.lampNormal = this.lampDepth = undefined;
	}

	/** The lamp pass's targets, half or a quarter of the frame across and down. */
	private makeLampTargets(): void {
		const d = this.device;
		for (const t of [this.lampLight, this.lampShine, this.lampNormal, this.lampDepth]) t?.destroy();
		const share = this.halfStep();
		const size = [
			Math.max(1, Math.ceil(this.width / share)),
			Math.max(1, Math.ceil(this.height / share)),
		];
		const target = (format: GPUTextureFormat, binding: boolean) =>
			d.createTexture({
				size,
				format,
				usage: TEXTURE.RENDER_ATTACHMENT | (binding ? TEXTURE.TEXTURE_BINDING : 0),
			});
		this.lampLight = target("rgba16float", true);
		this.lampShine = target("rgba16float", true);
		this.lampNormal = target("rgba8unorm", true);
		this.lampDepth = target("depth32float", false);
	}

	/** The solid parts' lamp light at half size, for the camera's passes to read. */
	private drawLamps(encoder: GPUCommandEncoder, pipe: GPURenderPipeline): void {
		if (!this.lampLight || !this.lampShine || !this.lampNormal || !this.lampDepth) return;
		const pass = encoder.beginRenderPass({
			// Timed with the place, and as its own stage in a profile.
			timestampWrites: this.stamp("scene"),
			colorAttachments: [
				{
					view: viewOf(this.lampLight),
					// No distance agrees with -1: nothing drawn there is worked out where it is read.
					clearValue: { r: 0, g: 0, b: 0, a: -1 },
					loadOp: "clear",
					storeOp: "store",
				},
				{
					view: viewOf(this.lampShine),
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
				{
					view: viewOf(this.lampNormal),
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
			],
			depthStencilAttachment: {
				view: viewOf(this.lampDepth),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "discard",
			},
		});
		pass.setPipeline(pipe);
		pass.setBindGroup(0, this.lampBind);
		// A mesh fading in is lit here whole, as it will be.
		this.solids(pass, this.draws);
		pass.end();
	}

	// -- scene reflections: see PROBE_SIZE ----------------------------------------------

	/** The cube the shaders read, and the one its next faces are drawn into. */
	private reflCube!: GPUTexture;
	private reflNext!: GPUTexture;
	private reflBlank!: GPUTexture;
	private reflDepth!: GPUTexture;
	private reflSampler!: GPUSampler;
	private reflBind!: GPUBindGroup;
	private reflHalve: GPURenderPipeline | null = null;
	/**
	 * Whether the cube was drawn with another set's pipelines while its own
	 * compiled: drawn again once they are built (see passLanded).
	 */
	private reflStandIn = false;
	/** For each cube, each face's smaller levels, and the level above each to read. */
	private reflLevels = new Map<GPUTexture, { target: GPUTextureView; group: GPUBindGroup }[][]>();
	/**
	 * The cube being drawn again, a face a frame into reflNext, all from one
	 * centre; read once its sixth face is done. A redraw of all six at once
	 * is six passes of the place and thirty of its levels, which every frame
	 * of an orbit asked for.
	 */
	private reflFill: { at: number[]; face: number; again: boolean } | null = null;
	/** Whether any cube has been drawn yet: the first is drawn whole. */
	private reflEver = false;
	/** What has been drawn again, counted: see ViewRenderer.redraws. */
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
		glowSources: 0,
		placesHeld: 0,
		particlesHalf: 0,
		depthOfField: 0,
		depthOfFieldGathered: 0,
		ssrKept: 0,
	};

	redraws(): Redrawn {
		return { ...this.redrawn };
	}
	/** Near sky map refills begun: see RenderView.nearRefillsBegun. Apart from `redrawn`, whose keys profiles report. */
	private nearBegun = 0;
	nearRefillsBegun(): number {
		return this.nearBegun;
	}
	private reflGroups: { buffer: GPUBuffer; group: GPUBindGroup }[] = [];
	/** Where the cube was last drawn from; null, to be drawn again. */
	private reflAt: number[] | null = null;
	/** The reflection grid's cell, in studs; null, the cube follows the camera. */
	private reflGrid: number | null = null;
	/** Cubes kept on the grid, by cell: each with where it was drawn from, and when last read. */
	private reflCache = new Map<string, { cube: GPUTexture; at: number[]; used: number }>();
	/** Cubes no cell keeps, to draw the next into. */
	private reflSpare: GPUTexture[] = [];
	/** The cell whose cube is read now. */
	private reflShown: string | null = null;
	private reflHalveParts: { layout: GPUBindGroupLayout; sampler: GPUSampler } | null = null;
	private reflUses = 0;

	setReflectionGrid(cell: number | null): void {
		if (cell === this.reflGrid) return;
		this.reflGrid = cell;
		this.reflStale();
		this.onRedraw?.();
	}

	/** A cube's smaller levels and what draws each from the one above. */
	private levelsFor(into: GPUTexture): void {
		const d = this.device;
		const parts = this.reflHalveParts;
		if (!parts) return;
		const { layout: halveLayout, sampler: halveSampler } = parts;
		const view = (level: number, face: number) =>
			into.createView({
				dimension: "2d",
				baseMipLevel: level,
				mipLevelCount: 1,
				baseArrayLayer: face,
				arrayLayerCount: 1,
			});
		this.reflLevels.set(
			into,
			[0, 1, 2, 3, 4, 5].map((face) =>
				Array.from({ length: PROBE_LEVELS - 1 }, (_, i) => ({
					target: view(i + 1, face),
					group: d.createBindGroup({
						layout: halveLayout,
						entries: [
							{ binding: 0, resource: view(i, face) },
							{ binding: 1, resource: halveSampler },
						],
					}),
				})),
			),
		);
	}

	/** A cube to draw into: a spare, or a new one with its levels. */
	private freeCube(): GPUTexture {
		const spare = this.reflSpare.pop();
		if (spare) return spare;
		const cube = this.device.createTexture({
			size: [PROBE_SIZE, PROBE_SIZE, 6],
			format: "rgba16float",
			mipLevelCount: PROBE_LEVELS,
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		this.levelsFor(cube);
		return cube;
	}

	/** The cube now read, the latest drawn: kept for its cell, the least used dropped past REFLECTION_CACHE. */
	private keepCube(key: string, cube: GPUTexture, at: number[]): void {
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

	private makeReflections(
		module: GPUShaderModule,
		layout: GPUBindGroupLayout,
		buffers: GPUVertexBufferLayout[],
	): void {
		const d = this.device;
		const cube = (size: number, levels: number) =>
			d.createTexture({
				size: [size, size, 6],
				format: "rgba16float",
				mipLevelCount: levels,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
		this.reflCube = cube(PROBE_SIZE, PROBE_LEVELS);
		this.reflNext = cube(PROBE_SIZE, PROBE_LEVELS);
		this.reflBlank = cube(1, 1);
		this.reflFill = null;
		this.reflEver = false;
		this.reflDepth = d.createTexture({
			size: [PROBE_SIZE, PROBE_SIZE],
			format: "depth32float",
			usage: TEXTURE.RENDER_ATTACHMENT,
		});
		this.reflSampler = d.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			mipmapFilter: "linear",
		});
		// Each level from the one above it, a face at a time: a texel's four,
		// averaged by the sampler halfway between them.
		const halve = d.createShaderModule({
			code: `@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
	var o: O;
	let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
	o.pos = vec4f(q * 2.0 - 1.0, 0.0, 1.0);
	o.uv = vec2f(q.x, 1.0 - q.y);
	return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f { return textureSampleLevel(src, samp, o.uv, 0.0); }`,
		});
		const halveLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
			],
		});
		// Built at init only with every shader (buildCatchAll); otherwise the
		// first time a cube is drawn, with the cube's own pipelines. It was the
		// first pipeline of the A15's traced start, at 4151 ms though it is four
		// lines (6 Dec 2026): whatever that time was, a start without
		// reflections need not wait for it.
		const halveDesc: GPURenderPipelineDescriptor = {
			layout: d.createPipelineLayout({ bindGroupLayouts: [halveLayout] }),
			vertex: { module: halve, entryPoint: "vs" },
			fragment: { module: halve, entryPoint: "fs", targets: [{ format: "rgba16float" }] },
			primitive: { topology: "triangle-list" },
		};
		if (this.buildCatchAll) this.pipeline((p) => (this.reflHalve = p), halveDesc);
		else this.deferPipeline("reflHalve", (p) => (this.reflHalve = p), halveDesc);
		const halveSampler = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		this.reflLevels.clear();
		this.reflHalveParts = { layout: halveLayout, sampler: halveSampler };
		for (const into of [this.reflCube, this.reflNext]) this.levelsFor(into);
		this.reflCache.clear();
		this.reflSpare = [];
		this.reflShown = null;
		const faceLayout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.VERTEX, buffer: {} }],
		});
		this.reflFaceLayout = faceLayout;
		this.reflGroups = [0, 1, 2, 3, 4, 5].map(() => {
			const buffer = d.createBuffer({ size: 64, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			return {
				buffer,
				group: d.createBindGroup({
					layout: faceLayout,
					entries: [{ binding: 0, resource: { buffer } }],
				}),
			};
		});
		this.passPipeline("refl", {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout, faceLayout] }),
			vertex: { module, entryPoint: "vsRefl", buffers },
			fragment: { module, entryPoint: "fsRefl", targets: [{ format: "rgba16float" }] },
			// The faces mirror some triangles' winding: both sides drawn.
			primitive: { topology: "triangle-list", cullMode: "none" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
		});
	}

	/**
	 * The reflection cube's six faces, when scene reflections are on and the
	 * camera is PROBE_STEP studs from where it was last drawn, or what it
	 * shows changed. Every part, culled for none of the faces.
	 */
	private drawReflections(encoder: GPUCommandEncoder, camera: Camera, allowed = true): void {
		if (!this.reflBind || !featureOn(this.render.features, "sceneReflections")) return;
		// The cube's pipelines for these switches, or what draws while they
		// compile (passFor); with none built yet, no cube drawn this frame, and
		// the place reflects the blank one or the cube drawn before.
		const bits = this.frameBits;
		const pipe = this.passFor("refl", bits);
		const imagePipe = this.passFor("reflImage", bits);
		if (!this.reflHalve) this.wantPipelines("reflHalve");
		if (!pipe || !this.reflHalve) return;
		// The frame has done its share of catching up: a face the next one,
		// asked for so a cube half drawn is not left so while the camera rests.
		if (!allowed && this.reflEver) {
			this.onRedraw?.();
			return;
		}
		if (!this.reflFill) {
			const grid = this.reflGrid;
			if (grid === null) {
				const at = this.reflAt;
				if (at && Math.hypot(...camera.eye.map((v, a) => v - at[a])) < PROBE_STEP) return;
			} else {
				// The grid: the cell's own cube, kept once drawn. Drawn from where
				// the camera entered the cell, not its middle, which may be inside
				// a wall and reflect only darkness.
				const key = reflectionCell(camera.eye, grid);
				if (this.reflAt && this.reflShown === key) return;
				const kept = this.reflCache.get(key);
				if (kept) {
					kept.used = ++this.reflUses;
					// The cube read until now, where no cell keeps it, goes spare.
					const was = this.reflCube;
					if (![...this.reflCache.values()].some((e) => e.cube === was)) this.reflSpare.push(was);
					this.reflCube = kept.cube;
					this.reflAt = kept.at;
					this.reflShown = key;
					this.device.queue.writeBuffer(
						this.skyUniform,
						SKY_BLOCK * 4,
						new Float32Array([...kept.at, 1]),
					);
					this.rebind();
					return;
				}
				// A cell's new cube waits until the camera has stayed in it
				// REFL_DWELL_MS, the cube drawn before read meanwhile: an orbit
				// swept the eye through a cell every few frames and drew a
				// whole-place face nearly every frame for cubes it left before
				// they were read (canary.180 profiles: 30 faces in 40 frames).
				if (this.reflEver && this.reflAt) {
					const now = performance.now();
					if (this.reflWait?.key !== key) this.reflWait = { key, since: now };
					const left = REFL_DWELL_MS - (now - this.reflWait.since);
					if (left > 0) {
						// A frame asked for once the wait is over, not every frame
						// until then: a camera at rest drew 15 frames to wait.
						clearTimeout(this.reflTimer);
						this.reflTimer = setTimeout(() => this.onRedraw?.(), left + 1);
						return;
					}
				}
			}
			this.reflFill = { at: [...camera.eye], face: 0, again: false };
		}
		const fill = this.reflFill;
		// The first cube whole, so the place never reflects an empty one.
		const until = this.reflEver ? fill.face + 1 : 6;
		const faces = probeFaces(fill.at, false);
		const into = this.reflNext;
		const levels = this.reflLevels.get(into) ?? [];
		const q = this.device.queue;
		for (let k = fill.face; k < until; k++) {
			const { buffer, group } = this.reflGroups[k];
			q.writeBuffer(buffer, 0, faces[k]);
			const pass = encoder.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [
					{
						view: into.createView({
							dimension: "2d",
							baseMipLevel: 0,
							mipLevelCount: 1,
							baseArrayLayer: k,
							arrayLayerCount: 1,
						}),
						clearValue: { r: 0, g: 0, b: 0, a: 0 },
						loadOp: "clear",
						storeOp: "store",
					},
				],
				depthStencilAttachment: {
					view: viewOf(this.reflDepth),
					depthClearValue: 1,
					depthLoadOp: "clear",
					depthStoreOp: "discard",
				},
			});
			pass.setPipeline(pipe);
			pass.setBindGroup(0, this.reflBind);
			pass.setBindGroup(1, group);
			// The chunks this face sees, by its four sides: every part, unculled, before.
			this.mapSolids(pass, faces[k]);
			if (imagePipe) this.reflectImages(pass, group, fill.at, imagePipe);
			pass.end();
			this.redrawn.probeFaces++;
			// Its smaller levels, each from the one above it.
			for (const level of levels[k] ?? []) {
				const step = encoder.beginRenderPass({
					timestampWrites: this.stamp(null),
					colorAttachments: [{ view: level.target, loadOp: "clear", storeOp: "store" }],
				});
				step.setPipeline(this.reflHalve);
				step.setBindGroup(0, level.group);
				step.draw(3);
				step.end();
			}
		}
		if (this.passStandIn("refl", bits, pipe) || this.passStandIn("reflImage", bits, imagePipe))
			this.reflStandIn = true;
		fill.face = until;
		if (fill.face < 6) return;
		// All six: read from here on, and where they were drawn from with them.
		const was = this.reflCube;
		this.reflCube = into;
		// On the grid, kept for its cell; the cube drawn into next is one no cell keeps.
		if (this.reflGrid !== null && !fill.again) {
			const key = reflectionCell(fill.at, this.reflGrid);
			this.reflShown = key;
			this.keepCube(key, into, fill.at);
		}
		const kept = [...this.reflCache.values()].some((e) => e.cube === was);
		this.reflNext = kept ? this.freeCube() : was;
		this.reflEver = true;
		this.reflAt = fill.again ? null : fill.at;
		this.reflFill = null;
		q.writeBuffer(this.skyUniform, SKY_BLOCK * 4, new Float32Array([...fill.at, 1]));
		this.rebind();
	}

	/**
	 * Whether drawReflections would draw a face this frame, allowed to: what
	 * it decides before drawing, without its waits begun or cubes swapped.
	 * For the motion budget (MotionBudget), which prices a face before the
	 * cells and the grid are drawn.
	 */
	private reflWants(camera: Camera): boolean {
		if (!this.reflBind || !featureOn(this.render.features, "sceneReflections")) return false;
		if (this.reflFill) return true;
		const grid = this.reflGrid;
		if (grid === null) {
			const at = this.reflAt;
			return !(at && Math.hypot(...camera.eye.map((v, a) => v - at[a])) < PROBE_STEP);
		}
		const key = reflectionCell(camera.eye, grid);
		if (this.reflAt && this.reflShown === key) return false;
		if (this.reflCache.has(key)) return false;
		if (this.reflEver && this.reflAt) {
			const wait = this.reflWait;
			if (wait?.key !== key) return false;
			if (REFL_DWELL_MS - (performance.now() - wait.since) > 0) return false;
		}
		return true;
	}

	/** The reflection grid's cell the camera entered last, and when: see REFL_DWELL_MS. */
	private reflWait: { key: string; since: number } | null = null;
	/** The frame asked for when a cell's wait ends. */
	private reflTimer: ReturnType<typeof setTimeout> | undefined;

	/** What the cube shows changed: drawn again, after any fill under way, which started before. */
	private reflStale(): void {
		this.reflAt = null;
		if (this.reflFill) this.reflFill.again = true;
		// Every kept cube shows the place as it was: spares, but the one read
		// now, which stays until its cell's is drawn again.
		for (const e of this.reflCache.values())
			if (e.cube !== this.reflCube) this.reflSpare.push(e.cube);
		this.reflCache.clear();
		this.reflShown = null;
	}

	// -- the lighting cells: see SKY_CELL ---------------------------------------------

	private cells: GPUTexture[] = [];
	private cellsRead = 0;
	private cellSampler!: GPUSampler;
	private cellPipe?: GPURenderPipeline;
	/**
	 * The cells in two steps, eight slices a pass (fsCellOwn, fsCellAround):
	 * where the browser lets one pass draw into eight slices of a 3D texture.
	 * Otherwise fsCell, a slice a pass, each cell sampling the maps 27 times.
	 */
	private cellSteps: {
		own: GPUTexture;
		ownPipe: GPURenderPipeline;
		aroundPipe: GPURenderPipeline;
		aroundGroup: GPUBindGroup;
		/** Sky through thin walls: a second own texture, what the parts fill, and the spread both ways. */
		spare: GPUTexture;
		/** The averages read from spare: after an odd count of spreads. */
		aroundSpare: GPUBindGroup;
		fill: GPUTexture;
		spreadPipe: GPURenderPipeline;
		spreadGroups: [GPUBindGroup, GPUBindGroup];
		/** The averages after a spread: see fsCellBlend. */
		blendPipe: GPURenderPipeline;
	} | null = null;
	/** Where the fill now in cellSteps.fill is from, in cells; null, none yet. */
	private spreadAt: string | null = null;

	private async makeCellSteps(module: GPUShaderModule, layout: GPUBindGroupLayout): Promise<void> {
		const d = this.device;
		const [w, h, s] = [SKY_CELLS[0] + 2, SKY_CELLS[2] + 2, Math.ceil((SKY_CELLS[1] + 2) / 8) * 8];
		const own = d.createTexture({
			size: [w, h, s],
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT,
		});
		// Eight slices of one 3D texture in one pass: tried once, as a browser may refuse it.
		d.pushErrorScope("validation");
		const trial = d.createCommandEncoder();
		const view = own.createView({ dimension: "3d" });
		trial
			.beginRenderPass({
				colorAttachments: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
					view,
					depthSlice: i,
					loadOp: "clear" as const,
					storeOp: "store" as const,
				})),
			})
			.end();
		d.queue.submit([trial.finish()]);
		const eight = !(await d.popErrorScope());
		this.makeCellEase(eight);
		if (!eight) {
			own.destroy();
			// One slice a pass, each cell sampling the maps itself, built here
			// alone: the module's largest shader, five times the lit one, and it
			// was compiled at every start on every device though drawn only
			// where the two steps are refused (shader review, 4 Dec 2026).
			try {
				this.cellPipe = await d.createRenderPipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
					vertex: { module, entryPoint: "vsCell" },
					fragment: { module, entryPoint: "fsCell", targets: [{ format: "r8unorm" }] },
					primitive: { topology: "triangle-list" },
				});
				// Filled with it: nothing was before it was built.
				this.skyDirty = true;
				this.onRedraw?.();
			} catch (err) {
				this.noteGpuError(`The lighting cells' fill did not build: ${String(err)}`);
			}
			return;
		}
		const targets = Array.from({ length: 8 }, () => ({ format: "r8unorm" as GPUTextureFormat }));
		const ownLayout = d.createBindGroupLayout({
			entries: [{ binding: 1, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } }],
		});
		const spreadLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 1, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
				{ binding: 2, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
			],
		});
		const spare = d.createTexture({
			size: [w, h, s],
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT,
		});
		const fill = d.createTexture({
			size: [w, h, s],
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
		});
		const mask = this.maskFor("own", [w, h, s]);
		try {
			const [ownPipe, aroundPipe, spreadPipe, blendPipe] = await Promise.all([
				d.createRenderPipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout, mask.layout] }),
					vertex: { module, entryPoint: "vsCell" },
					fragment: { module, entryPoint: "fsCellOwn", targets },
					primitive: { topology: "triangle-list" },
				}),
				d.createRenderPipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout, ownLayout] }),
					vertex: { module, entryPoint: "vsCell" },
					fragment: { module, entryPoint: "fsCellAround", targets },
					primitive: { topology: "triangle-list" },
				}),
				d.createRenderPipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout, spreadLayout] }),
					vertex: { module, entryPoint: "vsCell" },
					fragment: { module, entryPoint: "fsCellSpread", targets },
					primitive: { topology: "triangle-list" },
				}),
				d.createRenderPipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout, ownLayout] }),
					vertex: { module, entryPoint: "vsCell" },
					fragment: { module, entryPoint: "fsCellBlend", targets },
					primitive: { topology: "triangle-list" },
				}),
			]);
			const fillView = fill.createView({ dimension: "3d" });
			const spread = (from: GPUTexture) =>
				d.createBindGroup({
					layout: spreadLayout,
					entries: [
						{ binding: 1, resource: from.createView({ dimension: "3d" }) },
						{ binding: 2, resource: fillView },
					],
				});
			this.cellSteps = {
				own,
				ownPipe,
				aroundPipe,
				aroundGroup: d.createBindGroup({
					layout: ownLayout,
					entries: [{ binding: 1, resource: view }],
				}),
				spare,
				aroundSpare: d.createBindGroup({
					layout: ownLayout,
					entries: [{ binding: 1, resource: spare.createView({ dimension: "3d" }) }],
				}),
				fill,
				spreadPipe,
				spreadGroups: [spread(own), spread(spare)],
				blendPipe,
			};
			this.spreadAt = null;
			// Cells filled before these were ready: filled again with them.
			this.skyDirty = true;
			this.onRedraw?.();
		} catch {
			own.destroy();
			spare.destroy();
			fill.destroy();
		}
	}

	/**
	 * Sky through thin walls: the cells' own shares spread sideways
	 * SKY_SPREAD[1] times (own into spare and back), by what the parts fill of
	 * the cells round `origin` (studs). Whether they end in spare (an odd
	 * count); false too where the parts' fill is not built yet: it is, in a
	 * task of its own, and the cells filled again then.
	 */
	private spreadCells(
		encoder: GPUCommandEncoder,
		origin: readonly number[],
		bind: GPUBindGroup,
	): "own" | "spare" | null {
		const steps = this.cellSteps;
		if (!steps) return null;
		const occ = this.occupancyNow();
		if (!occ) return null;
		const [w, h, s] = [steps.own.width, steps.own.height, steps.own.depthOrArrayLayers];
		// The own texture's texel (x, z, y) is cell (x - 1, y - 1, z - 1) from origin.
		const min = origin.map((v) => Math.round(v / SKY_CELL) - 1);
		const key = min.join(",");
		if (this.spreadAt !== key) {
			const ny = SKY_CELLS[1] + 2;
			const region = occ.region(min, [w, ny, h]);
			// x fastest, then y, then z: into x, then z, then y, as the texture holds them.
			const out = new Uint8Array(w * h * s);
			for (let z = 0; z < h; z++)
				for (let y = 0; y < ny; y++) {
					const from = (z * ny + y) * w;
					out.set(region.subarray(from, from + w), (y * h + z) * w);
				}
			this.device.queue.writeTexture(
				{ texture: steps.fill },
				out as BufferSource,
				{ bytesPerRow: w, rowsPerImage: h },
				[w, h, s],
			);
			this.spreadAt = key;
		}
		for (let step = 0; step < SKY_SPREAD[1]; step++) {
			const into = step % 2 === 0 ? steps.spare : steps.own;
			for (let slice = 0; slice * 8 < s; slice++) {
				const pass = encoder.beginRenderPass({
					timestampWrites: this.stamp(null),
					colorAttachments: this.eightSlices(into, slice * 8),
				});
				pass.setPipeline(steps.spreadPipe);
				pass.setBindGroup(0, bind);
				pass.setBindGroup(1, steps.spreadGroups[step % 2]);
				pass.draw(3, 1, 0, slice);
				pass.end();
			}
		}
		return SKY_SPREAD[1] % 2 === 1 ? "spare" : "own";
	}

	/**
	 * What the parts fill, for the light grid and the cells' spread: built in
	 * a task of its own the first time it is asked for, null till then.
	 */
	private occupancyNow(): Occupancy | null {
		if (this.occ) return this.occ;
		const scene = this.scene;
		if (scene && !this.occBuilding) {
			this.occBuilding = true;
			setTimeout(() => {
				this.occBuilding = false;
				if (this.scene !== scene) return;
				this.occ = Occupancy.fromScene(scene, this.terrainFill);
				this.occAt = null;
				this.gridRefill[0] = true;
				this.spreadAt = null;
				// The cells filled without it: again, with it.
				if (passesOf(this.render.features).skyThroughWalls && this.nearCentre) {
					if (this.nearFill) this.nearFill.again = true;
					else this.nearAgain = true;
					this.onRedraw?.();
				}
			}, 0);
		}
		return null;
	}

	/** Eight slices of `texture` from `first`, as one pass's targets. */
	private eightSlices(texture: GPUTexture, first: number): GPURenderPassColorAttachment[] {
		const view = texture.createView({ dimension: "3d" });
		return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
			view,
			depthSlice: first + i,
			loadOp: "clear",
			storeOp: "store",
			clearValue: { r: 1, g: 0, b: 0, a: 1 },
		}));
	}

	/**
	 * Each lighting cell the share of the sky its middle sees, from the maps
	 * just drawn: into the cells not being read, a slice a pass, then read.
	 */
	/**
	 * `part` of the cells: each cell's own share, the averages round them, or
	 * both; from the sky block `bind` names. Read at once unless `swap` is off,
	 * when nearFillStep swaps them with the maps they came from.
	 */
	private fillCells(
		encoder: GPUCommandEncoder,
		block: Float32Array,
		bind: GPUBindGroup = this.bind,
		part: "all" | "own" | "around" = "all",
		swap = true,
	): void {
		// Only the cells near a part (see cellSpans), from the near maps' box in
		// `block`: marked for the first step, which reads the mask, in its own
		// texture's cells (a cell's border round them, slices to a multiple of 8).
		const origin = [0, 1, 2].map(
			(a) => block[16 * SKY_LAYERS + 8 + a] - (SKY_CELLS[a] * SKY_CELL) / 2,
		);
		const steps = this.cellSteps;
		const own = steps?.own.depthOrArrayLayers ?? SKY_CELLS[1] + 2;
		const ownDims = [SKY_CELLS[0] + 2, own, SKY_CELLS[2] + 2] as const;
		const marked = this.scene
			? this.markedCells(boxesWith(this.scene, this.terrainBoxes), origin, ownDims)
			: null;
		const ownSpans = marked?.spans ?? [];
		const spans = innerSpans(ownSpans, SKY_CELLS);
		if (part !== "around" && marked) this.writeMask("own", marked.mask, ownDims);
		if (steps) {
			const target = this.cells[1 - this.cellsRead];
			for (let s = 0; part !== "around" && s * 8 < own; s++) {
				const span = unionSpan(ownSpans.slice(s * 8, s * 8 + 8));
				if (!span) continue;
				const pass = encoder.beginRenderPass({
					timestampWrites: this.stamp(null),
					colorAttachments: this.eightSlices(steps.own, s * 8),
				});
				pass.setPipeline(steps.ownPipe);
				pass.setBindGroup(0, bind);
				pass.setBindGroup(1, this.masks.own!.group);
				pass.setScissorRect(span.x0, span.z0, span.x1 - span.x0 + 1, span.z1 - span.z0 + 1);
				pass.draw(3, 1, 0, s);
				pass.end();
			}
			// Sky through thin walls: the own shares spread sideways first, the
			// averages read from wherever the spreads ended.
			const spread =
				part !== "own" && passesOf(this.render.features).skyThroughWalls
					? this.spreadCells(encoder, origin, bind)
					: null;
			for (let s = 0; part !== "own" && s * 8 < SKY_CELLS[1]; s++) {
				const span = unionSpan(spans.slice(s * 8, s * 8 + 8));
				if (!span) continue;
				const pass = encoder.beginRenderPass({
					timestampWrites: this.stamp(null),
					colorAttachments: this.eightSlices(target, s * 8),
				});
				pass.setPipeline(spread ? steps.blendPipe : steps.aroundPipe);
				pass.setBindGroup(0, bind);
				pass.setBindGroup(1, spread === "spare" ? steps.aroundSpare : steps.aroundGroup);
				pass.setScissorRect(span.x0, span.z0, span.x1 - span.x0 + 1, span.z1 - span.z0 + 1);
				pass.draw(3, 1, 0, s);
				pass.end();
			}
			if (swap && part !== "own") {
				this.cellsRead = 1 - this.cellsRead;
				this.redrawn.skyCells++;
				this.redrawn.skyCells++;
				this.swappedAtOnce(origin);
				this.rebind();
			}
			return;
		}
		// One slice a pass, each cell sampling the maps itself: all in the second half.
		if (!this.cellPipe || part === "own") return;
		const target = this.cells[1 - this.cellsRead];
		for (let y = 0; y < SKY_CELLS[1]; y++) {
			const span = spans[y];
			if (!span) continue;
			const pass = encoder.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [
					{
						view: target.createView({ dimension: "3d" }),
						depthSlice: y,
						loadOp: "clear",
						storeOp: "store",
						clearValue: { r: 1, g: 0, b: 0, a: 1 },
					},
				],
			});
			pass.setPipeline(this.cellPipe);
			pass.setBindGroup(0, bind);
			pass.setScissorRect(span.x0, span.z0, span.x1 - span.x0 + 1, span.z1 - span.z0 + 1);
			pass.draw(3, 1, 0, y);
			pass.end();
		}
		if (!swap) return;
		this.cellsRead = 1 - this.cellsRead;
		this.redrawn.skyCells++;
		this.swappedAtOnce(origin);
		this.rebind();
	}

	/**
	 * The cells filled and read at once, with every map drawn at once (the
	 * first draw, or drawSkyMaps' near maps): read at once, as the maps
	 * they go with are, and an ease under way ends.
	 */
	private swappedAtOnce(origin: number[]): void {
		this.cellsCorner = origin;
		this.easeNear.end();
	}

	// -- the cells worth filling: see cellSpans ---------------------------------------------

	/** The masks, one for each block's size, each in its own group (1) for the fill's pipeline. */
	private masks: {
		own?: { texture: GPUTexture; layout: GPUBindGroupLayout; group: GPUBindGroup };
		coarse?: { texture: GPUTexture; layout: GPUBindGroupLayout; group: GPUBindGroup };
	} = {};

	/** A mask `size` texels (x across, z down, y the slice), made once, with its group. */
	private maskFor(kind: "own" | "coarse", size: [number, number, number]) {
		const had = this.masks[kind];
		if (had) return had;
		const d = this.device;
		const texture = d.createTexture({
			size,
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
		});
		const layout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } }],
		});
		const group = d.createBindGroup({
			layout,
			entries: [{ binding: 0, resource: texture.createView({ dimension: "3d" }) }],
		});
		const made = { texture, layout, group };
		this.masks[kind] = made;
		return made;
	}

	/** A block's marks into its mask, before the fill this frame reads them. */
	/** The last cells marked near a part, with what they were marked for: see markedCells. */
	private cellsKept: {
		boxes: object;
		key: string;
		marked: ReturnType<typeof cellBlock>;
	} | null = null;

	/**
	 * The cells near a part round `origin` (cellBlock), kept for the same
	 * place and box: a refill's two cell steps asked for them in turn, and
	 * each walked every part's box over some 326,000 cells.
	 */
	private markedCells(
		boxes: Parameters<typeof cellBlock>[0],
		origin: number[],
		dims: readonly [number, number, number],
	): ReturnType<typeof cellBlock> {
		const key = `${origin.join(",")}|${dims.join(",")}`;
		const kept = this.cellsKept;
		if (kept && kept.boxes === boxes && kept.key === key) return kept.marked;
		const marked = cellBlock(
			boxes,
			origin.map((v) => v - SKY_CELL),
			dims,
			SKY_CELL,
			CELL_PAD,
		);
		this.cellsKept = { boxes, key, marked };
		return marked;
	}

	/** The bytes a mask is written from, kept between writes. */
	private maskBytes = new Uint8Array(0);

	/** `dims` the marked block's, from slice (y) `first` of the mask on. */
	private writeMask(
		kind: "own" | "coarse",
		mask: Uint8Array,
		dims: readonly [number, number, number],
		first = 0,
	): void {
		const to = this.masks[kind];
		if (!to) return;
		// One byte a cell, 1 where marked: r8unorm reads 255 as 1. Into bytes
		// kept between writes, not a copy of the mask made each time.
		if (this.maskBytes.length < mask.length) this.maskBytes = new Uint8Array(mask.length);
		const bytes = this.maskBytes.subarray(0, mask.length);
		for (let i = 0; i < mask.length; i++) bytes[i] = mask[i] ? 255 : 0;
		this.device.queue.writeTexture(
			{ texture: to.texture, origin: [0, 0, first] },
			bytes,
			{ bytesPerRow: dims[0], rowsPerImage: dims[2] },
			[dims[0], dims[2], dims[1]],
		);
	}

	// -- the coarse cells: Ambient lighting's Grid past the lighting cells ---------------

	private coarse: GPUTexture[] = [];
	/** Which of the two the shaders read; the other is filled. */
	private coarseRead = 0;
	/** Whether the cells were filled with another set's pipeline while their own compiled: see passLanded. */
	private coarseStandIn = false;
	/** Their first corner, and w 1 once filled for Grid: the shaders' skyU.coarse. */
	private coarseAt = new Float32Array(4);

	/**
	 * The coarse cells, again where the parts moved or the camera crossed a
	 * step; dropped outside Grid. `may`: asked once there are slices to fill,
	 * whether this frame fills them at `cost` ms (MotionBudget): more on the
	 * frame that ends a refill and begins its ease (MOTION_COST.coarseFirst).
	 */
	private updateCoarse(
		encoder: GPUCommandEncoder,
		camera: Camera,
		partsMoved: boolean,
		may: (cost: number) => boolean = () => true,
	): boolean {
		// The fill's pipeline for these switches, or what fills while it compiles
		// (passFor); with none built yet, Grid reads no coarse cells for a moment.
		const bits = this.frameBits;
		const pipe =
			this.ambientGrid && featureOn(this.render.features, "skyShadows")
				? this.passFor("coarse", bits)
				: null;
		if (!pipe) {
			this.coarseFill = null;
			if (this.easeCoarse.running) {
				this.easeCoarse.end();
				this.rebind();
			}
			if (this.coarseAt[3] > 0.5) {
				this.coarseAt[3] = 0;
				this.writeCoarseAt();
			}
			return false;
		}
		const origin = coarseOrigin(camera.eye);
		const filling = this.coarseFill;
		this.coarseStale = false;
		// The parts moved while a refill was under way: another once it is done.
		if (partsMoved && filling) filling.again = true;
		const there = filling ? filling.origin : [...this.coarseAt];
		const moved = origin.some((v, a) => v !== there[a]);
		if (!filling) {
			if (!partsMoved && !moved && this.coarseAt[3] > 0.5) return false;
			this.startCoarse(origin);
		} else if (moved) {
			// The camera crossed a step: finished, then filled again where it is
			// then, unless barely begun or the camera jumped (coarseRestarts).
			if (coarseRestarts(filling.origin, origin, filling.next)) this.startCoarse(origin);
			else filling.again = true;
		}
		const fill = this.coarseFill!;
		const from = fill.next;
		const to = Math.min(SKY_COARSE_CELLS[1], from + SKY_COARSE_SLICES);
		// The frame that ends a refill over cells already read eases them over
		// (CellEase), its first pass over the whole box with the slices.
		const eases = to >= SKY_COARSE_CELLS[1] && this.coarseAt[3] > 0.5 && this.easeReady("coarse");
		// Passed over this frame: the cells read stay as they are, the fill goes on the next.
		if (!may(MOTION_COST.coarse + (eases ? MOTION_COST.coarseFirst : 0))) {
			this.onRedraw?.();
			return false;
		}
		// Into the cells not read, SKY_COARSE_SLICES slices a frame, a slice a pass.
		const target = this.coarse[1 - this.coarseRead];
		const view = target.createView({ dimension: "3d" });
		// Only the cells near a part (see cellSpans), marked a frame's slices at
		// a time: the whole box at once took 13 ms of a desktop's frame.
		const dims = [SKY_COARSE_CELLS[0], to - from, SKY_COARSE_CELLS[2]] as const;
		const marked = this.scene
			? cellBlock(
					boxesWith(this.scene, this.terrainBoxes),
					[fill.origin[0], fill.origin[1] + from * SKY_COARSE_SIZE[1], fill.origin[2]],
					dims,
					SKY_COARSE_SIZE,
					COARSE_PAD,
				)
			: null;
		if (marked) this.writeMask("coarse", marked.mask, dims, from);
		for (let y = from; y < to; y++) {
			const span = marked?.spans[y - from];
			if (!span) continue;
			const pass = encoder.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [
					{
						view,
						depthSlice: y,
						loadOp: "clear",
						storeOp: "store",
						clearValue: { r: 1, g: 0, b: 0, a: 1 },
					},
				],
			});
			pass.setPipeline(pipe);
			pass.setBindGroup(0, this.bind);
			pass.setBindGroup(1, this.masks.coarse!.group);
			pass.setScissorRect(span.x0, span.z0, span.x1 - span.x0 + 1, span.z1 - span.z0 + 1);
			pass.draw(3, 1, 0, y);
			pass.end();
		}
		if (this.passStandIn("coarse", bits, pipe)) this.coarseStandIn = true;
		fill.next = to;
		if (to < SKY_COARSE_CELLS[1]) {
			this.onRedraw?.();
			return true;
		}
		// All filled: read from here on, the cells read until now easing over
		// to them (CellEase). With none read before (the first fill, Grid just
		// on) there is nothing to ease from: read at once.
		if (this.coarseAt[3] > 0.5)
			this.beginEase(
				encoder,
				"coarse",
				this.coarse[this.coarseRead],
				[...this.coarseAt.subarray(0, 3)],
				target,
				fill.origin,
			);
		else if (this.easeHold.coarse === 2) this.easeHold.coarse = 0;
		this.coarseAt.set([...fill.origin, 1]);
		this.writeCoarseAt();
		this.coarseRead = 1 - this.coarseRead;
		this.redrawn.coarseCells++;
		this.rebind();
		this.coarseFill = null;
		if (fill.again) {
			this.startCoarse(coarseOrigin(camera.eye));
			this.onRedraw?.();
		}
		return true;
	}

	/** A coarse refill under way: where, the next slice, and whether the parts or the camera moved meanwhile. */
	private coarseFill: {
		origin: number[];
		next: number;
		again: boolean;
	} | null = null;

	/** A coarse refill from its first slice, and where it is told to the fill. */
	private startCoarse(origin: number[]): void {
		this.coarseFill = { origin, next: 0, again: false };
		if (this.easeHold.coarse === 1) this.easeHold.coarse = 2;
		for (const b of [this.skyUniform, this.skyUniformNext])
			this.device.queue.writeBuffer(b, SKY_BLOCK * 4 + 48, new Float32Array([...origin, 1]));
	}

	/** skyU.coarse, in both sky blocks: the one read, and the one the near maps are filled with. */
	private writeCoarseAt(): void {
		for (const b of [this.skyUniform, this.skyUniformNext])
			this.device.queue.writeBuffer(b, SKY_BLOCK * 4 + 32, this.coarseAt);
	}

	// -- a refill's cells easing over from the set they replace: see CellEase ------------

	/**
	 * canary.275 eased in the pixel shader, a loop over the old and new sets
	 * with a second binding, and the A12X lost 5 Hz at rest (58-60 to 53-55)
	 * though the loop ran once there. So the shaders are left as they are and
	 * read one set of each kind, as before; while an ease runs that set is a
	 * third, the eased one, made here, and at rest the new set itself again.
	 */
	private easeNear = new CellEase(CELL_EASE_PARTS.near);
	private easeCoarse = new CellEase(CELL_EASE_PARTS.coarse);
	/**
	 * The eased set of each kind, made as an ease begins and given back once
	 * it is through (releaseIdle): the near 96 by 96 by 32 r8 (288 KiB), the
	 * coarse 184 by 184 by 128 (4.13 MiB), the latter only once Grid's cells
	 * have been refilled over ones read.
	 */
	private easeSets: { near?: GPUTexture; coarse?: GPUTexture } = {};
	/** Each kind's ease pass block (EaseU), 80 bytes, and its group reading the new cells. */
	private easeBlocks: { near?: GPUBuffer; coarse?: GPUBuffer } = {};
	private easeGroups: { near?: GPUBindGroup; coarse?: GPUBindGroup } = {};
	/** The ease's pipelines (CELL_EASE_WGSL), eight slices a pass where the cells' fill draws eight; null until built. */
	private easePipes: {
		layout: GPUBindGroupLayout;
		first: GPURenderPipeline;
		ease: GPURenderPipeline;
		eight: boolean;
	} | null = null;
	/**
	 * Eases held after another place opens (placeOpened), each kind's: 1, the
	 * refill under way swaps in at once; 2, so does the next one begun, the
	 * first of the new place, its cells not to be eased from the last place's.
	 */
	private easeHold = { near: 0, coarse: 0 };
	/** The near cells read: their first corner, in studs; null before any are filled. */
	private cellsCorner: number[] | null = null;
	/** The frame's time by cellClock, read once a frame: a swap and the ease's steps go by it. */
	private cellNow = 0;

	/** The clock eases are timed by, in ms: a test's own where it sets one. */
	private cellClock(): number {
		return performance.now();
	}

	placeOpened(): void {
		this.easeHold = { near: 1, coarse: 1 };
	}

	/** Whether a swap of `kind` now would be eased: its pipelines built, and no other place just opened. */
	private easeReady(kind: CellKind): boolean {
		return !!this.easePipes && this.easeHold[kind] === 0;
	}

	/**
	 * A refill of `kind` swaps in `fresh` (first corner `freshAt`) over `old`
	 * (`oldAt`), the set read until now. The eased set starts as `old` read
	 * at each new cell's middle, blended between its cells, and the shaders
	 * read it from here until the ease is through: the swap's frame shows the
	 * old shading, now at the new cells' places. An ease of the kind under way
	 * gives way (as through: `old` is the set it was easing to). Not eased,
	 * the new set is read at once, as before: the first fill, or another
	 * place's first refill.
	 *
	 * Past the old set's box (and eased to it over the old set's edge, as the
	 * shaders eased), what they read there before the swap: for the near set
	 * at Grid the coarse cells, which skyFarAt read past it, exactly. Where
	 * they read the sky's maps (Realtime past the near set, and past the
	 * coarse set), the new cell stands in: the cells are found from those
	 * maps, so it is the nearest value to them the cells have, and that part
	 * swaps in as before. 1, open sky, would light a closed room ahead for
	 * half a second, a flash where there was a pop.
	 */
	private beginEase(
		encoder: GPUCommandEncoder,
		kind: CellKind,
		old: GPUTexture,
		oldAt: readonly number[] | null,
		fresh: GPUTexture,
		freshAt: readonly number[],
	): void {
		const ease = kind === "near" ? this.easeNear : this.easeCoarse;
		const pipes = this.easePipes;
		if (!pipes || !oldAt || this.easeHold[kind] !== 0) {
			if (this.easeHold[kind] === 2) this.easeHold[kind] = 0;
			ease.end();
			return;
		}
		const d = this.device;
		const near = kind === "near";
		const cells = near ? SKY_CELLS : SKY_COARSE_CELLS;
		const size = near ? [SKY_CELL, SKY_CELL, SKY_CELL] : SKY_COARSE_SIZE;
		this.easeSets[kind] ??= d.createTexture({
			size: [cells[0], cells[2], cells[1]],
			dimension: "3d",
			format: "r8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT,
		});
		const block = (this.easeBlocks[kind] ??= d.createBuffer({
			size: 128,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		}));
		// The old set eased to what lay past it as the shaders ease it: the near
		// cells over 0.08 of the box (0.03 at Grid), the coarse over
		// SKY_COARSE_BAND studs from each side.
		const grid = (this.litBits() & FEATURE_BIT.skyGrid) !== 0;
		const edge = near
			? [1, 1, 1].map((v) => v / (grid ? 0.03 : 0.08))
			: [0, 1, 2].map((a) => (SKY_COARSE_CELLS[a] * SKY_COARSE_SIZE[a]) / SKY_COARSE_BAND[a]);
		// Past the near set at Grid, skyFarAt read the coarse cells, as they show now.
		const coarseShown = near && grid && this.coarseAt[3] > 0.5;
		const coarse =
			this.easeCoarse.running && this.easeSets.coarse
				? this.easeSets.coarse
				: this.coarse[this.coarseRead];
		d.queue.writeBuffer(
			block,
			0,
			new Float32Array([
				...freshAt,
				0,
				...oldAt,
				0,
				...size,
				0,
				...[0, 1, 2].map((a) => cells[a] * size[a]),
				0,
				CELL_EASE_PARTS[kind],
				coarseShown ? 1 : 0,
				0,
				0,
				...edge,
				0,
				...this.coarseAt.subarray(0, 3),
				0,
				...[0, 1, 2].map((a) => SKY_COARSE_CELLS[a] * SKY_COARSE_SIZE[a]),
				0,
			]),
		);
		const group = (from: GPUTexture) =>
			d.createBindGroup({
				layout: pipes.layout,
				entries: [
					{ binding: 0, resource: fresh.createView({ dimension: "3d" }) },
					{ binding: 1, resource: from.createView({ dimension: "3d" }) },
					{ binding: 2, resource: this.cellSampler },
					{ binding: 3, resource: { buffer: block } },
					{ binding: 4, resource: (near ? coarse : fresh).createView({ dimension: "3d" }) },
				],
			});
		// The steps after read the new cells alone: bound twice, so the old set
		// is free for the next refill to fill once this first pass is done.
		this.easeGroups[kind] = group(fresh);
		const parts = Array.from({ length: CELL_EASE_PARTS[kind] }, (_, p) => p);
		this.easePasses(encoder, kind, pipes.first, group(old), parts);
		ease.begin(this.cellNow);
		this.placeHeld = false;
		this.onRedraw?.();
	}

	/**
	 * `parts` of `kind`'s eased set drawn by `pipe`: every CELL_EASE_PARTS'th
	 * slice from each part, eight to a pass where the cells' fill draws eight.
	 * `constant`: an ease step, blended over what the set holds by it.
	 */
	private easePasses(
		encoder: GPUCommandEncoder,
		kind: CellKind,
		pipe: GPURenderPipeline,
		group: GPUBindGroup,
		parts: readonly number[],
		constant?: number,
	): void {
		const target = this.easeSets[kind];
		const pipes = this.easePipes;
		if (!target || !pipes) return;
		const view = target.createView({ dimension: "3d" });
		const depth = target.depthOrArrayLayers;
		const stride = CELL_EASE_PARTS[kind];
		const per = pipes.eight ? 8 : 1;
		for (const part of parts)
			for (let base = part; base < depth; base += per * stride) {
				const pass = encoder.beginRenderPass({
					timestampWrites: this.stamp(null),
					colorAttachments: Array.from({ length: per }, (_, i) => ({
						view,
						depthSlice: base + i * stride,
						loadOp: constant === undefined ? ("clear" as const) : ("load" as const),
						storeOp: "store" as const,
						clearValue: { r: 1, g: 0, b: 0, a: 1 },
					})),
				});
				pass.setPipeline(pipe);
				pass.setBindGroup(0, group);
				if (constant !== undefined) pass.setBlendConstant([constant, constant, constant, constant]);
				pass.draw(3, 1, 0, base);
				pass.end();
			}
	}

	/**
	 * What the last frames drew with and this one will not, given back at the
	 * frame's start, before anything of it is encoded, so no command waiting
	 * to be submitted names a texture destroyed. An eased set once its ease
	 * is through (about 4.4 MiB, the two kinds, until the next refill eased
	 * over): the coarse one only once the near ease is through too, as the
	 * near ease's groups read it. Occlusion's stand-in colour target (see
	 * drawFar) once occlusion is off, where there is one sample a pixel.
	 */
	private releaseIdle(): void {
		let freed = false;
		const near = this.easeSets.near;
		if (near && !this.easeNear.running) {
			near.destroy();
			this.easeSets.near = undefined;
			this.easeGroups.near = undefined;
			freed = true;
		}
		const coarse = this.easeSets.coarse;
		if (coarse && !this.easeCoarse.running && !this.easeNear.running) {
			coarse.destroy();
			this.easeSets.coarse = undefined;
			this.easeGroups.coarse = undefined;
			freed = true;
		}
		// The groups read nothing destroyed: bindWith names an eased set only while it runs.
		if (freed && this.bind) this.rebind();
		if (this.samples === 1 && this.msaa && !passesOf(this.render.features).occlusion) {
			this.msaa.destroy();
			this.msaa = undefined;
		}
	}

	/** Whether either kind's ease is under way: its set read, and steps to take. */
	private easing(): boolean {
		return this.easeNear.running || this.easeCoarse.running;
	}

	/**
	 * Eases through by now: the new set read itself from here, so at rest the
	 * shaders read what they read before eases (the picture to the byte), and
	 * nothing more is drawn for them.
	 */
	private finishEases(): void {
		let done = false;
		for (const ease of [this.easeNear, this.easeCoarse])
			if (ease.running && ease.through(this.cellNow)) {
				ease.end();
				done = true;
			}
		if (!done) return;
		this.rebind();
		this.placeHeld = false;
	}

	/**
	 * Whether a step is due this frame: some part of an ease under way is
	 * behind the share due (not on a swap's own frame, which shows the old).
	 */
	private easeDue(): boolean {
		return this.easeNear.due(this.cellNow) || this.easeCoarse.due(this.cellNow);
	}

	/** The frame's ease steps: the near set whole, a part of the coarse (CELL_EASE_PARTS). */
	private stepEases(encoder: GPUCommandEncoder): GPUCommandEncoder {
		const pipes = this.easePipes;
		if (!pipes) return encoder;
		let drawn = false;
		for (const kind of ["near", "coarse"] as const) {
			const ease = kind === "near" ? this.easeNear : this.easeCoarse;
			const group = this.easeGroups[kind];
			const step = ease.step(this.cellNow);
			if (!step || !group) continue;
			this.easePasses(encoder, kind, pipes.ease, group, [step.part], step.constant);
			drawn = true;
		}
		if (!drawn) return encoder;
		// The place as kept (heldPlace) was drawn with the cells as they were.
		this.placeHeld = false;
		return this.cut(encoder, "skyCells");
	}

	/**
	 * The ease's pipelines, built away from the frame once the cells' fill
	 * knows whether a pass may draw eight slices (`eight`). Until built, a
	 * swap reads its new cells at once, as before.
	 */
	private makeCellEase(eight: boolean): void {
		const d = this.device;
		this.buildLater(
			"The lighting cells' ease",
			async () => {
				const layout = d.createBindGroupLayout({
					entries: [
						{ binding: 0, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
						{ binding: 1, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
						{ binding: 2, visibility: STAGE.FRAGMENT, sampler: { type: "filtering" } },
						{ binding: 3, visibility: STAGE.FRAGMENT, buffer: { type: "uniform" } },
						{ binding: 4, visibility: STAGE.FRAGMENT, texture: { viewDimension: "3d" } },
					],
				});
				const module = d.createShaderModule({ code: CELL_EASE_WGSL });
				const pipeLayout = d.createPipelineLayout({ bindGroupLayouts: [layout] });
				const n = eight ? 8 : 1;
				const blend: GPUBlendComponent = {
					srcFactor: "constant",
					dstFactor: "one-minus-constant",
					operation: "add",
				};
				const [first, ease] = await Promise.all([
					d.createRenderPipelineAsync({
						layout: pipeLayout,
						vertex: { module, entryPoint: "vsEase" },
						fragment: {
							module,
							entryPoint: eight ? "fsFirst8" : "fsFirst",
							targets: Array.from({ length: n }, () => ({ format: "r8unorm" as GPUTextureFormat })),
						},
						primitive: { topology: "triangle-list" },
					}),
					d.createRenderPipelineAsync({
						layout: pipeLayout,
						vertex: { module, entryPoint: "vsEase" },
						fragment: {
							module,
							entryPoint: eight ? "fsEase8" : "fsEase",
							targets: Array.from({ length: n }, () => ({
								format: "r8unorm" as GPUTextureFormat,
								blend: { color: blend, alpha: blend },
							})),
						},
						primitive: { topology: "triangle-list" },
					}),
				]);
				return { layout, first, ease, eight };
			},
			(built) => {
				this.easePipes = built;
			},
		);
	}

	// -- sky visibility: see skyBlock ------------------------------------------------

	private skyMaps!: GPUTexture;
	private skyCompare!: GPUSampler;
	private skyUniform!: GPUBuffer;
	private skyUniformNext!: GPUBuffer;
	private skyDepth!: GPURenderPipeline;
	/** Which set of near map layers the shaders read: 0, or 1 (SKY_VIEWS layers on). */
	private nearSet = 0;
	/**
	 * The near maps being drawn again into the set not read, a map and half
	 * its thin parts' taking out a step, the other half the next, then their
	 * cells in two halves, then read: eighteen steps. Drawn whole, an orbit
	 * far out redrew them nearly every frame, about 20 ms of an iPad's GPU
	 * each time (canary.15-17).
	 */
	private nearFill: {
		centre: number[];
		block: Float32Array;
		step: number;
		bind: GPUBindGroup;
		/** The parts moved while it drew: drawn again once done. */
		again: boolean;
		/** Whether the maps are drawn, or the cells alone: Near sky maps off. */
		maps: boolean;
		/** Map `step` is drawn and half opened: the near half is the next step's. */
		half: boolean;
		/** The reach its maps are drawn with: see skyReachAt. */
		reach: number;
	} | null = null;
	/** The near maps are to be drawn again, a share a frame: the parts moved (see `spread`). */
	private nearAgain = false;
	private skyViewGroups: { buffer: GPUBuffer; group: GPUBindGroup }[] = [];
	/** All the maps are drawn again before the next frame: the parts moved. */
	private skyDirty = true;
	/** The sun's map alone is drawn again: the sun moved. */
	private sunDirty = true;
	/** Where the near maps were last drawn round: see nearSkyCentre. */
	private nearCentre: number[] | null = null;
	/** The camera's recent way, which the near maps are put ahead along. */
	private heading = new CameraHeading();
	/** The eye frame to frame, and which frames the near maps catch up on (NearCadence). */
	private nearEyes = new EyeTrack();
	private nearCadence = new NearCadence();
	/** Which frames the far maps take a step on, as the near maps': see farFillStep. */
	private farCadence = new NearCadence();
	/** The background redraws shared out while the camera moves: see MotionBudget. */
	private motion = new MotionBudget();
	/** The camera at the frame before, for the budget: whether it moved, and how far the eye went. */
	private motionKey = "";
	private motionEye: number[] | null = null;
	private skyKey = -1;
	private sunKey = "";
	private lightKey = -1;
	/** The place's lights and the grid that finds them: see lightGrid. */
	private lightBuffers!: { data: GPUBuffer; table: GPUBuffer; index: GPUBuffer };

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
		const d = this.device;
		// The same lights again, after an edit elsewhere: the grid already holds them.
		const key = fingerprint(lights);
		if (key === this.lightKey && this.lightKey !== -1) return;
		const had = this.hasLights && this.lightKey !== -1;
		this.hasLights = !!lights && lights.length > 0;
		this.lightKey = key;
		this.lightSpheres = lightBounds(lights);
		this.lightReach = lightReach(this.lightSpheres);
		this.lightsMovedAt = performance.now();
		const old = this.lightBuffers;
		const grid = lightGridFor(lights);
		const store = (data: Float32Array | Uint32Array) => {
			const buffer = d.createBuffer({
				size: Math.max(16, data.byteLength),
				usage: BUFFER.STORAGE | BUFFER.COPY_DST,
			});
			d.queue.writeBuffer(buffer, 0, data);
			return buffer;
		};
		this.lightBuffers = {
			data: store(new Float32Array(lights && lights.length > 0 ? lights : [0, 0, 0, 0])),
			table: store(grid.table),
			index: store(grid.index),
		};
		if (old) for (const b of [old.data, old.table, old.index]) b.destroy();
		// The shaders' groups read the new buffers: a light kind's switch, at
		// rest, kept the old ones, destroyed, and every frame failed to submit
		// until a reflection cube happened to make them again (canary.215).
		if (this.bind) this.rebind();
		this.lightsChanged(lights, had);
		// Read or not as the lights now say: with none left, nothing fills the
		// grid again, and the uniform went on reading the light that was there.
		this.writeGridUniform();
	}

	private makeSkyMaps(buffers: GPUVertexBufferLayout[]): void {
		const d = this.device;
		this.skyMaps = d.createTexture({
			// The near maps twice: one set read, the other drawn (nearFillStep).
			// Then a WeatherEffect's map of see-through roofs (drawWeatherCover).
			size: [SKY_MAP, SKY_MAP, SKY_LAYERS + SKY_VIEWS + 1],
			format: this.skyFormat(),
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		this.skyCompare = d.createSampler({
			compare: "less-equal",
			magFilter: "linear",
			minFilter: "linear",
		});
		// A texel a layer until a place has the far maps' box: see wholeFor.
		this.skyWhole = d.createTexture({
			size: [1, 1, SKY_VIEWS],
			format: this.skyFormat(),
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
		});
		// The sky block, then the reflection cube's centre and the near set read:
		// see SkyU. The second, the block for the near maps being drawn, which
		// their cells are found from.
		const skyBuffer = () =>
			d.createBuffer({
				size: SKY_BLOCK * 4 + 96 + (SKY_VIEWS * 16 + 4) * 4,
				usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
			});
		this.skyUniform = skyBuffer();
		this.skyUniformNext = skyBuffer();
		this.writeSkyReach();
		const layout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.VERTEX, buffer: {} }],
		});
		const module = d.createShaderModule({
			code: `struct D { viewProj: mat4x4f };
@group(0) @binding(0) var<uniform> d: D;
struct VIn { @location(0) pos: vec3f, @location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f, @location(8) look: u32 };
@vertex fn vsDepth(v: VIn) -> @builtin(position) vec4f {
	// A part with CastShadow off (NO_SHADOW) is left out, past the far plane.
	if ((v.look & 0x80000000u) != 0u) { return vec4f(0.0, 0.0, 2.0, 1.0); }
	return d.viewProj * vec4f(mat3x3f(v.c0, v.c1, v.c2) * v.pos + v.p, 1.0);
}`,
		});
		this.pipeline((p) => (this.skyDepth = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: { module, entryPoint: "vsDepth", buffers },
			primitive: { topology: "triangle-list", cullMode: "none" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
		});
		// The soft cascade's back faces, the nearest that face away from the sun: see SOFT_LEAK.
		this.pipeline((p) => (this.skyBackDepth = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: { module, entryPoint: "vsDepth", buffers },
			primitive: { topology: "triangle-list", cullMode: "front" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
		});
		// The two again for 16-bit sun maps (sunMapsHalf), built the first time it is on.
		this.sunPipes16 = () => {
			this.pipeline((p) => (this.sunBack16 = p), {
				layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
				vertex: { module, entryPoint: "vsDepth", buffers },
				primitive: { topology: "triangle-list", cullMode: "front" },
				depthStencil: { format: "depth16unorm", depthWriteEnabled: true, depthCompare: "less" },
			});
			this.pipeline(
				(p) => {
					this.sunDepth16 = p;
					this.syncSunFormat();
					this.onRedraw?.();
				},
				{
					layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
					vertex: { module, entryPoint: "vsDepth", buffers },
					primitive: { topology: "triangle-list", cullMode: "none" },
					depthStencil: { format: "depth16unorm", depthWriteEnabled: true, depthCompare: "less" },
				},
			);
		};
		this.pipeline((p) => (this.skyMapDepth = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: { module, entryPoint: "vsDepth", buffers },
			primitive: { topology: "triangle-list", cullMode: "none" },
			depthStencil: { format: this.skyFormat(), depthWriteEnabled: true, depthCompare: "less" },
		});
		// The sky's maps' parts that cross the reach: what is above it left out
		// (see skyReachAt). Those wholly under it are drawn with skyMapDepth, so
		// early depth tests stay on for most of a map (mapSolidsBelow).
		const reachModule = d.createShaderModule({
			code: `struct D { viewProj: mat4x4f, reach: vec4f };
@group(0) @binding(0) var<uniform> d: D;
struct VIn { @location(0) pos: vec3f, @location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f, @location(8) look: u32 };
struct RO { @builtin(position) pos: vec4f, @location(0) above: f32 };
@vertex fn vsReach(v: VIn) -> RO {
	var o: RO;
	o.above = 0.0;
	if ((v.look & 0x80000000u) != 0u) { o.pos = vec4f(0.0, 0.0, 2.0, 1.0); return o; }
	let w = mat3x3f(v.c0, v.c1, v.c2) * v.pos + v.p;
	o.pos = d.viewProj * vec4f(w, 1.0);
	o.above = w.y - d.reach.x;
	return o;
}
@fragment fn fsReach(i: RO) { if (i.above > 0.0) { discard; } }`,
		});
		this.pipeline((p) => (this.skyReachDepth = p), {
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			vertex: { module: reachModule, entryPoint: "vsReach", buffers },
			fragment: { module: reachModule, entryPoint: "fsReach", targets: [] },
			primitive: { topology: "triangle-list", cullMode: "none" },
			depthStencil: { format: this.skyFormat(), depthWriteEnabled: true, depthCompare: "less" },
		});
		this.makeSunMaps();
		this.cascadeUniform = d.createBuffer({
			size: CASCADE_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.cascadeGroups = [...SUN_CASCADES, SOFT_REACH].map(() => {
			const buffer = d.createBuffer({ size: 64, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			return {
				buffer,
				group: d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] }),
			};
		});
		// A view, then the reach its parts are kept under (skyReachAt): see mapSolidsBelow.
		this.skyViewGroups = Array.from({ length: SKY_LAYERS }, () => {
			const buffer = d.createBuffer({ size: 80, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			return {
				buffer,
				group: d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] }),
			};
		});
		this.wholeGroups = Array.from({ length: SKY_VIEWS }, () => {
			const buffer = d.createBuffer({ size: 80, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			return {
				buffer,
				group: d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] }),
			};
		});
		this.makeSkyOpen();
	}

	// -- the near sky maps opened: thin occluders taken out ---------------------------

	/** Each pass's pipeline, and the scratch maps the four passes and the compute version go through. */
	private skyOpen?: {
		fromDepth: GPURenderPipeline;
		float: GPURenderPipeline;
		toDepth: GPURenderPipeline;
		/** The scratch maps and their groups, made the first time a way that needs them runs: see skyScratch. */
		scratch: () => SkyScratch;
		/** Four texels a fragment: see packedOpen. Absent where it did not build. */
		packed?: PackedOpen;
		/** How far past the near box's corners a map is opened, in texels: see nearOpenGrow. */
		grow: number;
	};

	/**
	 * Which way the near maps are opened: null, by the GPU (four texels a
	 * fragment on Apple's, compute elsewhere); true, by passes wherever the
	 * device is (for tests and captures on a computer).
	 */
	openByPasses: boolean | null = null;

	/**
	 * Whether the passes open only the texels of each near map that are read
	 * (nearReadRect), not the whole map: false for tests, to compare.
	 */
	openFootprint = true;

	/**
	 * The near map whose opening is half done (openNearMaps' "far" part), and
	 * the scratch maps holding its half: the next step finishes it only where
	 * nothing has opened another map through them since.
	 */
	private openHalf: { k: number; scratch: object } | null = null;

	/**
	 * Opening each near sky map (the farthest depth over a few texels, then the
	 * nearest): what is thinner than SKY_OPEN studs across, seen from the sky,
	 * no longer hides it, as Studio's coarse lighting lets the sky past window
	 * struts and rails; walls, floors and roofs still do.
	 */
	private makeSkyOpen(): void {
		const d = this.device;
		const module = d.createShaderModule({
			code: /* wgsl */ `
@group(0) @binding(0) var srcDepth: texture_depth_2d_array;
@group(0) @binding(1) var srcFloat: texture_2d<f32>;
// The step across the map, how many texels either side, and 1 for the nearest.
@group(0) @binding(2) var<uniform> f: vec4f;
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
	return vec4f(xy, 0.0, 1.0);
}
fn texelAt(c: vec2i) -> vec2i { return clamp(c, vec2i(0), vec2i(${SKY_MAP - 1})); }
@fragment fn fsFromDepth(@builtin(position) pos: vec4f) -> @location(0) vec4f {
	let c = vec2i(pos.xy);
	let st = vec2i(f.xy);
	let r = i32(f.z);
	var m = 0.0;
	for (var j = -r; j <= r; j++) { m = max(m, textureLoad(srcDepth, texelAt(c + st * j), 0, 0)); }
	return vec4f(m, 0.0, 0.0, 1.0);
}
fn along(pos: vec4f) -> f32 {
	let c = vec2i(pos.xy);
	let st = vec2i(f.xy);
	let r = i32(f.z);
	let least = f.w > 0.5;
	var m = select(0.0, 2.0, least);
	for (var j = -r; j <= r; j++) {
		let v = textureLoad(srcFloat, texelAt(c + st * j), 0).r;
		m = select(max(m, v), min(m, v), least);
	}
	return m;
}
@fragment fn fsFloat(@builtin(position) pos: vec4f) -> @location(0) vec4f { return vec4f(along(pos), 0.0, 0.0, 1.0); }
@fragment fn fsToDepth(@builtin(position) pos: vec4f) -> @builtin(frag_depth) f32 { return along(pos); }
`,
		});
		const layout = d.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: STAGE.FRAGMENT,
					texture: { sampleType: "depth", viewDimension: "2d-array" },
				},
				{ binding: 1, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
				{ binding: 2, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		const pipelineLayout = d.createPipelineLayout({ bindGroupLayouts: [layout] });
		const toFloat = (entryPoint: string) =>
			d.createRenderPipelineAsync({
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vsFull" },
				fragment: { module, entryPoint, targets: [{ format: "r32float" }] },
				primitive: { topology: "triangle-list" },
			});
		const toDepth = d.createRenderPipelineAsync({
			layout: pipelineLayout,
			vertex: { module, entryPoint: "vsFull" },
			fragment: { module, entryPoint: "fsToDepth", targets: [] },
			primitive: { topology: "triangle-list" },
			depthStencil: { format: this.skyFormat(), depthWriteEnabled: true, depthCompare: "always" },
		});
		// SKY_OPEN studs across, as near maps' texels: see nearSkyInto.
		const texel = (2 * SKY_NEAR * 1.75) / SKY_MAP;
		const r = Math.max(1, Math.round(SKY_OPEN / 2 / texel));
		const uniform = (v: number[]) => this.make(new Float32Array(v), BUFFER.UNIFORM);
		const across = uniform([1, 0, r, 0]);
		const passes = [uniform([0, 1, r, 0]), uniform([1, 0, r, 1]), uniform([0, 1, r, 1])];
		// A layer not drawn into here, where a pass needs a depth view bound but reads none.
		const idle = this.skyMaps.createView({
			dimension: "2d-array",
			baseArrayLayer: 0,
			arrayLayerCount: 1,
		});
		const group = (depth: GPUTextureView, from: GPUTexture, buffer: GPUBuffer) =>
			d.createBindGroup({
				layout,
				entries: [
					{ binding: 0, resource: depth },
					{ binding: 1, resource: viewOf(from) },
					{ binding: 2, resource: { buffer } },
				],
			});
		const fromDepth = toFloat("fsFromDepth");
		const float = toFloat("fsFloat");
		const copyBlock = uniform([0, 1, 0, 1]);
		// Made the first time the four passes or the compute version open a
		// map, never where only the packed passes do (Apple's GPUs).
		let made: SkyScratch | null = null;
		const scratch = (): SkyScratch => {
			if (made) return made;
			const maps = [0, 1].map(() =>
				d.createTexture({
					size: [SKY_MAP, SKY_MAP],
					format: "r32float",
					usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING | TEXTURE.STORAGE_BINDING,
				}),
			) as [GPUTexture, GPUTexture];
			made = {
				maps,
				first: Array.from({ length: 2 * SKY_VIEWS }, (_, k) =>
					group(
						this.skyMaps.createView({
							dimension: "2d-array",
							baseArrayLayer: SKY_NEAR_LAYER + k,
							arrayLayerCount: 1,
						}),
						maps[1],
						across,
					),
				),
				rest: [
					group(idle, maps[0], passes[0]),
					group(idle, maps[1], passes[1]),
					group(idle, maps[0], passes[2]),
				],
				copy: group(idle, maps[1], copyBlock),
			};
			return made;
		};
		// Built away from the frame (see buildLater): the near maps are opened
		// again once it is, as they are once the compute version is.
		const packed = this.makePackedOpen(r, idle);
		this.buildLater(
			"The near maps' opening",
			() =>
				Promise.all([
					fromDepth,
					float,
					toDepth,
					// Where it does not build, the four passes as before, said among the GPU's errors.
					packed.catch((err) => {
						this.noteGpuError(`The near maps' packed opening did not build: ${String(err)}`);
						return undefined;
					}),
				]),
			([fromPipe, floatPipe, depthPipe, packedOpen]) => {
				this.skyOpen = {
					fromDepth: fromPipe,
					float: floatPipe,
					toDepth: depthPipe,
					scratch,
					packed: packedOpen,
					grow: nearOpenGrow(r),
				};
				this.skyDirty = true;
				// The four passes until it is built, and where it cannot be.
				this.makeSkyOpenCompute(r).catch(() => {
					this.skyOpenCompute = null;
				});
			},
		);
	}

	/**
	 * The opening's four passes, each fragment four texels side by side (one
	 * rgba32float texel of a map a quarter as wide), and a last pass that
	 * writes them into the layer one a fragment: the same farthest and
	 * nearest over the same texels, the edges clamped alike, so the layer
	 * comes out bit for bit as the four passes' did. On an A12X the four
	 * passes, a fragment a texel, took about 1.6 ms each, 50 ms for the eight
	 * near maps a whole redraw opens (the author's profiles, 2 Dec 2026):
	 * here a quarter of the fragments and about a third of the reads.
	 */
	private async makePackedOpen(r: number, idle: GPUTextureView): Promise<PackedOpen> {
		const d = this.device;
		const quarter = SKY_MAP / 4;
		// The texels four side by side need across, and the packed texels holding them.
		const need = 4 + 2 * r;
		const spans = Math.floor((3 + r) / 4) + Math.ceil(r / 4) + 1;
		const module = d.createShaderModule({
			code: /* wgsl */ `
@group(0) @binding(0) var srcDepth: texture_depth_2d_array;
@group(0) @binding(1) var src: texture_2d<f32>;
const R = ${r}i;
const LAST = ${SKY_MAP - 1}i;
const QLAST = ${quarter - 1}i;
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
	return vec4f(xy, 0.0, 1.0);
}
// Across, the farthest, from the layer itself.
@fragment fn fsAcrossFar(@builtin(position) pos: vec4f) -> @location(0) vec4f {
	let x0 = i32(pos.x) * 4;
	let y = i32(pos.y);
	var v: array<f32, ${need}>;
	for (var j = 0; j < ${need}; j++) { v[j] = textureLoad(srcDepth, vec2i(clamp(x0 - R + j, 0, LAST), y), 0, 0); }
	var o = vec4f(0.0);
	for (var k = 0; k < 4; k++) {
		var m = 0.0;
		for (var j = 0; j <= 2 * R; j++) { m = max(m, v[k + j]); }
		o[k] = m;
	}
	return o;
}
// Across, the nearest, from packed texels: those covering the four's reach.
@fragment fn fsAcrossNear(@builtin(position) pos: vec4f) -> @location(0) vec4f {
	let x0 = i32(pos.x) * 4;
	let y = i32(pos.y);
	let base = max(0, (x0 - R) >> 2u);
	var p: array<vec4f, ${spans}>;
	for (var j = 0; j < ${spans}; j++) { p[j] = textureLoad(src, vec2i(min(base + j, QLAST), y), 0); }
	var o = vec4f(2.0);
	for (var k = 0; k < 4; k++) {
		var m = 2.0;
		for (var j = -R; j <= R; j++) {
			let x = clamp(x0 + k + j, 0, LAST);
			m = min(m, p[(x >> 2u) - base][x & 3]);
		}
		o[k] = m;
	}
	return o;
}
// Down, four texels at once.
fn down(pos: vec4f, least: bool) -> vec4f {
	let c = vec2i(pos.xy);
	var m = select(vec4f(0.0), vec4f(2.0), least);
	for (var j = -R; j <= R; j++) {
		let v = textureLoad(src, vec2i(c.x, clamp(c.y + j, 0, LAST)), 0);
		m = select(max(m, v), min(m, v), least);
	}
	return m;
}
@fragment fn fsDownFar(@builtin(position) pos: vec4f) -> @location(0) vec4f { return down(pos, false); }
@fragment fn fsDownNear(@builtin(position) pos: vec4f) -> @location(0) vec4f { return down(pos, true); }
// Into the layer, a texel a fragment.
@fragment fn fsUnpack(@builtin(position) pos: vec4f) -> @builtin(frag_depth) f32 {
	let c = vec2i(pos.xy);
	return textureLoad(src, vec2i(c.x >> 2u, c.y), 0)[c.x & 3];
}
`,
		});
		const layout = d.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: STAGE.FRAGMENT,
					texture: { sampleType: "depth", viewDimension: "2d-array" },
				},
				{ binding: 1, visibility: STAGE.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
			],
		});
		const pipelineLayout = d.createPipelineLayout({ bindGroupLayouts: [layout] });
		const toPacked = (entryPoint: string) =>
			d.createRenderPipelineAsync({
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vsFull" },
				fragment: { module, entryPoint, targets: [{ format: "rgba32float" }] },
				primitive: { topology: "triangle-list" },
			});
		const [acrossFar, downFar, acrossNear, downNear, unpack] = await Promise.all([
			toPacked("fsAcrossFar"),
			toPacked("fsDownFar"),
			toPacked("fsAcrossNear"),
			toPacked("fsDownNear"),
			d.createRenderPipelineAsync({
				layout: pipelineLayout,
				vertex: { module, entryPoint: "vsFull" },
				fragment: { module, entryPoint: "fsUnpack", targets: [] },
				primitive: { topology: "triangle-list" },
				depthStencil: { format: this.skyFormat(), depthWriteEnabled: true, depthCompare: "always" },
			}),
		]);
		const [a, b] = [0, 1].map(() =>
			d.createTexture({
				size: [quarter, SKY_MAP],
				format: "rgba32float",
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			}),
		);
		const group = (depth: GPUTextureView, from: GPUTexture) =>
			d.createBindGroup({
				layout,
				entries: [
					{ binding: 0, resource: depth },
					{ binding: 1, resource: viewOf(from) },
				],
			});
		return {
			acrossFar,
			downFar,
			acrossNear,
			downNear,
			unpack,
			a,
			b,
			first: Array.from({ length: 2 * SKY_VIEWS }, (_, k) =>
				group(
					this.skyMaps.createView({
						dimension: "2d-array",
						baseArrayLayer: SKY_NEAR_LAYER + k,
						arrayLayerCount: 1,
					}),
					b,
				),
			),
			fromA: group(idle, a),
			fromB: group(idle, b),
		};
	}

	/**
	 * The near maps opened in compute, where the device can: the farthest
	 * depth over a square of texels, then the nearest over a square of that,
	 * each square a tile in workgroup memory, then copied into the map. The
	 * same as the four passes (a square is its two strokes, the map's edge
	 * clamped along each), in one compute pass and one render pass a map
	 * rather than four render passes, each a full map in and out of memory:
	 * on an iPad, 12-14 ms of a near map redraw's 20 (canary.16).
	 */
	private skyOpenCompute: {
		dilate: GPUComputePipeline;
		erode: GPUComputePipeline;
		/** Its groups, made with the scratch maps they name the first time it runs. */
		groups: () => {
			dilateGroups: GPUBindGroup[];
			erodeGroup: GPUBindGroup;
			copyGroup: GPUBindGroup;
		};
	} | null = null;

	private async makeSkyOpenCompute(r: number): Promise<void> {
		const o = this.skyOpen;
		if (!o) return;
		const d = this.device;
		const tile = 16;
		const wide = tile + 2 * r;
		const entry = (name: string, load: string, op: string) => /* wgsl */ `
@compute @workgroup_size(${tile}, ${tile}) fn ${name}(
	@builtin(workgroup_id) wg: vec3u,
	@builtin(local_invocation_id) lid: vec3u,
	@builtin(local_invocation_index) li: u32,
) {
	let origin = vec2i(wg.xy) * ${tile};
	for (var i = li; i < ${wide * wide}u; i += ${tile * tile}u) {
		let c = clamp(origin - ${r} + vec2i(i32(i % ${wide}u), i32(i / ${wide}u)), vec2i(0), vec2i(${SKY_MAP - 1}));
		square[i] = ${load};
	}
	workgroupBarrier();
	for (var i = li; i < ${tile * wide}u; i += ${tile * tile}u) {
		let x = i % ${tile}u;
		let y = i / ${tile}u;
		var m = square[y * ${wide}u + x];
		for (var j = 1u; j <= ${2 * r}u; j++) { m = ${op}(m, square[y * ${wide}u + x + j]); }
		rows[y * ${tile}u + x] = m;
	}
	workgroupBarrier();
	var m = rows[lid.y * ${tile}u + lid.x];
	for (var j = 1u; j <= ${2 * r}u; j++) { m = ${op}(m, rows[(lid.y + j) * ${tile}u + lid.x]); }
	textureStore(dst, origin + vec2i(lid.xy), vec4f(m, 0.0, 0.0, 1.0));
}`;
		const module = d.createShaderModule({
			code: /* wgsl */ `
@group(0) @binding(0) var srcDepth: texture_depth_2d_array;
@group(0) @binding(1) var srcFloat: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<r32float, write>;
var<workgroup> square: array<f32, ${wide * wide}>;
var<workgroup> rows: array<f32, ${tile * wide}>;
${entry("csDilate", "textureLoad(srcDepth, c, 0, 0)", "max")}
${entry("csErode", "textureLoad(srcFloat, c, 0).r", "min")}
`,
		});
		const store = {
			binding: 2,
			visibility: STAGE.COMPUTE,
			storageTexture: { access: "write-only" as const, format: "r32float" as const },
		};
		const dilateLayout = d.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: STAGE.COMPUTE,
					texture: { sampleType: "depth", viewDimension: "2d-array" },
				},
				store,
			],
		});
		const erodeLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 1, visibility: STAGE.COMPUTE, texture: { sampleType: "unfilterable-float" } },
				store,
			],
		});
		const [dilate, erode] = await Promise.all([
			d.createComputePipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [dilateLayout] }),
				compute: { module, entryPoint: "csDilate" },
			}),
			d.createComputePipelineAsync({
				layout: d.createPipelineLayout({ bindGroupLayouts: [erodeLayout] }),
				compute: { module, entryPoint: "csErode" },
			}),
		]);
		// Its groups name the scratch maps: made, and they with them, the first
		// time it runs, which on Apple's GPUs it never does.
		let made: ReturnType<NonNullable<WebGpuView["skyOpenCompute"]>["groups"]> | null = null;
		const groups = () => {
			if (made) return made;
			const scratch = o.scratch();
			const [s0, s1] = scratch.maps;
			made = {
				dilateGroups: Array.from({ length: 2 * SKY_VIEWS }, (_, k) =>
					d.createBindGroup({
						layout: dilateLayout,
						entries: [
							{
								binding: 0,
								resource: this.skyMaps.createView({
									dimension: "2d-array",
									baseArrayLayer: SKY_NEAR_LAYER + k,
									arrayLayerCount: 1,
								}),
							},
							{ binding: 2, resource: viewOf(s0) },
						],
					}),
				),
				erodeGroup: d.createBindGroup({
					layout: erodeLayout,
					entries: [
						{ binding: 1, resource: viewOf(s0) },
						{ binding: 2, resource: viewOf(s1) },
					],
				}),
				copyGroup: scratch.copy,
			};
			return made;
		};
		this.skyOpenCompute = { dilate, erode, groups };
		// The near maps opened before it was ready: opened again with it.
		this.skyDirty = true;
		this.onRedraw?.();
	}

	/**
	 * Opens the near maps just drawn, `count` of them from the near layer
	 * `from` (either set's), their views in `block` (as nearSkyInto wrote
	 * it): see makeSkyOpen. `part` "far" runs the passes' first two (the
	 * farthest, across and down) and leaves their result in the scratch maps;
	 * "near" the rest, from there, for the same one map. Returns true where
	 * only the far half was run, so the near half is still due.
	 */
	private openNearMaps(
		encoder: GPUCommandEncoder,
		from: number,
		count: number,
		block: Float32Array,
		part: "all" | "far" | "near" = "all",
	): boolean {
		const o = this.skyOpen;
		if (!o) return false;
		// Whatever runs now goes through the scratch maps: a half held there
		// is kept only by the far half's own call, set again below.
		const held = this.openHalf;
		this.openHalf = null;
		// Not on Apple's GPUs: an iPad Mini's took 17-19 ms in compute against
		// 12-14 ms for the four passes (canary.17).
		const passes = this.openByPasses ?? /apple/i.test(this.gpuName);
		const cs = passes ? null : this.skyOpenCompute;
		// The compute version is opened whole, whichever part is asked: it is
		// not run on Apple's GPUs, whose refill spikes the split is for, and the
		// layer still holds the map as drawn until the opening's last pass.
		if (cs) {
			const groups = SKY_MAP / 16;
			const bound = cs.groups();
			for (let k = from; k < from + count; k++) {
				const pass = encoder.beginComputePass({
					timestampWrites: this.stamp(null) as GPUComputePassTimestampWrites | undefined,
				});
				pass.setPipeline(cs.dilate);
				pass.setBindGroup(0, bound.dilateGroups[k]);
				pass.dispatchWorkgroups(groups, groups);
				pass.setPipeline(cs.erode);
				pass.setBindGroup(0, bound.erodeGroup);
				pass.dispatchWorkgroups(groups, groups);
				pass.end();
				// Every texel written (fsToDepth, compare always): the layer is
				// cleared, not loaded, a tile's load saved on Apple's GPUs.
				const copy = encoder.beginRenderPass({
					timestampWrites: this.stamp(null),
					colorAttachments: [],
					depthStencilAttachment: {
						view: this.skyMaps.createView({
							dimension: "2d",
							baseArrayLayer: SKY_NEAR_LAYER + k,
							arrayLayerCount: 1,
						}),
						depthClearValue: 0,
						depthLoadOp: "clear",
						depthStoreOp: "store",
					},
				});
				copy.setPipeline(o.toDepth);
				copy.setBindGroup(0, bound.copyGroup);
				copy.draw(3);
				copy.end();
			}
			return false;
		}
		const packed = o.packed;
		// The four passes' scratch maps, made only where there is no packed pair.
		const four = packed ? null : o.scratch();
		// The scratch maps the passes go through: the packed pair, or the four passes' pair.
		const scratch: object = packed ?? (four as SkyScratch);
		// The opened layer: only the footprint is written (scissored), the rest
		// cleared to depth 1, nothing there, which no lookup reaches (see
		// nearReadRect) and which would read as open sky if one did.
		const intoLayer = (k: number): GPURenderPassDescriptor => ({
			colorAttachments: [],
			depthStencilAttachment: {
				view: this.skyMaps.createView({
					dimension: "2d",
					baseArrayLayer: SKY_NEAR_LAYER + k,
					arrayLayerCount: 1,
				}),
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		const into = (t: GPUTexture): GPURenderPassDescriptor => ({
			colorAttachments: [{ view: viewOf(t), loadOp: "clear", storeOp: "store" }],
		});
		// A pass, its pipeline, its bind group, and whether its target is packed (a quarter as wide).
		type Step = [GPURenderPassDescriptor, GPURenderPipeline, GPUBindGroup, boolean];
		const stepsFor = (k: number): Step[] =>
			packed
				? [
						[into(packed.a), packed.acrossFar, packed.first[k], true],
						[into(packed.b), packed.downFar, packed.fromA, true],
						[into(packed.a), packed.acrossNear, packed.fromB, true],
						[into(packed.b), packed.downNear, packed.fromA, true],
						[intoLayer(k), packed.unpack, packed.fromB, false],
					]
				: four
					? [
							[into(four.maps[0]), o.fromDepth, four.first[k], false],
							[into(four.maps[1]), o.float, four.rest[0], false],
							[into(four.maps[0]), o.float, four.rest[1], false],
							[intoLayer(k), o.toDepth, four.rest[2], false],
						]
					: [];
		let half = false;
		for (let k = from; k < from + count; k++) {
			// Only the texels read, and enough round them for those to come out
			// exact (nearReadRect, nearOpenGrow): a map is 1.75 times as wide as
			// the box it serves, and the box's corners take 36 to 83% of it, 68%
			// on average with the margin. Every pass is that rectangle's: each
			// shrinks what is exact by at most r along its way, and the margin
			// holds 2r each way, so every texel read is as the whole map's.
			const [x, y, w, h] = this.openFootprint
				? nearReadRect(block, k % SKY_VIEWS, o.grow)
				: [0, 0, SKY_MAP, SKY_MAP];
			let steps = stepsFor(k);
			// The far half: the passes' first two, their result left in the
			// scratch maps (`b`, or scratch 1) for the next step. One map's
			// opening cost the A12X 4.3-4.4 ms in one step, about 15 ms frames
			// becoming 19.5 at every re-centre (Level 21, Dec 2026).
			if (part === "far" && count === 1) {
				steps = steps.slice(0, 2);
				half = true;
			}
			// The near half, from what the far half left: only where nothing has
			// gone through the scratch maps since. Otherwise all of it, here.
			else if (part === "near" && held?.k === k && held.scratch === scratch) steps = steps.slice(2);
			for (const [desc, pipeline, bound, quarter] of steps) {
				const pass = encoder.beginRenderPass({ ...desc, timestampWrites: this.stamp(null) });
				pass.setPipeline(pipeline);
				pass.setBindGroup(0, bound);
				if (quarter) pass.setScissorRect(x / 4, y, w / 4, h);
				else pass.setScissorRect(x, y, w, h);
				pass.draw(3);
				pass.end();
			}
			if (half) this.openHalf = { k, scratch };
		}
		return half;
	}

	// -- the sun's cascades: see cascadeBlock ----------------------------------------

	private sunMaps!: GPUTexture;
	private cascadeUniform!: GPUBuffer;
	private cascadeGroups: { buffer: GPUBuffer; group: GPUBindGroup }[] = [];
	/** The cascades last drawn, to draw them again only when they moved. */
	private cascadeLast: Float32Array = new Float32Array(CASCADE_BLOCK);
	private cadence = new CascadeCadence();
	/** The sun's maps are of a view with no perspective. */
	private shadowsOrtho = false;
	/** The place's box, kept with its fingerprint. */
	private box: { min: number[]; max: number[] } | null = null;

	/**
	 * Which of the sun's cascades this frame draws again (CascadeCadence),
	 * decided before the frame's other redraws so the motion budget knows
	 * what they cost (MotionBudget): `maps`, how many are drawn. Null with
	 * shadows frozen. drawCascades draws them.
	 */
	private planCascades(
		camera: Camera,
		partsMoved: boolean,
	): {
		fits: CascadeFit[];
		step: { block: Float32Array; due: boolean[] } | null;
		maps: number;
	} | null {
		// Shadows frozen from the Rendering panel: the maps drawn last are sampled as they are.
		if (this.render.freezeShadows) return null;
		const l = this.lighting;
		const fits: CascadeFit[] = [];
		const fresh = cascadeBlock(
			camera,
			this.width / this.height,
			l?.sun ?? [0, 1, 0],
			this.box,
			l?.shadowSoftness ?? 0.2,
			l?.sunShadows ?? true,
			true,
			this.quality,
			this.shadowMap,
			fits,
		);
		// While only the camera moves, only the maps whose slice left them: see CascadeCadence.
		// All of them as the perspective comes or goes, so that it has the very shadows it had.
		const turned = this.shadowsOrtho !== !!camera.ortho;
		this.shadowsOrtho = !!camera.ortho;
		const step = this.cadence.next(
			fresh,
			fits,
			this.cascadeLast,
			l?.sun ?? [0, 1, 0],
			partsMoved || turned,
		);
		const due = step?.due ?? [];
		const on = step?.block[SUN_CASCADES.length * 16 + 7] === 1;
		const maps = on
			? due.filter((d, k) => d && (k < SUN_CASCADES.length || !!this.softLayer)).length
			: 0;
		return { fits, step, maps };
	}

	/** The sun's cascades for this view, drawn again when they or the parts moved: see planCascades. */
	private drawCascades(
		encoder: GPUCommandEncoder,
		plan: ReturnType<WebGpuView["planCascades"]>,
	): void {
		if (!plan?.step) return;
		const { block, due } = plan.step;
		this.cascadeLast = block;
		const q = this.device.queue;
		// The soft map's back faces beside it, where its layer has room: see SOFT_LEAK.
		const softSide = Math.min(SOFT_MAP, this.mapSide);
		const depthPipe = this.sunHalf && this.sunDepth16 ? this.sunDepth16 : this.skyDepth;
		const backPipe = this.sunHalf ? this.sunBack16 : this.skyBackDepth;
		const backs =
			this.softLayer &&
			passesOf(this.render.features).sunThroughThin &&
			!!backPipe &&
			this.mapSide >= 2 * softSide;
		block[SOFT_AT + 21] = backs ? 1 : 0;
		// Simpler sun shadows' one lookup, from Level 10 up: below, the soft
		// stand-in's width (blobWidth) is the shadow's look. See cascadeSees.
		block[SOFT_AT + 22] =
			featureOn(this.render.features, "simpleSunShadows") && this.quality.blobWidth === null
				? 1
				: 0;
		q.writeBuffer(this.cascadeUniform, 0, block);
		if (block[SUN_CASCADES.length * 16 + 7] !== 1) return;
		this.cascadeGroups.forEach(({ buffer, group }, k) => {
			// The soft cascade (k 3): its matrix past the sharp ones', its map a corner of its layer.
			const soft = k === SUN_CASCADES.length;
			if (!due[k] || (soft && !this.softLayer)) return;
			this.redrawn.sunMaps++;
			const at = soft ? SOFT_AT : k * 16;
			const matrix = block.subarray(at, at + 16);
			q.writeBuffer(buffer, 0, matrix);
			const pass = encoder.beginRenderPass({
				timestampWrites: this.stamp("shadows"),
				colorAttachments: [],
				depthStencilAttachment: {
					view: this.sunMaps.createView({ dimension: "2d", baseArrayLayer: k, arrayLayerCount: 1 }),
					depthClearValue: 1,
					depthLoadOp: "clear",
					depthStoreOp: "store",
				},
			});
			if (soft) {
				const side = Math.min(SOFT_MAP, this.mapSide);
				pass.setViewport(0, 0, side, side, 0, 1);
				pass.setScissorRect(0, 0, side, side);
			}
			pass.setPipeline(depthPipe);
			pass.setBindGroup(0, group);
			this.mapSolids(pass, matrix);
			if (soft && backs && backPipe) {
				pass.setViewport(softSide, 0, softSide, softSide, 0, 1);
				pass.setScissorRect(softSide, 0, softSide, softSide);
				pass.setPipeline(backPipe);
				this.mapSolids(pass, matrix);
			}
			pass.end();
		});
	}

	// -- the far sky maps over a box round the camera: see SKY_FAR_BOX -------------------

	/** The whole place's maps past the far box: see SKY_WHOLE_MAP. A texel a layer until needed. */
	private skyWhole!: GPUTexture;
	private wholeGroups: { buffer: GPUBuffer; group: GPUBindGroup }[] = [];
	/** Whether skyWhole holds the place as its parts are now. */
	private wholeDrawn = false;

	/**
	 * The whole place's maps past the far box, drawn: the texture made at
	 * SKY_WHOLE_MAP texels the first time (and the groups made again), each
	 * direction's view drawn into its layer, and the views told to the shaders.
	 */
	private drawWholeMaps(
		encoder: GPUCommandEncoder,
		box: { min: number[]; max: number[] },
		eyeY: number,
	): GPUCommandEncoder {
		const d = this.device;
		if (this.skyWhole.width !== SKY_WHOLE_MAP) {
			// The stand-in, a texel a layer, is not destroyed: this frame's passes
			// already encoded read it, and are submitted after. Let go of, it is collected.
			this.skyWhole = d.createTexture({
				size: [SKY_WHOLE_MAP, SKY_WHOLE_MAP, SKY_VIEWS],
				format: this.skyFormat(),
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			});
			this.rebind();
		}
		const block = wholeSkyBlock(box, true);
		const q = d.queue;
		const reach = skyReachAt(eyeY);
		this.wholeBlock = block;
		this.wholeStep = null;
		for (let k = 0; k < SKY_VIEWS; k++) this.drawWholeMap(encoder, k, reach);
		for (const b of [this.skyUniform, this.skyUniformNext])
			q.writeBuffer(b, SKY_BLOCK * 4 + 96, block);
		this.wholeDrawn = true;
		this.wholeReach = reach;
		return encoder;
	}

	/** `count` of wholeBlock's floats from `from`, told to the shaders. */
	private writeWhole(from: number, count: number): void {
		const block = this.wholeBlock;
		if (!block) return;
		for (const b of [this.skyUniform, this.skyUniformNext])
			this.device.queue.writeBuffer(b, SKY_BLOCK * 4 + 96 + from * 4, block, from, count);
	}

	/**
	 * What is left to draw again since terrain changed its levels of detail,
	 * the same ground in more triangles or fewer. All of it was drawn in that
	 * frame, as for parts moved: seventeen maps of the whole place, 30 million
	 * triangles at 200,000 parts, now and then as the camera flew. The sun's
	 * are, still, as the ground near the camera is drawn from them. The near
	 * maps go into their other set (nearFillStep), the far ones and the whole
	 * place's a map a frame, and the near ones and their cells once more after
	 * those, as the cells are found from the far maps at their edges.
	 * `due`: the next frame begins. What changes while a set is under way has
	 * it drawn again once it is done, never from its start, so flying on over
	 * the ground does not keep it from ending.
	 */
	private readonly land = {
		due: false,
		far: false,
		whole: false,
		near: false,
		cube: false,
		/** The far maps have had their turn: the whole place's before those again. */
		turn: false,
	};
	private wholeNext(): boolean {
		return this.land.turn && (this.land.whole || !!this.wholeStep?.land);
	}

	private landBegins(): void {
		const { land } = this;
		land.due = false;
		this.placeBox = this.placeBounds();
		this.farAsked = null;
		land.far = true;
		land.whole = this.wholeDrawn;
		land.near = true;
		if (this.nearFill) this.nearFill.again = true;
		else this.nearAgain = true;
	}

	private landEnds(): void {
		const { land } = this;
		if (!land.near || land.far || this.farFill || land.whole || this.wholeStep?.land) return;
		land.near = false;
		land.cube = true;
		this.coarseStale = true;
		if (this.nearFill) this.nearFill.again = true;
		else this.nearAgain = true;
		this.onRedraw?.();
	}

	/** The whole place's map k, its view from wholeBlock, the parts under `reach` (skyReachAt). */
	private drawWholeMap(encoder: GPUCommandEncoder, k: number, reach: number): void {
		const block = this.wholeBlock;
		if (!block) return;
		const { buffer, group } = this.wholeGroups[k];
		const view = block.subarray(k * 16, k * 16 + 16);
		this.writeMapView(buffer, view, reach);
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp("shadows"),
			colorAttachments: [],
			depthStencilAttachment: {
				view: this.skyWhole.createView({
					dimension: "2d",
					baseArrayLayer: k,
					arrayLayerCount: 1,
				}),
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setBindGroup(0, group);
		this.mapSolidsBelow(pass, view, reach);
		pass.end();
	}

	/**
	 * Once the eye has gone past the whole maps' slack (SKY_REACH_SLACK), their
	 * maps drawn again for the reach where it is, a map a frame: all eight in a
	 * frame are the whole place drawn eight times over.
	 */
	private wholeReachStep(
		encoder: GPUCommandEncoder,
		eyeY: number,
		may: () => boolean,
	): GPUCommandEncoder {
		const { land } = this;
		if (!this.wholeDrawn || !this.wholeBlock) {
			land.whole = false;
			return encoder;
		}
		if (this.wholeStep === null) {
			if (!land.whole && !skyReachMoved(this.wholeReach, eyeY, SKY_REACH_SLACK.whole))
				return encoder;
			this.wholeStep = { k: 0, reach: skyReachAt(eyeY), land: land.whole };
			// Over the box as terrain now has it, each map read with its own view as it is drawn.
			if (land.whole && this.placeBox) {
				this.wholeBlock = wholeSkyBlock(this.placeBox, true);
				this.writeWhole(SKY_VIEWS * 16, 4);
			}
			land.whole = false;
		}
		const step = this.wholeStep;
		if (step.land) {
			if (!may()) {
				this.onRedraw?.();
				return encoder;
			}
			this.writeWhole(step.k * 16, 16);
		}
		this.drawWholeMap(encoder, step.k, step.reach);
		step.k++;
		this.onRedraw?.();
		if (step.k >= SKY_VIEWS) {
			if (step.land) this.land.turn = false;
			this.wholeStep = null;
			this.wholeReach = step.reach;
		}
		return this.cut(encoder, "skyMaps");
	}

	/** The whole place's maps' views (wholeSkyBlock) as last drawn: see drawWholeMap. */
	private wholeBlock: Float32Array | null = null;
	/** The whole maps being drawn again for the reach, a map a frame: see wholeReachStep. */
	private wholeStep: { k: number; reach: number; land: boolean } | null = null;
	/**
	 * The reach (skyReachAt) each set of sky maps read was drawn with: the
	 * near maps, the far maps and the whole place's past the far box. Null,
	 * not drawn yet.
	 */
	private nearReach: number | null = null;
	private farReach: number | null = null;
	private wholeReach: number | null = null;
	/** The place's box, kept until its parts move. */
	private placeBox: { min: number[]; max: number[] } | null | undefined;
	/** Where the far sky maps' box is centred; null, they hold the whole place. */
	private farCentre: number[] | null = null;
	/** The far sky maps' views as their layers hold them now. */
	private farViews = new Float32Array(SKY_VIEWS * 16);
	/**
	 * The far maps being drawn again round a new centre: a map a frame, in
	 * place, each read from then on with its own view. No second set: a point
	 * both boxes hold is looked up the same in a map drawn round either.
	 */
	private farFill: {
		centre: number[] | null;
		block: Float32Array;
		step: number;
		/** The reach its maps are drawn with: see skyReachAt. */
		reach: number;
	} | null = null;
	/** The coarse cells are to be filled again: the parts or the far maps they are found from moved. */
	private coarseStale = false;
	/** The last centre asked about, and its answer: see farCentreFor. */
	private farAsked: { key: string; centre: number[] | null } | null = null;

	/**
	 * Where the far sky maps' box is centred for a camera at `eye`; null, they
	 * hold the whole place: a place small enough for its own maps, or no part
	 * within the box, when the camera looks at the place from far off. A box
	 * in use is kept until no part is within a step more.
	 */
	private farCentreFor(eye: readonly number[]): number[] | null {
		const centre = farSkyCentre(eye, this.placeBox ?? null);
		if (!centre || !this.scene) return null;
		const key = centre.join(",");
		if (this.farAsked?.key === key) return this.farAsked.centre;
		const grow = this.farCentre ? SKY_COARSE_SNAP : 0;
		const reach = [SKY_FAR_BOX + grow, SKY_FAR_TALL + grow, SKY_FAR_BOX + grow];
		const holds = anyBoxIn(
			boxesWith(this.scene, this.terrainBoxes),
			centre.map((v, a) => v - reach[a]),
			centre.map((v, a) => v + reach[a]),
		);
		this.farAsked = { key, centre: holds ? centre : null };
		return this.farAsked.centre;
	}

	/** skyU.sunInfo and skyU.farAt, in both sky blocks. */
	private writeFarExtras(): void {
		const data = new Float32Array([
			...sunMapInfo(this.placeBox ?? null, true),
			...(this.farCentre ? [...this.farCentre, SKY_FAR_BOX] : [0, 0, 0, 0]),
		]);
		for (const b of [this.skyUniform, this.skyUniformNext])
			this.device.queue.writeBuffer(b, SKY_BLOCK * 4 + 64, data);
	}

	/**
	 * A frame's share of the far sky maps drawn again round the camera's new
	 * place: one map, into its own layer, with its view in both sky blocks.
	 */
	private farFillStep(
		encoder: GPUCommandEncoder,
		centre: number[] | null,
		eyeY: number,
	): GPUCommandEncoder {
		const box = this.placeBox;
		if (!box) return encoder;
		const q = this.device.queue;
		if (!this.farFill || !sameCentre(this.farFill.centre, centre)) {
			this.farFill = {
				centre,
				block: skyBlock(box, this.lighting?.sun ?? [0, 1, 0], true, centre),
				step: 0,
				reach: skyReachAt(eyeY),
			};
			this.land.far = false;
		}
		const fill = this.farFill;
		const k = fill.step;
		const view = fill.block.subarray(k * 16, k * 16 + 16);
		const { buffer, group } = this.skyViewGroups[k];
		this.writeMapView(buffer, view, fill.reach);
		for (const b of [this.skyUniform, this.skyUniformNext]) q.writeBuffer(b, k * 64, view);
		this.farViews.set(view, k * 16);
		const pass = encoder.beginRenderPass({
			timestampWrites: this.stamp(null),
			colorAttachments: [],
			depthStencilAttachment: {
				view: this.skyMaps.createView({ dimension: "2d", baseArrayLayer: k, arrayLayerCount: 1 }),
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setBindGroup(0, group);
		this.mapSolidsBelow(pass, view, fill.reach);
		pass.end();
		fill.step++;
		this.onRedraw?.();
		if (fill.step < SKY_VIEWS) return this.cut(encoder, "skyMaps");
		this.land.turn = true;
		// All drawn: the box they hold told to the shaders, and the coarse cells found again.
		this.farCentre = fill.centre;
		this.farReach = fill.reach;
		this.farFill = null;
		this.writeFarExtras();
		this.coarseStale = true;
		this.redrawn.farMaps++;
		return this.cut(encoder, "skyMaps");
	}

	/**
	 * A frame's share of the near maps drawn again for the camera's new
	 * centre, into the set not read: two maps a frame with their thin parts,
	 * then the cells' own shares, then their averages, and all read at once.
	 */
	private nearFillStep(
		encoder: GPUCommandEncoder,
		centre: number[],
		eyeY: number,
	): GPUCommandEncoder {
		if (this.render.freezeShadows) return encoder;
		const box = this.placeBounds();
		if (!box) return encoder;
		const q = this.device.queue;
		const other = (1 - this.nearSet) * SKY_VIEWS;
		// Drawn again where they are, and the camera has gone on: round where it
		// now is instead. Finished first, that left the ground ahead of it to
		// the far maps for a whole fill longer.
		const redo = this.nearFill;
		if (redo && sameCentre(redo.centre, this.nearCentre) && !sameCentre(redo.centre, centre))
			this.nearFill = null;
		if (!this.nearFill) {
			this.nearAgain = false;
			const block = skyBlock(box, this.lighting?.sun ?? [0, 1, 0], true, this.farCentre);
			// The far maps' views as their layers hold them: some may be a step on (farFillStep).
			block.set(this.farViews, 0);
			nearSkyInto(block, box, centre, true);
			q.writeBuffer(this.skyUniformNext, 0, block);
			// With Near sky maps off (Levels 1 to 12) no pixel and no cell reads
			// the near maps: none is drawn or opened, and only the lighting
			// cells are found again, from the far maps. Eight maps and their
			// thin parts taken out were drawn at every re-centre and thrown away.
			const maps = featureOn(this.render.features, "nearSkyMaps");
			q.writeBuffer(
				this.skyUniformNext,
				SKY_BLOCK * 4 + 16,
				new Float32Array([other, maps ? 1 : 0]),
			);
			this.nearFill = {
				centre,
				block,
				step: maps ? 0 : SKY_VIEWS,
				bind: this.bindWith(this.reflCube, this.skyUniformNext),
				again: false,
				maps,
				half: false,
				reach: skyReachAt(eyeY),
			};
			this.nearBegun++;
			if (this.easeHold.near === 1) this.easeHold.near = 2;
		}
		const fill = this.nearFill;
		let at = encoder;
		// A map a step, then the cells in two: a re-centre spread thin, not a hitch.
		if (fill.step < SKY_VIEWS) {
			const j = fill.step;
			// Its opening's near half, a step after the map and the far half:
			// the step is a map only once it is opened, so the cells and the
			// swap below never come with a map half opened.
			if (fill.half) {
				fill.half = false;
				this.openNearMaps(at, other + j, 1, fill.block, "near");
				at = this.cut(at, "skyOpen");
				fill.step++;
				return at;
			}
			const k = SKY_NEAR_LAYER + j;
			const { buffer, group } = this.skyViewGroups[k];
			this.writeMapView(buffer, fill.block.subarray(k * 16, k * 16 + 16), fill.reach);
			const pass = at.beginRenderPass({
				timestampWrites: this.stamp(null),
				colorAttachments: [],
				depthStencilAttachment: {
					view: this.skyMaps.createView({
						dimension: "2d",
						baseArrayLayer: k + other,
						arrayLayerCount: 1,
					}),
					depthClearValue: 1,
					depthLoadOp: "clear",
					depthStoreOp: "store",
				},
			});
			pass.setBindGroup(0, group);
			this.mapSolidsBelow(pass, fill.block.subarray(k * 16, k * 16 + 16), fill.reach);
			pass.end();
			at = this.cut(at, "skyMaps");
			// The opening split over two steps, the far half with the map: a
			// refill is then 18 steps, not 10, 36 frames while moving. Within
			// the margin: the maps read keep full detail for 80 studs past where
			// a refill begins (SKY_NEAR * 0.75 - SKY_NEAR_RECENTRE), and the
			// new centre is put 56 ahead (SKY_NEAR_LEAD).
			if (passesOf(this.render.features).thinParts) {
				fill.half = this.openNearMaps(at, other + j, 1, fill.block, "far");
				at = this.cut(at, "skyOpen");
				if (fill.half) return at;
			}
			fill.step++;
			return at;
		}
		if (fill.step === SKY_VIEWS) {
			this.fillCells(at, fill.block, fill.bind, "own", false);
			fill.step++;
			return this.cut(at, "skyCells");
		}
		this.fillCells(at, fill.block, fill.bind, "around", false);
		// The cells read until now eased over to the new ones (CellEase): the
		// shading under roofs and in rooms eases rather than pops.
		const nowAt = cellsCornerOf(fill.block);
		this.beginEase(
			at,
			"near",
			this.cells[this.cellsRead],
			this.cellsCorner,
			this.cells[1 - this.cellsRead],
			nowAt,
		);
		at = this.cut(at, "skyCells");
		// All drawn: the maps, their half of the block and their cells read from
		// here on. The far and sun maps' half is drawSkyMaps' own: they may have
		// been drawn again since this fill began.
		writeNearHalf(q, this.skyUniform, fill.block);
		q.writeBuffer(
			this.skyUniform,
			SKY_BLOCK * 4 + 16,
			new Float32Array([other, fill.maps ? 1 : 0]),
		);
		this.nearSet = 1 - this.nearSet;
		this.cellsRead = 1 - this.cellsRead;
		this.cellsCorner = nowAt;
		this.redrawn.skyCells++;
		this.nearCentre = fill.centre;
		this.nearReach = fill.reach;
		this.nearFill = null;
		// The parts moved while it drew: again, from the start.
		if (fill.again) this.nearAgain = true;
		this.redrawn.nearMaps++;
		this.rebind();
		// The cube's faces are lit by the near maps: drawn again a face a frame,
		// as a cube drawn while the camera moved shows the maps it left behind.
		// Not on the reflection grid, whose cubes are to be there rather than
		// exact: the near maps follow the camera, and redrawing for them threw
		// away every kept cube each time it moved on.
		if (this.reflGrid === null || (this.land.cube && !this.nearAgain)) this.reflStale();
		if (!this.nearAgain) this.land.cube = false;
		return at;
	}

	/**
	 * The place's depth from each sky direction and the sun, into the maps:
	 * the whole place's when parts moved, the sun's when it moved, and the
	 * near maps round `centre` when either did or the camera moved a step.
	 * The far ones round `farWant`, or of the whole place (see SKY_FAR_BOX).
	 */
	private drawSkyMaps(
		encoder: GPUCommandEncoder,
		which: { far: boolean; sun: boolean; near: boolean },
		centre: number[],
		farWant: number[] | null,
		eyeY: number,
	): GPUCommandEncoder {
		// Shadows frozen from the Rendering panel: the maps drawn last are sampled as they are.
		if (this.render.freezeShadows) return encoder;
		const partsChanged = this.skyDirty;
		this.skyDirty = false;
		this.sunDirty = false;
		const q = this.device.queue;
		const box = this.placeBounds();
		this.placeBox = box;
		const reach = skyReachAt(eyeY);
		if (partsChanged) {
			this.wholeDrawn = false;
			this.wholeStep = null;
			Object.assign(this.land, { due: false, far: false, whole: false, near: false });
		}
		if (box && !this.wholeDrawn && skyBoxed(box)) encoder = this.drawWholeMaps(encoder, box, eyeY);
		if (which.far) {
			this.farCentre = farWant;
			this.farFill = null;
			this.land.far = false;
			this.coarseStale = true;
		}
		const block = skyBlock(box, this.lighting?.sun ?? [0, 1, 0], true, this.farCentre);
		// The far maps not drawn here keep the views their layers hold.
		if (which.far) this.farViews.set(block.subarray(0, SKY_VIEWS * 16));
		else block.set(this.farViews, 0);
		this.writeFarExtras();
		// Without the near maps, their half of the block and their centre stay
		// as they were drawn: they are read with what drew them.
		if (which.near) {
			this.nearCentre = centre;
			if (box) nearSkyInto(block, box, centre, true);
			q.writeBuffer(this.skyUniform, 0, block);
		} else writeFarHalf(q, this.skyUniform, block);
		if (!box) return encoder;
		// Near sky maps off: their cells alone, as nearFillStep.
		const nearMaps = which.near && featureOn(this.render.features, "nearSkyMaps");
		if (which.near)
			q.writeBuffer(
				this.skyUniform,
				SKY_BLOCK * 4 + 16,
				new Float32Array([this.nearSet * SKY_VIEWS, nearMaps ? 1 : 0]),
			);
		this.skyViewGroups.forEach(({ buffer, group }, k) => {
			const drawn = k < SKY_VIEWS ? which.far : k === SKY_VIEWS ? which.sun : nearMaps;
			if (!drawn) return;
			this.writeMapView(buffer, block.subarray(k * 16, k * 16 + 16), reach);
			const pass = encoder.beginRenderPass({
				timestampWrites: this.stamp("shadows"),
				colorAttachments: [],
				depthStencilAttachment: {
					view: this.skyMaps.createView({
						dimension: "2d",
						baseArrayLayer: k >= SKY_NEAR_LAYER ? k + this.nearSet * SKY_VIEWS : k,
						arrayLayerCount: 1,
					}),
					depthClearValue: 1,
					depthLoadOp: "clear",
					depthStoreOp: "store",
				},
			});
			pass.setBindGroup(0, group);
			// The sun's map holds every part; the sky's, those under the reach.
			if (k === SKY_VIEWS) {
				pass.setPipeline(this.skyMapDepth);
				this.mapSolids(pass, block.subarray(k * 16, k * 16 + 16));
			} else this.mapSolidsBelow(pass, block.subarray(k * 16, k * 16 + 16), reach);
			pass.end();
		});
		if (which.near) {
			this.redrawn.nearMaps++;
			this.nearReach = reach;
		}
		if (which.far) {
			this.redrawn.farMaps++;
			this.farReach = reach;
		}
		// While profiling, each part a stage of its own: the maps, the thin
		// parts taken out of the near ones, and the cells found from them.
		let at = this.cut(encoder, "skyMaps");
		// All eight at once, in their footprints (the first draw, the sun moved):
		// not split, as these are the maps read from this frame.
		if (nearMaps && passesOf(this.render.features).thinParts) {
			this.openNearMaps(at, this.nearSet * SKY_VIEWS, SKY_VIEWS, block);
			at = this.cut(at, "skyOpen");
		}
		if (which.near) {
			this.fillCells(at, block);
			at = this.cut(at, "skyCells");
		}
		return at;
	}

	/** Where each material texture layer is in `looks`: only the ones the place uses. */
	private lookSlots = new Map<number, number>();

	/**
	 * The material textures' array, `count` layers; empty until each is given.
	 * Two channels: the shaders read only the grey map (r) and CrackedLava's
	 * glow (g), so blue and alpha were half its memory for nothing.
	 */
	private makeLooks(count: number): void {
		this.looks?.destroy();
		this.looks = this.device.createTexture({
			size: [TEXTURE_SIZE, TEXTURE_SIZE, Math.max(1, count)],
			mipLevelCount: TEXTURE_LEVELS,
			format: "rg8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
		});
		this.loaded = new Set();
	}

	setLookLayers(layers: readonly number[]): boolean {
		const fresh = layers.filter((l) => !this.lookSlots.has(l));
		if (fresh.length === 0) return false;
		for (const l of fresh) this.lookSlots.set(l, this.lookSlots.size);
		this.makeLooks(this.lookSlots.size);
		this.device.queue.writeBuffer(this.uniform, UNIFORM_MATERIALS, this.lookBlock());
		if (this.bind) this.rebind();
		return true;
	}

	private lookBlock(): Float32Array {
		return materialBlock(this.loaded, (layer) => this.lookSlots.get(layer) ?? 0);
	}

	setLook(layer: number, levels: readonly (HTMLCanvasElement | ImageBitmap)[]): void {
		this.glowHeld = false;
		this.placeHeld = false;
		const slot = this.lookSlots.get(layer);
		// Not one the place said it uses: no room kept for it.
		if (slot === undefined) return;
		levels.forEach((source, mipLevel) => {
			this.device.queue.copyExternalImageToTexture(
				{ source },
				{ texture: this.looks, mipLevel, origin: [0, 0, slot] },
				[source.width, source.height],
			);
		});
		this.loaded.add(layer);
		this.device.queue.writeBuffer(this.uniform, UNIFORM_MATERIALS, this.lookBlock());
		// The reflection cube was drawn with the material's plain pattern: again, with its texture.
		this.reflStale();
	}

	destroy(): void {
		this.destroyed = true;
		this.clouds?.destroy();
		this.lens?.destroy();
		this.gridGpu?.destroy();
		this.pencilGpu?.destroy();
		this.mistGpu?.destroy();
		this.waterStyled?.destroy();
		clearTimeout(this.reflTimer);
		clearTimeout(this.sketchTimer);
		this.effects?.destroy();
		this.weatherGpu?.destroy();
		// The canvas's own textures, which Safari holds until the canvas is
		// collected otherwise: a profile builds the view again about ten times,
		// and at Native those piled up until the page was closed for its memory.
		try {
			this.context?.unconfigure();
		} catch {
			// Never configured, or its device already gone.
		}
		this.setRecordTarget(null);
		// Every texture and buffer it made, each given back now: see destroyAll.
		// The device is the page's, and stays for the next view.
		this.memory.destroyAll();
		this.timing?.set.destroy();
		this.pageDevice?.removeEventListener("uncapturederror", this.onGpuError);
	}

	/** The page's device itself, which this view's `device` stands in for: see gpuForPage. */
	private pageDevice: GPUDevice | null = null;
	/** The shader modules this view built lately, for what a refused frame was: see shaderErrors. */
	private readonly shaderLog: ShaderLog = [];
	private readonly shaderCount = new ShaderCount();

	shadersNow(): ShadersNow {
		return this.shaderCount.now();
	}

	/** See ViewRenderer.shaderErrors: asked by a benchmark that saw a frame refused, never while drawing. */
	shaderErrors(): Promise<string[]> {
		return shaderErrors(this.shaderLog);
	}

	private readonly onGpuError = (event: Event) => {
		this.noteGpuError((event as GPUUncapturedErrorEvent).error.message);
		// A frame drawn with one of the depth of field's test paths may be the
		// one refused: those drawn with so far are off for the session.
		if (this.dofTestSeen)
			this.dropDofTests(this.dofTestSeen, "the GPU refused a frame while one was drawing");
		// And the painted looks', the same.
		this.dropPaintTests("the GPU refused a frame while one was drawing");
	};

	/** Settles once the GPU has done what was asked before destroy, its frees too. */
	gone(): Promise<unknown> {
		return this.pageDevice?.queue.onSubmittedWorkDone() ?? Promise.resolve();
	}

	/** Gone: a switch whose pipelines compile after leaves it alone. */
	private destroyed = false;

	async pick(camera: Camera, cx: number, cy: number): Promise<number> {
		// The canvas's pixels to the frame's, where it is upscaled.
		const out = this.upscaling() ? this.upOut : null;
		const x = out ? Math.floor((cx * this.width) / out.width) : cx;
		const y = out ? Math.floor((cy * this.height) / out.height) : cy;
		// The pick is not jittered, as no still frame's is.
		this.jitter = [0, 0];
		this.setCamera(camera);
		const encoder = this.device.createCommandEncoder();
		const pass = encoder.beginRenderPass({
			colorAttachments: [
				{
					view: viewOf(this.pickTarget!),
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
			],
			depthStencilAttachment: {
				view: viewOf(this.pickDepthNow()),
				depthClearValue: 0,
				depthLoadOp: "clear",
				depthStoreOp: "discard",
			},
		});
		pass.setBindGroup(0, this.bind);
		pass.setPipeline(this.ids);
		pass.setScissorRect(Math.min(x, this.width - 1), Math.min(y, this.height - 1), 1, 1);
		// A mesh fading in is picked whole, as it will be drawn.
		this.solids(pass, this.draws);
		this.solids(pass, this.clear);
		this.solids(pass, this.glass);
		pass.end();
		encoder.copyTextureToBuffer(
			{
				texture: this.pickTarget!,
				origin: { x: Math.min(x, this.width - 1), y: Math.min(y, this.height - 1) },
			},
			{ buffer: this.pickRead, bytesPerRow: 256 },
			{ width: 1, height: 1 },
		);
		this.device.queue.submit([encoder.finish()]);
		await this.pickRead.mapAsync(MAP_READ);
		const id = new Uint32Array(this.pickRead.getMappedRange().slice(0, 4))[0];
		this.pickRead.unmap();
		return id - 1;
	}

	/**
	 * The pick's depth: the glow's source's own where it is the frame's size,
	 * one sample, as it is whenever glowHalf is false. Each pass clears it and
	 * lets it go, and the pick is a submission of its own, between frames, so
	 * neither reads what the other left; about 19.6 MiB at 2732 x 1876 not
	 * made twice. Its own, made here, where the glow's is not the frame's size.
	 */
	private pickDepthNow(): GPUTexture {
		const glow = this.glowDepth;
		if (glow && glow.width === this.width && glow.height === this.height && glow.sampleCount === 1)
			return glow;
		this.pickDepth ??= this.device.createTexture({
			size: [this.width, this.height],
			format: "depth32float",
			usage: TEXTURE.RENDER_ATTACHMENT,
		});
		return this.pickDepth;
	}
}
