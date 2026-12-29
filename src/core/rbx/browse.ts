/**
 * A place as the DataModel browser shows it: the tree in one compact answer,
 * and one instance's properties as text when it is picked.
 *
 * The editor never parses a place itself. The host does, once per version of
 * the file, and answers with names and classes; properties are formatted here
 * on request, so a place of ten thousand parts costs a list of names up front
 * and nothing more.
 */

import { ownTable } from "../ownTable.js";
import { ENGINE, type EngineProperty, findProperty } from "../robloxEngine.js";
import { autoAdornee } from "./adornee.js";
import { attributeEdit, attributeEntries } from "./attributes.js";
import { defaultsOf } from "./classDefaults.js";
import {
	type AssetContentMapValue,
	type ContentValue,
	defaultCamera,
	type FontValue,
	type PhysicalValue,
	type Prop,
	type RbxDocument,
	type RbxInstance,
	SCRIPT_CLASSES,
	text,
} from "./dom.js";
import {
	editFor,
	type MaterialVariantChoice,
	orientationOf,
	type PropertyEdit,
	unstoredValue,
} from "./edit.js";
import { isFlowModel } from "./flowMark.js";
import { isModel, scaleOf } from "./frames.js";
import { SCALE_FACTOR } from "./modelScale.js";
import {
	drawnCloudLayers,
	drawnEffects,
	drawnInstead,
	isRoswaalEffect,
	type PlaceClouds,
	type PlaceWater,
	placeClouds,
	placeWater,
	styleHostDrawn,
} from "./roswaalDrawn.js";
import {
	CLOUD_STYLE_HOSTS,
	ROSWAAL_CLASSES,
	type RoswaalValue,
	roswaalHolder,
	roswaalObject,
} from "./roswaalObjects.js";
import { isSketchFolder } from "./sketchFolder.js";

/** Enum.FontWeight's names, by value. */
const FONT_WEIGHTS: Record<number, string> = {
	100: "Thin",
	200: "Extra Light",
	300: "Light",
	400: "Regular",
	500: "Medium",
	600: "Semi Bold",
	700: "Bold",
	800: "Extra Bold",
	900: "Heavy",
};

/**
 * The tree, depth first: each node is `[class, name, parent, flags]`, the
 * class an index into `classes`, the parent an index into `nodes` or -1.
 * Children follow the Explorer: services in its order, everything else by name.
 */
export interface PlaceOutline {
	classes: string[];
	nodes: [number, string, number, number][];
	/**
	 * The Roswaal objects among `nodes` (`roswaalObjects.ts`): each one's
	 * index, and the `RoswaalClass` it names, empty where it names none. Left
	 * out of a place with none. Its class in `classes` is the Folder it is;
	 * whether it is shown as anything else is the editor's to say.
	 */
	roswaal?: Record<number, string>;
	/** Workspace's own Camera (dom.ts's `defaultCamera`), left out where it has none. */
	camera?: number;
	/**
	 * It is a model file's, opened as a place (`modelPlace.ts`): the one row at
	 * the top is the file, and what the file has at its top is in it.
	 */
	model?: true;
}

/** A service the Explorer keeps out of sight: empty and not one of its usual list. */
export const TUCKED = 1;
/** A Model that keeps the recipe of the shape it is (`instanceFlow.ts`). 2 and 4 are `luau/instances.ts`'s. */
export const SHAPE = 8;
/** The Folder a sketch is in for Studio to show (`sketchFolder.ts`). */
export const SKETCHED = 16;

/** The services Studio's Explorer shows, in its order. */
const EXPLORER_SERVICES = [
	"Workspace",
	"Players",
	"Lighting",
	"MaterialService",
	"ReplicatedFirst",
	"ReplicatedStorage",
	"ServerScriptService",
	"ServerStorage",
	"StarterGui",
	"StarterPack",
	"StarterPlayer",
	"Teams",
	"SoundService",
	"TextChatService",
];

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function sortedRoots(doc: RbxDocument): RbxInstance[] {
	const rank = (inst: RbxInstance) => {
		const i = EXPLORER_SERVICES.indexOf(inst.className);
		return i === -1 ? EXPLORER_SERVICES.length : i;
	};
	return [...doc.roots].sort((a, b) => rank(a) - rank(b) || byName.compare(a.name, b.name));
}

/**
 * The class of the instance at a root and dotted path, as the Instance node
 * names one -- `Workspace` and `Tank.Hull` -- when the place holds it there.
 * Nothing for `script`, which is where the script runs rather than a place in
 * the file, or for a path the place does not have.
 */
export function classAtPath(outline: PlaceOutline, root: string, path: string): string | undefined {
	const steps = path
		.split(".")
		.map((s) => s.trim())
		.filter(Boolean);
	const start = root === "game" ? steps.shift() : root === "workspace" ? "Workspace" : root;
	if (start === undefined) return root === "game" ? "DataModel" : undefined;
	if (start === "script" || start === "shared") return undefined;
	const childOf = (parent: number, name: string) =>
		outline.nodes.findIndex(([, n, p]) => p === parent && n === name);
	let at = childOf(-1, start);
	for (const step of steps) {
		if (at < 0) return undefined;
		at = childOf(at, step);
	}
	return at < 0 ? undefined : outline.classes[outline.nodes[at][0]];
}

