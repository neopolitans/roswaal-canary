/**
 * A browser below Roswaal's floor, said in words in place of the page: run
 * first, before anything else is loaded. Safari 14 (macOS Big Sur's first)
 * has no BigInt64Array, which the editor's wire format reads, so the page
 * stopped at "ReferenceError: Can't find variable: BigInt64Array" (the
 * author, on a 2015 MacBook, 22 Dec 2026). Safari 15 and later, and every
 * other browser Roswaal supports (Chrome 103 and later), have it.
 */

/** Whether this browser has what Roswaal needs before anything is drawn. */
export function belowFloor(scope: { BigInt64Array?: unknown; BigUint64Array?: unknown }): boolean {
	return typeof scope.BigInt64Array !== "function" || typeof scope.BigUint64Array !== "function";
}

/** What is said in its place. */
export const FLOOR_TEXT = {
	title: "This browser is too old for Roswaal",
	body:
		"It is missing features Roswaal needs. Update Safari to version 15 or later " +
		"(on a Mac: Software Update), or open Roswaal in a current Chrome, Edge or Firefox.",
};

if (typeof window !== "undefined" && belowFloor(window as never)) {
	const root = document.getElementById("root") ?? document.body;
	const box = document.createElement("main");
	box.setAttribute("role", "alert");
	box.style.cssText =
		"max-width:32em;margin:15vh auto;padding:0 24px;font:16px/1.5 system-ui,-apple-system,sans-serif;color:#d6dae4";
	const title = document.createElement("h1");
	title.textContent = FLOOR_TEXT.title;
	title.style.cssText = "font-size:22px;margin:0 0 12px";
	const body = document.createElement("p");
	body.textContent = FLOOR_TEXT.body;
	box.append(title, body);
	document.body.style.background = "#14161c";
	root.replaceChildren(box);
	// What fails after this, as the editor's scripts load, says nothing over it.
	(window as unknown as { __roswaalBelowFloor?: boolean }).__roswaalBelowFloor = true;
}
