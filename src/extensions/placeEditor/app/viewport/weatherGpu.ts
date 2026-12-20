/**
 * WebGpuView's WeatherEffect falling (weather.ts): its uniform, its group
 * and its three pipelines, built away from the frame the first time a place
 * has one, so a place without one builds none. The frame's (its format and
 * samples), the half-size effects' layer's (effectsGpu.ts's HALF_LAYER),
 * and the SketchbookEffect page's ink, drawn over the page in the pass the
 * page is laid in. Each draws its instances with no buffer: one quad, six
 * corners, an instance for each streak or flake.
 */

import { HALF_LAYER } from "./effectsGpu.js";
import { WEATHER_BLOCK, WEATHER_WGSL } from "./weather.js";

const BUFFER = { UNIFORM: 0x40, COPY_DST: 0x8 } as const;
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

export class WeatherGpu {
	private readonly uniform: GPUBuffer;
	private readonly layout: GPUBindGroupLayout;
	private readonly group: GPUBindGroup;
	private readonly pipes: Partial<Record<WeatherTarget, GPURenderPipeline>> = {};
	private module: GPUShaderModule | null = null;

	constructor(private readonly host: WeatherGpuHost) {
		const d = host.device;
		this.uniform = d.createBuffer({
			size: WEATHER_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.layout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: {} }],
		});
		this.group = d.createBindGroup({
			layout: this.layout,
			entries: [{ binding: 0, resource: { buffer: this.uniform } }],
		});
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
	 * again. False, with nothing drawn, while its pipeline is built.
	 */
	draw(
		pass: GPURenderPassEncoder,
		target: WeatherTarget,
		block: Float32Array,
		count: number,
	): boolean {
		const pipe = this.pipe(target);
		if (!pipe || count <= 0) return false;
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
	}
}
