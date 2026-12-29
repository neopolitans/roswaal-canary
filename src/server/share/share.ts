/**
 * Share View at home: other devices of the home network look at the open
 * project from cameras of their own, and draw in its sketch where they are let.
 *
 * This holds who is there and what each may do; `door.ts` is how they reach
 * it. The page on this computer that shows the code (`src/app/share/`) is what
 * keeps all of it open: with that page closed the door is shut and every
 * device let go. The page carries messages to and from the editor's window,
 * which a server cannot reach itself, and decides nothing: what a device may
 * do is known here, and each message is held to it here (`said.ts`).
 *
 * How a device comes in: it reads a code off this computer's screen, which is
 * good for one device and two minutes. It then waits, and has been told
 * nothing yet but four digits. The same four are on this computer's screen,
 * and only a press there lets it in, to look. Drawing is another press.
 */

import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { FromView } from "../../app/secondView/messages.js";
import { NOTHING, sealed } from "../../core/shareWire.js";
import { HttpError } from "../errors.js";
import type { Door } from "./door.js";
import type { KeptCertificate } from "./keeping.js";
import type { HomeNetwork } from "./networks.js";
import type { Shown } from "./reads.js";
import { fieldsOf, fromDevice, type Header, type Speaker, TOPICS, toDevice } from "./said.js";

export const LIMITS = {
	/** Devices at once, those that wait among them. */
	devices: 6,
	/** How long a code is good for, and a device waits to be let in, in milliseconds. */
	code: 120_000,
	waits: 120_000,
	/** How long a device that was let in may be gone: a tablet laid aside, asleep. */
	away: 30 * 60_000,
	/** How long the page may be gone, as when it is loaded again. Nothing is answered meanwhile. */
	page: 5000,
	/** Messages of one device in a second, and in one go after a while of none; past that they are let go of. */
	rate: 300,
	burst: 600,
	/** How often a device may ask for all of a topic, and how many times in ten seconds it may begin anew. */
	again: 1000,
	begins: 10,
	/** How long a change waits for the one before it to be answered, and how many wait. */
	answers: 2000,
	waiting: 60,
	/** So many beats the page may leave unanswered. */
	unheard: 2,
	/** So many strangers refused from one beat to the next are somebody, or a program, that knocks; it is said for so long. */
	knocks: 40,
	knocking: 30_000,
	/** Bytes waiting for a device or for the page: over the first, what can be asked for again is left out; over the second it is let go. */
	behind: 1_000_000,
	stuck: 64_000_000,
	/** How often each is told that somebody is there. */
	beat: 4000,
} as const;

/** The little of a response this writes to. */
export interface Out {
	write(bytes: Uint8Array): unknown;
	end(): unknown;
	destroy(): unknown;
	readonly destroyed: boolean;
	readonly writableLength: number;
}

/** A stream to a device or to the page. What waits to be sent has an end: a slow one is told less, and then let go. */
export class Line {
	private ended = false;
	constructor(private readonly out: Out) {}
	get open(): boolean {
		return !this.ended && !this.out.destroyed;
	}
	/** `skips`: it may be left out while others wait, as the one it is for finds that it misses it and asks. */
	say(pieces: readonly Uint8Array[], skips = false): boolean {
		const { out } = this;
		if (!this.open || (skips && out.writableLength > LIMITS.behind)) return false;
		if (out.writableLength > LIMITS.stuck) {
			out.destroy();
			return false;
		}
		for (const piece of pieces) out.write(piece);
		return true;
	}
	end(): void {
		if (this.open) this.out.end();
		this.ended = true;
	}
}

const KINDS = ["tablet", "phone", "computer"] as const;
export type Kind = (typeof KINDS)[number];

interface Device extends Speaker {
	n: number;
	kind: Kind;
	/** Four digits, on its screen and on the computer's. */
	sign: string;
	in: boolean;
	line: Line | null;
	/** Which editor's window answers it. */
	editor: string | null;
	/** Which camera the editor calls it. */
	number: number | null;
	came: number;
	heard: number;
	/** What it may still say now, and begin; and when all of a topic was last asked for. */
	says: Allowance;
	begins: Allowance;
	again: Map<string, number>;
	/** Its changes that wait, and the one the editor has now. */
	changes: FromView[];
	change: { n: number; at: number } | null;
}

