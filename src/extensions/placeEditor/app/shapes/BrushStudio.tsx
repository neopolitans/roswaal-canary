/**
 * A brush taken apart: a strip to try it on, and what it is made of in five
 * groups. With a line picked it is that line's look, and can be kept as a
 * brush. What there is to set is `studio.ts`'s, and what a brush is kept as
 * `brushHand.ts`'s.
 */

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import { GradientEditor } from "../../../../app/GradientEditor.jsx";
import { copyWhenReady } from "../../../../app/placeActions.js";
import { type Brush, type PenPoint, styleOf } from "../../../../core/flow/brush.js";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { brushPicture, pictureOf } from "../../../../core/flow/brushPicture.js";
import { mayFollow } from "../../../../core/flow/hang.js";
import {
	madeAs,
	OFF,
	type PathShape,
	type PathStyle,
	type Vec,
	type WaterShape,
} from "../../../../core/flow/recipe.js";
import { restOf } from "../../../../core/flow/taper.js";
import type { ColorKeypoint } from "../../../../core/rbx/dom.js";
import { saveFile } from "../saveFile.js";
import { isLine } from "./brushHand.js";
import { EndsEditor } from "./EndsEditor.jsx";
import { HangStudio } from "./HangStudio.jsx";
import { drawnLeast } from "./picking.js";
import { SettingRow } from "./SettingRow.jsx";
import { Collisions, CurveRow, type Styling } from "./ShapesPanel.jsx";
import type { ShapesSession, ShapesState } from "./session.js";
import { colourKeys, colourStops, nameOfShape, withColours } from "./settings.js";
import { lean, pressureShaped } from "./strokes.js";
import {
	BESIDE_ROWS,
	type BrushRow,
	following,
	GROUPS,
	type Group,
	LAYERS_MOST,
	LIES,
	layerAdded,
	layerGone,
	layersOf,
	PEN_ROWS,
	PIECES,
	STYLE_ROWS,
	type StyleRow,
	TIP_FITS,
	TIP_ORDERS,
	TIP_ROWS,
	withLayer,
} from "./studio.js";
import { nameOfReal } from "./tipFrom.js";
import { WaterStudio } from "./WaterStudio.jsx";
import { isWater } from "./water.js";

/** The group shown last, for as long as the page is open. */
let lastGroup: Group = "Ends";

interface StudioOf {
	session: ShapesSession;
	state: ShapesState;
}

export function BrushStudio({ session, state }: StudioOf) {
	const f = session.styled();
	if (!f) return null;
	return isWater(f) ? (
		<WaterStudio session={session} state={state} f={f} />
	) : (
		<LineStudio session={session} state={state} />
	);
}

