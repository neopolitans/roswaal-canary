/**
 * The menu: every context menu and dropdown in the editor.
 *
 * A menu is a list of sections (`menuModel.ts`) handed to `<Menu>`, and the
 * menu does the rest the same way for all of them:
 *
 * - **It is drawn at the body, through a portal.** A `position: fixed` menu
 *   drawn inside a card is placed against the card, because a backdrop filter
 *   makes the card the box its fixed children are laid out in -- and it is
 *   clipped by the card's edges. Every card is glass, so every menu goes to
 *   the body.
 * - **It stays on screen** (`menuPlace.ts`), at the pointer or hanging from
 *   its button.
 * - **A press anywhere else, or Escape, closes it** (`dismiss.ts`), and focus
 *   goes back to where it was.
 * - **The keyboard works**: Up and Down move and wrap, Home and End jump,
 *   Enter or Space chooses, Tab leaves. Entries that cannot be chosen are
 *   passed over.
 * - **An entry may hold a submenu**, which opens beside its row: with a mouse
 *   as the pointer rests on it, by a click or a tap, or by Right or Enter.
 *   Left and Escape shut it alone. In a sheet, or with room on neither side,
 *   it takes the menu's place, under a row that goes back.
 * - **One look**, with a divider between sections that both have entries.
 *
 * `MenuSurface` is the first three on their own, for the node palette, whose
 * search and categories are its own. Not for settings that stay open while
 * they are changed -- that is `Popout` -- nor for a picker with a search box,
 * which is a dialog.
 */

