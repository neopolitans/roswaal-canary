/**
 * The graph's own settings, in the Inspector while nothing is selected.
 *
 * What the graph compiles to, its typechecking mode and its target were three
 * selects on the graph's floating tools. They are settings of the whole graph,
 * changed rarely and read often, which is what the Inspector is for: with no
 * node to describe, it describes the graph. The tools keep only what acts.
 */

import { type ReactNode, useState } from "react";

import type { OptimizeLevel, ScriptClass, Target, TypecheckMode } from "../core/schema.js";
import { PanelHead } from "./Cards.jsx";
import { cx } from "./cx.js";
import { Field } from "./InspectorSections.jsx";
import { Icon } from "./icons.jsx";
import { useNextLayout } from "./nextLayout.js";
import { AboutBox, AboutButton, Heading, Ident, SectionHead, useFold } from "./PanelParts.jsx";
import { useCompact } from "./Workspace.jsx";

export interface GraphSettingsProps {
	name: string;
	scriptClass: ScriptClass;
	target: Target;
	/** The project's target, which new graphs take: the 1.2.0 layout says only when this one differs. */
	projectTarget?: Target;
	typecheck: TypecheckMode;
	native: boolean;
	optimize: OptimizeLevel | undefined;
	/** The graph is being compiled and must not be edited. */
	locked: boolean;
	/** How many nodes it has, and how many functions, for a line of figures. */
	nodes: number;
	functions: number;
	onScriptClass: (value: ScriptClass) => void;
	onTarget: (value: Target) => void;
	onTypecheck: (value: TypecheckMode) => void;
	onNative: (value: boolean) => void;
	onOptimize: (value: OptimizeLevel | undefined) => void;
}

export function GraphSettings(props: GraphSettingsProps) {
	const lune = props.target === "lune";
	const next = useNextLayout();
	const touch = useCompact();
	const [about, setAbout] = useState(false);
	const differs = next && props.projectTarget !== undefined && props.target !== props.projectTarget;
	// Where the tag names the runtime, the kind does not say it again.
	const kind = differs
		? lune
			? "Luau file"
			: props.scriptClass
		: lune
			? "Lune"
			: `${props.scriptClass} · Roblox`;
	const figures = (
		<p className="graph-figures">
			<span>
				<b>{props.nodes}</b> {props.nodes === 1 ? "node" : "nodes"}
			</span>
			<span>
				<b>{props.functions}</b> {props.functions === 1 ? "function" : "functions"}
			</span>
		</p>
	);

	// 1.2.0: what the file rarely changes folds into Options. On a computer
	// only while Optimization and Compile mode are left as they came; on a
	// touch screen always, saying what they are. The runtime is one of them:
	// almost every graph shares the project's, so it is said only where one
	// differs, in the heading's tag and the fold's line.
	const optimizeSet = props.optimize !== undefined;
	const foldOptions = touch || (!optimizeSet && !props.native);

	const optimization = (
		<Field
			label="Optimization"
			hint="The --!optimize level the file declares. Default writes none."
		>
			<select
				className="tb"
				value={props.optimize ?? "default"}
				disabled={props.locked}
				onChange={(e) =>
					props.onOptimize(
						e.target.value === "default" ? undefined : (Number(e.target.value) as OptimizeLevel),
					)
				}
			>
				<option value="default">Default</option>
				<option value="0">0</option>
				<option value="1">1</option>
				<option value="2">2</option>
			</select>
		</Field>
	);
	const compileMode = (
		<Field
			label="Compile mode"
			hint="Native writes --!native: Roblox compiles the whole script to native code where it can. Interpreted writes nothing."
		>
			<select
				className="tb"
				value={props.native ? "native" : "interpreted"}
				disabled={props.locked}
				onChange={(e) => props.onNative(e.target.value === "native")}
			>
				<option value="interpreted">Default (Interpreted)</option>
				<option value="native">Native</option>
			</select>
		</Field>
	);

	if (next) {
		return (
			<div className={cx("inspector graph-settings", props.locked && "editing-locked")}>
				<PanelHead
					heading={
						<Heading
							name={props.name}
							kind={kind}
							color="var(--accent)"
							icon="document"
							tag={differs ? targetName(props.target) : undefined}
						/>
					}
				>
					<AboutButton
						open={about}
						onToggle={() => setAbout((was) => !was)}
						title="About this script"
					/>
				</PanelHead>
				<div className="inspector-body">
					{about && (
						<AboutBox note={kind}>
							{figures}
							<p className="about-text">
								Select a node for its settings. With nothing selected, these are the graph's.
							</p>
						</AboutBox>
					)}
					{!lune && <ScriptClassField {...props} />}
					<TypecheckField {...props} />
					{!foldOptions && optimization}
					{!foldOptions && compileMode}
					{!foldOptions && <RunsOnField {...props} />}
					{foldOptions && (
						<GraphOptions
							said={[
								{ label: "Optimization", value: optimizeSet ? String(props.optimize) : undefined },
								{ label: "Compile mode", value: props.native ? "Native" : undefined },
								{ label: "Runs on", value: differs ? targetName(props.target) : undefined },
							]}
						>
							{optimization}
							{compileMode}
							<RunsOnField {...props} />
						</GraphOptions>
					)}
				</div>
			</div>
		);
	}

	return (
		<div className={cx("inspector graph-settings", props.locked && "editing-locked")}>
			<PanelHead sub="Graph" />
			<div className="inspector-body">
				<Ident name={props.name} kind={kind} color="var(--accent)" icon="document" />
				{/* Lune has no script classes: every file is .luau, and a Module
				    Exports node is what makes one a module. */}
				{!lune && (
					<Field label="Script" hint="What this graph compiles to">
						<select
							className="tb"
							value={props.scriptClass}
							disabled={props.locked}
							onChange={(e) => props.onScriptClass(e.target.value as ScriptClass)}
						>
							<option>Script</option>
							<option>LocalScript</option>
							<option>ModuleScript</option>
						</select>
					</Field>
				)}
				<Field
					label="Type checking"
					hint="Which Luau typechecking mode the generated file declares. Default writes no mode line; the other two also annotate the types of generated locals."
				>
					<select
						className="tb"
						value={props.typecheck}
						disabled={props.locked}
						onChange={(e) => props.onTypecheck(e.target.value as TypecheckMode)}
					>
						<option value="default">Default</option>
						<option value="nonstrict">Nonstrict</option>
						<option value="strict">Strict</option>
					</select>
				</Field>
				<Field
					label="Optimization"
					hint="The --!optimize level the file declares. Default writes none."
				>
					<select
						className="tb"
						value={props.optimize ?? "default"}
						disabled={props.locked}
						onChange={(e) =>
							props.onOptimize(
								e.target.value === "default"
									? undefined
									: (Number(e.target.value) as OptimizeLevel),
							)
						}
					>
						<option value="default">Default</option>
						<option value="0">0</option>
						<option value="1">1</option>
						<option value="2">2</option>
					</select>
				</Field>
				<Field
					label="Compile mode"
					hint="Native writes --!native: Roblox compiles the whole script to native code where it can. Interpreted writes nothing."
				>
					<select
						className="tb"
						value={props.native ? "native" : "interpreted"}
						disabled={props.locked}
						onChange={(e) => props.onNative(e.target.value === "native")}
					>
						<option value="interpreted">Default (Interpreted)</option>
						<option value="native">Native</option>
					</select>
				</Field>
				<Field
					label="Target"
					hint={
						lune
							? "Compiles for Lune, which is experimental. Roblox-only nodes are errors here."
							: "Compiles for Roblox."
					}
				>
					<span className="target-pick">
						<select
							className={cx("tb doc-target", props.target)}
							value={props.target}
							disabled={props.locked}
							onChange={(e) => props.onTarget(e.target.value as Target)}
						>
							<option value="roblox">Roblox</option>
							<option value="lune">Lune</option>
						</select>
						{lune && <Icon name="warning" size={14} className="target-warn" />}
					</span>
				</Field>
				<p className="graph-figures">
					<span>
						<b>{props.nodes}</b> {props.nodes === 1 ? "node" : "nodes"}
					</span>
					<span>
						<b>{props.functions}</b> {props.functions === 1 ? "function" : "functions"}
					</span>
				</p>
				<p className="summary">
					Select a node for its settings. With nothing selected, these are the graph's.
				</p>
			</div>
		</div>
	);
}

