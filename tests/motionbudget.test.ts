/**
 * The motion budget: the background redraws a moving frame takes, shared out
 * in priority order up to MOTION_BUDGET, never two heavy steps a frame, and
 * nothing passed over more than MOTION_WAIT frames running. And the sun's
 * cascades over an orbit and a pinch, drawn again far less often now that a
 * map is centred on the point orbited and holds its slice by its corners.
 */

import { describe, expect, it } from "vitest";

import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	CASCADE_BLOCK,
	CASCADE_MAP,
	CASCADE_SLACK,
	type Camera,
	CascadeCadence,
	type CascadeFit,
	cascadeBlock,
	FOV,
	MOTION_BUDGET,
	MOTION_COST,
	MOTION_WAIT,
	MotionBudget,
	type MotionJob,
	nearStepCost,
	SKY_VIEWS,
	SUN_CASCADES,
} from "../src/extensions/placeEditor/app/viewport/view.js";

const ASPECT = 2732 / 2048;
const QUALITY = viewQuality(qualityLevel(TOP_LEVEL), 1);
const BOX = { min: [-2000, -10, -2000], max: [2000, 400, 2000] };
const SUNS = { high: [0.3, 0.9, 0.2], low: [0.7, 0.45, 0.55] };

/** The controller's motions, as a profile's moving rows make them (timeMoving), at 60 Hz. */
function orbitPath(dist: number, pitch: number, frames = 98): Camera[] {
	// 720 px a second, 0.008 radians a pixel.
	const perFrame = (720 * 0.008) / 60;
	const target = [0, 10, 0];
	return Array.from({ length: frames + 1 }, (_, i) => {
		const yaw = i * perFrame;
		const back = [
			Math.cos(pitch) * Math.sin(yaw),
			Math.sin(pitch),
			Math.cos(pitch) * Math.cos(yaw),
		];
		return { eye: target.map((v, a) => v + dist * back[a]), at: target, near: 0.5, far: 40000 };
	});
}
function pinchPath(dist: number, rate: number, frames = 80): Camera[] {
	const target = [0, 10, 0];
	const back = [Math.cos(-0.5) * Math.sin(0.3), Math.sin(-0.5), Math.cos(-0.5) * Math.cos(0.3)];
	let d = dist;
	return Array.from({ length: frames + 1 }, () => {
		const camera = {
			eye: target.map((v, a) => v + d * back[a]),
			at: target,
			near: 0.5,
			far: 40000,
		};
		d = Math.max(2, d * rate);
		return camera;
	});
}

/**
 * canary.271's fit, for the counts before: each map centred on its slice's
 * middle, held while the sphere round the slice stays inside its circle.
 */
function fitsBefore(camera: Camera, sun: number[]): CascadeFit[] {
	const unit = (a: number[]) => a.map((v) => v / Math.hypot(...a));
	const cross = (a: number[], b: number[]) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
	const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const back = unit(sun);
	const x = unit(cross([0, 1, 0], back));
	const y = cross(back, x);
	const ahead = unit(camera.at.map((v, i) => v - camera.eye[i]));
	const tan = Math.tan(FOV / 2);
	const top = SUN_CASCADES[SUN_CASCADES.length - 1];
	let near = 0;
	return SUN_CASCADES.map((c) => {
		const far = (c * QUALITY.reach) / top;
		const mid = (near + far) / 2;
		const corner = (d: number) => Math.hypot(d * tan * ASPECT, d * tan, d - mid);
		const need = Math.max(corner(near), corner(far)) + 1;
		const radius = need * (1 + CASCADE_SLACK);
		const centre = camera.eye.map((v, a) => v + ahead[a] * mid);
		const texel = (2 * radius) / CASCADE_MAP;
		const cx = dot(centre, x);
		const cy = dot(centre, y);
		near = far;
		return {
			x: cx,
			y: cy,
			need,
			sx: Math.round(cx / texel) * texel,
			sy: Math.round(cy / texel) * texel,
			radius,
		};
	});
}

/** Sun maps drawn over a path after its first frame, and on how many frames. */
function sunMaps(path: Camera[], sun: number[], before: boolean): { maps: number; frames: number } {
	const cadence = new CascadeCadence();
	let last: Float32Array = new Float32Array(CASCADE_BLOCK);
	let maps = 0;
	let frames = 0;
	path.forEach((camera, i) => {
		const fits: CascadeFit[] = [];
		const block = cascadeBlock(
			camera,
			ASPECT,
			sun,
			BOX,
			0.2,
			true,
			true,
			QUALITY,
			CASCADE_MAP,
			fits,
		);
		const step = cadence.next(block, before ? fitsBefore(camera, sun) : fits, last, sun, false);
		if (!step) return;
		last = step.block;
		const drawn = step.due.filter(Boolean).length;
		if (i > 0 && drawn > 0) {
			maps += drawn;
			frames++;
		}
	});
	return { maps, frames };
}

