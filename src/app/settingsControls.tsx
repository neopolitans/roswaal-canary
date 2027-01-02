/**
 * What each of the editor's own settings is set with, by its id: the project's
 * (`roswaal.json`) and this browser's. Where each stands, and what it says, is
 * not here: `settingsSorting.ts` and `settingWords.ts`.
 */

import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { LIVE_SYNC_PAUSES, liveSyncPause } from "../core/liveSync.js";
import {
	NAME_STYLE_LABELS,
	NAME_STYLES,
	type NameCategory,
	type NamingConfig,
	SAME_AS_VARIABLES,
} from "../core/naming.js";
import { PACKAGE_SYNC_PLACES } from "../core/packageSync.js";
import {
	INDENT_WIDTHS,
	type RoswaalConfig,
	type Target,
	writesConditionalBindings,
} from "../core/schema.js";
import { PLACE_EDITOR } from "../extensions/index.js";
import { PEN_WAYS, setColourPrefs, useColourPrefs, WHEELS } from "./colourPrefs.js";
import { useExtension } from "./extensionSettings.js";
import { Icon } from "./icons.jsx";
import { useKeyboardHere } from "./keyboardHere.js";
import { useMenuRows } from "./MenuRowSetting.jsx";
import { motionControl } from "./MotionSpeed.jsx";
import { hearsDevice, motionChoice, motionReduced } from "./motion.js";
import { floatPanel } from "./panels.js";
import {
	ACTION_LABEL_CHOICES,
	ACTION_ROW_CHOICES,
	AUTOSAVE_CHOICES,
	CLASS_GROUPS,
	CLASS_ICON_STYLES,
	DOCS_FONTS,
	FUNCTION_TAB_CHOICES,
	GRID_CONTRASTS,
	GRID_PATTERNS,
	OPEN_PROJECT_ON_CHOICES,
	type OpenProjectOn,
	PREVIEW_SCALE,
	type Preferences,
	SHOW_KEYS_CHOICES,
	WHEEL_CHOICES,
	WIRE_STYLES,
} from "./preferences.js";
import { StepSlider } from "./StepSlider.jsx";
import { changedConfig, changedPrefs, noteChanged } from "./settingsChanged.js";
import { type Control, choice, either, oneOf, onOff, SHOWN, segments } from "./settingsParts.jsx";
import { NEEDS_INSTALLED, sharesElsewhere, WHAT_IT_IS } from "./share/elsewhere.js";
import { GetRoswaal } from "./share/ShareAbout.jsx";

declare const __ROSWAAL_STATIC__: boolean;
/** Not in the website's build, nor what they ask. */
const ShareSwitch = __ROSWAAL_STATIC__
	? null
	: lazy(() => import("./share/ShareSettings.jsx").then((it) => ({ default: it.ShareSwitch })));
const ForgetTrust = __ROSWAAL_STATIC__
	? null
	: lazy(() => import("./share/ShareSettings.jsx").then((it) => ({ default: it.ForgetTrust })));

/** Whose settings are set, and how: `SettingsPanel`'s own props. */
export interface Setters {
	/** The project's, absent where none is open. */
	config?: RoswaalConfig;
	/** Patches `roswaal.json`. Writes through the daemon, so it can fail. */
	onConfig?: (patch: Partial<RoswaalConfig>) => void;
	prefs: Preferences;
	onPrefs: (patch: Partial<Preferences>) => void;
}

/** Null for one that is not there now: how many spaces, with tabs. */
export type Controls = Readonly<Record<string, Control | null>>;

export function useControls({ config, onConfig, prefs, onPrefs: write }: Setters): Controls {
	const onPrefs = (patch: Partial<Preferences>) => {
		changedPrefs(prefs, patch).forEach((id) => noteChanged(id));
		write(patch);
	};
	return {
		...useOwnControls({ prefs, onPrefs }),
		...(config && onConfig
			? projectControls({
					config,
					onConfig: (patch) => {
						changedConfig(config, patch).forEach((id) => noteChanged(id));
						onConfig(patch);
					},
				})
			: {}),
	};
}

type Own = Pick<Setters, "prefs" | "onPrefs">;

