/**
 * Finding one name among six hundred.
 *
 * A pin with a handful of values is a `select`. A pin with every Instance class
 * the engine has is not: a dropdown you scroll past is a dropdown you give up
 * on, and a plain text field only helps somebody who already knows the name
 * they want. Studio solved the same problem with its Insert Object window —
 * search at the top, everything below it, grouped and in columns — and this is
 * that shape.
 *
 * ## What it is built on
 *
 * **Search first, because that is what is used.** Typing narrows as you go, and
 * the ranking is the same one the node palette uses: a name that starts with
 * what you typed beats one that merely contains it.
 *
 * **Groups are the engine's own.** A class sits under the ancestor directly
 * below `Instance` — every constraint under `Constraint`, every UI element
 * under `GuiBase` — so the grouping is a fact rather than a taxonomy invented
 * here. A list with no grouping to offer (enums, easing styles) is shown as one
 * run of columns, which is the honest answer rather than a made-up heading.
 *
 * **The chain is the detail.** `Part → BasePart → PVInstance → Instance` under
 * the highlighted row answers "what is this", which is the other half of
 * browsing and the half a flat list cannot give you.
 *
 * **The groups down the side.** With every group listed beside the list, the
 * one you want is a press away rather than a scroll past fifty GuiBase
 * classes; the side follows the list as it scrolls. A phone has no room for
 * it, so it is left out there.
 *
 * **It never closes a door.** Whatever is typed can be committed whether or not
 * it is on the list, because every pin this opens for takes a name typed by
 * hand — a class newer than this build has to be reachable.
 */

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { classIconOf, purposeLabel } from "../core/classIcons.js";
import { typedName } from "../core/keywords.js";
import { classGlyph, isScriptClass } from "../core/rbx/browse.js";
import { classChain, classGroup, isInstanceClass } from "../core/roblox.js";
import { withKey } from "./actions/keys.js";
import { ClassIcon, iconFor } from "./ClassIcon.jsx";
import { cx } from "./cx.js";
import { DeprecatedTag } from "./DeprecatedTag.jsx";
import { InlineText } from "./InlineText.jsx";
import { Icon, type IconName } from "./icons.jsx";
import { ifKeyed } from "./keyboardHere.js";
import { acceptsSuggestion } from "./keys.js";
import { LAYER } from "./layers.js";
import { SectionHead } from "./PanelParts.jsx";
import { pinColor } from "./palette.js";
import { readPreferences } from "./preferences.js";

export interface ValuePickerProps {
	/** What is being chosen, for the heading: "class", "enum". */
	what: string;
	options: readonly string[];
	value: string;
	/** Group each value under a heading. Absent shows one ungrouped run. */
	groupOf?: (value: string) => string;
	/**
	 * Headings to put first, in this order.
	 *
	 * Groups are otherwise ordered by size, which is right for the classes —
	 * where the big families are the ones you are most likely to be looking
	 * through — and wrong when a small group is the answer most of the time.
	 * `any`, `number` and `string` are three of eight Luau types and are what a
	 * type field is set to nine times in ten; sorted by size they are at the
	 * bottom of six hundred classes.
	 */
	groupsFirst?: readonly string[];
	/** A line under the highlighted value. Absent shows nothing. */
	detailOf?: (value: string) => string;
	/**
	 * Whether a value is one the engine has deprecated: still listed, struck
	 * through, and after everything in use when searching.
	 */
	deprecatedOf?: (value: string) => boolean;
	/** A dot in a value's colour beside it, where it has one: a type's wire colour. */
	colorOf?: (value: string) => string | undefined;
	/**
	 * What a value is shown and searched as, when that is not the value itself:
	 * a local is picked by its node's id and read as its name.
	 */
	labelOf?: (value: string) => string;
	/**
	 * The end of a value's label to draw on a second, quieter line: a
	 * constructor's parameters, which are what tell its signatures apart when
	 * three of them are `PhysicalProperties.new`. Still searched as part of the
	 * value.
	 */
	subOf?: (value: string) => string | undefined;
	/**
	 * The start of a value's label to draw on that line instead: where an
	 * instance is, whose own name comes last. Cut short, seven parts of one
	 * Model were the same path seven times.
	 */
	leadOf?: (value: string) => string | undefined;
	/**
	 * The values are classes and types: each with an icon has it beside it, and
	 * the classes are grouped as Settings › Appearance › Layout and Size › Sort classes says.
	 */
	classes?: boolean;
	/**
	 * Only what is listed can be picked: Enter on a search that matches nothing
	 * picks nothing. For a list that is the whole answer, such as the services a
	 * place holds.
	 */
	listOnly?: boolean;
	/**
	 * What is drawn beside a value, in place of its class icon or dot. A value
	 * it draws nothing for keeps its own, so a list of classes can hold a few
	 * that are not the engine's.
	 */
	iconOf?: (value: string) => ReactNode;
	/** A class of the picker's own, for a list styled apart: `value-picker-services`. */
	variant?: string;
	onPick: (value: string) => void;
	onClose: () => void;
}

