/**
 * The Place Editor's settings, declared for Settings to draw, and typed for the
 * code that reads them.
 *
 * Each was a field of the editor's `Preferences` before the viewer was an
 * extension; `legacy` names it, so the first read carries it over.
 */

import { windowsOnArm } from "../../app/windowsOnArm.js";
import type { SettingGroup } from "../manifest.js";
import type { AntialiasMode } from "./app/viewport/antialias.js";
import { levelLabel, ROSWAAL_TOP } from "./app/viewport/levels.js";
import {
	GIZMO_CUSTOM_DEFAULT,
	GIZMO_EDGES,
	GIZMO_PRESETS,
	type GizmoEdges,
	type GizmoPreset,
	gizmoCustomValid,
	gizmoRecoloured,
	gizmoSwatches,
} from "./gizmoColours.js";
import { lowMemory } from "./touch.js";

/** The place's selection outline, by name, in CSS pixels. */
export const OUTLINE_WIDTHS = { thin: 2, medium: 3.5, thick: 5 } as const;
export type OutlineWidth = keyof typeof OUTLINE_WIDTHS;

/**
 * What the selection outline is drawn round: the picked parts' shape on the
 * screen, a box square to the picked thing's own axes (a part's CFrame, a
 * Model's pivot), or a box square to the world. The box on its own axes is
 * what was drawn before 1.1.0-rc.27.
 */
export const OUTLINE_MODES = [
	{ value: "silhouette", label: "Shape" },
	{ value: "axis", label: "Box" },
	{ value: "world", label: "World box" },
] as const;
export type OutlineMode = (typeof OUTLINE_MODES)[number]["value"];

/** What draws the place in 3D, by name. */
export const VIEWPORT_RENDERERS = [
	{ value: "auto", label: "Automatic" },
	{ value: "webgpu", label: "WebGPU" },
	{ value: "webgl2", label: "WebGL2" },
] as const;
export type ViewportRenderer = (typeof VIEWPORT_RENDERERS)[number]["value"];

/**
 * How often the place is drawn, at most, while it moves: frames a second, the
 * display's own rate, or as fast as it will go. It is drawn only when it
 * changes either way.
 */
export const VIEWPORT_FRAME_RATES = [
	{ value: "24", label: "24" },
	{ value: "30", label: "30" },
	{ value: "40", label: "40" },
	{ value: "60", label: "60" },
	{ value: "120", label: "120" },
	{ value: "144", label: "144" },
	{ value: "165", label: "165" },
	{ value: "180", label: "180" },
	{ value: "240", label: "240" },
	{ value: "vsync", label: "VSync" },
	{ value: "steady", label: "Steady" },
	{ value: "unlimited", label: "Unlimited" },
] as const;
export type ViewportFrameRate = (typeof VIEWPORT_FRAME_RATES)[number]["value"];

/**
 * Quality: Automatic, or a level, as Studio's QualityLevel. Each level sets
 * the Rendering panel's switches, how far parts are drawn, the sun's shadows,
 * and, where those are Automatic, the render scale and antialiasing.
 */
export const VIEWPORT_QUALITIES = [
	{ value: "auto", label: "Automatic" },
	...Array.from({ length: ROSWAAL_TOP }, (_, i) => {
		const level = ROSWAAL_TOP - i;
		return { value: String(level), label: levelLabel(level) };
	}),
] as const;
export type ViewportQuality = "auto" | `${number}`;

/**
 * How many of the screen's pixels the place is drawn at, across and down:
 * 75% is a little over half the pixels. The quality level does not set it:
 * Automatic, which did, was taken out in 1.1.0, and a saved one reads as
 * Native, the default.
 */
export const VIEWPORT_RENDER_SCALES = [
	{ value: "dynamic", label: "Dynamic" },
	{ value: "native", label: "Native" },
	{ value: "150", label: "150%" },
	{ value: "100", label: "100%" },
	{ value: "75", label: "75%" },
	{ value: "50", label: "50%" },
] as const;
export type ViewportRenderScale = (typeof VIEWPORT_RENDER_SCALES)[number]["value"];

/**
 * Render scale's labels on a screen of `ratio` device pixels to the page's:
 * Native with what it comes to here (200% on a Retina screen, 100% on an
 * ordinary one; at most 200%, as the view draws no more), and a share past
 * it marked, as it draws Native. "Retina" only where `apple` says the screen
 * is Apple's, whose word it is.
 */
