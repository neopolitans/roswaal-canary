/**
 * Convert to Expression and Convert to Code Block (canary.339): nodes folded
 * into one Luau Expression or one Code Block, the reverse of Convert to Nodes
 * (syncback's `unfold`). The author asked for the three together on 11 Dec
 * 2026, so a developer chooses how each piece of code is seen.
 *
 * Each is held to what Convert to Nodes is held to: the graph after it writes
 * the same Luau, spacing aside, or nothing changes and the reason is said.
 * The text a fold holds is the compiler's own, never written here:
 *
 * - **A Code Block** holds the lines the folded steps compiled to, from the
 *   source map.
 * - **A Luau Expression** holds the text the compiler wrote where its value
 *   is read: the graph compiled again with a placeholder name in the folded
 *   nodes' place, and the expression is what stood where the name stands.
 */

import type { Registry } from "./nodes/index.js";
import type { GraphNode, Link, NodeScript } from "./schema.js";
import { continuationOf, execPins, sameTokens, splitDraft, tokensOf } from "./syncback.js";

export interface FoldCompile {
	code: string;
	sourceMap: readonly { line: number; node: string; comment?: string }[];
}

export interface FoldInput {
	script: NodeScript;
	registry: Registry;
	/** The nodes picked. */
	nodes: readonly string[];
	compile: (script: NodeScript) => FoldCompile;
	/** Prefix for the id of the node made. */
	idPrefix: string;
	/** Hears the Luau before and after where the two differ, for tests and debugging. */
	trace?: (before: string, after: string) => void;
}

export type FoldResult =
	| { ok: true; script: NodeScript; folded: string[]; made: string }
	| { ok: false; reason: string };

const NEWLINE = String.fromCharCode(10);

/**
 * Nodes the compiler writes at the top of the file, whoever reads them: a
 * service's local, a require. Never folded into a Code Block: the block reads
 * them by name, as the file does.
 */
const HOISTED: ReadonlySet<string> = new Set([
	"roblox.getService",
	"module.requirePath",
	"module.requireTop",
	"module.require",
]);

/** The body's tokens: what the check compares, the header left out. */
const bodyTokens = (code: string) => tokensOf(splitDraft(code).body.join(NEWLINE));

/** A node's title, for a reason. */
function titleOf(script: NodeScript, registry: Registry, id: string): string {
	const node = script.nodes.find((n) => n.id === id);
	return (node && registry.get(node.def)?.title) ?? "a node";
}

/** Whether a node has any execution pin: a step, not a value. */
function isStep(node: GraphNode, registry: Registry): boolean {
	const pins = execPins(node, registry);
	return pins.ins.size > 0 || pins.outs.length > 0;
}

/**
 * The picked nodes, with the value nodes that feed only them, as far up as
 * that holds: what the text the fold takes was written from.
 */
function withFeeders(
	script: NodeScript,
	registry: Registry,
	picked: Set<string>,
	allowed: (node: GraphNode) => boolean = () => true,
): Set<string> {
	const set = new Set(picked);
	for (let grew = true; grew; ) {
		grew = false;
		for (const node of script.nodes) {
			if (set.has(node.id) || isStep(node, registry) || !allowed(node)) continue;
			const readers = script.links.filter((l) => l.from.node === node.id);
			if (readers.length > 0 && readers.every((l) => set.has(l.to.node))) {
				set.add(node.id);
				grew = true;
			}
		}
	}
	return set;
}

/**
 * A node outside the set that names something declared inside it -- a Get
 * Local its Declare Local, a Get Variable the script variable an Initialize
 * Variable inside declares: the reason not to fold.
 */
function namedFromOutside(script: NodeScript, set: Set<string>): string | undefined {
	const variables = new Set(
		script.nodes
			.filter(
				(n) => set.has(n.id) && n.def === "variable.init" && typeof n.config?.variable === "string",
			)
			.map((n) => n.config?.variable as string),
	);
	for (const node of script.nodes) {
		if (set.has(node.id) || !node.config) continue;
		if (typeof node.config.variable === "string" && variables.has(node.config.variable))
			return node.id;
		const text = JSON.stringify(node.config);
		for (const id of set) if (text.includes(`"${id}"`)) return node.id;
	}
	return undefined;
}

/**
 * The picked steps with what runs inside them: a loop's Body, an If's True
 * and False, followed step by step to their ends. Only the step's own way
 * on (its continuation) leads out.
 */
