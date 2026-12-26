/**
 * The layers of the page that is drawn on, the uppermost first, and how far
 * the place steps back behind them. All of it is the book's (`book.ts`): what
 * is set here shows wherever else its layers are listed.
 */

import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { SettingRow } from "../shapes/SettingRow.jsx";
import type { SketchSession, SketchState } from "./session.js";
import { FADES } from "./tools.js";

export function Layers({ session, state }: { session: SketchSession; state: SketchState }) {
	const { book } = session;
	const page = state.pages.find(({ id, paper }) =>
		state.on === "paper" ? id === state.page : !paper,
	);
	const layers = page?.layers ?? [];
	const picked = layers.find(({ id }) => id === state.layer);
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
			{[...layers].reverse().map(({ id, name, hidden, locked }) => (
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
				</div>
			))}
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
