/**
 * The layers of the page that is drawn on, the uppermost first, and how far
 * the place steps back behind them. All of it is the book's (`book.ts`): what
 * is set here shows wherever else its layers are listed.
 */

import { useState } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { pictureOf, type SketchThing, thingsOf } from "../../../../core/sketches/things.js";
import { SettingRow } from "../shapes/SettingRow.jsx";
import type { SketchSession, SketchState } from "./session.js";
import { FADES } from "./tools.js";

/** In every place it can be asked for. */
export const GO_TO_SKETCH = {
	label: "Go to Sketch View",
	title: "To where you drew it, to go on with it",
};

/** How many of a layer's are listed at first, the last drawn on top; and more, for each press. */
const LISTED = 8;
const MORE = 40;

/** What is on a layer, by a small picture of each: a press goes to where it was drawn. */
function Things({
	things,
	layer,
	onGo,
}: {
	things: readonly SketchThing[];
	layer: string;
	onGo: (id: string) => void;
}) {
	const [most, setMost] = useState(LISTED);
	if (things.length === 0) return null;
	return (
		<ul className="sketch-things" aria-label={`On ${layer}`}>
			{things.slice(0, most).map((thing) => (
				<li key={thing.id}>
					<button
						type="button"
						className="sketch-thing"
						title={`${GO_TO_SKETCH.label}: ${GO_TO_SKETCH.title.toLowerCase()}`}
						aria-label={`${thing.name}. ${GO_TO_SKETCH.label}`}
						onClick={() => onGo(thing.id)}
					>
						<ThingPicture thing={thing} />
						<span>{thing.name}</span>
						<Icon name="sketch" size={14} />
					</button>
				</li>
			))}
			{things.length > most && (
				<li>
					<button type="button" className="sketch-thing" onClick={() => setMost(most + MORE)}>
						Show {Math.min(MORE, things.length - most)} More
					</button>
				</li>
			)}
		</ul>
	);
}
/** How wide the picture is, how high at the least and the most, and what is left free round it. */
const PICTURE = { wide: 112, least: 18, most: 44, round: 3 };
function ThingPicture({ thing }: { thing: SketchThing }) {
	const { wide, least, most, round } = PICTURE;
	const { wide: across, lines } = pictureOf(thing.lines, thing.page.paper !== null);
	// A long note has the room to be read, and a letter is no larger than one.
	const by = Math.min(most - round * 2, (wide - round * 2) / across);
	const high = Math.max(least, by + round * 2);
	const [left, top] = [(wide - across * by) / 2, (high - by) / 2];
	const at = (v: number, from: number) => (from + v * by).toFixed(1);
	// A dot, near to, may be any shape.
	if (thing.kind === "dot")
		return (
			<svg width={wide} height={least} aria-hidden="true">
				<circle cx={wide / 2} cy={least / 2} r={1.2} />
			</svg>
		);
	return (
		<svg width={wide} height={high} viewBox={`0 0 ${wide} ${high}`} aria-hidden="true">
			<path
				d={lines
					.map((one) => `M${one.map(([x, y]) => `${at(x, left)} ${at(y, top)}`).join("L")}`)
					.join("")}
			/>
		</svg>
	);
}

export function Layers({ session, state }: { session: SketchSession; state: SketchState }) {
	const { book } = session;
	const page = state.pages.find(({ id, paper }) =>
		state.on === "paper" ? id === state.page : !paper,
	);
	const layers = page?.layers ?? [];
	const picked = layers.find(({ id }) => id === state.layer);
	// The last drawn on first: most often that is where one wants to be.
	const things = thingsOf(book.sketch)
		.filter((one) => one.page.id === page?.id)
		.sort((a, b) => b.last - a.last);
	const button = (
		icon: IconName,
		label: string,
		run: () => void,
		disabled = false,
		down = false,
	) => (
		<button
			type="button"
			className={cx("tb icon-only", down && "on")}
			aria-label={label}
			title={label}
			aria-pressed={down || undefined}
			disabled={disabled}
			onClick={run}
		>
			<Icon name={icon} size={18} />
		</button>
	);
	return (
		<div className="sketch-papers">
			<SettingRow
				label="Fade the scene"
				min={0}
				max={FADES}
				step={0.05}
				limits={[0, FADES]}
				unit="%"
				value={state.fade}
				onChange={(fade) => session.setFade(fade)}
				onEnd={() => session.settle()}
			/>
			{layers.length === 0 && <p>Draw a line, and its layer is here.</p>}
			{[...layers].reverse().map(({ id, name, hidden, locked }) => [
				<div key={id} className={cx("sketch-paper", id === state.layer && "on")}>
					{button(hidden ? "eyeOff" : "eye", hidden ? `Show ${name}` : `Hide ${name}`, () =>
						book.setLayer(id, { hidden: !hidden }),
					)}
					{id === state.layer ? (
						<input
							key={name}
							aria-label="Name"
							defaultValue={name}
							onBlur={(e) => {
								const next = e.target.value.trim().slice(0, 100);
								if (next && next !== name) book.setLayer(id, { name: next });
							}}
							onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
						/>
					) : (
						<button type="button" className="sketch-name" onClick={() => book.pickLayer(id)}>
							{name}
						</button>
					)}
					{button(
						locked ? "layerLocked" : "layerOpen",
						locked ? `Unlock ${name}` : `Lock ${name}`,
						() => book.setLayer(id, { locked: !locked }),
						false,
						locked,
					)}
				</div>,
				<Things
					key={`${id}-things`}
					layer={name}
					things={things.filter((one) => one.layer.id === id)}
					onGo={(thing) => session.goToSketch(thing)}
				/>,
			])}
			{picked && (
				<>
					<SettingRow
						label="Strength"
						min={0.05}
						max={1}
						step={0.05}
						limits={[0.05, 1]}
						unit="%"
						value={picked.strong}
						onChange={(strong) => book.setLayer(picked.id, { strong }, true)}
						onEnd={() => book.commit()}
					/>
					<div className="sketch-ways" role="group" aria-label={picked.name}>
						<button type="button" className="tb" onClick={() => book.addLayer(picked.id)}>
							Add
						</button>
						<button
							type="button"
							className="tb"
							disabled={layers.indexOf(picked) === layers.length - 1}
							onClick={() => book.moveLayer(picked.id, layers.indexOf(picked) + 1)}
						>
							Up
						</button>
						<button
							type="button"
							className="tb"
							disabled={layers.indexOf(picked) === 0}
							onClick={() => book.moveLayer(picked.id, layers.indexOf(picked) - 1)}
						>
							Down
						</button>
						<button
							type="button"
							className="tb"
							disabled={picked.locked}
							onClick={() => book.removeLayer(picked.id)}
						>
							{layers.length > 1 ? "Delete" : "Clear"}
						</button>
					</div>
				</>
			)}
		</div>
	);
}
