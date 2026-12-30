/** The drafting tools beside each other, while one of them lies in the place. */

import type { Action } from "../../../../app/actions/action.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import type { DraftKind } from "../../../../core/sketches/drafting.js";
import type { SketchSession, SketchState } from "./session.js";

export const DRAFTS: readonly (readonly [DraftKind, Action, string])[] = [
	["arm", SKETCH.arm, "Slide it by its rulers. Turn it by its round head"],
	["ruler", SKETCH.ruler, "Slide it by its middle. Turn it by its round end"],
	["square", SKETCH.angle, "Press again for the other one"],
	["protractor", SKETCH.protractor, "Pull its hand to an angle, and draw along it"],
	["compass", SKETCH.compass, "Open it by its top. Pull the pencil round"],
];

export function DraftTray({ session, state }: { session: SketchSession; state: SketchState }) {
	const { draft } = state;
	if (!draft) return null;
	return (
		<div className="draft-tray" role="toolbar" aria-label="Drafting tools">
			{DRAFTS.map(([kind, { name, icon }, title]) => (
				<button
					key={kind}
					type="button"
					className={cx(draft.kind === kind && "on")}
					aria-pressed={draft.kind === kind}
					aria-label={name}
					title={`${name}. ${title}`}
					// One is always out here: Put Away is what takes it.
					onClick={() => (draft.kind !== kind || kind === "square") && session.draftWith(kind)}
				>
					<Icon name={icon} size={22} />
				</button>
			))}
			<span className="draft-line" />
			<button
				type="button"
				className={cx("draft-word", draft.snap && "on")}
				aria-pressed={draft.snap}
				title="By halves, and by 15 degrees"
				onClick={() => session.draftSnap()}
			>
				Snap
			</button>
			<button
				type="button"
				className="draft-word"
				title="On what you look at now"
				onClick={() => session.draftHere()}
			>
				Lay Here
			</button>
			<button type="button" className="draft-word" onClick={() => session.draftAway()}>
				Put Away
			</button>
		</div>
	);
}
