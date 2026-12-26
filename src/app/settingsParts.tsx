/**
 * What a Settings page is built from: groups, rows and switches, and the
 * search they answer to.
 *
 * Its own module so an extension's pages are built from the same parts as the
 * editor's, and read the same while searching.
 */

import { createContext, type ReactNode, useContext, useId, useState } from "react";

import { Icon } from "./icons.jsx";
import { useKeyboardHere, wordsHere } from "./keyboardHere.js";
import type { IdsOf, ListedPage } from "./settingsList.js";

/**
 * What the search box holds, and whether the page being drawn matched it by
 * name -- in which case all of it shows, rows and all.
 */
export const Search = createContext<{ query: string; page: boolean }>({ query: "", page: false });

/** Whether every word typed is somewhere in the text, ignoring case. */
export function matches(query: string, ...texts: string[]): boolean {
	const text = texts.join(" ").toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => text.includes(word));
}

/** Rows that belong together, under a small heading, in one box. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="settings-group">
			<h3>{title}</h3>
			<div className="settings-box">{children}</div>
		</div>
	);
}

/**
 * The "i" beside a name that opens what it does in full. A tap, never a
 * hover, so it works on a touch screen; its target is 44 points there.
 */
export function InfoButton({
	label,
	open,
	controls,
	onToggle,
}: {
	/** What it is about: read out as "More about {label}". */
	label: string;
	open: boolean;
	/** The id of what it opens. */
	controls: string;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			className="info-button"
			aria-label={`More about ${label}`}
			aria-expanded={open}
			aria-controls={controls}
			onClick={onToggle}
		>
			<span aria-hidden="true">i</span>
		</button>
	);
}

/**
 * One setting: its name and what it is, its control at the right, and with
 * `detail`, an "i" that opens the rest. While searching, shown only when it
 * matches. `changed` marks one not at its default, with `onReset` to put it
 * back.
 */
export function Row({
	label,
	help: helpWritten,
	detail: detailWritten,
	children,
	changed,
	onReset,
	resetTitle,
	setting,
	words = [],
}: {
	label: string;
	help: string;
	/** Its name for a link straight to it: `SettingsPanel`'s `mark`. */
	setting?: string;
	/** What else it may be looked for by. */
	words?: readonly string[];
	detail?: string;
	children?: ReactNode;
	changed?: boolean;
	onReset?: () => void;
	resetTitle?: string;
}) {
	const { query, page } = useContext(Search);
	const [open, setOpen] = useState(false);
	const detailId = useId();
	// Drawn again when a keyboard is found.
	useKeyboardHere();
	const help = wordsHere(helpWritten);
	const detail = detailWritten && wordsHere(detailWritten);
	if (query && !page && !matches(query, label, help, detail ?? "", ...words)) return null;
	return (
		<div className={changed ? "setting is-changed" : "setting"} data-setting={setting}>
			<div className="setting-label">
				<span className="setting-name">
					<strong>{label}</strong>
					{detail && (
						<InfoButton
							label={label}
							open={open}
							controls={detailId}
							onToggle={() => setOpen((was) => !was)}
						/>
					)}
				</span>
				<span>{help}</span>
				{detail && open && (
					<span className="setting-detail" id={detailId}>
						{detail}
					</span>
				)}
			</div>
			{(children || (changed && onReset)) && (
				<div className="setting-control">
					{changed && onReset && (
						<button
							type="button"
							className="tb icon-only settings-reset"
							title={resetTitle ?? "Reset"}
							aria-label={resetTitle ?? "Reset"}
							onClick={onReset}
						>
							<Icon name="undo" size={14} />
						</button>
					)}
					{children}
				</div>
			)}
		</div>
	);
}

/** A switch with what it does now beside it. */
export function Toggle({
	on,
	label,
	onChange,
	disabled,
}: {
	on: boolean;
	label: string;
	onChange: (on: boolean) => void;
	disabled?: boolean;
}) {
	return (
		<label className={disabled ? "settings-toggle is-disabled" : "settings-toggle"}>
			<input
				type="checkbox"
				checked={on}
				disabled={disabled}
				onChange={(e) => onChange(e.target.checked)}
			/>
			<span>{label}</span>
		</label>
	);
}

// -- a page drawn from the list -----------------------------------------------------

/** What a listed setting is set with, and what its line says now where that goes by it. */
export interface Control {
	control: ReactNode;
	help?: string;
}

/** A page's groups as `settingsList.ts` has them, each setting with its control: none can be left out. */
export function ListedGroups<P extends ListedPage>({
	page,
	controls,
}: {
	page: P;
	controls: Readonly<Record<IdsOf<P>, Control>>;
}) {
	const by: Readonly<Record<string, Control>> = controls;
	return page.groups.map((group) => (
		<Group key={group.title} title={group.title}>
			{Object.entries(group.settings).map(([id, { title, help, detail, words }]) => (
				<Row
					key={id}
					setting={id}
					label={title}
					help={by[id]?.help ?? help}
					detail={detail}
					words={words}
				>
					{by[id]?.control}
				</Row>
			))}
		</Group>
	));
}

/** One of a few, side by side; the line says what the one chosen does. */
export function choice<T extends string>(
	ways: readonly ({ label: string; what: string } & ({ value: T } | { style: T }))[],
	now: T,
	set: (to: T) => void,
): Control {
	const idOf = (way: { value: T } | { style: T }) => ("value" in way ? way.value : way.style);
	return {
		help: ways.find((way) => idOf(way) === now)?.what ?? "",
		control: (
			<div className="segmented">
				{ways.map((way) => (
					<button
						key={idOf(way)}
						className={now === idOf(way) ? "on" : ""}
						title={way.what}
						onClick={() => set(idOf(way))}
					>
						{way.label}
					</button>
				))}
			</div>
		),
	};
}

/** One of two, side by side: `first` is whether it is the first. */
export function either(
	labels: readonly [string, string],
	first: boolean,
	set: (first: boolean) => void,
): Control {
	return {
		control: (
			<div className="segmented">
				<button className={first ? "on" : ""} onClick={() => set(true)}>
					{labels[0]}
				</button>
				<button className={!first ? "on" : ""} onClick={() => set(false)}>
					{labels[1]}
				</button>
			</div>
		),
	};
}

/** What a switch says when on, and when off. */
export const SHOWN = ["Shown", "Hidden"] as const;

export const onOff = (
	on: boolean,
	set: (on: boolean) => void,
	[yes, no]: readonly [string, string] = ["On", "Off"],
): Control => ({ control: <Toggle on={on} onChange={set} label={on ? yes : no} /> });
