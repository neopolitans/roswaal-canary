/**
 * The editor's half of model files open by themselves: which file a change,
 * its undo and its unsaved mark are of, and what is let go or let by as one
 * file comes to the front and another leaves it.
 */

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { api, useTransport } from "../src/app/api.js";
import { isFileRow, isVersionOf, placeKey, placeKeyAt } from "../src/app/placeFile.js";
import { historyOf } from "../src/app/placeHistory.js";
import { placeQueueBusy, queueChange, queueStep } from "../src/app/placeQueue.js";
import {
	modelFactsOf,
	notePlaceSave,
	placeSaveState,
	unsavedModels,
} from "../src/app/placeSave.js";
import { refAccepts } from "../src/app/refPick.js";
import { askingForScene, setSceneTaker } from "../src/app/sceneCarry.js";
import { store } from "../src/app/store.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";

afterEach(() => {
	api.setProjectRoot(null);
	store.closeAll();
});

describe("which file a change is of", () => {
	it("is the one its version names, whichever is in front", () => {
		api.setProjectRoot("/p");
		expect(placeKey(null)).toBe("/p");
		expect(placeKey("place.rbxl")).toBe("/p");
		expect(placeKeyAt("place.rbxl:a-b-c")).toBe("/p");
		expect(placeKeyAt("models/A.rbxm:a-b-c")).toBe("/p\0models/A.rbxm");
		expect(placeKeyAt("models/A.rbxm:a-b-c~2")).toBe("/p\0models/A.rbxm");
		expect(placeKeyAt("odd: name.rbxmx:a-b-c")).toBe("/p\0odd: name.rbxmx");
		expect(isVersionOf("A.rbxm:1", "A.rbxm")).toBe(true);
		expect(isVersionOf("A.rbxm:1", "B.rbxm")).toBe(false);
		expect(isVersionOf("A.rbxm:1", null)).toBe(false);
		expect(isVersionOf("place.rbxl:1", null)).toBe(true);
	});

	it("each file's changes wait for its own, and are undone by its own", async () => {
		api.setProjectRoot("/p");
		const sent: string[] = [];
		const answers: (() => void)[] = [];
		const change = (stamp: string, to: string) =>
			queueChange(placeKeyAt(stamp), {
				at: stamp,
				send: async (against) => {
					sent.push(against);
					await new Promise<void>((resolve) => answers.push(resolve));
					return {
						stamp: to,
						step: {
							kind: "property",
							index: 1,
							property: "Name",
							raw: { type: "String", value: "" },
							label: to,
						},
					};
				},
			});
		const all = [change("place.rbxl:1", "place.rbxl:2"), change("A.rbxm:1", "A.rbxm:2")];
		const later = change("B.rbxm:1", "B.rbxm:2");
		// None waits for another's: each is on its way.
		expect(sent).toEqual(["place.rbxl:1", "A.rbxm:1", "B.rbxm:1"]);
		for (const answer of answers.splice(0)) answer();
		await Promise.all([...all, later]);
		for (const [stamp, to] of [
			["place.rbxl:1", "place.rbxl:2"],
			["A.rbxm:1", "A.rbxm:2"],
			["B.rbxm:1", "B.rbxm:2"],
		]) {
			const history = historyOf(placeKeyAt(stamp));
			expect(history.stamp).toBe(to);
			expect(history.undo.map((step) => step.label)).toEqual([to]);
		}
		const undone: string[] = [];
		queueStep(placeKey("A.rbxm"), "undo", {
			stamp: () => null,
			send: async (stamp) => {
				undone.push(stamp);
				return { stamp: "A.rbxm:3", inverse: null };
			},
		});
		while (placeQueueBusy(placeKey("A.rbxm"))) await new Promise((r) => setTimeout(r, 0));
		expect(undone).toEqual(["A.rbxm:2"]);
		expect(historyOf(placeKey("B.rbxm")).undo).toHaveLength(1);
		expect(historyOf(placeKey(null)).undo).toHaveLength(1);
	});

	it("names it in every request, and marks it unsaved alone", async () => {
		const asked: { url: string; body: unknown }[] = [];
		useTransport({
			request: async (url, init) => {
				const body = init.body ? JSON.parse(init.body as string) : undefined;
				asked.push({ url, body });
				const file = /file=([^&]+)/.exec(url)?.[1];
				const stamp =
					body?.stamp ?? `${file ? decodeURIComponent(file) : (body?.file ?? "place.rbxl")}:9`;
				return {
					ok: true,
					status: 200,
					statusText: "",
					payload: async () => ({
						file: stamp.slice(0, stamp.lastIndexOf(":")),
						stamp,
						unsaved: true,
						...(stamp.includes("rbxm") ? { model: { unread: ["Part.X"], copyOnly: true } } : {}),
					}),
				};
			},
			events: () => ({ addEventListener: () => undefined, close: () => undefined }),
		});
		api.setProjectRoot("/p");
		await api.place("a b/A.rbxm");
		expect(asked.at(-1)?.url).toBe("/api/place?file=a%20b%2FA.rbxm");
		expect(placeSaveState("a b/A.rbxm").unsaved).toBe(true);
		expect(modelFactsOf("a b/A.rbxm")).toEqual({ unread: ["Part.X"], copyOnly: true });
		expect(placeSaveState().unsaved).toBe(false);
		await api.placeProperty("B.rbxm:1", 3, "Name", "x");
		expect(unsavedModels()).toEqual(["B.rbxm", "a b/A.rbxm"]);
		await api.modelSave("B.rbxm:1", { copy: true });
		expect(asked.at(-1)?.body).toEqual({ file: "B.rbxm", stamp: "B.rbxm:1", copy: true });
		await api.placeRevert("B.rbxm");
		expect(asked.at(-1)?.body).toEqual({ file: "B.rbxm" });
		await api.placeRevert();
		expect(asked.at(-1)?.body).toEqual({});
		expect(placeSaveState().unsaved).toBe(true);
		notePlaceSave({}, "B.rbxm");
		expect(unsavedModels()).toEqual(["a b/A.rbxm"]);
		// Another project's are not this one's.
		api.setProjectRoot("/q");
		expect(unsavedModels()).toEqual([]);
		expect(placeSaveState().unsaved).toBe(false);
	});

	it("asks for the scene after a change only where the view shows that file", () => {
		const close = setSceneTaker({ held: () => "A.rbxm:1", take: () => undefined });
		expect(askingForScene("/api/place/tag", "A.rbxm:4").since).toBe("A.rbxm:1");
		expect(askingForScene("/api/place/tag", "B.rbxm:1")).toEqual({
			url: "/api/place/tag",
			since: null,
		});
		expect(askingForScene("/api/place/tag", "place.rbxl:1").since).toBeNull();
		close();
	});
});

