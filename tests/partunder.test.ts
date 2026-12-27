/** A press takes hold of the part a tap there picks: `viewport/geometry.ts`. */

import { expect, it } from "vitest";
import {
	isBehind,
	partUnder,
	rayHit,
} from "../src/extensions/placeEditor/app/viewport/geometry.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";

/** Blocks, each a middle, how deep it is and an id: 4 studs square. */
function scene(blocks: [x: number, z: number, deep: number, id: number][]): PlaceScene {
	const none = () =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
		) as PlaceScene["kinds"];
	const rows = blocks.flatMap(([x, z, deep, id]) => [
		...[4, 0, 0, 0, 4, 0, 0, 0, deep],
		...[x, 0, z, 0xff336699, id, 0],
	]);
	const block = { data: instanceData(rows), count: blocks.length };
	const more = { centre: [0, 0, 0] as [number, number, number], radius: 10, transparent: 0 };
	return { kinds: { ...none(), block }, translucent: none(), ...more };
}
const EYE = [0, 0, 20];
const AHEAD = [0, 0, -1];

it("is the one the view says is there, of two whose faces lie in one another", () => {
	const two = scene([
		[0, 0, 2, 5],
		[1, 0, 2, 8],
	]);
	expect(rayHit(two, EYE, AHEAD)?.id).toBe(5);
	expect(partUnder(two, EYE, AHEAD)?.id).toBe(5);
	expect(partUnder(two, EYE, AHEAD, 8)).toMatchObject({ id: 8, t: 19 });
	expect(partUnder(two, EYE, AHEAD, 5)).toMatchObject({ id: 5, t: 19 });
});
it("is where the ray meets that one, though it goes by something before it, and as far off as what is beside it at an edge", () => {
	const some = scene([
		[0, 5, 2, 1],
		[0, 0, 2, 2],
		[9, 0, 2, 3],
	]);
	expect(partUnder(some, EYE, AHEAD, 2)).toMatchObject({ id: 2, t: 19 });
	expect(partUnder(some, EYE, AHEAD, 3)).toMatchObject({ id: 3, t: 14 });
});
it("is nothing where the view shows none of them, as beside a mesh in its box", () => {
	expect(partUnder(scene([[0, 0, 2, 5]]), EYE, AHEAD, -1)).toBe(null);
});
it("is behind a hill that comes before it, and not in ground that is level with it", () => {
	const hill = (at: number) => (most: number) => at < most;
	expect(isBehind(19, AHEAD, hill(12))).toBe(true);
	expect(isBehind(19, AHEAD, hill(25))).toBe(false);
	expect(isBehind(19, AHEAD, hill(18.95))).toBe(false);
	// In lengths of the ray, whatever those are.
	expect(isBehind(9.5, [0, 0, -2], hill(9.4))).toBe(true);
	expect(isBehind(9.5, [0, 0, -2], hill(9.48))).toBe(false);
});
