/**
 * Naming conventions applied as a name is entered (GitHub issue #1, the
 * author's decisions of 9 Dec 2026; the styles are `core/naming.ts`).
 *
 * ## One place, at the end of an edit
 *
 * A graph holds names in a dozen fields, typed from as many places: the
 * Variables panel, the Inspector's signature and loop fields, a Declare
 * Local's Name pin on the canvas, a drop or a paste that adds a module or a
 * local. Rather than convert at each, the store hands this the graph before
 * and after each finished edit, and only the names that edit **added,
 * changed or moved to another category** (a variable made a constant) are
 * converted. A name the edit did not touch stays as it is, however it is
 * spelt: converting existing names is "Apply to this project", which asks
 * first.
 *
 * A finished edit is one `store.edit` outside a transaction, or the end of
 * one -- which is what a typing burst is (`editBurst.ts`). A name typed
 * letter by letter is converted when the typing ends (Enter, leaving the
 * field, a click elsewhere), never per keystroke: `playerS` in snake_case
 * would be `player_s` before the `core` arrived.
 *
 * ## References survive the rename
 *
 * Every name here is referred to by id, never by its text, except a
 * function's parameters (Get Parameter holds the parameter's name). Each
 * rename goes through the edit that keeps those copies in step:
 * `updateVariable` and `updateModule` refresh the name cached on Get/Set
 * Variable and Get Module, `setLiteral` on a Declare Local refreshes its Get
 * Locals, and `syncParamRefs` repoints Get Parameter. A step's Result name is
 * followed by `syncNamedResultRefs` in the store, after this.
 *
 * ## Refusals
 *
 * A conversion that makes a name one its scope already has, or a Luau
 * keyword, refuses the whole edit with a message: never a number on the end.
 * Scopes: the file's own names (variables, modules, services' locals,
 * hoisted functions); one function's parameters; one loop's two variables. A
 * local inside a flow is checked against keywords only, since locals in
 * different blocks may share a name, as hand-written Luau's do.
 *
 * A rename to a name its scope has already is refused the same way, As
 * typed or not (18 Dec): two `newVariable2` compiled as `newVariable2` and
 * `newVariable22`. Only a rename: an add, and a graph with two of a name
 * already, are left to the compiler, which numbers the second.
 *
 * A loop's variables are entered with the loop: blank, they are its own
 * words (`key`, `value`, `i`), converted when it is placed. Not when it is
 * pasted or duplicated (`copied`): a copy is written as what it copies.
 *
 * An imported graph (`asWritten`) is never converted.
 *
 * Not here yet (part B): Syncback converting the names typed in a graph's
 * Luau, shown in its preview's `renames`. Until then the store's Apply to
 * graph and Live Sync pass `keepNames`, so a name typed in code is what it
 * was typed as.
 */

import {
	clash,
	convertName,
	isAsTyped,
	localCategory,
	type NameCategory,
	type NameRefusal,
	type NamingConfig,
	refusal,
	serviceLocal,
	styleFor,
} from "../core/naming.js";
import { FUNCTION_NODES } from "../core/nodes/flow.js";
import { isConstLocal } from "../core/nodes/variables.js";
import type { NodeScript } from "../core/schema.js";
import {
	setConfig,
	setLiteral,
	syncFunctionRefs,
	syncParamRefs,
	updateModule,
	updateVariable,
} from "./edits.js";

/** One name the graph holds, and how to give it another. */
interface NameEntry {
	/** Which name this is, the same across edits: what it belongs to, never its text. */
	key: string;
	name: string;
	category: NameCategory;
	/** Names in one scope may not be converted into each other. Unscoped: keywords only. */
	scope: string | null;
	rename: (script: NodeScript, name: string) => NodeScript;
	/**
	 * Where a name keyed by its text sits -- a parameter, by function and
	 * position, with how many the list has -- so a rename can be told from an
	 * add or a delete.
	 */
	slot?: string;
}

type Param = { name?: unknown; type?: unknown };

function rawParams(script: NodeScript, nodeId: string): Param[] {
	const params = script.nodes.find((n) => n.id === nodeId)?.config?.params;
	return Array.isArray(params) ? (params as Param[]) : [];
}

const asNamed = (params: Param[]) => params as { name: string; type?: string }[];

