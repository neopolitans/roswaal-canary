/**
 * Changing one property of one instance in a place.
 *
 * As in `writer.ts`, **only that value changes**. A binary place is copied
 * chunk for chunk, and the one `PROP` chunk that holds the value is opened,
 * has that instance's bytes replaced, and is sealed again; every other chunk
 * goes out as the bytes it came in as. An XML place has the text of the one
 * property element replaced and the rest of the file left as written.
 *
 * True or false, numbers, text, enums, colours and BrickColors; vectors,
 * sizes and UDims, a field a component; CFrames, as a position and an
 * orientation in degrees; and ColorSequences and NumberSequences, as their
 * keypoints. Only properties the engine lets a script set: not
 * read only, hidden or deprecated, and writable at no security level. `Name` and
 * `Source` are left out: a name is what the project's files find an instance
 * by, and a script's source is its project file's to write.
 *
 * The file written is checked before it is handed over, and refused unless
 * it holds the new value and everything else the old one did. A binary place
 * is checked where it changed: every chunk the write left is the bytes it
 * was, and the one it rewrote is read as the reader reads it, every value in
 * it held to what was asked for or to what the document has. An XML place,
 * a shared string, and a place whose document was read from other bytes are
 * read back whole.
 */

import { toBase64 } from "../base64.js";
import { md5 } from "../md5.js";
import { isInstanceClass, isSubclassOf } from "../roblox.js";
import type { EngineProperty } from "../robloxEngine.js";
import { ENGINE } from "../robloxEngine.js";
import {
	type BinaryLayout,
	type ClassChunk,
	columnKey,
	isBinaryRbx,
	layoutOf,
	noteValue,
	Reader,
	readInst,
	readValues,
	setLayout,
	slotIn,
} from "./binary.js";
import {
	type Chunk,
	chunkData,
	FIRST_CHUNK,
	putReferents,
	putU32,
	readChunks,
	readReferents,
	sealChunk,
	u32,
	zigzag,
} from "./chunks.js";
import { defaultsOf } from "./classDefaults.js";
import { exactly, sameBytes } from "./compare.js";
import {
	asRbxError,
	type CFrameValue,
	type Prop,
	type PropType,
	type RbxDocument,
	RbxError,
	type RbxInstance,
	text,
} from "./dom.js";
import { readRbx } from "./index.js";
import { LONGEST_NAME } from "./instanceRules.js";
import { isKeyRows, KEY_WIDTH, type SequenceType, sequenceProblem } from "./sequenceRules.js";
import {
	Bytes,
	binaryValues,
	float32Text,
	SharedStrings,
	TYPE_BYTE as WHOLE_TYPE_BYTE,
	xmlProperty,
} from "./serialize.js";
import { parseXml, type XmlElement } from "./xml.js";

/**
 * How a value is edited: a box to tick, a number, text, a list, a colour, a
 * field a component, or a CFrame's position and orientation.
 */
export type EditKind =
	| "bool"
	| "int"
	| "number"
	| "string"
	| "enum"
	| "color"
	| "brickcolor"
	| "vector"
	| "cframe"
	| "ref"
	| "flags"
	| "gradient"
	| "curve";

/** A CFrame as Studio's Properties shows it: where it is, and how it is turned. */
export interface CFrameEdit {
	position: number[];
	/** Degrees about X, Y and Z, applied Y, then X, then Z. */
	orientation: number[];
}

/** A MaterialVariant a part may use: its Name, and its BaseMaterial's value and name. */
export interface MaterialVariantChoice {
	name: string;
	material: number;
	materialName: string;
}

/** A property that may be changed, and its value as the editor edits it. */
export interface PropertyEdit {
	/** The name the file stores it under, which is what a change names. */
	stored: string;
	kind: EditKind;
	/**
	 * By kind: a boolean; a number for `int`, `number`, `enum` and
	 * `brickcolor`; text for `string`; `[r, g, b]` from 0 to 255 for `color`,
	 * in fractions where a float is kept (`keeps`);
	 * the components for `vector`, in `fields`' order; a `CFrameEdit` for
	 * `cframe`; the keypoints for `gradient` and `curve`, every number as the
	 * file has it (`ColorKeypoint`, `NumberKeypoint`).
	 */
	value: boolean | number | string | number[] | number[][] | CFrameEdit;
	/**
	 * For a `color` kept as floats: from 0 to 1 (`unit`), or past 1 too
	 * (`float`, where Studio was measured to keep it). Left out, whole bytes.
	 */
	keeps?: "unit" | "float";
	/** For a `gradient` or a `curve`: what a new instance of the class starts with, which Reset goes to. */
	initial?: number[][];
	/**
	 * For a vector, what each component is called: X, Y, Z; Scale, Offset. For
	 * `flags` (Faces, Axes), what each bit is called, lowest first: its `value`
	 * is the bits.
	 */
	fields?: string[];
	/** For a vector, which components are whole numbers: a UDim's offset. */
	whole?: boolean[];
	/** For an enum, its name. */
	enum?: string;
	/** For an enum, the items it may be set to: the current one, and every one not deprecated. */
	items?: { name: string; value: number }[];
	/**
	 * For a reference, the class what it points at must be: a Model's
	 * PrimaryPart is a BasePart, an ObjectValue's Value any Instance. Its
	 * `value` is the name of what it points at now, or empty for nothing.
	 */
	refClass?: string;
	/**
	 * For a reference that must point inside the instance that holds it: a
	 * Model's PrimaryPart is one of the Model's own parts.
	 */
	refWithin?: true;
	/**
	 * For a part's MaterialVariant: the MaterialVariants in the place's
	 * MaterialService, by name, each with its BaseMaterial, which picking it
	 * sets the part's Material to.
	 */
	variants?: MaterialVariantChoice[];
	/** An attribute rather than a property: `stored` is its name, and the change goes to `AttributesSerialize`. */
	attribute?: true;
	/** A Model's Scale: the change is a `scale` of the Model `to` it, and not of this one value. */
	scales?: true;
}

/**
 * Never changed here, whatever the engine allows: a script's Source is the
 * project's to write. A Name is changed on anything but a service, which
 * `propertyEdit` and `describeInstance` decide, knowing the instance.
 */
const KEPT = new Set(["Source"]);

/** Why `name` cannot be an instance's, or undefined if it can. */
export function nameProblem(name: string): string | undefined {
	if (name === "") return "An instance needs a name";
	if (name.length > LONGEST_NAME) return `A name is at most ${LONGEST_NAME} characters`;
	// eslint-disable-next-line no-control-regex
	if (/[\x00-\x1f]/.test(name)) return "A name cannot hold a line break or a tab";
	return undefined;
}

/** Tags that mean a script cannot set the property, or should not. */
const UNSETTABLE = new Set(["ReadOnly", "NotScriptable", "Hidden", "Deprecated"]);

/** Whether the engine lets a script set this property. */
export function settable(engine: EngineProperty): boolean {
	if (engine.deprecated) return false;
	if ((engine.tags ?? []).some((tag) => UNSETTABLE.has(tag))) return false;
	const security = engine.security;
	const write = typeof security === "string" ? security : security?.write;
	return write === undefined || write === "None";
}

const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;

/** The most a channel past 1 is set to here, 0 to 255 being 0 to 1: a thousand times white. */
const MOST_COLOUR = 255_000;

/** The most text a string property is given here: far past any a developer types. */
const LONGEST_TEXT = 200_000;

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder("utf-8", { fatal: true });

/** Text that is printable, for a string property worth editing as text. */
function editableText(bytes: Uint8Array): string | undefined {
	let s: string;
	try {
		s = fromUtf8.decode(bytes);
	} catch {
		return undefined;
	}
	// eslint-disable-next-line no-control-regex
	return /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s) ? undefined : s;
}

/**
 * How a stored property is edited, or undefined when it is not: the engine
 * does not let a script set it, or its value is not one of the simple kinds.
 */
