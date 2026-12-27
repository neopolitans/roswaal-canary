/** Shapes scaled in Studio as Models are, turned and moved: what is read of them is what they are now (`readFlow`). */

import { describe, expect, it } from "vitest";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import type { FlowPiece } from "../src/core/flow/pieces.js";
import { type FlowShape, type PathShape, readRecipe, type Vec } from "../src/core/flow/recipe.js";
import { packRecipe, unpackRecipe } from "../src/core/flow/recipePack.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { sizeShape } from "../src/core/flow/transform.js";
import { waterShape } from "../src/core/flow/waterBrush.js";
import type { CFrameValue, RbxInstance } from "../src/core/rbx/dom.js";
import { composeFrame } from "../src/core/rbx/frames.js";
import { type FlowMade, flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import {
	someBreaker,
	someFall,
	someLoop,
	somePath,
	someRings,
	someSwell,
	someWake,
	someWave,
	tidy,
} from "./flowshapes.js";

/** How the handles left the author's rings: tilted and turned about every way. */
const TILT = [
	0.9961947, 0.0871557, 0, -0.0616285, 0.704416, 0.7071067, 0.0616284, -0.704416, 0.7071068,
];

function set(inst: RbxInstance, prop: string, value: unknown): void {
	const was = inst.props.get(prop);
	inst.props.set(prop, { ...(was ?? { type: "Float32" }), value } as never);
}
/** `model` as Studio leaves one scaled by its handles, then tilted and moved: 32 bits of every number. */
function scaled(model: RbxInstance, by: number): RbxInstance {
	const pivot = model.props.get("WorldPivotData")?.value as CFrameValue;
	const to: CFrameValue = {
		position: pivot.position.map((v, i) => Math.fround(v + [-3.4, 3.204, 5.474][i])) as Vec,
		rotation: TILT.map(Math.fround),
	};
	for (const part of model.children) {
		const { position, rotation } = part.props.get("CFrame")?.value as CFrameValue;
		const off = position.map((v, i) => (v - pivot.position[i]) * by);
		const now = composeFrame(to, { position: off as Vec, rotation });
		set(part, "CFrame", {
			position: now.position.map(Math.fround),
			rotation: now.rotation?.map(Math.fround),
		});
		const size = part.props.get("size")?.value as number[];
		set(
			part,
			"size",
			size.map((v) => Math.fround(v * by)),
		);
	}
	const was = (model.props.get("ScaleFactor")?.value as number | undefined) ?? 1;
	set(model, "ScaleFactor", Math.fround(was * by));
	set(model, "WorldPivotData", to);
	set(model, "ModelMeshCFrame", to);
	return model;
}
const read = (model: RbxInstance): FlowMade => {
	const made = readFlow(model);
	if (!made || "problem" in made) throw new Error(made?.problem ?? "no recipe");
	return made;
};
/** The furthest any piece is from where its part is, or another size than it, studs. */
function offBy(pieces: readonly FlowPiece[], parts: readonly RbxInstance[]): number {
	let most = 0;
	pieces.forEach(({ p, s }, i) => {
		const { position } = parts[i].props.get("CFrame")?.value as CFrameValue;
		const size = parts[i].props.get("size")?.value as number[];
		for (let k = 0; k < 3; k++)
			most = Math.max(most, Math.abs(p[k] - position[k]), Math.abs(s[k] - size[k]));
	});
	return most;
}

const FACTORS = [0.37, 1.2699, 2.5, 11];
const SHAPES: [string, FlowShape][] = [
	...[1, 3, 6].map((i): [string, FlowShape] => [`rings ${i}`, someRings(i)]),
	["rings cut to fit", someRings(2, { skin: "fitted" })],
	...[1, 2, 5].map((i): [string, FlowShape] => [`path ${i}`, somePath(i)]),
	...[2, 4].map((i): [string, FlowShape] => [`loop ${i}`, someLoop(i)]),
	["fall 1", someFall(1)],
	["fall 3", someFall(3)],
	["swell", someSwell(0)],
	["wave", someWave(1)],
	["wave as they are made now", someBreaker(1)],
	["wake", someWake()],
];

describe.each(FACTORS)("scaled %s times and tilted", (by) => {
	it.each(SHAPES)("%s is taken along, piece for piece", (_, shape) => {
		const model = scaled(flowModel(shape, "One"), by);
		const made = read(model);
		expect(made.changes).toEqual([]);
		expect(made.same).toBe(true);
		const pieces = shapePieces(made.shape);
		// A number rounded may have a piece or two of hundreds cut otherwise.
		expect(Math.abs(pieces.length - model.children.length)).toBeLessThan(3);
		if (pieces.length === model.children.length)
			expect(offBy(pieces, model.children)).toBeLessThan(0.03 + by * 0.02);

		// Made again it is what it was, and scaled once more it is that too.
		const again = flowModel(made.shape, "One");
		expect(Math.abs(again.children.length - pieces.length)).toBeLessThan(3);
		expect(read(again)).toMatchObject({ same: true });
		expect(read(scaled(again, 1.7)).changes).toEqual([]);
	});

	it("so is a line of every brush there is", () => {
		const pts = Array.from({ length: 8 }, (_, i) => ({
			p: [i * 3, 6 + 2 * Math.sin(i), 2 * Math.cos(i * 0.8)],
			n: [0, 1, 0],
		}));
		for (const brush of OWN_BRUSHES.flatMap((set) => set.brushes)) {
			const drawn =
				"kind" in brush
					? waterShape(brush as never)
					: ({ type: "path", pts, face: [0, 1, 0], s: brush.s } as unknown as PathShape);
			if (!drawn) continue;
			const made = read(scaled(flowModel(tidy(drawn), "One"), by));
			expect(made.changes, brush.id).toEqual([]);
		}
	});
});

describe("the grain of a shape", () => {
	const shape = someRings(3);
	const large = tidy({ ...sizeShape(shape, [4, 4, 4], [0, 0, 0]), grain: 4 });

	it("has its pieces laid out as they were, however large it is now", () => {
		const [a, b] = [shapePieces(shape), shapePieces(large)];
		expect(b).toHaveLength(a.length);
		// Without it other ones come of it: small gaps closed that were too small to be.
		const { grain: _, ...plain } = large;
		expect(shapePieces(plain).length).not.toBe(a.length);
	});
	it("is kept with it, packed too, and is not there where it is 1", () => {
		const back = unpackRecipe(packRecipe(large) ?? "");
		expect(readRecipe(back).shape).toEqual(large);
		expect(tidy({ ...shape, grain: 1 })).toEqual(shape);
		expect(readRecipe({ ...shape, grain: "much" }).problem).toMatch(/grain/);
	});
	it("hangs down in the world where it is turned, too", () => {
		const turned = tidy({
			...somePath(1, { sag: 0.3 }),
			r: [
				[0, 1, 0],
				[-1, 0, 0],
				[0, 0, 1],
			],
		} as PathShape);
		const sized = tidy({ ...sizeShape(turned, [2, 2, 2], [0, 0, 0]), grain: 2 });
		const [a, b] = [shapePieces(turned), shapePieces(sized)];
		expect(b).toHaveLength(a.length);
		a.forEach(({ p }, i) => {
			for (let k = 0; k < 3; k++) expect(b[i].p[k]).toBeCloseTo(p[k] * 2, 1);
		});
	});
	it("lets a length be as much smaller, and of no other shape", () => {
		const line = somePath(1, { thick: 0.05 });
		const small = { ...sizeShape(line, [0.3, 0.3, 0.3], [0, 0, 0]), grain: 0.3 };
		expect(tidy(small).s.thick).toBeCloseTo(0.015);
		const { grain: _, ...plain } = small;
		expect(tidy(plain).s.thick).toBe(0.05);
	});
});
