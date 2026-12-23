/**
 * The host's place read into the 3D view (hostReader.ts): when it is asked
 * for and when what is held stands, what is drawn from what, one reading at
 * a time, and which answers to queued changes call for a reading. It was the
 * 3D view's own, where only a browser check reached it (the review of 18 Dec
 * 2026).
 */

import { describe, expect, it, vi } from "vitest";
import type { PlaceSame, PlaceTree } from "../src/app/api.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { hostReader } from "../src/extensions/placeEditor/app/hostReader.js";
import { type Drawn, DrawnScenes, drawnIn } from "../src/extensions/placeEditor/app/sceneDrawn.js";

const OUTLINE = { nodes: [], classes: [] } as unknown as PlaceOutline;
const tree = (stamp: string, file = "a.rbxl"): PlaceTree => ({
	file,
	stamp,
	outline: OUTLINE,
	scripts: {},
});
const unchanged = (stamp: string, file = "a.rbxl"): PlaceSame => ({
	file,
	stamp,
	scripts: {},
	unchanged: true,
});

/** Every promise the fakes made, answered. */
const done = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An answer given when the test says. */
function later<T>() {
	let give: (value: T) => void = () => undefined;
	let fail: (err: unknown) => void = () => undefined;
	const promise = new Promise<T>((resolve, reject) => {
		give = resolve;
		fail = reject;
	});
	return { promise, give, fail };
}

/** A reader over a host that answers from `host`, and all that was asked of it and shown. */
function reading() {
	const queue = { busy: false, asked: 0 };
	const host = {
		project: "p",
		/** `api.place`'s answer. */
		place: (): Promise<PlaceTree> => Promise.resolve(tree("v1")),
		/** `api.placeIfChanged`'s answer. */
		ifChanged: (known: string): Promise<PlaceTree | PlaceSame> => Promise.resolve(unchanged(known)),
		scene: (stamp: string): Promise<Drawn["scene"]> =>
			Promise.resolve({ of: stamp } as unknown as Drawn["scene"]),
	};
	/** Each request made, in order. */
	const asked: string[] = [];
	const scenes = new DrawnScenes(async () => undefined);
	const shown: { stamp: string; from: string | null }[] = [];
	scenes.show = (next, from) => shown.push({ stamp: next.stamp, from: from?.stamp ?? null });
	scenes.waits = () => queue.busy;
	const problems: string[] = [];
	let hostShown = 0;
	const reader = hostReader({
		project: () => host.project,
		busy: () => queue.busy,
		asked: () => queue.asked,
		scenes,
		showHost: () => {
			hostShown++;
		},
		placeIfChanged: (known, outline) => {
			asked.push(`ifChanged ${known}${outline === OUTLINE ? " +outline" : ""}`);
			return host.ifChanged(known);
		},
		place: () => {
			asked.push("place");
			return host.place();
		},
		placeScene: (stamp, since) => {
			asked.push(`scene ${stamp}${since ? ` since ${since.stamp}` : ""}`);
			return host.scene(stamp);
		},
		setProblem: (problem) => problems.push(problem),
	});
	return { reader, queue, host, asked, scenes, shown, problems, hostShown: () => hostShown };
}

/** The same, with the place read once: `v1` held and shown. */
async function held() {
	const all = reading();
	all.reader.run("changed", null);
	await done();
	all.asked.length = 0;
	all.shown.length = 0;
	return all;
}

