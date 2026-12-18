/**
 * Syncback by patch (1.1.0): a graph's generated Luau, edited, brought back
 * into the graph with as little of the graph changed as the edit allows.
 *
 * Bringing a file back by importing it whole (`POST /script/syncback`) loses
 * every position, colour and comment box, even on lines nobody touched. This
 * keeps them. The draft is compared with what the graph compiles to now,
 * line by line, and the compiler's source map says which nodes wrote each
 * line, so a node whose lines are all still there is kept as it is: same id,
 * place, colour, size and wires.
 *
 * ## How a patch is made
 *
 * The draft is imported whole, as Import as graph would, which settles what
 * every name means. Only the nodes made from changed lines are taken from
 * that import; the rest of it is used to know where they connect:
 *
 * - a node made from unchanged lines is matched to the old node that wrote
 *   them (same definition), and so are the Sequences, entries and values
 *   around a match that have the same shape;
 * - a new node is paired with a removed one of the same definition where it
 *   can be, in order, and then takes that node's id and place: it is
 *   *changed* rather than removed and added;
 * - what is left is added, placed by its neighbours, and wired in where the
 *   import wires it, with what a removed node led to following the new run.
 *
 * Every patch is compiled and checked against the draft: the patched graph
 * must write the same Luau, token for token. Where it does not, the change
 * is widened to the smallest statement holding it -- a branch, a loop, a
 * handler, a function -- and tried again, then to the whole file with nodes
 * still matched, then to a plain import as before. So a patch is never
 * wrong, only sometimes wider than it could be.
 *
 * Nothing here touches a file, and it runs in the time an edit allows: Live
 * Sync (phase 2) can call it on a pause in typing.
 */

import { commentHolds } from "./comments.js";
import type { Diagnostic } from "./compiler/emit.js";
import { viewOf } from "./functionGraph.js";
import { type ImportReport, importLuau, titleHeight } from "./import/fromLuau.js";
import type { ImportMode, TopLevelLocals } from "./import/modes.js";
import { diffLines, type ShownLine, shownLines } from "./lineDiff.js";
import { lineIndex, tokenize } from "./luau/lexer.js";
import { parseChunk } from "./luau/parser.js";
import { visitBlock } from "./luau/visit.js";
import { nodeBounds, resolvePins } from "./nodeBox.js";
import { FUNCTION_NODES } from "./nodes/flow.js";
import { nodeTitle, type Registry } from "./nodes/index.js";
import type {
	Comment,
	GraphNode,
	Link,
	Literal,
	NodeScript,
	ScriptModule,
	ScriptVariable,
} from "./schema.js";

export interface SourceMapEntry {
	line: number;
	node: string;
	comment?: string;
}

export interface SyncbackInput {
	/** The graph as it is now. */
	graph: NodeScript;
	/** What it compiles to now, with the compiler's source map. */
	compiled: { code: string; sourceMap: readonly SourceMapEntry[] };
	/** The Luau the developer wants the graph to say: the generated file, edited. */
	draft: string;
	registry: Registry;
	/** Compiles a graph as its project does, to check a patch writes what the draft says. */
	compile: (script: NodeScript) => { code: string; diagnostics: readonly Diagnostic[] };
	/** Prefix for the ids of nodes the patch adds. */
	idPrefix: string;
	/** Hears why each try at a patch was given up, for tests and debugging. */
	trace?: (message: string) => void;
	/**
	 * Code Blocks and Luau Expressions to make nodes of: Convert to Nodes.
	 * Their lines -- an expression's, those of what reads it -- are taken as
	 * changed though the draft has them as they were, and a Code Block is not
	 * kept as one, so the import's nodes for them stand.
	 */
	unfold?: readonly string[];
}

/** A node in the preview: what it is, and where. */
export interface NodeChange {
	id: string;
	title: string;
	/** The function graph it is drawn in, by its Declare Function's id. */
	graph?: string;
	/** The draft's line it comes from (added, changed), or the old file's (removed). */
	line?: number;
}

/**
 * How far the patch had to reach:
 * - `statement`: only the nodes the changed lines made;
 * - `block`: the smallest statement holding the change, whole (`block` says which);
 * - `file`: the whole file re-imported, with unchanged nodes still matched;
 * - `rebuild`: the whole file re-imported as Import as graph does, as before.
 */
export type SyncbackLevel = "statement" | "block" | "file" | "rebuild";

export interface SyncbackPreview {
	level: SyncbackLevel;
	/** The statements re-imported whole, at `block`: `function greet`, `for … do`. */
	blocks?: string[];
	added: NodeChange[];
	removed: NodeChange[];
	changed: NodeChange[];
	/** Nodes kept as they were. */
	kept: number;
	/** The draft against the Luau the graph writes now. */
	diff: ShownLine[];
	lines: { added: number; removed: number };
	/** Statements the patch made into Code nodes, and why. */
	code: { count: number; items: { line: number; text: string; why: "unnodeable" | "unparsed" }[] };
	/** What the draft declares that the graph did not, or no longer does. */
	declarations: {
		services: { added: string[]; removed: string[] };
		modules: { added: string[]; removed: string[] };
		variables: { added: string[]; removed: string[]; changed: string[] };
	};
	/** Comment boxes the draft adds, takes away or rewords, by their first line. */
	comments: { added: string[]; removed: string[]; changed: string[] };
	/** What Apply loses: comment boxes, colours, pins, layout. */
	lost: string[];
	/**
	 * What the patch takes away that is worth asking about before a
	 * whole-file patch: comment boxes (with their colours), the Variables
	 * panel's groups, and the variables and functions it takes away, by
	 * name. One renamed is kept: it is the one it was, under its new name.
	 */
	loses: { comments: number; groups: string[]; variables: string[]; functions: string[] };
	/** What the patched graph's compile says about the nodes it adds or changes. */
	diagnostics: { severity: "error" | "warning"; message: string; node?: string }[];
	/**
	 * Names the patch would change to follow the project's conventions. Empty
	 * until phase 3: naming conventions are not settings yet. Imported names
	 * compile as written.
	 */
	renames: { kind: "variable" | "local" | "function" | "parameter"; from: string; to: string }[];
	/** The import's own report, for its findings. */
	findings: ImportReport["findings"];
}

export type SyncbackResult =
	| { ok: true; script: NodeScript; preview: SyncbackPreview }
	| { ok: false; error: string; line?: number };

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** A generated file's mode lines and body, and where the body starts (0-based line). */
interface Split {
	directives: string[];
	body: string[];
	offset: number;
}

/** Splits generated Luau into its `--!` lines and its body, below the header. */
export function splitDraft(text: string): Split {
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	const i = lines.findIndex((l) => l.startsWith("-- roswaal-output:"));
	if (i === -1) {
		let k = 0;
		while (k < lines.length && lines[k].startsWith("--!")) k++;
		return { directives: lines.slice(0, k), body: lines.slice(k), offset: k };
	}
	const directives = lines.slice(0, i).filter((l) => l.startsWith("--!"));
	// The header ends with one blank line, which is the header's.
	const offset = lines[i + 1] === "" ? i + 2 : i + 1;
	return { directives, body: lines.slice(offset), offset };
}

const norm = (line: string) => line.trim().replace(/\s+/g, " ");

/** The line pairs two texts share, and the runs between them that differ. */
interface Alignment {
	/** For each draft line, the old line it is, or -1. */
	cOf: number[];
	/** For each old line, the draft line it is, or -1. */
	dOf: number[];
	hunks: { cStart: number; cEnd: number; dStart: number; dEnd: number }[];
}

/**
 * The old lines Convert to Nodes re-imports for a node: a Code Block's own;
 * a Luau Expression's, which has none of its own, the lines of what it is
 * read by, wire by wire, as the compiler writes it into them (canary.338).
 */
function unfoldLines(
	graph: NodeScript,
	oldLines: ReadonlyMap<string, number[]>,
	id: string,
	seen: Set<string> = new Set(),
): number[] {
	if (seen.has(id)) return [];
	seen.add(id);
	const own = oldLines.get(id);
	if (own) return own;
	return graph.links
		.filter((l) => l.from.node === id)
		.flatMap((l) => unfoldLines(graph, oldLines, l.to.node, seen));
}

/**
 * The alignment with the old lines given taken as not in the draft, and the
 * draft lines they were matched to as new: what Convert to Nodes re-imports.
 */
function unmatch(alignment: Alignment, lines: Iterable<number>): Alignment {
	const cOf = [...alignment.cOf];
	const dOf = [...alignment.dOf];
	for (const c of lines) {
		const d = dOf[c];
		if (d === undefined || d === -1) continue;
		dOf[c] = -1;
		cOf[d] = -1;
	}
	const hunks: Alignment["hunks"] = [];
	let pc = -1;
	let pd = -1;
	const pairs: [number, number][] = [];
	for (const [d, c] of cOf.entries()) if (c !== -1) pairs.push([c, d]);
	pairs.push([dOf.length, cOf.length]);
	for (const [c, d] of pairs) {
		if (c > pc + 1 || d > pd + 1) hunks.push({ cStart: pc + 1, cEnd: c, dStart: pd + 1, dEnd: d });
		pc = c;
		pd = d;
	}
	return { cOf, dOf, hunks };
}

function align(c: readonly string[], d: readonly string[]): Alignment {
	const ops = diffLines(c.map(norm).join("\n"), d.map(norm).join("\n"));
	const cOf = new Array<number>(d.length).fill(-1);
	const dOf = new Array<number>(c.length).fill(-1);
	const hunks: Alignment["hunks"] = [];
	let i = 0;
	let j = 0;
	let open: Alignment["hunks"][number] | null = null;
	for (const op of ops) {
		if (op.kind === "same") {
			if (open) {
				open.cEnd = i;
				open.dEnd = j;
				hunks.push(open);
				open = null;
			}
			cOf[j] = i;
			dOf[i] = j;
			i++;
			j++;
			continue;
		}
		open ??= { cStart: i, cEnd: i, dStart: j, dEnd: j };
		if (op.kind === "del") i++;
		else j++;
	}
	if (open) {
		open.cEnd = i;
		open.dEnd = j;
		hunks.push(open);
	}
	return { cOf, dOf, hunks };
}

/**
 * A text's tokens as the check compares them: no spaces, a comment by its
 * words, a string by what it holds, a number by its value. Two files that
 * say the same thing in the same order compare equal, however they are set
 * out.
 */
