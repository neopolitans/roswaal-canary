/**
 * Recording the view: how a video is encoded on this device, and the two
 * ways it is. WebCodecs' VideoEncoder takes each frame as it is drawn,
 * with its own time, in H.264 where the device encodes that in hardware,
 * into an MP4 put together here (mp4.ts). Elsewhere MediaRecorder reads
 * the canvas's stream, in the type the device encodes best.
 *
 * What the browser offers is asked through `VideoEnv`, so the choice is
 * worked out the same in a test with a browser's answers faked.
 */

import {
	avcCodecs,
	type CaptureSize,
	type EncodeInfo,
	evenSize,
	FramePicker,
	rankVideoTypes,
	type VideoFormat,
	type VideoQuality,
	type VideoRate,
	type VideoType,
	videoBitrate,
	videoQuality,
	videoRate,
	videoTypes,
} from "./capture.js";
import { type Mp4Sample, mp4Head } from "./mp4.js";

/** What the browser is asked: each missing where it has none of it. */
export interface VideoEnv {
	/** `MediaRecorder.isTypeSupported`, where a canvas has captureStream. */
	recorderSupports?: (mime: string) => boolean;
	/** MediaCapabilities' encodingInfo for a recording. */
	encodingInfo?: (
		mime: string,
		size: CaptureSize,
		rate: number,
		bitrate: number,
	) => Promise<EncodeInfo | null>;
	/** `VideoEncoder.isConfigSupported`'s `supported`, where VideoFrame is too. */
	encoderSupports?: (config: VideoEncoderConfig) => Promise<boolean>;
}

/** A recording as asked for in the menu. */
export interface VideoAsk {
	format: VideoFormat;
	rate: VideoRate;
	quality: VideoQuality;
	/** The canvas's pixels the video is read from. */
	size: CaptureSize;
	/** The display's frames a second. */
	display: number;
}

/** How a video is recorded. */
export interface VideoPlan {
	engine: "webcodecs" | "recorder";
	type: VideoType;
	/** WebCodecs' codec; null for MediaRecorder. */
	codec: string | null;
	/** The pixels encoded: even sides for H.264. */
	size: CaptureSize;
	/** The most frames a second. */
	rate: number;
	quality: Exclude<VideoQuality, "auto">;
	bitrate: number;
	/** Whether the device encodes it in hardware; null where it does not say. */
	hardware: boolean | null;
}

/** WebCodecs' settings for H.264 at the plan's size, rate and bits: in hardware, each frame as it comes. */
export function encoderConfig(
	codec: string,
	size: CaptureSize,
	rate: number,
	bitrate: number,
): VideoEncoderConfig {
	return {
		codec,
		width: size.width,
		height: size.height,
		bitrate,
		framerate: rate,
		hardwareAcceleration: "prefer-hardware",
		latencyMode: "realtime",
		avc: { format: "avc" },
	};
}

/**
 * How a video is recorded here: with WebCodecs, in H.264 into an MP4,
 * where the format allows MP4 and the device encodes H.264 in hardware at
 * that size and rate (best profile first); otherwise with MediaRecorder,
 * in the format's types the browser records, ranked by how the device
 * says it encodes them. Null where nothing records.
 */
export async function planVideo(ask: VideoAsk, env: VideoEnv): Promise<VideoPlan | null> {
	const rate = videoRate(ask.rate, ask.display);
	if (ask.format !== "webm" && env.encoderSupports) {
		const size = evenSize(ask.size);
		const quality = videoQuality(ask.quality, true);
		const bitrate = videoBitrate(size, rate, quality);
		for (const codec of avcCodecs(size, rate)) {
			let ok = false;
			try {
				ok = await env.encoderSupports(encoderConfig(codec, size, rate, bitrate));
			} catch {
				// A codec the browser does not know: not that one.
			}
			if (ok)
				return {
					engine: "webcodecs",
					type: { mime: `video/mp4;codecs=${codec}`, ext: "mp4" },
					codec,
					size,
					rate,
					quality,
					bitrate,
					hardware: true,
				};
		}
	}
	const types = env.recorderSupports ? videoTypes(env.recorderSupports, ask.format) : [];
	if (types.length === 0) return null;
	const guess = videoBitrate(ask.size, rate, videoQuality(ask.quality, null));
	const info = await Promise.all(
		types.map(async (t) => {
			try {
				return (await env.encodingInfo?.(t.mime, ask.size, rate, guess)) ?? null;
			} catch {
				return null;
			}
		}),
	);
	const ranked = rankVideoTypes(
		types.map((type, i) => ({ type, info: info[i] })),
		info,
	);
	const pick = ranked[0];
	const hardware = pick.info?.powerEfficient ?? null;
	const quality = videoQuality(ask.quality, hardware);
	return {
		engine: "recorder",
		type: pick.type,
		codec: null,
		size: ask.size,
		rate,
		quality,
		bitrate: videoBitrate(ask.size, rate, quality),
		hardware,
	};
}

