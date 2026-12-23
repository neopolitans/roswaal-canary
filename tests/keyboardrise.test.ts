import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const view = readFileSync(
	new URL("../src/extensions/placeEditor/app/Viewport.tsx", import.meta.url),
	"utf8",
).replace(/\r\n/g, "\n");

describe("the 3D view's bar while the on-screen keyboard rises", () => {
	const hook = view.slice(
		view.indexOf("export function useKeyboardOver"),
		view.indexOf("export function ViewportBar"),
	);

	it("follows the keyboard up every frame for a second after one of its fields takes focus", () => {
		expect(hook).toContain('document.addEventListener("focusin", rising)');
		expect(hook).toContain("performance.now() + 1000");
		expect(hook).toContain("watch = window.requestAnimationFrame(step)");
		expect(hook).toContain("box.current?.contains(e.target as Node | null)");
	});

	it("still answers the keyboard's own resize and scroll, and lets go of all of them", () => {
		expect(hook).toContain('visible.addEventListener("resize", measure)');
		expect(hook).toContain('visible.addEventListener("scroll", measure)');
		expect(hook).toContain('document.removeEventListener("focusin", rising)');
		expect(hook).toContain("window.cancelAnimationFrame(watch)");
	});
});
