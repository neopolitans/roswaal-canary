/**
 * A project's tile picture: its own once one is kept, the example's it was
 * started from until then, and neither once another project takes its root.
 */

import { beforeEach, describe, expect, it } from "vitest";
import {
	forgetPicture,
	keepPicture,
	startedFromExample,
	tilePictures,
} from "../src/app/projectPictures.js";

const EXAMPLES = { "cliffside-haven": ["haven.jpg", "haven-oil.jpg"], demo: ["demo.jpg"] };
const OWN = "data:image/jpeg;base64,AAAA";

beforeEach(() => {
	const kept = new Map<string, string>();
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => kept.set(k, v),
			removeItem: (k: string) => kept.delete(k),
		},
	});
});

describe("a project's tile picture", () => {
	it("is the example's first picture until the project has its own", () => {
		startedFromExample("/copy", "cliffside-haven");
		expect(tilePictures(EXAMPLES)["/copy"]).toBe("haven.jpg");
		keepPicture("/copy", OWN);
		expect(tilePictures(EXAMPLES)["/copy"]).toBe(OWN);
	});

	it("is nothing for a project from no example, or from one with no picture", () => {
		startedFromExample("/odd", "no-such-example");
		expect(tilePictures(EXAMPLES)).toEqual({});
	});

	it("is forgotten, both kinds, when another project takes the root", () => {
		startedFromExample("/project", "cliffside-haven");
		keepPicture("/project", OWN);
		startedFromExample("/other", "demo");
		forgetPicture("/project");
		expect(tilePictures(EXAMPLES)).toEqual({ "/other": "demo.jpg" });
	});
});
