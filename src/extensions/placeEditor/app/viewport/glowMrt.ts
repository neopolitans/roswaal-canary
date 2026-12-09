/**
 * Neon's glow source written by the place's own pass, as a second colour
 * target (the test switch glowMrtTest). On the lean depth path a moving
 * frame split its place pass after the solid parts so the glow's source
 * could be drawn against their depth: the canvas and the depth stored and
 * loaded again, and the depth copied into the glow's own. With the source
 * attached to the place's pass the glow's draws go in at that point instead,
 * tested against the depth the pass is writing, and the place's other draws
 * leave the second target alone (write mask 0).
 *
 * Every pipeline drawn in such a pass must name both targets, so each gets
 * a twin: its own descriptor with the glow's target added, masked. The
 * descriptors are kept as the view's device makes its pipelines
 * (recordPipelines), and a twin is built the first time a pass wants it.
 */

/** Each render pipeline's descriptor, as it was made: see recordPipelines. */
const DESCS = new WeakMap<GPURenderPipeline, GPURenderPipelineDescriptor>();

/** The descriptor `pipeline` was made from, where a recording device made it. */
export function pipelineDesc(pipeline: GPURenderPipeline): GPURenderPipelineDescriptor | undefined {
	return DESCS.get(pipeline);
}

/**
 * `device` with its render pipelines' descriptors kept (pipelineDesc). It
 * makes every pipeline as it did, the same calls with the same arguments.
 */
export function recordPipelines(device: GPUDevice): GPUDevice {
	const make = device.createRenderPipeline.bind(device);
	const makeAsync = device.createRenderPipelineAsync.bind(device);
	const createRenderPipeline = (desc: GPURenderPipelineDescriptor) => {
		const p = make(desc);
		DESCS.set(p, desc);
		return p;
	};
	const createRenderPipelineAsync = (desc: GPURenderPipelineDescriptor) =>
		makeAsync(desc).then((p) => {
			DESCS.set(p, desc);
			return p;
		});
	const bound = new Map<PropertyKey, unknown>();
	return new Proxy(device, {
		get(target, key) {
			if (key === "createRenderPipeline") return createRenderPipeline;
			if (key === "createRenderPipelineAsync") return createRenderPipelineAsync;
			const value = Reflect.get(target, key, target);
			if (typeof value !== "function") return value;
			let fn = bound.get(key);
			if (!fn) bound.set(key, (fn = value.bind(target)));
			return fn;
		},
	});
}

/**
 * A pipeline drawn into the place's pass that can be given a twin: one
 * sample, one colour target, the place's depth, and a layout of its own
 * (an "auto" layout's twin would not take the groups made for it).
 */
function twinnable(desc: GPURenderPipelineDescriptor): boolean {
	const targets = desc.fragment?.targets;
	return (
		!!targets &&
		targets.length === 1 &&
		!!targets[0] &&
		(desc.multisample?.count ?? 1) === 1 &&
		desc.depthStencil?.format === "depth32float" &&
		desc.layout !== "auto"
	);
}

/** `desc` drawing into the place's pass with the glow's source attached: that target masked. */
export function twinDesc(
	desc: GPURenderPipelineDescriptor,
	glowFormat: GPUTextureFormat,
): GPURenderPipelineDescriptor {
	// One twinnable has its fragment stage.
	const fragment = desc.fragment as GPUFragmentState;
	return {
		...desc,
		fragment: { ...fragment, targets: [fragment.targets[0], { format: glowFormat, writeMask: 0 }] },
	};
}

/**
 * The twins for one format of glow source. `seen` holds what the last frame
 * that could have been drawn so asked for, recorded or drawn (twinPass): the
 * next is drawn so only once each of them has its twin.
 */
export class GlowTwins {
	private built = new WeakMap<GPURenderPipeline, GPURenderPipeline>();
	private pending = new WeakSet<GPURenderPipeline>();
	private failed = new WeakSet<GPURenderPipeline>();
	private seen = new Set<GPURenderPipeline>();
	/** Twins built, and those that could not be (no descriptor, another shape, or refused). */
	made = 0;
	refused = 0;

	constructor(
		private readonly device: GPUDevice,
		readonly glowFormat: GPUTextureFormat,
		private readonly landed: () => void,
		private readonly refusedBy: (why: string) => void,
	) {}

	/** `pipeline` drawn in the place's pass as `as`: one that writes the glow's target itself. */
	own(pipeline: GPURenderPipeline, as: GPURenderPipeline = pipeline): void {
		this.built.set(pipeline, as);
	}

	/** Its twin once built; asked for where it is not. */
	twin(pipeline: GPURenderPipeline): GPURenderPipeline | undefined {
		const t = this.built.get(pipeline);
		if (!t) this.ask(pipeline);
		return t;
	}

	/** Its twin built, ahead of a pass that will want it. */
	ask(pipeline: GPURenderPipeline): void {
		if (this.built.has(pipeline) || this.pending.has(pipeline) || this.failed.has(pipeline)) return;
		const desc = pipelineDesc(pipeline);
		if (!desc || !twinnable(desc)) {
			this.failed.add(pipeline);
			this.refused++;
			return;
		}
		this.pending.add(pipeline);
		const job = this.device.createRenderPipelineAsync(twinDesc(desc, this.glowFormat)).then(
			(t) => {
				this.pending.delete(pipeline);
				this.built.set(pipeline, t);
				this.made++;
				this.landed();
			},
			(err) => {
				this.pending.delete(pipeline);
				this.failed.add(pipeline);
				this.refused++;
				this.refusedBy(String(err));
			},
		);
		this.building.add(job);
		void job.finally(() => this.building.delete(job));
	}

