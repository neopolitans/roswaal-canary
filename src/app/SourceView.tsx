/**
 * A `.luau` file in the project, shown properly.
 *
 * Roswaal writes Luau and also lives in a repository full of Luau it did not
 * write. Both kinds turn up in the tree: the generated file is the thing you
 * most want to *read* carefully, and the hand-written one is the thing you
 * most want to *edit*.
 *
 * So it is a real editor view, using the same tokeniser and the same
 * colours as the code editor. And it says which kind of file it is, because
 * that changes what you should do with it:
 *
 *  - **generated** — Roswaal owns it, and the next compile writes over it.
 *    Typed into, it is a *draft* (1.1.0): nothing is written to disk, a bar
 *    says whose Luau it is, and **Apply to graph** brings the edit into the
 *    graph through syncback -- only the graph writes the file. **Discard**
 *    puts the file's text back. While a draft is open, Dynamic compiles of
 *    its graph wait, so the file it began from is not written under it.
 *  - **orphaned output** — Roswaal wrote it, and no graph writes it now: its
 *    graph was deleted, moved or renamed. Typed into, it is a draft as a
 *    generated file is. **Recover graph** makes a graph of it again (of the
 *    draft, if there is one), and **Delete** removes the file.
 *  - **hand-written** — yours, and edited here (1.1.0): on a tablet there is
 *    no other editor to hand it to. What is typed is saved after a pause, on
 *    leaving the editor, and on Ctrl+S. The file changing on disk shows here
 *    unless there is typing not yet saved, which wins until it is. **Open in
 *    VS Code** still hands it over where there is a VS Code.
 */

