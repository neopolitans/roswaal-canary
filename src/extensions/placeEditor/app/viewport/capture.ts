/**
 * Capturing the 3D view: a screenshot at a chosen size, and a video of the
 * view as it is drawn. What is worked out without a page is here: the size
 * a choice comes to, a file's name, the container a browser can record,
 * what is hidden meanwhile, and the order a screenshot's steps go in. The
 * controller (`captureScreenshot`, `startRecording`) and the bar's Capture
 * menu do the rest.
 */

/** A screenshot's size, as the menu offers it. */
export type CaptureChoice = "view" | "double" | "4k" | "custom";

export const CAPTURE_CHOICES: readonly (readonly [CaptureChoice, string])[] = [
	["view", "As shown"],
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

/** What a video is recorded as: MediaRecorder's type, and the file's extension. */
export interface VideoType {
	mime: string;
	ext: "webm" | "mp4";
}

/**
 * Asked in this order: WebM with VP9 then VP8, which Chrome, Edge and
 * Firefox record; MP4 with H.264, which Safari records; then either
 * container with whatever codec the browser picks.
 */
const VIDEO_TYPES: readonly VideoType[] = [
	{ mime: "video/webm;codecs=vp9", ext: "webm" },
	{ mime: "video/webm;codecs=vp8", ext: "webm" },
	{ mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
	{ mime: "video/webm", ext: "webm" },
	{ mime: "video/mp4", ext: "mp4" },
];

/** The first type the browser records (`MediaRecorder.isTypeSupported`), or null where it records none. */
export function videoType(supported: (mime: string) => boolean): VideoType | null {
	for (const type of VIDEO_TYPES) {
		try {
			if (supported(type.mime)) return type;
		} catch {
			// A browser that throws for a type it does not know: not that one.
		}
	}
	return null;
}

export const VIDEO_RATES = [30, 60] as const;
export type VideoRate = (typeof VIDEO_RATES)[number];

/**
 * A video's bits a second: a tenth of a bit for each pixel of each frame,
 * which is 12 Mbit/s at 1920 x 1080 and 60 frames a second, kept between 4
 * and 40. A browser's own default is 2.5 Mbit/s whatever the size.
 */
export function videoBitrate(size: CaptureSize, rate: number): number {
	const bits = size.width * size.height * rate * 0.1;
	return Math.round(Math.min(40_000_000, Math.max(4_000_000, bits)));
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
