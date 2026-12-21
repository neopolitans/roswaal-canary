/**
 * Makes the Cliffside tile set's model file from the place it was built in.
 *
 *     npm run example:tiles -- <from.rbxl> <to.rbxm>
 *
 * Every tile's pivot is the low corner of its block, and here every pivot is
 * on a grid of 4 studs with the ground at 0, so a tile dragged out in Studio
 * with a 4-stud snap meets its neighbours. A copy left with a number after its
 * name is not a tile of its own, and is left out.
 */

import { readFileSync, writeFileSync } from "node:fs";

import { readRbx, walk } from "../src/core/rbx/index.ts";
import { packZstd, withoutIds } from "./lib/packPlace.mjs";

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("From which place, and to where?");

/** Where each of the place's folders goes, and which of its tiles. */
const GROUPS = [
	["Stilts", ["StiltTiles", "Shingled"], /./],
	["Stilts, plain", ["StiltTiles", "Plain"], /./],
	["Decks", ["DeckTiles", "Deck"], /./],
	["Railings", ["DeckTiles", "Railing"], /./],
	["Stairs", ["DeckTiles", "Stairs"], /./],
	["Walls", ["HouseTiles"], /^Wall_/],
	["Transoms", ["HouseTiles"], /^Transom_/],
	["Blinds", ["HouseTiles"], /^Blind_/],
	["Veranda", ["HouseTiles"], /^Veranda_/],
];
/** Between one tile's corner and the next: a block of 8 and a gap of 8. */
const STEP = 16;
const PER_ROW = 12;

const doc = readRbx(new Uint8Array(readFileSync(from)));
const named = (parent, name) => {
	const found = parent.children.find((one) => one.name === name);
	if (!found) throw new Error(`No ${name} in ${parent.name}`);
	return found;
};
const workspace = doc.roots.find((one) => one.className === "Workspace");
// The place keeps its tiles in a folder of their own.
const kit = named(workspace, "Tiles");
const someFolder = named(kit, GROUPS[0][1][0]);
const folder = (name, children) => {
	const props = new Map(someFolder.props);
	props.set("Name", { type: "String", value: new TextEncoder().encode(name) });
	const made = { className: "Folder", name, parent: null, children, props, service: false, ref: 0 };
	for (const child of children) child.parent = made;
	return made;
};

/** A CFrame's value on the instance, whichever of its two names it goes by. */
const frameOf = (one, name) => {
	const value = one.props.get(name)?.value;
	return value?.position ? value : value?.value;
};
const pivotOf = (tile) => {
	const frame = frameOf(tile, "WorldPivotData") ?? frameOf(tile, "WorldPivot");
	if (!frame) throw new Error(`${tile.name} has no pivot`);
	return frame.position;
};

let row = 0;
let tiles = 0;
const folders = GROUPS.map(([name, path, which]) => {
	const source = path.reduce(named, kit);
	const chosen = source.children
		.filter(
			(one) => one.className === "Model" && which.test(one.name) && !/[a-z]{2}\d$/.test(one.name),
		)
		.sort((a, b) => a.name.localeCompare(b.name));
	chosen.forEach((tile, i) => {
		const at = pivotOf(tile);
		const goes = [(i % PER_ROW) * STEP, 0, (row + Math.floor(i / PER_ROW)) * STEP];
		const by = goes.map((v, a) => v - at[a]);
		// Once each: a frame may be held by more than one property.
		const moved = new Set();
		for (const one of walk([tile]))
			for (const key of ["CFrame", "WorldPivotData", "WorldPivot"]) {
				const frame = frameOf(one, key);
				if (!frame || moved.has(frame)) continue;
				moved.add(frame);
				// To a ten-thousandth, which takes the place's own offset out of it.
				frame.position = frame.position.map((v, a) => Math.round((v + by[a]) * 1e4) / 1e4);
			}
	});
	row += Math.ceil(chosen.length / PER_ROW);
	tiles += chosen.length;
	return folder(name, chosen);
});

const root = folder("CliffsideTiles", folders);
const instances = [...walk([root])];
instances.forEach((one, i) => {
	one.ref = i;
});
withoutIds(instances);
const bytes = packZstd({ format: "binary", roots: [root], instances, undecoded: new Map() });
readRbx(new Uint8Array(bytes));
writeFileSync(to, bytes);
console.log(
	`${tiles} tiles, ${instances.length} instances, ${Math.round(bytes.length / 1024)} KB -> ${to}`,
);
