/**
 * The brushes to draw with, a set at a time, each shown as it draws. Which is
 * chosen, and what that does, is the session's: nothing else of the mode
 * knows of this but its two props.
 */

import { useEffect, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import type { Brush } from "../../../../core/flow/brush.js";
import { OWN_BRUSHES } from "../../../../core/flow/brushes.js";
import { brushPicture } from "../../../../core/flow/brushPicture.js";

/** Water is drawn by tools of its own, not by a line. */
const SETS = OWN_BRUSHES.map(({ name, brushes }) => ({
	name,
	brushes: brushes.filter((one): one is Brush => !one.kind),
})).filter(({ brushes }) => brushes.length > 0);

export function BrushLibrary({
	brush,
	onPick,
}: {
	/** The one chosen last, by its id. */
	brush: string | null;
	onPick: (brush: Brush) => void;
}) {
	const [set, setSet] = useState(() =>
		Math.max(
			0,
			SETS.findIndex(({ brushes }) => brushes.some(({ id }) => id === brush)),
		),
	);
	return (
		<>
			<div className="shapes-sets" role="tablist" aria-label="Sets of brushes">
				{SETS.map(({ name }, i) => (
					<button
						key={name}
						type="button"
						role="tab"
						aria-selected={i === set}
						className={cx(i === set && "on")}
						onClick={() => setSet(i)}
					>
						{name}
					</button>
				))}
			</div>
			<div className="shapes-brushes" role="radiogroup" aria-label="Brushes">
				{SETS[set].brushes.map((one) => (
					<button
						key={one.id}
						type="button"
						role="radio"
						aria-checked={one.id === brush}
						className={cx(one.id === brush && "on")}
						onClick={() => onPick(one)}
					>
						<Picture brush={one} />
						<span>{one.name}</span>
					</button>
				))}
			</div>
		</>
	);
}

const WIDE = 248;
const TALL = 44;
/** Each worked out once: a millisecond or two. */
const pictures = new Map<string, ImageData>();

function Picture({ brush }: { brush: Brush }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const ratio = Math.min(Math.ceil(devicePixelRatio || 1), 2);
		const [w, h] = [WIDE * ratio, TALL * ratio];
		const key = `${brush.id}:${ratio}`;
		const picture = pictures.get(key) ?? new ImageData(brushPicture(brush, w, h), w, h);
		pictures.set(key, picture);
		el.width = w;
		el.height = h;
		el.getContext("2d")?.putImageData(picture, 0, 0);
	}, [brush]);
	return <canvas ref={canvas} style={{ width: WIDE, height: TALL }} aria-hidden="true" />;
}
