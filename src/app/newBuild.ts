/**
 * The website, updated while a copy of it was open or kept by the browser.
 *
 * Each build names its files by their contents and a deploy replaces them
 * (`staleBuild.ts`). An iPad puts a tab away and later loads it again from
 * what Safari kept: the page of an old build, whose storage worker the site
 * no longer has. With nothing to ask for its projects, it showed the start
 * page of an installed Roswaal, where nothing works on a website (the author,
 * 24 Dec 2026). It is the projects gallery instead, and a banner says to
 * refresh, there and over the editor of a page left open across a deploy.
 *
 * The site says which build it is in `build.json`, written by the build
 * (`vite.web.config.ts`): the names of its scripts. A page that names one not
 * among them is of another build. Parts a deploy left alone keep their names,
 * so it is any missing that tells, not any found.
 */

import { useSyncExternalStore } from "react";

/**
 * `updated`: the site has another build. `broken`: part of this page did not
 * load, and it is not known that the site has another.
 */
export interface PageState {
	updated: boolean;
	broken: boolean;
}

let state: PageState = { updated: false, broken: false };
const listeners = new Set<() => void>();

function set(next: Partial<PageState>): void {
	const to = { ...state, ...next };
	if (to.updated === state.updated && to.broken === state.broken) return;
	state = to;
	for (const listener of [...listeners]) listener();
}

export function usePageState(): PageState {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => state,
		() => state,
	);
}

const nameOf = (address: string) => address.split(/[?#]/)[0].split("/").pop() ?? "";

/** Whether the site's `build.json` is of another build than the page whose scripts are `own`. False where either does not say. */
export function isOtherBuild(own: readonly string[], build: unknown): boolean {
	const scripts = (build as { scripts?: unknown } | null)?.scripts;
	if (!Array.isArray(scripts) || scripts.length === 0) return false;
	const there = new Set(scripts.flatMap((one) => (typeof one === "string" ? [nameOf(one)] : [])));
	return own.some((one) => !there.has(nameOf(one)));
}

/** What the banner says, or null for no banner. */
export function pageStateText({ updated, broken }: PageState): string | null {
	if (updated)
		return broken
			? "Roswaal was updated. Refresh the page for the latest version and your projects."
			: "Roswaal was updated. Refresh the page for the latest version.";
	return broken
		? "Part of Roswaal did not load. Check your connection, then refresh the page for your projects."
		: null;
}

/** Asked again no sooner than this, in ms: coming back to a tab asks each time. */
const ASK_EVERY = 60_000;
let askedAt = Number.NEGATIVE_INFINITY;

/** Asks the site which build it has. Offline, or on a site that does not say, nothing changes. */
export async function checkBuild(now = Date.now()): Promise<void> {
	if (state.updated || now - askedAt < ASK_EVERY) return;
	askedAt = now;
	const own = [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].map(
		(script) => script.src,
	);
	try {
		const answer = await fetch(`${import.meta.env.BASE_URL}build.json`, { cache: "no-store" });
		if (answer.ok && isOtherBuild(own, await answer.json())) set({ updated: true });
	} catch {
		// Not reached, or not one: asked again another time.
	}
}

/** Watches for another build: now, and each time the tab is come back to. The website's alone. */
export function watchBuild(): void {
	void checkBuild();
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") void checkBuild();
	});
}

/** The storage worker did not load, so no project can be reached from this page. */
export function pageBroken(): void {
	set({ broken: true });
	askedAt = Number.NEGATIVE_INFINITY;
	void checkBuild();
}

let before: (() => Promise<boolean>) | null = null;

/** What to finish before a refresh: false to stay. The editor's, while there is one. */
export function beforeRefresh(finish: (() => Promise<boolean>) | null): void {
	before = finish;
}

export async function refreshPage(): Promise<void> {
	if (before && !(await before())) return;
	location.reload();
}
