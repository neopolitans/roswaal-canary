/**
 * The shaders a view is compiling, for the card that says so over it. Until
 * they are built the place is grey or only partly drawn, which looked like a
 * fault on a first start, when a laptop takes some seconds over them.
 */

/** What the card says: `made` of `of` built, where they are counted, or the share built, where known. */
export interface ShadersNow {
	made: number | null;
	of: number | null;
	/** 0 to 1, or null where the renderer does not tell. */
	share: number | null;
}

/** The pipelines asked of a view's device, and those done: built, or failed. */
export class ShaderCount {
	asked = 0;
	done = 0;

	/** `make`, each call of it counted. */
	counted<D, P>(make: (desc: D) => Promise<P>): (desc: D) => Promise<P> {
		return (desc) => {
			this.asked++;
			const made = make(desc);
			const settled = () => {
				this.done++;
			};
			made.then(settled, settled);
			return made;
		};
	}

	now(): ShadersNow {
		return {
			made: this.done,
			of: this.asked,
			share: this.asked > 0 ? this.done / this.asked : null,
		};
	}
}

/** The card's words. More are asked for as the first are built, so the count is given and not a percentage. */
export function shaderWords(s: ShadersNow): string {
	if (s.of)
		return `Compiling shaders ${(s.made ?? 0).toLocaleString()} of ${s.of.toLocaleString()}`;
	if (s.share !== null) return `Compiling shaders ${Math.round(s.share * 100)}%`;
	return "Compiling shaders";
}

/** Shaders the browser kept are ready sooner than this, and nothing is said. */
const SAID_AFTER_MS = 350;
const LOOK_MS = 120;

/** Tells `say` of the shaders being compiled while they are, and null once they are done. */
export class ShaderWatch {
	private run = 0;
	private saying = false;

	constructor(
		private readonly say: (now: ShadersNow | null) => void,
		private readonly wait: (ms: number) => Promise<unknown> = (ms) =>
			new Promise((done) => setTimeout(done, ms)),
	) {}

	/**
	 * Follows one build until `ready` settles or `alive` says its view is gone.
	 * It takes the place of the one followed before, and where that one was
	 * being said, goes on saying at once.
	 */
	async follow(
		ready: Promise<unknown>,
		now: () => ShadersNow,
		alive: () => boolean,
	): Promise<void> {
		const run = ++this.run;
		let over = false;
		const end = () => {
			over = true;
		};
		ready.then(end, end);
		if (!this.saying) await this.wait(SAID_AFTER_MS);
		else await Promise.resolve();
		while (!over && run === this.run && alive()) {
			this.saying = true;
			this.say(now());
			await this.wait(LOOK_MS);
		}
		if (run !== this.run || !this.saying) return;
		this.saying = false;
		this.say(null);
	}
}
