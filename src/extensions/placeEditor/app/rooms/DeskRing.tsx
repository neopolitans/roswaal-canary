/** The ring and the menu at the hand, with their keys, where a graph or a node map is in front. */

import { offered } from "../../../../app/actions/offers.js";
import { AtHand } from "../shapes/AtHand.jsx";
import { HandTools } from "../shapes/HandTools.jsx";
import { handAt } from "../shapes/handAsks.js";
import { VIEW_MODES, type ViewMode } from "../viewport/viewModes.js";
import { buildTools } from "./buildTools.js";
import { DESKS, type DeskMode, deskMenu, deskRings } from "./deskTools.js";
import type { Tool } from "./Tool.jsx";
import { useRingKey } from "./useRingKey.js";

/** The longest word sets how wide the ring is. */
const SHORT: Readonly<Record<string, string>> = {
	"graph.connect": "Connect",
	"graph.codeBlock": "To Code",
	"graph.selectAll": "Select All",
	"map.selectAll": "Select All",
};

export function DeskRing({
	mode,
	onAdd,
	onMode,
}: {
	mode: DeskMode;
	/** Adds where the hand is, and not in the middle. */
	onAdd?: (at: { x: number; y: number }) => void;
	/** Goes to the place, and to work there in that way; none in a project that has no place. */
	onMode?: (mode: ViewMode) => void;
}) {
	useRingKey();
	const modes: readonly Tool[] = onMode
		? VIEW_MODES.map(({ id, icon, label, title }) => ({
				...{ id: `mode.${id}`, icon, label, title },
				run: () => onMode(id),
			}))
		: [];
	const all = () =>
		buildTools(offered(), mode).map((tool) =>
			tool.id === "graph.add" && onAdd
				? { ...tool, run: () => onAdd(handAt()) }
				: {
						...tool,
						short: SHORT[tool.id],
						// What a graph does it does by its keys, and the ring and the menu keep
						// every key to themselves until they are gone.
						run: () => void setTimeout(tool.run),
					},
		);
	return (
		<>
			<AtHand />
			<HandTools
				key={mode}
				mode={mode}
				given={DESKS[mode].ring.map(({ id }) => id)}
				rings={() => deskRings(mode, all())}
				every={all}
				menu={() => deskMenu(mode, all(), modes)}
				sizes={[]}
			/>
		</>
	);
}
