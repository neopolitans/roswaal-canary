/**
 * The editor's place in a second view: read from the host as the editor's own
 * 3D view reads it (`hostReader.ts`), whole once and after that as what
 * changed since the version it has.
 *
 * It is told which version there is now. While one is read others may be
 * made: the last is read next, however many came between, so a key held on
 * Undo is not followed step by step but never left behind.
 */

import { api } from "../../../../app/api.js";
import type { PlaceTold } from "../../../../app/secondView/messages.js";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import { hostReader } from "../hostReader.js";
import { placeScene } from "../sceneApi.js";
import { DrawnScenes } from "../sceneDrawn.js";
import type { ViewportController } from "../viewport/controller.js";

export function followPlace(
	side: ViewSide,
	controller: ViewportController,
	say: { problem: (words: string | null) => void; drawn: (file: string) => void },
): void {
	let editor: string | null = null;
	let model: string | null = null;
	const scenes = new DrawnScenes();
	scenes.show = (next, from) => {
		const place = { ...next.scene, outline: next.outline, stamp: next.stamp };
		controller.placeFile = next.file;
		controller.placeProject = api.projectRoot() ?? "";
		if (from?.file === next.file) controller.updatePlace(place);
		else controller.setPlace(place);
		say.drawn(next.file);
		say.problem(null);
	};
	const reader = hostReader({
		project: () => "",
		busy: () => side.getState().is !== "with",
		asked: () => 0,
		scenes,
		showHost: () => undefined,
		placeIfChanged: (known, outline) => api.placeIfChanged(known, outline, model),
		place: () => api.place(model),
		placeScene,
		setProblem: (words) => {
			// The editor went as it was asked: that is said where it is found again.
			if (side.getState().is === "with") say.problem(words);
		},
	});
	side.on<PlaceTold>("place", (told) => {
		const now = side.getState().editor;
		if (!now) return;
		// An editor opened since counts its versions anew, and another project's or file's are its own.
		const another = `${now.id}|${now.root}` !== editor || told.model !== model;
		editor = `${now.id}|${now.root}`;
		model = told.model;
		if (another) {
			api.setProjectRoot(now.root);
			reader.run("whole", null);
		} else if (told.stamp !== scenes.current?.stamp) reader.run("changed", null);
	});
}
