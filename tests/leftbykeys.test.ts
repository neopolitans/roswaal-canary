import { describe, expect, it } from "vitest";
import { watchKeys } from "../src/app/leftByKeys.js";

function at() {
	const page = new EventTarget();
	let ms = 0;
	const watch = watchKeys(page as unknown as Window, () => ms);
	const send = (type: string, has: object) => {
		const e = new Event(type);
		for (const [k, v] of Object.entries(has)) Object.defineProperty(e, k, { value: v });
		page.dispatchEvent(e);
	};
	return { watch, send, wait: (by: number) => (ms += by) };
}

describe("A tab closed by Ctrl+W", () => {
	it("is asked about in a flight, with W held as Ctrl goes down", () => {
		const { watch, send, wait } = at();
		send("keydown", { key: "w", code: "KeyW" });
		wait(600);
		send("keydown", { key: "Control", code: "ControlLeft" });
		expect(watch.slipped()).toBe(true);
	});
	it("is asked about while a drag in the view zooms", () => {
		const { watch, send } = at();
		send("keydown", { key: "Control", code: "ControlLeft" });
		send("pointermove", { buttons: 1, target: { tagName: "CANVAS" } });
		expect(watch.slipped()).toBe(true);
	});
	it("is not asked about where nobody steers, or Ctrl is up", () => {
		const { watch, send, wait } = at();
		send("keydown", { key: "Control", code: "ControlLeft" });
		expect(watch.slipped()).toBe(false);
		send("keydown", { key: "w", code: "KeyW" });
		wait(4000);
		expect(watch.slipped()).toBe(false);
		send("keydown", { key: "w", code: "KeyW" });
		send("keyup", { key: "Control", code: "ControlLeft" });
		expect(watch.slipped()).toBe(false);
	});
	it("hears nothing more once it is stopped", () => {
		const { watch, send } = at();
		watch.stop();
		send("keydown", { key: "Control", code: "ControlLeft" });
		send("keydown", { key: "w", code: "KeyW" });
		expect(watch.slipped()).toBe(false);
	});
});

describe("The browser's Save As", () => {
	const saves = (has: object) => {
		const page = new EventTarget();
		const watch = watchKeys(page as unknown as Window);
		const e = new Event("keydown", { cancelable: true });
		for (const [k, v] of Object.entries({ key: "s", code: "KeyS", ...has }))
			Object.defineProperty(e, k, { value: v });
		page.dispatchEvent(e);
		watch.stop();
		return !e.defaultPrevented;
	};
	it("does not open on Ctrl+S, or Cmd+S on a Mac", () => {
		expect(saves({ ctrlKey: true })).toBe(false);
		expect(saves({ metaKey: true })).toBe(false);
	});
	it("takes no other key: S flies back, and AltGr+S is a letter in some languages", () => {
		expect(saves({})).toBe(true);
		expect(saves({ ctrlKey: true, altKey: true })).toBe(true);
		expect(saves({ ctrlKey: true, key: "c", code: "KeyC" })).toBe(true);
	});
});
