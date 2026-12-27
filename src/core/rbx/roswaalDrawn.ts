/**
 * Why one of Roswaal's own effects is not drawn, or one of its materials'
 * objects not used: the first reason found, in the order to act on them.
 * Settings' switches first, then the object itself (Enabled, where it is,
 * its Intensity), then the 3D view (its renderer, its Quality level and
 * the Rendering panel's switches).
 *
 * The benchmark asks it of a run (`effectGate.ts`), with no object, and
 * Properties of the object it shows, with the view the Place Editor tells
 * the app it draws with (`src/app/effectsView.ts`). Nothing here reads the
 * view or a place: what the 3D view does is said to it as data, so the core
 * knows nothing of the extension that draws.
 */

import type { RbxInstance } from "./dom.js";
import {
	CLOUD_STYLE_HOSTS,
	overriddenSettings,
	ROSWAAL_CLASSES,
	type RoswaalObject,
	type RoswaalValue,
	roswaalHolder,
	roswaalObject,
} from "./roswaalObjects.js";
import { indexSmoothGrid, WATER } from "./terrain.js";

/** Roswaal's effects, by their class: the ones a 3D view draws. */
export type RoswaalEffect =
	| "SSREffect"
	| "SketchbookEffect"
	| "PainterlyEffect"
	| "CloudEffect"
	| "LensEffect"
	| "MistEffect"
	| "WeatherEffect"
	| "WaterEffect";

/**
 * The effects drawn of the Roswaal objects within `holder`, a service: of
 * each effect class that applies there (`appliesWithin`), the first enabled
 * one, depth first in the order the file keeps the children. A second is
 * kept and does nothing, as a second BloomEffect does. The renderer reads a
 * place's effects by this (lighting.ts) and Properties says which is drawn
 * by it (browse.ts's `drawnInstead`), so the two cannot disagree.
 */
export function drawnEffects(holder: RbxInstance): Map<RoswaalEffect, RoswaalObject> {
	const drawn = new Map<RoswaalEffect, RoswaalObject>();
	const walk = (inst: RbxInstance) => {
		for (const child of inst.children) {
			const own = child.className === "Folder" ? roswaalObject(child) : null;
			const name = own?.known?.name;
			if (
				own &&
				name &&
				isRoswaalEffect(name) &&
				own.known?.appliesWithin === holder.className &&
				own.values.Enabled === true &&
				!drawn.has(name)
			)
				drawn.set(name, own);
			walk(child);
		}
	};
	walk(holder);
	return drawn;
}

/**
 * The materials' objects an effect uses, by material: of those directly
 * inside it of the class that works under it (`appliesUnder`), the first
 * enabled one for each material, in the order the file keeps them.
 */
export function usedMaterials(effect: RoswaalObject): Map<string, RoswaalObject> {
	const used = new Map<string, RoswaalObject>();
	for (const child of effect.inst.children) {
		const own = child.className === "Folder" ? roswaalObject(child) : null;
		if (own?.known?.appliesUnder !== effect.className || own.values.Enabled !== true) continue;
		// Layers are each drawn (`drawnCloudLayers`), none the first for a material.
		if (own.known.layer) continue;
		const material = own.values.Material as string;
		if (!used.has(material)) used.set(material, own);
	}
	return used;
}

/**
 * The CloudLayers a CloudEffect draws, in the order the file keeps them: each
 * enabled one directly inside it with Cover enough to draw some (above
 * CLOUDS_CLEAR_COVER, as Terrain's Clouds) and Transparency below 1. A view draws the first so many
 * of them (EffectsView's `cloudLayers`), the rest not.
 */
export function drawnCloudLayers(effect: RoswaalObject): RoswaalObject[] {
	const layers: RoswaalObject[] = [];
	for (const child of effect.inst.children) {
		const own = child.className === "Folder" ? roswaalObject(child) : null;
		if (own?.known?.name !== "CloudLayer" || own.values.Enabled !== true) continue;
		if ((own.values.Cover as number) > CLOUDS_CLEAR_COVER && !cloudGone(own.values))
			layers.push(own);
	}
	return layers;
}

/** Whether a CloudLayer's Transparency, or a CloudEffect's for Terrain's Clouds, leaves none of them. */
function cloudGone(values: Readonly<Record<string, RoswaalValue>>): boolean {
	return typeof values.Transparency === "number" && values.Transparency >= 1;
}

