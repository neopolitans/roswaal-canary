/**
 * The place worked on from a second window (`second/builtHere.ts`,
 * `builtThere.ts`), on a place's real session: what is done there is done by
 * the editor's own queue and history, as one order of steps; what cannot be
 * is refused in words and changes nothing; and the file saved after it is the
 * file that was, but for what was done.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addChange } from "../src/app/addChild.js";
import type { PlaceInstanceChange } from "../src/app/api.js";
import { api, useTransport } from "../src/app/api.js";
import { insertParent } from "../src/app/insertObject.js";
import { deletePlan, deleteQuestion, sendInOrder } from "../src/app/placeDelete.js";
import { duplicateTops, sendCopies } from "../src/app/placeDuplicate.js";
import { answered, setTreeWorker } from "../src/app/placeElsewhere.js";
import { placeKeyAt } from "../src/app/placeFile.js";
import { samePaths } from "../src/app/placeFollow.js";
import {
	EMPTY,
	inverseOf,
	type PlaceStep,
	sendGroup,
	sendInstances,
	setHistory,
	setPlaceStepper,
	stepPlace,
} from "../src/app/placeHistory.js";
import { numberedAsAnswered, placeSettled, queueChange, queueStep } from "../src/app/placeQueue.js";
import { queueTreeChange } from "../src/app/placeRead.js";
import { placeWriters } from "../src/app/placeWriters.js";
import type { Viewer } from "../src/app/secondView/editorSide.js";
import type { Answer } from "../src/app/secondView/viewSide.js";
import { readBinary } from "../src/core/rbx/binary.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { BuiltHere } from "../src/extensions/placeEditor/app/second/builtHere.js";
import {
	BuiltThere,
	readWork,
	type Work,
} from "../src/extensions/placeEditor/app/second/builtThere.js";
import { Touched, touchedBy } from "../src/extensions/placeEditor/app/second/touched.js";
import type {
	PlaceEdit,
	PlaceMove,
	PlaceScale,
} from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	type HandleHow,
	writesOf,
} from "../src/extensions/placeEditor/app/viewport/handleWrites.js";
import { ApiSession } from "../src/server/routes.js";
import { richPlace } from "./sceneplaces.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const by = (x: number, y = 0, z = 0) => ({ position: [x, y, z], rotation: IDENTITY });

let root = "";
const over: (() => void)[] = [];
afterEach(async () => {
	for (const stop of over.splice(0)) stop();
	setPlaceStepper(null);
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** What each instance of a file holds, by its path: as text, to be compared. */
function held(bytes: Uint8Array): Map<string, string> {
	const out = new Map<string, string>();
	const plain = (_: string, v: unknown) =>
		v instanceof Uint8Array
			? `bytes ${Buffer.from(v).toString("base64")}`
			: v && typeof v === "object" && "className" in v && "props" in v
				? `ref ${(v as unknown as { name: string }).name}`
				: typeof v === "bigint"
					? String(v)
					: v;
	const doc = readBinary(bytes);
	const visit = (inst: (typeof doc.roots)[number], at: string, i: number) => {
		const here = `${at}/${inst.name}#${i}`;
		for (const [name, prop] of inst.props) out.set(`${here}.${name}`, JSON.stringify(prop, plain));
		inst.children.forEach((child, j) => {
			visit(child, here, j);
		});
	};
	doc.roots.forEach((one, i) => {
		visit(one, "", i);
	});
	return out;
}
const differ = (a: Map<string, string>, b: Map<string, string>) =>
	[...new Set([...a.keys(), ...b.keys()])]
		.filter((key) => a.get(key) !== b.get(key))
		.map((key) => key.replace(/#\d+/g, ""))
		.sort();

/** The editor's window with a place, and second windows of it. */
async function windows() {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-builds-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	const file = path.join(root, "place.rbxl");
	const original = writeBinaryPlace(richPlace());
	await writeFile(file, original);
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	// Its queue and history are its own.
	api.setProjectRoot(root);
	const wrote: string[] = [];
	useTransport({
		request: async (url, init) => {
			const at = new URL(url, "http://x");
			const method = init.method ?? "GET";
			if (method !== "GET") wrote.push(at.pathname);
			try {
				const answer = await session.handle(method, at.pathname.replace("/api", ""), {
					query: Object.fromEntries(at.searchParams),
					...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}),
				});
				return { ok: true, status: 200, statusText: "", payload: async () => answer } as never;
			} catch (err) {
				const { status = 500, message } = err as { status?: number; message: string };
				return {
					...{ ok: false, status, statusText: "" },
					payload: async () => ({ error: message }),
				} as never;
			}
		},
		events: () => ({ addEventListener: () => undefined, close: () => undefined }),
	});
	type Tree = { stamp: string; outline: PlaceOutline };
	const read = async () => (await session.handle("GET", "/place")) as Tree;
	let { stamp, outline } = await read();
	const key = placeKeyAt(stamp);
	setHistory(key, EMPTY);
	const warned: string[] = [];
	const writers = placeWriters(api, {
		may: async () => true,
		answered: () => undefined,
		written: (now) => {
			stamp = now;
		},
		warn: (_, detail) => warned.push(detail),
	});
	// As DataModel sends them; `quiet`: whether each was to leave what is picked there.
	const quiet: boolean[] = [];
	setPlaceStepper({
		project: () => key,
		step: (which, _whole, elsewhere) => {
			quiet.push(elsewhere === true);
			void queueStep(key, which, {
				stamp: () => stamp,
				failed: (err) => warned.push(String(err)),
				send: async (at, step) => {
					if (step.kind === "group") {
						const done = await sendGroup(step, at, async (now, one) => {
							const answer = await api.placeRestoreProperty(now, one.index, one.property, one.raw);
							return {
								stamp: answer.stamp,
								inverse: answer.undo ? { ...one, ...answer.undo } : null,
							};
						});
						stamp = done.stamp;
						return done;
					}
					if (step.kind === "property") {
						const { index, property, raw } = step;
						const answer = await api.placeRestoreProperty(at, index, property, raw);
						stamp = answer.stamp;
						return {
							stamp: answer.stamp,
							inverse: answer.undo ? { ...step, ...answer.undo } : null,
						};
					}
					if (step.kind === "instances") {
						const done = await sendInstances(step, at, async (now, one) => {
							const answer = await api.placeChange(now, one.change);
							return { answer, inverse: answer.undo ? inverseOf(one, answer.undo) : null };
						});
						({ stamp, outline } = await read());
						return done;
					}
					const answer = await api.placeChange(at, step.change);
					({ stamp, outline } = await read());
					return {
						stamp: answer.stamp,
						inverse: answer.undo ? inverseOf(step, answer.undo) : null,
					};
				},
			});
		},
	});
	let off: string | null = null;
	const kids = (i: number): number[] => [
		i,
		...outline.nodes.flatMap(([, , parent], j) => (parent === i ? kids(j) : [])),
	];
	const there = new BuiltThere({
		buildOff: () => off,
		stampNow: () => stamp,
		rowsIn: (items) => new Set(items.flatMap(kids)),
		nameOf: (i) => outline.nodes[i]?.[1] ?? "",
		spotFrom: async (_, { eye, dir }) => [0, 1, 2].map((a) => eye[a] + dir[a] * 10),
		carryOut: (work) =>
			work.do === "move"
				? writers.move(work.asked)
				: work.do === "scale"
					? writers.scale(work.asked)
					: writers.edit(work.asked),
	});
	over.push(there.start());
	// DataModel's tree, as far as it writes: what it shows is in PlaceBrowser.tsx.
	const tree = { behind: 0, asks: false, last: [] as string[] };
	over.push(
		setTreeWorker(async (asked) => {
			const same =
				stamp === asked.stamp ||
				(numberedAsAnswered(key, stamp) && numberedAsAnswered(key, asked.stamp));
			if (!same || tree.behind-- > 0) return { ok: false, behind: true };
			const { nodes, classes } = outline;
			const is = (i: number) => classes[nodes[i][0]];
			const plan = asked.kind === "delete" ? deletePlan(nodes, is, {}, asked.items) : null;
			if (plan && tree.asks && asked.kind === "delete" && !asked.agreed)
				return { ok: false, asks: deleteQuestion(plan, "place.rbxl") };
			return answered(asked.check, async (from) => {
				const no = asked.check();
				if (no !== null) return from.refused(no);
				let made: number[] = [];
				const send = async (at: string, body: PlaceInstanceChange) => api.placeChange(at, body);
				try {
					await queueTreeChange(key, stamp, async (against) => {
						if (asked.kind === "duplicate") {
							const tops = duplicateTops(nodes, is, asked.items);
							const above = asked.step === null ? null : { step: asked.step };
							const sent = await sendCopies(nodes, tops, above, against, send);
							made = sent.copies;
							return sent;
						}
						const bodies: PlaceInstanceChange[] = plan
							? plan.bodies
							: asked.kind === "insert"
								? [
										addChange(
											insertParent(nodes, is, asked.parent) as number,
											asked.className,
											"Workspace",
											false,
											undefined,
											await asked.spot([4, 1, 2]),
										),
									]
								: [];
						const sent = await sendInOrder(bodies, against, send, () => asked.kind, asked.kind);
						if (!plan && sent.last.index !== undefined) made = [sent.last.index];
						return sent;
					});
					({ stamp, outline } = await read());
					from.did(stamp, made);
				} catch (err) {
					from.refused((err as Error).message);
				}
			});
		}),
	);

	/** A second window: its hand, and what it was told. */
	const second = (id: string) => {
		const said: string[] = [];
		let told: ((data: unknown) => void) | undefined;
		const here = new BuiltHere(
			{
				ask: async (act) =>
					structuredClone(await there.act({ id } as Viewer, structuredClone(act))) as Answer,
				on: (_, heard) => {
					told = heard as (data: unknown) => void;
				},
			},
			(words) => said.push(words),
		);
		const picks: { now: number[]; made: string[] } = { now: [], made: [] };
		const hand = {} as {
			move: (m: PlaceMove) => Promise<string | null>;
			scale: (m: PlaceScale) => Promise<string | null>;
			edit: (m: PlaceEdit) => Promise<string | null>;
		};
		here.start({
			setMover: (f) => f && Object.assign(hand, { move: f }),
			setScaler: (f) => f && Object.assign(hand, { scale: f }),
			setEditor: (f) => f && Object.assign(hand, { edit: f }),
			stampNow: () => stamp,
			pickedIn: () => (picks.now.length ? { stamp, items: [...picks.now] } : null),
			pickAllAt: (_, items) => {
				picks.now = [...items];
				picks.made = items.map((i) => outline.nodes[i][1]);
			},
			copyAbove: () => ({ step: 0 }),
			aimAhead: () => ({ eye: [0, 50, 0], dir: [1, 0, 0] }),
		});
		return { here, said, picks, ...hand, hear: () => told?.(there.told()) };
	};
	const at = (name: string) => outline.nodes.findIndex((n) => n[1] === name);
	/** The place as it is now, saved, and what of it is another than it was opened with. */
	const changed = async () => {
		await placeSettled(key);
		await session.handle("POST", "/place/save", { body: { stamp } });
		({ stamp, outline } = await read());
		return differ(held(original), held(new Uint8Array(await readFile(file))));
	};
	return {
		...{ tree, there, writers, second, at, changed, warned, wrote, key, quiet },
		stamp: () => stamp,
		off: (why: string | null) => {
			off = why;
		},
		change: async (name: string, send: (against: string) => Promise<{ stamp: string }>) => {
			await queueChange(key, {
				at: stamp,
				renumbers: true,
				send: async (against) => {
					const answer = await send(against);
					stamp = answer.stamp;
					return { stamp: answer.stamp, step: null };
				},
			});
			({ outline } = await read());
			return name;
		},
		outline: () => outline,
		value: async (name: string, stored: string) =>
			(await api.placeInstance(stamp, at(name))).properties.find((p) => p.edit?.stored === stored)
				?.edit?.value,
	};
}
const RIG = "/Workspace/Rig";

