/**
 * The settings of the shape picked, or of the next line where none is: its
 * kind of piece, its colours, and its numbers, each a slider or a curve along
 * the shape. What there is to set is `settings.ts`'s; the gradient and the
 * curves have Properties' own editors.
 */

import { type ReactNode, useRef, useState } from "react";
import { CurveEditor } from "../../../../app/CurveEditor.jsx";
import { cx } from "../../../../app/cx.js";
import { GradientEditor } from "../../../../app/GradientEditor.jsx";
import { Icon } from "../../../../app/icons.jsx";
import { SequencePopover } from "../../../../app/SequencePopover.jsx";
import { StepSlider } from "../../../../app/StepSlider.jsx";
import { fittedRange, gradientCss } from "../../../../app/sequenceMath.js";
import { REST_TIMES } from "../../../../core/flow/tidy/rest.js";
import type { ColorKeypoint, NumberKeypoint } from "../../../../core/rbx/dom.js";
import { deafNote, penDeaf } from "./pen.js";
import { SettingGroup, SettingRow, TickRow } from "./SettingRow.jsx";
import type { ShapesSession, ShapesState } from "./session.js";
import {
	colourKeys,
	colourStops,
	curveKeys,
	curveLook,
	curveStops,
	curvesOf,
	type Dyed,
	firstCurve,
	isStyled,
	LOOKS,
	type NumberRow,
	nameOfShape,
	type Styled,
	withColours,
	withCurve,
} from "./settings.js";
import type { BeforeShown } from "./strokes.js";

export function ShapesPanel({
	session,
	state,
	className,
	onClose,
}: {
	session: ShapesSession;
	state: ShapesState;
	className?: string;
	onClose?: () => void;
}) {
	const f = session.styled();
	const picked = state.shapes[state.pick];
	return (
		<section className={cx("shapes-panel", className)} aria-label="The shape's settings">
			<header>
				<b>{picked ? nameOfShape(picked) : "Next line"}</b>
				{picked && <small>{state.pickCount.toLocaleString("en-GB")} pieces</small>}
				{onClose && (
					<button
						type="button"
						className="tb icon-only"
						aria-label="Hide the settings"
						onClick={onClose}
					>
						<Icon name="close" size={16} />
					</button>
				)}
			</header>
			{f && isStyled(f) ? (
				<Settings session={session} f={f} state={state} />
			) : (
				<p>There is nothing to set of these.</p>
			)}
		</section>
	);
}

function Settings({
	session,
	f,
	state,
}: {
	session: ShapesSession;
	f: Styled;
	state: ShapesState;
}) {
	const look = LOOKS[f.type];
	const style = f.s as unknown as Record<string, unknown>;
	const change = (patch: object) =>
		session.restyle((was) => ({ ...was, s: { ...was.s, ...patch } }) as Styled);
	const now = (patch: object) => {
		change(patch);
		session.settle();
	};
	const drawn = look.kinds.some(([, , line]) => line);
	return (
		<>
			<div
				className={cx("shapes-kinds", !drawn && "shapes-kinds--few")}
				role="radiogroup"
				aria-label="Pieces"
			>
				{look.kinds.map(([id, name, line]) => {
					const on = style[look.kindKey] === id;
					return (
						<button
							key={id}
							type="button"
							role="radio"
							aria-checked={on}
							className={cx(on && "on")}
							onClick={() => now({ [look.kindKey]: id })}
						>
							{line && (
								<svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true">
									<path d={line} />
								</svg>
							)}
							<span>{name}</span>
						</button>
					);
				})}
			</div>
			<EditorRow
				name="Colours"
				label={`the colours, ${look.ends.join(" to ")}`}
				preview={
					<span className="shapes-strip" style={{ backgroundImage: gradientCss(colourKeys(f)) }} />
				}
			>
				<GradientEditor
					label="Colours"
					value={colourKeys(f)}
					onChange={(keys: ColorKeypoint[]) =>
						session.restyle((was) => withColours(was, colourStops(keys)))
					}
					onCommit={(keys: ColorKeypoint[]) => {
						session.restyle((was) => withColours(was, colourStops(keys)));
						session.settle();
					}}
				/>
			</EditorRow>
			<label className="shapes-tick">
				<input
					type="checkbox"
					checked={f.s.close}
					onChange={(e) => now({ close: e.target.checked })}
				/>
				<span>Close gaps</span>
			</label>
			{look.alone.map((curve) => (
				<CurveRow key={curve} session={session} f={f} curve={curve}>
					<div className="shapes-number">
						<span className="shapes-name">{look.curves[curve].label}</span>
						<small>as drawn</small>
					</div>
				</CurveRow>
			))}
			{look.rows
				.filter((row) => !row.idle?.(f))
				.map((row) => {
					const number = (
						<NumberSetting key={row.key} row={row} f={f} change={change} session={session} />
					);
					return row.curve ? (
						<CurveRow key={row.key} session={session} f={f} curve={row.curve}>
							{number}
						</CurveRow>
					) : (
						number
					);
				})}
			<Collisions session={session} state={state} />
		</>
	);
}