describe("a model file's own row", () => {
	const outline: PlaceOutline = {
		classes: ["Workspace", "Model", "Part"],
		nodes: [
			[0, "Tree", -1, 0],
			[1, "Oak", 0, 0],
			[2, "Trunk", 1, 0],
		],
		model: true,
	};

	it("is nothing a reference can be set to, where a place's Workspace is", () => {
		const takes = refAccepts(outline, { refClass: "Instance" });
		expect([0, 1, 2].map(takes)).toEqual([false, true, true]);
		const { model: _, ...place } = outline;
		expect(refAccepts(place, { refClass: "Instance" })(0)).toBe(true);
		expect([0, 1].map((i) => isFileRow(outline, i))).toEqual([true, false]);
		expect(isFileRow({ ...outline, model: undefined }, 0)).toBe(false);
	});
});

describe("the tabs", () => {
	it("hold several model files beside the place, each its own", () => {
		store.openSide({ kind: "place", doc: { path: "place.rbxl" } });
		store.openSide({ kind: "model", doc: { path: "models/A.rbxm" } });
		store.openSide({ kind: "model", doc: { path: "models/B.rbxm" } });
		store.openSide({ kind: "model", doc: { path: "models/A.rbxm" } });
		expect(store.getTabs().map(({ kind, name, active }) => [kind, name, active])).toEqual([
			["place", "place.rbxl", false],
			["model", "A.rbxm", true],
			["model", "B.rbxm", false],
		]);
		store.moveSides((path) => (path === "models/A.rbxm" ? "models/C.rbxm" : null));
		expect(store.getSnapshot().side).toEqual({ kind: "model", doc: { path: "models/C.rbxm" } });
	});
});

describe("the editor", () => {
	const app = readFileSync(new URL("../src/app/App.tsx", import.meta.url), "utf8");
	const tree = readFileSync(new URL("../src/app/PlaceBrowser.tsx", import.meta.url), "utf8");

	it("mounts one tree for one file, and takes nothing said of another", () => {
		// Every tree is keyed by its file, so none is ever given another.
		expect(app.split("<PlaceBrowser").length - 1).toBe(
			app.split(/<PlaceBrowser\w* key=\{frontFile\}/).length - 1,
		);
		// A change goes by its version's file, never by the tab in front.
		expect(app).not.toContain('queueChange(api.projectRoot() ?? ""');
		expect(tree.slice(tree.indexOf("export const PlaceProperties"))).not.toContain("historyKey()");
		expect(app).toContain("if (!inFrontNow(stamp)) return;");
	});
});
