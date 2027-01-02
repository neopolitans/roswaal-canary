/**
 * Sculpt or Sketch in the room it is drawn in (`drawRoom.ts`): the columns, the
 * shelf, the ball and the ring, each with what `arrange` gave it.
 */

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { cx } from "../../../../app/cx.js";
import type { Room } from "../../../../app/drawRoom.js";
import { useComes } from "../../../../app/motionHooks.jsx";
import { roomChanged, roomLater } from "../../../../app/room.js";
import { HandTools } from "../shapes/HandTools.jsx";
import { type Hand, useHand, useModeForm } from "../shapes/modeForm.js";
import { ViewBall } from "../ViewBall.jsx";
import type { ViewportController, ViewportState } from "../viewport/controller.js";
import { Shelf, Standing } from "./Blocks.jsx";
import { Dock } from "./Dock.jsx";
import { goFrom, useHandMenu } from "./handMenu.js";
import { useToolRing } from "./ownRing.js";
import { arrange, arrangeTouch, type Block } from "./parts.js";
import { HAND_MENU, PLAZA, RING, SEARCH, sketchedTools } from "./shared.js";
import type { Tool } from "./Tool.jsx";
import type { Mode } from "./WithMode.jsx";

/** Boxes from the top down at one side. Where, and how much of it there is room for, is barRoom.ts's. */
function Column({
	at,
	middle,
	thumb,
	label,
	boxes,
}: {
	at: Hand;
	/** Half way down the view, and not from its top. */
	middle?: boolean;
	/** Over the touch stick, and not from the view's top: what else is at that side is over it. */
	thumb?: boolean;
	label: string;
	boxes: readonly (readonly Block[])[];
}) {
	const inside = useRef<HTMLDivElement>(null);
	// In its place before it is seen to come to it; and again as what is in it may be another height.
	useLayoutEffect(roomChanged);
	useLayoutEffect(() => roomLater, []);
	useComes(inside, `${thumb ? "thumb" : "col"}-${at}`, { from: at });
	return (
		<div
			className={cx("vp-col", `vp-col--${at}`)}
			data-middle={middle || undefined}
			data-thumb={thumb || undefined}
		>
			<div
				ref={inside}
				className="vp-col-in"
				role="toolbar"
				aria-orientation="vertical"
				aria-label={label}
				data-surface="0"
			>
				{boxes.map((blocks, i) => (
					<div
						key={blocks[0]?.kind === "tools" ? `tools-${i}` : blocks[0]?.kind}
						className="vp-box"
					>
						<Standing blocks={blocks} />
					</div>
				))}
			</div>
		</div>
	);
}

export function ModeRoom({
	controller,
	state,
	room,
	parts,
	menus,
	moment,
	modes,
	more,
	bare,
	children,
}: Omit<Mode, "over"> & {
	controller: ViewportController;
	state: Pick<ViewportState, "speed" | "render" | "assets" | "shaders" | "summary" | "handleNote">;
	room: Room;
	/** The modes, where no top row has them. */
	modes?: readonly Tool[];
	/** What is not the mode's and has no other place: in the view's card. */
	more: readonly Tool[];
	children: ReactNode;
}) {
	const [hand] = useHand();
	const { finger, phone } = useModeForm();
	// A tablet, with the touch sticks at its foot in every room.
	const touch = finger && !phone;
	const [ringOn] = useToolRing();
	// In Table most tools are in the ring alone.
	const ringed = room === "table" || ringOn === "on";
	const [menuOn] = useHandMenu();
	const finders = menuOn === "on" ? [HAND_MENU, SEARCH] : [SEARCH];
	const ringTool = ringed ? RING : null;
	const { tools, beside, near, shelf, view, ring, thumb } = touch
		? arrangeTouch(room, parts, ringTool, menuOn === "on" ? PLAZA : null)
		: arrange(room, parts, ringTool, finders);
	const rests: Hand = hand === "right" ? "left" : "right";
	const first: readonly (readonly Block[])[] = modes ? [[{ kind: "tools", tools: modes }]] : [];
	if (bare) return children;
	return (
		<>
			{children}
			<div
				className={cx(
					"vp-room",
					`vp-room--${room}`,
					finger && "vp-room--finger",
					touch && "vp-room--touch",
				)}
			>
				{first.length + tools.length > 0 && (
					<Column
						key={`tools-${rests}-${room}`}
						at={rests}
						middle={room === "table"}
						label="Tools"
						boxes={[...first, ...tools]}
					/>
				)}
				{beside.length > 0 && (
					<Column key={`beside-${rests}`} at={rests} label="The tool in hand" boxes={beside} />
				)}
				{thumb.length > 0 && (
					<Column key={`thumb-${rests}`} at={rests} thumb label="At the thumb" boxes={[thumb]} />
				)}
				<ViewBall
					controller={controller}
					speed={state.speed}
					render={state.render}
					finger={finger}
					bare={room === "table"}
					side={room === "desk" ? hand : "right"}
					tools={view}
					card={[...(touch ? [SEARCH] : room === "desk" ? [] : finders), ...parts.card, ...more]}
				>
					{near.map((blocks, i) => (
						<div
							key={i}
							className="vp-box vp-near"
							role="toolbar"
							aria-label={i === 0 ? "What is in hand" : "The tool in hand"}
							data-surface="0"
						>
							<Standing blocks={blocks} glyphs />
						</div>
					))}
				</ViewBall>
				<Dock state={state} moment={moment} fits>
					{shelf.length > 0 && <Shelf blocks={shelf} finger={finger} />}
				</Dock>
			</div>
			{menus}
			<HandTools
				mode={parts.mode}
				given={parts.ring}
				rings={ring}
				go={goFrom(controller)}
				needed={room === "table"}
				sizes={parts.sizes}
				there={sketchedTools(controller)}
			/>
		</>
	);
}
