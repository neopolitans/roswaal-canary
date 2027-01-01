/** Settings › Place Editor › Pencil Settings: what each hand draws with, and a sheet to try it on. */

import { Fragment, type PointerEvent, useContext, useEffect, useRef, useState } from "react";
import { luminance, rgbOfHexText } from "../../../app/colourMath.js";
import { cx } from "../../../app/cx.js";
import { NumberSlider } from "../../../app/NumberSlider.jsx";
import { noteChanged } from "../../../app/settingsChanged.js";
import { matches } from "../../../app/settingsList.js";
import { Row, rowOf, Search, Toggle } from "../../../app/settingsParts.jsx";
import {
	fieldsOf,
	handName,
	PENCIL_FIELDS,
	type PencilField,
	usePenKept,
} from "../app/shapes/PencilFields.jsx";
import {
	choosePen,
	deafNote,
	type HandKind,
	penDeaf,
	penKind,
	penSeen,
} from "../app/shapes/pen.js";
import { HAND, type HandChoice } from "../app/shapes/strokes.js";
import { keptTools } from "../app/sketches/tools.js";
import { START_HIGH, START_WIDE, startShown } from "./lineStart.js";
import { PENCIL } from "./ownWords.js";
import { firstLines, type PencilSaid, PencilStrip } from "./pencilStrip.js";

const IDS: Record<PencilField, keyof typeof PENCIL> = {
	soft: "pencilPressure",
	lean: "pencilLean",
	grain: "pencilGrain",
	steady: "pencilSteady",
	join: "pencilJoin",
};
const IDS_OF = {
	hand: ["pencilGrain", "pencilSteady", "pencilJoin"],
	pen: [
		...(["pencilPressure", "pencilStart", "pencilLean", "pencilGrain", "pencilSteady"] as const),
		"pencilJoin",
	],
} as const;
/** How a line begins with the pen at rest: as lightly as it first touched, or as hard as it was pressed when it left. */
const STARTS = [
	["Tapered", false],
	["As Pressed", true],
] as const;
/** A sheet that the pencil shows on: dark under a light one, and pale under a dark one. */
const DARK = [0.35, 0.396, 0.424];
const PALE = [0.914, 0.898, 0.855];
const css = (rgb: readonly number[]) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")})`;

export function PencilSettings() {
	const { query, page } = useContext(Search);
	const found = ({ title, help, words }: (typeof PENCIL)[keyof typeof PENCIL]) =>
		!query || page || matches(query, title, help, ...words);
	const { hands } = usePenKept();
	const pen = penKind();
	// Whose is tried is by what draws there; and to begin with by what pen there is.
	const [kind, setKind] = useState<HandKind>(() =>
		penSeen.yes || matchMedia("(any-pointer: coarse)").matches ? pen : "hand",
	);
	const own = hands[kind];
	const set = (patch: Partial<HandChoice>, id: keyof typeof PENCIL) => {
		choosePen(kind, patch);
		noteChanged(id);
	};
	const changed = (Object.keys(HAND) as (keyof HandChoice)[]).some((key) => own[key] !== HAND[key]);
	const tries = found(PENCIL.pencilTry);
	return (
		<>
			{(tries || IDS_OF[kind === "hand" ? "hand" : "pen"].some((id) => found(PENCIL[id]))) && (
				<div className="pencil-try" data-setting="pencilTry">
					<div className="pencil-try-head">
						<div className="segmented drawing-ways" role="radiogroup" aria-label="Whose settings">
							{([pen, "hand"] as const).map((one) => (
								<button
									key={one}
									type="button"
									role="radio"
									aria-checked={one === kind}
									className={cx(one === kind && "on")}
									onClick={() => setKind(one)}
								>
									{handName(one)}
								</button>
							))}
						</div>
						<button
							type="button"
							className="tb"
							disabled={!changed}
							onClick={() => set(HAND, "pencilTry")}
						>
							Reset All
						</button>
					</div>
					{tries && <Sheet kind={kind} kept={hands} onKind={setKind} />}
				</div>
			)}
			{fieldsOf(kind).map((field) => {
				const id = IDS[field];
				const { min, max, said } = PENCIL_FIELDS[field];
				const pressed = field === "soft";
				const isOff = pressed && !own.press;
				return (
					<Fragment key={field}>
						<Row
							{...rowOf(id, PENCIL[id])}
							changed={own[field] !== HAND[field] || isOff}
							onReset={() => set({ [field]: HAND[field], ...(pressed ? { press: true } : {}) }, id)}
							resetTitle={`Reset ${PENCIL[id].title}`}
						>
							{pressed && (
								<Toggle
									on={own.press}
									label={own.press ? "On" : "Off"}
									onChange={(press) => set({ press }, id)}
								/>
							)}
							{!isOff && (
								<div className="pencil-slide">
									<NumberSlider
										label={PENCIL[id].title}
										range={{ min, max, soft: false }}
										limits={[min, max]}
										value={own[field]}
										whole={field === "steady" || field === "join"}
										percent={field === "lean" || field === "grain"}
										unit=""
										said={said}
										onChange={(v) => choosePen(kind, { [field]: v })}
										onEnd={() => noteChanged(id)}
									/>
								</div>
							)}
						</Row>
						{pressed && own.press && (
							<Row
								{...rowOf("pencilStart", PENCIL.pencilStart)}
								changed={own.firmStart !== HAND.firmStart}
								onReset={() => set({ firmStart: HAND.firmStart }, "pencilStart")}
								resetTitle={`Reset ${PENCIL.pencilStart.title}`}
							>
								<div
									className="pencil-starts"
									role="radiogroup"
									aria-label={PENCIL.pencilStart.title}
								>
									{STARTS.map(([name, firmStart]) => (
										<button
											key={name}
											type="button"
											role="radio"
											aria-checked={firmStart === own.firmStart}
											className={cx(firmStart === own.firmStart && "on")}
											onClick={() => set({ firmStart }, "pencilStart")}
										>
											<svg viewBox={`0 0 ${START_WIDE} ${START_HIGH}`} aria-hidden="true">
												<path d={startShown(firmStart)} />
											</svg>
											{name}
										</button>
									))}
								</div>
							</Row>
						)}
					</Fragment>
				);
			})}
		</>
	);
}

