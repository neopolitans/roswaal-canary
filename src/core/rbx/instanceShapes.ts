/**
 * Shapes made in a place, and made again in place of what an earlier Make
 * left: the change `instances.ts` writes. Put in Workspace, new ones go in its
 * one Folder for them, `Shapes`, which is made where there is none of that name
 * right in Workspace; put in anything else, they go in that. A Folder named or
 * put otherwise since is somebody's own, and is not looked for. A model file
 * has none: they are at its top, as who inserts it wants them. Those that take the place of others are one
 * `Arrange`: each new Model goes where the old one was among its siblings,
 * under its name, holding what a person had put in it and set on it, and what
 * pointed at the old one points at it. What was put on it goes with the
 * surface it is on (`instanceCarry.ts`). Only the old one's pieces go.
 *
 * Which of a Model's parts are its pieces is `readFlow`'s to say.
 */

import { type FlowShape, readRecipe, shapeName } from "../flow/recipe.js";
import { attributeEntries, encodeAttributes } from "./attributes.js";
import { type CFrameValue, type Prop, RbxError, type RbxInstance } from "./dom.js";
import { composeFrame } from "./frames.js";
import type { Made, Put } from "./instanceArrange.js";
import { type CarriedAlong, carriedAlong } from "./instanceCarry.js";
import {
	FLOW_ATTRIBUTE,
	type FlowMade,
	flowFolder,
	flowModels,
	flowName,
	type RealModels,
	readFlow,
	SHAPES_FOLDER,
} from "./instanceFlow.js";
import type { InstanceChange, InstanceRef } from "./instances.js";

/** The pieces are not as many as the page showed: the page and the host shape them otherwise. */
export class ShapesDiffer extends RbxError {}

export interface ShapesAsked {
	/** Recipes, as the page gave them: read here before anything is made of one. */
	shapes: readonly unknown[];
	/** Pieces the page showed, one number for each shape. */
	counts: readonly number[];
	collide: boolean;
	/** The Models the shapes take the place of, each the one of its number: more of either is allowed. */
	replaces: readonly RbxInstance[];
	/** Whether what is on them moves with their surface: else it stays where it is in the world. */
	carry: boolean;
	/** The file is a model's: what stands for Workspace in it is its top, and holds them as they are. */
	model?: boolean;
	/** Every instance of the place. */
	all: readonly RbxInstance[];
	/** The parts of brushes, as the page has them; those of what is replaced are read from that. */
	real?: RealModels;
}

export interface ShapesMade {
	change: InstanceChange;
	/** Each shape's Model, in the order of the shapes: where it is once the change is made. */
	models: RbxInstance[];
	/** What of the place goes with everything in it: the pieces of Models no shape takes the place of. */
	pieces: RbxInstance[];
	/** What was moved with a surface, and what is no longer on the spot it was, which is gone. */
	moved: RbxInstance[];
	lost: RbxInstance[];
}

/** What a new Model has of its own, and what Studio works out from the parts it had. */
const NOT_KEPT =
	/^(Name|UniqueId|HistoryId|WorldPivotData|ScaleFactor|NeedsPivotMigration|ModelMesh.*|Slim.*)$/;

const isDressed = (f: FlowShape): boolean => f.type === "path" && !!f.s.tips?.real;

/** Whether `name` is one a shape called `word` was given for that, as `flowName` does. */
const isPlain = (name: string, word: string): boolean =>
	name.startsWith(`${word} `) && /^\d+$/.test(name.slice(word.length + 1));

/** What `old` was given by hand, on `model`: its tags, attributes and settings, and its pivot as it was moved. */
function keepOn(
	model: RbxInstance,
	old: RbxInstance,
	was: FlowMade,
	instead: ReadonlyMap<RbxInstance, RbxInstance>,
): void {
	const gone = new Set([old, ...was.pieces]);
	for (const [name, prop] of old.props) {
		if (NOT_KEPT.test(name)) continue;
		if (name === "AttributesSerialize") {
			const entries = attributeEntries(prop.value as Uint8Array) ?? [];
			const own = attributeEntries(model.props.get(name)?.value as Uint8Array) ?? [];
			const others = entries.filter((entry) => entry.name !== FLOW_ATTRIBUTE);
			model.props.set(name, { type: prop.type, value: encodeAttributes([...others, ...own]) });
		} else if (prop.type === "Ref") {
			const to = prop.value as RbxInstance | null;
			const value = !to ? null : gone.has(to) ? (instead.get(to) ?? null) : { outside: to.ref };
			model.props.set(name, { type: "Ref", value });
		} else model.props.set(name, prop);
	}
	const pivot = model.props.get("WorldPivotData") as Prop;
	if (was.pivot)
		model.props.set("WorldPivotData", {
			type: pivot.type,
			value: rounded(composeFrame(pivot.value as CFrameValue, was.pivot)),
		});
}