/** The wire colour of a type with none of its own. */
const PLAIN = pinColor("any", "data");

/** Prefix beats substring, and a shorter name beats a longer one. */
function score(name: string, query: string): number {
	const lower = name.toLowerCase();
	if (lower === query) return 1000;
	if (lower.startsWith(query)) return 500 - name.length;
	if (lower.includes(query)) return 200 - name.length;
	return 0;
}

/**
 * The values matching a search, best first; null for no search. A deprecated
 * value comes after every one in use, however well it matches.
 */
export function rankMatches(
	options: readonly string[],
	query: string,
	labelOf?: (value: string) => string,
	deprecatedOf?: (value: string) => boolean,
): string[] | null {
	const needle = query.trim().toLowerCase();
	if (needle === "") return null;
	// `.Name` and `:Connect`, as they are written. What is typed goes first: a
	// list may have names with such marks of their own.
	const name = typedName(needle).name;
	const rank = (label: string) => score(label, needle) || score(label, name);
	return options
		.map((name) => ({
			name,
			rank: rank(labelOf?.(name) ?? name),
			old: deprecatedOf?.(name) === true,
		}))
		.filter((entry) => entry.rank > 0)
		.sort(
			(a, b) => Number(a.old) - Number(b.old) || b.rank - a.rank || a.name.localeCompare(b.name),
		)
		.map((entry) => entry.name);
}

/**
 * What Enter picks: the highlight, or what is typed when nothing matches it.
 * A list-only picker picks nothing then, and "" says so.
 */
export function enterChoice(
	matches: readonly string[] | null,
	active: string,
	query: string,
	listOnly = false,
): string {
	if (matches !== null && matches.length === 0) return listOnly ? "" : query.trim();
	return active || (listOnly ? "" : query.trim());
}

/**
 * What the footer describes: the value under the pointer, else the
 * highlighted one. On opening the highlight is the value already chosen, so
 * moving the pointer off the list brings the chosen one back.
 */
export function describedValue(hover: string | null, active: string): string {
	return hover ?? active;
}

/** A value's label split into its first line and the `subOf` part for its second. */
export function splitLabel(label: string, sub: string | undefined): [string, string | undefined] {
	if (!sub || !label.endsWith(sub) || label.length === sub.length) return [label, undefined];
	return [label.slice(0, -sub.length), sub];
}

/**
 * The `scrollTop` that puts an item in the middle of the list rather than at
 * its edge, from the two boxes as the page lays them out. Never above the top.
 */
export function centredScrollTop(
	scrollTop: number,
	box: { top: number; height: number },
	item: { top: number; height: number },
): number {
	return Math.max(0, scrollTop + item.top - box.top - (box.height - item.height) / 2);
}

