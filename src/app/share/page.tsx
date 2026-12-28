/**
 * Share View's page, on the computer the work is on: it opens the door in the
 * home network, shows the code, and lets each device in, or draw, by a press.
 * What it opened is open for as long as it is.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "../ErrorBoundary.jsx";
import { Icon } from "../icons.jsx";
import { installLegacyShims } from "../legacyShims.js";
import { installFavicon } from "../logo.jsx";
import { readPreferences } from "../preferences.js";
import { cameraColour, cameraName } from "../secondView/cameraColours.js";
import { applyChrome, applyTheme, findTheme } from "../theme.js";
import { Away } from "./Away.jsx";
import { carrier } from "./carrier.js";
import { type Listening, listen } from "./link.js";
import { headers, press } from "./press.js";
import { QR_BOX, qrPath } from "./qr.js";
import "./share.css";

interface Network {
	address: string;
	name: string;
	isPublic: boolean;
}
interface There {
	n: number;
	kind: "tablet" | "phone" | "computer";
	sign: string;
	in: boolean;
	draws: boolean;
	number: number | null;
	here: boolean;
}
interface State {
	at: { address: string; port: number } | null;
	code: string | null;
	certificate: {
		fingerprint: string;
		until: string;
		fresh: false | "first" | "exposed" | "ended";
	} | null;
	devices: There[];
}
type Is = "joining" | "here" | "moved" | "closed" | "away";

/** The daemon's word on who is there, and the editor's messages carried while there is one. */
function useShare(): { is: Is; state: State | null; stop: () => void } {
	const [is, setIs] = useState<Is>("joining");
	const [state, setState] = useState<State | null>(null);
	const link = useRef<Listening | null>(null);
	useEffect(() => {
		const carries = carrier(headers());
		let last: Is = "joining";
		const now = (next: Is) => {
			last = next;
			setIs(next);
		};
		link.current = listen(
			"/api/share/page",
			headers(),
			(value) => {
				const said = value as { t: string; state?: State; m?: unknown };
				if (said.t === "said") return carries.said(said.m);
				if (said.t === "state" && said.state) {
					setState(said.state);
					carries.looked(said.state.devices.some((one) => one.in));
					return now("here");
				}
				if (said.t !== "moved" && said.t !== "closed") return;
				now(said.t);
				link.current?.stop();
			},
			(link) => {
				if (last === "moved" || last === "closed") return;
				if (link === "over") now("closed");
				else if (link === "lost") now("away");
			},
		);
		// A page nobody looks at may be put to sleep, and all devices with it: not one that holds this.
		const over = new AbortController();
		void navigator.locks
			?.request("roswaal-share", { signal: over.signal }, () => new Promise(() => undefined))
			.catch(() => undefined);
		return () => {
			over.abort();
			link.current?.stop();
			carries.close();
		};
	}, []);
	return { is, state, stop: useCallback(() => link.current?.stop(), []) };
}

function Code({ link, label }: { link: string; label: string }) {
	const path = useMemo(() => qrPath(link), [link]);
	return (
		<svg className="share-code" viewBox={`0 0 ${QR_BOX} ${QR_BOX}`} role="img" aria-label={label}>
			<path fill="#fff" d={`M0 0h${QR_BOX}v${QR_BOX}H0z`} />
			<path fill="#000" shapeRendering="crispEdges" d={path} />
		</svg>
	);
}

