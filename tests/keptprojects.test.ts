/**
 * The website's projects, each kept in this browser until it is deleted: the
 * real worker over a disk that can fail at any write. Whatever fails, and
 * wherever, no project kept before it is changed or lost.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearsByTime, evictionNote, sizeText } from "../src/app/evictionNote.js";
import type { KeptShelf } from "../src/app/host.js";
import { VERSION } from "../src/cli/version.js";
import { fromMessage, WIRE_VERSION } from "../src/core/wire.js";
import { freeName } from "../src/web/kept.js";
import { disk, FakeDir } from "./fakeopfs.js";

vi.mock("virtual:roswaal-seed", () => ({
	default: { "roswaal.json": '{"schemaVersion":1}', "src/demo.luau": "return 'demo'\n" },
}));

const PLACE = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) % 256);
const config = (savedWith: string) => JSON.stringify({ schemaVersion: 1, savedWith });
const CONFIG = config(VERSION);

type Reply = { status: number; payload: Record<string, unknown> };
type Tab = {
	/** The tab itself, for `frozen`. */
	key: object;
	send: (message: object) => Promise<Reply>;
	request: (method: string, path: string, body?: object, query?: object) => Promise<Reply>;
	events: { event: string; data: { failure?: string | null } }[];
	zip: (name: string, text: string, more?: object) => Promise<Reply>;
	shelf: () => Promise<KeptShelf>;
	open: (name: string, more?: object) => Promise<Reply>;
	read: () => Promise<string>;
};

let root = new FakeDir();

/** The browser's Web Locks, shared by its tabs. A tab that goes lets go of all it holds. */
const table = new Map<string, { tab: object; lose: () => void }>();
let waitingLocks: (() => void)[] = [];
/** Tabs the browser has frozen, which hear of a lock taken from them only once they wake. */
const frozen = new Map<object, (() => void)[]>();
function locksOf(tab: object) {
	type Options = { ifAvailable?: boolean; steal?: boolean; signal?: AbortSignal };
	const free = (name: string, held: object) => {
		if (table.get(name) !== held) return;
		table.delete(name);
		for (const again of waitingLocks.splice(0)) again();
	};
	return {
		async request(name: string, options: Options, work: (lock: unknown) => unknown) {
			if (options.steal && table.has(name)) {
				table.get(name)?.lose();
				table.delete(name);
			}
			while (table.has(name)) {
				if (options.ifAvailable) return work(null);
				await new Promise<void>((resolve, reject) => {
					waitingLocks.push(resolve);
					options.signal?.addEventListener("abort", () => reject(new Error("AbortError")));
				});
			}
			let lose = () => {};
			const lost = new Promise<never>((_, reject) => {
				const tell = () => reject(new Error("AbortError"));
				lose = () => {
					const later = frozen.get(tab);
					if (later) later.push(tell);
					else tell();
				};
			});
			const held = { tab, lose };
			table.set(name, held);
			try {
				return await Promise.race([Promise.resolve(work({ name })), lost]);
			} finally {
				free(name, held);
			}
		},
		query: async () => ({ held: [...table.keys()].map((name) => ({ name })) }),
	};
}
/** Replies by message, over every tab: `postMessage` is looked up as each answers. */
const waiting = new Map<number, (reply: Reply) => void>();
let events: Tab["events"] = [];
let nextId = 1;
let tabsOpen: object[] = [];

