/**
 * The alignment grid on WebGL2: its programs, linked by the view, and its
 * draws. See `alignGrid.ts`.
 */

import { type GridLook, gridPlanes, MARK_FLOATS } from "./alignGrid.js";

/** The plane's program and the marks', as the view links them. */
export interface GridPrograms {
	plane: WebGLProgram;
	mark: WebGLProgram;
}

export class GridGl {
	private readonly empty: WebGLVertexArrayObject;
	private held: {
		from: Float32Array;
		vao: WebGLVertexArrayObject;
		buffer: WebGLBuffer;
		count: number;
	} | null = null;
	private readonly at = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();

	constructor(private readonly gl: WebGL2RenderingContext) {
		this.empty = gl.createVertexArray() as WebGLVertexArrayObject;
	}

	/**
	 * Draws `look` into the target bound, tested by `nearer` against its depth.
	 * Leaves depth writes, blending, the depth test and culling as it found them.
	 */
	draw(
		programs: GridPrograms,
		look: GridLook,
		nearer: number,
		viewProj: Float32Array,
		camera: { eye: readonly number[]; at: readonly number[]; far: number },
		target: { width: number; height: number; pixel: number },
	): void {
		const { gl } = this;
		const planes = gridPlanes(look, viewProj, camera, target);
		const tested = gl.isEnabled(gl.DEPTH_TEST);
		const culled = gl.isEnabled(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.depthFunc(nearer);
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		if (look.on) {
			gl.bindVertexArray(this.empty);
			for (const plane of planes) {
				this.use(programs.plane, viewProj, plane, camera.far);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			}
		}
		const marks = this.marked(look.marks);
		if (marks) {
			this.use(programs.mark, viewProj, planes[0], camera.far);
			gl.bindVertexArray(marks.vao);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, marks.count);
		}
		gl.bindVertexArray(null);
		gl.disable(gl.BLEND);
		gl.depthMask(true);
		if (!tested) gl.disable(gl.DEPTH_TEST);
		if (culled) gl.enable(gl.CULL_FACE);
	}

	private use(program: WebGLProgram, viewProj: Float32Array, block: Float32Array, far: number) {
		const { gl } = this;
		let at = this.at.get(program);
		if (!at) {
			at = {
				vp: gl.getUniformLocation(program, "gridVp"),
				block: gl.getUniformLocation(program, "G"),
				far: gl.getUniformLocation(program, "logFar"),
			};
			this.at.set(program, at);
		}
		gl.useProgram(program);
		gl.uniformMatrix4fv(at.vp, false, viewProj);
		gl.uniform4fv(at.block, block, 16, 28);
		gl.uniform1f(at.far, 1 / Math.log2(far + 1));
	}

	/** The marks' buffer, made again only for other marks. */
	private marked(from: Float32Array): { vao: WebGLVertexArrayObject; count: number } | null {
		if (this.held?.from === from) return this.held;
		this.drop();
		if (from.length === 0) return null;
		const { gl } = this;
		const vao = gl.createVertexArray() as WebGLVertexArrayObject;
		const buffer = gl.createBuffer() as WebGLBuffer;
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, from, gl.STATIC_DRAW);
		for (let i = 0; i < 3; i++) {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, 4, gl.FLOAT, false, MARK_FLOATS * 4, i * 16);
			gl.vertexAttribDivisor(i, 1);
		}
		gl.bindVertexArray(null);
		this.held = { from, vao, buffer, count: from.length / MARK_FLOATS };
		return this.held;
	}

	private drop(): void {
		if (!this.held) return;
		this.gl.deleteVertexArray(this.held.vao);
		this.gl.deleteBuffer(this.held.buffer);
		this.held = null;
	}

	destroy(): void {
		this.drop();
		this.gl.deleteVertexArray(this.empty);
	}
}
