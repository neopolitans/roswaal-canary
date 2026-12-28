/**
 * Sketches on WebGPU: their pipelines, built away from the frame the first
 * time one is shown, the lines' rows, and the picture kept under the line in
 * hand. See `pencil.ts`.
 */

import {
	deepWgsl,
	inHand,
	inOrder,
	isOrdered,
	isOut,
	KEPT_WGSL,
	type LineRows,
	PENCIL_BLOCK,
	type PencilFrame,
	type PencilLook,
	type PencilStep,
	pencilBlock,
	pencilWgsl,
	ROW,
	rowsIn,
	stepsOf,
} from "./pencil.js";

/** `GPUBufferUsage`'s, `GPUTextureUsage`'s and `GPUShaderStage`'s, which a test's Node has no names for. */
const VERTEX = 0x20;
const UNIFORM = 0x40;
const COPY_DST = 0x8;
const DRAWN = 0x10;
const DRAWN_AND_READ = 0x14;
const DRAWN_AND_COPIED = 0x11;
const READ_BACK = 0x9;
const MAP_READ = 0x1;
const IN_BOTH = 0x3;
const IN_FRAGMENT = 0x2;
const STRIDE = ROW * 4;
const BLOCK = PENCIL_BLOCK * 4;

interface Held {
	buffer: GPUBuffer;
	size: number;
	version: number;
}

/** The blocks of the steps a pass draws, and its place's depth with them. */
interface Blocks {
	data: Float32Array;
	buffer: GPUBuffer;
	group: GPUBindGroup | null;
	depth: GPUTexture | null;
}

/** What each step is drawn by; one set for a pass with an order beside the picture, and one for a pass with none. */
interface Pipelines {
	lines: GPURenderPipeline;
	sheet: GPURenderPipeline;
	veil: GPURenderPipeline;
	under: GPURenderPipeline;
}
const ORDER_FORMAT = "depth24plus";

export class PencilGpu {
	private plain: Pipelines | null = null;
	/** Built the first time a line has a use for the order; until it is, those are drawn once over. */
	private inTurn: Pipelines | "building" | null = null;
	private order: GPUTexture | null = null;
	private readonly build: (ordered: boolean) => Promise<Pipelines>;
	private readonly layout: GPUBindGroupLayout;
	private readonly underLayout: GPUBindGroupLayout;
	private readonly held = new Map<LineRows, Held>();
	/** Two sets: a frame draws all of it, and then the line in hand over that. */
	private readonly blocks: [Blocks | null, Blocks | null] = [null, null];
	private kept: { texture: GPUTexture; view: GPUTextureView; group: GPUBindGroup } | null = null;

