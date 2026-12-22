/**
 * The place editor's asset count: what a place needs, what arrived, what is
 * on the GPU, and what will not come, and the card's words for each.
 */

import { describe, expect, it } from "vitest";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { DEFAULT_SKY, isDefaultSkyImage } from "../src/core/rbx/defaultSky.js";
import {
	AssetTally,
	assetsMissing,
	assetsPending,
	assetWords,
	notLoadedText,
	unionBoxesText,
} from "../src/extensions/placeEditor/app/viewport/assetProgress.js";
import { skyboxOf } from "../src/extensions/placeEditor/core/lighting.js";

describe("AssetTally", () => {
	it("counts needed, then arrived, then uploaded", () => {
		const tally = new AssetTally();
		tally.begin();
		for (const key of ["image:1", "image:2", "mesh:3", "look:4"]) tally.want(key, true);
		expect(tally.progress).toMatchObject({ needed: 4, arrived: 0, uploaded: 0, failed: 0 });
		expect(assetsPending(tally.progress)).toBe(4);

		tally.arrive("image:1");
		tally.arrive("mesh:3");
		expect(tally.progress).toMatchObject({ arrived: 2, uploaded: 0 });

		tally.give("image:1");
		expect(tally.progress).toMatchObject({ arrived: 2, uploaded: 1 });
		expect(assetsPending(tally.progress)).toBe(3);

		tally.give("mesh:3");
		tally.arrive("image:2");
		tally.give("image:2");
		tally.arrive("look:4");
		tally.give("look:4");
		expect(tally.progress).toMatchObject({ needed: 4, arrived: 4, uploaded: 4 });
		expect(assetsPending(tally.progress)).toBe(0);
	});

	it("counts the same key once", () => {
		const tally = new AssetTally();
		tally.want("image:1", true);
		tally.want("image:1");
		expect(tally.progress.needed).toBe(1);
	});

	it("counts failures and sign-ins as not coming, not pending", () => {
		const tally = new AssetTally();
		for (const key of ["image:1", "image:2", "mesh:3", "sky:4"]) tally.want(key, true);
		tally.notAsked("image:1", "sign-in");
		tally.notAsked("mesh:3", "unavailable");
		tally.notAsked("sky:4", "offline");
		tally.fail("image:2");
		const p = tally.progress;
		expect(p).toMatchObject({ failed: 2, signIn: 1, unavailable: 1, uploaded: 0 });
		expect(assetsMissing(p)).toBe(4);
		expect(assetsPending(p)).toBe(0);
	});

	it("keeps why an asset was not asked for when its empty answer comes after", () => {
		const tally = new AssetTally();
		tally.want("image:1", true);
		tally.notAsked("image:1", "sign-in");
		tally.fail("image:1");
		expect(tally.progress).toMatchObject({ signIn: 1, failed: 0 });
	});

	it("leaves an answer that came alone when told nothing was asked", () => {
		const tally = new AssetTally();
		tally.want("image:1", true);
		tally.arrive("image:1");
		tally.notAsked("image:1", "sign-in");
		expect(tally.progress).toMatchObject({ arrived: 1, signIn: 0 });
	});

	it("counts an upload that fails as failed", () => {
		const tally = new AssetTally();
		tally.want("image:1", true);
		tally.arrive("image:1");
		tally.fail("image:1");
		expect(tally.progress).toMatchObject({ arrived: 0, failed: 1 });
	});

	it("keeps what arrived across a new view, but not what was uploaded", () => {
		const tally = new AssetTally();
		tally.want("image:1", true);
		tally.give("image:1");
		tally.begin();
		expect(tally.progress.needed).toBe(0);
		tally.want("image:1");
		expect(tally.progress).toMatchObject({ needed: 1, arrived: 1, uploaded: 0 });
	});

	it("asks again for what failed, and counts it pending", () => {
		const tally = new AssetTally();
		tally.want("mesh:1", true);
		tally.fail("mesh:1");
		tally.begin();
		tally.want("mesh:1", true);
		expect(tally.progress).toMatchObject({ needed: 1, failed: 0 });
		expect(assetsPending(tally.progress)).toBe(1);
	});

	it("counts only what the view needs now", () => {
		const tally = new AssetTally();
		tally.want("image:1", true);
		tally.begin();
		tally.want("image:2", true);
		tally.give("image:1");
		expect(tally.progress).toMatchObject({ needed: 1, uploaded: 0 });
	});

	it("tells its listener of each change", () => {
		let heard = 0;
		const tally = new AssetTally(() => heard++);
		tally.want("image:1", true);
		tally.arrive("image:1");
		tally.give("image:1");
		expect(heard).toBe(3);
	});
});

/**
 * Cliffside Haven on the website, signed out (rc.20): its Sky is Studio's
 * default, whose images only Sign in with Roblox downloads. They were counted
 * as needing a sign-in, which the card said again after any edit.
 */
