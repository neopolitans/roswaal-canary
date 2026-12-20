/**
 * SketchbookEffect's colour on Dawn: a made-up night scene, a red deck and
 * wooden benches lit by warm PointLights and SpotLights under a dim moon,
 * with a ColorCorrectionEffect that lifts the contrast. The page's colour
 * is the frame's flattened, thinned and let down, never turned to another
 * hue: wherever the frame is coloured, the page is not of the opposite hue.
 * Counted by the frame's luminance, at the levels the page is drawn at.
 * Without an adapter the tests are skipped.
 *
 * SKETCHBOOK_CAPTURES names a folder to write each frame into as a PNG.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prop, PropType, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import type { AntialiasMode } from "../src/extensions/placeEditor/app/viewport/antialias.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { SKETCHBOOK_PALETTE_COLOURS } from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene, type PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const WIDTH = 960;
const HEIGHT = 640;
const CAPTURES = process.env.SKETCHBOOK_CAPTURES;

const held: unknown[] = [];
async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
		const gpu = await dawnGpu(create, held);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		return adapter ? { gpu, globals } : null;
	} catch {
		return null;
	}
}
const found = await dawn();

function standInCanvas() {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	const canvas = {
		width: WIDTH,
		height: HEIGHT,
		clientWidth: WIDTH,
		clientHeight: HEIGHT,
		getContext: () => context,
	};
	const context = {
		canvas,
		configure(desc: GPUCanvasConfiguration) {
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? 0x10;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			if (!texture)
				texture = device.createTexture({
					size: [canvas.width, canvas.height],
					format,
					usage: usage | 0x01,
				});
			return texture;
		},
	};
	return {
		canvas,
		current: () => (device && texture ? { device, texture, format } : null),
	};
}

async function pixels(shown: {
	device: GPUDevice;
	texture: GPUTexture;
	format: GPUTextureFormat;
}): Promise<Uint8Array> {
	const { device, texture, format } = shown;
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(bytes.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	if (format.startsWith("bgra"))
		for (let i = 0; i < out.length; i += 4) [out[i], out[i + 2]] = [out[i + 2], out[i]];
	return out;
}

function savePng(name: string, rgba: Uint8Array): void {
	if (!CAPTURES) return;
	const chunk = (type: string, data: Uint8Array) => {
		const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc32(body), body.length + 4);
		return out;
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(WIDTH, 0);
	head.writeUInt32BE(HEIGHT, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
	for (let y = 0; y < HEIGHT; y++)
		raw.set(rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4), y * (WIDTH * 4 + 1) + 1);
	mkdirSync(CAPTURES, { recursive: true });
	writeFileSync(
		path.join(CAPTURES, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

function inst(
	className: string,
	props: Record<string, [PropType, unknown]>,
	children: RbxInstance[] = [],
): RbxInstance {
	const made: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		props: new Map<string, Prop>(
			Object.entries(props).map(([k, [type, value]]) => [k, { type, value }]),
		),
		service: false,
	};
	for (const child of children) child.parent = made;
	return made;
}

const SQUARE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const PLASTIC = 256;
const WOOD = 512;
const CONCRETE = 816;

function part(
	size: number[],
	at: number[],
	rgb: number[],
	material: number,
	kids: RbxInstance[] = [],
	transparency = 0,
): RbxInstance {
	return inst(
		"Part",
		{
			CFrame: ["CFrame", { position: at, rotation: SQUARE }],
			size: ["Vector3", size],
			Color3uint8: ["Color3uint8", rgb],
			Material: ["Enum", material],
			Anchored: ["Bool", true],
			Transparency: ["Float32", transparency],
		},
		kids,
	);
}

const warmPoint = () =>
	inst("PointLight", {
		Color: ["Color3", [1, 0.76, 0.5]],
		Brightness: ["Float32", 1],
		Range: ["Float32", 11],
		Shadows: ["Bool", true],
	});
const warmSpot = () =>
	inst("SpotLight", {
		Color: ["Color3", [1, 0.79, 0.16]],
		Brightness: ["Float32", 2],
		Range: ["Float32", 25],
		Angle: ["Float32", 90],
		Face: ["Enum", 4],
		Shadows: ["Bool", true],
	});

/**
 * A made-up night: a red deck on wooden posts over dark ground, a bench of
 * brown slats on it, warm lamps under a roof beam; a dim moon, a dark blue
 * ambient, and a ColorCorrection that lifts the contrast a little and takes
 * some brightness and saturation away.
 */
