/**
 * Sun cascades drawn again only once their slice of the view leaves their
 * map: each map is CASCADE_SLACK wider than its slice, and a map still
 * holding its slice is read with the matrix it was drawn with.
 */

import { describe, expect, it } from "vitest";

import {
	CASCADE_BLOCK,
	CASCADE_MAP,
	CASCADE_SLACK,
	CascadeCadence,
	type CascadeFit,
	cascadeBlock,
	cascadeCentre,
	cascadeCovers,
	FOV,
	FULL_QUALITY,
	SOFT_AT,
	SOFT_MAP,
	SOFT_REACH,
	SOFT_WIDTH,
	SUN_CASCADES,
} from "../src/extensions/placeEditor/app/viewport/view.js";

const n = SUN_CASCADES.length;
const SUN = [0.3, 0.9, 0.2];
const BOX = { min: [-2000, -10, -2000], max: [2000, 400, 2000] };

/** A camera at `x` along X, looking down +Z and a little down. */
function at(x: number, z = 0) {
	return { eye: [x, 20, z], at: [x, 10, z + 40] } as never;
}

/** The block and fits for a camera. */
function view(camera: never): { block: Float32Array; fits: CascadeFit[] } {
	const fits: CascadeFit[] = [];
	const block = cascadeBlock(camera, 1.5, SUN, BOX, 0.2, true, true, undefined, undefined, fits);
	return { block, fits };
}

/**
 * Each cascade's radius as canary.271 had it: the sphere round the slice's
 * middle, CASCADE_SLACK wider. The map is now centred elsewhere along the
 * view (cascadeCentre), its radius, and so its texels, kept to the stud.
 */
function radiusAtMiddle(aspect: number, fars: readonly number[]): number[] {
	const tan = Math.tan(FOV / 2);
	let near = 0;
	return fars.map((far) => {
		const mid = (near + far) / 2;
		const corner = (d: number) => Math.hypot(d * tan * aspect, d * tan, d - mid);
		const need = Math.max(corner(near), corner(far)) + 1;
		near = far;
		return need * (1 + CASCADE_SLACK);
	});
}

/** The first camera step along X that makes cascade 0's map due, the far ones' not. */
function stepOut(
	cadence: CascadeCadence,
	last: Float32Array,
	make: (x: number) => ReturnType<typeof view>,
) {
	for (let x = 0.5; x < 500; x += 0.5) {
		const moved = make(x);
		const probe = new CascadeCadence();
		// Asked of a copy, so the cadence under test sees only the step chosen.
		Object.assign(probe, structuredClone(cadence));
		const next = probe.next(moved.block, moved.fits, last, SUN, false);
		if (next?.due[0]) return { x, moved };
	}
	throw new Error("cascade 0 never left its map");
}

describe("the sun cascades' maps", () => {
	it("are drawn CASCADE_SLACK wider than the slice about its middle, the texels as wide as ever", () => {
		const { fits, block } = view(at(0));
		expect(fits).toHaveLength(n);
		const radii = radiusAtMiddle(1.5, SUN_CASCADES);
		fits.forEach((f, k) => {
			expect(f.radius).toBe(radii[k]);
			expect(block[n * 16 + 4 + k]).toBeCloseTo((2 * radii[k]) / CASCADE_MAP, 6);
			// Centred nearer the point orbited, the slice's sphere is no wider.
			expect(f.need).toBeLessThanOrEqual(f.radius / (1 + CASCADE_SLACK) + 1e-9);
			expect(cascadeCovers(f, f)).toBe(true);
		});
	});

	it("are centred on the point orbited where the slice's sphere allows", () => {
		const spread = Math.tan(FOV / 2) * Math.hypot(1.5, 1);
		// Orbiting 30 studs out, the nearest slice (0 to 64) is centred on the point itself.
		expect(cascadeCentre(0, 64, spread, 30)).toBe(32);
		expect(cascadeCentre(0, 64, spread, 50)).toBe(50);
		// Never nearer the eye than the slice's middle, nor past where its sphere grows.
		expect(cascadeCentre(64, 256, spread, 10)).toBe(160);
		const top = cascadeCentre(64, 256, spread, 1e6);
		expect(top).toBeGreaterThan(160);
		expect(top).toBeLessThanOrEqual(2 * 256 - 160);
	});

	it("hold the slice by its corners where its sphere has left the map's circle", () => {
		const first = view(at(0)).fits[2];
		// The first step the sphere's slack does not take, which the corners still sit inside.
		let step = 1;
		const sphereHolds = (f: CascadeFit) =>
			Math.hypot(f.x - first.sx, f.y - first.sy) + f.need <= first.radius;
		while (sphereHolds(view(at(step)).fits[2])) step++;
		const moved = view(at(step)).fits[2];
		expect(cascadeCovers(first, moved)).toBe(true);
		// Without its corners, the sphere's test alone.
		expect(cascadeCovers(first, { ...moved, hull: undefined })).toBe(false);
		// A corner past the edge, short of what a lookup reads round it: drawn again.
		const hull = [...(moved.hull as number[])];
		hull[0] = first.sx + (moved.edge as number) + 0.01;
		expect(cascadeCovers(first, { ...moved, hull })).toBe(false);
	});

	it("are all drawn first, then not again while the slices stay inside them", () => {
		const cadence = new CascadeCadence();
		const first = view(at(0));
		const step = cadence.next(first.block, first.fits, new Float32Array(CASCADE_BLOCK), SUN, false);
		expect(step?.due).toEqual([true, true, true]);
		// A small step: every slice still fits, so nothing is drawn.
		const small = view(at(0.2));
		expect(cadence.next(small.block, small.fits, step!.block, SUN, false)).toBeNull();
	});

	it("draws the near one again once its slice leaves its map, the far ones kept as drawn", () => {
		const cadence = new CascadeCadence();
		const first = view(at(0));
		const last = cadence.next(
			first.block,
			first.fits,
			new Float32Array(CASCADE_BLOCK),
			SUN,
			false,
		)!.block;
		// Just past what the near map holds, well within the far ones'.
		const { x, moved } = stepOut(cadence, last, (x) => view(at(x)));
		expect(x).toBeLessThan(first.fits[n - 1].radius - first.fits[n - 1].need);
		const next = cadence.next(moved.block, moved.fits, last, SUN, false)!;
		expect(next.due[0]).toBe(true);
		expect(next.due[n - 1]).toBe(false);
		// The far one read with the matrix its map was drawn with.
		const k = n - 1;
		expect([...next.block.subarray(k * 16, k * 16 + 16)]).toEqual([
			...last.subarray(k * 16, k * 16 + 16),
		]);
		expect([...next.block.subarray(0, 16)]).toEqual([...moved.block.subarray(0, 16)]);
	});

	it("draws them all when the parts move or the sun turns", () => {
		const cadence = new CascadeCadence();
		const first = view(at(0));
		const last = cadence.next(
			first.block,
			first.fits,
			new Float32Array(CASCADE_BLOCK),
			SUN,
			false,
		)!.block;
		expect(cadence.next(first.block, first.fits, last, SUN, true)!.due).toEqual([true, true, true]);
		expect(cadence.next(first.block, first.fits, last, [0, 1, 0], false)!.due).toEqual([
			true,
			true,
			true,
		]);
	});

	it("passes the block on once when there are no maps", () => {
		const cadence = new CascadeCadence();
		const off = cascadeBlock(at(0), 1.5, SUN, BOX, 0.2, false, true);
		expect(cadence.next(off, [], new Float32Array(CASCADE_BLOCK), SUN, false)).not.toBeNull();
		expect(cadence.next(off, [], off, SUN, false)).toBeNull();
	});
});

