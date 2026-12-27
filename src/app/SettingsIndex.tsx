/**
 * Every setting there is, A to Z, with those changed lately over them: what
 * the search has before anything is typed. With a pen or a finger a setting is
 * its letter and its name away, and no keyboard is wanted.
 */

import { useMemo, useRef } from "react";
import { changedLately } from "./settingsChanged.js";
import type { ListedSetting } from "./settingsList.js";

/** The most of those changed lately shown. */
const LATELY = 3;

export function SettingsIndex({
	settings,
	onPick,
}: {
	settings: readonly ListedSetting[];
	onPick: (id: string) => void;
}) {
	const page = useRef<HTMLDivElement>(null);
	const lately = useMemo(
		() =>
			changedLately()
				.flatMap((id) => settings.find((one) => one.id === id) ?? [])
				.slice(0, LATELY),
		[settings],
	);
	const letters = useMemo(() => {
		const by = new Map<string, ListedSetting[]>();
		for (const one of [...settings].sort((a, b) => a.title.localeCompare(b.title))) {
			const letter = one.title[0].toUpperCase();
			by.set(letter, [...(by.get(letter) ?? []), one]);
		}
		return [...by];
	}, [settings]);
	return (
		<div ref={page} className="settings-current settings-index row-sized">
			<section className="settings-section">
				<header className="settings-page-head">
					<h2>Find a Setting</h2>
				</header>
				{lately.length > 0 && (
					<div className="settings-group">
						<h3>Changed Lately</h3>
						<div className="settings-box settings-lately">
							{lately.map(({ id, title, asked, at }) => (
								<button key={id} type="button" onClick={() => onPick(id)}>
									<b>{asked ?? title}</b>
									<span>{at}</span>
								</button>
							))}
						</div>
					</div>
				)}
				<div className="settings-group">
					<h3>Every Setting</h3>
					<div className="settings-letters">
						{letters.map(([letter]) => (
							<button
								key={letter}
								type="button"
								aria-label={`Settings by ${letter}`}
								onClick={() =>
									page.current
										?.querySelector(`[data-letter="${letter}"]`)
										?.scrollIntoView({ block: "start" })
								}
							>
								{letter}
							</button>
						))}
					</div>
					<div className="settings-names">
						{letters.map(([letter, all]) => (
							<div key={letter}>
								<h4 data-letter={letter}>{letter}</h4>
								{all.map(({ id, title, asked, at, ...one }) => (
									<button key={id} type="button" title={at} onClick={() => onPick(id)}>
										{title}
										{/* One whose name needs the heading it is under. */}
										{asked && <small> {ofWhat({ title, at, ...one })}</small>}
									</button>
								))}
							</div>
						))}
					</div>
				</div>
			</section>
		</div>
	);
}

/** Headings that say little away from their page. */
const VAGUE = new Set(["Run", "Results", "View", "Files", "Hands", "How It Is Written"]);
/** What says which it is, after a name that needs its heading: that, or its page where that says more or is shorter. */
function ofWhat({ title, at, under }: Pick<ListedSetting, "title" | "at" | "under">): string {
	const page = at.split(" › ").at(-1) ?? at;
	return under === title || VAGUE.has(under) || page.length < under.length ? page : under;
}
