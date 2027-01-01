/**
 * What stands at the foot of the view: what is loading, a row for the choices
 * there are for a moment or the tool that is out, and a bar. Whoever has the
 * foot also keeps everything else in its place (`barRoom.ts`).
 */

import { type CSSProperties, type ReactNode, type RefObject, useEffect, useRef } from "react";
import { cx } from "../../../../app/cx.js";
import { useBarRoom } from "../barRoom.js";
import { useModeForm } from "../shapes/modeForm.js";
import { AssetCard, RenderBadge, ShaderCard, useKeyboardOver } from "../Viewport.jsx";
import type { ViewportState } from "../viewport/controller.js";

export function Dock({
	state,
	tool = false,
	fits = false,
	onFew,
	moment,
	label = "What it may be",
	children,
	at,
}: {
	at?: RefObject<HTMLDivElement | null>;
	state: Pick<ViewportState, "render" | "assets" | "shaders" | "summary" | "handleNote">;
	/** A tool with options is out. */
	tool?: boolean;
	/** Its bar is drawn as there is room for it; `onFew`: there is too little for the whole of it. */
	fits?: boolean;
	onFew?: (few: boolean) => void;
	/** The row over it. */
	moment?: ReactNode;
	label?: string;
	children?: ReactNode;
}) {
	const { finger } = useModeForm();
	const own = useRef<HTMLDivElement>(null);
	const dock = at ?? own;
	const few = useBarRoom(dock, fits);
	useEffect(() => onFew?.(few), [onFew, few]);
	const keyboard = useKeyboardOver(dock);
	return (
		<div
			className={cx("vp-dock vp-dock--next", finger && "vp-dock--finger", tool && "vp-dock--tool")}
			ref={dock}
			style={keyboard > 0 ? ({ "--vp-keyboard": `${keyboard}px` } as CSSProperties) : undefined}
		>
			<div className="vp-said">
				<ShaderCard shaders={state.shaders} />
				<AssetCard assets={state.assets} boxed={state.summary?.unionBoxes ?? 0} />
				{/* How it is drawn is in the View card; over the view, only what is not the picture itself. */}
				{(state.render.mode !== "lit" || state.render.freezeShadows) && (
					<RenderBadge render={state.render} />
				)}
				{state.handleNote && (
					<div className="vp-render-badge vp-handle-note" role="status">
						{state.handleNote}
					</div>
				)}
			</div>
			{moment && (
				<div className="vp-row" role="toolbar" aria-label={label}>
					{moment}
				</div>
			)}
			{children}
		</div>
	);
}
