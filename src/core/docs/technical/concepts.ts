/**
 * Roswaal Technical's concepts: short explainers of the ideas a reader needs
 * before the rest makes sense. Each states the idea, what the compiler does
 * with it, and the file that does it.
 *
 * The Luau on these pages is what the compiler writes for the graph
 * described; `tests/compile.test.ts` and `tests/locals.test.ts` hold the same
 * graphs to the same output.
 */

import type { Registry } from "../../nodes/index.js";
import { previews } from "../pages/blocks.js";
import type { DocPage, PageContext } from "../site.js";
import { sourceLink, sourceTable } from "./source.js";

export function wiresConceptPage(registry: Registry): DocPage {
	return {
		slug: "technical/execution-and-data-wires",
		title: "Execution wires and data wires",
		summary:
			"A graph has two kinds of wire: one says what happens in what order, the other where each value comes from.",
		blocks: [
			{
				t: "p",
				text:
					"Every wire in a Roswaal graph is one of two kinds, and every pin takes only one kind. " +
					"Reading a graph is reading the two separately.",
			},
			...previews(
				registry,
				["debug.print", "math.add"],
				"Print is a step: it has an execution pin on each side. Add has only data pins.",
			),

			{ t: "h", level: 2, text: "Execution wires say when" },
			{
				t: "ul",
				items: [
					"An execution wire runs from one step to the next. A step runs when the flow reaches it.",
					"Flow starts at an entry node, such as Script Start or an event.",
					"An execution output takes one wire. To do two things in turn, use **Sequence**.",
					"An execution input takes one wire too, so two flows never join at one node.",
				],
			},
			{
				t: "p",
				text:
					"The compiler follows execution wires from each entry node, depth first, and writes one " +
					"statement for each step it reaches. A node nothing runs is never written, and is " +
					'marked: "is not connected to anything that runs."',
			},

			{ t: "h", level: 2, text: "Data wires say where a value comes from" },
			{
				t: "ul",
				items: [
					"A data output can feed any number of inputs.",
					"A data input takes one wire. Connecting a second replaces the first.",
					"An input with no wire uses the value typed into it.",
				],
			},
			{
				t: "p",
				text:
					"Data wires are followed backwards, when a value is needed. To write Print, the " +
					"compiler asks what its input is, follows the wire to Add, and asks Add for its " +
					"expression. So a value is worked out where a step uses it.",
			},

			{ t: "h", level: 2, text: "The two kinds never join" },
			{
				t: "p",
				text:
					"An execution pin cannot be wired to a data pin. A data wire must also fit: its value's " +
					"type has to be one the input takes. The editor refuses a wire that does not fit, and " +
					"says why.",
			},
			{
				t: "p",
				text:
					"A **reroute knot** is a bend in a wire, of either kind. It compiles to nothing, and the " +
					"compiler looks straight through it.",
			},

			{ t: "h", level: 2, text: "Where to read more" },
			sourceTable([
				["src/core/compiler/graph.ts", "Which wire feeds each pin, and who reads each output."],
				["src/core/compiler/emitter.ts", "The walk along execution wires."],
				["src/core/compiler/validate.ts", "Nodes nothing runs, and wires that do not fit."],
				["src/app/edits.ts", "What a new wire replaces, and which wires are refused."],
			]),
		],
	};
}

