/**
 * Which key a press is, for every shortcut: a letter by what it types, and a
 * number by where it is.
 *
 * What is printed on a key wins, so Ctrl+Z is the key marked Z on AZERTY,
 * QWERTZ and Dvorak. A keyboard of another script, Cyrillic or Greek or
 * Hebrew, types no Latin letter at all: there it is the key in the same place.
 * Some keyboards need Shift for the numbers: there a number is its key without
 * Shift, and still is with it, as that types the number.
 */

/** The number pad's keys, by their place: "Num 7", with Num Lock on or off. */
const PAD: Readonly<Record<string, string>> = {
	NumpadDecimal: "Num .",
	NumpadAdd: "Num +",
	NumpadSubtract: "Num -",
	...Object.fromEntries([..."0123456789"].map((n) => [`Numpad${n}`, `Num ${n}`])),
};
const PLACE = new Map(Object.entries(PAD).map(([code, key]) => [key, code]));
/** The pad's key at `code`, as it is written; its place, by how it is written. Undefined for any other. */
export const padKey = (code: string | undefined): string | undefined => PAD[code ?? ""];
export const padPlace = (written: string): string | undefined => PLACE.get(written);

export interface WhichKey {
	key: string;
	/** Its place, `KeyZ`; a press made by a button has none, and is what it says. */
	code?: string;
	shiftKey?: boolean;
	altKey?: boolean;
	isComposing?: boolean;
	getModifierState?: (key: "AltGraph") => boolean;
}

/** What is typed by keys of a script that has no Latin letters: letters, their marks, and its own numbers. */
const OTHER_SCRIPT = /^(?!.*[\p{ASCII}\p{Script=Latin}]).*[\p{L}\p{M}\p{N}]/u;

/**
 * Signs those keyboards have where a letter would be, and hardly any Latin one
 * does: Hebrew's / and Greek's ; on Q, and with Shift Arabic's on L and Z and
 * Thai's on Z.
 */
const SIGNS: Readonly<Record<string, string>> = { KeyQ: "/;:", KeyL: ":", KeyZ: "~(" };

/** The signs a shortcut uses, alone and with Shift, where those keyboards have a letter. */
const PLACES: Readonly<Record<string, string>> = {
	BracketLeft: "[{",
	BracketRight: "]}",
	Slash: "/?",
};

/**
 * The key's name: a letter small, a number, or `KeyboardEvent.key` as it is.
 * What is typed with Alt or AltGr, or is on its way to being a word, is only
 * what it types.
 */
export function whichKey(e: WhichKey): string {
	const typed = e.key.length === 1 ? e.key.toLowerCase() : e.key;
	const code = e.code ?? "";
	if (!code || e.altKey || e.isComposing || e.getModifierState?.("AltGraph")) return typed;
	const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
	// Bépo has / on its 9, which is still that.
	if (digit)
		return !e.shiftKey && typed.length === 1 && !(digit === "9" && typed === "/") ? digit : typed;
	const other = OTHER_SCRIPT.test(typed);
	const letter = /^Key([A-Z])$/.exec(code)?.[1];
	if (letter) return other || SIGNS[code]?.includes(typed) ? letter.toLowerCase() : typed;
	return other ? (PLACES[code]?.[e.shiftKey ? 1 : 0] ?? typed) : typed;
}
