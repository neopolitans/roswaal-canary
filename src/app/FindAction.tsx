/**
 * Find an action: a field, and the few actions that what is typed could be.
 *
 * What can be done here comes first; what cannot says why; what is somewhere
 * else says where. Shift+Space or F1 opens it, and it is in Roswaal's menu for
 * a screen with no keyboard. Its rows are Row height's (`menuRow.ts`), and as
 * many as there is room for above a keyboard on the screen.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { type Found, findAll, lately, readAsked, valueOf } from "./actions/find.js";
import { insteadOf, keyFor, keysOf } from "./actions/keys.js";
import { ACTIONS } from "./actions/list.js";
import { type Given, type Offer, offered } from "./actions/offers.js";
import { cameFrom, listenFind, setFinding, useFinding } from "./actions/open.js";
import { Caps } from "./Caps.jsx";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { useKeyboardHere } from "./keyboardHere.js";
import { LAYER } from "./layers.js";
import { rowsIn } from "./menuRow.js";
import { isMac } from "./preferences.js";
import { useRow, useRowScreen } from "./rowNow.js";
import { says } from "./settingsList.js";
import "./findAction.css";

/** Rows there are at most: more would be a list to read through. */
const MOST = 7;
const LATELY = 5;

/** What looks a thing up in the docs. */
const LOOK = "docs.find";
/** What opens Settings, and has the settings there are. */
const SETTINGS = "any.settings";

const RECENT = "roswaal.actions.recent";
function recentActions(): string[] {
	try {
		const kept: unknown = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
		return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
	} catch {
		return [];
	}
}
function remember(id: string): void {
	try {
		const next = [id, ...recentActions().filter((one) => one !== id)].slice(0, 12);
		localStorage.setItem(RECENT, JSON.stringify(next));
	} catch {
		// Storage that refuses: nothing is lately, then.
	}
}

/** The search, wherever one is: opened by its keys, or a menu. */
export function FindAction() {
	useEffect(() => listenFind(), []);
	return useFinding() ? createPortal(<Finder />, document.body) : null;
}

/** The part of the window that is seen, above a keyboard on the screen. */
function useSeen(): { top: number; height: number } {
	const read = () => {
		const v = window.visualViewport;
		return { top: Math.round(v?.offsetTop ?? 0), height: Math.round(v?.height ?? innerHeight) };
	};
	const [seen, setSeen] = useState(read);
	useEffect(() => {
		const v = window.visualViewport;
		const moved = () =>
			setSeen((was) => {
				const now = read();
				return now.top === was.top && now.height === was.height ? was : now;
			});
		moved();
		for (const type of ["resize", "scroll"]) v?.addEventListener(type, moved);
		return () => {
			for (const type of ["resize", "scroll"]) v?.removeEventListener(type, moved);
		};
	}, []);
	return seen;
}

