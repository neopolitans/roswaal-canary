/** The mode a view is in, with its tools said: for whoever puts them somewhere. */

import { type ReactNode, useSyncExternalStore } from "react";
import { SculptMoment, SculptOver, SculptTold, useSculptParts } from "../shapes/SculptBar.jsx";
import type { ShapesSession } from "../shapes/session.js";
import { SketchMoment, SketchOver, SketchTold, useSketchParts } from "../sketches/SketchBar.jsx";
import type { SketchSession } from "../sketches/session.js";
import type { ViewportController, ViewportState } from "../viewport/controller.js";
import type { ModeParts } from "./parts.js";

export interface Mode {
	parts: ModeParts;
	/** What its tools open. */
	menus: ReactNode;
	/** The choices there are for a moment after a line. */
	moment: ReactNode;
	/** What stands over the scene, and what is said at the hand. */
	over: ReactNode;
	/** The tools are hidden: the scene alone. */
	bare: boolean;
}
interface Of<S> {
	session: S;
	controller: ViewportController;
	children: (mode: Mode) => ReactNode;
}

function Sculpt({ session, controller, children }: Of<ShapesSession>) {
	const said = useSculptParts({ session, controller });
	const { bare } = useSyncExternalStore(session.subscribe, session.getState);
	return children({
		...said,
		bare,
		moment: <SculptMoment session={session} />,
		over: (
			<>
				<SculptTold session={session} controller={controller} />
				<SculptOver session={session} />
			</>
		),
	});
}

function Sketch({ session, children }: Of<SketchSession>) {
	const said = useSketchParts({ session });
	const { bare } = useSyncExternalStore(session.subscribe, session.getState);
	return children({
		...said,
		bare,
		moment: <SketchMoment session={session} />,
		over: (
			<>
				<SketchTold session={session} />
				<SketchOver session={session} />
			</>
		),
	});
}

/** `children` with the mode's own; nothing in Build. */
export function WithMode({
	of: { shaping, sketching },
	...props
}: Omit<Of<never>, "session"> & { of: Pick<ViewportState, "shaping" | "sketching"> }) {
	if (shaping) return <Sculpt key="sculpt" {...props} session={shaping} />;
	return sketching ? <Sketch key="sketch" {...props} session={sketching} /> : null;
}
