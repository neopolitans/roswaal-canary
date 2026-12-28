/** In Settings: throws away what devices trust for Share View, and says what is left to do on each. */

import { useState } from "react";
import "./share.css";
import { Away } from "./Away.jsx";
import { forgetTrust } from "./press.js";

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
