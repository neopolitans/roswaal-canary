/**
 * Capturing the 3D view: a screenshot at a chosen size, and a video of the
 * view as it is drawn. What is worked out without a page is here: the size
 * a choice comes to, a file's name, the container a browser can record,
 * what is hidden meanwhile, and the order a screenshot's steps go in. The
 * controller (`captureScreenshot`, `startRecording`) and the bar's Capture
 * menu do the rest.
 *
 * A video is drawn at its own size, not the view's: into a second canvas
 * that size, which the recorder reads, and from there into the view's
 * canvas, fitted inside it (`containScale`). The view on screen keeps its
 * size, and shows what the video holds.
 */

/** A screenshot's size, as the menu offers it. */
export type CaptureChoice = "view" | "double" | "4k" | "custom";

export const CAPTURE_CHOICES: readonly (readonly [CaptureChoice, string])[] = [
	["view", "View"],
	["double", "2×"],
	["4k", "4K"],
	["custom", "Custom"],
];

export interface CaptureSize {
	width: number;
	height: number;
}

/** 4K's long side, in pixels. */
export const CAPTURE_4K = 3840;
/**
 * The most a screenshot is drawn at: 8192 on its long side, WebGPU's least
 * for a texture, and 4096 x 4096 pixels in all. The view's own targets are
 * made at the screenshot's size, several of them, some with four samples.
 */
export const CAPTURE_LONGEST = 8192;
export const CAPTURE_MOST = 4096 * 4096;

/**
 * The pixels a choice comes to for a view of `view` canvas pixels. 2× and
 * 4K keep the view's shape, 4K with 3840 on its long side; a custom size
 * is its own shape, and the camera takes it. Past the limits above, the
 * same shape smaller.
 */
export function captureSize(
	choice: CaptureChoice,
	view: CaptureSize,
	custom?: CaptureSize,
): CaptureSize {
	const whole = (n: number) => Math.max(1, Math.round(Number.isFinite(n) ? n : 1));
	let w = whole(view.width);
	let h = whole(view.height);
	if (choice === "double") {
		w *= 2;
		h *= 2;
	} else if (choice === "4k") {
		const k = CAPTURE_4K / Math.max(w, h);
		w = whole(w * k);
		h = whole(h * k);
	} else if (choice === "custom" && custom) {
		w = whole(custom.width);
		h = whole(custom.height);
	}
	const k = Math.min(1, CAPTURE_LONGEST / Math.max(w, h), Math.sqrt(CAPTURE_MOST / (w * h)));
	return k < 1 ? { width: whole(w * k), height: whole(h * k) } : { width: w, height: h };
}

/**
 * A custom size as the menu holds it. `keep` (Keep shape): the side typed
 * last, `lead`, stands, and the other follows the view's shape, so nothing
 * is stretched and nothing more or less of the place is in the picture.
 */
export interface CustomSize extends CaptureSize {
	keep: boolean;
	lead: "width" | "height";
}

/** The custom size's pixels for a view of `view`: as typed, or one side following the view's shape. */
export function customSize(custom: CustomSize, view: CaptureSize): CaptureSize {
	const whole = (n: number) => Math.max(1, Math.round(Number.isFinite(n) ? n : 1));
	const [w, h] = [whole(custom.width), whole(custom.height)];
	if (!custom.keep) return { width: w, height: h };
	const shape = whole(view.width) / whole(view.height);
	return custom.lead === "width"
		? { width: w, height: whole(w / shape) }
		: { width: whole(h * shape), height: h };
}

/** A screenshot's file: PNG, exact, or JPEG, smaller. */
export type StillFormat = "png" | "jpeg";

export const STILL_FORMATS: readonly (readonly [StillFormat, string])[] = [
	["png", "PNG"],
	["jpeg", "JPEG"],
];

/**
 * JPEG's quality, 0 to 1, as `canvas.toBlob` takes it: 0.92 is what
 * browsers use when none is given, and about a tenth of a PNG's size for a
 * place's picture, with nothing to see of it at full size.
 */
export const JPEG_QUALITY = 0.92;

/** A format's type for `toBlob`, its quality there, and its file's extension. */
export function stillType(format: StillFormat): {
	mime: string;
	ext: "png" | "jpg";
	quality?: number;
} {
	return format === "jpeg"
		? { mime: "image/jpeg", ext: "jpg", quality: JPEG_QUALITY }
		: { mime: "image/png", ext: "png" };
}

