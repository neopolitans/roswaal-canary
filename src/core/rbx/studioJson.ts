/**
 * Instances as Studio's Copy as JSON writes them (Studio 745 and later), so
 * text copied here pastes into Studio, and the other way once Paste is built.
 *
 * Flat: one object for one instance, an array for several, no children and
 * no references. Each object has `ClassName`, and every property a script can
 * read and set whose value is not what a new instance of the class holds, by
 * its script name, as text. Attributes are `"$Name"` keys with JSON values,
 * `null` for a kind Studio does not write; tags are `".Tag": true`.
 *
 * Checked against Studio 0.751's own output for the same instances:
 * - "Not what a new instance holds" is measured against `Instance.new`, kept
 *   in `studioJsonDefaults.json`, so a Part's 4 by 1 by 2 size is written.
 * - Properties a file does not keep are written too, from what it does:
 *   a part's Position, Orientation and Rotation, an attachment's axes and
 *   world frame, a decal's Texture and ColorMap, a label's Font and FontSize,
 *   both spellings of a renamed one (`FormFactor`, `formFactor`).
 * - Floats to 9 significant digits, doubles to 20, colours and sequences to
 *   6; a part's Orientation and Rotation to 3 decimal places first.
 * - Never written by Studio: references, BrickColor, Font, Content, binary
 *   data, read-only properties. Those are named in `leftOut`.
 * Key order is Studio's own, and not one a reader can rely on; here it is
 * ClassName, Name, the properties by name, attributes, tags.
 */

import { ownTable } from "../ownTable.js";
import { ENGINE, findProperty, readOnlyToScripts } from "../robloxEngine.js";
import { attributeEntries, tagsOf } from "./attributes.js";
import { defaultsOf } from "./classDefaults.js";
import type {
	CFrameValue,
	ContentValue,
	FontValue,
	PhysicalValue,
	Prop,
	RbxInstance,
} from "./dom.js";
import { text } from "./dom.js";
import table from "./studioJsonDefaults.json" with { type: "json" };

/** One instance's JSON object: string values for properties, JSON values for attributes. */
export type StudioJsonObject = Record<string, string | number | boolean | null>;

export interface StudioJson {
	/** Pretty-printed, as Studio's clipboard holds it. */
	text: string;
	/** What was not written, each named once: `Property (Type)`, `attribute Name`, `children`. */
	leftOut: string[];
}

interface DefaultsTable {
	superclasses: Record<string, string>;
	creatable: string[];
	classes: Record<string, Record<string, string | null>>;
}
const DEFAULTS = table as DefaultsTable;
const CREATABLE = new Set(DEFAULTS.creatable);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * What a new instance of the class holds for a property a script can read
 * and set, as text; null where that is nil. Undefined for any other property,
 * and for a class Studio cannot make.
 */
export function newValue(className: string, name: string): string | null | undefined {
	if (!CREATABLE.has(className)) return undefined;
	for (let c = className; c; c = DEFAULTS.superclasses[c] ?? "") {
		const row = DEFAULTS.classes[c];
		if (row && has(row, name)) return row[name];
	}
	return undefined;
}

const settableCache = new Map<string, Map<string, string[]>>();
/** The class's script-settable property names, by lower case: `formFactor` and `FormFactor` together. */
function settable(className: string): Map<string, string[]> {
	let names = settableCache.get(className);
	if (names) return names;
	names = new Map();
	for (let c = className; c; c = DEFAULTS.superclasses[c] ?? "")
		for (const name of Object.keys(DEFAULTS.classes[c] ?? {})) {
			const list = names.get(name.toLowerCase()) ?? [];
			if (!list.includes(name)) list.push(name);
			names.set(name.toLowerCase(), list);
		}
	settableCache.set(className, names);
	return names;
}
const canSet = (className: string, name: string) =>
	settable(className).get(name.toLowerCase())?.includes(name) ?? false;

/** Stored under one name; a script, and Studio's JSON, use the other. */
const RENAMED: Record<string, string> = ownTable({
	Color3uint8: "Color",
	formFactorRaw: "FormFactor",
	MaterialVariantSerialized: "MaterialVariant",
	WorldPivotData: "WorldPivot",
	heat_xml: "Heat",
	size_xml: "Size",
	opacity_xml: "Opacity",
	riseVelocity_xml: "RiseVelocity",
});

