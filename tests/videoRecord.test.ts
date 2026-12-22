/**
 * How a video is recorded on each browser (viewport/videoRecord.ts), with
 * the browser's answers faked: WebCodecs in H.264 where the device encodes
 * it in hardware, else MediaRecorder in the type it encodes best; and the
 * MP4 WebCodecs' frames are put in (viewport/mp4.ts).
 */

import { describe, expect, it } from "vitest";

import {
	MP4_TIMESCALE,
	mp4Head,
	sampleTimes,
} from "../src/extensions/placeEditor/app/viewport/mp4.js";
import {
	planVideo,
	type VideoAsk,
	type VideoEnv,
	videoFormats,
} from "../src/extensions/placeEditor/app/viewport/videoRecord.js";

const only =
	(...types: string[]) =>
	(mime: string) =>
		types.includes(mime);

/** Safari 18.4 and later on an iPad or Mac: MP4 and WebM recorded, H.264 in hardware. */
const safari: VideoEnv = {
	recorderSupports: only(
		"video/mp4;codecs=avc1.42E01E",
		"video/mp4;codecs=avc1",
		"video/mp4",
		"video/webm;codecs=vp9",
		"video/webm;codecs=vp8",
		"video/webm",
	),
	encodingInfo: async (mime) => ({
		smooth: mime.includes("avc1"),
		powerEfficient: mime.includes("avc1"),
	}),
	encoderSupports: async (c) => c.codec.startsWith("avc1.64"),
};
/** Chrome 103: WebM alone from MediaRecorder; WebCodecs without a hardware H.264 encoder here. */
const chrome103: VideoEnv = {
	recorderSupports: only("video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"),
	encoderSupports: async () => false,
};
/** Firefox without WebCodecs' VideoEncoder. */
const firefox: VideoEnv = {
	recorderSupports: only("video/webm;codecs=vp8", "video/webm"),
};

const ask = (over: Partial<VideoAsk> = {}): VideoAsk => ({
	format: "auto",
	rate: "view",
	quality: "auto",
	size: { width: 2388, height: 1668 },
	display: 60,
	...over,
});