function night(): RbxDocument {
	const RED = [196, 40, 28];
	const BROWN = [105, 64, 40];
	const TAN = [160, 95, 53];
	const lamp = (at: number[], light: RbxInstance) =>
		part([1, 0.4, 1], at, [245, 205, 48], PLASTIC, [light], 1);
	const workspace = inst("Workspace", {}, [
		part([400, 2, 400], [0, -1, 0], [27, 42, 53], CONCRETE),
		// The deck: three red slabs on posts, their undersides and fronts seen.
		part([14, 1, 10], [-8, 4, -10], RED, PLASTIC),
		part([14, 1, 10], [6.5, 4, -10], RED, PLASTIC),
		part([14, 1, 10], [21, 4, -10], RED, PLASTIC),
		part([2, 3.5, 2], [-12, 1.75, -7], BROWN, WOOD),
		part([2, 3.5, 2], [0, 1.75, -7], BROWN, WOOD),
		part([2, 3.5, 2], [12, 1.75, -7], BROWN, WOOD),
		// A bench on the deck: legs, seat and back slats.
		part([0.8, 2.5, 2.4], [-1, 5.75, -12], TAN, WOOD),
		part([0.8, 2.5, 2.4], [7, 5.75, -12], TAN, WOOD),
		part([9, 0.4, 2.6], [3, 7.2, -12], TAN, WOOD),
		part([9, 0.5, 0.3], [3, 8.2, -13.2], TAN, WOOD),
		part([9, 0.5, 0.3], [3, 9.0, -13.2], TAN, WOOD),
		part([9, 0.5, 0.3], [3, 9.8, -13.2], TAN, WOOD),
		// A roof beam over it, lamps hung under it, and lamps by the deck's front.
		part([40, 1.5, 2], [5, 16, -12], BROWN, WOOD),
		lamp([-4, 15, -12], warmSpot()),
		lamp([10, 15, -12], warmSpot()),
		lamp([3, 9.5, -10], warmPoint()),
		lamp([-6, 6, -4.5], warmPoint()),
		lamp([6, 3, -4.5], warmPoint()),
		lamp([16, 6, -4.5], warmPoint()),
	]);
	const lighting = inst(
		"Lighting",
		{
			Ambient: ["Color3", [8 / 255, 18 / 255, 34 / 255]],
			OutdoorAmbient: ["Color3", [44 / 255, 41 / 255, 66 / 255]],
			Brightness: ["Float32", 0.6],
			ExposureCompensation: ["Float32", 0],
			GeographicLatitude: ["Float32", 218],
			TimeOfDay: ["String", "12:00:00"],
			Technology: ["Enum", 4],
			GlobalShadows: ["Bool", true],
			FogEnd: ["Float32", 500],
			FogColor: ["Color3", [100 / 255, 131 / 255, 151 / 255]],
		},
		[
			inst("Atmosphere", {
				Color: ["Color3", [38 / 255, 138 / 255, 200 / 255]],
				Decay: ["Color3", [115 / 255, 147 / 255, 187 / 255]],
				Density: ["Float32", 0.449],
				Glare: ["Float32", 0.63],
				Haze: ["Float32", 2.15],
				Offset: ["Float32", 0],
			}),
			inst("ColorCorrectionEffect", {
				Brightness: ["Float32", -0.03],
				Contrast: ["Float32", 0.11],
				Saturation: ["Float32", -0.1],
				TintColor: ["Color3", [1, 1, 1]],
				Enabled: ["Bool", true],
			}),
		],
	);
	return { roots: [workspace, lighting] } as unknown as RbxDocument;
}

const CAMERA: Camera = {
	eye: [-6, 7.5, 6],
	at: [5, 4, -10],
	near: 0.5,
	far: 5000,
	fovY: (70 * Math.PI) / 180,
};

/** A default SketchbookEffect, painted to the screen's edges so every pixel is counted. */
const EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0,
	distanceFade: 0,
	selection: "Ignore",
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
	edgeFadeShape: "Ellipse",
	outlinesTransparency: 0,
	shadingTransparency: 0,
	colorTransparency: 0,
	palette: "Natural",
	duotoneDark: [38 / 255, 34 / 255, 84 / 255],
	duotoneLight: [250 / 255, 226 / 255, 196 / 255],
	spotBlacks: 0,
	focusLines: 0,
	hatchBy: "Tone",
	aerialPerspective: 0,
	boil: 0,
	boilRate: 8,
};

function hueOf(r: number, g: number, b: number): number {
	const most = Math.max(r, g, b);
	const d = most - Math.min(r, g, b);
	if (d <= 0) return 0;
	const h = most === r ? ((g - b) / d) % 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return (h * 60 + 360) % 360;
}

