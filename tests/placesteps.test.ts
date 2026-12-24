/**
 * Several undos made as one change to the place (`POST /place/steps`), and
 * the queue that sends them so (`placeQueue.ts`): what each undoes, all or
 * none, and what must still go alone.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EMPTY, historyOf, type PlaceStep, recorded, setHistory } from "../src/app/placeHistory.js";
import { placeSettled, queueStep, type StepHow } from "../src/app/placeQueue.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { HttpError } from "../src/server/errors.js";
import { ApiSession } from "../src/server/routes.js";
import { richPlace } from "./sceneplaces.js";

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

type Undo = Record<string, unknown>;
type Answer = { stamp: string; undo?: Undo; undos?: Undo[]; outline: PlaceOutline };

async function open() {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-together-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(richPlace()));
	const session = new ApiSession({});
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Answer;
	const parts = tree.outline.nodes.flatMap(([cls], i) =>
		tree.outline.classes[cls] === "Part" ? [i] : [],
	);
	const at = { stamp: tree.stamp };
	const post = async (route: string, body: object) => {
		const answer = (await session.handle("POST", route, {
			body: { stamp: at.stamp, ...body },
		})) as Answer;
		at.stamp = answer.stamp;
		return answer;
	};
	const set = async (index: number, property: string, value: unknown) => ({
		index,
		...(await post("/place/property", { index, property, value })).undo,
	});
	return { post, set, parts, at };
}

describe("several steps made as one", () => {
	it("undo each in its turn, and are undone the same way", async () => {
		const { post, set, parts, at } = await open();
		const [a, b] = parts;
		const start = at.stamp;
		const undos: Undo[] = [];
		// The same property twice: the second's undo is the first's value.
		undos.unshift(await set(a, "Transparency", 0.25));
		undos.unshift(await set(a, "Transparency", 0.75));
		undos.unshift(await set(b, "size", [3, 4, 5]));
		const moved = await post("/place/instance", {
			kind: "transform",
			items: [a],
			by: { position: [1, 2, 3], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
		});
		undos.unshift(moved.undo as Undo);
		const end = at.stamp;
		const back = await post("/place/steps", { steps: undos });
		const begun = at.stamp;
		expect(back.undos).toHaveLength(4);
		const forth = await post("/place/steps", { steps: [...(back.undos as Undo[])].reverse() });
		expect(at.stamp).toBe(end);
		await post("/place/steps", { steps: [...(forth.undos as Undo[])].reverse() });
		expect(at.stamp).toBe(begun);
		expect(start).toBeTruthy();
	});

	it("are none of them made where one is refused, or must go alone", async () => {
		const { post, set, parts, at } = await open();
		const [a, b] = parts;
		const good = await set(a, "Transparency", 0.25);
		const name = await set(b, "Name", "Other");
		const before = at.stamp;
		const refused = async (steps: unknown) => {
			const err = await post("/place/steps", { steps }).then(
				() => null,
				(e: unknown) => e as HttpError,
			);
			expect(err).toBeInstanceOf(HttpError);
			expect(at.stamp).toBe(before);
			// The place is as it was: a change at its stamp is taken.
			return err;
		};
		expect(JSON.stringify(await refused([good, name]))).toContain("singly");
		await refused([good, { ...good, raw: { type: "String", value: "x" } }]);
		await refused([good, { ...good, index: 1e6 }]);
		await refused([good, { kind: "delete", index: a }]);
		await refused([]);
		await refused("all");
		await post("/place/steps", { steps: [good] });
		expect(at.stamp).not.toBe(before);
	});

	it("save as the same file as one at a time", async () => {
		const file = async (together: boolean) => {
			const { post, set, parts } = await open();
			const undos: Undo[] = [];
			for (let i = 0; i < 12; i++)
				undos.unshift(
					await set(parts[i % parts.length], "Color3uint8", [i * 9, 255 - i, (i * 40) % 256]),
				);
			if (together) await post("/place/steps", { steps: undos });
			else for (const undo of undos) await post("/place/property", undo);
			await post("/place/save", {});
			const bytes = await readFile(path.join(root, "place.rbxl"));
			await rm(root, { recursive: true, force: true });
			return bytes.toString("base64");
		};
		expect(await file(true)).toBe(await file(false));
	});
});

let seq = 0;
/** A project with steps to undo, `1` the first made, and a host that says what it was sent. */
function queued(
	steps: PlaceStep[],
	refuse: (labels: string[]) => "alone" | "no" | null = () => null,
) {
	const project = `together-${++seq}`;
	let stamp = "v0";
	let h = { ...EMPTY, stamp };
	for (const step of steps) h = recorded(h, step, stamp) as typeof h;
	setHistory(project, h);
	const sent: string[][] = [];
	const done: string[] = [];
	const failed: string[] = [];
	const gates: (() => void)[] = [];
	let n = 0;
	const answer = async (against: string, labels: string[]) => {
		sent.push(labels);
		await new Promise<void>((r) => gates.push(r));
		expect(against).toBe(stamp);
		const why = refuse(labels);
		if (why === "no") throw new Error("Refused.");
		if (why === "alone") return null;
		stamp = `v${++n}`;
		return stamp;
	};
	const back = (step: PlaceStep) => ({ ...step, label: `~${step.label}` });
	const how: StepHow = {
		stamp: () => stamp,
		send: async (at, step) => ({
			stamp: (await answer(at, [step.label])) as string,
			inverse: back(step),
		}),
		sendAll: async (at, list) => {
			const now = await answer(
				at,
				list.map((s) => s.label),
			);
			return now === null ? null : { stamp: now, inverses: list.map(back) };
		},
		done: (step) => done.push(step.label),
		failed: (err, behind) => failed.push(`${(err as Error).message} ${behind}`),
	};
	const finish = async () => {
		let over = false;
		const all = placeSettled(project).then(() => {
			over = true;
		});
		while (!over) {
			gates.shift()?.();
			await new Promise((r) => setTimeout(r, 0));
		}
		await all;
	};
	const labels = (which: "undo" | "redo") => historyOf(project)[which].map((s) => s.label);
	return { project, how, sent, done, failed, finish, labels };
}