/** "1920 × 1080", for the menu. */
export function sizeText(size: CaptureSize): string {
	return `${size.width} × ${size.height}`;
}

/**
 * A capture's file: the place's file without its folder and extension, then
 * when it was taken, to the second, in the device's own time. Nothing a
 * file system refuses in a name.
 */
export function captureFileName(place: string, at: Date, ext: string): string {
	const base = (place.split(/[\\/]/).pop() ?? "").replace(/\.(rbxlx?|rbxmx?)$/i, "");
	const safe = base
		.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	const two = (n: number) => String(n).padStart(2, "0");
	const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
	const time = `${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}`;
	return `${safe || "Roswaal"} ${day} ${time}.${ext}`;
}

/** What a video is recorded as: its type with the codec, and the file's extension. */
export interface VideoType {
	mime: string;
	ext: "webm" | "mp4";
}

/** A video's file, as the menu offers it: Automatic picks per device. */
export type VideoFormat = "auto" | "mp4" | "webm";

export const VIDEO_FORMATS: readonly (readonly [VideoFormat, string])[] = [
	["auto", "Automatic"],
	["mp4", "MP4"],
	["webm", "WebM"],
];

/**
 * What MediaRecorder is asked for, in this order: MP4 with H.264, which
 * every Apple device and most others encode in hardware; then WebM with
 * VP9 and VP8, which Chrome 103, Edge and Firefox record, in software on
 * most devices; then either container with the browser's own codec.
 * WebM came first until rc.20, and Safari records WebM too since 18.4:
 * an iPad recorded VP9 in software.
 */
