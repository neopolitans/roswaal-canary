/** How Share View's door writes its answers: no faster than they are taken, and a file of the build from the one copy of it. */

import type http from "node:http";
import { gzip } from "node:zlib";
import { frame, frameLength, pack, WIRE_TYPE } from "../../core/wire.js";

/** So much is handed over at a time: a slow one takes the next once it has that. */
const PIECE = 64 * 1024;

export function send(res: http.ServerResponse, type: string, body: string | Uint8Array): void {
	const bytes = typeof body === "string" ? Buffer.from(body) : body;
	res.setHeader("Content-Type", type);
	res.setHeader("Content-Length", bytes.byteLength);
	res.end(bytes);
}

/** `pieces` one after another. Nothing of them is copied. */
async function sendPieces(
	res: http.ServerResponse,
	type: string,
	pieces: readonly Uint8Array[],
): Promise<void> {
	res.writeHead(200, { "Content-Type": type, "Content-Length": frameLength(pieces) });
	for (const piece of pieces)
		for (let at = 0; at < piece.byteLength; at += PIECE) {
			if (res.destroyed) return;
			if (!res.write(piece.subarray(at, at + PIECE))) await taken(res);
		}
	res.end();
}

/** What was written has gone out, or never will. */
const taken = (res: http.ServerResponse): Promise<void> =>
	new Promise((resolve) => {
		const on = () => {
			res.off("drain", on);
			res.off("close", on);
			resolve();
		};
		res.on("drain", on);
		res.on("close", on);
	});

/** A value as the daemon's routes answer it: JSON, or framed where binary is in it. */
export async function sendValue(res: http.ServerResponse, value: unknown): Promise<void> {
	const packed = pack(value);
	if (packed.refs.length > 0) return sendPieces(res, WIRE_TYPE, frame(packed));
	send(res, "application/json; charset=utf-8", packed.json ?? "null");
}

/** The editor's own files: which there are in the build, and one of them by its name there. */
export interface EditorFiles {
	names(): Promise<readonly string[]>;
	read(name: string): Promise<{ bytes: Uint8Array; type: string } | null>;
}

/** Which of them a device's page is made of: nothing in a folder but `assets`, and nothing hidden. */
const FILE =
	/^(?:assets\/)?[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:html|js|css|woff2|ttf|png|jpg|webp|svg|ico|glb|wasm|json|txt)$/;

/** Answers with a file of the build, by its exact name there; or that there is none of that name. */
export type PublicFiles = (
	name: string,
	req: http.IncomingMessage,
	res: http.ServerResponse,
) => Promise<boolean>;

const once = <T>(make: (name: string) => Promise<T>) => {
	const made = new Map<string, Promise<T>>();
	return (name: string): Promise<T> => {
		const own = made.get(name) ?? make(name);
		made.set(name, own);
		return own;
	};
};

/**
 * Which files there are is asked once, as the door opens, so that a name spelt
 * otherwise is none, whatever the disk makes of it. Each is read once, and
 * made small once, as a tablet's way here is slower than a disk: all who ask
 * are answered from that copy.
 */
export async function publicFiles(files: EditorFiles): Promise<PublicFiles> {
	const names = new Set((await files.names()).filter((name) => FILE.test(name)));
	const plain = once((name) => files.read(name));
	const small = once(async (name) => {
		const bytes = (await plain(name))?.bytes ?? new Uint8Array();
		return new Promise<Buffer>((resolve, reject) =>
			gzip(bytes, (err, out) => (err ? reject(err) : resolve(out))),
		);
	});
	return async (name, req, res) => {
		const file = names.has(name) ? await plain(name) : null;
		if (!file) return false;
		// Its name has its contents' hash in it, so it may be kept.
		if (name.startsWith("assets/"))
			res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
		const squeezes = /\.(?:html|js|css|svg|json|txt|wasm)$/.test(name);
		if (!squeezes || !/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
			await sendPieces(res, file.type, [file.bytes]);
			return true;
		}
		res.setHeader("Content-Encoding", "gzip");
		res.setHeader("Vary", "Accept-Encoding");
		await sendPieces(res, file.type, [await small(name)]);
		return true;
	};
}