	private building = new Set<Promise<void>>();

	/** Done once every twin asked for so far is built or refused. */
	idle(): Promise<void> {
		return Promise.all([...this.building]).then(() => undefined);
	}

	/**
	 * Whether every pipeline the last such frame drew with has its twin, the
	 * record then started again for this frame. Those without are asked for.
	 */
	ready(): boolean {
		// None noted yet: the first such frame is drawn split, to note what it draws with.
		let all = this.seen.size > 0;
		for (const p of this.seen) {
			if (this.built.has(p)) continue;
			this.ask(p);
			all = false;
		}
		this.seen.clear();
		return all;
	}

	/** Drawn with in a pass that could have held the glow's source. */
	note(pipeline: GPURenderPipeline): void {
		this.seen.add(pipeline);
	}
}

/**
 * The place's pass as its draws see it. `twins` set: each pipeline set is
 * its twin, and one with none yet draws nothing until the next (`missed`
 * hears of it, and the frame after is drawn split). Without: the pass as it
 * is, each pipeline noted for the twins (`recorder`), until `stop`.
 */
export class TwinPass {
	private dropping = false;
	private noting = true;

	constructor(
		readonly raw: GPURenderPassEncoder,
		private readonly recorder: GlowTwins,
		private readonly mapped: boolean,
		private readonly missed: () => void = () => undefined,
	) {}

	/** Nothing more noted: what follows is drawn after the glow's source in any case. */
	stop(): void {
		this.noting = false;
	}

	get label(): string {
		return this.raw.label;
	}
	set label(v: string) {
		this.raw.label = v;
	}

	setPipeline(pipeline: GPURenderPipeline): void {
		if (this.noting) this.recorder.note(pipeline);
		if (!this.mapped) {
			this.raw.setPipeline(pipeline);
			return;
		}
		const t = this.recorder.twin(pipeline);
		this.dropping = !t;
		if (t) this.raw.setPipeline(t);
		else this.missed();
	}

	setBindGroup(
		index: number,
		group: GPUBindGroup | null,
		offsets?: Iterable<number> | Uint32Array,
		start?: number,
		length?: number,
	): void {
		if (offsets === undefined) this.raw.setBindGroup(index, group);
		else if (offsets instanceof Uint32Array)
			this.raw.setBindGroup(index, group, offsets, start ?? 0, length ?? offsets.length);
		else this.raw.setBindGroup(index, group, offsets);
	}

	setVertexBuffer(slot: number, buffer: GPUBuffer | null, offset?: number, size?: number): void {
		this.raw.setVertexBuffer(slot, buffer, offset, size);
	}

	setIndexBuffer(buffer: GPUBuffer, format: GPUIndexFormat, offset?: number, size?: number): void {
		this.raw.setIndexBuffer(buffer, format, offset, size);
	}

	draw(vertices: number, instances?: number, firstVertex?: number, firstInstance?: number): void {
		if (!this.dropping) this.raw.draw(vertices, instances, firstVertex, firstInstance);
	}

	drawIndexed(
		indices: number,
		instances?: number,
		firstIndex?: number,
		baseVertex?: number,
		firstInstance?: number,
	): void {
		if (!this.dropping)
			this.raw.drawIndexed(indices, instances, firstIndex, baseVertex, firstInstance);
	}

	drawIndirect(buffer: GPUBuffer, offset: number): void {
		if (!this.dropping) this.raw.drawIndirect(buffer, offset);
	}

	drawIndexedIndirect(buffer: GPUBuffer, offset: number): void {
		if (!this.dropping) this.raw.drawIndexedIndirect(buffer, offset);
	}

	setScissorRect(x: number, y: number, width: number, height: number): void {
		this.raw.setScissorRect(x, y, width, height);
	}

	setViewport(
		x: number,
		y: number,
		width: number,
		height: number,
		minDepth: number,
		maxDepth: number,
	): void {
		this.raw.setViewport(x, y, width, height, minDepth, maxDepth);
	}

	setBlendConstant(color: GPUColor): void {
		this.raw.setBlendConstant(color);
	}

	setStencilReference(reference: number): void {
		this.raw.setStencilReference(reference);
	}

	beginOcclusionQuery(index: number): void {
		this.raw.beginOcclusionQuery(index);
	}

	endOcclusionQuery(): void {
		this.raw.endOcclusionQuery();
	}

	executeBundles(bundles: Iterable<GPURenderBundle>): void {
		this.raw.executeBundles(bundles);
	}

	pushDebugGroup(label: string): void {
		this.raw.pushDebugGroup(label);
	}

	popDebugGroup(): void {
		this.raw.popDebugGroup();
	}

	insertDebugMarker(label: string): void {
		this.raw.insertDebugMarker(label);
	}

	end(): void {
		this.raw.end();
	}

	/** As the pass its draws are given. */
	asPass(): GPURenderPassEncoder {
		return this as unknown as GPURenderPassEncoder;
	}
}