/** A page opened on the site: a new worker, over whatever the disk holds. Any other is shut first, unless `beside`. */
async function visit({ beside = false } = {}): Promise<Tab> {
	const tab = {};
	if (!beside) {
		tabsOpen = [];
		table.clear();
		waitingLocks = [];
		events = [];
	}
	tabsOpen.push(tab);
	vi.resetModules();
	// The website's own swap (vite.web.config.ts): the project layer on the volume, not this disk.
	vi.doMock("../src/server/host.js", () => import("../src/web/host.js"));
	// Signed out, with nowhere to keep a sign-in.
	vi.doMock("../src/web/robloxSignIn.js", () => ({
		browserVault: () => ({ read: async () => null, write: async () => {}, forget: async () => {} }),
		channelReceiver: () => ({}),
	}));
	const scope = {
		location: { origin: "http://localhost" },
		postMessage(message: { kind: string; id: number; status: number; packed?: never } & Reply) {
			if (message.kind === "event") events.push(message as never);
			else
				waiting.get(message.id)?.({
					status: message.status,
					payload: (message.packed ? fromMessage(message.packed) : message.payload) as never,
				});
		},
		onmessage: null as ((e: { data: object }) => void) | null,
	};
	vi.stubGlobal("self", scope);
	vi.stubGlobal("navigator", {
		storage: { getDirectory: async () => root },
		locks: locksOf(tab),
	});
	await import("../src/web/worker.js");
	const hear = scope.onmessage;
	const send = (message: object) =>
		new Promise<Reply>((resolve) => {
			const id = nextId++;
			waiting.set(id, resolve);
			hear?.({ data: { ...message, id } });
		});
	const request: Tab["request"] = (method, path, body, query = {}) =>
		send({
			kind: "request",
			method,
			path,
			query,
			...(body ? { body: { wire: WIRE_VERSION, json: JSON.stringify(body) } } : {}),
		});
	const shelf = async () =>
		(await send({ kind: "kept", do: "list" })).payload as unknown as KeptShelf;
	return {
		key: tab,
		send,
		request,
		events,
		shelf,
		zip: (name, text, more = {}) =>
			send({
				kind: "import",
				name,
				files: { "roswaal.json": CONFIG, "src/a.luau": text },
				binaries: { "place.rbxl": PLACE },
				dirs: ["src", "empty"],
				...more,
			}),
		open: async (name, more = {}) => {
			const one = (await shelf()).projects.find((p) => p.name === name);
			return send({ kind: "kept", do: "open", project: one?.id, ...more });
		},
		read: async () =>
			String((await request("GET", "/source", undefined, { path: "src/a.luau" })).payload.text),
	};
}

/** What the disk holds for the project called `name`: its document's files, and its place. */
function stored(name: string) {
	const projects = root.dirs.get("projects");
	for (const dir of projects?.dirs.values() ?? []) {
		const text = dir.files.get("project.json");
		if (!text) continue;
		const doc = JSON.parse(Buffer.from(text.data).toString());
		if (doc.root !== `/${name}`) continue;
		const folder = JSON.parse(
			Buffer.from(dir.files.get("binaries.json")?.data ?? "null").toString(),
		);
		const place = folder?.folder
			? dir.dirs.get(folder.folder)?.files.get(encodeURIComponent(`/${name}/place.rbxl`))?.data
			: undefined;
		return { files: doc.files as Record<string, string>, dirs: doc.dirs as string[], place, dir };
	}
	return null;
}

/** The disk as a build from before several projects left it. */
function oldSite(name = "mine") {
	root = new FakeDir();
	const put = async (dir: FakeDir, file: string, data: Uint8Array) => {
		(await dir.getFileHandle(file, { create: true })).data = data as never;
	};
	const text = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
	return (async () => {
		const files = { [`/${name}/roswaal.json`]: CONFIG, [`/${name}/src/a.luau`]: "return 'old'\n" };
		await put(
			root,
			"project.json",
			text({ format: 1, version: "1.1.0-rc.28", files, dirs: [`/${name}/src`], root: `/${name}` }),
		);
		await put(root, "binaries.json", text({ folder: "binaries-1" }));
		const held = await root.getDirectoryHandle("binaries-1", { create: true });
		await put(held, encodeURIComponent(`/${name}/place.rbxl`), PLACE);
	})();
}