describe("the soft cascade past the sharp ones", () => {
	const quality = { ...FULL_QUALITY, reach: 90, softReach: SOFT_REACH };
	const soft = (camera: never) => {
		const fits: CascadeFit[] = [];
		const block = cascadeBlock(camera, 1.5, SUN, BOX, 0.2, true, true, quality, 2048, fits);
		return { block, fits };
	};

	it("reaches SOFT_REACH from a corner of its layer, blurred SOFT_WIDTH studs", () => {
		const { block, fits } = soft(at(0));
		expect(fits).toHaveLength(n + 1);
		const [far, texel, width, share] = block.subarray(SOFT_AT + 16, SOFT_AT + 20);
		expect(far).toBe(SOFT_REACH);
		expect(width).toBe(SOFT_WIDTH);
		expect(share).toBeCloseTo(SOFT_MAP / 2048);
		expect(texel).toBeCloseTo((2 * fits[n].radius) / SOFT_MAP, 4);
		// The sharp cascades end where it starts.
		expect(block[n * 16 + n - 1]).toBe(90);
	});

	it("is left out where the level has none", () => {
		const block = cascadeBlock(at(0), 1.5, SUN, BOX, 0.2, true, true, {
			...quality,
			softReach: null,
		});
		expect([...block.subarray(SOFT_AT, SOFT_AT + 20)].every((v) => v === 0)).toBe(true);
	});

	it("is drawn with the others first, then kept as drawn while its slice stays inside", () => {
		const cadence = new CascadeCadence();
		const first = soft(at(0));
		const step = cadence.next(
			first.block,
			first.fits,
			new Float32Array(CASCADE_BLOCK),
			SUN,
			false,
		)!;
		expect(step.due).toEqual([true, true, true, true]);
		// Just past what the near map holds, well within the soft one's.
		const { moved } = stepOut(cadence, step.block, (x) => soft(at(x)));
		const next = cadence.next(moved.block, moved.fits, step.block, SUN, false)!;
		expect(next.due[0]).toBe(true);
		expect(next.due[n]).toBe(false);
		expect([...next.block.subarray(SOFT_AT, SOFT_AT + 18)]).toEqual([
			...step.block.subarray(SOFT_AT, SOFT_AT + 18),
		]);
	});
});

describe("the maps drawn in one frame, where the GPU shares little memory", () => {
	it("are at most CascadeCadence.perFrame while only the camera moves, the rest in later frames", () => {
		const was = CascadeCadence.perFrame;
		try {
			CascadeCadence.perFrame = 1;
			const cadence = new CascadeCadence();
			const first = view(at(0));
			// The first frame draws every map: nothing was drawn to read.
			const start = cadence.next(
				first.block,
				first.fits,
				new Float32Array(CASCADE_BLOCK),
				SUN,
				false,
			);
			expect(start?.due.filter(Boolean).length).toBe(first.fits.length);
			// A long move leaves every map's slice; one a frame is drawn, nearest first.
			let last = start?.block ?? first.block;
			const far = view(at(3000, 3000));
			const drawn: number[] = [];
			for (let frame = 0; frame < first.fits.length + 1; frame++) {
				const step = cadence.next(far.block, far.fits, last, SUN, false);
				if (!step) break;
				expect(step.due.filter(Boolean).length).toBe(1);
				drawn.push(step.due.indexOf(true));
				last = step.block;
			}
			expect(drawn).toEqual([...drawn].sort((a, b) => a - b));
			expect(new Set(drawn).size).toBe(drawn.length);
			// Parts moving draws them all at once, whatever the limit.
			const all = cadence.next(far.block, far.fits, last, SUN, true);
			expect(all?.due.every(Boolean)).toBe(true);
		} finally {
			CascadeCadence.perFrame = was;
		}
	});
});
