/**
 * The 3D view's Capture: a screenshot at a chosen size, or a video of the
 * place at a chosen size, rate and quality, each saved as a file named for
 * the place and the time. The sizes, names, what a browser records, the
 * countdown and the choices remembered are `viewport/capture.ts`'s; the
 * frames are the controller's (`captureScreenshot`, `armRecording`,
 * `startRecording`).
 *
 * A canary test (Settings › Workspace › Capture).
 */

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { saveFile } from "./saveFile.js";
import {
	CAPTURE_CHOICES,
	CAPTURE_KEY,
	type CaptureChoices,
	type CaptureSize,
	COUNTDOWN_SECONDS,
	captureFileName,
	captureSize,
	countdown,
	customSize,
	readCaptureChoices,
	STILL_FORMATS,
	sizeText,
	stillType,
	VIDEO_CHOICES,
	VIDEO_QUALITIES,
	VIDEO_RATES,
	videoSaid,
	videoSize,
} from "./viewport/capture.js";
import type { ViewportController, ViewportState } from "./viewport/controller.js";
import { clockText } from "./viewport/statsOverlay.js";

/** Whether the browser copies a picture from a page. */
function copies(): boolean {
	return typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";
}

function why(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

function storedChoices(): CaptureChoices {
	try {
		return readCaptureChoices(localStorage.getItem(CAPTURE_KEY));
	} catch {
		// Storage refused: the defaults.
		return readCaptureChoices(null);
	}
}

/** The Capture menu's choices and what it last did, kept while the menu is shut. */
export function useCapture(controller: ViewportController) {
	const [choices, setChoices] = useState(storedChoices);
	const [said, setSaid] = useState<string | null>(null);
	/** The last capture, to save again: a share sheet dismissed, or a download refused. */
	const [last, setLast] = useState<{ name: string; blob: Blob } | null>(null);
	/** The number a countdown is at; null with none. */
	const [counting, setCounting] = useState<number | null>(null);
	/** What the recording under way is, for its badge. */
	const [recordingAs, setRecordingAs] = useState("");
	const uncount = useRef<(() => void) | null>(null);

	const choose = (patch: Partial<CaptureChoices>) =>
		setChoices((was) => {
			const next = { ...was, ...patch };
			try {
				localStorage.setItem(CAPTURE_KEY, JSON.stringify(next));
			} catch {
				// A private window, or storage switched off: not remembered next time.
			}
			return next;
		});

	const save = async (name: string, blob: Blob) => {
		setLast({ name, blob });
		await saveFile(name, blob, blob.type);
		setSaid(`Saved as ${name}`);
	};
	const shoot = async (size: CaptureSize, copy: boolean) => {
		setSaid("Capturing…");
		// A copy is a PNG whatever the format: the one picture type every
		// browser that copies takes.
		const as = stillType(copy ? "png" : choices.format);
		const taking = controller.captureScreenshot(size, copy ? "png" : choices.format);
		// Said below, whichever of the two waits on it.
		taking.catch(() => undefined);
		try {
			if (copy) {
				// Handed over as a promise, within the click: a browser lets a page
				// copy only while the click that asked is still fresh.
				await navigator.clipboard.write([new ClipboardItem({ "image/png": taking })]);
				setLast({
					name: captureFileName(controller.placeFile, new Date(), as.ext),
					blob: await taking,
				});
				setSaid("Copied");
			} else await save(captureFileName(controller.placeFile, new Date(), as.ext), await taking);
		} catch (err) {
			setSaid(`Not captured: ${why(err)}`);
		}
	};

	/** What a recording would be now: its size (null, the view's own), and how the menu and the badge say it. */
	const video = () => {
		const view = controller.captureView();
		const type = controller.videoType();
		if (!view || !type) return null;
		const sized = controller.recordsAtSize() && choices.video !== "view";
		const size = sized ? videoSize(choices.video, view) : view;
		const text = videoSaid({
			size,
			rate: choices.rate,
			display: controller.displayRate(),
			quality: choices.quality,
			type,
		});
		return { size: sized ? size : null, text };
	};
	/** The view made ready, the countdown where it is on, then the recording. False where none can begin. */
	const record = (): boolean => {
		const of = video();
		if (!of) return false;
		try {
			controller.armRecording(of.size);
		} catch (err) {
			setSaid(`Not recording: ${why(err)}`);
			return false;
		}
		setSaid(null);
		setRecordingAs(of.text);
		const begin = () => {
			uncount.current = null;
			setCounting(null);
			try {
				controller.startRecording({ rate: choices.rate, size: of.size, quality: choices.quality });
			} catch (err) {
				setSaid(`Not recording: ${why(err)}`);
			}
		};
		if (choices.countdown)
			uncount.current = countdown(COUNTDOWN_SECONDS, { tick: setCounting, done: begin });
		else begin();
		return true;
	};
	const cancel = () => {
		uncount.current?.();
		uncount.current = null;
		setCounting(null);
		controller.cancelRecording();
	};
	// The view closed part way through a countdown: nothing begins after it.
	useEffect(
		() => () => {
			uncount.current?.();
			uncount.current = null;
		},
		[],
	);
	const stop = async () => {
		const got = await controller.stopRecording();
		if (!got) return;
		if (got.blob.size === 0) {
			setSaid("Nothing was recorded");
			return;
		}
		await save(captureFileName(controller.placeFile, new Date(), got.type.ext), got.blob);
	};
	return {
		choices,
		choose,
		said,
		last,
		counting,
		recordingAs,
		save,
		shoot,
		video,
		record,
		cancel,
		stop,
	};
}

export type Capture = ReturnType<typeof useCapture>;

/** One row of choices, the chosen one lit: a label over a track of buttons. */
function Pills<T extends string | number>({
	label,
	all,
	value,
	onChange,
	off,
}: {
	label: string;
	all: readonly (readonly [T, string])[];
	value: T;
	onChange: (value: T) => void;
	/** Choices that cannot be made here, and why. */
	off?: { but: T; title: string };
}) {
	return (
		<fieldset className="vp-capture-field">
			<legend>{label}</legend>
			<div className="segmented">
				{all.map(([id, text]) => (
					<button
						key={id}
						type="button"
						className={id === value ? "on" : ""}
						aria-pressed={id === value}
						disabled={!!off && id !== off.but}
						title={off && id !== off.but ? off.title : undefined}
						onClick={() => onChange(id)}
					>
						{text}
					</button>
				))}
			</div>
		</fieldset>
	);
}

/** The menu over the Capture tile. */
export function CapturePop({
	controller,
	capture,
	busy,
	onClose,
}: {
	controller: ViewportController;
	capture: Capture;
	/** A screenshot is being taken, or a profile is running. */
	busy: boolean;
	onClose: () => void;
}) {
	const { choices, choose, last } = capture;
	const view = controller.captureView();
	// Asked of the browser only once the menu is open.
	const records = useMemo(() => controller.videoType() !== null, [controller]);
	const custom = view ? customSize(choices.custom, view) : choices.custom;
	const size = view ? captureSize(choices.size, view, custom) : null;
	const side = (value: string, which: "width" | "height") => {
		const n = Math.round(Number(value));
		if (Number.isFinite(n) && n > 0)
			choose({ custom: { ...choices.custom, ...custom, [which]: n, lead: which } });
	};
	const sized = controller.recordsAtSize();
	const video = records ? capture.video() : null;
	const tab = (id: CaptureChoices["tab"], text: string) => (
		<button
			type="button"
			role="tab"
			aria-selected={choices.tab === id}
			className={choices.tab === id ? "on" : ""}
			onClick={() => choose({ tab: id })}
		>
			{text}
		</button>
	);
	let body: ReactNode;
	if (choices.tab === "screenshot")
		body = (
			<>
				<Pills
					label="Size"
					all={CAPTURE_CHOICES}
					value={choices.size}
					onChange={(id) => choose({ size: id })}
				/>
				{choices.size === "custom" && (
					<div className="vp-capture-row">
						<label className="vp-capture-side">
							Width
							<input
								className="vp-step"
								type="number"
								min={1}
								value={custom.width}
								onChange={(e) => side(e.target.value, "width")}
							/>
						</label>
						<label className="vp-capture-side">
							Height
							<input
								className="vp-step"
								type="number"
								min={1}
								value={custom.height}
								onChange={(e) => side(e.target.value, "height")}
							/>
						</label>
						<label
							className="vp-capture-check"
							title="The other side follows the view's shape, so nothing is stretched"
						>
							<input
								type="checkbox"
								checked={choices.custom.keep}
								onChange={(e) =>
									choose({ custom: { ...choices.custom, ...custom, keep: e.target.checked } })
								}
							/>
							Keep shape
						</label>
					</div>
				)}
				<Pills
					label="Format"
					all={STILL_FORMATS}
					value={choices.format}
					onChange={(id) => choose({ format: id })}
				/>
				<div className="vp-capture-sum">
					{size
						? `${sizeText(size)} px · ${STILL_FORMATS.find(([id]) => id === choices.format)?.[1]}`
						: ""}
				</div>
				<p className="vp-capture-note">
					Selection, handles and readouts are left out. Waits for the picture to settle.
				</p>
				<div className="vp-capture-row">
					<button
						type="button"
						className="tb primary"
						disabled={!size || busy}
						onClick={() => size && void capture.shoot(size, false)}
					>
						Save image
					</button>
					{copies() && (
						<button
							type="button"
							className="tb"
							disabled={!size || busy}
							title="The same picture, copied as a PNG"
							onClick={() => size && void capture.shoot(size, true)}
						>
							Copy
						</button>
					)}
				</div>
			</>
		);
	else
		body = (
			<>
				<Pills
					label="Resolution"
					all={VIDEO_CHOICES}
					value={sized ? choices.video : "view"}
					onChange={(id) => choose({ video: id })}
					off={sized ? undefined : { but: "view", title: "Needs the WebGPU renderer" }}
				/>
				<Pills
					label="Frame rate"
					all={VIDEO_RATES.map((r) => [r, `${r} fps`] as const)}
					value={choices.rate}
					onChange={(rate) => choose({ rate })}
				/>
				<Pills
					label="Quality"
					all={VIDEO_QUALITIES}
					value={choices.quality}
					onChange={(id) => choose({ quality: id })}
				/>
				<label className="vp-capture-check">
					<input
						type="checkbox"
						checked={choices.countdown}
						onChange={(e) => choose({ countdown: e.target.checked })}
					/>
					Count down {COUNTDOWN_SECONDS} seconds first
				</label>
				<div className="vp-capture-sum">
					{records ? (video?.text ?? "") : "This browser records no video"}
				</div>
				<p className="vp-capture-note">
					{sized
						? "Drawn at this size while recording; the view on screen stays as it is."
						: "Recorded at the view's size: other sizes need the WebGPU renderer."}
				</p>
				<div className="vp-capture-row">
					<button
						type="button"
						className="tb primary danger"
						disabled={!video || busy}
						onClick={() => {
							if (capture.record()) onClose();
						}}
					>
						Start recording
					</button>
				</div>
			</>
		);
	return (
		<div className="vp-capture-pop" role="dialog" aria-label="Capture">
			<div className="segmented vp-capture-tabs" role="tablist">
				{tab("screenshot", "Screenshot")}
				{tab("video", "Video")}
			</div>
			{body}
			{(capture.said || last) && (
				<div className="vp-capture-row vp-capture-said" role="status">
					<span>{capture.said}</span>
					{last && !busy && (
						<button
							type="button"
							className="tb"
							title={last.name}
							onClick={() => void capture.save(last.name, last.blob)}
						>
							Save again
						</button>
					)}
				</div>
			)}
		</div>
	);
}

/**
 * The countdown before a recording, in the middle of the view: the number,
 * and Cancel, which Escape also is. In the page over the canvas, so never
 * in the video. Each number comes in with a short scale and fade; with
 * reduced motion asked for, the numbers only change (theme.css).
 */
export function CaptureCountdown({ at, onCancel }: { at: number | null; onCancel: () => void }) {
	const cancel = useRef(onCancel);
	cancel.current = onCancel;
	const on = at !== null;
	useEffect(() => {
		if (!on) return;
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			cancel.current();
		};
		// Before the view's own keys: Escape there clears the selection.
		addEventListener("keydown", key, true);
		return () => removeEventListener("keydown", key, true);
	}, [on]);
	if (at === null) return null;
	return (
		<div className="vp-countdown" role="timer" aria-label={`Recording in ${at}`}>
			<span className="vp-countdown-number" key={at} aria-hidden="true">
				{at}
			</span>
			<button type="button" className="tb" onClick={onCancel}>
				Cancel
			</button>
		</div>
	);
}

/** While a video is recorded: that it is, for how long, what it is, and Stop. Over the view, so not in the video. */
export function RecordingBadge({
	state,
	said,
	onStop,
}: {
	state: ViewportState["capture"];
	/** The recording's size, rate, quality and file type. */
	said: string;
	onStop: () => void;
}) {
	const since = state?.kind === "video" ? state.since : null;
	const [now, setNow] = useState(() => Date.now());
	const stopped = useRef(false);
	useEffect(() => {
		if (since === null) return;
		stopped.current = false;
		setNow(Date.now());
		const tick = setInterval(() => setNow(Date.now()), 500);
		return () => clearInterval(tick);
	}, [since]);
	if (since === null) return null;
	return (
		<div className="vp-recording" role="status" aria-label="Recording a video">
			<span className="vp-recording-dot" aria-hidden="true" />
			<span className="vp-recording-time">
				REC {clockText(Math.max(0, now - since)).padStart(5, "0")}
			</span>
			{said && <span className="vp-recording-said">{said}</span>}
			<button
				type="button"
				className="tb"
				onClick={() => {
					// Once: the file is being put together after the first.
					if (stopped.current) return;
					stopped.current = true;
					onStop();
				}}
			>
				Stop and save
			</button>
		</div>
	);
}