function withBodies(script: NodeScript, registry: Registry, picked: Set<string>): Set<string> {
	const set = new Set(picked);
	const visit = (id: string, inner: boolean) => {
		const node = script.nodes.find((n) => n.id === id);
		if (!node) return;
		const next = continuationOf(node, registry);
		for (const pin of execPins(node, registry).outs) {
			if (!inner && pin === next) continue;
			for (const l of script.links.filter((x) => x.from.node === id && x.from.pin === pin)) {
				if (set.has(l.to.node)) continue;
				set.add(l.to.node);
				visit(l.to.node, true);
			}
		}
	};
	for (const id of picked) visit(id, false);
	return set;
}

/** The script with `set` taken out and `made` in its place, the wires given. */
function replaced(
	script: NodeScript,
	set: Set<string>,
	made: GraphNode,
	links: Link[],
): NodeScript {
	return {
		...script,
		nodes: [...script.nodes.filter((n) => !set.has(n.id)), made],
		links: [...script.links.filter((l) => !set.has(l.from.node) && !set.has(l.to.node)), ...links],
	};
}

/** The graph a set's nodes are drawn in, if they share one. */
function sharedGraph(nodes: GraphNode[]): { graph?: string } | null {
	const graphs = new Set(nodes.map((n) => n.graph ?? ""));
	if (graphs.size !== 1) return null;
	const [graph] = graphs;
	return graph ? { graph } : {};
}

