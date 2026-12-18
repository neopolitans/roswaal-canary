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
 */

import type { CarriedScene, SceneTaker } from "../../../app/sceneCarry.js";
import type { PlaceOutline } from "../../../core/rbx/browse.js";
import { type SceneAnswer, type SceneSince, sceneOf } from "./sceneApi.js";
import { prepareScene } from "./viewport/prepare.js";

/** A scene the view has drawn: the place's file and version, the scene as the host sent it, and its outline. */
export type Drawn = SceneSince & { file: string; outline: PlaceOutline };

export class DrawnScenes implements SceneTaker {
	/** The scene drawn; null before the first. */
	current: Drawn | null = null;
	/**
	 * Gives a scene to the view: `from` is the one it had, null for none. Set
	 * by the view, which knows its controller.
	 */
	show: (next: Drawn, from: Drawn | null) => void = () => undefined;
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
	 * Draws `next`, made from the scene `from` (null: from nothing). Not
	 * drawn, and false, where the view has since drawn another: what was made
	 * from `from` is then of a scene it no longer holds. Nor where `wanted`
	 * says it is no longer asked for.
	 */
	async draw(from: Drawn | null, next: Drawn, wanted?: () => boolean): Promise<boolean> {
		// The lights' grid off the page, so the place does not hold it.
		await this.prepare(next.scene);
		if (this.current !== from || wanted?.() === false) return false;
		this.show(next, from);
		this.current = next;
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
