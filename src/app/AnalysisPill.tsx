/**
 * Script analysis' button in the top row: its state at a glance, and the way
 * to the card.
 *
 * The button takes the state's colour -- amber with a warning, red with an
 * error -- and its glyph says which, so the state reads without the colour.
 * The badge keeps the count, as the card's This Script tab does.
 *
 * On a touch screen the card is not on the graph at all: it opens under this
 * button when asked, and goes away on a tap anywhere else or a pan. It never
 * opens by itself, so it never covers the graph unasked. On a computer the
 * card stays wherever the layout put it, and this closes it and brings it
 * back there, as a status bar's counts open a Problems panel.
 */

import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import type { Counts } from "./analysis.js";
import { cx } from "./cx.js";
import { ToolGroup } from "./FloatingTools.jsx";
import { Icon } from "./icons.jsx";
import { usePhone } from "./Popout.jsx";
import { useWorkspaceControls } from "./Workspace.jsx";

/** The card's width under the button, as the stylesheet's `.analysis-popover` has it. */
const POPOVER_WIDTH = 460;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Script analysis: 1 error, 2 warnings", or "no problems". */
export function analysisTitle({ errors, warnings }: Counts): string {
	const said =
		errors + warnings === 0
			? "no problems"
			: [errors && plural(errors, "error"), warnings && plural(warnings, "warning")]
					.filter(Boolean)
					.join(", ");
	return `Script analysis: ${said}`;
}

/** The state the button is coloured by: the worst there is. */
export const analysisKind = (counts: Counts): "error" | "warning" | "clean" =>
	counts.errors ? "error" : counts.warnings ? "warning" : "clean";

export function AnalysisPill(props: {
	/** The open document's count: This Script's, or This Map's. */
	counts: Counts;
	/** Unfolds the card's list: on a computer, as the button brings it back. */
	onOpen: (open: boolean) => void;
	/**
	 * The card, for a touch screen, where it opens under the button. `close`
	 * puts it away: its × and a picked problem call it.
	 */
	card?: (close: () => void) => ReactNode;
	/**
	 * A Luau tab, where Script analysis sits under the code: the button shows
	 * and hides it there, on any screen, in place of the card's own ways.
	 */
	under?: { shown: boolean; onToggle: () => void };
}) {
	const cards = useWorkspaceControls();
	const phone = usePhone();
	const kind = analysisKind(props.counts);
	const total = props.counts.errors + props.counts.warnings;
	const button = useRef<HTMLButtonElement>(null);
	const [shown, setShown] = useState(false);
	const close = useCallback(() => setShown(false), []);
	const under = props.under;
	const popover = !under && cards.compact;
	// On a computer the button is lit while the card is on screen, folded or not.
	const onScreen = !popover && cards.cardShown("analysis");
	const pressed = under ? under.shown : popover ? shown : onScreen;

	// A touch screen's card is put away when the window stops being one.
	useEffect(() => {
		if (!popover) setShown(false);
	}, [popover]);

	const toggle = () => {
		if (under) {
			under.onToggle();
			return;
		}
		if (popover) {
			setShown((was) => !was);
			return;
		}
		// Closed outright, and back where it was -- docked or a window, at its
		// size -- with its list out.
		if (onScreen) {
			cards.closeCard("analysis");
			return;
		}
		cards.toggleCard("analysis");
		props.onOpen(true);
	};

	return (
		<ToolGroup className={cx("analysis-group", kind, pressed && "open")}>
			<button
				ref={button}
				type="button"
				className={cx(
					"tb with-icon analysis-pill tb-collapsible",
					pressed && kind === "clean" && "on",
				)}
				title={analysisTitle(props.counts)}
				aria-label={analysisTitle(props.counts)}
				aria-expanded={pressed}
				onClick={toggle}
			>
				<Icon
					name={kind === "error" ? "errorCircle" : kind === "warning" ? "warning" : "checkCircle"}
					size={15}
					className="analysis-glyph"
				/>
				{!phone && <span className="tb-label">Analysis</span>}
				<span className={cx("analysis-badge", kind)} aria-hidden="true">
					{total === 0 ? "✓" : total}
				</span>
			</button>
			{popover && shown && props.card && (
				<AnalysisPopover anchor={button} onClose={close}>
					{props.card(close)}
				</AnalysisPopover>
			)}
		</ToolGroup>
	);
}

/**
 * The card under the button. Drawn into the workspace rather than the row:
 * the row's glass would be the box a fixed card is placed in, and the
 * workspace's touch sizes would not reach it.
 */
function AnalysisPopover({
	anchor,
	onClose,
	children,
}: {
	anchor: RefObject<HTMLButtonElement | null>;
	onClose: () => void;
	children: ReactNode;
}) {
	const card = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ top: number; left: number } | null>(null);
	const host = anchor.current?.closest<HTMLElement>(".workspace") ?? null;

	useLayoutEffect(() => {
		const place = () => {
			const group = anchor.current?.closest<HTMLElement>(".tool-group");
			if (!group) return;
			const box = group.getBoundingClientRect();
			// Its right edge under the button's, kept on screen: on a phone the
			// button is near the middle, and the card is the screen's width.
			const width = Math.min(POPOVER_WIDTH, window.innerWidth - 12);
			const left = Math.min(Math.max(6, box.right - width), window.innerWidth - width - 6);
			setAt({ top: box.bottom + 8, left });
		};
		place();
		window.addEventListener("resize", place);
		return () => window.removeEventListener("resize", place);
	}, [anchor]);

	// A press anywhere else -- a tap away, or the start of a pan -- puts it
	// away. The button's own press is the button's: it toggles.
	useEffect(() => {
		const away = (e: PointerEvent) => {
			const target = e.target as Node | null;
			if (!target) return;
			if (card.current?.contains(target) || anchor.current?.contains(target)) return;
			onClose();
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		document.addEventListener("pointerdown", away, true);
		document.addEventListener("keydown", key);
		return () => {
			document.removeEventListener("pointerdown", away, true);
			document.removeEventListener("keydown", key);
		};
	}, [anchor, onClose]);

	if (!host || !at) return null;
	return createPortal(
		<div
			ref={card}
			className="analysis-popover"
			role="dialog"
			aria-label="Script analysis"
			style={{ top: at.top, left: at.left }}
		>
			{children}
		</div>,
		host,
	);
}
