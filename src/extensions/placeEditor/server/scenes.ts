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

import type { PlaceOutline } from "../../../core/rbx/browse.js";
import type { RbxDocument, RbxInstance } from "../../../core/rbx/index.js";
import { findPlaceFile } from "../../../server/project.js";
import type { LoadedPlace } from "../../../server/routes.js";
import type { ExtensionContext } from "../../server.js";
import { buildPlaceScene, type PlaceScene } from "../core/scene.js";
import { diffScene, type ScenePatch } from "../core/sceneDiff.js";
import { KeptScene, sceneDifference } from "../core/sceneKeep.js";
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

/** How many scenes are held for a viewer to ask what changed since. */
const HELD = 4;

export class PlaceScenes {
	/** Scenes built lately, by project and stamp, for `since`. */
	private readonly held = new Map<string, { scene: PlaceScene; outline: PlaceOutline }>();
	/** Each parsed place's scene, built the first time it is asked for. */
	private readonly built = new WeakMap<LoadedPlace, PlaceScene>();
	private kept: Kept | null = null;
	/** What turned the scene before into each scene the kept one became. */
	private readonly steps = new WeakMap<PlaceScene, { before: PlaceScene; patch: ScenePatch }>();
	/** CANARY ONLY: the check of the kept scene waiting for edits to pause. */
	private pendingCheck: ReturnType<typeof setTimeout> | null = null;

	constructor(private readonly ctx: ExtensionContext) {}

	/**
	 * The scene of `loaded`, and with `since` naming a version whose scene is
	 * still held and whose outline is this one's, what turns that scene into
	 * it: see `sceneDiff.ts`.
	 */
	answer(loaded: LoadedPlace, since: string): { scene: PlaceScene; patch?: ScenePatch } {
		let scene = this.built.get(loaded);
		if (!scene) {
			scene = this.sceneOf(loaded);
			this.built.set(loaded, scene);
		}
		const key = (stamp: string) => `${loaded.root}\0${stamp}`;
		const was = this.held.get(key(since));
		this.held.delete(key(loaded.stamp));
		this.held.set(key(loaded.stamp), { scene, outline: loaded.outline });
		// The last few, for the viewer to ask what changed since.
		for (const old of this.held.keys()) {
			if (this.held.size <= HELD) break;
			this.held.delete(old);
		}
		if (!was || !sameOutline(was.outline, loaded.outline)) return { scene };
		// What the kept scene worked out, where it is since that very scene.
		const step = this.steps.get(scene);
		return {
			scene,
			patch: step?.before === was.scene ? step.patch : diffScene(was.scene, scene),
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
	 * - an instance was moved, or more than one change of instances was made;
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
			if (edit.from !== was.stamp || edit.instances === "move") return undefined;
			return KeptScene.after(was.scene, workspace, idOf, edit.removed);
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
				if (patch) this.steps.set(was.scene.scene, { before, patch });
			}
			return was.scene;
		}
		return undefined;
	}

	/**
	 * CANARY ONLY, to go at the release candidate with the session's
	 * `CHECKS_EVERY_EDIT`: once edits pause, the kept scene is held to the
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

	/** CANARY ONLY: see `checkLater`. */
	private async check(loaded: LoadedPlace): Promise<void> {
		const project = this.ctx.current();
		if (this.kept?.stamp !== loaded.stamp || project?.root !== loaded.root) return;
		const file = await findPlaceFile(project.root, project.config);
		// Still the place the session has: an edit since has changed the
		// document, and the scene asked for after it is checked in its turn.
		if (!file || (await this.ctx.loadPlace(project, file)) !== loaded) return;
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

/** Whether two outlines list the same instances in the same order, so an index names the same one in each. */
function sameOutline(a: PlaceOutline, b: PlaceOutline): boolean {
	if (a === b) return true;
	if (a.nodes.length !== b.nodes.length || a.classes.length !== b.classes.length) return false;
	if (a.classes.some((c, i) => c !== b.classes[i])) return false;
	return a.nodes.every((n, i) => {
		const m = b.nodes[i];
		return n.length === m.length && n.every((v, j) => v === m[j]);
	});
}
