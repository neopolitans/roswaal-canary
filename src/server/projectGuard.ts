/**
 * Which writes are refused because they are of a project that is not open any
 * more: one rule for both hosts, the daemon (`app.ts`) and the website's
 * worker (`src/web/worker.ts`).
 */

/**
 * Deliberately changes the project, so it cannot be asked to match the old one.
 *
 * Paths are relative to the `/api` mount, because that is what `req.path` is
 * inside the middleware — spelling them in full here would match nothing and
 * quietly lock the editor out of switching projects at all.
 */
const SWITCHES_PROJECT = new Set(["/project/open", "/project/init", "/project/new"]);

/**
 * Whether this request must be refused because it belongs to another project.
 *
 * A pure decision, exported so it can be tested: what is worth pinning down is
 * which requests the guard lets through. Getting that wrong in either
 * direction is bad — too strict and the editor cannot switch projects at all,
 * too loose and the bug it exists for comes back.
 */
export function refusesRequest(
	method: string,
	routePath: string,
	claimed: string | undefined,
	open: string | null,
): boolean {
	// Reading is harmless: the worst case is showing the new project's files,
	// which is what the tab is about to be told to do anyway.
	if (method === "GET" || method === "HEAD") return false;
	// The routes whose whole job is to change the answer, and shutdown,
	// which is not about a project at all.
	if (SWITCHES_PROJECT.has(routePath) || routePath === "/shutdown") return false;
	// No claim means an older client. The guard is a safety net for a race, not
	// an authentication scheme, so it does not lock anyone out.
	if (!claimed || !open) return false;
	return claimed !== open;
}
