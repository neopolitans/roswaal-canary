/** What the example's and the tile set's packers share. */

import { constants, zstdCompressSync } from "node:zlib";

import { chunkData, readChunks } from "../../src/core/rbx/chunks.ts";
import { writeBinaryPlace } from "../../src/core/rbx/serialize.ts";

/** Studio's own ids for each instance, which it makes anew and do not compress. */
export function withoutIds(instances) {
	for (const one of instances)
		for (const id of ["UniqueId", "HistoryId", "SourceAssetId"]) one.props.delete(id);
}

/** A place or a model as a file, its chunks packed with zstd as Studio's are. */
export function packZstd(doc) {
	const plain = writeBinaryPlace(doc);
	const parts = [plain.subarray(0, 32)];
	for (const chunk of readChunks(plain)) {
		const data = chunkData(chunk);
		const packed = zstdCompressSync(data, {
			params: { [constants.ZSTD_c_compressionLevel]: 19 },
		});
		if (chunk.compressed === 0 || packed.length >= chunk.whole.length - 16) {
			parts.push(chunk.whole);
			continue;
		}
		const head = Buffer.from(chunk.whole.subarray(0, 16));
		head.writeUInt32LE(packed.length, 4);
		head.writeUInt32LE(data.length, 8);
		parts.push(head, packed);
	}
	return Buffer.concat(parts);
}
