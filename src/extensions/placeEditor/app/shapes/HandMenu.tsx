/**
 * Every menu there is, in rows round the pointer. A word is pressed and its
 * menu drops; the hand slides to what it wants and lets go, or taps, and taps
 * again. Opened by its key held, it takes what the hand is on as that is let
 * go of. A way of working chosen here leaves it open.
 */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { setFinding } from "../../../../app/actions/open.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { LAYER } from "../../../../app/layers.js";
import { useMenuIcons, useMenuRows } from "../rooms/handMenu.js";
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
import { BrushPicture } from "./BrushPicture.jsx";
import { OWN_SETS } from "./brushHand.js";
import { askHand } from "./handAsks.js";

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

/** Open again where it stood. */
const comesBack = (at: { x: number; y: number }): void => askHand({ what: "menu", at });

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
	const stands = useRef(opened);
	const [icons, setIcons] = useMenuIcons();
	const [rows, setRows] = useMenuRows();
	const [mode] = useState(
		() => (modeNow() === "map" ? "script" : (modeNow() as RowMode | null)) ?? "build",
	);
	const [open, setOpen] = useState<string | null>(null);
	/** The entry the hand rests on, whose line is at the foot of its menu. */
	const [told, setTold] = useState<string | null>(null);
	const box = useRef<HTMLDivElement>(null);
	const hub = useRef<HTMLButtonElement>(null);
	const drop = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	/** So many entries under each other in the menu that is dropped. */
	const [rowsIn, setRowsIn] = useState(ROWS);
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
	/** The search, which leads back here. */
	const find = () => setFinding(true, { name: "Tool Plaza", go: () => comesBack(stands.current) });
	const search: Word = {
		name: "Search",
		icon: "search",
		entries: [choice("menu.find", "Search", "search", "Shift Space", find)],
	};
	const lately: Word = { name: "Recent", icon: "undo", entries: recent() };
	const shown: Row[] = [
		...EVERYWHERE,
		{ name: "The Middle", icon: "star", words: [lately, search, own] },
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
	/** By its grip it goes where there is room for it. */
	const grip = (e: React.PointerEvent<HTMLElement>) => {
		const whole = box.current?.getBoundingClientRect();
		if (e.button !== 0 || !whole) return;
		e.preventDefault();
		setOpen(null);
		const by = { x: e.clientX - whole.x, y: e.clientY - whole.y };
		const el = e.currentTarget;
		el.setPointerCapture(e.pointerId);
		const move = ({ clientX, clientY }: PointerEvent) =>
			setAt({
				left: Math.max(
					8 - whole.width / 2,
					Math.min(innerWidth - whole.width / 2 - 8, clientX - by.x),
				),
				top: Math.max(8, Math.min(innerHeight - 40, clientY - by.y)),
			});
		const end = () => {
			el.removeEventListener("pointermove", move);
			el.removeEventListener("lostpointercapture", end);
			const now = hub.current?.getBoundingClientRect();
			// Another way of working opens it here again.
			if (now) stands.current = { x: now.x + now.width / 2, y: now.y + now.height / 2 };
		};
		el.addEventListener("pointermove", move);
		el.addEventListener("lostpointercapture", end);
	};
	// Under its word, or over it where there is no room under.
	useLayoutEffect(() => {
		const el = drop.current;
		const word = open && box.current?.querySelector(`[data-word="${CSS.escape(open)}"]`);
		if (!el || !word) return setDropAt(null);
		const [w, d] = [word.getBoundingClientRect(), el.getBoundingClientRect()];
		// Never over its own word: on the side with more room, and as many beside each other as that takes.
		const [over, under] = [w.top - 13, innerHeight - w.bottom - 13];
		const down = d.height <= under || under >= over;
		const room = down ? under : over;
		if (d.height > room && rowsIn > LEAST) return setRowsIn(Math.max(LEAST, rowsIn - 1));
		setDropAt({
			left: Math.max(8, Math.min(innerWidth - d.width - 8, w.left - 4)),
			top: down ? w.bottom + 5 : Math.max(8, w.top - d.height - 5),
		});
	}, [open, at, rowsIn]);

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
		goesOn = { to, at: stands.current, until: performance.now() + WAITS };
		onClose();
		go(to);
	};
	const bring = (name: string | null) => {
		setRowsIn(ROWS);
		setTold(null);
		setOpen(name);
	};
	const press = (name: string) => {
		const word = wordAt.get(name);
		// One thing alone is done by its word.
		if (word?.entries.length === 1) return choose(word.entries[0]);
		bring(name);
	};

	const latest = useRef({ choose, change, press, onClose, wordAt, open, setOpen, find });
	latest.current = { choose, change, press, onClose, wordAt, open, setOpen, find };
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
			const { open, setOpen, onClose, change, find } = latest.current;
			if (e.key === "ArrowRight" || e.key === "ArrowDown") return step(1);
			if (e.key === "ArrowLeft" || e.key === "ArrowUp") return step(-1);
			if (e.key === "Escape") return open ? setOpen(null) : onClose();
			if (e.key === " ") {
				onClose();
				if (e.shiftKey) setTimeout(latest.current.find);
				return;
			}
			if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
			const row = MODE_ROWS[Number(e.key) - 1];
			if (row) return change(row.mode);
			onClose();
			if (e.key.toLowerCase() === "v") return void setTimeout(() => askHand({ what: "ring" }));
			// Any other letter begins a search for what it begins.
			setTimeout(() => {
				find();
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
			const went = slid && Math.hypot(e.clientX - slid.x, e.clientY - slid.y) > STILL;
			slid = null;
			const entry = went && entryOf(under(e.clientX, e.clientY));
			if (entry) latest.current.choose(entry);
		};
		let slid: { x: number; y: number } | null = null;
		const pressed = (e: PointerEvent) => {
			const on = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-word]") : null;
			if (!on || e.button !== 0) return;
			// A finger, and in some browsers a pen, is captured by what it touched first.
			if (on.hasPointerCapture?.(e.pointerId)) on.releasePointerCapture(e.pointerId);
			slid = { x: e.clientX, y: e.clientY };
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
					if (e.button === 0 && many) bring(open === name ? null : name);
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
	const again = lately.entries[0];
	const dropped = open ? wordAt.get(open) : undefined;
	const columns = columnsOf(dropped?.entries ?? [], rowsIn);
	const hint = dropped?.entries.find(({ id }) => id === told);
	const says = hint && ((hint.in && hint.in !== mode ? null : hint.can()?.why) ?? hint.says);
	return createPortal(
		<div
			className="tool-ring-ground"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => {
				e.stopPropagation();
				if (!(e.target as Element).closest("button, .hand-row, .hand-drop, .hand-grip")) onClose();
			}}
			onContextMenu={(e) => e.preventDefault()}
		>
			<div
				ref={box}
				className={cx("hand-menu", !at && "measured")}
				role="menu"
				aria-label="Tool Plaza"
				tabIndex={-1}
				style={at ?? undefined}
			>
				<div className="hand-grip" title="Move the Tool Plaza" onPointerDown={grip}>
					<span />
				</div>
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
						title={again ? `Do it again: ${again.label}` : undefined}
						onClick={() => again && choose(again)}
					>
						<Icon name={again ? "redo" : here.icon} size={22} />
						{again ? (
							<span className="hand-again">
								<small>Again</small>
								<span>{again.label}</span>
							</span>
						) : (
							here.name
						)}
					</button>
					<div className="hand-row">
						{[search, own].map((word) => wordOf({ ...here, name: "The Middle" }, word))}
					</div>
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
					onPointerLeave={() => setTold(null)}
					className={cx("hand-drop", !dropAt && "measured")}
					role="menu"
					aria-label={dropped.name}
					style={dropAt ?? undefined}
				>
					<div className="hand-list">
						{dropped.entries.length === 0 && <p>Nothing yet</p>}
						{columns.map((column) => (
							<div key={column[0].id} className="hand-column">
								{column.map(({ id, head, entry }) => {
									if (!entry)
										return (
											<span key={id} className="hand-of" role="presentation">
												{head}
											</span>
										);
									const can = entry.in && entry.in !== mode ? {} : entry.can();
									return (
										<button
											key={id}
											type="button"
											onPointerEnter={() => setTold(entry.id)}
											onFocus={() => setTold(entry.id)}
											role="menuitem"
											data-entry={entry.id}
											className={cx("hand-entry", can?.why && "off", can?.on && "now")}
											aria-disabled={!!can?.why || undefined}
											onClick={() => choose(entry)}
										>
											{entry.brush ? (
												<HandBrush id={entry.brush} />
											) : (
												<Icon name={entry.icon} size={18} />
											)}
											<span>{entry.label}</span>
											{can?.on && <Icon name="check" size={16} />}
											{entry.keys && <kbd>{entry.keys}</kbd>}
										</button>
									);
								})}
							</div>
						))}
					</div>
					{/* Always there, so that nothing moves as the hand goes over them. */}
					{dropped.entries.some((one) => one.says) && <p className="hand-says">{says}</p>}
				</div>
			)}
		</div>,
		document.body,
	);
}

