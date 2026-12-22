/**
 * A place saved in a project made from an example, on the website: the edit
 * reaches the project's copy of the place, stays after the project is opened
 * again, and comes back after a reload.
 */

import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readRbx } from "../src/core/rbx/index.js";
import { persistence, type SnapshotStore } from "../src/web/persist.js";
import type { Volume } from "../src/web/volume.js";

vi.mock("../src/server/host.js", async () => {
	const { posixPath: path } = await import("../src/web/posixPath.js");
	const { Volume: MemoryVolume } = await import("../src/web/volume.js");
	const volume = new MemoryVolume();
	return { volume, fs: volume, path, formatLuau: (_cwd: string, code: string) => ({ code }) };
});

const { volume } = (await import("../src/server/host.js")) as unknown as { volume: Volume };
const { ApiSession } = await import("../src/server/routes.js");

const EXAMPLE = join(import.meta.dirname, "..", "examples", "cliffside-haven");
const ROOT = "/cliffside-haven";

/** The example's files as the website's zip carries them, by path below the root. */
async function exampleFiles(): Promise<Record<string, string | Uint8Array>> {
	const out: Record<string, string | Uint8Array> = {};
	for (const entry of await readdir(EXAMPLE, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const abs = join(entry.parentPath, entry.name);
		const rel = relative(EXAMPLE, abs).split(sep).join("/");
		out[rel] = /\.rbxl$/.test(rel)
			? new Uint8Array(await readFile(abs))
			: await readFile(abs, "utf8");
	}
	return out;
}

function memoryStore(): SnapshotStore {
	let document: string | null = null;
	let binaries: Record<string, Uint8Array> = {};
	return {
		async read() {
			return document;
		},
		async write(text) {
			document = text;
		},
		async clear() {
			document = null;
			binaries = {};
		},
		async readBinaries() {
			return binaries;
		},
		async writeBinaries(files) {
			binaries = files;
		},
	};
}

type Tree = { stamp: string; outline: { nodes: [number, string, number, number][] } };

describe("a place saved in a project made from an example", () => {
	beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
	afterEach(() => vi.useRealTimers());

	it("keeps the edit, through reopening and a reload", { timeout: 120_000 }, async () => {
		const files = await exampleFiles();
		volume.mount(
			Object.fromEntries(Object.entries(files).map(([rel, c]) => [`${ROOT}/${rel}`, c])),
		);
		volume.mountDirs([ROOT]);
		const kept = memoryStore();
		const store = persistence(kept, "9.9.9");
		const snapshot = () => ({
			files: volume.snapshot(ROOT),
			dirs: volume.directories(ROOT),
			root: ROOT,
			binaryStamp: volume.binaryStamp,
		});
		store.touch(snapshot);
		await vi.advanceTimersByTimeAsync(500);

		const session = new ApiSession({ checkPlaceEdits: false });
		await session.openAt(ROOT);
		const tree = (await session.handle("GET", "/place")) as Tree;
		// A part, by a name only it has: moved, then renamed.
		const counts = new Map<string, number>();
		const doc = readRbx(files["place.rbxl"] as Uint8Array);
		for (const inst of doc.instances) counts.set(inst.name, (counts.get(inst.name) ?? 0) + 1);
		const part = doc.instances.find(
			(inst) => inst.className === "Part" && counts.get(inst.name) === 1,
		);
		const partIndex = tree.outline.nodes.findIndex(([, name]) => name === part?.name);
		expect(partIndex).toBeGreaterThan(-1);
		const at = (
			(await session.handle("POST", "/place/instance", {
				body: {
					stamp: tree.stamp,
					kind: "transform",
					items: [partIndex],
					by: { position: [0, 3, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
				},
			})) as Tree
		).stamp;
		await session.handle("POST", "/place/property", {
			body: { stamp: at, index: partIndex, property: "Name", value: "EditedByTest" },
		});
		await session.handle("POST", "/place/save", { body: {} });
		store.touch(snapshot);
		await vi.advanceTimersByTimeAsync(500);
		await store.flush();

		const y = (inst: { props: Map<string, { value: unknown }> } | undefined) =>
			(inst?.props.get("CFrame")?.value as { position: number[] } | undefined)?.position[1];
		const startY = y(part);
		expect(startY).toBeTypeOf("number");
		// Renamed, and 3 studs higher.
		const named = (bytes: Uint8Array) => {
			const edited = readRbx(bytes).instances.find((inst) => inst.name === "EditedByTest");
			return edited !== undefined && y(edited) === startY! + 3;
		};
		// In the project's copy of the place.
		expect(named(await volume.readFile(`${ROOT}/place.rbxl`))).toBe(true);
		// Read again by the editor.
		const again = (await session.handle("GET", "/place")) as Tree;
		expect(again.outline.nodes.some(([, name]) => name === "EditedByTest")).toBe(true);

		// The project opened again.
		const reopened = new ApiSession({ checkPlaceEdits: false });
		await reopened.openAt(ROOT);
		const opened = (await reopened.handle("GET", "/place")) as Tree;
		expect(opened.outline.nodes.some(([, name]) => name === "EditedByTest")).toBe(true);

		// A reload: what the store kept, restored.
		const back = await persistence(kept, "9.9.9").restore();
		expect(back?.root).toBe(ROOT);
		expect(named(back!.files[`${ROOT}/place.rbxl`] as Uint8Array)).toBe(true);
	});
});