function LineStudio({ session, state }: StudioOf) {
	const [group, setGroup] = useState(lastGroup);
	const picked = state.shapes[state.pick];
	const line = picked?.type === "path" ? picked : null;
	const [layer, setLayer] = useState(0);
	const whole = session.styled();
	const { brush } = state;
	if (whole?.type !== "path" || (!line && !isLine(brush))) return null;
	const pens = isLine(brush) ? brush : null;
	const layers = layersOf(whole.s);
	const at = layers[layer] ? layer : 0;
	/** The line that is set, one of several laid together, as if it were all there is. */
	const f = { ...whole, s: layers[at] };
	const { s } = f;
	const { tips } = s;
	const own: Styling = {
		restyle: (to) =>
			session.restyle((was) => {
				if (was.type !== "path") return was;
				const next = to({ ...was, s: layersOf(was.s)[at] });
				return next.type === "path"
					? madeAs(was, { ...next, s: withLayer(was.s, at, next.s) })
					: was;
			}),
		settle: () => session.settle(),
	};
	/** Another style, as a hand moves; and once it has let go. */
	const change = (to: (s: PathStyle) => PathStyle) =>
		own.restyle((was) => (was.type === "path" ? { ...was, s: to(was.s) } : was));
	const end = () => session.settle();
	/** The same of the whole, whichever of its lines is set. */
	const wholeTo = (to: (s: PathStyle) => PathStyle) =>
		session.restyle((was) => (was.type === "path" ? madeAs(was, { ...was, s: to(was.s) }) : was));
	const allTo = (to: (s: PathStyle) => PathStyle) => {
		wholeTo(to);
		end();
	};
	const now = (to: (s: PathStyle) => PathStyle) => {
		change(to);
		end();
	};
	const brushTo = (to: (brush: Brush) => Brush) =>
		session.brushed((all) => all.change((was) => (isLine(was) ? to(was) : was)));

	const numbers = (rows: readonly StyleRow[]) =>
		rows
			.filter((row) => !row.idle?.(s))
			.map((row) => {
				const { curve, read, put, idle: _, ...look } = row;
				const number = (
					<SettingRow
						key={row.label}
						{...look}
						value={read(s)}
						onChange={(v) => change((was) => put(was, v))}
						onEnd={end}
					/>
				);
				return curve ? (
					<CurveRow key={row.label} session={own} f={f} curve={curve}>
						{number}
					</CurveRow>
				) : (
					number
				);
			});
	const tick = (label: string, on: boolean, set: (on: boolean) => void) => (
		<label className="shapes-tick">
			<input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
			<span>{label}</span>
		</label>
	);

	const groups: Record<Group, () => ReactNode> = {
		Ends: () => <EndsEditor session={own} f={f} change={change} />,
		Pieces: () => (
			<>
				<div className="shapes-kinds" role="radiogroup" aria-label="Pieces">
					{PIECES.map(([id, name, drawing]) => {
						const on = s.shape === id && !s.tips;
						return (
							<button
								key={id}
								type="button"
								role="radio"
								aria-checked={on}
								className={cx(on && "on")}
								onClick={() =>
									now(({ tips: _, ...was }) => ({ ...was, shape: id as PathStyle["shape"] }))
								}
							>
								<svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true">
									<path d={drawing} />
								</svg>
								<span>{name}</span>
							</button>
						);
					})}
				</div>
				{at === 0 && (
					<Choice
						label="On what it crosses"
						all={LIES}
						now={s.lie ?? "free"}
						onPick={(lie) => now((was) => ({ ...was, lie }))}
					/>
				)}
				{at === 0 && s.lie === "over" && (
					<SettingRow
						label="Above it"
						min={0}
						max={6}
						step={0.1}
						limits={[0, 100]}
						unit="studs"
						value={s.off ?? OFF}
						onChange={(off) => change((was) => ({ ...was, off }))}
						onEnd={end}
					/>
				)}
				{tips && (
					<>
						{numbers(TIP_ROWS)}
						<Choice
							label="How long each is"
							all={TIP_FITS}
							now={tips.fit ?? "whole"}
							onPick={(fit) => now((was) => ({ ...was, tips: { ...tips, fit } }))}
						/>
						{tips.list.length > 1 && (
							<Choice
								label="Which comes next"
								all={TIP_ORDERS}
								now={tips.order ?? "turn"}
								onPick={(order) => now((was) => ({ ...was, tips: { ...tips, order } }))}
							/>
						)}
						{(tips.real || (!line && pens?.model)) &&
							tick("Real parts, with their materials", !!tips.real, (on) => {
								const { real: _, ...rest } = tips;
								const model = line ? undefined : pens?.model;
								const real = on && model ? nameOfReal(model) : undefined;
								now((was) => ({ ...was, tips: real ? { ...rest, real } : rest }));
							})}
						{tick("Keeps upright", !!tips.upright, (on) => {
							const { upright: _, ...rest } = tips;
							now((was) => ({ ...was, tips: on ? { ...rest, upright: true } : rest }));
						})}
					</>
				)}
				{mayFollow(whole.s) &&
					tick("Details follow the line", !!whole.s.follow, (on) => {
						wholeTo((was) => following(was, on));
						end();
					})}
				{tick("Close gaps", s.close, (close) => now((was) => ({ ...was, close })))}
				{numbers(STYLE_ROWS.Pieces)}
				<Collisions session={session} state={state} />
			</>
		),
		Hang: () => (
			<>
				<HangStudio s={whole.s} drawn={line ? drawnLeast(line) : 0} change={wholeTo} onEnd={end} />
				{!line &&
					pens &&
					tick("Folds over a rail", !!pens.folds, (folds) =>
						brushTo((was) => ({ ...was, folds: folds || undefined })),
					)}
			</>
		),
		Pen: () => (
			<>
				{line || !pens ? (
					<p>What a pen changes is the brush's. Tap beside the line to set it.</p>
				) : (
					<>
						{PEN_ROWS.map(({ read, put, ...look }: BrushRow) => (
							<SettingRow
								key={look.label}
								{...look}
								value={read(pens)}
								onChange={(v) => brushTo((was) => put(was, v))}
								onEnd={() => undefined}
							/>
						))}
						{tick("A tap is a dab", !!pens.dabs, (dabs) =>
							brushTo((was) => ({ ...was, dabs: dabs || undefined })),
						)}
						{tick("Press counts at the ends too", pens.penEnds, (penEnds) =>
							brushTo((was) => ({ ...was, penEnds })),
						)}
					</>
				)}
			</>
		),
		Colour: () => (
			<>
				<GradientEditor
					key={`${line ? state.pick : brush.id}/${at}`}
					label="Colours"
					value={colourKeys(f)}
					onChange={(keys: ColorKeypoint[]) =>
						own.restyle((was) => withColours(was, colourStops(keys)))
					}
					onCommit={(keys: ColorKeypoint[]) => {
						own.restyle((was) => withColours(was, colourStops(keys)));
						end();
					}}
				/>
				{tick("From strand to strand", !!s.across, (on) =>
					now(({ across: _, ...was }) => (on ? { ...was, across: true } : was)),
				)}
				{numbers(STYLE_ROWS.Colour)}
			</>
		),
		Strands: () => (
			<>
				{numbers(STYLE_ROWS.Strands)}
				{s.locks > 1 &&
					tick("Side by side", !!s.abreast, (on) =>
						now(({ abreast: _, ...was }) => (on ? { ...was, abreast: true } : was)),
					)}
				{!!s.coil &&
					tick("Coils lie flat", !!s.level, (on) =>
						now(({ level: _, ...was }) => (on ? { ...was, level: true } : was)),
					)}
				{at > 0 && (
					<>
						{numbers(BESIDE_ROWS)}
						{tick("Up, however the ground slopes", !!s.upright, (on) =>
							now(({ upright: _, ...was }) => (on ? { ...was, upright: true } : was)),
						)}
						<button
							type="button"
							className="tb"
							onClick={() => {
								allTo((was) => layerGone(was, at));
								setLayer(0);
							}}
						>
							Take this line away
						</button>
					</>
				)}
				{layers.length <= LAYERS_MOST && (
					<button
						type="button"
						className="tb"
						title="Another line laid along this one"
						onClick={() => {
							allTo(layerAdded);
							setLayer(layers.length);
						}}
					>
						Add a line
					</button>
				)}
			</>
		),
	};
	return (
		<div className="shapes-studio">
			<BrushName session={session} line={line} brush={brush} />
			<Strip state={state} line={line} back={session.back()} />
			{layers.length > 1 && (
				<Choice
					label="Which of its lines"
					all={layers.map((_, i) => [String(i), `Line ${i + 1}`] as const)}
					now={String(at)}
					onPick={(i) => setLayer(Number(i))}
				/>
			)}
			<div className="shapes-groups" role="tablist" aria-label="Settings">
				{GROUPS.map((name) => (
					<button
						key={name}
						type="button"
						role="tab"
						aria-selected={name === group}
						className={cx(name === group && "on")}
						onClick={() => {
							lastGroup = name;
							setGroup(name);
						}}
					>
						{name}
					</button>
				))}
			</div>
			<div className="shapes-panel shapes-body">{groups[group]()}</div>
			<Keep session={session} line={line} brush={brush} />
		</div>
	);
}

