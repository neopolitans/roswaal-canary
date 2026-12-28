/**
 * How far back the eye is put in an orthographic view, for whatever asks where
 * a way into the view comes to.
 *
 * With no perspective every way in is the same way, and each begins somewhere
 * else. What draws and picks asks for one eye and a way from it, so it is
 * given an eye very far behind the camera, as an angle as much narrower: over
 * a thousand studs its ways part by less than a pixel's tenth. What it finds
 * is as far off as that eye is. `aheadOf` says how far before the camera that
 * is, and `offOf` how far off it looks to be, which is as far as all else, for
 * what is so near or so large as a share of that. Neither changes a view with
 * perspective.
 *
 * It is kept here for all of them, as a page has one view that is drawn in.
 */

/** So far behind the camera, studs: within what a sketch's file takes a place to be. */
export const FAR_BACK = 5e6;

let back = 0;
let off = 0;
let cut = 0;
/**
 * Says how the view is: `by` studs behind a camera that is `dist` from what it
 * looks at, 0 with perspective; and how far from the eye what is seen begins.
 */
export function standBack(by: number, dist: number, begins = 0): void {
	back = by;
	off = dist;
	cut = begins;
}
export const stoodBack = (): number => back;
/** How far from the eye what is seen begins: nothing before that is drawn, or met. */
export const seenFrom = (): number => cut;
/** Whether `eye` is one that is put so far back. */
export const isFarBack = ([x, y, z]: ArrayLike<number> & Iterable<number>): boolean =>
	Math.abs(x) + Math.abs(y) + Math.abs(z) > FAR_BACK / 2;

/** How far before the camera what is `far` from the eye is. */
export const aheadOf = (far: number): number => far - back;
/** How far off what is `far` from the eye looks to be. */
export const offOf = (far: number): number => (back > 0 ? off : far);
/** `share` of the way there, 1 being all of it. */
export const shareOf = (far: number, share: number): number =>
	back > 0 ? far - off * (1 - share) : far * share;
/** How much narrower the angle the eye sees by is than the camera's. */
export const narrower = (): number => (back > 0 ? off / (off + back) : 1);
