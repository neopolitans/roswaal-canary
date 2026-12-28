/**
 * The fonts a theme names, on this device: which of them are here, what is
 * used where one is not, and how the page is told.
 *
 * A theme names a font and never carries one. Four come with Roswaal, fetched
 * only when a theme uses them; any other is the device's own. A wide one is
 * drawn a little smaller, so that what fits in Roswaal's own font fits in it:
 * rows have fixed heights, and a node's size is worked out from numbers that
 * the compiler and the docs use too (`core/nodeMetrics.ts`), so a node cannot
 * grow for a font. The font is fitted to it instead.
 */

import { cleanFont } from "../core/ownTheme.js";
import { FONT_USES, type FontUse, type ThemeFont, type ThemeFonts } from "../core/theme.js";

/** What Roswaal is written in where a theme says nothing. */
const USUAL: Record<FontUse, string> = {
	ui: '"Segoe UI", system-ui, -apple-system, sans-serif',
	node: '"Segoe UI", system-ui, -apple-system, sans-serif',
	code: '"Cascadia Mono", Consolas, ui-monospace, monospace',
};

/** The fonts that come with Roswaal: `src/app/fonts/`, by the faces `theme.css` names. */
export const BROUGHT: readonly { name: string; code?: true }[] = [
	{ name: "Atkinson Hyperlegible Next" },
	{ name: "Montserrat" },
	{ name: "Source Serif 4" },
	{ name: "JetBrains Mono", code: true },
];
const isBrought = (name: string) => BROUGHT.some((one) => one.name === name);

/** Well-known fonts of the systems Roswaal runs on: those really here are offered. */
const WELL_KNOWN = [
	"Arial",
	"Avenir Next",
	"Bahnschrift",
	"Calibri",
	"Candara",
	"Comic Sans MS",
	"Constantia",
	"Corbel",
	"DejaVu Sans",
	"Futura",
	"Georgia",
	"Gill Sans",
	"Helvetica Neue",
	"Hoefler Text",
	"Noto Sans",
	"Optima",
	"Palatino",
	"Palatino Linotype",
	"Roboto",
	"Segoe Print",
	"Segoe UI",
	"Tahoma",
	"Times New Roman",
	"Trebuchet MS",
	"Ubuntu",
	"Verdana",
];
const WELL_KNOWN_CODE = [
	"Cascadia Code",
	"Cascadia Mono",
	"Consolas",
	"Courier New",
	"DejaVu Sans Mono",
	"Fira Code",
	"Menlo",
	"Monaco",
	"Roboto Mono",
	"Source Code Pro",
	"Ubuntu Mono",
];

let pen: CanvasRenderingContext2D | null | undefined;
/** How wide a text is in a CSS font family, or 0 where nothing can be measured. */
function widthIn(family: string, text: string): number {
	pen ??=
		typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
	if (!pen) return 0;
	pen.font = `72px ${family}`;
	return pen.measureText(text).width;
}

/** Letters whose widths differ much from font to font. */
const TELLING = "mmmWWWiiil10O@#gßÆ";
/**
 * Whether a font is on this device: drawn with one stand-in behind it and then
 * with another, it is as wide both times only if neither was needed.
 */
export function isHere(name: string): boolean {
	if (isBrought(name)) return true;
	const one = widthIn(`"${name}", monospace`, TELLING);
	return one > 0 && Math.abs(one - widthIn(`"${name}", serif`, TELLING)) < 0.01;
}

/** Whether every letter of a font is as wide as the next, as code needs. */
export const isEven = (family: string): boolean =>
	Math.abs(widthIn(family, "iiiiiiii") - widthIn(family, "MMMMMMMM")) < 0.5;

/** The fonts to pick from for a use, those that come with Roswaal first. */
export function fontsFor(use: FontUse): { brought: string[]; here: string[] } {
	const code = use === "code";
	return {
		brought: BROUGHT.filter((one) => !!one.code === code).map((one) => one.name),
		here: (code ? WELL_KNOWN_CODE : WELL_KNOWN).filter(isHere),
	};
}

