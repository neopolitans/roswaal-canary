/**
 * The marks over a place on WebGL2: what gizmoDraw.ts describes, as
 * gizmosGpu.ts draws it. Where the place was drawn straight into the canvas,
 * its depth is there to test against; where it was drawn off screen, it is
 * the texture `draw` is given, tested in the shader.
 */

import { SCENE_STRIDE } from "../../core/scene.js";
import { boxEdges } from "./geometry.js";
import {
	GIZMO_BEHIND,
	GIZMO_EDGE_ALPHA,
	GIZMO_PROGRAMS,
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

/** The texture unit the place's depth is read from: past those the place's own passes keep. */
const UNIT = 12;

/** What the view gives: how it links, and which way its depth runs. */
export interface GizmoHost {
	link(vs: string, fs: string): WebGLProgram;
	/** WebGL's depth tests for as near or nearer, and for further. */
	nearerOrEqual: number;
	further: number;
}

type Side = -1 | 0 | 1 | 2;

interface Prog {
	program: WebGLProgram;
	at: Record<string, WebGLUniformLocation | null>;
}

/** Instances of a mesh, or lines, which have none. */
interface Rows {
	vao: WebGLVertexArrayObject;
	buffer: WebGLBuffer;
	count: number;
}

const UNIFORMS = [
	"viewProj",
	"eye",
	"px",
	"pull",
	"nearest",
	"plain",
	"rim",
	"other",
	"shown",
	"edge",
	"front",
	"place",
	"byHand",
	"faint",
	"logFar",
] as const;

export class GizmosGl {
	private progs: { handle: Prog; box: Prog; line: Prog } | null = null;
	private readonly indices: Record<HandleKind | "box", number>;
	private readonly handles: Record<HandleKind, Rows>;
	/** The handles' instances over the shapes their edges are drawn from. */
	private readonly edges: Record<HandleKind, WebGLVertexArrayObject>;
	private readonly boxes: Rows;
	private readonly lines: Rows;
	/** The handles' rows as given, for how near they stand: see handlesNearest. */
	private held: readonly Float32Array[] = [];
	/** The lines drawn over everything, whatever is in front: the first of them. */
	private over = 0;

	constructor(
		private readonly gl: WebGL2RenderingContext,
		private readonly host: GizmoHost,
	) {
		const meshes = {
			cylinder: handleMesh("cylinder"),
			cone: handleMesh("cone"),
			ball: handleMesh("ball"),
			box: boxEdges(),
		};
		this.indices = {
			cylinder: meshes.cylinder.indices.length,
			cone: meshes.cone.indices.length,
			ball: meshes.ball.indices.length,
			box: meshes.box.indices.length,
		};
		this.handles = {
			cylinder: this.instances(meshes.cylinder),
			cone: this.instances(meshes.cone),
			ball: this.instances(meshes.ball),
		};
		const edge = (kind: HandleKind) =>
			this.instances(handleEdgeMesh(kind), this.handles[kind].buffer).vao;
		this.edges = { cylinder: edge("cylinder"), cone: edge("cone"), ball: edge("ball") };
		this.boxes = this.instances(meshes.box);
		this.lines = this.made(LINE_FLOATS * 4, [0, 12, 24], []);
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

	/**
	 * `through`: the outlines show faintly behind what is in front of them.
	 * `place`: the place's depth, where the target has none of it. `logFar`:
	 * webgl2.ts's, read where depth is not reversed.
	 */
	draw(frame: GizmoFrame, through: boolean, place: WebGLTexture | null, logFar: number): void {
		if (!this.testsDepth && this.lines.count === 0) return;
		const { gl } = this;
		const progs = this.linked();
		const block = gizmoBlock(frame, this.held);
		gl.activeTexture(gl.TEXTURE0 + UNIT);
		gl.bindTexture(gl.TEXTURE_2D, place);
		for (const { program, at } of Object.values(progs)) {
			gl.useProgram(program);
			gl.uniformMatrix4fv(at.viewProj, false, block.subarray(0, 16));
			gl.uniform4fv(at.eye, block.subarray(16, 20));
			gl.uniform4fv(at.px, block.subarray(20, 24));
			gl.uniform1f(at.pull, block[24]);
			gl.uniform1f(at.nearest, block[25]);
			gl.uniform1f(at.plain, block[26]);
			gl.uniform4fv(at.rim, block.subarray(28, 32));
			gl.uniform4fv(at.other, block.subarray(32, 36));
			gl.uniform1i(at.place, UNIT);
			gl.uniform1f(at.faint, GIZMO_BEHIND);
			gl.uniform1f(at.logFar, logFar);
		}
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

		/** The next draws: `side` 1, in front of the place; -1, behind it; 2, both by hand; 0, whatever it is. */
		const set = (prog: Prog, shown: number, side: Side, edge = false, front = false) => {
			gl.useProgram(prog.program);
			gl.uniform1f(prog.at.shown, shown);
			gl.uniform1i(prog.at.edge, Number(edge));
			gl.uniform1i(prog.at.front, Number(front));
			gl.uniform1i(prog.at.byHand, place ? side : 0);
			// Tested by hand, the target's own depth holds the handles alone, and keeps them in order.
			if (side === 0 && !front) gl.depthFunc(gl.ALWAYS);
			else gl.depthFunc(side < 0 && !place ? this.host.further : this.host.nearerOrEqual);
		};

		// What is behind the place and what is in front of it: one draw where it is told by hand, else two.
		const both: readonly Side[] = place ? [2] : [-1, 1];
		const edged = frame.edge.wide > 0;
		gl.disable(gl.CULL_FACE);
		gl.depthMask(false);
		if (this.boxes.count > 0)
			for (const side of through ? both : ([1] as const))
				for (const edge of edged ? [true, false] : [false]) {
					const shown = (side < 0 ? GIZMO_BEHIND : 1) * (edge ? GIZMO_EDGE_ALPHA : 1);
					set(progs.box, shown, side, edge);
					this.rows("box", this.boxes);
				}
		if (this.lines.count > 0)
			for (const [side, from, to] of [
				...both.map((side) => [side, this.over, this.lines.count] as const),
				[0, 0, this.over] as const,
			]) {
				if (to <= from) continue;
				set(progs.line, side < 0 ? GIZMO_BEHIND : 1, side);
				this.lineEnds(from);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
			}
		if (HANDLE_KINDS.some((kind) => this.handles[kind].count > 0)) {
			gl.enable(gl.CULL_FACE);
			for (const front of this.onTop ? [true] : [false, true])
				for (const edge of [false, true]) {
					set(progs.handle, front && !this.onTop ? HANDLE_BEHIND : 1, front ? 0 : 1, edge, front);
					// A handle's edge is its shape grown and seen from inside.
					gl.cullFace(edge ? gl.FRONT : gl.BACK);
					gl.depthMask(!edge);
					for (const kind of HANDLE_KINDS) {
						const { vao, count } = this.handles[kind];
						this.rows(kind, { vao: edge ? this.edges[kind] : vao, count });
					}
				}
			gl.cullFace(gl.BACK);
		}
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
		gl.disable(gl.BLEND);
		gl.depthMask(true);
		gl.enable(gl.CULL_FACE);
	}

	private rows(mesh: HandleKind | "box", { vao, count }: Pick<Rows, "vao" | "count">): void {
		if (count === 0) return;
		const { gl } = this;
		gl.bindVertexArray(vao);
		gl.drawElementsInstanced(gl.TRIANGLES, this.indices[mesh], gl.UNSIGNED_SHORT, 0, count);
	}

	/** The lines' instances read from `from`: WebGL2 has no first instance. */
	private lineEnds(from: number): void {
		const { gl } = this;
		gl.bindVertexArray(this.lines.vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buffer);
		for (const loc of [0, 1, 2]) {
			const stride = LINE_FLOATS * 4;
			gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, stride, from * stride + loc * 12);
		}
	}

	private linked(): NonNullable<GizmosGl["progs"]> {
		if (this.progs) return this.progs;
		const [handle, box, line] = GIZMO_PROGRAMS.map(([vs, fs]) => {
			const program = this.host.link(vs, fs);
			const at = Object.fromEntries(
				UNIFORMS.map((name) => [name, this.gl.getUniformLocation(program, name)]),
			);
			return { program, at };
		});
		this.progs = { handle, box, line };
		return this.progs;
	}

	/** A mesh, and a buffer of scene rows to draw it at: one of its own, or `buffer`. */
	private instances(
		m: { vertices: Float32Array; indices: Uint16Array | Uint32Array },
		buffer?: WebGLBuffer,
	): Rows {
		const { gl } = this;
		const rows = this.made(SCENE_STRIDE * 4, [], [0, 12, 24, 36], buffer);
		gl.bindVertexArray(rows.vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
		for (const loc of [0, 1]) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, loc * 12);
		}
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
		gl.bindVertexArray(null);
		return rows;
	}

	/** An instance buffer of `stride` bytes: vectors at `lines` from location 0, or a scene row's at `axes` from 2, and its colour. */
	private made(
		stride: number,
		lines: number[],
		axes: number[],
		buffer: WebGLBuffer = this.gl.createBuffer()!,
	): Rows {
		const { gl } = this;
		const vao = gl.createVertexArray()!;
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		const vector = (loc: number, at: number) => {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, stride, at);
			gl.vertexAttribDivisor(loc, 1);
		};
		lines.forEach((at, i) => {
			vector(i, at);
		});
		axes.forEach((at, i) => {
			vector(2 + i, at);
		});
		if (axes.length > 0) {
			gl.enableVertexAttribArray(6);
			gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, stride, 48);
			gl.vertexAttribDivisor(6, 1);
		}
		gl.bindVertexArray(null);
		return { vao, buffer, count: 0 };
	}

	private fill(rows: Rows, data: Float32Array, stride: number): void {
		rows.count = Math.floor(data.length / stride);
		if (rows.count === 0) return;
		const { gl } = this;
		gl.bindBuffer(gl.ARRAY_BUFFER, rows.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
	}
}
