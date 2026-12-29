/**
 * A project's tile in the projects gallery, pressed: "Could not be opened",
 * with the offer to take it off the list, is for one that could not be. An
 * answer of no, to another Roswaal's project or to the browser asking for a
 * folder, leaves the tile as it was (the author, on an M2 iPad, 23 Dec 2026).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { openingTile } from "../src/app/IntroPanel.jsx";
import { askingVersion, ProjectVersionError } from "../src/app/projectVersion.js";

const source = (file: string) =>
	readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const pressed = async (open: () => Promise<boolean>) => {
	const [opened, failed] = [vi.fn(), vi.fn()];
	await openingTile(open, opened, failed);
	return { opened: opened.mock.calls.length, failed: failed.mock.calls.length };
};

describe("a project's tile", () => {
	it("closes the gallery once the project is open", async () => {
		expect(await pressed(async () => true)).toEqual({ opened: 1, failed: 0 });
	});

	it("says nothing where another Roswaal's project was declined", async () => {
		const refused = async () => {
			throw new ProjectVersionError("Refused.", "/game", {
				kind: "newer",
				savedWith: "9.0.0",
				build: "1.1.0",
			});
		};
		const declined = async () => (await askingVersion(refused, async () => false)) !== null;
		expect(await pressed(declined)).toEqual({ opened: 0, failed: 0 });
	});

	it("says so where it could not be opened", async () => {
		expect(await pressed(() => Promise.reject(new Error("Gone.")))).toEqual({
			opened: 0,
			failed: 1,
		});
	});

	it("is this tab's own opening by its name, and another's is followed without opening it again", () => {
		const app = source("../src/app/App.tsx");
		expect(app).toContain("if (!root || root === open || by === thisTab()) return;");
		expect(app).toContain('await loadProject(to, "follow");');
		// What still waited to be written would go into the other project.
		const leave = app.slice(
			app.indexOf("const leaveDocuments ="),
			app.indexOf("const loadProject ="),
		);
		expect(leave).toContain('saves.drop("");');
		expect(app.match(/store\.closeAll\(\)/g)).toHaveLength(1);
	});

	it("is written, drawings too, before a folder on the disk takes its place", () => {
		const site = source("../src/web/main.tsx");
		for (const [start, mount] of [
			["async function openFolder(", "transport.mount(handle"],
			["async function makeNewProject(", "transport.mount(handle"],
		]) {
			const from = site.slice(site.indexOf(start));
			expect(from.indexOf("await settleOpen()"), start).toBeGreaterThan(0);
			expect(from.indexOf("await settleOpen()"), start).toBeLessThan(from.indexOf(mount));
		}
		const app = source("../src/app/App.tsx");
		expect(app).toContain("installSettling(settleProject)");
		const settle = app.slice(app.indexOf("const settlePlace ="));
		expect(settle.indexOf("await keepSketches()")).toBeLessThan(settle.indexOf("settleFile(null)"));
	});

	it("is told which by the editor, for a project and for a remembered folder", () => {
		const app = source("../src/app/App.tsx");
		const load = app.slice(
			app.indexOf("const loadProject ="),
			app.indexOf("const switchProject ="),
		);
		expect(load).toContain("if (!info) return false;");
		expect(load).toContain("if (quiet) throw err;");
		const actions = source("../src/app/useProjectActions.ts");
		const reopen = actions.slice(
			actions.indexOf("const reopenFolder ="),
			actions.indexOf("const resetProject ="),
		);
		expect(reopen).toContain("if (!opened) return false;");
		expect(reopen).toContain("throw err;");
		expect(reopen).toContain('return loadProject(opened.root, false, true, "kept");');
	});
});
