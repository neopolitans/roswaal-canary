/**
 * A place without what only Roswaal's editor reads, for a copy of it to be
 * published: every attribute of a place is sent to everybody who plays it.
 *
 * What goes is the recipe a shape is kept as, after which its Model is a Model
 * of plain parts, and the view an example opens on; and the whole Folder a
 * sketch is in for Studio (`sketchFolder.ts`). A person's own attributes
 * and tags stay, and so do Roswaal objects whole: their settings are there for
 * scripts to read (`roswaalEdit.ts`). Nothing else in the file is touched, and
 * the place it is a copy of never is.
 */

import { attributeEntries, encodeAttributes } from "./attributes.js";
import { type RbxDocument, type RbxInstance, walk } from "./dom.js";
import { type PropertyWrite, writeProperties } from "./edit.js";
import { FLOW_ATTRIBUTE, isFlowModel } from "./flowMark.js";
import { readRbx } from "./index.js";
import { sketchFolders, withSketchFolder } from "./sketchPlace.js";

/** The Camera's attribute that starts the view on it: see `PlaceScene.camera`. */
export const START_ORBIT = "RoswaalStartOrbit";

/** What there is to leave out of a place, or was. */
export interface Trimmed {
	/** Shapes that are plain parts in the copy. */
	shapes: number;
	/** Bytes of attributes less, as everybody who plays it is sent them. */
	bytes: number;
	/** Its sketch goes, which it has only where it was exported with it. */
	sketch?: true;
}

/** What `inst` has of the editor's own. */
const ownOf = (inst: RbxInstance): string | null =>
	isFlowModel(inst) ? FLOW_ATTRIBUTE : inst.className === "Camera" ? START_ORBIT : null;

function planned(doc: RbxDocument): { writes: PropertyWrite[]; what: Trimmed } {
	const what: Trimmed = { shapes: 0, bytes: 0 };
	const writes = doc.instances.flatMap((inst): PropertyWrite[] => {
		const own = ownOf(inst);
		const blob = inst.props.get("AttributesSerialize")?.value;
		if (!own || !(blob instanceof Uint8Array)) return [];
		const entries = attributeEntries(blob);
		const left = entries?.filter(({ name }) => name !== own);
		if (!entries || !left || left.length === entries.length) return [];
		const value = left.length > 0 ? encodeAttributes(left) : new Uint8Array(0);
		if (own === FLOW_ATTRIBUTE) what.shapes++;
		what.bytes += blob.length - value.length;
		return [{ inst, stored: "AttributesSerialize", value }];
	});
	const folders = sketchFolders(doc);
	if (folders.length > 0) what.sketch = true;
	for (const inst of walk(folders)) {
		const blob = inst.props.get("AttributesSerialize")?.value;
		if (blob instanceof Uint8Array) what.bytes += blob.length;
	}
	return { writes, what };
}

/** What a copy of `bytes` to publish would leave out; `doc`, the reading of them where there is one. */
export const trimmable = (bytes: Uint8Array, doc: RbxDocument = readRbx(bytes)): Trimmed =>
	planned(doc).what;

/** `bytes` without it. Throws `RbxError` where the copy does not read back as written. */
export function trimPlace(bytes: Uint8Array): { bytes: Uint8Array; what: Trimmed } {
	const doc = readRbx(bytes);
	const { writes, what } = planned(doc);
	if (!what.sketch) return { bytes: writeProperties(bytes, doc, writes, { whole: true }), what };
	const bare = withSketchFolder(bytes, null);
	const left = readRbx(bare);
	return { bytes: writeProperties(bare, left, planned(left).writes, { whole: true }), what };
}

const PUBLISH = /\.publish(\.rbxlx?)$/i;
/** Whether a place is such a copy, by its name. */
export const isPublishCopy = (file: string): boolean => PUBLISH.test(file);
/** What the copy of the place `file` is called: never what `file` is. */
export const publishName = (file: string): string =>
	file.replace(PUBLISH, "$1").replace(/(\.rbxlx?)?$/i, (end) => `.publish${end || ".rbxl"}`);

const sized = (bytes: number): string =>
	bytes < 1000
		? `${bytes} bytes`
		: `${(bytes / 1000).toLocaleString("en-GB", { maximumFractionDigits: bytes < 10_000 ? 1 : 0 })} KB`;

/** What goes, in a line. */
export function trimWords({ shapes, bytes, sketch }: Trimmed): string {
	if (bytes === 0 && !sketch) return "Nothing to trim: there is no editor data in this place.";
	const plain =
		shapes === 0
			? ""
			: shapes === 1
				? "1 shape becomes plain parts in this copy. "
				: `${shapes.toLocaleString("en-GB")} shapes become plain parts in this copy. `;
	return `${plain}${sketch ? "The sketches are left out. " : ""}${sized(bytes)} less for every player.`;
}
