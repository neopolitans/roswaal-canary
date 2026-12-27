/**
 * Recipes written as `r2:`. NOTHING HERE CHANGES once it has been released: see
 * `r1.ts`, whose bits, kinds of value and tables these are, with what came
 * after them added at the end of each: how a shape is made and how large it
 * was first, what hangs a line, the detail of water, waves one behind another,
 * and foam and the sea.
 *
 * And one table more, for a kind of shape there is no table for: its name, the
 * points and the seed that a drawn thing has, and all else as JSON. So a new
 * kind needs no new way of writing.
 */

import { fromBase64, toBase64 } from "../../base64.js";
import {
	AXIS,
	BitReader,
	BitWriter,
	COLOUR,
	COUNT,
	Damaged,
	EVERY,
	type Field,
	getText,
	KINDS as KINDS_R1,
	type Kind,
	LOOK,
	type Loose,
	list,
	number,
	object,
	oneOf,
	PLACE,
	putText,
	rejoined,
	SHARE,
	STUDS,
	sumOf,
	TEXT,
	WATER_POINTS,
	YES,
} from "./r1.js";

const FINE = number(1e2);
/** The fields of the object that `fields` has as `key`. */
const within = (fields: readonly Field[], key: string): readonly Field[] => {
	const kind = fields.find(([one]) => one === key)?.[1];
	return kind?.fields ?? kind?.of?.fields ?? [];
};
/** `fields`, but `kind` for `key`. */
const but = (fields: readonly Field[], key: string, kind: Kind): Field[] =>
	fields.map(([one, was, ...otherwise]) => [one, one === key ? kind : was, ...otherwise] as Field);
/** `fields` with `more` at the end of its style's. */
const styled = (fields: readonly Field[], ...more: readonly Field[]) =>
	but(fields, "s", object([...within(fields, "s"), ...more]));

const DETAIL: Field = ["detail", SHARE];
const HANG = object([
	["by", oneOf("each", "ends", "start")],
	["mount", oneOf("rose", "hook", "knot", "bracket"), "rose"],
	["long", STUDS, 1.2],
	["vary", SHARE],
	["high", STUDS, 7.5],
	["reach", STUDS, 16],
	["posts", YES],
	["thick", STUDS],
	["size", STUDS],
	["c", COLOUR],
	["m", COLOUR],
]);
/** What foam and the sea have alike. */
const SPREAD: readonly Field[] = [
	["spread", SHARE, 1],
	["much", SHARE, 1],
	["vary", SHARE, 0.6],
	["side", oneOf("left", "right"), "right"],
];

const KINDS: Readonly<Record<string, readonly Field[]>> = {
	...KINDS_R1,
	path: [
		...but(
			styled(KINDS_R1.path, ["hang", HANG]),
			"pts",
			list(object([...within(KINDS_R1.path, "pts"), ["put", YES]])),
		),
		["dabs", YES],
	],
	wave: styled(KINDS_R1.wave, DETAIL, ["sets", COUNT], ["apart", STUDS]),
	fall: styled(KINDS_R1.fall, DETAIL),
	ripples: styled(KINDS_R1.ripples, DETAIL),
	swell: styled(KINDS_R1.swell, DETAIL),
	foam: [
		["pts", WATER_POINTS],
		["closed", YES],
		["seed", COUNT],
		[
			"s",
			object([
				[
					"kind",
					oneOf(
						"edge",
						"rings",
						"bubbles",
						"cells",
						"patch",
						"corner",
						"arcs",
						"streaks",
						"crescents",
						"scallops",
						"fingers",
						"swirl",
						"dots",
						"trail",
						"sparkles",
						"splash",
						"lace",
						"currents",
					),
					"edge",
				],
				["size", STUDS, 1.6],
				...SPREAD,
				["raised", SHARE, 0],
				["thick", STUDS, 0.1],
				...LOOK("#2c6675", "#bfe6ea"),
				DETAIL,
			]),
		],
	],
	sea: [
		["pts", WATER_POINTS],
		["seed", COUNT],
		[
			"s",
			object([
				[
					"kind",
					oneOf("chop", "spray", "wash", "burst", "whirl", "ribbon", "paper", "scales"),
					"chop",
				],
				["size", STUDS, 3],
				...SPREAD,
				["rise", SHARE, 0.12],
				["thick", STUDS, 0.12],
				...LOOK("#1d4a5b", "#a9dad6"),
				DETAIL,
			]),
		],
	],
};
/** Of a kind that has no table: what is drawn has points, and where a pen painted, how hard it pressed and how often it put something down there. */
const OTHER: readonly Field[] = [
	["type", TEXT],
	[
		"pts",
		list(
			object([
				["p", PLACE],
				["n", AXIS],
				["sharp", YES],
				["press", FINE],
				["tries", COUNT],
			]),
		),
	],
	["closed", YES],
	["seed", COUNT],
];
const ALL: readonly Field[] = [...EVERY, ["made", COUNT], ["grain", number(1e6)]];

const TYPES = Object.keys(KINDS);
const TABLES = [...Object.values(KINDS), OTHER].map((fields) => object([...fields, ...ALL]));

/** The fields the table has for a recipe of the kind `type`, or for its style. */
export function fieldsOfR2(type: unknown, of?: "s"): string[] {
	const fields = [...(KINDS[type as string] ?? OTHER), ...ALL];
	if (of) return [...(fields.find(([key]) => key === of)?.[1].known ?? [])];
	return ["type", ...fields.map(([key]) => key)];
}

/** `held`, a recipe with what a Model keeps beside it, as the letters after the mark; null for what says no kind. */
export function writeR2(held: object): string | null {
	const { type, ...from } = held as Loose;
	if (typeof type !== "string") return null;
	const at = TYPES.indexOf(type);
	const which = at === -1 ? TYPES.length : at;
	const { own, rest } = TABLES[which].split(at === -1 ? held : from);
	const to = new BitWriter();
	to.count(which);
	TABLES[which].put(to, [own], 0);
	to.bit(rest !== undefined);
	if (rest !== undefined) putText(to, JSON.stringify(rest));
	const bits = to.done();
	const bytes = new Uint8Array(bits.length + 2);
	bytes.set(sumOf(bits));
	bytes.set(bits, 2);
	return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** What `writeR2` was given; null where the letters are not whole, or none of its own. */
export function readR2(letters: string): Record<string, unknown> | null {
	try {
		if (!/^[\w-]*$/.test(letters)) return null;
		const plain = letters.replace(/-/g, "+").replace(/_/g, "/");
		const bytes = fromBase64(plain + "=".repeat((4 - (plain.length % 4)) % 4));
		const bits = bytes.subarray(2);
		const sum = sumOf(bits);
		if (bytes.length < 3 || sum[0] !== bytes[0] || sum[1] !== bytes[1]) return null;
		const from = new BitReader(bits);
		const which = from.count();
		if (!TABLES[which]) return null;
		const [own] = TABLES[which].get(from, 1, 0) as Loose[];
		const held = from.bit() ? (rejoined(own, JSON.parse(getText(from))) as Loose) : own;
		if (which === TYPES.length) return typeof held.type === "string" ? held : null;
		return { type: TYPES[which], ...held };
	} catch (err) {
		// Letters that are no base64, JSON that is none, or bits that run out.
		if (err instanceof Damaged || err instanceof SyntaxError || err instanceof DOMException)
			return null;
		throw err;
	}
}
