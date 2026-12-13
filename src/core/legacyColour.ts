/**
 * `color-mix()` for browsers without it: Chrome before 111, which is where a
 * Chromebook past its last update stays (Chrome 103 on the N3160 machines).
 *
 * A mix of two colours is arithmetic on their channels, and Chrome 103 can do
 * arithmetic on custom properties inside `calc()`. So every colour a mix reads
 * from a custom property gets four more, `--name-r`, `-g`, `-b` and `-a`, and
 * the mix is written out as `rgb(calc(...) calc(...) calc(...) / calc(...))`
 * over them. The build does this for the stylesheet (`src/build/legacyCss.ts`),
 * and `src/app/colourChannels.ts` does it for colours set from script.
 *
 * Mixing is in sRGB with premultiplied alpha, as `color-mix(in srgb, ...)` is.
 * Other spaces are mixed in sRGB too: close, not exact.
 */

export type Channel = number | string;
export interface Channels {
	r: Channel;
	g: Channel;
	b: Channel;
	a: Channel;
}

export const CHANNEL_KEYS = ["r", "g", "b", "a"] as const;

/** The custom property that holds one channel of `--name`. */
export function channelProp(name: string, key: (typeof CHANNEL_KEYS)[number]): string {
	return `${name}-${key}`;
}

const NAMED: Record<string, [number, number, number, number]> = {
	transparent: [0, 0, 0, 0],
	white: [255, 255, 255, 1],
	black: [0, 0, 0, 1],
	red: [255, 0, 0, 1],
	green: [0, 128, 0, 1],
	blue: [0, 0, 255, 1],
	yellow: [255, 255, 0, 1],
	orange: [255, 165, 0, 1],
	gray: [128, 128, 128, 1],
	grey: [128, 128, 128, 1],
	silver: [192, 192, 192, 1],
	lime: [0, 255, 0, 1],
	purple: [128, 0, 128, 1],
	navy: [0, 0, 128, 1],
	teal: [0, 128, 128, 1],
	maroon: [128, 0, 0, 1],
	olive: [128, 128, 0, 1],
	aqua: [0, 255, 255, 1],
	fuchsia: [255, 0, 255, 1],
	gold: [255, 215, 0, 1],
	pink: [255, 192, 203, 1],
};

function channelNumber(text: string, max: number): number | null {
	const t = text.trim();
	if (/^-?[\d.]+%$/.test(t)) return (Number.parseFloat(t) / 100) * max;
	if (/^-?[\d.]+$/.test(t)) return Number.parseFloat(t);
	return null;
}

/** A literal colour's channels, 0-255 and alpha 0-1; null for anything else. */
export function parseColourLiteral(text: string): [number, number, number, number] | null {
	const t = text.trim().toLowerCase();
	if (t in NAMED) return NAMED[t];
	const hex = /^#([0-9a-f]{3,8})$/.exec(t);
	if (hex) {
		let h = hex[1];
		if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
		if (h.length !== 6 && h.length !== 8) return null;
		const n = (i: number) => Number.parseInt(h.slice(i, i + 2), 16);
		return [n(0), n(2), n(4), h.length === 8 ? Math.round((n(6) / 255) * 1000) / 1000 : 1];
	}
	const fn = /^rgba?\((.*)\)$/.exec(t);
	if (fn) {
		const body = fn[1].trim();
		let parts: string[];
		let alpha = "1";
		if (body.includes(",")) {
			parts = body.split(",");
			if (parts.length === 4) alpha = parts.pop() as string;
		} else {
			const [rgb, a] = body.split("/");
			parts = rgb.trim().split(/\s+/);
			if (a !== undefined) alpha = a;
		}
		if (parts.length !== 3) return null;
		const [r, g, b] = parts.map((p) => channelNumber(p, 255));
		const a = channelNumber(alpha, 1);
		if (r === null || g === null || b === null || a === null) return null;
		return [r, g, b, a];
	}
	return null;
}

/** The index past the parenthesis that closes the one at `open`. */
function closing(text: string, open: number): number {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === "(") depth++;
		else if (text[i] === ")") {
			depth--;
			if (depth === 0) return i + 1;
		}
	}
	return -1;
}

