/**
 * The depth of field's gate in a real browser: `npx tsx scripts/dofgate.mjs`.
 *
 * canary.281 passed every test and drew no moving frame in any browser: its
 * frames were refused by the GPU for a canvas that had not been made
 * readable, which Dawn's stand-in canvas could not show. This draws the
 * built editor itself, in headless Edge, and fails where a browser does.
 *
 * It builds the site (the editor with no daemon: nothing of the user's is
 * read or written, the project lives in a throwaway browser profile), serves
 * it on a free port of 127.0.0.1, opens M103's place with its
 * DepthOfFieldEffect turned on, and for each case (the test switches all off,
 * then each of dofDepthTest, dofSlightTest and dofOverTest on) moves the
 * camera for three seconds and rests one. A case fails on a page exception,
 * a console error, a GPU error (the view's own list, where a test's guard
 * also says it has turned the test off), a frame count that does not rise
 * while moving, a picture that does not change while moving, or a test that
 * did not draw the way its switch asks.
 *
 * Options: `--dist <folder>` a site already built (skips the build),
 * `--edge <msedge.exe>`, `--scale <n>` the device scale (2: a canvas about
 * as tall as an iPad Pro's), `--antialiasing <setting>` (off: with any
 * other, dofOverTest draws with a composite, as it is meant to), `--keep`
 * leaves the temporary folder.
 * Exit code 0 only when every case passes.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { writeProperties } from "../src/core/rbx/edit.ts";
import { readRbx } from "../src/core/rbx/index.ts";
import {
	DOF_HALF,
	DOF_QUARTERED,
	dofBlock,
} from "../src/extensions/placeEditor/app/viewport/view.ts";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const option = (name) => {
	const at = args.indexOf(name);
	return at >= 0 ? args[at + 1] : undefined;
};
const KEEP = args.includes("--keep");
const SCALE = Number(option("--scale") ?? 2);
/** Off, as on the tablet that stalled: under antialiasing no frame is drawn without a composite. */
const ANTIALIASING = option("--antialiasing") ?? "off";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TESTS = ["dofDepthTest", "dofSlightTest", "dofOverTest"];
/**
 * The cases, in the order to try the switches: dofOverTest makes the canvas
 * readable, and the last has all three on, as canary.281 drew every frame.
 */
const CASES = [
	{ name: "all off", on: [] },
	{ name: "dofDepthTest", on: ["dofDepthTest"] },
	{ name: "dofSlightTest", on: ["dofSlightTest"] },
	{ name: "dofOverTest", on: ["dofOverTest"] },
	{ name: "all three", on: TESTS },
];

function edgePath() {
	const given = option("--edge");
	const found = [
		given,
		process.env.EDGE_PATH,
		"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
		"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
		"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
		"/usr/bin/microsoft-edge",
	].find((p) => p && existsSync(p));
	if (!found) throw new Error("Microsoft Edge was not found: give --edge <path>.");
	return found;
}

/** M103's place with its DepthOfFieldEffect on: FarIntensity 0.1, as slight as the blur that stalled. */
function placeWithDepthOfField(into) {
	const bytes = new Uint8Array(readFileSync(join(ROOT, "examples", "m103", "place.rbxl")));
	const doc = readRbx(bytes);
	const lighting = doc.roots.find((r) => r.className === "Lighting");
	const effect = lighting?.children.find((c) => c.className === "DepthOfFieldEffect");
	if (!effect) throw new Error("M103's Lighting has no DepthOfFieldEffect to turn on.");
	const made = writeProperties(bytes, doc, [
		{ inst: effect, stored: "Enabled", value: true },
		{ inst: effect, stored: "FarIntensity", value: 0.1 },
		{ inst: effect, stored: "NearIntensity", value: 0.75 },
		{ inst: effect, stored: "FocusDistance", value: 0.05 },
		{ inst: effect, stored: "InFocusRadius", value: 30 },
	]);
	const read = readLighting(readRbx(made)).post.depthOfField;
	if (!read || Math.abs(read.far - 0.1) > 1e-6)
		throw new Error("The place made has no depth of field as asked.");
	const file = join(into, "place.rbxl");
	writeFileSync(file, made);
	return file;
}

