/**
 * Brushes as a file: JSON that a person can read, one brush or a set of them.
 *
 * What is left out is as a new brush has it. A number past its limit is
 * brought back to it, and a field that is not what it should be is left out,
 * each said in words; what this Roswaal does not know is kept and written
 * back. Names and notes are text and nothing else, and nothing in a file is
 * ever run.
 */

import {
	type Answer,
	type Brush,
	PEN_CHANGES,
	PEN_SAYS,
	type PenAnswers,
	type PenChange,
	type PenSays,
} from "./brush.js";
import {
	type CurveStop,
	type Hang,
	PATH_STYLE,
	type PathStyle,
	readStyle,
	type Tip,
	type TipPart,
	type Tips,
} from "./recipe.js";
import { tipWidth } from "./tips.js";
import {
	readWaterStyle,
	WATER_CURVES,
	WATER_KINDS,
	WATER_STYLES,
	type WaterBrush,
	type WaterKind,
	waterFields,
} from "./waterBrush.js";

/** Raised only when an older Roswaal could not read a newer one's. */
export const BRUSH_VERSION = 1;
export const BRUSH_LIMITS = {
	/** Letters in a file, brushes in it, and letters in a name and in a note. */
	text: 8_000_000,
	brushes: 500,
	name: 80,
	note: 1000,
	/** Words a brush is found by, and letters in one. */
	tags: 16,
	tag: 24,
	/** Letters of a model file inside, about three bytes to four. */
	model: 5_600_000,
} as const;

export interface BrushSet {
	/** What they are called together; none for a brush on its own. */
	name?: string;
	note?: string;
	by?: string;
	/** Words all of its brushes are found by. */
	tags?: string[];
	brushes: AnyBrush[];
	/** Brushes of a kind this Roswaal does not know, as they were in the file: written back after the others. */
	others?: Record<string, unknown>[];
	extra?: Record<string, unknown>;
}
/** A brush that draws a line of pieces, or one that makes water. */
export type AnyBrush = Brush | WaterBrush;

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose =>
	typeof v === "object" && v !== null && !Array.isArray(v);

/** A brush as one starts. */
export const NEW_BRUSH: Brush = {
	id: "new",
	name: "New Brush",
	s: PATH_STYLE,
	pen: { press: { width: { from: 0.3, to: 1.8 } }, tilt: { tip: { from: 0, to: 35 } } },
	penEnds: true,
	steady: { live: 0.3, end: 0.4 },
};

/** Where in a file each field of a style is that is there as it is in a recipe. */
const LOOK: readonly (readonly [file: string, key: keyof PathStyle])[] = [
	["pieces.kind", "shape"],
	["pieces.length", "piece"],
	["pieces.overlap", "overlap"],
	["pieces.tilt", "tip"],
	["pieces.gapsClosed", "close"],
	["pieces.bend", "bow"],
	["width.start", "w0"],
	["width.middle", "w1"],
	["width.end", "w2"],
	["thickness.start", "thick0"],
	["thickness.middle", "thick"],
	["thickness.end", "thick2"],
	["twist.degrees", "twist"],
	["twist.toAndFro", "wavy"],
	["strands.wound", "strands"],
	["strands.turnsIn10Studs", "wind"],
	["strands.locks", "locks"],
	["strands.spread", "spread"],
	["strands.curl", "curl"],
	["strands.abreast", "abreast"],
	["strands.coil", "coil"],
	["strands.coilLevel", "level"],
	["hangs", "sag"],
	["moved", "shift"],
	["movedUpright", "upright"],
	["detailsFollowLine", "follow"],
	["colours.across", "across"],
	["colours.clear", "transparency"],
	["chance", "strays"],
	["surface.lies", "lie"],
	["surface.off", "off"],
];
/** How it is held up: each is within `hung`. */
const HUNG: readonly (readonly [string, keyof Hang])[] = [
	["by", "by"],
	["mount", "mount"],
	["cord", "long"],
	["vary", "vary"],
	["overFloor", "high"],
	["reach", "reach"],
	["posts", "posts"],
	["cordThickness", "thick"],
	["mountSize", "size"],
	["cordColour", "c"],
	["mountColour", "m"],
];
/** What a curve is called in a file, and in a recipe. */
const CURVES = [
	["width", "width"],
	["thickness", "thick"],
	["tilt", "tip"],
	["twist", "twist"],
] as const;
const SAYS: Record<PenSays, string> = { press: "pressure", tilt: "tilt", speed: "speed" };
const CHANGES: Record<PenChange, string> = {
	width: "width",
	thick: "thickness",
	piece: "pieceLength",
	tip: "tilt",
	turn: "turn",
	hue: "colour",
};
/** The least and the most each may come to. */
const ANSWER_RANGES: Record<PenChange, readonly [number, number]> = {
	width: [0.01, 10],
	thick: [0.05, 20],
	piece: [0.25, 4],
	tip: [-80, 80],
	turn: [-360, 360],
	hue: [0, 1],
};

