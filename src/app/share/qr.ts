/**
 * A QR code of up to 78 bytes, which an address at home with its code is well
 * within: version 4, level L, and the first of the masks. Written for this,
 * after the standard (ISO/IEC 18004), so that no address is given to anybody
 * to draw one.
 */

const SIZE = 33;
const WORDS = 80;
const CHECKS = 20;
export const LONGEST = 78;

/** Arithmetic in GF(256), which its check words are made in. */
function checkWords(words: readonly number[]): number[] {
	const exp: number[] = [];
	const log: number[] = [];
	for (let i = 0, x = 1; i < 255; i++) {
		exp[i] = x;
		log[x] = i;
		x <<= 1;
		if (x > 255) x ^= 0x11d;
	}
	const times = (a: number, b: number) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);
	let maker = [1];
	for (let i = 0; i < CHECKS; i++) {
		const next = new Array<number>(maker.length + 1).fill(0);
		maker.forEach((g, j) => {
			next[j] ^= g;
			next[j + 1] ^= times(g, exp[i]);
		});
		maker = next;
	}
	const rest = [...words, ...new Array<number>(CHECKS).fill(0)];
	for (let i = 0; i < words.length; i++) {
		const first = rest[i];
		if (first)
			maker.forEach((g, j) => {
				rest[i + j] ^= times(g, first);
			});
	}
	return rest.slice(words.length);
}

function wordsOf(text: string): number[] {
	const data = new TextEncoder().encode(text);
	if (data.length > LONGEST) throw new Error("That is too long for the code.");
	const bits: number[] = [];
	const put = (value: number, count: number) => {
		for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1);
	};
	put(4, 4);
	put(data.length, 8);
	for (const byte of data) put(byte, 8);
	put(0, Math.min(4, WORDS * 8 - bits.length));
	while (bits.length % 8) bits.push(0);
	const words: number[] = [];
	for (let i = 0; i < bits.length; i += 8)
		words.push(Number.parseInt(bits.slice(i, i + 8).join(""), 2));
	for (let odd = false; words.length < WORDS; odd = !odd) words.push(odd ? 0x11 : 0xec);
	return words;
}

/** Its squares, row by row: true for a dark one. */
export function qr(text: string): boolean[][] {
	const words = wordsOf(text);
	const stream = [...words, ...checkWords(words)].flatMap((word) =>
		[7, 6, 5, 4, 3, 2, 1, 0].map((i) => (word >> i) & 1),
	);
	const at: (number | null)[][] = Array.from({ length: SIZE }, () =>
		new Array<number | null>(SIZE).fill(null),
	);
	const set = (row: number, column: number, dark: boolean) => {
		if (row >= 0 && column >= 0 && row < SIZE && column < SIZE) at[row][column] = dark ? 1 : 0;
	};
	const ring = (y: number, x: number) => Math.max(Math.abs(y), Math.abs(x));
	for (const [row, column] of [
		[3, 3],
		[3, SIZE - 4],
		[SIZE - 4, 3],
	])
		for (let y = -4; y <= 4; y++)
			for (let x = -4; x <= 4; x++) set(row + y, column + x, ring(y, x) === 3 || ring(y, x) <= 1);
	for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(26 + y, 26 + x, ring(y, x) !== 1);
	for (let i = 8; i < SIZE - 8; i++) {
		if (at[6][i] === null) set(6, i, i % 2 === 0);
		if (at[i][6] === null) set(i, 6, i % 2 === 0);
	}
	setFormat(set);
	const fixed = at.map((row) => row.map((one) => one !== null));
	let next = 0;
	for (let right = SIZE - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5;
		for (let v = 0; v < SIZE; v++)
			for (const column of [right, right - 1]) {
				const row = ((right + 1) & 2) === 0 ? SIZE - 1 - v : v;
				if (!fixed[row][column])
					at[row][column] = (stream[next++] ?? 0) ^ ((row + column) % 2 === 0 ? 1 : 0);
			}
	}
	return at.map((row) => row.map((one) => one === 1));
}

/** Which level and mask it has, twice over: level L, mask 0. */
function setFormat(set: (row: number, column: number, dark: boolean) => void): void {
	const data = 1 << 3;
	let rest = data << 10;
	for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
	const format = ((data << 10) | rest) ^ 0x5412;
	const bit = (i: number) => ((format >> i) & 1) === 1;
	const round = [
		...[0, 1, 2, 3, 4, 5, 7, 8].map((column) => [8, column]),
		...[7, 5, 4, 3, 2, 1, 0].map((row) => [row, 8]),
	];
	round.forEach(([row, column], i) => {
		set(row, column, bit(14 - i));
	});
	for (let i = 0; i < 7; i++) set(SIZE - 1 - i, 8, bit(14 - i));
	for (let i = 0; i < 8; i++) set(8, SIZE - 8 + i, bit(7 - i));
	set(SIZE - 8, 8, true);
}

/** The path of its dark squares, in a box of `QR_BOX` with the white edge it needs. */
export const QR_BOX = SIZE + 8;
export const qrPath = (text: string): string =>
	qr(text)
		.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : "")))
		.join("");