/** Kept in the file for the engine's own use, or written as attributes and tags. */
const INTERNAL = new Set([
	"Name",
	"AttributesSerialize",
	"Tags",
	"SourceAssetId",
	"HistoryId",
	"ScriptGuid",
	"UniqueId",
	"Capabilities",
	"DefinesCapabilities",
]);

/**
 * For a class Studio cannot make, a deprecated name written beside the
 * property, as it is for a part's FormFactor.
 */
const ALSO_AS: Record<string, string> = ownTable({ FormFactor: "formFactor" });

/** A Sky's faces: the Content each is kept as, and the name a script reads it by. */
const SKY_FACES: Record<string, string> = ownTable({
	SkyboxBack: "SkyboxBk",
	SkyboxDown: "SkyboxDn",
	SkyboxFront: "SkyboxFt",
	SkyboxLeft: "SkyboxLf",
	SkyboxRight: "SkyboxRt",
	SkyboxUp: "SkyboxUp",
});

/** Enum.FontSize's sizes: a label's FontSize is the first at least its TextSize. */
const FONT_SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 28, 32, 36, 42, 48, 60, 96];

/**
 * Enum.Font's items as `Font.fromEnum` gives them: family, weight, style.
 * A label's Font is the item its FontFace is exactly, or Unknown.
 */
const FONT_FACES: [string, string, number, number][] = (
	[
		["Legacy", "LegacyArial"],
		["Arial", "Arial"],
		["ArialBold", "Arial", 700],
		["SourceSans", "SourceSansPro"],
		["SourceSansBold", "SourceSansPro", 700],
		["SourceSansLight", "SourceSansPro", 300],
		["SourceSansItalic", "SourceSansPro", 400, 1],
		["Bodoni", "AccanthisADFStd"],
		["Garamond", "Guru"],
		["Cartoon", "ComicNeueAngular"],
		["Code", "Inconsolata"],
		["Highway", "HighwayGothic"],
		["SciFi", "Zekton"],
		["Arcade", "PressStart2P"],
		["Fantasy", "Balthazar"],
		["Antique", "RomanAntique"],
		["SourceSansSemibold", "SourceSansPro", 600],
		["Gotham", "GothamSSm"],
		["GothamMedium", "GothamSSm", 500],
		["GothamBold", "GothamSSm", 700],
		["GothamBlack", "GothamSSm", 900],
		["AmaticSC", "AmaticSC"],
		["Bangers", "Bangers"],
		["Creepster", "Creepster"],
		["DenkOne", "DenkOne"],
		["Fondamento", "Fondamento"],
		["FredokaOne", "FredokaOne"],
		["GrenzeGotisch", "GrenzeGotisch"],
		["IndieFlower", "IndieFlower"],
		["JosefinSans", "JosefinSans"],
		["Jura", "Jura"],
		["Kalam", "Kalam"],
		["LuckiestGuy", "LuckiestGuy"],
		["Merriweather", "Merriweather"],
		["Michroma", "Michroma"],
		["Nunito", "Nunito"],
		["Oswald", "Oswald"],
		["PatrickHand", "PatrickHand"],
		["PermanentMarker", "PermanentMarker"],
		["Roboto", "Roboto"],
		["RobotoCondensed", "RobotoCondensed"],
		["RobotoMono", "RobotoMono"],
		["Sarpanch", "Sarpanch"],
		["SpecialElite", "SpecialElite"],
		["TitilliumWeb", "TitilliumWeb"],
		["Ubuntu", "Ubuntu"],
		["BuilderSans", "BuilderSans"],
		["BuilderSansMedium", "BuilderSans", 500],
		["BuilderSansBold", "BuilderSans", 700],
		["BuilderSansExtraBold", "BuilderSans", 800],
		["Arimo", "Arimo"],
		["ArimoBold", "Arimo", 700],
	] as [string, string, number?, number?][]
).map(([name, family, weight = 400, style = 0]) => [
	name,
	`rbxasset://fonts/families/${family}.json`,
	weight,
	style,
]);

/** C's `%.{p}g`: `p` significant digits, trailing zeros dropped, `-0` kept. */
export function gText(v: number, p: number): string {
	if (Number.isNaN(v)) return "nan";
	if (!Number.isFinite(v)) return v > 0 ? "inf" : "-inf";
	if (v === 0) return Object.is(v, -0) ? "-0" : "0";
	const [mantissa, power] = v.toExponential(p - 1).split("e");
	const exp = Number(power);
	const trim = (s: string) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
	if (exp < -4 || exp >= p) {
		const e = Math.abs(exp);
		return `${trim(mantissa)}e${exp < 0 ? "-" : "+"}${e < 10 ? `0${e}` : e}`;
	}
	return trim(v.toFixed(Math.max(0, p - 1 - exp)));
}

