/**
 * What Settings › Controls › Keys has of its own: what each action is on, and
 * changing it; which hand is on the keyboard, keys pressed one at a time, the
 * layout, and the keys as a file. There only with a keyboard
 * (`keyboardHere.ts`).
 */

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Action, Key, Where } from "./actions/action.js";
import { type Bound, boundFile, boundNow, onBound, openedFile, setBound } from "./actions/bound.js";
import { findActions } from "./actions/find.js";
import { insteadOf, keysOf, meets } from "./actions/keys.js";
import { ACTIONS, actionOf, WHERE_SAID } from "./actions/list.js";
import { isMatch, MATCHES, type MatchId } from "./actions/matches.js";
import { onWaiting, waitingNow } from "./actions/oneAtATime.js";
import { keptByBrowser, writtenKey } from "./actions/writtenKey.js";
import { Caps } from "./Caps.jsx";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { isMac } from "./preferences.js";
import { LAYOUTS, type LayoutId, layoutFound } from "./printed.js";
import { useRowScreen } from "./rowNow.js";
import { noteChanged } from "./settingsChanged.js";
import { Row, rowOf, Toggle } from "./settingsParts.jsx";
import { WORDS } from "./settingWords.js";
import { download } from "./zip.js";
import "./keysPage.css";

const PLACES: readonly (readonly [Where, string])[] = [
	["place", "Place"],
	["graph", "Graph"],
	["sculpt", "Sculpt"],
	["sketch", "Sketch"],
	["map", "Node map"],
	["tile", "Tiling"],
	["design", "Node Design"],
	["any", "Everywhere"],
];
/** Done most in each: what the page has before anything is asked of it. */
const MOST: Partial<Record<Where, readonly string[]>> = {
	place: ["move", "rotate", "scale", "duplicate", "delete", "focus", "isolate"].map(
		(id) => `place.${id}`,
	),
	graph: ["comment", "duplicate", "delete", "align", "connect", "realign", "preview"].map(
		(id) => `graph.${id}`,
	),
	sculpt: ["draw", "rub", "brush", "grid", "wider", "narrower", "make"].map((id) => `sculpt.${id}`),
	sketch: ["pencil", "ink", "rub", "on", "larger", "smaller", "hidden"].map((id) => `sketch.${id}`),
};

const useBound = (): Bound => useSyncExternalStore(onBound, boundNow, boundNow);
const keysNow = (action: Action) => keysOf(action, isMac());
/** The others that key is heard for where `of` is. */
const takenBy = (of: Action, key: Key): Action[] =>
	ACTIONS.filter((one) => one !== of && meets(one, of) && keysNow(one).includes(key));

/** What was just done, said under it. */
const Said = ({ said }: { said: string }) => (
	<p className="keys-status" role="status">
		{said}
	</p>
);

/** Every action's key, by the place it is in: `from` first. */
export function EveryKey({ from = "place" }: { from?: Where }) {
	const [said, setSaid] = useState("");
	return (
		<div className="keys-page">
			<Actions from={from} onSay={setSaid} />
			<Said said={said} />
		</div>
	);
}

