/**
 * Getting Started: a card about Roswaal itself, with the first few choices
 * and the ways to begin. Not a form: each choice is made as it is pressed,
 * and seen on the card. Drawn with the author on 29 December 2026.
 */

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VERSION } from "../../cli/version.js";
import { boundNow, onBound, setBound } from "../actions/bound.js";
import { isMatch, MATCHES, type MatchId } from "../actions/matches.js";
import { cx } from "../cx.js";
import { HANDS, useHand } from "../drawingHand.js";
import { ROOMS, type Room, useRoom } from "../drawRoom.js";
import { Icon, type IconName } from "../icons.jsx";
import { useKeyboardHere } from "../keyboardHere.js";
import { LAYER } from "../layers.js";
import { Logo } from "../logo.jsx";
import { hearsDevice, motionChoice, motionReduced } from "../motion.js";
import { useMedia, usePhone } from "../Popout.jsx";
import { pageHref } from "../pages.js";
import {
	type Preferences,
	readPreferences,
	type ThemeLight,
	tellPreferences,
	writePreferences,
} from "../preferences.js";
import { applyChrome, findTheme, isPair, wearTheme } from "../theme.js";
import { CLASSIC_SYSTEM, CONTRAST_PAIR, DEVICE_PAIR, themeChoices } from "../themeChoices.js";
import aemoria from "./aemoria.jpg";
import { WAVES } from "./waves.js";
import {
	onStartCard,
	rememberStartCard,
	setStartCard,
	startCardOpen,
	startWays,
} from "./whenShown.js";
import { Yours } from "./Yours.jsx";

const storage = typeof localStorage === "undefined" ? undefined : localStorage;

/** Those that are one thing by day and by night, after those that go with the device. */
const STILL = ["Harbour", "Harbour High Contrast", "Aemoria", "Aemoria High Contrast"];
const LIGHTS: readonly (readonly [ThemeLight, string])[] = [
	["device", "As Device"],
	["day", "Day"],
	["night", "Night"],
];
const MOTIONS = [
	["full", "Full"],
	["less", "Less"],
] as const;

/** Where the tools stand in each, on a screen of 60 by 40, and what that is like. */
const DESKS: Readonly<
	Record<
		Room,
		{ tools: readonly (readonly [number, number, number, number, number?])[]; says: string }
	>
> = {
	desk: {
		tools: [
			[5, 6, 8, 28],
			[47, 6, 8, 16],
		],
		says: "Down the sides, all in sight. For a pen and a large screen.",
	},
	scene: {
		tools: [
			[10, 28, 40, 7],
			[47, 6, 8, 8, 4],
		],
		says: "In one row at the foot.",
	},
	table: {
		tools: [
			[5, 9, 4, 22],
			[47, 6, 8, 8, 4],
			[28, 6, 16, 5],
		],
		says: "A few at the edge, and the rest in a ring at your hand.",
	},
};

function Ways<T extends string>({
	label,
	ways,
	now,
	set,
}: {
	label: string;
	ways: readonly (readonly [T, string])[];
	now: T;
	set: (to: T) => void;
}) {
	return (
		<div className="greet-ways" role="radiogroup" aria-label={label}>
			{ways.map(([id, name]) => (
				<button
					key={id}
					type="button"
					role="radio"
					aria-checked={id === now}
					onClick={() => set(id)}
				>
					{name}
				</button>
			))}
		</div>
	);
}

/** "Your", underlined by tiny waves: written in once the words over them are. */
const Your = () => (
	<span className="greet-your">
		Your
		<svg viewBox="0 0 44 14" aria-hidden="true">
			<path pathLength="1" d={WAVES} />
		</svg>
	</span>
);

function Look() {
	const deviceLess = useSyncExternalStore(hearsDevice, motionReduced);
	const [prefs, setPrefs] = useState(readPreferences);
	const change = (patch: Partial<Preferences>) => {
		const next = { ...readPreferences(), ...patch };
		writePreferences(next);
		setPrefs(next);
		wearTheme(next.theme);
		applyChrome(next);
		// The editor holds a copy of its own.
		tellPreferences();
	};
	const all = themeChoices();
	const pairs = [DEVICE_PAIR, CONTRAST_PAIR, CLASSIC_SYSTEM];
	const still = all.filter(({ name }) => STILL.includes(name));
	const now = prefs.theme;
	// One of one's own, or another of Roswaal's: it is what is worn, and so in the list.
	const other = [...pairs, ...still].some(({ key }) => key === now)
		? undefined
		: all.find(({ key }) => key === now);
	const option = ({ key, name }: { key: string | null; name: string }) => (
		<option key={name} value={key ?? ""}>
			{name}
		</option>
	);
	return (
		<>
			<h2>Look</h2>
			<div className="greet-row">
				<label htmlFor="greet-theme">Theme</label>
				<select
					id="greet-theme"
					value={now ?? ""}
					onChange={(e) => change({ theme: e.target.value || null })}
				>
					{other && option(other)}
					<optgroup label="By day and by night">{pairs.map(option)}</optgroup>
					<optgroup label="Always the same">{still.map(option)}</optgroup>
				</select>
			</div>
			<div className="greet-row">
				<span>Light</span>
				{isPair(now) ? (
					<Ways
						label="Light"
						ways={LIGHTS}
						now={prefs.themeLight}
						set={(themeLight) => change({ themeLight })}
					/>
				) : (
					<span className="greet-said">{findTheme(now)?.dark ? "Always night" : "Always day"}</span>
				)}
			</div>
			<div className="greet-row">
				<span>Motion</span>
				<Ways
					label="Motion"
					ways={MOTIONS}
					now={(prefs.lessMotion ?? deviceLess) ? "less" : "full"}
					set={(to) => change({ lessMotion: motionChoice(to === "less") })}
				/>
			</div>
		</>
	);
}