/**
 * Workspace's Camera and Terrain head its children, Camera first, as in
 * Studio's Explorer; everything else by name. By name alone, they fell among
 * the parts wherever their names sorted (the author, 6 Dec 2026).
 */
function leading(parent: RbxInstance, child: RbxInstance): number {
	if (parent.className !== "Workspace") return 2;
	if (child.className === "Camera") return 0;
	if (child.className === "Terrain") return 1;
	return 2;
}

/**
 * Whether two outlines list the same instances in the same order, so an index
 * names the same one in each, and mark the same Roswaal objects among them
 * and the same Camera as Workspace's own.
 */
export function sameOutline(a: PlaceOutline, b: PlaceOutline): boolean {
	if (a === b) return true;
	if (a.nodes.length !== b.nodes.length || a.classes.length !== b.classes.length) return false;
	if (a.camera !== b.camera || a.model !== b.model) return false;
	if (a.classes.some((c, i) => c !== b.classes[i])) return false;
	const [marked, others] = [Object.entries(a.roswaal ?? {}), b.roswaal ?? {}];
	if (marked.length !== Object.keys(others).length) return false;
	if (marked.some(([i, name]) => others[Number(i)] !== name)) return false;
	return a.nodes.every((n, i) => {
		const m = b.nodes[i];
		return n.length === m.length && n.every((v, j) => v === m[j]);
	});
}

/** The outline, and the instances in the order its indices name them. */
export function outlinePlace(doc: RbxDocument): { outline: PlaceOutline; order: RbxInstance[] } {
	const classes: string[] = [];
	const classIndex = new Map<string, number>();
	const nodes: PlaceOutline["nodes"] = [];
	const order: RbxInstance[] = [];
	const roswaal: Record<number, string> = {};

	const visit = (inst: RbxInstance, parent: number, flags: number) => {
		let cls = classIndex.get(inst.className);
		if (cls === undefined) {
			cls = classes.push(inst.className) - 1;
			classIndex.set(inst.className, cls);
		}
		const index = nodes.push([cls, inst.name, parent, flags]) - 1;
		order.push(inst);
		nodes[index][3] |= keepsOwn(inst);
		const own = roswaalMark(inst);
		if (own !== undefined) roswaal[index] = own;
		const children = [...inst.children].sort(
			(a, b) => leading(inst, a) - leading(inst, b) || byName.compare(a.name, b.name),
		);
		for (const child of children) visit(child, index, 0);
	};
	for (const root of sortedRoots(doc)) {
		const usual = EXPLORER_SERVICES.includes(root.className);
		visit(root, -1, !usual && root.children.length === 0 ? TUCKED : 0);
	}
	const marked = Object.keys(roswaal).length > 0;
	const outline = { classes, nodes, ...(marked ? { roswaal } : {}) };
	return { outline: withCamera(outline, order), order };
}

/** `outline`, of the instances in `order`, with Workspace's own Camera as it now is. */
export function withCamera(outline: PlaceOutline, order: readonly RbxInstance[]): PlaceOutline {
	const workspace = outline.nodes.findIndex(
		([cls, , parent]) => parent === -1 && outline.classes[cls] === "Workspace",
	);
	const own = workspace === -1 ? undefined : defaultCamera(order[workspace]);
	const { camera: _was, ...rest } = outline;
	return own ? { ...rest, camera: order.indexOf(own) } : rest;
}

/** The flag of what Roswaal keeps on `inst` of its own, by its attribute. */
const keepsOwn = (inst: RbxInstance): number =>
	isFlowModel(inst) ? SHAPE : isSketchFolder(inst) ? SKETCHED : 0;

/**
 * What the outline says of `inst` as a Roswaal object: the `RoswaalClass` it
 * names, empty where it names none, or undefined for any other instance.
 */
export function roswaalMark(inst: RbxInstance): string | undefined {
	return roswaalObject(inst)?.className;
}

/**
 * `outline` with the instance at `index` marked as `mark` says (`roswaalMark`):
 * the same outline where that is how it is marked already. For a change to one
 * instance's tags or attributes, which is all of the outline it can change.
 */
export function withRoswaalMark(
	outline: PlaceOutline,
	index: number,
	mark: string | undefined,
): PlaceOutline {
	if (outline.roswaal?.[index] === mark) return outline;
	const { roswaal: was, ...rest } = outline;
	const roswaal = { ...was };
	if (mark === undefined) delete roswaal[index];
	else roswaal[index] = mark;
	return Object.keys(roswaal).length > 0 ? { ...rest, roswaal } : rest;
}

/**
 * `outline` with the instance at `index`, `inst`, marked as a shape, or as
 * the sketch's Folder, or not, as it now is: the same outline where it was marked so already.
 */
export function withShapeMark(
	outline: PlaceOutline,
	index: number,
	inst: RbxInstance,
): PlaceOutline {
	const [cls, name, parent, flags] = outline.nodes[index];
	const now = (flags & ~(SHAPE | SKETCHED)) | keepsOwn(inst);
	if (now === flags) return outline;
	const nodes = [...outline.nodes];
	nodes[index] = [cls, name, parent, now];
	return { ...outline, nodes };
}

const LITTLE_ENDIAN = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;

