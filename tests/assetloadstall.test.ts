/**
 * Moving a part while the place's assets download (the author, on an iPad,
 * 16 Dec 2026): the website's worker answered one message at a time, so the
 * move, its undo, Properties and opening another project all waited behind
 * downloads from Roblox. Downloads now run beside the queue, and stop once
 * another project is open or Clear is pressed.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../src/app/api.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { CFrameValue, Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { fromMessage, toMessage } from "../src/core/wire.js";
import {
	AssetCache,
	type AssetRecord,
	type AssetShelf,
} from "../src/extensions/placeEditor/server/roblox/assets.js";
import type { RobloxAccount } from "../src/server/roblox/signin.js";
import { ApiSession, errorResponse } from "../src/server/routes.js";
import type { ToWorker } from "../src/web/protocol.js";
import { messageQueue, runsAlongside } from "../src/web/queue.js";

const heldAssets = vi.fn();
const fetchAssets = vi.fn();
vi.mock("../src/extensions/placeEditor/app/robloxApi.js", () => ({
	robloxApi: {
		heldAssets: (ids: string[]) => heldAssets(ids),
		fetchAssets: (ids: string[]) => fetchAssets(ids),
	},
}));
const { ensure } = await import("../src/extensions/placeEditor/app/viewport/images.js");

/** A shelf in memory. */
function memoryShelf(): AssetShelf & { kept: "browser"; records: () => Promise<AssetRecord[]> } {
	const held = new Map<string, AssetRecord>();
	return {
		kept: "browser",
		record: async (_root, id) => held.get(id) ?? null,
		keep: async (_root, record) => {
			held.set(record.assetId, record);
		},
		bytes: async () => null,
		records: async () => [...held.values()],
		remove: async (_root, id) => {
			held.delete(id);
		},
		clear: async () => held.clear(),
		clearEverywhere: async () => held.clear(),
	};
}

/** Roblox, every call held until `release`: a slow download. */
function slowRoblox() {
	const calls: string[] = [];
	let release = (): void => undefined;
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	let called = (): void => undefined;
	const first = new Promise<void>((resolve) => {
		called = resolve;
	});
	const fetchFn = (async (input: string | URL) => {
		const url = String(input);
		calls.push(url);
		called();
		await released;
		return Response.json({ creationContext: { creator: { userId: "958742555" } } });
	}) as typeof fetch;
	return { calls, fetch: fetchFn, release: () => release(), first };
}

/** Settles within `ms`, or fails the test: an answer that waits on a download never does. */
function soon<T>(promise: Promise<T>, ms = 2000): Promise<T> {
	return Promise.race([
		promise,
		new Promise<T>((_, reject) =>
			setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms),
		),
	]);
}

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A place with one part in it. */
function placeBytes(): Uint8Array {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const crate: RbxInstance = {
		className: "Part",
		name: "Crate",
		parent: ws,
		children: [],
		service: false,
		props: new Map<string, Prop>([
			["Name", { type: "String", value: utf8.encode("Crate") }],
			[
				"CFrame",
				{ type: "CFrame", value: { position: [0, 1, 0], rotation: [...IDENTITY] } as CFrameValue },
			],
			["size", { type: "Vector3", value: [2, 2, 2] }],
		]),
	};
	ws.children.push(crate);
	doc.instances.push(crate);
	return writeBinaryPlace(doc);
}

let base = "";
beforeEach(async () => {
	base = await mkdtemp(path.join(os.tmpdir(), "roswaal-stall-"));
});
afterEach(async () => {
	await rm(base, { recursive: true, force: true });
	api.setProjectRoot(null);
});

async function project(name: string): Promise<string> {
	const root = path.join(base, name);
	const { mkdir } = await import("node:fs/promises");
	await mkdir(root, { recursive: true });
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), placeBytes());
	return root;
}

