/**
 * The marks over a place on WebGPU: what gizmoDraw.ts describes, its
 * pipelines and its buffers. Drawn in the pass that ends the picture, which
 * has the place's depth where `testsDepth` says it is wanted.
 */

import { SCENE_STRIDE } from "../../core/scene.js";
import { boxEdges } from "./geometry.js";
import {
	GIZMO_BEHIND,
	GIZMO_BLOCK,
	GIZMO_EDGE_ALPHA,
	GIZMO_WGSL,
	type GizmoFrame,
	gizmoBlock,
	HANDLE_BEHIND,
	LINE_FLOATS,
} from "./gizmoDraw.js";
import {
	HANDLE_KINDS,
	type HandleKind,
	type Handles,
	handleEdgeMesh,
	handleMesh,
} from "./handles.js";

/** GPUBufferUsage's bits, which a page without WebGPU has no names for. */
const INDEX = 0x10;
const VERTEX = 0x20;
const COPY_DST = 0x08;
const UNIFORM = 0x40;
const VERTEX_AND_FRAGMENT = 3;

const PIPES = [
	"handle",
	"handleEdge",
	"handleFaint",
	"handleEdgeFaint",
	"handleOver",
	"handleEdgeOver",
	"box",
	"boxEdge",
	"boxFaint",
	"boxEdgeFaint",
	"line",
	"lineFaint",
	"lineOver",
] as const;
type Pipe = (typeof PIPES)[number];

/** A mesh's vertices and indices. */
interface GpuMesh {
	v: GPUBuffer;
	i: GPUBuffer;
	n: number;
}

/** Rows in a buffer kept and written into, grown when too small. */
interface Rows {
	buffer: GPUBuffer | null;
	count: number;
}

export class GizmosGpu {
	private readonly pipes: Partial<Record<Pipe, GPURenderPipeline>> = {};
	private readonly layout: GPUBindGroupLayout;
	private readonly uniform: GPUBuffer;
	private readonly group: GPUBindGroup;
	private readonly meshes: Record<HandleKind | "box", GpuMesh>;
	private readonly edges: Record<HandleKind, GpuMesh>;
	private readonly handles: Record<HandleKind, Rows>;
	private readonly boxes: Rows = { buffer: null, count: 0 };
	private readonly lines: Rows = { buffer: null, count: 0 };
	/** The handles' rows as given, for how near they stand: see handlesNearest. */
	private held: readonly Float32Array[] = [];
	/** The lines drawn over everything, whatever is in front: the first of them. */
	private over = 0;
	private readonly block = new Float32Array(GIZMO_BLOCK);

	constructor(private readonly device: GPUDevice) {
		this.layout = device.createBindGroupLayout({
			entries: [{ binding: 0, visibility: VERTEX_AND_FRAGMENT, buffer: {} }],
		});
		this.uniform = device.createBuffer({ size: GIZMO_BLOCK * 4, usage: UNIFORM | COPY_DST });
		this.group = device.createBindGroup({
			layout: this.layout,
			entries: [{ binding: 0, resource: { buffer: this.uniform } }],
		});
		const mesh = (m: { vertices: Float32Array; indices: Uint16Array | Uint32Array }) => ({
			v: this.made(m.vertices, VERTEX),
			i: this.made(m.indices, INDEX),
			n: m.indices.length,
		});
		this.meshes = {
			cylinder: mesh(handleMesh("cylinder")),
			cone: mesh(handleMesh("cone")),
			ball: mesh(handleMesh("ball")),
			box: mesh(boxEdges()),
		};
		this.edges = {
			cylinder: mesh(handleEdgeMesh("cylinder")),
			cone: mesh(handleEdgeMesh("cone")),
			ball: mesh(handleEdgeMesh("ball")),
		};
		this.handles = {
			cylinder: { buffer: null, count: 0 },
			cone: { buffer: null, count: 0 },
			ball: { buffer: null, count: 0 },
		};
	}

