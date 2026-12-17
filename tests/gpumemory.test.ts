/**
 * The GPU memory estimate: a texture's and a buffer's bytes from how they
 * are made, sorted by what they are for, and taken off when destroyed.
 */

import { describe, expect, it } from "vitest";

import {
	canvasBytes,
	GpuMemory,
	gpuTextureKind,
	madeBy,
	memoryItemLines,
	memoryLabel,
	memoryLine,
	memoryParts,
	memoryText,
	SHADERS_KEPT,
	type ShaderLog,
	shaderErrors,
	shareText,
	textureBytes,
	trackedDevice,
	trackWebGl2,
	trackWebGpu,
} from "../src/extensions/placeEditor/app/viewport/gpuMemory.js";

const MB = 1024 * 1024;
const NL = String.fromCharCode(10);

describe("a texture's bytes", () => {
	it("counts each texel, layer, sample and mip level", () => {
		expect(textureBytes("rgba8unorm", 1024, 1024)).toBe(4 * MB);
		expect(textureBytes("rgba16float", 1024, 1024)).toBe(8 * MB);
		expect(textureBytes("depth32float", 2048, 2048, 4)).toBe(64 * MB);
		expect(textureBytes("bgra8unorm", 100, 100, 1, 1, 4)).toBe(160_000);
		// A full chain is about a third more than its top level.
		expect(
			textureBytes("rgba8unorm", 256, 256, 1, 9) / textureBytes("rgba8unorm", 256, 256),
		).toBeCloseTo(4 / 3, 2);
	});

	it("estimates the canvas's own buffers, and WebGL2's own MSAA", () => {
		expect(canvasBytes(1000, 500)).toBe(4_000_000);
		expect(canvasBytes(1000, 500, 4)).toBe(4_000_000 + 16_000_000);
	});

	it("says a size in KB or MB", () => {
		expect(memoryText(512)).toBe("1 KB");
		expect(memoryText(300 * 1024)).toBe("300 KB");
		expect(memoryText(2.25 * MB)).toBe("2.3 MB");
		expect(memoryText(1500 * MB)).toBe("1,500 MB");
	});
});

describe("what a WebGPU texture is for", () => {
	const RENDER = 0x10;
	const BIND = 0x04;
	const COPY_DST = 0x02;
	it("tells the sun's maps, the reflection cube, images and frame targets apart", () => {
		expect(
			gpuTextureKind({ size: [2048, 2048, 4], format: "depth32float", usage: RENDER | BIND }),
		).toBe("shadows");
		expect(
			gpuTextureKind({ size: [128, 128, 6], format: "rgba16float", usage: RENDER | BIND }),
		).toBe("reflections");
		expect(
			gpuTextureKind({ size: [512, 512], format: "rgba8unorm", usage: BIND | COPY_DST | RENDER }),
		).toBe("images");
		expect(
			gpuTextureKind({ size: { width: 800, height: 600 }, format: "bgra8unorm", usage: RENDER }),
		).toBe("frame");
		expect(gpuTextureKind({ size: [800, 600], format: "depth32float", usage: RENDER })).toBe(
			"frame",
		);
	});

	/**
	 * The frame and its depth are copied into (the held place), so their
	 * making alone said images; a Sky's six faces have six layers, so it said
	 * a reflection cube. Their labels say what they are.
	 */
	it("takes a kind its label says over how the texture is made", () => {
		const copied = BIND | COPY_DST | RENDER;
		expect(
			gpuTextureKind({
				size: [800, 600],
				format: "bgra8unorm",
				usage: copied,
				label: memoryLabel("frame", "the frame"),
			}),
		).toBe("frame");
		expect(
			gpuTextureKind({
				size: [800, 600],
				format: "depth32float",
				usage: 0x01 | COPY_DST,
				label: memoryLabel("frame", "the held place's depth"),
			}),
		).toBe("frame");
		expect(
			gpuTextureKind({
				size: [512, 512, 6],
				format: "rgba8unorm",
				usage: copied,
				label: memoryLabel("images", "the Sky's faces"),
			}),
		).toBe("images");
		// Any other label is a name alone.
		expect(
			gpuTextureKind({ size: [512, 512, 6], format: "rgba8unorm", usage: copied, label: "sky: x" }),
		).toBe("reflections");
		expect(
			gpuTextureKind({ size: [8, 8], format: "rgba8unorm", usage: copied, label: "the frame" }),
		).toBe("images");
	});
});

