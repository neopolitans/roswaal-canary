/**
 * Export: what leaves the editor, and in what shape.
 *
 * A menu rather than a question, because the choice has parts -- the project
 * as a zip or the place alone, the place as it was or holding the project's
 * scripts, as `.rbxl` or as Legacy `.rbxlx`, and whether to compile first --
 * and each is only worth answering once you can see what it would do. So the
 * menu runs the export once as it opens, without saving anything, and says
 * what Modify RBXL would write, which graphs are out of date and what Legacy
 * would leave out, before anybody picks.
 *
 * It drops from the Export button in the top bar when there is one, and is
 * the same menu, every row and note of it, on a touch screen: the context is
 * the point, so it is made finger-sized rather than cut down.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { errorMessage } from "../core/errorMessage.js";
import { describePlaceReport, type PlaceReport } from "../core/rbx/placeExport.js";
import { publishName, trimWords } from "../core/rbx/publishCopy.js";
import type { ExportChoices, RoswaalConfig } from "../core/schema.js";
import type { StudioCount } from "../core/sketches/toStudio.js";
import { graphLabel } from "./analysis.js";
import { api } from "./api.js";
import { cx } from "./cx.js";
import type { DialogRequest, DialogResult, FormAnswers } from "./Dialog.jsx";
import { removeLeftChosen, removeLeftRequest } from "./exportRemove.js";
import { useHostCan } from "./host.js";
import { ifKeyed } from "./keyboardHere.js";
import { LAYER } from "./layers.js";
import { ModalHead, ModalKeys } from "./ModalParts.jsx";
import type { PlaceStep } from "./placeHistory.js";
import { placeSettled, settledStamp } from "./placeQueue.js";
import { usePlaceSave } from "./placeSave.js";
import { Toggle } from "./settingsParts.jsx";
import { keepSketches } from "./sketchKeeping.js";
import { showToast } from "./Toast.jsx";
import { download, zip } from "./zip.js";

type Exported = Awaited<ReturnType<typeof api.exportProject>>;
type Format = "rbxl" | "rbxlx";

export interface ExportMenuProps {
	onClose: () => void;
	/** Something went wrong after the menu closed: say so where the editor says things. */
	onError: (title: string, message: string) => void;
	/** The project's settings: what the menu starts with is its `export`. */
	config: RoswaalConfig;
	/** Keeps the choices in roswaal.json, when "Start with these choices" is ticked. */
	onConfig: (patch: Partial<RoswaalConfig>) => unknown;
	/** Compile project, as its button runs it: maps, then every graph. */
	onCompileProject: () => Promise<void>;
	/** The editor's modal, for the list of scripts to remove from the place. */
	ask: (request: DialogRequest) => Promise<DialogResult>;
	/** Scripts were removed from the place, now at `stamp`: what undoes each, in the order made. */
	onPlaceRemoved: (steps: (PlaceStep | null)[], stamp: string) => void;
	/** Takes back those of `steps` nothing was done after: how many it could. */
	onUndoRemoval: (steps: (PlaceStep | null)[]) => Promise<number>;
	/** Writes the place's edits into its file, as the place's Save does: whether nothing is left unsaved. */
	onSavePlace: () => Promise<boolean>;
}

/** The element the menu drops from: the Export button in the top bar, when it is on screen. */
export const EXPORT_ANCHOR = "data-export-anchor";

const s = (n: number) => (n === 1 ? "" : "s");

/** A place's format, by its file name. Mirrors `placeFormatOf` in core/rbx/serialize.ts. */
const formatOf = (file: string): Format => (/\.rbxlx$/i.test(file) ? "rbxlx" : "rbxl");

/** What Add scripts would do, in one line, from the report the dry run gave. */
function summary(file: string, report: PlaceReport): string {
	const parts: string[] = [];
	if (report.scripts) parts.push(`writes ${report.scripts} script${s(report.scripts)}`);
	const adds = report.addedFiles.length;
	if (adds) {
		const folders = report.folders ?? 0;
		parts.push(`adds ${adds}${folders ? `, with ${folders} new folder${s(folders)}` : ""}`);
	}
	if (!parts.length) return `${file} already holds every script the project has a file for.`;
	const line = parts.join(" and ");
	return `${line[0].toUpperCase()}${line.slice(1)}.`;
}

