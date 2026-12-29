/**
 * Which Roswaal a project belongs to: what is asked before another opens it,
 * what a save records, and that opening one writes nothing.
 */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { askingVersion, ProjectVersionError, setVersionAsker } from "../src/app/projectVersion.js";
import {
	recordSaveIn,
	versionAfterSave,
	versionQuestion,
	versionQuestionIn,
	versionQuestionText,
} from "../src/core/projectVersion.js";
import { defaultConfig, emptyScript } from "../src/core/schema.js";
import { HttpError } from "../src/server/errors.js";
import { parseConfig, readConfig, recordSave, writeConfig } from "../src/server/project.js";
import { ApiSession, SAVES_PROJECT } from "../src/server/routes.js";

const RC = "1.1.0-rc.29";

describe("what is asked before a project opens", () => {
	const kind = (savedWith: unknown, build: string) => versionQuestion(savedWith, build)?.kind;

	it("asks about a newer Roswaal's, in every build", () => {
		expect(versionQuestion("1.1.0", "1.0.3")).toEqual({
			kind: "newer",
			savedWith: "1.1.0",
			build: "1.0.3",
		});
		expect(kind("1.1.0-canary.4", "1.0.3")).toBe("newer");
		expect(kind("1.1.0", RC)).toBe("newer");
		expect(kind("1.1.0-rc.30", RC)).toBe("newer");
		expect(kind("1.2.0-canary.1", "1.1.0")).toBe("newer");
	});

	it("asks about an older release's in a prerelease", () => {
		expect(kind("1.0.3", RC)).toBe("older");
		expect(kind("1.0.3", "1.1.0-canary.4")).toBe("older");
		expect(kind("1.1.0-rc.29", "1.2.0-canary.1")).toBe("older");
		expect(kind("1.1.0", "1.1.1-canary.1")).toBe("older");
	});

	it("opens the same version's, and an older one's in a stable build", () => {
		expect(kind(RC, RC)).toBeUndefined();
		expect(kind("1.1.0-rc.28", RC)).toBeUndefined();
		expect(kind("1.1.0-canary.300", RC)).toBeUndefined();
		expect(kind("1.0.3", "1.1.0")).toBeUndefined();
		expect(kind(RC, "1.1.0")).toBeUndefined();
	});

	it.each([undefined, null, 5, "", "banana", "1.1", ["1.0.3"], { a: 1 }])(
		"takes %j for no record: an older Roswaal's in a prerelease, and nothing to ask in a stable one",
		(junk) => {
			expect(versionQuestion(junk, RC)).toEqual({ kind: "older", build: RC });
			expect(versionQuestion(junk, "1.1.0")).toBeNull();
		},
	);

	it("asks nothing of a folder with no roswaal.json, or one that does not read", () => {
		expect(versionQuestionIn(undefined, RC)).toBeNull();
		expect(versionQuestionIn("{ nope", RC)).toBeNull();
		expect(versionQuestionIn("[]", RC)).toBeNull();
		expect(versionQuestionIn("{}", RC)?.kind).toBe("older");
		expect(versionQuestionIn('{"savedWith":"1.2.0"}', RC)?.kind).toBe("newer");
	});

	it("names the versions it knows, and invents none", () => {
		const text = (savedWith: unknown, build: string) =>
			versionQuestionText(versionQuestion(savedWith, build)!).message;
		expect(text("1.2.0", "1.1.0")).toContain("1.2.0");
		expect(text("1.2.0", "1.1.0")).toContain("1.1.0");
		expect(text("1.0.3", RC)).toContain("1.0.3");
		expect(text(undefined, RC)).toContain("an older Roswaal");
		expect(text(undefined, RC)).not.toContain("undefined");
	});
});

