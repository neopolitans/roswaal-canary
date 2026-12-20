/**
 * LensEffect on WebGPU (lens.ts says what it draws): the frame the view
 * draws into in the canvas's place while one is drawn, the pass from it
 * into the canvas, and what that pass reads. Made the first time a place
 * has one; a frame with none touches nothing here.
 */

import { LENS_BLOCK, LENS_LOOK_SIZE, LENS_WGSL, lensLookPixels } from "./lens.js";

const TEXTURE = { COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 } as const;
const BUFFER = { COPY_DST: 0x08, UNIFORM: 0x40 } as const;
const STAGE = { FRAGMENT: 0x2 } as const;

export class LensGpu {
	private readonly layout: GPUBindGroupLayout;
	private readonly uniform: GPUBuffer;
	private readonly edge: GPUSampler;
	private readonly wrap: GPUSampler;
	private readonly look: GPUTexture;
	/** Black, for the glow where a frame lays none. */
	private readonly none: GPUTexture;
	private pipe?: GPURenderPipeline;
	/** The frame drawn into in the canvas's place, the canvas's size. */
	private target?: GPUTexture;
	/** The last group, and what it was made for: made again when either changes. */
	private group?: { group: GPUBindGroup; source: GPUTexture; glow: GPUTexture | null };
	/** Passes drawn since it was made: for tests. */
	drawn = 0;

	constructor(
		private readonly device: GPUDevice,
		private readonly format: GPUTextureFormat,
	) {
		const d = device;
		this.layout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 2, visibility: STAGE.FRAGMENT, buffer: {} },
				{ binding: 3, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 4, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 5, visibility: STAGE.FRAGMENT, texture: {} },
			],
		});
		this.uniform = d.createBuffer({
			size: LENS_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.edge = d.createSampler({ magFilter: "linear", minFilter: "linear" });
		this.wrap = d.createSampler({
			addressModeU: "repeat",
			addressModeV: "repeat",
			magFilter: "linear",
			minFilter: "linear",
		});
		const size = LENS_LOOK_SIZE;
		this.look = d.createTexture({
			size: [size, size],
			format: "rgba8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
			label: "the lens's grain and dirt",
		});
		d.queue.writeTexture({ texture: this.look }, lensLookPixels(size), { bytesPerRow: size * 4 }, [
			size,
			size,
		]);
		this.none = d.createTexture({
			size: [1, 1],
			format: "rgba8unorm",
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
		});
		d.queue.writeTexture({ texture: this.none }, new Uint8Array(4), { bytesPerRow: 4 }, [1, 1]);
	}

	/** The pass's pipeline, once built (build, then use): until then the frame is drawn without the effect. */
	get pipeline(): GPURenderPipeline | undefined {
		return this.pipe;
	}

	/** The pass's pipeline built away from the frame, for `use` once it is. */
	build(): Promise<GPURenderPipeline> {
		const d = this.device;
		const module = d.createShaderModule({ code: LENS_WGSL });
		return d.createRenderPipelineAsync({
			layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout] }),
			vertex: { module, entryPoint: "vsLens" },
			fragment: { module, entryPoint: "fsLens", targets: [{ format: this.format }] },
			primitive: { topology: "triangle-list" },
		});
	}

	use(pipeline: GPURenderPipeline): void {
		this.pipe = pipeline;
	}

	/** The frame drawn into in the canvas's place, `width` by `height`: made again at another size. */
	frame(width: number, height: number): GPUTexture {
		const was = this.target;
		if (was && was.width === width && was.height === height) return was;
		was?.destroy();
		this.group = undefined;
		this.target = this.device.createTexture({
			size: [width, height],
			format: this.format,
			usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
			label: "the frame a LensEffect reads",
		});
		return this.target;
	}

	/** The pass: `source` (frame's) laid into `into` with the block given, the glow's wide blur read where given. */
	draw(
		encoder: GPUCommandEncoder,
		into: GPUTextureView,
		block: Float32Array,
		glow: GPUTexture | null,
		timestampWrites?: GPURenderPassTimestampWrites,
	): void {
		const pipe = this.pipe;
		const source = this.target;
		if (!pipe || !source) return;
		this.device.queue.writeBuffer(this.uniform, 0, block);
		const was = this.group;
		const group =
			was && was.source === source && was.glow === glow
				? was.group
				: this.device.createBindGroup({
						layout: this.layout,
						entries: [
							{ binding: 0, resource: source.createView() },
							{ binding: 1, resource: this.edge },
							{ binding: 2, resource: { buffer: this.uniform } },
							{ binding: 3, resource: this.look.createView() },
							{ binding: 4, resource: this.wrap },
							{ binding: 5, resource: (glow ?? this.none).createView() },
						],
					});
		this.group = { group, source, glow };
		const pass = encoder.beginRenderPass({
			...(timestampWrites ? { timestampWrites } : {}),
			colorAttachments: [
				{ view: into, loadOp: "clear", clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: "store" },
			],
		});
		pass.setPipeline(pipe);
		pass.setBindGroup(0, group);
		pass.draw(3);
		pass.end();
		this.drawn++;
	}

	/** The pipeline and the last group, for a test to time the pass alone. */
	timing(): { pipeline: GPURenderPipeline; group: GPUBindGroup } | null {
		return this.pipe && this.group ? { pipeline: this.pipe, group: this.group.group } : null;
	}

	/** Its frame given back while no LensEffect is drawn: made again when one is. */
	dropFrame(): void {
		this.target?.destroy();
		this.target = undefined;
		this.group = undefined;
	}

	destroy(): void {
		this.dropFrame();
		this.uniform.destroy();
		this.look.destroy();
		this.none.destroy();
	}
}