beforeEach(() => {
	root = new FakeDir();
	disk.writesLeft = Number.POSITIVE_INFINITY;
	disk.writes = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe("projects kept side by side", () => {
	it("keeps the one there when another is opened, and opens either again whole", async () => {
		const tab = await visit();
		expect((await tab.zip("one", "return 1\n")).status).toBe(200);
		expect((await tab.zip("two", "return 2\n")).status).toBe(200);
		expect((await tab.shelf()).projects.map((p) => [p.name, p.open]).sort()).toEqual([
			["one", false],
			["two", true],
		]);
		expect(stored("one")?.place).toEqual(PLACE);

		expect((await tab.open("one")).payload.root).toBe("/one");
		expect(await tab.read()).toBe("return 1\n");
		expect(stored("two")?.files["/two/src/a.luau"]).toBe("return 2\n");
		expect(stored("two")?.place).toEqual(PLACE);
		expect(stored("two")?.dirs).toContain("/two/empty");

		// The next visit opens the one opened last.
		const again = await visit();
		expect(await again.read()).toBe("return 1\n");
		expect((await again.shelf()).projects).toHaveLength(2);
	});

	it("writes a change made the moment before another is opened", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'edited'\n" });
		await tab.zip("two", "return 2\n");
		await tab.open("one");
		expect(await tab.read()).toBe("return 'edited'\n");
	});

	it("numbers a name another has, and frees it when that one is deleted", async () => {
		const tab = await visit();
		await tab.zip("same", "return 1\n");
		expect((await tab.zip("same", "return 2\n")).payload.root).toBe("/same-2");
		await tab.open("same");
		expect(await tab.read()).toBe("return 1\n");
		expect(freeName("Same", ["same", "same-2"])).toBe("Same-3");
	});

	it("gives a project the untouched demo's name", async () => {
		const tab = await visit();
		expect((await tab.zip("demo", "return 1\n")).payload.root).toBe("/demo");
		expect(await tab.read()).toBe("return 1\n");
		const again = await visit();
		expect(await again.read()).toBe("return 1\n");
	});

	it("deletes only what is asked, and never the one that is open", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.zip("two", "return 2\n");
		const { projects } = await tab.shelf();
		const id = (name: string) => projects.find((p) => p.name === name)?.id;
		expect((await tab.send({ kind: "kept", do: "delete", project: id("two") })).status).not.toBe(
			200,
		);
		expect((await tab.send({ kind: "kept", do: "delete", project: id("one") })).status).toBe(200);
		expect((await tab.shelf()).projects.map((p) => p.name)).toEqual(["two"]);
		expect(stored("two")?.place).toEqual(PLACE);
		expect(await tab.read()).toBe("return 2\n");
	});

	it("gives one that is not open its tags, and leaves the rest of it as it was", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.zip("two", "return 2\n");
		const before = (await tab.shelf()).projects;
		const id = (name: string) => before.find((p) => p.name === name)?.id;
		const was = stored("one");
		const tag = (name: string, tags: string[]) =>
			tab.send({ kind: "kept", do: "about", project: id(name), change: { tags } });
		expect((await tag("one", ["night", "build"])).status).toBe(200);
		const after = (await tab.shelf()).projects;
		expect(after.map((p) => [p.name, p.tags, p.savedAt])).toEqual(
			before.map((p) => [p.name, p.name === "one" ? ["Build", "night"] : [], p.savedAt]),
		);
		const now = stored("one");
		expect(now?.place).toEqual(PLACE);
		expect({ ...now?.files, "/one/roswaal.json": "" }).toEqual({
			...was?.files,
			"/one/roswaal.json": "",
		});
		// The open one's are the editor's to change, and are on the list once it is written.
		expect((await tag("two", ["Sketch"])).status).not.toBe(200);
		expect((await tab.request("PUT", "/project/about", { tags: ["Sketch"] })).payload).toEqual({
			tags: ["Sketch"],
			note: "",
		});
		expect((await tab.shelf()).projects.find((p) => p.name === "two")?.tags).toEqual(["Sketch"]);
		const told = await tab.send({
			kind: "kept",
			do: "about",
			project: id("one"),
			change: { note: "Stopped at the bridge." },
		});
		expect(
			(told.payload.projects as { name: string }[]).find((p) => p.name === "one"),
		).toMatchObject({ note: "Stopped at the bridge.", tags: ["Build", "night"] });
		// They go with it when it is opened again.
		await tab.open("one");
		expect((await tab.request("GET", "/project")).payload.config).toMatchObject({
			tags: ["Build", "night"],
			note: "Stopped at the bridge.",
		});
	});

	it("costs a project nothing when the disk fails as its tags are written", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.zip("two", "return 2\n");
		const one = (await tab.shelf()).projects.find((p) => p.name === "one");
		const was = stored("one");
		for (let at = 0; at < 4; at++) {
			disk.writesLeft = at;
			await tab.send({ kind: "kept", do: "about", project: one?.id, change: { note: "Late." } });
			disk.writesLeft = Number.POSITIVE_INFINITY;
			expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 1\n");
			expect(stored("one")?.place).toEqual(was?.place);
		}
		await tab.open("one");
		expect(await tab.read()).toBe("return 1\n");
	});
});

