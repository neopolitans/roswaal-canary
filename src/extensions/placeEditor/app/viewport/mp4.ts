/**
 * An MP4 file from H.264 frames as WebCodecs' VideoEncoder gives them
 * (`avc: { format: "avc" }`): one video track, every frame in one chunk
 * after the header, which comes first so a file plays as it downloads.
 * Each frame keeps its own time, so a video whose frames came unevenly
 * plays them as they were drawn.
 */

/** One encoded frame: its bytes, when it is shown (µs from the first), and whether it starts a group. */
export interface Mp4Sample {
	data: Uint8Array;
	/** Microseconds. */
	time: number;
	key: boolean;
}

export interface Mp4Track {
	width: number;
	height: number;
	/** The encoder's `decoderConfig.description`: an avcC record. */
	avcC: Uint8Array;
	samples: readonly Mp4Sample[];
	/** The last frame's time on screen, in µs, where no frame follows it. */
	lastDuration: number;
}

/** 90 kHz, as video in MP4 is usually timed: 13 hours fit a 32-bit duration. */
export const MP4_TIMESCALE = 90_000;

class Writer {
	private bytes: number[] = [];
	u8(n: number) {
		this.bytes.push(n & 0xff);
		return this;
	}
	u16(n: number) {
		return this.u8(n >>> 8).u8(n);
	}
	u32(n: number) {
		return this.u16(Math.floor(n / 0x10000) & 0xffff).u16(n & 0xffff);
	}
	u64(n: number) {
		return this.u32(Math.floor(n / 0x1_0000_0000)).u32(n % 0x1_0000_0000);
	}
	i32(n: number) {
		return this.u32(n < 0 ? n + 0x1_0000_0000 : n);
	}
	text(s: string) {
		for (const c of s) this.u8(c.charCodeAt(0));
		return this;
	}
	zeros(n: number) {
		for (let i = 0; i < n; i++) this.u8(0);
		return this;
	}
	raw(b: Uint8Array | number[]) {
		for (const x of b) this.u8(x);
		return this;
	}
	get length() {
		return this.bytes.length;
	}
	done(): Uint8Array {
		return Uint8Array.from(this.bytes);
	}
}

/** A box: its size, its four-letter type, then what is in it. */
function box(type: string, ...body: Uint8Array[]): Uint8Array {
	const size = 8 + body.reduce((n, b) => n + b.length, 0);
	const out = new Uint8Array(size);
	new DataView(out.buffer).setUint32(0, size);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	let at = 8;
	for (const b of body) {
		out.set(b, at);
		at += b.length;
	}
	return out;
}

/** A full box: a version and flags before what is in it. */
function full(type: string, version: number, flags: number, body: Writer): Uint8Array {
	return box(
		type,
		new Writer()
			.u8(version)
			.u8(flags >>> 16)
			.u16(flags & 0xffff)
			.done(),
		body.done(),
	);
}

/** The identity matrix, as a header's 3 x 3 in 16.16 and 2.30. */
function matrix(w: Writer): Writer {
	for (const v of [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]) w.u32(v);
	return w;
}

/** Each frame's start and length, in MP4_TIMESCALE's ticks, rounded so none is lost over a long video. */
export function sampleTimes(
	samples: readonly { time: number }[],
	lastDuration: number,
): { start: number; duration: number }[] {
	const ticks = (us: number) => Math.round((us * MP4_TIMESCALE) / 1_000_000);
	const first = samples[0]?.time ?? 0;
	return samples.map((s, i) => {
		const start = ticks(s.time - first);
		const next = samples[i + 1];
		const end = next ? ticks(next.time - first) : start + Math.max(1, ticks(lastDuration));
		return { start, duration: Math.max(1, end - start) };
	});
}

/**
 * The file's header (ftyp and moov) and the frames' box's own header, for
 * frames whose bytes follow it in order: `new Blob([...head, ...frames])`.
 */
