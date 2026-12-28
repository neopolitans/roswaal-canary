/**
 * The scenes `GET /place/scene` answers with, for one session: each version
 * of the place's, the last few for a viewer to ask what changed since, and
 * the one kept so that an edit changes the scene where it changed the place
 * (`../core/sceneKeep.ts`) rather than building it again.
 *
 * Whether the kept scene can take an edit is the session's to say: it notes
 * on each reading of the place how that reading came of the one before
 * (`PlaceEdit`). Without a note, or with one this cannot follow, the scene is
 * built whole; so is it after anything thrown, never left half changed.
 */

import { type PlaceOutline, sameOutline } from "../../../core/rbx/browse.js";
import type { RbxDocument, RbxInstance } from "../../../core/rbx/index.js";
import type { LoadedPlace } from "../../../server/routes.js";
import type { ExtensionContext } from "../../server.js";
import { buildPlaceScene, type PlaceScene } from "../core/scene.js";
import { diffScene, type ScenePatch } from "../core/sceneDiff.js";
import { KeptScene, sceneDifference } from "../core/sceneKeep.js";
import { type TreePatch, treePatch } from "../core/sceneTree.js";
import { withUnions } from "../core/unions.js";

type IdOf = (inst: RbxInstance) => number | undefined;

/** A kept scene, and the place it is of: its document is the one a property change is made in. */
interface Kept {
	root: string;
	stamp: string;
	doc: RbxDocument;
	/**
	 * The document's list of instances as it was: an instance change is made
	 * on the session's document now, so the same document at the same stamp
	 * may hold other instances. A place comes back to a stamp through instance
	 * changes only by way of a delete, which makes this list anew, so a list
	 * not this one says the kept scene's instances may not be the place's.
	 */
	instances: RbxInstance[];
	scene: KeptScene;
}

/** Changes that put instances the place had in others, or take several out: see `KeptScene.after`. */
const MOVES: ReadonlySet<string> = new Set(["move", "group", "ungroup", "arrange"]);

/** How many scenes are held for a viewer to ask what changed since. */
const HELD = 4;
/** And of how many second views what they were sent last, however many edits ago. */
const VIEWERS = 3;
const VIEWER_MS = 60_000;

type Refs = RbxInstance["ref"][];

export class PlaceScenes {
	/** Scenes built lately, by project and stamp, for `since`. */
	private readonly held = new Map<
		string,
		{ scene: PlaceScene; outline: PlaceOutline; refs: Refs }
	>();
	/**
	 * The referents of a place's instances in its outline's order, as they
	 * were when its scene was first asked for: a later change of instances is
	 * made on the same document, and may give them others.
	 */
	private readonly refs = new WeakMap<RbxInstance[], Refs>();
	/**
	 * What each second view was sent last: held for it past HELD, as one asks
	 * less often than a held key undoes, and would be sent the whole place.
	 */
	private readonly sentTo = new Map<string, { at: string; when: number }>();
	/** Each parsed place's scene, built the first time it is asked for. */
	private readonly built = new WeakMap<LoadedPlace, PlaceScene>();
	private kept: Kept | null = null;
	/**
	 * What turned the scene before the last into it. Of that one alone: noted
	 * for each, every scene held the one before it, and none of a session's was
	 * ever let go (12 MB an edit in a place of 245,000 parts, 28 Dec 2026).
	 */
	private step: { scene: PlaceScene; before: PlaceScene; patch: ScenePatch } | null = null;
	/** TESTS ONLY: the check of the kept scene waiting for edits to pause. */
	private pendingCheck: ReturnType<typeof setTimeout> | null = null;

	constructor(private readonly ctx: ExtensionContext) {
		ctx.watchPlace?.((place) => this.placeIs(place));
	}

	/**
	 * The session's place is `place` now: what is kept of another is let go,
	 * so a place left behind is not held for the life of the session (a
	 * second whole document, 182 MB of a large place, on a 4 GB tablet).
	 *
	 * Kept only where an edit could still step it (see `stepped`): the same
	 * project, read with a note of how it came of the one before. The session
	 * notes that just after it has the place, before anything else runs, so
	 * the note is looked for a turn later. Without a place, it is kept while
	 * its project is open: an edit lets go of the place for a moment before it
	 * puts back the changed one.
	 */
	private placeIs(place: LoadedPlace | null): void {
		this.latest = place;
		const kept = this.kept;
		if (!kept) return;
		if (place ? place.root !== kept.root : this.ctx.current()?.root !== kept.root) {
			this.letGo(place?.root ?? this.ctx.current()?.root);
			return;
		}
		if (!place || place.edit) return;
		setTimeout(() => {
			if (this.kept === kept && this.latest === place && !place.edit) this.letGo(place.root);
		}, 0);
	}

