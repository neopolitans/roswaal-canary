/** How a line is held up, set: what it hangs by, what is seated on what it hangs from, and the cord. */

import { hexOfRgb, rgbOfHexText } from "../../../../app/colourMath.js";
import { PickColour } from "../../../../app/PickColour.jsx";
import type { Hang, PathStyle } from "../../../../core/flow/recipe.js";
import { Choice } from "./BrushStudio.jsx";
import { SettingRow } from "./SettingRow.jsx";
import { HANG_ROWS, HANGS, HUNG_ROWS, hungBy, hungHow, MOUNTS } from "./studio.js";

export function HangStudio({
	s,
	drawn,
	change,
	onEnd,
}: {
	/** The style of the whole, not of one of the lines laid along it. */
	s: PathStyle;
	/** How far it was drawn hanging, of how far apart what holds it is: it hangs no less. */
	drawn: number;
	/** Another style, as a hand moves; and once it has let go. */
	change: (to: (s: PathStyle) => PathStyle) => void;
	onEnd: () => void;
}) {
	const { hang } = s;
	const show = (to: Partial<Hang>) =>
		change((was) => (was.hang ? { ...was, hang: { ...was.hang, ...to } } : was));
	const put = (to: Partial<Hang>) => {
		show(to);
		onEnd();
	};
	const colour = (label: string, key: "c" | "m", now: string) => (
		<div className="shapes-number">
			<span className="shapes-name">{label}</span>
			<PickColour
				label={label}
				value={rgbOfHexText(now) ?? [0, 0, 0]}
				onShow={(rgb) => show({ [key]: hexOfRgb(rgb) })}
				onPick={(rgb) => put({ [key]: hexOfRgb(rgb) })}
				onCancel={() => show({ [key]: now })}
			/>
		</div>
	);
	const rows = [...(hang ? HUNG_ROWS : []), ...HANG_ROWS].filter((row) => !row.idle?.(s));
	return (
		<>
			<Choice
				label="Held up by"
				all={HANGS.filter(([by]) => by !== "each" || s.tips)}
				now={hungHow(s)}
				onPick={(by) => {
					change((was) => hungBy(was, by));
					onEnd();
				}}
			/>
			{hang && (
				<Choice
					label="What it hangs on"
					all={MOUNTS}
					now={hang.mount}
					onPick={(mount) => put({ mount })}
				/>
			)}
			{rows.map(({ read, put: into, idle: _, curve: __, ...row }) => (
				<SettingRow
					key={row.label}
					{...row}
					value={row.label === "Sag" ? Math.max(drawn, read(s)) : read(s)}
					onChange={(v) => change((was) => into(was, v))}
					onEnd={onEnd}
				/>
			))}
			{hang && (
				<>
					<label className="shapes-tick">
						<input
							type="checkbox"
							checked={!!hang.posts}
							onChange={(e) => put({ posts: e.target.checked || undefined })}
						/>
						<span>On posts, where there is nothing near</span>
					</label>
					{colour("Cord colour", "c", hang.c)}
					{colour("Mount colour", "m", hang.m)}
				</>
			)}
		</>
	);
}
