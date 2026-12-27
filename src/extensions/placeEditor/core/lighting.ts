/**
 * A place's light as the viewport draws it: read from Lighting, its Atmosphere
 * and its Sky, from what creator-docs say the properties mean. Nothing here is
 * Roblox's; the numbers that turn a property into a colour are ours, matched
 * against Studio from the same camera.
 *
 * Read by the host, beside the scene, since the editor never holds the place.
 */

import { assetIdOf } from "../../../core/rbx/browse.js";
import type { RbxDocument, RbxInstance } from "../../../core/rbx/dom.js";
import {
	cloudStyle,
	drawnCloudLayers,
	drawnEffects,
	usedMaterials,
} from "../../../core/rbx/roswaalDrawn.js";
import {
	type CLOUD_TYPES,
	overriddenSettings,
	ROSWAAL_CLASSES,
	type RoswaalObject,
} from "../../../core/rbx/roswaalObjects.js";
import { type LensEffectSettings, lensEffectSettings } from "./lens.js";
import { readWaterEffect, type WaterEffectSettings } from "./waterEffect.js";

/** A Sky's six images, by the name each has after `Skybox`. */
export const SKY_FACES = ["Bk", "Dn", "Ft", "Lf", "Rt", "Up"] as const;
export type SkyFace = (typeof SKY_FACES)[number];

export interface LightingParams {
	/** Towards the sun, or the moon when the sun is down. */
	sun: number[];
	/** The light it gives, linear, with Brightness in it. */
	sunColour: number[];
	/** Cosine of the sun disc's half-angle, from SunAngularSize. */
	sunDisc: number;
	/** What OutdoorAmbient adds to Ambient, and the sky's fill, linear: as far as the sky reaches a point. */
	ambient: number[];
	/** Ambient, linear: everywhere, the only fill where the sky cannot reach. */
	indoor?: number[];
	/** The sky's fill that reaches even closed rooms, linear: see SKY_INDOOR. */
	skyIndoor?: number[];
	/**
	 * LightingStyle Soft: light objects flat, a face lit whichever way it
	 * turns, from cells round the camera (see lightingSoft). Realistic: each
	 * pixel's own, turned to its face.
	 */
	soft?: boolean;
	/** GlobalShadows: whether the sun casts shadows at all. */
	sunShadows?: boolean;
	/**
	 * With GlobalShadows off, the light on what faces from the sun, linear,
	 * ColorShift_Bottom's tint in it: see SUN_BACK.
	 */
	sunBack?: number[];
	/** ShadowSoftness, 0 to 1: how soft the sun's shadows' edges are. */
	shadowSoftness?: number;
	/** What of the sky's light anything but metal shows on its surface, linear: see SKY_SHEEN. */
	sheen?: number[];
	/** EnvironmentDiffuseScale: how much the sky lights what faces it. */
	skyFill: number;
	/** How strongly the sky's fill differs by the way a face turns (SKY_TILT); 0 or absent, evenly from every side. */
	skyTilt?: number;
	zenith: number[];
	horizon: number[];
	ground: number[];
	/** 2 to the ExposureCompensation. */
	exposure: number;
	/** Atmosphere's haze: how fast it thickens with distance (hazePerStud), and the colour parts fade into. */
	hazeDensity: number;
	hazeColour: number[];
	/** Atmosphere's Offset, 0 to 1: see hazeColourOf. */
	hazeOffset?: number;
	/**
	 * A Sky's six images' mean colour, linear, once the view has them (the
	 * controller's loadSky): what parts fade into under them, in hazeColour's place.
	 */
	skyMean?: number[];
	/** Lighting's own fog, used when there is no Atmosphere; `under`, water's round a camera in it (water.ts). */
	fog: { start: number; end: number; colour: number[]; on: boolean; under?: boolean };
	glare: number;
	/**
	 * A Sky's own sun image, as an asset id, and how wide it is drawn across
	 * the sky in degrees: SunAngularSize. Studio's built-in sun is not one.
	 */
	sunImage?: { asset: string; size: number };
	/**
	 * A Sky's six images, as asset ids, when it names all six: drawn in place
	 * of the sky made here once Sign in with Roblox has them.
	 */
	skybox?: Record<SkyFace, string>;
	/**
	 * Whether the sun made here is drawn over a Sky's images: where the Sky
	 * shows Roblox's built-in sun. A sun image of the place's own is not drawn yet.
	 */
	skyboxSun: boolean;
	/** Terrain's Clouds, where there are some and they are Enabled: see readClouds. */
	clouds?: CloudsParams;
	/** Lighting's MistEffect, where one is drawn there (readMistEffect; viewport/mist.ts). */
	mist?: MistSettings;
	/** Lighting's WeatherEffect, where one is drawn there: see readWeatherEffect. */
	weather?: WeatherSettings;
	/** Lighting's WaterEffect, where one is drawn there: how Terrain's water is drawn (waterEffect.ts). */
	water?: WaterEffectSettings;
	/** The place's post effects that are on, from Lighting and from the Camera. */
	post: PostEffects;
	/** What lights the place, for the Properties summary: a name and what it is. */
	notes: [string, string][];
}

/** A place's Clouds, as the view draws them (viewport/clouds.ts). */
export interface CloudsParams {
	/** Cover, 0 to 1: how much of the sky they fill. */
	cover: number;
	/** Density, 0 to 1: how thick and opaque they are. */
	density: number;
	/** Color, linear. */
	colour: number[];
	/**
	 * The wind they drift with, x and z, studs a second as GlobalWind counts
	 * them. None as read: Studio's editor holds them still, and GlobalWind
	 * moves them only in a running experience. The view's (clouds.ts's
	 * cloudsAsDrawn) is GlobalWind's where it is previewed, with a
	 * CloudEffect's drift beside it.
	 */
	wind: [number, number];
	/** Workspace.GlobalWind's x and z, studs a second: what they follow where the wind is previewed. */
	globalWind?: [number, number];
	/** Lighting's CloudEffect, where one is drawn there (readCloudEffect). */
	effect?: CloudEffectSettings;
	/**
	 * No Clouds under Terrain, or none Enabled: only a CloudEffect's layers
	 * are drawn, with no sheet of Terrain's own, whatever Overcast says.
	 */
	noTerrainClouds?: true;
	/**
	 * How a SketchbookEffect draws them, where a SketchbookStyle in the
	 * Clouds or in the CloudEffect says (`cloudStyle`, the Clouds' own
	 * first): what is left out is the page's. The view's alone (cloudInk.ts).
	 */
	sketch?: SketchbookMaterialSettings;
	/**
	 * Its CloudLayers as the view draws them (clouds.ts's cloudsAsDrawn),
	 * each with the wind it drifts with; none without a CloudEffect drawn.
	 */
	layers?: CloudLayerDrawn[];
}

/** A CloudLayer's CloudType. */
export type CloudType = (typeof CLOUD_TYPES)[number];

/**
 * A CloudLayer's settings as the view draws them (Roswaal's own:
 * roswaalObjects.ts). A height or a colour left to its type is null:
 * clouds.ts's CLOUD_LOOKS has the type's own.
 */
export interface CloudLayerSettings {
	type: CloudType;
	/** Studs up; null for its type's own. */
	height: number | null;
	/**
	 * Studs above or below its type's own height, from its CloudEffect's
	 * Height, where its own is left to its type. Left out, 0.
	 */
	raise?: number;
	cover: number;
	density: number;
	/** 0 to 1: how far what lies behind it shows through. Left out, 0. */
	transparency?: number;
	/** How a SketchbookEffect draws it: its own SketchbookStyle's, then its CloudEffect's, as CloudsParams.sketch. */
	sketch?: SketchbookMaterialSettings;
	/** Its sunlit tops' and shaded undersides' colours, linear; null for its type's own. */
	colour: number[] | null;
	shade: number[] | null;
	wind: CloudWind;
	/** Drift Custom's Speed towards Direction, x and z, studs a second; none with Drift None. */
	drift: [number, number];
}

/** A CloudLayer as drawn: its settings, and the wind it drifts with (GlobalWind's as its Wind says, and its drift). */
export interface CloudLayerDrawn extends CloudLayerSettings {
	motion: [number, number];
}

/** A CloudEffect's Wind: follow GlobalWind while the preview is on, even with it off, or never. */
export type CloudWind = "Preview" | "Always" | "Off";

/** A CloudEffect's settings as the view draws them (Roswaal's own: roswaalObjects.ts). */
export interface CloudEffectSettings {
	wind: CloudWind;
	/**
	 * Drift Custom's Speed towards Direction, x and z, studs a second as
	 * GlobalWind counts them; none with Drift None.
	 */
	drift: [number, number];
	/** Evolve, 0 to 1: how quickly the shapes change where they are. */
	evolve: number;
	/** Height, studs above (or below) the sheet's own CLOUD_HEIGHT. */
	height: number;
	/** Shadows, 0 to 1: how dark their shadows on the place are. */
	shadows: number;
	/** 0 to 1: how far the sky and what lies behind Terrain's Clouds show through them. Left out, 0. */
	transparency?: number;
	/** IgnoreTerrainClouds: Terrain's Clouds not drawn, only its CloudLayers. Left out, false. */
	ignoreTerrainClouds?: boolean;
	/** Overcast, 0 to 1: see overcastLight and clouds.ts's overcastCover. Left out, 0. */
	overcast?: number;
	/** Its CloudLayers drawn (roswaalDrawn.ts's drawnCloudLayers), in the file's order; none left out. */
	layers?: CloudLayerSettings[];
}

