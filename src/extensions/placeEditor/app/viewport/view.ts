/**
 * What both renderers do, so the viewport does not know which it has: draw a
 * view, outline what is selected, say what is under a pixel, and follow the
 * canvas when it changes size.
 */

import type { LightingParams, PostEffects } from "../../core/lighting.js";
import { MATERIAL_SHADE, MATERIALS } from "../../core/materials.js";
import { type FileMesh, meshBounds } from "../../core/mesh.js";
import {
	LIGHT_STRIDE,
	LIGHT_SURFACE,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneImage,
	type SceneKind,
	type SceneMesh,
	sizeless,
} from "../../core/scene.js";
import type { TerrainBlock } from "../../core/terrainScene.js";
import { type GizmoEdge, type GizmoRgb, STANDARD_GIZMOS } from "../../gizmoColours.js";
import type { GridLook } from "./alignGrid.js";
import type { AntialiasMode } from "./antialias.js";
import { shownLight } from "./colorGrading.js";
import type { DeepRead } from "./deepShot.js";
import type { MemoryUse } from "./gpuMemory.js";
import type { GrassQuality } from "./grass.js";
import type { Handles } from "./handles.js";
import { REALTIME_AMBIENT, REALTIME_LIGHTS, REALTIME_REFLECTIONS, STUDIO_TOP } from "./levels.js";
import { lookAt, type Mat4, multiply, parallel, perspective } from "./math.js";
import type { PencilLook } from "./pencil.js";
import type { Probe, StageFrame, StageSink } from "./profile.js";
import { featureBits, type RenderFeatures, STUDIO_FEATURES } from "./renderFeatures.js";
import type { Touched } from "./rowMoves.js";
import type { ShadersNow } from "./shaderCount.js";
import type { Silhouette } from "./silhouette.js";
import type { SsrQuality } from "./ssr.js";
import type { TerrainFill } from "./terrainFill.js";
import type { UpscaleMode } from "./upscale.js";
import type { Nv12Reader } from "./videoRead.js";
import type { WeatherQuality } from "./weather.js";

export interface Camera {
	eye: number[];
	at: number[];
	/** The nearest the view sees: a little, in proportion to how far out the camera is. */
	near: number;
	/** How far the view reaches: well past anything in a place, as Studio's view does. */
	far: number;
	/** The vertical field of view, in radians, the place's Camera's (viewFovY); FOV without one. */
	fovY?: number;
	/**
	 * Drawn with no perspective: `at` is as large as it is with it, and all else
	 * as large as that. `near` may be behind the eye. The eye is where it was,
	 * for the light, the air and the shadows that go by it.
	 */
	ortho?: boolean;
}

/** The camera's view and projection, for a picture of `aspect`. */
export function viewProjection(
	camera: Camera,
	aspect: number,
	zeroToOne: boolean,
	reversed: boolean,
): Mat4 {
	const { eye, at, near, far, fovY = FOV } = camera;
	const away = camera.ortho ? Math.hypot(...at.map((v, a) => v - eye[a])) : 0;
	return multiply(
		camera.ortho
			? parallel(fovY, aspect, near, far, away, zeroToOne, reversed)
			: perspective(fovY, aspect, near, far, zeroToOne, reversed),
		lookAt(eye, at),
	);
}

/** How far into the view a depth read back is, reversed or, in an orthographic view alone, not; Infinity for nothing. */
export function depthStuds(
	{ near, far, ortho }: Pick<Camera, "near" | "far" | "ortho">,
	reversed = true,
): (depth: number) => number {
	if (ortho) {
		const deep = reversed ? (d: number) => 1 - d : (d: number) => d;
		return (d) => (deep(d) < 1 ? near + deep(d) * (far - near) : Number.POSITIVE_INFINITY);
	}
	return (d) => (d > 0 ? (near * far) / (d * (far - near) + near) : Number.POSITIVE_INFINITY);
}

/**
 * What the shaders of a view that cannot reverse depth multiply the logarithm
 * of a distance by; less than 0 in an orthographic view, where all is as far
 * off by w, and they write the depth they are given.
 */
export const logFarOf = ({ far, ortho }: Camera): number => (ortho ? -1 : 1 / Math.log2(far + 1));

/**
 * Where marks are pulled to from what they lie on, and how much of that pull
 * there is: with no perspective from so far back that they go no way aside.
 */
export function pulledTo({ eye, at, ortho }: Camera): { eye: readonly number[]; pull: number } {
	const far = 1e4;
	return ortho
		? { eye: at.map((v, a) => v + (eye[a] - v) * far), pull: 1 / far }
		: { eye, pull: 1 };
}

/** From what the camera looks at back to it, 1 long. */
export function backOf({ eye, at }: Camera): number[] {
	const away = Math.hypot(...at.map((v, a) => v - eye[a])) || 1;
	return eye.map((v, a) => (v - at[a]) / away);
}

/** Where what is seen through is put in order from: before all that is seen. */
export function sortedFrom(camera: Camera): number[] {
	const { eye, near, ortho } = camera;
	if (!ortho || near >= 0) return eye;
	const back = backOf(camera);
	return eye.map((v, a) => v - back[a] * near);
}

/** What tells one camera's picture from another's. */
export const cameraKey = ({ eye, at, fovY = FOV, ortho }: Camera): string =>
	`${eye.join(",")} ${at.join(",")} ${fovY}${ortho ? " ortho" : ""}`;

/**
 * Of a frame's effects time: particles moved on, born and retired (step);
 * each emitter's put farthest first (sort); the quads laid out, beams' too
 * (quads); and the quads sent to the GPU (upload). Milliseconds.
 */
export interface EffectSteps {
	step: number;
	sort: number;
	quads: number;
	upload: number;
}

export interface ViewRenderer {
	readonly backend: "WebGPU" | "WebGL2";
	/** Samples a pixel: fixed for the view's life. */
	readonly samples: number;
	/** Each sun shadow map's side, in texels: see setShadowMap. */
	readonly shadowMap: number;
	/** The antialiasing asked for, and those it can draw: see antialias.ts. */
	readonly antialias: AntialiasMode;
	antialiasModes(): AntialiasMode[];
	/**
	 * Antialiasing switched in place, the view and all it holds kept, where the
	 * samples a pixel stay as they are (none, FXAA, SMAA and TAA all draw one).
	 * False where they would change: only a view built again does that.
	 */
	setAntialias(mode: AntialiasMode): boolean;
	/** Each sun shadow map's side, made again in place: the cascades are drawn afresh. */
	setShadowMap(size: number): void;
	/** `progress` hears the share of the shaders compiled, 0 to 1, as they are. */
	init(
		canvas: HTMLCanvasElement,
		scene: PlaceScene,
		progress?: (shaders: number) => void,
	): Promise<void>;
	/** `keep`: a moment's smaller size, the full size's targets kept to go back to (WebGpuView.resize). */
	resize(width: number, height: number, keep?: boolean): void;
	/** Gives back the size resize's `keep` kept aside. */
	dropKept?(): void;
	/**
	 * Upscaling, where the renderer has it: the canvas `output` pixels, the
	 * place drawn at resize's size and brought up to them (see upscale.ts).
	 * Null, or "off": the canvas is the size the place is drawn at.
	 * `gather` false: every frame stretched, still ones not gathered.
	 */
	setUpscale?(
		output: { width: number; height: number } | null,
		mode: UpscaleMode,
		gather?: boolean,
	): void;
	/**
	 * A video's canvas, where the renderer draws into one: the place is drawn
	 * into `canvas`, at its size (resize's is then that size), and from there
	 * into the view's own canvas, fitted inside it. A size: into a texture of
	 * that size, read back (setRecordRead); "view", one the view's canvas's
	 * size. Null: into the view's own again. See WebGpuView.setRecordTarget.
	 */
	setRecordTarget?(
		canvas: HTMLCanvasElement | { width: number; height: number } | "view" | null,
	): void;
	/** The frames asked for read back as NV12 from the record target's texture; null: none. */
	setRecordRead?(read: Nv12Reader | null): void;
	/** Whether upscaling's passes are built, building them the first time it is asked. */
	upscaleReady?(): boolean;
	/**
	 * Builds ahead the pipelines for each set of switches, where the renderer
	 * builds them for a set: see WebGpuView.warmShaders.
	 */
	warmShaders?(
		sets: readonly RenderFeatures[],
		progress?: (done: number, of: number) => void,
	): Promise<number>;
	/**
	 * The boxes to outline, in the scene's own instance layout, each in the
	 * colour and alpha its colour word holds: what is picked, and what the
	 * pointer is over. `parts`: every drawn part in what is picked, by its
	 * row's id, for what is drawn of the selection's own shapes (WebGPU's
	 * SketchbookEffect keeps them in colour). `picked`: what is picked, as
	 * `boxes` gives it, where the outline is not drawn (a capture), for where
	 * a SketchbookEffect's focus lines run to; `boxes` by default.
	 */
	setSelection(boxes: Float32Array, parts?: ReadonlySet<number>, picked?: Float32Array): void;
	/**
	 * How wide the outline is, in CSS pixels, and whether what is in front of it
	 * hides it or leaves it faint; and the edge round it and every other mark
	 * (GizmoPalette's).
	 */
	setOutline(width: number, hideBehind: boolean, edge?: GizmoEdge): void;
	/**
	 * Outline Silhouette: a line round the picked parts' shape on the screen,
	 * and a fainter one round the parts the pointer is over, at setOutline's
	 * width and depth; null, none. See silhouette.ts.
	 */
	setSilhouette?(silhouette: Silhouette | null): void;
	/** Whether see-through Glass hides the see-through parts behind it, as it does in Studio. */
	setGlassHides(on: boolean): void;
	/**
	 * Coloured lines over the place: x, y, z, r, g, b for each end. Faint behind
	 * what is in front of them, but for the first `over` floats, which are drawn
	 * whole whatever is.
	 */
	setOverlay(lines: Float32Array, over?: number): void;
	/** The tool's handles, as solid shapes over the place, faint behind what is in front of them. */
	/** `onTop`: nothing of the place hides them. */
	setHandles(handles: Handles, onTop?: boolean): void;
	/** The alignment grid under what Isolate shows; null, none, and nothing is built or drawn for one. */
	setGrid?(grid: GridLook | null): void;
	/** What is sketched, over the finished picture (pencil.ts); null, none, and nothing is built or drawn for one. */
	setPencil?(look: PencilLook | null): void;
	/**
	 * The line in hand drawn again over the last frame, and nothing of the
	 * place: for a frame wanted for that alone. False where there is no last
	 * frame to draw it over, and a whole one is wanted.
	 */
	drawPencil?(): boolean;
	/**
	 * How far off everything in the last frame is, `width` by `height` numbers
	 * of it or a few more (deepShot.ts); null while that is not to be had. Only
	 * with `setPencil`'s given, for which the depth is kept.
	 */
	readDeep?(width: number, height: number): Promise<DeepRead | null>;
	/** The place's light: Lighting, its Atmosphere and its Sky. */
	setLighting(lighting: LightingParams): void;
	/**
	 * The place drawn again, after an instance is added. `moving` while a drag
	 * moves its rows: the sky's maps, its lighting cells and the sun's cascades
	 * are drawn again only at the next call without it, when the drag is let go.
	 */
	setScene(scene: PlaceScene, moving?: boolean): void;
	/**
	 * The scene given last with some of its rows moved (a drag): `scene` is
	 * that scene but for the axes and middles of the rows whose id is in
	 * `ids`, every row where it was in its set. Only those rows are written
	 * into what was uploaded; nothing is made or sorted again, and as with
	 * `setScene`'s `moving`, the sky's maps and the lighting cells wait.
	 * False when it cannot (the scene is another, or a list could not be
	 * followed): the caller then gives the scene whole, with `setScene`.
	 *
	 * `touched`: just those of the rows, whole, their size and colour too.
	 */
	moveRows?(scene: PlaceScene, ids: ReadonlySet<number>, touched?: Touched): boolean;
	/**
	 * What `moveRows` moved has come to rest and stays in the view as it is,
	 * as shapes waiting to be put in the place do: the sun's and the sky's
	 * maps, the lighting cells and the light grid are drawn again with it, as
	 * `setScene` has them drawn for parts that are another.
	 */
	castersMoved?(): void;
	/**
	 * The scene's Beams and ParticleEmitters with other gradients and curves,
	 * as one is dragged in Properties: nothing else of the scene is given
	 * again. False where more than those differ, and nothing is changed.
	 */
	retuneEffects(effects: PlaceScene["effects"]): boolean;
	/**
	 * Another place is given next (setScene): its lighting cells are read at
	 * once when first filled, not eased over from the last place's (CellEase).
	 */
	placeOpened?(): void;
	/** `still`: nothing but still-frame TAA's average asked for this frame. */
	draw(camera: Camera, still?: boolean): void;
	/** Resolves once the GPU has finished the frames drawn so far. */
	settled(): Promise<void>;
	/**
	 * Once the GPU has done what was asked so far, where settled resolves at
	 * once (WebGL2): Automatic's light objects resolution times frames by it.
	 */
	gpuDone?(): Promise<void>;
	/** The instance id under a pixel, or -1 for the sky. */
	pick(camera: Camera, x: number, y: number): Promise<number>;
	/** A material texture, as its mip levels, into its layer; drawn from then on. */
	setLook(layer: number, levels: readonly (HTMLCanvasElement | ImageBitmap)[]): void;
	/**
	 * The material textures the place uses, so the array holds those and no
	 * more. Grows to take new ones, never shrinks; true when it was made
	 * again, which empties it: every texture is then given again.
	 */
	setLookLayers?(layers: readonly number[]): boolean;
	/** Light objects' resolution, as the controller resolves it: see depthChoice.ts's lampMode. */
	setLampMode?(mode: "full" | "half" | "quarter"): void;
	/** The sky's share at half or a quarter of the pixels, in the lights' half-size pass. WebGPU. */
	setSkyMode?(mode: "full" | "half" | "quarter"): void;
	/** Sun shadow resolution (WebGPU): the sun's shadow worked out at half size and read back. */
	setSunMode?(mode: "full" | "half"): void;
	/**
	 * The material textures read `step` mip levels smaller: 0 their own size,
	 * 1 half, 2 a quarter. On WebGPU, Decals and Textures too.
	 */
	setTextureDetail(step: number): void;
	/** Scene reflections drawn following the camera (null), or cached on a grid of `cell` studs. WebGPU. */
	setReflectionGrid?(cell: number | null): void;
	/** Light objects from a grid round the camera, its finest cell in studs; null, every pixel's own. */
	setLightGrid?(cell: number | null | "auto"): void;
	/** Beams and particles at half size: see Particle resolution. */
	setParticleHalf?(on: boolean): void;
	/** Particle resolution Automatic: at half size while they cover much of the screen (particleAuto.ts). */
	setParticleAuto?(on: boolean): void;
	/** The GPU's errors seen so far, each once, oldest first: see WebGpuView.gpuErrors. */
	gpuErrors?(): readonly string[];
	/** How many times each of gpuErrors' messages came. */
	gpuErrorTimes?(): ReadonlyMap<string, number>;
	/** The compile errors of the shaders built lately, each with its line: asked after a refused frame. */
	shaderErrors?(): Promise<string[]>;
	/** Ambient lighting's Grid: see FEATURE_BIT.skyGrid. */
	setAmbientGrid?(on: boolean): void;
	/** Sky light reach, in studs from the eye; 0, unlimited: see skyLightReach. */
	setSkyReach?(studs: number): void;
	/** Whether the last frame was drawn with pipelines still being built for its switches: a slow frame, not a measure. */
	readonly genericFrame?: boolean;
	/**
	 * A Decal's or Texture's image, by the asset id the scene's `images` name;
	 * the faces showing it are drawn from then on.
	 */
	setImage(asset: string, image: ImageBitmap): void;
	/**
	 * A Sky's six images, in `SKY_FACES` order and all one size, drawn in place
	 * of the sky made here; or none, for that sky again.
	 */
	setSky(faces: readonly ImageBitmap[] | null): void;
	/** A Sky's own sun image, drawn where the sun is; or none. */
	setSunImage(image: ImageBitmap | null): void;
	/**
	 * Meshes, by their place in the scene's `meshes`, as `meshGeometry` makes
	 * them: rows naming one are drawn as it from then on, the rest as boxes.
	 */
	setMeshes(meshes: ReadonlyMap<number, MeshGeometry>): void;
	/**
	 * Terrain's blocks, each drawn as a part is (see `terrainScene.ts`),
	 * given whole each time: a block the view holds already, the same
	 * object, is kept as it is. Kept across `setScene`. `swap` where they
	 * draw the same ground as before, at other levels of detail only.
	 */
	setTerrain?(blocks: readonly TerrainBlock[], swap?: boolean): void;
	/**
	 * What terrain fills of the light grid's cells (terrainFill.ts), for its
	 * paths to lights; `terrainFillChanged` when more of it has come in.
	 */
	setTerrainFill?(fill: TerrainFill | null): void;
	terrainFillChanged?(): void;
	/** Whether the place's post effects are drawn: Settings › Place Editor › Graphics. */
	setPostEffects(on: boolean): void;
	/** The quality level's render distance and sun shadows: see quality.ts. */
	setQuality(quality: ViewQuality): void;
	/**
	 * The depth path, where the renderer has two: the parts' depth drawn
	 * first, or (lean) shaded and depth-tested in one draw, for a tile-based
	 * GPU. Automatic by the GPU; see WebGpuView.depthPath. `still`: the path
	 * for frames whose eye has not moved, `path`'s unless given. `measuring`:
	 * the two take turns on still frames, to be timed against each other.
	 */
	setDepthPath?(
		path: "auto" | "full" | "lean",
		still?: "auto" | "full" | "lean",
		opts?: { measuring?: boolean },
	): void;
	/**
	 * The place and the glow's source held on every frame that allows them,
	 * still or not: the Profiler's "Held as at rest" row (WebGPU; see
	 * WebGpuView's heldPlace and `held`).
	 */
	holdGlowAlways?: boolean;
	leanDepth?(): boolean;
	/**
	 * WebGL2's depth, as a benchmark and a profile say it: reversed where the
	 * browser has EXT_clip_control, else by the logarithm of distance,
	 * written by every pixel's shader (see webgl2.ts's LOG_DEPTH).
	 */
	depthKind?(): string;
	/** How the place is drawn, from the Rendering panel: the renderer's alone, never the place's. */
	setRender(render: RenderSettings): void;
	/** What the last frame cost, for the Rendering panel. */
	stats(): RenderStats;
	/**
	 * Profiling, stage by stage: each frame drawn while a sink is set waits for
	 * the GPU at the end of each stage and hands the sink its times (see
	 * `profile.ts`). Null stops it.
	 */
	/**
	 * Each frame's stages to `sink`, each waited for; and, where the GPU has
	 * timers, its own time for each stage to `gpu`, which the waits do not
	 * see: a stage that waits for the screen is charged that wait. With only
	 * `gpu`, the frame is drawn as usual and its GPU time handed over.
	 */
	/**
	 * `cadence`: the sun's maps drawn as in use, only when their slice moves;
	 * otherwise every frame, so a still frame's stages price them.
	 */
	setProfiling(sink: StageSink | null, gpu?: StageSink | null, cadence?: boolean): void;
	/**
	 * How often the GPU's passes are timed, where the browser times them:
	 * every frame, one frame in TIMER_SAMPLE (the last times standing for the
	 * rest), or not at all. Reading them back makes Safari wait for the GPU,
	 * so they are read only as often as something needs them. Every, by default.
	 */
	setTimers?(mode: TimerMode): void;
	/**
	 * What the view has drawn again since it was made, counted: the
	 * reflection cube's faces, the near sky maps and the sun's maps. For the
	 * profile's moving camera; where the renderer counts them.
	 */
	redraws?(): Redrawn;
	/**
	 * The last timed frame's GPU time by stage, and when it was read
	 * (performance.now()), from the timers as setTimers has them: for the
	 * stats overlay, which reads what is timed anyway and times nothing more.
	 * Only the passes timed outside a profile are in it. Null before any.
	 */
	stageTimes?(): { stages: StageFrame; at: number } | null;
	/** Pipelines asked for and still being built (those that failed left out): for the stats overlay. */
	pipelinesBuilding?(): number;
	/** Near sky map refills begun since the view was made; Redrawn.nearMaps counts those finished. */
	nearRefillsBegun?(): number;
	/**
	 * Resolves once the GPU has finished everything drawn so far: a frame's
	 * whole cost, for a profile. Each renderer gives the page its turns while
	 * it waits, so the frames are shown.
	 */
	finished(): Promise<void>;
	/**
	 * For a profile's base measurements: `empty` clears the frame and draws
	 * nothing; `depth` draws the solid parts' depth alone, no colour. Null
	 * draws as usual. False where the renderer has no such probe.
	 */
	setProbe(probe: Probe | null): boolean;
	/**
	 * Resolves once the pipelines for the switches as they are now are built,
	 * so a profile measures those rather than the ones drawing meanwhile.
	 */
	pipelinesReady(): Promise<void>;
	/** The pipelines asked for and built so far, where the renderer counts them (WebGPU). */
	shadersNow?(): ShadersNow;
	/**
	 * Whether the light grid is still being filled where it is read: its
	 * costlier cascades take some frames (planLightGrid), and what is timed
	 * meanwhile is the light worked out at each pixel past the finer ones.
	 */
	lightGridFilling?(): boolean;
	/** Set by the view's owner: asked when something the renderer waited for is ready to draw. */
	onRedraw?: () => void;
	/** The GPU's name, as the browser gives it, and whether its timers are offered. */
	/** `half`: WebGPU's shader built in half precision (see webgpu.ts's HALF); unset elsewhere. */
	deviceFacts(): {
		gpu: string;
		timers: boolean;
		samples: number;
		half?: boolean;
		/** Neon's glow found at half the view's size: see ViewQuality.glowHalf. */
		glowHalf?: boolean;
		/** Whether the GPU reads ASTC textures (WebGPU): see Decals and Textures compressed. */
		astc?: boolean;
		/** Whether the GPU draws into rg11b10ufloat (WebGPU), so 32-bit HDR targets (test) can work. */
		hdr32?: boolean;
	};
	/**
	 * Whether the next frame would look different though nothing else moved:
	 * particles alive or coming, or a beam's texture scrolling, in the last frame drawn.
	 */
	animates(): boolean;
	/**
	 * Whether a frame asked for by `animates` alone may wait, a painted look
	 * being what the last one drew and its test switch on: see paintRests.
	 */
	restsPainted?(): boolean;
	/** Gives the GPU back: a browser keeps only so many contexts. */
	destroy(): void;
	/** After destroy: settles once the GPU has let go of it (WebGPU's device lost). */
	gone?(): Promise<unknown>;
}

/** A Decal or Texture vertex: position, normal, image position, then tint and alpha. */
export const IMAGE_VERTEX = 12;

/** When an image is drawn: see `SceneImage.layer`. */
export type ImageLayer = "solid" | "seeThrough";

/**
 * Neon's glow, as measured in Studio: blurred this wide, as a share of the
 * view's height in a view GLOW_FITTED_HIGH of the screen's pixels tall (so
 * 14 of them), and added over the finished frame in linear light at this
 * strength, so a face's own edge glows half as bright again as its colour.
 */
export const GLOW_SPREAD = 0.0134;
export const GLOW_GAIN = 2.6;

/**
 * The view's height, in the screen's own pixels, the glow was fitted at.
 * Studio's halo is a number of the screen's pixels wide, not a share of the
 * view: in its captures at Size 24 a view 1042, 521 and 264 pixels tall
 * gave nearly the same halo (7 Dec 2026), a fifth narrower at most in the
 * smaller two. So in a taller view the halo is the share it is at this
 * height, of this many pixels; in a shorter one it keeps the share fitted.
 */
export const GLOW_FITTED_HIGH = 1049;

/**
 * glowSpread's share of GLOW_SPREAD's width for a view `screen` of the
 * screen's own pixels tall (the canvas's CSS height times devicePixelRatio,
 * whatever the render scale): 1 up to GLOW_FITTED_HIGH, then less, so the
 * halo stays as many of the screen's pixels wide.
 */
export function glowScreenShare(screen: number): number {
	return screen > GLOW_FITTED_HIGH ? GLOW_FITTED_HIGH / screen : 1;
}

/**
 * Studio's Neon glow is its bloom: a place with no BloomEffect, or one that is
 * off, glows as a BloomEffect of these settings does, and one that is on
 * replaces them. The glow above was measured at these.
 */
export const BLOOM_DEFAULT = { intensity: 1, size: 24, threshold: 2 };

/** How the glow is drawn: see `glowShape`. */
export interface GlowShape {
	/** The blur's sigma, as a share of the view's height up to GLOW_FITTED_HIGH: see glowSpread. */
	spread: number;
	/** How strongly it is added over the frame, in linear light. */
	gain: number;
	/**
	 * For Neon: the brightest channel's light at which it starts to glow, the
	 * light taken off before it does, and the Transparency at which its glow is
	 * gone.
	 */
	gate: [number, number, number, number];
}

/**
 * Per Size: the halo's width and strength, as shares of Size 24's, fitted to
 * Studio's captures of Size 8, 24 and 56 (sigma 3.9, 13.9 and 27.1 pixels in
 * a view 1049 tall). The width does not grow in step with Size, and a wide
 * halo is stronger, not the same light spread thinner.
 */
const BLOOM_SIZES: [number, number, number][] = [
	[0, 0, 1.08],
	[8, 0.28, 1.08],
	[24, 1, 1],
	[56, 1.95, 1.92],
];

/**
 * Per Threshold: where Neon starts to glow, the Transparency its glow is gone
 * at, and how much stronger it is than at Threshold 2. Fitted to Studio's
 * captures of greys and olive at several Transparencies, at Threshold 0, 0.5,
 * 1 and 2. Lower Thresholds let dimmer and more see-through Neon glow.
 */
const BLOOM_THRESHOLDS: [number, number, number, number][] = [
	[0, 0.45, 1.6, 1.5],
	[0.5, 0.55, 1.25, 1.35],
	[1, 0.65, 0.9, 1.25],
	[2, 0.7, 0.3, 1],
];

