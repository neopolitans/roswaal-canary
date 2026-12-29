/**
 * Binary between the editor and each of its two hosts, end to end
 * (`src/core/wire.ts`): the website's worker, by `postMessage` with its
 * buffers moved, and the daemon, by one framed body over HTTP. Through the
 * editor's own `api.ts` and each host's own code on the other side -- the
 * worker's `answerRequest`, and the daemon's Express app -- with a session and
 * a place between them.
 *
 * What the page comes to hold is held to what the session answers in
 * process: a place's scene, the scene an edit's answer carries, an export's
 * place, an upload. And a page and a host of different versions refuse each
 * other, saying so.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { api, apiRequest, sendDaemonKey, useTransport } from "../src/app/api.js";
import { setSceneTaker } from "../src/app/sceneCarry.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	frame,
	pack,
	WIRE_TYPE,
	WIRE_VERSION,
	WireError,
	type WireMessage,
} from "../src/core/wire.js";
import { robloxApi } from "../src/extensions/placeEditor/app/robloxApi.js";
import { placeScene } from "../src/extensions/placeEditor/app/sceneApi.js";
import { DrawnScenes } from "../src/extensions/placeEditor/app/sceneDrawn.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import type { RobloxAssets } from "../src/extensions/placeEditor/server/routes.js";
import { createDaemon } from "../src/server/app.js";
import { ApiSession } from "../src/server/routes.js";
import { TOKEN_HEADER } from "../src/server/token.js";
import { answerRequest } from "../src/web/answer.js";
import type { ApiRequestMessage, FromWorker } from "../src/web/protocol.js";
import { requestOf, workerTransport } from "../src/web/transport.js";
import { richPlace } from "./sceneplaces.js";

const KEY = "0123456789abcdef".repeat(4);

/** What the session answers in process: the route's own value, before any wire. */
type Handle = ApiSession["handle"];

interface Host {
	session: ApiSession;
	root: string;
	/** Whether a buffer the page sends is moved, and so empty afterwards. */
	moves: boolean;
	/** The content type of the last answer, where answers have one. */
	lastType(): string | null;
	/** Makes the next answer one another version of the host would send. */
	nextAnswerFromAnotherVersion(): void;
	stop(): Promise<void>;
}

async function project(): Promise<{ root: string; place: Uint8Array }> {
	const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-wire-"));
	const place = writeBinaryPlace(richPlace());
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), place);
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	return { root, place };
}

/** The bytes one asset is kept as, a new array each time it is read. */
const ASSET = () => Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) & 255);
let lastAssetRead: Uint8Array | null = null;
const assets: RobloxAssets = {
	kept: "browser",
	fetchAll: async () => ({}),
	held: async () => ({}),
	summary: async () => ({ count: 1, bytes: 5000 }),
	clear: async () => undefined,
	read: async (_root, id) => {
		if (id !== "7") return null;
		lastAssetRead = ASSET();
		return { assetTypeId: 4, bytes: lastAssetRead };
	},
};

// -- the website's worker -----------------------------------------------------------

/**
 * The worker, as the page's transport meets it: each message cloned across
 * with its buffers moved, as `postMessage` does, and answered by the worker's
 * own `answerRequest` over a session.
 */
