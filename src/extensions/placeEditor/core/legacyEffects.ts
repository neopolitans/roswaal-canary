/**
 * Roblox's Fire, Smoke and Sparkles, drawn as ParticleEmitters of a fixed
 * look: each is turned into one or two `SceneEmitter`s, so the simulation,
 * both renderers and the GPU's particles draw them as they draw any emitter.
 *
 * What each property does is what Roblox's Creator Documentation says: Fire's
 * Color is its outer flame and SecondaryColor its inner one, Heat how fast
 * its flames go (down where it is below 0) and Size how big; Smoke's Color,
 * Opacity, RiseVelocity and the Size its puffs are born at; Sparkles'
 * SparkleColor. TimeScale slows each as it does a ParticleEmitter. Each
 * works in a part or an Attachment, as Roblox's do, and rises along the
 * world's up whatever way its part is turned. The look is Roswaal's own:
 * its own images (`app/viewport/legacyTextures.ts`) and its own numbers,
 * not Roblox's.
 *
 * A place file stores Fire's Heat and Size, and Smoke's Opacity,
 * RiseVelocity and Size, under older names (`heat_xml`, `size_xml`,
 * `opacity_xml`, `riseVelocity_xml`); either is read.
 */

import type { ColorKeypoint, NumberKeypoint, RbxInstance } from "../../../core/rbx/dom.js";
import { attachmentFrame, type EffectFrame, isAttachment, type SceneEmitter } from "./effects.js";

/** The classes drawn here. */
export const LEGACY_EFFECTS: ReadonlySet<string> = new Set(["Fire", "Smoke", "Sparkles"]);

/** Roswaal's own images for them, baked once by the renderers: see legacyTextures.ts. */
export const FLAME_TEXTURE = "~flame";
export const SMOKE_TEXTURE = "~smoke";
export const SPARKLE_TEXTURE = "~sparkle";

/** Roblox's defaults, as a new Fire, Smoke and Sparkles have them in Studio. */
export const LEGACY_DEFAULTS = {
	Fire: { Color: [236, 139, 70], SecondaryColor: [139, 80, 55], Heat: 9, Size: 5 },
	Smoke: { Color: [255, 255, 255], Opacity: 0.5, RiseVelocity: 1, Size: 1 },
	Sparkles: { SparkleColor: [144, 25, 255] },
} as const;

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A number stored under any of `names`, the first found, else `fallback`. */
function num(inst: RbxInstance, names: readonly string[], fallback: number): number {
	for (const name of names) {
		const v = inst.props.get(name)?.value;
		if (typeof v === "number" && Number.isFinite(v)) return v;
	}
	return fallback;
}

