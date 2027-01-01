/**
 * An estimate of the GPU memory a view holds: every texture and buffer it
 * makes, by what it is for, from the sizes it asks for. The browser and the
 * driver add their own on top -- padding, compression, the canvas's buffers,
 * which are estimated here as `canvasBytes` says -- so it is a floor, and
 * named an estimate wherever it is shown.
 *
 * Counted as each is made (WebGPU's createTexture and createBuffer, WebGL2's
 * storage calls on whatever is bound) and taken off when it is destroyed or
 * deleted, or when the browser collects one dropped without either.
 */

import type { ShaderCount } from "./shaderCount.js";

/** What a texture or buffer is for, as the Performance panel lists them. */
export type MemoryKind =
	| "frame"
	| "shadows"
	| "reflections"
	| "images"
	| "meshes"
	| "buffers"
	| "canvas";

/** Each kind's words, in the order they are listed. */
export const MEMORY_KINDS: Record<MemoryKind, string> = {
	frame: "Frame targets",
	shadows: "Shadow and sky maps",
	reflections: "Reflections",
	images: "Images and materials",
	meshes: "Meshes and parts",
	buffers: "Other buffers",
	canvas: "Canvas (estimated)",
};

export interface MemoryUse {
	/** Bytes in all. */
	total: number;
	/** By kind, the largest first; kinds holding nothing left out. */
	kinds: { kind: MemoryKind; bytes: number; count: number }[];
	/**
	 * Each texture, and each buffer, alike ones together, the largest first:
	 * what made it, its format and size. For finding what to cut. Absent
	 * from results saved before canary.319.
	 */
	items?: MemoryItem[];
}

/** One texture, or several alike, as the memory list shows them. */
export interface MemoryItem {
	kind: MemoryKind;
	/** Its label, or else the renderer's function that made it ("" where neither says). */
	name: string;
	/** The format and size, as "rgba16float 2732×1876", "depth32float 1024×1024×12", "buffer". */
	what: string;
	/** How many alike, and their bytes together. */
	count: number;
	bytes: number;
}

/** What a texture or buffer is, besides its kind and bytes: see MemoryItem. */
export interface MemoryDetail {
	name: string;
	what: string;
}

/**
 * The function that asked for a texture or buffer, from the call stack: the
 * first one past this file's own and the device's. Method names survive the
 * build's minifying, so on the site this names the renderer's method
 * (sizeGlow, prepareCells); a local function's name may not. Read only as a
 * texture or buffer is made, which is seldom.
 */
