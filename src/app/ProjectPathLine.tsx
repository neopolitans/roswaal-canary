/**
 * A project opened, or made, by its folder's path: typed or pasted into a
 * line under the projects panel's head, which Open › Type a Path… brings.
 *
 * The path is looked at before it is opened, so that one button says the right
 * thing: Open for a project, Initialise for a folder that is not one yet,
 * Create for an empty folder or one not there, and a typo is said as one.
 */

import { useEffect, useRef, useState } from "react";

import { errorMessage } from "../core/errorMessage.js";
import { projectCounts } from "../core/projectKind.js";
import type { Target } from "../core/schema.js";
import { api, type NewProjectChoice, type ProjectLook } from "./api.js";
import { cx } from "./cx.js";
import { chooseFolder } from "./folderDialog.js";
import { useHostCan } from "./host.js";
import { Icon } from "./icons.jsx";

/** Written as a code unit so the escape survives the JSX attribute. */
const SEP = String.fromCharCode(92);

export interface PathVerdict {
	can: boolean;
	label: "Open" | "Create" | "Initialise";
	/** The class its colour goes by. */
	tone?: "start-verdict-ok" | "start-verdict-new" | "start-verdict-bad";
	note?: string;
}

/** What can be done with what is at a path: `look` is null until the host has said. */
export function pathVerdict(look: ProjectLook | null): PathVerdict {
	if (look === null) return { can: false, label: "Open" };
	if (!look.exists)
		return {
			can: true,
			label: "Create",
			tone: "start-verdict-new",
			note: "Nothing is there yet. Create makes a new project in a folder of that name.",
		};
	if (!look.directory)
		return {
			can: false,
			label: "Open",
			tone: "start-verdict-bad",
			note: "That is a file, not a folder.",
		};
	if (look.initialised) {
		const what = [
			"A Roswaal project",
			look.target && (look.target === "lune" ? "Lune" : "Roblox"),
			...projectCounts(look),
		];
		return {
			can: true,
			label: "Open",
			tone: "start-verdict-ok",
			note: what.filter(Boolean).join(" · "),
		};
	}
	if (look.empty)
		return {
			can: true,
			label: "Create",
			tone: "start-verdict-new",
			note: "An empty folder. Create makes a new project in it.",
		};
	return {
		can: true,
		label: "Initialise",
		tone: "start-verdict-new",
		note: "Not a Roswaal project yet. Initialising writes a roswaal.json and nothing else.",
	};
}

export function ProjectPathLine(props: {
	/** `true` initialises the folder; a choice makes a new project in it. */
	onOpen: (root: string, how: boolean | NewProjectChoice) => void;
	/** What the editor is doing, such as opening it. */
	busy: string | null;
	onClose: () => void;
}) {
	const { busy } = props;
	const [root, setRoot] = useState("");
	const [look, setLook] = useState<ProjectLook | null>(null);
	// What Create makes, chosen while it is offered.
	const [target, setTarget] = useState<Target>("roblox");
	const [place, setPlace] = useState(true);
	const [browsing, setBrowsing] = useState(false);
	// A machine with no folder dialog says so the first time it is asked for.
	const [noDialog, setNoDialog] = useState<string | null>(null);
	const canBrowse = useHostCan("browse");
	const field = useRef<HTMLInputElement>(null);

	// After the menu it was picked from has closed, and given focus back.
	useEffect(() => {
		const id = window.setTimeout(() => field.current?.focus());
		return () => window.clearTimeout(id);
	}, []);

	// Asked as you type, about what you have typed: the host reads one folder's entry.
	const typed = root.trim();
	useEffect(() => {
		setLook(null);
		if (typed === "") return;
		let live = true;
		const id = window.setTimeout(() => {
			void api.inspectProject(typed).then(
				(found) => live && setLook(found),
				() => {
					// Unanswered, it is not offered to open.
				},
			);
		}, 250);
		return () => {
			live = false;
			window.clearTimeout(id);
		};
	}, [typed]);

	const verdict = pathVerdict(typed === "" ? null : look);
	const go = () => {
		if (!verdict.can || busy !== null) return;
		if (verdict.label === "Create")
			props.onOpen(typed, { target, place: target === "roblox" && place });
		else props.onOpen(typed, verdict.label === "Initialise");
	};
	// It fills the field: choosing a folder and opening it are two decisions,
	// and what is there is said between them.
	const browse = async () => {
		setBrowsing(true);
		try {
			const { path } = await chooseFolder(typed || undefined);
			if (path) setRoot(path);
		} catch (err) {
			setNoDialog(errorMessage(err));
		} finally {
			setBrowsing(false);
		}
	};

	return (
		<div className="intro-path">
			<div className="start-row">
				<span className="start-field">
					<Icon name="folder" size={16} />
					<input
						ref={field}
						aria-label="The project's folder"
						aria-describedby="intro-path-said"
						placeholder={`C:${SEP}path${SEP}to${SEP}project`}
						value={root}
						autoComplete="off"
						spellCheck={false}
						onChange={(e) => setRoot(e.target.value)}
						onKeyDown={(e) => e.key === "Enter" && go()}
					/>
				</span>
				{canBrowse && noDialog === null && (
					<button
						type="button"
						className="tb with-icon"
						disabled={browsing || busy !== null}
						title="Choose a folder with your computer's own dialog"
						onClick={() => void browse()}
					>
						<Icon name="folderOpen" size={15} />
						{browsing ? "Choosing…" : "Browse…"}
					</button>
				)}
				<button
					type="button"
					className="tb primary"
					disabled={!verdict.can || busy !== null}
					onClick={go}
				>
					{verdict.label}
				</button>
				<button
					type="button"
					className="tb icon-only intro-path-close"
					title="Close"
					aria-label="Close"
					onClick={props.onClose}
				>
					<Icon name="close" size={15} />
				</button>
			</div>
			<p id="intro-path-said" role="status" className={cx("start-verdict", verdict.tone)}>
				<span className="start-dot" aria-hidden="true" />
				{busy ?? verdict.note ?? noDialog ?? "Type or paste a folder's path."}
			</p>
			{verdict.label === "Create" && (
				<div className="start-new">
					<span className="segmented" role="group" aria-label="The new project is for">
						{(["roblox", "lune"] as const).map((one) => (
							<button
								key={one}
								type="button"
								className={cx(target === one && "on")}
								aria-pressed={target === one}
								onClick={() => setTarget(one)}
							>
								{one === "roblox" ? "Roblox" : "Lune"}
							</button>
						))}
					</span>
					<label className={cx("start-new-place", target !== "roblox" && "off")}>
						<input
							type="checkbox"
							checked={target === "roblox" && place}
							disabled={target !== "roblox"}
							onChange={(e) => setPlace(e.target.checked)}
						/>
						Include a place, with a baseplate and a spawn
					</label>
				</div>
			)}
		</div>
	);
}
