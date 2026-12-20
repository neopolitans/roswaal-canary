/**
 * Roswaal Technical's home: what the site is, and its three kinds of article.
 * The lists are built from the articles themselves, so a new one is listed
 * here once it is in `index.ts`.
 */

import { stripMarkup } from "../markup.js";
import type { DocPage } from "../site.js";

/** An article as the home lists it: its title as a link, and its summary. */
function listed(page: DocPage): string {
	return `[${page.title}](${page.slug}): ${stripMarkup(page.summary)}`;
}

export function technicalHomePage(parts: {
	howItWorks: readonly DocPage[];
	concepts: readonly DocPage[];
	specification: DocPage;
}): DocPage {
	return {
		slug: "technical",
		title: "Roswaal Technical",
		summary: "How Roswaal works, the ideas behind it, and its specification.",
		blurb:
			"Technical articles about Roswaal: how each part works, with links to its source, short concepts, and the specification.",
		blocks: [
			{
				t: "p",
				text:
					"Roswaal is a visual scripting editor that compiles node graphs to Luau. This is where " +
					"its technical writing lives: for programmers, technical artists and anyone building " +
					"on it or alongside it. Roswaal is open source under 0BSD, and every article links the " +
					"code it describes.",
			},

			{ t: "h", level: 2, text: "How Roswaal works" },
			{
				t: "p",
				text: "Plain breakdowns of one part of Roswaal each: what it does, and where the code is.",
			},
			{ t: "ul", items: parts.howItWorks.map(listed) },

			{ t: "h", level: 2, text: "Concepts" },
			{
				t: "p",
				text: "Short explainers of the ideas the rest builds on. Start here if you are new.",
			},
			{ t: "ul", items: parts.concepts.map(listed) },

			{ t: "h", level: 2, text: "Specification" },
			{
				t: "p",
				text:
					"Roswaal's design written as a standard, so another editor can implement it: what a " +
					"graph is, how it is drawn and used, what it means when it runs, and how it is stored. " +
					"It is formal, and a draft.",
			},
			{ t: "ul", items: [listed(parts.specification)] },
		],
	};
}