/** `table`'s rows, by their first column, read at `x`: straight lines between them, the last one carried on past them. */
function between(table: number[][], x: number): number[] {
	const at = table.findIndex((row) => row[0] >= x);
	const i = Math.max(1, at < 0 ? table.length - 1 : at);
	const [a, b] = [table[i - 1], table[i]];
	const k = (x - a[0]) / (b[0] - a[0]);
	return a.map((v, c) => v * (1 - k) + b[c] * k);
}

/**
 * The glow a place's BloomEffect asks for, or Studio's own when it has none
 * on, or post effects are off in Settings. Its strength grows more slowly than
 * Intensity does, as Intensity to the 0.6 in Studio's captures of 0.5, 1 and 2.
 * Above Threshold 2 only one capture was taken (10, where nothing glows), so
 * there the start rises by 0.7 a unit, a guess.
 */
export function glowShape(post: PostEffects | undefined, on: boolean): GlowShape {
	const { intensity, size, threshold } = (on && post?.bloom) || BLOOM_DEFAULT;
	const t = Math.max(0, threshold);
	const [, start, gone, strength] =
		t <= 2 ? between(BLOOM_THRESHOLDS, t) : [t, 0.7 + 0.7 * (t - 2), 0.3, 1];
	const [, wide, strong] = between(BLOOM_SIZES, Math.max(0, size));
	return {
		spread: GLOW_SPREAD * Math.max(0, wide),
		gain: GLOW_GAIN * strength * strong * Math.max(0, intensity) ** 0.6,
		gate: [start, 0.15 * t, gone, 0],
	};
}

/**
 * Sky visibility: the place is seen from this many directions over the sky, as
 * depth maps, and a point lit by OutdoorAmbient and the sky's fill by the share
 * of them that see it, as Studio lights only what the sky can reach. The sun's
 * own map comes after them.
 */
export const SKY_VIEWS = 8;
/** Each map's side, in texels: about 4 studs a texel over a place 4,000 studs across. */
export const SKY_MAP = 1024;

/**
 * While the eye moves, the near maps catch up a step every this many frames,
 * not every frame: an orbit re-centres them one after another, and each step
 * (a map, then its thin parts taken out) cost an iPad Mini's WebGPU 1.5 to
 * 2 ms of every moving frame (28 Nov 2026). Still, a step every frame.
 */
export const NEAR_MOVING_EVERY = 2;

/** Which frames the near maps take a step on: see NEAR_MOVING_EVERY. */
export class NearCadence {
	private wait = 0;
	/**
	 * Whether this frame takes the step `due`, with the eye `moving`: while
	 * it moves, one of every `every` frames a step is due on.
	 */
	take(due: boolean, moving: boolean, every = NEAR_MOVING_EVERY): boolean {
		if (!due) return false;
		if (!moving) {
			this.wait = 0;
			return true;
		}
		if (this.wait > 0) {
			this.wait--;
			return false;
		}
		this.wait = every - 1;
		return true;
	}
}

/**
 * The background redraws a moving frame shares out (MotionBudget), most
 * visible first: the sun's cascades the view's slices need (a map left
 * stale shows as a shadow cut off), a step of the near sky maps' refill,
 * a far map, the lighting cells easing over after a refill (CellEase), a
 * face of the reflection cube, the coarse lighting cells' slices, and a
 * light grid cascade's whole fill.
 */
export type MotionJob = "sun" | "near" | "far" | "ease" | "probe" | "cells" | "grid";

/**
 * What each piece of that work costs, in milliseconds of an A12X's GPU at
 * Level 21: a profile's moving rows at a hangar (canary.269), each stage's
 * median on the frames it ran on. The sun's maps 0.51 on orbit frames that
 * drew 48 maps in 42 (a map 0.45, rounded up); a sky map 0.57 (skyMaps); a
 * near map's opening 4.3 to 4.7 (skyOpen) before canary.270 split it over
 * two steps, so a half 2.2; the near maps' cells a step, 0.63 at the
 * orbit's p95 (skyCells); a reflection face 0.55 (reflections, pan); the
 * coarse cells' slices 0.19 to 0.23 (skyCells, pan and orbit); a light grid
 * piece 0.27 (the fill timed after a jump, c93ed279).
 *
 * The cells' ease (CellEase) is estimated, not yet timed on the A12X: a
 * frame's share reads the new cells once and blends one byte into each
 * cell eased, the near set whole (295k cells) and a quarter of the coarse
 * (1.08M), about 3.5 MB of memory moved in 8 passes, put at 0.1 ms. A
 * coarse swap's first pass reads both sets over all 4.33M cells and writes
 * them (13 MB in 16 passes), put at 0.4, on the frame of the refill's last
 * slices; the near swap's (1 MB) is within the cells step's 0.6, a p95.
 * The Profiler's skyCells stage holds both, to time them by.
 */
export const MOTION_COST = {
	sunMap: 0.5,
	skyMap: 0.6,
	openHalf: 2.2,
	cells: 0.6,
	probe: 0.6,
	coarse: 0.25,
	grid: 0.3,
	ease: 0.1,
	coarseFirst: 0.4,
} as const;

/**
 * Milliseconds of background redraws a moving frame takes, at most. The
 * orbit's spikes were jobs landing together: its shadows' p95 1.16 and its
 * sky maps' 1.15, each alone a fair share, on one frame 2.3 over a place
 * pass of 11 to 13 that 60 Hz leaves under 4 for (A12X, canary.269). At
 * 1.5 a sun map, a reflection face and the coarse slices fit (1.35), the
 * three sun maps at once fit, and no two of those p95 figures do. A job
 * costing more than the budget (a near map's step with its opening's half)
 * is taken only as a frame's first, so it runs alone.
 */
export const MOTION_BUDGET = 1.5;

/**
 * A job passed over on this many moving frames in a row is taken on the next
 * whatever the budget (a far map's step before the near maps'): nothing
 * waits longer while the camera moves. Six frames, a tenth of a second at
 * 60 Hz, against the near maps' refill of 18 steps a step every other frame
 * (36 frames) that their margin is sized for (SKY_NEAR_RECENTRE).
 */
export const MOTION_WAIT = 6;

/** What a frame took of the budget: see MotionBudget.last. */
export interface MotionFrame {
	/** The budget applied: the camera moved, and nothing forced a full redraw. */
	on: boolean;
	/** The jobs taken, in order, and the estimated milliseconds they came to. */
	jobs: MotionJob[];
	spent: number;
	/** Heavy steps taken (a sky map drawn, half a near map's opening). */
	heavy: number;
	/** Jobs taken over the budget for having waited MOTION_WAIT frames. */
	aged: MotionJob[];
	/** Jobs passed over this frame. */
	waited: MotionJob[];
}

/**
 * One budget for the background redraws a moving frame does, which each
 * had a cadence of its own and landed on the same frames (canary.269's
 * orbit: sun maps on 42 of 98 frames, sky maps on 32, cells on 28). While
 * the camera moves, each frame takes jobs in priority order (MotionJob) up
 * to MOTION_BUDGET, the first whatever it costs; never two heavy steps in a
 * frame, nor heavy steps on two moving frames running, as the near maps'
 * cadence had it (NEAR_MOVING_EVERY); a job passed over MOTION_WAIT frames
 * running is taken next. The sun's maps the slices need are charged, never
 * held: a stale map is seen at once. At rest, or on a frame the parts, the
 * sun or a jump redraws, every job is taken, as before.
 */
export class MotionBudget {
	/** Off: every frame takes every job, as before the budget (tests compare against it). */
	enabled = true;
	private waits = new Map<MotionJob, number>();
	private heavyLast = false;
	private frame: MotionFrame = { on: false, jobs: [], spent: 0, heavy: 0, aged: [], waited: [] };
	/** The frame begun last, as it stands. */
	get last(): Readonly<MotionFrame> {
		return this.frame;
	}

	/** A frame begins: `moving`, the camera moved since the last and nothing forces a full redraw. */
	begin(moving: boolean): void {
		const on = moving && this.enabled;
		// The frame before took a heavy step: none on this one, if it moves.
		this.heavyLast = this.frame.on && this.frame.heavy > 0;
		// Waits run only while a job is passed over frame after frame.
		const passed = this.frame.waited;
		for (const job of [...this.waits.keys()]) if (!passed.includes(job)) this.waits.delete(job);
		if (!on) {
			this.waits.clear();
			this.heavyLast = false;
		}
		this.frame = { on, jobs: [], spent: 0, heavy: 0, aged: [], waited: [] };
	}

	/** Whether the budget applies this frame. */
	get on(): boolean {
		return this.frame.on;
	}

	/** `job` runs whatever the budget (the sun's maps the slices need): charged to it. */
	charge(job: MotionJob, cost: number, heavy = false): void {
		const f = this.frame;
		f.jobs.push(job);
		f.spent += cost;
		if (heavy) f.heavy++;
		this.waits.delete(job);
	}

	/** Whether `job`, costing `cost`, would be taken now: as take, nothing charged. */
	fits(job: MotionJob, cost: number, heavy = false): boolean {
		const f = this.frame;
		if (!f.on) return true;
		if (heavy && f.heavy > 0) return false;
		if ((this.waits.get(job) ?? 0) >= MOTION_WAIT) return true;
		if (heavy && this.heavyLast) return false;
		return f.jobs.length === 0 || f.spent + cost <= MOTION_BUDGET + 1e-9;
	}

	/** Whether `job` has waited its limit: taken next whatever the budget (MOTION_WAIT). */
	overdue(job: MotionJob): boolean {
		return this.frame.on && (this.waits.get(job) ?? 0) >= MOTION_WAIT;
	}

	/** `job` wants to run and is passed over this frame (another took its turn): it waits. */
	pass(job: MotionJob): void {
		if (!this.frame.on) return;
		this.waits.set(job, (this.waits.get(job) ?? 0) + 1);
		this.frame.waited.push(job);
	}

	/**
	 * Whether `job`, wanting to run and costing `cost`, runs this frame;
	 * taken, it is charged. Asked in priority order. Passed over, it waits,
	 * and is counted towards MOTION_WAIT.
	 */
	take(job: MotionJob, cost: number, heavy = false): boolean {
		if (!this.fits(job, cost, heavy)) {
			this.pass(job);
			return false;
		}
		const f = this.frame;
		if (f.on && (this.waits.get(job) ?? 0) >= MOTION_WAIT) f.aged.push(job);
		this.charge(job, cost, heavy);
		return true;
	}
}

/** A near refill's state, as nearStepCost reads it: see WebGpuView's nearFill. */
export interface NearStepState {
	step: number;
	half: boolean;
	maps: boolean;
}

/**
 * The next step of the near sky maps' refill (nearFillStep), as MotionBudget
 * prices it: a map with its opening's far half, the near half, or the cells'
 * shares once all eight are drawn. `fill` null: a refill begins, with map
 * 0 when `maps` (Near sky maps on), the cells alone otherwise. `thin`: the
 * thin parts are taken out, the maps opened.
 */
export function nearStepCost(
	fill: NearStepState | null,
	maps: boolean,
	thin: boolean,
): { cost: number; heavy: boolean } {
	const step = fill ? fill.step : maps ? 0 : SKY_VIEWS;
	if (step >= SKY_VIEWS) return { cost: MOTION_COST.cells, heavy: false };
	if (fill?.half) return { cost: MOTION_COST.openHalf, heavy: true };
	return { cost: MOTION_COST.skyMap + (thin ? MOTION_COST.openHalf : 0), heavy: true };
}
/**
 * The maps' layers: the whole place's eight, the sun's, then the same eight
 * directions again over a box round the camera (see nearSkyInto).
 */
export const SKY_LAYERS = 2 * SKY_VIEWS + 1;
/** The first near map's layer. */
export const SKY_NEAR_LAYER = SKY_VIEWS + 1;
/**
 * Floats in the block the shaders read: a matrix a layer, then the whole
 * place's maps' vec4, the near maps' vec4, and the near box's centre and half
 * width.
 */
export const SKY_BLOCK = 16 * SKY_LAYERS + 12;
/**
 * The near maps' box round the camera, half its width in studs; they are
 * drawn again only once the camera has gone far from its centre (see
 * nearSkyCentre). The whole place's maps, over a place 11,000 studs across, are
 * 11 studs a texel, wider than a wall, and the sky reached into closed rooms.
 */
export const SKY_NEAR = 192;
/**
 * The eye moving further than this in a frame is a jump: the frame redraws
 * as at rest, what it must at once (MotionBudget). The near maps' half
 * width, past which nothing they held is where it was.
 */
export const MOTION_JUMP = SKY_NEAR;
/**
 * The least of the sky's light a point gets, however closed in: Studio's
 * screen captures of a room with 8-stud walls and Ambient black still read
 * about a fortieth of what reaches outside, once Ambient is taken off.
 */
export const SKY_SEEN_LEAST = 0.025;

/**
 * How far each sky map's shadow is softened, in studs: four taps this far
 * apart, so the eight directions' shadows of a beam or a roof's edge blend
 * into one shade, as Studio's (its lighting is 4 studs to a cell), rather
 * than step down where they overlap. Never under a texel, never over six.
 */
export const SKY_SOFT = 3;

/**
 * How far above the camera a part still keeps the sky's light off what is
 * under it, in studs. Fitted to Studio's screen captures of roofs 8 to 128
 * studs over a floor, each 2.5 times as wide as it was high: a roof 112
 * studs above the camera darkened the floor as one 64 above did, one 123
 * above not at all, and with the camera raised 60 studs that roof darkened
 * it again. Studio's lighting covers a box round the camera; what is above
 * it shades nothing.
 *
 * What lies above the reach is left out of the sky's maps as they are drawn
 * (skyReachAt), so a roof within it still shades under a hull just past it.
 * Tested in the shaders instead, a ray shadowed at the reach's height saw
 * the sky whatever lay below it: the maps keep only the topmost surface, and
 * a sealed corridor under a station's outer hull read half its sky open.
 */
export const SKY_REACH = 116;

/**
 * How far the camera goes up or down, in studs, before each set of sky maps
 * is drawn again for the reach (SKY_REACH) where it now is: the near maps
 * and their cells, the far maps and their coarse cells, and a large place's
 * whole maps past the far box. That while it moves; at rest, `rest`, so a
 * camera that stops is shaded with the reach where it stopped.
 */
export const SKY_REACH_SLACK = { near: 8, far: 16, whole: 64, rest: 0.5 } as const;

/** The height above which the sky's maps leave parts out, for an eye at `eyeY`. */
export function skyReachAt(eyeY: number): number {
	return eyeY + SKY_REACH;
}

/**
 * Whether maps drawn with the reach `drawn` (skyReachAt; null, not drawn)
 * are to be drawn again for an eye at `eyeY`: it has gone past `slack`.
 */
export function skyReachMoved(drawn: number | null, eyeY: number, slack: number): boolean {
	return drawn === null || Math.abs(skyReachAt(eyeY) - drawn) > slack;
}

/**
 * Studio's lighting is held in cells 4 studs a side round the camera, read
 * blended between their middles, so the sky seen by a cell just outside a
 * wall thinner than a cell reaches a few studs in: thin-walled rooms are lit
 * near their walls and joins. Ours keeps the same grid round the near sky
 * maps' centre (SKY_CELLS cells along x, y and z), each the share of the sky
 * its middle sees, and a point sees at least SKY_LEAK of it. Fitted to
 * Studio's screen captures of closed rooms with walls and roofs 1, 2, 4 and 8
 * studs thick. "Thin walls block sky" turns it off.
 */
export const SKY_CELL = 4;
/**
 * Sky through thin walls (on trial): each lighting cell takes the light of
 * its brightest neighbour along x or z, by what that neighbour lets through
 * (1 less the square of the share of it the parts fill: see occupancy.ts)
 * and by SKY_SPREAD[0], where that is more than its own, its own fill
 * keeping that much out; SKY_SPREAD[1] times, so two cells. Then each cell
 * its own share with its 26 neighbours' at SKY_SPREAD[2] each, not all
 * alike, so the spread's edge is kept. Not through a roof: the light from
 * above is the maps'. Fitted to Studio's screen captures of closed rooms
 * with walls and roofs 1, 2, 4 and 8 studs thick (3 Dec 2026): the floor
 * lit up to about 8 studs in from walls of 1 and 2 (105 to 142 of 255
 * near the walls in red, ours 105 to 132), a patch in the middle dark (34;
 * ours 60), rooms of 4 and 8 dark. Their walls and ceilings come out
 * brighter than Studio's (about 160 to its 120 to 150).
 */
export const SKY_SPREAD = [0.85, 2, 0.03] as const;
export const SKY_CELLS = [96, 32, 96] as const;
export const SKY_LEAK = 1;
/**
 * Ambient lighting's Grid past the lighting cells: coarser cells,
 * SKY_COARSE_SIZE studs along x, y and z, SKY_COARSE_CELLS of them, round the
 * camera, each the share of the sky its middle sees. Read where the lighting
 * cells end, rather than the sky's maps; filled again only when the place's
 * parts move or the camera crosses SKY_COARSE_SNAP studs (SKY_COARSE_SNAP_Y
 * up or down).
 *
 * 4 studs high, as the lighting cells are: in cells 16 studs a side a floor
 * under a slab 8.5 studs over it was read between a cell under the slab and
 * one over it, and kept over half of the sky's light where Studio's screen
 * captures show a tenth, 175 to 500 studs from the camera (2 Dec 2026).
 *
 * 1,472 studs across, 512 high: every point within Sky light reach on a
 * touch screen, its fade band and all (SKY_LIGHT_REACH_AUTO times
 * SKY_LIGHT_REACH_FADE, 640), past half a step and the blend band
 * (SKY_COARSE_BAND), and 216 studs up and down (coarseReach). At 1,024 by 256
 * an A12X in an auditorium (Level 21, reach 512) took the maps, a lookup
 * each, for about a third of the screen: walls 450 to 500 studs ahead, past
 * the box's edge but within the reach, and a ceiling 128 to 160 studs over
 * the camera. Skipping the sky's lookups saved 6 of its 16.6 ms (5 Dec 2026).
 */
export const SKY_COARSE_CELL = 8;
export const SKY_COARSE_SIZE = [SKY_COARSE_CELL, 4, SKY_COARSE_CELL] as const;
export const SKY_COARSE_CELLS = [184, 128, 184] as const;
export const SKY_COARSE_SNAP = 128;
/** Up or down: 64, not 32, so a box twice as tall is filled again no more often. */
export const SKY_COARSE_SNAP_Y = 64;
/**
 * How far in from the coarse cells' sides, in studs along x, y and z, they
 * ease to the maps: a pixel there pays for both. In studs, not a share of the
 * box, so the band stays where it was (about 31 studs across, 8 up and down)
 * as the box grew, and lies past the reach (see coarseReach).
 */
export const SKY_COARSE_BAND = [32, 8, 32] as const;
/** The box's sides in bands, as the shaders scale a point's share of the box by, written as WGSL or GLSL floats. */
export const SKY_COARSE_EDGE = [0, 1, 2]
	.map((a) => ((SKY_COARSE_CELLS[a] * SKY_COARSE_SIZE[a]) / SKY_COARSE_BAND[a]).toFixed(3))
	.join(", ");
/**
 * The coarse cells' slices filled a frame: a refill spread over 64 frames,
 * the cells read where they were until it is done. Two slices of 184 by 184
 * are about the cells of the four of 128 by 128 a frame there were, so a
 * frame's share costs what it did; each is marked (cellBlock) as it is
 * filled, as marking the whole box at once took 13 ms on a desktop.
 */
export const SKY_COARSE_SLICES = 2;

/** The coarse cells' first corner for an eye: their middle on the SKY_COARSE_SNAP grid nearest it. */
export function coarseOrigin(eye: readonly number[]): [number, number, number] {
	const at = (a: number) => {
		const snap = a === 1 ? SKY_COARSE_SNAP_Y : SKY_COARSE_SNAP;
		return Math.round(eye[a] / snap) * snap - (SKY_COARSE_CELLS[a] * SKY_COARSE_SIZE[a]) / 2;
	};
	return [at(0), at(1), at(2)];
}

/**
 * How far from the eye, in studs, along x or z and along y, every point is
 * read from the coarse cells alone, past their blend band, wherever the eye
 * is within its step.
 */
export function coarseReach(): [number, number] {
	const free = (a: number, snap: number) =>
		(SKY_COARSE_CELLS[a] * SKY_COARSE_SIZE[a]) / 2 - snap / 2 - SKY_COARSE_BAND[a];
	return [free(0, SKY_COARSE_SNAP), free(1, SKY_COARSE_SNAP_Y)];
}

/**
 * Whether a coarse refill under way for `from`, `done` slices of it filled,
 * is begun again for the camera's step `to`, rather than finished and then
 * filled again there. Begun again only early on, or after a jump of more than
 * two steps, when the box being filled would hardly hold the new view: a
 * refill is 64 frames, and begun again at every step a camera flying 2 studs
 * a frame would never finish one.
 */
export function coarseRestarts(
	from: readonly number[],
	to: readonly number[],
	done: number,
): boolean {
	if (done < SKY_COARSE_CELLS[1] / 4) return true;
	return to.some(
		(v, a) => Math.abs(v - from[a]) > 2 * (a === 1 ? SKY_COARSE_SNAP_Y : SKY_COARSE_SNAP),
	);
}

/**
 * Seconds a refill's lighting cells (near or coarse) take to ease over from
 * the set they replace: swapped at once, indoor and outdoor shading changed
 * in one frame and read as a pop after flying a distance.
 */
export const CELL_BLEND = 0.5;

/**
 * Parts each kind of cells is eased in, a part a frame in turn: the near
 * set (295k cells) whole every frame; the coarse (4.33M) a quarter of its
 * slices, every fourth, so a cell steps at 15 Hz on a 60 Hz screen, which
 * reads as smooth over half a second of shading. The quarter is every
 * fourth slice, not a block of 32: neighbouring slices a frame apart are
 * read blended, where a block's edge 128 studs up would show as a seam.
 */
export const CELL_EASE_PARTS = { near: 1, coarse: 4 } as const;

/**
 * A refill's cells easing over from the set they replace (CELL_BLEND), for
 * one kind. The shaders read a third set, the eased one, while it runs: it
 * starts as the old set at the new cells' places, and each frame a part of
 * it is blended towards the new cells by a constant, in place (the GPU's
 * blend), so the old set is not kept and the next refill may fill it.
 * The constant takes the part from the share it holds to the share due
 * now: from share a to b, (b - a) / (1 - a), so a part updated late or
 * passed over catches up. At rest nothing runs and the new set is read
 * itself, as before the ease.
 */
export class CellEase {
	private from = 0;
	private shares: number[] = [];
	private turn = 0;
	private on = false;

	constructor(readonly parts: number) {}

	/** Whether an ease is under way. */
	get running(): boolean {
		return this.on;
	}

	/** A swap at `now` (ms): the eased set holds the old cells whole; any ease under way is replaced. */
	begin(now: number): void {
		this.from = now;
		this.shares = new Array(this.parts).fill(0);
		this.turn = 0;
		this.on = true;
	}

	/** Ended at once: the new set is read from here on. */
	end(): void {
		this.on = false;
	}

	/** The new cells' share due at `now`: smoothstep over CELL_BLEND, so it leaves and lands without a kink; 1 at rest. */
	share(now: number): number {
		if (!this.on) return 1;
		const t = Math.min(1, Math.max(0, (now - this.from) / (CELL_BLEND * 1000)));
		return t * t * (3 - 2 * t);
	}

	/** Whether it is through at `now`: the new set is then read itself (end). */
	through(now: number): boolean {
		return this.on && this.share(now) >= 1;
	}

	/** Whether step would draw at `now`: the part next in turn is behind the share due. */
	due(now: number): boolean {
		if (!this.on) return false;
		const share = this.share(now);
		return share < 1 && share > this.shares[this.turn];
	}

	/**
	 * The frame's step at `now`: the part to blend and the constant that
	 * takes it to the share due; null with nothing to do (at rest, through,
	 * or on the swap's own frame, which shows the old cells).
	 */
	step(now: number): { part: number; constant: number } | null {
		if (!this.on) return null;
		const due = this.share(now);
		if (due >= 1) return null;
		const part = this.turn;
		const had = this.shares[part];
		if (due <= had) return null;
		this.shares[part] = due;
		this.turn = (part + 1) % this.parts;
		return { part, constant: (due - had) / (1 - had) };
	}
}

/**
 * In a large place the sky's own eight maps hold a box round the camera, not
 * the whole place: this many studs each way along x and z. Over a place
 * 11,000 studs across the whole place's maps are 11 studs a texel, and a point
 * is looked up a texel and a half off its face, so a floor under a slab 8.5
 * studs over it was looked up above the slab and took all of the sky's light;
 * Studio's screen captures of slabs 50 to 500 studs from the camera show the
 * sky kept off the floor under every one, at Levels 9 to 21 alike (2 Dec
 * 2026). Past the box the sky reaches everything. The sun's map still holds
 * the whole place.
 */
export const SKY_FAR_BOX = 640;
/** The box's reach up and down from its centre, in studs. */
export const SKY_FAR_TALL = 448;
/**
 * From this share of the way to the box's sides the maps' shade eases off, to
 * none at the sides: 576 studs from the centre, so 512 from a camera a
 * half step (64) off it, where Studio's captures still show the sky kept out.
 */
export const SKY_FAR_EASE = 0.9;
/**
 * The boxed maps' half width, in studs: wide enough to hold the box, corners
 * and all, from each sky direction (the widest takes 953). 1.9 studs a texel.
 */
export const SKY_FAR_HALF = 960;
/**
 * The whole place's maps are kept while their half width is under this,
 * 3 studs a texel: a place on a 2,048-stud Baseplate (about 1,450) keeps
 * them, and draws no box and no second set (SKY_WHOLE_MAP).
 */
export const SKY_FAR_WHOLE = SKY_FAR_HALF * 1.6;

