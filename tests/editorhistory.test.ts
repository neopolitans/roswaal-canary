/**
 * The code editor built again for the same file keeps its undo history, since
 * canary.384.
 *
 * SourceView builds its CodeMirror view again when the file turns editable or
 * read-only, or is found generated or orphaned, which a project check can
 * settle. Built from scratch, the history went, and Undo after Script
 * analysis's Check undid nothing (the author, 16 Dec 2026). The view now
 * carries its state, history included, into the next build of the same file.
 */

import { readFileSync } from "node:fs";
import { history, historyField, undo, undoDepth } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

describe("the code editor's history across a rebuild", () => {
	it("survives a state carried as JSON with its history field", () => {
		let state = EditorState.create({ doc: "print(1)", extensions: [history()] });
		for (const text of [" -- one", " -- two"]) {
			state = state.update({
				changes: { from: state.doc.length, insert: text },
				annotations: [],
			}).state;
		}
		expect(undoDepth(state)).toBeGreaterThan(0);
		const json = state.toJSON({ history: historyField });
		const again = EditorState.fromJSON(
			json,
			{ extensions: [history()] },
			{ history: historyField },
		);
		expect(again.doc.toString()).toBe("print(1) -- one -- two");
		expect(undoDepth(again)).toBe(undoDepth(state));
		let undone = again;
		undo({ state: again, dispatch: (tr) => (undone = tr.state) });
		expect(undone.doc.toString().length).toBeLessThan(again.doc.toString().length);
	});

	it("is how SourceView builds the same file again", () => {
		const text = readFileSync(new URL("../src/app/SourceView.tsx", import.meta.url), "utf8");
		expect(text).toContain("state: instance.state.toJSON({ history: historyField })");
		expect(text).toContain(
			"EditorState.fromJSON(kept, { extensions: config.extensions }, { history: historyField })",
		);
		expect(text).toContain("carried.current?.path === builtFor");
	});
});