describe("counting a WebGPU device", () => {
	function fakeDevice() {
		return {
			createTexture: () => ({ destroy() {} }),
			createBuffer: () => ({ destroy() {} }),
		} as unknown as GPUDevice;
	}

	it("adds what it makes, by kind, and takes off what it destroys", () => {
		const memory = new GpuMemory();
		const device = fakeDevice();
		trackWebGpu(device, memory);
		const frame = device.createTexture({ size: [1024, 1024], format: "rgba8unorm", usage: 0x10 });
		device.createTexture({ size: [1024, 1024, 4], format: "depth32float", usage: 0x10 });
		device.createBuffer({ size: 3 * MB, usage: 0x20 | 0x08 });
		device.createBuffer({ size: 256, usage: 0x40 | 0x08 });
		expect(memory.use().kinds).toEqual([
			{ kind: "shadows", bytes: 16 * MB, count: 1 },
			{ kind: "frame", bytes: 4 * MB, count: 1 },
			{ kind: "meshes", bytes: 3 * MB, count: 1 },
			{ kind: "buffers", bytes: 256, count: 1 },
		]);
		frame.destroy();
		expect(memory.use().kinds.find((k) => k.kind === "frame")).toBeUndefined();
		expect(memory.use(1000).total).toBe(16 * MB + 3 * MB + 256 + 1000);
		// Copied into, but labelled a frame target: counted as one.
		const held = device.createTexture({
			size: [1024, 1024],
			format: "rgba8unorm",
			usage: 0x01 | 0x02,
			label: memoryLabel("frame", "the held place"),
		});
		expect(memory.use().kinds.find((k) => k.kind === "frame")).toEqual({
			kind: "frame",
			bytes: 4 * MB,
			count: 1,
		});
		held.destroy();
		expect(memory.use().kinds.find((k) => k.kind === "frame")).toBeUndefined();
	});

	it("counts each view's own on one shared device, the device left as it was", () => {
		class FakeDevice {
			label = "page";
			made = 0;
			createTexture() {
				this.made++;
				return { destroy() {} };
			}
			createBuffer() {
				this.made++;
				return { destroy() {} };
			}
			createSampler() {
				return { from: this.label };
			}
		}
		const shared = new FakeDevice();
		const own = shared.createTexture;
		const first = new GpuMemory();
		const second = new GpuMemory();
		const a = trackedDevice(shared as unknown as GPUDevice, first);
		const b = trackedDevice(shared as unknown as GPUDevice, second);
		a.createTexture({ size: [1024, 1024], format: "rgba8unorm", usage: 0x10 });
		b.createBuffer({ size: 256, usage: 0x40 });
		expect(first.use().total).toBe(4 * MB);
		expect(second.use().total).toBe(256);
		expect(shared.made).toBe(2);
		// Everything else is the device's own, called on it.
		expect((a.createSampler() as unknown as { from: string }).from).toBe("page");
		expect(a.label).toBe("page");
		expect(shared.createTexture).toBe(own);
		first.destroyAll();
		expect(first.use().total).toBe(0);
		expect(second.use().total).toBe(256);
	});

	it("destroys everything still held, once each, for a view going away", () => {
		const memory = new GpuMemory();
		let destroyed = 0;
		const device = {
			createTexture: () => ({ destroy: () => destroyed++ }),
			createBuffer: () => ({ destroy: () => destroyed++ }),
		} as unknown as GPUDevice;
		trackWebGpu(device, memory);
		const early = device.createTexture({ size: [64, 64], format: "rgba8unorm", usage: 0x10 });
		device.createTexture({ size: [64, 64], format: "rgba8unorm", usage: 0x10 });
		device.createBuffer({ size: 256, usage: 0x40 });
		early.destroy();
		memory.destroyAll();
		expect(destroyed).toBe(3);
		expect(memory.use().total).toBe(0);
	});
});