/** The window's: how it opens, looks and moves, and its keys. */
function shellControls({ prefs, onPrefs, keyed }: Own & { keyed: boolean }): Controls {
	return {
		nextLayout: onOff(prefs.nextLayout, (nextLayout) =>
			onPrefs({ nextLayout, layoutChosen: true }),
		),
		lessMotion: {
			...onOff(prefs.lessMotion ?? motionReduced(), (less) =>
				onPrefs({ lessMotion: motionChoice(less) }),
			),
			help:
				prefs.lessMotion === null
					? "Tools and panels are in their place at once. Follows your device until you choose otherwise."
					: undefined,
			changed: prefs.lessMotion !== null,
			onReset: () => onPrefs({ lessMotion: null }),
			resetTitle: "Follow your device",
		},
		motionSpeed: motionControl("motionSpeed", { prefs, onPrefs }),
		overshoot: motionControl("overshoot", { prefs, onPrefs }),
		showKeys: keyed
			? choice(SHOW_KEYS_CHOICES, prefs.showKeys, (showKeys) => onPrefs({ showKeys }))
			: null,
		showKeysSide:
			keyed && prefs.showKeys !== "off"
				? either(["Left", "Right"], prefs.showKeysSide === "left", (left) =>
						onPrefs({ showKeysSide: left ? "left" : "right" }),
					)
				: null,
		autosaveMs: oneOf(
			AUTOSAVE_CHOICES.map(({ ms, label }) => ({ value: ms, label })),
			prefs.autosaveMs,
			(autosaveMs) => onPrefs({ autosaveMs }),
		),
		variablesFloat: either(
			["Docked", "Window"],
			!prefs.layout.panels.variables.floating,
			(docked) => onPrefs({ layout: floatPanel(prefs.layout, "variables", !docked) }),
		),
		barPanelButtons: onOff(
			prefs.barPanelButtons,
			(barPanelButtons) => onPrefs({ barPanelButtons }),
			SHOWN,
		),
		functionTabs: {
			...choice(FUNCTION_TAB_CHOICES, prefs.functionTabs, (functionTabs) =>
				onPrefs({ functionTabs }),
			),
			help: undefined,
		},
		actionLabels: choice(
			ACTION_LABEL_CHOICES,
			prefs.actionLabels,
			(actionLabels) => onPrefs({ actionLabels }),
			false,
		),
		actionRow: choice(
			ACTION_ROW_CHOICES,
			prefs.actionRow,
			(actionRow) => onPrefs({ actionRow }),
			false,
		),
		classIcons: choice(
			CLASS_ICON_STYLES,
			prefs.classIcons,
			(classIcons) => onPrefs({ classIcons }),
			false,
		),
		classGroups: choice(
			CLASS_GROUPS,
			prefs.classGroups,
			(classGroups) => onPrefs({ classGroups }),
			false,
		),
		showLastProject: onOff(prefs.showLastProject, (showLastProject) =>
			onPrefs({ showLastProject }),
		),
		openProjectOn: {
			...oneOf<OpenProjectOn>(OPEN_PROJECT_ON_CHOICES, prefs.openProjectOn, (openProjectOn) =>
				onPrefs({ openProjectOn }),
			),
			help: OPEN_PROJECT_ON_CHOICES.find((c) => c.value === prefs.openProjectOn)?.what,
		},
	};
}

