/**
 * A second view: the place another window works on, live, from a camera of
 * its own. It has the scene, the ball and what frames it, and changes nothing.
 * One that is allowed to has Sketch as well: what is drawn is sent to the
 * editor, which does it (`drawnHere.ts`).
 * See `src/app/secondView/messages.ts`.
 */

import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { asks, hint } from "../../../../app/actions/keys.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Dialog, type PendingDialog } from "../../../../app/Dialog.jsx";
import { isTextEntry } from "../../../../app/keys.js";
import { useMedia } from "../../../../app/Popout.jsx";
import { useRowScreen } from "../../../../app/rowNow.js";
import { cameraName } from "../../../../app/secondView/cameraColours.js";
import { OWN_KEY } from "../../../../app/secondView/reads.js";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import { ShowKeys } from "../../../../app/showkeys/ShowKeys.jsx";
import { offerKeySurface } from "../../../../app/showkeys/surfaces.js";
import { gizmoPalette } from "../../gizmoColours.js";
import { viewOptionsOf } from "../../viewOptions.js";
import { type Tool, useNamesShown } from "../rooms/Tool.jsx";
import { AtHand } from "../shapes/AtHand.jsx";
import { ViewBall } from "../ViewBall.jsx";
import { RenderPanel, useViewport } from "../Viewport.jsx";
import { ViewportController } from "../viewport/controller.js";
import { TOOLS, type Tool as Tool3d } from "../viewport/tools.js";
import { actionForKey } from "../viewport/viewActions.js";
import { BuildRoom, useBuildKeys } from "./BuildRoom.jsx";
import { BuiltHere } from "./builtHere.js";
import { DrawRoom, toSketch, type Way, Ways } from "./DrawRoom.jsx";
import type { DrawnHere } from "./drawnHere.js";
import { seeEditor } from "./editorSeen.js";
import { InsertHere, type Inserting, insertingInto } from "./InsertHere.jsx";
import { CameraMark } from "./otherTools.jsx";
import { followOver } from "./overSeen.js";
import { useOwnSettings } from "./ownSettings.js";
import { followPlace } from "./placeSeen.js";
import { SecondMenu } from "./SecondMenu.jsx";
import { secondSurface } from "./secondKeys.js";
import "./second.css";