	/** The pipelines for a target of `format` at `samples` a pixel, each built by `build`. */
	pipelines(
		format: GPUTextureFormat,
		samples: number,
		build: (set: (p: GPURenderPipeline) => void, desc: GPURenderPipelineDescriptor) => void,
	): void {
		const module = this.device.createShaderModule({ code: GIZMO_WGSL });
		const layout = this.device.createPipelineLayout({ bindGroupLayouts: [this.layout] });
		const rows: GPUVertexBufferLayout[] = [
			{
				arrayStride: 24,
				attributes: [
					{ shaderLocation: 0, offset: 0, format: "float32x3" },
					{ shaderLocation: 1, offset: 12, format: "float32x3" },
				],
			},
			{
				arrayStride: SCENE_STRIDE * 4,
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
		const ends: GPUVertexBufferLayout[] = [
			{
				arrayStride: LINE_FLOATS * 4,
				stepMode: "instance",
				attributes: [
					{ shaderLocation: 0, offset: 0, format: "float32x3" },
					{ shaderLocation: 1, offset: 12, format: "float32x3" },
					{ shaderLocation: 2, offset: 24, format: "float32x3" },
				],
			},
		];
		const pipe = (
			name: Pipe,
			kind: "Handle" | "Box" | "Line",
			// Depth is reversed: nearer is greater.
			depthCompare: GPUCompareFunction,
			shown: number,
			{ edge = false, front = false, write = false } = {},
		) =>
			build((p) => (this.pipes[name] = p), {
				layout,
				vertex: {
					module,
					entryPoint: `vs${kind}`,
					buffers: kind === "Line" ? ends : rows,
					constants:
						kind === "Handle"
							? { EDGE: Number(edge), FRONT: Number(front), SHOWN: shown }
							: kind === "Box"
								? { EDGE: Number(edge), SHOWN: shown }
								: {},
				},
				fragment: {
					module,
					entryPoint: `fs${kind}`,
					constants:
						kind === "Handle" ? { EDGE: Number(edge) } : kind === "Line" ? { SHOWN: shown } : {},
					targets: [
						{
							format,
							blend: {
								color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				primitive: {
					topology: kind === "Line" ? "triangle-strip" : "triangle-list",
					// A handle's edge is its shape grown and seen from inside.
					cullMode: kind !== "Handle" ? "none" : edge ? "front" : "back",
				},
				depthStencil: { format: "depth32float", depthWriteEnabled: write, depthCompare },
				multisample: { count: samples },
			});
		const faint = GIZMO_BEHIND;
		const seen = HANDLE_BEHIND;
		pipe("handle", "Handle", "greater-equal", 1, { write: true });
		pipe("handleEdge", "Handle", "greater-equal", 1, { edge: true });
		pipe("handleFaint", "Handle", "greater-equal", seen, { front: true, write: true });
		pipe("handleEdgeFaint", "Handle", "greater-equal", seen, { front: true, edge: true });
		pipe("handleOver", "Handle", "greater-equal", 1, { front: true, write: true });
		pipe("handleEdgeOver", "Handle", "greater-equal", 1, { front: true, edge: true });
		pipe("box", "Box", "greater-equal", 1);
		pipe("boxEdge", "Box", "greater-equal", GIZMO_EDGE_ALPHA, { edge: true });
		pipe("boxFaint", "Box", "less", faint);
		pipe("boxEdgeFaint", "Box", "less", faint * GIZMO_EDGE_ALPHA, { edge: true });
		pipe("line", "Line", "greater-equal", 1);
		pipe("lineFaint", "Line", "less", faint);
		pipe("lineOver", "Line", "always", 1);
	}

	private onTop = false;
	setHandles(handles: Handles, onTop = false): void {
		this.onTop = onTop;
		this.held = HANDLE_KINDS.map((kind) => handles[kind]);
		for (const kind of HANDLE_KINDS) this.fill(this.handles[kind], handles[kind], SCENE_STRIDE);
	}

	setBoxes(boxes: Float32Array): void {
		this.fill(this.boxes, boxes, SCENE_STRIDE);
	}

	setLines(lines: Float32Array, over: number): void {
		this.fill(this.lines, lines, LINE_FLOATS);
		this.over = Math.min(this.lines.count, Math.floor(over / LINE_FLOATS));
	}

	/** Whether what there is to draw is drawn against the place's depth. */
	get testsDepth(): boolean {
		return (
			this.boxes.count > 0 ||
			this.lines.count > this.over ||
			HANDLE_KINDS.some((kind) => this.handles[kind].count > 0)
		);
	}

	/** `through`: the outlines show faintly behind what is in front of them. */
	draw(pass: GPURenderPassEncoder, frame: GizmoFrame, through: boolean): void {
		if (!this.testsDepth && this.lines.count === 0) return;
		this.device.queue.writeBuffer(this.uniform, 0, gizmoBlock(frame, this.held, this.block));
		pass.setBindGroup(0, this.group);
		const edged = frame.edge.wide > 0;
		if (through && edged) this.drawBoxes(pass, "boxEdgeFaint");
		if (through) this.drawBoxes(pass, "boxFaint");
		if (edged) this.drawBoxes(pass, "boxEdge");
		this.drawBoxes(pass, "box");
		const { buffer, count } = this.lines;
		if (buffer && count > 0) {
			pass.setVertexBuffer(0, buffer);
			for (const [name, from, to] of [
				["lineFaint", this.over, count],
				["line", this.over, count],
				["lineOver", 0, this.over],
			] as const) {
				const pipe = this.pipes[name];
				if (!pipe || to <= from) continue;
				pass.setPipeline(pipe);
				pass.draw(4, to - from, 0, from);
			}
		}
		const before = [
			["handle", this.meshes],
			["handleEdge", this.edges],
			["handleFaint", this.meshes],
			["handleEdgeFaint", this.edges],
		] as const;
		const over = [
			["handleOver", this.meshes],
			["handleEdgeOver", this.edges],
		] as const;
		for (const [name, meshes] of this.onTop ? over : before)
			for (const kind of HANDLE_KINDS) this.rows(pass, name, meshes[kind], this.handles[kind]);
	}

	private drawBoxes(pass: GPURenderPassEncoder, name: Pipe): void {
		this.rows(pass, name, this.meshes.box, this.boxes);
	}

	private rows(pass: GPURenderPassEncoder, name: Pipe, m: GpuMesh, { buffer, count }: Rows): void {
		const pipe = this.pipes[name];
		if (!pipe || !buffer || count === 0) return;
		pass.setPipeline(pipe);
		pass.setVertexBuffer(0, m.v);
		pass.setVertexBuffer(1, buffer);
		pass.setIndexBuffer(m.i, "uint16");
		pass.drawIndexed(m.n, count);
	}

	/** Rows written into the buffer kept, or into a larger one: these change every frame of a drag. */
	private fill(rows: Rows, data: Float32Array, stride: number): void {
		rows.count = Math.floor(data.length / stride);
		if (rows.count === 0) return;
		if (!rows.buffer || rows.buffer.size < data.byteLength) {
			rows.buffer?.destroy();
			rows.buffer = this.device.createBuffer({
				size: Math.ceil((data.byteLength * 2) / 256) * 256,
				usage: VERTEX | COPY_DST,
			});
		}
		this.device.queue.writeBuffer(rows.buffer, 0, data as Float32Array<ArrayBuffer>);
	}

	private made(data: Float32Array | Uint16Array | Uint32Array, usage: number): GPUBuffer {
		const buffer = this.device.createBuffer({
			size: Math.ceil(data.byteLength / 4) * 4,
			usage: usage | COPY_DST,
			mappedAtCreation: true,
		});
		new Uint8Array(buffer.getMappedRange()).set(
			new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
		);
		buffer.unmap();
		return buffer;
	}
}
