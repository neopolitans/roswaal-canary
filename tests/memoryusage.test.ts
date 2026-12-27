/**
 * The memory bar: its line, with the 3D view's part, what is in use and the
 * total as far as each is known; its parts, and who says how much each holds;
 * whose memory it may show; and the routes behind it.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { heldBy, heldHere, holdsMemory } from "../src/app/heldMemory.js";
import { HELD_PARTS } from "../src/core/heldMemory.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	MEMORY_KINDS,
	type MemoryKind,
} from "../src/extensions/placeEditor/app/viewport/gpuMemory.js";
import { MemoryFace } from "../src/extensions/placeEditor/MemoryUsage.js";
import {
	aboutText,
	COUNTED,
	gbText,
	type MemoryFacts,
	memoryFigures,
	pageSystem,
	roughMemory,
	roughText,
	sameMachine,
	VIEW_PARTS,
} from "../src/extensions/placeEditor/memoryFigures.js";
import { offerViewMemory, viewMemory } from "../src/extensions/placeEditor/viewMemory.js";
import { createDaemon } from "../src/server/app.js";
import { heldPlaces, readPlaceBytes } from "../src/server/held.js";
import { ApiSession } from "../src/server/routes.js";
import { startedOverSsh, systemMemory } from "../src/server/systemMemory.js";
import { Volume } from "../src/web/volume.js";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
type Kinds = Partial<Record<MemoryKind, number>>;
/** A view that holds so many bytes of each kind. */
const view = (kinds: Kinds): MemoryFacts["view"] => ({
	total: Object.values(kinds).reduce((n, b) => n + b, 0),
	kinds: Object.entries(kinds).map(([kind, bytes]) => ({
		kind: kind as MemoryKind,
		bytes,
		count: 1,
	})),
});
const facts = (given: Partial<MemoryFacts>) =>
	memoryFigures({ system: null, rough: null, view: null, held: {}, ...given });
const said = (given: Partial<MemoryFacts>) =>
	facts(given)
		.line.map((p) => `${p.label} (${p.value})`)
		.join(", ");
const html = (given: Partial<MemoryFacts>, open = false) =>
	renderToStaticMarkup(createElement(MemoryFace, { figures: facts(given), open }));

describe("the memory line's words", () => {
	it("rounds to one place, and drops a zero", () => {
		expect(gbText(17.54 * GB)).toBe("17.5 GB");
		expect(gbText(16 * GB)).toBe("16 GB");
		expect(gbText(0)).toBe("0 GB");
	});

	it("marks an estimate as one, and rounds it as one", () => {
		expect(aboutText(0.42 * GB)).toBe("~430 MB");
		expect(aboutText(1.26 * GB)).toBe("~1.3 GB");
		expect(aboutText(0.99 * GB)).toBe("~1 GB");
		expect(aboutText(23.4 * MB)).toBe("~23 MB");
		expect(aboutText(0)).toBe("under 1 MB");
	});

	it("says a browser's total as rough, and as a floor where the browser may stop counting", () => {
		expect(roughText(4)).toBe("~4 GB");
		expect(roughText(8)).toBe("8 GB+");
		expect(roughText(16)).toBe("~16 GB");
		expect(roughText(32)).toBe("32 GB+");
		expect(roughText(null)).toBe("");
	});

	it("reads the browser's figure only where it is one", () => {
		expect(roughMemory(8)).toBe(8);
		for (const odd of [undefined, null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, "8"])
			expect(roughMemory(odd)).toBeNull();
	});
});

describe("the memory line", () => {
	const system = { total: 32 * GB, used: 16 * GB };
	const some = view({ images: 350 * MB });

	it("is short in a browser, and in full to a screen reader", () => {
		expect(said({ rough: 32, view: some })).toBe("3D View (~350 MB), Total (32 GB+)");
		expect(facts({ rough: 32, view: some }).spoken).toBe(
			"Memory. The 3D view uses about 350 MB. This device has 32 GB or more in total.",
		);
		expect(said({ rough: 4 })).toBe("3D View (closed), Total (~4 GB)");
	});

	it("says what is in use where the daemon knows", () => {
		expect(said({ system, view: some })).toBe("3D View (~350 MB), In Use (16 GB), Total (32 GB)");
		expect(facts({ system }).spoken).toBe(
			"Memory. The 3D view is closed. 16 GB of 32 GB is in use.",
		);
	});

	it("says in words when it is nearly full", () => {
		expect(facts({ system: { total: 10 * GB, used: 8.9 * GB } }).full).toBe(false);
		const given = { system: { total: 10 * GB, used: 9 * GB } };
		expect(facts(given).full).toBe(true);
		expect(said(given)).toContain("In Use (9 GB, nearly full)");
	});

	it("leaves out what is not known, or still asked for", () => {
		expect(said({})).toBe("3D View (closed)");
		expect(said({ system: undefined, rough: 8 })).toBe("3D View (closed)");
		// A Mac's total, exact, without its use.
		expect(said({ system: { total: 16 * GB, used: null }, rough: 8 })).toBe(
			"3D View (closed), Total (16 GB)",
		);
		expect(said({ system: { total: 8 * GB, used: 9 * GB } })).toContain("In Use (8 GB");
	});
});

