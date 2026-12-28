/** A note or a drawing, small: by what it looks like it is found again, where "Note 7" says nothing. */

import {
	firstLine,
	type ThingPicture as Picture,
	pictureOf,
	type SketchThing,
} from "../../../../core/sketches/things.js";

/** How wide the picture is, how high at the least and the most, and what is left free round it. */
export interface PictureSize {
	wide: number;
	least: number;
	most: number;
	round: number;
}
const IN_A_LIST: PictureSize = { wide: 112, least: 18, most: 44, round: 3 };

/** `row`: as low as a row, so of a long note its first line alone, from where that begins. */
export function ThingPicture({
	thing,
	size = IN_A_LIST,
	row = false,
}: {
	thing: SketchThing;
	size?: PictureSize;
	row?: boolean;
}) {
	const { wide, least, most, round } = size;
	// A dot, near to, may be any shape.
	if (thing.kind === "dot")
		return (
			<svg className="thing-picture" width={wide} height={least} aria-hidden="true">
				<circle cx={row ? round + 2 : wide / 2} cy={least / 2} r={1.2} />
			</svg>
		);
	const whole = pictureOf(thing.lines, thing.page.paper !== null);
	const { wide: across, lines }: Picture = row && thing.kind === "note" ? firstLine(whole) : whole;
	const room = most - round * 2;
	// A long note has the room to be read, and a letter is no larger than one; in a row it runs off the end.
	const by = row && thing.kind === "note" ? room : Math.min(room, (wide - round * 2) / across);
	const high = Math.max(least, by + round * 2);
	const left = row ? round : (wide - across * by) / 2;
	const top = (high - by) / 2;
	const at = (v: number, from: number) => (from + v * by).toFixed(1);
	return (
		<svg
			className="thing-picture"
			width={wide}
			height={high}
			viewBox={`0 0 ${wide} ${high}`}
			aria-hidden="true"
		>
			<path
				d={lines
					.map((one) => `M${one.map(([x, y]) => `${at(x, left)} ${at(y, top)}`).join("L")}`)
					.join("")}
			/>
		</svg>
	);
}
