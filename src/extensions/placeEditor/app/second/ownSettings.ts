/**
 * A second view's own say in how it draws: what it changes for itself, over
 * the settings of this browser, which stay as the editor has them. Kept under
 * a key of its own for the next second view.
 */

import { useState } from "react";
import { useExtension } from "../../../../app/extensionSettings.js";
import { OWN_KEY } from "../../../../app/secondView/reads.js";
import { PLACE_EDITOR } from "../../manifest.js";
import type { PlaceEditorSettings } from "../../settings.js";

type Own = Readonly<Record<string, string | boolean>>;

export function readOwn(storage: Pick<Storage, "getItem"> = localStorage): Own {
	try {
		const kept: unknown = JSON.parse(storage.getItem(OWN_KEY) ?? "{}");
		if (!kept || typeof kept !== "object" || Array.isArray(kept)) return {};
		return Object.fromEntries(
			Object.entries(kept).filter(([, v]) => typeof v === "string" || typeof v === "boolean"),
		) as Own;
	} catch {
		return {};
	}
}

export function useOwnSettings(): [
	PlaceEditorSettings,
	(key: string, value: string | boolean) => void,
] {
	const { values } = useExtension(PLACE_EDITOR);
	const [own, setOwn] = useState(readOwn);
	const set = (key: string, value: string | boolean) =>
		setOwn((was) => {
			const next = { ...was, [key]: value };
			try {
				localStorage.setItem(OWN_KEY, JSON.stringify(next));
			} catch {
				// Storage that refuses: it lasts as long as the window.
			}
			return next;
		});
	return [{ ...values, ...own } as unknown as PlaceEditorSettings, set];
}
