/**
 * Share View at home, over a real socket with a real certificate: who may do
 * what, and that everything else is refused. `src/server/share/SECURITY.md`
 * names the test for each refusal it promises.
 */

import { X509Certificate } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { opener, sealed } from "../src/core/shareWire.js";
import { unframe, WIRE_TYPE } from "../src/core/wire.js";
import { createDaemon } from "../src/server/app.js";
import { ApiSession } from "../src/server/routes.js";
import { fingerprintOf, makeCertificate } from "../src/server/share/certificate.js";
import { DEVICE_HEADER, type Door, openDoor } from "../src/server/share/door.js";
import { shareReads } from "../src/server/share/reads.js";
import { LIMITS, Line, type Out, Share, type ShareState } from "../src/server/share/share.js";

const made = makeCertificate("127.0.0.1");
const ca = new X509Certificate(made.trust).toString();
const certificate = {
	...made,
	...{ fingerprint: fingerprintOf(made.trust), until: "2027-12-28", fresh: false as const },
};
const HOME = { address: "127.0.0.1", name: "Home", mask: "255.255.255.0" };
const SIX = [
	"GET /place",
	"GET /place/scene",
	"GET /place/terrain",
	"GET /roblox",
	"GET /roblox/asset",
	"POST /roblox/assets/held",
];

const PLACE = `<roblox version="4"><Item class="Workspace" referent="W"><Properties><string name="Name">Workspace</string></Properties>
<Item class="Part" referent="P"><Properties><string name="Name">Wall</string></Properties>
<Item class="Decal" referent="D"><Properties><string name="Name">Decal</string><Content name="Texture"><url>rbxassetid://111</url></Content></Properties></Item>
<Item class="Script" referent="S"><Properties><string name="Name">Door</string><ProtectedString name="Source">local secret = "rbxassetid://333"</ProtectedString></Properties></Item>
</Item></Item></roblox>`;

/** What the page, or a device, is written. */
class Sheet implements Out {
	readonly said: Record<string, unknown>[] = [];
	private readonly open = opener((value) => {
		this.said.push(value as Record<string, unknown>);
	}, 1e9);
	destroyed = false;
	ended = false;
	writableLength = 0;
	write(bytes: Uint8Array): void {
		this.open(bytes);
	}
	end(): void {
		this.ended = true;
	}
	destroy(): void {
		this.destroyed = true;
	}
	get state(): ShareState {
		return this.said.filter(({ t }) => t === "state").at(-1)?.state as ShareState;
	}
	get passed(): Record<string, unknown>[] {
		return this.said.filter(({ t }) => t === "said").map(({ m }) => m as Record<string, unknown>);
	}
}

let base = "";
let root = "";
let session: ApiSession;
let share: Share;
let sheet: Sheet;
let pageGone: () => void;
let clock = 0;
let near = true;
let port = 0;
const doors: Door[] = [];

/** What was downloaded for the project, with the sign-in: 111 is a Decal, whose image is 112. */
const KEPT: Record<string, { assetTypeId?: number; bytes: Uint8Array }> = {
	111: { assetTypeId: 13, bytes: new TextEncoder().encode("<url>rbxassetid://112</url>") },
	112: { assetTypeId: 13, bytes: new TextEncoder().encode("<url>rbxassetid://222</url>") },
	222: { assetTypeId: 1, bytes: new TextEncoder().encode("somebody's own picture") },
	333: { assetTypeId: 1, bytes: new TextEncoder().encode("named in a script") },
};

