/**
 * Node inspector.
 *
 * Most nodes need nothing here — their inputs are edited on the node itself.
 * It exists for the handful whose *shape* is data: function signatures, module
 * exports, connect handler parameters. Those cannot be expressed as pins
 * because the pins are what they define.
 *
 * This file is the panel: which node, its heading, summary and label. What
 * each kind of node shows below that is `InspectorSections.tsx`.
 */

import { useState } from "react";

import { FUNCTION_NODES } from "../core/nodes/flow.js";
import { nodeTitle, type Registry } from "../core/nodes/index.js";
import { ownTable } from "../core/ownTable.js";
import type { Comment, GraphNode, NodeDef, NodeScript } from "../core/schema.js";
import { PanelHead } from "./Cards.jsx";
import { hexOfRgb, type Rgb, rgbOfHexText } from "./colourMath.js";
import { cx } from "./cx.js";
import { DocCommentInspector } from "./DocCommentInspector.jsx";
import { useEditBurst } from "./editBurst.js";
import { renameNode, updateComment } from "./edits.js";
import { InlineText } from "./InlineText.jsx";
import { Field, InspectorSections } from "./InspectorSections.jsx";
import { Icon, type IconName } from "./icons.jsx";
import { useNextLayout } from "./nextLayout.js";
import { AboutBox, AboutButton, Heading, Ident } from "./PanelParts.jsx";
import { ColourEdit, PickColour } from "./PickColour.jsx";
import { pageHref, pageTarget } from "./pages.js";
import { COMMENT_COLORS, COMMENT_DEFAULT_COLOR, commentColor, nodeColor } from "./palette.js";
import { store } from "./store.js";

/**
 * Abbreviations whose full stop is not the end of a sentence.
 *
 * One `e.g.` in the whole library today, which is exactly the sort of thing
 * that is fine until the day somebody writes another and the panel starts
 * truncating a node's description to four words.
 */
const NOT_A_FULL_STOP = /(?:\be\.g|\bi\.e|\betc|\bvs|\bcf|\bapprox)\.$/i;

/**
 * The opening of a node's summary, short enough for a side panel.
 *
 * Summaries are written for the reference page, where a paragraph is right —
 * what the node does, when to reach for it, what it refuses. Beside the graph
 * that paragraph is a wall, and the rest of it is one click away.
 *
 * **Sentences until it has said something, rather than one sentence.** Plenty
 * of summaries open with a label instead of a description — "Escape hatch.",
 * "if / else.", "By name." — and stopping at the first full stop would put
 * those in the panel alone, which is worse than the wall. So it keeps taking
 * sentences until what it has is long enough to be a description.
 *
 * Splitting prose into sentences is famously not solvable in general. This has
 * to be right only about what occurs here: abbreviations, and full stops inside
 * code spans — `Vector3.new` must not end a sentence, and a stop between
 * backticks is never a boundary.
 */
const ENOUGH_SAID = 45;