/** A MistEffect's settings as the view draws them (Roswaal's own: roswaalObjects.ts; viewport/mist.ts). */
export interface MistSettings {
	/** Height, studs: the mist's top, world Y, where it is half as thick. */
	height: number;
	/** Falloff, studs: how far above and below Height it thins from thick to none. */
	falloff: number;
	/** Density, 0 to 1: the share of what lies Distance away inside it that it hides. */
	density: number;
	/** Distance, studs: how far from the camera it thickens. */
	distance: number;
	/** Color and SunColor, linear; Glow, 0 to 1: how much brighter it is toward the sun. */
	colour: number[];
	sunColour: number[];
	glow: number;
	/** Patchiness, 0 to 1, and WispSize, studs: how it breaks into wisps, and how big they are. */
	patchiness: number;
	wispSize: number;
	/** Wind, and Speed towards Direction as x and z, studs a second. */
	wind: CloudWind;
	drift: [number, number];
	/** Workspace.GlobalWind's x and z, studs a second. */
	globalWind: [number, number];
	/**
	 * What the wisps move with, x and z, studs a second: none as read. The
	 * view's (mist.ts's mistAsDrawn) is the drift, with GlobalWind where Wind
	 * says so.
	 */
	motion: [number, number];
}

/** A WeatherEffect's Precipitation. */
export type WeatherFall = "None" | "Rain" | "Snow" | "Sleet";

