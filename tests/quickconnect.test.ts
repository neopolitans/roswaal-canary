/**
 * Quick Connect (Shift+Q, and a selected node's menu): a selection wired up in
 * the order it was picked, each node into the next. The step where both ends
 * are free, and the first data output that fits a free input; nothing already
 * wired is displaced.
 */

import { describe, expect, it } from "vitest";

import { quickConnect } from "../src/app/edits.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { NodeScript } from "../src/core/schema.js";
import { Builder } from "./helpers.js";

const registry = createRegistry();

const wires = (script: NodeScript, names: Record<string, string>) => {
	const name = (id: string) => Object.entries(names).find(([, v]) => v === id)?.[0] ?? "?";
	return script.links
		.map((l) => `${name(l.from.node)}.${l.from.pin} -> ${name(l.to.node)}.${l.to.pin}`)
		.sort();
};

describe("Quick Connect", () => {
	it("chains steps in the order they were picked", () => {
		const b = new Builder();
		const begin = b.node("script.begin");
		const one = b.node("debug.print");
		const two = b.node("debug.print");
		const { script, wires: made } = quickConnect(b.build(), registry, [begin, two, one]);
		expect(made).toBe(2);
		expect(wires(script, { begin, one, two })).toEqual([
			"begin.then -> two.in",
			"two.then -> one.in",
		]);
	});

	it("wires a value into the next node's first input it fits", () => {
		const b = new Builder();
		const speed = b.node("local.declare");
		b.lit(speed, "name", { t: "string", v: "speed" }).lit(speed, "value", { t: "number", v: 16 });
		const get = b.node("local.get", { config: { local: speed, name: "speed", type: "number" } });
		const print = b.node("debug.print");
		const { script } = quickConnect(b.build(), registry, [get, print]);
		expect(wires(script, { get, print })).toEqual(["get.value -> print.value"]);
	});

	it("leaves wires already made where they are", () => {
		const b = new Builder();
		const begin = b.node("script.begin");
		const kept = b.node("debug.print");
		const other = b.node("debug.print");
		b.link(begin, "then", kept, "in");
		const { script, wires: made } = quickConnect(b.build(), registry, [begin, other]);
		expect(made).toBe(0);
		expect(wires(script, { begin, kept, other })).toEqual(["begin.then -> kept.in"]);
	});

	it("does nothing with fewer than two nodes, or ids that are not nodes", () => {
		const b = new Builder();
		const begin = b.node("script.begin");
		const s = b.build();
		expect(quickConnect(s, registry, [begin]).wires).toBe(0);
		expect(quickConnect(s, registry, [begin, "no-such-node"]).wires).toBe(0);
	});
});
