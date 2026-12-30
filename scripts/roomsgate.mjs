/**
 * Nothing lies on anything: `npm run gate:rooms`.
 *
 * Opens the editor in headless Edge and measures where each bar, box, panel,
 * card and readout of the 3D view stands, in Sculpt, Sketch and Build, in each
 * room (Desk, Scene, Table), with each panel open, for each hand, at the sizes
 * of a pen display, a large tablet, a small laptop and two tablets with fingers. It fails where two of
 * them lie on each other or one is out of the window: no test without a
 * browser can say so, as only a browser lays them out.
 *
 * Nothing of the user's is read or written: the project lives in a throwaway
 * browser profile, and the place is an example.
 *
 * Options: `--room desk`, `--size 1280x720` (`-touch` after it for fingers), `--hand left`, `--edge <msedge.exe>`,
 * `--pictures <folder>` for one of each state. Exit code 0 only when all is clear.
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const option = (name) => {
	const at = args.indexOf(name);
	return at >= 0 ? args[at + 1] : undefined;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PLACE = join(ROOT, "examples/cliffside-haven/place.rbxl");
const PICTURES = option("--pictures");
const only = (name, all) => (option(name) ? [option(name)] : all);
const ROOMS = only("--room", ["desk", "scene", "table"]);
const HANDS = only("--hand", ["right", "left"]);
/** What a browser's own bars leave of 1920 x 1080, two smaller, and two tablets that are touched. */
const SIZES = only("--size", [
	"1920x955",
	"1366x1024",
	"1280x720",
	"1194x834-touch",
	"1024x768-touch",
]);

/** All that stands over the scene. What is said at the hand goes by itself, and a menu is meant to be over. */
const STANDS = [
	".vp-col .vp-box, .vp-near, .vp-shelf, .vp-view-box, .vp-view-card, .vp-gizmo",
	".mode-panel, .cp:not(.cp--inline), .vp-flat > .vp-chip, .vp-flat > .vp-options-pop",
	".vp-row > *, .vp-bar, .vp-rail, .vp-stick, .dock .card, .show-keys",
	".floating-tools > .tool-group, .floating-tools .view-modes, .draft-tray",
].join(", ");

/** In the page: what lies on what. */
const measure = (stands) => {
	const seen = [...document.querySelectorAll(stands)].filter((el) => {
		const { visibility, opacity } = getComputedStyle(el);
		return el.offsetWidth > 0 && el.offsetHeight > 4 && visibility !== "hidden" && opacity !== "0";
	});
	const boxes = seen.map((el) => ({ el, at: el.getBoundingClientRect() }));
	const named = ({ el, at }) =>
		`.${[...el.classList].slice(0, 3).join(".")} (${[at.left, at.top, at.right, at.bottom].map(Math.round)})`;
	const bad = [];
	boxes.forEach((a, i) => {
		const { left, top, right, bottom } = a.at;
		if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1)
			bad.push(`${named(a)} is out of the window`);
		for (const b of boxes.slice(i + 1)) {
			if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
			const wide = Math.min(right, b.at.right) - Math.max(left, b.at.left);
			const tall = Math.min(bottom, b.at.bottom) - Math.max(top, b.at.top);
			if (wide > 1 && tall > 1) bad.push(`${named(a)} lies on ${named(b)}`);
		}
	});
	return { bad, count: boxes.length };
};

function edgePath() {
	const paths = [
		option("--edge"),
		"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
		"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
		"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
	];
	const found = paths.find((path) => path && existsSync(path));
	if (!found) throw new Error("No Edge here: give its path with --edge.");
	return found;
}

