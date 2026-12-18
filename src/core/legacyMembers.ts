/**
 * Old spellings the engine still runs and its documentation does not list:
 * `signal:connect(...)`, `signal:wait()`, `connection:disconnect()`. Code
 * written years ago is full of them, so the editor has to know them: to offer
 * them struck through, to type what they give back, and to warn on a node
 * that uses one.
 *
 * The datatypes' lowercase spellings (`cframe.p`, `vector.magnitude`,
 * `cframe:inverse()`) were here until the documentation listed them again,
 * with Studio 0.751's catalogue; they are the catalogue's now.
 *
 * This list is written by hand. The engine catalogue is built from Roblox's
 * Creator Documentation alone, and a member the documentation has dropped
 * cannot come from there; nothing here is read from any other description of
 * the engine either. Each entry is a fact about how the engine behaves, and
 * its words are Roswaal's own, under Roswaal's licence.
 *
 * Keep it short: only a spelling that old code really uses, that is known to
 * run, and that the catalogue does not have. A member the catalogue gains is
 * left to the catalogue (`withLegacyMembers` skips it, and the tests say to
 * take it out of here). What an entry takes and gives back is read off the
 * member that replaced it, so the two cannot drift apart.
 *
 * Not a list of everything deprecated: what the documentation still lists,
 * `Instance:findFirstChild` or `ServiceProvider:getService`, is in the
 * catalogue already, marked.
 */

/** One old spelling, and the member to use in its place. */
export interface LegacyMember {
	/** The class or datatype it is a member of. */
	owner: string;
	kind: "method" | "property" | "event";
	name: string;
	/** The member of the same owner and kind that replaced it. */
	replacement: string;
}

export const LEGACY_MEMBERS: readonly LegacyMember[] = [
	{ owner: "RBXScriptSignal", kind: "method", name: "connect", replacement: "Connect" },
	{ owner: "RBXScriptSignal", kind: "method", name: "wait", replacement: "Wait" },
	{ owner: "RBXScriptConnection", kind: "method", name: "disconnect", replacement: "Disconnect" },
];

/** What a legacy member says of itself where the catalogue has a summary. */
export function legacySummary(member: LegacyMember): string {
	return `The old spelling of ${member.replacement}.`;
}

/** What to use instead, worded as the catalogue's own notes are. */
export function legacyNote(member: LegacyMember): string {
	return `Use ${member.replacement} instead.`;
}