/** A WeatherEffect's settings as the view draws them (Roswaal's own: roswaalObjects.ts). */
export interface WeatherSettings {
	precipitation: WeatherFall;
	/** 0 to 1: how heavily it falls. */
	intensity: number;
	/** Color, linear. */
	colour: number[];
	/** Whether it is blown by Workspace.GlobalWind, as a CloudEffect's Wind. */
	wind: CloudWind;
	/** Angle towards Direction, as x and z studs across a stud fallen (its tangent): where no wind blows. */
	slant: [number, number];
	/** 0 to 1. */
	wetness: number;
	/** 0 to 1. */
	snowCover: number;
	splashes: boolean;
	/** Whether rain runs off edges in drips (EdgeDrips), and how many of them, 0 to 1 (DripAmount). */
	edgeDrips: boolean;
	dripAmount: number;
	/** Workspace.GlobalWind's x and z, studs a second: what it is blown by where the wind is previewed. */
	globalWind: [number, number];
	/** The wind it is blown by as drawn (viewport/weather.ts's weatherAsDrawn): none as read. */
	blown?: [number, number];
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linRgb = (c: number[]) => c.map(lin);
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

function prop<T>(inst: RbxInstance | undefined, name: string, fallback: T): T {
	const v = inst?.props.get(name)?.value;
	return v === undefined ? fallback : (v as T);
}

/**
 * Whether a place's Lighting asks for Soft: LightingStyle, which replaced
 * Technology (deprecated), Soft 1 and Realistic 0. A file from before it
 * has Technology alone: Legacy, Voxel and Compatibility light their light
 * objects in voxels, as Soft does; ShadowMap and Future per pixel, as
 * Realistic. Neither, Realistic.
 */
export function lightingSoft(lighting: RbxInstance | undefined): boolean {
	const style = lighting?.props.get("LightingStyle")?.value;
	if (typeof style === "number") return style === 1;
	const technology = lighting?.props.get("Technology")?.value;
	return typeof technology === "number" && technology <= 2;
}

/**
 * Whether the place was last saved with the Compatibility lighting, or
 * before there was a choice of it, and not since LightingStyle took its
 * place. Studio opens such a place with a ColorGradingEffect of Retro put in
 * its Lighting and a Brightness of 3 made 3.135 (a place saved with each
 * Technology, opened there 21 Dec 2026); Voxel and those after it keep
 * theirs. The place is drawn as Studio opens it, and nothing written.
 */
function oldTechnology(lighting: RbxInstance | undefined): boolean {
	if (!lighting || typeof lighting.props.get("LightingStyle")?.value === "number") return false;
	const technology = lighting.props.get("Technology")?.value;
	return typeof technology !== "number" || technology === 2;
}
const OLD_BRIGHTNESS = 1.045;

/** "14:30:00" as hours, as TimeOfDay stores it. */
function hours(inst: RbxInstance | undefined): number {
	const v = inst?.props.get("TimeOfDay")?.value;
	const s =
		v instanceof Uint8Array ? new TextDecoder().decode(v) : typeof v === "string" ? v : "14:00:00";
	const [h, m, sec] = s.split(":").map(Number);
	return (h || 0) + (m || 0) / 60 + (sec || 0) / 3600;
}

/**
 * Where the sun is, as Lighting:GetSunDirection() answers in Studio, sampled
 * at eight times of day and six latitudes: the hour turns it round a circle
 * tilted towards +Z by the latitude less 23.5°. East is +X.
 */
export function sunDirection(time: number, latitude: number): number[] {
	const h = ((time - 12) / 24) * Math.PI * 2;
	const tilt = ((latitude - 23.5) * Math.PI) / 180;
	return [-Math.cos(tilt) * Math.sin(h), Math.cos(tilt) * Math.cos(h), Math.sin(tilt)];
}

/** Where the moon is, as Lighting:GetMoonDirection() answers: the sun's turned half a day, on the same tilt. */
export function moonDirection(sun: readonly number[]): number[] {
	return [-sun[0], -sun[1], sun[2]];
}

/**
 * The sky's light on everything at EnvironmentDiffuseScale 1, nearly even
 * from every side: under Studio's own sky, with no Sky in the place, and
 * under a new place's Sky (TEMPLATE_SKY), each measured on a grey ball in
 * Studio (21 and 25 Dec 2026). Under that Sky it is not even: see SKY_TILT. Under a Sky of other images it is grey: fitted under
 * a dark space Sky to captures of a grey floor in shadow under open sky,
 * beside it in the sun (22 Nov 2026).
 */
const FILL = [0.35, 0.85, 1.27];
const TEMPLATE_FILL = [0.4, 0.6, 0.954];
const IMAGES_FILL = [0.58, 0.58, 0.58];
/** The top image of the Sky Studio's templates put in a new place. */
const TEMPLATE_SKY = "6412503613";
/**
 * How a new place's Sky lights what faces up and what faces down otherwise
 * than what faces level, at EnvironmentDiffuseScale 1: deep blue from above,
 * grey from below. Each is times the square of how far a face turns that
 * way. Measured on a grey ball in Studio's screen captures (25 Dec 2026), lit
 * by the sky alone, from the side, above and below: within 3% from every
 * side, 6% straight down. Terrain's Clouds did not change it, nor did the
 * Atmosphere by more than 3%; with no Sky in the place the ball was near even.
 */
const SKY_TILT = { up: [-0.267, -0.248, 0.026], down: [-0.067, -0.232, -0.547] };
/** Studio's sky as its captures show it, run back through our display transform, for an Atmosphere of Density 0.3. */
const ZENITH = [0.3674, 0.8253, 1.3442];
const HORIZON = [0.6634, 1.0194, 1.2778];

/**
 * How much of a part's light Atmosphere's haze takes a stud, for a Density:
 * what is left after d studs is exp(-d * hazePerStud(Density)). Fitted to
 * Studio's screen captures (5 Dec 2026) of grey panels 25 to 3,500 studs
 * off, at Density 0.1, 0.26, 0.5 and 0.8 against Density 0: the loss a stud
 * was 1.0e-5, 4.9e-4, 6.6e-3 and 4.4e-2, the fourth power of Density to
 * within 8% at each, and the same along a row from 100 to 3,500 studs, so
 * a plain exponential. It was the same at 200 studs up as at 5,000, looking
 * 28 degrees up as down, and with the sun before the panels as behind them:
 * no thinning with height, and nothing of the sun's direction. Offset, Color
 * and Decay did not change it (Haze and Glare 0).
 */
export const HAZE_RATE = 0.107;
export function hazePerStud(density: number): number {
	const d = Math.max(0, Math.min(1, density));
	return HAZE_RATE * d * d * d * d;
}

/**
 * How much of the haze's colour is the sky's one mean colour, for an Offset;
 * the rest is the sky behind the part. In Studio's captures a panel wholly
 * in haze was the sky behind it at Offset 0, so it vanished, and one flat
 * colour at Offset 1, the same looking up, down and level: under a plain
 * Sky about the sky's mean. Between them, level with the camera, 0.2, 0.6
 * and 0.9 of the way at Offset 0.25, 0.5 and 0.75: a smooth step.
 */
export function hazeMeanShare(offset: number): number {
	const o = Math.max(0, Math.min(1, offset));
	return o * o * (3 - 2 * o);
}

/**
 * The colour parts fade into: the sky behind them, taken as `behind`, and
 * the sky's mean by Offset's share. Atmosphere's Color and Decay are not in
 * it: with Haze 0 neither changed a panel in Studio's captures.
 */
export function hazeColourOf(
	behind: readonly number[],
	mean: readonly number[],
	offset: number,
): number[] {
	return mix([...behind], [...mean], hazeMeanShare(offset));
}

/**
 * Neon's light before the haze, in the light the display curve takes, for a
 * channel of its colour (linear, 0 to 1) and its Transparency: what the
 * haze dims, as it dims a lit part's. Fitted to Studio's screen captures
 * (5 Dec 2026) of grey Neon panels, 60 to 255, 300 studs off at Density 0.3
 * to 0.6: each face was the display curve of this light times what the haze
 * left, to 3 display levels on the whole and 11 at most where no glow lit
 * it. The light is the square of the colour, 23.8 at full: far past the
 * curve's top, so a bright Neon stays full, and keeps its glow, until the
 * haze has taken most of it. It was 0.82, 0.68 and 0.37 of that at a
 * Transparency of 0.1, 0.2 and 0.5; at 0.5 a bright face was up to 26
 * levels brighter than this until the haze had taken most of its light.
 */
export const NEON_LIGHT = 23.8;
export const NEON_LIGHT_FADE = 2;
export function neonLight(colour: number, transparency = 0): number {
	return NEON_LIGHT * colour * colour * Math.exp(-NEON_LIGHT_FADE * transparency);
}

/** The display curve for a grey before its gamma, as the shaders' `curve`: 0 to 1. */
export function greyCurve(light: number): number {
	const y =
		(light * (light + 0.0245786) - 0.000090537) /
		(light * (0.983729 * light + 0.432951) + 0.238081);
	return Math.max(0, Math.min(1, y));
}

/**
 * A Neon face in the haze, as the shaders' neonAir: `face` is the face with
 * no haze (the shaders' neonLevel, on the display scale, 0 to 1), `left`
 * what the haze leaves of a part's light at its distance. The curve of the
 * light left, and what the face with no haze differs from the curve by,
 * gone by the square of what is left; so with no haze the face is as it
 * was. The haze's own colour is added after, by the shaders.
 */
export function neonInHaze(face: number, colour: number, transparency: number, left: number) {
	const light = neonLight(colour, transparency);
	const shown = Math.max(0, Math.min(1, face)) ** 2.2;
	const hazed = greyCurve(light * left) + (shown - greyCurve(light)) * left * left;
	return Math.max(0, Math.min(1, hazed)) ** (1 / 2.2);
}

/**
 * What a see-through Glass part leaves of what is behind it, on the display
 * scale, for what the haze leaves of a part's light at the Glass. In
 * Studio's screen captures (5 Dec 2026) a wall behind Glass, at a
 * Transparency of 0.3, 0.6 and 0.9, kept the square of what a bare wall
 * kept (0.60 and 0.18 for 0.77 and 0.44), and a wall 600 studs behind the
 * Glass what it kept bare times what the Glass's distance leaves: the haze
 * dims what shows through Glass again, by the Glass's own distance. Plastic
 * at a Transparency of 0.5 did not: it kept what a bare wall kept. The shaders
 * take it in light, where it is `left` as it is (webgpu.ts's glassOver).
 */
export function glassHazeLeft(left: number): number {
	return Math.max(0, Math.min(1, left)) ** (1 / 2.2);
}

/**
 * The mean colour of the sky made here, over every direction: its zenith
 * from 0.14 up, its horizon, and the ground below (see the shaders' sky).
 */
export function madeSkyMean(
	zenith: readonly number[],
	horizon: readonly number[],
	ground: readonly number[],
): number[] {
	return zenith.map((z, i) => 0.465 * z + 0.085 * horizon[i] + 0.45 * ground[i]);
}

/**
 * A Sky's images' mean colour as the view draws them, linear: `faces` are
 * their pixels, RGBA bytes, and `gain` the view's SKY_GAIN.
 */
export function skyImagesMean(faces: readonly ArrayLike<number>[], gain: number): number[] {
	const sum = [0, 0, 0];
	let n = 0;
	for (const px of faces) {
		for (let i = 0; i + 3 < px.length; i += 4) {
			for (let k = 0; k < 3; k++) sum[k] += (px[i + k] / 255) ** 2.2;
			n++;
		}
	}
	return sum.map((v) => (n ? (v / n) * gain : 0));
}

/**
 * A place's post effects, those that are on, under Lighting or Workspace's
 * Camera. Several of one kind add up: ColorCorrections' amounts sum and their
 * tints multiply, and the strongest Blur is the one drawn.
 */
export interface PostEffects {
	colour?: { brightness: number; contrast: number; saturation: number; tint: number[] };
	/** BlurEffect's Size. */
	blur?: number;
	bloom?: { intensity: number; size: number; threshold: number };
	depthOfField?: { far: number; near: number; focus: number; radius: number };
	sunRays?: { intensity: number; spread: number };
	/**
	 * Roswaal's SSREffect, enabled, in Lighting: see `roswaalObjects.ts`.
	 * The first one found; a second is ignored, as a second Bloom is.
	 */
	ssr?: SsrSettings;
	/**
	 * Roswaal's SketchbookEffect, enabled, in Lighting: see `roswaalObjects.ts`.
	 * The first one found.
	 */
	sketchbook?: SketchbookEffectSettings;
	/**
	 * Roswaal's PainterlyEffect, enabled, in Lighting: see `roswaalObjects.ts`.
	 * The first one found. Not drawn while a SketchbookEffect is.
	 */
	painterly?: PainterlyEffectSettings;
	/**
	 * A ColorGradingEffect's TonemapperPreset, the first one on: Retro draws
	 * the place with the pre-2019 curve (colorGrading.ts). None, or Default,
	 * is the curve the place is always drawn with.
	 */
	tonemapper?: "Default" | "Retro";
	/** Roswaal's LensEffect, enabled, in Lighting: see `lens.ts`. The first one found. */
	lens?: LensEffectSettings;
	/** Class names of effects that are on but not drawn yet, for Properties. */
	notDrawn: string[];
}

/**
 * Effects drawn so far; the rest are listed as not drawn yet. DepthOfFieldEffect
 * by WebGPU alone: WebGL2 leaves it out.
 */
const DRAWN_EFFECTS = new Set([
	"ColorCorrectionEffect",
	"BlurEffect",
	"BloomEffect",
	"DepthOfFieldEffect",
	"ColorGradingEffect",
]);

/** An SSREffect's settings, each within its range: see `ROSWAAL_CLASSES.SSREffect`. */
export interface SsrSettings {
	/** 0 to 1: how much of a reflection the screen gives, over the probe's. */
	intensity: number;
	/** Studs a reflected ray is followed. */
	maxDistance: number;
	/** Studs deep a surface on screen is taken to be. */
	thickness: number;
	/**
	 * Materials, by Enum.Material name, and how much at least each reflects,
	 * 0 to 1: a part of one reflects the more of this and its Reflectance.
	 * An SSRMaterialProperties' Reflectance for its material, and the
	 * SSREffect's own Materials for any other.
	 */
	materials: Readonly<Record<string, number>>;
	/**
	 * The colour a material's reflections are multiplied by, each part 0 to
	 * 1, by Enum.Material name: an SSRMaterialProperties' Tint. Left out
	 * where none tints, and a material without one is white.
	 */
	tints?: Readonly<Record<string, readonly [number, number, number]>>;
}

/**
 * An SSREffect's settings with its SSRMaterialProperties read: each enabled
 * one directly inside it stands for its material over the effect's own
 * Materials, which is the shorthand for the rest. Two for one material: the
 * first, as the first SSREffect is the one drawn.
 */
function ssrSettings(effect: RoswaalObject): SsrSettings {
	const materials = { ...(effect.values.Materials as Record<string, number>) };
	const tints: Record<string, readonly [number, number, number]> = {};
	for (const [material, own] of usedMaterials(effect)) {
		materials[material] = own.values.Reflectance as number;
		const [r, g, b] = own.values.Tint as number[];
		if (r < 255 || g < 255 || b < 255) tints[material] = [r / 255, g / 255, b / 255];
	}
	return {
		intensity: effect.values.Intensity as number,
		maxDistance: effect.values.MaxDistance as number,
		thickness: effect.values.Thickness as number,
		materials,
		...(Object.keys(tints).length > 0 ? { tints } : {}),
	};
}

/** A PainterlyEffect's brush: see `ROSWAAL_CLASSES.PainterlyEffect`. */
export type PainterlyBrush = "Bristle" | "Soft" | "Dab";

/** A PainterlyEffect's settings, each within its range: see `ROSWAAL_CLASSES.PainterlyEffect`. */
export interface PainterlyEffectSettings {
	intensity: number;
	/** The broadest strokes' breadth, in pixels of a view 1080 high. */
	strokeSize: number;
	strokeSpread: number;
	layers: number;
	/** A stroke's length, in its own breadths. */
	strokeLength: number;
	overlap: number;
	brush: PainterlyBrush;
	/** The painter's light's hues, each part from 0 to 1, and how far it is laid. */
	shadowTint: [number, number, number];
	lightTint: [number, number, number];
	bandTint: [number, number, number];
	paletteStrength: number;
	saturation: number;
	skyStrokes: boolean;
}

function painterlyEffectSettings(effect: RoswaalObject): PainterlyEffectSettings {
	const v = effect.values;
	const colour = (c: unknown) =>
		(c as number[]).map((part) => part / 255) as [number, number, number];
	return {
		intensity: v.Intensity as number,
		strokeSize: v.StrokeSize as number,
		strokeSpread: v.StrokeSpread as number,
		layers: v.Layers as number,
		strokeLength: v.StrokeLength as number,
		overlap: v.Overlap as number,
		brush: v.Brush as PainterlyBrush,
		shadowTint: colour(v.ShadowTint),
		lightTint: colour(v.LightTint),
		bandTint: colour(v.BandTint),
		paletteStrength: v.PaletteStrength as number,
		saturation: v.Saturation as number,
		skyStrokes: v.SkyStrokes === true,
	};
}

/** A SketchbookEffect's settings, each within its range: see `ROSWAAL_CLASSES.SketchbookEffect`. */
export interface SketchbookEffectSettings {
	/** 0 to 1: how much of the picture is the page. */
	intensity: number;
	/** Pixels of a view 1080 high. */
	lineWidth: number;
	/** The ink, each part 0 to 1. */
	lineColor: readonly [number, number, number];
	/** What the lines are drawn with. */
	lineStyle: SketchbookLineStyle;
	/** 0 to 1: how many creases are drawn beside the silhouettes; a half is the hand's own share. */
	lineDetail: number;
	/** 0 to 1: how heavy the hand that paints. */
	wash: number;
	/** The bare paper, each part 0 to 1. */
	paperTone: readonly [number, number, number];
	/** 0 to 1: how much of the page is left unpainted, none to all of it. */
	edgeFade: number;
	/** Studs past which the page is left a drawing; 0 never. */
	distanceFade: number;
	/** What is made of the selection. */
	selection: SketchbookSelectionStyle;
	hatchStyle: SketchbookHatchStyle;
	shadingStyle: SketchbookShadingStyle;
	paperType: SketchbookPaperType;
	edgeStyle: SketchbookEdgeStyle;
	edgeFadeShape: SketchbookEdgeFadeShape;
	/** 0 to 1, as Roblox's Transparency: how far the lines are left out. */
	outlinesTransparency: number;
	/** 0 to 1: how far the hatching is left out. */
	shadingTransparency: number;
	/** 0 to 1: how far the colour is left out, the paper under it left. */
	colorTransparency: number;
	palette: SketchbookPalette;
	/** Palette Duotone's two colours, each part 0 to 1. */
	duotoneDark: readonly [number, number, number];
	duotoneLight: readonly [number, number, number];
	/** 0 to 1: how much of the shade is filled with solid ink. */
	spotBlacks: number;
	/** The spot blacks' ink, each part 0 to 1. Left out, the default's. */
	spotColor?: readonly [number, number, number];
	/** What the lines and hatching are inked in: LineColor, or by the page's tone beneath. Left out, Fixed. */
	lineInk?: SketchbookLineInk;
	/** 0 to 1: how many lines run in toward the selection or the middle. */
	focusLines: number;
	/** What shade is hatched by: the frame's own tone, or the sun's light on the surface. */
	hatchBy: SketchbookHatchBy;
	/** 0 to 1: how far the drawing lightens with distance. */
	aerialPerspective: number;
	/** 0 to 1: how far the lines are drawn anew each step of BoilRate; 0 holds them still. */
	boil: number;
	/** The boil's steps a second. */
	boilRate: number;
	/** 0 to 1: how old the paper is. Left out, a new sheet. */
	age?: number;
	/** The sheet was once folded. */
	fold?: boolean;
	/** 0 to 1: how far Neon's glow is painted as a bloom in the paper instead. */
	neonBloom?: number;
	/**
	 * 0 to 1: how much of what the place reflects is painted. Left out, all
	 * of it, as a page was drawn before there was the setting.
	 */
	reflections?: number;
	/** Studs from the camera the page is painted about; 0 or left out, all of it. */
	focusDistance?: number;
	/** Studs from the focus painted whole: a ball's radius, or either side of the distance. */
	inFocusRadius?: number;
	/** What is painted about the focus: a ball about the point ahead, or a band of distances. Left out, Sphere. */
	focusShape?: SketchbookFocusShape;
	/** How a painted region meets one left a drawing. Left out, Automatic: each border as it was. */
	transitionStyle?: SketchbookTransitionStyle;
	/** 0 to 1: how wide that meeting is, a share of the border's distance or of half the view's height. */
	transitionWidth?: number;
	/** What the sky is on the page. Left out, Scene. */
	skyStyle?: SketchbookSkyStyle;
	/**
	 * 0 to 1, the same for the same effect: what EdgeFadeShape Splash's shape
	 * is drawn from. Left out, 0.
	 */
	seed?: number;
	/**
	 * How each line is drawn along its edge (heading Lines): see
	 * SketchbookLineControls. Each left out is its default, which draws the
	 * lines as they were before there were these.
	 */
	lineExtent?: number;
	lineFade?: SketchbookLineFade;
	lineFadeLength?: number;
	lineOvershoot?: number;
	linePressure?: SketchbookLinePressure;
	brushTexture?: SketchbookBrushTexture;
	/** ShadingStyle Oil's strokes: their breadth, pixels of a view 1080 high; how far they follow the form, and how thick the paint is, 0 to 1. */
	strokeSize?: number;
	strokeFlow?: number;
	impasto?: number;
	/** Which way oil's strokes lie on a surface: level (Contour) or down its slope (Slope). */
	strokeAlong?: SketchbookStrokeAlong;
	/**
	 * The painter's light over oil (the Painterly preset's): how far, 0 to
	 * 1, and the hues shade, light and the band between are turned to, each
	 * part 0 to 1.
	 */
	painterlyLight?: number;
	shadowTint?: readonly [number, number, number];
	lightTint?: readonly [number, number, number];
	bandTint?: readonly [number, number, number];
	/** How far oil's strokes are a bristle brush's, tapered and dry at their tails, 0 to 1. */
	strokeTaper?: number;
	/**
	 * How a material is drawn over the rest, by Enum.Material name: each
	 * enabled SketchbookMaterialProperties directly inside the effect, the
	 * first for a material. Left out where there is none.
	 */
	materials?: Readonly<Record<string, SketchbookMaterialSettings>>;
}
/**
 * A SketchbookMaterialProperties' or a SketchbookStyle's settings: each left
 * out is the next level's (the effect's own at the last).
 */
export interface SketchbookMaterialSettings {
	/** Keep: true, left as the place draws it; false, painted (Paint), whatever a level further out says. */
	keep?: boolean;
	/** The ink, each part 0 to 1. */
	lineColor?: readonly [number, number, number];
	/** None draws no lines on it. */
	lineStyle?: SketchbookLineStyle | "None";
	/** Clouds alone: the outline's width, pixels of a view 1080 high. A part's lines are the page's width. */
	lineWidth?: number;
	hatchStyle?: SketchbookHatchStyle;
	shadingStyle?: SketchbookShadingStyle;
	/** 0 to 1: how heavy the hand that paints it. */
	wash?: number;
	lineExtent?: number;
	lineFade?: SketchbookLineFade;
	lineFadeLength?: number;
	lineOvershoot?: number;
	linePressure?: SketchbookLinePressure;
	brushTexture?: SketchbookBrushTexture;
	/** The effect's other settings, each as SketchbookEffectSettings has it. */
	intensity?: number;
	lineInk?: SketchbookLineInk;
	lineDetail?: number;
	outlinesTransparency?: number;
	shadingTransparency?: number;
	colorTransparency?: number;
	hatchBy?: SketchbookHatchBy;
	spotBlacks?: number;
	spotColor?: readonly [number, number, number];
	palette?: SketchbookPalette;
	duotoneDark?: readonly [number, number, number];
	duotoneLight?: readonly [number, number, number];
	aerialPerspective?: number;
	boil?: number;
	strokeSize?: number;
	strokeFlow?: number;
	impasto?: number;
}
/** LineInk: LineColor as it is (Fixed), or it and its light counterpart by the page's tone beneath (Contrast). */
export type SketchbookLineInk = "Fixed" | "Contrast";
/** LineFade: how a line fades along its edge. */
export type SketchbookLineFade = "None" | "Ends" | "Centre";
/** LinePressure: how the hand presses along a line. */
export type SketchbookLinePressure = "Even" | "Taper" | "Swell";
/** BrushTexture: a brush's texture along its line (LineStyle Brush). */
export type SketchbookBrushTexture = "Smooth" | "Dry" | "Wet";

const LINE_FADES: readonly SketchbookLineFade[] = ["None", "Ends", "Centre"];
const LINE_PRESSURES: readonly SketchbookLinePressure[] = ["Even", "Taper", "Swell"];
const BRUSH_TEXTURES: readonly SketchbookBrushTexture[] = ["Smooth", "Dry", "Wet"];
const LINE_STYLES: readonly (SketchbookLineStyle | "None")[] = [
	"Ink",
	"Pencil",
	"Charcoal",
	"Brush",
	"Technical",
	"GPen",
	"None",
];

const LINE_INKS: readonly SketchbookLineInk[] = ["Fixed", "Contrast"];
const HATCH_BY: readonly SketchbookHatchBy[] = ["Tone", "Light"];
/** The numbers and colours of a per-part level read as they are, and where each goes. */
const PER_PART_NUMBERS = [
	["Intensity", "intensity"],
	["LineDetail", "lineDetail"],
	["OutlinesTransparency", "outlinesTransparency"],
	["ShadingTransparency", "shadingTransparency"],
	["ColorTransparency", "colorTransparency"],
	["SpotBlacks", "spotBlacks"],
	["AerialPerspective", "aerialPerspective"],
	["Boil", "boil"],
	["StrokeSize", "strokeSize"],
	["StrokeFlow", "strokeFlow"],
	["Impasto", "impasto"],
] as const;
const PER_PART_COLOURS = [
	["SpotColor", "spotColor"],
	["DuotoneDark", "duotoneDark"],
	["DuotoneLight", "duotoneLight"],
] as const;

/**
 * A per-part level's settings as the renderer reads them, from what it
 * overrides (roswaalObjects.ts's `overriddenSettings`, or a set of the
 * scene's SketchStyles, which is the same shape: plain names, only what is
 * overridden, colours 0 to 255). An enum counts where it is an item this
 * Roswaal knows; a setting of another kind is not there. Keep reads "Keep"
 * (or SketchbookMaterialProperties' older bool) as kept and "Paint" as
 * painted, where `paints`: on a material Paint is Inherit, as the effect paints.
 */
export function sketchbookStyleOf(
	values: Readonly<Record<string, unknown>>,
	paints = true,
): SketchbookMaterialSettings {
	const out: SketchbookMaterialSettings = {};
	const num = (name: string) => {
		const v = values[name];
		return typeof v === "number" && Number.isFinite(v) ? v : undefined;
	};
	const item = <T extends string>(name: string, items: readonly T[]) => {
		const v = values[name];
		return typeof v === "string" && (items as readonly string[]).includes(v) ? (v as T) : undefined;
	};
	const keep = values.Keep;
	if (keep === true || keep === "Keep") out.keep = true;
	else if (keep === "Paint" && paints) out.keep = false;
	const colour = (name: string): [number, number, number] | undefined => {
		const v = values[name];
		return Array.isArray(v) && v.length >= 3 ? [v[0] / 255, v[1] / 255, v[2] / 255] : undefined;
	};
	const ink = colour("LineColor");
	if (ink) out.lineColor = ink;
	const lineStyle = item("LineStyle", LINE_STYLES);
	if (lineStyle) out.lineStyle = lineStyle;
	const width = num("LineWidth");
	if (width !== undefined) out.lineWidth = width;
	const hatch = values.HatchStyle;
	if (typeof hatch === "string" && hatch !== "Inherit")
		out.hatchStyle = hatch as SketchbookHatchStyle;
	const shading = values.ShadingStyle;
	if (typeof shading === "string" && shading !== "Inherit")
		out.shadingStyle = shading as SketchbookShadingStyle;
	const wash = num("Wash");
	if (wash !== undefined) out.wash = wash;
	const extent = num("LineExtent");
	if (extent !== undefined) out.lineExtent = extent;
	const fade = item("LineFade", LINE_FADES);
	if (fade) out.lineFade = fade;
	const fadeLength = num("LineFadeLength");
	if (fadeLength !== undefined) out.lineFadeLength = fadeLength;
	const overshoot = num("LineOvershoot");
	if (overshoot !== undefined) out.lineOvershoot = overshoot;
	const pressure = item("LinePressure", LINE_PRESSURES);
	if (pressure) out.linePressure = pressure;
	const brush = item("BrushTexture", BRUSH_TEXTURES);
	if (brush) out.brushTexture = brush;
	for (const [name, key] of PER_PART_NUMBERS) {
		const v = num(name);
		if (v !== undefined) out[key] = v;
	}
	for (const [name, key] of PER_PART_COLOURS) {
		const v = colour(name);
		if (v) out[key] = v;
	}
	const lineInk = item("LineInk", LINE_INKS);
	if (lineInk) out.lineInk = lineInk;
	const hatchBy = item("HatchBy", HATCH_BY);
	if (hatchBy) out.hatchBy = hatchBy;
	const palette = values.Palette;
	if (typeof palette === "string" && palette !== "Inherit")
		out.palette = palette as SketchbookPalette;
	return out;
}
/**
 * What says where shade is hatched. Tone is the frame's own darkness, as the
 * page was first drawn: dark paint is hatched in full sun. Light is the
 * sun's share alone: its shadow and the faces turned from it, whatever
 * their paint.
 */
export type SketchbookHatchBy = "Tone" | "Light";
export type SketchbookHatchStyle =
	| "Crosshatch"
	| "Parallel"
	| "Stipple"
	| "Scribble"
	| "Contour"
	| "Halftone"
	| "Woodcut"
	| "None"
	| "Wavy"
	| "Zigzag"
	| "Engraving"
	| "CrossContour"
	| "Dashed";
/** StrokeAlong: oil's strokes level on a surface, or down its slope. */
export type SketchbookStrokeAlong = "Contour" | "Slope";
export type SketchbookLineStyle = "Ink" | "Pencil" | "Charcoal" | "Brush" | "Technical" | "GPen";
/** What the colour is laid in. Wash is watercolour; the first three are as they were first listed. */
export type SketchbookShadingStyle =
	| "Wash"
	| "Flat"
	| "Pencil"
	| "Gouache"
	| "InkWash"
	| "Marker"
	| "Pastel"
	| "Screentone"
	| "Oil";
export type SketchbookPaperType =
	| "Sketchbook"
	| "ColdPress"
	| "HotPress"
	| "Toned"
	| "Newsprint"
	| "Canvas";
export type SketchbookEdgeStyle =
	| "Ragged"
	| "Torn"
	| "Brushed"
	| "Soft"
	| "Bleed"
	| "Taped"
	| "Dry"
	| "Hatched"
	| "Stipple"
	| "Watercolour";
/** What the edge fade leaves unpainted. Ellipse is the page as it was first drawn. */
export type SketchbookEdgeFadeShape =
	| "Ellipse"
	| "Margins"
	| "Corners"
	| "Bands"
	| "Selection"
	| "Splash"
	| "Diagonal"
	| "Horizon"
	| "Grounded";
/**
 * What the sky is on the page. Scene is the sky as the place draws it,
 * painted as the rest is, and the page as it was first drawn; Paper leaves
 * it bare; Wash lays one soft tone for it.
 */
export type SketchbookSkyStyle = "Scene" | "Paper" | "Wash";
/**
 * What SketchbookEffect paints about its focus. Sphere: a ball about the
 * point FocusDistance straight ahead of the camera. Band: every distance
 * from the camera within InFocusRadius of FocusDistance, as the page was
 * first drawn.
 */
export type SketchbookFocusShape = "Sphere" | "Band";
/**
 * How SketchbookEffect's painted regions meet those left a drawing.
 * Automatic is each border as it was first drawn.
 */
export type SketchbookTransitionStyle = "Automatic" | "Soft" | "Ragged" | "Hard" | "Hatched";
/** The finished page's colours. Natural is the page's own. */
export type SketchbookPalette =
	| "Natural"
	| "Sepia"
	| "Cyanotype"
	| "Duotone"
	| "Monochrome"
	| "Sanguine"
	| "Risograph"
	| "Pastel"
	| "Moonlight"
	| "Vintage";
/**
 * What a page makes of the selection. None: nothing, it is drawn as the
 * rest. PaintOnly: it alone is painted, and the rest left a drawing.
 * Ignore: it is left as the place draws it, and the rest is the page.
 * PaintExcept: it alone is left a drawing, and the rest is painted.
 */
export type SketchbookSelectionStyle = "None" | "PaintOnly" | "Ignore" | "PaintExcept";

/**
 * An effect's own number from 0 to 1: from its UniqueId, which a place keeps
 * for it across saves and no other instance has, or its name where it has
 * none. So a Splash is the same shape every time the place is opened, and
 * another effect's is another.
 */
function sketchbookSeed(inst: RbxInstance): number {
	const id = inst.props.get("UniqueId")?.value;
	const text = typeof id === "string" && id !== "" ? id : inst.name;
	let h = 2166136261;
	for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 16777619);
	return (h >>> 0) / 4294967296;
}