describe("the sun cascades over a motion", () => {
	it("keep canary.271's radius, so a map's texels are as wide", () => {
		const camera = orbitPath(50, -0.35)[0];
		const fits: CascadeFit[] = [];
		cascadeBlock(camera, ASPECT, SUNS.high, BOX, 0.2, true, true, QUALITY, CASCADE_MAP, fits);
		expect(fits.map((f) => f.radius)).toEqual(fitsBefore(camera, SUNS.high).map((f) => f.radius));
	});

	/**
	 * The counts, before (canary.271's fit) and now, at Level 21 on an iPad Pro
	 * 12.9's screen: a 98-frame orbit drag 50 and 120 studs out, and an
	 * 80-frame pinch in from 400 studs and out from 20, the sun high and low.
	 */
	const cases: [
		string,
		Camera[],
		keyof typeof SUNS,
		{ maps: number; frames: number },
		{ maps: number; frames: number },
	][] = [
		[
			"orbit 50 studs out, sun high",
			orbitPath(50, -0.35),
			"high",
			{ maps: 70, frames: 55 },
			{ maps: 19, frames: 19 },
		],
		[
			"orbit 50 studs out, sun low",
			orbitPath(50, -0.35),
			"low",
			{ maps: 57, frames: 46 },
			{ maps: 7, frames: 7 },
		],
		[
			"orbit 120 studs out, sun high",
			orbitPath(120, -0.35),
			"high",
			{ maps: 125, frames: 98 },
			{ maps: 41, frames: 39 },
		],
		[
			"pinch in from 400 studs, sun high",
			pinchPath(400, 0.985),
			"high",
			{ maps: 45, frames: 42 },
			{ maps: 8, frames: 8 },
		],
		[
			"pinch out from 20 studs, sun high",
			pinchPath(20, 1 / 0.985),
			"high",
			{ maps: 8, frames: 8 },
			{ maps: 1, frames: 1 },
		],
	];
	for (const [name, path, sun, before, now] of cases)
		it(`are drawn again less often: ${name}`, () => {
			expect(sunMaps(path, SUNS[sun], true)).toEqual(before);
			expect(sunMaps(path, SUNS[sun], false)).toEqual(now);
		});
});

