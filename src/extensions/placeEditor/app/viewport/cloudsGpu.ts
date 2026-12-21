/**
 * Terrain's Clouds on WebGPU (clouds.ts says what they are): the noise
 * texture, the layer's own texture at half or a quarter of the view's size,
 * and its uniform. The view builds the two pipelines from the descriptions
 * here when a place first has Clouds, draws the layer before the place's
 * pass (drawLayer), and draws its sky with fsSkyClouds and overGroup.
 *
 * A CloudEffect's CloudLayers are drawn into the same texture in the same
 * pass, each by fsCloudSheet with a uniform and group of its own, the
 * Clouds' sheet among them, farthest first (cloudStack), each blended over
 * those before: the sky lays the one texture over itself as before.
 */

import type { CloudsParams, CloudType, LightingParams } from "../../core/lighting.js";
import type { CloudInkSource } from "./cloudInk.js";
import {
	CLOUD_BLOCK,
	CLOUD_LOOKS,
	CLOUD_NOISE_SIZE,
	CLOUD_SHEET_BLOCK,
	type CloudStackEntry,
	cloudBlock,
	cloudLookSpread,
	cloudMips,
	cloudNoiseLater,
	cloudShadeBlock,
	cloudShadeCaster,
	cloudSheetBlock,
	cloudSpread,
	cloudStack,
} from "./clouds.js";

const TEXTURE = { COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 } as const;
const BUFFER = { COPY_DST: 0x08, UNIFORM: 0x40 } as const;
/** Premultiplied colour laid over what is there. */
const OVER: GPUBlendState = {
	color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
	alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
};

/** The pipelines a stack of layers is drawn with: the Clouds' sheet blended, and a CloudLayer's. */
export interface CloudStackPipes {
	base: GPURenderPipeline;
	sheet: GPURenderPipeline;
	/** The most CloudLayers drawn (clouds.ts's cloudLayerCap), and the eye's height for their order. */
	cap: number;
	eyeY: number;
}
const STAGE = { FRAGMENT: 0x2 } as const;

/** The layer's own texture's format: colour on the display's scale times alpha, and alpha. */
export const CLOUD_LAYER_FORMAT: GPUTextureFormat = "rgba8unorm";

/** The layer's size for a view's: half each way, or a quarter without detail; at least a texel. */
export function cloudLayerSize(width: number, height: number, detail: boolean): [number, number] {
	const step = detail ? 2 : 4;
	return [Math.max(1, Math.ceil(width / step)), Math.max(1, Math.ceil(height / step))];
}

export class CloudsGpu {
	/** Group 1 of the layer's pass: the noise, its sampler, the uniform. */
	readonly layerLayout: GPUBindGroupLayout;
	/** Group 1 of the sky drawn with the layer over it: the layer and its sampler. */
	readonly overLayout: GPUBindGroupLayout;
	/** Group 1 of a CloudLayer's draw: the noise, its sampler, the layer's own uniform. */
	readonly sheetLayout: GPUBindGroupLayout;
	/** Each CloudLayer's uniform and group, made as many are drawn. */
	private sheets: { uniform: GPUBuffer; group: GPUBindGroup }[] = [];
	/** The noise's texels, for each CloudType's spread (cloudLookSpread), made as a type is first drawn. */
	private top?: Uint8Array;
	private readonly lookSpreads = new Map<CloudType, Float32Array>();
	private readonly uniform: GPUBuffer;
	private readonly repeat: GPUSampler;
	private readonly edge: GPUSampler;
	private noise?: GPUTexture;
	private spread?: Float32Array;
	private making = false;
	private target?: GPUTexture;
	private layerGroup?: GPUBindGroup;
	private over?: GPUBindGroup;
	/** What the layer was last drawn for: drawn again only when it changes. */
	private drawnFor = "";
	private lightingDrawn?: LightingParams;
	/**
	 * What the layer was last laid from, farthest first, with Evolve or not
	 * and how many of the view's pixels a texel is: what a page inks the
	 * clouds' outlines from (cloudInk.ts), so that the two are the same clouds.
	 */
	laid: { order: readonly CloudStackEntry[]; evolve: boolean; step: number } | null = null;
	/** Layers drawn since the view was made: for tests. */
	drawn = 0;

