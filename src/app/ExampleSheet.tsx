/**
 * An example on its own sheet: its pictures, what it is, and what opening it
 * does. The projects panel shows one for each.
 */

import { useState } from "react";

import type { DemoProject } from "../core/demoProjects.js";
import { KIND_LABEL } from "../core/projectKind.js";
import { LEGENDARY } from "../core/projectTags.js";
import { cx } from "./cx.js";
import { EXAMPLE_PICTURES } from "./examplePictures.js";
import { DemandingChip, DetailChip, ProjectTags } from "./ProjectTile.jsx";
import { IS_STATIC_HOST } from "./pages.js";

/** Any screen that takes a finger, a tablet with a keyboard and a mouse included. */
const TAKES_TOUCH = "(any-pointer: coarse)";

/**
 * Whether opening `demo` is asked about once more: one that asks for strong
 * hardware, on a phone or a tablet. It says nothing of how strong the device
 * is, which a page cannot know.
 */
export function asksAgain(
	demo: Pick<DemoProject, "demanding">,
	matches: (query: string) => boolean,
): boolean {
	return demo.demanding !== undefined && matches(TAKES_TOUCH);
}

const matchesHere = (query: string): boolean =>
	typeof matchMedia === "function" && matchMedia(query).matches;

interface ExampleSheetProps {
	demo: DemoProject;
	busy: boolean;
	trouble: string | null;
	onOpen: () => void;
	onClose: () => void;
}

export function ExampleSheet(props: ExampleSheetProps) {
	const { demo, busy } = props;
	const pictures = EXAMPLE_PICTURES[demo.dir] ?? [];
	const [shown, setShown] = useState(pictures[0]);
	const [asking, setAsking] = useState(false);
	const size = IS_STATIC_HOST && demo.size ? ` ${demo.size} to download.` : "";
	const open = () => {
		if (asksAgain(demo, matchesHere)) setAsking(true);
		else props.onOpen();
	};
	return (
		<div
			className="example-scrim"
			onPointerDown={(e) => {
				if (e.target === e.currentTarget && !busy) props.onClose();
			}}
		>
			{asking ? (
				<DemandingQuestion
					demo={demo}
					onOpen={() => {
						setAsking(false);
						props.onOpen();
					}}
					onClose={props.onClose}
				/>
			) : (
				<div className="example-sheet" role="dialog" aria-label={demo.name}>
					{shown && (
						<div className="example-picture" style={{ backgroundImage: `url("${shown}")` }} />
					)}
					{pictures.length > 1 && (
						<div className="example-pictures">
							{pictures.map((picture, i) => (
								<button
									key={picture}
									type="button"
									className={cx(picture === shown && "on")}
									aria-label={`Picture ${i + 1}`}
									aria-pressed={picture === shown}
									style={{ backgroundImage: `url("${picture}")` }}
									onClick={() => setShown(picture)}
								/>
							))}
						</div>
					)}
					<div className="example-text">
						<h3>{demo.name}</h3>
						{demo.detail !== undefined && <DetailChip detail={demo.detail} />}
						<p>
							{demo.what}
							{size}
						</p>
						<ProjectTags
							tags={[
								KIND_LABEL[demo.kind],
								// The warning below says the word already.
								...demo.tags.filter((tag) => tag !== LEGENDARY || demo.demanding === undefined),
							]}
						/>
						{demo.credit !== undefined && (
							<p className="example-credit">
								By {demo.credit.by} ·{" "}
								<a href={demo.credit.url} target="_blank" rel="noreferrer noopener">
									{demo.credit.licence}
								</a>
							</p>
						)}
						{demo.demanding !== undefined && (
							<div className="example-demanding">
								<DemandingChip />
								<p>{demo.demanding}</p>
							</div>
						)}
						{IS_STATIC_HOST && (
							<p className="example-replaces">It is added to the projects kept in this browser.</p>
						)}
						{props.trouble !== null && <p className="intro-trouble">{props.trouble}</p>}
						<div className="example-foot">
							<button
								type="button"
								className="tb"
								autoFocus
								disabled={busy}
								onClick={props.onClose}
							>
								Cancel
							</button>
							<button type="button" className="tb primary" disabled={busy} onClick={open}>
								{busy ? "Opening…" : IS_STATIC_HOST ? "Open" : "Open a copy…"}
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

/** The question on a phone or a tablet, before an example that asks for strong hardware opens. */
export function DemandingQuestion(props: {
	demo: Pick<DemoProject, "name">;
	onOpen: () => void;
	onClose: () => void;
}) {
	const { name } = props.demo;
	return (
		<div
			className="example-sheet"
			role="alertdialog"
			aria-label={`Open ${name} on this device?`}
			aria-describedby="demanding-question"
		>
			<div className="example-text">
				<h3>Open {name} on this device?</h3>
				<p id="demanding-question">
					It may be slow, or the page may close and lose what is not saved. It is designed for
					enthusiast workstations.
				</p>
				<div className="example-foot">
					<button type="button" className="tb" autoFocus onClick={props.onClose}>
						Cancel
					</button>
					<button type="button" className="tb primary" onClick={props.onOpen}>
						Open anyway
					</button>
				</div>
			</div>
		</div>
	);
}
