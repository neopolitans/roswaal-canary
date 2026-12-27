/**
 * Tiling's numbers and buttons, in the bar's place while what is picked is
 * tiled: one row of the shape, the axes, the snap, Cancel and Make over one
 * bar of steppers, and what it comes to at the top of the view.
 *
 * Three widths, as the bar has. A small screen folds the shapes into one chip
 * and says the turn as one tile; a phone has one minus and one plus, for the
 * number last pressed. A phone held sideways has no bar: the shapes, Cancel
 * and Make are on its rails, and the numbers in the row between them
 * (`TileRails`). What each does is the session's: `viewport/tiling.ts`.
 */

import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { hint, withKey } from "../../../app/actions/keys.js";
import { VIEW } from "../../../app/actions/place.js";
import { cx } from "../../../app/cx.js";
import { Icon, type IconName } from "../../../app/icons.jsx";
import { Menu } from "../../../app/Menu.jsx";
import { useMedia } from "../../../app/Popout.jsx";
import { neat, type TileField, type TileShape } from "../../../core/tiling.js";
import { useBarRoom } from "./barRoom.js";
import { Tile, useKeyboardOver, useViewport } from "./Viewport.jsx";
import type { ViewportController } from "./viewport/controller.js";
import type { TileSession, TileState } from "./viewport/tiling.js";

/** As the bar's: too narrow for the shapes side by side, and a phone. */
const SMALL = "(max-width: 979px)";
const PHONE = "(max-width: 699px)";

const SHAPES: readonly [TileShape | "ring", string, IconName][] = [
	["line", "Line", "tileLine"],
	["grid", "Grid", "tileGrid"],
	["stairs", "Stairs", "tileStairs"],
	["ring", "Ring", "tileRing"],
];

const FIELDS: Record<TileField, string> = {
	n: "Count",
	nu: "Across",
	nv: "Back",
	gap: "Gap",
	rise: "Rise",
	turn: "Turn",
};

interface TilingProps {
	controller: ViewportController;
	session: TileSession;
}

/** What the dock and the rails both show and press. */
function useTiling({ controller, session }: TilingProps) {
	const { space, snap, editable, isolated } = useViewport(controller);
	// A model file by itself is on a grid, and none of it is hidden.
	const only = isolated !== null && !isolated.file;
	const state = useSyncExternalStore(session.subscribe, session.getState);
	const world = space === "world";
	const snaps = snap.moveOn || snap.rotateOn;
	return {
		state,
		shape: state.ring ? "ring" : state.recipe.shape,
		turns: state.recipe.shape !== "grid",
		/** Whether a shape can be had: a Ring is three at least. */
		fits: (id: TileShape | "ring") => id !== "ring" || state.most >= 3,
		axes: {
			label: world ? "Global" : "Object",
			icon: (world ? "vpGlobe" : "instance") as IconName,
			title: hint("The axes it goes along: its own, or the world's", VIEW.space),
			disabled: !editable,
			flip: () => controller.setSpace(world ? "object" : "world"),
		},
		snap: {
			on: snaps,
			label: snaps ? `Snap ${snap.move}` : "Snap off",
			title: `Move Snap ${snap.move}, Rotate Snap ${snap.rotate}°, bends 5°`,
			flip: () => controller.setSnap({ moveOn: !snaps, rotateOn: !snaps }),
		},
		isolate: {
			on: only,
			title: only
				? hint("Show all of it again", VIEW.isolate)
				: hint("Show only these, on a grid", VIEW.isolate),
			flip: () => controller.act("isolate"),
		},
		bend: {
			on: state.recipe.bend,
			icon: (state.recipe.bend ? "tileBend" : "tileSpot") as IconName,
			title: state.recipe.bend ? "Turn: the line bends" : "Turn: each copy on the spot",
			flip: () => session.bend(!state.recipe.bend),
		},
	};
}

/**
 * A number still being typed is taken before another button is pressed:
 * Safari leaves the field its focus, and the button would go by the old one.
 */
function takeTyped(): void {
	const field = document.activeElement;
	if (field instanceof HTMLElement && field.matches(".tiled-cell input")) field.blur();
}