describe("the place from a second window", () => {
	it("is changed by the editor's window, saved with that alone, and undone from either", async () => {
		const w = await windows();
		const one = w.second("one");
		const from = w.stamp();
		const made = await one.move({
			...{ stamp: from, label: "Drag Hull", items: [w.at("Hull")], by: by(3) },
		});
		expect(made).toBe(w.stamp());
		expect(made).not.toBe(from);
		expect(await w.changed()).toEqual([`${RIG}/Hull.CFrame`]);
		expect(await w.value("Hull", "CFrame")).toMatchObject({ position: [3, 5, 0] });
		one.hear();
		expect(one.here.getState()).toMatchObject({ off: null, undo: "Drag Hull", redo: null });
		await one.here.step("undo");
		expect(one.said).toEqual(["Undone: Drag Hull"]);
		expect(w.quiet).toEqual([true]);
		stepPlace("redo");
		await placeSettled(w.key);
		expect(w.quiet).toEqual([true, false]);
		stepPlace("undo");
		expect(await w.changed()).toEqual([]);
	});

	it("resizes, turns a pivot, and scales a model, each one step", async () => {
		const w = await windows();
		const one = w.second("one");
		const edit = (name: string, label: string, how: HandleHow) =>
			one.edit({
				...{ stamp: w.stamp(), index: w.at(name), label, how },
				writes: writesOf(how, name),
			});
		const size = (await w.value("Glass", "size")) as number[];
		await edit("Glass", "Resize Glass", { kind: "resize", axis: 1, grow: 2, shift: [0, 1, 0] });
		expect(await w.value("Glass", "size")).toEqual([size[0], size[1] + 2, size[2]]);
		await edit("Hull", "Move Hull's pivot", {
			...{ kind: "pivotMove", property: "PivotOffset", by: [0, 0, 1] },
		});
		expect(await w.value("Hull", "PivotOffset")).toMatchObject({ position: [0, 1, 1] });
		expect(await w.changed()).toEqual([
			`${RIG}/Glass.CFrame`,
			`${RIG}/Glass.size`,
			`${RIG}/Hull.PivotOffset`,
		]);
		const scaled = { items: [w.at("Rig")], about: [0, 0, 0], factor: 2 };
		expect(await one.scale({ stamp: w.stamp(), label: "Scale Rig", ...scaled })).not.toBeNull();
		for (let i = 0; i < 3; i++) {
			one.hear();
			await one.here.step("undo");
		}
		expect(w.warned).toEqual([]);
		expect(one.said).toEqual([
			"Undone: Scale Rig",
			"Undone: Move Hull's pivot",
			"Undone: Resize Glass",
		]);
		expect(await w.changed()).toEqual([]);
	});

	it("is one order of steps, whoever made them", async () => {
		const w = await windows();
		const one = w.second("one");
		await w.writers.move({
			stamp: w.stamp(),
			label: "Drag Ball",
			items: [w.at("Ball")],
			by: by(1),
		});
		await one.move({ stamp: w.stamp(), label: "Drag Ramp", items: [w.at("Ramp")], by: by(1) });
		one.hear();
		await one.here.step("undo");
		one.hear();
		await one.here.step("undo");
		expect(one.said).toEqual(["Undone: Drag Ramp", "Undone: Drag Ball"]);
		one.hear();
		await one.here.step("undo");
		expect(one.said.at(-1)).toBe("There is nothing to undo.");
		expect(await w.changed()).toEqual([]);
	});

	it("is not changed over what another hand did to the same thing since, and is to anything else", async () => {
		const w = await windows();
		const [one, two] = [w.second("one"), w.second("two")];
		const old = w.stamp();
		await w.writers.move({ stamp: old, label: "Drag Hull", items: [w.at("Hull")], by: by(5) });
		// The model it is in, by numbers of the place as it was before.
		const rig = { stamp: old, label: "Drag Rig", items: [w.at("Rig")], by: by(0, 9) };
		expect(await one.move(rig)).toBeNull();
		expect(one.said).toEqual([
			"Rig was changed in the other window meanwhile, and is as left there.",
		]);
		expect(await one.move({ ...rig, label: "Drag Ball", items: [w.at("Ball")] })).not.toBeNull();
		// What a third did is another hand's to this one, and its own to itself.
		const ball = { stamp: old, label: "Drag Ball", items: [w.at("Ball")], by: by(1) };
		expect(await two.move(ball)).toBeNull();
		expect(await one.move(ball)).not.toBeNull();
		expect(await w.changed()).toEqual([`${RIG}/Hull.CFrame`, "/Workspace/Shapes/Ball.CFrame"]);
		expect(await w.value("Hull", "CFrame")).toMatchObject({ position: [5, 5, 0] });
		expect(await w.value("Ball", "CFrame")).toMatchObject({ position: [-9, 12, 0] });
	});

	it("is never changed by a number of the place as it was before it was numbered anew", async () => {
		const w = await windows();
		const one = w.second("one");
		const old = w.stamp();
		const post = w.at("Post");
		await w.change("Ball", (against) =>
			api.placeChange(against, { kind: "delete", index: w.at("Ball") }),
		);
		expect(w.at("Post")).not.toBe(post);
		const before = await w.changed();
		expect(
			await one.move({ stamp: old, label: "Drag Post", items: [post], by: by(50) }),
		).toBeNull();
		expect(one.said[0]).toMatch(/^The place changed meanwhile/);
		expect(await w.changed()).toEqual(before);
	});

	it("has things duplicated, inserted and deleted, each one step, and picks what it made", async () => {
		const w = await windows();
		const one = w.second("one");
		const count = w.outline().nodes.length;
		one.picks.now = [w.at("Rig"), w.at("Hull"), w.at("Ball")];
		await one.here.duplicate();
		// Hull is in Rig, and goes with it.
		expect(one.picks.made.sort()).toEqual(["Ball", "Rig"]);
		await one.here.insert("Part", null);
		expect(one.picks.made).toEqual(["Part"]);
		expect(await w.value("Part", "CFrame")).toMatchObject({ position: [10, 50, 0] });
		const [made] = one.picks.now;
		await one.move({ stamp: w.stamp(), label: "Drag Part", items: [made], by: by(0, 5) });
		one.picks.now = [w.at("Glass"), w.at("Ramp")];
		await one.here.remove();
		expect([w.at("Glass"), w.at("Ramp")]).not.toContain(w.at("Hull"));
		expect(w.outline().nodes.filter(([, name]) => name === "Ramp")).toEqual([]);
		expect(one.said).toEqual([]);
		for (let i = 0; i < 4; i++) {
			await placeSettled(w.key);
			one.hear();
			await one.here.step("undo");
		}
		expect(w.warned).toEqual([]);
		expect(await w.changed()).toEqual([]);
		expect(w.outline().nodes).toHaveLength(count);
	});

	it("asks where the hand is before it deletes, and does what is answered", async () => {
		const w = await windows();
		const one = w.second("one");
		w.tree.asks = true;
		one.picks.now = [w.at("Ball")];
		const asked: string[] = [];
		let yes = false;
		one.here.ask = async (request) => {
			asked.push(request.title);
			return yes;
		};
		await one.here.remove();
		expect(w.at("Ball")).toBeGreaterThan(0);
		yes = true;
		// What was dragged since the question is no worse for a no.
		await one.move({ stamp: w.stamp(), label: "Drag", items: [w.at("Ramp")], by: by(1) });
		await one.here.remove();
		expect(w.at("Ball")).toBe(-1);
		expect(asked).toEqual(["Delete Ball?", "Delete Ball?"]);
		expect(one.said).toEqual([]);
	});

	it("deletes nothing that another hand has changed since, nor by an old number", async () => {
		const w = await windows();
		const one = w.second("one");
		const old = w.stamp();
		const act = (seq: number, work: Work) =>
			w.there.act({ id: "v" }, { kind: "build", seq, heard: seq - 1, work });
		const [ball, post] = [w.at("Ball"), w.at("Post")];
		await w.writers.move({ stamp: old, label: "Drag Ball", items: [ball], by: by(5) });
		const gone = (items: number[]): Work => ({ do: "delete", stamp: old, items, agreed: false });
		expect(await act(1, gone([ball]))).toEqual({
			ok: false,
			why: "Ball was changed in the other window meanwhile, and is as left there.",
		});
		// Something else, by the same old version, whose numbers still hold.
		expect(await act(2, gone([w.at("Drum")]))).toMatchObject({ ok: true });
		const before = await w.changed();
		one.picks.now = [post];
		for (const work of [
			gone([post]),
			{ do: "duplicate", stamp: old, items: [post], step: 0 },
			{
				...{ do: "insert", stamp: old, className: "Part", parent: post },
				...{ eye: [0, 0, 0], dir: [0, 0, 1], step: 0, far: false },
			},
		] as Work[])
			expect(
				await w.there.act({ id: work.do }, { kind: "build", seq: 1, heard: 0, work }),
				work.do,
			).toMatchObject({ ok: false });
		expect(await w.changed()).toEqual(before);
	});

	it("waits for the rows of the editor's tree, which are drawn a moment after", async () => {
		const w = await windows();
		const one = w.second("one");
		w.tree.behind = 3;
		one.picks.now = [w.at("Ball")];
		await one.here.remove();
		expect(w.at("Ball")).toBe(-1);
		w.tree.behind = Number.POSITIVE_INFINITY;
		one.picks.now = [w.at("Drum")];
		await one.here.remove();
		expect(one.said[0]).toMatch(/^The place changed meanwhile/);
		expect(w.at("Drum")).toBeGreaterThan(0);
	});

	it("does an act once however often it comes, and none that was built on one not taken", async () => {
		const w = await windows();
		const move = (x: number, name = "Ball"): Work => ({
			...{ do: "move", stamp: w.stamp(), label: "Drag", items: [w.at(name)], by: by(x) },
		});
		const act = (seq: number, heard: number, work: unknown) =>
			w.there.act({ id: "v" }, { kind: "build", seq, heard, work });
		const first = move(1);
		const [a, b] = await Promise.all([act(1, 0, first), act(1, 0, first)]);
		expect(a).toEqual(b);
		expect(await w.value("Ball", "CFrame")).toMatchObject({ position: [-9, 3, 0] });
		w.off("Sculpt is out in the editor's window. Press Done there first.");
		expect(await act(2, 1, move(1))).toEqual({
			...{ ok: false, why: "Sculpt is out in the editor's window. Press Done there first." },
		});
		w.off(null);
		// Drawn before it was heard that the one before it is not there.
		expect(await act(3, 1, move(1))).toMatchObject({ ok: false });
		expect(await act(4, 3, move(1))).toMatchObject({ ok: true });
		expect(await act(2, 3, move(1))).toMatchObject({ ok: false });
		expect(await w.value("Ball", "CFrame")).toMatchObject({ position: [-8, 3, 0] });
	});

	it("waits its turn behind what the editor's own hand has under way, and lets nothing of that go", async () => {
		const w = await windows();
		const one = w.second("one");
		const at = w.stamp();
		const own = [1, 2, 3].map((x) =>
			w.writers.move({ stamp: at, label: "Drag Ball", items: [w.at("Ball")], by: by(x) }),
		);
		const theirs = one.move({ stamp: at, label: "Drag Ball", items: [w.at("Ball")], by: by(100) });
		const beside = one.move({ stamp: at, label: "Drag Ramp", items: [w.at("Ramp")], by: by(100) });
		expect((await Promise.all(own)).every(Boolean)).toBe(true);
		expect(await theirs).toBeNull();
		// Let go of after one that was not taken, without having heard of that.
		expect(await beside).toBeNull();
		expect(await w.value("Ball", "CFrame")).toMatchObject({ position: [-4, 3, 0] });
		expect(await w.value("Ramp", "CFrame")).toMatchObject({ position: [-10, 3, 8] });
		expect(w.warned).toEqual([]);
	});

	it("does nothing for an act that is not whole, or of a kind there is not", async () => {
		const w = await windows();
		const good = { do: "move", stamp: w.stamp(), label: "Drag", items: [3], by: by(1) };
		expect(readWork(good)).toEqual(good);
		const bad: unknown[] = [
			...[null, 5, {}, { ...good, do: "forget" }, { ...good, items: [] }],
			...[
				{ ...good, items: [-1] },
				{ ...good, items: [1.5] },
				{ ...good, items: "3" },
			],
			...[
				{ ...good, by: by(Number.NaN) },
				{ ...good, by: { position: [1, 2, 3], rotation: [1] } },
			],
			...[
				{ ...good, stamp: 4 },
				{ ...good, label: "" },
			],
			{ do: "scale", stamp: "s", label: "l", items: [1], about: [0, 0, 0], factor: 0 },
			{
				...{ do: "handle", stamp: "s", label: "l", index: 1 },
				how: { kind: "pivotMove", property: "Source", by: [0, 0, 0] },
			},
			{ do: "step", which: "save" },
			{ do: "delete", stamp: "s", items: [] },
			{ do: "duplicate", stamp: "s", items: [1], step: -1 },
			{
				...{ do: "insert", stamp: "s", className: "../x", parent: null },
				...{ eye: [0, 0, 0], dir: [0, 0, 1], step: 0 },
			},
		];
		for (const one of bad) expect(readWork(one), JSON.stringify(one)).toBeNull();
		// Nothing more of it is taken along.
		expect(readWork({ ...good, check: "x", path: "y" })).toEqual(good);
		w.wrote.length = 0;
		await w.there.act({ id: "v" }, { kind: "build", seq: 1, heard: 0, work: bad[3] });
		expect(await w.there.act({ id: "v" }, { kind: "build", work: good })).toMatchObject({
			ok: false,
		});
		expect(w.wrote).toEqual([]);
	});
});

