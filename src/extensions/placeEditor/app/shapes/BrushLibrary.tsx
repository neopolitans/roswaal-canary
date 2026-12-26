/**
 * The brushes to draw with, a set at a time: those used last, the favourites,
 * Roswaal's own by what they are for, and a person's. Each is shown as it
 * draws. What there is and what is done with it is `brushHand.ts`'s.
 */

import { type ChangeEvent, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { BrushPicture } from "./BrushPicture.jsx";
import type { ShapesSession } from "./session.js";

/** The files a brush comes in. */
const FILES = ".json,.txt,application/json";
/** The most a file may be, in bytes: one larger is not read. */
const FILE_MOST = 8_000_000;

/** The set shown last, for as long as the page is open. */
let lastSet = "";

export function BrushLibrary({
	session,
	onStudio,
}: {
	session: ShapesSession;
	onStudio: () => void;
}) {
	const { brushes } = session;
	const { sets, brush } = brushes;
	const { ofPick, shapes, pick, tool } = session.getState();
	/** What is worn now: the line's own, by its name, where it is chosen for that. */
	const isOn = (one: AnyBrush) => (ofPick ? one.name === shapes[pick].brush : one.id === brush.id);
	const [name, setName] = useState(lastSet);
	const [text, setText] = useState("");
	const [pasting, setPasting] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const set = sets.find((one) => one.name === name) ?? sets[0];
	const shown = text.trim() ? brushes.find(text) : set.brushes;
	const show = (to: string) => {
		lastSet = to;
		setName(to);
		setText("");
	};
	const add = (texts: readonly string[]) => {
		if (addBrushes(session, texts) > 0) show("Mine");
	};
	const files = async (e: ChangeEvent<HTMLInputElement>) => {
		const chosen = [...(e.target.files ?? [])];
		e.target.value = "";
		add(await brushTexts(chosen));
	};
	return (
		<>
			<input
				type="search"
				className="shapes-find"
				placeholder="Search"
				aria-label="Search brushes"
				autoComplete="off"
				value={text}
				onChange={(e) => setText(e.target.value)}
			/>
			<div className="shapes-sets" role="group" aria-label="Sets of brushes">
				{sets.map((one) => (
					<button
						key={one.name}
						type="button"
						aria-pressed={!text.trim() && one === set}
						className={cx(!text.trim() && one === set && "on")}
						onClick={() => show(one.name)}
					>
						{one.name}
					</button>
				))}
			</div>
			<div className="shapes-brushes" role="group" aria-label="Brushes">
				{shown.map((one) => (
					<Card
						key={one.id}
						brush={one}
						on={isOn(one)}
						session={session}
						onAgain={ofPick || tool === "draw" ? onStudio : undefined}
					/>
				))}
				{shown.length === 0 && <p>No brush is called that.</p>}
			</div>
			{pasting && (
				<textarea
					className="shapes-paste"
					autoFocus
					rows={3}
					placeholder="Paste the brush here"
					aria-label="A brush as text"
					onChange={(e) => {
						if (!e.target.value.trim()) return;
						add([e.target.value]);
						setPasting(false);
					}}
				/>
			)}
			<div className="shapes-acts">
				<button type="button" className="tb" onClick={() => setPasting(!pasting)}>
					Paste a brush
				</button>
				<button
					type="button"
					className="tb"
					title="Or drop a brush file on the view"
					onClick={() => input.current?.click()}
				>
					Add a file
				</button>
			</div>
			<input
				ref={input}
				type="file"
				accept={FILES}
				multiple
				hidden
				onChange={(e) => void files(e)}
			/>
		</>
	);
}

function Card({
	brush,
	on,
	session,
	onAgain,
}: {
	brush: AnyBrush;
	on: boolean;
	session: ShapesSession;
	/** There where it is in use already: else it is taken. */
	onAgain?: () => void;
}) {
	const { brushes } = session;
	const liked = brushes.isLiked(brush.id);
	return (
		<div className={cx("shapes-brush", on && "on")}>
			<button
				type="button"
				className="shapes-take"
				aria-pressed={on}
				title={brush.note}
				onClick={() => {
					// The one in hand already: what there is to set of it.
					if (on && onAgain) onAgain();
					else session.takeBrush(brush.id);
				}}
			>
				<BrushPicture brush={brush} width={300} height={112} />
				<span>
					{brush.name}
					{brushes.isEdited(brush.id) && " •"}
				</span>
			</button>
			<button
				type="button"
				className="shapes-heart"
				aria-label={`Favourite ${brush.name}`}
				aria-pressed={liked}
				onClick={() => session.brushed((all) => all.like(brush.id))}
			>
				<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
					<path d="M12 20.5C6 16 3.5 12.5 3.5 9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 3.5-2.5 7-8.5 11.5z" />
				</svg>
			</button>
		</div>
	);
}

/** Adds the brushes of `texts` to a person's own, and says so. Answers how many. */
export function addBrushes(session: ShapesSession, texts: readonly string[]): number {
	const { added, said } = session.brushed((brushes) => brushes.add(texts));
	session.say(said, 9000);
	return added;
}

/** What is in brush files, as text: none for one too large or that cannot be read. */
export const brushTexts = (files: readonly File[]): Promise<string[]> =>
	Promise.all(files.map((file) => (file.size > FILE_MOST ? "" : file.text().catch(() => ""))));
