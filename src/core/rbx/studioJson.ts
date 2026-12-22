/**
 * Instances as Studio's Copy as JSON writes them (Studio 745 and later), so
 * text copied here pastes into Studio, and the other way once Paste is built.
 *
 * Flat: one object for one instance, an array for several, no children and
 * no references. Each object has `ClassName`, `Name` where it is not the
 * class's, and every property that differs from the class's default, by the
 * name a script uses, its value a string in the engine's text for it.
 * Attributes are `"$Name"` keys with JSON values; tags are `".Tag": true`.
 *
 * What is settled and what is guessed is in the research notes on Studio's
 * format: floats are written to 9 significant digits and colours to 6, as
 * `tostring` writes them; sequences and ranges to 6 with a trailing space.
 * A value whose text Studio has not been seen to write is left out, and
 * named in `leftOut`, rather than guessed at.
 */

import { ownTable } from "../ownTable.js";
import { ENGINE, findProperty, readOnlyToScripts } from "../robloxEngine.js";
import { attributeEntries, tagsOf } from "./attributes.js";
import { brickColorName } from "./brickColorNames.js";
import { defaultsOf } from "./classDefaults.js";
import type { CFrameValue, ContentValue, PhysicalValue, Prop, RbxInstance } from "./dom.js";
import { text } from "./dom.js";
import { orientationOf } from "./edit.js";

/** One instance's JSON object: string values for properties, JSON values for attributes. */
export type StudioJsonObject = Record<string, string | number | boolean>;

export interface StudioJson {
	/** Pretty-printed, as Studio's clipboard holds it. */
	text: string;
	/** What was not written, each named once: `Property (Type)`, `attribute Name`, `children`. */
	leftOut: string[];
}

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
 * A deprecated name Studio writes beside the property, as it does for a
 * part's FormFactor: both keys, the same value.
 */
const ALSO_AS: Record<string, string> = ownTable({ FormFactor: "formFactor" });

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
/** A colour channel, 0 to 1: 6 significant digits. */
const channel = (v: number) => gText(Math.fround(v), 6);
/** In a sequence or a range: 6 significant digits. */
const short = (v: number) => gText(Math.fround(v), 6);
/** An angle worked out here: no `-0`, which only the rotation's own numbers keep. */
const angle = (v: number) => f32(v === 0 ? 0 : v);

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** CFrame:ToEulerAnglesXYZ, in degrees: what a part's Rotation reads. */
function rotationXyz(r: readonly number[]): number[] {
	const deg = 180 / Math.PI;
	const y = Math.asin(Math.max(-1, Math.min(1, r[2])));
	return [Math.atan2(-r[5], r[8]) * deg, y * deg, Math.atan2(-r[1], r[0]) * deg];
}

function cframeText(frame: CFrameValue): string {
	return [...frame.position, ...frame.rotation].map(f32).join(", ");
}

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

/**
 * A property's value as Studio's JSON writes it, or undefined where its text
 * is not known: then it is left out. `engineType` is the catalogue's type,
 * which names an enum, and tells a ContentId from a Content.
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
			// The shortest text that reads back as the same double.
			return Object.is(v, -0) ? "-0" : String(v);
		case "String":
			return v instanceof Uint8Array ? printable(v) : undefined;
		case "Enum":
			return enumText(engineType, v as number);
		case "BrickColor":
			return brickColorName(v as number);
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
			return `${(v as number[][]).map((k) => k.map(short).join(" ")).join(" ")} `;
		case "ColorSequence":
			// Time, red, green, blue, envelope: as `tostring` writes each keypoint.
			return `${(v as number[][]).map((k) => k.map(short).join(" ")).join(" ")} `;
		case "Content": {
			// An asset link where a script sees a ContentId; a Content's own text is not known.
			const c = v as ContentValue;
			if (engineType !== "ContentId") return undefined;
			return c.source === 0 ? "" : c.source === 1 ? c.uri : undefined;
		}
		default:
			return undefined;
	}
}

/**
 * An attribute's value as JSON, or undefined for a type Studio's JSON has
 * not been seen to carry: a string, a bool or a number.
 */
function attributeValue(type: number, bytes: Uint8Array): string | number | boolean | undefined {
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
			return undefined;
	}
}

/** One instance's object, and what of it was left out. */
export function studioObject(inst: RbxInstance, leftOut: Set<string>): StudioJsonObject {
	const out: StudioJsonObject = { ClassName: inst.className };
	if (inst.name !== inst.className) out.Name = inst.name;
	const defaults = defaultsOf(inst.className);
	const props: [string, string][] = [];
	for (const [stored, prop] of inst.props) {
		if (INTERNAL.has(stored)) continue;
		const known = defaults.get(stored);
		if (known && same(known, prop)) continue;
		const engine = findProperty(inst.className, RENAMED[stored] ?? stored);
		// Kept in the file for the engine alone: nothing a script, or a paste, sets.
		if (!engine) continue;
		const name = engine.name;
		if (readOnlyToScripts(inst.className, name)) continue;
		// A part's BrickColor is its Color, which is written.
		if (prop.type === "BrickColor" && name === "BrickColor" && inst.props.has("Color3uint8"))
			continue;
		const value = valueText(prop, engine.type);
		if (value === undefined) {
			leftOut.add(`${name} (${engine.type})`);
			continue;
		}
		props.push([name, value]);
		if (ALSO_AS[name]) props.push([ALSO_AS[name], value]);
		// A part's CFrame comes with the Position, Orientation and Rotation it
		// gives, as Studio writes them: a paste that does not take CFrame yet
		// still places the part.
		if (prop.type === "CFrame" && name === "CFrame") {
			const frame = prop.value as CFrameValue;
			const has = (member: string) => findProperty(inst.className, member)?.name === member;
			if (has("Position") && frame.position.some((c) => c !== 0))
				props.push(["Position", frame.position.map(f32).join(", ")]);
			if (frame.rotation.some((c, i) => c !== IDENTITY[i])) {
				if (has("Orientation"))
					props.push(["Orientation", orientationOf(frame.rotation).map(angle).join(", ")]);
				if (has("Rotation"))
					props.push(["Rotation", rotationXyz(frame.rotation).map(angle).join(", ")]);
			}
		}
	}
	props.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	for (const [name, value] of props) if (!(name in out)) out[name] = value;

	const attributes = inst.props.get("AttributesSerialize")?.value;
	if (attributes instanceof Uint8Array && attributes.length > 4) {
		const entries = attributeEntries(attributes);
		if (!entries) leftOut.add("attributes of a kind Roswaal does not read");
		for (const entry of entries ?? []) {
			const value = attributeValue(entry.type, entry.value);
			if (value === undefined) leftOut.add(`attribute ${entry.name}`);
			else out[`$${entry.name}`] = value;
		}
	}
	const tags = inst.props.get("Tags")?.value;
	if (tags instanceof Uint8Array) for (const tag of tagsOf(tags)) out[`.${tag}`] = true;

	if (inst.children.length) leftOut.add("children");
	return out;
}

/**
 * The instances as Studio's Copy as JSON writes them: an object for one, an
 * array for several, in the order given.
 */
export function studioJson(instances: readonly RbxInstance[]): StudioJson {
	const leftOut = new Set<string>();
	const objects = instances.map((inst) => studioObject(inst, leftOut));
	const value = objects.length === 1 ? objects[0] : objects;
	return {
		text: JSON.stringify(value, null, 4),
		leftOut: [...leftOut].sort(),
	};
}
