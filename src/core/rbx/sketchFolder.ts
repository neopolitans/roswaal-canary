/**
 * The Folder a project's sketch is put in for Studio to show
 * (`core/sketches/toStudio.ts`), known by its attribute and never by its name:
 * somebody's own Folder "Sketches" is theirs. Nothing here knows what a sketch
 * is, as a place's outline asks this of every Folder.
 */

import { attributeEntries, encodeAttributes } from "./attributes.js";
import type { Prop, RbxInstance } from "./dom.js";

/** On the Folder: what wrote it, and in which version. */
export const SKETCH_ATTRIBUTE = "RoswaalSketches";
/** On what is in it: a page, a layer of one, and a drawing or a note with its lines. */
export const PAGE_ATTRIBUTE = "RoswaalPage";
export const LAYER_ATTRIBUTE = "RoswaalLayer";
export const LINES_ATTRIBUTE = "RoswaalLines";
/** The tag on the Folder, for a person's own tools to find it by. */
export const SKETCH_TAG = "RoswaalSketch";

const from = new TextDecoder();
const to = new TextEncoder();

/** The text `inst` has in its attribute `name`; undefined for none. */
export function textAttribute(inst: RbxInstance, name: string): string | undefined {
	const blob = inst.props.get("AttributesSerialize")?.value;
	if (!(blob instanceof Uint8Array) || blob.length === 0) return undefined;
	const entry = attributeEntries(blob)?.find((one) => one.name === name);
	return entry?.type === 0x02 ? from.decode(entry.value.subarray(4)) : undefined;
}

/** The one attribute `name`, a text, as an instance's `AttributesSerialize`. */
export function asAttribute(name: string, text: string): Prop {
	const bytes = to.encode(text);
	const value = new Uint8Array(4 + bytes.length);
	new DataView(value.buffer).setUint32(0, bytes.length, true);
	value.set(bytes, 4);
	return { type: "String", value: encodeAttributes([{ name, type: 0x02, value }]) };
}

export const isSketchFolder = (inst: RbxInstance): boolean =>
	inst.className === "Folder" && textAttribute(inst, SKETCH_ATTRIBUTE) !== undefined;

/** What a drawing or a note is made of. */
const DRAWN: ReadonlySet<string> = new Set(["Attachment", "Beam", "SurfaceGui", "Path2D"]);

/** What somebody put in `folder` themselves: it is not the sketch's, and does not go with it. */
export function othersIn(folder: RbxInstance): RbxInstance[] {
	const has = (inst: RbxInstance, name: string) => textAttribute(inst, name) !== undefined;
	const own = (inst: RbxInstance, parent: RbxInstance): boolean => {
		if (parent === folder) return has(inst, PAGE_ATTRIBUTE);
		if (has(parent, PAGE_ATTRIBUTE)) return has(inst, LAYER_ATTRIBUTE) || isPaper(inst);
		if (has(parent, LAYER_ATTRIBUTE)) return has(inst, LINES_ATTRIBUTE);
		return DRAWN.has(inst.className);
	};
	const out: RbxInstance[] = [];
	const visit = (parent: RbxInstance): void => {
		for (const child of parent.children)
			if (own(child, parent)) visit(child);
			else out.push(child);
	};
	visit(folder);
	return out;
}

/** The sheet of a page that has one. */
export const isPaper = (inst: RbxInstance): boolean =>
	inst.className === "Part" && inst.name === "Paper";
