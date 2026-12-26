/**
 * What a person put on a shape, moved with the surface it is on when the
 * shape is made again: a lantern hung from a rope stays on its spot of the
 * rope, turned as the rope there now is, and keeps its size.
 *
 * A thing is a part or a Model directly in the shape's Model, with everything
 * in it, or one in a Folder there; or what is in one of its pieces. Each is
 * moved whole, by its own frame (`flow/surface.ts`), or where that is out of
 * reach of the surface, by whatever of it is nearest. Things joined to each
 * other go together, as one that was turned from another would be off its
 * joint. What is in a piece goes into the new piece nearest to where the old
 * one is carried: there is no other part for a light to be in.
 */

import type { FlowShape, Vec } from "../flow/recipe.js";
import { carrier, type Frame, ON_SURFACE, type Surface, surfaceOf } from "../flow/surface.js";
import { isSubclassOf } from "../roblox.js";
import { type CFrameValue, type Prop, type RbxInstance, walk } from "./dom.js";
import { composeFrame, worldFrames } from "./frames.js";
import type { Made, Setting } from "./instanceArrange.js";

/** A shape made again: what it was, what it is, and the Models of both. */
export interface Remade {
	before: FlowShape;
	after: FlowShape;
	/** The pieces of the old one, and what else is directly in its Model. */
	pieces: readonly RbxInstance[];
	own: readonly RbxInstance[];
	/** What is in the pieces that is theirs, and on the new ones already. */
	theirs?: ReadonlySet<RbxInstance>;
	/** The new Model, its pieces its children, and its place among those made. */
	model: RbxInstance;
	made: number;
}

export interface CarriedAlong {
	/** Where what was in a piece goes. */
	into: { item: RbxInstance; parent: Made }[];
	sets: Setting<RbxInstance>[];
	/** Pieces something points at, and the new piece each gives way to. */
	instead: ({ was: RbxInstance } & Made)[];
	/** Things that were moved, and those whose spot is gone: they are at the nearest there is. */
	moved: RbxInstance[];
	lost: RbxInstance[];
}

const frameOf = ({ position, rotation: r }: CFrameValue): Frame => ({
	o: position as Vec,
	r: [0, 1, 2].map((axis) => [r[axis], r[3 + axis], r[6 + axis]]) as Frame["r"],
});
const cframeOf = ({ o, r }: Frame): CFrameValue => ({
	position: o,
	rotation: [0, 1, 2].flatMap((row) => r.map((axis) => axis[row])),
});
const inverse = ({ position: p, rotation: r }: CFrameValue): CFrameValue => {
	const across = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => r[col * 3 + row]));
	return {
		position: [0, 1, 2].map(
			(i) => -(across[i * 3] * p[0] + across[i * 3 + 1] * p[1] + across[i * 3 + 2] * p[2]),
		) as Vec,
		rotation: across,
	};
};
/** As a place keeps it, 32 bits a number. */
const rounded = ({ position, rotation }: CFrameValue): CFrameValue => ({
	position: position.map((v) => Math.fround(v) || 0) as Vec,
	rotation: rotation.map((v) => Math.fround(v) || 0),
});
const setting = (inst: RbxInstance, prop: string, value: CFrameValue): Setting<RbxInstance> => ({
	inst,
	prop,
	to: { type: inst.props.get(prop)?.type as Prop["type"], value: rounded(value) },
});
/** Whether `by` moves nothing that anybody could see: it is then not moved at all. */
const isStill = ({ position, rotation }: CFrameValue, about: readonly number[]): boolean =>
	rotation.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-5) &&
	position.every(
		(v, i) =>
			Math.abs(
				v +
					rotation[i * 3] * about[0] +
					rotation[i * 3 + 1] * about[1] +
					rotation[i * 3 + 2] * about[2] -
					about[i],
			) < 1e-3,
	);

const at = (inst: RbxInstance | undefined): CFrameValue | undefined => {
	const value = inst?.props.get("CFrame")?.value as CFrameValue | undefined;
	return value?.rotation ? value : undefined;
};
const isPart = (inst: RbxInstance) => isSubclassOf(inst.className, "BasePart");

/** One thing: what is moved with it, the frame it is moved by, and the piece it was in. */
interface Thing {
	inst: RbxInstance;
	frame: CFrameValue;
	piece?: RbxInstance;
}

/** Points asked for of all the things whose own frame is out of reach, at most. */
const ASKED = 6000;

/**
 * Where a thing touches a surface its own middle is far from, a pole's foot
 * or a tree's root: of the middles, faces and corners of its parts the one
 * nearest to it, or undefined with none in reach.
 */