export function tokensOf(body: string): string[] {
	const out: string[] = [];
	for (const t of tokenize(body)) {
		if (t.kind === "whitespace" || t.kind === "eof") continue;
		if (t.kind === "comment") {
			const words = t.text
				.replace(/^--(\[=*\[)?-?/, "")
				.replace(/\]=*\]$/, "")
				.trim()
				.replace(/\s+/g, " ");
			if (words !== "") out.push(`--${words}`);
			continue;
		}
		if (t.kind === "number") {
			const v = Number(t.text);
			out.push(Number.isFinite(v) ? `n:${v}` : t.text);
			continue;
		}
		if (t.kind === "string") {
			const simple = /^(["'])(.*)\1$/s.exec(t.text);
			out.push(simple && !simple[2].includes("\\") ? `s:${simple[2]}` : t.text);
			continue;
		}
		out.push(t.text);
	}
	return out;
}

/**
 * Whether two texts' tokens say the same: the code token for token, in order,
 * and the comments by their words, wherever they stand. A comment written at
 * the end of a line comes back as a comment box, which the compiler writes on
 * the line above: the same file, as far as anything that runs it is concerned.
 */
export const sameTokens = (a: readonly string[], b: readonly string[]) => {
	const code = (t: readonly string[]) => t.filter((x) => !x.startsWith("--"));
	const words = (t: readonly string[]) =>
		t
			.filter((x) => x.startsWith("--"))
			.slice()
			.sort();
	const ca = code(a);
	const cb = code(b);
	const wa = words(a);
	const wb = words(b);
	return (
		ca.length === cb.length &&
		ca.every((t, i) => t === cb[i]) &&
		wa.length === wb.length &&
		wa.every((t, i) => t === wb[i])
	);
};

/**
 * The comments written after code on the draft's changed lines, by their
 * words: a comment box the import makes of one is new, though its node is not.
 */
function trailingComments(body: readonly string[], changed: ReadonlySet<number>): Set<string> {
	const out = new Set<string>();
	for (const k of changed) {
		const line = body[k];
		if (line === undefined) continue;
		let code = false;
		for (const t of tokenize(line)) {
			if (t.kind === "whitespace" || t.kind === "eof") continue;
			if (t.kind === "comment") {
				if (code) out.add(commentText(t.text));
				continue;
			}
			code = true;
		}
	}
	return out;
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

/** Ids are compared as JSON: a node is changed when what it says is. */
const said = (n: GraphNode) =>
	JSON.stringify([n.def, n.config ?? {}, n.literals ?? {}, n.label ?? ""]);

/** Replaces every string in `value` that is a key of `ids` with what it maps to. */
function remapIds<T>(value: T, ids: ReadonlyMap<string, string>): T {
	if (typeof value === "string") return (ids.get(value) ?? value) as T;
	if (Array.isArray(value)) return value.map((v) => remapIds(v, ids)) as T;
	if (value && typeof value === "object") {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value)) out[k] = remapIds(v, ids);
		return out as T;
	}
	return value;
}

/** Which pins of a node carry execution, by side. */
export function execPins(
	node: GraphNode,
	registry: Registry,
): { ins: Set<string>; outs: string[] } {
	const def = registry.get(node.def);
	if (!def) return { ins: new Set(), outs: [] };
	const { inputs, outputs } = resolvePins(def, node.config, node.literals);
	return {
		ins: new Set(inputs.filter((p) => p.kind === "exec").map((p) => p.id)),
		outs: outputs.filter((p) => p.kind === "exec").map((p) => p.id),
	};
}

/** The exec output a node's next statement hangs off, where it has one. */
export function continuationOf(node: GraphNode, registry: Registry): string | undefined {
	const { outs } = execPins(node, registry);
	if (outs.length === 1) return outs[0];
	return ["then", "completed", "after"].find((p) => outs.includes(p));
}

const isPure = (node: GraphNode, registry: Registry) => registry.get(node.def)?.pure === true;

/** Statements of the draft, with their lines, for widening a change to the one holding it. */
interface Holder {
	from: number;
	to: number;
	label: string;
}

function holdersOf(source: string, offset: number): Holder[] {
	const parsed = parseChunk(source);
	if (parsed.errors.length > 0) return [];
	const lineOf = lineIndex(source);
	const out: Holder[] = [];
	visitBlock(parsed.value, {
		stat: (stat) => {
			const from = lineOf(stat.start).line - 1 - offset;
			const to = lineOf(Math.max(stat.start, stat.end - 1)).line - 1 - offset;
			if (to > from) {
				const head = source.slice(stat.start, stat.end).split("\n")[0].trim();
				out.push({ from, to, label: head.length > 60 ? `${head.slice(0, 57)}…` : head });
			}
		},
	});
	return out;
}

interface Imported {
	script: NodeScript;
	report: ImportReport;
	/** Each node's draft lines, 0-based in the body. */
	lines: Map<string, { from: number; to: number }>;
	/** Code nodes made for statements that did not parse, by node id. */
	unparsed: Map<string, number>;
}

/**
 * The draft imported whole. A statement that does not parse is imported as a
 * placeholder, then made the Code node holding its text, so one typo does
 * not refuse the whole Apply.
 */
function importDraft(
	draft: Split,
	graph: NodeScript,
	alignment: Alignment,
	idPrefix: string,
	/** Rows on Sequences, as the graph's import mode lays a file out; off for a patch. */
	rows: boolean,
	/** Lines whose statements stay code: the Code Blocks the draft leaves as they were. */
	codeLines: readonly { from: number; to: number }[] = [],
): Imported | { error: string; line?: number } {
	const options = {
		name: graph.name,
		scriptClass: graph.scriptClass,
		target: graph.target,
		locals: (graph.importedAs?.locals ?? "variable") as TopLevelLocals,
		mode: (graph.importedAs?.mode ?? "tidy") as ImportMode,
		...(graph.importedAs?.codeRuns !== undefined ? { codeRuns: graph.importedAs.codeRuns } : {}),
		idPrefix,
		rows,
		codeLines,
	};
	const head = draft.directives.length;
	const body = [...draft.body];
	const placeholders = new Map<number, string>();
	const wholeRuns = new Set<number>();
	const errorLine = (lines: readonly string[]) => {
		const source = [...draft.directives, ...lines].join("\n");
		const error = parseChunk(source).errors[0];
		return error && { at: lineIndex(source)(error.start).line - 1 - head, error };
	};
	/** Whether line `at` of `lines`, which read without error, is a statement by itself. */
	const standsAlone = (lines: readonly string[], at: number) => {
		const source = [...draft.directives, ...lines].join("\n");
		const lineOf = lineIndex(source);
		let alone = false;
		visitBlock(parseChunk(source).value, {
			stat: (stat) => {
				if (source.slice(stat.start, stat.end).trim() === lines[at].trim())
					alone ||= lineOf(stat.start).line - 1 - head === at;
			},
		});
		return alone;
	};
	for (let tries = 0; tries < 8; tries++) {
		const found = errorLine(body);
		if (!found) break;
		const { at, error } = found;
		// The changed run the error is in, taken as one statement of code.
		const hunk = alignment.hunks.find((h) => h.dEnd > h.dStart && at >= h.dStart && at < h.dEnd);
		if (!hunk || wholeRuns.has(hunk.dStart)) {
			return {
				error: `Line ${at + draft.offset + 1}: ${error.message}`,
				line: at + draft.offset + 1,
			};
		}
		// The line alone, where the file reads without it: a word half typed
		// under a line just changed is that line, not the run, and is said to
		// be on its own line (canary.399 named the one above).
		//
		// Only where nothing is left unread, and the line stood as a statement.
		// The line an error is found on may be one that closes what a line
		// above left open: the `}` under a field with no value yet, the `)`
		// under an argument list's last comma. Taken alone, it became that
		// value, the table or the call stayed open, and the error moved to the
		// statement after the run -- outside it, which was taken for the rest
		// reading well: "Line 13: Expected "}"…" of a line that was fine, and
		// the draft refused (the review of 18 Dec 2026). The run as one
		// statement, below, reads such lines together.
		if (!placeholders.has(at) && draft.body[at].trim() !== "") {
			const trial = [...body];
			trial[at] = `__roswaal_unparsed_${at}()`;
			if (!errorLine(trial) && standsAlone(trial, at)) {
				placeholders.set(at, draft.body[at].trim());
				body[at] = trial[at];
				continue;
			}
		}
		for (let k = hunk.dStart; k < hunk.dEnd; k++) {
			placeholders.delete(k);
			body[k] = draft.body[k];
		}
		wholeRuns.add(hunk.dStart);
		const text = draft.body.slice(hunk.dStart, hunk.dEnd);
		const indent = Math.min(
			...text.filter((l) => l.trim() !== "").map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0),
		);
		placeholders.set(
			hunk.dStart,
			text.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join("\n"),
		);
		body[hunk.dStart] = `__roswaal_unparsed_${hunk.dStart}()`;
		for (let k = hunk.dStart + 1; k < hunk.dEnd; k++) body[k] = "";
	}
	const result = importLuau([...draft.directives, ...body].join("\n"), options);
	if (!result.ok) return { error: result.error };
	const lines = new Map<string, { from: number; to: number }>();
	for (const [id, o] of Object.entries(result.origins))
		lines.set(id, { from: o.from - 1 - head, to: o.to - 1 - head });
	const unparsed = new Map<string, number>();
	const script = result.script;
	for (const [line, text] of placeholders) {
		const made = script.nodes.filter((n) => lines.get(n.id)?.from === line);
		const statement = made.find((n) => n.def === "code.custom") ?? made.find((n) => !n.graph || n);
		if (!statement) continue;
		const drop = new Set(made.filter((n) => n !== statement).map((n) => n.id));
		statement.def = "code.custom";
		delete statement.config;
		delete statement.label;
		statement.literals = { code: { t: "raw", v: text } };
		script.nodes = script.nodes.filter((n) => !drop.has(n.id));
		script.links = script.links.filter((l) => !drop.has(l.from.node) && !drop.has(l.to.node));
		unparsed.set(statement.id, line);
	}
	return { script, report: result.report, lines, unparsed };
}

/** The literal a value has where it can be a variable's default. */
function defaultOf(node: GraphNode, script: NodeScript): Literal | null {
	const wire = script.links.find((l) => l.to.node === node.id && l.to.pin === "value");
	if (!wire) return node.literals?.value ?? { t: "nil" };
	const source = script.nodes.find((n) => n.id === wire.from.node);
	if (source?.def !== "value.expression") return null;
	if (script.links.some((l) => l.to.node === source.id)) return null;
	const code = source.literals?.code;
	return code && (code.t === "raw" || code.t === "string") ? { t: "raw", v: code.v } : null;
}

/** A comment token's words, as a graph keeps them. */
function commentText(raw: string): string {
	const block = /^--\[(=*)\[([\s\S]*)\]\1\]$/.exec(raw);
	if (block) {
		const lines = block[2]
			.replace(/^\n/, "")
			.replace(/\n[ \t]*$/, "")
			.split("\n");
		const indent = Math.min(
			...lines.filter((l) => l.trim() !== "").map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0),
		);
		return lines
			.map((l) => l.slice(Number.isFinite(indent) ? indent : 0).trimEnd())
			.join("\n")
			.trim();
	}
	return raw.replace(/^---?/, "").replace(/^ /, "").trimEnd();
}

/**
 * The comment tokens written on lines of their own, by the line each ends on
 * (0-based in the body), with the line each starts on.
 */
function commentsByEnd(body: readonly string[]): Map<number, { start: number; text: string }> {
	const text = body.join("\n");
	const lineOf = lineIndex(text);
	const out = new Map<number, { start: number; text: string }>();
	for (const t of tokenize(text)) {
		if (t.kind !== "comment") continue;
		const start = lineOf(t.start);
		const lineStart = t.start - (start.column - 1);
		// Only a comment with nothing before it on its line.
		if (text.slice(lineStart, t.start).trim() !== "") continue;
		const end = lineOf(Math.max(t.start, t.end - 1)).line - 1;
		out.set(end, { start: start.line - 1, text: t.text });
	}
	return out;
}

/**
 * Script variables, as the compiler declares them: the import makes each
 * file-level `local` an Initialize Variable node, which writes the same line
 * but is not the variable the graph had. Where the old graph declared a
 * variable (no Initialize node), the import's is folded back into a
 * declaration -- its default, its type, and the group and description the
 * compiler writes as comments above it (decision 4) -- so an unchanged
 * declaration stays one.
 */
