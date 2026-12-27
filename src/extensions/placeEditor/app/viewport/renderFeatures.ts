/**
 * The Rendering panel's switches: each part of the picture on its own, the
 * ten steps a frame is built in, and the presets. Off leaves a part out of
 * the view only; the place is untouched.
 *
 * A switch takes effect in one of three ways: in the lighting the view is
 * given (`litFor`: the sun, the sky's light, Ambient, shadows' softness, the
 * air and the post effects), as a bit the shaders read (`featureBits`), or as
 * a pass the renderer draws or leaves out (images, see-through parts, the sky,
 * glow, beams and particles).
 */

import { type LightingParams, overcastLight } from "../../core/lighting.js";
import { cloudsAsDrawn } from "./clouds.js";
import {
	FIXES_LEVEL,
	levelLabel,
	REALTIME_REFLECTIONS,
	ROSWAAL_TOP,
	STUDIO_TOP,
} from "./levels.js";
import { mistAsDrawn } from "./mist.js";
import { weatherAsDrawn } from "./weather.js";

export interface RenderFeatures {
	matTextures: boolean;
	matGrain: boolean;
	smoothMeshes: boolean;
	neonFaces: boolean;
	images: boolean;
	seeThrough: boolean;
	sun: boolean;
	skyFill: boolean;
	ambient: boolean;
	highlights: boolean;
	skyReflections: boolean;
	sceneReflections: boolean;
	sunShadows: boolean;
	farShadows: boolean;
	softEdges: boolean;
	sunThroughThin: boolean;
	simpleSunShadows: boolean;
	reflImagesTest: boolean;
	runsJoinedTest: boolean;
	imagesByTextureTest: boolean;
	dofDepthTest: boolean;
	dofSlightTest: boolean;
	dofOverTest: boolean;
	strokesTightTest: boolean;
	oilSmallTest: boolean;
	oilHalfTest: boolean;
	paintRestTest: boolean;
	hdr32Test: boolean;
	particlesGpuTest: boolean;
	gridOnceTest: boolean;
	gridOnlyTest: boolean;
	gridNarrowTest: boolean;
	terrainGridTest: boolean;
	bareShadersTest: boolean;
	restWaterTest: boolean;
	waterSwitchesTest: boolean;
	glowInViewTest: boolean;
	smallPartsTest: boolean;
	skyAtOnceTest: boolean;
	skyShadows: boolean;
	nearSkyMaps: boolean;
	thinParts: boolean;
	skyThroughWalls: boolean;
	pointLights: boolean;
	spotLights: boolean;
	surfaceLights: boolean;
	lightHighlights: boolean;
	fullResLamps: boolean;
	neonGlow: boolean;
	lavaGlow: boolean;
	lavaHalo: boolean;
	beams: boolean;
	particles: boolean;
	sky: boolean;
	skyImages: boolean;
	sunImage: boolean;
	clouds: boolean;
	cloudDetail: boolean;
	atmosphere: boolean;
	fog: boolean;
	mist: boolean;
	bloom: boolean;
	colourCorrection: boolean;
	blur: boolean;
	depthOfField: boolean;
	frustumCulling: boolean;
	farLightGrid: boolean;
	occlusionCulling: boolean;
	thinWallsBlockSky: boolean;
	texturedGrass: boolean;
	highlightObjects: boolean;
	seeThroughHighlights: boolean;
}

export type FeatureKey = keyof RenderFeatures;

/** A switch: its label, the step it belongs to (0: none), what it does, and the switch it sits under. */
export interface FeatureInfo {
	key: FeatureKey;
	label: string;
	step: number;
	hint: string;
	parent?: FeatureKey;
	/** A Roswaal fix: a change from Studio's picture on purpose, off to begin with. */
	fix?: boolean;
	/** Off at every quality level, and turned on by hand: where it is faster in some places only. */
	optIn?: boolean;
}

/** The ten steps a frame is built in, in order: each turns on its own switches. */
export const RENDER_STEPS: readonly (readonly [string, string])[] = [
	["Surfaces", "No light: the parts in their colours and materials."],
	["Sun and sky light", "The sun, the sky's light and Ambient, without shadows."],
	["Shadows", "The sun's shadows, and the sky kept out of rooms."],
	["Light objects", "PointLights, SpotLights and SurfaceLights."],
	["Decals and Textures", "Images on faces."],
	["See-through parts", "Glass and parts with a Transparency."],
	["Glow", "Neon's halo and CrackedLava's cracks."],
	["Beams and particles", "Beams and ParticleEmitters."],
	["Haze and fog", "Atmosphere and fog."],
	["Post effects", "Bloom, colour correction, blur and depth of field."],
];

const f = (
	key: FeatureKey,
	label: string,
	step: number,
	hint: string,
	parent?: FeatureKey,
	fix?: boolean,
	optIn?: boolean,
): FeatureInfo => ({ key, label, step, hint, parent, fix, ...(optIn ? { optIn } : {}) });

/** Whether any light object is drawn: PointLights, SpotLights or SurfaceLights. */
export function lightObjectsOn(features: RenderFeatures): boolean {
	return features.pointLights || features.spotLights || features.surfaceLights;
}

