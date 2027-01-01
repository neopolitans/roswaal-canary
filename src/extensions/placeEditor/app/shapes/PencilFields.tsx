/** What Pencil Settings has of one hand, by its names and numbers: for Settings' page, and for a second view, which has no Settings. */

import { useSyncExternalStore } from "react";
import { STEADY_MOST, steadySaid } from "../../../../core/sketches/steady.js";
import {
	choosePen,
	deafNote,
	type HandKind,
	joinReach,
	keptPen,
	onPen,
	type PenKept,
	penDeaf,
} from "./pen.js";
import { SettingGroup, SettingRow, TickRow } from "./SettingRow.jsx";
import { type HandChoice, JOIN } from "./strokes.js";

/** What it is called where it is chosen. */
export const handName = (kind: HandKind): string =>
	kind === "apple"
		? "Apple Pencil"
		: kind === "pen"
			? "Pen"
			: typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches
				? "Finger"
				: "Mouse";

const percent = (v: number) => `${Math.round(v * 100)}%`;
export type PencilField = Exclude<keyof HandChoice, "press" | "firmStart">;
export const PENCIL_FIELDS: Readonly<
	Record<PencilField, { min: number; max: number; step: number; said: (v: number) => string }>
> = {
	soft: {
		...{ min: -1, max: 1, step: 0.05 },
		said: (v) => (v < -0.05 ? "Soft" : v > 0.05 ? "Firm" : "Even"),
	},
	lean: { min: 0, max: 2, step: 0.05, said: (v) => (v < 0.02 ? "Off" : percent(v)) },
	grain: { min: 0, max: 1, step: 0.05, said: percent },
	steady: { min: 0, max: STEADY_MOST, step: 1, said: (v) => steadySaid(Math.round(v)) },
	join: {
		...{ min: 0, max: JOIN.most, step: 1 },
		said: (v) => (joinReach(v) > 0 ? `${joinReach(v)} px` : "Off"),
	},
};
/** A finger and a mouse tell of no pressure and no lean. */
export const fieldsOf = (kind: HandKind): readonly PencilField[] =>
	kind === "hand" ? ["grain", "steady", "join"] : ["soft", "lean", "grain", "steady", "join"];

export const usePenKept = (): PenKept => useSyncExternalStore(onPen, keptPen, keptPen);

const LABELS: Record<PencilField, string> = {
	soft: "Soft to firm",
	lean: "Lean",
	grain: "Grain",
	steady: "Stabiliser",
	join: "Note Joining",
};

/** All of it as rows of a panel. */
export function PencilFields({ hand }: { hand: HandKind }) {
	const own = usePenKept().hands[hand];
	return (
		<SettingGroup name={handName(hand)}>
			{hand !== "hand" && (
				<TickRow
					label="Press for darker"
					on={own.press}
					set={(press) => choosePen(hand, { press })}
				/>
			)}
			{hand !== "hand" && own.press && penDeaf.yes && <p>{deafNote()}</p>}
			{hand !== "hand" && own.press && (
				<TickRow
					label="Start lines as pressed"
					on={own.firmStart}
					set={(firmStart) => choosePen(hand, { firmStart })}
				/>
			)}
			{fieldsOf(hand)
				.filter((field) => field !== "soft" || own.press)
				.map((field) => {
					const { min, max, step, said } = PENCIL_FIELDS[field];
					return (
						<SettingRow
							key={field}
							label={LABELS[field]}
							min={min}
							max={max}
							step={step}
							limits={[min, max]}
							unit=""
							value={own[field]}
							words={said(own[field])}
							onChange={(v) => choosePen(hand, { [field]: v })}
							onEnd={() => undefined}
						/>
					);
				})}
		</SettingGroup>
	);
}
