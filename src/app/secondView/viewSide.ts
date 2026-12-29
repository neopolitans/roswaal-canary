/**
 * A second view's side (`messages.ts`): it finds the editor that has its
 * project open, and hears what that says. It goes on looking where there is
 * none, or none any more.
 */

import { type Did, openWire, ownWire, type Wire } from "./editorSide.js";
import {
	type Eye,
	type FromEditor,
	type FromView,
	GONE_AFTER,
	LOOK_EVERY,
	LOOK_SOON,
	type OwnWindow,
	type SecondViewMessage,
	type Topic,
	windowName,
} from "./messages.js";

/** The editor it looks at. */
export interface Editor {
	id: string;
	root: string;
	/** Which of its cameras this view is; none from an editor that does not say. */
	number?: number;
	/** What is drawn here is done there. */
	draws?: boolean;
	/** And what is done to the place. */
	builds?: boolean;
}
/** What became of an act that was waited for. */
export type Answer = Did;
const AWAY: Answer = { ok: false, why: "The editor's window is away." };

export interface LinkState {
	/** Nobody found yet; with an editor; or that one is closed, and what was seen last stays. */
	is: "looking" | "with" | "alone";
	editor: Editor | null;
}

/** No channel of the editor's own windows: this is none of them. */
export const NOWHERE = (): null => null;

export class ViewSide {
	private readonly wire: Wire | null;
	private readonly near: Wire | null;
	private state: LinkState = { is: "looking", editor: null };
	private readonly listeners = new Set<() => void>();
	private readonly topics = new Map<Topic, (data: never, whole: boolean) => void>();
	/** The number of the last of each topic that was heard. */
	private readonly heard = new Map<Topic, number>();
	private readonly missing = new Set<Topic>();
	private last = 0;
	/** It is on another device than the editor. */
	readonly far: boolean;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private resting = false;
	private eye: Eye | null = null;

	constructor(
		private root: string,
		open: () => Wire | null = openWire,
		private readonly now: () => number = () => Date.now(),
		/** The camera it is, kept while its tab is open. */
		readonly as?: string,
		near: () => Wire | null = ownWire(open),
		/** Its name among the views; another device's is given to it. */
		readonly id = windowName(),
	) {
		this.far = near === NOWHERE;
		this.near = near();
		this.wire = open();
		if (this.wire) this.wire.onmessage = ({ data }) => this.hear(data as SecondViewMessage);
	}

	getState = (): LinkState => this.state;
	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	/** Hears `topic`, whole or as what changed since the last time it was told. */
	on<T>(topic: Topic, heard: (data: T, whole: boolean) => void): void {
		this.topics.set(topic, heard as (data: never, whole: boolean) => void);
	}

	start(): void {
		this.resting = false;
		this.last = this.now();
		this.look();
	}
	/** Nobody sees it now: it is told nothing until it is started again. */
	rest(): void {
		this.resting = true;
		clearTimeout(this.timer);
		this.send({ t: "away", view: this.id });
		this.unanswered();
	}

	/** Its camera, told as it moves. */
	tellEye(eye: Eye): void {
		this.eye = eye;
		const { is, editor } = this.state;
		if (is === "with" && editor && !this.resting)
			this.send({ t: "seen", view: this.id, editor: editor.id, eye });
	}

	private acts = 0;
	/** What the hand here did, for the editor to do: answers its number, or null with nobody there. */
	act(act: unknown): number | null {
		const { is, editor } = this.state;
		if (is !== "with" || !editor || this.resting) return null;
		const n = ++this.acts;
		this.send({ t: "act", view: this.id, editor: editor.id, n, act });
		return n;
	}
	private readonly asked = new Map<number, (answer: Answer) => void>();
	/**
	 * As `act`, and answers what became of it. It is never sent twice: with the
	 * editor lost before it said, it may be done or not, and the place says.
	 */
	ask(act: unknown): Promise<Answer> {
		const n = this.act(act);
		if (n === null) return Promise.resolve(AWAY);
		return new Promise((done) => this.asked.set(n, done));
	}
	private unanswered(): void {
		const all = [...this.asked.values()];
		this.asked.clear();
		for (const done of all)
			done({ ok: false, why: "The editor's window went before it said whether that was done." });
	}
	/** Hears whether an act was done. */
	onDone: ((n: number, ok: boolean, why?: string) => void) | null = null;

