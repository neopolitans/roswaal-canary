/**
 * What is printed on this keyboard's keys, for the keys that are shown: found
 * where the browser says, or by what each types as it is pressed, or as it was
 * chosen in Settings › Controls › Keys.
 */

import { boundNow, onBound } from "./actions/bound.js";

/** What each key types, by its place. */
export type Printed = ReadonlyMap<string, string>;

const rows = (letters: string): Printed =>
	new Map([..."qwertyuiopasdfghjklzxcvbnm"].map((at, i) => [`Key${at.toUpperCase()}`, letters[i]]));
const and = (base: Printed, more: Record<string, string>): Printed =>
	new Map([...base, ...Object.entries(more)]);

const QWERTY = and(rows("qwertyuiopasdfghjklzxcvbnm"), {
	BracketLeft: "[",
	BracketRight: "]",
	Slash: "/",
});
export const LAYOUTS = {
	qwerty: { name: "English (QWERTY)", keys: QWERTY },
	azerty: {
		name: "French (AZERTY)",
		keys: and(rows("azertyuiopqsdfghjklwxcvbn,"), {
			BracketLeft: "^",
			BracketRight: "$",
			Slash: "!",
		}),
	},
	qwertz: {
		name: "German (QWERTZ)",
		keys: and(rows("qwertzuiopasdfghjklyxcvbnm"), {
			BracketLeft: "ü",
			BracketRight: "+",
			Slash: "-",
		}),
	},
	dvorak: {
		name: "Dvorak",
		keys: and(rows("',.pyfgcrlaoeuidhtn;qjkxbm"), {
			BracketLeft: "/",
			BracketRight: "=",
			Slash: "z",
		}),
	},
	cyrillic: {
		name: "Cyrillic",
		keys: and(rows("йцукенгшщзфывапролдячсмить"), {
			BracketLeft: "х",
			BracketRight: "ъ",
			Slash: ".",
		}),
	},
} as const;
export type LayoutId = keyof typeof LAYOUTS;

let found: Printed = QWERTY;
const heard = new Set<() => void>();
const tell = () => {
	for (const one of heard) one();
};
export const onLayout = (on: () => void) => {
	heard.add(on);
	const unbound = onBound(on);
	return () => {
		heard.delete(on);
		unbound();
	};
};
/** Those of the layout chosen, or found. */
export function layoutNow(): Printed {
	const { layout } = boundNow();
	return layout && layout in LAYOUTS ? LAYOUTS[layout as LayoutId].keys : found;
}
/** The one of `LAYOUTS` found by itself, where it is one of them. */
export const layoutFound = (): LayoutId | undefined =>
	(Object.keys(LAYOUTS) as LayoutId[]).find((id) =>
		[...LAYOUTS[id].keys].every(([code, types]) => !/^Key/.test(code) || found.get(code) === types),
	);

interface LayoutKeyboard {
	getLayoutMap?: () => Promise<Iterable<[string, string]>>;
}

/** Finds the layout, now and as keys are pressed. */
export function watchLayout(): void {
	const { keyboard } = navigator as Navigator & { keyboard?: LayoutKeyboard };
	void keyboard
		?.getLayoutMap?.()
		.then((map) => {
			found = new Map([...QWERTY, ...map]);
			tell();
		})
		// Refused, as in a frame without the permission: learnt key by key instead.
		.catch(() => undefined);
	window.addEventListener(
		"keydown",
		(e) => {
			if (!/^Key[A-Z]$/.test(e.code) || !/^\p{L}$/u.test(e.key) || e.ctrlKey || e.altKey) return;
			const types = e.key.toLowerCase();
			if (found.get(e.code) === types) return;
			found = new Map([...found, [e.code, types]]);
			tell();
		},
		true,
	);
}

/** Signs that some keyboards cannot type alone: known by their place there. */
const PLACE: Readonly<Record<string, readonly [string, boolean]>> = {
	"[": ["BracketLeft", false],
	"]": ["BracketRight", false],
	"{": ["BracketLeft", true],
	"}": ["BracketRight", true],
};

/** The caps to draw for one a key is written with: the letter printed there, or the place of a sign. */
export function printed(cap: string, layout: Printed): string[] {
	const types = new Set(layout.values());
	if (/^[A-Z]$/.test(cap)) {
		if (types.has(cap.toLowerCase())) return [cap];
		return [layout.get(`Key${cap}`)?.toUpperCase() ?? cap];
	}
	const place = PLACE[cap];
	if (!place || types.has("[")) return [cap];
	const at = layout.get(place[0])?.toUpperCase() ?? cap;
	return place[1] ? ["Shift", at] : [at];
}