/** A 32-bit float as the engine writes it: 9 significant digits, which read back exactly. */
const f32 = (v: number) => gText(Math.fround(v), 9);
/** A double: 20 significant digits, as Studio writes a NumberValue. */
const f64 = (v: number) => gText(v, 20);
/** A colour channel, 0 to 1: 6 significant digits. */
const channel = (v: number) => gText(Math.fround(v), 6);
/** In a sequence or a range: 6 significant digits. */
const short = (v: number) => gText(Math.fround(v), 6);

const DEG = 180 / Math.PI;
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const NORMALS = ["Right", "Top", "Back", "Left", "Bottom", "Front"];

/** CFrame:ToEulerAnglesXYZ, in degrees: what Rotation reads. X takes the turn at ±90° about Y. */
function rotationXyz(r: readonly number[]): number[] {
	if (r[2] >= 1) return [Math.atan2(r[3], r[4]) * DEG, 90, 0];
	if (r[2] <= -1) return [-Math.atan2(r[3], r[4]) * DEG, -90, 0];
	return [Math.atan2(-r[5], r[8]) * DEG, Math.asin(r[2]) * DEG, Math.atan2(-r[1], r[0]) * DEG];
}

/** CFrame:ToOrientation, in degrees: what Orientation reads. Y takes the turn at ±90° about X. */
function orientationYxz(r: readonly number[]): number[] {
	if (r[5] >= 1) return [-90, -Math.atan2(r[1], r[0]) * DEG, 0];
	if (r[5] <= -1) return [90, Math.atan2(r[1], r[0]) * DEG, 0];
	return [Math.asin(-r[5]) * DEG, Math.atan2(r[2], r[8]) * DEG, Math.atan2(r[3], r[4]) * DEG];
}

/** Text with each `-0` read as `0`. */
const unsigned = (t: string) => t.replace(/(^|[\s,{])-0(?=$|[\s,}])/g, "$10");

/** A part's Orientation and Rotation read to 3 decimal places, with no `-0`. */
const thousandths = (v: number) => Math.floor(v * 1000 + 0.5) / 1000;

/** Two frames multiplied in 32-bit floats, as the engine does: `a * b`. */
function times(a: CFrameValue, b: CFrameValue): CFrameValue {
	const f = Math.fround;
	const [ar, br] = [a.rotation, b.rotation];
	const rotation: number[] = [];
	for (let i = 0; i < 3; i++)
		for (let j = 0; j < 3; j++)
			rotation.push(
				f(f(f(ar[i * 3] * br[j]) + f(ar[i * 3 + 1] * br[3 + j])) + f(ar[i * 3 + 2] * br[6 + j])),
			);
	const at = (i: number) =>
		f(
			a.position[i] +
				f(
					f(f(ar[i * 3] * b.position[0]) + f(ar[i * 3 + 1] * b.position[1])) +
						f(ar[i * 3 + 2] * b.position[2]),
				),
		);
	return { position: [at(0), at(1), at(2)], rotation };
}

const cframeText = (frame: CFrameValue) =>
	[...frame.position, ...frame.rotation].map(f32).join(", ");
const column = (r: readonly number[], i: number) => [r[i], r[3 + i], r[6 + i]].map(f32).join(", ");

function enumText(type: string | undefined, value: number): string | undefined {
	return type ? ENGINE.enums[type]?.items.find((i) => i.value === value)?.name : undefined;
}

/** Whether two stored values are the same, as a default is compared with what an instance holds. */
function same(a: Prop, b: Prop): boolean {
	if (a.type !== b.type) {
		// A 32-bit float the default lists as either kind.
		const numeric = (t: string) => t === "Float32" || t === "Float64";
		return numeric(a.type) && numeric(b.type) && a.value === b.value;
	}
	if (a.type === "PhysicalProperties") {
		const [x, y] = [a.value as PhysicalValue, b.value as PhysicalValue];
		// Not custom is the material's own, whatever else the flag says.
		if (!(x.flag & 1) && !(y.flag & 1)) return true;
	}
	if (a.type === "Float32")
		return Math.fround(a.value as number) === Math.fround(b.value as number);
	return deepSame(a.value, b.value);
}