describe("counting a WebGL2 context", () => {
	/** As much of WebGL2 as the tracker patches, with its constants. */
	function fakeGl() {
		const made = () => ({});
		return {
			TEXTURE_2D: 0x0de1,
			TEXTURE_2D_ARRAY: 0x8c1a,
			TEXTURE_CUBE_MAP: 0x8513,
			TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
			TEXTURE_CUBE_MAP_NEGATIVE_Z: 0x851a,
			ARRAY_BUFFER: 0x8892,
			ELEMENT_ARRAY_BUFFER: 0x8893,
			UNIFORM_BUFFER: 0x8a11,
			createTexture: made,
			bindTexture() {},
			texStorage2D() {},
			texStorage3D() {},
			texImage2D() {},
			texSubImage2D() {},
			texSubImage3D() {},
			generateMipmap() {},
			deleteTexture() {},
			bindRenderbuffer() {},
			renderbufferStorage() {},
			renderbufferStorageMultisample() {},
			deleteRenderbuffer() {},
			bindBuffer() {},
			bufferData() {},
			deleteBuffer() {},
		} as unknown as WebGL2RenderingContext & Record<string, number>;
	}

	it("counts storage on whatever is bound, by kind, and takes off what it deletes", () => {
		const memory = new GpuMemory();
		const gl = fakeGl();
		trackWebGl2(gl, memory);
		const RGBA8 = 0x8058;
		const RGBA16F = 0x881a;
		const DEPTH32F = 0x8cac;
		// The sun's maps: a depth array.
		const sun = {} as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, sun);
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, DEPTH32F, 1024, 1024, 4);
		// The reflection cube: six faces, with mips.
		const cube = {} as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
		gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, RGBA16F, 128, 128);
		// The material textures: an array filled a layer at a time.
		const looks = {} as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, looks);
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, RGBA8, 256, 256, 2);
		(gl.texSubImage3D as (...a: unknown[]) => void)(
			gl.TEXTURE_2D_ARRAY,
			0,
			0,
			0,
			0,
			256,
			256,
			1,
			0,
			0,
			{},
		);
		// An image from a bitmap, mipmapped.
		const image = {} as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D, image);
		(gl.texImage2D as (...a: unknown[]) => void)(gl.TEXTURE_2D, 0, 0x1908, 0x1908, 0x1401, {
			width: 512,
			height: 512,
		});
		gl.generateMipmap(gl.TEXTURE_2D);
		// A part's vertices.
		const vertices = {} as WebGLBuffer;
		gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(1000), 0x88e4);

		const by = Object.fromEntries(memory.use().kinds.map((k) => [k.kind, k.bytes]));
		expect(by.shadows).toBe(16 * MB);
		expect(by.reflections).toBe(128 * 128 * 6 * 8);
		expect(by.images).toBe(256 * 256 * 2 * 4 + (512 * 512 * 4 * 4) / 3);
		expect(by.meshes).toBe(4000);

		gl.deleteTexture(sun);
		gl.deleteBuffer(vertices);
		const after = Object.fromEntries(memory.use().kinds.map((k) => [k.kind, k.bytes]));
		expect(after.shadows).toBeUndefined();
		expect(after.meshes).toBeUndefined();
	});

	/**
	 * As WebGPU's labels file them (memoryLabel): a Sky's six faces, an array
	 * filled from its images, among images; the frame and the held place's
	 * copies, stored and drawn or blitted into, among frame targets.
	 */
	it("files a Sky's faces as images and the frame's copies as frame targets, as WebGPU does", () => {
		const memory = new GpuMemory();
		const gl = fakeGl();
		trackWebGl2(gl, memory);
		const RGBA8 = 0x8058;
		const sky = {} as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, sky);
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, RGBA8, 64, 64, 6);
		(gl.texSubImage3D as (...a: unknown[]) => void)(
			gl.TEXTURE_2D_ARRAY,
			0,
			0,
			0,
			0,
			64,
			64,
			1,
			0,
			0,
			{},
		);
		const held = {} as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D, held);
		gl.texStorage2D(gl.TEXTURE_2D, 1, RGBA8, 800, 600);
		const by = Object.fromEntries(memory.use().kinds.map((k) => [k.kind, k.bytes]));
		expect(by).toEqual({ images: 64 * 64 * 6 * 4, frame: 800 * 600 * 4 });
	});
});

describe("saying it", () => {
	it("lists the total, then each kind, largest first, in a report", () => {
		const use = {
			total: 20 * MB,
			kinds: [
				{ kind: "shadows" as const, bytes: 16 * MB, count: 1 },
				{ kind: "canvas" as const, bytes: 4 * MB, count: 1 },
			],
		};
		expect(memoryLine(use)).toBe(
			"GPU memory (estimate): 20 MB (Shadow and sky maps 16 MB, Canvas (estimated) 4.0 MB)",
		);
	});

	/**
	 * The panel's bar: its parts in the kinds' own order, not by size, so a
	 * part keeps its place and colour as the amounts change; none for a kind
	 * holding nothing.
	 */
	it("splits the bar in the kinds' order, each with its share", () => {
		const use = {
			total: 40 * MB,
			kinds: [
				{ kind: "shadows" as const, bytes: 20 * MB, count: 3 },
				{ kind: "images" as const, bytes: 10 * MB, count: 40 },
				{ kind: "frame" as const, bytes: 10 * MB, count: 5 },
				{ kind: "meshes" as const, bytes: 0, count: 0 },
			],
		};
		expect(memoryParts(use)).toEqual([
			{ kind: "frame", bytes: 10 * MB, share: 0.25 },
			{ kind: "shadows", bytes: 20 * MB, share: 0.5 },
			{ kind: "images", bytes: 10 * MB, share: 0.25 },
		]);
		expect(memoryParts({ total: 0, kinds: [] })).toEqual([]);
		expect(shareText(0.25)).toBe("25%");
		expect(shareText(0.004)).toBe("under 1%");
		expect(shareText(0)).toBe("0%");
	});
});

