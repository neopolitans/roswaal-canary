/**
 * A second view: the place another window works on, live, from a camera of
 * its own. It has the scene, the ball and what frames it, and changes nothing.
 * See `src/app/secondView/messages.ts`.
 */

import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "../../../../app/cx.js";
import { useMedia } from "../../../../app/Popout.jsx";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import { gizmoPalette } from "../../gizmoColours.js";
import { viewOptionsOf } from "../../viewOptions.js";
import type { Tool } from "../rooms/Tool.jsx";
import { AtHand } from "../shapes/AtHand.jsx";
import { ViewBall } from "../ViewBall.jsx";
import { RenderPanel, useViewport } from "../Viewport.jsx";
import { ViewportController } from "../viewport/controller.js";
import { followOver } from "./overSeen.js";
import { useOwnSettings } from "./ownSettings.js";
import { followPlace } from "./placeSeen.js";
import "./second.css";

/** How long what is over the picture stays in full screen once the pointer rests, in milliseconds. */
const RESTS_AFTER = 2500;
/** How long it is said that this window only looks. */
const SAID_FOR = 6000;

export function SecondView({ side }: { side: ViewSide }) {
	const link = useSyncExternalStore(side.subscribe, side.getState);
	const [controller] = useState(() => new ViewportController(() => undefined));
	const [problem, setProblem] = useState<string | null>(null);
	const [file, setFile] = useState<string | null>(null);
	const [scene, setScene] = useOwnSettings();
	const holder = useRef<HTMLDivElement>(null);
	const { error } = useViewport(controller);

	const { gizmoColours, gizmoCustom, gizmoEdges } = scene;
	const gizmos = useMemo(
		() => gizmoPalette({ gizmoColours, gizmoCustom, gizmoEdges }),
		[gizmoColours, gizmoCustom, gizmoEdges],
	);
	const settings = JSON.stringify(scene);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `settings` is what `scene` holds, made anew each time.
	const options = useMemo(() => viewOptionsOf(scene, gizmos, false), [settings, gizmos]);
	useEffect(() => controller.setOptions(options), [controller, options]);

	useEffect(() => {
		if (!holder.current) return;
		return controller.mount({ holder: holder.current, looksOnly: true });
	}, [controller]);
	useEffect(() => {
		followPlace(side, controller, { problem: setProblem, drawn: setFile });
		const over = followOver(side, controller);
		// Told nothing while nobody sees it, and all it missed as somebody does.
		const seen = () => (document.hidden ? side.rest() : side.start());
		const away = () => side.rest();
		seen();
		document.addEventListener("visibilitychange", seen);
		addEventListener("pagehide", away);
		return () => {
			over();
			document.removeEventListener("visibilitychange", seen);
			removeEventListener("pagehide", away);
		};
	}, [side, controller]);

	const name = (link.editor?.root ?? "").split(/[\\/]/).filter(Boolean).pop();
	useEffect(() => {
		document.title = name ? `${name} – Second View` : "Second View";
	}, [name]);

	const full = useFull();
	const rests = useResting(full);
	const shown = problem ?? error;
	return (
		<div className={cx("viewport sv", rests && "sv--rests")}>
			<div className="vp-holder" ref={holder} />
			{shown && <p className="vp-problem">{shown}</p>}
			{!file && !shown && (
				<div className="vp-cover" role="status">
					<p>
						{link.is === "with"
							? "Opening the place…"
							: "Looking for the editor. Open the project in another window of this browser."}
					</p>
				</div>
			)}
			<Said alone={link.is === "alone"} drawn={file !== null} />
			<Chrome controller={controller} full={full}>
				<RenderPanel
					controller={controller}
					onQuality={(quality) => setScene("quality", quality)}
					antialias={scene.antialiasing ?? "auto"}
					onAntialias={(value) => setScene("antialiasing", value)}
					scene={scene}
					onScene={setScene}
				/>
			</Chrome>
		</div>
	);
}

/** What there is to say, in one line at the top: once that it only looks, and for as long as it is so that the editor is gone. */
function Said({ alone, drawn }: { alone: boolean; drawn: boolean }) {
	const [told, setTold] = useState(false);
	useEffect(() => {
		if (!drawn) return;
		const timer = setTimeout(() => setTold(true), SAID_FOR);
		return () => clearTimeout(timer);
	}, [drawn]);
	const words = !drawn
		? null
		: alone
			? "The editor is closed. This is the place as it was."
			: told
				? null
				: "This window only looks. Work in the editor's.";
	return (
		<p className={cx("sv-said", words && "sv-said--on")} role="status">
			{words}
		</p>
	);
}

/** Whether this window fills the screen, by its button or by the browser's own key. */
function useFull(): boolean {
	const [own, setOwn] = useState(false);
	const browsers = useMedia("(display-mode: fullscreen)");
	useEffect(() => {
		const changed = () => setOwn(document.fullscreenElement !== null);
		document.addEventListener("fullscreenchange", changed);
		return () => document.removeEventListener("fullscreenchange", changed);
	}, []);
	return own || browsers;
}

/** In full screen, whether the pointer has rested a while: there is only the picture then. */
function useResting(full: boolean): boolean {
	const [rests, setRests] = useState(false);
	useEffect(() => {
		if (!full) return setRests(false);
		let timer: ReturnType<typeof setTimeout>;
		const moved = () => {
			clearTimeout(timer);
			setRests(false);
			timer = setTimeout(() => {
				// Not from under a hand that is on it.
				if (document.querySelector(".sv-side:hover, .sv-panel")) moved();
				else setRests(true);
			}, RESTS_AFTER);
		};
		moved();
		for (const type of ["pointermove", "pointerdown", "keydown"]) addEventListener(type, moved);
		return () => {
			clearTimeout(timer);
			for (const type of ["pointermove", "pointerdown", "keydown"])
				removeEventListener(type, moved);
		};
	}, [full]);
	return rests;
}

/** The ball at the top right, and what is done to the view under it. `children`: how it is drawn, once asked for. */
function Chrome({
	controller,
	full,
	children,
}: {
	controller: ViewportController;
	full: boolean;
	children: ReactNode;
}) {
	const { speed, render } = useViewport(controller);
	const [drawing, setDrawing] = useState(false);
	const finger = useMedia("(pointer: coarse)");
	const tools: Tool[] = [
		{
			id: "second.quality",
			icon: "vpRender",
			label: "Quality",
			title: "How this window draws. The editor's stays as it is",
			on: drawing,
			run: () => setDrawing((was) => !was),
		},
		{
			id: "second.full",
			icon: full ? "collapseContent" : "expandContent",
			label: full ? "Leave Full Screen" : "Full Screen",
			title: full ? "Back to a window" : "Fill this screen",
			run: () => {
				if (document.fullscreenElement) void document.exitFullscreen();
				else void document.documentElement.requestFullscreen?.().catch(() => undefined);
			},
		},
	];
	return (
		<>
			<div className="sv-side">
				<ViewBall
					controller={controller}
					speed={speed}
					render={render}
					finger={finger}
					mode={{ session: STILL, viewTools: () => tools }}
				/>
			</div>
			{drawing && <div className="sv-panel">{children}</div>}
			<AtHand />
		</>
	);
}
/** The tools are made anew as this is drawn, and nothing else has to be heard. */
const STILL = { subscribe: () => () => undefined, getState: () => null };