export function renderScaleLabels(ratio: number, apple: boolean): Record<string, string> {
	const native = Math.min(2, ratio > 0 ? ratio : 1);
	const percent = Math.round(native * 100);
	const out: Record<string, string> = {
		native: `Native (${percent}%${apple && native >= 2 ? ", Retina" : ""})`,
	};
	for (const choice of VIEWPORT_RENDER_SCALES) {
		const share = Number(choice.value) / 100;
		if (Number.isFinite(share) && share > native + 1e-6)
			out[choice.value] = `${choice.label} (draws Native here)`;
	}
	return out;
}

/** Upscaling: the frame brought up to the screen's own pixels by the renderer, or stretched by the browser. */
export const VIEWPORT_UPSCALES = [
	{ value: "off", label: "Off" },
	{ value: "still", label: "When still" },
	{ value: "always", label: "Always" },
] as const;
export type ViewportUpscale = (typeof VIEWPORT_UPSCALES)[number]["value"];
export const VIEWPORT_LAMP_RESOLUTIONS = [
	{ value: "full", label: "Full" },
	{ value: "half", label: "Half" },
	{ value: "quarter", label: "Quarter" },
] as const;

/** Light object grid: light objects from cascades of cells round the camera, the finest as set. */
export const VIEWPORT_LIGHT_GRIDS = [
	{ value: "auto", label: "Automatic" },
	{ value: "off", label: "Off" },
	{ value: "4", label: "4 studs" },
	{ value: "8", label: "8 studs" },
	{ value: "16", label: "16 studs" },
	{ value: "32", label: "32 studs" },
] as const;

/** Bloom resolution: Neon's glow and BloomEffect, the quality level's or as set. */
export const VIEWPORT_BLOOM_RESOLUTIONS = [
	{ value: "auto", label: "Automatic" },
	{
		value: "full",
		label: "Full",
		negative:
			"About 10 ms a frame slower than Automatic on an iPad Pro (A12X) at Native (Dec 2026).",
	},
	{ value: "half", label: "Half" },
	{ value: "quarter", label: "Quarter" },
] as const;

/** Shadow map size: the sun's maps, texels a side, the quality level's or as set. */
export const VIEWPORT_SHADOW_MAPS = [
	{ value: "auto", label: "Automatic" },
	{ value: "512", label: "512" },
	{ value: "1024", label: "1,024" },
	{ value: "2048", label: "2,048" },
	{ value: "4096", label: "4,096" },
] as const;

/** Sky light resolution: the sky's share worked out at every pixel, or at fewer. */
/** Sun shadow resolution: the sun's shadow at every pixel, or at half and read back. */
export const VIEWPORT_SUN_RESOLUTIONS = [
	{ value: "full", label: "Full" },
	{
		value: "half",
		label: "Half",
		negative:
			"Slower on an iPad Pro (A12X): its pass added 0.6 ms a frame and saved nothing (Dec 2026).",
	},
] as const;

/** Shadow map precision: the sun's and sky's shadow maps at 32 bits a texel, or 16; Automatic 16 on a touch screen. */
export const VIEWPORT_SKY_PRECISIONS = [
	{ value: "auto", label: "Automatic" },
	{ value: "full", label: "Full" },
	{ value: "half", label: "Half" },
] as const;

export const VIEWPORT_SKY_RESOLUTIONS = [
	{ value: "full", label: "Full" },
	{ value: "half", label: "Half" },
	{ value: "quarter", label: "Quarter" },
] as const;

/** Ambient lighting: the sky's share from the lighting cells, from the maps at every pixel, or the device's. */
export const VIEWPORT_AMBIENT_LIGHTING = [
	{ value: "auto", label: "Automatic" },
	{ value: "realtime", label: "Realtime" },
	{ value: "grid", label: "Grid" },
] as const;

/** Sky light reach: how far from the camera the sky's shade is looked up; past it, open sky. */
export const VIEWPORT_SKY_REACHES = [
	{ value: "auto", label: "Automatic" },
	{ value: "128", label: "128 studs" },
	{ value: "192", label: "192 studs" },
	{ value: "256", label: "256 studs" },
	{ value: "512", label: "512 studs" },
	{ value: "unlimited", label: "Unlimited" },
] as const;