/** One of a few, side by side. */
export function Choice<T extends string>({
	label,
	all,
	now,
	onPick,
}: {
	label: string;
	all: readonly (readonly [T, string])[];
	now: T;
	onPick: (to: T) => void;
}) {
	return (
		<div className="shapes-choice" role="radiogroup" aria-label={label}>
			{all.map(([id, name]) => (
				<button
					key={id}
					type="button"
					role="radio"
					aria-checked={id === now}
					className={cx(id === now && "on")}
					onClick={() => onPick(id)}
				>
					{name}
				</button>
			))}
		</div>
	);
}

interface Of {
	session: ShapesSession;
	/** The shape picked, if one is: it is that shape's look which is set. */
	line: PathShape | WaterShape | null;
	brush: AnyBrush;
}

export function BrushName({ session, line, brush }: Of) {
	const mine = !line && session.brushes.isMine(brush.id);
	if (!mine) return <b>{line ? nameOfShape(line) : brush.name}</b>;
	return (
		<input
			key={`${brush.id}/${brush.name}`}
			className="shapes-find"
			aria-label="The brush's name"
			autoComplete="off"
			defaultValue={brush.name}
			onBlur={(e) => session.brushed((all) => all.rename(e.target.value))}
			onKeyDown={(e) => {
				if (e.key === "Enter") e.currentTarget.blur();
			}}
		/>
	);
}