describe("the host's place read into the view", () => {
	it("is asked for whole the first time, and drawn from nothing", async () => {
		const { reader, asked, scenes, shown, hostShown, problems } = reading();
		reader.run("changed", null);
		await done();
		expect(asked).toEqual(["place", "scene v1"]);
		expect(shown).toEqual([{ stamp: "v1", from: null }]);
		expect(scenes.current).toMatchObject({ file: "a.rbxl", stamp: "v1", outline: OUTLINE });
		expect(hostShown()).toBe(0);
		expect(problems).toEqual([]);
	});

	it("is not read while changes wait their turn", async () => {
		const { reader, queue, asked, shown, hostShown } = await held();
		queue.busy = true;
		for (const how of ["changed", "settled", "whole"] as const) reader.run(how, null);
		await done();
		expect(asked).toEqual([]);
		expect(shown).toEqual([]);
		expect(hostShown()).toBe(0);
	});

	it("lets a reading go when a change is queued meanwhile", async () => {
		// Queued before anything is asked: nothing is.
		const early = await held();
		early.reader.run("settled", "v1");
		early.queue.asked++;
		await done();
		expect(early.asked).toEqual([]);
		expect(early.hostShown()).toBe(0);

		// Queued while the host's answer is on its way: what it finds the same is not acted on.
		const same = await held();
		const answer = later<PlaceSame>();
		same.host.ifChanged = () => answer.promise;
		same.reader.run("settled", null);
		await done();
		same.queue.asked++;
		answer.give(unchanged("v1"));
		await done();
		expect(same.hostShown()).toBe(0);

		// Queued while the scene is on its way: it is not drawn.
		const late = await held();
		late.host.ifChanged = async () => tree("v2");
		const scene = later<Drawn["scene"]>();
		late.host.scene = () => scene.promise;
		late.reader.run("changed", null);
		await done();
		expect(late.asked).toEqual(["ifChanged v1 +outline", "scene v2 since v1"]);
		late.queue.asked++;
		scene.give({} as Drawn["scene"]);
		await done();
		expect(late.scenes.current?.stamp).toBe("v1");
		expect(late.shown).toEqual([]);
	});

	it("asks nothing for a version it holds already", async () => {
		const { reader, asked, shown, hostShown } = await held();
		reader.run("changed", "v1");
		await done();
		expect(asked).toEqual([]);
		expect(hostShown()).toBe(0);
		// The last answer of a run: what was shown ahead of the place gives way.
		reader.run("settled", "v1");
		await done();
		expect(asked).toEqual([]);
		expect(shown).toEqual([]);
		expect(hostShown()).toBe(1);
	});

	it("shows the scene held, and not the host's place again, where the view has not been given it", async () => {
		const { reader, queue, scenes, asked, shown, hostShown } = await held();
		// A change's answer carried `v2` while another waited: held, not shown.
		queue.busy = true;
		await scenes.draw(scenes.current, { ...(scenes.current as Drawn), stamp: "v2" });
		expect(shown).toEqual([]);
		queue.busy = false;
		reader.run("settled", "v2");
		await done();
		expect(asked).toEqual([]);
		expect(shown).toEqual([{ stamp: "v2", from: "v1" }]);
		expect(hostShown()).toBe(0);
	});

	it("draws nothing again where the host says the place is the same", async () => {
		const { reader, asked, shown, hostShown } = await held();
		reader.run("changed", null);
		await done();
		expect(asked).toEqual(["ifChanged v1 +outline"]);
		expect(hostShown()).toBe(0);
		// A version named that is not the one held is asked about all the same.
		reader.run("settled", "v0");
		await done();
		expect(asked).toEqual(["ifChanged v1 +outline", "ifChanged v1 +outline"]);
		expect(shown).toEqual([]);
		expect(hostShown()).toBe(1);
	});

	it("asks for the place whole where the same version is of another file", async () => {
		const { reader, host, asked, scenes, shown } = await held();
		host.ifChanged = async () => unchanged("v1", "b.rbxl");
		host.place = async () => tree("v1", "b.rbxl");
		reader.run("changed", null);
		await done();
		// Nothing kept of the other file's scene.
		expect(asked).toEqual(["ifChanged v1 +outline", "place", "scene v1"]);
		expect(scenes.current?.file).toBe("b.rbxl");
		expect(shown).toEqual([{ stamp: "v1", from: "v1" }]);
	});

	it("asks what changed since the scene held, and draws from it", async () => {
		const { reader, host, asked, scenes, shown, hostShown } = await held();
		host.ifChanged = async () => tree("v2");
		reader.run("settled", null);
		await done();
		expect(asked).toEqual(["ifChanged v1 +outline", "scene v2 since v1"]);
		expect(scenes.current).toMatchObject({ file: "a.rbxl", stamp: "v2", scene: { of: "v2" } });
		expect(shown).toEqual([{ stamp: "v2", from: "v1" }]);
		expect(hostShown()).toBe(0);
	});

	it("draws nothing again where the place answered is the version held", async () => {
		const { reader, host, asked, shown, hostShown } = await held();
		host.ifChanged = async () => tree("v1");
		reader.run("changed", null);
		await done();
		reader.run("settled", null);
		await done();
		expect(asked).toEqual(["ifChanged v1 +outline", "ifChanged v1 +outline"]);
		expect(shown).toEqual([]);
		expect(hostShown()).toBe(1);
	});

	it("reads it whole after a refusal: every row again, nothing kept, the same version or not", async () => {
		const { reader, asked, scenes, shown, hostShown } = await held();
		const before = scenes.current;
		// The version it holds, named: read all the same.
		reader.run("whole", "v1");
		await done();
		expect(asked).toEqual(["place", "scene v1"]);
		expect(scenes.current).not.toBe(before);
		expect(shown).toEqual([{ stamp: "v1", from: "v1" }]);
		expect(hostShown()).toBe(0);
	});

	it("says the project has no place file", async () => {
		const { reader, host, asked, problems } = reading();
		host.place = async () => ({ file: null });
		reader.run("changed", null);
		await done();
		expect(asked).toEqual(["place"]);
		expect(problems).toEqual(["The project has no place file."]);
	});
});

