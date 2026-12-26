/**
 * What the gizmo colours are of, drawn small: a picked part with its handles
 * and one held, an Attachment with its axes, a gap measured, the saved camera
 * and the probe, each in its own colour and edge. The one being changed stands
 * out from the rest, and pressing any opens its colour.
 */

import type { CSSProperties, ReactNode } from "react";

import type { Pictured } from "../../../app/ColourSet.jsx";
import { hexOfRgb, type Rgb } from "../../../app/colourMath.js";
import { cx } from "../../../app/cx.js";
import {
	GIZMO_PARTS,
	type GizmoEdge,
	type GizmoPart,
	type GizmoRgb,
	gizmoCss,
	gizmoEdgeOf,
} from "../gizmoColours.js";

const at = (part: GizmoPart) => GIZMO_PARTS.findIndex(([one]) => one === part);

/** An arrow from the part's middle: a shaft, and its head's three corners. */
const ARROWS: readonly [GizmoPart, string, string][] = [
	["y", "M92 84V44", "92,30 85,46 99,46"],
	["x", "M92 84L132 104", "146,111 128,110 135,97"],
	["z", "M92 84L54 105", "40,113 50,98 57,111"],
];

export function GizmoPicture({
	colours,
	shown,
	onPress,
	edge,
}: Pictured & {
	edge: GizmoEdge;
}) {
	const mark = (part: GizmoPart, draw: (colour: string) => ReactNode) => {
		const index = at(part);
		const rgb = colours[index];
		const rim = gizmoEdgeOf(edge, rgb.map((c) => c / 255) as unknown as GizmoRgb);
		return (
			// Every colour has its own button beside the picture: a press here is a short way to it.
			<g
				key={part}
				className={cx("gz-mark", shown !== null && shown !== index && "gz-mark--back")}
				style={{ "--rim": gizmoCss(rim), "--rim-w": edge.wide } as CSSProperties}
				onClick={() => onPress(index)}
			>
				{draw(hexOfRgb(rgb as Rgb))}
			</g>
		);
	};
	/** A line, over its edge; and room for a finger round it. */
	const line = (d: string, colour: string, wide = 3, dash?: string) => (
		<>
			<path className="gz-reach" d={d} />
			<path className="gz-rim" d={d} style={{ "--w": wide } as CSSProperties} />
			<path d={d} fill="none" stroke={colour} strokeWidth={wide} strokeDasharray={dash} />
		</>
	);
	const solid = { className: "gz-solid" };
	return (
		<svg
			className="gz"
			viewBox="0 0 360 170"
			role="img"
			aria-label="The handles, outlines and marks in these colours"
		>
			<defs>
				<linearGradient id="gz-sky" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#86b7d8" />
					<stop offset="1" stopColor="#d5e3ea" />
				</linearGradient>
			</defs>
			<rect width="360" height="92" fill="url(#gz-sky)" />
			<rect y="92" width="360" height="78" fill="#4b5a4a" />
			<rect x="236" width="124" height="170" fill="#1b2130" />

			{/* The picked part, its outline and its handles. */}
			<path d="M92 62l40 20v30l-40 20-40-20V82Z" fill="#a9adb3" />
			<path d="M92 102l40-20v30l-40 20Z" fill="#868b93" />
			<path d="M92 102 52 82v30l40 20Z" fill="#989da5" />
			{mark("selection", (c) => line("M92 62l40 20v30l-40 20-40-20V82Z", c, 2.5))}
			{ARROWS.map(([part, shaft, head]) =>
				mark(part, (c) => (
					<>
						{line(shaft, c, 4)}
						<polygon {...solid} points={head} fill={c} />
					</>
				)),
			)}
			{mark("held", (c) => (
				<circle {...solid} cx="92" cy="84" r="7" fill={c} />
			))}

			{/* An Attachment with its two axes, and a gap between two parts. */}
			{mark("first", (c) => (
				<>
					{line("M190 62V34", c, 3.5)}
					<polygon {...solid} points="190,22 184,36 196,36" fill={c} />
					{line("M172 134H214M172 127v14M214 127v14", c, 2.5)}
				</>
			))}
			{mark("second", (c) => (
				<>
					{line("M190 62H212", c, 3.5)}
					<polygon {...solid} points="225,62 211,56 211,68" fill={c} />
				</>
			))}
			{mark("attachment", (c) => (
				<circle {...solid} cx="190" cy="62" r="7" fill={c} />
			))}
			<path d="M158 122h14v24h-14ZM214 122h14v24h-14Z" fill="#a9adb3" />

			{/* By night: the saved camera and the probe. */}
			{mark("camera", (c) =>
				line(
					"M262 34l58-6v44l-58-6ZM262 34l-14 16 14 16M320 28l-72 22 72 22M282 26l8-10 10 8",
					c,
					2,
				),
			)}
			{mark("probe", (c) => (
				<>
					{line("M298 98a18 18 0 1 0 .1 0M298 90v12M298 130v12M272 116h12M312 116h12", c, 3)}
					<circle {...solid} cx="298" cy="116" r="3.5" fill={c} />
				</>
			))}
		</svg>
	);
}
