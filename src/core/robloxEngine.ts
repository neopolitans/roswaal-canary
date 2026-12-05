/**
 * The Roblox engine as its documentation describes it: every class, enum,
 * datatype, global and library, with their members. Generated into
 * `robloxEngine.json` by `scripts/build-engine.mjs`; refresh it with
 * `npm run build:engine` and read the diff.
 *
 * The summaries and deprecation notes are text from Roblox's Creator
 * Documentation (https://github.com/Roblox/creator-docs), (c) Roblox
 * Corporation, used under CC BY 4.0
 * (https://creativecommons.org/licenses/by/4.0/), each shortened to one
 * sentence with its markup removed. A member's note that points to another
 * deprecated member is shown as that member's note (`currentNote`). They are
 * not covered by Roswaal's 0BSD licence; see ATTRIBUTIONS.md.
 *
 * `ENGINE` also holds the few old spellings `legacyMembers.ts` lists, which
 * the documentation has dropped and the engine still runs. Those are written
 * by hand and their words are Roswaal's own.
 */

import { LEGACY_MEMBERS, type LegacyMember, legacyNote, legacySummary } from "./legacyMembers.js";
import data from "./robloxEngine.json" with { type: "json" };

export interface EngineParam {
	name: string;
	type: string;
	default?: string;
}

/** What every member carries: its words, and where it may be used. */
export interface EngineMember {
	name: string;
	summary: string;
	/** `None` is left out; otherwise a level, or `{ read, write }` for a property. */
	security?: string | { read?: string; write?: string };
	threadSafety?: string;
	capabilities?: string[];
	tags?: string[];
	deprecated?: boolean;
	/** What the documentation says to use instead, where it says. */
	deprecatedNote?: string;
}

export interface EngineProperty extends EngineMember {
	type: string;
	category?: string;
}

export interface EngineFunction extends EngineMember {
	params: EngineParam[];
	/** What it returns, joined with commas; `""` for nothing. */
	returns: string;
}

export interface EngineEvent extends EngineMember {
	params: EngineParam[];
}

export interface EngineClass {
	superclass?: string;
	summary: string;
	tags?: string[];
	memoryCategory?: string;
	deprecated?: boolean;
	deprecatedNote?: string;
	properties: EngineProperty[];
	methods: EngineFunction[];
	events: EngineEvent[];
	callbacks: EngineFunction[];
}

export interface EngineEnum {
	summary: string;
	deprecated?: boolean;
	deprecatedNote?: string;
	items: {
		name: string;
		value: number;
		summary: string;
		deprecated?: boolean;
		deprecatedNote?: string;
	}[];
}

export interface EngineDatatype {
	summary: string;
	constructors: EngineEvent[];
	constants: EngineProperty[];
	properties: EngineProperty[];
	methods: EngineFunction[];
	functions: EngineFunction[];
}

export interface EngineLibrary {
	summary: string;
	functions: EngineFunction[];
	properties: EngineProperty[];
}

export interface EngineCatalogue {
	/** The attribution the text is used under, carried with the data. */
	licence: string;
	/** The Studio build the documentation describes. */
	studioVersion: string;
	classes: Record<string, EngineClass>;
	enums: Record<string, EngineEnum>;
	datatypes: Record<string, EngineDatatype>;
	globals: Record<string, EngineLibrary>;
	libraries: Record<string, EngineLibrary>;
}

/** Where a kind of legacy member is kept on a class or a datatype. */
const LEGACY_LISTS = { method: "methods", property: "properties", event: "events" } as const;

/** `members` with the legacy one added, or undefined where it is not to be. */
function withLegacy<T extends EngineMember>(
	members: readonly T[],
	member: LegacyMember,
): T[] | undefined {
	const replacement = members.find((m) => m.name === member.replacement);
	if (!replacement || members.some((m) => m.name === member.name)) return undefined;
	return [
		...members,
		{
			...replacement,
			name: member.name,
			summary: legacySummary(member),
			deprecated: true,
			deprecatedNote: legacyNote(member),
		},
	];
}

/**
 * The catalogue with the hand-written legacy members added, each a copy of
 * the member that replaced it under the old name, marked deprecated. One the
 * catalogue already has, or whose replacement it does not, is left out. The
 * catalogue given is not changed: the lists added to are copied.
 */
export function withLegacyMembers(
	catalogue: EngineCatalogue,
	legacy: readonly LegacyMember[] = LEGACY_MEMBERS,
): EngineCatalogue {
	const classes = { ...catalogue.classes };
	const datatypes = { ...catalogue.datatypes };
	for (const member of legacy) {
		const list = LEGACY_LISTS[member.kind];
		if (Object.hasOwn(classes, member.owner)) {
			const found = classes[member.owner];
			const members = withLegacy<EngineMember>(found[list], member);
			if (members) classes[member.owner] = { ...found, [list]: members };
		} else if (list !== "events" && Object.hasOwn(datatypes, member.owner)) {
			const found = datatypes[member.owner];
			const members = withLegacy<EngineMember>(found[list], member);
			if (members) datatypes[member.owner] = { ...found, [list]: members };
		}
	}
	return { ...catalogue, classes, datatypes };
}

