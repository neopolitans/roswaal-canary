/**
 * What a person put on a shape when it is made again (instanceCarry.ts): each
 * thing on its spot of the surface, whole, its joints good, and what was in a
 * piece in the piece there now is; and all of it back by one undo.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaceInstanceChange } from "../src/app/api.js";
import type { FlowShape, PathShape, RingsShape, Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { addressOf, carry, type Frame } from "../src/core/flow/surface.js";
import { moveShape, spinShape } from "../src/core/flow/transform.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { type CFrameValue, pathOf, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import { writeProperty } from "../src/core/rbx/edit.js";
import { composeFrame } from "../src/core/rbx/frames.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { sceneDifference } from "../src/extensions/placeEditor/core/sceneKeep.js";
import { somePath, someRings, tidy } from "./flowshapes.js";
import { type Answer, find, making, type Opened, opened, rowOf, whole } from "./shapeplaces.js";

const FORMATS = ["binary", "xml"] as const;
vi.setConfig({ testTimeout: 60_000 });
let on: Opened;
afterEach(() => on?.done());

const RINGS: RingsShape = tidy(
	moveShape(spinShape(someRings(3), [1, 3, 0.4], 50, [0, 0, 0]), [120.5, 14, -87.25]),
);
const WIDER: RingsShape = tidy({
	...RINGS,
	rings: RINGS.rings.map((ring) => ({ ...ring, rx: ring.rx * 1.7, rz: ring.rz * 1.4 })),
	s: { ...RINGS.s, turn: RINGS.s.turn + 40, rows: RINGS.s.rows + 2 },
});

const frameOf = ({ position, rotation: r }: CFrameValue): Frame => ({
	o: position as Vec,
	r: [0, 1, 2].map((axis) => [r[axis], r[3 + axis], r[6 + axis]]) as Frame["r"],
});
const cframe = (inst: RbxInstance, prop = "CFrame") => inst.props.get(prop)?.value as CFrameValue;
const inverse = ({ position: p, rotation: r }: CFrameValue): CFrameValue => ({
	position: [0, 1, 2].map((i) => -(r[i] * p[0] + r[3 + i] * p[1] + r[6 + i] * p[2])) as Vec,
	rotation: [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => r[col * 3 + row])),
});
/** Where `b` is, seen from `a`. */
const between = (a: CFrameValue, b: CFrameValue) => composeFrame(inverse(a), b);
const near = (a: CFrameValue, b: CFrameValue, by = 2e-3) => {
	a.position.forEach((v, i) => {
		expect(Math.abs(v - b.position[i])).toBeLessThan(by);
	});
	a.rotation.forEach((v, i) => {
		expect(Math.abs(v - b.rotation[i])).toBeLessThan(by);
	});
};

/** A place with `f` made in it, and a hand to do things to it. */
async function place(format: (typeof FORMATS)[number], f: FlowShape) {
	on = await opened(
		format === "binary" ? blankPlaceBytes() : new TextEncoder().encode(blankPlaceXml()),
	);
	let at = await on.tree();
	const row = (name: string) => rowOf(at.outline, name);
	const change = async (body: PlaceInstanceChange) => {
		at = await on.send(at.stamp, body);
		return at;
	};
	const hand = {
		row,
		change,
		add: async (parent: string | number, className: string, name: string) => {
			const index = typeof parent === "number" ? parent : row(parent);
			return (await change({ kind: "add", index, className, name })).index as number;
		},
		set: async (index: number, property: string, value: unknown) => {
			await on.post("/place/property", { stamp: at.stamp, index, property, value });
			at = await on.tree();
		},
		/** The part or Model at `index` put at `frame`. */
		put: async (index: number, frame: CFrameValue, property = "CFrame") =>
			change({ kind: "frames", index, sets: [{ index, property, ...frame }] } as never),
		replace: async (next: FlowShape, more = {}) =>
			change(making(row(SHAPE), [next], { replaces: [row(SHAPE)], ...more })),
		/** The place as it now is. */
		now: () => at,
		/** References set in the file, as Studio sets those of a joint: `from`'s `prop` at `to`, each a path. */
		wire: async (list: readonly (readonly [from: string, prop: string, to: string])[]) => {
			let bytes: Uint8Array = await on.saved();
			for (const [from, prop, to] of list) {
				const doc = readRbx(bytes);
				const by = (name: string) => doc.instances.find((i) => pathOf(i).join("/") === name);
				bytes = writeProperty(bytes, doc, by(from) as RbxInstance, prop, by(to));
			}
			await on.done();
			on = await opened(bytes);
			at = await on.tree();
		},
	};
	await change(making(row("Workspace"), [f]));
	const SHAPE =
		at.outline.nodes[at.shapes?.[0] as number][1] === "Path 1"
			? "Workspace/Shapes/Path 1"
			: "Workspace/Shapes/Rings 1";
	return { ...hand, SHAPE };
}

