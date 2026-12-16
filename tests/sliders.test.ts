/**
 * Properties' sliders: which numbers are sliders and across what range, how a
 * drag moves the value (the whole range across the field, Shift finer, Ctrl
 * in round steps, a finger finer the further it strays from the row), what a
 * value is held to, and a run of key presses being one step to undo.
 */

import { describe, expect, it } from "vitest";
import { continued, EMPTY, type PlaceStep, recorded } from "../src/app/placeHistory.js";
import { HOLDS_ROW_STILL, holdsRowStill } from "../src/app/propertyDrag.js";
import {
	FINEST,
	fineWords,
	fingerSpeed,
	gestureOf,
	joinsBurst,
	keyAction,
	nudged,
	readoutTop,
	refusesTouchMove,
	restText,
	scrubStep,
	startScrub,
} from "../src/app/scrub.js";
import {
	dragLimits,
	fillOf,
	nudgeStep,
	type SliderRange,
	sliderRange,
	snapStep,
	typedValue,
} from "../src/app/sliderRange.js";

/** A range the table has, or the test fails here. */
function rangeOf(className: string, property: string): SliderRange {
	const range = sliderRange(className, property);
	if (!range) throw new Error(`${className}.${property} has no range`);
	return range;
}

const unit = rangeOf("Part", "Transparency");
const brightness = rangeOf("PointLight", "Brightness");
const angle = rangeOf("SpotLight", "Angle");

describe("which numbers are sliders", () => {
	it("gives a property its range from the class that declares it", () => {
		for (const cls of ["Part", "MeshPart", "WedgePart", "TrussPart"])
			expect(sliderRange(cls, "Transparency")).toEqual({ min: 0, max: 1, soft: false });
		expect(sliderRange("MeshPart", "Reflectance")).toEqual({ min: 0, max: 1, soft: false });
		expect(sliderRange("Decal", "Transparency")?.max).toBe(1);
		expect(sliderRange("Texture", "Transparency")?.max).toBe(1);
	});

	it("knows the lights', Lighting's and its effects' ranges", () => {
		for (const cls of ["PointLight", "SpotLight", "SurfaceLight"]) {
			expect(sliderRange(cls, "Range")).toEqual({ min: 0, max: 60, soft: false });
			expect(sliderRange(cls, "Brightness")).toEqual({ min: 0, max: 10, soft: true });
		}
		expect(sliderRange("SpotLight", "Angle")).toEqual({ min: 0, max: 180, soft: false });
		expect(sliderRange("Lighting", "Brightness")).toEqual({ min: 0, max: 10, soft: true });
		for (const p of ["ShadowSoftness", "EnvironmentDiffuseScale", "EnvironmentSpecularScale"])
			expect(sliderRange("Lighting", p)).toEqual({ min: 0, max: 1, soft: false });
		expect(sliderRange("Atmosphere", "Density")?.soft).toBe(false);
		expect(sliderRange("Atmosphere", "Offset")?.soft).toBe(false);
		expect(sliderRange("Atmosphere", "Haze")).toEqual({ min: 0, max: 10, soft: true });
		expect(sliderRange("Atmosphere", "Glare")).toEqual({ min: 0, max: 10, soft: true });
		expect(sliderRange("BloomEffect", "Intensity")).toEqual({ min: 0, max: 1, soft: true });
		expect(sliderRange("BloomEffect", "Size")).toEqual({ min: 0, max: 56, soft: true });
		expect(sliderRange("BloomEffect", "Threshold")).toEqual({ min: 0, max: 4, soft: true });
	});

	it("leaves a number with no range a plain field", () => {
		expect(sliderRange("Part", "Position")).toBeNull();
		expect(sliderRange("Part", "Size")).toBeNull();
		expect(sliderRange("Lighting", "GeographicLatitude")).toBeNull();
		expect(sliderRange("PointLight", "Angle")).toBeNull();
		expect(sliderRange("Model", "Transparency")).toBeNull();
		expect(sliderRange("SunRaysEffect", "Intensity")).toBeNull();
	});
});

