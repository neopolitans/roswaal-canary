/**
 * The one place a scene from the host reaches the 3D view, asked for or
 * carried: what the host says the place is, read into the view one reading
 * at a time, whoever made the change.
 *
 * It was `Viewport`'s own, inside an effect, and only a browser check could
 * reach it there (the review of 18 Dec 2026). Here it is given what it reads
 * from and draws into, so it runs with none of the page: the place's queue
 * (`src/app/placeQueue.ts`), the scenes drawn (`sceneDrawn.ts`), the host's
 * API and the controller's way back to the host's place.
 */

import type { PlaceSame, PlaceTree } from "../../../app/api.js";
import type { PlaceServerEvent } from "../../../app/placeQueue.js";
import { errorMessage } from "../../../core/errorMessage.js";
import type { SceneSince } from "./sceneApi.js";
import type { Drawn, DrawnScenes } from "./sceneDrawn.js";

/**
 * Why the host's place is read into the view: something may have `changed`
 * it; the last of the changes queued was answered (`settled`); or one was
 * refused, and it is read `whole`.
 */
export type Reading = "changed" | "settled" | "whole";

/** What the reader reads from and draws into: the view's, each for the project open. */
export interface HostReaderDeps {
	/** The project open, as the place's queue names it. */
	project: () => string;
	/** Whether changes to the place wait their turn (`placeQueueBusy`). */
	busy: () => boolean;
	/** How many changes the place's queue has been asked for (`placeQueueAsked`). */
	asked: () => number;
	/** The scenes the view has drawn. */
	scenes: Pick<DrawnScenes, "current" | "settled" | "showCurrent" | "draw">;
	/** The host's place again where the view shows anything ahead of it (`ViewportController.showHost`). */
	showHost: () => void;
	/** `api.placeIfChanged`. */
	placeIfChanged: (known: string, outline?: Drawn["outline"]) => Promise<PlaceTree | PlaceSame>;
	/** `api.place`. */
	place: () => Promise<PlaceTree>;
	/** `placeScene` (`sceneApi.ts`). */
	placeScene: (stamp: string, since?: SceneSince) => Promise<Drawn["scene"]>;
	/** Says what went wrong with a reading. */
	setProblem: (problem: string) => void;
}

export interface HostReader {
	/** Reads the host's place into the view: see `fromHost`. One reading at a time. */
	run: (how: Reading, stamp: string | null) => void;
	/** An answer to a queued change (`onPlaceServer`): read for, where it calls for one. */
	heard: (event: PlaceServerEvent) => void;
	/** The view is gone: nothing more is drawn, said or read again. */
	close: () => void;
}

export function hostReader(deps: HostReaderDeps): HostReader {
	const { scenes } = deps;
	let live = true;
	let running = false;
	let again: { how: Reading; stamp: string | null } | null = null;
	/**
	 * What the host says the place is, into the view: the one reader,
	 * whoever made the change. `stamp` is the version the place is known to
	 * be at, where one is: a change's answer carries the scene after it
	 * (`sceneCarry.ts`), so that version is held already, and nothing is
	 * asked. Otherwise the host is asked what changed since the scene held.
	 *
	 * Nothing is read while changes wait their turn. The last answer comes
	 * here (`settled`), and its scene stands, whatever the view had shown.
	 * After a refusal (`whole`): the outline and every row asked for again,
	 * nothing kept of what was held.
	 */
	const fromHost = async (how: Reading, stamp: string | null): Promise<void> => {
		if (deps.busy()) return;
		// A change queued while this reads is on screen already, and this
		// reading is of the place before it: let go, for its own answer's.
		const asked = deps.asked();
		const current = () => live && asked === deps.asked();
		// The scene held is the place's: on screen now, and anything shown
		// ahead of the place gives way to it (a drag and its undo).
		const same = () => {
			if (!current()) return;
			if (!scenes.showCurrent() && how === "settled") deps.showHost();
		};
		// A change whose answer carried its scene: held by now.
		await scenes.settled();
		if (!current()) return;
		const whole = how === "whole";
		if (!whole && stamp !== null && scenes.current?.stamp === stamp) return same();
		// The version held, named: the host answers that it is the same
		// without the outline. Every project refresh comes here -- each
		// Dynamic compile -- and the whole outline sent again doubled a
		// refresh's main-thread time with the 3D view open (22k instances,
		// 9 Dec 2026).
		const held = whole ? null : scenes.current;
		const answer = held ? await deps.placeIfChanged(held.stamp, held.outline) : await deps.place();
		if (!live) return;
		if ("unchanged" in answer && answer.file === held?.file) return same();
		const tree = "unchanged" in answer ? await deps.place() : answer;
		if (tree.file === null) throw new Error("The project has no place file.");
		const from = scenes.current;
		const was = !whole && from?.file === tree.file ? from : null;
		// The same version: nothing to draw again.
		if (was?.stamp === tree.stamp) return same();
		const scene = await deps.placeScene(tree.stamp, was ?? undefined);
		if (!current()) return;
		const drawn = await scenes.draw(
			from,
			{ file: tree.file, stamp: tree.stamp, scene, outline: tree.outline },
			current,
		);
		// A change to the file shown before this one was answered meanwhile, and
		// its scene taken: read again, as nothing else would.
		if (!drawn && current() && scenes.current?.file !== tree.file)
			again ??= { how: "changed", stamp: null };
	};
	// One reading at a time: asked for again meanwhile, it is read once more after.
	const run = (how: Reading, stamp: string | null): void => {
		if (running) {
			// The most asked of the two: whole, else settled, else what changed;
			// and the later one's version, which is the place's now.
			const most = again === null || how === "whole" || again.how === "changed" ? how : again.how;
			again = { how: most, stamp };
			return;
		}
		running = true;
		void fromHost(how, stamp)
			.catch((err) => {
				if (live) deps.setProblem(errorMessage(err));
			})
			.finally(() => {
				running = false;
				const next = again;
				again = null;
				if (next && live) run(next.how, next.stamp);
			});
	};
	return {
		run,
		heard: (event) => {
			if (event.project !== deps.project()) return;
			// Refused with something of it on screen: read whole. With nothing on
			// screen, the answers before it stand as a settled run's do.
			if (event.kind === "refused" && event.ahead) run("whole", null);
			else if (event.kind !== "answered") run("settled", event.stamp);
		},
		close: () => {
			live = false;
		},
	};
}