/** Particle resolution: beams and particles at the frame's pixels or half across and down, or half while they cover much of the screen. */
export const VIEWPORT_PARTICLE_RESOLUTIONS = [
	{ value: "auto", label: "Automatic" },
	{ value: "full", label: "Full" },
	{ value: "half", label: "Half" },
] as const;

/** Particle animation rate: the effects' frames with the camera still, every display frame or fewer. */
export const VIEWPORT_STILL_FRAMES = [
	{ value: "auto", label: "Automatic" },
	{ value: "full", label: "Full" },
	{ value: "half", label: "Half" },
	{ value: "third", label: "Third" },
	{ value: "quarter", label: "Quarter" },
] as const;

/** Surface reflection accuracy: the place round the camera drawn following it, or kept on a grid. */
export const VIEWPORT_REFLECTION_UPDATES = [
	{ value: "auto", label: "Automatic" },
	{ value: "follow", label: "Exact" },
	{ value: "32", label: "32-stud grid" },
	{ value: "64", label: "64-stud grid" },
	{ value: "128", label: "128-stud grid" },
] as const;

/** Texture resolution: the material textures read at their own size, or smaller. */
/** Depth path (test): measured per device, or set: see depthChoice.ts. */
export const VIEWPORT_DEPTH_PATHS = [
	{ value: "auto", label: "Automatic" },
	{ value: "full", label: "Full" },
	{ value: "lean", label: "Lean" },
] as const;

/** Texture compression: Decals and Textures as ASTC where the GPU reads it, or never. */
export const VIEWPORT_TEXTURE_COMPRESSIONS = [
	{ value: "auto", label: "Automatic" },
	{ value: "off", label: "Off" },
] as const;

export const VIEWPORT_TEXTURE_RESOLUTIONS = [
	{ value: "full", label: "Full" },
	{ value: "half", label: "Half" },
	{ value: "quarter", label: "Quarter" },
] as const;

/**
 * Antialiasing: the quality level's, or a mode (see antialias.ts). MSAA's
 * values are its counts, as canary.7's 4× was stored.
 */
export const VIEWPORT_ANTIALIAS = [
	{ value: "auto", label: "Automatic" },
	{ value: "off", label: "Off" },
	{ value: "fxaa", label: "FXAA" },
	{ value: "smaa", label: "SMAA" },
	{ value: "2", label: "MSAA 2×" },
	{ value: "4", label: "MSAA 4×" },
	{ value: "8", label: "MSAA 8×" },
	{ value: "taa", label: "Still-frame TAA" },
] as const;

/** A setting's value as the view's mode; Automatic, none. */
export function antialiasSetting(value: string | undefined): AntialiasMode | undefined {
	if (value === "2" || value === "4" || value === "8") return `msaa${value}`;
	if (value === "off" || value === "fxaa" || value === "smaa" || value === "taa") return value;
	return undefined;
}
export type ViewportAntialias = (typeof VIEWPORT_ANTIALIAS)[number]["value"];