function foldDeclarations(
	imported: Imported,
	old: NodeScript,
	draftBody: readonly string[],
	registry: Registry,
): { folded: Set<string>; variables: Set<string>; consumedComments: Set<string> } {
	const script = imported.script;
	const folded = new Set<string>();
	const variables = new Set<string>();
	const consumedComments = new Set<string>();
	const oldInits = new Set(
		old.nodes
			.filter((n) => n.def === "variable.init")
			.map((n) => String((n.config as { variable?: unknown } | undefined)?.variable ?? "")),
	);
	const oldByName = new Map(old.variables.map((v) => [v.name, v]));
	// Statements in the order the draft has them: a declaration folds only
	// while nothing but declarations comes before it, as the compiler writes them.
	const statements = script.nodes
		.filter(
			(n) =>
				!n.graph &&
				!isPure(n, registry) &&
				imported.lines.has(n.id) &&
				n.def !== "script.begin" &&
				n.def !== "flow.sequence",
		)
		.sort((a, b) => (imported.lines.get(a.id)?.from ?? 0) - (imported.lines.get(b.id)?.from ?? 0));
	const inits: GraphNode[] = [];
	// A line that initialises a variable may make its value's nodes too, as
	// a `require` does: the line is a declaration, whatever else is on it.
	const initLines = new Set(
		statements.filter((n) => n.def === "variable.init").map((n) => imported.lines.get(n.id)?.from),
	);
	for (const node of statements) {
		if (node.def === "type.declareTop") continue;
		if (node.def === "variable.init") inits.push(node);
		else if (!initLines.has(imported.lines.get(node.id)?.from)) break;
	}
	// Only one the old graph declared folds; the others stay as the import made them.
	const folds = (node: GraphNode) => {
		const variable = script.variables.find(
			(v) => v.id === (node.config as { variable?: string } | undefined)?.variable,
		);
		const before = variable ? oldByName.get(variable.name) : undefined;
		return (
			variable !== undefined &&
			before !== undefined &&
			!oldInits.has(before.id) &&
			defaultOf(node, script) !== null
		);
	};
	if (!inits.some(folds)) return { folded, variables, consumedComments };

	const comments = commentsByEnd(draftBody);
	let group = "";
	let previousLine = -2;
	for (const node of inits) {
		const line = imported.lines.get(node.id)?.from ?? 0;
		if (!folds(node)) {
			previousLine = line;
			continue;
		}
		const variable = script.variables.find(
			(v) => v.id === (node.config as { variable?: string } | undefined)?.variable,
		) as ScriptVariable;
		const before = oldByName.get(variable.name) as ScriptVariable;
		// The comments directly above, first to last.
		const above: string[] = [];
		let at = line - 1;
		for (let c = comments.get(at); c; c = comments.get(at)) {
			above.unshift(commentText(c.text));
			at = c.start - 1;
		}
		// A run of declarations starts after a blank line, or where nothing above is a declaration.
		const runStart = previousLine !== line - 1 - above.length;
		let description: string | undefined;
		if (runStart) {
			group = "";
			if (above.length >= 2) {
				group = above[0];
				description = above.slice(1).join("\n");
			} else if (above.length === 1) {
				const one = above[0];
				const wasGroup = (before.group?.trim() ?? "") === one;
				const wasDescription = (before.description ?? "") === one;
				if (wasGroup || (!wasDescription && before.group)) group = one;
				else description = one;
			}
		} else if (above.length > 0) {
			description = above.join("\n");
		}
		const annotated = /^\s*(local|const)\s+[A-Za-z_][A-Za-z0-9_]*\s*:/.test(draftBody[line] ?? "");
		const value = defaultOf(node, script) as Literal;
		const index = script.variables.indexOf(variable);
		script.variables[index] = {
			id: variable.id,
			name: variable.name,
			type: annotated ? variable.type : before.type,
			default: value,
			...(description ? { description } : {}),
			...(before.const ? { const: true } : {}),
			...(group ? { group } : {}),
		};
		previousLine = line;
		folded.add(node.id);
		variables.add(variable.id);
	}

	// Out of the flow: what led to each folded node now leads to what followed it.
	const gone = new Set<string>(folded);
	for (const link of script.links) {
		if (folded.has(link.to.node) && link.to.pin === "value") {
			const source = script.nodes.find((n) => n.id === link.from.node);
			if (source && isPure(source, registry)) gone.add(source.id);
		}
	}
	for (const id of folded) {
		const into = script.links.filter((l) => l.to.node === id && l.to.pin === "in");
		const next = script.links.find((l) => l.from.node === id && l.from.pin === "then");
		for (const link of into) {
			if (next) link.to = { ...next.to };
		}
		if (next) script.links = script.links.filter((l) => l !== next);
	}
	script.links = script.links.filter(
		(l) => !(gone.has(l.to.node) && !(l.to.pin === "in" && !folded.has(l.from.node))),
	);
	script.links = script.links.filter((l) => !gone.has(l.from.node) && !gone.has(l.to.node));
	script.nodes = script.nodes.filter((n) => !gone.has(n.id));
	// A box the import drew round the folded lines is now their comments, above.
	for (const comment of script.comments) {
		if (comment.graph) continue;
		const view = viewOf({ ...script, nodes: [...script.nodes, ...inits] }, null);
		const holds = [...commentHolds(view, registry, comment)];
		if (holds.length > 0 && holds.every((id) => folded.has(id))) consumedComments.add(comment.id);
	}
	script.comments = script.comments.filter((c) => !consumedComments.has(c.id));
	return { folded, variables, consumedComments };
}

interface Attempt {
	script: NodeScript;
	added: string[];
	removed: string[];
	paired: Map<string, string>;
	kept: number;
	/** Each fresh node's draft lines, as the try saw them. */
	lines: ReadonlyMap<string, { from: number; to: number }>;
}

/** What stays the same for every attempt at a patch. */
interface Context {
	input: SyncbackInput;
	old: NodeScript;
	imported: Imported;
	/** The old file's body lines each node wrote (0-based), from the source map. */
	oldLines: Map<string, number[]>;
	/** The old file's body lines each comment's header is on. */
	commentLines: Map<string, number[]>;
	/** The node each old comment heads. */
	commentHeads: Map<string, string>;
	alignment: Alignment;
	draft: Split;
	/** The body of what the graph compiles to now. */
	oldBody: readonly string[];
	/** The import's variables folded back into the declarations the old graph had. */
	foldedVariables: ReadonlySet<string>;
}

/**
 * A Code Block the change runs through stays a Code Block: the import's
 * nodes for its lines, which it would otherwise make of them, are folded
 * into one Code node holding the lines as the draft has them, so editing a
 * line of code inside one changes its text rather than taking it apart.
 * Left as the import made them where those nodes are read from outside.
 */
function keepCodeBlocks(
	ctx: Context,
	changed: ReadonlySet<number>,
	cKept: (c: number) => boolean,
): { script: NodeScript; lines: Map<string, { from: number; to: number }> } {
	const { old, imported, alignment, input } = ctx;
	const registry = input.registry;
	let script = imported.script;
	const lines = new Map(imported.lines);
	let made = 0;
	for (const block of old.nodes) {
		if (block.def !== "code.custom" || input.unfold?.includes(block.id)) continue;
		const own = ctx.oldLines.get(block.id);
		if (!own || own.every(cKept)) continue;
		const c1 = Math.min(...own);
		const c2 = Math.max(...own);
		let from = alignment.dOf[c1];
		if (from === -1) {
			let c = c1 - 1;
			while (c >= 0 && alignment.dOf[c] === -1) c--;
			from = c >= 0 ? alignment.dOf[c] + 1 : 0;
		}
		let to = alignment.dOf[c2];
		if (to === -1) {
			let c = c2 + 1;
			while (c < alignment.dOf.length && alignment.dOf[c] === -1) c++;
			to = c < alignment.dOf.length ? alignment.dOf[c] - 1 : ctx.draft.body.length - 1;
		}
		// Blank lines at either end are the block's neighbours', not its own.
		while (from <= to && ctx.draft.body[from].trim() === "") from++;
		while (to >= from && ctx.draft.body[to].trim() === "") to--;
		if (from > to || !changed.has(from)) continue;
		const inside = (id: string) => {
			const l = lines.get(id);
			return l !== undefined && l.from >= from && l.to <= to;
		};
		const taken = new Set(script.nodes.filter((n) => inside(n.id)).map((n) => n.id));
		if (taken.size === 0) continue;
		const execIn = (l: Link) => {
			const node = script.nodes.find((n) => n.id === l.to.node);
			return node !== undefined && execPins(node, registry).ins.has(l.to.pin);
		};
		const into = script.links.filter((l) => taken.has(l.to.node) && !taken.has(l.from.node));
		const outOf = script.links.filter((l) => taken.has(l.from.node) && !taken.has(l.to.node));
		// One way in, one way on, and nothing outside reading a value from inside.
		if (into.length !== 1 || !execIn(into[0])) continue;
		if (outOf.length > 1 || outOf.some((l) => !execIn(l))) continue;
		const first = script.nodes.find((n) => n.id === into[0].to.node) as GraphNode;
		const text = ctx.draft.body.slice(from, to + 1);
		const indent = Math.min(
			...text.filter((l) => l.trim() !== "").map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0),
		);
		made++;
		const id = `${input.idPrefix}-code${made}`;
		const code: GraphNode = {
			id,
			def: "code.custom",
			x: first.x,
			y: first.y,
			...(first.graph ? { graph: first.graph } : {}),
			literals: { code: { t: "raw", v: text.map((l) => l.slice(indent)).join("\n") } },
		};
		const links = script.links.filter((l) => !taken.has(l.from.node) && !taken.has(l.to.node));
		links.push({ ...into[0], to: { node: id, pin: "in" } });
		for (const l of outOf) links.push({ ...l, from: { node: id, pin: "then" } });
		const before = script;
		script = {
			...script,
			nodes: [...script.nodes.filter((n) => !taken.has(n.id)), code],
			links,
			comments: script.comments.filter((c) => {
				const held = [...commentHolds(viewOf(before, c.graph ?? null), registry, c)];
				return !held.some((h) => taken.has(h));
			}),
		};
		for (const t of taken) lines.delete(t);
		lines.set(id, { from, to });
	}
	return { script, lines };
}

/**
 * One try at a patch, with the draft lines in `changed` re-imported and
 * everything else kept. Null when it cannot be wired in cleanly.
 */