/** So many at once, and so many a second after that. */
class Allowance {
	private left: number;
	constructor(
		private readonly most: number,
		private readonly rate: number,
		private at: number,
	) {
		this.left = most;
	}
	take(now: number): boolean {
		this.left = Math.min(this.most, this.left + ((now - this.at) / 1000) * this.rate);
		this.at = now;
		if (this.left < 1) return false;
		this.left--;
		return true;
	}
}

/** What the page shows. */
export interface ShareState {
	/** Where the door is; null while it is shut. */
	at: { address: string; port: number } | null;
	code: string | null;
	certificate: Pick<KeptCertificate, "fingerprint" | "until" | "fresh"> | null;
	devices: {
		n: number;
		kind: Kind;
		sign: string;
		in: boolean;
		draws: boolean;
		number: number | null;
		here: boolean;
	}[];
	/** Something in the network asks and asks, and is refused. */
	knocks: boolean;
}

export interface ShareNeeds {
	/** Whether it is switched on: a press in Settings, and nothing else, does that. */
	isOn(): boolean;
	/** The folder of the project that is open; null for none. */
	root(): string | null;
	networks(): HomeNetwork[];
	certificate(address: string): Promise<KeptCertificate>;
	forget(): Promise<void>;
	door(share: Share, at: HomeNetwork, certificate: KeptCertificate): Promise<Door>;
	now?(): number;
}

const secret = (bytes: number) => randomBytes(bytes).toString("base64url");
/** Devices are found by this of their key, so that how long a look takes says nothing of one. */
const digest = (key: string) => createHash("sha256").update(key).digest("base64");
const refused = (status: number, why: string) => new HttpError(status, why);

export class Share {
	private page: Line | null = null;
	/** The project it is open for. */
	private root: string | null = null;
	private leaving: ReturnType<typeof setTimeout> | null = null;
	private beat: ReturnType<typeof setInterval> | null = null;
	private door: Door | null = null;
	/** Opening, closing and forgetting go one after another, so that there is one door at most and none is left. */
	private turn: Promise<unknown> = Promise.resolve();
	/** Counts how often it was closed: what was to be opened before that is not. */
	private closes = 0;
	private unheard = 0;
	private knocks = 0;
	private knockedAt = Number.NEGATIVE_INFINITY;
	private certificate: KeptCertificate | null = null;
	private code: { is: string; until: number } | null = null;
	private count = 0;
	private readonly devices = new Map<string, Device>();
	/** What each editor that a device looks at shows: two tabs may each have one. */
	private readonly shown = new Map<string, Shown>();
	private readonly now: () => number;

	constructor(private readonly needs: ShareNeeds) {
		this.now = needs.now ?? (() => Date.now());
	}

	// -- this computer's side: only the daemon's own page reaches these ----------------------------

	/** The page is there, and hears here. One at a time: the one before is told, and closes itself. */
	pageCame(line: Line): () => void {
		if (!this.needs.isOn()) throw refused(403, OFF);
		const root = this.needs.root();
		if (root === null) throw refused(409, "Open a project first.");
		this.root = root;
		if (this.leaving) clearTimeout(this.leaving);
		this.leaving = null;
		const before = this.page;
		this.page = line;
		this.unheard = 0;
		before?.say(sealed({ t: "moved" }));
		before?.end();
		this.beat ??= setInterval(this.tick, LIMITS.beat);
		this.tellPage();
		return () => {
			if (this.page !== line) return;
			this.page = null;
			this.leaving = setTimeout(() => this.close(), LIMITS.page);
		};
	}

	/** The page answered that it is there. */
	pageHere(): void {
		this.unheard = 0;
	}

	/** The project `root` is open now: with another than Share View was opened for, it closes. */
	projectIs(root: string): void {
		if (this.root !== null && this.root !== root) this.close();
	}

	private inTurn(run: () => Promise<void>): Promise<void> {
		const next = this.turn.then(run);
		this.turn = next.catch(() => undefined);
		return next;
	}

