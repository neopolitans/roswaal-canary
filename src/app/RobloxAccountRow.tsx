/**
 * Settings › General › Roblox Account: Sign in with Roblox. Roswaal's own, so
 * whatever fetches from Roblox can use it: today the Place Editor's meshes and
 * images, whose downloads are listed under it.
 *
 * Before Roblox's own page, what is asked for, where it is kept, how to
 * remove it, and a word for anyone under 18 -- the screen the sign-in research
 * asked for. The sign-in itself is the daemon's; this never sees a token.
 */

import { useEffect, useState } from "react";

import { pageHref } from "./pages.js";
import {
	refreshRobloxStatus,
	signOutOfRoblox,
	startRobloxSignIn,
	useRobloxStatus,
} from "./robloxAccount.js";
import { Row } from "./settingsParts.jsx";
import { WORDS } from "./settingWords.js";

/** What it is looked for by, whatever its row says now. */
const FOUND_BY = [WORDS.robloxAccount.title, ...WORDS.robloxAccount.words];

export function RobloxAccountRow() {
	const status = useRobloxStatus();
	const [explaining, setExplaining] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		setError(null);
		try {
			await action();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};
	// Asked again on opening the page: the first ask is made once, as the editor
	// starts, and one that failed then said "not offered" for the whole visit.
	useEffect(() => {
		void refreshRobloxStatus();
	}, []);

	if (!status.available) {
		return (
			<Row
				setting="robloxAccount"
				words={FOUND_BY}
				label="Not offered here"
				help={
					"This copy of Roswaal could not reach Sign in with Roblox. Meshes and images are drawn as stand-ins." +
					(status.reason ? ` What it said: ${status.reason}` : "")
				}
			>
				<button
					type="button"
					className="tb"
					disabled={busy}
					onClick={() => void run(refreshRobloxStatus)}
				>
					Try again
				</button>
			</Row>
		);
	}

	const browser = status.keptIn === "browser";

	return (
		<>
			{status.signedIn ? (
				<Row
					setting="robloxAccount"
					words={FOUND_BY}
					label={`Signed in as Roblox user ${status.userId ?? ""}`}
					help="Signing out ends the sign-in on Roblox and deletes everything downloaded with it."
				>
					<button
						type="button"
						className="tb"
						disabled={busy}
						onClick={() => void run(signOutOfRoblox)}
					>
						Sign out
					</button>
				</Row>
			) : explaining ? (
				<div className="setting roblox-consent">
					<div className="setting-label">
						<strong>Before you continue to Roblox</strong>
						<ul className="dialog-points">
							<li>
								Roblox asks you to let Roswaal download assets, read who made an asset, and know
								your Roblox user ID. Nothing else: not your name, avatar or friends.
							</li>
							{browser ? (
								<li>
									The sign-in stays in this browser's own storage for this site, which only the
									site's pages can read. Roswaal has no server that sees it, and it never goes into
									a project or a log.
								</li>
							) : (
								<li>
									The sign-in stays on this computer, readable only by your account, and encrypted
									on Windows. It never goes into a project, this tab or a log.
								</li>
							)}
							{status.downloads === false ? (
								<li>
									Downloading meshes and images here is still to come: for now, places show
									stand-ins.
								</li>
							) : browser ? (
								<li>
									Meshes and images Roswaal downloads stay in this browser's storage for the site,
									never in your folders, and are never shared.
								</li>
							) : (
								<li>
									Meshes and images Roswaal downloads stay in the project's <code>.roswaal</code>{" "}
									folder, out of Git, and are never shared.
								</li>
							)}
							<li>
								Sign out here at any time. It ends the sign-in on Roblox and deletes what was
								downloaded.
							</li>
							<li>
								<strong>Under 18?</strong> Ask a parent or guardian before you sign in.
							</li>
						</ul>
						<span>
							More in the{" "}
							<a href={pageHref("docs", "privacy")} target="_blank" rel="noopener">
								Privacy Policy
							</a>
							.
						</span>
						<div className="roblox-consent-actions">
							<button type="button" className="tb" onClick={() => setExplaining(false)}>
								Cancel
							</button>
							<button
								type="button"
								className="tb primary"
								disabled={busy}
								onClick={() =>
									void run(async () => {
										await startRobloxSignIn();
										setExplaining(false);
									})
								}
							>
								Continue to Roblox
							</button>
						</div>
					</div>
				</div>
			) : (
				<Row
					setting="robloxAccount"
					words={FOUND_BY}
					label={status.signingIn ? "Waiting for Roblox" : "Not signed in"}
					help={
						status.signingIn
							? "Finish signing in on Roblox's page, in the tab that opened."
							: "Optional. Lets Roswaal fetch what your places use from Roblox: today, the meshes and images the Place Editor draws. Everything else works without it."
					}
				>
					<button type="button" className="tb" onClick={() => setExplaining(true)}>
						{status.signingIn ? "Start again" : "Sign in…"}
					</button>
				</Row>
			)}
			{(error ?? status.failed) && <p className="settings-note">{error ?? status.failed}</p>}
		</>
	);
}
