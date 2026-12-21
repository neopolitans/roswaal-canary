/**
 * Fire, Smoke and Sparkles drawn as emitters of a fixed look
 * (legacyEffects.ts, legacyTextures.ts), and ColorGradingEffect's
 * TonemapperPreset (colorGrading.ts): what each property does to the
 * emitters, the stored names a place file keeps them under, Properties'
 * rows for them, the scene kept between edits, their images, and Retro's
 * curve and where the composites lay it. Drawn on Dawn in
 * legacyeffectscapture.test.ts.
 */

import { describe, expect, it } from "vitest";
import { describeInstance, propertyEdit } from "../src/core/rbx/browse.js";
import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import {
	RETRO_GLSL,
	RETRO_WGSL,
	retroGrade,
	withRetroWgsl,
} from "../src/extensions/placeEditor/app/viewport/colorGrading.js";
import { EffectsSim } from "../src/extensions/placeEditor/app/viewport/effects.js";
import {
	LEGACY_TEXTURES,
	legacyPixels,
} from "../src/extensions/placeEditor/app/viewport/legacyTextures.js";
import { gradeBlock, postActive } from "../src/extensions/placeEditor/app/viewport/view.js";
import { postShaderTexts } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { effectTextures, sceneEffects } from "../src/extensions/placeEditor/core/effects.js";
import {
	FLAME_TEXTURE,
	LEGACY_DEFAULTS,
	legacyEmitters,
	SMOKE_TEXTURE,
	SPARKLE_TEXTURE,
} from "../src/extensions/placeEditor/core/legacyEffects.js";
import { readPostEffects } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { KeptScene } from "../src/extensions/placeEditor/core/sceneKeep.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TURNED = [0, 0, 1, 0, 1, 0, -1, 0, 0];
type Props = Record<string, [PropType, unknown]>;

function make(className: string, props: Props = {}, children: RbxInstance[] = []): RbxInstance {
	const inst: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		service: false,
		props: new Map(
			Object.entries(props).map(([k, [type, value]]): [string, Prop] => [k, { type, value }]),
		),
	};
	for (const c of children) c.parent = inst;
	return inst;
}

const part = (position: number[], children: RbxInstance[] = [], rotation = IDENTITY) =>
	make(
		"Part",
		{
			CFrame: ["CFrame", { position, rotation }],
			size: ["Vector3", [4, 1, 2]],
			Transparency: ["Float32", 0],
			Color3uint8: ["Color3uint8", [163, 162, 165]],
		},
		children,
	);

const workspace = (...children: RbxInstance[]) => {
	const ws = make("Workspace", {}, children);
	ws.service = true;
	return ws;
};