function sketchbookEffectSettings(effect: RoswaalObject): SketchbookEffectSettings {
	const v = effect.values;
	const colour = (c: unknown) =>
		(c as number[]).map((part) => part / 255) as [number, number, number];
	// Its materials, as an SSREffect's are read: the first enabled one for each.
	const materials: Record<string, SketchbookMaterialSettings> = {};
	const known = ROSWAAL_CLASSES.SketchbookMaterialProperties;
	for (const [material, own] of usedMaterials(effect))
		materials[material] = sketchbookStyleOf(overriddenSettings(known, own.values), false);
	// The Lines heading's settings, each by its name; only where there are
	// lines to draw, or a part may have some on a page whose own are left out.
	const lined = (v.LineWidth as number) > 0;
	const lines = lined ? sketchbookStyleOf(v) : {};
	return {
		intensity: v.Intensity as number,
		lineWidth: v.LineWidth as number,
		lineColor: colour(v.LineColor),
		lineStyle: v.LineStyle as SketchbookLineStyle,
		lineDetail: v.LineDetail as number,
		wash: v.Wash as number,
		paperTone: colour(v.PaperTone),
		edgeFade: v.EdgeFade as number,
		distanceFade: v.DistanceFade as number,
		selection: v.Selection as SketchbookSelectionStyle,
		hatchStyle: v.HatchStyle as SketchbookHatchStyle,
		shadingStyle: v.ShadingStyle as SketchbookShadingStyle,
		paperType: v.PaperType as SketchbookPaperType,
		edgeStyle: v.EdgeStyle as SketchbookEdgeStyle,
		edgeFadeShape: v.EdgeFadeShape as SketchbookEdgeFadeShape,
		outlinesTransparency: v.OutlinesTransparency as number,
		shadingTransparency: v.ShadingTransparency as number,
		colorTransparency: v.ColorTransparency as number,
		palette: v.Palette as SketchbookPalette,
		duotoneDark: colour(v.DuotoneDark),
		duotoneLight: colour(v.DuotoneLight),
		spotBlacks: v.SpotBlacks as number,
		spotColor: colour(v.SpotColor),
		lineInk: v.LineInk as SketchbookLineInk,
		focusLines: v.FocusLines as number,
		hatchBy: v.HatchBy as SketchbookHatchBy,
		aerialPerspective: v.AerialPerspective as number,
		boil: v.Boil as number,
		boilRate: v.BoilRate as number,
		age: v.Age as number,
		fold: v.Fold === true,
		neonBloom: v.NeonBloom as number,
		reflections: v.Reflections as number,
		focusDistance: v.FocusDistance as number,
		inFocusRadius: v.InFocusRadius as number,
		focusShape: v.FocusShape as SketchbookFocusShape,
		transitionStyle: v.TransitionStyle as SketchbookTransitionStyle,
		transitionWidth: v.TransitionWidth as number,
		skyStyle: v.SkyStyle as SketchbookSkyStyle,
		seed: sketchbookSeed(effect.inst),
		strokeSize: v.StrokeSize as number,
		strokeFlow: v.StrokeFlow as number,
		impasto: v.Impasto as number,
		strokeAlong: v.StrokeAlong as SketchbookStrokeAlong,
		painterlyLight: v.PainterlyLight as number,
		shadowTint: colour(v.ShadowTint),
		lightTint: colour(v.LightTint),
		bandTint: colour(v.BandTint),
		strokeTaper: v.StrokeTaper as number,
		...(lines.lineExtent !== undefined ? { lineExtent: lines.lineExtent } : {}),
		...(lines.lineFade ? { lineFade: lines.lineFade } : {}),
		...(lines.lineFadeLength !== undefined ? { lineFadeLength: lines.lineFadeLength } : {}),
		...(lines.lineOvershoot !== undefined ? { lineOvershoot: lines.lineOvershoot } : {}),
		...(lines.linePressure ? { linePressure: lines.linePressure } : {}),
		...(lines.brushTexture ? { brushTexture: lines.brushTexture } : {}),
		...(Object.keys(materials).length > 0 ? { materials } : {}),
	};
}

