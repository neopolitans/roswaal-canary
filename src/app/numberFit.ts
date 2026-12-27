/**
 * Numbers in fields too narrow for all their digits. A field that cuts a
 * number at its edge shows another one: 6088 as 608. So what is shown is made
 * to fit, a step at a time: smaller letters with less round them, then fewer
 * decimals, then the fields in a row of their own under the name, and last an
 * ellipsis, which says that there is more. The value is never touched: it is
 * all there on hover, and in the field once that is pressed.
 */

import { useCallback, useLayoutEffect, useRef } from "react";

/** The room beside a number in its field, each side, in pixels: as it is, and at the least. */
const PAD = { wide: 5, tight: 2 };
/** The least its letters may be, and how far under their own size. */
const LEAST = 11;
const SMALLER = 2;
/** Decimals kept beside the name; with fewer the fields have a row of their own. */
const DECIMALS = 2;
/** How far off its value a rounded number may be, as a share of it: 0.004 is never shown as 0. */
const NEAR = 0.005;

export interface NumberFit {
	/** In a row of their own. */
	own: boolean;
	/** Their letters, in pixels, and the room beside them. */
	size: number;
	pad: number;
	/** What each field shows. */
	shown: string[];
}

/** `text` to `decimals`; null where that is another number, or no shorter. */
export function rounded(text: string, decimals: number): string | null {
	const at = text.indexOf(".");
	if (at < 0 || !/^-?\d*\.\d+$/.test(text) || text.length - at - 1 <= decimals) return null;
	const n = Number(text);
	const to = Number(n.toFixed(decimals));
	return Math.abs(to - n) <= Math.abs(n) * NEAR ? String(to) : null;
}

/**
 * How `texts` are shown, in fields `beside` wide next to their name or `own`
 * wide under it (null where they are there already, or have no such row).
 * `width` is how wide a text is with letters of a size; `size` their own, and
 * `least` the smallest they may be, all in pixels.
 */
export function fitNumbers({
	texts,
	beside,
	own,
	width,
	size,
	least,
}: {
	texts: readonly string[];
	beside: number;
	own: number | null;
	width: (text: string, size: number) => number;
	size: number;
	least: number;
}): NumberFit {
	const fits = (text: string, field: number, at: number, pad: number) =>
		width(text, at) <= field - pad * 2;
	const inRow = (field: number, decimals: number, last: boolean): Omit<NumberFit, "own"> | null => {
		if (texts.every((text) => fits(text, field, size, PAD.wide)))
			return { size, pad: PAD.wide, shown: [...texts] };
		for (let at = size; at >= least; at -= 0.5)
			if (texts.every((text) => fits(text, field, at, PAD.tight)))
				return { size: at, pad: PAD.tight, shown: [...texts] };
		const shown = texts.map((text) => {
			if (fits(text, field, least, PAD.tight)) return text;
			for (let d = 6; d >= decimals; d--) {
				const short = rounded(text, d);
				if (short !== null && fits(short, field, least, PAD.tight)) return short;
			}
			if (!last) return null;
			let cut = text;
			while (cut.length > 0 && !fits(`${cut}…`, field, least, PAD.tight)) cut = cut.slice(0, -1);
			return `${cut}…`;
		});
		return shown.includes(null) ? null : { size: least, pad: PAD.tight, shown: shown as string[] };
	};
	const near = inRow(beside, own === null ? 0 : DECIMALS, own === null);
	if (near) return { own: false, ...near };
	return { own: true, ...inRow(own as number, 0, true)! };
}

const LETTERS = [
	"fontFamily",
	"fontWeight",
	"fontStyle",
	"fontStretch",
	"fontVariantNumeric",
	"letterSpacing",
] as const;

/** The numbers a field holds, whatever it shows of them: `text`, until something is typed. */
export const heldBy = (input: HTMLInputElement, text: string): string =>
	input.dataset.typed ? input.value : text;

/**
 * The inputs in `box` shown so that `texts`, a number each, can be read. A
 * field pressed has all of its number, and room for it over those beside it.
 * Answers what puts them all back as they were, whatever was typed.
 */