/** A page of its own browser, with only what is asked of it here. */
async function openPage(url, { width, height, touch, before }) {
	const profile = mkdtempSync(join(tmpdir(), "roomsgate-"));
	const port = 21000 + Math.floor(Math.random() * 8000);
	const edge = spawn(
		edgePath(),
		[
			...["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`],
			...["--no-first-run", "--disable-extensions", "--disable-sync", "--enable-unsafe-webgpu"],
			...[`--window-size=${width},${height}`, "about:blank"],
		],
		{ stdio: "ignore" },
	);
	let page;
	for (let i = 0; i < 80 && !page; i++) {
		await wait(250);
		page = await fetch(`http://127.0.0.1:${port}/json`)
			.then((answer) => answer.json())
			.then((all) => all.find(({ type }) => type === "page"))
			.catch(() => undefined);
	}
	if (!page) {
		edge.kill();
		throw new Error("The browser did not start.");
	}
	const socket = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r) => socket.addEventListener("open", r));
	let last = 0;
	const calls = new Map();
	const errors = [];
	socket.addEventListener("message", ({ data }) => {
		const said = JSON.parse(data);
		if (said.id) {
			const [done, fail] = calls.get(said.id);
			calls.delete(said.id);
			if (said.error) fail(new Error(said.error.message));
			else done(said.result);
		} else if (said.method === "Runtime.exceptionThrown") {
			const { exception, text } = said.params.exceptionDetails;
			errors.push(exception?.description ?? text);
		}
	});
	const send = (method, params = {}) =>
		new Promise((done, fail) => {
			calls.set(++last, [done, fail]);
			socket.send(JSON.stringify({ id: last, method, params }));
		});
	for (const domain of ["Runtime", "Page", "DOM"]) await send(`${domain}.enable`);
	const metrics = { width, height, deviceScaleFactor: 1, mobile: touch };
	await send("Emulation.setDeviceMetricsOverride", metrics);
	if (touch) {
		await send("Emulation.setTouchEmulationEnabled", { enabled: true });
		const coarse = [
			{ name: "hover", value: "none" },
			{ name: "pointer", value: "coarse" },
		];
		await send("Emulation.setEmulatedMedia", { features: coarse });
	}
	await send("Page.addScriptToEvaluateOnNewDocument", { source: before });
	await send("Page.navigate", { url });
	const ask = async (expression) => {
		const { result, exceptionDetails } = await send("Runtime.evaluate", {
			...{ expression, awaitPromise: true, returnByValue: true },
		});
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? "It threw.");
		return result.value;
	};
	return {
		...{ send, ask, errors },
		async until(expression, ms = 60_000) {
			const end = Date.now() + ms;
			while (Date.now() < end) {
				if (await ask(expression).catch(() => false)) return;
				await wait(100);
			}
			throw new Error(`Never so: ${expression}`);
		},
		async picture(file) {
			const { data } = await send("Page.captureScreenshot", { format: "png" });
			writeFileSync(file, Buffer.from(data, "base64"));
		},
		async close() {
			await send("Browser.close").catch(() => undefined);
			edge.kill();
			await wait(400);
			try {
				rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
			} catch {
				// The browser holds a file yet: the system clears its own temporary folder.
			}
		},
	};
}