describe("two projects with the same place, byte for byte", () => {
	it("each draw it in their own view, though its version is the one drawn before", async () => {
		const given: string[] = [];
		const open = async (held: ReturnType<typeof drawnIn<string>> | null, view: string) => {
			const drawn = drawnIn(held, view);
			drawn.scenes.show = (next) => given.push(`${view} ${next.stamp}`);
			const reader = hostReader({
				project: () => view,
				busy: () => false,
				asked: () => 0,
				scenes: drawn.scenes,
				showHost: () => undefined,
				placeIfChanged: async (known) => unchanged(known),
				place: async () => tree("same"),
				placeScene: async () => ({}) as Drawn["scene"],
				setProblem: (problem) => given.push(problem),
			});
			reader.run("changed", null);
			await vi.waitFor(() => expect(given.at(-1)).toBe(`${view} same`));
			reader.close();
			return drawn;
		};
		const first = await open(null, "original");
		const second = await open(first, "copy");
		await open(second, "original again");
		expect(given).toEqual(["original same", "copy same", "original again same"]);
		// The same view keeps what it drew.
		expect(drawnIn(second, "copy")).toBe(second);
	});
});

describe("one reading at a time", () => {
	it("reads once more after, for the most asked meanwhile and the later version", async () => {
		const { reader, host, asked, hostShown } = reading();
		const first = later<PlaceTree>();
		host.place = () => first.promise;
		reader.run("changed", null);
		// Settled outdoes changed, either way round; the version is the last one's.
		reader.run("changed", "v0");
		reader.run("settled", "v0");
		reader.run("changed", "v1");
		await done();
		expect(asked).toEqual(["place"]);
		first.give(tree("v1"));
		await done();
		// Once more, as settled with `v1`: held, so nothing asked, and the host's place shown.
		expect(asked).toEqual(["place", "scene v1"]);
		expect(hostShown()).toBe(1);
		// And no more after that.
		await done();
		expect(asked).toEqual(["place", "scene v1"]);
		expect(hostShown()).toBe(1);
	});

	it("reads whole after, where any asked for that", async () => {
		for (const order of [
			["settled", "whole", "changed"],
			["whole", "settled"],
			["changed", "whole"],
		] as const) {
			const { reader, host, asked, hostShown } = reading();
			const first = later<PlaceTree>();
			host.place = () => first.promise;
			reader.run("changed", null);
			await done();
			for (const how of order) reader.run(how, "v1");
			host.place = async () => tree("v1");
			first.give(tree("v1"));
			await done();
			expect(asked).toEqual(["place", "scene v1", "place", "scene v1"]);
			expect(hostShown()).toBe(0);
		}
	});

	it("reads what changed after, where that is all that was asked", async () => {
		const { reader, host, asked, hostShown } = reading();
		const first = later<PlaceTree>();
		host.place = () => first.promise;
		reader.run("settled", null);
		reader.run("changed", null);
		reader.run("changed", null);
		first.give(tree("v1"));
		await done();
		expect(asked).toEqual(["place", "scene v1", "ifChanged v1 +outline"]);
		expect(hostShown()).toBe(0);
	});

	it("says what went wrong, and still reads what was asked for meanwhile", async () => {
		const { reader, host, asked, shown, problems } = reading();
		const first = later<PlaceTree>();
		host.place = () => first.promise;
		reader.run("changed", null);
		await done();
		reader.run("changed", null);
		host.place = async () => tree("v1");
		first.fail(new Error("no answer"));
		await done();
		expect(problems).toEqual(["no answer"]);
		expect(asked).toEqual(["place", "place", "scene v1"]);
		expect(shown).toEqual([{ stamp: "v1", from: null }]);
	});

	it("says, draws and reads nothing once the view is gone", async () => {
		// An error after: not said, and what was asked for meanwhile is not read.
		const failed = reading();
		const first = later<PlaceTree>();
		failed.host.place = () => first.promise;
		failed.reader.run("changed", null);
		await done();
		failed.reader.run("whole", null);
		failed.reader.close();
		first.fail(new Error("no answer"));
		await done();
		expect(failed.problems).toEqual([]);
		expect(failed.asked).toEqual(["place"]);

		// An answer after: nothing asked of it, nothing drawn.
		const answered = reading();
		const answer = later<PlaceTree>();
		answered.host.place = () => answer.promise;
		answered.reader.run("changed", null);
		await done();
		answered.reader.close();
		answer.give(tree("v1"));
		await done();
		expect(answered.asked).toEqual(["place"]);
		expect(answered.scenes.current).toBeNull();
		expect(answered.shown).toEqual([]);
	});
});

