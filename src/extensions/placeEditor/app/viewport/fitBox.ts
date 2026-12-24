/** Fit all: where the camera stands for everything to be in the picture. */

/** The lowest and highest corner of a box square to the world, in studs. */
export interface Box {
	low: number[];
	high: number[];
}

export function boxesTogether(a: Box, b: Box): Box {
	return {
		low: a.low.map((v, i) => Math.min(v, b.low[i])),
		high: a.high.map((v, i) => Math.max(v, b.high[i])),
	};
}

/** A little room round what is framed. */
const ROOM = 1.05;

/**
 * How far from a box's middle a camera turned by `yaw` and `pitch` stands to
 * have all of it in view: `tan` is of half the picture's angle up and down,
 * `aspect` its width by its height. By its corners, as a wide, flat
 * landscape needs far less than the ball round it would.
 */
export function fitDistance(
	{ low, high }: Box,
	{ yaw, pitch }: { yaw: number; pitch: number },
	tan: number,
	aspect: number,
): number {
	const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
	const right = [cy, 0, -sy];
	const back = [cp * sy, sp, cp * cy];
	const up = [-sp * sy, cp, -sp * cy];
	const half = low.map((v, a) => (high[a] - v) / 2);
	let far = 0;
	for (let i = 0; i < 8; i++) {
		const corner = half.map((h, a) => ((i >> a) & 1 ? h : -h));
		const along = (axis: number[]) => corner.reduce((sum, v, a) => sum + v * axis[a], 0);
		const out = Math.max(Math.abs(along(right)) / (tan * aspect), Math.abs(along(up)) / tan);
		far = Math.max(far, along(back) + out * ROOM);
	}
	return far;
}
