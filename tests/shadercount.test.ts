/** The card that says a view's shaders are being compiled: what is counted, and when it is there. */
import { describe, expect, it } from "vitest";

import { GpuMemory, trackedDevice } from "../src/extensions/placeEditor/app/viewport/gpuMemory.js";
import { linedDevice } from "../src/extensions/placeEditor/app/viewport/pipelineLine.js";
import {
	ShaderCount,
	type ShadersNow,
	ShaderWatch,
	shaderWords,
} from "../src/extensions/placeEditor/app/viewport/shaderCount.js";

const turn = () => new Promise<void>((done) => setTimeout(done, 0));

/** A device whose pipelines are built when told, or fail. */
function slowDevice() {
	const waiting: { build: () => void; fail: () => void }[] = [];
	const make = () =>
		new Promise((build, fail) =>
			waiting.push({ build: () => build({}), fail: () => fail(new Error("no")) }),
		);
	const device = {
		createRenderPipelineAsync: make,
		createComputePipelineAsync: make,
		createTexture: () => ({}),
		createBuffer: () => ({}),
	} as unknown as GPUDevice;
	return { device, waiting };
}
const desc = {} as GPURenderPipelineDescriptor & GPUComputePipelineDescriptor;

describe("the shaders counted", () => {
	it("are those asked for, done once built or failed", async () => {
		const { device, waiting } = slowDevice();
		const count = new ShaderCount();
		const seen = trackedDevice(device, new GpuMemory(), undefined, count);
		void seen.createRenderPipelineAsync(desc);
		seen.createComputePipelineAsync(desc).catch(() => undefined);
		expect(count.now()).toEqual({ made: 0, of: 2, share: 0 });
		waiting[0].build();
		await turn();
		expect(count.now().made).toBe(1);
		waiting[1].fail();
		await turn();
		expect(count.now()).toEqual({ made: 2, of: 2, share: 1 });
	});

	it("are all known at once where they are compiled one at a time", async () => {
		const { device, waiting } = slowDevice();
		const count = new ShaderCount();
		const lined = linedDevice(device, 0, 1, count);
		for (let i = 0; i < 3; i++) void lined.createRenderPipelineAsync(desc);
		await turn();
		expect(waiting.length).toBe(1);
		expect(count.now().of).toBe(3);
	});

	it("are told in words", () => {
		expect(shaderWords({ made: 12, of: 40, share: 0.3 })).toBe("Compiling shaders 12 of 40");
		expect(shaderWords({ made: null, of: null, share: 0.5 })).toBe("Compiling shaders 50%");
		expect(shaderWords({ made: null, of: null, share: null })).toBe("Compiling shaders");
	});
});

describe("when it is said", () => {
	const now = (): ShadersNow => ({ made: 1, of: 2, share: 0.5 });
	function watch() {
		const said: (ShadersNow | null)[] = [];
		const waits: (() => void)[] = [];
		const on = new ShaderWatch(
			(s) => said.push(s),
			() => new Promise<void>((done) => waits.push(done)),
		);
		const tick = async () => {
			for (const done of waits.splice(0)) done();
			await turn();
		};
		return { on, said, tick };
	}

	it("is not for shaders the browser kept", async () => {
		const { on, said, tick } = watch();
		void on.follow(Promise.resolve(), now, () => true);
		await turn();
		await tick();
		expect(said).toEqual([]);
	});

	it("is from a moment after the start until they are built", async () => {
		const { on, said, tick } = watch();
		let built = () => {};
		void on.follow(new Promise<void>((done) => (built = done)), now, () => true);
		await turn();
		expect(said).toEqual([]);
		await tick();
		expect(said).toEqual([now()]);
		built();
		await turn();
		await tick();
		expect(said.at(-1)).toBeNull();
	});

	it("goes on without a gap from the view's start to the place's own", async () => {
		const { on, said, tick } = watch();
		let begun = () => {};
		void on.follow(new Promise<void>((done) => (begun = done)), now, () => true);
		await tick();
		begun();
		void on.follow(new Promise(() => {}), now, () => true);
		await turn();
		await tick();
		await tick();
		expect(said.length).toBeGreaterThan(2);
		expect(said).not.toContain(null);
	});

	it("ends with its view", async () => {
		const { on, said, tick } = watch();
		let there = true;
		void on.follow(new Promise(() => {}), now, () => there);
		await tick();
		there = false;
		await tick();
		expect(said.at(-1)).toBeNull();
	});
});
