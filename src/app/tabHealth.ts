/**
 * How an open graph's script stands, for its tab's dot in the 1.2.0 layout:
 * red with errors, amber with warnings, nothing when it is clean.
 *
 * The graph in front has its diagnostics already. A tab behind it is compiled
 * here once and kept by its script, which an edit replaces, so a row of tabs
 * costs one compile each until one of them changes.
 */

import { compile, type Diagnostic } from "../core/compiler/index.js";
import type { Registry } from "../core/nodes/index.js";
import type { NodeScript } from "../core/schema.js";

export type TabHealth = "warning" | "error";

/**
 * The worst of a script's diagnostics, or of what a Luau file's editor marks,
 * or null when there are none.
 */
export function healthOf<D extends Pick<Diagnostic, "severity">>(
	diagnostics: readonly D[],
): TabHealth | null {
	let worst: TabHealth | null = null;
	for (const d of diagnostics) {
		if (d.severity === "error") return "error";
		worst = "warning";
	}
	return worst;
}

const seen = new WeakMap<Registry, WeakMap<NodeScript, TabHealth | null>>();

/** A script's health, compiled once per script and registry. */
export function healthOfScript(
	script: NodeScript | undefined,
	registry: Registry,
): TabHealth | null {
	if (!script) return null;
	let byScript = seen.get(registry);
	if (!byScript) {
		byScript = new WeakMap();
		seen.set(registry, byScript);
	}
	const known = byScript.get(script);
	if (known !== undefined) return known;
	let health: TabHealth | null;
	try {
		health = healthOf(compile(script, registry).diagnostics);
	} catch {
		// A script the compiler cannot get through has an error, whatever it is.
		health = "error";
	}
	byScript.set(script, health);
	return health;
}
