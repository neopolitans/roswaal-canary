/**
 * The place editor's view after a drag that was not made: back as it was,
 * and no longer taking itself for ahead of the place. A drag declined at
 * the first-change question, or not sent, has no answer from the place to
 * clear that by (the review of 18 Dec 2026).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";

/** A controller with a drag let go over a place at `v`, and what its mover answers. */
function dragged(answer: (stamp: string) => Promise<string | null>) {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	const c = new ViewportController(() => undefined);
	const none = () =>
		Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]));
	const place = {
		stamp: "v",
		outline: { nodes: [[0, "Part", -1, 0]], classes: ["Part"] },
		kinds: none(),
		translucent: none(),
	};
	const inside = c as unknown as {
		place: unknown;
		host: unknown;
		drag: unknown;
		ahead: boolean;
		showAhead(): number;
		endDrag(): Promise<void>;
	};
	inside.place = place;
	inside.host = place;
	const drag = () => ({
		items: [0],
		ids: new Set([0]),
		start: { byPivot: false },
		turn: [1, 0, 0, 0, 1, 0, 0, 0, 1],
		move: { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [4, 0, 0] },
		at: { x: 0, y: 0 },
		base: { place, words: new Map(), pivots: new Map() },
		moving: null,
	});
	inside.drag = drag();
	const sent: string[] = [];
	c.setMover(async (move) => {
		sent.push(move.stamp);
		return answer(move.stamp);
	});
	return { c, inside, place, sent, drag };
}

describe("the view after a drag let go", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("is ahead of the place while the drag is on its way, and stays so once made", async () => {
		let made = (_: string | null) => {};
		const { c, inside, sent } = dragged(() => new Promise((resolve) => (made = resolve)));
		const ended = inside.endDrag();
		expect(sent).toEqual(["v"]);
		expect(c.isAhead()).toBe(true);
		made("v.1");
		await ended;
		// Until the host's place arrives, which is the one that stands.
		expect(c.isAhead()).toBe(true);
		expect((inside.place as { stamp: string }).stamp).toBe("v.1");
	});

	it("is not ahead once the drag is declined or refused, and is back as it was", async () => {
		for (const answer of [async () => null, () => Promise.reject(new Error("refused"))]) {
			const { c, inside, place, sent } = dragged(answer);
			await inside.endDrag();
			expect(sent).toEqual(["v"]);
			expect(c.isAhead()).toBe(false);
			expect(inside.place).toBe(place);
		}
	});

	it("stays ahead where a step was shown ahead before the drag, or since", async () => {
		const before = dragged(async () => null);
		before.inside.showAhead();
		await before.inside.endDrag();
		expect(before.c.isAhead()).toBe(true);

		let refuse = (_: null) => {};
		const since = dragged(() => new Promise((resolve) => (refuse = resolve)));
		const ended = since.inside.endDrag();
		// An undo shown at once while the drag's request is on its way.
		since.inside.showAhead();
		refuse(null);
		await ended;
		expect(since.c.isAhead()).toBe(true);
	});
});
