/**
 * What the gradient and curve editors share: the value while it changes, the
 * press that drags a keypoint, the number fields, and the row that steps
 * through the keypoints, adds one and deletes one.
 *
 * ## Giving changes back
 *
 * An editor is given a value and hands changes to two callbacks: `onChange`
 * with every step of a drag, for a picture that follows it, and `onCommit`
 * once, when the change is done -- let go, typed, pressed, or a held key
 * released -- which is what is written and undone. A drag that ends where it
 * began, or is cancelled, hands the value it was given to `onChange` and
 * commits nothing. The owner gives the new value back as `value`.
 */

import {
	type KeyboardEvent,
	type PointerEvent as ReactPointerEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { MOST_KEYS } from "../core/rbx/sequenceRules.js";
import { withKey } from "./actions/keys.js";
import { Icon } from "./icons.jsx";
import { type Changed, isEnd, type Key, sameKeys, shortNumber } from "./sequenceMath.js";

/** How a change was made, for its undo: at once, or by keys, whose runs are one. */
export type SequenceHow = "once" | "keys";

export interface SequenceEditorProps<K extends Key> {
	/** The keypoints: 2 to 20, the ends at 0 and 1, in order of time. */
	value: readonly K[];
	/** What Reset goes to; no Reset without one. */
	initial?: readonly K[];
	/** What is edited, for screen readers: "Color". */
	label: string;
	/** Every step of a change, as it is made. */
	onChange?: (keys: K[]) => void;
	/** The change done, once. */
	onCommit: (keys: K[], how: SequenceHow) => void;
}

export interface Editing<K extends Key> {
	/** The keypoints to draw: the value, or the change under way. */
	keys: readonly K[];
	/**
	 * `keys` as of now, with a change made since they were drawn: a field
	 * left as the picture is pressed hands its number on first.
	 */
	read: () => readonly K[];
	/** The keypoint picked. */
	at: number;
	pick: (i: number) => void;
	/** One step of a change under way. */
	show: (next: Changed<K>) => void;
	/** The change done, and handed on where it changed anything. */
	commit: (next: Changed<K>) => void;
	/** A step made by a key: done when the key is let go. */
	nudge: (next: Changed<K>) => void;
	/** Lets go of what the keys changed: on key up, and as the editor loses the focus. */
	settle: () => void;
	/** The change under way let go of: the value as it was. */
	cancel: () => void;
}

export function useSequence<K extends Key>({
	value,
	onChange,
	onCommit,
}: Pick<SequenceEditorProps<K>, "value" | "onChange" | "onCommit">): Editing<K> {
	const [live, setLive] = useState<K[] | null>(null);
	const [picked, setPicked] = useState(0);
	const now = useRef({ value, onChange, onCommit });
	now.current = { value, onChange, onCommit };
	/** What held keys have made of the value and not yet handed on. */
	const held = useRef<K[] | null>(null);

	const latest = useRef<readonly K[]>(value);
	latest.current = live ?? value;

	/** The keypoint picked before the change under way, which it goes back to if that is let go of. */
	const before = useRef<number | null>(null);
	const at = useRef(picked);
	at.current = picked;

	const show = useCallback((next: Changed<K>) => {
		before.current ??= at.current;
		latest.current = next.keys;
		setLive(next.keys);
		setPicked(next.at);
		now.current.onChange?.(next.keys);
	}, []);
	const finish = useCallback((keys: K[], how: SequenceHow) => {
		held.current = null;
		before.current = null;
		latest.current = keys;
		setLive(null);
		if (sameKeys(keys, now.current.value)) now.current.onChange?.([...now.current.value]);
		else now.current.onCommit(keys, how);
	}, []);
	const commit = useCallback(
		(next: Changed<K>) => {
			setPicked(next.at);
			finish(next.keys, "once");
		},
		[finish],
	);
	const nudge = useCallback(
		(next: Changed<K>) => {
			held.current = next.keys;
			show(next);
		},
		[show],
	);
	const settle = useCallback(() => {
		if (held.current) finish(held.current, "keys");
	}, [finish]);
	const cancel = useCallback(() => {
		held.current = null;
		latest.current = now.current.value;
		setLive(null);
		if (before.current !== null) setPicked(before.current);
		before.current = null;
		now.current.onChange?.([...now.current.value]);
	}, []);
	// Closed with a key still down: what it changed is kept.
	useEffect(
		() => () => {
			if (held.current && !sameKeys(held.current, now.current.value))
				now.current.onCommit(held.current, "keys");
		},
		[],
	);

	const keys = live ?? value;
	return {
		keys,
		read: () => latest.current,
		at: Math.min(picked, keys.length - 1),
		pick: setPicked,
		show,
		commit,
		nudge,
		settle,
		cancel,
	};
}

/** A press being dragged: `move` for every place it goes, then one of `up` and `cancel`. */
export interface Press {
	move: (e: PointerEvent) => void;
	/** `moved`: it was dragged, not only pressed. */
	up: (moved: boolean) => void;
	cancel: () => void;
}

/** How far a press goes before it is a drag, in pixels: a finger rolls as it lands. */
const SLOP = { mouse: 2, touch: 6 } as const;

/**
 * Follows a press wherever it goes until it ends, by the pointer's own
 * events on the window: what was pressed may be drawn anew, or in another
 * place in the list, before it is let go. Escape cancels it.
 */
export function usePress(): (e: ReactPointerEvent, press: Press) => void {
	const end = useRef<(() => void) | null>(null);
	useEffect(() => () => end.current?.(), []);
	return useCallback((e, press) => {
		end.current?.();
		const id = e.pointerId;
		const [x, y] = [e.clientX, e.clientY];
		const slop = e.pointerType === "mouse" ? SLOP.mouse : SLOP.touch;
		let moved = false;
		const over = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("pointercancel", lost);
			window.removeEventListener("keydown", key, true);
			end.current = null;
		};
		const move = (m: PointerEvent) => {
			if (m.pointerId !== id) return;
			if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < slop) return;
			moved = true;
			press.move(m);
		};
		const up = (u: PointerEvent) => {
			if (u.pointerId !== id) return;
			over();
			press.up(moved);
		};
		const cancel = () => {
			over();
			press.cancel();
		};
		const lost = (c: PointerEvent) => {
			if (c.pointerId === id) cancel();
		};
		const key = (k: globalThis.KeyboardEvent) => {
			if (k.key !== "Escape") return;
			k.preventDefault();
			k.stopPropagation();
			cancel();
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		window.addEventListener("pointercancel", lost);
		window.addEventListener("keydown", key, true);
		end.current = cancel;
	}, []);
}

