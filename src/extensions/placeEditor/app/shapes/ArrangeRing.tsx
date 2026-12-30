/**
 * The ring being arranged: its places round the middle as they stand, and
 * beside them everything the mode has. A place is pressed and then what goes
 * there, and the next place waits, so that seven presses are a ring of one's own.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import { LAYER } from "../../../../app/layers.js";
import { PLACES, putAt, type RingMode, setOwnRing } from "../rooms/ownRing.js";
import type { Tool } from "../rooms/Tool.jsx";
import { partPath, wayTo } from "./ringPlace.js";

const NAMES: Readonly<Record<RingMode, string>> = {
	build: "Build",
	sculpt: "Sculpt",
	sketch: "Sketch",
	graph: "Graphs",
	map: "Node Maps",
};
/** The ring here: its inner and outer edge, and the middle of a part. */
const [IN, OUT, MID] = [46, 134, 91];
const R = OUT + 2;

export function ArrangeRing({
	mode,
	first,
	all,
	given,
	onClose,
}: {
	mode: RingMode;
	/** What stands at each place now. */
	first: readonly Tool[];
	all: readonly Tool[];
	given: readonly string[];
	onClose: () => void;
}) {
	const [at, setAt] = useState(0);
	const box = useRef<HTMLDivElement>(null);
	const latest = useRef(onClose);
	latest.current = onClose;
	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		box.current?.focus({ preventScroll: true });
		// The page's own keys wait meanwhile, as with a menu.
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return e.stopPropagation();
			e.preventDefault();
			e.stopImmediatePropagation();
			latest.current();
		};
		addEventListener("keydown", key, true);
		return () => {
			removeEventListener("keydown", key, true);
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	}, []);
	const ids = first.map(({ id }) => id);
	const put = (id: string) => {
		setOwnRing(mode, putAt(ids, at, id));
		setAt((at + 1) % PLACES);
	};
	return createPortal(
		<div
			className="tool-ring-ground"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => {
				e.stopPropagation();
				if (e.target === e.currentTarget) onClose();
			}}
			onContextMenu={(e) => e.preventDefault()}
		>
			<div
				ref={box}
				className="ring-arrange"
				role="dialog"
				aria-label={`Tool Ring in ${NAMES[mode]}`}
				tabIndex={-1}
			>
				<header>
					<strong>Tool Ring in {NAMES[mode]}</strong>
					<p>Press a place, then what goes there.</p>
				</header>
				<div className="ring-arrange-ring" role="radiogroup" aria-label="Places">
					{first.map((tool, i) => {
						const path = partPath(R, IN, OUT, i);
						return (
							<button
								key={tool.id}
								type="button"
								role="radio"
								aria-checked={i === at}
								aria-label={`${i + 1}: ${tool.short ?? tool.label}`}
								className={cx("tool-ring-part", i === at && "on")}
								style={{ clipPath: `path('${path}')` }}
								onClick={() => setAt(i)}
							>
								<svg viewBox={`0 0 ${2 * R} ${2 * R}`} aria-hidden="true">
									<path d={path} />
								</svg>
								<span
									className="tool-ring-said"
									style={{
										left: R + Math.cos(wayTo(i)) * MID,
										top: R + Math.sin(wayTo(i)) * MID,
									}}
								>
									<Icon name={tool.icon ?? "more"} size={22} />
									<span>{tool.short ?? tool.label}</span>
								</span>
							</button>
						);
					})}
				</div>
				<div className="ring-arrange-all">
					{all.map((tool) => (
						<button
							key={tool.id}
							type="button"
							className={cx("ring-arrange-row", ids.includes(tool.id) && "in")}
							aria-pressed={ids.includes(tool.id)}
							onClick={() => put(tool.id)}
						>
							<Icon name={tool.icon ?? "more"} size={18} />
							<span>{tool.label}</span>
							{tool.keys && <kbd>{tool.keys}</kbd>}
						</button>
					))}
				</div>
				<footer>
					<button
						type="button"
						className="tb"
						disabled={ids.join() === given.join()}
						onClick={() => {
							setOwnRing(mode, undefined);
							setAt(0);
						}}
					>
						Put back
					</button>
					<button type="button" className="tb primary" onClick={onClose}>
						Done
					</button>
				</footer>
			</div>
		</div>,
		document.body,
	);
}