/** Before it is open: where, and what will happen. */
function Before({ onProblem }: { onProblem: (why: string | null) => void }) {
	const [found, setFound] = useState<{ networks: Network[]; system: string } | null>(null);
	const [chosen, setChosen] = useState<string | null>(null);
	const [opening, setOpening] = useState(false);
	useEffect(() => {
		let live = true;
		void fetch("/api/share", { headers: headers() })
			.then((answer) => answer.json())
			.then((said) => live && setFound(said as { networks: Network[]; system: string }))
			.catch(() => live && onProblem("Roswaal did not answer."));
		return () => {
			live = false;
		};
	}, [onProblem]);
	if (!found) return <p className="share-quiet">Looking for your network…</p>;
	const { networks, system } = found;
	const at = networks.find((one) => one.address === chosen) ?? networks[0];
	if (!at) return <p>This computer is in no home network. Join one, and open Share View again.</p>;
	const open = () => {
		setOpening(true);
		onProblem(null);
		press("open", { address: at.address })
			.catch((err: Error) => onProblem(err.message))
			.finally(() => setOpening(false));
	};
	return (
		<>
			<p>
				Tablets, phones and other computers in your home network can look at this project from
				cameras of their own. They change nothing until you let them draw.
			</p>
			{networks.length > 1 && (
				<fieldset className="share-networks">
					<legend>Your network</legend>
					{networks.map(({ address, name }) => (
						<label key={address}>
							<input
								type="radio"
								name="network"
								checked={address === at.address}
								onChange={() => setChosen(address)}
							/>
							{name} <span>{address}</span>
						</label>
					))}
				</fieldset>
			)}
			{networks.length === 1 && (
				<p className="share-quiet">
					{at.name}, {at.address}
				</p>
			)}
			{at.isPublic && (
				<p className="share-note">
					Windows treats this network as a public one. Only open Share View in a network you know.
				</p>
			)}
			{system === "win32" && (
				<p>Windows may ask whether Roswaal may use the network. Without that no device gets in.</p>
			)}
			<div className="share-row">
				<button type="button" className="tb primary" disabled={opening} onClick={open}>
					{opening ? "Opening…" : "Open Share View"}
				</button>
			</div>
		</>
	);
}

const KIND = { tablet: "Tablet", phone: "Phone", computer: "Computer" } as const;

function Device({ one, act }: { one: There; act: (what: string, more?: object) => void }) {
	const { n, kind, sign, draws, number } = one;
	const say = (what: string, more?: object) => act(what, { device: n, ...more });
	if (!one.in)
		return (
			<li className="share-device share-device--waits">
				<p>
					{KIND[kind]} wants to look. It shows <b className="share-sign">{sign}</b>
				</p>
				<div className="share-row">
					<button type="button" className="tb primary" onClick={() => say("in")}>
						Let In
					</button>
					<button type="button" className="tb" onClick={() => say("remove")}>
						Refuse
					</button>
				</div>
				<p className="share-quiet">Compare the digits, so that you let in the right device.</p>
			</li>
		);
	return (
		<li className="share-device">
			<p>
				{number !== null && (
					<span className="share-dot" style={{ background: cameraColour(number) }} />
				)}
				{number === null ? KIND[kind] : `${cameraName(number)}, ${KIND[kind]}`}
				{!one.here && <span className="share-quiet"> Away</span>}
			</p>
			<div className="share-row">
				<button
					type="button"
					className={draws ? "tb on" : "tb"}
					aria-pressed={draws}
					onClick={() => say("draw", { on: !draws })}
				>
					<Icon name="sketch" size={16} />
					{draws ? "Draws in Sketch" : "Let It Draw"}
				</button>
				<button type="button" className="tb" onClick={() => say("remove")}>
					Remove
				</button>
			</div>
		</li>
	);
}

const FRESH = {
	first: "This computer's certificate is new. Each device has to trust it once.",
	exposed:
		"The certificate from before is gone: another account on this computer could read its key. Each device has to trust the new one.",
	ended: "The certificate from before has ended. Each device has to trust the new one.",
} as const;