/** Convert to Code Block: steps, with what feeds only them, as one Code Block of their lines. */
export function foldToBlock(input: FoldInput): FoldResult {
	const { script, registry } = input;
	const picked = new Set(input.nodes.filter((id) => script.nodes.some((n) => n.id === id)));
	if (picked.size === 0) return { ok: false, reason: "Nothing picked to convert." };
	const steps = script.nodes.filter((n) => picked.has(n.id) && isStep(n, registry));
	if (steps.length === 0)
		return { ok: false, reason: "Only steps -- nodes with execution pins -- become a Code Block." };
	if (steps.some((n) => n.def === "script.begin" || n.def === "code.custom"))
		return { ok: false, reason: "Script Start and Code Blocks stay as they are." };
	// The file as it is, and where each node's lines are in it.
	const before = input.compile(script);
	const split = splitDraft(before.code);
	const all = before.sourceMap
		.map((e) => ({ node: e.node, comment: e.comment, at: e.line - 1 - split.offset }))
		.filter((e) => e.at >= 0);
	const linesOf = (id: string) => all.filter((e) => e.node === id).map((e) => e.at);

	// The steps with their bodies, then what feeds only them -- but not a
	// feeder written elsewhere in the file (a service's local, a require at the
	// top): it stays a node, and the Code Block reads it by name, as the file does.
	const stepSet = withBodies(script, registry, new Set(steps.map((n) => n.id)));
	const stepLines = [...stepSet].flatMap(linesOf);
	if (stepLines.length === 0)
		return { ok: false, reason: "These nodes write no lines of their own." };
	const lo = Math.min(...stepLines);
	const hi = Math.max(...stepLines);
	const set = withFeeders(
		script,
		registry,
		stepSet,
		(n) => !HOISTED.has(n.def) && linesOf(n.id).every((at) => at >= lo && at <= hi),
	);
	const nodes = script.nodes.filter((n) => set.has(n.id));
	const where = sharedGraph(nodes);
	if (!where) return { ok: false, reason: "The nodes are in different graphs." };

	// One way in, one way on, and no value or name read from outside.
	const execIn = (l: Link) => {
		const to = script.nodes.find((n) => n.id === l.to.node);
		return to !== undefined && execPins(to, registry).ins.has(l.to.pin);
	};
	const into = script.links.filter((l) => set.has(l.to.node) && !set.has(l.from.node));
	const out = script.links.filter((l) => set.has(l.from.node) && !set.has(l.to.node));
	const execInto = into.filter(execIn);
	if (execInto.length !== 1)
		return {
			ok: false,
			reason: "A Code Block has one way in: pick steps that follow on from each other.",
		};
	// A value wired in is read by its name, so it must have one, written above.
	const unnamed = into.find((l) => {
		if (execIn(l)) return false;
		const from = script.nodes.find((n) => n.id === l.from.node);
		if (from && HOISTED.has(from.def)) return false;
		const at = linesOf(l.from.node);
		return at.length === 0 || Math.min(...at) >= lo;
	});
	if (unnamed)
		return {
			ok: false,
			reason: `${titleOf(script, registry, unnamed.from.node)} is wired in from outside without a name to read it by: pick it too.`,
		};
	const execOut = out.filter(execIn);
	if (execOut.length > 1) return { ok: false, reason: "A Code Block has one way on." };
	const readOut = out.find((l) => !execIn(l));
	if (readOut)
		return {
			ok: false,
			reason: `${titleOf(script, registry, readOut.to.node)} reads a value from inside: a Code Block hands no value on.`,
		};
	const naming = namedFromOutside(script, set);
	if (naming)
		return {
			ok: false,
			reason: `${titleOf(script, registry, naming)} names something declared inside: a Code Block keeps its names to itself.`,
		};

	// What is declared at the top for them alone -- a feeder written elsewhere
	// that only they read -- would go with them: nothing would ask for it. A
	// service is declared for the script instead (Variables' Services), which
	// a Code Block reads by name; anything else is for the developer to declare.
	const left = withFeeders(script, registry, set);
	for (const id of set) left.delete(id);
	// Every service the file declared stays declared, in its order: the
	// script's own first, as the compiler writes them, then those nodes asked for.
	const services: string[] = [];
	const serviceNames = { ...(script.serviceNames ?? {}) };
	for (const line of split.body) {
		const found = /^local\s+([A-Za-z_]\w*)\s*=\s*game:GetService\("([^"]+)"\)$/.exec(line.trim());
		if (!found) continue;
		const [, local, name] = found;
		if (!services.includes(name)) services.push(name);
		if (local !== name) serviceNames[name] = local;
	}
	const modules = [...(script.modules ?? [])];
	for (const id of left) {
		const node = script.nodes.find((n) => n.id === id) as GraphNode;
		if (node.def === "roblox.getService") continue;
		const as = node.literals?.as;
		const name = node.def.startsWith("module.require") && as && "v" in as ? String(as.v) : "";
		const line = name
			? split.body.find((l) => l.trim().startsWith(`local ${name} = require(`))
			: undefined;
		const specifier = line ? /require\((.*)\)\s*$/.exec(line.trim())?.[1] : undefined;
		if (!specifier)
			return {
				ok: false,
				reason: `${titleOf(script, registry, id)} is declared for these nodes alone, and would go with them: declare it in Variables first.`,
			};
		if (!modules.some((m) => m.name === name))
			modules.push({ id: `${input.idPrefix}-module-${modules.length}`, name, specifier });
	}

	// Their lines, one run of the file with nothing else's in it: a comment
	// box over them (its lines carry the node it heads) goes into the code too.
	const entries = all.filter((e) => !e.comment);
	const boxes = new Set(all.filter((e) => e.comment && set.has(e.node)).map((e) => e.comment));
	const own = all.filter((e) => set.has(e.node)).map((e) => e.at);
	if (own.length === 0) return { ok: false, reason: "These nodes write no lines of their own." };
	const from = Math.min(...own);
	const to = Math.max(...own);
	const stranger = all.find((e) => e.at >= from && e.at <= to && !set.has(e.node));
	if (stranger)
		return {
			ok: false,
			reason: `${titleOf(script, registry, stranger.node)} is written among them: pick it too, or fewer.`,
		};
	const text = split.body.slice(from, to + 1);
	const indent = Math.min(
		...text.filter((l) => l.trim() !== "").map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0),
	);
	const first = steps.reduce((a, b) => {
		const at = (n: GraphNode) =>
			Math.min(...entries.filter((e) => e.node === n.id).map((e) => e.at));
		return at(b) < at(a) ? b : a;
	});
	const made: GraphNode = {
		id: `${input.idPrefix}-block`,
		def: "code.custom",
		x: first.x,
		y: first.y,
		...where,
		literals: {
			code: {
				t: "raw",
				v: text.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join(NEWLINE),
			},
		},
	};
	const links: Link[] = [{ ...execInto[0], to: { node: made.id, pin: "in" } }];
	if (execOut[0]) links.push({ ...execOut[0], from: { node: made.id, pin: "then" } });
	const gone = new Set([...set, ...left]);
	// A script variable an Initialize Variable here declared goes with it: the
	// Code Block's `local` declares it now. Kept, with no node to write it in
	// place, the compiler declared it again at the top as nil.
	const declared = new Set(
		script.nodes
			.filter((n) => gone.has(n.id) && n.def === "variable.init")
			.map((n) => n.config?.variable)
			.filter((v): v is string => typeof v === "string"),
	);
	const kept = script.variables.filter(
		(v) =>
			!declared.has(v.id) ||
			script.nodes.some((n) => !gone.has(n.id) && n.config?.variable === v.id),
	);
	const next: NodeScript = {
		...replaced(script, gone, made, links),
		variables: kept,
		comments: script.comments.filter((c) => !boxes.has(c.id)),
		...(services.length > 0 ? { services } : {}),
		...(Object.keys(serviceNames).length > 0 ? { serviceNames } : {}),
		...(modules.length > 0 ? { modules } : {}),
	};
	const after = input.compile(next).code;
	if (!sameTokens(bodyTokens(after), bodyTokens(before.code))) {
		input.trace?.(before.code, after);
		return {
			ok: false,
			reason: "As a Code Block they would not write the same Luau, so they stay nodes.",
		};
	}
	return { ok: true, script: next, folded: [...gone], made: made.id };
}

