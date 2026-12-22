/**
 * A colour picked in Properties, in Roswaal's own picker: iPadOS Safari's
 * system picker closed Safari outright (rc.23), so the browser's is never
 * drawn, Done writes once, and what is picked is what typing gives.
 */

import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
	ColourPickerPanel,
	closeOnce,
	type PickState,
	pickedHsv,
	pickedRgb,
	pickStateOf,
	placeBeside,
	typedChannel,
	typedHex,
} from "../src/app/ColourPicker.jsx";
import type { Rgb } from "../src/app/colourMath.js";
import { parseField } from "../src/app/PlaceBrowser.jsx";
import type { PropertyEdit } from "../src/core/rbx/edit.js";

const panel = (value: number[], recent: Rgb[] = []) =>
	renderToStaticMarkup(
		createElement(ColourPickerPanel, {
			value,
			label: "Color",
			state: pickStateOf(value),
			recent,
			onChange: vi.fn(),
			onDone: vi.fn(),
			onCancel: vi.fn(),
		}),
	);

describe("the picker closes once", () => {
	it("commits the colour once, however often Done is pressed", () => {
		const onCommit = vi.fn();
		const onCancel = vi.fn();
		const door = closeOnce(onCommit, onCancel);
		door.commit([10, 20, 30]);
		door.commit([40, 50, 60]);
		door.cancel();
		expect(onCommit).toHaveBeenCalledTimes(1);
		expect(onCommit).toHaveBeenCalledWith([10, 20, 30]);
		expect(onCancel).not.toHaveBeenCalled();
		expect(door.closed).toBe(true);
	});

	it("cancels with nothing written, and a Done after it is not heard", () => {
		const onCommit = vi.fn();
		const onCancel = vi.fn();
		const door = closeOnce(onCommit, onCancel);
		door.cancel();
		door.cancel();
		door.commit([1, 2, 3]);
		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(onCommit).not.toHaveBeenCalled();
	});

	it("writes nothing while a colour is dragged: dragging only changes what is shown", () => {
		let state: PickState = pickStateOf([255, 0, 0]);
		const shown: Rgb[] = [];
		for (let i = 0; i <= 20; i++) {
			state = pickedHsv(state, { h: i * 18, s: i / 20, v: 1 - i / 40 });
			shown.push(state.rgb);
		}
		const onCommit = vi.fn();
		const door = closeOnce(onCommit, vi.fn());
		door.commit(state.rgb);
		expect(onCommit).toHaveBeenCalledTimes(1);
		expect(onCommit).toHaveBeenCalledWith(shown.at(-1));
	});
});

describe("the browser's colour input", () => {
	it("is not in the picker", () => {
		const html = panel([255, 128, 0], [[1, 2, 3]]);
		expect(html).not.toMatch(/type="color"/);
		expect(html).toContain('role="dialog"');
		expect(html).toContain('aria-label="Pick Color"');
		for (const name of ["Red", "Green", "Blue", "Hex", "Hue", "Saturation and brightness"])
			expect(html).toContain(`aria-label="${name}"`);
		expect(html).toContain('value="ff8000"');
		expect(html).toContain('aria-label="Use 1, 2, 3"');
	});

	it("is nowhere in the editor's code", () => {
		const dir = new URL("../src/app/", import.meta.url);
		const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) =>
			/\.tsx?$/.test(f),
		);
		for (const file of files) {
			const text = readFileSync(new URL(file.replaceAll("\\", "/"), dir), "utf8");
			expect(text, file).not.toMatch(/type=["{]?\s*["']?color["']/);
		}
	});

	it("leaves Properties with Roswaal's picker and a swatch button", () => {
		const source = readFileSync(new URL("../src/app/PlaceBrowser.tsx", import.meta.url), "utf8");
		expect(source).toContain("<ColourPicker");
		expect(source).not.toContain('addEventListener("change"');
	});
});

describe("picked and typed alike", () => {
	const edit = { stored: "Color", kind: "color", value: [0, 0, 0] } as PropertyEdit;
	const typed = (text: string) => {
		const parsed = parseField(edit, "Color", text);
		if (!("value" in parsed)) throw new Error(parsed.why);
		return parsed.value;
	};
	const colours: Rgb[] = [
		[0, 0, 0],
		[255, 255, 255],
		[163, 162, 165],
		[255, 128, 0],
		[13, 105, 172],
		[1, 254, 77],
	];

	it("gives Properties' three numbers from the three fields", () => {
		for (const rgb of colours) {
			let state = pickStateOf([90, 40, 200]);
			rgb.forEach((n, i) => {
				state = typedChannel(state, i as 0 | 1 | 2, String(n));
			});
			expect(state.rgb).toEqual(typed(rgb.join(", ")));
		}
	});

	it("gives the same numbers from hex, a recent colour, or dragged to them", () => {
		for (const rgb of colours) {
			const start = pickStateOf([90, 40, 200]);
			const hex = rgb.map((c) => c.toString(16).padStart(2, "0")).join("");
			expect(typedHex(start, hex).rgb).toEqual(typed(rgb.join(" ")));
			expect(pickedRgb(start, rgb).rgb).toEqual(typed(rgb.join(",")));
			expect(pickedHsv(start, pickStateOf(rgb).hsv).rgb).toEqual(typed(rgb.join(", ")));
		}
	});

	it("keeps the colour for text that is not one, as the field refuses it", () => {
		const start = pickStateOf([10, 20, 30]);
		for (const text of ["", "256", "-1", "1.5", "x"]) {
			expect(typedChannel(start, 0, text)).toBe(start);
			expect("why" in parseField(edit, "Color", `${text}, 20, 30`)).toBe(true);
		}
		for (const text of ["", "#ff", "zzzzzz"]) expect(typedHex(start, text)).toBe(start);
	});
});

describe("where the picker opens", () => {
	const view = { width: 1180, height: 820 };
	const panel = { width: 320, height: 510 };
	const at = (left: number, top: number) => ({ left, right: left + 44, top, bottom: top + 44 });

	it("stands under the swatch, or above it, inside the window", () => {
		expect(placeBeside(at(100, 100), panel, view)).toEqual({ left: 100, top: 150 });
		expect(placeBeside(at(100, 700), panel, view)).toEqual({ left: 100, top: 700 - 6 - 510 });
		expect(placeBeside(at(1100, 100), panel, view).left).toBe(1180 - 320 - 8);
	});

	it("stands beside a swatch with no room above or below, level with it", () => {
		const place = placeBeside(at(1000, 400), panel, view);
		expect(place.left).toBe(1000 - 6 - 320);
		expect(place.top).toBe(400 + 22 - 255);
		expect(placeBeside(at(100, 400), panel, view).left).toBe(150);
	});
});
