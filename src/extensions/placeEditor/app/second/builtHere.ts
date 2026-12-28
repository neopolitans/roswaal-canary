/**
 * What a hand does to the place in a second window: shown here at once, as a
 * drag is anywhere, and sent to the editor, which does it (`builtThere.ts`).
 * What that does not take is put back, and why is said where the hand is.
 * Nothing is sent twice, and nothing is written from here.
 */

import type { DialogRequest } from "../../../../app/Dialog.jsx";
import type { InsertAim } from "../../../../app/insertObject.js";
import type { Direction } from "../../../../app/placeHistory.js";
import type { PlaceRead } from "../../../../app/placeRead.js";
import type { Answer, ViewSide } from "../../../../app/secondView/viewSide.js";
import { sayAtHand } from "../shapes/AtHand.jsx";
import type { ViewportController } from "../viewport/controller.js";
import type { BuildAct, BuildTold, TreeWork, Work } from "./builtThere.js";

type Hand = Pick<
	ViewportController,
	| "setMover"
	| "setScaler"
	| "setEditor"
	| "pickedIn"
	| "pickAllAt"
	| "stampNow"
	| "copyAbove"
	| "aimAhead"
>;
interface Picked {
	stamp: string;
	items: number[];
}
/** How often it is looked whether the place is drawn as the last act left it, and for how long, in milliseconds. */
const LOOKS = 30;
const DRAWN_WITHIN = 3000;

/** How long what was not taken is said, in milliseconds: a sentence is read in that; and what was. */
const SAID_FOR = 5000;
const DONE_FOR = 1600;

export class BuiltHere {
	private seq = 0;
	private heard = 0;
	private waiting = 0;
	private state: BuildTold | null = null;
	private readonly listeners = new Set<() => void>();
	/** Called once nothing waits any more: the place is read as it is now. */
	settled: (() => void) | null = null;
	/** Asks here what is to be asked before something is done; without it the answer is no. */
	ask: ((request: DialogRequest) => Promise<boolean>) | null = null;
	private hand: Hand | null = null;

	constructor(
		private readonly side: Pick<ViewSide, "ask" | "on">,
		private readonly say: (words: string, ms: number) => void = (words, ms) =>
			sayAtHand({ words, ms }),
	) {}

	/** Takes up what the controller's hand does. */
	start(controller: Hand): () => void {
		this.hand = controller;
		this.side.on<BuildTold>("build", (told) => {
			this.state = told;
			for (const heard of this.listeners) heard();
		});
		controller.setMover(({ stamp, label, items, picked, by }) =>
			this.send({ do: "move", stamp, label, items, picked, by }),
		);
		controller.setScaler(({ stamp, label, items, picked, about, factor }) =>
			this.send({ do: "scale", stamp, label, items, picked, about, factor }),
		);
		controller.setEditor(async ({ stamp, label, index, how }) => {
			if (how) return this.send({ do: "handle", stamp, label, index, how });
			this.say("That is done in the editor's window.", SAID_FOR);
			return null;
		});
		return () => {
			this.hand = null;
			controller.setMover(null);
			controller.setScaler(null);
			controller.setEditor(null);
		};
	}
	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	/** What the editor says of the work there can be; null until it has. */
	getState = (): BuildTold | null => this.state;
	/** Something done here is not answered yet. */
	get waits(): boolean {
		return this.waiting > 0;
	}

	/** The place's last step taken back, or brought back, whichever window made it. */
	async step(which: Direction): Promise<void> {
		const label = this.state?.[which];
		if (!label) return this.say(`There is nothing to ${which}.`, DONE_FOR);
		if ((await this.send({ do: "step", which })) !== null)
			this.say(`${which === "undo" ? "Undone" : "Redone"}: ${label}`, DONE_FOR);
	}

	// -- what numbers the place anew: one after another, each by what is drawn then -----------------

	private line: Promise<void> = Promise.resolve();
	private tree(make: (hand: Hand) => TreeWork | null): Promise<void> {
		this.line = this.line.then(async () => {
			const { hand } = this;
			let work = hand && make(hand);
			if (!hand || !work) return;
			let did = await this.act(work);
			if (did.asks) {
				if (work.do !== "delete" || !(await this.ask?.(did.asks))) return;
				work = { ...work, agreed: true };
				did = await this.act(work);
			}
			if (!did.ok || !did.stamp) return;
			// What it made is picked, as one's own hand made it.
			if (did.made?.length) hand.pickAllAt(did.stamp, did.made);
			const was = work.stamp;
			for (let ms = 0; ms < DRAWN_WITHIN && hand.stampNow() === was; ms += LOOKS)
				await new Promise((again) => setTimeout(again, LOOKS));
		});
		return this.line;
	}
	/** What is picked as its turn comes, or `these`, as a menu was opened on them. */
	remove(these?: Picked): Promise<void> {
		return this.tree((hand) => {
			const picked = these ?? hand.pickedIn();
			return picked && { do: "delete", ...picked, agreed: false };
		});
	}
	/** Above where they are, or with `inPlace` just there. */
	duplicate(inPlace = false, these?: Picked): Promise<void> {
		return this.tree((hand) => {
			const picked = these ?? hand.pickedIn();
			return picked && { do: "duplicate", ...picked, step: inPlace ? null : hand.copyAbove().step };
		});
	}
	/**
	 * A `className` in what `under` says, or in Workspace: before the camera,
	 * or on what `aim`, the ray of a press, meets.
	 */
	insert(className: string, under: PlaceRead | null, aim?: InsertAim): Promise<void> {
		return this.tree((hand) => {
			const stamp = under?.stamp ?? hand.stampNow();
			const { eye, dir } = aim ?? hand.aimAhead();
			return stamp === null
				? null
				: {
						...{ do: "insert", stamp, className, parent: under?.index ?? null },
						...{ eye: [...eye], dir: [...dir], step: hand.copyAbove().step, far: !!aim },
					};
		});
	}

	/** The place's version after it, or null where it was not done. */
	private async send(work: Work): Promise<string | null> {
		const answer = await this.act(work);
		return answer.ok ? (answer.stamp ?? "") : null;
	}
	private async act(work: Work): Promise<Answer> {
		const seq = ++this.seq;
		const act: BuildAct = { kind: "build", seq, heard: this.heard, work };
		this.waiting++;
		const answer = await this.side.ask(act);
		this.heard = Math.max(this.heard, seq);
		this.waiting--;
		if (!answer.ok && !answer.asks) this.say(answer.why ?? "It was not done.", SAID_FOR);
		// Some of it was, and the rest not.
		else if (answer.why) this.say(answer.why, SAID_FOR);
		// After whoever asked has taken the answer.
		if (this.waiting === 0) queueMicrotask(() => this.waiting === 0 && this.settled?.());
		return answer;
	}
}
