/**
 * The editor's side of its second views (`messages.ts`): who looks, and what
 * they are told. With nobody looking it sends nothing and makes nothing.
 */

import type { DialogRequest } from "../Dialog.jsx";
import { CameraNumbers } from "./cameraColours.js";
import {
	type Eye,
	type FromEditor,
	type FromView,
	GONE_AFTER,
	OWN_WINDOWS_CHANNEL,
	type OwnWindow,
	SECOND_VIEW_CHANNEL,
	type SecondViewMessage,
	type Topic,
	windowName,
} from "./messages.js";

/** A second view that looks here. */
export interface Viewer {
	id: string;
	/** What its number is kept by. */
	as: string;
	/** Which camera it is: `cameraColours.ts`. */
	number: number;
	/** Its camera, once it has said. */
	eye: Eye | null;
	heard: number;
}

/** The little of a `BroadcastChannel` this needs. */
export type Wire = Pick<BroadcastChannel, "postMessage" | "close"> & {
	onmessage: ((event: MessageEvent) => void) | null;
};

/** Opens the channel, or null in a browser without one. */
export const openWire = (name = SECOND_VIEW_CHANNEL): Wire | null =>
	typeof BroadcastChannel === "function" ? (new BroadcastChannel(name) as Wire) : null;

/** The channel of this browser's own windows, beside one opened by `open`: a test's has none. */
export const ownWire = (open: () => Wire | null) => (): Wire | null =>
	open === openWire ? openWire(OWN_WINDOWS_CHANNEL) : null;

/** Whether an act was done, and why not. */
export interface Did {
	ok: boolean;
	why?: string;
	/** The place's version after it, for an act on the place; and what it made, by its numbers. */
	stamp?: string;
	made?: number[];
	/** It waits for this to be answered there, and is then sent again as another act. */
	asks?: DialogRequest;
}
/** Does what a second view's hand did; null for one that needs no answer. */
export type Actor = (viewer: Viewer, act: unknown) => Did | null | Promise<Did>;

/** What one topic is, whole, as it is now; undefined where there is nothing to tell. */
type Whole = () => unknown;

export class EditorSide {
	readonly id = windowName();
	private readonly wire: Wire | null;
	/** The second views that are windows of this browser. */
	private readonly own = new Set<string>();
	private readonly viewers = new Map<string, Viewer>();
	/** Those being let in: the host is told first, that their readings may come. */
	private readonly coming = new Set<string>();
	private readonly topics = new Map<Topic, Whole>();
	private readonly told = new Map<Topic, number>();
	private readonly numbers = new CameraNumbers();
	private readonly listeners = new Set<() => void>();
	private list: readonly Viewer[] = [];
	private root: string | null = null;
	private timer: ReturnType<typeof setInterval> | null = null;

	constructor(
		open: () => Wire | null = openWire,
		/** Lets the readings of a second view through to the host, where that needs doing. */
		public admit: (editor: string) => Promise<void> = async () => undefined,
		private readonly now: () => number = () => Date.now(),
		near: () => Wire | null = ownWire(open),
	) {
		const beside = near();
		if (beside) beside.onmessage = ({ data }) => this.isOwn(data as Partial<OwnWindow> | null);
		this.wire = open();
		if (this.wire) this.wire.onmessage = ({ data }) => this.hear(data as SecondViewMessage);
	}

	/** The project that is open here; null for none. */
	open(root: string | null): void {
		if (root === this.root) return;
		this.root = root;
		// Its views come along to another project; with none they are left as they are.
		if (root === null) return;
		for (const viewer of this.viewers.values()) {
			this.sayHere(viewer, root);
			this.tellAll(viewer.id);
		}
	}

