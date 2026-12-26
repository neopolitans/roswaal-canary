/**
 * The stats overlay: the view's numbers over its top-left corner, clear of the
 * touch sticks, as Studio's Shift+F2 shows its render stats, and a recorder
 * for a flight. Read four times a second from what the view already keeps
 * (ViewportController.statsSnapshot); nothing is added to a frame. Only its
 * buttons take a touch, so the camera is never blocked. A row of buttons
 * under its title switches the view, as Inspect's Views do.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { hint } from "../../../app/actions/keys.js";
import { VIEW } from "../../../app/actions/place.js";
import { cx } from "../../../app/cx.js";
import { onPlaceRequest } from "../../../app/editTimings.js";
import { Icon } from "../../../app/icons.jsx";
import { VERSION } from "../../../cli/version.js";
import { saveFile } from "./saveFile.js";
import type { ViewportController } from "./viewport/controller.js";
import {
	clockText,
	type OverlayGroup,
	overlayGroups,
	overlayViewButtons,
	RECORD_MAX_MS,
	recordingFileName,
	STATS_TICK_MS,
	StatsRecorder,
	type StatsSnapshot,
	StillWatch,
} from "./viewport/statsOverlay.js";

/** The last recording, kept for the session: a tab left and come back to still offers its files. */
let lastRecording: StatsRecorder | null = null;

/** The snapshot about a second before `now`'s, from the newest few: what "this second" counts from. */
function secondBefore(ring: readonly StatsSnapshot[], now: StatsSnapshot): StatsSnapshot | null {
	for (let i = ring.length - 1; i >= 0; i--) if (now.at - ring[i].at >= 950) return ring[i];
	return null;
}

/** The recording under way ended, and kept for its files. */
function endRecording(
	recording: { current: StatsRecorder | null },
	setFinished: (rec: StatsRecorder) => void,
): void {
	const rec = recording.current;
	if (!rec) return;
	recording.current = null;
	lastRecording = rec;
	setFinished(rec);
}

/**
 * The views, a tap each, over the view itself: the same mode as Inspect's
 * tiles (controller.setView), so the two always show the same one.
 */
export function OverlayViews({ controller }: { controller: ViewportController }) {
	// The mode alone, so a change elsewhere in the state does not draw these again.
	const mode = () => controller.getState().render.mode;
	const chosen = useSyncExternalStore(controller.subscribe, mode, mode);
	return (
		<div className="vp-stats-views" role="group" aria-label="View">
			{overlayViewButtons(chosen).map((b) => (
				<button
					key={b.mode}
					type="button"
					className={cx("vp-stats-view", b.pressed && "vp-stats-view-on")}
					aria-pressed={b.pressed}
					aria-label={b.label}
					title={b.label}
					onClick={() => controller.setView(b.mode)}
				>
					{b.short}
				</button>
			))}
		</div>
	);
}

