/**
 * What a person types, matched to an action: their own words, an "on" or an
 * "off", a number, a slip of the finger. What can be done here comes first,
 * what cannot says why, and what is elsewhere says where.
 */

import type { ListedSetting } from "../settingsList.js";
import type { Action } from "./action.js";
import { WHERE_SAID } from "./list.js";
import type { Offer } from "./offers.js";

export interface Asked {
	words: string[];
	on: boolean | null;
	number: number | null;
	percent: boolean;
	/** All of it as typed: a name may begin with "Show". */
	whole: string;
}

/** Words that say nothing of which action it is. */
const FILL = new Set(
	"the a an it its my this that to of in at please can i do how make let me set want need is be change with for by and some put go get degrees degree studs stud times".split(
		" ",
	),
);
const TIMES: Readonly<Record<string, number>> = { double: 2, triple: 3, half: 0.5, quarter: 0.25 };

/** "see-through" is one word however it is typed. */
const joined = (text: string) => text.toLowerCase().replace(/([a-z])[-‑–]([a-z])/g, "$1$2");

export function readAsked(text: string): Asked {
	const out: Asked = {
		words: [],
		on: null,
		number: null,
		percent: false,
		whole: plain(text).join(" "),
	};
	const parts = joined(text)
		.split(/[\s,]+/)
		.filter(Boolean);
	parts.forEach((part, i) => {
		const number = /^([+-]?\d*\.?\d+)(%|°|x|×)?$/.exec(part);
		if (number) {
			out.number = Number(number[1]);
			out.percent = number[2] === "%";
		} else if (parts.length > 1 && /^(on|show|enable|unhide)$/.test(part)) out.on = true;
		else if (parts.length > 1 && /^(off|hide|disable|stop|without|no)$/.test(part)) out.on = false;
		else if (
			/^(turn|switch|toggle)$/.test(part) &&
			parts.some((p, k) => k > i && /^o(n|ff)$/.test(p))
		)
			return;
		else {
			if (TIMES[part] !== undefined) out.number ??= TIMES[part];
			if (!FILL.has(part)) out.words.push(part);
		}
	});
	return out;
}

/** Whether two words are one letter apart: one wrong, one missing, one more, or two the wrong way round. */
function slip(a: string, b: string): boolean {
	if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	const rest = (s: string, from: number) => s.slice(from);
	return (
		rest(a, i + 1) === rest(b, i + 1) ||
		rest(a, i + 1) === rest(b, i) ||
		rest(a, i) === rest(b, i + 1) ||
		(a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2))
	);
}

/** How well a word typed fits one of an action's. */
function fit(typed: string, own: string): number {
	if (own === typed) return 10;
	// One of a thing, or several.
	if (typed.length > 2 && own.length > 2 && (`${own}s` === typed || `${typed}s` === own)) return 9;
	if (own.startsWith(typed)) return 7;
	if (typed.length < 4) return 0;
	if (own.length > 3 && typed.startsWith(own)) return 6;
	if (slip(typed, own)) return typed.length > 4 ? 6.5 : 5;
	// In the middle of another word, or at its end: "sign" of "design".
	return own.includes(typed) ? 3 : 0;
}

const plain = (text: string): string[] =>
	joined(text)
		.split(/[^\p{L}\p{N}%]+/u)
		.filter(Boolean);

/** All of its name typed: ahead of the rest, but not so far that they are not shown. */
const WHOLE = 40;

/**
 * What the words come to at least, and the best of them alone: under it a word
 * is only touched in passing, and nothing is a better answer than that is.
 */
const WEAK = 9.3;
const WEAK_WORD = 7.5;

/** What scores less than this share of the best is not what was meant. */
const CLOSE = 0.42;

export function score(
	action: Pick<Action, "name" | "words" | "number">,
	asked: Asked,
	switches: boolean,
): number {
	const name = plain(action.name);
	const others = (action.words ?? []).map(plain);
	if (asked.whole && name.join(" ") === asked.whole) return WHOLE;
	if (asked.words.length === 0) return 0;
	let sum = 0;
	let top = 0;
	let missed = 0;
	for (const word of asked.words) {
		const best = Math.max(
			0,
			...name.map((own) => fit(word, own) * 2),
			...others.flatMap((of) => of.map((own) => fit(word, own) * (of.length === 1 ? 1.5 : 1.1))),
		);
		// One word of several that fits nothing is let go by: people say more than the name.
		if (best === 0 && (++missed > 1 || asked.words.length < 2)) return 0;
		sum += best;
		top = Math.max(top, best);
	}
	if (missed) sum *= 0.45;
	const said = asked.words.join(" ");
	if (name.join(" ") === said) sum += 14;
	else if (name.join(" ").startsWith(said)) sum += 3;
	if (others.some((of) => [said, asked.whole].includes(of.join(" ")))) sum += 9;
	if (sum < WEAK || top < WEAK_WORD) return 0;
	if (asked.number !== null) sum += action.number ? 16 : -4;
	if (asked.on !== null) sum += switches ? 10 : -3;
	return sum - name.length * 0.3;
}

/** A row of the search. */
export interface Found {
	action: Action;
	/** What it does now, or null where it is somewhere else. */
	offer: Offer | null;
	name: string;
	/** Why it cannot be done, or where it is. */
	note: string;
	/** Which way it would switch, for one that does. */
	on?: boolean;
	value?: number;
	/** It can be done now. */
	can: boolean;
}

