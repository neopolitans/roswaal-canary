/**
 * The door other devices come to: a server of its own, over https, on one
 * address of this computer in the home network, for as long as Share View is
 * open (`share.ts`).
 *
 * The daemon stays where it is, on this computer alone, and nothing of it can
 * be asked for here. That is so by how this is made and not by a list of what
 * is forbidden: the door has its own few answers, written out in `ANSWERS`,
 * and is handed a `Share`, the six readings of `reads.ts` and the editor's
 * public files. It never has the daemon's app, its session, its routes or its
 * key, so there is nothing here that could pass a request on to them.
 *
 * Who asks is seen to before what is asked:
 *
 * - from another network than the one it is open in: cut off before a word;
 * - by another name than its address, against a page whose own name is made to
 *   lead here: refused;
 * - by another site's page: refused;
 * - with no key, or that of a device that still waits: only the pages with
 *   which it comes in.
 *
 * The key of a device is in a header its page sets, and no cookie, which a
 * browser would send for any page, and to other ports of this computer.
 */

import type http from "node:http";
import https from "node:https";
import type { Socket } from "node:net";
import { gzip } from "node:zlib";

import { CSP_DOOR } from "../../core/csp.js";
import { openAll } from "../../core/shareWire.js";
import { frame, frameLength, pack, WIRE_TYPE } from "../../core/wire.js";
import { HttpError } from "../errors.js";
import type { KeptCertificate } from "./keeping.js";
import { type HomeNetwork, isInNetwork } from "./networks.js";
import type { ShareReads } from "./reads.js";
import { fieldsOf } from "./said.js";
import { type Device, Line, type Share } from "./share.js";
import { trustPage } from "./trustPage.js";

/** The header a device's key is in. */
export const DEVICE_HEADER = "x-roswaal-device";
/** The first is tried first: a tablet keeps its place where the door is at the same address again. */
export const DOOR_PORTS = [4481, 4482, 4483, 4484, 4485] as const;

const MOST = {
	/** What a device sends in one go: a page of a sketch drawn while it was cut off is a few MB. */
	said: 16_000_000,
	small: 1000,
	/** Connections in all, and from one device: a browser makes six. */
	connections: 80,
	each: 12,
	/** Readings one device has under way. */
	readings: 8,
	ids: 100_000,
	list: 2_000_000,
} as const;

/** One of the editor's own files, by its name in the build; null for none. */
export type EditorFiles = (name: string) => Promise<{ bytes: Uint8Array; type: string } | null>;

export interface Door {
	readonly address: string;
	readonly port: number;
	close(): Promise<void>;
}

export interface DoorNeeds {
	share: Share;
	at: HomeNetwork;
	certificate: Pick<KeptCertificate, "certificate" | "key" | "trust" | "fingerprint" | "until">;
	reads: ShareReads;
	files: EditorFiles;
	ports?: readonly number[];
	/** TESTS ONLY: who is in the network. */
	near?: (from: string) => boolean;
}

/** Which of the build a device's page is made of: its own files, and nothing with a path that leads elsewhere. */
const FILE =
	/^\/((?:assets\/)?[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:js|css|woff2|ttf|png|jpg|webp|svg|ico|glb|wasm|json|txt))$/;

const HEADERS: Readonly<Record<string, string>> = {
	"Content-Security-Policy": CSP_DOOR,
	"X-Frame-Options": "DENY",
	"Cross-Origin-Resource-Policy": "same-origin",
	"Cross-Origin-Opener-Policy": "same-origin",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"Cache-Control": "no-store",
};

interface Ask {
	req: http.IncomingMessage;
	res: http.ServerResponse;
	query: Record<string, string | undefined>;
	path: string;
	from: string;
}
type Answer =
	/** `anyone`: in the network, with or without a key. */
	| { for: "anyone"; run(ask: Ask): unknown }
	/** One whose code was taken. */
	| { for: "device"; run(ask: Ask, device: Device): unknown }
	/** One that was let in by a press on the computer. */
	| { for: "in"; run(ask: Ask, device: Device): unknown };