/** The settings as the viewer reads them. */
export interface PlaceEditorSettings {
	renderer: ViewportRenderer;
	quality: ViewportQuality;
	frameRate: ViewportFrameRate;
	renderScale: ViewportRenderScale;
	upscale: ViewportUpscale;
	/** Fewer pixels while the camera moves fast: see motionScale.ts. */
	motionResolution: boolean;
	/** Savings taken at any level while frames do not fit: see dynamicScale.ts's DynamicSavings. */
	dynamicOptimization: boolean;
	/** Light objects' resolution: see depthChoice.ts's lampMode. */
	lampResolution: "full" | "half" | "quarter";
	/** Light objects from a grid round the camera, its finest cell: see view.ts's lightGridCell. */
	lightGrid: "auto" | "off" | "4" | "8" | "16" | "32";
	/** Scene reflections following the camera, or kept on a grid: see view.ts's reflectionGrid. */
	reflectionUpdates: "auto" | "follow" | "32" | "64" | "128";
	/** Effects' frames with the camera still, every display frame or fewer: see view.ts's stillSkip. */
	stillFrames: "auto" | "full" | "half" | "third" | "quarter";
	/** Beams and particles at half size, or Automatic while they cover much of the screen: see particleAuto.ts. */
	particleResolution: "auto" | "full" | "half";
	/** The sky's share at fewer pixels: see the controller's skyModeNow. */
	skyResolution: "full" | "half" | "quarter";
	/** The sun's shadow at half size: see WebGpuView.setSunMode. */
	sunShadowResolution: "full" | "half";
	/** The sky's maps at 16 bits: see WebGpuView.skyHalf. Automatic is Half on a touch screen. */
	skyMapPrecision: "auto" | "full" | "half";
	/** Choices that slowed tested devices shown in Settings and the Rendering panel. */
	showNegativeImpact: boolean;
	/** The sky's share from the lighting cells or the maps: see view.ts's ambientGrid. */
	ambientLighting: "auto" | "realtime" | "grid";
	/** How far from the camera the sky's shade is looked up: see view.ts's skyLightReach. */
	skyReach: "auto" | "128" | "192" | "256" | "512" | "unlimited";
	/** Neon's glow and BloomEffect: see ViewQuality.glowHalf and glowCoarse. */
	bloomResolution: "auto" | "full" | "half" | "quarter";
	/** The sun's shadow maps, texels a side, or the quality level's. */
	shadowMapSize: "auto" | "512" | "1024" | "2048" | "4096";
	/** The material textures read at their own size, or one or two mip levels smaller. */
	textureResolution: "full" | "half" | "quarter";
	/** Decals and Textures compressed to ASTC where the GPU reads it: see WebGpuView.compressImage. */
	textureCompression: "auto" | "off";
	/** The depth path measured per device, or set (a test): see depthChoice.ts. */
	depthPath: "auto" | "full" | "lean";
	/** Stored as `antialiasing`: 1.1.0-canary.6 saved `antialias` as "4" for everyone. */
	antialiasing: ViewportAntialias;
	outlineWidth: OutlineWidth;
	/** What the outline is drawn round: see OUTLINE_MODES. */
	outlineMode: OutlineMode;
	/** The outline shows through what is in front of it. Off by default from 1.1.0-rc.27. */
	outlineThrough: boolean;
	/** Alt and a click picks one Model further in each time, rather than the part. */
	altClickSteps: boolean;
	/** Fit all frames the Terrain with the parts. */
	fitTerrain: boolean;
	/** What is sketched and sculpted listed under the place in DataModel: see `app/sketches/rows.ts`. */
	besideRows: boolean;
	/** Edit Pivot carries on after Select, rather than being turned off by it. */
	keepPivotEdit: boolean;
	/** How large the handles are drawn, 0.1 to 10 times: see GIZMO_SIZES. */
	gizmoSize: string;
	/** The colours of the handles, outlines and other marks: a preset, or Custom. See gizmoColours.ts. */
	gizmoColours: GizmoPreset;
	/** Custom's colours, as gizmoCustomValid reads them. */
	gizmoCustom: string;
	/** What is drawn round the marks: see GizmoEdge. */
	gizmoEdges: GizmoEdges;
	/** See-through Glass hides the see-through parts behind it, as Studio's does. */
	glassHides: boolean;
	/** The place's own post effects are drawn. */
	postEffects: boolean;
}

/** Gizmo size's steps: 0.1 to 10 times, a tenth apart. */
export const GIZMO_SIZES: readonly string[] = Array.from({ length: 100 }, (_, k) =>
	((k + 1) / 10).toFixed(1),
);

/** The handles' size a stored Gizmo size gives: 1 for none, or one not offered. */
export function gizmoScale(value: string | undefined): number {
	return value !== undefined && GIZMO_SIZES.includes(value) ? Number(value) : 1;
}