describe("round steps and nudges", () => {
	it("snaps to tenths across 0 to 1, fives across an angle, ones otherwise", () => {
		expect(snapStep(unit)).toBe(0.1);
		expect(snapStep(angle)).toBe(5);
		expect(snapStep(brightness)).toBe(1);
		expect(snapStep(rangeOf("Light", "Range"))).toBe(1);
		expect(snapStep(rangeOf("BloomEffect", "Size"))).toBe(1);
	});

	it("nudges by the last decimal shown", () => {
		expect(nudgeStep(unit)).toBe(0.01);
		expect(nudgeStep(brightness)).toBe(0.1);
		expect(nudgeStep(angle)).toBe(1);
	});
});

describe("a mouse drag", () => {
	const field = { width: 200, trackY: 100 };
	const move = (dx: number, keys: { shift?: boolean; ctrl?: boolean } = {}) => ({
		dx,
		y: 100,
		shift: keys.shift ?? false,
		ctrl: keys.ctrl ?? false,
	});

	it("covers the whole range across the field's width", () => {
		const s = startScrub(unit, 0, field, false);
		expect(scrubStep(s, unit, move(200)).value).toBe(1);
		expect(scrubStep(s, unit, move(100)).value).toBe(0.5);
		const a = startScrub(angle, 0, field, false);
		expect(scrubStep(a, angle, move(50)).value).toBe(45);
	});

	it("is ten times finer with Shift, and says so", () => {
		const s = startScrub(unit, 0.5, field, false);
		const step = scrubStep(s, unit, move(100, { shift: true }));
		expect(step.value).toBeCloseTo(0.55, 6);
		expect(step.speed).toBe(0.1);
		expect(step.mode).toBe("fine");
		expect(step.decimals).toBe(4);
	});

	it("goes in round steps with Ctrl", () => {
		const s = startScrub(unit, 0, field, false);
		const step = scrubStep(s, unit, move(47, { ctrl: true }));
		expect(step.value).toBe(0.2);
		expect(step.mode).toBe("snap 0.1");
		const a = startScrub(angle, 90, field, false);
		expect(scrubStep(a, angle, move(2, { ctrl: true })).value).toBe(90);
		expect(scrubStep(a, angle, move(7, { ctrl: true })).value).toBe(95);
	});

	it("never jumps when Shift or Ctrl is pressed or let go mid-drag", () => {
		const s = startScrub(unit, 0, field, false);
		const walk = (dx: number, keys: { shift?: boolean; ctrl?: boolean } = {}) => {
			const step = scrubStep(s, unit, move(dx, keys));
			s.raw = step.raw;
			return step.value;
		};
		const before = walk(50);
		// Pressing Shift with no move leaves the value where it is.
		expect(walk(0, { shift: true })).toBeCloseTo(before, 6);
		const fine = walk(20, { shift: true });
		expect(fine).toBeCloseTo(before + 0.01, 6);
		expect(walk(0)).toBeCloseTo(fine, 6);
		// Ctrl shows the nearest step; letting it go carries on from the pointer.
		const raw = s.raw;
		expect(walk(0, { ctrl: true })).toBe(0.3);
		expect(s.raw).toBe(raw);
		expect(walk(0)).toBeCloseTo(raw, 2);
	});

	it("stops at a hard range's ends", () => {
		const s = startScrub(unit, 0.9, field, false);
		expect(scrubStep(s, unit, move(500)).value).toBe(1);
		expect(scrubStep(s, unit, move(-900)).value).toBe(0);
	});

	it("starts past a soft range's end without jumping back in", () => {
		const s = startScrub(brightness, 25, field, false);
		expect(s.hi).toBe(25);
		expect(scrubStep(s, brightness, move(0)).value).toBe(25);
		expect(scrubStep(s, brightness, move(20)).value).toBe(25);
		expect(scrubStep(s, brightness, move(-20)).value).toBe(24);
	});

	it("rounds a whole-number property", () => {
		const s = startScrub(angle, 10, field, false, true);
		const step = scrubStep(s, angle, move(1.3, { shift: true }));
		expect(Number.isInteger(step.value)).toBe(true);
		expect(step.decimals).toBe(0);
	});
});