/** Graphs by name: the file's name, or a script with children's folder. */
const graphName = graphLabel;

/** "Lobby, Obstacles and 3 more". */
function names(paths: readonly string[]): string {
	const shown = paths.slice(0, 3).map(graphName);
	const more = paths.length - shown.length;
	if (more > 0) return `${shown.join(", ")} and ${more} more`;
	return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0]!;
}

/** What a conversion leaves out, as the warning says it. */
function leftOutLine(to: Format, kinds: readonly [string, number][]): string {
	const total = kinds.reduce((n, [, count]) => n + count, 0);
	const listed = kinds.slice(0, 3).map(([kind]) => kind);
	const more = kinds.length - listed.length;
	const what =
		more > 0 ? `${listed.join(", ")} and ${more} more kind${s(more)}` : listed.join(", ");
	return (
		`Left out of the .${to}: ${total} propert${total === 1 ? "y" : "ies"} Roswaal cannot write yet ` +
		`(${what}). They go back to their defaults.`
	);
}

/** What the sketch adds to the place, and that a copy to publish has none of it: `alone`, where nothing but that goes out. */
export function sketchLine(
	{ noted, plain, strokes }: StudioCount,
	{ notes, edge }: { notes: boolean; edge: boolean },
	trim: false | "beside" | "alone",
): string {
	if (trim === "alone") return NOT_PUBLISHED;
	const objects = notes ? noted + (edge ? strokes : 0) : plain;
	if (objects === 0) return "Nothing of it would be in the place.";
	const adds = `Adds a Folder to Workspace, ${objects.toLocaleString("en-GB")} objects in all.`;
	return trim ? `${adds} ${NOT_PUBLISHED}` : adds;
}
const NOT_PUBLISHED = "The copy to publish has none of it.";

