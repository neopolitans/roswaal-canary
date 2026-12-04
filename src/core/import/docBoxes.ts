/**
 * A Moonwave comment in an imported file, as a Doc comment.
 *
 * Import draws a comment box around the statement each comment sits above. A
 * Moonwave comment above a declaration a Doc comment can document -- a
 * function, a type -- becomes that Doc comment: the same box, its description
 * as its text and its tags as the `doc` record, read by `readDocText`.
 *
 * ## Only when nothing is lost
 *
 * A Doc comment writes its Moonwave from the graph: the parameters and their
 * types are the function's, `@within` is always there, unknown tags have no
 * field to live in. So the comment is written back the way the compiler would
 * write it, here, and compared with what the file said. Where the two say the
 * same thing it is a Doc comment; where they do not -- a `@param` whose type
 * is not the function's, a tag the record has no place for, a comment with no
 * tags at all -- it stays the plain comment it would have been, and comes
 * back character for character.
 *
 * "The same thing" allows what Moonwave does not read: the order of the tags,
 * the spacing inside one, a blank line between the description and the tags.
 * It also allows a `@within` the file left for Moonwave to work out from
 * `function Class.name()`, which a Doc comment writes out. Verbatim allows
 * none of it: there a comment is a Doc comment only if it comes back exactly
 * as written.
 */

import { docSubject, docText, readDocText, tidyDoc } from "../docComments.js";
import type { Registry } from "../nodes/index.js";
import type { Comment, NodeScript } from "../schema.js";

/** What import knows of a comment that may be Moonwave, beyond its text. */
export interface MoonwaveHint {
	/** The class Moonwave files it under unasked: `Rig` of `function Rig.need()`. */
	within?: string;
}

const isTag = (line: string) => /^(@[A-Za-z_]|\.[A-Za-z_])/.test(line.trim());

/**
 * A comment's text as its description and its tag lines, or undefined when
 * prose follows a tag: a Doc comment writes its description first, and a
 * line moved from under a tag may have been about that tag.
 */
function shapeOf(text: string): { description: string; tags: string[] } | undefined {
	const lines = text.split("\n").map((line) => line.trimEnd());
	const first = lines.findIndex(isTag);
	const head = first < 0 ? lines : lines.slice(0, first);
	const rest = first < 0 ? [] : lines.slice(first).filter((line) => line.trim() !== "");
	if (rest.some((line) => !isTag(line))) return undefined;
	while (head[0]?.trim() === "") head.shift();
	while (head.at(-1)?.trim() === "") head.pop();
	return {
		description: head.join("\n"),
		tags: rest.map((line) => line.trim().replace(/\s+/g, " ")),
	};
}

/**
 * The comment as a Doc comment, if written back it says what the file said;
 * undefined to leave it the plain comment it is.
 *
 * `comment` is the box as drawn, in `script` as laid out: what it documents
 * is read off the canvas, as the compiler will read it.
 */
export function moonwaveDoc(
	script: NodeScript,
	registry: Registry,
	comment: Comment,
	hint: MoonwaveHint,
	exact: boolean,
): Comment | undefined {
	// `readDocText` reads a line's own `--` as a comment mark and drops it.
	if (/^\s*--/m.test(comment.text)) return undefined;
	const said = shapeOf(comment.text);
	// With no tags there is no record to keep, and a plain comment says it all.
	if (!said || said.tags.length === 0) return undefined;

	const { doc } = readDocText(comment.text);
	const expected = [...said.tags];
	if (!exact && doc.within === undefined && hint.within) {
		doc.within = hint.within;
		expected.push(`@within ${hint.within}`);
	}
	// The module's own name is what a Doc comment files under unasked.
	if (doc.within === script.name) delete doc.within;
	const made: Comment = { ...comment, text: said.description, doc: tidyDoc(doc) };

	const subject = docSubject(script, registry, made, script.name);
	if (subject.kind === "none" || subject.kind === "several") return undefined;
	const written = docText(made, subject, script.name);
	if (exact) {
		const asWritten = comment.text
			.split("\n")
			.map((line) => line.trimEnd())
			.join("\n");
		return written === asWritten ? made : undefined;
	}
	const back = shapeOf(written);
	if (!back || back.description !== said.description) return undefined;
	const a = [...expected].sort();
	const b = [...back.tags].sort();
	return a.length === b.length && a.every((line, i) => line === b[i]) ? made : undefined;
}

/**
 * How tall a Doc comment's head draws at a box's width, for the room left
 * above the row it heads: its bar, a line of chips, and a row for each
 * parameter, return or field. An estimate of the editor's own layout, on the
 * generous side, as `titleHeight` is.
 */
export function docHeadHeight(
	script: NodeScript,
	registry: Registry,
	comment: Comment,
	pad: number,
): number {
	const subject = docSubject(script, registry, comment, script.name);
	const doc = comment.doc ?? {};
	const rows =
		subject.kind === "function"
			? subject.params.length + subject.returns.length
			: subject.kind === "interface"
				? subject.fields.length
				: 0;
	// The chips, near enough: one for most tags, at 6.5px a character.
	const chips = [
		subject.kind === "class" || subject.kind === "interface" || subject.kind === "type"
			? `@${subject.kind} ${subject.name}`
			: "",
		doc.within ? `@within ${doc.within}` : "",
		doc.realms?.length ? doc.realms.join(" and ") : "",
		doc.errors?.length ? "2 errors" : "",
		doc.yields ? "Yields" : "",
		doc.since ? `Since ${doc.since}` : "",
		doc.deprecated ? "Deprecated" : "",
		doc.private ? "Private" : "",
		doc.ignore ? "Ignored" : "",
		doc.unreleased ? "Unreleased" : "",
		...(doc.tags ?? []),
	].filter((chip) => chip !== "");
	const across = Math.max(80, comment.w - 16);
	const run = chips.reduce((sum, chip) => sum + chip.length * 6.5 + 16, 0);
	const chipLines = chips.length > 0 ? Math.ceil(run / across) : 0;
	const bar = 26;
	const canvas = 14 + chipLines * 21 + (rows > 0 ? 4 + rows * 23 : 0);
	return bar + canvas + pad;
}