describe("MotionBudget", () => {
	it("takes every job at rest, as before", () => {
		const b = new MotionBudget();
		b.begin(false);
		expect(b.take("near", 2.8, true)).toBe(true);
		expect(b.take("far", 0.6, true)).toBe(true);
		expect(b.take("probe", 0.6)).toBe(true);
		expect(b.last.on).toBe(false);
	});

	it("takes jobs in order up to the budget while moving, the first whatever it costs", () => {
		const b = new MotionBudget();
		b.begin(true);
		b.charge("sun", MOTION_COST.sunMap);
		expect(b.take("probe", MOTION_COST.probe)).toBe(true);
		expect(b.take("cells", MOTION_COST.coarse)).toBe(true);
		// 1.35 spent: the grid's 0.3 does not fit.
		expect(b.take("grid", MOTION_COST.grid)).toBe(false);
		expect(b.last.spent).toBeLessThanOrEqual(MOTION_BUDGET);
		b.begin(true);
		const step = nearStepCost(null, true, true);
		expect(step).toEqual({ cost: MOTION_COST.skyMap + MOTION_COST.openHalf, heavy: true });
		expect(b.take("near", step.cost, step.heavy)).toBe(true);
		expect(b.take("cells", MOTION_COST.coarse)).toBe(false);
	});

	it("never takes two heavy steps in a frame, nor on two moving frames running", () => {
		const b = new MotionBudget();
		b.begin(true);
		expect(b.take("near", MOTION_COST.skyMap, true)).toBe(true);
		expect(b.take("far", MOTION_COST.skyMap, true)).toBe(false);
		b.begin(true);
		expect(b.take("far", MOTION_COST.skyMap, true)).toBe(false);
		expect(b.take("cells", MOTION_COST.coarse)).toBe(true);
		b.begin(true);
		expect(b.take("far", MOTION_COST.skyMap, true)).toBe(true);
		// At rest between, the frame after a heavy one may take another.
		b.begin(false);
		b.begin(true);
		expect(b.take("near", MOTION_COST.skyMap, true)).toBe(true);
	});

	it("takes a job passed over MOTION_WAIT frames running whatever the budget", () => {
		const b = new MotionBudget();
		let waited = 0;
		for (;;) {
			b.begin(true);
			b.charge("sun", 1.4);
			if (b.take("grid", MOTION_COST.grid)) break;
			waited++;
		}
		expect(waited).toBe(MOTION_WAIT);
		expect(b.last.aged).toEqual(["grid"]);
	});

	it("prices the near refill's steps: a map and half its opening, the other half, the cells", () => {
		expect(nearStepCost({ step: 3, half: true, maps: true }, true, true)).toEqual({
			cost: MOTION_COST.openHalf,
			heavy: true,
		});
		expect(nearStepCost({ step: 3, half: false, maps: true }, true, false)).toEqual({
			cost: MOTION_COST.skyMap,
			heavy: true,
		});
		expect(nearStepCost({ step: SKY_VIEWS, half: false, maps: true }, true, true)).toEqual({
			cost: MOTION_COST.cells,
			heavy: false,
		});
		// Near sky maps off: the cells alone.
		expect(nearStepCost(null, false, true).heavy).toBe(false);
	});

	/**
	 * The frame loop's own asking, as WebGpuView.draw does it, over an orbit
	 * and pinches of 300 frames: the sun's maps from the real cadence, a near
	 * refill of 18 steps begun every 40 frames, eight far maps wanted from
	 * frame 100, and a face of the reflection cube, the coarse cells and a
	 * light grid cascade wanted on every frame.
	 */
	it("over a simulated orbit and pinch, no frame takes more than the budget or two heavy steps, and nothing waits long", () => {
		for (const path of [
			orbitPath(50, -0.35, 300),
			pinchPath(400, 0.985, 300),
			pinchPath(20, 1 / 0.985, 300),
		]) {
			const b = new MotionBudget();
			const cadence = new CascadeCadence();
			let last: Float32Array = new Float32Array(CASCADE_BLOCK);
			let near: { step: number; half: boolean; maps: boolean } | null = null;
			let far = 0;
			const waiting = new Map<MotionJob, number>();
			const ran = new Map<MotionJob, number>();
			let most = 0;
			path.forEach((camera, i) => {
				b.begin(i > 0);
				const fits: CascadeFit[] = [];
				const block = cascadeBlock(
					camera,
					ASPECT,
					SUNS.high,
					BOX,
					0.2,
					true,
					true,
					QUALITY,
					CASCADE_MAP,
					fits,
				);
				const sun = cadence.next(block, fits, last, SUNS.high, false);
				if (sun) last = sun.block;
				const maps = sun?.due.filter(Boolean).length ?? 0;
				if (maps > 0) b.charge("sun", maps * MOTION_COST.sunMap);
				if (i % 40 === 1 && !near) near = { step: 0, half: false, maps: true };
				if (i === 100) far = SKY_VIEWS;
				let nearStep = false;
				if (near) {
					const { cost, heavy } = nearStepCost(near, true, true);
					if (far > 0 && b.overdue("far")) b.pass("near");
					else if (b.take("near", cost, heavy)) {
						nearStep = true;
						// As nearFillStep: a map with its far half, the near half, then the cells in two.
						if (near.step < SKY_VIEWS && !near.half) near.half = true;
						else {
							near.half = false;
							near.step++;
						}
						if (near.step > SKY_VIEWS + 1) near = null;
					}
				}
				if (far > 0) {
					if (nearStep) b.pass("far");
					else if (b.take("far", MOTION_COST.skyMap, true)) far--;
				}
				b.take("probe", MOTION_COST.probe);
				b.take("cells", MOTION_COST.coarse);
				b.take("grid", MOTION_COST.grid);
				const f = b.last;
				expect(f.on).toBe(i > 0);
				expect(f.heavy).toBeLessThanOrEqual(1);
				// Over the budget only alone (a heavy step, or the sun's maps), or for a job that waited its limit.
				if (f.on && f.spent > MOTION_BUDGET + 1e-9)
					expect([i, f.jobs.length === 1 || f.aged.length > 0]).toEqual([i, true]);
				for (const job of [...waiting.keys()]) if (!f.waited.includes(job)) waiting.delete(job);
				for (const job of f.waited) {
					const n = (waiting.get(job) ?? 0) + 1;
					waiting.set(job, n);
					most = Math.max(most, n);
				}
				for (const job of f.jobs) ran.set(job, (ran.get(job) ?? 0) + 1);
			});
			expect(most).toBeLessThanOrEqual(MOTION_WAIT);
			// Every job ran, the far maps' eight among them.
			for (const job of ["near", "far", "probe", "cells", "grid"] as const)
				expect(ran.get(job) ?? 0).toBeGreaterThan(0);
			expect(far).toBe(0);
		}
	});
});
