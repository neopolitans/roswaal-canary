/**
 * Two ways to draw the same picture, measured in use and the faster kept,
 * where which is faster depends on the GPU and the place:
 *
 * - The depth path (DepthChoice): full, the parts' depth first and each
 *   pixel shaded once; or lean, shaded and depth-tested in one draw. On an
 *   iPad Mini (A15) lean measured slower in one place (22 Nov 2026) and
 *   2.7 ms faster in another (24 Nov).
 * - Light objects' resolution (LampChoice): full, worked out at every
 *   pixel; or half, in a pass of its own at half the pixels. On the same
 *   iPad at Native, half saved 4.6 ms with 100 lights in one area and cost
 *   0.3 to 0.6 ms with 20 or fewer (25 Nov): its pass draws every part
 *   again, which pays only where the lights are many.
 *
 * Moving frames alternate the two, one frame each, so the camera's motion
 * falls on both alike; once each has CHOICE_SAMPLES frames, the second is
 * kept only where its average is clearly under the first's.
 */

/** Frames of each way timed before one is kept. */
export const CHOICE_SAMPLES = 20;
/**
 * The second way is kept only when its average is this much under the
 * first's, ms, and this share of it: a frame is timed from its start to the
 * GPU being done, page work and all, so a GPU saving is a smaller share of
 * it. Medians compared with a 5% margin kept full on the author's A12X with
 * the camera still, where lean saved 0.9 ms of the GPU's 16 (2 Dec 2026):
 * 4% of a 22 ms frame, and Safari's clock reads whole ms, so medians tie.
 */
const SECOND_WINS_MS = 0.5;
const SECOND_WINS_SHARE = 0.02;

/** The mean of the fastest 90%: Safari's whole-ms clock averaged out, a stall left out. */
const average = (xs: number[]) => {
	const s = [...xs].sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(xs.length * 0.9)));
	return s.reduce((a, b) => a + b, 0) / s.length;
};

/** Two ways measured against each other; the first kept unless the second is clearly faster. */
export class PassChoice<P extends string> {
	/** The way kept, once measured; null while measuring. */
	chosen: P | null = null;
	private times = new Map<P, number[]>();
	private turn = 0;

	constructor(readonly ways: readonly [P, P]) {
		this.reset();
	}

	/** The way the next moving frame draws with while measuring. */
	next(): P {
		return this.ways[this.turn++ % 2];
	}

	/** A frame's time, from its start to the GPU being done with it, drawn `way`. */
	record(way: P, ms: number): void {
		if (this.chosen) return;
		const list = this.times.get(way);
		if (!list) return;
		list.push(ms);
		const [first, second] = this.ways.map((w) => this.times.get(w) ?? []);
		if (first.length < CHOICE_SAMPLES || second.length < CHOICE_SAMPLES) return;
		const [a, b] = [average(first), average(second)];
		this.chosen =
			a - b >= Math.max(SECOND_WINS_MS, a * SECOND_WINS_SHARE) ? this.ways[1] : this.ways[0];
	}

	/** What was measured, for a report: each way's average, ms (see `average`). */
	averages(): Record<P, number> | null {
		const lists = this.ways.map((w) => this.times.get(w) ?? []);
		if (lists.some((l) => l.length === 0)) return null;
		return Object.fromEntries(this.ways.map((w, i) => [w, average(lists[i])])) as Record<P, number>;
	}

	/** Measured again: another place, size, view or setting. */
	reset(): void {
		this.chosen = null;
		this.times = new Map(this.ways.map((w) => [w, []]));
		this.turn = 0;
	}
}

export type DepthPath = "full" | "lean";

/** Automatic's depth path. */
export class DepthChoice extends PassChoice<DepthPath> {
	constructor() {
		super(["full", "lean"]);
	}

	/** A path measured before, on this device: kept, nothing measured. */
	keep(path: DepthPath): void {
		this.chosen = path;
	}
}

/**
 * Where each device's measured depth path is kept, in this browser: by its
 * renderer and GPU, with the version of Roswaal that measured it. Measured
 * once a version, rather than again for every place, size, profile and
 * benchmark station, which alternated the two paths on moving frames for
 * most of a benchmark and never finished (1.1.0-canary.120); and again after
 * an update, since a version's renderer can change which is faster (an
 * A12X kept full from an older build while lean measured faster on
 * 1.1.0-canary.308). A path kept without a version, as before then, is
 * measured again.
 */
const DEPTH_KEPT = "roswaal.depthPaths";

type Store = Pick<Storage, "getItem" | "setItem">;
const store = (): Store | null => {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
};

/** The depth path this version measured on this device before, if any. */
export function keptDepth(
	device: string,
	storage: Store | null = store(),
	version = "",
): DepthPath | null {
	try {
		const kept = JSON.parse(storage?.getItem(DEPTH_KEPT) ?? "{}")[device];
		if (!kept || typeof kept !== "object" || kept.version !== version) return null;
		return kept.path === "full" || kept.path === "lean" ? kept.path : null;
	} catch {
		return null;
	}
}

/** A depth path measured on this device by this version, kept for next time. */
export function keepDepth(
	device: string,
	path: DepthPath,
	storage: Store | null = store(),
	version = "",
): void {
	try {
		const all = JSON.parse(storage?.getItem(DEPTH_KEPT) ?? "{}");
		storage?.setItem(DEPTH_KEPT, JSON.stringify({ ...all, [device]: { path, version } }));
	} catch {
		// Not kept: measured again next time.
	}
}

/** Light objects' resolution as the view draws it, and as Settings sets it. */
export type LampMode = "full" | "half" | "quarter";

/**
 * The Light objects resolution setting. It was measured as well, Automatic,
 * until 1.1.0-canary.120: that alternated full and half on moving frames,
 * afresh for every place, size and benchmark station, and cost more than it
 * saved. Dynamic optimization lowers it while frames do not fit.
 */
export type LampResolution = LampMode;

/**
 * The way the view draws light objects: half where the Rendering panel's
 * Full-resolution light is off or Dynamic optimization took it, otherwise
 * the setting. A setting saved as Automatic reads as full.
 */
export function lampMode(setting: string | undefined, fullResSwitch: boolean): LampMode {
	const set: LampMode = setting === "half" || setting === "quarter" ? setting : "full";
	if (!fullResSwitch) return set === "quarter" ? "quarter" : "half";
	return set;
}
