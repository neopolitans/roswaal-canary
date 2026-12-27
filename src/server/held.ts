/**
 * What the host holds of a project in memory, for the memory bar: the places
 * as they were read, their files' bytes and the edits not saved yet. A place
 * is gone through once, the first time it is asked about; after an edit its
 * size goes by how many instances there are now.
 */

import { type HeldMemory, INSTANCE_BYTES, PROPERTY_BYTES } from "../core/heldMemory.js";
import { layoutOf } from "../core/rbx/binary.js";
import type { RbxDocument, RbxInstance } from "../core/rbx/dom.js";

const read = new WeakMap<readonly RbxInstance[], { count: number; bytes: number }>();

/** About what a read place takes. */
export function readPlaceBytes({ instances }: Pick<RbxDocument, "instances">): number {
	const known = read.get(instances);
	if (known) return known.count ? (known.bytes / known.count) * instances.length : known.bytes;
	let bytes = instances.length * INSTANCE_BYTES;
	for (const { props } of instances) {
		bytes += props.size * PROPERTY_BYTES;
		for (const { value } of props.values())
			if (value instanceof Uint8Array) bytes += value.byteLength;
	}
	read.set(instances, { count: instances.length, bytes });
	return bytes;
}

/** Every place read, and the files held beside them, each counted once. */
export function heldPlaces(docs: Iterable<RbxDocument>, files: Iterable<Uint8Array>): HeldMemory {
	const lists = new Map([...docs].map((doc) => [doc.instances, doc]));
	const buffers = new Set([...files].map(({ buffer }) => buffer));
	// The file as it was read is kept beside what was read of it.
	for (const doc of lists.values()) {
		const source = layoutOf(doc)?.source;
		if (source) buffers.add(source.buffer);
	}
	let place = 0;
	for (const doc of lists.values()) place += readPlaceBytes(doc);
	for (const { byteLength } of buffers) place += byteLength;
	return { place };
}