function Actions({ from, onSay }: { from: Where; onSay: (text: string) => void }) {
	const { own } = useBound();
	const [text, setText] = useState("");
	const [place, setPlace] = useState(from);
	const [whole, setWhole] = useState(false);
	/** An action looked up by its key: the one pressed, "" while one is waited for, null for not. */
	const [byKey, setByKey] = useState<Key | null>(null);
	const [open, setOpen] = useState<string | null>(null);

	useEffect(() => {
		if (byKey !== "") return;
		const heard = (e: KeyboardEvent) => {
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.key === "Escape") return setByKey(null);
			const key = writtenKey(e);
			if (key) setByKey(key);
		};
		window.addEventListener("keydown", heard, true);
		return () => window.removeEventListener("keydown", heard, true);
	}, [byKey]);

	const here = ACTIONS.filter((one) => one.where === place);
	const keyed = here.filter((one) => keysNow(one).length > 0 || own[one.id]);
	const listed = (): readonly Action[] => {
		if (byKey) return ACTIONS.filter((one) => keysNow(one).includes(byKey));
		if (text.trim()) {
			const offers = new Map(ACTIONS.map((one) => [one.id, { run: () => {} }]));
			// Every one of a name, as each has its own key: the search has but the one that is here.
			const names = new Set(findActions(ACTIONS, offers, text, 7).map((row) => row.name));
			return ACTIONS.filter((one) => names.has(one.name));
		}
		if (whole) return [...keyed, ...here.filter((one) => !keyed.includes(one))];
		return MOST[place]?.flatMap((id) => actionOf(id) ?? []) ?? keyed.slice(0, 7);
	};
	const list = listed();
	const more = text.trim() || byKey !== null || whole ? 0 : here.length - list.length;

	const set = (action: Action, keys: readonly Key[], from: readonly Action[] = []) => {
		const next: Record<string, readonly Key[]> = { ...own, [action.id]: keys };
		for (const one of from) next[one.id] = keysNow(one).filter((key) => !keys.includes(key));
		setBound({ own: next });
		setOpen(null);
		onSay(
			from.length > 0
				? `${action.name} has it now, and ${from.map((one) => one.name).join(" and ")} does not.`
				: keys.length > 0
					? `${action.name} is on ${keys[0]}.`
					: `${action.name} has no key.`,
		);
	};
	const reset = (action: Action) => {
		const { [action.id]: _, ...rest } = own;
		setBound({ own: rest });
		setOpen(null);
		onSay(`${action.name} is as it was.`);
	};

	return (
		<>
			<div className="keys-find">
				<label className="settings-search">
					<Icon name="search" size={14} />
					<input
						type="search"
						value={byKey ? "" : text}
						placeholder={byKey === "" ? "Press it now" : "Find an Action"}
						aria-label="Find an Action"
						spellCheck={false}
						onChange={(e) => {
							setText(e.target.value);
							setByKey(null);
							setOpen(null);
						}}
					/>
				</label>
				<button
					type="button"
					className={cx("tb", byKey !== null && "on")}
					aria-pressed={byKey !== null}
					title="Press a key to see what it does"
					onClick={() => {
						setText("");
						setOpen(null);
						setByKey(byKey === null ? "" : null);
					}}
				>
					<Icon name="keyboard" size={16} />
					{byKey === "" ? "Listening…" : "By its key"}
				</button>
				{!text.trim() && byKey === null && (
					<select
						className="tb"
						aria-label="Where"
						value={place}
						onChange={(e) => {
							setPlace(e.target.value as Where);
							setWhole(false);
							setOpen(null);
						}}
					>
						{PLACES.map(([id, label]) => (
							<option key={id} value={id}>
								{label}
							</option>
						))}
					</select>
				)}
			</div>
			{byKey && (
				<p className="keys-by" role="status">
					<Caps written={byKey} />
					{list.length > 0
						? list.length === 1
							? "does this."
							: `does ${list.length} things, each in its own place.`
						: keptByBrowser(byKey, isMac())
							? `is the browser’s: it ${keptByBrowser(byKey, isMac())}.`
							: "does nothing yet."}
				</p>
			)}
			<div className="settings-box keys-list row-sized">
				{list.map((action) => (
					<KeyRow
						key={action.id}
						action={action}
						said={byKey !== null || text.trim() !== ""}
						changed={own[action.id] !== undefined}
						open={open === action.id}
						onOpen={(to) => setOpen(to ? action.id : null)}
						onSet={(keys, taken) => set(action, keys, taken)}
						onReset={() => reset(action)}
					/>
				))}
				{list.length === 0 && !byKey && (
					<p className="settings-note">
						{byKey === ""
							? "Press any key, with Ctrl, Alt or Shift if you like. Esc stops."
							: "No action is called that."}
					</p>
				)}
				{more > 0 && (
					<button type="button" className="keys-more" onClick={() => setWhole(true)}>
						{more} more in {PLACES.find(([id]) => id === place)?.[1]}
						<Icon name="chevron" size={12} />
					</button>
				)}
			</div>
		</>
	);
}

