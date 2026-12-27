/**
 * Motion (`motion.ts`): what comes, goes and changes place, on elements that
 * keep what they are asked to play. Reduced UX Animations is the switch that
 * turns it off, here as in the app.
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	applyMotion,
	away,
	before,
	COME,
	come,
	GO,
	go,
	inMotion,
	leaving,
	MOTION,
	pressDown,
	pressUp,
	settleMotion,
} from "../src/app/motion.js";
import { DEFAULTS } from "../src/app/preferences.js";
import { settingsIn } from "../src/app/settingsList.js";

const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8").replace(
	/\r\n/g,
	"\n",
);

interface Played {
	frames: Keyframe[];
	duration: number;
	state: "running" | "paused" | "over";
	onfinish: (() => void) | null;
}

/** As much of an element as motion asks for; `layouts` counts how often a place is read. */
let layouts = 0;
let dirty = false;
class Fake {
	style: Record<string, string> = {};
	dataset: Record<string, string> = {};
	classes = new Set<string>();
	classList = {
		add: (one: string) => this.classes.add(one),
		contains: (one: string) => this.classes.has(one),
	};
	children: Fake[] = [];
	parentElement: Fake | null = null;
	played: Played[] = [];
	look = { transform: "none", opacity: "1" };
	root = false;
	inert = false;
	constructor(
		readonly name: string,
		public box = { left: 0, top: 0, width: 40, height: 40 },
	) {
		this.dataset.name = name;
	}
	get firstElementChild(): Fake | null {
		return this.children[0] ?? null;
	}
	get isConnected(): boolean {
		return this.root || (this.parentElement?.isConnected ?? false);
	}
	append(one: Fake): void {
		one.remove();
		one.parentElement = this;
		this.children.push(one);
		dirty = true;
	}
	remove(): void {
		const at = this.parentElement?.children.indexOf(this) ?? -1;
		if (at >= 0) this.parentElement?.children.splice(at, 1);
		this.parentElement = null;
	}
	cloneNode(): Fake {
		return new Fake(`like ${this.name}`, this.box);
	}
	setAttribute(): void {}
	removeAttribute(): void {}
	getAttribute(): null {
		return null;
	}
	contains(other: Fake | null): boolean {
		return other === this || (other?.parentElement ? this.contains(other.parentElement) : false);
	}
	closest(): Fake | null {
		return this.classes.has("motion-gone") ? this : (this.parentElement?.closest() ?? null);
	}
	querySelectorAll(): Fake[] {
		return this.children.flatMap((one) => (one.dataset.tool ? [one] : one.querySelectorAll()));
	}
	getBoundingClientRect() {
		if (dirty) layouts++;
		dirty = false;
		return this.box;
	}
	animate(frames: Keyframe[], { duration }: { duration: number }) {
		const one: Played & Record<string, unknown> = {
			frames,
			duration,
			state: "running",
			onfinish: null,
			pause: () => (one.state = "paused"),
			play: () => (one.state = "running"),
			cancel: () => (one.state = "over"),
			finish: () => (one.state = "over"),
		};
		this.played.push(one);
		return one;
	}
	get now(): Played | undefined {
		return this.played.filter(({ state }) => state !== "over").at(-1);
	}
	over(): void {
		const { now } = this;
		if (!now) return;
		now.state = "over";
		now.onfinish?.();
	}
}
const el = (one: Fake) => one as unknown as HTMLElement;
const tool = (name: string, left: number) => {
	const one = new Fake(name, { left, top: 0, width: 40, height: 40 });
	one.dataset.tool = "yes";
	return one;
};
const place = (one: Fake, left: number) => {
	one.box = { ...one.box, left };
	dirty = true;
};

let page: Fake;
let bar: Fake;
beforeEach(() => {
	vi.stubGlobal("getComputedStyle", (one: Fake) => one.look);
	vi.stubGlobal("document", { documentElement: { dataset: {} } });
	page = new Fake("page");
	page.root = true;
	bar = new Fake("bar");
	page.append(bar);
	applyMotion(false);
});
afterEach(() => {
	settleMotion();
	for (const id of [1, 2]) pressUp(id);
	vi.unstubAllGlobals();
});

