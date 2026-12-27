/**
 * An Apple GPU's pipelines compiled one at a time (pipelineLine.ts): every
 * build waits for the one before it, and everything else is the device's own.
 */

import { describe, expect, it } from "vitest";
import {
	linedDevice,
	secondLines,
} from "../src/extensions/placeEditor/app/viewport/pipelineLine.js";

/** A device whose builds take `ms` each, counting how many are under way at once. */
function fakeDevice(ms: number) {
	let inFlight = 0;
	let most = 0;
	const order: string[] = [];
	const build = (name: string) =>
		new Promise<string>((done) => {
			most = Math.max(most, ++inFlight);
			setTimeout(() => {
				inFlight--;
				order.push(name);
				done(name);
			}, ms);
		});
	const device = {
		label: "fake",
		createRenderPipelineAsync: (d: { label: string }) => build(d.label),
		createComputePipelineAsync: (d: { label: string }) => build(d.label),
		createBuffer: (d: { size: number }) => ({ size: d.size }),
	} as unknown as GPUDevice;
	return { device, most: () => most, order };
}

describe("an Apple GPU's pipelines in a line", () => {
	it("builds one at a time, in the order asked, render and compute alike", async () => {
		const f = fakeDevice(5);
		const d = linedDevice(f.device, 1);
		const asked = ["a", "b", "c", "d", "e", "f"].map((label, i) =>
			i % 2
				? d.createComputePipelineAsync({ label } as unknown as GPUComputePipelineDescriptor)
				: d.createRenderPipelineAsync({ label } as unknown as GPURenderPipelineDescriptor),
		);
		const built = await Promise.all(asked);
		expect(built).toEqual(["a", "b", "c", "d", "e", "f"]);
		expect(f.most()).toBe(1);
		expect(f.order).toEqual(["a", "b", "c", "d", "e", "f"]);
	});

	it("has several lines for a second view, none longer than another needs to be", async () => {
		const f = fakeDevice(4);
		const d = linedDevice(f.device, 0, 3);
		const labels = Array.from({ length: 20 }, (_, i) => String(i));
		const built = await Promise.all(
			labels.map((label) =>
				d.createRenderPipelineAsync({ label } as unknown as GPURenderPipelineDescriptor),
			),
		);
		expect(built).toEqual(labels);
		expect(f.most()).toBe(3);
		expect([1, 4, 8, 12, 24, 64].map(secondLines)).toEqual([1, 1, 2, 3, 6, 6]);
	});

	it("goes on after a build that fails, and leaves the rest of the device alone", async () => {
		const f = fakeDevice(1);
		const failing = {
			...(f.device as unknown as Record<string, unknown>),
			createRenderPipelineAsync: (dsc: { label: string }) =>
				dsc.label === "bad"
					? Promise.reject(new Error("bad"))
					: f.device.createRenderPipelineAsync(dsc as never),
		} as unknown as GPUDevice;
		const d = linedDevice(failing, 1);
		const bad = d.createRenderPipelineAsync({
			label: "bad",
		} as unknown as GPURenderPipelineDescriptor);
		const good = d.createRenderPipelineAsync({
			label: "good",
		} as unknown as GPURenderPipelineDescriptor);
		await expect(bad).rejects.toThrow("bad");
		await expect(good).resolves.toBe("good");
		expect(d.label).toBe("fake");
		expect(d.createBuffer({ size: 4 } as GPUBufferDescriptor)).toEqual({ size: 4 });
	});
});
