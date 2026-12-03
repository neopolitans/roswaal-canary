/**
 * What a graph says about the Collection wired into a node: which one it is,
 * the class its query names, and so what a callback on it is handed.
 *
 * Apart from `collections.ts`, which the node definitions import, because
 * this reads the engine's events and the service nodes, and those reach the
 * registry.
 */

import { argPinId } from "./callNodes.js";
import {
	type CallbackParam,
	COLLECTION_CALLBACK,
	COLLECTION_SERVICE,
	CREATE_COLLECTION,
	callbackMemberOf,
	callbackParams,
	callbackParamsOf,
	callbackRuleOf,
	queryClass,
} from "./collections.js";
import type { MemberLookup } from "./members.js";
import { localRefOf, variableRefOf } from "./nodes/variables.js";
import { ENGINE } from "./robloxEngine.js";
import { eventOf } from "./robloxEvents.js";
import type { GraphNode, NodeScript } from "./schema.js";
import { methodOf, SERVICE_CALL, SERVICE_VALUE, serviceOf } from "./serviceCalls.js";

type Graph = Pick<NodeScript, "nodes" | "links">;

/** Where the Collection on a pin comes from. */
export interface CollectionOrigin {
	/**
	 * The same for every pin that reads the same collection. Absent when the
	 * graph does not say: nothing is wired, or the local or variable on the way
	 * is assigned more than once.
	 */
	key?: string;
	/** The Create Collection it was made by, when the wires lead back to one. */
	create?: GraphNode;
}

/** Whether a node is a Service Function set to `CollectionService:CreateCollection`. */
export function createsCollection(node: Pick<GraphNode, "def" | "config">): boolean {
	return (
		(node.def === SERVICE_CALL || node.def === SERVICE_VALUE) &&
		serviceOf(node.config) === COLLECTION_SERVICE &&
		methodOf(node.config) === CREATE_COLLECTION
	);
}

/**
 * The Collection wired into a pin, followed back to where it was made.
 *
 * Through knots, and through a local or a variable that is given its value
 * once: `local killBricks = CollectionService:CreateCollection(...)` and a Get
 * Local of it are the collection that call made. One assigned again may hold
 * another by the time it is read, so the trail stops there with nothing said.
 */
export function collectionOrigin(
	script: Graph,
	nodeId: string,
	pinId = "collection",
): CollectionOrigin {
	let at = { node: nodeId, pin: pinId };
	// Bounded: a knot wired into itself is a graph error, not a reason to hang.
	for (let hops = 0; hops < 64; hops++) {
		const link = script.links.find((l) => l.to.node === at.node && l.to.pin === at.pin);
		const from = link && script.nodes.find((n) => n.id === link.from.node);
		if (!link || !from) return {};
		if (from.def === "flow.reroute") {
			at = { node: from.id, pin: "in" };
			continue;
		}
		if (from.def === "local.get") {
			const declared = localRefOf(from.config).local;
			const declare = script.nodes.find((n) => n.id === declared && n.def === "local.declare");
			if (!declare || localIsSet(script, declare.id)) return {};
			at = { node: declare.id, pin: "value" };
			continue;
		}
		if (from.def === "variable.get") {
			const variable = variableRefOf(from.config).variable;
			const writers = script.nodes.filter(
				(n) =>
					(n.def === "variable.init" || n.def === "variable.set") &&
					variableRefOf(n.config).variable === variable,
			);
			if (writers.length !== 1 || writers[0].def !== "variable.init") return {};
			at = { node: writers[0].id, pin: "value" };
			continue;
		}
		if (createsCollection(from)) return { key: `node:${from.id}`, create: from };
		return { key: `pin:${from.id}/${link.from.pin}` };
	}
	return {};
}

/** Whether any Set Local assigns the local a Declare Local declared. */
function localIsSet(script: Graph, declareId: string): boolean {
	return script.links.some((link) => {
		if (link.to.pin !== "variable") return false;
		const to = script.nodes.find((n) => n.id === link.to.node);
		const from = script.nodes.find((n) => n.id === link.from.node);
		return (
			to?.def === "local.set" &&
			from?.def === "local.get" &&
			localRefOf(from.config).local === declareId
		);
	});
}

/**
 * The query a Create Collection was given, when it is text typed into the
 * node. Undefined for one wired in: its value is not known until it runs.
 */
export function typedQuery(script: Graph, create: GraphNode): string | undefined {
	const pin = argPinId(0);
	if (script.links.some((l) => l.to.node === create.id && l.to.pin === pin)) return undefined;
	const literal = create.literals?.[pin];
	return literal?.t === "string" ? literal.v : undefined;
}

/**
 * The class of the instances in the Collection wired into a pin: the class
 * its query names, when the query is typed into Create Collection. Undefined
 * otherwise, which a caller reads as `Instance`.
 */
export function collectionClassInto(
	script: Graph,
	nodeId: string,
	pinId = "collection",
): string | undefined {
	const create = collectionOrigin(script, nodeId, pinId).create;
	const query = create && typedQuery(script, create);
	return query === undefined ? undefined : queryClass(query);
}

/**
 * What a Collection Callback is handed, as the graph stands: the instance
 * typed from the query, then the step's `deltaTime` or the event's own
 * arguments.
 */
export function expectedCallbackParams(
	lookup: Pick<MemberLookup, "script">,
	node: Pick<GraphNode, "id" | "config">,
): CallbackParam[] {
	const className = collectionClassInto(lookup.script, node.id);
	const rule = callbackRuleOf(node.config);
	const event =
		rule.names === "event"
			? eventOf(className ?? "Instance", callbackMemberOf(node.config))
			: undefined;
	return callbackParams(rule.kind, className, event?.params ?? []);
}

/**
 * Every Collection Callback's instance typed as its collection's query says,
 * after an edit that may have changed which that is: a wire landed, or a
 * query was typed.
 *
 * Only the instance's type, and only one this wrote: a parameter with no
 * type, or one that is not a class, is the author's and is left. The script
 * itself comes back when nothing changed.
 */
export function syncCallbackTypes<S extends Graph>(script: S): S {
	let changed = false;
	const nodes = script.nodes.map((node) => {
		if (node.def !== COLLECTION_CALLBACK || !Array.isArray(node.config?.params)) return node;
		const params = callbackParamsOf(node.config);
		const had = params[0]?.type;
		if (had === undefined || !Object.hasOwn(ENGINE.classes, had)) return node;
		const type = collectionClassInto(script, node.id) ?? "Instance";
		if (type === had) return node;
		changed = true;
		return {
			...node,
			config: { ...node.config, params: [{ ...params[0], type }, ...params.slice(1)] },
		};
	});
	return changed ? { ...script, nodes } : script;
}