	/** Opens the door at `address`, which has to be one of this computer's own in a home network. */
	async open(address: unknown): Promise<void> {
		if (!this.needs.isOn()) throw refused(403, OFF);
		if (!this.page) throw refused(409, "Share View opens from its own page.");
		const at = this.needs.networks().find((one) => one.address === address);
		if (!at) throw refused(400, "That is no address of this computer in a home network.");
		const { closes } = this;
		// The page went, or it was closed, as it waited for its turn or was being opened.
		const isOver = () => this.closes !== closes || !this.page;
		return this.inTurn(async () => {
			if (isOver()) return;
			if (this.door?.address === at.address) return this.tellPage();
			await this.shutDoor();
			const certificate = await this.needs.certificate(at.address);
			if (isOver()) return;
			const door = await this.needs.door(this, at, certificate);
			if (isOver()) return door.close();
			this.door = door;
			this.certificate = certificate;
			this.newCode();
		});
	}

	/** Shuts it all: every device is let go, and nothing listens in the network. `why`: what the page says. */
	close(why: "closed" | "off" = "closed"): void {
		if (this.leaving) clearTimeout(this.leaving);
		if (this.beat) clearInterval(this.beat);
		this.leaving = this.beat = null;
		this.closes++;
		const shut = this.shutDoor();
		void this.inTurn(() => shut);
		this.page?.say(sealed({ t: why }));
		this.page?.end();
		this.page = this.root = null;
	}
	/** At once, but for what is still on its way out. */
	private async shutDoor(): Promise<void> {
		const { door } = this;
		for (const one of [...this.devices.values()]) this.letGo(one);
		this.door = this.code = this.certificate = null;
		this.shown.clear();
		this.knocks = 0;
		this.knockedAt = Number.NEGATIVE_INFINITY;
		await door?.close();
	}
	/** Shuts the door and throws the certificates away. */
	forget(): Promise<void> {
		this.closes++;
		const shut = this.shutDoor();
		return this.inTurn(async () => {
			await shut;
			await this.needs.forget();
			this.tellPage();
		});
	}

	newCode(): void {
		if (!this.door) return;
		this.code = { is: secret(16), until: this.now() + LIMITS.code };
		this.tellPage();
	}
	private one(n: unknown): Device {
		const found = [...this.devices.values()].find((device) => device.n === n);
		if (!found) throw refused(404, "That device is not there any more.");
		return found;
	}
	/** The press that lets it in. */
	letIn(n: unknown): void {
		const device = this.one(n);
		device.in = true;
		device.heard = this.now();
		this.greet(device);
		this.tellPage();
	}
	/** One that waits is refused; one that is in has to go. */
	remove(n: unknown): void {
		this.letGo(this.one(n));
		this.tellPage();
	}
	letDraw(n: unknown, draws: boolean): void {
		const device = this.one(n);
		if (!device.in) throw refused(409, "Let it in first.");
		device.draws = draws;
		if (!draws) device.changes = [];
		this.tellPage();
	}

	/** What the editor said, from the page: `m` where it is made anew here, `body` where it goes on as it is. */
	fromPage(value: unknown): void {
		const { header, m, body } = fieldsOf(value);
		if (body instanceof Uint8Array) return this.told(fieldsOf(header) as Header, body);
		const { view, t } = fieldsOf(m);
		for (const device of this.devices.values()) {
			if (!device.in || (view !== undefined && view !== device.view)) continue;
			const said = toDevice(m, device);
			if (!said) continue;
			if (said.t === "here") device.editor = said.editor;
			else if (said.editor !== device.editor) continue;
			if (said.t === "here" && said.number && said.number !== device.number) {
				device.number = said.number;
				this.tellPage();
			}
			device.line?.say(sealed(said));
			if (said.t === "done" && said.n === device.change?.n) this.nextChange(device);
		}
		const { editor } = fieldsOf(m);
		if (t === "closed" && typeof editor === "string") this.shown.delete(editor);
	}
	private told({ editor, view, topic, place }: Header, body: Uint8Array): void {
		if (!TOPICS.has(topic) || typeof editor !== "string") return;
		const to = [...this.devices.values()].filter(
			(one) => one.in && one.editor === editor && (view === undefined || view === one.view),
		);
		if (to.length === 0) return;
		if (topic === "place") this.shows(editor, place);
		for (const { line } of to) line?.say([lengthOf(body), body], true);
	}
	/** Which place the editor shows: the only one a device may ask about. */
	private shows(editor: string, value: unknown): void {
		const { stamp, model } = fieldsOf(value);
		if (typeof stamp !== "string") this.shown.delete(editor);
		else this.shown.set(editor, { stamp, model: typeof model === "string" ? model : null });
	}