describe("a thing that comes and goes", () => {
	it("slides out of its edge by all of its size, or a little way as one of many", () => {
		const box = { left: 0, top: 100, width: 60, height: 300 };
		expect(away(box, "left")).toBe("translate(-74px, 0px)");
		expect(away(box, "bottom")).toBe("translate(0px, 314px)");
		expect(away(box, "bottom", true)).toBe("translate(0px, 14px)");
	});

	it("grows from a point, which stays where it is", () => {
		const box = { left: 100, top: 100, width: 200, height: 200 };
		// The pen is 100 to the left of the middle: at 0.7 of its size, 30 of that are made up.
		expect(away(box, { x: 100, y: 200 })).toBe("translate(-30px, 0px) scale(0.7)");
	});

	it("comes in its own place, quick, and is over in time", () => {
		const one = tool("Draw", 0);
		bar.append(one);
		come(el(one), { from: "left" });
		expect(one.now?.duration).toBe(MOTION.usual);
		expect(one.now?.frames.at(-1)).toEqual({ transform: "none", opacity: 1 });
		one.over();
		expect(inMotion()).toBe(false);
	});

	it("leaves out of every layout, and out of the page when it has gone", () => {
		const one = tool("Draw", 0);
		bar.append(one);
		const what = leaving(el(one));
		one.remove();
		go(what, { from: "left" }, "draw");
		expect(one.isConnected).toBe(true);
		expect(bar.children).toEqual([]);
		expect(one.style).toMatchObject({ position: "fixed" });
		one.over();
		expect(one.isConnected).toBe(false);
		expect(page.children).toEqual([bar]);
	});

	it("takes no press from its first frame on, and nor does what is in it", () => {
		const one = tool("Notice", 0);
		one.append(new Fake("Open"));
		bar.append(one);
		const what = leaving(el(one));
		one.remove();
		go(what, { from: "bottom" });
		const [, like] = page.children;
		expect(like.contains(one)).toBe(true);
		expect(like.inert).toBe(true);
		expect(like.classes.has("motion-gone")).toBe(true);
		// And where a browser has no `inert`, whatever a child says for itself.
		expect(css).toMatch(
			/\.motion-gone,\n\.motion-gone \*,[^{]*\{\n\tpointer-events: none !important;/,
		);
	});

	it("turns round from where it is seen", () => {
		const one = tool("Draw", 0);
		bar.append(one);
		const what = leaving(el(one));
		one.remove();
		go(what, { from: "left" }, "draw");
		one.look = { transform: "matrix(1, 0, 0, 1, -20, 0)", opacity: "0.6" };
		const again = tool("Draw", 0);
		bar.append(again);
		come(el(again), { from: "left" }, "draw");
		expect(one.isConnected).toBe(false);
		expect(again.now?.frames[0]).toEqual({
			transform: "matrix(1, 0, 0, 1, -20, 0)",
			opacity: 0.6,
		});
	});
});

describe("several that change place", () => {
	const change = () => {
		const [undo, move, old] = [tool("Undo", 100), tool("Focus", 200), tool("Move", 0)];
		for (const one of [old, undo, move]) bar.append(one);
		bar.getBoundingClientRect();
		const play = before(el(bar), ".vp-tile");
		old.remove();
		place(undo, 60);
		const fresh = tool("Draw", 0);
		bar.append(fresh);
		return { undo, move, old, fresh, play };
	};

	it("go from where they were; the new come and the old go; the still are left alone", () => {
		const { undo, move, old, fresh, play } = change();
		play();
		expect(undo.now?.frames[0].transform).toBe("translate(40px, 0px)");
		expect(move.played).toEqual([]);
		expect(fresh.now?.frames[0]).toEqual({ transform: "translate(0px, 14px)", opacity: 0 });
		expect(old.now?.frames.at(-1)?.opacity).toBe(0);
		expect(bar.children).not.toContain(old);
	});

	it("share one likeness of what they stood in, which goes with the last of them", () => {
		const both = [tool("Move", 0), tool("Scale", 50)];
		for (const one of both) bar.append(one);
		const play = before(el(bar), ".vp-tile");
		for (const one of both) one.remove();
		play();
		expect(page.children.length).toBe(2);
		both[0].over();
		expect(page.children.length).toBe(2);
		both[1].over();
		expect(page.children).toEqual([bar]);
	});

	it("read the page once before and once after, however many they are", () => {
		layouts = 0;
		const { play } = change();
		const first = layouts;
		expect(first).toBeLessThanOrEqual(1);
		play();
		expect(layouts - first).toBe(1);
	});

	it("are in their places at once while a pen is down, or with less motion asked for", () => {
		const down = change();
		pressDown(1, null);
		down.play();
		expect(inMotion()).toBe(false);
		pressUp(1);
		applyMotion(true);
		change().play();
		expect(inMotion()).toBe(false);
	});
});

describe("a press while something moves", () => {
	it("holds what it is on still, and sends the rest home", () => {
		vi.useFakeTimers();
		const [one, other] = [tool("Draw", 0), tool("Edit", 50)];
		bar.append(one);
		bar.append(other);
		come(el(one), { from: "left" });
		come(el(other), { from: "left" });
		pressDown(1, el(one));
		expect(one.now?.state).toBe("paused");
		expect(other.now).toBeUndefined();
		pressUp(1);
		vi.runAllTimers();
		expect(one.now?.state).toBe("running");
		vi.useRealTimers();
	});
});

describe("Reduced UX Animations", () => {
	it("follows the system until it is chosen, and says so on the page", () => {
		expect(DEFAULTS.lessMotion).toBeNull();
		const asks = (matches: boolean) =>
			vi.stubGlobal("matchMedia", () => ({ matches, addEventListener: () => undefined }));
		vi.stubGlobal("addEventListener", () => undefined);
		vi.stubGlobal("window", { addEventListener: () => undefined });
		const said = (pref: boolean | null) => {
			applyMotion(pref);
			return document.documentElement.dataset.motion;
		};
		asks(true);
		expect([said(null), said(false), said(true)]).toEqual(["reduced", "full", "reduced"]);
		asks(false);
		expect([said(null), said(false), said(true)]).toEqual(["full", "full", "reduced"]);
	});

	it("lets what comes fade in for a moment, and moves nothing", () => {
		applyMotion(true);
		const one = tool("Draw", 0);
		bar.append(one);
		come(el(one), { from: "left" });
		expect(one.now?.duration).toBeLessThanOrEqual(80);
		expect(JSON.stringify(one.now?.frames)).not.toContain("transform");
	});

	it("is found by the search", () => {
		const all = settingsIn("editor", {
			hasProject: true,
			prefs: DEFAULTS,
			touch: false,
			on: () => true,
		});
		expect(all.find(({ id }) => id === "lessMotion")).toMatchObject({ tab: "workspace" });
	});

	it("has the last word over the system in every stylesheet", () => {
		for (const file of ["theme", "colourPicker", "findAction", "showkeys/showkeys"]) {
			const text = readFileSync(new URL(`../src/app/${file}.css`, import.meta.url), "utf8");
			for (const [, block] of text
				.replace(/\r\n/g, "\n")
				.matchAll(/@media \(prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/g))
				for (const [, rule] of block.matchAll(/(?:^|\n)\t([^\t}][^{]*)\{/g))
					expect(rule, file).toMatch(/^:root:not\(\[data-motion="full"\]\)/);
		}
	});
});

describe("what is not seen", () => {
	/** Shown under the pointer or with the keyboard on it, so seen by whoever presses it; or no more than drawn. */
	const SEEN = [
		".start-tile-acts",
		".tb.project-forget",
		// The picture of a sequence with nothing in it, in a button that says so.
		".seq-envelope.none",
		// The next page, over the one it takes the place of.
		".page-layer[data-entering]",
		".vp-gizmo .vp-gizmo-neg text",
		// Where a thumb starts a stick, whether it is seen or not.
		".vp-zone.away",
	];

	it("takes no press, in any stylesheet", () => {
		const faults: string[] = [];
		const deaf = /\.motion-gone,([^{]*)\{\n\tpointer-events: none !important;/.exec(css)![1];
		const files = ["theme", "shapes", "tiled", "colourPicker", "findAction", "keysPage"];
		for (const file of [...files, "showkeys/showkeys"]) {
			const text = readFileSync(new URL(`../src/app/${file}.css`, import.meta.url), "utf8")
				.replace(/\/\*[\s\S]*?\*\//g, "")
				.replace(/@keyframes [^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
			const rules = [...text.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(
				([, selector, body]) => [selector.trim().replace(/\s+/g, " "), body] as const,
			);
			const safe = new Set(
				rules
					.filter(([, body]) => /pointer-events: none|visibility: hidden|display: none/.test(body))
					.map(([name]) => name),
			);
			for (const [name, body] of rules) {
				if (!/(?:^|\s)opacity: 0;/.test(body) || safe.has(name)) continue;
				const last = name.split(/(?=\.)/).at(-1)!;
				if (name.includes("::") || SEEN.includes(name) || deaf.includes(last)) continue;
				faults.push(`${file}: ${name}`);
			}
		}
		expect(faults).toEqual([]);
	});
});

describe("its times", () => {
	it("are the same for CSS as for the rest, and none is half a second", () => {
		for (const [name, ms] of Object.entries({
			quick: MOTION.quick,
			usual: MOTION.usual,
			far: MOTION.far,
			leave: MOTION.leave,
		})) {
			expect(css).toContain(`--motion-${name}: ${ms}ms;`);
			expect(ms).toBeLessThanOrEqual(240);
		}
		expect(css).toContain(`--come: ${COME};`);
		expect(css).toContain(`--go: ${GO};`);
	});
});
