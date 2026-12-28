/**
 * Which key a press is, on the keyboards people have. Each layout here is what
 * its keys type, alone and with Shift, at the places the shortcuts use; the
 * shortcuts of graphs, maps, places, Sculpt and Sketch are pressed on each.
 */

import { describe, expect, it } from "vitest";
import { asks, heard } from "../src/app/actions/keys.js";
import "../src/app/actions/list.js";
import { PLACE, TURNS } from "../src/app/actions/place.js";
import { graphKey, mapKey } from "../src/app/graphPresses.js";
import { insertKey } from "../src/app/insertObject.js";
import type { KeyPress } from "../src/app/keys.js";
import { pickedKey } from "../src/app/placeGroup.js";
import { undoKey } from "../src/app/placeHistory.js";
import { saveKey } from "../src/app/placeSave.js";
import { gestureOfKey, typedAs } from "../src/app/showkeys/gestures.js";
import { whichKey } from "../src/app/whichKey.js";
import { shapeKey } from "../src/extensions/placeEditor/app/shapes/gestures.js";
import { sketchKey } from "../src/extensions/placeEditor/app/sketches/gestures.js";
import { actionForKey } from "../src/extensions/placeEditor/app/viewport/viewActions.js";

/** The rows of a keyboard by place. */
const ROWS = [
	"Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9",
	"KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight",
	"KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL",
	"KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Slash",
	"Semicolon Comma Period",
].map((row) => row.split(" "));

type Layout = Record<string, readonly [string, string]>;
/** The same rows by what they type: alone, then with Shift. `†` is a dead key. */
function layout(alone: readonly string[], shifted: readonly string[]): Layout {
	const out: Layout = {};
	ROWS.forEach((row, r) => {
		const [a, b] = [alone[r].split(" "), shifted[r].split(" ")];
		expect([a.length, b.length]).toEqual([row.length, row.length]);
		row.forEach((code, i) => {
			out[code] = [a[i] === "†" ? "Dead" : a[i], b[i] === "†" ? "Dead" : b[i]];
		});
	});
	return out;
}
const US_DIGITS = ["1 2 3 4 5 6 7 8 9", "! @ # $ % ^ & * ("] as const;

const LATIN: Record<string, Layout> = {
	QWERTY: layout(
		[US_DIGITS[0], "q w e r t y u i o p [ ]", "a s d f g h j k l", "z x c v b n m /", "; , ."],
		[US_DIGITS[1], "Q W E R T Y U I O P { }", "A S D F G H J K L", "Z X C V B N M ?", ": < >"],
	),
	AZERTY: layout(
		[
			"& é \" ' ( - è _ ç",
			"a z e r t y u i o p † $",
			"q s d f g h j k l",
			"w x c v b n , !",
			"m ; :",
		],
		[
			"1 2 3 4 5 6 7 8 9",
			"A Z E R T Y U I O P † £",
			"Q S D F G H J K L",
			"W X C V B N ? §",
			"M . /",
		],
	),
	QWERTZ: layout(
		[
			"1 2 3 4 5 6 7 8 9",
			"q w e r t z u i o p ü +",
			"a s d f g h j k l",
			"y x c v b n m -",
			"ö , .",
		],
		[
			'! " § $ % & / ( )',
			"Q W E R T Z U I O P Ü *",
			"A S D F G H J K L",
			"Y X C V B N M _",
			"Ö ; :",
		],
	),
	Czech: layout(
		[
			"+ ě š č ř ž ý á í",
			"q w e r t z u i o p ú )",
			"a s d f g h j k l",
			"y x c v b n m -",
			"ů , .",
		],
		[
			"1 2 3 4 5 6 7 8 9",
			"Q W E R T Z U I O P / (",
			"A S D F G H J K L",
			"Y X C V B N M _",
			'" ? :',
		],
	),
	Dvorak: layout(
		[US_DIGITS[0], "' , . p y f g c r l / =", "a o e u i d h t n", "; q j k x b m z", "s w v"],
		[US_DIGITS[1], '" < > P Y F G C R L ? +', "A O E U I D H T N", ": Q J K X B M Z", "S W V"],
	),
};
const OTHERS: Record<string, Layout> = {
	Cyrillic: layout(
		[US_DIGITS[0], "й ц у к е н г ш щ з х ъ", "ф ы в а п р о л д", "я ч с м и т ь .", "ж б ю"],
		[
			'! " № ; % : ? * (',
			"Й Ц У К Е Н Г Ш Щ З Х Ъ",
			"Ф Ы В А П Р О Л Д",
			"Я Ч С М И Т Ь ,",
			"Ж Б Ю",
		],
	),
	Greek: layout(
		[US_DIGITS[0], "; ς ε ρ τ υ θ ι ο π [ ]", "α σ δ φ γ η ξ κ λ", "ζ χ ψ ω β ν μ /", "† , ."],
		[US_DIGITS[1], ": ΅ Ε Ρ Τ Υ Θ Ι Ο Π { }", "Α Σ Δ Φ Γ Η Ξ Κ Λ", "Ζ Χ Ψ Ω Β Ν Μ ?", "† < >"],
	),
	Hebrew: layout(
		[US_DIGITS[0], "/ ' ק ר א ט ו ן ם פ ] [", "ש ד ג כ ע י ח ל ך", "ז ס ב ה נ מ צ .", "ף ת ץ"],
		[US_DIGITS[1], "Q W E R T Y U I O P } {", "A S D F G H J K L", "Z X C V B N M ?", ": > <"],
	),
	Arabic: layout(
		[US_DIGITS[0], "ض ص ث ق ف غ ع ه خ ح ج د", "ش س ي ب ل ا ت ن م", "ئ ء ؤ ر لا ى ة ظ", "ك و ز"],
		["! @ # $ % ^ & * (", "َ ً ُ ٌ لإ إ ‘ ÷ × ؛ < >", "ِ ٍ ] [ لأ أ ـ ، /", "~ ْ } { لآ آ ’ ؟", ": , ."],
	),
	Thai: layout(
		["ๅ / - ภ ถ ุ ึ ค ต", "ๆ ไ ำ พ ะ ั ี ร น ย บ ล", "ฟ ห ก ด เ ้ ่ า ส", "ผ ป แ อ ิ ื ท ฝ", "ว ม ใ"],
		["+ ๑ ๒ ๓ ๔ ู ฿ ๕ ๖", '๐ " ฎ ฑ ธ ํ ๊ ณ ฯ ญ ฐ ,', "ฤ ฆ ฏ โ ฌ ็ ๋ ษ ศ", "( ) ฉ ฮ ฺ ์ ? ฦ", "ซ ฒ ฬ"],
	),
};

