/** The bar along the top that says to refresh: see `newBuild.ts`. */

import { pageStateText, refreshPage, usePageState } from "./newBuild.js";

export function NewBuildBanner() {
	const text = pageStateText(usePageState());
	if (text === null) return null;
	return (
		<div className="canary-banner new-build-banner" role="status">
			<span className="canary-banner-text">{text}</span>
			<button type="button" className="tb primary" onClick={() => void refreshPage()}>
				Refresh
			</button>
		</div>
	);
}