function attempt(
	ctx: Context,
	given: ReadonlySet<number>,
	whole: boolean,
	/** Values feeding only what went go too; off keeps them, for a value whose node writes a line of its own at the top (a `require`). */
	cascade: boolean,
): Attempt | null {
	const { old, imported, alignment, input } = ctx;
	const registry = input.registry;
	const fail = (why: string): null => {
		input.trace?.(why);
		return null;
	};
	const changed = new Set(given);

	// Old lines still in the draft, outside the change.
	const cKept = (c: number) => {
		const d = alignment.dOf[c];
		return d !== -1 && !changed.has(d);
	};
	const oldById = new Map(old.nodes.map((n) => [n.id, n]));

	// A node whose lines are one run of text -- a Code Block, a call set out
	// over several lines -- is changed by a line typed in between them, though
	// none of its own changed. A block's lines have its body's between them.
	const splitInside = (lines: readonly number[]) => {
		const from = Math.min(...lines);
		const to = Math.max(...lines);
		if (to - from + 1 !== new Set(lines).size) return false;
		const d1 = alignment.dOf[from];
		const d2 = alignment.dOf[to];
		if (d1 === -1 || d2 === -1) return false;
		for (let d = d1 + 1; d < d2; d++) if (changed.has(d)) return true;
		return false;
	};

	// A statement is changed whole: a node is re-imported with all its lines,
	// on either side, so one line changed in a three-line call takes the call.
	for (let grew = !whole; grew; ) {
		grew = false;
		for (const lines of ctx.oldLines.values()) {
			if (lines.every(cKept) && !splitInside(lines)) continue;
			for (const c of lines) {
				const d = alignment.dOf[c];
				if (d !== -1 && !changed.has(d)) {
					changed.add(d);
					grew = true;
				}
			}
		}
		for (const l of imported.lines.values()) {
			let hit = false;
			for (let d = l.from; d <= l.to && !hit; d++) hit = changed.has(d);
			if (!hit) continue;
			for (let d = l.from; d <= l.to; d++)
				if (!changed.has(d)) {
					changed.add(d);
					grew = true;
				}
		}
	}

	const { script: fresh, lines: freshLines } = whole
		? { script: imported.script, lines: imported.lines }
		: keepCodeBlocks(ctx, changed, cKept);
	const freshById = new Map(fresh.nodes.map((n) => [n.id, n]));

	// -- the old side: which nodes the change touches -----------------------
	const touched = new Set<string>();
	for (const node of old.nodes) {
		const lines = ctx.oldLines.get(node.id);
		if (whole && !isPure(node, registry)) touched.add(node.id);
		else if (lines?.some((c) => !cKept(c))) touched.add(node.id);
	}
	// Sequences and the like write no line: inside a touched statement, they are touched.
	const execInto = (script: NodeScript, id: string) =>
		script.links.filter(
			(l) => l.to.node === id && execPins(nodeOf(script, l.to.node), registry).ins.has(l.to.pin),
		);
	const nodeOf = (script: NodeScript, id: string) =>
		(script === old ? oldById.get(id) : freshById.get(id)) as GraphNode;
	for (let grew = true; grew; ) {
		grew = false;
		for (const node of old.nodes) {
			if (touched.has(node.id) || ctx.oldLines.has(node.id) || isPure(node, registry)) continue;
			const into = execInto(old, node.id);
			if (into.length > 0 && into.every((l) => touched.has(l.from.node))) {
				touched.add(node.id);
				grew = true;
			}
		}
	}

	// -- the new side: which nodes the change made --------------------------
	const made = new Set<string>();
	for (const node of fresh.nodes) {
		const lines = freshLines.get(node.id);
		if (whole) made.add(node.id);
		else if (lines) {
			for (let d = lines.from; d <= lines.to; d++) if (changed.has(d)) made.add(node.id);
		}
	}
	for (let grew = true; grew; ) {
		grew = false;
		for (const node of fresh.nodes) {
			if (made.has(node.id) || freshLines.has(node.id) || isPure(node, registry)) continue;
			const into = execInto(fresh, node.id);
			if (into.length > 0 && into.every((l) => made.has(l.from.node))) {
				made.add(node.id);
				grew = true;
			}
		}
	}

	// -- matching what did not change ---------------------------------------
	/** Fresh id → old id, for nodes both sides agree are the same. */
	const match = new Map<string, string>();
	const matchedOld = new Set<string>();
	const oldAtLine = new Map<number, string[]>();
	for (const [id, lines] of ctx.oldLines)
		for (const c of lines) {
			const at = oldAtLine.get(c);
			if (at) {
				if (!at.includes(id)) at.push(id);
			} else oldAtLine.set(c, [id]);
		}
	for (const node of fresh.nodes) {
		if (made.has(node.id)) continue;
		const lines = freshLines.get(node.id);
		if (!lines) continue;
		const candidates: string[] = [];
		for (let d = lines.from; d <= lines.to; d++) {
			const c = alignment.cOf[d];
			if (c === -1) continue;
			for (const id of oldAtLine.get(c) ?? []) if (!candidates.includes(id)) candidates.push(id);
		}
		const found = candidates.find(
			(id) => !matchedOld.has(id) && !touched.has(id) && oldById.get(id)?.def === node.def,
		);
		if (found) {
			match.set(node.id, found);
			matchedOld.add(found);
		}
	}
	// The script's own entry, where each side has one.
	const begins = (s: NodeScript) => s.nodes.filter((n) => n.def === "script.begin");
	if (begins(fresh).length === 1 && begins(old).length === 1) {
		const [f] = begins(fresh);
		const [o] = begins(old);
		if (!made.has(f.id) && !touched.has(o.id) && !match.has(f.id)) {
			match.set(f.id, o.id);
			matchedOld.add(o.id);
		}
	}
	// Around a match, what has the same shape: a Sequence on the same pin, a value on the same input.
	const linksFrom = (s: NodeScript) => {
		const m = new Map<string, Link[]>();
		for (const l of s.links) {
			const k = `${l.from.node}/${l.from.pin}`;
			m.set(k, [...(m.get(k) ?? []), l]);
		}
		return m;
	};
	const linksInto = (s: NodeScript) => {
		const m = new Map<string, Link[]>();
		for (const l of s.links) {
			const k = `${l.to.node}/${l.to.pin}`;
			m.set(k, [...(m.get(k) ?? []), l]);
		}
		return m;
	};
	const oldFrom = linksFrom(old);
	const oldInto = linksInto(old);
	const tryMatch = (f: string, o: string): boolean => {
		if (match.has(f) || matchedOld.has(o) || made.has(f) || touched.has(o)) return false;
		if (freshById.get(f)?.def !== oldById.get(o)?.def) return false;
		match.set(f, o);
		matchedOld.add(o);
		return true;
	};
	for (let grew = true; grew; ) {
		grew = false;
		for (const [f, o] of [...match]) {
			for (const l of fresh.links) {
				if (l.from.node === f) {
					const there = oldFrom.get(`${o}/${l.from.pin}`) ?? [];
					if (
						there.length === 1 &&
						there[0].to.pin === l.to.pin &&
						tryMatch(l.to.node, there[0].to.node)
					)
						grew = true;
				}
				if (l.to.node === f) {
					const there = oldInto.get(`${o}/${l.to.pin}`) ?? [];
					if (
						there.length === 1 &&
						there[0].from.pin === l.from.pin &&
						tryMatch(l.from.node, there[0].from.node)
					)
						grew = true;
				}
			}
		}
	}

	// -- pairing what changed with what it replaces --------------------------
	const firstOld = (id: string) =>
		Math.min(...(ctx.oldLines.get(id) ?? [Number.POSITIVE_INFINITY]));
	const firstFresh = (id: string) => freshLines.get(id)?.from ?? Number.POSITIVE_INFINITY;
	const removedStatements = old.nodes
		.filter((n) => touched.has(n.id) && !isPure(n, registry))
		.sort((a, b) => firstOld(a.id) - firstOld(b.id));
	const madeStatements = fresh.nodes
		.filter((n) => made.has(n.id) && !isPure(n, registry))
		.sort((a, b) => firstFresh(a.id) - firstFresh(b.id));
	const paired = new Map<string, string>(); // fresh → old
	{
		const a = removedStatements;
		const b = madeStatements;
		const w = b.length + 1;
		const lcs = new Uint32Array((a.length + 1) * w);
		for (let i = a.length - 1; i >= 0; i--)
			for (let j = b.length - 1; j >= 0; j--)
				lcs[i * w + j] =
					a[i].def === b[j].def
						? lcs[(i + 1) * w + j + 1] + 1
						: Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
		let i = 0;
		let j = 0;
		while (i < a.length && j < b.length) {
			if (a[i].def === b[j].def) {
				paired.set(b[j].id, a[i].id);
				i++;
				j++;
			} else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) i++;
			else j++;
		}
	}
	// Their values, input by input, where the definitions agree.
	const pairedOld = new Set(paired.values());
	const pairValues = (f: string, o: string) => {
		for (const l of fresh.links) {
			if (l.to.node !== f) continue;
			const source = freshById.get(l.from.node);
			if (!source || !isPure(source, registry) || paired.has(source.id) || match.has(source.id))
				continue;
			const there = oldInto.get(`${o}/${l.to.pin}`)?.[0];
			const was = there ? oldById.get(there.from.node) : undefined;
			if (!was || was.def !== source.def || pairedOld.has(was.id) || matchedOld.has(was.id))
				continue;
			if (there?.from.pin !== l.from.pin) continue;
			paired.set(source.id, was.id);
			pairedOld.add(was.id);
			pairValues(source.id, was.id);
		}
	};
	for (const [f, o] of [...paired]) pairValues(f, o);

	// The fresh ids every surviving node goes by in the patch.
	const ids = new Map<string, string>();
	for (const [f, o] of match) ids.set(f, o);
	for (const [f, o] of paired) ids.set(f, o);
	const added = fresh.nodes.filter((n) => made.has(n.id) && !paired.has(n.id)).map((n) => n.id);
	for (const id of added) ids.set(id, id);
	// Variables and modules by name: a Get Variable reads the old one.
	const oldVarByName = new Map(old.variables.map((v) => [v.name, v.id]));
	for (const v of fresh.variables) {
		const was = oldVarByName.get(v.name);
		if (was) ids.set(v.id, was);
	}
	// A declaration renamed where it stands is the old variable, renamed.
	const renamed = renamedVariables(ctx, fresh);
	for (const [f, { was }] of renamed) ids.set(f, was.id);
	const oldModules = old.modules ?? [];
	for (const m of fresh.modules ?? []) {
		const was = oldModules.find((o) => o.name === m.name && o.specifier === m.specifier);
		if (was) ids.set(m.id, was.id);
	}

	// A paired node keeps its place; its function graph must be the one it is drawn in now.
	for (const [f, o] of [...paired]) {
		const fn = freshById.get(f)?.graph;
		const was = oldById.get(o)?.graph;
		if ((fn ? ids.get(fn) : undefined) !== was) {
			paired.delete(f);
			pairedOld.delete(o);
			ids.set(f, f);
			added.push(f);
		}
	}

	// A node from unchanged lines that the old graph wrote another way: the
	// old node on the same line, to wire a new run in beside.
	const twin = new Map<string, string>();
	for (const node of fresh.nodes) {
		if (made.has(node.id) || match.has(node.id) || isPure(node, registry)) continue;
		const lines = freshLines.get(node.id);
		if (!lines) continue;
		for (let d = lines.from; d <= lines.to && !twin.has(node.id); d++) {
			const c = alignment.cOf[d];
			if (c === -1) continue;
			const there = (oldAtLine.get(c) ?? []).find(
				(id) => !touched.has(id) && !isPure(oldById.get(id) as GraphNode, registry),
			);
			if (there) twin.set(node.id, there);
		}
	}
	const oldOut = new Map<string, Link[]>();
	for (const l of old.links) oldOut.set(l.from.node, [...(oldOut.get(l.from.node) ?? []), l]);
	// A new read of a name the old graph wires from the node declaring it --
	// `local result = Greeter.greet(...)` written by a call with a named
	// result -- is that wire, not a Get Local of a declaration not in the patch.
	const pinSub = new Map<string, { node: string; pin: string }>();
	// A file-level local the import made a script variable, which the old
	// graph declares with Declare Local: a new read of it reads that local.
	const oldNames = new Set(old.variables.map((v) => v.name));
	const swapped = new Map<string, GraphNode>();
	for (const id of added) {
		const node = freshById.get(id) as GraphNode;
		if (node.def !== "variable.get") continue;
		const ref = node.config as { variable?: string; name?: string } | undefined;
		const variable = fresh.variables.find((v) => v.id === ref?.variable);
		if (!variable || oldNames.has(variable.name)) continue;
		const init = fresh.nodes.find(
			(n) =>
				n.def === "variable.init" &&
				(n.config as { variable?: string } | undefined)?.variable === variable.id,
		);
		const there = init ? twin.get(init.id) : undefined;
		if (!there || oldById.get(there)?.def !== "local.declare") continue;
		swapped.set(id, {
			...node,
			def: "local.get",
			config: { local: there, name: variable.name },
		});
	}
	for (const id of [...added]) {
		const node = freshById.get(id) as GraphNode;
		if (node.def !== "local.get") continue;
		const declared = (node.config as { local?: string } | undefined)?.local;
		if (!declared || ids.has(declared)) continue;
		const there = twin.get(declared);
		if (!there) return fail(`${id} reads ${declared}, which has no node in the patch`);
		let pin: string | undefined;
		for (const l of fresh.links) {
			if (l.from.node !== id) continue;
			const reader = ids.get(l.to.node);
			const was = reader ? oldInto.get(`${reader}/${l.to.pin}`)?.[0] : undefined;
			if (was?.from.node === there) pin = was.from.pin;
		}
		if (!pin) {
			const outs = execPins(oldById.get(there) as GraphNode, registry).outs;
			const read = new Set(
				(oldOut.get(there) ?? []).filter((l) => !outs.includes(l.from.pin)).map((l) => l.from.pin),
			);
			if (read.size === 1) pin = [...read][0];
		}
		if (!pin) return fail(`${id} reads ${declared}: no single value on ${there}`);
		pinSub.set(`${id}/value`, { node: there, pin });
		added.splice(added.indexOf(id), 1);
		ids.delete(id);
	}

	// -- what goes -----------------------------------------------------------
	const removed = new Set<string>();
	for (const id of touched) if (!pairedOld.has(id)) removed.add(id);
	// A value feeding only what went or changed goes with it.
	if (cascade)
		for (let grew = true; grew; ) {
			grew = false;
			for (const node of old.nodes) {
				if (removed.has(node.id) || pairedOld.has(node.id) || matchedOld.has(node.id)) continue;
				if (!isPure(node, registry) || ctx.oldLines.has(node.id)) continue;
				const outs = oldOut.get(node.id) ?? [];
				if (
					outs.length > 0 &&
					outs.every((l) => removed.has(l.to.node) || pairedOld.has(l.to.node))
				) {
					removed.add(node.id);
					grew = true;
				}
			}
		}
	// A kept node whose value came from a node that went reads what the
	// draft gives it there now: the import's value for that input, with
	// whatever feeds it, joins the patch.
	const twinOf = new Map<string, string>();
	for (const [f, o] of match) twinOf.set(o, f);
	for (const x of old.links) {
		if (!removed.has(x.from.node) || removed.has(x.to.node) || pairedOld.has(x.to.node)) continue;
		const kept = twinOf.get(x.to.node);
		if (!kept) continue;
		const source = fresh.links.find((l) => l.to.node === kept && l.to.pin === x.to.pin);
		if (!source || ids.has(source.from.node)) continue;
		const take = [source.from.node];
		while (take.length > 0) {
			const id = take.pop() as string;
			const node = freshById.get(id);
			if (!node || ids.has(id) || !isPure(node, registry)) continue;
			ids.set(id, id);
			added.push(id);
			made.add(id);
			for (const l of fresh.links) if (l.to.node === id) take.push(l.from.node);
		}
	}

	// -- the nodes -----------------------------------------------------------
	const freshFor = new Map<string, GraphNode>();
	for (const [f, o] of paired) freshFor.set(o, freshById.get(f) as GraphNode);
	const counterpart = new Map<string, string>(); // old → fresh, for matched nodes
	for (const [f, o] of match) counterpart.set(o, f);
	const nodes: GraphNode[] = [];
	for (const node of old.nodes) {
		if (removed.has(node.id)) continue;
		const now = freshFor.get(node.id);
		if (now) {
			const config = now.config ? remapIds(now.config, ids) : undefined;
			const literals = now.literals ? remapIds(now.literals, ids) : undefined;
			const next: GraphNode = {
				id: node.id,
				def: now.def,
				x: node.x,
				y: node.y,
				...(literals ? { literals } : {}),
				...(config ? { config } : {}),
				...(now.label ? { label: now.label } : node.label ? { label: node.label } : {}),
				...(node.graph ? { graph: node.graph } : {}),
				...(node.inner ? { inner: node.inner } : now.inner ? { inner: now.inner } : {}),
				...(node.pinned ? { pinned: node.pinned } : {}),
			};
			nodes.push(next);
			continue;
		}
		const twin = counterpart.get(node.id);
		const fresher = twin ? freshById.get(twin) : undefined;
		if (fresher) {
			// A matched node: as it was, but for a blank line moved above it and a
			// reference to a node that has gone, which its twin says the new name of.
			let config = node.config;
			const blank = (fresher.config as { blankBefore?: unknown } | undefined)?.blankBefore;
			const had = (config as { blankBefore?: unknown } | undefined)?.blankBefore;
			// Only where the draft added or took away a blank line above it: the
			// compiler writes some blank lines of its own, which no node asks for.
			const first = freshLines.get(fresher.id)?.from ?? -1;
			const was = alignment.cOf[first] ?? -1;
			const blankNow = first > 0 && ctx.draft.body[first - 1]?.trim() === "";
			const blankThen = was > 0 && ctx.oldBody[was - 1]?.trim() === "";
			if (blank !== had && blankNow !== blankThen && !isPure(node, registry)) {
				const { blankBefore: _, ...rest } = config ?? {};
				config = { ...rest, ...(blank ? { blankBefore: blank } : {}) };
			}
			if (config) {
				for (const [key, value] of Object.entries(config)) {
					if (typeof value === "string" && removed.has(value)) {
						const theirs = (fresher.config as Record<string, unknown> | undefined)?.[key];
						const mapped = typeof theirs === "string" ? ids.get(theirs) : undefined;
						if (!mapped) return fail(`reference ${key} of ${node.id}`);
						config = { ...config, [key]: mapped };
					}
				}
			}
			nodes.push(config === node.config ? node : { ...node, config });
			continue;
		}
		nodes.push(node);
	}
	const addedNodes: GraphNode[] = [];
	for (const id of added) {
		const node = swapped.get(id) ?? (freshById.get(id) as GraphNode);
		if (node.graph && !ids.has(node.graph)) return fail(`graph of ${node.id}`);
		const copy: GraphNode = {
			...node,
			...(node.config ? { config: remapIds(node.config, ids) } : {}),
			...(node.literals ? { literals: remapIds(node.literals, ids) } : {}),
			...(node.graph ? { graph: ids.get(node.graph) } : {}),
		};
		addedNodes.push(copy);
	}
	nodes.push(...addedNodes);
	const byId = new Map(nodes.map((n) => [n.id, n]));
	// A reference to a node or variable that is not there would compile wrong.
	const surviving = new Set(nodes.map((n) => n.id));

	// -- the wires -----------------------------------------------------------
	const isNew = new Set<string>([...pairedOld, ...added]);
	const key = (l: { from: { node: string; pin: string }; to: { node: string; pin: string } }) =>
		`${l.from.node}/${l.from.pin}>${l.to.node}/${l.to.pin}`;
	let links: Link[] = old.links.filter(
		(l) =>
			surviving.has(l.from.node) &&
			surviving.has(l.to.node) &&
			// A changed node's values are the draft's.
			!(
				pairedOld.has(l.to.node) &&
				!execPins(byId.get(l.to.node) as GraphNode, registry).ins.has(l.to.pin)
			),
	);
	const have = new Set(links.map(key));
	const isExecOut = (node: string, pin: string) =>
		execPins(byId.get(node) as GraphNode, registry).outs.includes(pin);
	const displaced: { head: string; to: { node: string; pin: string } }[] = [];
	const before: {
		tail: string;
		upstream: { node: string; pin: string };
		target: { node: string; pin: string };
	}[] = [];
	let linkCount = 0;
	const addLink = (from: { node: string; pin: string }, to: { node: string; pin: string }) => {
		const k = key({ from, to });
		if (have.has(k)) return;
		have.add(k);
		linkCount++;
		links.push({ id: `${input.idPrefix}-w${linkCount}`, from, to });
	};
	for (const l of fresh.links) {
		const sub = pinSub.get(`${l.from.node}/${l.from.pin}`);
		const touchesNew = made.has(l.from.node) || made.has(l.to.node);
		if (!touchesNew) continue;
		let from =
			sub ??
			(ids.has(l.from.node)
				? { node: ids.get(l.from.node) as string, pin: l.from.pin }
				: undefined);
		let to = ids.has(l.to.node) ? { node: ids.get(l.to.node) as string, pin: l.to.pin } : undefined;
		const freshFrom = freshById.get(l.from.node) as GraphNode;
		const freshTo = freshById.get(l.to.node) as GraphNode;
		if (!sub && execPins(freshFrom, registry).outs.includes(l.from.pin)) {
			// An end the old graph wrote another way: the old node on its line,
			// unless the other end is a changed node, which keeps its old place.
			if (!from) {
				if (to && pairedOld.has(to.node)) continue;
				const there = twin.get(l.from.node);
				const pin = there ? continuationOf(oldById.get(there) as GraphNode, registry) : undefined;
				if (!there || !pin || l.from.pin !== continuationOf(freshFrom, registry))
					return fail(`unmapped wire ${l.from.node}.${l.from.pin} -> ${l.to.node}.${l.to.pin}`);
				from = { node: there, pin };
			}
			if (!to) {
				if (pairedOld.has(from.node)) continue;
				const there = twin.get(l.to.node);
				const ins = there ? [...execPins(oldById.get(there) as GraphNode, registry).ins] : [];
				if (!there || ins.length !== 1 || !execPins(freshTo, registry).ins.has(l.to.pin))
					return fail(`unmapped wire ${l.from.node}.${l.from.pin} -> ${l.to.node}.${l.to.pin}`);
				to = { node: there, pin: ins[0] };
			}
		}
		if (!from || !to)
			return fail(`unmapped wire ${l.from.node}.${l.from.pin} -> ${l.to.node}.${l.to.pin}`);
		const f = from.node;
		const t = to.node;
		const fromPin = from.pin;
		const toPin = to.pin;
		if (isExecOut(f, from.pin)) {
			// A statement is reached one way. One already reached from a node
			// kept as it was stays where it is; reached now from a new run, its
			// old way in leads to the start of that run instead.
			const into = links.filter(
				(x) =>
					x.to.node === t &&
					x.to.pin === toPin &&
					x.from.node !== f &&
					isExecOut(x.from.node, x.from.pin),
			);
			if (into.length > 0 && !isNew.has(f)) continue;
			for (const other of into) {
				before.push({ tail: f, upstream: other.from, target: other.to });
				links = links.filter((x) => x !== other);
				have.delete(key(other));
			}
			// An exec output leads one way: what it led to follows the new run.
			for (const other of links.filter(
				(x) => x.from.node === f && x.from.pin === fromPin && x.to.node !== t,
			)) {
				if (!isNew.has(other.to.node)) displaced.push({ head: t, to: other.to });
				links = links.filter((x) => x !== other);
				have.delete(key(other));
			}
		} else {
			for (const other of links.filter((x) => x.to.node === t && x.to.pin === toPin)) {
				links = links.filter((x) => x !== other);
				have.delete(key(other));
			}
		}
		addLink(from, to);
	}
	// What a removed node joined: the draft's wire between two kept nodes, where both ends are free.
	for (const l of fresh.links) {
		const f = match.get(l.from.node);
		const t = match.get(l.to.node);
		if (!f || !t) continue;
		if (have.has(key({ from: { node: f, pin: l.from.pin }, to: { node: t, pin: l.to.pin } })))
			continue;
		if (isExecOut(f, l.from.pin)) {
			const fromFree = !links.some((x) => x.from.node === f && x.from.pin === l.from.pin);
			const intoFree = !links.some((x) => x.to.node === t && x.to.pin === l.to.pin);
			if (fromFree && intoFree) addLink({ node: f, pin: l.from.pin }, { node: t, pin: l.to.pin });
		} else {
			const lost = old.links.some(
				(x) => x.to.node === t && x.to.pin === l.to.pin && removed.has(x.from.node),
			);
			const intoFree = !links.some((x) => x.to.node === t && x.to.pin === l.to.pin);
			if (lost && intoFree) addLink({ node: f, pin: l.from.pin }, { node: t, pin: l.to.pin });
		}
	}
	// A removed node's value read by a kept node must have come back from somewhere.
	for (const x of old.links) {
		if (!removed.has(x.from.node) || removed.has(x.to.node) || !surviving.has(x.to.node)) continue;
		if (execPins(oldById.get(x.to.node) as GraphNode, registry).ins.has(x.to.pin)) continue;
		if (pairedOld.has(x.to.node)) continue;
		if (!links.some((y) => y.to.node === x.to.node && y.to.pin === x.to.pin))
			return fail(`value lost into ${x.to.node}.${x.to.pin}`);
	}
	// What a new run displaced follows the run's last statement.
	for (const { head, to } of displaced) {
		let at = head;
		const seen = new Set<string>();
		for (;;) {
			if (seen.has(at)) return fail("loop");
			seen.add(at);
			const node = byId.get(at) as GraphNode;
			const pin = continuationOf(node, registry);
			if (!pin) return fail(`no continuation on ${at}`);
			const next = links.find((x) => x.from.node === at && x.from.pin === pin);
			if (!next) {
				addLink({ node: at, pin }, to);
				break;
			}
			if (next.to.node === to.node) break;
			if (!isNew.has(next.to.node)) return fail(`run meets ${next.to.node}`);
			at = next.to.node;
		}
	}
	// What led to a statement a new run now comes before leads to the run's first.
	for (const { tail, upstream, target } of before) {
		let head = tail;
		let reached = false;
		const seen = new Set<string>();
		for (;;) {
			if (seen.has(head)) return fail("loop");
			seen.add(head);
			const ins = execPins(byId.get(head) as GraphNode, registry).ins;
			const prev = links.find((x) => x.to.node === head && ins.has(x.to.pin));
			if (!prev) break;
			// The draft's own wire already leads there from the same place.
			if (prev.from.node === upstream.node && prev.from.pin === upstream.pin) {
				reached = true;
				break;
			}
			if (!isNew.has(prev.from.node)) {
				// The run already follows a kept statement: it ends a row there,
				// and the statement after it keeps the way in it had, as a
				// Sequence's next row does.
				links = links.filter(
					(x) => !(x.from.node === tail && x.to.node === target.node && x.to.pin === target.pin),
				);
				have.clear();
				for (const x of links) have.add(key(x));
				addLink(upstream, target);
				reached = true;
				break;
			}
			head = prev.from.node;
		}
		if (reached) continue;
		const ins = [...execPins(byId.get(head) as GraphNode, registry).ins];
		if (ins.length !== 1) return fail(`no way into ${head}`);
		addLink(upstream, { node: head, pin: ins[0] });
	}
	// An exec output leads one way, and an input takes one value.
	const outsSeen = new Set<string>();
	const insSeen = new Set<string>();
	for (const l of links) {
		if (isExecOut(l.from.node, l.from.pin)) {
			const k = `${l.from.node}/${l.from.pin}`;
			if (outsSeen.has(k)) return fail(`two wires from ${k}`);
			outsSeen.add(k);
		}
		const k = `${l.to.node}/${l.to.pin}`;
		if (insSeen.has(k)) return fail(`two wires into ${k}`);
		insSeen.add(k);
	}

	// -- where new nodes go ---------------------------------------------------
	const placed = new Map<string, { x: number; y: number }>();
	for (const n of nodes) if (!added.includes(n.id)) placed.set(n.id, { x: n.x, y: n.y });
	const near = new Map<string, string[]>();
	for (const l of fresh.links) {
		near.set(l.from.node, [...(near.get(l.from.node) ?? []), l.to.node]);
		near.set(l.to.node, [...(near.get(l.to.node) ?? []), l.from.node]);
	}
	const oldRects = nodes
		.filter((n) => !added.includes(n.id))
		.map((n) => ({ graph: n.graph ?? "", rect: nodeBounds(n, registry) }));
	type Box = { x: number; y: number; w: number; h: number };
	const meets = (r: Box, o: Box) =>
		r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h;
	const within = (r: Box, o: Box) =>
		r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;
	// A comment box's header goes above the first node inside it, so a new
	// node may sit in a box only where what it follows does.
	const overlaps = (n: GraphNode, boxes: readonly Comment[]) => {
		const r = nodeBounds(n, registry);
		return (
			oldRects.some((o) => o.graph === (n.graph ?? "") && meets(r, o.rect)) ||
			boxes.some((c) => (c.graph ?? "") === (n.graph ?? "") && meets(r, c))
		);
	};
	for (const node of addedNodes) {
		const own = freshById.get(node.id) as GraphNode;
		// The nearest node by wire that already has a place, in the same graph.
		const queue = [node.id];
		const seen = new Set(queue);
		let anchor: string | undefined;
		while (queue.length > 0 && !anchor) {
			const at = queue.shift() as string;
			for (const next of near.get(at) ?? []) {
				if (seen.has(next)) continue;
				seen.add(next);
				const mapped = ids.get(next);
				const other = freshById.get(next);
				if (mapped && placed.has(mapped) && (other?.graph ?? "") === (own.graph ?? "")) {
					anchor = next;
					break;
				}
				queue.push(next);
			}
		}
		if (anchor) {
			const there = placed.get(ids.get(anchor) as string) as { x: number; y: number };
			const theirs = freshById.get(anchor) as GraphNode;
			node.x = Math.round(there.x + (own.x - theirs.x));
			node.y = Math.round(there.y + (own.y - theirs.y));
			const beside = byId.get(ids.get(anchor) as string);
			const home = beside ? nodeBounds(beside, registry) : undefined;
			const boxes = old.comments.filter((c) => !home || !within(home, c));
			for (let step = 0; step < 12 && overlaps(node, boxes); step++) node.y += 120;
		}
		placed.set(node.id, { x: node.x, y: node.y });
	}

	// -- comments ------------------------------------------------------------
	const comments: Comment[] = [];
	const touchedComments = new Set<string>();
	for (const comment of old.comments) {
		const lines = ctx.commentLines.get(comment.id);
		if (whole || lines?.some((c) => !cKept(c))) touchedComments.add(comment.id);
	}
	const freshHead = (comment: Comment): { head: string; from: number } | undefined => {
		const view = viewOf(fresh, comment.graph ?? null);
		let best: { head: string; from: number } | undefined;
		for (const id of commentHolds(view, registry, comment)) {
			const from = freshLines.get(id)?.from;
			if (from !== undefined && (!best || from < best.from)) best = { head: id, from };
		}
		return best;
	};
	const draftComments = commentsByEnd(ctx.draft.body);
	const trailing = trailingComments(ctx.draft.body, changed);
	const freshNew: { comment: Comment; head?: string }[] = [];
	for (const comment of fresh.comments) {
		const at = freshHead(comment);
		if (whole) {
			freshNew.push({ comment, ...(at ? { head: at.head } : {}) });
			continue;
		}
		if (!at) continue;
		// The header's lines: the comments directly above its first statement.
		// A comment typed at the end of a changed line is new, on a node that is not.
		let isNewComment =
			(made.has(at.head) && !paired.has(at.head)) || trailing.has(comment.text.trim());
		let line = at.from - 1;
		for (let c = draftComments.get(line); c; c = draftComments.get(line)) {
			for (let k = c.start; k <= line; k++) if (changed.has(k)) isNewComment = true;
			line = c.start - 1;
		}
		if (isNewComment) freshNew.push({ comment, head: at.head });
	}
	const reused = new Set<string>();
	for (const comment of old.comments) {
		if (!touchedComments.has(comment.id)) {
			comments.push(comment);
			continue;
		}
		const head = ctx.commentHeads.get(comment.id);
		const twin = freshNew.find(
			(f) => f.head && ids.get(f.head) === head && !reused.has(f.comment.id),
		);
		if (!twin) continue;
		reused.add(twin.comment.id);
		const { comment: now } = twin;
		comments.push({
			...comment,
			text: now.text,
			...(now.style ? { style: now.style } : {}),
			...(now.doc ? { doc: remapIds(now.doc, ids) } : {}),
		});
		if (!now.style) delete comments[comments.length - 1].style;
		if (!now.doc) delete comments[comments.length - 1].doc;
	}
	for (const { comment } of freshNew) {
		if (reused.has(comment.id)) continue;
		const view = viewOf(fresh, comment.graph ?? null);
		const held = [...commentHolds(view, registry, comment)]
			.map((id) => ids.get(id))
			.filter((id): id is string => id !== undefined && byId.has(id))
			.map((id) => byId.get(id) as GraphNode);
		if (held.length === 0) continue;
		const rects = held.map((n) => nodeBounds(n, registry, true));
		const PAD = 18;
		const left = Math.min(...rects.map((r) => r.x)) - PAD;
		const right = Math.max(...rects.map((r) => r.x + r.w)) + PAD;
		const room = titleHeight(comment.text, right - left);
		const top = Math.min(...rects.map((r) => r.y)) - room;
		const bottom = Math.max(...rects.map((r) => r.y + r.h)) + PAD;
		comments.push({
			...comment,
			x: Math.round(left),
			y: Math.round(top),
			w: Math.round(right - left),
			h: Math.round(bottom - top),
			...(comment.graph ? { graph: ids.get(comment.graph) ?? comment.graph } : {}),
			...(comment.doc ? { doc: remapIds(comment.doc, ids) } : {}),
		});
	}

	// -- declarations ---------------------------------------------------------
	const variables = mergeVariables(old, fresh, ids, new Set(added), ctx.foldedVariables, renamed);
	// What a Get or Set Variable shows of a renamed one.
	const renamedTo = new Map(
		[...renamed].flatMap(([f, { was }]) => {
			const now = fresh.variables.find((v) => v.id === f);
			return now ? [[was.id, now.name] as const] : [];
		}),
	);
	if (renamedTo.size > 0)
		for (const [i, node] of nodes.entries()) {
			const ref = node.config as { variable?: unknown; name?: unknown } | undefined;
			const name = typeof ref?.variable === "string" ? renamedTo.get(ref.variable) : undefined;
			if (name !== undefined && typeof ref?.name === "string" && ref.name !== name)
				nodes[i] = { ...node, config: { ...node.config, name } };
		}
	// The import has no word for a declared module -- a `require` it reads
	// becomes a node -- so the graph's own stay while their lines do. One the
	// draft newly requires is the node the import made of it: a require is
	// only ever what the developer typed.
	const modules: ScriptModule[] = oldModules.filter((m) => {
		const name = m.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const line = new RegExp(`^\\s*local\\s+${name}\\s*(?::[^=]+)?=\\s*require\\b`);
		return ctx.draft.body.some((l) => line.test(l) && l.includes(m.specifier));
	});
	const services = mergeServices(old, fresh, ctx, changed);

	const script: NodeScript = {
		...old,
		typecheck: fresh.typecheck,
		...(fresh.native ? { native: fresh.native } : {}),
		...(fresh.optimize !== undefined ? { optimize: fresh.optimize } : {}),
		variables,
		modules,
		...services,
		nodes,
		links,
		comments,
	};
	if (!fresh.native) delete script.native;
	if (fresh.optimize === undefined) delete script.optimize;
	if (!services.services) delete script.services;
	if (!services.serviceNames) delete script.serviceNames;
	return {
		script,
		added,
		removed: [...removed],
		paired,
		kept: nodes.length - added.length - paired.size,
		lines: freshLines,
	};
}