	/** `ready` once it can be drawn; `failed` with why where it did not build. `samples`: the place's depth's. */
	constructor(
		private readonly device: GPUDevice,
		private readonly target: { format: GPUTextureFormat; samples: number },
		ready: () => void,
		failed: (why: string) => void,
	) {
		this.layout = device.createBindGroupLayout({
			entries: [
				{
					binding: 0,
					visibility: IN_BOTH,
					buffer: { hasDynamicOffset: true, minBindingSize: BLOCK },
				},
				{
					binding: 1,
					visibility: IN_FRAGMENT,
					texture: { sampleType: "depth", multisampled: target.samples > 1 },
				},
			],
		});
		this.underLayout = device.createBindGroupLayout({
			entries: [{ binding: 0, visibility: IN_FRAGMENT, texture: {} }],
		});
		const module = device.createShaderModule({ code: pencilWgsl(target.samples) });
		const kept = device.createShaderModule({ code: KEPT_WGSL });
		const over = { srcFactor: "one", dstFactor: "one-minus-src-alpha" } as const;
		const pipeline = (
			code: GPUShaderModule,
			[vs, fs]: readonly [string, string],
			layout: GPUBindGroupLayout,
			topology: GPUPrimitiveTopology,
			ordered: boolean,
			buffers: GPUVertexBufferLayout[] = [],
		) =>
			device.createRenderPipelineAsync({
				layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
				vertex: { module: code, entryPoint: vs, buffers },
				fragment: {
					module: code,
					entryPoint: fs,
					targets: [
						{
							format: target.format,
							...(code === module ? { blend: { color: over, alpha: over } } : {}),
						},
					],
				},
				primitive: { topology },
				...(ordered
					? {
							depthStencil: {
								format: ORDER_FORMAT,
								depthWriteEnabled: fs === "fsOrdered",
								depthCompare: fs === "fsOrdered" ? "less" : "always",
							},
						}
					: {}),
			});
		const row = (
			attributes: readonly [number, GPUVertexFormat, number][],
		): GPUVertexBufferLayout => ({
			arrayStride: STRIDE,
			stepMode: "instance",
			attributes: attributes.map(([shaderLocation, format, offset]) => ({
				shaderLocation,
				format,
				offset,
			})),
		});
		// Four rows in turn, from one buffer bound at each.
		const rows = [
			row([[0, "float32x3", 0]]),
			row([
				[1, "float32x4", 0],
				[2, "float32x3", 16],
				[6, "uint8x4", 28],
				[7, "uint8x4", 32],
				[8, "float32", 36],
			]),
			row([
				[3, "float32x4", 0],
				[4, "float32x3", 16],
			]),
			row([[5, "float32x3", 0]]),
		];
		this.build = async (ordered) => {
			const own = this.layout;
			const fs = ordered ? "fsOrdered" : "fsLine";
			const [lines, sheet, veil, under] = await Promise.all([
				pipeline(module, ["vsLine", fs], own, "triangle-strip", ordered, rows),
				pipeline(module, ["vsSheet", "fsSheet"], own, "triangle-strip", ordered),
				pipeline(module, ["vsVeil", "fsVeil"], own, "triangle-list", ordered),
				pipeline(kept, ["vs", "fs"], this.underLayout, "triangle-list", ordered),
			]);
			return { lines, sheet, veil, under };
		};
		this.redraw = ready;
		void this.build(false).then(
			(plain) => {
				this.plain = plain;
				ready();
			},
			(err) => failed(String(err)),
		);
	}
	private readonly redraw: () => void;

	get ready(): boolean {
		return this.plain !== null;
	}

	/** The pipelines for a pass over `width` by `height` pixels, and the order beside it where `steps` have a use for one. */
	private passFor(
		steps: readonly PencilStep[],
		width: number,
		height: number,
	): { by: Pipelines; order: GPUTextureView | null } | null {
		const { plain, inTurn } = this;
		if (!plain) return null;
		if (!isOrdered(steps)) return { by: plain, order: null };
		if (inTurn === null) {
			this.inTurn = "building";
			void this.build(true).then(
				(built) => {
					this.inTurn = built;
					this.redraw();
				},
				// Drawn once over for good: darker where they cross themselves.
				() => undefined,
			);
		}
		if (inTurn === null || inTurn === "building") return { by: plain, order: null };
		if (this.order?.width !== width || this.order.height !== height) {
			this.order?.destroy();
			this.order = this.device.createTexture({
				label: "a sketch's order",
				size: [width, height],
				format: ORDER_FORMAT,
				usage: DRAWN,
			});
		}
		return { by: inTurn, order: this.order.createView() };
	}
	private readonly orderOf = (view: GPUTextureView): GPURenderPassDepthStencilAttachment => ({
		view,
		depthLoadOp: "clear",
		depthStoreOp: "discard",
		depthClearValue: 1,
	});

	/** What the picture is drawn into to be kept, `width` by `height`. */
	keep(width: number, height: number): GPUTextureView {
		const { kept } = this;
		if (kept && kept.texture.width === width && kept.texture.height === height) return kept.view;
		kept?.texture.destroy();
		const texture = this.device.createTexture({
			label: "picture under a sketch",
			size: [width, height],
			format: this.target.format,
			usage: DRAWN_AND_READ,
		});
		const view = texture.createView();
		const group = this.device.createBindGroup({
			layout: this.underLayout,
			entries: [{ binding: 0, resource: view }],
		});
		this.kept = { texture, view, group };
		return view;
	}