/** The panel's groups of switches, in the order it shows them. */
export const FEATURE_GROUPS: readonly { title: string; features: readonly FeatureInfo[] }[] = [
	// The switches for measuring and finding faults, together and first, so a
	// test is found without hunting (the author, 6 Dec 2026). Each keeps its parent.
	{
		title: "Tests",
		features: [
			// The depth of field's speed-ups, each on its own and in the order to
			// try them: the last makes the canvas readable, which the others never do.
			f(
				"dofDepthTest",
				"Depth of field: composite without the depth (test)",
				0,
				"On trial: where only the depth of field read the place's depth, the pass that lays it over the frame clears the depth rather than loading it. The picture is the same. Off at every level. WebGPU.",
				"depthOfField",
				false,
				true,
			),
			f(
				"dofSlightTest",
				"Depth of field: slight blurs not gathered (test)",
				0,
				"On trial: a blur of up to about 2.75 pixels is taken from the half-size frame or a quarter-size one, with no gather. Turns itself off for the session if a frame is refused or takes too long. Off at every level. WebGPU.",
				"depthOfField",
				false,
				true,
			),
			f(
				"dofOverTest",
				"Depth of field: no composite while moving (test)",
				0,
				"On trial: while the camera moves the place is drawn straight into the canvas, which is made readable for it, and the depth of field blended over it. Turns itself off for the session if the canvas cannot be read, a frame is refused or takes too long. Off at every level. WebGPU.",
				"depthOfField",
				false,
				true,
			),
			// The painted looks' speed-ups, each on its own: see paintTests.ts.
			f(
				"strokesTightTest",
				"Tight strokes (test)",
				0,
				"A PainterlyEffect may draw faster, and look the same. Turns itself off if the GPU has trouble. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			f(
				"oilSmallTest",
				"Oil: small shader (test)",
				0,
				"A SketchbookEffect in oil may draw faster, and look the same, after a moment to get ready. For pages with no lines and no part with a style of its own. Turns itself off if the GPU has trouble. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			f(
				"oilHalfTest",
				"Oil: half-size paint (test)",
				0,
				"On a tablet, a SketchbookEffect in oil may draw much faster, its strokes a little softer, after a moment to get ready. For pages with no lines and no part with a style of its own. Turns itself off if the GPU has trouble. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			f(
				"paintRestTest",
				"Rest painted views (test)",
				0,
				"With the camera still, a SketchbookEffect or PainterlyEffect is drawn about 12 times a second, so a tablet stays cooler. Water, clouds and particles move in steps. Moving is as smooth as ever. Turns itself off if the GPU has trouble. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			// What a frame of a place with terrain, water and little Neon costs
			// (24 Dec 2026), each on its own.
			f(
				"terrainGridTest",
				"Terrain lights from the grid (test)",
				0,
				"On trial: terrain takes its light objects' light from the light grid alone, as parts do, and ground no light reaches is drawn with no light objects' code. Past the grid's reach, about 1,024 studs each way, terrain gets none. Off at every level. WebGPU, with Light grid on.",
				undefined,
				false,
				true,
			),
			f(
				"bareShadersTest",
				"Shaders without debug views (test)",
				0,
				"On trial: the shaders for parts, terrain and images leave out this panel's heatmaps and tints, about a third of their code. While one of those views is on, the shaders that have them draw. The same picture. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			f(
				"restWaterTest",
				"Rest under moving water (test)",
				0,
				"On trial: with the camera still and nothing moving but water, the place is kept as drawn, and only the water, what is seen through and particles are drawn over it. Keeps two more pictures the view's size in memory. Not with MSAA or TAA, or while clouds or grass move. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			f(
				"waterSwitchesTest",
				"Water built for its switches (test)",
				0,
				"On trial: the water's shader is built for the switches that are on, as the parts' is, and leaves out the rest. Shadow edges on water are worked out as on parts. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
			f(
				"glowInViewTest",
				"Skip glow with no Neon in view (test)",
				0,
				"On trial: with no Neon on the screen, see-through Neon counted, and no glowing CrackedLava, the glow is not drawn, blurred or laid. The same picture. Off at every level. WebGL2: WebGPU does so already.",
				undefined,
				false,
				true,
			),
			f(
				"smallPartsTest",
				"Leave out parts under a pixel (test)",
				0,
				"On trial: parts whose longest side is under a pixel are not drawn, Neon and CrackedLava aside. They still cast shadows and can be picked. Far detail may thin out a little as the camera moves away. Off at every level. With Frustum culling on.",
				undefined,
				false,
				true,
			),
			f(
				"skyAtOnceTest",
				"Sky maps at once as terrain changes (test)",
				0,
				"As before 1.1.0's spread: where terrain changes its level of detail, every map of the sky is drawn in that frame, not one a frame. The same picture a moment later. Off at every level. WebGPU.",
				undefined,
				false,
				true,
			),
		],
	},
	{
		title: "Surfaces",
		features: [
			f(
				"matTextures",
				"Material textures",
				1,
				"Each material's texture, tinted by its part's Color.",
			),
			f(
				"matGrain",
				"Material grain",
				1,
				"Fine noise and patterns in grainy materials. Roswaal's own. From Level 22.",
			),
			f(
				"smoothMeshes",
				"Smooth shading",
				1,
				"MeshParts, balls and cylinders shaded smooth. Off, each triangle is flat.",
			),
			f("neonFaces", "Neon", 1, "Neon lit by itself. Off, it is shaded as Plastic."),
			f("images", "Decals and Textures", 5, "Images on faces."),
			f("seeThrough", "See-through parts", 6, "Glass and parts with a Transparency."),
		],
	},
	{
		title: "Environment light",
		features: [
			f("sun", "Sunlight", 2, "Direct light from the sun."),
			f("skyFill", "Sky's light", 2, "OutdoorAmbient and the light of the sky."),
			f("ambient", "Ambient", 2, "Lighting.Ambient, indoors and out."),
			f("highlights", "Sun highlights", 2, "The sun's highlight on shiny materials."),
			f("skyReflections", "Sky reflections", 2, "The sky seen in Metal, Glass and Reflectance."),
			f(
				"sceneReflections",
				"Scene reflections",
				2,
				"The place round the camera seen in them too, drawn again as the camera moves. Roswaal's own, from Level 22. Off, reflections show the sky alone.",
				"skyReflections",
			),
		],
	},
	{
		title: "Shadows",
		features: [
			f("sunShadows", "Sun shadows", 3, "Sharp shadows near the camera, in three cascades."),
			f(
				"farShadows",
				"Far shadows",
				3,
				"Shadows past the near ones' reach, from one map of the place. Roswaal's own.",
				"sunShadows",
			),
			f("softEdges", "Soft edges", 3, "Edges softened by ShadowSoftness.", "sunShadows"),
			f(
				"sunThroughThin",
				"Sun through thin parts",
				0,
				"Soft shadows (Levels 10 to 16) let some sun through parts thinner than about 3.5 studs. Off at every level. WebGPU.",
				"sunShadows",
				false,
				true,
			),
			f(
				"simpleSunShadows",
				"Simpler sun shadows",
				0,
				"Near the camera, one lookup a pixel rather than four, from Level 10 up: crisper edges, and 1 to 3 ms less of an iPad Pro's GPU time at Native. Past the near shadow maps, one a corner rather than four. On at every level. WebGPU.",
				"sunShadows",
			),
			f(
				"skyShadows",
				"Ambient lighting",
				3,
				"Rooms closed from the sky get Ambient, not OutdoorAmbient.",
			),
			f(
				"nearSkyMaps",
				"Near sky maps",
				3,
				"Sharper sky shadows within 384 studs of the camera.",
				"skyShadows",
			),
			f(
				"thinParts",
				"Thin parts cast none",
				3,
				"Struts and rails darken nothing under them.",
				"skyShadows",
			),
			f(
				"skyThroughWalls",
				"Sky through thin walls",
				0,
				"On trial: the sky's light comes in sideways through walls thinner than 4 studs, a little way into a room. Off at every level. WebGPU.",
				"skyShadows",
				false,
				true,
			),
		],
	},
	{
		title: "Light objects",
		features: [
			f("pointLights", "PointLights", 4, "PointLights, without shadows."),
			f("spotLights", "SpotLights", 4, "SpotLights, without shadows."),
			f("surfaceLights", "SurfaceLights", 4, "SurfaceLights, without shadows."),
			f("lightHighlights", "Light highlights", 4, "Each light's highlight on shiny materials."),
			f(
				"fullResLamps",
				"Full-resolution light",
				4,
				"On, Light detail decides. Off, always at half or a quarter. Only with Light grid Off. WebGPU.",
			),
		],
	},
	{
		title: "Glow and effects",
		features: [
			f("neonGlow", "Neon glow", 7, "The halo round Neon."),
			f("lavaGlow", "CrackedLava", 7, "CrackedLava's cracks lit by themselves, shadow or not."),
			f(
				"lavaHalo",
				"CrackedLava glow",
				7,
				"A halo round CrackedLava's cracks. Roswaal's own. From Level 22.",
				"lavaGlow",
			),
			f("beams", "Beams", 8, "Beams."),
			f("particles", "Particles", 8, "ParticleEmitters near the camera."),
		],
	},
	{
		title: "Sky and air",
		features: [
			f("sky", "Sky", 1, "The sky behind the place."),
			f("skyImages", "Sky images", 1, "The Sky's six images.", "sky"),
			f("sunImage", "Sun image", 1, "The Sky's own sun.", "sky"),
			f("clouds", "Clouds", 1, "Terrain's Clouds.", "sky"),
			f(
				"cloudDetail",
				"Cloud detail",
				1,
				"Clouds at half the view's size, lit brighter on the side towards the sun. Off: a quarter, lit by their thickness alone. From Level 10.",
				"clouds",
			),
			f("atmosphere", "Atmosphere", 9, "Atmosphere's haze: far parts fade into the sky."),
			f("fog", "Fog", 9, "Lighting's fog."),
			f("mist", "Mist", 9, "A MistEffect's low fog and its wisps. Both renderers."),
		],
	},
	{
		title: "Post effects",
		features: [
			f("bloom", "Bloom", 10, "A BloomEffect's Intensity, Size and Threshold on Neon's glow."),
			f(
				"colourCorrection",
				"Colour correction",
				10,
				"A ColorCorrectionEffect, and a ColorGradingEffect.",
			),
			f("blur", "Blur", 10, "A BlurEffect."),
			f(
				"depthOfField",
				"Depth of field",
				10,
				"A DepthOfFieldEffect: what is nearer or farther than its focus, blurred. WebGPU.",
			),
			f("highlightObjects", "Highlights", 10, "Highlight instances' fill and outline."),
		],
	},
	{
		title: "Performance",
		features: [
			f(
				"farLightGrid",
				"Far light grid",
				0,
				"The light grid's coarser layers, out to about 1,024 studs. Off, the grid ends about 256 studs away, as before canary.218, and each pixel past it works out every light itself.",
			),
			// Tried as Tests in canary.293, on by default since canary.294: the
			// A12X's GPU took about 1.25 ms less a frame in the auditorium with
			// both, and Studio leaves the hall's far end as unlit as grid-only
			// does. Their keys keep their test names.
			f(
				"gridOnceTest",
				"Light grid looked up once",
				0,
				"Each pixel finds its light grid cascade first and then reads it, so the light objects' shader holds one copy of the lookup rather than one for each cascade. The same picture. WebGPU, with Light grid on.",
			),
			f(
				"gridOnlyTest",
				"Light objects from the grid alone",
				0,
				"Every part takes its light objects' light from the light grid alone, with no shader that works each light out at a pixel, in fewer draws. Past the grid's reach, about 1,024 studs each way, parts get none. Off, parts reaching past the grid work out each light there. WebGPU, with Light grid on.",
			),
			// Tried as a Test in canary.295, on by default since canary.296: about
			// 0.25 ms on the A12X in the auditorium, and to the author's eye a
			// little nearer Studio. Its key keeps its test name.
			f(
				"gridNarrowTest",
				"Light grid layers blended narrower",
				0,
				"Where the light grid's finer cells give way to coarser ones, the two are blended over one cell rather than two, so fewer pixels read both. WebGPU, with Light grid on, and Light grid looked up once on.",
				"gridOnceTest",
			),
			// Tried as a Test in canary.304, on by default since canary.309 at the
			// author's word: about 3 MB less on an iPad Pro at Native and less
			// memory traffic, no measurable cost. Its key keeps its test name.
			f(
				"hdr32Test",
				"32-bit glow targets",
				0,
				"Neon's glow is blurred in 32-bit targets rather than 64-bit: half their memory and traffic, the glow the same to the eye. Does nothing where the GPU cannot draw into them. WebGPU.",
			),
			// Tried as a Test in canary.305, on by default since canary.382 at the
			// author's word: on an A12X, 0.4-1.3 ms less GPU and 0.9-1.6 ms less CPU
			// with particles in view, nothing different to the eye, and no encoder
			// error since canary.307. Its key keeps its test name.
			f(
				"particlesGpuTest",
				"Particles on the GPU",
				0,
				"Particles are sent to the GPU once, when born, and moved there; each emitter's are drawn oldest or newest first rather than sorted. Particles start afresh when it is turned. WebGPU.",
				"particles",
			),
			f(
				"frustumCulling",
				"Frustum culling",
				0,
				"Parts outside the view are not drawn. The wireframe shows what is left.",
			),
			// The draw savings tried as Tests in canary.287, on by default since
			// canary.291 at the author's word: the iPad's peaks rose 2-3 Hz with
			// the images drawn by texture. Their keys keep their test names.
			f(
				"imagesByTextureTest",
				"Decals and Textures by texture",
				0,
				"Decals and Textures on opaque parts are drawn in about one draw a texture; those stacked on one face keep their order, ZIndex first. Images on see-through parts are drawn farthest first. Off, each image is drawn farthest first, in about one draw each. WebGPU.",
				"images",
			),
			f(
				"runsJoinedTest",
				"Culled parts' draws joined",
				0,
				"Runs of parts in view are drawn as one across a few parts out of view, as WebGL2 draws them: the same picture in fewer draws, with more parts sent to the GPU. WebGPU.",
				"frustumCulling",
			),
			f(
				"reflImagesTest",
				"Reflections' images by texture",
				0,
				"Reflections draw Decals and Textures by texture, in far fewer draws. Images stacked on one face may swap order in reflections. WebGPU.",
				"sceneReflections",
			),
			f(
				"occlusionCulling",
				"Occlusion culling",
				0,
				"Meshes hidden behind solid parts are not drawn, tested against a recent frame while the camera is still. Off at every level: it measured slower than it saved on an iPad and on desktop GPUs. Turn it on where a place hides many detailed meshes behind walls; the wireframe shows what is left.",
				undefined,
				false,
				true,
			),
		],
	},
	{
		title: "Roswaal fixes",
		features: [
			f(
				"thinWallsBlockSky",
				"Thin walls block sky",
				0,
				"Closed rooms stay dark whatever their walls' thickness. Off, sky light comes through walls thinner than 4 studs.",
				undefined,
				true,
			),
			f(
				"seeThroughHighlights",
				"Transparent parts show Highlight",
				0,
				"Parts with a Transparency keep their Highlight's fill and outline, fully transparent ones too. Off, they have none.",
				"highlightObjects",
				true,
			),
			f(
				"texturedGrass",
				"Textured grass",
				0,
				"Terrain's grass blades take the Grass material's texture. Off, they are one flat colour.",
				"matTextures",
				true,
			),
		],
	},
];

export const FEATURES: readonly FeatureInfo[] = FEATURE_GROUPS.flatMap((g) => g.features);

/** Whether `key` names one of the switches: a key read back from an event or a file. */
export function isFeatureKey(key: string): key is FeatureKey {
	return FEATURES.some((f) => f.key === key);
}
const BY_KEY = new Map(FEATURES.map((i) => [i.key, i]));

/**
 * Switches a quality level turns on, from the level listed: see quality.ts.
 * A switch not listed is on from Level 1. Level 15 is the old Fast (iPad)
 * preset's switches, Level 21 everything, As Studio.
 */
export const LEVEL_ADDS: Partial<Record<FeatureKey, number>> = {
	// Roswaal's own: Studio draws no grain over its materials at any level (1 Dec 2026).
	matGrain: REALTIME_REFLECTIONS,
	// Roswaal's own too: Studio lights CrackedLava's cracks, shadow or not, but
	// draws no glow round them, BloomEffect on (Studio capture, 1 Dec 2026).
	lavaHalo: REALTIME_REFLECTIONS,
	neonGlow: 6,
	lavaGlow: 6,
	beams: 7,
	highlights: 8,
	lightHighlights: 8,
	bloom: 9,
	cloudDetail: 10,
	nearSkyMaps: 13,
	particles: 16,
	// Roswaal's own: Studio draws no sun shadow past about 600 studs at any level (see quality.ts's SHADOW_END).
	farShadows: REALTIME_REFLECTIONS,
	softEdges: 18,
	skyReflections: 19,
	// Roswaal's own: Studio's Reflectance, Metal and Glass show the sky alone at
	// every level, Level 21 included (the author's Studio capture, 17 Dec 2026).
	sceneReflections: REALTIME_REFLECTIONS,
	blur: 20,
};

/**
 * Everything Studio draws: the picture at Level 21. Roswaal's fixes, the
 * switches turned on by hand, and what only levels past Studio's add are off.
 */
export const STUDIO_FEATURES: RenderFeatures = Object.fromEntries(
	FEATURES.map((i) => [i.key, !i.fix && !i.optIn && (LEVEL_ADDS[i.key] ?? 1) <= STUDIO_TOP]),
) as unknown as RenderFeatures;

/** Switches a quality level leaves off on this device, whatever the level: see setOffOnThisDevice. */
let offHere: readonly FeatureKey[] = [];

/**
 * The switches no quality level turns on here, once the view knows the GPU:
 * Occlusion culling on Apple's (see ViewportController.levelFeatures). Each
 * can still be turned on by hand.
 */
export function setOffOnThisDevice(keys: readonly FeatureKey[]): void {
	offHere = keys;
}

/**
 * The switches no level turns on for a GPU, by the name the browser gives it:
 * Occlusion culling on Apple's. Before 1.1.0-canary.51 the word test held two
 * backspaces where its word boundaries belonged, and matched no GPU at all.
 */
export function offForGpu(gpu: string): FeatureKey[] {
	return /\bapple\b/i.test(gpu) ? ["occlusionCulling"] : [];
}

/** A level's or Studio's switches as this device has them. */
export function onThisDevice(features: RenderFeatures): RenderFeatures {
	if (!offHere.some((k) => features[k])) return features;
	return { ...features, ...Object.fromEntries(offHere.map((k) => [k, false])) };
}

/** Whether a switch takes effect: on, and every switch it sits under on. */
export function featureOn(features: RenderFeatures, key: FeatureKey): boolean {
	const info = BY_KEY.get(key);
	return features[key] && (!info?.parent || featureOn(features, info.parent));
}

/**
 * The step the switches show: the last step with all of its own switches on
 * and every earlier one's; and whether that is all that is on.
 */
export function stepOf(features: RenderFeatures): { step: number; exact: boolean } {
	let step = 0;
	for (let s = 1; s <= RENDER_STEPS.length; s++) {
		if (FEATURES.filter((i) => i.step === s && !beyondStudio(i)).every((i) => features[i.key]))
			step = s;
		else break;
	}
	return {
		step,
		exact: FEATURES.every((i) => beyondStudio(i) || i.step <= step || !features[i.key]),
	};
}

/**
 * Switches only levels past Studio's turn on, as Material grain: no step of
 * Studio's picture has them, so the steps leave them off and do not count them.
 */
function beyondStudio(i: FeatureInfo): boolean {
	return (LEVEL_ADDS[i.key] ?? 1) > STUDIO_TOP;
}

/**
 * Everything up to step `n` on, everything after it off; what only levels past
 * Studio's add, off; and the Tests, which are turned on by hand alone.
 */
export function upToStep(n: number): RenderFeatures {
	return Object.fromEntries(
		FEATURES.map((i) => [
			i.key,
			beyondStudio(i) || onTrial(i) ? false : i.step === 0 ? !i.fix : i.step <= n,
		]),
	) as unknown as RenderFeatures;
}

/** Whether a switch is one of the Tests: a way of drawing on trial, no step's or preset's to turn on. */
function onTrial(i: FeatureInfo): boolean {
	return i.label.endsWith("(test)");
}

/** The switches set apart from `base`, by key. */
export function changedFrom(
	features: RenderFeatures,
	base: RenderFeatures = onThisDevice(STUDIO_FEATURES),
): FeatureKey[] {
	return FEATURES.filter((i) => features[i.key] !== base[i.key]).map((i) => i.key);
}

/**
 * A preset: its name and the switches it sets. Only the switches: what the
 * panel shows (See) and its tools are the developer's, whatever the preset.
 */
export interface RenderPreset {
	id: string;
	label: string;
	features: RenderFeatures;
}

/**
 * The surfaces and sky every debugging preset keeps, so what it shows has a
 * place to show on; and the Performance switches, which a debugging preset
 * leaves on.
 */
const BASE: FeatureKey[] = [
	"matTextures",
	"matGrain",
	"smoothMeshes",
	"neonFaces",
	"sky",
	"skyImages",
	"sunImage",
];
const only = (keys: FeatureKey[]): RenderFeatures =>
	Object.fromEntries(
		FEATURES.map((i) => [
			i.key,
			i.step === 0 ? !i.fix && !onTrial(i) : BASE.includes(i.key) || keys.includes(i.key),
		]),
	) as unknown as RenderFeatures;
const without = (keys: FeatureKey[]): RenderFeatures =>
	Object.fromEntries(
		FEATURES.map((i) => [i.key, !i.fix && !onTrial(i) && !keys.includes(i.key)]),
	) as unknown as RenderFeatures;

/** The switches at a quality level, 1 to 25: Roswaal's fixes from Level 25 (FIXES_LEVEL). */
export function featuresAtLevel(level: number): RenderFeatures {
	return Object.fromEntries(
		FEATURES.map((i) => [
			i.key,
			(!i.fix || level >= FIXES_LEVEL) && !i.optIn && level >= (LEVEL_ADDS[i.key] ?? 1),
		]),
	) as unknown as RenderFeatures;
}

export { levelLabel };

/** The quality levels as presets, highest first: `level-25` to `level-1`. */
export const QUALITY_PRESETS: readonly RenderPreset[] = Array.from(
	{ length: ROSWAAL_TOP },
	(_, i) => {
		const level = ROSWAAL_TOP - i;
		return { id: `level-${level}`, label: levelLabel(level), features: featuresAtLevel(level) };
	},
);

/** Render debugging presets: one feature at a time; See shows it lit, as wires or as its cost. */
export const DEBUG_PRESETS: readonly RenderPreset[] = [
	{
		id: "debug-sun",
		label: "Sun and its shadows",
		features: only(["sun", "sunShadows", "farShadows", "softEdges"]),
	},
	{
		id: "debug-sky",
		label: "Sky light and sky shadows",
		features: only(["skyFill", "ambient", "skyShadows", "nearSkyMaps", "thinParts"]),
	},
	{
		id: "debug-lights",
		label: "Part lights alone",
		features: only(["pointLights", "spotLights", "surfaceLights", "lightHighlights"]),
	},
	{
		id: "debug-surfaces",
		label: "Materials and meshes",
		features: only(["sun", "skyFill", "ambient", "highlights", "skyReflections", "images"]),
	},
	{
		id: "debug-effects",
		label: "Glow, beams and particles",
		features: only([
			"sun",
			"skyFill",
			"ambient",
			"neonGlow",
			"lavaGlow",
			"lavaHalo",
			"beams",
			"particles",
		]),
	},
	{
		id: "debug-solids",
		label: "Solid parts alone",
		features: only(["sun", "skyFill", "ambient"]),
	},
	{
		id: "debug-no-culling",
		label: "Without culling",
		features: without(["frustumCulling", "occlusionCulling"]),
	},
];

export const RENDER_PRESETS: readonly RenderPreset[] = [...QUALITY_PRESETS, ...DEBUG_PRESETS];

/** The preset by its id; Level 21, As Studio, for one that is gone. */
export function presetById(id: string): RenderPreset {
	const p =
		RENDER_PRESETS.find((r) => r.id === id) ??
		QUALITY_PRESETS.find((r) => r.id === "level-21") ??
		QUALITY_PRESETS[0];
	// A quality level's switches as this device has them; the debug views' as they are.
	return p.id.startsWith("level-") ? { ...p, features: onThisDevice(p.features) } : p;
}

/**
 * The preset chosen, and how many switches are changed from it: "Level 10",
 * "Custom (from Level 15) · 2 changed". `short`: a level by its number alone,
 * over the view, where what Level 22 adds ran half across it.
 */
export function presetLine(
	render: { preset: string; features: RenderFeatures },
	short = false,
): string {
	const base = presetById(render.preset);
	const changed = changedFrom(render.features, base.features).length;
	const level = base.id.startsWith("level-") ? Number(base.id.slice(6)) : null;
	if (changed === 0) return short && level !== null ? `Level ${level}` : base.label;
	const from = level === null ? base.label : `Custom (from Level ${level})`;
	return `${from} · ${changed} changed`;
}

/**
 * The bits the place's shaders read, in the Rendering panel's vec4's y (see
 * view.ts's renderDebug): which parts of a surface's look and light are on.
 * Under 2^24, so a float carries them exactly.
 */
export const FEATURE_BIT = {
	textures: 1,
	grain: 2,
	smooth: 4,
	neon: 8,
	highlights: 16,
	reflections: 32,
	farShadows: 64,
	skyShadows: 128,
	nearSky: 256,
	pointLights: 512,
	spotLights: 1024,
	surfaceLights: 2048,
	lightHighlights: 4096,
	/** CrackedLava's cracks lit by themselves. */
	lava: 8192,
	/** Neon's halo, in the glow's source; CrackedLava's is `lavaHalo`. */
	neonGlow: 32768,
	/** The sky's light through walls thinner than a lighting cell, as Studio's: see SKY_CELL. */
	leak: 65536,
	/** No light at all is on: the parts drawn in their colours, as the Surfaces step shows them. */
	unlit: 16384,
	/** The place round the camera in reflections, from its cube: see PROBE_SIZE. */
	sceneReflect: 131072,
	/** The lights' light read from the half-size pass, not worked out at each pixel: see lampsAt. */
	halfLamps: 262144,
	/** The sky's share read from the half-size pass too: see skyAt. */
	halfSky: 524288,
	/**
	 * Ambient lighting's Grid (Settings): a pixel reads the lighting cells
	 * alone, and past them four of the sky's maps, a tap each, not eight of
	 * five taps. The cells are filled as ever. See skyVisibilityMapsAt.
	 */
	skyGrid: 1048576,
	/** CrackedLava's halo, in the glow's source: Roswaal's own, from Level 22. */
	lavaHalo: 2097152,
	/** The sun's shadow read from the half-size pass, not looked up at each pixel: see sunAt. */
	halfSun: 4194304,
	/**
	 * An SSREffect, Roswaal's own, drawn: reflections read the frame kept
	 * from the one before. No switch's: the view sets it where the place
	 * has one and its level draws it (WebGpuView.ssrWanted).
	 */
	ssr: 8388608,
} as const;

export function featureBits(features: RenderFeatures): number {
	const on = (k: FeatureKey) => featureOn(features, k);
	const pairs: [boolean, number][] = [
		[on("matTextures"), FEATURE_BIT.textures],
		[on("matGrain"), FEATURE_BIT.grain],
		[on("smoothMeshes"), FEATURE_BIT.smooth],
		[on("neonFaces"), FEATURE_BIT.neon],
		[on("highlights"), FEATURE_BIT.highlights],
		[on("skyReflections"), FEATURE_BIT.reflections],
		[on("sceneReflections"), FEATURE_BIT.sceneReflect],
		[on("farShadows"), FEATURE_BIT.farShadows],
		[on("skyShadows"), FEATURE_BIT.skyShadows],
		[on("nearSkyMaps"), FEATURE_BIT.nearSky],
		[on("pointLights"), FEATURE_BIT.pointLights],
		[on("spotLights"), FEATURE_BIT.spotLights],
		[on("surfaceLights"), FEATURE_BIT.surfaceLights],
		[on("lightHighlights"), FEATURE_BIT.lightHighlights],
		// Only where a light is on: with none, there is no lamp light to halve.
		[
			!on("fullResLamps") && (on("pointLights") || on("spotLights") || on("surfaceLights")),
			FEATURE_BIT.halfLamps,
		],
		[on("lavaGlow"), FEATURE_BIT.lava],
		[on("lavaHalo"), FEATURE_BIT.lavaHalo],
		[on("neonGlow"), FEATURE_BIT.neonGlow],
		[!on("thinWallsBlockSky"), FEATURE_BIT.leak],
		[!litAtAll(features), FEATURE_BIT.unlit],
	];
	return pairs.reduce((bits, [yes, bit]) => (yes ? bits | bit : bits), 0);
}

/** Whether any light is on: the sun, the sky's light, Ambient or a kind of light. */
export function litAtAll(features: RenderFeatures): boolean {
	return (
		features.sun ||
		features.skyFill ||
		features.ambient ||
		features.pointLights ||
		features.spotLights ||
		features.surfaceLights
	);
}

/**
 * The place's lighting as the view is given it, with what is switched off
 * taken out: the sun's light, the sky's, Ambient, the sun's shadows and
 * their softness, the air, the Sky's sun and the post effects. The Sky's
 * images are left to the view (see `featureOn(…, "skyImages")`), as they
 * arrive on their own.
 *
 * `own`: whether Roswaal's own objects are drawn (the `roswaalObjects`
 * preference, canary's alone while they are tried). Without it an SSREffect
 * and a SketchbookEffect are left out, and the view is given what it was
 * before there were any.
 *
 * `sketchbook`: whether a SketchbookEffect is drawn besides (the
 * `sketchbookEffect` preference, canary's alone, its own so that it is
 * tried apart from the rest). Where it is not said it goes with `own`.
 *
 * `previewWind`: Settings' Preview GlobalWind: Terrain's Clouds drift with
 * Workspace.GlobalWind (clouds.ts's cloudsAsDrawn, with a CloudEffect's
 * say, which goes with `own`). Off, as Studio's editor, they are still.
 */
export function litFor(
	read: LightingParams,
	features: RenderFeatures,
	own = false,
	sketchbook = own,
	previewWind = false,
): LightingParams {
	const on = (k: FeatureKey) => featureOn(features, k);
	const dark = [0, 0, 0];
	const post = { ...read.post };
	// Reflections off, no SSREffect either: it is one of them.
	if (!own || !on("skyReflections")) delete post.ssr;
	if (!own || !sketchbook) delete post.sketchbook;
	if (!own) delete post.painterly;
	if (!own) delete post.lens;
	if (!on("bloom")) post.bloom = undefined;
	if (!on("colourCorrection")) post.colour = undefined;
	// A ColorGradingEffect is colour too: the same switch.
	if (!on("colourCorrection")) post.tonemapper = undefined;
	if (!on("blur")) post.blur = undefined;
	if (!on("depthOfField")) post.depthOfField = undefined;
	const clouds =
		on("clouds") && read.clouds ? cloudsAsDrawn(read.clouds, own, previewWind) : undefined;
	// A CloudEffect's Overcast, where its clouds are drawn: the light under it
	// (lighting.ts's overcastLight); without, `read` itself.
	const lighting = overcastLight(read, clouds?.effect?.overcast ?? 0);
	return {
		...lighting,
		sunColour: on("sun") ? lighting.sunColour : dark,
		...(lighting.sunBack && !on("sun") ? { sunBack: undefined } : {}),
		ambient: on("skyFill") ? lighting.ambient : dark,
		skyFill: on("skyFill") ? lighting.skyFill : 0,
		skyTilt: on("skyFill") ? lighting.skyTilt : 0,
		sheen: on("skyReflections") ? lighting.sheen : dark,
		indoor: on("ambient") ? lighting.indoor : dark,
		skyIndoor: on("skyFill") ? lighting.skyIndoor : dark,
		sunShadows: on("sunShadows") ? lighting.sunShadows : false,
		shadowSoftness: on("softEdges") ? lighting.shadowSoftness : 0,
		hazeDensity: on("atmosphere") ? lighting.hazeDensity : 0,
		// Under a Sky's own images, once they are drawn, parts fade into their mean colour.
		hazeColour: lighting.skyMean && on("skyImages") ? lighting.skyMean : lighting.hazeColour,
		fog: on("fog") ? lighting.fog : { ...lighting.fog, on: false },
		sunImage: on("sunImage") ? lighting.sunImage : undefined,
		clouds,
		// A MistEffect, with Roswaal's own objects and Rendering's Mist: its wisps' motion resolved.
		mist: own && on("mist") && lighting.mist ? mistAsDrawn(lighting.mist, previewWind) : undefined,
		// A WeatherEffect, with Roswaal's own objects, blown as the clouds are: weather.ts.
		weather: own && lighting.weather ? weatherAsDrawn(lighting.weather, previewWind) : undefined,
		// A WaterEffect is one of Roswaal's own: left out without them.
		...(lighting.water && !own ? { water: undefined } : {}),
		post,
	};
}

/** The passes the renderers draw or leave out, as the switches say. */
export interface RenderPasses {
	/** The glow's pass: Neon's halo or CrackedLava's. */
	glow: boolean;
	/** The post effects' pass. */
	post: boolean;
	sky: boolean;
	skyImages: boolean;
	/** Terrain's Clouds, and whether in detail: see clouds.ts. */
	clouds: boolean;
	cloudDetail: boolean;
	images: boolean;
	seeThrough: boolean;
	beams: boolean;
	particles: boolean;
	/** The near sky maps opened, so thin parts cast no sky shadow. */
	thinParts: boolean;
	/** The lighting cells' light spread sideways through thin walls: see SKY_SPREAD. */
	skyThroughWalls: boolean;
	/** The soft cascade's sun through thin parts: see SOFT_LEAK. */
	sunThroughThin: boolean;
	/** Fewer taps in the sun's shadow: see LIT_SUN_SIMPLE. */
	simpleSun: boolean;
	/** Parts out of view, and hidden behind solid parts, left out of the camera's passes. */
	frustum: boolean;
	occlusion: boolean;
}

export function passesOf(features: RenderFeatures): RenderPasses {
	const on = (k: FeatureKey) => featureOn(features, k);
	return {
		glow: on("neonGlow") || on("lavaHalo"),
		post: on("bloom") || on("colourCorrection") || on("blur") || on("depthOfField"),
		sky: on("sky"),
		skyImages: on("skyImages"),
		clouds: on("clouds"),
		cloudDetail: on("cloudDetail"),
		images: on("images"),
		seeThrough: on("seeThrough"),
		beams: on("beams"),
		particles: on("particles"),
		thinParts: on("thinParts"),
		skyThroughWalls: on("skyThroughWalls"),
		sunThroughThin: on("sunThroughThin"),
		simpleSun: on("simpleSunShadows"),
		frustum: on("frustumCulling"),
		occlusion: on("occlusionCulling"),
	};
}

/** Whether the air is drawn at all: Atmosphere's haze or Lighting's fog. */
export function airOn(features: RenderFeatures): boolean {
	return featureOn(features, "atmosphere") || featureOn(features, "fog");
}