/**
 * The draft's variables under the old ids where the names agree, in the
 * draft's order; an old one the import has no word for (a `const` kept as
 * code, say) stays where it was while its line does. A variable the import
 * made of an unchanged line the old graph wrote another way (a module's
 * require, say) is not one: only the changed lines add variables.
 */
function mergeVariables(
	old: NodeScript,
	fresh: NodeScript,
	ids: ReadonlyMap<string, string>,
	added: ReadonlySet<string>,
	folded: ReadonlySet<string>,
	/** Draft variables that are old ones renamed where they are declared: see `renamedVariables`. */
	renamed: ReadonlyMap<string, Renamed> = new Map(),
): ScriptVariable[] {
	const oldByName = new Map(old.variables.map((v) => [v.name, v]));
	const oldNames = new Set(old.variables.map((v) => v.name));
	const declaredBy = new Map<string, string>();
	for (const n of fresh.nodes)
		if (n.def === "variable.init")
			declaredBy.set(String((n.config as { variable?: unknown } | undefined)?.variable), n.id);
	const out: ScriptVariable[] = fresh.variables
		.filter(
			(v) => oldNames.has(v.name) || renamed.has(v.id) || added.has(declaredBy.get(v.id) ?? ""),
		)
		// One the import could not fold back is the old graph's still.
		.map((v) => {
			const rename = renamed.get(v.id);
			if (rename) {
				// Its description and group stay; what the line says is the draft's.
				const { was, typed } = rename;
				const now: ScriptVariable = { ...was, ...v, id: was.id, type: typed ? v.type : was.type };
				if (v.const === undefined) delete now.const;
				return now;
			}
			return oldByName.has(v.name) && !folded.has(v.id)
				? (oldByName.get(v.name) as ScriptVariable)
				: { ...v, id: ids.get(v.id) ?? v.id };
		});
	const names = new Set(out.map((v) => v.name));
	const renamedOld = new Set([...renamed.values()].map((r) => r.was.id));
	for (const [i, v] of old.variables.entries()) {
		if (names.has(v.name) || renamedOld.has(v.id)) continue;
		// Kept only where a node still reads it; otherwise the draft dropped it.
		const read = old.nodes.some(
			(n) => (n.config as { variable?: string } | undefined)?.variable === v.id,
		);
		if (!read) continue;
		const before = old.variables[i - 1];
		const at = before ? out.findIndex((o) => o.name === before.name) + 1 : 0;
		out.splice(at, 0, v);
	}
	return out;
}