	/** Nothing is drawn by hand any more: the picture need not be kept. */
	letGo(): void {
		this.kept?.texture.destroy();
		this.kept = null;
	}

	/** All of `look` but the line in hand, over what is in `into`; with that line too where the picture is not kept. */
	draw(
		encoder: GPUCommandEncoder,
		into: GPUTextureView,
		depth: GPUTexture,
		look: PencilLook,
		frame: PencilFrame,
	): void {
		const steps = stepsOf(
			[...inOrder(look.pages, frame.eye, frame.back), ...(look.keeps ? [] : inHand(look))],
			look.fade,
		);
		const on = steps.length > 0 && this.passFor(steps, frame.width, frame.height);
		if (on) {
			const pass = encoder.beginRenderPass({
				colorAttachments: [{ view: into, loadOp: "load", storeOp: "store" }],
				...(on.order ? { depthStencilAttachment: this.orderOf(on.order) } : {}),
			});
			this.steps(pass, 0, steps, on.by, on.order !== null, depth, frame);
			pass.end();
		}
		// Rows of pages that are gone.
		const still = rowsIn(look);
		for (const [rows, { buffer }] of this.held)
			if (!still.has(rows)) {
				buffer.destroy();
				this.held.delete(rows);
			}
	}

	/** The kept picture into `into`, and the line in hand over it. */
	over(
		encoder: GPUCommandEncoder,
		into: GPUTextureView,
		depth: GPUTexture,
		look: PencilLook,
		frame: PencilFrame,
	): void {
		const steps = stepsOf(inHand(look));
		const on = this.kept && this.passFor(steps, frame.width, frame.height);
		if (!this.kept || !on) return;
		const pass = encoder.beginRenderPass({
			colorAttachments: [{ view: into, loadOp: "clear", storeOp: "store" }],
			...(on.order ? { depthStencilAttachment: this.orderOf(on.order) } : {}),
		});
		pass.setPipeline(on.by.under);
		pass.setBindGroup(0, this.kept.group);
		pass.draw(3);
		this.steps(pass, 1, steps, on.by, on.order !== null, depth, frame);
		pass.end();
	}

	private deep: { pipeline: GPURenderPipeline; layout: GPUBindGroupLayout } | null = null;