describe("the memory list", () => {
	it("names what made a texture from Safari's, Chrome's and Firefox's stacks", () => {
		const safari = [
			"madeBy@https://canary.roswaal.app/assets/place-abc.js:1:2",
			"createTexture@https://canary.roswaal.app/assets/place-abc.js:3:4",
			"@https://canary.roswaal.app/assets/place-abc.js:5:6",
			"map@[native code]",
			"makeSkyMaps@https://canary.roswaal.app/assets/place-abc.js:7:8",
		].join(NL);
		// Safari's stack has no "Error" line: its first is madeBy's own frame.
		expect(madeBy(safari)).toBe("makeSkyMaps");
		const chrome = [
			"Error",
			"    at madeBy (https://canary.roswaal.app/assets/place-abc.js:1:2)",
			"    at Object.createTexture (https://canary.roswaal.app/assets/place-abc.js:3:4)",
			"    at https://canary.roswaal.app/assets/place-abc.js:5:6",
			"    at Array.map (<anonymous>)",
			"    at WebGpuView.makeSunMaps (https://canary.roswaal.app/assets/place-abc.js:7:8)",
		].join(NL);
		expect(madeBy(chrome)).toBe("makeSunMaps");
		expect(madeBy(["Error", "    at https://x/a.js:1:2"].join(NL))).toBe("");
	});

	it("keeps each texture's maker, format and size, alike ones together, the largest first", () => {
		const memory = new GpuMemory();
		memory.add({}, "shadows", 100, { name: "makeSkyMaps", what: "depth32float 1024×1024×25" });
		memory.add({}, "frame", 30, { name: "init", what: "r8unorm 184×184×128" });
		memory.add({}, "frame", 30, { name: "init", what: "r8unorm 184×184×128" });
		memory.add({}, "buffers", 5, { name: "", what: "buffer" });
		const use = memory.use(10);
		expect(use.items).toEqual([
			{
				kind: "shadows",
				name: "makeSkyMaps",
				what: "depth32float 1024×1024×25",
				count: 1,
				bytes: 100,
			},
			{ kind: "frame", name: "init", what: "r8unorm 184×184×128", count: 2, bytes: 60 },
			{ kind: "canvas", name: "canvas", what: "estimated", count: 1, bytes: 10 },
			{ kind: "buffers", name: "", what: "buffer", count: 1, bytes: 5 },
		]);
		const lines = memoryItemLines(use, 2);
		expect(lines[0]).toBe("GPU memory, each (largest first):");
		expect(lines[2]).toContain("init · r8unorm 184×184×128 ×2");
		expect(lines[3]).toContain("2 more, smaller");
	});
});

/**
 * Safari's WebGPU says "Invalid CommandEncoder" for a frame that used a
 * shader that did not compile: the view keeps each module it made, and asks
 * them why only once a frame is refused.
 */
describe("what the view's device keeps for a refused frame", () => {
	it("keeps each shader module with its code, asks nothing as it is made, and names the line of an error", async () => {
		let asked = 0;
		const device = {
			createTexture: () => ({}),
			createBuffer: () => ({}),
			createShaderModule: () => ({
				getCompilationInfo: async () => {
					asked++;
					return {
						messages: [
							{ type: "warning", lineNum: 1, linePos: 1, message: "unused" },
							{ type: "error", lineNum: 2, linePos: 9, message: "unresolved value 'tint'" },
						],
					};
				},
			}),
			createRenderPipelineAsync: () => Promise.resolve({ pipe: true }),
		};
		const log: ShaderLog = [];
		const d = trackedDevice(device as unknown as GPUDevice, new GpuMemory(), log);
		d.createShaderModule({ code: "fn a() {}\n  let x = tint * 2.0;\n" });
		await new Promise((r) => setTimeout(r, 0));
		expect(log).toHaveLength(1);
		expect(asked).toBe(0);
		// A pipeline's promise is the device's own: nothing waits on another step.
		expect(d.createRenderPipelineAsync).not.toBe(undefined);
		expect(await shaderErrors(log)).toEqual([
			"Shader error at line 2:9: unresolved value 'tint' | let x = tint * 2.0;",
		]);
		expect(asked).toBe(1);
		// Only the latest are kept.
		for (let i = 0; i < SHADERS_KEPT + 10; i++) d.createShaderModule({ code: `fn f${i}() {}` });
		expect(log).toHaveLength(SHADERS_KEPT);
		expect(log.at(-1)?.code).toBe(`fn f${SHADERS_KEPT + 9}() {}`);
	});
});