function KeyRow({
	action,
	said,
	changed,
	open,
	onOpen,
	onSet,
	onReset,
}: {
	action: Action;
	/** Where it is, for a list of several places. */
	said: boolean;
	changed: boolean;
	open: boolean;
	onOpen: (open: boolean) => void;
	onSet: (keys: readonly Key[], taken?: readonly Action[]) => void;
	onReset: () => void;
}) {
	const keys = keysNow(action);
	const where = PLACES.find(([id]) => id === action.where)?.[1] ?? "Docs";
	const instead = insteadOf(action, isMac());
	return (
		<div className="keys-item">
			<div className="keys-row">
				<Icon name={action.icon} size={16} />
				<span className="keys-name">
					<b>{action.name}</b>
					{(said || instead) && (
						<small>{[said && where, instead].filter(Boolean).join(" · ")}</small>
					)}
				</span>
				{changed && (
					<button
						type="button"
						className="tb icon-only keys-reset"
						title="As it was"
						aria-label={`Reset ${action.name}`}
						onClick={onReset}
					>
						<Icon name="undo" size={14} />
					</button>
				)}
				{action.held ? (
					<span className="keys-held" title="Held, and not changed here">
						{keys.map((key) => (
							<Caps key={key} written={key} />
						))}
					</span>
				) : (
					<button
						type="button"
						className="keys-key"
						aria-expanded={open}
						aria-label={`${action.name}: ${keys.length > 0 ? keys.join(" or ") : "no key"}. Change`}
						title="Change it"
						onClick={() => onOpen(!open)}
					>
						{keys.length > 0 ? <Caps written={keys[0]} /> : <span>Add a key</span>}
					</button>
				)}
			</div>
			{open && <Change action={action} onSet={onSet} onBack={() => onOpen(false)} />}
		</div>
	);
}

const MODS = ["Ctrl", "Alt", "Shift"];
/** For whoever would rather choose a key than press it. */
const PICK = [
	..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
	...[1, 2, 3, 4, 6, 7, 8, 9, 10].map((n) => `F${n}`),
	"Enter",
	"Space",
	"Del",
	"Backspace",
	"Home",
	"End",
	..."[],./-=",
	...[..."0123456789.+-"].map((key) => `Num ${key}`),
];

