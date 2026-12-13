/**
 * The stylesheet's fallbacks for Chrome 103, the browser a Chromebook past its
 * last update keeps (see `src/core/legacyColour.ts`).
 *
 * A PostCSS plugin, run by Vite on theme.css for both builds. After each rule
 * that mixes a colour, or defines one a mix reads, it adds the same selector
 * inside `@supports not (color: color-mix(...))` with the mix written out as
 * channel arithmetic, and the channels of the colours it reads. A browser with
 * `color-mix()` skips every one of those blocks, so what it draws is unchanged.
 *
 * Why a block rather than a second declaration before the first: a value with
 * `var()` in it is never rejected when it is read, only when it is used, and
 * then the property is unset rather than falling back to the declaration
 * before it. The block is the only fallback Chrome 103 honours.
 */

import type { AtRule, Declaration, Plugin, Rule } from "postcss";

import {
	CHANNEL_KEYS,
	type Channels,
	channelProp,
	channelsOf,
	channelValue,
	lowerColorMix,
	type MixContext,
	mixOperands,
	readVar,
} from "../core/legacyColour.js";

/**
 * What the CSS minifier may assume: Chrome 103 for Chrome and Edge, Vite's
 * own baseline elsewhere. Without it, Lightning CSS rewrites
 * `(max-width: 699px)` as `(width <= 699px)`, which Chrome 103 cannot read.
 */
export const CSS_TARGET = ["chrome103", "edge103", "firefox114", "safari16.4"];

export const NO_COLOR_MIX = "not (color: color-mix(in srgb, red, red))";

const isKeyframes = (rule: Rule) =>
	rule.parent?.type === "atrule" && /keyframes$/i.test((rule.parent as AtRule).name);

export function legacyColourMix(options: { warn?: (message: string) => void } = {}): Plugin {
	return {
		postcssPlugin: "roswaal-legacy-colour-mix",
		OnceExit(root, helpers) {
			const defs = new Map<string, Declaration[]>();
			root.walkDecls((d) => {
				if (!d.prop.startsWith("--")) return;
				const list = defs.get(d.prop) ?? [];
				list.push(d);
				defs.set(d.prop, list);
			});
			const ctx: MixContext = {
				percentOf(name) {
					for (const d of defs.get(name) ?? []) {
						if (/^\s*[\d.]+%\s*$/.test(d.value)) return Number.parseFloat(d.value) / 100;
					}
					return null;
				},
			};

			// The colours a mix reads, and the colours those are made of.
			const needed = new Set<string>();
			root.walkDecls((d) => {
				if (/color-mix\(/i.test(d.value)) for (const n of mixOperands(d.value, ctx)) needed.add(n);
			});
			const queue = [...needed];
			while (queue.length > 0) {
				const name = queue.pop() as string;
				for (const d of defs.get(name) ?? []) {
					const from = [...mixOperands(d.value, ctx)];
					const alias = readVar(d.value);
					if (alias) from.push(alias.name);
					for (const n of from) {
						if (!needed.has(n)) {
							needed.add(n);
							queue.push(n);
						}
					}
				}
			}

			const channelDecls = (name: string, c: Channels) =>
				CHANNEL_KEYS.map((key) => ({ prop: channelProp(name, key), value: channelValue(c[key]) }));

			const plans: { rule: Rule; decls: { prop: string; value: string; important: boolean }[] }[] =
				[];
			root.walkRules((rule) => {
				if (isKeyframes(rule)) return;
				const decls: { prop: string; value: string; important: boolean }[] = [];
				for (const node of rule.nodes) {
					if (node.type !== "decl") continue;
					const d = node;
					const important = d.important;
					if (/color-mix\(/i.test(d.value)) {
						const lowered = lowerColorMix(d.value, ctx);
						if (lowered === null) {
							options.warn?.(
								`${rule.selector} { ${d.prop}: ${d.value} } has no Chrome 103 fallback`,
							);
						} else {
							decls.push({ prop: d.prop, value: lowered, important });
						}
					}
					if (d.prop.startsWith("--") && needed.has(d.prop)) {
						const c = channelsOf(d.value, ctx);
						if (c) for (const x of channelDecls(d.prop, c)) decls.push({ ...x, important });
						else options.warn?.(`${rule.selector} { ${d.prop}: ${d.value} } has no channels`);
					}
				}
				if (decls.length > 0) plans.push({ rule, decls });
			});

			for (const { rule, decls } of plans) {
				const block = new helpers.AtRule({ name: "supports", params: NO_COLOR_MIX });
				const copy = new helpers.Rule({ selector: rule.selector });
				for (const d of decls) copy.append(new helpers.Declaration(d));
				block.append(copy);
				rule.after(block);
			}
		},
	};
}

// ---------------------------------------------------------------------------
// :has() and container queries
// ---------------------------------------------------------------------------

/** Chrome 103 has neither; `src/app/legacyShims.ts` stands in for both. */
export const NO_HAS = "not selector(:has(a))";
export const NO_CONTAINERS = "not (container-type: inline-size)";

/** The index past the parenthesis that closes the one at `open`. */
function closeParen(text: string, open: number): number {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === "(") depth++;
		else if (text[i] === ")" && --depth === 0) return i + 1;
	}
	return -1;
}