function Trust({
	state: { at, certificate },
	onBack,
	act,
}: {
	state: State;
	onBack: () => void;
	act: (what: string) => void;
}) {
	const [sure, setSure] = useState(false);
	if (!at || !certificate) return null;
	const link = `https://${at.address}:${at.port}/trust`;
	return (
		<div className="share-both">
			<div>
				<Code link={link} label="Code for a device that does not trust this computer yet" />
				<p className="share-address">{link}</p>
			</div>
			<div>
				<h2>Trust This Computer</h2>
				<p>
					Once on each device. Scan this code. The browser warns one last time: choose Show Details
					or Advanced, and visit the page. It says what to do.
				</p>
				<p>The device shows a SHA-256 fingerprint. Go on only if it is this one:</p>
				<p className="share-finger">{certificate.fingerprint}</p>
				<p className="share-quiet">It holds in this network until {certificate.until}.</p>
				<div className="share-row">
					<button type="button" className="tb primary" onClick={onBack}>
						Back to the Code
					</button>
					<button type="button" className="tb" aria-expanded={sure} onClick={() => setSure(!sure)}>
						Forget Trust…
					</button>
				</div>
				{sure && (
					<div className="share-note">
						<p>
							This throws this computer's certificate away, so nothing can use it any more. A device
							still lists it until you take it off there:
						</p>
						<Away />
						<button type="button" className="tb danger" onClick={() => act("forget")}>
							Forget It Here
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
function SharePage() {
	const { is, state, stop } = useShare();
	const [problem, setProblem] = useState<string | null>(null);
	const [trusts, setTrusts] = useState(false);
	const act = useCallback((what: string, more?: object) => {
		setProblem(null);
		press(what, more as Record<string, unknown>).catch((err: Error) => setProblem(err.message));
	}, []);
	const { at = null, code, devices = [], certificate } = state ?? {};
	const over = is === "moved" || is === "closed";
	const link = at && `https://${at.address}:${at.port}/view#${code}`;
	return (
		<main className="share">
			<header>
				<h1>Share View</h1>
				<span className="setting-new">Experimental</span>
			</header>
			{problem && (
				<p className="share-note share-note--bad" role="alert">
					{problem}
				</p>
			)}
			{is === "joining" && <p className="share-quiet">Looking for your project…</p>}
			{is === "moved" && <p>Share View is in another window now. You can close this one.</p>}
			{is === "closed" && (
				<p>
					Share View is closed, and no device can reach this computer through it. Open it again from
					Roswaal's menu.
				</p>
			)}
			{is === "away" && <p className="share-note">Roswaal does not answer. Trying again…</p>}
			{!over && state && !at && <Before onProblem={setProblem} />}
			{!over && state && at && trusts && (
				<Trust
					state={state}
					onBack={() => setTrusts(false)}
					act={(what) => {
						setTrusts(false);
						act(what);
					}}
				/>
			)}
			{!over && at && link && !trusts && (
				<div className="share-both">
					<div>
						<Code link={link} label="Code for a device to look by" />
						<p className="share-address">
							{at.address}:{at.port}
						</p>
						<button
							type="button"
							className="tb"
							onClick={() => void navigator.clipboard?.writeText(link)}
						>
							Copy the Link
						</button>
					</div>
					<div>
						<p>
							Scan the code with a tablet or phone in your network. It lets one device ask, for two
							minutes.
						</p>
						{certificate?.fresh && <p className="share-note">{FRESH[certificate.fresh]}</p>}
						<ul className="share-devices" aria-live="polite">
							{devices.map((one) => (
								<Device key={one.n} {...{ one, act }} />
							))}
						</ul>
						<div className="share-row">
							<button type="button" className="tb" onClick={() => setTrusts(true)}>
								New Device? Trust First
							</button>
							<button
								type="button"
								className="tb"
								onClick={() => {
									act("close");
									stop();
								}}
							>
								Close Share View
							</button>
						</div>
						<p className="share-quiet">Closing this window closes it too.</p>
					</div>
				</div>
			)}
		</main>
	);
}

export function bootSharePage(): void {
	const container = document.getElementById("root");
	if (!container) throw new Error("Missing #root");
	installFavicon();
	installLegacyShims();
	const preferences = readPreferences();
	applyTheme(findTheme(preferences.theme));
	applyChrome(preferences);
	document.title = "Share View – Roswaal";
	createRoot(container).render(
		<ErrorBoundary whole what="Share View">
			<SharePage />
		</ErrorBoundary>,
	);
}
