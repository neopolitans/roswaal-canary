/**
 * Choices that slowed the devices they were tested on: hidden unless Show
 * Negative-Impact Settings is on, except the one chosen, and each marked
 * with what it did.
 */

import { describe, expect, it } from "vitest";

import { NEGATIVE_IMPACT_KEY, shownChoices } from "../src/extensions/manifest.js";
import { PLACE_EDITOR } from "../src/extensions/placeEditor/manifest.js";
import {
	VIEWPORT_BLOOM_RESOLUTIONS,
	VIEWPORT_SUN_RESOLUTIONS,
} from "../src/extensions/placeEditor/settings.js";

const values = (choices: readonly { value: string }[]) => choices.map((c) => c.value);

describe("negative-impact choices", () => {
	it("are hidden while the setting is off", () => {
		expect(values(shownChoices(VIEWPORT_SUN_RESOLUTIONS, false, "full"))).toEqual(["full"]);
		expect(values(shownChoices(VIEWPORT_BLOOM_RESOLUTIONS, false, "auto"))).toEqual([
			"auto",
			"half",
			"quarter",
		]);
	});

	it("are all shown with it on", () => {
		expect(values(shownChoices(VIEWPORT_SUN_RESOLUTIONS, true, "full"))).toEqual(["full", "half"]);
	});

	it("keep the one already chosen, so it is never hidden from whoever chose it", () => {
		expect(values(shownChoices(VIEWPORT_SUN_RESOLUTIONS, false, "half"))).toEqual(["full", "half"]);
	});

	it("say what each did on the devices tested", () => {
		const half = VIEWPORT_SUN_RESOLUTIONS.find((c) => c.value === "half");
		expect(half && "negative" in half && half.negative).toMatch(/A12X/);
	});

	it("are shown by a setting the Place Editor declares, off by default", () => {
		const decl = PLACE_EDITOR.pages
			.flatMap((p) => p.groups ?? [])
			.flatMap((g) => g.settings)
			.find((d) => d.key === NEGATIVE_IMPACT_KEY);
		expect(decl).toMatchObject({
			title: "Show Negative-Impact Settings",
			type: "boolean",
			default: false,
		});
	});
});
