/**
 * Tiled duplicates asked for and made, between DataModel's tree and the 3D
 * view: the view tiles (`viewport/tiling.ts`), and the tree sends the change
 * and picks what it made, as it does a duplicate (`placeActions.ts`).
 */

import type { TileMove } from "../core/tiling.js";
import type { PlaceInstanceChange } from "./api.js";

/** The most a request for the view to tile waits for it to open and draw the place. */
const WAIT = 20_000;

/** Rows to tile, by the numbers of the place's version `stamp`. */
export interface TileAsked {
	stamp: string;
	items: readonly number[];
}

let starter: ((asked: TileAsked) => boolean) | null = null;
let pending: { asked: TileAsked; at: number } | null = null;

/** The view that tiles: set while one is on screen, until the returned function. */
export function setTileStarter(start: (asked: TileAsked) => boolean): () => void {
	starter = start;
	return () => {
		if (starter === start) starter = null;
	};
}

/** Tiling asked for from the tree: begun now, or kept for a view that is opened for it ("waiting"). */
export function requestTile(asked: TileAsked, now = Date.now()): "done" | "waiting" {
	if (starter?.(asked)) {
		pending = null;
		return "done";
	}
	pending = { asked, at: now };
	return "waiting";
}

/** The request kept for a view, once it has drawn the version `stamp`: taken once. */
export function takeTileAsked(stamp: string | undefined, now = Date.now()): TileAsked | null {
	const was = pending;
	if (!was || was.asked.stamp !== stamp) return null;
	pending = null;
	return now - was.at <= WAIT ? was.asked : null;
}

/** What a tiling made is called in DataModel: no longer than a name may be. */
export const tilesName = (name: string): string => `${name.slice(0, 94)} tiles`;

/** What the notice an undo shows calls it. */
export const tileLabel = (name: string): string => `Tile ${name}`;

/** What Make sends: `items` into a new Folder with a copy of them at each of `moves`. */
export interface TileMade {
	items: number[];
	/** The piece's own name. */
	name: string;
	moves: TileMove[];
}

/** That as `POST /place/instance` takes it. */
export function tileChange({ items, name, moves }: TileMade): PlaceInstanceChange {
	return {
		kind: "tile",
		index: items[0],
		items,
		name: tilesName(name),
		places: moves.map(({ r, t }) => ({ position: t, rotation: r })),
	};
}