/** The formats a menu offers here: Automatic, and MP4 and WebM where either records. */
export async function videoFormats(
	ask: Omit<VideoAsk, "format">,
	env: VideoEnv,
): Promise<VideoFormat[]> {
	const [mp4, webm] = await Promise.all([
		planVideo({ ...ask, format: "mp4" }, env),
		planVideo({ ...ask, format: "webm" }, env),
	]);
	return ["auto", ...(mp4 ? (["mp4"] as const) : []), ...(webm ? (["webm"] as const) : [])];
}

/** A promise's answer, or null once `ms` go by without one: a browser that never answers is not waited on. */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
	return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

/** What this browser offers. */
export function browserVideoEnv(): VideoEnv {
	const env: VideoEnv = {};
	if (
		typeof MediaRecorder !== "undefined" &&
		typeof HTMLCanvasElement !== "undefined" &&
		typeof HTMLCanvasElement.prototype.captureStream === "function"
	)
		env.recorderSupports = (mime) => MediaRecorder.isTypeSupported(mime);
	const caps = typeof navigator !== "undefined" ? navigator.mediaCapabilities : undefined;
	if (caps && typeof caps.encodingInfo === "function")
		env.encodingInfo = async (mime, size, rate, bitrate) => {
			const got = await within(
				caps.encodingInfo({
					type: "record",
					video: {
						contentType: mime,
						width: size.width,
						height: size.height,
						bitrate,
						framerate: rate,
					},
				}),
				1000,
			);
			return got ? { smooth: got.smooth, powerEfficient: got.powerEfficient } : null;
		};
	if (typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined")
		env.encoderSupports = async (config) =>
			(await within(VideoEncoder.isConfigSupported(config), 1000))?.supported === true;
	return env;
}

/** A recording's file, and what it holds. */
export interface VideoResult {
	blob: Blob;
	type: VideoType;
	/** Frames in the file, where known (WebCodecs); null for MediaRecorder's. */
	frames: number | null;
	/** Seconds from the first frame to the last's end. */
	seconds: number;
}

/** A recording under way. */
export interface VideoRecording {
	readonly plan: VideoPlan;
	/** Frames taken so far. */
	readonly frames: number;
	/** The encoder failed, or a frame could not be read from the canvas. */
	readonly broken: boolean;
	/** A frame drawn into `canvas` at `now` (ms): taken where the plan's rate allows. */
	frame(canvas: HTMLCanvasElement, now: number): void;
	/** Ends it: the file of what was recorded. */
	stop(): Promise<VideoResult>;
}

/** Frames waiting for the encoder past which the next is let go, so a slow encoder never backs the view up. */
const MOST_QUEUED = 2;
/** A key frame at least this often, in µs, so a video can be cut or skipped through. */
const KEY_EVERY_US = 2_000_000;

/** A recording with WebCodecs: each frame taken from the canvas as drawn, encoded, then put in an MP4. */
export function encoderRecording(plan: VideoPlan): VideoRecording {
	if (!plan.codec) throw new Error("No codec to encode with");
	const samples: Mp4Sample[] = [];
	let avcC: Uint8Array | null = null;
	let broken = false;
	const encoder = new VideoEncoder({
		output: (chunk, meta) => {
			const desc = meta?.decoderConfig?.description;
			if (desc && !avcC)
				avcC = ArrayBuffer.isView(desc)
					? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength).slice()
					: new Uint8Array(desc).slice();
			const data = new Uint8Array(chunk.byteLength);
			chunk.copyTo(data);
			samples.push({ data, time: chunk.timestamp, key: chunk.type === "key" });
		},
		error: () => {
			broken = true;
		},
	});
	encoder.configure(encoderConfig(plan.codec, plan.size, plan.rate, plan.bitrate));
	const picker = new FramePicker(plan.rate);
	let first = Number.NaN;
	let last = Number.NaN;
	let lastKey = Number.NEGATIVE_INFINITY;
	let taken = 0;
	const { width, height } = plan.size;
	return {
		plan,
		get frames() {
			return taken;
		},
		get broken() {
			return broken;
		},
		frame(canvas, now) {
			if (broken || encoder.state !== "configured") return;
			// A canvas made smaller part way through: no frame of the video's size in it.
			if (canvas.width < width || canvas.height < height) return;
			if (!picker.takes(now)) return;
			if (encoder.encodeQueueSize > MOST_QUEUED) return;
			if (Number.isNaN(first)) first = now;
			const time = Math.round((now - first) * 1000);
			let frame: VideoFrame;
			try {
				frame = new VideoFrame(canvas, {
					timestamp: time,
					alpha: "discard",
					visibleRect: { x: 0, y: 0, width, height },
				});
			} catch {
				broken = true;
				return;
			}
			const key = time - lastKey >= KEY_EVERY_US;
			if (key) lastKey = time;
			try {
				encoder.encode(frame, { keyFrame: key });
				taken++;
				last = now;
			} catch {
				broken = true;
			} finally {
				frame.close();
			}
		},
		async stop() {
			try {
				if (encoder.state === "configured") await encoder.flush();
			} catch {
				// What was encoded before it failed is still a file.
			}
			if (encoder.state !== "closed") encoder.close();
			const seconds = Number.isNaN(first) ? 0 : (last - first) / 1000 + 1 / plan.rate;
			if (!avcC || samples.length === 0)
				return {
					blob: new Blob([], { type: "video/mp4" }),
					type: plan.type,
					frames: 0,
					seconds: 0,
				};
			const head = mp4Head({ width, height, avcC, samples, lastDuration: 1_000_000 / plan.rate });
			const blob = new Blob([...head, ...samples.map((s) => s.data)] as BlobPart[], {
				type: "video/mp4",
			});
			return { blob, type: plan.type, frames: samples.length, seconds };
		},
	};
}