describe("what a save records", () => {
	it("is the newest Roswaal that has saved the project", () => {
		expect(versionAfterSave(undefined, RC)).toBe(RC);
		expect(versionAfterSave("banana", RC)).toBe(RC);
		expect(versionAfterSave("1.0.3", RC)).toBe(RC);
		expect(versionAfterSave("1.2.0", RC)).toBe("1.2.0");
	});

	it.each([
		['{\n  "schemaVersion": 1,\n  "target": "lune"\n}', "\n"],
		['{\r\n\t"schemaVersion": 1,\r\n\t"nodePaths": ["a", "b"]\r\n}\r\n', "\r\n"],
	])("changes one line of %j", (text, eol) => {
		const recorded = recordSaveIn(text, RC)!;
		const added = recorded.split(eol).filter((line) => !text.split(eol).includes(line));
		expect(added.map((line) => line.trim())).toEqual([`"savedWith": "${RC}",`]);
		expect(JSON.parse(recorded)).toEqual({ ...JSON.parse(text), savedWith: RC });

		const later = recordSaveIn(recorded, "1.1.0")!;
		expect(later).toBe(recorded.replace(RC, "1.1.0"));
		expect(recordSaveIn(later, "1.1.0")).toBeNull();
		expect(recordSaveIn(later, "1.0.4")).toBeNull();
	});

	it("records it in a file laid out any other way", () => {
		for (const text of [
			"{}",
			'{"schemaVersion":1}',
			'{"target":"lune","schemaVersion":1}',
			'{"savedWith":5,"target":"lune"}',
			'{"savedWith":{"a":1}}',
			'{"export":{"savedWith":"x"},"savedWith":"1.0.3"}',
		])
			expect(JSON.parse(recordSaveIn(text, RC)!), text).toEqual({
				...JSON.parse(text),
				savedWith: RC,
			});
		expect(recordSaveIn("{ nope", RC)).toBeNull();
	});
});

let root = "";
const file = () => path.join(root, "roswaal.json");
const settings = async () => JSON.parse(await readFile(file(), "utf8"));