/** Whether this window has only the picture, kept for as long as it is open. */
const MINIMAL = `${OWN_KEY}.minimal`;
function useMinimal(): [boolean, (on: boolean) => void] {
	const [on, setOn] = useState(() => {
		try {
			return sessionStorage.getItem(MINIMAL) === "on";
		} catch {
			return false;
		}
	});
	const keep = useCallback((next: boolean) => {
		setOn(next);
		try {
			sessionStorage.setItem(MINIMAL, next ? "on" : "off");
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
	}, []);
	return [on, keep];
}

/** How long what is over the picture stays once the pointer rests, in milliseconds; and how far it moves to bring it back, in pixels. */
const RESTS_AFTER = 2500;
const BRINGS_BACK = 16;
/** A finger's tap: so far, in pixels, and so long, in milliseconds. */
const TAP = 10;
const TAP_MS = 350;
/** How long it is said that this window only looks. */
const SAID_FOR = 6000;

export function SecondView({ side }: { side: ViewSide }) {
	const link = useSyncExternalStore(side.subscribe, side.getState);
	/** Which camera this is: kept while the editor is away, which may be back. */
	const number = useRef<number | null>(null);
	number.current = link.editor?.number ?? number.current;
	const [controller] = useState(() => new ViewportController(() => undefined));
	useNamesShown();
	const [problem, setProblem] = useState<string | null>(null);
	const [file, setFile] = useState<string | null>(null);
	/** There is a picture: until then it is said that it comes, and nothing half drawn is shown. */
	const [seen, setSeen] = useState(false);
	useEffect(() => {
		if (!file) return;
		let live = true;
		void controller.firstPicture().then(() => live && setSeen(true));
		return () => {
			live = false;
		};
	}, [file, controller]);
	const [scene, setScene] = useOwnSettings();
	const holder = useRef<HTMLDivElement>(null);
	const { error, sketching } = useViewport(controller);
	/** It may draw: for as long as the editor is away as well, which has it all as it is back. */
	const [draws, setDraws] = useState(false);
	const may = link.editor?.draws === true;
	if (link.is === "with" && draws !== may) setDraws(may);
	controller.drawsHere = draws;
	useEffect(() => {
		if (!draws) sketching?.close();
	}, [draws, sketching]);
	const [drawn, setDrawn] = useState<DrawnHere | null>(null);
	const [built] = useState(() => new BuiltHere(side));
	const work = useSyncExternalStore(built.subscribe, built.getState);
	const [wants, setBuilding] = useState(false);
	/** Build is out: it stays so while the editor is away, with its tools at rest. */
	const [builds, setBuilds] = useState(false);
	const mayBuild = link.editor?.builds === true;
	if (link.is === "with" && builds !== mayBuild) setBuilds(mayBuild);
	const building = wants && builds && !sketching;
	const editable = building && link.is === "with" && work?.off === null;

	const { gizmoColours, gizmoCustom, gizmoEdges } = scene;
	const gizmos = useMemo(
		() => gizmoPalette({ gizmoColours, gizmoCustom, gizmoEdges }),
		[gizmoColours, gizmoCustom, gizmoEdges],
	);
	const settings = JSON.stringify(scene);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `settings` is what `scene` holds, made anew each time.
	const options = useMemo(
		// The shaders of every level are the editor's to build, and not beside it.
		() => ({ ...viewOptionsOf(scene, gizmos, editable), buildShaders: false }),
		[settings, gizmos, editable],
	);
	useEffect(() => controller.setOptions(options), [controller, options]);
	useEffect(() => controller.buildHere(building), [controller, building]);
	const [inserting, setInserting] = useState<Inserting | null>(null);
	const insert = (given?: Parameters<typeof insertingInto>[1]) =>
		setInserting(editable ? insertingInto(controller, given) : null);
	useBuildKeys(built, building, insert);
	const [asking, setAsking] = useState<PendingDialog | null>(null);
	useEffect(() => {
		built.ask = (request) =>
			new Promise((done) =>
				setAsking({
					request,
					resolve: (answer) => {
						setAsking(null);
						done(answer === true);
					},
				}),
			);
		return () => {
			built.ask = null;
		};
	}, [built]);

	useEffect(() => {
		if (!holder.current) return;
		return controller.mount({ holder: holder.current, looksOnly: true });
	}, [controller]);
	useEffect(() => {
		const say = { problem: setProblem, drawn: setFile };
		const place = followPlace(side, controller, say, () => built.waits);
		built.settled = place.again;
		const own = followOver(side, controller);
		setDrawn(own.drawn);
		const over = [own.stop, seeEditor(side, controller), built.start(controller)];
		// Told nothing while nobody sees it, and all it missed as somebody does.
		const seen = () => (document.hidden ? side.rest() : side.start());
		const away = () => side.rest();
		seen();
		document.addEventListener("visibilitychange", seen);
		addEventListener("pagehide", away);
		return () => {
			for (const one of over) one();
			document.removeEventListener("visibilitychange", seen);
			removeEventListener("pagehide", away);
		};
	}, [side, controller, built]);

	const name = (link.editor?.root ?? "").split(/[\\/]/).filter(Boolean).pop();
	useEffect(() => {
		document.title = name ? `${name} – Second View` : "Second View";
	}, [name]);

	const full = useFull();
	const [minimal, setMinimal] = useMinimal();
	const minimalNow = useRef(minimal);
	minimalNow.current = minimal;
	const rests = useResting((full || minimal) && !sketching);
	// While one sketches it is what Sketch hides its tools by, with its own way back.
	useEffect(() => {
		if (!sketching) return;
		if (minimalNow.current) sketching.setBare(true);
		return sketching.subscribe(() => {
			const { bare } = sketching.getState();
			if (bare !== minimalNow.current) setMinimal(bare);
		});
	}, [sketching, setMinimal]);
	const take = useCallback(
		(way: Way) => {
			if (way !== "sketch") controller.getState().sketching?.close();
			setBuilding(way === "build");
			if (way === "sketch") toSketch(controller);
		},
		[controller],
	);
	const mayNow = useRef({ draws, builds, building });
	mayNow.current = { draws, builds, building };
	useEffect(
		() =>
			offerKeySurface(
				secondSurface(
					controller,
					() => holder.current,
					() => mayNow.current,
				),
			),
		[controller],
	);
	const flip = () => (sketching ? sketching.setBare(!minimal) : setMinimal(!minimal));
	useEffect(() => {
		const key = (e: KeyboardEvent) => {
			// While one sketches it is Sketch's own.
			if (e.repeat || controller.getState().sketching || isTextEntry(e.target)) return;
			if (asks(e, SCULPT.bare)) return setMinimal(!minimalNow.current);
			const { draws, builds, building } = mayNow.current;
			const action = actionForKey(e);
			if (action === "sketches" && draws) return take("sketch");
			// A tool's key brings Build with it. Once that is out the view hears them itself.
			if (!builds || building || !TOOLS.some(([tool]) => tool === action)) return;
			take("build");
			toolNext.current = action as Tool3d;
		};
		addEventListener("keydown", key);
		return () => removeEventListener("keydown", key);
	}, [controller, setMinimal, take]);
	/** The tool whose key brought Build, taken once it may be. */
	const toolNext = useRef<Tool3d | null>(null);
	useEffect(() => {
		if (!editable || !toolNext.current) return;
		controller.setTool(toolNext.current);
		toolNext.current = null;
	}, [controller, editable]);
	const shown = problem ?? error;
	return (
		<div className={cx("viewport sv", rests && "sv--rests")}>
			<div className="vp-holder" ref={holder} />
			{shown && <p className="vp-problem">{shown}</p>}
			{!seen && !shown && (
				<div className="vp-cover" role="status">
					<p>
						{link.is === "with"
							? "Opening the place…"
							: side.far
								? "Looking for the editor. Open the project on the computer."
								: "Looking for the editor. Open the project in another window of this browser."}
					</p>
				</div>
			)}
			{number.current !== null && !minimal && (
				<p className="sv-badge" title="Which camera this is in the editor">
					<CameraMark number={number.current} />
					{cameraName(number.current)}
				</p>
			)}
			{draws && !rests && !minimal && (
				<Ways
					now={sketching ? "sketch" : building ? "build" : "look"}
					{...{ builds, onTake: take }}
					ready={seen}
				/>
			)}
			{building && !minimal && (
				<BuildRoom
					controller={controller}
					built={built}
					away={link.is !== "with"}
					onInsert={() => insert()}
				/>
			)}
			{inserting && editable && (
				<InsertHere
					{...{ controller, built }}
					into={inserting}
					onClose={() => setInserting(null)}
				/>
			)}
			<SecondMenu
				{...{ controller, built }}
				off={editable ? null : (work?.off ?? "The editor's window is away.")}
				onInsert={insert}
			/>
			{asking && <Dialog {...asking} />}
			<ShowKeys />
			{/* Build says that itself, where its tools are. */}
			<Said
				alone={link.is === "alone" && !(building && !minimal)}
				drawn={seen}
				draws={draws ? drawn : null}
			/>
			<Chrome controller={controller} full={full} minimal={minimal} onMinimal={flip}>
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
function Said({
	alone,
	drawn,
	draws,
}: {
	alone: boolean;
	drawn: boolean;
	/** What is drawn here, where it may be. */
	draws: DrawnHere | null;
}) {
	const [told, setTold] = useState(false);
	const late = useSyncExternalStore(draws?.subscribe ?? NEVER, () => draws?.lateNow() ?? 0);
	const [refused, setRefused] = useState<string | null>(null);
	useEffect(() => {
		if (!draws) return;
		let timer: ReturnType<typeof setTimeout>;
		draws.refused = (why) => {
			setRefused(`That was not taken: ${why}`);
			clearTimeout(timer);
			timer = setTimeout(() => setRefused(null), SAID_FOR);
		};
		return () => {
			clearTimeout(timer);
			draws.refused = null;
		};
	}, [draws]);
	useEffect(() => {
		if (!drawn) return;
		const timer = setTimeout(() => setTold(true), SAID_FOR);
		return () => clearTimeout(timer);
	}, [drawn]);
	const words = !drawn
		? null
		: late > 0
			? `${late === 1 ? "One change waits" : `${late} changes wait`} for the editor. Draw on: nothing is lost.`
			: alone
				? draws
					? "The editor is away. What you draw waits for it."
					: "The editor is closed. This is the place as it was."
				: (refused ?? (told || draws ? null : "This window only looks. Work in the editor's."));
	// They stay in it while it fades.
	const last = useRef<string | null>(null);
	last.current = words ?? last.current;
	return (
		<p className={cx("sv-said", words && "sv-said--on")} role="status">
			{last.current}
		</p>
	);
}

const NEVER = () => () => undefined;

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

/**
 * Whether there is only the picture: once `on`, at once, and again whenever
 * the pointer has rested a while. A pointer that moves over the view brings
 * the buttons back; one that is down moves the view, and does not. A finger
 * has only that, and brings them back with a tap.
 */
function useResting(on: boolean): boolean {
	const [rests, setRests] = useState(false);
	useEffect(() => {
		setRests(on);
		if (!on) return;
		let timer: ReturnType<typeof setTimeout>;
		let far = 0;
		const soon = () => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				far = 0;
				// Not from under a hand that is on it.
				if (document.querySelector(".sv-side:hover, .sv-panel")) soon();
				else setRests(true);
			}, RESTS_AFTER);
		};
		const moved = (e: PointerEvent) => {
			far += e.buttons === 0 ? Math.abs(e.movementX) + Math.abs(e.movementY) : 0;
			// A desk that is knocked is no hand.
			if (far > BRINGS_BACK) setRests(false);
			soon();
		};
		let down: { x: number; y: number; at: number } | null = null;
		const pressed = (e: PointerEvent) => {
			// A second finger is a pinch.
			down = e.isPrimary && e.pointerType !== "mouse" ? { x: e.x, y: e.y, at: e.timeStamp } : null;
		};
		const lifted = (e: PointerEvent) => {
			const tap =
				down && Math.hypot(e.x - down.x, e.y - down.y) < TAP && e.timeStamp - down.at < TAP_MS;
			down = null;
			if (!tap) return;
			setRests(false);
			soon();
		};
		const heard = [
			["pointermove", moved],
			["pointerdown", pressed],
			["pointerup", lifted],
		] as const;
		for (const [kind, run] of heard) addEventListener(kind, run);
		return () => {
			clearTimeout(timer);
			for (const [kind, run] of heard) removeEventListener(kind, run);
		};
	}, [on]);
	return rests;
}

