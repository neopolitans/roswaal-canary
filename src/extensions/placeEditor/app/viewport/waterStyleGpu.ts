/**
 * A WaterEffect's styles drawn by WebGPU (waterStyle.ts): a pair of
 * pipelines for each style (from above, back faces left out, and from
 * under, front ones), built the first time the style is drawn in a module
 * of their own, the place's shader, the water's and the styles'. Their
 * group 1 is the water's own three and the style's: its uniforms, the foam
 * field and the field's sampler. The water's own pipelines (webgpu.ts's
 * waterPipesNow) are not touched: Realistic, and no WaterEffect, draw as
 * they did.
 */

import type { PlaceScene } from "../../core/scene.js";
import { WATER_VERTEX } from "../../core/terrainWater.js";
import { WATER_UNIFORM, WATER_WGSL, WAVE_SIZE, type WaterState, waveLevels } from "./water.js";
import { FOAM_SIDE, FOAM_TEXEL } from "./waterFoam.js";
import {
	WATER_STYLE_UNIFORM,
	WATER_STYLE_WGSL,
	type WaterPage,
	waterStyleUniforms,
} from "./waterStyle.js";

// WebGPU's flags, as numbers: GPUShaderStage, GPUBufferUsage and GPUTextureUsage.
const FRAGMENT = 0x2;
const UNIFORM = 0x40;
const BUFFER_COPY_DST = 0x08;
const TEXTURE_COPY_DST = 0x02;
const TEXTURE_BINDING = 0x04;

/** What the view draws the water with: its own shader's text, group 0, the frame's samples and format. */
export interface WaterStyleFrame {
	/** The place's shader, as the water's module begins (its half-precision head and SHADER). */
	code: string;
	/** What `code` is for, so a pipeline is built again only when it changes. */
	variant: string;
	layout: GPUBindGroupLayout;
	bind: GPUBindGroup;
	samples: number;
	format: GPUTextureFormat;
}

interface Pipes {
	key: string;
	above: GPURenderPipeline;
	under: GPURenderPipeline;
}

export class WaterStyleGpu {
	private groupLayout: GPUBindGroupLayout | null = null;
	private group: GPUBindGroup | null = null;
	private water: GPUBuffer | null = null;
	private style: GPUBuffer | null = null;
	private field: GPUTexture | null = null;
	private wave: GPUTexture | null = null;
	private pipes = new Map<number, Pipes>();
	private pending = new Set<string>();

	constructor(
		private readonly device: GPUDevice,
		private readonly noteError: (message: string) => void,
		private readonly redraw: () => void,
	) {}