type Mods = "ctrl" | "shift" | "alt" | "meta";
/** A key pressed at a place. */
const at = (on: Layout, code: string, ...mods: Mods[]): KeyPress & { code: string } => ({
	key: on[code][mods.includes("shift") ? 1 : 0],
	code,
	shiftKey: mods.includes("shift"),
	ctrlKey: mods.includes("ctrl"),
	altKey: mods.includes("alt"),
	metaKey: mods.includes("meta"),
});
/** Where a letter is: the key that types it, or with none that does, its place on QWERTY. */
const placeOf = (on: Layout, letter: string): string =>
	Object.keys(on).find((code) => on[code][0] === letter) ?? `Key${letter.toUpperCase()}`;
/** The event a shortcut wants, of the DOM's type. */
const dom = (e: KeyPress) => e as unknown as KeyboardEvent;

const EVERY = Object.entries({ ...LATIN, ...OTHERS });
const picked = { keys: true, picked: true, typing: false, dialog: false };
const inPlace = { inSurface: true, typing: false, dialog: false, touch: false };

describe.each(EVERY)("shortcuts on %s", (_, on) => {
	const press = (letter: string, ...mods: Mods[]) => at(on, placeOf(on, letter), ...mods);

	it("does a graph's and a map's", () => {
		const graph = { s: "compile", k: "docs", a: "selectAll", c: "copy", x: "cut", v: "paste" };
		for (const [letter, does] of Object.entries({ ...graph, d: "duplicate", z: "undo", y: "redo" }))
			for (const mod of ["ctrl", "meta"] as const)
				expect([letter, graphKey(press(letter, mod))]).toEqual([letter, does]);
		expect(graphKey(press("z", "ctrl", "shift"))).toBe("redo");
		expect(graphKey(press("e", "ctrl", "shift"))).toBe("export");
		expect(graphKey(press("q", "shift"))).toBe("connect");
		for (const [letter, does] of [
			["a", "align"],
			["c", "comment"],
		])
			expect([graphKey(press(letter)), mapKey(press(letter))]).toEqual([does, does]);
		expect(graphKey(press("p"))).toBe("preview");
		expect(mapKey(press("z", "ctrl"))).toBe("undo");
		expect(mapKey(press("z", "ctrl", "shift"))).toBe("redo");
		expect(mapKey(press("y", "ctrl"))).toBe("redo");
		expect(mapKey(press("a", "ctrl"))).toBe("selectAll");
	});

	it("does a place's", () => {
		expect(undoKey(press("z", "ctrl"))).toBe("undo");
		expect(undoKey(press("z", "ctrl", "shift"))).toBe("redo");
		expect(undoKey(press("y", "ctrl"))).toBe("redo");
		expect(saveKey(press("s", "ctrl"))).toBe(true);
		expect(insertKey(press("i", "ctrl"), inPlace)).toBe(true);
		expect(pickedKey(press("g", "ctrl"), picked)).toBe("group");
		expect(pickedKey(press("u", "ctrl"), picked)).toBe("ungroup");
		expect(pickedKey(press("d", "ctrl"), picked)).toBe("duplicate");
		expect(actionForKey(press("f"))).toBe("focus");
		expect(actionForKey(press("p"))).toBe("pivot");
		expect(actionForKey(press("l", "ctrl"))).toBe("space");
	});

	it("does Sculpt's and Sketch's", () => {
		const both = { x: "rub", v: "ring", c: "colour", h: "bare", o: "square" };
		for (const [letter, does] of Object.entries(both))
			expect([letter, shapeKey(press(letter)), sketchKey(dom(press(letter)))]).toEqual([
				letter,
				does,
				does,
			]);
		expect([shapeKey(press("f")), sketchKey(dom(press("f")))]).toEqual(["width", "size"]);
		expect([shapeKey(press("t")), sketchKey(dom(press("t")))]).toEqual(["thick", "strength"]);
		expect(shapeKey(press("b"))).toBe("brush");
		expect(shapeKey(press("g"))).toBe("grid");
		expect(sketchKey(dom(press("g")))).toBe("on");
		expect(shapeKey(press("z", "ctrl"))).toBe("undo");
		expect(shapeKey(press("z", "ctrl", "shift"))).toBe("redo");
		expect(sketchKey(dom(press("y", "ctrl")))).toBe("redo");
	});

	it("has the numbers by their place, the same in Build as in Sculpt and Sketch", () => {
		const build = ["select", "move", "rotate", "scale", "shapes", "sketches"];
		const sculpt = ["pick", "move", "turn", "size", "draw"];
		build.forEach((does, i) => {
			expect(actionForKey(at(on, `Digit${i + 1}`))).toBe(does);
		});
		sculpt.forEach((does, i) => {
			expect(shapeKey(at(on, `Digit${i + 1}`))).toBe(does);
		});
		["pencil", "ink", "highlight", "wash"].forEach((does, i) => {
			expect(sketchKey(dom(at(on, `Digit${i + 6}`)))).toBe(does);
		});
	});

	it("makes nothing else of a number with Shift", () => {
		for (const code of ROWS[0]) {
			const [alone, shifted] = [at(on, code), at(on, code, "shift")];
			for (const reads of [actionForKey, shapeKey, (e: KeyPress) => sketchKey(dom(e))]) {
				const does = reads(shifted);
				// A sign with a use of its own keeps it, as / on 7 does.
				if (does !== null && shifted.key !== "/") expect(does).toBe(reads(alone));
			}
			expect([graphKey(shifted), mapKey(shifted)]).toEqual([null, null]);
		}
	});

	it("lights the key in Show Keys", () => {
		const undo = { mods: ["ctrl"] as const, caps: [{ key: "Z" }], say: "Undo" };
		expect(gestureOfKey([undo], at(on, placeOf(on, "z"), "ctrl"), ["ctrl"])).toBe(undo);
	});
});