/** Every place in a file this Roswaal reads; what is elsewhere is kept as it is. */
const KNOWN = new Set([
	"makes",
	"tags",
	"ground",
	"folds",
	"dabs",
	"id",
	"name",
	"note",
	"by",
	...LOOK.map(([file]) => file),
	"colours.along",
	...HUNG.map(([file]) => `hung.${file}`),
	"tips",
	"model",
	"also",
	"taper.start",
	"taper.end",
	"taper.pen",
	...CURVES.map(([file]) => `curves.${file}`),
	...PEN_SAYS.flatMap((says) => PEN_CHANGES.map((key) => `pen.${SAYS[says]}.${CHANGES[key]}`)),
	"steadiness.drawing",
	"steadiness.after",
]);
/** The ways to them: objects this Roswaal reads into. */
const waysTo = (known: ReadonlySet<string>) =>
	new Set(
		[...known].flatMap((path) => {
			const parts = path.split(".");
			return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join("."));
		}),
	);
const WITHIN = waysTo(KNOWN);

const at = (from: Loose, path: string): unknown => {
	let v: unknown = from;
	for (const key of path.split(".")) {
		if (!isObject(v) || !Object.hasOwn(v, key)) return undefined;
		v = v[key];
	}
	return v;
};
function put(to: Loose, path: string, v: unknown): void {
	if (v === undefined) return;
	const keys = path.split(".");
	let into = to;
	for (const key of keys.slice(0, -1)) {
		if (!isObject(into[key])) into[key] = {};
		into = into[key] as Loose;
	}
	into[keys[keys.length - 1]] = v;
}

/** What of `from` is at no place in `known`, nor on the way to one. */
function unknownIn(from: Loose, known: ReadonlySet<string>, within: ReadonlySet<string>, to = "") {
	const out: Loose = {};
	for (const [key, v] of Object.entries(from)) {
		const path = to ? `${to}.${key}` : key;
		if (key === "__proto__" || known.has(path)) continue;
		if (!within.has(path)) out[key] = v;
		else if (isObject(v)) {
			const more: Loose | undefined = unknownIn(v, known, within, path);
			if (more) out[key] = more;
		}
	}
	return Object.keys(out).length ? out : undefined;
}
/** `own` with what it has not from `extra`. */
function merged(own: Loose, extra: Loose | undefined): Loose {
	const out = { ...own };
	for (const [key, v] of Object.entries(extra ?? {})) {
		const mine = out[key];
		if (mine === undefined) out[key] = v;
		else if (isObject(mine) && isObject(v)) out[key] = merged(mine, v);
		else if (key === "also" && Array.isArray(mine) && Array.isArray(v))
			out[key] = mine.map((one, i) => (isObject(one) && isObject(v[i]) ? merged(one, v[i]) : one));
	}
	return out;
}

/** A name or a note as text on one line or several, without what would hide or turn it round, and no longer than `most`. */
export const plainText = (v: string, most: number): string =>
	[
		...v
			.replace(/[\t\r\n]+/g, " ")
			.replace(/\p{Cc}|[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, "")
			.trim(),
	]
		.slice(0, most)
		.join("");

const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
/** An id made of a name. */
export const idFrom = (name: string): string =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48)
		.replace(/-+$/, "") || "brush";

