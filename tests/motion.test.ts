/**
 * Motion (`motion.ts`): what comes, goes and changes place, on elements that
 * keep what they are asked to play. Reduced UX Animations is the switch that
 * turns it off, here as in the app.
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findSettings } from "../src/app/actions/find.js";
import {
	applyMotion,
	before,
	bloom,
	bloomFrames,
	COME,
	come,
	type Flower,
	framesOf,
	GO,
	go,
	inMotion,
	leaving,
	MOTION,
	motionChoice,
	motionTime,
	OVERSHOOT,
	OVERSHOOTS,
	pressDown,
	pressUp,
	SPEEDS,
	settleMotion,
	travel,
	whenLetGo,
} from "../src/app/motion.js";
import { clicked } from "../src/app/motionPlan.js";
import { DEFAULTS } from "../src/app/preferences.js";
import { settingsIn } from "../src/app/settingsList.js";
import { MIDDLE, ringSize } from "../src/extensions/placeEditor/app/shapes/ringPlace.js";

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
	private styled() {
		Object.defineProperty(this.style, "setProperty", {
			value: (name: string, to: string) => {
				this.style[name] = to;
			},
		});
	}
	dataset: Record<string, string> = {};
	classes = new Set<string>();
	classList = {
		add: (one: string) => this.classes.add(one),
		contains: (one: string) => this.classes.has(one),
	};
	children: Fake[] = [];
	parentElement: Fake | null = null;
	played: Played[] = [];
	look = { transform: "none", opacity: "1", visibility: "visible", borderTopLeftRadius: "8px" };
	root = false;
	inert = false;
	/** How far of its way it is said to be. */
	share = 0.5;
	constructor(
		readonly name: string,
		public size = { left: 0, top: 0, width: 40, height: 40 },
	) {
		this.dataset.name = name;
		this.styled();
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
		return new Fake(`like ${this.name}`, this.size);
	}
	setAttribute(): void {}
	removeAttribute(name: string): void {
		if (name !== "style") return;
		this.style = {};
		this.styled();
	}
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
		const { left, top, width, height } = this.size;
		return { left, top, right: left + width, bottom: top + height };
	}
	matches(of: string): boolean {
		return of === "stacked" && this.dataset.stacked !== undefined;
	}
	animate(frames: Keyframe[], { duration }: { duration: number }) {
		const one: Played & Record<string, unknown> = {
			frames,
			duration,
			state: "running",
			onfinish: null,
			effect: { getComputedTiming: () => ({ progress: this.share }) },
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
	one.size = { ...one.size, left };
	dirty = true;
};

let page: Fake;
/** All that stands over the canvas, as `SURFACES` would find it. */
let surfaces: Fake[] = [];
let bar: Fake;
beforeEach(() => {
	vi.stubGlobal("getComputedStyle", (one: Fake) => one.look);
	vi.stubGlobal("innerWidth", 1280);
	vi.stubGlobal("innerHeight", 760);
	surfaces = [];
	vi.stubGlobal("document", {
		documentElement: { dataset: {} },
		timeline: { currentTime: 0 },
		querySelectorAll: () => surfaces,
		addEventListener: () => undefined,
	});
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

/** What of a thing is shown in a frame: its box, moved and cut as the frame has it. */
const shown = (one: Fake, { transform, clipPath }: Keyframe) => {
	const { left, top, width, height } = one.size;
	const [x = 0, y = 0] = [...String(transform ?? "").matchAll(/(-?[\d.]+)px/g)].map((m) =>
		Number(m[1]),
	);
	const [t = 0, r = 0, b = 0, l = 0] = [...String(clipPath ?? "").matchAll(/(-?[\d.]+)px/g)].map(
		(m) => Math.max(0, Number(m[1])),
	);
	return {
		left: left + x + l,
		top: top + y + t,
		right: left + width + x - r,
		bottom: top + height + y - b,
	};
};

describe("a thing that comes and goes", () => {
	const side = () => {
		const one = new Fake("side", { left: 280, top: 200, width: 52, height: 300 });
		bar.append(one);
		return one;
	};

	it("slides in from an edge that is free, quick, to its own place", () => {
		const one = side();
		come(el(one), { from: "left" });
		expect(one.now?.duration).toBe(MOTION.usual);
		expect(shown(one, one.now!.frames[0]).right).toBeLessThan(280);
		expect(shown(one, one.now!.frames.at(-1)!)).toEqual({
			left: 280,
			top: 200,
			right: 332,
			bottom: 500,
		});
		// A few pixels past it, and in, in the same time.
		expect(shown(one, one.now!.frames[1]).left).toBeCloseTo(286.6, 1);
		one.over();
		expect(inMotion()).toBe(false);
	});

	it("opens in its own place beside a panel, and goes neither under it nor over it", () => {
		surfaces = [new Fake("DataModel", { left: 10, top: 58, width: 260, height: 500 })];
		const one = side();
		come(el(one), { from: "left" });
		expect(one.now?.frames[0].transform).toBe("none");
		expect(shown(one, one.now!.frames[0])).toMatchObject({ left: 280, right: 280 });
	});

	it("is there at once where there is no clean way for it", () => {
		// Something it lies over at neither end, but would on the way.
		surfaces = [new Fake("notice", { left: 285, top: 20, width: 40, height: 60 })];
		const one = side();
		come(el(one), { from: "top" });
		expect(one.now?.frames[0].transform).toBe("none");
		surfaces = [];
		settleMotion();
		pressDown(1, null);
		come(el(one), { from: "left" });
		expect(inMotion()).toBe(false);
	});

	it("grows solid from its first frame where it lies over the rest by nature", () => {
		const one = side();
		come(el(one), { from: { x: 0, y: 0 }, over: true });
		expect(one.now?.frames[0].transform).toMatch(/scale\(0\.5\)$/);
		expect(JSON.stringify(one.now?.frames)).not.toContain("opacity");
	});

	it("leaves out of every layout, and out of the page when it has gone", () => {
		const one = side();
		const what = leaving(el(one));
		one.remove();
		go(what, { from: "left" }, "side");
		expect(one.isConnected).toBe(true);
		expect(bar.children).toEqual([]);
		expect(one.style).toMatchObject({ position: "fixed" });
		one.over();
		expect(one.isConnected).toBe(false);
		expect(page.children).toEqual([bar]);
	});

	it("takes no press from its first frame on, and nor does what is in it", () => {
		const one = side();
		one.append(new Fake("Open"));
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
		surfaces = [new Fake("DataModel", { left: 10, top: 58, width: 260, height: 500 })];
		const one = side();
		const what = leaving(el(one));
		one.remove();
		go(what, { from: "left" }, "side");
		const again = side();
		come(el(again), { from: "left" }, "side");
		expect(one.isConnected).toBe(false);
		// Half shut when it was asked for again.
		expect(shown(again, again.now!.frames[0])).toMatchObject({ left: 280, right: 306 });
	});
});

describe("several that change place", () => {
	/** A column of panels, each the height given; with one missing, the rest move up. */
	const column = (...heights: number[]) => {
		let top = 58;
		return heights.map((height, i) => {
			const one = new Fake(`panel ${i}`, { left: 10, top, width: 260, height });
			top += height + 8;
			one.dataset.tool = "yes";
			one.dataset.stacked = "yes";
			bar.append(one);
			return one;
		});
	};
	const cards = { stacked: "stacked", edge: () => "left" as const, keeps: ".card-body" };
	const to = (one: Fake, top: number, height: number) => {
		one.size = { ...one.size, top, height };
		dirty = true;
	};

	it("push: folding, the lower edge of one and the upper edge of the next keep their gap", () => {
		const [first, next] = column(254, 290);
		const play = before(el(bar), ".card", cards);
		to(first, 58, 30);
		to(next, 96, 290);
		play();
		// It stands as tall as it was, and what is under its edge is cut away.
		expect(first.style.height).toBe("254px");
		to(first, 58, 254);
		for (const k of [0, 1]) {
			const above = shown(first, first.now!.frames[k]);
			const below = shown(next, next.now!.frames[k]);
			expect(below.top - above.bottom).toBe(8);
		}
		first.over();
		expect(first.style.height).toBeUndefined();
	});

	it("shut one that has gone between the others, all at the same pace", () => {
		const [first, next] = column(254, 290);
		const play = before(el(bar), ".card", cards);
		first.remove();
		to(next, 58, 290);
		play();
		expect(first.now?.duration).toBe(next.now?.duration);
		first.size = { left: 10, top: 58, width: 260, height: 254 };
		expect(shown(next, next.now!.frames[0]).top - shown(first, first.now!.frames[0]).bottom).toBe(
			8,
		);
		first.over();
		expect(page.children).toEqual([bar]);
	});

	it("on one surface go to their places, and the new come to be seen; nothing goes", () => {
		const [undo, focus, old] = [tool("Undo", 100), tool("Focus", 200), tool("Move", 0)];
		for (const one of [old, undo, focus]) bar.append(one);
		const play = before(el(bar), ".vp-tile", { onOne: true });
		old.remove();
		place(undo, 60);
		const fresh = tool("Draw", 0);
		bar.append(fresh);
		play();
		expect(undo.now?.frames[0].transform).toBe("translate(40px, 0px)");
		expect(focus.played).toEqual([]);
		expect(fresh.now?.frames[0]).toMatchObject({ opacity: 0, transform: "scale(0.86)" });
		expect(fresh.now?.frames.at(-1)).toMatchObject({ opacity: 1, transform: "none" });
		expect(old.isConnected).toBe(false);
		expect(old.played).toEqual([]);
	});

	it("take no other's place before it is gone: a new row stands where the old one was", () => {
		const [size, width] = [tool("Size", 0), tool("Width", 50)];
		bar.append(size);
		const play = before(el(bar), ".vp-row > *");
		size.remove();
		bar.append(width);
		play();
		expect(size.isConnected).toBe(false);
		expect(width.now?.frames[0]).toMatchObject({ opacity: 0 });
		expect(width.now?.frames[0].transform).not.toContain("translate");
	});

	it("open where they go when the way there is not free: from beside a panel to the edge it left", () => {
		const at = (left: number) => ({ left, top: 200, right: left + 52, bottom: 500 });
		const one = new Fake("side", { left: 10, top: 200, width: 52, height: 300 });
		page.append(one);
		travel([{ el: el(one), from: at(280), to: at(10) }]);
		expect(one.now?.frames[0].transform).toBe("translate(270px, 0px)");
		settleMotion();
		// A panel that stands between: it is seen neither over it nor under it.
		surfaces = [new Fake("Project", { left: 80, top: 58, width: 180, height: 500 })];
		travel([{ el: el(one), from: at(280), to: at(10) }]);
		expect(one.now?.frames[0].transform).toBe("none");
		expect(shown(one, one.now!.frames[0])).toMatchObject({ left: 10, right: 10 });
		expect(shown(one, one.now!.frames.at(-1)!)).toMatchObject({ left: 10, right: 62 });
	});

	it("read the page once before and once after, however many they are", () => {
		const all = column(254, 290, 100);
		bar.getBoundingClientRect();
		layouts = 0;
		const play = before(el(bar), ".card", cards);
		expect(layouts).toBeLessThanOrEqual(1);
		layouts = 0;
		to(all[0], 58, 30);
		to(all[1], 96, 290);
		to(all[2], 394, 100);
		play();
		expect(layouts).toBe(1);
	});

	it("are in their places at once while a pen is down, or with less motion asked for", () => {
		const change = () => {
			const one = tool("Undo", 0);
			bar.append(one);
			const play = before(el(bar), ".vp-tile");
			place(one, 90);
			play();
			one.remove();
		};
		pressDown(1, null);
		change();
		expect(inMotion()).toBe(false);
		pressUp(1);
		applyMotion(true);
		change();
		expect(inMotion()).toBe(false);
	});
});

describe("a click into its place", () => {
	const click = (one: Fake) => one.now?.frames.length === 3;

	it("is for tools, and not for panels, nor for what goes with them", () => {
		const panel = new Fake("panel", { left: 10, top: 58, width: 260, height: 254 });
		panel.dataset.tool = "yes";
		panel.dataset.stacked = "yes";
		const size = tool("Size", 100);
		for (const one of [panel, size]) bar.append(one);
		const all = { stacked: "stacked", edge: () => "left" as const };
		const both = before(el(bar), "*", all);
		panel.size = { ...panel.size, height: 300 };
		place(size, 160);
		both();
		expect(click(size)).toBe(false);
		settleMotion();
		panel.remove();
		const alone = before(el(bar), "*", all);
		place(size, 300);
		alone();
		expect(click(size)).toBe(true);
		expect(shown(size, size.now!.frames[1]).left).toBeCloseTo(305.4, 1);
	});

	it("is not for what goes, nor for what lies over the rest", () => {
		const one = tool("Menu", 100);
		bar.append(one);
		come(el(one), { from: "top", over: true });
		expect(click(one)).toBe(false);
		const what = leaving(el(one));
		one.remove();
		go(what, { from: "left" });
		expect(click(one)).toBe(false);
	});

	it("is as large as it is set, and in no more time", () => {
		const past = (percent: number) => {
			applyMotion(false, 100, percent);
			const one = new Fake("side", { left: 280, top: 200, width: 52, height: 300 });
			bar.append(one);
			come(el(one), { from: "left" });
			const { duration, frames } = one.now!;
			settleMotion();
			one.remove();
			return [duration, Math.round((shown(one, frames[1]).left - 280) * 10) / 10];
		};
		expect(past(OVERSHOOT)).toEqual([MOTION.usual, 6.6]);
		expect(past(OVERSHOOT * 2)).toEqual([MOTION.usual, 13.3]);
		expect(past(1)).toEqual([MOTION.usual, 0.8]);
	});

	it("is 1% to 16% by ones, and 8% until it is chosen", () => {
		expect(OVERSHOOTS).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
		expect(DEFAULTS.overshoot).toBe(8);
	});

	it("is as far for every tile of a bar, though one alone has little room", () => {
		applyMotion(false, 100, 16);
		bar.size = { left: 0, top: 0, width: 400, height: 56 };
		const play = before(el(bar), ".vp-tile", { onOne: true });
		// The last is a pixel from the end of the bar.
		const fresh = [40, 160, 359].map((left, i) => tool(`Tile ${i}`, left));
		for (const one of fresh) {
			one.size = { ...one.size, top: 8 };
			bar.append(one);
		}
		play();
		const sizes = fresh.map((one) => one.now!.frames[2].transform);
		expect(new Set(sizes).size).toBe(1);
		const [, by] = /scale\(([\d.]+)\)/.exec(String(sizes[0]))!;
		expect(Number(by)).toBeGreaterThan(1);
		expect(359 + 40 + 20 * (Number(by) - 1)).toBeLessThanOrEqual(400);
	});
});

describe("a press while something moves", () => {
	it("holds what it is on still, and sends the rest home", () => {
		vi.useFakeTimers();
		const [one, other] = [tool("Draw", 0), tool("Edit", 50)];
		bar.append(one);
		bar.append(other);
		come(el(one), { from: "top" });
		come(el(other), { from: "top" });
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

	it("is kept as a choice only where the device says otherwise", () => {
		const asks = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));
		asks(false);
		// Full, pressed where it is full already, goes on following the device.
		expect([motionChoice(false), motionChoice(true)]).toEqual([null, true]);
		asks(true);
		expect([motionChoice(false), motionChoice(true)]).toEqual([false, null]);
	});

	it("moves nothing", () => {
		applyMotion(true);
		const one = tool("Draw", 0);
		bar.append(one);
		come(el(one), { from: "left" });
		expect(inMotion()).toBe(false);
		expect(motionTime(200)).toBe(0);
	});

	it("is found by the search", () => {
		const all = settingsIn("editor", {
			hasProject: true,
			prefs: DEFAULTS,
			touch: false,
			roblox: false,
		});
		expect(all.find(({ id }) => id === "lessMotion")).toMatchObject({ tab: "motion" });
		for (const text of ["bounce", "spring", "click"])
			expect(findSettings(all, text)[0].setting.id, text).toBe("overshoot");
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

describe("Animation speed", () => {
	it("is 10% to 200% in tens, and as it is written to begin with", () => {
		expect(SPEEDS).toEqual(Array.from({ length: 20 }, (_, i) => (i + 1) * 10));
		expect(DEFAULTS.motionSpeed).toBe(100);
	});

	it("is twice as fast at 200%, and ten times slower at 10%", () => {
		const played = (percent: number) => {
			applyMotion(false, percent);
			const one = tool("Draw", 0);
			bar.append(one);
			come(el(one), { from: "left" });
			const { playbackRate = 1 } = one.now as unknown as { playbackRate?: number };
			settleMotion();
			return [playbackRate, motionTime(180)];
		};
		expect(played(200)).toEqual([2, 90]);
		expect(played(100)).toEqual([1, 180]);
		expect(played(10)).toEqual([0.1, 1800]);
	});

	it("is shown once a drag of its slider is let go of", () => {
		vi.useFakeTimers();
		const shows = vi.fn();
		whenLetGo(shows);
		expect(shows).toHaveBeenCalledTimes(1);
		pressDown(1, null);
		whenLetGo(shows);
		expect(shows).toHaveBeenCalledTimes(1);
		pressUp(1);
		vi.runAllTimers();
		expect(shows).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
	});
});

describe("the ring, which opens as a flower does", () => {
	it("opens all at once, about a pen that is down as well; with less motion it is there", () => {
		const root = new Fake("ring");
		const petals = Array.from({ length: 8 }, (_, i) => new Fake(`chip ${i}`));
		const [middle, word] = [new Fake("dot"), new Fake("Draw")];
		for (const one of [...petals, middle, word]) root.append(one);
		page.append(root);
		const flower = { root, petals, middle, words: [word], fills: 0.4 } as unknown as Flower;
		pressDown(1, null);
		bloom(flower);
		for (const one of petals)
			expect(one.now).toMatchObject({ duration: petals[0].now?.duration, state: "running" });
		// The names once there is room to read them; the chips themselves are solid.
		expect(word.now?.frames.map(({ opacity }) => opacity)).toEqual([0, 0, 1]);
		expect(JSON.stringify(petals[0].now?.frames)).not.toContain("opacity");
		settleMotion();
		applyMotion(true);
		bloom(flower);
		expect(inMotion()).toBe(false);
	});

	it("keeps its chips off the dot in the middle, and each in its own slice, at every moment", () => {
		for (const words of [
			{ width: 52, height: 40 },
			{ width: 90, height: 60 },
			{ width: 400, height: 90 },
		]) {
			const { r0 } = ringSize(words, 700);
			const fills = (MIDDLE / 2 + 2) / r0;
			const frames = bloomFrames(fills, "translate(-50%, -50%)", 0.12);
			const scale = (at: Keyframe) =>
				Number(/scale\(([\d.]+)\)/.exec(String(at.transform))?.[1] ?? 1);
			const [bud, past, open] = frames.petal.map(scale);
			expect([past, open]).toEqual([1.12, 1]);
			for (const at of frames.middle) {
				const petal = clicked(bud, past, open, Number(at.offset));
				expect((MIDDLE / 2) * scale(at), `${at.offset}`).toBeLessThan(r0 * petal);
			}
			expect(scale(frames.middle.at(-1)!)).toBe(1);
			// All about the one middle: nothing of a chip goes sideways, into its neighbour's slice.
			for (const at of frames.petal) expect(at.transform).toMatch(/^(?:scale\([\d.]+\)|none)$/);
		}
	});
});

describe("a frame", () => {
	it("cuts an edge only where something is cut, and leaves the others their shadow", () => {
		const natural = { left: 0, top: 0, right: 100, bottom: 200 };
		const [first] = framesOf({ from: { ...natural, bottom: 50 }, to: natural }, natural, {
			round: 8,
		});
		expect(first.clipPath).toBe("inset(-24px -24px 150px -24px round 8px)");
	});
});

describe("what is not seen", () => {
	/** Shown under the pointer or with the keyboard on it, so seen by whoever presses it; or no more than drawn. */
	const SEEN = [
		"button.tb.project-forget, button.tb.project-more",
		"button.tb.project-pin",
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