function splitList(selector: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < selector.length; i++) {
		const c = selector[i];
		if (c === "(" || c === "[") depth++;
		else if (c === ")" || c === "]") depth--;
		else if (c === "," && depth === 0) {
			out.push(selector.slice(start, i).trim());
			start = i + 1;
		}
	}
	out.push(selector.slice(start).trim());
	return out.filter((s) => s !== "");
}

type Spec = [number, number, number];
const maxSpec = (list: Spec[]): Spec =>
	list.reduce<Spec>(
		(best, s) =>
			s[0] > best[0] ||
			(s[0] === best[0] && (s[1] > best[1] || (s[1] === best[1] && s[2] > best[2])))
				? s
				: best,
		[0, 0, 0],
	);

/** A selector's specificity, as browsers count it, near enough for one selector list. */
export function specificity(selector: string): Spec {
	return maxSpec(splitList(selector).map(complexSpecificity));
}

function complexSpecificity(sel: string): Spec {
	const s: Spec = [0, 0, 0];
	let i = 0;
	while (i < sel.length) {
		const c = sel[i];
		if (c === "#") {
			s[0]++;
			i = skipIdent(sel, i + 1);
		} else if (c === ".") {
			s[1]++;
			i = skipIdent(sel, i + 1);
		} else if (c === "[") {
			s[1]++;
			i = sel.indexOf("]", i) + 1 || sel.length;
		} else if (c === ":") {
			const element = sel[i + 1] === ":";
			const start = i + (element ? 2 : 1);
			const end = skipIdent(sel, start);
			const name = sel.slice(start, end).toLowerCase();
			if (sel[end] === "(") {
				const close = closeParen(sel, end);
				const inner = sel.slice(end + 1, close - 1);
				if (name === "where") {
					// nothing
				} else if (name === "not" || name === "is" || name === "has" || name === "matches") {
					const inside = specificity(inner.replace(/^\s*[>+~]/, ""));
					s[0] += inside[0];
					s[1] += inside[1];
					s[2] += inside[2];
				} else if (element) s[2]++;
				else s[1]++;
				i = close;
			} else {
				if (element || ["before", "after", "first-line", "first-letter"].includes(name)) s[2]++;
				else s[1]++;
				i = end;
			}
		} else if (/[a-zA-Z_-]/.test(c)) {
			s[2]++;
			i = skipIdent(sel, i);
		} else i++;
	}
	return s;
}

function skipIdent(text: string, from: number): number {
	let i = from;
	while (i < text.length && /[\w-\\]/.test(text[i])) i += text[i] === "\\" ? 2 : 1;
	return i;
}

/** The compounds of one complex selector, as [start, end) offsets. */
function compounds(sel: string): [number, number][] {
	const out: [number, number][] = [];
	let depth = 0;
	let start = -1;
	for (let i = 0; i <= sel.length; i++) {
		const c = sel[i];
		if (c === "(" || c === "[") depth++;
		else if (c === ")" || c === "]") depth--;
		const boundary = i === sel.length || (depth === 0 && /[\s>+~]/.test(c));
		if (boundary) {
			if (start >= 0) out.push([start, i]);
			start = -1;
		} else if (start < 0) start = i;
	}
	return out;
}