/** Where new shapes go that are put in `parent`: null for Workspace's Folder of them where it has none. */
const homeIn = (parent: RbxInstance): RbxInstance | null =>
	parent.className !== "Workspace"
		? parent
		: (parent.children.find((c) => c.className === "Folder" && c.name === SHAPES_FOLDER) ?? null);
const namesIn = (home: RbxInstance | null): string[] => home?.children.map((c) => c.name) ?? [];

const rounded = ({ position, rotation }: CFrameValue): CFrameValue => ({
	position: position.map((v) => Math.fround(v)) as CFrameValue["position"],
	rotation: rotation.map((v) => Math.fround(v)),
});

/**
 * The change that makes `shapes` in `parent`, or in place of `replaces`: any
 * more of them than those are new, and go in `parent` too.
 * Throws `RbxError` for what cannot be made, and `ShapesDiffer` where the
 * pieces are not those counted.
 */
export function shapesChange(
	parent: RbxInstance,
	{ shapes: asked, counts, collide, replaces, carry, model: isModel, all, real }: ShapesAsked,
): ShapesMade {
	if (asked.length === 0) throw new RbxError("There is nothing to make");
	const shapes = asked.map((one): FlowShape => {
		const { shape, problem } = readRecipe(one);
		if (!shape) throw new RbxError(problem);
		return shape;
	});
	const home = isModel ? parent : homeIn(parent);
	const checked = (models: RbxInstance[]): RbxInstance[] => {
		if (counts.length !== models.length || models.some((m, i) => m.children.length !== counts[i]))
			throw new ShapesDiffer("The shape came out differently here, so nothing was made");
		return models;
	};
	if (replaces.length === 0) {
		const models = checked(flowModels(shapes, namesIn(home), collide, real));
		const made = { models, pieces: [], moved: [], lost: [] };
		const fresh = (into: RbxInstance, tree: RbxInstance): ShapesMade => ({
			change: { kind: "restore", fresh: true, parent: into.ref as InstanceRef, tree },
			...made,
		});
		if (!home) return fresh(parent, flowFolder(models));
		if (models.length === 1) return fresh(home, models[0]);
		return {
			change: {
				kind: "arrange",
				fresh: true,
				makes: models,
				puts: models.map((_, i) => ({ item: { made: i }, parent: home.ref as InstanceRef })),
				removes: [],
				inPlaceOf: [],
				sets: [],
			},
			...made,
		};
	}

	const gone = new Set(replaces);
	if (gone.size !== replaces.length) throw new RbxError("A shape is there twice");
	const were = replaces.map((old): FlowMade => {
		const was = readFlow(old);
		if (!was) throw new RbxError(`${old.name} is not a shape`);
		if ("problem" in was) throw new RbxError(`${old.name} cannot be edited: ${was.problem}`);
		for (let up = old.parent; up; up = up.parent)
			if (gone.has(up)) throw new RbxError(`${old.name} is in ${up.name}: edit one at a time`);
		return was;
	});
	const known = new Map(real);
	for (const { shape, real: own } of were) {
		const name = shape.type === "path" ? shape.s.tips?.real : undefined;
		if (own && name && !known.has(name)) known.set(name, own.tips);
	}
	// Of the same kind still: else what that had is nothing to it.
	const unknown = shapes.map((f, i) =>
		were[i]?.shape.type === f.type ? were[i].unknown : undefined,
	);
	const models = checked(flowModels(shapes, [], collide, known, unknown));
	// Each under the name of the one before it, but for a name it had for its kind or its brush, which is another now.
	const taken = new Map<RbxInstance, Set<string>>();
	/** The Folder new ones go in, where there is none yet. */
	const folder = home || models.length <= replaces.length ? null : flowFolder([]);
	const nameIn = (into: RbxInstance) => {
		let names = taken.get(into);
		if (!names) {
			names = new Set(into.children.filter((c) => !gone.has(c)).map((c) => c.name));
			taken.set(into, names);
		}
		return names;
	};
	models.forEach((model, i) => {
		const old: RbxInstance | undefined = replaces[i];
		const names = nameIn((old ? old.parent : (home ?? folder)) as RbxInstance);
		const was = old && shapeName(were[i].shape);
		const kept = old && (was === shapeName(shapes[i]) || !isPlain(old.name, was as string));
		model.name = kept ? old.name : flowName(shapes[i], names);
		names.add(model.name);
	});
	const along = models.slice(0, replaces.length).map((model, made): CarriedAlong => {
		const { shape: before, pieces, own, real: theirs } = were[made];
		const remade = {
			before,
			after: shapes[made],
			pieces,
			own,
			// Made of plain parts from now on, what is in them is still somebody's.
			...(theirs && isDressed(shapes[made]) ? { theirs: theirs.own } : {}),
			model,
			made,
		};
		const on = carriedAlong(remade, all, carry);
		const instead = new Map(on.instead.map(({ was, at }) => [was, model.children[(at ?? 1) - 1]]));
		keepOn(model, replaces[made], were[made], instead);
		return on;
	});

	/** Each where the old one was: before the next of its siblings that stays. */
	const after = new Map<RbxInstance, { at: number; before?: InstanceRef }>();
	for (const home of new Set(replaces.map((old) => old.parent as RbxInstance))) {
		let next: RbxInstance | undefined;
		for (let at = home.children.length - 1; at >= 0; at--) {
			const child = home.children[at];
			if (!gone.has(child)) next = child;
			else after.set(child, { at, ...(next ? { before: next.ref as InstanceRef } : {}) });
		}
	}
	const puts: (Put<InstanceRef> & { at: number })[] = [];
	replaces.slice(0, models.length).forEach((old, i) => {
		const { at, before } = after.get(old) as { at: number; before?: InstanceRef };
		puts.push({
			item: { made: i },
			parent: old.parent?.ref as InstanceRef,
			...(before === undefined ? {} : { before }),
			at,
		});
	});
	// Of those that no shape takes the place of, what a person had put in them stays where they were.
	replaces.slice(models.length).forEach((old, k) => {
		const { at, before } = after.get(old) as { at: number; before?: InstanceRef };
		for (const inst of were[models.length + k].own)
			puts.push({
				item: inst.ref as InstanceRef,
				parent: old.parent?.ref as InstanceRef,
				...(before === undefined ? {} : { before }),
				at,
			});
	});
	puts.sort((a, b) => a.at - b.at);
	const inside = along.flatMap(({ into }, made): Put<InstanceRef>[] => [
		...were[made].own.map((inst) => ({
			item: inst.ref as InstanceRef,
			parent: { made } satisfies Made,
		})),
		...into.map(({ item, parent }) => ({ item: item.ref as InstanceRef, parent })),
	]);
	// What was drawn beside them is new, and goes where new ones go.
	const inFolder = home ? (home.ref as InstanceRef) : { made: models.length };
	const added: Put<InstanceRef>[] = [
		...(folder ? [{ item: { made: models.length }, parent: parent.ref as InstanceRef }] : []),
		...models
			.slice(replaces.length)
			.map((_, i) => ({ item: { made: replaces.length + i }, parent: inFolder })),
	];
	return {
		change: {
			kind: "arrange",
			fresh: true,
			makes: folder ? [...models, folder] : models,
			puts: [...puts.map(({ at: _, ...put }) => put), ...inside, ...added],
			removes: replaces.map((old) => old.ref as InstanceRef),
			inPlaceOf: [
				...replaces.slice(0, models.length).map((old, made) => ({ was: old, made })),
				...along.flatMap((on) => on.instead),
			].map((one) => ({ ...one, was: one.was.ref as InstanceRef })),
			sets: along.flatMap((on) =>
				on.sets.map((one) => ({ ...one, inst: one.inst.ref as InstanceRef })),
			),
		},
		models,
		pieces: were.slice(models.length).flatMap(({ pieces }) => pieces),
		moved: along.flatMap((on) => on.moved),
		lost: along.flatMap((on) => on.lost),
	};
}
