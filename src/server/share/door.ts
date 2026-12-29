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

import { CSP_DOOR } from "../../core/csp.js";
import { openAll } from "../../core/shareWire.js";
import { HttpError } from "../errors.js";
import { type EditorFiles, type PublicFiles, publicFiles, send, sendValue } from "./answering.js";
import { CHECK_SCRIPT, checkPage, WORKER } from "./checkPage.js";
import { GUESTS, type Guest, Guests } from "./guests.js";
import type { KeptCertificate } from "./keeping.js";
import { type HomeNetwork, isInNetwork } from "./networks.js";
import type { ShareReads } from "./reads.js";
import { fieldsOf } from "./said.js";
import { type Device, Line, type Share } from "./share.js";
import { Looks } from "./signs.js";
import { trustPage } from "./trustPage.js";

/** The header a device's key is in. */
export const DEVICE_HEADER = "x-roswaal-device";
/** The first is tried first: a tablet keeps its place where the door is at the same address again. */
export const DOOR_PORTS = [4481, 4482, 4483, 4484, 4485] as const;

const MOST = {
	/** What a device sends in one go, in bytes and in messages: a page of a sketch drawn while it was cut off is a few MB. */
	said: 8_000_000,
	messages: 200,
	small: 1000,
	/** Requests of one device under way that say something, and that read. */
	sayings: 2,
	readings: 6,
	ids: 100_000,
	list: 2_000_000,
} as const;

