/**
 * A card: one or more panels as tabs, under a header that is the card's handle.
 *
 * The header is the workspace's, not the panel's. It says what the card is --
 * its title, or a tab for each panel in it -- and carries the card's own
 * controls, fold and the menu. What a panel used to put in its own heading
 * (the project's name and its Files | DataModel switch, Variables' Add) it now
 * hands to the header through `PanelHead`, so a panel in a tab still has its
 * controls where a reader looks for them, and nothing is said twice.
 *
 * Script analysis is the exception: it draws its own header, a `card-head`
 * whose tabs are its two scopes with their counts, since it is the status pill
 * itself at the foot of the window. Its card has no header of its own, and
 * hands its menu down through `useCardMenu`.
 */

import {
	type CSSProperties,
	createContext,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	useContext,
	useEffect,
	useLayoutEffect,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import type { MenuSection } from "./menuModel.js";
import { type Card, PANEL_TITLES, type PanelId } from "./panels.js";

/** Panels whose own bar is their header. */
export const HEADLESS: ReadonlySet<PanelId> = new Set<PanelId>(["analysis"]);

/** Where a panel's header controls go: its card's header, or nowhere. */
const HeadSlot = createContext<HTMLElement | null>(null);

/**
 * The card's menu, for a headless panel to put in the header it draws itself.
 * `null` where the card has none: a tablet's drawer, or a picture in the docs.
 */
const CardMenu = createContext<((anchor: HTMLElement) => void) | null>(null);

/** Which panel a body belongs to, for what it adds to its card's menu. */
export const PanelOf = createContext<PanelId | null>(null);

/**
 * Where a panel's own menu entries are kept: Properties' About, Pin in a
 * window and Stop showing. Workspace puts them above the card's own when
 * the card's menu opens, and gives a tablet's drawer a menu button for them.
 */
export const PanelMenus = createContext<{
	set: (panel: PanelId, sections: MenuSection[] | null) => void;
} | null>(null);

/**
 * Adds these sections to the top of this panel's card menu, while it is
 * drawn. They are read when the menu opens, so they can change every render.
 */
export function usePanelMenu(sections: MenuSection[] | null): void {
	const registry = useContext(PanelMenus);
	const panel = useContext(PanelOf);
	useEffect(() => {
		if (registry && panel) registry.set(panel, sections);
	});
	useEffect(
		() => () => {
			if (registry && panel) registry.set(panel, null);
		},
		[registry, panel],
	);
}

export function useCardMenu(): ((anchor: HTMLElement) => void) | null {
	return useContext(CardMenu);
}

/**
 * What a panel puts in its card's header: a word beside the title, such as
 * the project's name, and its own controls. Rendered into the header, which
 * is drawn by whoever holds the panel; nothing where there is no header.
 *
 * `lead` is what runs on from the title and takes the room between it and
 * the controls: the Code panel's tabs, one per open field. Its buttons are
 * controls like any other, so pressing one neither drags the card nor folds
 * it, and the strip's empty end is still the card's handle.
 */
export function PanelHead({
	sub,
	lead,
	heading,
	children,
}: {
	sub?: string;
	lead?: ReactNode;
	/**
	 * The 1.2.0 layout's heading: what the panel shows, in place of the card's
	 * title and `sub`. See `Heading` in PanelParts.
	 */
	heading?: ReactNode;
	children?: ReactNode;
}) {
	const slot = useContext(HeadSlot);
	const headed = Boolean(heading);
	// The header hides its title while a heading stands in for it. A count, as
	// every tab's panel portals into the same header; a class, not `:has()`,
	// which Chrome 103 (a Chromebook past its updates) does not read.
	useLayoutEffect(() => {
		const head = slot?.parentElement;
		if (!head || !headed) return;
		const count = (n: number) => {
			head.dataset.headings = String(n);
			head.classList.toggle("headed", n > 0);
		};
		count(Number(head.dataset.headings ?? 0) + 1);
		return () => count(Number(head.dataset.headings ?? 1) - 1);
	}, [slot, headed]);
	if (!slot) return null;
	return createPortal(
		<>
			{heading && <span className="card-heading">{heading}</span>}
			{sub && !heading && (
				<span className="card-sub" title={sub}>
					{sub}
				</span>
			)}
			{lead && <span className="card-lead">{lead}</span>}
			{children && <span className="card-tools">{children}</span>}
		</>,
		slot,
	);
}

/**
 * A panel's body, wired to its slot in a header. For the places that draw a
 * header of their own around one panel -- a phone's drawer.
 */
export function PanelBody({ slot, children }: { slot: HTMLElement | null; children: ReactNode }) {
	return <HeadSlot.Provider value={slot}>{children}</HeadSlot.Provider>;
}

/** Whether `target` is in this card's own header, rather than its body. */
function inHead(target: Element, card: Element): boolean {
	return target.closest(".card-head")?.closest(".card") === card;
}

/** Whether a press on a header is on something of the panel's, not the card's handle. */
export function onControl(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		target.closest(
			"button:not(.card-tab), input, select, textarea, a, label, .segmented, [data-drag]",
		) !== null
	);
}

