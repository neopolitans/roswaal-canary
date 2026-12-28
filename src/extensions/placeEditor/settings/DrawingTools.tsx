/** Settings' own for Sculpt and Sketch: the room they are drawn in, the names on its tools, and which hand draws. */

import { cx } from "../../../app/cx.js";
import { ROOMS, useRoom, useToolNames } from "../../../app/drawRoom.js";
import { useNextLayout } from "../../../app/nextLayout.js";
import { usePhone } from "../../../app/Popout.jsx";
import { noteChanged } from "../../../app/settingsChanged.js";
import { Row } from "../../../app/settingsParts.jsx";
import { HANDS, useHand } from "../app/shapes/modeForm.js";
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
