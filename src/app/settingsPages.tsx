/** Settings › About, which is not rows of settings. Themes, the other such page, is `themesPage.tsx`. */

import { type ReactNode, useContext, useState } from "react";
import { CARRIED_LICENCES } from "../core/licenceData.js";
import { Icon } from "./icons.jsx";
import { BundledNotices, LicenceDetail } from "./LicenceView.jsx";
import { matches } from "./settingsList.js";
import { Group, Search } from "./settingsParts.jsx";

/** Settings › About: how Roswaal is made, and the licences it carries. */
export function About() {
	return (
		<>
			<Made />
			<Licences />
		</>
	);
}

/**
 * A disclosure, not an attribution. Nothing of Anthropic's is in Roswaal and no
 * licence asks for this; it is said because a reader is owed it. The same two
 * sentences are under the attributions list in the docs and in the README.
 */
function Made() {
	const { query, page } = useContext(Search);
	if (query && !page && !matches(query, "How Roswaal is made maintainer Claude Anthropic AI"))
		return null;
	return (
		<Group title="How Roswaal Is Made">
			<div className="setting made-note">
				<p>
					Roswaal is designed and directed by its maintainer, and much of its code is written with
					Claude, Anthropic's AI model. The commits Claude helped write credit it as a co-author.
				</p>
				<p>
					Nothing of Anthropic's is in Roswaal, and Roswaal is not affiliated with or endorsed by
					Anthropic.
				</p>
			</div>
		</Group>
	);
}

/**
 * Everything of other people's that Roswaal carries, each licence in full.
 *
 * The licences kept by hand are compiled in (`src/core/licenceData.ts`); the
 * packages a build bundles are in the notices file beside that build, which
 * `BundledNotices` reads, so this page shows what this copy really carries.
 * One open at a time: a licence is read one at a time, and the page stays a
 * list to find yours in. The same list as the notices file and the docs, the
 * Luau logo's included: its row says what the logo is for.
 */
function Licences() {
	const { query, page } = useContext(Search);
	const [open, setOpen] = useState<string | null>(null);
	const toggle = (key: string) => setOpen((was) => (was === key ? null : key));
	// By its own name: a search for anything else is not for the packages' names.
	if (query && !page && !matches(query, "licences notices")) return null;

	const row = (key: string, name: string, spdx: string, holder: string, body: ReactNode) => (
		<div className="setting licence-row" key={key}>
			<button
				type="button"
				className="licence-head"
				aria-expanded={open === key}
				onClick={() => toggle(key)}
			>
				<Icon name="chevron" size={14} rotate={open === key ? 0 : -90} />
				<span className="licence-name">{name}</span>
				<span className="spdx">{spdx}</span>
				<span className="licence-holder">{holder}</span>
			</button>
			{open === key && body}
		</div>
	);

	return (
		<>
			<Group
				title="Licences Kept with Roswaal"
				note="Roswaal is 0BSD, but for Aemoria and four of its examples, which are CC BY 4.0, by MayLizbeth and Claude. What it carries of other people's, with each licence exactly as it was published."
			>
				{CARRIED_LICENCES.map((licence) =>
					row(
						licence.file,
						licence.name,
						licence.spdx,
						licence.holder,
						<LicenceDetail licence={licence} />,
					),
				)}
			</Group>
			<Group title="Bundled Packages">
				{row(
					"notices",
					"Third-party notices",
					"MIT · ISC · BSD",
					"Every package in this build",
					<BundledNotices />,
				)}
			</Group>
			<p className="settings-note">
				The schemes credited to <strong>neopolitans</strong> are the maintainer's own and carry no
				third-party claim. Who made what, and how Roswaal uses it, is on the Attributions page in
				the docs, and in <code>ATTRIBUTIONS.md</code>.
			</p>
		</>
	);
}
