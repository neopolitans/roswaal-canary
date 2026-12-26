/**
 * Renaming what is picked from the 3D view: F2, or Rename in its menu. With
 * its row on screen in DataModel, it is renamed there; else in a box over the
 * view, near its top, where no on-screen keyboard covers it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../../app/icons.jsx";
import { isTextEntry } from "../../../app/keys.js";
import { useShowing } from "../../../app/pageHost.jsx";
import { requestTreeAction } from "../../../app/placeActions.js";
import { placeHasKeys } from "../../../app/placeHistory.js";
import {
	placeRenamer,
	renamedTo,
	renameKey,
	renameProblem,
	treeShown,
} from "../../../app/placeRename.js";
import { RenameField } from "../../../app/RenameField.jsx";
import type { ViewportController } from "./viewport/controller.js";

type Renaming = { stamp: string; index: number; path: string[] };

export function RenameOver({ controller }: { controller: ViewportController }) {
	const [renaming, setRenaming] = useState<Renaming | null>(null);
	const showing = useShowing();
	const start = useCallback(async () => {
		const picked = controller.pickedLast();
		const { stamp } = picked ?? {};
		if (!picked || stamp === undefined || renameProblem(picked.path.length < 2)) return;
		if (treeShown()) {
			requestTreeAction({ action: "rename", stamp, indexes: [picked.index] });
			return;
		}
		if (await placeRenamer()?.begin()) setRenaming({ ...picked, stamp });
	}, [controller]);
	useEffect(() => {
		controller.onRename = () => void start();
		return () => {
			controller.onRename = null;
		};
	}, [controller, start]);

	const keyed = useRef<(e: KeyboardEvent) => void>(() => undefined);
	keyed.current = (e) => {
		const picked = controller.pickedLast();
		const where = {
			// With its rows on screen, DataModel hears the key itself.
			inTree: showing() && !treeShown() && placeHasKeys(e.target),
			typing: isTextEntry(e.target),
			dialog: document.querySelector('[role$="dialog"]') !== null,
			row: picked && { topLevel: picked.path.length < 2 },
		};
		if (!renameKey(e, where)) return;
		e.preventDefault();
		if (!e.repeat) void start();
	};
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => keyed.current(e);
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, []);

	if (!renaming) return null;
	const { path } = renaming;
	const name = path[path.length - 1];
	const finish = async (typed: string | null) => {
		setRenaming(null);
		const to = typed === null ? undefined : renamedTo(name, typed);
		if (to === undefined) return;
		const made = await placeRenamer()?.write(renaming, path, to);
		// It sorts elsewhere by its new name: still what is picked.
		if (made) controller.pickAt(made.stamp, made.index);
	};
	return (
		<div className="vp-rename">
			<Icon name="rename" size={18} />
			<RenameField
				key={`${renaming.stamp} ${renaming.index}`}
				name={name}
				onDone={(typed) => void finish(typed)}
			/>
		</div>
	);
}
