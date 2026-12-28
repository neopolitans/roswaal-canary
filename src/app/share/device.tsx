/**
 * Roswaal's page on another device, come to by Share View's code: it asks to
 * be let in, says its digits, and is then a second view as any other
 * (`secondView/boot.tsx`), which reaches the editor over the door of
 * `src/server/share/` instead of over a channel of this browser.
 *
 * It comes back by itself after a while asleep, or where the network was gone:
 * its key is kept for as long as its tab is open, and no longer.
 */

import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { Transport } from "../api.js";
import { installLegacyShims } from "../legacyShims.js";
import { installFavicon } from "../logo.jsx";
import { readPreferences } from "../preferences.js";
import type { Wire } from "../secondView/editorSide.js";
import { windowName } from "../secondView/messages.js";
import { applyChrome, applyTheme, findTheme } from "../theme.js";
import { type Listening, listen, sender } from "./link.js";
import "./share.css";

const KEPT = "roswaal.share.key";
const HEADER = "X-Roswaal-Device";
/** What it takes the project's folder to be: the door tells it no name. */
const ROOT = "Shared";

type Is =
	| { is: "asking" }
	| { is: "waits"; sign: string }
	| { is: "in" }
	/** In, and cut off for now. */
	| { is: "lost" }
	| { is: "over"; why: string };

const SCAN = "Scan the code in Share View, on the computer.";
const LET_GO = "The computer has let this device go. To come back, scan the code there again.";

let now: Is = { is: "asking" };
const listeners = new Set<() => void>();
function set(next: Is): void {
	now = next;
	for (const heard of listeners) heard();
}
const useIs = (): Is =>
	useSyncExternalStore(
		(heard) => {
			listeners.add(heard);
			return () => listeners.delete(heard);
		},
		() => now,
	);

function kept(key?: string | null): string | null {
	try {
		if (key === undefined) return sessionStorage.getItem(KEPT);
		if (key === null) sessionStorage.removeItem(KEPT);
		else sessionStorage.setItem(KEPT, key);
	} catch {
		// It is then let in for as long as this page is open.
	}
	return key ?? null;
}

const kindHere = (): string => {
	if (navigator.maxTouchPoints < 2 || matchMedia("(pointer: fine) and (hover: hover)").matches)
		return "computer";
	return Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet";
};

/** The device's key: for the code in the address, which is taken out of it, or the one it has. */
async function keyFor(code: string): Promise<string | null> {
	const before = kept();
	if (!code) {
		if (!before) set({ is: "over", why: SCAN });
		return before;
	}
	const answer = await fetch("/share/join", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ code, kind: kindHere() }),
	}).catch(() => null);
	const said = (await answer?.json().catch(() => null)) as {
		key?: string;
		sign?: string;
		error?: string;
	} | null;
	if (!answer?.ok || !said?.key) {
		set({ is: "over", why: said?.error ?? "The computer did not answer. Scan the code again." });
		return null;
	}
	// It was here before, and has come anew.
	if (before) void fetch("/share/leave", { method: "POST", headers: { [HEADER]: before } });
	return kept(said.key);
}

/** A second view's channel, over the door. */
class DoorWire implements Wire {
	onmessage: ((event: MessageEvent) => void) | null = null;
	private readonly send: (value: unknown, kind?: string) => void;
	constructor(headers: Record<string, string>) {
		this.send = sender("/share/say", headers);
	}
	postMessage(message: { t?: string }): void {
		// Of a camera's places only the last, where the network is slower than the hand.
		this.send(message, message.t === "seen" ? "seen" : undefined);
	}
	hear(data: unknown): void {
		this.onmessage?.({ data } as MessageEvent);
	}
	close(): void {
		this.onmessage = null;
	}
}

export async function bootDevice(): Promise<void> {
	if ((window as { __roswaalBelowFloor?: boolean }).__roswaalBelowFloor) return;
	installFavicon();
	installLegacyShims();
	const preferences = readPreferences();
	applyTheme(findTheme(preferences.theme));
	applyChrome(preferences);
	document.title = "Share View – Roswaal";
	const place = document.createElement("div");
	place.className = "share-place";
	document.body.append(place);
	createRoot(place).render(<First />);

	const code = location.hash.slice(1);
	history.replaceState(null, "", location.pathname);
	const key = await keyFor(code);
	if (!key) return;
	const headers = { [HEADER]: key };
	const wire = new DoorWire(headers);
	let looks = false;
	let link: Listening | null = null;
	const over = () => {
		link?.stop();
		kept(null);
		set({ is: "over", why: LET_GO });
	};
	link = listen(
		`/share/hear?page=${windowName()}`,
		headers,
		(value) => {
			const said = value as { t: string; sign?: string; view?: string };
			if (said.t === "bye") return over();
			if (said.t === "waits") return set({ is: "waits", sign: said.sign ?? "" });
			if (said.t !== "in" || !said.view) return wire.hear(value);
			set({ is: "in" });
			if (looks) return;
			looks = true;
			const { view } = said;
			void import("../secondView/boot.jsx").then(({ bootSecondView }) =>
				bootSecondView(ROOT, () => asks(headers), { wire, id: view }),
			);
		},
		(is) => {
			if (is === "over") return over();
			if (is === "lost" && looks && now.is === "in") set({ is: "lost" });
		},
	);
	const wakes = () => document.hidden || link?.wake();
	document.addEventListener("visibilitychange", wakes);
	addEventListener("online", wakes);
	addEventListener("pageshow", wakes);
}

const asks =
	(headers: Record<string, string>): Transport =>
	(url, init) =>
		fetch(url, {
			...(init as RequestInit),
			headers: { ...(init.headers as Record<string, string>), ...headers },
		});

/** What is said before there is a picture; and over it, that the computer is not heard. */
function First() {
	const at = useIs();
	if (at.is === "in") return null;
	if (at.is === "lost")
		return (
			<p className="share-over" role="status">
				Looking for the computer…
			</p>
		);
	return (
		<main className="share-first" role="status">
			{at.is === "asking" && <p>Asking the computer…</p>}
			{at.is === "waits" && (
				<>
					<b className="share-sign">{at.sign}</b>
					<p>
						On the computer, press Let In beside the same digits. So the right device is let in.
					</p>
				</>
			)}
			{at.is === "over" && <p>{at.why}</p>}
		</main>
	);
}
