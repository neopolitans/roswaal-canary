/** A menu that a tool opens: beside its button, or at the hand where that has none, in the ring. */

import { useState } from "react";
import { Menu } from "../../../../app/Menu.jsx";
import type { MenuSection } from "../../../../app/menuModel.js";
import { type Corner, over } from "../BarChips.jsx";
import { handAt } from "../shapes/handAsks.js";
import type { Tool } from "./Tool.jsx";

/** `of`: each menu there is by its tool's id, made as it is opened. */
export function useToolMenus(
	of: Readonly<Record<string, () => { label: string; sections: MenuSection[] }>>,
) {
	const [open, setOpen] = useState<{ id: string; at: Corner } | null>(null);
	const opens =
		(id: string): Tool["run"] =>
		(from) =>
			setOpen({ id, at: from ? over(from) : handAt() });
	const menu = open && of[open.id]?.();
	return {
		opens,
		menus: menu && (
			<Menu
				at={open.at}
				label={menu.label}
				className="vp-context-menu--touch"
				onClose={() => setOpen(null)}
				sections={menu.sections}
			/>
		),
	};
}