/** Keeping it, and sending it somewhere. */
export function Keep({ session, line, brush }: Of) {
	const { brushes } = session;
	const [sure, setSure] = useState(false);
	useEffect(() => {
		if (!sure) return;
		const timer = setTimeout(() => setSure(false), 3000);
		return () => clearTimeout(timer);
	}, [sure]);
	const act = (label: string, run: () => void, title?: string) => (
		<button key={label} type="button" className="tb" title={title} onClick={run}>
			{label}
		</button>
	);
	const saveNew = () => {
		const name = session.brushed((all) =>
			all.saveNew(
				line
					? ({ ...(isWater(line) ? { kind: line.type } : {}), s: line.s } as AnyBrush)
					: undefined,
			),
		);
		if (name) session.say(`Kept as ${name}, under Mine.`);
	};
	if (line) return <div className="shapes-acts">{act("Save as a brush", saveNew)}</div>;
	const copy = () =>
		copyWhenReady(Promise.resolve(brushes.text)).then(
			() => session.say(`${brush.name} copied. Paste it under Brushes, Paste a brush.`),
			() => session.say("The browser did not let the page copy."),
		);
	return (
		<div className="shapes-acts">
			{brushes.canPutBack &&
				act("Put back", () => session.brushed((all) => all.putBack()), "As it was before")}
			{brushes.isEdited(brush.id) &&
				act("Save", () => {
					session.brushed((all) => all.saveOver());
					session.say(`${brush.name} saved.`);
				})}
			{act("Save as new", saveNew)}
			{act("Copy as text", () => void copy())}
			{act("To a file", () => void saveFile(`${brush.id}.brush.json`, brushes.text))}
			{brushes.isMine(brush.id) &&
				act(sure ? "Really delete" : "Delete", () => {
					if (!sure) return setSure(true);
					setSure(false);
					session.brushed((all) => all.remove());
				})}
		</div>
	);
}

/** Dots a stud is on the strip as it is tried, and the way it is seen from. */
const PER = 22;
const TO = [0, 1, 0.62] as const;
const UPRIGHT = TO[1] / Math.hypot(...TO);
/** How far off a hand trying it is taken to be, studs; and the lines kept. */
const REACH = 26;
const TRIES = 3;
/** Dots of the picture to a pixel of the page. */
const FINE = 1.5;