/** A spot just off the middle of the piece `k`, turned some way of its own. */
const spot = (f: FlowShape, k: number, off = 0.8): CFrameValue => {
	const q = shapePieces(f)[k];
	return {
		position: q.p.map((v, i) => Math.fround(v + q.y[i] * off)) as Vec,
		rotation: [0.36, 0.48, -0.8, -0.8, 0.6, 0, 0.48, 0.64, 0.6].map(Math.fround),
	};
};

const FAR: CFrameValue = { position: [400, 4, 4], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };

/**
 * A shape with a lamp on it, a Model of two welded parts, a hook in a Folder
 * and a stone far off; in one of its pieces a light, an attachment and a
 * decal; the lamp welded to a piece, and a value elsewhere that names one.
 */
async function dressed(format: (typeof FORMATS)[number]) {
	const p = await place(format, RINGS);
	const { add, set, put, row, SHAPE } = p;
	const n = shapePieces(RINGS).length;
	const third = Math.floor(n / 3);
	await put(await add(SHAPE, "Part", "Lamp"), spot(RINGS, third));
	await add(SHAPE, "Model", "Bird");
	const body = spot(RINGS, third * 2);
	await put(await add(`${SHAPE}/Bird`, "Part", "Body"), body);
	await put(await add(`${SHAPE}/Bird`, "Part", "Wing"), {
		...body,
		position: body.position.map((v) => v + 1) as Vec,
	});
	await add(SHAPE, "Folder", "Hooks");
	await put(await add(`${SHAPE}/Hooks`, "Part", "Hook"), spot(RINGS, 5));
	await put(await add(SHAPE, "Part", "Stone"), FAR);
	await add("Workspace", "ObjectValue", "Watcher");

	const piece = () => {
		const { nodes } = p.now().outline;
		const [first] = nodes.flatMap((node, i) =>
			node[2] === row(SHAPE) && node[1] === "Plate" ? [i] : [],
		);
		return first === undefined ? row(`${SHAPE}/Wedge`) : first;
	};
	const home = piece();
	await add(home, "PointLight", "Glow");
	await add(piece(), "Attachment", "Spark");
	await add(piece(), "Decal", "Sticker");
	const spark = p.now().outline.nodes.findIndex((node) => node[1] === "Spark");
	await put(spark, { position: [0.5, 0.25, 0], rotation: [0, 0, 1, 0, 1, 0, -1, 0, 0] });
	await add(`${SHAPE}/Lamp`, "WeldConstraint", "Hold");
	await add(`${SHAPE}/Bird/Wing`, "Weld", "Joint");
	// Its name is every other piece's: one of its own, for the references to it.
	await set(piece(), "Name", "Held");
	await p.wire([
		[`${SHAPE}/Lamp/Hold`, "Part0Internal", `${SHAPE}/Lamp`],
		[`${SHAPE}/Lamp/Hold`, "Part1Internal", `${SHAPE}/Held`],
		[`${SHAPE}/Bird/Wing/Joint`, "Part0", `${SHAPE}/Bird/Body`],
		[`${SHAPE}/Bird/Wing/Joint`, "Part1", `${SHAPE}/Bird/Wing`],
		["Workspace/Watcher", "Value", `${SHAPE}/Held`],
	]);
	await set(row(`${SHAPE}/Held`), "Name", "Plate");
	return p;
}

const model = (bytes: Uint8Array, p: { SHAPE: string }) => find(bytes, p.SHAPE);
const named = (shape: RbxInstance, name: string) => {
	const inst = [...walk([shape])].find((i) => i.name === name);
	if (!inst) throw new Error(`no ${name}`);
	return inst;
};

/** The scene the 3D view is given, against one built from the place as it is saved. */
async function sceneIsWhole(stamp: string, bytes: Uint8Array) {
	const other = await opened(bytes);
	const { stamp: there } = await other.tree();
	const scene = ({ session }: Opened, stamp: string) =>
		session.handle("GET", "/place/scene", { query: { stamp } }) as unknown as Promise<PlaceScene>;
	const differs = sceneDifference(await scene(on, stamp), await scene(other, there));
	await other.done();
	expect(differs).toBeUndefined();
}