/** A recording with MediaRecorder, of the canvas's stream at the plan's rate at most. */
export function streamRecording(plan: VideoPlan, canvas: HTMLCanvasElement): VideoRecording {
	const stream = canvas.captureStream(plan.rate);
	let rec: MediaRecorder;
	try {
		rec = new MediaRecorder(stream, { mimeType: plan.type.mime, videoBitsPerSecond: plan.bitrate });
	} catch (err) {
		for (const track of stream.getTracks()) track.stop();
		throw err;
	}
	const chunks: Blob[] = [];
	let broken = false;
	rec.ondataavailable = (e) => {
		if (e.data.size > 0) chunks.push(e.data);
	};
	const done = new Promise<Blob>((resolve) => {
		const end = () => resolve(new Blob(chunks, { type: plan.type.mime.split(";")[0] }));
		rec.onstop = end;
		// What was recorded until then is still a file.
		rec.onerror = () => {
			broken = true;
			end();
		};
	});
	// A piece a second, so a long video is not one piece held by the recorder.
	rec.start(1000);
	const picker = new FramePicker(plan.rate);
	let first = Number.NaN;
	let last = Number.NaN;
	let taken = 0;
	return {
		plan,
		get frames() {
			return taken;
		},
		get broken() {
			return broken;
		},
		// The stream takes the canvas's frames itself: counted, for the length.
		frame(_canvas, now) {
			if (!picker.takes(now)) return;
			if (Number.isNaN(first)) first = now;
			last = now;
			taken++;
		},
		async stop() {
			if (rec.state !== "inactive") rec.stop();
			const blob = await done;
			for (const track of stream.getTracks()) track.stop();
			const seconds = Number.isNaN(first) ? 0 : (last - first) / 1000 + 1 / plan.rate;
			return { blob, type: plan.type, frames: null, seconds };
		},
	};
}
