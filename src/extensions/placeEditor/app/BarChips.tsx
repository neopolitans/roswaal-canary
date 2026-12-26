/** What the bar's row has of every mode: a chip that opens something over it, and what shuts that. */

import { type ReactNode, useEffect, useRef, useState } from "react";
import { cx } from "../../../app/cx.js";
import { Icon } from "../../../app/icons.jsx";
import type { ViewportState } from "./viewport/controller.js";

export type Corner = { x: number; y: number };

/** The page's point over a button's top left, where what it opens stands. */
export const over = (el: Element): Corner => {
	const box = el.getBoundingClientRect();
	return { x: box.left, y: box.top };
};

/** The options of the tool that is out behind one chip, which says its snap. */
export function SnapChip({
	state,
	onOpen,
	children,
}: {
	state: Pick<ViewportState, "tool" | "snap">;
	onOpen?: (open: boolean) => void;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const wrap = useRef<HTMLSpanElement>(null);
	useAway(open, wrap, () => setOpen(false));
	useTold(open, onOpen);
	return (
		<span className="vp-options" ref={wrap}>
			<button
				type="button"
				className={cx("vp-chip", open && "on")}
				title="Snapping, and the tool's options"
				aria-expanded={open}
				onClick={() => setOpen((was) => !was)}
			>
				<Icon name="vpSnap" size={18} />
				<span>{snapSaid(state.tool === "rotate", state.snap)}</span>
				<Icon name="chevron" size={12} />
			</button>
			{open && <div className="vp-options-pop">{children}</div>}
		</span>
	);
}

/** The snap chip's words: the step the tool out keeps to, or that it is free. */
function snapSaid(
	turning: boolean,
	snap: { move: number; moveOn: boolean; rotate: number; rotateOn: boolean },
): string {
	if (turning) return snap.rotateOn ? `Snap ${snap.rotate}°` : "Snap off";
	return snap.moveOn ? `Snap ${snap.move}` : "Snap off";
}

/** Closes what is open at a press outside `wrap`. */
export function useAway(open: boolean, wrap: React.RefObject<Element | null>, close: () => void) {
	const latest = useRef(close);
	latest.current = close;
	useEffect(() => {
		if (!open) return;
		const away = (e: PointerEvent) => {
			if (!wrap.current?.contains(e.target as Element)) latest.current();
		};
		addEventListener("pointerdown", away);
		return () => removeEventListener("pointerdown", away);
	}, [open, wrap]);
}

/** Tells `heard` when what is open opens and shuts, and that it is shut as it goes. */
export function useTold(open: boolean, heard?: (open: boolean) => void) {
	const latest = useRef(heard);
	latest.current = heard;
	useEffect(() => {
		if (!open) return;
		latest.current?.(true);
		return () => latest.current?.(false);
	}, [open]);
}
