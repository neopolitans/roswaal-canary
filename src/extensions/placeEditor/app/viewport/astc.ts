/**
 * Decals and Textures compressed on the GPU: each image, once its mip
 * levels are made, written again as ASTC 4 x 4 blocks by a compute pass, a
 * byte a texel where rgba8unorm takes four. Apple's GPUs read the blocks
 * natively (texture-compression-astc), so a frame moves a quarter of the
 * bytes for the same images.
 *
 * Two block kinds, one partition each, the 4 x 4 weight grid the block's
 * own texels: opaque blocks as RGB with 8-bit endpoints and 3-bit weights
 * (colour endpoint mode 8), blocks with any see-through texel as RGBA with
 * 8-bit endpoints and 2-bit weights (mode 12). Both quantise by bits alone,
 * so neither needs the trits or quints of ASTC's integer sequence encoding.
 */

/** Texels a block covers, each way. */
export const ASTC_BLOCK = 4;

/**
 * Whether an image of this size can be made ASTC 4 x 4: its sides whole
 * blocks, as WebGPU asks of a compressed texture's first level. Smaller
 * levels are padded to whole blocks by the GPU itself.
 */
export function astcFits(width: number, height: number): boolean {
	return (
		width >= ASTC_BLOCK &&
		height >= ASTC_BLOCK &&
		width % ASTC_BLOCK === 0 &&
		height % ASTC_BLOCK === 0
	);
}

/** A level's blocks and where they lie in the encoder's buffer. */
export interface AstcLevel {
	level: number;
	/** Blocks across and down. */
	blocks: [number, number];
	/** Bytes from the buffer's start, a multiple of 256. */
	offset: number;
	/** Bytes a row of blocks takes, a multiple of 256 as a buffer-to-texture copy asks. */
	rowBytes: number;
}

/** Each level's blocks for an image `width` x `height` with `levels` mip levels, and the buffer's bytes. */
export function astcLayout(
	width: number,
	height: number,
	levels: number,
): { levels: AstcLevel[]; bytes: number } {
	const out: AstcLevel[] = [];
	let offset = 0;
	for (let level = 0; level < levels; level++) {
		const w = Math.max(1, width >> level);
		const h = Math.max(1, height >> level);
		const blocks: [number, number] = [Math.ceil(w / ASTC_BLOCK), Math.ceil(h / ASTC_BLOCK)];
		const rowBytes = Math.ceil((blocks[0] * 16) / 256) * 256;
		out.push({ level, blocks, offset, rowBytes });
		offset += rowBytes * blocks[1];
	}
	return { levels: out, bytes: offset };
}

/** Bytes each level's uniform takes, a dynamic offset's step. */
export const ASTC_UNIFORM_STEP = 256;

/**
 * The encoder: a thread a block. Its endpoints lie along the block's main
 * axis of colour (a few steps of power iteration on its covariance), from
 * the least to the most of its texels along it; each texel takes the weight
 * whose colour, as the GPU decodes it, is nearest its own.
 *
 * Block layout, as the ASTC specification sets it: bits 0-10 the block mode
 * (a 4 x 4 grid, one plane, the weights' range), 11-12 the partitions less
 * one, 13-16 the colour endpoint mode, then the endpoints from bit 17 as
 * r0 r1 g0 g1 b0 b1 (a0 a1), and the weights from bit 127 down, each bit
 * reversed. The endpoints are ordered so the second's r + g + b is not less
 * than the first's, or the decoder would swap them and contract blue.
 */
export const ASTC_ENCODE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> blocks: array<u32>;
// blocks: across and down; words: a row of blocks' words in the buffer;
// level: the mip level read; base: the level's first word in the buffer.
struct P { blocks: vec2u, words: u32, level: u32, base: u32 };
@group(0) @binding(2) var<uniform> p: P;

var<private> bits: array<u32, 4>;

// n bits of v, from bit pos of the block on.
fn put(pos: u32, n: u32, v: u32) {
	let value = v & ((1u << n) - 1u);
	let w = pos >> 5u;
	let o = pos & 31u;
	bits[w] = bits[w] | (value << o);
	if (o + n > 32u) { bits[w + 1u] = bits[w + 1u] | (value >> (32u - o)); }
}

// A weight's 0 to 64, as the decoder makes it from its bits.
fn unquant(q: u32, opaque: bool) -> f32 {
	if (opaque) {
		var w = (q << 3u) | q;
		if (w > 32u) { w = w + 1u; }
		return f32(w);
	}
	var w = (q << 4u) | (q << 2u) | q;
	if (w > 32u) { w = w + 1u; }
	return f32(w);
}

// The weight whose colour between e0 and e1, as decoded, lies nearest c.
fn nearest(e0: vec4f, e1: vec4f, c: vec4f, keep: vec4f, count: u32, opaque: bool) -> u32 {
	var best = 0u;
	var err = 1e30;
	for (var q = 0u; q < count; q++) {
		let d = (mix(e0, e1, unquant(q, opaque) / 64.0) - c) * keep;
		let e = dot(d, d);
		if (e < err) {
			err = e;
			best = q;
		}
	}
	return best;
}