/** `WorldRoot:FindPartOnRay()` or `Sound.EmitterSize` in a note: the owner and the member. */
const MEMBER_REFERENCE = /\b([A-Z]\w*)[.:]([A-Za-z_]\w*)/;

/** The lists a class's members are kept in, and a datatype's. */
const CLASS_LISTS = ["properties", "methods", "events", "callbacks"] as const;
const DATATYPE_LISTS = ["properties", "methods", "functions", "constructors"] as const;

/** A member by its exact name: a class's own or one it inherits, or a datatype's. */
function memberNamed(
	catalogue: EngineCatalogue,
	owner: string,
	name: string,
): EngineMember | undefined {
	const walked = new Set<string>();
	for (
		let cls: string | undefined = owner;
		cls !== undefined && !walked.has(cls) && Object.hasOwn(catalogue.classes, cls);
		cls = catalogue.classes[cls].superclass
	) {
		walked.add(cls);
		for (const list of CLASS_LISTS) {
			const found = (catalogue.classes[cls][list] as EngineMember[]).find((m) => m.name === name);
			if (found) return found;
		}
	}
	if (!Object.hasOwn(catalogue.datatypes, owner)) return undefined;
	for (const list of DATATYPE_LISTS) {
		const found = (catalogue.datatypes[owner][list] as EngineMember[]).find((m) => m.name === name);
		if (found) return found;
	}
	return undefined;
}

/**
 * A deprecation note that names something current.
 *
 * Roblox's note for `WorldRoot:findPartOnRay` says to use
 * `WorldRoot:FindPartOnRay()`, which is deprecated in turn. When the first
 * member a note names is itself deprecated and has a note, that note is the
 * better advice, and it is followed the same way until it names nothing
 * deprecated: findPartOnRay ends at "Use WorldRoot:Raycast() …". The words
 * are still the documentation's, only from the member at the end of the chain.
 */
export function currentNote(catalogue: EngineCatalogue, note: string): string {
	const seen = new Set<string>();
	let at = note;
	for (;;) {
		const named = MEMBER_REFERENCE.exec(at);
		if (!named) return at;
		const key = `${named[1]}.${named[2]}`;
		if (seen.has(key)) return at;
		seen.add(key);
		const found = memberNamed(catalogue, named[1], named[2]);
		if (!found?.deprecated || !found.deprecatedNote) return at;
		at = found.deprecatedNote;
	}
}

/** `members` with each note pointing past deprecated members, or the same list when none changes. */
function withCurrentNotes<T extends EngineMember>(catalogue: EngineCatalogue, members: T[]): T[] {
	let changed = false;
	const out = members.map((member) => {
		if (!member.deprecatedNote) return member;
		const note = currentNote(catalogue, member.deprecatedNote);
		if (note === member.deprecatedNote) return member;
		changed = true;
		return { ...member, deprecatedNote: note };
	});
	return changed ? out : members;
}

/**
 * The catalogue with every member's deprecation note followed to a current
 * member, as `currentNote` says. Only members' notes: a class's or an enum's
 * names a member for other reasons ("deprecated along with …", "used by …").
 * The catalogue given is not changed.
 */
export function withCurrentReplacements(catalogue: EngineCatalogue): EngineCatalogue {
	const classes: Record<string, EngineClass> = {};
	for (const [name, found] of Object.entries(catalogue.classes)) {
		classes[name] = {
			...found,
			properties: withCurrentNotes(catalogue, found.properties),
			methods: withCurrentNotes(catalogue, found.methods),
			events: withCurrentNotes(catalogue, found.events),
			callbacks: withCurrentNotes(catalogue, found.callbacks),
		};
	}
	const datatypes: Record<string, EngineDatatype> = {};
	for (const [name, found] of Object.entries(catalogue.datatypes)) {
		datatypes[name] = {
			...found,
			properties: withCurrentNotes(catalogue, found.properties),
			methods: withCurrentNotes(catalogue, found.methods),
			functions: withCurrentNotes(catalogue, found.functions),
			constructors: withCurrentNotes(catalogue, found.constructors),
		};
	}
	return { ...catalogue, classes, datatypes };
}

export const ENGINE = withCurrentReplacements(
	withLegacyMembers(data as unknown as EngineCatalogue),
);

/**
 * A datatype's properties as read off a value of it: `v.X`, `v.Magnitude`.
 * The documentation lists the constants (`Vector3.zero`, `CFrame.identity`)
 * among the properties too, and those are read off the name, not a value.
 */
export function valueProperties(datatype: string): EngineProperty[] {
	const found = ENGINE.datatypes[datatype];
	if (!found) return [];
	const constants = new Set(found.constants.map((c) => c.name));
	return found.properties.filter((p) => !constants.has(p.name));
}

/**
 * A class's property by name, its own or one it inherits, ignoring case: a
 * place file stores some under another case than the documentation names.
 */