export function editFor(
	stored: string,
	prop: Prop,
	engine: EngineProperty | undefined,
): PropertyEdit | undefined {
	if (!engine || KEPT.has(engine.name) || KEPT.has(stored) || !settable(engine)) return undefined;
	const type = engine.type;
	const v = prop.value;
	switch (prop.type) {
		case "Bool":
			return type === "boolean" ? { stored, kind: "bool", value: v as boolean } : undefined;
		case "Int32":
			return type === "int" ? { stored, kind: "int", value: v as number } : undefined;
		case "Int64": {
			const n = Number(v as bigint);
			return type === "int64" && Number.isSafeInteger(n)
				? { stored, kind: "int", value: n }
				: undefined;
		}
		case "Float32":
		case "Float64":
			return type === "float" || type === "double" || type === "number"
				? { stored, kind: "number", value: v as number }
				: undefined;
		case "String": {
			if (type !== "string" && type !== "ContentId") return undefined;
			const s = editableText(v as Uint8Array);
			return s === undefined ? undefined : { stored, kind: "string", value: s };
		}
		case "Enum": {
			const found = ENGINE.enums[type];
			if (!found) return undefined;
			const items = found.items
				.filter((item) => !item.deprecated || item.value === v)
				.map(({ name, value }) => ({ name, value }));
			return { stored, kind: "enum", value: v as number, enum: type, items };
		}
		case "Color3":
			return type === "Color3" ? floatColour(stored, engine, v as number[]) : undefined;
		case "Color3uint8":
			return type === "Color3" ? { stored, kind: "color", value: [...(v as number[])] } : undefined;
		case "BrickColor":
			return type === "BrickColor" ? { stored, kind: "brickcolor", value: v as number } : undefined;
		case "Ref": {
			if (!isInstanceClass(type)) return undefined;
			return {
				stored,
				kind: "ref",
				value: (v as RbxInstance | null)?.name ?? "",
				refClass: type,
				...(engine.name === "PrimaryPart" ? { refWithin: true as const } : {}),
			};
		}
		case "Faces":
		case "Axes":
			return type === prop.type
				? {
						stored,
						kind: "flags",
						value: v as number,
						fields: prop.type === "Faces" ? [...FACE_NAMES] : [...AXIS_NAMES],
					}
				: undefined;
		case "ColorSequence":
		case "NumberSequence":
			// One the engine would not make is shown, not changed here: the
			// editors keep every rule, and would mend what they were not asked to.
			if (type !== prop.type || sequenceProblem(prop.type, v)) return undefined;
			return {
				stored,
				kind: prop.type === "ColorSequence" ? "gradient" : "curve",
				value: (v as number[][]).map((key) => [...key]),
			};
		case "OptionalCFrame":
		case "CFrame": {
			// An OptionalCFrame with nothing in it -- a model with no pivot of its own -- is left alone.
			if (type !== "CFrame" || !v) return undefined;
			const cf = v as CFrameValue;
			return {
				stored,
				kind: "cframe",
				value: { position: [...cf.position], orientation: orientationOf(cf.rotation) },
			};
		}
		default: {
			const vector = VECTORS[prop.type];
			if (!vector || type !== vector.engine) return undefined;
			return {
				stored,
				kind: "vector",
				value: [...(v as number[])],
				fields: vector.fields,
				...(vector.whole ? { whole: vector.whole } : {}),
			};
		}
	}
}

/**
 * The Color3 properties that keep a value past 1, each measured in Studio on
 * 23 Dec 2026 by setting one and reading it back. One not here is held to 0
 * to 1 when it is edited: SurfaceAppearance.Color, EmissiveTint and the like
 * were measured to clamp, and Lighting's were not measured.
 */
const PAST_ONE: Readonly<Record<string, readonly string[]>> = {
	Light: ["Color"],
	Highlight: ["FillColor", "OutlineColor"],
	Decal: ["Color3"],
	Fire: ["Color", "SecondaryColor"],
	Smoke: ["Color"],
	Sparkles: ["SparkleColor"],
	ColorCorrectionEffect: ["TintColor"],
	Atmosphere: ["Color", "Decay"],
	Clouds: ["Color"],
	GuiBase3d: ["Color3"],
	SelectionBox: ["SurfaceColor3"],
	Color3Value: ["Value"],
	Clothing: ["Color3"],
	BodyColors: [
		"HeadColor3",
		"TorsoColor3",
		"LeftArmColor3",
		"RightArmColor3",
		"LeftLegColor3",
		"RightLegColor3",
	],
};
let pastOne: ReadonlySet<EngineProperty> | null = null;
const keepsPastOne = (engine: EngineProperty): boolean => {
	pastOne ??= new Set(
		Object.entries(PAST_ONE).flatMap(([name, own]) =>
			(ENGINE.classes[name]?.properties ?? []).filter((p) => own.includes(p.name)),
		),
	);
	return pastOne.has(engine);
};

/** 0 to 255: the whole number a file's 32 bits were made from, where they were; else in full. */
const near255 = (c: number): number => {
	const whole = Math.round(c * 255);
	return Math.fround(whole / 255) === Math.fround(c) ? whole : c * 255;
};

/**
 * A float Color3 as it is edited, to the last digit. One it could not be put
 * back from is shown and not changed here: below 0 anywhere, or past 1 where
 * that is not known to be kept.
 */
function floatColour(
	stored: string,
	engine: EngineProperty,
	v: readonly number[],
): PropertyEdit | undefined {
	const keeps = keepsPastOne(engine) ? "float" : "unit";
	if (v.some((c) => !Number.isFinite(c) || c < 0 || (c > 1 && keeps === "unit"))) return undefined;
	return { stored, kind: "color", value: v.map(near255), keeps };
}

/** A Faces value's bits, lowest first, as Enum.NormalId numbers them; an Axes value's. */
const FACE_NAMES = ["Right", "Top", "Back", "Left", "Bottom", "Front"] as const;
const AXIS_NAMES = ["X", "Y", "Z"] as const;

/** The kinds of vector, by how the file stores them: the engine's name and each component's. */
const VECTORS: Partial<Record<PropType, { engine: string; fields: string[]; whole?: boolean[] }>> =
	{
		Vector3: { engine: "Vector3", fields: ["X", "Y", "Z"] },
		Vector2: { engine: "Vector2", fields: ["X", "Y"] },
		UDim: { engine: "UDim", fields: ["Scale", "Offset"], whole: [false, true] },
		UDim2: {
			engine: "UDim2",
			fields: ["X Scale", "X Offset", "Y Scale", "Y Offset"],
			whole: [false, true, false, true],
		},
		NumberRange: { engine: "NumberRange", fields: ["Min", "Max"] },
		Rect: { engine: "Rect", fields: ["Min X", "Min Y", "Max X", "Max Y"] },
	};

const DEG = 180 / Math.PI;

/** Studio's Orientation: a rotation, row-major, as degrees about X, Y and Z, applied Y, X, Z. */
export function orientationOf(r: readonly number[]): number[] {
	const rx = Math.asin(Math.max(-1, Math.min(1, -r[5])));
	// Straight up or down, Y and Z are one turn, and neither can be read as elsewhere: all of it is Y's.
	if (Math.hypot(r[2], r[8]) < 1e-6) return [rx * DEG, Math.atan2(-r[6], r[0]) * DEG, 0];
	const ry = Math.atan2(r[2], r[8]);
	const rz = Math.atan2(r[3], r[4]);
	return [rx * DEG, ry * DEG, rz * DEG];
}

/** The rotation an orientation in degrees is: about Y, then X, then Z. Row-major. */
export function rotationOf([x, y, z]: readonly number[]): number[] {
	const [cx, sx] = [Math.cos(x / DEG), Math.sin(x / DEG)];
	const [cy, sy] = [Math.cos(y / DEG), Math.sin(y / DEG)];
	const [cz, sz] = [Math.cos(z / DEG), Math.sin(z / DEG)];
	return [
		cy * cz + sy * sx * sz,
		-cy * sz + sy * sx * cz,
		sy * cx,
		cx * sz,
		cx * cz,
		-sx,
		-sy * cz + cy * sx * sz,
		sy * sz + cy * sx * cz,
		cy * cx,
	];
}

/**
 * The new value in the form the place stores it, from what the editor sent.
 * Throws `RbxError`, worded for the developer, for a value the property
 * cannot hold.
 */