	constructor(private readonly device: GPUDevice) {
		const d = device;
		this.layerLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 2, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		this.overLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 3, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 4, visibility: STAGE.FRAGMENT, sampler: {} },
			],
		});
		this.sheetLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.FRAGMENT, texture: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, sampler: {} },
				{ binding: 5, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		this.uniform = d.createBuffer({
			size: CLOUD_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.repeat = d.createSampler({
			addressModeU: "repeat",
			addressModeV: "repeat",
			magFilter: "linear",
			minFilter: "linear",
			mipmapFilter: "linear",
			maxAnisotropy: 4,
		});
		this.edge = d.createSampler({ magFilter: "linear", minFilter: "linear" });
	}

	/**
	 * Whether the noise is made: asked the first time a place has Clouds and
	 * made a few rows at a time (cloudNoiseLater); `made` is called once it is.
	 */
	ready(made: () => void): boolean {
		if (this.noise) return true;
		if (!this.making) {
			this.making = true;
			void cloudNoiseLater().then((top) => {
				this.noiseFrom(top);
				made();
			});
		}
		return false;
	}

	/** The noise from its texels, at once: for tests, which draw the first frame with it. */
	noiseFrom(top: Uint8Array): void {
		const d = this.device;
		const levels = cloudMips(top);
		const noise = d.createTexture({
			size: [CLOUD_NOISE_SIZE, CLOUD_NOISE_SIZE],
			format: "rgba8unorm",
			mipLevelCount: levels.length,
			usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
			label: "the clouds' noise",
		});
		levels.forEach((texels, level) => {
			const size = Math.max(1, CLOUD_NOISE_SIZE >> level);
			d.queue.writeTexture({ texture: noise, mipLevel: level }, texels, { bytesPerRow: size * 4 }, [
				size,
				size,
			]);
		});
		this.noise?.destroy();
		this.noise = noise;
		this.noiseShown = undefined;
		this.spread = cloudSpread(top);
		this.top = top;
		this.lookSpreads.clear();
		for (const sheet of this.sheets) sheet.uniform.destroy();
		this.sheets = [];
		this.layerGroup = d.createBindGroup({
			layout: this.layerLayout,
			entries: [
				{ binding: 0, resource: noise.createView() },
				{ binding: 1, resource: this.repeat },
				{ binding: 2, resource: { buffer: this.uniform } },
			],
		});
		this.drawnFor = "";
	}

	/**
	 * The layer pass's pipeline: `detail` with the sun-side read
	 * (CLOUD_SIDE), `evolve` with a CloudEffect's Evolve (CLOUD_EVOLVE).
	 */
	layerDesc(
		module: GPUShaderModule,
		group0: GPUBindGroupLayout,
		detail: boolean,
		evolve = false,
		blend = false,
	): GPURenderPipelineDescriptor {
		return {
			layout: this.device.createPipelineLayout({ bindGroupLayouts: [group0, this.layerLayout] }),
			vertex: { module, entryPoint: "vsSky", buffers: [] },
			fragment: {
				module,
				entryPoint: "fsCloudLayer",
				targets: [{ format: CLOUD_LAYER_FORMAT, ...(blend ? { blend: OVER } : {}) }],
				constants: { CLOUD_SIDE: detail ? 1 : 0, ...(evolve ? { CLOUD_EVOLVE: 1 } : {}) },
			},
			primitive: { topology: "triangle-list" },
		};
	}

	/** A CloudLayer's pipeline (fsCloudSheet), laid over what is drawn: `detail` with the sun-side read. */
	sheetDesc(
		module: GPUShaderModule,
		group0: GPUBindGroupLayout,
		detail: boolean,
	): GPURenderPipelineDescriptor {
		return {
			layout: this.device.createPipelineLayout({ bindGroupLayouts: [group0, this.sheetLayout] }),
			vertex: { module, entryPoint: "vsSky", buffers: [] },
			fragment: {
				module,
				entryPoint: "fsCloudSheet",
				targets: [{ format: CLOUD_LAYER_FORMAT, blend: OVER }],
				constants: { CLOUD_SIDE: detail ? 1 : 0 },
			},
			primitive: { topology: "triangle-list" },
		};
	}

	/** A CloudType's spread, made the first time it is asked: see cloudLookSpread. */
	private lookSpread(type: CloudType): Float32Array | undefined {
		if (!this.top) return undefined;
		let spread = this.lookSpreads.get(type);
		if (!spread) {
			spread = cloudLookSpread(this.top, CLOUD_LOOKS[type]);
			this.lookSpreads.set(type, spread);
		}
		return spread;
	}

	/** The `k`th CloudLayer's uniform and group, made the first time. */
	private sheet(k: number): { uniform: GPUBuffer; group: GPUBindGroup } | undefined {
		const noise = this.noiseView();
		if (!noise) return undefined;
		while (this.sheets.length <= k) {
			const uniform = this.device.createBuffer({
				size: CLOUD_SHEET_BLOCK * 4,
				usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
			});
			const group = this.device.createBindGroup({
				layout: this.sheetLayout,
				entries: [
					{ binding: 0, resource: noise },
					{ binding: 1, resource: this.repeat },
					{ binding: 5, resource: { buffer: uniform } },
				],
			});
			this.sheets.push({ uniform, group });
		}
		return this.sheets[k];
	}

	/** The sky with the layer over it, in the place's pass. */
	overDesc(
		module: GPUShaderModule,
		group0: GPUBindGroupLayout,
		format: GPUTextureFormat,
		samples: number,
	): GPURenderPipelineDescriptor {
		return {
			layout: this.device.createPipelineLayout({ bindGroupLayouts: [group0, this.overLayout] }),
			vertex: { module, entryPoint: "vsSky", buffers: [] },
			fragment: { module, entryPoint: "fsSkyClouds", targets: [{ format }] },
			primitive: { topology: "triangle-list" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "always" },
			multisample: { count: samples },
		};
	}

	/**
	 * The layer drawn for this frame, unless it would be what it was last
	 * time (the same view, light, clouds, drift and size). `group0`: the
	 * place's own group, its uniform already written for the frame. False
	 * where it cannot be drawn yet (no noise): the sky is then drawn bare.
	 */
	drawLayer(
		encoder: GPUCommandEncoder,
		pipeline: GPURenderPipeline,
		group0: GPUBindGroup,
		view: { width: number; height: number; viewProj: ArrayLike<number> },
		detail: boolean,
		clouds: CloudsParams,
		lighting: LightingParams,
		seconds: number,
		timestampWrites?: GPURenderPassTimestampWrites,
		stack?: CloudStackPipes,
	): boolean {
		if (!this.spread || !this.layerGroup) return false;
		const [w, h] = cloudLayerSize(view.width, view.height, detail);
		if (!this.target || this.target.width !== w || this.target.height !== h) {
			this.target?.destroy();
			this.target = this.device.createTexture({
				size: [w, h],
				format: CLOUD_LAYER_FORMAT,
				usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
				label: "the clouds' layer",
			});
			this.over = this.device.createBindGroup({
				layout: this.overLayout,
				entries: [
					{ binding: 3, resource: this.target.createView() },
					{ binding: 4, resource: this.edge },
				],
			});
			this.drawnFor = "";
		}
		const block = cloudBlock(clouds, lighting, this.spread, seconds);
		// The CloudLayers, where any are drawn: their words, in the file's order.
		const layers = stack ? (clouds.layers ?? []).slice(0, stack.cap) : [];
		const sheets = layers.map((layer) => {
			const spread = this.lookSpread(layer.type);
			return spread ? cloudSheetBlock(layer, clouds, lighting, spread, seconds) : null;
		});
		const order = stack && layers.length > 0 ? cloudStack(clouds, stack.eyeY, stack.cap) : null;
		this.laid = {
			order: order ?? [{ base: true }],
			evolve: (clouds.effect?.evolve ?? 0) > 0,
			step: detail ? 2 : 4,
		};
		let key = `${Array.from(view.viewProj).join(",")}|${Array.from(block).join(",")}|${detail}`;
		if (order) key += `|${sheets.map((b) => (b ? Array.from(b).join(",") : "")).join("|")}`;
		if (key === this.drawnFor && lighting === this.lightingDrawn && !timestampWrites) return true;
		this.drawnFor = key;
		this.lightingDrawn = lighting;
		this.device.queue.writeBuffer(this.uniform, 0, block);
		sheets.forEach((words, k) => {
			const own = words && this.sheet(k);
			if (words && own) this.device.queue.writeBuffer(own.uniform, 0, words);
		});
		const pass = encoder.beginRenderPass({
			...(timestampWrites ? { timestampWrites } : {}),
			colorAttachments: [
				{
					view: this.target.createView(),
					clearValue: { r: 0, g: 0, b: 0, a: 0 },
					loadOp: "clear",
					storeOp: "store",
				},
			],
		});
		pass.setBindGroup(0, group0);
		if (!order || !stack) {
			pass.setPipeline(pipeline);
			pass.setBindGroup(1, this.layerGroup);
			pass.draw(3);
		}
		// Farthest first, each laid over those before it.
		else
			for (const entry of order) {
				if (entry.base) {
					pass.setPipeline(stack.base);
					pass.setBindGroup(1, this.layerGroup);
				} else {
					const own = sheets[entry.layer] && this.sheet(entry.layer);
					if (!own) continue;
					pass.setPipeline(stack.sheet);
					pass.setBindGroup(1, own.group);
				}
				pass.draw(3);
			}
		pass.end();
		this.drawn++;
		return true;
	}

	/** What a sheet laid is read from, for its outline: the noise, its sampler and the sheet's own words. */
	inkFrom(entry: CloudStackEntry): CloudInkSource | null {
		const noise = this.noiseView();
		if (!noise) return null;
		const words = entry.base ? this.uniform : this.sheets[entry.layer]?.uniform;
		return words ? { noise, repeat: this.repeat, words } : null;
	}

	/** The noise, for a CloudEffect's shadows in the lit pipelines; null until it is made. */
	noiseView(): GPUTextureView | null {
		if (!this.noise) return null;
		this.noiseShown ??= this.noise.createView();
		return this.noiseShown;
	}
	private noiseShown?: GPUTextureView;

	/** A CloudEffect's shadows' words (cloudShadeBlock), once the noise is made. */
	shadeBlock(
		clouds: CloudsParams,
		seconds: number,
		lighting: LightingParams,
		cap: number,
	): Float32Array | null {
		if (!this.spread) return null;
		// A CloudLayer's too, where one casts.
		const k = cloudShadeCaster(clouds, cap);
		const layer = k >= 0 ? clouds.layers?.[k] : undefined;
		const spread = layer && this.lookSpread(layer.type);
		const caster =
			layer && spread
				? { layer, sheet: cloudSheetBlock(layer, clouds, lighting, spread, seconds) }
				: undefined;
		return cloudShadeBlock(clouds, this.spread, seconds, caster);
	}

	/** The group the sky with the layer over it is drawn with; none before a layer is drawn. */
	overGroup(): GPUBindGroup | undefined {
		return this.over;
	}

	/** Bytes held on the GPU: the noise with its mips, the layer, and the CloudLayers' uniforms. */
	bytes(): number {
		const noise = this.noise ? Math.round((CLOUD_NOISE_SIZE * CLOUD_NOISE_SIZE * 4 * 4) / 3) : 0;
		const layer = this.target ? this.target.width * this.target.height * 4 : 0;
		return noise + layer + this.sheets.length * CLOUD_SHEET_BLOCK * 4;
	}

	destroy(): void {
		this.noise?.destroy();
		this.target?.destroy();
		this.uniform.destroy();
		for (const sheet of this.sheets) sheet.uniform.destroy();
	}
}
