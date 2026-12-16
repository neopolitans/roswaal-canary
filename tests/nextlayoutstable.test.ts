/**
 * The 1.2.0 layout is canary's alone, since canary.378.
 *
 * Settings offers it only in a canary build, but a stored choice was read in
 * any build, and the daemon serves stable and canary from the same address: a
 * stable build would have opened in the 1.2.0 layout with no switch to turn it
 * off.
 */

import { afterEach, describe, expect, it } from "vitest";

import { IS_CANARY } from "../src/app/channel.js";
import { readPreferences } from "../src/app/preferences.js";

describe("the 1.2.0 layout by channel", () => {
	const original = globalThis.localStorage;
	afterEach(() => {
		Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
	});
	const stored = (value: unknown) =>
		Object.defineProperty(globalThis, "localStorage", {
			value: { getItem: () => JSON.stringify(value), setItem: () => {}, removeItem: () => {} },
			configurable: true,
		});

	// The suite runs as whichever channel built it: stable locally, canary in
	// the canary repository's checks. Each is held to its own rule.
	it.runIf(!IS_CANARY)("stays off in a stable build, even stored on by a canary one", () => {
		stored({ nextLayout: true });
		expect(readPreferences().nextLayout).toBe(false);
		stored({});
		expect(readPreferences().nextLayout).toBe(false);
	});

	it.runIf(IS_CANARY)("follows the stored choice in a canary build, on by default", () => {
		stored({ nextLayout: false });
		expect(readPreferences().nextLayout).toBe(false);
		stored({});
		expect(readPreferences().nextLayout).toBe(true);
	});
});
