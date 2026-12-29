/** The brush or the shape a sculpture was made with, on its row in DataModel: see `sculptPictures.ts`. */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Rgb } from "../../../../app/colourMath.js";
import type { ViewportController } from "../viewport/controller.js";
import { askSculpt, drawnOf, HIGH, madeOut, type SculptMade, WIDE } from "./sculptPictures.js";

/** Counts the times the page's colours changed: a theme is written on the page's own element. */
let themes = 0;
const themeHeard = new Set<() => void>();
let watch: MutationObserver | null = null;
let system: MediaQueryList | null = null;
const another = () => {
	themes++;
	for (const heard of [...themeHeard]) heard();
};
function onTheme(heard: () => void): () => void {
	themeHeard.add(heard);
	if (!watch) {
		watch = new MutationObserver(another);
		watch.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["style", "data-theme", "class"],
		});
		system = matchMedia("(prefers-color-scheme: dark)");
		system.addEventListener("change", another);
	}
	return () => {
		themeHeard.delete(heard);
		if (themeHeard.size > 0) return;
		watch?.disconnect();
		system?.removeEventListener("change", another);
		watch = system = null;
	};
}

/** Any colour CSS has over `under`, as red, green and blue. */
let dot: CanvasRenderingContext2D | null = null;
function over(css: string, under: Rgb): Rgb {
	dot ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!dot) return under;
	dot.fillStyle = `rgb(${under.join(" ")})`;
	dot.fillRect(0, 0, 1, 1);
	dot.fillStyle = css;
	dot.fillRect(0, 0, 1, 1);
	const [r, g, b] = dot.getImageData(0, 0, 1, 1).data;
	return [r, g, b];
}
/** What is behind `el`: everything round it that has a colour, from the furthest in. */
function groundOf(el: Element): Rgb {
	const all: string[] = [];
	for (let at: Element | null = el; at; at = at.parentElement) {
		const { backgroundColor } = getComputedStyle(at);
		all.push(backgroundColor);
		// One that lets nothing through is the last.
		if (/^rgb\(/.test(backgroundColor)) break;
	}
	return all.reverse().reduce((under, css) => over(css, under), [255, 255, 255] as Rgb);
}

export function SculptPicture({
	controller,
	stamp,
	row,
	picked,
}: {
	controller: ViewportController;
	stamp: string;
	row: number;
	/** Its row is another colour then. */
	picked: boolean;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [made, setMade] = useState<SculptMade | null>(null);
	const [seen, setSeen] = useState(false);
	const theme = useSyncExternalStore(onTheme, () => themes);
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const watch = new IntersectionObserver(
			(all) => setSeen(all.some((one) => one.isIntersecting)),
			{
				rootMargin: "60px",
			},
		);
		watch.observe(el);
		return () => watch.disconnect();
	}, []);
	// Until it is known what is there now, what was there stays.
	useEffect(
		() => (seen ? askSculpt(stamp, row, setMade, () => controller.isAtHand()) : undefined),
		[seen, stamp, row, controller],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the theme and whether it is picked are the ground it is on.
	useEffect(() => {
		const [el, picture] = [canvas.current, made && drawnOf(made.key)];
		const pen = el?.getContext("2d");
		if (!el || !pen) return;
		pen.clearRect(0, 0, WIDE, HIGH);
		if (picture) pen.putImageData(new ImageData(madeOut(picture, groundOf(el)), WIDE, HIGH), 0, 0);
	}, [made, theme, picked]);
	return (
		<>
			{made && <span className="visually-hidden">, {made.brush}</span>}
			<canvas ref={canvas} className="beside-made" width={WIDE} height={HIGH} aria-hidden="true" />
		</>
	);
}
