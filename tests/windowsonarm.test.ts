import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const agent = (platform: string, architecture: string) => ({
	platform,
	getHighEntropyValues: async () => ({ architecture }),
});

describe("a Windows laptop on Arm", () => {
	let kept: Record<string, string>;
	beforeEach(() => {
		vi.resetModules();
		kept = {};
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => kept[key] ?? null,
			setItem: (key: string, value: string) => {
				kept[key] = value;
			},
			removeItem: (key: string) => {
				delete kept[key];
			},
		});
	});
	afterEach(() => vi.unstubAllGlobals());
	const touch = () => import("../src/extensions/placeEditor/touch.js");

	it("is known once the browser says, and from the start on the next visit", async () => {
		const { learnWindowsOnArm, windowsOnArm } = await touch();
		expect(windowsOnArm()).toBe(false);
		expect(await learnWindowsOnArm(agent("Windows", "arm"))).toBe(true);
		expect(windowsOnArm()).toBe(true);
		expect(await learnWindowsOnArm(agent("Windows", "arm"))).toBe(false);
		vi.resetModules();
		expect((await touch()).windowsOnArm()).toBe(true);
	});

	it("is no other Windows computer, no Chromebook or Mac on Arm, and no browser that does not say", async () => {
		const { learnWindowsOnArm, windowsOnArm } = await touch();
		for (const one of [agent("Windows", "x86"), agent("Chrome OS", "arm"), agent("macOS", "arm")])
			expect(await learnWindowsOnArm(one)).toBe(false);
		expect(await learnWindowsOnArm(undefined)).toBe(false);
		expect(windowsOnArm()).toBe(false);
	});

	it("starts Render scale at Dynamic, and keeps one chosen", async () => {
		const { learnWindowsOnArm } = await touch();
		const { PLACE_EDITOR: manifest } = await import("../src/extensions/placeEditor/manifest.js");
		const { readExtension } = await import("../src/app/extensionSettings.js");
		const scale = () => readExtension(manifest, localStorage).values.renderScale;
		expect(scale()).toBe("native");
		await learnWindowsOnArm(agent("Windows", "arm"));
		expect(scale()).toBe("dynamic");
		kept[`roswaal.ext.${manifest.id}`] = JSON.stringify({
			on: true,
			values: { renderScale: "native" },
		});
		expect(scale()).toBe("native");
	});
});
