/**
 * Shapes made in the place, read back and let go of, between the 3D view that
 * draws them and DataModel's tree, which sends each change through the queue
 * as one step to undo and picks what it made (`placeActions.ts`).
 *
 * `readShapes` needs only the place's version and the rows, so the view runs
 * it itself. `makeShapes` and `forgetShapes` are the tree's: `wanted` brings
 * it out where none is mounted, and the request waits for it.
 */

import { type FlowShape, shapeName } from "../core/flow/recipe.js";
import { type PlaceOutline, SHAPE } from "../core/rbx/browse.js";
import { FLOW_ATTRIBUTE } from "../core/rbx/flowMark.js";
import { isSubclassOf } from "../core/roblox.js";
import { api, type PlaceArranged, type PlaceInstanceChange, type ShapeRead } from "./api.js";
import { INSERT_WAIT } from "./insertObject.js";
import { dropTreeAction, requestTreeAction, type TreeRequest } from "./placeActions.js";
import type { InstanceStep } from "./placeHistory.js";

/** What Make sends: shapes where they are in the world, and the pieces the view shows of each. */
export interface ShapesMake {
	shapes: readonly FlowShape[];
	counts: readonly number[];
	/** Left out, the pieces collide. */
	collide?: boolean;
	/** Rows of shapes these take the place of, each the one of its number. */
	replaces?: readonly number[];
	/** Left out, what was put on those moves with their surface. */
	carry?: boolean;
	/** The parts of brushes that have real ones, by what the recipes call them. */
	real?: Record<string, string>;
	/** The row of what they go in: Workspace, where it is left out. */
	parent?: number;
}

/** What the Model of a shape is shown as where classes are: no class of the engine's or of Roswaal's objects. */
export const SHAPE_CLASS = "Shape";

/** Whether the instance at `index` keeps the recipe of a shape. */
export const isShape = (outline: Pick<PlaceOutline, "nodes">, index: number): boolean =>
	((outline.nodes[index]?.[3] ?? 0) & SHAPE) !== 0;

/** Whether an instance of `className` may be laid along a line: a part, or a Model of them. */
export const isTip = (className: string): boolean =>
	className === "Model" || isSubclassOf(className, "BasePart");

/** Workspace's row. */
const workspaceOf = ({ classes, nodes }: PlaceOutline): number =>
	nodes.findIndex(([cls, , parent]) => parent === -1 && classes[cls] === "Workspace");

type ShapesChange = Extract<PlaceInstanceChange, { kind: "shapes" }>;

/** That as `POST /place/instance` takes it. */
export function shapesChange(made: ShapesMake, outline: PlaceOutline): ShapesChange {
	const { shapes, counts, collide, replaces, carry, real } = made;
	const old = replaces?.[0];
	return {
		kind: "shapes",
		index: made.parent ?? (old === undefined ? workspaceOf(outline) : outline.nodes[old][2]),
		shapes: [...shapes],
		counts: [...counts],
		...(collide === false ? { collide } : {}),
		...(replaces?.length ? { replaces: [...replaces] } : {}),
		...(carry === false ? { carry } : {}),
		...(real ? { real } : {}),
	};
}

/** What the notice an undo shows calls it. */
export function shapesLabel({ shapes, replaces }: ShapesMake): string {
	const what = shapes.length === 1 ? shapeName(shapes[0]) : `${shapes.length} shapes`;
	return `${replaces?.length ? "Edit" : "Make"} ${what}`;
}

/** The step that undoes it: what it replaced is picked again, else what it was made in, and by a redo what it made. */
export function shapesStep(
	answer: Partial<PlaceArranged> & { shapes?: number[]; undo?: PlaceInstanceChange },
	{ index, replaces }: ShapesChange,
	label: string,
): InstanceStep | null {
	if (!answer.undo) return null;
	return {
		kind: "instance",
		change: answer.undo,
		label,
		picks: { to: replaces?.length ? [...replaces] : [index], from: [...(answer.shapes ?? [])] },
	};
}

/** Asks the tree for `request`: resolves to whether it was made. `wanted` brings a tree out where there is none. */
function asked(request: Omit<TreeRequest, "done">, wanted?: () => void): Promise<boolean> {
	return new Promise((done) => {
		const all: TreeRequest = { ...request, done };
		if (requestTreeAction(all) === "done") return;
		wanted?.();
		// No tree came for it: what was drawn is there to try again.
		setTimeout(() => dropTreeAction(all) && done(false), INSERT_WAIT);
	});
}

/**
 * Makes `made` in the version `stamp` of the place: one step to undo, the new
 * Models picked. Resolves to whether it was made; where it was not, a notice
 * says why and the place is as it was.
 */
export const makeShapes = (
	stamp: string,
	made: ShapesMake,
	wanted?: () => void,
): Promise<boolean> =>
	asked({ action: "shapes", stamp, indexes: [...(made.replaces ?? [])], shapes: made }, wanted);

/** The shapes the Models at `indexes` were made from, as each now stands: see `POST /place/shapes`. */
export const readShapes = async (
	stamp: string,
	indexes: readonly number[],
): Promise<(ShapeRead | null)[]> => (await api.placeShapes(stamp, indexes)).shapes;

/** Parts of the place as a brush keeps them, and where and how large each is: see `POST /place/tips`. */
export const readTips = (stamp: string, tips: readonly (readonly number[])[]) =>
	api.placeTips(stamp, tips);

let waiting: ((file: string) => boolean) | null = null;
/** Who knows whether shapes drawn in a place are not in it yet: the 3D view's own. */
export const setShapesWaiting = (asked: (file: string) => boolean): void => {
	waiting = asked;
};
/** Whether shapes drawn in the place `file` of the project that is open are not in it yet. */
export const shapesWaitIn = (file: string): boolean => waiting?.(file) ?? false;

/** Forgets the shape the Model at `index` was made from: its parts stay, and it is a Model like any other. */
export const forgetShape = (stamp: string, index: number, wanted?: () => void): Promise<boolean> =>
	asked({ action: "forgetShape", stamp, indexes: [index] }, wanted);

/** The attribute edit that does it. */
export const FORGET = { name: FLOW_ATTRIBUTE, remove: true } as const;
