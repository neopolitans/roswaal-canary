/**
 * Draws the pictures a link to the site unfurls with, into `site/`:
 *
 *     site/social-aemoria.png          the preview for roswaal.app, 1200 by 630
 *     site/social-aemoria-canary.png   the same, for the canary
 *
 * Aemoria whole on the open sea, the mark, the name, the author's line and,
 * in the author's own hand, "and it's yours!". The words stand left of the
 * picture's middle square (x under 285), so that a chat which cuts a preview
 * to a square shows her alone and whole. The canary's has a gold bar along
 * the bottom with a tab at its lower left: a chat lays its play or link mark
 * over the lower right.
 *
 * Run by hand (`npx tsx scripts/build-social-aemoria.mjs`) and the results
 * committed, as with `build-social.mjs`: a preview picture is kept for weeks
 * by whatever fetched it, which is also why these have names of their own
 * and the older `social-card*.png` stay in `site/`, still served.
 *
 * What it needs:
 *
 * - `scripts/social/aemoria-on-the-sea.jpg`, 2400 by 1260: her picture, drawn
 *   by the front page's own drawing from her final figure. It was made once,
 *   outside this repository, and is kept here as it is. She is by MayLizbeth
 *   and Claude, CC BY 4.0, here as everywhere.
 * - `site/front/yours.json`: the author's strokes.
 * - Microsoft Edge or Chrome, run headless: `ROSWAAL_SOCIAL_BROWSER` names
 *   another than Edge's usual place on Windows.
 * - The fonts the front page falls back to on Windows 11 (Segoe UI Variable
 *   Display). With others the words come out a little differently: compare
 *   with the committed pictures before committing new ones.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { logoMarkup } from "../src/app/logo.tsx";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CARD = { width: 1200, height: 630 };
const GOLD = "#f2c14e";
const DEEP = "#06182e";
const picture = pathToFileURL(join(root, "scripts", "social", "aemoria-on-the-sea.jpg")).href;
const note = readFileSync(join(root, "site", "front", "yours.json"), "utf8");

/** The card's page. The handwriting is drawn from the strokes: a soft dark behind, a little pale light, the line. */
function cardHtml({ canary = false } = {}) {
	const hand = 224;
	return `<!doctype html><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}html,body{width:${CARD.width}px;height:${CARD.height}px;overflow:hidden;background:${DEEP}}
.card{position:relative;width:${CARD.width}px;height:${CARD.height}px;overflow:hidden;font-family:"Zen Kaku Gothic New","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;color:#fff}
.card>img{position:absolute;inset:0;width:100%;height:100%}
.shade{position:absolute;inset:0;background:linear-gradient(to right,#06182ec4 0%,#06182e8c 18%,#06182e00 33%)}
.words{position:absolute;left:52px;top:176px}
.mark svg{display:block;height:46px;width:auto;color:#fff;filter:drop-shadow(0 2px 10px #06182e99)}
h1{margin-top:9.28px;font-size:58px;line-height:1;font-weight:800;letter-spacing:-.02em;text-shadow:0 2px 16px #06182e99}
p{margin-top:11.6px;font-size:20.5px;line-height:1.3;font-weight:500;color:#e9f3f7;text-shadow:0 1px 8px #06182ecc;white-space:nowrap}
canvas{display:block;margin:11.6px 0 0 -12px}
.bar{position:absolute;left:0;right:0;bottom:0;height:12px;background:${GOLD}}
.tab{position:absolute;left:48px;bottom:11px;height:46px;padding:0 22px;display:flex;align-items:center;background:${GOLD};color:${DEEP};border-radius:12px 12px 0 0;font-size:26px;font-weight:800;letter-spacing:.14em}
</style><div class="card"><img src="${picture}"><div class="shade"></div>
<div class="words"><div class="mark">${logoMarkup(100)}</div><h1>Roswaal</h1><p>The flow of creation,<br>in your palms.</p><canvas id="hand" width="${hand + 24}" height="${Math.round(hand * 0.248) + 20}"></canvas></div>
${canary ? `<div class="bar"></div><div class="tab">CANARY</div>` : ""}</div>
<script>const N=${note},k=${hand}/N.w,g=document.getElementById('hand').getContext('2d');
const lay=(col,extra,blur,alpha)=>{g.save();g.filter=blur?'blur('+blur+'px)':'none';g.globalAlpha=alpha;g.strokeStyle=g.fillStyle=col;g.lineCap=g.lineJoin='round';for(const s of N.strokes){if(s.length===3){g.beginPath();g.arc(12+s[0]*k,10+s[1]*k,(Math.max(1.8,s[2]*k)+extra)/2,0,7);g.fill();continue}for(let i=3;i<s.length;i+=3){g.beginPath();g.lineWidth=Math.max(1.8,(s[i-1]+s[i+2])/2*k)+extra;g.moveTo(12+s[i-3]*k,10+s[i-2]*k);g.lineTo(12+s[i]*k,10+s[i+1]*k);g.stroke()}}g.restore()};
lay('rgb(4,20,40)',4,4,.55);lay('rgb(120,205,235)',1.5,3,.28);lay('#fbfeff',0,0,1);document.title='drawn'</script>`;
}