export function briefSummary(text: string): string {
	const boundaries = /[.!?](?=\s)/g;
	let match: RegExpExecArray | null;
	while ((match = boundaries.exec(text)) !== null) {
		const upto = text.slice(0, match.index + 1);
		if (NOT_A_FULL_STOP.test(upto)) continue;
		// An odd number of backticks means the stop is inside a code span.
		if ((upto.match(/`/g) ?? []).length % 2 === 1) continue;
		// And inside bold, which the panel draws as bold and must not cut open.
		if ((upto.match(/\*\*/g) ?? []).length % 2 === 1) continue;
		if (upto.length >= ENOUGH_SAID) return upto;
	}
	return text;
}

/**
 * Where a node's page lives in the docs: a hash route under the daemon, its
 * own file on the website. Written out by hand, this sent the website's
 * button to the landing page.
 */
function docsHref(nodeId: string): string {
	return pageHref("docs", encodeURIComponent(`node/${nodeId}`));
}

/** The glyph in a node's badge, by what the node is about. */
const CATEGORY_ICON: Record<string, IconName> = ownTable({
	Engine: "instance",
	"Engine Types": "instance",
	Instances: "instance",
	Players: "instance",
	"Z-Up Conversions": "instance",
	Modules: "document",
	Tables: "layout",
	Networking: "external",
	Debug: "terminal",
	Lune: "codeFile",
});

function badgeIcon(def: NodeDef): IconName {
	if (FUNCTION_NODES.has(def.id)) return "function";
	return CATEGORY_ICON[def.category] ?? "graph";
}

/** A node's kind: its category, and Pure when it has no exec pins. */
function nodeKind(def: NodeDef): string {
	return def.pure ? `${def.category} · Pure` : def.category;
}

export interface InspectorProps {
	/**
	 * The graph is being compiled and refuses edits. The store is what actually
	 * refuses them -- see `EditorState.locked` -- so this exists so the panel
	 * does not sit there looking like it accepted one.
	 */
	locked?: boolean;
	script: NodeScript;
	registry: Registry;
	selection: ReadonlySet<string>;
}

export function Inspector({ script, registry, selection, locked }: InspectorProps) {
	const next = useNextLayout();
	if (selection.size !== 1) return null;
	const id = [...selection][0];
	const comment = script.comments.find((c) => c.id === id);
	if (comment?.doc) {
		return (
			<DocCommentInspector comment={comment} script={script} registry={registry} locked={locked} />
		);
	}
	if (comment) return <CommentInspector comment={comment} locked={locked} />;
	const node = script.nodes.find((n) => n.id === id);
	if (!node) return null;
	const def = registry.get(node.def);
	if (!def) return null;
	if (next)
		return <NodeInspector key={node.id} node={node} def={def} script={script} locked={locked} />;

	return (
		<div className={cx("inspector", locked && "editing-locked")}>
			<PanelHead sub="Node" />
			<div className="inspector-body">
				<Ident name={def.title} kind={nodeKind(def)} color={nodeColor(def)} icon={badgeIcon(def)}>
					{/* Named window, so it reuses the docs the toolbar opens rather
					    than stacking up a tab per node. */}
					<a
						className="tb icon-only ident-docs"
						href={docsHref(def.id)}
						target={pageTarget("docs")}
						title="See docs page"
						aria-label={`${def.title} in the docs`}
					>
						<Icon name="help" size={16} />
					</a>
				</Ident>
				{def.summary && (
					<p className="summary">
						<InlineText text={briefSummary(def.summary)} />
					</p>
				)}

				<LabelField node={node} def={def} />

				<InspectorSections node={node} def={def} script={script} />
			</div>
		</div>
	);
}

/**
 * One node, in the 1.2.0 layout: the node as the heading, with its label as
 * the name and a pencil beside it; (?) folds the description and the docs
 * open; then only its settings. Keyed by node, so About closes on the next.
 */
function NodeInspector({
	node,
	def,
	script,
	locked,
}: {
	node: GraphNode;
	def: NodeDef;
	script: NodeScript;
	locked?: boolean;
}) {
	const [about, setAbout] = useState(false);
	const typing = useEditBurst();
	const color = nodeColor(def);
	return (
		<div className={cx("inspector", locked && "editing-locked")}>
			<PanelHead
				heading={
					<Heading
						name={node.label || def.title}
						kind={node.label ? def.title : nodeKind(def)}
						color={color}
						icon={badgeIcon(def)}
						rename={{
							value: node.label ?? "",
							placeholder: nodeTitle(def, node),
							disabled: locked,
							onChange: (value) => typing.edit((s) => renameNode(s, node.id, value)),
						}}
					/>
				}
			>
				<AboutButton
					open={about}
					onToggle={() => setAbout((was) => !was)}
					title="About this node"
				/>
			</PanelHead>
			<div className="inspector-body">
				{about && (
					<AboutBox color={color} docs={{ href: docsHref(def.id), target: pageTarget("docs") }}>
						{def.summary && (
							<p className="about-text">
								<InlineText text={def.summary} />
							</p>
						)}
					</AboutBox>
				)}
				<InspectorSections node={node} def={def} script={script} />
			</div>
		</div>
	);
}

/**
 * The node's label.
 *
 * The placeholder is what the node is called *now*, which for a named node is
 * its function or variable name rather than the definition's title — so an
 * empty field reads as "this is already fine" instead of as a suggestion to
 * type the name a second time.
 */
export function LabelField({ node, def }: { node: GraphNode; def: NodeDef }) {
	const typing = useEditBurst();
	const placeholder = nodeTitle(def, node);
	return (
		// Under its heading at the panel's width for every node. Deciding by the
		// name's length put Construct's under its heading and Enum Item's beside
		// it, so the panel's first field moved from one node to the next; and a
		// long name, `CFrame.fromEulerAnglesXYZ`, is not cut off in half a row.
		<Field label="Label" className="field--stacked">
			<input
				className="tb"
				placeholder={placeholder}
				title={node.label ? undefined : placeholder}
				value={node.label ?? ""}
				onChange={(e) => typing.edit((s) => renameNode(s, node.id, e.target.value))}
				{...typing.field}
			/>
		</Field>
	);
}

/**
 * A selected comment.
 *
 * The panel had nothing for one, which was fine while a comment was a box with
 * text in it — the text is edited on the canvas, where it is read. A colour is
 * different: it is a property of the comment with nowhere on the comment to put
 * it, which is exactly what this panel is for.
 *
 * The heading is the comment's own colour rather than a category's, because a
 * comment has no category and the swatch is the thing being edited.
 */
const COMMENT_SWATCHES = {
	label: "Comments",
	colours: COMMENT_COLORS.map(({ hex }) => rgbOfHexText(hex) as Rgb),
};

function CommentInspector({ comment, locked }: { comment: Comment; locked?: boolean }) {
	const current = comment.color ?? COMMENT_DEFAULT_COLOR;
	const set = (color: string | undefined) =>
		store.edit((s) => updateComment(s, comment.id, { color }));

	const [picking] = useState(() => new ColourEdit());
	const coloured = (rgb: Rgb) => (s: NodeScript) => {
		const hex = hexOfRgb(rgb).slice(1);
		return updateComment(s, comment.id, {
			color: hex === COMMENT_DEFAULT_COLOR ? undefined : hex,
		});
	};

	const next = useNextLayout();
	const ident = {
		name: "Comment",
		kind: "On the canvas",
		color: commentColor(comment.color),
		icon: "rename",
	} as const;

	return (
		<div className={cx("inspector", locked && "editing-locked")}>
			{next ? <PanelHead heading={<Heading {...ident} />} /> : <PanelHead sub="Comment" />}
			<div className="inspector-body">
				{!next && <Ident {...ident} />}
				<p className="summary">
					A note on the canvas. Double-click its header to write in it; drag it to take what it
					encloses with it.
				</p>

				<Field
					label="Colour"
					hint="Two comments the same colour are saying they are about the same thing, which is why this is a short list rather than a picker."
				>
					<div className="swatches">
						{COMMENT_COLORS.map((choice) => (
							<button
								key={choice.hex}
								className={cx("swatch", choice.hex === current && "on")}
								style={{ background: `#${choice.hex}` }}
								title={choice.name}
								aria-label={choice.name}
								aria-pressed={choice.hex === current}
								onClick={() => set(choice.hex === COMMENT_DEFAULT_COLOR ? undefined : choice.hex)}
							/>
						))}
					</div>
				</Field>

				<Field label="Another">
					<PickColour
						label="Comment"
						value={rgbOfHexText(current) ?? [0, 0, 0]}
						disabled={locked}
						swatches={COMMENT_SWATCHES}
						onShow={(rgb) => picking.show(coloured(rgb))}
						onPick={(rgb) => picking.done(coloured(rgb))}
						onCancel={() => picking.cancel()}
					/>
				</Field>

				<label
					className="check-row"
					title="Realign moves this comment and what it holds as one block, with what it holds where you put it."
				>
					<input
						type="checkbox"
						checked={comment.preserve === true}
						disabled={locked}
						onChange={(e) =>
							store.edit((s) =>
								updateComment(s, comment.id, { preserve: e.target.checked ? true : undefined }),
							)
						}
					/>
					<span>Preserve nodes on Realign</span>
				</label>
			</div>
		</div>
	);
}
