/** A key as the caps on a keyboard, as this one has them printed. */

import { useSyncExternalStore } from "react";
import type { Key } from "./actions/action.js";
import { capsOf } from "./actions/keys.js";
import { isMac } from "./preferences.js";
import { layoutNow, onLayout, printed } from "./printed.js";

const MAC: Readonly<Record<string, string>> = {
	Ctrl: "⌘",
	Alt: "⌥",
	Shift: "⇧",
	Del: "⌫",
	Backspace: "⌫",
	Enter: "↩",
};
const MAC_SAID: Readonly<Record<string, string>> = {
	Ctrl: "Command",
	Alt: "Option",
	Del: "Delete",
};

export function Caps({ written }: { written: Key }) {
	const layout = useSyncExternalStore(onLayout, layoutNow, layoutNow);
	const mac = isMac();
	const caps = capsOf(written).flatMap((cap) => printed(cap, layout));
	return (
		<span className="caps">
			<span className="visually-hidden">
				{caps.map((cap) => (mac && MAC_SAID[cap]) || cap).join(" ")}
			</span>
			{caps.map((cap, i) => (
				<kbd key={`${cap}${i}`} aria-hidden="true">
					{(mac && MAC[cap]) || cap}
				</kbd>
			))}
		</span>
	);
}
