/**
 * Whether the project's place has edits not saved, as the host last said, and
 * whether each model file open by itself has (`placeFile.ts`): each apart, by
 * its file, the place by none.
 *
 * Edits to the place -- Properties, Explorer, a drag in the view -- are made
 * in the host's copy and reach the file only at a save (`POST /place/save`),
 * as Studio's do. Every answer about the place says whether some are
 * waiting, and whether the file changed on disk under them; `api.ts` hands
 * each here. The place's tab shows a dot for them, Save writes them, and
 * closing the tab or leaving the page asks first.
 */

import { useSyncExternalStore } from "react";
import { asks } from "./actions/keys.js";
import { PLACE } from "./actions/place.js";
import type { KeyPress } from "./keys.js";

/**
 * What a model file opened by itself holds that is not read, as `Part.Thing`,
 * and whether that keeps it from being saved over: its changes go in a copy.
 */
export interface ModelFacts {
	unread: string[];
	copyOnly: boolean;
}

export interface PlaceSaveState {
	/** Edits are waiting for a save. */
	unsaved: boolean;
	/** The file changed on disk since they began: Studio saved it. */
	diskChanged: boolean;
}

const CLEAN: PlaceSaveState = { unsaved: false, diskChanged: false };

/** What each model file opened by itself holds that is not read, by file, as it was last read. */
const facts = new Map<string, ModelFacts>();

/** Those with edits waiting, by file: the project's place as "". */
let states: ReadonlyMap<string, PlaceSaveState> = new Map();
let models: readonly string[] = [];
const listeners = new Set<() => void>();

function set(next: ReadonlyMap<string, PlaceSaveState>): void {
	states = next;
	models = [...next.keys()].filter((file) => file !== "").sort();
	for (const l of listeners) l();
}

/** An answer about the place, or about the model file `model`, read for whether it has edits waiting. */
export function notePlaceSave(
	answer: { unsaved?: boolean; diskChanged?: boolean; model?: ModelFacts },
	model: string | null = null,
): void {
	const file = model ?? "";
	const known = facts.get(file);
	if (answer.model && JSON.stringify(known) !== JSON.stringify(answer.model)) {
		facts.set(file, answer.model);
		for (const l of listeners) l();
	}
	const state = states.get(file) ?? CLEAN;
	const unsaved = answer.unsaved === true;
	const diskChanged = unsaved && answer.diskChanged === true;
	if (unsaved === state.unsaved && diskChanged === state.diskChanged) return;
	const next = new Map(states);
	if (unsaved) next.set(file, { unsaved, diskChanged });
	else next.delete(file);
	set(next);
}

/** Another project is open: what was said of the last one's files is not said of its own. */
export function forgetPlaceSaves(): void {
	facts.clear();
	if (states.size > 0) set(new Map());
}

/** The project's place's, or the model file `model`'s. */
export function placeSaveState(model: string | null = null): PlaceSaveState {
	return states.get(model ?? "") ?? CLEAN;
}

/** The model files with edits waiting, by name. */
export function unsavedModels(): readonly string[] {
	return models;
}

export function subscribePlaceSave(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** What the model file `model` holds that is not read, where it has been opened. */
export function modelFactsOf(model: string | null): ModelFacts | undefined {
	return model === null ? undefined : facts.get(model);
}

export function useModelFacts(model: string | null): ModelFacts | undefined {
	const now = () => modelFactsOf(model);
	return useSyncExternalStore(subscribePlaceSave, now, now);
}

/** Read in a render to markup too (the docs' drawings of the panels), which needs the server's snapshot. */
export function usePlaceSave(model: string | null = null): PlaceSaveState {
	const now = () => placeSaveState(model);
	return useSyncExternalStore(subscribePlaceSave, now, now);
}

/** `unsavedModels`, for a component: drawn again as one has edits, or has none. */
export function useUnsavedModels(): readonly string[] {
	return useSyncExternalStore(subscribePlaceSave, unsavedModels, unsavedModels);
}

/** Save, from a key: Ctrl or Cmd with S, nothing else held. */
export function saveKey(e: KeyPress): boolean {
	return asks(e, PLACE.save);
}

/** The place, or a model file open by itself, written to its file with every edit; or, not `saved`, those let go of. */
export interface PlaceWritten {
	root: string;
	file: string;
	saved: boolean;
}
const written = new Set<(what: PlaceWritten) => void>();
export function onPlaceWritten(heard: (what: PlaceWritten) => void): () => void {
	written.add(heard);
	return () => written.delete(heard);
}
export function notePlaceWritten(what: PlaceWritten): void {
	for (const heard of written) heard(what);
}