/** Minus or plus, for one number. */
function Step({ field, way, session }: { field: TileField; way: 1 | -1; session: TileSession }) {
	return (
		<button
			type="button"
			className="tiled-step"
			aria-label={`${FIELDS[field]}: ${way > 0 ? "more" : "less"}`}
			disabled={session.getState().making}
			onClick={() => session.nudge(field, way)}
		>
			<Icon name={way > 0 ? "plus" : "minus"} size={16} />
		</button>
	);
}

/** The shape's numbers: a minus and a plus each, or with `one`, a pair for the number last pressed. */
function Numbers({
	session,
	one,
	children,
}: {
	session: TileSession;
	one: boolean;
	children?: ReactNode;
}) {
	const { recipe, fields, making } = session.getState();
	const [chosen, setChosen] = useState<TileField>("n");
	const field = fields.includes(chosen) ? chosen : fields[0];
	return (
		<div className="side-strip tool-group vp-bar vp-bar--next" role="group" aria-label="Numbers">
			{one && <Step field={field} way={-1} session={session} />}
			{fields.map((f) => {
				const cell = (
					<TileCell
						key={f}
						field={f}
						value={recipe[f]}
						disabled={making}
						onSet={(value) => session.set(f, value)}
						onNudge={(way) => session.nudge(f, way)}
						chosen={one ? f === field : undefined}
						onChoose={() => setChosen(f)}
					/>
				);
				return one ? (
					cell
				) : (
					<span key={f} className="tiled-field">
						<Step field={f} way={-1} session={session} />
						{cell}
						<Step field={f} way={1} session={session} />
					</span>
				);
			})}
			{one && <Step field={field} way={1} session={session} />}
			{children}
		</div>
	);
}

