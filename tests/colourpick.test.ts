/**
 * A colour picked in Properties, in Roswaal's own picker: iPadOS Safari's
 * system picker closed Safari outright (rc.23), so the browser's is never
 * drawn, Done writes once, and what is picked is what typing gives.
 */

import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { keptText, storeNotes } from "../src/app/ColourPages.jsx";
import {
	brickFor,
	ColourPickerPanel,
	type ColourPickerPanelProps,
	closeOnce,
	isStray,
	type PickState,
	pickedHsv,
	pickedRgb,
	pickStateOf,
	typedHex,
} from "../src/app/ColourPicker.jsx";
import type { Rgb } from "../src/app/colourMath.js";
import { namedColour } from "../src/app/colourNames.js";
import { placeBeside, placeOverRow } from "../src/app/colourPlace.js";
import { typedValue } from "../src/app/colourText.js";
import { COLOUR_NODES } from "../src/app/InspectorSections.jsx";
import { ColourEdit } from "../src/app/PickColour.jsx";
import { clearnessOf, parseField } from "../src/app/PlaceBrowser.jsx";
import type { PlaceProperty } from "../src/core/rbx/browse.js";
import type { PropertyEdit } from "../src/core/rbx/edit.js";
import type { NodeScript } from "../src/core/schema.js";

