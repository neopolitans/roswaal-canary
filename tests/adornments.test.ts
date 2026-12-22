/**
 * Adornments and ForceFields as the scene sends them to the 3D view
 * (core/adornments.ts): which draw, where, in what colour, against the
 * place's depth or over everything, and kept between edits as a whole build
 * finds them.
 */

import { describe, expect, it } from "vitest";
import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { adornDraws } from "../src/extensions/placeEditor/app/viewport/adornments.js";
import {
	ADORN_COLUMN_SHIFT,
	ADORN_FORCEFIELD,
	ADORN_LINE,
	ADORN_OFFSET_SHIFT,
	ADORN_OFFSET_STEPS,
	ADORN_SCREEN,
	ADORN_SHADED,
	FORCEFIELD_GAP,
	modelBox,
	sceneAdornments,
	screenLook,
} from "../src/extensions/placeEditor/core/adornments.js";
import { buildPlaceScene, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { diffScene } from "../src/extensions/placeEditor/core/sceneDiff.js";
import { KeptScene, sceneDifference } from "../src/extensions/placeEditor/core/sceneKeep.js";

function inst(
	className: string,
	props: Record<string, [PropType, unknown]>,
	children: RbxInstance[] = [],
	name = className,
): RbxInstance {
	const made: RbxInstance = {
		className,
		name,
		parent: null,
		children,
		props: new Map<string, Prop>(
			Object.entries(props).map(([k, [type, value]]) => [k, { type, value }]),
		),
		service: false,
	};
	for (const child of children) child.parent = made;
	return made;
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const part = (name: string, at: number[], size: number[], ...kids: RbxInstance[]) =>
	inst(
		"Part",
		{
			CFrame: ["CFrame", { position: at, rotation: IDENTITY }],
			size: ["Vector3", size],
			Transparency: ["Float32", 0],
		},
		kids,
		name,
	);

function ids(root: RbxInstance): (i: RbxInstance) => number | undefined {
	const order = new Map<RbxInstance, number>();
	const walk = (at: RbxInstance) => {
		order.set(at, order.size);
		for (const c of at.children) walk(c);
	};
	walk(root);
	return (i) => order.get(i);
}

/** Rows of a list, each its 15 numbers. */
function rows(list: number[] | undefined): number[][] {
	const out: number[][] = [];
	for (let i = 0; list && i + SCENE_STRIDE <= list.length; i += SCENE_STRIDE)
		out.push(list.slice(i, i + SCENE_STRIDE));
	return out;
}
const rgba = (w: number) => [w & 255, (w >>> 8) & 255, (w >>> 16) & 255, w >>> 24];
const len = (r: number[], c: number) => Math.hypot(r[c * 3], r[c * 3 + 1], r[c * 3 + 2]);

describe("adornments in the scene", () => {
	it("draw a SelectionBox as twelve bars just outside its part, in Color3", () => {
		const target = part("Target", [10, 2, 0], [4, 2, 6]);
		const box = inst("SelectionBox", {
			Adornee: ["Ref", target],
			Color3: ["Color3", [1, 0.5, 0]],
			LineThickness: ["Float32", 0.2],
			Transparency: ["Float32", 0],
			SurfaceTransparency: ["Float32", 1],
		});
		const workspace = inst("Workspace", {}, [target, box]);
		const scene = buildPlaceScene(workspace, ids(workspace));
		const bars = rows(scene.adornments?.depth.block);
		expect(bars).toHaveLength(12);
		expect(scene.adornments?.top).toEqual({});
		for (const r of bars) {
			expect(rgba(r[12])).toEqual([255, 128, 0, 255]);
			// Never picked.
			expect(r[13]).toBe(0xfffffffe);
			// Each bar 0.2 square, its middle 0.1 outside the part's faces on two axes.
			expect(len(r, 1)).toBeCloseTo(0.2);
			expect(len(r, 2)).toBeCloseTo(0.2);
			const off = [Math.abs(r[9] - 10), Math.abs(r[10] - 2), Math.abs(r[11])];
			const out = off.filter((d, j) => Math.abs(d - ([2, 1, 3][j] + 0.1)) < 1e-6);
			expect(out).toHaveLength(2);
		}
	});

	it("fill a SelectionBox's faces in SurfaceColor3 under SurfaceTransparency 1", () => {
		const target = part("Target", [0, 0, 0], [2, 2, 2]);
		const box = inst("SelectionBox", {
			Adornee: ["Ref", target],
			SurfaceColor3: ["Color3", [0, 0, 1]],
			SurfaceTransparency: ["Float32", 0.5],
			Transparency: ["Float32", 1],
		});
		const workspace = inst("Workspace", {}, [target, box]);
		const [face, ...more] = rows(sceneAdornments(workspace)?.depth.block);
		expect(more).toHaveLength(0);
		expect(rgba(face[12])).toEqual([0, 0, 255, 128]);
		expect(len(face, 0)).toBeCloseTo(2.02);
	});

	it("go round a Model's bounding box, square to its pivot", () => {
		const a = part("A", [0, 0, 0], [2, 2, 2]);
		const b = part("B", [6, 3, 0], [2, 4, 2]);
		const model = inst("Model", {}, [a, b]);
		const box = modelBox(model);
		expect(box?.size).toEqual([8, 6, 2]);
		expect(box?.frame.position).toEqual([3, 2, 0]);
		const sel = inst("SelectionBox", { Adornee: ["Ref", model] });
		const workspace = inst("Workspace", {}, [model, sel]);
		expect(rows(sceneAdornments(workspace)?.depth.block)).toHaveLength(12);
	});

	it("draw nothing without an Adornee in Workspace, Visible off or Transparency 1", () => {
		const target = part("Target", [0, 0, 0], [2, 2, 2]);
		const elsewhere = part("Elsewhere", [0, 0, 0], [2, 2, 2]);
		inst("ReplicatedStorage", {}, [elsewhere]);
		const workspace = inst("Workspace", {}, [
			target,
			inst("SelectionBox", {}),
			inst("SelectionBox", { Adornee: ["Ref", elsewhere] }),
			inst("SelectionBox", { Adornee: ["Ref", target], Visible: ["Bool", false] }),
			inst("BoxHandleAdornment", { Adornee: ["Ref", target], Transparency: ["Float32", 1] }),
			inst("Handles", { Adornee: ["Ref", inst("Model", {})] }),
		]);
		expect(sceneAdornments(workspace)).toBeUndefined();
		expect(buildPlaceScene(workspace, ids(workspace)).adornments).toBeUndefined();
	});

	it("put handle adornments at the Adornee's CFrame times their own, and AlwaysOnTop over everything in ZIndex order", () => {
		const target = part("Target", [0, 10, 0], [2, 2, 2]);
		const workspace = inst("Workspace", {}, [
			target,
			inst("BoxHandleAdornment", {
				Adornee: ["Ref", target],
				CFrame: ["CFrame", { position: [0, 3, 0], rotation: IDENTITY }],
				Size: ["Vector3", [1, 2, 3]],
				Color3: ["Color3", [1, 0, 0]],
				Transparency: ["Float32", 0.25],
			}),
			inst("SphereHandleAdornment", {
				Adornee: ["Ref", target],
				AlwaysOnTop: ["Bool", true],
				ZIndex: ["Int32", 5],
				Radius: ["Float32", 2],
			}),
			inst("BoxHandleAdornment", {
				Adornee: ["Ref", target],
				Shading: ["Enum", 4],
				ZIndex: ["Int32", 1],
			}),
			inst("BoxHandleAdornment", {
				Adornee: ["Ref", target],
				SizeRelativeOffset: ["Vector3", [0, 1, 0]],
				Shading: ["Enum", 1],
			}),
		]);
		const a = sceneAdornments(workspace);
		const [box, shaded] = rows(a?.depth.block);
		expect(box.slice(9, 12)).toEqual([0, 13, 0]);
		expect([len(box, 0), len(box, 1), len(box, 2)]).toEqual([1, 2, 3]);
		expect(rgba(box[12])).toEqual([255, 0, 0, 191]);
		expect(box[14]).toBe(0);
		// SizeRelativeOffset is a share of the Adornee's half-size.
		expect(shaded.slice(9, 12)).toEqual([0, 11, 0]);
		expect(shaded[14]).toBe(ADORN_SHADED);
		expect(rows(a?.top.ball)[0][9 + 1]).toBe(10);
		expect(len(rows(a?.top.ball)[0], 0)).toBe(4);
		expect(rows(a?.top.block)).toHaveLength(1);
		expect(adornDraws(a).map((d) => [d.shape, d.top, d.count])).toEqual([
			["block", false, 2],
			["block", true, 1],
			["ball", true, 1],
		]);
	});

	it("stand a cylinder along its CFrame's Z, and point a cone and a line along LookVector", () => {
		const target = part("Target", [0, 0, 0], [1, 1, 1]);
		const workspace = inst("Workspace", {}, [
			target,
			inst("CylinderHandleAdornment", {
				Adornee: ["Ref", target],
				Height: ["Float32", 4],
				Radius: ["Float32", 0.5],
			}),
			inst("ConeHandleAdornment", {
				Adornee: ["Ref", target],
				Height: ["Float32", 2],
				Radius: ["Float32", 1],
			}),
			inst("LineHandleAdornment", {
				Adornee: ["Ref", target],
				Length: ["Float32", 6],
				Thickness: ["Float32", 3],
			}),
		]);
		const a = sceneAdornments(workspace);
		const [cylinder, line] = rows(a?.depth.cylinder);
		expect(cylinder.slice(0, 3)).toEqual([0, 0, 4]);
		expect(len(cylinder, 1)).toBe(1);
		const [cone] = rows(a?.depth.cone);
		// The mesh's point is +X: along -Z, its middle half its height out.
		expect(cone.slice(0, 3)).toEqual([-0, -0, -2]);
		expect(cone.slice(9, 12)).toEqual([0, 0, -1]);
		expect(line.slice(9, 12)).toEqual([0, 0, -3]);
		expect(len(line, 1)).toBe(3);
		expect(line[14] & ADORN_LINE).toBe(ADORN_LINE);
	});

	it("draw Handles off each face Faces names, the same size on the screen, over everything", () => {
		const target = part("Target", [0, 0, 0], [2, 4, 2]);
		const workspace = inst("Workspace", {}, [
			target,
			// Right, Top and Front.
			inst("Handles", { Adornee: ["Ref", target], Faces: ["Faces", 1 | 2 | 32] }),
			inst("Handles", { Adornee: ["Ref", target], Faces: ["Faces", 2], Style: ["Enum", 1] }),
			inst("ArcHandles", { Adornee: ["Ref", target], Axes: ["Axes", 4] }),
		]);
		const a = sceneAdornments(workspace);
		const balls = rows(a?.top.ball);
		expect(balls.map((r) => r.slice(9, 12))).toEqual([
			[1, 0, 0],
			[0, 2, 0],
			[0, 0, -1],
		]);
		for (const r of balls) {
			expect(r[14] & ADORN_SCREEN).toBe(ADORN_SCREEN);
			expect((r[14] >>> ADORN_COLUMN_SHIFT) & 3).toBe(0);
			expect((r[14] >> ADORN_OFFSET_SHIFT) / ADORN_OFFSET_STEPS).toBeGreaterThan(1);
		}
		expect(rows(a?.top.cone)).toHaveLength(1);
		// The arrow's shaft and the ring's pieces.
		expect(rows(a?.top.cylinder)).toHaveLength(1 + 48);
		expect(a?.depth).toEqual({});
	});

	it("packs a screen row's offset as a signed number of steps", () => {
		const look = screenLook(ADORN_SHADED, 1, -2.5);
		expect(look & 3).toBe(ADORN_SHADED);
		expect((look >>> ADORN_COLUMN_SHIFT) & 3).toBe(1);
		expect((look | 0) >> ADORN_OFFSET_SHIFT).toBe(-2.5 * ADORN_OFFSET_STEPS);
	});

	it("wrap a visible ForceField's Model's parts in shells, and none for one off or outside a Model", () => {
		const a = part("A", [0, 0, 0], [2, 4, 2]);
		const root = inst("Part", {
			CFrame: ["CFrame", { position: [0, 2, 0], rotation: IDENTITY }],
			size: ["Vector3", [2, 2, 1]],
			Transparency: ["Float32", 1],
		});
		const model = inst("Model", {}, [a, root, inst("ForceField", {})]);
		const off = inst("Model", {}, [
			part("B", [9, 0, 0], [1, 1, 1]),
			inst("ForceField", { Visible: ["Bool", false] }),
		]);
		const workspace = inst("Workspace", {}, [model, off, inst("ForceField", {})]);
		const a2 = sceneAdornments(workspace);
		// The fully transparent part has none.
		const [shell, ...more] = rows(a2?.depth.block);
		expect(more).toHaveLength(0);
		expect(shell[14]).toBe(ADORN_FORCEFIELD);
		expect(len(shell, 0)).toBeCloseTo(2 + 2 * FORCEFIELD_GAP);
		expect(len(shell, 1)).toBeCloseTo(4 + 2 * FORCEFIELD_GAP);
	});

	it("are kept between edits as a whole build finds them", () => {
		const target = part("Target", [0, 0, 0], [2, 2, 2]);
		const box = inst("SelectionBox", { Adornee: ["Ref", target] });
		const workspace = inst("Workspace", {}, [target, box, part("Other", [5, 0, 0], [1, 1, 1])]);
		const idOf = ids(workspace);
		const kept = KeptScene.of(workspace, idOf);
		expect(sceneDifference(kept.scene, buildPlaceScene(workspace, idOf))).toBeUndefined();
		// The part moved: the box follows.
		const before = kept.scene;
		target.props.set("CFrame", {
			type: "CFrame",
			value: { position: [0, 5, 0], rotation: IDENTITY },
		});
		const patch = kept.edited([target]);
		expect(sceneDifference(kept.scene, buildPlaceScene(workspace, idOf))).toBeUndefined();
		expect(patch?.fields.adornments).toEqual(diffScene(before, kept.scene).fields.adornments);
		expect(patch?.fields.adornments).toBeDefined();
		// Hidden: gone from the scene, and the patch says so.
		box.props.set("Visible", { type: "Bool", value: false });
		const gone = kept.edited([box]);
		expect(kept.scene.adornments).toBeUndefined();
		expect(gone && "adornments" in gone.fields).toBe(true);
		expect(sceneDifference(kept.scene, buildPlaceScene(workspace, idOf))).toBeUndefined();
	});
});