import {
	Fragment,
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { cx } from "./cx.js";
import { useDismiss } from "./dismiss.js";
import { Icon } from "./icons.jsx";
import {
	isMenuKey,
	type MenuEntry,
	type MenuSection,
	nextEntry,
	type ShownSection,
	shownSections,
	submenuKey,
} from "./menuModel.js";
import {
	type ButtonAnchor,
	besideRow,
	type MenuAnchor,
	menuLayer,
	type Point,
	usePlacement,
} from "./menuPlace.js";

/** The edge a menu's sheet comes from: the foot, the left side, or the right. */
export type MenuSheet = "bottom" | "side" | "end";

interface MenuSurfaceProps {
	at: MenuAnchor;
	/** What a screen reader announces: the file, the pin, the card. */
	label: string;
	className?: string;
	/** Escape closes it. Off where a field inside keeps Escape for itself. */
	escape?: boolean;
	/** What Escape does instead: a submenu open is shut first. */
	onEscape?: () => void;
	/** A submenu drawn beside it: a press there is not a press elsewhere. */
	beside?: RefObject<Element | null>;
	/**
	 * Drawn as a sheet on the screen's edge rather than at `at`, over a scrim
	 * that takes the press closing it, so nothing under it is pressed as well.
	 */
	sheet?: MenuSheet;
	onClose: () => void;
	onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
	children: ReactNode;
}

/** A menu's box: portal, placement and dismissal, with whatever is put in it. */
export function MenuSurface({
	at,
	label,
	className,
	escape = true,
	onEscape,
	beside,
	sheet,
	onClose,
	onKeyDown,
	children,
}: MenuSurfaceProps) {
	const root = useRef<HTMLDivElement>(null);
	// A press on the button that opened it is the button's to handle -- it
	// closes the menu by toggling -- rather than a press elsewhere, which
	// would close it first and let the button open it again.
	const opener = "element" in at ? at.element : null;
	const scrim = useRef<HTMLDivElement>(null);
	const hung = useMemo(() => ({ current: opener }), [opener]);
	const also = sheet ? scrim : hung;
	useDismiss(root, onClose, { escape, onEscape, also, beside });
	const place = usePlacement(root, at);
	const zIndex = useMemo(() => menuLayer(opener), [opener]);

	// Where focus was before the menu: read on the first render, ahead of
	// anything inside taking it -- the palette's search box is `autoFocus`.
	const [before] = useState(() => document.activeElement);
	// Focus comes in so the keyboard reaches the menu, unless something in it
	// took focus first, and goes back where it was when the menu goes --
	// unless something else has taken it since.
	useEffect(() => {
		if (!root.current?.contains(document.activeElement))
			root.current?.focus({ preventScroll: true });
		return () => {
			const now = document.activeElement;
			if (before instanceof HTMLElement && (now === null || now === document.body)) {
				before.focus({ preventScroll: true });
			}
		};
	}, [before]);

	return createPortal(
		<>
			{sheet && <div ref={scrim} className="menu-scrim" style={{ zIndex }} onClick={onClose} />}
			<div
				ref={root}
				className={cx("menu", className, sheet && `menu-sheet menu-sheet--${sheet}`)}
				role="menu"
				aria-label={label}
				tabIndex={-1}
				style={sheet ? { zIndex } : { left: place.x, top: place.y, zIndex }}
				onKeyDown={onKeyDown}
			>
				{children}
			</div>
		</>,
		document.body,
	);
}

interface MenuProps {
	at: MenuAnchor;
	label: string;
	sections: MenuSection[];
	/** Above the entries: the pin a pin menu is about, the file being dropped. */
	head?: ReactNode;
	/** Below them: a note on what is missing and why. */
	foot?: ReactNode;
	/** Said instead of nothing when no section has an entry. */
	empty?: ReactNode;
	/** Sizing, where a menu needs its own. */
	className?: string;
	/** Focus the first entry on opening: the menu was opened from the keyboard. */
	focusFirst?: boolean;
	/** A sheet on the screen's edge, on a small touch screen. */
	sheet?: MenuSheet;
	onClose: () => void;
}

/** How long the pointer rests on an entry before its submenu opens, in milliseconds. */
const OPENS_AFTER = 120;
/** And how long off it before that shuts: the way to the submenu crosses other entries. */
const SHUTS_AFTER = 300;

/** What opened a submenu: the pointer resting on its entry, a click or a tap, or a key. */
type OpenedBy = "hover" | "press" | "key";

/** The submenu that is open. */
interface OpenSubmenu {
	/** Its entry, by `keyOf`. */
	key: string;
	by: OpenedBy;
	/** Its entry's row, which it opens beside. */
	row: HTMLElement;
	/** In the menu's own place, not beside it. */
	inPlace: boolean;
}

const keyOf = (entry: MenuEntry): string => entry.key ?? entry.label;

export function Menu({
	at,
	label,
	sections,
	head,
	foot,
	empty,
	className,
	focusFirst = false,
	sheet,
	onClose,
}: MenuProps) {
	const shown = shownSections(sections);
	// An icon column only when something in the menu has an icon, and then for
	// every entry, so the words line up whichever entries have one.
	const gutter = shown.some((s) => s.entries.some((e) => e.icon || e.swatch || e.glyph));
	const body = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (focusFirst) focusFirstIn(body.current);
	}, [focusFirst]);

	const [opened, setOpened] = useState<OpenSubmenu | null>(null);
	const submenu = useRef<HTMLDivElement>(null);
	const holder = opened && shown.flatMap((s) => s.entries).find((e) => keyOf(e) === opened.key);
	const inside = holder?.submenu && !holder.disabled ? shownSections(holder.submenu) : null;
	const inPlace = inside !== null && opened?.inPlace === true;
	/** A submenu found no room beside: the pointer resting on its entry opens none. */
	const noRoom = useRef(false);
	/** How far the menu was scrolled when a submenu took its place. */
	const scrolled = useRef(0);

	/** The submenu just shut that had the menu's place. */
	const shutFrom = useRef<OpenSubmenu | null>(null);

	// The submenu the resting pointer is about to open, or null to shut the one open.
	const waiting = useRef<{ key: string | null; timer: ReturnType<typeof setTimeout> } | null>(null);
	const stay = () => {
		clearTimeout(waiting.current?.timer);
		waiting.current = null;
	};
	useEffect(() => () => clearTimeout(waiting.current?.timer), []);

	const open = (entry: MenuEntry, by: OpenedBy, row: HTMLElement) => {
		stay();
		scrolled.current = body.current?.scrollTop ?? 0;
		setOpened({ key: keyOf(entry), by, row, inPlace: sheet !== undefined });
	};
	/** The mouse over an entry: its submenu opens, and another's shuts, once it rests. */
	const over = (entry: MenuEntry, row: HTMLElement) => {
		if (inPlace) return;
		const key = entry.submenu && !entry.disabled ? keyOf(entry) : null;
		if (key === (opened?.key ?? null)) return stay();
		if (waiting.current && waiting.current.key === key) return;
		stay();
		if (key !== null && (noRoom.current || sheet)) return;
		const timer = setTimeout(
			() => {
				stay();
				if (key === null) setOpened(null);
				else open(entry, "hover", row);
			},
			opened ? SHUTS_AFTER : OPENS_AFTER,
		);
		waiting.current = { key, timer };
	};
	const shut = () => {
		stay();
		// The row is drawn again, not the one that opened it, once the menu has its place back.
		if (inPlace) shutFrom.current = opened;
		else opened?.row.focus({ preventScroll: true });
		setOpened(null);
	};

	// A submenu in the menu's place: focus goes into it, and back to its row after.
	const by = opened?.by;
	useLayoutEffect(() => {
		const from = shutFrom.current;
		shutFrom.current = null;
		if (!inPlace && !from) return;
		const list = body.current;
		if (list) list.scrollTop = inPlace ? 0 : scrolled.current;
		if (inPlace ? by === "key" : from?.by === "key") {
			// The first entry, under the row that goes back; or the row it was opened from.
			if (inPlace) focusFirstIn(list, 1);
			else
				entriesIn(list)
					.find((row) => row.dataset.submenu === from?.key)
					?.focus({ preventScroll: true });
		} else list?.closest<HTMLElement>(".menu")?.focus({ preventScroll: true });
	}, [inPlace, by]);

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, list: HTMLElement | null) => {
		if (e.key === "Tab") {
			onClose();
			return;
		}
		const entries = entriesIn(list);
		const from = entries.indexOf(document.activeElement as HTMLElement);
		const named = entries[from]?.dataset.submenu;
		const entry = shown.flatMap((s) => s.entries).find((one) => keyOf(one) === named);
		const way = submenuKey(e.key, {
			on: entry?.submenu !== undefined && !entry.disabled,
			inside: inPlace || (list !== null && list === submenu.current),
		});
		if (way) {
			e.preventDefault();
			if (way === "back") shut();
			else if (entry) open(entry, "key", entries[from]);
			return;
		}
		if (!isMenuKey(e.key)) return;
		e.preventDefault();
		const to = nextEntry(from, entries.map(isChoosable), e.key);
		if (to < 0) return;
		entries[to].focus({ preventScroll: true });
		// Moved on from the row whose submenu is open beside it.
		if (opened && !inPlace && list === body.current) {
			stay();
			setOpened(null);
		}
	};

	return (
		<>
			<MenuSurface
				at={at}
				label={inPlace && holder ? holder.label : label}
				className={cx("menu--list", className)}
				sheet={sheet}
				onEscape={inside ? shut : undefined}
				beside={submenu}
				onClose={onClose}
				onKeyDown={(e) => onKeyDown(e, body.current)}
			>
				{!inPlace && head}
				<div
					className="menu-body"
					ref={body}
					// Its row has moved from beside it.
					onScroll={() => opened && !inPlace && setOpened(null)}
				>
					{inPlace && holder ? (
						<>
							<button
								type="button"
								role="menuitem"
								className="menu-item menu-back"
								aria-label={`${holder.label}, back`}
								tabIndex={-1}
								onClick={shut}
							>
								<Icon name="chevron" size={15} rotate={90} className="menu-icon" />
								<span className="menu-text">{holder.label}</span>
							</button>
							<div className="menu-sep" role="separator" />
							<Sections sections={inside} gutter onClose={onClose} />
						</>
					) : (
						<Sections
							sections={shown}
							gutter={gutter}
							onClose={onClose}
							opened={inside ? opened?.key : undefined}
							onOpen={open}
							onOver={over}
						/>
					)}
					{shown.length === 0 && empty && <div className="menu-empty">{empty}</div>}
				</div>
				{!inPlace && foot}
			</MenuSurface>
			{opened && holder && inside && !inPlace && (
				<Submenu
					list={submenu}
					opened={opened}
					menu={body}
					label={holder.label}
					className={className}
					sections={inside}
					onClose={onClose}
					onStay={stay}
					onKeyDown={(e) => onKeyDown(e, submenu.current)}
					onNoRoom={() => {
						noRoom.current = true;
						setOpened(opened.by === "hover" ? null : { ...opened, inPlace: true });
					}}
				/>
			)}
		</>
	);
}

