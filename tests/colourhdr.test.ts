import { describe, expect, it } from "vitest";
import { editFor } from "../src/core/rbx/edit.js";
import { ENGINE } from "../src/core/robloxEngine.js";

const lightColor = ENGINE.classes.Light?.properties.find((p) => p.name === "Color");

describe("a float Color3 past 0 to 1", () => {
	it("is found in the catalogue as Light.Color, a Color3", () => {
		expect(lightColor?.type).toBe("Color3");
	});

	it("is edited as a colour while each channel is 0 to 1", () => {
		const edit = editFor("Color", { type: "Color3", value: [1, 0.5, 0] }, lightColor);
		expect(edit).toMatchObject({ kind: "color", value: [255, 128, 0] });
	});

	it("is kept from the picker, whose 0 to 255 would write it back clamped", () => {
		expect(editFor("Color", { type: "Color3", value: [2, 2, 2] }, lightColor)).toBeUndefined();
		expect(
			editFor("Color", { type: "Color3", value: [-0.1, 0.5, 0.5] }, lightColor),
		).toBeUndefined();
	});
});