describe("a folder on the disk, opened over a kept project", () => {
	/** A project of its own on the disk, as the folder picker hands it over. */
	async function folder(): Promise<FakeDir> {
		const dir = new FakeDir("graph");
		const text = (value: string) => new TextEncoder().encode(value) as never;
		(await dir.getFileHandle("roswaal.json", { create: true })).data = text(CONFIG);
		const src = await dir.getDirectoryHandle("src", { create: true });
		(await src.getFileHandle("a.luau", { create: true })).data = text("return 'disk'\n");
		return dir;
	}
	async function mounted() {
		const tab = await visit();
		await tab.zip("haven", "return 1\n");
		const before = root.dirs.get("projects")?.all();
		const handle = await folder();
		expect((await tab.send({ kind: "mount", handle })).status).toBe(200);
		expect(await tab.read()).toBe("return 'disk'\n");
		return { tab, before, handle };
	}

	it("leaves that project as it was, listed by its own name and not as the one open", async () => {
		const { tab, before } = await mounted();
		const shelf = await tab.shelf();
		expect(shelf.projects.map((p) => [p.name, p.open, p.elsewhere])).toEqual([
			["haven", false, false],
		]);
		expect(shelf.folder).toBe(true);
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'saved'\n" });
		await tab.send({ kind: "kept", do: "list" });
		expect(root.dirs.get("projects")?.all()).toEqual(before);

		expect((await tab.open("haven")).payload.root).toBe("/haven");
		expect(await tab.read()).toBe("return 1\n");
		const after = await tab.shelf();
		expect([after.folder, after.projects[0].open]).toEqual([false, true]);
	});

	it("lets that project be deleted, and nothing writes it back", async () => {
		const { tab, handle } = await mounted();
		const id = (await tab.shelf()).projects[0].id;
		expect((await tab.send({ kind: "kept", do: "delete", project: id })).status).toBe(200);
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'saved'\n" });
		expect((await tab.shelf()).projects).toEqual([]);
		expect(await tab.read()).toBe("return 'saved'\n");
		expect(handle.all()["src/a.luau"]).toBe("return 'saved'\n");
		expect((await tab.zip("next", "return 2\n")).status).toBe(200);
		expect((await tab.shelf()).projects.map((p) => p.name)).toEqual(["next"]);
	});
});

describe("a write that names the project it is of", () => {
	const write = (tab: Tab, project: string | undefined, text: string) =>
		tab.send({
			kind: "request",
			method: "PUT",
			path: "/source",
			query: {},
			body: { wire: WIRE_VERSION, json: JSON.stringify({ path: "src/a.luau", text }) },
			...(project === undefined ? {} : { project }),
		});

	it("is refused once another is open, and neither of them changes", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.zip("two", "return 2\n");
		const late = await write(tab, "/one", "return 'late'\n");
		expect(late.status).toBe(409);
		expect(late.payload).toMatchObject({ code: "project-changed", root: "/two" });
		expect(await tab.read()).toBe("return 2\n");
		expect((await write(tab, "/two", "return 3\n")).status).toBe(200);
		expect(await tab.read()).toBe("return 3\n");
		// Written, so that nothing of it waits into the next test's disk.
		await tab.shelf();
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 1\n");
	});

	it("never lands in a folder on the disk, though that has the same name", async () => {
		const tab = await visit();
		await tab.zip("haven", "return 1\n");
		const dir = new FakeDir("haven");
		const text = (value: string) => new TextEncoder().encode(value) as never;
		(await dir.getFileHandle("roswaal.json", { create: true })).data = text(CONFIG);
		const src = await dir.getDirectoryHandle("src", { create: true });
		(await src.getFileHandle("a.luau", { create: true })).data = text("return 'disk'\n");
		const opened = await tab.send({ kind: "mount", handle: dir });
		expect(opened.payload.root).toBe("/disk/haven");
		expect((await write(tab, "/haven", "return 'late'\n")).status).toBe(409);
		expect(dir.all()["src/a.luau"]).toBe("return 'disk'\n");
		expect((await write(tab, "/disk/haven", "return 'own'\n")).status).toBe(200);
		expect(dir.all()["src/a.luau"]).toBe("return 'own'\n");
	});
});