function deepSame(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a === "number" && typeof b === "number") return Number.isNaN(a) && Number.isNaN(b);
	if (a instanceof Uint8Array && b instanceof Uint8Array)
		return a.length === b.length && a.every((v, i) => v === b[i]);
	if (Array.isArray(a) && Array.isArray(b))
		return a.length === b.length && a.every((v, i) => deepSame(v, b[i]));
	if (a && b && typeof a === "object" && typeof b === "object") {
		const ka = Object.keys(a);
		const kb = Object.keys(b);
		return (
			ka.length === kb.length &&
			ka.every((k) =>
				deepSame((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
			)
		);
	}
	return false;
}

/** Text with no control bytes, or undefined for a binary blob kept as a String. */
function printable(bytes: Uint8Array): string | undefined {
	const s = text(bytes);
	// Control bytes are what mark a blob.
	if (s.includes("\uFFFD") || /[\x00-\x08\x0e-\x1f]/.test(s)) return undefined;
	return s;
}

/** An asset link: empty for none, the address for a Uri, undefined for anything else. */
function contentText(c: ContentValue): string | undefined {
	return c.source === 0 ? "" : c.source === 1 ? (c.uri ?? "") : undefined;
}

/**
 * A property's value as Studio's JSON writes it, or undefined for a kind it
 * does not write. `engineType` is the catalogue's type, which names an enum,
 * and tells a ContentId from a Content.
 */
export function valueText(prop: Prop, engineType?: string): string | undefined {
	const v = prop.value;
	switch (prop.type) {
		case "Bool":
			return v ? "true" : "false";
		case "Int32":
		case "Int64":
			return String(v);
		case "Float32":
			return f32(v as number);
		case "Float64":
			return f64(v as number);
		case "String":
		case "ProtectedString":
			return v instanceof Uint8Array ? printable(v) : undefined;
		case "Enum":
			return enumText(engineType, v as number);
		case "Vector2":
		case "Vector3":
		case "Rect":
			return (v as number[]).map(f32).join(", ");
		case "Vector3int16":
			return (v as number[]).join(", ");
		case "Color3":
			return (v as number[]).map(channel).join(", ");
		case "Color3uint8":
			return (v as number[]).map((c) => channel(c / 255)).join(", ");
		case "CFrame":
			return cframeText(v as CFrameValue);
		case "OptionalCFrame":
			return v ? cframeText(v as CFrameValue) : undefined;
		case "UDim": {
			const [scale, offset] = v as number[];
			return `${f32(scale)}, ${offset}`;
		}
		case "UDim2": {
			const [xs, xo, ys, yo] = v as number[];
			return `{${f32(xs)}, ${xo}}, {${f32(ys)}, ${yo}}`;
		}
		case "NumberRange":
			return `${(v as number[]).map(short).join(" ")} `;
		case "NumberSequence":
		case "ColorSequence":
			// Time, value (or red, green, blue), envelope: as `tostring` writes each keypoint.
			return `${(v as number[][]).map((k) => k.map(short).join(" ")).join(" ")} `;
		case "Faces":
			return NORMALS.filter((_, i) => (v as number) & (1 << i)).join(", ");
		case "Axes":
			return ["X", "Y", "Z"].filter((_, i) => (v as number) & (1 << i)).join(", ");
		case "PhysicalProperties": {
			// Density, friction, elasticity, their weights, acoustic absorption (1 unless kept).
			const p = v as PhysicalValue;
			if (!(p.flag & 1)) return undefined;
			return [...p.values.slice(0, 5), p.values[5] ?? 1].map(f32).join(", ");
		}
		case "Content":
			// An asset link where a script sees a ContentId; a Content is not written.
			return engineType === "ContentId" ? contentText(v as ContentValue) : undefined;
		default:
			return undefined;
	}
}

/** The names a script reads a Content by: a decal's Texture and ColorMap, a mesh's MeshId. */
function contentNames(className: string, stored: string): string[] {
	if (!stored.endsWith("Content")) return [];
	const base = stored.slice(0, -"Content".length);
	const names = [SKY_FACES[base] ?? base, `${base}Id`, `${base}ID`];
	if (base === "Texture") names.push("ColorMap");
	return names.filter((n) => canSet(className, n));
}

/**
 * An attribute's value as JSON: a string, a bool or a number, and null for
 * any other kind, as Studio writes it.
 */
function attributeValue(type: number, bytes: Uint8Array): string | number | boolean | null {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	switch (type) {
		case 0x02:
			return text(bytes.subarray(4, 4 + view.getUint32(0, true)));
		case 0x03:
			return bytes[0] !== 0;
		case 0x04:
			return view.getInt32(0, true);
		case 0x05:
			return Math.fround(view.getFloat32(0, true));
		case 0x06:
			return view.getFloat64(0, true);
		default:
			return null;
	}
}

/** One instance's object, and what of it was left out. */
export function studioObject(inst: RbxInstance, leftOut: Set<string>): StudioJsonObject {
	const className = inst.className;
	const measured = CREATABLE.has(className);
	const defaults = defaultsOf(className);
	/** Script name to text, in the order found; the first found for a name stands. */
	const view = new Map<string, string>();
	/** For a class Studio cannot make: names whose value is the class's own, by Roswaal's defaults. */
	const unchanged = new Set<string>();
	const put = (name: string, value: string | undefined) => {
		if (value !== undefined && !view.has(name)) view.set(name, value);
	};

	for (const [stored, held] of inst.props) {
		if (INTERNAL.has(stored)) continue;
		const engine = findProperty(className, RENAMED[stored] ?? stored);
		const name = engine?.name ?? RENAMED[stored] ?? stored;
		const known = defaults.get(stored);
		// Nothing held, or what Roswaal's defaults hold.
		const isDefault =
			(held.type === "Ref" && held.value === null) ||
			(held.type === "Content" && (held.value as ContentValue).source === 0) ||
			(known ? same(known, held) : false);
		const scriptable = engine ? !readOnlyToScripts(className, engine.name) : false;

		// A Content: written under the ContentId names a script reads it by.
		if (held.type === "Content" && engine?.type !== "ContentId") {
			const names = measured ? contentNames(className, stored) : [];
			const value = contentText(held.value as ContentValue);
			for (const n of names) put(n, value);
			if ((!names.length || value === undefined) && scriptable && !isDefault)
				leftOut.add(`${name} (${engine?.type ?? held.type})`);
			continue;
		}
		const names = measured
			? (settable(className).get(name.toLowerCase()) ?? [])
			: scriptable
				? [name, ...(ALSO_AS[name] ? [ALSO_AS[name]] : [])]
				: [];
		// A part's BrickColor is its Color, which is written.
		if (held.type === "BrickColor" && name === "BrickColor" && inst.props.has("Color3uint8"))
			continue;
		const value = valueText(held, engine?.type);
		if (value === undefined || !names.length) {
			// Kept for the engine alone, or a kind Studio does not write.
			if (scriptable && !isDefault) leftOut.add(`${name} (${engine?.type ?? held.type})`);
			continue;
		}
		for (const n of names) {
			put(n, value);
			if (isDefault) unchanged.add(n);
		}

		if (held.type === "CFrame" && name === "CFrame") {
			const frame = held.value as CFrameValue;
			if (className === "Attachment") attachmentFrames(inst, frame, put);
			else if (
				canSet(className, "Orientation") ||
				(!measured && findProperty(className, "Orientation")?.name === "Orientation")
			) {
				// A part: where it is and how it is turned, to 3 decimal places.
				put("Position", frame.position.map(f32).join(", "));
				const turned = (angles: number[]) => angles.map((a) => f32(thousandths(a))).join(", ");
				put("Orientation", turned(orientationYxz(frame.rotation)));
				put("Rotation", turned(rotationXyz(frame.rotation)));
				if (isDefault || frame.position.every((c) => c === 0)) unchanged.add("Position");
				if (isDefault || frame.rotation.every((c, i) => c === IDENTITY[i]))
					for (const n of ["Orientation", "Rotation"]) unchanged.add(n);
			}
		}
	}

	if (measured) derived(inst, view, put);

	const out: StudioJsonObject = { ClassName: className };
	const defaultName = measured ? newValue(className, "Name") : className;
	if (inst.name !== defaultName) out.Name = inst.name;
	const written = [...view]
		.filter(([name, value]) => {
			if (!measured) return !unchanged.has(name);
			const initial = newValue(className, name);
			// Compared as values, so -0 is 0.
			return initial !== undefined && (initial === null || unsigned(initial) !== unsigned(value));
		})
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	for (const [name, value] of written) if (!(name in out)) out[name] = value;

	const attributes = inst.props.get("AttributesSerialize")?.value;
	if (attributes instanceof Uint8Array && attributes.length > 4) {
		const entries = attributeEntries(attributes);
		if (!entries) leftOut.add("attributes of a kind Roswaal does not read");
		for (const entry of entries ?? []) {
			const value = attributeValue(entry.type, entry.value);
			if (value === null) leftOut.add(`attribute ${entry.name}`);
			out[`$${entry.name}`] = value;
		}
	}
	const tags = inst.props.get("Tags")?.value;
	if (tags instanceof Uint8Array) for (const tag of tagsOf(tags)) out[`.${tag}`] = true;

	if (inst.children.length) leftOut.add("children");
	return out;
}

/** An attachment's frame, axes and orientation, in its part and in the world. */
function attachmentFrames(
	inst: RbxInstance,
	frame: CFrameValue,
	put: (name: string, value: string) => void,
): void {
	const parentFrame = inst.parent?.props.get("CFrame");
	const world =
		parentFrame?.type === "CFrame" ? times(parentFrame.value as CFrameValue, frame) : frame;
	// Unrounded, unlike a part's, and the sign of a zero kept.
	const angles = (a: number[]) => a.map(f32).join(", ");
	put("Position", frame.position.map(f32).join(", "));
	put("Orientation", angles(orientationYxz(frame.rotation)));
	put("Rotation", angles(rotationXyz(frame.rotation)));
	put("Axis", column(frame.rotation, 0));
	put("SecondaryAxis", column(frame.rotation, 1));
	put("WorldCFrame", cframeText(world));
	put("WorldPosition", world.position.map(f32).join(", "));
	// In a part that is not turned, the attachment's own turn, zeros' signs and all:
	// Studio's WorldOrientation, unlike its WorldCFrame, reads it so.
	const parentTurned =
		parentFrame?.type === "CFrame" &&
		(parentFrame.value as CFrameValue).rotation.some((c, i) => c !== IDENTITY[i]);
	put("WorldOrientation", angles(orientationYxz(parentTurned ? world.rotation : frame.rotation)));
	put("WorldAxis", column(world.rotation, 0));
	put("WorldSecondaryAxis", column(world.rotation, 1));
}

/** Properties a script reads that the file keeps under another: each from the one it reads. */
function derived(
	inst: RbxInstance,
	view: Map<string, string>,
	put: (name: string, value: string | undefined) => void,
): void {
	const className = inst.className;
	const from = (
		target: string,
		source: string,
		map: (v: string) => string | undefined = (v) => v,
	) => {
		const value = view.get(source);
		if (value !== undefined && canSet(className, target)) put(target, map(value));
	};
	from("Transparency", "BackgroundTransparency");
	from("TextWrap", "TextWrapped");
	from("Localize", "AutoLocalize");
	from("ConstrainedValue", "Value");
	from("CoordinateFrame", "CFrame");
	from("CornerRadius", "TopLeftRadius");
	from("Enabled", "Disabled", (v) => (v === "true" ? "false" : "true"));
	from("VelocitySpread", "SpreadAngle", (v) => v.split(", ")[0]);
	from("IgnoreGuiInset", "ScreenInsets", (v) => (v === "CoreUISafeInsets" ? "false" : "true"));
	from("FontSize", "TextSize", (v) => {
		const size = Math.floor(Number(v));
		return `Size${FONT_SIZES.find((s) => s >= size) ?? 96}`;
	});

	const face = inst.props.get("FontFace");
	if (face?.type === "Font" && canSet(className, "Font")) {
		const f = face.value as FontValue;
		const match = FONT_FACES.find(
			([, family, weight, style]) =>
				family === f.family && weight === f.weight && style === f.style,
		);
		put("Font", match ? match[0] : "Unknown");
	}

	// A model's pivot, where it is its primary part's.
	const primary = inst.props.get("PrimaryPart")?.value as RbxInstance | null | undefined;
	const primaryFrame = primary?.props.get("CFrame");
	if (primaryFrame?.type === "CFrame" && canSet(className, "WorldPivot"))
		put("WorldPivot", cframeText(primaryFrame.value as CFrameValue));
}

/** Attribute numbers sit right after the colon, as Studio writes them: `"$Health":100`. */
function studioText(value: unknown): string {
	return JSON.stringify(value, null, 4).replace(
		/^(\s*"\$(?:[^"\\]|\\.)*"): (-?\d[^,\n]*)(,?)$/gm,
		"$1:$2$3",
	);
}

/**
 * The instances as Studio's Copy as JSON writes them: an object for one, an
 * array for several, in the order given.
 */
export function studioJson(instances: readonly RbxInstance[]): StudioJson {
	const leftOut = new Set<string>();
	const objects = instances.map((inst) => studioObject(inst, leftOut));
	return {
		text: studioText(objects.length === 1 ? objects[0] : objects),
		leftOut: [...leftOut].sort(),
	};
}