async function workerHost(): Promise<Host> {
	const { root } = await project();
	const session = new ApiSession({
		checkPlaceEdits: false,
		extensions: { placeEditor: { robloxAssets: assets } },
	});
	await session.openAt(root);
	const listeners: ((event: { data: FromWorker }) => void)[] = [];
	let tamper = false;
	const worker = {
		addEventListener: (_type: string, heard: (event: { data: FromWorker }) => void) => {
			listeners.push(heard);
		},
		postMessage: (message: ApiRequestMessage, transfer: ArrayBuffer[] = []) => {
			const arrived = structuredClone(message, { transfer });
			void answerRequest(
				// A route that answers nothing, as none of the session's does.
				(method, route, req) =>
					route === "/nothing" ? Promise.resolve(undefined) : session.handle(method, route, req),
				arrived,
			).then(({ reply, transfer: back }) => {
				if (tamper && reply.packed) reply.packed.wire = WIRE_VERSION + 1;
				tamper = false;
				const data = structuredClone(reply, { transfer: back });
				for (const heard of listeners) heard({ data });
			});
		},
	};
	vi.stubGlobal("self", { location: { origin: "http://127.0.0.1:4178" } });
	vi.stubGlobal("document", { addEventListener: () => undefined, visibilityState: "visible" });
	vi.stubGlobal("window", { addEventListener: () => undefined });
	useTransport(workerTransport(worker as unknown as Worker));
	return {
		session,
		root,
		moves: true,
		lastType: () => null,
		nextAnswerFromAnotherVersion: () => {
			tamper = true;
		},
		stop: async () => {
			vi.unstubAllGlobals();
			await rm(root, { recursive: true, force: true });
		},
	};
}

// -- the daemon, over HTTP ----------------------------------------------------------

/**
 * The daemon's Express app as `fetch` reaches it, with no socket bound: the
 * request and response are Node's own, the body what `fetch` would send.
 */
