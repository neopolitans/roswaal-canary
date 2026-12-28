/**
 * The layers of the page that is drawn on, the uppermost first, and how far
 * the place steps back behind them. All of it is the book's (`book.ts`): what
 * is set here shows wherever else its layers are listed.
 */

import { useState } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { type SketchThing, thingsOf } from "../../../../core/sketches/things.js";
import { SettingGroup, SettingRow } from "../shapes/SettingRow.jsx";
import type { SketchSession, SketchState } from "./session.js";
import { ThingPicture } from "./ThingPicture.jsx";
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
						className={cx("sketch-thing", thing.hidden && "beside-unseen")}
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
		<div className="shapes-panel shapes-panel--groups">
			<SettingGroup name={page?.paper ? page.name : "Layers"}>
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
				)}
			</SettingGroup>
			<SettingGroup name="How It Looks">
				{picked && (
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
				)}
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
			</SettingGroup>
		</div>
	);
}
