/**
 * Makes an example's place from the one it was built in: the models named,
 * the terrain and the light, and nothing else.
 *
 *     npm run example:pack -- <from.rbxl> <to.rbxl> <keep,these,models> <x,y,z,pitch,yaw,orbit> [from z]
 *
 * The last is the view the place opens on, as the Profiler's camera fields
 * have it: written to the Camera, with `RoswaalStartOrbit` on it, which is how
 * the viewer knows to start there (`sceneCamera`). Studio's own ids for each
 * instance are left out, as Studio makes new ones and they do not compress.
 * Chunks are packed with zstd, as Studio's are, for a smaller download.
 *
 * `from z`, where given, leaves out the kept folders' models whose pivot is
 * short of it: pieces tried out beside the building, not part of it.
 */

import { readFileSync, writeFileSync } from "node:fs";

import { encodeAttributes } from "../src/core/rbx/attributes.ts";
import { readRbx, walk } from "../src/core/rbx/index.ts";
import { packZstd, withoutIds } from "./lib/packPlace.mjs";

const [from, to, models = "", pose = "", fromZ = ""] = process.argv.slice(2);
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
if (fromZ) {
	const pivotZ = (one) => {
		const value = (one.props.get("WorldPivotData") ?? one.props.get("WorldPivot"))?.value;
		return (value?.position ?? value?.value?.position)?.[2];
	};
	const inside = (one) => one.className !== "Model" || !(pivotZ(one) < Number(fromZ));
	for (const kept of root("Workspace").children.filter((one) => one.className === "Folder"))
		for (const one of [...walk([kept])]) if (one.className === "Folder") prune(one, inside);
}
for (const name of ["ServerStorage", "ReplicatedStorage", "TestService", "InsertService"])
	if (root(name)) prune(root(name), () => false);

doc.instances = doc.instances.filter((one) => !gone.has(one));
doc.instances.forEach((one, i) => {
	one.ref = i;
});
withoutIds(doc.instances);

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

const bytes = packZstd(doc);
let count = 0;
for (const _ of walk(readRbx(new Uint8Array(bytes)).roots)) count++;
writeFileSync(to, bytes);
console.log(
	`${count} instances, ${gone.size} left out, ${(bytes.length / 2 ** 20).toFixed(2)} MB -> ${to}`,
);