describe("Fire as two layers of flames", () => {
	it("takes Roblox's defaults where nothing is stored: rising, Color outside, SecondaryColor inside", () => {
		const fire = make("Fire");
		part([10, 5, -3], [fire]);
		const [outer, inner] = legacyEmitters(fire, 7);
		expect(legacyEmitters(fire, 7)).toHaveLength(2);
		expect(outer.color[0].slice(1, 4)).toEqual(LEGACY_DEFAULTS.Fire.Color.map((c) => c / 255));
		expect(inner.color[0].slice(1, 4)).toEqual(
			LEGACY_DEFAULTS.Fire.SecondaryColor.map((c) => c / 255),
		);
		expect([outer.layer, inner.layer]).toEqual([0, 1]);
		expect(outer.id).toBe(7);
		expect(outer.texture).toBe(FLAME_TEXTURE);
		expect(outer.lightEmission).toBe(1);
		// At the part's middle, turned to the world: up whatever way the part is turned.
		expect(outer.frame.position).toEqual([10, 5, -3]);
		expect(outer.frame.rotation).toEqual(IDENTITY);
		expect(outer.direction).toBe(1);
		expect(outer.acceleration[1]).toBeGreaterThan(0);
		// The inner smaller than the outer.
		expect(inner.size[0][1]).toBeLessThan(outer.size[0][1]);
	});

	it("reads Heat and Size under the names a place file stores them by, or Studio's", () => {
		const stored = make("Fire", { heat_xml: ["Float32", 20], size_xml: ["Float32", 10] });
		const named = make("Fire", { Heat: ["Float32", 20], Size: ["Float32", 10] });
		part([0, 0, 0], [stored, named]);
		expect(legacyEmitters(stored, 1)).toEqual(legacyEmitters(named, 1));
		const plain = make("Fire");
		part([0, 0, 0], [plain]);
		const [big] = legacyEmitters(stored, 1);
		const [usual] = legacyEmitters(plain, 1);
		expect(big.size[0][1]).toBeCloseTo(usual.size[0][1] * 2, 5);
		expect(big.speed[1]).toBeGreaterThan(usual.speed[1]);
	});

	it("sends its flames down below Heat 0, and keeps Size and Heat within Roblox's ranges", () => {
		const down = make("Fire", { heat_xml: ["Float32", -10] });
		const huge = make("Fire", { size_xml: ["Float32", 500], heat_xml: ["Float32", 99] });
		const most = make("Fire", { size_xml: ["Float32", 30], heat_xml: ["Float32", 25] });
		part([0, 0, 0], [down, huge, most]);
		const [d] = legacyEmitters(down, 1);
		expect(d.direction).toBe(4);
		expect(d.acceleration[1]).toBeLessThan(0);
		expect(legacyEmitters(huge, 1)).toEqual(legacyEmitters(most, 1));
	});

	it("shows nothing turned off, or in neither a part nor an Attachment", () => {
		const off = make("Fire", { Enabled: ["Bool", false] });
		part([0, 0, 0], [off]);
		expect(legacyEmitters(off, 1)).toEqual([]);
		const inModel = make("Fire");
		make("Model", {}, [inModel]);
		expect(legacyEmitters(inModel, 1)).toEqual([]);
		expect(legacyEmitters(make("Fire"), 1)).toEqual([]);
		const fire = make("Fire");
		part([0, 0, 0], [fire]);
		expect(legacyEmitters(fire, undefined)).toEqual([]);
	});

	it("burns at an Attachment's point in the world, and slows with TimeScale", () => {
		const fire = make("Fire", { TimeScale: ["Float32", 0.25] });
		const at = make(
			"Attachment",
			{ CFrame: ["CFrame", { position: [1, 0, 0], rotation: IDENTITY }] },
			[fire],
		);
		part([0, 10, 0], [at], TURNED);
		const [e] = legacyEmitters(fire, 3);
		expect(e.frame.position.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 10, -1]);
		expect(e.frame.rotation).toEqual(IDENTITY);
		expect(e.timeScale).toBe(0.25);
		const fast = make("Fire", { TimeScale: ["Float32", 4] });
		part([0, 0, 0], [fast]);
		expect(legacyEmitters(fast, 1)[0].timeScale).toBe(1);
	});
});

describe("Smoke as puffs", () => {
	it("is Opacity at its thickest, rises at RiseVelocity, grows from Size, and is lit", () => {
		const smoke = make("Smoke", {
			Color: ["Color3", [0.2, 0.3, 0.4]],
			opacity_xml: ["Float32", 0.8],
			riseVelocity_xml: ["Float32", 5],
			size_xml: ["Float32", 2],
		});
		part([0, 0, 0], [smoke]);
		const [e] = legacyEmitters(smoke, 1);
		expect(e.texture).toBe(SMOKE_TEXTURE);
		expect(e.color[0].slice(1, 4)).toEqual([0.2, 0.3, 0.4]);
		expect(Math.min(...e.transparency.map((k) => k[1]))).toBeCloseTo(0.2, 5);
		expect(e.speed[0]).toBeGreaterThan(3.9);
		expect(e.size[0][1]).toBeCloseTo(1, 5);
		expect(e.size[e.size.length - 1][1]).toBeGreaterThan(e.size[0][1]);
		expect(e.lightInfluence).toBe(1);
		expect(e.lightEmission).toBe(0);
	});

	it("falls below RiseVelocity 0, and shows nothing at Opacity 0", () => {
		const down = make("Smoke", { riseVelocity_xml: ["Float32", -3] });
		const none = make("Smoke", { opacity_xml: ["Float32", 0] });
		part([0, 0, 0], [down, none]);
		expect(legacyEmitters(down, 1)[0].direction).toBe(4);
		expect(legacyEmitters(none, 1)).toEqual([]);
	});
});

describe("Sparkles as glints", () => {
	it("are SparkleColor, or the older Color, round the part's box", () => {
		const own = make("Sparkles", { SparkleColor: ["Color3", [1, 0, 0]] });
		const older = make("Sparkles", { Color: ["Color3", [0, 1, 0]] });
		const plain = make("Sparkles");
		part([0, 0, 0], [own, older, plain]);
		expect(legacyEmitters(own, 1)[0].color[0].slice(1, 4)).toEqual([1, 0, 0]);
		expect(legacyEmitters(older, 1)[0].color[0].slice(1, 4)).toEqual([0, 1, 0]);
		const [e] = legacyEmitters(plain, 1);
		expect(e.color[0].slice(1, 4)).toEqual(
			LEGACY_DEFAULTS.Sparkles.SparkleColor.map((c) => c / 255),
		);
		expect(e.texture).toBe(SPARKLE_TEXTURE);
		expect(e.box).toEqual([4.5, 1.5, 2.5]);
		expect(e.shape).toBe(1);
	});
});

