/**
 * Every menu there is, in rows round the pointer. A word is pressed and its
 * menu drops; the hand slides to what it wants and lets go, or taps, and taps
 * again. Opened by its key held, it takes what the hand is on as that is let
 * go of. A way of working chosen here leaves it open.
 */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { actionOf } from "../../../../app/actions/list.js";
import { setFinding } from "../../../../app/actions/open.js";
import { cx } from "../../../../app/cx.js";
import { kept } from "../../../../app/drawRoom.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { LAYER } from "../../../../app/layers.js";
import {
	type Entry,
	EVERYWHERE,
	MODE_ROWS,
	modeNow,
	type Row,
	type RowMode,
	type Word,
} from "../rooms/menuRows.js";
import { sayAtHand } from "./AtHand.jsx";
import { askHand } from "./handAsks.js";

/** Whether the words have their icons, and whether the rows of the other ways of working are there. */
export const useMenuIcons = kept<"on" | "off">("roswaal.hand.menuIcons", ["on", "off"], () => "on");
export const useMenuRows = kept<"all" | "one">(
	"roswaal.hand.menuRows",
	["all", "one"],
	() => "all",
);

const RECENT = "roswaal.hand.recent";
/** So many are remembered, the last first. */
const REMEMBERED = 10;
const EVERY: readonly Entry[] = [...EVERYWHERE, ...MODE_ROWS].flatMap(({ words }) =>
	words.flatMap(({ entries }) => entries),
);
function recent(): Entry[] {
	try {
		const ids: unknown = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
		return Array.isArray(ids) ? ids.flatMap((id) => EVERY.find((one) => one.id === id) ?? []) : [];
	} catch {
		return [];
	}
}
function remember(id: string): void {
	const ids = [id, ...recent().map((one) => one.id)];
	try {
		localStorage.setItem(RECENT, JSON.stringify([...new Set(ids)].slice(0, REMEMBERED)));
	} catch {
		// Storage that refuses: none is remembered.
	}
}

/** How far a hand goes that is meant to stay, in pixels. */
const STILL = 20;
/** The longest a way of working is waited for, in milliseconds: a place may still be opening. */
const WAITS = 8000;

/** Does it, once the way of working it is of is there. */
function take(entry: Entry, go: (mode: RowMode) => void): void {
	remember(entry.id);
	const away = entry.in !== undefined && modeNow() !== entry.in;
	const now = away ? null : entry.can();
	if (now) {
		if (now.why) sayAtHand({ words: now.why, ms: 1800 });
		else entry.run();
		return;
	}
	const to = entry.in ?? (entry.id.startsWith("graph.") ? "script" : "build");
	if (modeNow() !== to) go(to);
	const until = performance.now() + WAITS;
	const look = () => {
		const can = modeNow() === to ? entry.can() : null;
		if (can?.why) return sayAtHand({ words: can.why, ms: 1800 });
		if (can) return entry.run();
		if (performance.now() < until) requestAnimationFrame(look);
		else sayAtHand({ words: `${entry.label} is not there just now`, ms: 1800 });
	};
	requestAnimationFrame(look);
}

/** Where the menu goes on, once the way of working chosen in it is there. */
let goesOn: { to: RowMode; at: { x: number; y: number }; until: number } | null = null;
/** `mode`: the one that has come. From Sculpt to Sketch, Build is there for a moment, and is not it. */
export function menuGoesOn(mode: RowMode): { x: number; y: number } | null {
	const was = goesOn;
	if (was?.to !== mode) return null;
	goesOn = null;
	return was && performance.now() < was.until ? was.at : null;
}