interface SubmenuProps {
	list: RefObject<HTMLDivElement | null>;
	opened: OpenSubmenu;
	/** Something in the menu it is of, for that menu's box. */
	menu: RefObject<HTMLElement | null>;
	label: string;
	/** The menu's own, whose row height it has. */
	className?: string;
	sections: ShownSection[];
	onClose: () => void;
	/** The pointer is on it: it is not shut for having left its row. */
	onStay: () => void;
	onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
	/** There is no room for it on either side of the menu. */
	onNoRoom: () => void;
}

/** A submenu beside its row: measured before it is painted, as a menu is. */
function Submenu({
	list,
	opened,
	menu,
	label,
	className,
	sections,
	onClose,
	onStay,
	onKeyDown,
	onNoRoom,
}: SubmenuProps) {
	const [place, setPlace] = useState<Point | null>(null);
	const without = useRef(onNoRoom);
	without.current = onNoRoom;
	const { row } = opened;
	const zIndex = useMemo(() => menuLayer(row), [row]);
	useLayoutEffect(() => {
		const measure = () => {
			const box = list.current;
			const beside = menu.current?.closest(".menu")?.getBoundingClientRect();
			if (!box || !beside) return;
			const at = besideRow(
				row.getBoundingClientRect(),
				beside,
				{ width: box.offsetWidth, height: box.offsetHeight },
				{ width: innerWidth, height: innerHeight },
			);
			if (at) setPlace(at);
			else without.current();
		};
		measure();
		addEventListener("resize", measure);
		return () => removeEventListener("resize", measure);
	}, [list, menu, row]);
	// Asked for by a key, again too where the pointer had opened it: focus goes in.
	const placed = place !== null;
	useEffect(() => {
		if (placed && opened.by === "key") focusFirstIn(list.current);
	}, [placed, opened, list]);

	return createPortal(
		<div
			ref={list}
			className={cx("menu menu--list", className)}
			role="menu"
			aria-label={label}
			tabIndex={-1}
			style={{
				left: place?.x ?? 0,
				top: place?.y ?? 0,
				zIndex,
				...(placed ? {} : { visibility: "hidden" }),
			}}
			onKeyDown={onKeyDown}
			onPointerMove={onStay}
		>
			<div className="menu-body">
				<Sections
					sections={sections}
					gutter={sections.some((s) => s.entries.some((e) => e.icon || e.swatch || e.glyph))}
					onClose={onClose}
				/>
			</div>
		</div>,
		document.body,
	);
}