beforeEach(async () => {
	base = await mkdtemp(path.join(tmpdir(), "roswaal-share-"));
	root = path.join(base, "secret-folder");
	const assets = {
		read: async (_: string, id: string) => KEPT[id] ?? null,
		held: async (_: string, ids: string[]) =>
			Object.fromEntries(ids.filter((id) => KEPT[id]).map((id) => [id, { state: "ready" }])),
	};
	const account = {
		status: async () => ({ signedIn: true, name: "Somebody", userId: "42" }),
	};
	session = new ApiSession({
		extensions: { placeEditor: { roblox: account, robloxAssets: assets } as never },
	});
	await mkdir(root);
	await session.handle("POST", "/project/init", { body: { root } });
	await writeFile(path.join(root, "place.rbxlx"), PLACE);
	await writeFile(
		path.join(root, "other.rbxmx"),
		'<roblox version="4"><Item class="Folder" referent="F"><Properties><string name="Name">Other</string></Properties></Item></roblox>',
	);
	clock = 1_000_000;
	near = true;
	share = new Share({
		root: () => session.current?.root ?? null,
		networks: () => [HOME],
		certificate: async () => certificate,
		forget: async () => undefined,
		now: () => clock,
		door: async (its, at) => {
			const door = await openDoor({
				...{ share: its, at, certificate, reads: shareReads(session), ports: [0] },
				near: () => near,
				files: async (name) =>
					name === "index.html" || name === "assets/app.js"
						? { bytes: new TextEncoder().encode(`<!-- ${name} -->`), type: "text/html" }
						: null,
			});
			doors.push(door);
			port = door.port;
			return door;
		},
	});
	sheet = new Sheet();
	pageGone = share.pageCame(new Line(sheet));
	await share.open(HOME.address);
});
afterEach(async () => {
	share.close();
	vi.useRealTimers();
	for (const door of doors.splice(0)) await door.close().catch(() => undefined);
	await rm(base, { recursive: true, force: true });
});

interface Answer {
	status: number;
	headers: http.IncomingHttpHeaders;
	body: Buffer;
	value: unknown;
}
function ask(
	method: string,
	at: string,
	headers: Record<string, string> = {},
	body?: string | Uint8Array,
): Promise<Answer> {
	return new Promise((resolve, reject) => {
		const req = https.request(
			{
				...{ host: "127.0.0.1", port, method, path: at, ca, agent: false },
				// By its address: a Host that is made up is the door's to see through.
				...{ servername: "", checkServerIdentity: () => undefined },
				headers: { host: `127.0.0.1:${port}`, ...headers },
			},
			(res) => {
				const parts: Buffer[] = [];
				res.on("data", (part: Buffer) => parts.push(part));
				res.on("end", () => {
					const whole = Buffer.concat(parts);
					const { statusCode: status = 0, headers: given } = res;
					const type = String(given["content-type"]);
					const value = type.startsWith(WIRE_TYPE)
						? unframe(whole)
						: type.startsWith("application/json")
							? JSON.parse(whole.toString())
							: null;
					resolve({ status, headers: given, body: whole, value });
				});
			},
		);
		req.on("error", reject);
		if (body !== undefined) req.write(body);
		req.end();
	});
}

const code = (): string => sheet.state.code ?? "";
const join = (given = code(), kind = "tablet") =>
	ask("POST", "/share/join", {}, JSON.stringify({ code: given, kind }));

/** A device: it has joined, and hears. */
class Device {
	readonly said: Record<string, unknown>[] = [];
	over = false;
	private req: http.ClientRequest | null = null;
	constructor(
		readonly key: string,
		readonly sign: string,
	) {}
	hear(page = "page00001"): Promise<void> {
		return new Promise((resolve, reject) => {
			const req = https.request(
				{
					...{ host: "127.0.0.1", port, ca, agent: false, path: `/share/hear?page=${page}` },
					headers: { host: `127.0.0.1:${port}`, [DEVICE_HEADER]: this.key },
				},
				(res) => {
					if (res.statusCode !== 200) return reject(new Error(String(res.statusCode)));
					const open = opener((value) => this.said.push(value as Record<string, unknown>), 1e9);
					res.on("data", (part: Buffer) => open(part));
					res.on("close", () => {
						this.over = true;
					});
					res.on("error", () => undefined);
					resolve();
				},
			);
			req.on("error", reject);
			req.end();
			this.req = req;
		});
	}
	drop(): void {
		this.req?.destroy();
	}
	ask(method: string, at: string, body?: string | Uint8Array): Promise<Answer> {
		return ask(method, at, { [DEVICE_HEADER]: this.key }, body);
	}
	say(value: unknown): Promise<Answer> {
		return this.ask("POST", "/share/say", Buffer.concat(sealed(value)));
	}
	heard(t: string): Record<string, unknown>[] {
		return this.said.filter((one) => one.t === t);
	}
	get view(): string {
		return this.heard("in").at(-1)?.view as string;
	}
}
const until = (is: () => unknown) => vi.waitFor(() => expect(is()).toBeTruthy(), 3000);