/** The ball at the top right, and what is done to the view under it. `children`: how it is drawn, once asked for. */
function Chrome({
	controller,
	full,
	minimal,
	onMinimal,
	children,
}: {
	controller: ViewportController;
	full: boolean;
	minimal: boolean;
	onMinimal: () => void;
	children: ReactNode;
}) {
	const { speed, render, sketching } = useViewport(controller);
	const [drawing, setDrawing] = useState(false);
	const finger = useMedia("(pointer: coarse)");
	const { hand } = useRowScreen();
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
			short: "Full",
			title: full ? "Back to a window" : "Fill this screen",
			run: () => {
				if (document.fullscreenElement) void document.exitFullscreen();
				else void document.documentElement.requestFullscreen?.().catch(() => undefined);
			},
		},
		{
			id: "second.bare",
			icon: "eyeOff",
			label: "Minimal View",
			short: "Minimal",
			title: hint(
				"Only the picture. This comes back as the pointer moves, or with a tap",
				SCULPT.bare,
			),
			on: minimal,
			run: onMinimal,
		},
	];
	return (
		<>
			{sketching ? (
				<DrawRoom controller={controller} more={tools} />
			) : (
				<div className="sv-side">
					<ViewBall
						controller={controller}
						speed={speed}
						render={render}
						finger={finger}
						steers={hand !== "mouse"}
						tools={tools}
					/>
				</div>
			)}
			{drawing && <div className="sv-panel">{children}</div>}
			<AtHand />
		</>
	);
}