export function HandMenu({
	from: opened,
	keyed = false,
	go,
	onClose,
}: {
	from: { x: number; y: number };
	/** Its key is still down. */
	keyed?: boolean;
	/** Goes to a way of working. */
	go: (mode: RowMode) => void;
	onClose: () => void;
}) {
	const [from] = useState(opened);
	const [icons, setIcons] = useMenuIcons();
	const [rows, setRows] = useMenuRows();
	const [mode] = useState(
		() => (modeNow() === "map" ? "script" : (modeNow() as RowMode | null)) ?? "build",
	);
	const [open, setOpen] = useState<string | null>(null);
	const box = useRef<HTMLDivElement>(null);
	const hub = useRef<HTMLButtonElement>(null);
	const drop = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	const [dropAt, setDropAt] = useState<{ left: number; top: number } | null>(null);
	const here = MODE_ROWS.find((row) => row.mode === mode) ?? MODE_ROWS[0];

	const later = (run: () => void) => {
		onClose();
		// What an action does it may do by a key, and an open menu keeps those to itself.
		setTimeout(run);
	};
	const own: Word = {
		name: "This Menu",
		icon: "settings",
		entries: [
			choice("menu.find", "Search", "search", "Shift Space", () => setFinding(true)),
			choice("menu.ring", "Tool Ring", "tileRing", "V", () => askHand({ what: "ring" })),
			choice(
				"menu.icons",
				"Icons by the Words",
				"star",
				"",
				() => setIcons(icons === "on" ? "off" : "on"),
				icons === "on",
			),
			choice(
				"menu.rows",
				"Every Way of Working",
				"layout",
				"",
				() => setRows(rows === "all" ? "one" : "all"),
				rows === "all",
			),
		],
	};
	const lately: Word = { name: "Recent", icon: "undo", entries: recent() };
	const shown: Row[] = [
		...EVERYWHERE,
		{ name: "The Middle", icon: "star", words: [lately, own] },
		...(rows === "all" ? MODE_ROWS : [here]),
	];
	const wordAt = new Map<string, Word>(
		shown.flatMap((row) => row.words.map((word) => [`${row.name}/${word.name}`, word] as const)),
	);

	// Its middle goes under the pointer, and all of it in the window.
	// biome-ignore lint/correctness/useExhaustiveDependencies: with or without icons it is another width.
	useLayoutEffect(() => {
		const [whole, middle] = [box.current, hub.current].map((el) => el?.getBoundingClientRect());
		if (!whole || !middle) return;
		const place = (hand: number, off: number, size: number, room: number) =>
			Math.max(8, Math.min(room - size - 8, hand - off));
		setAt({
			left: place(from.x, middle.x - whole.x + middle.width / 2, whole.width, innerWidth),
			top: place(from.y, middle.y - whole.y + middle.height / 2, whole.height, innerHeight),
		});
	}, [from, icons, rows]);
	// Under its word, or over it where there is no room under.
	useLayoutEffect(() => {
		const el = drop.current;
		const word = open && box.current?.querySelector(`[data-word="${CSS.escape(open)}"]`);
		if (!el || !word) return setDropAt(null);
		const [w, d] = [word.getBoundingClientRect(), el.getBoundingClientRect()];
		const under = w.bottom + 5;
		setDropAt({
			left: Math.max(8, Math.min(innerWidth - d.width - 8, w.left - 4)),
			top:
				under + d.height > innerHeight - 8
					? Math.max(8, Math.min(w.top - d.height - 5, innerHeight - d.height - 8))
					: under,
		});
	}, [open, at]);

	const choose = (entry: Entry) => {
		// What is of the menu itself leaves it open.
		if (entry.id === "menu.icons" || entry.id === "menu.rows") {
			setOpen(null);
			return entry.run();
		}
		later(() => (entry.id.startsWith("menu.") ? entry.run() : take(entry, go)));
	};
	const change = (to: RowMode) => {
		setOpen(null);
		if (to === mode) return;
		goesOn = { to, at: from, until: performance.now() + WAITS };
		onClose();
		go(to);
	};
	const press = (name: string) => {
		const word = wordAt.get(name);
		// One thing alone is done by its word.
		if (word?.entries.length === 1) return choose(word.entries[0]);
		setOpen(name);
	};

	const latest = useRef({ choose, change, press, onClose, wordAt, open, setOpen });
	latest.current = { choose, change, press, onClose, wordAt, open, setOpen };
	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		box.current?.focus({ preventScroll: true });
		const step = (by: number) => {
			const { open } = latest.current;
			const all = [
				...((open ? drop.current : box.current)?.querySelectorAll<HTMLElement>("button") ?? []),
			];
			const now = all.indexOf(document.activeElement as HTMLElement);
			all[(Math.max(now, by < 0 ? 0 : -1) + by + all.length) % all.length]?.focus();
		};
		// The page's own keys wait while it is open.
		const key = (e: KeyboardEvent) => {
			if (["Enter", "Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.repeat) return;
			const { open, setOpen, onClose, change } = latest.current;
			if (e.key === "ArrowRight" || e.key === "ArrowDown") return step(1);
			if (e.key === "ArrowLeft" || e.key === "ArrowUp") return step(-1);
			if (e.key === "Escape") return open ? setOpen(null) : onClose();
			if (e.key === " ") {
				onClose();
				if (e.shiftKey) setTimeout(() => setFinding(true));
				return;
			}
			if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
			const row = MODE_ROWS[Number(e.key) - 1];
			if (row) return change(row.mode);
			onClose();
			if (e.key.toLowerCase() === "v") return void setTimeout(() => askHand({ what: "ring" }));
			// Any other letter begins a search for what it begins.
			setTimeout(() => {
				setFinding(true);
				requestAnimationFrame(() => {
					if (document.activeElement instanceof HTMLInputElement)
						document.execCommand("insertText", false, e.key);
				});
			});
		};
		let hand: { x: number; y: number } | null = null;
		const under = (x: number, y: number) =>
			document
				.elementFromPoint(x, y)
				?.closest<HTMLElement>("[data-entry], [data-word], [data-row]") ?? null;
		const entryOf = (el: HTMLElement | null) => {
			const { open, wordAt } = latest.current;
			return open && el?.dataset.entry
				? wordAt.get(open)?.entries.find(({ id }) => id === el.dataset.entry)
				: undefined;
		};
		const moved = (e: PointerEvent) => {
			if (hand || Math.hypot(e.clientX - from.x, e.clientY - from.y) > STILL)
				hand = { x: e.clientX, y: e.clientY };
			if (e.buttons & 1) {
				const on = under(e.clientX, e.clientY);
				for (const el of drop.current?.querySelectorAll("[data-entry]") ?? [])
					el.classList.toggle("hot", el === on);
			}
		};
		// Slid from the word to an entry, and let go there.
		const lifted = (e: PointerEvent) => {
			const entry = slid && entryOf(under(e.clientX, e.clientY));
			slid = false;
			if (entry) latest.current.choose(entry);
		};
		let slid = false;
		const pressed = (e: PointerEvent) => {
			const on = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-word]") : null;
			if (!on || e.button !== 0) return;
			// A finger, and in some browsers a pen, is captured by what it touched first.
			if (on.hasPointerCapture?.(e.pointerId)) on.releasePointerCapture(e.pointerId);
			slid = true;
		};
		// Let go of with the hand where it was, it stays open to be read.
		const up = (e: KeyboardEvent) => {
			if (e.key !== " ") return;
			removeEventListener("keyup", up, true);
			if (!hand) return;
			const on = under(hand.x, hand.y);
			const entry = entryOf(on);
			if (entry) latest.current.choose(entry);
			else if (!on) latest.current.onClose();
		};
		addEventListener("pointermove", moved, true);
		addEventListener("pointerdown", pressed, true);
		addEventListener("pointerup", lifted, true);
		if (keyed) addEventListener("keyup", up, true);
		const lost = () => latest.current.onClose();
		addEventListener("keydown", key, true);
		addEventListener("blur", lost);
		return () => {
			removeEventListener("keydown", key, true);
			removeEventListener("pointermove", moved, true);
			removeEventListener("pointerdown", pressed, true);
			removeEventListener("pointerup", lifted, true);
			removeEventListener("keyup", up, true);
			removeEventListener("blur", lost);
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	}, [from, keyed]);

	const glyph = (name: IconName, size: number): ReactNode =>
		icons === "on" && <Icon name={name} size={size} />;
	const wordOf = (row: Row, word: Word) => {
		const name = `${row.name}/${word.name}`;
		const many = word.entries.length > 1;
		return (
			<button
				key={name}
				type="button"
				role="menuitem"
				data-word={name}
				className={cx("hand-word", open === name && "open")}
				aria-haspopup={many ? "menu" : undefined}
				aria-expanded={many ? open === name : undefined}
				// As it is pressed, for the hand to slide on; a word of one thing waits for the click.
				onPointerDown={(e) => {
					if (e.button === 0 && many) setOpen(open === name ? null : name);
				}}
				onClick={(e) => {
					if (!many || e.detail === 0) press(name);
				}}
			>
				{glyph(word.icon, 18)}
				{word.name}
			</button>
		);
	};
	const dropped = open ? wordAt.get(open) : undefined;
	return createPortal(
		<div
			className="tool-ring-ground"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => {
				e.stopPropagation();
				if (!(e.target as Element).closest("button, .hand-row, .hand-drop")) onClose();
			}}
			onContextMenu={(e) => e.preventDefault()}
		>
			<div
				ref={box}
				className={cx("hand-menu", !at && "measured")}
				role="menu"
				aria-label="Hand Menu"
				tabIndex={-1}
				style={at ?? undefined}
			>
				{EVERYWHERE.map((row) => (
					<div key={row.name} className="hand-row">
						{row.words.map((word) => wordOf(row, word))}
					</div>
				))}
				<div className="hand-middle">
					<div className="hand-row">{wordOf({ ...here, name: "The Middle" }, lately)}</div>
					<button
						ref={hub}
						type="button"
						role="menuitem"
						className="hand-hub"
						disabled={lately.entries.length === 0}
						title={lately.entries[0] ? `Again: ${lately.entries[0].label}` : undefined}
						onClick={() => lately.entries[0] && choose(lately.entries[0])}
					>
						<Icon name={here.icon} size={22} />
						{here.name}
					</button>
					<div className="hand-row">{wordOf({ ...here, name: "The Middle" }, own)}</div>
				</div>
				{(rows === "all" ? MODE_ROWS : [here]).map((row) => (
					<div key={row.name} className={cx("hand-row", row.mode === mode && "now")}>
						<button
							type="button"
							role="menuitemradio"
							aria-checked={row.mode === mode}
							data-row={row.mode}
							className="hand-lead"
							onClick={() => change(row.mode)}
						>
							<Icon name={row.icon} size={18} />
							{row.name}
						</button>
						{row.words.map((word) => wordOf(row, word))}
					</div>
				))}
			</div>
			{dropped && (
				<div
					ref={drop}
					className={cx("hand-drop", !dropAt && "measured")}
					role="menu"
					aria-label={dropped.name}
					style={
						{ ...dropAt, "--down": Math.min(ROWS, dropped.entries.length) } as React.CSSProperties
					}
				>
					{dropped.entries.length === 0 && <p>Nothing yet</p>}
					{dropped.entries.map((entry) => {
						const can = entry.in && entry.in !== mode ? {} : entry.can();
						return (
							<button
								key={entry.id}
								type="button"
								role="menuitem"
								data-entry={entry.id}
								className={cx("hand-entry", can?.why && "off", can?.on && "now")}
								title={can?.why ?? actionOf(entry.id)?.name}
								aria-disabled={!!can?.why || undefined}
								onClick={() => choose(entry)}
							>
								<Icon name={entry.icon} size={18} />
								<span>{entry.label}</span>
								{entry.keys && <kbd>{entry.keys}</kbd>}
							</button>
						);
					})}
				</div>
			)}
		</div>,
		document.body,
	);
}

/** A menu longer than this goes on beside itself. */
const ROWS = 14;
const choice = (
	id: string,
	label: string,
	icon: IconName,
	keys: string,
	run: () => void,
	on?: boolean,
): Entry => ({
	...{ id, label, icon, keys, run },
	can: () => ({ on }),
});
