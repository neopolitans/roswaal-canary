/**
 * The memory bar: what it says of the memory in use, the 3D view's part and
 * the total, when each is known, rough or not known; whose memory it may show;
 * and the daemon's route behind it, which the website does not have.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MemoryFace } from "../src/extensions/placeEditor/MemoryUsage.js";
import {
	gbText,
	type MemoryFacts,
	memoryFigures,
	pageSystem,
	roughMemory,
	roughText,
	sameMachine,
	viewText,
} from "../src/extensions/placeEditor/memoryFigures.js";
import { offerViewMemory, viewMemory } from "../src/extensions/placeEditor/viewMemory.js";
import { createDaemon } from "../src/server/app.js";
import { ApiSession } from "../src/server/routes.js";
import { startedOverSsh, systemMemory } from "../src/server/systemMemory.js";

const GB = 1024 ** 3;
const facts = (given: Partial<MemoryFacts>) =>
	memoryFigures({ system: null, rough: null, view: null, ...given });
const said = (given: Partial<MemoryFacts>) =>
	facts(given).parts.map((p) => `${p.label} ${p.value}`);
const html = (given: Partial<MemoryFacts>, notes = false) =>
	renderToStaticMarkup(createElement(MemoryFace, { figures: facts(given), notes }));

describe("the memory bar's words", () => {
	it("rounds to one place, and drops a zero", () => {
		expect(gbText(17.54 * GB)).toBe("17.5 GB");
		expect(gbText(16 * GB)).toBe("16 GB");
		expect(gbText(0)).toBe("0 GB");
	});

	it("says the view's part as an estimate, and when no view is open", () => {
		expect(viewText(0.42 * GB)).toBe("about 430 MB");
		expect(viewText(0.01 * GB)).toBe("about 10 MB");
		expect(viewText(1.26 * GB)).toBe("about 1.3 GB");
		expect(viewText(0.99 * GB)).toBe("about 1 GB");
		expect(viewText(0)).toBe("under 10 MB");
		expect(viewText(null)).toBe("closed");
	});

	it("says a browser's total as rough, and as a floor where the browser may stop counting", () => {
		expect(roughText(4)).toBe("about 4 GB");
		expect(roughText(8)).toBe("8 GB or more");
		expect(roughText(16)).toBe("about 16 GB");
		expect(roughText(32)).toBe("32 GB or more");
		expect(roughText(null)).toBe("not known");
	});

	it("reads the browser's figure only where it is one", () => {
		expect(roughMemory(8)).toBe(8);
		for (const odd of [undefined, null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, "8"])
			expect(roughMemory(odd)).toBeNull();
	});
});

describe("the memory bar's figures", () => {
	const system = { total: 32 * GB, used: 16 * GB };

	it("shows the use, the view as a part of it, and the total", () => {
		const given = { system, view: 0.8 * GB, rough: 8 };
		expect(said(given)).toEqual(["In use 16 GB", "Roswaal's 3D view about 820 MB", "Total 32 GB"]);
		expect(facts(given).bar).toEqual({ used: 0.5, view: 0.8 / 32 });
		expect(facts(given).state).toBe("50% in use");
		expect(facts(given).spoken).toBe("16 GB of 32 GB in use");
	});

	it("says in words when it is nearly full", () => {
		expect(facts({ system: { total: 10 * GB, used: 8.9 * GB } }).full).toBe(false);
		const full = facts({ system: { total: 10 * GB, used: 9 * GB } });
		expect(full.state).toBe("Nearly full");
		expect(full.spoken).toBe("Nearly full: 9 GB of 10 GB in use");
	});

	it("never fills past the end, nor shows more of the view than is in use", () => {
		const over = facts({ system: { total: 8 * GB, used: 9 * GB }, view: 20 * GB });
		expect(over.bar).toEqual({ used: 1, view: 1 });
		expect(over.parts[0].value).toBe("8 GB");
		expect(facts({ system: { total: 8 * GB, used: 1 * GB }, view: 4 * GB }).bar).toEqual({
			used: 0.125,
			view: 0.125,
		});
		expect(facts({ system: { total: 8 * GB, used: -1 }, view: 0 }).bar).toEqual({
			used: 0,
			view: 0,
		});
	});

	it("draws no bar where the use is not known", () => {
		expect(facts({ rough: 8, view: 0.4 * GB }).bar).toBeNull();
		expect(said({ rough: 8, view: 0.4 * GB })).toEqual([
			"Roswaal's 3D view about 410 MB",
			"Total 8 GB or more",
		]);
		expect(said({})).toEqual(["Roswaal's 3D view closed", "Total not known"]);
		// A Mac's total, exact, without its use.
		expect(said({ system: { total: 16 * GB, used: null }, rough: 8 })).toEqual([
			"Roswaal's 3D view closed",
			"Total 16 GB",
		]);
	});

	it("claims nothing while it is asking", () => {
		const asking = facts({ system: undefined, rough: 8 });
		expect(asking.state).toBe("");
		expect(asking.parts.map((p) => p.value)).toEqual(["checking", "closed", "checking"]);
	});
});

describe("the memory bar as drawn", () => {
	it("is a meter with its value in words, and nothing that speaks as it changes", () => {
		const drawn = html({ system: { total: 32 * GB, used: 16 * GB }, view: GB }, true);
		expect(drawn).toContain('role="meter"');
		expect(drawn).toContain('aria-valuenow="50"');
		expect(drawn).toContain('aria-valuetext="16 GB of 32 GB in use"');
		expect(drawn).not.toContain("aria-live");
		expect(drawn).toContain("may use the card&#x27;s memory instead");
	});

	it("has no meter on the website", () => {
		const drawn = html({ rough: 8, view: GB }, true);
		expect(drawn).not.toContain("meter");
		expect(drawn).toContain("isn&#x27;t known here");
	});
});

describe("whose memory it is", () => {
	it("asks only for a page at a loopback address on a computer the daemon runs on", () => {
		expect(pageSystem("127.0.0.1", "Windows", 0)).toBe("win32");
		expect(pageSystem("localhost", "Win32", 10)).toBe("win32");
		expect(pageSystem("[::1]", "MacIntel", 0)).toBe("darwin");
		expect(pageSystem("localhost", "Linux x86_64", 0)).toBe("linux");
		expect(pageSystem("192.168.1.20", "Windows", 0)).toBeNull();
		expect(pageSystem("roswaal.app", "Windows", 0)).toBeNull();
		// A tablet through a forwarded port: an iPad calls itself a Mac.
		expect(pageSystem("localhost", "MacIntel", 5)).toBeNull();
		expect(pageSystem("localhost", "Linux armv8l", 5, "Mozilla (Linux; Android 15)")).toBeNull();
		// A Chromebook's Linux is a machine of its own inside it.
		expect(pageSystem("localhost", "CrOS", 0)).toBeNull();
	});

	it("refuses a total the browser's own figure rules out", () => {
		expect(sameMachine(64 * GB, 8)).toBe(true);
		expect(sameMachine(64 * GB, 32)).toBe(true);
		expect(sameMachine(3.8 * GB, 4)).toBe(true);
		expect(sameMachine(5.9 * GB, 8)).toBe(true);
		expect(sameMachine(64 * GB, 4)).toBe(false);
		expect(sameMachine(64 * GB, 16)).toBe(false);
		expect(sameMachine(2 * GB, 8)).toBe(false);
		expect(sameMachine(64 * GB, null)).toBe(true);
	});

	it("is not given by a daemon started over SSH", () => {
		expect(startedOverSsh({})).toBe(false);
		expect(startedOverSsh({ SSH_CONNECTION: "10.0.0.2 1 10.0.0.1 22" })).toBe(true);
	});
});

describe("the daemon's totals", () => {
	const from = { platform: "win32", total: 32 * GB, free: 20 * GB };

	it("are the total and what is not free", () => {
		expect(systemMemory("win32", from)).toEqual({ total: 32 * GB, used: 12 * GB });
		expect(systemMemory("win32", { ...from, free: 40 * GB })?.used).toBe(0);
	});

	it("leave out a Mac's use, which would always read as full", () => {
		expect(systemMemory("darwin", { ...from, platform: "darwin" })).toEqual({
			total: 32 * GB,
			used: null,
		});
	});

	it("are null for a page on another system, or a total of nothing", () => {
		expect(systemMemory("win32", { ...from, platform: "linux" })).toBeNull();
		expect(systemMemory("win32", { ...from, total: 0 })).toBeNull();
	});
});

describe("GET /system/memory", () => {
	const able = new ApiSession({
		capabilities: { memory: (page) => (page === "win32" ? { total: 4, used: 1 } : null) },
	});
	const status = (session: ApiSession, on?: string) =>
		session.handle("GET", "/system/memory", { query: on === undefined ? {} : { on } }).then(
			() => 200,
			(err: { status?: number }) => err.status,
		);

	it("answers two totals and nothing else", async () => {
		expect(await able.handle("GET", "/system/memory", { query: { on: "win32" } })).toEqual({
			memory: { total: 4, used: 1 },
		});
		expect(await able.handle("GET", "/system/memory", { query: { on: "linux" } })).toEqual({
			memory: null,
		});
	});

	it("wants to know what the page is on", async () => {
		expect(await status(able)).toBe(400);
		expect(await status(able, "toaster")).toBe(400);
	});

	it("is not on the website, which says so in its abilities", async () => {
		const website = new ApiSession();
		expect(await status(website, "win32")).toBe(501);
		expect(await website.handle("GET", "/health")).toMatchObject({ capabilities: [] });
		expect(await able.handle("GET", "/health")).toMatchObject({ capabilities: ["memory"] });
	});

	it("is on the daemon", () => {
		expect(Object.keys(createDaemon({ token: "k".repeat(64) }).session.routes)).toContain(
			"GET /system/memory",
		);
	});
});

describe("the open view's figure", () => {
	it("is the last view's offered, and gone when it closes", () => {
		expect(viewMemory()).toBeNull();
		const first = offerViewMemory(() => 1);
		const second = offerViewMemory(() => 2);
		first();
		expect(viewMemory()).toBe(2);
		second();
		expect(viewMemory()).toBeNull();
	});
});
