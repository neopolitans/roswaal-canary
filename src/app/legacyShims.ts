/**
 * `:has()` and container queries, for Chrome 103: the browser a Chromebook
 * past its last update keeps. Neither exists there.
 *
 * The build copies every rule that uses one into an `@supports not` block,
 * with a class in its place (`src/build/legacyCss.ts`): `.has-N` on the element
 * the `:has()` was about, `.cq-N` on a container whose width meets query N. It
 * leaves the lists of both in the stylesheet, as base64 JSON in
 * `--roswaal-has` and `--roswaal-cq`, which only a browser lacking the feature
 * ever sees. This sets the classes. A browser with both does nothing here.
 */

interface HasEntry {
	/** The compound the `:has()` was on, without it: which elements to test. */
	c: string;
	/** The `:has()`'s argument: relative selectors. */
	r: string;
}
interface Containers {
	containers: { n: string; s: string }[];
	queries: { n: string; q: "min" | "max"; w: number }[];
}

const PROBE = "data-has-probe";

function readList<T>(prop: string): T | null {
	const raw = getComputedStyle(document.documentElement).getPropertyValue(prop).trim();
	if (!raw) return null;
	try {
		const text = atob(raw.replace(/^["']|["']$/g, ""));
		return JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (c) => c.charCodeAt(0)))) as T;
	} catch {
		return null;
	}
}

function splitTop(list: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < list.length; i++) {
		const c = list[i];
		if (c === "(" || c === "[") depth++;
		else if (c === ")" || c === "]") depth--;
		else if (c === "," && depth === 0) {
			out.push(list.slice(start, i).trim());
			start = i + 1;
		}
	}
	out.push(list.slice(start).trim());
	return out.filter((s) => s !== "");
}

function safeAll(selector: string): Element[] {
	try {
		return [...document.querySelectorAll(selector)];
	} catch {
		return [];
	}
}

function installHas(entries: HasEntry[]): void {
	// A relative selector, `> .x` or `+ .y` or `.z`, read from the element: the
	// element is marked, and the document asked for what follows the mark.
	const tests = entries.map((e) => splitTop(e.r).map((part) => `[${PROBE}] ${part}`));
	const observer = new MutationObserver(schedule);
	const watch = () =>
		observer.observe(document.documentElement, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["class", "hidden", "open", "checked", "data-detent", "disabled"],
		});
	let queued = false;
	function schedule() {
		if (queued) return;
		queued = true;
		requestAnimationFrame(run);
	}
	function run() {
		queued = false;
		observer.disconnect();
		entries.forEach((entry, i) => {
			const name = `has-${i}`;
			const on = new Set<Element>();
			for (const el of safeAll(entry.c)) {
				el.setAttribute(PROBE, "");
				try {
					if (tests[i].some((t) => document.querySelector(t) !== null)) on.add(el);
				} catch {
					// A selector Chrome 103 cannot read: leave it off.
				}
				el.removeAttribute(PROBE);
			}
			for (const el of safeAll(`.${name}`)) if (!on.has(el)) el.classList.remove(name);
			for (const el of on) if (!el.classList.contains(name)) el.classList.add(name);
		});
		observer.takeRecords();
		watch();
	}
	// :checked moves no attribute.
	document.addEventListener("change", schedule, true);
	watch();
	run();
}

function installContainers({ containers, queries }: Containers): void {
	const watched = new WeakSet<Element>();
	const nameOf = new WeakMap<Element, string>();
	const resize = new ResizeObserver((records) => {
		for (const record of records) {
			const el = record.target;
			const width = record.contentRect.width;
			const name = nameOf.get(el) ?? "";
			queries.forEach((q, i) => {
				// An unnamed query asks the nearest container, whatever its name.
				const applies = q.n === "" || q.n === name;
				const meets = q.q === "min" ? width >= q.w : width <= q.w;
				el.classList.toggle(`cq-${i}`, applies && meets);
			});
		}
	});
	const scan = () => {
		for (const { n, s } of containers) {
			for (const el of safeAll(s)) {
				if (watched.has(el)) continue;
				watched.add(el);
				nameOf.set(el, n);
				resize.observe(el);
			}
		}
	};
	let queued = false;
	new MutationObserver(() => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			scan();
		});
	}).observe(document.documentElement, { subtree: true, childList: true });
	scan();
}

/** Sets the classes Chrome 103's fallbacks read; does nothing where they are not needed. */
export function installLegacyShims(): void {
	if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return;
	const noHas = !CSS.supports("selector(:has(a))");
	const noContainers = !CSS.supports("container-type: inline-size");
	if (!noHas && !noContainers) return;
	const start = () => {
		const has = noHas ? readList<HasEntry[]>("--roswaal-has") : null;
		const cq = noContainers ? readList<Containers>("--roswaal-cq") : null;
		if ((noHas && !has) || (noContainers && !cq)) return false;
		if (has) installHas(has);
		if (cq) installContainers(cq);
		return true;
	};
	// The stylesheet may still be loading when this runs.
	if (!start()) window.addEventListener("load", () => start(), { once: true });
}
