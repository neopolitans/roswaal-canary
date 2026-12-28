/**
 * A project's tags, given and taken off: Roswaal's own three to turn on, words
 * of one's own to add, and those used on other projects to pick from. In a
 * window of its own, opened from a project's tile.
 */

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { errorMessage } from "../core/errorMessage.js";
import {
	cleanTag,
	cleanTags,
	hasTag,
	isMade,
	MADE_TAGS,
	type PictureTag,
	TAG_LONGEST,
	TAGS_MOST,
} from "../core/projectTags.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { TAG_ICON } from "./ProjectTile.jsx";

/** How many of the words used elsewhere are offered. */
const OFFERED = 6;

/** Another tag beside those there, or why not. */
export function addedTag(
	tags: readonly string[],
	typed: string,
): { tags: string[]; said: string } | { said: string } {
	const tag = cleanTag(typed);
	if (tag === null) return { said: "" };
	const there = tags.find((one) => one.toLowerCase() === tag.toLowerCase());
	if (there) return { said: `It has ${there} already.` };
	if (tags.length >= TAGS_MOST)
		return { said: `${TAGS_MOST} tags are the most a project can have.` };
	return { tags: cleanTags([...tags, tag]), said: `Added ${tag}.` };
}

export function TagEditor({
	tags,
	others = [],
	seen = [],
	onChange,
}: {
	tags: readonly string[];
	/** Words used on other projects, the most used first. */
	others?: readonly string[];
	/** Which of Roswaal's own could be said of it, going by what is in it. */
	seen?: readonly string[];
	onChange: (tags: string[]) => void;
}) {
	const [typed, setTyped] = useState("");
	const [said, setSaid] = useState("");
	const field = useRef<HTMLInputElement>(null);
	const id = useId();
	const change = (next: string[], word: string) => {
		setSaid(word);
		onChange(next);
	};
	const add = (word: string) => {
		const next = addedTag(tags, word);
		if ("tags" in next) change(next.tags, next.said);
		else setSaid(next.said);
		return "tags" in next;
	};
	const take = (tag: string) =>
		change(
			tags.filter((one) => one !== tag),
			`Took ${tag} off.`,
		);
	const enter = () => {
		if (cleanTag(typed) === null) return;
		if (add(typed) || hasTag(tags, cleanTag(typed) ?? "")) setTyped("");
	};
	const own = tags.filter((one) => !isMade(one));
	const offered = others.filter((one) => !isMade(one) && !hasTag(tags, one)).slice(0, OFFERED);
	const hint = seen.find((one) => !hasTag(tags, one));
	return (
		<div className="tag-editor">
			<div role="group" aria-labelledby={`${id}-made`}>
				<h4 id={`${id}-made`}>Made with</h4>
				<div className="tag-row">
					{MADE_TAGS.map((tag) => {
						const on = hasTag(tags, tag);
						const kind = tag.toLowerCase() as PictureTag["id"];
						return (
							<button
								key={tag}
								type="button"
								className={cx("tag-chip", on && "on")}
								aria-pressed={on}
								onClick={() => (on ? take(tag) : add(tag))}
							>
								<Icon name={TAG_ICON[kind]} size={14} />
								{tag}
								{on && <Icon name="check" size={13} />}
							</button>
						);
					})}
				</div>
				{hint && <p className="tag-hint">There are sketches in here, if you want to tag {hint}.</p>}
			</div>
			<div role="group" aria-labelledby={`${id}-own`}>
				<h4 id={`${id}-own`}>Your own words</h4>
				<div className="tag-row">
					{own.map((tag) => (
						<button
							key={tag}
							type="button"
							className="tag-chip on"
							title={`Take ${tag} off`}
							aria-label={`Take ${tag} off`}
							onClick={() => {
								take(tag);
								field.current?.focus({ preventScroll: true });
							}}
						>
							{tag}
							<Icon name="close" size={12} />
						</button>
					))}
					<form
						className="tag-add"
						onSubmit={(e) => {
							e.preventDefault();
							enter();
						}}
					>
						<input
							ref={field}
							value={typed}
							placeholder="Add a tag"
							aria-label="Add a tag"
							maxLength={TAG_LONGEST}
							enterKeyHint="done"
							autoComplete="off"
							onChange={(e) => setTyped(e.target.value)}
							onKeyDown={(e: KeyboardEvent) => {
								if (e.key !== ",") return;
								e.preventDefault();
								enter();
							}}
						/>
						{cleanTag(typed) !== null && (
							<button type="submit" className="tb">
								Add
							</button>
						)}
					</form>
				</div>
			</div>
			{offered.length > 0 && (
				<div role="group" aria-labelledby={`${id}-used`}>
					<h4 id={`${id}-used`}>On your other projects</h4>
					<div className="tag-row">
						{offered.map((tag) => (
							<button key={tag} type="button" className="tag-chip" onClick={() => add(tag)}>
								<Icon name="plus" size={12} />
								{tag}
							</button>
						))}
					</div>
				</div>
			)}
			<p className="tag-said" role="status">
				{said}
			</p>
		</div>
	);
}

