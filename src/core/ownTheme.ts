/**
 * A theme somebody made: a copy of another, and what was changed in it.
 *
 * It keeps the copy as it was (`base`), the three colours the rest go by
 * (`three`), and any colour set by hand. The other colours are worked out from
 * those each time: they move as the one of the three they belong to moves, so
 * a copy keeps the character of what it was made from. A ground turned from
 * dark to light, or back, has them worked out anew.
 *
 * Read from a browser's storage and from files other people made. So nothing
 * is taken as it comes: `cleanOwn` and `readThemeFile` build a new theme from
 * colours that are `#rrggbb`, names that are plain text and font names that
 * could be nothing else. There is no address, no style and no script in one.
 */

import { hexOfLch, lchOf, mixed, readableOn } from "./oklab.js";
import {
	CODE_ROLES,
	type CodeRole,
	type ColorRole,
	contrast,
	FONT_USES,
	HEX,
	luminance,
	ROLES,
	type Theme,
	type ThemeFonts,
	themeSlug,
} from "./theme.js";

/** Every colour of a theme by one name: a role, or `code.` and a code role. */
export type AnyRole = ColorRole | `code.${CodeRole}`;
export type Palette = Record<AnyRole, string>;

export const ANY_ROLES: readonly AnyRole[] = [
	...ROLES.map(({ role }) => role),
	...CODE_ROLES.map(({ role }) => `code.${role}` as const),
];

/** The three the rest go by, and the role each is. */
export const THREE = { ground: "panel", text: "text", accent: "accent" } as const;
export type Three = Record<keyof typeof THREE, string>;
const LEADS: ReadonlySet<AnyRole> = new Set(Object.values(THREE));

export interface OwnTheme {
	id: string;
	name: string;
	/** What it was copied from, and whose that is: "Nord, by Sven Greb (MIT)". */
	madeFrom?: string;
	base: Palette;
	three: Three;
	/** Colours set by hand, which follow nothing. */
	hand: Partial<Palette>;
	fonts: ThemeFonts;
}

export const NAME_LONGEST = 40;
/** The most a browser keeps, and the largest a file may be. */
export const THEMES_MOST = 40;
export const FILE_MOST = 64 * 1024;
export const THEME_KIND = "roswaal-theme";

// ---------------------------------------------------------------------------
// The other colours
// ---------------------------------------------------------------------------

const TEXTS: ReadonlySet<AnyRole> = new Set(["subText", "dimText", "wireExec", "code.comment"]);
/** Colours that say something, by their hue: they keep it, and stay readable on the ground. */
const SAYING: Partial<Record<AnyRole, { on: AnyRole; least: number }>> = {
	danger: { on: "panel", least: 4.5 },
	warning: { on: "panel", least: 4.5 },
	ok: { on: "panel", least: 4.5 },
	select: { on: "canvas", least: 3 },
	pure: { on: "canvas", least: 3 },
};
const HUES: Partial<Record<AnyRole, readonly [hue: number, strength: number]>> = {
	danger: [30, 0.15],
	warning: [85, 0.13],
	ok: [152, 0.12],
	select: [65, 0.16],
	pure: [140, 0.11],
	"code.keyword": [325, 0.09],
	"code.string": [155, 0.09],
	"code.number": [70, 0.09],
	"code.property": [210, 0.09],
	"code.global": [210, 0.09],
	"code.function": [85, 0.09],
	"code.type": [175, 0.09],
};
/** How much lighter than the ground each surface stands in a dark theme, and in a light one. */
const STANDS: Partial<Record<AnyRole, readonly [dark: number, light: number]>> = {
	canvas: [-0.045, -0.055],
	app: [-0.022, -0.03],
	input: [0.035, 0.025],
	nodeBody: [0.055, 0.02],
	border: [0.075, -0.075],
	borderStrong: [0.16, -0.16],
	nodeBorder: [0.14, -0.14],
	capsule: [0.07, -0.04],
	capsuleBorder: [0.14, -0.14],
};

const isDark = (ground: string) => lchOf(ground)[0] < 0.6;

