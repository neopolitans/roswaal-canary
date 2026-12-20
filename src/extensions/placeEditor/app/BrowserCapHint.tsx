/**
 * The 30 Hz hint under the frame graph (the Profiler's Live, Inspect ›
 * Renderer's This frame): one line, shown only while the browser holds the
 * view's frames at 30 Hz, as Safari's Low Power Mode does. See browserCap.ts.
 */

import { BROWSER_CAP_HINT } from "./viewport/browserCap.js";

export function BrowserCapHint({ capped }: { capped: boolean }) {
	return capped ? (
		<p className="place-summary browser-cap" role="status">
			{BROWSER_CAP_HINT}
		</p>
	) : null;
}