describe("the one project kept before there were several", () => {
	it("is moved whole, opened, and gone from where it was", async () => {
		await oldSite();
		const tab = await visit();
		expect(await tab.read()).toBe("return 'old'\n");
		expect(stored("mine")?.place).toEqual(PLACE);
		expect([...root.files.keys(), ...root.dirs.keys()]).toEqual(["projects"]);
		// Moved, not worked on: no date is claimed for it.
		expect((await tab.shelf()).projects[0].savedAt).toBeNull();
	});

	it("is lost at no write that fails while it is moved, and is moved at the next visit", async () => {
		for (let n = 0; n < 12; n++) {
			await oldSite();
			disk.writesLeft = n;
			const tab = await visit();
			expect(await tab.read(), `opened with ${n} writes`).toBe("return 'old'\n");
			const { trouble } = await tab.shelf();
			if (root.files.has("project.json")) expect(trouble).toContain("could not be moved");
			disk.writesLeft = Number.POSITIVE_INFINITY;
			const next = await visit();
			expect(await next.read(), `after ${n} writes`).toBe("return 'old'\n");
			const { projects } = await next.shelf();
			expect(projects.filter((p) => p.name === "mine").length).toBeGreaterThan(0);
			expect(stored("mine")?.place, `place after ${n} writes`).toEqual(PLACE);
		}
	});

	it("written again by a tab still on the build before is one more project, not the open one", async () => {
		const tab = await visit();
		await tab.zip("new", "return 'new'\n");
		const kept = root;
		await oldSite("stale");
		for (const [name, file] of root.files) kept.files.set(name, file);
		for (const [name, dir] of root.dirs) kept.dirs.set(name, dir);
		root = kept;
		const next = await visit();
		expect(await next.read()).toBe("return 'new'\n");
		expect((await next.shelf()).projects.map((p) => p.name).sort()).toEqual(["new", "stale"]);
	});
});

describe("two tabs", () => {
	const write = (tab: Tab, text: string) =>
		tab.request("PUT", "/source", { path: "src/a.luau", text });

	it("do not have one project open at once, and each keeps its own", async () => {
		const first = await visit();
		await first.zip("one", "return 1\n");
		const second = await visit({ beside: true });
		const shelf = await second.shelf();
		expect(shelf.trouble).toContain("another tab");
		expect(shelf.projects.map((p) => [p.name, p.open, p.elsewhere])).toEqual([
			["one", false, true],
		]);
		const refused = await second.open("one");
		expect([refused.status, refused.payload.code]).toEqual([409, "open-elsewhere"]);
		const { id } = shelf.projects[0];
		expect((await second.send({ kind: "kept", do: "delete", project: id })).status).not.toBe(200);

		await second.zip("two", "return 2\n");
		await write(first, "return 'first'\n");
		await write(second, "return 'second'\n");
		await first.shelf();
		await second.shelf();
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 'first'\n");
		expect(stored("two")?.files["/two/src/a.luau"]).toBe("return 'second'\n");
	}, 10_000);

	it("say the last project is in another only while it is", async () => {
		const first = await visit();
		await first.zip("one", "return 1\n");
		const second = await visit({ beside: true });
		const third = await visit({ beside: true });
		expect((await second.shelf()).trouble).toContain("another tab");
		expect((await third.shelf()).trouble).toContain("another tab");
		// Said no more once this tab opens something else.
		await third.zip("two", "return 2\n");
		expect((await third.shelf()).trouble).toBeNull();
		expect((await second.shelf()).trouble).toContain("another tab");
		// Nor once the other tab is shut: the browser lets go of its locks.
		for (const [name, held] of table) if (held.tab === first.key) table.delete(name);
		const shelf = await second.shelf();
		expect(shelf.trouble).toBeNull();
		expect(shelf.projects.find((p) => p.name === "one")?.elsewhere).toBe(false);
		expect((await second.open("one")).payload.root).toBe("/one");
		expect((await second.shelf()).trouble).toBeNull();
	}, 15_000);

	it("keep no copy of the demo that opens in a project's place", async () => {
		const first = await visit();
		await first.zip("one", "return 1\n");
		const second = await visit({ beside: true });
		await second.request("POST", "/project/open", { root: "/demo" });
		expect((await second.shelf()).projects.map((p) => p.name)).toEqual(["one"]);
		// Changed, it is one.
		await second.request("PUT", "/source", { path: "src/demo.luau", text: "return 'mine'\n" });
		expect((await second.shelf()).projects.map((p) => p.name).sort()).toEqual(["demo", "one"]);
	}, 10_000);

	it("hand a project over with its last change, and the one left saves nothing more", async () => {
		const first = await visit();
		await first.zip("one", "return 1\n");
		const second = await visit({ beside: true });
		await write(first, "return 'just now'\n");
		expect((await second.open("one", { here: true })).status).toBe(200);
		expect(await second.read()).toBe("return 'just now'\n");
		expect(events.some((e) => (e.data as { taken?: boolean }).taken)).toBe(true);
		expect((await write(first, "return 'late'\n")).status).toBe(409);
		await write(second, "return 'here'\n");
		await second.shelf();
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 'here'\n");

		// And back again.
		expect((await first.open("one", { here: true })).status).toBe(200);
		expect(await first.read()).toBe("return 'here'\n");
		expect((await write(first, "return 'back'\n")).status).toBe(200);
		await first.shelf();
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 'back'\n");
	}, 10_000);

	it("keep a frozen one from writing over the project when it wakes", async () => {
		const first = await visit();
		await first.zip("one", "return 1\n");
		// Frozen: it hears nothing and answers nothing.
		frozen.set(first.key, []);
		const post = vi.spyOn(BroadcastChannel.prototype, "postMessage").mockImplementation(() => {});
		const second = await visit({ beside: true });
		expect((await second.open("one", { here: true })).status).toBe(200);
		post.mockRestore();
		await write(second, "return 'new'\n");
		await second.shelf();
		// Awake, and not yet told: what it had waiting goes to be written, and is refused.
		await write(first, "return 'old'\n");
		await first.shelf();
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 'new'\n");
		// It stops there, says so, and saves nothing more, told or not.
		expect(events.some((e) => (e.data as { taken?: boolean }).taken)).toBe(true);
		expect((await write(first, "return 'older'\n")).status).toBe(409);
		for (const tell of frozen.get(first.key) ?? []) tell();
		frozen.clear();
		await second.shelf();
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 'new'\n");
	}, 15_000);
});