async function comes(): Promise<Device> {
	const { status, value } = await join();
	expect(status).toBe(200);
	const { key, sign } = value as { key: string; sign: string };
	const device = new Device(key, sign);
	await device.hear();
	await until(() => device.heard("waits").length);
	return device;
}
const last = () => sheet.state.devices.at(-1) as ShareState["devices"][number];
async function letIn({ draws = false } = {}): Promise<Device> {
	const device = await comes();
	share.letIn(last().n);
	await until(() => device.view);
	views.set(last().n, device.view);
	if (draws) share.letDraw(last().n, true);
	await shows();
	return device;
}

let stamp = "";
const views = new Map<number, string>();
/** The editor's window answers the device `n`, as it does each time that one says that it looks. */
const here = (n: number) =>
	share.fromPage({ m: { t: "here", editor: "editor1", view: views.get(n) ?? "", root } });
/** The editor shows the project's place, or the model file `model`. */
async function shows(model: string | null = null): Promise<void> {
	const said = (await session.handle("GET", "/place", {
		query: model ? { file: model } : {},
	})) as { stamp: string };
	stamp = said.stamp;
	const place = { stamp, model };
	for (const { n } of sheet.state.devices) here(n);
	const message = { t: "told", editor: "editor1", topic: "place", n: 1, whole: true, data: place };
	share.fromPage({
		header: { editor: "editor1", topic: "place", place },
		body: new Uint8Array(Buffer.concat(sealed(message).slice(1))),
	});
}