/** The first `words` of `bytes`, little-endian: read where they lie where they can be. */
function wordsOf(bytes: Uint8Array, words: number): Uint32Array {
	if (LITTLE_ENDIAN && bytes.byteOffset % 4 === 0)
		return new Uint32Array(bytes.buffer, bytes.byteOffset, words);
	if (LITTLE_ENDIAN) return new Uint32Array(bytes.slice(0, words * 4).buffer);
	const view = new DataView(bytes.buffer, bytes.byteOffset, words * 4);
	return Uint32Array.from({ length: words }, (_, i) => view.getUint32(i * 4, true));
}

/**
 * A cheap identity for a place's bytes, so the host parses a file once per
 * version of it. Every byte counts: a place re-saved at the same length is
 * still a different place.
 */
export function fingerprint(bytes: Uint8Array): string {
	let h1 = 0x811c9dc5;
	let h2 = 0x01000193;
	const words = Math.floor(bytes.length / 4);
	const at = wordsOf(bytes, words);
	for (let i = 0; i < words; i++) {
		const w = at[i];
		h1 = Math.imul(h1 ^ w, 0x01000193);
		h2 = Math.imul(h2 + w, 0x5bd1e995) ^ (h2 >>> 13);
	}
	for (let i = words * 4; i < bytes.length; i++) h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
	return `${bytes.length.toString(36)}-${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
}

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

export interface PlaceProperty {
	/** As Studio names it, where the file stores it under another name. */
	name: string;
	/** The value's type, as the file stores it or as the attribute says. */
	type: string;
	value: string;
	/** Studio's Properties heading; "Attributes" and "Tags" for those. */
	category: string;
	/** A colour to draw beside the value, as `#rrggbb`. */
	color?: string;
	/** For a reference: the index of the instance it points at. */
	ref?: number;
	/**
	 * For an adornment's Adornee not set: the name of the parent Roswaal's 3D
	 * view adorns in its place (`autoAdornee`). Nothing in the file says so.
	 */
	auto?: string;
	/** How it is changed, for a property the engine lets a script set and of a simple kind. */
	edit?: PropertyEdit;
	/**
	 * The member a script names it by, where the row shows Studio's label for
	 * part of it instead: `WorldPivot` for Origin Position. What a drag onto a
	 * graph gets.
	 */
	member?: string;
	/**
	 * A row that is part of a value shown as several: the label the parts sit
	 * under (`CFrame`, `Origin`), and this part's own (`Position`).
	 */
	group?: string;
	sub?: string;
}

export interface PlaceInstanceInfo {
	index: number;
	className: string;
	name: string;
	/** Names from the service down, its own last. */
	path: string[];
	/** The class's one-line description from the engine documentation. */
	summary?: string;
	properties: PlaceProperty[];
	/** Its attributes can be added to and removed from: the file keeps them, in a form read here. */
	attributes?: true;
	/** Its tags can be added to and removed from: the file keeps a Tags property for it. */
	tags?: true;
	/**
	 * A Roswaal object passed over for another of its kind: the effect of its
	 * class drawn in its service, or the object used for its material in its
	 * effect, as names from the service down (roswaalDrawn.ts's `drawnInstead`).
	 */
	drawnInstead?: string[];
	/**
	 * For a Roswaal object that needs an effect drawn elsewhere (a
	 * SketchbookStyle's `needsEffect`): the one drawn in that effect's
	 * service, its path and settings, or null where none is.
	 */
	drawnEffect?: { path: string[]; values: Record<string, RoswaalValue> } | null;
	/**
	 * For a CloudEffect, a CloudLayer or a style in clouds: the place's
	 * Clouds, which it works on (roswaalDrawn.ts's `placeClouds`).
	 */
	clouds?: PlaceClouds;
	/** For a style in a CloudEffect or a CloudLayer: whether that is drawn (roswaalDrawn.ts's `styleHostDrawn`). */
	hostDrawn?: boolean;
	/**
	 * For a CloudLayer its CloudEffect draws: where it is among those, from 1
	 * (roswaalDrawn.ts's `drawnCloudLayers`), for a view's cap.
	 */
	cloudLayer?: number;
	/** For a WaterEffect: the place's water, which it draws (roswaalDrawn.ts's `placeWater`). */
	water?: PlaceWater;
}

/**
 * The effect `inst`, a Roswaal object, needs drawn (`needsEffect`), as
 * drawn in its service of `doc`: null where none is, and undefined for an
 * object that needs none.
 */
function neededEffect(
	inst: RbxInstance,
	doc: RbxDocument,
): PlaceInstanceInfo["drawnEffect"] | undefined {
	// Or the one drawn in its place (`yieldsTo`), found the same way.
	const known = roswaalObject(inst)?.known;
	const needs = known?.needsEffect ?? known?.yieldsTo;
	if (!needs || !isRoswaalEffect(needs)) return undefined;
	const within = ROSWAAL_CLASSES[needs].appliesWithin;
	const service = doc.roots.find((root) => root.className === within);
	const drawn = service ? drawnEffects(service).get(needs) : undefined;
	if (!drawn) return null;
	const path: string[] = [];
	for (let at: RbxInstance | null = drawn.inst; at; at = at.parent) path.unshift(at.name);
	return { path, values: { ...drawn.values } };
}