export function ExportMenu({
	onClose,
	onError,
	config,
	onConfig,
	onCompileProject,
	ask,
	onPlaceRemoved,
	onUndoRemoval,
	onSavePlace,
}: ExportMenuProps) {
	const kept = config.export ?? {};
	const [dry, setDry] = useState<Exported | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const [shape, setShape] = useState<"zip" | "place">(kept.shape ?? "zip");
	const [modify, setModify] = useState(kept.modify ?? true);
	/** Unset until the dry run says what the place is: then the kept one, or the place's own. */
	const [format, setFormat] = useState<Format | null>(kept.format ?? null);
	const [compileFirst, setCompileFirst] = useState(kept.compileFirst ?? true);
	const [trim, setTrim] = useState(kept.trim ?? false);
	/** The sketch in the place for Studio to show: which layers of it, or null for not. */
	const [sketches, setSketches] = useState<"all" | "shown" | null>(kept.sketches ?? null);
	const [sketchNotes, setSketchNotes] = useState(kept.sketchNotes ?? true);
	const [sketchEdge, setSketchEdge] = useState(kept.sketchEdge ?? false);
	const [remember, setRemember] = useState(true);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState<
		"compiling" | "waiting" | "exporting" | "removing" | "saving" | "undoing" | null
	>(null);
	/**
	 * What the last "Remove from the place…" did: how many went and what undoes
	 * them, whether Undo here put them back, or why none could go.
	 */
	const [removal, setRemoval] = useState<
		{ removed: number; steps: (PlaceStep | null)[]; undone?: boolean } | { problem: string } | null
	>(null);
	// The removal waits for a save as the place's other edits do: Save is offered while it does.
	const { unsaved } = usePlaceSave();
	const nameInput = useRef<HTMLInputElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ top: number; right: number } | null>(null);

	useEffect(() => {
		let live = true;
		// The place as the screen shows it: after any change still on its way.
		const settled = placeSettled(api.projectRoot() ?? "");
		settled
			// And with what was drawn a moment ago in its sketch's file.
			.then(keepSketches)
			.then(() => api.exportProject(true))
			.then(
				(result) => {
					if (!live) return;
					setDry(result);
					setName(result.name || "roswaal-project");
					if (result.place) setFormat((was) => was ?? formatOf(result.place!.file));
				},
				(err: Error) => live && setFailure(err.message),
			);
		return () => {
			live = false;
		};
	}, []);

	// Under the Export button, its right edge on the button's; centred when the
	// menu was opened some other way and the button is not on screen.
	useLayoutEffect(() => {
		const anchor = document.querySelector<HTMLElement>(`[${EXPORT_ANCHOR}]`);
		if (!anchor || anchor.offsetParent === null) return;
		const r = anchor.getBoundingClientRect();
		setAt({ top: Math.round(r.bottom + 8), right: Math.max(8, Math.round(innerWidth - r.right)) });
	}, []);

	useEffect(() => {
		if (dry) nameInput.current?.focus();
	}, [dry]);

	const place = dry?.place;
	const report = place?.report;
	/** What of its sketch would go in, where it has one. */
	const drawn = place?.sketch?.[sketches ?? "all"];
	const own = place ? formatOf(place.file) : "rbxl";
	const chosen: Format = format ?? own;
	const extension = `.${chosen}`;
	const stale = dry?.stale ?? [];
	const converting = !!place && chosen !== own;
	const loses = converting ? (place?.convertLoses ?? []) : [];
	const problems = report ? describePlaceReport(place!.file, report).detail : "";
	const hasProblems =
		!!report &&
		(report.notInPlace.length +
			report.ambiguous.length +
			report.wrongClass.length +
			(report.leftInPlace?.length ?? 0) >
			0 ||
			!!report.addError);

	const left = report?.left ?? [];
	// A copy to publish, on a computer whose files the host has: written beside the place, not downloaded.
	const beside = useHostCan("reveal") && shape === "place" && trim;
	const copyName = publishName(place?.file.replace(/\.rbxlx?$/i, extension) ?? "");

	async function removeLeft() {
		if (!place?.stamp || left.length === 0 || busy) return;
		const answer = await ask(removeLeftRequest(place.file, left));
		nameInput.current?.focus();
		if (typeof answer !== "string") return;
		const { chosen, tops } = removeLeftChosen(left, JSON.parse(answer) as FormAnswers);
		if (chosen.length === 0) return;
		try {
			// Changes still on their way first: the removal is made to the place
			// they leave, the version the last of them was answered with, not
			// refused for the one the menu was opened at.
			setBusy("removing");
			const stamp = await settledStamp(api.projectRoot() ?? "", place.stamp);
			const out = await api.placeRemoveLeft(
				stamp,
				chosen.map(({ file, path, id }) => ({ file, path, ...(id ? { id } : {}) })),
			);
			const steps: (PlaceStep | null)[] = out.undo.map((change, i) =>
				change
					? {
							kind: "instance",
							change,
							label: `Remove ${tops[i]?.path.at(-1) ?? "from the place"}`,
						}
					: null,
			);
			onPlaceRemoved(steps, out.stamp);
			setRemoval({ removed: out.removed, steps });
			// Asked again: the report, and what Export hands over, are of the place as it now is.
			setDry(await api.exportProject(true));
		} catch (err) {
			setRemoval({ problem: errorMessage(err) });
		} finally {
			setBusy(null);
		}
	}

	/** Puts back what the last removal took, unless the place was changed after it. */
	async function undoRemoval() {
		if (!removal || !("steps" in removal) || busy) return;
		setBusy("undoing");
		try {
			const undone = await onUndoRemoval(removal.steps);
			setRemoval(
				undone > 0
					? { ...removal, undone: true }
					: { problem: `The place changed since. Undo there${ifKeyed(" with Ctrl+Z")}.` },
			);
			setDry(await api.exportProject(true));
		} catch (err) {
			setRemoval({ problem: errorMessage(err) });
		} finally {
			setBusy(null);
		}
	}

	async function savePlace() {
		if (busy) return;
		setBusy("saving");
		try {
			await onSavePlace();
		} finally {
			setBusy(null);
		}
	}

	async function run() {
		if (!dry || busy) return;
		try {
			if (compileFirst && stale.length) {
				setBusy("compiling");
				await onCompileProject();
			}
			// A change to the place still on its way goes out with the rest.
			await placeSettled(api.projectRoot() ?? "", () => setBusy("waiting"));
			await keepSketches();
			setBusy("exporting");
			// Asked again: a compile, or a choice made since, changes what goes out.
			const saved = beside ? await api.publishPlace(modify, chosen) : null;
			const exported = saved
				? null
				: await api.exportProject(
						!!place && modify,
						place ? chosen : undefined,
						!!place && trim,
						drawn && sketches
							? { layers: sketches, notes: sketchNotes, edge: sketchNotes && sketchEdge }
							: undefined,
					);
			const bytesOf = (path: string) => exported?.binaries?.[path] ?? new Uint8Array(0);
			const base = name.trim() || "roswaal-project";
			const copy = exported?.place?.publish;
			const placeOut = copy ?? exported?.place?.savedAs ?? exported?.place?.file;
			if (saved)
				showToast({
					title: `Saved ${saved.file}`,
					detail: `Publish that one. ${trimWords(saved.trims)}`,
					tone: "ok",
				});
			else if (!exported) return;
			else if (shape === "place" && placeOut) {
				const file = `${base}${extension}`;
				download(new Blob([bytesOf(placeOut) as BlobPart]), copy ? publishName(file) : file);
			} else {
				const places = Object.fromEntries(
					Object.keys(exported.binaries ?? {}).map((path) => [path, bytesOf(path)]),
				);
				download(
					zip(
						Object.fromEntries(
							Object.entries({ ...exported.files, ...places }).map(([path, contents]) => [
								`${base}/${path}`,
								contents,
							]),
						),
					),
					`${base}.zip`,
				);
			}
			if (remember) {
				const choices: ExportChoices = {
					shape,
					modify,
					...(place ? { format: chosen } : {}),
					compileFirst,
					...(trim ? { trim } : {}),
					...(sketches ? { sketches } : {}),
					...(sketchNotes ? {} : { sketchNotes }),
					...(sketchEdge ? { sketchEdge } : {}),
				};
				if (JSON.stringify(choices) !== JSON.stringify(config.export ?? {}))
					void onConfig({ export: choices });
			}
			onClose();
		} catch (err) {
			onClose();
			onError("The project could not be exported", errorMessage(err));
		}
	}

	const choice = <T,>(
		value: T,
		current: T,
		set: (v: T) => void,
		label: React.ReactNode,
		title?: string,
	) => (
		<button
			type="button"
			className={current === value ? "on" : ""}
			aria-pressed={current === value}
			title={title}
			onClick={() => set(value)}
		>
			{label}
		</button>
	);

	return (
		<div
			className={cx("dialog-backdrop", at && "export-menu-backdrop")}
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={onClose}
		>
			<div
				ref={panel}
				className={cx("dialog dialog-panel export-menu", at && "export-menu-anchored")}
				style={at ? { top: at.top, right: at.right } : undefined}
				role="dialog"
				aria-label="Export"
				onPointerDown={(e) => e.stopPropagation()}
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						e.preventDefault();
						onClose();
					}
					if (
						e.key === "Enter" &&
						(e.target as HTMLElement).tagName === "INPUT" &&
						(e.target as HTMLInputElement).type === "text"
					) {
						e.preventDefault();
						void run();
					}
				}}
			>
				<ModalHead
					icon="export"
					title="Export"
					sub={
						dry
							? shape === "zip"
								? `${Object.keys(dry.files).length} files${place ? ` and ${place.file.replace(/\.rbxlx?$/i, extension)}` : ""} · the project is not changed`
								: "The project is not changed"
							: undefined
					}
					onClose={onClose}
				/>

				<div className="dialog-body">
					{failure ? (
						<p className="export-menu-problem">{failure}</p>
					) : !dry ? (
						<p>Reading the project…</p>
					) : (
						<div className="export-menu-form">
							<div className="export-menu-row">
								<span className="export-menu-label">Export</span>
								<span className="export-menu-control">
									<span className="segmented" role="group" aria-label="What to export">
										{choice("zip", shape, setShape, "Project (.zip)")}
										{place ? choice("place", shape, setShape, `Place only (${extension})`) : null}
									</span>
									<span className="export-menu-note">
										{shape === "zip"
											? `A zip: graphs, Luau and the Rojo project${place ? `, with ${place.file.replace(/\.rbxlx?$/i, extension)} in its root` : ""}.`
											: `${place?.file.replace(/\.rbxlx?$/i, extension)} alone.`}
									</span>
								</span>
							</div>

							{beside ? null : (
								<label className="export-menu-row" htmlFor="export-name">
									<span className="export-menu-label">Name</span>
									<span className="export-menu-control">
										<span className="export-menu-name">
											<input
												ref={nameInput}
												id="export-name"
												className="tb"
												type="text"
												value={name}
												spellCheck={false}
												onChange={(e) => setName(e.target.value)}
											/>
											<span className="export-menu-suffix">
												{shape === "zip" ? ".zip" : trim ? publishName(extension) : extension}
											</span>
										</span>
									</span>
								</label>
							)}

							<div className="export-menu-row">
								<span className="export-menu-label">Before</span>
								<span className="export-menu-control">
									{stale.length ? (
										<>
											<span className="segmented" role="group" aria-label="Before exporting">
												{choice(true, compileFirst, setCompileFirst, "Compile first")}
												{choice(false, compileFirst, setCompileFirst, "Export as it is")}
											</span>
											<span className="export-menu-note">
												{compileFirst
													? `${names(stale)} changed since ${stale.length === 1 ? "it was" : "they were"} built; built first.`
													: `${names(stale)} export${stale.length === 1 ? "s" : ""} the Luau last built.`}
											</span>
										</>
									) : (
										<span className="export-menu-note export-menu-note-flush">
											Every graph's Luau matches its graph.
										</span>
									)}
								</span>
							</div>

							{place && report && (
								<>
									<div className="export-menu-section">Place file · {place.file}</div>
									<div className="export-menu-row">
										<span className="export-menu-label">Scripts</span>
										<span className="export-menu-control">
											<span className="segmented" role="group" aria-label="Scripts">
												{choice(true, modify, setModify, "Add scripts")}
												{choice(false, modify, setModify, "Leave as it is")}
											</span>
											<span className="export-menu-note">
												{modify ? summary(place.file, report) : "The place's scripts as they were."}
											</span>
											{modify && hasProblems && (
												<span className="export-menu-problem">{problems}</span>
											)}
											{modify && left.length > 0 && (
												<button
													className="tb"
													type="button"
													disabled={busy !== null}
													title="Pick which of the scripts with no file now to take out of the place"
													onClick={() => void removeLeft()}
												>
													{busy === "removing" ? "Removing…" : "Remove from the place…"}
												</button>
											)}
											{removal && "removed" in removal && (
												<span className="export-menu-note">
													{removal.undone
														? `Put back what was removed from ${place.file}.`
														: unsaved
															? `Removed ${removal.removed} script${s(removal.removed)} from ${place.file}. Not saved to it yet.`
															: `Removed ${removal.removed} script${s(removal.removed)} from ${place.file} and saved it.`}
												</span>
											)}
											{removal && "removed" in removal && !removal.undone && unsaved && (
												<span className="export-menu-actions">
													<button
														className="tb"
														type="button"
														disabled={busy !== null}
														title={`Write the place's changes into ${place.file}`}
														onClick={() => void savePlace()}
													>
														{busy === "saving" ? "Saving…" : "Save"}
													</button>
													<button
														className="tb"
														type="button"
														disabled={busy !== null}
														title="Put the removed scripts back"
														onClick={() => void undoRemoval()}
													>
														{busy === "undoing" ? "Undoing…" : "Undo"}
													</button>
												</span>
											)}
											{removal && "problem" in removal && (
												<span className="export-menu-problem">{removal.problem}</span>
											)}
										</span>
									</div>
									<div className="export-menu-row">
										<span className="export-menu-label">Save as</span>
										<span className="export-menu-control">
											<span className="segmented" role="group" aria-label="Place format">
												{choice<Format>("rbxl", chosen, setFormat, ".rbxl")}
												{choice<Format>(
													"rbxlx",
													chosen,
													setFormat,
													<>
														.rbxlx <span className="export-menu-legacy">(older)</span>
													</>,
												)}
											</span>
											<span className="export-menu-note">
												{chosen === "rbxl"
													? "Smaller, and quicker to open."
													: "The older format, as text you can compare."}
											</span>
											{loses.length > 0 && (
												<span className="export-menu-problem">{leftOutLine(chosen, loses)}</span>
											)}
										</span>
									</div>
								</>
							)}

							{drawn && (
								<div className="export-menu-row">
									<span className="export-menu-label">Sketch</span>
									<span className="export-menu-control">
										<Toggle
											on={sketches !== null}
											label="Sketches in Studio"
											onChange={(on) => setSketches(on ? "all" : null)}
										/>
										{sketches && (
											<>
												<span className="segmented" role="group" aria-label="Which layers">
													{choice<"all" | "shown">("all", sketches, setSketches, "All Layers")}
													{choice<"all" | "shown">("shown", sketches, setSketches, "Layers Shown")}
												</span>
												{drawn.strokes > 0 && (
													<Toggle on={sketchNotes} label="Notes" onChange={setSketchNotes} />
												)}
												{drawn.strokes > 0 && sketchNotes && (
													<Toggle on={sketchEdge} label="Dark Edge" onChange={setSketchEdge} />
												)}
												<span className="export-menu-note">
													{sketchLine(
														drawn,
														{ notes: sketchNotes, edge: sketchEdge },
														trim && (shape === "zip" ? "beside" : "alone"),
													)}
												</span>
											</>
										)}
									</span>
								</div>
							)}

							{place && (
								<div className="export-menu-row">
									<span className="export-menu-label">To publish</span>
									<span className="export-menu-control">
										<span className="segmented" role="group" aria-label="Editor data">
											{choice(false, trim, setTrim, "Keep editor data")}
											{choice(true, trim, setTrim, "Trim editor data")}
										</span>
										<span className="export-menu-note">
											{trim
												? `${place.trims ? trimWords(place.trims) : ""} ${
														shape === "zip"
															? `The zip has it beside your place, as ${copyName}.`
															: beside
																? `Saved beside your place, as ${copyName}.`
																: "Keep your own place to go on editing."
													}`
												: "Shapes can be edited again in it."}
										</span>
									</span>
								</div>
							)}

							<div className="export-menu-section">Next time</div>
							<div className="export-menu-row">
								<span className="export-menu-label">Remember</span>
								<span className="export-menu-control">
									<Toggle
										on={remember}
										label="Start with these choices for this project"
										onChange={setRemember}
									/>
									<span className="export-menu-note">
										Kept in roswaal.json. Settings › This Project › Exporting has them too.
									</span>
								</span>
							</div>
						</div>
					)}
				</div>

				<div className="dialog-actions export-menu-foot">
					<ModalKeys
						keys={[
							["Enter", "exports"],
							["Esc", "closes"],
						]}
					/>
					<button className="tb" type="button" onClick={onClose}>
						Cancel
					</button>
					<button
						className="tb primary"
						type="button"
						disabled={!dry || busy !== null}
						onClick={() => void run()}
					>
						{busy === "compiling"
							? "Compiling…"
							: busy === "waiting"
								? "Waiting for the place…"
								: busy === "exporting"
									? "Exporting…"
									: "Export"}
					</button>
				</div>
			</div>
		</div>
	);
}
