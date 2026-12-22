/**
 * A video's frames read back from the GPU as NV12, for WebCodecs, without
 * the canvas: the WebGPU view draws each frame into a texture of the
 * video's size (setRecordTarget with a size), a compute pass turns the
 * frames asked for into NV12's bytes there, and they are copied to a
 * buffer mapped once the GPU is done, while the next frames are drawn.
 *
 * Safari made a VideoFrame from a WebGPU canvas, and read a canvas's
 * stream for MediaRecorder, about 3 times a second on an M2 iPad Pro at
 * rc.23, H.264 in hardware or not: reading the canvas is the step the two
 * share. NV12 is what a hardware H.264 encoder takes, so nothing is
 * converted on the CPU on the way, and a frame is a buffer of 1.5 bytes a
 * pixel, not 4.
 */

import type { CaptureSize } from "./capture.js";

/** GPUBufferUsage's and GPUMapMode's bits: not every host has the globals. */
const MAP_READ = 0x0001;
const COPY_SRC = 0x0004;
const COPY_DST = 0x0008;
const UNIFORM = 0x0040;
const STORAGE = 0x0080;
const COMPUTE = 0x4;
const MAP_MODE_READ = 0x0001;

/** Threads in a workgroup. */
const GROUP = 256;
/** Workgroups across before a second row of them: under every device's 65535. */
const GROUPS_ACROSS = 16_384;

/**
 * The frame's pixels as NV12, BT.709 in video range: Y for every pixel, then
 * U and V for each 2 × 2, interleaved. Each thread writes one 32-bit word:
 * four Y bytes, or two U, V pairs, little-endian, so a byte's place in the
 * buffer is its place in NV12. The frame's top row is NV12's first.
 * `size`: the video's width and height (even), and the threads in a row of
 * workgroups.
 */
export const NV12_WGSL = /* wgsl */ `
struct Size { width: u32, height: u32, across: u32, pad: u32 }
@group(0) @binding(0) var<uniform> size: Size;
@group(0) @binding(1) var frame: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> bytes: array<u32>;

fn rgbAt(i: u32) -> vec3f {
	return textureLoad(frame, vec2u(i % size.width, i / size.width), 0).rgb;
}

fn yOf(c: vec3f) -> u32 {
	return u32(clamp(round(16.0 + 219.0 * dot(c, vec3f(0.2126, 0.7152, 0.0722))), 0.0, 255.0));
}

/** One U, V pair: the mean of its 2 x 2 pixels. */
fn uvOf(s: u32) -> u32 {
	let half = size.width / 2u;
	let at = vec2u(s % half, s / half) * 2u;
	let c = (textureLoad(frame, at, 0).rgb + textureLoad(frame, at + vec2u(1u, 0u), 0).rgb
		+ textureLoad(frame, at + vec2u(0u, 1u), 0).rgb + textureLoad(frame, at + vec2u(1u, 1u), 0).rgb) * 0.25;
	let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
	let u = u32(clamp(round(128.0 + 224.0 * (c.b - y) / 1.8556), 0.0, 255.0));
	let v = u32(clamp(round(128.0 + 224.0 * (c.r - y) / 1.5748), 0.0, 255.0));
	return u | (v << 8u);
}

@compute @workgroup_size(${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
	let k = id.x + id.y * size.across;
	let pixels = size.width * size.height;
	let yWords = pixels / 4u;
	let pairs = pixels / 4u;
	if (k < yWords) {
		let p = k * 4u;
		bytes[k] = yOf(rgbAt(p)) | (yOf(rgbAt(p + 1u)) << 8u) | (yOf(rgbAt(p + 2u)) << 16u)
			| (yOf(rgbAt(p + 3u)) << 24u);
		return;
	}
	let s = (k - yWords) * 2u;
	if (s >= pairs) { return; }
	var word = uvOf(s);
	if (s + 1u < pairs) { word = word | (uvOf(s + 1u) << 16u); }
	bytes[k] = word;
}
`;

/** NV12's bytes for a frame `size` (even sides), and the words the pass writes. */
export function nv12Layout(size: CaptureSize): {
	/** Bytes of Y, where U and V begin. */
	uvAt: number;
	/** NV12's bytes: Y, then U and V at half the size each way. */
	bytes: number;
	/** 32-bit words written: the buffer's size is four times this. */
	words: number;
} {
	const pixels = size.width * size.height;
	const yWords = pixels / 4;
	const pairs = pixels / 4;
	return { uvAt: pixels, bytes: pixels + pairs * 2, words: yWords + Math.ceil(pairs / 2) };
}

/** Workgroups for `words`, in rows of GROUPS_ACROSS at most: [x, y]. */
export function nv12Groups(words: number): [number, number] {
	const groups = Math.max(1, Math.ceil(words / GROUP));
	const x = Math.min(groups, GROUPS_ACROSS);
	return [x, Math.ceil(groups / x)];
}

/** VideoFrame's init for NV12 bytes read back here: BT.709, video range, as the pass writes them. */
export function nv12Init(size: CaptureSize, timestamp: number): VideoFrameBufferInit {
	return {
		format: "NV12",
		codedWidth: size.width,
		codedHeight: size.height,
		timestamp,
		layout: [
			{ offset: 0, stride: size.width },
			{ offset: nv12Layout(size).uvAt, stride: size.width },
		],
		colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false },
	};
}

/** Whether this browser makes a VideoFrame from NV12's bytes. */
export function makesNv12Frames(): boolean {
	if (typeof VideoFrame === "undefined") return false;
	try {
		new VideoFrame(new Uint8Array(6), nv12Init({ width: 2, height: 2 }, 0)).close();
		return true;
	} catch {
		return false;
	}
}