describe("the memory bar", () => {
	const given = {
		view: view({ frame: 30 * MB, canvas: 10 * MB, buffers: 10 * MB, reflections: 50 * MB }),
		held: { own: 60 * MB, place: 40 * MB, steps: 0 },
	};

	it("gathers the view's kinds, and is shares of what Roswaal holds and of nothing else", () => {
		const { parts, sum } = facts({ ...given, system: { total: 32 * GB, used: 16 * GB } });
		expect(parts.map(({ id, share }) => [id, share])).toEqual([
			["frame", 0.25],
			["shadows", 0.25],
			["place", 0.2],
			["own", 0.3],
		]);
		expect(sum).toBe("~200 MB");
	});

	it("has a place for every kind the view counts", () => {
		const all = Object.fromEntries(Object.keys(MEMORY_KINDS).map((kind) => [kind, MB]));
		const { parts } = facts({ view: view(all) });
		expect(parts.reduce((n, { share }) => n + share, 0)).toBeCloseTo(1);
	});

	it("keeps its order as amounts change, and lists the largest first", () => {
		const order = (held: MemoryFacts["held"]) => facts({ ...given, held }).parts.map((p) => p.id);
		expect(order({ own: MB, place: 900 * MB })).toEqual(order({ own: 900 * MB, place: MB }));
		expect(facts(given).largest).toEqual(["own", "frame", "shadows", "place"]);
	});

	it("takes no number that is not one", () => {
		const { parts } = facts({ held: { place: Number.NaN, own: MB, terrain: -4 } });
		expect(parts.map(({ id }) => id)).toEqual(["own"]);
	});

	it("shows the bar and the line, and the list and what it leaves out once opened", () => {
		const shut = html(given);
		expect(shut).toContain('aria-expanded="false"');
		expect(shut).toContain('data-part="own"');
		expect(shut).not.toContain(COUNTED);
		expect(shut).not.toContain("aria-live");
		const open = html(given, true);
		expect(open).toContain('aria-expanded="true"');
		expect(open).toContain("Shadows and Reflections");
		expect(open).toContain(COUNTED);
	});

	it("tells the 3D view's parts from the rest by more than their colour", () => {
		const open = html(given, true);
		expect(open).toMatch(/data-part="own" data-held="true"/);
		expect(open).not.toMatch(/data-part="frame" data-held/);
	});

	it("has a colour for every part", () => {
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		for (const id of [...Object.keys(VIEW_PARTS), ...Object.keys(HELD_PARTS)])
			expect(css, id).toContain(`.memory-usage [data-part="${id}"]`);
	});
});

describe("who holds memory", () => {
	it("is asked for its size each time, and no more once it has let go", () => {
		let size = 3;
		const before = heldHere().terrain ?? 0;
		const end = holdsMemory("a test", () => ({ terrain: size }));
		expect(heldHere().terrain).toBe(before + 3);
		size = 5;
		expect(heldHere().terrain).toBe(before + 5);
		expect(heldBy().map(({ name }) => name)).toContain("a test");
		end();
		expect(heldHere().terrain ?? 0).toBe(before);
	});

	it("counts a project's files in memory as they come and go", async () => {
		const volume = new Volume({ "/p/place.rbxl": new Uint8Array(500), "/p/a.luau": "12345" });
		expect(volume.held).toEqual({ place: 500, graphs: 5 });
		await volume.writeFile("/p/a.luau", "12", "utf8");
		expect(volume.held.graphs).toBe(2);
		await volume.rename("/p/place.rbxl", "/p/other.rbxl");
		expect(volume.held.place).toBe(500);
		await volume.rm("/p", { recursive: true });
		expect(volume.held).toEqual({ place: 0, graphs: 0 });
	});

	it("goes through a place once, and by its count after an edit", () => {
		const doc = readRbx(
			new Uint8Array(readFileSync(new URL("./fixtures/terrain-region.rbxl", import.meta.url))),
		);
		const first = readPlaceBytes(doc);
		expect(first).toBeGreaterThan(doc.instances.length * 1000);
		// A property gone since is not looked for.
		for (const { props } of doc.instances) props.clear();
		expect(readPlaceBytes(doc)).toBe(first);
		doc.instances.push(...doc.instances);
		expect(readPlaceBytes(doc)).toBeCloseTo(first * 2);
	});

	it("counts a place read, and its file once however many hold it", () => {
		const bytes = new Uint8Array(
			readFileSync(new URL("./fixtures/terrain-region.rbxl", import.meta.url)),
		);
		const doc = readRbx(bytes);
		expect(heldPlaces([doc, doc], [bytes, bytes]).place).toBe(
			readPlaceBytes(doc) + bytes.buffer.byteLength,
		);
	});

	it("is answered by every host, with what it adds of its own", async () => {
		expect(await new ApiSession().handle("GET", "/system/held")).toEqual({ held: { place: 0 } });
		const host = new ApiSession({ held: () => ({ own: 7, place: 2 }) });
		expect(await host.handle("GET", "/system/held")).toEqual({ held: { own: 7, place: 2 } });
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
		const [one, two] = [1, 2].map((total) => ({ total, kinds: [] }));
		const first = offerViewMemory(() => one);
		const second = offerViewMemory(() => two);
		first();
		expect(viewMemory()).toBe(two);
		second();
		expect(viewMemory()).toBeNull();
	});
});