	/** What was heard of `topic` does not fit what there is: all of it is asked for, once. */
	again(topic: Topic): void {
		const { editor } = this.state;
		if (!editor || this.missing.has(topic)) return;
		this.missing.add(topic);
		this.send({ t: "again", view: this.id, editor: editor.id, topic });
	}

	private look = (): void => {
		clearTimeout(this.timer);
		if (this.resting) return;
		let { is, editor } = this.state;
		if (is === "with" && this.now() - this.last > GONE_AFTER) {
			this.lost();
			({ is, editor } = this.state);
		}
		const found = is === "with" && editor ? editor.id : null;
		// Until it is let draw: on another device nobody hears this.
		if (!found || !editor?.draws)
			this.near?.postMessage({ t: "own", view: this.id } satisfies OwnWindow);
		this.send({
			t: "look",
			view: this.id,
			root: this.root,
			editor: found,
			eye: this.eye,
			as: this.as,
		});
		this.timer = setTimeout(this.look, found ? LOOK_EVERY : LOOK_SOON);
	};

	/** What was lost on the way is asked for: `told`, how far the editor is with each topic. */
	private caughtUp(told: Partial<Record<Topic, number>> = {}): void {
		for (const topic of this.topics.keys()) {
			const n = told[topic];
			if (n === undefined || (this.heard.get(topic) ?? -1) >= n) continue;
			this.missing.delete(topic);
			this.again(topic);
		}
	}

	private lost(): void {
		this.set({ is: "alone", editor: null });
		this.unanswered();
	}

	private send(message: FromView): void {
		this.wire?.postMessage(message);
	}
	private set(next: LinkState): void {
		this.state = next;
		for (const heard of this.listeners) heard();
	}

	private hear(message: SecondViewMessage): void {
		// What other second views say names the editor too, and is no word of its.
		if (
			message?.t !== "here" &&
			message?.t !== "told" &&
			message?.t !== "closed" &&
			message?.t !== "done"
		)
			return;
		const from: FromEditor = message;
		const { editor, is } = this.state;
		if (from.t === "here") {
			if (from.view !== this.id || this.resting) return;
			// The first to answer is the one it stays with.
			if (is === "with" && editor && editor.id !== from.editor) return;
			this.last = this.now();
			const { number } = from;
			const may = from.draws === true;
			const builds = from.builds === true;
			if (is === "with" && editor?.root === from.root) {
				if (editor.number !== number || !!editor.draws !== may || !!editor.builds !== builds)
					this.set({
						is,
						editor: { ...editor, number, draws: may, builds: builds || undefined },
					});
				this.caughtUp(from.told);
				return;
			}
			this.root = from.root;
			this.heard.clear();
			this.missing.clear();
			this.set({
				is: "with",
				editor: {
					id: from.editor,
					root: from.root,
					number,
					...(may ? { draws: true } : {}),
					...(builds ? { builds } : {}),
				},
			});
			return;
		}
		if (is !== "with" || from.editor !== editor?.id || this.resting) return;
		this.last = this.now();
		if (from.t === "closed") {
			this.lost();
			this.look();
			return;
		}
		if (from.t === "done") {
			if (from.view !== this.id) return;
			const { n, ok, why, stamp, made, asks } = from;
			const waits = this.asked.get(n);
			this.asked.delete(n);
			if (waits) waits({ ok, why, stamp, made, asks });
			else this.onDone?.(n, ok, why);
			return;
		}
		if (from.t !== "told" || (from.view !== undefined && from.view !== this.id)) return;
		const { topic, n, whole, data } = from;
		if (!whole && this.heard.get(topic) !== n - 1) return this.again(topic);
		if (whole) this.missing.delete(topic);
		this.heard.set(topic, n);
		this.topics.get(topic)?.(data as never, whole);
	}
}
