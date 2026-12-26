/**
 * Sketches on WebGL2: their programs, linked by the view, the lines' rows,
 * and the picture kept under the line in hand. See `pencil.ts`.
 */

import {
	inHand,
	inOrder,
	type LineRows,
	PENCIL_BLOCK,
	type PencilFrame,
	type PencilLook,
	type PencilPart,
	pencilBlock,
	ROW,
} from "./pencil.js";

/** The lines' program, the papers' and the kept picture's, as the view links them. */
export interface PencilPrograms {
	lines: WebGLProgram;
	sheets: WebGLProgram;
	under: WebGLProgram;
	deep: WebGLProgram;
}

const STRIDE = ROW * 4;
/** The texture units the place's depth and the kept picture are read from: past those the place's own passes keep. */
const DEEP = 12;
const KEPT = 13;

/** Where each value of a line's box is read from: how many rows on, how many numbers, and how far into the row. */
const READS: readonly (readonly [rows: number, size: number, offset: number])[] = [
	[0, 3, 0],
	[1, 4, 0],
	[1, 3, 16],
	[2, 4, 0],
	[2, 3, 16],
	[3, 3, 0],
];

interface Held {
	vao: WebGLVertexArrayObject;
	buffer: WebGLBuffer;
	size: number;
	version: number;
}

export class PencilGl {
	private readonly empty: WebGLVertexArrayObject;
	private readonly held = new Map<LineRows, Held>();
	private readonly at = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();
	private readonly block = new Float32Array(PENCIL_BLOCK);
	private kept: { texture: WebGLTexture; width: number; height: number } | null = null;

	constructor(private readonly gl: WebGL2RenderingContext) {
		this.empty = gl.createVertexArray() as WebGLVertexArrayObject;
	}

	/**
	 * All of `look` into the canvas, which has the picture. Where that is to be
	 * kept, a copy is, without the line in hand, which is then drawn.
	 */
	draw(
		programs: PencilPrograms,
		depth: WebGLTexture,
		logFar: number,
		look: PencilLook,
		frame: PencilFrame,
	): void {
		const { gl } = this;
		this.parts(programs, depth, logFar, inOrder(look.pages, frame.eye), frame);
		if (look.keeps) this.keep(frame.width, frame.height);
		this.parts(programs, depth, logFar, inHand(look), frame);
		const still = new Set<LineRows>(look.pages.map(({ rows }) => rows));
		if (look.live) still.add(look.live.rows);
		for (const [rows, { vao, buffer }] of this.held)
			if (!still.has(rows)) {
				gl.deleteVertexArray(vao);
				gl.deleteBuffer(buffer);
				this.held.delete(rows);
			}
	}