export function pureConceptPage(): DocPage {
	return {
		slug: "technical/pure-and-impure-nodes",
		title: "Pure and impure nodes",
		summary:
			"A pure node is a value, written where it is used. An impure node is a step, written where the flow reaches it.",
		blocks: [
			{
				t: "p",
				text:
					"Whether a node is pure decides where its Luau goes. It is the one rule that explains " +
					"most of the code Roswaal writes.",
			},

			{ t: "h", level: 2, text: "A pure node is a value" },
			{
				t: "p",
				text:
					"A pure node has no execution pins and does nothing but work out a value from its " +
					"inputs. Add, Concatenate and a variable's Get are pure. On the canvas, pure nodes are " +
					"rounder and have no header bar.",
			},
			{
				t: "p",
				text:
					"Each output of a pure node is one Luau expression: Add's is its inputs joined by `+`. " +
					"It has no place in the flow of its own. It is written where something reads it.",
			},

			{ t: "h", level: 2, text: "An impure node is a step" },
			{
				t: "p",
				text:
					"An impure node has execution pins. It does something, such as printing, waiting or " +
					"changing a part, so when it happens matters. It is written as a statement where the " +
					"flow reaches it, once. Its results are values held from then on.",
			},

			{ t: "h", level: 2, text: "Read once, a pure value is written in place" },
			{
				t: "p",
				text: "Add, with 2 and 3 typed in, wired into one Print:",
			},
			{ t: "code", lang: "luau", text: "print(2 + 3)" },

			{ t: "h", level: 2, text: "Read twice, it is bound to a local first" },
			{
				t: "p",
				text: "The same Add wired into two Prints:",
			},
			{
				t: "code",
				lang: "luau",
				text: ["local Add = 2 + 3", "print(Add)", "print(Add)"].join("\n"),
			},
			{
				t: "p",
				text:
					"The sum is worked out once. Writing `2 + 3` twice would do the work twice, and an " +
					"expression with a side effect, such as a call, would happen twice.",
			},

			{ t: "h", level: 2, text: "Reroute knots do not count" },
			{
				t: "p",
				text:
					"Readers are counted through knots. A wire through a knot to one Print is still one " +
					"reader, and the output is still `print(2 + 3)`. A knot is only there to tidy the " +
					"canvas, so it must never change the code.",
			},

			{ t: "h", level: 2, text: "Four exceptions" },
			{
				t: "ul",
				items: [
					"**A variable is read where it is used, every time.** A Set between two reads must be seen by the second.",
					"**A field path is read again** rather than bound. A local for `a.b.c` would be a snapshot, and would miss a change in between.",
					"**A result you name gets its local**, even with one reader, unless that reader names it already, as Declare Local does.",
					"**A Cast set to Explicit always takes a line.** One set to Implicit never does.",
				],
			},

			{ t: "h", level: 2, text: "Where to read more" },
			{
				t: "p",
				text:
					`The rule is \`bindForReaders\` in ${sourceLink("src/core/compiler/emitter.ts")}, and ` +
					`readers are counted by \`readersOf\` in ${sourceLink("src/core/compiler/graph.ts")}. ` +
					"See also [Where a value can be read](technical/where-a-value-can-be-read).",
			},
			sourceTable([
				[
					"src/core/schema.ts",
					"`pure`, and the four ways a node compiles: `expr`, `call`, `statement`, `builtin`.",
				],
				["src/core/compiler/emitter.ts", "When a value is written in place, and when it is bound."],
				["src/core/compiler/graph.ts", "Who reads each output, through knots."],
			]),
		],
	};
}

export function scopeConceptPage(): DocPage {
	return {
		slug: "technical/where-a-value-can-be-read",
		title: "Where a value can be read",
		summary:
			"A step's result exists only in the block it ran in. Branches, loops and functions each open a block.",
		blocks: [
			{
				t: "p",
				text:
					"A graph can wire any output to any input, but the Luau it becomes has scopes. A step's " +
					"result is a local in the block where the step ran, and only that block can read it. " +
					"Roswaal holds a graph to the same rule, and says so when a wire breaks it.",
			},

			{ t: "h", level: 2, text: "Branches, loops and functions open blocks" },
			{
				t: "table",
				head: ["Node", "Opens a block", "Carries on in the same block"],
				rows: [
					["**Branch**", "True, and False", "Nothing: both arms are blocks"],
					["**For Loop**, **For Each**, **While Loop**, **Repeat Until**", "Body", "Completed"],
					["**Declare Function**, **Connect Event** and other handlers", "Body", "Then"],
					["**Sequence**", "Nothing", "Every output, top to bottom"],
				],
			},
			{
				t: "p",
				text:
					"Steps wired one after another stay in the same block. A block ends where its chain of " +
					"steps ends.",
			},

			{ t: "h", level: 2, text: "A step's result stays in its block" },
			{
				t: "p",
				text: "This is Luau's own rule. In Luau:",
			},
			{
				t: "code",
				lang: "luau",
				text: [
					"if ready then",
					'\tlocal part = Instance.new("Part")',
					"end",
					"print(part) -- part does not exist here",
				].join("\n"),
			},
			{
				t: "p",
				text:
					"In a graph, wiring a step's result from inside a Branch's True arm to a step on its " +
					"False arm, or from a loop's Body to its Completed, is the same mistake. The compiler " +
					"reports an error on the step that reads it: the value is not in scope there.",
			},

			{ t: "h", level: 2, text: "Pure values are worked out where they are read" },
			{
				t: "p",
				text:
					"A pure node has no block of its own: its expression is written where it is read " +
					"([Pure and impure nodes](technical/pure-and-impure-nodes)). So it can be read in any " +
					"block where its own inputs can.",
			},

			{ t: "h", level: 2, text: "Some values belong to one arm" },
			{
				t: "ul",
				items: [
					"A Branch that tests a value hands it on only to its **True** arm, where it is not `nil` or `false`.",
					"A While Loop's value exists only in its **Body**.",
				],
			},

			{ t: "h", level: 2, text: "A variable carries a value between blocks" },
			{
				t: "p",
				text:
					"To use a result outside the block it was made in, declare a variable in a block both " +
					"can see, set it inside, and read it outside.",
			},

			{ t: "h", level: 2, text: "Where to read more" },
			sourceTable([
				[
					"src/core/nodes/flow.ts",
					"`continuesEnclosingBlock`: which outputs carry on in the same block.",
				],
				["src/core/compiler/emitter.ts", "Bindings kept per block, and the out-of-scope error."],
			]),
		],
	};
}

/** The concepts, in reading order. */
export function conceptPages(ctx: PageContext): DocPage[] {
	return [wiresConceptPage(ctx.registry), pureConceptPage(), scopeConceptPage()];
}