function text(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function setLabel(script: NodeScript, nodeId: string, label: string): NodeScript {
	return { ...script, nodes: script.nodes.map((n) => (n.id === nodeId ? { ...n, label } : n)) };
}

type LoopField = "keyName" | "valueName";

/** The loops' variables, and what each is called while its field is blank, as the compiler writes it. */
const LOOP_DEFAULTS: Readonly<Record<string, Partial<Record<LoopField, string>>>> = {
	"flow.forEach": { keyName: "key", valueName: "value" },
	"flow.forIndex": { keyName: "i", valueName: "value" },
	"flow.forRange": { keyName: "i" },
};

/** Every name the graph holds that a convention covers. */
function entriesOf(script: NodeScript, naming: NamingConfig): NameEntry[] {
	const out: NameEntry[] = [];
	for (const v of script.variables) {
		out.push({
			key: `variable:${v.id}`,
			name: v.name,
			category: v.const === true ? "constants" : "variables",
			scope: "file",
			rename: (s, name) => updateVariable(s, v.id, { name }),
		});
	}
	for (const m of script.modules ?? []) {
		out.push({
			key: `module:${m.id}`,
			name: m.name,
			category: "modules",
			scope: "file",
			rename: (s, name) => updateModule(s, m.id, { name }),
		});
	}
	for (const [service, local] of Object.entries(script.serviceNames ?? {})) {
		out.push({
			key: `service:${service}`,
			name: local,
			category: "services",
			scope: "file",
			rename: (s, name) => ({ ...s, serviceNames: { ...(s.serviceNames ?? {}), [service]: name } }),
		});
	}

	for (const node of script.nodes) {
		const config = node.config;
		const id = node.id;
		const fnName = FUNCTION_NODES.has(node.def) ? text(config?.name) : undefined;
		if (fnName) {
			out.push({
				key: `function:${id}`,
				name: fnName,
				category: "functions",
				// A hoisted function is a local of the file's; a Declare Function
				// is one of its block's, or a field of the table that owns it.
				scope: node.def === "function.entry" ? "file" : null,
				rename: (s, next) => syncFunctionRefs(setConfig(s, id, { name: next })),
			});
		}
		if (FUNCTION_NODES.has(node.def) && Array.isArray(config?.params)) {
			const seen = new Set<string>();
			(config.params as Param[]).forEach((param, i) => {
				const name = text(param?.name);
				if (!name) return;
				const first = !seen.has(name);
				seen.add(name);
				out.push({
					// By name, not position: deleting the first parameter is not a
					// rename of the second. A second of one name is its own.
					key: first ? `param:${id}:${name}` : `param:${id}:${name}#${i}`,
					slot: `${id}:${i}/${(config.params as Param[]).length}`,
					name,
					category: "parameters",
					scope: `params:${id}`,
					rename: (s, next) => {
						const list = rawParams(s, id);
						const renamed = list.map((p, j) => (j === i ? { ...p, name: next } : p));
						return syncParamRefs(
							setConfig(s, id, { params: renamed }),
							id,
							asNamed(list),
							asNamed(renamed),
						);
					},
				});
			});
		}
		const loop = LOOP_DEFAULTS[node.def];
		if (loop) {
			for (const [field, fallback] of Object.entries(loop) as [LoopField, string][]) {
				// An imported For Loop's counter is named by its label.
				if (field === "keyName" && node.def === "flow.forRange" && !text(config?.keyName)) {
					const label = text(node.label);
					if (label) {
						out.push({
							key: `loop:${id}:index`,
							name: label,
							category: "loopVariables",
							scope: `loop:${id}`,
							rename: (s, next) => setLabel(s, id, next),
						});
						continue;
					}
				}
				// Blank is the loop's own word for it, which is entered with the
				// node: a For Each placed under PascalCase names `Key` and `Value`.
				out.push({
					key: `loop:${id}:${field}`,
					name: text(config?.[field]) ?? fallback,
					category: "loopVariables",
					scope: `loop:${id}`,
					rename: (s, next) => setConfig(s, id, { [field]: next }),
				});
			}
		}
		if (node.def === "local.declare") {
			const literal = node.literals?.name;
			if (literal && (literal.t === "string" || literal.t === "raw") && text(literal.v)) {
				const kind = literal.t;
				out.push({
					key: `local:${id}`,
					name: literal.v,
					category: localCategory(naming, isConstLocal(config)),
					scope: null,
					rename: (s, next) => setLiteral(s, id, "name", { t: kind, v: next }),
				});
			}
		}
		const bound = config?.bind === true ? text(config.bindName) : undefined;
		if (bound) {
			out.push({
				key: `bind:${id}`,
				name: bound,
				category: localCategory(naming, config?.bindConst === true),
				scope: null,
				rename: (s, next) => setConfig(s, id, { bindName: next }),
			});
		}
		const result = text(config?.resultName);
		if (result) {
			out.push({
				key: `result:${id}`,
				name: result,
				category: "variables",
				scope: null,
				rename: (s, next) => setConfig(s, id, { resultName: next }),
			});
		}
	}
	return out;
}

/**
 * The file's names that are no entry's: a declared service's local where the
 * graph gives none, which the compiler derives in the Services style.
 */
function derivedFileNames(script: NodeScript, naming: NamingConfig): string[] {
	// Written as written, no style names a service: its local is its own name.
	const style = script.asWritten === true ? undefined : styleFor(naming, "services");
	return (script.services ?? [])
		.filter((service) => !script.serviceNames?.[service])
		.map((service) => serviceLocal(service.trim(), style));
}

export interface EnteredNames {
	/** The graph with what the edit entered converted, or `before` where it was refused. */
	script: NodeScript;
	refused: NameRefusal | null;
}

/**
 * Converts the names an edit from `before` to `after` entered, each in its
 * category's style. Returns `after` itself when there is nothing to convert.
 *
 * A rename to a name its scope has already -- a variable renamed to another
 * variable's exact name -- is refused too, whatever the styles and in an
 * imported graph as well. Only a rename: a graph that has two of a name
 * already keeps them, and the compiler numbers the second.
 */
export function convertEnteredNames(
	before: NodeScript,
	after: NodeScript,
	naming: NamingConfig | undefined,
	/**
	 * `copied`: the edit is a paste or a duplicate. A loop it brings keeps its
	 * variables as they were copied, blank ones blank: converted as a loop
	 * placed from the palette is, the copy of a loop written `for key, value`
	 * was written `for Key, Value` (the review of 18 Dec 2026).
	 */
	how: { copied?: boolean } = {},
): EnteredNames {
	if (after === before) return { script: after, refused: null };
	const converting = naming !== undefined && after.asWritten !== true && !isAsTyped(naming);
	const config = naming ?? {};
	const earlier = entriesOf(before, config);
	const was = new Map(earlier.map((entry) => [entry.key, entry]));
	const slots = new Map(earlier.flatMap((entry) => (entry.slot ? [[entry.slot, entry]] : [])));
	const entries = entriesOf(after, config);
	// Renamed, rather than added: there before under another name.
	const renamed = (entry: NameEntry) => {
		const old = was.get(entry.key) ?? (entry.slot ? slots.get(entry.slot) : undefined);
		return old !== undefined && old.name !== entry.name;
	};

	// What each scope holds now, kept up to date as names convert, so two names
	// entered in one edit cannot become the same name either.
	const held = new Map<string, Map<string, string>>();
	for (const entry of entries) {
		if (entry.scope === null) continue;
		const scope = held.get(entry.scope) ?? new Map<string, string>();
		scope.set(entry.key, entry.name);
		held.set(entry.scope, scope);
	}
	const fixed = derivedFileNames(after, config);

	let script = after;
	for (const entry of entries) {
		const old = was.get(entry.key);
		if (old && old.name === entry.name && old.category === entry.category) continue;
		if (how.copied && !old && entry.category === "loopVariables") continue;
		const converted = converting
			? convertName(entry.name, styleFor(config, entry.category))
			: entry.name;
		const scope = entry.scope === null ? undefined : held.get(entry.scope);
		const others = [
			...[...(scope ?? new Map<string, string>())]
				.filter(([key]) => key !== entry.key)
				.map(([, name]) => name),
			...(entry.scope === "file" ? fixed : []),
		];
		if (converted === entry.name) {
			if (scope && renamed(entry) && others.includes(entry.name))
				return { script: before, refused: clash(entry.name) };
			continue;
		}
		const refused = refusal(entry.name, converted, others);
		if (refused) return { script: before, refused };
		script = entry.rename(script, converted);
		scope?.set(entry.key, converted);
	}
	return { script, refused: null };
}
