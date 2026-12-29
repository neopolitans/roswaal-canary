/**
 * A project's note, and its tags given and taken off: Roswaal's own three to
 * turn on, words of one's own to add, and those used on other projects to pick
 * from. In a window of its own, opened from a project's tile.
 */

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { errorMessage } from "../core/errorMessage.js";
import { type AboutChange, NOTE_LONGEST, type ProjectAbout } from "../core/projectAbout.js";
import {
	cleanTag,
	cleanTags,
	hasTag,
	isRoswaals,
	LEGENDARY,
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
	const own = tags.filter((one) => !isRoswaals(one));
	const offered = others.filter((one) => !isRoswaals(one) && !hasTag(tags, one)).slice(0, OFFERED);
	const legendary = hasTag(tags, LEGENDARY);
	// It shines once, as it is given: not on a project that has it as the window opens.
	const [given, setGiven] = useState(false);
	const hint = seen.find((one) => !hasTag(tags, one));
	return (
		<div className="tag-editor">
			<div role="group" aria-labelledby={`${id}-made`}>
				<h4 id={`${id}-made`}>Roswaal’s tags</h4>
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
					<button
						type="button"
						className={cx("tag-chip legendary", legendary && "on", legendary && given && "given")}
						aria-pressed={legendary}
						onClick={() => {
							setGiven(!legendary);
							if (legendary) take(LEGENDARY);
							else add(LEGENDARY);
						}}
					>
						<Icon name="star" size={14} />
						{LEGENDARY}
						{legendary && <Icon name="check" size={13} />}
					</button>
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

/** How long after the last letter a note is kept. */
const NOTE_SETTLES = 600;
/** How near its end the note says how much room is left. */
const NOTE_NEAR_END = 60;

/**
 * The window: the project's picture and name, its note and its tags, each kept
 * as it is written or pressed.
 */
export function AboutWindow({
	name,
	when,
	picture,
	about: given,
	others,
	seen,
	opener,
	onSave,
	onClose,
}: {
	name: string;
	/** When it was opened last. */
	when?: string;
	picture?: string;
	about: ProjectAbout;
	/** Words used on other projects, for tags. */
	others?: readonly string[];
	/** Asks what Roswaal's own tags could be said of it. */
	seen?: () => Promise<string[]>;
	/** The button the menu it was picked from hangs on, for focus to go back to. */
	opener?: HTMLElement | null;
	/** Keeps what changed, and answers with what the project now has. */
	onSave: (change: AboutChange) => Promise<ProjectAbout>;
	onClose: () => void;
}) {
	const [tags, setTags] = useState<readonly string[]>(given.tags);
	const [note, setNote] = useState(given.note);
	const [trouble, setTrouble] = useState<string | null>(null);
	const [hints, setHints] = useState<string[]>([]);
	const sheet = useRef<HTMLDivElement>(null);
	const id = useId();
	const keep = useRef(onSave);
	keep.current = onSave;
	// One save at a time and the last wins, so what is kept is what is seen.
	const [saver] = useState(() => {
		let wanted: AboutChange | null = null;
		let going: Promise<boolean> | null = null;
		let timer: number | undefined;
		/** Keeps all that is waiting; false where it could not be, which then waits on. */
		const flush = (): Promise<boolean> => {
			window.clearTimeout(timer);
			going ??= (async () => {
				while (wanted) {
					const now: AboutChange = wanted;
					wanted = null;
					try {
						await keep.current(now);
					} catch (err) {
						wanted = { ...now, ...(wanted as AboutChange | null) };
						setTrouble(`This was not kept. ${errorMessage(err)}`);
						return false;
					}
				}
				setTrouble(null);
				return true;
			})().finally(() => {
				going = null;
			});
			return going;
		};
		return {
			flush,
			save(change: AboutChange, settle = 0) {
				wanted = { ...wanted, ...change };
				window.clearTimeout(timer);
				if (settle > 0) timer = window.setTimeout(() => void flush(), settle);
				else void flush();
			},
		};
	});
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
			// However it is closed, the last letters are kept.
			void saver.flush();
			if (back?.isConnected) back.focus({ preventScroll: true });
		};
	}, [saver]);
	/** Closes once all is kept. What cannot be is said, and a second press closes all the same. */
	const done = async () => {
		if (trouble !== null || (await saver.flush())) onClose();
	};
	const left = NOTE_LONGEST - [...note].length;
	return (
		<div
			className="example-scrim"
			onPointerDown={(e) => {
				if (e.target === e.currentTarget) void done();
			}}
		>
			<div
				ref={sheet}
				className="example-sheet tags-window"
				role="dialog"
				aria-modal="true"
				aria-label={`Note and tags on ${name}`}
				tabIndex={-1}
				onKeyDown={staysInside}
			>
				{picture && (
					<div className="example-picture" style={{ backgroundImage: `url("${picture}")` }} />
				)}
				<div className="example-text">
					<h3>{name}</h3>
					{when && <p className="tags-when">{when}</p>}
					<label className="project-note" htmlFor={`${id}-note`}>
						Note
					</label>
					<textarea
						id={`${id}-note`}
						className="project-note-field"
						rows={4}
						value={note}
						maxLength={NOTE_LONGEST}
						placeholder="What is it, and where did you stop?"
						onChange={(e) => {
							setNote(e.target.value);
							saver.save({ note: e.target.value }, NOTE_SETTLES);
						}}
						onBlur={() => void saver.flush()}
					/>
					{left <= NOTE_NEAR_END && (
						<p className="tag-hint">{left > 0 ? `Room for ${left} more` : "It is full"}</p>
					)}
					<TagEditor
						tags={tags}
						others={others}
						seen={hints}
						onChange={(next) => {
							setTags(next);
							saver.save({ tags: next });
						}}
					/>
					{trouble !== null && (
						<p className="intro-trouble" role="alert">
							{trouble}
						</p>
					)}
					<p className="tags-travel">
						Both are kept in the project. Whoever you give it to can read them.
					</p>
					<div className="example-foot">
						<button type="button" className="tb primary" onClick={() => void done()}>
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
	const stops = [
		...e.currentTarget.querySelectorAll<HTMLElement>("button, input, textarea"),
	].filter((el) => !el.matches(":disabled") && el.offsetParent !== null);
	const [first, last] = [stops[0], stops[stops.length - 1]];
	const at = document.activeElement;
	const leaves = e.shiftKey ? at === first || at === e.currentTarget : at === last;
	if (!leaves) return;
	e.preventDefault();
	(e.shiftKey ? last : first)?.focus();
}
