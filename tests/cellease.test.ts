/**
 * A refill's lighting cells easing over from the set they replace
 * (CellEase): each part of the eased set is blended towards the new cells
 * by a constant a frame, which lands it on the smoothstep share due, however
 * the frames fall; at rest nothing runs. And the place's shader, which the
 * ease leaves alone: canary.275 eased in it and the A12X lost 5 Hz at rest.
 */

import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
	CELL_BLEND,
	CELL_EASE_PARTS,
	CellEase,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import { placeShaderText } from "../src/extensions/placeEditor/app/viewport/webgpu.js";

const eased = (t: number) => t * t * (3 - 2 * t);

/**
 * What a part of the eased set holds after `steps`, from `old` towards
 * `fresh`: the GPU's blend, dst * (1 - c) + src * c, in floats.
 */
function blended(old: number, fresh: number, constants: number[]): number {
	let v = old;
	for (const c of constants) v = v * (1 - c) + fresh * c;
	return v;
}

describe("the lighting cells' ease after a refill", () => {
	it("does nothing at rest", () => {
		const ease = new CellEase(1);
		expect(ease.running).toBe(false);
		expect(ease.step(5000)).toBeNull();
		expect(ease.due(5000)).toBe(false);
		expect(ease.through(5000)).toBe(false);
		expect(ease.share(5000)).toBe(1);
	});

	it("shows the old set on the swap's frame, then eases the near set whole a frame over CELL_BLEND", () => {
		const ease = new CellEase(CELL_EASE_PARTS.near);
		ease.begin(1000);
		// The swap's own frame: nothing to blend, the old cells shown.
		expect(ease.due(1000)).toBe(false);
		expect(ease.step(1000)).toBeNull();
		const constants: number[] = [];
		let now = 1000;
		let frames = 0;
		while (!ease.through(now)) {
			now += 1000 / 60;
			frames++;
			const step = ease.step(now);
			if (!step) continue;
			expect(step.part).toBe(0);
			constants.push(step.constant);
			// Where the part stands: the smoothstep share due, from any old to any new.
			const t = ease.share(now);
			if (t < 1) expect(blended(0.2, 0.9, constants)).toBeCloseTo(0.2 + (0.9 - 0.2) * t, 9);
		}
		expect(frames).toBe(Math.ceil(CELL_BLEND * 60));
		// Eased: the first and last steps' shares smaller than a linear ramp's.
		expect(eased(1 / (CELL_BLEND * 60))).toBeLessThan(1 / (CELL_BLEND * 60));
		expect(constants[0]).toBeLessThan(1 / (CELL_BLEND * 60));
		ease.end();
		expect(ease.running).toBe(false);
	});

	it("eases the coarse set a part a frame in turn, each part landing on its share", () => {
		const ease = new CellEase(CELL_EASE_PARTS.coarse);
		ease.begin(0);
		const parts: number[][] = [[], [], [], []];
		const turns: number[] = [];
		let now = 0;
		for (let f = 1; f <= 12; f++) {
			now = (f * 1000) / 60;
			const step = ease.step(now);
			if (!step) continue;
			turns.push(step.part);
			parts[step.part].push(step.constant);
			expect(blended(1, 0, parts[step.part])).toBeCloseTo(1 - ease.share(now), 9);
		}
		expect(turns).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]);
	});

	it("catches up a step passed over (the motion budget's), and starts again on the next swap", () => {
		const ease = new CellEase(1);
		ease.begin(0);
		const first = ease.step(100);
		expect(first).not.toBeNull();
		// 100 ms to 300 ms passed over: one step takes the part to 300 ms's share.
		const late = ease.step(300);
		if (!first || !late) throw new Error("no step");
		expect(blended(0, 1, [first.constant, late.constant])).toBeCloseTo(ease.share(300), 9);
		// Another refill swapped in: from the old cells whole again.
		ease.begin(300);
		expect(ease.share(300)).toBe(0);
		expect(ease.step(300)).toBeNull();
		expect(ease.through(300 + CELL_BLEND * 1000)).toBe(true);
	});
});

