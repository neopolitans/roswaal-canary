/**
 * Collection Callback, ready-made: **On Added**, **On Touched**, **On Color
 * Changed**. Each is the one node with its callback already chosen and its
 * parameters typed, which is what the palette offers in place of a blank
 * node and a trip to the Inspector.
 *
 * Which ones depends on what the collection will hold. With its query known
 * (`collectionQuery.ts`), there is one for every event its members' classes
 * fire and one for each of their properties. Without, there are the ones any
 * collection has: Added, Removed and the RunService steps.
 */

import type { QueryAnalysis, QueryMember } from "./collectionQuery.js";
import {
	type CallbackRule,
	COLLECTION_CALLBACKS,
	callbackParams,
	callbackTitle,
	onTitle,
} from "./collections.js";
import type { NodeConfig } from "./schema.js";

/** One ready-made Collection Callback. */
export interface CallbackPreset {
	/** The same for the same callback whatever the query, so a list can be keyed by it. */
	key: string;
	title: string;
	summary: string;
	/** The node's config: the callback, what it is named for, and what it is handed. */
	config: NodeConfig;
	/** Found by name rather than browsed: one of a class's many properties. */
	deep?: true;
	/** The matched classes that have it, when not all of them do. */
	only?: string[];
	deprecated?: true;
	deprecatedNote?: string;
}

/**
 * The properties worth a row of their own while browsing. Every other
 * property has a preset too, found by typing its name: a `BasePart` has well
 * over a hundred, and a list that long is not a shortcut.
 */
const COMMON_PROPERTIES: ReadonlySet<string> = new Set([
	"Name",
	"Parent",
	"Position",
	"CFrame",
	"Size",
	"Color",
	"Transparency",
	"Material",
	"Anchored",
	"CanCollide",
	"Enabled",
	"Visible",
	"Text",
	"Value",
	"Health",
	"WalkSpeed",
	"Brightness",
	"Volume",
	"Playing",
]);

/** `On Added`, `On PreRender`: a fixed callback as Luau spells it, the `On` set apart. */
function fixedTitle(rule: CallbackRule): string {
	return onTitle(rule.luau);
}

/** ` (Part)`, for a member only some of the matched classes have. */
function onlyThose(member: QueryMember<unknown>): string {
	return member.shared ? "" : ` (${member.classes.join(", ")})`;
}

/** The mark a preset on a deprecated member carries. */
function deprecation(
	member: QueryMember<unknown>,
): Pick<CallbackPreset, "deprecated" | "deprecatedNote"> {
	if (!member.deprecated) return {};
	return member.deprecatedNote
		? { deprecated: true, deprecatedNote: member.deprecatedNote }
		: { deprecated: true };
}

/** What the palette calls the presets for one query: `Part callbacks`. */
export function presetHeading(analysis: QueryAnalysis): string {
	return `${analysis.classes.join(", ")} callbacks`;
}

/**
 * The ready-made callbacks for a collection: for what its query matches, or,
 * with no query known, the ones every collection has.
 *
 * In the order they are browsed: Added and Removed, the events every matched
 * class fires, the events only some do, the common properties, an attribute,
 * the RunService steps, and then whatever the engine has deprecated, which is
 * listed last wherever it is listed.
 */
export function callbackPresets(analysis?: QueryAnalysis): CallbackPreset[] {
	const className = analysis?.className;
	const fixed = (rule: CallbackRule): CallbackPreset => ({
		key: rule.kind,
		title: fixedTitle(rule),
		summary: rule.summary,
		config: { callback: rule.kind, params: callbackParams(rule.kind, className) },
	});
	const membership = COLLECTION_CALLBACKS.filter((r) => !r.names && !r.noYield).map(fixed);
	const steps = COLLECTION_CALLBACKS.filter((r) => !r.names && r.noYield).map(fixed);
	if (!analysis) return [...membership, ...steps];

	// `OnHeartbeat` is the step, whatever a member's own event is called.
	const taken = new Set(COLLECTION_CALLBACKS.filter((r) => !r.names).map((r) => r.luau));
	const events = analysis.events
		.filter((event) => !taken.has(`On${event.name}`))
		.map(
			(event): CallbackPreset => ({
				key: `event:${event.name}`,
				title: `${callbackTitle({ callback: "event", member: event.name })}${onlyThose(event)}`,
				summary:
					(event.member.summary || `Runs when a member's ${event.name} fires.`) +
					(event.shared
						? ""
						: ` Only ${event.classes.join(" and ")} has it; other members are skipped.`),
				config: {
					callback: "event",
					member: event.name,
					params: callbackParams("event", className, event.member.params),
				},
				...(event.shared ? {} : { only: [...event.classes] }),
				...deprecation(event),
			}),
		);
	const properties = analysis.properties.map(
		(property): CallbackPreset => ({
			key: `property:${property.name}`,
			title: `${callbackTitle({ callback: "property", member: property.name })}${onlyThose(property)}`,
			summary:
				`Runs when a member's ${property.name} changes.` +
				(property.shared
					? ""
					: ` Only ${property.classes.join(" and ")} has it; other members are skipped.`),
			config: {
				callback: "property",
				member: property.name,
				params: callbackParams("property", className),
			},
			...(COMMON_PROPERTIES.has(property.name) && !property.deprecated ? {} : { deep: true }),
			...(property.shared ? {} : { only: [...property.classes] }),
			...deprecation(property),
		}),
	);
	const attribute: CallbackPreset = {
		key: "attribute",
		// No attribute yet: it is named in the Inspector once placed. Spaced, as
		// a property's change is, which tells it from the `AttributeChanged`
		// event's own row.
		title: "On Attribute Changed",
		summary: "Runs when an attribute of a member changes. Name the attribute in the Inspector.",
		config: { callback: "attribute", params: callbackParams("attribute", className) },
	};

	const inUse = (preset: CallbackPreset) => !preset.deprecated;
	return [
		...membership,
		...events.filter(inUse),
		...properties.filter(inUse),
		attribute,
		...steps,
		...events.filter((p) => !inUse(p)),
		...properties.filter((p) => !inUse(p)),
	];
}