export function storedValue(
	edit: PropertyEdit,
	prop: Prop,
	input: unknown,
	/** For a reference, the instance an index names: the outline's numbering. */
	instanceAt?: (index: number) => RbxInstance | undefined,
	/** The instance that holds it, for a reference that must point inside it (`refWithin`). */
	owner?: RbxInstance,
): unknown {
	const name = edit.stored;
	const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
	switch (edit.kind) {
		case "bool":
			if (typeof input !== "boolean") throw new RbxError(`${name} is true or false`);
			return input;
		case "int":
			if (!whole(input)) throw new RbxError(`${name} is a whole number`);
			if (prop.type === "Int64") {
				if (!Number.isSafeInteger(input)) throw new RbxError(`${input} is too large for ${name}`);
				return BigInt(input);
			}
			if (input < INT32_MIN || input > INT32_MAX)
				throw new RbxError(`${name} is a whole number from ${INT32_MIN} to ${INT32_MAX}`);
			return input;
		case "number":
			if (typeof input !== "number" || !Number.isFinite(input))
				throw new RbxError(`${name} is a number`);
			return prop.type === "Float32" ? Math.fround(input) : input;
		case "string": {
			if (typeof input !== "string") throw new RbxError(`${name} is text`);
			if (name === "Name") {
				const problem = nameProblem(input);
				if (problem) throw new RbxError(problem);
			}
			if (input.length > LONGEST_TEXT)
				throw new RbxError(`${name} takes at most ${LONGEST_TEXT} characters`);
			// eslint-disable-next-line no-control-regex
			if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input))
				throw new RbxError(`${name} cannot hold control characters`);
			return utf8.encode(input);
		}
		case "enum": {
			const items = ENGINE.enums[edit.enum ?? ""]?.items ?? [];
			if (!whole(input) || !items.some((item) => item.value === input))
				throw new RbxError(`${input} is not one of Enum.${edit.enum}`);
			return input;
		}
		case "color": {
			const bytes = prop.type === "Color3uint8";
			const most = edit.keeps === "float" ? MOST_COLOUR : 255;
			if (
				!Array.isArray(input) ||
				input.length !== 3 ||
				!input.every(
					(c) => typeof c === "number" && c >= 0 && c <= most && (!bytes || Number.isInteger(c)),
				)
			)
				throw new RbxError(`${name} is three numbers from 0 to ${most}`);
			return bytes ? [...input] : input.map((c: number) => c / 255);
		}
		case "brickcolor":
			if (!whole(input) || input < 1 || input > 0xffff)
				throw new RbxError(`${name} is a BrickColor number`);
			return input;
		case "vector": {
			const fields = edit.fields ?? [];
			if (
				!Array.isArray(input) ||
				input.length !== fields.length ||
				!input.every((n) => typeof n === "number" && Number.isFinite(n))
			)
				throw new RbxError(`${name} is ${fields.length} numbers: ${fields.join(", ")}`);
			edit.whole?.forEach((isWhole, i) => {
				if (isWhole && (!whole(input[i]) || input[i] < INT32_MIN || input[i] > INT32_MAX))
					throw new RbxError(`${name}'s ${fields[i]} is a whole number`);
			});
			if (prop.type === "NumberRange" && input[0] > input[1])
				throw new RbxError(`${name}'s Min is above its Max`);
			return [...input];
		}
		case "ref": {
			// Nothing is an answer: a Model with no PrimaryPart, an empty ObjectValue.
			if (input === null) return null;
			const target = whole(input) ? instanceAt?.(input) : undefined;
			if (!target) throw new RbxError(`${name} points at an instance in the place, or at nothing`);
			if (!isSubclassOf(target.className, edit.refClass))
				throw new RbxError(
					`${name} is a ${edit.refClass}, and ${target.name} is a ${target.className}`,
				);
			if (edit.refWithin && owner && !isInside(target, owner))
				throw new RbxError(
					`${name} is one of ${owner.name}'s own, and ${target.name} is not in it`,
				);
			if (target.ref === undefined)
				throw new RbxError(`"${target.name}" has no identity in the file`);
			return target;
		}
		case "gradient":
		case "curve": {
			const type = edit.kind === "gradient" ? "ColorSequence" : "NumberSequence";
			const problem = sequenceProblem(type, input);
			if (problem) throw new RbxError(`${name} ${problem}`);
			const keys = input as number[][];
			// A colour past 0 to 1 is kept where the place has it already, and not made here.
			const colour = (key: number[]) => key.slice(1, 4).map(Math.fround);
			const held = new Set((edit.value as number[][]).map((key) => colour(key).join()));
			if (
				edit.kind === "gradient" &&
				keys.some((key) => colour(key).some((c) => c < 0 || c > 1) && !held.has(colour(key).join()))
			)
				throw new RbxError(`${name}'s colours are from 0 to 1`);
			return keys.map((key) => key.map(Math.fround));
		}
		case "flags": {
			const bits = (1 << (edit.fields?.length ?? 0)) - 1;
			if (!whole(input) || input < 0 || input > bits)
				throw new RbxError(`${name} is any of ${(edit.fields ?? []).join(", ")}`);
			return input;
		}
		case "cframe": {
			const given = input as Partial<CFrameEdit> | null;
			const three = (v: unknown): v is number[] =>
				Array.isArray(v) &&
				v.length === 3 &&
				v.every((n) => typeof n === "number" && Number.isFinite(n));
			if (!given || typeof given !== "object" || !three(given.position))
				throw new RbxError(`${name}'s Position is three numbers: X, Y, Z`);
			if (given.orientation !== undefined && !three(given.orientation))
				throw new RbxError(`${name}'s Orientation is three numbers of degrees: X, Y, Z`);
			// Turned only when an orientation was given: a position alone keeps the
			// rotation exactly, rather than as it rounds through degrees.
			const was = prop.value as CFrameValue;
			return {
				position: [given.position[0], given.position[1], given.position[2]],
				rotation: given.orientation ? rotationOf(given.orientation) : [...was.rotation],
			} satisfies CFrameValue;
		}
	}
}

/** Whether `inst` is `owner` or inside it. */
function isInside(inst: RbxInstance, owner: RbxInstance): boolean {
	for (let at: RbxInstance | null = inst; at; at = at.parent) if (at === owner) return true;
	return false;
}

/** Whether two stored values are the same value. */
function same(type: PropType, a: unknown, b: unknown): boolean {
	// The same instance, whichever reading of the file it came from.
	if (type === "Ref")
		return ((a as RbxInstance | null)?.ref ?? null) === ((b as RbxInstance | null)?.ref ?? null);
	if (a instanceof Uint8Array && b instanceof Uint8Array)
		return a.length === b.length && a.every((x, i) => x === b[i]);
	// Floats as the file holds them: 32 bits, whichever format read them.
	const numbers = (x: readonly number[], y: readonly number[]) =>
		x.length === y.length && x.every((n, i) => Math.fround(n) === Math.fround(y[i]));
	if (type === "OptionalCFrame" && (a === null || b === null)) return a === b;
	if (type === "CFrame" || type === "OptionalCFrame") {
		const [p, q] = [a as CFrameValue, b as CFrameValue];
		return numbers(p.position, q.position) && numbers(p.rotation, q.rotation);
	}
	if (type === "NumberSequence" || type === "ColorSequence") {
		const [p, q] = [a as number[][], b as number[][]];
		return p.length === q.length && p.every((key, i) => numbers(key, q[i]));
	}
	if (Array.isArray(a) && Array.isArray(b)) {
		if (type === "Color3uint8") return a.length === b.length && a.every((x, i) => x === b[i]);
		return numbers(a, b);
	}
	if (type === "Float32") return Math.fround(a as number) === Math.fround(b as number);
	return a === b;
}

/**
 * The place with `inst`'s property `stored` holding `value`, which is in the
 * form `storedValue` gives. Nothing else in the file changes.
 */
export function writeProperty(
	bytes: Uint8Array,
	doc: RbxDocument,
	inst: RbxInstance,
	stored: string,
	value: unknown,
	options: WriteOptions = {},
): Uint8Array {
	return writeProperties(bytes, doc, [{ inst, stored, value }], options);
}

/** How `writeProperties` checks what it wrote. */
export interface WriteOptions {
	/** Read the whole file back, whatever was written: for a place just given a property it lacked. */
	whole?: boolean;
}

/** One value `writeProperties` writes: `inst`'s `stored`, in the form `storedValue` gives. */
export interface PropertyWrite {
	inst: RbxInstance;
	stored: string;
	value: unknown;
}

/**
 * The place with each of `writes` written, in one pass over the file: a drag
 * moves every part of a Model at once. Nothing else in the file changes, and
 * the file is checked once, every value in it. A shared string is written
 * alone.
 */
export function writeProperties(
	bytes: Uint8Array,
	doc: RbxDocument,
	writes: readonly PropertyWrite[],
	options: WriteOptions = {},
): Uint8Array {
	if (writes.length === 0) return bytes;
	const edits = typed(writes);
	if (edits.length > 1 && edits.some((e) => e.type === "SharedString"))
		throw new RbxError("a shared string is written on its own");
	let out: Uint8Array;
	if (doc.format === "binary") {
		if (!isBinaryRbx(bytes)) throw new RbxError("the document was read from a different file");
		// The document's layout, when the document is the reading of these bytes.
		const layout = layoutFor(doc, bytes);
		out = writeBinary(
			bytes,
			edits.map((e) => ({ ...e, ref: e.ref as number })),
			layout,
		);
		// Checked where it changed, unless it is to be read back whole.
		const whole = options.whole || edits.some((e) => e.type === "SharedString");
		const write = layout && !whole ? checkWritten(bytes, out, doc, layout, edits) : undefined;
		if (write) {
			checked = { bytes: out, write };
			return out;
		}
	} else {
		out = writeXml(
			new TextDecoder().decode(bytes),
			edits.map((e) => ({ ...e, referent: String(e.ref) })),
		);
	}

	// Read back: each new value where it was asked for, and nothing lost.
	const again = readRbx(out);
	if (again.instances.length !== doc.instances.length)
		throw new RbxError("the place lost an instance being written, so it was left as it was");
	const byRef = new Map(again.instances.map((other) => [other.ref, other]));
	for (const e of edits) {
		const now = byRef.get(e.ref)?.props.get(e.stored);
		if (!now || !same(e.type, now.value, e.value))
			throw new RbxError(
				`${e.stored} did not read back as written, so the place was left as it was`,
			);
	}
	readBack = { bytes: out, doc: again };
	return out;
}

/** One value written: `PropertyWrite`'s, the instance's referent, and the type the document has the property as. */
interface TypedWrite extends PropertyWrite {
	ref: number | string;
	type: PropType;
}

function typed(writes: readonly PropertyWrite[]): TypedWrite[] {
	return writes.map(({ inst, stored, value }) => {
		if (inst.ref === undefined) throw new RbxError(`"${inst.name}" has no identity in the file`);
		const prop = inst.props.get(stored);
		if (!prop) throw new RbxError(`"${inst.name}" has no ${stored} in the file`);
		return { inst, ref: inst.ref, stored, type: prop.type, value };
	});
}

/**
 * Whether `out` is the binary place `before` with `writes` made and nothing
 * else changed, judged where the two differ: `writeProperties`' own check of
 * what it wrote. `doc` is the reading of `before`, as it was before the write.
 * Throws `RbxError` for a file that is anything else. False when it cannot
 * judge that way -- `doc` is not a reading of `before`, or a shared string
 * was written -- which is when `writeProperties` reads the file back whole.
 */