/** An old variable a draft's declaration renames, and whether the line writes its type. */
interface Renamed {
	was: ScriptVariable;
	typed: boolean;
}

/** The line of `lines` declaring `name` at the top level, `local name` or `const name`, or -1. */
function declarationLine(lines: readonly string[], name: string): number {
	const word = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const declares = new RegExp(`^(?:local|const)\\s+${word}(?![A-Za-z0-9_])`);
	return lines.findIndex((line) => declares.test(line));
}

/**
 * Draft variables that are old ones renamed: an old variable's declaration
 * changed, in the same run of changed lines, into one of a name the old
 * graph does not have, one for one and in order. Kept under the old id, a
 * node that reads it reads it still, and the rename is a statement's patch
 * rather than a new variable beside one a node keeps.
 */
function renamedVariables(ctx: Context, fresh: NodeScript): Map<string, Renamed> {
	const out = new Map<string, Renamed>();
	const oldNames = new Set(ctx.old.variables.map((v) => v.name));
	const freshNames = new Set(fresh.variables.map((v) => v.name));
	const gone = ctx.old.variables
		.filter((v) => !freshNames.has(v.name))
		.map((v) => ({ v, at: declarationLine(ctx.oldBody, v.name) }))
		.filter(({ at }) => at !== -1 && ctx.alignment.dOf[at] === -1);
	const came = fresh.variables
		.filter((v) => !oldNames.has(v.name))
		.map((v) => ({ v, at: declarationLine(ctx.draft.body, v.name) }))
		.filter(({ at }) => at !== -1 && ctx.alignment.cOf[at] === -1);
	for (const h of ctx.alignment.hunks) {
		const was = gone.filter(({ at }) => at >= h.cStart && at < h.cEnd).sort((a, b) => a.at - b.at);
		const now = came.filter(({ at }) => at >= h.dStart && at < h.dEnd).sort((a, b) => a.at - b.at);
		if (was.length === 0 || was.length !== now.length) continue;
		for (const [i, { v, at }] of now.entries()) {
			// A type the line does not write is the old one's, not what the
			// import makes of the value.
			const typed = /^(?:local|const)\s+[A-Za-z_]\w*\s*:/.test(ctx.draft.body[at]);
			out.set(v.id, { was: was[i].v, typed });
		}
	}
	return out;
}