/** Whether what is made is walked on, or through. */
export function Collisions({ session, state }: { session: ShapesSession; state: ShapesState }) {
	return (
		<label className="shapes-tick shapes-tick--all">
			<input
				type="checkbox"
				checked={state.collide}
				onChange={(e) => session.collide(e.target.checked)}
			/>
			<span>Collisions</span>
		</label>
	);
}

/** What of a pen is used, once one has been seen; and how long any hand is kept still for a clean shape. */
export function PenSettings({
	session,
	state,
	tilt = "Tilt to lift the pieces",
	press = "Press for wider",
	children,
}: {
	session: Pick<ShapesSession, "setPen">;
	state: Pick<ShapesState, "pen" | "fingersDraw" | "penSeen">;
	tilt?: string;
	press?: string;
	/** What else a hand is asked, in the same way. */
	children?: ReactNode;
}) {
	const { pen, fingersDraw, penSeen: seen } = state;
	return (
		<div className="shapes-panel shapes-panel--groups" role="group" aria-label="Pen">
			{seen && (
				<SettingGroup name="Pressure">
					<TickRow label={press} on={pen.press} set={(press) => session.setPen({ press })} />
					{pen.press && penDeaf.yes && <p>{deafNote()}</p>}
					{pen.press && (
						<SettingRow
							label="Soft to firm"
							min={-1}
							max={1}
							step={0.05}
							limits={[-1, 1]}
							unit=""
							value={pen.soft}
							words={pen.soft < -0.05 ? "Soft" : pen.soft > 0.05 ? "Firm" : "Even"}
							onChange={(soft) => session.setPen({ soft })}
							onEnd={() => undefined}
						/>
					)}
				</SettingGroup>
			)}
			{seen && (
				<SettingGroup name="Tilt">
					<TickRow label={tilt} on={pen.tilt} set={(tilt) => session.setPen({ tilt })} />
				</SettingGroup>
			)}
			<SettingGroup name="Before Drawing">
				<div className="shapes-number">
					<span className="shapes-name">Show</span>
					<StepSlider<BeforeShown>
						label="Shown before drawing"
						stops={BEFORES}
						value={pen.before}
						onChange={(before) => session.setPen({ before })}
					/>
				</div>
			</SettingGroup>
			<SettingGroup name="Clean Shapes">
				<TickRow
					label="Keep still to clean a shape"
					on={pen.hold}
					set={(hold) => session.setPen({ hold })}
				/>
				{pen.hold && <StillFor wait={pen.wait} onWait={(wait) => session.setPen({ wait })} />}
			</SettingGroup>
			{children}
			{seen && (
				<SettingGroup name="Fingers">
					<TickRow label="Fingers draw too" on={fingersDraw} set={(on) => session.setPen({}, on)} />
				</SettingGroup>
			)}
		</div>
	);
}

const BEFORES: { value: BeforeShown; text: string }[] = [
	{ value: "off", text: "Off" },
	{ value: "size", text: "Size" },
	{ value: "brush", text: "Size and Brush" },
];
const RESTS = REST_TIMES.map((value) => ({ value, text: `${value} s` }));

