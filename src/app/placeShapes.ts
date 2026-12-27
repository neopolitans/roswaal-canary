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
import { groupedInstances, type InstanceStep, type PlaceStep } from "./placeHistory.js";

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
	/** The row of what new ones go in: Workspace's Folder of shapes, or a model file's top, where it is left out. */
	parent?: number;
	/** What the step that undoes it is known by: `stepsMadeBy`. */
	id?: string;
}

/** What the Model of a shape is shown as where classes are: no class of the engine's or of Roswaal's objects. */
export const SHAPE_CLASS = "Shape";

/** Whether the instance at `index` keeps the recipe of a shape. */
export const isShape = (outline: Pick<PlaceOutline, "nodes">, index: number): boolean =>
	((outline.nodes[index]?.[3] ?? 0) & SHAPE) !== 0;

/** Whether an instance of `className` may be laid along a line: a part, or a Model of them. */
export const isTip = (className: string): boolean =>
	className === "Model" || isSubclassOf(className, "BasePart");

/**
 * What shapes go in, of what is `picked`: a Folder in Workspace, picked by
 * itself. That is only ever done in DataModel, and meant; a Model is picked by
 * every press on a part of it, and whatever was looked at last would have what
 * is drawn next. Undefined for none: they go in Workspace's own Folder of them,
 * or at the top of a model file.
 */
export function shapesParent(outline: PlaceOutline, picked: readonly number[]): number | undefined {
	const [at] = picked;
	const classOf = (row: number) => outline.classes[outline.nodes[row]?.[0]];
	if (picked.length !== 1 || classOf(at) !== "Folder") return undefined;
	let top = at;
	while (outline.nodes[top][2] !== -1) top = outline.nodes[top][2];
	return classOf(top) === "Workspace" ? at : undefined;
}

/** Workspace's row. */
const workspaceOf = ({ classes, nodes }: PlaceOutline): number =>
	nodes.findIndex(([cls, , parent]) => parent === -1 && classes[cls] === "Workspace");

type ShapesChange = Extract<PlaceInstanceChange, { kind: "shapes" }>;

/** The pieces of new shapes sent at once: a second or two's work, whatever there is of it. */
const AT_ONCE = 40_000;

/**
 * `made` as so many changes, one after another: what takes the place of others
 * is in the first, and new ones go in as many as it takes.
 */
export function shapesParts(made: ShapesMake, most = AT_ONCE): ShapesMake[] {
	const { shapes, counts, replaces, ...how } = made;
	const old = replaces?.length ?? 0;
	// Where that is may be numbered anew by the first of them.
	if (old && made.parent !== undefined) return [made];
	const parts: { shapes: FlowShape[]; counts: number[] }[] = [{ shapes: [], counts: [] }];
	let all = 0;
	shapes.forEach((f, i) => {
		let part = parts[parts.length - 1];
		all += counts[i];
		if (i >= old && part.shapes.length > 0 && all > most) {
			part = { shapes: [], counts: [] };
			parts.push(part);
			all = counts[i];
		}
		part.shapes.push(f);
		part.counts.push(counts[i]);
	});
	return parts.map((part, i) => ({ ...how, ...part, ...(i === 0 && old ? { replaces } : {}) }));
}

/**
 * `rows` of the place as they are once the trees at `added` went in, which are
 * the rows of `nodes`, as it is with them: among the others, by their names.
 */
export function pushedOn(
	rows: readonly number[],
	added: readonly number[],
	nodes: PlaceOutline["nodes"],
): number[] {
	const trees = [...added]
		.sort((a, b) => a - b)
		.map((at) => {
			return [at, sizeAt(nodes, at)];
		});
	return rows.map((row) => trees.reduce((now, [at, many]) => (now >= at ? now + many : now), row));
}

