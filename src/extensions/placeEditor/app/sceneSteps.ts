/**
 * What turned each scene the view held into the next, both ways round: what
 * shows the undo or redo of a change in the 3D view before the place has
 * answered.
 *
 * A change's answer brings the scene after it as the rows and parts that
 * changed (`sceneDiff.ts`). Those, and what they replaced, are kept here by
 * the versions they lie between. An undo goes back to a scene the view has
 * held, so its rows are put back as they were: nothing is worked out, for a
 * colour, a size or a light's brightness alike.
 *
 * A scene that came whole, or with its instances numbered anew, keeps
 * nothing: its undo waits for its answer.
 */

import { type StepVersions, sameVersion } from "../../../app/placeVersions.js";
import { applyScenePatch, patchBack, type ScenePatch, samePatch } from "../core/sceneDiff.js";
import type { ViewerScene } from "./sceneApi.js";

interface Kept extends StepVersions {
	patch: ScenePatch;
	/** The place's lighting after it, which is no part of a patch. */
	lighting: ViewerScene["lighting"];
}

/** The most kept, both ways round counted, the oldest let go first. */
const HELD = 96;
/** A change of more instances than this, or of longer lists, is not kept. */
const MOST_CHANGED = 4000;
const MOST_LISTED = 40_000;
/** The most changes one step is shown through: a run of key presses is one step to undo. */
const MOST_HOPS = 24;

export class SceneSteps {
	private kept: Kept[] = [];

	/**
	 * The scene `after`, made from `before` by `patch`. Answers whether that
	 * is what was kept for the same two places already: the scene is then as
	 * `shown` had it.
	 */
	note(
		before: { stamp: string; scene: ViewerScene },
		after: { stamp: string; scene: ViewerScene },
		patch: ScenePatch,
	): boolean {
		const was = this.find(before.stamp, after.stamp);
		const { lighting } = after.scene;
		const same =
			was !== undefined &&
			samePatch(was.patch, patch) &&
			lightingText(was.lighting) === lightingText(lighting);
		this.kept = this.kept.filter(
			(one) =>
				!(sameVersion(one.at, before.stamp) && sameVersion(one.to, after.stamp)) &&
				!(sameVersion(one.at, after.stamp) && sameVersion(one.to, before.stamp)),
		);
		if (patch.changed.length > MOST_CHANGED || listed(patch) > MOST_LISTED) return same;
		this.kept.push(
			{ at: before.stamp, to: after.stamp, patch, lighting },
			{
				at: after.stamp,
				to: before.stamp,
				patch: patchBack(before.scene, patch),
				lighting: before.scene.lighting,
			},
		);
		this.kept.splice(0, this.kept.length - HELD);
		return same;
	}

	private find(at: string, to: string): Kept | undefined {
		return this.kept.find((one) => sameVersion(one.at, at) && sameVersion(one.to, to));
	}

	/**
	 * `scene`, of the place at `at`, as the step to `to` leaves it; null
	 * where nothing kept leads there.
	 */
	shown<S extends ViewerScene>(scene: S, { at, to }: StepVersions): S | null {
		const way = this.way(at, to);
		if (!way) return null;
		let out = scene;
		// A patched scene is the scene given, and what is beside it, changed.
		for (const { patch, lighting } of way)
			out = { ...(applyScenePatch(out, patch) as S), lighting };
		return out;
	}

	/** The fewest changes kept that lead from `at` to `to`. */
	private way(at: string, to: string): Kept[] | null {
		if (sameVersion(at, to)) return null;
		let ends: { at: string; way: Kept[] }[] = [{ at, way: [] }];
		const left = new Set(this.kept);
		for (let hop = 0; hop < MOST_HOPS && ends.length > 0; hop++) {
			const next: typeof ends = [];
			for (const end of ends)
				for (const one of left) {
					if (!sameVersion(one.at, end.at)) continue;
					left.delete(one);
					const way = [...end.way, one];
					if (sameVersion(one.to, to)) return way;
					next.push({ at: one.to, way });
				}
			ends = next;
		}
		return null;
	}
}

/** Without the haze's colour, which the view works out itself from the sky's images. */
const lightingText = (lighting: ViewerScene["lighting"]) =>
	JSON.stringify({ ...lighting, skyMean: undefined });

/** How long a patch's lists are: a place's Decals, or its lights. */
function listed(patch: ScenePatch): number {
	let n = 0;
	for (const value of Object.values(patch.fields)) if (Array.isArray(value)) n += value.length;
	return n;
}