/** The keys one knows, where there are keys; else where the tools stand, but on a phone, which has room for one way alone. */
function Feel({ phone }: { phone: boolean }) {
	const { match } = useSyncExternalStore(onBound, boundNow, boundNow);
	const [room, setRoom] = useRoom();
	const [hand, setHand] = useHand();
	const keys = useKeyboardHere();
	return (
		<>
			<h2>Feel</h2>
			{keys && (
				<div className="greet-ask">
					<label htmlFor="greet-match">
						Which Shortcuts Match <Your /> Background?
					</label>
					<select
						id="greet-match"
						value={match ?? ""}
						onChange={(e) => setBound({ match: isMatch(e.target.value) ? e.target.value : null })}
					>
						<option value="">Roswaal</option>
						{(Object.keys(MATCHES) as MatchId[]).map((id) => (
							<option key={id} value={id}>
								{MATCHES[id].name}
							</option>
						))}
					</select>
					<p>
						{match ? MATCHES[match].says : "Made for these tools, with each hand's keys together."}
					</p>
				</div>
			)}
			{!keys && !phone && (
				<div className="greet-ask">
					<span id="greet-desk">
						<Your /> Desk Layout
					</span>
					<div className="greet-desks" role="radiogroup" aria-labelledby="greet-desk">
						{ROOMS.map(([id, name]) => (
							<button
								key={id}
								type="button"
								role="radio"
								aria-checked={id === room}
								onClick={() => setRoom(id)}
							>
								<svg viewBox="0 0 60 40" aria-hidden="true">
									<rect x="1" y="1" width="58" height="38" rx="5" />
									{DESKS[id].tools.map(([x, y, width, height, rx = 2]) => (
										<rect key={`${x} ${y}`} className="tool" {...{ x, y, width, height, rx }} />
									))}
								</svg>
								{name}
							</button>
						))}
					</div>
					<p>{DESKS[room].says}</p>
				</div>
			)}
			<div className="greet-row">
				<span>Drawing Hand</span>
				<Ways label="Drawing hand" ways={HANDS} now={hand} set={setHand} />
			</div>
		</>
	);
}

function Way({
	icon,
	name,
	run,
	href,
}: {
	icon: IconName;
	name: string;
	run?: () => void;
	href?: string;
}) {
	const inside: ReactNode = (
		<>
			<Icon name={icon} size={19} />
			{name}
		</>
	);
	return href ? (
		<a className="greet-way" href={href} target="_blank" rel="noopener">
			{inside}
		</a>
	) : (
		<button type="button" className="greet-way" onClick={run}>
			{inside}
		</button>
	);
}

function Card({ onClose }: { onClose: () => void }) {
	const phone = usePhone();
	const low = useMedia("(max-height: 480px)");
	const card = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		card.current?.focus({ preventScroll: true });
		return () => {
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	}, []);
	const ways = startWays();
	/** It has been answered: what comes next is over the editor, not over this. */
	const go = (to?: () => void) => () => {
		onClose();
		to?.();
	};
	return (
		<div
			className="greet-ground"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => e.target === e.currentTarget && onClose()}
		>
			<div
				ref={card}
				className={cx("greet-card", phone && "phone")}
				role="dialog"
				aria-modal="true"
				aria-label="Getting Started"
				tabIndex={-1}
				// The editor's own shortcuts stand aside while it is open.
				onKeyDown={(e) => {
					e.stopPropagation();
					if (e.key !== "Escape") return;
					e.preventDefault();
					onClose();
				}}
			>
				<div className="greet-art" style={{ backgroundImage: `url(${aemoria})` }}>
					<span className="greet-name">
						<Logo height={17} />
						Roswaal
					</span>
					<span className="greet-version">{VERSION}</span>
					<p className="greet-flow">
						The flow of creation,
						<br />
						in your palms.
					</p>
					<Yours width={low ? 164 : phone ? 188 : 236} />
					<span className="greet-by">Aemoria, by MayLizbeth and Claude</span>
				</div>
				<div className="greet-body">
					<div>
						<Look />
						<hr />
						<Feel phone={phone || low} />
					</div>
					<div>
						<h2>Begin</h2>
						<Way icon="newFolder" name="New Project…" run={go(ways?.newProject)} />
						<Way icon="folderOpen" name="Open…" run={go(ways?.projects)} />
						<Way icon="instance" name="See an Example" run={go(ways?.projects)} />
						<hr />
						<h2>Learn</h2>
						<Way icon="document" name="First Steps" href={pageHref("docs", "getting-started")} />
						<Way icon="star" name="What's New?" href={pageHref("docs", "release-notes")} />
						<Way icon="settings" name="All Settings" run={go(ways?.settings)} />
					</div>
					<button type="button" className="greet-done" onClick={onClose}>
						Done
					</button>
				</div>
			</div>
		</div>
	);
}

export function StartCard() {
	const open = useSyncExternalStore(onStartCard, startCardOpen, () => false);
	useEffect(() => {
		if (open) rememberStartCard(storage);
	}, [open]);
	return open ? <Card onClose={() => setStartCard(false)} /> : null;
}