describe.each(FORMATS)("things on a shape in a %s place", (format) => {
	// An XML place is read whole at every change: what does not hang on the format is tried once.
	const once = it.skipIf(format === "xml");
	it("stay on their spots of it, whole, and come back by one undo", async () => {
		const p = await dressed(format);
		const before = await on.saved();
		const old = model(before, p);
		const [read] = await on.read(p.now().stamp, [p.row(p.SHAPE)]);
		expect(read).toMatchObject({ same: true, changes: [] });
		await sceneIsWhole(p.now().stamp, before);
		const done = await p.replace(WIDER);
		const after = await on.saved();
		const now = model(after, p);
		await sceneIsWhole(done.stamp, after);

		// Each by its own frame: where the surface takes that.
		const spots: [string, CFrameValue][] = [
			["Lamp", cframe(named(old, "Lamp"))],
			["Hook", cframe(named(old, "Hook"))],
			// The Model has no pivot of its own: its first part says where it is.
			["Body", cframe(named(old, "Body"))],
		];
		const want = carry(
			RINGS,
			WIDER,
			spots.map(([, frame]) => frameOf(frame)),
		);
		spots.forEach(([name, was], i) => {
			expect(want[i].loose).toBeUndefined();
			const is = frameOf(cframe(named(now, name)));
			for (const [a, b] of [[is.o, want[i].o], ...is.r.map((axis, k) => [axis, want[i].r[k]])])
				a.forEach((v, k) => {
					expect(Math.abs(v - b[k])).toBeLessThan(1e-3);
				});
			expect(Math.hypot(...is.o.map((v, k) => v - was.position[k]))).toBeGreaterThan(0.2);
		});
		// Whole: the bird is the bird, and no thing is another size.
		near(
			between(cframe(named(now, "Body")), cframe(named(now, "Wing"))),
			between(cframe(named(old, "Body")), cframe(named(old, "Wing"))),
		);
		for (const name of ["Lamp", "Body", "Wing", "Hook", "Stone"])
			expect(named(now, name).props.get("size")).toEqual(named(old, name).props.get("size"));
		// Far off it was not on it, and it is not moved.
		expect(cframe(named(now, "Stone"))).toEqual(cframe(named(old, "Stone")));
		// The lamp, the bird, the hook, and what is in the piece.
		expect(done.carried?.lost).toEqual([]);
		expect(done.carried?.moved).toBeGreaterThanOrEqual(4);

		// What was in one piece is in one new piece, near where the old one went.
		const home = named(now, "Glow").parent as RbxInstance;
		expect(home.parent).toBe(now);
		expect(now.children.indexOf(home)).toBeLessThan(shapePieces(WIDER).length);
		for (const name of ["Spark", "Sticker"]) expect(named(now, name).parent).toBe(home);
		const wasHome = named(old, "Glow").parent as RbxInstance;
		const [there] = carry(RINGS, WIDER, [frameOf(cframe(wasHome))]);
		expect(Math.hypot(...cframe(home).position.map((v, i) => v - there.o[i]))).toBeLessThan(3);
		const spark = composeFrame(cframe(wasHome), cframe(named(old, "Spark")));
		const [flown] = carry(RINGS, WIDER, [frameOf(spark)]);
		const sparkNow = composeFrame(cframe(home), cframe(named(now, "Spark")));
		sparkNow.position.forEach((v, i) => {
			expect(Math.abs(v - flown.o[i])).toBeLessThan(2e-3);
		});

		// The lamp is welded to that piece, held as it stands; the bird's own joint is as it was.
		const hold = named(now, "Hold").props;
		expect(hold.get("Part1Internal")?.value).toBe(home);
		near(
			hold.get("CFrame0")?.value as CFrameValue,
			between(cframe(named(now, "Lamp")), cframe(home)),
		);
		expect(named(now, "Joint").props.get("C0")).toEqual(named(old, "Joint").props.get("C0"));
		expect((named(now, "Joint").props.get("Part1")?.value as RbxInstance).name).toBe("Wing");
		expect(pathOf(find(after, "Workspace/Watcher").props.get("Value")?.value as never)).toEqual(
			pathOf(home),
		);

		const back = await p.change(done.undo);
		expect(whole(await on.saved())).toEqual(whole(before));
		await sceneIsWhole(back.stamp, before);
		const again = await p.change(back.undo);
		expect(whole(await on.saved())).toEqual(whole(after));
		await p.change(again.undo);
		expect(whole(await on.saved())).toEqual(whole(before));
	});

	once("stay where they are where asked, and what was in a piece is in one still", async () => {
		const p = await dressed(format);
		const old = model(await on.saved(), p);
		const done = await p.replace(WIDER, { carry: false });
		expect(done.carried?.lost ?? []).toEqual([]);
		const now = model(await on.saved(), p);
		for (const name of ["Lamp", "Body", "Wing", "Hook", "Stone"])
			expect(cframe(named(now, name))).toEqual(cframe(named(old, name)));
		const home = named(now, "Glow").parent;
		expect(home?.parent).toBe(now);
		expect(named(now, "Hold").props.get("Part1Internal")?.value).toBe(home);
	});

	once("do not stir at all where the shape is made again as it was", async () => {
		const p = await dressed(format);
		const old = model(await on.saved(), p);
		const red = tidy({ ...RINGS, s: { ...RINGS.s, c1: "#ff0000" } });
		const done = await p.replace(red);
		expect(done.carried).toBeUndefined();
		const now = model(await on.saved(), p);
		for (const name of ["Lamp", "Body", "Wing", "Hook", "Stone"])
			expect(cframe(named(now, name))).toEqual(cframe(named(old, name)));
		// In the very piece it was in.
		const at = (shape: RbxInstance) =>
			shape.children.indexOf(named(shape, "Glow").parent as RbxInstance);
		expect(at(now)).toBe(at(old));
	});

	once("may be shapes themselves, moved whole and still what they were made from", async () => {
		const p = await place(format, RINGS);
		const q = shapePieces(RINGS)[12];
		const ribbon = tidy({
			...somePath(9, { piece: 0.5, w0: 0.3, w1: 0.4, w2: 0.2 }),
			pts: [0, 1, 2, 3].map((i) => ({ p: [i * 14, 8 + i * 6, 0] as Vec })),
		});
		// It starts at [0, 8, 0] of its own space: that end is on the piece.
		const small = tidy(moveShape(ribbon, [q.p[0], q.p[1] - 8, q.p[2]]));
		await p.change(making(p.row(p.SHAPE), [small]));
		const inner = `${p.SHAPE}/Path 1`;
		const old = find(await on.saved(), inner);
		const was = cframe(old, "WorldPivotData");
		// Its pivot is out of reach of the surface, and one end of it is not.
		expect(carry(RINGS, WIDER, [frameOf(was)])[0].loose).toBe(true);
		const done = await p.replace(WIDER);
		const [read] = await on.read(done.stamp, [rowOf(done.outline, inner)]);
		expect(read).toMatchObject({ same: true, changes: [] });
		const now = find(await on.saved(), inner);
		const is = cframe(now, "WorldPivotData");
		expect(is.position).not.toEqual(was.position);
		now.children.forEach((part, i) => {
			near(between(is, cframe(part)), between(was, cframe(old.children[i])));
		});
	});

	it("are put at the nearest spot, and said to be lost, where theirs is gone", async () => {
		const long: PathShape = tidy({
			...somePath(4, { locks: 1 }),
			pts: [0, 1, 2, 3, 4, 5].map((i) => ({ p: [i * 6, 20, (i % 2) * 3] as Vec })),
		});
		const p = await place(format, long);
		const n = shapePieces(long).length;
		await p.add(p.SHAPE, "Folder", "Birds");
		await p.put(await p.add(`${p.SHAPE}/Birds`, "Part", "First"), spot(long, 1));
		await p.put(await p.add(`${p.SHAPE}/Birds`, "Part", "Last"), spot(long, n - 2));
		const short = tidy({ ...long, pts: long.pts.slice(0, 3) });
		const done: Answer = await p.replace(short);
		expect(done.carried?.lost.map((i) => done.outline.nodes[i][1])).toEqual(["Last"]);
		const now = model(await on.saved(), p);
		const at = cframe(named(now, "Last")).position as Vec;
		expect(addressOf(short, at)).not.toBeNull();
	});
});

it("move together where they are joined, by the one surest of its spot", async () => {
	const p = await place("binary", RINGS);
	await p.put(await p.add(p.SHAPE, "Part", "Lamp"), spot(RINGS, 9));
	// Out of reach of the surface, on a chain from the lamp.
	const chain = { ...spot(RINGS, 9), position: spot(RINGS, 9, 30).position };
	await p.put(await p.add(p.SHAPE, "Part", "Weight"), chain);
	await p.add(`${p.SHAPE}/Weight`, "WeldConstraint", "Chain");
	await p.wire([
		[`${p.SHAPE}/Weight/Chain`, "Part0Internal", `${p.SHAPE}/Lamp`],
		[`${p.SHAPE}/Weight/Chain`, "Part1Internal", `${p.SHAPE}/Weight`],
	]);
	const old = model(await on.saved(), p);
	await p.replace(WIDER);
	const now = model(await on.saved(), p);
	expect(cframe(named(now, "Weight"))).not.toEqual(cframe(named(old, "Weight")));
	near(
		between(cframe(named(now, "Lamp")), cframe(named(now, "Weight"))),
		between(cframe(named(old, "Lamp")), cframe(named(old, "Weight"))),
		0.01,
	);
});