/**
 * Roswaal's own effects within `holder`, at any depth, that apply there
 * (`appliesWithin`): an SSREffect inside Lighting, or inside a Sky or a
 * Folder in it. The first of each class found, enabled; a second is ignored,
 * as a second Bloom is.
 */
function readOwnEffects(holder: RbxInstance, post: PostEffects): void {
	// Which of several is drawn is the core's to say (roswaalDrawn.ts), as
	// Properties says it.
	const drawn = drawnEffects(holder);
	const ssr = drawn.get("SSREffect");
	const sketchbook = drawn.get("SketchbookEffect");
	if (ssr) post.ssr ??= ssrSettings(ssr);
	if (sketchbook) post.sketchbook ??= sketchbookEffectSettings(sketchbook);
	const painterly = drawn.get("PainterlyEffect");
	if (painterly) post.painterly ??= painterlyEffectSettings(painterly);
	const lens = drawn.get("LensEffect");
	if (lens) post.lens ??= lensEffectSettings(lens);
}

export function readPostEffects(holders: (RbxInstance | undefined)[]): PostEffects {
	const post: PostEffects = { notDrawn: [] };
	const num = (inst: RbxInstance, name: string, fallback: number) => {
		const v = inst.props.get(name)?.value;
		return typeof v === "number" ? v : fallback;
	};
	for (const holder of holders) {
		if (holder) readOwnEffects(holder, post);
		for (const e of holder?.children ?? []) {
			if (!e.className.endsWith("Effect") || e.className === "Atmosphere") continue;
			if (e.props.get("Enabled")?.value === false) continue;
			if (!DRAWN_EFFECTS.has(e.className) && !post.notDrawn.includes(e.className))
				post.notDrawn.push(e.className);
			switch (e.className) {
				case "ColorCorrectionEffect": {
					const was = post.colour ?? { brightness: 0, contrast: 0, saturation: 0, tint: [1, 1, 1] };
					const tint = prop<number[]>(e, "TintColor", [1, 1, 1]);
					post.colour = {
						brightness: was.brightness + num(e, "Brightness", 0),
						contrast: was.contrast + num(e, "Contrast", 0),
						saturation: was.saturation + num(e, "Saturation", 0),
						tint: was.tint.map((v, i) => v * (tint[i] ?? 1)),
					};
					break;
				}
				case "BlurEffect":
					post.blur = Math.max(post.blur ?? 0, num(e, "Size", 24));
					break;
				case "BloomEffect":
					post.bloom ??= {
						intensity: num(e, "Intensity", 0.4),
						size: num(e, "Size", 24),
						threshold: num(e, "Threshold", 0.95),
					};
					break;
				case "DepthOfFieldEffect":
					post.depthOfField ??= {
						far: num(e, "FarIntensity", 0.1),
						near: num(e, "NearIntensity", 0.75),
						focus: num(e, "FocusDistance", 0.05),
						radius: num(e, "InFocusRadius", 30),
					};
					break;
				case "ColorGradingEffect":
					// Enum.TonemapperPreset: Default 0, Retro 1.
					post.tonemapper ??= num(e, "TonemapperPreset", 0) === 1 ? "Retro" : "Default";
					break;
				case "SunRaysEffect":
					post.sunRays ??= { intensity: num(e, "Intensity", 0.25), spread: num(e, "Spread", 1) };
					break;
			}
		}
	}
	return post;
}

