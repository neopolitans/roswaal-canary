/**
 * The last thing between a thrown error and a black rectangle.
 *
 * React unmounts the whole tree when a render throws and nothing catches it, so
 * the editor becomes an empty `<div id="root">`. That is the worst possible
 * report: no message, no stack, nothing to search for, and no way to tell a
 * crash apart from a page that failed to load or a daemon that died.
 *
 * It happened for real. The Luau syntax highlighter threw on any file with a
 * `--[[ ]]` comment in it, and the symptom — reported, reasonably, as "opening
 * a script created a blank page" — said nothing about highlighting. This turns
 * that into a screen naming the error, which is one paste rather than an
 * afternoon.
 *
 * ## Why a class
 *
 * `componentDidCatch` has no hook equivalent; React has never shipped one. This
 * is the one place in the codebase that is a class component, and it is because
 * there is no alternative rather than by preference.
 *
 * ## What it does not do
 *
 * **It does not retry.** An error boundary that re-renders the tree that just
 * threw usually throws again, and a screen that flickers between broken and
 * broken is worse than one that stops. Reload is the honest offer: the daemon
 * holds the project and every graph is on disk, so nothing is lost by it.
 */

import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from "react";

import { lastSeen } from "./lastSeen.js";
import { OH_DEAR, OH_DEAR_BOX } from "./ohDear.js";
import { isStaleBuild, STALE_BUILD_MESSAGE } from "./staleBuild.js";

export interface ErrorBoundaryProps {
	children: ReactNode;
	/** Named in the message, so it is clear how much stopped working. */
	what: string;
	/** All of the page is in it: the message then lies over the page as it was. */
	whole?: boolean;
}

interface State {
	error: Error | null;
	componentStack: string | null;
	/** The page as it was, to stand behind the message. */
	behind: Element | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
	override state: State = { error: null, componentStack: null, behind: null };

	static getDerivedStateFromError(error: Error): Partial<State> {
		// Now, as the page it threw in is still up.
		return { error, behind: lastSeen() };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		// Still logged. The console stack points at the real frame, which the
		// component stack below does not.
		console.error("Roswaal crashed:", error, info.componentStack);
		this.setState({ componentStack: info.componentStack ?? null });
	}

	override render(): ReactNode {
		const { error, componentStack, behind } = this.state;
		if (!error) return this.props.children;

		// Not a crash: the page is older than the site. Say so, and offer the reload.
		if (isStaleBuild(error)) {
			return (
				<div className="crash">
					<h1>Roswaal was updated</h1>
					<p>{STALE_BUILD_MESSAGE}</p>
					<div className="crash-actions">
						<button className="tb primary" onClick={() => window.location.reload()}>
							Reload
						</button>
					</div>
				</div>
			);
		}

		const report = [
			`${error.name}: ${error.message}`,
			"",
			error.stack ?? "(no stack)",
			componentStack ? `\nComponent stack:${componentStack}` : "",
		].join("\n");

		const message = (
			<>
				<h1 id={this.props.whole ? "crash-what" : undefined}>{this.props.what} stopped</h1>
				<p>
					{this.props.whole
						? "Your project is still there. Reload to go on where you were; your very last change may be missing."
						: "The rest goes on. Reload to have this back."}
				</p>
				<details className="crash-more">
					<summary>What happened</summary>
					<pre className="crash-detail">{report}</pre>
				</details>
				<div className="crash-actions">
					<button
						type="button"
						autoFocus={this.props.whole}
						className="tb primary"
						onClick={() => window.location.reload()}
					>
						Reload
					</button>
					<button
						type="button"
						className="tb"
						onClick={() => void navigator.clipboard?.writeText(report)}
					>
						Copy the Error
					</button>
				</div>
			</>
		);
		if (!this.props.whole) return <div className="crash">{message}</div>;
		return (
			<div className="crash-over">
				<div
					className="crash-behind"
					aria-hidden="true"
					inert
					ref={(at) => {
						if (at && behind && behind.parentNode !== at) at.replaceChildren(behind);
					}}
				/>
				<div className="crash crash-card" role="alertdialog" aria-labelledby="crash-what">
					<svg className="crash-hand" viewBox={OH_DEAR_BOX} aria-hidden="true">
						{OH_DEAR.map(([d, wide], i) => (
							<path
								key={d}
								d={d}
								strokeWidth={wide}
								pathLength={1}
								style={{ "--nth": i } as CSSProperties}
							/>
						))}
					</svg>
					{message}
				</div>
			</div>
		);
	}
}
