/**
 * What an editor and a second view of it say to each other.
 *
 * A second view is a window that looks at the place another window works on,
 * from a camera of its own, and changes nothing. One that is allowed to draw
 * changes nothing either: it sends what its hand did, and the editor does it. Both are Roswaal in one
 * browser, so they talk over a `BroadcastChannel`: the second view says that
 * it looks every few seconds, and an editor with nobody looking says nothing
 * at all.
 *
 * What the editor has to tell is by topic: the version its place is at, its
 * camera, what is picked, the sketch, shapes not made yet. A topic is told
 * whole to a view that has just come, and after that as what changed since the
 * last time, each numbered; a view that finds one missing asks for the whole.
 * The place itself is not sent here: the view asks the host for it, as the
 * editor's own 3D view does, and is sent what changed since the version it
 * has (`GET /place/scene`).
 */

import type { DialogRequest } from "../Dialog.jsx";
import type { CameraPose } from "../placeCamera.js";

export const SECOND_VIEW_CHANNEL = "roswaal-second-view";
/**
 * Where a second view says that it is a window of the editor's own browser,
 * which may do what the editor does. Whoever carries the channel above to
 * another device does not carry this one, and must not: by it alone the editor
 * tells its own windows from those that are let in to look.
 */
export const OWN_WINDOWS_CHANNEL = "roswaal-own-windows";
export interface OwnWindow {
	t: "own";
	view: string;
}
/** The website's worker answers a second view's readings here, one channel to an editor. */
export const readsChannel = (editor: string): string => `roswaal-second-view-reads:${editor}`;
/** And the view hears them here, so that no other window is handed a place. */
export const answersChannel = (view: string): string => `roswaal-second-view-answers:${view}`;

/** Where a window's camera stands, which way it looks, and how much it takes in. */
export interface Eye {
	pose: CameraPose;
	/** Up the picture, in radians. */
	fov: number;
	/** The picture's width over its height. */
	aspect: number;
}

export type Topic = "place" | "eye" | "picks" | "sketch" | "shapes" | "assets" | "build" | "made";

/** From a second view. */
export type FromView =
	/** It looks, at the project `root`: at `editor`'s, where it has found one; and from where, once it draws. */
	| {
			t: "look";
			view: string;
			root: string;
			editor: string | null;
			eye: Eye | null;
			/** The camera it is, whichever page of it this is: loaded again, it has its number still. */
			as?: string;
	  }
	/** Its camera. */
	| { t: "seen"; view: string; editor: string; eye: Eye }
	/** It missed something of a topic. */
	| { t: "again"; view: string; editor: string; topic: Topic }
	/** What its hand did, or is doing, for the editor to do: `n` counts up from 1. */
	| { t: "act"; view: string; editor: string; n: number; act: unknown }
	/** It is closed, or nobody sees it now. */
	| { t: "away"; view: string };

/** From an editor. */
export type FromEditor =
	/** It is there, with this project, for the view that asked; `number`: which camera that is here; `draws`: it may draw, as a window of the editor's own browser, or where whoever carries this between two devices says so. */
	| {
			t: "here";
			editor: string;
			view: string;
			root: string;
			number?: number;
			draws?: boolean;
			/** It is a window of the editor's own browser, and may work on the place by acts. */
			builds?: boolean;
			/** The number of the last word of each topic: a view that has not heard it asks. */
			told?: Partial<Record<Topic, number>>;
	  }
	/** An act was done, or not, and why. */
	| {
			t: "done";
			editor: string;
			view: string;
			n: number;
			ok: boolean;
			why?: string;
			stamp?: string;
			made?: number[];
			asks?: DialogRequest;
	  }
	/** `view`: for that one alone. `whole`: it stands by itself. */
	| {
			t: "told";
			editor: string;
			view?: string;
			topic: Topic;
			n: number;
			whole: boolean;
			data: unknown;
	  }
	| { t: "closed"; editor: string };

export type SecondViewMessage = FromView | FromEditor;

/** How often a second view says that it looks, in milliseconds; sooner while it has found nobody. */
export const LOOK_EVERY = 2500;
export const LOOK_SOON = 600;
/** How long after its last word the other is taken to be gone. */
export const GONE_AFTER = 9000;

/** The version the editor's place is at, and which file it is: a model file opened by itself, or null for the project's place. */
export interface PlaceTold {
	stamp: string | null;
	model: string | null;
}
/** What is picked, by its numbers in the version `stamp`. */
export interface PicksTold {
	stamp: string;
	items: readonly number[];
}

/** A window's own name, for as long as it is open. */
export const windowName = (): string =>
	`${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

// -- the address of one -----------------------------------------------------------------

/** After the `#`, which a browser sends nowhere: a project's name is nobody else's. */
const LOOKS = /(?:^#|&)look=([^&]*)/;

/** The project this window is a second view of, by its address; null for an editor. */
export function looksAt(hash: string = globalThis.location?.hash ?? ""): string | null {
	const found = LOOKS.exec(hash)?.[1];
	if (!found) return null;
	try {
		return decodeURIComponent(found);
	} catch {
		return null;
	}
}
export const lookHash = (root: string): string => `look=${encodeURIComponent(root)}`;