export function checkWrite(
	before: Uint8Array,
	out: Uint8Array,
	doc: RbxDocument,
	writes: readonly PropertyWrite[],
): boolean {
	const edits = typed(writes);
	const layout = edits.some((e) => e.type === "SharedString") ? undefined : layoutFor(doc, before);
	return layout !== undefined && checkWritten(before, out, doc, layout, edits) !== undefined;
}

/** `doc`'s layout, when `doc` is the reading of `bytes`: of these bytes, or of others the same. */
function layoutFor(doc: RbxDocument, bytes: Uint8Array): BinaryLayout | undefined {
	const layout = layoutOf(doc);
	return layout && sameBytes(layout.source, bytes) ? layout : undefined;
}

/** One value a checked write wrote: the property as the written place reads. */
export interface PropertyChange {
	inst: RbxInstance;
	stored: string;
	prop: Prop;
}

/**
 * A write `writeProperties` checked where the place changed: what the holder
 * of the document needs to have it read as the written place does, without
 * reading that place. See `applyChecked`.
 */
export interface CheckedWrite {
	/** The document written to: the reading of the place as it was. */
	doc: RbxDocument;
	/**
	 * Each value written, decoded from the chunk it was written into, so a
	 * float is the 32 bits the file holds and a CFrame's rotation its matrix:
	 * `doc` with these in place is what reading the written place gives.
	 */
	changes: readonly PropertyChange[];
	/** `doc`'s layout when the write was checked: still its layout while nothing else has changed it. */
	from: BinaryLayout;
	/** The written place's layout. */
	to: BinaryLayout;
}

/** The write `writeProperties` last checked where the place changed, by the bytes written. */
let checked: { bytes: Uint8Array; write: CheckedWrite } | null = null;

/**
 * What a checked write changed, once, by the bytes `writeProperties` handed
 * over; undefined for bytes it read back whole (`takeReadBack` has those) and
 * for any others. To be taken as soon as the write returns: the next write
 * takes its place.
 */
export function takeChecked(bytes: Uint8Array): CheckedWrite | undefined {
	if (checked?.bytes !== bytes) return undefined;
	const { write } = checked;
	checked = null;
	return write;
}

/**
 * Makes `write.doc` the reading of the place written: each changed property
 * a new `Prop` in the old one's place in its instance's map -- no value is
 * changed where it stands, so whatever holds an old one keeps what it held --
 * and a new Name the instance's name too, as the reader gives it. `renamed`
 * says one was, which is when an outline made from the document is stale.
 *
 * Undefined, the document untouched, when it has changed since the write was
 * checked: it is the reading of some other place by now, and the place
 * written has to be read.
 */
export function applyChecked(write: CheckedWrite): { renamed: boolean } | undefined {
	if (layoutOf(write.doc) !== write.from) return undefined;
	let renamed = false;
	for (const { inst, stored, prop } of write.changes) {
		inst.props.set(stored, prop);
		// Its class's columns, where an instance change keeps them, have it too.
		noteValue(write.to, inst, stored, prop.value);
		if (stored === "Name" && prop.type === "String") {
			inst.name = text(prop.value);
			renamed = true;
		}
	}
	setLayout(write.doc, write.to);
	return { renamed };
}

/** The edits to one column of a class: one PROP chunk's. */
interface CheckedColumn {
	cls: ClassChunk;
	edits: TypedWrite[];
	/** The column as the written file has it, once its chunk is read: a value an instance. */
	values?: unknown[];
}

/**
 * Checks `out`, written from `before` with `edits` made, where it differs
 * from `before`. `layout` is the reading of `before` the edits' instances are
 * from. Throws `RbxError` unless `out` is `before` with each edit's value in
 * place and nothing else changed:
 *
 * - the same chunks through `END`, and nothing after it;
 * - the header, and every chunk no edit names, byte for byte what it was;
 * - each chunk that differs a `PROP` chunk of an edited column, read with the
 *   reader's own `readValues`, its instances in the order the written file's
 *   `INST` chunk lists them: every edited value what was asked for, and every
 *   other what the document has.
 *
 * Answers what was written, for the document to take: each value as the
 * written file reads, and that file's layout, its chunks where they now are.
 * Undefined, with nothing judged, when the instances are not of `layout`:
 * the caller reads the file back whole.
 */
function checkWritten(
	before: Uint8Array,
	out: Uint8Array,
	doc: RbxDocument,
	layout: BinaryLayout,
	edits: readonly TypedWrite[],
): CheckedWrite | undefined {
	const columns = new Map<string, CheckedColumn>();
	for (const e of edits) {
		const classId = layout.ids.get(e.inst.className);
		const cls = classId === undefined ? undefined : layout.classes.get(classId);
		if (!cls || slotIn(cls, e.inst) === undefined) return undefined;
		const key = columnKey(classId as number, e.stored);
		const column = columns.get(key) ?? { cls, edits: [] };
		column.edits.push(e);
		columns.set(key, column);
	}
	const fail = (what: string): never => {
		throw new RbxError(`${what} did not read back as written, so the place was left as it was`);
	};
	const changes: PropertyChange[] = [];
	try {
		const was = readChunks(before);
		const now = readChunks(out);
		const end = now[now.length - 1].whole;
		if (
			now.length !== was.length ||
			end.byteOffset - out.byteOffset + end.length !== out.length ||
			!sameBytes(before.subarray(0, FIRST_CHUNK), out.subarray(0, FIRST_CHUNK))
		)
			fail("The place's chunks");
		for (let i = 0; i < now.length; i++) {
			if (sameBytes(was[i].whole, now[i].whole)) continue;
			if (was[i].name !== "PROP" || now[i].name !== "PROP") fail(`A ${was[i].name.trim()} chunk`);
			const r = new Reader(chunkData(now[i]));
			const classId = r.u32();
			const stored = text(r.string());
			const typeByte = r.u8();
			const column = columns.get(columnKey(classId, stored));
			// A column no edit names, or the second chunk of one.
			if (!column || column.values) return fail(stored);
			// The chunk that was this column's: its header is as it was. By the
			// index, and by the chunk as it was where the index says otherwise.
			const entry = layout.chunks[i];
			if (entry?.classId !== classId || entry.prop !== stored || entry.type !== typeByte) {
				const old = new Reader(chunkData(was[i]));
				if (old.u32() !== classId || text(old.string()) !== stored || old.u8() !== typeByte)
					fail(stored);
			}
			const { cls } = column;
			const type = column.edits[0].type;
			if (typeByte !== TYPE_BYTE[type] || !listsAs(now, layout, classId, cls)) fail(stored);
			const decoded = readValues(r, typeByte, cls.instances.length, []);
			if (!decoded || decoded[0] !== type) return fail(stored);
			const values =
				type === "Ref"
					? decoded[1].map((ref) => layout.byRef.get(ref as number) ?? null)
					: decoded[1];
			column.values = values;
			const edited = new Set(column.edits.map((e) => slotIn(cls, e.inst)));
			cls.instances.forEach((inst, slot) => {
				if (edited.has(slot)) return;
				const kept = inst.props.get(stored);
				if (!kept || kept.type !== type || !exactly(kept.value, values[slot]))
					fail(`${inst.name}.${stored}`);
			});
		}
		for (const { cls, edits: asked, values } of columns.values())
			for (const e of asked) {
				// A chunk left byte for byte holds what the document has.
				const value = values
					? values[slotIn(cls, e.inst) as number]
					: e.inst.props.get(e.stored)?.value;
				if (!same(e.type, value, e.value)) fail(e.stored);
				if (values) changes.push({ inst: e.inst, stored: e.stored, prop: { type: e.type, value } });
			}
		// The written file's index: what each chunk is has not changed, and
		// where each is has, after a chunk rewritten to another length.
		const to: BinaryLayout = {
			...layout,
			source: out,
			at: now.map((chunk) => chunk.whole.byteOffset - out.byteOffset),
			sizes: now.map((chunk) => chunk.whole.length),
		};
		return { doc, changes, from: layout, to };
	} catch (error) {
		throw asRbxError(error, "the file is damaged");
	}
}

/**
 * Whether the written file lists class `classId`'s instances as `cls` has
 * them: its `INST` chunk, found by the index and read as the reader reads it.
 */
function listsAs(
	chunks: readonly Chunk[],
	layout: BinaryLayout,
	classId: number,
	cls: ClassChunk,
): boolean {
	const lists = (chunk: Chunk | undefined): boolean | undefined => {
		if (chunk?.name !== "INST") return undefined;
		const data = chunkData(chunk);
		if (u32(data, 0) !== classId) return undefined;
		const { refs } = readInst(new Reader(data));
		return (
			refs.length === cls.instances.length &&
			refs.every((ref, slot) => cls.instances[slot].ref === ref)
		);
	};
	const indexed = lists(chunks[layout.insts.get(classId) ?? -1]);
	if (indexed !== undefined) return indexed;
	// Not where the index has it: found as it was before there was an index.
	for (const chunk of chunks) {
		const found = lists(chunk);
		if (found !== undefined) return found;
	}
	return false;
}