/** What a part of a tip is called in a file, by its number in a recipe. */
const FORMS = ["block", "wedge", "cylinder", "ball"];
/** A file's tips as a recipe has them, unread. */
function tipsIn(v: Loose): Loose {
	const parts = (one: unknown) =>
		isObject(one)
			? {
					g: one.form === undefined ? 0 : FORMS.indexOf(String(one.form)),
					p: one.place,
					r: one.axes,
					s: one.size,
					c: one.colour,
					box: one.onlyItsBox,
					down: one.reachesDown,
				}
			: one;
	return {
		list: Array.isArray(v.list)
			? v.list.map((one) =>
					isObject(one)
						? {
								name: one.name,
								size: one.size,
								often: one.often,
								parts: Array.isArray(one.parts) ? one.parts.map(parts) : undefined,
							}
						: one,
				)
			: undefined,
		order: v.order,
		fit: v.fit,
		gap: v.gap,
		up: v.up,
		turn: v.turn,
		at: v.heldBy,
		upright: v.upright,
		rise: v.rise,
		real: v.realParts,
	};
}
function tipsOut({ list, at, real, ...rest }: Tips): Loose {
	const part = ({ g = 0, p, r, s, c, box, down }: TipPart) => ({
		form: FORMS[g],
		place: p,
		...(r ? { axes: r } : {}),
		size: s,
		colour: c,
		...(box ? { onlyItsBox: true } : {}),
		...(down ? { reachesDown: true } : {}),
	});
	const tip = ({ name, size, often, parts }: Tip) => ({
		name,
		size,
		...(often === undefined ? {} : { often }),
		parts: parts.map(part),
	});
	return {
		...rest,
		...(at ? { heldBy: at } : {}),
		...(real ? { realParts: real } : {}),
		list: list.map(tip),
	};
}

const three = (v: number) => Math.round(v * 1000) / 1000;

/** Words something is found by: text, short, and not too many. */
const tagsIn = (v: unknown): string[] =>
	(Array.isArray(v) ? v : [])
		.filter((one) => typeof one === "string")
		.map((one) => plainText(one, BRUSH_LIMITS.tag))
		.filter((one) => one)
		.slice(0, BRUSH_LIMITS.tags);

/** What every brush has, whatever it makes, and how to read the rest of it, saying into `notes` what was put right. */
function commonIn(v: Loose, notes: string[]) {
	const name =
		(typeof v.name === "string" && plainText(v.name, BRUSH_LIMITS.name)) || NEW_BRUSH.name;
	const wrong = (what: string) => notes.push(`${name}: ${what}`);
	const text = (key: "note" | "by", most: number) => {
		const said = v[key];
		if (said === undefined) return {};
		if (typeof said !== "string") {
			wrong(`its ${key === "by" ? "author" : "note"} is not text`);
			return {};
		}
		const plain = plainText(said, most);
		return plain ? { [key]: plain } : {};
	};
	/** A number between two, or what it is without one. */
	const number = (path: string, [least, most]: readonly [number, number], none: number) => {
		const said = at(v, path);
		if (said === undefined) return none;
		if (typeof said !== "number" || !Number.isFinite(said)) {
			wrong(`${path} is not a number`);
			return none;
		}
		return three(Math.min(most, Math.max(least, said)));
	};
	const id = typeof v.id === "string" && ID.test(v.id) ? v.id : idFrom(name);
	const tags = tagsIn(v.tags);
	return {
		wrong,
		number,
		head: {
			id,
			name,
			...text("note", BRUSH_LIMITS.note),
			...text("by", BRUSH_LIMITS.name),
			...(tags.length ? { tags } : {}),
		},
		steady: {
			live: number("steadiness.drawing", [0, 1], NEW_BRUSH.steady.live),
			end: number("steadiness.after", [0, 1], NEW_BRUSH.steady.end),
		},
	};
}

