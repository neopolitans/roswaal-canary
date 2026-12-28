/**
 * What a hand does to the place in a second window: shown here at once, as a
 * drag is anywhere, and sent to the editor, which does it (`builtThere.ts`).
 * What that does not take is put back, and why is said where the hand is.
 * Nothing is sent twice, and nothing is written from here.
 */

import type { Direction } from "../../../../app/placeHistory.js";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import { sayAtHand } from "../shapes/AtHand.jsx";
import type { ViewportController } from "../viewport/controller.js";
import type { BuildAct, BuildTold, Work } from "./builtThere.js";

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

	constructor(
		private readonly side: Pick<ViewSide, "ask" | "on">,
		private readonly say: (words: string, ms: number) => void = (words, ms) =>
			sayAtHand({ words, ms }),
	) {}

	/** Takes up what the controller's hand does. */
	start(controller: Pick<ViewportController, "setMover" | "setScaler" | "setEditor">): () => void {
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

	/** The place's version after it, or null where it was not done. */
	private async send(work: Work): Promise<string | null> {
		const seq = ++this.seq;
		const act: BuildAct = { kind: "build", seq, heard: this.heard, work };
		this.waiting++;
		const answer = await this.side.ask(act);
		this.heard = Math.max(this.heard, seq);
		this.waiting--;
		if (!answer.ok) this.say(answer.why ?? "It was not done.", SAID_FOR);
		// After whoever asked has taken the answer.
		if (this.waiting === 0) queueMicrotask(() => this.waiting === 0 && this.settled?.());
		return answer.ok ? (answer.stamp ?? "") : null;
	}
}