/**
 * The place `writeProperties` last read back, by the bytes it read: the host
 * loads those same bytes next, and parsed them a second time, a whole large
 * place for each edit, undo and redo (the author's iPad, 16 Dec 2026).
 */
let readBack: { bytes: Uint8Array; doc: RbxDocument } | null = null;

/**
 * Keeps `doc`, read from `bytes` to check a write made elsewhere, for
 * `takeReadBack`: an instance added, moved or deleted reads its place back
 * whole too (`instances.ts`), and the host parsed those bytes again after it.
 */
export function keepReadBack(bytes: Uint8Array, doc: RbxDocument): void {
	readBack = { bytes, doc };
}

/** The document already read from exactly these bytes by a write, once; else undefined. */
export function takeReadBack(bytes: Uint8Array): RbxDocument | undefined {
	if (readBack?.bytes !== bytes) return undefined;
	const { doc } = readBack;
	readBack = null;
	return doc;
}

/**
 * The properties a place may lack, which Studio writes for every instance,
 * and the type it writes each as: Tags are shared, since most are the same.
 */
export const ADDED_IF_MISSING: ReadonlyMap<string, "String" | "SharedString"> = new Map([
	["AttributesSerialize", "String"],
	["Tags", "SharedString"],
]);

/**
 * What an instance holds for a property its file does not store: the empty
 * attributes or tags Studio writes for every instance, or the value a fresh
 * one of its class starts with (`classDefaults.ts`), which is what Studio
 * gives it on opening the file. Undefined where the file stores it, and where
 * no default is known: a guess would be written into the place as though
 * Studio had chosen it, so such a property stays unshown and unchanged.
 */
export function unstoredValue(inst: RbxInstance, stored: string): Prop | undefined {
	if (inst.props.has(stored)) return undefined;
	const empty = ADDED_IF_MISSING.get(stored);
	if (empty) return { type: empty, value: new Uint8Array(0) };
	return defaultsOf(inst.className).get(stored);
}

/**
 * The place with property `stored` added to every instance of `className`
 * that lacks it, each given `prop`'s value: a place Roswaal wrote keeps only
 * what it set, where Studio's keeps every property of a class. The one value
 * wanted is then written over it as any other is. In a binary place this is
 * one new `PROP` chunk, the rest of the file as it was; in an XML place, one
 * element in each instance's properties, or with `only` in those named alone.
 */
export function withProperty(
	given: Uint8Array,
	doc: RbxDocument,
	className: string,
	stored: string,
	prop: Prop,
	only?: ReadonlySet<RbxInstance["ref"]>,
): Uint8Array {
	const type = prop.type;
	if (doc.format === "binary") {
		const typeByte = WHOLE_TYPE_BYTE[type];
		if (typeByte === undefined) throw new RbxError(`${stored} is a ${type}, which is not added`);
		// A shared one points every instance at its entry in the table, added if new.
		const { bytes, index } =
			type === "SharedString"
				? withShared(given, prop.value as Uint8Array)
				: { bytes: given, index: 0 };
		const parts: Uint8Array[] = [bytes.subarray(0, FIRST_CHUNK)];
		let found: { classId: number; count: number } | null = null;
		let added = false;
		for (const chunk of readChunks(bytes)) {
			if (chunk.name === "INST") {
				const data = chunkData(chunk);
				const nameLength = u32(data, 4);
				const name = new TextDecoder().decode(data.subarray(8, 8 + nameLength));
				if (name === className)
					found = { classId: u32(data, 0), count: u32(data, 8 + nameLength + 1) };
			}
			// A column the reader skipped is still a column: a second of the
			// same name would leave Studio to pick one.
			if (chunk.name === "PROP" && found && !added) {
				const data = chunkData(chunk);
				if (u32(data, 0) === found.classId) {
					const nameLength = u32(data, 4);
					if (new TextDecoder().decode(data.subarray(8, 8 + nameLength)) === stored)
						throw new RbxError(`the file keeps ${className}.${stored} in a form not read here`);
				}
			}
			// Every class's properties come before the parents.
			if (chunk.name === "PRNT" && found && !added) {
				const w = new Bytes();
				w.u32(found.classId);
				w.string(stored);
				w.u8(typeByte);
				if (type === "SharedString") w.transposed(Array(found.count).fill(index));
				else
					binaryValues(
						w,
						`${className}.${stored}`,
						type,
						Array(found.count).fill(prop.value),
						new Map(),
						new SharedStrings(),
					);
				parts.push(sealChunk("PROP", w.done()));
				added = true;
			}
			parts.push(chunk.whole);
		}
		if (!added) throw new RbxError(`the file has no ${className} to give ${stored}`);
		const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
		let o = 0;
		for (const part of parts) {
			out.set(part, o);
			o += part.length;
		}
		return out;
	}

	let source = new TextDecoder().decode(given);
	if (type === "SharedString") {
		const value = prop.value as Uint8Array;
		source = withSharedXml(source, sharedKey(value), value);
	}
	// Written as a whole place writes it, the shared string under the key just filed.
	const element = xmlProperty(className, stored, prop, () => undefined, new SharedStrings());
	const at: number[] = [];
	const visit = (el: XmlElement) => {
		if (el.name === "Item" && el.attrs.class === className) {
			const props = el.children.find((c) => c.name === "Properties");
			const asked = !only || only.has(el.attrs.referent);
			if (asked && props && !props.children.some((c) => c.attrs.name === stored))
				at.push(props.end);
		}
		el.children.forEach(visit);
	};
	visit(parseXml(source));
	let out = source;
	for (const end of at.sort((a, b) => b - a))
		out = `${out.slice(0, end)}${element}${out.slice(end)}`;
	return utf8.encode(out);
}

/**
 * The place without property `stored` of `className`: what `withProperty`
 * added, taken out. In a binary place its `PROP` chunk goes, which is every
 * instance's of the class; in an XML place the element goes from the
 * instances of `refs`. Whoever asks has seen that nothing is lost by it.
 */
export function withoutProperty(
	given: Uint8Array,
	doc: RbxDocument,
	className: string,
	stored: string,
	refs: ReadonlySet<RbxInstance["ref"]>,
): Uint8Array {
	if (doc.format === "binary") {
		const parts: Uint8Array[] = [given.subarray(0, FIRST_CHUNK)];
		let classId: number | undefined;
		for (const chunk of readChunks(given)) {
			if (chunk.name === "INST" || chunk.name === "PROP") {
				const data = chunkData(chunk);
				const name = new TextDecoder().decode(data.subarray(8, 8 + u32(data, 4)));
				if (chunk.name === "INST" && name === className) classId = u32(data, 0);
				if (chunk.name === "PROP" && name === stored && u32(data, 0) === classId) continue;
			}
			parts.push(chunk.whole);
		}
		const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
		let o = 0;
		for (const part of parts) {
			out.set(part, o);
			o += part.length;
		}
		return out;
	}
	const source = new TextDecoder().decode(given);
	const gone: [number, number][] = [];
	const visit = (el: XmlElement) => {
		if (el.name === "Item" && el.attrs.class === className && refs.has(el.attrs.referent)) {
			const props = el.children.find((c) => c.name === "Properties");
			// From the tag that opens it, which has no `<` in it but its own, to the end of the one that closes it.
			for (const c of props?.children ?? [])
				if (c.attrs.name === stored) {
					const closed = c.start === c.end && source.startsWith("/>", c.end - 2);
					gone.push([
						source.lastIndexOf("<", c.start - 1),
						closed ? c.end : source.indexOf(">", c.end) + 1,
					]);
				}
		}
		el.children.forEach(visit);
	};
	visit(parseXml(source));
	let out = source;
	for (const [start, end] of gone.sort((a, b) => b[0] - a[0]))
		out = out.slice(0, start) + out.slice(end);
	return utf8.encode(out);
}

/** The key a shared string is filed under here: its MD5. Studio's own keys are only names. */
export function sharedKey(value: Uint8Array): string {
	return toBase64(md5(value));
}

/**
 * The binary place with `value` in its table of shared strings, and where it
 * is: the entry already holding it, or a new one at the end. A place with no
 * table gets one before its instances, where Studio writes it.
 */
function withShared(bytes: Uint8Array, value: Uint8Array): { bytes: Uint8Array; index: number } {
	const chunks = readChunks(bytes);
	const table = chunks.find((c) => c.name === "SSTR");
	const entries: { hash: Uint8Array; value: Uint8Array }[] = [];
	if (table) {
		const data = chunkData(table);
		const count = u32(data, 4);
		let p = 8;
		for (let i = 0; i < count; i++) {
			const hash = data.subarray(p, p + 16);
			const length = u32(data, p + 16);
			entries.push({ hash, value: data.subarray(p + 20, p + 20 + length) });
			p += 20 + length;
		}
	}
	const known = entries.findIndex(
		(e) => e.value.length === value.length && e.value.every((b, i) => b === value[i]),
	);
	if (known !== -1) return { bytes, index: known };
	entries.push({ hash: md5(value), value });

	const size = 8 + entries.reduce((sum, e) => sum + 20 + e.value.length, 0);
	const data = new Uint8Array(size);
	putU32(data, 4, entries.length);
	let p = 8;
	for (const e of entries) {
		data.set(e.hash.subarray(0, 16), p);
		putU32(data, p + 16, e.value.length);
		data.set(e.value, p + 20);
		p += 20 + e.value.length;
	}
	const sealed = sealChunk("SSTR", data);
	const parts: Uint8Array[] = [bytes.subarray(0, FIRST_CHUNK)];
	let placed = false;
	for (const chunk of chunks) {
		if (chunk.name === "SSTR") {
			parts.push(sealed);
			placed = true;
			continue;
		}
		if (!placed && chunk.name === "INST") {
			parts.push(sealed);
			placed = true;
		}
		parts.push(chunk.whole);
	}
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let o = 0;
	for (const part of parts) {
		out.set(part, o);
		o += part.length;
	}
	return { bytes: out, index: entries.length - 1 };
}