/** How much of a drag counts: a tenth with Shift, as Properties' sliders have it. */
export const FINE = 0.1;

/** Has a field being typed in hand its number on, before the picture is pressed. */
export function leaveField(): void {
	const on = document.activeElement;
	if (on instanceof HTMLInputElement) on.blur();
}

/** The keys that change nothing by themselves: what they are held with is still to come. */
export const isModifier = (key: string): boolean =>
	key === "Shift" || key === "Control" || key === "Alt" || key === "Meta";

/** The number `text` is, a comma taken for a point; null for anything else. */
export function numberOf(text: string): number | null {
	const t = text.trim().replace(",", ".");
	const n = Number(t);
	return t === "" || !Number.isFinite(n) ? null : n;
}

/**
 * A number typed: Enter or leaving it hands it on, Escape puts it back. What
 * is not a number is put back too. Shown short, and left alone it hands on
 * nothing, so a value with more digits than are shown keeps them.
 */
export function NumberField({
	label,
	name,
	value,
	disabled = false,
	negative = false,
	onEnter,
	className,
}: {
	/** Over the field; none for one named by where it is. */
	label?: string;
	/** For screen readers. */
	name: string;
	value: number;
	disabled?: boolean;
	/** It may be below 0: a phone's number keys have no minus. */
	negative?: boolean;
	onEnter: (n: number) => void;
	className?: string;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const text = shortNumber(value);
	const finish = () => {
		const typed = draft === null || draft.trim() === text ? null : numberOf(draft);
		setDraft(null);
		if (typed !== null) onEnter(typed);
	};
	const field = (
		<input
			className={`tb seq-input${className ? ` ${className}` : ""}`}
			value={draft ?? text}
			disabled={disabled}
			inputMode={negative ? "text" : "decimal"}
			enterKeyHint="done"
			spellCheck={false}
			autoComplete="off"
			aria-label={name}
			onFocus={(e) => e.currentTarget.select()}
			onChange={(e) => setDraft(e.currentTarget.value)}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					finish();
					e.currentTarget.select();
				} else if (e.key === "Escape" && draft !== null) {
					// The field's own: the editor closes at the next.
					e.stopPropagation();
					setDraft(null);
				}
			}}
			onBlur={finish}
		/>
	);
	if (!label) return field;
	return (
		<label className="seq-field">
			<span>{label}</span>
			{field}
		</label>
	);
}

/**
 * The row under the picture: which keypoint is picked, the ones before and
 * after it, Add and Delete. What a finger cannot pick apart, it steps to.
 */
export function KeyRow({
	what,
	keys,
	at,
	onPick,
	onAdd,
	onDelete,
}: {
	/** What a keypoint is called here: "Stop", "Point". */
	what: string;
	keys: readonly Key[];
	at: number;
	onPick: (i: number) => void;
	onAdd: () => void;
	onDelete: () => void;
}) {
	const full = keys.length >= MOST_KEYS;
	const end = isEnd(keys, at);
	const lower = what.toLowerCase();
	return (
		<div className="seq-row">
			<span className="seq-step">
				<button
					type="button"
					className="tb icon-only"
					disabled={at === 0}
					title={`Previous ${lower}`}
					aria-label={`Previous ${lower}`}
					onClick={() => onPick(at - 1)}
				>
					<Icon name="chevron" size={14} rotate={90} />
				</button>
				<span className="seq-count" aria-live="polite">
					{what} {at + 1} of {keys.length}
				</span>
				<button
					type="button"
					className="tb icon-only"
					disabled={at === keys.length - 1}
					title={`Next ${lower}`}
					aria-label={`Next ${lower}`}
					onClick={() => onPick(at + 1)}
				>
					<Icon name="chevron" size={14} rotate={-90} />
				</button>
			</span>
			<button
				type="button"
				className="tb"
				disabled={full}
				title={full ? `${MOST_KEYS} at most` : `Add a ${lower}`}
				onClick={onAdd}
			>
				Add
			</button>
			<button
				type="button"
				className="tb"
				disabled={end}
				title={end ? "The ends stay" : withKey(`Delete this ${lower}`, "Del")}
				onClick={onDelete}
			>
				Delete
			</button>
		</div>
	);
}

/** The presses a keypoint takes that both editors read alike; true where it was one. */
export function commonKeys(
	e: KeyboardEvent,
	{
		last,
		at,
		pick,
		remove,
	}: { last: number; at: number; pick: (i: number) => void; remove: () => void },
): boolean {
	if (e.key === "Delete" || e.key === "Backspace") remove();
	else if (e.key === "Home") pick(0);
	else if (e.key === "End") pick(last);
	else if (e.key === "PageUp") pick(Math.max(0, at - 1));
	else if (e.key === "PageDown") pick(Math.min(last, at + 1));
	else return false;
	return true;
}
