/**
 * The new front page as the site builds it (`scripts/lib/frontPage.mjs`): what it must carry that the page before it did, and
 * that nothing in it runs but its one script file, as the site's policy asks.
 */
import { describe, expect, it } from "vitest";

// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { FRONT_SCRIPT, filmSets, frontPage } from "../scripts/lib/frontPage.mjs";
import { PREFERENCES_KEY } from "../src/app/preferences.js";
import { withCspMeta } from "../src/core/csp.js";

const html: string = frontPage("9.9.9", { canary: false, backup: false });

describe("the front page", () => {
	it("has no script of its own in the page, and no handler in its markup", () => {
		const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
		for (const [, attrs, body] of scripts) {
			if (attrs.includes("application/ld+json")) continue;
			expect(attrs).toContain('src="front/front.js?v=9.9.9"');
			expect(body).toBe("");
		}
		expect(html).not.toMatch(/\son[a-z]+="/);
		expect(withCspMeta(html)).toContain("Content-Security-Policy");
	});

	it("leads to the editor, the docs and the notices", () => {
		expect(html).toContain('<a class="go" href="try.html"');
		expect(html).toContain('href="docs/"');
		expect(html).toContain('href="docs/attributions.html"');
		expect(html).toContain("Roswaal 9.9.9");
		expect(html).toContain("not affiliated with, endorsed by or approved by any of them");
		expect(html).toContain('rel="icon"');
		expect(html).toContain('property="og:image"');
	});

	it("has nothing of the draft's tools", () => {
		expect(html).not.toContain("Private draft");
		expect(html).not.toContain('id="tools"');
		// It reads whether Roswaal is set to less motion, and keeps nothing there itself.
		expect(FRONT_SCRIPT).not.toMatch(/localStorage(\.(setItem|removeItem|clear)|\[)/);
		expect(FRONT_SCRIPT.match(/localStorage/g)).toHaveLength(1);
	});

	it("asks the device and Roswaal's own setting for less motion, and goes on asking", () => {
		expect(FRONT_SCRIPT).toContain(`JSON.parse(localStorage.getItem('${PREFERENCES_KEY}')`);
		// The one place that asks the device: what is drawn by hand asks there too.
		expect(FRONT_SCRIPT.match(/matchMedia\('\(prefers-reduced-motion/g)).toHaveLength(1);
		for (const heard of ["'change'", "'storage'", "'pageshow'", "'visibilitychange'"])
			expect(FRONT_SCRIPT, heard).toMatch(new RegExp(`${heard},[^;]*hearCalm`));
	});

	it("is kept from search on the canary and the backup, and says which it is", () => {
		expect(html).not.toContain('name="robots"');
		const canary: string = frontPage("9.9.9", { canary: true, backup: false });
		expect(canary).toContain('<meta name="robots" content="noindex" />');
		expect(canary).toContain("<title>Roswaal canary");
		expect(canary).toContain("seeing the future of Roswaal!");
		// Said plainly, and then her way.
		expect(canary).toMatch(/class="wip">Work in Progress<[\s\S]*still finding its course/);
		expect(frontPage("9.9.9", { canary: false, backup: true })).toContain('content="noindex"');
	});

	it("is told which films the build has, and says what it shows only in a local build", () => {
		expect(html).not.toContain("data-film");
		expect(html).not.toContain("data-local");
		const local: string = frontPage("9.9.9", {
			canary: false,
			films: ["full", "small"],
			local: true,
		});
		expect(local).toContain('data-film="full small"');
		expect(local).toContain(" data-local");
		expect(filmSets(null)).toEqual([]);
	});

	it("has the opening line in type until the handwriting is there, with the badges over it", () => {
		expect(html).toContain("The flow of creation, in your palms.");
		expect(html).not.toContain("data-hand");
		// each tag: its sign, one drawing, then its word
		for (const [name, to] of [
			["Sketch", "#s1"],
			["Shape", "#s2"],
			["Build", "#s5"],
			["Script", "#s7"],
		])
			expect(html).toMatch(
				new RegExp(
					`<a href="${to}"><svg viewBox="0 -960 960 960" aria-hidden="true"><path [^>]*/></svg>${name}</a>`,
				),
			);
		expect(FRONT_SCRIPT).toContain("__HAND");
	});

	it("has nine steps in order, each with its count, and the hands after them", () => {
		const heads = [...html.matchAll(/<span class="num"[^>]*>(\d) of 9<\/span><h2[^>]*>([^<]*)</g)];
		expect(heads.map((m) => `${m[1]} ${m[2]}`)).toEqual([
			"1 Sketch in Space",
			"2 Shape Freely",
			"3 Define Brushes",
			"4 Draw Water",
			"5 Build Places",
			"6 Reshade Your World",
			"7 Edit Models",
			"8 Script",
			"9 Everywhere",
		]);
		expect(html).toContain(">Edit your experiences and see them as your players will.</p>");
		expect(html).toContain(">Capture their beauty with all-new Effects.</p>");
		expect(html.indexOf("Everywhere")).toBeLessThan(html.indexOf("And it's yours!"));
		// the last words are written by hand over the real heading, which stays in the page
		expect(html).toContain('data-yours="front/yours.json');
		expect(html).toMatch(/<h2 id="h9"[^>]*>And it's yours!<\/h2>/);
		expect(FRONT_SCRIPT).toContain("dataset.yours");
		// a dot for the logo screen, each step and the hands
		expect(html.match(/<li><a href="#s/g)?.length).toBe(11);
	});

	it("shows none of its neighbours' handles at Reshade Your World, and has its paintings ready ahead", () => {
		// Both steps beside it play handles (the street's house, the lantern): each is held back by how much the page stands at it.
		expect(
			FRONT_SCRIPT.match(/near[56]=\([^;,]*\)\*\(1-smooth\(atExtra\(\)\*1\.6\)\)/g)?.length,
		).toBe(2);
		// There the street stands quickly, not house by house as at Build Places.
		expect(FRONT_SCRIPT).toContain("g===5?(atExtra()>.5?1.2:10)");
		// The label of the painting that is there fills for as long as that stays.
		expect(FRONT_SCRIPT).toContain("bar.style.animationDuration=Math.max(3100,held-now)+'ms'");
		// The paintings are fetched once the page rests, wherever it stands.
		expect(FRONT_SCRIPT).toContain("if(fits()&&(early||Math.abs(pageAt()-HERE)<1.6))load();");
	});

	it("goes on from a leg that is not done by the next one, and turns round her only for a far jump", () => {
		const go = FRONT_SCRIPT.slice(FRONT_SCRIPT.indexOf("function go(i)"));
		const on = go.indexOf("i===leg.b+leg.b-leg.a");
		expect(on).toBeGreaterThan(0);
		expect(on).toBeLessThan(go.indexOf("turnTo(home,i)"));
		// With less motion asked for it is a fade, and no turn.
		expect(go).toContain("else if(calm.matches)rest(i);else turnTo(home,i)");
	});

	it("asks for the film and for her pieces only where each is shown", () => {
		expect(FRONT_SCRIPT).toContain("front/film/");
		expect(FRONT_SCRIPT).toContain("front/data-");
		expect(FRONT_SCRIPT).toContain("mediaCapabilities");
	});
});