describe("the website's worker while assets download", () => {
	it("answers a download beside the queue, and everything else in turn", () => {
		const request = (method: string, p: string): ToWorker => ({
			kind: "request",
			id: 1,
			method,
			path: p,
			query: {},
			body: undefined,
		});
		expect(runsAlongside(request("POST", "/roblox/assets"))).toBe(true);
		expect(runsAlongside(request("post", "/roblox/assets"))).toBe(true);
		for (const [method, p] of [
			["POST", "/place/instance"],
			["GET", "/place/instance"],
			["POST", "/roblox/assets/held"],
			["GET", "/roblox/asset"],
			["POST", "/roblox/assets/clear"],
		])
			expect(runsAlongside(request(method, p))).toBe(false);
	});

	it("moves, undoes, shows Properties and opens another project while a download is held", async () => {
		const one = await project("one");
		const two = await project("two");
		const roblox = slowRoblox();
		const shelf = memoryShelf();
		const assets = new AssetCache({ token: async () => "token", shelf, fetch: roblox.fetch });
		const account = { status: async () => ({ signedIn: true }) } as unknown as RobloxAccount;
		const session = new ApiSession({
			extensions: { placeEditor: { roblox: account, robloxAssets: assets } },
		});
		await session.openAt(one);

		// As the worker answers: each request by its id; a project opened by `newProject`.
		const answers = new Map<number, (reply: { status: number; payload: unknown }) => void>();
		const take = messageQueue(
			async (message) => {
				let reply: { status: number; payload: unknown };
				if (message.kind === "request") {
					try {
						reply = {
							status: 200,
							payload: await session.handle(message.method, message.path, {
								query: message.query,
								body: message.body === undefined ? undefined : fromMessage(message.body),
							}),
						};
					} catch (err) {
						const { status, body } = errorResponse(err);
						reply = { status, payload: body };
					}
				} else if (message.kind === "newProject") {
					reply = { status: 200, payload: { root: (await session.openAt(two)).root } };
				} else return;
				answers.get(message.id)?.(reply);
			},
			(err) => {
				throw err;
			},
		);
		let next = 1;
		const ask = (message: Omit<Extract<ToWorker, { kind: "request" }>, "id" | "kind">) =>
			new Promise<{ status: number; payload: unknown }>((resolve) => {
				const id = next++;
				answers.set(id, resolve);
				take({ kind: "request", id, ...message });
			});
		const call = (method: string, p: string, body?: unknown, query: Record<string, string> = {}) =>
			ask({
				method,
				path: p,
				query,
				...(body === undefined ? {} : { body: toMessage(body).message }),
			}).then((reply) => {
				if (reply.status !== 200) throw new Error(JSON.stringify(reply.payload));
				return reply.payload as Record<string, unknown> & { stamp: string };
			});

		const place = (await call("GET", "/place")) as unknown as {
			stamp: string;
			outline: { nodes: [number, string, number][] };
		};
		const crate = place.outline.nodes.findIndex(([, name]) => name === "Crate");

		// The place's assets downloading, held at Roblox's first answer.
		const downloading = ask({
			method: "POST",
			path: "/roblox/assets",
			query: {},
			body: toMessage({ ids: ["11", "12", "13"] }).message,
		});
		await roblox.first;

		// A drag let go: written at once, and undone at once.
		const moved = await soon(
			call("POST", "/place/instance", {
				stamp: place.stamp,
				kind: "transform",
				index: crate,
				items: [crate],
				by: { position: [0, 3, 0], rotation: IDENTITY },
			}),
		);
		const undo = moved.undo as object;
		expect(undo).toMatchObject({ kind: "frames" });
		const back = await soon(call("POST", "/place/instance", { stamp: moved.stamp, ...undo }));
		// Properties for the crate.
		const shown = await soon(
			call("GET", "/place/instance", undefined, { stamp: back.stamp, index: String(crate) }),
		);
		expect(shown).toMatchObject({ name: "Crate" });

		// Another project opened, the download still held.
		const opened = await soon(
			new Promise((resolve) => {
				const id = next++;
				answers.set(id, resolve);
				take({ kind: "newProject", id, name: "two", target: "roblox", place: true } as ToWorker);
			}),
		);
		expect(opened).toEqual({ status: 200, payload: { root: two } });

		// Roblox answers at last: nothing more is asked of it for the project left, nothing kept.
		roblox.release();
		const answer = await soon(downloading);
		expect(answer.payload).toEqual({
			assets: {
				"11": { state: "stopped" },
				"12": { state: "stopped" },
				"13": { state: "stopped" },
			},
		});
		expect(roblox.calls).toHaveLength(1);
		expect(await shelf.records()).toEqual([]);
	});
});

describe("downloads stopped", () => {
	it("by Clear: the one under way is not kept, and the rest are not asked for", async () => {
		const roblox = slowRoblox();
		const shelf = memoryShelf();
		const assets = new AssetCache({ token: async () => "token", shelf, fetch: roblox.fetch });
		const fetching = assets.fetchAll("/p", ["21", "22"]);
		await roblox.first;
		await assets.clear("/p");
		roblox.release();
		expect(await fetching).toEqual({ "21": { state: "stopped" }, "22": { state: "stopped" } });
		expect(roblox.calls).toHaveLength(1);
		expect(await shelf.records()).toEqual([]);
	});

	it("in the editor: no more batches once another project is open, and none handed over", async () => {
		api.setProjectRoot("/one");
		heldAssets.mockResolvedValue({ assets: {} });
		fetchAssets.mockImplementation(async (ids: string[]) => {
			// Another project opened while the first batch downloads.
			api.setProjectRoot("/two");
			return {
				assets: Object.fromEntries(ids.map((id) => [id, { state: "ready", assetTypeId: 4 }])),
			};
		});
		const landed = vi.fn(async () => undefined);
		const ids = Array.from({ length: 40 }, (_, i) => String(100 + i));
		expect([...(await ensure(ids, landed))]).toEqual([]);
		expect(fetchAssets).toHaveBeenCalledTimes(1);
		expect(landed).not.toHaveBeenCalled();
	});

	it("in the editor: no more batches once the host stops one", async () => {
		heldAssets.mockResolvedValue({ assets: {} });
		fetchAssets.mockReset();
		fetchAssets.mockResolvedValueOnce({
			assets: { "200": { state: "ready", assetTypeId: 4 }, "201": { state: "stopped" } },
		});
		const landed = vi.fn(async () => undefined);
		const ids = Array.from({ length: 40 }, (_, i) => String(200 + i));
		expect([...(await ensure(ids, landed))]).toEqual(["200"]);
		expect(fetchAssets).toHaveBeenCalledTimes(1);
		expect(landed).toHaveBeenCalledWith(["200"], "downloaded");
	});
});
