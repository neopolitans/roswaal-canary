/** What is done with the other windows' cameras, under the ball while there are any. */

import { type CSSProperties, useSyncExternalStore } from "react";
import { cameraColour, cameraName } from "../../../../app/secondView/cameraColours.js";
import type { Tool } from "../rooms/Tool.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { othersOf } from "./others.js";

/** A camera's number on its colour, as on its orb. */
export const CameraMark = ({ number }: { number: number | null }) => (
	<i
		className={number === null ? "vp-cam-mark vp-cam-mark--editor" : "vp-cam-mark"}
		style={{ "--other": cameraColour(number) } as CSSProperties}
	>
		{number}
	</i>
);

/** `marks`: whose it is, on the button itself, where there are several. */
export type OtherTool = Tool & { marks?: number | null };

export function useOtherTools(controller: ViewportController): readonly OtherTool[] {
	const others = othersOf(controller);
	const { cameras, chosen, shown, following } = useSyncExternalStore(
		others.subscribe,
		others.getState,
	);
	if (!chosen) return [];
	const name = cameraName(chosen.number);
	const several = cameras.length > 1;
	const marks = several ? { marks: chosen.number } : {};
	return [
		...(several
			? cameras.map(
					({ id, number }): OtherTool => ({
						id: `other.${number}`,
						face: <CameraMark number={number} />,
						label: cameraName(number),
						title: "Go There and Follow are for this one",
						on: id === chosen.id,
						run: () => others.choose(id),
					}),
				)
			: []),
		{
			id: "other.go",
			icon: "otherGo",
			label: `Go to ${name}`,
			short: "Go To",
			title: "See what it sees",
			...marks,
			run: () => others.go(),
		},
		{
			id: "other.follow",
			icon: "otherFollow",
			label: `Follow ${name}`,
			short: "Follow",
			title: "Go along with it until you move the view",
			on: following,
			...marks,
			run: () => others.follow(),
		},
		{
			id: "other.show",
			icon: "otherCamera",
			label: `${shown ? "Hide" : "Show"} ${several ? "the Cameras" : name}`,
			short: shown ? "Hide" : "Show",
			title: "Where it looks from. It is never in a picture or a video",
			on: shown,
			run: () => others.show(),
		},
	];
}