/** Puts fields together one at a time, so that a wrong one costs only itself. */
function styleOf(why: (one: Loose) => string | undefined, wrong: (what: string) => void) {
	const style: Loose = {};
	const set = (key: string, value: unknown, path: string) => {
		if (value === undefined) return;
		const problem = why({ [key]: value });
		if (problem === undefined) style[key] = value;
		else wrong(`${path} is left out: ${problem}`);
	};
	return { style, set };
}
type SetField = ReturnType<typeof styleOf>["set"];

/** Reads the colours along something, or along a line. */
function coloursIn(v: Loose, set: SetField, wrong: (what: string) => void): void {
	const along = at(v, "colours.along");
	if (along === undefined) return;
	if (!Array.isArray(along)) {
		wrong("colours.along is not a list");
		return;
	}
	const stops = along.map((one, i) =>
		isObject(one)
			? { t: one.at, c: one.colour }
			: { t: along.length > 1 ? i / (along.length - 1) : 0, c: one },
	);
	if (stops.length === 2 && stops[0].t === 0 && stops[1].t === 1) {
		set("c1", stops[0].c, "colours.along");
		set("c2", stops[1].c, "colours.along");
	} else set("colours", stops, "colours.along");
}
const coloursOut = (s: Pick<PathStyle, "c1" | "c2" | "colours">) =>
	s.colours ? s.colours.map(({ t, c }) => ({ at: t, colour: c })) : [s.c1, s.c2];

/** Reads the curves of `names`, those there are and are curves. */
function curvesIn(
	v: Loose,
	names: readonly (readonly [string, string])[],
	good: (one: Loose) => boolean,
	wrong: (what: string) => void,
): Loose | undefined {
	const curves: Loose = {};
	for (const [file, key] of names) {
		const said = at(v, `curves.${file}`);
		if (said === undefined) continue;
		const stops = curveIn(said);
		if (stops && good({ curves: { [key]: stops } })) curves[key] = stops;
		else wrong(`curves.${file} is not a curve`);
	}
	return Object.keys(curves).length ? curves : undefined;
}

/** Where in a file a brush of `kind` has what this Roswaal reads. */
const waterKnown = (kind: WaterKind) =>
	new Set([
		"id",
		"name",
		"note",
		"by",
		"tags",
		"makes",
		"colours.along",
		"colours.foam",
		...waterFields(kind).map(([file]) => `${kind}.${file}`),
		...WATER_CURVES[kind].map(([file]) => `curves.${file}`),
		"steadiness.drawing",
		"steadiness.after",
	]);

/** Reads a brush that makes water of `kind`. */
function waterIn(v: Loose, kind: WaterKind, notes: string[]): WaterBrush {
	const { head, steady, wrong } = commonIn(v, notes);
	const why = (one: Loose) => readWaterStyle(kind, one).problem;
	const { style, set } = styleOf(why, wrong);
	for (const [file, key] of waterFields(kind))
		set(key, at(v, `${kind}.${file}`), `${kind}.${file}`);
	coloursIn(v, set, wrong);
	set("foam", at(v, "colours.foam"), "colours.foam");
	const curves = curvesIn(v, WATER_CURVES[kind], (one) => !why(one), wrong);
	if (curves) style.curves = curves;
	const known = waterKnown(kind);
	const extra = unknownIn(v, known, waysTo(known));
	return {
		...head,
		kind,
		s: readWaterStyle(kind, style).style ?? WATER_STYLES[kind],
		pen: {},
		penEnds: false,
		steady,
		...(extra ? { extra } : {}),
	} as WaterBrush;
}

function waterOut({ id, name, note, by, tags, kind, s, steady, extra }: WaterBrush): Loose {
	const out: Loose = { id, name };
	put(out, "note", note);
	put(out, "by", by);
	put(out, "tags", tags);
	out.makes = kind;
	const fields = s as unknown as Loose & { curves?: Record<string, CurveStop[] | undefined> };
	for (const [file, key] of waterFields(kind)) put(out, `${kind}.${file}`, fields[key]);
	out.colours = { along: coloursOut(s), foam: s.foam };
	for (const [file, key] of WATER_CURVES[kind]) {
		const stops = fields.curves?.[key];
		if (stops) put(out, `curves.${file}`, curveOut(stops));
	}
	out.steadiness = { drawing: steady.live, after: steady.end };
	return merged(out, extra);
}