interface Slot {
	id: string;
	/** A heading; empty over the rest of a group that goes on beside itself, so that its rows are level with the others'. */
	head?: string;
	entry?: Entry;
}
/** The entries in columns of `rows` at most. What is under one heading stays together, from the top of a column where it has not the room under what is there. */
export function columnsOf(entries: readonly Entry[], rows: number): Slot[][] {
	const columns: Slot[][] = [];
	let i = 0;
	while (i < entries.length) {
		const { of } = entries[i];
		let j = i;
		while (j < entries.length && entries[j].of === of) j++;
		const heads = of === undefined ? 0 : 1;
		const last = columns.at(-1);
		const fits = last && last.length + heads + (j - i) <= rows;
		for (let from = i, first = true; from < j; first = false) {
			const column: Slot[] = fits && last ? last : [];
			if (heads) column.push({ id: `${of} ${from}`, head: first ? of : "" });
			const many = fits ? j - from : Math.min(j - from, Math.max(1, rows - heads));
			for (const entry of entries.slice(from, from + many)) column.push({ id: entry.id, entry });
			from += many;
			if (!fits) columns.push(column);
		}
		i = j;
	}
	return columns;
}

/** A brush by what it draws, as the library shows it. */
function HandBrush({ id }: { id: string }) {
	const brush = OWN_SETS.flatMap(({ brushes }) => brushes).find((one) => one.id === id);
	return brush ? (
		<span className="hand-brush">
			<BrushPicture brush={brush} width={PICTURE[0] * 2} height={PICTURE[1] * 2} />
		</span>
	) : null;
}
const PICTURE = [56, 26] as const;
/** A menu longer than this goes on beside itself. */
const ROWS = 14;
const LEAST = 5;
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