describe("the door", () => {
	it("answers nothing of the daemon's but the six readings, to one that may do all it can", async () => {
		const device = await letIn({ draws: true });
		const daemon = createDaemon({ roblox: null });
		const own = (daemon.app as unknown as { router: { stack: { route?: Route }[] } }).router.stack
			.flatMap(({ route }) => (route ? [route] : []))
			.flatMap(({ path: at, methods }) =>
				Object.keys(methods).map((method) => `${method.toUpperCase()} ${at}`),
			)
			.filter((one) => /^[A-Z]+ \/api\//.test(one))
			.map((one) => one.replace(" /api", " "));
		await daemon.stop();
		const all = new Set([...own, ...Object.keys(session.routes)]);
		expect(all.size).toBeGreaterThan(100);
		expect([...all]).toEqual(expect.arrayContaining(["POST /shutdown", "GET /events", ...SIX]));
		for (const route of all) {
			if (SIX.includes(route)) continue;
			const [method, at] = route.split(" ");
			for (const spelt of [`/api${at}`, `/API${at}`, `/api/${at}`, `/api${at}/`]) {
				const { status } = await device.ask(method, spelt, method === "GET" ? undefined : "{}");
				expect(status, `${method} ${spelt}`).toBe(404);
			}
		}
	}, 60_000);

	it("answers the six, to one that was let in", async () => {
		const device = await letIn();
		const of = `stamp=${encodeURIComponent(stamp)}`;
		for (const at of ["/api/place", `/api/place/scene?${of}`, `/api/place/terrain?${of}`])
			expect((await device.ask("GET", at)).status, at).toBe(200);
		expect((await device.ask("GET", "/api/roblox")).value).toEqual({
			...{ available: true, downloads: true, signedIn: true },
		});
	});

	it("gives anybody in the network its pages and the certificate, and nothing else without a key", async () => {
		await letIn();
		expect((await ask("GET", "/view")).status).toBe(200);
		expect((await ask("GET", "/assets/app.js")).status).toBe(200);
		const trust = await ask("GET", "/trust");
		expect(trust.body.toString()).toMatch(/Trust This Computer/);
		// The one to compare is on the computer: see trustPage.ts.
		expect(trust.body.toString()).not.toContain(certificate.fingerprint);
		expect((await ask("GET", "/roswaal-at-home.crt")).body.equals(made.trust)).toBe(true);
		for (const at of [...SIX.map((one) => one.replace(" ", " /api")), "GET /share/hear?page=x"]) {
			const [method, where] = at.split(" ");
			for (const headers of [{}, { [DEVICE_HEADER]: "a".repeat(43) }])
				expect((await ask(method, where, headers as never)).status, at).toBe(401);
		}
		for (const at of ["/share/say", "/share/leave"])
			expect((await ask("POST", at)).status).toBe(401);
	});

	it("serves no file by a path that leads elsewhere", async () => {
		for (const at of [
			...["/", "/index.html", "/assets/../index.html", "/assets/%2e%2e/index.html", "/..%2fx.js"],
			...["/assets/a/b.js", "/.env.js", "//assets/app.js", "/assets/none.js"],
		])
			expect((await ask("GET", at)).status, at).toBe(404);
	});

	it("refuses another name, another site and another origin", async () => {
		const device = await letIn();
		const key = { [DEVICE_HEADER]: device.key };
		const refused = async (headers: Record<string, string>, at = "/api/place") =>
			(await ask("GET", at, { ...key, ...headers })).status;
		expect(await refused({ host: `evil.example:${port}` })).toBe(403);
		expect(await refused({ host: "127.0.0.1" })).toBe(403);
		expect(await refused({ origin: "https://evil.example" })).toBe(403);
		expect(await refused({ origin: "null" })).toBe(403);
		expect(await refused({ "sec-fetch-site": "cross-site" })).toBe(403);
		expect(await refused({ "sec-fetch-site": "same-site" })).toBe(403);
		// A link leads to its pages, and never to a reading.
		const link = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" };
		expect(await refused(link, "/view")).toBe(200);
		expect(await refused(link)).toBe(403);
	});

	it("cuts off who is not in that network", async () => {
		near = false;
		await expect(ask("GET", "/view")).rejects.toThrow();
	});

	it("is framed by nobody, asks nobody else and is kept nowhere", async () => {
		const { headers } = await ask("GET", "/view");
		const policy = String(headers["content-security-policy"]);
		expect(policy).toContain("frame-ancestors 'none'");
		expect(policy).toContain("connect-src 'self';");
		expect(headers["cache-control"]).toBe("no-store");
		expect(headers["x-content-type-options"]).toBe("nosniff");
		expect(headers["set-cookie"]).toBeUndefined();
	});

	it("takes no more than it needs", async () => {
		expect((await ask("POST", "/share/join", {}, "x".repeat(2000))).status).toBe(413);
		expect((await ask("POST", "/share/join", {}, "{")).status).toBe(400);
		const device = await letIn();
		const long = Buffer.alloc(4);
		long.writeUInt32LE(4_000_000_000);
		expect((await device.ask("POST", "/share/say", long)).status).toBe(400);
	});
});

interface Route {
	path: string;
	methods: Record<string, boolean>;
}

describe("coming in", () => {
	it("takes a code for one device, and shows another", async () => {
		const first = code();
		expect((await join(first)).status).toBe(200);
		expect(code()).not.toBe(first);
		expect((await join(first)).status).toBe(403);
	});

	it("takes none that is old", async () => {
		const first = code();
		clock += LIMITS.code + 1;
		expect((await join(first)).status).toBe(403);
	});

	it("takes no more tries from one that guesses", async () => {
		for (let i = 0; i < LIMITS.wrong; i++) expect((await join("wrong")).status).toBe(403);
		expect((await join()).status).toBe(429);
		clock += LIMITS.pause + 1;
		expect((await join()).status).toBe(200);
	});

	it("takes six", async () => {
		for (let i = 0; i < LIMITS.devices; i++) expect((await join()).status).toBe(200);
		expect((await join()).status).toBe(409);
	});

	it("tells one that waits its digits, the same as here, and nothing of the project", async () => {
		const device = await comes();
		expect(device.sign).toMatch(/^\d{4}$/);
		expect(last().sign).toBe(device.sign);
		await shows();
		for (const at of ["/api/place", "/api/roblox", "/api/roblox/asset?id=111"])
			expect((await device.ask("GET", at)).status).toBe(403);
		expect((await device.say({ t: "look", editor: null })).status).toBe(403);
		expect(device.said).toEqual([{ t: "waits", sign: device.sign }]);
		expect(sheet.passed).toEqual([]);
	});

	it("lets one go that is refused", async () => {
		const device = await comes();
		share.remove(last().n);
		await until(() => device.over);
		expect(device.heard("bye")).toHaveLength(1);
		expect((await device.ask("GET", "/api/place")).status).toBe(401);
	});

	it("knows it again after it slept, and lets it go after half an hour", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		share.close();
		pageGone = share.pageCame(new Line(sheet));
		await share.open(HOME.address);
		const device = await letIn();
		const { view } = device;
		device.drop();
		await until(() => !last().here);
		clock += LIMITS.away - 1000;
		vi.advanceTimersByTime(LIMITS.beat);
		expect(sheet.state.devices).toHaveLength(1);
		await device.hear();
		await until(() => last().here);
		await until(() => device.heard("in").length > 1);
		expect(device.view).toBe(view);
		device.drop();
		await until(() => !last().here);
		clock += LIMITS.away + 1000;
		vi.advanceTimersByTime(LIMITS.beat);
		await until(() => sheet.state.devices.length === 0);
		await expect(device.hear()).rejects.toThrow("401");
		const waits = await comes();
		clock += LIMITS.waits + 1000;
		vi.advanceTimersByTime(LIMITS.beat);
		await until(() => waits.over);
		expect(sheet.state.devices).toHaveLength(0);
	});
});

