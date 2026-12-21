/**
 * Makes an example's place from the one it was built in: the models named,
 * the terrain and the light, and nothing else.
 *
 *     npm run example:pack -- <from.rbxl> <to.rbxl> <keep,these,models> <x,y,z,pitch,yaw,orbit>
 *
 * The last is the view the place opens on, as the Profiler's camera fields
 * have it: written to the Camera, with `RoswaalStartOrbit` on it, which is how
 * the viewer knows to start there (`sceneCamera`). Studio's own ids for each
 * instance are left out, as Studio makes new ones and they do not compress.
 * Chunks are packed with zstd, as Studio's are, for a smaller download.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { constants, zstdCompressSync } from "node:zlib";

import { encodeAttributes } from "../src/core/rbx/attributes.ts";
import { chunkData, readChunks } from "../src/core/rbx/chunks.ts";
import { readRbx, walk } from "../src/core/rbx/index.ts";
import { writeBinaryPlace } from "../src/core/rbx/serialize.ts";

const [from, to, models = "", pose = ""] = process.argv.slice(2);
if (!from || !to) throw new Error("From which place, and to where?");
const keep = new Set(["Camera", "Terrain", "SpawnLocation", ...models.split(",").filter(Boolean)]);

const doc = readRbx(new Uint8Array(readFileSync(from)));
const gone = new Set();
const prune = (parent, stays) => {
	for (const child of parent.children)
		if (!stays(child)) for (const one of walk([child])) gone.add(one);
	parent.children = parent.children.filter(stays);
};
const root = (name) => doc.roots.find((one) => one.className === name);
prune(root("Workspace"), (child) => keep.has(child.name));
for (const name of ["ServerStorage", "ReplicatedStorage", "TestService", "InsertService"])
	if (root(name)) prune(root(name), () => false);

doc.instances = doc.instances.filter((one) => !gone.has(one));
doc.instances.forEach((one, i) => {
	one.ref = i;
	for (const id of ["UniqueId", "HistoryId", "SourceAssetId"]) one.props.delete(id);
});

if (pose) {
	const [x, y, z, pitch, yaw, orbit] = pose.split(",").map(Number);
	const [a, b] = [(pitch * Math.PI) / 180, (yaw * Math.PI) / 180];
	const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
	const camera = root("Workspace").children.find((one) => one.className === "Camera");
	const frame = camera.props.get("CFrame");
	camera.props.set("CFrame", {
		...frame,
		value: {
			...frame.value,
			position: [x, y, z],
			rotation: [cb, sb * sa, sb * ca, 0, ca, -sa, -sb, cb * sa, cb * ca],
		},
	});
	const value = new Uint8Array(8);
	new DataView(value.buffer).setFloat64(0, orbit, true);
	camera.props.set("AttributesSerialize", {
		type: "String",
		value: encodeAttributes([{ name: "RoswaalStartOrbit", type: 0x06, value }]),
	});
}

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
const bytes = Buffer.concat(parts);
let count = 0;
for (const _ of walk(readRbx(new Uint8Array(bytes)).roots)) count++;
writeFileSync(to, bytes);
console.log(
	`${count} instances, ${gone.size} left out, ${(bytes.length / 2 ** 20).toFixed(2)} MB -> ${to}`,
);