/** The XML place with `value` filed under `key` in its SharedStrings, made if there are none. */
export function withSharedXml(source: string, key: string, value: Uint8Array): string {
	const roblox = parseXml(source).children.find((c) => c.name === "roblox");
	if (!roblox) throw new RbxError("not a Roblox XML place: there is no <roblox> element");
	const table = roblox.children.find((c) => c.name === "SharedStrings");
	if (table?.children.some((c) => c.attrs.md5 === key)) return source;
	const entry = `<SharedString md5="${key}">${toBase64(value)}</SharedString>`;
	const at = table ? table.end : roblox.end;
	const text = table ? entry : `<SharedStrings>${entry}</SharedStrings>`;
	return `${source.slice(0, at)}${text}${source.slice(at)}`;
}

// ---------------------------------------------------------------------------
// Binary
// ---------------------------------------------------------------------------

/** The type byte a PROP chunk carries, for the types written here. */
const TYPE_BYTE: Partial<Record<PropType, number>> = {
	String: 1,
	Bool: 2,
	Int32: 3,
	Float32: 4,
	Float64: 5,
	UDim: 6,
	UDim2: 7,
	BrickColor: 11,
	Color3: 12,
	Vector2: 13,
	Vector3: 14,
	CFrame: 16,
	Enum: 18,
	OptionalCFrame: 30,
	NumberSequence: 21,
	ColorSequence: 22,
	NumberRange: 23,
	Rect: 24,
	Ref: 19,
	Color3uint8: 26,
	Int64: 27,
	SharedString: 28,
};

/** Bytes a value takes, for the fixed-size types. */
const SIZE: Record<number, number> = {
	2: 1,
	3: 4,
	4: 4,
	5: 8,
	6: 8,
	7: 16,
	11: 4,
	12: 12,
	13: 8,
	14: 12,
	18: 4,
	19: 4,
	28: 4,
	23: 8,
	24: 16,
	26: 3,
	27: 8,
};

const bits = new DataView(new ArrayBuffer(8));

/** A float's bits with the sign moved to the bottom, as the format stores them. */
function rotated(v: number): number {
	bits.setFloat32(0, v);
	const b = bits.getUint32(0);
	return ((b << 1) | (b >>> 31)) >>> 0;
}

/** One big-endian u32 into a transposed array: its byte k at `base + k * count + slot`. */
function putTransposed(out: Uint8Array, base: number, count: number, slot: number, v: number) {
	for (let k = 0; k < 4; k++) out[base + k * count + slot] = (v >>> (24 - 8 * k)) & 255;
}

/** One value into a binary place: the instance by its referent. */
interface BinaryEdit {
	inst: RbxInstance;
	ref: number;
	stored: string;
	type: PropType;
	value: unknown;
	/** The instance's class, and where it stands among that class's instances. */
	target?: { classId: number; slot: number; count: number };
	written?: boolean;
}

/**
 * `bytes` with each of `edits` written. `layout`, when given, is the reading
 * of `bytes` the edits' instances are from: its index says which chunk each
 * edit is in, so only those are opened. Without one, or where the file is not
 * as the index says, every `INST` and `PROP` chunk is opened to find them, as
 * they always were: the bytes written are the same either way.
 */
function writeBinary(bytes: Uint8Array, edits: BinaryEdit[], layout?: BinaryLayout): Uint8Array {
	for (const e of edits) {
		if (TYPE_BYTE[e.type] === undefined)
			throw new RbxError(`a ${e.type} value is not written here`);
		// A shared string is an index into the place's table, which takes the value first.
		if (e.type === "SharedString") {
			const shared = withShared(bytes, e.value as Uint8Array);
			bytes = shared.bytes;
			e.value = shared.index;
			// No longer the bytes the index is of.
			layout = undefined;
		}
	}
	const chunks = readChunks(bytes);
	const found = layout && rewrittenByIndex(bytes, chunks, layout, edits);
	if (found) {
		const parts = [bytes.subarray(0, FIRST_CHUNK)];
		chunks.forEach((chunk, i) => {
			parts.push(found.get(i) ?? chunk.whole);
		});
		const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
		let o = 0;
		for (const part of parts) {
			out.set(part, o);
			o += part.length;
		}
		return out;
	}

	const byRef = new Map<number, BinaryEdit[]>();
	for (const e of edits) byRef.set(e.ref, [...(byRef.get(e.ref) ?? []), e]);
	const parts: Uint8Array[] = [bytes.subarray(0, FIRST_CHUNK)];

	for (const chunk of chunks) {
		const { name, whole } = chunk;
		if (name !== "INST" && name !== "PROP") {
			parts.push(whole);
			continue;
		}
		const data = chunkData(chunk);
		const classId = u32(data, 0);
		const nameLength = u32(data, 4);
		if (name === "INST") {
			const count = u32(data, 8 + nameLength + 1);
			readReferents(data, 8 + nameLength + 5, count).forEach((ref, slot) => {
				for (const e of byRef.get(ref) ?? []) e.target = { classId, slot, count };
			});
			parts.push(whole);
			continue;
		}
		const label = new TextDecoder().decode(data.subarray(8, 8 + nameLength));
		const here = edits.filter((e) => e.target?.classId === classId && e.stored === label);
		if (here.length === 0) {
			parts.push(whole);
			continue;
		}
		parts.push(rewrittenChunk(data, 8 + nameLength, label, here));
		for (const e of here) e.written = true;
	}
	const missed = edits.find((e) => !e.written);
	if (missed) throw new RbxError(`the file stores no ${missed.stored} for this instance`);

	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let o = 0;
	for (const part of parts) {
		out.set(part, o);
		o += part.length;
	}
	return out;
}

/**
 * A PROP chunk, sealed, with `here` written into it: the edits to its column,
 * each with its `target`. `data` is the chunk's payload, `at` where its type
 * byte is, and `label` its property's name.
 */
function rewrittenChunk(
	data: Uint8Array,
	at: number,
	label: string,
	here: readonly BinaryEdit[],
): Uint8Array {
	const typeByte = TYPE_BYTE[here[0].type] as number;
	if (data[at] !== typeByte) throw new RbxError(`${label} is not stored as a ${here[0].type}`);
	let out = data;
	// CFrames are rebuilt a chunk at a time, every value in it at once.
	if (typeByte === 16 || typeByte === 30) {
		const values = new Map(here.map((e) => [e.target!.slot, e.value as CFrameValue]));
		const count = here[0].target!.count;
		out =
			typeByte === 16
				? patchCFrame(data, at + 1, count, values)
				: patchOptionalCFrame(data, at + 1, count, values);
	} else for (const e of here) out = patch(out, at + 1, typeByte, e.target!, e.value);
	return sealChunk("PROP", out);
}

/**
 * The chunks `edits` rewrite, each sealed, by where it stands among `chunks`:
 * found by `layout`'s index, with only them and their classes' `INST` chunks
 * opened. Undefined, nothing written, unless the file is as the index says:
 * the same chunks at the same places; each edit's class's `INST` chunk where
 * the index has it, listing the instance at the slot the layout gives it; and
 * its column's `PROP` chunk where the index has it, its own header -- its
 * class, its property's name and its type -- the index's. A stale index, or
 * a wrong one, is found out here and costs the scan of every chunk: the
 * chunk and the slot written to are the file's own word, never the index's.
 */