describe("Fire, Smoke and Sparkles in the scene", () => {
	it("are emitters in the walk's order, their images Roswaal's own and not asked for", () => {
		const a = make("ParticleEmitter", {
			Texture: ["String", new TextEncoder().encode("rbxassetid://5")],
		});
		const fire = make("Fire");
		const smoke = make("Smoke");
		const ws = workspace(part([0, 0, 0], [a, fire]), part([5, 0, 0], [smoke]));
		const ids = new Map<RbxInstance, number>([
			[a, 1],
			[fire, 2],
			[smoke, 3],
		]);
		const effects = sceneEffects(ws, (i) => ids.get(i) ?? 99);
		expect(effects.emitters.map((e) => [e.id, e.layer])).toEqual([
			[1, undefined],
			[2, 0],
			[2, 1],
			[3, 0],
		]);
		expect(effectTextures(effects)).toEqual(["5"]);
		// A ParticleEmitter's random numbers as ever; a Fire's two layers each their own.
		const sim = new EffectsSim(effects) as unknown as { emitters: { random: () => number }[] };
		const firsts = sim.emitters.map((e) => e.random());
		expect(firsts[1]).not.toBe(firsts[2]);
	});

	it("is the scene built whole after a Fire, its part and a Smoke are changed", () => {
		const fire = make("Fire");
		const smoke = make("Smoke");
		const holder = part([0, 0, 0], [fire]);
		const ws = workspace(holder, part([5, 0, 0], [smoke]));
		const order = [ws, holder, fire, ...ws.children.slice(1), smoke];
		const index = new Map(order.map((inst, i) => [inst, i]));
		const idOf = (inst: RbxInstance) => index.get(inst);
		const kept = KeptScene.of(ws, idOf);
		if (!kept) throw new Error("not kept");
		expect(kept.scene.effects?.emitters).toHaveLength(3);
		fire.props.set("heat_xml", { type: "Float32", value: 20 });
		kept.edited([fire]);
		expect(kept.scene.effects).toEqual(buildPlaceScene(ws, idOf).effects);
		holder.props.set("CFrame", {
			type: "CFrame",
			value: { position: [0, 50, 0], rotation: IDENTITY },
		});
		kept.edited([holder]);
		expect(kept.scene.effects?.emitters[0].frame.position).toEqual([0, 50, 0]);
		expect(kept.scene.effects).toEqual(buildPlaceScene(ws, idOf).effects);
		smoke.props.set("Enabled", { type: "Bool", value: false });
		kept.edited([smoke]);
		expect(kept.scene.effects?.emitters).toHaveLength(2);
		expect(kept.scene.effects).toEqual(buildPlaceScene(ws, idOf).effects);
	});
});

describe("Properties of a Fire and a Smoke from a place file", () => {
	it("shows Heat, Size, Opacity and RiseVelocity by Studio's names, changed under the stored ones", () => {
		const fire = make("Fire", { heat_xml: ["Float32", 13], size_xml: ["Float32", 7] });
		const smoke = make("Smoke", {
			opacity_xml: ["Float32", 0.3],
			riseVelocity_xml: ["Float32", 2],
		});
		part([0, 0, 0], [fire, smoke]);
		const names = (inst: RbxInstance) =>
			describeInstance(inst, 0, () => undefined).properties.map((p) => p.name);
		expect(names(fire)).toEqual(
			expect.arrayContaining(["Heat", "Size", "Color", "SecondaryColor"]),
		);
		expect(names(fire)).not.toContain("heat_xml");
		expect(names(fire).filter((n) => n === "Size")).toHaveLength(1);
		expect(names(smoke)).toEqual(expect.arrayContaining(["Opacity", "RiseVelocity", "Size"]));
		expect(propertyEdit(fire, "heat_xml")?.stored).toBe("heat_xml");
		// A new one, nothing stored: Studio's defaults listed.
		const fresh = make("Fire");
		part([0, 0, 0], [fresh]);
		const rows = describeInstance(fresh, 0, () => undefined).properties;
		expect(rows.find((p) => p.name === "Heat")?.value).toBe("9");
		expect(rows.find((p) => p.name === "Size")?.value).toBe("5");
	});
});