function ScriptClassField(props: GraphSettingsProps) {
	return (
		<Field label="Script" hint="What this graph compiles to">
			<select
				className="tb"
				value={props.scriptClass}
				disabled={props.locked}
				onChange={(e) => props.onScriptClass(e.target.value as ScriptClass)}
			>
				<option>Script</option>
				<option>LocalScript</option>
				<option>ModuleScript</option>
			</select>
		</Field>
	);
}

function TypecheckField(props: GraphSettingsProps) {
	return (
		<Field
			label="Type checking"
			hint="Which Luau typechecking mode the generated file declares. Default writes no mode line; the other two also annotate the types of generated locals."
		>
			<select
				className="tb"
				value={props.typecheck}
				disabled={props.locked}
				onChange={(e) => props.onTypecheck(e.target.value as TypecheckMode)}
			>
				<option value="default">Default</option>
				<option value="nonstrict">Nonstrict</option>
				<option value="strict">Strict</option>
			</select>
		</Field>
	);
}

const targetName = (target: Target) => (target === "lune" ? "Lune" : "Roblox");

/**
 * The 1.2.0 layout's Target: what this graph runs on, in Options. The
 * project's is marked, as a graph that differs from it is the exception: a
 * Lune build script in a Roblox game, say.
 */
function RunsOnField(props: GraphSettingsProps) {
	const lune = props.target === "lune";
	const mark = (target: Target) =>
		`${targetName(target)}${props.projectTarget === target ? " (project)" : ""}`;
	return (
		<Field
			label="Runs on"
			hint={
				lune
					? "Compiles for Lune, which is experimental. Roblox-only nodes are errors here."
					: "Compiles for Roblox."
			}
		>
			<span className="target-pick">
				<select
					className={cx("tb doc-target", props.target)}
					value={props.target}
					disabled={props.locked}
					onChange={(e) => props.onTarget(e.target.value as Target)}
				>
					<option value="roblox">{mark("roblox")}</option>
					<option value="lune">{mark("lune")}</option>
				</select>
				{lune && <Icon name="warning" size={14} className="target-warn" />}
			</span>
		</Field>
	);
}

/** The 1.2.0 Options row for the graph's own settings. */
function GraphOptions({
	said,
	children,
}: {
	said: { label: string; value: string | undefined }[];
	children: ReactNode;
}) {
	const [open, toggle] = useFold(false);
	return (
		<div className="list-editor options-fold">
			<SectionHead title="Options" count={said.length} open={open} onToggle={toggle}>
				{!open && (
					<span className="options-said">
						{said.map(({ label, value }, i) => (
							<span key={label}>
								{i > 0 && " · "}
								{label}
								{value !== undefined && <b> {value}</b>}
							</span>
						))}
					</span>
				)}
			</SectionHead>
			{open && <div className="options-body">{children}</div>}
		</div>
	);
}
