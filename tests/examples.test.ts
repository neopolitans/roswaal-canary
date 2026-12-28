/**
 * The example projects: what each says of itself is so, each opens as the
 * website's download, and a place among them draws without signing in.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { exampleZip } from "../scripts/lib/exampleZips.mjs";
import { EXAMPLE_PICTURES } from "../src/app/examplePictures.js";
import { graphPicture, keepPicture, projectPictures } from "../src/app/projectPictures.js";
import { unzip } from "../src/app/unzip.js";
import { VERSION } from "../src/cli/version.js";
import { DEMO_PROJECTS } from "../src/core/demoProjects.js";
import { BUILTIN_NODES, createRegistry } from "../src/core/nodes/index.js";
import { projectCounts, projectKind } from "../src/core/projectKind.js";
import { versionQuestionIn } from "../src/core/projectVersion.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { modelBox } from "../src/core/rbx/model.js";
import type { NodeScript } from "../src/core/schema.js";
import { sceneCamera } from "../src/extensions/placeEditor/core/scene.js";
import { inspectFolder } from "../src/server/app.js";
import { keepEntry, projectFromZip } from "../src/web/importZip.js";

const read = (dir: string, file: string) => readFileSync(path.join("examples", dir, file));

describe.each(DEMO_PROJECTS)("the $name example", (demo) => {
	it("is what its tile says", async () => {
		const look = await inspectFolder(path.resolve("examples", demo.dir));
		expect(look.target).toBe(demo.target);
		expect(look.graphs).toBe(demo.graphs);
		expect(projectKind(look)).toBe(demo.kind);
		// What was made in it goes with a copy, as any project's tags do.
		if (demo.kind === "place") expect(look.tags).toEqual(demo.tags);
		for (const file of [demo.place, demo.graph])
			if (file) expect(existsSync(path.join("examples", demo.dir, file)), file).toBe(true);
		expect(EXAMPLE_PICTURES[demo.dir]?.length).toBeGreaterThan(0);
	});

	it("opens from the website's zip, whole", async () => {
		const bytes: Uint8Array = await exampleZip(demo.dir);
		const project = projectFromZip(
			`${demo.dir}.zip`,
			await unzip(bytes.slice().buffer as ArrayBuffer, keepEntry),
		);
		expect(project).toMatchObject({ name: demo.dir, isProject: true, skipped: [] });
		// This build's own, so nothing is asked about its version.
		expect(versionQuestionIn(project.files["roswaal.json"], VERSION)).toBeNull();
		if (demo.graph) expect(project.files[demo.graph]).toBeDefined();
		if (demo.place) expect(project.binaries[demo.place]?.length).toBeGreaterThan(0);
		// What the sheet says is the download's size, to the nearest megabyte or so.
		if (demo.size) expect(bytes.length / 2 ** 20).toBeLessThan(Number.parseFloat(demo.size));
	});
});

describe.each(DEMO_PROJECTS.filter((one) => one.place))("$name's place", (demo) => {
	const doc = readRbx(new Uint8Array(read(demo.dir, demo.place!)));
	const workspace = doc.roots.find((one) => one.className === "Workspace");

	it("draws in full without signing in to Roblox", () => {
		const needs =
			/^(MeshPart|SpecialMesh|FileMesh|UnionOperation|IntersectOperation|PartOperation|Texture|Shirt|Pants|ShirtGraphic|SurfaceAppearance)$/;
		const decoder = new TextDecoder();
		const textOf = (value: unknown): string => {
			if (typeof value === "string") return value;
			if (value instanceof Uint8Array) return value.length < 500 ? decoder.decode(value) : "";
			return value && typeof value === "object" && "uri" in value ? String(value.uri) : "";
		};
		// Gathered, and looked at once: a place may have a hundred thousand parts.
		const asks: string[] = [];
		for (const { className, name, props } of walk([workspace!])) {
			if (needs.test(className)) asks.push(`${className} ${name}`);
			for (const [prop, { value }] of props)
				if (/rbxassetid:|roblox\.com\/+asset|assetdelivery/i.test(textOf(value)))
					asks.push(`${className} ${name}, ${prop}`);
		}
		expect(asks).toEqual([]);
	});

	it("opens on a view of its own", () => {
		const camera = sceneCamera(workspace, () => 1);
		expect(camera?.startOrbit).toBeGreaterThan(0);
	});
});

describe("a project's tile", () => {
	it("has no kind until the host has said what it compiles for", () => {
		expect(projectKind({})).toBeUndefined();
		expect(projectKind({ target: "roblox" })).toBe("graphs");
		expect(projectKind({ target: "lune", place: true })).toBe("lune");
		expect(projectCounts({ graphs: 1 })).toEqual(["1 graph"]);
		expect(projectCounts({ graphs: 0 })).toEqual([]);
	});

	it("draws a graph's nodes, and nothing for an empty one", () => {
		const registry = createRegistry([]);
		expect(BUILTIN_NODES.length).toBeGreaterThan(0);
		const script = JSON.parse(
			read("demo", ".roswaal/scripts/ServerScriptService/Source/Main.nodescript").toString(),
		) as NodeScript;
		const picture = decodeURIComponent(graphPicture(script, null, registry) ?? "");
		const shown = script.nodes.filter((node) => !node.graph).length;
		// Two blocks a node, and the ground they stand on.
		expect(picture.match(/<rect /g)?.length).toBe(shown * 2 + 1);
		expect(picture).not.toMatch(/NaN|Infinity/);
		expect(graphPicture({ ...script, nodes: [] }, null, registry)).toBeNull();
	});

	it("keeps pictures for a few projects, the newest, and no large ones", () => {
		const kept = new Map<string, string>();
		const storage = {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value),
		};
		const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
		Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
		try {
			for (let i = 0; i < 12; i++) keepPicture(`/p${i}`, `data:image/jpeg;base64,${i}`);
			keepPicture("/large", `data:image/jpeg;base64,${"x".repeat(100_000)}`);
			const roots = Object.keys(projectPictures());
			expect(roots).toHaveLength(7);
			expect(roots.at(-1)).toBe("/p11");
		} finally {
			if (before) Object.defineProperty(globalThis, "localStorage", before);
			else delete (globalThis as { localStorage?: unknown }).localStorage;
		}
	});
});

describe("the Cliffside tiles", () => {
	const doc = readRbx(new Uint8Array(read("cliffside-tiles", "CliffsideTiles.rbxm")));
	const tiles = [...walk(doc.roots)].filter(
		(one) => one.className === "Model" && /^[A-Z][a-z]+_\d+x\d+x\d+/.test(one.name),
	);

	it("is the 107 its readme says, each named once and in one folder", () => {
		expect(doc.roots.map((one) => one.name)).toEqual(["CliffsideTiles"]);
		expect(tiles).toHaveLength(107);
		expect(new Set(tiles.map((one) => one.name)).size).toBe(107);
	});

	it("has each tile inside its block, its pivot at the block's low corner on a 4-stud grid", () => {
		for (const tile of tiles) {
			const pivot = tile.props.get("WorldPivotData")?.value as { position: number[] };
			const [, ...block] = /_(\d+)x(\d+)x(\d+)/.exec(tile.name)!;
			const box = modelBox(tile)!;
			for (let a = 0; a < 3; a++) {
				expect(Math.abs(pivot.position[a] % 4), tile.name).toBeCloseTo(0, 3);
				const low = box.centre[a] - box.size[a] / 2 - pivot.position[a];
				expect(low, `${tile.name} ${"XYZ"[a]}`).toBeGreaterThanOrEqual(-0.05);
				expect(low + box.size[a], `${tile.name} ${"XYZ"[a]}`).toBeLessThanOrEqual(
					Number(block[a]) + 0.05,
				);
			}
		}
	});

	it("is plain parts, which draw without signing in", () => {
		const classes = new Set([...walk(doc.roots)].map((one) => one.className));
		expect([...classes].sort()).toEqual(["Folder", "Model", "Part"]);
	});
});
