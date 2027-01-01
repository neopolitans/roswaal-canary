/**
 * DataModel's rows beside the place (`rows.ts`), drawn under its own: a line
 * over each of the two, Roswaal's icons in place of class icons, a note by a
 * small picture of it, and an eye to hide. They are no instances: they are not
 * dragged, and nothing is dropped on them.
 */

import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import { isTextEntry } from "../../../../app/keys.js";
import { Menu } from "../../../../app/Menu.jsx";
import type { MenuSection } from "../../../../app/menuModel.js";
import type { MenuAnchor } from "../../../../app/menuPlace.js";
import { depthStyle } from "../../../../app/PanelParts.jsx";
import type { BesideAt } from "../../../../app/PlaceBrowser.jsx";
import { requestTreeAction } from "../../../../app/placeActions.js";
import { deleteKey } from "../../../../app/placeDelete.js";
import { isShape } from "../../../../app/placeShapes.js";
import { isMac } from "../../../../app/preferences.js";
import { RenameField } from "../../../../app/RenameField.jsx";
import { EMPTY_SKETCH } from "../../../../core/sketches/sketch.js";
import { firstLine, pictureOf, type SketchThing } from "../../../../core/sketches/things.js";
import type { ViewportController } from "../viewport/controller.js";
import { GO_TO_SKETCH } from "./Layers.jsx";
import { type BesideRow, besideRows, goesTo, MORE, type Shape } from "./rows.js";
import { SculptPicture } from "./SculptPicture.jsx";
import { useStepAside } from "./stepAside.js";

const NEVER = () => () => undefined;
const ALONE = { shift: false, more: false };
/** One by its name, and several by how many. */
const calledOf = (all: readonly BesideRow[], name: string) =>
	all.length > 1 ? `${all.length} sketches` : name;

/** What is folded, and how much of a long list is out: as it was left, while the page is open. */
const kept = { shut: new Set<string>() as ReadonlySet<string>, most: new Map<string, number>() };

