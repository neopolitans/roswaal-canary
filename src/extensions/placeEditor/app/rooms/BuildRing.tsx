/** The ring of tools in Build, which has no session to hear its key or to say its tools. */

import { offered } from "../../../../app/actions/offers.js";
import { HandTools } from "../shapes/HandTools.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { BUILD_RING, buildRings, buildTools } from "./buildTools.js";
import { buildMenu, modeTools } from "./handMenu.js";
import { sketchedTools } from "./shared.js";
import { useRingKey } from "./useRingKey.js";

export function BuildRing({ controller }: { controller: ViewportController }) {
	useRingKey();
	const all = () => buildTools(offered());
	return (
		<HandTools
			mode="build"
			given={BUILD_RING}
			rings={() => buildRings(all())}
			every={all}
			menu={() => buildMenu(all(), modeTools(controller, "build"))}
			sizes={[]}
			there={sketchedTools(controller)}
		/>
	);
}