/**
 * Past the far maps' box in a large place, the whole place's maps again, in
 * a texture of their own this many texels a side (SKY_VIEWS layers, a tap
 * each): Studio's screen captures show the sky kept off the floor under a
 * slab 8.5 studs over it, beside an open-sky shadow kept light, at 600 to
 * 2,800 studs from the camera alike (3 Dec 2026), so past the box the sky is
 * not let in everywhere. As the whole place's maps were before the box,
 * past it: a building's roof and walls shade at that distance, a slab's gap
 * does not. 16 MB at Half, 32 at Full; made only for a place that has the
 * box (SKY_FAR_WHOLE).
 */
export const SKY_WHOLE_MAP = SKY_MAP;

/** Whether a place is large enough for the far maps' box (and SKY_WHOLE_MAP's maps past it). */
export function skyBoxed(box: { min: number[]; max: number[] } | null): boolean {
	if (!box) return false;
	return Math.hypot(...box.max.map((v, a) => v - box.min[a])) / 2 + 1 > SKY_FAR_WHOLE;
}

/**
 * Whether a place's box is, for the sky's maps, as good as the one they were
 * drawn over: drawn a map a frame, they share one scale, and a coarser hill
 * is a stud lower. Any more than a fiftieth, and all are drawn at once.
 */
export function skyBoxNear(
	was: { min: number[]; max: number[] } | null | undefined,
	now: { min: number[]; max: number[] } | null,
): boolean {
	if (!was || !now || skyBoxed(was) !== skyBoxed(now)) return false;
	const long = (b: { min: number[]; max: number[] }) =>
		Math.hypot(...b.max.map((v, a) => v - b.min[a])) / 2 + 1;
	return Math.abs(long(now) / long(was) - 1) < 0.02;
}

/**
 * The whole place's maps past the far box: each sky direction's view of the
 * whole place, and their vec4 (a texel's width in studs, depth a stud, a
 * texel, drawn), at SKY_WHOLE_MAP texels.
 */
export function wholeSkyBlock(
	box: { min: number[]; max: number[] },
	zeroToOne: boolean,
): Float32Array {
	const out = new Float32Array(SKY_VIEWS * 16 + 4);
	let reach = 1;
	skyDirections().forEach((dir, k) => {
		const view = skyView(box, dir, zeroToOne);
		out.set(view.matrix, k * 16);
		reach = view.reach;
	});
	out.set(
		[(2 * reach) / SKY_WHOLE_MAP, (zeroToOne ? 1 : 2) / (2 * reach), 1 / SKY_WHOLE_MAP, 1],
		SKY_VIEWS * 16,
	);
	return out;
}

/**
 * Where the far sky maps' box is centred for a camera at `eye`: on the grid
 * the coarse cells keep to (SKY_COARSE_SNAP), so the two move together. Null
 * where the whole place's maps are fine enough.
 */
export function farSkyCentre(
	eye: readonly number[],
	box: { min: number[]; max: number[] } | null,
): number[] | null {
	if (!box) return null;
	const reach = Math.hypot(...box.max.map((v, a) => v - box.min[a])) / 2 + 1;
	if (reach <= SKY_FAR_WHOLE) return null;
	return eye.map((v) => Math.round(v / SKY_COARSE_SNAP) * SKY_COARSE_SNAP);
}

/** The sun's map's vec4, as skyBlock's for the whole place: a texel's width in studs, depth a stud, a texel, and whether it is drawn. */
export function sunMapInfo(
	box: { min: number[]; max: number[] } | null,
	zeroToOne: boolean,
): number[] {
	if (!box) return [0, 0, 0, 0];
	const reach = Math.hypot(...box.max.map((v, a) => v - box.min[a])) / 2 + 1;
	return [(2 * reach) / SKY_MAP, (zeroToOne ? 1 : 2) / (2 * reach), 1 / SKY_MAP, 1];
}

/** See nearSkyCentre: how far the camera goes from the near maps' centre before they move, how far ahead of it they go, and the grid they keep to. Lead plus a snap stays within the reach. */
export const SKY_NEAR_RECENTRE = 64;
export const SKY_NEAR_LEAD = 56;
export const SKY_NEAR_SNAP = 8;
/**
 * What hides the sky in the near maps must be this many studs across, seen
 * from it: thinner, as a window's struts or a rail, it is opened out of the
 * maps. Studio's screen captures show the sun's shadow of such struts and no
 * darkening of the sky's light under them.
 */
export const SKY_OPEN = 4;

/**
 * What each way to the sky that is open counts for: straight up, and each of
 * the seven round it. Together more than 1, and the share seen is held to 1:
 * a point needs only part of the sky for all of its light. Fitted, with
 * SKY_LEAN, to Studio's screen captures (25 Dec 2026) of a floor beside a
 * wall 48 studs high, between two such walls 16 and 48 apart, and under a
 * roof 12 up: 0.10 off (rms), where eight ways 45 degrees up counted evenly
 * were 0.37 off, half dark beside any wall where Studio's floor is lit in
 * full 6 studs from it.
 */
export const SKY_COUNTS = { up: 0.25, round: 0.2 } as const;
/** How far the seven ways round straight up lean out: studs across for each stud up. */
export const SKY_LEAN = 0.5;

/** Towards the sky: straight up, then the rest round it, leaning out by SKY_LEAN. */
export function skyDirections(): number[][] {
	const out = [[0, 1, 0]];
	const up = Math.atan2(1, SKY_LEAN);
	for (let k = 0; k < SKY_VIEWS - 1; k++) {
		const a = (k / (SKY_VIEWS - 1)) * 2 * Math.PI;
		out.push([Math.cos(up) * Math.cos(a), Math.sin(up), Math.cos(up) * Math.sin(a)]);
	}
	return out;
}

/** The box round every solid part, or null for a place with none. */
/** Two boxes' box; either may be none. */
export function unionBox(
	a: { min: number[]; max: number[] } | null,
	b: { min: readonly number[]; max: readonly number[] } | null,
): { min: number[]; max: number[] } | null {
	if (!a) return b ? { min: [...b.min], max: [...b.max] } : null;
	if (!b) return a;
	return {
		min: a.min.map((v, i) => Math.min(v, b.min[i])),
		max: a.max.map((v, i) => Math.max(v, b.max[i])),
	};
}

/** Each terrain block's box, six numbers (lowest corner, highest); none for none. */
export function terrainBoxesOf(blocks: readonly TerrainBlock[]): Float32Array | null {
	if (blocks.length === 0) return null;
	const out = new Float32Array(blocks.length * 6);
	blocks.forEach((b, i) => out.set([...b.min, ...b.max], i * 6));
	return out;
}

/** The box round terrain's blocks; none for none. */
export function terrainBox(
	blocks: Iterable<TerrainBlock>,
): { min: number[]; max: number[] } | null {
	let box: { min: number[]; max: number[] } | null = null;
	for (const b of blocks) box = unionBox(box, b);
	return box;
}

const boxKept = new WeakMap<PlaceScene, { min: number[]; max: number[] } | null>();

/** sceneBox, worked out once for a scene a view was given: asked on every frame the camera's lighting follows it. */
export function keptSceneBox(scene: PlaceScene): { min: number[]; max: number[] } | null {
	let box = boxKept.get(scene);
	if (box === undefined) boxKept.set(scene, (box = sceneBox(scene)));
	return box;
}

/** `scene`'s rows were written where they are. */
export function forgetSceneBox(scene: PlaceScene): void {
	boxKept.delete(scene);
}

export function sceneBox(scene: PlaceScene): { min: number[]; max: number[] } | null {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (const kind of SCENE_KINDS) {
		const { data, count } = scene.kinds[kind];
		for (let r = 0; r < count; r++) {
			const o = r * SCENE_STRIDE;
			// Rows kept for shapes lie ten million studs down: counted, every
			// map of the sun and the sky was spread over that, and showed nothing.
			if (sizeless(data, o)) continue;
			for (let a = 0; a < 3; a++) {
				const half =
					0.5 * (Math.abs(data[o + a]) + Math.abs(data[o + 3 + a]) + Math.abs(data[o + 6 + a]));
				const at = data[o + 9 + a];
				if (!Number.isFinite(at)) continue;
				min[a] = Math.min(min[a], at - half);
				max[a] = Math.max(max[a], at + half);
			}
		}
	}
	return min[0] <= max[0] ? { min, max } : null;
}

/**
 * The place seen from `dir`, towards the sky, square on to it and far enough
 * off to hold all of `box`: an orthographic view, depth 0 at the sky's side.
 * `zeroToOne` for WebGPU's depth, else WebGL's -1 to 1.
 */
