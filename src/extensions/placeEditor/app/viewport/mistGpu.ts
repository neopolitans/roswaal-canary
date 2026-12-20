/**
 * A MistEffect on WebGPU (mist.ts says what it is): the wisps' noise, the
 * uniform, and one pipeline for each count of samples a pixel, which lays
 * the mist over the frame with one full-screen triangle, reading the
 * place's depth. The view ends the place's pass once its see-through parts
 * are in, draws this in a pass of its own (`draw`), and takes the place's
 * pass up again for the beams and particles (webgpu.ts's mistOver).
 */

import type { LightingParams, MistSettings } from "../../core/lighting.js";
import {
	MIST_BLOCK,
	MIST_DEPTH_REVERSED,
	MIST_NOISE_SIZE,
	mistBlock,
	mistMoves,
	mistNoiseLevels,
	mistShaderWgsl,
} from "./mist.js";

const TEXTURE = { COPY_DST: 0x02, TEXTURE_BINDING: 0x04 } as const;
const BUFFER = { COPY_DST: 0x08, UNIFORM: 0x40 } as const;

/** Builds away from the frame, as the view's buildLater does: once for each key. */
export type BuildLater = <T>(key: string, make: () => Promise<T>, done: (built: T) => void) => void;

export class MistGpu {
	private readonly uniform: GPUBuffer;
	private readonly sampler: GPUSampler;
	private readonly noise: GPUTexture;
	private readonly pipes = new Map<number, GPURenderPipeline>();
	/** The last group made, and what it was made for: the depth changes with the view's size. */
	private group: { depth: GPUTexture; pipe: GPURenderPipeline; group: GPUBindGroup } | null = null;
	/** When the wisps' clock began, performance.now(): tests set it. */
	from = performance.now();
	/** Passes drawn: for tests. */
	drawn = 0;

	constructor(
		private readonly device: GPUDevice,
		private readonly format: GPUTextureFormat,
	) {
		const d = device;
		this.uniform = d.createBuffer({
			size: MIST_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
			label: "MistEffect's uniform",
		});
		this.sampler = d.createSampler({
			addressModeU: "repeat",
			addressModeV: "repeat",
			magFilter: "linear",
			minFilter: "linear",
			mipmapFilter: "linear",
		});
		const levels = mistNoiseLevels();
		this.noise = d.createTexture({
			size: [MIST_NOISE_SIZE, MIST_NOISE_SIZE],
			format: "r8unorm",
			mipLevelCount: levels.length,
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
			label: "MistEffect's wisps",
		});
		levels.forEach((bytes, level) => {
			const size = MIST_NOISE_SIZE >> level;
			// Rows of one byte a texel: written as they are, 256 bytes a row at least.
			const row = Math.max(256, Math.ceil(size / 256) * 256);
			const padded = new Uint8Array(row * size);
			for (let y = 0; y < size; y++) padded.set(bytes.subarray(y * size, (y + 1) * size), y * row);
			d.queue.writeTexture({ texture: this.noise, mipLevel: level }, padded, { bytesPerRow: row }, [
				size,
				size,
			]);
		});
	}

	/** The pipeline for `samples` a pixel, or null while it builds (`build`). */
	pipeline(samples: number, build: BuildLater): GPURenderPipeline | null {
		const pipe = this.pipes.get(samples);
		if (pipe) return pipe;
		build(
			`MistEffect (${samples} samples)`,
			() => {
				const module = this.device.createShaderModule({ code: mistShaderWgsl(samples) });
				return this.device.createRenderPipelineAsync({
					layout: "auto",
					vertex: { module, entryPoint: "vsMist" },
					fragment: {
						module,
						entryPoint: "fsMist",
						targets: [
							{
								format: this.format,
								blend: {
									color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
									alpha: { srcFactor: "zero", dstFactor: "one" },
								},
							},
						],
					},
					primitive: { topology: "triangle-list" },
					multisample: { count: samples },
				});
			},
			(built) => {
				this.pipes.set(samples, built);
			},
		);
		return null;
	}

	/**
	 * The mist laid over `pass`'s frame: its block written for this frame,
	 * against `depth`, the place's, from the view `vp` drawn with at `eye`.
	 */
	draw(
		pass: GPURenderPassEncoder,
		pipe: GPURenderPipeline,
		depth: GPUTexture,
		mist: MistSettings,
		lighting: LightingParams,
		vp: Float32Array,
		eye: readonly number[],
		pixel: number,
	): void {
		const seconds = mistMoves(mist) ? (performance.now() - this.from) / 1000 : 0;
		this.device.queue.writeBuffer(
			this.uniform,
			0,
			mistBlock(mist, lighting, vp, eye, pixel, seconds, MIST_DEPTH_REVERSED),
		);
		if (!this.group || this.group.depth !== depth || this.group.pipe !== pipe)
			this.group = {
				depth,
				pipe,
				group: this.device.createBindGroup({
					layout: pipe.getBindGroupLayout(0),
					entries: [
						{ binding: 0, resource: { buffer: this.uniform } },
						{ binding: 1, resource: depth.createView({ aspect: "depth-only" }) },
						{ binding: 2, resource: this.noise.createView() },
						{ binding: 3, resource: this.sampler },
					],
				}),
			};
		pass.setPipeline(pipe);
		pass.setBindGroup(0, this.group.group);
		pass.draw(3);
		this.drawn++;
	}

	destroy(): void {
		this.uniform.destroy();
		this.noise.destroy();
		this.pipes.clear();
		this.group = null;
	}
}