const panel = (value: number[], more: Partial<ColourPickerPanelProps> = {}) =>
	renderToStaticMarkup(
		createElement(ColourPickerPanel, {
			value,
			label: "Color",
			state: pickStateOf(value),
			onState: vi.fn(),
			onDone: vi.fn(),
			onCancel: vi.fn(),
			...more,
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
		const html = panel([255, 128, 0]);
		expect(html).not.toMatch(/type="color"/);
		expect(html).toContain('role="dialog"');
		expect(html).toContain('aria-label="Pick Color"');
		for (const name of ["Red", "Green", "Blue", "Hex", "Hue and saturation", "Brightness"])
			expect(html).toContain(`aria-label="${name}"`);
		expect(html).toContain('value="ff8000"');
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

	it("is nowhere in the extensions' code either", () => {
		const dir = new URL("../src/extensions/", import.meta.url);
		for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
			if (!file.endsWith(".tsx")) continue;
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
				const to = typedValue(state.rgb, state.hsv, "rgb", false, i, String(n));
				if (to) state = pickedRgb(state, to.rgb, to.hsv);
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
		for (const text of ["", "256", "-1", "x"]) {
			expect(typedValue(start.rgb, start.hsv, "rgb", false, 0, text)).toBeNull();
			expect("why" in parseField(edit, "Color", `${text}, 20, 30`)).toBe(true);
		}
		for (const text of ["", "#ff", "zzzzzz"]) expect(typedHex(start, text)).toBe(start);
	});
});

describe("a colour's own transparency", () => {
	const all = ["Transparency", "FillTransparency", "Reflectance"].map((name) => ({
		name,
		category: "Appearance",
		edit: { stored: name, kind: "number", value: 0 },
	})) as unknown as PlaceProperty[];
	const of = (name: string) =>
		clearnessOf({ name, category: "Appearance" } as unknown as PlaceProperty, all)?.name;

	it("is found by the colour's name, and not guessed at", () => {
		expect(of("Color")).toBe("Transparency");
		expect(of("Color3")).toBe("Transparency");
		expect(of("FillColor")).toBe("FillTransparency");
		expect(of("OutlineColor")).toBeUndefined();
		expect(of("FogColor")).toBeUndefined();
	});
});

describe("its two forms", () => {
	const both = [panel([10, 20, 30]), panel([10, 20, 30], { compact: true })];

	it("both have the wheel's layouts, the three pages, typed values and every slider's steps", () => {
		for (const html of both) {
			for (const page of ["Colour", "Named", "Values"]) expect(html).toContain(`>${page}</button>`);
			expect(html).toContain('aria-label="Layout: Disc"');
			expect(html).toContain('aria-label="Less brightness"');
			expect(html).toContain('aria-label="More brightness"');
			expect(html).toContain("Hue and saturation sliders");
			expect(html).toContain('aria-label="Swatches"');
		}
	});

	it("say every slider's value in words, and the wheel's colour by its nearest name", () => {
		for (const html of both) {
			const sliders = html.match(/role="slider"[^>]*>/g) ?? [];
			expect(sliders.length).toBe(2);
			for (const slider of sliders) expect(slider).toMatch(/aria-valuetext="[^"]+"/);
			expect(html).toMatch(/aria-valuetext="Hue 210°, saturation 67%\. near [A-Z]/);
		}
	});

	it("offer over 1 only where it is kept, and opacity only where it is asked for", () => {
		expect(panel([10, 20, 30])).not.toContain("Over 1");
		expect(panel([10, 20, 30], { keeps: "unit" })).not.toContain("Over 1");
		expect(panel([510, 20, 30], { keeps: "float" })).toMatch(/checked=""\/>Over 1/);
		expect(panel([10, 20, 30])).not.toContain('aria-label="Opacity"');
		expect(panel([10, 20, 30], { alpha: 0.5, opacity: 0.5 })).toContain('aria-label="Opacity"');
	});

	it("say what will be stored, and what will not", () => {
		expect(panel([10, 20, 30], { stores: "Color" })).toContain("Stores 10, 20, 30");
		expect(storeNotes([127.6, 0, 0], "bytes")).toBe("Fractions are dropped");
		expect(storeNotes([127.6, 0, 0], "unit")).toBe("");
		expect(storeNotes([510, 0, 0], "bytes")).toBe("Over 1, held to 1");
		expect(storeNotes([510, 0, 0], "float")).toBe("Over 1, and kept so");
		expect(keptText([510, 51, 0], "float")).toBe("2, 0.2, 0");
	});
});

describe("a BrickColor picked", () => {
	it("stays the one it was, though another has its colour, and else is the nearest", () => {
		const grey = namedColour(194)!;
		expect(brickFor(grey.rgb, 194).n).toBe(194);
		expect(brickFor([196, 40, 28]).name).toBe("Bright red");
		expect(brickFor([195, 41, 29]).name).toBe("Bright red");
	});
});

describe("where the picker opens", () => {
	const view = { width: 1180, height: 820 };
	const picker = { width: 320, height: 510 };
	/** A row's height of a panel, or a swatch by itself. */
	const row = (left: number, right: number, top: number) => ({
		left,
		right,
		top,
		bottom: top + 44,
	});

	it("stands beside the panel the row is in, on the side with room, over neither", () => {
		const properties = placeBeside(row(860, 1170, 200), picker, view)!;
		expect(properties.left + picker.width).toBeLessThanOrEqual(860);
		expect(properties.top).toBe(188);
		expect(placeBeside(row(10, 270, 200), picker, view)!.left).toBeGreaterThanOrEqual(270);
	});

	it("keeps inside the window at its foot", () => {
		expect(placeBeside(row(860, 1170, 780), picker, view)!.top).toBe(820 - 510 - 8);
	});

	it("stands under or over what is too wide to stand beside, and is a sheet where neither will do", () => {
		expect(placeBeside(row(200, 1000, 100), picker, view)!.top).toBe(152);
		expect(placeBeside(row(200, 1000, 700), picker, view)!.top).toBe(700 - 8 - 510);
		expect(placeBeside(row(200, 1000, 400), picker, view)).toBeNull();
	});
});

describe("a press outside the picker", () => {
	const box = { left: 100, right: 400, top: 300, bottom: 800 };
	const by = (pointerType: string, clientX: number, clientY: number) => ({
		pointerType,
		clientX,
		clientY,
	});

	it("does not shut it where a finger or a pen only missed its edge", () => {
		for (const type of ["touch", "pen"]) {
			expect(isStray(by(type, 90, 500), box)).toBe(true);
			expect(isStray(by(type, 250, 275), box)).toBe(true);
			expect(isStray(by(type, 50, 500), box)).toBe(false);
			expect(isStray(by(type, 250, 200), box)).toBe(false);
		}
		expect(isStray(by("mouse", 98, 500), box)).toBe(false);
	});
});

describe("a colour picked in a graph", () => {
	const graph = () => {
		const past: string[] = [];
		let script = { name: "a" } as unknown as NodeScript;
		let pending: NodeScript | null = null;
		const target = {
			begin: () => {
				pending ??= script;
			},
			edit: (fn: (s: NodeScript) => NodeScript) => {
				script = fn(script);
			},
			end: () => {
				if (pending && pending !== script) past.push(pending.name);
				pending = null;
			},
		};
		return { target, past, now: () => script.name };
	};
	const named = (name: string) => (s: NodeScript) => ({ ...s, name });

	it("is shown at every step, and is one step to undo however many drags it took", () => {
		const { target, past, now } = graph();
		const edit = new ColourEdit(target);
		for (const name of ["b", "c", "d"]) {
			edit.show(named(name));
			expect(now()).toBe(name);
		}
		expect(past).toEqual([]);
		edit.done(named("e"));
		expect(now()).toBe("e");
		expect(past).toEqual(["a"]);
	});

	it("is put back by a cancel, with nothing to undo", () => {
		const { target, past, now } = graph();
		const edit = new ColourEdit(target);
		edit.show(named("b"));
		edit.cancel();
		expect(now()).toBe("a");
		expect(past).toEqual([]);
		edit.cancel();
		expect(past).toEqual([]);
	});

	it("comes back from each colour node's pins to the colour picked", () => {
		for (const { rgb, values, pins } of COLOUR_NODES.values()) {
			const to = values([255, 128, 0]);
			expect(to).toHaveLength(pins.length);
			rgb(to)!.forEach((c, i) => {
				expect(Math.abs(c - [255, 128, 0][i])).toBeLessThan(0.1);
			});
		}
	});
});

describe("the picker opened from the row at the foot", () => {
	const box = (left: number, right: number, top: number, bottom: number) => ({
		left,
		right,
		top,
		bottom,
	});
	const row = box(300, 1100, 800, 844);
	const chip = box(700, 760, 800, 844);
	const picker = { width: 288, height: 500 };
	const over = (drawn: ReturnType<typeof box> | null, room: [number, number] = [0, 1400]) =>
		placeOverRow({ row, chip, drawn, room }, picker)!;
	it("stands over the row, over what was pressed", () => {
		expect(over(null)).toEqual({ left: 730 - 144, top: 800 - 8 - 500 });
		// What is drawn is higher up than it reaches.
		expect(over(box(600, 800, 50, 200)).left).toBe(586);
	});
	it("goes beside what is drawn, to the nearer side with the room", () => {
		expect(over(box(700, 900, 400, 500)).left).toBe(700 - 16 - 288);
		expect(over(box(250, 640, 400, 500)).left).toBe(656);
		// The panels at the sides are not covered.
		expect(over(box(700, 900, 400, 500), [420, 1400]).left).toBe(916);
	});
	it("is at the side with more room where nowhere is clear, and a sheet where nothing is over the row", () => {
		expect(over(box(150, 1200, 400, 500)).left).toBe(1400 - 8 - 288);
		expect(
			placeOverRow({ row, chip, drawn: null, room: [0, 1400] }, { width: 288, height: 795 }),
		).toBeNull();
	});
});
