/**
 * The window a gradient or a curve is edited in: over the panel its row is
 * in, under the row, so what it changes stays in sight beside it; or a sheet
 * from the bottom on a phone.
 *
 * Not a dialog, and not called one: the 3D view is turned and the app's Undo
 * pressed while it is open, where a dialog holds the app's keys back. It
 * closes by its button, by Escape, and with the row it came from. It is
 * moved by its heading.
 */

import {
	type CSSProperties,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { withKey } from "./actions/keys.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { keyboardInset } from "./keyboardSettle.js";
import { LAYER } from "./layers.js";
import { useMedia } from "./Popout.jsx";
import { undoKey } from "./placeHistory.js";
import { clamp } from "./sequenceMath.js";

/** A window with no room for a card beside a row: a phone, either way up. */
const SMALL = "(max-width: 699px), (max-height: 479px)";
const MARGIN = 8;

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

interface Size {
	width: number;
	height: number;
}

/** The panel a row is in, down to the row: what the card goes over. */
function panelRow(anchor: HTMLElement): Box {
	const own = anchor.getBoundingClientRect();
	const panel = anchor.closest(".card, .drawer, .place-properties")?.getBoundingClientRect() ?? own;
	return { left: panel.left, right: panel.right, top: own.top, bottom: own.bottom };
}

/**
 * Under the row and over the panel, lined up with the panel's outer edge: a
 * card wider than the panel reaches over the middle of the window no more
 * than it has to. With no room under the row, as low as the window lets it.
 */
export function placeOver(row: Box, card: Size, view: Size): { left: number; top: number } {
	const onRight = row.left + row.right > view.width;
	const most = (room: number, size: number) => Math.max(MARGIN, room - size - MARGIN);
	return {
		left: clamp(onRight ? row.right - card.width : row.left, MARGIN, most(view.width, card.width)),
		top: clamp(row.bottom + 6, MARGIN, most(view.height, card.height)),
	};
}

/** How much of the window's foot the on-screen keyboard covers. */
function useKeyboardInset(): number {
	const [inset, setInset] = useState(0);
	useEffect(() => {
		const seen = window.visualViewport;
		if (!seen) return;
		const look = () => setInset(keyboardInset(seen, window.innerHeight));
		seen.addEventListener("resize", look);
		seen.addEventListener("scroll", look);
		return () => {
			seen.removeEventListener("resize", look);
			seen.removeEventListener("scroll", look);
		};
	}, []);
	return inset;
}

export function SequencePopover({
	title,
	anchor,
	onClose,
	children,
}: {
	title: string;
	/** What opened it, to stand beside, and which takes the focus back. */
	anchor: HTMLElement | null;
	onClose: () => void;
	children: ReactNode;
}) {
	const sheet = useMedia(SMALL);
	const inset = useKeyboardInset();
	const card = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	/** Where the heading is held: from the card's corner. */
	const hold = useRef<{ id: number; x: number; y: number } | null>(null);

	useLayoutEffect(() => {
		const box = card.current;
		if (sheet || !box) return;
		const view = () => ({ width: window.innerWidth, height: window.innerHeight });
		const size = { width: box.offsetWidth, height: box.offsetHeight };
		setAt(
			anchor
				? placeOver(panelRow(anchor), size, view())
				: {
						left: (window.innerWidth - size.width) / 2,
						top: (window.innerHeight - size.height) / 2,
					},
		);
		const keepIn = () =>
			setAt((was) => {
				if (!was) return was;
				const { width, height } = view();
				return {
					left: clamp(was.left, MARGIN, Math.max(MARGIN, width - box.offsetWidth - MARGIN)),
					top: clamp(was.top, MARGIN, Math.max(MARGIN, height - box.offsetHeight - MARGIN)),
				};
			});
		window.addEventListener("resize", keepIn);
		return () => window.removeEventListener("resize", keepIn);
	}, [anchor, sheet]);

	// Opens with a keypoint in hand rather than a field, so a touch screen
	// does not raise its keyboard; closes with the focus back on the row.
	useEffect(() => {
		card.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true });
		return () => {
			if (anchor?.isConnected && card.current?.contains(document.activeElement))
				anchor.focus({ preventScroll: true });
		};
	}, [anchor]);

	const drag = {
		onPointerDown: (e: PointerEvent<HTMLElement>) => {
			if (sheet || !at || e.button !== 0 || (e.target as Element).closest("button")) return;
			hold.current = { id: e.pointerId, x: e.clientX - at.left, y: e.clientY - at.top };
			e.currentTarget.setPointerCapture?.(e.pointerId);
		},
		onPointerMove: (e: PointerEvent<HTMLElement>) => {
			const h = hold.current;
			const box = card.current;
			if (h?.id !== e.pointerId || !box) return;
			setAt({
				left: clamp(e.clientX - h.x, MARGIN, window.innerWidth - box.offsetWidth - MARGIN),
				top: clamp(e.clientY - h.y, MARGIN, window.innerHeight - box.offsetHeight - MARGIN),
			});
		},
		onPointerUp: () => {
			hold.current = null;
		},
		onPointerCancel: () => {
			hold.current = null;
		},
	};
	const place: CSSProperties = sheet
		? { bottom: inset }
		: at
			? { left: at.left, top: at.top }
			: // Unseen until it is measured, and still able to take the focus.
				{ left: 0, top: 0, opacity: 0 };
	// A portal's events still reach the row that opened it in React's tree:
	// they stop here, so a press in the card is not one on the row.
	const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
	return createPortal(
		<div
			ref={card}
			className={cx("seq-card", sheet && "seq-sheet")}
			style={{ ...place, zIndex: LAYER.menu }}
			role="group"
			aria-label={title}
			onPointerDown={stop}
			onClick={stop}
			onDoubleClick={stop}
			onContextMenu={stop}
			onKeyDown={(e) => {
				if (e.key === "Escape") {
					e.preventDefault();
					e.stopPropagation();
					onClose();
				} else if (!undoKey(e))
					// The keys are the editor's, not the camera's or the tree's: Delete
					// deletes a stop, not the instance. Undo and Redo go on to the app.
					e.stopPropagation();
			}}
			onKeyUp={stop}
		>
			<div className="seq-head" {...drag}>
				<strong className="seq-title">{title}</strong>
				<button
					type="button"
					className="tb icon-only"
					title={withKey("Close", "Esc")}
					aria-label="Close"
					onClick={onClose}
				>
					<Icon name="close" size={14} />
				</button>
			</div>
			{children}
		</div>,
		document.body,
	);
}