const refuse = (status: number, why: string) => new HttpError(status, why);

/** Why a reading failed, without what the daemon says of it: that may name a file or a folder. */
function inOwnWords(err: unknown): never {
	const status = err instanceof HttpError ? err.status : 500;
	if (status === 409) throw refuse(409, "The place has changed.");
	throw refuse(status >= 400 && status < 500 ? status : 500, "The computer could not read that.");
}

/** Everything the door answers, but for the build's files. */
export function answersOf({
	share,
	certificate,
	reads,
	files,
}: DoorNeeds): Readonly<Record<string, Answer>> {
	/** A reading, of the place the editor shows, as a device may have it. */
	const reading = (
		read: (ask: Ask, shown: NonNullable<ReturnType<Share["shownTo"]>>, device: Device) => unknown,
	): Answer => ({
		for: "in",
		async run(ask, device) {
			const shown = share.shownTo(device);
			if (!shown) throw refuse(409, "The editor shows no place now.");
			const under = busy.get(device) ?? 0;
			if (under >= MOST.readings) throw refuse(429, "One after another.");
			busy.set(device, under + 1);
			try {
				const value = await Promise.resolve(read(ask, shown, device)).catch(inOwnWords);
				await sendValue(ask.res, value);
			} finally {
				busy.set(device, (busy.get(device) ?? 1) - 1);
			}
		},
	});
	const busy = new WeakMap<Device, number>();
	return {
		"GET /trust": {
			for: "anyone",
			run: ({ res }) => send(res, "text/html; charset=utf-8", trustPage(certificate)),
		},
		"GET /roswaal-at-home.crt": {
			for: "anyone",
			run({ res }) {
				res.setHeader("Content-Disposition", "attachment; filename=roswaal-at-home.crt");
				send(res, "application/x-x509-ca-cert", certificate.trust);
			},
		},
		// The page a device comes in by, and looks from: the editor's own, which sees by its address that it is one.
		"GET /view": {
			for: "anyone",
			async run({ res }) {
				const page = await files("index.html");
				if (!page) throw refuse(404, "Nothing is here.");
				send(res, "text/html; charset=utf-8", page.bytes);
			},
		},
		"POST /share/join": {
			for: "anyone",
			async run({ req, res, from }) {
				const { code, kind } = fieldsOf(json(await bodyOf(req, MOST.small)));
				await sendValue(res, share.join(code, kind, from));
			},
		},
		"GET /share/hear": {
			for: "device",
			run({ req, res, query }, device) {
				const page = query.page ?? "";
				if (!/^[a-z0-9]{8,40}$/.test(page)) throw refuse(400, "That is no page of Roswaal's.");
				res.writeHead(200, { "Content-Type": "application/octet-stream" });
				res.flushHeaders();
				const gone = share.deviceCame(device, page, new Line(res));
				req.on("close", gone);
				res.on("close", gone);
			},
		},
		"POST /share/leave": {
			for: "device",
			run({ res }, device) {
				share.leave(device);
				res.writeHead(204).end();
			},
		},
		"POST /share/say": {
			for: "in",
			async run({ req, res }, device) {
				const bytes = await bodyOf(req, MOST.said);
				let all: unknown[];
				try {
					all = openAll(bytes, MOST.said);
				} catch {
					throw refuse(400, "That could not be read.");
				}
				for (const said of all) share.fromDevice(device, said);
				res.writeHead(204).end();
			},
		},
		"GET /api/place": reading(({ query }, shown) => reads.place(query, shown)),
		"GET /api/place/scene": reading(({ query }, shown, { view }) =>
			reads.scene(query, shown, view),
		),
		"GET /api/place/terrain": reading(({ query }, shown) => reads.terrain(query, shown)),
		"GET /api/roblox": reading(() => reads.roblox()),
		"GET /api/roblox/asset": reading(({ query }, shown) => reads.asset(query.id ?? "", shown)),
		"POST /api/roblox/assets/held": reading(async ({ req }, shown) => {
			const { ids } = fieldsOf(json(await bodyOf(req, MOST.list)));
			if (!Array.isArray(ids) || ids.length > MOST.ids || ids.some((id) => typeof id !== "string"))
				throw refuse(400, "Pass a list of asset ids.");
			return reads.held(ids as string[], shown);
		}),
	};
}