/** The number asked for as the action takes it, within what it can be. */
export function valueOf(action: Action, { number, percent }: Asked): number | undefined {
	const of = action.number;
	if (!of || number === null) return undefined;
	const value = of.percent && (percent || number > of.max) ? number / 100 : number;
	return Math.min(of.max, Math.max(of.min, value));
}

function rowOf(action: Action, offer: Offer | null, asked: Asked): Found {
	const value = valueOf(action, asked);
	const switches = offer?.on !== undefined;
	const already = switches && asked.on !== null && asked.on === offer?.on;
	return {
		action,
		offer,
		name: value === undefined ? action.name : `${action.name} ${value}`,
		note: !offer
			? WHERE_SAID[action.where]
			: (offer.why ?? (already ? `Already ${offer.on ? "on" : "off"}` : "")),
		...(switches ? { on: asked.on ?? !offer?.on } : {}),
		...(value === undefined ? {} : { value }),
		can: offer !== null && offer.why === undefined && !already,
	};
}

const NOTHING: Asked = readAsked("");

/** The rows for `text`, the best first, `most` of them. */
export function findActions(
	all: readonly Action[],
	offers: ReadonlyMap<string, Offer>,
	text: string,
	most: number,
): Found[] {
	const asked = readAsked(text);
	const hits = all
		.map((action) => {
			const offer = offers.get(action.id) ?? null;
			return {
				row: rowOf(action, offer, asked),
				score: score(action, asked, offer?.on !== undefined),
			};
		})
		// One that is everywhere and not offered has nothing to do with this window.
		.filter(({ row, score }) => score > 0 && (row.offer || row.note));
	const best = Math.max(0, ...hits.map((h) => h.score));
	const seen = new Set<string>();
	return hits
		.filter((h) => h.score > best * CLOSE)
		.sort(
			(a, b) =>
				Number(b.row.offer !== null && !b.row.offer.why) -
					Number(a.row.offer !== null && !a.row.offer.why) ||
				Number(b.row.offer !== null) - Number(a.row.offer !== null) ||
				b.score - a.score,
		)
		.map((h) => h.row)
		.filter(({ action }) => {
			// The same name in three places is one row: the one that is here.
			const name = action.name.toLowerCase();
			if (seen.has(name)) return false;
			seen.add(name);
			return true;
		})
		.slice(0, most);
}

/** How many settings are shown at least, where there are some, however many actions fit as well. */
const SETTINGS_KEPT = 2;

/** The settings `text` could mean, the best first: the title counts as an action's name does. */
export function findSettings(
	all: readonly ListedSetting[],
	text: string,
): { setting: ListedSetting; score: number }[] {
	// On, off and a number say what to set it to, and not which it is.
	const asked: Asked = { ...readAsked(text), on: null, number: null };
	return all
		.map((setting) => {
			const by = (name: string) => score({ name, words: setting.words }, asked, false);
			return { setting, score: Math.max(by(setting.title), by(setting.asked ?? setting.title)) };
		})
		.filter((h) => h.score > 0)
		.sort((a, b) => b.score - a.score);
}

/**
 * The rows for `text`, `most` of them: what can be done, and after it what can
 * be set. One of either that is plainly meant leaves out what only might be.
 */
export function findAll(
	all: readonly Action[],
	offers: ReadonlyMap<string, Offer>,
	settings: readonly ListedSetting[],
	text: string,
	most: number,
): { actions: Found[]; settings: ListedSetting[] } {
	const asked = readAsked(text);
	const hits = findActions(all, offers, text, most).map((row) => ({
		row,
		score: score(row.action, asked, row.on !== undefined),
	}));
	const set = findSettings(settings, text);
	const best = Math.max(0, ...hits.map((h) => h.score), ...set.map((h) => h.score));
	const actions = hits.filter((h) => h.score > best * CLOSE).map((h) => h.row);
	const found = set.filter((h) => h.score > best * CLOSE).map((h) => h.setting);
	const kept = Math.min(found.length, Math.max(SETTINGS_KEPT, most - actions.length), most);
	return { actions: actions.slice(0, most - kept), settings: found.slice(0, kept) };
}

/** With nothing typed: what was done lately, then what is done most, of what can be done here. */
export function lately(
	all: readonly Action[],
	offers: ReadonlyMap<string, Offer>,
	recent: readonly string[],
	most: number,
): Found[] {
	const byId = new Map(all.map((one) => [one.id, one]));
	return [...new Set([...recent, ...OFTEN])]
		.flatMap((id) => {
			const action = byId.get(id);
			const offer = offers.get(id);
			return action && offer && !offer.why ? [rowOf(action, offer, NOTHING)] : [];
		})
		.slice(0, most);
}

/** Done most, in each place. */
const OFTEN = [
	"sculpt.draw",
	"sculpt.rub",
	"sculpt.brush",
	"sculpt.make",
	"sketch.pencil",
	"sketch.ink",
	"sketch.rub",
	"sketch.done",
	"place.rename",
	"place.duplicate",
	"place.focus",
	"place.isolate",
	"place.insert",
	"place.shapes",
	"graph.add",
	"graph.comment",
	"graph.duplicate",
	"graph.realign",
	"graph.preview",
	"map.add",
	"map.comment",
	"map.realign",
	"any.newGraph",
	"any.projects",
	"any.settings",
	"docs.find",
];
