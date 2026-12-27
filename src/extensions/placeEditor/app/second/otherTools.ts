/** What is done with the other window's camera, under the ball while there is one. */

import { useSyncExternalStore } from "react";
import type { Tool } from "../rooms/Tool.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { othersOf } from "./others.js";

export function useOtherTools(controller: ViewportController): readonly Tool[] {
	const others = othersOf(controller);
	const { name, shown, following } = useSyncExternalStore(others.subscribe, others.getState);
	if (name === null) return [];
	return [
		{
			id: "other.go",
			icon: "otherGo",
			label: "Go There",
			title: `See what the ${name} sees`,
			run: () => others.go(),
		},
		{
			id: "other.follow",
			icon: "otherFollow",
			label: "Follow",
			title: `Go along with the ${name} until you move the view`,
			on: following,
			run: () => others.follow(),
		},
		{
			id: "other.show",
			icon: "otherCamera",
			label: shown ? "Hide Its Camera" : "Show Its Camera",
			title: `Where the ${name} looks from. It is never in a picture or a video`,
			on: shown,
			run: () => others.show(),
		},
	];
}