/** Opens the door. Rejects where none of its ports is free, or the system does not let it. */
export async function openDoor(needs: DoorNeeds): Promise<Door> {
	const { at, certificate, share } = needs;
	const near = needs.near ?? ((who: string) => isInNetwork(who, at));
	const answers = answersOf(needs);
	const files = buildFiles(needs.files);
	const from = new Map<string, number>();
	const sockets = new Set<Socket>();
	let own = "";

	const server = https.createServer(
		{
			cert: certificate.certificate,
			key: certificate.key,
			minVersion: "TLSv1.2",
			// One that begins and says nothing more is not waited for.
			handshakeTimeout: 10_000,
			headersTimeout: 10_000,
			requestTimeout: 60_000,
			maxHeaderSize: 16_384,
		},
		(req, res) => void answer(req, res),
	);
	server.maxConnections = MOST.connections;
	server.on("connection", (socket: Socket) => {
		const who = socket.remoteAddress ?? "";
		const count = (from.get(who) ?? 0) + 1;
		if (!near(who) || count > MOST.each) {
			socket.destroy();
			return;
		}
		from.set(who, count);
		sockets.add(socket);
		socket.on("close", () => {
			sockets.delete(socket);
			const left = (from.get(who) ?? 1) - 1;
			if (left > 0) from.set(who, left);
			else from.delete(who);
		});
	});

	async function answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
		try {
			for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
			const site = req.headers["sec-fetch-site"];
			const { origin, host } = req.headers;
			if (host !== own || (origin !== undefined && origin !== `https://${own}`))
				throw refuse(403, "Share View answers its own pages.");
			const url = new URL(req.url ?? "", `https://${own}`);
			const path = url.pathname;
			// A page may be opened from a link or a code; all else is asked for by that page.
			const opens = req.headers["sec-fetch-mode"] === "navigate" && !path.startsWith("/api/");
			if (site !== undefined && site !== "same-origin" && site !== "none" && !opens)
				throw refuse(403, "Share View answers its own pages.");
			const file = req.method === "GET" ? FILE.exec(path)?.[1] : undefined;
			const found = Object.hasOwn(answers, `${req.method} ${path}`)
				? answers[`${req.method} ${path}`]
				: undefined;
			if (!found) {
				if (file && (await files(file, req, res))) return;
				throw refuse(404, "Nothing is here.");
			}
			const ask: Ask = {
				...{ req, res, path, from: req.socket.remoteAddress ?? "" },
				query: Object.fromEntries(url.searchParams),
			};
			if (found.for === "anyone") return void (await found.run(ask));
			const key = req.headers[DEVICE_HEADER];
			const device = share.whose(key);
			if (!device)
				throw share.knows(key)
					? refuse(503, "The computer's Share View page is away.")
					: refuse(401, "The computer has let this device go.");
			if (found.for === "in" && !device.in)
				throw refuse(403, "The computer has not let it in yet.");
			await found.run(ask, device);
		} catch (err) {
			fail(res, err);
		}
	}

	const port = await listen(server, at.address, needs.ports ?? DOOR_PORTS);
	own = `${at.address}:${port}`;
	return {
		address: at.address,
		port,
		async close() {
			const closed = new Promise<void>((resolve) => server.close(() => resolve()));
			// What was said last goes out, and then all are cut off.
			setTimeout(() => {
				for (const socket of sockets) socket.destroy();
			}, 300).unref?.();
			await closed;
		},
	};
}

async function listen(
	server: https.Server,
	address: string,
	ports: readonly number[],
): Promise<number> {
	for (const port of ports) {
		const taken = await new Promise<Error | null>((resolve) => {
			const failed = (err: Error) => resolve(err);
			server.once("error", failed);
			server.listen(port, address, () => {
				server.off("error", failed);
				resolve(null);
			});
		});
		if (!taken) {
			server.on("error", () => undefined);
			return (server.address() as { port: number }).port;
		}
		if ((taken as NodeJS.ErrnoException).code !== "EADDRINUSE")
			throw refuse(500, "This computer did not let Share View open in that network.");
	}
	throw refuse(409, "Share View's places on this computer are all taken by other programs.");
}

