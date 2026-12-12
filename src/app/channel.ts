/**
 * Stable, or the canary.
 *
 * A second axis, not a variation on what serves the bundle. `IS_STATIC_HOST`
 * says what is serving it — the daemon or a static host — and the channel says
 * which line of development produced it. The two are independent: there is a
 * canary daemon build and a canary hosted build, and both are canary.
 *
 * Apart from `pages.ts` because it reads nothing at load but its `define`:
 * preferences ask it, and are loaded where the page's base URL is not.
 */

/**
 * Which line of development this bundle is from. Set by `define` in both Vite
 * configs, from `ROSWAAL_CHANNEL`.
 */
declare const __ROSWAAL_CHANNEL__: Channel;

export type Channel = "stable" | "canary";

export const CHANNEL: Channel = __ROSWAAL_CHANNEL__;

/** True when this build is not from the stable line. */
export const IS_CANARY: boolean = __ROSWAAL_CHANNEL__ === "canary";