	private tellPage(): void {
		this.page?.say(sealed({ t: "state", state: this.state() }));
	}
	state(): ShareState {
		const { door, certificate: kept, code } = this;
		return {
			at: door && { address: door.address, port: door.port },
			code: code?.is ?? null,
			certificate: kept && {
				...{ fingerprint: kept.fingerprint, until: kept.until, fresh: kept.fresh },
			},
			devices: [...this.devices.values()].map(({ n, kind, sign, in: is, draws, number, line }) => ({
				...{ n, kind, sign, in: is, draws, number, here: line?.open === true },
			})),
			knocks: this.now() - this.knockedAt < LIMITS.knocking,
		};
	}

	// -- a device's side: `door.ts` calls these ------------------------------------------------------

	/**
	 * Takes the code, once: answers the device's key and its digits, and
	 * nothing of the project. Wrong ones do nothing to it, however many: with
	 * 128 bits and two minutes there is no guessing, and a program that tries
	 * every door in the network must not shut this one to a device with the code.
	 */
	join(given: unknown, kind: unknown): { key: string; sign: string } {
		const now = this.now();
		const { code } = this;
		if (!this.page || !code) throw refused(403, OLD);
		const [is, own] = [Buffer.from(typeof given === "string" ? given : ""), Buffer.from(code.is)];
		if (is.length !== own.length || !timingSafeEqual(is, own) || code.until <= now)
			throw refused(403, OLD);
		if (this.devices.size >= LIMITS.devices)
			throw refused(409, `${LIMITS.devices} devices are here already. Let one go first.`);
		const key = secret(32);
		const id = randomBytes(9).toString("hex");
		const device: Device = {
			...{ n: ++this.count, sign: this.freeSign(), in: false, draws: false },
			kind: KINDS.find((one) => one === kind) ?? "computer",
			// Of its own page, once that says it is there; no window of the editor's has such a name.
			...{
				view: "",
				as: `share-${id}`,
				line: null,
				editor: null,
				number: null,
				came: now,
				heard: now,
			},
			says: new Allowance(LIMITS.burst, LIMITS.rate, now),
			begins: new Allowance(LIMITS.begins, LIMITS.begins / 10, now),
			again: new Map(),
			...{ changes: [], change: null },
		};
		this.devices.set(digest(key), device);
		this.newCode();
		return { key, sign: device.sign };
	}
	private freeSign(): string {
		const taken = new Set([...this.devices.values()].map(({ sign }) => sign));
		for (;;) {
			const sign = String(randomInt(10_000)).padStart(4, "0");
			if (!taken.has(sign)) return sign;
		}
	}

	/** Whose key it is; null for nobody's. Nobody is anybody while the page is gone. */
	whose(key: unknown): Device | null {
		if (!this.page || typeof key !== "string") return null;
		const device = this.devices.get(digest(key)) ?? null;
		if (device) device.heard = this.now();
		return device;
	}
	/** Whether that key is good once the page is back, as when it is being loaded again. */
	knows(key: unknown): boolean {
		return typeof key === "string" && this.devices.has(digest(key));
	}

	/** A page of a device's is told everything as it begins: not without end. */
	mayBegin(device: Device): boolean {
		return device.begins.take(this.now());
	}
	/** A stranger was refused. */
	knocked(): void {
		this.knocks++;
	}

