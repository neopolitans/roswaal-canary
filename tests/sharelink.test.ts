import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen, sender } from "../src/app/share/link.js";
import { openAll, opener, sealed } from "../src/core/shareWire.js";

const joined = (value: unknown) => new Uint8Array(Buffer.concat(sealed(value)));

describe("Share View's messages on the way", () => {
	it("arrive as they were, however they are cut", () => {
		const all = [{ a: 1 }, { run: new Float32Array([1, 2, 3]), b: [null, "x"] }, 7];
		const bytes = new Uint8Array(Buffer.concat(all.map(joined)));
		for (const size of [1, 3, 7, 1000]) {
			const got: unknown[] = [];
			const open = opener((value) => got.push(value), 1e6);
			for (let at = 0; at < bytes.length; at += size) open(bytes.subarray(at, at + size));
			expect(got).toEqual(all);
		}
	});
	it("are refused where one is longer than it may be, or is none", () => {
		expect(() => openAll(joined({ a: "x".repeat(500) }), 100)).toThrow(/too large/);
		expect(() => openAll(new Uint8Array([4, 0, 0, 0, 1, 2, 3, 4]), 100)).toThrow();
	});
});

describe("a stream that is listened to", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
	/** A server whose streams a test writes on. */
	const server = () => {
		const streams: ReadableStreamDefaultController<Uint8Array>[] = [];
		const state = { status: 200 };
		vi.stubGlobal("fetch", async (_: string, { signal }: RequestInit) => {
			if (state.status === 0) throw new TypeError("no network");
			if (state.status !== 200) return new Response("{}", { status: state.status });
			return new Response(
				new ReadableStream<Uint8Array>({
					start(stream) {
						streams.push(stream);
						signal?.addEventListener("abort", () => stream.error(new Error("aborted")));
					},
				}),
			);
		});
		return { streams, state };
	};

	it("comes back after it broke off, and after a silence", async () => {
		const { streams } = server();
		const [got, is]: [unknown[], string[]] = [[], []];
		const link = listen(
			"/x",
			{},
			(value) => got.push(value),
			(now) => is.push(now),
		);
		await vi.advanceTimersByTimeAsync(1);
		streams[0].enqueue(joined("one"));
		await vi.advanceTimersByTimeAsync(1);
		streams[0].close();
		await vi.advanceTimersByTimeAsync(1000);
		expect(is).toEqual(["open", "lost", "open"]);
		streams[1].enqueue(joined("two"));
		// Somebody is there while they say so; a line gone dead says nothing, and never that it ended.
		for (let i = 0; i < 5; i++) {
			await vi.advanceTimersByTimeAsync(4000);
			streams[1].enqueue(new Uint8Array(4));
		}
		expect(streams).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(14_000);
		expect(streams).toHaveLength(3);
		expect(got).toEqual(["one", "two"]);
		link.stop();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(streams).toHaveLength(3);
	});

	it("tries on while nobody answers, and at once as the device wakes; and stops where it is let go", async () => {
		const { streams, state } = server();
		state.status = 0;
		const is: string[] = [];
		const link = listen(
			"/x",
			{},
			() => undefined,
			(now, status) => is.push(`${now}${status ?? ""}`),
		);
		await vi.advanceTimersByTimeAsync(3000);
		expect(is.length).toBeGreaterThan(2);
		state.status = 503;
		await vi.advanceTimersByTimeAsync(3000);
		state.status = 200;
		link.wake();
		await vi.advanceTimersByTimeAsync(1);
		expect(streams).toHaveLength(1);
		state.status = 401;
		streams[0].close();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(is.at(-1)).toBe("over401");
	});
});

describe("what is said", () => {
	afterEach(() => vi.unstubAllGlobals());
	it("goes in order, together where it waits, and of a camera's places the last alone", async () => {
		const posts: unknown[][] = [];
		const free: (() => void)[] = [];
		vi.stubGlobal("fetch", async (_: string, { body }: { body: Blob }) => {
			posts.push(openAll(new Uint8Array(await body.arrayBuffer()), 1e6));
			await new Promise<void>((resolve) => free.push(resolve));
			return new Response(null, { status: 204 });
		});
		const say = sender("/x", {});
		say("a");
		say("eye 1", "eye");
		say("b");
		say("eye 2", "eye");
		say("c");
		await vi.waitFor(() => expect(free).toHaveLength(1));
		free[0]();
		await vi.waitFor(() => expect(posts).toHaveLength(2));
		expect(posts).toEqual([["a"], ["b", "eye 2", "c"]]);
	});
});