/** That as `POST /place/instance` takes it. */
export function shapesChange(made: ShapesMake, outline: PlaceOutline): ShapesChange {
	const { shapes, counts, collide, replaces, carry, real } = made;
	return {
		kind: "shapes",
		index: made.parent ?? workspaceOf(outline),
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
	id?: string,
): InstanceStep | null {
	if (!answer.undo) return null;
	return {
		kind: "instance",
		change: answer.undo,
		label,
		...(id === undefined ? {} : { by: id }),
		picks: { to: replaces?.length ? [...replaces] : [index], from: [...(answer.shapes ?? [])] },
	};
}

/** So many shapes made at once are one step: a thousand presses are no way back. */
const ONE_BY_ONE = 200;

/** How many rows of `nodes` the tree at `at` is. */
function sizeAt(nodes: PlaceOutline["nodes"], at: number): number {
	let end = at + 1;
	while (end < nodes.length && nodes[end][2] >= at) end++;
	return end - at;
}

/**
 * The step that undoes making the shapes at `made`, the rows of `nodes` they
 * are in the order they were drawn, as one for each of them: the last is
 * undone first, and by then those after a shape are gone.
 */
export function shapesEach(
	step: InstanceStep,
	made: readonly number[],
	nodes: PlaceOutline["nodes"],
): InstanceStep[] {
	const { change, by, picks } = step;
	/** Its row while none after it is there. */
	const rowAt = (i: number) =>
		made.slice(i + 1).reduce((n, row) => n - (row < made[i] ? sizeAt(nodes, row) : 0), made[i]);
	return made.map((row, i): InstanceStep => {
		const own = rowAt(i);
		// The Folder of them goes with the first, where it was made for that.
		const isFolder = i === 0 && change.kind === "delete" && change.index !== row;
		return {
			kind: "instance",
			change: isFolder ? change : { kind: "delete", index: own },
			label: `Make ${nodes[row][1]}`,
			...(by === undefined ? {} : { by }),
			picks: { to: i > 0 ? [rowAt(i - 1)] : [...(picks?.to ?? [])], from: [own] },
		};
	});
}

type ShapesAnswer = Awaited<ReturnType<typeof api.placeChange>>;

/**
 * `made` sent in its parts, each to the place the one before left, as one step
 * to undo, which for new shapes says what undoes each of them. Where one is refused, those before it are taken out again, and the
 * place is as it was. `heard` has each answer as it comes, `picked` the rows
 * of all that was made as they are after the last.
 */
export async function sendShapes(
	made: ShapesMake,
	{ stamp, outline }: { stamp: string; outline: PlaceOutline },
	heard: (body: PlaceInstanceChange, answer: ShapesAnswer) => void,
): Promise<{ answer: ShapesAnswer; step: PlaceStep | null; picked: number[]; lost: number[] }> {
	const label = shapesLabel(made);
	const steps: (InstanceStep | null)[] = [];
	const parts = shapesParts(made);
	let [at, now] = [stamp, outline];
	let picked: number[] = [];
	let lost: number[] = [];
	const each: InstanceStep[] = [];
	let answer: ShapesAnswer | null = null;
	const send = async (body: PlaceInstanceChange) => {
		const one = await api.placeChange(at, body);
		at = one.stamp;
		heard(body, one);
		return one;
	};
	for (const part of parts) {
		const body = shapesChange(part, now);
		try {
			answer = await send(body);
		} catch (err) {
			for (const step of steps.reverse()) if (step) await send(step.change);
			throw err;
		}
		const shapes = answer.shapes ?? [];
		const { nodes } = answer.outline;
		if (steps.length > 0 && shapes.length > 0) {
			// The Folder of them too, where this part is the first that needed it.
			const home = nodes[shapes[0]][2];
			const all = pushedOn([now.nodes.length], shapes, nodes)[0] === nodes.length ? shapes : [home];
			[picked, lost] = [pushedOn(picked, all, nodes), pushedOn(lost, all, nodes)];
		}
		picked = [...picked, ...shapes];
		lost = [...lost, ...(answer.carried?.lost ?? [])];
		const step = shapesStep(answer, body, label, made.id);
		steps.push(step);
		if (step) each.push(...shapesEach(step, shapes, nodes));
		now = answer.outline;
	}
	const all = groupedInstances(steps, label);
	const several = !made.replaces?.length && each.length > 1 && each.length <= ONE_BY_ONE;
	const step =
		all && several ? { ...all, each: each.map((one) => ({ ...one, of: each.length })) } : all;
	return { answer: answer as ShapesAnswer, step, picked, lost };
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
