/**
 * Camera drags resampled to the frame (resample.ts): a finger moving evenly
 * turns the camera evenly though its pointermoves come one, then three, to a
 * frame, as the A12X iPad Pro's 120 Hz touch does against 60 Hz frames; a
 * pinch reads both fingers at once; and a gesture moves the camera as far in
 * all as the pointermoves did when each moved it itself.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	DragResampler,
	MOST_ADDED_MS,
} from "../src/extensions/placeEditor/app/viewport/resample.js";

/** 120 Hz touch: a sample every 8.33 ms. */
const TOUCH = 1000 / 120;
/** 60 Hz frames. */
const FRAME = 1000 / 60;
/** Samples per frame as the iPad delivered them: one, then three. */
const UNEVEN = [1, 3];

describe("the resampler", () => {
	it("reads between the samples either side of the frame's sample time", () => {
		const r = new DragResampler();
		r.down(1, "touch", 0, 0, 0);
		r.move(1, [
			{ t: 10, x: 10, y: 0 },
			{ t: 20, x: 30, y: 0 },
		]);
		// The first frame's delay is its own: the newest sample, 5 ms before it.
		const first = r.frame(25);
		expect(first?.[0].to).toEqual({ x: 30, y: 0 });
		r.move(1, [{ t: 30, x: 40, y: 0 }]);
		// The delays seen were 5 and 10: the longer, held within MOST_ADDED_MS of the shorter.
		expect(MOST_ADDED_MS).toBeGreaterThanOrEqual(5);
		const second = r.frame(40);
		// The delay moves a fifth of the way a frame, half a millisecond at least:
		// 6, so 34 is read, 4 ms past the newest, within half its gap (5 ms) and so guessed.
		expect(second?.[0].from).toEqual({ x: 30, y: 0 });
		expect(second?.[0].to.x).toBeCloseTo(44, 9);
	});

	it("takes no delay from the press, whose first frame waits on the hold", () => {
		const r = new DragResampler();
		r.down(1, "touch", 0, 0, 0);
		// Two frames go by before the first that draws, and nothing has moved.
		expect(r.frame(40)).toBeNull();
		// Then a sample a frame, each 3 ms before it: each frame reads its newest,
		// not one from 40 ms before.
		for (let i = 1; i <= 10; i++) {
			r.move(1, [{ t: 40 + i * 8, x: i, y: 0 }]);
			expect(r.frame(43 + i * 8)?.[0].to.x).toBeCloseTo(i, 9);
		}
	});

	it("guesses past the newest sample by at most half the gap to the one before", () => {
		const r = new DragResampler();
		r.down(1, "touch", 0, 0, 0);
		r.move(1, [{ t: 8, x: 8, y: 0 }]);
		r.frame(8);
		// Nothing new for a long frame: the guess stops 4 ms past the newest.
		expect(r.frame(40)?.[0].to.x).toBeCloseTo(12, 9);
		expect(r.frame(60)).toBeNull();
		expect(r.behind()).toBe(false);
	});

	it("never reads an earlier time than it has, so the camera never steps back", () => {
		const r = new DragResampler();
		r.down(1, "touch", 0, 0, 0);
		const xs: number[] = [];
		for (let i = 1; i <= 40; i++) {
			r.move(1, [{ t: i * 5, x: i * 5, y: 0 }]);
			// A delay that grows from frame to frame, as a late batch would.
			const steps = r.frame(i * 5 + (i % 7));
			if (steps) xs.push(steps[0].to.x);
		}
		for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1]);
	});

	it("adds up to the newest sample less the press, the rest given by flush", () => {
		const r = new DragResampler();
		r.down(1, "mouse", 0, 100, 50);
		let x = 0;
		let y = 0;
		for (let k = 1; k <= 20; k++) {
			r.move(1, [{ t: k * 7, x: 100 + k * k, y: 50 - k }]);
			for (const s of r.frame(k * 7 + 3) ?? []) {
				x += s.to.x - s.from.x;
				y += s.to.y - s.from.y;
			}
		}
		expect(r.behind()).toBe(true);
		for (const s of r.flush() ?? []) {
			x += s.to.x - s.from.x;
			y += s.to.y - s.from.y;
		}
		expect(x).toBeCloseTo(400, 9);
		expect(y).toBeCloseTo(-20, 9);
		expect(r.flush()).toBeNull();
		r.up(1);
		expect(r.behind()).toBe(false);
	});

	it("keeps a sample at the same time as the newest as the newest's place", () => {
		const r = new DragResampler();
		r.down(1, "touch", 0, 0, 0);
		r.move(1, [
			{ t: 10, x: 5, y: 0 },
			{ t: 10, x: 7, y: 0 },
			{ t: 9, x: 8, y: 0 },
		]);
		expect(r.flush()?.[0].to).toEqual({ x: 8, y: 0 });
	});
});