describe("a place's backups in the browser", () => {
	it("are the newest five of each place, and nothing else is touched", async () => {
		const { pruneBackups } = await import("../src/web/backups.js");
		const { Volume } = await import("../src/web/volume.js");
		const names = [
			...Array.from({ length: 7 }, (_, i) => `place.2026122${i}-101500.rbxl`),
			"place.20261226-101500-2.rbxl",
			"other.20261201-101500.rbxl",
			"notes.txt",
		];
		const volume = new Volume(
			Object.fromEntries(names.map((name) => [`/p/.roswaal/backups/${name}`, PLACE])),
		);
		expect((await pruneBackups(volume, "/p")).sort()).toEqual([
			"place.20261220-101500.rbxl",
			"place.20261221-101500.rbxl",
			"place.20261222-101500.rbxl",
		]);
		expect((await volume.readdir("/p/.roswaal/backups")).sort()).toEqual(
			names.filter((name) => !/2026122[012]/.test(name)).sort(),
		);
		expect(await pruneBackups(volume, "/none")).toEqual([]);
	});
});

describe("a zip another Roswaal saved", () => {
	it("is asked about first, and changes nothing until the yes", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		const before = root.all();
		const files = { "roswaal.json": config("99.0.0"), "src/a.luau": "return 'later'\n" };
		const refused = await tab.zip("later", "", { files });
		expect([refused.status, refused.payload.code]).toEqual([409, "project-version"]);
		expect(refused.payload.version).toMatchObject({ kind: "newer", savedWith: "99.0.0" });
		expect(root.all()).toEqual(before);
		expect(await tab.read()).toBe("return 1\n");

		expect((await tab.zip("later", "", { files, acceptVersion: true })).status).toBe(200);
		expect(await tab.read()).toBe("return 'later'\n");
		// A change made here does not lower the record: what the newer one wrote is still in it.
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'here'\n" });
		await tab.open("one");
		expect(stored("later")?.files["/later/roswaal.json"]).toContain("99.0.0");
		// Kept, it has been asked about: opening it again asks nothing.
		expect((await tab.open("later")).status).toBe(200);
	});
});

