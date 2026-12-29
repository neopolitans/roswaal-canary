import { afterEach, describe, expect, it, vi } from "vitest";
import { hashString } from "../src/core/compiler/hash.js";

const OF = "C:/Users/somebody/city|place.rbxl";
/** A window of its own: the module as it is first loaded. */
const inWindow = async (store: Map<string, string> | null) => {
	vi.resetModules();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => {
			if (!store) throw new Error("no");
			return store.get(key) ?? null;
		},
		setItem: (key: string, value: string) => void store?.set(key, value),
	});
	return (await import("../src/extensions/placeEditor/app/second/toldName.js")).toldName;
};
afterEach(() => vi.unstubAllGlobals());

describe("what a sketch is called to other devices", () => {
	it("is made up, and not worked out of the folder", async () => {
		const names = [(await inWindow(new Map()))(OF), (await inWindow(new Map()))(OF)];
		// Of two browsers, so nobody who guesses the folder can try whether it fits.
		expect(names[0]).not.toBe(names[1]);
		for (const name of names) {
			expect(name).toMatch(/^[0-9a-f]{32}$/);
			expect(name).not.toContain(hashString(OF));
		}
	});
	it("is the same in this browser, after the window is loaded again, and another for another place", async () => {
		const store = new Map<string, string>();
		const first = (await inWindow(store))(OF);
		const again = await inWindow(store);
		expect(again(OF)).toBe(first);
		expect(again(`${OF}x`)).not.toBe(first);
		expect(again(OF)).toBe(first);
	});
	it("lasts as long as the window where nothing can be kept", async () => {
		const name = await inWindow(null);
		expect(name(OF)).toBe(name(OF));
	});
});