export function TileDock(props: TilingProps) {
	const { session } = props;
	const { state, shape, turns, fits, axes, snap, isolate, bend } = useTiling(props);
	const { making } = state;
	const little = useMedia(SMALL);
	const phone = useMedia(PHONE);
	const coarse = useMedia("(hover: none) and (pointer: coarse)");
	const dock = useRef<HTMLDivElement>(null);
	const few = useBarRoom(dock, !coarse);
	const small = little || few;
	const keyboard = useKeyboardOver(dock);
	const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
	const [, shapeName, shapeIcon] = SHAPES.find(([id]) => id === shape)!;

	const bendTile = (className: string) => (
		<button
			type="button"
			className={cx(className, bend.on && "on")}
			title={bend.title}
			aria-label="Bend"
			aria-pressed={bend.on}
			disabled={making}
			onClick={bend.flip}
		>
			<Icon name={bend.icon} size={20} />
		</button>
	);

	return (
		<>
			<TileSaid state={state} short={phone} />
			<div
				className={cx("vp-dock vp-dock--next tiled", coarse && "vp-dock--finger")}
				onClickCapture={(e) => (e.target as Element).closest("button") && takeTyped()}
				ref={dock}
				style={keyboard > 0 ? ({ "--vp-keyboard": `${keyboard}px` } as CSSProperties) : undefined}
			>
				<div className="vp-row" role="toolbar" aria-label="Tiling">
					{small ? (
						<button
							type="button"
							className="vp-chip"
							aria-haspopup="menu"
							aria-label={`Shape: ${shapeName}`}
							title="The shape, and its axes"
							disabled={making}
							onClick={(e) => {
								const box = e.currentTarget.getBoundingClientRect();
								setMenu({ x: box.left, y: box.top });
							}}
						>
							<Icon name={shapeIcon} size={18} />
							<span>{shapeName}</span>
							<Icon name="chevron" size={12} />
						</button>
					) : (
						<>
							<span className="tiled-seg" role="radiogroup" aria-label="Shape">
								{SHAPES.map(([id, name, icon]) => (
									<button
										key={id}
										type="button"
										role="radio"
										className={cx(shape === id && "on")}
										aria-checked={shape === id}
										aria-label={name}
										title={name}
										disabled={making || !fits(id)}
										onClick={() => session.shape(id)}
									>
										<Icon name={icon} size={18} />
										{(!coarse || shape === id) && <span>{name}</span>}
									</button>
								))}
							</span>
							<button
								type="button"
								className="vp-chip"
								title={axes.title}
								disabled={making || axes.disabled}
								onClick={axes.flip}
							>
								<Icon name={axes.icon} size={18} />
								<span>{axes.label}</span>
							</button>
						</>
					)}
					<button
						type="button"
						className={cx("vp-chip", snap.on && "on")}
						title={snap.title}
						aria-label="Snap"
						aria-pressed={snap.on}
						disabled={making}
						onClick={snap.flip}
					>
						<Icon name="vpSnap" size={18} />
						{!small && <span className="tiled-word">{snap.label}</span>}
					</button>
					<button
						type="button"
						className={cx("vp-chip", isolate.on && "on")}
						title={isolate.title}
						aria-label="Isolate"
						aria-pressed={isolate.on}
						disabled={making}
						onClick={isolate.flip}
					>
						<Icon name="isolate" size={18} />
						{!small && <span className="tiled-word">Isolate</span>}
					</button>
					{phone && turns && bendTile("vp-chip")}
					<button
						type="button"
						className="vp-chip"
						title={withKey("Cancel", "Esc")}
						aria-label="Cancel"
						disabled={making}
						onClick={() => session.cancel()}
					>
						{small ? <Icon name="close" size={18} /> : <span>Cancel</span>}
					</button>
					<button
						type="button"
						className="vp-chip tiled-make"
						title={withKey("Make Them", "Enter")}
						disabled={making}
						onClick={() => void session.make()}
					>
						<Icon name="check" size={18} />
						<span>{making ? "Making…" : `Make ${state.total - 1}`}</span>
					</button>
				</div>
				<Numbers session={session} one={phone}>
					{!phone &&
						turns &&
						(small ? (
							bendTile("tiled-step tiled-bend")
						) : (
							<span className="tiled-seg" role="radiogroup" aria-label="Turn">
								{(
									[
										[false, "On the spot", "tileSpot"],
										[true, "Bend", "tileBend"],
									] as const
								).map(([on, name, icon]) => (
									<button
										key={name}
										type="button"
										role="radio"
										className={cx(bend.on === on && "on")}
										aria-checked={bend.on === on}
										disabled={making}
										onClick={() => session.bend(on)}
									>
										<Icon name={icon} size={18} />
										<span>{name}</span>
									</button>
								))}
							</span>
						))}
				</Numbers>
			</div>
			{menu && (
				<Menu
					at={menu}
					label="Shape"
					className={cx(coarse && "vp-context-menu--touch")}
					onClose={() => setMenu(null)}
					sections={[
						{
							entries: SHAPES.map(([id, label, icon]) => ({
								label,
								icon,
								current: shape === id,
								disabled: !fits(id),
								run: () => session.shape(id),
							})),
						},
						{
							entries: [
								{
									label: `Axes: ${axes.label}`,
									icon: axes.icon,
									title: axes.title,
									disabled: axes.disabled,
									run: axes.flip,
								},
							],
						},
					]}
				/>
			)}
		</>
	);
}

/**
 * Tiling on a phone held sideways: the shapes at the left thumb, Cancel and
 * Make at the right, and the numbers in the row between, clear of the sticks.
 * `asleep`, as the rails' own: a side whose stick is held takes no presses.
 */
