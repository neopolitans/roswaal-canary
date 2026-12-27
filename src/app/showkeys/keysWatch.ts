/**
 * What Show Keys shows, and for how long: `HeldInputs` and the surface's
 * gestures in, one small view out. No page and no React, so its timing can be
 * tested: `ShowKeys.tsx` gives it the events and draws what it says.
 *
 * It works something out only when what is held changes, when the surface says
 * it changed, or when something shown is due to go.
 */

import {
	type Act,
	type Ask,
	type Cap,
	capDown,
	type Gesture,
	gestureOfKey,
	type Hand,
	isKey,
	MODS,
	type Mod,
	pick,
	under,
} from "./gestures.js";
import { HeldInputs, isModifierKey, type KeyLike } from "./heldInputs.js";
import { actName, KeyLayout, keyName, modName } from "./keyNames.js";

export interface CapView {
	text: string;
	/** Which button to draw, for what the pointer does. */
	act?: Act;
	lit: boolean;
}

export interface HintView {
	caps: CapView[];
	say: string;
	/** It was just done. */
	done: boolean;
}

export interface KeysView {
	/** What is held, said once before what it does. */
	lead: CapView[];
	hints: HintView[];
	hand: Hand;
}

/** What the watch asks of the page. */
export interface KeysHost {
	/** Always, rather than only while something is held. */
	always: (hand: Hand) => boolean;
	mac: boolean;
	/** A touch screen, which has no keys until one is pressed. */
	touch: () => boolean;
	/** The gestures of whatever is worked in, or null where nothing should be said. */
	gestures: (ask: Omit<Ask, "typing">) => { list: readonly Gesture[]; doing: boolean } | null;
	show: (view: KeysView | null) => void;
}

/** Held this long, a key is being held rather than on its way to a shortcut. */
export const HOLD_MS = 280;
/** A cap stays lit this long from its press, however short. */
export const LIT_MS = 380;
/** A shortcut pressed is said this long. */
export const SAID_MS = 1400;
/** Modifiers only a pointer told of are taken for gone this long after it last did. */
const TOLD_MS = 2000;
/** The wheel is lit this long after a turn of it. */
const WHEEL_MS = 260;

const MOST_AT_REST = 5;
const MOST_HELD = 6;

export class KeysWatch {
	readonly inputs = new HeldInputs();
	readonly layout = new KeyLayout();
	/** What is being dragged in from a panel. */
	private dropping: readonly string[] | null = null;
	private activeSince: number | null = null;
	private pressed: { gesture: Gesture; until: number } | null = null;
	/** Caps let go too soon to be seen, lit until when. */
	private readonly lit = new Map<string, number>();
	private readonly downAt = new Map<string, number>();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private said = "null";

	constructor(private readonly host: KeysHost) {}

	/** A key going down, before anything has heard it. Answers what to call once everything has. */
	keyDown(e: KeyLike & { repeat: boolean }): ((taken: boolean) => void) | null {
		this.layout.learn(e);
		this.inputs.keyDown(e);
		this.note();
		if (isModifierKey(e.key)) return null;
		const found = this.ask();
		const g = found && gestureOfKey(found.list, e, this.inputs.holding.mods);
		// One of a set, as W A S D, is held rather than pressed.
		if (!g || g.caps.length !== 1) return null;
		return (taken) => {
			if (g.taken && !taken) return;
			this.pressed = { gesture: g, until: Date.now() + SAID_MS };
			this.update();
		};
	}

	keyUp(e: KeyLike): void {
		this.inputs.keyUp(e);
		this.note();
	}

	/** Answers whether the wheel was still, so its turning is not worked out turn by turn. */
	wheel(): boolean {
		const still = !this.lit.has("scroll");
		this.lit.set("scroll", Date.now() + WHEEL_MS);
		return still;
	}

	/** Dragged over the page from a panel: its kinds, or null once dropped. */
	drop(kinds: readonly string[] | null): boolean {
		if ((kinds === null) === (this.dropping === null)) return false;
		this.dropping = kinds;
		return true;
	}

	letGo(): void {
		this.dropping = null;
		this.inputs.letGo();
		this.note();
	}

	/** Says something that is not a gesture of the surface's: Show Keys turned on. */
	say(gesture: Gesture): void {
		this.pressed = { gesture, until: Date.now() + SAID_MS };
		this.update();
	}

	stop(): void {
		clearTimeout(this.timer);
		this.pressed = null;
		this.lit.clear();
		this.letGo();
		this.put(null);
	}