/** Effect names as Properties lists them: "ColorCorrection", not "ColorCorrectionEffect". */
function effectNames(post: PostEffects): string {
	const on = [
		post.colour && "ColorCorrection",
		post.blur !== undefined && "Blur",
		post.bloom && "Bloom",
		post.depthOfField && "DepthOfField",
		post.tonemapper && "ColorGrading",
	].filter(Boolean) as string[];
	const later = post.notDrawn.map((c) => `${c.replace(/Effect$/, "")} (not drawn yet)`);
	return [...on, ...later].join(", ");
}

/** The light an Ambient of 1 gives: see readLighting. */
const AMBIENT = 1.63;

/**
 * The share of the sky's light a surface shows whatever its colour, at an
 * EnvironmentSpecularScale of 1: what a black part under open sky shows.
 * Fitted to Studio's capture of a board of vivid plastics, in the channels
 * their colours have none of (21 Dec 2026).
 */
const SKY_SHEEN = 0.0235;

/**
 * How bright the Retro look's light on what faces straight from the sun is,
 * beside the sun's own: fitted to Studio's captures of a grey ball (21 Dec
 * 2026). The Default look has none.
 */
const SUN_BACK = 0.32;

/**
 * What a ColorShift, linear, does to the light it is of: its hue, the
 * light's strength kept. Fitted to Studio's captures of the ball under red,
 * yellow, violet, white, grey and an orange between (21 Dec 2026), within a
 * twentieth: a grey one does nothing, and the brighter the shift the more of
 * its hue it gives, all of it from two thirds.
 */
export function shiftTint(shift: readonly number[]): number[] {
	const mean = (shift[0] + shift[1] + shift[2]) / 3;
	const whole = 1 / (mean + Math.max(0, 0.4 - 0.9 * mean * mean));
	return shift.map((v) => Math.max(0, 1 + (v - mean) * whole));
}

export function readLighting(doc: RbxDocument): LightingParams {
	const lighting = doc.roots.find((r) => r.className === "Lighting");
	const atmosphere = lighting?.children.find((c) => c.className === "Atmosphere");
	const sky = lighting?.children.find((c) => c.className === "Sky");
	const notes: [string, string][] = [];
	const workspace = doc.roots.find((r) => r.className === "Workspace");
	const post = readPostEffects([
		lighting,
		workspace?.children.find((c) => c.className === "Camera"),
	]);
	const old = oldTechnology(lighting);
	if (old) post.tonemapper ??= "Retro";

	const latitude = prop(lighting, "GeographicLatitude", 41.733);
	let sun = sunDirection(hours(lighting), latitude);
	const day = Math.max(0, Math.min(1, sun[1] * 4 + 0.25));
	// Below the horizon, the moon: opposite, and faint.
	const moon = sun[1] < 0;
	if (moon) sun = moonDirection(sun);
	const brightness = prop(lighting, "Brightness", 2) * (old ? OLD_BRIGHTNESS : 1);
	// Low sun is warmer: the light has come through more air.
	// The high sun's colour and strength fitted to Studio's capture of a cube
	// in the sun beside its shadow, with Studio's camera there (16 Nov 2026).
	const warm = mix([1, 0.62, 0.38], [1, 0.97, 0.98], Math.min(1, Math.max(0, sun[1] * 3)));
	const sunlight = moon
		? [0.12, 0.14, 0.2].map((v) => v * brightness * 0.12)
		: warm.map((v) => v * brightness * 0.88);
	const topTint = shiftTint(linRgb(prop(lighting, "ColorShift_Top", [0, 0, 0])));
	const sunColour = sunlight.map((v, i) => v * topTint[i]);
	const size = prop(sky, "SunAngularSize", 21);

	const skyFill = prop(lighting, "EnvironmentDiffuseScale", 0);
	const images = skyboxOf(sky);
	const fill = !images ? FILL : images.Up === TEMPLATE_SKY ? TEMPLATE_FILL : IMAGES_FILL;
	const skyStrength = skyFill * (0.06 + 0.94 * day);
	const skyLight = fill.map((v) => v * skyStrength);
	// Under the sky, the brighter of Ambient and OutdoorAmbient in each channel;
	// indoors, Ambient alone. As bright the one as the other: 1.63 times its
	// linear colour, fitted to Studio's captures of a closed room with Ambient
	// black and mid grey (16 Nov 2026), and of a chart of greys and a ball
	// under open sky (21 Dec 2026).
	const inside = linRgb(prop(lighting, "Ambient", [0.275, 0.275, 0.275]));
	const outside = linRgb(prop(lighting, "OutdoorAmbient", [0.5, 0.5, 0.5])).map(
		(v, i) => Math.max(v, inside[i]) * AMBIENT,
	);
	// GlobalShadows off, nothing is indoors: the light under the sky is
	// everywhere, OutdoorAmbient in it, whatever the documentation says.
	const shadows = prop<boolean>(lighting, "GlobalShadows", true);
	const indoor = shadows ? inside.map((v) => v * AMBIENT) : outside;
	const ambient = shadows ? outside.map((v, i) => v - indoor[i] + skyLight[i]) : [0, 0, 0];
	// The Retro look lights what faces from the sun too, where nothing is in
	// shadow: with GlobalShadows on, only shapes' edges show any.
	const bottomTint = shiftTint(linRgb(prop(lighting, "ColorShift_Bottom", [0, 0, 0])));
	const sunBack =
		!shadows && post.tonemapper === "Retro"
			? sunlight.map((v, i) => v * SUN_BACK * bottomTint[i])
			: undefined;

	// Blue overhead, the Atmosphere's colour at the horizon, thicker haze
	// washing the blue out; dark at night.
	const density = atmosphere ? prop(atmosphere, "Density", 0.395) : 0;
	const hazeTint = atmosphere
		? linRgb(prop(atmosphere, "Color", [0.78, 0.78, 0.78]))
		: [0.62, 0.72, 0.86];
	const decay = atmosphere
		? linRgb(prop(atmosphere, "Decay", [0.42, 0.44, 0.49]))
		: [0.5, 0.5, 0.5];
	const thick = Math.max(0, Math.min(1, (density - 0.3) * 1.4));
	const haze = hazeTint.map((v) => v * 1.8);
	const zenith = mix(ZENITH, haze, thick * 0.6).map((v) => v * (0.04 + 0.96 * day));
	// Towards sunset the horizon takes the Decay colour, the light that got through.
	const lowSun = 1 - Math.min(1, Math.abs(sun[1]) * 3);
	const horizon = mix(
		mix(HORIZON, haze, thick),
		decay.map((v) => v * 2),
		moon ? 0 : lowSun * 0.6,
	).map((v) => v * (0.05 + 0.95 * day));

	const ground = horizon.map((v) => v * 0.32);
	const hazeOffset = atmosphere ? prop(atmosphere, "Offset", 0) : 0;

	notes.push([
		"Haze",
		atmosphere ? `Atmosphere, density ${+density.toFixed(3)}` : "Lighting's fog, no Atmosphere",
	]);
	notes.push([moon ? "Moonlight" : "Sunlight", `Latitude ${+latitude.toFixed(1)}°`]);
	const skybox = skyboxOf(sky);
	const sunImage = prop<boolean>(sky, "CelestialBodiesShown", true)
		? imageOf(sky, "SunTextureId", "SunTextureContent")
		: undefined;
	if (sky) notes.push(["Sky", skybox ? "Its images, once downloaded" : "Not all six images named"]);
	const effects = effectNames(post);
	if (effects) notes.push(["Post effects", effects]);
	// A CloudEffect draws its layers with or without Terrain's Clouds: a sky
	// of one's own needed Clouds with Cover showing first (the author, 22 Dec 2026).
	const cloudEffect = lighting ? readCloudEffect(lighting) : undefined;
	const read = readClouds(workspace) ?? (cloudEffect ? noTerrainClouds(workspace) : undefined);
	const sketch = read && readCloudSketch(workspace, lighting);
	const clouds = read && {
		...read,
		...(cloudEffect ? { effect: cloudEffect } : {}),
		...(sketch ? { sketch } : {}),
	};
	const weather = lighting ? readWeatherEffect(lighting, workspace) : undefined;
	if (clouds)
		notes.push([
			"Clouds",
			`Cover ${+clouds.cover.toFixed(2)}, Density ${+clouds.density.toFixed(2)}`,
		]);
	const mist = lighting ? readMistEffect(lighting, workspace) : undefined;
	const water = lighting ? readWaterEffect(lighting) : undefined;

	return {
		sun,
		sunColour,
		// SunAngularSize covers the sun's image with its glow; the bright core
		// is a quarter of it across, and the glow round it does the rest.
		sunDisc: Math.cos(((size / 2) * 0.25 * Math.PI) / 180),
		ambient,
		indoor,
		skyIndoor: shadows ? skyLight.map((v) => v * SKY_INDOOR) : skyLight,
		...(sunBack ? { sunBack } : {}),
		sheen: fill.map(
			(v) => v * SKY_SHEEN * prop(lighting, "EnvironmentSpecularScale", 0) * (0.06 + 0.94 * day),
		),
		soft: lightingSoft(lighting),
		sunShadows: shadows,
		shadowSoftness: prop(lighting, "ShadowSoftness", 0.2),
		skyFill,
		// GlobalShadows off, the sky's light is everywhere, with Ambient's: left even.
		skyTilt: shadows && fill === TEMPLATE_FILL ? skyStrength : 0,
		zenith,
		horizon,
		ground,
		exposure: 2 ** prop(lighting, "ExposureCompensation", 0),
		hazeDensity: hazePerStud(density),
		// Parts far off are seen against the horizon: the sky behind them is its colour.
		hazeColour: hazeColourOf(horizon, madeSkyMean(zenith, horizon, ground), hazeOffset),
		hazeOffset,
		fog: {
			start: prop(lighting, "FogStart", 0),
			end: prop(lighting, "FogEnd", 100000),
			colour: linRgb(prop(lighting, "FogColor", [0.75, 0.75, 0.75])),
			on: !atmosphere,
		},
		glare: atmosphere ? prop(atmosphere, "Glare", 0) : 0,
		...(skybox ? { skybox } : {}),
		...(sunImage && !moon ? { sunImage: { asset: sunImage, size } } : {}),
		skyboxSun: ownSun(sky),
		...(clouds ? { clouds } : {}),
		...(mist ? { mist } : {}),
		...(weather ? { weather } : {}),
		...(water ? { water } : {}),
		post,
		notes,
	};
}