describe("an edit, signed out, on a place with the default Sky", () => {
	const looks = ["look:4", "look:5", "look:6"];
	const sky = [...new Set([DEFAULT_SKY.Bk, DEFAULT_SKY.Dn, DEFAULT_SKY.Up])].map(
		(id) => `sky:${id}`,
	);
	const sun = `sun:${DEFAULT_SKY.Sun}`;

	/** The place opened, as the controller counts it: looks given, the Sky not asked for. */
	function opened(): AssetTally {
		const tally = new AssetTally();
		tally.begin();
		for (const key of [...looks, ...sky, sun]) tally.want(key, true);
		for (const key of looks) {
			tally.arrive(key);
			tally.give(key);
		}
		// loadImages answers "sign-in"; the default Sky is stood in for, then its empty answer comes.
		for (const key of [...sky, sun]) {
			tally.standIn(key);
			tally.fail(key);
		}
		return tally;
	}

	it("counts nothing as missing once the place is open", () => {
		const p = opened().progress;
		expect(p).toMatchObject({ needed: 3, arrived: 3, uploaded: 3, signIn: 0, failed: 0 });
		expect(assetsMissing(p)).toBe(0);
		expect(assetWords(p).head).toBe("All assets loaded");
	});

	it("keeps what arrived when a Part is added, and the Part's material adds no sign-in", () => {
		const tally = opened();
		// updatePlace: the looks again, kept; Plastic new; the lighting unchanged, so no Sky.
		for (const key of looks) tally.want(key, false);
		tally.want("look:31", true);
		tally.arrive("look:31");
		tally.give("look:31");
		const p = tally.progress;
		expect(p).toMatchObject({ needed: 4, arrived: 4, uploaded: 4, signIn: 0, failed: 0 });
		expect(assetsMissing(p)).toBe(0);
	});

	it("does not wait on the Sky again when an edit changes the lighting", () => {
		const tally = opened();
		for (const key of [...sky, sun]) tally.want(key, true);
		expect(assetsPending(tally.progress)).toBe(0);
		expect(assetsMissing(tally.progress)).toBe(0);
	});

	it("counts the Sky once it arrives after a sign-in", () => {
		const tally = opened();
		for (const key of sky) tally.want(key, true);
		for (const key of sky) tally.arrive(key);
		expect(tally.progress).toMatchObject({ needed: 3 + sky.length, arrived: 3 + sky.length });
	});

	it("still says a sign-in is needed for a Sky of the place's own", () => {
		const tally = new AssetTally();
		tally.want("sky:123", true);
		tally.notAsked("sky:123", "sign-in");
		expect(tally.progress).toMatchObject({ needed: 1, signIn: 1 });
	});

	it("knows the default Sky's images, as a new place has them", () => {
		const lighting = blankPlace().roots.find((r) => r.className === "Lighting");
		const box = skyboxOf(lighting?.children.find((c) => c.className === "Sky"));
		expect(box && Object.values(box).every(isDefaultSkyImage)).toBe(true);
		expect(isDefaultSkyImage(DEFAULT_SKY.Sun)).toBe(true);
		expect(isDefaultSkyImage("123")).toBe(false);
	});
});

describe("assetWords", () => {
	const none = { arrived: 0, uploaded: 0, failed: 0, signIn: 0, unavailable: 0 };

	it("counts what arrived while loading, then what is uploaded", () => {
		expect(assetWords({ ...none, needed: 230, arrived: 150, uploaded: 112 })).toEqual({
			head: "Loading assets 150 of 230",
			notes: [],
		});
		expect(assetWords({ ...none, needed: 230, arrived: 228, uploaded: 112, failed: 2 })).toEqual({
			head: "Uploading assets 112 of 230",
			notes: ["2 failed"],
		});
	});

	it("says all are loaded once they are", () => {
		expect(assetWords({ ...none, needed: 3, arrived: 3, uploaded: 3 }).head).toBe(
			"All assets loaded",
		);
	});

	it("names what did not come", () => {
		expect(
			assetWords({ ...none, needed: 10, arrived: 5, uploaded: 5, failed: 2, signIn: 3 }),
		).toEqual({
			head: "5 of 10 assets loaded",
			notes: ["2 failed", "3 need Sign in with Roblox"],
		});
		expect(assetWords({ ...none, needed: 4, unavailable: 4 }).notes).toEqual([
			"4 need roswaal serve",
		]);
	});
});

describe("what a report says was not loaded", () => {
	it("counts each kind the view was not given, and says the times leave them out", () => {
		const tally = new AssetTally();
		for (const key of ["mesh:1", "mesh:2", "mesh:3", "image:9", "union:5"]) tally.want(key);
		tally.give("mesh:1");
		tally.give("image:9");
		tally.notAsked("mesh:2", "unavailable");
		const gaps = {
			meshes: tally.gap("mesh:"),
			unions: tally.gap("union:"),
			images: tally.gap("image:"),
		};
		expect(gaps).toEqual({
			meshes: { needed: 3, missing: 2 },
			unions: { needed: 1, missing: 1 },
			images: { needed: 1, missing: 0 },
		});
		expect(notLoadedText(gaps)).toBe(
			"Not loaded: 2 of 3 meshes, 1 of 1 unions. Their parts are drawn as boxes, so these times leave their cost out.",
		);
	});

	it("says nothing where everything was drawn", () => {
		const none = { needed: 4, missing: 0 };
		expect(notLoadedText({ meshes: none, unions: none, images: none })).toBeNull();
		expect(notLoadedText(undefined)).toBeNull();
	});
});

describe("unions drawn as their boxes", () => {
	it("are said plainly, and not at all when there are none", () => {
		expect(unionBoxesText(0)).toBeNull();
		expect(unionBoxesText(1)).toBe("1 union drawn as a box: too many to build in this tab");
		expect(unionBoxesText(3200)).toBe(
			`${(3200).toLocaleString()} unions drawn as boxes: too many to build in this tab`,
		);
	});
});