export function BesideRows({ controller, at }: { controller: ViewportController; at: BesideAt }) {
	const { beside, besideAll, shapesUnseen, tiling, profiling, shaping, sketching } =
		useSyncExternalStore(controller.subscribe, controller.getState);
	const book = controller.bookNow();
	const sketch = useSyncExternalStore(
		(heard) => book?.subscribe(heard) ?? (() => undefined),
		() => book?.sketch ?? EMPTY_SKETCH,
	);
	/** While one sketches, the layer that is drawn on: as Layers has it, and picked in either. */
	const drawnOn = useSyncExternalStore(sketching?.subscribe ?? NEVER, () =>
		sketching ? sketching.getState().layer : null,
	);
	const [shut, setShut] = useState(kept.shut);
	const [most, setMost] = useState<ReadonlyMap<string, number>>(kept.most);
	const [menu, setMenu] = useState<{ at: MenuAnchor; id: string } | null>(null);
	const [renaming, setRenaming] = useState<string | null>(null);
	const aside = useStepAside();
	const { outline, filter, chosen } = at;
	const shapes = useMemo(
		() =>
			outline.nodes.flatMap((node, index): Shape[] =>
				isShape(outline, index) ? [{ index, name: node[1] }] : [],
			),
		[outline],
	);
	const rows = useMemo(
		() => besideRows({ sketch, shapes, hiddenShapes: shapesUnseen, shut, most, filter }),
		[sketch, shapes, shapesUnseen, shut, most, filter],
	);

	const fold = (id: string) => {
		const next = new Set(shut);
		if (!next.delete(id)) next.add(id);
		kept.shut = next;
		setShut(next);
	};
	const more = (list: string) => {
		const next = new Map(most).set(list, (most.get(list) ?? 0) + MORE);
		kept.most = next;
		setMost(next);
	};
	/** The notes and drawings that are picked, from the first listed to the last: of them what is done to one is done to all. */
	const together = rows.filter(({ id, of }) => of.kind === "thing" && besideAll.has(id));
	const withIt = (row: BesideRow): readonly BesideRow[] =>
		together.length > 1 && together.includes(row) ? together : [row];
	const thingsOf = (all: readonly BesideRow[]) =>
		all.flatMap(({ of }) => (of.kind === "thing" ? of.thing.id : []));
	/** The shapes that are picked, where the one at `index` is of them; else that alone. */
	const shapesWith = (index: number): number[] => {
		const picked = shapes.flatMap((one) => (chosen.has(one.index) ? one.index : []));
		return picked.includes(index) ? picked : [index];
	};
	const pick = (row: BesideRow, keys: { shift: boolean; more: boolean } = ALONE) => {
		if (row.of.kind === "shape") {
			const order = rows.flatMap(({ of }) => (of.kind === "shape" ? of.index : []));
			const held = { shiftKey: keys.shift, ctrlKey: keys.more, metaKey: false };
			return at.press(row.of.index, held, order);
		}
		if (row.of.kind === "thing" && (keys.shift || keys.more) && beside?.startsWith("thing:")) {
			const [from, to] = [beside, row.id].map((id) => rows.findIndex((one) => one.id === id));
			const now = new Set(besideAll.size > 0 ? besideAll : [beside]);
			at.clear();
			if (keys.shift && from >= 0) {
				const span = rows.slice(Math.min(from, to), Math.max(from, to) + 1);
				const all = span.filter(({ of }) => of.kind === "thing").map(({ id }) => id);
				return controller.pickBeside(beside, new Set(keys.more ? [...now, ...all] : all));
			}
			if (!now.delete(row.id)) now.add(row.id);
			const [last] = now.has(row.id) ? [row.id] : [...now].slice(-1);
			return controller.pickBeside(last ?? null, now);
		}
		if (row.of.kind === "root") return fold(row.id);
		if (row.of.kind === "more") return more(row.of.list);
		at.clear();
		controller.pickBeside(row.id);
		if (sketching && row.of.kind === "layer") book?.pickLayer(row.of.layer.id);
	};
	const lock = ({ of, name }: BesideRow) => {
		if (of.kind !== "layer") return;
		const { id, locked } = of.layer;
		book?.setLayer(id, { locked: !locked }, false, `${locked ? "Unlock" : "Lock"} ${name}`);
	};
	/** Where it was drawn; a sculpture is brought near. */
	const go = ({ of }: BesideRow) => {
		if (of.kind === "shape") {
			at.pick(of.index, false);
			controller.goToShape(of.index);
			return;
		}
		const thing = goesTo(sketch, of);
		if (!thing) return;
		aside("datamodel");
		controller.goToSketch(thing.id);
	};
	const hide = (row: BesideRow) => {
		const { of, name, hidden } = row;
		const on = !hidden;
		const all = withIt(row);
		const label = `${on ? "Hide" : "Show"} ${calledOf(all, name)}`;
		if (of.kind === "shape") controller.hideShapes(shapesWith(of.index), on);
		else if (of.kind === "thing")
			book?.markThings(thingsOf(all), { hidden: on || undefined }, label);
		else if (of.kind === "layer") book?.setLayer(of.layer.id, { hidden: on }, false, label);
		else if (of.kind === "page") book?.setPage(of.page.id, { hidden: on }, label);
		// Asked for one of them, they are to be seen.
		if (!on && of.kind !== "shape") book?.hide(false);
	};
	const rename = ({ of, name }: BesideRow, typed: string | null) => {
		setRenaming(null);
		const to = typed?.trim().slice(0, 100);
		if (to === undefined || to === name) return;
		const label = `Rename ${name}`;
		// With nothing typed a note is called by what it is again.
		if (of.kind === "thing") book?.markThing(of.thing.id, { name: to || undefined }, label);
		else if (!to) return;
		else if (of.kind === "layer") book?.setLayer(of.layer.id, { name: to }, false, label);
		else if (of.kind === "page") book?.setPage(of.page.id, { name: to }, label);
	};
	const remove = (row: BesideRow) => {
		const { of, name } = row;
		const all = withIt(row);
		const label = `Delete ${calledOf(all, name)}`;
		if (of.kind === "shape")
			requestTreeAction({ action: "delete", stamp: at.stamp, indexes: shapesWith(of.index) });
		else if (of.kind === "thing") book?.removeThings(thingsOf(all), label);
		else if (of.kind === "layer") book?.removeLayer(of.layer.id, label);
		else if (of.kind === "page") book?.removePage(of.page.id, label);
		if (of.kind !== "shape") controller.pickBeside(null);
	};
	const duplicate = (row: BesideRow) => {
		const all = withIt(row);
		const made = book?.duplicateThings(thingsOf(all), `Duplicate ${calledOf(all, row.name)}`) ?? [];
		const ids = made.map((id) => `thing:${id}`);
		if (ids.length > 0) controller.pickBeside(ids[0], new Set(ids));
	};
	/** Why one is not to be changed, or one of those picked with it; undefined where it is. */
	const locked = (row: BesideRow): string | undefined => {
		for (const one of withIt(row)) {
			const why = lockedBy(one);
			if (why) return why;
		}
		return undefined;
	};
	const lockedBy = ({ of }: BesideRow): string | undefined => {
		if (book?.problem) return book.problem;
		const layers =
			of.kind === "thing"
				? [of.thing.layer]
				: of.kind === "layer"
					? [of.layer]
					: of.kind === "page"
						? of.page.layers
						: [];
		const [one] = layers.filter((layer) => layer.locked);
		return one && `${one.name} is locked`;
	};

	// What was picked is gone, or came back with Undo by another way.
	const isLayer = beside?.startsWith("layer:") && drawnOn !== null;
	const besideNow = isLayer ? `layer:${drawnOn}` : beside;
	const picked = rows.find(({ id }) => id === besideNow) ?? null;
	const now = useRef({ picked, remove, locked, setRenaming, at });
	now.current = { picked, remove, locked, setRenaming, at };
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const { picked, remove, locked, setRenaming, at } = now.current;
			if (!picked || !at.hasKeys() || isTextEntry(e.target) || locked(picked)) return;
			const dialog = document.querySelector('[role$="dialog"]') !== null;
			if (deleteKey(e, { keys: true, picked: true, typing: false, dialog }, isMac()))
				remove(picked);
			else if (e.key === "F2" && !dialog) setRenaming(picked.id);
			else return;
			e.preventDefault();
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, []);

	const menuRow = menu && rows.find(({ id }) => id === menu.id);
	const busy = tiling !== null || profiling !== null || shaping !== null;
	const entries = (row: BesideRow): MenuSection[] => {
		const { of } = row;
		const why = locked(row);
		const off = why ? { disabled: true, title: why } : {};
		const isInstance = of.kind === "shape";
		const thing = isInstance ? null : goesTo(sketch, of);
		return [
			{
				entries: [
					isInstance
						? { label: "Focus", title: "To where it was made", run: () => go(row) }
						: {
								...GO_TO_SKETCH,
								icon: "sketch",
								run: () => go(row),
								...(!thing || busy
									? {
											disabled: true,
											title: busy
												? "Not while something else is under way"
												: "Nothing is drawn there",
										}
									: {}),
							},
					{
						label: row.hidden ? "Show" : "Hide",
						icon: row.hidden ? "eye" : "eyeOff",
						...(isInstance ? { title: "In this view alone. The place stays as it is" } : {}),
						run: () => hide(row),
						...(isInstance ? {} : off),
					},
				],
			},
			...(of.kind === "thing"
				? [
						{
							entries: [
								{
									label: "Duplicate",
									icon: "duplicate" as const,
									run: () => duplicate(row),
									...off,
								},
							],
						},
					]
				: []),
			{
				entries: [
					{
						label: "Rename",
						icon: "rename",
						run: () => {
							if (of.kind === "shape")
								requestTreeAction({ action: "rename", stamp: at.stamp, indexes: [of.index] });
							else setRenaming(row.id);
						},
						...off,
					},
				],
			},
			{
				entries: [{ label: "Delete", danger: true, run: () => remove(row), ...off }],
			},
		];
	};

	return (
		<>
			{rows.map((row) => {
				const { id, name, of, open, hidden, unseen } = row;
				const isRoot = of.kind === "root";
				const isPicked =
					of.kind === "shape" ? chosen.has(of.index) : besideNow === id || besideAll.has(id);
				const layer = of.kind === "layer" ? of.layer : null;
				const plain = isRoot || of.kind === "more";
				const openMenu = (to: MenuAnchor) => {
					if (!isPicked) pick(row);
					setMenu({ at: to, id });
				};
				return (
					<div
						key={id}
						data-beside={isRoot ? id : undefined}
						role="treeitem"
						aria-level={row.depth + 1}
						aria-selected={isPicked}
						aria-expanded={open ?? undefined}
						className={cx(
							"tree-row place-row beside-row",
							isRoot && "beside-root",
							isPicked && "selected",
							layer !== null && layer.id === drawnOn && "beside-now",
							(hidden || unseen) && "beside-unseen",
						)}
						style={depthStyle(row.depth)}
						title={
							plain
								? undefined
								: `${name}. ${of.kind === "shape" ? "Double-click to go to where it was made" : "Double-click to go to where it was drawn"}.`
						}
						onClick={(e) =>
							pick(row, { shift: e.shiftKey, more: e.ctrlKey || e.metaKey || at.adding })
						}
						onDoubleClick={() => !plain && !busy && go(row)}
						onContextMenu={(e) => {
							e.preventDefault();
							if (!plain) openMenu({ x: e.clientX, y: e.clientY });
						}}
					>
						<span
							className="place-twist"
							onClick={(e) => {
								if (open === null || isRoot) return;
								e.stopPropagation();
								fold(id);
							}}
							onDoubleClick={(e) => e.stopPropagation()}
						>
							{open !== null && (
								<Icon name="chevron" size={14} className="twist" rotate={open ? 0 : -90} />
							)}
						</span>
						{of.kind !== "more" && <Icon name={row.icon} size={15} className="kind beside-kind" />}
						{renaming === id ? (
							<RenameField name={name} onDone={(typed) => rename(row, typed)} />
						) : (
							<span className="label">{name}</span>
						)}
						{of.kind === "thing" && <RowPicture thing={of.thing} />}
						{of.kind === "shape" && (
							<SculptPicture
								controller={controller}
								stamp={at.stamp}
								row={of.index}
								picked={isPicked}
							/>
						)}
						{(of.kind !== "thing" || of.thing.kind === "dot") && of.kind !== "shape" && (
							<span className="place-class" title={row.detail || undefined}>
								{row.detail}
							</span>
						)}
						{isPicked && (
							<RowButton
								name="more"
								label={`More for ${name}`}
								onClick={(e) => openMenu({ element: e.currentTarget, align: "end" })}
							/>
						)}
						{layer && (layer.locked || isPicked) && (
							<RowButton
								name={layer.locked ? "layerLocked" : "layerOpen"}
								label={`${layer.locked ? "Unlock" : "Lock"} ${name}`}
								disabled={book?.problem ?? undefined}
								className="beside-eye"
								onClick={() => lock(row)}
							/>
						)}
						{hidden !== null && (
							<RowButton
								name={hidden ? "eyeOff" : "eye"}
								label={`${hidden ? "Show" : "Hide"} ${name}`}
								disabled={of.kind !== "shape" ? locked(row) : undefined}
								className="beside-eye"
								onClick={() => hide(row)}
							/>
						)}
					</div>
				);
			})}
			{menu && menuRow && (
				<Menu
					at={menu.at}
					label={menuRow.name}
					onClose={() => setMenu(null)}
					sections={entries(menuRow)}
				/>
			)}
		</>
	);
}