/**
 * Lighting's WeatherEffect, where one is drawn (roswaalDrawn.ts's
 * drawnEffects: the first enabled, at any depth), its settings as the view
 * draws them, with Workspace.GlobalWind beside them.
 */
export function readWeatherEffect(
	lighting: RbxInstance,
	workspace: RbxInstance | undefined,
): WeatherSettings | undefined {
	const effect = drawnEffects(lighting).get("WeatherEffect");
	if (!effect) return undefined;
	const v = effect.values;
	const angle = ((v.Angle as number) * Math.PI) / 180;
	const turn = ((v.Direction as number) * Math.PI) / 180;
	const lean = Math.tan(angle);
	const wind = prop<number[]>(workspace, "GlobalWind", [0, 0, 0]);
	return {
		precipitation: v.Precipitation as WeatherFall,
		intensity: v.Intensity as number,
		colour: (v.Color as number[]).map((c) => lin(c / 255)),
		wind: v.Wind as CloudWind,
		slant: lean > 0 ? [lean * Math.cos(turn), lean * Math.sin(turn)] : [0, 0],
		wetness: v.Wetness as number,
		snowCover: v.SnowCover as number,
		splashes: v.Splashes as boolean,
		edgeDrips: v.EdgeDrips as boolean,
		dripAmount: v.DripAmount as number,
		globalWind: [Number(wind[0]) || 0, Number(wind[2]) || 0],
	};
}

/**
 * The Clouds under Workspace's Terrain, where there are some and they are
 * Enabled: Cover, Density and Color as Studio's defaults have them where the
 * file leaves one out (Cover 0.5, Density 0.7, white, read from Studio).
 * Still, as Studio's editor shows them: GlobalWind moves them only in a
 * running experience, so `wind` stays zero here (a drift of Roswaal's own
 * would set it).
 */
export function readClouds(workspace: RbxInstance | undefined): CloudsParams | undefined {
	const terrain = workspace?.children.find((c) => c.className === "Terrain");
	const clouds = terrain?.children.find((c) => c.className === "Clouds");
	if (!clouds || !prop(clouds, "Enabled", true)) return undefined;
	const unit = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
	const wind = prop<number[]>(workspace, "GlobalWind", [0, 0, 0]);
	return {
		cover: unit(prop(clouds, "Cover", 0.5)),
		density: unit(prop(clouds, "Density", 0.7)),
		colour: linRgb(prop(clouds, "Color", [1, 1, 1])),
		wind: [0, 0],
		globalWind: [Number(wind[0]) || 0, Number(wind[2]) || 0],
	};
}

/** Clouds for a CloudEffect's layers alone, where Terrain has none on: no sheet of their own. */
function noTerrainClouds(workspace: RbxInstance | undefined): CloudsParams {
	const wind = prop<number[]>(workspace, "GlobalWind", [0, 0, 0]);
	return {
		cover: 0,
		density: 0.7,
		colour: linRgb([1, 1, 1]),
		wind: [0, 0],
		globalWind: [Number(wind[0]) || 0, Number(wind[2]) || 0],
		noTerrainClouds: true,
	};
}

/**
 * Lighting's CloudEffect, where one is drawn (roswaalDrawn.ts's
 * drawnEffects: the first enabled, at any depth), its settings as the
 * view draws them.
 */
export function readCloudEffect(lighting: RbxInstance): CloudEffectSettings | undefined {
	const effect = drawnEffects(lighting).get("CloudEffect");
	if (!effect) return undefined;
	const v = effect.values;
	const layers = drawnCloudLayers(effect).map((layer): CloudLayerSettings => {
		const sketch = cloudStyle([layer.inst, effect.inst]);
		const own = readCloudLayer(layer.values);
		// The effect's Height moves its layers too, where they keep their type's
		// height: with IgnoreTerrainClouds it moved nothing at all (22 Dec 2026).
		const raise = own.height === null ? (v.Height as number) : 0;
		return {
			...own,
			...(raise !== 0 ? { raise } : {}),
			...(sketch ? { sketch: sketchbookStyleOf(sketch) } : {}),
		};
	});
	return {
		wind: v.Wind as CloudWind,
		drift: driftOf(v),
		evolve: v.Evolve as number,
		height: v.Height as number,
		shadows: v.Shadows as number,
		...((v.Transparency as number) > 0 ? { transparency: v.Transparency as number } : {}),
		...(v.IgnoreTerrainClouds === true ? { ignoreTerrainClouds: true } : {}),
		...((v.Overcast as number) > 0 ? { overcast: Math.min(1, v.Overcast as number) } : {}),
		...(layers.length > 0 ? { layers } : {}),
	};
}

/** At Overcast 1, the share of the sun's direct light the clouds take. */
export const OVERCAST_SUN = 0.88;
/**
 * The share of what they take that comes down again as the sky's light,
 * grey: an overcast day is darker than a clear one, open ground in a blank
 * place's afternoon sun between three and five tenths as bright, linear
 * (tests/overcast.test.ts).
 */
export const OVERCAST_FILL = 0.16;
/** At Overcast 1, how far the sky's colours go to an even grey. */
export const OVERCAST_GREY = 0.85;
/** At Overcast 1, how far ShadowSoftness goes towards 1. */
export const OVERCAST_SOFT = 0.75;

/** Luminance, linear. */
const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * The light under a CloudEffect's Overcast, 0 to 1: the sun's direct light
 * dimmed by OVERCAST_SUN, some of it given back by the sky (OVERCAST_FILL,
 * grey, where the sky reaches, or everywhere with GlobalShadows off, as the
 * light under the sky is then), its shadows softer, the sky's colours
 * greyer and the haze with them, and the Atmosphere's Glare gone. At 0,
 * `l` itself: a place without Overcast is drawn as it was.
 */
export function overcastLight(l: LightingParams, overcast: number): LightingParams {
	const o = Math.min(1, Math.max(0, overcast));
	if (!(o > 0)) return l;
	const kept = 1 - OVERCAST_SUN * o;
	const given = lum(l.sunColour) * (1 - kept) * OVERCAST_FILL;
	const add = (c: readonly number[]) => c.map((v) => v + given);
	const shadows = l.sunShadows !== false;
	// The sky's grey: as bright as its middle, a little darker.
	const grey = 0.9 * (0.5 * lum(l.zenith) + 0.5 * lum(l.horizon));
	const toGrey = (c: readonly number[], k: number) =>
		c.map((v) => v + (grey * k - v) * o * OVERCAST_GREY);
	const zenith = toGrey(l.zenith, 1.05);
	const horizon = toGrey(l.horizon, 0.95);
	const ground = toGrey(l.ground, 0.32);
	const soft = l.shadowSoftness ?? 0.2;
	return {
		...l,
		sunColour: l.sunColour.map((v) => v * kept),
		...(l.sunBack ? { sunBack: l.sunBack.map((v) => v * kept) } : {}),
		...(shadows ? { ambient: add(l.ambient) } : l.indoor ? { indoor: add(l.indoor) } : {}),
		shadowSoftness: soft + (1 - soft) * o * OVERCAST_SOFT,
		// The sky's own colours go as they grey.
		...(l.skyTilt ? { skyTilt: l.skyTilt * (1 - o * OVERCAST_GREY) } : {}),
		zenith,
		horizon,
		ground,
		hazeColour: hazeColourOf(horizon, madeSkyMean(zenith, horizon, ground), l.hazeOffset ?? 0),
		glare: l.glare * (1 - o),
	};
}

/**
 * How a SketchbookEffect draws Terrain's Clouds: the SketchbookStyle in the
 * Clouds, then the drawn CloudEffect's, setting by setting. Undefined where
 * neither says anything.
 */
