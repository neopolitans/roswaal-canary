/**
 * ColorGradingEffect's TonemapperPreset Retro: the place as Roblox drew it
 * before 2019, by the Creator Documentation's account of the two presets
 * (Default, the vivid, high-contrast curve the place is always drawn with;
 * Retro, the look from before it), its white fitted to Studio's capture of a
 * chart of greys (21 Dec 2026).
 *
 * The place is drawn through the display curve (webgpu.ts's display: the
 * ACES fit, then 2.2), so the composite takes each pixel back through that
 * curve's inverse, channel by channel, to the light it was, and shows that
 * light as the pre-2019 renderer did: no shoulder, clipped at white, then
 * 2.2. Mid-grey comes out brighter and the highlights blow out sooner; the
 * blacks stay black (TOE). Applied where the curve is, after the glow and before
 * ColorCorrection, which works on the display values.
 *
 * Default is the curve already drawn: nothing is done for it.
 */

/** The ACES fit's grey curve (webgpu.ts's curve): a, b, c, e, f of (x(x + a) - b) / (x(c x + e) + f). */
const A = 0.0245786;
const B = 0.000090537;
const C = 0.983729;
const E = 0.432951;
const F = 0.238081;
/** Where the curve's top is taken as reached: 8 bits cannot tell past it. */
const TOP = 0.999;
/** The light the curve shows as black from: its numerator's root. */
const FOOT = (-A + Math.sqrt(A * A + 4 * B)) / 2;
/**
 * Below this, before 2.2 (a display value of about 0.12), the light taken
 * back is let down to none at black: the curve shows all light up to FOOT
 * as black, and black stays black.
 */
const TOE = 0.01;

/** The light Retro shows as white: a white part's under an Ambient of 1, near enough. */
const WHITE = 1.4;

/** What the display curve shows a channel of light as, 0 to 1: webgpu.ts's display at an exposure of 0. */
export function shownLight(v: number): number {
	const x = Math.max(v, 0);
	const y = (x * (x + A) - B) / (x * (C * x + E) + F);
	return Math.min(1, Math.max(0, y)) ** (1 / 2.2);
}

/** A display value, 0 to 1, as Retro shows it: the same arithmetic as RETRO_WGSL and RETRO_GLSL, for tests. */
export function retroGrade(d: number): number {
	const y = Math.min(Math.max(d, 0) ** 2.2, TOP);
	const qa = y * C - 1;
	const qb = y * E - A;
	const qc = y * F + B;
	const x = (-qb - Math.sqrt(Math.max(qb * qb - 4 * qa * qc, 0))) / (2 * qa);
	const toe = x - FOOT * Math.max(0, 1 - y / TOE);
	return Math.min(1, Math.max(0, toe / WHITE)) ** (1 / 2.2);
}

const LITERAL = (v: number) => v.toPrecision(9);

/** retroGrade in WGSL: fn retroGrade(d: vec3f) -> vec3f. */
export const RETRO_WGSL = /* wgsl */ `
// ColorGradingEffect's Retro (colorGrading.ts): the display curve undone, then clipped at white.
fn retroGrade(d: vec3f) -> vec3f {
	let y = min(pow(max(d, vec3f(0.0)), vec3f(2.2)), vec3f(${LITERAL(TOP)}));
	let qa = y * ${LITERAL(C)} - 1.0;
	let qb = y * ${LITERAL(E)} - ${LITERAL(A)};
	let qc = y * ${LITERAL(F)} + ${LITERAL(B)};
	let x = (-qb - sqrt(max(qb * qb - 4.0 * qa * qc, vec3f(0.0)))) / (2.0 * qa);
	let toe = x - ${LITERAL(FOOT)} * max(vec3f(0.0), 1.0 - y / ${LITERAL(TOE)});
	return pow(clamp(toe / ${LITERAL(WHITE)}, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}
`;

/** retroGrade in GLSL: vec3 retroGrade(vec3 d). */
export const RETRO_GLSL = `
// ColorGradingEffect's Retro (colorGrading.ts): the display curve undone, then clipped at white.
vec3 retroGrade(vec3 d) {
	vec3 y = min(pow(max(d, vec3(0.0)), vec3(2.2)), vec3(${LITERAL(TOP)}));
	vec3 qa = y * ${LITERAL(C)} - 1.0;
	vec3 qb = y * ${LITERAL(E)} - ${LITERAL(A)};
	vec3 qc = y * ${LITERAL(F)} + ${LITERAL(B)};
	vec3 x = (-qb - sqrt(max(qb * qb - 4.0 * qa * qc, vec3(0.0)))) / (2.0 * qa);
	vec3 toe = x - ${LITERAL(FOOT)} * max(vec3(0.0), 1.0 - y / ${LITERAL(TOE)});
	return pow(clamp(toe / ${LITERAL(WHITE)}, vec3(0.0), vec3(1.0)), vec3(1.0 / 2.2));
}
`;

/** Where POST's ColorCorrection starts: Retro goes before it, as in webgl2.ts's FS_COMPOSITE. */
const WGSL_MARK = "\t// ColorCorrection on the display values, as fitted to Studio's captures:";

/**
 * POST (webgpu.ts) with Retro laid before its ColorCorrection, for a
 * pipeline of its own made only when a place has Retro on: POST itself is
 * left as it was, to the character.
 */
export function withRetroWgsl(post: string): string {
	if (!post.includes(WGSL_MARK)) throw new Error("POST's ColorCorrection is not as kept");
	return `${post.replace(WGSL_MARK, () => `\tc = retroGrade(c);\n${WGSL_MARK}`)}${RETRO_WGSL}`;
}
