/**
 * A Luau tab's controls in the editor's chrome (canary.333, the concept the
 * author approved on 10 Dec 2026): given the top bar's slots, the source card
 * is all code, with the file's name in its corner; without them it keeps its
 * head, as anywhere else it is drawn. The slots themselves are portals, which
 * a server render does not draw, so the card is what is checked here.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SourceView, type SourceViewProps } from "../src/app/SourceView.jsx";

const base: SourceViewProps = {
	doc: {
		path: "src/ServerScriptService/Source/Main.server.luau",
		text: "print(1)\n",
		generatedFrom: ".roswaal/scripts/ServerScriptService/Source/Main.nodescript",
	} as SourceViewProps["doc"],
	onOpenGraph: () => {},
	onEdit: () => {},
	onReveal: () => {},
};
const render = (props: Partial<SourceViewProps>) =>
	renderToStaticMarkup(createElement(SourceView, { ...base, ...props }));

describe("a Luau tab in the editor's chrome", () => {
	it("is all code, with its name in the corner, when the top bar takes its controls", () => {
		const html = render({ slots: { tools: null, action: null } });
		expect(html).not.toContain("source-head");
		expect(html).not.toContain("source-note");
		expect(html).toContain('class="source source-chrome"');
		expect(html).toContain("Luau of Main");
		expect(html).toContain("Main.server.luau");
	});

	it("keeps its head and note where nothing takes them", () => {
		const html = render({});
		expect(html).toContain("source-head");
		expect(html).toContain("Open the graph");
		expect(html).toContain("source-note");
		expect(html).not.toContain("source-mark");
	});

	it("names a hand-written file as Luau, and orphaned output as such", () => {
		const mine = { ...base.doc, generatedFrom: undefined } as SourceViewProps["doc"];
		expect(render({ doc: mine, slots: { tools: null, action: null } })).toMatch(
			/<small>Luau<\/small>Main\.server\.luau/,
		);
		expect(
			render({
				doc: mine,
				slots: { tools: null, action: null },
				orphan: { onRecover: async () => false, onDelete: async () => {} },
			}),
		).toContain("Orphaned output");
	});
});
