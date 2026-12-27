/**
 * The folders the gallery offers again (`web/folderOffers.ts`): one opened in
 * this visit is there once another project is opened, without a reload.
 */

import { describe, expect, it, vi } from "vitest";

import type { RememberedFolder } from "../src/app/host.js";
import { folderOffers } from "../src/web/folderOffers.js";
import type { StoredFolder } from "../src/web/remember.js";

const handleOf = (name: string, key = name) => {
	const handle = { name, key, isSameEntry: async (other: { key: string }) => other.key === key };
	return handle as unknown as FileSystemDirectoryHandle;
};

function shelfOf(kept: StoredFolder[], says: Record<string, PermissionState> = {}) {
	let shown: RememberedFolder[] = [];
	const open = vi.fn(async () => ({ root: "/x" }) as never);
	const offers = folderOffers({
		kept: async () => [...kept].sort((a, b) => b.at - a.at),
		permission: async ({ name }) => says[name] ?? "granted",
		ask: async ({ name }) => says[name] ?? "granted",
		open,
		forget: async (id) =>
			void kept.splice(
				kept.findIndex((one) => one.id === id),
				1,
			),
		show: (folders) => {
			shown = folders;
		},
	});
	return { offers, open, names: () => shown.map(({ name }) => name), shown: () => shown };
}
const stored = (name: string, at: number): StoredFolder => ({
	id: name,
	name,
	handle: handleOf(name),
	at,
});

describe("the folders offered again", () => {
	it("have the one opened in this visit, once another project is open", async () => {
		const kept = [stored("Old", 1)];
		const { offers, names } = shelfOf(kept);
		await offers.refresh(null);
		expect(names()).toEqual(["Old"]);
		// Opened: the gallery shows it as the open project, so not a second time.
		kept.push(stored("Tanks", 2));
		await offers.refresh(handleOf("Tanks"));
		expect(names()).toEqual(["Old"]);
		// Left for a project of the browser's: there to go back to.
		await offers.refresh(null);
		expect(names()).toEqual(["Tanks", "Old"]);
	});

	it("are two where two have one name, and leave out only the one in use", async () => {
		const other = { ...stored("src", 2), id: "b", handle: handleOf("src", "elsewhere") };
		const { offers, shown } = shelfOf([stored("src", 1), other]);
		await offers.refresh(handleOf("src", "elsewhere"));
		expect(shown().map(({ id }) => id)).toEqual(["src"]);
	});

	it("leave out one that was refused, for good, and say which need no asking", async () => {
		const kept = [stored("No", 3), stored("Ask", 2), stored("Yes", 1)];
		const { offers, shown, open } = shelfOf(kept, { No: "denied", Ask: "prompt" });
		expect((await offers.refresh(null)).map(({ name }) => name)).toEqual(["Yes"]);
		expect(shown().map(({ name, granted }) => [name, granted])).toEqual([
			["Ask", false],
			["Yes", true],
		]);
		expect(kept.map(({ id }) => id)).toEqual(["Ask", "Yes"]);
		// Not opened where the browser's question is answered with no.
		expect(await shown()[0].open()).toBeNull();
		expect(open).not.toHaveBeenCalled();
	});

	it("are one fewer once one is forgotten, and the one in use stays out", async () => {
		const { offers, names, shown } = shelfOf([stored("A", 3), stored("B", 2), stored("C", 1)]);
		await offers.refresh(handleOf("A"));
		await shown()[0].forget();
		expect(names()).toEqual(["C"]);
	});

	it("are the latest asked for, where an earlier answer comes late", async () => {
		const kept = [stored("A", 1)];
		const { offers, names } = shelfOf(kept);
		const early = offers.refresh(null);
		kept.push(stored("B", 2));
		await Promise.all([offers.refresh(null), early]);
		expect(names()).toEqual(["B", "A"]);
	});
});
