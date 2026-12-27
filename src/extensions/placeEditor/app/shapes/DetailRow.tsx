/**
 * How finely water is cut, few pieces to many, and how many that comes to: of
 * the brush for a stroke of usual length, of what is picked as it is. With
 * more of it there, all of them are set at once if that is asked for.
 */

import { useMemo, useState } from "react";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { countPieces } from "../../../../core/flow/most.js";
import { DETAIL, hasDetail, type WaterShape } from "../../../../core/flow/recipe.js";
import { usualWater } from "../../../../core/flow/waterBrush.js";
import { SettingRow } from "./SettingRow.jsx";
import type { ShapesSession, ShapesState } from "./session.js";
import { DETAIL_ROW } from "./water.js";

export function DetailRow({
	session,
	state,
	line,
	brush,
}: {
	session: ShapesSession;
	state: ShapesState;
	line: WaterShape | null;
	brush: AnyBrush;
}) {
	const [every, setEvery] = useState(false);
	const others = line ? state.shapes.filter(hasDetail).length : 0;
	const all = every && others > 1;
	const usual = useMemo(() => {
		const f = line || !brush.kind ? undefined : usualWater(brush);
		return f ? Math.round(countPieces(f) / 10) * 10 : 0;
	}, [line, brush]);
	const s = (line?.s ?? brush.s) as { detail?: number };
	const count = all ? session.detailed() : line ? state.pickCount : usual;
	const { key: _, ...look } = DETAIL_ROW;
	return (
		<>
			<SettingRow
				{...look}
				limits={[0, 1]}
				value={s.detail ?? DETAIL}
				words={`${line ? "" : "About "}${count.toLocaleString("en-GB")} pieces`}
				onChange={(detail) => session.detail(detail, all)}
				onEnd={() => session.settle()}
			/>
			{others > 1 && (
				<label className="shapes-tick">
					<input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />
					<span>Detail of all {others}</span>
				</label>
			)}
		</>
	);
}