export function madeBy(stack: string | undefined = new Error().stack): string {
	for (const line of (stack ?? "").split(/\r?\n/).slice(1)) {
		const m = /^\s*at\s+(?:async\s+)?(?:new\s+)?([^\s(]+)/.exec(line) ?? /^([^@\s]+)@/.exec(line);
		const name = m?.[1]?.split(".").pop();
		// A frame with no function's name (an arrow function, a file's path), or the language's own.
		if (!name || name.length < 3 || !/^[A-Za-z_$][\w$]*$/.test(name)) continue;
		if (/^(map|forEach|from|reduce|call|bind|then|all|Promise|Array|Map|Set)$/.test(name)) continue;
		if (
			/^(madeBy|createTexture|createBuffer|countedMakers|add|get|apply|<anonymous>|anonymous|eval)$/.test(
				name,
			)
		)
			continue;
		return name;
	}
	return "";
}

/** Bytes a texel takes, by WebGPU's format names; WebGL2's are named as these. */
const TEXEL: Record<string, number> = {
	r8unorm: 1,
	r8uint: 1,
	r8snorm: 1,
	rg8unorm: 2,
	rg8uint: 2,
	r16float: 2,
	r16uint: 2,
	rgba8unorm: 4,
	"rgba8unorm-srgb": 4,
	bgra8unorm: 4,
	"bgra8unorm-srgb": 4,
	rg16float: 4,
	r32float: 4,
	r32uint: 4,
	rg11b10ufloat: 4,
	rgb10a2unorm: 4,
	depth24plus: 4,
	"depth24plus-stencil8": 4,
	depth32float: 4,
	depth16unorm: 2,
	"astc-4x4-unorm": 1,
	rgba16float: 8,
	rg32float: 8,
	rgba32float: 16,
	rgba32uint: 16,
};

/** Bytes a texel takes in `format`; 4 for one not listed. */
export function texelBytes(format: string): number {
	return TEXEL[format] ?? 4;
}

/** A texture's bytes: every mip level of every layer, every sample. */
export function textureBytes(
	format: string,
	width: number,
	height: number,
	layers = 1,
	mips = 1,
	samples = 1,
): number {
	let texels = 0;
	for (let level = 0; level < mips; level++)
		texels += Math.max(1, width >> level) * Math.max(1, height >> level);
	return texels * layers * samples * texelBytes(format);
}

/**
 * The canvas's own buffers, which the page does not make: two the size of
 * the canvas (the one shown and the one drawn), and for WebGL2's own 4x
 * MSAA, four samples a pixel of colour and of depth besides.
 */
export function canvasBytes(width: number, height: number, contextSamples = 1): number {
	const pixels = width * height;
	const msaa = contextSamples > 1 ? pixels * contextSamples * 8 : 0;
	return pixels * 4 * 2 + msaa;
}

/** What a view has made, by what it is for. */
export class GpuMemory {
	private held = new Map<object, { kind: MemoryKind; bytes: number; detail?: MemoryDetail }>();
	private totals = new Map<MemoryKind, { bytes: number; count: number }>();
	/** A texture or buffer dropped without being destroyed comes off when it is collected. */
	private gone =
		typeof FinalizationRegistry === "undefined"
			? null
			: new FinalizationRegistry<{ kind: MemoryKind; bytes: number }>((was) => this.take(was));

	add(thing: object, kind: MemoryKind, bytes: number, detail?: MemoryDetail): void {
		this.remove(thing);
		const entry = { kind, bytes, ...(detail ? { detail } : {}) };
		this.held.set(thing, entry);
		this.put(entry);
		this.gone?.register(thing, entry, thing);
	}

	remove(thing: object): void {
		const was = this.held.get(thing);
		if (!was) return;
		this.held.delete(thing);
		this.gone?.unregister(thing);
		this.take(was);
	}

	/**
	 * Every WebGPU texture and buffer still held, destroyed. Safari frees a
	 * destroyed device's memory only when the device is collected, which a
	 * profile's ten rebuilds outran; each destroyed alone is freed at once.
	 */
	destroyAll(): void {
		for (const thing of [...this.held.keys()]) {
			try {
				(thing as { destroy?: () => void }).destroy?.();
			} catch {
				// Its device already gone.
			}
		}
	}

	use(canvas?: number): MemoryUse {
		// Every frame's stats asked for it; it changes only as things are made
		// and let go (page review, 2 Dec 2026).
		const kept = this.kept;
		if (kept && kept.canvas === canvas) return kept.use;
		const use = this.made(canvas);
		this.kept = { canvas, use };
		return use;
	}

	/** The last `use`, until something is made or let go. */
	private kept: { canvas: number | undefined; use: MemoryUse } | null = null;

	private made(canvas?: number): MemoryUse {
		const kinds = [...this.totals]
			.filter(([, t]) => t.bytes > 0)
			.map(([kind, t]) => ({ kind, bytes: t.bytes, count: t.count }));
		if (canvas) kinds.push({ kind: "canvas", bytes: canvas, count: 1 });
		kinds.sort((a, b) => b.bytes - a.bytes);
		// Each item, listed only when read: every frame's stats asked for the
		// use, and as the camera moved and buffers came and went, every frame
		// went through all of them for a list nothing read.
		let items: MemoryItem[] | null = null;
		const list = () => {
			if (items) return items;
			items = this.items();
			if (canvas) {
				items.push({ kind: "canvas", name: "canvas", what: "estimated", count: 1, bytes: canvas });
				items.sort((a, b) => b.bytes - a.bytes);
			}
			return items;
		};
		return {
			total: kinds.reduce((n, k) => n + k.bytes, 0),
			kinds,
			get items() {
				return list();
			},
		};
	}

	/** What is held, alike ones together (same kind, maker, format and size), the largest first. */
	private items(): MemoryItem[] {
		const by = new Map<string, MemoryItem>();
		for (const { kind, bytes, detail } of this.held.values()) {
			if (bytes <= 0) continue;
			const name = detail?.name ?? "";
			const what = detail?.what ?? "";
			const key = `${kind}|${name}|${what}`;
			const item = by.get(key);
			if (item) {
				item.count++;
				item.bytes += bytes;
			} else by.set(key, { kind, name, what, count: 1, bytes });
		}
		return [...by.values()].sort((a, b) => b.bytes - a.bytes);
	}

	private put({ kind, bytes }: { kind: MemoryKind; bytes: number }): void {
		this.kept = null;
		const t = this.totals.get(kind) ?? { bytes: 0, count: 0 };
		this.totals.set(kind, { bytes: t.bytes + bytes, count: t.count + 1 });
	}

	private take({ kind, bytes }: { kind: MemoryKind; bytes: number }): void {
		this.kept = null;
		const t = this.totals.get(kind);
		if (!t) return;
		this.totals.set(kind, { bytes: t.bytes - bytes, count: t.count - 1 });
	}
}

/** WebGPU's usage bits this needs, as numbers: the globals are not there in tests. */
const BUFFER_VERTEX = 0x20;
const BUFFER_INDEX = 0x10;
const TEXTURE_COPY_DST = 0x02;

/**
 * A texture's label that says its kind outright (gpuTextureKind), for one
 * whose making would tell it wrong: the frame and its depth, copied into,
 * are frame targets, not images; a Sky's six faces are images, not a
 * reflection cube. The rest of the label names it in the GPU's messages.
 */
export function memoryLabel(kind: MemoryKind, name: string): string {
	return `${kind}: ${name}`;
}

/** A label's name, past the kind memoryLabel puts before it. */
function labelName(label: string | undefined): string {
	if (!label) return "";
	const at = label.indexOf(": ");
	return at >= 0 && label.slice(0, at) in MEMORY_KINDS ? label.slice(at + 2) : label;
}

/** The kind a label made by memoryLabel says; undefined for any other. */
function labelKind(label: string | undefined): MemoryKind | undefined {
	const at = label?.indexOf(": ") ?? -1;
	if (!label || at < 0) return undefined;
	const kind = label.slice(0, at);
	return kind in MEMORY_KINDS ? (kind as MemoryKind) : undefined;
}

/**
 * What a WebGPU texture is for: as its label says (memoryLabel), or else
 * from how it is made: a depth array, the sun's and sky's maps; six layers,
 * a reflection cube; filled by copying, an image, a material's texture or a
 * Sky's; anything else, a frame target.
 */
export function gpuTextureKind(desc: GPUTextureDescriptor): MemoryKind {
	const said = labelKind(desc.label);
	if (said) return said;
	const [, , layers = 1] = sizeOf(desc.size);
	if (desc.format.startsWith("depth") && layers > 1) return "shadows";
	if (layers === 6) return "reflections";
	if (desc.usage & TEXTURE_COPY_DST) return "images";
	return "frame";
}

function sizeOf(size: GPUExtent3D): [number, number, number] {
	if (Array.isArray(size) || ArrayBuffer.isView(size)) {
		const s = [...(size as Iterable<number>)];
		return [s[0] ?? 1, s[1] ?? 1, s[2] ?? 1];
	}
	const d = size as GPUExtent3DDict;
	return [d.width, d.height ?? 1, d.depthOrArrayLayers ?? 1];
}

/** Counts every texture and buffer `device` makes from now on into `memory`. */
export function trackWebGpu(device: GPUDevice, memory: GpuMemory): void {
	const counting = countedMakers(device, memory);
	device.createTexture = counting.createTexture;
	device.createBuffer = counting.createBuffer;
}

/**
 * `device` as one view sees it: what it makes counted into that view's
 * `memory`, the device itself untouched, so views made one after another on
 * one device each count, and give back, their own (see WebGpuView.init).
 * `count`: told of each pipeline asked for.
 * Everything else is the device's own, called on it.
 */
export function trackedDevice(
	device: GPUDevice,
	memory: GpuMemory,
	shaders?: ShaderLog,
	count?: ShaderCount,
): GPUDevice {
	const counting = countedMakers(device, memory);
	const told = {
		...(shaders ? loggedMakers(device, shaders) : {}),
		...(count
			? {
					createRenderPipelineAsync: count.counted(device.createRenderPipelineAsync.bind(device)),
					createComputePipelineAsync: count.counted(device.createComputePipelineAsync.bind(device)),
				}
			: {}),
	};
	const bound = new Map<PropertyKey, unknown>();
	return new Proxy(device, {
		get(target, key) {
			if (key === "createTexture") return counting.createTexture;
			if (key === "createBuffer") return counting.createBuffer;
			if (key in told) return told[key as keyof typeof told];
			const value = Reflect.get(target, key, target);
			if (typeof value !== "function") return value;
			let fn = bound.get(key);
			if (!fn) bound.set(key, (fn = value.bind(target)));
			return fn;
		},
	});
}

/** The shader modules a device made lately, each with its code: asked why, once a frame is refused. */
export type ShaderLog = { module: GPUShaderModule; code: string }[];

/**
 * How many of the latest modules are kept. Each holds its code and its
 * compiled shader alive; keeping every one made -- thousands as the levels'
 * pipelines warm -- ran a test's device out of memory. A refused frame's
 * shader is one built just before it, as a station or a switch changed.
 */
export const SHADERS_KEPT = 48;

/**
 * Each shader module made, the latest kept with its code in `log`. Nothing is asked of
 * it as it is made: its compile errors are read only after the GPU refuses a
 * frame (see `shaderErrors`), as Safari's "Invalid CommandEncoder" does not
 * name the shader that caused it.
 */
function loggedMakers(device: GPUDevice, log: ShaderLog): Pick<GPUDevice, "createShaderModule"> {
	const makeModule = device.createShaderModule.bind(device);
	return {
		createShaderModule(desc: GPUShaderModuleDescriptor) {
			const module = makeModule(desc);
			log.push({ module, code: desc.code });
			if (log.length > SHADERS_KEPT) log.splice(0, log.length - SHADERS_KEPT);
			return module;
		},
	};
}

/** Every compile error of the modules in `log`, each with the line it is on. */
export async function shaderErrors(log: ShaderLog): Promise<string[]> {
	const out: string[] = [];
	for (const { module, code } of log) {
		const info = await module.getCompilationInfo?.().catch(() => null);
		for (const m of info?.messages ?? []) {
			if (m.type !== "error") continue;
			const line = code.split("\n")[m.lineNum - 1]?.trim().slice(0, 160) ?? "";
			out.push(
				`Shader error at line ${m.lineNum}:${m.linePos}: ${m.message}${line ? ` | ${line}` : ""}`,
			);
		}
	}
	return out;
}

/** createTexture and createBuffer on `device`, each counted into `memory`. */
function countedMakers(
	device: GPUDevice,
	memory: GpuMemory,
): Pick<GPUDevice, "createTexture" | "createBuffer"> {
	const makeTexture = device.createTexture.bind(device);
	const createTexture = (desc: GPUTextureDescriptor) => {
		const texture = makeTexture(desc);
		const [w, h, layers] = sizeOf(desc.size);
		const bytes = textureBytes(
			desc.format,
			w,
			h,
			desc.dimension === "3d" ? 1 : layers,
			desc.mipLevelCount ?? 1,
			desc.sampleCount ?? 1,
		);
		const name = labelName(desc.label) || madeBy();
		const dims = desc.dimension === "3d" || layers > 1 ? `${w}×${h}×${layers}` : `${w}×${h}`;
		const extra = [
			(desc.mipLevelCount ?? 1) > 1 ? `${desc.mipLevelCount} levels` : "",
			(desc.sampleCount ?? 1) > 1 ? `${desc.sampleCount}× samples` : "",
		].filter(Boolean);
		memory.add(texture, gpuTextureKind(desc), desc.dimension === "3d" ? bytes * layers : bytes, {
			name,
			what: `${desc.format} ${dims}${extra.length ? `, ${extra.join(", ")}` : ""}`,
		});
		const destroy = texture.destroy.bind(texture);
		texture.destroy = () => {
			memory.remove(texture);
			destroy();
		};
		return texture;
	};
	const makeBuffer = device.createBuffer.bind(device);
	const createBuffer = (desc: GPUBufferDescriptor) => {
		const buffer = makeBuffer(desc);
		const kind = desc.usage & (BUFFER_VERTEX | BUFFER_INDEX) ? "meshes" : "buffers";
		// Buffers by their label only: they are made too often to read the stack for each.
		memory.add(buffer, kind, desc.size, { name: labelName(desc.label) || "", what: "buffer" });
		const destroy = buffer.destroy.bind(buffer);
		buffer.destroy = () => {
			memory.remove(buffer);
			destroy();
		};
		return buffer;
	};
	return { createTexture, createBuffer };
}

/** WebGL2's internal formats, as the names TEXEL knows them by. */
const GL_FORMATS: Record<number, string> = {
	0x8229: "r8unorm", // R8
	0x8232: "r8uint", // R8UI
	0x822b: "rg8unorm", // RG8
	0x8238: "rg8uint", // RG8UI
	0x822d: "r16float", // R16F
	0x8058: "rgba8unorm", // RGBA8
	0x8c43: "rgba8unorm-srgb", // SRGB8_ALPHA8
	0x1908: "rgba8unorm", // RGBA
	0x822f: "rg16float", // RG16F
	0x822e: "r32float", // R32F
	0x8236: "r32uint", // R32UI
	0x8c3a: "rg11b10ufloat", // R11F_G11F_B10F
	0x881a: "rgba16float", // RGBA16F
	0x8814: "rgba32float", // RGBA32F
	0x81a5: "depth16unorm", // DEPTH_COMPONENT16
	0x81a6: "depth24plus", // DEPTH_COMPONENT24
	0x8cac: "depth32float", // DEPTH_COMPONENT32F
	0x88f0: "depth24plus-stencil8", // DEPTH24_STENCIL8
};

const glFormat = (internal: number) => GL_FORMATS[internal] ?? "rgba8unorm";

/**
 * Counts what `gl` stores from now on into `memory`: textures by their
 * storage calls (on whichever texture is bound to the target), renderbuffers
 * likewise, buffers by bufferData; each taken off when deleted.
 */
export function trackWebGl2(gl: WebGL2RenderingContext, memory: GpuMemory): void {
	const bound = new Map<number, WebGLTexture | null>();
	const boundBuffer = new Map<number, WebGLBuffer | null>();
	let renderbuffer: WebGLRenderbuffer | null = null;
	/** Bytes each texture holds, by level and face, for texImage's one level at a time. */
	const levels = new WeakMap<WebGLTexture, Map<string, number>>();
	const kinds = new WeakMap<WebGLTexture, MemoryKind>();

	const target = (t: number) =>
		t >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && t <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z
			? gl.TEXTURE_CUBE_MAP
			: t;
	const texKind = (t: number, format: string, layers: number): MemoryKind => {
		if (t === gl.TEXTURE_CUBE_MAP) return "reflections";
		if (format.startsWith("depth") && layers > 1) return "shadows";
		return "frame";
	};
	const record = (texture: WebGLTexture, kind: MemoryKind) => {
		const sum = [...(levels.get(texture)?.values() ?? [])].reduce((n, b) => n + b, 0);
		memory.add(texture, kinds.get(texture) ?? kind, sum, { name: madeBy(), what: "" });
	};

	const bindTexture = gl.bindTexture.bind(gl);
	gl.bindTexture = (t, texture) => {
		bound.set(t, texture);
		bindTexture(t, texture);
	};
	const storage = (
		t: number,
		mips: number,
		internal: number,
		w: number,
		h: number,
		layers: number,
	) => {
		const texture = bound.get(t);
		if (!texture) return;
		const format = glFormat(internal);
		const faces = t === gl.TEXTURE_CUBE_MAP ? 6 : 1;
		levels.set(texture, new Map([["all", textureBytes(format, w, h, layers * faces, mips)]]));
		record(texture, texKind(t, format, layers * faces));
	};
	const storage2D = gl.texStorage2D.bind(gl);
	gl.texStorage2D = (t, mips, internal, w, h) => {
		storage2D(t, mips, internal, w, h);
		storage(t, mips, internal, w, h, 1);
	};
	const storage3D = gl.texStorage3D.bind(gl);
	gl.texStorage3D = (t, mips, internal, w, h, d) => {
		storage3D(t, mips, internal, w, h, d);
		storage(t, mips, internal, w, h, d);
	};
	// texImage2D: a level of a face at a time, or an image's level 0 with
	// generateMipmap after; counted as the level given, the mips added by
	// generateMipmap below.
	const image2D = gl.texImage2D.bind(gl) as (...args: unknown[]) => void;
	(gl as { texImage2D: unknown }).texImage2D = (...args: unknown[]) => {
		image2D(...args);
		const [t, level, internal] = args as [number, number, number];
		const texture = bound.get(target(t));
		if (!texture) return;
		let w: number;
		let h: number;
		if (typeof args[3] === "number" && typeof args[4] === "number" && args.length >= 9) {
			w = args[3] as number;
			h = args[4] as number;
		} else {
			const source = args[args.length - 1] as { width?: number; height?: number } | null;
			w = source?.width ?? 0;
			h = source?.height ?? 0;
		}
		const map = levels.get(texture) ?? new Map<string, number>();
		map.set(`${t}:${level}`, textureBytes(glFormat(internal), w, h));
		levels.set(texture, map);
		// Filled from an image: an image, a material's texture or a Sky's.
		if (args.length < 9) kinds.set(texture, "images");
		record(texture, texKind(target(t), glFormat(internal), 1));
	};
	// Filled by parts after its storage: the material textures' array, a Sky's faces.
	const filled = (t: number) => {
		const texture = bound.get(target(t));
		if (!texture || kinds.get(texture) === "images") return;
		kinds.set(texture, "images");
		record(texture, "images");
	};
	const sub2D = gl.texSubImage2D.bind(gl) as (...args: unknown[]) => void;
	(gl as { texSubImage2D: unknown }).texSubImage2D = (...args: unknown[]) => {
		sub2D(...args);
		filled(args[0] as number);
	};
	const sub3D = gl.texSubImage3D.bind(gl) as (...args: unknown[]) => void;
	(gl as { texSubImage3D: unknown }).texSubImage3D = (...args: unknown[]) => {
		sub3D(...args);
		filled(args[0] as number);
	};
	const generateMipmap = gl.generateMipmap.bind(gl);
	gl.generateMipmap = (t) => {
		generateMipmap(t);
		const texture = bound.get(t);
		const map = texture ? levels.get(texture) : undefined;
		if (!texture || !map || map.has("all")) return;
		// A full chain is a third more than its top level.
		for (const [key, bytes] of map) if (key.endsWith(":0")) map.set(`${key}:mips`, bytes / 3);
		record(texture, "frame");
	};
	const deleteTexture = gl.deleteTexture.bind(gl);
	gl.deleteTexture = (texture) => {
		if (texture) memory.remove(texture);
		deleteTexture(texture);
	};

	const bindRenderbuffer = gl.bindRenderbuffer.bind(gl);
	gl.bindRenderbuffer = (t, rb) => {
		renderbuffer = rb;
		bindRenderbuffer(t, rb);
	};
	const rbStorage = gl.renderbufferStorage.bind(gl);
	gl.renderbufferStorage = (t, internal, w, h) => {
		rbStorage(t, internal, w, h);
		if (renderbuffer) memory.add(renderbuffer, "frame", textureBytes(glFormat(internal), w, h));
	};
	const rbStorageMs = gl.renderbufferStorageMultisample.bind(gl);
	gl.renderbufferStorageMultisample = (t, samples, internal, w, h) => {
		rbStorageMs(t, samples, internal, w, h);
		if (renderbuffer)
			memory.add(
				renderbuffer,
				"frame",
				textureBytes(glFormat(internal), w, h, 1, 1, Math.max(1, samples)),
			);
	};
	const deleteRenderbuffer = gl.deleteRenderbuffer.bind(gl);
	gl.deleteRenderbuffer = (rb) => {
		if (rb) memory.remove(rb);
		deleteRenderbuffer(rb);
	};

	const bindBuffer = gl.bindBuffer.bind(gl);
	gl.bindBuffer = (t, buffer) => {
		boundBuffer.set(t, buffer);
		bindBuffer(t, buffer);
	};
	const bufferData = gl.bufferData.bind(gl) as (...args: unknown[]) => void;
	(gl as { bufferData: unknown }).bufferData = (...args: unknown[]) => {
		bufferData(...args);
		const [t, data] = args as [number, number | ArrayBufferView | ArrayBuffer | null];
		const buffer = boundBuffer.get(t);
		if (!buffer) return;
		const bytes =
			typeof data === "number"
				? data
				: data && "byteLength" in data
					? // bufferData(target, view, usage, srcOffset, length): the part sent.
						args.length >= 5 && typeof args[4] === "number" && ArrayBuffer.isView(data)
						? (args[4] as number) *
							((data as unknown as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1)
						: data.byteLength
					: 0;
		const kind = t === gl.ARRAY_BUFFER || t === gl.ELEMENT_ARRAY_BUFFER ? "meshes" : "buffers";
		memory.add(buffer, kind, bytes);
	};
	const deleteBuffer = gl.deleteBuffer.bind(gl);
	gl.deleteBuffer = (buffer) => {
		if (buffer) memory.remove(buffer);
		deleteBuffer(buffer);
	};
}

/** Bytes as the panel says them: MB to one place under 10, whole above; KB below 1 MB. */
export function memoryText(bytes: number): string {
	const mb = bytes / (1024 * 1024);
	if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	return `${mb < 10 ? mb.toFixed(1) : Math.round(mb).toLocaleString("en")} MB`;
}

/** One memory item in words: what made it, its format and size, how many, and the bytes. */
export function memoryItemText(item: MemoryItem): string {
	const name = item.name || "(unnamed)";
	const what = item.what ? ` · ${item.what}` : "";
	const count = item.count > 1 ? ` ×${item.count}` : "";
	return `${name}${what}${count}`;
}

/**
 * A report's list of what holds the memory, largest first, at most `limit`
 * rows; what is past them summed in a last row. Empty for a result saved
 * before the list was kept.
 */
export function memoryItemLines(use: MemoryUse, limit = 40): string[] {
	const items = use.items ?? [];
	if (items.length === 0) return [];
	const shown = items.slice(0, limit);
	const rest = items.slice(limit);
	const lines = ["GPU memory, each (largest first):"];
	for (const item of shown)
		lines.push(
			`  ${memoryText(item.bytes).padStart(8)}  ${MEMORY_KINDS[item.kind].padEnd(21)} ${memoryItemText(item)}`,
		);
	if (rest.length > 0)
		lines.push(
			`  ${memoryText(rest.reduce((n, i) => n + i.bytes, 0)).padStart(8)}  ${rest.length} more, smaller`,
		);
	return lines;
}

/** A report's line: the total, then each kind, largest first. */
export function memoryLine(use: MemoryUse): string {
	const kinds = use.kinds.map((k) => `${MEMORY_KINDS[k.kind]} ${memoryText(k.bytes)}`).join(", ");
	return `GPU memory (estimate): ${memoryText(use.total)}${kinds ? ` (${kinds})` : ""}`;
}

/**
 * The memory bar's parts: each kind holding anything, in MEMORY_KINDS's
 * order rather than by size, so a part keeps its place and colour as the
 * amounts change; and its share of the whole, 0 to 1.
 */
export function memoryParts(use: MemoryUse): { kind: MemoryKind; bytes: number; share: number }[] {
	const order = Object.keys(MEMORY_KINDS) as MemoryKind[];
	return [...use.kinds]
		.filter((k) => k.bytes > 0)
		.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
		.map((k) => ({ kind: k.kind, bytes: k.bytes, share: use.total > 0 ? k.bytes / use.total : 0 }));
}

/** A share as the bar's key says it: a whole percent, or under 1%. */
export function shareText(share: number): string {
	const pc = share * 100;
	return pc > 0 && pc < 1 ? "under 1%" : `${Math.round(pc)}%`;
}