/** Graphs', and the nodes in them. */
function graphControls({ prefs, onPrefs }: Own): Controls {
	return {
		gridPattern: choice(GRID_PATTERNS, prefs.gridPattern, (gridPattern) =>
			onPrefs({ gridPattern }),
		),
		gridContrast: choice(GRID_CONTRASTS, prefs.gridContrast, (gridContrast) =>
			onPrefs({ gridContrast }),
		),
		wireStyle: choice(WIRE_STYLES, prefs.wireStyle, (wireStyle) => onPrefs({ wireStyle })),
		underpassShown: {
			...either(["Dashed", "Hidden"], prefs.underpassShown, (underpassShown) =>
				onPrefs({ underpassShown }),
			),
			help: prefs.underpassShown ? "Shown faint and dashed." : "Hidden where a node covers them.",
		},
		roundedNodes: either(["Rounded", "Square"], prefs.roundedNodes, (roundedNodes) =>
			onPrefs({ roundedNodes }),
		),
		wheel: choice(WHEEL_CHOICES, prefs.wheel, (wheel) => onPrefs({ wheel })),
		flipOrbitX: onOff(prefs.flipOrbitX, (flipOrbitX) => onPrefs({ flipOrbitX })),
		flipOrbitY: onOff(prefs.flipOrbitY, (flipOrbitY) => onPrefs({ flipOrbitY })),
		wideNodes: either(["Shorten", "Widen"], !prefs.wideNodes, (shorten) =>
			onPrefs({ wideNodes: !shorten }),
		),
		nodeClassIcons: onOff(
			prefs.nodeClassIcons,
			(nodeClassIcons) => onPrefs({ nodeClassIcons }),
			SHOWN,
		),
		pickerClassIcons: onOff(
			prefs.pickerClassIcons,
			(pickerClassIcons) => onPrefs({ pickerClassIcons }),
			SHOWN,
		),
		logicParens: either(["None", "Brackets"], !prefs.logicParens, (none) =>
			onPrefs({ logicParens: !none }),
		),
		castNames: either(["::", "Name"], !prefs.castNames, (sign) => onPrefs({ castNames: !sign })),
		concatInterpolate: either(["With ..", "As `{text}`"], !prefs.concatInterpolate, (dots) =>
			onPrefs({ concatInterpolate: !dots }),
		),
	};
}

/** This browser's. */
function useOwnControls({ prefs, onPrefs }: Own): Controls {
	// Drawn again as the device's own setting changes, which Reduced UX Animations follows.
	useSyncExternalStore(hearsDevice, motionReduced);
	const keyed = useKeyboardHere();
	const { prefs: colour } = useColourPrefs();
	const rows = useMenuRows({ prefs, onPrefs });
	const place = useExtension(PLACE_EDITOR);
	const named = <T extends string>(all: readonly (readonly [T, string])[]) =>
		all.map(([value, label]) => ({ value, label }));
	return {
		...shellControls({ prefs, onPrefs, keyed }),
		...rows,
		...graphControls({ prefs, onPrefs }),
		modifyDataModel: onOff(prefs.modifyDataModel, (modifyDataModel) =>
			onPrefs({ modifyDataModel }),
		),
		numberRepeatedNames: onOff(prefs.numberRepeatedNames, (numberRepeatedNames) =>
			onPrefs({ numberRepeatedNames }),
		),
		askBeforeDelete: onOff(prefs.askBeforeDelete, (askBeforeDelete) =>
			onPrefs({ askBeforeDelete }),
		),
		fastExport: onOff(prefs.fastExport, (fastExport) => onPrefs({ fastExport })),
		roswaalObjects: onOff(prefs.roswaalObjects, (roswaalObjects) => onPrefs({ roswaalObjects })),
		sketchbookEffect: onOff(
			prefs.sketchbookEffect && prefs.roswaalObjects,
			(sketchbookEffect) => onPrefs({ sketchbookEffect }),
			undefined,
			!prefs.roswaalObjects,
		),
		capture: onOff(prefs.capture, (capture) => onPrefs({ capture })),
		previewGlobalWind: onOff(prefs.previewGlobalWind, (previewGlobalWind) =>
			onPrefs({ previewGlobalWind }),
		),
		shareView: sharesElsewhere()
			? {
					help: WHAT_IT_IS,
					detail: undefined,
					control: (
						<span className="share-needs">
							{NEEDS_INSTALLED}
							<GetRoswaal />
						</span>
					),
				}
			: ShareSwitch && {
					control: (
						<Suspense>
							<ShareSwitch />
						</Suspense>
					),
				},
		shareTrust: ForgetTrust && {
			control: (
				<Suspense>
					<ForgetTrust />
				</Suspense>
			),
		},
		docsFont: choice(DOCS_FONTS, prefs.docsFont, (docsFont) => onPrefs({ docsFont })),
		docsPreviewScale: {
			control: (
				<StepSlider<number>
					label="Picture size"
					stops={PICTURE_SIZES}
					value={prefs.docsPreviewScale}
					onChange={(docsPreviewScale) => onPrefs({ docsPreviewScale })}
				/>
			),
		},
		colourWheel: oneOf(
			named(WHEELS),
			colour.wheel,
			(wheel) => {
				setColourPrefs({ wheel });
				noteChanged("colourWheel");
			},
			"Colour wheel",
		),
		colourPencil: oneOf(
			named(PEN_WAYS),
			colour.pen,
			(pen) => {
				setColourPrefs({ pen });
				noteChanged("colourPencil");
			},
			"Pencil",
		),
		// Off, a place opens as its instances alone: kept as its switch was.
		placeEditor: onOff(place.on, (on) => {
			place.setOn(on);
			noteChanged("placeEditor");
		}),
	};
}

