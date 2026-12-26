/**
 * Whether a Model was made from a shape's recipe and still keeps it: the
 * attribute, and no more of it. Apart from `instanceFlow.ts`, which reads the
 * recipe, as a place's outline asks this of every Model and needs no geometry.
 */

import { attributeEntries } from "./attributes.js";
import type { RbxInstance } from "./dom.js";

/** The attribute a Model made from a recipe keeps it in. */
export const FLOW_ATTRIBUTE = "RoswaalFlow";

const MARK = new TextEncoder().encode(FLOW_ATTRIBUTE);

/** Whether `blob` has the attribute's name in it anywhere: next to nothing to ask, for a place's every Model. */
function marked(blob: Uint8Array): boolean {
	for (let i = blob.indexOf(MARK[0]); i !== -1; i = blob.indexOf(MARK[0], i + 1))
		if (MARK.every((byte, k) => blob[i + k] === byte)) return true;
	return false;
}

/** The recipe `model` keeps, as its bytes, or undefined where it keeps none. */
export function recipeOf(model: RbxInstance): Uint8Array | undefined {
	if (model.className !== "Model") return undefined;
	const blob = model.props.get("AttributesSerialize")?.value;
	if (!(blob instanceof Uint8Array) || !marked(blob)) return undefined;
	const entry = attributeEntries(blob)?.find(({ name }) => name === FLOW_ATTRIBUTE);
	return entry?.type === 0x02 ? entry.value.subarray(4) : undefined;
}

/** Whether `inst` was made from a recipe and still has it. */
export const isFlowModel = (inst: RbxInstance): boolean => recipeOf(inst) !== undefined;
