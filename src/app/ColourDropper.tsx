/**
 * The colour picker's dropper: over the 3D view, the colour of the part under
 * the pointer, its name beside it, taken where the pointer is let go. A
 * finger sees what it takes above itself. With the keys, the arrows move the
 * mark and Enter takes.
 *
 * It takes the part's own colour, not the lit pixel, which is another colour
 * in every light. Where the browser has a dropper of its own, "Any pixel"
 * is that one.
 */

import { type PointerEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { hexOfRgb, type Rgb } from "./colourMath.js";
import { spokenColour } from "./colourNames.js";
import type { ColourSource } from "./colourSource.js";

type EyeDropper = new () => { open(): Promise<{ sRGBHex: string }> };
const browsers = (): EyeDropper | undefined =>
	(globalThis as { EyeDropper?: EyeDropper }).EyeDropper;

const inside = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function ColourDropper({
	source,
	zIndex,
	onTake,
	onPixel,
	onEnd,
}: {
	source: ColourSource;
	zIndex: number;
	onTake: (rgb: Rgb) => void;
	/** A pixel's colour, as hex. */
	onPixel: (hex: string) => void;
	onEnd: () => void;
}) {
	const box = source.box();
	const [at, setAt] = useState({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
	const found = source.at(at.x, at.y);
	const surface = useRef<HTMLDivElement>(null);
	useEffect(() => surface.current?.focus({ preventScroll: true }), []);
	// What floats over the view gets out of its way meanwhile.
	useEffect(() => {
		const root = document.documentElement;
		root.toggleAttribute("data-dropping", true);
		return () => void root.toggleAttribute("data-dropping", false);
	}, []);
	const Eye = browsers();
	const go = (e: PointerEvent) => setAt({ x: e.clientX, y: e.clientY });
	const take = (x: number, y: number) => {
		const it = source.at(x, y);
		if (it) onTake(it.rgb);
	};
	const above = at.y - box.top > 120;
	// Said once the mark has stood still, not of every part it passes over.
	const [said, setSaid] = useState("");
	const words = found ? `${found.of}, ${spokenColour(found.rgb)}` : "No part here";
	useEffect(() => {
		const wait = setTimeout(() => setSaid(words), 400);
		return () => clearTimeout(wait);
	}, [words]);
	return createPortal(
		<div className="cp-drop" style={{ zIndex }}>
			<div
				ref={surface}
				className="cp-drop-view"
				style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
				role="button"
				tabIndex={0}
				aria-label="Dropper. Arrows move, Enter takes the colour, Escape ends"
				onPointerDown={(e) => {
					e.preventDefault();
					e.currentTarget.setPointerCapture?.(e.pointerId);
					go(e);
				}}
				onPointerMove={go}
				onPointerUp={(e) => {
					go(e);
					take(e.clientX, e.clientY);
				}}
				onContextMenu={(e) => e.preventDefault()}
				onKeyDown={(e) => {
					const step = e.shiftKey ? 1 : 12;
					const by = {
						ArrowRight: [step, 0],
						ArrowLeft: [-step, 0],
						ArrowUp: [0, -step],
						ArrowDown: [0, step],
					}[e.key];
					if (by)
						setAt(({ x, y }) => ({
							x: inside(x + by[0], box.left, box.right - 1),
							y: inside(y + by[1], box.top, box.bottom - 1),
						}));
					else if (e.key === "Enter" || e.key === " ") take(at.x, at.y);
					else if (e.key === "Escape") onEnd();
					else return;
					e.preventDefault();
					e.stopPropagation();
				}}
			/>
			<span className="cp-drop-mark" style={{ left: at.x, top: at.y }} aria-hidden="true" />
			<span
				className="cp-drop-tip"
				style={{
					left: inside(at.x, box.left + 90, box.right - 90),
					top: at.y,
					transform: `translate(-50%, ${above ? "calc(-100% - 44px)" : "44px"})`,
				}}
				aria-hidden="true"
			>
				{found && <i style={{ background: hexOfRgb(found.rgb) }} aria-hidden="true" />}
				<span>
					<b>{found ? found.of : "No part here"}</b>
					{found && <small>{spokenColour(found.rgb)}</small>}
				</span>
			</span>
			<span className="visually-hidden" role="status">
				{said}
			</span>
			<div className="cp-drop-bar" style={{ left: box.left + box.width / 2, top: box.top }}>
				<span>Tap a part for its colour</span>
				{Eye && (
					<button
						type="button"
						className="tb"
						onClick={() =>
							new Eye().open().then(
								({ sRGBHex }) => onPixel(sRGBHex),
								// Escape in the browser's own: this one goes on.
								() => surface.current?.focus(),
							)
						}
					>
						Any pixel
					</button>
				)}
				<button type="button" className="tb" onClick={onEnd}>
					Cancel
				</button>
			</div>
		</div>,
		document.body,
	);
}
