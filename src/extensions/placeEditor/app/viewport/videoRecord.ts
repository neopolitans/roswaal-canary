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
import { nv12Init } from "./videoRead.js";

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
	/** How the recording went, frame by frame: see recordText. */
	stats: RecordStats;
}

/** A step's times over a recording, in milliseconds. */
export interface StepTimes {
	n: number;
	sum: number;
	most: number;
}

function stepTimes(): StepTimes {
	return { n: 0, sum: 0, most: 0 };
}

/** One more time for a step. */
export function addTime(t: StepTimes, ms: number): void {
	if (!Number.isFinite(ms)) return;
	t.n++;
	t.sum += ms;
	if (ms > t.most) t.most = ms;
}

/**
 * How a recording went, for the start log (recordText): the frames the view
 * drew meanwhile, those the video's rate took, those let go and why, and
 * those encoded; and each step's time per frame.
 */
export interface RecordStats {
	/** Where frames come from: read back from the GPU, made from the canvas, or the canvas's stream. */
	source: "gpu" | "canvas" | "stream";
	/** Frames the view drew while recording. */
	drawn: number;
	/** Of those, the ones the video's rate took. */
	taken: number;
	/** Taken, then let go: every read back still under way, or the encoder still behind. */
	dropped: { reading: number; encoder: number };
	/** Frames out of the encoder. */
	encoded: number;
	steps: {
		/** From one frame drawn to the next. */
		drawn: StepTimes;
		/** A frame read back: from its commands sent to its bytes mapped. */
		read: StepTimes;
		/** Making its VideoFrame (from the canvas, or from the bytes): on the page's thread. */
		frame: StepTimes;
		/** VideoEncoder.encode's own call. */
		encode: StepTimes;
		/** From encode to its chunk out of the encoder. */
		encoder: StepTimes;
	};
}

export function recordStats(source: RecordStats["source"]): RecordStats {
	return {
		source,
		drawn: 0,
		taken: 0,
		dropped: { reading: 0, encoder: 0 },
		encoded: 0,
		steps: {
			drawn: stepTimes(),
			read: stepTimes(),
			frame: stepTimes(),
			encode: stepTimes(),
			encoder: stepTimes(),
		},
	};
}

const STEP_NAMES: Record<keyof RecordStats["steps"], string> = {
	drawn: "view",
	read: "read back",
	frame: "frame made",
	encode: "encode call",
	encoder: "encoder",
};

/**
 * A recording for the start log: "MP4, H.264 · read back from the GPU · 2388
 * × 1496 at 60 · 300 drawn, 298 taken, 296 encoded, 2 dropped (2 reading
 * back) · ms a frame, mean / worst: view 16.7 / 25.0, read back 4.1 / 9.0, …".
 */
export function recordText(plan: VideoPlan, stats: RecordStats, seconds: number): string {
	const from =
		stats.source === "gpu"
			? "read back from the GPU"
			: stats.source === "canvas"
				? "made from the canvas"
				: "the canvas's stream";
	const kind = plan.engine === "webcodecs" ? "MP4, H.264" : plan.type.mime;
	const lost = stats.dropped.reading + stats.dropped.encoder;
	const why = [
		stats.dropped.reading ? `${stats.dropped.reading} reading back` : "",
		stats.dropped.encoder ? `${stats.dropped.encoder} encoder behind` : "",
	].filter(Boolean);
	const counts =
		stats.source === "stream"
			? `${stats.drawn} drawn`
			: `${stats.drawn} drawn, ${stats.taken} taken, ${stats.encoded} encoded, ${lost} dropped${why.length ? ` (${why.join(", ")})` : ""}`;
	const steps = (Object.keys(STEP_NAMES) as (keyof RecordStats["steps"])[])
		.filter((k) => stats.steps[k].n > 0)
		.map((k) => {
			const t = stats.steps[k];
			return `${STEP_NAMES[k]} ${(t.sum / t.n).toFixed(1)} / ${t.most.toFixed(1)}`;
		});
	const fps =
		stats.encoded > 0 && seconds > 0 ? ` · ${(stats.encoded / seconds).toFixed(1)} fps` : "";
	return [
		`${kind} · ${from} · ${plan.size.width} × ${plan.size.height} at ${plan.rate}${fps}`,
		counts,
		...(steps.length ? [`ms a frame, mean / worst: ${steps.join(", ")}`] : []),
	].join(" · ");
}

/** A recording under way. */
export interface VideoRecording {
	readonly plan: VideoPlan;
	/** Frames taken so far. */
	readonly frames: number;
	/** The encoder failed, or a frame could not be read from the canvas. */
	readonly broken: boolean;
	/** How it is going. */
	readonly stats: RecordStats;
	/** A frame drawn into `canvas` at `now` (ms): taken where the plan's rate allows. */
	frame(canvas: HTMLCanvasElement, now: number): void;
	/**
	 * Read back from the GPU (encoderRecording's "gpu"): whether the frame
	 * about to be drawn at `now` is wanted, by the plan's rate and with room
	 * in the encoder. Each frame drawn is asked once.
	 */
	wants?(now: number): boolean;
	/** A wanted frame, let go before it was read: every read back was still under way. */
	unread?(): void;
	/** A wanted frame's NV12 bytes (videoRead.ts), read `readMs` after it was sent. */
	pixels?(bytes: Uint8Array, now: number, readMs: number): void;
	/** Ends it: the file of what was recorded. */
	stop(): Promise<VideoResult>;
}