function readCloudSketch(
	workspace: RbxInstance | undefined,
	lighting: RbxInstance | undefined,
): SketchbookMaterialSettings | undefined {
	const terrain = workspace?.children.find((c) => c.className === "Terrain");
	const clouds = terrain?.children.find((c) => c.className === "Clouds");
	const effect = lighting && drawnEffects(lighting).get("CloudEffect");
	const own = cloudStyle([clouds, effect?.inst]);
	return own && sketchbookStyleOf(own);
}

/** Drift Custom's Speed towards Direction, x and z; none with Drift None. */
function driftOf(v: Readonly<Record<string, unknown>>): [number, number] {
	const speed = v.Drift === "Custom" ? (v.Speed as number) : 0;
	const angle = ((v.Direction as number) * Math.PI) / 180;
	return speed > 0 ? [speed * Math.cos(angle), speed * Math.sin(angle)] : [0, 0];
}

/** A CloudLayer's settings as the view draws them. */
function readCloudLayer(v: Readonly<Record<string, unknown>>): CloudLayerSettings {
	const colour = (c: unknown) => linRgb((c as number[]).map((k) => k / 255));
	return {
		type: v.CloudType as CloudType,
		height: v.OverrideHeight === true ? (v.Height as number) : null,
		cover: v.Cover as number,
		density: v.Density as number,
		...((v.Transparency as number) > 0 ? { transparency: v.Transparency as number } : {}),
		colour: v.OverrideColor === true ? colour(v.Color) : null,
		shade: v.OverrideShadeColor === true ? colour(v.ShadeColor) : null,
		wind: v.Wind as CloudWind,
		drift: driftOf(v),
	};
}

/**
 * Lighting's MistEffect, where one is drawn (roswaalDrawn.ts's drawnEffects:
 * the first enabled, at any depth), its settings as the view draws them,
 * with `workspace`'s GlobalWind for its Wind.
 */
export function readMistEffect(
	lighting: RbxInstance,
	workspace: RbxInstance | undefined,
): MistSettings | undefined {
	const effect = drawnEffects(lighting).get("MistEffect");
	if (!effect) return undefined;
	const v = effect.values;
	const speed = v.Speed as number;
	const angle = ((v.Direction as number) * Math.PI) / 180;
	const wind = prop<number[]>(workspace, "GlobalWind", [0, 0, 0]);
	const colour = (c: unknown) => linRgb((c as number[]).map((x) => x / 255));
	return {
		height: v.Height as number,
		falloff: v.Falloff as number,
		density: v.Density as number,
		distance: v.Distance as number,
		colour: colour(v.Color),
		sunColour: colour(v.SunColor),
		glow: v.Glow as number,
		patchiness: v.Patchiness as number,
		wispSize: v.WispSize as number,
		wind: v.Wind as CloudWind,
		drift: speed > 0 ? [speed * Math.cos(angle), speed * Math.sin(angle)] : [0, 0],
		globalWind: [Number(wind[0]) || 0, Number(wind[2]) || 0],
		motion: [0, 0],
	};
}

/** Whether a Sky shows Roblox's built-in sun: its celestial bodies on, and no sun image of its own. */
export function ownSun(sky: RbxInstance | undefined): boolean {
	if (prop<boolean>(sky, "CelestialBodiesShown", true) === false) return false;
	const text = imageText(sky, "SunTextureId", "SunTextureContent");
	return text === undefined || text.trim() === "" || /^rbxasset:\/\//i.test(text.trim());
}

/**
 * The image a Sky names for one of its pictures: in its Content property
 * (`SkyboxBackContent`, `SunTextureContent`), as Studio has saved a Sky since
 * the Content type, else in the string it had before (`SkyboxBk`,
 * `SunTextureId`). A place saved by today's Studio has only the first.
 */
function imageText(
	sky: RbxInstance | undefined,
	legacy: string,
	content: string,
): string | undefined {
	const held = sky?.props.get(content)?.value as { source?: number; uri?: string } | undefined;
	if (held?.source === 1 && held.uri?.trim()) return held.uri;
	const value = sky?.props.get(legacy)?.value;
	const text = value instanceof Uint8Array ? new TextDecoder().decode(value) : value;
	return typeof text === "string" ? text : undefined;
}

/** The asset id a Sky's picture names, or nothing for none or a built-in image (rbxasset://). */
function imageOf(
	sky: RbxInstance | undefined,
	legacy: string,
	content: string,
): string | undefined {
	const text = imageText(sky, legacy, content);
	return text === undefined ? undefined : assetIdOf(text);
}

/** Each face's Content property, by the short name its string property has. */
const FACE_CONTENT: Record<SkyFace, string> = {
	Bk: "SkyboxBackContent",
	Dn: "SkyboxDownContent",
	Ft: "SkyboxFrontContent",
	Lf: "SkyboxLeftContent",
	Rt: "SkyboxRightContent",
	Up: "SkyboxUpContent",
};

/** A Sky's six image ids, or nothing if any face names no image. */
export function skyboxOf(sky: RbxInstance | undefined): Record<SkyFace, string> | undefined {
	if (!sky) return undefined;
	const faces = {} as Record<SkyFace, string>;
	for (const face of SKY_FACES) {
		const id = imageOf(sky, `Skybox${face}`, FACE_CONTENT[face]);
		if (!id) return undefined;
		faces[face] = id;
	}
	return faces;
}

/**
 * The block the shaders read after their two matrices: eleven vec4s.
 * sun (xyz, handle alpha) · sunColour (rgb, disc) · ambient (rgb, skyTilt) ·
 * zenith (rgb, exposure) · horizon (rgb, haze density) · ground (rgb, glare) ·
 * camera (xyz, sun image) · sheen (rgb, sunBack: see packBack) · fog (start, end, on, Ambient's
 * red) · fog colour (rgb, Ambient's green) · haze colour (rgb, Ambient's blue).
 */
/**
 * The share of the sky's fill (EnvironmentDiffuseScale's light) that reaches
 * even a closed room. Fitted to Studio's screen captures of a room walled and
 * roofed 8 studs thick, EnvironmentDiffuseScale 0 and 1, Ambient black and as
 * set (17 Nov 2026): there the fill lights the floor about three times what
 * OutdoorAmbient does through the same walls.
 */
export const SKY_INDOOR = 0.07;

/** The light everywhere, indoors and out: Ambient and the sky's share indoors. */
export function indoorAt(l: Pick<LightingParams, "indoor" | "skyIndoor">, k: number): number {
	return (l.indoor?.[k] ?? 0) + (l.skyIndoor?.[k] ?? 0);
}

/** The brightest channel of sunBack the shaders are given. */
const BACK_MOST = 8;

/**
 * `sunBack` in one number, 0 for none: a byte a channel, red lowest, each
 * the square root of its share of BACK_MOST, whole numbers a 32-bit float
 * holds exactly. The shaders' `sunBack` reads it.
 */
export function packBack(back: readonly number[] | undefined): number {
	if (!back) return 0;
	const byte = (v: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v) / BACK_MOST)) * 255);
	return byte(back[0]) + byte(back[1]) * 256 + byte(back[2]) * 65536;
}

/** `packBack` read back, in WGSL and GLSL: the light on a face turned `away` (0 to 1) from the sun. */
export const SUN_BACK_WGSL = /* wgsl */ `
fn sunBack(away: f32) -> vec3f {
	let b = u32(u.sheen.w);
	let c = vec3f(f32(b & 255u), f32((b >> 8u) & 255u), f32(b >> 16u)) / 255.0;
	return c * c * (${BACK_MOST.toFixed(1)} * max(away, 0.0));
}`;
export const SUN_BACK_GLSL = `
vec3 sunBack(float away) {
	uint b = uint(L[7].w);
	vec3 c = vec3(float(b & 255u), float((b >> 8u) & 255u), float(b >> 16u)) / 255.0;
	return c * c * (${BACK_MOST.toFixed(1)} * max(away, 0.0));
}`;

const vec = (v: readonly number[]) => v.map((x) => x.toFixed(3)).join(", ");
const LEVEL = vec(TEMPLATE_FILL.map((v) => v * 0.1));
/**
 * What the sky's fill gains or loses on a face whose normal's Y is `y`, over
 * the fill the shaders work out as even (which rises 0.1 of itself with `y`:
 * taken off here), in WGSL and GLSL. See SKY_TILT.
 */
export const SKY_TILT_WGSL = /* wgsl */ `
fn skyTilt(y: f32) -> vec3f {
	let up = max(y, 0.0);
	let down = min(y, 0.0);
	return u.ambient.w * (vec3f(${vec(SKY_TILT.up)}) * (up * up) + vec3f(${vec(SKY_TILT.down)}) * (down * down) - vec3f(${LEVEL}) * y);
}`;
export const SKY_TILT_GLSL = `
vec3 skyTilt(float y) {
	float up = max(y, 0.0);
	float down = min(y, 0.0);
	return L[2].w * (vec3(${vec(SKY_TILT.up)}) * (up * up) + vec3(${vec(SKY_TILT.down)}) * (down * down) - vec3(${LEVEL}) * y);
}`;

export function lightingBlock(
	l: LightingParams,
	camera: number[],
	handleAlpha: number,
): Float32Array {
	return new Float32Array([
		...l.sun,
		handleAlpha,
		...l.sunColour,
		l.sunDisc,
		...l.ambient,
		l.skyTilt ?? 0,
		...l.zenith,
		l.exposure,
		...l.horizon,
		l.hazeDensity,
		...l.ground,
		l.glare,
		...camera,
		// The sun image's half width, as a tangent; 0 for none.
		l.sunImage ? Math.tan(((l.sunImage.size / 2) * Math.PI) / 180) : 0,
		...(l.sheen ?? [0, 0, 0]),
		packBack(l.sunBack),
		l.fog.start,
		l.fog.end,
		l.fog.on ? 1 : 0,
		indoorAt(l, 0),
		...l.fog.colour,
		indoorAt(l, 1),
		...l.hazeColour,
		indoorAt(l, 2),
	]);
}