function rewrittenByIndex(
	bytes: Uint8Array,
	chunks: readonly Chunk[],
	layout: BinaryLayout,
	edits: readonly BinaryEdit[],
): Map<number, Uint8Array> | undefined {
	if (chunks.length !== layout.chunks.length) return undefined;
	for (let i = 0; i < chunks.length; i++) {
		const { name, whole } = chunks[i];
		if (
			name !== layout.chunks[i].name ||
			whole.byteOffset - bytes.byteOffset !== layout.at[i] ||
			whole.length !== layout.sizes[i]
		)
			return undefined;
	}
	// Each column's edits in the order given, as the scan takes them; the
	// edits are copied, so a scan after this finds them as they came.
	const columns = new Map<number, BinaryEdit[]>();
	const listed = new Map<number, number[]>();
	for (const e of edits) {
		const classId = layout.ids.get(e.inst.className);
		const cls = classId === undefined ? undefined : layout.classes.get(classId);
		const slot = cls && slotIn(cls, e.inst);
		const at = classId === undefined ? undefined : layout.columns.get(columnKey(classId, e.stored));
		if (classId === undefined || slot === undefined || at === undefined) return undefined;
		// The class's instances as the file lists them, read as the scan reads them.
		let refs = listed.get(classId);
		if (!refs) {
			const chunk = chunks[layout.insts.get(classId) ?? -1];
			if (chunk?.name !== "INST") return undefined;
			const data = chunkData(chunk);
			if (data.length < 8 || u32(data, 0) !== classId) return undefined;
			const nameLength = u32(data, 4);
			refs = readReferents(data, 8 + nameLength + 5, u32(data, 8 + nameLength + 1));
			listed.set(classId, refs);
		}
		if (refs[slot] !== e.ref) return undefined;
		const target = { classId, slot, count: refs.length };
		columns.set(at, [...(columns.get(at) ?? []), { ...e, target }]);
	}
	const out = new Map<number, Uint8Array>();
	for (const [at, here] of columns) {
		const entry = layout.chunks[at];
		if (chunks[at].name !== "PROP") return undefined;
		const data = chunkData(chunks[at]);
		if (data.length < 9) return undefined;
		const nameLength = u32(data, 4);
		const label = new TextDecoder().decode(data.subarray(8, 8 + nameLength));
		// The chunk's own header, before anything is written into it.
		if (
			u32(data, 0) !== here[0].target?.classId ||
			label !== here[0].stored ||
			entry.classId !== u32(data, 0) ||
			entry.prop !== label ||
			entry.type !== data[8 + nameLength]
		)
			return undefined;
		out.set(at, rewrittenChunk(data, 8 + nameLength, label, here));
	}
	return out;
}

/** A PROP chunk's payload with one instance's value replaced. */
function patch(
	data: Uint8Array,
	base: number,
	type: number,
	{ slot, count }: { slot: number; count: number },
	value: unknown,
): Uint8Array {
	if (type === 1) return patchString(data, base, slot, count, value as Uint8Array);
	if (type === 16) return patchCFrame(data, base, count, new Map([[slot, value as CFrameValue]]));
	if (type === 30)
		return patchOptionalCFrame(data, base, count, new Map([[slot, value as CFrameValue]]));
	if (type === 21 || type === 22)
		return patchSequence(
			data,
			base,
			{ slot, count },
			type === 21 ? "NumberSequence" : "ColorSequence",
			value,
		);
	if (data.length !== base + count * SIZE[type])
		throw new RbxError("a property chunk is not the length its values need");
	const out = data.slice();
	switch (type) {
		case 2:
			out[base + slot] = value ? 1 : 0;
			break;
		case 28:
			// Where the value is in the place's table of shared strings.
			putTransposed(out, base, count, slot, value as number);
			break;
		case 19: {
			// Each referent is the difference from the one before, so the run is
			// read, changed in one place and written again. -1 is nothing.
			const refs = readReferents(data, base, count);
			refs[slot] = ((value as RbxInstance | null)?.ref as number | undefined) ?? -1;
			putReferents(out, base, refs);
			break;
		}
		case 3:
			putTransposed(out, base, count, slot, zigzag(value as number));
			break;
		case 4:
			putTransposed(out, base, count, slot, rotated(value as number));
			break;
		case 5:
			new DataView(out.buffer, out.byteOffset, out.byteLength).setFloat64(
				base + 8 * slot,
				value as number,
				true,
			);
			break;
		case 11:
		case 18:
			putTransposed(out, base, count, slot, (value as number) >>> 0);
			break;
		// Floats a component at a time, each component's run after the last.
		case 12:
		case 13:
		case 14:
		case 24:
			(value as number[]).forEach((c, i) =>
				putTransposed(out, base + i * 4 * count, count, slot, rotated(c)),
			);
			break;
		case 6: {
			const [scale, offset] = value as number[];
			putTransposed(out, base, count, slot, rotated(scale));
			putTransposed(out, base + 4 * count, count, slot, zigzag(offset));
			break;
		}
		case 7: {
			// Stored X scale, Y scale, then X offset, Y offset.
			const [xs, xo, ys, yo] = value as number[];
			putTransposed(out, base, count, slot, rotated(xs));
			putTransposed(out, base + 4 * count, count, slot, rotated(ys));
			putTransposed(out, base + 8 * count, count, slot, zigzag(xo));
			putTransposed(out, base + 12 * count, count, slot, zigzag(yo));
			break;
		}
		case 23: {
			// Two little-endian floats a value, one value after another.
			const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
			const [min, max] = value as number[];
			view.setFloat32(base + 8 * slot, min, true);
			view.setFloat32(base + 8 * slot + 4, max, true);
			break;
		}
		case 26:
			(value as number[]).forEach((c, i) => {
				out[base + i * count + slot] = c;
			});
			break;
		case 27: {
			const v = value as bigint;
			let z = BigInt.asUintN(64, (v << 1n) ^ (v >> 63n));
			for (let k = 7; k >= 0; k--) {
				out[base + k * count + slot] = Number(z & 255n);
				z >>= 8n;
			}
			break;
		}
	}
	return out;
}

/**
 * CFrames are a rotation each -- a byte naming one of the 24 square turns, or
 * 0 and the whole matrix -- then every X, every Y and every Z. The rotations
 * are not all one size, so the chunk is rebuilt: the changed one as its
 * matrix, the others as the bytes they were.
 */
/**
 * An OptionalCFrame column: a CFrame column under its own type byte, then a
 * Bool column under its own, saying which values are there. The value goes in
 * the first and is marked there in the second.
 */
function patchOptionalCFrame(
	data: Uint8Array,
	base: number,
	count: number,
	values: ReadonlyMap<number, CFrameValue>,
): Uint8Array {
	if (data[base] !== 16) throw new RbxError("an OptionalCFrame without its CFrames");
	// The Bool column is the last `count` bytes, after its type byte.
	const flags = data.length - count;
	if (data[flags - 1] !== 2) throw new RbxError("an OptionalCFrame without its flags");
	const out = patchCFrame(data, base + 1, count, values, count + 1);
	for (const slot of values.keys()) out[out.length - count + slot] = 1;
	return out;
}

/**
 * `values` by their slot written into a CFrame column. `tail` bytes after the
 * positions are kept as they are: an OptionalCFrame's flags.
 */
function patchCFrame(
	data: Uint8Array,
	base: number,
	count: number,
	values: ReadonlyMap<number, CFrameValue>,
	tail = 0,
): Uint8Array {
	const rotations: Uint8Array[] = [];
	let at = base;
	for (let i = 0; i < count; i++) {
		if (at >= data.length) throw new RbxError("a property chunk ends in the middle of a value");
		const size = data[at] === 0 ? 37 : 1;
		rotations.push(data.subarray(at, at + size));
		at += size;
	}
	if (data.length - at !== 12 * count + tail)
		throw new RbxError("a property chunk is not the length its values need");
	for (const [slot, value] of values) {
		const matrix = new Uint8Array(37);
		const view = new DataView(matrix.buffer);
		value.rotation.forEach((c, i) => view.setFloat32(1 + 4 * i, c, true));
		rotations[slot] = matrix;
	}

	const head = base + rotations.reduce((sum, r) => sum + r.length, 0);
	const out = new Uint8Array(head + 12 * count + tail);
	out.set(data.subarray(0, base), 0);
	let o = base;
	for (const r of rotations) {
		out.set(r, o);
		o += r.length;
	}
	out.set(data.subarray(at), head);
	for (const [slot, value] of values)
		value.position.forEach((c, i) =>
			putTransposed(out, head + i * 4 * count, count, slot, rotated(c)),
		);
	return out;
}

/** Strings are each a length and their bytes, one after another: rebuilt. */
function patchString(
	data: Uint8Array,
	base: number,
	slot: number,
	count: number,
	value: Uint8Array,
): Uint8Array {
	const values: Uint8Array[] = [];
	let at = base;
	for (let i = 0; i < count; i++) {
		if (at + 4 > data.length) throw new RbxError("a property chunk ends in the middle of a value");
		const n = u32(data, at);
		if (at + 4 + n > data.length)
			throw new RbxError("a property chunk ends in the middle of a value");
		values.push(i === slot ? value : data.subarray(at + 4, at + 4 + n));
		at += 4 + n;
	}
	if (at !== data.length) throw new RbxError("a property chunk is not the length its values need");
	const out = new Uint8Array(base + values.reduce((sum, v) => sum + 4 + v.length, 0));
	out.set(data.subarray(0, base), 0);
	let o = base;
	for (const v of values) {
		putU32(out, o, v.length);
		out.set(v, o + 4);
		o += 4 + v.length;
	}
	return out;
}

/**
 * Sequences are each a count and their keypoints, one after another: rebuilt,
 * every other one the bytes it was.
 */