/** The site built into `out`: the editor as a stranger loads it. */
function buildSite(out) {
	const built = spawnSync(
		process.execPath,
		[
			join(ROOT, "node_modules", "vite", "bin", "vite.js"),
			"build",
			"--config",
			"vite.web.config.ts",
			"--outDir",
			out,
			"--emptyOutDir",
			"--logLevel",
			"warn",
		],
		{ cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] },
	);
	if (built.status !== 0) throw new Error("The site did not build.");
}

const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json",
	".svg": "image/svg+xml",
	".png": "image/png",
	".webp": "image/webp",
	".woff2": "font/woff2",
	".wasm": "application/wasm",
	".txt": "text/plain; charset=utf-8",
};

/** `dir` served on a free port of 127.0.0.1 alone: the port, and how to stop. */
function serve(dir) {
	const base = resolve(dir);
	const server = createServer((req, res) => {
		const asked = decodeURIComponent((req.url ?? "/").split("?")[0]);
		const file = normalize(join(base, asked === "/" ? "try.html" : asked));
		if (!file.startsWith(base + sep) || !existsSync(file) || !statSync(file).isFile()) {
			res.writeHead(404).end("Not found");
			return;
		}
		res.writeHead(200, {
			"content-type": TYPES[extname(file)] ?? "application/octet-stream",
			"cache-control": "no-store",
		});
		res.end(readFileSync(file));
	});
	return new Promise((done) => {
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port = address && typeof address === "object" ? address.port : 0;
			done({ port, stop: () => new Promise((r) => server.close(r)) });
		});
	});
}

/** Headless Edge on a profile of its own, its debugging port bound to 127.0.0.1: one page's session. */
async function browser(edge, profile) {
	const child = spawn(
		edge,
		[
			"--headless=new",
			"--no-first-run",
			"--no-default-browser-check",
			"--disable-sync",
			"--disable-extensions",
			"--disable-background-networking",
			"--disable-component-update",
			`--user-data-dir=${profile}`,
			"--enable-unsafe-webgpu",
			"--remote-debugging-address=127.0.0.1",
			"--remote-debugging-port=0",
			"--window-size=1600,1000",
			`--force-device-scale-factor=${SCALE}`,
			"about:blank",
		],
		{ stdio: "ignore" },
	);
	// The port Edge chose is the first line of DevToolsActivePort in its profile.
	let port = 0;
	for (let i = 0; i < 100 && !port; i++) {
		await sleep(100);
		try {
			port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]);
		} catch {
			// Not written yet.
		}
	}
	if (!port) {
		child.kill();
		throw new Error("Edge did not open its debugging port.");
	}
	let target;
	for (let i = 0; i < 50 && !target; i++) {
		try {
			const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
			target = list.find((t) => t.type === "page");
		} catch {
			await sleep(100);
		}
	}
	if (!target) {
		child.kill();
		throw new Error("Edge has no page to drive.");
	}
	const ws = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((ok, no) => {
		ws.onopen = ok;
		ws.onerror = () => no(new Error("The page's debugger did not connect."));
	});
	let id = 0;
	const waiting = new Map();
	const heard = [];
	ws.onmessage = (m) => {
		const msg = JSON.parse(m.data);
		// An answer is only taken for an id this script sent: a whole number it
		// put in `waiting`, whose entry is a function it made. Anything else the
		// socket says is an event, kept to read, never called.
		if (Number.isInteger(msg.id) && waiting.has(msg.id)) {
			const answer = waiting.get(msg.id);
			waiting.delete(msg.id);
			if (typeof answer === "function") answer(msg);
		} else if (msg.id === undefined) heard.push(msg);
	};
	const send = (method, params = {}) =>
		new Promise((done, failed) => {
			waiting.set(++id, (msg) =>
				msg.error ? failed(new Error(`${method}: ${msg.error.message}`)) : done(msg.result),
			);
			ws.send(JSON.stringify({ id, method, params }));
		});
	/** An expression's value in the page; a throw there is thrown here. */
	const evaluate = async (expression) => {
		const r = await send("Runtime.evaluate", {
			expression,
			returnByValue: true,
			awaitPromise: true,
		});
		if (r.exceptionDetails)
			throw new Error(
				`In the page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`,
			);
		return r.result.value;
	};
	return {
		send,
		evaluate,
		heard,
		close: async () => {
			try {
				await send("Browser.close");
			} catch {
				// Already gone.
			}
			ws.close();
			child.kill();
		},
	};
}