/** What is drawn on, and what the hand says as it draws. */
function Sheet({
	kind,
	kept,
	onKind,
}: {
	kind: HandKind;
	/** Another as any of it changes: all is drawn again. */
	kept: unknown;
	onKind: (kind: HandKind) => void;
}) {
	const on = useRef<HTMLDivElement>(null);
	const strip = useRef<PencilStrip | null>(null);
	/** Something was drawn on it, or it was cleared: what it began with is gone. */
	const theirs = useRef(false);
	const [empty, setEmpty] = useState(false);
	const [none, setNone] = useState(false);
	const [said, setSaid] = useState<PencilSaid | null>(null);
	const [deaf, setDeaf] = useState(penDeaf.yes);
	const [pencil] = useState(() => keptTools().pencils.pencil);
	const light = luminance(rgbOfHexText(pencil.colour) ?? [0, 0, 0]) > 0.35;
	const [ground] = useState(light ? DARK : PALE);

	useEffect(() => {
		const holder = on.current;
		if (!holder) return;
		// Its own each time: a canvas whose context was given back has no other.
		const el = document.createElement("canvas");
		holder.append(el);
		let one: PencilStrip;
		try {
			one = new PencilStrip(el, pencil, ground, (now, isDeaf) => {
				setSaid(now);
				if (now) return;
				if (isDeaf) penDeaf.yes = true;
				setDeaf(penDeaf.yes);
			});
		} catch {
			// No WebGL 2, or no more of it: the settings are there without.
			setNone(true);
			return () => el.remove();
		}
		strip.current = one;
		const watch = new ResizeObserver(() => one.resize());
		watch.observe(el);
		return () => {
			watch.disconnect();
			one.end();
			el.remove();
			strip.current = null;
		};
	}, [pencil, ground]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `kept` is what changes how it is drawn.
	useEffect(() => {
		const [one, el] = [strip.current, on.current];
		if (!one || !el) return;
		if (theirs.current) one.again();
		else {
			one.resize();
			one.show(firstLines(kind, el.clientWidth, el.clientHeight));
		}
	}, [kind, kept]);

	if (none) return null;
	const down = (e: PointerEvent<HTMLDivElement>) => {
		const { current: one } = strip;
		if (!one) return;
		if (!theirs.current) {
			theirs.current = true;
			one.clear();
		}
		const drew = one.down(e.nativeEvent);
		if (!drew) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		if (e.pointerType === "pen") penSeen.yes = true;
		setEmpty(false);
		if (drew !== kind) onKind(drew);
	};
	const up = (e: PointerEvent<HTMLDivElement>) => strip.current?.up(e.nativeEvent);
	const tells = kind !== "hand";
	return (
		<>
			<div
				className="pencil-sheet"
				style={{ background: css(ground), color: light ? "#fff" : "#111" }}
			>
				<div
					ref={on}
					className="pencil-sheet-on"
					role="img"
					aria-label="A sheet to draw on"
					onPointerDown={down}
					onPointerMove={(e) => strip.current?.move(e.nativeEvent)}
					onPointerUp={up}
					onPointerCancel={up}
				/>
				{empty && <span className="pencil-sheet-say">Draw here</span>}
				{!empty && (
					<button
						type="button"
						className="tb pencil-sheet-clear"
						onClick={() => {
							theirs.current = true;
							strip.current?.clear();
							setEmpty(true);
						}}
					>
						Clear
					</button>
				)}
			</div>
			{tells ? (
				<div className="pencil-says">
					<Says name="Pressed" share={said?.press ?? null} text={percent(said?.press)} />
					<Says
						name="Leant"
						share={said?.lean == null ? null : Math.min(1, said.lean / 70)}
						text={said?.lean == null ? "–" : `${Math.round(said.lean)}°`}
					/>
				</div>
			) : null}
			{tells && deaf && <p className="settings-note">{deafNote()}</p>}
		</>
	);
}
const percent = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);

const Says = ({ name, share, text }: { name: string; share: number | null; text: string }) => (
	<>
		<span>{name}</span>
		<i aria-hidden="true">
			<b style={{ width: `${(share ?? 0) * 100}%` }} />
		</i>
		<output>{text}</output>
	</>
);
