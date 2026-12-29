/**
 * The first page of an installed Roswaal, with no project open: the projects
 * panel, as every window has it, with nothing behind it to go back to. Where
 * the daemon did not answer, or this tab lacks its key, it says so instead:
 * a list of projects would answer a question nobody asked.
 */

import type { ReactNode } from "react";
import { VERSION } from "../cli/version.js";
import { FEEDBACK_REPOSITORY } from "../core/docs/links.js";
import { KEY_MISSING, useHostFailure } from "./host.js";
import { IntroPanel, type IntroPanelProps } from "./IntroPanel.jsx";
import { Icon } from "./icons.jsx";
import { guardLeave, IS_STATIC_HOST, pageHref, pageTarget } from "./pages.js";
import { MarkedLogo } from "./previewBuild.jsx";
import { showToast, Toasts } from "./Toast.jsx";

export function ProjectPicker(props: Omit<IntroPanelProps, "surface" | "start" | "onClose">) {
	const failure = useHostFailure();
	return (
		<>
			{failure === null ? (
				// Nothing is behind it, so there is nothing to close it to.
				<IntroPanel {...props} surface="editor" start onClose={() => {}} />
			) : failure === KEY_MISSING ? (
				<Stopped title="This tab needs the daemon's key">
					<p>
						Open the editor from the address <code>roswaal serve</code> printed. The key is in it,
						and it is new each time the daemon starts.
					</p>
				</Stopped>
			) : (
				<Unanswered failure={failure} />
			)}
			<Toasts />
		</>
	);
}

/** The panel's own frame round what is wrong, with the documentation in reach. */
function Stopped({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="intro-backdrop">
			<div className="intro-panel">
				<header className="intro-head">
					<span className="intro-brand">
						<span className="logo">
							<MarkedLogo height={22} title="Roswaal" />
							<span className="intro-name">Roswaal</span>
						</span>
						<span className="version">{VERSION}</span>
					</span>
					<span className="intro-gap" />
					<a
						className="tb icon-only as-button"
						href={pageHref("docs")}
						target={pageTarget("docs")}
						onClick={guardLeave}
						title="Docs"
						aria-label="Docs"
					>
						<Icon name="document" size={16} />
					</a>
				</header>
				<main className="intro-body">
					<div className="start-card start-down">
						<h1>{title}</h1>
						{children}
					</div>
				</main>
			</div>
		</div>
	);
}

function Unanswered({ failure }: { failure: string }) {
	const copy = async () => {
		try {
			await navigator.clipboard.writeText("roswaal serve");
			showToast({ title: "Copied", detail: "roswaal serve", icon: "copy" });
		} catch {
			// No clipboard here; the command is on screen to copy by hand.
		}
	};
	return (
		<Stopped
			title={
				IS_STATIC_HOST
					? "Roswaal could not start in this tab"
					: "The Roswaal daemon is not answering"
			}
		>
			<p>
				{IS_STATIC_HOST
					? "Nothing here can open a project until it does."
					: "The editor needs it to read and write your project. Start it in the project's folder, then reload."}
			</p>
			{!IS_STATIC_HOST && (
				<div className="start-command">
					<code>roswaal serve</code>
					<button type="button" className="tb" onClick={() => void copy()}>
						Copy
					</button>
				</div>
			)}
			<p className="start-note">{failure}</p>
			<div className="start-row">
				<button type="button" className="tb primary" onClick={() => window.location.reload()}>
					Reload
				</button>
				{IS_STATIC_HOST && (
					<a
						className="tb as-button"
						href={`${FEEDBACK_REPOSITORY}/issues/new`}
						target="_blank"
						rel="noreferrer"
					>
						Report this
					</a>
				)}
			</div>
		</Stopped>
	);
}