/** A new key for an action: pressed, or put together from a list. */
function Change({
	action,
	onSet,
	onBack,
}: {
	action: Action;
	onSet: (keys: readonly Key[], taken?: readonly Action[]) => void;
	onBack: () => void;
}) {
	const { hand } = useRowScreen();
	const [key, setKey] = useState<Key | null>(null);
	const [held, setHeld] = useState<string[]>([]);
	const [choosing, setChoosing] = useState(hand === "touch");
	const [mods, setMods] = useState<string[]>([]);
	const box = useRef<HTMLButtonElement>(null);
	useEffect(() => box.current?.focus(), []);

	const take = (one: Key) => {
		if (!keptByBrowser(one, isMac()) && takenBy(action, one).length === 0) return onSet([one]);
		setKey(one);
	};
	const kept = key && keptByBrowser(key, isMac());
	const taken = key && !kept ? takenBy(action, key) : [];
	const flies = taken.some((one) => one.held);

	return (
		<div className="keys-change">
			{key === null && !choosing && (
				<button
					ref={box}
					type="button"
					className="keys-press"
					aria-label={`Press the new key for ${action.name}. Escape leaves it`}
					onBlur={() => setHeld([])}
					onKeyDown={(e) => {
						if (e.key === "Tab" && !e.ctrlKey) return;
						e.preventDefault();
						e.stopPropagation();
						if (e.key === "Escape") return onBack();
						const one = writtenKey(e.nativeEvent);
						if (one) return take(one);
						setHeld(MODS.filter((_, i) => [e.ctrlKey || e.metaKey, e.altKey, e.shiftKey][i]));
					}}
					onKeyUp={(e) => {
						e.stopPropagation();
						setHeld([]);
					}}
				>
					{held.length > 0 ? (
						<>
							<Caps written={held.join("+")} /> and…
						</>
					) : (
						"Press the new key"
					)}
				</button>
			)}
			{key === null && choosing && (
				<div className="keys-choose">
					{/* biome-ignore lint/a11y/useSemanticElements: a fieldset is laid out as a block of its own. */}
					<div className="segmented" role="group" aria-label="Held with it">
						{MODS.map((mod) => (
							<button
								key={mod}
								type="button"
								className={cx(mods.includes(mod) && "on")}
								aria-pressed={mods.includes(mod)}
								onClick={() => setMods(MODS.filter((one) => (one === mod) !== mods.includes(one)))}
							>
								{mod}
							</button>
						))}
					</div>
					<select
						className="tb"
						aria-label="The key"
						value=""
						onChange={(e) => take([...mods, e.target.value].join("+"))}
					>
						<option value="" disabled>
							Key
						</option>
						{PICK.map((one) => (
							<option key={one}>{one}</option>
						))}
					</select>
				</div>
			)}
			{key !== null && (
				<p className="keys-clash" role="alert">
					<Icon name="warning" size={16} />
					<Caps written={key} />
					<span>
						{kept ? (
							<>is the browser’s: it {kept}.</>
						) : (
							<>
								is <b>{taken.map((one) => one.name).join(" and ")}</b>
								{WHERE_SAID[taken[0].where] && ` ${WHERE_SAID[taken[0].where]}`}.
							</>
						)}
					</span>
				</p>
			)}
			<div className="keys-acts">
				{key === null ? (
					<>
						<button type="button" className="tb keys-quiet" onClick={() => setChoosing(!choosing)}>
							{choosing ? "Press it instead" : "Choose from a list"}
						</button>
						{keysNow(action).length > 0 && (
							<button type="button" className="tb keys-quiet" onClick={() => onSet([])}>
								No key
							</button>
						)}
					</>
				) : (
					<button type="button" className="tb" onClick={() => setKey(null)}>
						Another key
					</button>
				)}
				<span className="keys-gap" />
				<button type="button" className="tb" onClick={onBack}>
					Cancel
				</button>
				{key !== null && !kept && !flies && (
					<button type="button" className="tb primary" onClick={() => onSet([key], taken)}>
						Use it here
					</button>
				)}
			</div>
		</div>
	);
}

function Choice<T extends string>({
	of,
	value,
	onChange,
}: {
	of: readonly (readonly [T, string])[];
	value: T;
	onChange: (to: T) => void;
}): ReactNode {
	return (
		<div className="segmented">
			{of.map(([id, label]) => (
				<button
					key={id}
					type="button"
					className={cx(value === id && "on")}
					aria-pressed={value === id}
					onClick={() => onChange(id)}
				>
					{label}
				</button>
			))}
		</div>
	);
}

/** What the keys and the mouse's buttons match of what somebody knows. */
export function KeysMatch() {
	const { match, hands } = useBound();
	const { help } = WORDS.keysMatch;
	const said = match ? MATCHES[match].says : help;
	return (
		<Row
			{...rowOf("keysMatch", WORDS.keysMatch)}
			help={hands === "both" ? said : "One hand's keys go before these. The mouse still matches."}
		>
			<select
				className="tb"
				aria-label="Which shortcuts match your background"
				value={match ?? ""}
				onChange={(e) => {
					setBound({ match: isMatch(e.target.value) ? e.target.value : null });
					noteChanged("keysMatch");
				}}
			>
				<option value="">Roswaal</option>
				{(Object.keys(MATCHES) as MatchId[]).map((id) => (
					<option key={id} value={id}>
						{MATCHES[id].name}
					</option>
				))}
			</select>
		</Row>
	);
}

