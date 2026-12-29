/** Share View's rows in Settings of the installed Roswaal: its switch, and throwing away what devices trust. */

import { useState } from "react";
import { Toggle } from "../settingsParts.jsx";
import { Away } from "./Away.jsx";
import { useShareOn } from "./on.js";
import { forgetTrust, switchShare } from "./press.js";
import "./share.css";

/** The one place where Share View is switched on: by this press, and by nothing else in Roswaal. */
export function ShareSwitch() {
	const on = useShareOn();
	const [failed, setFailed] = useState(false);
	const press = (to: boolean) =>
		switchShare(to).then(
			() => setFailed(false),
			() => setFailed(true),
		);
	return (
		<div className="share-forget">
			<Toggle on={on} onChange={(to) => void press(to)} label={on ? "On" : "Off"} />
			{failed && <p role="alert">Roswaal could not keep that.</p>}
		</div>
	);
}

export function ForgetTrust() {
	const [is, setIs] = useState<"" | "done" | "failed">("");
	const forget = () =>
		forgetTrust().then(
			() => setIs("done"),
			() => setIs("failed"),
		);
	return (
		<div className="share-forget">
			<button type="button" className="tb" onClick={() => void forget()}>
				Forget It Here
			</button>
			{is === "failed" && <p role="alert">Roswaal could not throw it away.</p>}
			{is === "done" && (
				<div role="status">
					<p>Forgotten here. Now take it off each device:</p>
					<Away />
				</div>
			)}
		</div>
	);
}