	/**
	 * The place's depth as `width` by `height` numbers or a few wider, row by
	 * row; null where the device is lost meanwhile.
	 */
	async read(
		depth: GPUTexture,
		width: number,
		height: number,
	): Promise<{ width: number; depth: Float32Array } | null> {
		const { device } = this;
		if (!this.deep) {
			const layout = device.createBindGroupLayout({
				entries: [
					{
						binding: 0,
						visibility: IN_FRAGMENT,
						texture: { sampleType: "depth", multisampled: this.target.samples > 1 },
					},
					{ binding: 1, visibility: IN_FRAGMENT, buffer: {} },
				],
			});
			const module = device.createShaderModule({ code: deepWgsl(this.target.samples) });
			const pipeline = device.createRenderPipeline({
				layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
				vertex: { module, entryPoint: "vs" },
				fragment: { module, entryPoint: "fs", targets: [{ format: "r32float" }] },
				primitive: { topology: "triangle-list" },
			});
			this.deep = { pipeline, layout };
		}
		const { pipeline, layout } = this.deep;
		// A row read back is a whole number of 256 bytes.
		const wide = Math.ceil(width / 64) * 64;
		const texture = device.createTexture({
			size: [wide, height],
			format: "r32float",
			usage: DRAWN_AND_COPIED,
		});
		const scale = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST });
		device.queue.writeBuffer(
			scale,
			0,
			new Float32Array([depth.width / wide, depth.height / height, 0, 0]),
		);
		const back = device.createBuffer({ size: wide * height * 4, usage: READ_BACK });
		const encoder = device.createCommandEncoder();
		const pass = encoder.beginRenderPass({
			colorAttachments: [{ view: texture.createView(), loadOp: "clear", storeOp: "store" }],
		});
		pass.setPipeline(pipeline);
		pass.setBindGroup(
			0,
			device.createBindGroup({
				layout,
				entries: [
					{ binding: 0, resource: depth.createView() },
					{ binding: 1, resource: { buffer: scale } },
				],
			}),
		);
		pass.draw(3);
		pass.end();
		encoder.copyTextureToBuffer({ texture }, { buffer: back, bytesPerRow: wide * 4 }, [
			wide,
			height,
		]);
		device.queue.submit([encoder.finish()]);
		try {
			await back.mapAsync(MAP_READ);
			return { width: wide, depth: new Float32Array(back.getMappedRange().slice(0)) };
		} catch {
			return null;
		} finally {
			for (const one of [texture, scale, back]) one.destroy();
		}
	}

	private steps(
		pass: GPURenderPassEncoder,
		which: 0 | 1,
		steps: readonly PencilStep[],
		by: Pipelines,
		ordered: boolean,
		depth: GPUTexture,
		frame: PencilFrame,
	): void {
		if (steps.length === 0) return;
		const blocks = this.blocksFor(which, steps.length, depth);
		steps.forEach((step, i) => {
			pencilBlock(step, frame, blocks.data, i * PENCIL_BLOCK, ordered);
		});
		this.device.queue.writeBuffer(
			blocks.buffer,
			0,
			blocks.data as Float32Array<ArrayBuffer>,
			0,
			steps.length * PENCIL_BLOCK,
		);
		steps.forEach(({ draws, rows }, i) => {
			if (rows && isOut(rows, blocks.data, i * PENCIL_BLOCK, frame)) return;
			pass.setBindGroup(0, blocks.group, [i * BLOCK]);
			pass.setPipeline(by[draws]);
			if (!rows) return pass.draw(draws === "veil" ? 3 : 4);
			const buffer = this.sent(rows);
			for (let slot = 0; slot < 4; slot++) pass.setVertexBuffer(slot, buffer, slot * STRIDE);
			pass.draw(4, rows.count);
		});
	}

	private blocksFor(which: 0 | 1, count: number, depth: GPUTexture): Blocks {
		let blocks = this.blocks[which];
		const need = count * PENCIL_BLOCK;
		if (!blocks || blocks.data.length < need) {
			blocks?.buffer.destroy();
			const size = Math.max(4, count * 2) * PENCIL_BLOCK;
			blocks = {
				data: new Float32Array(size),
				buffer: this.device.createBuffer({ size: size * 4, usage: UNIFORM | COPY_DST }),
				group: null,
				depth: null,
			};
			this.blocks[which] = blocks;
		}
		if (!blocks.group || blocks.depth !== depth) {
			blocks.depth = depth;
			blocks.group = this.device.createBindGroup({
				layout: this.layout,
				entries: [
					{ binding: 0, resource: { buffer: blocks.buffer, size: BLOCK } },
					{ binding: 1, resource: depth.createView() },
				],
			});
		}
		return blocks;
	}

	/** The buffer of `rows`, with what has changed in them since it was last sent. */
	private sent(rows: LineRows): GPUBuffer {
		const all = rows.rows as Float32Array<ArrayBuffer>;
		let held = this.held.get(rows);
		if (held?.version === rows.version) return held.buffer;
		let from = held && held.version === rows.version - 1 ? (rows.from + 1) * ROW : 0;
		if (!held || held.size < all.length) {
			held?.buffer.destroy();
			const size = Math.ceil((all.length * 1.5) / ROW) * ROW;
			held = {
				buffer: this.device.createBuffer({ size: size * 4, usage: VERTEX | COPY_DST }),
				size,
				version: 0,
			};
			this.held.set(rows, held);
			from = 0;
		}
		held.version = rows.version;
		this.device.queue.writeBuffer(held.buffer, from * 4, all, from);
		return held.buffer;
	}

	destroy(): void {
		this.letGo();
		this.order?.destroy();
		this.order = null;
		for (const { buffer } of this.held.values()) buffer.destroy();
		this.held.clear();
		for (const blocks of this.blocks) blocks?.buffer.destroy();
		this.blocks[0] = this.blocks[1] = null;
	}
}
