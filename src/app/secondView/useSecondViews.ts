/** What the editor itself tells its second views: which project is open, and which version its place is at. */

import { useEffect } from "react";
import { isModelFile, stampFile } from "../../core/rbx/modelName.js";
import { onPlaceStamp } from "../api.js";
import { editorSide } from "./editorSide.js";
import type { PlaceTold } from "./messages.js";

/** The version each file was last heard to be at: the project's place as "". */
export class Stamps {
	private readonly at = new Map<string, string>();
	/** Whether it is another than was known. */
	hear(stamp: string): boolean {
		const file = stampFile(stamp);
		const key = isModelFile(file) ? file : "";
		if (this.at.get(key) === stamp) return false;
		this.at.set(key, stamp);
		return true;
	}
	of(model: string | null): PlaceTold {
		return { stamp: this.at.get(model ?? "") ?? null, model };
	}
	forget(): void {
		this.at.clear();
	}
}

/** `model`: the model file in front, opened by itself; null for the project's place. */
export function useSecondViews(root: string | null, model: string | null): void {
	useEffect(() => {
		const side = editorSide();
		const stamps = new Stamps();
		const now = () => stamps.of(model);
		side.open(root);
		const over = [
			side.offer("place", now),
			onPlaceStamp((stamp) => stamps.hear(stamp) && side.tell("place", now())),
		];
		return () => {
			for (const one of over) one();
		};
	}, [root, model]);
}
