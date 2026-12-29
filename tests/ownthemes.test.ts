/**
 * Whose colours are whose: somebody new starts with Harbour and Aemoria, and
 * whoever used Roswaal before keeps what they had, to the last colour. And
 * themes people make: how the rest follows three colours, and that one from a
 * file is colours and names, whatever else is written in it.
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { keepTheme, OWN_THEMES_KEY, ownThemes } from "../src/app/ownThemes.js";
import {
	BY_DAY_AND_NIGHT,
	CONTRAST_BY_DAY_AND_NIGHT,
	NEWCOMER_KEY,
	readPreferences,
} from "../src/app/preferences.js";
import { findTheme, PAIRS } from "../src/app/theme.js";
import { themeChoices } from "../src/app/themeChoices.js";
import {
	ANY_ROLES,
	cleanName,
	cleanOwn,
	copyOf,
	FILE_MOST,
	freeThemeName,
	NAME_LONGEST,
	type OwnTheme,
	paletteIn,
	paletteOf,
	readThemeFile,
	THEME_KIND,
	themeFile,
	themeOfOwn,
	workedOut,
} from "../src/core/ownTheme.js";
import { contrast, HEX, themeTokens, validateTheme } from "../src/core/theme.js";
import { BUILTIN_THEMES } from "../src/core/themeData.js";

const stored = (file: string) =>
	JSON.parse(readFileSync(new URL(`./storage/${file}.json`, import.meta.url), "utf8"));

/** A browser's storage, as `localStorage` answers. */
function storageOf(held: Record<string, string> = {}): Storage {
	const map = new Map(Object.entries(held));
	return {
		get length() {
			return map.size;
		},
		key: (i) => [...map.keys()][i] ?? null,
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
		clear: () => map.clear(),
	};
}
let night = false;
const at = (held?: Record<string, string>) => vi.stubGlobal("localStorage", storageOf(held));
beforeEach(() => {
	night = false;
	at();
	vi.stubGlobal("matchMedia", () => ({ matches: night, addEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("somebody new", () => {
	it("starts with Harbour by day and Aemoria by night", () => {
		const { theme } = readPreferences();
		expect(theme).toBe(BY_DAY_AND_NIGHT);
		expect(findTheme(theme)?.name).toBe("Harbour");
		night = true;
		expect(findTheme(theme)?.name).toBe("Aemoria");
	});

	it("is still new at the next visit, when other things have been stored", () => {
		readPreferences();
		localStorage.setItem("roswaal.legal.seen", "terms");
		expect(localStorage.getItem(NEWCOMER_KEY)).toBe("1");
		expect(readPreferences().theme).toBe(BY_DAY_AND_NIGHT);
	});

	it("keeps Classic System once it is picked", () => {
		readPreferences();
		localStorage.setItem("roswaal.preferences", JSON.stringify({ theme: null }));
		expect(readPreferences().theme).toBeNull();
	});

	it("is what a browser that refuses storage is taken for", () => {
		vi.stubGlobal("localStorage", {
			get length(): number {
				throw new Error("refused");
			},
			getItem() {
				throw new Error("refused");
			},
		});
		expect(readPreferences().theme).toBe(BY_DAY_AND_NIGHT);
	});
});

describe.each(["1.0.3", "rc.32"])("whoever used %s, by what it really stored", (version) => {
	const visits: Record<string, Record<string, string>> = stored(version);

	it.each(["opened", "read", "Follow the system"])("keeps the stylesheet's own: %s", (visit) => {
		at(visits[visit]);
		expect(readPreferences().theme).toBeNull();
		expect(findTheme(readPreferences().theme)).toBeUndefined();
		// And at the next visit too.
		expect(readPreferences().theme).toBeNull();
		expect(localStorage.getItem(NEWCOMER_KEY)).toBeNull();
	});

	it.each([
		["Roswaal Dark", "Classic Night"],
		["Roswaal Light", "Classic Day"],
		["Nord", "Nord"],
	])("keeps %s, to the last colour", (then, now) => {
		at(visits[then]);
		const theme = findTheme(readPreferences().theme);
		expect(theme?.name).toBe(now);
		const was = stored("themes-1.0.3")[then];
		expect({ colors: theme?.colors, code: theme?.code }).toEqual(was);
		// The words on its buttons were white, and still are.
		if (then !== "Nord") expect(themeTokens(theme!)["--on-accent"]).toBe("#ffffff");
	});
});

describe("words on the accent", () => {
	it("can be read in every theme but the Classic ones, which keep their white", () => {
		for (const theme of BUILTIN_THEMES) {
			if (theme.look) continue; // Its own section of the stylesheet says.
			const words = themeTokens(theme)["--on-accent"];
			if (theme.name.startsWith("Classic")) expect(words).toBe("#ffffff");
			else expect(contrast(words, theme.colors.accent), theme.name).toBeGreaterThanOrEqual(4.4);
		}
	});
});

const nord = () => copyOf(BUILTIN_THEMES.find((t) => t.name === "Nord")!, "a1", "Harbour at six");

describe("a copy", () => {
	it("is the same to the last colour until something is changed", () => {
		for (const theme of BUILTIN_THEMES)
			expect(paletteOf(copyOf(theme, "a", "b")), theme.name).toEqual(paletteIn(theme));
	});

	it("says what it came from and whose that is, however often it is copied", () => {
		expect(nord().madeFrom).toBe("Nord, by Sven Greb (MIT)");
		expect(copyOf(themeOfOwn(nord()), "a2", "Another").madeFrom).toBe("Nord, by Sven Greb (MIT)");
	});

	it("has the rest follow the three, and keeps what was set by hand", () => {
		const own: OwnTheme = {
			...nord(),
			three: { ground: "#2e4034", text: "#eceff4", accent: "#88c0d0" },
			hand: { danger: "#ff0000" },
		};
		const [was, now] = [paletteIn(BUILTIN_THEMES.find((t) => t.name === "Nord")!), paletteOf(own)];
		expect([now.panel, now.text, now.accent, now.danger]).toEqual([
			"#2e4034",
			"#eceff4",
			"#88c0d0",
			"#ff0000",
		]);
		for (const role of ["app", "canvas", "input", "nodeBody", "border"] as const)
			expect(now[role], role).not.toBe(was[role]);
	});

	it("can be read whichever ground, text and accent are picked", () => {
		let seed = 7;
		const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		const hex = (from: number, to: number) =>
			`#${[0, 1, 2]
				.map(() =>
					Math.round((from + next() * (to - from)) * 255)
						.toString(16)
						.padStart(2, "0"),
				)
				.join("")}`;
		for (let i = 0; i < 400; i++) {
			const dark = next() < 0.5;
			const three = {
				ground: dark ? hex(0.02, 0.24) : hex(0.86, 1),
				text: dark ? hex(0.85, 1) : hex(0, 0.2),
				accent: dark ? hex(0.6, 0.95) : hex(0.05, 0.4),
			};
			for (const from of ["Nord", "Classic Day"]) {
				const copy = copyOf(BUILTIN_THEMES.find((t) => t.name === from)!, "a", "b");
				expect(validateTheme(themeOfOwn({ ...copy, three }), JSON.stringify(three))).toEqual([]);
			}
			for (const colour of Object.values(workedOut(three))) expect(colour).toMatch(HEX);
		}
	});
});

describe("one's own themes in this browser", () => {
	it("are kept, found by a preference and listed ahead of Roswaal's", () => {
		expect(keepTheme(nord())).toBe(true);
		expect(findTheme("own:a1")?.name).toBe("Harbour at six");
		expect(themeChoices()[0]).toEqual({
			key: "own:a1",
			name: "Harbour at six",
			what: "Made from Nord, by Sven Greb (MIT)",
		});
		expect(themeChoices().map((c) => c.name)).toContain("Match Classic System");
		// One that is gone leaves the page in Classic System.
		expect(findTheme("own:gone")).toBeUndefined();
	});

	it("survive a stored list that is damaged, and lose only what is", () => {
		const good = nord();
		at({ [OWN_THEMES_KEY]: JSON.stringify([{ id: "x" }, null, 4, good, { ...good, base: {} }]) });
		expect(ownThemes()).toEqual([good]);
		at({ [OWN_THEMES_KEY]: "[{" });
		expect(ownThemes()).toEqual([]);
	});

	it("has High Contrast by day and by night, its words at 7 to 1", () => {
		const words = (name: string) => {
			const { colors } = findTheme(name) ?? expect.fail(name);
			const grounds = [colors.app, colors.panel, colors.canvas, colors.input, colors.nodeBody];
			return [colors.text, colors.subText, colors.dimText, colors.accent].map((word) =>
				Math.min(...grounds.map((ground) => contrast(word, ground))),
			);
		};
		for (const { day, night } of Object.values(PAIRS))
			for (const name of [day, night]) expect(findTheme(name)?.name).toBe(name);
		expect(findTheme(CONTRAST_BY_DAY_AND_NIGHT)?.name).toMatch(/High Contrast$/);
		for (const least of words("Harbour High Contrast")) expect(least).toBeGreaterThanOrEqual(7);
		// The quietest words of plain Harbour are at the usual mark, and quieter than the next.
		const [, second, third] = words("Harbour");
		expect(third).toBeGreaterThanOrEqual(4.5);
		expect(second).toBeGreaterThan(third + 1);
		// Her accent is a sign's colour, and reads so on all but the lightest of her grounds.
		const [text, quieter, quietest, accent] = words("Aemoria High Contrast");
		for (const least of [text, quieter, quietest]) expect(least).toBeGreaterThanOrEqual(6.95);
		expect(accent).toBeGreaterThan(words("Aemoria")[3]);
	});

	it("take a name that is free", () => {
		expect(freeThemeName("Harbour", ["harbour", "Harbour 2"])).toBe("Harbour 3");
	});
});

describe("a theme's file", () => {
	const read = (more: object, colours: object = {}) => {
		const { colors, code } = themeOfOwn(nord());
		return readThemeFile(
			JSON.stringify({
				kind: THEME_KIND,
				name: "One",
				colors: { ...colors, ...colours },
				code,
				...more,
			}),
			"b2",
		);
	};
	const taken = (more: object, colours?: object) => {
		const out = read(more, colours);
		if (!out.ok) throw new Error(out.error);
		return out;
	};

	it("comes back as it went", () => {
		const own: OwnTheme = {
			...nord(),
			three: { ground: "#152e44", text: "#e1ebf0", accent: "#69b1c4" },
			fonts: { ui: { name: "Verdana", instead: "Source Serif 4" } },
		};
		const { name, text } = themeFile(own, "1.1.0");
		expect(name).toBe("harbour-at-six.roswaal-theme.json");
		expect(text).not.toMatch(/https?:|\/\/|url\(/);
		const back = readThemeFile(text, "c3");
		if (!back.ok) throw new Error(back.error);
		expect(back).toMatchObject({ left: [], missing: 0 });
		expect(back.own).toMatchObject({
			id: "c3",
			name: own.name,
			madeFrom: own.madeFrom,
			fonts: own.fonts,
		});
		expect(paletteOf(back.own)).toEqual(paletteOf(own));
	});

	it("is refused where it is no theme, or too large", () => {
		for (const text of ["", "{", "[]", "null", '"x"', "{}", '{"kind":"roswaal-settings-profile"}'])
			expect(readThemeFile(text, "b").ok, text).toBe(false);
		expect(readThemeFile(`{"kind":"${THEME_KIND}"}`, "b").ok).toBe(false);
		expect(readThemeFile(" ".repeat(FILE_MOST + 1), "b")).toMatchObject({ ok: false });
	});

	it("gives colours and nothing else, whatever a colour says it is", () => {
		const nasty = [
			"url(https://example.com/a.png)",
			"red; background: url(//example.com)",
			"#123456;}body{display:none",
			"var(--x)",
			"#12345",
			"#1234567",
			"expression(alert(1))",
			["#123456"],
			{ toString: "#123456" },
			null,
		];
		for (const value of nasty) {
			const { own, missing } = taken({}, { danger: value });
			expect(missing).toBe(1);
			for (const role of ANY_ROLES) expect(own.base[role]).toMatch(HEX);
			for (const token of Object.values(themeTokens(themeOfOwn(own))))
				expect(token).not.toMatch(/url|expression|[{};]|\/\//);
		}
		// Of the three the rest go by, none can be guessed.
		expect(read({}, { panel: "url(x)" }).ok).toBe(false);
	});

	it("gives no font that could end its name, load anything or be more than a name", () => {
		const bad = [
			'X"; src: url(//example.com/x.woff2)',
			"X\\27",
			"url(x)",
			"a{}",
			"X;Y",
			"X/Y",
			"<b>",
			"x".repeat(200) + ";",
			"",
			7,
			{ name: "X" },
		];
		for (const name of bad) {
			const { own, left } = taken({
				fonts: { ui: { name, instead: name }, evil: { name: "Georgia" } },
			});
			if (own.fonts.ui) expect(own.fonts.ui.name).toMatch(/^x{60}$/);
			else expect(left).toContain("ui");
			expect(left).toContain("evil");
		}
		expect(
			taken({ fonts: { ui: { name: "Noto Sans 日本語" }, code: { name: "O'Hara Mono" } } }).own
				.fonts,
		).toEqual({
			ui: { name: "Noto Sans 日本語" },
			code: { name: "O'Hara Mono" },
		});
	});

	it("says what it left out, in plain and short words, and takes no address", () => {
		const out = taken({
			source: "https://example.com",
			script: "alert(1)",
			["<img src=x onerror=alert(1)>".repeat(9)]: 1,
			look: "four-colours",
		});
		expect(out.left).toEqual(["source", "script", "<img src=x onerror=alert", "look"]);
		expect(JSON.stringify(out.own)).not.toMatch(/example|alert|four-colours/);
	});

	it("cannot reach the objects it is read into", () => {
		const text = `{"kind":"${THEME_KIND}","name":"One","__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"colors":{"__proto__":{"panel":"#000000"},"panel":"#101010","text":"#eeeeee","accent":"#88c0d0"},"code":{},"fonts":{"__proto__":{"ui":{"name":"Georgia"}},"constructor":{"name":"Georgia"}}}`;
		const out = readThemeFile(text, "b");
		if (!out.ok) throw new Error(out.error);
		expect(out.own.base.panel).toBe("#101010");
		expect(out.own.fonts).toEqual({});
		expect(({} as { polluted?: number }).polluted).toBeUndefined();
		expect(cleanOwn(JSON.parse(`{"__proto__":${JSON.stringify(nord())}}`))).toBeNull();
	});

	it("has a name of plain text on one line, and never none", () => {
		expect(taken({ name: "  A\u202e\n\tb\u0000 " }).own.name).toBe("A b");
		expect(taken({ name: "n".repeat(5000) }).own.name).toHaveLength(NAME_LONGEST);
		expect(taken({ name: { a: 1 } }).own.name).toBe("A theme");
		expect(cleanName("<b>Bold</b>")).toBe("<b>Bold</b>");
	});
});