	/** The second views that look here now: the same list until it is another. */
	watching = (): readonly Viewer[] => this.list;
	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};

	/** Whether anybody looks: what is dear to make is made only then. */
	get looked(): boolean {
		return this.viewers.size > 0;
	}

	/** What a view that comes is told of `topic`, until the function answered. */
	offer(topic: Topic, whole: Whole): () => void {
		this.topics.set(topic, whole);
		if (this.looked) this.tell(topic, whole());
		return () => {
			if (this.topics.get(topic) === whole) this.topics.delete(topic);
		};
	}

	/** `topic` is another now. `change`: only what changed since it was last told. */
	tell(topic: Topic, data: unknown, change = false): void {
		if (!this.looked || data === undefined) return;
		const n = (this.told.get(topic) ?? 0) + 1;
		this.told.set(topic, n);
		this.send({ t: "told", editor: this.id, topic, n, whole: !change, data });
	}

	private shut = false;
	/** This window is back after all, as a page gone back to is. */
	wake(): void {
		this.shut = false;
	}
	/** This window is closed. */
	close(): void {
		this.leave();
		this.shut = true;
	}
	/** Its project is another tab's now: its views look for that one, as the host here lets none of them in again. */
	leave(): void {
		if (this.looked) this.send({ t: "closed", editor: this.id });
		this.viewers.clear();
		this.changed();
	}

	/** A window of this browser may draw here. It says who it is by a way that no other device has. */
	private isOwn(said: Partial<OwnWindow> | null): void {
		const view = said?.t === "own" ? said.view : null;
		if (typeof view !== "string" || this.own.has(view)) return;
		// Of windows that never came to look here.
		if (this.own.size > 200) this.own.clear();
		this.own.add(view);
		const viewer = this.viewers.get(view);
		if (viewer && this.root !== null) this.sayHere(viewer, this.root);
	}
	private sayHere(
		{ id, number }: Viewer,
		root: string,
		told?: Partial<Record<Topic, number>>,
	): void {
		this.send({
			...{ t: "here", editor: this.id, view: id, root, number },
			...(this.own.has(id) ? { draws: true, builds: true } : {}),
			...(told ? { told } : {}),
		});
	}

	private send(message: FromEditor): void {
		this.wire?.postMessage(message);
	}

	private hear(message: SecondViewMessage): void {
		if (message?.t === "look") return void this.lookedAt(message);
		if (message?.t === "act") return this.acted(message);
		if (message?.t !== "away" && message?.t !== "again" && message?.t !== "seen") return;
		const viewer = this.viewers.get(message.view);
		if (!viewer) return;
		if (message.t === "away") {
			this.gone(viewer.id);
			return this.changed();
		}
		if (message.editor !== this.id) return;
		viewer.heard = this.now();
		if (message.t === "again") return this.tellOne(message.topic, viewer.id);
		// In place, and those who draw it are told: it is as often as its camera moves.
		viewer.eye = message.eye;
		for (const heard of this.moved) heard();
	}

	private actor: Actor | null = null;
	/** Does what second views' hands do, until the function answered; with none, their acts wait there. */
	onAct(actor: Actor): () => void {
		this.actor = actor;
		return () => {
			if (this.actor === actor) this.actor = null;
		};
	}
	private acted({ view, editor, n, act }: Extract<FromView, { t: "act" }>): void {
		const viewer = this.viewers.get(view);
		if (!viewer || editor !== this.id || !this.actor) return;
		viewer.heard = this.now();
		const answer = (did: Did | null) => {
			if (did && Number.isSafeInteger(n))
				this.send({ t: "done", editor: this.id, view, n, ...did });
		};
		const failed = () => answer({ ok: false, why: "The editor could not do that." });
		try {
			const did = this.actor(viewer, act);
			if (did instanceof Promise) void did.then(answer, failed);
			else answer(did);
		} catch {
			failed();
		}
	}
	/** Whether `view` is a window of this browser, which alone may change the place. */
	isWindow(view: string): boolean {
		return this.own.has(view);
	}

	private async lookedAt({
		view,
		root,
		editor,
		eye,
		as = view,
	}: Extract<FromView, { t: "look" }>): Promise<void> {
		// Another's by now, as this one was closed, or slept.
		if (editor !== null && editor !== this.id) {
			if (this.gone(view)) this.changed();
			return;
		}
		if (this.shut || this.root === null || (editor === null && root !== this.root)) return;
		const known = this.viewers.get(view);
		if (!known) {
			if (this.coming.has(view)) return;
			this.coming.add(view);
			try {
				await this.admit(this.id);
			} catch {
				// Nothing it asked would be answered: it goes on asking who is there.
				return;
			} finally {
				this.coming.delete(view);
			}
			if (this.shut || this.root === null) return;
			// A tab that was copied says it is the one it was copied from, which is here too.
			const taken = [...this.viewers.values()].some((one) => one.as === as);
			const own = taken ? view : as;
			this.viewers.set(view, {
				id: view,
				...{ as: own, number: this.numbers.of(own, this.now()) },
				...{ eye, heard: this.now() },
			});
			this.timer ??= setInterval(() => this.sweep(), GONE_AFTER / 3);
		} else known.heard = this.now();
		const told =
			known && Object.fromEntries([...this.topics.keys()].map((t) => [t, this.told.get(t) ?? 0]));
		this.sayHere(this.viewers.get(view) as Viewer, this.root, told);
		if (known) return;
		this.tellAll(view);
		this.changed();
	}

	private tellAll(view: string): void {
		for (const topic of this.topics.keys()) this.tellOne(topic, view);
	}
	private tellOne(topic: Topic, view: string): void {
		const data = this.topics.get(topic)?.();
		if (data === undefined) return;
		const n = this.told.get(topic) ?? 0;
		this.send({ t: "told", editor: this.id, view, topic, n, whole: true, data });
	}

	/** Those not heard of for a while are gone: a window lost says nothing. */
	private sweep(): void {
		const since = this.now() - GONE_AFTER;
		let gone = false;
		for (const [id, { heard }] of this.viewers) if (heard < since) gone = this.gone(id) || gone;
		if (gone) this.changed();
	}

	private gone(view: string): boolean {
		const viewer = this.viewers.get(view);
		if (viewer) this.numbers.left(viewer.as, this.now());
		this.own.delete(view);
		return this.viewers.delete(view);
	}

	private changed(): void {
		this.list = [...this.viewers.values()].sort((a, b) => a.number - b.number);
		if (!this.looked && this.timer) {
			clearInterval(this.timer);
			this.timer = null;
		}
		for (const heard of this.listeners) heard();
	}

	/** Hears a second view's camera move: apart from `subscribe`, as it is many times a second. */
	private readonly moved = new Set<() => void>();
	onMoved(heard: () => void): () => void {
		this.moved.add(heard);
		return () => this.moved.delete(heard);
	}
}

let side: EditorSide | null = null;
/** This window's, made as it is first asked for. */
export function editorSide(): EditorSide {
	if (!side) {
		side = new EditorSide();
		const own = side;
		if (typeof addEventListener === "function") {
			addEventListener("pagehide", () => own.close());
			addEventListener("pageshow", () => own.wake());
		}
	}
	return side;
}
