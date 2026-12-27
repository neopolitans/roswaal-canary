/**
 * A short notice that drops from the top centre of the window: what happened,
 * where, and then it goes.
 *
 * A wire dropped on a pin that refuses it says why here, rather than the drag
 * simply ending, which reads as the editor missing the drop. A compile says
 * what it wrote. Nothing here needs an answer; a question is a dialog.
 *
 * A notice may carry more than fits, behind a click: a failed save says so
 * here and keeps the full error for whoever wants it, rather than stopping
 * every edit with a window to dismiss.
 *
 * A module-level channel rather than props, because the component that knows
 * what happened and the layer that draws the notice are several components
 * apart. One notice at a time: a newer one replaces the last.
 */

import { type ReactNode, useEffect, useRef, useState } from "react";

import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";
import { motionTime } from "./motion.js";

export interface Toast {
	/** What happened. `**name**` is drawn bold, as on the documentation pages. */
	title: string;
	/** Where, or what it means: a path, a count, a gesture. */
	detail?: string;
	icon?: IconName;
	/** `ok` for something done, `warn` for something refused. Plain otherwise. */
	tone?: "ok" | "warn";
	/** What clicking the notice does: open the details it stands in for. */
	onClick?: () => void;
}

interface Spot {
	x: number;
	y: number;
}
/**
 * Whether a click on a notice is meant for it: seen whole, and pressed where
 * it was let go of. From the moment it begins to go it takes none, as a hand
 * that writes there does not see it; and a stroke over it is no press.
 * `keyed`: a key's click, which has no place.
 */
export const isForNotice = (shown: boolean, down: Spot, up: Spot, keyed: boolean): boolean =>
	shown && (keyed || Math.hypot(up.x - down.x, up.y - down.y) <= STROKE);

type Listener = (toast: Toast | null) => void;
const listeners = new Set<Listener>();

/** How long a notice stays, in milliseconds. Long enough to read a path. */
const SHOWN_FOR = 3200;
/** One that can be clicked stays long enough to be clicked. */
const CLICKABLE_FOR = 6500;
/** It is out of the page once it has faded: theme.css. */
const FADES = 300;
/** A press that goes further than this over a notice is a stroke, and not for it. */
const STROKE = 6;

export function showToast(toast: Toast): void {
	for (const listener of listeners) listener(toast);
}

/** `**bold**` spans as `<strong>`; everything else as it is. */
function emphasised(text: string): ReactNode[] {
	return text
		.split(/\*\*(.+?)\*\*/g)
		.map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

/**
 * The layer the notices are drawn in. Placed once per window, over everything
 * else in it; it takes no clicks, so the canvas under it stays live. A notice
 * that waits for an answer is given as a child, and stays above the passing one.
 */
export function Toasts({ children }: { children?: ReactNode }) {
	const [toast, setToast] = useState<{ toast: Toast; seq: number } | null>(null);
	const [shown, setShown] = useState(false);

	useEffect(() => {
		let seq = 0;
		const listener: Listener = (next) => {
			seq += 1;
			setToast(next ? { toast: next, seq } : null);
		};
		listeners.add(listener);
		return () => void listeners.delete(listener);
	}, []);

	// Each new notice comes in from above, even one replacing another, so a
	// second "Compiled" is seen to be a second one.
	useEffect(() => {
		if (!toast) return;
		setShown(false);
		const frame = requestAnimationFrame(() => setShown(true));
		const timer = window.setTimeout(
			() => setShown(false),
			toast.toast.onClick ? CLICKABLE_FOR : SHOWN_FOR,
		);
		return () => {
			cancelAnimationFrame(frame);
			window.clearTimeout(timer);
		};
	}, [toast]);
	const seen = useRef(false);
	useEffect(() => {
		if (shown) seen.current = true;
		if (shown || !toast || !seen.current) return;
		seen.current = false;
		const gone = window.setTimeout(
			() => setToast((now) => (now === toast ? null : now)),
			motionTime(FADES),
		);
		return () => window.clearTimeout(gone);
	}, [shown, toast]);
	const pressed = useRef({ x: 0, y: 0 });

	if (!toast) return children ? <div className="toast-layer">{children}</div> : null;
	const { title, detail, icon, tone, onClick } = toast.toast;
	const open =
		onClick && shown
			? () => {
					setShown(false);
					onClick();
				}
			: undefined;
	return (
		<div className="toast-layer">
			{children}
			<div
				className={cx("toast", tone, shown && "shown", open && "toast-clickable")}
				role={open ? "button" : "status"}
				aria-live="polite"
				tabIndex={open ? 0 : undefined}
				onPointerDown={({ clientX: x, clientY: y }) => {
					pressed.current = { x, y };
				}}
				onClick={({ detail, clientX: x, clientY: y }) => {
					if (isForNotice(shown, pressed.current, { x, y }, detail === 0)) open?.();
				}}
				onKeyDown={(e) => {
					if (open && (e.key === "Enter" || e.key === " ")) open();
				}}
			>
				<span className="toast-icon">
					<Icon name={icon ?? (tone === "warn" ? "warning" : "build")} size={15} />
				</span>
				<span className="toast-text">
					<b>{emphasised(title)}</b>
					{detail && <span>{detail}</span>}
				</span>
			</div>
		</div>
	);
}