describe("how a video is recorded", () => {
	it("is WebCodecs' H.264 in hardware on an iPad, at the view's 60 and High's bits", async () => {
		const plan = await planVideo(ask(), safari);
		expect(plan).toMatchObject({
			engine: "webcodecs",
			codec: "avc1.640033",
			type: { mime: "video/mp4;codecs=avc1.640033", ext: "mp4" },
			size: { width: 2388, height: 1668 },
			rate: 60,
			quality: "high",
			hardware: true,
		});
		expect(plan?.bitrate).toBe(23_899_104);
	});

	it("asks the encoder in hardware, each frame as it comes, in avc for an MP4", async () => {
		const asked: VideoEncoderConfig[] = [];
		await planVideo(ask({ size: { width: 1921, height: 1080 } }), {
			...safari,
			encoderSupports: async (c) => {
				asked.push(c);
				return false;
			},
		});
		expect(asked.map((c) => c.codec)).toEqual(["avc1.64002A", "avc1.4D002A", "avc1.42E02A"]);
		expect(asked[0]).toMatchObject({
			width: 1920,
			height: 1080,
			framerate: 60,
			hardwareAcceleration: "prefer-hardware",
			latencyMode: "realtime",
			avc: { format: "avc" },
		});
	});

	it("is MediaRecorder's MP4 where WebCodecs has no hardware H.264, ranked by what the device says", async () => {
		const plan = await planVideo(ask(), { ...safari, encoderSupports: undefined });
		expect(plan).toMatchObject({
			engine: "recorder",
			codec: null,
			type: { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
			hardware: true,
			quality: "high",
		});
	});

	it("is WebM in software on Chrome 103 and Firefox, with Standard's bits at Automatic only where the device says so", async () => {
		const chrome = await planVideo(ask(), chrome103);
		expect(chrome).toMatchObject({
			engine: "recorder",
			type: { mime: "video/webm;codecs=vp9", ext: "webm" },
			hardware: null,
			quality: "high",
		});
		const said = await planVideo(ask(), {
			...chrome103,
			encodingInfo: async () => ({ smooth: true, powerEfficient: false }),
		});
		expect(said?.quality).toBe("standard");
		const fox = await planVideo(ask(), firefox);
		expect(fox?.type.mime).toBe("video/webm;codecs=vp8");
	});

	it("is only the format chosen", async () => {
		expect((await planVideo(ask({ format: "webm" }), safari))?.type.mime).toBe(
			"video/webm;codecs=vp9",
		);
		expect((await planVideo(ask({ format: "webm" }), safari))?.engine).toBe("recorder");
		expect(await planVideo(ask({ format: "mp4" }), chrome103)).toBeNull();
		expect(await planVideo(ask(), {})).toBeNull();
	});

	it("is at the rate chosen, or the display's where lower; Max's bits where chosen", async () => {
		expect((await planVideo(ask({ rate: 30 }), safari))?.rate).toBe(30);
		expect((await planVideo(ask({ rate: 30 }), safari))?.codec).toBe("avc1.640032");
		expect((await planVideo(ask({ rate: 60, display: 30 }), safari))?.rate).toBe(30);
		expect((await planVideo(ask({ display: 120 }), safari))?.rate).toBe(60);
		expect((await planVideo(ask({ quality: "max" }), safari))?.quality).toBe("max");
	});

	it("goes on past a browser that throws or never says", async () => {
		const plan = await planVideo(ask(), {
			recorderSupports: () => {
				throw new Error("no");
			},
			encoderSupports: async () => {
				throw new Error("no");
			},
		});
		expect(plan).toBeNull();
		const unsaid = await planVideo(ask(), {
			...chrome103,
			encodingInfo: async () => {
				throw new TypeError("'record' is not a valid enum value");
			},
		});
		expect(unsaid?.type.mime).toBe("video/webm;codecs=vp9");
	});

	it("offers each format the browser records", async () => {
		const rest = { rate: "view" as const, quality: "auto" as const, size: ask().size, display: 60 };
		expect(await videoFormats(rest, safari)).toEqual(["auto", "mp4", "webm"]);
		expect(await videoFormats(rest, chrome103)).toEqual(["auto", "webm"]);
		expect(await videoFormats(rest, { encoderSupports: async () => true })).toEqual([
			"auto",
			"mp4",
		]);
	});
});

/** The boxes of an MP4, by path: "moov/trak/mdia/minf/stbl/stts" and so on, each its body's bytes. */
function boxes(bytes: Uint8Array): Map<string, Uint8Array> {
	const found = new Map<string, Uint8Array>();
	const into = new Set(["moov", "trak", "mdia", "minf", "stbl", "dinf"]);
	const walk = (from: number, to: number, path: string) => {
		const d = new DataView(bytes.buffer, bytes.byteOffset);
		let at = from;
		while (at + 8 <= to) {
			const size = d.getUint32(at);
			const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
			const name = path ? `${path}/${type}` : type;
			found.set(name, bytes.subarray(at + 8, at + size));
			if (into.has(type)) walk(at + 8, at + size, name);
			at += size;
		}
	};
	walk(0, bytes.length, "");
	return found;
}

function joined(parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint32(at);

describe("an MP4 of WebCodecs' frames", () => {
	const avcC = Uint8Array.from([1, 0x64, 0, 0x2a, 0xff, 0xe1, 0, 0]);
	// 60 a second, the third a frame late; a key frame first and at the fourth.
	const times = [0, 16_667, 50_000, 66_667];
	const samples = times.map((time, i) => ({
		data: new Uint8Array(10 + i).fill(i + 1),
		time,
		key: i === 0 || i === 3,
	}));
	const head = mp4Head({ width: 1920, height: 1080, avcC, samples, lastDuration: 16_667 });
	const file = joined([...head, ...samples.map((s) => s.data)]);
	const found = boxes(file);
	const stbl = "moov/trak/mdia/minf/stbl";

	it("has its header first, then the frames' bytes where the header says", () => {
		expect([...found.keys()].slice(0, 2)).toEqual(["ftyp", "moov"]);
		expect(found.has("mdat")).toBe(true);
		const stco = found.get(`${stbl}/stco`) as Uint8Array;
		const at = u32(stco, 8);
		expect([...file.subarray(at, at + 10)]).toEqual(new Array(10).fill(1));
		expect(at).toBe(file.length - samples.reduce((n, s) => n + s.data.length, 0));
	});

	it("keeps each frame's own time, so a late frame plays late", () => {
		const stts = found.get(`${stbl}/stts`) as Uint8Array;
		// Runs of the same length: 1500, 3000, 1500, then the last's 1500 joins none before it.
		const runs = u32(stts, 4);
		const got: [number, number][] = [];
		for (let i = 0; i < runs; i++) got.push([u32(stts, 8 + i * 8), u32(stts, 12 + i * 8)]);
		expect(got).toEqual([
			[1, 1500],
			[1, 3000],
			[2, 1500],
		]);
		expect(sampleTimes(samples, 16_667).map((t) => t.start)).toEqual([0, 1500, 4500, 6000]);
		const mdhd = found.get("moov/trak/mdia/mdhd") as Uint8Array;
		expect(u32(mdhd, 12)).toBe(MP4_TIMESCALE);
		expect(u32(mdhd, 16)).toBe(7500);
	});

	it("says which frames are key frames, each frame's size, and its picture's", () => {
		const stss = found.get(`${stbl}/stss`) as Uint8Array;
		expect([u32(stss, 4), u32(stss, 8), u32(stss, 12)]).toEqual([2, 1, 4]);
		const stsz = found.get(`${stbl}/stsz`) as Uint8Array;
		expect([u32(stsz, 8), u32(stsz, 12), u32(stsz, 24)]).toEqual([4, 10, 13]);
		const stsd = found.get(`${stbl}/stsd`) as Uint8Array;
		expect(String.fromCharCode(...stsd.subarray(12, 16))).toBe("avc1");
		const avc1 = stsd.subarray(16);
		expect([(avc1[24] << 8) | avc1[25], (avc1[26] << 8) | avc1[27]]).toEqual([1920, 1080]);
		expect(String.fromCharCode(...avc1.subarray(82, 86))).toBe("avcC");
		expect([...avc1.subarray(86, 94)]).toEqual([...avcC]);
		expect(found.has(`${stbl}/ctts`)).toBe(false);
	});

	it("says when frames are shown out of their order (B-frames)", () => {
		const reordered = [0, 50_000, 16_667, 33_333].map((time, i) => ({
			data: new Uint8Array(4),
			time,
			key: i === 0,
		}));
		const f = boxes(
			joined(mp4Head({ width: 64, height: 64, avcC, samples: reordered, lastDuration: 16_667 })),
		);
		const ctts = f.get(`${stbl}/ctts`) as Uint8Array;
		expect(ctts[0]).toBe(1);
		const offsets = [0, 1, 2, 3].map((i) =>
			new DataView(ctts.buffer, ctts.byteOffset).getInt32(12 + i * 8),
		);
		// Decoded at 0, 1500, 3000, 4500; shown at 0, 4500, 1500, 3000.
		expect(offsets).toEqual([0, 3000, -1500, -1500]);
	});
});