/** The inheritance chain, for a class. Anything else has none to show. */
export function classDetail(name: string): string {
	const chain = classChain(name);
	return chain.length > 1 ? chain.join(" › ") : "";
}

export function ValuePicker(props: ValuePickerProps) {
	const { options, detailOf, deprecatedOf, groupsFirst, colorOf, labelOf, subOf } = props;
	// By purpose, a class leaves its family's heading for its purpose's. Only a
	// class the caller put under its family: a type this graph declares stays
	// under the graph's own heading.
	const [groupOf] = useState(() => {
		const given = props.groupOf;
		if (!given || !props.classes || readPreferences().classGroups !== "purpose") return given;
		return (value: string) => {
			const group = given(value);
			if (!isInstanceClass(value) || group !== classGroup(value)) return group;
			if (isScriptClass(value)) return purposeLabel("script");
			const icon = classIconOf(value);
			return icon ? purposeLabel(icon.purpose) : group;
		};
	});
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(props.value);
	// The value under the pointer, which the footer describes while it is
	// there. Apart from the highlight so that leaving the list puts the chosen
	// value back in the footer, rather than the last row the pointer crossed.
	const [hover, setHover] = useState<string | null>(null);
	const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
	// The group at the top of the list, lit in the side's list of groups.
	const [atGroup, setAtGroup] = useState<string | null>(null);
	const root = useRef<HTMLDivElement>(null);
	const field = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);

	useEffect(() => {
		field.current?.focus();
		field.current?.select();
	}, []);

	const needle = query.trim().toLowerCase();

	// What the list shows: everything, or what matches, in rank order.
	//
	// Grouping is dropped while searching. Six matches spread over four headings
	// is four headings too many, and the thing you are doing when you type is
	// reading one list top to bottom.
	const matches = useMemo(
		() => rankMatches(options, needle, labelOf, deprecatedOf),
		[options, needle],
	);

	const groups = useMemo(() => {
		if (matches !== null) return null;
		if (!groupOf) return null;
		const byGroup = new Map<string, string[]>();
		for (const name of options) {
			const label = groupOf(name);
			const list = byGroup.get(label) ?? [];
			list.push(name);
			byGroup.set(label, list);
		}
		const lead = (label: string) => {
			const at = groupsFirst?.indexOf(label) ?? -1;
			return at === -1 ? Number.MAX_SAFE_INTEGER : at;
		};
		return [...byGroup].sort(
			(a, b) => lead(a[0]) - lead(b[0]) || b[1].length - a[1].length || a[0].localeCompare(b[0]),
		);
	}, [options, matches, groupOf, groupsFirst]);

	// Every value in the order it is drawn, which is what the arrow keys walk.
	const order = useMemo(
		() => matches ?? (groups ? groups.flatMap(([, names]) => names) : [...options]),
		[matches, groups, options],
	);

	// A search that no longer holds what was highlighted moves the highlight to
	// the best match, so Enter always commits something the list is showing.
	useEffect(() => {
		if (!order.includes(active)) setActive(order[0] ?? "");
	}, [order, active]);

	useEffect(() => {
		const node = root.current?.querySelector<HTMLElement>(".value-option.on");
		node?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [active]);

	/** The group whose heading is at or above the top of the list. */
	const follow = () => {
		const box = list.current;
		if (!box) return;
		let at: string | null = null;
		for (const section of box.querySelectorAll<HTMLElement>("[data-group]")) {
			if (section.offsetTop - box.offsetTop <= box.scrollTop + 8)
				at = section.dataset.group ?? null;
		}
		setAtGroup(at);
	};
	useEffect(follow, [groups, active]);

	const jump = (label: string) => {
		const box = list.current;
		const section = box?.querySelector<HTMLElement>(`[data-group="${CSS.escape(label)}"]`);
		if (box && section) box.scrollTop = section.offsetTop - box.offsetTop;
	};

	// Opens with the current value in the middle of the list, where the eye
	// lands; the highlight's own scroll only brought it to the edge, and an
	// enum's item sat on the bottom border. A value not on the list opens at its
	// group, as a jump would put it. After the highlight's scroll, so this wins.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, on opening
	useEffect(() => {
		const box = list.current;
		const current = box?.querySelector<HTMLElement>(".value-option.current");
		if (box && current) {
			const at = box.getBoundingClientRect();
			const item = current.getBoundingClientRect();
			box.scrollTop = centredScrollTop(
				box.scrollTop,
				{ top: at.top, height: box.clientHeight },
				{ top: item.top, height: item.height },
			);
		} else if (groups && groupOf) jump(groupOf(props.value));
	}, []);

	const toggle = (label: string) =>
		setShut((was) => {
			const next = new Set(was);
			if (next.has(label)) next.delete(label);
			else next.add(label);
			return next;
		});

	const commit = (name: string) => {
		if (name === "") return;
		props.onPick(name);
		props.onClose();
	};

	function onKeyDown(e: React.KeyboardEvent) {
		if (e.key === "Escape") {
			e.preventDefault();
			props.onClose();
			return;
		}
		if (e.key === "Enter") {
			e.preventDefault();
			// What is typed wins over what is highlighted when it is not on the
			// list at all: that is the only way to reach a name this build has
			// never heard of, and it is why the field is not a filter alone.
			commit(enterChoice(matches, active, query, props.listOnly));
			return;
		}
		// Tab takes the highlight too, from the search field only and only when
		// the list shows one. Anywhere else it moves focus as usual.
		if (acceptsSuggestion(e) && e.target === field.current && order.includes(active)) {
			e.preventDefault();
			commit(active);
			return;
		}
		const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
		if (step !== 0) {
			e.preventDefault();
			// The keys move what the footer describes, wherever the pointer rests.
			setHover(null);
			const at = order.indexOf(active);
			const next = order[Math.min(order.length - 1, Math.max(0, at + step))];
			if (next) setActive(next);
		}
	}

	const described = describedValue(hover, active);
	const detail = detailOf?.(described) ?? "";
	const nothing = matches !== null && matches.length === 0;
	const chosen = described !== "" && described === props.value;

	const option = (name: string) => {
		const color = colorOf?.(name);
		// A type whose wire is the plain grey takes its purpose's colour instead.
		const icon = props.classes && iconFor(name);
		// A script class is drawn as the project tree draws a script.
		const script = props.classes && isScriptClass(name) && classGlyph(name, false, false);
		const label = labelOf?.(name) ?? name;
		const lead = props.leadOf?.(name);
		const [head, sub] = lead
			? [label.slice(lead.length), lead.replace(/\.$/, "")]
			: splitLabel(label, subOf?.(name));
		const own = props.iconOf?.(name);
		return (
			<button
				key={name}
				className={cx(
					"value-option",
					name === active && "on",
					name === props.value && "current",
					deprecatedOf?.(name) && "value-option--deprecated",
				)}
				// The whole name, for one the column cuts short.
				title={label}
				onPointerEnter={() => setHover(name)}
				onPointerLeave={() => setHover((was) => (was === name ? null : was))}
				onClick={() => commit(name)}
			>
				{own ? (
					own
				) : script ? (
					<Icon name={script.icon as IconName} size={14} className={script.tone} />
				) : icon ? (
					<ClassIcon name={name} tint={color && color !== PLAIN ? color : undefined} />
				) : (
					color && <span className="value-dot" style={{ background: color }} />
				)}
				{sub === undefined ? (
					<span className="value-name">{head}</span>
				) : (
					<span className="value-lines">
						<span className="value-name">{head}</span>
						<span className="value-sub">{sub}</span>
					</span>
				)}
				{deprecatedOf?.(name) && <DeprecatedTag />}
			</button>
		);
	};
	const rail = groups && groups.length > 1;

	// Through a portal, and not for tidiness.
	//
	// The canvas scales and pans with a `transform`, and **a transformed
	// ancestor becomes the containing block for `position: fixed`** — so an
	// overlay rendered where this one belongs, inside the pin inside the node,
	// is laid out against the node rather than the window. It came out 64px wide
	// in the corner of the graph, which reads exactly like a z-index problem and
	// is not one: no index reaches out of a containing block.
	//
	// The palette and the pin menu avoid this by being rendered from `App`, at
	// the top of the tree. A portal is the same escape without moving the
	// control away from the pin it belongs to.
	return createPortal(
		<div className="docs-backdrop" style={{ zIndex: LAYER.menu + 1 }} onPointerDown={props.onClose}>
			<div
				className={cx("value-picker", props.variant)}
				ref={root}
				onPointerDown={(e) => e.stopPropagation()}
				onKeyDown={onKeyDown}
			>
				<div className="value-search">
					{/* The modal family's head: a badge and what is being picked. */}
					<span className="dialog-badge" aria-hidden="true">
						<Icon name={props.classes || props.iconOf ? "instance" : "search"} size={17} />
					</span>
					<strong className="value-title">
						{props.what.charAt(0).toUpperCase() + props.what.slice(1)}
					</strong>
					<span className="value-field">
						<Icon name="search" size={15} />
						<input
							ref={field}
							className="tb"
							value={query}
							placeholder={
								props.listOnly
									? `Search ${props.what}`
									: `Search ${props.what}, or type one not listed`
							}
							spellCheck={false}
							onChange={(e) => setQuery(e.target.value)}
						/>
					</span>
					<button
						className="tb icon-only dialog-close"
						title={withKey("Close", "Esc")}
						aria-label="Close"
						onClick={props.onClose}
					>
						<Icon name="close" size={15} />
					</button>
				</div>

				<div className={cx("value-main", rail && "with-rail")}>
					{rail && (
						<nav className="value-rail" aria-label="Groups">
							{groups.map(([label, names]) => (
								<button
									key={label}
									type="button"
									className={cx(label === atGroup && "on")}
									onClick={() => jump(label)}
								>
									<span className="value-rail-name">{label}</span>
									<span className="value-rail-count">{names.length}</span>
								</button>
							))}
						</nav>
					)}
					<div className="value-list" ref={list} onScroll={follow}>
						{nothing && props.listOnly ? (
							<p className="value-empty">Nothing matches “{query}”.</p>
						) : nothing ? (
							<p className="value-empty">
								Nothing matches “{query}”. <strong>Enter</strong> uses it anyway — the list is what
								this build knows, not what the pin will take.
							</p>
						) : groups ? (
							groups.map(([label, names]) => (
								<section key={label} className="value-group" data-group={label}>
									<SectionHead
										title={label}
										count={names.length}
										open={!shut.has(label)}
										onToggle={() => toggle(label)}
									/>
									{!shut.has(label) && <div className="value-options">{names.map(option)}</div>}
								</section>
							))
						) : (
							<div className="value-options">{order.map(option)}</div>
						)}
					</div>
				</div>

				<div className="value-detail">
					{/* Which value the words are about: the one already chosen, or
					    the one under the pointer by name. */}
					{detail && chosen && <span className="value-detail-tag">Chosen</span>}
					{detail.includes(" › ") ? (
						detail.split(" › ").map((part, i) => (
							<span key={part} className="value-chain">
								{i > 0 && <span className="value-chain-sep">›</span>}
								<span className="chip-type">{part}</span>
							</span>
						))
					) : detail ? (
						<>
							<strong className="value-detail-name">{labelOf?.(described) ?? described}</strong>
							<span className="value-detail-text">
								<InlineText text={detail} />
							</span>
						</>
					) : (
						<span className="value-detail-text">
							{nothing ? "" : `${order.length} of ${options.length}`}
						</span>
					)}
					<span className="value-keys">{ifKeyed("Enter picks · Esc closes")}</span>
				</div>
			</div>
		</div>,
		document.body,
	);
}
