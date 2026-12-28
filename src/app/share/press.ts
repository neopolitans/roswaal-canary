/** What is pressed for Share View, asked of the daemon. */

import { daemonKey } from "../api.js";

export const headers = (): Record<string, string> => {
	const key = daemonKey();
	return key ? { "X-Roswaal-Token": key } : {};
};
export async function press(what: string, more: Record<string, unknown> = {}): Promise<void> {
	const answer = await fetch("/api/share/do", {
		method: "POST",
		headers: { ...headers(), "Content-Type": "application/json" },
		body: JSON.stringify({ what, ...more }),
	});
	if (answer.ok) return;
	const { error } = (await answer.json().catch(() => ({}))) as { error?: string };
	throw new Error(error ?? "Roswaal did not answer.");
}
/** Throws the certificates away, from Settings or from here. */
export const forgetTrust = (): Promise<void> => press("forget");
