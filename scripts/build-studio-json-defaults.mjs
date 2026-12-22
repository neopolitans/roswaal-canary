/**
 * Builds `src/core/rbx/studioJsonDefaults.json`: what each property a script
 * can read and set holds on a new instance, as text in Studio's Copy as JSON
 * forms. Copy as JSON writes a property only where it differs from this.
 *
 * To refresh it, run `scripts/studio-json-defaults.luau` in Studio's command
 * bar, select the StringValues it makes under ServerStorage.ZZ_Defaults, use
 * Copy as JSON on them, save the clipboard to a file, then:
 *
 *     node scripts/build-studio-json-defaults.mjs <that file>
 *
 * A value is kept on the highest class whose subclasses mostly share it, and
 * on a subclass only where it differs, so the table stays small; a class's
 * own new instance always reads back exactly. Values of a kind Copy as JSON
 * does not write (references, BrickColor, Font, Content) are not kept; a
 * PhysicalProperties that is nil on a new instance is `null`.
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [input] = process.argv.slice(2);
if (!input) throw new Error("Pass the file Copy as JSON wrote.");

const copied = JSON.parse(await readFile(input, "utf8"));
const parts = (Array.isArray(copied) ? copied : [copied]).sort((a, b) =>
	a.Name < b.Name ? -1 : 1,
);
const dump = JSON.parse(parts.map((p) => p.Value).join(""));
const all = dump.classes;

/** Each creatable class's own values: name to text, or null for a nil PhysicalProperties. */
const own = {};
for (const [name, info] of Object.entries(all)) {
	if (info.abstract || !info.props) continue;
	own[name] = {};
	for (const [prop, [text, , engineType]] of Object.entries(info.props)) {
		if (text !== false) own[name][prop] = text;
		else if (engineType === "PhysicalProperties") own[name][prop] = null;
	}
}

const chain = (name) => {
	const out = [];
	for (let c = name; c; c = all[c]?.super) out.push(c);
	return out;
};

// A script's Source: Copy as JSON writes it, though the reflection read from
// the command bar does not list it as one a script there can set.
for (const name of Object.keys(own))
	if (chain(name).includes("LuaSourceContainer")) own[name].Source = "";
const below = {};
for (const name of Object.keys(own)) for (const c of chain(name)) (below[c] ??= []).push(name);

const table = {};
const resolved = (name, prop) => {
	for (const c of chain(name)) if (table[c] && prop in table[c]) return table[c][prop];
	return undefined;
};
// Bases first, so each class sees what its bases already hold.
const order = Object.keys(all).sort(
	(a, b) => chain(a).length - chain(b).length || (a < b ? -1 : 1),
);
for (const c of order) {
	const subclasses = below[c];
	if (!subclasses) continue;
	// Only what every class below has: a property is on the class that owns it and all below.
	const props = new Set(
		Object.keys(own[subclasses[0]]).filter((p) => subclasses.every((s) => p in own[s])),
	);
	const row = {};
	for (const prop of [...props].sort()) {
		let value;
		if (own[c] && prop in own[c]) value = own[c][prop];
		else {
			const counts = new Map();
			for (const s of subclasses)
				if (prop in own[s]) counts.set(own[s][prop], (counts.get(own[s][prop]) ?? 0) + 1);
			let best = 0;
			for (const [v, n] of counts) if (n > best) [value, best] = [v, n];
		}
		const inherited = all[c].super ? resolved(all[c].super, prop) : undefined;
		if (inherited !== value) row[prop] = value;
	}
	if (Object.keys(row).length) table[c] = row;
}

for (const [name, values] of Object.entries(own)) {
	for (const [prop, value] of Object.entries(values))
		if (resolved(name, prop) !== value) throw new Error(`${name}.${prop} does not read back`);
	for (const c of chain(name))
		for (const prop of Object.keys(table[c] ?? {}))
			if (!(prop in values)) throw new Error(`${name} has no ${prop}`);
}

const out = {
	note: "What a new instance of each class Studio can make holds, for each property a script reads and sets, as Copy as JSON writes it. Observed in Studio, not read from Roblox's files. Built by scripts/build-studio-json-defaults.mjs.",
	studio: dump.version,
	superclasses: Object.fromEntries(
		Object.entries(all)
			.filter(([name]) => below[name])
			.map(([name, info]) => [name, info.super ?? ""])
			.sort(([a], [b]) => (a < b ? -1 : 1)),
	),
	creatable: Object.keys(own).sort(),
	classes: Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : 1))),
};
await writeFile(
	join(ROOT, "src", "core", "rbx", "studioJsonDefaults.json"),
	`${JSON.stringify(out, null, "\t")}\n`,
);