export function StatsOverlay({ controller }: { controller: ViewportController }) {
	const [groups, setGroups] = useState<OverlayGroup[] | null>(null);
	/** The recording under way; null while not recording. */
	const recording = useRef<StatsRecorder | null>(null);
	const [finished, setFinished] = useState<StatsRecorder | null>(lastRecording);
	const [, setCount] = useState(0);
	const [copied, setCopied] = useState("");

	useEffect(() => {
		const ring: StatsSnapshot[] = [];
		const still = new StillWatch();
		const tick = () => {
			const s = controller.statsSnapshot();
			if (!s) {
				setGroups(null);
				return;
			}
			// Counted from before this snapshot joins the ring.
			setGroups(overlayGroups(s, secondBefore(ring, s), still.feed(s)));
			ring.push(s);
			if (ring.length > 8) ring.shift();
			const rec = recording.current;
			if (rec) {
				rec.add(s);
				if (rec.capped) endRecording(recording, setFinished);
				setCount(rec.samples.length);
			}
		};
		// A timer stops while the page is hidden: the page's own event says when.
		const shown = () => recording.current?.note(document.hidden ? "page hidden" : "page shown");
		// Each change to the place, and the 3D view's update after it, timed.
		const stopTiming = onPlaceRequest((event) => recording.current?.note(event));
		tick();
		const every = setInterval(tick, STATS_TICK_MS);
		document.addEventListener("visibilitychange", shown);
		return () => {
			stopTiming();
			clearInterval(every);
			document.removeEventListener("visibilitychange", shown);
			// Closed, or the tab left: the recording ends here, its files kept.
			endRecording(recording, setFinished);
		};
	}, [controller]);

	const start = () => {
		const first = controller.statsSnapshot();
		if (!first) return;
		const rec = new StatsRecorder();
		rec.begin(first, new Date().toISOString());
		recording.current = rec;
		setFinished(null);
		setCopied("");
		setCount(rec.samples.length);
	};
	const stop = () => endRecording(recording, setFinished);

	const head = { version: VERSION, userAgent: navigator.userAgent };
	const rec = recording.current;
	const copy = async (done: StatsRecorder) => {
		try {
			await navigator.clipboard.writeText(done.toJson(head));
			setCopied("Copied");
		} catch {
			setCopied("Copy failed");
		}
	};

	return (
		<section className="vp-stats" aria-label="Stats Overlay">
			<div className="vp-stats-head">
				<span className="vp-stats-title">Stats</span>
				{rec && (
					<span className="vp-stats-rec">
						<span className="vp-stats-dot" aria-hidden="true" />
						{clockText(rec.elapsed)} · {rec.samples.length}
					</span>
				)}
				<button
					type="button"
					className={cx("vp-stats-button", rec && "vp-stats-button-on")}
					aria-pressed={!!rec}
					title={`Record these numbers every ${STATS_TICK_MS} ms, up to ${RECORD_MAX_MS / 60_000} minutes`}
					onClick={() => (rec ? stop() : start())}
				>
					{rec ? "Stop" : "Record"}
				</button>
				<button
					type="button"
					className="vp-stats-button vp-stats-close"
					aria-label={hint("Hide the stats overlay", VIEW.stats)}
					onClick={() => controller.setStatsOverlay(false)}
				>
					<Icon name="close" size={12} />
				</button>
			</div>
			<OverlayViews controller={controller} />
			{groups ? (
				groups.map((g) => (
					<div className="vp-stats-group" key={g.title}>
						<span className="vp-stats-label">{g.title}</span>
						<span className="vp-stats-lines">
							{g.lines.map((line, i) => (
								<span
									// A group's lines keep their order from tick to tick.
									key={i}
									className={cx("vp-stats-line", line.stale && "vp-stats-line-stale")}
								>
									{line.text}
								</span>
							))}
						</span>
					</div>
				))
			) : (
				<span className="vp-stats-line vp-stats-line-stale">Nothing drawn yet</span>
			)}
			{finished && !rec && (
				<div className="vp-stats-files">
					<span className="vp-stats-line">
						{finished.samples.length} samples, {clockText(finished.elapsed)}
						{finished.capped ? ", stopped at the limit" : ""}
					</span>
					<span className="vp-stats-file-buttons">
						<button
							type="button"
							className="vp-stats-button"
							onClick={() =>
								void saveFile(recordingFileName(finished.started, "json"), finished.toJson(head))
							}
						>
							Download JSON
						</button>
						<button
							type="button"
							className="vp-stats-button"
							onClick={() =>
								void saveFile(
									recordingFileName(finished.started, "csv"),
									finished.toCsv(),
									"text/csv",
								)
							}
						>
							Download CSV
						</button>
						<button type="button" className="vp-stats-button" onClick={() => void copy(finished)}>
							{copied || "Copy"}
						</button>
					</span>
				</div>
			)}
		</section>
	);
}