/** All the colours worked out from three, with nothing to go by but them. */
export function workedOut({ ground, text, accent }: Three): Palette {
	const [L, C, h] = lchOf(ground);
	const dark = isDark(ground);
	const out = { panel: ground, text, accent } as Palette;
	for (const [role, [night, day]] of Object.entries(STANDS) as [AnyRole, [number, number]][]) {
		const step = dark ? (night < 0 ? Math.max(night, -L * 0.3) : night) : day;
		out[role] = hexOfLch([L + step, C, h]);
	}
	// A node is seen on the graph, however near black or white the ground is.
	for (let d = 0.06; contrast(out.nodeBody, out.canvas) < 1.2 && d < 0.4; d += 0.005)
		out.nodeBody = hexOfLch([L + (dark ? d : d / 2), C, h]);
	out.subText = mixed(text, ground, 0.3);
	out.dimText = mixed(text, ground, 0.52);
	out.wireExec = mixed(text, ground, 0.16);
	out["code.comment"] = out.dimText;
	out["code.operator"] = accent;
	for (const [role, [hue, strong]] of Object.entries(HUES) as [AnyRole, [number, number]][])
		out[role] = hexOfLch([dark ? 0.76 : 0.52, strong, (hue * Math.PI) / 180]);
	return readable(out);
}

/** The colours nobody set, made readable where they are not: the three stay as they were picked. */
function readable(of: Palette): Palette {
	const grounds = [of.panel, of.app, of.input, of.nodeBody];
	of.subText = readableOn(of.subText, grounds, 4.5);
	of.dimText = readableOn(of.dimText, grounds, 3);
	of.wireExec = readableOn(of.wireExec, [of.canvas], 3);
	for (const [role, { on, least }] of Object.entries(SAYING) as [
		AnyRole,
		{ on: AnyRole; least: number },
	][])
		of[role] = readableOn(of[role], [of[on]], least);
	for (const { role } of CODE_ROLES)
		of[`code.${role}`] = readableOn(of[`code.${role}`], [of.input], role === "comment" ? 3 : 4.5);
	return of;
}

/** A colour moved as another was, from `was` to `now`. */
function movedAs(colour: string, was: string, now: string): string {
	const flat = ([L, C, h]: readonly [number, number, number]) => [
		L,
		C * Math.cos(h),
		C * Math.sin(h),
	];
	const [c, a, b] = [flat(lchOf(colour)), flat(lchOf(was)), flat(lchOf(now))];
	const [L, x, y] = c.map((v, i) => v + b[i] - a[i]);
	return hexOfLch([L, Math.hypot(x, y), Math.atan2(y, x)]);
}

/** Every colour of a theme somebody made. */
export function paletteOf({
	base,
	three,
	hand,
}: Pick<OwnTheme, "base" | "three" | "hand">): Palette {
	const same = (Object.keys(THREE) as (keyof Three)[]).every((k) => base[THREE[k]] === three[k]);
	let out: Palette;
	if (same) out = { ...base };
	else if (isDark(base.panel) !== isDark(three.ground)) out = workedOut(three);
	else {
		out = {} as Palette;
		for (const role of ANY_ROLES) {
			const lead = TEXTS.has(role) ? "text" : role === "code.operator" ? "accent" : "ground";
			out[role] =
				role in SAYING || (role in HUES && role !== "code.operator")
					? base[role]
					: movedAs(base[role], base[THREE[lead]], three[lead]);
		}
		for (const key of Object.keys(THREE) as (keyof Three)[]) out[THREE[key]] = three[key];
		out = readable(out);
	}
	return { ...out, ...hand };
}

// ---------------------------------------------------------------------------
// To a theme and back
// ---------------------------------------------------------------------------

/** The palette of a theme that has all its colours. */
export const paletteIn = (theme: Pick<Theme, "colors" | "code">): Palette =>
	Object.fromEntries([
		...ROLES.map(({ role }) => [role, theme.colors[role]]),
		...CODE_ROLES.map(({ role }) => [`code.${role}`, theme.code[role]]),
	]) as Palette;

