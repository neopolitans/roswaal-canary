/**
 * What a place's sketch is called to second views, which may be on another
 * device: a name made up for it, that says nothing of the folder it is in, not
 * even to one who guesses the folder and tries whether it fits. This browser
 * keeps it, so that a line drawn as the editor's window was loaded again still
 * finds its sketch.
 */

const KEY = "roswaal.sketchNames";
const MOST = 100;
const names = new Map<string, string>();

function kept(): Record<string, string> {
	try {
		const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
		return typeof all === "object" && all !== null ? (all as Record<string, string>) : {};
	} catch {
		return {};
	}
}

/** `of`: the project's folder and the file. */
export function toldName(of: string): string {
	const known = names.get(of);
	if (known) return known;
	const all = Object.entries(kept());
	const own = all.find(([key]) => key === of)?.[1];
	const name =
		typeof own === "string" && /^[0-9a-f]{32}$/.test(own)
			? own
			: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
					byte.toString(16).padStart(2, "0"),
				).join("");
	names.set(of, name);
	try {
		const others = all.filter(([key]) => key !== of).slice(1 - MOST);
		localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...others, [of, name]])));
	} catch {
		// It is then its name for as long as this window is there.
	}
	return name;
}

/** The project at `root` is gone, and another there now: its sketches have other names, or a line a second view still has of the old one would go into them. */
export function forgetTold(root: string): void {
	const its = (of: string) => of.startsWith(`${root}|`);
	for (const of of [...names.keys()]) if (its(of)) names.delete(of);
	try {
		const others = Object.entries(kept()).filter(([of]) => !its(of));
		localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(others)));
	} catch {
		// Storage that refuses has kept none.
	}
}
