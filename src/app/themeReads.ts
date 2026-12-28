/**
 * What is said of a theme's colours as they are picked: how well each can be
 * read where it is used, and which wires are lost on the graph. Said, and
 * mended at a press; never held to.
 */

import { readableOn } from "../core/oklab.js";
import type { AnyRole, Palette } from "../core/ownTheme.js";
import { contrast } from "../core/theme.js";
import { pinColor } from "./palette.js";

/** What a colour is read on, and how much it needs there: WCAG's numbers for text, and for what is only seen. */
const READ_ON: Partial<Record<AnyRole, { on: readonly AnyRole[]; needs: number }>> = {
	text: { on: ["input", "nodeBody", "panel", "app"], needs: 4.5 },
	subText: { on: ["input", "nodeBody", "panel", "app"], needs: 4.5 },
	dimText: { on: ["input", "panel"], needs: 3 },
	accent: { on: ["panel", "input"], needs: 3 },
	danger: { on: ["panel"], needs: 3 },
	warning: { on: ["panel"], needs: 3 },
	ok: { on: ["panel"], needs: 3 },
	select: { on: ["canvas"], needs: 3 },
	wireExec: { on: ["canvas"], needs: 3 },
	"code.comment": { on: ["input"], needs: 3 },
};
const CODE = { on: ["input"] as const, needs: 4.5 };

export interface Reading {
	/** To 1. */
	ratio: number;
	/** The role it is read worst on. */
	on: AnyRole;
	needs: number;
	/** The nearest shade that can be read there, where it cannot. */
	mended: string | null;
}

export function readingOf(role: AnyRole, of: Palette): Reading | null {
	const rule = READ_ON[role] ?? (role.startsWith("code.") ? CODE : null);
	if (!rule) return null;
	const [on, ratio] = rule.on
		.map((ground) => [ground, contrast(of[role], of[ground])] as const)
		.reduce((worst, one) => (one[1] < worst[1] ? one : worst));
	const mended =
		ratio >= rule.needs
			? null
			: readableOn(
					of[role],
					rule.on.map((ground) => of[ground]),
					rule.needs,
				);
	return { ratio, on, needs: rule.needs, mended };
}

const WIRES = [
	["number", "Number"],
	["Vector3", "Vector"],
	["string", "Text"],
	["Instance", "Instance"],
	["table", "Table"],
	["boolean", "True and false"],
	["Color3", "Colour"],
] as const;
/** Under this to 1, a wire is all but gone. The palest on Classic Day has 1.53. */
const SEEN = 1.5;

/** The kinds of wire that vanish on a graph's ground: theirs are the same colours in every theme. */
export const lostWires = (canvas: string): string[] =>
	WIRES.filter(([type]) => contrast(pinColor(type, "data"), canvas) < SEEN).map(([, name]) => name);