beforeEach(async () => {
	root = await mkdtemp(path.join(tmpdir(), "roswaal-version-"));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** A project of `savedWith`'s, with a graph, as an editor leaves one. */
async function project(savedWith?: unknown, more: object = {}): Promise<void> {
	await mkdir(path.join(root, ".roswaal/scripts"), { recursive: true });
	await writeFile(
		path.join(root, ".roswaal/scripts/A.nodescript"),
		JSON.stringify(emptyScript("A", "a")),
	);
	await writeFile(
		file(),
		`${JSON.stringify({ schemaVersion: 1, savedWith, ...more }, null, "\t")}\n`,
	);
}

/** Every file and folder in the project, and what each file holds. */
async function everything(): Promise<Record<string, string>> {
	const out: Record<string, string> = {};
	for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
		const abs = path.join(entry.parentPath, entry.name);
		out[path.relative(root, abs)] = entry.isFile()
			? (await readFile(abs)).toString("base64")
			: "folder";
	}
	return out;
}

describe("roswaal.json", () => {
	it("keeps the record through a read and a write, and drops one that is no version", async () => {
		await writeConfig(root, defaultConfig(), "1.0.3");
		expect((await readConfig(root)).savedWith).toBe("1.0.3");
		expect(parseConfig({ savedWith: 5 })).not.toHaveProperty("savedWith");
		expect(parseConfig({ savedWith: "soon" })).not.toHaveProperty("savedWith");
	});

	it("records from the file, not from the settings it is handed", async () => {
		await project("1.2.0");
		const written = await writeConfig(root, { ...defaultConfig(), savedWith: "1.0.0" }, RC);
		expect(written.savedWith).toBe("1.2.0");
		expect((await settings()).savedWith).toBe("1.2.0");
	});

	it("loses no setting to a record made beside it", async () => {
		await project("1.0.3");
		await Promise.all([
			writeConfig(root, { ...defaultConfig(), comments: false }, RC),
			recordSave(root, RC),
		]);
		expect(await settings()).toMatchObject({ comments: false, savedWith: RC });
	});

	it("is not made where there was none", async () => {
		expect(await recordSave(root, RC)).toBeUndefined();
		expect(await readdir(root)).toEqual([]);
	});
});

describe("opening through the host", () => {
	const open = (session: ApiSession, body: object = {}) =>
		session.handle("POST", "/project/open", { body: { root, ...body } });
	const refusal = (run: Promise<unknown>) =>
		run.then(
			() => null,
			(err: unknown) => err as HttpError,
		);

	it("is a 409 with the question, and writes nothing, until it is accepted", async () => {
		await project("9.0.0", { compileMode: "hot" });
		const before = await everything();
		const session = new ApiSession({ version: RC });
		for (const route of ["/project/open", "/project/init"]) {
			const err = await refusal(session.handle("POST", route, { body: { root } }));
			expect(err).toBeInstanceOf(HttpError);
			expect(err).toMatchObject({
				status: 409,
				details: {
					code: "project-version",
					root: path.resolve(root),
					version: { kind: "newer", savedWith: "9.0.0", build: RC },
				},
			});
		}
		expect(session.current).toBeNull();
		expect(await everything()).toEqual(before);

		await open(session, { acceptVersion: true });
		expect(session.current?.root).toBe(path.resolve(root));
		expect(await everything()).toEqual(before);
	});

	it("leaves the open project open when another is refused", async () => {
		await project(RC);
		const session = new ApiSession({ version: RC });
		await open(session);
		const other = await mkdtemp(path.join(tmpdir(), "roswaal-version-"));
		await writeFile(path.join(other, "roswaal.json"), "{}");
		const err = await refusal(session.handle("POST", "/project/open", { body: { root: other } }));
		expect(err?.details.version).toEqual({ kind: "older", build: RC });
		expect(session.current?.root).toBe(path.resolve(root));
		await rm(other, { recursive: true, force: true });
	});

	it("changes no byte of a project it opens without asking", async () => {
		for (const [savedWith, build] of [
			["1.1.0-rc.28", RC],
			["1.0.3", "1.1.0"],
			[undefined, "1.1.0"],
		] as const) {
			await project(savedWith);
			const before = await everything();
			await open(new ApiSession({ version: build }));
			expect(await everything()).toEqual(before);
		}
	});

	it("does not ask again about the project that is open, until its record changes", async () => {
		await project("1.0.3");
		const session = new ApiSession({ version: RC });
		await open(session, { acceptVersion: true });
		await open(session);
		await project("9.0.0");
		expect((await refusal(open(session)))?.details.version?.kind).toBe("newer");
	});

	it("records this build with the first save, which settles it, and only then", async () => {
		await project("1.0.3");
		const session = new ApiSession({ version: RC });
		await open(session, { acceptVersion: true });
		const graph = { path: ".roswaal/scripts/A.nodescript" };
		await session.handle("POST", "/compile", { body: { ...graph, write: true } });
		expect((await settings()).savedWith).toBe("1.0.3");
		await session.handle("PUT", "/script", {
			body: { ...graph, script: emptyScript("A", "a") },
		});
		expect((await settings()).savedWith).toBe(RC);
		expect(session.current?.config.savedWith).toBe(RC);
		await open(new ApiSession({ version: RC }));
	});

	it("keeps a newer Roswaal's record when it saves", async () => {
		await project("9.0.0");
		const session = new ApiSession({ version: RC });
		await open(session, { acceptVersion: true });
		const before = await readFile(file(), "utf8");
		await session.handle("POST", "/folder/create", { body: { path: ".roswaal/scripts/B" } });
		expect(await readFile(file(), "utf8")).toBe(before);
	});

	it("holds the project it is started on, and says so, until it is opened", async () => {
		await project();
		const session = new ApiSession({ version: RC });
		expect(await session.openOrHold(root)).toBeNull();
		const at = path.resolve(root);
		expect(await session.handle("GET", "/project")).toEqual({ open: false, held: at });
		await open(session, { acceptVersion: true });
		expect(await session.handle("GET", "/project")).toMatchObject({ open: true, root: at });
		expect(session.held).toBeNull();
	});

	/** A new route that changes something has to be put on one side or the other. */
	it("knows of every route whether it saves the project", () => {
		const session = new ApiSession();
		const changing = Object.keys(session.routes).filter((key) => !key.startsWith("GET "));
		expect([...SAVES_PROJECT].filter((key) => !changing.includes(key))).toEqual([]);
		expect(changing.filter((key) => !SAVES_PROJECT.has(key)).sort()).toEqual(LEAVES_PROJECT);
	});
});

describe("asking in the editor", () => {
	const question = { kind: "older", savedWith: "1.0.3", build: RC } as const;
	const opener = () =>
		vi.fn(async (accepted: boolean) => {
			if (!accepted) throw new ProjectVersionError("Refused.", "/game", question);
			return "opened";
		});

	beforeEach(() => {
		const kept = new Map<string, string>();
		const storage = {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value),
			removeItem: (key: string) => void kept.delete(key),
		};
		vi.stubGlobal("localStorage", storage);
		vi.stubGlobal("sessionStorage", storage);
	});
	afterEach(() => {
		setVersionAsker(null);
		vi.unstubAllGlobals();
	});

	it("opens on a yes, and does not ask it twice", async () => {
		const ask = vi.fn(async () => true);
		expect(await askingVersion(opener(), ask)).toBe("opened");
		expect(await askingVersion(opener(), ask)).toBe("opened");
		expect(ask).toHaveBeenCalledTimes(1);
	});

	it("opens nothing on a no, and asks again", async () => {
		const ask = vi.fn(async () => false);
		setVersionAsker(ask);
		const open = opener();
		expect(await askingVersion(open)).toBeNull();
		expect(await askingVersion(open)).toBeNull();
		expect(open.mock.calls).toEqual([[false], [false]]);
		expect(ask).toHaveBeenCalledTimes(2);
	});

	it("throws the refusal with nobody to ask, and any other error as it is", async () => {
		await expect(askingVersion(opener())).rejects.toBeInstanceOf(ProjectVersionError);
		await expect(askingVersion(() => Promise.reject(new Error("Gone.")))).rejects.toThrow("Gone.");
	});
});