/** What a preference stores for one's own theme. No theme of Roswaal's is kept under such a name. */
export const ownKey = (id: string): string => `own:${id}`;

/** One's own theme as any other: what the page is painted with. */
export function themeOfOwn(own: OwnTheme): Theme {
	const all = paletteOf(own);
	return {
		name: own.name,
		key: ownKey(own.id),
		order: 0,
		dark: luminance(all.app) < 0.2,
		...(own.madeFrom ? { credit: `Made from ${own.madeFrom}` } : {}),
		fonts: own.fonts,
		colors: Object.fromEntries(ROLES.map(({ role }) => [role, all[role]])) as Theme["colors"],
		code: Object.fromEntries(
			CODE_ROLES.map(({ role }) => [role, all[`code.${role}`]]),
		) as Theme["code"],
	};
}

const threeOf = (of: Palette): Three => ({ ground: of.panel, text: of.text, accent: of.accent });

/** A copy of a theme, to change: its colours, and its fonts where it has any. */
export function copyOf(theme: Theme, id: string, name: string): OwnTheme {
	const base = paletteIn(theme);
	// "Sven Greb — MIT", as Themes shows it: whose it is, and what it may be used under.
	const whose = theme.licence && theme.credit?.split(" — ")[0];
	const by = whose ? `, by ${whose} (${theme.licence?.spdx})` : "";
	return {
		id,
		name,
		// A copy of a copy names what both came from.
		madeFrom: theme.credit?.startsWith("Made from ")
			? theme.credit.slice("Made from ".length)
			: theme.key?.startsWith("own:")
				? undefined
				: `${theme.name}${by}`,
		base,
		three: threeOf(base),
		hand: {},
		fonts: { ...theme.fonts },
	};
}

