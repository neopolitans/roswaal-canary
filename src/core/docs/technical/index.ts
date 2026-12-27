/**
 * Roswaal Technical, as sections of the documentation: a home, How Roswaal
 * works, Concepts, and the specification's front page and its fourteen
 * chapters in three parts. `buildSite` places them under their own heading in
 * the contents, but for the home and the specification, and `technicalSite.ts`
 * builds technical.roswaal.app from them all.
 */

import type { DocPage, DocSection, PageContext } from "../site.js";
import { abstractionsPage } from "./abstractions.js";
import { accessibilityPage } from "./accessibility.js";
import { architecturePage } from "./architecture.js";
import { conceptPages } from "./concepts.js";
import { executionPage } from "./execution.js";
import { fileFormatPage } from "./fileFormat.js";
import { technicalHomePage } from "./home.js";
import { interactionPage } from "./interaction.js";
import { luauForLunePage, luauForRobloxPage } from "./luauForRoblox.js";
import { overviewPage } from "./overview.js";
import { placeFileObjectsPage } from "./placeFileObjects.js";
import { principlesPage } from "./principles.js";
import { conformancePage, processPage } from "./process.js";
import { requirementsPage } from "./requirements.js";
import { sketchbookPage } from "./sketchbook.js";
import { specificationPage } from "./specification.js";
import { typesPage } from "./types.js";
import { visualGrammarPage } from "./visualGrammar.js";
import { writingAProfilePage } from "./writingAProfile.js";

/** The section slugs of each kind of article: the site gives each a folder of its own. */
export const TECHNICAL_HOME = "technical";
export const HOW_IT_WORKS = "technical-how";
export const CONCEPTS = "technical-concepts";

/** How Roswaal works, in reading order. */
function howItWorksPages(): DocPage[] {
	return [architecturePage(), placeFileObjectsPage(), sketchbookPage()];
}

/** What of Roswaal Technical the documentation has too: all but the specification, and the home that leads to it. */
export function technicalArticles(group: string, ctx: PageContext): DocSection[] {
	return technicalSections(group, ctx).filter(
		({ slug }) => slug === HOW_IT_WORKS || slug === CONCEPTS,
	);
}

export function technicalSections(group: string, ctx: PageContext): DocSection[] {
	const howItWorks = howItWorksPages();
	const concepts = conceptPages(ctx);
	const specification = specificationPage();
	const partOne = [
		overviewPage(),
		principlesPage(),
		abstractionsPage(),
		interactionPage(),
		visualGrammarPage(ctx),
		typesPage(),
		executionPage(),
		accessibilityPage(),
		fileFormatPage(),
	];
	const partTwo = [writingAProfilePage(), luauForRobloxPage(), luauForLunePage()];
	const partThree = [conformancePage(), processPage()];
	return [
		{
			title: "Roswaal Technical",
			slug: TECHNICAL_HOME,
			group,
			pages: [technicalHomePage({ howItWorks, concepts, specification })],
		},
		{ title: "How Roswaal works", slug: HOW_IT_WORKS, group, pages: howItWorks },
		{ title: "Concepts", slug: CONCEPTS, group, pages: concepts },
		{
			title: "About the specification",
			slug: "technical-specification",
			group,
			pages: [specification],
		},
		{ title: "Part I · Principles", slug: "technical-principles", group, pages: partOne },
		{ title: "Part II · Profiles", slug: "technical-profiles", group, pages: partTwo },
		{
			title: "Part III · Conformance and process",
			slug: "technical-process",
			group,
			pages: [...partThree, requirementsPage([...partOne, ...partTwo, ...partThree])],
		},
	];
}