/**
 * Routes that answer, compile, or change only what is not saved yet; and those
 * that record a save themselves: the place's, Wally's, a pack sent elsewhere.
 */
const LEAVES_PROJECT = [
	"POST /compile",
	"POST /demos/duplicate",
	"POST /entry/edit",
	"POST /entry/reveal",
	"POST /luau/modules",
	"POST /map/compile",
	"POST /model/bytes",
	"POST /orphans/remove",
	"POST /packs/export",
	"POST /place/attribute",
	"POST /place/instance",
	"POST /place/instances",
	"POST /place/json",
	"POST /place/keep",
	"POST /place/model",
	// Counts the notes by a model, and writes nothing.
	"POST /place/model/notes",
	"POST /place/property",
	// A copy of the place, which nothing of the project is read from.
	"POST /place/publish",
	"POST /place/remove-left",
	"POST /place/revert",
	"POST /place/save",
	"POST /place/scene/only",
	"POST /place/shapes",
	"POST /place/steps",
	"POST /place/tag",
	"POST /place/tips",
	"POST /project/browse",
	"POST /project/init",
	"POST /project/new",
	"POST /project/open",
	"POST /reset",
	"POST /roblox/assets",
	"POST /roblox/assets/clear",
	"POST /roblox/assets/held",
	"POST /roblox/signin",
	"POST /roblox/signout",
	"POST /script/draft",
	"POST /script/draft/preview",
	"POST /script/fold",
	"POST /script/syncback",
	"POST /script/unfold",
	"POST /wally/add",
	"PUT /project/about",
];