	/** Its bind group's layout and group, made once. */
	private ready(): GPUBindGroupLayout {
		if (this.groupLayout) return this.groupLayout;
		const d = this.device;
		const layout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: FRAGMENT, buffer: {} },
				{ binding: 1, visibility: FRAGMENT, texture: {} },
				{ binding: 2, visibility: FRAGMENT, sampler: {} },
				{ binding: 3, visibility: FRAGMENT, buffer: {} },
				{ binding: 4, visibility: FRAGMENT, texture: {} },
				{ binding: 5, visibility: FRAGMENT, sampler: {} },
			],
		});
		const levels = waveLevels();
		const wave = d.createTexture({
			size: [WAVE_SIZE, WAVE_SIZE],
			format: "rgba8unorm",
			mipLevelCount: levels.length,
			usage: TEXTURE_BINDING | TEXTURE_COPY_DST,
		});
		levels.forEach((data, mip) => {
			const side = Math.max(1, WAVE_SIZE >> mip);
			d.queue.writeTexture({ texture: wave, mipLevel: mip }, data, { bytesPerRow: side * 4 }, [
				side,
				side,
			]);
		});
		const field = d.createTexture({
			size: [FOAM_SIDE, FOAM_SIDE],
			format: "rgba8unorm",
			usage: TEXTURE_BINDING | TEXTURE_COPY_DST,
		});
		this.water = d.createBuffer({ size: WATER_UNIFORM * 4, usage: UNIFORM | BUFFER_COPY_DST });
		this.style = d.createBuffer({
			size: WATER_STYLE_UNIFORM * 4,
			usage: UNIFORM | BUFFER_COPY_DST,
		});
		this.group = d.createBindGroup({
			layout,
			entries: [
				{ binding: 0, resource: { buffer: this.water } },
				{ binding: 1, resource: wave.createView() },
				{
					binding: 2,
					resource: d.createSampler({
						addressModeU: "repeat",
						addressModeV: "repeat",
						magFilter: "linear",
						minFilter: "linear",
						mipmapFilter: "linear",
						maxAnisotropy: 4,
					}),
				},
				{ binding: 3, resource: { buffer: this.style } },
				{ binding: 4, resource: field.createView() },
				{
					binding: 5,
					resource: d.createSampler({
						addressModeU: "clamp-to-edge",
						addressModeV: "clamp-to-edge",
						magFilter: "linear",
						minFilter: "linear",
					}),
				},
			],
		});
		this.wave = wave;
		this.field = field;
		this.groupLayout = layout;
		return layout;
	}

	/** The style's pipelines for this frame, built if not yet; null while they build. */
	private pipesFor(style: number, frame: WaterStyleFrame): Pipes | null {
		const key = `${frame.variant}|${frame.samples}|${frame.format}`;
		const had = this.pipes.get(style);
		if (had?.key === key) return had;
		const pendingKey = `${style}|${key}`;
		if (this.pending.has(pendingKey)) return null;
		this.pending.add(pendingKey);
		const d = this.device;
		const groupLayout = this.ready();
		const module = d.createShaderModule({ code: frame.code + WATER_WGSL + WATER_STYLE_WGSL });
		const desc = (cullMode: GPUCullMode): GPURenderPipelineDescriptor => ({
			layout: d.createPipelineLayout({ bindGroupLayouts: [frame.layout, groupLayout] }),
			vertex: {
				module,
				entryPoint: "vsWater",
				buffers: [
					{
						arrayStride: WATER_VERTEX * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
						],
					},
				],
			},
			fragment: {
				module,
				entryPoint: "fsWaterStyled",
				constants: { WATER_STYLE: style },
				targets: [
					{
						format: frame.format,
						blend: {
							color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
						},
					},
				],
			},
			primitive: { topology: "triangle-list", cullMode },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
			multisample: { count: frame.samples },
		});
		Promise.all([
			d.createRenderPipelineAsync(desc("back")),
			d.createRenderPipelineAsync(desc("front")),
		]).then(
			([above, under]) => {
				this.pending.delete(pendingKey);
				this.pipes.set(style, { key, above, under });
				this.redraw();
			},
			(err) => {
				this.noteError(`The water's style did not build: ${String(err)}`);
			},
		);
		return null;
	}

	/**
	 * The water in its WaterEffect's style into `pass`, as the view's
	 * drawWater draws it: its foam field made again where due. Whether it
	 * drew: not while its pipelines build.
	 */
	draw(
		pass: GPURenderPassEncoder,
		frame: WaterStyleFrame,
		water: WaterState,
		eye: readonly number[],
		scene: PlaceScene | null,
		page: WaterPage | null,
		draws: Iterable<{ vertices: GPUBuffer; indices: GPUBuffer; count: number }>,
	): boolean {
		const style = water.style();
		const pipes = this.pipesFor(style, frame);
		if (!pipes || !this.group) return false;
		const field = water.foamFor(eye, scene);
		const q = this.device.queue;
		if (field && this.field)
			q.writeTexture(
				{ texture: this.field },
				field.bytes,
				{ bytesPerRow: FOAM_SIDE * FOAM_TEXEL },
				[FOAM_SIDE, FOAM_SIDE],
			);
		q.writeBuffer(this.water!, 0, water.uniforms(eye));
		q.writeBuffer(this.style!, 0, waterStyleUniforms(water, page));
		pass.setPipeline(water.isUnder(eye) ? pipes.under : pipes.above);
		pass.setBindGroup(0, frame.bind);
		pass.setBindGroup(1, this.group);
		for (const w of draws) {
			pass.setVertexBuffer(0, w.vertices);
			pass.setIndexBuffer(w.indices, "uint32");
			pass.drawIndexed(w.count);
		}
		return true;
	}

	/** Whether every style drawn so far is built: for captures. */
	get building(): boolean {
		return this.pending.size > 0;
	}

	destroy(): void {
		for (const b of [this.water, this.style]) b?.destroy();
		for (const t of [this.field, this.wave]) t?.destroy();
		this.pipes.clear();
	}
}
