/**
 * WebGpuView's Beams and ParticleEmitters: the quads `EffectsSim` lays out,
 * drawn after the see-through parts, farthest first, hidden by what is in
 * front and hiding nothing. Each image is the one a Decal of it would show,
 * bound in the same group; until it arrives, a stand-in.
 *
 * Blended as Roblox documents LightEmission: 0 over what is behind, 1 added
 * to it, and between the two in between, in one blend by premultiplying.
 */

import type { SceneEffects } from "../../core/effects.js";
import type { LightingParams } from "../../core/lighting.js";
import {
	EFFECT_BLOCK,
	EFFECT_VERTEX,
	type EffectFrame,
	type EffectShow,
	EffectsSim,
	EMITTER_HEAD,
	effectBlock,
	FALLBACK_BAND,
	FALLBACK_DOT,
	FALLBACK_WHITE,
	FX_CURVE,
	fallbackPixels,
	PARTICLE_INSTANCE,
	QUAD_VERTICES,
	quadIndices,
} from "./effects.js";
import { LEGACY_TEXTURES, legacyPixels } from "./legacyTextures.js";
import { lookAt, multiply, perspective } from "./math.js";
import { RING_SEGMENT, RING_SLOT, RingSim, ringShader } from "./particlesGpu.js";
import { airOn, FEATURE_BIT, featureBits } from "./renderFeatures.js";
import { effectShare, effectsShown } from "./renderViews.js";
import { type Camera, type EffectSteps, FOV, type RenderSettings, renderDebug } from "./view.js";

const BUFFER = {
	INDEX: 0x10,
	VERTEX: 0x20,
	UNIFORM: 0x40,
	STORAGE: 0x80,
	COPY_SRC: 0x4,
	COPY_DST: 0x8,
} as const;
const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2 } as const;
const TEXTURE = { COPY_DST: 0x2, TEXTURE_BINDING: 0x4 } as const;

/**
 * The most a particle's air's share may differ across its quad for one share
 * to stand for all of it (fxAirFlat): each pixel's then within half of this.
 */
export const AIR_FLAT = 0.25 / 255;
const AIR_FLAT_TEXT = AIR_FLAT.toFixed(8);