/** Reads how a line looks: a brush's own, or one laid along with it. */
function lookIn(v: Loose, wrong: (what: string) => void): PathStyle {
	const { style, set } = styleOf((one) => readStyle(one).problem, wrong);
	for (const [file, key] of LOOK) set(key, at(v, file), file);
	coloursIn(v, set, wrong);
	const end = (path: string) => {
		const one = at(v, path);
		return isObject(one)
			? {
					long: one.length,
					...(one.in === "studs" ? { studs: true } : {}),
					...(one.shape === undefined ? {} : { shape: one.shape }),
				}
			: undefined;
	};
	const start = end("taper.start");
	if (start) set("taper", { start, end: end("taper.end") }, "taper");
	const curves = curvesIn(v, CURVES, (one) => !!readStyle(one).style, wrong);
	if (curves) style.curves = curves;
	const tips = at(v, "tips");
	if (isObject(tips)) set("tips", tipsIn(tips), "tips");
	else if (tips !== undefined) wrong("tips is not a list of tips");
	const hung = at(v, "hung");
	if (isObject(hung)) {
		const hang: Loose = {};
		for (const [file, key] of HUNG) {
			if (hung[file] === undefined) continue;
			// One that is not what it should be is left out by itself.
			const { problem } = readStyle({ hang: { [key]: hung[file] } });
			if (problem) wrong(`hung.${file}: ${problem}`);
			else hang[key] = hung[file];
		}
		set("hang", hang, "hung");
	} else if (hung !== undefined) wrong("hung does not say how it hangs");
	const also = at(v, "also");
	if (Array.isArray(also)) {
		const layers = also.filter(isObject).map(({ also: _, ...one }) => lookIn(one, wrong));
		if (layers.length) set("also", layers, "also");
	} else if (also !== undefined) wrong("also is not a list");
	const s = { ...(readStyle(style).style ?? PATH_STYLE) };
	// Copies are the size they were made, where the file does not say how wide.
	if (s.tips)
		for (const key of ["w0", "w1", "w2"] as const)
			if (style[key] === undefined) s[key] = tipWidth(s.tips);
	return s;
}

/** Reads a brush that draws a line, saying into `notes` what was put right. */
function lineIn(v: Loose, notes: string[]): Brush {
	const { head, steady, wrong, number } = commonIn(v, notes);
	const s = lookIn(v, wrong);
	let model = at(v, "model");
	if (model !== undefined && !isModel(model)) {
		wrong("the model in it cannot be read, or is too large");
		model = undefined;
	}

	const pen: PenAnswers = {};
	for (const says of PEN_SAYS)
		for (const key of PEN_CHANGES) {
			const path = `pen.${SAYS[says]}.${CHANGES[key]}`;
			const said = at(v, path);
			if (said === undefined) continue;
			if (!isObject(said)) {
				wrong(`${path} is not a change`);
				continue;
			}
			const plain = key === "tip" || key === "turn" || key === "hue" ? 0 : 1;
			const curve = curveIn(said.curve);
			const good =
				curve && readStyle({ curves: { tip: curve } }).style
					? curve.map(({ t, v }) => ({ t, v: Math.min(1, Math.max(0, v as number)) }))
					: undefined;
			if (said.curve !== undefined && !good) wrong(`${path}.curve is not a curve`);
			const answer: Answer = {
				from: number(`${path}.from`, ANSWER_RANGES[key], plain),
				to: number(`${path}.to`, ANSWER_RANGES[key], plain),
				...(good ? { curve: good as CurveStop[] } : {}),
			};
			pen[says] = { ...pen[says], [key]: answer };
		}
	const penEnds = at(v, "taper.pen");
	const either = (key: "ground" | "folds" | "dabs") => {
		const said = v[key];
		if (said !== undefined && typeof said !== "boolean") wrong(`${key} is not true or false`);
		return typeof said === "boolean" ? { [key]: said } : {};
	};
	const own = unknownIn(v, KNOWN, WITHIN);
	// What is not known of a line laid along with it is kept with that.
	const along = (Array.isArray(v.also) ? v.also.filter(isObject) : []).map(
		(one) => unknownIn(one, KNOWN, WITHIN) ?? {},
	);
	const extra = along.some((one) => Object.keys(one).length) ? { ...own, also: along } : own;
	return {
		...head,
		...either("ground"),
		...either("folds"),
		...either("dabs"),
		s,
		pen: at(v, "pen") === undefined ? NEW_BRUSH.pen : pen,
		penEnds: penEnds !== false,
		steady,
		...(model === undefined ? {} : { model: model as string }),
		...(extra ? { extra } : {}),
	};
}