/**
 * The SketchbookStyle overrides of some clouds: each of `hosts`, the
 * nearest first, holding the style it uses (`usedStyle`), a setting taken
 * from the first that overrides it. For Terrain's Clouds, the Clouds and
 * then the CloudEffect; for a CloudLayer, the layer and then its
 * CloudEffect. Undefined where none overrides anything: those clouds are
 * the page's. Plain names, as the scene's SketchStyles have a part's.
 */
export function cloudStyle(
	hosts: readonly (RbxInstance | undefined)[],
): Record<string, RoswaalValue> | undefined {
	const out: Record<string, RoswaalValue> = {};
	for (const host of [...hosts].reverse()) {
		const style = host && usedStyle(host);
		if (style?.known) Object.assign(out, overriddenSettings(style.known, style.values));
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The style an instance holds for itself (`appliesInside`): of the enabled
 * ones directly inside it, the first in the order the file keeps them, as a
 * material's first object is. The scene's styles (scene.ts) and Properties
 * (`drawnInstead`) both read it, so the two cannot disagree.
 */
export function usedStyle(host: RbxInstance): RoswaalObject | undefined {
	const holder = roswaalHolder(host);
	for (const child of host.children) {
		const own = child.className === "Folder" ? roswaalObject(child) : null;
		if (own?.known?.appliesInside?.includes(holder) && own.values.Enabled === true) return own;
	}
	return undefined;
}

/**
 * Where an enabled Roswaal object is passed over for another of its kind:
 * the drawn effect of its class in its service, the used object for its
 * material in its effect, or the used style in what it is in, as names from
 * the service down. Undefined where it is the one, is not enabled, or is not
 * where it would be read at all.
 */
export function drawnInstead(inst: RbxInstance): string[] | undefined {
	const own = roswaalObject(inst);
	const known = own?.known;
	if (!own || !known || own.values.Enabled !== true) return undefined;
	let chosen: RoswaalObject | undefined;
	// Each layer is drawn: none instead of another.
	if (known.layer) return undefined;
	if (isRoswaalEffect(known.name)) {
		let root = inst;
		while (root.parent) root = root.parent;
		if (root.className !== known.appliesWithin) return undefined;
		chosen = drawnEffects(root).get(known.name);
	} else if (known.appliesUnder) {
		const parent = inst.parent ? roswaalObject(inst.parent) : null;
		if (parent?.known?.name !== known.appliesUnder) return undefined;
		chosen = usedMaterials(parent).get(own.values.Material as string);
	} else if (known.appliesInside) {
		const parent = inst.parent;
		if (!parent || !known.appliesInside.includes(roswaalHolder(parent))) return undefined;
		chosen = usedStyle(parent);
	}
	if (!chosen || chosen.inst === inst) return undefined;
	const path: string[] = [];
	for (let at: RbxInstance | null = chosen.inst; at; at = at.parent) path.unshift(at.name);
	return path;
}

/** How a 3D view draws, as far as Roswaal's effects ask. */
export interface EffectsView {
	/** Its renderer; null while it starts. */
	backend: "WebGPU" | "WebGL2" | null;
	/** The Quality level drawn at, and whether Automatic chose it. */
	level: number;
	auto: boolean;
	/** The Rendering panel's Sky reflections, which an SSREffect is one of. */
	skyReflections: boolean;
	/** Any of the post effects on, whose pass a page is drawn over. */
	postEffects: boolean;
	/** The Rendering panel's Clouds, with the Sky they are part of: what a CloudEffect works on. */
	clouds: boolean;
	/** The Rendering panel's Mist, which a MistEffect is drawn under; left out, on. */
	mist?: boolean;
	/** The first level that draws each effect: a MistEffect is drawn at every level. */
	fromLevel: Readonly<Record<Exclude<RoswaalEffect, "MistEffect" | "PainterlyEffect">, number>> & {
		/** A PainterlyEffect's; left out, a SketchbookEffect's own. */
		readonly PainterlyEffect?: number;
	};
	/** How many of a CloudEffect's CloudLayers it draws at most (`drawnCloudLayers`); left out, no cap known. */
	cloudLayers?: number;
}

/** Settings › Place Editor › Graphics' switches for Roswaal's own objects. */
export interface EffectSwitches {
	roswaalObjects: boolean;
	sketchbookEffect: boolean;
}

/** An effect's object as Properties shows it: its settings, and the service it is in. */
export interface EffectHere {
	values: Readonly<Record<string, RoswaalValue>>;
	/** For a CloudEffect, the place's Clouds (`placeClouds`); left out where they are not known. */
	clouds?: PlaceClouds;
	/** For a WaterEffect, the place's water (`placeWater`); left out where it is not known. */
	water?: PlaceWater;
	/** The class of the service it is in, at any depth; left out where that is not known. */
	within?: string;
	/** The one of its class drawn in its place, where that is another (`drawnInstead`). */
	drawnInstead?: readonly string[];
	/**
	 * For an effect another is drawn in place of (`yieldsTo`, a PainterlyEffect's
	 * SketchbookEffect): that one's settings as its service draws it, or null
	 * where there is none; left out where it is not known.
	 */
	over?: { values: Readonly<Record<string, RoswaalValue>> } | null;
}

export type NotDrawn =
	| { why: "roswaalObjects" }
	| { why: "sketchbookEffect" }
	| { why: "enabled" }
	| { why: "outside"; within: string }
	| { why: "second"; first: readonly string[] }
	/** An effect another is drawn in place of (`yieldsTo`), while that one is drawn. */
	| { why: "yields"; to: string }
	| { why: "intensity" }
	| { why: "renderer"; backend: string | null; from: number }
	| { why: "level"; level: number; auto: boolean; from: number }
	| { why: "skyReflections" }
	| { why: "postEffects" }
	/** A CloudEffect with no Clouds of the place's drawn, by why (`placeClouds`). */
	| { why: "clouds"; clouds: Exclude<PlaceClouds, "drawn"> }
	| { why: "cloudsSwitch" }
	/** A LensEffect whose every amount is none and LetterBox None. */
	| { why: "lensNothing" }
	| { why: "mistSwitch" }
	/** A WeatherEffect with nothing falling and no surface wet or under snow (`weatherDoes`). */
	| { why: "weatherNone" }
	/** A WaterEffect with no water of Terrain's to draw (`placeWater`). */
	| { why: "water"; water: Exclude<PlaceWater, "drawn"> };

/** A place's water, as a WaterEffect asks: no Terrain in Workspace, a Terrain with no water, or some. */
export type PlaceWater = "noTerrain" | "dry" | "drawn";

/**
 * The water in `workspace`'s Terrain, from its grid's runs alone: whether
 * any voxel is water. A grid this cannot read says "drawn", as nothing is
 * known against it.
 */
export function placeWater(workspace: RbxInstance | undefined): PlaceWater {
	const terrain = workspace?.children.find((c) => c.className === "Terrain");
	if (!terrain) return "noTerrain";
	const bytes = terrain.props.get("SmoothGrid")?.value;
	if (!(bytes instanceof Uint8Array)) return "dry";
	try {
		const grid = indexSmoothGrid(bytes);
		for (const e of grid.chunks) {
			if (e.kind !== "mixed") continue;
			let o = e.start;
			while (o < e.end) {
				const lead = bytes[o++];
				if ((lead & 0x3f) === WATER) return "drawn";
				if (lead & 0x40) o++;
				// A run with a liquid byte: a solid voxel holding water at the shore.
				if (lead & 0x80 && bytes[o++] === 0) return "drawn";
			}
		}
		return "dry";
	} catch {
		return "drawn";
	}
}

/**
 * A place's Clouds, as a CloudEffect asks: none under Workspace's Terrain
 * (or no Terrain), there and not Enabled, Enabled with too little Cover to
 * draw any, or drawn.
 */
export type PlaceClouds = "none" | "off" | "clear" | "drawn";

/**
 * Cover at or below which Terrain's Clouds draw nothing: the Place
 * Editor's own (clouds.ts's coverShare is 0 up to it), which the core does
 * not read from an extension. tests/cloudeffect.test.ts holds them equal.
 */
export const CLOUDS_CLEAR_COVER = 0.25;

/** The Clouds under `workspace`'s Terrain, as a CloudEffect asks (`PlaceClouds`). */
export function placeClouds(workspace: RbxInstance | undefined): PlaceClouds {
	const terrain = workspace?.children.find((c) => c.className === "Terrain");
	const clouds = terrain?.children.find((c) => c.className === "Clouds");
	if (!clouds) return "none";
	if (clouds.props.get("Enabled")?.value === false) return "off";
	const cover = clouds.props.get("Cover")?.value;
	// Studio's default, where the file leaves it out.
	const c = typeof cover === "number" && Number.isFinite(cover) ? cover : 0.5;
	return c <= CLOUDS_CLEAR_COVER ? "clear" : "drawn";
}

/**
 * Whether a LensEffect's settings draw anything (the view's own test is
 * lens.ts's lensDoesAnything, on the settings as it reads them).
 */
function lensDoes(v: Readonly<Record<string, RoswaalValue>>): boolean {
	const above = (name: string) => typeof v[name] === "number" && (v[name] as number) > 0;
	return (
		above("Vignette") ||
		above("Grain") ||
		above("ChromaticAberration") ||
		above("LensDirt") ||
		(typeof v.Distortion === "number" && v.Distortion !== 0) ||
		(v.LetterBox !== undefined && v.LetterBox !== "None")
	);
}

/**
 * Whether a WeatherEffect's settings draw anything: something falling
 * (Precipitation not None, some Intensity), or surfaces wet or under snow.
 */
export function weatherDoes(values: Readonly<Record<string, RoswaalValue>>): boolean {
	const falls =
		values.Precipitation !== "None" && typeof values.Intensity === "number" && values.Intensity > 0;
	const wet = typeof values.Wetness === "number" && values.Wetness > 0;
	const snow = typeof values.SnowCover === "number" && values.SnowCover > 0;
	return falls || wet || snow;
}

/**
 * Why `effect` is not drawn; null where it is, or where nothing known says
 * it is not: with no `view` only Settings and the object are asked, and with
 * no `here` only Settings and the view.
 */
export function effectNotDrawn(
	effect: RoswaalEffect,
	switches: EffectSwitches,
	view: EffectsView | null,
	here?: EffectHere,
): NotDrawn | null {
	if (!switches.roswaalObjects) return { why: "roswaalObjects" };
	if (effect === "SketchbookEffect" && !switches.sketchbookEffect)
		return { why: "sketchbookEffect" };
	if (here) {
		if (here.values.Enabled === false) return { why: "enabled" };
		const within = ROSWAAL_CLASSES[effect].appliesWithin;
		if (here.within !== undefined && here.within !== within) return { why: "outside", within };
		if (here.drawnInstead) return { why: "second", first: here.drawnInstead };
		// Nothing falling, no surface wet or white: weather.ts's weatherShown.
		if (effect === "WeatherEffect" && !weatherDoes(here.values)) return { why: "weatherNone" };
		// Both are left out at none: ssr.ts's ssrDrawn and sketchbook.ts's sketchbookDrawn.
		const intensity = effect === "WeatherEffect" ? undefined : here.values.Intensity;
		if (typeof intensity === "number" && intensity <= 0) return { why: "intensity" };
		// A CloudEffect is drawn with or without Terrain's Clouds, and whatever
		// their Cover: its CloudLayers and its Overcast need none of them
		// (lighting.ts's noTerrainClouds; the author, 22 Dec 2026).
		if (effect === "LensEffect" && !lensDoes(here.values)) return { why: "lensNothing" };
		if (effect === "WaterEffect" && here.water !== undefined && here.water !== "drawn")
			return { why: "water", water: here.water };
	}
	if (!view) return null;
	// Drawn wherever the place's Clouds are, by either renderer at any level.
	if (effect === "CloudEffect") return view.clouds ? null : { why: "cloudsSwitch" };
	// Drawn by either renderer, over the finished picture, with the post effects.
	if (effect === "LensEffect") {
		const from = view.fromLevel.LensEffect;
		if (view.level < from) return { why: "level", level: view.level, auto: view.auto, from };
		return view.postEffects ? null : { why: "postEffects" };
	}
	// A MistEffect too, by either renderer at any level, under Rendering's Mist.
	if (effect === "MistEffect") return view.mist === false ? { why: "mistSwitch" } : null;
	// Drawn wherever Terrain's water is, by either renderer at any level.
	if (effect === "WaterEffect") return null;
	const from = view.fromLevel[effect] ?? view.fromLevel.SketchbookEffect;
	// Drawn by either renderer from its level: weather.ts's weatherAtLevel.
	if (effect === "WeatherEffect")
		return view.level < from ? { why: "level", level: view.level, auto: view.auto, from } : null;
	if (view.backend !== "WebGPU") return { why: "renderer", backend: view.backend, from };
	if (view.level < from) return { why: "level", level: view.level, auto: view.auto, from };
	// An SSREffect is one of the reflections: litFor leaves it out without them.
	if (effect === "SSREffect" && !view.skyReflections) return { why: "skyReflections" };
	// The page is drawn over the post effects' pass, which is left out with all of them off.
	if (effect === "SketchbookEffect" && !view.postEffects) return { why: "postEffects" };
	if (effect === "PainterlyEffect") {
		if (!view.postEffects) return { why: "postEffects" };
		// One picture is drawn: a SketchbookEffect's page, where one is (webgpu.ts's paintWanted).
		const to = ROSWAAL_CLASSES[effect].yieldsTo;
		if (to && isRoswaalEffect(to) && here?.over && !effectNotDrawn(to, switches, view, here.over))
			return { why: "yields", to };
	}
	return null;
}

/** A material's object as Properties shows it: its settings, and what it is directly inside. */
export interface MaterialHere {
	values: Readonly<Record<string, RoswaalValue>>;
	/** The Roswaal class of its parent; undefined where that is no Roswaal object. */
	parentClass: string | undefined;
	/** Why the parent is not drawn, where it is its effect; undefined while that is not known. */
	parentNotDrawn?: NotDrawn | null;
	/** The object used for its material instead, where that is another (`drawnInstead`). */
	drawnInstead?: readonly string[];
}

export type NotUsed =
	| Extract<
			NotDrawn,
			{
				why:
					| "roswaalObjects"
					| "sketchbookEffect"
					| "enabled"
					| "outside"
					| "clouds"
					| "cloudsSwitch";
			}
	  >
	| { why: "notUnder"; under: string }
	| { why: "secondMaterial"; material: string; first: readonly string[] }
	| { why: "effectNotDrawn"; effect: string; because: NotDrawn }
	/** A style not directly in a Part or a Model: `underEffect` where it is in its effect instead. */
	| { why: "notInside"; underEffect: boolean }
	| { why: "secondStyle"; first: readonly string[] }
	/** No effect of the class a style needs is drawn in its service: none there, or none enabled. */
	| { why: "noEffect"; effect: string; within: string }
	/** A style in a CloudEffect or a CloudLayer that is not one of those drawn. */
	| { why: "hostNotDrawn"; host: string }
	/** A CloudLayer with Cover too low to draw any, or Transparency 1. */
	| { why: "layerCover" }
	| { why: "layerTransparent" }
	/** A CloudLayer past the view's cap (EffectsView's `cloudLayers`): `position` among those drawn. */
	| { why: "layerCap"; cap: number; position: number };

/**
 * Why a material's object (`appliesUnder`) is not used, the first reason
 * found; null where it is, or where nothing known says it is not. It is
 * used directly inside an effect of its class's `appliesUnder` that is drawn.
 */
export function materialNotUsed(
	className: string,
	switches: EffectSwitches,
	here: MaterialHere,
): NotUsed | null {
	const under = ROSWAAL_CLASSES[className]?.appliesUnder;
	if (!under) return null;
	if (!switches.roswaalObjects) return { why: "roswaalObjects" };
	if (under === "SketchbookEffect" && !switches.sketchbookEffect)
		return { why: "sketchbookEffect" };
	if (here.values.Enabled === false) return { why: "enabled" };
	if (here.parentClass !== under) return { why: "notUnder", under };
	const cover = here.values.Cover;
	if (ROSWAAL_CLASSES[className].layer && typeof cover === "number" && cover <= CLOUDS_CLEAR_COVER)
		return { why: "layerCover" };
	if (ROSWAAL_CLASSES[className].layer && cloudGone(here.values))
		return { why: "layerTransparent" };
	if (here.drawnInstead)
		return {
			why: "secondMaterial",
			material: String(here.values.Material),
			first: here.drawnInstead,
		};
	if (here.parentNotDrawn)
		return { why: "effectNotDrawn", effect: under, because: here.parentNotDrawn };
	return null;
}

/** A style as Properties shows it: its settings, and where it is. */
export interface StyleHere {
	values: Readonly<Record<string, RoswaalValue>>;
	/** The class of what it is directly in, and that one's Roswaal class where it is a Roswaal object. */
	parentClass: string | undefined;
	parentRoswaal?: string;
	/** The class of the service it is in, at any depth; left out where that is not known. */
	within?: string;
	/** The style used in what it is in instead, where that is another (`drawnInstead`). */
	drawnInstead?: readonly string[];
	/** For a style of clouds: the place's Clouds, and whether the view draws clouds at all (its Clouds switch). */
	clouds?: PlaceClouds;
	cloudsOn?: boolean;
	/** For one in a CloudEffect or a CloudLayer: whether that is one drawn. Left out where it is not known. */
	hostDrawn?: boolean;
	/**
	 * Of the effect it needs (`needsEffect`): "none" where none is drawn in
	 * that effect's service, else why the one that is, is not drawn (null
	 * where it is). Undefined while neither is known.
	 */
	effectNotDrawn?: NotDrawn | null | "none";
}

/**
 * Why a style (`appliesInside`) is not used, the first reason found; null
 * where it is, or where nothing known says it is not. It is used directly
 * inside one of the classes it applies inside, within its service, while
 * the effect it needs is drawn.
 */
export function styleNotUsed(
	className: string,
	switches: EffectSwitches,
	here: StyleHere,
): NotUsed | null {
	const known = ROSWAAL_CLASSES[className];
	if (!known?.appliesInside) return null;
	const effect = known.needsEffect;
	if (!switches.roswaalObjects) return { why: "roswaalObjects" };
	if (effect === "SketchbookEffect" && !switches.sketchbookEffect)
		return { why: "sketchbookEffect" };
	if (here.values.Enabled === false) return { why: "enabled" };
	// What it is in, by its Roswaal class where it is one: a CloudLayer, and not a Folder.
	const host =
		here.parentRoswaal && known.appliesInside.includes(here.parentRoswaal)
			? here.parentRoswaal
			: here.parentClass;
	if (host !== undefined && !known.appliesInside.includes(host))
		return {
			why: "notInside",
			underEffect: effect !== undefined && here.parentRoswaal === effect,
		};
	const within = (host !== undefined && known.insideWithin?.[host]) || known.appliesWithin;
	if (here.within !== undefined && here.within !== within) return { why: "outside", within };
	if (here.drawnInstead) return { why: "secondStyle", first: here.drawnInstead };
	if (host !== undefined && CLOUD_STYLE_HOSTS.includes(host)) {
		if (here.hostDrawn === false) return { why: "hostNotDrawn", host };
		// A style for Terrain's Clouds needs them; a CloudLayer's does not.
		if (host !== "CloudLayer" && here.clouds !== undefined && here.clouds !== "drawn")
			return { why: "clouds", clouds: here.clouds };
		if (here.cloudsOn === false) return { why: "cloudsSwitch" };
	}
	const because = here.effectNotDrawn;
	if (!effect || !because) return null;
	if (because === "none")
		return { why: "noEffect", effect, within: ROSWAAL_CLASSES[effect]?.appliesWithin ?? "" };
	return { why: "effectNotDrawn", effect, because };
}

/** Whether a Roswaal class is one of the effects a view draws. */
export function isRoswaalEffect(className: string): className is RoswaalEffect {
	return (
		className === "SSREffect" ||
		className === "SketchbookEffect" ||
		className === "PainterlyEffect" ||
		className === "CloudEffect" ||
		className === "LensEffect" ||
		className === "MistEffect" ||
		className === "WeatherEffect" ||
		className === "WaterEffect"
	);
}

/** Where an object Properties shows is, as far as it is known. */
export interface ObjectWhere {
	/** The class of the service it is in. */
	within?: string;
	/** Its parent's Roswaal class: empty for a parent that is no Roswaal object. */
	parentClass?: string;
	/** Its parent's settings, where the parent is the effect a material's object works in. */
	parentValues?: Readonly<Record<string, RoswaalValue>>;
	/** Where another of its kind is drawn or used instead (`drawnInstead`): its own, and its parent's. */
	drawnInstead?: readonly string[];
	parentDrawnInstead?: readonly string[];
	/** Its parent's class, for a style: what it is directly in. */
	parentInstanceClass?: string;
	/** For a CloudEffect, a CloudLayer's or a style in clouds, the place's Clouds (`placeClouds`). */
	clouds?: PlaceClouds;
	/** For a style in a CloudEffect or a CloudLayer, whether that is one drawn (`styleHostDrawn`). */
	hostDrawn?: boolean;
	/** For a CloudLayer, where it is among those its CloudEffect draws, from 1 (`drawnCloudLayers`). */
	cloudLayer?: number;
	/** For a WaterEffect, the place's water (`placeWater`). */
	water?: PlaceWater;
	/**
	 * For a style, the effect it needs as drawn in that effect's service
	 * (`drawnEffects`): its settings, or null where none is. For an effect
	 * another is drawn in place of (`yieldsTo`), that one, the same way.
	 */
	effect?: { values: Readonly<Record<string, RoswaalValue>> } | null;
}

/**
 * Why the object Properties shows, of `className`, is not drawn or not
 * used: an effect's own reasons, or a material's object's, its effect's
 * asked in turn. What is not known of where it is says nothing.
 */
export function objectNotDrawn(
	className: string,
	values: Readonly<Record<string, RoswaalValue>>,
	switches: EffectSwitches,
	view: EffectsView | null,
	where: ObjectWhere,
): NotDrawn | NotUsed | null {
	if (isRoswaalEffect(className))
		return effectNotDrawn(className, switches, view, {
			values,
			...(where.within !== undefined ? { within: where.within } : {}),
			...(where.drawnInstead ? { drawnInstead: where.drawnInstead } : {}),
			...(where.clouds !== undefined ? { clouds: where.clouds } : {}),
			...(where.water !== undefined ? { water: where.water } : {}),
			...(where.effect !== undefined && ROSWAAL_CLASSES[className].yieldsTo
				? { over: where.effect }
				: {}),
		});
	const inside = ROSWAAL_CLASSES[className]?.appliesInside;
	const needs = ROSWAAL_CLASSES[className]?.needsEffect;
	if (inside) {
		const effectNot =
			where.effect === undefined || !needs || !isRoswaalEffect(needs)
				? undefined
				: where.effect === null
					? ("none" as const)
					: effectNotDrawn(needs, switches, view, { values: where.effect.values });
		return styleNotUsed(className, switches, {
			values,
			parentClass: where.parentInstanceClass,
			...(where.parentClass ? { parentRoswaal: where.parentClass } : {}),
			...(where.within !== undefined ? { within: where.within } : {}),
			...(where.drawnInstead ? { drawnInstead: where.drawnInstead } : {}),
			...(where.clouds !== undefined ? { clouds: where.clouds } : {}),
			...(where.hostDrawn !== undefined ? { hostDrawn: where.hostDrawn } : {}),
			...(view ? { cloudsOn: view.clouds } : {}),
			...(effectNot !== undefined ? { effectNotDrawn: effectNot } : {}),
		});
	}
	const under = ROSWAAL_CLASSES[className]?.appliesUnder;
	if (!under) return null;
	const parentNotDrawn =
		where.parentValues && isRoswaalEffect(under)
			? effectNotDrawn(under, switches, view, {
					values: where.parentValues,
					...(where.within !== undefined ? { within: where.within } : {}),
					...(where.parentDrawnInstead ? { drawnInstead: where.parentDrawnInstead } : {}),
					// A CloudLayer's CloudEffect works on the place's Clouds, as the layer does.
					...(where.clouds !== undefined ? { clouds: where.clouds } : {}),
				})
			: undefined;
	const used = materialNotUsed(className, switches, {
		values,
		parentClass: where.parentClass ?? under,
		parentNotDrawn,
		...(where.drawnInstead ? { drawnInstead: where.drawnInstead } : {}),
	});
	// Past the view's cap, last: what is drawn of the rest says which.
	const cap = view?.cloudLayers;
	if (
		!used &&
		ROSWAAL_CLASSES[className]?.layer &&
		cap !== undefined &&
		where.cloudLayer !== undefined &&
		where.cloudLayer > cap
	)
		return { why: "layerCap", cap, position: where.cloudLayer };
	return used;
}

/**
 * Whether the CloudEffect or CloudLayer a style is directly in is one its
 * place draws: the CloudEffect drawn in its service, or one of the layers
 * that one draws. Undefined for a style in anything else.
 */
export function styleHostDrawn(style: RbxInstance): boolean | undefined {
	const host = style.parent;
	const holder = host && roswaalHolder(host);
	if (!host || (holder !== "CloudEffect" && holder !== "CloudLayer")) return undefined;
	let root = host;
	while (root.parent) root = root.parent;
	const effect = drawnEffects(root).get("CloudEffect");
	if (!effect) return false;
	return holder === "CloudEffect"
		? effect.inst === host
		: drawnCloudLayers(effect).some((layer) => layer.inst === host);
}

/** 4 as "4th", 22 as "22nd". */
function ordinal(n: number): string {
	const teen = Math.floor(n / 10) % 10 === 1;
	const suffix = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
	return `${n}${suffix}`;
}

/**
 * A reason in one short line, the result and then the fix, for the top of
 * an object's Properties: `Not drawn: WebGL2 draws no SSREffect. WebGPU
 * does, from Level 19.`
 */
export function notDrawnText(effect: string, reason: NotDrawn | NotUsed): string {
	// A material's object and a style are used or not; an effect is drawn or not.
	const known = ROSWAAL_CLASSES[effect];
	// A layer is drawn, as an effect is.
	const verb = !known?.layer && (known?.appliesUnder || known?.appliesInside) ? "used" : "drawn";
	switch (reason.why) {
		case "roswaalObjects":
			return `Not ${verb}: Roswaal objects is off in Settings.`;
		case "sketchbookEffect":
			return `Not ${verb}: Sketchbook effect is off in Settings.`;
		case "enabled":
			return `Not ${verb}: Enabled is off.`;
		case "outside":
			return `Not ${verb} outside ${reason.within}. Move it into ${reason.within}.`;
		case "second":
			return `Not drawn: only one ${effect} is drawn, the first in ${reason.first[0]} (${reason.first.join(".")}).`;
		case "secondMaterial":
			return `Not used: only the first for ${reason.material} is used (${reason.first.join(".")}).`;
		case "yields":
			return `Not drawn: the place's ${reason.to} is drawn in its place.`;
		case "intensity":
			return "Not drawn: Intensity is 0.";
		case "renderer":
			return `Not drawn: ${reason.backend ?? "this renderer"} draws no ${effect}. WebGPU does, from Level ${reason.from}.`;
		case "level":
			return `Not drawn at Level ${reason.level}${reason.auto ? " (Automatic)" : ""}. Quality draws it from Level ${reason.from}.`;
		case "skyReflections":
			return "Not drawn: Sky reflections is off in Rendering.";
		case "postEffects":
			return "Not drawn: Post effects are off in Rendering.";
		case "clouds":
			return reason.clouds === "none"
				? `Not ${verb}: no Clouds under Terrain. Add Clouds to Workspace's Terrain.`
				: reason.clouds === "off"
					? `Not ${verb}: Terrain's Clouds are not Enabled.`
					: `Not ${verb}: the Clouds' Cover is too low to draw any.`;
		case "cloudsSwitch":
			return `Not ${verb}: Clouds is off in Rendering.`;
		case "hostNotDrawn":
			return `Not used: its ${reason.host} is not drawn.`;
		case "lensNothing":
			return "Draws nothing: every amount is 0 and LetterBox is None.";
		case "mistSwitch":
			return "Not drawn: Mist is off in Rendering.";
		case "weatherNone":
			return "Not drawn: nothing falls, and no surface is wet or under snow.";
		case "water":
			return reason.water === "noTerrain"
				? "Not drawn: Workspace has no Terrain."
				: "Not drawn: Terrain has no water.";
		case "notUnder":
			return `Not ${verb} outside a ${reason.under}. Move it directly into one.`;
		case "effectNotDrawn":
			// What the place's Clouds or Rendering lack is said as the CloudEffect says it.
			if (reason.because.why === "clouds" || reason.because.why === "cloudsSwitch")
				return notDrawnText(reason.effect, reason.because);
			return `Not ${verb}: its ${reason.effect} is not drawn.`;
		case "notInside":
			return reason.underEffect
				? "Not used: the effect's own settings are the default. Move it into a Part or Model."
				: "Not used outside a Part, Model or clouds.";
		case "secondStyle":
			return `Not used: only the first in ${reason.first[reason.first.length - 2] ?? "it"} is used (${reason.first.join(".")}).`;
		case "noEffect":
			return `Not used: no ${reason.effect} is drawn. Add one to ${reason.within}.`;
		case "layerCover":
			return "Not drawn: Cover is too low to draw any.";
		case "layerTransparent":
			return "Not drawn: Transparency is 1.";
		case "layerCap":
			return `Not drawn: this device draws ${reason.cap} CloudLayers at most, and this is the ${ordinal(reason.position)}.`;
	}
}