/** A Color3 as 0 to 1, or the default given 0 to 255. */
function colour(
	inst: RbxInstance,
	names: readonly string[],
	fallback: readonly number[],
): number[] {
	for (const name of names) {
		const v = inst.props.get(name)?.value;
		if (Array.isArray(v) && v.length >= 3 && v.every((x) => typeof x === "number"))
			return [v[0] as number, v[1] as number, v[2] as number];
	}
	return fallback.map((c) => c / 255);
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** A ColorSequence of one colour. */
const flat = (c: readonly number[]): ColorKeypoint[] => [
	[0, c[0], c[1], c[2], 0],
	[1, c[0], c[1], c[2], 0],
];

/**
 * Where it is, turned to the world's axes, and how big what it is in is: a
 * part's position and size, or an Attachment's point. None where it is in
 * neither.
 */
function holderOf(inst: RbxInstance): { frame: EffectFrame; size?: number[] } | undefined {
	const holder = inst.parent;
	if (!holder) return undefined;
	if (isAttachment(holder)) {
		const f = attachmentFrame(holder);
		return f ? { frame: { rotation: IDENTITY, position: [...f.position] } } : undefined;
	}
	const cf = holder.props.get("CFrame")?.value as EffectFrame | undefined;
	const size = (holder.props.get("size") ?? holder.props.get("Size"))?.value;
	if (!cf || !Array.isArray(cf.position) || !Array.isArray(size) || size.length !== 3)
		return undefined;
	return {
		frame: { rotation: IDENTITY, position: [...cf.position] },
		size: [...(size as number[])],
	};
}

/** An emitter with the fields a preset leaves as a ParticleEmitter's defaults. */
function emitter(
	id: number,
	layer: number,
	frame: EffectFrame,
	timeScale: number,
	own: Partial<SceneEmitter> &
		Pick<
			SceneEmitter,
			| "box"
			| "rate"
			| "lifetime"
			| "speed"
			| "size"
			| "transparency"
			| "color"
			| "texture"
			| "lightEmission"
		>,
): SceneEmitter {
	return {
		id,
		frame,
		shape: 0,
		shapeStyle: 0,
		shapeInOut: 0,
		shapePartial: 1,
		direction: 1,
		spread: [0, 0],
		acceleration: [0, 0, 0],
		drag: 0,
		rotation: [0, 0],
		rotSpeed: [0, 0],
		squash: [
			[0, 0, 0],
			[1, 0, 0],
		],
		lightInfluence: 0,
		brightness: 1,
		orientation: 0,
		zOffset: 0,
		flipbook: { layout: 0, columns: 1, rows: 1, mode: 0, framerate: [1, 1], startRandom: false },
		...own,
		timeScale,
		layer,
	};
}

/**
 * A Fire, Smoke or Sparkles as the emitters that draw it, or none where it
 * shows nothing: not Enabled, or in neither a part nor an Attachment.
 */
export function legacyEmitters(inst: RbxInstance, id: number | undefined): SceneEmitter[] {
	if (id === undefined || !LEGACY_EFFECTS.has(inst.className)) return [];
	if (inst.props.get("Enabled")?.value === false) return [];
	const held = holderOf(inst);
	if (!held) return [];
	const timeScale = clamp(num(inst, ["TimeScale"], 1), 0, 1);
	if (inst.className === "Fire") return fire(inst, id, held.frame, timeScale);
	if (inst.className === "Smoke") return smoke(inst, id, held.frame, timeScale);
	return sparkles(inst, id, held.frame, held.size, timeScale);
}

/**
 * Two layers of flames, added as light is: the outer in Color, the inner,
 * smaller and lower, in SecondaryColor. Flames are Size studs or so high at
 * Heat 9; Heat speeds them and lifts them further, and below 0 sends them down.
 */
function fire(
	inst: RbxInstance,
	id: number,
	frame: EffectFrame,
	timeScale: number,
): SceneEmitter[] {
	const d = LEGACY_DEFAULTS.Fire;
	const size = clamp(num(inst, ["Size", "size_xml", "size"], d.Size), 2, 30);
	const heat = clamp(num(inst, ["Heat", "heat_xml"], d.Heat), -25, 25);
	const outer = colour(inst, ["Color"], d.Color);
	const inner = colour(inst, ["SecondaryColor"], d.SecondaryColor);
	const up = heat >= 0 ? 1 : -1;
	const lift = Math.abs(heat);
	// Its flames' height grows with Size as their width does.
	const reach = size / 5;
	const layer = (k: number, c: number[], scale: number, life: [number, number], rate: number) =>
		emitter(id, k, frame, timeScale, {
			box: [size * 0.22 * scale, size * 0.08, size * 0.22 * scale],
			direction: up > 0 ? 1 : 4,
			rate,
			lifetime: [life[0] * Math.sqrt(reach), life[1] * Math.sqrt(reach)],
			speed: [lift * 0.22 * scale + 0.4, lift * 0.36 * scale + 0.6],
			spread: [14, 14],
			acceleration: [0, up * lift * 0.35 * Math.sqrt(reach), 0],
			rotation: [-8, 8],
			rotSpeed: [-30, 30],
			size: [
				[0, size * 0.28 * scale, size * 0.04],
				[0.3, size * 0.36 * scale, size * 0.04],
				[1, size * 0.08 * scale, 0],
			],
			transparency: [
				[0, 0.75, 0],
				[0.12, 0.2, 0.08],
				[0.55, 0.5, 0.08],
				[0.85, 0.85, 0],
				[1, 1, 0],
			],
			// Taller than wide, upright to the world.
			squash: [
				[0, 0.3, 0],
				[1, 0.55, 0],
			],
			orientation: 1,
			color: flat(c),
			texture: FLAME_TEXTURE,
			lightEmission: 1,
		});
	return [
		layer(0, outer, 1, [0.8, 1.25], 34 + size * 3),
		layer(1, inner, 0.6, [0.55, 0.9], 24 + size * 2),
	];
}

/**
 * Puffs born Size studs across that grow and thin as they rise at
 * RiseVelocity studs a second (fall, below 0), Opacity at their thickest,
 * lit by the place's light.
 */
function smoke(
	inst: RbxInstance,
	id: number,
	frame: EffectFrame,
	timeScale: number,
): SceneEmitter[] {
	const d = LEGACY_DEFAULTS.Smoke;
	const size = clamp(num(inst, ["Size", "size_xml", "size"], d.Size), 0.1, 100);
	const opacity = clamp(num(inst, ["Opacity", "opacity_xml"], d.Opacity), 0, 1);
	const rise = clamp(num(inst, ["RiseVelocity", "riseVelocity_xml"], d.RiseVelocity), -25, 25);
	if (opacity <= 0) return [];
	const c = colour(inst, ["Color"], d.Color);
	const see = (k: number) => 1 - opacity * k;
	return [
		emitter(id, 0, frame, timeScale, {
			box: [size * 0.5, size * 0.25, size * 0.5],
			direction: rise >= 0 ? 1 : 4,
			rate: 14,
			lifetime: [4, 6],
			speed: [Math.abs(rise) * 0.8 + 0.1, Math.abs(rise) * 1.2 + 0.25],
			spread: [28, 28],
			drag: 0.05,
			rotation: [0, 360],
			rotSpeed: [-25, 25],
			size: [
				[0, size * 0.5, size * 0.1],
				[1, size * 1.8, size * 0.3],
			],
			transparency: [
				[0, 1, 0],
				[0.12, see(1), 0.05],
				[0.55, see(0.65), 0.05],
				[1, 1, 0],
			],
			color: flat(c),
			texture: SMOKE_TEXTURE,
			lightEmission: 0,
			lightInfluence: 1,
		}),
	];
}

/**
 * Glints in SparkleColor round what they are in, from its box's surface,
 * drifting out and up and twinkling as they turn.
 */
function sparkles(
	inst: RbxInstance,
	id: number,
	frame: EffectFrame,
	size: number[] | undefined,
	timeScale: number,
): SceneEmitter[] {
	const c = colour(inst, ["SparkleColor", "Color"], LEGACY_DEFAULTS.Sparkles.SparkleColor);
	const box = (size ?? [2, 2, 2]).map((v) => Math.max(1, v) + 0.5);
	const twinkle: NumberKeypoint[] = [
		[0, 1, 0],
		[0.15, 0.05, 0.05],
		[0.35, 0.45, 0.2],
		[0.55, 0.05, 0.05],
		[0.8, 0.5, 0.2],
		[1, 1, 0],
	];
	return [
		emitter(id, 0, frame, timeScale, {
			box,
			shape: 1,
			shapeStyle: 1,
			rate: 30,
			lifetime: [1.1, 1.8],
			speed: [0.4, 1.4],
			acceleration: [0, 1.2, 0],
			drag: 0.6,
			rotation: [0, 360],
			rotSpeed: [-200, 200],
			size: [
				[0, 0.15, 0],
				[0.25, 0.85, 0.2],
				[1, 0.3, 0.08],
			],
			transparency: twinkle,
			color: flat(c),
			texture: SPARKLE_TEXTURE,
			lightEmission: 1,
			brightness: 3,
		}),
	];
}