// A headless browser, driven over its own debugging port: nothing to install.
const BROWSER =
	process.env.ROSWAAL_SOCIAL_BROWSER ??
	"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const work = mkdtempSync(join(tmpdir(), "roswaal-social-"));
const port = 17600 + Math.floor(Math.random() * 300);
const browser = spawn(
	BROWSER,
	[
		"--headless=new",
		"--disable-extensions",
		"--no-first-run",
		`--remote-debugging-port=${port}`,
		"--remote-debugging-address=127.0.0.1",
		`--user-data-dir=${join(work, "profile")}`,
		"about:blank",
	],
	{ stdio: "ignore" },
);
try {
	let target;
	for (let i = 0; i < 60 && !target; i++) {
		await wait(250);
		try {
			const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
			target = list.find((entry) => entry.type === "page");
		} catch {}
	}
	if (!target) throw new Error(`build-social-aemoria could not start ${BROWSER}`);
	const socket = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((open) => {
		socket.onopen = open;
	});
	let id = 0;
	const waiting = new Map();
	socket.onmessage = (message) => {
		const data = JSON.parse(message.data);
		if (data.id) {
			waiting.get(data.id)?.(data);
			waiting.delete(data.id);
		}
	};
	const send = (method, params = {}) =>
		new Promise((done) => {
			const mine = ++id;
			waiting.set(mine, done);
			socket.send(JSON.stringify({ id: mine, method, params }));
		});
	await send("Page.enable");
	await send("Emulation.setDeviceMetricsOverride", {
		...CARD,
		deviceScaleFactor: 1,
		mobile: false,
	});
	for (const { canary, file } of [
		{ canary: false, file: "social-aemoria.png" },
		{ canary: true, file: "social-aemoria-canary.png" },
	]) {
		const draft = join(work, "card.html");
		writeFileSync(draft, cardHtml({ canary }), "utf8");
		await send("Page.navigate", { url: pathToFileURL(draft).href });
		for (let i = 0; i < 40; i++) {
			await wait(150);
			const title = await send("Runtime.evaluate", { expression: "document.title" });
			if (title.result?.result?.value === "drawn") break;
		}
		await wait(600);
		const shot = await send("Page.captureScreenshot", { format: "png" });
		writeFileSync(join(root, "site", file), Buffer.from(shot.result.data, "base64"));
	}
	socket.close();
} finally {
	browser.kill();
	await wait(400);
	try {
		rmSync(work, { recursive: true, force: true });
	} catch {}
}

console.log("social: site/social-aemoria.png, site/social-aemoria-canary.png");