/** The effects' shader: its own block, and the image in group 1 as Decals have it. */
export const EFFECT_SHADER = /* wgsl */ `
struct FxU {
	viewProj: mat4x4f,
	camPos: vec4f, light: vec4f, fog: vec4f, fogColour: vec4f, hazeColour: vec4f,
	right: vec4f, up: vec4f,
};
@group(0) @binding(0) var<uniform> fx: FxU;
// The emitters' heads and keypoints: see effects.ts's emitterTable.
@group(0) @binding(1) var<storage, read> fxTable: array<vec4f>;
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var imageSampler: sampler;
struct FxOut {
	@builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) uv: vec2f,
	@location(2) colour: vec4f, @location(3) look: vec3f,
	// The air's share over the whole quad (fxAirFlat), or -1: worked out pixel by pixel.
	@location(4) @interpolate(flat) air: f32,
	// 1 for a particle, 0 for a beam: see fsFx.
	@location(5) @interpolate(flat) particle: f32,
};
@vertex fn vsFx(@location(0) pos: vec3f, @location(1) uv: vec2f, @location(2) colour: vec4f, @location(3) look: vec3f) -> FxOut {
	var o: FxOut;
	o.clip = fx.viewProj * vec4f(pos, 1.0);
	o.world = pos;
	o.uv = uv;
	o.colour = colour;
	o.look = look;
	// A beam's: pixel by pixel, where there is air.
	o.air = select(0.0, -1.0, fx.fogColour.w > 0.5);
	o.particle = 0.0;
	return o;
}
// The air's share over a point this far off: the fog's, or the haze's.
fn fxAirShare(d: f32) -> f32 {
	if (fx.fog.z > 0.5) { return clamp((d - fx.fog.x) / max(fx.fog.y - fx.fog.x, 1.0), 0.0, 1.0); }
	return 1.0 - exp(-d * fx.fog.w);
}
// A particle's air, once for the whole of it: every point of its quad lies
// within reach of p, so its share lies between the share reach nearer and
// reach farther; where those differ by no more than ${AIR_FLAT_TEXT}, their
// middle is within half that of every pixel's. Else -1, worked out pixel by
// pixel (fsFx). Large particles near the camera in thick haze are those.
fn fxAirFlat(p: vec3f, reach: f32) -> f32 {
	if (fx.fogColour.w < 0.5) { return 0.0; }
	let d = length(fx.camPos.xyz - p);
	let near = fxAirShare(max(d - reach, 0.0));
	let far = fxAirShare(d + reach);
	return select((near + far) * 0.5, -1.0, far - near > ${AIR_FLAT_TEXT});
}
// A keypoint run of the table at t, as effects.ts's numberAt reads a NumberSequence.
fn seqAt(at: u32, n: u32, t: f32, spread: f32) -> f32 {
	if (n == 0u) { return 0.0; }
	let first = fxTable[at];
	if (t <= first.x || n == 1u) { return first.y + first.z * spread; }
	for (var i = 1u; i < n; i++) {
		let b = fxTable[at + i];
		if (t <= b.x) {
			let a = fxTable[at + i - 1u];
			let span = b.x - a.x;
			let k = select(1.0, (t - a.x) / span, span > 0.0);
			let va = a.y + a.z * spread;
			return va + (b.y + b.z * spread - va) * k;
		}
	}
	let last = fxTable[at + n - 1u];
	return last.y + last.z * spread;
}
// A colour run of the table at t, as colourAt reads a ColorSequence.
fn colourSeq(at: u32, n: u32, t: f32) -> vec3f {
	if (n == 0u) { return vec3f(1.0); }
	if (t <= fxTable[at].x) { return fxTable[at].yzw; }
	for (var i = 1u; i < n; i++) {
		let b = fxTable[at + i];
		if (t <= b.x) {
			let a = fxTable[at + i - 1u];
			let span = b.x - a.x;
			return mix(a.yzw, b.yzw, select(1.0, (t - a.x) / span, span > 0.0));
		}
	}
	return fxTable[at + n - 1u].yzw;
}
// A flipbook's frame, as effects.ts's flipbookFrame.
fn flipFrame(mode: f32, frames: f32, t: f32, run: f32, slot: u32) -> f32 {
	var f: f32;
	if (mode > 0.5 && mode < 1.5) {
		f = floor(t * frames);
	} else if (mode > 1.5 && mode < 2.5) {
		let cycle = max(1.0, frames * 2.0 - 2.0);
		let r = floor(run);
		let k = r - cycle * floor(r / cycle);
		f = select(cycle - k, k, k < frames);
	} else if (mode > 2.5) {
		let h = ((slot + 1u) * 7919u + u32(max(floor(run), 0.0))) * 0x9e3779b1u;
		f = floor(f32(h ^ (h >> 16u)) / 4294967296.0 * frames);
	} else {
		let r = floor(run);
		f = r - frames * floor(r / frames);
	}
	return clamp(f, 0.0, frames - 1.0);
}
// A particle's quad, built here from its instance and its emitter's row of
// the table (see effects.ts's particleShape and particleCorner, the same
// arithmetic): its Size, Transparency, Squash, Color and flipbook frame at
// its age, moved by ZOffset; its axes by Orientation, turned by its rotation.
@vertex fn vsParticle(
	@builtin(vertex_index) vi: u32,
	@location(0) placed: vec4f, @location(1) motion: vec4f, @location(2) picks: vec4f,
	@location(3) start: f32, @location(4) ids: vec2u,
) -> FxOut {
	var corners = array<vec2f, 6>(
		vec2f(-1.0, 1.0), vec2f(1.0, 1.0), vec2f(1.0, -1.0),
		vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(-1.0, -1.0),
	);
	let h = ids.x * ${EMITTER_HEAD}u;
	let h0 = fxTable[h];
	let h1 = fxTable[h + 1u];
	let look = fxTable[h + 2u];
	let h3 = fxTable[h + 3u];
	let age = placed.w;
	let t = min(1.0, age / picks.x);
	let alpha = 1.0 - clamp(seqAt(u32(h0.z), u32(h0.w), t, picks.z), 0.0, 1.0);
	let size = max(0.0, seqAt(u32(h0.x), u32(h0.y), t, picks.y));
	var p = placed.xyz;
	var o: FxOut;
	// Nothing shows: its six corners at one point, no pixels drawn.
	if (alpha < ${(0.5 / 255).toFixed(8)} || size <= 0.0) {
		o.clip = fx.viewProj * vec4f(p, 1.0);
		o.world = p;
		o.uv = vec2f(0.0);
		o.colour = vec4f(0.0);
		o.look = look.xyz;
		o.particle = 1.0;
		return o;
	}
	let sq = seqAt(u32(h1.x), u32(h1.y), t, 0.0);
	// Squash above 0 makes it narrower and taller, below 0 the other way.
	let squash = select(vec2f(1.0 - sq, 1.0 / (1.0 - sq)), vec2f(1.0 / (1.0 + sq), 1.0 + sq), sq >= 0.0);
	// Size is its half width, as Studio draws it.
	var extent = size;
	if (h3.x != 0.0) {
		// Towards the camera by ZOffset, its size on screen kept.
		let to = fx.camPos.xyz - p;
		var dist = length(to);
		if (dist == 0.0) { dist = 1.0; }
		let z = min(h3.x, dist - 0.05);
		p = p + to / dist * z;
		extent = extent * (dist - z) / dist;
	}
	let frames = h3.y * h3.z;
	var rect = vec4f(0.0, 0.0, 1.0, 1.0);
	if (frames > 1.5) {
		let f = flipFrame(h3.w, frames, t, age * picks.w + start * frames, ids.y);
		let col = f - h3.y * floor(f / h3.y);
		rect = vec4f(col / h3.y, floor(f / h3.y) / h3.z, 1.0 / h3.y, 1.0 / h3.z);
	}
	let k = corners[vi];
	let v = motion.xyz;
	let mode = look.w;
	let speed = length(v);
	var ax = fx.right.xyz;
	var ay = fx.up.xyz;
	if (mode > 0.5 && mode < 1.5) {
		let to = vec3f(fx.camPos.x - p.x, 0.0, fx.camPos.z - p.z);
		if (length(to) > 1e-9) {
			let u = normalize(to);
			ax = vec3f(u.z, 0.0, -u.x);
		}
		ay = vec3f(0.0, 1.0, 0.0);
	} else if (mode > 1.5 && mode < 2.5 && speed > 1e-6) {
		ay = v / speed;
		let side = cross(ay, fx.camPos.xyz - p);
		if (length(side) > 1e-9) { ax = normalize(side); }
	} else if (mode > 2.5 && speed > 1e-6) {
		let n = v / speed;
		let refAxis = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.y) < 0.99);
		ax = normalize(cross(refAxis, n));
		ay = cross(n, ax);
	}
	let c = cos(motion.w) * extent;
	let s = sin(motion.w) * extent;
	let pos = p + (ax * c - ay * s) * squash.x * k.x + (ay * c + ax * s) * squash.y * k.y;
	o.clip = fx.viewProj * vec4f(pos, 1.0);
	o.world = pos;
	o.uv = vec2f(select(rect.x + rect.z, rect.x, k.x < 0.0), select(rect.y + rect.w, rect.y, k.y > 0.0));
	o.colour = vec4f(colourSeq(u32(h1.z), u32(h1.w), t), alpha);
	o.look = look.xyz;
	o.particle = 1.0;
	// Its corners extent times the squash's length from p, however turned.
	o.air = fxAirFlat(p, extent * length(squash));
	return o;
}
// The effects' own curve, channel by channel, so a cyan beam stays cyan.
fn fxCurve(x: vec3f) -> vec3f {
	let p = pow(max(x, vec3f(1e-6)), vec3f(${FX_CURVE.power}));
	return pow(p / (p + ${FX_CURVE.knee}), vec3f(1.0 / 2.2));
}
@fragment fn fsFx(i: FxOut) -> @location(0) vec4f {
	let t = textureSample(image, imageSampler, i.uv);
	// The render heatmap: the pixel's share, added to what is behind.
	if (fx.light.w > 4.5) { return vec4f(fx.hazeColour.w, 0.0, 0.0, 0.0); }
	var a = t.a * i.colour.a;
	let albedo = pow(t.rgb * i.colour.rgb, vec3f(2.2));
	let added = clamp(i.look.x, 0.0, 1.0);
	if (fx.light.w > 2.5) { return vec4f(pow(min(albedo, vec3f(1.0)), vec3f(1.0 / 2.2)) * a, a * (1.0 - added)); }
	// The air's share: the particle's own (fxAirFlat), or this pixel's. Pixel
	// by pixel for every particle, it cost an A12X 6 ms with the camera
	// inside an engine's exhaust (canary.309), the screen covered many times.
	var air = i.air;
	if (air < 0.0) { air = fxAirShare(length(fx.camPos.xyz - i.world)); }
	// Under water it fades out rather than into the fog's colour, which its
	// light would add to what is behind it.
	if (fx.fog.z > 1.5) { a = a * (1.0 - air); air = 0.0; }
	let airColour = select(fx.hazeColour.rgb, fx.fogColour.rgb, fx.fog.z > 0.5);
	// Its own light (Brightness, as its square root) or the place's, then the
	// air. A beam's is scaled by its opacity before the curve; a particle's
	// after it (see FX_CURVE), so that faint ones laid one over another add up.
	let own = albedo * sqrt(max(i.look.z, 0.0));
	let lit = albedo * fx.light.rgb * ${FX_CURVE.lit};
	let light = mix(mix(own, lit, clamp(i.look.y, 0.0, 1.0)), airColour, air);
	if (i.particle > 0.5) { return vec4f(fxCurve(light * fx.camPos.w) * a, a * (1.0 - added)); }
	return vec4f(fxCurve(light * a * fx.camPos.w), a * (1.0 - added));
}
`;