/** A canvas that keeps its listeners, for the controller's own pointer handlers. */
function fakeCanvas() {
	const handlers: Record<string, ((e: unknown) => void)[]> = {};
	const el = {
		width: 1600,
		height: 1200,
		offsetLeft: 0,
		offsetTop: 0,
		parentElement: null,
		addEventListener: (type: string, fn: (e: unknown) => void) => {
			handlers[type] ??= [];
			handlers[type].push(fn);
		},
		setPointerCapture: () => undefined,
		getBoundingClientRect: () => ({
			left: 0,
			top: 0,
			right: 800,
			bottom: 600,
			width: 800,
			height: 600,
		}),
	};
	const fire = (type: string, e: Record<string, unknown>) => {
		for (const h of handlers[type] ?? []) h(e);
	};
	return { el, fire };
}

function fakeView() {
	return new Proxy({ backend: "WebGL2" } as Record<string, unknown>, {
		get(target, key) {
			if (typeof key !== "string") return undefined;
			if (key in target) return target[key];
			if (key === "stats")
				return () => ({ draws: 0, instances: 0, triangles: 0, beams: 0, particles: 0, cpu: 0 });
			return () => undefined;
		},
	});
}

type Cam = { target: number[]; yaw: number; pitch: number; dist: number };

/** A controller with its pointer handlers on a fake canvas, its frames run by hand. */
function driven() {
	vi.stubGlobal("devicePixelRatio", 2);
	const queued: ((now: number) => void)[] = [];
	vi.stubGlobal("requestAnimationFrame", (run: (now: number) => void) => queued.push(run));
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
		createElement: () => ({ style: {}, remove: () => undefined }),
	});
	const c = new ViewportController(() => undefined);
	const inside = c as unknown as {
		view: unknown;
		cam: Cam;
		attach(el: unknown): void;
		pan(dx: number, dy: number): void;
		orbit(dx: number, dy: number): void;
		cameraStep: ((now: number) => boolean) | null;
	};
	inside.view = fakeView();
	inside.cam = { target: [0, 0, 0], yaw: 0.8, pitch: 0.2, dist: 60 };
	const { el, fire } = fakeCanvas();
	inside.attach(el);
	const pointer = (
		id: number,
		t: number,
		x: number,
		y: number,
		more: Record<string, unknown> = {},
	) => ({
		pointerId: id,
		pointerType: "touch",
		button: 0,
		shiftKey: false,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		timeStamp: t,
		clientX: x,
		clientY: y,
		...more,
	});
	/** The frame at `now`: every callback asked for, as the display would run them. */
	const frame = (now: number) => {
		for (const run of queued.splice(0)) run(now);
	};
	return { inside, fire, pointer, frame };
}

/** A copy of the camera, so its steps can be compared. */
const copy = (cam: Cam): Cam => ({ ...cam, target: [...cam.target] });

/**
 * The pointermoves as they moved the camera before resampling, each by
 * itself: a pinch's distance by the change of the spread, and a pan of half
 * the finger's move. Run on its own controller, as the reference.
 */