/** Frames read back at once at most: more waiting, and the frame asked for is let go. */
export const READS_AT_ONCE = 3;

/**
 * Reads frames back as NV12. The controller asks for the frame it is about
 * to draw (`ask`) where `free`; the view, drawing it, adds the pass and the
 * copy to its commands (`encode`) and calls what that returns once they are
 * sent. `deliver` hears each frame's bytes in the order asked, with the
 * time asked for and the milliseconds from sent to read: the bytes are the
 * mapped buffer's, good only until it returns.
 */
export class Nv12Reader {
	private asked: number | null = null;
	private gpu: {
		device: GPUDevice;
		pipeline: GPUComputePipeline;
		layout: GPUBindGroupLayout;
		uniform: GPUBuffer;
		storage: GPUBuffer;
	} | null = null;
	private slots: { buffer: GPUBuffer; busy: boolean }[] = [];
	private chain: Promise<void> = Promise.resolve();
	private gone = false;
	private readonly layoutOf: ReturnType<typeof nv12Layout>;

	constructor(
		readonly size: CaptureSize,
		private readonly deliver: (bytes: Uint8Array, at: number, readMs: number) => void,
		private readonly most = READS_AT_ONCE,
	) {
		if (size.width % 2 || size.height % 2 || size.width < 2 || size.height < 2)
			throw new Error("NV12 needs even sides");
		this.layoutOf = nv12Layout(size);
	}

	/** Whether a frame asked for now could be read: fewer than `most` still being read. */
	free(): boolean {
		return !this.gone && this.slots.filter((s) => s.busy).length < this.most;
	}

	/** The next frame drawn is read, as the frame of `at` (ms). */
	ask(at: number): void {
		if (!this.gone) this.asked = at;
	}

	/** Frames asked for and not yet drawn: none once drawn or dropped. */
	pending(): boolean {
		return this.asked !== null;
	}

	/**
	 * The frame `frame` (at least the video's size) read, where one was asked
	 * for: the pass and the copy into `encoder`. What to call once the
	 * commands are submitted, or null with nothing asked or no room.
	 */
	encode(device: GPUDevice, encoder: GPUCommandEncoder, frame: GPUTexture): (() => void) | null {
		const at = this.asked;
		this.asked = null;
		if (at === null || this.gone) return null;
		const { width, height } = this.size;
		if (frame.width < width || frame.height < height) return null;
		const gpu = this.setUp(device);
		let slot = this.slots.find((s) => !s.busy);
		if (!slot) {
			if (this.slots.length >= this.most) return null;
			slot = {
				buffer: device.createBuffer({
					label: "video frame read",
					size: this.layoutOf.words * 4,
					usage: MAP_READ | COPY_DST,
				}),
				busy: false,
			};
			this.slots.push(slot);
		}
		const [gx, gy] = nv12Groups(this.layoutOf.words);
		device.queue.writeBuffer(gpu.uniform, 0, new Uint32Array([width, height, gx * GROUP, 0]));
		const pass = encoder.beginComputePass({ label: "video frame NV12" });
		pass.setPipeline(gpu.pipeline);
		pass.setBindGroup(
			0,
			device.createBindGroup({
				layout: gpu.layout,
				entries: [
					{ binding: 0, resource: { buffer: gpu.uniform } },
					{ binding: 1, resource: frame.createView() },
					{ binding: 2, resource: { buffer: gpu.storage } },
				],
			}),
		);
		pass.dispatchWorkgroups(gx, gy);
		pass.end();
		encoder.copyBufferToBuffer(gpu.storage, 0, slot.buffer, 0, this.layoutOf.words * 4);
		slot.busy = true;
		const taken = slot;
		return () => {
			const sent = performance.now();
			const mapped = taken.buffer.mapAsync(MAP_MODE_READ);
			// In the order asked, however the maps come back.
			this.chain = this.chain
				.then(() => mapped)
				.then(
					() => {
						try {
							if (!this.gone)
								this.deliver(
									new Uint8Array(taken.buffer.getMappedRange(0, this.layoutOf.words * 4)),
									at,
									performance.now() - sent,
								);
						} finally {
							taken.buffer.unmap();
						}
					},
					() => undefined,
				)
				.catch(() => undefined)
				.finally(() => {
					taken.busy = false;
					if (this.gone) taken.buffer.destroy();
				});
		};
	}

	/** Once every frame sent has been delivered. */
	drain(): Promise<void> {
		return this.chain;
	}

	/** Nothing more is read, and its buffers are let go once their reads are over. */
	destroy(): void {
		this.gone = true;
		this.asked = null;
		for (const s of this.slots) if (!s.busy) s.buffer.destroy();
		this.gpu?.uniform.destroy();
		this.gpu?.storage.destroy();
		this.gpu = null;
	}

	private setUp(device: GPUDevice) {
		if (this.gpu?.device === device) return this.gpu;
		const module = device.createShaderModule({ label: "video frame NV12", code: NV12_WGSL });
		const layout = device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: COMPUTE, buffer: {} },
				{ binding: 1, visibility: COMPUTE, texture: { sampleType: "unfilterable-float" } },
				{ binding: 2, visibility: COMPUTE, buffer: { type: "storage" } },
			],
		});
		this.gpu = {
			device,
			layout,
			pipeline: device.createComputePipeline({
				label: "video frame NV12",
				layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
				compute: { module, entryPoint: "main" },
			}),
			uniform: device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST }),
			storage: device.createBuffer({
				label: "video frame NV12",
				size: this.layoutOf.words * 4,
				usage: STORAGE | COPY_SRC,
			}),
		};
		return this.gpu;
	}
}
