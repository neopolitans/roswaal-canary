/** Whether a press was made on a real keyboard, by which keys are shown on a phone or a tablet. */

import { describe, expect, it } from "vitest";
import { type PressMade, pressedReal } from "../src/app/keyboardHere.js";

const real = (key: string, code: string, more: Partial<PressMade> = {}): PressMade => ({
	key,
	code,
	isTrusted: true,
	isComposing: false,
	keyCode: 65,
	...more,
});

describe("a keyboard on the screen", () => {
	it.each([
		["Android, as it writes a word", real("Unidentified", "", { keyCode: 229 })],
		["Android, a letter that says itself", real("a", "", { keyCode: 229 })],
		["Android, Backspace", real("Backspace", "", { keyCode: 8 })],
		["Android, Enter", real("Enter", "", { keyCode: 13 })],
		["a word being put together", real("Process", "KeyA", { keyCode: 229 })],
		["another, with its place", real("か", "KeyK", { isComposing: true })],
		["iPadOS, a letter with no place", real("a", "Unidentified")],
		["iPadOS, a letter with one", real("a", "KeyA")],
		["iPadOS, a capital", real("A", "KeyA")],
		["iPadOS, a number", real("1", "Digit1")],
		["iPadOS, Space", real(" ", "Space")],
		["iPadOS, Return", real("Enter", "Enter", { keyCode: 13 })],
		["iPadOS, Delete", real("Backspace", "Backspace", { keyCode: 8 })],
		["the next field", real("Tab", "Tab", { keyCode: 9 })],
	])("is not one: %s", (_, e) => expect(pressedReal(e, true)).toBe(false));
});

describe("a real keyboard", () => {
	it.each([
		["Shift", "ShiftLeft"],
		["Control", "ControlLeft"],
		["Meta", "MetaRight"],
		["Alt", "AltLeft"],
		["ArrowDown", "ArrowDown"],
		["Escape", "Escape"],
		["F2", "F2"],
		["Home", "Home"],
	])("is known by %s, wherever it is pressed", (key, code) => {
		expect(pressedReal(real(key, code), true)).toBe(true);
		expect(pressedReal(real(key, code), false)).toBe(true);
	});

	it("is known by a letter, a number or Space with nothing being typed in", () => {
		for (const [key, code] of [
			["d", "KeyD"],
			["ф", "KeyA"],
			["é", "Digit2"],
			[" ", "Space"],
		])
			expect(pressedReal(real(key, code), false)).toBe(true);
	});

	it("is not known by a press the page made itself", () => {
		expect(pressedReal(real("Shift", "ShiftLeft", { isTrusted: false }), false)).toBe(false);
	});
});