async function daemonHost(): Promise<Host> {
	const { root } = await project();
	const daemon = createDaemon({ token: KEY });
	// The session's own check of each edit waits a second and a half: not here.
	(daemon.session as unknown as { hooks: { checkPlaceEdits?: boolean } }).hooks.checkPlaceEdits =
		false;
	await daemon.session.openAt(root);
	let lastType: string | null = null;
	let tamper = false;
	const through = async (url: string, init: RequestInit = {}): Promise<Response> => {
		const sent =
			init.body === undefined || init.body === null
				? null
				: Buffer.from(await new Response(init.body).arrayBuffer());
		const req = new IncomingMessage(new Socket());
		req.method = init.method ?? "GET";
		req.url = url;
		req.headers = { host: "127.0.0.1:4471" };
		for (const [name, value] of Object.entries((init.headers ?? {}) as Record<string, string>))
			req.headers[name.toLowerCase()] = value;
		if (sent) {
			req.headers["content-length"] = String(sent.byteLength);
			req.push(sent);
		}
		req.push(null);
		const res = new ServerResponse(req);
		return new Promise((resolve) => {
			const chunks: Buffer[] = [];
			res.write = ((chunk: string | Uint8Array) => {
				chunks.push(Buffer.from(chunk));
				return true;
			}) as ServerResponse["write"];
			res.end = ((chunk?: string | Uint8Array) => {
				if (chunk) chunks.push(Buffer.from(chunk));
				const body = new Uint8Array(Buffer.concat(chunks));
				lastType = String(res.getHeader("content-type") ?? "");
				if (tamper && lastType.startsWith(WIRE_TYPE))
					new DataView(body.buffer).setUint32(4, WIRE_VERSION + 1, true);
				tamper = false;
				resolve(
					new Response(body, { status: res.statusCode, headers: { "Content-Type": lastType } }),
				);
				return res;
			}) as ServerResponse["end"];
			(daemon.app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
		});
	};
	vi.stubGlobal("fetch", through);
	sendDaemonKey(KEY);
	return {
		session: daemon.session,
		root,
		moves: false,
		lastType: () => lastType,
		nextAnswerFromAnotherVersion: () => {
			tamper = true;
		},
		stop: async () => {
			vi.unstubAllGlobals();
			await rm(root, { recursive: true, force: true });
		},
	};
}

// -- what the page comes to hold ----------------------------------------------------

/** A scene's rows as their bits, sorted: the same rows whatever order a patch left them in. */
function rowsOf(scene: Pick<PlaceScene, "kinds" | "translucent">): string[][] {
	return [scene.kinds, scene.translucent].flatMap((sets) =>
		SCENE_KINDS.map((kind) => {
			const { data, count } = sets[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			const out: string[] = [];
			for (let i = 0; i < count; i++)
				out.push(words.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE).join(","));
			return out.sort();
		}),
	);
}

type Tree = { file: string; stamp: string; outline: PlaceOutline };

for (const [name, start] of [
	["the website's worker", workerHost],
	["the daemon over HTTP", daemonHost],
] as const)
	describe(`binary through ${name}`, () => {
		let host: Host;
		let handle: Handle;
		beforeAll(async () => {
			host = await start();
			handle = (method, route, req) => host.session.handle(method, route, req);
		});
		afterAll(async () => {
			await host.stop();
		});
		const indexOf = (tree: Tree, named: string) =>
			tree.outline.nodes.findIndex((n) => n[1] === named);

		it("leaves an answer with no binary its JSON", async () => {
			const got = await api.place();
			expect(got).toEqual(JSON.parse(JSON.stringify(await handle("GET", "/place"))));
			if (host.lastType() !== null) expect(host.lastType()).toMatch(/^application\/json/);
		});

		it("brings a place's scene as arrays of its own, the session's untouched", async () => {
			const tree = (await handle("GET", "/place")) as Tree;
			const own = (await handle("GET", "/place/scene", {
				query: { stamp: tree.stamp },
			})) as PlaceScene;
			const scene = await placeScene(tree.stamp);
			if (host.lastType() !== null) expect(host.lastType()).toBe(WIRE_TYPE);
			let rows = 0;
			for (const sets of [scene.kinds, scene.translucent])
				for (const kind of SCENE_KINDS) {
					const { data, count } = sets[kind];
					expect(data).toBeInstanceOf(Float32Array);
					// A buffer to itself, from its first byte: as one decoded from base64 was.
					expect(data.byteOffset).toBe(0);
					expect(data.buffer.byteLength).toBe(data.byteLength);
					expect(data.length).toBe(count * SCENE_STRIDE);
					rows += count;
				}
			expect(rows).toBeGreaterThan(10);
			expect(rowsOf(scene)).toEqual(rowsOf(own));
			// The session still has its rows: they were sent, not given away.
			expect(own.kinds.block.data.length).toBe(own.kinds.block.count * SCENE_STRIDE);
			expect(own.kinds.block.data.buffer).not.toBe(scene.kinds.block.data.buffer);
			// And the rest of the scene is what JSON makes of it.
			const { kinds: _k, translucent: _t, ghosts: _g, ...rest } = scene;
			const { kinds: _ok, translucent: _ot, ghosts: _og, ...ownRest } = own;
			expect(rest).toEqual(JSON.parse(JSON.stringify(ownRest)));
		});

		it("brings the scene an edit's answer carries, and leaves the view the place's scene", async () => {
			const tree = (await handle("GET", "/place")) as Tree;
			const scenes = new DrawnScenes(() => Promise.resolve());
			scenes.current = {
				file: tree.file,
				stamp: tree.stamp,
				outline: tree.outline,
				scene: await placeScene(tree.stamp),
			};
			const close = setSceneTaker(scenes);
			try {
				const answer = await api.placeProperty(tree.stamp, indexOf(tree, "Hull"), "CFrame", {
					position: [3, 44, 5],
				});
				expect("carried" in answer).toBe(false);
				await scenes.settled();
				expect(scenes.current?.stamp).toBe(answer.stamp);
				const whole = (await handle("GET", "/place/scene", {
					query: { stamp: answer.stamp },
				})) as PlaceScene;
				expect(rowsOf(scenes.current?.scene as PlaceScene)).toEqual(rowsOf(whole));
				// A change to the tree: the scene whole, and the answer's own outline.
				const added = await api.placeChange(answer.stamp, {
					kind: "add",
					index: indexOf(tree, "Shapes"),
					className: "Part",
					name: "Spar",
				});
				await scenes.settled();
				expect(scenes.current?.stamp).toBe(added.stamp);
				expect(scenes.current?.outline).toEqual(added.outline);
				const after = (await handle("GET", "/place/scene", {
					query: { stamp: added.stamp },
				})) as PlaceScene;
				expect(rowsOf(scenes.current?.scene as PlaceScene)).toEqual(rowsOf(after));
			} finally {
				close();
			}
		});

		it("brings an export's place as its bytes", async () => {
			const own = (await handle("GET", "/export")) as { binaries: Record<string, Uint8Array> };
			const exported = await api.exportProject();
			const place = exported.binaries?.["place.rbxl"];
			expect(place).toBeInstanceOf(Uint8Array);
			expect(
				Buffer.compare(Buffer.from(place as Uint8Array), Buffer.from(own.binaries["place.rbxl"])),
			).toBe(0);
			// The place has unsaved edits by now: those bytes, still the session's.
			expect(own.binaries["place.rbxl"].byteLength).toBeGreaterThan(1000);
			expect(exported.files["roswaal.json"]).toBe(JSON.stringify({ schemaVersion: 1 }));
		});

		it("takes a file's bytes as bytes", async () => {
			const bytes = writeBinaryPlace(richPlace({ highlight: true }));
			const sent = bytes.slice();
			const { file } = await api.addPlaceFile("second.rbxl", sent);
			const kept = new Uint8Array(await readFile(path.join(host.root, file)));
			expect(Buffer.compare(Buffer.from(kept), Buffer.from(bytes))).toBe(0);
			// Given up: moved to the worker, not copied.
			if (host.moves) expect(sent.byteLength).toBe(0);
			// And refused as the route refuses them, having been read.
			await expect(api.wallyZip(Uint8Array.of(1, 2, 3, 4), "not.zip")).rejects.toThrow(/zip/i);
			await expect(api.addPlaceFile("third.rbxl", Uint8Array.of(1, 2, 3))).rejects.toThrow(
				/third\.rbxl could not be read/,
			);
		});

		it("is not sent the outline again after a change that left it as it was", async () => {
			const tree = await api.place();
			if (tree.file === null) throw new Error("no place");
			const hull = tree.outline.nodes.findIndex((n) => n[1] === "Wheel");
			const set = await api.placeProperty(tree.stamp, hull, "Transparency", 0.25);
			const again = await api.placeIfChanged(tree.stamp, tree.outline);
			// Another version, whole, with the very outline the asker held.
			expect("unchanged" in again).toBe(false);
			expect(again).toMatchObject({ file: tree.file, stamp: set.stamp, unsaved: true });
			expect((again as typeof tree).outline).toBe(tree.outline);
			expect("sameOutline" in again).toBe(false);
			// Asked without it, the outline is sent: the same names, another object.
			const sent = (await api.placeIfChanged(tree.stamp)) as typeof tree;
			expect(sent.outline).not.toBe(tree.outline);
			expect(sent.outline).toEqual(tree.outline);
			expect(await api.placeIfChanged(set.stamp, tree.outline)).toMatchObject({ unchanged: true });
		});

		it("answers a refusal as it did", async () => {
			const refused = api.placeProperty("place.rbxl:stale", 0, "Name", "x");
			await expect(refused).rejects.toThrow("The place file has changed. Reload it.");
			await expect(apiRequest("/api/no/such/route")).rejects.toThrow();
		});

		it("refuses an answer from another version, and takes none of it", async () => {
			const tree = (await handle("GET", "/place")) as Tree;
			host.nextAnswerFromAnotherVersion();
			const got = placeScene(tree.stamp);
			await expect(got).rejects.toThrow(WireError);
			host.nextAnswerFromAnotherVersion();
			await expect(placeScene(tree.stamp)).rejects.toThrow(
				"This page and what serves it are different versions of Roswaal. Reload the page.",
			);
			// And the next, from this version, is read.
			expect((await placeScene(tree.stamp)).kinds.block.count).toBeGreaterThan(0);
		});
	});

describe("the website's worker alone", () => {
	let host: Host;
	beforeAll(async () => {
		host = await workerHost();
	});
	afterAll(async () => {
		await host.stop();
	});

	it("moves bytes read for an answer, with no copy", async () => {
		const got = await robloxApi.asset("7");
		expect(got.found).toBe(true);
		expect(got.assetTypeId).toBe(4);
		expect(got.data).toBeInstanceOf(Uint8Array);
		expect(Buffer.compare(Buffer.from(got.data as Uint8Array), Buffer.from(ASSET()))).toBe(0);
		// What the shelf read is gone from the worker: it is the page's now.
		expect(lastAssetRead?.byteLength).toBe(0);
		expect(await robloxApi.asset("8")).toEqual({ available: true, found: false });
	});

	it("refuses a request another version packed, saying so", async () => {
		const ask = (body: unknown) =>
			answerRequest((method, route, req) => host.session.handle(method, route, req), {
				kind: "request",
				id: 1,
				method: "POST",
				path: "/place/import",
				query: {},
				body: body as WireMessage,
			});
		for (const body of [
			{ wire: WIRE_VERSION + 1, json: "{}" },
			{ fileName: "a.rbxl", data: "AAAA" },
		]) {
			const { reply, ok } = await ask(body);
			expect(ok).toBe(false);
			expect(reply.status).toBe(400);
			expect(reply.packed?.json).toContain("different versions of Roswaal");
		}
	});

	it("answers an empty answer as a daemon's empty body is read", async () => {
		expect(await apiRequest("/api/nothing")).toEqual({ error: "" });
	});
});

describe("the daemon alone", () => {
	let host: Host;
	beforeAll(async () => {
		host = await daemonHost();
	});
	afterAll(async () => {
		await host.stop();
	});
	const post = (body: BodyInit, type: string) =>
		fetch("/api/place/import", {
			method: "POST",
			headers: { "Content-Type": type, [TOKEN_HEADER]: KEY },
			body,
		});

	it("refuses a body another version framed, saying so", async () => {
		const good = Buffer.concat(
			frame(pack({ fileName: "a.rbxl", data: Uint8Array.of(1, 2, 3) })).map((piece) =>
				Buffer.from(piece.buffer, piece.byteOffset, piece.byteLength),
			),
		);
		const other = Buffer.from(good);
		other.writeUInt32LE(WIRE_VERSION + 1, 4);
		for (const body of [other, good.subarray(0, good.length - 2), Buffer.from("{}")]) {
			const refused = await post(new Uint8Array(body), WIRE_TYPE);
			expect(refused.status).toBe(400);
			expect(refused.headers.get("Content-Type")).toMatch(/^application\/json/);
			expect(((await refused.json()) as { error: string }).error).toMatch(
				/different versions of Roswaal|cut short/,
			);
		}
		// This version's frame reaches the route, which reads the bytes and says what they are.
		const read = await post(new Uint8Array(good), WIRE_TYPE);
		expect(read.status).toBe(400);
		expect(((await read.json()) as { error: string }).error).toContain("a.rbxl could not be read");
	});

	it("still takes a file as base64 from a caller that sends JSON alone", async () => {
		const bytes = writeBinaryPlace(richPlace());
		const sent = await post(
			JSON.stringify({ fileName: "plain.rbxl", data: Buffer.from(bytes).toString("base64") }),
			"application/json",
		);
		expect(sent.status).toBe(200);
		const { file } = (await sent.json()) as { file: string };
		const kept = await readFile(path.join(host.root, file));
		expect(Buffer.compare(kept, Buffer.from(bytes))).toBe(0);
		const bad = await post(JSON.stringify({ fileName: "plain.rbxl", data: 7 }), "application/json");
		expect(bad.status).toBe(400);
	});
});

describe("a write's project", () => {
	it("crosses to the worker as the daemon reads it from its header", () => {
		vi.stubGlobal("self", { location: { origin: "http://127.0.0.1:4178" } });
		const sent = (headers: Record<string, string>) =>
			requestOf(1, "/api/script", { method: "PUT", body: "{}", headers }).message.project;
		expect(sent({ "X-Roswaal-Project": "/one" })).toBe("/one");
		expect(sent({})).toBeUndefined();
		vi.unstubAllGlobals();
	});
});