interface SectionsProps {
	sections: ShownSection[];
	gutter: boolean;
	onClose: () => void;
	/** The entry whose submenu is open, by `keyOf`. */
	opened?: string;
	/** Opens an entry's submenu; without it, the entries are a submenu's own. */
	onOpen?: (entry: MenuEntry, by: OpenedBy, row: HTMLElement) => void;
	/** The mouse, or a pen held over the screen, moved over an entry. */
	onOver?: (entry: MenuEntry, row: HTMLElement) => void;
}

/** A menu's sections, or a submenu's, with a divider between each two. */
function Sections({ sections, gutter, onClose, opened, onOpen, onOver }: SectionsProps) {
	return sections.map((section, i) => (
		<Fragment key={section.label ?? i}>
			{i > 0 && <div className="menu-sep" role="separator" />}
			<div className="menu-section" role="group" aria-label={section.label}>
				{section.label && <div className="menu-label">{section.label}</div>}
				{section.content}
				{section.entries.map((entry) => (
					<Entry
						key={keyOf(entry)}
						entry={entry}
						gutter={gutter}
						open={opened === keyOf(entry)}
						onClose={onClose}
						onOpen={onOpen}
						onOver={onOver}
					/>
				))}
			</div>
		</Fragment>
	));
}

/** Puts focus on the first entry that can be chosen, past the first `skip` of them. */
function focusFirstIn(list: HTMLElement | null, skip = 0): void {
	const entries = entriesIn(list).slice(skip);
	const first = nextEntry(-1, entries.map(isChoosable), "ArrowDown");
	// None can be: on the menu itself, where the keys that leave it are still heard.
	const to = first >= 0 ? entries[first] : list?.closest<HTMLElement>(".menu");
	to?.focus({ preventScroll: true });
}

/** The entries drawn in a menu's body, in the order the keyboard moves through them. */
function entriesIn(body: HTMLElement | null): HTMLElement[] {
	return [...(body?.querySelectorAll<HTMLElement>(".menu-item") ?? [])];
}

/**
 * `aria-disabled` rather than `disabled`, here and on the entry: a disabled
 * button takes no pointer events in some browsers, and then its tooltip --
 * the only place that says why it cannot be chosen -- never shows.
 */
function isChoosable(element: HTMLElement): boolean {
	return element.getAttribute("aria-disabled") !== "true";
}