function Finder() {
	const [text, setText] = useState("");
	/** The row gone to; until one is, the first that can be done. */
	const [to, setAt] = useState<number | null>(null);
	/** A number being given, in the row of the action that takes it. */
	const [giving, setGiving] = useState<{ id: string; text: string } | null>(null);
	const field = useRef<HTMLInputElement>(null);
	const keyed = useKeyboardHere();
	const row = useRow();
	const { hand } = useRowScreen();
	const seen = useSeen();
	// As things are when it opens: nothing else is done while it is open.
	const offers = useMemo<ReadonlyMap<string, Offer>>(offered, []);
	const back = useRef<Element | null>(null);

	useLayoutEffect(() => {
		back.current = document.activeElement;
		field.current?.focus({ preventScroll: true });
	}, []);

	const phone = innerWidth < 700;
	const top = phone ? 8 : Math.min(150, Math.round(seen.height * 0.14));
	const typed = text.trim() !== "";
	const most = rowsIn(seen.height - top - (row + 12) - 22, row, typed ? MOST : LATELY);
	const opens = offers.get(SETTINGS);
	const among = useMemo(() => opens?.among?.() ?? [], [opens]);
	const { actions: rows, settings } = useMemo(
		() =>
			typed
				? findAll(ACTIONS, offers, among, text, most)
				: { actions: lately(ACTIONS, offers, recentActions(), most), settings: [] },
		[typed, text, offers, among, most],
	);
	/** With nothing by that name: where else to look, Settings only where it has something to show. */
	const elsewhere =
		typed && rows.length + settings.length === 0
			? (
					[
						["Settings", "settings", among.some((one) => says(one, text)) ? opens : undefined],
						["the docs", "document", offers.get(LOOK)],
					] as const
				).flatMap(([where, icon, by]) =>
					by && by.why === undefined ? [{ where, icon, run: by.run }] : [],
				)
			: [];
	const count = rows.length + settings.length + elsewhere.length;
	const can = [...rows.map((found) => found.can), ...settings.map(() => true)];
	const at = to ?? Math.max(0, can.indexOf(true));
	const now = rows[at];

	/** Shut, with the keyboard back where it was, so what is done is done there. */
	const shut = () => {
		flushSync(() => setFinding(false));
		const was = back.current;
		if (was instanceof HTMLElement && was.isConnected && was !== document.body)
			was.focus({ preventScroll: true });
	};
	const [came] = useState(cameFrom);
	const goBack = () => {
		shut();
		// Once the search is gone: what it leads back to hears the page's keys.
		setTimeout(() => came?.go());
	};
	const run = (found: Found, given: Given) => {
		if (!found.offer) return;
		remember(found.action.id);
		shut();
		// Here and not a moment later: a file picked or copied needs the press that asked.
		found.offer.run(given);
	};
	const choose = (i: number) => {
		const found = rows[i];
		if (!found) {
			const setting = settings[i - rows.length];
			if (setting) {
				shut();
				opens?.run({ setting });
				return;
			}
			const look = elsewhere[i];
			if (!look) return;
			shut();
			look.run({ text: text.trim() });
			return;
		}
		if (!found.can) return;
		const { number } = found.action;
		if (number && found.value === undefined)
			return setGiving({ id: found.action.id, text: String(number.first) });
		run(found, { value: found.value, on: found.on });
	};
	const give = (found: Found) => {
		const value = giving && valueOf(found.action, readAsked(giving.text));
		if (value !== null && value !== undefined) run(found, { value });
	};

	return (
		<div
			className="find-ground"
			style={{ zIndex: LAYER.menu + 2, top: seen.top, height: seen.height, paddingTop: top }}
			onPointerDown={(e) => {
				if (e.target !== e.currentTarget) return;
				e.preventDefault();
				shut();
			}}
		>
			<section
				className={cx("find row-sized", hand !== "mouse" && "find--hand")}
				role="dialog"
				aria-modal="true"
				aria-label="Find an Action"
			>
				<div className="find-field">
					{came ? (
						<button
							type="button"
							className="tb icon-only find-back"
							aria-label={`Back to the ${came.name}`}
							title={`Back to the ${came.name} (Backspace)`}
							onClick={goBack}
						>
							<Icon name="back" size={18} />
						</button>
					) : (
						<Icon name="search" size={18} />
					)}
					<input
						ref={field}
						value={text}
						placeholder="What do you want to do?"
						role="combobox"
						aria-label="What do you want to do?"
						aria-expanded={count > 0}
						aria-controls="find-list"
						aria-autocomplete="list"
						aria-activedescendant={count > 0 ? `find-${at}` : undefined}
						autoComplete="off"
						autoCorrect="off"
						autoCapitalize="off"
						spellCheck={false}
						enterKeyHint="go"
						onChange={(e) => {
							setText(e.target.value);
							setAt(null);
							setGiving(null);
						}}
						onKeyDown={(e) => {
							const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
							if (e.nativeEvent.isComposing) return;
							if (by && count > 0) setAt((at + by + count) % count);
							else if (e.key === "Enter") choose(at);
							else if (e.key === "Escape") shut();
							else if (e.key === "Backspace" && came && text === "" && !e.repeat) goBack();
							else if (e.key === "Tab") field.current?.focus();
							else return;
							e.preventDefault();
							e.stopPropagation();
						}}
					/>
					{(hand !== "mouse" || text) && (
						<button
							type="button"
							className="tb icon-only find-clear"
							aria-label={text ? "Clear" : "Close"}
							title={text ? "Clear" : "Close"}
							onClick={() => {
								if (!text) return shut();
								setText("");
								setAt(null);
								setGiving(null);
								field.current?.focus();
							}}
						>
							<Icon name="close" size={14} />
						</button>
					)}
				</div>
				<ul
					className="find-list"
					id="find-list"
					role="listbox"
					aria-label={typed ? "What it could be" : "Lately"}
				>
					{rows.map((found, i) => {
						const { action, name, can, on } = found;
						const key = keyed && (isMac() ? keysOf(action, true)[0] : keyFor(action));
						const note = found.note || insteadOf(action, isMac());
						const asks = giving?.id === action.id;
						return (
							<li
								key={action.id}
								id={`find-${i}`}
								role={asks ? "none" : "option"}
								aria-selected={asks ? undefined : i === at}
								aria-disabled={!can}
								className={cx("find-row", i === at && "on", !can && "find-row--no")}
								onPointerMove={() => i !== at && !giving && setAt(i)}
								onClick={() => !asks && choose(i)}
							>
								<Icon name={action.icon} size={16} />
								{asks && action.number ? (
									<GiveNumber
										of={action.number.of}
										text={giving.text}
										onText={(next) => setGiving({ id: action.id, text: next })}
										onDone={() => give(found)}
										onBack={() => {
											setGiving(null);
											field.current?.focus();
										}}
									/>
								) : (
									<>
										<span className="find-name">
											<b>{name}</b>
											{note && <small>{note}</small>}
										</span>
										{on !== undefined && can && (
											<span className="find-to">{on ? "On" : "Off"}</span>
										)}
										{key && <Caps written={key} />}
									</>
								)}
							</li>
						);
					})}
					{settings.map((setting, k) => {
						const i = rows.length + k;
						return (
							<li
								key={`${setting.tab} ${setting.id}`}
								id={`find-${i}`}
								role="option"
								aria-selected={i === at}
								className={cx("find-row", i === at && "on")}
								onPointerMove={() => i !== at && !giving && setAt(i)}
								onClick={() => choose(i)}
							>
								<Icon name="settings" size={16} />
								<span className="find-name">
									<b>{setting.asked ?? setting.title}</b>
									<small>in Settings</small>
								</span>
							</li>
						);
					})}
					{elsewhere.map(({ where, icon }, i) => (
						<li
							key={where}
							id={`find-${i}`}
							role="option"
							aria-selected={i === at}
							className={cx("find-row", i === at && "on")}
							onPointerMove={() => i !== at && setAt(i)}
							onClick={() => choose(i)}
						>
							<Icon name={icon} size={16} />
							<span className="find-name">
								<b>
									Look for “{text.trim()}” in {where}
								</b>
							</span>
						</li>
					))}
				</ul>
				{typed && count === 0 && <p className="find-none">No action is called that.</p>}
				<span className="visually-hidden" role="status">
					{typed
						? `${rows.length + settings.length} found.${now ? ` ${now.name}${now.note ? `, ${now.note}` : ""}` : ""}`
						: ""}
				</span>
			</section>
		</div>
	);
}

/** The number an action takes, asked in its own row. */
function GiveNumber({
	of,
	text,
	onText,
	onDone,
	onBack,
}: {
	of: string;
	text: string;
	onText: (text: string) => void;
	onDone: () => void;
	onBack: () => void;
}) {
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.select(), []);
	return (
		<span className="find-give">
			<label>
				<span>{of}</span>
				<input
					ref={input}
					className="tb"
					value={text}
					inputMode="decimal"
					onChange={(e) => onText(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") onDone();
						else if (e.key === "Escape") onBack();
						else return;
						e.preventDefault();
						e.stopPropagation();
					}}
				/>
			</label>
			<button type="button" className="tb primary" onClick={onDone}>
				Done
			</button>
		</span>
	);
}
