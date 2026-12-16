/**
 * The 1.2.0 layout is canary's alone, since canary.378.
 *
 * Settings offers it only in a canary build, but a stored choice was read in
 * any build, and the daemon serves stable and canary from the same address: a
 * stable build would have opened in the 1.2.0 layout with no switch to turn it
 * off. The tests run as a stable build (`ROSWAAL_CHANNEL` unset), so a stored
 * choice must not turn it on here.
 */

import { afterEach, describe, expect, it } from "vitest";

import { IS_CANARY } from "../src/app/channel.js";
import { readPreferences } from "../src/app/preferences.js";

describe("the 1.2.0 layout in a stable build", () => {
	const original = globalThis.localStorage;
	afterEach(() => {
		Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
	});
	const stored = (value: unknown) =>
		Object.defineProperty(globalThis, "localStorage", {
			value: { getItem: () => JSON.stringify(value), setItem: () => {}, removeItem: () => {} },
			configurable: true,
		});

	it("is a stable build under test", () => {
		expect(IS_CANARY).toBe(false);
	});

	it("stays off when a canary build stored it on", () => {
		stored({ nextLayout: true });
		expect(readPreferences().nextLayout).toBe(false);
	});

	it("stays off with nothing stored", () => {
		stored({});
		expect(readPreferences().nextLayout).toBe(false);
	});
});
