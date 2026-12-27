/**
 * What comes late, with nothing else going on in the view: a frame is asked
 * for when it is there to be seen. A sketch in a zip opened again was not
 * seen until the camera moved (27 Dec 2026).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { keptLine } from "../src/core/sketches/sketch.js";
import { writeSketch } from "../src/core/sketches/sketchFile.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import type { PencilLook } from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { PencilGpu } from "../src/extensions/placeEditor/app/viewport/pencilGpu.js";
import { type PlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";

/** What each project's sketch is read as, once it is let come. */
const reads = new Map<string, (text: string | null) => void>();
vi.mock("../src/extensions/placeEditor/app/sketches/sketchApi.js", () => ({
	keptByHost: (root: string) => ({
		read: () => new Promise<string | null>((come) => reads.set(root, come)),
		write: async () => "",
	}),
}));

const LINE: SketchLine = keptLine({
	...{ kind: "pencil", colour: "#000000", wide: 0.1, strong: 1 },
	points: new Float64Array([0, 0, 0, 0.5, 0, 4, 0, 0, 0.5, 0]),
} as SketchLine);
const SKETCH = writeSketch({
	pages: [
		{
			...{ id: 1, name: "In the place", hidden: false, paper: null },
			layers: [{ id: 2, name: "Lines", strong: 1, hidden: false, locked: false, lines: [LINE] }],
		},
	],
});

interface Inside {
	place: unknown;
	host: unknown;
	view: unknown;
	placeFile: string;
	placeProject: string;
	ownFrames: boolean;
	stillShot: boolean;
	redraw(still?: boolean): void;
	openBook(): void;
	showSketch(): void;
	drawOnce(now: number): void;
	setSuspended(on: boolean): void;
	updatePlace(place: unknown): void;
	drawPlace(): void;
	lookAtPace(): void;
	waitedFrames(n: number, budget: number, before?: () => void): Promise<number[]>;
}

let due: (() => void)[] = [];
/** Every frame asked for, and those they ask for. Answers how many there were. */
function drawn(): number {
	let n = 0;
	while (due.length > 0) {
		const now = due;
		due = [];
		for (const draw of now) draw();
		n++;
		if (n > 50) throw new Error("frames without end");
	}
	return n;
}
const come = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

let project = 0;
/** A controller with a view that says what sketch each of its frames had. */
function open() {
	const c = new ViewportController(() => undefined);
	const inside = c as unknown as Inside;
	const none = () =>
		Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]));
	inside.place = inside.host = {
		stamp: "v",
		outline: { nodes: [], classes: [] },
		...{ kinds: none(), translucent: none(), pivots: {} },
		lighting: { notes: [], post: { notDrawn: [] } },
	} as unknown as PlaceScene;
	const frames: number[] = [];
	// The rest of a frame is not what is asked here.
	inside.drawPlace = () => undefined;
	// It looks at the display's own pace once there is nothing to draw.
	inside.lookAtPace = () => undefined;
	const another = () => {
		let look: PencilLook | null = null;
		const own: Record<string, unknown> = {
			setPencil: (next: PencilLook | null) => {
				look = next;
			},
			animates: () => false,
			finished: async () => undefined,
		};
		inside.view = new Proxy(own, {
			get: (target, name) => (typeof name === "string" ? target[name] : undefined),
			has: () => true,
		});
		inside.drawOnce = () => {
			frames.push(look ? look.pages.length : 0);
		};
	};
	another();
	inside.placeFile = "place.rbxl";
	inside.placeProject = `/one-${project++}`;
	return { inside, frames, another, root: () => inside.placeProject };
}

beforeEach(() => {
	due = [];
	reads.clear();
	vi.stubGlobal("requestAnimationFrame", (draw: (now: number) => void) =>
		due.push(() => draw(performance.now())),
	);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
});
afterEach(() => vi.unstubAllGlobals());

describe("a sketch that is read once the view is at rest", () => {
	it("is drawn, by a frame of its own", async () => {
		const { inside, frames, root } = open();
		inside.openBook();
		await come();
		drawn();
		frames.length = 0;
		reads.get(root())?.(SKETCH);
		await come();
		expect(drawn()).toBeGreaterThan(0);
		expect(frames.at(-1)).toBe(1);
	});

	it("is given to a view made since, though the place is the same", async () => {
		const { inside, frames, another, root } = open();
		inside.openBook();
		reads.get(root())?.(SKETCH);
		await come();
		drawn();
		another();
		frames.length = 0;
		inside.openBook();
		expect(drawn()).toBeGreaterThan(0);
		expect(frames.at(-1)).toBe(1);
	});

	it("is the project's own, where its place has the name of the last one's", async () => {
		const { inside, frames, root } = open();
		inside.openBook();
		reads.get(root())?.(null);
		await come();
		drawn();
		inside.placeProject = `/one-${project++}`;
		inside.updatePlace(inside.place);
		reads.get(root())?.(SKETCH);
		await come();
		expect(drawn()).toBeGreaterThan(0);
		expect(frames.at(-1)).toBe(1);
	});
});

describe("a frame asked for while none is drawn", () => {
	it("is drawn after a measurement's, a screenshot's, or another view's turn", async () => {
		const { inside } = open();
		await inside.waitedFrames(2, 1000, () => inside.redraw());
		expect(drawn()).toBe(1);
		inside.setSuspended(true);
		inside.redraw();
		expect(drawn()).toBe(0);
		inside.setSuspended(false);
		expect(drawn()).toBe(1);
		// And none where nothing asked.
		await inside.waitedFrames(2, 1000);
		expect(drawn()).toBe(0);
	});
	it("is still drawn where it was due as they began", async () => {
		const { inside, frames } = open();
		inside.redraw();
		await inside.waitedFrames(1, 1000, () => {
			for (const draw of due.splice(0)) draw();
			frames.length = 0;
		});
		frames.length = 0;
		expect(drawn()).toBe(1);
		expect(frames).toHaveLength(1);
	});
});

describe("a sketch's pipelines", () => {
	it("ask for a frame once they are built, and not before", async () => {
		const built: (() => void)[] = [];
		const device = new Proxy(
			{},
			{
				get: (_, name) =>
					name === "createRenderPipelineAsync"
						? () => new Promise((done) => built.push(() => done({})))
						: () => ({}),
			},
		) as GPUDevice;
		const ready = vi.fn();
		const pencil = new PencilGpu(
			device,
			{ format: "bgra8unorm", samples: 1 },
			ready,
			() => undefined,
		);
		await come();
		expect([pencil.ready, ready.mock.calls.length]).toEqual([false, 0]);
		for (const done of built.splice(0, 3)) done();
		await come();
		expect(ready).not.toHaveBeenCalled();
		for (const done of built.splice(0)) done();
		await come();
		expect([pencil.ready, ready.mock.calls.length]).toEqual([true, 1]);
	});
});