describe("a finger's drag", () => {
	it("is not refined within 24 px of the row", () => {
		expect(fingerSpeed(0)).toBe(1);
		expect(fingerSpeed(24)).toBe(1);
		expect(fingerSpeed(-24)).toBe(1);
	});

	it("halves for every 72 px further, smoothly, down to a sixteenth", () => {
		expect(fingerSpeed(24 + 72)).toBeCloseTo(0.5, 9);
		expect(fingerSpeed(-(24 + 144))).toBeCloseTo(0.25, 9);
		expect(fingerSpeed(24 + 36)).toBeCloseTo(Math.SQRT1_2, 9);
		expect(fingerSpeed(24 + 72 * 4)).toBeCloseTo(FINEST, 9);
		expect(fingerSpeed(2000)).toBe(FINEST);
	});

	it("goes by the distance and not by Shift or Ctrl", () => {
		const s = startScrub(unit, 0, { width: 200, trackY: 100 }, true);
		const near = scrubStep(s, unit, { dx: 100, y: 110, shift: true, ctrl: true });
		expect(near.value).toBe(0.5);
		expect(near.mode).toBe("");
		const far = scrubStep(s, unit, { dx: 100, y: 100 + 24 + 72, shift: false, ctrl: false });
		expect(far.value).toBeCloseTo(0.25, 6);
		expect(far.decimals).toBe(3);
	});

	it("names how much finer it is in the readout", () => {
		expect(fineWords(1)).toBe("");
		expect(fineWords(0.5)).toBe("2× finer");
		expect(fineWords(0.27)).toBe("3.7× finer");
		expect(fineWords(FINEST)).toBe("16× finer");
	});

	it("is a scroll when it sets off more up or down than sideways", () => {
		expect(gestureOf(3, 4, true)).toBe("wait");
		expect(gestureOf(2, 9, true)).toBe("scroll");
		expect(gestureOf(9, 2, true)).toBe("scrub");
		// A mouse drag is never the panel's scroll.
		expect(gestureOf(0, 9, false)).toBe("scrub");
		expect(gestureOf(2, 0, false)).toBe("wait");
	});

	it("keeps a sideways move from the page, and leaves one up or down to scroll", () => {
		// Heading sideways before it is a scrub: the panel must not start scrolling.
		expect(refusesTouchMove(4, 1, false)).toBe(true);
		expect(refusesTouchMove(-5, 5, false)).toBe(true);
		// Up or down, or not yet moved: the page's.
		expect(refusesTouchMove(1, 6, false)).toBe(false);
		expect(refusesTouchMove(0, 0, false)).toBe(false);
		// Once it scrubs, every move is the field's, wherever the finger wanders.
		expect(refusesTouchMove(2, 90, true)).toBe(true);
		// What gestureOf makes a scroll, this leaves alone.
		expect(gestureOf(2, 9, true)).toBe("scroll");
		expect(refusesTouchMove(2, 9, false)).toBe(false);
	});

	it("puts the readout at the panel's top, or its foot when the finger is up there", () => {
		const panel = { top: 100, bottom: 700 };
		expect(readoutTop(panel, 500, 80)).toBe(108);
		expect(readoutTop(panel, 150, 80)).toBe(610);
	});
});

describe("what a value is held to", () => {
	it("holds a typed value to a hard range, as Studio holds Transparency", () => {
		expect(typedValue(unit, 2)).toBe(1);
		expect(typedValue(unit, -0.5)).toBe(0);
		expect(typedValue(unit, 0.4)).toBe(0.4);
		expect(typedValue(rangeOf("Light", "Range"), 100)).toBe(60);
	});

	it("keeps a typed value past a soft range, drawn full", () => {
		expect(typedValue(brightness, 40)).toBe(40);
		expect(fillOf(brightness, 40)).toBe(1);
		expect(fillOf(brightness, 2.5)).toBe(0.25);
		expect(fillOf(unit, -1)).toBe(0);
	});

	it("widens a soft range's drag to take in a value already past it", () => {
		expect(dragLimits(brightness, 3)).toEqual({ lo: 0, hi: 10 });
		expect(dragLimits(brightness, 14)).toEqual({ lo: 0, hi: 14 });
		expect(dragLimits(unit, 3)).toEqual({ lo: 0, hi: 1 });
	});

	it("nudges within the ends, without a Float32's tail", () => {
		expect(nudged(unit, 0.30000001192092896, 0.01)).toBe(0.31);
		expect(nudged(unit, 1, 0.01)).toBe(1);
		expect(nudged(unit, 0, -0.01)).toBe(0);
		expect(nudged(angle, 90, 1, true)).toBe(91);
	});

	it("nudges with the arrows, finer with Shift, and types with Enter", () => {
		expect(keyAction("ArrowRight", false, unit, 0.5)).toEqual({ by: 0.01 });
		expect(keyAction("ArrowLeft", false, unit, 0.5)).toEqual({ by: -0.01 });
		const fine = keyAction("ArrowUp", true, brightness, 2);
		expect(fine !== null && fine !== "type" && fine.by).toBeCloseTo(0.01, 9);
		expect(keyAction("PageUp", false, angle, 90)).toEqual({ by: 5 });
		expect(keyAction("End", false, unit, 0.25)).toEqual({ by: 0.75 });
		expect(keyAction("Home", false, unit, 0.25)).toEqual({ by: -0.25 });
		expect(keyAction("Enter", false, unit, 0.25)).toBe("type");
		expect(keyAction("F2", false, unit, 0.25)).toBe("type");
		expect(keyAction("a", false, unit, 0.25)).toBeNull();
	});

	it("shows a value at rest to the decimals it needs", () => {
		expect(restText(unit, 0.30000001192092896)).toBe("0.3");
		expect(restText(unit, 1)).toBe("1");
		expect(restText(brightness, 2.25)).toBe("2.25");
		expect(restText(unit, 0.123456)).toBe("0.1235");
	});
});

