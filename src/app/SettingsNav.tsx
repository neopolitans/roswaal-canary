/** The list at Settings' left: the search, and the categories, the pages of one of them out. On a phone, its first screen. */

import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import type { PlacedPage } from "./settingsList.js";
import type { Category } from "./settingsSorting.js";

export function SettingsNav({
	categories,
	current,
	near,
	alone,
	query,
	onQuery,
	onFind,
	onBack,
	onClose,
	onShow,
	children,
}: {
	categories: readonly Category[];
	/** The page shown; null while the search has its place. */
	current: PlacedPage | null;
	/** The category that page is in, searching or not. */
	near: string;
	/** The list is a screen of its own, as on a phone: a category opens, rather than unfolding here. */
	alone: boolean;
	query: string;
	onQuery: (text: string) => void;
	/** The box is gone to with nothing in it. */
	onFind: () => void;
	/** To the list from the search, on a phone. */
	onBack: () => void;
	/** Shuts Settings, from the list on a phone. */
	onClose: () => void;
	onShow: (page: string) => void;
	/** Under the list. */
	children?: ReactNode;
}) {
	const [out, setOut] = useState<string | null>(near);
	useEffect(() => setOut(near), [near]);
	const list = useRef<HTMLElement>(null);
	useEffect(() => {
		list.current
			?.querySelector('[aria-current="page"]')
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, []);

	const row = (category: Category) => {
		const { id, title, icon, line, pages } = category;
		const here = current?.category.id === id;
		const several = pages.length > 1;
		const open = several && !alone && out === id;
		return (
			<Fragment key={id}>
				<button
					type="button"
					className={cx("settings-category", here && "at", here && !several && "on")}
					aria-expanded={several && !alone ? open : undefined}
					aria-current={here && !several ? "page" : undefined}
					onClick={() => {
						// The one it is in already is put away, and brought back.
						if (alone) onShow(here ? current.id : pages[0].id);
						else if (here && several) setOut(open ? null : id);
						else {
							setOut(id);
							onShow(pages[0].id);
						}
					}}
				>
					<Icon name={icon} size={16} />
					<span>
						{title}
						<small>{line}</small>
					</span>
					<Icon
						name="chevron"
						size={14}
						rotate={open ? 0 : -90}
						className={cx("settings-more", !several && "alone")}
					/>
				</button>
				{open &&
					pages.map((page) => (
						<button
							key={page.id}
							type="button"
							className={cx("settings-page", current?.id === page.id && "on")}
							aria-current={current?.id === page.id ? "page" : undefined}
							onClick={() => onShow(page.id)}
						>
							{page.title}
						</button>
					))}
			</Fragment>
		);
	};
	const project = categories.find(({ id }) => id === "project");
	const about = categories.find(({ id }) => id === "about");
	return (
		<nav ref={list} className="settings-nav" aria-label="Settings pages">
			<div className="settings-brand">
				<Icon name="settings" size={17} />
				<strong>Settings</strong>
				<button type="button" className="settings-shut" aria-label="Close" onClick={onClose}>
					<Icon name="close" size={18} />
				</button>
			</div>
			<button type="button" className="settings-back" aria-label="All settings" onClick={onBack}>
				<Icon name="back" size={18} />
			</button>
			<label className="settings-search">
				<Icon name="search" size={14} />
				<input
					type="search"
					value={query}
					placeholder="Search settings"
					aria-label="Search settings"
					spellCheck={false}
					onChange={(e) => onQuery(e.target.value)}
					onClick={onFind}
					// Not on focus alone: Tab goes through it on the way to the page.
					onKeyDown={(e) => {
						if (e.key === "ArrowDown" || e.key === "Enter") onFind();
					}}
				/>
			</label>
			<div className="settings-keeper-head">Yours, in this browser</div>
			{categories.filter((one) => one !== project && one !== about).map(row)}
			{project && (
				<>
					<div className="settings-keeper-head settings-shared">
						Shared, in <code>roswaal.json</code>
					</div>
					{row(project)}
				</>
			)}
			{children}
			{about && <div className="settings-foot">{row(about)}</div>}
		</nav>
	);
}