export function TileRails({
	asleep,
	...props
}: TilingProps & { asleep: Record<"left" | "right", boolean> }) {
	const { session } = props;
	const { state, shape, turns, fits, axes, snap, isolate, bend } = useTiling(props);
	const { making } = state;
	const rail = (side: "left" | "right", label: string, ...of: ReactNode[]) => (
		<div
			className={cx(
				"vp-bar vp-rail",
				`vp-rail--${side}`,
				side === "left" && "vp-rail--foot",
				asleep[side] && "vp-rail--asleep",
			)}
			role="toolbar"
			aria-label={label}
			aria-orientation="vertical"
			onClickCapture={takeTyped}
		>
			{of}
		</div>
	);
	return (
		<>
			{rail(
				"left",
				"Shape",
				SHAPES.map(([id, name, icon]) => (
					<Tile
						key={id}
						icon={icon}
						label={name}
						title={name}
						on={shape === id}
						disabled={making || !fits(id)}
						onClick={() => session.shape(id)}
						aria-pressed={shape === id}
					/>
				)),
			)}
			{rail(
				"right",
				"Tiling",
				<Tile
					key="axes"
					icon={axes.icon}
					label={axes.label}
					title={axes.title}
					disabled={making || axes.disabled}
					onClick={axes.flip}
				/>,
				<Tile
					key="snap"
					icon="vpSnap"
					label="Snap"
					title={snap.title}
					on={snap.on}
					disabled={making}
					onClick={snap.flip}
					aria-pressed={snap.on}
				/>,
				<Tile
					key="isolate"
					icon="isolate"
					label="Isolate"
					title={isolate.title}
					on={isolate.on}
					disabled={making}
					onClick={isolate.flip}
					aria-pressed={isolate.on}
				/>,
				turns && (
					<Tile
						key="bend"
						icon={bend.icon}
						label="Bend"
						title={bend.title}
						on={bend.on}
						disabled={making}
						onClick={bend.flip}
						aria-pressed={bend.on}
					/>
				),
				<span key="space" className="spacer" />,
				<Tile
					key="cancel"
					icon="close"
					label="Cancel"
					title="Cancel"
					disabled={making}
					onClick={() => session.cancel()}
				/>,
				<button
					key="make"
					type="button"
					className="vp-tile tiled-make"
					title="Make Them"
					aria-label={`Make ${state.total - 1}`}
					disabled={making}
					onClick={() => void session.make()}
				>
					<Icon name="check" size={18} />
					<b>{making ? "…" : state.total - 1}</b>
				</button>,
			)}
			<TileSaid state={state} short />
			<div
				className="vp-dock vp-dock--next vp-dock--finger tiled"
				onClickCapture={(e) => (e.target as Element).closest("button") && takeTyped()}
			>
				<Numbers session={session} one />
			</div>
		</>
	);
}

/** What it comes to, and what Make will do that may not be wanted: at the top, clear of the bar and the sticks. */
function TileSaid({ state, short }: { state: TileState; short: boolean }) {
	return (
		<div className="tiled-said" role="status">
			<span>
				<b>
					{state.total}
					{state.total >= state.most && " (the most)"}
				</b>{" "}
				with the original · {short ? state.saidShort : state.said}
			</span>
			{state.warnings.map((warning) => (
				<span key={warning} className="tiled-warning">
					{warning}
				</span>
			))}
		</div>
	);
}

/**
 * One number: typed, or stepped with the arrow keys. With one pair of minus
 * and plus for them all, the first press chooses it for those and the next
 * types: a phone's keyboard is half its screen.
 */
function TileCell({
	field,
	value,
	disabled,
	onSet,
	onNudge,
	chosen,
	onChoose,
}: {
	field: TileField;
	value: number;
	disabled: boolean;
	onSet: (value: number) => void;
	onNudge: (way: 1 | -1) => void;
	/** Whether the one minus and plus are this one's; undefined where it has its own. */
	chosen?: boolean;
	onChoose: () => void;
}) {
	const [typed, setTyped] = useState<string | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const typing = typed !== null;
	useEffect(() => {
		if (typing) input.current?.select();
	}, [typing]);
	const choosing = useRef(false);
	const take = () => {
		const now = Number.parseFloat((typed ?? "").replace(",", "."));
		if (Number.isFinite(now) && typed !== String(neat(value))) onSet(now);
		setTyped(null);
	};
	return (
		<label
			className={cx("tiled-cell", chosen && "on")}
			onPointerDown={() => {
				choosing.current = chosen === false;
			}}
			// Before the input takes the focus a press gives it.
			onMouseDown={(e) => choosing.current && e.preventDefault()}
			onClick={(e) => {
				if (!choosing.current) return;
				choosing.current = false;
				e.preventDefault();
				takeTyped();
				onChoose();
			}}
		>
			<span>{FIELDS[field]}</span>
			<input
				ref={input}
				value={typed ?? `${neat(value)}${field === "turn" ? "°" : ""}`}
				inputMode="decimal"
				autoComplete="off"
				aria-label={FIELDS[field]}
				disabled={disabled}
				onFocus={() => {
					onChoose();
					setTyped(String(neat(value)));
				}}
				onChange={(e) => setTyped(e.target.value)}
				onBlur={take}
				onKeyDown={(e) => {
					if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
					e.preventDefault();
					onNudge(e.key === "ArrowUp" ? 1 : -1);
					// The new number is shown, whole, with the field still typed in.
					setTyped(null);
				}}
			/>
		</label>
	);
}