function patchSequence(
	data: Uint8Array,
	base: number,
	{ slot, count }: { slot: number; count: number },
	type: SequenceType,
	value: unknown,
): Uint8Array {
	// An undo's value comes from outside: rows of another width would shift every value after them.
	if (!isKeyRows(type, value)) throw new RbxError(`a ${type} is a list of keypoints`);
	const size = 4 * KEY_WIDTH[type];
	let at = base;
	let from = base;
	let to = base;
	for (let i = 0; i < count; i++) {
		if (at + 4 > data.length) throw new RbxError("a property chunk ends in the middle of a value");
		const end = at + 4 + size * u32(data, at);
		if (end > data.length) throw new RbxError("a property chunk ends in the middle of a value");
		if (i === slot) [from, to] = [at, end];
		at = end;
	}
	if (at !== data.length || to === from)
		throw new RbxError("a property chunk is not the length its values need");
	const length = 4 + size * value.length;
	const out = new Uint8Array(data.length - (to - from) + length);
	out.set(data.subarray(0, from), 0);
	putU32(out, from, value.length);
	const view = new DataView(out.buffer);
	(value as number[][]).flat().forEach((n, i) => view.setFloat32(from + 4 + 4 * i, n, true));
	out.set(data.subarray(to), from + length);
	return out;
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

/** The element a type is written as, for the types written here. */
const ELEMENT: Partial<Record<PropType, string>> = {
	String: "string",
	Bool: "bool",
	Int32: "int",
	Int64: "int64",
	Float32: "float",
	Float64: "double",
	Enum: "token",
	BrickColor: "BrickColor",
	Color3: "Color3",
	Color3uint8: "Color3uint8",
	Vector2: "Vector2",
	Vector3: "Vector3",
	UDim: "UDim",
	UDim2: "UDim2",
	NumberRange: "NumberRange",
	NumberSequence: "NumberSequence",
	ColorSequence: "ColorSequence",
	Rect: "Rect2D",
	CFrame: "CoordinateFrame",
	OptionalCFrame: "OptionalCoordinateFrame",
	Ref: "Ref",
	SharedString: "SharedString",
};

const R = ["R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"];

/** The child elements a type keeps its components in, and each one's text. */
function childFields(type: PropType, value: unknown): [string, string][] | undefined {
	const f = float32Text;
	const v = value as number[];
	switch (type) {
		case "Vector3":
			return [
				["X", f(v[0])],
				["Y", f(v[1])],
				["Z", f(v[2])],
			];
		case "Vector2":
			return [
				["X", f(v[0])],
				["Y", f(v[1])],
			];
		case "UDim":
			return [
				["S", f(v[0])],
				["O", String(v[1])],
			];
		case "UDim2":
			return [
				["XS", f(v[0])],
				["XO", String(v[1])],
				["YS", f(v[2])],
				["YO", String(v[3])],
			];
		case "CFrame": {
			const cf = value as CFrameValue;
			return [
				["X", f(cf.position[0])],
				["Y", f(cf.position[1])],
				["Z", f(cf.position[2])],
				...R.map((n, i): [string, string] => [n, f(cf.rotation[i])]),
			];
		}
		default:
			return undefined;
	}
}

/** One splice per child, each its component's text; undefined when any child is missing. */
function spliceChildren(el: XmlElement, fields: [string, string][]) {
	const found = fields.map(([n]) => el.children.find((c) => c.name === n));
	if (!found.every(Boolean)) return undefined;
	return found.map((c, i) => ({ start: c!.start, end: c!.end, text: fields[i][1] }));
}

const escapeText = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One value into an XML place: the instance by its referent. */
interface XmlEdit {
	referent: string;
	stored: string;
	type: PropType;
	value: unknown;
}

type Splice = { start: number; end: number; text: string };

function writeXml(source: string, edits: readonly XmlEdit[]): Uint8Array {
	const wanted = new Set(edits.map((e) => e.referent));
	const items = new Map<string, XmlElement>();
	const visit = (el: XmlElement) => {
		if (items.size === wanted.size) return;
		if (el.name === "Item" && wanted.has(el.attrs.referent)) items.set(el.attrs.referent, el);
		el.children.forEach(visit);
	};
	visit(parseXml(source));
	const splices: Splice[] = [];
	for (const { referent, stored, type, value } of edits) {
		const props = items.get(referent)?.children.find((c) => c.name === "Properties");
		const el = props?.children.find((c) => c.attrs.name === stored);
		if (!el) throw new RbxError(`the file stores no ${stored} for this instance`);
		if (type === "SharedString") {
			// The key in the element, the value in the table at the end of the file.
			if (el.name !== ELEMENT[type]) throw new RbxError(`${stored} is not stored as a ${type}`);
			const key = sharedKey(value as Uint8Array);
			const keyed = `${source.slice(0, el.start)}${key}${source.slice(el.end)}`;
			return utf8.encode(withSharedXml(keyed, key, value as Uint8Array));
		}
		splices.push(...xmlSplices(source, el, stored, type, value));
	}

	// From the end, so each splice leaves the offsets before it where they were.
	splices.sort((a, b) => b.start - a.start);
	let out = source;
	for (const s of splices) out = out.slice(0, s.start) + s.text + out.slice(s.end);
	return utf8.encode(out);
}

/** The splices that write `value` into one property's element. */
function xmlSplices(
	source: string,
	el: XmlElement,
	stored: string,
	type: PropType,
	value: unknown,
): Splice[] {
	// An asset link is a String to the reader, kept in a Content element;
	// attributes and tags are too, kept as base64 in a BinaryString.
	const link = type === "String" && el.name === "Content";
	const binary = type === "String" && el.name === "BinaryString";
	if (el.name !== ELEMENT[type] && !link && !binary)
		throw new RbxError(`${stored} is not stored as a ${type}`);

	const splices: Splice[] = [];
	if (binary) {
		splices.push(content(source, el, toBase64(value as Uint8Array)));
	} else if (link) {
		const url = new TextDecoder().decode(value as Uint8Array);
		splices.push(content(source, el, url ? `<url>${escapeText(url)}</url>` : "<null></null>"));
	} else if (type === "OptionalCFrame") {
		// The value inside its CFrame element, each component in its own.
		const fields = childFields("CFrame", value)!;
		const inner = el.children.find((c) => c.name === "CFrame");
		const each = inner && spliceChildren(inner, fields);
		if (each) splices.push(...each);
		else
			splices.push(
				content(
					source,
					el,
					`<CFrame>${fields.map(([n, t]) => `<${n}>${t}</${n}>`).join("")}</CFrame>`,
				),
			);
	} else if (childFields(type, value)) {
		// Each component's own element, so the file keeps its layout; written
		// out whole only when one is missing.
		const fields = childFields(type, value)!;
		const each = spliceChildren(el, fields);
		if (each) splices.push(...each);
		else splices.push(content(source, el, fields.map(([n, t]) => `<${n}>${t}</${n}>`).join("")));
	} else if (type === "Rect") {
		const [x0, y0, x1, y1] = (value as number[]).map(float32Text);
		const ends = ["min", "max"].map((n) => el.children.find((c) => c.name === n));
		const each = ends.every(Boolean)
			? [
					spliceChildren(ends[0]!, [
						["X", x0],
						["Y", y0],
					]),
					spliceChildren(ends[1]!, [
						["X", x1],
						["Y", y1],
					]),
				]
			: [];
		if (each.length && each.every(Boolean))
			splices.push(...each.flat().filter((s) => s !== undefined));
		else
			splices.push(
				content(
					source,
					el,
					`<min><X>${x0}</X><Y>${y0}</Y></min><max><X>${x1}</X><Y>${y1}</Y></max>`,
				),
			);
	} else if (type === "NumberRange") {
		const [min, max] = (value as number[]).map(float32Text);
		splices.push(content(source, el, `${min} ${max} `));
	} else if (type === "NumberSequence" || type === "ColorSequence") {
		if (!isKeyRows(type, value)) throw new RbxError(`a ${type} is a list of keypoints`);
		const numbers = (value as number[][]).flat().map(float32Text);
		splices.push(content(source, el, `${numbers.join(" ")} `));
	} else if (type === "Color3") {
		const rgb = (value as number[]).map(String);
		const parts = ["R", "G", "B"].map((n) => el.children.find((c) => c.name === n));
		if (parts.every(Boolean))
			parts.forEach((p, i) => splices.push({ start: p!.start, end: p!.end, text: rgb[i] }));
		else splices.push(content(source, el, `<R>${rgb[0]}</R><G>${rgb[1]}</G><B>${rgb[2]}</B>`));
	} else {
		splices.push(content(source, el, xmlText(type, value, el)));
	}
	return splices;
}

/**
 * An element's content replaced by `text`. One written `<string name="X"/>`
 * has no content to replace, so its whole tag is rewritten as an opening and
 * a closing one around the text.
 */
function content(
	source: string,
	el: XmlElement,
	text: string,
): { start: number; end: number; text: string } {
	if (el.start === el.end && source.slice(el.start - 2, el.start) === "/>") {
		const start = source.lastIndexOf("<", el.start - 1);
		const tag = source.slice(start, el.start - 2).trimEnd();
		return { start, end: el.end, text: `${tag}>${text}</${el.name}>` };
	}
	return { start: el.start, end: el.end, text };
}

function xmlText(type: PropType, value: unknown, el: XmlElement): string {
	switch (type) {
		case "String":
			return escapeText(new TextDecoder().decode(value as Uint8Array));
		case "Bool":
			return value ? "true" : "false";
		case "Ref":
			return String((value as RbxInstance | null)?.ref ?? "null");
		case "Color3uint8": {
			// The top byte is kept as the file had it: Studio writes FF there.
			const top = (Number(el.text.trim()) >>> 24) & 255 || 255;
			const [r, g, b] = value as number[];
			return String(((top << 24) | (r << 16) | (g << 8) | b) >>> 0);
		}
		default:
			return String(value);
	}
}
