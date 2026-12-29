/** Getting Started: who it comes to and when, and the light a pair of themes is worn in. */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPreferences } from "../src/app/preferences.js";
import {
	offerStart,
	onStartCard,
	rememberStartCard,
	setStartCard,
	settleStartCard,
	startCardDue,
	startCardOpen,
	startWays,
} from "../src/app/startCard/whenShown.js";
import { findTheme, isPair } from "../src/app/theme.js";

const store = (kept: Record<string, string> = {}) => ({
	kept,
	getItem: (key: string) => kept[key] ?? null,
	setItem: (key: string, value: string) => void (kept[key] = value),
});

describe("when it is shown", () => {
	it("comes to somebody new, once", () => {
		const s = store();
		settleStartCard(s);
		expect(startCardDue(s)).toBe(true);
		rememberStartCard(s);
		settleStartCard(s);
		expect(startCardDue(s)).toBe(false);
	});
	it("does not come to whoever has used Roswaal, nor where nothing can be kept", () => {
		const s = store({ "roswaal.legal.seen": "terms 1; privacy 1; x" });
		settleStartCard(s);
		expect(startCardDue(s)).toBe(false);
		const refuses = {
			getItem: () => {
				throw new Error("no");
			},
			setItem: () => {
				throw new Error("no");
			},
		};
		expect(() => settleStartCard(refuses)).not.toThrow();
		expect(startCardDue(refuses)).toBe(false);
	});
	it("opens when it is asked for, and has what it can do from whoever holds the project", () => {
		const heard = vi.fn();
		const deaf = onStartCard(heard);
		setStartCard(true);
		setStartCard(true);
		expect(startCardOpen()).toBe(true);
		expect(heard).toHaveBeenCalledTimes(1);
		setStartCard(false);
		deaf();
		const ways = { newProject: vi.fn(), projects: vi.fn(), settings: vi.fn() };
		const gone = offerStart(ways);
		expect(startWays()).toBe(ways);
		gone();
		expect(startWays()).toBeNull();
	});
});

describe("the light of a pair of themes", () => {
	let kept: ReturnType<typeof store>;
	beforeEach(() => {
		kept = store();
		vi.stubGlobal("localStorage", kept);
		vi.stubGlobal("matchMedia", () => ({ matches: true }));
	});
	afterEach(() => vi.unstubAllGlobals());
	const light = (themeLight?: string) =>
		kept.setItem("roswaal.preferences", JSON.stringify({ theme: null, themeLight }));

	it("is the device's, or the one that is chosen", () => {
		const pair = "Harbour and Aemoria";
		light();
		expect(findTheme(pair)?.name).toBe("Aemoria");
		light("day");
		expect(findTheme(pair)?.name).toBe("Harbour");
		light("night");
		expect(findTheme(`${pair}, High Contrast`)?.name).toBe("Aemoria High Contrast");
	});
	it("is so for the classic two as well, which are the stylesheet's while they go by the device", () => {
		light();
		expect(findTheme(null)).toBeUndefined();
		light("day");
		expect(findTheme(null)?.name).toBe("Classic Day");
		light("night");
		expect(findTheme(null)?.name).toBe("Classic Night");
	});
	it("changes nothing of a theme by itself, and is the device's where it is not one", () => {
		light("day");
		expect(findTheme("Aemoria")?.name).toBe("Aemoria");
		expect([isPair(null), isPair("Harbour and Aemoria"), isPair("Aemoria")]).toEqual([
			...[true, true, false],
		]);
		light("noon");
		expect(readPreferences().themeLight).toBe("device");
	});
});

it("credits who made her, by both names", () => {
	const card = readFileSync(new URL("../src/app/startCard/StartCard.tsx", import.meta.url), "utf8");
	expect(card).toContain("Aemoria, by MayLizbeth and Claude");
});
