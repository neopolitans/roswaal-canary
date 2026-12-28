/**
 * Another window's camera in this one's view: a small orb where it stands,
 * and the frame of what it sees before it, with a mark on its upper edge.
 *
 * Over the scene and never hidden by it: it is asked "where am I looking from
 * over there", and one behind a wall is the one that is not found. It is the
 * same size on the screen near and far, but for a little, so that it is seen
 * from across a city and is never much of the picture; and it is gone as this
 * camera comes to stand where that one does.
 *
 * It is of the page and not of the picture the view draws, so no screenshot,
 * video or file has it, and it costs the view nothing: with this window at
 * rest it moves with no frame of the place drawn.
 */

import { cameraColour } from "../../../../app/secondView/cameraColours.js";
import type { Eye } from "../../../../app/secondView/messages.js";
import { screenPoint, type ViewShot } from "../viewport/marquee.js";
import type { CameraPose } from "../viewport/profile.js";

/** How long the frame's sides are on the screen, in CSS pixels: right before one, and from afar. */
const NEAR = 74;
const FAR = 44;
/** The distance at which it is half-way between the two, in studs. */
const HALF = 90;
/** Nearer than the first it is not there, and from the second on all of it is, in studs. */
const GONE = 2;
const THERE = 7;
/** The frame is no wider than this for its depth, however much the camera takes in. */
const WIDEST = 0.72;

type V3 = [number, number, number];

/** The ways of a camera: right, up and into the picture. */
export function waysOf({ rotation }: CameraPose): { right: V3; up: V3; into: V3 } {
	const [pitch, yaw] = [(-rotation[0] * Math.PI) / 180, (rotation[1] * Math.PI) / 180];
	const [cp, sp, cy, sy] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw)];
	return { right: [cy, 0, -sy], up: [-sp * sy, cp, -sp * cy], into: [-cp * sy, -sp, -cp * cy] };
}

/** It as it is drawn: places in CSS pixels from the orb; null where it is not to be seen. */
export interface Drawn {
	at: [number, number];
	/** 0 to 1. */
	strong: number;
	/** How many times its size: more on a tall screen, which is looked at from further off. */
	by: number;
	/** The frame's four corners and the mark's three; null where any of it is behind this camera. */
	frame: { corners: [number, number][]; mark: [number, number][] } | null;
}

export function drawnFrom({ pose, fov, aspect }: Eye, shot: ViewShot): Drawn | null {
	const { position } = pose;
	const to = position.map((v, a) => v - shot.eye[a]);
	const far = Math.hypot(...to);
	const strong = Math.min(1, Math.max(0, (far - GONE) / (THERE - GONE)));
	const depth = to[0] * shot.forward[0] + to[1] * shot.forward[1] + to[2] * shot.forward[2];
	const at = screenPoint(shot, position);
	if (!at || strong === 0 || depth <= 0) return null;
	const [x, y] = at;
	if (x < 0 || y < 0 || x > shot.width || y > shot.height) return null;
	const by = Math.min(1.5, Math.max(1, shot.height / 950));
	const size = by * (FAR + (NEAR - FAR) / (1 + far / HALF));
	// As long as that is so many pixels where it stands.
	const long = (size * 2 * shot.tan * depth) / shot.height;
	const wide = long * Math.min(WIDEST, Math.tan(fov / 2) * aspect);
	const high = wide / aspect;
	const { right, up, into } = waysOf(pose);
	const place = (r: number, u: number): [number, number] | null => {
		const p = position.map((v, a) => v + into[a] * long + right[a] * r + up[a] * u);
		const seen = screenPoint(shot, p);
		return seen && [seen[0] - x, seen[1] - y];
	};
	const corners = [place(-wide, high), place(wide, high), place(wide, -high), place(-wide, -high)];
	const mark = [
		place(-wide * 0.36, high * 1.14),
		place(0, high * 1.62),
		place(wide * 0.36, high * 1.14),
	];
	const all = [...corners, ...mark].every((p) => p !== null);
	return {
		...{ at, strong, by },
		frame: all
			? { corners: corners as [number, number][], mark: mark as [number, number][] }
			: null,
	};
}

const path = (points: readonly (readonly [number, number])[], shut = true): string =>
	`M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}${shut ? "Z" : ""}`;

const SVG = "http://www.w3.org/2000/svg";

/** The orb in the page, over the view of `holder`. */
export class OtherCamera {
	private readonly box = document.createElement("div");
	private readonly orb = document.createElement("button");
	private readonly fill = document.createElementNS(SVG, "path");
	private readonly edge = document.createElementNS(SVG, "path");
	private readonly line = document.createElementNS(SVG, "path");

	/** `number`: which camera it is, on the orb; none for the editor's, whose orb is a square. */
	constructor(name: string, go: () => void, number: number | null) {
		this.box.className = number === null ? "vp-other vp-other--editor" : "vp-other";
		this.box.style.setProperty("--other", cameraColour(number));
		const svg = document.createElementNS(SVG, "svg");
		svg.setAttribute("aria-hidden", "true");
		this.fill.setAttribute("class", "vp-other-fill");
		this.edge.setAttribute("class", "vp-other-edge");
		this.line.setAttribute("class", "vp-other-line");
		svg.append(this.fill, this.edge, this.line);
		this.orb.type = "button";
		this.orb.className = "vp-other-orb";
		this.orb.title = `${name}: press to see what it sees`;
		this.orb.setAttribute("aria-label", this.orb.title);
		const face = document.createElement("i");
		face.textContent = number === null ? "" : String(number);
		this.orb.append(face);
		this.orb.addEventListener("click", go);
		this.box.append(svg, this.orb);
	}

	/** `presses`: whether a press is for it, and not for what is drawn there. */
	draw(holder: HTMLElement, drawn: Drawn | null, presses: boolean): void {
		const { box } = this;
		if (!drawn) return box.remove();
		if (box.parentElement !== holder) holder.append(box);
		const { at, strong, by, frame } = drawn;
		box.style.setProperty("--by", by.toFixed(2));
		box.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
		box.style.opacity = strong.toFixed(2);
		this.orb.disabled = !presses || strong < 0.5;
		if (!frame) {
			for (const one of [this.fill, this.edge, this.line]) one.setAttribute("d", "");
			return;
		}
		const { corners, mark } = frame;
		const sides = corners.map((corner) => path([[0, 0], corner], false)).join("");
		const lines = `${path(corners)}${sides}${path(mark)}`;
		const faces = corners.map((p, i) => path([[0, 0], p, corners[(i + 1) % 4]])).join("");
		this.fill.setAttribute("d", `${path(corners)}${faces}`);
		this.edge.setAttribute("d", lines);
		this.line.setAttribute("d", lines);
	}
	remove(): void {
		this.box.remove();
	}
}
