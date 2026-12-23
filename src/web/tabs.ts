/**
 * One tab to a kept project.
 *
 * Every tab of the website holds its own copy of the project it opened, so
 * two on the same one wrote over each other, the last to save winning. A tab
 * now holds a lock on the project it has open (the Web Locks API: the browser
 * lets go of it when the tab goes, however that happens). A second tab is
 * told, and can take the project over: the first is asked to write what it
 * has and let go.
 *
 * A tab in the background may be frozen, on an iPad above all, and answers
 * nothing. Its lock is then taken from it, and as it could still write the
 * moment it wakes, before it hears so, `kept.ts` has each project name the tab
 * that owns it, which every write checks.
 */

interface LockManagerLike {
	request(
		name: string,
		options: { ifAvailable?: boolean; steal?: boolean; signal?: AbortSignal },
		held: (lock: unknown) => unknown,
	): Promise<unknown>;
	query(): Promise<{ held?: { name?: string }[] }>;
}

const PREFIX = "roswaal-project:";
const CHANNEL = "roswaal-projects";
/** How long a tab asked to let go has to write and do it, in ms. */
const ASK_MS = 4000;

export class ProjectTabs {
	private readonly held = new Map<string, () => void>();
	private readonly channel: BroadcastChannel | null;

	constructor(
		private readonly locks: LockManagerLike | undefined,
		/** Another tab wants `id`, which this one holds: write it, and stop. */
		private readonly onAsked: (id: string) => Promise<void>,
		/** `id` was taken while this tab could not answer. */
		private readonly onTaken: (id: string) => void,
	) {
		this.channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null;
		if (this.channel)
			this.channel.onmessage = (event: MessageEvent) => {
				const id = (event.data as { ask?: unknown } | null)?.ask;
				if (typeof id !== "string" || !this.held.has(id)) return;
				void this.onAsked(id).finally(() => this.release(id));
			};
	}

	/** Holds project `id` for this tab: false where another has it, after up to `wait` ms. */
	take(id: string, wait = 0): Promise<boolean> {
		return this.request(id, wait > 0 ? { wait } : { ifAvailable: true });
	}

	/** Takes `id` over: asked for first, and then taken where no answer comes. */
	async takeOver(id: string): Promise<void> {
		this.channel?.postMessage({ ask: id });
		if (await this.take(id, ASK_MS)) return;
		if (!(await this.request(id, { steal: true })))
			throw new Error("The other tab would not let go of it.");
	}

	release(id: string): void {
		const free = this.held.get(id);
		this.held.delete(id);
		free?.();
	}

	/** The projects open in other tabs. */
	async elsewhere(): Promise<Set<string>> {
		const { held = [] } = (await this.locks?.query().catch(() => null)) ?? {};
		return new Set(
			held.flatMap(({ name }) => {
				const id = name?.startsWith(PREFIX) ? name.slice(PREFIX.length) : null;
				return id !== null && !this.held.has(id) ? [id] : [];
			}),
		);
	}

	private request(
		id: string,
		how: { ifAvailable?: boolean; steal?: boolean; wait?: number },
	): Promise<boolean> {
		// A browser without locks keeps projects as before: nobody can tell.
		if (!this.locks || this.held.has(id)) return Promise.resolve(true);
		const { wait, ...options } = how;
		const giveUp = wait === undefined ? null : new AbortController();
		const timer = giveUp && setTimeout(() => giveUp.abort(), wait);
		return new Promise((answer) => {
			this.locks
				?.request(
					PREFIX + id,
					{ ...options, ...(giveUp ? { signal: giveUp.signal } : {}) },
					(lock) => {
						if (timer) clearTimeout(timer);
						if (!lock) return answer(false);
						return new Promise<void>((free) => {
							this.held.set(id, free);
							answer(true);
						});
					},
				)
				.catch(() => {
					answer(false);
					// Rejected while held: another tab took it.
					if (this.held.delete(id)) this.onTaken(id);
				});
		});
	}
}

/** Runs `work` in one tab at a time: moving the old store must not happen twice at once. */
export async function alone<T>(
	locks: LockManagerLike | undefined,
	name: string,
	work: () => Promise<T>,
): Promise<T> {
	if (!locks) return work();
	return (await locks.request(name, {}, work)) as T;
}