@compute @workgroup_size(8, 8) fn encode(@builtin(global_invocation_id) id: vec3u) {
	if (id.x >= p.blocks.x || id.y >= p.blocks.y) { return; }
	let size = vec2i(textureDimensions(src, p.level));
	var c: array<vec4f, 16>;
	var opaque = true;
	var mean = vec4f(0.0);
	var least = vec4f(255.0);
	var most = vec4f(0.0);
	for (var i = 0u; i < 16u; i++) {
		// Past a small level's edge, its last texel again: the decoder reads none of them.
		let at = min(vec2i(id.xy * 4u + vec2u(i & 3u, i >> 2u)), size - vec2i(1));
		let t = round(textureLoad(src, at, i32(p.level)) * 255.0);
		c[i] = t;
		mean = mean + t;
		least = min(least, t);
		most = max(most, t);
		if (t.a < 255.0) { opaque = false; }
	}
	mean = mean / 16.0;
	// Opaque, alpha takes no part: 255 at both ends.
	let keep = select(vec4f(1.0), vec4f(1.0, 1.0, 1.0, 0.0), opaque);
	var cov = mat4x4f(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
	for (var i = 0u; i < 16u; i++) {
		let d = (c[i] - mean) * keep;
		cov = cov + mat4x4f(d * d.x, d * d.y, d * d.z, d * d.w);
	}
	// From the block's widest span, a few steps towards its main axis.
	var axis = (most - least) * keep;
	for (var s = 0; s < 6; s++) {
		let next = cov * axis;
		let l = length(next);
		if (l < 1e-4) { break; }
		axis = next / l;
	}
	let al = length(axis);
	if (al < 1e-4) { axis = vec4f(0.0); } else { axis = axis / al; }
	var lo = 0.0;
	var hi = 0.0;
	for (var i = 0u; i < 16u; i++) {
		let t = dot(c[i] - mean, axis);
		lo = min(lo, t);
		hi = max(hi, t);
	}
	var e0 = clamp(round(mean + axis * lo), vec4f(0.0), vec4f(255.0));
	var e1 = clamp(round(mean + axis * hi), vec4f(0.0), vec4f(255.0));
	let count = select(4u, 8u, opaque);
	// Once: each texel's weight, then the endpoints that fit those weights
	// best (least squares), which the span's ends seldom are.
	var a = 0.0;
	var b = 0.0;
	var dd = 0.0;
	var r0 = vec4f(0.0);
	var r1 = vec4f(0.0);
	for (var i = 0u; i < 16u; i++) {
		let w = unquant(nearest(e0, e1, c[i], keep, count, opaque), opaque) / 64.0;
		a = a + (1.0 - w) * (1.0 - w);
		b = b + (1.0 - w) * w;
		dd = dd + w * w;
		r0 = r0 + c[i] * (1.0 - w);
		r1 = r1 + c[i] * w;
	}
	let det = a * dd - b * b;
	if (det > 1e-3) {
		e0 = clamp(round((r0 * dd - r1 * b) / det), vec4f(0.0), vec4f(255.0));
		e1 = clamp(round((r1 * a - r0 * b) / det), vec4f(0.0), vec4f(255.0));
	}
	if (opaque) {
		e0.a = 255.0;
		e1.a = 255.0;
	}
	if (e1.r + e1.g + e1.b < e0.r + e0.g + e0.b) {
		let t = e0;
		e0 = e1;
		e1 = t;
	}
	bits = array<u32, 4>(0u, 0u, 0u, 0u);
	// Block mode: a 4 x 4 grid (A 2, B 0), one plane, low precision; the
	// weights' range 0-7 (R 7) opaque, 0-3 (R 4) with alpha.
	put(0u, 11u, select(66u, 83u, opaque));
	put(13u, 4u, select(12u, 8u, opaque));
	put(17u, 8u, u32(e0.r));
	put(25u, 8u, u32(e1.r));
	put(33u, 8u, u32(e0.g));
	put(41u, 8u, u32(e1.g));
	put(49u, 8u, u32(e0.b));
	put(57u, 8u, u32(e1.b));
	if (!opaque) {
		put(65u, 8u, u32(e0.a));
		put(73u, 8u, u32(e1.a));
	}
	let wb = select(2u, 3u, opaque);
	for (var i = 0u; i < 16u; i++) {
		let best = nearest(e0, e1, c[i], keep, count, opaque);
		for (var k = 0u; k < wb; k++) {
			put(127u - (i * wb + k), 1u, (best >> k) & 1u);
		}
	}
	let at = p.base + id.y * p.words + id.x * 4u;
	for (var k = 0u; k < 4u; k++) { blocks[at + k] = bits[k]; }
}
`;