function gripOf(inst: RbxInstance, surface: Surface, left: { asks: number }): Frame | undefined {
	let best: Frame | undefined;
	let near = Number.POSITIVE_INFINITY;
	for (const part of walk([inst])) {
		const frame = isPart(part) ? at(part) : undefined;
		const size = part.props.get("size")?.value as number[] | undefined;
		if (!frame || !size) continue;
		const { o, r } = frameOf(frame);
		for (let k = 0; k < 27; k++) {
			const away = [k % 3, Math.floor(k / 3) % 3, Math.floor(k / 9)].map((v) => v - 1);
			// Its middle, and what is half its size away along one axis or all three.
			if (![0, 1, 3].includes(away.filter(Boolean).length)) continue;
			if (left.asks-- <= 0) return best;
			const p = o.map((v, i) =>
				r.reduce((sum, axis, a) => sum + (axis[i] * away[a] * size[a]) / 2, v),
			) as Vec;
			const found = surface.find(p, undefined, Math.min(ON_SURFACE, near));
			if (!found || found.far >= near) continue;
			near = found.far;
			best = { o: p, r };
		}
	}
	return best;
}

/** What of `own` stands somewhere: a Folder is its things, and what has no place of its own is none. */
function thingsOf(own: readonly RbxInstance[]): Thing[] {
	return own.flatMap((inst): Thing[] => {
		if (inst.className === "Folder") return thingsOf(inst.children);
		const [first] = worldFrames([inst]);
		if (!first || !(isPart(inst) || isSubclassOf(inst.className, "Model"))) return [];
		// Its own frame, or that of the first part in a Model with no pivot of its own.
		return [{ inst, frame: first.value as CFrameValue }];
	});
}

/** The two ends of each joint there is, by the properties they are in. */
function* jointsIn(all: Iterable<RbxInstance>) {
	const ends = new Map<string, readonly [string, string] | null>();
	for (const joint of all) {
		let own = ends.get(joint.className);
		if (own === undefined) {
			own =
				joint.className === "WeldConstraint"
					? ["Part0Internal", "Part1Internal"]
					: isSubclassOf(joint.className, "JointInstance")
						? ["Part0", "Part1"]
						: null;
			ends.set(joint.className, own);
		}
		if (!own) continue;
		const [a, b] = own.map((prop) => joint.props.get(prop)?.value as RbxInstance | null);
		if (a && b) yield { joint, a, b };
	}
}

/** The piece of `parts` nearest to `p`: the one it is in or closest to, and of several the one whose middle is. */
function nearestTo(parts: readonly RbxInstance[]): (p: readonly number[]) => number {
	const boxes = parts.map((part) => {
		const { position: o, rotation: r } = at(part) as CFrameValue;
		const s = (part.props.get("size")?.value ?? [0, 0, 0]) as number[];
		return { o, r, s };
	});
	return (p) => {
		let best = 0;
		let near = Number.POSITIVE_INFINITY;
		let middle = Number.POSITIVE_INFINITY;
		boxes.forEach(({ o, r, s }, k) => {
			const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
			const far = Math.hypot(d[0], d[1], d[2]);
			let off = 0;
			for (let axis = 0; axis < 3; axis++) {
				const along = d[0] * r[axis] + d[1] * r[3 + axis] + d[2] * r[6 + axis];
				off += Math.max(0, Math.abs(along) - s[axis] / 2) ** 2;
			}
			if (off > near + 1e-6 || (off > near - 1e-6 && far >= middle)) return;
			near = off;
			middle = far;
			best = k;
		});
		return best;
	};
}

/**
 * Where everything on a shape goes as it is made again. `all` is every
 * instance of the place: what points at a piece may be anywhere. With `move`
 * false nothing is moved, and only what was in a piece finds another.
 */