const VIDEO_TYPES: readonly VideoType[] = [
	{ mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
	{ mime: "video/mp4;codecs=avc1", ext: "mp4" },
	{ mime: "video/webm;codecs=vp9", ext: "webm" },
	{ mime: "video/webm;codecs=vp8", ext: "webm" },
	{ mime: "video/mp4", ext: "mp4" },
	{ mime: "video/webm", ext: "webm" },
];

/** Whether a browser says yes to a type: false where it throws for one it does not know. */
function says(supported: (mime: string) => boolean, mime: string): boolean {
	try {
		return supported(mime) === true;
	} catch {
		return false;
	}
}

/** Every type MediaRecorder records here (`MediaRecorder.isTypeSupported`) in `format`, best first. */
export function videoTypes(
	supported: (mime: string) => boolean,
	format: VideoFormat = "auto",
): VideoType[] {
	return VIDEO_TYPES.filter(
		(type) => (format === "auto" || type.ext === format) && says(supported, type.mime),
	);
}

/** The first type the browser records, or null where it records none. */
export function videoType(
	supported: (mime: string) => boolean,
	format: VideoFormat = "auto",
): VideoType | null {
	return videoTypes(supported, format)[0] ?? null;
}

/** How a device says it would encode a type (MediaCapabilities' encodingInfo): unknown where it says nothing. */
export interface EncodeInfo {
	smooth?: boolean;
	powerEfficient?: boolean;
}

/**
 * The types ranked by how the device encodes them: in hardware
 * (`powerEfficient`) first, then smoothly, then as listed. A device that
 * says nothing keeps the list's order.
 */
export function rankVideoTypes<T>(types: readonly T[], info: readonly (EncodeInfo | null)[]): T[] {
	const score = (i: number) =>
		(info[i]?.powerEfficient === false ? 2 : 0) + (info[i]?.smooth === false ? 1 : 0);
	return types
		.map((type, i) => ({ type, i, s: score(i) }))
		.sort((a, b) => a.s - b.s || a.i - b.i)
		.map((t) => t.type);
}

/**
 * H.264's levels, as `avc1.PPCCLL` names them: the most 16 x 16 blocks in
 * a frame, and in a second. A codec named at too low a level is refused at
 * a larger size (Chrome's encoder says so); this names the least that fits.
 */
const AVC_LEVELS: readonly (readonly [level: number, frame: number, second: number])[] = [
	[0x1e, 1620, 40_500],
	[0x1f, 3600, 108_000],
	[0x20, 5120, 216_000],
	[0x28, 8192, 245_760],
	[0x2a, 8704, 522_240],
	[0x32, 22_080, 589_824],
	[0x33, 36_864, 983_040],
	[0x34, 36_864, 2_073_600],
	[0x3c, 139_264, 4_177_920],
	[0x3d, 139_264, 8_355_840],
	[0x3e, 139_264, 16_711_680],
];

/** H.264's profiles, best first: High, Main, and Constrained Baseline, which every encoder takes. */
const AVC_PROFILES = ["6400", "4D00", "42E0"] as const;

/** The H.264 codecs WebCodecs is asked for at `size` and `rate`, best profile first; none past level 6.2. */
export function avcCodecs(size: CaptureSize, rate: number): string[] {
	const blocks = Math.ceil(size.width / 16) * Math.ceil(size.height / 16);
	const level = AVC_LEVELS.find(
		([, frame, second]) =>
			blocks <= frame &&
			blocks * Math.max(1, rate) <= second &&
			// Neither side longer than the square the frame's blocks would make, eight times over.
			Math.max(Math.ceil(size.width / 16), Math.ceil(size.height / 16)) <= Math.sqrt(8 * frame),
	)?.[0];
	if (level === undefined) return [];
	const ll = level.toString(16).toUpperCase().padStart(2, "0");
	return AVC_PROFILES.map((p) => `avc1.${p}${ll}`);
}

/** A size H.264 takes: each side even, one pixel off an odd one. */
export function evenSize(size: CaptureSize): CaptureSize {
	const even = (n: number) => Math.max(2, Math.floor(Math.max(1, Math.round(n)) / 2) * 2);
	return { width: even(size.width), height: even(size.height) };
}

/** "WebM, VP9": the container and the codec asked for, or the container alone where the browser picks. */
export function videoTypeText(type: VideoType): string {
	const container = type.ext === "mp4" ? "MP4" : "WebM";
	const codec = /codecs=([a-z0-9]+)/i.exec(type.mime)?.[1].toLowerCase() ?? "";
	const named = codec.startsWith("avc1")
		? "H.264"
		: codec === "vp9"
			? "VP9"
			: codec === "vp8"
				? "VP8"
				: "";
	return named ? `${container}, ${named}` : container;
}

/** A video's size, as the menu offers it. */
export type VideoChoice = "view" | "720p" | "1080p" | "1440p" | "4k";

export const VIDEO_CHOICES: readonly (readonly [VideoChoice, string])[] = [
	["view", "View"],
	["720p", "720p"],
	["1080p", "1080p"],
	["1440p", "1440p"],
	["4k", "4K"],
];

const VIDEO_SIZES: Record<Exclude<VideoChoice, "view">, CaptureSize> = {
	"720p": { width: 1280, height: 720 },
	"1080p": { width: 1920, height: 1080 },
	"1440p": { width: 2560, height: 1440 },
	"4k": { width: 3840, height: 2160 },
};

/**
 * The pixels a video's choice comes to for a view of `view` canvas pixels:
 * the view's own, or the named size exactly, 16:9, which is what players
 * and sites expect of the name. Stood on end for a view taller than it is
 * wide (a tablet held upright), so the video is the way up the view is.
 */
export function videoSize(choice: VideoChoice, view: CaptureSize): CaptureSize {
	const whole = (n: number) => Math.max(1, Math.round(Number.isFinite(n) ? n : 1));
	const [w, h] = [whole(view.width), whole(view.height)];
	if (choice === "view") return { width: w, height: h };
	const named = VIDEO_SIZES[choice];
	return h > w ? { width: named.height, height: named.width } : { ...named };
}

/** A video's frames a second, as the menu offers them: Match view takes every frame the view draws. */
export type VideoRate = "view" | 24 | 30 | 60;

export const VIDEO_RATES: readonly (readonly [VideoRate, string])[] = [
	["view", "Match view"],
	[24, "24 fps"],
	[30, "30 fps"],
	[60, "60 fps"],
];

/** The most frames a second a video holds, whatever the display's rate. */
export const MOST_VIDEO_RATE = 60;

/**
 * The frames a second a video gets at most: the rate chosen, or the
 * display's where that is lower, since the view is drawn once for each of
 * the display's frames and no oftener; Match view, the display's, up to
 * MOST_VIDEO_RATE. `display` is the display's own rate (not the view's,
 * which is slower while it draws only now and then). A rate measured a
 * frame or two short (59.94 for 60) is the rate chosen.
 */
export function videoRate(chosen: VideoRate, display: number): number {
	const shown = Math.round(display);
	const most = Number.isFinite(shown) && shown > 0 ? shown : MOST_VIDEO_RATE;
	if (chosen === "view") return most > MOST_VIDEO_RATE - 3 ? MOST_VIDEO_RATE : most;
	return most < chosen - 2 ? most : chosen;
}

/**
 * Which frames drawn a video takes, at `rate` a second at most: every one
 * where the view draws no faster, and otherwise one each 1 / rate seconds,
 * keeping that on average. A frame up to a quarter of its time early
 * counts as on time, so a display's own 60 is all of 60.
 */
export class FramePicker {
	private due = Number.NEGATIVE_INFINITY;

	constructor(private readonly rate: number) {}

	/** Whether the frame drawn at `now` (ms) is taken. */
	takes(now: number): boolean {
		const every = 1000 / Math.max(1, this.rate);
		if (now < this.due - every / 4) return false;
		// Fallen more than a frame behind (a stall, a hidden tab): counted from now.
		this.due = now - this.due > every ? now + every : this.due + every;
		return true;
	}
}

/** How many bits a video is given: Standard for sharing, High for keeping, Max for editing after; Automatic per device. */
export type VideoQuality = "auto" | "standard" | "high" | "max";

export const VIDEO_QUALITIES: readonly (readonly [VideoQuality, string])[] = [
	["auto", "Automatic"],
	["standard", "Standard"],
	["high", "High"],
	["max", "Max"],
];

/**
 * The quality a choice comes to: Automatic is High where the device
 * encodes in hardware or does not say, and Standard where it says it
 * encodes in software, which keeps up better with fewer bits.
 */
export function videoQuality(
	chosen: VideoQuality,
	hardware: boolean | null,
): Exclude<VideoQuality, "auto"> {
	if (chosen !== "auto") return chosen;
	return hardware === false ? "standard" : "high";
}

/** Bits for each pixel of each frame. */
const QUALITY_BITS: Record<Exclude<VideoQuality, "auto">, number> = {
	standard: 0.05,
	high: 0.1,
	max: 0.2,
};

/**
 * A video's bits a second. High is a tenth of a bit for each pixel of each
 * frame, which is 12 Mbit/s at 1920 x 1080 and 60 frames a second, kept
 * between 4 and 40; Standard is half of all that, and Max twice. A
 * browser's own default is 2.5 Mbit/s whatever the size. Automatic: High.
 */
export function videoBitrate(
	size: CaptureSize,
	rate: number,
	quality: VideoQuality = "high",
): number {
	const share = QUALITY_BITS[quality === "auto" ? "high" : quality];
	const k = share / QUALITY_BITS.high;
	const bits = size.width * size.height * rate * share;
	return Math.round(Math.min(40_000_000 * k, Math.max(4_000_000 * k, bits)));
}

/** "1920 × 1080 · 60 fps · High · MP4, H.264": what a recording is, for the menu and the badge. */
export function videoSaid(of: {
	size: CaptureSize;
	rate: VideoRate;
	/** The display's frames a second. */
	display: number;
	/** As recorded: Automatic already settled (videoQuality). */
	quality: VideoQuality;
	type: VideoType;
}): string {
	const rate = videoRate(of.rate, of.display);
	const quality = VIDEO_QUALITIES.find(([id]) => id === of.quality)?.[1] ?? "";
	return [
		sizeText(of.size),
		of.rate === "view"
			? `Up to ${rate} fps`
			: rate < of.rate
				? `${rate} fps, this display's rate`
				: `${rate} fps`,
		quality,
		videoTypeText(of.type),
	].join(" · ");
}

/**
 * How far across a frame one step across the canvas goes, each way, when
 * the frame is fitted whole inside a canvas of another shape and centred:
 * 1 along the side that fills it, more along the other, where bars are
 * left. The view's shader turns a canvas position p (0 to 1) into the
 * frame's (p - 0.5) * scale + 0.5, and anything outside 0 to 1 is a bar.
 */
export function containScale(canvas: CaptureSize, frame: CaptureSize): [number, number] {
	const c = canvas.width / Math.max(1, canvas.height);
	const f = frame.width / Math.max(1, frame.height);
	if (!(c > 0) || !(f > 0)) return [1, 1];
	return [Math.max(1, c / f), Math.max(1, f / c)];
}

/** Where the picture is in the view's canvas, in the canvas's own units from its corner. */
export interface FittedRect {
	left: number;
	top: number;
	width: number;
	height: number;
}

/**
 * The picture's place in a canvas of `box`: all of it, or, while a video of
 * another shape is recorded (`frame`), the rectangle the frame is fitted
 * into, centred, as the view's shader draws it (containScale).
 */
export function fittedRect(box: CaptureSize, frame: CaptureSize | null): FittedRect {
	if (!frame) return { left: 0, top: 0, width: box.width, height: box.height };
	const [sx, sy] = containScale(box, frame);
	const width = box.width / sx;
	const height = box.height / sy;
	return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}

/**
 * A point on the view's canvas (`x`, `y` from its corner, in `box`'s
 * units) as the camera sees it: -1 to 1 across the picture, left to right,
 * and -1 to 1 up it, with `inside` false for a point off the picture: in
 * the bars beside a video's frame. Everything that turns a pointer into a
 * ray or a pixel goes by this, so a click lands on what is drawn under it
 * whether or not the picture fills the canvas. With no `frame` it is the
 * sum it always was.
 */
export function viewNdc(
	x: number,
	y: number,
	box: CaptureSize,
	frame: CaptureSize | null,
): { x: number; y: number; inside: boolean } {
	if (!frame) {
		const nx = (x / box.width) * 2 - 1;
		const ny = 1 - (y / box.height) * 2;
		return { x: nx, y: ny, inside: Math.abs(nx) <= 1 && Math.abs(ny) <= 1 };
	}
	const r = fittedRect(box, frame);
	const nx = ((x - r.left) / r.width) * 2 - 1;
	const ny = 1 - ((y - r.top) / r.height) * 2;
	return { x: nx, y: ny, inside: Math.abs(nx) <= 1 && Math.abs(ny) <= 1 };
}

/**
 * The pixel of the frame drawn that a point on the view's canvas is over,
 * for picking by id: of `drawn`, the canvas's own pixels or a video's
 * frame's. Null in the bars beside a video's frame, where nothing is.
 */
export function viewPixel(
	x: number,
	y: number,
	box: CaptureSize,
	drawn: CaptureSize,
	frame: CaptureSize | null,
): [number, number] | null {
	if (!frame) {
		const dpr = drawn.width / box.width;
		return [Math.floor(x * dpr), Math.floor(y * dpr)];
	}
	const p = viewNdc(x, y, box, frame);
	if (!p.inside) return null;
	return [
		Math.min(frame.width - 1, Math.floor(((p.x + 1) / 2) * frame.width)),
		Math.min(frame.height - 1, Math.floor(((1 - p.y) / 2) * frame.height)),
	];
}

/**
 * The pass that shows a video's frame in the view's canvas: one triangle
 * over the canvas, each pixel the frame's where containScale puts it, and
 * black where that is outside the frame. `fit`: the scale, then one over
 * the canvas's size.
 */
export const RECORD_WGSL = /* wgsl */ `
struct Fit { scale: vec2f, perPixel: vec2f }
@group(0) @binding(0) var<uniform> fit: Fit;
@group(0) @binding(1) var frame: texture_2d<f32>;
@group(0) @binding(2) var bilinear: sampler;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let uv = (at.xy * fit.perPixel - 0.5) * fit.scale + 0.5;
	let seen = textureSampleLevel(frame, bilinear, uv, 0.0);
	let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
	return select(vec4f(0.0, 0.0, 0.0, 1.0), vec4f(seen.rgb, 1.0), inside);
}
`;

/** Seconds counted before a recording begins, where the menu's checkbox is on. */
export const COUNTDOWN_SECONDS = 3;

/**
 * Counts down: `tick` hears `seconds` at once, then each number below it a
 * second apart, and `done` is called a second after 1. The function
 * returned cancels it: nothing more is heard. None to count: done at once.
 */
export function countdown(
	seconds: number,
	on: { tick: (left: number) => void; done: () => void },
): () => void {
	let left = Math.max(0, Math.floor(seconds));
	let timer: ReturnType<typeof setTimeout> | null = null;
	let over = false;
	const step = () => {
		timer = null;
		if (over) return;
		if (left <= 0) {
			over = true;
			on.done();
			return;
		}
		on.tick(left--);
		timer = setTimeout(step, 1000);
	};
	step();
	return () => {
		over = true;
		if (timer !== null) clearTimeout(timer);
	};
}

/** The Capture menu's choices, remembered by the browser under CAPTURE_KEY. */
export interface CaptureChoices {
	tab: "screenshot" | "video";
	size: CaptureChoice;
	custom: CustomSize;
	format: StillFormat;
	video: VideoChoice;
	/** A video's file: Automatic, MP4 or WebM. */
	videoFormat: VideoFormat;
	rate: VideoRate;
	quality: VideoQuality;
	countdown: boolean;
}

export const CAPTURE_KEY = "roswaal.capture";

export const CAPTURE_DEFAULTS: CaptureChoices = {
	tab: "screenshot",
	size: "view",
	custom: { width: 1920, height: 1080, keep: true, lead: "width" },
	format: "png",
	video: "view",
	videoFormat: "auto",
	rate: "view",
	quality: "auto",
	countdown: true,
};

/**
 * The choices as stored (`localStorage`'s text, or null): each one that is
 * still a choice the menu offers, and the default for any that is not, so
 * a later version's or a damaged store never leaves the menu without one.
 */
export function readCaptureChoices(text: string | null): CaptureChoices {
	let got: Record<string, unknown> = {};
	try {
		const parsed: unknown = text === null ? null : JSON.parse(text);
		if (typeof parsed === "object" && parsed !== null) got = parsed as Record<string, unknown>;
	} catch {
		// Not JSON: the defaults.
	}
	const d = CAPTURE_DEFAULTS;
	const among = <T>(value: unknown, all: readonly T[], or: T): T =>
		all.includes(value as T) ? (value as T) : or;
	const ids = <T>(pairs: readonly (readonly [T, string])[]) => pairs.map(([id]) => id);
	const c = (typeof got.custom === "object" && got.custom !== null ? got.custom : {}) as Record<
		string,
		unknown
	>;
	const side = (value: unknown, or: number) =>
		typeof value === "number" && Number.isFinite(value) && value >= 1
			? Math.min(CAPTURE_LONGEST, Math.round(value))
			: or;
	return {
		tab: among(got.tab, ["screenshot", "video"] as const, d.tab),
		size: among(got.size, ids(CAPTURE_CHOICES), d.size),
		custom: {
			width: side(c.width, d.custom.width),
			height: side(c.height, d.custom.height),
			keep: typeof c.keep === "boolean" ? c.keep : d.custom.keep,
			lead: among(c.lead, ["width", "height"] as const, d.custom.lead),
		},
		format: among(got.format, ids(STILL_FORMATS), d.format),
		video: among(got.video, ids(VIDEO_CHOICES), d.video),
		videoFormat: among(got.videoFormat, ids(VIDEO_FORMATS), d.videoFormat),
		rate: among(got.rate, ids(VIDEO_RATES), d.rate),
		quality: among(got.quality, ids(VIDEO_QUALITIES), d.quality),
		countdown: typeof got.countdown === "boolean" ? got.countdown : d.countdown,
	};
}

/**
 * What of the editor is not drawn while a screenshot is taken or a video
 * recorded, so the place alone is in it. The first four are drawn into the
 * view's canvas; the pivot's mark and the box a drag draws lie over it,
 * and are hidden so the view looks as the capture will.
 */
export const CAPTURE_HIDES = [
	/** The outline of what is picked. */
	"selection",
	/** The faint outline of what the pointer is over. */
	"hover",
	/** Move's, Rotate's and Scale's handles. */
	"handles",
	/** Studio's camera, light ranges, the gizmos and the probe's mark. */
	"overlay",
	"pivot",
	"marquee",
] as const;
export type CaptureHidden = (typeof CAPTURE_HIDES)[number];

/** What a screenshot needs of the view: the controller's, or a test's. */
export interface StillHost<T> {
	/** Hides what `CAPTURE_HIDES` names, or shows it again. */
	hide(on: boolean): void;
	/** Draws at `size`; null, at the view's own size again. */
	resize(size: CaptureSize | null): void;
	/** Frames drawn until the view has settled, or as near as it comes in time. */
	settle(): Promise<void>;
	/** One more frame, read back. */
	read(): Promise<T>;
}

/**
 * A screenshot: the editor's marks hidden, the view at `size`, settled and
 * read, then the view as it was, whether or not that worked.
 */
export async function captureStill<T>(host: StillHost<T>, size: CaptureSize): Promise<T> {
	host.hide(true);
	try {
		host.resize(size);
		try {
			await host.settle();
			return await host.read();
		} finally {
			host.resize(null);
		}
	} finally {
		host.hide(false);
	}
}
