/** The ring of tools in Build, which has no session to hear its key or to say its tools. */

import { useEffect } from "react";
import { asks } from "../../../../app/actions/keys.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import { offered } from "../../../../app/actions/offers.js";
import { isTextEntry } from "../../../../app/keys.js";
import { useShowing } from "../../../../app/pageHost.jsx";
import { HandTools } from "../shapes/HandTools.jsx";
import { askHand } from "../shapes/handAsks.js";
import type { ViewportController } from "../viewport/controller.js";
import { BUILD_RING, buildRings, buildTools } from "./buildTools.js";
import { buildMenu, modeTools } from "./handMenu.js";
import { sketchedTools } from "./shared.js";

const OPEN = '[role$="dialog"], [role="menu"], dialog[open]';

export function BuildRing({ controller }: { controller: ViewportController }) {
	const showing = useShowing();
	useEffect(() => {
		const key = (e: KeyboardEvent) => {
			if (e.repeat || e.defaultPrevented || !showing() || isTextEntry(e.target)) return;
			if (!asks(e, PLACE_MORE.ring) || document.querySelector(OPEN)) return;
			e.preventDefault();
			askHand({ what: "ring" });
		};
		addEventListener("keydown", key);
		return () => removeEventListener("keydown", key);
	}, [showing]);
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