/** The brush as it draws, and a place to try it. */
export function Strip({
	state,
	line,
	back,
}: {
	state: ShapesState;
	line: PathShape | WaterShape | null;
	/** The way to the camera, which a line is shown from. */
	back: Vec;
}) {
	const [bx, by, bz] = back;
	const canvas = useRef<HTMLCanvasElement>(null);
	const [tries, setTries] = useState<readonly PenPoint[][]>([]);
	const held = useRef<number | null>(null);
	const { brush, brushSize: size, pen } = state;
	const tried = line ? 0 : tries.length;
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const el = canvas.current;
			const to = el?.getContext("2d");
			if (!el || !to) return;
			const [w, h] = [Math.round(el.clientWidth * FINE), Math.round(el.clientHeight * FINE)];
			if (w < 2 || h < 2) return;
			if (el.width !== w) el.width = w;
			if (el.height !== h) el.height = h;
			const lines = () =>
				tries.flatMap((points, i) => {
					if (!isLine(brush)) return [];
					const over = restOf(brush.s) * size.thick;
					return (
						styleOf(
							brush,
							{ points, reach: REACH, face: [0, 1, 0] },
							{
								live: held.current !== null && i === tries.length - 1,
								...size,
								lay: (pts) => pts.map((q) => ({ ...q, p: [q.p[0], over, q.p[2]] })),
							},
						) ?? []
					);
				});
			const view = {
				to: [...TO] as [number, number, number],
				middle: [0, 0, 0] as [number, number, number],
				per: PER * FINE,
			};
			const dots = line
				? pictureOf([line], w, h, { margin: 10, to: [bx, by, bz] })
				: tried
					? pictureOf(lines(), w, h, view)
					: brushPicture(brush, w, h);
			to.putImageData(new ImageData(dots, w, h), 0, 0);
		});
		return () => cancelAnimationFrame(frame);
	}, [brush, size, line, tries, tried, bx, by, bz]);
	const at = (e: PointerEvent): PenPoint => {
		const box = canvas.current?.getBoundingClientRect() ?? new DOMRect();
		const x = (e.clientX - box.left - box.width / 2) / PER;
		const z = (e.clientY - box.top - box.height / 2) / PER / UPRIGHT;
		return {
			p: [x, 0, z],
			n: [0, 1, 0],
			ms: e.timeStamp,
			...(e.pointerType === "pen" && pen.press ? { press: pressureShaped(e.pressure, pen) } : {}),
			...(e.pointerType === "pen" && pen.lean ? { tilt: lean(e, pen) } : {}),
		};
	};
	const up = (e: PointerEvent) => {
		if (held.current !== e.pointerId) return;
		held.current = null;
		const lost = e.type === "pointercancel";
		setTries((was) => (lost || was[was.length - 1].length < 3 ? was.slice(0, -1) : [...was]));
	};
	return (
		<div className="shapes-strip-box">
			<canvas
				ref={canvas}
				className="shapes-try"
				aria-label="The brush as it draws. Draw here to try it."
				onPointerDown={(e) => {
					if (line || brush.kind || held.current !== null || e.button !== 0) return;
					held.current = e.pointerId;
					e.currentTarget.setPointerCapture(e.pointerId);
					setTries((was) => [...was.slice(1 - TRIES), [at(e)]]);
				}}
				onPointerMove={(e) => {
					if (held.current !== e.pointerId) return;
					const point = at(e);
					setTries((was) => [...was.slice(0, -1), [...was[was.length - 1], point]]);
				}}
				onPointerUp={up}
				onPointerCancel={up}
			/>
			{tried > 0 ? (
				<button type="button" className="tb" onClick={() => setTries([])}>
					Clear
				</button>
			) : (
				!line && !brush.kind && <small>Draw here to try it</small>
			)}
		</div>
	);
}