/** Drops every functional pseudo-class that has a :has() in it, and :has() itself. */
function withoutHas(compound: string): string {
	let out = "";
	let i = 0;
	while (i < compound.length) {
		const m = /^:(not|is|where|has|matches)\(/i.exec(compound.slice(i));
		if (m) {
			const close = closeParen(compound, i + m[0].length - 1);
			const body = compound.slice(i, close);
			if (/:has\(/i.test(body)) {
				i = close;
				continue;
			}
			out += body;
			i = close;
			continue;
		}
		out += compound[i];
		i++;
	}
	return out.trim() || "*";
}

const pad = (spec: Spec): string =>
	":not(#__h)".repeat(spec[0]) +
	":not(.__h)".repeat(Math.max(0, spec[1] - 1)) +
	":not(__h)".repeat(spec[2]);

export interface LegacySelectorOptions {
	warn?: (message: string) => void;
}

export function legacySelectors(options: LegacySelectorOptions = {}): Plugin {
	return {
		postcssPlugin: "roswaal-legacy-selectors",
		OnceExit(root, helpers) {
			// --- :has() ---------------------------------------------------------
			const has: { c: string; r: string }[] = [];
			const hasIndex = new Map<string, number>();
			const rewrite = (selector: string): string | null => {
				const out: string[] = [];
				for (const complex of splitList(selector)) {
					let s = complex;
					for (let at = s.search(/:has\(/i); at >= 0; at = s.search(/:has\(/i)) {
						const close = closeParen(s, at + 4);
						const arg = s.slice(at + 5, close - 1).trim();
						if (/:has\(/i.test(arg)) return null;
						const [cStart, cEnd] = compounds(s).find(([a, b]) => at >= a && at < b) ?? [0, 0];
						const c = withoutHas(s.slice(cStart, cEnd));
						const key = `${c}\u0000${arg}`;
						let n = hasIndex.get(key);
						if (n === undefined) {
							n = has.length;
							has.push({ c, r: arg });
							hasIndex.set(key, n);
						}
						const spec = specificity(arg.replace(/^[>+~]\s*/, ""));
						s = `${s.slice(0, at)}.has-${n}${pad(spec)}${s.slice(close)}`;
					}
					out.push(s);
				}
				return out.join(",\n");
			};
			const hasPlans: { rule: Rule; selector: string }[] = [];
			root.walkRules((rule) => {
				if (!/:has\(/i.test(rule.selector) || isKeyframes(rule)) return;
				const selector = rewrite(rule.selector);
				if (selector === null) options.warn?.(`${rule.selector} has no Chrome 103 fallback`);
				else hasPlans.push({ rule, selector });
			});
			for (const { rule, selector } of hasPlans) {
				const block = new helpers.AtRule({ name: "supports", params: NO_HAS });
				const copy = rule.clone({ selector });
				block.append(copy);
				rule.after(block);
			}

			// --- container queries ---------------------------------------------
			const containers: { n: string; s: string }[] = [];
			root.walkDecls((d) => {
				const rule = d.parent as Rule | undefined;
				if (rule?.type !== "rule") return;
				if (d.prop === "container") {
					const [name, type] = d.value.split("/").map((x) => x.trim());
					// `name / type`; a name alone is type normal, no size container.
					if (type && type !== "normal") containers.push({ n: name, s: rule.selector });
				} else if (d.prop === "container-type" && d.value.trim() !== "normal") {
					containers.push({ n: "", s: rule.selector });
				}
			});
			const queries: { n: string; q: "min" | "max"; w: number }[] = [];
			const cqPlans: { at: AtRule; index: number }[] = [];
			root.walkAtRules("container", (at) => {
				const m = /^\s*([\w-]+)?\s*\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)\s*$/i.exec(at.params);
				if (!m) {
					options.warn?.(`@container ${at.params} has no Chrome 103 fallback`);
					return;
				}
				queries.push({ n: m[1] ?? "", q: m[2].toLowerCase() as "min" | "max", w: Number(m[3]) });
				cqPlans.push({ at, index: queries.length - 1 });
			});
			for (const { at, index } of cqPlans) {
				const block = new helpers.AtRule({ name: "supports", params: NO_CONTAINERS });
				for (const child of at.nodes ?? []) block.append(child.clone());
				block.walkRules((rule) => {
					if (isKeyframes(rule)) return;
					rule.selector = splitList(rule.selector)
						.map((s) => `:where(.cq-${index}) ${s}`)
						.join(",\n");
				});
				at.after(block);
			}

			// --- dvh: the window's height, where Chrome 103 has only vh -----------
			const dvhPlans: { rule: Rule; decls: Declaration[] }[] = [];
			root.walkRules((rule) => {
				const decls = rule.nodes.filter(
					(n): n is Declaration => n.type === "decl" && /\ddvh\b/.test(n.value),
				);
				if (decls.length > 0) dvhPlans.push({ rule, decls });
			});
			for (const { rule, decls } of dvhPlans) {
				const block = new helpers.AtRule({ name: "supports", params: "not (height: 1dvh)" });
				const copy = new helpers.Rule({ selector: rule.selector });
				for (const d of decls)
					copy.append(d.clone({ value: d.value.replace(/(\d)dvh\b/g, "$1vh") }));
				block.append(copy);
				rule.after(block);
			}

			// What the shims read: base64 JSON in a custom property, so the list
			// rides in the stylesheet it belongs to.
			const carry = (params: string, prop: string, data: unknown) => {
				const block = new helpers.AtRule({ name: "supports", params });
				const rule = new helpers.Rule({ selector: ":root" });
				const b64 = Buffer.from(JSON.stringify(data), "utf8").toString("base64");
				rule.append(new helpers.Declaration({ prop, value: `"${b64}"` }));
				block.append(rule);
				root.append(block);
			};
			if (has.length > 0) carry(NO_HAS, "--roswaal-has", has);
			if (queries.length > 0) carry(NO_CONTAINERS, "--roswaal-cq", { containers, queries });
		},
	};
}