/** The renderer's own, which the effects share: its pipeline maker, and its images' group. */
export interface GpuEffectsHost {
	device: GPUDevice;
	format: GPUTextureFormat;
	samples: number;
	imageLayout: GPUBindGroupLayout;
	imageSampler: GPUSampler;
	/** A pipeline made the way the renderer makes its own, set once it is ready. */
	pipeline(set: (p: GPURenderPipeline) => void, desc: GPURenderPipelineDescriptor): void;
	/** An image's group, once it has arrived. */
	imageGroup(asset: string): GPUBindGroup | undefined;
	/** Something built away from the frame, as the renderer builds on first need: see particlesGpuTest. */
	later?<T>(key: string, make: () => Promise<T>, done: (built: T) => void): void;
}

/**
 * The half-size layer's colour: the effects premultiplied over nothing, its
 * alpha how much of what is behind they cover, so laid over the frame in one
 * blend it is as they would have been drawn into it.
 */
export const HALF_LAYER: GPUTextureFormat = "rgba16float";

export class GpuEffects {
	private sim = new EffectsSim(undefined);
	/** The quality level's render distance: beams and particles past it are left out. */
	reach: number | null = null;
	/** Whether each frame estimates the particles' cover (last.cover): Particle resolution Automatic. */
	cover = false;
	private drawn!: GPURenderPipeline;
	/** Particles: an instance each, the quad built by vsParticle. */
	private particlePipe!: GPURenderPipeline;
	/** The two again, for the half-size layer (HALF_LAYER): one sample, half floats. */
	private halfDrawn: GPURenderPipeline | null = null;
	private halfParticlePipe: GPURenderPipeline | null = null;
	private instances: GPUBuffer | null = null;
	/** Instances the buffer holds room for. */
	private instanceRoom = 0;
	private layout: GPUBindGroupLayout;
	private uniform: GPUBuffer;
	private group: GPUBindGroup;
	private vertices: GPUBuffer | null = null;
	private indices: GPUBuffer | null = null;
	/** Quads the buffers hold room for. */
	private room = 0;
	private fallbacks = new Map<string, GPUBindGroup>();
	/** What the last frame drew, for the Rendering panel, and whether it moves. */
	last: Pick<EffectFrame, "beams" | "particles" | "moving" | "cover"> & {
		draws: number;
		quads: number;
	} = {
		cover: 0,
		beams: 0,
		particles: 0,
		moving: false,
		draws: 0,
		quads: 0,
	};

