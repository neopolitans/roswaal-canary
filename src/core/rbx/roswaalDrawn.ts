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

import { ROSWAAL_CLASSES, type RoswaalValue } from "./roswaalObjects.js";

/** Roswaal's effects, by their class: the ones a 3D view draws. */
export type RoswaalEffect = "SSREffect" | "SketchbookEffect";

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
	/** The first level that draws each effect. */
	fromLevel: Readonly<Record<RoswaalEffect, number>>;
}

/** Settings › Workspace's switches for Roswaal's own objects. */
export interface EffectSwitches {
	roswaalObjects: boolean;
	sketchbookEffect: boolean;
}

/** An effect's object as Properties shows it: its settings, and the service it is in. */
export interface EffectHere {
	values: Readonly<Record<string, RoswaalValue>>;
	/** The class of the service it is in, at any depth; left out where that is not known. */
	within?: string;
}

export type NotDrawn =
	| { why: "roswaalObjects" }
	| { why: "sketchbookEffect" }
	| { why: "enabled" }
	| { why: "outside"; within: string }
	| { why: "intensity" }
	| { why: "renderer"; backend: string | null; from: number }
	| { why: "level"; level: number; auto: boolean; from: number }
	| { why: "skyReflections" }
	| { why: "postEffects" };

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
		// Both are left out at none: ssr.ts's ssrDrawn and sketchbook.ts's sketchbookDrawn.
		const intensity = here.values.Intensity;
		if (typeof intensity === "number" && intensity <= 0) return { why: "intensity" };
	}
	if (!view) return null;
	const from = view.fromLevel[effect];
	if (view.backend !== "WebGPU") return { why: "renderer", backend: view.backend, from };
	if (view.level < from) return { why: "level", level: view.level, auto: view.auto, from };
	// An SSREffect is one of the reflections: litFor leaves it out without them.
	if (effect === "SSREffect" && !view.skyReflections) return { why: "skyReflections" };
	// The page is drawn over the post effects' pass, which is left out with all of them off.
	if (effect === "SketchbookEffect" && !view.postEffects) return { why: "postEffects" };
	return null;
}

/** A material's object as Properties shows it: its settings, and what it is directly inside. */
export interface MaterialHere {
	values: Readonly<Record<string, RoswaalValue>>;
	/** The Roswaal class of its parent; undefined where that is no Roswaal object. */
	parentClass: string | undefined;
	/** Why the parent is not drawn, where it is its effect; undefined while that is not known. */
	parentNotDrawn?: NotDrawn | null;
}

export type NotUsed =
	| Extract<NotDrawn, { why: "roswaalObjects" | "sketchbookEffect" | "enabled" }>
	| { why: "notUnder"; under: string }
	| { why: "effectNotDrawn"; effect: string; because: NotDrawn };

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
	if (here.parentNotDrawn)
		return { why: "effectNotDrawn", effect: under, because: here.parentNotDrawn };
	return null;
}

/** Whether a Roswaal class is one of the effects a view draws. */
export function isRoswaalEffect(className: string): className is RoswaalEffect {
	return className === "SSREffect" || className === "SketchbookEffect";
}

/** Where an object Properties shows is, as far as it is known. */
export interface ObjectWhere {
	/** The class of the service it is in. */
	within?: string;
	/** Its parent's Roswaal class: empty for a parent that is no Roswaal object. */
	parentClass?: string;
	/** Its parent's settings, where the parent is the effect a material's object works in. */
	parentValues?: Readonly<Record<string, RoswaalValue>>;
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
		return effectNotDrawn(className, switches, view, { values, within: where.within });
	const under = ROSWAAL_CLASSES[className]?.appliesUnder;
	if (!under) return null;
	const parentNotDrawn =
		where.parentValues && isRoswaalEffect(under)
			? effectNotDrawn(under, switches, view, { values: where.parentValues, within: where.within })
			: undefined;
	return materialNotUsed(className, switches, {
		values,
		parentClass: where.parentClass ?? under,
		parentNotDrawn,
	});
}

/**
 * A reason in one short line, the result and then the fix, for the top of
 * an object's Properties: `Not drawn: WebGL2 draws no SSREffect. WebGPU
 * does, from Level 19.`
 */
export function notDrawnText(effect: string, reason: NotDrawn | NotUsed): string {
	// A material's object is used or not; an effect is drawn or not.
	const verb = ROSWAAL_CLASSES[effect]?.appliesUnder ? "used" : "drawn";
	switch (reason.why) {
		case "roswaalObjects":
			return `Not ${verb}: Roswaal objects is off in Settings.`;
		case "sketchbookEffect":
			return `Not ${verb}: Sketchbook effect is off in Settings.`;
		case "enabled":
			return `Not ${verb}: Enabled is off.`;
		case "outside":
			return `Not drawn outside ${reason.within}. Move it into ${reason.within}.`;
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
		case "notUnder":
			return `Not used outside a ${reason.under}. Move it directly into one.`;
		case "effectNotDrawn":
			return `Not used: its ${reason.effect} is not drawn.`;
	}
}