const value = (label: string, property = "Transparency"): PlaceStep => ({
	kind: "property",
	index: 3,
	property,
	raw: { type: "Float32", value: 0 },
	label,
});

describe("undos waiting together", () => {
	it("go as one, behind the one on its way", async () => {
		const q = queued(["1", "2", "3", "4"].map((l) => value(l)));
		for (let i = 0; i < 4; i++) queueStep(q.project, "undo", q.how);
		await q.finish();
		expect(q.sent).toEqual([["4"], ["3", "2", "1"]]);
		expect(q.labels("undo")).toEqual([]);
		expect(q.labels("redo")).toEqual(["~4", "~3", "~2", "~1"]);
		expect(q.done).toEqual(["4", "1"]);
	});

	it("stop at a step that must go alone", async () => {
		const q = queued([value("1"), value("2", "Name"), value("3"), value("4"), value("5")]);
		for (let i = 0; i < 5; i++) queueStep(q.project, "undo", q.how);
		await q.finish();
		expect(q.sent).toEqual([["5"], ["4", "3"], ["2"], ["1"]]);
		expect(q.labels("redo")).toHaveLength(5);
	});

	it("go one at a time where the host asks for that, each once", async () => {
		const q = queued(
			["1", "2", "3", "4"].map((l) => value(l)),
			(labels) => (labels.length > 1 ? "alone" : null),
		);
		for (let i = 0; i < 4; i++) queueStep(q.project, "undo", q.how);
		await q.finish();
		expect(q.sent).toEqual([["4"], ["3", "2", "1"], ["3"], ["2"], ["1"]]);
		expect(q.labels("undo")).toEqual([]);
	});

	it("are all let go where they are refused, and the history is as it was", async () => {
		const q = queued(
			["1", "2", "3", "4"].map((l) => value(l)),
			(labels) => (labels.length > 1 ? "no" : null),
		);
		for (let i = 0; i < 4; i++) queueStep(q.project, "undo", q.how);
		await q.finish();
		expect(q.failed).toEqual(["Refused. 2 undos after it were not made"]);
		expect(q.labels("undo")).toEqual(["1", "2", "3"]);
		expect(q.labels("redo")).toEqual(["~4"]);
	});

	it("are not taken back by a redo while they are on their way", async () => {
		const q = queued(["1", "2", "3"].map((l) => value(l)));
		for (let i = 0; i < 3; i++) queueStep(q.project, "undo", q.how);
		// The first answered: the other two go together, and are out.
		await new Promise((r) => setTimeout(r, 0));
		const finishing = q.finish();
		await new Promise((r) => setTimeout(r, 0));
		while (q.sent.length < 2) await new Promise((r) => setTimeout(r, 0));
		queueStep(q.project, "redo", q.how);
		await finishing;
		await q.finish();
		expect(q.sent).toEqual([["3"], ["2", "1"], ["~1"]]);
		expect(q.labels("undo")).toEqual(["~~1"]);
	});
});
