/**
 * Colours set from script, for browsers without `color-mix()` (Chrome 103 on a
 * Chromebook past its updates). The stylesheet's fallbacks mix channels, which
 * the build writes for its own colours (`src/build/legacyCss.ts`); a colour set
 * on an element here needs its channels set beside it.
 */

import { colourChannelTokens } from "../core/legacyColour.js";

export const NEEDS_CHANNELS =
	typeof CSS !== "undefined" &&
	typeof CSS.supports === "function" &&
	!CSS.supports("color", "color-mix(in srgb, red, red)");

/** The style, with each custom colour's channels added where the browser needs them. */
export function mixable<T extends object>(style: T): T {
	return NEEDS_CHANNELS ? { ...style, ...colourChannelTokens(style) } : style;
}
