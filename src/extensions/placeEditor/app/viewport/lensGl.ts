/**
 * LensEffect on WebGL2 (lens.ts says what it draws): the frame the view
 * draws into in the canvas's place while one is drawn (a texture with a
 * depth of its own, as the antialiasing's frame has), and the pass from it
 * into the canvas. Made the first time a place has one; a frame with none
 * touches nothing here.
 */

import { LENS_GLSL_FS, LENS_GLSL_VS, LENS_LOOK_SIZE, lensLookPixels } from "./lens.js";

/** The texture units the pass reads: past those the view's own passes use. */
const UNIT_SRC = 24;
const UNIT_LOOK = 25;
const UNIT_GLOW = 26;

export class LensGl {
	private program: WebGLProgram | null = null;
	private block: WebGLUniformLocation | null = null;
	private failed = false;
	private look: WebGLTexture | null = null;
	private none: WebGLTexture | null = null;
	private target: {
		tex: WebGLTexture;
		depth: WebGLRenderbuffer;
		fbo: WebGLFramebuffer;
		width: number;
		height: number;
	} | null = null;
	/** Passes drawn since it was made: for tests. */
	drawn = 0;

	constructor(
		private readonly gl: WebGL2RenderingContext,
		private readonly onError: (message: string) => void,
	) {}

	/** Whether the pass's program links; made the first time it is asked. */
	ready(): boolean {
		if (this.program) return true;
		if (this.failed) return false;
		const gl = this.gl;
		const shader = (type: number, text: string) => {
			const s = gl.createShader(type)!;
			gl.shaderSource(s, text);
			gl.compileShader(s);
			return s;
		};
		const vs = shader(gl.VERTEX_SHADER, LENS_GLSL_VS);
		const fs = shader(gl.FRAGMENT_SHADER, LENS_GLSL_FS);
		const program = gl.createProgram()!;
		gl.attachShader(program, vs);
		gl.attachShader(program, fs);
		gl.linkProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			this.failed = true;
			this.onError(`The LensEffect program did not link: ${gl.getProgramInfoLog(program) ?? ""}`);
			gl.deleteProgram(program);
			return false;
		}
		this.program = program;
		gl.useProgram(program);
		gl.uniform1i(gl.getUniformLocation(program, "src"), UNIT_SRC);
		gl.uniform1i(gl.getUniformLocation(program, "look"), UNIT_LOOK);
		gl.uniform1i(gl.getUniformLocation(program, "glow"), UNIT_GLOW);
		this.block = gl.getUniformLocation(program, "u");
		const texture = (size: number, pixels: Uint8Array, repeat: boolean) => {
			const tex = gl.createTexture()!;
			gl.activeTexture(gl.TEXTURE0 + UNIT_LOOK);
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
			const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.activeTexture(gl.TEXTURE0);
			return tex;
		};
		this.look = texture(LENS_LOOK_SIZE, lensLookPixels(LENS_LOOK_SIZE), true);
		this.none = texture(1, new Uint8Array(4), false);
		return true;
	}

	/** The frame drawn into in the canvas's place, `width` by `height`, with a depth of its own. */
	frame(width: number, height: number): WebGLFramebuffer {
		const was = this.target;
		if (was && was.width === width && was.height === height) return was.fbo;
		this.dropFrame();
		const gl = this.gl;
		const tex = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE0 + UNIT_SRC);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
		const depth = gl.createRenderbuffer()!;
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
		const fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.target = { tex, depth, fbo, width, height };
		return fbo;
	}

	/** The pass: the frame laid into the canvas with the block given, the glow's wide blur read where given. */
	draw(block: Float32Array, glow: WebGLTexture | null): void {
		const t = this.target;
		if (!this.program || !t) return;
		const gl = this.gl;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, t.width, t.height);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.SCISSOR_TEST);
		gl.depthMask(false);
		gl.useProgram(this.program);
		gl.uniform4fv(this.block, block);
		const bind = (unit: number, tex: WebGLTexture | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, tex);
		};
		bind(UNIT_SRC, t.tex);
		bind(UNIT_LOOK, this.look);
		bind(UNIT_GLOW, glow ?? this.none);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		for (const unit of [UNIT_SRC, UNIT_LOOK, UNIT_GLOW]) bind(unit, null);
		gl.activeTexture(gl.TEXTURE0);
		gl.depthMask(true);
		gl.enable(gl.CULL_FACE);
		gl.enable(gl.DEPTH_TEST);
		this.drawn++;
	}

	/** Its frame given back while no LensEffect is drawn: made again when one is. */
	dropFrame(): void {
		const t = this.target;
		if (!t) return;
		const gl = this.gl;
		gl.deleteFramebuffer(t.fbo);
		gl.deleteRenderbuffer(t.depth);
		gl.deleteTexture(t.tex);
		this.target = null;
	}

	destroy(): void {
		this.dropFrame();
		const gl = this.gl;
		if (this.program) gl.deleteProgram(this.program);
		gl.deleteTexture(this.look);
		gl.deleteTexture(this.none);
		this.program = null;
	}
}
