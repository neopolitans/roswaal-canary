/** The keys of a dialog: which Enter answers it, what is chosen when it opens, and Tab kept inside: `Dialog.tsx`, `dialogKeys.ts`. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dialog, type DialogRequest } from "../src/app/Dialog.jsx";
import { entersFrom, keepTabIn } from "../src/app/dialogKeys.js";

/** Something that lies in `tag`s, the nearest first. */
const within = (...tags: string[]) => ({
	closest: (selector: string) => {
		const asked = selector.split(",").map((one) => one.trim().replace(/\[.*/, ""));
		return tags.find((tag) => asked.includes(tag)) ?? null;
	},
});

describe("Enter in a dialog", () => {
	it("presses the button it is on, and never answers for Cancel", () => {
		expect(entersFrom(within("button", "div"))).toBe(false);
		// On the words or the icon inside one.
		expect(entersFrom(within("span", "button", "div"))).toBe(false);
	});

	it("is the list's or the text's own in one", () => {
		for (const tag of ["select", "textarea", "a"]) expect(entersFrom(within(tag, "div"))).toBe(false);
	});

	it("answers from a name's field, and from the dialog itself", () => {
		expect(entersFrom(within("input", "label", "div"))).toBe(true);
		expect(entersFrom(within("div"))).toBe(true);
		expect(entersFrom(null)).toBe(true);
	});
});

describe("what is chosen when it opens", () => {
	const shown = (request: DialogRequest) =>
		renderToStaticMarkup(<Dialog request={request} resolve={() => undefined} />);
	const chosen = (html: string) =>
		[...html.matchAll(/<button[^>]*autofocus[^>]*>([^<]*)/gi)].map(([, name]) => name);

	it("is Cancel where something is taken away", () => {
		const html = shown({ kind: "confirm", title: "Delete Tank?", message: "", danger: true });
		expect(chosen(html)).toEqual(["Cancel"]);
		expect(html).not.toContain("to confirm");
		const form: DialogRequest = { kind: "form", title: "", message: "", fields: [], danger: true };
		expect(chosen(shown(form))).toEqual(["Cancel"]);
	});

	it("is the answer itself elsewhere", () => {
		const html = shown({ kind: "confirm", title: "Open?", message: "", confirmLabel: "Open" });
		expect(chosen(html)).toEqual(["Open"]);
		expect(html).toContain("to confirm");
	});
});

describe("Tab in a dialog", () => {
	const dialog = (count: number) => {
		const doc = { activeElement: null as unknown };
		const all = Array.from({ length: count }, () => {
			const one = {
				getClientRects: () => [0],
				focus: () => {
					doc.activeElement = one;
				},
			};
			return one;
		});
		const box = {
			ownerDocument: doc,
			querySelectorAll: () => all,
			contains: (one: unknown) => one === box || all.includes(one as (typeof all)[number]),
		};
		return { all, doc, box: box as unknown as HTMLElement };
	};

	it("goes round and never out", () => {
		const { all, doc, box } = dialog(3);
		doc.activeElement = all[2];
		expect(keepTabIn(box, false)).toBe(true);
		expect(doc.activeElement).toBe(all[0]);
		expect(keepTabIn(box, true)).toBe(true);
		expect(doc.activeElement).toBe(all[2]);
	});

	it("is left to the browser between them", () => {
		const { all, doc, box } = dialog(3);
		doc.activeElement = all[1];
		expect(keepTabIn(box, false)).toBe(false);
		expect(keepTabIn(box, true)).toBe(false);
	});

	it("comes in from the page behind", () => {
		const { all, doc, box } = dialog(2);
		doc.activeElement = { behind: true };
		keepTabIn(box, false);
		expect(doc.activeElement).toBe(all[0]);
	});
});
