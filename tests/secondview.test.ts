/**
 * A second view (`src/app/secondView/`): how it and an editor find each other,
 * what is told, and that it writes nothing: not to the project, the place or
 * its unsaved edits, the sketches, or the browser's store.
 */

import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Answered, Transport } from "../src/app/api.js";
import { NUMBER_WAITS } from "../src/app/secondView/cameraColours.js";
import { EditorSide, type Wire } from "../src/app/secondView/editorSide.js";
import {
	type Eye,
	GONE_AFTER,
	LOOK_EVERY,
	LOOK_SOON,
	lookHash,
	looksAt,
	OWN_WINDOWS_CHANNEL,
	SECOND_VIEW_CHANNEL,
	type SecondViewMessage,
} from "../src/app/secondView/messages.js";
import { isRead, keepsToItself, OWN_KEY, READS, readsOnly } from "../src/app/secondView/reads.js";
import { Stamps } from "../src/app/secondView/useSecondViews.js";
import { ViewSide } from "../src/app/secondView/viewSide.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { ApiSession } from "../src/server/routes.js";
import { answerLooks } from "../src/web/looked.js";
import { lookTransport } from "../src/web/lookTransport.js";
import { richPlace } from "./sceneplaces.js";

/** Windows of one browser: what one says, each other hears, a moment later and as a copy. */
function browser() {
	const wires = new Set<Wire>();
	const said: SecondViewMessage[] = [];
	const open = (): Wire => {
		const wire: Wire = {
			onmessage: null,
			postMessage: (data: SecondViewMessage) => {
				said.push(data);
				const copy = structuredClone(data);
				queueMicrotask(() => {
					for (const other of wires)
						if (other !== wire) other.onmessage?.({ data: copy } as MessageEvent);
				});
			},
			close: () => wires.delete(wire),
		};
		wires.add(wire);
		return wire;
	};
	return { open, said };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const EYE: Eye = {
	pose: { position: [1, 2, 3], rotation: [0, 90], orbit: 10 },
	fov: 1,
	aspect: 1.5,
};

describe("an editor and its second views", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it("says nothing while nobody looks", async () => {
		const { open, said } = browser();
		const editor = new EditorSide(open);
		editor.open("/city");
		editor.offer("place", () => ({ stamp: "a", model: null }));
		editor.tell("place", { stamp: "b", model: null });
		editor.close();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(said).toEqual([]);
	});

	it("finds the editor of its project, is told all there is, and then what changes", async () => {
		const { open } = browser();
		const other = new EditorSide(open);
		other.open("/house");
		const editor = new EditorSide(open);
		editor.open("/city");
		let stamp = "a";
		editor.offer("place", () => ({ stamp }));
		const view = new ViewSide("/city", open);
		const heard: unknown[] = [];
		view.on("place", (data, whole) => heard.push([data, whole]));
		view.start();
		await settle();
		expect(view.getState()).toEqual({
			is: "with",
			editor: { id: editor.id, root: "/city", number: 1 },
		});
		expect(other.looked).toBe(false);
		stamp = "b";
		editor.tell("place", { stamp });
		editor.tell("place", { more: 1 }, true);
		await settle();
		expect(heard).toEqual([
			[{ stamp: "a" }, true],
			[{ stamp: "b" }, true],
			[{ more: 1 }, false],
		]);
		const eyes: (Eye | null)[] = [];
		editor.onMoved(() => eyes.push(editor.watching()[0].eye));
		view.tellEye(EYE);
		await settle();
		expect(eyes).toEqual([EYE]);
	});

	it("asks once for the whole where a change does not fit", async () => {
		const { open, said } = browser();
		const editor = new EditorSide(open);
		editor.open("/city");
		editor.offer("sketch", () => "all of it");
		const view = new ViewSide("/city", open);
		const heard: unknown[] = [];
		view.on("sketch", (data) => heard.push(data));
		view.start();
		await settle();
		// One that this view never heard.
		const wire = open();
		const lost = (n: number) =>
			wire.postMessage({
				...{ t: "told", editor: editor.id, topic: "sketch" },
				...{ n, whole: false, data: `change ${n}` },
			});
		lost(5);
		lost(6);
		await settle();
		expect(said.filter(({ t }) => t === "again")).toHaveLength(1);
		expect(heard).toEqual(["all of it", "all of it"]);
	});

	it("says so when the editor closes, looks on, and finds the next one", async () => {
		const { open } = browser();
		const editor = new EditorSide(open);
		editor.open("/city");
		const view = new ViewSide("/city", open);
		view.start();
		await settle();
		editor.close();
		await settle();
		expect(view.getState()).toEqual({ is: "alone", editor: null });
		const next = new EditorSide(open);
		next.open("/city");
		next.offer("place", () => "anew");
		const heard: unknown[] = [];
		view.on("place", (data) => heard.push(data));
		await vi.advanceTimersByTimeAsync(LOOK_SOON);
		expect(view.getState().editor?.id).toBe(next.id);
		expect(heard).toEqual(["anew"]);
		// To another project, with it.
		next.open("/house");
		await settle();
		expect(view.getState().editor).toEqual({ id: next.id, root: "/house", number: 1 });
		expect(heard).toEqual(["anew", "anew"]);
	});

	it("knows each other gone where nothing was said of it", async () => {
		const { open } = browser();
		const editor = new EditorSide(open);
		editor.open("/city");
		const views = [new ViewSide("/city", open), new ViewSide("/city", open)];
		for (const view of views) view.start();
		await settle();
		expect(editor.watching()).toHaveLength(2);
		// Nobody sees one of them: it is told nothing. And it comes back.
		views[0].rest();
		await settle();
		expect(editor.watching().map(({ id }) => id)).toEqual([views[1].id]);
		await vi.advanceTimersByTimeAsync(GONE_AFTER * 2);
		views[0].start();
		expect(views[0].getState().is).toBe("with");
		await settle();
		expect(editor.watching()).toHaveLength(2);
		// The editor is lost, as a tab that crashed is.
		editor.open(null);
		await vi.advanceTimersByTimeAsync(GONE_AFTER + LOOK_EVERY * 2);
		expect(views.map((view) => view.getState().is)).toEqual(["alone", "alone"]);
	});

	it("has a number for each, the same while it is there and a while after", async () => {
		const { open } = browser();
		const editor = new EditorSide(open);
		editor.open("/city");
		const come = async () => {
			const view = new ViewSide("/city", open);
			view.start();
			await settle();
			return view;
		};
		const of = (view: ViewSide) => view.getState().editor?.number;
		const [a, b, c] = [await come(), await come(), await come()];
		expect([a, b, c].map(of)).toEqual([1, 2, 3]);
		b.rest();
		await settle();
		// A tablet put down: its number is not another's, and it has it again.
		expect(of(await come())).toBe(4);
		b.start();
		await settle();
		expect(of(b)).toBe(2);
		expect(editor.watching().map(({ number }) => number)).toEqual([1, 2, 3, 4]);
		a.rest();
		await vi.advanceTimersByTimeAsync(NUMBER_WAITS + 1000);
		expect(of(await come())).toBe(1);
		// To another project, each as it was.
		editor.open("/house");
		await settle();
		expect([b, c].map(of)).toEqual([2, 3]);
	});

	it("has its number still as its page is loaded again, and a copy of its tab has another", async () => {
		const { open } = browser();
		const editor = new EditorSide(open);
		editor.open("/city");
		const come = async (as: string) => {
			const view = new ViewSide("/city", open, undefined, as);
			view.start();
			await settle();
			return view;
		};
		const of = (view: ViewSide) => view.getState().editor?.number;
		await come("one");
		const tablet = await come("tablet");
		expect(of(tablet)).toBe(2);
		tablet.rest();
		await settle();
		expect(of(await come("tablet"))).toBe(2);
		expect(of(await come("tablet"))).toBe(3);
	});

	it("may draw where it is a window of the same browser, and not by anything a device says", async () => {
		// What is carried to another device, by the start of its name.
		expect(OWN_WINDOWS_CHANNEL.startsWith(SECOND_VIEW_CHANNEL)).toBe(false);
		const [main, near] = [browser(), browser()];
		const editor = new EditorSide(main.open, undefined, undefined, near.open);
		editor.open("/city");
		const own = new ViewSide("/city", main.open, undefined, "own", near.open);
		const device = new ViewSide("/city", main.open, undefined, "device", () => null);
		own.start();
		device.start();
		await settle();
		const wire = main.open();
		wire.postMessage({ t: "own", view: device.id });
		await vi.advanceTimersByTimeAsync(LOOK_EVERY * 2);
		expect(own.getState()).toMatchObject({ is: "with", editor: { draws: true } });
		expect(device.getState().is).toBe("with");
		expect(device.getState().editor?.draws).toBeFalsy();
		// To another project, each as it was; and back from a rest.
		editor.open("/house");
		await settle();
		expect([own, device].map((v) => !!v.getState().editor?.draws)).toEqual([true, false]);
		own.rest();
		await settle();
		own.start();
		await vi.advanceTimersByTimeAsync(LOOK_EVERY);
		expect(own.getState().editor).toMatchObject({ root: "/house", draws: true });
		for (const view of [own, device]) view.rest();
		editor.close();
	});

	it("is not let in before the host answers it", async () => {
		const { open } = browser();
		let let_in = () => undefined as void;
		const editor = new EditorSide(open, () => new Promise((resolve) => (let_in = resolve)));
		editor.open("/city");
		const view = new ViewSide("/city", open);
		view.start();
		await vi.advanceTimersByTimeAsync(LOOK_SOON * 2);
		expect(view.getState().is).toBe("looking");
		let_in();
		await settle();
		expect(view.getState().is).toBe("with");
	});

	it("has its project in its address, where no server reads it", () => {
		expect(looksAt(`#${lookHash("/My city & more")}`)).toBe("/My city & more");
		expect(looksAt(`#token=${"a".repeat(64)}&${lookHash("V:\\city")}`)).toBe("V:\\city");
		expect(looksAt("")).toBeNull();
		expect(looksAt("#outlook=1")).toBeNull();
	});

	it("knows a version that is another, of the place and of each model file", () => {
		const stamps = new Stamps();
		expect(stamps.hear("place.rbxl:1")).toBe(true);
		expect(stamps.hear("place.rbxl:1")).toBe(false);
		expect(stamps.hear("models/tree.rbxm:7")).toBe(true);
		expect(stamps.of(null)).toEqual({ stamp: "place.rbxl:1", model: null });
		expect(stamps.of("models/tree.rbxm")).toEqual({
			stamp: "models/tree.rbxm:7",
			model: "models/tree.rbxm",
		});
	});
});