export function skyView(
	box: { min: number[]; max: number[] },
	dir: number[],
	zeroToOne: boolean,
): { matrix: Mat4; reach: number } {
	const centre = box.min.map((v, a) => (v + box.max[a]) / 2);
	const reach = Math.hypot(...box.max.map((v, a) => v - box.min[a])) / 2 + 1;
	const eye = centre.map((v, a) => v + dir[a] * reach);
	const view = lookAt(eye, centre, Math.abs(dir[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
	const far = 2 * reach;
	const proj = new Float32Array(16);
	proj[0] = 1 / reach;
	proj[5] = 1 / reach;
	proj[10] = zeroToOne ? -1 / far : -2 / far;
	proj[14] = zeroToOne ? 0 : -1;
	proj[15] = 1;
	return { matrix: multiply(proj, view), reach };
}

/**
 * The block the shaders read for sky visibility: each map's view, the sun's
 * last, then a texel's width in studs, depth a stud, and whether the maps are
 * drawn. Off, every point sees all of the sky, as before they existed.
 * `far`: the sky's own maps over a box round it (see SKY_FAR_BOX), each deep
 * enough to hold all of `box` towards the sky; the vec4 is then theirs, and
 * the sun's map's is sunMapInfo's.
 */
export function skyBlock(
	box: { min: number[]; max: number[] } | null,
	sun: number[],
	zeroToOne: boolean,
	far: readonly number[] | null = null,
): Float32Array {
	const block = new Float32Array(SKY_BLOCK);
	if (!box) return block;
	let reach = 1;
	[...skyDirections(), sun].forEach((dir, k) => {
		const view = skyView(box, dir, zeroToOne);
		block.set(view.matrix, k * 16);
		reach = view.reach;
	});
	block.set(
		[(2 * reach) / SKY_MAP, (zeroToOne ? 1 : 2) / (2 * reach), 1 / SKY_MAP, 1],
		16 * SKY_LAYERS,
	);
	if (!far) return block;
	const { matrices, depth } = boxedSkyViews(box, far, SKY_FAR_HALF, zeroToOne);
	matrices.forEach((m, k) => block.set(m, k * 16));
	block.set(
		[(2 * SKY_FAR_HALF) / SKY_MAP, (zeroToOne ? 1 : 2) / depth, 1 / SKY_MAP, 1],
		16 * SKY_LAYERS,
	);
	return block;
}

/**
 * The sky directions' views over a square `half` studs each way round
 * `centre`, each deep enough to hold all of `box` towards the sky and away
 * from it, and how deep that is.
 */
function boxedSkyViews(
	box: { min: number[]; max: number[] },
	centre: readonly number[],
	half: number,
	zeroToOne: boolean,
): { matrices: Mat4[]; depth: number } {
	const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [
		k & 1 ? box.max[0] : box.min[0],
		k & 2 ? box.max[1] : box.min[1],
		k & 4 ? box.max[2] : box.min[2],
	]);
	const views = skyDirections().map((dir) => {
		const along = corners.map(
			(c) =>
				dir[0] * (c[0] - centre[0]) + dir[1] * (c[1] - centre[1]) + dir[2] * (c[2] - centre[2]),
		);
		return {
			dir,
			ahead: Math.max(half, ...along) + 1,
			behind: Math.max(half, ...along.map((a) => -a)) + 1,
		};
	});
	const depth = Math.max(...views.map((v) => v.ahead + v.behind));
	const matrices = views.map(({ dir, ahead }) => {
		const eye = centre.map((v, a) => v + dir[a] * ahead);
		const view = lookAt(eye, [...centre], Math.abs(dir[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
		const proj = new Float32Array(16);
		proj[0] = 1 / half;
		proj[5] = 1 / half;
		proj[10] = zeroToOne ? -1 / depth : -2 / depth;
		proj[14] = zeroToOne ? 0 : -1;
		proj[15] = 1;
		return multiply(proj, view);
	});
	return { matrices, depth };
}

/**
 * Where the near maps are centred for a camera at `eye`: where they are, until
 * the camera is SKY_NEAR_RECENTRE from it along any axis; then SKY_NEAR_LEAD
 * ahead of the camera along `heading`, its recent way, held to SKY_NEAR_SNAP.
 * The box's last quarter blends to the whole place's maps, so the camera keeps
 * full detail for SKY_NEAR * 0.75 - SKY_NEAR_RECENTRE studs every way, and
 * goes about SKY_NEAR_LEAD + SKY_NEAR_RECENTRE between redraws: on a 48-stud
 * grid they were drawn again every 48, a few frames' hitch each time.
 */
export function nearSkyCentre(
	eye: readonly number[],
	current: readonly number[] | null = null,
	heading: readonly number[] = [0, 0, 0],
	pivot: readonly number[] | null = null,
): number[] {
	if (current) {
		const off = Math.max(
			Math.abs(eye[0] - current[0]),
			Math.abs(eye[1] - current[1]),
			Math.abs(eye[2] - current[2]),
		);
		if (off <= SKY_NEAR_RECENTRE) return current as number[];
	}
	// Orbiting a point within SKY_NEAR_RECENTRE: centred on it, so the eye
	// circling it never leaves. Led along the heading, which in an orbit is
	// the circle's tangent, the centre left the circle and was drawn again
	// within a quarter turn, over and over (shadow review, 1 Dec 2026).
	if (pivot) {
		const off = Math.max(
			Math.abs(eye[0] - pivot[0]),
			Math.abs(eye[1] - pivot[1]),
			Math.abs(eye[2] - pivot[2]),
		);
		if (off <= SKY_NEAR_RECENTRE)
			return pivot.map((v) => Math.round(v / SKY_NEAR_SNAP) * SKY_NEAR_SNAP);
	}
	const len = Math.hypot(heading[0], heading[1], heading[2]);
	const lead = len > 1e-6 ? SKY_NEAR_LEAD / len : 0;
	return eye.map((v, a) => Math.round((v + heading[a] * lead) / SKY_NEAR_SNAP) * SKY_NEAR_SNAP);
}

/**
 * The camera's recent way, for nearSkyCentre's lead: its movement frame to
 * frame, eased so a jitter does not swing it.
 */
export class CameraHeading {
	private last: number[] | null = null;
	readonly dir = [0, 0, 0];

	/** The camera at `eye` this frame; returns its way. */
	update(eye: readonly number[]): readonly number[] {
		const last = this.last;
		this.last = [...eye];
		if (!last) return this.dir;
		const d = [eye[0] - last[0], eye[1] - last[1], eye[2] - last[2]];
		const step = Math.hypot(d[0], d[1], d[2]);
		if (step < 1e-6) return this.dir;
		for (let a = 0; a < 3; a++) this.dir[a] = this.dir[a] * 0.7 + (d[a] / step) * 0.3;
		return this.dir;
	}
}

/**
 * The near maps' views into `block`, after skyBlock's: the sky directions
 * again, each over SKY_NEAR round `centre` (wide enough to hold the box's
 * cube from any of them), and deep enough along it to hold all of `box`
 * towards the sky, so a roof far above still shades. Then their vec4, as the
 * whole place's, and the box.
 */
export function nearSkyInto(
	block: Float32Array,
	box: { min: number[]; max: number[] } | null,
	centre: readonly number[],
	zeroToOne: boolean,
): void {
	const half = SKY_NEAR * 1.75;
	const corners = box
		? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [
				k & 1 ? box.max[0] : box.min[0],
				k & 2 ? box.max[1] : box.min[1],
				k & 4 ? box.max[2] : box.min[2],
			])
		: [];
	const views = skyDirections().map((dir) => {
		const along = corners.map(
			(c) =>
				dir[0] * (c[0] - centre[0]) + dir[1] * (c[1] - centre[1]) + dir[2] * (c[2] - centre[2]),
		);
		return {
			dir,
			ahead: Math.max(half, ...along) + 1,
			behind: Math.max(half, ...along.map((a) => -a)) + 1,
		};
	});
	const far = Math.max(...views.map((v) => v.ahead + v.behind));
	views.forEach(({ dir, ahead }, k) => {
		const eye = centre.map((v, a) => v + dir[a] * ahead);
		const view = lookAt(eye, [...centre], Math.abs(dir[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
		const proj = new Float32Array(16);
		proj[0] = 1 / half;
		proj[5] = 1 / half;
		proj[10] = zeroToOne ? -1 / far : -2 / far;
		proj[14] = zeroToOne ? 0 : -1;
		proj[15] = 1;
		block.set(multiply(proj, view), (SKY_NEAR_LAYER + k) * 16);
	});
	const at = 16 * SKY_LAYERS;
	block.set([(2 * half) / SKY_MAP, (zeroToOne ? 1 : 2) / far, 1 / SKY_MAP, 1], at + 4);
	block.set([centre[0], centre[1], centre[2], SKY_NEAR], at + 8);
}

/**
 * How many texels past the near box's corners a near map is read, at most:
 * a point is pushed off its face by 1.5 texels before it is looked up
 * (skyVisibilityMapsAt's qn), its four soft taps are at most 6 texels off
 * (SKY_SOFT over a texel, clamped to 6; 4.6 at today's texel), and the
 * comparison's bilinear filter reaches one texel more: 8.5, then one for
 * the corners' rounding.
 */
export const NEAR_READ_GROW = 10;

/**
 * How far past the near box's corners a near map is opened (WebGpuView's
 * openNearMaps): what is read (NEAR_READ_GROW), and the opening's own
 * reach, `r` texels across and `r` down, twice over (the farthest, then the
 * nearest), so every texel read comes out as the whole map's opening gives
 * it. 16 at today's r of 3.
 */
export function nearOpenGrow(r: number): number {
	return Math.max(16, NEAR_READ_GROW + 2 * r);
}

/**
 * The texels of near map `k` (0 to SKY_VIEWS - 1) that are read, grown by
 * `grow` texels: [x, y, width, height] in the map's texels, top row first, x
 * and width multiples of four (the packed opening's texels), within the map.
 * `block` is as nearSkyInto wrote it. A near map is looked up only for a
 * point inside the cube SKY_NEAR round nearAt (skyVisibilityMapsAt's
 * `edge < 1`; the lighting cells' fill goes through the same lookup), so its
 * corners through the map's view bound every texel read. The map is 1.75
 * times as wide as the cube, so this is 36 to 83% of it, 67.5% on average.
 */
export function nearReadRect(
	block: Float32Array,
	k: number,
	grow: number,
): [number, number, number, number] {
	const at = 16 * SKY_LAYERS;
	const m = block.subarray((SKY_NEAR_LAYER + k) * 16, (SKY_NEAR_LAYER + k) * 16 + 16);
	const half = block[at + 11];
	let [x0, y0, x1, y1] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, -1, -1];
	for (let c = 0; c < 8; c++) {
		const p = [0, 1, 2].map((a) => block[at + 8 + a] + (c & (1 << a) ? half : -half));
		// The views are orthographic (w is 1): clip x and y are the map's place.
		const cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
		const cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
		const tx = (cx * 0.5 + 0.5) * SKY_MAP;
		const ty = (0.5 - cy * 0.5) * SKY_MAP;
		x0 = Math.min(x0, tx);
		x1 = Math.max(x1, tx);
		y0 = Math.min(y0, ty);
		y1 = Math.max(y1, ty);
	}
	// No view written (NaN): the whole map, as before the footprint.
	if (!(x1 >= x0 && y1 >= y0)) return [0, 0, SKY_MAP, SKY_MAP];
	const left = Math.max(0, Math.floor((Math.floor(x0) - grow) / 4) * 4);
	const right = Math.min(SKY_MAP, Math.ceil((Math.ceil(x1) + grow) / 4) * 4);
	const top = Math.max(0, Math.floor(y0) - grow);
	const bottom = Math.min(SKY_MAP, Math.ceil(y1) + grow);
	return [left, top, Math.max(0, right - left), Math.max(0, bottom - top)];
}

/**
 * The lights are found per pixel through a hashed grid: the world in cells
 * this many studs wide, each cell's lights listed under its hash. Two cells
 * that share a hash share a list, which only costs a light that is then too
 * far off to count.
 */
export const LIGHT_CELL = 16;
/**
 * Within this many studs of a SpotLight or SurfaceLight, a light grid sample
 * takes its light whichever way the light faces: at the light, its cone's
 * direction means nothing. Past it, the cone counts, as at a pixel; within
 * half a sample it did not, and the light reached what faced away from it.
 */
export const LIGHT_AT = 0.5;
/**
 * The hash table's side as WebGL2's texture holds it, and its hashes: a
 * place's lights reached about 200,000 cells, and at 65,536 hashes a pixel's
 * list held four lights of other cells for each six of its own (a place's
 * auditorium, 3 Dec 2026); at four times as many, one. 2 MB.
 */
export const LIGHT_TABLE_SIDE = 512;
export const LIGHT_TABLE = LIGHT_TABLE_SIDE * LIGHT_TABLE_SIDE;
/** At most this many lights are added at a pixel. */
export const LIGHT_MOST = 64;

/**
 * A fingerprint of numbers, FNV-1a over their float bits: to tell a place
 * sent again after an edit from one whose parts or lights moved, so an edit to
 * Lighting does not redraw the sky's maps or rebuild the lights' grid.
 */
export function fingerprint(...lists: (ArrayLike<number> | undefined)[]): number {
	let h = 0x811c9dc5;
	for (const list of lists) {
		if (!list) continue;
		const words =
			list instanceof Float32Array
				? new Uint32Array(list.buffer, list.byteOffset, list.length)
				: new Uint32Array(Float32Array.from(list).buffer);
		for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 0x01000193);
		h = Math.imul(h ^ words.length, 0x01000193);
	}
	return h >>> 0;
}

/**
 * A fingerprint of what a place's solid parts are and where: see fingerprint.
 * Not their ids: a group or a rename numbers parts anew and moves none.
 */
export function sceneFingerprint(scene: PlaceScene): number {
	let h = 0x811c9dc5;
	for (const kind of SCENE_KINDS) {
		const { data } = scene.kinds[kind];
		const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
		for (let i = 0; i < words.length; i++)
			if (i % SCENE_STRIDE !== 13) h = Math.imul(h ^ words[i], 0x01000193);
		h = Math.imul(h ^ words.length, 0x01000193);
	}
	return h >>> 0;
}

/** A cell's hash, as the shaders work it out: see LIGHT_CELL. */
export function lightHash(cx: number, cy: number, cz: number): number {
	return (
		((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) >>> 0) &
		(LIGHT_TABLE - 1)
	);
}

/**
 * Where a SurfaceLight can light, as the shaders light it: in front of its
 * face, within its Range of the face's nearest point. That lies in a box: the
 * face and its Range either side, its Range deep. Its middle, its three axes
 * (across, up, out) and how far it reaches along each; none for a face with
 * no frame.
 */
export function surfaceBox(
	l: readonly number[],
	o: number,
): { mid: number[]; axes: number[][]; half: number[] } | undefined {
	const range = l[o + 3];
	const out = [l[o + 8], l[o + 9], l[o + 10]];
	const u = [l[o + 12], l[o + 13], l[o + 14]];
	const v = [l[o + 16], l[o + 17], l[o + 18]];
	const lu = Math.hypot(u[0], u[1], u[2]);
	const lv = Math.hypot(v[0], v[1], v[2]);
	const lo = Math.hypot(out[0], out[1], out[2]);
	if (lu < 1e-6 || lv < 1e-6 || lo < 1e-6) return undefined;
	return {
		mid: [0, 1, 2].map((a) => l[o + a] + (out[a] / lo) * (range / 2)),
		axes: [u.map((x) => x / lu), v.map((x) => x / lv), out.map((x) => x / lo)],
		half: [lu + range, lv + range, range / 2],
	};
}

/** Floats a light takes in lightBounds' list. */
export const LIGHT_BOUNDS_STRIDE = 16;

/**
 * Where each light can light, to tell the parts it reaches: a SurfaceLight
 * with a frame, the box in front of its face (surfaceBox); any other, a
 * sphere round it of its Range (and a frameless face's half-sides). Each 4
 * studs to spare. Per light: its middle, then for a box its three half-widths
 * and three axes, for a sphere its radius; last, 1 for a box. A sphere round
 * a face's middle took in what lay behind the face and past its sides: a
 * place's 2048-stud baseplate with a SurfaceLight on it took in everything
 * 1,500 studs above it, so no part there was drawn without light code
 * (3 Dec 2026's A/Bs). Null with no lights.
 */
export function lightBounds(lights: readonly number[] | undefined): Float32Array | null {
	if (!lights || lights.length < LIGHT_STRIDE) return null;
	const n = Math.floor(lights.length / LIGHT_STRIDE);
	const out = new Float32Array(n * LIGHT_BOUNDS_STRIDE);
	for (let k = 0; k < n; k++) {
		const o = k * LIGHT_STRIDE;
		const b = k * LIGHT_BOUNDS_STRIDE;
		const box = lights[o + 7] === LIGHT_SURFACE ? surfaceBox(lights, o) : undefined;
		if (box) {
			out.set(box.mid, b);
			out.set(
				box.half.map((h) => h + 4),
				b + 3,
			);
			out.set([...box.axes[0], ...box.axes[1], ...box.axes[2]], b + 6);
			out[b + 15] = 1;
			continue;
		}
		const side = (s: number) => Math.hypot(lights[o + s], lights[o + s + 1], lights[o + s + 2]);
		out.set([lights[o], lights[o + 1], lights[o + 2], lights[o + 3] + side(12) + side(16) + 4], b);
	}
	return out;
}

/** How far light `k` of lightBounds' list reaches from its middle along world axis `w`. */
export function boundsExtent(bounds: Float32Array, k: number, w: number): number {
	const b = k * LIGHT_BOUNDS_STRIDE;
	if (bounds[b + 15] === 0) return bounds[b + 3];
	return (
		Math.abs(bounds[b + 6 + w]) * bounds[b + 3] +
		Math.abs(bounds[b + 9 + w]) * bounds[b + 4] +
		Math.abs(bounds[b + 12 + w]) * bounds[b + 5]
	);
}

/**
 * Whether light `k` of lightBounds' list can reach the box `min` to `max`,
 * its reach grown by `spread` studs: false only where it cannot. A box's
 * test is by the world's axes and the box's own; it can call a corner it
 * only nears reached, never one it reaches unreached.
 */
export function boundsReach(
	bounds: Float32Array,
	k: number,
	min: ArrayLike<number>,
	max: ArrayLike<number>,
	spread: number,
): boolean {
	const b = k * LIGHT_BOUNDS_STRIDE;
	if (bounds[b + 15] === 0) {
		const r = bounds[b + 3] + spread;
		let d = 0;
		for (let a = 0; a < 3; a++) {
			const v = bounds[b + a];
			const out = v < min[a] ? min[a] - v : v > max[a] ? v - max[a] : 0;
			d += out * out;
		}
		return d <= r * r;
	}
	// The part's box: its middle from the light's, and its half-widths.
	const dx = (min[0] + max[0]) / 2 - bounds[b];
	const dy = (min[1] + max[1]) / 2 - bounds[b + 1];
	const dz = (min[2] + max[2]) / 2 - bounds[b + 2];
	const ex = (max[0] - min[0]) / 2;
	const ey = (max[1] - min[1]) / 2;
	const ez = (max[2] - min[2]) / 2;
	// Each world axis in turn, with no list made: chunksLit runs this up to
	// LIT_TESTS_A_FRAME times a frame after the lights change.
	if (Math.abs(dx) > ex + boundsExtent(bounds, k, 0) + spread) return false;
	if (Math.abs(dy) > ey + boundsExtent(bounds, k, 1) + spread) return false;
	if (Math.abs(dz) > ez + boundsExtent(bounds, k, 2) + spread) return false;
	for (let i = 0; i < 3; i++) {
		const ax = b + 6 + i * 3;
		const along = dx * bounds[ax] + dy * bounds[ax + 1] + dz * bounds[ax + 2];
		const r =
			ex * Math.abs(bounds[ax]) + ey * Math.abs(bounds[ax + 1]) + ez * Math.abs(bounds[ax + 2]);
		if (Math.abs(along) > bounds[b + 3 + i] + r + spread) return false;
	}
	return true;
}

/**
 * Hands `each` the hash of every cell that `box` meets: the cells over the
 * box's own extent along each axis of the world, then those whose cube meets
 * it along each of the box's axes too. It can take a cell that only grazes a
 * corner; it never leaves out one the box reaches.
 */
export function listBox(
	box: { mid: number[]; axes: number[][]; half: number[] },
	each: (hash: number) => void,
): void {
	const { mid, axes, half } = box;
	const c = LIGHT_CELL / 2;
	// The box's reach along the world's axes, and each of its axes' reach over a cell.
	const world = [0, 1, 2].map((w) => axes.reduce((s, ax, k) => s + Math.abs(ax[w]) * half[k], 0));
	const cellReach = axes.map((ax) => c * (Math.abs(ax[0]) + Math.abs(ax[1]) + Math.abs(ax[2])));
	const lo = [0, 1, 2].map((w) => Math.floor((mid[w] - world[w]) / LIGHT_CELL));
	const hi = [0, 1, 2].map((w) => Math.floor((mid[w] + world[w]) / LIGHT_CELL));
	const [a0, a1, a2] = axes;
	const slack = 1 + 1e-9;
	for (let x = lo[0]; x <= hi[0]; x++) {
		const px = x * LIGHT_CELL + c - mid[0];
		const hx = Math.imul(x, 73856093);
		for (let y = lo[1]; y <= hi[1]; y++) {
			const py = y * LIGHT_CELL + c - mid[1];
			const hxy = hx ^ Math.imul(y, 19349663);
			for (let z = lo[2]; z <= hi[2]; z++) {
				const pz = z * LIGHT_CELL + c - mid[2];
				if (Math.abs(px * a0[0] + py * a0[1] + pz * a0[2]) > (half[0] + cellReach[0]) * slack)
					continue;
				if (Math.abs(px * a1[0] + py * a1[1] + pz * a1[2]) > (half[1] + cellReach[1]) * slack)
					continue;
				if (Math.abs(px * a2[0] + py * a2[1] + pz * a2[2]) > (half[2] + cellReach[2]) * slack)
					continue;
				each(((hxy ^ Math.imul(z, 83492791)) >>> 0) & (LIGHT_TABLE - 1));
			}
		}
	}
}

/**
 * Each hash's lights: `table` holds an offset into `index` and a count per
 * hash, `index` the lights' numbers. A light is listed in every cell its
 * Range reaches (a SurfaceLight's, in front of its face: see surfaceBox), once
 * a hash: a hash's lists in the order they were first reached, each list's
 * lights in their own order.
 *
 * A place's lights reach hundreds of thousands of cells, so this keeps to
 * typed arrays and plain numbers: every (hash, light) pair once, then sorted
 * into place by hash.
 */
export function lightGrid(lights: readonly number[] | undefined): {
	table: Uint32Array;
	index: Uint32Array;
} {
	const l = lights ?? [];
	const count = l.length / LIGHT_STRIDE;
	// The light last listed under each hash, to list each light once a hash.
	const last = new Int32Array(LIGHT_TABLE).fill(-1);
	const sizes = new Uint32Array(LIGHT_TABLE);
	// Hashes in the order they were first reached.
	const first: number[] = [];
	let pairs = new Uint32Array(1 << 16);
	let n = 0;
	const list = (h: number, i: number) => {
		if (last[h] === i) return;
		last[h] = i;
		if (sizes[h]++ === 0) first.push(h);
		if (n * 2 === pairs.length) {
			const more = new Uint32Array(pairs.length * 2);
			more.set(pairs);
			pairs = more;
		}
		pairs[n * 2] = h;
		pairs[n * 2 + 1] = i;
		n++;
	};
	for (let i = 0; i < count; i++) {
		const o = i * LIGHT_STRIDE;
		const cx = l[o];
		const cy = l[o + 1];
		const cz = l[o + 2];
		const box = l[o + 7] === LIGHT_SURFACE ? surfaceBox(l, o) : undefined;
		if (box) {
			listBox(box, (h) => list(h, i));
			continue;
		}
		// A SurfaceLight on a face with no frame: its Range from anywhere on the face.
		const face =
			l[o + 7] === LIGHT_SURFACE
				? Math.hypot(l[o + 12], l[o + 13], l[o + 14]) + Math.hypot(l[o + 16], l[o + 17], l[o + 18])
				: 0;
		const reach = l[o + 3] + face;
		// Squared distances settle all but a hair's breadth either side of the
		// reach, where Math.hypot -- the test itself -- decides.
		const inside = reach * reach * (1 - 1e-9);
		const outside = reach * reach * (1 + 1e-9);
		const x1 = Math.floor((cx + reach) / LIGHT_CELL);
		const y1 = Math.floor((cy + reach) / LIGHT_CELL);
		const z1 = Math.floor((cz + reach) / LIGHT_CELL);
		for (let x = Math.floor((cx - reach) / LIGHT_CELL); x <= x1; x++) {
			// The cell's nearest point to the light, against the reach.
			const dx = Math.min(Math.max(cx, x * LIGHT_CELL), (x + 1) * LIGHT_CELL) - cx;
			const hx = Math.imul(x, 73856093);
			for (let y = Math.floor((cy - reach) / LIGHT_CELL); y <= y1; y++) {
				const dy = Math.min(Math.max(cy, y * LIGHT_CELL), (y + 1) * LIGHT_CELL) - cy;
				const dxy = dx * dx + dy * dy;
				if (dxy >= outside) continue;
				const hxy = hx ^ Math.imul(y, 19349663);
				for (let z = Math.floor((cz - reach) / LIGHT_CELL); z <= z1; z++) {
					const dz = Math.min(Math.max(cz, z * LIGHT_CELL), (z + 1) * LIGHT_CELL) - cz;
					const d = dxy + dz * dz;
					if (d >= outside || (d > inside && Math.hypot(dx, dy, dz) > reach)) continue;
					// lightHash(x, y, z), its x and y parts kept from the loops above.
					list(((hxy ^ Math.imul(z, 83492791)) >>> 0) & (LIGHT_TABLE - 1), i);
				}
			}
		}
	}
	const table = new Uint32Array(LIGHT_TABLE * 2);
	let at = 0;
	for (const h of first) {
		table[h * 2] = at;
		table[h * 2 + 1] = sizes[h];
		at += sizes[h];
	}
	const index = new Uint32Array(Math.max(1, n));
	// Each hash's next free slot: pairs come in light order, so each list stays in it.
	const next = new Uint32Array(LIGHT_TABLE);
	for (const h of first) next[h] = table[h * 2];
	for (let p = 0; p < n; p++) index[next[pairs[p * 2]]++] = pairs[p * 2 + 1];
	return { table, index };
}

/**
 * The sun's shadow near the camera: maps of the place as the sun sees it, each
 * reaching this far from the camera, sharp close by and coarser further out.
 * Past the last, the whole-place map (skyBlock's) takes over.
 */
export const SUN_CASCADES = [64, 256, 1024];
/** Each cascade's side, in texels. */
export const CASCADE_MAP = 2048;
/**
 * Past the sharp cascades' reach, a soft one out to SOFT_REACH, at Levels 10
 * to 16 (ViewQuality.softReach): Studio's own soft shadows go on past its
 * shadow map's reach there, as at Level 9, and ours stopped dead, leaving
 * everything past the reach sunlit (Studio captures, 2 Dec 2026: soft from
 * 100 studs at Level 10, 250 at 13, 500 at 16; at Levels 9 and 10 still
 * seen at 500). Each level's own reach is quality.ts's, to where Studio's
 * shadows end (SHADOW_END), at Levels 10 to 18; this is a reach to test
 * with. Drawn as the stand-in below Level 10 is: a small map, its
 * edges blurred SOFT_WIDTH studs.
 */
export const SOFT_REACH = 512;
/** The soft cascade's map's side, in texels: the stand-in's (a corner of the sun maps' fourth layer). */
export const SOFT_MAP = 512;
/** The soft cascade's blur, in studs: the stand-in's blobWidth. */
export const SOFT_WIDTH = 3;
/** Where the soft cascade's matrix starts in the block; its reach, texel, blur and map share follow it. */
export const SOFT_AT = 16 * SUN_CASCADES.length + 8;
/**
 * Floats in the block the shaders read: a matrix a cascade, how far each
 * reaches, and a texel's width in each; then the soft cascade's matrix and
 * its reach, texel, blur and share of the layer (SOFT_AT); then the
 * shadows' fade (FADE_AT).
 */
export const CASCADE_BLOCK = SOFT_AT + 28;
/**
 * Where the shadows' fade is in the block: the distance from the camera it
 * starts at, and where the sun's shadows are gone (0, they go on). See
 * ViewQuality.shadowFade.
 */
export const FADE_AT = SOFT_AT + 24;

/**
 * With Sun through thin parts on (off at every level: a Studio artefact,
 * and about 1 ms on the A12X at Level 10), the soft cascade lets the sun
 * through a part thinner than this many studs along its rays, (1 - thickness / SOFT_LEAK) squared of it. Fitted to
 * Studio's screen captures at Level 10 (3 Dec 2026): 116 of 255 on the floor
 * under a slab 2 studs thick in its soft shadow (ours 115), against 78 where
 * the same slab's shadow is sharp (Level 21); under one 8 thick, 39 at both
 * (ours 37). As a lighting cell partly filled lets light through. The
 * thickness is the soft map's back faces' depth less its front's, drawn
 * beside it in its layer (Levels 10 to 16, whose maps are 1024 or more:
 * where a map set smaller has no room, none goes through).
 */
export const SOFT_LEAK = 3.5;

/**
 * What a quality level asks of the view: how far parts are drawn (null, all),
 * how far the sun's sharp shadows reach, and below Level 10 how wide the
 * blurred shadow standing in for Studio's voxel blobs is (null, ShadowSoftness's).
 */
export interface ViewQuality {
	distance: number | null;
	reach: number;
	blobWidth: number | null;
	/** The soft cascade's reach past `reach`, where the level has one: see SOFT_REACH. */
	softReach?: number | null;
	/**
	 * Studio's levels draw no sun shadow past a distance from the camera: the
	 * shadows fade out from the first of these, in studs, and past the second
	 * none is looked up, in the cascades or the place's one map. Null, they go on.
	 */
	shadowFade?: readonly [number, number] | null;
	/**
	 * Neon's glow found at half the view's size, where it is drawn at one
	 * sample a pixel: its blur is half size already, and only a sliver of
	 * Neon through a seam glows less.
	 */
	glowHalf: boolean;
	/**
	 * The view drawn at more pixels than the screen has points
	 * (GLOW_COARSE_RATIO or more, as at 150% or Native on a Retina screen):
	 * Neon's glow is found at half the view's size and blurred at a quarter
	 * and an eighth, so it costs what it does at 100%. Its spread follows the
	 * targets' size, so it looks the same, a little softer.
	 */
	glowCoarse?: boolean;
	/**
	 * The screen's own pixels down the view: the canvas's CSS height times
	 * devicePixelRatio, whatever the render scale or a fast move's drop.
	 * Neon's glow is as many of them wide (glowSpread), and a thin Neon part
	 * is measured in them (GLOW_THIN). Unset: the view's drawn height.
	 */
	screenHigh?: number;
	/**
	 * How finely an SSREffect, Roswaal's own, is drawn at this level; null or
	 * unset, not at all (see ssr.ts). WebGPU's alone.
	 */
	ssr?: SsrQuality | null;
	/** Whether a SketchbookEffect, Roswaal's own, is drawn at this level (see sketchbook.ts). WebGPU's alone. */
	sketchbook?: boolean;
	/** What a PainterlyEffect, Roswaal's own, may draw at this level on this device (painterly.ts's painterlyCaps); left out where it is not drawn. WebGPU's alone. */
	painterly?: { strokes: number; layers: number; samples: 1 | 4; scale: number };
	/** How terrain's grass is drawn at this level on this device (see grass.ts); null or unset, none. */
	grass?: GrassQuality | null;
	/** How a WeatherEffect, Roswaal's own, is drawn at this level on this device (see weather.ts); null or unset, not at all. */
	weather?: WeatherQuality | null;
	/** Whether terrain's textures are varied so their copies do not repeat in rows (see terrainUntile.ts). */
	terrainUntile?: boolean;
}
export const FULL_QUALITY: ViewQuality = {
	distance: null,
	reach: 1024,
	blobWidth: null,
	softReach: null,
	glowHalf: false,
};

/** Texture resolution's mip levels smaller than the textures' own: see ViewRenderer.setTextureDetail. */
export const TEXTURE_STEPS = { full: 0, half: 1, quarter: 2 } as const;

/**
 * A Neon part thin on the screen gives off less of its glow, and none at
 * all below GLOW_THIN[0] of the screen's own pixels across (ViewQuality's
 * screenHigh: at a lower render scale the glow's source has fewer), all of it
 * from GLOW_THIN[1]: eased between (smoothstep). Fitted to Studio's screen
 * captures of Neon bars 0.4 and 2 studs thick, 25 to 200 studs off, on a
 * black wall (3 Dec 2026): from about 6 pixels across their halos matched
 * Studio's within a tenth; at 3 pixels Studio's was about a fifteenth as
 * bright, and at 1.5 there was none, where ours kept a thin line's halo
 * however far it was.
 */
export const GLOW_THIN = [2.2, 7.2] as const;

/** Pixels a screen point from which the glow is sized to the screen: see ViewQuality.glowCoarse. */
export const GLOW_COARSE_RATIO = 1.25;

/**
 * Scene reflections: the place round the camera in a cube, PROBE_SIZE texels
 * a face, drawn again once the camera is PROBE_STEP studs from where it was
 * drawn, or the parts, the light or the switches change. Metal, Glass and
 * Reflectance read it where they would read the sky, as Studio's show the
 * place round them (fitted to captures of a Metal block on a lit floor).
 */
export const PROBE_SIZE = 128;
/** Its levels, each half the last, down to 4 texels; and the level a metal's blur reads. */
export const PROBE_LEVELS = 6;
export const PROBE_ROUGH = 4;
/**
 * The sphere round the camera a reflection is read from, in studs (or a
 * little past the part, for one further off): a block on a floor below the
 * camera reflects the floor beside it, as Studio's does.
 */
export const PROBE_RADIUS = 300;

/**
 * A metal's light: this share of its colour's diffuse light from the sun and
 * the ambient taken away, METAL_LAMP_CUT's of light objects' light, and what
 * it reflects added in its own colour, METAL_SEEN times its highlight's
 * strength. Fitted to Studio's captures of test parts (9 Dec 2026): Metal
 * and SmoothPlastic blocks of one Color side by side, outdoors, in closed
 * rooms under a PointLight and a SurfaceLight, and in a hangar lit by many
 * SurfaceLights. Against SmoothPlastic, Studio's sunlit tops, which reflect
 * the dark sky, were 0.26 to 0.31 (ours 0.30); its sides, which reflect the
 * lit floor, 0.36 to 0.81 (ours were 1.1 to 2.2); and in the hangar 0.06 to
 * 0.10 (ours were 0.35), where a metal is lit by its reflections and hardly
 * at all by the lights. Under one SurfaceLight close by, Studio's were
 * brighter than ours, before and after.
 *
 * Refitted to Studio's captures of test plates, same camera (17 Dec 2026),
 * every material sunlit from above and shaded at the side: the sun's light
 * and the ambient's are cut apart, METAL_DIFFUSE_CUT of the sun's and
 * METAL_FILL_CUT of the ambient's. Against Plastic, Studio's Metal was 0.29
 * on top and 0.69 at the side, ours 0.30 and 0.30 before. How much of its
 * light is a metal's is materials.ts's METAL_SHARE.
 *
 * A metal's sun highlight is METAL_SUN_SHINE times its `spec`, and
 * METAL_SUN_GLOSS times as tight as its `gloss`, fitted to Studio's captures
 * of wide plates of each metal under the sun, same camera, brightness against
 * the angle of the sun's half vector: Studio's Metal clipped to white within
 * 5 degrees of it and was back to its own colour by 20 (ours, 161 at its
 * middle before); DiamondPlate and Foil spread wider. Light objects'
 * highlights are as before (METAL_LIGHT_GLOSS, LIGHT_SHINE).
 */
export const METAL_DIFFUSE_CUT = 0.88;
export const METAL_FILL_CUT = 0.31;
export const METAL_LAMP_CUT = 0.9;
export const METAL_SUN_SHINE = 13;
export const METAL_SUN_GLOSS = 4.5;
/** A light object's highlight's gloss against a material's own: twice it, and a metal's sharper (see LIGHT_SHINE). */
export const LIGHT_GLOSS = 2;
export const METAL_LIGHT_GLOSS = 6;
export const METAL_SEEN = 0.75;
export const PROBE_STEP = 8;

/**
 * Reflectance as each material shows it (see materials.ts's
 * reflectanceShown), fitted to Studio's captures of test plates, same camera
 * (17 Dec 2026), Level 21, seen from three heights:
 * - Glass reflects GLASS_MIRROR[0] of what it faces square on, rising by
 *   GLASS_MIRROR[1] times how far it is turned from the eye to the power
 *   GLASS_MIRROR[2], and Reflectance mixes in the rest: Studio's reflected
 *   about 0.08 square on and 0.5 at 76 degrees (ours 0.2 and 0.42 before).
 * - A metal mixes in none of what it reflects, and its sun highlight is
 *   the same at any Reflectance: Studio's plates along a row, each further
 *   from the highlight, had looked dimmed by it; wide plates of each metal
 *   showed the angle did it (17 Dec 2026).
 * - A see-through Plastic or SmoothPlastic is more see-through the more it
 *   reflects: its opacity times 1 - REFLECT_THROUGH × its Transparency ×
 *   its Reflectance, taken up to REFLECT_THROUGH_MOST. At Transparency 0.5
 *   and Reflectance 0.75, Studio's let through 0.59 of what was behind it,
 *   where ours let through 0.5.
 * - See-through Glass shows less of both: see GLASS_TINT.
 */
export const GLASS_MIRROR = [0.07, 0.93, 2.5] as const;
export const REFLECT_THROUGH = 0.6;
export const REFLECT_THROUGH_MOST = 0.8;

/**
 * See-through Glass, fitted to Studio's captures of a chart: five colours at
 * seventeen Transparencies over a white strip and a black one, three of them
 * again at Reflectance 0.6, and a ball at three (27 Dec 2026). All in light,
 * before the display curve:
 * - What is behind it is multiplied by its Color, as the Color is stored, to
 *   the power GLASS_TINT: whole at a Transparency of 0.5 and less, and less in
 *   a straight line from there to 1 (glassTint).
 * - From 0.5 down it covers what is behind it too, in a straight line to the
 *   whole of it at 0 (glassBody). Its own light shows by that to the power
 *   GLASS_LIT, and what its Reflectance mirrors by that alone, so at 0.5 and
 *   more it shows neither.
 * - It mirrors nothing square on, and toward its edge GLASS_MIRROR's rise by
 *   the square of its opacity.
 * - The sun's highlight shows whole at any Transparency: GLASS_SHINE's first
 *   times the sun's light, over (1 + s / its second) squared, s the square of
 *   the sine of the angle between the face and halfway from the sun to the eye.
 *
 * Worked out from the charts' own colours, that comes within about 2 levels of
 * them on average and 11 at worst. The frame is blended on the display scale,
 * though, where how far a tint takes a pixel hangs on how bright it is, and
 * what is behind is not known: the tint and the cover are the line between
 * what shows over something GLASS_BEHIND[0] bright and GLASS_BEHIND[1] (0.16
 * and 0.84 on the display), within 4 levels on average and 23 at worst.
 */
export const GLASS_TINT = 1.15;
export const GLASS_LIT = 2.4;
export const GLASS_SHINE = [10, 0.002] as const;
export const GLASS_BEHIND = [0.06, 1.2] as const;
/** GLASS_BEHIND on the display. */
export const GLASS_BEHIND_SHOWN = GLASS_BEHIND.map(shownLight);

/** What a see-through Glass part multiplies one channel of the light behind it by: `colour` its own there, as stored, 0 to 1. */
export function glassTint(colour: number, transparency: number): number {
	const opacity = Math.max(0, Math.min(1, 1 - transparency));
	return 1 - (1 - colour ** GLASS_TINT) * Math.min(1, 2 * opacity);
}

/**
 * What shows of something `behind` (0 to 1 a channel, as the display shows
 * it) through a see-through Glass part whose own light, as premultiplied, is
 * `light`: the shaders' glassTint and glassOver in one, for tests. `left`:
 * what the haze leaves at the Glass.
 */
export function glassShown(
	behind: readonly number[],
	light: readonly number[],
	colour: readonly number[],
	transparency: number,
	left = 1,
): number[] {
	const [low, high] = GLASS_BEHIND_SHOWN;
	const lets = colour.map((c) => glassTint(c, transparency));
	const keep = lets.map((v) => v * (1 - glassBody(transparency)) * left);
	const dark = keep.map((v, i) => shownLight(light[i] + v * GLASS_BEHIND[0]));
	const bright = keep.map((v, i) => shownLight(light[i] + v * GLASS_BEHIND[1]));
	const start = dark.map((v, i) => Math.max(0, v - ((bright[i] - v) * low) / (high - low)));
	const slope = bright.map((v, i) => (v - start[i]) / high);
	const tint = lets.map((v) => shownLight(v * GLASS_BEHIND[1]) / high);
	const mean = slope.reduce((sum, v, i) => sum + v / Math.max(tint[i], 1e-3), 0) / 3;
	const through = Math.max(0, Math.min(1, mean));
	return behind.map((v, i) => {
		const own = Math.max(0, start[i] + (slope[i] - tint[i] * through) * 0.5);
		return Math.min(1, own + tint[i] * through * v);
	});
}

/**
 * How much of the glow of what is behind it a see-through Glass part leaves:
 * what it does not cover (glassBody) to this power. In Studio's captures
 * (27 Dec 2026) a Neon part glowed as much through Glass at a Transparency of
 * 0.5 as beside it, tinted no less, and not at all through Glass at 0.2.
 */
export const GLASS_GLOW = 4;

/** How much of what is behind a see-through Glass part it covers. */
export function glassBody(transparency: number): number {
	return Math.max(0, Math.min(1, 1 - 2 * transparency));
}

/**
 * How many of the render's pixels across each pixel of the half-size pass
 * (light objects and the sky) stands for. Half is two; but where the render
 * has more pixels than the screen has points (`renderWidth` over
 * `pointsWidth`, as at 150%), no more than a point's worth, so the light is
 * never worked out at fewer pixels than the screen shows: half of 150%
 * softened surfaces on an iPad (canary.86). Quarter is four, as chosen.
 */
export function halfPassStep(share: number, renderWidth: number, pointsWidth: number): number {
	if (share !== 2) return share;
	const perPoint = pointsWidth > 0 ? renderWidth / pointsWidth : 1;
	return perPoint > 1 ? Math.min(2, perPoint) : 2;
}

/** How often the GPU's passes are timed: see RenderView.setTimers. */
export type TimerMode = "every" | "sampled" | "off";
/** Sampled timers time one frame in this many. */
export const TIMER_SAMPLE = 4;

/** Cells a side of each of the light grid's cascades. */
export const LIGHT_GRID_CELLS = 32;
/**
 * The light grid's cascades at most, each cell twice the last's: the
 * shaders' and textures' room. How many a grid has, lightGridCascades.
 */
export const LIGHT_GRID_CASCADES = 5;
/** The largest cell a cascade is added for past the first three: see lightGridCascades. */
export const LIGHT_GRID_COARSEST = 64;

/**
 * The cascades a grid of `cell`-stud cells has: three, and more while their
 * cells are LIGHT_GRID_COARSEST studs or less. Past the coarsest each pixel
 * works out every light itself, which at a tablet's Native was most of the
 * light objects' cost (A/Bs of 3 Dec 2026: 4-stud cells to 8, reaching twice
 * as far, 2.3 ms less GPU; to 16, 3.7 ms). 4-stud cells reach as 16's did,
 * about 1,024 studs each way; 8's as far.
 */
export function lightGridCascades(cell: number, far = true): number {
	if (!far) return 3;
	let k = 1;
	while (k < LIGHT_GRID_CASCADES && cell * 2 ** k <= LIGHT_GRID_COARSEST) k++;
	return Math.max(3, k);
}

/**
 * Automatic's grid on a touch screen, whatever the place's style: 4-stud
 * cells, Soft's own. 8 from 25 Nov 2026, when a tablet at Native could not
 * keep 60 Hz at 4; since Ambient lighting's Grid an iPad Mini (A15) holds 60
 * at 4 (26 Nov 2026), and 8-stud cells spread a SpotLight's or SurfaceLight's
 * light twice as far past its cone.
 */
export const TOUCH_LIGHT_CELL = 4;

/**
 * The Light object grid setting's finest cell, in studs; null, off;
 * "auto", as the place's LightingStyle says (see autoLightGrid); on a touch
 * screen, Automatic is TOUCH_LIGHT_CELL. From Level 23 (REALTIME_LIGHTS)
 * Automatic is off: every pixel lit by each light, on any screen.
 */
export function lightGridCell(
	setting: string | undefined,
	touch = false,
	level = STUDIO_TOP,
): number | null | "auto" {
	if (setting === "4" || setting === "8" || setting === "16" || setting === "32")
		return Number(setting);
	if (setting === "off") return null;
	if (level >= REALTIME_LIGHTS) return null;
	return touch ? TOUCH_LIGHT_CELL : "auto";
}

/**
 * Ambient lighting as set: Grid reads the lighting cells and, past them, the
 * sky's maps a tap each (FEATURE_BIT.skyGrid); Realtime the maps in full.
 * Automatic is Grid on a touch screen: with the maps' taps, an iPad Mini's
 * frames at Native were about ten milliseconds longer than with Ambient
 * lighting off (26 Nov 2026).
 */
export function ambientGrid(
	setting: string | undefined,
	touch = false,
	level = STUDIO_TOP,
): boolean {
	if (setting === "grid") return true;
	if (setting === "realtime") return false;
	// From Level 24 (REALTIME_AMBIENT), Realtime on any screen.
	return touch && level < REALTIME_AMBIENT;
}

/**
 * Sky light reach's Automatic, in studs, on every screen: Studio's own
 * reach, about 512 by the author's comparison. Shorter compromised the
 * shading a builder relies on (a hallway seen down its length, 6 Dec 2026);
 * Unlimited on a desktop drew what Studio does not (the author, 7 Dec 2026).
 */
export const SKY_LIGHT_REACH_AUTO = 512;
/** Past the reach, the sky's shade eases to none over this much more: a band, not a ring. */
export const SKY_LIGHT_REACH_FADE = 1.25;

/**
 * Sky light reach as set, in studs from the eye; 0, unlimited. Within it
 * each pixel looks up how much of the sky it sees; past it, open sky. On an
 * A12X iPad at Level 21 outdoors those lookups took 11 to 16 ms of the place
 * pass's 25 (Dec 2026), and Studio's screen captures of exteriors look the
 * same without the sky's shade: it shows under roofs and in rooms. Automatic
 * is SKY_LIGHT_REACH_AUTO on any screen, and unlimited, as Ambient
 * lighting's Realtime, from Level 24 (REALTIME_AMBIENT), past Studio's.
 * 192 is the near lighting cells' own reach (SKY_NEAR).
 */
export function skyLightReach(setting: string | undefined, level = STUDIO_TOP): number {
	if (setting === "128" || setting === "192" || setting === "256" || setting === "512")
		return Number(setting);
	if (setting === "unlimited") return 0;
	return level < REALTIME_AMBIENT ? SKY_LIGHT_REACH_AUTO : 0;
}

/**
 * The sky's shade eased off past the reach, as WGSL: 0 within `reach`
 * studs, 1 (open sky) from SKY_LIGHT_REACH_FADE times it, smooth between.
 * Its own function so the band can be tested on its own.
 */
export const SKY_REACH_WGSL = /* wgsl */ `
fn skyReachOpen(d: f32, reach: f32) -> f32 {
	return smoothstep(reach, reach * ${SKY_LIGHT_REACH_FADE}, d);
}
`;

/** What a view has drawn again since it began: see WebGpuView's redrawn. */
export interface Redrawn {
	probeFaces: number;
	nearMaps: number;
	farMaps?: number;
	/** The glow's source drawn: see WebGpuView's `held`. */
	glowSources?: number;
	/** Frames that took the place as held, effects alone drawn over it: see WebGpuView.heldPlace. */
	placesHeld?: number;
	/** Frames that drew beams and particles at half size: see Particle resolution. */
	particlesHalf?: number;
	/** Frames that blurred the place for a DepthOfFieldEffect: see WebGpuView.blurByDepth. */
	depthOfField?: number;
	/** Frames kept for an SSREffect's reflections to read: see WebGpuView.keepSeen. */
	ssrKept?: number;
	/** Of those, the frames whose blur was gathered, too wide for the half or quarter-size frame: see dofBlock. */
	depthOfFieldGathered?: number;
	sunMaps: number;
	lightGrid?: number;
	skyCells?: number;
	coarseCells?: number;
}

/** What changed between two counts, the counts that moved alone. */
export function redrawnSince(was: Redrawn, now: Redrawn): Record<string, number> {
	const out: Record<string, number> = {};
	for (const [k, v] of Object.entries(now)) {
		const d = (v ?? 0) - ((was as unknown as Record<string, number | undefined>)[k] ?? 0);
		if (d > 0) out[k] = d;
	}
	return out;
}

/** Soft's cells: as Studio's own Soft lights in, 4 studs a side (25 Nov 2026 captures). */
export const SOFT_LIGHT_CELL = 4;

/** Automatic's grid: Soft's cells where the place is Soft; Realistic, every pixel's own. */
export function autoLightGrid(setting: number | null | "auto", soft: boolean): number | null {
	if (setting !== "auto") return setting;
	return soft ? SOFT_LIGHT_CELL : null;
}

/** Cells a cascade lets the eye go from its middle, across, before it moves: a small step fills nothing. */
export const LIGHT_GRID_SLACK = 2;

/** Cells of a light grid cascade to fill: the lowest, in whole cells of the world, and how many along x, y and z. */
export interface LightGridRegion {
	min: number[];
	count: number[];
}

/**
 * Where a light grid cascade of `size`-stud cells stands for an eye at
 * `eye`, as its lowest cell in whole cells of the world, and the cells to
 * fill to get there from `was`. The grid wraps round along all three axes,
 * each cell kept where its place in the world falls (across by the grid
 * sampler, which repeats; up and down by gridLight, which blends its two
 * layers itself), so a step fills only the cells it newly takes in. A first
 * fill, or a jump past it, fills it all.
 */
export function lightGridMove(
	eye: readonly number[],
	size: number,
	was: readonly number[] | null,
): { origin: number[]; fill: LightGridRegion[] } {
	const n = LIGHT_GRID_CELLS;
	const want = eye.map((e) => Math.floor(e / size) - n / 2);
	const all = (origin: number[]) => ({ origin, fill: [{ min: [...origin], count: [n, n, n] }] });
	if (!was) return all(want);
	const at = [...was];
	for (const a of [0, 1, 2]) if (Math.abs(want[a] - was[a]) > LIGHT_GRID_SLACK) at[a] = want[a];
	const step = at.map((c, a) => c - was[a]);
	if (step.every((d) => d === 0)) return { origin: [...was], fill: [] };
	if (step.some((d) => Math.abs(d) >= n)) return all(at);
	// A slab a side for each axis it moved along; where two meet, their
	// corner is filled twice, which costs little and is the same light.
	const fill: LightGridRegion[] = [];
	for (const a of [0, 1, 2]) {
		if (step[a] === 0) continue;
		const min = [...at];
		const count = [n, n, n];
		min[a] = step[a] > 0 ? was[a] + n : at[a];
		count[a] = Math.abs(step[a]);
		fill.push({ min, count });
	}
	return { origin: at, fill };
}

/**
 * Cells of the light grid filled in a frame as the eye moves on: a step's
 * slabs past it are filled over the frames after (GridFillPlan), so a tablet
 * does not lose a frame each time the camera crosses a cell. Two thirds of
 * the usual slab, three cells thick.
 */
export const GRID_FILL_BUDGET = 2048;

/**
 * Cells of a whole cascade filled again in a frame: when the eye jumps past
 * it (the cascade hidden meanwhile, the next coarser read in its place), or
 * when the parts changed (the cascade read as it was meanwhile, as it has
 * not moved). A quarter of a cascade: four frames each, not one frame of
 * 32,768 cells (1.1.0-canary.146).
 */
export const GRID_WHOLE_BUDGET = 8192;

/**
 * Where a hidden or unfilled cascade is said to stand: so far off that no
 * pixel is inside it, so the shaders read past it as they do past its edge.
 */
export const GRID_HIDDEN_AT = 1e9;

/**
 * Cells' cost filled a frame after a jump where the grid pops in (see
 * LightGridPop): twice GRID_WHOLE_BUDGET. On an A12X iPad the fill stage was
 * about 0.27 ms a frame at its busiest refill (60-77k cells a second, 5 Dec
 * 2026), where the place pass took 10-20 ms more for the seconds it ran:
 * twice that buys the lights back in half the time.
 */
export const GRID_POP_BUDGET = GRID_WHOLE_BUDGET * 2;

/** Seconds a cell newly filled after a jump takes to ease its light in, not snap. */
export const GRID_FADE = 0.25;

/**
 * A region cut into bricks of at most `most` cells, its longest side halved
 * in turn: near cubes, which can be told apart by where they are (see
 * lightGridRank), where splitRegion's slabs each cross the whole cascade.
 */
export function brickRegion(region: LightGridRegion, most: number): LightGridRegion[] {
	const { min, count } = region;
	const axis = count.indexOf(Math.max(...count));
	if (count.reduce((n, c) => n * c, 1) <= most || count[axis] <= 1) return [region];
	const half = Math.ceil(count[axis] / 2);
	const low = { min: [...min], count: [...count] };
	low.count[axis] = half;
	const high = { min: [...min], count: [...count] };
	high.min[axis] = min[axis] + half;
	high.count[axis] = count[axis] - half;
	return [...brickRegion(low, most), ...brickRegion(high, most)];
}

/** A region cut across its longest side into pieces of at most `most` cells. */
export function splitRegion(region: LightGridRegion, most: number): LightGridRegion[] {
	const { min, count } = region;
	const axis = count.indexOf(Math.max(...count));
	const across = count.reduce((n, c) => n * c, 1) / count[axis];
	// A layer more than `most`, as a coarse cascade's costlier cells make it:
	// each layer cut again, down to rows and cells.
	const layers = Math.max(1, Math.floor(most / across));
	const out: LightGridRegion[] = [];
	for (let at = 0; at < count[axis]; at += layers) {
		const piece = { min: [...min], count: [...count] };
		piece.min[axis] = min[axis] + at;
		piece.count[axis] = Math.min(layers, count[axis] - at);
		if (across > most && across > 1) out.push(...splitRegion(piece, most));
		else out.push(piece);
	}
	return out;
}

/**
 * The light grid's steps as the eye moves, filled a budget at a time: each
 * cascade goes on being read where it was until the cells it newly takes in
 * are all filled, then moves. Meanwhile a pixel past it reads the coarser
 * cascade, which is right; only the cells it gives up, at its far side
 * (behind the camera as it goes on), are filled over before it lets go.
 */
export class GridFillPlan {
	private pending: ({
		origin: number[];
		jobs: LightGridRegion[];
		whole: boolean;
		weight: number;
		fresh: boolean;
	} | null)[] = [];

	/** Nothing pending: the grid is filled again whole. */
	reset(): void {
		this.pending = [];
	}

	/** Forget cascade `k`'s step: it is filled whole instead. */
	drop(k: number): void {
		this.pending[k] = null;
	}

	/** Whether cascade `k` is part way through a step. */
	busy(k: number): boolean {
		return !!this.pending[k];
	}

	/** Where cascade `k` is moving to, while it is: for what the fill reads round it. */
	target(k: number): number[] | null {
		return this.pending[k]?.origin ?? null;
	}

	/**
	 * Cascade `k` steps to `origin`, these regions to fill first; `whole`, a
	 * whole cascade's, filled at GRID_WHOLE_BUDGET a frame, not a step's.
	 * `weight`, what a cell costs against the budgets: its samples
	 * (lightGridCost). `fresh`: the cascade was cleared and is read as it
	 * fills (LightGridPop), cut into bricks to be taken in rank (takeAt).
	 */
	start(
		k: number,
		origin: number[],
		regions: readonly LightGridRegion[],
		whole = false,
		weight = 1,
		fresh = false,
	): void {
		const most = Math.max(1, Math.floor(GRID_FILL_BUDGET / weight));
		this.pending[k] = {
			origin,
			jobs: regions.flatMap((r) => (fresh ? brickRegion(r, most) : splitRegion(r, most))),
			whole,
			weight,
			fresh,
		};
	}

	/** Whether cascade `k` is part way through a whole cascade's fill. */
	whole(k: number): boolean {
		return this.pending[k]?.whole === true;
	}

	/** Whether cascade `k` is part way through a fresh fill: cleared, read as it fills. */
	fresh(k: number): boolean {
		return this.pending[k]?.fresh === true;
	}

	/** Cascade `k`'s pieces still to fill and what a cell of them costs; null with none pending. */
	left(k: number): { jobs: readonly LightGridRegion[]; weight: number } | null {
		const step = this.pending[k];
		return step ? { jobs: step.jobs, weight: step.weight } : null;
	}

	/** Cascade `k`'s pieces at these places in `left(k).jobs`, taken, as `take` takes them. */
	takeAt(
		k: number,
		at: readonly number[],
	): { jobs: LightGridRegion[]; cells: number; cost: number; done: number[] | null } {
		const step = this.pending[k];
		if (!step) return { jobs: [], cells: 0, cost: 0, done: null };
		const chosen = new Set(at);
		const jobs = step.jobs.filter((_, i) => chosen.has(i));
		step.jobs = step.jobs.filter((_, i) => !chosen.has(i));
		const cells = jobs.reduce((n, r) => n + r.count.reduce((m, c) => m * c, 1), 0);
		const cost = cells * step.weight;
		if (step.jobs.length > 0) return { jobs, cells, cost, done: null };
		this.pending[k] = null;
		return { jobs, cells, cost, done: step.origin };
	}

	/**
	 * Cascade `k`'s step's cells costing up to `budget` (cells times their
	 * weight), and where it stands once none are left (null while some are).
	 */
	take(
		k: number,
		budget: number,
	): { jobs: LightGridRegion[]; cells: number; cost: number; done: number[] | null } {
		const step = this.pending[k];
		if (!step) return { jobs: [], cells: 0, cost: 0, done: null };
		const jobs: LightGridRegion[] = [];
		let cells = 0;
		while (step.jobs.length > 0) {
			const size = step.jobs[0].count.reduce((n, c) => n * c, 1);
			if ((cells + size) * step.weight > budget) break;
			cells += size;
			jobs.push(step.jobs.shift() as LightGridRegion);
		}
		const cost = cells * step.weight;
		if (step.jobs.length > 0) return { jobs, cells, cost, done: null };
		this.pending[k] = null;
		return { jobs, cells, cost, done: step.origin };
	}
}

/**
 * What a light grid cell of `size` studs costs to fill, against the fill's
 * budgets: its samples (lightGridSamples, a side, cubed). A 32-stud cell
 * takes 8, a 64-stud one 64.
 */
export function lightGridCost(size: number): number {
	return lightGridSamples(size) ** 3;
}

/** Where each of a view's cascades stands, and what is to be filled: see planLightGrid. */
export interface LightGridState {
	/** Each cascade's lowest cell, in whole cells; null or unset, not filled (or not one of the grid's). */
	origins: (number[] | null)[];
	/** Cascades filled again whole after a jump, not read until they are. */
	hidden: boolean[];
	/** Cascades to fill again where they stand, the parts having changed. */
	refill: boolean[];
	plan: GridFillPlan;
}

/**
 * This frame's light grid fill, WebGpuView's and WebGl2View's alike: every
 * cascade whole when the lights changed (`stale`); otherwise the cells a
 * cascade newly takes in as the eye moves (lightGridMove), a whole cascade
 * when the eye jumps past it, and what changed lights (`dirty`) reach.
 * Each a budget a frame, the finest cascade's first, a cell costing its
 * samples (lightGridCost). The first three are filled whole at once, as
 * they were; a costlier cascade is read only once filled, a budget a frame,
 * the light past the finer ones worked out at each pixel meanwhile. `more`:
 * some is left for the frames after.
 *
 * With `pop` (WebGpuView's), a cascade the eye jumps past, or a costly one
 * filled for the first time, is not hidden: it moves at once, is cleared
 * (`clears`), and is read as it fills, its unfilled cells giving no light
 * and its new ones easing in (GRID_FADE). Its pieces are bricks, every such
 * cascade's taken together in `pop.rank`'s order, GRID_POP_BUDGET a frame;
 * their jobs are marked `fresh`.
 */
export function planLightGrid(
	s: LightGridState,
	eye: readonly number[],
	cell: number,
	stale: boolean,
	wholeAllowed: boolean,
	dirty: readonly StudBox[],
	far = true,
	pop?: LightGridPop,
): {
	jobs: { k: number; region: LightGridRegion; fresh?: boolean }[];
	clears: number[];
	whole: boolean;
	more: boolean;
} {
	if (stale) s.plan.reset();
	const jobs: { k: number; region: LightGridRegion; fresh?: boolean }[] = [];
	const clears: number[] = [];
	const fresh: number[] = [];
	let whole = false;
	let more = false;
	let budget = GRID_FILL_BUDGET;
	let wholeBudget = GRID_WHOLE_BUDGET;
	const n = LIGHT_GRID_CELLS;
	const count = lightGridCascades(cell, far);
	const jumped = (fill: readonly LightGridRegion[]) =>
		fill.length > 0 && fill[0].count.every((c) => c === n);
	const wholeBelow = (k: number) => {
		for (let j = 0; j < k; j++) if (s.plan.whole(j)) return true;
		return false;
	};
	for (let k = 0; k < LIGHT_GRID_CASCADES; k++) {
		// Not one of this grid's: never read.
		if (k >= count) {
			s.origins[k] = null;
			s.hidden[k] = false;
			s.plan.drop(k);
			continue;
		}
		const size = cell * 2 ** k;
		const weight = lightGridCost(size);
		// Not filled yet, nor being filled: filled whole, its step forgotten.
		if (!s.origins[k] && !s.plan.whole(k)) {
			s.plan.drop(k);
			s.hidden[k] = false;
		}
		const was = stale ? null : (s.origins[k] ?? null);
		// Popping in, the eye jumped past where a fill under way is taking the
		// cascade (a jump's, a step's, the parts' refill): started again where
		// the eye now is. Left to finish, a 64-stud cascade's step (32 frames)
		// kept it where it was, and the parts round the eye off the grid.
		const going = s.plan.target(k) ?? was;
		if (pop && was && going && s.plan.busy(k) && jumped(lightGridMove(eye, size, going).fill))
			s.plan.drop(k);
		// The parts changed: filled again where it stands, read as it was meanwhile.
		if (was && s.refill[k] && !s.plan.busy(k)) {
			s.refill[k] = false;
			s.plan.start(k, was, [{ min: [...was], count: [n, n, n] }], true, weight);
		}
		if (!s.plan.busy(k)) {
			const move = lightGridMove(eye, size, was);
			if (move.fill.length === 0) continue;
			if (pop && (was ? jumped(move.fill) : k > 0 && weight > 1)) {
				// Moved now, cleared, and read as its cells are filled: no light
				// where they are not yet, not every light worked out at each pixel
				// (5 Dec 2026: on an A12X that loop held the place pass at 22-35 ms
				// for five seconds after a jump, against 11-13 ms there at rest).
				s.origins[k] = move.origin;
				s.hidden[k] = false;
				s.refill[k] = false;
				clears.push(k);
				s.plan.start(k, move.origin, move.fill, true, weight, true);
			} else if (!was) {
				s.refill[k] = false;
				s.hidden[k] = false;
				if (k === 0 || weight === 1) {
					// First filled, or the lights changed: whole, now.
					s.origins[k] = move.origin;
					for (const region of move.fill) jobs.push({ k, region });
					continue;
				}
				// A costly cascade: not read until filled, a budget a frame; at
				// once, 64-stud cells' would be two million samples in a frame.
				s.origins[k] = null;
				s.plan.start(k, move.origin, move.fill, true, weight);
			} else {
				const all = move.fill[0].count.every((c) => c === n);
				if (all) {
					// A jump past it: the finer cascades' first, so the others are
					// read meanwhile where they stood, their cells still right there.
					if (wholeBelow(k)) {
						more = true;
						continue;
					}
					// Hidden, the next coarser read in its place, while it is filled
					// where it now stands, a budget a frame.
					s.hidden[k] = true;
					s.refill[k] = false;
				}
				// A step: the cells it takes in over this frame and the next few, the
				// cascade read where it was until they are all filled.
				s.plan.start(k, move.origin, move.fill, all, weight);
			}
		}
		const isWhole = s.plan.whole(k);
		// A whole cascade's cells not in a frame with other whole-place work
		// (see the frame's catching up): the frames after.
		if (isWhole && !wholeAllowed) {
			more = true;
			continue;
		}
		// Popping in: taken with the other cascades', in rank, below.
		if (s.plan.fresh(k)) {
			fresh.push(k);
			continue;
		}
		const part = s.plan.take(k, isWhole ? wholeBudget : budget);
		if (isWhole) {
			wholeBudget -= part.cost;
			if (part.cells > 0) whole = true;
		} else budget -= part.cost;
		for (const region of part.jobs) jobs.push({ k, region });
		if (part.done) {
			s.origins[k] = part.done;
			s.hidden[k] = false;
		} else more = true;
	}
	if (fresh.length > 0) {
		// Every popping cascade's bricks in one order, the view's first, so
		// what is looked at fills first whichever cascade holds it.
		const ranked: { k: number; i: number; cost: number; rank: number }[] = [];
		for (const k of fresh) {
			const left = s.plan.left(k);
			if (!left) continue;
			left.jobs.forEach((region, i) =>
				ranked.push({
					k,
					i,
					cost: region.count.reduce((m, c) => m * c, 1) * left.weight,
					rank: pop?.rank ? pop.rank(k, region) : k * 1e7 + i,
				}),
			);
		}
		ranked.sort((a, b) => a.rank - b.rank);
		let popBudget = GRID_POP_BUDGET;
		const chosen = new Map<number, number[]>();
		for (const piece of ranked) {
			if (piece.cost > popBudget) continue;
			popBudget -= piece.cost;
			const list = chosen.get(piece.k) ?? [];
			list.push(piece.i);
			chosen.set(piece.k, list);
			if (popBudget <= 0) break;
		}
		for (const k of fresh) {
			const part = s.plan.takeAt(k, chosen.get(k) ?? []);
			if (part.cells > 0) whole = true;
			for (const region of part.jobs) jobs.push({ k, region, fresh: true });
			if (part.done) s.origins[k] = part.done;
			else more = true;
		}
	}
	// What changed lights reach, in the cascades as they now stand.
	for (const box of stale ? [] : dirty)
		for (let k = 0; k < count; k++) {
			const size = cell * 2 ** k;
			// Hidden, or not yet filled, while it fills: filled again whole after.
			// A popping cascade's cells filled now would be filled again by its
			// bricks, their light eased in once more.
			if (s.hidden[k] || !s.origins[k] || s.plan.fresh(k)) {
				if (s.plan.whole(k)) s.refill[k] = true;
				continue;
			}
			const region = lightGridDirty(s.origins[k] as number[], size, box);
			if (!region) continue;
			// More than a whole fill's frame in a costly cascade: the whole
			// cascade again, a budget a frame, read as it was meanwhile.
			const cost = region.count.reduce((a, c) => a * c, 1) * lightGridCost(size);
			if (cost > GRID_WHOLE_BUDGET && lightGridCost(size) > 1) {
				s.refill[k] = true;
				more = true;
				continue;
			}
			jobs.push({ k, region });
		}
	return { jobs, clears, whole, more };
}

/** planLightGrid's pop-in: see there. */
export interface LightGridPop {
	/** A brick of cascade `k`'s rank: lower filled first (lightGridRank). */
	rank?: (k: number, region: LightGridRegion) => number;
}

/** What puts a brick behind every one that is not so: see lightGridRank. */
const RANK_STEP = 1e7;

/**
 * The order a popping cascade's bricks fill in: those in or near the view
 * first (`inView`, the brick grown by its own longest side, so one just off
 * the screen's edge counts), each group nearest the eye first; and last
 * those wholly inside the next finer cascade past where it eases into this
 * one, which only show once its cells are filled and faded in.
 */
export function lightGridRank(
	s: LightGridState,
	eye: readonly number[],
	cell: number,
	inView?: (min: readonly number[], max: readonly number[]) => boolean,
): (k: number, region: LightGridRegion) => number {
	const n = LIGHT_GRID_CELLS;
	return (k, region) => {
		const size = cell * 2 ** k;
		const min = region.min.map((c) => c * size);
		const max = region.min.map((c, a) => (c + region.count[a]) * size);
		let d2 = 0;
		for (let a = 0; a < 3; a++) {
			const gap = Math.max(min[a] - eye[a], eye[a] - max[a], 0);
			d2 += gap * gap;
		}
		const dist = Math.sqrt(d2);
		// The finer cascade eases into this one over two of its cells past the
		// one it is read in from; a cell of this one more for the blend.
		const finer = k > 0 ? s.origins[k - 1] : null;
		const fine = size / 2;
		const inset = fine * 3 + size;
		const covered =
			!!finer &&
			[0, 1, 2].every(
				(a) => min[a] >= finer[a] * fine + inset && max[a] <= (finer[a] + n) * fine - inset,
			);
		const grow = Math.max(...region.count) * size;
		const seen =
			!inView ||
			dist === 0 ||
			inView(
				min.map((v) => v - grow),
				max.map((v) => v + grow),
			);
		return (covered ? RANK_STEP * 2 : 0) + (seen ? 0 : RANK_STEP) + dist;
	};
}

/**
 * Whether the grid is still being filled where it is read: a cascade not
 * yet filled, or filled again whole. A profile or A/B waits for it, or it
 * times the light worked out at each pixel past the finer cascades.
 */
export function lightGridFilling(
	s: LightGridState,
	cell: number | null,
	stale: boolean,
	far = true,
): boolean {
	if (cell === null) return false;
	if (stale) return true;
	for (let k = 0; k < lightGridCascades(cell, far); k++)
		if (!s.origins[k] || s.hidden[k] || s.plan.whole(k)) return true;
	return false;
}

/**
 * The coarsest cascade read, its lowest cell and its cell's size: a part
 * wholly inside it is lit by the grid alone. Null with none.
 */
export function lightGridOuter(
	s: LightGridState,
	cell: number,
	far = true,
): { at: number[]; size: number } | null {
	for (let k = lightGridCascades(cell, far) - 1; k >= 0; k--) {
		const at = s.origins[k];
		if (at && !s.hidden[k]) return { at, size: cell * 2 ** k };
	}
	return null;
}

/** Changed lights a refill covers cell by cell; past this many, the grid is filled again whole. */
export const LIGHT_CHANGES_MOST = 16;

/** A box in studs, its lowest corner and its highest. */
export interface StudBox {
	min: number[];
	max: number[];
}

/**
 * The lights of the kinds switched on (a light's kind is its second vec4's
 * w: LIGHT_POINT, LIGHT_SPOT, LIGHT_SURFACE), the list itself where every
 * kind is. A kind switched off is left out of the lights the shaders walk,
 * not skipped one by one in them: skipped, each light cost a test of its
 * kind at every pixel, and a kind off made the A12X about 1 ms slower in a
 * place lit mostly by the others (3 Dec 2026's A/Bs).
 */
export function lightsOfKinds(
	lights: readonly number[] | undefined,
	on: { point: boolean; spot: boolean; surface: boolean },
): readonly number[] | undefined {
	if (!lights || (on.point && on.spot && on.surface)) return lights;
	const kept: number[] = [];
	for (let i = 0; i + LIGHT_STRIDE <= lights.length; i += LIGHT_STRIDE) {
		const kind = lights[i + 7];
		const keep = kind > 1.5 ? on.surface : kind > 0.5 ? on.spot : on.point;
		if (keep) for (let j = 0; j < LIGHT_STRIDE; j++) kept.push(lights[i + j]);
	}
	return kept;
}

/**
 * The lights that differ between two lists (LIGHT_STRIDE floats each, as
 * sceneLights writes them), each as the box it reaches: added, removed or
 * changed, a changed one both where it was and where it is. Null where there
 * is no list to compare with, or more than LIGHT_CHANGES_MOST differ: the
 * grid is filled again whole.
 */
export function lightChanges(
	was: readonly number[] | undefined,
	now: readonly number[] | undefined,
): StudBox[] | null {
	if (!was || !now) return null;
	// Each light by what it is, counted, so two the same are told apart.
	const tally = (
		list: readonly number[],
		by: number,
		into: Map<string, { row: number[]; n: number }>,
	) => {
		for (let i = 0; i + LIGHT_STRIDE <= list.length; i += LIGHT_STRIDE) {
			const row = list.slice(i, i + LIGHT_STRIDE);
			const key = row.join(",");
			const seen = into.get(key) ?? { row, n: 0 };
			seen.n += by;
			into.set(key, seen);
		}
	};
	const lights = new Map<string, { row: number[]; n: number }>();
	tally(was, -1, lights);
	tally(now, 1, lights);
	const boxes: StudBox[] = [];
	for (const { row, n } of lights.values()) {
		for (let k = 0; k < Math.abs(n); k++) {
			if (boxes.length >= LIGHT_CHANGES_MOST) return null;
			// Its Range, past a SurfaceLight's face's two half-sides.
			const reach =
				row[3] + Math.hypot(row[12], row[13], row[14]) + Math.hypot(row[16], row[17], row[18]);
			boxes.push({
				min: [row[0] - reach, row[1] - reach, row[2] - reach],
				max: [row[0] + reach, row[1] + reach, row[2] + reach],
			});
		}
	}
	return boxes;
}

/**
 * The cells of a light grid cascade, its lowest cell at `origin` and its
 * cells `size` studs, that a changed light reaching `box` lights, a cell
 * more each way: to fill again, in place of the whole cascade. Null where
 * the light reaches none of it.
 */
export function lightGridDirty(
	origin: readonly number[],
	size: number,
	box: StudBox,
): LightGridRegion | null {
	const n = LIGHT_GRID_CELLS;
	const min = [0, 1, 2].map((a) => Math.max(origin[a], Math.floor(box.min[a] / size) - 1));
	const max = [0, 1, 2].map((a) => Math.min(origin[a] + n - 1, Math.floor(box.max[a] / size) + 1));
	if (min.some((m, a) => max[a] < m)) return null;
	return { min, count: max.map((m, a) => m - min[a] + 1) };
}

/**
 * The samples a light grid cell of `size` studs averages, a side: each a
 * lighting cell (LIGHT_CELL, 16 studs) or less, so each reads only its own
 * cell's lights and none is counted twice.
 */
export function lightGridSamples(size: number): number {
	return Math.max(1, Math.round(size / Math.min(size, LIGHT_CELL)));
}

/** Cubes kept on the reflection grid, the latest used: about 1 MB each. */
export const REFLECTION_CACHE = 8;

/**
 * The reflection grid's cell a point is in, as a key: the cube drawn for it
 * the first time the camera enters is kept and read while the camera is in it.
 */
export function reflectionCell(eye: readonly number[], cell: number): string {
	return `${Math.floor(eye[0] / cell)},${Math.floor(eye[1] / cell)},${Math.floor(eye[2] / cell)}`;
}

/**
 * Scene reflections' updates as Settings asks: following the camera (null),
 * or cached on a grid of cells this many studs a side. Automatic follows on a
 * computer and keeps a 64-stud grid on a touch screen, where redrawing the
 * cube as the camera moves costs a tablet most.
 */
export function reflectionGrid(
	setting: string | undefined,
	touch: boolean,
	level = STUDIO_TOP,
): number | null {
	if (setting === "follow") return null;
	if (setting === "32" || setting === "64" || setting === "128") return Number(setting);
	// From Level 22 (REALTIME_REFLECTIONS), Exact on any screen.
	return touch && level < REALTIME_REFLECTIONS ? 64 : null;
}

/**
 * How many display frames go by before each frame drawn only for the view's
 * own animation (moving particles and beams, a still frame's antialiasing
 * settling), the camera and the place still: Particle animation rate. Each
 * draws the whole place: at the full rate a tablet drew without rest while
 * nothing but the effects moved, grew hot and slowed its GPU within a
 * minute. Automatic is Half on a touch screen, Full on a computer.
 */
export function stillSkip(setting: string | undefined, touch: boolean): number {
	if (setting === "full") return 0;
	if (setting === "half") return 1;
	if (setting === "third") return 2;
	if (setting === "quarter") return 3;
	return touch ? 1 : 0;
}
export const PROBE_NEAR = 0.5;
export const PROBE_FAR = 4000;

/**
 * A cube face: what it looks along (`ma`), and the directions its texels run
 * across (`sc`) and down (`tc`), as a cube map is read: the face is the
 * largest of a direction's axes, at (sc / ma + 1) / 2 across and
 * (tc / ma + 1) / 2 down. +X, -X, +Y, -Y, +Z, -Z.
 */
const CUBE_FACES: readonly { sc: number[]; tc: number[]; ma: number[] }[] = [
	{ sc: [0, 0, -1], tc: [0, -1, 0], ma: [1, 0, 0] },
	{ sc: [0, 0, 1], tc: [0, -1, 0], ma: [-1, 0, 0] },
	{ sc: [1, 0, 0], tc: [0, 0, 1], ma: [0, 1, 0] },
	{ sc: [1, 0, 0], tc: [0, 0, -1], ma: [0, -1, 0] },
	{ sc: [1, 0, 0], tc: [0, -1, 0], ma: [0, 0, 1] },
	{ sc: [-1, 0, 0], tc: [0, -1, 0], ma: [0, 0, -1] },
];

/**
 * The six faces' view-projections round `eye`, column-major, so a face drawn
 * with one is read back by a cube lookup the right way round. WebGPU's
 * texels run down from the top as its clip space's y falls; WebGL's run up
 * from the bottom as it rises (`upward`), with depth -1 to 1.
 */
export function probeFaces(eye: readonly number[], upward: boolean): Float32Array[] {
	const n = PROBE_NEAR;
	const f = PROBE_FAR;
	const [A, B] = upward
		? [(f + n) / (f - n), (-2 * f * n) / (f - n)]
		: [f / (f - n), (-f * n) / (f - n)];
	return CUBE_FACES.map(({ sc, tc, ma }) => {
		const y = upward ? tc : tc.map((v) => -v);
		const rows = [sc, y, ma.map((v) => v * A), ma];
		const m = new Float32Array(16);
		rows.forEach((r, i) => {
			m[i] = r[0];
			m[4 + i] = r[1];
			m[8 + i] = r[2];
			m[12 + i] = -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]) + (i === 2 ? B : 0);
		});
		return m;
	});
}

/** The face a direction falls on and where, as a cube lookup finds it: for tests. */
export function cubeLookup(dir: readonly number[]): { face: number; u: number; v: number } {
	const face = CUBE_FACES.findIndex(
		({ ma }) => ma[0] * dir[0] + ma[1] * dir[1] + ma[2] * dir[2] >= Math.max(...dir.map(Math.abs)),
	);
	const { sc, tc, ma } = CUBE_FACES[face];
	const dot = (a: number[]) => a[0] * dir[0] + a[1] * dir[1] + a[2] * dir[2];
	return { face, u: (dot(sc) / dot(ma) + 1) / 2, v: (dot(tc) / dot(ma) + 1) / 2 };
}

/** Whether a level's shadows go on past the sharp cascades, soft: see SOFT_REACH. */
export function hasSoftCascade(quality: ViewQuality): boolean {
	return !!quality.softReach && quality.softReach > quality.reach;
}

/** The cascades' reaches for a shadow reach: SUN_CASCADES's shares of it. */
export function cascadeFars(reach: number): number[] {
	const top = SUN_CASCADES[SUN_CASCADES.length - 1];
	return SUN_CASCADES.map((far) => (far * reach) / top);
}

/** Whether a box lies wholly past `distance` from `eye`: its nearest point further. */
export function boxBeyond(
	eye: readonly number[],
	min: readonly number[],
	max: readonly number[],
	distance: number,
): boolean {
	let d2 = 0;
	for (let a = 0; a < 3; a++) {
		const d = eye[a] < min[a] ? min[a] - eye[a] : eye[a] > max[a] ? eye[a] - max[a] : 0;
		d2 += d * d;
	}
	return d2 > distance * distance;
}

/**
 * How much wider than its slice of the view each sun cascade's map is drawn,
 * as a share of the slice's radius: a map still holding the slice as the
 * camera moves is read as it is, and drawn again only once the slice reaches
 * its edge. See CascadeCadence. Texels an eighth wider.
 */
export const CASCADE_SLACK = 0.125;

/**
 * Where a cascade's map stands, across the sun's way: the slice's middle
 * (`x`, `y`) and the radius it needs, and the map's middle as drawn, moved
 * by whole texels (`sx`, `sy`), and radius, with CASCADE_SLACK.
 */
export interface CascadeFit {
	x: number;
	y: number;
	need: number;
	sx: number;
	sy: number;
	radius: number;
	/**
	 * The slice's own corners across the sun's way, x then y, eight of them
	 * (cascadeHull), and how far from the map's middle each may be, either
	 * way along either axis, for the map to still be read for it: its radius
	 * less what a lookup reaches past the point looked up (cascadeCovers).
	 */
	hull?: number[];
	edge?: number;
}

/**
 * How far along the view a cascade's map is centred, `t` studs from the eye:
 * at the point orbited (`dist` along the view), within the reach for which
 * the sphere round the slice is no wider than round its middle, today's
 * radius, and so the map's texels no wider (cascadeBlock). `near`, `far`:
 * the slice's depths; `spread`, the tangent of the view's half diagonal.
 */
export function cascadeCentre(near: number, far: number, spread: number, dist: number): number {
	const mid = (near + far) / 2;
	const corner = (d: number, t: number) => Math.hypot(d * spread, d - t);
	// The farthest a corner may be: the slice's sphere about its middle.
	const most = Math.max(corner(near, mid), corner(far, mid));
	// The nearest of the slice counted (cascadeHull): the near cap's corners.
	const inner = near / Math.hypot(1, spread);
	const reach = (d: number) => d + Math.sqrt(Math.max(0, most * most - (d * spread) ** 2));
	// The far corners are no farther up to 2 far - mid; the near ones, up to their reach.
	const top = Math.min(2 * far - mid, reach(near), reach(inner));
	return Math.max(mid, Math.min(top, dist));
}

/**
 * A cascade's slice of the view across the sun's way: the frustum between
 * the depths `from` and `to`, its eight corners on the sun's axes `x` and
 * `y`, x then y. A lookup chooses its cascade by the distance from the eye
 * (sunSeesAt), so the slice's points from `near` to `far` away lie between
 * the depths near × cos(the half diagonal) and far. Null looking straight
 * up or down, where the view's own right is not found: the sphere alone.
 */
export function cascadeHull(
	camera: Camera,
	aspect: number,
	from: number,
	to: number,
	x: readonly number[],
	y: readonly number[],
): number[] | null {
	const ahead = camera.at.map((v, a) => v - camera.eye[a]);
	const length = Math.hypot(...ahead);
	if (!(length > 0)) return null;
	const z = ahead.map((v) => -v / length);
	// lookAt's right and up, with the world's up.
	const across = Math.hypot(z[2], z[0]);
	if (across < 1e-6) return null;
	const right = [z[2] / across, 0, -z[0] / across];
	const up = [
		z[1] * right[2] - z[2] * right[1],
		z[2] * right[0] - z[0] * right[2],
		z[0] * right[1] - z[1] * right[0],
	];
	const tan = Math.tan((camera.fovY ?? FOV) / 2);
	const hull: number[] = [];
	for (const d of [from, to])
		for (const sr of [-1, 1])
			for (const su of [-1, 1]) {
				const p = [0, 1, 2].map(
					(a) => camera.eye[a] - z[a] * d + right[a] * sr * d * tan * aspect + up[a] * su * d * tan,
				);
				hull.push(p[0] * x[0] + p[1] * x[1] + p[2] * x[2], p[0] * y[0] + p[1] * y[1] + p[2] * y[2]);
			}
	return hull;
}

/**
 * The cascades for a view: each slice of the view, held in a sphere, seen by
 * the sun square on from beyond the whole place, so what casts a shadow into
 * the slice from outside it still does. Each map is moved only by whole texels
 * as the camera moves, so its edges do not crawl, and is CASCADE_SLACK wider
 * than its slice. Then how far each reaches, the shadows' softness as a width
 * in studs, and their texels' widths with whether they are on. `fits`, given,
 * takes where each map stands.
 */
export function cascadeBlock(
	camera: Camera,
	aspect: number,
	sun: number[],
	box: { min: number[]; max: number[] } | null,
	softness: number,
	on: boolean,
	zeroToOne: boolean,
	quality: ViewQuality = FULL_QUALITY,
	mapSize: number = CASCADE_MAP,
	fits?: CascadeFit[],
): Float32Array {
	const block = new Float32Array(CASCADE_BLOCK);
	const n = SUN_CASCADES.length;
	if (quality.shadowFade) block.set(quality.shadowFade, FADE_AT);
	// GlobalShadows off: no shadow from the sun at all, the whole-place map's included.
	if (!on) block[n * 16 + 7] = 2;
	if (!box || !on) return block;
	const back = Math.hypot(...sun) > 0 ? sun.map((v) => v / Math.hypot(...sun)) : [0, 1, 0];
	const up0 = Math.abs(back[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
	const cross = (a: number[], b: number[]) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
	const unit = (a: number[]) => a.map((v) => v / Math.hypot(...a));
	const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const x = unit(cross(up0, back));
	const y = cross(back, x);
	const ahead = unit(camera.at.map((v, i) => v - camera.eye[i]));
	const tan = Math.tan((camera.fovY ?? FOV) / 2);
	// How far the place reaches along the sun's line, either side of a point.
	const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [
		k & 1 ? box.max[0] : box.min[0],
		k & 2 ? box.max[1] : box.min[1],
		k & 4 ? box.max[2] : box.min[2],
	]);
	let near = 0;
	// Softness as a width in studs: ShadowSoftness 0.2 blurs an edge over about a third of a stud.
	const width = quality.blobWidth ?? 0.1 + Math.max(0, Math.min(1, softness)) * 1.2;
	// Every caster towards the sun counts, however far: Studio's shorter
	// reaches still drew shadows cast from 1,000 studs up. The soft cascade
	// (SOFT_AT) last, from the sharp ones' reach to its own, at SOFT_MAP.
	const soft = hasSoftCascade(quality) ? (quality.softReach as number) : 0;
	const spread = tan * Math.hypot(aspect, 1);
	// How far along the view the point orbited is: see cascadeCentre.
	const dist = Math.hypot(...camera.at.map((v, a) => v - camera.eye[a]));
	// With no perspective what is seen near the eye is not near its line: each
	// map is of all that is nearer to it than its reach, on any side.
	const { ortho } = camera;
	[...cascadeFars(quality.reach), ...(soft ? [soft] : [])].forEach((far, i) => {
		const isSoft = i === n;
		const side = isSoft ? Math.min(SOFT_MAP, mapSize) : mapSize;
		const mid = (near + far) / 2;
		const corner = (d: number, t: number) => Math.hypot(d * tan * aspect, d * tan, d - t);
		// The radius is the sphere's round the slice's middle, as ever, so the
		// texels are as wide; the map is centred nearer the point orbited where
		// that sphere still holds the slice (cascadeCentre). An orbit or a pinch
		// moves the eye round or towards that point, which then stays put: the
		// slice's middle swung 0.1 radians a frame round it at 720 px a second,
		// past the map's slack every few frames (42 of an orbit's 98 frames drew
		// a sun map on the A12X, canary.269).
		// And no finer than it is with perspective, for the shadows' edges to be the same.
		const slice = Math.max(corner(near, mid), corner(far, mid));
		const round = ortho ? Math.max(far, slice) : slice;
		const radius = (round + 1) * (1 + CASCADE_SLACK);
		const t = ortho ? 0 : cascadeCentre(near, far, spread, dist);
		const need = (ortho ? far : Math.max(corner(near, t), corner(far, t))) + 1;
		let centre = camera.eye.map((v, a) => v + ahead[a] * t);
		const texel = (2 * radius) / side;
		const cx = dot(centre, x);
		const cy = dot(centre, y);
		const sx = Math.round(cx / texel) * texel;
		const sy = Math.round(cy / texel) * texel;
		centre = centre.map((v, a) => v + x[a] * (sx - cx) + y[a] * (sy - cy));
		const along = corners.map((c) => dot(c, back) - dot(centre, back));
		const top = Math.max(radius, ...along) + 1;
		const depth = top - Math.min(-radius, ...along) + 1;
		// What a lookup reads past its point (cascadeSees): the normal push of
		// 1.5 texels, the soft taps over the softness's width and the compare's
		// own texel, and a stud besides; and two texels more, kept from the sun
		// shadow summaries' trial (to canary.288) so every map is drawn where it was.
		const reach = 1 + 2 * (isSoft ? SOFT_WIDTH : width) + 4 * texel + 2 * texel;
		const hull =
			fits && !ortho ? cascadeHull(camera, aspect, near / Math.hypot(1, spread), far, x, y) : null;
		fits?.push({
			x: cx,
			y: cy,
			need,
			sx,
			sy,
			radius,
			...(hull ? { hull, edge: radius - reach } : {}),
		});
		const eye = centre.map((v, a) => v + back[a] * top);
		const view = new Float32Array(16);
		[x, y, back].forEach((axis, r) => {
			view[r] = axis[0];
			view[4 + r] = axis[1];
			view[8 + r] = axis[2];
			view[12 + r] = -dot(axis, eye);
		});
		view[15] = 1;
		const proj = new Float32Array(16);
		proj[0] = 1 / radius;
		proj[5] = 1 / radius;
		proj[10] = zeroToOne ? -1 / depth : -2 / depth;
		proj[14] = zeroToOne ? 0 : -1;
		proj[15] = 1;
		if (isSoft) {
			block.set(multiply(proj, view), SOFT_AT);
			block.set([far, texel, SOFT_WIDTH, side / mapSize], SOFT_AT + 16);
			// Its depth's range in studs, for a thickness along the sun (SOFT_LEAK).
			block[SOFT_AT + 20] = depth;
		} else {
			block.set(multiply(proj, view), i * 16);
			block[n * 16 + i] = far;
			block[n * 16 + 4 + i] = texel;
		}
		near = far;
	});
	block[n * 16 + 3] = width;
	block[n * 16 + 7] = 1;
	return block;
}

/**
 * A sun shadow's edge, from a tenth to nine tenths of the sun's light across
 * it and measured across the sun's rays, as a share of the softness's width
 * (cascadeBlock's, 0.1 + 1.2 × ShadowSoftness studs): 0.39 studs at
 * ShadowSoftness 0.2. Fitted to Studio's screen captures at Level 21 (5 Dec
 * 2026), their display values turned back into light by the viewer's own
 * tone curve: two straight edges on flat plates, one cast from 3 studs above
 * its plate and one from 207, read 0.42 to 0.47 studs along the plate with
 * the camera held 6 studs from them, and as much from 40; the sun 60 degrees
 * up and square to both, so 0.87 of that across its rays. An edge there is
 * as wide whatever casts it and however near the camera is. Other values of
 * ShadowSoftness were not captured.
 */
export const SUN_EDGE = 1.15;
/**
 * The glow is two blurs added: a narrow one and one twice as wide, as fitted
 * to Studio's captures of Neon dashes, squares and blocks at once (16 Nov
 * 2026): a small source's halo stays tight, a large one's spreads. The
 * widths are shares of glowSpread's; the weights shares of the glow's gain.
 */
export const GLOW_NARROW = { width: 0.57, weight: 0.55 };
export const GLOW_WIDE = { width: 1.14, weight: 0.38 };

/**
 * How wide the glow's blur is, in its own texels, for a glow `high` texels
 * high in a view `screen` of the screen's own pixels tall: see
 * glowScreenShare. The targets' share of the view is the render scale's as
 * well, so the halo is as wide on the screen at any render scale.
 */
export function glowSpread(high: number, shape: GlowShape | undefined, screen: number): number {
	return (shape?.spread ?? GLOW_SPREAD) * high * glowScreenShare(screen);
}

/** One Decal or Texture quad, for ordering: its image, its layer and its middle. */
export interface ImageQuad {
	asset: string;
	layer: ImageLayer;
	centre: number[];
	/** How far its corners are from its centre: the sphere the view's culling tests. */
	radius?: number;
}

/**
 * The scene's Decals and Textures as triangles, six vertices a quad in the
 * scene's order, with what each quad is for ordering them every frame.
 */
export function imageQuads(images: readonly SceneImage[]): {
	vertices: Float32Array;
	quads: ImageQuad[];
} {
	const vertices = new Float32Array(images.length * 6 * IMAGE_VERTEX);
	const quads: ImageQuad[] = [];
	let at = 0;
	for (const image of images) {
		// Top left, bottom right, top right; top left, bottom left, bottom right:
		// anticlockwise seen from in front of the face, which is what both
		// renderers draw. The other way round, every image was culled as the
		// back of its quad.
		for (const corner of [0, 2, 1, 0, 3, 2]) {
			vertices.set(image.corners.slice(corner * 3, corner * 3 + 3), at);
			vertices.set(image.normal, at + 3);
			vertices.set(image.uv.slice(corner * 2, corner * 2 + 2), at + 6);
			vertices.set([...image.tint, image.alpha], at + 8);
			at += IMAGE_VERTEX;
		}
		const c = image.corners;
		const centre = [0, 1, 2].map((k) => (c[k] + c[3 + k] + c[6 + k] + c[9 + k]) / 4);
		let radius = 0;
		for (let k = 0; k < 4; k++)
			radius = Math.max(
				radius,
				Math.hypot(c[k * 3] - centre[0], c[k * 3 + 1] - centre[1], c[k * 3 + 2] - centre[2]),
			);
		quads.push({ asset: image.asset, layer: image.layer ?? "solid", centre, radius });
	}
	return { vertices, quads };
}

/**
 * Seconds an image or a mesh that arrives once the place is on the screen
 * takes to come in, rather than pop: the light grid's own (GRID_FADE), timed
 * by the same clock, so the place reads as filling in one way.
 */
export const ASSET_FADE = GRID_FADE;

/** How far in a fade begun at `from` is at `now`, both in ms: 0 to 1, 1 once done. */
export function fadeShare(from: number, now: number): number {
	return Math.min(1, Math.max(0, (now - from) / (ASSET_FADE * 1000)));
}

/**
 * Each image's quads as runs that follow on in `quads`' order, first and
 * count in turn: an image's vertices written back as few times as it can be
 * while it fades in (see WebGpuView's image fades).
 */
export function quadRuns(quads: readonly ImageQuad[]): Map<string, number[]> {
	const out = new Map<string, number[]>();
	quads.forEach((quad, i) => {
		let runs = out.get(quad.asset);
		if (!runs) out.set(quad.asset, (runs = []));
		const last = runs.length - 2;
		if (last >= 0 && runs[last] + runs[last + 1] === i) runs[last + 1]++;
		else runs.push(i, 1);
	});
	return out;
}

/**
 * A 4 by 4 Bayer matrix's step at pixel `x`, `y`, 0 to 15: the order a
 * screen-door fade covers a pixel in, as webgpu.ts's FADE_DITHER works it
 * out: each pixel of a 4 by 4 block at a step of its own.
 */
export function bayerStep(x: number, y: number): number {
	const a = (x ^ y) & 3;
	const b = y & 3;
	return ((a & 1) << 3) | ((b & 1) << 2) | (a & 2) | ((b >> 1) & 1);
}

/**
 * Which quads of a layer to draw, farthest from `eye` first, whose image has
 * arrived. Blended and writing no depth, the nearer image has to come last to
 * be in front: drawn as they came, a far image could cover a near one.
 */
export function imageOrder(
	quads: readonly ImageQuad[],
	layer: ImageLayer | null,
	eye: readonly number[],
	ready: (asset: string) => boolean,
	planes: Float32Array | null = null,
	distance: number | null = null,
): number[] {
	const out: number[] = [];
	imageOrderInto(out, new Float64Array(quads.length), quads, layer, eye, ready, planes, {
		from: eye,
		distance,
	});
	return out;
}

/**
 * imageOrder into `out`, the distances kept in `far` (one a quad), so a
 * frame makes nothing new: drawn every frame, it made a pair a quad and
 * sorted them (page review, 2 Dec 2026). `layer` null takes both layers;
 * with `planes` (sidePlanes), a quad wholly outside the view is left out.
 */
export function imageOrderInto(
	out: number[],
	far: Float64Array,
	quads: readonly ImageQuad[],
	layer: ImageLayer | null,
	eye: readonly number[],
	ready: (asset: string) => boolean,
	planes: Float32Array | null = null,
	reach: { from: readonly number[]; distance: number | null } | null = null,
): void {
	out.length = 0;
	for (let i = 0; i < quads.length; i++) {
		const quad = quads[i];
		if ((layer !== null && quad.layer !== layer) || !ready(quad.asset)) continue;
		if (planes && !sphereInView(planes, quad.centre, quad.radius ?? 0)) continue;
		const c = quad.centre;
		// Past the quality level's render distance, as its part is (boxBeyond).
		if (reach && reach.distance !== null) {
			const f = reach.from;
			if (Math.hypot(c[0] - f[0], c[1] - f[1], c[2] - f[2]) - (quad.radius ?? 0) > reach.distance)
				continue;
		}
		far[i] = (c[0] - eye[0]) ** 2 + (c[1] - eye[1]) ** 2 + (c[2] - eye[2]) ** 2;
		out.push(i);
	}
	out.sort((a, b) => far[b] - far[a]);
}

/** Whether any of the sphere is inside every plane (sidePlanes', not of unit length). */
export function sphereInView(planes: Float32Array, c: readonly number[], radius: number): boolean {
	for (let k = 0; k < 16; k += 4) {
		const a = planes[k];
		const b = planes[k + 1];
		const d = planes[k + 2];
		const along = a * c[0] + b * c[1] + d * c[2] + planes[k + 3];
		if (along < -radius * Math.hypot(a, b, d)) return false;
	}
	return true;
}

export const FOV = (70 * Math.PI) / 180;

/**
 * The view's vertical field of view, in radians, for the place's Camera at
 * a view `aspect` wide for each unit high, holding the angle Studio's
 * FieldOfViewMode says as the view is resized: Vertical, FieldOfView;
 * Diagonal, DiagonalFieldOfView across the corners; MaxAxis,
 * MaxAxisFieldOfView along the longer side. Without its angle, a mode falls
 * back to FieldOfView; without a Camera, FOV. Kept within Studio's 1 to 120.
 */
export function viewFovY(
	camera:
		| {
				fieldOfView: number;
				fieldOfViewMode?: number;
				diagonalFieldOfView?: number;
				maxAxisFieldOfView?: number;
		  }
		| undefined,
	aspect: number,
): number {
	if (!camera) return FOV;
	const half = (deg: number) => Math.tan((Math.min(120, Math.max(1, deg)) * Math.PI) / 360);
	let tan = half(camera.fieldOfView);
	if (camera.fieldOfViewMode === 1 && camera.diagonalFieldOfView !== undefined)
		tan = half(camera.diagonalFieldOfView) / Math.hypot(1, aspect);
	else if (camera.fieldOfViewMode === 2 && camera.maxAxisFieldOfView !== undefined)
		tan = half(camera.maxAxisFieldOfView) / Math.max(1, aspect);
	return 2 * Math.atan(tan);
}
/**
 * A shape's see-through instances, farthest from `eye` first, into `out`:
 * blended, the far ones have to be drawn before the near ones in front of them.
 */
export function backToFront(
	from: Float32Array,
	count: number,
	eye: number[],
	out: Float32Array,
): void {
	const stride = SCENE_STRIDE;
	if (sorting.away.length < count) {
		const room = Math.ceil(count * 1.25);
		sorting = {
			away: new Float32Array(room),
			order: new Uint32Array(room),
			spare: new Uint32Array(room),
		};
	}
	const { away } = sorting;
	const [x, y, z] = eye;
	for (let i = 0; i < count; i++) {
		const dx = from[i * stride + 9] - x;
		const dy = from[i * stride + 10] - y;
		const dz = from[i * stride + 11] - z;
		away[i] = dx * dx + dy * dy + dz * dz;
	}
	// By the distances' bits, which are in their order as none is below nought:
	// a share of them at a time, those as far off as each other left in turn.
	const bits = new Uint32Array(away.buffer);
	let { order, spare } = sorting;
	for (let i = 0; i < count; i++) order[i] = i;
	for (const shift of [0, 11, 22]) {
		places.fill(0);
		for (let i = 0; i < count; i++) places[(bits[i] >>> shift) & 2047]++;
		let at = 0;
		for (let d = 2047; d >= 0; d--) {
			const n = places[d];
			places[d] = at;
			at += n;
		}
		for (let i = 0; i < count; i++) {
			const row = order[i];
			spare[places[(bits[row] >>> shift) & 2047]++] = row;
		}
		[order, spare] = [spare, order];
	}
	// As words, so a colour that reads as a NaN float is not changed on the way.
	const own = new Uint32Array(from.buffer, from.byteOffset, count * stride);
	const to = new Uint32Array(out.buffer, out.byteOffset, count * stride);
	for (let i = 0; i < count; i++) {
		const a = order[i] * stride;
		const b = i * stride;
		for (let w = 0; w < stride; w++) to[b + w] = own[a + w];
	}
}
/** What backToFront works in, kept from one sort to the next: 60,000 parts are sorted on every frame a camera moves. */
let sorting = { away: new Float32Array(0), order: new Uint32Array(0), spare: new Uint32Array(0) };
const places = new Uint32Array(2048);

/** Rows, and which row of the set they were taken from each was: none, the set's own, in its order. */
type Instances = { data: Float32Array; count: number; rows?: Uint32Array };

/**
 * A scene's see-through parts in the two sets they are drawn in: see-through
 * Glass, and the rest. Studio draws no see-through part behind see-through
 * Glass, nor terrain's water, and places are built for that; with
 * `glassHides` off, both show through Glass instead, and the Glass set is empty.
 * Each set's `rows` are its rows' places in the scene's.
 */
export function seeThroughSets(
	scene: PlaceScene,
	glassHides: boolean,
): { clear: Record<SceneKind, Instances>; glass: Record<SceneKind, Instances> } {
	const clear = {} as Record<SceneKind, Instances>;
	const glass = {} as Record<SceneKind, Instances>;
	const stride = SCENE_STRIDE;
	for (const kind of SCENE_KINDS) {
		const all = scene.translucent[kind];
		const words = new Uint32Array(all.data.buffer, all.data.byteOffset, all.count * stride);
		const isGlass = (i: number) =>
			glassHides && MATERIALS[words[i * stride + 14] & 255]?.shade === MATERIAL_SHADE.glass;
		const pick = (want: boolean): Instances => {
			const rows = Array.from({ length: all.count }, (_, i) => i).filter(
				(i) => isGlass(i) === want,
			);
			if (rows.length === all.count) return all;
			const data = new Float32Array(rows.length * stride);
			rows.forEach((from, to) => {
				data.set(all.data.subarray(from * stride, (from + 1) * stride), to * stride);
			});
			return { data, count: rows.length, rows: Uint32Array.from(rows) };
		};
		clear[kind] = pick(false);
		glass[kind] = pick(true);
	}
	return { clear, glass };
}

/**
 * How much brighter Studio shows a Sky's images than their own pixels, in
 * linear light, before the display curve: fitted to Studio's captures of a
 * dark one, which the curve's toe takes down to nearly black as they show.
 */
export const SKY_GAIN = 1.6;

/**
 * How much light a Sky's own sun image adds, over its own pixels, after the
 * display curve: fitted to Studio's captures of one, whose reds stay red where
 * a curve would have turned them white.
 */
export const SUN_GAIN = 12;

/**
 * Where a direction meets a Sky's images, as Studio lays them round the view:
 * which face, by its place in `SKY_FACES`, and where on it, 0 to 1 across and
 * down. Measured from Studio's captures looking down each axis, matched to
 * the six images: the four sides upright,
 * Up turned a quarter clockwise and Dn a quarter anticlockwise. Both
 * renderers' shaders do the same.
 */
export function skyLookup(d: readonly number[]): { face: number; u: number; v: number } {
	const [x, y, z] = d;
	const [ax, ay, az] = d.map(Math.abs);
	const at = (face: number, u: number, v: number) => ({ face, u: u * 0.5 + 0.5, v: v * 0.5 + 0.5 });
	if (ax >= ay && ax >= az) return x > 0 ? at(3, z / ax, -y / ax) : at(4, -z / ax, -y / ax);
	if (az >= ay) return z > 0 ? at(0, -x / az, -y / az) : at(2, x / az, -y / az);
	return y > 0 ? at(5, -z / ay, -x / ay) : at(1, -z / ay, x / ay);
}

/** A mesh's triangles as rows draw them: position and normal a vertex, as the boxes are. */
export interface MeshGeometry {
	vertices: Float32Array;
	indices: Uint32Array;
}

/**
 * A mesh as `use` draws it, in the space a row is scaled from. A MeshPart's
 * fills the unit box, -0.5 to 0.5 on each axis, which the row stretches to
 * its part's size. A SpecialMesh's keeps its own studs and centre, times the
 * part's Scale over its size, which the row's size then undoes. Normals are
 * turned with it, so they stay square to the surface.
 */
export function meshGeometry(mesh: FileMesh, use: SceneMesh): MeshGeometry {
	const { min, max } = meshBounds(mesh);
	const size = max.map((v, a) => Math.max(v - min[a], 1e-4));
	const centre = max.map((v, a) => (v + min[a]) / 2);
	const fit = !use.scale;
	const scale = use.scale ?? [1, 1, 1];
	const count = mesh.positions.length / 3;
	const vertices = new Float32Array(count * 6);
	for (let v = 0; v < count; v++) {
		const n = [0, 1, 2].map((a) => {
			const value = mesh.normals[v * 3 + a];
			return fit ? value * size[a] : value / (scale[a] || 1);
		});
		const length = Math.hypot(n[0], n[1], n[2]);
		for (let a = 0; a < 3; a++) {
			const p = mesh.positions[v * 3 + a];
			vertices[v * 6 + a] = fit ? (p - centre[a]) / size[a] : p * scale[a];
			vertices[v * 6 + 3 + a] = length > 1e-6 ? n[a] / length : a === 1 ? 1 : 0;
		}
	}
	if (!use.doubleSided) return { vertices, indices: mesh.indices };
	// DoubleSided: each face again, wound the other way and facing the other
	// way, so every pass draws it from behind as it culls the rest.
	const both = new Float32Array(count * 12);
	both.set(vertices);
	for (let v = 0; v < count; v++)
		for (let a = 0; a < 6; a++)
			both[(count + v) * 6 + a] = a < 3 ? vertices[v * 6 + a] : -vertices[v * 6 + a];
	const n = mesh.indices.length;
	const indices = new Uint32Array(n * 2);
	indices.set(mesh.indices);
	for (let i = 0; i < n; i += 3) {
		indices[n + i] = mesh.indices[i] + count;
		indices[n + i + 1] = mesh.indices[i + 2] + count;
		indices[n + i + 2] = mesh.indices[i + 1] + count;
	}
	return { vertices: both, indices };
}

/** A mesh made here (`SceneMesh.made`), already in the space a row is scaled from. */
export function madeGeometry(made: NonNullable<SceneMesh["made"]>): MeshGeometry {
	return { vertices: new Float32Array(made.vertices), indices: new Uint32Array(made.indices) };
}

/**
 * A set of rows split by the mesh each draws: the rows whose mesh `ready`
 * has, by its place in the scene's `meshes`, and the rest, which stay boxes.
 * Each part's `rows` are its rows' places in `from`; none where it is `from`.
 */
export function splitByMesh(
	from: { data: Float32Array; count: number },
	ready: (slot: number) => boolean,
): {
	rest: Instances;
	meshes: Map<number, Instances>;
} {
	const stride = SCENE_STRIDE;
	const words = new Uint32Array(from.data.buffer, from.data.byteOffset, from.count * stride);
	const rows = new Map<number, number[]>();
	const rest: number[] = [];
	for (let i = 0; i < from.count; i++) {
		const slot = ((words[i * stride + 14] >>> 16) & 0x7fff) - 1;
		if (slot >= 0 && ready(slot)) {
			const list = rows.get(slot) ?? [];
			list.push(i);
			rows.set(slot, list);
		} else rest.push(i);
	}
	const gather = (list: number[]): Instances => {
		if (list.length === from.count) return from;
		const data = new Float32Array(list.length * stride);
		list.forEach((row, to) => {
			data.set(from.data.subarray(row * stride, (row + 1) * stride), to * stride);
		});
		return { data, count: list.length, rows: Uint32Array.from(list) };
	};
	const meshes = new Map<number, Instances>();
	for (const [slot, list] of rows) meshes.set(slot, gather(list));
	return { rest: gather(rest), meshes };
}

/**
 * How wide a BlurEffect of `size` blurs, as a Gaussian's sigma in pixels of a
 * view `high` pixels tall. Fitted to Studio's captures of Size 8 and 24 in a
 * view 1049 pixels tall (sigma 2 and 9): it grows faster than Size does.
 */
export function blurSigma(size: number, high: number): number {
	return 0.115 * Math.max(0, size) ** 1.37 * (high / 1049);
}

/**
 * A DepthOfFieldEffect's blur, as a Gaussian's sigma in pixels of a view
 * DOF_HIGH pixels tall, at its most. Fitted to Studio's screen captures (6 Dec
 * 2026) of black and white boards 10 to 320 studs away and its sky, in a view
 * 1042 pixels tall: about 7 with FarIntensity 1, the edges of the farthest
 * boards and the sky alike; NearIntensity 0.5 and 1 gave the same.
 */
export const DOF_SIGMA = 7;
export const DOF_HIGH = 1042;

/**
 * The far blur, as a share of DOF_SIGMA, `u` of the way from the far edge
 * (FocusDistance + InFocusRadius) to the horizon: u = 1 - edge / distance.
 * Fitted to Studio's captures with the edge at 10 and 30 studs and
 * FarIntensity 0.1, 0.5 and 1: sigma 1.6, 3.3, 5.1 and 6.0 pixels at
 * FarIntensity 1 for u 0.4, 0.62, 0.81 and 0.91; at 0.5, 1.2, 2.3, 3.0, 3.3.
 */
export function dofFar(intensity: number, u: number): number {
	const i = Math.min(1, Math.max(0, intensity));
	const t = Math.min(1, Math.max(0, u));
	return i ** 0.75 * t ** 1.5;
}

/**
 * The near blur, as a share of DOF_SIGMA, for `n` = edge / distance - 1 in
 * front of the near edge (FocusDistance - InFocusRadius). Fitted to Studio's
 * captures with the edge at 60, 100 and 180 studs: whole from about n 0.7,
 * almost nothing by n 0.25 (boards 20 studs in front of the edge kept their
 * edges), and as much at NearIntensity 0.5 as at 1; sigma 2.7 pixels at 0.25
 * and 0.85 at 0.1.
 */
export function dofNear(intensity: number, n: number): number {
	const i = Math.min(1, Math.max(0, 2 * intensity));
	const t = Math.min(1, Math.max(0, (n - 0.15) / 0.55));
	return i ** 1.35 * t * t * (3 - 2 * t);
}

/** Whether a DepthOfFieldEffect blurs anything: on, with a far blur, or a near one in front of the camera. */
export function dofActive(post: PostEffects | undefined, on: boolean): boolean {
	const d = on ? post?.depthOfField : undefined;
	if (!d) return false;
	return dofFar(d.far, 1) > 0 || (dofNear(d.near, 1) > 0 && d.focus - d.radius > 0);
}

/**
 * The depth of field's uniform, three vec4s: the far and near edges in studs
 * (the near 0 where there is none), the far and near blur at their most in
 * pixels of a view `high` tall; the camera's near and far planes, and the
 * view's size; the blur below which a pixel is only partly blurred
 * (DOF_PART, or the quarter-size picture's blur: see dofQuarter), the near
 * blur's reach in the half-size targets' texels, which picture the frame
 * takes (DOF_GATHERED, DOF_QUARTERED or DOF_HALF), and the quarter
 * picture's outer weight (dofQuarter). Gathered always without `slight`
 * (the Rendering panel's test switch, dofSlightTest: off, the block is as it
 * was before the half and quarter-size pictures, its last two 0); and not
 * quartered without `quarterOk` (its pipeline still building): gathered.
 */
export function dofBlock(
	post: PostEffects | undefined,
	camNear: number,
	camFar: number,
	wide: number,
	high: number,
	slight = false,
	quarterOk = true,
): Float32Array {
	const d = post?.depthOfField;
	if (!d) return new Float32Array(12);
	const scale = DOF_SIGMA * (high / DOF_HIGH);
	const nearEdge = Math.max(0, d.focus - d.radius);
	const far = scale * dofFar(d.far, 1);
	const near = nearEdge > 0 ? scale * dofNear(d.near, 1) : 0;
	const widest = Math.max(far, near);
	const half = slight && widest > 0 && widest <= DOF_PART;
	// A near blur spreads over what is behind its part's edge, which only the
	// gather does: one wider than DOF_PART is gathered.
	const quarter = slight && quarterOk && !half && near <= DOF_PART ? dofQuarter(widest) : null;
	return new Float32Array([
		d.focus + d.radius,
		nearEdge,
		far,
		near,
		camNear,
		camFar,
		wide,
		high,
		quarter ? quarter.sigma : half ? DOF_HALF_OWN : DOF_PART,
		near / 2,
		half ? DOF_HALF : quarter ? DOF_QUARTERED : DOF_GATHERED,
		quarter ? quarter.outer : 0,
	]);
}

/**
 * How a frame's depth of field is blurred (dofBlock's [10]): gathered at
 * half size; the half-size frame read as it is, its widest blur no more than
 * DOF_PART, which that frame stands for; or the quarter-size one (dofQuarter).
 */
export const DOF_GATHERED = 0;
export const DOF_QUARTERED = 1;
export const DOF_HALF = 2;

/**
 * The blur in a view's pixels of the half-size frame laid over the view as
 * it is: each pixel the view's 2 x 2 averaged (variance 3 / 12 a side) and
 * read back between four (a tent 2 pixels each way, 4 / 6). A pixel blurred
 * this much or more takes all of it.
 */
export const DOF_HALF_OWN = Math.sqrt(3 / 12 + 4 / 6);

/**
 * The blur in a view's pixels of the quarter-size picture laid over the
 * frame with nothing more done to it: each pixel the view's 4 x 4 averaged
 * (variance 15 / 12 a side), and read back between four of them (a tent 4
 * pixels each way, 16 / 6).
 */
export const DOF_QUARTER_OWN = Math.sqrt(15 / 12 + 16 / 6);

/**
 * The widest blur, in a view's pixels, the quarter-size picture stands for:
 * its taps all weighed alike, the view's 8 x 8 averaged ((64 - 1) / 12) and
 * read back the same, about 2.81; a little under it.
 */
export const DOF_QUARTER_MOST = 2.75;

/**
 * A frame whose widest blur is slight (`widest`, a view's pixels, more than
 * DOF_PART and no more than DOF_QUARTER_MOST) takes it from a picture a
 * quarter of the view's
 * size, made from the half-size one with no gather: each pixel blurred by
 * `sigma`, the widest or the quarter picture's own (DOF_QUARTER_OWN), by its
 * share (sigma / blur)^2, as a slight blur's sharp edge with a soft foot
 * (DOF_PART). Each quarter texel weighs the 4 x 4 half-size texels round it,
 * the outer ring's by `outer` a side, so that its blur is `sigma`. Null for
 * wider blurs: those are gathered.
 */
export function dofQuarter(widest: number): { sigma: number; outer: number } | null {
	if (!(widest > 0) || widest > DOF_QUARTER_MOST) return null;
	const sigma = Math.max(widest, DOF_QUARTER_OWN);
	// The taps' own variance, in half-size texels squared, a side: (1 + 9 e) / 4 / (1 + e)
	// for taps at 0.5 and 1.5 weighed 1 and e; each tap 2 pixels averaged, read back by the tent.
	const taps = (sigma * sigma - 1 / 4 - 16 / 6) / 4;
	const outer = Math.min(1, Math.max(0, (taps - 1 / 4) / (9 / 4 - taps)));
	return { sigma, outer };
}

/**
 * The blur in a view's pixels below which a pixel is only partly blurred:
 * the half-size blur stands for about this much, and a pixel takes it in by
 * (sigma / DOF_PART)^2, as Studio's captures of slight blurs look: a sharp
 * edge with a soft foot.
 */
export const DOF_PART = 1.25;

/**
 * A ColorCorrectionEffect as the composite reads it, two vec4s: brightness,
 * contrast, saturation and whether it is on; then the tint. Fitted to Studio's
 * captures, it works on the display values: Brightness adds, Contrast scales
 * round mid-grey by 1 + Contrast, Saturation scales away from grey by
 * 1 + Saturation, and the tint multiplies.
 */
export function gradeBlock(post: PostEffects | undefined, on: boolean): Float32Array {
	const c = on ? post?.colour : undefined;
	// The tint's fourth: a ColorGradingEffect's Retro (colorGrading.ts), for WebGL2's composite.
	const retro = on && post?.tonemapper === "Retro" ? 1 : 0;
	return new Float32Array(
		c
			? [c.brightness, c.contrast, c.saturation, 1, ...c.tint, retro]
			: [0, 0, 0, 0, 1, 1, 1, retro],
	);
}

/** Whether anything in the composite's post chain is on. */
export function postActive(post: PostEffects | undefined, on: boolean): boolean {
	return on && !!post && (!!post.colour || (post.blur ?? 0) > 0 || post.tonemapper === "Retro");
}

/** How wide the outline round what is picked is drawn, in CSS pixels. */
export const SELECT_WIDTH = 2.5;

/** A part's row, to outline it in `colour` at this alpha, from 0 to 255. */
export function tintedOutline(
	box: Float32Array,
	alpha: number,
	colour: GizmoRgb = STANDARD_GIZMOS.selection,
): Float32Array {
	const tinted = box.slice(0, SCENE_STRIDE);
	const [r, g, b] = colour.map((v) => Math.round(v * 255));
	new Uint32Array(tinted.buffer, tinted.byteOffset, tinted.length)[12] =
		r | (g << 8) | (b << 16) | (alpha << 24);
	return tinted;
}

/**
 * What the Rendering panel looks at: the picture, as its switches leave it
 * (see renderFeatures.ts); its triangles; two heatmaps, of what each pixel
 * costs to draw and of how many lights reach it; how many surfaces are drawn
 * over each pixel; each part's triangles against its size; and which of the
 * sun's maps shades it.
 */
export type RenderMode =
	| "lit"
	| "wireframe"
	| "cost"
	| "lights"
	| "overdraw"
	| "density"
	| "sunMaps"
	| "skyPath"
	| "reflections"
	| "glowArea"
	| "haze"
	| "glow";

export const RENDER_MODES: readonly (readonly [RenderMode, string])[] = [
	["lit", "Final output"],
	["wireframe", "Wireframe"],
	["cost", "Render heatmap"],
	["lights", "Lighting heatmap"],
	["overdraw", "Overdraw"],
	["density", "Triangle density"],
	["sunMaps", "Shadow maps"],
	["skyPath", "Sky light path"],
	["reflections", "Reflections"],
	["glowArea", "Glow area"],
	["haze", "Atmosphere haze"],
	["glow", "Glow source"],
];

/**
 * Okabe and Ito's colours, told apart with any common colour blindness: the
 * views' keys of categories take theirs, so none is told from another by red
 * and green alone (tests/renderviews.test.ts measures them, simulated).
 */
export const OKABE_ITO = {
	skyBlue: [0.337, 0.706, 0.914],
	blue: [0, 0.447, 0.698],
	yellow: [0.941, 0.894, 0.259],
	vermillion: [0.835, 0.369, 0],
	reddishPurple: [0.8, 0.475, 0.655],
} as const satisfies Record<string, readonly [number, number, number]>;

/**
 * The Reflections view's ramp (see webgpu.ts's reflSeen): a pixel that reads
 * what is round it at all is tinted from the first colour, a trace of
 * reflection, to the second, all of its colour, blue to yellow and lighter
 * as it rises, which reads with colour blindness. Each read is a lookup of
 * the sky and the reflection cube, the cost the view is made to find: on an
 * A12X the auditorium's reflections read 1 to 5 ms.
 */
export const REFLECT_RAMP: readonly (readonly [number, number, number])[] = [
	OKABE_ITO.skyBlue,
	[0.992, 0.906, 0.145],
];
/** How far the Reflections view tints a pixel that reads reflections: for none of its colour from them, then for all. */
export const REFLECT_MIX: readonly [number, number] = [0.35, 0.75];

/**
 * The Atmosphere haze view's ramp: the share of a pixel's light the haze (or
 * Lighting's fog) took, at 25, 50, 75 and 100%: viridis there, as the
 * heatmaps' ramp (HEAT_STOPS). Below 25% the tint fades out to none, so a
 * pixel the haze leaves alone is the picture as ever.
 */
export const HAZE_RAMP: readonly (readonly [number, number, number])[] = [
	[0.231, 0.322, 0.545],
	[0.129, 0.569, 0.549],
	[0.369, 0.788, 0.384],
	[0.992, 0.906, 0.145],
];
export const HAZE_MIX = 0.6;

/** The Glow area view's outline of the glow's screen rectangle: its colour, and its width in pixels, inside the rectangle. */
export const GLOW_AREA_EDGE: readonly [number, number, number] = [1, 0, 1];
export const GLOW_AREA_WIDTH = 2;

/** What the Atmosphere haze view has to show: the Atmosphere's haze, Lighting's fog, or neither. */
export type HazeShown = "atmosphere" | "fog" | "none";

/**
 * Lighting's FogEnd as a new place has it: fog that far off takes a part's
 * light by a hundredth at 1,000 studs, so nothing to show.
 */
const FOG_END_NONE = 100_000;

/** What the Atmosphere haze view shows for the lighting the shaders are given (litFor's): see air(). */
export function hazeShown(l: Pick<LightingParams, "hazeDensity" | "fog">): HazeShown {
	if (l.fog.on) return l.fog.end < FOG_END_NONE ? "fog" : "none";
	return l.hazeDensity > 0 ? "atmosphere" : "none";
}

/**
 * The Sky light path view's tints, in the order skyVisibility sets them (see
 * webgpu.ts's skyPath): past the reach, the lighting cells, the coarse cells,
 * the maps' loop, and a blend of cells and maps. Made to find which pixels pay
 * for the maps: in a tall room, ceilings past the cells' ±64 studs did.
 * Okabe and Ito's: the blend purple, between the cells' blue and the maps'
 * vermillion.
 */
export const SKY_PATH_TINTS: readonly (readonly [readonly [number, number, number], string])[] = [
	[OKABE_ITO.skyBlue, "Open sky past the reach: no lookup"],
	[OKABE_ITO.blue, "Lighting cells: one lookup"],
	[OKABE_ITO.yellow, "Coarse cells: one lookup"],
	[OKABE_ITO.vermillion, "Sky maps: a lookup for each map"],
	[OKABE_ITO.reddishPurple, "Cells blending into the maps"],
];

/** Each view's number in the shaders. 1 to 3 were lighting modes, now switches. */
export const RENDER_MODE_CODE: Record<RenderMode, number> = {
	lit: 0,
	wireframe: 4,
	cost: 5,
	lights: 6,
	overdraw: 7,
	density: 8,
	sunMaps: 9,
	// The picture as ever, tinted by the way each pixel's sky share was found.
	skyPath: 0,
	// The picture as ever, tinted by the share of each pixel's colour reflected.
	reflections: 0,
	// The picture as ever, with the glow's rectangle outlined over it.
	glowArea: 0,
	// The picture as ever, tinted by the share of each pixel's light the haze took.
	haze: 0,
	// The place drawn as ever; the composite shows its glow alone (sharesComposite 5).
	glow: 0,
};

/**
 * How the heatmaps are drawn: by the 16-stud cells the lights are sorted
 * into, each its own colour, or blended between them, each light weighed by
 * how strongly it reaches.
 */
export type RenderHeat = "cells" | "linear";

export const RENDER_HEAT: readonly (readonly [RenderHeat, string])[] = [
	["linear", "Linear heat"],
	["cells", "Cubespots"],
];

export interface RenderSettings {
	mode: RenderMode;
	heat: RenderHeat;
	/** Each part of the picture, on or off: see renderFeatures.ts. */
	features: RenderFeatures;
	/** The preset last chosen: what the switches are counted against (RENDER_PRESETS' id). */
	preset: string;
	/** The lights near the camera drawn as wire shapes of their reach: see `gizmos.ts`. */
	lightRanges: boolean;
	/** The sun's cascades and the sky maps left as last drawn, to compare what they cost. */
	freezeShadows: boolean;
}

export const DEFAULT_RENDER: RenderSettings = {
	mode: "lit",
	heat: "linear",
	features: STUDIO_FEATURES,
	preset: "level-21",
	lightRanges: false,
	freezeShadows: false,
};

/**
 * The heatmaps' scales: a pixel's estimated work, in texture reads and light
 * tests, that shows white, and the lights reaching it that do.
 */
export const COST_FULL = 128;
export const LIGHTS_FULL = 8;

/** One frame's work, as the Rendering panel shows it. */
export interface RenderStats {
	/** Draw calls, instances drawn and their triangles, in the last frame. */
	draws: number;
	instances: number;
	triangles: number;
	/** Solid parts drawn by the camera's passes, of all of them; null with culling off. */
	culled?: { drawn: number; of: number } | null;
	/** Beams drawn, and particles alive, in the last frame. */
	beams: number;
	particles: number;
	/** Milliseconds of the page's time spent issuing the last frame. */
	cpu: number;
	/**
	 * Of `cpu`, where the renderer times them: Beams and particles simulated
	 * and sent to the GPU, and the parts culled against the view.
	 */
	cpuSteps?: { effects: number; culling: number; fx?: EffectSteps };
	/**
	 * Milliseconds of the GPU's time, by pass, where the browser can time
	 * them: the sun's and sky's maps, the place, and its glow and effects.
	 */
	gpu: { shadows: number; scene: number; post: number } | null;
	/** GPU memory the view holds, estimated from what it made: see gpuMemory.ts. */
	memory?: MemoryUse;
	/**
	 * Frames drawn since the view was made while the place has Neon or
	 * CrackedLava glowing and the glow is on, by how each laid its glow:
	 * added in the place's pass while moving, laid after the frame, or none
	 * (with why, the last time); and moving frames that drew no source.
	 */
	glowFrames?: GlowFrames;
	/**
	 * Frames drawn since the view was made with beams or particles in them,
	 * at half size and at full, while Particle resolution is Half or
	 * Automatic; and with Automatic, the last frame's cover estimate, in
	 * screens (EffectFrame.cover).
	 */
	particleFrames?: { half: number; full: number; cover?: number };
	/**
	 * The share of the screen, 0 to 1, the last frame's glow rectangle
	 * covered (see glowRect.ts): its passes ran inside it alone. 0 where it
	 * laid no glow; absent where the place has nothing glowing or the glow is off.
	 */
	glowArea?: number;
	/**
	 * A SketchbookEffect's per-part looks in the last page: slots handed out
	 * (of thirty); parts drawn as the page for want of one, and the looks
	 * refused (`over`, `overLooks`: past thirty distinct looks, what
	 * Properties should say); parts whose lines were stroked (their line
	 * controls not the edges' own whole lines), and their edges one stroke
	 * with a touching part's. Absent with no page, or with every part the page's.
	 */
	sketchStyles?: {
		looks: number;
		over: number;
		overLooks: number;
		stroked: number;
		joined: number;
	};
}

/** See RenderStats.glowFrames. */
export interface GlowFrames {
	moving: number;
	laidAfter: number;
	none: number;
	noSource: number;
	why: string;
}

/**
 * Overdraw: how many surfaces are drawn over a pixel, each adding one share
 * of this many, which shows white. Coloured by its logarithm, so 1, 2, 4,
 * 8, 16 and 32 lie evenly along the heatmaps' ramp.
 */
export const OVERDRAW_FULL = 32;

/**
 * Triangle density: a part's triangles per square stud of its box's surface,
 * by its logarithm from DENSITY_LOW, the ramp's start, to DENSITY_FULL,
 * white: so ¼, 1, 4, 16 and 64 lie evenly along it. The surface counts as no
 * less than a one-stud cube's six square studs, so a small Part's twelve
 * triangles stay cheap.
 */
export const DENSITY_LOW = 1 / 4;
export const DENSITY_FULL = 64;
export const DENSITY_LEAST_AREA = 6;
/** The least share a drawn part holds, so the composite never draws it black, as nothing. */
export const DENSITY_LEAST = 1 / 64;

/** Triangles per square stud of a box `size` studs across, as the shaders find it. */
export function triangleDensity(triangles: number, size: readonly number[]): number {
	const [x, y, z] = size;
	const area = 2 * (x * y + y * z + z * x);
	return triangles / Math.max(area, DENSITY_LEAST_AREA);
}

/**
 * The triangles a block of terrain or of its water is given to the density
 * view as. Its row is no box: it stands for a stud's cube at the block's
 * corner, whose six square studs (DENSITY_LEAST_AREA) the shaders divide by,
 * so its triangles against its own surface's area, times that.
 */
export function surfaceTriangles(mesh: {
	vertices: Float32Array;
	indices: Uint16Array | Uint32Array;
}): number {
	const had = surfaceKept.get(mesh.indices);
	if (had !== undefined) return had;
	const { vertices: v, indices } = mesh;
	let area = 0;
	for (let t = 0; t + 2 < indices.length; t += 3) {
		const a = indices[t] * 6;
		const b = indices[t + 1] * 6;
		const c = indices[t + 2] * 6;
		const ux = v[b] - v[a];
		const uy = v[b + 1] - v[a + 1];
		const uz = v[b + 2] - v[a + 2];
		const wx = v[c] - v[a];
		const wy = v[c + 1] - v[a + 1];
		const wz = v[c + 2] - v[a + 2];
		area += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
	}
	// At least one, which is under the ramp's start: WebGL2's shader takes 0 for no density view.
	const out = Math.max(1, (indices.length / 3 / Math.max(area, 1)) * DENSITY_LEAST_AREA);
	surfaceKept.set(mesh.indices, out);
	return out;
}
const surfaceKept = new WeakMap<object, number>();

/** A density's share of white, as the shaders find it. */
export function densityShare(density: number): number {
	const t =
		Math.log2(Math.max(density, 1e-6) / DENSITY_LOW) / Math.log2(DENSITY_FULL / DENSITY_LOW);
	return Math.min(1, Math.max(DENSITY_LEAST, t));
}

/** Where `n` surfaces lie on the heatmaps' ramp, as the composite finds it: 0 for one, 1 for OVERDRAW_FULL. */
export function overdrawShare(n: number): number {
	return Math.min(1, Math.max(0, Math.log2(Math.max(n, 1)) / Math.log2(OVERDRAW_FULL)));
}

/**
 * The Rendering panel as the place's shaders read it: the view
 * (RENDER_MODE_CODE's 0, 4 to 6), the switches' bits (featureBits), whether
 * the heatmaps are linear, and the view drawn over that: 0 none, 1 overdraw,
 * 2 triangle density, 3 the sun's maps, 4 the sky light path, 5 reflections,
 * 6 the glow's area, 7 the haze. Overdraw and density take the heatmaps'
 * path, the rest the picture's.
 */
export function renderDebug(render: RenderSettings): [number, number, number, number] {
	const view: Partial<Record<RenderMode, number>> = {
		overdraw: 1,
		density: 2,
		sunMaps: 3,
		skyPath: 4,
		reflections: 5,
		glowArea: 6,
		haze: 7,
	};
	const w = view[render.mode] ?? 0;
	const x = w >= 3 ? 0 : w > 0 ? RENDER_MODE_CODE.cost : RENDER_MODE_CODE[render.mode];
	return [x, featureBits(render.features), render.heat === "linear" ? 1 : 0, w];
}

/** The modes whose frame holds shares in red, for the composite to colour. */
export function sharesView(mode: RenderMode): boolean {
	return mode === "cost" || mode === "lights" || mode === "overdraw" || mode === "density";
}

/**
 * How the composite colours a frame of shares: 0 not at all, 1 the render
 * heatmap's ramp, 2 the same with black where nothing reaches (the lighting
 * heatmap), 3 overdraw's counts, 4 triangle density, shaded by the green.
 */
export function sharesComposite(mode: RenderMode): number {
	const code: Partial<Record<RenderMode, number>> = {
		cost: 1,
		lights: 2,
		overdraw: 3,
		density: 4,
		glow: 5,
	};
	return code[mode] ?? 0;
}

/** The modes the Heat style (Linear heat or Cubespots) changes. */
export function heatStyled(mode: RenderMode): boolean {
	return mode === "cost" || mode === "lights";
}

/**
 * The heatmaps' ramp, dark purple through blue and green to yellow: viridis at
 * nine points, which rises evenly in lightness and reads the same with any
 * common colour blindness, and in greyscale. The composite's heatColour
 * (renderViews.ts's HEAT_WGSL and HEAT_GLSL) and the legends' bars are both
 * written from these.
 */
export const HEAT_STOPS: readonly (readonly [number, readonly [number, number, number]])[] = [
	[0, [0.267, 0.004, 0.329]],
	[0.125, [0.278, 0.173, 0.478]],
	[0.25, [0.231, 0.322, 0.545]],
	[0.375, [0.173, 0.447, 0.557]],
	[0.5, [0.129, 0.569, 0.549]],
	[0.625, [0.157, 0.682, 0.502]],
	[0.75, [0.369, 0.788, 0.384]],
	[0.875, [0.678, 0.863, 0.188]],
	[1, [0.992, 0.906, 0.145]],
];
/** The lighting heatmap's colour where no light reaches: near black, below the ramp's start. */
export const HEAT_NONE: readonly [number, number, number] = [0.03, 0.03, 0.04];

/** The heatmaps' ramp at `h`, as the composite's heatColour draws it: see HEAT_STOPS. */
export function heatRamp(h: number): [number, number, number] {
	const t = Math.min(1, Math.max(0, h));
	let k = 0;
	while (k < HEAT_STOPS.length - 2 && t > HEAT_STOPS[k + 1][0]) k++;
	const [t0, a] = HEAT_STOPS[k];
	const [t1, b] = HEAT_STOPS[k + 1];
	const f = (t - t0) / (t1 - t0);
	return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * f) as [number, number, number];
}

/**
 * The sun's maps, in the Shadow maps view: each cascade's tint, then the
 * whole-place map's, then none (off every map, or no shadows); and the near
 * sky maps' box edge. Display colours, mixed SUN_MAP_MIX into the picture:
 * Okabe and Ito's, none a dark grey, so each reads with colour blindness.
 */
export const SUN_MAP_TINTS: readonly (readonly [number, number, number])[] = [
	OKABE_ITO.vermillion,
	OKABE_ITO.skyBlue,
	OKABE_ITO.blue,
	OKABE_ITO.yellow,
	[0.25, 0.25, 0.25],
];
export const SUN_MAP_MIX = 0.45;
export const NEAR_EDGE_TINT: readonly [number, number, number] = [1, 1, 1];

/**
 * A view's legend: a bar coloured as the composite colours it, its ticks
 * spread evenly along it, and what they count; or a key of swatches.
 */
export type RenderLegend =
	| { kind: "bar"; stops: string; ticks: string[]; caption: string }
	| { kind: "key"; items: { colour: string; label: string }[] };

/** A colour of the shaders' (0 to 1 a channel) as CSS: what the legends' swatches are painted. */
export const cssColour = (c: readonly number[]) =>
	`rgb(${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(" ")})`;

/** The heatmaps' ramp from `from` to its end, as a CSS gradient's stops: see HEAT_STOPS. */
function rampStops(from: number): string {
	return HEAT_STOPS.map(([t]) => `${cssColour(heatRamp(Math.max(from, t)))} ${t * 100}%`).join(
		", ",
	);
}

/** The ticks of a heatmap's bar: its full split in quarters, the last "or more". */
function fullTicks(full: number): string[] {
	return [0, 1, 2, 3, 4].map((k) => (k < 4 ? `${(full * k) / 4}` : `${full}+`));
}

/** The ticks of a share's bar, every quarter. */
const QUARTERS = ["0%", "25%", "50%", "75%", "100%"];

/** The haze view's caption, for what the place has to show. */
const HAZE_CAPTION: Record<HazeShown, string> = {
	atmosphere: "Light the Atmosphere's haze took",
	fog: "No Atmosphere: light Lighting's fog took",
	none: "No Atmosphere haze or fog: nothing tinted",
};

/**
 * What each view's colours mean: in the Rendering panel, and in the key over
 * the view (viewKey). `haze`: what the place has for the Atmosphere haze view.
 * Null for a view drawn in the place's own colours.
 */
export function renderLegend(
	mode: RenderMode,
	haze: HazeShown = "atmosphere",
): RenderLegend | null {
	if (mode === "cost") {
		return {
			kind: "bar",
			stops: rampStops(0),
			ticks: fullTicks(COST_FULL),
			caption: "Texture reads and light tests a pixel",
		};
	}
	if (mode === "lights") {
		// Black for none, below the ramp's start, as heatColour draws it.
		const none = cssColour(HEAT_NONE);
		return {
			kind: "bar",
			stops: `${none} 0%, ${none} 3%, ${cssColour(heatRamp(0))} 3%, ${rampStops(0)}`,
			ticks: fullTicks(LIGHTS_FULL),
			caption: "Lights reaching a pixel; black for none. Terrain's water takes none",
		};
	}
	if (mode === "reflections") {
		const [low, full] = REFLECT_RAMP.map(cssColour);
		return {
			kind: "bar",
			stops: `${low} 0%, ${full} 100%`,
			ticks: QUARTERS,
			caption: "Colour from reflections; untinted where none is read",
		};
	}
	if (mode === "haze") {
		// None at 0%: the picture as ever, as the tint fades out below 25%.
		const stops = HAZE_RAMP.map((c, k) => `${cssColour(c)} ${(k + 1) * 25}%`);
		return {
			kind: "bar",
			stops: ["rgb(128 128 128) 0%", ...stops].join(", "),
			ticks: QUARTERS,
			caption: HAZE_CAPTION[haze],
		};
	}
	if (mode === "glowArea") {
		return {
			kind: "key",
			items: [
				{
					colour: cssColour(GLOW_AREA_EDGE),
					label: "The glow's rectangle; none where nothing glows",
				},
			],
		};
	}
	if (mode === "overdraw") {
		const ticks: string[] = [];
		for (let n = 1; n <= OVERDRAW_FULL; n *= 2) ticks.push(n < OVERDRAW_FULL ? `${n}` : `${n}+`);
		return { kind: "bar", stops: rampStops(0), ticks, caption: "Surfaces a pixel; black for none" };
	}
	if (mode === "density") {
		const ticks: string[] = [];
		for (let d = DENSITY_LOW; d <= DENSITY_FULL; d *= 4)
			ticks.push(d < 1 ? "¼" : d < DENSITY_FULL ? `${d}` : `${d}+`);
		return {
			kind: "bar",
			stops: rampStops(DENSITY_LEAST),
			ticks,
			caption: "Triangles a square stud: of a part's box, of terrain's own surface",
		};
	}
	if (mode === "skyPath") {
		return {
			kind: "key",
			items: SKY_PATH_TINTS.map(([colour, label]) => ({ colour: cssColour(colour), label })),
		};
	}
	if (mode === "sunMaps") {
		const studs = (n: number) => n.toLocaleString("en-US");
		let from = 0;
		const items = SUN_CASCADES.map((far, k) => {
			const label = `Cascade ${k + 1}: ${studs(from)} to ${studs(far)} studs`;
			from = far;
			return { colour: cssColour(SUN_MAP_TINTS[k]), label };
		});
		const n = SUN_CASCADES.length;
		items.push(
			{ colour: cssColour(SUN_MAP_TINTS[n]), label: `Whole place: past ${studs(from)} studs` },
			{ colour: cssColour(SUN_MAP_TINTS[n + 1]), label: "None: no sun shadow" },
			{ colour: cssColour(NEAR_EDGE_TINT), label: `Near sky maps' edge: ${SKY_NEAR} studs out` },
		);
		return { kind: "key", items };
	}
	return null;
}

/** The views Roswaal's WebGL2 renderer does not draw: the picture as ever there. */
export const WEBGPU_ONLY_VIEWS: readonly RenderMode[] = [
	"skyPath",
	"reflections",
	"glowArea",
	"haze",
];

/** What the views without a legend show, for their key. */
const VIEW_NOTES: Partial<Record<RenderMode, string>> = {
	wireframe: "The edges of every part, of terrain and of its water",
	glow: "The glow alone, over black",
};

/** The key over the view: its name, its legend, and a line where it has no colours of its own. */
export interface ViewKey {
	title: string;
	legend: RenderLegend | null;
	note?: string;
}

/**
 * The key drawn over the view while a view is up, so a screenshot explains
 * itself: the view's name (with its heat style) and renderLegend's colours.
 * Null for Final output. `backend`: the renderer drawing, null if none yet.
 */
export function viewKey(
	render: Pick<RenderSettings, "mode" | "heat">,
	haze: HazeShown,
	backend: "WebGPU" | "WebGL2" | null,
): ViewKey | null {
	const { mode } = render;
	if (mode === "lit") return null;
	const name = RENDER_MODES.find(([m]) => m === mode)?.[1] ?? mode;
	const heat = heatStyled(mode) ? RENDER_HEAT.find(([h]) => h === render.heat)?.[1] : undefined;
	const title = heat ? `${name} · ${heat}` : name;
	if (backend === "WebGL2" && WEBGPU_ONLY_VIEWS.includes(mode))
		return { title, legend: null, note: "WebGPU only: not drawn here" };
	return { title, legend: renderLegend(mode, haze), note: VIEW_NOTES[mode] };
}

/**
 * Whether a map drawn at `drawn` still holds the slice `fresh` needs: the
 * sphere round the slice inside the map's circle, or else every corner of
 * the slice itself (its hull) inside the map's square, short of its edge by
 * what a lookup reads round its point. The map is square and the slice a
 * frustum: the sphere test alone sent an orbit's maps to be drawn again
 * while the slice was still well inside them. A 98-frame orbit drag 50
 * studs out at Level 21, the sun high, drew 70 maps by the sphere alone
 * round the slice's middle, and 19 by the corners with the map centred on
 * the point orbited (cascadeCentre; tests/motionbudget.test.ts).
 */
export function cascadeCovers(drawn: CascadeFit, fresh: CascadeFit): boolean {
	if (drawn.radius !== fresh.radius) return false;
	if (Math.hypot(fresh.x - drawn.sx, fresh.y - drawn.sy) + fresh.need <= drawn.radius) return true;
	const { hull, edge } = fresh;
	if (!hull || edge === undefined) return false;
	for (let i = 0; i < hull.length; i += 2)
		if (Math.abs(hull[i] - drawn.sx) > edge || Math.abs(hull[i + 1] - drawn.sy) > edge)
			return false;
	return true;
}

/**
 * Which sun cascades a frame draws, and the block the shaders then read.
 * While only the camera moves, a cascade whose map still holds its slice of
 * the view is not drawn again: the parts have not moved, so the map is as
 * right as a new one, and is read with the matrix it was drawn with. Drawing
 * the near one every frame, as before, cost a tablet much of a moving frame
 * and kept it hot. The place, the sun, or the cascades' reach or map size
 * changing draws them all.
 */
/**
 * How far textures are filtered at a slant: 4 samples, or 1 (none past the
 * mip's own) where the controller takes lighterDefaults. Read as a renderer
 * makes its samplers and texture arrays, so it is set before one starts.
 */
export const TEXTURE_FILTER = { anisotropy: 4 };

export class CascadeCadence {
	/**
	 * The most maps drawn in one frame while only the camera moves; the rest
	 * are read as last drawn and come in the frames after, nearest first.
	 * One where the GPU shares 4 GB or less (lowMemory: a Chromebook, whose
	 * orbit frames redrew about 1.4 maps each, Dec 2026); every map due
	 * elsewhere. The place, the sun or the reach changing draws them all.
	 */
	static perFrame = Number.POSITIVE_INFINITY;
	private key = "";
	private drawn: (CascadeFit | null)[] = [];

	/**
	 * `fresh`: the block for this frame's camera, and `fits`, where its maps
	 * stand; `last`: the block the shaders read now; `sun`: the sun's way.
	 * Null when nothing is to be drawn.
	 */
	next(
		fresh: Float32Array,
		fits: readonly CascadeFit[],
		last: Float32Array,
		sun: readonly number[],
		partsMoved: boolean,
	): { block: Float32Array; due: boolean[] } | null {
		const n = SUN_CASCADES.length;
		// The sun, the softness, the cascades' reach, the map's size or the shadows' fade: all again.
		// Not the soft cascade's matrix, which moves with the camera as theirs do.
		const key = `${sun.join(",")}|${Array.from(fresh.subarray(n * 16, SOFT_AT)).join(",")}|${fresh[SOFT_AT + 16]},${fresh[SOFT_AT + 18]},${fresh[SOFT_AT + 19]}|${fresh[FADE_AT]},${fresh[FADE_AT + 1]}`;
		const all = partsMoved || key !== this.key;
		this.key = key;
		// No maps (no place, or no sun shadow): the block as it is, when it changed.
		if (fits.length < n) {
			this.drawn = [];
			return all ? { block: fresh.slice(), due: SUN_CASCADES.map(() => true) } : null;
		}
		let left = all ? Number.POSITIVE_INFINITY : CascadeCadence.perFrame;
		const due = fits.map((fit, k) => {
			const drawn = this.drawn[k];
			// A map never drawn is drawn now, whatever the limit: nothing else to read.
			if (!drawn) return true;
			if (!(all || !cascadeCovers(drawn, fit)) || left <= 0) return false;
			left--;
			return true;
		});
		if (!due.some(Boolean)) return null;
		const block = fresh.slice();
		due.forEach((drawn, k) => {
			if (drawn) {
				this.drawn[k] = fits[k];
				return;
			}
			if (k === n) {
				// The soft cascade: its matrix and texel as last drawn.
				block.set(last.subarray(SOFT_AT, SOFT_AT + 16), SOFT_AT);
				block[SOFT_AT + 17] = last[SOFT_AT + 17];
				block[SOFT_AT + 20] = last[SOFT_AT + 20];
				return;
			}
			block.set(last.subarray(k * 16, k * 16 + 16), k * 16);
			block[n * 16 + 4 + k] = last[n * 16 + 4 + k];
		});
		return { block, due };
	}
}
