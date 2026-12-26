/**
 * What Studio lets be made, deleted, moved and duplicated in a place, learnt by
 * asking it to make every class there is under every kind of parent. Apart
 * from `instances.ts`, which writes the change, so the editor can say why an
 * entry is off without bundling the place writers.
 */

import { isSubclassOf } from "../roblox.js";
import { ENGINE } from "../robloxEngine.js";

/**
 * Classes the catalogue lets be made that Studio would not put in a place:
 * refused, or made and never saved. Found by making one of every class.
 */
const NOT_IN_PLACES = new Set([
	"AdvancedDragger",
	"AudioSearchParams",
	"CustomLog",
	"DataStoreGetOptions",
	"DataStoreIncrementOptions",
	"DataStoreOptions",
	"DataStoreSetOptions",
	"Dragger",
	"ExperienceInviteOptions",
	"GetTextBoundsParams",
	"Player",
	"PluginAction",
	"PluginCapabilities",
	"StandalonePluginScripts",
]);

/** Classes Studio puts only under certain parents, and those parents. */
const PARENTS: readonly [string, readonly string[]][] = [
	["BaseWrap", ["MeshPart"]],
	["Bone", ["BasePart", "Bone"]],
	["Animator", ["Humanoid", "AnimationController"]],
	["AdPortal", ["Part"]],
];

/** Why an instance of `className` cannot be made in a place, or undefined if it can. */
export function classProblem(className: string): string | undefined {
	const known = ENGINE.classes[className];
	if (!known) return `Roswaal does not know the class ${className} yet`;
	const tags = known.tags ?? [];
	if (tags.includes("Service")) return `${className} is a service, and a place has one`;
	if (tags.includes("NotCreatable") || NOT_IN_PLACES.has(className))
		return `A ${className} cannot be added to a place`;
	return undefined;
}

/** The classes an instance can be made of, not counting deprecated ones, by name. */
export function addableClasses(): string[] {
	return Object.keys(ENGINE.classes)
		.filter((name) => !classProblem(name) && !ENGINE.classes[name].deprecated)
		.sort();
}

/** Why an instance of `className` cannot go in a `parentClass`, or undefined if it can. */
export function parentProblem(className: string, parentClass: string): string | undefined {
	for (const [base, parents] of PARENTS)
		if (isSubclassOf(className, base) && !parents.some((p) => isSubclassOf(parentClass, p)))
			return `A ${className} goes in a ${parents.join(" or ")}`;
	return undefined;
}

/**
 * Why an instance of `className` cannot be deleted, moved or duplicated, or
 * undefined if it can. `topLevel` is for one at the top of the place.
 */
export function targetProblem(className: string, topLevel: boolean): string | undefined {
	if (topLevel) return "A service stays where it is";
	if (!ENGINE.classes[className]) return `Roswaal does not know the class ${className} yet`;
	if (classProblem(className)) return `A ${className} stays where it is`;
	return undefined;
}

/**
 * Why an instance of `className`, directly in a `parentClass`, cannot be put
 * in a new group, or undefined if it can: what cannot be moved, Workspace's own
 * Camera (`ownCamera`, dom.ts's `defaultCamera`), and an Attachment in a part,
 * whose place is measured from that part.
 */
export function groupedProblem(
	className: string,
	topLevel: boolean,
	parentClass: string,
	ownCamera: boolean,
): string | undefined {
	const problem = targetProblem(className, topLevel);
	if (problem) return problem;
	if (ownCamera) return "Workspace's own Camera stays where it is";
	if (isSubclassOf(className, "Attachment") && isSubclassOf(parentClass, "BasePart"))
		return `${/^[AEIOU]/.test(className) ? "An" : "A"} ${className} stays in its part`;
	return undefined;
}

/** The longest name Studio gives an instance. */
export const LONGEST_NAME = 100;

/**
 * The name a new instance takes among `siblings` where repeated names are
 * numbered: `name` itself while no sibling has it, and otherwise `name` with
 * the lowest free number at its end, from 2 ("Part", "Part2", "Part3"). A
 * name that ends in digits carries on from them, at their width ("Part2"
 * gives "Part3", "Door01" gives "Door02"). Names are told apart as Roblox
 * tells them, by case too.
 *
 * `name` as it is where the numbered one would be longer than a name may be,
 * or its digits are more than a number holds exactly.
 */
export function nextFreeName(name: string, siblings: Iterable<string>): string {
	const taken = new Set(siblings);
	if (!taken.has(name)) return name;
	const digits = /\d+$/.exec(name)?.[0] ?? "";
	if (digits.length > 15) return name;
	const stem = name.slice(0, name.length - digits.length);
	for (let n = digits ? Number(digits) + 1 : 2; ; n++) {
		const numbered = stem + String(n).padStart(digits.length, "0");
		if (numbered.length > LONGEST_NAME) return name;
		if (!taken.has(numbered)) return numbered;
	}
}