/** Which hand is on the keyboard, and keys pressed one at a time. */
export function KeysHands() {
	const { hands, oneAtATime } = useBound();
	const [said, setSaid] = useState("");
	return (
		<>
			<Row {...rowOf("keysHands", WORDS.keysHands)}>
				<Choice
					of={[
						["both", "Both"],
						["left", "Left"],
						["right", "Right"],
					]}
					value={hands}
					onChange={(to) => {
						setBound({ hands: to });
						noteChanged("keysHands");
						setSaid(to === "both" ? "Keys for both hands." : `Every key is under your ${to} hand.`);
					}}
				/>
			</Row>
			<Row {...rowOf("keysOneAtATime", WORDS.keysOneAtATime)}>
				<Toggle
					on={oneAtATime}
					label={oneAtATime ? "On" : "Off"}
					onChange={(on) => {
						setBound({ oneAtATime: on });
						noteChanged("keysOneAtATime");
					}}
				/>
			</Row>
			<Said said={said} />
		</>
	);
}

export function KeysLayout() {
	const { layout } = useBound();
	const found = layoutFound();
	return (
		<Row {...rowOf("keysLayout", WORDS.keysLayout)}>
			<select
				className="tb"
				aria-label="Keyboard layout"
				value={layout ?? ""}
				onChange={(e) => {
					setBound({ layout: e.target.value || null });
					noteChanged("keysLayout");
				}}
			>
				<option value="">Automatic{found ? `: ${LAYOUTS[found].name}` : ""}</option>
				{(Object.keys(LAYOUTS) as LayoutId[]).map((id) => (
					<option key={id} value={id}>
						{LAYOUTS[id].name}
					</option>
				))}
			</select>
		</Row>
	);
}

/** One's own keys as a file, and all of them put back. */
export function KeysFile() {
	const { own } = useBound();
	const [said, setSaid] = useState("");
	const file = useRef<HTMLInputElement>(null);
	const changed = Object.keys(own).length;
	const open = async (from: File) => {
		const read = openedFile(await from.text(), (id) => actionOf(id) !== undefined);
		if (!read) return setSaid("That is not a file of keys. Nothing changed.");
		setBound({ hands: read.hands, match: read.match, own: read.own });
		noteChanged("keysFile");
		const n = Object.keys(read.own).length;
		setSaid(
			`${n === 1 ? "1 key" : `${n} keys`} read.${
				read.left > 0
					? ` ${read.left} left out: this Roswaal has no such ${read.left === 1 ? "action" : "actions"}.`
					: ""
			}`,
		);
	};
	return (
		<>
			<Row
				{...rowOf("keysFile", WORDS.keysFile)}
				label={changed === 0 ? "None changed" : `${changed} changed`}
				words={[WORDS.keysFile.title, ...WORDS.keysFile.words]}
			>
				<div className="keys-files">
					<button
						type="button"
						className="tb"
						onClick={() =>
							download(new Blob([boundFile()], { type: "application/json" }), "roswaal-keys.json")
						}
					>
						Save…
					</button>
					<button type="button" className="tb" onClick={() => file.current?.click()}>
						Open…
					</button>
					<button
						type="button"
						className="tb"
						disabled={changed === 0}
						onClick={() => {
							setBound({ own: {} });
							noteChanged("keysFile");
							setSaid("Every key is as it was.");
						}}
					>
						Reset all
					</button>
					<input
						ref={file}
						type="file"
						accept=".json,application/json"
						hidden
						onChange={(e) => {
							const from = e.target.files?.[0];
							e.target.value = "";
							if (from) void open(from);
						}}
					/>
				</div>
			</Row>
			<Said said={said} />
		</>
	);
}

/** Shift, Ctrl or Alt let go of and waiting for its key, said while it does. */
export function WaitingKeys() {
	const waiting = useSyncExternalStore(onWaiting, waitingNow, waitingNow);
	if (waiting.length === 0) return null;
	const caps = MODS.filter((mod) => waiting.some((one) => one === mod.toLowerCase()));
	return (
		<div className="waiting" role="status">
			<Caps written={caps.join("+")} /> and…
		</div>
	);
}
