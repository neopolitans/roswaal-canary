/** A place open in a session of the API's, for the tests of shapes made in one, and the whole of a place to compare. */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect } from "vitest";
import type { PlaceInstanceChange, ShapeRead } from "../src/app/api.js";
import type { FlowShape } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { pathOf, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import { ApiSession, type SessionHooks } from "../src/server/routes.js";

export interface Answer {
	stamp: string;
	outline: PlaceOutline;
	index?: number;
	made?: number[];
	removed?: number[];
	shapes?: number[];
	carried?: { moved: number; lost: number[] };
	undo: PlaceInstanceChange;
}

export type Opened = Awaited<ReturnType<typeof opened>>;

/** `bytes` as the place of a new project, open in a session. `done` takes the project away again. */
export async function opened(bytes: Uint8Array, hooks: SessionHooks = {}) {
	const ext = bytes[0] === 0x3c && bytes[7] === 0x21 ? "rbxl" : "rbxlx";
	const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-shapes-"));
	const file = path.join(root, `place.${ext}`);
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	await writeFile(file, bytes);
	const session = new ApiSession(hooks);
	await session.openAt(root);
	const post = async <T>(route: string, body: object): Promise<T> =>
		// As it goes over the wire: JSON, and nothing the session still holds.
		JSON.parse(
			JSON.stringify(
				await session.handle("POST", route, {
					body: JSON.parse(JSON.stringify(body)) as never,
				}),
			),
		) as T;
	return {
		session,
		root,
		file,
		post,
		tree: async () => (await session.handle("GET", "/place")) as Answer,
		send: (stamp: string, change: PlaceInstanceChange) =>
			post<Answer>("/place/instance", { stamp, ...change }),
		read: async (stamp: string, indexes: number[]) =>
			(await post<{ shapes: (ShapeRead | null)[] }>("/place/shapes", { stamp, indexes })).shapes,
		/** The file, saved: which reads the edits whole, and holds them to the document kept. */
		saved: async () => {
			await session.handle("POST", "/place/save", { body: {} as never });
			return new Uint8Array(await readFile(file));
		},
		done: () => rm(root, { recursive: true, force: true }),
	};
}

/** A Make of `shapes` with the counts a page would show. */
export const making = (
	index: number,
	shapes: FlowShape[],
	more: Partial<Extract<PlaceInstanceChange, { kind: "shapes" }>> = {},
): Extract<PlaceInstanceChange, { kind: "shapes" }> => ({
	kind: "shapes",
	index,
	shapes,
	counts: shapes.map((f) => shapePieces(f).length),
	...more,
});

/** The row at `path`, names from the service down joined by "/". */
export function rowOf({ nodes }: PlaceOutline, name: string): number {
	let at = -1;
	for (const step of name.split("/")) {
		const parent = at;
		at = nodes.findIndex(([, own, up]) => up === parent && own === step);
		if (at === -1) throw new Error(`no ${name}`);
	}
	return at;
}

/** The instance at `path` in a place's bytes. */
export function find(bytes: Uint8Array, name: string): RbxInstance {
	const inst = readRbx(bytes).instances.find((i) => pathOf(i).join("/") === name);
	if (!inst) throw new Error(`no ${name}`);
	return inst;
}

export interface Held {
	is: string;
	in: number | undefined;
	props: Record<string, string>;
}

/** Everything a place holds in its order, references by where they point: the whole of it, to compare. */
export function whole(bytes: Uint8Array): Held[] {
	const doc = readRbx(bytes);
	const order = [...walk(doc.roots)];
	expect(order).toHaveLength(doc.instances.length);
	if (doc.format === "binary")
		expect(new Set(doc.instances.map((i) => i.ref))).toEqual(new Set(doc.instances.keys()));
	const at = new Map(order.map((inst, i) => [inst, i]));
	return order.map((inst) => ({
		is: `${inst.className} ${inst.name}`,
		in: inst.parent ? at.get(inst.parent) : -1,
		props: Object.fromEntries(
			[...inst.props]
				.sort(([a], [b]) => (a < b ? -1 : 1))
				.map(([name, prop]) => [
					name,
					JSON.stringify(encodeRaw(prop.value, (to) => at.get(to) ?? "?")),
				]),
		),
	}));
}