/**
 * The functions of `was` that `now` no longer has, by name. Not one renamed:
 * its declaration changed, in the same run of changed lines, into that of a
 * function the old graph does not have, one for one, as `renamedVariables`
 * reads a variable's.
 */
function goneFunctions(ctx: Context, was: readonly string[], now: readonly string[]): string[] {
	const gone = was.filter((name) => !now.includes(name));
	const came = now.filter((name) => !was.includes(name));
	if (gone.length === 0 || came.length === 0) return gone;
	const lineOf = (lines: readonly string[], name: string) => {
		const word = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const declares = new RegExp(`^\\s*(?:local\\s+)?function\\s+${word}\\s*[(<]`);
		return lines.findIndex((line) => declares.test(line));
	};
	const renamed = new Set<string>();
	for (const h of ctx.alignment.hunks) {
		const inOld = (at: number) => at >= h.cStart && at < h.cEnd;
		const inDraft = (at: number) => at >= h.dStart && at < h.dEnd;
		const from = gone.filter((name) => inOld(lineOf(ctx.oldBody, name)));
		const to = came.filter((name) => inDraft(lineOf(ctx.draft.body, name)));
		if (from.length > 0 && from.length === to.length) for (const name of from) renamed.add(name);
	}
	return gone.filter((name) => !renamed.has(name));
}