/** Splits on `sep` where no parenthesis is open. */
export function splitTop(text: string, sep: RegExp): string[] {
	const out: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === "(") depth++;
		else if (c === ")") depth--;
		else if (depth === 0 && sep.test(c)) {
			out.push(text.slice(start, i));
			start = i + 1;
		}
	}
	out.push(text.slice(start));
	return out.map((s) => s.trim()).filter((s) => s !== "");
}

/** `var(--name)` or `var(--name, fallback)`, read; null for anything else. */
export function readVar(text: string): { name: string; fallback?: string } | null {
	const t = text.trim();
	if (!t.startsWith("var(") || closing(t, 3) !== t.length) return null;
	const [name, ...rest] = splitTop(t.slice(4, -1), /,/);
	if (!name?.startsWith("--")) return null;
	return rest.length > 0 ? { name, fallback: rest.join(", ") } : { name };
}

export interface MixContext {
	/** A percentage held in a custom property, as a fraction; null if unknown. */
	percentOf?(name: string): number | null;
}

const fmt = (n: number) => String(Math.round(n * 10000) / 10000);
const atomic = (c: string) => readVar(c) !== null || /^[\w.-]+$/.test(c);
const term = (c: Channel) => (typeof c === "number" ? fmt(c) : atomic(c) ? c : `(${c})`);

function mul(a: Channel, b: Channel): Channel {
	if (typeof a === "number" && typeof b === "number") return a * b;
	if (a === 0 || b === 0) return 0;
	if (a === 1) return b;
	if (b === 1) return a;
	return `${term(a)} * ${term(b)}`;
}
function add(a: Channel, b: Channel): Channel {
	if (typeof a === "number" && typeof b === "number") return a + b;
	if (a === 0) return b;
	if (b === 0) return a;
	return `${term(a)} + ${term(b)}`;
}
function sub(a: Channel, b: Channel): Channel {
	if (typeof a === "number" && typeof b === "number") return a - b;
	if (b === 0) return a;
	return `${term(a)} - ${term(b)}`;
}
function div(a: Channel, b: Channel): Channel {
	if (typeof a === "number" && typeof b === "number") return b === 0 ? 0 : a / b;
	if (a === 0) return 0;
	if (b === 1) return a;
	return `${term(a)} / max(${term(b)}, 0.0001)`;
}

/** A custom property's channels, read through `var()`; a literal fallback stays one. */
export function varChannels(name: string, fallback?: string): Channels {
	const lit = fallback !== undefined ? parseColourLiteral(fallback) : null;
	const one = (key: (typeof CHANNEL_KEYS)[number], i: number) =>
		lit ? `var(${channelProp(name, key)}, ${fmt(lit[i])})` : `var(${channelProp(name, key)})`;
	return { r: one("r", 0), g: one("g", 1), b: one("b", 2), a: one("a", 3) };
}