function today(
	inside: { cam: Cam; pan(dx: number, dy: number): void; orbit(dx: number, dy: number): void },
	down: Map<number, { x: number; y: number }>,
	moves: { id: number; x: number; y: number }[],
) {
	const pointers = new Map(down);
	const spread = () => {
		const [a, b] = [...pointers.values()];
		return Math.hypot(a.x - b.x, a.y - b.y);
	};
	let pinch = pointers.size === 2 ? spread() : 0;
	for (const m of moves) {
		const last = pointers.get(m.id);
		if (!last) continue;
		const dx = m.x - last.x;
		const dy = m.y - last.y;
		pointers.set(m.id, { x: m.x, y: m.y });
		if (pointers.size === 2) {
			const d = spread();
			if (pinch > 0) inside.cam.dist = Math.max(2, inside.cam.dist * (pinch / d));
			pinch = d;
			inside.pan(dx / 2, dy / 2);
		} else inside.orbit(dx, dy);
	}
}

describe("a camera drag in the view", () => {
	afterEach(() => vi.unstubAllGlobals());

	/** Frame k's time: after the samples it receives, as a display frame comes after its input. */
	const frameAt = (k: number) => k * FRAME + 12;

	it("turns the camera in even steps though the moves come one, then three, to a frame", () => {
		const { inside, fire, pointer, frame } = driven();
		const speed = 6; // px a sample: 720 px a second, a fast orbit
		fire("pointerdown", pointer(1, -TOUCH, 100 - speed, 300));
		let sample = 0;
		const yaws: number[] = [inside.cam.yaw];
		const counts: number[] = [];
		for (let k = 0; k < 40; k++) {
			const n = UNEVEN[k % 2];
			counts.push(n);
			for (let i = 0; i < n; i++, sample++)
				fire("pointermove", pointer(1, sample * TOUCH, 100 + sample * speed, 300));
			frame(frameAt(k));
			yaws.push(inside.cam.yaw);
		}
		const steps = yaws.slice(1).map((y, i) => yaws[i] - y);
		// Past the first frames, which find the delay: every step the same, where
		// each frame's pointermoves alone stepped by one sample, then three.
		const settled = steps.slice(4);
		const mean = settled.reduce((a, b) => a + b, 0) / settled.length;
		for (const s of settled) expect(Math.abs(s - mean) / mean).toBeLessThan(0.01);
		const before = counts.slice(4).map((n) => n * speed * 0.008);
		expect(Math.max(...before) / Math.min(...before)).toBeCloseTo(3, 12);
		// And the total is the pointermoves' own once the finger lifts.
		fire("pointerup", pointer(1, sample * TOUCH, 100 + (sample - 1) * speed, 300));
		expect(0.8 - inside.cam.yaw).toBeCloseTo(sample * speed * 0.008, 9);
	});

	it("reads the coalesced samples' times where the browser gives them", () => {
		const { inside, fire, pointer, frame } = driven();
		fire("pointerdown", pointer(1, -TOUCH, 94, 300));
		let sample = 0;
		const yaws: number[] = [inside.cam.yaw];
		for (let k = 0; k < 30; k++) {
			const n = UNEVEN[k % 2];
			const coalesced = Array.from({ length: n }, (_, i) =>
				pointer(1, (sample + i) * TOUCH, 100 + (sample + i) * 6, 300),
			);
			sample += n;
			// One pointermove a frame, stamped when it was sent: only its
			// coalesced samples say when the finger was where.
			const last = coalesced[n - 1];
			fire("pointermove", { ...last, timeStamp: frameAt(k), getCoalescedEvents: () => coalesced });
			frame(frameAt(k));
			yaws.push(inside.cam.yaw);
		}
		const steps = yaws
			.slice(1)
			.map((y, i) => yaws[i] - y)
			.slice(4);
		const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
		for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.01);
	});

	it("pinches by both fingers at once: no wobble, and the distance and pan of the fingers", () => {
		const { inside, fire, pointer, frame } = driven();
		const down = new Map([
			[1, { x: 300, y: 300 }],
			[2, { x: 500, y: 300 }],
		]);
		fire("pointerdown", pointer(1, -2 * TOUCH, 300, 300));
		fire("pointerdown", pointer(2, -TOUCH, 500, 300));
		const moves: { id: number; x: number; y: number }[] = [];
		const dists: number[] = [inside.cam.dist];
		const targets: number[][] = [];
		let sample = 0;
		for (let k = 0; k < 40; k++) {
			for (let i = 0; i < UNEVEN[k % 2]; i++, sample++) {
				// Each touch frame moves both fingers apart, the pair drifting
				// right: finger A's pointermove, then finger B's.
				const s = sample + 1;
				const a = { id: 1, x: 300 - s * 3 + s, y: 300 + s };
				const b = { id: 2, x: 500 + s * 3 + s, y: 300 + s };
				for (const m of [a, b]) {
					moves.push(m);
					fire("pointermove", pointer(m.id, sample * TOUCH, m.x, m.y));
				}
			}
			frame(frameAt(k));
			dists.push(inside.cam.dist);
			targets.push([...inside.cam.target]);
		}
		// Spreading: once it is meant (`TwoFingers`), by the third frame, the camera
		// comes in every frame, never back out.
		for (let i = 1; i < dists.length; i++)
			expect(dists[i]).toBeLessThan(dists[i - 1] + (i < 3 ? 1e-9 : 0));
		fire("pointerup", pointer(1, sample * TOUCH, 0, 0));
		fire("pointerup", pointer(2, sample * TOUCH, 0, 0));
		// The spread the distance says (as the distance is inverse to it, from where
		// the fingers were lifted) grows by the same each frame once settled, as the
		// fingers do; the pointermoves alone grew it by one touch frame, then three.
		const spreads = dists.map((d) => ((200 + 6 * sample) * inside.cam.dist) / d);
		const steps = spreads
			.slice(1)
			.map((s, i) => s - spreads[i])
			.slice(4);
		const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
		expect(mean).toBeCloseTo(12, 9);
		for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.01);
		// And the pan, by the fingers' middle, goes one way only.
		const xs = targets.map((t) => Math.hypot(...t));
		const pans = xs
			.slice(1)
			.map((x, i) => x - xs[i])
			.slice(4);
		for (const p of pans) expect(p).toBeGreaterThan(0);
		// The reference's own controller, made after: it takes over the stubbed frames.
		const ref = driven().inside;
		today(ref, down, moves);
		// The distance is the spreads' ratio either way, but for what went by
		// before it was a pinch: 200 to 680, and a little less than all of it.
		const kept = inside.cam.dist / ref.cam.dist;
		expect(kept).toBeGreaterThan(1);
		expect(kept).toBeLessThan(1.1);
		// The pan, a finger's half-move at a time before, was scaled by the
		// distance as each finger left it; now by the frame's, which is so much more.
		const moved = (cam: Cam) => Math.hypot(...cam.target);
		expect(moved(inside.cam) / moved(ref.cam) / kept).toBeCloseTo(1, 1);
		for (let a = 0; a < 3; a++)
			expect(inside.cam.target[a] / kept).toBeCloseTo(ref.cam.target[a], 0);
	});

	it("pinches in place without panning, where each finger alone panned to and fro", () => {
		const { inside, fire, pointer, frame } = driven();
		fire("pointerdown", pointer(1, -2 * TOUCH, 300, 300));
		fire("pointerdown", pointer(2, -TOUCH, 500, 300));
		const moves: { id: number; x: number; y: number }[] = [];
		let sample = 0;
		for (let k = 0; k < 20; k++) {
			for (let i = 0; i < UNEVEN[k % 2]; i++, sample++) {
				const s = sample + 1;
				for (const m of [
					{ id: 1, x: 300 + s * 1.5, y: 300 },
					{ id: 2, x: 500 - s * 1.5, y: 300 },
				]) {
					moves.push(m);
					fire("pointermove", pointer(m.id, sample * TOUCH, m.x, m.y));
				}
			}
			frame(frameAt(k));
			expect(inside.cam.target).toEqual([0, 0, 0]);
		}
		fire("pointerup", pointer(1, sample * TOUCH, 0, 0));
		fire("pointerup", pointer(2, sample * TOUCH, 0, 0));
		expect(inside.cam.target).toEqual([0, 0, 0]);
		const ref = driven().inside;
		today(
			ref,
			new Map([
				[1, { x: 300, y: 300 }],
				[2, { x: 500, y: 300 }],
			]),
			moves,
		);
		// All of it but what went by before it was a pinch.
		const kept = inside.cam.dist / ref.cam.dist;
		expect(kept).toBeLessThan(1);
		expect(kept).toBeGreaterThan(0.9);
		// Before, each finger's half-pan at a distance its own zoom had just
		// changed left the camera drifting.
		expect(Math.hypot(...ref.cam.target)).toBeGreaterThan(0);
	});

	it("begins another pinch, which goes through a wall, only once the fingers were lifted", () => {
		const { inside, fire, pointer, frame } = driven();
		const begun: boolean[] = [];
		Object.assign(inside, {
			zoomBy: (_factor: number, _by: string, begins: boolean) => begun.push(begins),
		});
		let now = 1000;
		const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
		let half = 50;
		const press = () => {
			half = 50;
			fire("pointerdown", pointer(1, now, 300 - half, 300));
			fire("pointerdown", pointer(2, now, 300 + half, 300));
		};
		const part = () => {
			for (let k = 0; k < 12; k++) {
				now += 16;
				half += 4;
				fire("pointermove", pointer(1, now, 300 - half, 300));
				fire("pointermove", pointer(2, now, 300 + half, 300));
				frame(now + 12);
			}
		};
		const pinches = () => begun.filter(Boolean).length;
		press();
		part();
		expect(pinches()).toBe(1);
		// Held still at the wall, and on: the same pinch.
		now += 600;
		const before = begun.length;
		part();
		expect(begun.length).toBeGreaterThan(before);
		expect(pinches()).toBe(1);
		for (const id of [1, 2]) fire("pointerup", pointer(id, now, 0, 0));
		now += 300;
		press();
		part();
		expect(pinches()).toBe(2);
		clock.mockRestore();
	});

	it("finishes an orbit as an orbit when a second finger turns it into a pinch", () => {
		const { inside, fire, pointer, frame } = driven();
		fire("pointerdown", pointer(1, 0, 100, 300));
		fire("pointermove", pointer(1, 8, 120, 300));
		frame(9);
		fire("pointermove", pointer(1, 16, 150, 300));
		// Pressed before a frame took the last move: it still orbits.
		fire("pointerdown", pointer(2, 17, 400, 300));
		expect(0.8 - inside.cam.yaw).toBeCloseTo(50 * 0.008, 12);
		const dist = inside.cam.dist;
		fire("pointermove", pointer(2, 24, 550, 300));
		fire("pointerup", pointer(2, 30, 550, 300));
		// The spread went from 250 to 400.
		expect(inside.cam.dist).toBeCloseTo(dist * (250 / 400), 9);
		expect(0.8 - inside.cam.yaw).toBeCloseTo(50 * 0.008, 12);
	});

	it("leaves a mouse's box drag to itself: no camera move, and no frames asked", () => {
		const { inside, fire, pointer } = driven();
		const before = copy(inside.cam);
		fire("pointerdown", pointer(1, 0, 100, 100, { pointerType: "mouse" }));
		for (let i = 1; i <= 5; i++)
			fire("pointermove", pointer(1, i * 8, 100 + i * 20, 100 + i * 10, { pointerType: "mouse" }));
		expect(inside.cameraStep?.(50)).toBe(false);
		fire("pointerup", pointer(1, 48, 200, 150, { pointerType: "mouse" }));
		expect(inside.cam).toEqual(before);
	});
});
