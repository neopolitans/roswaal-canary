/**
 * What a tab says when another one opened a project: a daemon has one open for
 * all of its tabs, so this one goes along.
 */

import { projectName, projectTail } from "./recents.js";

export interface Moved {
	/** The projects' folders: the one open here, and the one opened there. */
	from: string;
	to: string;
	/** Graphs and node maps, by path, whose last change came too late to be saved. */
	lost: readonly string[];
	/** The place had changes that were not saved: the daemon keeps them, as long as it runs. */
	place?: boolean;
}

export function movedWords({ from, to, lost, place }: Moved): { title: string; message: string } {
	const alike = projectName(from) === projectName(to);
	const name = (root: string) => (alike ? projectTail(root, 2) : projectName(root));
	const said = [
		`“${name(to)}” was opened in another tab or window, so this one shows it too. ` +
			`What was open here from “${name(from)}” was closed.`,
	];
	if (lost.length > 0)
		said.push(`The last change to ${lateNames(lost)} came too late to be saved.`);
	if (place)
		said.push(
			"Its place has changes that are not saved. They are there when you open it again, until Roswaal is closed.",
		);
	return { title: "Another project was opened", message: said.join(" ") };
}

/** "Main", "Main and Config", "Main, Config and 3 more". */
export function lateNames(paths: readonly string[]): string {
	const names = paths.map((path) => (path.split("/").pop() ?? path).replace(/\.\w+$/, ""));
	if (names.length > 3) return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
	return names.length < 2
		? (names[0] ?? "")
		: `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