describe("what a device may say", () => {
	const eye = { pose: { position: [1, 2, 3], rotation: [4, 5], orbit: 6 }, fov: 1, aspect: 1.5 };
	const change = { kind: "change", of: "city", seq: 1, oldest: 1, change: { any: 1 } };

	it("is written anew: its view, camera and project are not its own to choose", async () => {
		const device = await letIn();
		const forged = { view: "window1", as: "window1", root: "C:/", editor: null, extra: 1 };
		await device.say({ t: "look", ...forged, eye: { ...eye, more: "x" } });
		await until(() => sheet.passed.length);
		const [said] = sheet.passed;
		expect(said).toEqual({
			...{ t: "look", view: device.view, root, editor: null, eye },
			as: expect.stringMatching(/^share-[0-9a-f]{18}$/),
		});
		// A name no window of the editor's can have.
		expect(device.view).toMatch(/^share-/);
	});

	it("is only looking, until it is let draw, and drawing after that and nothing else", async () => {
		const device = await letIn();
		const act = (one: unknown) =>
			device.say({ t: "act", view: "", editor: "editor1", n: 1, act: one });
		await act(change);
		expect(sheet.passed).toEqual([]);
		share.letDraw(last().n, true);
		for (const other of [
			...[{ kind: "build", what: "delete" }, { kind: "save" }, null, "change", [change]],
			{ ...change, kind: "__proto__" },
		])
			await act(other);
		for (const t of ["here", "told", "done", "closed", "own", "x"])
			await device.say({ t, view: device.view, editor: "editor1" });
		await device.say({ t: "again", editor: "editor1", topic: "build" });
		expect(sheet.passed).toEqual([]);
		await act({ ...change, extra: 1 });
		await until(() => sheet.passed.length);
		expect(sheet.passed[0].act).toEqual(change);
		share.letDraw(last().n, false);
		await act(change);
		expect(sheet.passed).toHaveLength(1);
	});

	it("is dropped where a camera has no numbers in it", async () => {
		const device = await letIn();
		for (const bad of [
			...[null, {}, { ...eye, fov: "1" }, { ...eye, aspect: null }],
			{ ...eye, pose: { ...eye.pose, position: [1, 2] } },
		])
			await device.say({ t: "seen", editor: "editor1", eye: bad });
		expect(sheet.passed).toEqual([]);
	});
});