/** Luminance bands of the frame, from 0 to 1, that false colours are counted in. */
const BANDS = [0, 0.02, 0.05, 0.1, 0.2, 1.01];

/**
 * The page's false colours, counted by the frame's luminance band: a pixel
 * the page colours (its most channel less its least over 0.2) more than
 * three times as strongly as the frame does, and more by 0.1, is colour
 * the frame does not have; one where both are coloured (0.1 or more) and
 * the page's hue is more than 90° from the frame's is turned.
 */
function falseColours(
	frame: Uint8Array,
	page: Uint8Array,
): { coloured: number; invented: number[]; turned: number[] } {
	const invented = BANDS.slice(1).map(() => 0);
	const turned = BANDS.slice(1).map(() => 0);
	let coloured = 0;
	for (let i = 0; i < frame.length; i += 4) {
		const [r, g, b] = [frame[i], frame[i + 1], frame[i + 2]].map((v) => v / 255);
		const [pr, pg, pb] = [page[i], page[i + 1], page[i + 2]].map((v) => v / 255);
		const was = Math.max(r, g, b) - Math.min(r, g, b);
		const now = Math.max(pr, pg, pb) - Math.min(pr, pg, pb);
		const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		const band = BANDS.findIndex((edge, k) => lum >= edge && lum < BANDS[k + 1]);
		if (now > 0.2 && now > was * 3 + 0.1) invented[band]++;
		if (was < 0.1) continue;
		coloured++;
		if (now < 0.1) continue;
		let d = Math.abs(hueOf(r, g, b) - hueOf(pr, pg, pb));
		d = Math.min(d, 360 - d);
		if (d > 90) turned[band]++;
	}
	return { coloured, invented, turned };
}

type Inner = { building: Set<string>; sketch: unknown };

describe.skipIf(!found)("SketchbookEffect's colour on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		for (const key of ["navigator", "matchMedia", "devicePixelRatio"])
			kept[key] = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, "navigator", {
			configurable: true,
			value: { gpu: found.gpu, userAgent: "node" },
		});
		Object.defineProperty(globalThis, "matchMedia", {
			configurable: true,
			value: () => ({
				matches: false,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
			}),
		});
		Object.defineProperty(globalThis, "devicePixelRatio", { configurable: true, value: 1 });
	});
	afterAll(() => {
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	async function viewOf(scene: PlaceScene, level: number, antialias: AntialiasMode = "off") {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView(antialias);
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as Inner;
		const frame = async () => {
			view.draw(CAMERA);
			await view.settled();
		};
		return {
			view,
			features,
			async drawn(lighting: LightingParams): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
				await view.pipelinesReady();
				for (let i = 0; i < 60; i++) await frame();
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
		};
	}

	for (const level of [19, 21, 22, 25])
		it(`keeps the frame's hues under warm lights at night, at level ${level}`, async () => {
			const doc = night();
			const ids = new Map<RbxInstance, number>();
			const workspace = doc.roots[0];
			const scene = buildPlaceScene(workspace, (i) => {
				let id = ids.get(i);
				if (id === undefined) ids.set(i, (id = ids.size + 1));
				return id;
			});
			const lighting = readLighting(doc);
			const v = await viewOf(scene, level);
			const none = await v.drawn(litFor(lighting, v.features, true));
			const on = await v.drawn(
				litFor(
					{ ...lighting, post: { ...lighting.post, sketchbook: { ...EFFECT } } },
					v.features,
					true,
				),
			);
			expect(v.view.gpuErrors()).toEqual([]);
			savePng(`hue-${level}-frame`, none);
			savePng(`hue-${level}-page`, on);
			const { coloured, invented, turned } = falseColours(none, on);
			const bands = (counts: number[]) =>
				BANDS.slice(1)
					.map((edge, k) => `<${edge.toFixed(2)}: ${counts[k]}`)
					.join(", ");
			const said = `level ${level}: ${coloured} coloured pixels in the frame; by its luminance, colour invented ${bands(invented)}; hue turned ${bands(turned)}`;
			if (CAPTURES) writeFileSync(path.join(CAPTURES, `hue-${level}.txt`), said);
			expect(coloured, said).toBeGreaterThan(WIDTH * HEIGHT * 0.05);
			const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0);
			expect(total(invented), said).toBeLessThan(WIDTH * HEIGHT * 0.001);
			expect(total(turned), said).toBeLessThan(coloured * 0.001);
			v.view.destroy();
		}, 240_000);

	it("keeps the frame's hues in Pastel and Vintage, and the night in each two-colour palette's own colours", async () => {
		const doc = night();
		const ids = new Map<RbxInstance, number>();
		const scene = buildPlaceScene(doc.roots[0], (i) => {
			let id = ids.get(i);
			if (id === undefined) ids.set(i, (id = ids.size + 1));
			return id;
		});
		const lighting = readLighting(doc);
		const v = await viewOf(scene, 21);
		const none = await v.drawn(litFor(lighting, v.features, true));
		const page = (palette: SketchbookEffectSettings["palette"]) =>
			v.drawn(
				litFor(
					{ ...lighting, post: { ...lighting.post, sketchbook: { ...EFFECT, palette } } },
					v.features,
					true,
				),
			);
		const lines: string[] = [];
		const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0);
		for (const palette of ["Pastel", "Vintage"] as const) {
			const on = await page(palette);
			savePng(`hue-palette-${palette}`, on);
			const { coloured, invented, turned } = falseColours(none, on);
			lines.push(
				`${palette}: ${coloured} coloured pixels in the frame; colour invented ${total(invented)}, hue turned ${total(turned)}`,
			);
			expect(total(invented), lines.join("\n")).toBeLessThan(WIDTH * HEIGHT * 0.001);
			expect(total(turned), lines.join("\n")).toBeLessThan(coloured * 0.001);
		}
		// Each two-colour palette: every pixel one of its own colours, whatever the frame's.
		for (const palette of ["Sanguine", "Moonlight", "Risograph"] as const) {
			const on = await page(palette);
			savePng(`hue-palette-${palette}`, on);
			const off = outsidePalette(on, palette);
			lines.push(`${palette}: ${off} pixels more than 12/255 from its own colours`);
			expect(off, lines.join("\n")).toBeLessThan(WIDTH * HEIGHT * 0.001);
		}
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "hue-palettes.txt"), lines.join("\n"));
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 480_000);
});