interface EntryProps {
	entry: MenuEntry;
	/** Keep the icon's space when this entry has none. */
	gutter: boolean;
	/** Its submenu is open. */
	open: boolean;
	onClose: () => void;
	onOpen?: SectionsProps["onOpen"];
	onOver?: SectionsProps["onOver"];
}

function Entry({ entry, gutter, open, onClose, onOpen, onOver }: EntryProps) {
	const holds = entry.submenu !== undefined && onOpen !== undefined;
	const glyph = entry.icon ? (
		<Icon name={entry.icon} size={15} className="menu-icon" />
	) : entry.swatch ? (
		<span className="menu-swatch" style={{ background: entry.swatch }} />
	) : (
		(entry.glyph ?? (gutter ? <span className="menu-icon-space" /> : null))
	);
	const props = {
		className: cx(
			"menu-item",
			entry.danger && "menu-item--danger",
			entry.checked && "menu-item--checked",
			entry.current && "menu-item--current",
		),
		role: entry.checked === undefined ? "menuitem" : "menuitemcheckbox",
		"aria-checked": entry.checked,
		"aria-current": entry.current || undefined,
		"aria-disabled": entry.disabled || undefined,
		"aria-haspopup": holds ? ("menu" as const) : undefined,
		"aria-expanded": holds ? open : undefined,
		"data-submenu": holds ? keyOf(entry) : undefined,
		title: entry.title,
		tabIndex: -1,
		// The pointer moves focus, as it moves the highlight in a native menu,
		// so the keyboard carries on from wherever the pointer left it.
		onPointerMove: (e: PointerEvent<HTMLElement>) => {
			if (!entry.disabled && document.activeElement !== e.currentTarget) {
				e.currentTarget.focus({ preventScroll: true });
			}
			if (e.pointerType !== "touch") onOver?.(entry, e.currentTarget);
		},
		onClick: (e: MouseEvent<HTMLElement>) => {
			if (entry.disabled) {
				e.preventDefault();
				return;
			}
			if (holds) {
				onOpen(entry, e.detail === 0 ? "key" : "press", e.currentTarget);
				return;
			}
			entry.run?.(e);
			onClose();
		},
	};
	const inside = (
		<>
			{glyph}
			<span className="menu-text">{entry.label}</span>
			{entry.hint !== undefined && <span className="menu-hint">{entry.hint}</span>}
			{holds && <Icon name="chevron" size={14} rotate={-90} className="menu-more" />}
		</>
	);
	return entry.link ? (
		<a {...props} href={entry.link.href} target={entry.link.target} rel={entry.link.rel}>
			{inside}
		</a>
	) : (
		<button type="button" {...props}>
			{inside}
		</button>
	);
}

interface MenuButtonProps {
	/** What the button shows: words, or a glyph. */
	label: ReactNode;
	/** Its tooltip, and the menu's name to a screen reader. */
	title: string;
	sections: MenuSection[];
	side?: ButtonAnchor["side"];
	align?: ButtonAnchor["align"];
	/** Classes on the button besides its own: the Build button's arrow. */
	className?: string;
	/** Classes on the menu: the projects gallery's, a sheet on a phone. */
	menuClassName?: string;
	/** The chevron after the label. Off for a button that is a glyph alone, as More's ⋯. */
	chevron?: boolean;
}

/** A toolbar button with a menu hanging from it. */
export function MenuButton({
	label,
	title,
	sections,
	side,
	align,
	className,
	menuClassName,
	chevron = true,
}: MenuButtonProps) {
	const [button, setButton] = useState<HTMLButtonElement | null>(null);
	// Opened by a key press, which reaches `onClick` with no pointer behind
	// it (`detail` 0): the first entry takes focus, as a native menu's does.
	const [open, setOpen] = useState<{ byKey: boolean } | null>(null);
	return (
		<>
			<button
				ref={setButton}
				type="button"
				className={cx("tb with-icon", className, open && "on")}
				title={title}
				aria-haspopup="menu"
				aria-expanded={open !== null}
				onClick={(e) => setOpen((was) => (was ? null : { byKey: e.detail === 0 }))}
			>
				{label}
				{chevron && <Icon name="chevron" size={14} />}
			</button>
			{open && button && (
				<Menu
					at={{ element: button, side, align }}
					label={title}
					sections={sections}
					className={menuClassName}
					focusFirst={open.byKey}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	);
}