export function useNumberFit(
	box: React.RefObject<HTMLElement | null>,
	texts: readonly string[],
): () => void {
	const key = texts.join("\n");
	const back = useRef<() => void>(() => undefined);
	useLayoutEffect(() => {
		const el = box.current;
		// Where there is no number there is nothing to fit; what was typed is still taken back.
		back.current = () => {
			for (const input of el?.querySelectorAll("input") ?? []) input.value = "";
		};
		if (!el || key.trim() === "") return;
		const all = key.split("\n");
		const row = el.closest<HTMLElement>(".place-prop");
		const inputs = [...el.querySelectorAll<HTMLInputElement>("input")];
		let wide = -1;
		const fit = () => {
			if (!inputs[0]?.isConnected) return;
			row?.removeAttribute("data-own-row");
			el.style.removeProperty("--number-size");
			el.style.removeProperty("--number-pad");
			const probe = el.ownerDocument.createElement("span");
			probe.className = "place-number-probe";
			el.append(probe);
			const style = getComputedStyle(inputs[0]);
			// One by one: with digits of one width, `font` whole reads as nothing.
			for (const one of LETTERS) probe.style[one] = style[one];
			const size = Number.parseFloat(style.fontSize);
			const known = new Map<string, number>();
			const width = (text: string, at: number) => {
				const of = `${at} ${text}`;
				let w = known.get(of);
				if (w === undefined) {
					probe.style.fontSize = `${at}px`;
					probe.textContent = text;
					// Up to the next whole pixel, as a field's own letters may be set.
					w = Math.ceil(probe.getBoundingClientRect().width);
					known.set(of, w);
				}
				return w;
			};
			// Inside its border, in whole pixels. Not `clientWidth`, which leaves out an input's padding in some browsers.
			const edge =
				Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.borderRightWidth);
			const room = () =>
				Math.floor(Math.min(...inputs.map((input) => input.getBoundingClientRect().width)) - edge);
			const beside = room();
			let own: number | null = null;
			if (row && size > 0) {
				row.setAttribute("data-own-row", "");
				own = room();
				row.removeAttribute("data-own-row");
				if (own <= beside) own = null;
			}
			// A finger's own letters stay: any smaller, and Safari zooms in on the field pressed.
			const finger = matchMedia("(pointer: coarse)").matches;
			const least = finger ? size : Math.min(size, Math.max(LEAST, size - SMALLER));
			const made = fitNumbers({ texts: all, beside, own, width, size, least });
			probe.remove();
			row?.toggleAttribute("data-own-row", made.own);
			el.style.setProperty("--number-size", `${made.size}px`);
			el.style.setProperty("--number-pad", `${made.pad}px`);
			inputs.forEach((input, i) => {
				if (input.dataset.typed) return;
				if (input !== el.ownerDocument.activeElement) input.value = made.shown[i];
				input.title = made.shown[i] === all[i] ? "" : all[i];
			});
		};
		const again = () => {
			const now = (row ?? el).clientWidth;
			if (now === wide || now === 0) return;
			wide = now;
			fit();
		};
		const at = (e: Event) => inputs.indexOf(e.target as HTMLInputElement);
		const pressed = (e: Event) => {
			const input = inputs[at(e)];
			if (!input) return;
			if (!input.dataset.typed) input.value = all[at(e)];
			if (input.scrollWidth <= input.clientWidth) return;
			const needs = input.offsetWidth + input.scrollWidth - input.clientWidth + 4;
			const more = Math.min(el.clientWidth, needs);
			const [a, b] = [el.getBoundingClientRect(), input.getBoundingClientRect()];
			input.style.width = `${more}px`;
			input.style.marginLeft = `${Math.min(0, a.right - b.left - more)}px`;
			input.dataset.over = "";
		};
		const left = (e: Event) => {
			const input = inputs[at(e)];
			if (!input) return;
			delete input.dataset.over;
			input.style.removeProperty("width");
			input.style.removeProperty("margin-left");
			// After whoever reads what was typed.
			queueMicrotask(fit);
		};
		const typed = (e: Event) => {
			const input = inputs[at(e)];
			if (input) input.dataset.typed = "true";
		};
		back.current = () => {
			inputs.forEach((input, i) => {
				delete input.dataset.typed;
				input.value = all[i];
			});
			fit();
		};
		again();
		const seen = new ResizeObserver(again);
		seen.observe(row ?? el);
		el.addEventListener("focusin", pressed);
		el.addEventListener("focusout", left);
		el.addEventListener("input", typed);
		return () => {
			seen.disconnect();
			el.removeEventListener("focusin", pressed);
			el.removeEventListener("focusout", left);
			el.removeEventListener("input", typed);
			row?.removeAttribute("data-own-row");
		};
	}, [box, key]);
	return useCallback(() => back.current(), []);
}