	constructor(private readonly host: GpuEffectsHost) {
		const d = host.device;
		this.layout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: {} },
				{ binding: 1, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
			],
		});
		this.uniform = d.createBuffer({
			size: EFFECT_BLOCK * 4,
			usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
		});
		this.group = this.groupFor(this.sim.table);
		const module = d.createShaderModule({ code: EFFECT_SHADER });
		const pipeLayout = d.createPipelineLayout({
			bindGroupLayouts: [this.layout, host.imageLayout],
		});
		// The frame's pipelines, and the half-size layer's: see HALF_LAYER.
		const pipes = (
			format: GPUTextureFormat,
			samples: number,
			particle: (p: GPURenderPipeline) => void,
			drawn: (p: GPURenderPipeline) => void,
		) => {
			const fragment: GPUFragmentState = {
				module,
				entryPoint: "fsFx",
				targets: [
					{
						format,
						blend: {
							color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
						},
					},
				],
			};
			const stride = PARTICLE_INSTANCE * 4;
			host.pipeline((p) => particle(p), {
				layout: pipeLayout,
				vertex: {
					module,
					entryPoint: "vsParticle",
					buffers: [
						{
							arrayStride: stride,
							stepMode: "instance",
							// See PARTICLE_INSTANCE.
							attributes: [
								{ shaderLocation: 0, offset: 0, format: "float32x4" },
								{ shaderLocation: 1, offset: 16, format: "float32x4" },
								{ shaderLocation: 2, offset: 32, format: "float32x4" },
								{ shaderLocation: 3, offset: 48, format: "float32" },
								{ shaderLocation: 4, offset: 52, format: "uint32x2" },
							],
						},
					],
				},
				fragment,
				primitive: { topology: "triangle-list", cullMode: "none" },
				depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
				multisample: { count: samples },
			});
			host.pipeline((p) => drawn(p), {
				layout: pipeLayout,
				vertex: {
					module,
					entryPoint: "vsFx",
					buffers: [
						{
							arrayStride: EFFECT_VERTEX * 4,
							attributes: [
								{ shaderLocation: 0, offset: 0, format: "float32x3" },
								{ shaderLocation: 1, offset: 12, format: "float32x2" },
								{ shaderLocation: 2, offset: 20, format: "unorm8x4" },
								{ shaderLocation: 3, offset: 24, format: "float32x3" },
							],
						},
					],
				},
				fragment: {
					module,
					entryPoint: "fsFx",
					targets: [
						{
							format,
							blend: {
								color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
								alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							},
						},
					],
				},
				// Both sides: a beam or a turned particle is seen from behind too.
				primitive: { topology: "triangle-list", cullMode: "none" },
				depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
				multisample: { count: samples },
			});
		};
		pipes(
			host.format,
			host.samples,
			(p) => (this.particlePipe = p),
			(p) => (this.drawn = p),
		);
		pipes(
			HALF_LAYER,
			1,
			(p) => (this.halfParticlePipe = p),
			(p) => (this.halfDrawn = p),
		);
		// The stand-ins, then Fire's, Smoke's and Sparkles' own (legacyTextures.ts).
		const images: [string, number, Uint8Array][] = [
			FALLBACK_WHITE,
			FALLBACK_DOT,
			FALLBACK_BAND,
		].map((kind) => [kind, 64, fallbackPixels(kind, 64)]);
		for (const [kind, side] of LEGACY_TEXTURES) images.push([kind, side, legacyPixels(kind, side)]);
		for (const [kind, size, pixels] of images) {
			const texture = d.createTexture({
				size: [size, size],
				format: "rgba8unorm",
				usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
			});
			d.queue.writeTexture({ texture }, pixels as BufferSource, { bytesPerRow: size * 4 }, [
				size,
				size,
			]);
			this.fallbacks.set(
				kind,
				d.createBindGroup({
					layout: host.imageLayout,
					entries: [
						{ binding: 0, resource: texture.createView() },
						{ binding: 1, resource: host.imageSampler },
					],
				}),
			);
		}
	}

	/** The emitter table's buffer: see emitterTable. */
	private table: GPUBuffer | null = null;

	/** The effects' group: their block, and `table` in a buffer of its own. */
	private groupFor(table: Float32Array): GPUBindGroup {
		const d = this.host.device;
		this.table?.destroy();
		this.table = d.createBuffer({
			size: table.byteLength,
			usage: BUFFER.STORAGE | BUFFER.COPY_DST,
		});
		d.queue.writeBuffer(this.table, 0, table as BufferSource);
		return d.createBindGroup({
			layout: this.layout,
			entries: [
				{ binding: 0, resource: { buffer: this.uniform } },
				{ binding: 1, resource: { buffer: this.table } },
			],
		});
	}

	/** The effects last given were `retuneEffects`'s: a change being made in Properties. */
	private retuned = false;

	/**
	 * The effects with other gradients and curves, the particles carrying on:
	 * see EffectsSim.retune. False, nothing changed, where more than those differ.
	 */
	retuneEffects(effects: SceneEffects | undefined): boolean {
		if (!this.sim.retune(effects)) return false;
		this.effects = effects;
		this.retuned = true;
		this.group = this.groupFor(this.sim.table);
		if (this.ringOn) this.ringGroupMake();
		return true;
	}

	/** The scene's effects, started afresh; carrying on where they are what was just retuned, written. */
	setEffects(effects: SceneEffects | undefined): void {
		if (this.retuned && this.retuneEffects(effects)) {
			this.retuned = false;
			return;
		}
		this.retuned = false;
		this.effects = effects;
		this.sim = this.ringOn ? new RingSim(effects) : new EffectsSim(effects);
		this.group = this.groupFor(this.sim.table);
		if (this.ringOn) this.ringBuffers();
	}

	/**
	 * This frame's effects into `pass`, after the see-through parts. Leaves
	 * group 0 bound to the effects' own block: the caller binds its own again.
	 */
	draw(
		pass: GPURenderPassEncoder,
		camera: Camera,
		width: number,
		height: number,
		lighting: LightingParams | undefined,
		render: RenderSettings,
		show: EffectShow,
		now: number,
		half = false,
	): void {
		// particlesGpuTest, on by default since canary.382: the particles kept on the GPU (particlesGpu.ts).
		const ring = render.features.particlesGpuTest === true;
		if (ring !== this.ringOn) this.useRing(ring);
		if (ring) {
			this.drawRing(pass, camera, width, height, lighting, render, show, now, half);
			return;
		}
		const mode = render.mode;
		const none = { beams: 0, particles: 0, moving: false, draws: 0, quads: 0, cover: 0 };
		// The lighting heatmap is of lights reaching surfaces; the wireframe of the place's shapes.
		const drawnPipe = half ? this.halfDrawn : this.drawn;
		const particlePipe = half ? this.halfParticlePipe : this.particlePipe;
		if (this.sim.empty || !lighting || !effectsShown(mode) || !drawnPipe) {
			this.last = none;
			return;
		}
		const ready = (asset: string) =>
			this.fallbacks.has(asset) || this.host.imageGroup(asset) !== undefined;
		const aspect = width / height;
		this.uploadMs = 0;
		const frame = this.sim.frame(
			{
				eye: camera.eye,
				at: camera.at,
				aspect,
				fov: camera.fovY ?? FOV,
				reach: this.reach,
				cover: this.cover,
			},
			now,
			show,
			ready,
		);
		this.last = { ...frame, draws: 0, quads: frame.quads + frame.drawn };
		if (frame.quads === 0 && frame.drawn === 0) return;
		const d = this.host.device;
		if (frame.drawn > this.instanceRoom) {
			this.instanceRoom = Math.max(frame.drawn, this.instanceRoom * 2, 256);
			this.instances?.destroy();
			this.instances = d.createBuffer({
				size: this.instanceRoom * PARTICLE_INSTANCE * 4,
				usage: BUFFER.VERTEX | BUFFER.COPY_DST,
			});
		}
		if (frame.quads > this.room) {
			this.room = Math.max(frame.quads, this.room * 2, 256);
			this.vertices?.destroy();
			this.indices?.destroy();
			this.vertices = d.createBuffer({
				size: this.room * QUAD_VERTICES * EFFECT_VERTEX * 4,
				usage: BUFFER.VERTEX | BUFFER.COPY_DST,
			});
			const indices = quadIndices(this.room);
			this.indices = d.createBuffer({
				size: indices.byteLength,
				usage: BUFFER.INDEX | BUFFER.COPY_DST,
			});
			d.queue.writeBuffer(this.indices, 0, indices);
		}
		const sending = performance.now();
		if (frame.quads > 0 && this.vertices) d.queue.writeBuffer(this.vertices, 0, frame.vertices);
		if (frame.drawn > 0 && this.instances) d.queue.writeBuffer(this.instances, 0, frame.instances);
		this.uploadMs = performance.now() - sending;
		const viewProj = multiply(
			perspective(camera.fovY ?? FOV, aspect, camera.near, camera.far, true, true),
			lookAt(camera.eye, camera.at),
		);
		d.queue.writeBuffer(
			this.uniform,
			0,
			effectBlock(
				viewProj,
				camera.eye,
				lighting,
				// No light at all: the effects in their own colours, as the parts are.
				featureBits(render.features) & FEATURE_BIT.unlit ? 3 : renderDebug(render)[0],
				airOn(render.features),
				effectShare(mode),
				frame,
			),
		);
		pass.setBindGroup(0, this.group);
		let bound: "quads" | "particles" | null = null;
		for (const batch of frame.batches) {
			const group = this.fallbacks.get(batch.texture) ?? this.host.imageGroup(batch.texture);
			if (!group) continue;
			// Beams' quads and particles' instances, farthest first, whichever comes next.
			if (batch.kind !== bound) {
				if (batch.kind === "particles") {
					if (!this.instances || !particlePipe) continue;
					pass.setPipeline(particlePipe);
					pass.setVertexBuffer(0, this.instances);
				} else {
					if (!this.vertices || !this.indices) continue;
					pass.setPipeline(drawnPipe);
					pass.setVertexBuffer(0, this.vertices);
					pass.setIndexBuffer(this.indices, "uint32");
				}
				bound = batch.kind;
			}
			pass.setBindGroup(1, group);
			if (batch.kind === "particles") pass.draw(6, batch.count, 0, batch.first);
			else pass.drawIndexed(batch.count * 6, 1, batch.first * 6);
			this.last.draws++;
		}
	}

	/** The last frame's time sending its quads, in milliseconds. */
	private uploadMs = 0;

	/** The last frame's effects time by step: see EffectSteps. */
	steps(): EffectSteps {
		return { ...this.sim.timing, upload: this.uploadMs };
	}

	// -- particlesGpuTest: the particles kept on the GPU (see particlesGpu.ts) ------

	/** The scene's effects, for a sim made again when the switch changes. */
	private effects: SceneEffects | undefined;
	private ringOn = false;
	private ringLayout: GPUBindGroupLayout | null = null;
	private ringGroup: GPUBindGroup | null = null;
	private ringPipe: GPURenderPipeline | null = null;
	private ringHalfPipe: GPURenderPipeline | null = null;
	/** Every ring's slots (RING_SLOT words each), and the frame's segments. */
	private ringSlots: GPUBuffer | null = null;
	private ringSegs: GPUBuffer | null = null;
	/** Last frame's bytes sent for particles, writes of births, segments drawn and births: for tests and the Profiler. */
	ringLast = { bytes: 0, writes: 0, segments: 0, born: 0 };

	/** The switch turned: the sim made afresh on the other path, its buffers made or given back. */
	private useRing(on: boolean): void {
		this.ringOn = on;
		this.sim = on ? new RingSim(this.effects) : new EffectsSim(this.effects);
		if (on) {
			this.ringPipelines();
			this.ringBuffers();
		} else {
			for (const b of [this.ringSlots, this.ringSegs]) b?.destroy();
			this.ringSlots = this.ringSegs = null;
			this.ringGroup = null;
		}
	}

	/** The rings' slots and the segments' table for this scene, and the group the shader reads them in. */
	private ringBuffers(): void {
		const d = this.host.device;
		const sim = this.sim as RingSim;
		this.ringSlots?.destroy();
		this.ringSegs?.destroy();
		this.ringSlots = d.createBuffer({
			size: Math.max(1, sim.slots) * RING_SLOT * 4,
			// Births written in; copied from only by tests, to read them back.
			usage: BUFFER.STORAGE | BUFFER.COPY_DST | BUFFER.COPY_SRC,
		});
		this.ringSegs = d.createBuffer({
			size: sim.segmentRoom * RING_SEGMENT * 4,
			usage: BUFFER.STORAGE | BUFFER.COPY_DST,
		});
		this.ringGroup = null;
		this.ringGroupMake();
	}

	private ringGroupMake(): void {
		if (!this.ringLayout || !this.ringSlots || !this.ringSegs || !this.table) return;
		this.ringGroup = this.host.device.createBindGroup({
			layout: this.ringLayout,
			entries: [
				{ binding: 0, resource: { buffer: this.uniform } },
				{ binding: 1, resource: { buffer: this.table } },
				{ binding: 2, resource: { buffer: this.ringSlots } },
				{ binding: 3, resource: { buffer: this.ringSegs } },
			],
		});
	}

	/** The GPU path's pipelines, built away from the frame the first time the switch is on. */
	private ringPipelines(): void {
		if (this.ringLayout) return;
		const host = this.host;
		const d = host.device;
		this.ringLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: {} },
				{ binding: 1, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
				{ binding: 2, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
				{ binding: 3, visibility: STAGE.VERTEX, buffer: { type: "read-only-storage" } },
			],
		});
		const later =
			host.later?.bind(host) ??
			(<T>(_key: string, make: () => Promise<T>, done: (built: T) => void) => {
				make().then(done);
			});
		const module = d.createShaderModule({ code: ringShader(EFFECT_SHADER) });
		const layout = d.createPipelineLayout({
			bindGroupLayouts: [this.ringLayout, host.imageLayout],
		});
		const desc = (format: GPUTextureFormat, samples: number): GPURenderPipelineDescriptor => ({
			layout,
			vertex: { module, entryPoint: "vsRing" },
			fragment: {
				module,
				entryPoint: "fsFx",
				targets: [
					{
						format,
						blend: {
							color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
							alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
						},
					},
				],
			},
			// Four corners a particle, one strip an instance.
			primitive: { topology: "triangle-strip", cullMode: "none" },
			depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
			multisample: { count: samples },
		});
		later(
			"Particles on the GPU",
			() => d.createRenderPipelineAsync(desc(host.format, host.samples)),
			(p) => {
				this.ringPipe = p;
			},
		);
		later(
			"Particles on the GPU, half size",
			() => d.createRenderPipelineAsync(desc(HALF_LAYER, 1)),
			(p) => {
				this.ringHalfPipe = p;
			},
		);
		this.ringGroupMake();
	}

	/** draw, on the GPU path: the births written into their slots, then each emitter's ring drawn. */
	private drawRing(
		pass: GPURenderPassEncoder,
		camera: Camera,
		width: number,
		height: number,
		lighting: LightingParams | undefined,
		render: RenderSettings,
		show: EffectShow,
		now: number,
		half: boolean,
	): void {
		const mode = render.mode;
		const none = { beams: 0, particles: 0, moving: false, draws: 0, quads: 0, cover: 0 };
		const drawnPipe = half ? this.halfDrawn : this.drawn;
		const particlePipe = half ? this.ringHalfPipe : this.ringPipe;
		this.ringLast = { bytes: 0, writes: 0, segments: 0, born: 0 };
		if (this.sim.empty || !lighting || !effectsShown(mode) || !drawnPipe) {
			this.last = none;
			return;
		}
		const slots = this.ringSlots;
		const segs = this.ringSegs;
		const ringGroup = this.ringGroup;
		// Still building: nothing moved on or drawn until it is (the renderer draws again once built).
		if (!particlePipe || !ringGroup || !slots || !segs) {
			this.last = none;
			return;
		}
		const sim = this.sim as RingSim;
		const ready = (asset: string) =>
			this.fallbacks.has(asset) || this.host.imageGroup(asset) !== undefined;
		const aspect = width / height;
		this.uploadMs = 0;
		const frame = sim.frame(
			{
				eye: camera.eye,
				at: camera.at,
				aspect,
				fov: camera.fovY ?? FOV,
				reach: this.reach,
				cover: this.cover,
			},
			now,
			show,
			ready,
		);
		this.last = { ...frame, draws: 0, quads: frame.quads + frame.drawn };
		const d = this.host.device;
		const sending = performance.now();
		// The births written straight into their slots, as they are: queue writes,
		// which land before the frame's commands, with no pass or submit of their
		// own. (A compute pass submitted from inside the frame's open render pass
		// was the one submit of its kind; Safari logged "Invalid CommandEncoder"
		// once with it on.) An emitter's births take consecutive slots until its
		// ring wraps, so they go in runs: a write or two an emitter.
		if (sim.born > 0) {
			const words = sim.births;
			const slotOf = sim.birthSlots;
			let i = 0;
			while (i < sim.born) {
				let n = 1;
				while (
					i + n < sim.born &&
					slotOf[4 + (i + n) * RING_SLOT + 15] === slotOf[4 + i * RING_SLOT + 15] + n
				)
					n++;
				d.queue.writeBuffer(
					slots,
					slotOf[4 + i * RING_SLOT + 15] * RING_SLOT * 4,
					words,
					4 + i * RING_SLOT,
					n * RING_SLOT,
				);
				this.ringLast.writes++;
				i += n;
			}
			this.ringLast.bytes += sim.born * RING_SLOT * 4;
			this.ringLast.born = sim.born;
		}
		if (frame.drawn > 0) {
			const words = sim.segmentRoom * RING_SEGMENT;
			d.queue.writeBuffer(segs, 0, sim.segments, 0, words);
			this.ringLast.bytes += words * 4;
			this.ringLast.segments = sim.segmentCount;
		}
		if (frame.quads === 0 && frame.drawn === 0) {
			this.uploadMs = performance.now() - sending;
			return;
		}
		if (frame.quads > this.room) {
			this.room = Math.max(frame.quads, this.room * 2, 256);
			this.vertices?.destroy();
			this.indices?.destroy();
			this.vertices = d.createBuffer({
				size: this.room * QUAD_VERTICES * EFFECT_VERTEX * 4,
				usage: BUFFER.VERTEX | BUFFER.COPY_DST,
			});
			const indices = quadIndices(this.room);
			this.indices = d.createBuffer({
				size: indices.byteLength,
				usage: BUFFER.INDEX | BUFFER.COPY_DST,
			});
			d.queue.writeBuffer(this.indices, 0, indices);
		}
		if (frame.quads > 0 && this.vertices) d.queue.writeBuffer(this.vertices, 0, frame.vertices);
		this.uploadMs = performance.now() - sending;
		const viewProj = multiply(
			perspective(camera.fovY ?? FOV, aspect, camera.near, camera.far, true, true),
			lookAt(camera.eye, camera.at),
		);
		d.queue.writeBuffer(
			this.uniform,
			0,
			effectBlock(
				viewProj,
				camera.eye,
				lighting,
				featureBits(render.features) & FEATURE_BIT.unlit ? 3 : renderDebug(render)[0],
				airOn(render.features),
				effectShare(mode),
				frame,
			),
		);
		let bound: "quads" | "particles" | null = null;
		for (const batch of frame.batches) {
			const group = this.fallbacks.get(batch.texture) ?? this.host.imageGroup(batch.texture);
			if (!group) continue;
			// Beams' quads and the rings' segments, farthest first, each with its own group 0.
			if (batch.kind !== bound) {
				if (batch.kind === "particles") {
					pass.setPipeline(particlePipe);
					pass.setBindGroup(0, ringGroup);
				} else {
					if (!this.vertices || !this.indices) continue;
					pass.setPipeline(drawnPipe);
					pass.setBindGroup(0, this.group);
					pass.setVertexBuffer(0, this.vertices);
					pass.setIndexBuffer(this.indices, "uint32");
				}
				bound = batch.kind;
			}
			pass.setBindGroup(1, group);
			if (batch.kind === "particles") pass.draw(4, batch.count, 0, batch.first);
			else pass.drawIndexed(batch.count * 6, 1, batch.first * 6);
			this.last.draws++;
		}
	}

	destroy(): void {
		for (const b of [this.ringSlots, this.ringSegs]) b?.destroy();
		this.vertices?.destroy();
		this.indices?.destroy();
		this.instances?.destroy();
		this.table?.destroy();
		this.uniform.destroy();
	}
}
