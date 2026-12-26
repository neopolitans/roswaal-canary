/**
 * How far apart two colours look, to normal sight and to each kind of colour
 * blindness: what warns that two colours of a set are hard to tell apart.
 *
 * Colour blindness is simulated by Machado, Oliveira and Fernandes (2009) at
 * full severity, on linear sRGB, and the distance is CIEDE2000, as Sharma, Wu
 * and Dalal (2005) write it: about 2 is just seen, 10 plain.
 */

export const SIGHTS = [
	["normal", "Normal sight"],
	["deuteranopia", "Red-green blind (deutan)"],
	["protanopia", "Red-green blind (protan)"],
	["tritanopia", "Blue-yellow blind (tritan)"],
] as const;
export type Sight = (typeof SIGHTS)[number][0];

/** Red, green and blue as each sees them, a row each, of linear light. */
export const SIMULATED: Readonly<
	Record<Exclude<Sight, "normal">, readonly (readonly [number, number, number])[]>
> = {
	deuteranopia: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881],
	],
	protanopia: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998],
	],
	tritanopia: [
		[1.255528, -0.076749, -0.178779],
		[-0.078411, 0.930809, 0.147602],
		[0.004733, 0.691367, 0.3039],
	],
};

type Lab = readonly [number, number, number];

/** A colour, 0 to 255 a channel, in CIELAB (D65) as `sight` sees it. */
export function labAs(rgb: readonly number[], sight: Sight = "normal"): Lab {
	const l = rgb.map((c) => {
		const v = c / 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	const [r, g, b] =
		sight === "normal"
			? l
			: SIMULATED[sight].map((row) =>
					Math.min(1, Math.max(0, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])),
				);
	const [x, y, z] = [
		(0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047,
		0.2126729 * r + 0.7151522 * g + 0.072175 * b,
		(0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883,
	].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
	return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function ciede2000([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
	const rad = Math.PI / 180;
	const c = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
	const g = 0.5 * (1 - Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)));
	const [p1, p2] = [a1 * (1 + g), a2 * (1 + g)];
	const [c1, c2] = [Math.hypot(p1, b1), Math.hypot(p2, b2)];
	const hue = (y: number, x: number) =>
		x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / rad + 360) % 360;
	const [h1, h2] = [hue(b1, p1), hue(b2, p2)];
	const grey = c1 * c2 === 0;
	let turn = grey ? 0 : h2 - h1;
	if (turn > 180) turn -= 360;
	if (turn < -180) turn += 360;
	const dh = 2 * Math.sqrt(c1 * c2) * Math.sin((turn / 2) * rad);
	const l = (l1 + l2) / 2;
	const cm = (c1 + c2) / 2;
	const sum = h1 + h2;
	const h = grey
		? sum
		: Math.abs(h1 - h2) <= 180
			? sum / 2
			: sum < 360
				? (sum + 360) / 2
				: (sum - 360) / 2;
	const t =
		1 -
		0.17 * Math.cos((h - 30) * rad) +
		0.24 * Math.cos(2 * h * rad) +
		0.32 * Math.cos((3 * h + 6) * rad) -
		0.2 * Math.cos((4 * h - 63) * rad);
	const sl = 1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2);
	const sc = 1 + 0.045 * cm;
	const sh = 1 + 0.015 * cm * t;
	const turned =
		-Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad) *
		2 *
		Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7));
	return Math.sqrt(
		((l2 - l1) / sl) ** 2 +
			((c2 - c1) / sc) ** 2 +
			(dh / sh) ** 2 +
			turned * ((c2 - c1) / sc) * (dh / sh),
	);
}

/** Two nearer than this are hard to tell apart. */
export const ALIKE = 12;

/** The pairs of `colours` that `sight` finds hard to tell apart, the nearest first. */
export function alikeTo(
	colours: readonly (readonly number[])[],
	pairs: readonly (readonly [number, number])[],
	sight: Sight,
): (readonly [number, number])[] {
	const seen = colours.map((rgb) => labAs(rgb, sight));
	return pairs
		.map((pair) => ({ pair, apart: ciede2000(seen[pair[0]], seen[pair[1]]) }))
		.filter(({ apart }) => apart < ALIKE)
		.sort((a, b) => a.apart - b.apart)
		.map(({ pair }) => pair);
}