	/** The kept picture into the canvas, and the line in hand over it; false with none kept of its size. */
	over(
		programs: PencilPrograms,
		depth: WebGLTexture,
		logFar: number,
		look: PencilLook,
		frame: PencilFrame,
	): boolean {
		const { gl, kept } = this;
		if (!kept || kept.width !== frame.width || kept.height !== frame.height) return false;
		gl.useProgram(programs.under);
		gl.uniform1i(this.places(programs.under).kept, KEPT);
		gl.activeTexture(gl.TEXTURE0 + KEPT);
		gl.bindTexture(gl.TEXTURE_2D, kept.texture);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(this.empty);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.BLEND);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
		this.parts(programs, depth, logFar, inHand(look), frame);
		return true;
	}

	/** Nothing is drawn by hand any more: the picture need not be kept. */
	letGo(): void {
		if (this.kept) this.gl.deleteTexture(this.kept.texture);
		this.kept = null;
	}

	private keep(width: number, height: number): void {
		const { gl } = this;
		if (this.kept?.width !== width || this.kept.height !== height) {
			this.letGo();
			const texture = gl.createTexture() as WebGLTexture;
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB8, width, height);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			this.kept = { texture, width, height };
		}
		gl.bindTexture(gl.TEXTURE_2D, this.kept.texture);
		gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
		gl.bindTexture(gl.TEXTURE_2D, null);
	}

	/** The place's depth as `width` by `height` numbers, row by row from the top. */
	read(
		{ deep }: PencilPrograms,
		depth: WebGLTexture,
		from: { width: number; height: number },
		width: number,
		height: number,
	): Float32Array {
		const { gl } = this;
		const buffer = gl.createRenderbuffer();
		const into = gl.createFramebuffer();
		gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, into);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, buffer);
		gl.viewport(0, 0, width, height);
		gl.useProgram(deep);
		const at = this.places(deep);
		gl.uniform1i(at.place, DEEP);
		gl.uniform2f(at.scale, from.width / width, from.height / height);
		gl.activeTexture(gl.TEXTURE0 + DEEP);
		gl.bindTexture(gl.TEXTURE_2D, depth);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(this.empty);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.BLEND);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		const bytes = new Uint8Array(width * height * 4);
		gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
		gl.bindVertexArray(null);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.deleteFramebuffer(into);
		gl.deleteRenderbuffer(buffer);
		const up = new Float32Array(bytes.buffer);
		const out = new Float32Array(up.length);
		for (let j = 0; j < height; j++)
			out.set(up.subarray(j * width, (j + 1) * width), (height - 1 - j) * width);
		return out;
	}

	private places(program: WebGLProgram): Record<string, WebGLUniformLocation | null> {
		let at = this.at.get(program);
		if (!at) {
			at = Object.fromEntries(
				["part", "place", "logFar", "kept", "scale"].map((name) => [
					name,
					this.gl.getUniformLocation(program, name),
				]),
			);
			this.at.set(program, at);
		}
		return at;
	}

	/** Leaves the depth test, depth writes, blending and culling as the view's frames begin with them. */
	private parts(
		{ lines, sheets }: PencilPrograms,
		depth: WebGLTexture,
		logFar: number,
		parts: readonly PencilPart[],
		frame: PencilFrame,
	): void {
		if (parts.length === 0) return;
		const { gl, block } = this;
		gl.activeTexture(gl.TEXTURE0 + DEEP);
		gl.bindTexture(gl.TEXTURE_2D, depth);
		gl.activeTexture(gl.TEXTURE0);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		for (const part of parts) {
			pencilBlock(part, frame, block, 0);
			const { paper, rows } = part.page;
			if (paper && !part.bare) {
				this.use(sheets, logFar);
				gl.bindVertexArray(this.empty);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			}
			if (rows.count === 0) continue;
			const vao = this.sent(rows);
			this.use(lines, logFar);
			gl.bindVertexArray(vao);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rows.count);
		}
		gl.bindVertexArray(null);
		gl.disable(gl.BLEND);
		gl.depthMask(true);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.CULL_FACE);
		gl.activeTexture(gl.TEXTURE0 + DEEP);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
	}

	private use(program: WebGLProgram, logFar: number): void {
		const { gl } = this;
		const at = this.places(program);
		gl.useProgram(program);
		gl.uniform4fv(at.part, this.block);
		gl.uniform1i(at.place, DEEP);
		gl.uniform1f(at.logFar, logFar);
	}

	/** The rows as they are read, with what has changed in them since they were last sent. */
	private sent(rows: LineRows): WebGLVertexArrayObject {
		const { gl } = this;
		const all = rows.rows;
		let held = this.held.get(rows);
		if (held?.version === rows.version) return held.vao;
		let from = held && held.version === rows.version - 1 ? (rows.from + 1) * ROW : 0;
		if (!held || held.size < all.length) {
			const vao = held?.vao ?? (gl.createVertexArray() as WebGLVertexArrayObject);
			const buffer = held?.buffer ?? (gl.createBuffer() as WebGLBuffer);
			const size = Math.ceil((all.length * 1.5) / ROW) * ROW;
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, size * 4, gl.DYNAMIC_DRAW);
			READS.forEach(([on, count, offset], i) => {
				gl.enableVertexAttribArray(i);
				gl.vertexAttribPointer(i, count, gl.FLOAT, false, STRIDE, on * STRIDE + offset);
				gl.vertexAttribDivisor(i, 1);
			});
			for (const [i, offset] of [
				[6, 28],
				[7, 32],
			]) {
				gl.enableVertexAttribArray(i);
				gl.vertexAttribPointer(i, 4, gl.UNSIGNED_BYTE, false, STRIDE, STRIDE + offset);
				gl.vertexAttribDivisor(i, 1);
			}
			gl.bindVertexArray(null);
			held = { vao, buffer, size, version: 0 };
			this.held.set(rows, held);
			from = 0;
		}
		held.version = rows.version;
		gl.bindBuffer(gl.ARRAY_BUFFER, held.buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, from * 4, all, from);
		return held.vao;
	}

	destroy(): void {
		const { gl } = this;
		this.letGo();
		for (const { vao, buffer } of this.held.values()) {
			gl.deleteVertexArray(vao);
			gl.deleteBuffer(buffer);
		}
		this.held.clear();
		gl.deleteVertexArray(this.empty);
	}
}
