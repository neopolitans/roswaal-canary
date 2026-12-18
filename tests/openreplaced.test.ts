/**
 * A project file replaced whole while it is opened -- a save writing a copy
 * and renaming it over the place while a change reads it -- is opened again,
 * not refused as a file that changed under the open (the canary site's run,
 * 18 Dec 2026). One that keeps changing is still refused.
 *
 * Windows will not rename over an open file, so the race is Linux's and
 * macOS's: here the path's file number is made to differ from the opened
 * one's, as a rename between the open and the check makes it.
 *
 * And the check reads file numbers whole: on Windows they pass 2^53, where
 * two files' numbers can read as one as plain numbers.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** How many more checks of `swapped` see another file at the path. */
const swap = { path: "", left: 0, bigint: [] as boolean[] };

vi.mock("node:fs/promises", async (real) => {
	const fs = (await real()) as typeof import("node:fs/promises");
	const stat = (async (target: string, ...rest: unknown[]) => {
		const got = await (fs.stat as (...a: unknown[]) => Promise<import("node:fs").Stats>)(
			target,
			...rest,
		);
		if (path.resolve(target) === swap.path)
			swap.bigint.push((rest[0] as { bigint?: boolean } | undefined)?.bigint === true);
		if (swap.left > 0 && path.resolve(target) === swap.path) {
			swap.left--;
			// Plainly another number: Windows' file numbers pass 2^53, where + 1 is no change.
			const ino = typeof got.ino === "bigint" ? (got.ino === 7n ? 8n : 7n) : got.ino === 7 ? 8 : 7;
			return Object.assign(Object.create(Object.getPrototypeOf(got)), got, { ino });
		}
		return got;
	}) as typeof fs.stat;
	const mocked = { ...fs, stat };
	return { ...mocked, default: mocked };
});

const { fs } = await import("../src/server/host.js");

let base = "";
let file = "";

beforeEach(async () => {
	base = await mkdtemp(path.join(os.tmpdir(), "roswaal-replaced-"));
	const project = path.join(base, "project");
	await mkdir(project, { recursive: true });
	await writeFile(path.join(project, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	file = path.join(project, "place.rbxl");
	await writeFile(file, "the place");
	swap.path = path.resolve(file);
});

afterEach(async () => {
	swap.left = 0;
	await rm(base, { recursive: true, force: true });
});

describe("a file replaced while it is opened", () => {
	it("is opened again and read, once it is replaced once", async () => {
		swap.left = 1;
		expect(await fs.readFile(file, "utf8")).toBe("the place");
		expect(swap.left).toBe(0);
	});

	it("is opened again for a write too", async () => {
		swap.left = 1;
		await fs.writeFile(file, "written", "utf8");
		expect(await fs.readFile(file, "utf8")).toBe("written");
	});

	it("is refused when it keeps changing", async () => {
		swap.left = 10;
		await expect(fs.readFile(file, "utf8")).rejects.toThrow(
			"place.rbxl changed while it was being opened",
		);
	});
});

describe("the open's check of the file", () => {
	it("reads the path's file number whole, as a bigint", async () => {
		swap.bigint = [];
		await fs.readFile(file, "utf8");
		expect(swap.bigint).toEqual([true]);
		// What a plain number would lose: two numbers past 2^53 read as one.
		expect(Number(2n ** 60n + 1n)).toBe(Number(2n ** 60n + 2n));
	});
});