describe("Fire's, Smoke's and Sparkles' images", () => {
	it("are white, the same each time, clear at their edges and solid in their middles", () => {
		for (const [kind, side] of LEGACY_TEXTURES) {
			const px = legacyPixels(kind, side);
			expect(px.length).toBe(side * side * 4);
			expect(px).toEqual(legacyPixels(kind, side));
			const alpha = (x: number, y: number) => px[(y * side + x) * 4 + 3];
			for (let i = 0; i < px.length; i += 4) expect(px[i] & px[i + 1] & px[i + 2]).toBe(255);
			expect(alpha(0, 0)).toBeLessThan(8);
			expect(alpha(side - 1, side - 1)).toBeLessThan(8);
			// The flame's body is low; the others' at the middle.
			const y = kind === FLAME_TEXTURE ? Math.floor(side * 0.65) : side / 2;
			expect(alpha(side / 2, y), kind).toBeGreaterThan(110);
		}
		// The flame's tip thin: its top row nearly clear.
		const flame = legacyPixels(FLAME_TEXTURE, 128);
		let top = 0;
		for (let x = 0; x < 128; x++) top = Math.max(top, flame[(1 * 128 + x) * 4 + 3]);
		expect(top).toBeLessThan(20);
	});
});

const grading = (preset: number, enabled = true) =>
	make("ColorGradingEffect", {
		TonemapperPreset: ["Enum", preset],
		Enabled: ["Bool", enabled],
	});

describe("ColorGradingEffect", () => {
	it("is read from Lighting and the Camera, the first one on deciding", () => {
		expect(readPostEffects([make("Lighting", {}, [grading(1)])]).tonemapper).toBe("Retro");
		expect(readPostEffects([make("Lighting", {}, [grading(0)])]).tonemapper).toBe("Default");
		expect(readPostEffects([make("Lighting", {}, [grading(1, false)])]).tonemapper).toBeUndefined();
		expect(readPostEffects([make("Lighting", {}, [grading(0), grading(1)])]).tonemapper).toBe(
			"Default",
		);
		const post = readPostEffects([make("Lighting", {}, [grading(1, false), grading(1)])]);
		expect(post.tonemapper).toBe("Retro");
		expect(post.notDrawn).toEqual([]);
	});

	it("turns the composite on for Retro alone, and hands it over with the grade", () => {
		const retro = readPostEffects([make("Lighting", {}, [grading(1)])]);
		const plain = readPostEffects([make("Lighting", {}, [grading(0)])]);
		expect(postActive(retro, true)).toBe(true);
		expect(postActive(retro, false)).toBe(false);
		expect(postActive(plain, true)).toBe(false);
		expect([...gradeBlock(retro, true)]).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
		expect([...gradeBlock(retro, false)]).toEqual([0, 0, 0, 0, 1, 1, 1, 0]);
		expect([...gradeBlock(plain, true)]).toEqual([0, 0, 0, 0, 1, 1, 1, 0]);
	});

	/** webgpu.ts's display for a grey: the ACES fit's curve, then 2.2. */
	const display = (x: number) => {
		const c = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
		return Math.min(1, Math.max(0, c)) ** (1 / 2.2);
	};

	it("Retro: the display curve undone, then clipped at white; black kept black", () => {
		expect(retroGrade(0)).toBe(0);
		expect(retroGrade(1)).toBe(1);
		// Above the toe, the light itself; below it, down to black.
		for (const x of [0.05, 0.18, 0.4, 0.7, 0.95])
			expect(retroGrade(display(x)), String(x)).toBeCloseTo((x / 1.4) ** (1 / 2.2), 2);
		// Studio's chart of greys in Retro, under an Ambient of 1: each about as its Color is.
		for (const [grey, shown] of [
			[48, 49],
			[84, 85],
			[128, 128],
			[164, 166],
			[192, 196],
			[224, 229],
			[255, 255],
		]) {
			const light = 1.467 * ((grey / 255 + 0.055) / 1.055) ** 2.4;
			expect(Math.abs(retroGrade(display(light)) * 255 - shown), String(grey)).toBeLessThan(5);
		}
		// Dark greys brighter than the curve shows them; past white, white.
		expect(retroGrade(display(0.18))).toBeGreaterThan(display(0.18) + 0.01);
		expect(retroGrade(display(1.5))).toBe(1);
		let was = -1;
		for (let d = 0; d <= 1; d += 1 / 255) {
			const r = retroGrade(d);
			expect(r).toBeGreaterThanOrEqual(was);
			was = r;
		}
	});

	it("is laid before ColorCorrection in a composite of its own, POST left as it was", () => {
		const { post } = postShaderTexts();
		const retro = withRetroWgsl(post);
		expect(retro.replace("\tc = retroGrade(c);\n", "").replace(RETRO_WGSL, "")).toBe(post);
		expect(retro.match(/c = retroGrade\(c\);/g)).toHaveLength(1);
		expect(retro.indexOf("c = retroGrade(c);")).toBeLessThan(
			retro.indexOf("// ColorCorrection on the display values"),
		);
		expect(post).not.toContain("retroGrade");
		expect(RETRO_GLSL).toContain("vec3 retroGrade(vec3 d)");
	});
});
