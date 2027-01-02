/** Settings' own for Sculpt and Sketch: the room they are drawn in, the names on its tools, and which hand draws. */

import { cx } from "../../../app/cx.js";
import { ROOMS, useRoom, useToolNames } from "../../../app/drawRoom.js";
import { MENU_TOUCH } from "../../../app/menuRow.js";
import { NumberSlider } from "../../../app/NumberSlider.jsx";
import { useNextLayout } from "../../../app/nextLayout.js";
import { useMedia, usePhone } from "../../../app/Popout.jsx";
import { closeSettings } from "../../../app/settingsAsked.js";
import { noteChanged } from "../../../app/settingsChanged.js";
import { Row } from "../../../app/settingsParts.jsx";
import { useHandMenu, useMenuIcons, useMenuRows } from "../app/rooms/handMenu.js";
import { useToolRing } from "../app/rooms/ownRing.js";
import { askArrange, canArrange } from "../app/shapes/arrangeAsk.js";
import { useRingMiddle, useSizeShown } from "../app/shapes/HandTools.jsx";
import { HANDS, useHand } from "../app/shapes/modeForm.js";
import { BALL, setBall, useBall } from "../axisBall.js";
import { DRAWING } from "./ownWords.js";

function Ways<T extends string>({
	label,
	ways,
	now,
	set,
	disabled,
}: {
	label: string;
	ways: readonly (readonly [T, string])[];
	now: T;
	set: (to: T) => void;
	disabled?: boolean;
}) {
	return (
		<div className="segmented drawing-ways" role="radiogroup" aria-label={label}>
			{ways.map(([id, name]) => (
				<button
					key={id}
					type="button"
					role="radio"
					aria-checked={id === now}
					className={cx(id === now && "on")}
					disabled={disabled}
					onClick={() => set(id)}
				>
					{name}
				</button>
			))}
		</div>
	);
}

const noted =
	<T,>(id: string, set: (to: T) => void) =>
	(to: T) => {
		set(to);
		noteChanged(id);
	};

export function RoomRow() {
	const [room, setRoom] = useRoom();
	const phone = usePhone();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.room;
	return (
		<Row
			label={title}
			setting="room"
			help={phone ? "A phone has room for Table alone." : help}
			words={words}
		>
			<Ways label={title} ways={ROOMS} now={room} set={noted("room", setRoom)} disabled={phone} />
		</Row>
	);
}

const NAMES = [
	["on", "On"],
	["off", "Off"],
] as const;

export function NamesRow() {
	const [names, setNames] = useToolNames();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.toolNames;
	return (
		<Row label={title} setting="toolNames" help={help} words={words}>
			<Ways label={title} ways={NAMES} now={names} set={noted("toolNames", setNames)} />
		</Row>
	);
}

export function RingRow() {
	const [ring, setRing] = useToolRing();
	const touch = useMedia(MENU_TOUCH);
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.toolRing;
	return (
		<Row
			label={title}
			setting="toolRing"
			help={touch ? `${help} In Table it stays, as tools are there alone.` : help}
			words={words}
		>
			<Ways label={title} ways={NAMES} now={ring} set={noted("toolRing", setRing)} />
		</Row>
	);
}

export function RingMiddleRow() {
	const [middle, setMiddle] = useRingMiddle();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.ringMiddle;
	return (
		<Row label={title} setting="ringMiddle" help={help} words={words}>
			<Ways label={title} ways={NAMES} now={middle} set={noted("ringMiddle", setMiddle)} />
		</Row>
	);
}

const RINGS = [
	["build", "Build"],
	["sculpt", "Shape"],
	["sketch", "Sketch"],
	["graph", "Graphs"],
] as const;

export function RingArrangeRow() {
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.ringArrange;
	const can = canArrange();
	return (
		<Row
			label={title}
			setting="ringArrange"
			help={can ? help : "Open a project first: the ring is arranged where it is used."}
			words={words}
		>
			<div className="segmented drawing-ways">
				{RINGS.map(([mode, name]) => (
					<button
						key={mode}
						type="button"
						disabled={!can}
						aria-label={`Arrange the ring in ${name}`}
						onClick={() => {
							closeSettings();
							askArrange(mode);
						}}
					>
						{name}
					</button>
				))}
			</div>
		</Row>
	);
}

const ROWS = [
	["all", "All"],
	["one", "This One"],
] as const;

export function MenuIconsRow() {
	const [icons, setIcons] = useMenuIcons();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.menuIcons;
	return (
		<Row label={title} setting="menuIcons" help={help} words={words}>
			<Ways label={title} ways={NAMES} now={icons} set={noted("menuIcons", setIcons)} />
		</Row>
	);
}

export function MenuRowsRow() {
	const [rows, setRows] = useMenuRows();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.menuRows;
	return (
		<Row label={title} setting="menuRows" help={help} words={words}>
			<Ways label={title} ways={ROWS} now={rows} set={noted("menuRows", setRows)} />
		</Row>
	);
}

export function HandMenuRow() {
	const [menu, setMenu] = useHandMenu();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.handMenu;
	return (
		<Row label={title} setting="handMenu" help={help} words={words}>
			<Ways label={title} ways={NAMES} now={menu} set={noted("handMenu", setMenu)} />
		</Row>
	);
}

const SIZE_SHOWN = [
	["hand", "At the Pointer"],
	["middle", "In the Middle"],
	["hidden", "Hidden"],
] as const;

export function SizeShownRow() {
	const [shown, setShown] = useSizeShown();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.sizeShown;
	return (
		<Row label={title} setting="sizeShown" help={help} words={words}>
			<Ways label={title} ways={SIZE_SHOWN} now={shown} set={noted("sizeShown", setShown)} />
		</Row>
	);
}

const perCent = (v: number, decimals = 0) => `${(v * 100).toFixed(decimals)}%`;

/** The ball in the view grows as it is dragged. */
export function AxisBallRow() {
	const { size, chosen } = useBall();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.axisBall;
	return (
		<Row
			label={title}
			setting="axisBall"
			help={help}
			words={words}
			changed={chosen}
			onReset={() => {
				setBall(null);
				noteChanged("axisBall");
			}}
			resetTitle={`Reset ${title}`}
		>
			<div className="pencil-slide">
				<NumberSlider
					label={title}
					range={{ min: BALL.min, max: BALL.max, soft: false }}
					limits={[BALL.min, BALL.max]}
					value={size}
					percent
					unit=""
					said={perCent}
					onChange={(v) => setBall(Math.round(v * 100) / 100)}
					onEnd={() => noteChanged("axisBall")}
				/>
			</div>
		</Row>
	);
}

export function HandRow() {
	const [hand, setHand] = useHand();
	if (!useNextLayout()) return null;
	const { title, help, words } = DRAWING.drawingHand;
	return (
		<Row label={title} setting="drawingHand" help={help} words={words}>
			<Ways label={title} ways={HANDS} now={hand} set={noted("drawingHand", setHand)} />
		</Row>
	);
}
