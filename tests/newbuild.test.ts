/**
 * A page of the website kept across a deploy (newBuild.ts): how it finds it
 * is an old one, and what it says.
 */

import { describe, expect, it } from "vitest";
import { isOtherBuild, pageStateText } from "../src/app/newBuild.js";

const SITE = "https://canary.roswaal.app/assets/";
const build = { scripts: ["assets/main-NEW.js", "assets/shared-SAME.js", "assets/try-NEW.js"] };

describe("whether the site has another build", () => {
	it("is no while every script the page names is still there", () => {
		expect(isOtherBuild([`${SITE}shared-SAME.js`, `${SITE}main-NEW.js?v=1`], build)).toBe(false);
	});

	it("is yes once one is gone, though parts the deploy left alone are not", () => {
		expect(isOtherBuild([`${SITE}shared-SAME.js`, `${SITE}main-OLD.js`], build)).toBe(true);
	});

	it("is never guessed: nothing said by the page or the site is no", () => {
		for (const said of [null, {}, { scripts: [] }, { scripts: "main" }, "<h1>404</h1>"])
			expect(isOtherBuild([`${SITE}main-OLD.js`], said)).toBe(false);
		expect(isOtherBuild([], build)).toBe(false);
	});
});

describe("what the banner says", () => {
	it("is nothing while nothing is wrong", () => {
		expect(pageStateText({ updated: false, broken: false })).toBeNull();
	});

	it("says to refresh for the latest version, and for the projects where they cannot be reached", () => {
		expect(pageStateText({ updated: true, broken: false })).toContain("latest version");
		expect(pageStateText({ updated: true, broken: true })).toContain("your projects");
	});

	it("does not claim an update that is not known of", () => {
		const text = pageStateText({ updated: false, broken: true });
		expect(text).toContain("connection");
		expect(text).not.toContain("updated");
	});
});