	/** Remembers when each thing went down, and keeps what was let go too soon lit a moment. */
	note(): void {
		const now = Date.now();
		const { mods, codes, buttons } = this.inputs.holding;
		const down = new Set<string>([...mods, ...codes]);
		if (buttons & 2) down.add("rightDrag");
		if (buttons & 4) down.add("middleDrag");
		for (const id of down) if (!this.downAt.has(id)) this.downAt.set(id, now);
		for (const [id, at] of this.downAt) {
			if (down.has(id)) continue;
			this.downAt.delete(id);
			if (now - at < LIT_MS) this.lit.set(id, at + LIT_MS);
		}
	}

	private ask(): { list: readonly Gesture[]; doing: boolean } | null {
		const { holding, hand } = this.inputs;
		return this.host.gestures({ hand, mac: this.host.mac, holding, dropping: this.dropping });
	}

	/** Works out what to show now, and comes back when that is due to change by itself. */
	update(): void {
		clearTimeout(this.timer);
		const now = Date.now();
		for (const [id, until] of this.lit) if (until <= now) this.lit.delete(id);
		if (this.pressed && this.pressed.until <= now) this.pressed = null;
		const told = this.inputs.unkeyed ? this.inputs.saidAt + TOLD_MS : undefined;
		if (told !== undefined && told <= now) {
			this.inputs.forget();
			this.note();
		}
		this.put(this.view(now));
		const due = [
			this.pressed?.until,
			...this.lit.values(),
			this.inputs.unkeyed ? told : undefined,
			this.activeSince !== null && now - this.activeSince < HOLD_MS
				? this.activeSince + HOLD_MS
				: undefined,
		].filter((at): at is number => at !== undefined);
		if (due.length > 0)
			this.timer = setTimeout(() => this.update(), Math.max(10, Math.min(...due) - now));
	}

	private view(now: number): KeysView | null {
		const { inputs, host } = this;
		if (host.touch() && !inputs.keyboard) return null;
		const { holding, hand } = inputs;
		const side = hand === "pen" && (holding.buttons & 2) !== 0;
		const busy = inputs.any || holding.buttons !== 0 || this.dropping !== null;
		if (!host.always(hand) && !busy && !this.pressed) {
			this.activeSince = null;
			return null;
		}
		const found = this.ask();
		if (!found) {
			this.activeSince = null;
			return null;
		}
		const { list, doing } = found;
		const known = list.some((g) => g.caps.some((cap) => isKey(cap) && capDown(cap, holding)));
		// A mouse's own buttons are pressed all day: they light a cap, and bring nothing out.
		const active = holding.mods.length > 0 || known || side || doing || this.dropping !== null;
		if (!active) this.activeSince = null;
		else this.activeSince ??= now;
		const held = this.activeSince !== null && now - this.activeSince >= HOLD_MS;
		if (!host.always(hand) && !held) {
			return this.pressed ? { lead: [], hints: [this.done(this.pressed.gesture)], hand } : null;
		}

		// A modifier only just down may be on its way to a shortcut: the row waits for it.
		const settled = held || holding.mods.length === 0 ? holding : { ...holding, mods: [] };
		const { lead, hints } = pick(list, settled, held ? MOST_HELD : MOST_AT_REST);
		const pressed = this.pressed?.gesture;
		const { mods } = settled;
		const views = hints.map((g) => ({
			caps: this.caps(g, mods),
			say: g.say,
			done: pressed?.say === g.say,
		}));
		if (pressed && !views.some((v) => v.done)) views.unshift(this.done(pressed));
		if (lead.length === 0 && views.length === 0) return null;
		return { lead: lead.map((m) => this.modCap(m)), hints: views, hand };
	}

	private done(g: Gesture): HintView {
		return {
			caps: this.caps(g).map((cap) => ({ ...cap, lit: true })),
			say: g.say,
			done: true,
		};
	}

	/** `said` are the modifiers in the lead, which the gesture needs as well. */
	private caps(g: Gesture, said: readonly Mod[] = []): CapView[] {
		const mods = MODS.filter((m) => g.mods.includes(m));
		const whole = { ...g, mods: [...said, ...mods] };
		return [...mods.map((m) => this.modCap(m)), ...g.caps.map((cap) => this.capView(whole, cap))];
	}

	private modCap(mod: Mod): CapView {
		const lit = this.inputs.holding.mods.includes(mod) || this.lit.has(mod);
		return { text: modName(mod, this.host.mac), lit };
	}

	private capView(g: Gesture, cap: Cap): CapView {
		const { holding, hand } = this.inputs;
		if (!isKey(cap))
			return {
				text: actName(cap.act, hand, cap.on),
				act: cap.act,
				lit: under(g, cap, holding) || this.lit.has(cap.act),
			};
		const lit = capDown(cap, holding) || (cap.code !== undefined && this.lit.has(cap.code));
		return { text: keyName(cap, this.layout.letters), lit };
	}

	private put(view: KeysView | null): void {
		const said = JSON.stringify(view);
		if (said === this.said) return;
		this.said = said;
		this.host.show(view);
	}
}