/** Each service a file's body fetches at its top, and the local it is fetched into. */
function serviceLocalsIn(body: readonly string[]): Map<string, string> {
	const out = new Map<string, string>();
	for (const line of body) {
		const m =
			/^local\s+([A-Za-z_]\w*)\s*(?::[^=]+)?=\s*game:GetService\(\s*["']([A-Za-z]+)["']\s*\)/.exec(
				line,
			);
		if (m && !out.has(m[2])) out.set(m[2], m[1]);
	}
	return out;
}

/** Services as the old graph declared them, and any the draft newly declares. */
function mergeServices(
	old: NodeScript,
	fresh: NodeScript,
	ctx: Context,
	changed: ReadonlySet<number>,
): Pick<NodeScript, "services" | "serviceNames"> {
	const declaredAt = new Map<string, number>();
	for (const [i, line] of ctx.draft.body.entries()) {
		const m =
			/^\s*local\s+[A-Za-z_]\w*\s*(?::[^=]+)?=\s*game:GetService\(\s*["']([A-Za-z]+)["']\s*\)/.exec(
				line,
			);
		if (m) declaredAt.set(m[1], i);
	}
	const now = fresh.services ?? [];
	const services = (old.services ?? []).filter((s) => now.includes(s));
	for (const s of now) {
		const at = declaredAt.get(s);
		if (!services.includes(s) && at !== undefined && changed.has(at)) services.push(s);
	}
	// The locals the compiler derives where the graph names none: the old
	// file's, and for a service it did not declare, a compile's that does.
	let derived: Map<string, string> | undefined;
	const derivedLocal = (s: string): string | undefined => {
		derived ??= serviceLocalsIn(ctx.oldBody);
		if (!derived.has(s) && !old.serviceNames?.[s]) {
			const { serviceNames: given, ...rest } = old;
			const probe: NodeScript = { ...rest, services };
			if (given) probe.serviceNames = given;
			for (const [name, local] of serviceLocalsIn(splitDraft(ctx.input.compile(probe).code).body))
				if (!derived.has(name)) derived.set(name, local);
		}
		return derived.get(s);
	};
	const serviceNames: Record<string, string> = {};
	for (const s of services) {
		const kept = old.serviceNames?.[s];
		if (kept) {
			if (kept !== s) serviceNames[s] = kept;
			continue;
		}
		const typed = fresh.serviceNames?.[s];
		if (!typed || typed === s) continue;
		// The local the Services style derives is the convention's, not a
		// name typed: kept, it would outlast the style it was derived in.
		if (typed === derivedLocal(s)) continue;
		serviceNames[s] = typed;
	}
	return {
		...(services.length > 0 ? { services } : {}),
		...(Object.keys(serviceNames).length > 0 ? { serviceNames } : {}),
	};
}

/**
 * A patched graph's service locals for being written as written: those it
 * keeps, and for a service it names none for, the one the draft has. For
 * every service the draft declares, a node's among them, not only those
 * the graph lists.
 *
 * `mergeServices` leaves out a local the Services style derives, so the
 * style goes on naming it. Written as written, no style names anything, and
 * without the draft's local the service was written under its own name: the
 * patch then never read as the draft, and an ordinary edit of a graph whose
 * Services style is not As typed fell through to a rebuild (the review of
 * 18 Dec 2026).
 */
function typedServiceNames(
	script: NodeScript,
	fresh: NodeScript,
): Record<string, string> | undefined {
	const names: Record<string, string> = { ...script.serviceNames };
	for (const [s, typed] of Object.entries(fresh.serviceNames ?? {}))
		if (names[s] === undefined && typed !== s) names[s] = typed;
	return Object.keys(names).length > 0 ? names : undefined;
}

// ---------------------------------------------------------------------------
// The entry point
// ---------------------------------------------------------------------------

/**
 * The graph the draft says, changed as little as the draft allows, and what
 * Apply would do. Answers; writes nothing.
 */
export function syncbackDraft(input: SyncbackInput): SyncbackResult {
	const { graph, compiled, registry } = input;
	const oldText = splitDraft(compiled.code);
	const draft = splitDraft(input.draft);

	const oldLines = new Map<string, number[]>();
	const commentLinesOf = new Map<string, number[]>();
	const commentHeads = new Map<string, string>();
	for (const entry of compiled.sourceMap) {
		const c = entry.line - 1 - oldText.offset;
		if (c < 0) continue;
		if (entry.comment) {
			commentLinesOf.set(entry.comment, [...(commentLinesOf.get(entry.comment) ?? []), c]);
			commentHeads.set(entry.comment, entry.node);
			continue;
		}
		oldLines.set(entry.node, [...(oldLines.get(entry.node) ?? []), c]);
	}
	const alignment = unmatch(
		align(oldText.body, draft.body),
		(input.unfold ?? []).flatMap((id) => unfoldLines(graph, oldLines, id)),
	);

	// Imported twice: whole, as the graph's import mode lays a file out, for
	// the whole-file tries; and without rows, for a patch into the layout the
	// graph already has.
	// A Code Block the draft leaves as it was stays code in the import, so a
	// local it declares is read as the file reads it, by name, and not as a
	// script variable the graph does not have: what lets a line beside it, or
	// another block converted, be patched in alone.
	const codeLines: { from: number; to: number }[] = [];
	for (const node of graph.nodes) {
		if (node.def !== "code.custom" || input.unfold?.includes(node.id)) continue;
		const own = oldLines.get(node.id);
		if (!own || own.some((c) => alignment.dOf[c] === -1)) continue;
		const at = own.map((c) => alignment.dOf[c] + draft.directives.length + 1);
		codeLines.push({ from: Math.min(...at), to: Math.max(...at) });
	}

	const whole = importDraft(draft, graph, alignment, input.idPrefix, true, codeLines);
	if ("error" in whole)
		return { ok: false, error: whole.error, ...(whole.line ? { line: whole.line } : {}) };
	const patch = importDraft(draft, graph, alignment, input.idPrefix, false, codeLines);
	if ("error" in patch)
		return { ok: false, error: patch.error, ...(patch.line ? { line: patch.line } : {}) };
	const raw = structuredClone(whole.script);
	const foldedWhole = foldDeclarations(whole, graph, draft.body, registry).variables;
	const foldedPatch = foldDeclarations(patch, graph, draft.body, registry).variables;

	const shared = {
		input,
		old: graph,
		oldLines,
		commentLines: commentLinesOf,
		commentHeads,
		alignment,
		draft,
		oldBody: oldText.body,
	};
	const patchCtx: Context = { ...shared, imported: patch, foldedVariables: foldedPatch };
	const wholeCtx: Context = { ...shared, imported: whole, foldedVariables: foldedWhole };

	const draftTokens = tokensOf(draft.body.join("\n"));
	const bodyTokens = (script: NodeScript) =>
		tokensOf(splitDraft(input.compile(script).code).body.join("\n"));
	// What the draft compiles to once imported: a patch may write that rather
	// than the draft's own text, where the import writes a line its own way.
	const references = [draftTokens, bodyTokens(whole.script), bodyTokens(patch.script)];
	const errorsOf = (diagnostics: readonly Diagnostic[]) =>
		diagnostics.filter((d) => d.severity === "error").length;
	const freshErrors = errorsOf(input.compile(raw).diagnostics);
	const check = (script: NodeScript) => {
		const out = input.compile(script);
		if (errorsOf(out.diagnostics) > freshErrors) {
			input.trace?.(
				`errors: ${out.diagnostics
					.filter((d) => d.severity === "error")
					.map((d) => d.message)
					.join("; ")}`,
			);
			return null;
		}
		const tokens = tokensOf(splitDraft(out.code).body.join("\n"));
		if (references.some((r) => sameTokens(tokens, r))) return out;
		if (input.trace) {
			let i = 0;
			while (i < tokens.length && tokens[i] === draftTokens[i]) i++;
			input.trace(
				`differs at token ${i}: wrote ${tokens.slice(Math.max(0, i - 3), i + 4).join(" ")} | draft ${draftTokens.slice(Math.max(0, i - 3), i + 4).join(" ")}`,
			);
		}
		return null;
	};

	// The levels to try: the change as it is, then each statement holding it, then the file.
	const source = [...draft.directives, ...draft.body].join("\n");
	const holders = holdersOf(source, draft.directives.length);
	const base = new Set<number>();
	for (const [d, c] of alignment.cOf.entries()) if (c === -1) base.add(d);
	const chains = alignment.hunks.map((h) =>
		holders
			.filter((s) =>
				h.dEnd > h.dStart
					? s.from <= h.dStart && s.to >= h.dEnd - 1 && (s.from < h.dStart || s.to > h.dEnd - 1)
					: s.from < h.dStart && s.to >= h.dStart,
			)
			.sort((a, b) => b.to - b.from - (a.to - a.from)),
	);
	const depth = Math.max(0, ...chains.map((c) => c.length));
	const tries: { level: SyncbackLevel; changed: Set<number>; whole: boolean; blocks?: string[] }[] =
		[{ level: "statement", changed: base, whole: false }];
	for (let k = 1; k <= depth; k++) {
		const changed = new Set(base);
		const blocks: string[] = [];
		for (const chain of chains) {
			const holder = chain[Math.max(0, chain.length - k)];
			if (!holder) continue;
			for (let d = holder.from; d <= holder.to; d++) changed.add(d);
			if (!blocks.includes(holder.label)) blocks.push(holder.label);
		}
		tries.push({ level: "block", changed, whole: false, blocks });
	}
	tries.push({ level: "file", changed: new Set(draft.body.keys()), whole: true });

	for (const t of tries) {
		input.trace?.(`try ${t.level}${t.blocks ? ` (${t.blocks.join(", ")})` : ""}`);
		const ctx = t.whole ? wholeCtx : patchCtx;
		for (const cascade of t.whole ? [true] : [true, false]) {
			const made = attempt(ctx, t.changed, t.whole, cascade);
			if (!made) continue;
			// Names as the graph had them; then as written, as an import has them.
			// A graph made in Roswaal stays one where it can: written as written,
			// it would keep every name as typed, and no convention would reach it.
			for (const asWritten of graph.asWritten ? [true] : [false, true]) {
				const script: NodeScript = { ...made.script };
				if (asWritten) {
					script.asWritten = true;
					// A graph made in Roswaal has its services' locals from the
					// Services style, which a graph written as written is not given.
					if (!graph.asWritten) {
						const names = typedServiceNames(script, ctx.imported.script);
						if (names) script.serviceNames = names;
					}
				} else delete script.asWritten;
				const out = check(script);
				if (!out) continue;
				return {
					ok: true,
					script,
					preview: previewOf(ctx, t.level, t.blocks, made, script, out.diagnostics, oldText),
				};
			}
		}
	}

	// The last resort, as before: the draft imported whole, under the graph's identity.
	const script: NodeScript = {
		...raw,
		id: graph.id,
		name: graph.name,
		scriptClass: graph.scriptClass,
		target: graph.target,
		...(graph.runContext ? { runContext: graph.runContext } : {}),
		...(graph.init ? { init: graph.init } : {}),
		...(graph.importedAs ? { importedAs: graph.importedAs } : {}),
	};
	const rebuilt: Attempt = {
		script,
		added: raw.nodes.map((n) => n.id),
		removed: graph.nodes.map((n) => n.id),
		paired: new Map(),
		kept: 0,
		lines: whole.lines,
	};
	const out = input.compile(script);
	return {
		ok: true,
		script,
		preview: previewOf(wholeCtx, "rebuild", undefined, rebuilt, script, out.diagnostics, oldText),
	};
}

function previewOf(
	ctx: Context,
	level: SyncbackLevel,
	blocks: string[] | undefined,
	made: Attempt,
	script: NodeScript,
	diagnostics: readonly Diagnostic[],
	oldText: Split,
): SyncbackPreview {
	const { old, imported, input } = ctx;
	const registry = input.registry;
	const title = (n: GraphNode) => nodeTitle(registry.get(n.def), n);
	const byId = new Map(script.nodes.map((n) => [n.id, n]));
	const oldById = new Map(old.nodes.map((n) => [n.id, n]));
	const draftLine = (freshId: string) => {
		const l = made.lines.get(freshId);
		return l ? l.from + ctx.draft.offset + 1 : undefined;
	};
	const oldLine = (id: string) => {
		const lines = ctx.oldLines.get(id);
		return lines ? Math.min(...lines) + oldText.offset + 1 : undefined;
	};
	const describe = (n: GraphNode, line?: number): NodeChange => ({
		id: n.id,
		title: title(n),
		...(n.graph ? { graph: n.graph } : {}),
		...(line !== undefined ? { line } : {}),
	});
	const added = made.added
		.map((id) => byId.get(id))
		.filter((n): n is GraphNode => n !== undefined)
		.map((n) => describe(n, draftLine(n.id)));
	const removed = made.removed
		.map((id) => oldById.get(id))
		.filter((n): n is GraphNode => n !== undefined)
		.map((n) => describe(n, oldLine(n.id)));
	const changed: NodeChange[] = [];
	let unchangedPairs = 0;
	for (const [f, o] of made.paired) {
		const before = oldById.get(o);
		const after = byId.get(o);
		if (!before || !after) continue;
		if (said(before) === said(after)) unchangedPairs++;
		else changed.push(describe(after, draftLine(f)));
	}

	// Code nodes the patch makes.
	const items: SyncbackPreview["code"]["items"] = [];
	const freshOf = new Map<string, string>();
	for (const [f, o] of made.paired) freshOf.set(o, f);
	for (const n of [...added, ...changed]) {
		const node = byId.get(n.id);
		if (node?.def !== "code.custom") continue;
		const code = node.literals?.code;
		const text = code && "v" in code ? String(code.v) : "";
		const freshId = freshOf.get(n.id) ?? n.id;
		// A Code Block edited is still the Code Block it was, unless it no longer parses.
		if (freshOf.has(n.id) && !imported.unparsed.has(freshId)) continue;
		items.push({
			line: n.line ?? 0,
			text: text.split("\n")[0],
			why: imported.unparsed.has(freshId) ? "unparsed" : "unnodeable",
		});
	}

	const lost: string[] = [];
	const keptComments = new Set(script.comments.map((c) => c.id));
	const oldComments = new Map(old.comments.map((c) => [c.id, c]));
	const commentName = (c: Comment) => {
		const first = c.text.split("\n")[0];
		return first.length > 40 ? `${first.slice(0, 37)}…` : first;
	};
	for (const c of old.comments) {
		if (keptComments.has(c.id)) continue;
		lost.push(`The comment box "${commentName(c)}"${c.color ? ", and its colour" : ""}`);
	}
	for (const id of made.removed) {
		const n = oldById.get(id);
		if (n?.pinned) lost.push(`The pin on ${title(n)}, which is removed`);
	}
	if (level === "block")
		lost.push("Nodes in the re-imported statements that could not be matched are placed afresh.");
	if (level === "file") lost.push("Nodes that could not be matched are placed afresh.");
	if (level === "rebuild")
		lost.push(
			"Every node, comment box and colour: the graph is rebuilt from the draft, as Import as graph builds one.",
		);

	const names = (list: readonly { name: string }[]) => list.map((v) => v.name);
	const oldVars = new Map(old.variables.map((v) => [v.id, v]));
	const newVars = new Map(script.variables.map((v) => [v.id, v]));
	const variables = {
		added: names(script.variables.filter((v) => !oldVars.has(v.id))),
		removed: names(old.variables.filter((v) => !newVars.has(v.id))),
		changed: names(
			script.variables.filter((v) => {
				const was = oldVars.get(v.id);
				return was !== undefined && JSON.stringify(was) !== JSON.stringify(v);
			}),
		),
	};
	for (const name of variables.removed) lost.push(`The variable ${name}`);
	const functionNames = (s: NodeScript) =>
		s.nodes.flatMap((n) => {
			const name = FUNCTION_NODES.has(n.def)
				? (n.config as { name?: unknown } | undefined)?.name
				: undefined;
			return typeof name === "string" && name.trim() !== "" ? [name] : [];
		});
	// Each by name, not by how many: counted, one taken away with an
	// unrelated one added was a rename, and nothing was said to be lost (the
	// review of 18 Dec 2026). A variable renamed is the one that keeps its id
	// (`renamedVariables`); a function renamed, one whose declaration became
	// the new one's in the same run of changed lines.
	const newVarNames = new Set(names(script.variables));
	const lostVariables = old.variables
		.filter((v) => !newVars.has(v.id) && !newVarNames.has(v.name))
		.map((v) => v.name);
	const lostFunctions = goneFunctions(ctx, functionNames(old), functionNames(script));
	const groupsOf = (s: NodeScript) => [
		...new Set(s.variables.flatMap((v) => (v.group ? [v.group] : []))),
	];
	const loses: SyncbackPreview["loses"] = {
		comments: old.comments.filter((c) => !keptComments.has(c.id)).length,
		groups: groupsOf(old).filter((g) => !groupsOf(script).includes(g)),
		variables: lostVariables,
		functions: lostFunctions,
	};
	const spec = (m: ScriptModule) => `${m.name} = require(${m.specifier})`;
	const oldMods = new Set((old.modules ?? []).map(spec));
	const newMods = new Set((script.modules ?? []).map(spec));
	const oldServices = new Set(old.services ?? []);
	const newServices = new Set(script.services ?? []);

	const diff = diffLines(oldText.body.join("\n"), ctx.draft.body.join("\n"));
	const touched = new Set([...made.added, ...made.paired.values()].map((id) => id));
	return {
		level,
		...(blocks && blocks.length > 0 ? { blocks } : {}),
		added,
		removed,
		changed,
		kept: made.kept + unchangedPairs,
		diff: shownLines(diff),
		lines: {
			added: diff.filter((d) => d.kind === "add").length,
			removed: diff.filter((d) => d.kind === "del").length,
		},
		code: { count: items.length, items },
		declarations: {
			services: {
				added: [...newServices].filter((s) => !oldServices.has(s)),
				removed: [...oldServices].filter((s) => !newServices.has(s)),
			},
			modules: {
				added: [...newMods].filter((m) => !oldMods.has(m)),
				removed: [...oldMods].filter((m) => !newMods.has(m)),
			},
			variables,
		},
		lost,
		loses,
		diagnostics: diagnostics
			.filter((d) => d.node === undefined || touched.has(d.node))
			.map((d) => ({
				severity: d.severity === "error" ? ("error" as const) : ("warning" as const),
				message: d.message,
				...(d.node ? { node: d.node } : {}),
			})),
		renames: [],
		comments: {
			added: script.comments.filter((c) => !oldComments.has(c.id)).map(commentName),
			removed: old.comments.filter((c) => !keptComments.has(c.id)).map(commentName),
			changed: script.comments
				.filter((c) => {
					const was = oldComments.get(c.id);
					return was !== undefined && JSON.stringify(was) !== JSON.stringify(c);
				})
				.map(commentName),
		},
		findings: imported.report.findings,
	};
}
