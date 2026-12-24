/**
 * The memory bar, as a game's graphics settings show one: the memory in use,
 * the 3D view's part and the total, on Settings' Graphics page and at the foot
 * of the Rendering panel. What it can say of each is `memoryFigures.ts`'s.
 */

import { useEffect, useRef, useState } from "react";

import { api, type PageSystem, type SystemMemory } from "../../app/api.js";
import { useHostCan } from "../../app/host.js";
import { currentPlatform } from "../../app/preferences.js";
import {
	type MemoryFigures,
	memoryFigures,
	pageSystem,
	roughMemory,
	sameMachine,
} from "./memoryFigures.js";
import { viewMemory } from "./viewMemory.js";

/** How often it is read while in sight. */
const READ_MS = 2000;

/**
 * The daemon's figures, one request for every bar in sight: Settings opens
 * over the Rendering panel, whose own bar goes on.
 */
let last: { at: number; answer: Promise<SystemMemory | null> } | null = null;
function askSystem(on: PageSystem): Promise<SystemMemory | null> {
	const now = performance.now();
	if (!last || now - last.at > READ_MS * 0.9)
		last = {
			at: now,
			answer: api.systemMemory(on).then(
				({ memory }) => memory,
				() => null,
			),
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
		memoryFigures({ system: on ? undefined : null, rough: roughMemory(), view: viewMemory() }),
	);
	useEffect(() => {
		const el = at.current;
		if (!el) return;
		const rough = roughMemory();
		let system: SystemMemory | null | undefined = on ? undefined : null;
		let seen = false;
		let asking = false;
		let closed = false;
		let timer: ReturnType<typeof setInterval> | undefined;
		const say = () => {
			const next = memoryFigures({ system, rough, view: viewMemory() });
			setFigures((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
		};
		const read = async () => {
			say();
			if (!on || asking) return;
			asking = true;
			const memory = await askSystem(on);
			asking = false;
			if (closed) return;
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

/** `notes`: with a line on what the figures leave open, where there is the room. */
export function MemoryUsage({ notes = false }: { notes?: boolean }) {
	const at = useRef<HTMLDivElement>(null);
	const figures = useMemoryFigures(at);
	return (
		<div className="memory-usage" ref={at}>
			<MemoryFace figures={figures} notes={notes} />
		</div>
	);
}

/** The bar as drawn, for figures already read. */
export function MemoryFace({ figures, notes }: { figures: MemoryFigures; notes?: boolean }) {
	const { bar, state, full, parts, spoken } = figures;
	const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
	// A graphics card has memory of its own, and the browser does not say which holds the view.
	const note = bar
		? "With a separate graphics card, the 3D view may use the card's memory instead."
		: "How much is in use isn't known here.";
	return (
		<>
			<div className="memory-usage-head">
				<strong>Memory</strong>
				{state && <span className={full ? "memory-usage-full" : undefined}>{state}</span>}
			</div>
			{bar && (
				// A meter, which a screen reader reads when asked and not as it changes.
				<div
					className="memory-usage-bar"
					role="meter"
					aria-label="Memory in use"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={Math.round(bar.used * 100)}
					aria-valuetext={spoken}
				>
					{bar.view > 0 && (
						<span
							className="memory-usage-part"
							data-part="view"
							style={{ width: percent(bar.view) }}
						/>
					)}
					<span
						className="memory-usage-part"
						data-part="used"
						data-full={full || undefined}
						style={{ width: percent(bar.used - bar.view) }}
					/>
				</div>
			)}
			<ul className="memory-usage-parts">
				{parts.map((part) => (
					<li key={part.id}>
						{bar && (
							<span
								className="memory-usage-key"
								data-part={part.id}
								data-full={(full && part.id === "used") || undefined}
								aria-hidden="true"
							/>
						)}
						{part.label} <b>{part.value}</b>
					</li>
				))}
			</ul>
			{notes && <p className="memory-usage-note">{note}</p>}
		</>
	);
}