export interface CardViewProps {
	card: Card;
	contents: Partial<Record<PanelId, ReactNode>>;
	/** The card last used, marked by its header. */
	focus: boolean;
	/** A press on the header, or on one tab (`alone`), which may become a drag. */
	onGrab?: (panel: PanelId, alone: boolean, event: ReactPointerEvent<HTMLElement>) => void;
	onShow: (panel: PanelId) => void;
	onFold: (folded: boolean) => void;
	/** Opens the card's menu by this button. Absent, there is no menu. */
	onMenu?: (panel: PanelId, anchor: HTMLElement) => void;
	className?: string;
	style?: CSSProperties;
	/** Drawn last, inside the card: a window's resize handles. */
	children?: ReactNode;
}

export function CardView({
	card,
	contents,
	focus,
	onGrab,
	onShow,
	onFold,
	onMenu,
	className,
	style,
	children,
}: CardViewProps) {
	// One slot per tab, kept in state so a panel's `PanelHead` renders once its
	// slot exists. The tabs not showing keep theirs, hidden, so switching tabs
	// does not remount anything.
	const [slots, setSlots] = useState<Partial<Record<PanelId, HTMLElement>>>({});
	const keep = (id: PanelId) => (element: HTMLElement | null) => {
		if (element && slots[id] !== element) setSlots((was) => ({ ...was, [id]: element }));
	};
	const headless = HEADLESS.has(card.head) && card.tabs.length === 1;
	const many = card.tabs.length > 1;

	return (
		<section
			className={cx(
				"card",
				`card-${card.head}`,
				headless && "headless",
				card.folded && "folded",
				focus && "focus",
				className,
			)}
			data-card={card.head}
			data-active={card.active}
			style={style}
			// The header's handle is taken here rather than on the header: what
			// a panel puts in its header (the Code panel's tab strip) is a portal
			// from the panel, and a portal's events go up through the panel to
			// this card, never through the header it is drawn in. A headless
			// card's handle is its own bar.
			onPointerDown={(e) => {
				if (!onGrab || !(e.target instanceof Element) || onControl(e.target)) return;
				if (headless) {
					if (e.target.closest(".bar")) onGrab(card.head, false, e);
					return;
				}
				if (!inHead(e.target, e.currentTarget)) return;
				const tab = e.target.closest<HTMLElement>(".card-tab");
				onGrab(tab ? (tab.dataset.panel as PanelId) : card.active, tab !== null && many, e);
			}}
			onDoubleClick={(e) => {
				if (headless || !(e.target instanceof Element)) return;
				if (!inHead(e.target, e.currentTarget) || onControl(e.target)) return;
				if (!e.target.closest(".card-tab")) onFold(!card.folded);
			}}
		>
			{!headless && (
				<header
					className="card-head"
					title={onGrab ? "Drag to move. Double-click to fold." : undefined}
				>
					{many ? (
						<span className="card-tabs" role="tablist">
							{card.tabs.map((id) => (
								<button
									key={id}
									type="button"
									role="tab"
									aria-selected={id === card.active}
									className={cx("card-tab", id === card.active && "on")}
									data-panel={id}
									onClick={() => onShow(id)}
								>
									{PANEL_TITLES[id]}
								</button>
							))}
						</span>
					) : (
						<span className="card-title">{PANEL_TITLES[card.active]}</span>
					)}
					{card.tabs.map((id) => (
						<span key={id} className="card-slot" hidden={id !== card.active} ref={keep(id)} />
					))}
					<button
						type="button"
						className="tb icon-only card-fold"
						title={card.folded ? "Unfold" : "Fold"}
						aria-expanded={!card.folded}
						onClick={() => onFold(!card.folded)}
					>
						<Icon name="chevron" size={14} rotate={card.folded ? -90 : 0} />
					</button>
					{onMenu && (
						<button
							type="button"
							className="tb icon-only card-more"
							title="Move, separate or close"
							onClick={(e) => onMenu(card.active, e.currentTarget)}
						>
							<Icon name="more" size={15} />
						</button>
					)}
				</header>
			)}
			{card.tabs.map((id) => (
				<div
					key={id}
					className={cx("panel", `panel-${id}`, "card-body")}
					hidden={id !== card.active || (card.folded && !headless)}
				>
					<HeadSlot.Provider value={slots[id] ?? null}>
						<CardMenu.Provider
							value={headless && onMenu ? (anchor) => onMenu(card.active, anchor) : null}
						>
							<PanelOf.Provider value={id}>{contents[id]}</PanelOf.Provider>
						</CardMenu.Provider>
					</HeadSlot.Provider>
				</div>
			))}
			{children}
		</section>
	);
}
