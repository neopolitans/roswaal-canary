/** Settings › Place Editor › Graphics' memory bar: held at the page's foot, so it is seen to move as settings change. */

import { useContext } from "react";

import { matches } from "../../../app/settingsList.js";
import { Search } from "../../../app/settingsParts.jsx";
import { MemoryUsage } from "../MemoryUsage.jsx";
import { GRAPHICS } from "./ownWords.js";

export function MemorySection() {
	const { query, page } = useContext(Search);
	const { title, help, words } = GRAPHICS.memoryUsage;
	if (query && !page && !matches(query, title, help, ...words)) return null;
	return (
		// `setting`: found by a search, as a row is.
		<div className="settings-memory setting" data-setting="memoryUsage">
			<MemoryUsage open />
		</div>
	);
}
