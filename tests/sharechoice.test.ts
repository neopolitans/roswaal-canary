/**
 * Share View is only ever the person's choice, as the Privacy Policy says:
 * switched on, opened and each device let in by them, and by nothing else.
 * What the daemon's side holds of it is in `share.test.ts`.
 */

import { readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS } from "../src/app/preferences.js";
import { isHere, openedBy, watchWindow } from "../src/app/share/window.js";
import { privacyPage } from "../src/core/docs/pages/legal.js";
import { PLACE_EDITOR } from "../src/extensions/index.js";
import { applyProfile, PROFILE_KIND } from "../src/extensions/placeEditor/settingsProfile.js";
import { createDaemon, type Daemon } from "../src/server/app.js";
import { type ShareSwitch, shareSwitch } from "../src/server/share/keeping.js";
import { TOKEN_HEADER } from "../src/server/token.js";

const SRC = path.resolve(__dirname, "..", "src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
	.filter((name) => /\.tsx?$/.test(name))
	.map((name) => name.replaceAll("\\", "/"));
const read = (name: string) => readFileSync(path.join(SRC, name), "utf8").replaceAll("\r\n", "\n");
const withWord = (word: RegExp) => files.filter((name) => word.test(read(name)));

afterEach(() => vi.unstubAllGlobals());
describe("the promise", () => {
	it("is in the policy, word for word, before what Share View opens", () => {
		const text = JSON.stringify(privacyPage().blocks);
		const promise =
			"**Share View is only ever your choice.** It is off, and Roswaal never turns it on, opens it or lets a device in by itself. Each of the three is something you do: switch it on in Settings, open it, and let each device in. No project, no update and no imported file can do it for you. When you close it, it is closed, and it stays closed until you open it again.";
		expect(text).toContain(promise);
		expect(text.indexOf(promise)).toBeLessThan(text.indexOf("What Share View opens and keeps"));
	});
});

describe("switching it on", () => {
	const KEY = "ab".repeat(32);
	let home = "";
	let port = 0;
	let daemon: Daemon;
	let own: ShareSwitch;
	const file = () => path.join(home, ".roswaal", "share-view");
	const start = async (root: string) => {
		own = shareSwitch(file());
		daemon = createDaemon({ token: KEY, roblox: null, shareSwitch: own });
		await daemon.start({ port, root, unasked: true });
	};
	const ask = (at: string, body?: unknown, token = KEY) =>
		fetch(`http://127.0.0.1:${port}/api/share${at}`, {
			...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
			headers: { [TOKEN_HEADER]: token, "content-type": "application/json" },
		});
	const isOn = async () => ((await (await ask("/on")).json()) as { on: boolean }).on;

	beforeEach(async () => {
		home = await mkdtemp(path.join(tmpdir(), "roswaal-choice-"));
		port = await new Promise<number>((resolve) => {
			const probe = net.createServer().listen(0, "127.0.0.1", () => {
				const { port: free } = probe.address() as net.AddressInfo;
				probe.close(() => resolve(free));
			});
		});
	});
	afterEach(async () => {
		await daemon?.stop();
		await rm(home, { recursive: true, force: true });
	});
	/** A project that says in every way it could that Share View is on. */
	const project = async () => {
		const root = path.join(home, "city");
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		const says = { shareView: true, share: "on", preferences: { shareView: true } };
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ name: "City", ...says }));
		await writeFile(path.join(root, "share-view"), "on");
		await writeFile(path.join(root, ".roswaal", "share-view"), "on");
		return root;
	};

	it("is off for one who never did, and the daemon refuses all of it", async () => {
		await start(await project());
		expect(await isOn()).toBe(false);
		expect((await ask("/page")).status).toBe(403);
		expect((await ask("/do", { what: "open", address: "192.168.0.1" })).status).toBe(403);
	});

	it("is done by the switch, is kept over a restart, and opens nothing by itself", async () => {
		const root = await project();
		await start(root);
		expect((await ask("/do", { what: "switch", on: "yes" })).status).toBe(200);
		expect(await isOn()).toBe(false);
		expect((await ask("/do", { what: "switch", on: true }, "00")).status).toBe(401);
		expect(await isOn()).toBe(false);
		await ask("/do", { what: "switch", on: true });
		expect(await isOn()).toBe(true);
		await daemon.stop();
		await start(root);
		expect(await isOn()).toBe(true);
		// On, and closed: it is opened from its page.
		expect((await ask("/do", { what: "open", address: "192.168.0.1" })).status).toBe(409);
		await ask("/do", { what: "switch", on: false });
		expect(await isOn()).toBe(false);
		expect((await ask("/page")).status).toBe(403);
	});

	it("is on for the one word in its file, and for nothing else there", async () => {
		await start(await project());
		await mkdir(path.dirname(file()), { recursive: true });
		for (const [text, is] of [
			["", false],
			["true", false],
			["1", false],
			["on\n", true],
		] as const) {
			await writeFile(file(), text);
			expect(own.isOn(), JSON.stringify(text)).toBe(is);
		}
	});

	it("is pressed in one place of the app alone", () => {
		const asks = files.flatMap((name) =>
			(read(name).match(/press\("switch"|what: "switch"/g) ?? []).map(() => name),
		);
		expect(asks).toEqual(["app/share/press.ts"]);
		expect(withWord(/\bswitchShare\b/).sort()).toEqual([
			"app/share/ShareSettings.tsx",
			"app/share/press.ts",
		]);
		expect(read("app/share/ShareSettings.tsx").match(/switchShare\(/g)).toHaveLength(1);
		expect(read("app/share/ShareSettings.tsx")).toContain("onChange={(to) => void press(to)}");
		// And the daemon writes it for that press alone.
		expect(withWord(/share-view"/)).toEqual(["server/share/keeping.ts"]);
		expect(
			files.filter(
				(name) =>
					/^server\/(?:share\/|app)/.test(name) && /\b(?:own|sharing)\.set\(/.test(read(name)),
			),
		).toEqual(["server/share/mount.ts"]);
	});

	it("is in no file of settings, of keys, or of a project", () => {
		const values = { shareView: true, quality: "auto" };
		const profile = { kind: PROFILE_KIND, extension: PLACE_EDITOR.id, values };
		const state = { on: true, settings: {} };
		const got = applyProfile(PLACE_EDITOR, state as never, JSON.stringify(profile));
		expect(got.ok).toBe(true);
		if (got.ok) expect(got.left).toContain("shareView");
		expect(DEFAULTS).not.toHaveProperty("shareView");
	});
});

describe("opening it", () => {
	it("is asked for by one press in its own window, and its window by one entry of the menu", () => {
		const asks = files.flatMap((name) =>
			(read(name).match(/press\("open"|"open", \{ address|what: "open"/g) ?? []).map(() => name),
		);
		expect(asks).toEqual(["app/share/page.tsx"]);
		const page = read("app/share/page.tsx");
		expect(
			page.match(/\bopen\b(?=[,;)}])|onClick=\{open\}/g)?.filter((one) => /onClick/.test(one)),
		).toEqual(["onClick={open}"]);
		expect(page).not.toMatch(/\bopen\(\)/);
		expect(withWord(/openHomeShare/).sort()).toEqual(["app/App.tsx", "app/share/open.ts"]);
		expect(read("app/App.tsx").match(/openHomeShare/g)).toHaveLength(2);
	});

	it("is not had by an address, which has to name the window it was opened from", () => {
		expect(openedBy("")).toBeNull();
		expect(openedBy("#open=1&share=on")).toBeNull();
		expect(openedBy("#by=")).toBeNull();
		expect(openedBy("#by=../x")).toBeNull();
		expect(openedBy("#by=abc123")).toBe("abc123");
		expect(openedBy("#token=ff&by=abc123")).toBe("abc123");
	});
});

/** The browser's locks, as far as they are used here. */
class Locks {
	private readonly held = new Map<string, (() => void)[]>();
	private readonly free = new Map<string, () => void>();
	async request(name: string, a: unknown, b?: unknown): Promise<unknown> {
		const run = (b ?? a) as (lock: object | null) => Promise<unknown>;
		const { ifAvailable, signal } = (b ? a : {}) as { ifAvailable?: boolean; signal?: AbortSignal };
		const waits = this.held.get(name);
		if (waits && ifAvailable) return run(null);
		if (waits)
			await new Promise<void>((resolve, reject) => {
				waits.push(resolve);
				signal?.addEventListener("abort", () => reject(new Error("aborted")));
			});
		else this.held.set(name, []);
		const result = await Promise.race([
			run({}),
			new Promise<void>((resolve) => this.free.set(name, resolve)),
		]);
		const next = this.held.get(name)?.shift();
		if (next) next();
		else this.held.delete(name);
		return result;
	}
	/** The window that has it is closed, is loaded again, or crashes. */
	lose(name: string): void {
		this.free.get(name)?.();
	}
}

describe("the window it was opened from", () => {
	it("is watched, so that Share View closes as that is closed, loaded again or crashes", async () => {
		const locks = new Locks();
		vi.stubGlobal("navigator", { locks });
		isHere("editor1");
		const gone = vi.fn();
		expect(await watchWindow("editor1", gone, new AbortController().signal)).toBe(true);
		await Promise.resolve();
		expect(gone).not.toHaveBeenCalled();
		locks.lose("roswaal-window:editor1");
		await vi.waitFor(() => expect(gone).toHaveBeenCalledTimes(1));
	});

	it("is not there for a page that is restored after it, or has made a name up", async () => {
		vi.stubGlobal("navigator", { locks: new Locks() });
		const gone = vi.fn();
		expect(await watchWindow("another", gone, new AbortController().signal)).toBe(false);
		vi.stubGlobal("navigator", {});
		expect(await watchWindow("another", gone, new AbortController().signal)).toBe(false);
		expect(gone).not.toHaveBeenCalled();
	});
});
