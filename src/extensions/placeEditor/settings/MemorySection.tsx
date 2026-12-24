/** Settings › Graphics' memory bar: held at the page's foot, so it is seen to move as settings change. */

import { useContext } from "react";

import { matches, Search } from "../../../app/settingsParts.jsx";
import { MemoryUsage } from "../MemoryUsage.jsx";

export function MemorySection() {
	const { query, page } = useContext(Search);
	if (query && !page && !matches(query, "Memory usage in use total RAM Roswaal's 3D view"))
		return null;
	return (
		// `setting`: found by a search, as a row is.
		<div className="settings-memory setting">
			<MemoryUsage notes />
		</div>
	);
}
