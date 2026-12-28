/**
 * Carries what the editor's window and other devices say to each other, on the
 * computer: between the channel of this browser's windows and the daemon,
 * which holds each device to what it may (`src/server/share/`). It decides
 * nothing itself, and carries no channel but this one: not the one by which
 * the editor knows its own windows.
 */

import { frame, pack } from "../../core/wire.js";
import { type FromEditor, SECOND_VIEW_CHANNEL } from "../secondView/messages.js";
import { sender } from "./link.js";

/** What the names of devices' views begin with, as the daemon makes them. */
const DEVICE = "share-";
/** One buffer of what `frame` makes in pieces. */
function whole(value: unknown): Uint8Array {
	const pieces = frame(pack(value));
	const out = new Uint8Array(pieces.reduce((n, { length }) => n + length, 0));
	let at = 0;
	for (const piece of pieces) {
		out.set(piece, at);
		at += piece.length;
	}
	return out;
}

export interface Carrier {
	/** What a device said, as the daemon passes it on. */
	said(message: unknown): void;
	/** Whether anybody is there to be told. */
	looked(is: boolean): void;
	close(): void;
}

export function carrier(
	headers: Readonly<Record<string, string>>,
	open: () => BroadcastChannel = () => new BroadcastChannel(SECOND_VIEW_CHANNEL),
	send = sender("/api/share/say", headers),
): Carrier {
	const channel = open();
	let looked = false;
	channel.onmessage = ({ data }: MessageEvent<FromEditor>) => {
		if (!looked) return;
		if (data?.t === "closed") return send({ m: data });
		if (data?.t !== "here" && data?.t !== "done" && data?.t !== "told") return;
		if (data.view !== undefined && !data.view.startsWith(DEVICE)) return;
		if (data.t !== "told") return send({ m: data });
		const { editor, view, topic } = data;
		const place = topic === "place" ? { place: data.data } : {};
		// Whole, and past the daemon as it is: only its head is read there.
		send({ header: { editor, topic, ...(view ? { view } : {}), ...place }, body: whole(data) });
	};
	return {
		said: (message) => channel.postMessage(message),
		looked: (is) => {
			looked = is;
		},
		close: () => channel.close(),
	};
}
