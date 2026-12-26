/**
 * Shapes made in a place, and made again in place of what an earlier Make
 * left: the change `instances.ts` writes. New ones go in as a model does, a
 * `restore` with `fresh`. Those that take the place of others are one
 * `Arrange`: each new Model goes where the old one was among its siblings,
 * under its name, holding what a person had put in it and set on it, and what
 * pointed at the old one points at it. Only the old one's pieces go.
 *
 * Which of a Model's parts are its pieces is `readFlow`'s to say.
 */

import { type FlowShape, readRecipe, SHAPE_NAMES } from "../flow/recipe.js";
import { attributeEntries, encodeAttributes } from "./attributes.js";
import { type CFrameValue, type Prop, RbxError, type RbxInstance, walk } from "./dom.js";
import { composeFrame } from "./frames.js";
import type { Made, Put } from "./instanceArrange.js";
import {
	FLOW_ATTRIBUTE,
	type FlowMade,
	flowModels,
	flowName,
	flowTree,
	readFlow,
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
}

export interface ShapesMade {
	change: InstanceChange;
	/** Each shape's Model, in the order of the shapes: where it is once the change is made. */
	models: RbxInstance[];
	/** What of the place goes, with everything in it: the pieces of the Models replaced. */
	pieces: RbxInstance[];
}

/** What a new Model has of its own, and what Studio works out from the parts it had. */
const NOT_KEPT =
	/^(Name|UniqueId|HistoryId|WorldPivotData|ScaleFactor|NeedsPivotMigration|ModelMesh.*|Slim.*)$/;

/** A name a shape was given for its kind. */
const PLAIN = new RegExp(`^(${Object.values(SHAPE_NAMES).join("|")}) \\d+$`);

/** What `old` was given by hand, on `model`: its tags, attributes and settings, and its pivot as it was moved. */
function keepOn(model: RbxInstance, old: RbxInstance, was: FlowMade): void {
	const kept = new Set(walk(was.own));
	const gone = new Set([old, ...walk(was.pieces)]);
	for (const [name, prop] of old.props) {
		if (NOT_KEPT.test(name)) continue;
		if (name === "AttributesSerialize") {
			const entries = attributeEntries(prop.value as Uint8Array) ?? [];
			const own = attributeEntries(model.props.get(name)?.value as Uint8Array) ?? [];
			const others = entries.filter((entry) => entry.name !== FLOW_ATTRIBUTE);
			model.props.set(name, { type: prop.type, value: encodeAttributes([...others, ...own]) });
		} else if (prop.type === "Ref") {
			const to = prop.value as RbxInstance | null;
			const value = !to || (gone.has(to) && !kept.has(to)) ? null : { outside: to.ref };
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

const rounded = ({ position, rotation }: CFrameValue): CFrameValue => ({
	position: position.map((v) => Math.fround(v)) as CFrameValue["position"],
	rotation: rotation.map((v) => Math.fround(v)),
});

/**
 * The change that makes `shapes` in `parent`, or in place of `replaces`.
 * Throws `RbxError` for what cannot be made, and `ShapesDiffer` where the
 * pieces are not those counted.
 */
export function shapesChange(
	parent: RbxInstance,
	{ shapes: asked, counts, collide, replaces }: ShapesAsked,
): ShapesMade {
	if (asked.length === 0) throw new RbxError("There is nothing to make");
	const shapes = asked.map((one): FlowShape => {
		const { shape, problem } = readRecipe(one);
		if (!shape) throw new RbxError(problem);
		return shape;
	});
	const checked = (models: RbxInstance[]): RbxInstance[] => {
		if (counts.length !== models.length || models.some((m, i) => m.children.length !== counts[i]))
			throw new ShapesDiffer("The shape came out differently here, so nothing was made");
		return models;
	};
	if (replaces.length === 0) {
		const siblings = parent.children.map((child) => child.name);
		const tree = flowTree(shapes, siblings, collide);
		const models = checked(tree.className === "Folder" ? [...tree.children] : [tree]);
		return {
			change: { kind: "restore", fresh: true, parent: parent.ref as InstanceRef, tree },
			models,
			pieces: [],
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
	const models = checked(flowModels(shapes, [], collide));
	// Each under the name of the one before it, but for a name it had for being of another kind.
	const taken = new Map<RbxInstance, Set<string>>();
	const homes = models.map((_, i) => replaces[Math.min(i, replaces.length - 1)]);
	const nameIn = (home: RbxInstance) => {
		let names = taken.get(home);
		if (!names) {
			names = new Set(home.children.filter((c) => !gone.has(c)).map((c) => c.name));
			taken.set(home, names);
		}
		return names;
	};
	models.forEach((model, i) => {
		const old: RbxInstance | undefined = replaces[i];
		const names = nameIn(homes[i].parent as RbxInstance);
		const plain = old && PLAIN.exec(old.name)?.[1];
		const own = SHAPE_NAMES[shapes[i].type];
		model.name = old && (!plain || plain === own) ? old.name : flowName(shapes[i], names);
		names.add(model.name);
		if (old) keepOn(model, old, were[i]);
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
	models.forEach((_, i) => {
		const { at, before } = after.get(homes[i]) as { at: number; before?: InstanceRef };
		puts.push({
			item: { made: i },
			parent: homes[i].parent?.ref as InstanceRef,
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
	const inside = were.slice(0, models.length).flatMap(({ own }, made) =>
		own.map(
			(inst): Put<InstanceRef> => ({
				item: inst.ref as InstanceRef,
				parent: { made } satisfies Made,
			}),
		),
	);
	return {
		change: {
			kind: "arrange",
			fresh: true,
			makes: models,
			puts: [...puts.map(({ at: _, ...put }) => put), ...inside],
			removes: replaces.map((old) => old.ref as InstanceRef),
			inPlaceOf: replaces
				.slice(0, models.length)
				.map((old, made) => ({ was: old.ref as InstanceRef, made })),
		},
		models,
		pieces: were.flatMap(({ pieces }) => pieces),
	};
}
