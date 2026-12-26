/**
 * The node context menu: a small menu about *that node*, asked the way a pin's
 * is, with the palette one entry away for when the next node is what you
 * wanted after all.
 *
 * Every node can be pinned, so Realign leaves it where it is (0.182.0). A node
 * that can move to the Variables panel -- a Get Service, a require, a local, a
 * named result -- can also be promoted, in the familiar words the pin menu
 * uses: "Promote to Variable".
 */

import { resolvePins } from "../core/nodeBox.js";
import type { Registry } from "../core/nodes/index.js";
import type { NodeScript } from "../core/schema.js";
import { GRAPH } from "./actions/graph.js";
import { keyFor } from "./actions/keys.js";
import { quickConnect, setPinned } from "./edits.js";
import { Menu } from "./Menu.jsx";
import type { MenuEntry } from "./menuModel.js";
import { promotionsFor } from "./promote.js";
import { store } from "./store.js";

export interface NodeMenuTarget {
	/** Viewport position; the menu is `position: fixed`. */
	screen: { x: number; y: number };
	/** Where the palette would place a node, for Add Node Here. */
	world: { x: number; y: number };
	nodeId: string;
}

export function NodeActionMenu({
	target,
	script,
	registry,
	onAddNode,
	onConvert,
	onFold,
	onClose,
}: {
	target: NodeMenuTarget;
	script: NodeScript;
	registry: Registry;
	/** Opens the palette where the menu was. */
	onAddNode: () => void;
	/** Convert to Nodes, for the Code Blocks given. */
	onConvert?: (ids: string[]) => void;
	/** Convert to Code Block (steps) or to Expression (values), for the nodes given. */
	onFold?: (ids: string[], as: "block" | "expression") => void;
	onClose: () => void;
}) {
	const promote: MenuEntry[] = promotionsFor(script, registry, target.nodeId).map((p) => ({
		label: p.label,
		title: p.title,
		run: () => store.edit((s) => p.run(s)),
	}));
	const node = script.nodes.find((n) => n.id === target.nodeId);
	const title = (node && registry.get(node.def)?.title) ?? "Node";
	// Quick Connect, where this node is one of two or more picked: the keyboard's
	// Shift+Q, here for a tablet with none.
	const picked = [...store.getSnapshot().selection].filter((id) =>
		script.nodes.some((n) => n.id === id),
	);
	const connectable = picked.length > 1 && picked.includes(target.nodeId);
	// Opened on one of several picked, the menu is for all of them, and says so.
	const group = connectable ? picked : [target.nodeId];
	// Convert to Nodes: this Code Block or Luau Expression, with the others picked beside it.
	const isBlock = (id: string) => {
		const def = script.nodes.find((n) => n.id === id)?.def;
		return def === "code.custom" || def === "value.expression";
	};
	const blocks = isBlock(target.nodeId)
		? picked.includes(target.nodeId)
			? picked.filter(isBlock)
			: [target.nodeId]
		: [];
	// Convert to Code Block for a step, to Expression for a value: this node,
	// with the others of its kind picked beside it.
	const kindOf = (id: string): "block" | "expression" | null => {
		const node = script.nodes.find((n) => n.id === id);
		const def = node && registry.get(node.def);
		if (!node || !def || node.def === "script.begin" || isBlock(id)) return null;
		const { inputs, outputs } = resolvePins(def, node.config, node.literals);
		return [...inputs, ...outputs].some((p) => p.kind === "exec") ? "block" : "expression";
	};
	const foldAs = kindOf(target.nodeId);
	const folding = foldAs
		? picked.includes(target.nodeId)
			? picked.filter((id) => kindOf(id) === foldAs)
			: [target.nodeId]
		: [];

	return (
		<Menu
			at={target.screen}
			label={group.length > 1 ? `${group.length} nodes` : title}
			className="node-action-menu"
			sections={[
				{
					entries: [
						{
							label: node?.pinned ? "Unpin" : "Pin",
							title: node?.pinned
								? "Realign lays these nodes out with the rest again."
								: "Realign leaves these nodes where they are, and lays the rest out round them.",
							run: () =>
								store.edit((s) => group.reduce((at, id) => setPinned(at, id, !node?.pinned), s)),
						},
					],
				},
				{
					entries:
						blocks.length > 0 && onConvert
							? [
									{
										label:
											blocks.length > 1 ? `Convert ${blocks.length} to Nodes` : "Convert to Nodes",
										title:
											"Makes nodes of the code, which still writes the same Luau. Undo puts it back.",
										run: () => onConvert(blocks),
									},
								]
							: [],
				},
				{
					entries:
						foldAs && onFold
							? [
									foldAs === "block"
										? {
												label:
													folding.length > 1
														? `Convert ${folding.length} to Code Block`
														: "Convert to Code Block",
												title:
													"Makes one Code Block of these steps and what feeds them, which still writes the same Luau. Undo puts them back.",
												run: () => onFold(folding, "block"),
											}
										: {
												label:
													folding.length > 1
														? `Convert ${folding.length} to Expression`
														: "Convert to Expression",
												title:
													"Makes one Luau Expression of these values and what feeds them, which still writes the same Luau. Undo puts them back.",
												run: () => onFold(folding, "expression"),
											},
								]
							: [],
				},
				{ entries: promote },
				{
					entries: connectable
						? [
								{
									label: GRAPH.connect.name,
									hint: keyFor(GRAPH.connect),
									title:
										"Wires the selected nodes up in the order you picked them, each into the next.",
									run: () => store.edit((s) => quickConnect(s, registry, picked).script),
								},
							]
						: [],
				},
				{ entries: [{ label: "Add Node Here…", run: onAddNode }] },
			]}
			onClose={onClose}
		/>
	);
}
