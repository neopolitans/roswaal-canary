/**
 * How far a handle has gone while it is dragged, shown by the pointer: "+12 X"
 * studs for Move and Edit Pivot's arrows, "+45° Z" for a ring, "+2 X" studs
 * of size for Scale on a part, "×1.50" for a model or several things scaled
 * whole, with the Scale one Model comes to beside it. Signed along the axis
 * whose handle it is, in the snapped amount the drag makes, the axis letter
 * in the handle's colour. Above a finger,
 * which would hide it, and below and right of a mouse's pointer.
 *
 * Apart from the controller, so the words and where they go are tested
 * without a page.
 */

/** What a handle's drag has done so far. */
export type ReadoutAmount =
	/** Slid along an axis, in studs: Move, or Edit Pivot's arrows. */
	| { kind: "move"; axis: number; studs: number }
	/** Turned round an axis, in radians: a ring. */
	| { kind: "turn"; axis: number; radians: number }
	/** One side of a part made longer or shorter, in studs. */
	| { kind: "size"; axis: number; studs: number }
	/** A model, or several things, grown by a factor; for one Model, `was` is its Scale before. */
	| { kind: "factor"; factor: number; was?: number };

/** The readout's words: the amount, and the axis's letter apart, to be coloured as its handle. */
export interface ReadoutWords {
	amount: string;
	/** 0 X, 1 Y, 2 Z; null where it is not along one (a factor). */
	axis: number | null;
	/** For one Model scaled whole: the Scale it comes to. */
	scale?: string;
	/** What a screen reader says: the amount and the axis. */
	label: string;
}

const LETTERS = ["X", "Y", "Z"] as const;

/** The minus sign typeset, not a hyphen. */
const MINUS = "\u2212";

/** `v` to at most `places` decimals, trailing zeros off: 12, 4.5, 0.125. */
function trimmed(v: number, places: number): string {
	const text = v.toFixed(places);
	return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

/** `v` with its sign, + or −, and none at nought: "+12", "−4.5", "0". */
export function signed(v: number, places = 3): string {
	const text = trimmed(Math.abs(v), places);
	if (Number(text) === 0) return "0";
	return `${v < 0 ? MINUS : "+"}${text}`;
}

/** The readout for `what`. */
export function readoutWords(what: ReadoutAmount): ReadoutWords {
	if (what.kind === "factor") {
		const amount = `×${what.factor.toFixed(2)}`;
		if (what.was === undefined) return { amount, axis: null, label: `Scaled ${amount}` };
		const now = what.was * what.factor;
		const scale = `Scale ${now.toFixed(now < 0.1 ? 3 : 2)}`;
		return { amount, axis: null, scale, label: `Scaled ${amount}, ${scale}` };
	}
	const letter = LETTERS[what.axis] ?? "";
	if (what.kind === "turn") {
		const amount = `${signed((what.radians * 180) / Math.PI, 1)}°`;
		return { amount, axis: what.axis, label: `Turned ${amount} round ${letter}` };
	}
	const amount = signed(what.studs);
	const verb = what.kind === "size" ? "Resized" : "Moved";
	const unit = amount.slice(1) === "1" ? "stud" : "studs";
	return { amount, axis: what.axis, label: `${verb} ${amount} ${unit} along ${letter}` };
}

/** The axis's letter: X, Y or Z. */
export function axisLetter(axis: number): string {
	return LETTERS[axis] ?? "";
}

/** The narrowest view that has room for a Model's Scale beside the factor, in CSS pixels. */
export const SCALE_ROOM = 280;

/** How far the readout stands from a finger, above it, in CSS pixels: clear of a fingertip's 44. */
export const FINGER_CLEARANCE = 64;
/** And from a mouse's pointer, down and right, clear of the arrow. */
export const MOUSE_OFFSET = { x: 16, y: 20 };
/** Kept this far inside the view's edges. */
const MARGIN = 6;

/**
 * Where the readout's top left goes, in CSS pixels in the view (`area`'s
 * width and height), for a pointer at `x`, `y` there and a readout of
 * `size`. A finger's: centred above it, or below where there is no room
 * above. A mouse's: below and right, or left and above near those edges.
 */
export function readoutSpot(
	x: number,
	y: number,
	size: { width: number; height: number },
	area: { width: number; height: number },
	finger: boolean,
): { left: number; top: number } {
	let left: number;
	let top: number;
	if (finger) {
		left = x - size.width / 2;
		top = y - FINGER_CLEARANCE - size.height;
		if (top < MARGIN) top = y + FINGER_CLEARANCE;
	} else {
		left = x + MOUSE_OFFSET.x;
		top = y + MOUSE_OFFSET.y;
		if (left + size.width > area.width - MARGIN) left = x - MOUSE_OFFSET.x - size.width;
		if (top + size.height > area.height - MARGIN) top = y - MOUSE_OFFSET.y - size.height;
	}
	const clamp = (v: number, most: number) => Math.max(MARGIN, Math.min(v, most - MARGIN));
	return {
		left: clamp(left, area.width - size.width),
		top: clamp(top, area.height - size.height),
	};
}
