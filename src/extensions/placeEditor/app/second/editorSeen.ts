/** The editor's camera in a second view, this one's told to the editor, and where this one starts. */

import type { Eye } from "../../../../app/secondView/messages.js";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import type { ViewportController } from "../viewport/controller.js";
import { besideOf, type Other, onEye, othersOf } from "./others.js";

export function seeEditor(side: ViewSide, controller: ViewportController): () => void {
	let list: readonly Other[] = [];
	const changed = new Set<() => void>();
	const moved = new Set<() => void>();
	const hears = (set: Set<() => void>) => (heard: () => void) => {
		set.add(heard);
		return () => set.delete(heard);
	};
	const put = (eye: Eye | null) => {
		const same = list.length > 0 && eye !== null;
		list = eye ? [{ id: "editor", eye }] : [];
		for (const heard of same ? moved : changed) heard();
	};
	side.on<Eye | null>("eye", put);
	const stop = othersOf(controller).watch({
		name: "Editor",
		list: () => list,
		...{ subscribe: hears(changed), onMoved: hears(moved) },
	});
	let started = false;
	const over = [
		stop,
		onEye(controller, (eye) => side.tellEye(eye)),
		side.subscribe(() => {
			// The editor is closed, and its camera with it.
			if (side.getState().is !== "with" && list.length > 0) put(null);
		}),
		controller.subscribe(() => {
			// Once, as the place is first here: at the editor's side, to see what it works on.
			if (started || !controller.picksNow()) return;
			started = true;
			const eye = list[0]?.eye;
			if (eye) queueMicrotask(() => controller.goToPose(besideOf(eye.pose)));
		}),
	];
	return () => {
		for (const one of over) one();
	};
}