describe("what a change touched", () => {
	const step = (property: string): PlaceStep => ({
		...{ kind: "property", index: 4, property, label: "x" },
		raw: {} as never,
	});
	it("is where a thing is and how large, and not how it looks; and all of it where that is not known", () => {
		expect(touchedBy(step("CFrame"))).toEqual([4]);
		expect(touchedBy(step("Color3uint8"))).toEqual([]);
		expect(touchedBy(step("Name"))).toBeNull();
		expect(touchedBy(null)).toBeNull();
		expect(
			touchedBy({ kind: "group", label: "x", steps: [step("size"), step("Material")] as never }),
		).toEqual([4]);
	});
	it("is told from a version on, and of one it no longer knows is taken to be anything", () => {
		const touched = new Touched();
		for (let i = 0; i < 300; i++) touched.heard({ stamp: `s${i}`, undoes: [step("CFrame")] });
		const [four, five] = [new Set([4]), new Set([5])];
		expect(touched.since("s299", "v", four)).toBeNull();
		expect(touched.since("s298", "v", four)).toBe("these");
		expect(touched.since("s298", "v", five)).toBeNull();
		expect(touched.since("s0", "v", five)).toBe("place");
		touched.own("s299", "v");
		expect(touched.since("s298", "v", four)).toBeNull();
	});
	it("is nothing where all that was done was taken back, however often", () => {
		const touched = new Touched();
		for (const stamp of ["moved", "first", "moved again", "first"])
			touched.heard({ stamp, undoes: [step("CFrame")] });
		expect(touched.since("first", "v", new Set([4]))).toBeNull();
		expect(touched.since("moved", "v", new Set([4]))).toBe("these");
	});
});

it("finds what is picked again by its path, and lets go of what may be another", () => {
	type Node = [number, string, number, number];
	const nodes = (...names: string[]): Node[] => [
		[0, "Workspace", -1, 0],
		...names.map((name): Node => [1, name, 0, 0]),
	];
	const [was, now] = [nodes("A", "Part", "Part", "B"), nodes("Part", "Part", "B")];
	expect(samePaths(was, now, [4])).toEqual([3]);
	expect(samePaths(was, now, [1, 2, 4])).toEqual([3]);
});
