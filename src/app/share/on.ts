/**
 * Whether Share View is switched on, as this window last heard it from the
 * daemon, which keeps the switch and refuses everything while it is off
 * (`src/server/share/keeping.ts`). Asked and pressed in `press.ts`.
 */

import { useSyncExternalStore } from "react";

let on = false;
const heard = new Set<() => void>();
export function heardShareOn(to: boolean): void {
	if (to === on) return;
	on = to;
	for (const one of heard) one();
}
export const shareIsOn = (): boolean => on;
export const useShareOn = (): boolean =>
	useSyncExternalStore(
		(now) => {
			heard.add(now);
			return () => heard.delete(now);
		},
		shareIsOn,
		() => false,
	);