export function carriedAlong(
	{ before, after, pieces, own, theirs, model, made }: Remade,
	all: readonly RbxInstance[],
	move: boolean,
): CarriedAlong {
	const isPiece = new Set(pieces);
	const inPieces = pieces.flatMap((piece) =>
		piece.children.filter((inst) => !theirs?.has(inst)).map((inst) => ({ inst, piece })),
	);

	// What points at a piece from outside them all, class by class: hardly any holds a reference.
	const pointed = new Set<RbxInstance>();
	const refers = new Map<string, boolean>();
	for (const inst of all) {
		let asks = refers.get(inst.className);
		if (asks === undefined) {
			asks = [...inst.props.values()].some((prop) => prop.type === "Ref");
			refers.set(inst.className, asks);
		}
		if (!asks) continue;
		for (const { type, value } of inst.props.values())
			if (type === "Ref" && isPiece.has(value as RbxInstance)) pointed.add(value as RbxInstance);
	}

	const things = thingsOf(own);
	for (const { inst, piece } of inPieces) {
		const [first] = worldFrames([inst]);
		if (first) things.push({ inst, piece, frame: first.value as CFrameValue });
	}
	const homes = [...new Set([...inPieces.map(({ piece }) => piece), ...pointed])].filter(at);
	const nothing: CarriedAlong = { into: [], sets: [], instead: [], moved: [], lost: [] };
	if (things.length === 0 && homes.length === 0) return nothing;

	// An Attachment stands somewhere too, though it says where from its part.
	const attached = inPieces.flatMap(({ inst, piece }) => {
		const [home, off] = [at(piece), at(inst)];
		return isSubclassOf(inst.className, "Attachment") && home && off
			? [{ inst, piece, frame: composeFrame(home, off) }]
			: [];
	});
	const frames = [
		...things.map((thing) => thing.frame),
		...homes.map((piece) => at(piece) as CFrameValue),
		...attached.map((one) => one.frame),
	].map(frameOf);
	const carried = move
		? carrier(before, frames)(after)
		: frames.map((frame): Frame & { lost?: true; loose?: true } => frame);
	const left = { asks: ASKED };
	const surface = carried.some((one) => one.loose) ? surfaceOf(before) : null;
	things.forEach((thing, i) => {
		const grip = surface && carried[i].loose && gripOf(thing.inst, surface, left);
		if (!grip) return;
		thing.frame = cframeOf(grip);
		[carried[i]] = carrier(before, [grip])(after);
	});

	// Joined things go as the one of them that is surest of its spot.
	const thingOf = new Map<RbxInstance, number>();
	things.forEach(({ inst }, i) => {
		for (const one of walk([inst])) if (isPart(one)) thingOf.set(one, i);
	});
	const lead = things.map((_, i) => i);
	const leader = (i: number): number => {
		let top = i;
		while (lead[top] !== top) top = lead[top];
		lead[i] = top;
		return top;
	};
	const unsure = (i: number) => (carried[i].loose ? 2 : carried[i].lost ? 1 : 0);
	const joints = [...jointsIn(all)];
	for (const { a, b } of joints) {
		const [i, j] = [thingOf.get(a), thingOf.get(b)];
		if (i === undefined || j === undefined) continue;
		const [p, q] = [leader(i), leader(j)];
		if (p === q) continue;
		if (unsure(p) < unsure(q) || (unsure(p) === unsure(q) && p < q)) lead[q] = p;
		else lead[p] = q;
	}

	const sets: Setting<RbxInstance>[] = [];
	const now = new Map<RbxInstance, CFrameValue>();
	const set = (inst: RbxInstance, prop: string, value: CFrameValue) => {
		const one = setting(inst, prop, value);
		sets.push(one);
		if (prop === "CFrame") now.set(inst, one.to.value as CFrameValue);
	};
	const moved: RbxInstance[] = [];
	const lost: RbxInstance[] = [];
	things.forEach(({ inst }, i) => {
		const by = leader(i);
		const shift = composeFrame(cframeOf(carried[by]), inverse(things[by].frame));
		if (carried[by].lost) lost.push(inst);
		if (isStill(shift, things[i].frame.position)) return;
		moved.push(inst);
		for (const { inst: one, stored, value } of worldFrames([inst]))
			set(one, stored, composeFrame(shift, value as CFrameValue));
	});

	// A new piece for what was in an old one, or points at it.
	const parts = model.children;
	const nearest = nearestTo(parts);
	const pieceFor = new Map(
		homes.map((piece, i) => [piece, nearest(carried[things.length + i].o)] as const),
	);
	const into = inPieces.map(({ inst, piece }) => ({
		item: inst,
		parent: { made, at: 1 + (pieceFor.get(piece) ?? 0) },
	}));
	attached.forEach(({ inst, piece, frame }, i) => {
		const spot = carried[things.length + homes.length + i];
		const part = at(parts[pieceFor.get(piece) ?? 0]) as CFrameValue;
		if (spot.lost) lost.push(inst);
		// Where it is in the piece it is now in, unless that is where it was in the old one.
		const off = composeFrame(inverse(part), cframeOf(spot));
		const same = composeFrame(off, inverse(at(inst) as CFrameValue));
		if (!isStill(same, [0, 0, 0])) sets.push(setting(inst, "CFrame", off));
		if (!isStill(composeFrame(cframeOf(spot), inverse(frame)), frame.position)) moved.push(inst);
	});
	const instead = [...pointed]
		.filter((piece) => pieceFor.has(piece))
		.map((was) => ({ was, made, at: 1 + (pieceFor.get(was) as number) }));

	// A joint to a piece holds what it held where that now is.
	const standing = (part: RbxInstance): CFrameValue | undefined => {
		const k = pieceFor.get(part);
		return k === undefined ? (now.get(part) ?? at(part)) : at(parts[k]);
	};
	for (const { joint, a, b } of joints) {
		// Or to something that stays where one of the two was moved.
		if (!isPiece.has(a) && !isPiece.has(b) && now.has(a) === now.has(b)) continue;
		const [p, q] = [standing(a), standing(b)];
		if (!p || !q) continue;
		const between = composeFrame(inverse(p), q);
		const c1 = joint.props.get("C1")?.value as CFrameValue | undefined;
		if (joint.props.has("CFrame0")) set(joint, "CFrame0", between);
		else if (c1?.rotation && joint.props.has("C0")) set(joint, "C0", composeFrame(between, c1));
	}
	return { into, sets, instead, moved, lost };
}
