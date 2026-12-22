/**
 * A start's assets wait for its shaders while the build goes on, and load
 * once it is done or has stopped getting anywhere (shadersFirst.ts).
 */

import { describe, expect, it } from "vitest";
import { shadersFirst } from "../src/extensions/placeEditor/app/viewport/shadersFirst.js";

/** A clock moved by hand, and what is waiting on it. */
function clock() {
	let t = 0;
	const due: { at: number; run: () => void }[] = [];
	return {
		now: () => t,
		wait: (run: () => void, ms: number) => due.push({ at: t + ms, run }),
		/** On by `ms`, running what comes due on the way. */
		async on(ms: number) {
			const end = t + ms;
			for (;;) {
				due.sort((a, b) => a.at - b.at);
				const next = due[0];
				if (!next || next.at > end) break;
				due.shift();
				t = next.at;
				next.run();
				await Promise.resolve();
			}
			t = end;
			await Promise.resolve();
		},
	};
}

describe("a start's assets after its shaders", () => {
	it("load as soon as the shaders are built", async () => {
		const c = clock();
		let built!: () => void;
		const ready = new Promise<void>((r) => {
			built = r;
		});
		let loaded = false;
		void shadersFirst(ready, () => 0, 20_000, c.now, c.wait).then(() => {
			loaded = true;
		});
		await c.on(3000);
		expect(loaded).toBe(false);
		built();
		await c.on(1);
		expect(loaded).toBe(true);
	});

	it("wait past twenty seconds while pipelines keep coming ready, as a cold cache's do", async () => {
		const c = clock();
		let last = 0;
		let loaded = false;
		void shadersFirst(new Promise<void>(() => undefined), () => last, 20_000, c.now, c.wait).then(() => {
			loaded = true;
		});
		// The M2 iPad's first start after an update: still finishing at 30 s.
		for (let s = 0; s < 45; s += 5) {
			await c.on(5000);
			last = c.now();
		}
		expect(loaded).toBe(false);
		// Then nothing more comes ready: twenty quiet seconds, and the assets load.
		await c.on(19_000);
		expect(loaded).toBe(false);
		await c.on(1500);
		expect(loaded).toBe(true);
	});

	it("load after twenty quiet seconds when the build is stuck, and when it fails", async () => {
		const c = clock();
		let loaded = false;
		void shadersFirst(new Promise<void>(() => undefined), () => 0, 20_000, c.now, c.wait).then(() => {
			loaded = true;
		});
		await c.on(19_000);
		expect(loaded).toBe(false);
		await c.on(1500);
		expect(loaded).toBe(true);
		let failed = false;
		void shadersFirst(Promise.reject(new Error("lost")), () => 0, 20_000, c.now, c.wait).then(
			() => {
				failed = true;
			},
		);
		await c.on(1);
		expect(failed).toBe(true);
	});
});