/** Settings › Place Editor › Graphics: how a place is drawn. */
export const SCENE_VIEW: readonly SettingGroup[] = [
	{
		title: "Renderer",
		settings: [
			{
				key: "showNegativeImpact",
				title: "Show slower choices",
				help: "Choices that ran slower on devices we tested.",
				words: ["negative impact", "advanced", "hidden choices"],
				detail: "Each one says what it did. Yours may differ.",
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
			{
				key: "renderer",
				legacy: "viewportRenderer",
				title: "Renderer",
				help: "Automatic uses WebGPU if your browser has it, or WebGL2.",
				words: ["WebGPU", "WebGL", "graphics card"],
				detail: "WebGPU is faster and draws more effects.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_RENDERERS,
			},
			{
				key: "quality",
				title: "Quality",
				help: "Higher looks better and runs slower.",
				words: ["graphics level", "low", "high", "faster", "slow", "lag"],
				asked: "Graphics quality",
				detail:
					"Sets distance, shadows and effects together. Automatic follows how fast your device draws. Levels 22 to 25 add extra detail.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_QUALITIES,
			},
			{
				key: "frameRate",
				legacy: "viewportFrameRate",
				title: "Frame rate limit",
				help: "The most frames drawn each second.",
				words: ["fps", "hz", "vsync", "smooth", "battery"],
				detail:
					"VSync matches your screen. Steady drops to an even slower rate if your device can't keep up. Unlimited has no limit, and uses the most power.",
				type: "choice",
				default: "vsync",
				choices: VIEWPORT_FRAME_RATES,
			},
			{
				key: "renderScale",
				title: "Render scale",
				help: "Lower is faster and softer.",
				words: ["resolution", "native", "blurry", "faster"],
				detail:
					"Native uses every pixel your screen has. Dynamic lowers it when your device can't keep up, and raises it again when it can.",
				type: "choice",
				// Dynamic where the GPU shares 4 GB or less: a Chromebook's HD 400
				// took 28 ms on an empty place at 100%, and Native there is 125%.
				// And on a Windows laptop on Arm: read each time, as the browser says
				// which that is only after the page is up.
				get default() {
					return lowMemory() || windowsOnArm() ? "dynamic" : "native";
				},
				choices: VIEWPORT_RENDER_SCALES,
				labels: () =>
					renderScaleLabels(
						typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
						typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent),
					),
			},
			{
				key: "upscale",
				title: "Upscaling",
				help: "Sharpens the picture when Render scale is below Native.",
				words: ["sharpen", "blurry"],
				detail: "When still sharpens it once you stop moving. Needs WebGPU.",
				type: "choice",
				default: "off",
				choices: VIEWPORT_UPSCALES,
			},
			{
				key: "motionResolution",
				title: "Lower resolution while moving",
				help: "Softer in fast moves, sharp again once you slow down.",
				words: ["blurry", "fast", "flying"],
				detail: "Keeps tablets cooler. Needs WebGPU.",
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
			{
				key: "dynamicOptimization",
				title: "Dynamic optimization",
				help: "Trims small details when your device can't keep up.",
				words: ["slow", "lag", "automatic"],
				detail:
					"Lights, sky light and bloom soften first, and come back when there is room. Needs WebGPU.",
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
			{
				key: "lampResolution",
				title: "Light detail",
				help: "For PointLights, SpotLights and SurfaceLights.",
				words: ["lamps", "point light", "spot light"],
				detail: "Lower helps where many lights overlap. Only used when Light grid is Off.",
				type: "choice",
				default: "full",
				choices: VIEWPORT_LAMP_RESOLUTIONS,
			},
			{
				key: "lightGrid",
				title: "Light grid",
				help: "Works lights out in blocks of studs. Faster with many lights.",
				words: ["voxel", "many lights", "blocks"],
				detail:
					"Smaller cells are sharper. Off is sharpest, and slowest. Automatic follows the place's LightingStyle, and uses 4 studs on a touch screen.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_LIGHT_GRIDS,
			},
			{
				key: "ambientLighting",
				title: "Ambient lighting",
				help: "How soft shade from the sky is worked out.",
				words: ["shade", "ambient occlusion", "corners"],
				detail:
					"Grid is much faster. Realtime is sharper far away. Automatic is Grid on a touch screen.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_AMBIENT_LIGHTING,
			},
			{
				key: "skyReach",
				title: "Sky shade distance",
				help: "How far away roofs and rooms are shaded.",
				words: ["ambient", "shadow distance"],
				detail: "Shorter is faster. Automatic is 512 studs, and Unlimited from Level 24.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_SKY_REACHES,
			},
			{
				key: "skyResolution",
				title: "Sky shade detail",
				help: "Lower is faster and softer.",
				words: ["ambient", "resolution"],
				detail: "Helps most on tablets. Needs WebGPU.",
				type: "choice",
				default: "full",
				choices: VIEWPORT_SKY_RESOLUTIONS,
			},
			{
				key: "sunShadowResolution",
				title: "Sun shadow detail",
				help: "Half makes shadow edges a little softer.",
				words: ["shadows", "shadow resolution"],
				detail: "Full is sharpest. Needs WebGPU.",
				type: "choice",
				default: "full",
				choices: VIEWPORT_SUN_RESOLUTIONS,
			},
			{
				key: "skyMapPrecision",
				title: "Shadow map precision",
				help: "Half uses half the memory for shadows.",
				words: ["shadows", "memory", "16 bit"],
				detail:
					"Saves about 75 MB. Shadows may shift slightly in very large places. Automatic is Half on a touch screen or with 4 GB of memory or less. Changing it restarts the view.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_SKY_PRECISIONS,
			},
			{
				key: "bloomResolution",
				title: "Bloom detail",
				help: "For Neon's glow and BloomEffect.",
				words: ["glow", "neon"],
				detail: "Quarter is a little softer, and fastest. Automatic follows Quality.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_BLOOM_RESOLUTIONS,
			},
			{
				key: "shadowMapSize",
				title: "Sun shadow sharpness",
				help: "Larger is sharper, and uses more memory.",
				words: ["shadows", "shadow resolution", "blocky"],
				detail: "4,096 uses about 192 MB. Automatic follows Quality.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_SHADOW_MAPS,
			},
			{
				key: "stillFrames",
				title: "Particle animation rate",
				help: "How smoothly effects move while the camera is still.",
				words: ["fire", "smoke", "effects", "battery"],
				detail:
					"Lower keeps tablets cooler. Automatic is Half on a touch screen, and Full on a computer.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_STILL_FRAMES,
			},
			{
				key: "particleResolution",
				title: "Particle detail",
				help: "For particles and beams.",
				words: ["fire", "smoke", "beams", "effects"],
				detail: "Half is faster when smoke or sparks fill the screen. Automatic uses it only then.",
				type: "choice",
				default: "full",
				choices: VIEWPORT_PARTICLE_RESOLUTIONS,
			},
			{
				key: "reflectionUpdates",
				title: "Reflection accuracy",
				help: "How closely reflections follow the camera.",
				words: ["shiny", "metal"],
				detail:
					"Exact updates as you move, and costs the most. A larger grid updates less often. Automatic is Exact on a computer, and 64 studs on a touch screen.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_REFLECTION_UPDATES,
			},
			{
				key: "textureResolution",
				title: "Texture detail",
				help: "For materials, Decals and Textures.",
				words: ["materials", "decals", "blurry", "memory"],
				detail:
					"Lower can be faster on weaker devices. It doesn't save memory. On WebGL2, materials only.",
				type: "choice",
				default: "full",
				choices: VIEWPORT_TEXTURE_RESOLUTIONS,
			},
			{
				key: "textureCompression",
				title: "Texture compression",
				help: "Uses less memory for Decals and Textures.",
				words: ["decals", "memory"],
				detail:
					"A quarter of the memory on devices that support it, such as Apple's. Needs WebGPU. Changing it restarts the view.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_TEXTURE_COMPRESSIONS,
			},
			{
				key: "depthPath",
				title: "Depth path (test)",
				help: "For testing. Leave on Automatic.",
				words: ["debug"],
				detail: "Automatic times both ways on your device and keeps the faster. Needs WebGPU.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_DEPTH_PATHS,
			},
			{
				key: "antialiasing",
				title: "Antialiasing",
				help: "Smooths jagged edges.",
				words: ["aa", "msaa", "smooth edges", "jagged"],
				detail:
					"FXAA is fastest and softest, SMAA is sharper, and MSAA costs the most. Still-frame TAA smooths only once you stop moving. Automatic follows Quality.",
				type: "choice",
				default: "auto",
				choices: VIEWPORT_ANTIALIAS,
			},
		],
	},
	{
		title: "Transparency",
		settings: [
			{
				key: "glassHides",
				legacy: "glassHides",
				title: "Glass hides see-through parts",
				help: "Off, they show through it.",
				words: ["see through", "window"],
				type: "boolean",
				default: true,
				on: "On",
				off: "Off",
			},
		],
	},
	{
		title: "Post effects",
		settings: [
			{
				key: "postEffects",
				legacy: "postEffects",
				title: "Post effects",
				help: "The place's own ColorCorrection and Blur.",
				words: ["color correction", "colour correction", "blur", "filter"],
				type: "boolean",
				default: true,
				on: "On",
				off: "Off",
			},
		],
	},
];

/** What concerns editing a place in the 3D view: Settings › Place Editor › Editing, and Gizmos. */
export const PLACE_EDITING: readonly SettingGroup[] = [
	{
		title: "Selection",
		settings: [
			{
				key: "outlineWidth",
				legacy: "outlineWidth",
				title: "Outline width",
				help: "Around what is selected.",
				words: ["selection", "thick", "border"],
				type: "choice",
				default: "medium",
				choices: [
					{ value: "thin", label: "Thin" },
					{ value: "medium", label: "Medium" },
					{ value: "thick", label: "Thick" },
				],
			},
			{
				key: "outlineMode",
				title: "Outline shape",
				help: "What the outline follows.",
				words: ["selection", "border"],
				detail:
					"Shape traces the edge of what is selected. Box turns with it. World box stays square to the world.",
				type: "choice",
				default: "axis",
				choices: OUTLINE_MODES,
			},
			{
				key: "outlineThrough",
				legacy: "outlineThrough",
				title: "See outline through parts",
				help: "Shows it behind other parts.",
				words: ["selection", "behind", "x-ray"],
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
			{
				key: "altClickSteps",
				legacy: "altClickSteps",
				title: "Step into Models",
				help: "Each long press{{ or Alt-click}} goes a Model deeper. Off, it picks the part.",
				words: ["select", "inside a model", "long press", "alt click"],
				detail: "{{Ctrl+Alt-click (Cmd+Option on a Mac) always adds the part.}}",
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
		],
	},
	{
		title: "DataModel",
		settings: [
			{
				key: "besideRows",
				title: "Sketches and Sculptures in DataModel",
				help: "Lists them under the place.",
				words: ["explorer", "notes", "drawings", "layers", "shapes", "tree"],
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
		],
	},
	{
		title: "Camera",
		settings: [
			{
				key: "fitTerrain",
				title: "Fit All includes Terrain",
				help: "Off, it frames your parts alone.",
				words: ["frame", "home", "camera"],
				type: "boolean",
				default: true,
				on: "On",
				off: "Off",
			},
		],
	},
	{
		title: "Handles",
		settings: [
			{
				key: "gizmoSize",
				title: "Gizmo size",
				help: "For Move, Rotate, Scale and Pivot.",
				words: ["handle size", "arrows", "bigger handles"],
				detail: "Larger handles are easier to grab.",
				type: "choice",
				slider: true,
				default: "1.0",
				choices: GIZMO_SIZES.map((value) => ({ value, label: `${Number(value)}×` })),
			},
			{
				key: "gizmoColours",
				title: "Gizmo colours",
				help: "For handles, outlines, axes and other marks over a place.",
				words: ["gizmo colors", "colour blind", "color blind", "arrows", "handles"],
				type: "choice",
				default: "standard",
				choices: GIZMO_PRESETS,
			},
			{
				key: "gizmoCustom",
				title: "Each colour",
				help: "Press one to change it. That makes a Custom set.",
				words: ["gizmo colors", "custom colours", "handles"],
				asked: "Each gizmo colour",
				type: "colours",
				default: GIZMO_CUSTOM_DEFAULT,
				valid: gizmoCustomValid,
				swatches: gizmoSwatches,
				picked: gizmoRecoloured,
				editor: () =>
					import("./settings/GizmoColours.jsx").then((m) => ({ default: m.GizmoColours })),
			},
			{
				key: "gizmoEdges",
				title: "Gizmo edges",
				help: "The thin line round handles, outlines and other marks.",
				words: ["gizmo outline", "handles", "contrast"],
				detail:
					"On Light, white and pale marks keep a dark edge, and so does High contrast. A white held handle has one on None too.",
				type: "choice",
				default: "dark",
				choices: GIZMO_EDGES,
			},
			{
				key: "keepPivotEdit",
				title: "Keep Pivot on after Select",
				help: "Pivot carries on when you go back to Move or Rotate.",
				words: ["Edit Pivot", "origin"],
				type: "boolean",
				default: false,
				on: "On",
				off: "Off",
			},
		],
	},
];
