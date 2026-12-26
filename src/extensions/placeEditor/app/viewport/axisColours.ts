/**
 * The colours of X, Y and Z for what is drawn along them outside the tools'
 * handles: the alignment grid's axis lines and an isolated piece's sizes.
 *
 * The one place those are read from, and read as they are drawn, so a palette
 * chosen in Settings is given here and nowhere else.
 */

/** Red, green and blue, 0 to 1, for X, Y and Z: Move's arrows' own. */
const STANDARD: readonly (readonly number[])[] = [
	[1, 0.32, 0.32],
	[0.35, 0.9, 0.35],
	[0.3, 0.55, 1],
];

let colours = STANDARD;

export function axisColours(): readonly (readonly number[])[] {
	return colours;
}

/** Other colours for X, Y and Z from now on; null for the standard ones. */
export function setAxisColours(next: readonly (readonly number[])[] | null): void {
	colours = next ?? STANDARD;
}

/** An axis's colour as CSS writes it. */
export function axisCss(axis: number): string {
	return `rgb(${colours[axis].map((c) => Math.round(c * 255)).join(" ")})`;
}