/** Studio's Properties headings, in its order; anything else after, by name. */
const CATEGORY_ORDER = [
	"Data",
	"Appearance",
	"Mesh",
	"Text",
	"Image",
	"Behavior",
	"Part",
	"Transform",
	"Pivot",
	"Collision",
	"Assembly",
	"Character",
	"Physics",
	"Surface",
];
const LAST = ["Other", "Tags", "Attributes"];

/** Properties under their headings, the headings in the order Studio shows them. */
export function groupProperties(properties: readonly PlaceProperty[]): [string, PlaceProperty[]][] {
	const by = new Map<string, PlaceProperty[]>();
	for (const p of properties) {
		const list = by.get(p.category);
		if (list) list.push(p);
		else by.set(p.category, [p]);
	}
	const rank = (c: string) => {
		const i = CATEGORY_ORDER.indexOf(c);
		if (i !== -1) return i;
		const j = LAST.indexOf(c);
		return j === -1 ? CATEGORY_ORDER.length : CATEGORY_ORDER.length + 1 + j;
	};
	return [...by].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Whether a class is one of the three script classes, by name. */
export function isScriptClass(className: string): boolean {
	return SCRIPT_CLASSES.has(className);
}

/**
 * Containers Studio makes for you inside a service: not services themselves,
 * but special in the same way, so the same blue folder.
 */
const CONTAINERS = new Set(["StarterPlayerScripts", "StarterCharacterScripts", "StarterGear"]);

/**
 * The glyph an instance is drawn with, and the class that colours it: the
 * project tree's for the same thing, and a cube for the rest.
 */
export function classGlyph(
	className: string,
	service: boolean,
	open: boolean,
): { icon: string; tone: string } {
	if (isScriptClass(className)) {
		const tone =
			className === "Script" ? "server" : className === "LocalScript" ? "local" : "module";
		return { icon: "luauScript", tone: `luau tree-script-${tone}` };
	}
	const folder = open ? "folderOpen" : "folder";
	if (service || CONTAINERS.has(className)) return { icon: folder, tone: "tree-folder-special" };
	if (className === "Folder") return { icon: folder, tone: "tree-folder-plain" };
	return { icon: "instance", tone: "place-instance" };
}

/** Stored under one name, shown under Studio's. */
const RENAMED: Record<string, string> = ownTable({
	Color3uint8: "Color",
	formFactorRaw: "FormFactor",
	MaterialVariantSerialized: "MaterialVariant",
	WorldPivotData: "WorldPivot",
	ScaleFactor: "Scale",
	// Fire's and Smoke's, as a place file stores them.
	heat_xml: "Heat",
	size_xml: "Size",
	opacity_xml: "Opacity",
	riseVelocity_xml: "RiseVelocity",
});

/**
 * The pivots, shown as Studio shows them: under Pivot, a Position row and an
 * Orientation row, by Studio's labels rather than the member a script names.
 */
const PIVOT_LABELS: Record<string, string> = ownTable({
	WorldPivot: "Origin",
	PivotOffset: "Pivot Offset",
});

/**
 * A mesh's own properties, under a Mesh heading of their own: on a MeshPart
 * they are spread across Appearance and Other, among the part's.
 */
const MESH_CLASSES = new Set(["MeshPart", "SpecialMesh", "FileMesh", "BlockMesh", "CylinderMesh"]);
const MESH_PROPERTIES = new Set([
	"MeshId",
	// What a recent Studio saves in their place: a Content each, no string beside.
	"MeshContent",
	"TextureContent",
	"TextureID",
	"TextureId",
	"MeshType",
	"Scale",
	"Offset",
	"VertexColor",
	"InitialSize",
	"MeshSize",
	"RenderFidelity",
	"CollisionFidelity",
	"DoubleSided",
	"HasSkinnedMesh",
	"HasJointOffset",
	"JointOffset",
]);

/**
 * The asset a value names, for a link to it: `rbxassetid://123`, or the
 * older `http://www.roblox.com/asset/?id=123`, which a union's AssetId spells
 * with a doubled slash (`roblox.com//asset/?id=123`). Not an `rbxasset://`
 * path, which is a file in Studio's own install.
 */
export function assetIdOf(value: string): string | undefined {
	const id =
		/^rbxassetid:\/\/(\d+)\s*$/i.exec(value) ??
		/^https?:\/\/(?:www\.)?roblox\.com\/\/?asset\/?\?id=(\d+)\s*$/i.exec(value);
	return id?.[1];
}

/** The image a Decal asset's model names, from its bytes as text. */
export function decalImageOf(bytes: Uint8Array): string | undefined {
	const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
	// An XML model's <url>, or a binary model's string; either way one of the two link forms.
	const found = /(rbxassetid:\/\/\d+|https?:\/\/(?:www\.)?roblox\.com\/\/?asset\/?\?id=\d+)/i.exec(
		text,
	);
	return found ? assetIdOf(found[1]) : undefined;
}

/** Kept in the file for Studio's own bookkeeping; nothing a developer reads. */
const INTERNAL = new Set([
	"AttributesSerialize",
	"Tags",
	"SourceAssetId",
	"HistoryId",
	"ScriptGuid",
	"UniqueId",
	"Capabilities",
	"DefinesCapabilities",
]);

const num = (n: number) => {
	if (!Number.isFinite(n)) return String(n);
	const r = Math.round(n * 1000) / 1000;
	return Object.is(r, -0) ? "0" : String(r);
};

const hex = (rgb: number[]) =>
	"#" +
	rgb
		.map((c) =>
			Math.max(0, Math.min(255, Math.round(c)))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("");

function cframe(value: { position: number[]; rotation: number[] }): string {
	const at = value.position.map(num).join(", ");
	const turned = orientationOf(value.rotation);
	return turned.every((d) => Math.abs(d) < 0.0005)
		? at
		: `${at} · turned ${turned.map(num).join(", ")}°`;
}

/** Printable text, or undefined for bytes that are not. */
function printable(bytes: Uint8Array): string | undefined {
	const s = text(bytes);
	// eslint-disable-next-line no-control-regex
	if (s.includes("�") || /[\x00-\x08\x0e-\x1f]/.test(s)) return undefined;
	return s;
}

const clip = (s: string, n = 240) => (s.length > n ? s.slice(0, n) + "…" : s);

function enumName(enumType: string | undefined, value: number): string | undefined {
	const items = enumType ? ENGINE.enums[enumType]?.items : undefined;
	return items?.find((i) => i.value === value)?.name;
}

function formatValue(
	prop: Prop,
	name: string,
	engine: EngineProperty | undefined,
	indexOf: (inst: RbxInstance) => number | undefined,
): Pick<PlaceProperty, "value" | "color" | "ref"> {
	const v = prop.value as never;
	switch (prop.type) {
		case "String":
		case "ProtectedString": {
			const bytes = prop.value as Uint8Array;
			if (name === "Source") {
				const lines = bytes.length === 0 ? 0 : text(bytes).split("\n").length;
				return { value: `${lines} line${lines === 1 ? "" : "s"} of Luau` };
			}
			const s = printable(bytes);
			return { value: s === undefined ? `${bytes.length} bytes` : clip(s) };
		}
		case "Bool":
			return { value: String(v) };
		case "Int32":
		case "Int64":
			return { value: String(v) };
		case "Float32":
		case "Float64":
			return { value: num(v) };
		case "Enum": {
			const named = enumName(engine?.type, v);
			return { value: named ? `${named} (${v})` : String(v) };
		}
		case "BrickColor":
			return { value: `BrickColor ${v}` };
		case "Ref": {
			const target = prop.value as RbxInstance | null;
			if (!target) return { value: "nil" };
			const index = indexOf(target);
			return { value: target.name, ...(index === undefined ? {} : { ref: index }) };
		}
		case "UniqueId":
			return { value: String(v) };
		case "SharedString":
			return { value: `${(prop.value as Uint8Array).length} bytes, shared` };
		case "Vector2":
		case "Vector3":
		case "NumberRange":
		case "Rect":
		case "Vector3int16":
			return { value: (prop.value as number[]).map(num).join(", ") };
		case "Ray": {
			const v = (prop.value as number[]).map(num);
			return { value: `${v.slice(0, 3).join(", ")} → ${v.slice(3).join(", ")}` };
		}
		case "Faces":
		case "Axes": {
			const names = prop.type === "Faces" ? FACES : AXES;
			const on = names.filter((_, i) => ((prop.value as number) >> i) & 1);
			return { value: on.length ? on.join(", ") : "None" };
		}
		case "Color3": {
			const rgb = (prop.value as number[]).map((c) => c * 255);
			return { value: rgb.map((c) => String(Math.round(c))).join(", "), color: hex(rgb) };
		}
		case "Color3uint8": {
			const rgb = prop.value as number[];
			return { value: rgb.join(", "), color: hex(rgb) };
		}
		case "CFrame":
			return { value: cframe(prop.value as never) };
		case "OptionalCFrame":
			return { value: prop.value ? cframe(prop.value as never) : "nil" };
		case "UDim": {
			const [s, o] = prop.value as number[];
			return { value: `${num(s)}, ${o}` };
		}
		case "NumberSequence": {
			const keys = prop.value as number[][];
			return {
				value: `${keys.length} keypoint${keys.length === 1 ? "" : "s"}, ${keys.map((k) => num(k[1])).join(" → ")}`,
			};
		}
		case "ColorSequence": {
			const keys = prop.value as number[][];
			const first = keys[0] ?? [0, 1, 1, 1];
			return {
				value: `${keys.length} keypoint${keys.length === 1 ? "" : "s"}`,
				color: hex([first[1], first[2], first[3]].map((c) => c * 255)),
			};
		}
		case "PhysicalProperties": {
			const p = prop.value as PhysicalValue;
			if (!(p.flag & 1)) return { value: "Default" };
			const [density, friction, elasticity] = p.values;
			return {
				value: `Density ${num(density)}, Friction ${num(friction)}, Elasticity ${num(elasticity)}`,
			};
		}
		case "Font": {
			const f = prop.value as FontValue;
			const family = (f.family.split("/").pop() ?? f.family)
				.replace(/\.json$/, "")
				.replace(/([a-z])([A-Z])/g, "$1 $2");
			const weight = FONT_WEIGHTS[f.weight] ?? String(f.weight);
			return { value: `${family}, ${weight}${f.style === 1 ? ", Italic" : ""}` };
		}
		case "SecurityCapabilities":
			return { value: String(prop.value) };
		case "Content": {
			const c = prop.value as ContentValue;
			return { value: c.source === 1 ? (c.uri ?? "") : "None" };
		}
		case "AssetContentMap": {
			const m = prop.value as AssetContentMapValue;
			if (!m.entries) return { value: `In uploaded asset ${m.bundle ?? ""}` };
			const bytes = m.entries.reduce((sum, [, data]) => sum + data.length, 0);
			const size =
				bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
			return {
				value: `${m.entries.length} ${m.entries.length === 1 ? "entry" : "entries"}, ${size}`,
			};
		}
		case "UDim2": {
			const [sx, ox, sy, oy] = prop.value as number[];
			return { value: `{${num(sx)}, ${ox}}, {${num(sy)}, ${oy}}` };
		}
	}
	return { value: "" };
}

/** A Faces value's bits, lowest first, as Enum.NormalId names them. */
const FACES = ["Right", "Top", "Back", "Left", "Bottom", "Front"];
/** An Axes value's bits, lowest first. */
const AXES = ["X", "Y", "Z"];

/**
 * How an instance's property is changed, or undefined when it is not: one
 * the file stores, or one it lacks whose default is known, which the change
 * adds to the file.
 */
export function propertyEdit(inst: RbxInstance, stored: string): PropertyEdit | undefined {
	const prop = inst.props.get(stored) ?? unstoredValue(inst, stored);
	if (!prop || INTERNAL.has(stored) || fixedName(inst, stored)) return undefined;
	return editFor(stored, prop, findProperty(inst.className, RENAMED[stored] ?? stored));
}

/** A service's Name, which is the service: Studio finds it by it. */
function fixedName(inst: RbxInstance, stored: string): boolean {
	return stored === "Name" && (inst.service || inst.parent === null);
}

/** How many properties these rows show: a value shown as several rows is one. */
export function propertyCount(rows: readonly PlaceProperty[]): number {
	return new Set(rows.map((p) => p.group ?? p.name)).size;
}

/** Where a row sorts: by name, but a pivot's Position before its Orientation, as Studio has them. */
function sortKey(p: PlaceProperty): string {
	return p.member ? p.name.replace(/ Position$/, " 0").replace(/ Orientation$/, " 1") : p.name;
}

/**
 * A colour an older Studio saved as a BrickColor, which it reads as the
 * colour: a place holding one holds the value, and the default would be wrong.
 */
const OLDER_NAMES: Record<string, string[]> = ownTable({
	Color3uint8: ["BrickColor"],
	BackgroundColor3: ["BackgroundColor"],
	BorderColor3: ["BorderColor"],
	TextColor3: ["TextColor"],
});

/**
 * The properties Properties lists, by the name the file stores each under:
 * those the file holds, then those it lacks whose default is known, with
 * that default. A place Studio saved holds every property of a class; one
 * Roswaal wrote holds only what it set, and its SpawnLocation showed no
 * Transparency or Color. A property with no known default stays unshown
 * rather than shown with a guess, and so does one the engine does not list.
 */
function shownProps(inst: RbxInstance): [string, Prop][] {
	const out: [string, Prop][] = [];
	const names = new Set<string>();
	for (const [stored, prop] of inst.props) {
		if (INTERNAL.has(stored)) continue;
		out.push([stored, prop]);
		names.add((RENAMED[stored] ?? stored).toLowerCase());
	}
	for (const stored of defaultsOf(inst.className).keys()) {
		if (INTERNAL.has(stored) || inst.props.has(stored)) continue;
		// Stored under another name -- `size` for `Size` -- is the same property.
		if (names.has((RENAMED[stored] ?? stored).toLowerCase())) continue;
		if (OLDER_NAMES[stored]?.some((older) => inst.props.has(older))) continue;
		if (!findProperty(inst.className, RENAMED[stored] ?? stored)) continue;
		const prop = unstoredValue(inst, stored);
		if (prop) out.push([stored, prop]);
	}
	return out;
}

/**
 * The MaterialVariants a part may use: those in the place's MaterialService,
 * at any depth, by name, each with its BaseMaterial. The first of a name is
 * the one listed, as a name is all a part keeps.
 */
export function materialVariants(doc: RbxDocument): MaterialVariantChoice[] {
	const service = doc.roots.find((root) => root.className === "MaterialService");
	if (!service) return [];
	const materials = ENGINE.enums.Material?.items ?? [];
	const plastic = materials.find((item) => item.name === "Plastic")?.value ?? 256;
	const out = new Map<string, MaterialVariantChoice>();
	const visit = (inst: RbxInstance) => {
		for (const child of inst.children) {
			if (child.className === "MaterialVariant" && !out.has(child.name)) {
				const base = child.props.get("BaseMaterial");
				// Not stored is Studio's default, Plastic.
				const material = base?.type === "Enum" ? (base.value as number) : plastic;
				const materialName = materials.find((item) => item.value === material)?.name;
				out.set(child.name, {
					name: child.name,
					material,
					materialName: materialName ?? String(material),
				});
			}
			visit(child);
		}
	};
	visit(service);
	return [...out.values()].sort((a, b) => byName.compare(a.name, b.name));
}

/** A sequence's edit with what a new instance of the class has, where that is known: Reset's. */
function withInitial(edit: PropertyEdit, className: string, stored: string): PropertyEdit {
	const initial = defaultsOf(className).get(stored)?.value as number[][] | undefined;
	return initial ? { ...edit, initial: initial.map((key) => [...key]) } : edit;
}

/**
 * Everything the browser shows about one instance. Given the place, a part's
 * MaterialVariant lists the variants it may use (see `materialVariants`).
 */
export function describeInstance(
	inst: RbxInstance,
	index: number,
	indexOf: (inst: RbxInstance) => number | undefined,
	doc?: RbxDocument,
): PlaceInstanceInfo {
	const properties: PlaceProperty[] = [];
	for (const [stored, prop] of shownProps(inst)) {
		const engine = findProperty(inst.className, RENAMED[stored] ?? stored);
		// Deprecated, as Studio's Properties leaves it out: Lighting.Technology,
		// which LightingStyle replaced, and the like. Kept in the file as it is.
		if (engine?.deprecated) continue;
		const name = engine?.name ?? RENAMED[stored] ?? stored;
		const plain = fixedName(inst, stored)
			? undefined
			: stored === SCALE_FACTOR && isModel(inst)
				? { stored, kind: "number" as const, value: scaleOf(inst), scales: true as const }
				: editFor(stored, prop, engine);
		const edit =
			plain && stored === "MaterialVariantSerialized" && plain.kind === "string"
				? { ...plain, variants: doc ? materialVariants(doc) : [] }
				: plain?.kind === "gradient" || plain?.kind === "curve"
					? withInitial(plain, inst.className, stored)
					: plain;
		const frame = prop.value as { position: number[]; rotation: number[] } | null;
		if ((prop.type === "CFrame" || prop.type === "OptionalCFrame") && frame) {
			// A CFrame as Studio shows one: its Position and its Orientation, each a
			// row under its name, the pivots by Studio's labels and under Pivot.
			// Either row opens the one editor, which has both.
			const label = PIVOT_LABELS[name] ?? name;
			const row = (part: string, value: string) => ({
				name: `${label} ${part}`,
				member: name,
				group: label,
				sub: part,
				type: "CFrame",
				category: PIVOT_LABELS[name] ? "Pivot" : engine?.category || "Other",
				value,
				...(edit ? { edit } : {}),
			});
			properties.push(
				row("Position", frame.position.map(num).join(", ")),
				row("Orientation", orientationOf(frame.rotation).map(num).join(", ")),
			);
			continue;
		}
		const auto = name === "Adornee" ? autoAdornee(inst) : undefined;
		properties.push({
			name,
			type: prop.type,
			category:
				MESH_CLASSES.has(inst.className) && MESH_PROPERTIES.has(name)
					? "Mesh"
					: engine?.category || "Other",
			...formatValue(prop, stored, engine, indexOf),
			...(edit ? { edit } : {}),
			...(auto ? { auto: auto.name } : {}),
		});
	}
	const tags = inst.props.get("Tags")?.value;
	if (tags instanceof Uint8Array && tags.length) {
		for (const tag of text(tags).split("\0").filter(Boolean)) {
			properties.push({ name: tag, type: "Tag", value: "", category: "Tags" });
		}
	}
	const attributes = inst.props.get("AttributesSerialize")?.value;
	if (attributes instanceof Uint8Array && attributes.length > 4) {
		// Each with how it is changed, where the list is one this can rewrite.
		const entries = new Map((attributeEntries(attributes) ?? []).map((e) => [e.name, e]));
		for (const attribute of readAttributes(attributes)) {
			const entry = entries.get(attribute.name);
			const edit = entry ? attributeEdit(entry) : undefined;
			properties.push(edit ? { ...attribute, edit } : attribute);
		}
	}
	// None stored is none yet: the property is added as the first one is.
	const rewritable = !(attributes instanceof Uint8Array) || attributeEntries(attributes) !== null;

	const path: string[] = [];
	for (let cur: RbxInstance | null = inst; cur; cur = cur.parent) path.unshift(cur.name);
	const summary = ENGINE.classes[inst.className]?.summary;
	const instead = inst.className === "Folder" ? drawnInstead(inst) : undefined;
	const effect = inst.className === "Folder" && doc ? neededEffect(inst, doc) : undefined;
	const ownClass = inst.className === "Folder" ? roswaalObject(inst)?.known?.name : undefined;
	// A style in clouds: whether what it is in is drawn, and the place's Clouds.
	const styles = ownClass === "SketchbookStyle" && inst.parent;
	const ofClouds = !!styles && CLOUD_STYLE_HOSTS.includes(roswaalHolder(styles));
	const hostDrawn = ofClouds ? styleHostDrawn(inst) : undefined;
	const clouds =
		doc && (ownClass === "CloudEffect" || ownClass === "CloudLayer" || ofClouds)
			? placeClouds(doc.roots.find((root) => root.className === "Workspace"))
			: undefined;
	const parent = ownClass === "CloudLayer" && inst.parent ? roswaalObject(inst.parent) : null;
	const cloudLayer =
		parent?.known?.name === "CloudEffect"
			? drawnCloudLayers(parent).findIndex((layer) => layer.inst === inst) + 1
			: 0;
	const water =
		inst.className === "Folder" && doc && roswaalObject(inst)?.known?.name === "WaterEffect"
			? placeWater(doc.roots.find((root) => root.className === "Workspace"))
			: undefined;
	return {
		index,
		className: inst.className,
		name: inst.name,
		path,
		...(summary ? { summary } : {}),
		properties: properties.sort((a, b) => byName.compare(sortKey(a), sortKey(b))),
		...(rewritable ? { attributes: true as const } : {}),
		tags: true as const,
		...(instead ? { drawnInstead: instead } : {}),
		...(effect !== undefined ? { drawnEffect: effect } : {}),
		...(clouds ? { clouds } : {}),
		...(cloudLayer > 0 ? { cloudLayer } : {}),
		...(hostDrawn !== undefined ? { hostDrawn } : {}),
		...(water ? { water } : {}),
	};
}

// ---------------------------------------------------------------------------
// Attributes
// ---------------------------------------------------------------------------

/**
 * `AttributesSerialize`, as Studio writes it: a count, then a name, a type
 * byte and a value for each. Only the types below are read; the first one that
 * is not ends the list with a line saying so, since the length of an unknown
 * value cannot be known and a guess would misread every attribute after it.
 */
export function readAttributes(bytes: Uint8Array): PlaceProperty[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let p = 0;
	const need = (n: number) => {
		if (p + n > bytes.length) throw new RangeError("attribute runs past the end");
	};
	const u8 = () => (need(1), bytes[p++]);
	const u32 = () => (need(4), (p += 4), view.getUint32(p - 4, true));
	const i32 = () => (need(4), (p += 4), view.getInt32(p - 4, true));
	const f32 = () => (need(4), (p += 4), view.getFloat32(p - 4, true));
	const f64 = () => (need(8), (p += 8), view.getFloat64(p - 8, true));
	const str = () => {
		const n = u32();
		need(n);
		p += n;
		return text(bytes.subarray(p - n, p));
	};
	const floats = (n: number) => Array.from({ length: n }, f32);

	const out: PlaceProperty[] = [];
	const add = (name: string, type: string, value: string, color?: string) =>
		out.push({ name, type, value, category: "Attributes", ...(color ? { color } : {}) });
	try {
		const count = u32();
		for (let i = 0; i < count; i++) {
			const name = str();
			const type = u8();
			switch (type) {
				case 0x02:
					add(name, "string", clip(str()));
					break;
				case 0x03:
					add(name, "boolean", String(u8() !== 0));
					break;
				case 0x04:
					add(name, "number", String(i32()));
					break;
				case 0x05:
					add(name, "number", num(f32()));
					break;
				case 0x06:
					add(name, "number", num(f64()));
					break;
				case 0x09: {
					const s = f32();
					add(name, "UDim", `${num(s)}, ${i32()}`);
					break;
				}
				case 0x0a: {
					const sx = f32(),
						ox = i32(),
						sy = f32(),
						oy = i32();
					add(name, "UDim2", `{${num(sx)}, ${ox}}, {${num(sy)}, ${oy}}`);
					break;
				}
				case 0x0e:
					add(name, "BrickColor", `BrickColor ${u32()}`);
					break;
				case 0x0f: {
					const rgb = floats(3).map((c) => c * 255);
					add(name, "Color3", rgb.map((c) => String(Math.round(c))).join(", "), hex(rgb));
					break;
				}
				case 0x10:
					add(name, "Vector2", floats(2).map(num).join(", "));
					break;
				case 0x11:
					add(name, "Vector3", floats(3).map(num).join(", "));
					break;
				case 0x14: {
					const position = floats(3);
					const id = u8();
					const rotation = id === 0 ? floats(9) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
					// A non-zero id names one of the axis-aligned rotations,
					// which are not worth a table here: say where it is.
					add(
						name,
						"CFrame",
						id === 0 ? cframe({ position, rotation }) : `${position.map(num).join(", ")} · turned`,
					);
					break;
				}
				case 0x15: {
					const enumType = str();
					const value = u32();
					add(name, "EnumItem", `Enum.${enumType}.${enumName(enumType, value) ?? value}`);
					break;
				}
				case 0x17: {
					const n = u32();
					const keys = Array.from({ length: n }, () => floats(3));
					add(
						name,
						"NumberSequence",
						`${n} keypoint${n === 1 ? "" : "s"}, ${keys.map((k) => num(k[2])).join(" → ")}`,
					);
					break;
				}
				case 0x19: {
					const n = u32();
					for (let k = 0; k < n; k++) floats(5);
					add(name, "ColorSequence", `${n} keypoint${n === 1 ? "" : "s"}`);
					break;
				}
				case 0x1b:
					add(name, "NumberRange", floats(2).map(num).join(", "));
					break;
				case 0x1c:
					add(name, "Rect", floats(4).map(num).join(", "));
					break;
				default:
					add(name, "?", "not read");
					if (count - i - 1 > 0) add("…", "?", `${count - i - 1} more not read`);
					return out;
			}
		}
	} catch {
		add("…", "?", "the rest could not be read");
	}
	return out;
}