/** Whether it is base64 no longer than it may be. What it holds is looked at by whoever opens it. */
const isModel = (v: unknown): boolean =>
	typeof v === "string" &&
	v.length > 0 &&
	v.length <= BRUSH_LIMITS.model &&
	/^[A-Za-z0-9+/]+={0,2}$/.test(v);

/** A curve of a file as a recipe has them; `at`, `value` and `spread` in one for `t`, `v` and `e` in the other. */
function curveIn(v: unknown): { t: unknown; v: unknown; e?: unknown }[] | undefined {
	if (!Array.isArray(v)) return undefined;
	return v.map((one) =>
		isObject(one)
			? {
					t: one.at,
					v: one.value,
					...(one.spread === undefined ? {} : { e: one.spread }),
				}
			: { t: undefined, v: undefined },
	);
}
const curveOut = (stops: readonly CurveStop[]) =>
	stops.map(({ t, v, e }) => ({ at: t, value: v, ...(e ? { spread: e } : {}) }));

/** Puts how a line looks into `out`. */
function lookOut(s: PathStyle, out: Loose): Loose {
	for (const [file, key] of LOOK) put(out, file, s[key]);
	put(out, "colours.along", coloursOut(s));
	if (s.tips) put(out, "tips", tipsOut(s.tips));
	if (s.hang) for (const [file, key] of HUNG) put(out, `hung.${file}`, s.hang[key]);
	const { start, end } = s.taper ?? {};
	for (const [path, one] of [
		["taper.start", start],
		["taper.end", end],
	] as const)
		if (one)
			put(out, path, { length: one.long, in: one.studs ? "studs" : "share", shape: one.shape });
	for (const [file, key] of CURVES) {
		const stops = s.curves?.[key];
		if (stops) put(out, `curves.${file}`, curveOut(stops));
	}
	if (s.also) out.also = s.also.map((one) => lookOut(one, {}));
	return out;
}

function lineOut(brush: Brush): Loose {
	const { id, name, note, by, tags, ground, folds, dabs, s, pen, penEnds, steady, model, extra } =
		brush;
	const out: Loose = { id, name };
	put(out, "note", note);
	put(out, "by", by);
	put(out, "tags", tags);
	put(out, "ground", ground);
	put(out, "folds", folds);
	put(out, "dabs", dabs);
	lookOut(s, out);
	if (s.taper || !penEnds) put(out, "taper.pen", penEnds);
	out.pen = {};
	for (const says of PEN_SAYS)
		for (const key of PEN_CHANGES) {
			const answer = pen[says]?.[key];
			if (!answer) continue;
			const { from, to, curve } = answer;
			put(out, `pen.${SAYS[says]}.${CHANGES[key]}`, {
				from,
				to,
				...(curve ? { curve: curveOut(curve) } : {}),
			});
		}
	out.steadiness = { drawing: steady.live, after: steady.end };
	put(out, "model", model);
	return merged(out, extra);
}

const brushOut = (brush: AnyBrush): Loose => (brush.kind ? waterOut(brush) : lineOut(brush));

const SET_KNOWN = new Set(["roswaal", "version", "name", "note", "by", "tags", "brushes"]);

