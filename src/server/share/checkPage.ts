/**
 * Check, at the end of the trust page's steps. For now it is a trial: it shows
 * what each sign says, so that one look on a real iPad tells which of them
 * Safari gives. It never says "trusted". That comes once a sign has held, and
 * so do the lines for the computer's page and for the device's own.
 *
 * Two signs, neither with a port or a certificate of its own:
 *
 * - what the door counts as this page connects anew a few times (`signs.ts`);
 * - whether the browser takes a service worker, which Edge refuses on a page
 *   whose warning was clicked past. Ours does nothing, and is taken out again
 *   at once.
 */

import { STYLE } from "./trustPage.js";

/** Does nothing: it is only looked whether the browser takes it. */
export const WORKER = "// Nothing. See checkPage.ts.\n";

/** How many new connections are looked at. */
const TIMES = 3;

export const CHECK_SCRIPT = `"use strict";
const put = (id, text) => { document.getElementById(id).textContent = text; };
const ask = async (what, method) => (await fetch("/trust/" + what, { method: method || "GET", cache: "no-store" })).json();

// Whether it was installed no page can know: so both gaps are named, but where nothing was fetched at all.
const NOT_FETCHED = "If it says Not Secure: the certificate is not on this device yet, unless you installed it another day. It was not fetched here since Share View was opened. Go back, and begin with step 1.";
const FETCHED = "If it says Not Secure: this device has fetched the certificate, but one of two things is missing. It was not installed, or the last switch before Check is off.";

async function door() {
	if (!(await ask("look", "POST")).looks) return "Could not look just now. Try again in a minute.";
	// Each answer closes its connection, so the next question needs a new one. One left open from before may take a few.
	let fresh = 0;
	for (let i = 0; i < 12 && fresh < ${TIMES}; i++) if ((await ask("again")).fresh) fresh++;
	const signs = await ask("signs");
	if (!signs) return "That took too long. Look again.";
	const { fetched, came, silent, alerts } = signs;
	put("gap", fetched ? FETCHED : NOT_FETCHED);
	const all = Object.entries(alerts).map(([name, times]) => times + " \\u00d7 " + name);
	return fresh + " new connections asked. " + came + " came, " + silent + " of them without a word. Alerts: " + (all.join(", ") || "none") + ".";
}

async function worker() {
	if (!navigator.serviceWorker) return "This browser has none here.";
	const own = async () => { for (const one of await navigator.serviceWorker.getRegistrations()) if (one.scope.endsWith("/trust/")) await one.unregister(); };
	try {
		await own();
		await navigator.serviceWorker.register("/trust/worker.js");
		await own();
		return "Taken.";
	} catch (err) {
		return "Refused: " + err.name + ". " + err.message;
	}
}

const failed = (err) => "Did not work: " + err.message;
async function look() {
	const button = document.getElementById("again");
	button.disabled = true;
	put("door", "Looking\\u2026");
	put("worker", "Looking\\u2026");
	put("door", await door().catch(failed));
	put("worker", await worker().catch(failed));
	put("when", new Date().toLocaleString() + ". " + navigator.userAgent);
	button.disabled = false;
}
document.getElementById("again").addEventListener("click", look);
look();
`;

export const checkPage = (): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Check</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Check</h1>
<p class="look"><b>Look at the address at the top.</b> If it says Not Secure, this device does not trust the computer yet. If it does not say so, scan the other code on the computer.</p>
<p id="gap">If it says Not Secure: one of two things is missing. The certificate was not installed, or the last switch before Check is off.</p>
<p><a class="plain" href="/trust">Back to the Steps</a></p>
<h2>What this browser tells</h2>
<p>This part is a trial, and no answer yet. A picture of it, once before the last switch and once after, helps to make one of it.</p>
<dl>
<dt>1. At the door</dt><dd id="door">Looking\u2026</dd>
<dt>2. A service worker</dt><dd id="worker">Looking\u2026</dd>
<dt>When and what</dt><dd id="when"></dd>
</dl>
<button id="again" type="button">Look Again</button>
</main>
<script src="/trust/check.js"></script>
</body>
</html>
`;
