/**
 * The studio with water in hand, or with a wave, a fall, ripples or a patch
 * of sea picked: what there is to set of it is `water.ts`'s.
 */

import { type ReactNode, useState } from "react";
import { ColourSwatches } from "../../../../app/ColourSwatches.jsx";
import { hexOfRgb, rgbOfHexText } from "../../../../app/colourMath.js";
import { cx } from "../../../../app/cx.js";
import { GradientEditor } from "../../../../app/GradientEditor.jsx";
import { WAYS, type WaterShape } from "../../../../core/flow/recipe.js";
import { SET_APART } from "../../../../core/flow/sea/breaker.js";
import type { ColorKeypoint } from "../../../../core/rbx/dom.js";
import { BrushName, Choice, Keep, Strip } from "./BrushStudio.jsx";
import { DetailRow } from "./DetailRow.jsx";
import { SettingRow } from "./SettingRow.jsx";
import { Collisions, CurveRow } from "./ShapesPanel.jsx";
import type { ShapesSession, ShapesState } from "./session.js";
import { colourKeys, colourStops, type Dyed, type NumberRow, withColours } from "./settings.js";
import { DETAIL_ROW, OVERS, overOf, WATER_LOOKS } from "./water.js";

const COLOUR = "Colour";
const CLEAR: NumberRow = {
	key: "transparency",
	label: "Clear",
	min: 0,
	max: 0.95,
	step: 0.01,
	unit: "%",
};
/** The group shown last, for as long as the page is open. */
let lastGroup = "Shape";

/** The colours a shape has beside those along it. Of foam it is only what it is made in that has any others. */
const dyesOf = (f: WaterShape): (readonly ["foam" | "c1" | "c2", string])[] => {
	if (
		f.type !== "foam" ||
		(f.s.kind !== "bubbles" && f.s.kind !== "corner" && f.s.kind !== "splash")
	)
		return [["foam", "Foam"]];
	if (f.s.kind !== "splash")
		return [
			["foam", "Foam"],
			["c1", "Water in it"],
		];
	return [
		["foam", "Foam"],
		["c2", "Shade"],
		["c1", "Outline"],
	];
};
const SIDES = [
	["left", "To the left"],
	["right", "To the right"],
] as const;
/** Foam that lies on one side of its line. */
const SIDED: readonly string[] = [
	"edge",
	"scallops",
	"fingers",
	"dots",
	"swirl",
	"chop",
	"spray",
	"wash",
	"whirl",
];
/** What waves cut from card may be. */
const CARDS = [
	["paper", "Curls"],
	["scales", "Scales"],
] as const;

const BREAKS = [
	["left", "Breaks left"],
	["right", "Breaks right"],
] as const;

export function WaterStudio({
	session,
	state,
	f,
}: {
	session: ShapesSession;
	state: ShapesState;
	f: WaterShape;
}) {
	const [chosen, setGroup] = useState(lastGroup);
	const { groups: now, was: before, ranges } = WATER_LOOKS[f.type];
	const groups = before && (f.made ?? 1) < WAYS[f.type] ? before : now;
	const names = [...Object.keys(groups), COLOUR];
	const group = names.includes(chosen) ? chosen : names[0];
	const { brush } = state;
	const line = state.shapes[state.pick] ? f : null;
	const change = (patch: object) =>
		session.restyle((was) => ({ ...was, s: { ...was.s, ...patch } }) as Dyed);
	const end = () => session.settle();
	const style = f.s as unknown as Record<string, number>;

	const number = (row: NumberRow): ReactNode => {
		// Only a beach climbs, and only waves with some behind them are so far apart.
		if (row.key === "rise" && !(f.type === "sea" && f.s.kind === "wash")) return null;
		if (row.key === "apart" && !style.sets) return null;
		if (row === DETAIL_ROW)
			return <DetailRow key="detail" session={session} state={state} line={line} brush={brush} />;
		const { key, curve, idle: _, ...look } = row;
		const setting = (
			<SettingRow
				key={key}
				{...look}
				limits={ranges[key] ?? [row.min, row.max]}
				value={style[key] ?? (key === "apart" ? style.high * SET_APART : 0)}
				onChange={(v) => change({ [key]: v })}
				onEnd={end}
			/>
		);
		return curve ? (
			<CurveRow key={key} session={session} f={f} curve={curve}>
				{setting}
			</CurveRow>
		) : (
			setting
		);
	};
	const dyes = dyesOf(f);
	const colours = () => (
		<>
			{f.type !== "foam" && (
				<GradientEditor
					key={line ? state.pick : brush.id}
					label="Colours"
					value={colourKeys(f)}
					onChange={(keys: ColorKeypoint[]) =>
						session.restyle((was) => withColours(was, colourStops(keys)))
					}
					onCommit={(keys: ColorKeypoint[]) => {
						session.restyle((was) => withColours(was, colourStops(keys)));
						end();
					}}
				/>
			)}
			<ColourSwatches
				swatches={dyes.map(([key, label]) => ({
					label,
					rgb: rgbOfHexText(f.s[key]) ?? [255, 255, 255],
				}))}
				onShow={(i, rgb) => change({ [dyes[i][0]]: hexOfRgb(rgb) })}
				onPick={(i, rgb) => {
					change({ [dyes[i][0]]: hexOfRgb(rgb) });
					end();
				}}
			/>
			{number(CLEAR)}
		</>
	);
	return (
		<div className="shapes-studio">
			<BrushName session={session} line={line} brush={brush} />
			<Strip state={state} line={line} back={session.back()} />
			<div className="shapes-groups" role="tablist" aria-label="Settings">
				{names.map((name) => (
					<button
						key={name}
						type="button"
						role="tab"
						aria-selected={name === group}
						className={cx(name === group && "on")}
						onClick={() => {
							lastGroup = name;
							setGroup(name);
						}}
					>
						{name}
					</button>
				))}
			</div>
			<div className="shapes-panel shapes-body">
				{group === "Shape" && f.type === "wave" && !f.s.curves?.curl && (
					<Choice
						label="What kind of wave it is"
						all={OVERS.map(([name]) => [name, name] as const)}
						now={overOf(f.s.curl)}
						onPick={(name) => {
							change({ curl: OVERS.find(([one]) => one === name)?.[1] });
							end();
						}}
					/>
				)}
				{group === "Shape" && f.type === "wave" && (
					<Choice
						label="The side it breaks to"
						all={BREAKS}
						now={f.s.breaks}
						onPick={(breaks) => {
							change({ breaks });
							end();
						}}
					/>
				)}
				{group === "Shape" && f.type === "sea" && CARDS.some(([kind]) => kind === f.s.kind) && (
					<Choice
						label="How it is cut"
						all={CARDS}
						now={f.s.kind as "paper" | "scales"}
						onPick={(kind) => {
							change({ kind });
							end();
						}}
					/>
				)}
				{group === "Shape" &&
					(f.type === "foam" || f.type === "sea") &&
					SIDED.includes(f.s.kind) && (
						<Choice
							label="The side it goes to"
							all={SIDES}
							now={f.s.side}
							onPick={(side) => {
								change({ side });
								end();
							}}
						/>
					)}
				{group === COLOUR ? colours() : groups[group].map(number)}
				{group === "Pieces" && <Collisions session={session} state={state} />}
			</div>
			<Keep session={session} line={line} brush={brush} />
		</div>
	);
}
