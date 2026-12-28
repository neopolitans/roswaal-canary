/**
 * The Content-Security-Policy every page Roswaal serves runs under.
 *
 * One policy, written once, for the two ways a page reaches somebody: the
 * daemon sends it as a header with the editor it serves, and the website --
 * the hosted editor, Node Design and the docs, on GitHub Pages, which sends no
 * headers of its own -- carries it as a `<meta>` tag in every page.
 *
 * roswaal.app and canary.roswaal.app also pass through Cloudflare, which adds
 * a Content-Security-Policy header of its own from a rule kept in Cloudflare,
 * not here. A browser enforces both, so a change here does nothing on those
 * sites until that rule is changed to match.
 *
 * What it allows is what the pages use and no more:
 *
 * - **Scripts from the site only.** No page has an inline script, an inline
 *   handler or an `eval`, so a script that got into a page some other way has
 *   nowhere to load from. On the website this matters most: the hosted editor
 *   holds write access to folders somebody chose to open.
 * - **Requests to the site, and to Roblox's API and download hosts.** The
 *   hosted editor talks to its own worker; the daemon's editor to the daemon.
 *   Only Sign in with Roblox reaches out, from the website's worker: to
 *   `apis.roblox.com` for the sign-in and assets, and to Roblox's download
 *   servers (`*.rbxcdn.com`, and `contentdelivery.roblox.com`, which asset
 *   delivery names for some meshes). Nothing else a script might gather has
 *   anywhere to go.
 * - **Styles inline as well.** CodeMirror writes its own, and the docs'
 *   pictures carry theirs in `style` attributes.
 *
 * Not for `src/core` to apply -- it only says what the policy is.
 */

const DIRECTIVES = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob:",
	"font-src 'self' data:",
	"connect-src 'self' https://apis.roblox.com https://*.rbxcdn.com https://contentdelivery.roblox.com",
	"worker-src 'self' blob:",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
];

/**
 * As a response header: the daemon's. A header can also say who may put the
 * page in a frame; `'self'`, because the editor's own windows are its pages.
 */
export const CSP_HEADER = [...DIRECTIVES, "frame-ancestors 'self'"].join("; ");

/**
 * As a header of Share View's door (`src/server/share/door.ts`), where another
 * device looks from: it asks that door and nobody else, and no page frames it.
 */
export const CSP_DOOR = [
	...DIRECTIVES.map((one) => (one.startsWith("connect-src") ? "connect-src 'self'" : one)),
	"frame-ancestors 'none'",
].join("; ");

/**
 * As a `<meta>` tag: the website's. `frame-ancestors` is left out because a
 * browser ignores it there and says so in the console; who may frame the site
 * is a header's to say, and GitHub Pages cannot send one.
 */
export const CSP_META = DIRECTIVES.join("; ");

const META_TAG = `<meta http-equiv="Content-Security-Policy" content="${CSP_META}">`;

/**
 * A page with the policy in its `<head>`, ahead of anything it governs: just
 * after the character set, which has to stay first, or else at the top of
 * the head. A page that already has it is returned as it is.
 */
export function withCspMeta(html: string): string {
	if (html.includes('http-equiv="Content-Security-Policy"')) return html;
	const charset = /<meta\s+charset=[^>]*>/i.exec(html);
	if (charset) {
		const at = charset.index + charset[0].length;
		return `${html.slice(0, at)}\n${META_TAG}${html.slice(at)}`;
	}
	const head = /<head[^>]*>/i.exec(html);
	if (!head) throw new Error("A page with no <head> has nowhere to carry its policy.");
	const at = head.index + head[0].length;
	return `${html.slice(0, at)}\n${META_TAG}${html.slice(at)}`;
}
