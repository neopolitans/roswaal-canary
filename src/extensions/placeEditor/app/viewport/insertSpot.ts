/**
 * Where Insert Object (Ctrl+I, Cmd+I on a Mac) puts a new part: in front of
 * the camera, as Studio's does. On the view's centre ray, `INSERT_DISTANCE`
 * studs out; or, where a part or Terrain is nearer along it, against that,
 * the new one's box set out from the face so it sits on a floor or stands
 * off a wall. With the Move snap on, the centre keeps to its step, but not off the
 * face it rests on.
 *
 * Apart from the controller, so the maths can be tested without a view.
 */

/** How far out a part goes when nothing is nearer along the centre ray, in studs. */
export const INSERT_DISTANCE = 15;

/** What the centre ray met: how far along it, and which way that face looks (unit length). */
export interface InsertHit {
	t: number;
	normal: readonly number[];
}

/**
 * How far off a surface may be for what the 3D view's menu adds to rest on
 * it, in studs: as far as a drag looks for Terrain.
 */
export const AIMED_REACH = 4000;

/**
 * The centre of a new part, or a model's box, of `size` (studs, X Y Z, square to the world)
 * put in front of a camera at `eye` looking along `forward` (unit length).
 * `hit` is the first part the ray meets, if any; `snap` the Move snap's
 * step, 0 with it off. `reach` is how far off `hit` may be to rest on it:
 * past INSERT_DISTANCE (AIMED_REACH), the ray is one a press aimed, from the
 * 3D view's menu, and what it meets is where it goes, whatever its size.
 */
export function insertSpot(
	eye: readonly number[],
	forward: readonly number[],
	hit: InsertHit | null,
	size: readonly number[],
	snap: number,
	reach = INSERT_DISTANCE,
): number[] {
	const resting = hit !== null && hit.t > 0 && hit.t <= reach;
	const aimed = resting && reach > INSERT_DISTANCE;
	// A model too large to stand that near is put out where it is seen whole,
	// whatever is in the way, unless a press aimed it at what it meets.
	const round = Math.hypot(size[0], size[1], size[2]) / 2;
	if (round > INSERT_DISTANCE && !aimed)
		return snapped(
			eye.map((v, a) => v + forward[a] * round * 1.5),
			snap,
			null,
		);
	if (!resting)
		return snapped(
			eye.map((v, a) => v + forward[a] * INSERT_DISTANCE),
			snap,
			null,
		);
	const n = hit.normal;
	// How far the box reaches along the face's normal from its centre.
	const out = (Math.abs(n[0]) * size[0] + Math.abs(n[1]) * size[1] + Math.abs(n[2]) * size[2]) / 2;
	const centre = eye.map((v, a) => v + forward[a] * hit.t + n[a] * out);
	return snapped(centre, snap, n);
}

/**
 * `centre` held to the snap's step on each axis, but the one the face it
 * rests on looks along (`normal`), which would lift it off or sink it in.
 */
function snapped(centre: number[], snap: number, normal: readonly number[] | null): number[] {
	if (!(snap > 0)) return centre;
	return centre.map((v, a) =>
		normal && Math.abs(normal[a]) > 0.5 ? v : Math.round(v / snap) * snap || 0,
	);
}

/**
 * The nearer of a part the centre ray met and the Terrain it met, either
 * perhaps none: what a new part rests against.
 */
export function nearerHit(part: InsertHit | null, terrain: InsertHit | null): InsertHit | null {
	if (!part) return terrain;
	if (!terrain) return part;
	return terrain.t < part.t ? terrain : part;
}