/** How long that is: the steps of `REST_TIMES`, closer together where they are short. */
function StillFor({ wait, onWait }: { wait: number; onWait: (wait: number) => void }) {
	return (
		<>
			<div className="shapes-number">
				<span className="shapes-name">Keep still for</span>
				<StepSlider<number> label="Keep still for" stops={RESTS} value={wait} onChange={onWait} />
			</div>
			{wait <= 0.2 && <p>A stop at a corner may set it off.</p>}
		</>
	);
}

/** What a setting asks of the session: another style as a hand moves, and that it has let go. */
export type Styling = Pick<ShapesSession, "restyle" | "settle">;

/** A number, and a button that draws it as a curve along the shape instead. */
export function CurveRow({
	session,
	f,
	curve,
	children,
}: {
	session: Styling;
	f: Dyed;
	curve: string;
	children: ReactNode;
}) {
	const { label: name, limits } = curveLook(f, curve);
	const stops = curvesOf(f)[curve];
	const change = (keys: readonly NumberKeypoint[]) =>
		session.restyle((was) => withCurve(was, curve, curveStops(keys)));
	return (
		<div className={cx("shapes-curved", stops && "on")}>
			{stops ? (
				<EditorRow
					name={name}
					label={`${name.toLowerCase()} along the shape`}
					preview={<Mini keys={curveKeys(stops)} limits={limits} />}
				>
					<CurveEditor
						label={name}
						value={curveKeys(stops)}
						limits={limits}
						onChange={change}
						onCommit={(keys: NumberKeypoint[]) => {
							change(keys);
							session.settle();
						}}
					/>
				</EditorRow>
			) : (
				children
			)}
			<button
				type="button"
				className={cx("shapes-wave", stops && "on")}
				aria-pressed={!!stops}
				aria-label={`${name}: a curve`}
				title={stops ? "One value again" : "A curve along the shape"}
				onClick={() => {
					session.restyle((was) => withCurve(was, curve, stops ? null : firstCurve(was, curve)));
					session.settle();
				}}
			>
				<svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true">
					<path d="M3 16C9 16 9 5 14 5s4 5 7 5" />
				</svg>
			</button>
		</div>
	);
}

/** A row that opens an editor beside the panel, its value drawn small. */
function EditorRow({
	name,
	label,
	preview,
	children,
}: {
	name: string;
	label: string;
	preview: ReactNode;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	return (
		<div className="shapes-editor">
			<span className="shapes-name">{name}</span>
			<button
				ref={button}
				type="button"
				className="shapes-open"
				aria-label={`Edit ${label}`}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen((was) => !was)}
			>
				{preview}
			</button>
			{open && (
				<SequencePopover title={name} anchor={button.current} onClose={() => setOpen(false)}>
					{children}
				</SequencePopover>
			)}
		</div>
	);
}

function Mini({
	keys,
	limits,
}: {
	keys: readonly NumberKeypoint[];
	limits: { min: number; max: number };
}) {
	const [lo, hi] = fittedRange(keys, limits);
	const y = (v: number) => (6 + (88 * (hi - v)) / (hi - lo || 1)).toFixed(1);
	return (
		<svg
			className="shapes-mini"
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<polyline points={keys.map(([t, v]) => `${(t * 100).toFixed(1)},${y(v)}`).join(" ")} />
		</svg>
	);
}

/** What a recipe leaves out: one strand, wound twice in ten studs. */
const LEFT_OUT: Record<string, number> = { strands: 1, wind: 2 };

function NumberSetting({
	row,
	f,
	change,
	session,
}: {
	row: NumberRow;
	f: Styled;
	change: (patch: object) => void;
	session: ShapesSession;
}) {
	const { key, label, min, max, step, unit } = row;
	const value = (f.s as unknown as Record<string, number | undefined>)[key] ?? LEFT_OUT[key] ?? 0;
	return (
		<SettingRow
			{...{ label, min, max, step, unit, value }}
			limits={LOOKS[f.type].ranges[key]}
			onChange={(v) => change({ [key]: v })}
			onEnd={() => session.settle()}
		/>
	);
}
