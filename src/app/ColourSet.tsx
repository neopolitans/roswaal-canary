/**
 * Several colours that belong together, changed with what they colour in
 * sight: a picture of it, a large row for each colour, and the picker in the
 * page itself, so the picture follows as it is dragged. Settings' gizmo
 * colours are one; a theme's would be another.
 *
 * With room for two columns the rows are at the left, and the picture and the
 * picker at the right. With less, the picture stays at the top and the picker
 * opens under the row pressed. Either way nothing opens over anything.
 *
 * It says which two colours are hard to tell apart, to normal sight or to a
 * colour blindness, and shows the picture as each sees it.
 */

import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { ColourPicker } from "./ColourPicker.jsx";
import { hexOfRgb, type Rgb, sameRgb } from "./colourMath.js";
import { spokenColour } from "./colourNames.js";
import { alikeTo, SIGHTS, SIMULATED, type Sight } from "./colourSight.js";
import { cx } from "./cx.js";
import { Icon } from "./icons.jsx";
import { useMedia } from "./Popout.jsx";

export interface SetColour {
	label: string;
	rgb: Rgb;
	/** Not as the set it was made from has it. */
	changed: boolean;
}

/** What the picture is given: each colour now, and the one being changed or pointed at. */
export interface Pictured {
	colours: readonly Rgb[];
	shown: number | null;
	/** Presses one: its row's colour is changed. */
	onPress: (index: number) => void;
}

/** A phone on its side: too low for the picture and the picker one over the other, so the picker is a sheet. */
const SHORT = "(max-height: 479px)";
/** The pairs alike listed at first. */
const FEW = 4;
/** Room for the rows and the picker side by side. */
const TWO_COLUMNS = 560;