/** Convert to Expression: values, with what feeds only them, as one Luau Expression read where they were. */
export function foldToExpression(input: FoldInput): FoldResult {
	const { script, registry } = input;
	const picked = new Set(input.nodes.filter((id) => script.nodes.some((n) => n.id === id)));
	if (picked.size === 0) return { ok: false, reason: "Nothing picked to convert." };
	const pickedNodes = script.nodes.filter((n) => picked.has(n.id));
	if (pickedNodes.some((n) => isStep(n, registry)))
		return {
			ok: false,
			reason: "Only values -- nodes with no execution pins -- become a Luau Expression.",
		};
	if (pickedNodes.every((n) => n.def === "value.expression"))
		return { ok: false, reason: "It is a Luau Expression already." };
	const set = withFeeders(script, registry, picked);
	const nodes = script.nodes.filter((n) => set.has(n.id));
	const where = sharedGraph(nodes);
	if (!where) return { ok: false, reason: "The nodes are in different graphs." };
	const out = script.links.filter((l) => set.has(l.from.node) && !set.has(l.to.node));
	if (out.length !== 1)
		return {
			ok: false,
			reason:
				out.length === 0
					? "Nothing reads their value, so there is nowhere to write it."
					: "Their value is read in more than one place: as one expression it would be worked out each time.",
		};
	const naming = namedFromOutside(script, set);
	if (naming)
		return {
			ok: false,
			reason: `${titleOf(script, registry, naming)} names one of them: an expression has no name to be read by.`,
		};

	// What the compiler writes where the value is read: the graph again with
	// a placeholder name there, and the text that stood where it stands.
	const root = script.nodes.find((n) => n.id === out[0].from.node) as GraphNode;
	const mark = `__roswaal_fold_${input.idPrefix.replace(/\W/g, "_")}`;
	const expressionNode = (code: string): GraphNode => ({
		id: `${input.idPrefix}-expr`,
		def: "value.expression",
		x: root.x,
		y: root.y,
		...where,
		literals: { code: { t: "raw", v: code } },
	});
	const wire = (made: GraphNode): Link[] => [{ ...out[0], from: { node: made.id, pin: "result" } }];
	const before = input.compile(script);
	const marked = expressionNode(mark);
	const withMark = input.compile(replaced(script, set, marked, wire(marked)));
	const a = splitDraft(before.code).body;
	const b = splitDraft(withMark.code).body;
	const at = b.findIndex((l) => l.includes(mark));
	if (at === -1 || a.length !== b.length || b.filter((l) => l.includes(mark)).length !== 1)
		return {
			ok: false,
			reason: "Their value is not written in one place on one line, so it stays as nodes.",
		};
	const line = b[at];
	const prefix = line.slice(0, line.indexOf(mark));
	const suffix = line.slice(line.indexOf(mark) + mark.length);
	const was = a[at];
	const others = a.every((l, i) => i === at || l === b[i]);
	if (
		!others ||
		!was.startsWith(prefix) ||
		!was.endsWith(suffix) ||
		was.length < prefix.length + suffix.length
	)
		return {
			ok: false,
			reason: "Their value is not written in one place on one line, so it stays as nodes.",
		};
	const code = was.slice(prefix.length, was.length - suffix.length);
	const made = expressionNode(code);
	const next = replaced(script, set, made, wire(made));
	if (!sameTokens(bodyTokens(input.compile(next).code), bodyTokens(before.code)))
		return {
			ok: false,
			reason: "As one expression they would not write the same Luau, so they stay nodes.",
		};
	return { ok: true, script: next, folded: [...set], made: made.id };
}