describe("the place's shader", () => {
	/**
	 * Every lit pipeline, the cells' fills and the cube's faces compile this
	 * text, byte for byte (its length and SHA-256, f32 and f16), so the ease
	 * adds nothing to a pixel's work. canary.276's (b3e2b83f) until the sky's
	 * reach went into its maps, which took a lookup a direction out, and a
	 * SurfaceLight's spread onto faces turned from it was fitted (7 Dec 2026);
	 * canary.289 took out the retired test switches' code, every frame the same;
	 * Metal's light objects' share was fitted apart from the sun's (9 Dec 2026);
	 * Reflectance was fitted per material, then each material's tint, a metal's
	 * share of its light and its sun highlight (17 Dec 2026);
	 * a SketchbookEffect's mask of the picked parts took an entry point beside
	 * the Highlights' (fsPicked, 19 Dec 2026), which no lit pipeline runs,
	 * and its slots another (fsSlot), as little run;
	 * a SketchbookEffect's page took a share of a part's reflections and
	 * its own tone for the sky they see (U.page, 19 Dec 2026): with no page a
	 * multiply by 1 and the sky as it was.
	 * Terrain took a vertex branch for its own vertices, which no part's unit
	 * normal reaches (a normal's z below -1.5), and its textures from three
	 * sides behind the TERRAIN override, off in every other pipeline
	 * (1.1.0-rc.7, 20 Dec 2026): a place without terrain draws as it did.
	 * Under terrain's water the fog takes the whole pixel (u.fog.z 2, set
	 * only with the eye below the water; 1.1.0-rc.8): elsewhere as it was.
	 * Terrain's own vertex entry (vsTerrain), a flat blend varying, and its
	 * materials blended across a triangle and its skirts lit as the ground,
	 * behind the TERRAIN override (terrain/lod, 20 Dec 2026); the parts'
	 * grain is worked out as before, their frames byte for byte rc.4's.
	 * In the Retro look with GlobalShadows off, what faces from the sun has a
	 * light of its own (sunBack, 1.1.0-rc.11), its colour in sheen.w: 0
	 * otherwise, and then no more than the test for it.
	 * The display curve lost its two colour matrices, which Studio's has not,
	 * and all but metal shows a trace of the sky's light (sheen, where the
	 * selection's colour lay unread; 1.1.0-rc.12, 21 Dec 2026).
	 * vsTerrain reads how much shorter a skirt in thin ground hangs from five
	 * bits over its level (1.1.0-rc.17, 21 Dec 2026); no other entry changed.
	 * terrainLook takes a sharp spur's side from the triangle's own face, by
	 * the gradients it is given (1.1.0-rc.17, 21 Dec 2026).
	 * terrainLook looks each side up through sideLook, its textures varied
	 * behind the UNTILE override, off in every pipeline but terrain's at the
	 * levels that vary them (terrainUntile.ts, 1.1.0-rc.20): off, the same
	 * lookup, Cliffside Haven's frames byte for byte as before.
	 * Terrain's grass blades (BLADE_BIT in a vertex's blend) turn their normal
	 * with their tuft, are lit through from behind and take no sheen, and a
	 * plain one (PLAIN_BIT) skips the texture, grain and pattern (1.1.0-rc.23,
	 * 22 Dec 2026): behind the TERRAIN override and those bits, so a part and
	 * the ground draw as before.
	 * The debugging views behind the VIEWS override (1.1.0-rc.32, 24 Dec 2026),
	 * true in every pipeline but those bareShadersTest builds: every view and
	 * every frame as before to the byte.
	 * A new place's Sky lights a face by the way it turns (skyTilt, ambient.w:
	 * 0 under any other), and the ways to the sky count as SKY_COUNTS says, held
	 * to 1 (1.1.0-rc.33, 25 Dec 2026): what the sky lights is brighter by walls.
	 * The handles' and lines' entry points are gizmoDraw.ts's own, out of this
	 * text (1.1.0-rc.33, 26 Dec 2026); nothing a part is drawn by changed.
	 * See-through Glass tints what is behind it, by an entry of its own (fsGlassTint) and in
	 * the branches of Glass alone (1.1.0, 26 Dec 2026): places without it as before to the byte.
	 * It is worked out in light, its highlight whole, and laid over the glow's
	 * source by an entry of its own (fsGlowGlass; 1.1.0, 27 Dec 2026): places
	 * without it as before to the byte.
	 * A change meant for the place's shader updates these.
	 */
	it("is the text the ease was measured against, as changed since on purpose", () => {
		const hash = (half: boolean) => {
			const text = placeShaderText(half);
			return [text.length, createHash("sha256").update(text).digest("hex")];
		};
		expect(hash(false)).toEqual([
			107680,
			"4a804cf52d81c5f62abddf6f0ebe7b0b0d015675aa0644af1e6abe3b292fb54f",
		]);
		expect(hash(true)).toEqual([
			107696,
			"c237289c7ba23aa24a8c16141734ede82ee70e55aeca521b493d3682472e9021",
		]);
	});
});