/** The brushes of a file, and in words what was put right; or why it is not one. */
export function readBrushes(
	text: string,
): { set: BrushSet; notes: string[]; problem?: undefined } | { set?: undefined; problem: string } {
	if (text.length > BRUSH_LIMITS.text) return { problem: "The file is too large for brushes" };
	let from: unknown;
	try {
		from = JSON.parse(text.replace(/^\ufeff/, ""));
	} catch {
		return { problem: "The file is not JSON" };
	}
	if (!isObject(from) || from.roswaal !== "brushes")
		return { problem: "The file holds no Roswaal brushes" };
	const { version = BRUSH_VERSION, brushes } = from;
	if (typeof version !== "number") return { problem: "The file's version is not a number" };
	if (version > BRUSH_VERSION)
		return { problem: "These brushes were made by a newer Roswaal than this one" };
	if (!Array.isArray(brushes) || !brushes.length)
		return { problem: "The file has no brushes in it" };
	if (brushes.length > BRUSH_LIMITS.brushes)
		return {
			problem: `A file holds up to ${BRUSH_LIMITS.brushes} brushes, and this has ${brushes.length}`,
		};
	const notes: string[] = [];
	const read: AnyBrush[] = [];
	const others: Loose[] = [];
	const ids = new Set<string>();
	for (const one of brushes) {
		if (!isObject(one)) {
			notes.push("One of them is not a brush and is left out");
			continue;
		}
		const { makes = "line" } = one;
		if (makes !== "line" && !WATER_KINDS.includes(makes as WaterKind)) {
			others.push(one);
			const { name } = commonIn(one, []).head;
			notes.push(`${name}: it makes something this Roswaal does not know, and is kept in the file`);
			continue;
		}
		const brush = makes === "line" ? lineIn(one, notes) : waterIn(one, makes as WaterKind, notes);
		const { id } = brush;
		for (let n = 2; ids.has(brush.id); n++) brush.id = `${id}-${n}`;
		ids.add(brush.id);
		read.push(brush);
	}
	if (!read.length)
		return {
			problem: others.length
				? "Its brushes make things this Roswaal does not know"
				: "The file has no brushes in it",
		};
	const own = (key: "name" | "note" | "by", most: number) => {
		const said = from[key];
		const plain = typeof said === "string" ? plainText(said, most) : "";
		return plain ? { [key]: plain } : {};
	};
	const extra = unknownIn(from, SET_KNOWN, new Set());
	const tags = tagsIn(from.tags);
	return {
		set: {
			...own("name", BRUSH_LIMITS.name),
			...own("note", BRUSH_LIMITS.note),
			...own("by", BRUSH_LIMITS.name),
			...(tags.length ? { tags } : {}),
			brushes: read,
			...(others.length ? { others } : {}),
			...(extra ? { extra } : {}),
		},
		notes,
	};
}

/** `set` as a file. */
export function writeBrushes({
	name,
	note,
	by,
	tags,
	brushes,
	others = [],
	extra,
}: BrushSet): string {
	const file = merged(
		{
			roswaal: "brushes",
			version: BRUSH_VERSION,
			...(name ? { name } : {}),
			...(note ? { note } : {}),
			...(by ? { by } : {}),
			...(tags?.length ? { tags } : {}),
			brushes: [...brushes.map(brushOut), ...others],
		},
		extra,
	);
	return `${laidOut(file, "")}\n`;
}

/** JSON as a person would write it: what fits on a line on one, the rest a line each. */
function laidOut(v: unknown, tabs: string): string {
	const short = JSON.stringify(v);
	if (typeof v !== "object" || v === null) return short;
	const isList = Array.isArray(v);
	const inner = `${tabs}\t`;
	const parts = isList
		? v.map((one) => laidOut(one, inner))
		: Object.entries(v)
				.filter(([, one]) => one !== undefined)
				.map(([key, one]) => `${JSON.stringify(key)}: ${laidOut(one, inner)}`);
	const [open, close] = isList ? "[]" : "{}";
	if (!parts.length) return open + close;
	const line = parts.join(", ");
	if (line.length + tabs.length * 4 < 96 && !line.includes("\n"))
		return isList ? `[${line}]` : `{ ${line} }`;
	return `${open}\n${parts.map((one) => inner + one).join(",\n")}\n${tabs}${close}`;
}