function RowButton({
	name,
	label,
	disabled,
	className,
	onClick,
}: {
	name: "more" | "eye" | "eyeOff" | "layerLocked" | "layerOpen";
	label: string;
	/** Why it is not to be pressed. */
	disabled?: string;
	className?: string;
	onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}): ReactNode {
	return (
		<button
			type="button"
			className={cx("tb icon-only place-more-button", className)}
			aria-label={label}
			title={disabled ?? label}
			disabled={disabled !== undefined}
			onClick={(e) => {
				e.stopPropagation();
				onClick(e);
			}}
			onDoubleClick={(e) => e.stopPropagation()}
		>
			<Icon name={name} size={14} />
		</button>
	);
}

/** As high as the row lets it be: of a note its first line, which runs off the end; of a drawing all of it. */
function RowPicture({ thing }: { thing: SketchThing }) {
	if (thing.kind === "dot") return null;
	const isNote = thing.kind === "note";
	const whole = pictureOf(thing.lines, thing.page.paper !== null);
	const { wide, lines } = isNote ? firstLine(whole) : whole;
	const at = (v: number) => (v * 100).toFixed(1);
	return (
		<span className={cx("beside-picture", isNote && "beside-picture--note")} aria-hidden="true">
			<svg viewBox={`-4 -4 ${(wide * 100 + 8).toFixed(1)} 108`}>
				<path
					d={lines.map((one) => `M${one.map(([x, y]) => `${at(x)} ${at(y)}`).join("L")}`).join("")}
				/>
			</svg>
		</span>
	);
}
