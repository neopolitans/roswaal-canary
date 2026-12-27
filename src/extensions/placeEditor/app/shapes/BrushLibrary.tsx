/**
 * The brushes to draw with. All the sets are seen at once and each is one press
 * away, with the brushes used last and the favourites over them: down the side
 * where the panel is wide, beside each other where it is not, and folded to one
 * line where it is so short that the brushes would have no room (`shelves.ts`).
 * A letter typed with the pointer on it begins a search. It opens where it was.
 * What there is and what is done with it is `brushHand.ts`'s.
 */

import {
	type ChangeEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useReducer,
	useRef,
	useState,
} from "react";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { BrushPicture } from "./BrushPicture.jsx";
import { MINE } from "./brushHand.js";
import type { ShapesSession } from "./session.js";
import {
	type Laid,
	laidOut,
	type Place,
	SIDE_FROM,
	shelfAt,
	shelvesOf,
	YOURS,
	yours,
	yoursFirst,
} from "./shelves.js";
import { isLetter, takeTyping } from "./typeAhead.js";

/** The files a brush comes in. */
const FILES = ".json,.txt,application/json";
/** The most a file may be, in bytes: one larger is not read. */
const FILE_MOST = 8_000_000;

/** Where the library was, in this browser: the set, the part of it, and how far down each was. */
const KEPT = "roswaal.shapes.shelf";
type Was = Place & { down: Record<string, number> };
let was: Was | null = null;
function wasAt(): Was {
	if (was) return was;
	was = { shelf: "", part: "", down: {} };
	try {
		const from = JSON.parse(localStorage.getItem(KEPT) ?? "null") ?? {};
		if (typeof from.shelf === "string") was.shelf = from.shelf;
		if (typeof from.part === "string") was.part = from.part;
		if (typeof from.down === "number") was.down[`${was.shelf}/${was.part}`] = from.down;
	} catch {
		// Storage that refuses, or something else's: it opens at the brush in hand.
	}
	return was;
}
function keepAt(to: Partial<Was>): void {
	was = { ...wasAt(), ...to };
	const { shelf, part, down } = was;
	try {
		localStorage.setItem(
			KEPT,
			JSON.stringify({ shelf, part, down: Math.round(down[`${shelf}/${part}`] ?? 0) }),
		);
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

/** What is round the row for files, under the brushes, in pixels. */
const ROUND = 20;

/** How the sets are laid out in the room the panel has: measured as it opens, and as that changes. */
function useLaid(count: number, open: boolean) {
	const own = useRef<HTMLDivElement>(null);
	const sets = useRef<HTMLDivElement>(null);
	const [laid, setLaid] = useState<Laid>("rows");
	const [large, setLarge] = useState(false);
	const rows = useRef<{ wide: number; row: number; high: number } | null>(null);
	const files = useRef(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: laid out anew, the sets are measured anew
	useLayoutEffect(() => {
		// Open on a short window they have the strip's place too: that room is not the brushes'.
		if (open) return;
		const el = own.current;
		const panel = el?.closest<HTMLElement>(".mode-panel");
		const around = panel?.offsetParent;
		if (!el || !panel || !around) return;
		const measure = () => {
			const list = sets.current;
			const wide = el.clientWidth;
			const row = list?.firstElementChild?.clientHeight ?? rows.current?.row ?? 28;
			// So high they are beside each other, for as long as the panel and a row are as they were.
			if (list?.dataset.laid === "rows") rows.current = { wide, row, high: list.offsetHeight };
			const was = rows.current;
			const high = was?.wide === wide && was.row === row ? was.high : null;
			const over = el.offsetTop + (el.firstElementChild?.clientHeight ?? 0);
			// The row for files counts whether it is out or not: else to fold it away would be room.
			files.current =
				panel.querySelector<HTMLElement>(".shapes-acts")?.offsetHeight ?? files.current;
			const under = files.current + ROUND;
			const room = mostHigh(panel) - over - under;
			setLarge(wide >= SIDE_FROM);
			setLaid(high === null ? "rows" : laidOut({ wide, room, count, row, rows: high }));
		};
		measure();
		const seen = new ResizeObserver(measure);
		seen.observe(around);
		seen.observe(el);
		return () => seen.disconnect();
	}, [count, laid, open]);
	return { own, sets, laid, large };
}
/** As high as the panel may be, whatever is in it. */
function mostHigh(panel: HTMLElement): number {
	const { height } = panel.style;
	panel.style.height = "9999px";
	const most = panel.offsetHeight;
	panel.style.height = height;
	return Math.min(most, (panel.offsetParent?.clientHeight ?? most) - panel.offsetTop);
}

export function BrushLibrary({
	session,
	onStudio,
}: {
	session: ShapesSession;
	onStudio: () => void;
}) {
	const { brushes } = session;
	const { brush } = brushes;
	const { ofPick, shapes, pick, tool } = session.getState();
	/** What is worn now: the line's own, by its name, where it is chosen for that. */
	const isOn = (one: AnyBrush) => (ofPick ? one.name === shapes[pick].brush : one.id === brush.id);
	const [, again] = useReducer((n: number) => n + 1, 0);
	const [text, setText] = useState("");
	const [pasting, setPasting] = useState(false);
	/** Folded to one line, the sets are open in the place of the brushes. */
	const [open, setOpen] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const find = useRef<HTMLInputElement>(null);
	const grid = useRef<HTMLDivElement>(null);
	const shelves = shelvesOf(brushes.sets);
	const place = wasAt();
	const all = yours(brushes);
	const { at, part } = shelfAt(shelves, place, brush.id);
	const mine = place.shelf === YOURS && all.length > 0;
	const found = text.trim() ? brushes.find(text) : null;
	const shown = found ?? (mine ? all : (part ?? at).brushes);
	const { own, sets, laid, large: wide } = useLaid(shelves.length, open);
	/** Each has its own place on the shelf, to come back to. */
	const spot = `${mine ? YOURS : at.name}/${part && !mine ? part.name : ""}`;

	const show = (shelf: string, of = "") => {
		keepAt({ shelf, part: of });
		setText("");
		setOpen(false);
		again();
	};
	const add = (texts: readonly string[]) => {
		if (addBrushes(session, texts) > 0) show(MINE);
	};
	const files = async (e: ChangeEvent<HTMLInputElement>) => {
		const chosen = [...(e.target.files ?? [])];
		e.target.value = "";
		add(await brushTexts(chosen));
	};
	const finds = found !== null;
	const high = useRef(0);
	useLayoutEffect(() => {
		if (!finds) high.current = own.current?.offsetHeight ?? 0;
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: opened again, the brushes are drawn anew
	useLayoutEffect(() => {
		const el = grid.current;
		if (!el) return;
		const down = finds ? 0 : wasAt().down[spot];
		if (down !== undefined) el.scrollTop = down;
		// Never looked at yet: the brush in hand is in sight.
		else el.querySelector(".shapes-brush.on")?.scrollIntoView({ block: "nearest" });
	}, [spot, finds, open, laid]);

	/** The pointer is on it: what is typed is looked for here. */
	const over = useRef(false);
	useEffect(
		() =>
			takeTyping((e) => {
				const field = find.current;
				if (!over.current || !field || !isLetter(e, field.value !== "")) return false;
				e.preventDefault();
				e.stopImmediatePropagation();
				field.focus({ preventScroll: true });
				setText((had) => (e.key === "Backspace" ? had.slice(0, -1) : had + e.key));
				return true;
			}),
		[],
	);
	useEffect(() => {
		const panel = own.current?.closest(".mode-panel");
		const come = () => {
			over.current = true;
		};
		const go = () => {
			over.current = false;
			// Off it the keys are the mode's again.
			if (document.activeElement === find.current) find.current?.blur();
		};
		panel?.addEventListener("pointerenter", come);
		panel?.addEventListener("pointerleave", go);
		return () => {
			panel?.removeEventListener("pointerenter", come);
			panel?.removeEventListener("pointerleave", go);
		};
	}, [own]);
	const take = (one: AnyBrush) => {
		find.current?.blur();
		// The one in hand already: what there is to set of it.
		if (isOn(one) && (ofPick || tool === "draw")) onStudio();
		else session.takeBrush(one.id);
	};

	const name = found ? "" : mine ? YOURS : at.name;
	const list = (
		<div
			ref={sets}
			className="shapes-shelves"
			data-laid={laid}
			role="group"
			aria-label="Sets of brushes"
		>
			{shelves.map((one) => (
				<Pick key={one.name} on={one.name === name} onPick={() => show(one.name)}>
					{one.name}
				</Pick>
			))}
		</div>
	);
	const parts = !found && !mine && at.parts.length > 0 && (
		<div className="shapes-shelves shapes-parts" role="group" aria-label={`Parts of ${at.name}`}>
			<Pick on={!part} onPick={() => show(at.name)}>
				All
			</Pick>
			{at.parts.map((one) => (
				<Pick key={one.name} on={one === part} onPick={() => show(at.name, one.name)}>
					{one.name}
				</Pick>
			))}
		</div>
	);
	const acts = (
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
	);
	const cards = (
		<div
			// Its own, so that how far down it is does not go to what takes its place.
			key="brushes"
			ref={grid}
			className="shapes-brushes"
			role="group"
			aria-label={found ? "Brushes found" : `Brushes: ${(!mine && part?.name) || name}`}
			onScroll={(e) => {
				if (!found) keepAt({ down: { ...wasAt().down, [spot]: e.currentTarget.scrollTop } });
			}}
		>
			{shown.map((one) => (
				<Card key={one.id} brush={one} on={isOn(one)} session={session} onTake={() => take(one)} />
			))}
			{shown.length === 0 && <p>No brush is called that.</p>}
		</div>
	);
	return (
		<>
			<div
				ref={own}
				className="shapes-library"
				data-laid={laid}
				data-wide={wide || undefined}
				// As high as it was: with little found the pointer would be off it, and its letters keys.
				style={{ minHeight: finds ? high.current : undefined }}
			>
				<div className="shapes-over">
					<div className="shapes-seek">
						<label className="shapes-search">
							<Icon name="search" size={16} />
							<input
								ref={find}
								type="search"
								className="shapes-find"
								placeholder="Search, or just type"
								aria-label="Search brushes"
								autoComplete="off"
								value={text}
								onChange={(e) => setText(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter" && found?.[0]) take(found[0]);
								}}
							/>
						</label>
						{laid === "line" && (
							<button
								type="button"
								className="shapes-fold"
								aria-expanded={open}
								title="Sets of brushes"
								onClick={() => setOpen(!open)}
							>
								<span>{found ? "Sets" : (!mine && part?.name) || name}</span>
								<Icon name="chevron" size={14} />
							</button>
						)}
					</div>
					{/* Open on a short window, the sets have its place: all of them are to be seen at once. */}
					{all.length > 0 && !(laid === "line" && open) && (
						<div className="shapes-yours" role="group" aria-label={YOURS}>
							{yoursFirst(brushes, wide ? 7 : 5).map((one) => (
								<button
									key={one.id}
									type="button"
									className={cx(isOn(one) && "on")}
									title={one.name}
									aria-label={brushes.isLiked(one.id) ? `${one.name}, a favourite` : one.name}
									aria-pressed={isOn(one)}
									onClick={() => take(one)}
								>
									<BrushPicture brush={one} width={300} height={112} />
									{brushes.isLiked(one.id) && <Heart />}
								</button>
							))}
							<Pick
								on={mine && !found}
								onPick={() => show(YOURS)}
								label={`All ${YOURS.toLowerCase()}`}
							>
								All
							</Pick>
						</div>
					)}
				</div>
				{laid === "side" ? (
					<div className="shapes-beside">
						{list}
						<div className="shapes-shelf">
							{parts}
							{cards}
						</div>
					</div>
				) : (
					<>
						{laid === "rows" && list}
						{laid === "rows" && parts}
						{laid === "line" && open ? (
							<div key="sets" className="shapes-opened">
								{list}
								{parts}
								{/* Where there is little room they are with the sets. */}
								{acts}
							</div>
						) : (
							cards
						)}
					</>
				)}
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
			{laid !== "line" && acts}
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

/** A set, a part of one, or all that is one's own: one press, and it is what is shown. */
function Pick({
	on,
	onPick,
	label,
	children,
}: {
	on: boolean;
	onPick: () => void;
	label?: string;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			aria-pressed={on}
			aria-label={label}
			className={cx(on && "on")}
			onClick={onPick}
		>
			{children}
		</button>
	);
}

const Heart = () => (
	<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M12 20.5C6 16 3.5 12.5 3.5 9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 3.5-2.5 7-8.5 11.5z" />
	</svg>
);

function Card({
	brush,
	on,
	session,
	onTake,
}: {
	brush: AnyBrush;
	on: boolean;
	session: ShapesSession;
	onTake: () => void;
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
				onClick={onTake}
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
				<Heart />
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