describe("what a device is told", () => {
	it("names no folder of this computer", async () => {
		const device = await letIn();
		const here = { t: "here", editor: "editor1", view: device.view, root, number: 2, builds: true };
		share.fromPage({ m: { ...here, draws: true, told: { place: 1, build: 3 } } });
		await until(() => device.heard("here").length > 1);
		// Whether it draws is not the editor's page to say.
		expect(device.heard("here")[1]).toEqual({
			...{ t: "here", editor: "editor1", view: device.view, root: "Shared", number: 2 },
			told: { place: 1 },
		});
		const of = `stamp=${encodeURIComponent(stamp)}`;
		for (const at of [
			...["/api/place", `/api/place/scene?${of}`, "/api/place/scene?stamp=other", "/api/roblox"],
			...["/api/place/terrain", "/api/roblox/asset?id=111", "/api/none", "/view", "/trust"],
		]) {
			const { body, headers } = await device.ask("GET", at);
			for (const word of ["secret-folder", "Somebody", path.basename(base), "42"])
				expect(JSON.stringify(headers) + body.toString("latin1"), `${at}: ${word}`).not.toContain(
					word === "42" ? '"42"' : word,
				);
		}
	});

	it("is another device's own where it is for that", async () => {
		const one = await letIn();
		const two = await letIn();
		share.fromPage({ m: { t: "done", editor: "editor1", view: one.view, n: 1, ok: true } });
		const why = "C:\\Users\\somebody\\sketch could not be written.";
		share.fromPage({ m: { t: "done", editor: "editor1", view: one.view, n: 2, ok: false, why } });
		await until(() => one.heard("done").length > 1);
		expect(one.heard("done")[1].why).toBe("The editor could not do that.");
		expect(two.heard("done")).toEqual([]);
	});

	it("is of the place alone that the editor shows, and of no other file", async () => {
		const device = await letIn();
		const other = await device.ask("GET", "/api/place?file=other.rbxmx");
		// Asked for or not, it is the place that is shown.
		expect((other.value as { file: string }).file).toBe("place.rbxlx");
		const theirs = (await session.handle("GET", "/place", {
			query: { file: "other.rbxmx" },
		})) as { stamp: string };
		const scene = `/api/place/scene?stamp=${encodeURIComponent(theirs.stamp)}`;
		expect((await device.ask("GET", scene)).status).toBe(409);
		await shows("other.rbxmx");
		expect((await device.ask("GET", scene)).status).toBe(200);
		expect((await device.ask("GET", "/api/place")).value).toMatchObject({ file: "other.rbxmx" });
		// The editor's window is closed: there is nothing to look at.
		share.fromPage({ m: { t: "closed", editor: "editor1" } });
		expect((await device.ask("GET", "/api/place")).status).toBe(409);
	});

	it("is of the editor that answers it, and not of another tab's", async () => {
		const device = await letIn();
		const place = { stamp: "other.rbxmx:1", model: "other.rbxmx" };
		await until(() => device.heard("told").length);
		const before = device.said.length;
		share.fromPage({
			header: { editor: "editor2", topic: "place", place },
			body: new Uint8Array(9),
		});
		share.fromPage({ m: { t: "closed", editor: "editor2" } });
		expect((await device.ask("GET", "/api/place")).value).toMatchObject({ file: "place.rbxlx" });
		expect(device.said.length).toBe(before);
	});

	it("is no script's source, and not which file of the project writes it", async () => {
		const device = await letIn();
		const { body, value } = await device.ask("GET", "/api/place");
		expect(body.toString()).not.toContain("local secret");
		expect((value as { scripts: unknown }).scripts).toEqual({});
	});

	it("is no asset but those the place names, through nobody's sign-in", async () => {
		const device = await letIn();
		const asset = async (id: string) =>
			(await device.ask("GET", `/api/roblox/asset?id=${encodeURIComponent(id)}`)).value as {
				found: boolean;
			};
		// 222 is on this computer, and no part of the place. 333 is only written in a script.
		for (const id of ["222", "333", "112", "", "../222", "111 "])
			expect((await asset(id)).found, id).toBe(false);
		expect((await asset("111")).found).toBe(true);
		// A Decal's own image, now that the Decal was asked for; and nothing further on from that.
		expect((await asset("112")).found).toBe(true);
		expect((await asset("222")).found).toBe(false);
		const held = await device.ask(
			...(["POST", "/api/roblox/assets/held", '{"ids":["111","222","333","9"]}'] as const),
		);
		expect(held.value).toEqual({ assets: { 111: { state: "ready" } } });
	});
});

