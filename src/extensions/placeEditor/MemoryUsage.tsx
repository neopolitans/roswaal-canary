/**
 * The memory bar: what Roswaal holds, split by what it is for, and one line
 * with the 3D view's part and the total. At the foot of the Rendering panel,
 * with the preset and Reset on its line, and on Settings' Graphics page, open.
 * What it can say of each is `memoryFigures.ts`'s.
 */

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { api, type PageSystem, type SystemMemory } from "../../app/api.js";
import { heldHere } from "../../app/heldMemory.js";
import { useHostCan } from "../../app/host.js";
import { Icon } from "../../app/icons.jsx";
import { IS_STATIC_HOST } from "../../app/pages.js";
import { currentPlatform } from "../../app/preferences.js";
import { addHeld, type HeldMemory } from "../../core/heldMemory.js";
import {
	COUNTED,
	type MemoryFigures,
	type MemoryPart,
	memoryFigures,
	pageSystem,
	roughMemory,
	sameMachine,
} from "./memoryFigures.js";
import { viewMemory } from "./viewMemory.js";

/** How often it is read while in sight. */
const READ_MS = 2000;

/**
 * What the host says, asked once for every bar in sight: Settings opens over
 * the Rendering panel, whose own bar goes on. `on`: the page's system, where
 * it can be on the daemon's computer; the website's host is in the browser.
 */
interface HostSays {
	system: SystemMemory | null;
	held: HeldMemory;
}
let last: { at: number; answer: Promise<HostSays> } | null = null;
function askHost(on: PageSystem | null): Promise<HostSays> {
	const now = performance.now();
	if (!last || now - last.at > READ_MS * 0.9)
		last = {
			at: now,
			answer: Promise.all([
				on
					? api.systemMemory(on).then(
							({ memory }) => memory,
							() => null,
						)
					: null,
				api.heldMemory().then(
					({ held }) => held,
					() => ({}),
				),
			]).then(([system, held]) => ({ system, held })),
		};
	return last.answer;
}

/**
 * The figures, read again every READ_MS while `at` is in sight and the tab is
 * shown, and not at all otherwise. The bar is drawn again only when what it
 * says changes.
 */
function useMemoryFigures(at: { current: HTMLElement | null }): MemoryFigures {
	const able = useHostCan("memory");
	const on = able
		? pageSystem(
				location.hostname,
				currentPlatform(),
				navigator.maxTouchPoints,
				navigator.userAgent,
			)
		: null;
	const [figures, setFigures] = useState(() =>
		memoryFigures({
			system: on ? undefined : null,
			rough: roughMemory(),
			view: viewMemory(),
			held: heldHere(),
		}),
	);
	useEffect(() => {
		const el = at.current;
		if (!el) return;
		const rough = roughMemory();
		let system: SystemMemory | null | undefined = on ? undefined : null;
		let theirs: HeldMemory = {};
		let seen = false;
		let asking = false;
		let closed = false;
		let timer: ReturnType<typeof setInterval> | undefined;
		const say = () => {
			const next = memoryFigures({
				system,
				rough,
				view: viewMemory(),
				held: addHeld(heldHere(), theirs),
			});
			setFigures((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
		};
		const read = async () => {
			// The daemon on another computer holds nothing of this one's.
			if (!on && !IS_STATIC_HOST) return say();
			if (asking) return;
			asking = true;
			const said = await askHost(on);
			asking = false;
			if (closed) return;
			theirs = said.held;
			const memory = said.system;
			system = memory && sameMachine(memory.total, rough) ? memory : null;
			say();
		};
		const follow = () => {
			const wanted = seen && document.visibilityState === "visible";
			if (wanted === (timer !== undefined)) return;
			clearInterval(timer);
			timer = undefined;
			if (!wanted) return;
			void read();
			timer = setInterval(() => void read(), READ_MS);
		};
		const sight = new IntersectionObserver((entries) => {
			seen = entries.at(-1)?.isIntersecting ?? false;
			follow();
		});
		sight.observe(el);
		document.addEventListener("visibilitychange", follow);
		return () => {
			closed = true;
			clearInterval(timer);
			sight.disconnect();
			document.removeEventListener("visibilitychange", follow);
		};
	}, [at, on]);
	return figures;
}

/** `open` to begin with, its list shown; `before` and `after`: what else is on its line. */
export function MemoryUsage({
	open = false,
	before,
	after,
}: {
	open?: boolean;
	before?: ReactNode;
	after?: ReactNode;
}) {
	const at = useRef<HTMLDivElement>(null);
	const figures = useMemoryFigures(at);
	const [listed, setListed] = useState(open);
	return (
		<div className="memory-usage" ref={at}>
			<MemoryFace
				figures={figures}
				open={listed}
				onToggle={() => setListed((was) => !was)}
				before={before}
				after={after}
			/>
		</div>
	);
}

/** The bar as drawn, for figures already read. */
export function MemoryFace({
	figures: { line, spoken, full, parts, largest, sum },
	open,
	onToggle,
	before,
	after,
}: {
	figures: MemoryFigures;
	open: boolean;
	onToggle?: () => void;
	before?: ReactNode;
	after?: ReactNode;
}) {
	const list = useId();
	/** The part the pointer is on in the list or the bar: the rest step back. */
	const [on, setOn] = useState<MemoryPart | null>(null);
	const by = new Map(parts.map((part) => [part.id, part]));
	const over = (id: MemoryPart) => ({
		onPointerEnter: () => setOn(id),
		onPointerLeave: () => setOn(null),
	});
	return (
		<>
			<button
				type="button"
				className="memory-usage-open"
				aria-expanded={open}
				aria-controls={open ? list : undefined}
				aria-label={`What Roswaal holds in memory: ${sum}`}
				onClick={onToggle}
			>
				<span className="memory-usage-bar" data-on={on ?? undefined}>
					{parts.map(({ id, view, label, value, share }) => (
						<span
							key={id}
							className="memory-usage-part"
							data-part={id}
							data-held={!view || undefined}
							data-dim={(on !== null && on !== id) || undefined}
							// To a thousandth: less than a pixel, and no gliding for it.
							style={{ flexGrow: Math.round(share * 1000) / 1000 }}
							title={`${label}: ${value}`}
							{...over(id)}
						/>
					))}
				</span>
				<Icon name="chevron" size={14} className="memory-usage-fold" />
			</button>
			{open && (
				<div className="memory-usage-more" id={list}>
					<ul className="memory-usage-list">
						{largest.map((id) => {
							const part = by.get(id);
							return (
								part && (
									<li key={id} data-dim={(on !== null && on !== id) || undefined} {...over(id)}>
										<span
											className="memory-usage-key"
											data-part={id}
											data-held={!part.view || undefined}
											aria-hidden="true"
										/>
										<span className="memory-usage-name">{part.label}</span>
										<b>{part.value}</b>
									</li>
								)
							);
						})}
					</ul>
					<p className="memory-usage-note">{COUNTED}</p>
				</div>
			)}
			<div className="memory-usage-foot">
				<span className={full ? "memory-usage-line full" : "memory-usage-line"}>
					<span className="visually-hidden">{spoken}</span>
					<span aria-hidden="true">
						{line.map(({ id, label, value }, i) => (
							<span key={id} className="memory-usage-figure">
								{label} ({value}){i < line.length - 1 ? ", " : ""}
							</span>
						))}
					</span>
				</span>
				{(before || after) && (
					<span className="memory-usage-beside">
						{before}
						{after}
					</span>
				)}
			</div>
		</>
	);
}
