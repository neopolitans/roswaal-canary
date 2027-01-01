/**
 * The level Automatic settled on, kept in this browser for each project's
 * place: it opens there the next time, with no others to build shaders for.
 * A place not opened here before begins where this device last settled. It
 * had begun from what kind of device it is each time, at 10 on a tablet,
 * and an M2 iPad that holds 60 at the top climbed there again at every start
 * (May, 1 Jan 2027).
 */

export const LEVELS_KEY = "roswaal.autoLevels";
/** The most places kept for: the latest, the oldest given up. */
export const MOST_LEVELS = 24;
/** A level found too slow is tried again after this long: the device may have been hot, or busy. */
export const SLOW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

export interface KeptLevel {
	level: number;
	/** The lowest level that was too slow there, or null. */
	slow: number | null;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const local = (): Storage | undefined => {
	try {
		return typeof localStorage === "undefined" ? undefined : localStorage;
	} catch {
		return undefined;
	}
};

/** Whose level it is: a project's place as a renderer draws it, or, with no place, this device's last. */
export interface LevelOf {
	root: string;
	file: string;
	renderer: "webgpu" | "webgl2";
}
const keyOf = ({ root, file, renderer }: LevelOf) => JSON.stringify([renderer, root, file]);
const anyOf = ({ renderer }: LevelOf) => JSON.stringify([renderer]);

function read(storage: Storage | undefined): Record<string, unknown> {
	try {
		const raw: unknown = JSON.parse(storage?.getItem(LEVELS_KEY) ?? "{}");
		return raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
	} catch {
		return {};
	}
}
const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;

/** The level kept for that place, or the device's last where there is none; null for neither. */
export function keptLevel(
	of: LevelOf,
	now = Date.now(),
	storage: Storage | undefined = local(),
): KeptLevel | null {
	const all = read(storage);
	const own = all[keyOf(of)] as { level?: unknown; slow?: unknown; at?: unknown } | undefined;
	if (whole(own?.level)) {
		const fresh = typeof own.at === "number" && now - own.at < SLOW_FOR_MS;
		return { level: own.level, slow: fresh && whole(own.slow) ? own.slow : null };
	}
	// What another place could not hold says nothing of this one.
	const last = all[anyOf(of)];
	return whole(last) ? { level: last, slow: null } : null;
}

/** Keeps `kept` for that place, as the latest, and its level as the device's last. */
export function keepLevel(
	of: LevelOf,
	kept: KeptLevel,
	now = Date.now(),
	storage: Storage | undefined = local(),
): void {
	const { [keyOf(of)]: _, ...rest } = read(storage);
	const lasts = Object.entries(rest).filter(([, value]) => typeof value === "number");
	const places = Object.entries(rest).filter(([, value]) => typeof value !== "number");
	try {
		storage?.setItem(
			LEVELS_KEY,
			JSON.stringify({
				...Object.fromEntries(lasts),
				[anyOf(of)]: kept.level,
				...Object.fromEntries(places.slice(-(MOST_LEVELS - 1))),
				[keyOf(of)]: { ...kept, at: now },
			}),
		);
	} catch {
		// No room, or no storage: it begins from the device the next time.
	}
}
