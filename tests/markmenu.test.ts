/**
 * The mark's menu, in the 1.2.0 layout: what it holds in each window, what its
 * rows run, and that the other layout keeps the mark and the strip it had.
 */

import type { MouseEvent } from "react";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const switchMode = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../src/app/pageHost.jsx", async (original) => ({
	...(await original<typeof import("../src/app/pageHost.jsx")>()),
	switchMode,
}));

import { MarkMenu, markSections } from "../src/app/MarkMenu.jsx";
import { shownSections } from "../src/app/menuModel.js";
import { NextLayout } from "../src/app/nextLayout.js";
import { setStartCard, startCardOpen } from "../src/app/startCard/whenShown.js";
import { ProjectBar, type ProjectBarProps } from "../src/app/Toolbar.jsx";
import type { RoswaalConfig } from "../src/core/schema.js";

const actions = () => ({ onProjects: vi.fn(), onNewProject: vi.fn(), onSettings: vi.fn() });

const click = (over: Partial<MouseEvent> = {}) =>
	({
		button: 0,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		preventDefault: vi.fn(),
		...over,
	}) as unknown as MouseEvent;

describe("what the mark's menu holds", () => {
	it.each(["editor", "designer", "docs"] as const)("is the same in %s, its own ticked", (page) => {
		const sections = shownSections(markSections(page, actions()));
		expect(sections.map((s) => [s.label, s.entries.map((e) => e.label)])).toEqual([
			[undefined, ["Projects…", "New Project…"]],
			["Windows", ["Editor", "Node Design", "Docs"]],
			// The card is the editor's, where there is a project to begin.
			[undefined, page === "editor" ? ["Getting Started", "Settings"] : ["Settings"]],
		]);
		const windows = sections[1].entries;
		expect(windows.map((e) => e.current)).toEqual(
			["editor", "designer", "docs"].map((one) => one === page),
		);
		expect(windows.map((e) => e.hint !== undefined)).toEqual(windows.map((e) => e.current));
	});

	it("runs what the window gives it", () => {
		const does = actions();
		const [projects, , rest] = shownSections(markSections("editor", does));
		projects.entries[0].run?.(click());
		projects.entries[1].run?.(click());
		expect(startCardOpen()).toBe(false);
		rest.entries[0].run?.(click());
		expect(startCardOpen()).toBe(true);
		setStartCard(false);
		rest.entries[1].run?.(click());
		expect(does.onProjects).toHaveBeenCalledOnce();
		expect(does.onNewProject).toHaveBeenCalledOnce();
		expect(does.onSettings).toHaveBeenCalledOnce();
	});

	it("shows Projects… as already open where the gallery is in front", () => {
		const { onProjects: _, ...rest } = actions();
		expect(shownSections(markSections("editor", rest))[0].entries[0].disabled).toBe(true);
	});

	it("switches this tab on a plain click, and leaves Ctrl-click to the browser", () => {
		const onLeave = vi.fn();
		const docs = shownSections(markSections("editor", { ...actions(), onLeave }))[1].entries[2];
		expect(docs.link?.href).toContain("docs");
		const held = click({ ctrlKey: true });
		docs.run?.(held);
		expect(held.preventDefault).not.toHaveBeenCalled();
		expect(switchMode).not.toHaveBeenCalled();
		const plain = click();
		docs.run?.(plain);
		expect(plain.preventDefault).toHaveBeenCalled();
		expect(onLeave).toHaveBeenCalledWith("docs");
		expect(switchMode).toHaveBeenCalledWith("docs");
	});
});

describe("the editor's bar by layout", () => {
	const bar = (next: boolean) => {
		const props = {
			config: { compileMode: "hot" } as RoswaalConfig,
			busy: null,
			panels: [],
			panelButtons: false,
			...actions(),
		} as unknown as ProjectBarProps;
		const children: ReactNode = createElement(ProjectBar, props);
		return renderToStaticMarkup(createElement(NextLayout.Provider, { value: next }, children));
	};

	it("has the mark's menu and no strip in the 1.2.0 layout", () => {
		const html = bar(true);
		expect(html).toContain("mark-button");
		expect(html).toContain("mark-chevron");
		expect(html).not.toContain("mode-strip");
	});

	it("keeps the mark and the strip in the other", () => {
		const html = bar(false);
		expect(html).not.toContain("mark-button");
		expect(html).toContain("window-mark");
		expect(html).toContain("mode-strip");
	});

	it("says it opens a menu", () => {
		const html = renderToStaticMarkup(createElement(MarkMenu, { window: "docs", ...actions() }));
		expect(html).toContain('aria-haspopup="menu"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).toMatch(/aria-label="Roswaal [^"]+, Docs"/);
	});
});