	/** A device hears here, from the page of its that `page` names. Its page before that is no more. */
	deviceCame(device: Device, page: string, line: Line): () => void {
		const view = `${device.as}-${page}`;
		if (device.view !== view) {
			this.sayAway(device);
			device.view = view;
			device.number = device.editor = null;
		}
		const before = device.line;
		device.line = line;
		before?.end();
		this.greet(device);
		this.tellPage();
		return () => {
			if (device.line !== line) return;
			device.line = null;
			device.heard = this.now();
			this.tellPage();
		};
	}
	private greet(device: Device): void {
		device.line?.say(
			sealed(device.in ? { t: "in", view: device.view } : { t: "waits", sign: device.sign }),
		);
	}
	/** What a device said, held to what it may, and on to the editor's page. */
	fromDevice(device: Device, value: unknown): void {
		const root = this.needs.root();
		if (!device.in || !device.view || root === null) return;
		const now = this.now();
		// It notices what it misses, and says it again.
		if (!device.says.take(now)) return;
		const said = fromDevice(value, device, root);
		if (!said) return;
		// The editor takes one that names another for one that left, and greets it anew: that costs all there is.
		if (said.t === "look" && said.editor !== null && said.editor !== device.editor) return;
		if (said.t === "act" && fieldsOf(said.act).kind === "change") {
			if (device.changes.length < LIMITS.waiting) device.changes.push(said);
			if (!device.change || now - device.change.at > LIMITS.answers) this.nextChange(device);
			return;
		}
		if (said.t === "again") {
			if (now - (device.again.get(said.topic) ?? 0) < LIMITS.again) return;
			device.again.set(said.topic, now);
		}
		// A camera's next place makes up for one left out, and so does a line under way.
		const skips = said.t === "seen" || (said.t === "act" && fieldsOf(said.act).kind === "hand");
		this.page?.say(sealed({ t: "said", m: said }), skips);
	}
	/** One at a time: the next as the editor has answered the last. */
	private nextChange(device: Device): void {
		const next = device.changes.shift();
		device.change = next?.t === "act" ? { n: next.n, at: this.now() } : null;
		if (next) this.page?.say(sealed({ t: "said", m: next }));
	}
	/** It is done here, and says so. */
	leave(device: Device): void {
		this.letGo(device);
		this.tellPage();
	}
	/** What it may ask about; null while the editor shows nothing. */
	shownTo(device: Device): Shown | null {
		return (device.in && device.editor && this.shown.get(device.editor)) || null;
	}

	private letGo(device: Device): void {
		for (const [key, one] of this.devices) if (one === device) this.devices.delete(key);
		this.sayAway(device);
		device.in = device.draws = false;
		device.line?.say(sealed({ t: "bye" }));
		device.line?.end();
		device.line = null;
		device.changes = [];
		this.door?.cutOff(device);
	}
	private sayAway({ view }: Device): void {
		if (view) this.page?.say(sealed({ t: "said", m: { t: "away", view } }));
	}

	private tick = (): void => {
		// Another Roswaal of this computer may have switched it off.
		if (!this.needs.isOn()) return this.close("off");
		if (++this.unheard > LIMITS.unheard + 1) return this.close();
		this.page?.say(sealed({ t: "there" }));
		const now = this.now();
		const gone = [...this.devices.values()].filter(
			({ in: is, line, came, heard }) =>
				(!is && now - came > LIMITS.waits) || (!line && now - heard > LIMITS.away),
		);
		for (const one of gone) this.letGo(one);
		const knocked = this.knockedAt;
		if (this.knocks > LIMITS.knocks) this.knockedAt = now;
		this.knocks = 0;
		const says = now - knocked < LIMITS.knocking + LIMITS.beat || knocked !== this.knockedAt;
		if (this.code && this.code.until <= now) this.newCode();
		else if (gone.length > 0 || says) this.tellPage();
		for (const { line } of this.devices.values()) line?.say([NOTHING], true);
	};
}

const OFF = "Share View is switched off. It is switched on in Settings.";
const OLD = "That code was used already, or is old. Scan the one on the computer's screen now.";
const lengthOf = (body: Uint8Array): Uint8Array => {
	const length = new Uint8Array(4);
	new DataView(length.buffer).setUint32(0, body.byteLength, true);
	return length;
};

export type { Device };
