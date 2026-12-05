/**
 * The Inspector's Construct and Enum Item pickers, and a deprecated node on
 * the canvas: code in descriptions drawn as code, names that are not cut off,
 * the footer saying which value it describes, the current value opened in the
 * middle, the Item pin typed as its enum, and the member struck through.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InlineText } from "../src/app/InlineText.jsx";
import { briefSummary, LabelField } from "../src/app/Inspector.jsx";
import { namesMember } from "../src/app/NodeView.jsx";
import { pinColor } from "../src/app/palette.js";
import {
	centredScrollTop,
	describedValue,
	rankMatches,
	splitLabel,
} from "../src/app/ValuePicker.jsx";
import {
	CONSTRUCT,
	CONSTRUCTOR_OPTIONS,
	constructorParams,
	ENUM_ITEM,
	enumItemPins,
} from "../src/core/constructors.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { NodeConfig } from "../src/core/schema.js";

const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
const html = (text: string) => renderToStaticMarkup(createElement(InlineText, { text }));

describe("descriptions with code in them", () => {
	it("draws backticked code as code, not as backticks", () => {
		expect(html("Such as `Ray.new` or `CFrame.lookAlong`.")).toBe(
			"Such as <code>Ray.new</code> or <code>CFrame.lookAlong</code>.",
		);
		expect(html("From angles `rx`, `ry`, and `rz`.")).not.toContain("`");
	});

	it("draws a summary's bold as bold", () => {
		expect(html("Runs **starting immediately** here.")).toBe(
			"Runs <strong>starting immediately</strong> here.",
		);
	});

	it("does not cut a summary inside bold", () => {
		const text =
			"Runs it. **Raises the server's error on the caller. Always.** And more after that, at length.";
		const brief = briefSummary(text);
		expect((brief.match(/\*\*/g) ?? []).length % 2).toBe(0);
	});
});

describe("long names", () => {
	it("lays every node's Label field out alike, under its heading", () => {
		const registry = createRegistry();
		const label = (defId: string, config: NodeConfig) => {
			const def = registry.get(defId)!;
			const node = { id: "n", def: defId, x: 0, y: 0, config };
			return renderToStaticMarkup(createElement(LabelField, { node, def }));
		};
		const construct = label(CONSTRUCT, { datatype: "CFrame", ctor: "fromEulerAnglesXYZ" });
		const enumItem = label(ENUM_ITEM, { enum: "Material" });
		expect(construct).toContain('placeholder="CFrame.fromEulerAnglesXYZ"');
		expect(construct).toContain('class="field field--stacked"');
		expect(enumItem).toContain('class="field field--stacked"');
		expect(css).toMatch(
			/\.inspector \.field\.field--stacked:has\(> input\.tb\) \{[^}]*flex-direction: column/,
		);
	});

	it("tells PhysicalProperties.new's signatures apart by their second line", () => {
		const rows = CONSTRUCTOR_OPTIONS.filter((one) => one.startsWith("PhysicalProperties.new("));
		expect(rows.length).toBeGreaterThan(1);
		const seconds = rows.map((row) => splitLabel(row, constructorParams(row))[1]);
		expect(new Set(seconds).size).toBe(rows.length);
		for (const row of rows) {
			expect(splitLabel(row, constructorParams(row))[0]).toBe("PhysicalProperties.new");
		}
	});

	it("still searches a row by its parameters", () => {
		const [best] = rankMatches(CONSTRUCTOR_OPTIONS, "physicalproperties.new(density") ?? [];
		expect(best).toMatch(/^PhysicalProperties\.new\(density/);
	});

	it("leaves a label with no second line whole", () => {
		expect(splitLabel("Material", undefined)).toEqual(["Material", undefined]);
		expect(constructorParams("Typed.byHand")).toBeUndefined();
	});

	it("lets a long name wrap in the wide pickers rather than lose its end", () => {
		expect(css).toMatch(/\.value-picker-wide \.value-name \{[^}]*white-space: normal/);
	});
});

describe("what the footer describes", () => {
	it("is the chosen value until the pointer is over another, and again after", () => {
		const chosen = "Material";
		expect(describedValue(null, chosen)).toBe(chosen);
		expect(describedValue("Font", chosen)).toBe("Font");
		expect(describedValue(null, chosen)).toBe(chosen);
	});
});

describe("opening on the current value", () => {
	it("scrolls it to the middle of the list, not its edge", () => {
		const box = { top: 100, height: 400 };
		// An item 700px down a list scrolled to the top.
		const top = centredScrollTop(0, box, { top: 800, height: 20 });
		// After scrolling, its top is at 800 - top: centred is 100 + (400 - 20) / 2.
		expect(800 - top).toBe(290);
	});

	it("never scrolls above the top", () => {
		expect(centredScrollTop(0, { top: 0, height: 400 }, { top: 10, height: 20 })).toBe(0);
	});
});

describe("Enum Item's Item pin", () => {
	it("is typed as the enum, as the value it gives is", () => {
		const { inputs, outputs } = enumItemPins({ enum: "Material" });
		expect(inputs[0].type).toBe("Enum.Material");
		expect(outputs[0].type).toBe("Enum.Material");
		expect(inputs[0].options).toContain("Neon");
		expect(enumItemPins(undefined).inputs[0].type).toBe("EnumItem");
	});

	it("is drawn in the enum item colour, not a string's", () => {
		expect(pinColor("Enum.Material", "data")).toBe(pinColor("EnumItem", "data"));
		expect(pinColor("Enum.Material", "data")).not.toBe(pinColor("string", "data"));
		expect(pinColor("Enum.Material", "data")).not.toBe(pinColor("any", "data"));
	});
	// What it compiles to, unchanged, is makesearch.test.ts's "writes the item".
});

describe("a deprecated node's header", () => {
	it("strikes the line naming the member, as a whole word", () => {
		expect(namesMember("Workspace:findPartOnRay()", "findPartOnRay")).toBe(true);
		expect(namesMember(".Velocity", "Velocity")).toBe(true);
		expect(namesMember("GetNameAsync()", "Name")).toBe(false);
		expect(namesMember("Service Function", undefined)).toBe(false);
	});

	it("is struck through by a class of its own, not a bare word", () => {
		expect(css).toMatch(/\.node \.node-line--deprecated \{[^}]*line-through/);
	});
});