/** Waits until `expression` is truthy in the page, and gives its value. */
async function until(page, expression, what, ms = 60_000) {
	const from = Date.now();
	for (;;) {
		const value = await page.evaluate(expression).catch(() => null);
		if (value) return value;
		if (Date.now() - from > ms) throw new Error(`Timed out waiting for ${what}.`);
		await sleep(150);
	}
}

/** The page's own code for the gate: the viewport's controller, found through React, and what is read of it. */
const IN_PAGE = `(() => {
	const gate = (window.__dofGate ??= {});
	gate.controller = () => {
		const el = document.querySelector(".viewport");
		if (!el) return null;
		let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
		while (f && !f.memoizedProps?.controller) f = f.return;
		return f?.memoizedProps.controller ?? null;
	};
	gate.click = (selector, text) => {
		const found = [...document.querySelectorAll(selector)].find(
			(e) => !text || e.textContent.trim() === text,
		);
		if (!found) return false;
		found.click();
		return true;
	};
	gate.facts = () => {
		const c = gate.controller();
		const view = c?.view;
		if (!view) return null;
		const r = view.redraws?.() ?? {};
		const features = c.renderSettings().features;
		let usage = -1;
		try {
			usage = view.context.getCurrentTexture().usage;
		} catch {}
		return {
			backend: c.getState().backend,
			fellBack: !!c.getState().fellBack,
			size: [view.width, view.height],
			errors: c.gpuErrorsNow?.() ?? view.gpuErrors?.() ?? null,
			frames: c.frames?.length ?? -1,
			dof: r.depthOfField ?? 0,
			gathered: r.depthOfFieldGathered ?? 0,
			held: r.placesHeld ?? 0,
			readable: (usage & 4) !== 0,
			canvasRead: view.canvasRead,
			seen: view.dofTestSeen,
			off: view.dofTestOff,
			on: ${JSON.stringify(TESTS)}.filter((k) => features[k]),
			depthOfField: !!features.depthOfField,
			post: view.lighting?.post?.depthOfField ?? null,
			readout: document.querySelector(".vp-fps")?.textContent ?? "",
		};
	};
	gate.set = (on) => {
		const c = gate.controller();
		const now = c.renderSettings();
		const features = { ...now.features };
		for (const k of ${JSON.stringify(TESTS)}) features[k] = on.includes(k);
		c.setRender({ ...now, features });
	};
	// Frames counted where the view draws them, whatever the readout keeps.
	gate.count = () => {
		const view = gate.controller()?.view;
		if (!view || view.__dofGateCounted) return !!view;
		view.__dofGateCounted = true;
		gate.drawn = 0;
		gate.moving = 0;
		const draw = view.draw.bind(view);
		view.draw = (camera, still) => {
			gate.drawn++;
			if (!still) gate.moving++;
			return draw(camera, still);
		};
		return true;
	};
	return true;
})()`;

/** The canvas as the page shows it, a PNG's bytes in base64: what was presented, not what was asked. */
async function shot(page, clip) {
	const { data } = await page.send("Page.captureScreenshot", {
		format: "png",
		clip: { ...clip, scale: 1 },
	});
	return data;
}

