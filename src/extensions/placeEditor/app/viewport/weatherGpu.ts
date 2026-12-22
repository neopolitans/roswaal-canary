/**
 * WebGpuView's WeatherEffect falling (weather.ts): its uniform, its group
 * and its three pipelines, built away from the frame the first time a place
 * has one, so a place without one builds none. The frame's (its format and
 * samples), the half-size effects' layer's (effectsGpu.ts's HALF_LAYER),
 * and the SketchbookEffect page's ink, drawn over the page in the pass the
 * page is laid in. Each draws its instances with no buffer: one quad, six
 * corners, an instance for each streak or flake. And the map of what lies
 * over the air they fall through (weatherRoof.ts), its texture and pipeline
 * made with them: nothing falls until it is drawn, as it would fall indoors.
 * From Level 22, where rain drips, that map is larger and the map under it
 * is drawn beside it (underPass), their textures made again at their size.
 */

import { HALF_LAYER } from "./effectsGpu.js";
import { WEATHER_BLOCK, WEATHER_WGSL } from "./weather.js";
import {
	type CoverView,
	ROOF_MAP,
	ROOF_UNDER_WGSL,
	ROOF_WGSL,
	type RoofView,
	roofPeel,
} from "./weatherRoof.js";

const BUFFER = { UNIFORM: 0x40, COPY_DST: 0x8 } as const;
const TEXTURE = { TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 } as const;
const ROOF_FORMAT: GPUTextureFormat = "depth16unorm";
const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2 } as const;

/** Where it is drawn: the frame, the half-size effects' layer, or a SketchbookEffect's page. */
export type WeatherTarget = "full" | "half" | "ink";

/** What the renderer lends it: its device, its frame's format and samples, and its builds away from the frame. */
export interface WeatherGpuHost {
	device: GPUDevice;
	format: GPUTextureFormat;
	samples: number;
	later<T>(key: string, make: () => Promise<T>, done: (built: T) => void): void;
}

/** The parts' vertex buffers as the maps read them: a corner's six floats, then a row's `stride` bytes. */
const roofBuffers = (stride: number): GPUVertexBufferLayout[] => [
	{
		arrayStride: 24,
		attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }],
	},
	{
		arrayStride: stride,
		stepMode: "instance",
		attributes: [
			{ shaderLocation: 2, offset: 0, format: "float32x3" },
			{ shaderLocation: 3, offset: 12, format: "float32x3" },
			{ shaderLocation: 4, offset: 24, format: "float32x3" },
			{ shaderLocation: 5, offset: 36, format: "float32x3" },
			{ shaderLocation: 6, offset: 48, format: "unorm8x4" },
		],
	},
];

export class WeatherGpu {
	private readonly uniform: GPUBuffer;
	private readonly layout: GPUBindGroupLayout;
	private readonly pipes: Partial<Record<WeatherTarget, GPURenderPipeline>> = {};
	private module: GPUShaderModule | null = null;
	/** The map of what lies over, its own view's uniform and group, and its pipeline once built. */
	private roof!: GPUTexture;
	/** The map under it, and a texel's stand-in where it is not drawn: see size. */
	private under!: GPUTexture;
	/** Their texels a side, and whether the map under is drawn. */
	private texels = 0;
	private underOn = false;
	private group!: GPUBindGroup;
	/** The map under's pipeline, its group's layout, its group (its view, the first map and how far under) and the depth it peels by. */
	private underPipe: GPURenderPipeline | null = null;
	private readonly underLayout: GPUBindGroupLayout;
	private underGroup: GPUBindGroup | null = null;
	private readonly underPeel: GPUBuffer;
	private readonly roofLayout: GPUBindGroupLayout;
	private readonly roofView: { buffer: GPUBuffer; group: GPUBindGroup };
	/** The same for the map of see-through roofs, which is a layer of the sky's maps: see coverPass. */
	private readonly coverView: { buffer: GPUBuffer; group: GPUBindGroup };
	private readonly roofPipes = new Map<GPUTextureFormat, GPURenderPipeline>();
	/** The view the map holds; null, not drawn yet. */
	roofDrawn: RoofView | null = null;
	/** The view the map under it holds: drips read it only while it is roofDrawn. */
	underDrawn: RoofView | null = null;

