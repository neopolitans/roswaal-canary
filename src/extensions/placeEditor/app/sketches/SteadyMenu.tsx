/**
 * The Stabiliser at the Desk: a list of its steps, Off, 1 to 15 and S1 to S5,
 * for the hand that drew last. Beside each name is the line it makes of one
 * and the same shaky hand (`steadyShown.ts`). All are written once as the list
 * opens; then the one that is pointed at writes itself as a hand would, with
 * the rings and the thread of the tool. No other moves.
 */

import {
	Fragment,
	type KeyboardEvent,
	memo,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { cx } from "../../../../app/cx.js";
import { MenuSurface } from "../../../../app/Menu.jsx";
import type { MenuAnchor } from "../../../../app/menuPlace.js";
import { motionReduced, motionTime } from "../../../../app/motion.js";
import {
	STEADY_MOST,
	STEADY_SEEN,
	steadySaid,
	steadyString,
} from "../../../../core/sketches/steady.js";
import { handName } from "../shapes/PencilFields.jsx";
import type { HandKind } from "../shapes/pen.js";
import { SHOWN_HIGH, SHOWN_WIDE, STEPS, stepShown, writtenBy } from "./steadyShown.js";

/** Where a key goes from `level`; null for one that goes nowhere. */
export function steadyKey(key: string, level: number): number | null {
	switch (key) {
		case "ArrowDown":
			return level === STEADY_MOST ? 0 : level + 1;
		case "ArrowUp":
			return level === 0 ? STEADY_MOST : level - 1;
		case "PageDown":
			return Math.min(STEADY_MOST, level + 5);
		case "PageUp":
			return Math.max(0, level - 5);
		case "Home":
			return 0;
		case "End":
			return STEADY_MOST;
		default:
			return null;
	}
}
/** What is meant by what was typed so far, and the most of that which means something: 1 and 2 are 12, and 9 after them is 9. */
export function steadyTyped(typed: string): { typed: string; level: number } | null {
	for (let from = 0; from < typed.length; from++) {
		const left = typed.slice(from).toLowerCase();
		const names = STEPS.map((level) => steadySaid(level).toLowerCase());
		const exact = names.indexOf(left);
		const level = exact >= 0 ? exact : names.findIndex((name) => name.startsWith(left));
		if (level >= 0) return { typed: left, level };
	}
	return null;
}
/** What is typed after so long begins anew, in milliseconds. */
const TYPED = 900;

/** All rows are begun within this, and each is written in so long, in milliseconds. */
const OPENS = 480;
const WRITES = 420;
/** The first that is on a string. */
const STRUNG = STEPS.findIndex((level) => steadyString(level) > 0);

/** A ring's least size, on the hand's page. */
const RING = 9;

/** The line of one step. While it is `live` it writes itself, once. */
const Line = memo(function Line({ level, live }: { level: number; live: number }) {
	const svg = useRef<SVGSVGElement>(null);
	const { hand, line, dot, ends } = stepShown(level);
	useEffect(() => {
		const all = svg.current;
		if (!all || live === 0 || motionReduced()) return;
		const own = all.querySelector<SVGPathElement>(".steady-line");
		const end = all.querySelector<SVGPathElement>(".steady-dot");
		const marks = all.querySelector<SVGPathElement>(".steady-marks");
		if (!own || !end || !marks) return;
		const began = performance.now();
		const whole = motionTime(ends);
		let frame = 0;
		const still = () => {
			own.style.removeProperty("stroke-dasharray");
			end.style.removeProperty("visibility");
			marks.setAttribute("d", "");
			all.classList.remove("is-live");
		};
		const step = () => {
			const t = ((performance.now() - began) / whole) * ends;
			if (t >= ends) return still();
			const tip = writtenBy(line, t);
			own.style.strokeDasharray = `${tip.far} ${line.long + 1}`;
			end.style.visibility = t < dot.t ? "hidden" : "visible";
			marks.setAttribute("d", level < STEADY_SEEN ? "" : trail(writtenBy(hand, t), tip));
			frame = requestAnimationFrame(step);
		};
		all.classList.add("is-live");
		step();
		return () => {
			cancelAnimationFrame(frame);
			still();
		};
	}, [live, level, hand, line, dot, ends]);
	return (
		<svg
			ref={svg}
			className="steady-shown"
			viewBox={`0 0 ${SHOWN_WIDE} ${SHOWN_HIGH}`}
			aria-hidden="true"
		>
			<path className="steady-hand" d={hand.path} />
			<path className="steady-line" d={line.path} />
			<path className="steady-dot" d={`M${dot.x} ${dot.y}h0.1`} />
			<path className="steady-marks" d="" />
		</svg>
	);
});

const ring = (x: number, y: number) =>
	`M${x - RING} ${y}a${RING} ${RING} 0 1 0 ${RING * 2} 0a${RING} ${RING} 0 1 0 ${-RING * 2} 0`;
/** A ring at each, and the thread between their edges; nothing where they are one. */
function trail(hand: { x: number; y: number }, tip: { x: number; y: number }): string {
	const [dx, dy] = [hand.x - tip.x, hand.y - tip.y];
	const far = Math.hypot(dx, dy);
	if (far < RING * 2) return far < 1 ? "" : ring(tip.x, tip.y);
	const [x, y] = [(dx / far) * RING, (dy / far) * RING];
	return `${ring(tip.x, tip.y)}${ring(hand.x, hand.y)}M${tip.x + x} ${tip.y + y}L${hand.x - x} ${hand.y - y}`;
}

export function SteadyMenu({
	at,
	level,
	hand,
	onTake,
	onClose,
}: {
	at: MenuAnchor;
	level: number;
	hand: HandKind;
	onTake: (level: number) => void;
	onClose: () => void;
}) {
	const all = useRef<HTMLDivElement>(null);
	const typed = useRef({ at: 0, text: "" });
	/** Which writes itself, and which time this is: one at a time, whatever points. */
	const [live, setLive] = useState({ level, time: 0 });
	const point = (to: number) =>
		setLive((was) => (was.level === to && was.time > 0 ? was : { level: to, time: was.time + 1 }));
	const rowOf = (to: number) =>
		all.current?.querySelector<HTMLElement>(`[data-level="${to}"]`) ?? null;
	const focus = (to: number) => {
		rowOf(to)?.focus({ preventScroll: true });
		rowOf(to)?.scrollIntoView({ block: "nearest" });
	};

	// The one there is has the keyboard first, in the middle of the list; and those in sight are written, the uppermost first.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as it opens, and not as another is taken.
	useLayoutEffect(() => {
		const list = all.current;
		const own = rowOf(level);
		if (!list || !own) return;
		list.scrollTop = own.offsetTop - (list.clientHeight - own.offsetHeight) / 2;
		own.focus({ preventScroll: true });
		if (motionReduced()) return;
		const top = list.getBoundingClientRect();
		const seen = STEPS.flatMap((one) => rowOf(one) ?? []).filter((row) => {
			const box = row.getBoundingClientRect();
			return box.bottom > top.top && box.top < top.bottom;
		});
		seen.forEach((row, i) => {
			row.style.setProperty("--after", `${Math.round((i / seen.length) * OPENS)}ms`);
			row.classList.add("is-new");
		});
		// Then what was chosen shows how it goes.
		const over = setTimeout(
			() => {
				for (const row of seen) row.classList.remove("is-new");
				setLive((was) => (was.time > 0 ? was : { level, time: 1 }));
			},
			motionTime(OPENS + WRITES) + 60,
		);
		return () => {
			clearTimeout(over);
			for (const row of seen) row.classList.remove("is-new");
		};
	}, []);

	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Tab") return onClose();
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const from = Number((document.activeElement as HTMLElement | null)?.dataset.level ?? level);
		let to = steadyKey(e.key, from);
		if (to === null && /^[a-z0-9]$/i.test(e.key)) {
			const { at: was, text } = typed.current;
			const now = performance.now();
			const meant = steadyTyped((now - was < TYPED ? text : "") + e.key);
			typed.current = { at: now, text: meant?.typed ?? "" };
			to = meant?.level ?? null;
			// A letter is this list's, and no tool's.
			e.preventDefault();
		}
		e.stopPropagation();
		if (to === null) return;
		e.preventDefault();
		focus(to);
		point(to);
	};
	return (
		<MenuSurface
			at={at}
			label={`Stabiliser, ${handName(hand)}`}
			className="steady-menu"
			onClose={onClose}
			onKeyDown={onKeyDown}
		>
			<div className="steady-head" aria-hidden="true">
				<b>Stabiliser</b>
				<span>{handName(hand)}</span>
			</div>
			<div ref={all} className="steady-all">
				{STEPS.map((one) => (
					<Fragment key={one}>
						{one === STRUNG && (
							<div className="steady-part" aria-hidden="true">
								On a string
							</div>
						)}
						<button
							type="button"
							role="menuitemradio"
							aria-checked={one === level}
							aria-label={one >= STRUNG ? `${steadySaid(one)}, on a string` : steadySaid(one)}
							data-level={one}
							tabIndex={-1}
							className={cx("steady-one", one === level && "on")}
							onPointerEnter={(e) => e.pointerType !== "touch" && point(one)}
							onPointerDown={() => point(one)}
							onClick={() => {
								onTake(one);
								onClose();
							}}
						>
							<b>{steadySaid(one)}</b>
							<Line level={one} live={live.level === one ? live.time : 0} />
						</button>
					</Fragment>
				))}
			</div>
		</MenuSurface>
	);
}
