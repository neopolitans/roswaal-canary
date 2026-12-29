/**
 * The mark's menu, in the 1.2.0 layout: projects, the other windows, Settings.
 *
 * The mark opened the projects gallery and the mode strip stood beside it,
 * taking room from the tabs for a switch made a few times a day. Here the two
 * are one menu, the same in the editor, Node Design, the docs, the gallery and
 * the start page. The strip and `WindowMark` are the other layout's.
 *
 * A pop-up under the mark where there is room; on a small touch screen a
 * sheet, from the bottom held upright and from the side held sideways.
 */

import { type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { VERSION } from "../cli/version.js";
import { keyFor } from "./actions/keys.js";
import { APP } from "./actions/more.js";
import { offered } from "./actions/offers.js";
import { setFinding } from "./actions/open.js";
import { Icon } from "./icons.jsx";
import { TOUCH_SCREEN } from "./insertObject.js";
import { Menu } from "./Menu.jsx";
import { isPlainClick, MODE_GLYPH } from "./ModeStrip.jsx";
import type { MenuSection } from "./menuModel.js";
import { useMedia } from "./Popout.jsx";
import { MODES, switchMode } from "./pageHost.jsx";
import { type Page, pageHref } from "./pages.js";
import { MarkedLogo, markTooltip } from "./previewBuild.jsx";
import { NEEDS_INSTALLED, setShareAbout, sharesElsewhere } from "./share/elsewhere.js";
import { showsAlways, toggleShowKeys } from "./showkeys/toggle.js";
import { setStartCard } from "./startCard/whenShown.js";

/** What each window is called in the menu. */
export const WINDOW_NAME: Record<Page, string> = {
	editor: "Editor",
	designer: "Node Design",
	docs: "Docs",
};

export interface MarkMenuActions {
	/** Opens the projects gallery. Absent where it is what is on screen. */
	onProjects?: () => void;
	onNewProject: () => void;
	onSettings: () => void;
	/** There is work here, and so something for the search for an action to find. */
	finds?: boolean;
	/** Show Keys, on or off. Absent where there is no work to show them over, or no keys. */
	keys?: { shown: boolean; toggle: () => void };
	/** A window that looks at the same place from a camera of its own. Absent where nobody offers one: with no place open. */
	onSecondView?: () => void;
	/** Lets other devices look; undefined where nobody serves them. */
	onShareView?: () => void;
	/** It says that Share View needs Roswaal installed: the website's. */
	shareNeeds?: boolean;
	/** Before a window is gone to, the one in front included: the gallery closes. */
	onLeave?: (to: Page) => void;
}

/** What the menu holds, in whichever window. */
export function markSections(current: Page, actions: MarkMenuActions): MenuSection[] {
	return [
		{
			entries: [
				{
					label: "Projects…",
					icon: "folderOpen",
					disabled: actions.onProjects === undefined,
					title: actions.onProjects ? undefined : "Already open",
					run: actions.onProjects,
				},
				{ label: "New Project…", icon: "plus", run: actions.onNewProject },
			],
		},
		{
			label: "Windows",
			// Links, as the strip's were: Ctrl-click still opens a tab.
			entries: [
				...MODES.map((page) => ({
					label: WINDOW_NAME[page],
					icon: MODE_GLYPH[page],
					current: page === current,
					hint:
						page === current ? <Icon name="check" size={16} className="menu-tick" /> : undefined,
					link: { href: pageHref(page) },
					run: (e: MouseEvent) => {
						if (!isPlainClick(e)) return;
						e.preventDefault();
						actions.onLeave?.(page);
						void switchMode(page);
					},
				})),
				...(actions.onSecondView
					? [
							{
								label: APP.secondView.name,
								icon: APP.secondView.icon,
								title: "The same place from another camera, in a window for another screen",
								run: actions.onSecondView,
							},
						]
					: []),
				...(actions.onShareView
					? [
							{
								label: APP.shareView.name,
								icon: APP.shareView.icon,
								title: actions.shareNeeds
									? "What it is, and how to get it"
									: "Let a tablet or phone in your network look, or draw, by a code",
								hint: actions.shareNeeds ? NEEDS_INSTALLED : undefined,
								run: actions.onShareView,
							},
						]
					: []),
			],
		},
		{
			entries: [
				...(actions.keys
					? [
							{
								label: "Show Keys",
								icon: "keyboard" as const,
								title: "What you can press now, over the work (?)",
								checked: actions.keys.shown,
								hint: actions.keys.shown ? (
									<Icon name="check" size={16} className="menu-tick" />
								) : undefined,
								run: actions.keys.toggle,
							},
						]
					: []),
				...(actions.finds
					? [
							{
								label: APP.find.name,
								icon: APP.find.icon,
								hint: keyFor(APP.find),
								run: () => setFinding(true),
							},
						]
					: []),
				...(current === "editor"
					? [
							{
								label: "Getting Started",
								icon: "star" as const,
								title: "How Roswaal looks and feels, and ways to begin",
								run: () => setStartCard(true),
							},
						]
					: []),
				{ label: "Settings", icon: "settings", run: actions.onSettings },
			],
		},
	];
}

/** An upright phone, and a touch screen narrower than a full-size iPad's: a sheet from the bottom. */
export const BOTTOM_SHEET =
	"(orientation: portrait) and (max-width: 699px), " +
	"(orientation: portrait) and (max-width: 767px) and (pointer: coarse)";

/**
 * A phone on its side, too short for the list: a sheet from the side. The 3D
 * view has its rails there (SideRails.tsx), whichever side of `usePhone`'s 700
 * pixels it is.
 */
export const SIDE_SHEET = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";

interface MarkMenuProps extends MarkMenuActions {
	window: Page;
	/** Words after the mark: the gallery's and the start page's name and version. */
	children?: ReactNode;
	height?: number;
}

/** The mark as a button, and its menu. */
export function MarkMenu({ window: current, children, height = 17, ...actions }: MarkMenuProps) {
	const button = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState<{ byKey: boolean } | null>(null);
	const bottom = useMedia(BOTTOM_SHEET);
	const side = useMedia(SIDE_SHEET);
	const touch = useMedia(TOUCH_SCREEN);
	const hasKeys = !touch && current !== "docs" && actions.onProjects !== undefined;

	// Ahead of the menu's own listener, which is added after this one and
	// closes it: Escape is the menu's alone, or the gallery behind it would
	// close too. And Space chooses a link, which a browser leaves to Enter.
	useLayoutEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") e.stopPropagation();
			const at = document.activeElement;
			if (e.key === " " && at instanceof HTMLAnchorElement && at.matches(".menu-item")) {
				e.preventDefault();
				at.click();
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [open]);

	const title = `Roswaal ${VERSION}, ${WINDOW_NAME[current]}`;
	return (
		<>
			<button
				ref={button}
				type="button"
				className="logo window-mark mark-button"
				title={`${title}. ${markTooltip() || "Projects, windows and Settings."}`}
				aria-label={title}
				aria-haspopup="menu"
				aria-expanded={open !== null}
				onClick={(e) => {
					// Safari leaves a clicked button unfocused, and the menu gives
					// focus back to whatever had it.
					e.currentTarget.focus({ preventScroll: true });
					const byKey = e.detail === 0;
					setOpen((was) => (was ? null : { byKey }));
				}}
			>
				<MarkedLogo height={height} />
				{children}
				{/* A phone's name for the window, as `WindowMark` has it. */}
				{!children && (
					<span className="window-glyph" aria-hidden>
						<Icon name={MODE_GLYPH[current]} size={16} />
					</span>
				)}
				<Icon name="chevron" size={14} className="mark-chevron" />
			</button>
			{open && button.current && (
				<Menu
					at={{ element: button.current }}
					label="Roswaal"
					className="mark-menu"
					sheet={bottom ? "bottom" : side ? "side" : undefined}
					focusFirst={open.byKey}
					sections={markSections(current, {
						...actions,
						onSecondView: offered().get(APP.secondView.id)?.run as (() => void) | undefined,
						onShareView: sharesElsewhere()
							? () => setShareAbout(true)
							: (offered().get(APP.shareView.id)?.run as (() => void) | undefined),
						shareNeeds: sharesElsewhere(),
						finds: actions.onProjects !== undefined && offered().size > 0,
						...(hasKeys ? { keys: { shown: showsAlways(), toggle: toggleShowKeys } } : {}),
					})}
					head={
						<div className="mark-menu-head">
							<MarkedLogo height={20} />
							<span className="mark-menu-name">Roswaal</span>
							<span className="mark-menu-version">{VERSION}</span>
						</div>
					}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	);
}