const PICTURE_SIZES = Array.from(
	{ length: Math.round((PREVIEW_SCALE.max - PREVIEW_SCALE.min) / PREVIEW_SCALE.step) + 1 },
	(_, i) => {
		const value = PREVIEW_SCALE.min + i * PREVIEW_SCALE.step;
		return { value, text: `${Math.round(value * 100)}%` };
	},
);

/** What a page of the project's settings goes by. */
interface ProjectProps {
	config: RoswaalConfig;
	onConfig: (patch: Partial<RoswaalConfig>) => void;
}

/** The project's: `roswaal.json`. */
function projectControls({ config, onConfig }: ProjectProps): Controls {
	const syntax = writesConditionalBindings(config);
	const spaces = config.indentStyle === "space";
	const kept = config.export ?? {};
	const keep = (patch: Partial<NonNullable<RoswaalConfig["export"]>>) =>
		onConfig({ export: stated({ ...kept, ...patch }) });
	return {
		target: oneOf<Target>(
			[
				{ value: "roblox", label: "Roblox" },
				{ value: "lune", label: "Lune (experimental)" },
			],
			config.target,
			(target) => onConfig({ target }),
		),
		sourceDir: {
			control: (
				<TextSetting value={config.sourceDir} onCommit={(v) => onConfig({ sourceDir: v })} />
			),
		},
		outDir: {
			control: <TextSetting value={config.outDir} onCommit={(v) => onConfig({ outDir: v })} />,
		},
		compileMode: segments([
			["Manual", config.compileMode === "manual", () => onConfig({ compileMode: "manual" })],
			["Dynamic", config.compileMode === "hot", () => onConfig({ compileMode: "hot" })],
		]),
		format: onOff(config.format, (format) => onConfig({ format })),
		comments: onOff(config.comments, (comments) => onConfig({ comments })),
		castsByHierarchy: onOff(config.castsByHierarchy === true, (castsByHierarchy) =>
			onConfig({ castsByHierarchy }),
		),
		liveSync: {
			...onOff(config.liveSync === true, (liveSync) => onConfig({ liveSync })),
			after: config.liveSync && (
				<div className="settings-warn" role="note">
					The graph changes with no preview. Undo from the graph.
				</div>
			),
		},
		liveSyncPauseMs: {
			control: (
				<StepSlider
					label="Wait before applying"
					disabled={!config.liveSync}
					stops={LIVE_SYNC_PAUSES.map((ms) => ({ value: ms, text: `${ms / 1000} s` }))}
					value={liveSyncPause(config)}
					onChange={(ms) => onConfig({ liveSyncPauseMs: ms })}
				/>
			),
		},
		liveSyncLarge: onOff(
			config.liveSyncLarge === true,
			(liveSyncLarge) => onConfig({ liveSyncLarge }),
			["Apply them too", "Ask first"],
			!config.liveSync,
		),
		...namingControls({ config, onConfig }),
		indentStyle: either(["Tab", "Spaces"], !spaces, (tab) =>
			onConfig({ indentStyle: tab ? "tab" : "space" }),
		),
		indentWidth: spaces
			? oneOf(
					INDENT_WIDTHS.map((width) => ({ value: width, label: String(width) })),
					config.indentWidth,
					(indentWidth) => onConfig({ indentWidth }),
				)
			: null,
		packagesShared: packages("shared", { config, onConfig }),
		packagesServer: packages("server", { config, onConfig }),
		packagesDev: packages("dev", { config, onConfig }),
		flattenEmptyScripts: onOff(config.flattenEmptyScripts === true, (flattenEmptyScripts) =>
			onConfig({ flattenEmptyScripts }),
		),
		conditionalBindings: onOff(syntax, (conditionalBindings) => onConfig({ conditionalBindings })),
		// What the Export menu starts with: the same choices it keeps when "Start with
		// these choices for this project" is ticked, so they are not only in the menu.
		exportShape: either(["Project (.zip)", "Place only"], (kept.shape ?? "zip") === "zip", (zip) =>
			keep({ shape: zip ? "zip" : "place" }),
		),
		exportCompile: either(
			["Compile first", "Export as it is"],
			kept.compileFirst ?? true,
			(compileFirst) => keep({ compileFirst }),
		),
		exportScripts: either(["Add scripts", "Leave as it is"], kept.modify ?? true, (modify) =>
			keep({ modify }),
		),
		exportTrim: either(["Keep", "Trim"], !(kept.trim ?? false), (whole) =>
			keep({ trim: whole ? undefined : true }),
		),
		exportSketches: segments([
			["Leave out", !kept.sketches, () => keep({ sketches: undefined })],
			["All Layers", kept.sketches === "all", () => keep({ sketches: "all" })],
			["Layers Shown", kept.sketches === "shown", () => keep({ sketches: "shown" })],
		]),
		exportSketchNotes: kept.sketches
			? onOff(kept.sketchNotes ?? true, (on) => keep({ sketchNotes: on ? undefined : false }))
			: null,
		exportSketchEdge: kept.sketches
			? onOff(
					kept.sketchEdge ?? false,
					(on) => keep({ sketchEdge: on ? true : undefined }),
					undefined,
					kept.sketchNotes === false,
				)
			: null,
		exportFormat: segments([
			["Same as now", kept.format === undefined, () => keep({ format: undefined })],
			[".rbxl", kept.format === "rbxl", () => keep({ format: "rbxl" })],
			[".rbxlx (older)", kept.format === "rbxlx", () => keep({ format: "rbxlx" })],
		]),
		nodePaths: {
			control: (
				<PathList paths={config.nodePaths} onChange={(nodePaths) => onConfig({ nodePaths })} />
			),
		},
	};
}

