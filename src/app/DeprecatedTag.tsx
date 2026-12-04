/**
 * The tag a deprecated member carries wherever one is listed: the node menu,
 * the node picker, the Inspector's event, call and property lists, and the
 * code editor's completions. Its word, its class and its markup are here so
 * every list says and draws the same; how a list ranks or strikes through a
 * deprecated row is that list's own.
 */

import { cx } from "./cx.js";

/** The word on the tag, beside the struck-through name. */
export const DEPRECATED_TAG = "Deprecated";

/**
 * The tag's class. Prefixed, never a bare `deprecated`: drawn by one rule in
 * `theme.css`, and by `luauTheme.ts` inside the completion list, which builds
 * its rows itself and takes the word and the class from here.
 */
export const DEPRECATED_TAG_CLASS = "member-tag--deprecated";

export interface DeprecatedTagProps {
	/** On a row whose trailing marks are `.hint`s, to sit among them at its right. */
	hint?: boolean;
}

export function DeprecatedTag({ hint }: DeprecatedTagProps) {
	return <span className={cx(hint && "hint", DEPRECATED_TAG_CLASS)}>{DEPRECATED_TAG}</span>;
}