	constructor(private readonly host: WeatherGpuHost) {
		const d = host.device;
		this.uniform = d.createBuffer({
			size: WEATHER_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.layout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: {} },
				{ binding: 1, visibility: STAGE.VERTEX, texture: { sampleType: "depth" } },
				{ binding: 2, visibility: STAGE.VERTEX, texture: { sampleType: "depth" } },
			],
		});
		this.underLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.VERTEX, buffer: {} },
				{ binding: 1, visibility: STAGE.FRAGMENT, texture: { sampleType: "depth" } },
				{ binding: 2, visibility: STAGE.FRAGMENT, buffer: {} },
			],
		});
		this.underPeel = d.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
		this.size(ROOF_MAP, false);
		this.roofLayout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.VERTEX, buffer: {} }],
		});
		const viewOf = () => {
			const buffer = d.createBuffer({ size: 64, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
			const group = d.createBindGroup({
				layout: this.roofLayout,
				entries: [{ binding: 0, resource: { buffer } }],
			});
			return { buffer, group };
		};
		this.roofView = viewOf();
		this.coverView = viewOf();
	}

	/**
	 * The maps at `texels` a side, the map under the first drawn or not
	 * (`under`): made again, and nothing falls until they are drawn, when
	 * either changes. Without the map under, a texel stands in for it.
	 */
	size(texels: number, under: boolean): void {
		if (texels === this.texels && under === this.underOn) return;
		const d = this.host.device;
		this.roof?.destroy();
		this.under?.destroy();
		const map = (side: number) =>
			d.createTexture({
				size: [side, side],
				format: ROOF_FORMAT,
				usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT,
			});
		this.roof = map(texels);
		this.under = map(under ? texels : 1);
		this.texels = texels;
		this.underOn = under;
		this.group = d.createBindGroup({
			layout: this.layout,
			entries: [
				{ binding: 0, resource: { buffer: this.uniform } },
				{ binding: 1, resource: this.roof.createView() },
				{ binding: 2, resource: this.under.createView() },
			],
		});
		this.underGroup = null;
		this.roofDrawn = null;
		this.underDrawn = null;
	}

	/**
	 * The pass that draws the map as `view` looks, its pipeline and group set
	 * and `rows` the parts' own vertex buffers (a corner's six floats, then a
	 * row's `stride` bytes); null while the pipeline is built. The caller
	 * draws the parts and ends it.
	 */
	roofPass(
		encoder: GPUCommandEncoder,
		view: RoofView,
		stride: number,
		timestampWrites: GPURenderPassTimestampWrites | undefined,
	): GPURenderPassEncoder | null {
		const target = this.roof.createView();
		const pass = this.mapPass(
			encoder,
			this.roofView,
			view.viewProj,
			target,
			ROOF_FORMAT,
			stride,
			timestampWrites,
		);
		if (pass) this.roofDrawn = view;
		return pass;
	}

	/**
	 * The pass that draws the map under the first (weatherRoof.ts's
	 * ROOF_UNDER_WGSL), after it, as `view` looks: as roofPass, null while
	 * its pipeline is built or where it is not drawn.
	 */
	underPass(
		encoder: GPUCommandEncoder,
		view: RoofView,
		stride: number,
		timestampWrites: GPURenderPassTimestampWrites | undefined,
	): GPURenderPassEncoder | null {
		if (!this.underOn) return null;
		const d = this.host.device;
		if (!this.underPipe) {
			this.host.later(
				"WeatherEffect's map of what lies under",
				() => {
					const module = d.createShaderModule({ code: ROOF_UNDER_WGSL });
					return d.createRenderPipelineAsync({
						layout: d.createPipelineLayout({ bindGroupLayouts: [this.underLayout] }),
						vertex: { module, entryPoint: "vsRoof", buffers: roofBuffers(stride) },
						fragment: { module, entryPoint: "fsRoofUnder", targets: [] },
						primitive: { topology: "triangle-list", cullMode: "none" },
						depthStencil: { format: ROOF_FORMAT, depthWriteEnabled: true, depthCompare: "less" },
					});
				},
				(p) => {
					this.underPipe = p;
				},
			);
			return null;
		}
		this.underGroup ??= d.createBindGroup({
			layout: this.underLayout,
			entries: [
				{ binding: 0, resource: { buffer: this.roofView.buffer } },
				{ binding: 1, resource: this.roof.createView() },
				{ binding: 2, resource: { buffer: this.underPeel } },
			],
		});
		d.queue.writeBuffer(this.roofView.buffer, 0, view.viewProj as BufferSource);
		d.queue.writeBuffer(this.underPeel, 0, new Float32Array([roofPeel(view), 0, 0, 0]));
		const pass = encoder.beginRenderPass({
			timestampWrites,
			colorAttachments: [],
			depthStencilAttachment: {
				view: this.under.createView(),
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setPipeline(this.underPipe);
		pass.setBindGroup(0, this.underGroup);
		this.underDrawn = view;
		return pass;
	}

	/** The same for the map of see-through roofs, into `target`, a layer of the sky's maps, of `format`. */
	coverPass(
		encoder: GPUCommandEncoder,
		view: CoverView,
		target: GPUTextureView,
		format: GPUTextureFormat,
		stride: number,
		timestampWrites: GPURenderPassTimestampWrites | undefined,
	): GPURenderPassEncoder | null {
		return this.mapPass(
			encoder,
			this.coverView,
			view.viewProj,
			target,
			format,
			stride,
			timestampWrites,
		);
	}

	private mapPass(
		encoder: GPUCommandEncoder,
		of: { buffer: GPUBuffer; group: GPUBindGroup },
		viewProj: Float32Array,
		target: GPUTextureView,
		format: GPUTextureFormat,
		stride: number,
		timestampWrites: GPURenderPassTimestampWrites | undefined,
	): GPURenderPassEncoder | null {
		const d = this.host.device;
		const pipe = this.roofPipes.get(format);
		if (!pipe) {
			this.host.later(
				`WeatherEffect's map of what lies over, ${format}`,
				() => {
					const module = d.createShaderModule({ code: ROOF_WGSL });
					return d.createRenderPipelineAsync({
						layout: d.createPipelineLayout({ bindGroupLayouts: [this.roofLayout] }),
						vertex: { module, entryPoint: "vsRoof", buffers: roofBuffers(stride) },
						primitive: { topology: "triangle-list", cullMode: "none" },
						depthStencil: { format, depthWriteEnabled: true, depthCompare: "less" },
					});
				},
				(p) => {
					this.roofPipes.set(format, p);
				},
			);
			return null;
		}
		d.queue.writeBuffer(of.buffer, 0, viewProj as BufferSource);
		const pass = encoder.beginRenderPass({
			timestampWrites,
			colorAttachments: [],
			depthStencilAttachment: {
				view: target,
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "store",
			},
		});
		pass.setPipeline(pipe);
		pass.setBindGroup(0, of.group);
		return pass;
	}

	/** The pipeline for `target`, asked for the first time it is wanted; null until it is built. */
	private pipe(target: WeatherTarget): GPURenderPipeline | null {
		const built = this.pipes[target];
		if (built) return built;
		const d = this.host.device;
		this.module ??= d.createShaderModule({ code: WEATHER_WGSL });
		const module = this.module;
		const half = target === "half";
		const samples = half ? 1 : this.host.samples;
		this.host.later(
			`WeatherEffect's ${target} (${samples} samples)`,
			() =>
				d.createRenderPipelineAsync({
					layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout] }),
					vertex: { module, entryPoint: "vsWeather" },
					fragment: {
						module,
						entryPoint: target === "ink" ? "fsWeatherInk" : "fsWeather",
						targets: [
							{
								format: half ? HALF_LAYER : this.host.format,
								// Premultiplied, as the effects are laid.
								blend: {
									color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
									alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
								},
							},
						],
					},
					primitive: { topology: "triangle-list", cullMode: "none" },
					// Hidden by the place, as the depth is reversed; never hiding anything.
					depthStencil: {
						format: "depth32float",
						depthWriteEnabled: false,
						depthCompare: "greater",
					},
					multisample: { count: samples },
				}),
			(p) => {
				this.pipes[target] = p;
			},
		);
		return null;
	}

	/**
	 * `count` of them into `pass` with this frame's `block` (weatherBlock),
	 * for `target`. Leaves group 0 bound to its own: the caller binds its own
	 * again. False, with nothing drawn, while its pipeline or the map's is built.
	 */
	draw(
		pass: GPURenderPassEncoder,
		target: WeatherTarget,
		block: Float32Array,
		count: number,
	): boolean {
		const pipe = this.pipe(target);
		if (!pipe || !this.roofDrawn || count <= 0) return false;
		this.host.device.queue.writeBuffer(this.uniform, 0, block as BufferSource);
		pass.setPipeline(pipe);
		pass.setBindGroup(0, this.group);
		pass.draw(6, count);
		return true;
	}

	/** Whether `target`'s pipeline is built. */
	ready(target: WeatherTarget): boolean {
		return !!this.pipes[target];
	}

	destroy(): void {
		this.uniform.destroy();
		this.underPeel.destroy();
		this.under.destroy();
		this.roofView.buffer.destroy();
		this.coverView.buffer.destroy();
		this.roof.destroy();
	}
}
