/**
 * A place's save cut off part-way, at each thing it does to the disk: the
 * place is then the one from before the save or the whole new one, a backup
 * is whole or not there, and the edits are still held to be saved again.
 */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { readRbx } from "../src/core/rbx/index.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { fs } from "../src/server/host.js";
import { ApiSession } from "../src/server/routes.js";

const ORIGINAL = writeBinaryPlace(blankPlace());
let root = "";
afterEach(async () => {
	vi.restoreAllMocks();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** A project with an unsaved edit to its place. */
async function edited() {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-cut-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), ORIGINAL);
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	const session = new ApiSession({});
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as {
		stamp: string;
		outline: { nodes: [number, string][] };
	};
	const index = tree.outline.nodes.findIndex(([, name]) => name === "Workspace");
	await session.handle("POST", "/place/instance", {
		body: { stamp: tree.stamp, kind: "add", index, className: "Part", name: "Added" },
	});
	return { save: () => session.handle("POST", "/place/save", { body: {} }) };
}

const disk = async () => new Uint8Array(await readFile(path.join(root, "place.rbxl")));
const hasPart = (bytes: Uint8Array) => readRbx(bytes).instances.some((i) => i.name === "Added");
const backups = () => readdir(path.join(root, ".roswaal/backups")).catch(() => [] as string[]);
const strays = async () => (await readdir(root)).filter((name) => name.endsWith(".tmp"));

/** Fails the `n`th thing done to the disk with `code`; a write gets half its bytes down first. */
function cutAt(n: number, code = "EIO") {
	let step = 0;
	const refuse = () => Object.assign(new Error(`${code}: cut off`), { code });
	const { writeFile: write, rename, mkdir: make } = fs;
	const real = { write: write.bind(fs), rename: rename.bind(fs), make: make.bind(fs) };
	vi.spyOn(fs, "writeFile").mockImplementation((async (target: string, data: never) => {
		if (step++ !== n) return real.write(target, data);
		await real.write(target, (data as Uint8Array).slice(0, (data as Uint8Array).length >> 1));
		throw refuse();
	}) as never);
	vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
		if (step++ === n) throw refuse();
		return real.rename(from, to);
	});
	vi.spyOn(fs, "mkdir").mockImplementation(async (target, options) => {
		if (step++ === n) throw refuse();
		return real.make(target, options);
	});
	return () => step;
}

describe("a place's save cut off", () => {
	it("leaves a whole place, whole backups, and the edits to save again", async () => {
		let cuts = 0;
		for (let n = 0; ; n++) {
			const { save } = await edited();
			const steps = cutAt(n);
			const failed = await save().then(
				() => false,
				() => true,
			);
			vi.restoreAllMocks();
			if (!failed) {
				// Saved: past the last step, or cut at one that comes after the place is written.
				expect(hasPart(await disk()), `cut at step ${n}`).toBe(true);
				if (steps() <= n) break;
				await rm(root, { recursive: true, force: true });
				continue;
			}
			cuts++;
			expect(await disk(), `cut at step ${n}`).toEqual(ORIGINAL);
			for (const name of await backups())
				if (!name.endsWith(".tmp"))
					expect(
						new Uint8Array(await readFile(path.join(root, ".roswaal/backups", name))),
						`backup, cut at step ${n}`,
					).toEqual(ORIGINAL);
			expect(await strays()).toEqual([]);

			// Nothing was let go: the next save writes it.
			await save();
			expect(hasPart(await disk())).toBe(true);
			await rm(root, { recursive: true, force: true });
		}
		// The folder, the backup and the place: made, written and swapped in.
		expect(cuts).toBeGreaterThanOrEqual(5);
	});

	it("waits out a program that has the place open for a moment", async () => {
		const { save } = await edited();
		const rename = fs.rename.bind(fs);
		let refused = 0;
		vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
			if (to.endsWith("place.rbxl") && refused++ < 2)
				throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
			return rename(from, to);
		});
		await save();
		expect(refused).toBe(3);
		expect(hasPart(await disk())).toBe(true);
		expect(await strays()).toEqual([]);
	});

	it("keeps the whole save beside a place that is cut off while written straight over", async () => {
		const { save } = await edited();
		const write = fs.writeFile.bind(fs) as (target: string, data: Uint8Array) => Promise<void>;
		vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
			if (to.endsWith("place.rbxl")) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
			await writeFile(to, await readFile(from));
		});
		vi.spyOn(fs, "writeFile").mockImplementation((async (target: string, data: Uint8Array) => {
			if (!target.endsWith("place.rbxl")) return write(target, data);
			await write(target, data.slice(0, data.length >> 1));
			throw Object.assign(new Error("EIO"), { code: "EIO" });
		}) as never);
		await expect(save()).rejects.toThrow();
		const [left] = await strays();
		expect(hasPart(new Uint8Array(await readFile(path.join(root, left))))).toBe(true);
		const kept = (await backups()).filter((name) => !name.endsWith(".tmp"));
		expect(new Uint8Array(await readFile(path.join(root, ".roswaal/backups", kept[0])))).toEqual(
			ORIGINAL,
		);
	});
});
