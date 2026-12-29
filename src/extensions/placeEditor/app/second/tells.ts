/** What the 3D view tells its second views, while there are any: what is picked, its sketch, and shapes not made yet. */

import { onPlaceSteps } from "../../../../app/placeHistory.js";
import { sameItems } from "../../../../app/placeSelection.js";
import type { EditorSide } from "../../../../app/secondView/editorSide.js";
import type { PicksTold } from "../../../../app/secondView/messages.js";
import { EMPTY_SKETCH } from "../../../../core/sketches/sketch.js";
import type { ViewportController } from "../viewport/controller.js";
import type { MadeFrom } from "../viewport/madeFrom.js";
import { type BuildTold, BuiltThere } from "./builtThere.js";
import { DrawnThere } from "./drawnThere.js";
import { HandTeller } from "./handTold.js";
import { onEye, othersOf } from "./others.js";
import { ShapesTeller } from "./shapesTold.js";
import { sketchTold } from "./sketchTold.js";

/** What a hand has under way is told no more often than this, in milliseconds. */
const EVERY = 33;

/** Calls `run` at once, and again no sooner than `ms` after, however often it is asked. */
export function paced(run: () => void, ms = EVERY): { (): void; stop: () => void } {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let again = false;
	const ask = () => {
		if (timer !== null) {
			again = true;
			return;
		}
		again = false;
		timer = setTimeout(() => {
			timer = null;
			if (again) ask();
		}, ms);
		run();
	};
	ask.stop = () => {
		if (timer !== null) clearTimeout(timer);
	};
	return ask;
}

export function tellViews(controller: ViewportController, side: EditorSide): () => void {
	let picks: PicksTold | null = null;
	const tellPicks = () => {
		if (!side.looked) return;
		const now = controller.picksNow();
		if (!now || (picks && now.stamp === picks.stamp && sameItems(now.items, picks.items))) return;
		const none = now.items.length === 0 && picks?.items.length === 0;
		picks = now;
		if (!none) side.tell("picks", now);
	};

	// What the views have, which what changed is told from.
	let sketch: ReturnType<ViewportController["sketchNow"]> = {
		...{ sketch: EMPTY_SKETCH, hidden: false, hand: null },
	};
	const drawn = new DrawnThere(controller);
	const hands = new HandTeller();
	let acts = drawn.acts;
	let of = "";
	const tellSketch = paced(() => {
		if (!side.looked) return;
		const now = controller.sketchNow();
		const { hand } = now;
		const out = controller.sketchOut()?.of ?? "";
		if (
			acts === drawn.acts &&
			of === out &&
			now.sketch === sketch.sketch &&
			now.hidden === sketch.hidden &&
			hand?.runs === sketch.hand?.runs
		)
			return;
		acts = drawn.acts;
		of = out;
		const told = sketchTold(sketch.sketch, now.sketch, now.hidden, hands.next(hand));
		side.tell("sketch", { ...told, of, acts }, true);
		sketch = now;
	});
	// Images and meshes that came to the editor since a view asked for them.
	let arrived = 0;
	const tellAssets = paced(() => {
		const now = controller.getState().assets?.arrived ?? 0;
		if (now > arrived) side.tell("assets", now);
		arrived = now;
	}, 1000);
	const shapes = new ShapesTeller();
	const tellShapes = paced(() => {
		if (!side.looked) return;
		const told = shapes.next(controller.shapesNow());
		if (told) side.tell("shapes", told, true);
	});

	const others = othersOf(controller).watch({
		list: side.watching,
		subscribe: side.subscribe,
		onMoved: (heard) => side.onMoved(heard),
	});

	const built = new BuiltThere(controller);
	let build: BuildTold | null = null;
	const tellBuild = () => {
		if (!side.looked) return;
		const now = built.told();
		if (build && now.off === build.off && now.undo === build.undo && now.redo === build.redo)
			return;
		build = now;
		side.tell("build", now);
	};

	// Where Focus goes for what is picked: a view that only looks has no recipes to read it from.
	let made: { told: string; is: MadeFrom | null } = { told: "null", is: null };
	const tellMade = paced(() => {
		if (!side.looked) return;
		void controller.madeHere().then((is) => {
			const told = JSON.stringify(is);
			if (told === made.told) return;
			made = { told, is };
			side.tell("made", is);
		});
	});

	const wasAsked = { sketch: false, shapes: false };
	const over = [
		others,
		side.offer("eye", () => controller.eyeNow()),
		onEye(controller, (eye) => side.tell("eye", eye)),
		side.offer("picks", () => controller.picksNow() ?? undefined),
		side.offer("sketch", () => {
			// Nobody was told of it for a while: from here on it is told from what it is now.
			if (!wasAsked.sketch) sketch = controller.sketchNow();
			if (!wasAsked.sketch) {
				acts = drawn.acts;
				of = controller.sketchOut()?.of ?? "";
			}
			wasAsked.sketch = true;
			const hand = hands.again(sketch.hand);
			return { ...sketchTold(null, sketch.sketch, sketch.hidden, hand), of, acts };
		}),
		side.offer("made", () => {
			tellMade();
			return made.is;
		}),
		built.start(),
		side.offer("build", () => {
			build = built.told();
			return build;
		}),
		onPlaceSteps(tellBuild),
		side.onAct((viewer, act) => {
			// The place is worked on from windows of this browser alone.
			if ((act as { kind?: unknown } | null)?.kind === "build")
				return side.isWindow(viewer.id)
					? built.act(viewer, act)
					: { ok: false, why: "Only a window of the editor's own browser may do that." };
			const did = drawn.act(viewer, act);
			// What is in the sketch by now is told, where nothing of it changed as well.
			if (did?.ok) tellSketch();
			return did;
		}),
		side.subscribe(() => {
			drawn.watched(side.watching());
			built.watched(side.watching());
		}),
		side.offer("shapes", () => {
			if (!wasAsked.shapes) shapes.next(controller.shapesNow());
			wasAsked.shapes = true;
			return shapes.whole();
		}),
		side.subscribe(() => {
			if (!side.looked) wasAsked.sketch = wasAsked.shapes = false;
		}),
		controller.subscribe(() => {
			tellPicks();
			tellBuild();
			tellMade();
			if (side.looked && (controller.getState().assets?.arrived ?? 0) !== arrived) tellAssets();
		}),
		controller.onOver(() => {
			tellSketch();
			tellShapes();
		}),
	];
	return () => {
		for (const one of over) one();
		// Another tab is in front there: its camera is nowhere.
		side.tell("eye", null);
		tellSketch.stop();
		tellShapes.stop();
		tellMade.stop();
		tellAssets.stop();
	};
}