export function ColourSet({
	groups,
	colours,
	pairs,
	madeFrom,
	custom,
	picture,
	onShow,
	onPick,
	onReset,
	onResetAll,
}: {
	/** The rows' headings, and which colours are under each. */
	groups: readonly { title: string; items: readonly number[] }[];
	colours: readonly SetColour[];
	/** Every two seen together, that must be told apart. */
	pairs: readonly (readonly [number, number])[];
	/** The set these are, or were made from: "Standard". */
	madeFrom: string;
	/** They are a set of its own now. */
	custom: boolean;
	picture: (of: Pictured) => ReactNode;
	/** Each colour on the way, for what is drawn behind Settings. */
	onShow?: (index: number, rgb: Rgb) => void;
	onPick: (index: number, rgb: Rgb) => void;
	onReset: (index: number) => void;
	onResetAll: () => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	const [roomy, setRoomy] = useState(false);
	/** How tall the picker may be beside the rows, under the picture, for its foot to be in sight. */
	const [room, setRoom] = useState(0);
	const short = useMedia(SHORT);
	const wide = roomy && !short;
	useEffect(() => {
		const el = box.current;
		if (!el) return;
		const look = () => {
			setRoomy(el.offsetWidth >= TWO_COLUMNS);
			const page = el.closest<HTMLElement>(".settings-current, .settings-results");
			const over = el.querySelector<HTMLElement>(".cs-picture");
			const strip = page ? Number.parseFloat(getComputedStyle(page).scrollPaddingTop) || 0 : 0;
			setRoom((page?.clientHeight ?? window.innerHeight) - strip - (over?.offsetHeight ?? 0) - 26);
		};
		look();
		const watch = new ResizeObserver(look);
		watch.observe(el);
		window.addEventListener("resize", look);
		return () => {
			watch.disconnect();
			window.removeEventListener("resize", look);
		};
	}, []);

	const [open, setOpen] = useState<number | null>(null);
	/** The one open's colour, while it is picked. */
	const [now, setNow] = useState<Rgb | null>(null);
	const [pointed, setPointed] = useState<number | null>(null);
	const [sight, setSight] = useState<Sight>("normal");
	/** Every pair alike is listed, not the nearest few. */
	const [all, setAll] = useState(false);
	const filter = useId().replace(/[^\w-]/g, "");
	const rgbs = colours.map(({ rgb }, i) => (i === open && now ? now : rgb));
	const changed = colours.filter((c) => c.changed).length;

	const go = (index: number | null) => {
		setOpen(index);
		setNow(null);
		if (index === null) return;
		if (wide) {
			// The picker's foot below the page's: up, until the picture is at its top.
			requestAnimationFrame(() => {
				const page = box.current?.closest(".settings-current, .settings-results");
				const foot = box.current?.querySelector(".cs-side")?.getBoundingClientRect().bottom ?? 0;
				if (page && foot > page.getBoundingClientRect().bottom)
					box.current?.scrollIntoView({ block: "start" });
			});
			return;
		}
		// Its row comes up under the picture, and the picker has the rest.
		requestAnimationFrame(() => {
			const row = box.current?.querySelector<HTMLElement>(".cs-item--open");
			const over = box.current?.querySelector<HTMLElement>(".cs-picture");
			if (!row) return;
			row.style.scrollMarginTop = `${(over?.offsetHeight ?? 0) - 2}px`;
			row.scrollIntoView({ block: "start" });
		});
	};
	const picker =
		open === null ? null : (
			<ColourPicker
				key={open}
				inline={!short}
				anchor={box.current?.querySelector<HTMLElement>(".cs-row--open")}
				dropper={false}
				form="compact"
				value={colours[open].rgb}
				label={colours[open].label}
				onChange={(rgb) => {
					setNow(rgb);
					onShow?.(open, rgb);
				}}
				onCancel={() => {
					if (now) onShow?.(open, colours[open].rgb);
					go(null);
				}}
				onCommit={(rgb) => {
					if (!sameRgb(rgb, colours[open].rgb)) onPick(open, rgb);
					go(null);
				}}
			/>
		);

	const alike = new Map(SIGHTS.map(([one]) => [one, alikeTo(rgbs, pairs, one)] as const));
	const pairsNow = alike.get(sight) ?? [];
	const marked = new Set(pairsNow.flat());

	const row = (index: number) => {
		const { label, changed: isChanged } = colours[index];
		const rgb = rgbs[index];
		return (
			<li key={label} className={cx("cs-item", open === index && "cs-item--open")}>
				<div className={cx("cs-row", open === index && "cs-row--open")}>
					<button
						type="button"
						className="cs-pick"
						aria-expanded={open === index}
						aria-label={`${label}: ${spokenColour(rgb)}${isChanged ? ", changed" : ""}${
							marked.has(index) ? ", hard to tell from another" : ""
						}`}
						onClick={() => go(open === index ? null : index)}
						onPointerEnter={(e) => e.pointerType === "mouse" && setPointed(index)}
						onPointerLeave={() => setPointed(null)}
						onFocus={() => setPointed(index)}
						onBlur={() => setPointed(null)}
					>
						<i style={{ background: hexOfRgb(rgb) }} aria-hidden="true" />
						<span>
							<b>{label}</b>
							<small>{hexOfRgb(rgb)}</small>
						</span>
						{marked.has(index) && <Icon name="warning" size={16} className="cs-alike" />}
					</button>
					{isChanged && (
						<button
							type="button"
							className="cs-reset"
							title={`${label} as ${madeFrom} has it`}
							aria-label={`Reset ${label}, as ${madeFrom} has it`}
							onClick={() => {
								if (open === index) go(null);
								onReset(index);
							}}
						>
							<Icon name="undo" size={16} />
						</button>
					)}
				</div>
				{!wide && open === index && picker}
			</li>
		);
	};

	return (
		<div
			ref={box}
			className={cx("cs", wide && "cs--wide")}
			style={{ "--cs-room": `${room}px` } as CSSProperties}
		>
			<div className="cs-side">
				<div className="cs-picture">
					{sight !== "normal" && (
						<svg width="0" height="0" aria-hidden="true">
							<filter id={filter} colorInterpolationFilters="linearRGB">
								<feColorMatrix
									values={`${SIMULATED[sight].map((r) => `${r.join(" ")} 0 0`).join(" ")} 0 0 0 1 0`}
								/>
							</filter>
						</svg>
					)}
					<div
						style={
							sight === "normal" ? undefined : ({ filter: `url(#${filter})` } as CSSProperties)
						}
					>
						{picture({ colours: rgbs, shown: open ?? pointed, onPress: go })}
					</div>
				</div>
				{wide && picker}
				{(open === null || !wide) && (
					<div className="cs-sight">
						<label>
							<span>See it with</span>
							<select value={sight} onChange={(e) => setSight(e.target.value as Sight)}>
								{SIGHTS.map(([value, label]) => (
									<option key={value} value={value}>
										{label}
										{alike.get(value)?.length ? ` · ${alike.get(value)?.length} alike` : ""}
									</option>
								))}
							</select>
						</label>
						<ul className="cs-pairs" aria-label="Hard to tell apart">
							{(all ? pairsNow : pairsNow.slice(0, FEW)).map(([a, b]) => (
								<li key={`${a} ${b}`}>
									<Icon name="warning" size={14} />
									<i style={{ background: hexOfRgb(rgbs[a]) }} aria-hidden="true" />
									<i style={{ background: hexOfRgb(rgbs[b]) }} aria-hidden="true" />
									<span>
										<b>{colours[a].label}</b> and <b>{colours[b].label}</b> look alike
									</span>
								</li>
							))}
							{pairsNow.length > FEW && (
								<li>
									<button
										type="button"
										className="cp-more"
										aria-expanded={all}
										onClick={() => setAll(!all)}
									>
										<Icon name="chevron" size={12} rotate={all ? 180 : 0} />
										{all ? "Fewer" : `${pairsNow.length - FEW} more`}
									</button>
								</li>
							)}
							{pairsNow.length === 0 && (
								<li>
									<Icon name="check" size={14} />
									<span>Every colour is easy to tell apart</span>
								</li>
							)}
						</ul>
					</div>
				)}
			</div>
			<div className="cs-list">
				<div className="cs-name">
					<span>
						<b>{custom ? "Custom" : madeFrom}</b>
						<small>
							{custom && changed > 0
								? `Made from ${madeFrom}, ${changed} changed`
								: "Press a colour to change it"}
						</small>
					</span>
					{changed > 0 && (
						<button
							type="button"
							className="tb"
							onClick={() => {
								go(null);
								onResetAll();
							}}
						>
							Reset all
						</button>
					)}
				</div>
				{groups.map(({ title, items }) => (
					<section key={title} aria-label={title}>
						<h4>{title}</h4>
						<ul>{items.map(row)}</ul>
					</section>
				))}
			</div>
		</div>
	);
}