/** Frames waiting for the encoder past which the next is let go, so a slow encoder never backs the view up. */
const MOST_QUEUED = 2;
/** A key frame at least this often, in µs, so a video can be cut or skipped through. */
const KEY_EVERY_US = 2_000_000;

/**
 * A recording with WebCodecs: each frame taken as drawn, encoded, then put
 * in an MP4. `source`: "canvas", each frame made from the canvas; "gpu",
 * each read back from the GPU as NV12 (videoRead.ts) and handed in by
 * `pixels`, in the order drawn.
 */
export function encoderRecording(
	plan: VideoPlan,
	source: "canvas" | "gpu" = "canvas",
): VideoRecording {
	if (!plan.codec) throw new Error("No codec to encode with");
	const samples: Mp4Sample[] = [];
	const stats = recordStats(source);
	/** When each frame went into the encoder, by its timestamp: for the encoder's time. */
	const into = new Map<number, number>();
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
			stats.encoded++;
			const sent = into.get(chunk.timestamp);
			if (sent !== undefined) {
				into.delete(chunk.timestamp);
				addTime(stats.steps.encoder, performance.now() - sent);
			}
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
	let lastDrawn = Number.NaN;
	let taken = 0;
	const { width, height } = plan.size;
	/** A frame drawn at `now`: counted, and whether the rate and the encoder take it. */
	const offered = (now: number): boolean => {
		stats.drawn++;
		if (!Number.isNaN(lastDrawn)) addTime(stats.steps.drawn, now - lastDrawn);
		lastDrawn = now;
		if (!picker.takes(now)) return false;
		stats.taken++;
		if (encoder.encodeQueueSize > MOST_QUEUED) {
			stats.dropped.encoder++;
			return false;
		}
		return true;
	};
	/** Its time in the video, µs, from the first frame's. */
	const timeOf = (now: number): number => {
		if (Number.isNaN(first)) first = now;
		return Math.round((now - first) * 1000);
	};
	const encode = (frame: VideoFrame, now: number) => {
		const time = frame.timestamp;
		const key = time - lastKey >= KEY_EVERY_US;
		if (key) lastKey = time;
		const at = performance.now();
		try {
			encoder.encode(frame, { keyFrame: key });
			into.set(time, at);
			taken++;
			last = now;
		} catch {
			broken = true;
		} finally {
			addTime(stats.steps.encode, performance.now() - at);
			frame.close();
		}
	};
	const usable = () => !broken && encoder.state === "configured";
	return {
		plan,
		stats,
		get frames() {
			return taken;
		},
		get broken() {
			return broken;
		},
		frame(canvas, now) {
			if (!usable()) return;
			// A canvas made smaller part way through: no frame of the video's size in it.
			if (canvas.width < width || canvas.height < height) return;
			if (!offered(now)) return;
			const made = performance.now();
			let frame: VideoFrame;
			try {
				frame = new VideoFrame(canvas, {
					timestamp: timeOf(now),
					alpha: "discard",
					visibleRect: { x: 0, y: 0, width, height },
				});
			} catch {
				broken = true;
				return;
			} finally {
				addTime(stats.steps.frame, performance.now() - made);
			}
			encode(frame, now);
		},
		wants(now) {
			return usable() && offered(now);
		},
		unread() {
			stats.dropped.reading++;
		},
		pixels(bytes, now, readMs) {
			addTime(stats.steps.read, readMs);
			if (!usable()) return;
			// Behind since it was asked for: let go rather than queued.
			if (encoder.encodeQueueSize > MOST_QUEUED) {
				stats.dropped.encoder++;
				return;
			}
			const made = performance.now();
			let frame: VideoFrame;
			try {
				frame = new VideoFrame(bytes, nv12Init(plan.size, timeOf(now)));
			} catch {
				broken = true;
				return;
			} finally {
				addTime(stats.steps.frame, performance.now() - made);
			}
			encode(frame, now);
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
					stats,
				};
			const head = mp4Head({ width, height, avcC, samples, lastDuration: 1_000_000 / plan.rate });
			const blob = new Blob([...head, ...samples.map((s) => s.data)] as BlobPart[], {
				type: "video/mp4",
			});
			return { blob, type: plan.type, frames: samples.length, seconds, stats };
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
	const stats = recordStats("stream");
	let first = Number.NaN;
	let last = Number.NaN;
	let lastDrawn = Number.NaN;
	let taken = 0;
	return {
		plan,
		stats,
		get frames() {
			return taken;
		},
		get broken() {
			return broken;
		},
		// The stream takes the canvas's frames itself: counted, for the length.
		frame(_canvas, now) {
			stats.drawn++;
			if (!Number.isNaN(lastDrawn)) addTime(stats.steps.drawn, now - lastDrawn);
			lastDrawn = now;
			if (!picker.takes(now)) return;
			stats.taken++;
			if (Number.isNaN(first)) first = now;
			last = now;
			taken++;
		},
		async stop() {
			if (rec.state !== "inactive") rec.stop();
			const blob = await done;
			for (const track of stream.getTracks()) track.stop();
			const seconds = Number.isNaN(first) ? 0 : (last - first) / 1000 + 1 / plan.rate;
			return { blob, type: plan.type, frames: null, seconds, stats };
		},
	};
}
