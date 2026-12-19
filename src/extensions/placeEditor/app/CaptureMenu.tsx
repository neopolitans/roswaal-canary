/**
 * The 3D view's Capture: a screenshot at a chosen size, or a video of the
 * view, each saved as a file named for the place and the time. The sizes,
 * names and what a browser records are `viewport/capture.ts`'s; the frames
 * are the controller's (`captureScreenshot`, `startRecording`).
 *
 * A canary test (Settings › Workspace › Capture): kept simple until the
 * 1.2.0 layout gives capturing more room.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { saveFile } from "./saveFile.js";
import {
	CAPTURE_CHOICES,
	type CaptureChoice,
	type CaptureSize,
	captureFileName,
	captureSize,
	sizeText,
	VIDEO_RATES,
	type VideoRate,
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

/** The Capture menu's choices and what it last did, kept while the menu is shut. */
export function useCapture(controller: ViewportController) {
	const [choice, setChoice] = useState<CaptureChoice>("view");
	const [custom, setCustom] = useState<CaptureSize>({ width: 1920, height: 1080 });
	const [rate, setRate] = useState<VideoRate>(60);
	const [said, setSaid] = useState<string | null>(null);
	/** The last capture, to save again: a share sheet dismissed, or a download refused. */
	const [last, setLast] = useState<{ name: string; blob: Blob } | null>(null);

	const save = async (name: string, blob: Blob) => {
		setLast({ name, blob });
		await saveFile(name, blob, blob.type);
		setSaid(`Saved as ${name}`);
	};
	const shoot = async (size: CaptureSize, copy: boolean) => {
		setSaid("Capturing…");
		const taking = controller.captureScreenshot(size);
		// Said below, whichever of the two waits on it.
		taking.catch(() => undefined);
		try {
			if (copy) {
				// Handed over as a promise, within the click: a browser lets a page
				// copy only while the click that asked is still fresh.
				await navigator.clipboard.write([new ClipboardItem({ "image/png": taking })]);
				setLast({
					name: captureFileName(controller.placeFile, new Date(), "png"),
					blob: await taking,
				});
				setSaid("Copied");
			} else await save(captureFileName(controller.placeFile, new Date(), "png"), await taking);
		} catch (err) {
			setSaid(`Not captured: ${why(err)}`);
		}
	};
	const record = (): boolean => {
		try {
			controller.startRecording(rate);
			setSaid(null);
			return true;
		} catch (err) {
			setSaid(`Not recording: ${why(err)}`);
			return false;
		}
	};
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
		choice,
		setChoice,
		custom,
		setCustom,
		rate,
		setRate,
		said,
		last,
		save,
		shoot,
		record,
		stop,
	};
}

export type Capture = ReturnType<typeof useCapture>;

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
	const view = controller.captureView();
	// Asked of the browser only once the menu is open.
	const video = useMemo(() => controller.videoType(), [controller]);
	const size = view ? captureSize(capture.choice, view, capture.custom) : null;
	const side = (value: string, which: "width" | "height") => {
		const n = Math.round(Number(value));
		if (Number.isFinite(n) && n > 0) capture.setCustom({ ...capture.custom, [which]: n });
	};
	const { last } = capture;
	return (
		<div className="vp-capture-pop" role="dialog" aria-label="Capture">
			<div className="vp-capture-row">
				<span className="vp-capture-name">Screenshot</span>
				<select
					className="tb"
					aria-label="Screenshot size"
					value={capture.choice}
					onChange={(e) => capture.setChoice(e.target.value as CaptureChoice)}
				>
					{CAPTURE_CHOICES.map(([id, label]) => (
						<option key={id} value={id}>
							{label}
						</option>
					))}
				</select>
				{capture.choice === "custom" && (
					<span className="vp-capture-custom">
						<input
							className="vp-step"
							type="number"
							min={1}
							aria-label="Width in pixels"
							value={capture.custom.width}
							onChange={(e) => side(e.target.value, "width")}
						/>
						×
						<input
							className="vp-step"
							type="number"
							min={1}
							aria-label="Height in pixels"
							value={capture.custom.height}
							onChange={(e) => side(e.target.value, "height")}
						/>
					</span>
				)}
				<span className="vp-capture-size">{size ? `${sizeText(size)} px, PNG` : ""}</span>
			</div>
			<div className="vp-capture-row">
				<button
					type="button"
					className="tb"
					disabled={!size || busy}
					title="The place as the view shows it, without the selection, handles or gizmos"
					onClick={() => size && void capture.shoot(size, false)}
				>
					Capture Screenshot
				</button>
				{copies() && (
					<button
						type="button"
						className="tb"
						disabled={!size || busy}
						title="The same picture, copied rather than saved"
						onClick={() => size && void capture.shoot(size, true)}
					>
						Copy
					</button>
				)}
			</div>
			<div className="vp-capture-row">
				<span className="vp-capture-name">Video</span>
				<select
					className="tb"
					aria-label="Frames a second"
					value={capture.rate}
					onChange={(e) => capture.setRate(Number(e.target.value) as VideoRate)}
				>
					{VIDEO_RATES.map((r) => (
						<option key={r} value={r}>
							{r} fps
						</option>
					))}
				</select>
				<span className="vp-capture-size">
					{video
						? `${view ? `${sizeText(view)} px, ` : ""}${video.ext === "mp4" ? "MP4" : "WebM"}`
						: "This browser records no video"}
				</span>
			</div>
			<div className="vp-capture-row">
				<button
					type="button"
					className="tb"
					disabled={!view || busy || !video}
					title="Records the view until you stop it"
					onClick={() => {
						if (capture.record()) onClose();
					}}
				>
					Capture Video
				</button>
			</div>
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

/** While a video is recorded: that it is, for how long, and Stop. Over the view, so not in the video. */
export function RecordingBadge({
	state,
	onStop,
}: {
	state: ViewportState["capture"];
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
			<span>Recording {clockText(Math.max(0, now - since))}</span>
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
				Stop
			</button>
		</div>
	);
}