export interface Door {
	readonly address: string;
	readonly port: number;
	/** Cuts what a device has here, once what was said last is out. */
	cutOff(device: Device): void;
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
	/** TESTS ONLY: how long a stranger stays. */
	stays?: number;
}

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
	guest: Guest;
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
function answersOf(
	{ share, certificate, reads }: DoorNeeds,
	files: PublicFiles,
	looks: Looks,
): Readonly<Record<string, Answer>> {
	/** A reading, of the place the editor shows, as a device may have it. */
	const reading = (
		read: (ask: Ask, shown: NonNullable<ReturnType<Share["shownTo"]>>, device: Device) => unknown,
	): Answer => ({
		for: "in",
		async run(ask, device) {
			const shown = share.shownTo(device);
			if (!shown) throw refuse(409, "The editor shows no place now.");
			await under(readings, MOST.readings, device, async () => {
				const value = await Promise.resolve(read(ask, shown, device)).catch(inOwnWords);
				await sendValue(ask.res, value);
			});
		},
	});
	const readings = new WeakMap<Device, number>();
	const sayings = new WeakMap<Device, number>();
	/** Does `run`, one of at most `most` of the device's own at once. */
	const under = async <T>(
		all: WeakMap<Device, number>,
		most: number,
		device: Device,
		run: () => Promise<T>,
	): Promise<T> => {
		const count = all.get(device) ?? 0;
		if (count >= most) throw refuse(429, "One after another.");
		all.set(device, count + 1);
		try {
			return await run();
		} finally {
			all.set(device, (all.get(device) ?? 1) - 1);
		}
	};
	return {
		"GET /trust": {
			for: "anyone",
			run: ({ res }) => send(res, "text/html; charset=utf-8", trustPage(certificate)),
		},
		"GET /trust/check": {
			for: "anyone",
			run: ({ res }) => send(res, "text/html; charset=utf-8", checkPage()),
		},
		"GET /trust/check.js": {
			for: "anyone",
			run: ({ res }) => send(res, "text/javascript; charset=utf-8", CHECK_SCRIPT),
		},
		"GET /trust/worker.js": {
			for: "anyone",
			run: ({ res }) => send(res, "text/javascript; charset=utf-8", WORKER),
		},
		"POST /trust/look": {
			for: "anyone",
			run({ res, guest }) {
				res.setHeader("Connection", "close");
				return sendValue(res, { looks: looks.begin(guest.from) });
			},
		},
		// Closed each time, so that the next one is a new connection, with whatever comes before that.
		"GET /trust/again": {
			for: "anyone",
			run({ res, guest }) {
				res.setHeader("Connection", "close");
				return sendValue(res, { fresh: guest.asked === 1 });
			},
		},
		"GET /trust/signs": {
			for: "anyone",
			run: ({ res, guest }) => sendValue(res, looks.end(guest.from)),
		},
		"GET /roswaal-at-home.crt": {
			for: "anyone",
			run({ res, guest }) {
				looks.fetched(guest.from);
				res.setHeader("Content-Disposition", "attachment; filename=roswaal-at-home.crt");
				send(res, "application/x-x509-ca-cert", certificate.trust);
			},
		},
		// The page a device comes in by, and looks from: the editor's own, which sees by its address that it is one.
		"GET /view": {
			for: "anyone",
			async run({ req, res }) {
				if (!(await files("index.html", req, res))) throw refuse(404, "Nothing is here.");
			},
		},
		"POST /share/join": {
			for: "anyone",
			async run({ req, res }) {
				const { code, kind } = fieldsOf(json(await bodyOf(req, MOST.small)));
				await sendValue(res, share.join(code, kind));
			},
		},
		"GET /share/hear": {
			for: "device",
			run({ req, res, query }, device) {
				const page = query.page ?? "";
				if (!/^[a-z0-9]{8,40}$/.test(page)) throw refuse(400, "That is no page of Roswaal's.");
				if (!share.mayBegin(device)) throw refuse(429, "That is too often.");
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
				const all = await under(sayings, MOST.sayings, device, async () => {
					const bytes = await bodyOf(req, MOST.said);
					try {
						return openAll(bytes, MOST.said, MOST.messages);
					} catch {
						throw refuse(400, "That could not be read.");
					}
				});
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

/** How long what was said last has to go out before a connection is cut, in milliseconds. */
const LAST_WORDS = 200;

/** Opens the door. Rejects where none of its ports is free, or the system does not let it. */
export async function openDoor(needs: DoorNeeds): Promise<Door> {
	const { at, certificate, share } = needs;
	const near = needs.near ?? ((who: string) => isInNetwork(who, at));
	const files = await publicFiles(needs.files);
	const looks = new Looks();
	const answers = answersOf(needs, files, looks);
	const guests = new Guests(needs.stays, (guest) => {
		if (guest.asked === 0) looks.silent(guest.from);
	});
	let own = "";
	let isShut = false;

	const server = https.createServer(
		{
			cert: certificate.certificate,
			key: certificate.key,
			minVersion: "TLSv1.2",
			// One that begins and says nothing more is not waited for.
			handshakeTimeout: 10_000,
			headersTimeout: 10_000,
			requestTimeout: 60_000,
			connectionsCheckingInterval: 5000,
			maxHeaderSize: 16_384,
		},
		(req, res) => {
			const { socket } = req;
			const guest = guests.at(socket);
			// Of one that was cut off meanwhile, or asks on and on without taking an answer: not begun.
			if (guest) guest.asked++;
			if (!guest || isShut || socket.destroyed || ++guest.unanswered > GUESTS.unanswered)
				return void socket.destroy();
			res.on("close", () => {
				guest.unanswered--;
			});
			void answer(req, res, guest);
		},
	);
	server.on("connection", (socket: Socket) => {
		if (isShut || !near(socket.remoteAddress ?? "")) socket.destroy();
		else {
			looks.came(socket.remoteAddress ?? "");
			guests.came(socket);
		}
	});
	// What is no https, or an old one of it: a scanner's, most often.
	server.on("tlsClientError", (err: NodeJS.ErrnoException, socket) => {
		share.knocked();
		// Of an address, and of no device: see `signs.ts`.
		looks.alert(guests.at(socket)?.from ?? socket.remoteAddress ?? "", err.code ?? err.name);
		socket.destroy();
	});

	async function answer(
		req: http.IncomingMessage,
		res: http.ServerResponse,
		guest: Guest,
	): Promise<void> {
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
			const key = req.headers[DEVICE_HEADER];
			const device = share.whose(key);
			if (!guests.shows(guest, device)) throw refuse(429, "That is too many at once.");
			const found = Object.hasOwn(answers, `${req.method} ${path}`)
				? answers[`${req.method} ${path}`]
				: undefined;
			if (!found) {
				const asks = req.method === "GET" && !path.endsWith(".html");
				if (asks && (await files(path.slice(1), req, res))) return;
				throw refuse(404, "Nothing is here.");
			}
			const ask: Ask = {
				...{ req, res, guest },
				query: Object.fromEntries(url.searchParams),
			};
			if (found.for === "anyone") return void (await found.run(ask));
			if (!device)
				throw share.knows(key)
					? refuse(503, "The computer's Share View page is away.")
					: refuse(401, "The computer has let this device go.");
			if (found.for === "in" && !device.in)
				throw refuse(403, "The computer has not let it in yet.");
			await found.run(ask, device);
		} catch (err) {
			if (!guest.device) share.knocked();
			fail(res, err);
		}
	}

	const port = await listen(server, at.address, needs.ports ?? DOOR_PORTS);
	own = `${at.address}:${port}`;
	return {
		address: at.address,
		port,
		cutOff: (device) => void setTimeout(() => guests.cutOff(device), LAST_WORDS),
		async close() {
			isShut = true;
			const closed = new Promise<void>((resolve) => server.close(() => resolve()));
			// What was said last goes out, and then all are cut off.
			setTimeout(() => guests.cutOff(), LAST_WORDS);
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