describe("a run of key presses is one change", () => {
	it("joins a press on the same field soon after, with nothing written between", () => {
		const last = { key: "4:Transparency", at: 1000, stamp: "s2" };
		expect(joinsBurst(last, "4:Transparency", 2100, "s2")).toBe(true);
		expect(joinsBurst(last, "4:Transparency", 2200, "s2")).toBe(false);
		expect(joinsBurst(last, "4:Reflectance", 1100, "s2")).toBe(false);
		expect(joinsBurst(last, "4:Transparency", 1100, "s3")).toBe(false);
		expect(joinsBurst(null, "4:Transparency", 1100, "s2")).toBe(false);
	});

	const step = (property: string, raw: number, index = 4): PlaceStep => ({
		kind: "property",
		index,
		property,
		raw: { type: "Float32", value: raw } as never,
		label: `Part.${property}`,
	});

	it("keeps the step that undoes back to before the run", () => {
		const first = recorded(EMPTY, step("Transparency", 0), "s1");
		const second = continued(first, step("Transparency", 0.01), "s2");
		const third = continued(second, step("Transparency", 0.02), "s3");
		expect(third.undo).toHaveLength(1);
		expect(third.undo[0]).toBe(first.undo[0]);
		expect(third.stamp).toBe("s3");
		expect(third.known.has("s2") && third.known.has("s3")).toBe(true);
	});

	it("records a press on another property, or instance, as a step of its own", () => {
		const first = recorded(EMPTY, step("Transparency", 0), "s1");
		expect(continued(first, step("Reflectance", 0), "s2").undo).toHaveLength(2);
		expect(continued(first, step("Transparency", 0, 5), "s2").undo).toHaveLength(2);
	});

	it("empties the redo stack, as any change does", () => {
		const h = {
			...recorded(EMPTY, step("Transparency", 0), "s1"),
			redo: [step("Transparency", 1)],
		};
		expect(continued(h, step("Transparency", 0.5), "s2").redo).toHaveLength(0);
	});
});

describe("a press on a slider holds its row still", () => {
	/** An element with `tag`, and a role if given, and its row above it: `closest` as the DOM has it. */
	const element = (tag: string, role?: string) => ({
		closest(selectors: string): unknown {
			const own = selectors.split(",").map((s) => s.trim());
			return own.includes(tag) || (role !== undefined && own.includes(`[role="${role}"]`))
				? this
				: null;
		},
	});

	it("names the slider among the fields", () => {
		expect(HOLDS_ROW_STILL.split(",").map((s) => s.trim())).toEqual([
			"input",
			"select",
			"textarea",
			'[role="slider"]',
		]);
	});

	it("holds the row for a slider and a field, not for its name or a box to tick", () => {
		expect(holdsRowStill(element("div", "slider"))).toBe(true);
		expect(holdsRowStill(element("input"))).toBe(true);
		expect(holdsRowStill(element("select"))).toBe(true);
		expect(holdsRowStill(element("span"))).toBe(false);
		expect(holdsRowStill(element("button"))).toBe(false);
		expect(holdsRowStill(null)).toBe(false);
	});
});
