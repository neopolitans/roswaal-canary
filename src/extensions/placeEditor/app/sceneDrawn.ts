/**
 * The scene the 3D view has drawn, and the one way another reaches it: asked
 * for by the view (`placeScene`), or carried by the answer to a change
 * (`src/app/sceneCarry.ts`), which the view then draws with no request of
 * its own.
 *
 * Two things can now bring a scene, so each says which scene it made its own
 * from, and is drawn only while the view still holds that one. A carried
 * scene is the changes since the version its request named; where the view
 * no longer holds that version, it is let go, and the view asks as it always
 * did when it found itself behind the place.
 *
 * The scene held and the scene on screen are two things while changes wait
 * their turn (`src/app/placeQueue.ts`): an undo or a drag is on screen before
 * its answer, and the place between two of them would move the parts back
 * for a moment. Each answer's scene is still taken, in order, so the next
 * change is asked against it; it is given to the view once nothing waits
 * (`showCurrent`), and the last answer's then stands.
 */

import type { CarriedScene, SceneTaker } from "../../../app/sceneCarry.js";
import type { PlaceOutline } from "../../../core/rbx/browse.js";
import { patchOf, type SceneAnswer, type SceneSince, sceneOf } from "./sceneApi.js";
import { SceneSteps } from "./sceneSteps.js";
import { prepareScene } from "./viewport/prepare.js";

/** A scene the view has drawn: the place's file and version, the scene as the host sent it, and its outline. */
export type Drawn = SceneSince & { file: string; outline: PlaceOutline };

/** The scenes a view has drawn, and the view they were drawn in. */
export interface DrawnIn<V> {
	view: V;
	scenes: DrawnScenes;
}

/**
 * The scenes `view` has drawn: `held` where they are its own, and none yet
 * for another view. Each project has a view of its own, and two projects may
 * hold the same place, byte for byte, a copy imported beside its original:
 * by its version alone the second was taken for drawn, and its view stayed
 * empty (the author, on an A12X iPad, 23 Dec 2026).
 */
export function drawnIn<V>(held: DrawnIn<V> | null, view: V): DrawnIn<V> {
	return held?.view === view ? held : { view, scenes: new DrawnScenes() };
}

export class DrawnScenes implements SceneTaker {
	/** The scene held, the host's latest; null before the first. */
	current: Drawn | null = null;
	/** The scene the view was last given: `current`, but while changes wait their turn. */
	private shown: Drawn | null = null;
	/**
	 * Gives a scene to the view: `from` is the one it was given before, null
	 * for none. `asShown`: the changes between are those `steps` had, so a
	 * view that showed them ahead has it on screen. Set by the view, which
	 * knows its controller.
	 */
	show: (next: Drawn, from: Drawn | null, asShown: boolean) => void = () => undefined;
	/** What turned each scene held into the next: shows an undo before its answer. */
	readonly steps = new SceneSteps();
	/** Whether every scene held since the last shown was as `steps` had it. */
	private asShown = true;
	/**
	 * Whether changes wait their turn, so a scene taken is held and not yet
	 * given to the view. Set by the view, which knows the place's queue.
	 */
	waits: () => boolean = () => false;
	/** The last scene a change's answer carried, while it is being drawn. */
	private carrying: { stamp: string; done: Promise<void> } | null = null;

	/** `prepare` works out what a scene is drawn with, off the page where it can. */
	constructor(private readonly prepare: (scene: Drawn["scene"]) => Promise<void> = prepareScene) {}

	/** The version whose scene the view holds, or will once what it took is drawn. */
	held(): string | null {
		return this.carrying?.stamp ?? this.current?.stamp ?? null;
	}

	/** Done once every scene taken so far is drawn or let go. Never rejects. */
	async settled(): Promise<void> {
		await this.carrying?.done;
	}

	/**
	 * Holds `next`, made from the scene `from` (null: from nothing), and
	 * gives it to the view unless changes wait their turn. Not held, and
	 * false, where another has been since: what was made from `from` is then
	 * of a scene no longer held. Nor where `wanted` says it is no longer
	 * asked for.
	 */
	async draw(from: Drawn | null, next: Drawn, wanted?: () => boolean): Promise<boolean> {
		// The lights' grid off the page, so the place does not hold it.
		await this.prepare(next.scene);
		if (this.current !== from || wanted?.() === false) return false;
		this.current = next;
		const patch = patchOf(next.scene);
		const known = from?.file === next.file && patch ? this.steps.note(from, next, patch) : false;
		this.asShown &&= known;
		if (!this.waits()) this.showCurrent();
		return true;
	}

	/** The scene held, given to the view where it is not the one the view has. Whether it was. */
	showCurrent(): boolean {
		const next = this.current;
		if (!next || this.shown === next) return false;
		const from = this.shown;
		this.shown = next;
		const asShown = this.asShown;
		this.asShown = true;
		this.show(next, from, asShown);
		return true;
	}

	/**
	 * A scene a change's answer carried: drawn after those taken before it,
	 * from the scene the view then holds, where that is the version the
	 * request named. Otherwise let go, for the view to ask.
	 */
	take({ stamp, since, scene, outline }: CarriedScene): void {
		const before = this.carrying?.done;
		const done = (async () => {
			await before;
			const from = this.current;
			if (!from || from.stamp !== since) return;
			await this.draw(from, {
				file: from.file,
				stamp,
				scene: sceneOf(scene as SceneAnswer, from),
				outline: (outline as PlaceOutline | undefined) ?? from.outline,
			});
		})().catch(() => {
			// Not a scene that can be read: the view asks, and says what it finds.
		});
		const mine = { stamp, done };
		this.carrying = mine;
		void done.then(() => {
			if (this.carrying === mine) this.carrying = null;
		});
	}
}