	/** The session's place, as it was last told. */
	private latest: LoadedPlace | null = null;

	/** The kept scene let go, and the scenes held for `since` of any project but `root`'s. */
	private letGo(root: string | undefined): void {
		this.kept = null;
		this.step = null;
		if (this.pendingCheck) clearTimeout(this.pendingCheck);
		this.pendingCheck = null;
		for (const key of [...this.held.keys()])
			if (!key.startsWith(`${root}\0`)) this.held.delete(key);
		this.sentTo.clear();
	}

	/**
	 * The scene of `loaded`, and with `since` naming a version whose scene is
	 * still held, what turns that scene into it: see `sceneDiff.ts`, and for a
	 * version whose outline is another (`tree`), `sceneTree.ts`. Neither
	 * where that would not be much smaller than the scene.
	 */
	answer(
		loaded: LoadedPlace,
		since: string,
		/** The second view that asks, by its name. */
		viewer?: string,
	): { scene: PlaceScene; patch?: ScenePatch; tree?: TreePatch } {
		let scene = this.built.get(loaded);
		if (!scene) {
			scene = this.sceneOf(loaded);
			this.built.set(loaded, scene);
		}
		const key = (stamp: string) => `${loaded.root}\0${stamp}`;
		const was = this.held.get(key(since));
		this.held.delete(key(loaded.stamp));
		let refs = this.refs.get(loaded.order);
		if (!refs) {
			refs = loaded.order.map((inst) => inst.ref);
			this.refs.set(loaded.order, refs);
		}
		this.held.set(key(loaded.stamp), { scene, outline: loaded.outline, refs });
		if (viewer !== undefined) {
			this.sentTo.delete(viewer);
			this.sentTo.set(viewer, { at: key(loaded.stamp), when: Date.now() });
			for (const gone of [...this.sentTo.keys()].slice(0, -VIEWERS)) this.sentTo.delete(gone);
		}
		// One not heard of for a while may be closed: the last few versions do for it.
		for (const [name, { when }] of this.sentTo)
			if (Date.now() - when > VIEWER_MS) this.sentTo.delete(name);
		// The last few, for the viewer to ask what changed since.
		const sent = new Set([...this.sentTo.values()].map(({ at }) => at));
		const others = [...this.held.keys()].filter((at) => !sent.has(at));
		for (const old of others.slice(0, Math.max(0, others.length - HELD))) this.held.delete(old);
		if (!was) return { scene };
		if (!sameOutline(was.outline, loaded.outline)) {
			const tree = treePatch(was.scene, was.refs, scene, refs);
			return { scene, ...(tree ? { tree } : {}) };
		}
		// What the kept scene worked out, where it is since that very scene.
		const { step } = this;
		return {
			scene,
			patch:
				step?.scene === scene && step.before === was.scene
					? step.patch
					: diffScene(was.scene, scene),
		};
	}

	/** The place's scene: the kept one changed, where an edit made this place of that one's. */
	private sceneOf(loaded: LoadedPlace): PlaceScene {
		const workspace = loaded.doc.roots.find((r) => r.className === "Workspace");
		const idOf: IdOf = (inst) => loaded.index.get(inst);
		const was = this.kept;
		// Let go first: one that fails part way is not a scene of anything.
		this.kept = null;
		let scene: KeptScene | undefined;
		let changed = false;
		try {
			scene = was ? this.stepped(was, loaded, workspace, idOf) : undefined;
			changed = scene !== undefined;
		} catch {
			scene = undefined;
		}
		try {
			scene ??= KeptScene.of(workspace, idOf);
		} catch {
			scene = undefined;
		}
		// Not kept, or it could not be: built whole, as it always was.
		if (!scene) return withUnions(buildPlaceScene(workspace, idOf), workspace, idOf);
		this.kept = {
			root: loaded.root,
			stamp: loaded.stamp,
			doc: loaded.doc,
			instances: loaded.doc.instances,
			scene,
		};
		if (changed && this.ctx.checkEditsAfter !== undefined)
			this.checkLater(loaded, this.ctx.checkEditsAfter);
		return scene.scene;
	}

