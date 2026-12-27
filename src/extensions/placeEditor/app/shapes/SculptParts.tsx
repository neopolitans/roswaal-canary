/** What Sculpt's bars and panels are made of: its modes, the brush in hand and its colours, and what is asked. */

import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { ColourPicker } from "../../../../app/ColourPicker.jsx";
import { GradientEditor } from "../../../../app/GradientEditor.jsx";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { type AnyBrush, NEW_BRUSH } from "../../../../core/flow/brushFile.js";
import type { Way } from "../../../../core/flow/wind.js";
import type { ColorKeypoint } from "../../../../core/rbx/dom.js";
import { sayAtHand } from "./AtHand.jsx";
import { addBrushes, brushTexts } from "./BrushLibrary.jsx";
import { BrushPicture } from "./BrushPicture.jsx";
import { isLine, onBrushesRefused } from "./brushHand.js";
import type { ShapeKey } from "./gestures.js";
import type { ArrangeMode } from "./sculpture.js";
import type { Asking, ShapesSession, ShapesState } from "./session.js";
import { colourKeys, colourStops, nameOfShape, withColours } from "./settings.js";
import { isWater } from "./water.js";

export const MODES: readonly [ArrangeMode & ShapeKey, string, IconName, string][] = [
	["pick", "Select", "vpSelect", "Pick shapes, rings and points"],
	["move", "Move", "vpMove", "Drag an arrow, or the middle"],
	["turn", "Rotate", "vpRotate", "Drag a ring"],
	["size", "Scale", "vpScale", "Drag an end for one way, the middle for all"],
	["pivot", "Pivot", "vpPivot", "What it turns and scales about"],
];
export const ROUND: readonly (readonly [Way, string, string])[] = [
	["over", "Over", "In front of it, as you drew it"],
	["behind", "Behind", "Along the back of it"],
	["once", "Round once", "Once about it, and on"],
	["twice", "Round twice", "Twice about it, and on"],
];

/** What opens under the tools, and the one a press goes on to from it. */
/** What the brush's button is called: the brush, or the kind of shape that is picked. */
export function brushName({ shapes, pick, brush }: ShapesState): string {
	const f = shapes[pick];
	return f ? nameOfShape(f) : brush.name;
}

export function BrushFace({ session, state }: { session: ShapesSession; state: ShapesState }) {
	const f = state.shapes[state.pick];
	if (f && f.type !== "path" && !isWater(f)) return <Icon name="shapesRings" size={24} />;
	const { brush } = session.brushes;
	const shown = !f
		? brush
		: isWater(f)
			? ({ ...NEW_BRUSH, kind: f.type, s: f.s } as unknown as AnyBrush)
			: { ...(isLine(brush) ? brush : NEW_BRUSH), s: f.s };
	return <BrushPicture brush={shown} width={132} height={52} />;
}

/** The colours by themselves, of what is picked or the brush. */
export function Colours({
	session,
	state,
	children,
}: {
	session: ShapesSession;
	state: ShapesState;
	/** The colours used before, between the wheel and the stops. */
	children?: ReactNode;
}) {
	const styled = session.styled();
	if (!styled) return <p>This has no colours to set.</p>;
	const keys = colourKeys(styled);
	const put = (to: readonly ColorKeypoint[]) =>
		session.restyle((was) => withColours(was, colourStops(to)));
	const whose = state.pick < 0 ? state.brush.id : state.pick;
	return (
		<div className="mode-body sculpt-colours">
			<ColourPicker
				key={`all-${whose}`}
				inline
				live
				form="compact"
				label="All of it"
				value={keys[keys.length >> 1].slice(1, 4).map((c) => c * 255)}
				onChange={([r, g, b]) =>
					put(keys.map(([t]): ColorKeypoint => [t, r / 255, g / 255, b / 255, 0]))
				}
				onCommit={() => session.settle()}
				onCancel={() => session.setOpen(null)}
			/>
			{children}
			<GradientEditor
				key={whose}
				label="Along the line"
				value={keys}
				onChange={put}
				onCommit={(to: ColorKeypoint[]) => {
					put(to);
					session.settle();
				}}
			/>
		</div>
	);
}

/** Text that is a brush file's. */
const BRUSHES_IN = /^\s*\{[\s\S]*"brushes"/;

/** Brushes come as files dropped on the page, or as text pasted anywhere but in a field. */
export function useBrushFiles(session: ShapesSession): void {
	useEffect(() => {
		onBrushesRefused(() =>
			sayAtHand({
				words: "This browser has no room to keep the brushes. Copy yours as text",
				warns: true,
				ms: 9000,
			}),
		);
		return () => onBrushesRefused(null);
	}, []);
	useEffect(() => {
		const ours = (e: DragEvent) =>
			[...(e.dataTransfer?.files ?? [])].filter(({ name }) => /\.(json|txt)$/i.test(name));
		const over = (e: DragEvent) => {
			if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
		};
		const drop = (e: DragEvent) => {
			const files = ours(e);
			if (files.length === 0) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			void brushTexts(files).then((texts) => addBrushes(session, texts));
		};
		const paste = (e: ClipboardEvent) => {
			const text = e.clipboardData?.getData("text") ?? "";
			const field = e.target instanceof Element && e.target.matches("input, textarea");
			if (field || !BRUSHES_IN.test(text)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			addBrushes(session, [text]);
		};
		addEventListener("dragover", over, true);
		addEventListener("drop", drop, true);
		addEventListener("paste", paste, true);
		return () => {
			removeEventListener("dragover", over, true);
			removeEventListener("drop", drop, true);
			removeEventListener("paste", paste, true);
		};
	}, [session]);
}

/** One made before was changed by hand since: what making it again would lose, and what else can be done. */
export function Changed({
	asking: { name, changes },
	answer,
}: {
	asking: Asking;
	answer: ShapesSession["answer"];
}) {
	const first = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => first.current?.focus(), []);
	return (
		<div
			className="shapes-ask"
			role="dialog"
			aria-label={`${name} was changed`}
			onKeyDown={(e) => {
				if (e.key !== "Escape") return;
				e.stopPropagation();
				answer(null);
			}}
		>
			<strong>{name} was changed since it was made</strong>
			<ul>
				{changes.map((change) => (
					<li key={change}>{change}</li>
				))}
			</ul>
			<p>Editing its shape makes it again without that.</p>
			<div>
				<button ref={first} type="button" className="tb" onClick={() => answer("again")}>
					Edit it anyway
				</button>
				<button type="button" className="tb" onClick={() => answer("beside")}>
					Make another beside it
				</button>
				<button type="button" className="tb" onClick={() => answer(null)}>
					Cancel
				</button>
			</div>
		</div>
	);
}