/** The build's files: made small once, as a tablet's way here is slower than a disk. */
function buildFiles(files: EditorFiles) {
	const small = new Map<string, Promise<Buffer>>();
	return async (
		name: string,
		req: http.IncomingMessage,
		res: http.ServerResponse,
	): Promise<boolean> => {
		const file = await files(name);
		if (!file) return false;
		// Its name has its contents' hash in it, so it may be kept.
		if (name.startsWith("assets/"))
			res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
		const squeezes = /\.(?:js|css|svg|json|txt|wasm)$/.test(name);
		if (!squeezes || !/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
			send(res, file.type, file.bytes);
			return true;
		}
		const made =
			small.get(name) ??
			new Promise<Buffer>((resolve, reject) =>
				gzip(file.bytes, (err, out) => (err ? reject(err) : resolve(out))),
			);
		small.set(name, made);
		res.setHeader("Content-Encoding", "gzip");
		res.setHeader("Vary", "Accept-Encoding");
		send(res, file.type, await made);
		return true;
	};
}

function send(res: http.ServerResponse, type: string, body: string | Uint8Array): void {
	const bytes = typeof body === "string" ? Buffer.from(body) : body;
	res.setHeader("Content-Type", type);
	res.setHeader("Content-Length", bytes.byteLength);
	res.end(bytes);
}

/** So much of an answer is handed over at a time: a slow device takes the next once it has that. */
const PIECE = 256 * 1024;

/** A value as the daemon's routes answer it: JSON, or framed where binary is in it, no faster than it is taken. */
async function sendValue(res: http.ServerResponse, value: unknown): Promise<void> {
	const packed = pack(value);
	if (packed.refs.length === 0) {
		send(res, "application/json; charset=utf-8", packed.json ?? "null");
		return;
	}
	const pieces = frame(packed);
	res.writeHead(200, { "Content-Type": WIRE_TYPE, "Content-Length": frameLength(pieces) });
	for (const piece of pieces)
		for (let at = 0; at < piece.byteLength; at += PIECE) {
			if (res.destroyed) return;
			if (!res.write(piece.subarray(at, at + PIECE)))
				await new Promise<void>((resolve) => {
					const on = () => {
						res.off("drain", on);
						res.off("close", on);
						resolve();
					};
					res.on("drain", on);
					res.on("close", on);
				});
		}
	res.end();
}

/** What went wrong. A `HttpError` here is the door's or `share.ts`'s own: a reading's was put in other words before. */
function fail(res: http.ServerResponse, err: unknown): void {
	if (res.headersSent) return void res.destroy();
	const status = err instanceof HttpError ? err.status : 500;
	res.statusCode = status;
	send(
		res,
		"application/json; charset=utf-8",
		JSON.stringify({ error: err instanceof HttpError ? err.message : "That did not work." }),
	);
}

function json(bytes: Buffer): unknown {
	try {
		return JSON.parse(bytes.toString("utf8"));
	} catch {
		throw refuse(400, "That could not be read.");
	}
}

function bodyOf(req: http.IncomingMessage, most: number): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const parts: Buffer[] = [];
		let size = 0;
		const over = () => {
			reject(refuse(413, "That is too large."));
			// What comes after is not kept; the answer goes out, and then the way is shut.
			req.removeAllListeners("data");
			req.resume();
			req.socket.setTimeout(2000, () => req.socket.destroy());
		};
		if (Number(req.headers["content-length"] ?? 0) > most) return over();
		req.on("data", (part: Buffer) => {
			size += part.length;
			if (size > most) return over();
			parts.push(part);
		});
		req.on("end", () => resolve(Buffer.concat(parts)));
		req.on("error", reject);
		req.on("close", () => reject(refuse(400, "That was cut short.")));
	});
}
