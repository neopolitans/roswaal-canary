/**
 * The theme editor by what it says and keeps: how a colour reads and what
 * mends it, fonts that are missing or too wide, Cancel after a reload, and the
 * Themes page to somebody who cannot see a picture of one.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { keepTheme, ownThemes } from "../src/app/ownThemes.js";
import { DEFAULTS, readPreferences, writePreferences } from "../src/app/preferences.js";
import { BROUGHT, familyOf, missingFonts, missingSaid, stackOf } from "../src/app/themeFonts.js";
import { lostWires, readingOf } from "../src/app/themeReads.js";
import { ThemeCards } from "../src/app/themesPage.jsx";
import { CARRIED_LICENCES } from "../src/core/licenceData.js";
import { copyOf, type OwnTheme, paletteIn, paletteOf } from "../src/core/ownTheme.js";
import { BUILTIN_THEMES } from "../src/core/themeData.js";

const theme = (name: string) => BUILTIN_THEMES.find((t) => t.name === name)!;
const own = (more: Partial<OwnTheme> = {}): OwnTheme => ({
	...copyOf(theme("Aemoria"), "a1", "Night boats"),
	...more,
});

class Kept {
	map = new Map<string, string>();
	get length() {
		return this.map.size;
	}
	key(i: number) {
		return [...this.map.keys()][i] ?? null;
	}
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
}
let local = new Kept();
let session = new Kept();
beforeEach(() => {
	local = new Kept();
	session = new Kept();
	vi.stubGlobal("localStorage", local);
	vi.stubGlobal("sessionStorage", session);
	vi.stubGlobal("dispatchEvent", () => true);
	vi.stubGlobal("StorageEvent", Event);
});
afterEach(() => vi.unstubAllGlobals());

describe("how a colour reads", () => {
	it("is said against the worst of what it stands on, and mended only as far as it must be", () => {
		const good = paletteOf(own());
		expect(readingOf("text", good)?.mended).toBeNull();
		const pale = { ...good, text: "#6f8b9d" };
		const read = readingOf("text", pale)!;
		expect(read.ratio).toBeLessThan(4.5);
		expect(readingOf("text", { ...pale, text: read.mended! })).toMatchObject({ mended: null });
		expect(readingOf("text", { ...pale, text: read.mended! })!.ratio).toBeLessThan(4.7);
		// A line is not read, so nothing is said of it.
		expect(readingOf("border", good)).toBeNull();
	});

	it("names the wires a ground swallows, and none on the themes Roswaal has", () => {
		expect(lostWires("#8fbf3f")).toContain("Number");
		for (const one of BUILTIN_THEMES)
			if (!one.look) expect(lostWires(paletteIn(one).canvas), one.name).toEqual([]);
	});
});

describe("fonts", () => {
	it("are said to be missing, with what is used instead", () => {
		// Nothing is drawn here, so that no font of a device is.
		const [one] = missingFonts({ ui: { name: "Cinzel", instead: "Montserrat" } });
		expect(missingSaid(one)).toBe("Cinzel isn’t on this device. Montserrat is used.");
		expect(missingSaid(missingFonts({ code: { name: "Cinzel", instead: "Papyrus" } })[0])).toBe(
			"Cinzel isn’t on this device. Roswaal’s own font is used.",
		);
		expect(missingFonts({ ui: { name: "Source Serif 4" } })).toEqual([]);
	});

	it("always end in the device's own, whatever a theme names", () => {
		expect(stackOf("ui", { name: "Cinzel", instead: "Montserrat" }).stack).toBe(
			'"Cinzel", "Roswaal Montserrat", "Segoe UI", system-ui, -apple-system, sans-serif',
		);
		expect(familyOf('X"; } body { display: none')).toBe('"serif"');
	});

	it("that come with Roswaal are four, each with its file, its face and its licence", () => {
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		expect(BROUGHT).toHaveLength(4);
		for (const { name } of BROUGHT) {
			const file = new RegExp(
				`font-family: "Roswaal ${name}";\\s+src: url\\("\\.(/fonts/[^"]+)"`,
			).exec(css)?.[1];
			const bytes = readFileSync(new URL(`../src/app${file}`, import.meta.url));
			expect(bytes.subarray(0, 4).toString()).toBe("wOF2");
			expect(bytes.length).toBeLessThan(60_000);
			// The one with wide letters is drawn smaller, so that nothing is cut off.
			const face = css.slice(css.indexOf(`font-family: "Roswaal ${name}"`)).split("}")[0];
			expect(face.includes("size-adjust"), name).toBe(name === "Montserrat");
			const licence = CARRIED_LICENCES.find((one) => one.name === name);
			expect(licence).toMatchObject({ spdx: "OFL-1.1" });
			expect(licence?.text).not.toMatch(/with Reserved Font Name/i);
		}
	});
});

describe("editing", () => {
	/** The module as a page that has just loaded has it. */
	const page = async () => {
		vi.resetModules();
		return import("../src/app/themeEditing.js");
	};

	it("goes back with Cancel to the theme and the choice there were, after a reload too", async () => {
		keepTheme(own());
		writePreferences({ ...DEFAULTS, theme: "Nord" });
		const before = local.getItem("roswaal.themes");
		(await page()).editTheme(ownThemes()[0], false);
		expect(readPreferences().theme).toBe("own:a1");
		keepTheme(own({ name: "Changed", hand: { danger: "#ff0000" } }));

		(await page()).cancelEditing();
		expect(local.getItem("roswaal.themes")).toBe(before);
		expect(readPreferences().theme).toBe("Nord");
		expect(local.getItem("roswaal.themeEditing")).toBeNull();
	});

	it("takes a copy just made away again", async () => {
		writePreferences({ ...DEFAULTS, theme: null });
		const { editTheme, cancelEditing } = await page();
		expect(editTheme(own(), true)).toBe(true);
		expect(ownThemes()).toHaveLength(1);
		cancelEditing();
		expect(ownThemes()).toEqual([]);
		expect(readPreferences().theme).toBeNull();
	});

	it("goes back to the same beginning when it is taken up again elsewhere", async () => {
		keepTheme(own());
		(await page()).editTheme(own(), false);
		keepTheme(own({ name: "Half done" }));
		// Another window, or this one closed and opened: nothing is open there by itself.
		vi.stubGlobal("sessionStorage", new Kept());
		const { editTheme, cancelEditing, readEditing } = await page();
		editTheme(own({ name: "Half done" }), false);
		expect(readEditing()?.before?.name).toBe("Night boats");
		cancelEditing();
		expect(ownThemes()[0].name).toBe("Night boats");
	});

	it("says so where the browser will not keep a theme", async () => {
		local.setItem = () => {
			throw new Error("full");
		};
		const { editTheme, readEditing } = await page();
		expect(editTheme(own(), true)).toBe(false);
		expect(readEditing()).toBeNull();
	});
});

describe("the Themes page", () => {
	const html = () =>
		renderToStaticMarkup(
			createElement(ThemeCards, {
				prefs: { ...DEFAULTS, theme: "own:a1" },
				onPrefs: () => {},
				onClose: () => {},
			}),
		);

	it("names every theme, says which is worn, and has the Classic ones by name", () => {
		keepTheme(own({ name: "<img src=x onerror=alert(1)>" }));
		const page = html();
		for (const name of [
			"Match System",
			"Match High Contrast",
			"Match Classic System",
			"Harbour High Contrast",
			"Classic Day",
			"Classic Night",
		])
			expect(page).toContain(`>${name}</span>`);
		expect(page.match(/aria-pressed="true"/g)).toHaveLength(1);
		expect(page).toMatch(/aria-pressed="true"[^>]*>.*?&lt;img src=x onerror=alert\(1\)&gt;/);
		expect(page).not.toContain("<img");
		expect(page).toContain('aria-label="Make a copy of Nord"');
	});

	it("says how to begin where there is none of one's own", () => {
		expect(html()).toContain("Press Make a Copy on a theme below");
	});
});
