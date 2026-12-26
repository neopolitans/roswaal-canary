/** Brushes as small pictures, each worked out once: a millisecond or two. */

import { useEffect, useRef } from "react";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { brushPicture } from "../../../../core/flow/brushPicture.js";

/** The most pictures kept, the oldest given up. */
const MOST = 200;
const pictures = new Map<string, ImageData>();

function pictureFor(brush: AnyBrush, width: number, height: number): ImageData {
	const key = `${width}x${height}${JSON.stringify([brush.kind, brush.kind && brush.tags, brush.s, brush.pen])}`;
	const had = pictures.get(key);
	if (had) return had;
	const made = new ImageData(brushPicture(brush, width, height), width, height);
	pictures.set(key, made);
	const [oldest] = pictures.keys();
	if (pictures.size > MOST) pictures.delete(oldest);
	return made;
}

/** `brush` drawn with, `width` by `height` dots, once it is somewhere it can be seen. */
export function BrushPicture({
	brush,
	width,
	height,
}: {
	brush: AnyBrush;
	width: number;
	height: number;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const draw = () => el.getContext("2d")?.putImageData(pictureFor(brush, width, height), 0, 0);
		const seen = new IntersectionObserver(
			(entries) => {
				if (!entries.some((one) => one.isIntersecting)) return;
				seen.disconnect();
				draw();
			},
			{ rootMargin: "200px" },
		);
		seen.observe(el);
		return () => seen.disconnect();
	}, [brush, width, height]);
	return <canvas ref={canvas} width={width} height={height} aria-hidden="true" />;
}
