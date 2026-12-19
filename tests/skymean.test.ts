import { describe, expect, it } from "vitest";
import { carrySkyMean } from "../src/extensions/placeEditor/app/viewport/controller.js";
import type { LightingParams } from "../src/extensions/placeEditor/core/lighting.js";

const lit = (over: Partial<LightingParams>) =>
	({ notes: [], post: { notDrawn: [] }, hazeDensity: 0.01, ...over }) as unknown as LightingParams;
const SKY = {
	SkyboxBk: "1",
	SkyboxDn: "2",
	SkyboxFt: "3",
	SkyboxLf: "4",
	SkyboxRt: "5",
	SkyboxUp: "6",
};

describe("the Sky's mean colour after an edit", () => {
	it("is carried to the new lighting under the same Sky, so a plain edit is no lighting change", () => {
		const was = lit({ skybox: SKY as never, skyMean: [0.1, 0.2, 0.3] });
		const next = lit({ skybox: { ...SKY } as never });
		carrySkyMean(was, next);
		expect(next.skyMean).toEqual([0.1, 0.2, 0.3]);
		expect(JSON.stringify(next)).toBe(JSON.stringify(was));
	});

	it("is not carried under another Sky, nor over one the new lighting has", () => {
		const was = lit({ skybox: SKY as never, skyMean: [0.1, 0.2, 0.3] });
		const other = lit({ skybox: { ...SKY, SkyboxUp: "9" } as never });
		carrySkyMean(was, other);
		expect(other.skyMean).toBeUndefined();
		const own = lit({ skybox: SKY as never, skyMean: [0.5, 0.5, 0.5] });
		carrySkyMean(was, own);
		expect(own.skyMean).toEqual([0.5, 0.5, 0.5]);
		const none = lit({});
		carrySkyMean(lit({}), none);
		expect(none.skyMean).toBeUndefined();
	});
});