/** `values` without those undefined: what is left as it comes is not in the project's file. */
function stated<T extends object>(values: T): T {
	return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T;
}

/**
 * Naming conventions (GitHub issue #1): the case each kind of name takes as
 * it is entered. Every style As typed, nothing changes.
 */
function namingControls({ config, onConfig }: ProjectProps) {
	const naming = config.naming ?? {};
	const set = (patch: Partial<NamingConfig>) =>
		onConfig({ naming: stated({ ...naming, ...patch }) });
	const styled = (key: NameCategory, label: string): Control => {
		// As typed, or Same as Variables, is left out of the file.
		const follows = key === "parameters" || key === "loopVariables";
		const own = follows ? SAME_AS_VARIABLES : "asTyped";
		return oneOf<string>(
			[
				...(follows ? [{ value: SAME_AS_VARIABLES, label: "Same as Variables" }] : []),
				...NAME_STYLES.map((style) => ({ value: style, label: NAME_STYLE_LABELS[style] })),
			],
			naming[key] ?? own,
			(chosen) => set({ [key]: chosen === own ? undefined : chosen }),
			label,
		);
	};
	return {
		constants: styled("constants", "Constants"),
		services: styled("services", "Services"),
		modules: styled("modules", "Modules"),
		variables: styled("variables", "Variables"),
		functions: styled("functions", "Functions"),
		parameters: styled("parameters", "Parameters"),
		loopVariables: styled("loopVariables", "Loop variables"),
		flowConstants: onOff(
			naming.flowConstants === true,
			(on) => set({ flowConstants: on ? true : undefined }),
			["Like constants", "Like variables"],
		),
	};
}

/**
 * A text setting that commits on blur or Enter, not per keystroke.
 *
 * Every one of these writes `roswaal.json` through the daemon, and typing
 * `src` into the output directory would otherwise write the file three times —
 * once for `s`, once for `sr`, once for the answer — with a recompile behind
 * each. Escape puts the field back rather than leaving a half-typed path
 * looking like it was accepted.
 */
function TextSetting({
	value,
	placeholder,
	onCommit,
}: {
	value: string;
	placeholder?: string;
	onCommit: (value: string) => void;
}) {
	const [draft, setDraft] = useState(value);
	useEffect(() => setDraft(value), [value]);

	const commit = () => {
		const next = draft.trim();
		if (next !== value) onCommit(next);
		else setDraft(value);
	};

	return (
		<input
			className="tb"
			value={draft}
			placeholder={placeholder}
			spellCheck={false}
			onChange={(e) => setDraft(e.target.value)}
			onBlur={commit}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					e.currentTarget.blur();
				}
				if (e.key === "Escape") {
					e.preventDefault();
					setDraft(value);
					e.currentTarget.blur();
				}
			}}
		/>
	);
}