async function run() {
	const edge = edgePath();
	const work = mkdtempSync(join(tmpdir(), "roswaal-dofgate-"));
	let site;
	let page;
	const results = [];
	try {
		const place = placeWithDepthOfField(work);
		let dist = option("--dist");
		if (!dist) {
			dist = join(work, "site");
			console.log("Building the site…");
			buildSite(dist);
		}
		if (!existsSync(join(dist, "try.html"))) throw new Error(`No try.html in ${dist}.`);
		site = await serve(dist);
		const origin = `http://127.0.0.1:${site.port}`;
		console.log(`Serving ${dist} at ${origin}`);
		page = await browser(edge, join(work, "profile"));
		await page.send("Page.enable");
		await page.send("Runtime.enable");
		await page.send("Log.enable");
		await page.send("DOM.enable");
		// The settings a fresh profile would not have: WebGPU asked for, a fixed
		// level (Automatic's steps would reset the switches), the Rendering
		// panel left shut.
		await page.send("Page.addScriptToEvaluateOnNewDocument", {
			source: `try {
				localStorage.setItem("roswaal.ext.placeEditor", JSON.stringify({ on: true, values: { renderer: "webgpu", quality: "21", antialiasing: ${JSON.stringify(ANTIALIASING)} } }));
			} catch {}`,
		});
		await page.send("Page.navigate", { url: `${origin}/try.html#picker` });
		await until(
			page,
			`document.readyState === "complete" && !!document.querySelector("#root, body *")`,
			"the page",
		);
		await page.evaluate(IN_PAGE);
		// The legal notice, on a first visit.
		await until(
			page,
			`window.__dofGate.click('div[role=dialog] button', "I understand") || !!document.querySelector('input[type=file][accept^=".rbxl"]')`,
			"the editor's start",
		);
		await until(
			page,
			`!!document.querySelector('input[type=file][accept^=".rbxl"]')`,
			"Open place…",
		);
		const { root } = await page.send("DOM.getDocument", { depth: 0 });
		const { nodeId } = await page.send("DOM.querySelector", {
			nodeId: root.nodeId,
			selector: 'input[type=file][accept^=".rbxl"]',
		});
		await page.send("DOM.setFileInputFiles", { nodeId, files: [place] });
		await until(
			page,
			`window.__dofGate.click('.dialog-actions button.tb.primary', "Open it")`,
			"the Open it dialog",
		);
		await until(
			page,
			`!document.querySelector('.dialog-backdrop') && window.__dofGate.click('button.tree-open[title="Open place.rbxl"]')`,
			"the place's row",
		);
		await until(
			page,
			`!!document.querySelector("canvas.vp-canvas") && !!window.__dofGate.controller()?.view`,
			"the viewport",
		);
		await until(
			page,
			`(() => { const t = document.querySelector(".vp-fps")?.textContent ?? ""; return t && !t.startsWith("Starting"); })()`,
			"the renderer's start",
			180_000,
		);
		await page.evaluate(`window.__dofGate.count()`);
		const start = await page.evaluate(`window.__dofGate.facts()`);
		if (start.backend !== "WebGPU" || start.fellBack)
			throw new Error(`The view is not on WebGPU here (${start.readout}): nothing to gate.`);
		if (!start.post || !start.depthOfField)
			throw new Error("The place opened draws no depth of field.");
		// Which picture a blur this slight takes at this size, with its test switch on.
		const how = dofBlock(
			/** @type {any} */ ({ depthOfField: start.post }),
			0.5,
			5000,
			start.size[0],
			start.size[1],
			true,
		)[10];
		const slightAs =
			how === DOF_QUARTERED ? "quarter-size" : how === DOF_HALF ? "half-size" : "gathered";
		console.log(
			`Open: ${start.readout}, frame ${start.size.join(" x ")}, antialiasing ${ANTIALIASING}, ` +
				`DepthOfFieldEffect FarIntensity ${start.post.far.toFixed(2)} (${slightAs} with dofSlightTest)`,
		);
		const pose = await page.evaluate(`window.__dofGate.controller().cameraPose()`);
		// Where the canvas is, clear of nothing: the right-hand part of it.
		const box = await page.evaluate(`(() => {
			const r = document.querySelector("canvas.vp-canvas").getBoundingClientRect();
			return { x: r.left, y: r.top, width: r.width, height: r.height };
		})()`);
		const at = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.5 };
		const clip = {
			x: box.x + box.width * 0.25,
			y: box.y + box.height * 0.25,
			width: box.width * 0.5,
			height: box.height * 0.5,
		};
		const key = (type, code) =>
			page.send("Input.dispatchKeyEvent", {
				type,
				code,
				key: code.slice(3).toLowerCase(),
				windowsVirtualKeyCode: code.charCodeAt(3),
			});

		for (const test of CASES) {
			const from = page.heard.length;
			const problems = [];
			// Each case from where the place opened: a set-up step, not the test's own input.
			await page.evaluate(
				`(document.activeElement?.blur?.(), window.__dofGate.controller().goToPose(${JSON.stringify(pose)}), window.__dofGate.set(${JSON.stringify(test.on)}))`,
			);
			// The switch's own pipelines, built at its first use.
			await sleep(1500);
			const before = await page.evaluate(
				`({ ...window.__dofGate.facts(), drawn: window.__dofGate.drawn, moving: window.__dofGate.moving })`,
			);
			// Three seconds moving: the look turned by a right-drag, flying forward and back.
			const shots = [];
			await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at, buttons: 0 });
			await page.send("Input.dispatchMouseEvent", {
				type: "mousePressed",
				...at,
				button: "right",
				buttons: 2,
				clickCount: 1,
			});
			const began = Date.now();
			let step = 0;
			let flying = "";
			while (Date.now() - began < 3000) {
				step++;
				const want = Math.floor((Date.now() - began) / 375) % 2 === 0 ? "KeyW" : "KeyS";
				if (want !== flying) {
					if (flying) await key("keyUp", flying);
					await key("keyDown", want);
					flying = want;
				}
				await page.send("Input.dispatchMouseEvent", {
					type: "mouseMoved",
					x: at.x + Math.sin(step / 9) * 120,
					y: at.y + Math.cos(step / 13) * 30,
					button: "right",
					buttons: 2,
				});
				if (step % 12 === 0) shots.push(await shot(page, clip));
				await sleep(16);
			}
			const movingEnd = await page.evaluate(
				`({ ...window.__dofGate.facts(), drawn: window.__dofGate.drawn, moving: window.__dofGate.moving })`,
			);
			if (flying) await key("keyUp", flying);
			await page.send("Input.dispatchMouseEvent", {
				type: "mouseReleased",
				...at,
				button: "right",
				buttons: 0,
				clickCount: 1,
			});
			// One second at rest: its own frames, and the last picture.
			await sleep(1000);
			const rested = await shot(page, clip);
			await sleep(300);
			const settled = await shot(page, clip);
			const after = await page.evaluate(
				`({ ...window.__dofGate.facts(), drawn: window.__dofGate.drawn, moving: window.__dofGate.moving })`,
			);

			const movingFrames = movingEnd.moving - before.moving;
			const passes = movingEnd.dof - before.dof;
			const gathered = movingEnd.gathered - before.gathered;
			const pictures = new Set(shots).size;
			// What the page said: exceptions, and errors in the console (the GPU's uncaptured errors among them).
			for (const msg of page.heard.slice(from)) {
				if (msg.method === "Runtime.exceptionThrown") {
					const d = msg.params.exceptionDetails;
					problems.push(`page exception: ${d.exception?.description ?? d.text}`);
				} else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
					problems.push(`console error: ${msg.params.entry.text}`);
				} else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
					problems.push(
						`console.error: ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`,
					);
				} else if (
					msg.method === "Log.entryAdded" &&
					/WebGPU|GPUDevice|uncaptured/i.test(msg.params.entry.text) &&
					msg.params.entry.level === "warning"
				) {
					problems.push(`GPU warning: ${msg.params.entry.text}`);
				}
			}
			for (const e of after.errors ?? []) problems.push(`GPU error: ${e}`);
			if (after.errors === null) problems.push("the view's GPU errors could not be read");
			if (after.backend !== "WebGPU") problems.push(`the view fell to ${after.backend}`);
			if (after.off?.slight || after.off?.over)
				problems.push(`a test was turned off for the session: ${JSON.stringify(after.off)}`);
			if (JSON.stringify(after.on) !== JSON.stringify(test.on))
				problems.push(`the switches on are ${JSON.stringify(after.on)}`);
			if (movingFrames < 30) problems.push(`only ${movingFrames} moving frames drawn in 3 s`);
			if (passes < 30) problems.push(`only ${passes} depth of field passes in 3 s`);
			if (pictures < Math.max(3, shots.length - 2))
				problems.push(
					`the picture changed in only ${pictures} of ${shots.length} captures while moving`,
				);
			if (rested !== settled) {
				// At rest the picture holds still unless something in the place animates: said, not failed.
			}
			if (shots.at(-1) === rested && shots.length > 0)
				problems.push(
					"the picture at rest is the last moving one: the rest frame may not have presented",
				);
			// Each switch drew its own way.
			const over = test.on.includes("dofOverTest");
			const slight = test.on.includes("dofSlightTest");
			if (movingEnd.readable !== over || !!movingEnd.canvasRead !== over)
				problems.push(
					`the canvas ${movingEnd.readable ? "can" : "cannot"} be read (the view says ${movingEnd.canvasRead})`,
				);
			const overDrew = ((movingEnd.seen ?? 0) & 2) !== 0;
			if (over && ANTIALIASING === "off" && !overDrew)
				problems.push("no frame was drawn without a composite");
			if (!over && overDrew) problems.push("a frame was drawn without a composite, its switch off");
			if (slight && gathered > 2) problems.push(`${gathered} of ${passes} blurs were gathered`);
			if (!slight && gathered < passes)
				problems.push(`only ${gathered} of ${passes} blurs were gathered`);
			// Each problem once, however many frames said it, on a line of its own.
			const said = new Map();
			for (const p of problems) {
				const line = p.replace(/\s+/g, " ").slice(0, 300);
				said.set(line, (said.get(line) ?? 0) + 1);
			}
			problems.length = 0;
			for (const [line, times] of said)
				problems.push(times > 1 ? `${line} (${times} times)` : line);
			results.push({ name: test.name, ok: problems.length === 0, problems });
			console.log(
				`${problems.length === 0 ? "PASS" : "FAIL"}  ${test.name}: ${movingFrames} moving frames in 3 s, ` +
					`${passes} depth of field passes (${gathered} gathered), ${pictures}/${shots.length} captures differ, ` +
					`canvas ${movingEnd.readable ? "readable" : "not readable"}, ${after.errors?.length ?? "?"} GPU errors, ` +
					`readout at rest "${after.readout}"`,
			);
			for (const p of problems) console.log(`      ${p}`);
		}
		// The switches off again: the canvas as it was.
		await page.evaluate(`window.__dofGate.set([])`);
		await sleep(800);
		const last = await page.evaluate(`window.__dofGate.facts()`);
		const back = !last.readable && !last.canvasRead && (last.errors?.length ?? 1) === 0;
		results.push({ name: "off again", ok: back, problems: back ? [] : [JSON.stringify(last)] });
		console.log(
			`${back ? "PASS" : "FAIL"}  off again: canvas ${last.readable ? "readable" : "not readable"}, ${last.errors?.length ?? "?"} GPU errors`,
		);
	} finally {
		await page?.close();
		await site?.stop();
		if (!KEEP) {
			// Edge may still be letting go of its profile.
			for (let i = 0; i < 10; i++) {
				try {
					rmSync(work, { recursive: true, force: true });
					break;
				} catch {
					await sleep(300);
				}
			}
		} else console.log(`Kept ${work}`);
	}
	const failed = results.filter((r) => !r.ok);
	console.log(
		failed.length === 0
			? "The gate passed."
			: `The gate FAILED: ${failed.map((r) => r.name).join(", ")}.`,
	);
	return failed.length === 0 ? 0 : 1;
}

run().then(
	(code) => process.exit(code),
	(err) => {
		console.error(`The gate could not run: ${err?.stack ?? err}`);
		process.exit(2);
	},
);
