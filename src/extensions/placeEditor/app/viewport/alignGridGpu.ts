/**
 * The alignment grid on WebGPU: its pipelines, built away from the frame the
 * first time a grid is given, and its draws in the pass the handles are drawn
 * in. See `alignGrid.ts`.
 */

import {
	GRID_UNIFORM_BYTES,
	GRID_WGSL,
	type GridLook,
	gridPlanes,
	MARK_FLOATS,
} from "./alignGrid.js";

/** `GPUBufferUsage`'s and `GPUShaderStage`'s, which a test's Node has no names for. */
const VERTEX = 0x20;
const UNIFORM = 0x40;
const COPY_DST = 0x8;
const IN_BOTH = 0x3;

/** What the grid is drawn into: the view's own. */
export interface GridTarget {
	format: GPUTextureFormat;
	samples: number;
}

export class GridGpu {
	private planes: GPURenderPipeline | null = null;
	private marks: GPURenderPipeline | null = null;
	private readonly layout: GPUBindGroupLayout;
	private readonly blocks: { buffer: GPUBuffer; group: GPUBindGroup }[] = [];
	private held: { from: Float32Array; buffer: GPUBuffer; count: number } | null = null;

	/** `ready` once it can be drawn; `failed` with why where it did not build. */
	constructor(
		private readonly device: GPUDevice,
		target: GridTarget,
		ready: () => void,
		failed: (why: string) => void,
	) {
		this.layout = device.createBindGroupLayout({
			entries: [{ binding: 0, visibility: IN_BOTH, buffer: {} }],
		});
		const module = device.createShaderModule({ code: GRID_WGSL });
		const pipeline = (entry: "Plane" | "Mark", buffers: GPUVertexBufferLayout[]) =>
			device.createRenderPipelineAsync({
				layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout] }),
				vertex: { module, entryPoint: `vs${entry}`, buffers },
				fragment: {
					module,
					entryPoint: `fs${entry}`,
					targets: [
						{
							format: target.format,
							blend: {
								color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				primitive: { topology: "triangle-strip" },
				// Tested against the place's depth, never written.
				depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
				multisample: { count: target.samples },
			});
		const attributes: GPUVertexAttribute[] = [0, 1, 2].map((i) => ({
			shaderLocation: i,
			offset: i * 16,
			format: "float32x4",
		}));
		void Promise.all([
			pipeline("Plane", []),
			pipeline("Mark", [{ arrayStride: MARK_FLOATS * 4, stepMode: "instance", attributes }]),
		]).then(
			([planes, marks]) => {
				this.planes = planes;
				this.marks = marks;
				ready();
			},
			(err) => failed(String(err)),
		);
	}

	/** Draws `look` in `pass`, whose bind group and pipeline it leaves its own. */
	draw(
		pass: GPURenderPassEncoder,
		look: GridLook,
		viewProj: ArrayLike<number>,
		camera: { eye: readonly number[]; at: readonly number[] },
		target: { width: number; height: number; pixel: number },
	): void {
		if (!this.planes || !this.marks) return;
		const planes = gridPlanes(look, viewProj, camera, target);
		planes.forEach((block, i) => {
			this.device.queue.writeBuffer(this.block(i).buffer, 0, block as Float32Array<ArrayBuffer>);
		});
		if (look.on) {
			pass.setPipeline(this.planes);
			for (let i = 0; i < planes.length; i++) {
				pass.setBindGroup(0, this.block(i).group);
				pass.draw(4);
			}
		}
		const marks = this.marked(look.marks);
		if (!marks) return;
		pass.setPipeline(this.marks);
		pass.setBindGroup(0, this.block(0).group);
		pass.setVertexBuffer(0, marks.buffer);
		pass.draw(4, marks.count);
	}

	private block(i: number): { buffer: GPUBuffer; group: GPUBindGroup } {
		let block = this.blocks[i];
		if (!block) {
			const buffer = this.device.createBuffer({
				size: GRID_UNIFORM_BYTES,
				usage: UNIFORM | COPY_DST,
			});
			const group = this.device.createBindGroup({
				layout: this.layout,
				entries: [{ binding: 0, resource: { buffer } }],
			});
			block = { buffer, group };
			this.blocks[i] = block;
		}
		return block;
	}

	/** The marks' buffer, written again only for other marks. */
	private marked(from: Float32Array): { buffer: GPUBuffer; count: number } | null {
		if (this.held?.from !== from) {
			this.held?.buffer.destroy();
			this.held = null;
			if (from.length === 0) return null;
			const buffer = this.device.createBuffer({
				size: from.byteLength,
				usage: VERTEX | COPY_DST,
			});
			this.device.queue.writeBuffer(buffer, 0, from as Float32Array<ArrayBuffer>);
			this.held = { from, buffer, count: from.length / MARK_FLOATS };
		}
		return this.held;
	}

	destroy(): void {
		for (const { buffer } of this.blocks) buffer.destroy();
		this.held?.buffer.destroy();
		this.held = null;
	}
}
