/**
 * A ColorSequence or a NumberSequence in Properties: its row shows the
 * gradient or the curve itself, and opens the editor for it.
 *
 * The editors know nothing of a place; this is what stands between. What is
 * dragged is shown in the 3D view as it goes (`effectPreview.ts`) and
 * written once, when it is let go: one change, one step to undo. Changes
 * made one after another are each sent as they are made, and the last is
 * shown until the place has answered them all.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import type { ColorKeypoint, NumberKeypoint } from "../core/rbx/dom.js";
import type { PropertyEdit } from "../core/rbx/edit.js";
import { CurveEditor } from "./CurveEditor.jsx";
import { cx } from "./cx.js";
import { previewEffect } from "./effectPreview.js";
import { GradientEditor } from "./GradientEditor.jsx";
import { SequencePopover } from "./SequencePopover.jsx";
import type { SequenceHow } from "./sequenceEditing.jsx";
import { curveLimits, fittedRange, gradientCss, type Key, sameKeys } from "./sequenceMath.js";

/** Whether a property is edited here. */
export const isSequence = (edit: PropertyEdit | undefined): boolean =>
	edit?.kind === "gradient" || edit?.kind === "curve";

/** Whether two are the same keypoints in a file, which keeps 32 bits of each number. */
const sameStored = (a: readonly Key[], b: readonly Key[]): boolean =>
	a.length === b.length &&
	a.every((k, i) => k.every((n, j) => Math.fround(n) === Math.fround(b[i][j])));

/** The gradient or curve, small: a row's value. */
export function SequencePreview({
	kind,
	name,
	keys,
}: {
	kind: PropertyEdit["kind"];
	/** The property, for what its curve is held to. */
	name: string;
	keys: readonly Key[];
}) {
	if (kind === "gradient")
		return (
			<span
				className="seq-mini seq-mini-gradient"
				style={{ backgroundImage: gradientCss(keys as readonly ColorKeypoint[]) }}
				aria-hidden="true"
			/>
		);
	const curve = keys as readonly NumberKeypoint[];
	const [lo, hi] = fittedRange(curve, curveLimits(name));
	// Inside the box by a little, so a line along an edge is seen whole.
	const y = (v: number) => +(6 + (88 * (hi - v)) / (hi - lo)).toFixed(2);
	const x = (t: number) => +(t * 100).toFixed(2);
	const band = [
		...curve.map((k) => `${x(k[0])},${y(k[1] + k[2])}`),
		...[...curve].reverse().map((k) => `${x(k[0])},${y(k[1] - k[2])}`),
	].join(" ");
	return (
		<span className="seq-mini seq-mini-curve" aria-hidden="true">
			<svg viewBox="0 0 100 100" preserveAspectRatio="none">
				{curve.some((k) => k[2] > 0) && <polygon className="seq-band" points={band} />}
				<polyline
					className="seq-line"
					points={curve.map((k) => `${x(k[0])},${y(k[1])}`).join(" ")}
				/>
			</svg>
		</span>
	);
}

export function SequenceField({
	name,
	edit,
	text,
	ids = [],
	mixed = false,
	begin,
	commit,
}: {
	/** The property's name, as the row has it. */
	name: string;
	edit: PropertyEdit;
	/** The value in words, for screen readers: "3 keypoints". */
	text: string;
	/** The instances it is of, for the 3D view to show it on as it is dragged. */
	ids?: readonly number[];
	/** Several picked, whose values differ: the last picked's is the one opened. */
	mixed?: boolean;
	begin: () => Promise<boolean>;
	/** Writes the value. Resolves once the place has answered. */
	commit: (keys: Key[], how: SequenceHow) => Promise<void>;
}) {
	const button = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	/** The last change made, until the place has answered it and those before it. */
	const [sent, setSent] = useState<Key[] | null>(null);
	const waiting = useRef(0);
	const now = useRef({ name, ids, commit });
	now.current = { name, ids, commit };
	/** The 3D view shows something the place does not hold. */
	const previewing = useRef(false);
	const letGo = useCallback(() => {
		if (previewing.current) previewEffect(null);
		previewing.current = false;
	}, []);
	useEffect(() => letGo, [letGo]);

	const value = sent ?? (edit.value as unknown as Key[]);
	const change = (keys: readonly Key[]) => {
		// Back at the value: the place as it is, or as it is about to be.
		if (!sent && sameKeys(keys, value)) return letGo();
		previewing.current = true;
		previewEffect({ ids: now.current.ids, property: now.current.name, keys });
	};
	const write = (keys: Key[], how: SequenceHow) => {
		setSent(keys);
		previewing.current = true;
		previewEffect({ ids: now.current.ids, property: now.current.name, keys });
		waiting.current++;
		void now.current.commit(keys, how).finally(() => {
			if (--waiting.current === 0) setSent(null);
		});
	};
	// Every change answered. Written, the row has it by now and the scene is
	// on its way, so the view keeps showing it; refused, both are as they were.
	const last = useRef(sent);
	useEffect(() => {
		const asked = last.current;
		last.current = sent;
		if (asked && !sent && !sameStored(asked, edit.value as unknown as Key[])) letGo();
	}, [sent, edit.value, letGo]);

	const gradient = edit.kind === "gradient";
	return (
		<>
			<button
				ref={button}
				type="button"
				className={cx("seq-open", mixed && !sent && "seq-open-mixed")}
				title={`Edit ${name}`}
				aria-label={`Edit ${name}: ${mixed && !sent ? "values differ" : text}`}
				aria-haspopup="dialog"
				aria-expanded={open}
				onKeyDown={(e) => {
					// The editor's own Escape, pressed from the row: not the view's, which picks nothing.
					if (e.key !== "Escape" || !open) return;
					e.stopPropagation();
					setOpen(false);
				}}
				onClick={async () => {
					if (open) setOpen(false);
					else if (await begin()) setOpen(true);
				}}
			>
				{mixed && !sent ? "—" : <SequencePreview kind={edit.kind} name={name} keys={value} />}
			</button>
			{open && (
				<SequencePopover title={name} anchor={button.current} onClose={() => setOpen(false)}>
					{mixed && !sent && (
						<div className="seq-row seq-mixed">
							<span>The values differ. A change is set on all.</span>
							<button type="button" className="tb" onClick={() => write([...value], "once")}>
								Set this on all
							</button>
						</div>
					)}
					{gradient ? (
						<GradientEditor
							label={name}
							value={value as ColorKeypoint[]}
							initial={edit.initial as ColorKeypoint[] | undefined}
							onChange={change}
							onCommit={write}
						/>
					) : (
						<CurveEditor
							label={name}
							value={value as NumberKeypoint[]}
							initial={edit.initial as NumberKeypoint[] | undefined}
							limits={curveLimits(name)}
							onChange={change}
							onCommit={write}
						/>
					)}
				</SequencePopover>
			)}
		</>
	);
}