/**
 * The colours a two-colour palette can give (sketchbook.ts's page), each part
 * 0 to 255: from its dark to its light (Moonlight through its blue between),
 * and on to white; Risograph's paper under its two inks, each laid from none
 * to whole and a little unevenly, and on to white.
 */
function paletteColours(palette: "Sanguine" | "Moonlight" | "Risograph"): number[][] {
	const { dark, light } = SKETCHBOOK_PALETTE_COLOURS[palette];
	const out: number[][] = [];
	const mix = (a: readonly number[], b: readonly number[], t: number) =>
		a.map((v, k) => v + (b[k] - v) * t);
	const white = [255, 255, 255];
	const along = (stops: (readonly number[])[]) => {
		for (let s = 0; s + 1 < stops.length; s++)
			for (let t = 0; t <= 64; t++) out.push(mix(stops[s], stops[s + 1], t / 64));
	};
	if (palette === "Risograph") {
		const paper = [0.98, 0.96, 0.92].map((v) => v * 255);
		for (let a = 0; a <= 32; a++)
			for (let b = 0; b <= 32; b++) {
				const inked = paper.map(
					(p, k) =>
						p * (1 + (light[k] / 255 - 1) * (a / 32)) * (1 + (dark[k] / 255 - 1) * (b / 32)),
				);
				out.push(inked);
				if (a === 0 && b === 0) along([inked, white]);
			}
		return out;
	}
	along(
		palette === "Moonlight"
			? [dark, [0.25 * 255, 0.35 * 255, 0.56 * 255], light, white]
			: [dark, light, white],
	);
	return out;
}

/** Pixels further than 12/255 in any part from every colour the palette can give. */
function outsidePalette(page: Uint8Array, palette: "Sanguine" | "Moonlight" | "Risograph"): number {
	const colours = paletteColours(palette);
	const seen = new Map<number, boolean>();
	let off = 0;
	for (let i = 0; i < page.length; i += 4) {
		const key = page[i] | (page[i + 1] << 8) | (page[i + 2] << 16);
		let far = seen.get(key);
		if (far === undefined) {
			let best = Number.POSITIVE_INFINITY;
			for (const c of colours) {
				const d = Math.max(
					Math.abs(c[0] - page[i]),
					Math.abs(c[1] - page[i + 1]),
					Math.abs(c[2] - page[i + 2]),
				);
				if (d < best) best = d;
				if (best <= 12) break;
			}
			far = best > 12;
			seen.set(key, far);
		}
		if (far) off++;
	}
	return off;
}