// -- it writes nothing ---------------------------------------------------------------------

let root = "";
const closers: (() => void)[] = [];
afterEach(async () => {
	for (const close of closers.splice(0)) close();
	vi.unstubAllGlobals();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** Every file there is, by its bytes and when it was written. */
async function files(): Promise<Record<string, string>> {
	const out: Record<string, string> = {};
	for (const name of (await readdir(root, { recursive: true })).sort()) {
		const at = path.join(root, name);
		const { mtimeMs } = await stat(at);
		if ((await stat(at)).isDirectory()) out[name] = "folder";
		else {
			const hash = createHash("sha256").update(await readFile(at));
			out[name] = `${hash.digest("hex")} ${mtimeMs}`;
		}
	}
	return out;
}

/** An editor's project with an edit that is not saved and a sketch, and a second view that reaches it as the website's does. */
async function looked() {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-second-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(richPlace()));
	await mkdir(path.join(root, ".roswaal", "sketches"), { recursive: true });
	await writeFile(path.join(root, ".roswaal", "sketches", "place.rbxl.sketches"), "a sketch");
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	type Tree = { stamp: string; outline: { nodes: [number, string][] } };
	const { stamp, outline } = (await session.handle("GET", "/place")) as Tree;
	const index = outline.nodes.findIndex(([, name]) => name === "Hull");
	const edit = (at: string, value: number) =>
		session.handle("POST", "/place/property", {
			body: { stamp: at, index, property: "Transparency", value },
		}) as Promise<{ stamp: string }>;
	const edited = await edit(stamp, 0.5);

	vi.stubGlobal("self", { location: { origin: "http://localhost" } });
	const { open } = browser();
	const editor = new EditorSide(open, async (id) => {
		let turn = Promise.resolve();
		closers.push(
			answerLooks(id, {
				handle: (method, at, req) => session.handle(method, at, req),
				root: () => session.current?.root ?? null,
				inTurn: (work) => {
					turn = turn.then(work);
				},
			}),
		);
	});
	const at = session.current?.root ?? "";
	editor.open(at);
	const view = new ViewSide(at, open);
	const reach = lookTransport(view);
	view.start();
	closers.push(() => view.rest());
	await vi.waitFor(() => expect(view.getState().is).toBe("with"));
	return { session, stamp: edited.stamp, edit, index, view, reach };
}
const read = async (answer: Awaited<ReturnType<Transport>>) => ({
	status: answer.status,
	payload: (await (answer as Answered).payload()) as Record<string, unknown>,
});

describe("a second view writes nothing", () => {
	it("is answered what it reads, and refused every other route there is, by itself and by the editor's worker", async () => {
		const { session, stamp, reach, view } = await looked();
		const before = await files();
		const own = readsOnly(reach, view.id);
		const ask = (to: Transport, route: string) => {
			const [method, at] = route.split(" ");
			const query = at.startsWith("/place") ? `?stamp=${encodeURIComponent(stamp)}` : "?id=1";
			const body = method === "GET" ? {} : { body: JSON.stringify({ stamp, ids: [], index: 1 }) };
			return to(`/api${at}${query}`, { method, ...body }).then(read);
		};
		const routes = Object.keys(session.routes);
		expect(routes.length).toBeGreaterThan(60);
		for (const route of routes) {
			const [method, at] = route.split(" ");
			if (isRead(method, at)) {
				// The host may have no sign-in: that is not a refusal of the view.
				if (at.startsWith("/place")) expect((await ask(own, route)).status, route).toBe(200);
				continue;
			}
			// Asked for as what is there already, and never downloaded.
			if (route !== "POST /roblox/assets") expect((await ask(own, route)).status, route).toBe(403);
			expect((await ask(reach, route)).status, route).toBe(403);
		}
		for (const route of READS) expect(routes, route).toContain(route);
		expect(await files()).toEqual(before);
		const now = (await session.handle("GET", "/place")) as { stamp: string; unsaved: boolean };
		expect([now.stamp, now.unsaved]).toEqual([stamp, true]);
	});

	it("reads the place with its unsaved edit, and after many more what changed since", async () => {
		const { stamp, edit, index, reach, view } = await looked();
		const before = await files();
		const own = readsOnly(reach, view.id);
		const scene = (at: string, since?: string) =>
			own(
				`/api/place/scene?stamp=${encodeURIComponent(at)}${since ? `&since=${encodeURIComponent(since)}` : ""}`,
				{},
			).then(read);
		const whole = await scene(stamp);
		expect(whole.status).toBe(200);
		expect(whole.payload.patch).toBeUndefined();
		// Far more than are held for whoever asks.
		let now = stamp;
		for (let i = 1; i <= 12; i++) now = (await edit(now, i / 20)).stamp;
		const since = await scene(now, stamp);
		expect(since.payload).toMatchObject({ patch: true, changed: [index] });
		// A version that is gone is a conflict, and nothing worse.
		expect((await scene(stamp)).status).toBe(409);
		expect(await files()).toEqual(before);
	});

	it("is told that another project is open there, and that the editor is gone", async () => {
		const { session, reach, view } = await looked();
		view.getState().editor = { id: view.getState().editor?.id ?? "", root: "/another" };
		expect((await read(await reach("/api/place", {}))).status).toBe(409);
		expect(session.current).not.toBeNull();
		view.rest();
		(view as unknown as { lost(): void }).lost();
		await expect(reach("/api/place", {})).rejects.toThrow("closed");
	});

	it("keeps nothing in the browser but its own settings", () => {
		const kept = new Map([["roswaal.preferences", "the editor's"]]);
		class Store {
			getItem(key: string) {
				return kept.get(key) ?? null;
			}
			setItem(key: string, value: string) {
				kept.set(key, value);
			}
			removeItem(key: string) {
				kept.delete(key);
			}
			clear() {
				kept.clear();
			}
		}
		const back = keepsToItself(Store.prototype);
		const store = new Store();
		store.setItem("roswaal.preferences", "its own");
		store.setItem("roswaal.displayPace", "8.3");
		store.removeItem("roswaal.preferences");
		store.clear();
		store.setItem(OWN_KEY, "{}");
		expect([...kept]).toEqual([
			["roswaal.preferences", "the editor's"],
			[OWN_KEY, "{}"],
		]);
		back();
		store.clear();
		expect(kept.size).toBe(0);
	});

	it("has the tools in hand for itself, beginning with the editor's, and never what is not in a file yet", () => {
		class Store {
			readonly all = new Map<string, string>();
			getItem(key: string) {
				return this.all.get(key) ?? null;
			}
			setItem(key: string, value: string) {
				this.all.set(key, value);
			}
			removeItem(key: string) {
				this.all.delete(key);
			}
			clear() {
				this.all.clear();
			}
		}
		const [local, one, two] = [new Store(), new Store(), new Store()];
		const TOOLS = "roswaal.sketches.tools";
		local.setItem(TOOLS, "the editor's");
		local.setItem("roswaal.shapes.of:city", "not made yet");
		let tab = one;
		const back = keepsToItself(Store.prototype, () => tab as unknown as Storage);
		expect(local.getItem(TOOLS)).toBe("the editor's");
		local.setItem(TOOLS, "ink");
		local.setItem("roswaal.shapes.of:city", "another");
		local.removeItem("roswaal.shapes.of:city");
		// Another second view of this browser, whose hand has something else from here on.
		tab = two;
		expect(local.getItem(TOOLS)).toBe("ink");
		local.setItem(TOOLS, "wash");
		tab = one;
		expect(local.getItem(TOOLS)).toBe("ink");
		back();
		expect(local.getItem(TOOLS)).toBe("the editor's");
		expect(local.getItem("roswaal.shapes.of:city")).toBe("not made yet");
	});
});