/** `name`, or `name 2` and on where another has it. */
export function freeThemeName(name: string, taken: Iterable<string>): string {
	const used = new Set([...taken].map((one) => one.toLowerCase()));
	if (!used.has(name.toLowerCase())) return name;
	for (let n = 2; ; n++) if (!used.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`;
}

// ---------------------------------------------------------------------------
// Reading what somebody else, or an older Roswaal, wrote
// ---------------------------------------------------------------------------

const record = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};

/** A property that is the object's own: `constructor` in a file is no colour. */
const ownOf = (from: Record<string, unknown>, key: string): unknown =>
	Object.hasOwn(from, key) ? from[key] : undefined;

/** A name as plain text on one line, or none. */
export function cleanName(value: unknown, longest = NAME_LONGEST): string {
	if (typeof value !== "string") return "";
	const tidy = value
		.slice(0, longest * 8)
		.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return [...tidy].slice(0, longest).join("").trim();
}

/** A font's name: letters, digits, spaces and a few signs, none of which can end a quoted name. */
const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._+&'-]{0,59}$/u;
export function cleanFont(value: unknown): string | undefined {
	const name = cleanName(value, 60);
	return FONT_NAME.test(name) ? name : undefined;
}

function cleanFonts(value: unknown): ThemeFonts {
	const from = record(value);
	const out: ThemeFonts = {};
	for (const use of FONT_USES) {
		const font = record(ownOf(from, use));
		const name = cleanFont(ownOf(font, "name"));
		const instead = cleanFont(ownOf(font, "instead"));
		if (name) out[use] = { name, ...(instead ? { instead } : {}) };
	}
	return out;
}

const hexIn = (from: Record<string, unknown>, key: string): string | undefined => {
	const value = ownOf(from, key);
	return typeof value === "string" && HEX.test(value) ? value.toLowerCase() : undefined;
};

function paletteFrom(value: unknown): Partial<Palette> {
	const from = record(value);
	const out: Partial<Palette> = {};
	for (const role of ANY_ROLES) {
		const hex = hexIn(from, role);
		if (hex) out[role] = hex;
	}
	return out;
}
const isWhole = (some: Partial<Palette>): some is Palette =>
	ANY_ROLES.every((role) => some[role] !== undefined);

/** A theme as the browser kept it, or null for what is none. */
export function cleanOwn(value: unknown): OwnTheme | null {
	const from = record(value);
	const id = ownOf(from, "id");
	const name = cleanName(ownOf(from, "name"));
	const base = paletteFrom(ownOf(from, "base"));
	if (typeof id !== "string" || !/^[a-z0-9-]{1,40}$/.test(id) || !name || !isWhole(base))
		return null;
	const given = record(ownOf(from, "three"));
	const three = threeOf(base);
	for (const key of Object.keys(THREE) as (keyof Three)[])
		three[key] = hexIn(given, key) ?? three[key];
	const hand = paletteFrom(ownOf(from, "hand"));
	for (const role of LEADS) delete hand[role];
	const madeFrom = cleanName(ownOf(from, "madeFrom"), 120);
	return {
		id,
		name,
		...(madeFrom ? { madeFrom } : {}),
		base,
		three,
		hand,
		fonts: cleanFonts(ownOf(from, "fonts")),
	};
}

/** The file a theme is saved as: all its colours by name, its fonts' names, and nothing to load. */
export function themeFile(own: OwnTheme, release: string): { name: string; text: string } {
	const { colors, code } = themeOfOwn(own);
	const file = {
		kind: THEME_KIND,
		name: own.name,
		...(own.madeFrom ? { madeFrom: own.madeFrom } : {}),
		release,
		colors,
		code,
		...(Object.keys(own.fonts).length > 0 ? { fonts: own.fonts } : {}),
	};
	const slug = themeSlug(own.name) || "theme";
	return { name: `${slug}.roswaal-theme.json`, text: `${JSON.stringify(file, null, 2)}\n` };
}

export type ThemeRead =
	| {
			ok: true;
			own: OwnTheme;
			/** What of the file was not taken, by its name there, as plain text. */
			left: string[];
			/** How many colours it lacks, worked out from the rest. */
			missing: number;
	  }
	| { ok: false; error: string };

const KNOWN = ["kind", "name", "madeFrom", "release", "colors", "code", "fonts"];

/** A theme from a file's text. What cannot be used is left out and said; the file itself is never kept. */
export function readThemeFile(text: string, id: string): ThemeRead {
	if (text.length > FILE_MOST) return { ok: false, error: "This file is too large to be a theme." };
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { ok: false, error: "This file is not a theme: it could not be read." };
	}
	const file = record(parsed);
	if (ownOf(file, "kind") !== THEME_KIND)
		return { ok: false, error: "This file is not a Roswaal theme." };
	const colors = record(ownOf(file, "colors"));
	const code = record(ownOf(file, "code"));
	const some: Partial<Palette> = paletteFrom(
		Object.fromEntries([
			...ROLES.map(({ role }) => [role, ownOf(colors, role)]),
			...CODE_ROLES.map(({ role }) => [`code.${role}`, ownOf(code, role)]),
		]),
	);
	const { panel: ground, text: words, accent } = some;
	if (!ground || !words || !accent)
		return { ok: false, error: "This theme lacks its panel, text or accent colour." };
	const three = { ground, text: words, accent };
	const missing = ANY_ROLES.filter((role) => !some[role]).length;
	const base: Palette = { ...workedOut(three), ...some };

	const fonts = cleanFonts(ownOf(file, "fonts"));
	const given = record(ownOf(file, "fonts"));
	const left = [
		...Object.keys(file).filter((key) => !KNOWN.includes(key)),
		...Object.keys(colors).filter((key) => !ROLES.some(({ role }) => role === key)),
		...Object.keys(code).filter((key) => !CODE_ROLES.some(({ role }) => role === key)),
		...Object.keys(given).filter((key) => !Object.hasOwn(fonts, key)),
	].map((key) => cleanName(key, 24) || "?");
	const madeFrom = cleanName(ownOf(file, "madeFrom"), 120);
	return {
		ok: true,
		own: {
			id,
			name: cleanName(ownOf(file, "name")) || "A theme",
			...(madeFrom ? { madeFrom } : {}),
			base,
			three,
			hand: {},
			fonts,
		},
		left: left.slice(0, 8),
		missing,
	};
}
