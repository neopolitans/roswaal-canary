/**
 * How Roswaal works: its architecture. Where the code is, which part runs
 * where, and the two rules that keep the editor, the daemon and the website
 * agreeing.
 */

import type { DocPage } from "../site.js";
import { sourceLink, sourceTable } from "./source.js";

export function architecturePage(): DocPage {
	return {
		slug: "technical/architecture",
		title: "Architecture",
		summary:
			"One compiler, one API and one set of project rules, run by two hosts: the daemon on your computer and a worker in your browser.",
		blurb:
			"Where Roswaal's code is, what runs where, and why the editor's errors are the build's errors.",
		blocks: [
			{
				t: "p",
				text:
					"Roswaal is a TypeScript project in four main parts. Each part depends only on the ones " +
					"listed above it.",
			},
			{
				t: "table",
				head: ["Folder", "What it is", "Runs in"],
				rows: [
					[
						"`src/core`",
						"The graph format, the node library, the compiler, and these docs.",
						"Anywhere",
					],
					[
						"`src/server`",
						"The API's routes, the rules for a project on disk, and the daemon.",
						"Node, or a browser worker",
					],
					["`src/web`", "What the website runs the API on instead of a disk.", "A browser worker"],
					["`src/app`", "The editor: canvas, panels and menus, in React.", "A browser tab"],
				],
			},
			{
				t: "p",
				text: "`src/cli` is the `roswaal` command: it starts the daemon, or compiles without one.",
			},

			{ t: "h", level: 2, text: "src/core imports nothing platform-specific" },
			{
				t: "p",
				text:
					"Nothing in `src/core` touches the DOM or a Node API: no `fs`, no `path`, no " +
					"`document`. It is plain TypeScript over plain data, so the same files run in the " +
					"daemon, in a browser tab and in a test.",
			},
			{
				t: "p",
				text:
					"This is why the editor can be trusted. As you wire, the editor runs the real compiler " +
					"from `src/core` in the tab. The Luau it shows and the problems it marks are the ones " +
					"a compile writes to disk, because they come from the same code. There is no second " +
					"compiler to fall out of step.",
			},
			{
				t: "p",
				text:
					`Even the hash in a generated file's header is computed in core (${sourceLink("src/core/compiler/hash.ts")}), ` +
					"without a library, so the browser and the daemon get the same answer.",
			},

			{ t: "h", level: 2, text: "One API, two hosts" },
			{
				t: "p",
				text:
					`Every request the editor makes goes to one table of handlers, ${sourceLink("src/server/routes.ts")}. ` +
					`The handlers leave the rules about a project to ${sourceLink("src/server/project.ts")}: ` +
					"what may be written, what counts as a node pack, what the file tree shows.",
			},
			{
				t: "p",
				text:
					"The project layer reads and writes through one module, `./host.js`. That is the only " +
					"thing that changes between the two hosts:",
			},
			{
				t: "table",
				head: ["Host", "Serves the API", "Files live in"],
				rows: [
					[
						"**The daemon** (`roswaal serve`)",
						"Over HTTP, under `/api`",
						`The project folder on disk (${sourceLink("src/server/host.ts")})`,
					],
					[
						"**The website** (roswaal.app)",
						"To the page, from a worker, over `postMessage`",
						`A volume in memory, or a folder you hand over (${sourceLink("src/web/host.ts")})`,
					],
				],
			},
			{
				t: "p",
				text:
					"The website's build swaps one host for the other when it bundles. Nothing in " +
					"`routes.ts` or `project.ts` knows which it got, so the two cannot disagree about " +
					"which write is refused or what a project holds.",
			},
			{
				t: "p",
				text:
					"What only a computer can do, such as opening the system's folder picker or showing a " +
					"file in Explorer or Finder, is handed in by the host. A host without it answers that " +
					"route with 501, and the editor leaves the button out.",
			},

			{ t: "h", level: 2, text: "The daemon answers only you" },
			{
				t: "ul",
				items: [
					"It listens on `127.0.0.1`, port 4471 unless you choose another, so nothing on the network can reach it.",
					"It refuses a request whose `Host` is not a loopback name, whose `Origin` is not its own page, or that a browser says came from another site. A web page you have open cannot use it.",
					"Every call to `/api` must carry a key. Each start makes a new one, kept in `~/.roswaal/daemon-<port>.token`, readable by your account only. Other accounts on the same computer cannot use your daemon.",
					"The editor gets the key from the address `roswaal serve` prints, after the `#`. A browser never sends that part to a server, and the page removes it from the address bar.",
				],
			},

			{ t: "h", level: 2, text: "Generated files are never overwritten once edited by hand" },
			{
				t: "p",
				text: "Every Luau file Roswaal writes starts with a header like this:",
			},
			{
				t: "code",
				lang: "luau",
				text: [
					"-- Generated by Roswaal. Do not edit this file directly;",
					"-- edit Main.nodescript and recompile instead.",
					"-- roswaal-graph: 4f1c…",
					"-- roswaal-source: 9b02…",
					"-- roswaal-output: e7d5…",
				].join("\n"),
			},
			{
				t: "p",
				text:
					"`roswaal-output` is a hash of everything below the header. Before Roswaal writes over " +
					"a file, it hashes the file on disk again:",
			},
			{
				t: "ul",
				items: [
					"**The hashes match.** Nobody has changed it, and Roswaal writes the new version.",
					"**They differ.** Someone edited it by hand. The compile refuses, and says so.",
					"**There is no header.** Roswaal did not write it. The compile refuses this too.",
				],
			},
			{
				t: "p",
				text: "A forced compile, such as `roswaal compile --force`, overwrites a file that was refused.",
			},
			{
				t: "p",
				text:
					"Line endings are ignored, so a Git checkout that turns LF into CRLF does not count " +
					"as an edit.",
			},
			{
				t: "p",
				text:
					"A Rojo project file is JSON, which has no comments, so it cannot carry a header. " +
					"Instead, `.roswaal/generated.json` records which output files Roswaal wrote " +
					`(${sourceLink("src/server/manifest.ts")}). A project file that is not in that ` +
					"record is refused rather than overwritten.",
			},

			{ t: "h", level: 2, text: "Where to read more" },
			sourceTable([
				["src/core/schema.ts", "Every type that is saved to disk: graphs, nodes, wires, values."],
				["src/core/compiler/emitter.ts", "The compiler's walk from a graph to Luau."],
				["src/core/compiler/hash.ts", "The hash in a generated file's header."],
				["src/server/routes.ts", "The API, as a table of handlers."],
				["src/server/project.ts", "What a project is, and what may be written in it."],
				["src/server/filesystem.ts", "The filesystem the project layer is handed."],
				["src/server/host.ts", "The daemon's host: Node's filesystem."],
				["src/web/host.ts", "The website's host: a volume in memory."],
				["src/web/worker.ts", "The website's back end: the same API, in a worker."],
				["src/server/app.ts", "The daemon: HTTP, and who it answers."],
				["src/server/token.ts", "The daemon's key."],
				["src/server/compile.ts", "Writing generated files, and the hand-edit check."],
				["src/server/manifest.ts", "Which generated files Roswaal owns."],
			]),
		],
	};
}
