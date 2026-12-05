/**
 * "Remove from the place…", in the Export menu: the question it asks about the
 * scripts an export reports as left in the place, and what the answer comes to;
 * and what a Delete in the project says of the scripts it will leave there.
 *
 * Apart from the menu so it can be read without drawing it. The removing is
 * the host's (`POST /place/remove-left`), which takes nothing it did not list.
 */

import type { LeftRow } from "../core/rbx/placeExport.js";
import type { DialogRequest, FormAnswers } from "./Dialog.jsx";

const s = (n: number) => (n === 1 ? "" : "s");

/**
 * The question "Remove from the place…" asks: every script the place still has
 * for a file the project no longer does, by where it is in the place, each to
 * be removed unless switched to Keep. The count and the button follow the
 * switches, and with every one kept there is nothing to confirm.
 */
export function removeLeftRequest(file: string, left: readonly LeftRow[]): DialogRequest {
	const total = `${left.length} script${s(left.length)} with no file now`;
	return {
		kind: "form",
		icon: "remove",
		danger: true,
		title: `Remove from ${file}?`,
		subtitle: total,
		message: "Only these are removed. Nothing else in the place is touched.",
		points: [
			`They go at once and reach ${file} when you save the place. Each removal can be undone.`,
		],
		fields: left.map((row, i) => {
			const from = `From ${row.file}.`;
			const above = row.under === undefined ? undefined : left[row.under];
			return {
				id: String(i),
				kind: "check" as const,
				label: row.path.join("."),
				value: true,
				states: { on: "Remove", off: "Keep" },
				help: above
					? `${from} Inside ${above.path.at(-1)}: it goes if that does.`
					: row.inside > 0
						? `${from} The ${row.inside === 1 ? "instance" : `${row.inside} instances`} inside it ${row.inside === 1 ? "goes" : "go"} too.`
						: from,
			};
		}),
		confirmLabel: "Remove",
		live: (answers) => {
			const n = removeLeftChosen(left, answers).chosen.length;
			const kept = left.length - n;
			return {
				subtitle: kept > 0 ? `${total} · ${kept} kept` : total,
				confirmLabel: n > 0 ? `Remove ${n} script${s(n)}` : "Remove",
				ready: n > 0,
			};
		},
	};
}

/**
 * What a Delete's confirm says when what it deletes wrote scripts in the
 * project's place (`file`): they are not taken with it. Undefined when none.
 */
export function staysInPlace(
	file: string,
	scripts: readonly (readonly string[])[],
): string | undefined {
	if (scripts.length === 0) return undefined;
	const who =
		scripts.length === 1
			? `Its script ${scripts[0].join(".")} stays`
			: `Their ${scripts.length} scripts stay`;
	return `${who} in ${file} until removed with Remove from the place… in Export.`;
}

/** The rows of `left` switched to Remove in `answer`, and the deletions they come to: one for each not inside another. */
export function removeLeftChosen(
	left: readonly LeftRow[],
	answer: FormAnswers,
): { chosen: LeftRow[]; tops: LeftRow[] } {
	const on = (i: number) => answer[String(i)] === true;
	const chosen = left.filter((_, i) => on(i));
	const tops = left.filter((row, i) => {
		if (!on(i)) return false;
		for (let up = row.under; up !== undefined; up = left[up]?.under) if (on(up)) return false;
		return true;
	});
	return { chosen, tops };
}
