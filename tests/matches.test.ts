/** Keys and mouse buttons that match what somebody knows from elsewhere. */

import { afterEach, describe, expect, it } from "vitest";
import type { Key } from "../src/app/actions/action.js";
import { boundFile, openedFile, readBound, setBound } from "../src/app/actions/bound.js";
import { isOwn, keysOf, readKey } from "../src/app/actions/keys.js";
import { ACTIONS, actionOf } from "../src/app/actions/list.js";
import { isMatch, MATCHES, type MatchId } from "../src/app/actions/matches.js";
import { HOLD, PLACE, VIEW } from "../src/app/actions/place.js";
import type { KeyPress } from "../src/app/keys.js";
import { dragMode } from "../src/extensions/placeEditor/app/viewport/tools.js";
import { actionForKey } from "../src/extensions/placeEditor/app/viewport/viewActions.js";

afterEach(() => setBound({ hands: "both", match: null, own: {} }));
const ALL = Object.keys(MATCHES) as MatchId[];
const press = (written: Key): KeyPress => {
	const { held, key, code } = readKey(written);
	return {
		key,
		code: code ?? (/^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : ""),
		ctrlKey: held.includes("ctrl"),
		altKey: held.includes("alt"),
		shiftKey: held.includes("shift"),
		metaKey: false,
	};
};
const mouse = (button: number, keys: { shift?: true; ctrl?: true; alt?: true } = {}) => ({
	button,
	pointerType: "mouse",
	shiftKey: !!keys.shift,
	ctrlKey: !!keys.ctrl,
	altKey: !!keys.alt,
	metaKey: false,
});

describe.each(ALL)("the keys that match %s", (match) => {
	it("are for actions there are, and say what they are", () => {
		for (const id of Object.keys(MATCHES[match].keys)) expect(actionOf(id), id).toBeDefined();
		expect(MATCHES[match].says.length).toBeLessThan(90);
	});
	it("are one action's at most in each place, but for what flies with the right button", () => {
		setBound({ match });
		const held = new Set(Object.values(HOLD));
		for (const one of ACTIONS)
			for (const key of keysOf(one)) {
				const taken = ACTIONS.filter(
					(other) =>
						other !== one &&
						other.where === one.where &&
						!held.has(one as never) &&
						!held.has(other as never) &&
						isOwn(press(key), other),
				);
				expect(
					taken.map(({ id }) => id),
					`${one.id} on ${key}`,
				).toEqual([]);
			}
	});
	it("leave a person's own key, and one hand's, before them", () => {
		setBound({ match, own: { "place.move": ["Ctrl+J"] } });
		expect(keysOf(VIEW.move)).toEqual(["Ctrl+J"]);
		setBound({ hands: "right", own: {} });
		expect(keysOf(VIEW.move)).toEqual(["8"]);
	});
	it("come back from what is kept and from a file", () => {
		setBound({ match });
		expect(openedFile(boundFile(), () => true)?.match).toBe(match);
		expect(readBound({ match }).match).toBe(match);
	});
});

describe("what one knows", () => {
	it("is heard", () => {
		setBound({ match: "art3d" });
		expect(["G", "R", "S"].map((key) => actionForKey(press(key)))).toEqual([
			...["move", "rotate", "scale"],
		]);
		expect(isOwn(press("Shift+D"), PLACE.duplicate)).toBe(true);
		for (const match of ["animation", "industry", "indie", "open"] as const) {
			setBound({ match });
			expect(["W", "E", "R"].map((key) => actionForKey(press(key)))).toEqual([
				...["move", "rotate", "scale"],
			]);
			expect(actionForKey(press("F"))).toBe("focus");
		}
	});
	it("moves the view by the same button", () => {
		const does = () => [
			dragMode(mouse(1), "select"),
			dragMode(mouse(1, { shift: true }), "select"),
			dragMode(mouse(1, { ctrl: true }), "select"),
		];
		expect(does()).toEqual(["pan", "pan", "pan"]);
		for (const match of ["art3d", "open"] as const) {
			setBound({ match });
			expect(does()).toEqual(["orbit", "pan", "zoom"]);
		}
		for (const match of ["animation", "industry", "indie"] as const) {
			setBound({ match });
			const alt = [0, 1, 2].map((button) => dragMode(mouse(button, { alt: true }), "select"));
			expect(alt).toEqual(["orbit", "pan", "zoom"]);
		}
	});
	it("is nothing else than what there is", () => {
		expect(isMatch("toString")).toBe(false);
		expect(readBound({ match: "nobody" }).match).toBeNull();
	});
	it("names no other program", () => {
		const said = JSON.stringify(Object.values(MATCHES).map(({ name, says }) => [name, says]));
		expect(said).not.toMatch(/blender|maya|autodesk|unity|unreal|godot|roblox/i);
	});
});