describe("a disk that fails", () => {
	it("costs no kept project anything, at whichever write a new one is cut off", async () => {
		for (let n = 0; n < 8; n++) {
			root = new FakeDir();
			disk.writesLeft = Number.POSITIVE_INFINITY;
			const tab = await visit();
			await tab.zip("one", "return 1\n");
			const before = stored("one");
			disk.writesLeft = n;
			await tab.zip("two", "return 2\n");
			disk.writesLeft = Number.POSITIVE_INFINITY;
			// The tab closed there: what the next visit finds.
			const next = await visit();
			expect((await next.open("one")).status, `after ${n}`).toBe(200);
			expect(await next.read()).toBe("return 1\n");
			expect(stored("one")?.files).toEqual(before?.files);
			expect(stored("one")?.place).toEqual(PLACE);
		}
	});

	it("says so, and will not leave work it could not keep without a yes", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.zip("two", "return 2\n");
		disk.writesLeft = 0;
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'only here'\n" });
		const refused = await tab.open("one");
		expect([refused.status, refused.payload.code, refused.payload.name]).toEqual([
			409,
			"not-kept",
			"two",
		]);
		expect(tab.events.some((e) => e.event === "kept" && e.data.failure)).toBe(true);
		expect(await tab.read()).toBe("return 'only here'\n");

		// Space made: kept after all, and then it can be left.
		disk.writesLeft = Number.POSITIVE_INFINITY;
		expect((await tab.open("one")).status).toBe(200);
		expect(stored("two")?.files["/two/src/a.luau"]).toBe("return 'only here'\n");
	});

	it("lets work go only when told to", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		await tab.zip("two", "return 2\n");
		disk.writesLeft = 0;
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'lost'\n" });
		expect((await tab.open("one", { leave: true })).status).toBe(200);
		disk.writesLeft = Number.POSITIVE_INFINITY;
		await tab.request("PUT", "/source", { path: "src/a.luau", text: "return 'one'\n" });
		await tab.shelf();
		// Nothing of the project now open went into the folder of the one left.
		expect(stored("two")?.files["/two/src/a.luau"]).toBe("return 2\n");
		expect(stored("one")?.files["/one/src/a.luau"]).toBe("return 'one'\n");
	});

	it("leaves a project whose place will not read as it is, unopened", async () => {
		const tab = await visit();
		await tab.zip("one", "return 1\n");
		const held = stored("one")!;
		// All but which tab has it, which is no part of the project.
		const files = () => {
			const { "owner.json": _tab, ...rest } = held.dir.all();
			return rest;
		};
		const before = files();
		const place = [...held.dir.dirs.values()][0].files.get(encodeURIComponent("/one/place.rbxl"))!;
		place.unreadable = true;
		const next = await visit();
		const shelf = await next.shelf();
		expect(shelf.trouble).toContain("could not be read");
		expect(shelf.projects.map((p) => p.name)).toContain("A project that would not read");
		await next.zip("two", "return 2\n");
		expect(files()).toEqual(before);
		place.unreadable = false;
		expect((await next.open("one")).status).toBe(200);
		expect(await next.read()).toBe("return 1\n");
	});
});

describe("what the list says", () => {
	const SAFARI =
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Safari/605.1.15";
	const EDGE =
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0";
	const CHROME_IPHONE =
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1";

	it("names Safari's seven days where they apply", () => {
		expect(clearsByTime(SAFARI, false)).toBe(true);
		expect(clearsByTime(CHROME_IPHONE, false)).toBe(true);
		expect(clearsByTime(SAFARI, true)).toBe(false);
		expect(clearsByTime(EDGE, false)).toBe(false);
		expect(evictionNote(SAFARI, false)).toContain("7 days");
		expect(evictionNote(EDGE, false)).not.toContain("7 days");
	});

	it("gives sizes as a person reads them", () => {
		expect([sizeText(500), sizeText(640 * 1024), sizeText(4.13 * 1024 ** 2)]).toEqual([
			"1 KB",
			"640 KB",
			"4.1 MB",
		]);
		expect(sizeText(805 * 1024 ** 2)).toBe("805 MB");
	});
});