/** A font's own CSS family: its name in quotes, which `cleanFont` has made sure it cannot end. */
export const familyOf = (name: string): string =>
	`"${isBrought(name) ? "Roswaal " : ""}${cleanFont(name) ?? "serif"}"`;

/** Words of the interface, to measure a font by. */
const WORDS =
	"The quick brown fox jumps over the lazy dog. Replicated Storage, Add Place, New Folder";
/** Under this much too wide, nothing is cut. */
const NEAR = 0.985;

/** How much smaller a font is drawn, 0 to 1, to need no more room than Roswaal's own. */
export function fitOf(use: FontUse, name: string): number {
	const own = widthIn(USUAL[use], WORDS);
	const its = widthIn(`${familyOf(name)}, ${USUAL[use]}`, WORDS);
	return own > 0 && its > 0 ? Math.min(1, own / its) : 1;
}

/** What a use is written in, first to last, and the smaller face it needs, if any. */
export function stackOf(use: FontUse, font: ThemeFont): { stack: string; face: string } {
	const last = font.instead && isBrought(font.instead) ? `${familyOf(font.instead)}, ` : "";
	const own = familyOf(font.name);
	const fit = isBrought(font.name) || !isHere(font.name) ? 1 : fitOf(use, font.name);
	if (fit >= NEAR) return { stack: `${own}, ${last}${USUAL[use]}`, face: "" };
	const fitted = `Roswaal fitted ${use}`;
	const name = own.slice(1, -1);
	const face = [
		["400", name],
		["700", `${name} Bold`],
	]
		.map(
			([weight, local]) =>
				`@font-face { font-family: "${fitted}"; font-weight: ${weight}; src: local("${local}"); size-adjust: ${(fit * 100).toFixed(1)}%; }`,
		)
		.join("\n");
	return { stack: `"${fitted}", ${own}, ${last}${USUAL[use]}`, face };
}

const FACES = "roswaal-theme-fonts";

/** Has the page written in a theme's fonts, or in Roswaal's own again. */
export function applyFonts(fonts: ThemeFonts | undefined): void {
	const root = document.documentElement;
	const faces: string[] = [];
	for (const use of FONT_USES) {
		const font = fonts?.[use];
		if (!font) {
			root.style.removeProperty(`--font-${use}`);
			continue;
		}
		const { stack, face } = stackOf(use, font);
		root.style.setProperty(`--font-${use}`, stack);
		if (face) faces.push(face);
	}
	root.toggleAttribute("data-node-font", fonts?.node !== undefined);
	const there = document.getElementById(FACES);
	if (faces.length === 0) there?.remove();
	else {
		const style = there ?? document.createElement("style");
		style.id = FACES;
		style.textContent = faces.join("\n");
		if (!there) document.head.append(style);
	}
	// The code editor keeps its letters' widths: it measures again as the window changes.
	if (fonts && document.fonts)
		void Promise.all(
			FONT_USES.flatMap((use) =>
				fonts[use] ? [document.fonts.load(`13px ${familyOf(fonts[use].name)}`)] : [],
			),
		)
			.then(() => dispatchEvent(new Event("resize")))
			.catch(() => {
				// Not fetched: the next in the stack is drawn, which needs no measuring anew.
			});
}

/** What a theme names that is not on this device, and what is used instead. */
export interface MissingFont {
	use: FontUse;
	name: string;
	instead: string;
}
export const missingFonts = (fonts: ThemeFonts | undefined): MissingFont[] =>
	FONT_USES.flatMap((use) => {
		const font = fonts?.[use];
		if (!font || isHere(font.name)) return [];
		const brought = font.instead && isBrought(font.instead);
		return [{ use, name: font.name, instead: brought ? font.instead! : "Roswaal’s own font" }];
	});
export const missingSaid = ({ name, instead }: MissingFont): string =>
	`${name} isn’t on this device. ${instead} is used.`;