import { historyField, redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { forEachDiagnostic, lintGutter, setDiagnosticsEffect } from "@codemirror/lint";
import { Annotation, Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { type MutableRefObject, type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { errorMessage } from "../core/errorMessage.js";
import { argumentProblems } from "../core/luau/argumentTypes.js";
import type { ModuleInfo } from "../core/luau/hover.js";
import type { TableMember } from "../core/luau/infer.js";
import {
	type InstanceNode,
	indexFromOutline,
	instanceLocalsAt,
	instanceProblems,
} from "../core/luau/instances.js";
import type { Target } from "../core/schema.js";
import { withKey } from "./actions/keys.js";
import { api } from "./api.js";
import type { SourceDoc } from "./centreDocument.js";
import { cx } from "./cx.js";
import { ToolGroup } from "./FloatingTools.jsx";
import { type DroppedFile, fileDrop } from "./fileDrop.js";
import { NOT_HERE, useHostCan } from "./host.js";
import { Icon } from "./icons.jsx";
import { instanceDrop } from "./instanceDrop.js";
import { keyboardInset, settleFrom } from "./keyboardSettle.js";
import { luauCompletionSource } from "./luauCompletions.js";
import { luauExtensions } from "./luauExtensions.js";
import { luauWarnings } from "./luauLint.js";
import { Menu } from "./Menu.jsx";
import type { MenuSection } from "./menuModel.js";
import { useMedia } from "./Popout.js";
import { ScriptIcon, type ScriptRealm } from "./ScriptIcon.jsx";

export type { SourceDoc } from "./centreDocument.js";

/**
 * Where the editor's chrome takes the file's controls (canary.333, the
 * concept the author approved on 10 Dec 2026): its tools after the tabs, as
 * a graph has Add Node, Refactor and Preview Luau, and its main action at the end
 * of the compile group, where a graph has Compile script. With them, the card
 * is all code. Without them, the card has its head and its bars as before.
 */
export interface SourceSlots {
	tools: HTMLElement | null;
	action: HTMLElement | null;
	/** The strip along the foot: the text controls, and the name in the corner beside it. */
	strip?: HTMLElement | null;
}

/** A problem the editor marks in the file, for Script analysis' This File. */
export interface FileProblem {
	severity: "error" | "warning";
	message: string;
	line: number;
}

/** The text sizes the strip steps through, in pixels; 12 is the editor's own. */
const CODE_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24];
const CODE_SIZE_KEY = "roswaal.codeSize";

function storedCodeSize(): number {
	try {
		const n = Number(localStorage.getItem(CODE_SIZE_KEY));
		return CODE_SIZES.includes(n) ? n : 12;
	} catch {
		return 12;
	}
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A Luau file's script class, by Rojo's names for it. */
function realmOfPath(path: string): ScriptRealm {
	return /\.server\.luau?$/.test(path)
		? "server"
		: /\.client\.luau?$/.test(path)
			? "client"
			: "module";
}

/** More, as an icon: a menu of what the file's head had as buttons. */
function MoreButton({ title, sections }: { title: string; sections: MenuSection[] }) {
	const [button, setButton] = useState<HTMLButtonElement | null>(null);
	const [open, setOpen] = useState<{ byKey: boolean } | null>(null);
	return (
		<>
			<button
				ref={setButton}
				type="button"
				className={cx("tb icon-only", open && "on")}
				title={title}
				aria-label="More"
				aria-haspopup="menu"
				aria-expanded={open !== null}
				onClick={(e) => setOpen((was) => (was ? null : { byKey: e.detail === 0 }))}
			>
				<Icon name="more" size={16} />
			</button>
			{open && button && (
				<Menu
					at={{ element: button }}
					label={title}
					sections={sections}
					focusFirst={open.byKey}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	);
}

export interface SourceViewProps {
	doc: SourceDoc;
	/** Opens the graph a generated file came from. */
	onOpenGraph: (path: string) => void;
	/** Hands the file to VS Code, reporting which editor answered. */
	onEdit: (path: string) => void;
	onReveal: (path: string) => void;
	/**
	 * A hand-written file: Import as graph, as the tree offers it, or Reimport
	 * when it has a graph already (the author, on an iPad, 15 Dec 2026).
	 */
	onImport?: { again: boolean; run: () => void };
	/** Saves a hand-written file's text; without it, the file is read-only here. */
	onSave?: (path: string, text: string) => Promise<void>;
	/**
	 * A generated file typed into is a draft of its graph's Luau. Without
	 * this, a generated file is read-only here.
	 */
	draft?: SourceDraft;
	/** Set on orphaned output: what Recover graph and Delete do. */
	orphan?: SourceOrphan;
	/** The chrome's places for the file's tools and main action: see SourceSlots. */
	slots?: SourceSlots;
	/** Under the code, at the card's foot: Script analysis, in the code editor. */
	foot?: ReactNode;
	/** Hears the problems the editor marks, as they change. */
	onProblems?: (problems: FileProblem[]) => void;
	/** Set to a function that puts the cursor on a line: a problem picked in Script analysis. */
	jumpRef?: MutableRefObject<((line: number) => void) | null>;
	/** The project's target: a Lune project's files are Lune whatever they require. */
	projectTarget?: Target;
	/**
	 * What a file dragged in from the Project tree writes, for code of `target`,
	 * or undefined, having said why, when it writes nothing. Without it, the
	 * tree's files are not taken.
	 */
	onDropFile?: (path: string, target: Target) => Promise<DroppedFile | undefined>;
}

export interface SourceOrphan {
	/**
	 * Makes a graph of the file again: of the draft when there is one (else
	 * null, for the file as it is). Asks first. Whether it was made.
	 */
	onRecover: (draft: string | null) => Promise<boolean>;
	/** Deletes the file, after asking. */
	onDelete: () => Promise<void>;
}

export interface SourceDraft {
	/** The graph's name, for the bar. */
	graphName: string;
	/**
	 * The graph as the editor has it, or anything that changes when it does:
	 * a change after the draft began is said on the bar.
	 */
	graphRevision?: unknown;
	/** The draft begins (`true`) or is let go of (`false`), for Dynamic mode to wait on. */
	onOpen: (open: boolean) => void;
	/** Shows what applying it does and, if confirmed, applies it. Whether it was applied. */
	onApply: (text: string) => Promise<boolean>;
	/** Live Sync, where the project has it on: each pause in typing applied. */
	live?: SourceLive;
}

/** Live Sync's side of a draft: see core/liveSync.ts. */
export interface SourceLive {
	/** How long typing stops before the draft is applied, in milliseconds. */
	pauseMs: number;
	/** Applies the draft as it stands, or says why not. */
	onPause: (text: string) => Promise<LiveResult>;
	/** The draft let go once all of it is applied: the graph compiled, its file written. */
	onSettle: () => Promise<void>;
}

/** What one pause did. */
export type LiveResult =
	| { kind: "applied"; summary: string }
	| { kind: "same" }
	| { kind: "large"; summary: string }
	/** A line that does not parse though the rest does: applied only by Apply, as a Code Block. */
	| { kind: "unread"; message: string }
	| { kind: "error"; message: string };

/**
 * Drafts by file, kept while the editor is elsewhere: switching tabs does not
 * lose what was typed, and the bar is there again on coming back.
 */
const openDrafts = new Map<string, { text: string; base: string; revision: unknown }>();

/** Forgets the draft of a file whose tab has closed. Whether there was one. */
export function forgetDraft(path: string): boolean {
	return openDrafts.delete(path);
}

/** A change that came from the file on disk, not from typing: not saved back. */
const fromDisk = Annotation.define<boolean>();

/** How long typing pauses before it is saved. */
const SAVE_AFTER_MS = 800;

type SaveState = "saved" | "saving" | "unsaved" | { error: string };

/**
 * Whether a file is Lune code or Roblox code, for what its hover offers.
 *
 * A Lune program reaches its standard library through `require("@lune/…")`,
 * and a Roblox script cannot, so a file that requires one is Lune. Anything
 * else is read as Roblox, which is what most `.luau` in a project is.
 */
function targetOfSource(text: string): Target {
	return /require\s*\(?\s*["']@lune\//.test(text) ? "lune" : "roblox";
}

export function SourceView({
	doc,
	onOpenGraph,
	onEdit,
	onReveal,
	onImport,
	onSave,
	draft,
	orphan,
	slots,
	foot,
	onProblems,
	jumpRef,
	projectTarget,
	onDropFile,
}: SourceViewProps) {
	// Both need a machine: an editor to hand the file to, and a file manager
	// to show it in. Disabled rather than gone -- they describe what the tool
	// does, and their titles say where it does it.
	const canEdit = useHostCan("edit");
	const canReveal = useHostCan("reveal");
	// A phone or a tablet wraps long lines: a swipe down the file also
	// scrolled it sideways, and left every line cut off at the left.
	const phone = useMedia("(max-width: 699px), (hover: none) and (pointer: coarse)");
	const host = useRef<HTMLDivElement>(null);
	const view = useRef<EditorView | null>(null);
	/** The editor's state as it was last torn down, to build the same file again from. */
	const carried = useRef<{ path: string; state: unknown } | null>(null);
	const [copied, setCopied] = useState(false);
	const generated = doc.generatedFrom !== undefined;
	const orphaned = !generated && orphan !== undefined;
	// Roswaal's: typing makes a draft, never a save.
	const roswaals = generated || orphaned;
	const drafts = (generated && draft !== undefined) || orphaned;
	const editable = (!roswaals && onSave !== undefined) || drafts;
	// A draft of the graph's Luau: what it began from, and the graph as it was then.
	const [drafting, setDrafting] = useState(() => openDrafts.has(doc.path));
	const [applying, setApplying] = useState(false);
	/** Live Sync: the last pause's result, and whether one is being applied. */
	const [live, setLive] = useState<LiveResult | null>(null);
	const liveTimer = useRef<number | undefined>(undefined);
	const liveBusy = useRef(false);
	/** The text the last pause applied (or found the same): what settling needs. */
	const liveDone = useRef<string | null>(null);
	const draftRef = useRef(draft);
	draftRef.current = draft;
	const draftingRef = useRef(drafting);
	draftingRef.current = drafting;
	// The text as it is in the editor, typed or not: for the line count and Copy.
	const [text, setText] = useState(doc.text);
	const [saveState, setSaveState] = useState<SaveState>("saved");
	// Typing the file on disk has not had yet, and the pause before it does.
	const dirty = useRef(false);
	const timer = useRef<number | undefined>(undefined);
	const latest = useRef({ path: doc.path, text: doc.text, onSave });
	latest.current = { path: doc.path, text: doc.text, onSave };
	const save = useRef(async () => {
		window.clearTimeout(timer.current);
		const v = view.current;
		const write = latest.current.onSave;
		if (!v || !dirty.current || !write) return;
		const now = v.state.doc.toString();
		dirty.current = false;
		setSaveState("saving");
		try {
			await write(latest.current.path, now);
			setSaveState(dirty.current ? "unsaved" : "saved");
		} catch (err) {
			dirty.current = true;
			setSaveState({ error: errorMessage(err) });
		}
	});
	// Leaving the tab saves what is waiting rather than dropping it.
	useEffect(
		() => () => {
			if (dirty.current) void save.current();
		},
		[],
	);

	// Rebuilt when the file changes rather than reconfigured: the document is
	// read-only, so there is no state in here worth preserving across a switch.
	// What the file's `require`s hold, followed by the host: `Flux.new` hovers
	// with the module's own signature and comment. Asked once per file, and
	// read through refs, so the editor is not rebuilt when the answer lands.
	const members = useRef<ReadonlyMap<string, TableMember[]>>(new Map());
	const modules = useRef<ReadonlyMap<string, ModuleInfo>>(new Map());
	// The DataModel the project knows, and where this file is in it: for a
	// name like `Shared` to hover as the instance it is, and a name that is
	// nowhere to be marked. Kept in state, since the marks are drawn from it.
	const [instances, setInstances] = useState<{ root: InstanceNode; self?: string[] } | null>(null);
	const warnings = useRef(new Compartment());
	// The strip's: where the cursor is, what Undo and Redo have, lines wrapped, the text's size.
	const [caret, setCaret] = useState({ line: 1, col: 1 });
	const [history, setHistory] = useState({ undo: 0, redo: 0 });
	const [wrapChosen, setWrapChosen] = useState<boolean | null>(null);
	const wrapped = wrapChosen ?? phone;
	const wrapping = useRef(new Compartment());
	const [codeSize, setCodeSize] = useState(storedCodeSize);
	const problemsOut = useRef(onProblems);
	problemsOut.current = onProblems;
	// What the editor marks, kept for the note that stands in for Script
	// analysis while the on-screen keyboard is up.
	const problemLines = useRef<number[]>([]);
	const [problemCounts, setProblemCounts] = useState({ errors: 0, warnings: 0 });
	// How much of the foot the on-screen keyboard covers while the code has it.
	const [keyboard, setKeyboard] = useState(0);
	const instancesRef = useRef(instances);
	instancesRef.current = instances;
	const dropFileRef = useRef(onDropFile);
	dropFileRef.current = onDropFile;
	const projectTargetRef = useRef(projectTarget);
	projectTargetRef.current = projectTarget;
	useEffect(() => {
		members.current = new Map();
		modules.current = new Map();
		let live = true;
		Promise.all([api.luauModules(doc.path), api.instances()]).then(
			([{ modules: found, self }, { outline }]) => {
				if (!live) return;
				members.current = new Map(found.map((m) => [m.name, m.members]));
				modules.current = new Map(found.map((m) => [m.name, m]));
				setInstances({ root: indexFromOutline(outline), ...(self ? { self } : {}) });
			},
			() => {
				// The file still shows, highlighted; only the hover on requires and
				// the instance warnings are missing, and they are extras on a view.
			},
		);
		return () => {
			live = false;
		};
	}, [doc.path, doc.text]);

	useEffect(() => {
		if (!host.current) return;
		const target = () => targetOfSource(view.current?.state.doc.toString() ?? latest.current.text);
		// What drops are written for: the project's target, unless the file is plainly Lune.
		const dropTarget = (): Target => (projectTargetRef.current === "lune" ? "lune" : target());
		const editing = editable
			? [
					EditorView.updateListener.of((update) => {
						if (!update.docChanged) return;
						setText(update.state.doc.toString());
						if (update.transactions.some((t) => t.annotation(fromDisk))) return;
						if (roswaals) {
							const now = update.state.doc.toString();
							const open = openDrafts.get(latest.current.path);
							if (open) open.text = now;
							else {
								openDrafts.set(latest.current.path, {
									text: now,
									base: latest.current.text,
									revision: draftRef.current?.graphRevision,
								});
								draftRef.current?.onOpen(true);
								setDrafting(true);
							}
							// Live Sync: applied once typing pauses.
							const sync = draftRef.current?.live;
							if (sync) {
								window.clearTimeout(liveTimer.current);
								liveTimer.current = window.setTimeout(() => void livePause.current(), sync.pauseMs);
							}
							return;
						}
						dirty.current = true;
						setSaveState("unsaved");
						window.clearTimeout(timer.current);
						timer.current = window.setTimeout(() => void save.current(), SAVE_AFTER_MS);
					}),
					EditorView.domEventHandlers({
						blur: () => {
							if (!roswaals) void save.current();
							// Live Sync: leaving the editor writes the file, once all of it is applied.
							else if (draftRef.current?.live) void liveSettle.current();
							return false;
						},
					}),
					// Dragged in, as into Code Block: from the DataModel or Properties,
					// a path from the nearest name that holds part of it; from the
					// Project tree, a require of the module, or a script's path. Only
					// where the file is edited here -- a read-only view takes no drop.
					instanceDrop(
						() => "block",
						(src, at) => instanceLocalsAt(src, at, instancesRef.current?.self),
						() => dropTarget() === "roblox",
					),
					fileDrop(
						async (path) => dropFileRef.current?.(path, dropTarget()),
						() => "block",
						(src, at) => instanceLocalsAt(src, at, instancesRef.current?.self),
						() => dropFileRef.current !== undefined,
					),
					Prec.high(
						keymap.of([
							{
								key: "Mod-s",
								preventDefault: true,
								run: () => {
									// Recover graph is not one keystroke away: it makes a file.
									if (orphaned) return true;
									if (generated) void apply.current();
									else void save.current();
									return true;
								},
							},
						]),
					),
				]
			: [];
		// The same file built again -- as it turns read-only or editable, or is
		// found generated or orphaned, which a project check can settle -- keeps
		// its text, cursor and undo history. Built afresh, the history went: Undo
		// after Script analysis's Check had nothing left (the author, 16 Dec 2026).
		const builtFor = latest.current.path;
		const kept = carried.current?.path === builtFor ? carried.current.state : null;
		carried.current = null;
		const config = {
			// A draft left open when the editor went elsewhere comes back as it was.
			doc: openDrafts.get(latest.current.path)?.text ?? latest.current.text,
			// Read-only where it is not edited here, but focusable: the cursor
			// shows and moves with the arrow keys, and the highlighted line
			// follows it. `editable.of(false)` would hide the cursor, so the
			// line only moved where it was clicked.
			extensions: luauExtensions({
				readOnly: !editable,
				...(editable
					? {
							completion: luauCompletionSource(
								() => [],
								target,
								() => members.current,
								() => instancesRef.current,
							),
						}
					: {}),
				// The code editor's hover, here too: what every name is and
				// where its Roblox docs page is, in a file that cannot be edited.
				hover: {
					target,
					members: () => members.current,
					modules: () => modules.current,
					instances: () => instancesRef.current,
				},
				// Names the place and the project do not have, under the
				// containers that are settled before the game runs: filled in
				// once the host answers, without rebuilding the view.
				extra: [
					warnings.current.of([]),
					wrapping.current.of(wrapped ? EditorView.lineWrapping : []),
					// Where the cursor is, what can be undone, and what the editor marks.
					EditorView.updateListener.of((update) => {
						if (update.selectionSet || update.docChanged) {
							const head = update.state.selection.main.head;
							const line = update.state.doc.lineAt(head);
							setCaret({ line: line.number, col: head - line.from + 1 });
						}
						if (update.docChanged)
							setHistory({ undo: undoDepth(update.state), redo: redoDepth(update.state) });
						const marked = update.transactions.some((t) =>
							t.effects.some((e) => e.is(setDiagnosticsEffect)),
						);
						if (marked || update.docChanged) {
							const found: FileProblem[] = [];
							forEachDiagnostic(update.state, (d, from) => {
								if (d.severity === "error" || d.severity === "warning")
									found.push({
										severity: d.severity,
										message: d.message,
										line: update.state.doc.lineAt(from).number,
									});
							});
							problemLines.current = [...new Set(found.map((f) => f.line))].sort((a, b) => a - b);
							const errors = found.filter((f) => f.severity === "error").length;
							const warnings = found.length - errors;
							setProblemCounts((was) =>
								was.errors === errors && was.warnings === warnings ? was : { errors, warnings },
							);
							problemsOut.current?.(found);
						}
					}),
					...editing,
				],
			}),
		};
		let state: EditorState;
		try {
			state = kept
				? EditorState.fromJSON(kept, { extensions: config.extensions }, { history: historyField })
				: EditorState.create(config);
		} catch {
			state = EditorState.create(config);
		}
		const instance = new EditorView({ state, parent: host.current });
		view.current = instance;
		setText(instance.state.doc.toString());
		return () => {
			carried.current = { path: builtFor, state: instance.state.toJSON({ history: historyField }) };
			instance.destroy();
			view.current = null;
		};
	}, [doc.path, phone, editable, generated, roswaals]);

	// Wrap lines, as the strip's button sets it, without building the view again.
	useEffect(() => {
		view.current?.dispatch({
			effects: wrapping.current.reconfigure(wrapped ? EditorView.lineWrapping : []),
		});
	}, [wrapped]);

	// A problem picked in Script analysis: the cursor on its line, in view.
	useEffect(() => {
		if (!jumpRef) return;
		jumpRef.current = (line) => {
			const v = view.current;
			if (!v) return;
			const at = v.state.doc.line(Math.min(Math.max(1, line), v.state.doc.lines));
			v.dispatch({ selection: { anchor: at.from }, scrollIntoView: true });
			v.focus();
		};
		return () => {
			jumpRef.current = null;
		};
	}, [jumpRef]);

	// None of this file's problems once it is not on screen, or another file is.
	useEffect(
		() => () => {
			problemLines.current = [];
			setProblemCounts({ errors: 0, warnings: 0 });
			problemsOut.current?.([]);
		},
		[doc.path],
	);

	// The file as it is on disk now -- a compile, a save from elsewhere --
	// unless there is typing here it has not had, which wins until saved,
	// or a draft, which wins until it is applied or discarded.
	useEffect(() => {
		const v = view.current;
		if (!v || dirty.current || drafting) return;
		if (v.state.doc.toString() === doc.text) return;
		v.dispatch({
			changes: { from: 0, to: v.state.doc.length, insert: doc.text },
			annotations: fromDisk.of(true),
		});
	}, [doc.text, drafting]);

	useEffect(() => {
		const known = instances;
		view.current?.dispatch({
			effects: warnings.current.reconfigure(
				targetOfSource(doc.text) !== "lune"
					? [
							lintGutter(),
							luauWarnings((text) => [
								...(known ? instanceProblems(text, known.root, known.self) : []),
								...argumentProblems(text, "block"),
							]),
						]
					: [],
			),
		});
	}, [instances, doc.text]);

	/** Lets the draft go: the file's text again, and Dynamic compiles no longer wait. */
	const discard = () => {
		openDrafts.delete(doc.path);
		setDrafting(false);
		window.clearTimeout(liveTimer.current);
		setLive(null);
		liveDone.current = null;
		draftRef.current?.onOpen(false);
		const v = view.current;
		if (v && v.state.doc.toString() !== latest.current.text) {
			v.dispatch({
				changes: { from: 0, to: v.state.doc.length, insert: latest.current.text },
				annotations: fromDisk.of(true),
			});
		}
	};
	const apply = useRef(async () => undefined as void);
	apply.current = async () => {
		const v = view.current;
		const d = draftRef.current;
		if (!v || !d || !openDrafts.has(doc.path) || applying) return;
		setApplying(true);
		try {
			const done = await d.onApply(v.state.doc.toString());
			if (done) {
				openDrafts.delete(doc.path);
				setDrafting(false);
				window.clearTimeout(liveTimer.current);
				setLive(null);
				liveDone.current = null;
			}
		} finally {
			setApplying(false);
		}
	};
	/**
	 * Live Sync's pause: the draft as it stands applied to the graph, one
	 * pause at a time; typing meanwhile is applied at the pause after.
	 */
	const livePause = useRef(async () => undefined as void);
	livePause.current = async () => {
		const sync = draftRef.current?.live;
		const v = view.current;
		if (!sync || !v || !openDrafts.has(doc.path)) return;
		if (liveBusy.current) {
			window.clearTimeout(liveTimer.current);
			liveTimer.current = window.setTimeout(() => void livePause.current(), sync.pauseMs);
			return;
		}
		const text = v.state.doc.toString();
		// Typed back to what is applied: nothing waits.
		if (text === liveDone.current) {
			setLive((was) => (was?.kind === "applied" ? was : { kind: "same" }));
			return;
		}
		liveBusy.current = true;
		try {
			const result = await sync.onPause(text);
			setLive(result);
			if (result.kind === "applied" || result.kind === "same") {
				liveDone.current = text;
				// The graph changed because of this draft: not a change to warn of.
				const open = openDrafts.get(doc.path);
				if (open) open.revision = undefined;
			}
		} finally {
			liveBusy.current = false;
		}
	};
	/** Live Sync on leaving the editor: what is waiting applied, then the draft let go if all of it is in. */
	const liveSettle = useRef(async () => undefined as void);
	liveSettle.current = async () => {
		const sync = draftRef.current?.live;
		const v = view.current;
		if (!sync || !v || !openDrafts.has(doc.path)) return;
		window.clearTimeout(liveTimer.current);
		if (v.state.doc.toString() !== liveDone.current) await livePause.current();
		if (v.state.doc.toString() !== liveDone.current) return;
		openDrafts.delete(doc.path);
		setDrafting(false);
		setLive(null);
		liveDone.current = null;
		await sync.onSettle();
	};
	useEffect(() => () => window.clearTimeout(liveTimer.current), []);

	/** Recover graph: of the draft when there is one, else of the file. */
	const recover = async () => {
		const v = view.current;
		if (!orphan || applying) return;
		setApplying(true);
		try {
			const text = v && openDrafts.has(doc.path) ? v.state.doc.toString() : null;
			if (await orphan.onRecover(text)) {
				openDrafts.delete(doc.path);
				setDrafting(false);
			}
		} finally {
			setApplying(false);
		}
	};
	const open = openDrafts.get(doc.path);
	const graphChanged =
		!draft?.live &&
		drafting &&
		open !== undefined &&
		(open.base !== doc.text ||
			(open.revision !== undefined && open.revision !== draft?.graphRevision));

	useEffect(() => {
		if (!copied) return;
		const id = window.setTimeout(() => setCopied(false), 1600);
		return () => window.clearTimeout(id);
	}, [copied]);

	const name = doc.path.split("/").pop() ?? doc.path;
	const lines = text === "" ? 0 : text.split(NEWLINE).length;
	const saveText =
		typeof saveState === "object"
			? `Not saved: ${saveState.error}`
			: saveState === "saving"
				? "Saving…"
				: saveState === "unsaved"
					? "Unsaved"
					: "Saved";

	const chrome = slots !== undefined;

	// The on-screen keyboard: while the code has it, the editor, its strip and
	// the Project column end above it, not under it (the author, on an iPad,
	// 15 Dec 2026). The page is put back to the top once the code fits.
	useEffect(() => {
		const visible = window.visualViewport;
		if (!chrome || !visible) return;
		let frame = 0;
		const measure = () => {
			window.cancelAnimationFrame(frame);
			frame = window.requestAnimationFrame(() => {
				const here = !!host.current?.contains(document.activeElement);
				setKeyboard(here ? keyboardInset(visible, window.innerHeight) : 0);
			});
		};
		visible.addEventListener("resize", measure);
		visible.addEventListener("scroll", measure);
		document.addEventListener("focusin", measure);
		document.addEventListener("focusout", measure);
		measure();
		return () => {
			window.cancelAnimationFrame(frame);
			visible.removeEventListener("resize", measure);
			visible.removeEventListener("scroll", measure);
			document.removeEventListener("focusin", measure);
			document.removeEventListener("focusout", measure);
			setKeyboard(0);
		};
	}, [chrome]);
	useEffect(() => {
		if (keyboard === 0) return;
		const root = document.documentElement;
		root.classList.add("keyboard-up");
		root.style.setProperty("--keyboard", `${keyboard}px`);
		const frame = window.requestAnimationFrame(() => settleFrom(host.current));
		return () => {
			window.cancelAnimationFrame(frame);
			root.classList.remove("keyboard-up");
			root.style.removeProperty("--keyboard");
		};
	}, [keyboard]);

	// The note's tap: the cursor to the next marked line after it, round to the first.
	const nextProblem = () => {
		const v = view.current;
		const marked = problemLines.current;
		if (!v || marked.length === 0) return;
		const here = v.state.doc.lineAt(v.state.selection.main.head).number;
		const line = marked.find((n) => n > here) ?? marked[0];
		const at = v.state.doc.line(Math.min(line, v.state.doc.lines));
		v.dispatch({ selection: { anchor: at.from }, scrollIntoView: true });
		v.focus();
	};

	const copy = () => {
		void navigator.clipboard.writeText(text).then(
			() => setCopied(true),
			// A refused clipboard is not worth a dialog: the text is
			// selectable and Ctrl+C is right there.
			() => undefined,
		);
	};
	const graphName =
		draft?.graphName ??
		doc.generatedFrom
			?.split("/")
			.pop()
			?.replace(/\.nodescript$/, "");

	// The file's tools, after the tabs: Open the graph, and More for the rest.
	const tools = slots?.tools
		? createPortal(
				<ToolGroup>
					{generated && (
						<button
							className="tb icon-only"
							title={`Open the graph this was compiled from: ${graphName}`}
							aria-label="Open the graph"
							onClick={() => onOpenGraph(doc.generatedFrom!)}
						>
							<ScriptIcon kind="nodescript" realm={realmOfPath(doc.path)} size={16} />
						</button>
					)}
					<MoreButton
						title={`More: ${name}`}
						sections={[
							{
								entries: [
									onImport && {
										label: onImport.again ? "Reimport as graph" : "Import as graph",
										icon: "graph",
										run: onImport.run,
									},
								],
							},
							{
								entries: [
									{ label: copied ? "Copied" : "Copy", icon: "copy", run: copy },
									{
										label: "Show in folder",
										icon: "folderOpen",
										disabled: !canReveal,
										title: canReveal ? undefined : NOT_HERE,
										run: () => onReveal(doc.path),
									},
									!roswaals && {
										label: "Open in VS Code",
										icon: "external",
										disabled: !canEdit,
										title: canEdit ? "Hand this file to VS Code" : NOT_HERE,
										run: () => onEdit(doc.path),
									},
								],
							},
						]}
					/>
				</ToolGroup>,
				slots.tools,
			)
		: null;

	// The file's main action, where a graph has Compile script.
	const applyTitle = drafting
		? graphChanged
			? `Show what this changes in ${draft?.graphName}, then apply it. The graph has changed since this draft began.`
			: `Show what this changes in ${draft?.graphName}, then apply it`
		: `Type in the file to draft a change to ${draft?.graphName}`;
	const action = slots?.action
		? createPortal(
				orphaned && orphan ? (
					<>
						{/* The main action last, where a confirm button goes; Delete first, away from it. */}
						<button
							className="tb danger"
							disabled={applying}
							title="Delete this file"
							onClick={() => void orphan.onDelete()}
						>
							Delete
						</button>
						{drafting && (
							<button className="tb" disabled={applying} onClick={discard}>
								Discard
							</button>
						)}
						<button
							className="tb primary with-icon tb-collapsible"
							disabled={applying}
							title={
								drafting
									? "Make a graph of this Luau again, with your edits"
									: "Make a graph of this Luau again"
							}
							onClick={() => void recover()}
						>
							<Icon name="recoverGraph" size={15} />
							<span className="tb-label">{applying ? "Recovering…" : "Recover graph"}</span>
						</button>
					</>
				) : generated && draft && !draft.live ? (
					<>
						{drafting && (
							<button
								className="tb"
								disabled={applying}
								title="Let go of the draft"
								onClick={discard}
							>
								Discard
							</button>
						)}
						<button
							className={cx("tb primary with-icon tb-collapsible", graphChanged && "warn")}
							disabled={!drafting || applying}
							title={applyTitle}
							onClick={() => void apply.current()}
						>
							<Icon name="graph" size={15} />
							<span className="tb-label">{applying ? "Applying…" : "Apply to graph"}</span>
						</button>
					</>
				) : editable && !roswaals ? (
					<span
						className={cx("source-chrome-status", typeof saveState === "object" && "failed")}
						role="status"
						title={typeof saveState === "object" ? saveText : "What you type is saved as you go"}
					>
						{typeof saveState === "object" ? "Not saved" : saveText}
					</span>
				) : null,
				slots.action,
			)
		: null;

	// The strip along the foot: the text's size, Undo and Redo, Wrap lines and
	// where the cursor is, as a graph's strip has its zoom; the name in the
	// corner beside it, as a graph has "Script Main".
	const setSize = (next: number) => {
		setCodeSize(next);
		try {
			localStorage.setItem(CODE_SIZE_KEY, String(next));
		} catch {
			// Kept for this tab only.
		}
	};
	const step = (by: number) => {
		const at = CODE_SIZES.indexOf(codeSize);
		const next = CODE_SIZES[Math.min(CODE_SIZES.length - 1, Math.max(0, at + by))];
		if (next !== undefined) setSize(next);
	};
	const run = (command: typeof undo) => {
		const v = view.current;
		if (!v) return;
		command(v);
		setHistory({ undo: undoDepth(v.state), redo: redoDepth(v.state) });
		v.focus();
	};
	const strip = slots?.strip
		? createPortal(
				<>
					<div
						className="side-strip tool-group source-strip"
						role="toolbar"
						aria-label="Text"
						// A tap on the strip leaves focus in the code, so the on-screen
						// keyboard stays up: taking focus dropped it, and Undo's own
						// focus raised it again (the author, on an iPad, 15 Dec 2026).
						onMouseDown={(e) => e.preventDefault()}
					>
						<button
							className="tb icon-only"
							title="Smaller text"
							aria-label="Smaller text"
							disabled={codeSize === CODE_SIZES[0]}
							onClick={() => step(-1)}
						>
							<Icon name="minus" size={16} />
						</button>
						<button
							className="strip-percent"
							title="Back to the editor's own size, 12 px"
							onClick={() => setSize(12)}
						>
							{codeSize} px
						</button>
						<button
							className="tb icon-only"
							title="Larger text"
							aria-label="Larger text"
							disabled={codeSize === CODE_SIZES[CODE_SIZES.length - 1]}
							onClick={() => step(1)}
						>
							<Icon name="plus" size={16} />
						</button>
						{editable && (
							<>
								<span className="strip-rule" />
								<button
									className="tb icon-only"
									title={withKey("Undo", "Ctrl+Z")}
									aria-label="Undo"
									disabled={history.undo === 0}
									onClick={() => run(undo)}
								>
									<Icon name="undo" size={16} />
								</button>
								<button
									className="tb icon-only"
									title={withKey("Redo", "Ctrl+Y")}
									aria-label="Redo"
									disabled={history.redo === 0}
									onClick={() => run(redo)}
								>
									<Icon name="redo" size={16} />
								</button>
							</>
						)}
						<span className="strip-rule" />
						<button
							className={cx("tb icon-only", wrapped && "on")}
							title="Wrap long lines"
							aria-label="Wrap long lines"
							aria-pressed={wrapped}
							onClick={() => setWrapChosen(!wrapped)}
						>
							<Icon name="wrap" size={16} />
						</button>
						<span className="strip-rule" />
						<span className="source-caret" title={`${lines} lines`}>
							Ln {caret.line}, Col {caret.col}
						</span>
						{/* Script analysis is out of room while the keyboard is up: its count stays. */}
						{keyboard > 0 && problemCounts.errors + problemCounts.warnings > 0 && (
							<>
								<span className="strip-rule" />
								<button className="tb source-problems" title="Next problem" onClick={nextProblem}>
									{problemCounts.errors > 0 && (
										<span className="err">{plural(problemCounts.errors, "error")}</span>
									)}
									{problemCounts.errors > 0 && problemCounts.warnings > 0 && " · "}
									{problemCounts.warnings > 0 && (
										<span className="warn">{plural(problemCounts.warnings, "warning")}</span>
									)}
								</button>
							</>
						)}
					</div>
					<div className="source-mark" aria-hidden="true">
						<small>
							{generated ? `Luau of ${graphName}` : orphaned ? "Orphaned output" : "Luau"}
						</small>
						{name}
					</div>
				</>,
				slots.strip,
			)
		: null;

	return (
		<div
			className={cx("source", chrome && "source-chrome")}
			style={chrome ? ({ "--code-size": `${codeSize}px` } as React.CSSProperties) : undefined}
		>
			{tools}
			{action}
			{strip}
			{!chrome && (
				<div className="source-head">
					<span className="name">{name}</span>
					<span className={cx("badge", generated && "generated", orphaned && "orphaned")}>
						{generated ? "generated" : orphaned ? "orphaned output" : "hand-written"}
					</span>
					<span className="meta">{lines} lines</span>
					{/* Only a hand-written file is saved: a draft is not, until it is applied. */}
					{editable && !roswaals && (
						<span
							className={cx("meta", "source-save", typeof saveState === "object" && "failed")}
							role="status"
						>
							{saveText}
						</span>
					)}

					<span style={{ flex: 1 }} />

					{generated ? (
						<button
							className="tb"
							title="Open the graph this was compiled from"
							onClick={() => onOpenGraph(doc.generatedFrom!)}
						>
							Open the graph
						</button>
					) : orphaned ? null : (
						<button
							className="tb primary"
							disabled={!canEdit}
							title={canEdit ? "Hand this file to VS Code" : NOT_HERE}
							onClick={() => onEdit(doc.path)}
						>
							Open in VS Code
						</button>
					)}
					<button
						className="tb"
						disabled={!canReveal}
						title={canReveal ? undefined : NOT_HERE}
						onClick={() => onReveal(doc.path)}
					>
						Show in folder
					</button>
					<button className="tb" onClick={copy}>
						{copied ? "Copied" : "Copy"}
					</button>
				</div>
			)}

			{chrome && !(drafting && draft?.live) ? null : orphaned && orphan ? (
				<div className="source-draft source-orphan" role="status">
					<span className="source-draft-text">
						{drafting ? (
							<>Editing the Luau of a graph that is gone</>
						) : (
							<>No graph writes this file now.</>
						)}
					</span>
					{/* The main action last, where a confirm button goes; Delete first, away from it. */}
					<button
						className="tb danger"
						disabled={applying}
						title="Delete this file"
						onClick={() => void orphan.onDelete()}
					>
						Delete
					</button>
					{drafting && (
						<button className="tb" disabled={applying} onClick={discard}>
							Discard
						</button>
					)}
					<button
						className="tb primary"
						disabled={applying}
						title={
							drafting
								? "Make a graph of this Luau again, with your edits"
								: "Make a graph of this Luau again"
						}
						onClick={() => void recover()}
					>
						{applying ? "Recovering…" : "Recover graph"}
					</button>
				</div>
			) : drafting && draft?.live ? (
				<div
					className={cx(
						"source-draft",
						"source-live",
						(live?.kind === "error" || live?.kind === "unread") && "waiting",
					)}
					role="status"
				>
					<span className="source-draft-text">
						Live Sync to <strong>{draft.graphName}</strong>
						<span className="source-live-state">
							{" · "}
							{live === null
								? "applies when you pause"
								: live.kind === "applied"
									? live.summary
									: live.kind === "same"
										? "up to date"
										: live.kind === "large"
											? `a large edit (${live.summary}): see what it does first`
											: `waiting: ${live.message}`}
						</span>
					</span>
					{(live?.kind === "large" || live?.kind === "unread" || live?.kind === "error") && (
						<>
							<button
								className="tb"
								disabled={applying}
								title="Let go of what is not applied yet"
								onClick={discard}
							>
								Discard
							</button>
							<button
								className="tb primary"
								disabled={applying || live.kind === "error"}
								title="Show what this changes in the graph, then apply it"
								onClick={() => void apply.current()}
							>
								{applying ? "Applying…" : "Apply to graph"}
							</button>
						</>
					)}
				</div>
			) : drafting && draft ? (
				<div className="source-draft" role="status">
					<span className="source-draft-text">
						Editing the Luau of <strong>{draft.graphName}</strong>
						{graphChanged && (
							<span className="source-draft-warn"> · the graph has changed since</span>
						)}
					</span>
					<button className="tb" disabled={applying} onClick={discard}>
						Discard
					</button>
					<button
						className="tb primary"
						disabled={applying}
						title="Show what this changes in the graph, then apply it"
						onClick={() => void apply.current()}
					>
						{applying ? "Applying…" : "Apply to graph"}
					</button>
				</div>
			) : (
				<p className="source-note">
					{generated && drafts ? (
						<>Roswaal writes this file. What you type is a draft until you apply it to the graph.</>
					) : generated ? (
						<>
							Roswaal writes this file. Anything you change here is replaced by the next compile —
							edit the graph instead.
						</>
					) : editable ? (
						<>Roswaal does not touch this file. What you type here is saved as you go.</>
					) : (
						<>
							Roswaal does not touch this file. It is read-only here so nothing can be changed by
							accident; open it in your editor to work on it.
						</>
					)}
				</p>
			)}

			<div className="source-body" ref={host} />
			{/* The name stays in the card where the chrome has no strip for it. */}
			{chrome && !slots?.strip && (
				<div className="source-mark source-mark-in" aria-hidden="true">
					<small>
						{generated ? `Luau of ${graphName}` : orphaned ? "Orphaned output" : "Luau"}
					</small>
					{name}
				</div>
			)}
			{chrome && foot}
		</div>
	);
}

/** Written as a code unit so the escape survives the build. */
const NEWLINE = String.fromCharCode(10);
