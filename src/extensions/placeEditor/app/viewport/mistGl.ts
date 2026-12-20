/**
 * A MistEffect on WebGL2 (mist.ts says what it is), as mistGpu.ts draws it
 * on WebGPU: the place's depth copied into a texture of its own, which the
 * scene's renderbuffer cannot be read as (resolved where it has samples),
 * then the mist laid over the scene's frame with one full-screen triangle.
 * The view draws the place into a frame of its own while a MistEffect is
 * drawn, and lays the mist once its see-through parts are in, before its
 * beams and particles (webgl2.ts's drawMist).
 */

import type { LightingParams, MistSettings } from "../../core/lighting.js";
import {
	MIST_DEPTH_GL,
	MIST_DEPTH_REVERSED,
	MIST_NOISE_SIZE,
	mistBlock,
	mistMoves,
	mistNoiseLevels,
	mistShaderGlsl,
} from "./mist.js";

/** The uniform's members, as the shader's struct names them, and their words in mistBlock. */
const MEMBERS: readonly (readonly [string, number])[] = [
	["eye", 16],
	["layer", 20],
	["base", 24],
	["glow", 28],
	["sun", 32],
	["wisps", 36],
	["drift", 40],
	["depth", 44],
];

export class MistGl {
	private readonly program: WebGLProgram;
	private readonly at: Map<string, WebGLUniformLocation | null>;
	private readonly noise: WebGLTexture;
	private readonly vao: WebGLVertexArrayObject;
	private depth: { texture: WebGLTexture; fbo: WebGLFramebuffer; size: [number, number] } | null =
		null;
	/** When the wisps' clock began, performance.now(): tests set it. */
	from = performance.now();
	/** Passes drawn: for tests. */
	drawn = 0;

	constructor(
		private readonly gl: WebGL2RenderingContext,
		link: (fs: string) => WebGLProgram,
		/** The depth format the scene's renderbuffer has, which a blit's target must share. */
		private readonly depthFormat: number,
	) {
		this.program = link(mistShaderGlsl());
		this.at = new Map(
			["m.inv", "depthIn", "noise", ...MEMBERS.map(([n]) => `m.${n}`)].map((n) => [
				n,
				gl.getUniformLocation(this.program, n),
			]),
		);
		const levels = mistNoiseLevels();
		this.noise = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, this.noise);
		gl.texStorage2D(gl.TEXTURE_2D, levels.length, gl.R8, MIST_NOISE_SIZE, MIST_NOISE_SIZE);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		levels.forEach((bytes, level) => {
			const size = MIST_NOISE_SIZE >> level;
			gl.texSubImage2D(gl.TEXTURE_2D, level, 0, 0, size, size, gl.RED, gl.UNSIGNED_BYTE, bytes);
		});
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
		gl.bindTexture(gl.TEXTURE_2D, null);
		this.vao = gl.createVertexArray()!;
	}

	/** The depth's own texture and its framebuffer, at the frame's size. */
	private depthOf(width: number, height: number) {
		const gl = this.gl;
		const was = this.depth;
		if (was && was.size[0] === width && was.size[1] === height) return was;
		if (was) {
			gl.deleteTexture(was.texture);
			gl.deleteFramebuffer(was.fbo);
		}
		const texture = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texStorage2D(gl.TEXTURE_2D, 1, this.depthFormat, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.bindTexture(gl.TEXTURE_2D, null);
		const fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
		this.depth = { texture, fbo, size: [width, height] };
		return this.depth;
	}

	/**
	 * The mist laid over `scene`'s frame, `width` by `height`, its depth read
	 * from the frame's own: `vp` the frame's view-projection, `reversed`
	 * whether its depth is (EXT_clip_control). Leaves `scene` bound, blending
	 * off and the depth test on, as the place's drawing has them.
	 */
	draw(
		scene: WebGLFramebuffer,
		width: number,
		height: number,
		mist: MistSettings,
		lighting: LightingParams,
		vp: Float32Array,
		eye: readonly number[],
		pixel: number,
		reversed: boolean,
	): void {
		const gl = this.gl;
		const d = this.depthOf(width, height);
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d.fbo);
		gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, scene);
		gl.viewport(0, 0, width, height);
		gl.disable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		gl.useProgram(this.program);
		const seconds = mistMoves(mist) ? (performance.now() - this.from) / 1000 : 0;
		const block = mistBlock(
			mist,
			lighting,
			vp,
			eye,
			pixel,
			seconds,
			reversed ? MIST_DEPTH_REVERSED : MIST_DEPTH_GL,
		);
		gl.uniformMatrix4fv(this.at.get("m.inv") ?? null, false, block.subarray(0, 16));
		for (const [name, word] of MEMBERS)
			gl.uniform4fv(this.at.get(`m.${name}`) ?? null, block.subarray(word, word + 4));
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, d.texture);
		gl.uniform1i(this.at.get("depthIn") ?? null, 0);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, this.noise);
		gl.uniform1i(this.at.get("noise") ?? null, 1);
		gl.bindVertexArray(this.vao);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.disable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		this.drawn++;
	}

	destroy(): void {
		const gl = this.gl;
		gl.deleteProgram(this.program);
		gl.deleteTexture(this.noise);
		gl.deleteVertexArray(this.vao);
		if (this.depth) {
			gl.deleteTexture(this.depth.texture);
			gl.deleteFramebuffer(this.depth.fbo);
		}
		this.depth = null;
	}
}