/** The window: the project's picture and name, and its tags, each kept as it is pressed. */
export function TagsWindow({
	name,
	note,
	picture,
	tags: given,
	others,
	seen,
	opener,
	onSave,
	onClose,
}: {
	name: string;
	note?: string;
	picture?: string;
	tags: readonly string[];
	others?: readonly string[];
	/** Asks what Roswaal's own tags could be said of it. */
	seen?: () => Promise<string[]>;
	/** The button the menu it was picked from hangs on, for focus to go back to. */
	opener?: HTMLElement | null;
	/** Keeps the tags, and answers with those it now has. */
	onSave: (tags: string[]) => Promise<readonly string[]>;
	onClose: () => void;
}) {
	const [tags, setTags] = useState<readonly string[]>(given);
	const [trouble, setTrouble] = useState<ReactNode>(null);
	const [hints, setHints] = useState<string[]>([]);
	const sheet = useRef<HTMLDivElement>(null);
	// One save at a time and the last wins, so what is kept is what is seen.
	const kept = useRef<readonly string[]>(given);
	const wanted = useRef<string[] | null>(null);
	const saving = useRef(false);
	const save = async (next: string[]) => {
		setTags(next);
		wanted.current = next;
		if (saving.current) return;
		saving.current = true;
		try {
			while (wanted.current) {
				const now = wanted.current;
				wanted.current = null;
				kept.current = await onSave(now);
			}
			setTrouble(null);
		} catch (err) {
			wanted.current = null;
			setTags(kept.current);
			setTrouble(`The tags were not kept. ${errorMessage(err)}`);
		} finally {
			saving.current = false;
		}
	};
	const ask = useRef(seen);
	const from = useRef(opener);
	useEffect(() => {
		let live = true;
		ask.current?.().then(
			(found) => live && setHints(found),
			() => {
				// Only an offer: without an answer there is none.
			},
		);
		// Focus comes in, and goes back to what opened it.
		const back = from.current;
		sheet.current?.focus({ preventScroll: true });
		return () => {
			live = false;
			if (back?.isConnected) back.focus({ preventScroll: true });
		};
	}, []);
	return (
		<div
			className="example-scrim"
			onPointerDown={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div
				ref={sheet}
				className="example-sheet tags-window"
				role="dialog"
				aria-modal="true"
				aria-label={`Tags on ${name}`}
				tabIndex={-1}
				onKeyDown={staysInside}
			>
				{picture && (
					<div className="example-picture" style={{ backgroundImage: `url("${picture}")` }} />
				)}
				<div className="example-text">
					<h3>{name}</h3>
					{note && <p className="tags-when">{note}</p>}
					<TagEditor
						tags={tags}
						others={others}
						seen={hints}
						onChange={(next) => void save(next)}
					/>
					{trouble !== null && <p className="intro-trouble">{trouble}</p>}
					<p className="tags-travel">Tags are kept in the project, and go with it.</p>
					<div className="example-foot">
						<button type="button" className="tb primary" onClick={onClose}>
							Done
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}

/** Tab goes round inside the window, as in any dialog. */
function staysInside(e: KeyboardEvent<HTMLElement>): void {
	if (e.key !== "Tab") return;
	const stops = [...e.currentTarget.querySelectorAll<HTMLElement>("button, input")].filter(
		(el) => !el.matches(":disabled") && el.offsetParent !== null,
	);
	const [first, last] = [stops[0], stops[stops.length - 1]];
	const at = document.activeElement;
	const leaves = e.shiftKey ? at === first || at === e.currentTarget : at === last;
	if (!leaves) return;
	e.preventDefault();
	(e.shiftKey ? last : first)?.focus();
}