describe("the printed letter", () => {
	it.each(Object.entries(LATIN))("wins on %s, whatever the place", (_, on) => {
		for (const [code, [alone, shifted]] of Object.entries(on)) {
			if (code.startsWith("Digit") || alone === "Dead") continue;
			expect(whichKey(at(on, code))).toBe(alone);
			expect(whichKey(at(on, code, "shift"))).toBe(shifted.toLowerCase());
		}
	});

	it("leaves the key where QWERTY has it to what it types", () => {
		expect(undoKey(at(LATIN.AZERTY, "KeyZ", "ctrl"))).toBeNull();
		expect(undoKey(at(LATIN.QWERTZ, "KeyZ", "ctrl"))).toBe("redo");
		expect(undoKey(at(LATIN.Dvorak, "KeyZ", "ctrl"))).toBeNull();
		expect(actionForKey(at(LATIN.Dvorak, "KeyL", "ctrl"))).toBeNull();
	});
});

describe("keyboards of another script", () => {
	it("reads each letter's key by its place", () => {
		for (const on of Object.values(OTHERS))
			for (const code of Object.keys(on).filter((c) => /^Key[A-Z]$/.test(c))) {
				// Hebrew's ' and Greek's accent are signs, and no shortcut is there.
				if (code === "KeyW") continue;
				expect([on[code][0], whichKey(at(on, code))]).toEqual([
					on[code][0],
					code.slice(3).toLowerCase(),
				]);
			}
	});

	it("has the brush's size where a letter covers the brackets", () => {
		for (const on of [OTHERS.Cyrillic, OTHERS.Arabic, OTHERS.Thai]) {
			expect(shapeKey(at(on, "BracketLeft"))).toBe("narrower");
			expect(shapeKey(at(on, "BracketRight"))).toBe("wider");
		}
		expect(shapeKey(at(OTHERS.Cyrillic, "BracketLeft", "shift"))).toBe("thinner");
		// Hebrew's are printed the other way round.
		expect(shapeKey(at(OTHERS.Hebrew, "BracketLeft"))).toBe("wider");
	});

	it("leaves Hebrew's Q to fly down, though it types a slash", () => {
		expect(actionForKey(at(OTHERS.Hebrew, "KeyQ"))).toBeNull();
	});

	it("reads Japanese kana and Korean by place too", () => {
		const e = { shiftKey: false, altKey: false, ctrlKey: true, metaKey: false };
		expect(undoKey({ ...e, key: "つ", code: "KeyZ" })).toBe("undo");
		expect(undoKey({ ...e, key: "ㅋ", code: "KeyZ" })).toBe("undo");
		expect(whichKey({ key: "ぬ", code: "Digit1" })).toBe("1");
	});
});

