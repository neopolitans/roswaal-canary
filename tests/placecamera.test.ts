/**
 * The 3D view opens where it was left: the camera kept per project and per
 * place, put back when the place is drawn again in a new view (a reload, the
 * project opened again), and let go when another project replaces it.
 */

import { describe, expect, it } from "vitest";

import {
	type CameraPose,
	cameraKeeper,
	forgetPlaceCameras,
	keepPlaceCamera,
	keptPlaceCamera,
	MOST_CAMERAS,
} from "../src/app/placeCamera.js";

function memory() {
	const items = new Map<string, string>();
	return {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
	};
}

/** A view's camera: where the place's Camera puts it until it is moved. */
function view(start: CameraPose) {
	let pose = start;
	return {
		cameraPose: () => pose,
		goToPose: (next: CameraPose) => {
			pose = next;
		},
		move(next: CameraPose) {
			pose = next;
		},
	};
}

const OPENING: CameraPose = { position: [0, 50, 100], rotation: [-20, 0], orbit: 60 };
const LEFT_AT: CameraPose = { position: [12, 8, -30], rotation: [-5, 135], orbit: 14 };

describe("where the 3D view's camera was left", () => {
	it("is where a new view of the place opens, after a reload", () => {
		const storage = memory();
		const first = view(OPENING);
		const keeper = cameraKeeper(first, storage);
		keeper.shown("/cliffside-haven", "place.rbxl");
		expect(first.cameraPose()).toEqual(OPENING);
		first.move(LEFT_AT);
		keeper.keep();

		// The page loaded again: a new view, opened at the place's Camera.
		const second = view(OPENING);
		cameraKeeper(second, storage).shown("/cliffside-haven", "place.rbxl");
		expect(second.cameraPose()).toEqual(LEFT_AT);
	});

	it("is kept per project and per place", () => {
		const storage = memory();
		const one = view(OPENING);
		const keeper = cameraKeeper(one, storage);
		keeper.shown("/a", "place.rbxl");
		one.move(LEFT_AT);
		// Another place used: the one left keeps where the camera was.
		keeper.shown("/a", ".roswaal/places/other.rbxl");
		expect(keptPlaceCamera("/a", "place.rbxl", storage)).toEqual(LEFT_AT);
		expect(keptPlaceCamera("/a", ".roswaal/places/other.rbxl", storage)).toBeNull();
		expect(keptPlaceCamera("/b", "place.rbxl", storage)).toBeNull();

		const fresh = view(OPENING);
		cameraKeeper(fresh, storage).shown("/b", "place.rbxl");
		expect(fresh.cameraPose()).toEqual(OPENING);
	});

	it("is let go when another project takes the project's place", () => {
		const storage = memory();
		const open = view(OPENING);
		const keeper = cameraKeeper(open, storage);
		keeper.shown("/cliffside-haven", "place.rbxl");
		open.move(LEFT_AT);
		keeper.keep();
		keepPlaceCamera("/other", "place.rbxl", LEFT_AT, storage);

		forgetPlaceCameras("/cliffside-haven", storage);
		// The view still open on the project gone does not keep it again.
		open.move({ ...LEFT_AT, orbit: 99 });
		keeper.keep();
		expect(keptPlaceCamera("/cliffside-haven", "place.rbxl", storage)).toBeNull();
		expect(keptPlaceCamera("/other", "place.rbxl", storage)).toEqual(LEFT_AT);
	});

	it("keeps the latest places only, and reads nothing that is not a pose", () => {
		const storage = memory();
		for (let n = 0; n <= MOST_CAMERAS; n++)
			keepPlaceCamera(`/p${n}`, "place.rbxl", LEFT_AT, storage);
		expect(keptPlaceCamera("/p0", "place.rbxl", storage)).toBeNull();
		expect(keptPlaceCamera(`/p${MOST_CAMERAS}`, "place.rbxl", storage)).toEqual(LEFT_AT);

		storage.setItem(
			"roswaal.placeCamera",
			JSON.stringify({ '["/x","place.rbxl"]': { position: [1, 2], rotation: [0, 0], orbit: 5 } }),
		);
		expect(keptPlaceCamera("/x", "place.rbxl", storage)).toBeNull();
		storage.setItem("roswaal.placeCamera", "not json");
		expect(keptPlaceCamera("/x", "place.rbxl", storage)).toBeNull();
	});
});