export function findProperty(className: string, name: string): EngineProperty | undefined {
	const lower = name.toLowerCase();
	for (let cls: string | undefined = className; cls; cls = ENGINE.classes[cls]?.superclass) {
		const found = ENGINE.classes[cls]?.properties.find((p) => p.name.toLowerCase() === lower);
		if (found) return found;
	}
	return undefined;
}

/**
 * Whether a script can read this property of the class but not set it.
 *
 * The engine's `ReadOnly` tag, or a write that needs more than a game script
 * has. Not the Properties panel's `settable`, which also refuses `Hidden`:
 * that is a question about the place file, and scripts set `Position` and
 * `Orientation`, both hidden, all the time. A property the catalogue does not
 * know is not read-only here: the catalogue is a build old, and saying no to
 * what cannot be checked would be a wrong answer about a new property.
 */
export function readOnlyToScripts(className: string, name: string): boolean {
	const property = findProperty(className, name);
	if (!property || property.name !== name) return false;
	if (property.tags?.includes("ReadOnly")) return true;
	const security = property.security;
	const write = typeof security === "string" ? security : security?.write;
	return write !== undefined && write !== "None";
}

/** What the engine says of a member it has deprecated. */
export interface Deprecation {
	/** What the documentation says to use instead, where it says. */
	note?: string;
}

/**
 * A member, when the engine has deprecated it: a property, method or event of
 * a class or one it inherits, or a property or method of a datatype, by its
 * exact name -- `brickColor` is deprecated and `BrickColor` is not. Undefined
 * for one in use, and for one the catalogue does not know.
 */
export function deprecatedMember(
	className: string | undefined,
	kind: "properties" | "methods" | "events",
	name: string,
): Deprecation | undefined {
	const walked = new Set<string>();
	for (
		let cls = className;
		cls !== undefined && !walked.has(cls);
		cls = ENGINE.classes[cls]?.superclass
	) {
		walked.add(cls);
		if (!Object.hasOwn(ENGINE.classes, cls)) return deprecatedOnDatatype(cls, kind, name);
		const found = ENGINE.classes[cls][kind].find((m) => m.name === name);
		if (found) return found.deprecated ? deprecationOf(found) : undefined;
	}
	return undefined;
}

/** The same of a datatype's property or method: `RBXScriptSignal:connect`. */
function deprecatedOnDatatype(
	datatype: string,
	kind: "properties" | "methods" | "events",
	name: string,
): Deprecation | undefined {
	if (kind === "events" || !Object.hasOwn(ENGINE.datatypes, datatype)) return undefined;
	const found = ENGINE.datatypes[datatype][kind].find((m) => m.name === name);
	return found?.deprecated ? deprecationOf(found) : undefined;
}

/** The note of something marked deprecated, as a `Deprecation`. */
export function deprecationOf(entry: { deprecatedNote?: string }): Deprecation {
	return entry.deprecatedNote ? { note: entry.deprecatedNote } : {};
}

/** `"Part.Velocity" is deprecated. Use AssemblyLinearVelocity instead.` */
export function deprecationMessage(label: string, deprecation: Deprecation): string {
	return `"${label}" is deprecated.${deprecation.note ? ` ${deprecation.note}` : ""}`;
}

/** `(className: string, parent: Instance?)` */
export function signatureText(params: readonly EngineParam[]): string {
	return `(${params.map((p) => `${p.name}: ${p.type || "any"}`).join(", ")})`;
}

/** The engine documentation's names for a number, a boolean and a string. */
const NUMBERS = new Set(["int", "int64", "float", "double", "number", "User"]);
const STRINGS = new Set(["string", "Content", "ContentId", "BinaryString", "ProtectedString"]);
const LISTS = new Set(["Array", "Objects", "Instances", "List"]);
const MAPS = new Set(["Dictionary", "Map"]);

/**
 * A type as the engine's documentation writes it, as Luau writes it.
 *
 * `int` and its kin are `number`; a list is `{ any }` and a dictionary
 * `{ [any]: any }`, since the documentation does not say what they hold; an
 * enum is `Enum.<name>`. A class or a datatype is itself. Anything else,
 * `Variant` and `Tuple` included, is `any`, which claims nothing it cannot
 * keep. A trailing `?` survives: the value may be nil.
 */
export function luauTypeOf(engineType: string): string {
	const raw = engineType.trim();
	const optional = raw.endsWith("?");
	const name = (optional ? raw.slice(0, -1) : raw).replace(/<.*$/, "").trim();
	const base = baseType(name);
	return optional && base !== "any" ? `${base}?` : base;
}

function baseType(name: string): string {
	if (NUMBERS.has(name)) return "number";
	if (name === "bool" || name === "boolean") return "boolean";
	if (STRINGS.has(name)) return "string";
	if (LISTS.has(name)) return "{ any }";
	if (MAPS.has(name)) return "{ [any]: any }";
	if (ENGINE.enums[name] !== undefined) return `Enum.${name}`;
	if (ENGINE.classes[name] !== undefined || ENGINE.datatypes[name] !== undefined) return name;
	return "any";
}
