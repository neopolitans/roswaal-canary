/**
 * The menu over the view of a second window, by a right-click or a long
 * press: of what the editor's own has, what can be done from here. What needs
 * DataModel, Properties or a file is not offered.
 */

import { cx } from "../../../../app/cx.js";
import { hierarchyPick, isHierarchyAction } from "../../../../app/hierarchySelect.js";
import type { IconName } from "../../../../app/icons.jsx";
import { asMenuEntries, type InstanceAction, viewMenu } from "../../../../app/instanceMenu.js";
import { ifKeyed } from "../../../../app/keyboardHere.js";
import { Menu } from "../../../../app/Menu.jsx";
import { GO_TO_SKETCH } from "../sketches/Layers.jsx";
import { useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { addUnderSection, type ViewMenu } from "../viewport/viewMenu.js";
import type { BuiltHere } from "./builtHere.js";
import type { Inserting } from "./InsertHere.jsx";

/** Those of the editor's entries that are done here. */
const HERE: ReadonlySet<InstanceAction> = new Set([
	...(["duplicate", "duplicateInPlace", "delete"] as const),
	...(["selectChildren", "selectDescendants", "selectParent", "selectAncestors"] as const),
]);

export function SecondMenu({
	controller,
	built,
	off,
	onInsert,
}: {
	controller: ViewportController;
	built: BuiltHere;
	/** Why the place cannot be worked on now; null where it can. */
	off: string | null;
	/** Asks for a class to insert there. */
	onInsert: (into: Partial<Inserting> & { workspace?: boolean }) => void;
}) {
	const { menu } = useViewport(controller);
	if (!menu) return null;
	return (
		<Menu
			at={{ x: menu.x, y: menu.y }}
			label={menu.label}
			className={cx("vp-context-menu", menu.touch && "vp-context-menu--touch")}
			onClose={() => controller.closeMenu()}
			sections={sectionsOf(menu, { controller, built, off, onInsert })}
		/>
	);
}

function sectionsOf(
	menu: ViewMenu,
	{ controller, built, off, onInsert }: Parameters<typeof SecondMenu>[0],
) {
	const may = off === null ? {} : { disabled: true, title: off };
	const sketched = menu.sketched
		? [
				{
					label: menu.sketched.name,
					entries: [
						{
							label: GO_TO_SKETCH.label,
							icon: "sketch" as const,
							title: GO_TO_SKETCH.title,
							run: () => controller.goToSketch(menu.sketched?.id ?? ""),
						},
					],
				},
			]
		: [];
	if (menu.kind === "sketched") return sketched;
	const adds = (into: Partial<Inserting> & { workspace?: boolean }) => ({
		part: () => void built.insert("Part", into.under ?? null, into.aim),
		class: () => onInsert(into),
	});
	if (menu.kind === "space") {
		const { part, class: any } = adds({ workspace: true, aim: menu.aim });
		return [
			...sketched,
			{
				label: menu.label,
				entries: [
					{
						...{ label: "Add Part", icon: "instance" as IconName, run: part },
						...{ title: "A Part, where you pressed", ...may },
					},
					{
						...{ label: "Insert…", icon: "plus" as IconName, run: any },
						...{ title: "Pick a class to add, where you pressed", ...may },
					},
				],
			},
		];
	}
	const { stamp, items, inner } = menu;
	const these = { stamp, items: [...items] };
	const entryOf = (action: InstanceAction) => {
		if (isHierarchyAction(action)) {
			const problem = controller.hierarchyProblem(items, action);
			const run = () => {
				const outline = controller.outlineNow();
				// Of the place as it was when the menu came: another has other numbers.
				if (!outline || controller.stampNow() !== stamp) return;
				controller.select(hierarchyPick(outline.nodes, items, action));
			};
			return { run, ...(problem ? { disabled: true, title: problem } : {}) };
		}
		const run =
			action === "delete"
				? () => void built.remove(these)
				: () => void built.duplicate(action === "duplicateInPlace", these);
		return { run, ...may };
	};
	const shared = viewMenu(false, items.length === 1)
		.map((entries) =>
			entries.filter((entry) => ("submenu" in entry ? true : HERE.has(entry.action))),
		)
		.filter((entries) => entries.length > 0);
	const under = { index: menu.under.index, stamp };
	const add = addUnderSection(menu.under.name);
	const run = adds({ under, aim: menu.aim });
	return [
		...sketched,
		...(inner
			? [
					{
						entries: [
							{
								label: `Select ${inner.name}`,
								icon: "vpSelect" as IconName,
								title: `Pick it${ifKeyed(", as Alt and a click do")}`,
								run: () => controller.pickInner(),
							},
						],
					},
				]
			: []),
		{
			label: add.label,
			entries: add.entries.flatMap(({ action, ...entry }) =>
				action === "model" ? [] : [{ ...entry, run: run[action], ...may }],
			),
		},
		...shared.map((entries) => ({ entries: asMenuEntries(entries, entryOf) })),
	];
}