describe("closing", () => {
	const isShut = () => expect(ask("GET", "/view")).rejects.toThrow(/ECONNREFUSED|ECONNRESET/);

	it("shuts the door and lets all go", async () => {
		const device = await letIn();
		share.close();
		await until(() => device.over);
		expect(device.heard("bye")).toHaveLength(1);
		await vi.waitFor(isShut, 3000);
	});

	it("answers nothing while the page is away, and shuts if it stays away", async () => {
		const device = await letIn();
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		pageGone();
		vi.useRealTimers();
		expect((await device.ask("GET", "/api/place")).status).toBe(503);
		expect((await ask("POST", "/share/join", {}, "{}")).status).toBe(403);
		// Loaded again, it goes on with who is there.
		const again = new Sheet();
		const gone = share.pageCame(new Line(again));
		expect(again.state.devices).toHaveLength(1);
		expect((await device.ask("GET", "/api/place")).status).toBe(200);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		gone();
		vi.advanceTimersByTime(LIMITS.page + 1);
		vi.useRealTimers();
		await vi.waitFor(isShut, 3000);
	});

	it("comes with another project, and not with the same one opened again", async () => {
		await letIn();
		share.projectIs(root);
		expect((await ask("GET", "/view")).status).toBe(200);
		share.projectIs(path.join(base, "another"));
		await vi.waitFor(isShut, 3000);
		expect(sheet.said.at(-1)).toEqual({ t: "closed" });
	});

	it("leaves no door open that was still being opened", async () => {
		await share.forget();
		const opening = share.open(HOME.address);
		share.close();
		await opening;
		await vi.waitFor(isShut, 3000);
	});

	it("is one page's to do: another takes its place", async () => {
		const next = new Sheet();
		share.pageCame(new Line(next));
		expect(sheet.said.at(-1)).toEqual({ t: "moved" });
		expect(sheet.ended).toBe(true);
		pageGone();
		expect(next.state.at).not.toBeNull();
	});
});

describe("opening", () => {
	it("is at an address of this computer's own in a home network, and nowhere else", async () => {
		for (const other of ["0.0.0.0", "::", "127.0.0.2", "8.8.8.8", "", null, undefined, {}])
			await expect(share.open(other), String(other)).rejects.toThrow(/no address/);
	});
	it("needs its page, and a project", async () => {
		share.close();
		await expect(share.open(HOME.address)).rejects.toThrow(/own page/);
		const none = new Share({
			...{ root: () => null, networks: () => [HOME], now: () => 0 },
			...{ certificate: null as never, forget: null as never, door: null as never },
		});
		expect(() => none.pageCame(new Line(new Sheet()))).toThrow(/project/);
	});
});

describe("a slow device", () => {
	it("is told less, and is let go before what waits for it fills the memory", () => {
		const out = new Sheet();
		const line = new Line(out);
		out.writableLength = LIMITS.behind + 1;
		expect(line.say(sealed({ a: 1 }), true)).toBe(false);
		expect(line.say(sealed({ a: 1 }))).toBe(true);
		out.writableLength = LIMITS.stuck + 1;
		expect(line.say(sealed({ a: 1 }))).toBe(false);
		expect(out.destroyed).toBe(true);
	});
	it("is written nothing more once its stream has ended", () => {
		const out = new Sheet();
		const line = new Line(out);
		line.end();
		expect(line.say(sealed({ a: 1 }))).toBe(false);
		expect(out.said).toEqual([]);
	});
});