/** One window: every state of a room, measured. Answers how many were clear, and what was not. */
async function look(url, room, size, hand) {
	const touch = size.endsWith("-touch");
	const [width, height] = size.replace("-touch", "").split("x").map(Number);
	const kept = {
		"roswaal.shapes.room": room,
		"roswaal.shapes.drawingHand": hand,
		// What is said of the camera takes room as well.
		"roswaal.view.readout": "on",
		"roswaal.preferences": JSON.stringify({ showKeys: "always", lessMotion: true }),
	};
	const before = `if (!localStorage.getItem("roswaal.shapes.room")) for (const [k, v] of Object.entries(${JSON.stringify(kept)})) localStorage.setItem(k, v)`;
	const page = await openPage(url, { width, height, touch, before });
	const wrong = [];
	let clear = 0;
	const button = (name) =>
		`[...document.querySelectorAll("button, [role=tab]")].filter((b) => (b.textContent.trim() === ${JSON.stringify(name)} || b.getAttribute("aria-label") === ${JSON.stringify(name)}) && b.offsetParent).at(-1)`;
	const press = async (name, ms = 900) => {
		const was = await page.ask(`(() => { const b = ${button(name)}; b?.click(); return !!b })()`);
		await wait(ms);
		return was;
	};
	const tool = async (id) => {
		const there = await page.ask(
			`(() => { const b = document.querySelector('[data-tool="${id}"]'); b?.click(); return !!b })()`,
		);
		if (there) await wait(700);
		return there;
	};
	const check = async (state) => {
		const { bad, count } = await page.ask(`(${measure})(${JSON.stringify(STANDS)})`);
		const name = `${room} ${size} ${hand}, ${state}`;
		if (count < 3) bad.push("hardly anything is there to be measured");
		if (bad.length === 0) clear++;
		for (const one of bad) wrong.push(`${name}: ${one}`);
		if (PICTURES) await page.picture(join(PICTURES, `${name.replace(/[ ,]+/g, "-")}.png`));
	};
	const mouseAt = (type, x, y, more = {}) =>
		page.send("Input.dispatchMouseEvent", { type, x, y, pointerType: "pen", ...more });
	const tap = async (x, y) => {
		await mouseAt("mousePressed", x, y, { button: "left", buttons: 1, clickCount: 1 });
		await mouseAt("mouseReleased", x, y, { button: "left", clickCount: 1 });
		await wait(900);
	};
	const line = async (y) => {
		const mouse = (type, x, more = {}) => mouseAt(type, x, height * y, more);
		const held = { button: "left", buttons: 1 };
		await mouse("mousePressed", width * 0.42, { ...held, clickCount: 1 });
		for (let i = 1; i <= 16; i++) {
			await mouse("mouseMoved", width * 0.42 + i * 12, held);
			await wait(16);
		}
		await mouse("mouseReleased", width * 0.42 + 192, { button: "left", clickCount: 1 });
		await wait(2000);
	};
	/** Into a mode, and place editing let be on where it is asked about. */
	const IDS = { Shape: "sculpt" };
	const mode = async (name) => {
		const there = `(document.documentElement.dataset.viewMode ?? "build") === "${IDS[name] ?? name.toLowerCase()}"`;
		await press(name, 1500);
		if (!(await page.ask(there)) && (await press("Enable Place Editing", 1500)))
			if (!(await page.ask(there))) await press(name, 1500);
		await page.until(there, 5000);
	};
	const each = async (mode, ids) => {
		for (const id of ids) {
			if (!(await tool(id))) continue;
			await check(`${mode} with ${id}`);
			await tool(id);
		}
	};
	try {
		const input = `input[type=file][accept^=".rbxl"]`;
		await page.until(`!!document.querySelector('${input}')`);
		const { root } = await page.send("DOM.getDocument", { depth: 1 });
		const { nodeId } = await page.send("DOM.querySelector", {
			nodeId: root.nodeId,
			selector: input,
		});
		await page.send("DOM.setFileInputFiles", { nodeId, files: [resolve(PLACE)] });
		await page.until(`document.body.innerText.includes("Open it")`);
		await press("I understand", 500);
		await press("Open it", 1000);
		await page.until(`!!document.querySelector(".vp-gizmo")`);
		await wait(4000);
		// The first card, which stands over all of it for whoever is new.
		await press("Done", 700);
		await mode("Sketch");
		await line(0.45);
		await check("Sketch");
		await each("Sketch", ["layers", "pen", "colour", "datamodel"]);
		if (await tool("on.paper")) {
			await tool("on.paper");
			await check("Sketch with papers");
			await tool("on.note");
		}
		if (await tool("draft")) {
			await check("Sketch with a drafting tool out");
			await tool("draft");
		}
		// A line picked in Edit has five tools more.
		await tool("edit");
		await tap(width * 0.42 + 96, height * 0.45);
		if (!(await page.ask(`!!document.querySelector('[data-tool="edit.move"]')`)))
			wrong.push(`${room} ${size} ${hand}: a press on the line did not pick it in Edit`);
		await check("Sketch with a line picked in Edit");
		await each("Sketch in Edit", ["layers", "pen", "colour", "datamodel"]);
		await mode("Shape");
		await line(0.55);
		await check("Shape");
		await each("Shape", ["brush", "pen", "colour", "datamodel"]);
		if (await tool("grid")) {
			await page.ask(`document.querySelector(".vp-flat > .vp-chip")?.click()`);
			await wait(500);
			await check("Shape with the grid's plane open");
			await tool("grid");
		}
		await tool("edit");
		await check("Edit");
		if (await tool("edit.numbers")) await check("Edit with its numbers");
		await mode("Build");
		await check("Build");
		for (const error of page.errors) wrong.push(`${room} ${size} ${hand}: ${error.split("\n")[0]}`);
	} catch (error) {
		wrong.push(`${room} ${size} ${hand}: ${error.message}`);
	} finally {
		await page.close();
	}
	return { clear, wrong };
}

if (PICTURES) mkdirSync(PICTURES, { recursive: true });
const server = await createServer({
	configFile: join(ROOT, "vite.web.config.ts"),
	root: ROOT,
	logLevel: "error",
	// What is measured stays as it was, whatever is saved meanwhile.
	server: { port: 0, host: "127.0.0.1", strictPort: false, hmr: false, watch: null },
});
await server.listen();
const address = server.httpServer?.address();
const port = typeof address === "object" && address ? address.port : 0;
const wrong = [];
let clear = 0;
for (const room of ROOMS)
	for (const size of SIZES)
		for (const hand of HANDS) {
			const found = await look(`http://127.0.0.1:${port}/try.html`, room, size, hand);
			clear += found.clear;
			wrong.push(...found.wrong);
			console.log(
				`${room} ${size} ${hand}: ${found.wrong.length || "none"} wrong, ${found.clear} clear`,
			);
			for (const one of found.wrong) console.log(`  ${one}`);
		}
await server.close();
console.log(wrong.length ? `${wrong.length} wrong.` : `Nothing lies on anything: ${clear} states.`);
process.exit(wrong.length > 0 || clear === 0 ? 1 : 0);