	/**
	 * The kept scene changed as the place was, from the place `was` is of to
	 * `loaded`; undefined where it cannot be, and the scene is built whole:
	 *
	 * - the place was not made from that one by a change in this session, as
	 *   one read again from its file, or with its edits discarded;
	 * - more than one change of instances was made;
	 * - more changes were made since the scene was asked for than are noted,
	 *   or more than one of them read the place back whole;
	 * - a place read back whole is not the same instances in the same places.
	 */
	private stepped(
		was: Kept,
		loaded: LoadedPlace,
		workspace: RbxInstance | undefined,
		idOf: IdOf,
	): KeptScene | undefined {
		const edit = loaded.edit;
		if (!edit || was.root !== loaded.root) return undefined;
		if ("instances" in edit) {
			if (edit.from !== was.stamp) return undefined;
			const moved = MOVES.has(edit.instances);
			const { removed, edited } = edit;
			return KeptScene.after(was.scene, workspace, idOf, removed, moved, new Set(edited));
		}
		// Every change since the scene was asked for, taken together: each
		// instance's share is worked out from the document as it now is.
		const changed = new Set<RbxInstance>();
		let renamed = false;
		for (let at: LoadedPlace["edit"] = edit; at && "changed" in at; at = at.earlier) {
			for (const inst of at.changed) changed.add(inst);
			renamed ||= at.renamed;
			if (at.from !== was.stamp) continue;
			// The document the kept scene is of, holding the same instances
			// (see Kept.instances). Or, with the first of these changes read
			// back whole, the same place in another document: a write read back
			// is the last noted, so every instance here is that document's, and
			// the kept scene takes its instances by their places and referents,
			// never by what the document it had holds now.
			if (
				at.reread
					? !was.scene.rebound(workspace, idOf, renamed)
					: was.doc !== loaded.doc || was.instances !== loaded.doc.instances
			)
				return undefined;
			const before = was.scene.scene;
			if (renamed) was.scene.renumbered(changed, idOf);
			else {
				const patch = was.scene.edited(changed);
				if (patch) this.step = { scene: was.scene.scene, before, patch };
			}
			return was.scene;
		}
		return undefined;
	}

	/**
	 * TESTS ONLY, with the session's `CHECKS_EVERY_EDIT`: once edits pause,
	 * the kept scene is held to the
	 * scene built whole from the place. Each edit puts it off, so a drag's run
	 * of them is built once. Where they differ it is logged, and the kept
	 * scene and every scene made from it are let go: the next one asked for is
	 * built whole, and sent whole.
	 */
	private checkLater(loaded: LoadedPlace, after: number): void {
		if (this.pendingCheck) clearTimeout(this.pendingCheck);
		this.pendingCheck = setTimeout(() => {
			this.pendingCheck = null;
			this.check(loaded).catch(() => {
				// A place that cannot be read says so where it is asked for.
			});
		}, after);
	}

	/** TESTS ONLY: see `checkLater`. */
	private async check(loaded: LoadedPlace): Promise<void> {
		const project = this.ctx.current();
		if (this.kept?.stamp !== loaded.stamp || project?.root !== loaded.root) return;
		// Still the place the session has: an edit since has changed the
		// document, and the scene asked for after it is checked in its turn.
		if ((await this.ctx.loadPlace(project, loaded.file)) !== loaded) return;
		if (this.kept?.stamp !== loaded.stamp) return;
		const workspace = loaded.doc.roots.find((r) => r.className === "Workspace");
		const idOf: IdOf = (inst) => loaded.index.get(inst);
		const whole = withUnions(buildPlaceScene(workspace, idOf), workspace, idOf);
		const differs = sceneDifference(this.kept.scene.scene, whole);
		if (!differs) return;
		this.kept = null;
		this.built.delete(loaded);
		this.held.clear();
		console.error(`Roswaal: the scene kept for edits differs from the place's own, in ${differs}.`);
	}
}