/** A colour's channels: a literal, a custom property or a mix; null if none of those. */
export function channelsOf(colour: string, ctx: MixContext = {}): Channels | null {
	const t = colour.trim();
	const v = readVar(t);
	if (v) return varChannels(v.name, v.fallback);
	if (/^color-mix\(/i.test(t) && closing(t, 9) === t.length)
		return mixChannels(t.slice(10, -1), ctx);
	const lit = parseColourLiteral(t);
	return lit ? { r: lit[0], g: lit[1], b: lit[2], a: lit[3] } : null;
}

/**
 * A stop's percentage, as a fraction: a number, or an expression where it is
 * read from a custom property. Undefined where the token is not one.
 */
function readPercent(token: string, ctx: MixContext): Channel | undefined {
	if (/^[\d.]+%$/.test(token)) return Number.parseFloat(token) / 100;
	const v = readVar(token);
	if (v) {
		const known = ctx.percentOf?.(v.name);
		if (known != null) return known;
		if (v.fallback && /^[\d.]+%$/.test(v.fallback.trim()))
			return Number.parseFloat(v.fallback) / 100;
		// A var() that is not a known percentage is the colour.
		return undefined;
	}
	// calc(var(--fraction) * 100%): the canvas's tints, a fraction times a percentage.
	const scaled = /^calc\(\s*(var\([^()]*\))\s*\*\s*([\d.]+)%\s*\)$/.exec(token);
	if (scaled) {
		const k = Number.parseFloat(scaled[2]) / 100;
		return `min(1, ${k === 1 ? scaled[1] : `${scaled[1]} * ${fmt(k)}`})`;
	}
	return undefined;
}

/** `color-mix()`'s arguments, without the brackets, as channels. */
function mixChannels(args: string, ctx: MixContext): Channels | null {
	const parts = splitTop(args, /,/);
	if (parts.length !== 3 || !/^in\s/i.test(parts[0])) return null;
	const stops = parts.slice(1).map((stop) => {
		let p: Channel | null = null;
		const colour: string[] = [];
		for (const token of splitTop(stop, /\s/)) {
			const pct = readPercent(token, ctx);
			if (pct !== undefined && p === null) p = pct;
			else colour.push(token);
		}
		return { colour: channelsOf(colour.join(" "), ctx), p };
	});
	const [A, B] = stops;
	if (!A.colour || !B.colour) return null;
	let p = A.p;
	let q = B.p;
	if (p === null && q === null) p = q = 0.5;
	else if (p === null) p = sub(1, q as Channel);
	else if (q === null) q = sub(1, p);
	let scale = 1;
	if (typeof p === "number" && typeof q === "number") {
		const sum = p + q;
		if (sum <= 0) return null;
		scale = sum < 1 ? sum : 1;
		p /= sum;
		q /= sum;
	}
	return mix(A.colour, p as Channel, B.colour, q as Channel, scale);
}

function mix(A: Channels, p: Channel, B: Channels, q: Channel, scale: number): Channels {
	let a = add(mul(A.a, p), mul(B.a, q));
	if (scale !== 1) a = mul(a, scale);
	const channel = (key: "r" | "g" | "b"): Channel => {
		if (B.a === 0) return A[key];
		if (A.a === 0) return B[key];
		const sum = add(mul(mul(A[key], A.a), p), mul(mul(B[key], B.a), q));
		return div(sum, add(mul(A.a, p), mul(B.a, q)));
	};
	return { r: channel("r"), g: channel("g"), b: channel("b"), a };
}

/** One channel as a value a property takes. */
export function channelValue(c: Channel): string {
	if (typeof c === "number") return fmt(c);
	return readVar(c) ? c : `calc(${c})`;
}

/** Channels as an `rgb()` Chrome 103 reads. */
export function rgbOf(c: Channels): string {
	return `rgb(${channelValue(c.r)} ${channelValue(c.g)} ${channelValue(c.b)} / ${channelValue(c.a)})`;
}

/** Every `color-mix()` in a value written out as `rgb()`; null if one cannot be. */
export function lowerColorMix(value: string, ctx: MixContext = {}): string | null {
	let out = "";
	let at = 0;
	const re = /color-mix\(/gi;
	for (let m = re.exec(value); m; m = re.exec(value)) {
		if (m.index < at) continue;
		const end = closing(value, m.index + 9);
		if (end < 0) return null;
		const channels = channelsOf(value.slice(m.index, end), ctx);
		if (!channels) return null;
		out += value.slice(at, m.index) + rgbOf(channels);
		at = end;
		re.lastIndex = end;
	}
	return out + value.slice(at);
}

/** The custom properties a value's mixes read colours (not percentages) from. */
export function mixOperands(value: string, ctx: MixContext = {}): string[] {
	const names = new Set<string>();
	const re = /color-mix\(/gi;
	for (let m = re.exec(value); m; m = re.exec(value)) {
		const end = closing(value, m.index + 9);
		if (end < 0) break;
		for (const stop of splitTop(value.slice(m.index + 10, end - 1), /,/).slice(1)) {
			for (const token of splitTop(stop, /\s/)) {
				if (readPercent(token, ctx) !== undefined) continue;
				const v = readVar(token);
				if (v) names.add(v.name);
			}
		}
	}
	return [...names];
}

/**
 * The channel properties for every colour among these custom properties: a
 * literal's numbers, or a `var()`'s channels read through. What is not a
 * colour (a size, a fraction) gets none.
 */
export function colourChannelTokens(style: object): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [prop, value] of Object.entries(style)) {
		if (!prop.startsWith("--") || typeof value !== "string") continue;
		const v = readVar(value);
		const c = v ? varChannels(v.name, v.fallback) : channelsOf(value);
		if (!c) continue;
		for (const key of CHANNEL_KEYS) out[channelProp(prop, key)] = channelValue(c[key]);
	}
	return out;
}
