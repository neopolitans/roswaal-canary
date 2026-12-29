/**
 * Share View at home, over a real socket with a real certificate: who may do
 * what, and that everything else is refused. `src/server/share/SECURITY.md`
 * names the test for each refusal it promises.
 */

import { randomBytes, X509Certificate } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import tls from "node:tls";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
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
		const said = value as Record<string, unknown>;
		// The page answers as it is asked whether it is there.
		if (said.t === "there") return void (this.answers && share.pageHere());
		this.said.push(said);
	}, 1e9);
	answers = true;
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

/** The build: its page, a script, and one as large as the editor's own. */
const FILES: Record<string, Uint8Array> = {
	"index.html": new TextEncoder().encode("<!-- index.html -->"),
	"assets/app.js": new TextEncoder().encode("<!-- assets/app.js -->"),
	"assets/big.js": randomBytes(4_000_000),
};
/** How often one was read from the disk. */
let reads = 0;

let base = "";
let root = "";
let session: ApiSession;
let share: Share;
let sheet: Sheet;
let pageGone: () => void;
let clock = 0;
let near = true;
let on = true;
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
	on = true;
	share = new Share({
		isOn: () => on,
		root: () => session.current?.root ?? null,
		networks: () => [HOME],
		certificate: async () => certificate,
		forget: async () => undefined,
		now: () => clock,
		door: async (its, at) => {
			const door = await openDoor({
				...{ share: its, at, certificate, reads: shareReads(session), ports: [0] },
				near: () => near,
				stays: 1500,
				files: {
					names: async () => Object.keys(FILES),
					read: async (name) => {
						reads++;
						// A disk where the case of a name says nothing, as Windows' is.
						const file = FILES[name.toLowerCase()];
						return file ? { bytes: file.slice(), type: "text/html" } : null;
					},
				},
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
	localAddress?: string,
): Promise<Answer> {
	return new Promise((resolve, reject) => {
		const req = https.request(
			{
				...(localAddress ? { localAddress } : {}),
				...{ host: "127.0.0.1", port, method, path: at, ca, agent: false },
				// By its address: a Host that is made up is the door's to see through.
				...{ servername: "", checkServerIdentity: () => undefined },
				headers: { host: `127.0.0.1:${port}`, ...headers },
			},
			(res) => {
				const parts: Buffer[] = [];
				res.on("data", (part: Buffer) => parts.push(part));
				res.on("error", reject);
				res.on("close", () => reject(new Error("It was cut off.")));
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
		expect(trust.body.toString()).toMatch(/Trust the Computer/);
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

/** A connection of a stranger's own making, which says what no browser would. */
class Raw {
	readonly socket: tls.TLSSocket;
	closed = false;
	heard = "";
	constructor(listens = true, localAddress?: string) {
		this.socket = tls.connect({
			...(localAddress ? { localAddress } : {}),
			...{ host: "127.0.0.1", port, ca, servername: "" },
			checkServerIdentity: () => undefined,
		});
		this.socket.on("error", () => undefined);
		this.socket.on("close", () => {
			this.closed = true;
		});
		if (listens)
			this.socket.on("data", (part) => {
				this.heard += part.toString("latin1").slice(0, 300);
			});
	}
	ready(): Promise<unknown> {
		return new Promise((resolve) => {
			this.socket.once("secureConnect", resolve);
			this.socket.once("close", resolve);
		});
	}
	get(at: string, times = 1): void {
		this.socket.write(`GET ${at} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`.repeat(times));
	}
}

describe("trusting the computer", () => {
	const page = async (at: string) => (await ask("GET", at)).body.toString();

	it("is in steps to tick off, five on an iPad, with the last switch by itself", async () => {
		const text = await page("/trust");
		const ways = text.split("<details").slice(1);
		expect(ways.map((way) => /<summary>(.*?)</.exec(way)?.[1])).toEqual([
			...["iPad and iPhone", "Android", "Windows", "Mac"],
		]);
		const titles = (way: string) =>
			[...way.matchAll(/checkbox"> <b>(.*?)</g)].map(([, one]) => one);
		expect(titles(ways[0])).toEqual([
			"1. Get the certificate",
			"2. Find it in Settings",
			"3. Compare the number, then install",
			"4. Switch it on",
			"5. Check",
		]);
		for (const way of ways) {
			expect(titles(way).at(-1)).toMatch(/Check$/);
			// Whoever sees no number to compare is told what to do, and that is not to go on.
			expect(way.match(/You see no number\?/g)).toHaveLength(1);
			expect(way).toMatch(/You see no number\?.*leave it at that/);
		}
		// It begins with what is not done yet, and its first step is a button.
		expect(text.indexOf("Nothing is done yet")).toBeLessThan(text.indexOf("<details"));
		for (const way of ways)
			expect(way.indexOf('class="get" href="/roswaal-at-home.crt"')).toBeLessThan(
				way.indexOf("2. "),
			);
		expect(text.match(/class="get" href/g)).toHaveLength(ways.length);
		// Whoever does not trust yet runs nothing here.
		expect(text).not.toMatch(/<script/);
	});

	it("says this device and the computer, whichever is meant", async () => {
		for (const at of ["/trust", "/trust/check", "/trust/check.js"])
			expect(await page(at), at).not.toMatch(/this computer|the other computer/i);
	});

	it("ends in Check, which shows what there is and never says that all is well", async () => {
		const [text, script] = [await page("/trust/check"), await page("/trust/check.js")];
		expect(text).toContain("Not Secure");
		expect(text).toContain("no answer yet");
		expect(text + script).not.toMatch(/trusts the computer|is trusted|all is well/i);
		// Both gaps, but where the certificate was not even fetched from here.
		const fetched = async () => {
			await ask("POST", "/trust/look");
			return ((await ask("GET", "/trust/signs")).value as { fetched: boolean }).fetched;
		};
		expect(await fetched()).toBe(false);
		await ask("GET", "/roswaal-at-home.crt");
		expect(await fetched()).toBe(true);
		expect(text).toMatch(/not installed, or the last switch/);
		expect(script).toMatch(/not on this device yet, unless you installed it another day/);
		expect(script).toMatch(/not installed, or the last switch/);
		// What it looks with does nothing itself.
		expect((await page("/trust/worker.js")).replace(/^\/\/.*$/gm, "").trim()).toBe("");
	});

	it("counts for the address that asks, and puts nothing down to a device", async () => {
		const device = await letIn();
		const before = JSON.stringify(sheet.state.devices);
		const signs = async () => (await ask("GET", "/trust/signs")).value as Record<string, unknown>;
		const begins = (from?: string) => {
			const socket = net.connect({
				host: "127.0.0.1",
				port,
				...(from ? { localAddress: from } : {}),
			});
			socket.on("error", () => undefined);
			socket.write("no greeting of TLS's\r\n\r\n");
			return new Promise((resolve) => socket.on("close", resolve));
		};
		// Nobody has asked: nothing is counted.
		await begins();
		expect(await signs()).toBeNull();
		expect((await ask("POST", "/trust/look")).value).toEqual({ looks: true });
		expect((await ask("GET", "/trust/again")).value).toEqual({ fresh: true });
		await begins();
		if (ITS !== "127.0.0.1") for (let i = 0; i < 5; i++) await begins(ITS);
		const told = (await signs()) as {
			came: number;
			silent: number;
			alerts: Record<string, number>;
		};
		// Its own question, the one that went wrong, and this one: none of the scanner's.
		expect(told.came).toBe(3);
		expect(told.silent).toBe(1);
		expect(Object.values(told.alerts)).toEqual([1]);
		// It is told once, and is over.
		expect(await signs()).toBeNull();
		// The device behind that same address is what it was, and is let look as before.
		expect(JSON.stringify(sheet.state.devices)).toBe(before);
		expect((await device.ask("GET", "/api/place")).status).toBe(200);
	});
});

describe("strangers who ask for much", () => {
	it("get nowhere with a thousand questions on one connection: it is cut off, and nothing is read anew", async () => {
		const before = process.memoryUsage().arrayBuffers;
		reads = 0;
		const raw = new Raw(false);
		await raw.ready();
		raw.get("/assets/big.js", 1500);
		await until(() => raw.closed);
		expect(reads).toBeLessThanOrEqual(1);
		expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(60_000_000);
		// And it goes on for the others.
		expect((await ask("GET", "/view")).status).toBe(200);
	});

	it("are given a file by its exact name, and one copy of it is kept", async () => {
		reads = 0;
		for (let i = 0; i < 40; i++) {
			const name = [..."big"].map((c, k) => ((i >> k) & 1 ? c.toUpperCase() : c)).join("");
			const { status } = await ask("GET", `/assets/${name}.js`, { "accept-encoding": "gzip" });
			expect(status, name).toBe(name === "big" ? 200 : 404);
		}
		expect(reads).toBeLessThanOrEqual(1);
	});

	it("do not keep a device out by holding every way in", async () => {
		const held = Array.from({ length: 60 }, () => new Raw());
		await Promise.all(held.map((one) => one.ready()));
		const { status } = await join();
		expect(status).toBe(200);
		for (const { socket } of held) socket.destroy();
	});

	it("make room with those first that have asked nothing", async () => {
		const loads = new Raw();
		await loads.ready();
		loads.get("/assets/big.js");
		await new Promise((resolve) => setTimeout(resolve, 100));
		const silent = Array.from({ length: 20 }, () => new Raw());
		await Promise.all(silent.map((one) => one.ready()));
		expect(silent.filter((one) => one.closed).length).toBeGreaterThan(5);
		expect(loads.closed).toBe(false);
		for (const { socket } of [...silent, loads]) socket.destroy();
	});

	it("are cut off after a while, asking or not, and one that is here is not", async () => {
		const device = await letIn();
		const silent = new Raw();
		await silent.ready();
		const slow = new Raw();
		await slow.ready();
		slow.socket.write("GET /view HTTP/1.1\r\nHost: ");
		await until(() => silent.closed && slow.closed);
		expect(device.over).toBe(false);
	});
});

/** How long the scanner below goes on, in milliseconds. */
const SCANS = 30_000;
/** An address of its own for the scanner, as one in a network has. macOS has the one alone. */
const ITS = process.platform === "darwin" ? "127.0.0.1" : "127.0.0.7";

/**
 * What routers and security software do by themselves, above all in a studio:
 * they find an open port and knock at it, in every way there is, for hours.
 */
class Scanner {
	private going = true;
	knocks = 0;
	private readonly held: net.Socket[] = [];
	private readonly own = { host: "127.0.0.1", port, localAddress: ITS };

	private plain(say?: string | Uint8Array): net.Socket {
		const socket = net.connect(this.own);
		socket.on("error", () => undefined);
		socket.on("data", () => undefined);
		if (say !== undefined) socket.write(say);
		return socket;
	}
	private get(at: string, headers = {}): Promise<unknown> {
		return ask("GET", at, headers, undefined, ITS);
	}
	private async asks(what: string): Promise<void> {
		const raw = new Raw(true, ITS);
		await raw.ready();
		raw.socket.write(what);
		await wait(15);
		raw.socket.destroy();
	}
	private readonly ways: ((i: number) => unknown)[] = [
		// Whether it is open: a connection that says nothing.
		() =>
			this.plain().on("connect", function (this: net.Socket) {
				this.destroy();
			}),
		// The beginning of a TLS greeting, and no more of it.
		() => {
			const socket = this.plain(Buffer.from("16030100ff010000fb0303", "hex"));
			setTimeout(() => socket.destroy(), 40);
		},
		// What it is: every version, plain http, and nonsense.
		(i) => {
			const version = (["TLSv1", "TLSv1.1", "TLSv1.2"] as const)[i % 3];
			try {
				const socket = tls.connect({
					...{ ...this.own, minVersion: version, maxVersion: version },
					...{ ciphers: "DEFAULT@SECLEVEL=0", rejectUnauthorized: false },
				});
				socket.on("error", () => undefined);
				socket.on("secureConnect", () => socket.destroy());
			} catch {
				// This Node does not speak that one any more.
			}
		},
		() => this.plain("GET / HTTP/1.0\r\n\r\n"),
		() => this.plain(randomBytes(300)),
		(i) => {
			const method = ["HEAD", "OPTIONS", "TRACE", "PUT", "DELETE", "CONNECT", "PROPFIND", "QQQ"][
				i % 8
			];
			return this.asks(`${method} / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`);
		},
		// What is on it: names, by the thousand.
		(i) => {
			const name = ["admin", "login", "cgi-bin/test", ".git/config", "wp-login", "assets/app"][
				i % 6
			];
			const end = ["", ".php", ".js", ".JS", ".bak", "/", "%00", "?a=1", ".html"][i % 9];
			const path = i % 11 === 0 ? "x".repeat(12_000) : `${i % 2 ? name.toUpperCase() : name}${end}`;
			return this.get(`/${path}`).catch(() => undefined);
		},
		() => this.get("/view", { host: "printer.local" }).catch(() => undefined),
		() => this.get("/api/place", { [DEVICE_HEADER]: "admin" }).catch(() => undefined),
		(i) =>
			ask("POST", "/share/join", {}, JSON.stringify({ code: `code${i}` }), ITS).catch(
				() => undefined,
			),
		() => this.get("/assets/big.js").catch(() => undefined),
		// One that begins to ask, letter by letter, and one that only holds on.
		(i) => {
			if (i % 5) return;
			const raw = new Raw(true, ITS);
			this.held.push(raw.socket, this.plain());
			for (let k = 0; k < 20; k++)
				setTimeout(
					() => raw.socket.destroyed || raw.socket.write("GET /view HTTP/1.1"[k] ?? "x"),
					k * 100,
				);
		},
	];

	async run(at = 6): Promise<void> {
		const one = async (from: number) => {
			for (let i = from; this.going; i++) {
				await this.ways[i % this.ways.length](Math.floor(i / this.ways.length));
				this.knocks++;
				await wait(2);
			}
		};
		await Promise.all(Array.from({ length: at }, (_, i) => one(i * 2)));
		for (const socket of this.held) socket.destroy();
	}
	stop(): void {
		this.going = false;
	}
}
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("a scanner that knocks for a long time", () => {
	it(
		"is lived with: who is here goes on, who comes can come, and nothing piles up",
		async () => {
			setFlagsFromString("--expose_gc");
			const tidy = runInNewContext("gc") as () => void;
			const memory = async () => {
				for (let i = 0; i < 3; i++) {
					await wait(50);
					tidy();
				}
				const { heapUsed, arrayBuffers, external } = process.memoryUsage();
				return heapUsed + arrayBuffers + external;
			};
			const logs = (["log", "info", "warn", "error"] as const).map((name) =>
				vi.spyOn(console, name).mockImplementation(() => undefined),
			);
			const warned = vi.fn();
			process.on("warning", warned);
			const device = await letIn({ draws: true });
			// What is made once, as the one copy of a large file, is there before it is measured.
			await ask("GET", "/assets/big.js");
			await wait(100);
			const [before, start, states] = [await memory(), clock, sheet.said.length];

			const scanner = new Scanner();
			const scan = scanner.run();
			const from = Date.now();
			const change = { kind: "change", of: "city", oldest: 1, change: [] };
			const eye = { pose: { position: [1, 2, 3], rotation: [4, 5], orbit: 6 }, fov: 1, aspect: 1 };
			let [slowest, n] = [0, 0];
			let late: Device | null = null;
			while (Date.now() - from < SCANS) {
				clock = start + Date.now() - from;
				n++;
				const asked = performance.now();
				const place = await device.ask("GET", "/api/place");
				expect(place.status).toBe(200);
				const said = { editor: "editor1" };
				expect((await device.say({ t: "seen", ...said, eye })).status).toBe(204);
				await device.say({ t: "act", ...said, n, act: { ...change, seq: n } });
				share.fromPage({ m: { t: "done", ...said, view: device.view, n, ok: true } });
				slowest = Math.max(slowest, performance.now() - asked);
				// A second one comes in the midst of it, by the code that is on the screen.
				if (!late && Date.now() - from > SCANS / 2) late = await comes();
				await wait(100);
			}
			const { knocks } = sheet.state;
			scanner.stop();
			await scan;

			expect(scanner.knocks).toBeGreaterThan(SCANS / 50);
			expect(slowest).toBeLessThan(1500);
			expect(device.over).toBe(false);
			expect(late?.sign).toMatch(/^\d{4}$/);
			// All that this device did arrived, in order, and nothing of the scanner's.
			const acts = sheet.passed.filter(({ t }) => t === "act");
			expect(acts.map((one) => one.n)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
			expect(new Set(sheet.passed.map(({ view }) => view))).toEqual(new Set([device.view]));
			// The page is told that somebody knocks, and not each time.
			expect(knocks).toBe(true);
			expect(sheet.said.length - states - sheet.passed.length).toBeLessThan(SCANS / 1000 + 20);
			for (const log of logs) {
				expect(log).not.toHaveBeenCalled();
				log.mockRestore();
			}
			expect(warned).not.toHaveBeenCalled();
			process.off("warning", warned);
			expect(await readFile(path.join(root, "place.rbxlx"), "utf8")).toBe(PLACE);
			// What this test itself has kept of what it heard is not the door's.
			device.said.length = 0;
			(sheet as { said: unknown[] }).said.length = 0;
			await wait(2500);
			expect(((await memory()) - before) / 1e6).toBeLessThan(8);
		},
		SCANS + 40_000,
	);
});

describe("a device that says too much", () => {
	it("is greeted as new for a page of its own alone, and not for leaving and looking again", async () => {
		const device = await letIn();
		const { n } = last();
		sheet.said.length = 0;
		for (let i = 0; i < 20; i++) {
			await device.say({ t: "away" });
			// As one that looks at another editor, which this one takes for leaving.
			await device.say({ t: "look", editor: "another", eye: null });
			await device.say({ t: "look", editor: "editor1", eye: null });
		}
		const kinds = new Set(sheet.passed.map(({ t, editor }) => `${t} ${editor}`));
		expect([...kinds]).toEqual(["look editor1"]);
		// The editor hears that it left from here, as it really does.
		share.remove(n);
		expect(sheet.passed.at(-1)).toEqual({ t: "away", view: device.view });
	});
	it("has its next change done once the last is, and not before", async () => {
		const device = await letIn({ draws: true });
		const act = (n: number) => ({
			...{ t: "act", editor: "editor1", n },
			act: { kind: "change", of: "city", seq: n, oldest: 1, change: [] },
		});
		const passed = () => sheet.passed.filter(({ t }) => t === "act").map(({ n }) => n);
		const done = (n: number) =>
			share.fromPage({ m: { t: "done", editor: "editor1", view: device.view, n, ok: true } });
		await device.ask("POST", "/share/say", Buffer.concat([1, 2, 3].flatMap((n) => sealed(act(n)))));
		expect(passed()).toEqual([1]);
		done(1);
		expect(passed()).toEqual([1, 2]);
		done(1);
		expect(passed()).toEqual([1, 2]);
		done(2);
		expect(passed()).toEqual([1, 2, 3]);
		// One that is never answered does not hold up the rest for good.
		await device.say(act(4));
		expect(passed()).toEqual([1, 2, 3]);
		clock += LIMITS.answers + 1;
		await device.say(act(5));
		expect(passed()).toEqual([1, 2, 3, 4]);
		// And those of one that may not draw any more are not done.
		share.letDraw(last().n, false);
		done(4);
		expect(passed()).toEqual([1, 2, 3, 4]);
	});
	const many = (value: unknown, times: number) => {
		const one = Buffer.concat(sealed(value));
		return Buffer.concat(Array.from({ length: times }, () => one));
	};
	it("has so many messages passed on in a second, and no more", async () => {
		const device = await letIn();
		const eye = { pose: { position: [1, 2, 3], rotation: [4, 5], orbit: 6 }, fov: 1, aspect: 1 };
		const seen = { t: "seen", editor: "editor1", eye };
		expect((await device.ask("POST", "/share/say", many(seen, 5000))).status).toBe(400);
		const before = sheet.passed.length;
		for (let i = 0; i < 20; i++) await device.ask("POST", "/share/say", many(seen, 200));
		expect(sheet.passed.length - before).toBeLessThanOrEqual(LIMITS.burst);
		clock += 1000;
		await device.say(seen);
		expect(sheet.passed.length - before).toBeGreaterThan(1);
	});
	it("is told a topic anew once a second at most", async () => {
		const device = await letIn();
		const again = { t: "again", editor: "editor1", topic: "sketch" };
		const asked = () => sheet.passed.filter(({ t }) => t === "again").length;
		await device.ask("POST", "/share/say", many(again, 100));
		expect(asked()).toBe(1);
		await device.say({ ...again, topic: "shapes" });
		expect(asked()).toBe(2);
		clock += 1001;
		await device.say(again);
		expect(asked()).toBe(3);
	});
	it("does not begin anew without end: each new page is told everything", async () => {
		const device = await letIn();
		let refused = 0;
		for (let i = 0; i < 40; i++)
			await device.hear(`page${String(i).padStart(6, "0")}`).catch(() => refused++);
		expect(refused).toBeGreaterThan(20);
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

	it("is not kept from one with the code by all the wrong ones there were", async () => {
		const own = code();
		for (let i = 0; i < 300; i++) expect((await join(`wrong${i}`)).status).toBe(403);
		expect(code()).toBe(own);
		expect((await join(own)).status).toBe(200);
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

	it("lets nothing of one that is removed stay: its connections are cut", async () => {
		const device = await letIn();
		// One that asks for much and takes none of it.
		const stalled = new Raw(false);
		await stalled.ready();
		stalled.socket.write(
			`GET /assets/big.js HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n${DEVICE_HEADER}: ${device.key}\r\n\r\n`,
		);
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(stalled.closed).toBe(false);
		share.remove(last().n);
		await until(() => device.over);
		await new Promise((resolve) => setTimeout(resolve, 400));
		// It takes now what there is for it: not the whole file, and no more after that.
		let got = 0;
		stalled.socket.on("data", (part) => {
			got += part.length;
		});
		await until(() => stalled.closed);
		expect(got).toBeLessThan(3_000_000);
		expect(device.heard("bye")).toHaveLength(1);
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

	it("is how it begins, and stays, until it is opened: with its page there, and whatever was before", async () => {
		const opened = vi.fn();
		const none = new Share({
			...{ isOn: () => true, root: () => root, networks: () => [HOME], now: () => clock },
			...{ certificate: opened, forget: opened, door: opened },
		} as never);
		const page = new Sheet();
		none.pageCame(new Line(page));
		expect(page.state).toMatchObject({ at: null, code: null, devices: [] });
		none.newCode();
		none.projectIs(root);
		expect(page.state.at).toBeNull();
		expect(opened).not.toHaveBeenCalled();
		none.close();
	});

	it("means that each device is let in anew, also one that was in before", async () => {
		const device = await letIn({ draws: true });
		share.close();
		await until(() => device.over);
		share.pageCame(new Line(sheet));
		expect(sheet.state.at).toBeNull();
		await share.open(HOME.address);
		expect(sheet.state.devices).toEqual([]);
		expect((await device.ask("GET", "/api/place")).status).toBe(401);
		await expect(device.hear()).rejects.toThrow("401");
		const again = await comes();
		expect((await again.ask("GET", "/api/place")).status).toBe(403);
		expect(last()).toMatchObject({ in: false, draws: false });
	});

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

	it("comes by itself where its page is there and answers no more", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		share.close();
		share.pageCame(new Line(sheet));
		await share.open(HOME.address);
		for (let i = 0; i < 10; i++) vi.advanceTimersByTime(LIMITS.beat);
		expect((await ask("GET", "/view")).status).toBe(200);
		sheet.answers = false;
		for (let i = 0; i < 4; i++) vi.advanceTimersByTime(LIMITS.beat);
		expect(sheet.said.at(-1)).toEqual({ t: "closed" });
		await vi.waitFor(isShut, 3000);
	});

	it("comes soon after it is switched off by another Roswaal of this computer", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		share.close();
		share.pageCame(new Line(sheet));
		await share.open(HOME.address);
		on = false;
		vi.advanceTimersByTime(LIMITS.beat);
		expect(sheet.said.at(-1)).toEqual({ t: "off" });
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

	it("shuts every door, however often it was opened, and whoever holds on", async () => {
		const raw = new Raw(false);
		await raw.ready();
		raw.get("/assets/big.js", 3);
		await share.forget();
		await Promise.all([
			share.open(HOME.address),
			share.open(HOME.address),
			share.open(HOME.address),
		]);
		await Promise.all([share.forget(), share.open(HOME.address), share.open(HOME.address)]);
		const ports = doors.map((door) => door.port);
		share.close();
		await vi.waitFor(async () => {
			for (port of ports) await isShut();
		}, 3000);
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

describe("switched off", () => {
	it("is refused by the daemon itself, its page and its opening", async () => {
		share.close();
		on = false;
		expect(() => share.pageCame(new Line(new Sheet()))).toThrow(/switched off/);
		await expect(share.open(HOME.address)).rejects.toThrow(/switched off/);
	});
	it("is said to the page, as it closes", async () => {
		share.close("off");
		expect(sheet.said.at(-1)).toEqual({ t: "off" });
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
			...{ isOn: () => true, root: () => null, networks: () => [HOME], now: () => 0 },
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