describe("an answer to a queued change", () => {
	it("refused with something of it on screen: the place is read whole", async () => {
		const { reader, asked, hostShown } = await held();
		reader.heard({ project: "p", kind: "refused", stamp: "v1", ahead: true });
		await done();
		expect(asked).toEqual(["place", "scene v1"]);
		expect(hostShown()).toBe(0);
	});

	it("refused with nothing on screen, or the last of a run: read as settled, at its version", async () => {
		for (const kind of ["refused", "settled"] as const) {
			const { reader, asked, hostShown } = await held();
			reader.heard({ project: "p", kind, stamp: "v1", ahead: false });
			await done();
			// The version held: nothing asked, and the host's place stands.
			expect(asked).toEqual([]);
			expect(hostShown()).toBe(1);
			// No version an answer gave: the host is asked.
			reader.heard({ project: "p", kind, stamp: null });
			await done();
			expect(asked).toEqual(["ifChanged v1 +outline"]);
			expect(hostShown()).toBe(2);
		}
	});

	it("answered with more to come, or of another project: nothing is read", async () => {
		const { reader, asked, hostShown } = await held();
		reader.heard({ project: "p", kind: "answered", stamp: "v2" });
		reader.heard({ project: "q", kind: "settled", stamp: "v2" });
		reader.heard({ project: "q", kind: "refused", stamp: null, ahead: true });
		await done();
		expect(asked).toEqual([]);
		expect(hostShown()).toBe(0);
	});
});