/** The node-path list: rows of directories, with the last row adding one. */
function PathList({ paths, onChange }: { paths: string[]; onChange: (paths: string[]) => void }) {
	const [adding, setAdding] = useState("");

	return (
		<div className="path-list">
			{paths.map((p, i) => (
				<div className="path-row" key={`${p}-${i}`}>
					<TextSetting
						value={p}
						onCommit={(v) => {
							const next = [...paths];
							if (v === "") next.splice(i, 1);
							else next[i] = v;
							onChange(next);
						}}
					/>
					<button
						className="tb"
						title="Stop scanning this directory. The pack itself is not touched."
						onClick={() => onChange(paths.filter((_, j) => j !== i))}
					>
						<Icon name="close" size={14} />
					</button>
				</div>
			))}
			<div className="path-row">
				<input
					className="tb"
					value={adding}
					placeholder="Add a directory…"
					spellCheck={false}
					onChange={(e) => setAdding(e.target.value)}
					onKeyDown={(e) => {
						if (e.key !== "Enter") return;
						e.preventDefault();
						const v = adding.trim();
						if (v === "" || paths.includes(v)) return;
						onChange([...paths, v]);
						setAdding("");
					}}
				/>
				<button
					className="tb"
					disabled={adding.trim() === "" || paths.includes(adding.trim())}
					onClick={() => {
						onChange([...paths, adding.trim()]);
						setAdding("");
					}}
				>
					Add
				</button>
			</div>
		</div>
	);
}

/** Each Wally realm, and the folder its packages are in. */
const PACKAGE_REALMS = {
	shared: "Packages",
	server: "ServerPackages",
	dev: "DevPackages",
} as const;

function packages(realm: keyof typeof PACKAGE_REALMS, { config, onConfig }: ProjectProps): Control {
	return {
		control: (
			<PackageSyncField
				folder={PACKAGE_REALMS[realm]}
				value={config.packageSync?.[realm]}
				onChange={(at) => {
					const next = { ...(config.packageSync ?? {}) };
					if (at) next[realm] = at;
					else delete next[realm];
					onConfig({ packageSync: next });
				}}
			/>
		),
	};
}

/**
 * Where one Wally realm's folder is kept synced in the served map: off, one
 * of the usual services, or a DataModel path typed in.
 */
function PackageSyncField({
	folder,
	value,
	onChange,
}: {
	folder: string;
	value: string | undefined;
	onChange: (at: string | null) => void;
}) {
	const presets = PACKAGE_SYNC_PLACES.map((service) => `${service}.${folder}`);
	const custom = value !== undefined && !presets.includes(value);
	const [draft, setDraft] = useState(value ?? "");
	const [typing, setTyping] = useState(custom);
	const parts = draft.split(".").map((part) => part.trim());
	const valid = parts.length >= 2 && parts.every(Boolean);
	return (
		<span className="package-sync-field">
			<select
				className="tb"
				value={typing || custom ? "custom" : (value ?? "")}
				onChange={(e) => {
					const picked = e.target.value;
					if (picked === "custom") {
						setTyping(true);
						setDraft(value ?? `ReplicatedStorage.${folder}`);
						return;
					}
					setTyping(false);
					onChange(picked === "" ? null : picked);
				}}
			>
				<option value="">Off</option>
				{presets.map((at) => (
					<option key={at} value={at}>
						{at.replace(/\./g, " › ")}
					</option>
				))}
				<option value="custom">Somewhere else…</option>
			</select>
			{(typing || custom) && (
				<input
					className={valid ? "tb" : "tb invalid"}
					aria-label={`Where ${folder}/ is kept`}
					placeholder="ReplicatedStorage.Shared.Packages"
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
					onBlur={() => valid && draft !== value && onChange(parts.join("."))}
					onKeyDown={(e) => {
						if (e.key === "Enter" && valid) onChange(parts.join("."));
					}}
				/>
			)}
		</span>
	);
}
