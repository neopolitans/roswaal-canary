/**
 * Which versions of the place are the same place.
 *
 * A version is named by its bytes (its stamp), and an undo that puts every
 * value back may write other bytes than the place had: a chunk pressed by
 * another writer. The history knows the two are one place, and says so here,
 * so what the 3D view kept of the first shows the second. A change not
 * answered yet has no stamp: it is named meanwhile (`newVersion`), and the
 * two names joined once it has.
 */

const above = new Map<string, string>();
/** Past this many names all are forgotten: versions are then told apart, and nothing is shown early for them. */
const NAMES_HELD = 4096;
let made = 0;

function top(name: string): string {
	let at = name;
	for (let up = above.get(at); up !== undefined; up = above.get(at)) at = up;
	// Shorter for the next asking.
	if (at !== name) above.set(name, at);
	return at;
}

/** A name for a version not answered yet. No stamp is like it. */
export function newVersion(): string {
	return `#${++made}`;
}

/** `a` and `b` are the same place. */
export function joinVersions(a: string, b: string): void {
	const [from, to] = [top(a), top(b)];
	if (from === to) return;
	if (above.size >= NAMES_HELD) above.clear();
	above.set(from, to);
}

export function sameVersion(a: string, b: string): boolean {
	return a === b || top(a) === top(b);
}

/** What a step does, by the versions: the place it is taken at, and the place it leaves. */
export interface StepVersions {
	at: string;
	to: string;
}