describe("what is only being typed", () => {
	const plain = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
	const altGr = { ...plain, getModifierState: (key: string) => key === "AltGraph" };

	it("stays what AltGr types", () => {
		// AZERTY has [ on 5 and { on 4, and QWERTZ on 8 and 7: the brush's size, and no tool.
		expect(shapeKey({ ...altGr, key: "[", code: "Digit5" })).toBe("narrower");
		expect(shapeKey({ ...altGr, key: "{", code: "Digit4" })).toBe("thinner");
		expect(sketchKey(dom({ ...altGr, key: "[", code: "Digit8" }))).toBe("smaller");
		expect(actionForKey({ ...altGr, key: "[", code: "Digit5" })).toBeNull();
		expect(graphKey({ ...altGr, key: "ש", code: "KeyA" })).toBeNull();
	});

	it("stays what Option types on a Mac", () => {
		const option = { ...plain, altKey: true };
		expect(graphKey({ ...option, key: "π", code: "KeyP" })).toBeNull();
		expect(graphKey({ ...option, key: "å", code: "KeyA" })).toBeNull();
		expect(actionForKey({ ...option, key: "¡", code: "Digit1" })).toBeNull();
	});

	it("leaves a word being composed, and a dead key, alone", () => {
		expect(whichKey({ ...plain, key: "Process", code: "KeyA" })).toBe("Process");
		expect(whichKey({ ...plain, key: "Dead", code: "Digit2" })).toBe("Dead");
		expect(whichKey({ ...plain, key: "ф", code: "KeyA", isComposing: true })).toBe("ф");
		expect(graphKey({ ...plain, key: "Process", code: "KeyA" })).toBeNull();
	});
});

describe("the number pad", () => {
	const e = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
	it("turns the 3D view, and picks no tool there, with Num Lock on or off", () => {
		const both = (code: string, on: string, off: string) => [
			{ ...e, key: on, code },
			{ ...e, key: off, code },
		];
		for (const at of both("Numpad1", "1", "End")) expect(heard(at, TURNS)).toBe("front");
		for (const at of both("Numpad7", "7", "Home")) expect(heard(at, TURNS)).toBe("top");
		for (const code of ["Numpad1", "Numpad5", "Numpad6", "Numpad7"])
			for (const at of both(code, code.slice(-1), "Home"))
				expect([actionForKey(at), shapeKey(at), sketchKey(dom(at))], code).toEqual([
					null,
					null,
					null,
				]);
		// With Num Lock off it is Delete, and still only brings what is picked near.
		for (const at of both("NumpadDecimal", ",", "Delete")) {
			expect(actionForKey(at)).toBe("focus");
			expect([asks(at, PLACE.delete), shapeKey(at)]).toEqual([false, null]);
		}
		// With Ctrl a tab's browser has it: see numpadviews.test.ts.
		expect(heard({ ...e, ctrlKey: true, key: "7", code: "Numpad7" }, TURNS)).toBeNull();
		expect(heard({ ...e, key: "7", code: "Digit7" }, TURNS)).toBeNull();
		expect(heard({ ...e, key: "Home", code: "Home" }, TURNS)).toBeNull();
		expect(actionForKey({ ...e, key: "/", code: "NumpadDivide" })).toBe("isolate");
	});
});

it("takes a press with no place, as a button makes, for what it says", () => {
	expect(whichKey({ key: "Z" })).toBe("z");
	expect(typedAs({ key: "z" })).toBe("Z");
	expect(whichKey({ key: "Delete", code: "Delete" })).toBe("Delete");
});