export function mp4Head(track: Mp4Track): Uint8Array[] {
	const { samples } = track;
	// Frames come in the order they are decoded; their times may be shown
	// in another (B-frames). Decoded in order of the times sorted.
	const shown = sampleTimes(
		[...samples].sort((a, b) => a.time - b.time),
		track.lastDuration,
	);
	const decodeAt = shown.map((t) => t.start);
	const first = samples.reduce((m, s) => Math.min(m, s.time), samples[0]?.time ?? 0);
	const ticks = (us: number) => Math.round(((us - first) * MP4_TIMESCALE) / 1_000_000);
	const offsets = samples.map((s, i) => ticks(s.time) - decodeAt[i]);
	const total = shown.reduce((n, t) => n + t.duration, 0);
	const dataBytes = samples.reduce((n, s) => n + s.data.length, 0);

	const ftyp = box(
		"ftyp",
		new Writer().text("isom").u32(0x200).text("isom").text("iso2").text("avc1").text("mp41").done(),
	);

	const mvhd = full(
		"mvhd",
		0,
		0,
		matrix(
			new Writer().u32(0).u32(0).u32(MP4_TIMESCALE).u32(total).u32(0x10000).u16(0x100).zeros(10),
		)
			.zeros(24)
			.u32(2),
	);
	const tkhd = full(
		"tkhd",
		0,
		3,
		matrix(new Writer().u32(0).u32(0).u32(1).u32(0).u32(total).zeros(8).u16(0).u16(0).u16(0).u16(0))
			.u32(track.width * 0x10000)
			.u32(track.height * 0x10000),
	);
	const mdhd = full(
		"mdhd",
		0,
		0,
		new Writer().u32(0).u32(0).u32(MP4_TIMESCALE).u32(total).u16(0x55c4).u16(0),
	);
	const hdlr = full(
		"hdlr",
		0,
		0,
		new Writer().u32(0).text("vide").zeros(12).text("Roswaal video").u8(0),
	);
	const vmhd = full("vmhd", 0, 1, new Writer().zeros(8));
	const dinf = box(
		"dinf",
		full("dref", 0, 0, new Writer().u32(1).raw(full("url ", 0, 1, new Writer()))),
	);

	const avc1 = box(
		"avc1",
		new Writer()
			.zeros(6)
			.u16(1)
			.zeros(16)
			.u16(track.width)
			.u16(track.height)
			.u32(0x480000)
			.u32(0x480000)
			.u32(0)
			.u16(1)
			.zeros(32)
			.u16(0x18)
			.u16(0xffff)
			.done(),
		box("avcC", track.avcC),
	);
	const stsd = full("stsd", 0, 0, new Writer().u32(1).raw(avc1));

	// Each frame's length, runs of the same together.
	const runs: [number, number][] = [];
	for (const t of shown) {
		const last = runs[runs.length - 1];
		if (last && last[1] === t.duration) last[0]++;
		else runs.push([1, t.duration]);
	}
	const stts = full(
		"stts",
		0,
		0,
		runs.reduce((w, [n, d]) => w.u32(n).u32(d), new Writer().u32(runs.length)),
	);
	const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
	const stss = full(
		"stss",
		0,
		0,
		keys.reduce((w, k) => w.u32(k), new Writer().u32(keys.length)),
	);
	const stsz = full(
		"stsz",
		0,
		0,
		samples.reduce((w, s) => w.u32(s.data.length), new Writer().u32(0).u32(samples.length)),
	);
	// Every frame in one chunk.
	const stsc = full("stsc", 0, 0, new Writer().u32(1).u32(1).u32(samples.length).u32(1));
	const reordered = offsets.some((o) => o !== 0);
	const ctts = reordered
		? [
				full(
					"ctts",
					1,
					0,
					offsets.reduce((w, o) => w.u32(1).i32(o), new Writer().u32(offsets.length)),
				),
			]
		: [];

	// The chunk's place in the file: after the header, whose size depends on
	// whether the place takes 32 bits or 64. Worked out once each way.
	const large = dataBytes + 16 > 0xffff_ffff;
	const mdatHead = large
		? new Writer()
				.u32(1)
				.text("mdat")
				.u64(dataBytes + 16)
		: new Writer().u32(dataBytes + 8).text("mdat");
	const build = (at: number) => {
		const co =
			at > 0xffff_ffff
				? full("co64", 0, 0, new Writer().u32(1).u64(at))
				: full("stco", 0, 0, new Writer().u32(1).u32(at));
		const stbl = box("stbl", stsd, stts, ...ctts, stss, stsz, stsc, co);
		const minf = box("minf", vmhd, dinf, stbl);
		const mdia = box("mdia", mdhd, hdlr, minf);
		return box("moov", mvhd, box("trak", tkhd, mdia));
	};
	let moov = build(0);
	const at = ftyp.length + moov.length + mdatHead.length;
	moov = build(at);
	// Moving to 64 bits made the header longer: the place moves with it.
	if (ftyp.length + moov.length + mdatHead.length !== at)
		moov = build(ftyp.length + moov.length + mdatHead.length);
	return [ftyp, moov, mdatHead.done()];
}
