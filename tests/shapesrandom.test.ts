/**
 * Shapes made, edited, replaced, undone and made again among other edits, at
 * random but always the same for a seed: after each, every instance the edit
 * was not of is held to what it was, value by value, from a new reading of the
 * place; an undo and a redo to the very place they go back to; and the
 * document kept for edits to the place written.
 *
 * A few run here. `SHAPES_RUNS=200` runs that many.
 */

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { PlaceInstanceChange } from "../src/app/api.js";
import type { FlowShape, Vec } from "../src/core/flow/recipe.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { moveShape, spinShape } from "../src/core/flow/transform.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { outlinePlace, SHAPE } from "../src/core/rbx/browse.js";
import { baseDefaults, classDefaults } from "../src/core/rbx/classDefaults.js";
import { documentDifference, exactly, sameAsWritten } from "../src/core/rbx/compare.js";
import { type RbxDocument, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { FLOW_MOST, isFlowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { convertPlace } from "../src/core/rbx/serialize.js";
import { classChain } from "../src/core/roblox.js";
import {
	random,
	someBreaker,
	someFall,
	someLoop,
	somePath,
	someRings,
	someSwell,
	someWave,
	tidy,
	varied,
} from "./flowshapes.js";
import { type Answer, making, type Opened, opened } from "./shapeplaces.js";

const RUNS = Number(process.env.SHAPES_RUNS ?? 4);
const FROM = Number(process.env.SHAPES_FROM ?? 0);
const STEPS = 14;

const example = (name: string) =>
	new Uint8Array(readFileSync(new URL(`../examples/${name}/place.rbxl`, import.meta.url)));
/** Nine thousand instances: a minute a run, so only where it is asked for. */
const CLIFFSIDE = () => example("cliffside-haven");
const PLACES: [name: string, share: number, bytes: () => Uint8Array][] = [
	["blank", 5, blankPlaceBytes],
	["blank, XML", 5, () => new TextEncoder().encode(blankPlaceXml())],
	["m103", 4, () => example("m103")],
	["m103, XML", 2, () => convertPlace(example("m103"), "rbxlx").bytes],
	["Cliffside Haven", 2, CLIFFSIDE],
];
/** The place of each run, the larger the seldomer. */
const TURN = PLACES.filter(([, , bytes]) => process.env.SHAPES_RUNS || bytes !== CLIFFSIDE)
	.flatMap((place) => Array.from({ length: place[1] }, () => place))
	.sort((a, b) => ((a[1] * 7 + a[0].length) % 5) - ((b[1] * 7 + b[0].length) % 5));

interface Allowed {
	/** Instances in only one of the two: made, or taken out. */
	gone?: ReadonlySet<RbxInstance>;
	made?: ReadonlySet<RbxInstance>;
	/** Values the edit was of, by the instance before. */
	edited?: (inst: RbxInstance, prop: string) => boolean;
	/** What the edit put in another parent, and which it is now. */
	moved?: ReadonlyMap<RbxInstance, RbxInstance>;
	/** What gave way to what. */
	instead?: ReadonlyMap<RbxInstance, RbxInstance>;
}

const starting = (inst: RbxInstance, prop: string) => {
	const chain = classChain(inst.className);
	return (classDefaults(inst.className, chain) ?? baseDefaults(chain)).get(prop)?.value;
};

/** The first thing that is not in `b` as it was in `a`, but for what is allowed; undefined where there is none. */
function unlike(a: RbxDocument, b: RbxDocument, allowed: Allowed = {}): string | undefined {
	const { gone, made, edited, moved, instead } = allowed;
	const p = [...walk(a.roots)].filter((inst) => !gone?.has(inst));
	const q = [...walk(b.roots)].filter((inst) => !made?.has(inst));
	if (p.length !== q.length) return `${p.length} instances, and ${q.length}`;
	const to = new Map(moved);
	const there = new Set(to.values());
	if (there.size !== to.size) return "one moved, now two";
	const stayed = q.filter((inst) => !there.has(inst));
	p.filter((inst) => !to.has(inst)).forEach((inst, i) => {
		to.set(inst, stayed[i]);
	});
	for (const [was, is] of instead ?? []) to.set(was, is);
	const same = (x: object, y: object) => to.get(x as RbxInstance) === y;
	for (const inst of p) {
		const is = to.get(inst) as RbxInstance;
		const what = `${inst.className} ${inst.name}`;
		if (inst.className !== is.className) return `${what}'s class`;
		if (inst.name !== is.name && !edited?.(inst, "Name")) return `${what}'s name`;
		if (!moved?.has(inst) && inst.parent && to.get(inst.parent) !== is.parent)
			return `${what}'s parent`;
		for (const [prop, { type, value }] of inst.props) {
			const other = is.props.get(prop);
			if (edited?.(inst, prop)) continue;
			// A reference to one that is gone is to nothing.
			const want = type === "Ref" && value && !to.has(value as RbxInstance) ? null : value;
			if (other?.type !== type || !exactly(want, other.value, same)) return `${what}.${prop}`;
		}
		// A binary place has a column for each property of a class: one the edit brought holds what a part starts with.
		for (const [prop, { value }] of is.props)
			if (!inst.props.has(prop) && !edited?.(inst, prop) && value !== null) {
				const start = starting(inst, prop);
				if (start === undefined || !sameAsWritten(start, value)) return `${what}.${prop}, new`;
			}
	}
	return undefined;
}

interface Step {
	route: string;
	body: object;
	/** The place before the edit it undoes. */
	back: RbxDocument;
}

/** A place, the edits made to it, and what each was of. */
class Run {
	doc: RbxDocument;
	order: RbxInstance[] = [];
	stamp = "";
	undo: Step[] = [];
	redo: Step[] = [];
	readonly log: string[] = [];

	constructor(
		readonly on: Opened,
		readonly r: () => number,
		bytes: Uint8Array,
	) {
		this.doc = readRbx(bytes);
	}

	/** The place as the session has it, read anew; and held to the document it keeps. */
	async look(now?: Answer): Promise<RbxDocument> {
		const { session } = this.on;
		const [edits] = [...session["unsaved"].values()];
		const bytes = edits?.bytes ?? new Uint8Array(readFileSync(this.on.file));
		const doc = readRbx(bytes);
		const kept = session["place"];
		if (kept) expect(documentDifference(kept.doc, doc)).toBeUndefined();
		if (doc.format === "binary")
			expect(new Set(doc.instances.map((i) => i.ref)).size).toBe(
				Math.max(...doc.instances.map((i) => i.ref as number)) + 1,
			);
		const { outline, order } = outlinePlace(doc);
		const tree = now ?? (await this.on.tree());
		expect(tree.outline.nodes.length).toBe(order.length);
		order.forEach((inst, i) => {
			if (((outline.nodes[i][3] & SHAPE) !== 0) !== isFlowModel(inst)) throw new Error("a mark");
			if (tree.outline.nodes[i][3] !== outline.nodes[i][3]) throw new Error("the outline's marks");
		});
		this.stamp = tree.stamp;
		this.order = order;
		return doc;
	}

	pick<T>(list: readonly T[]): T | undefined {
		return list[Math.floor(this.r() * list.length)];
	}
	row = (inst: RbxInstance) => this.order.indexOf(inst);
	shapes = () => this.order.filter(isFlowModel);

	/** One edit sent, and the place held to what it was but for `allowed`, worked out from the place after. */
	async edit(
		what: string,
		route: string,
		body: object,
		allowed: (after: RbxDocument, now: Answer) => Allowed,
	): Promise<Answer> {
		this.log.push(what);
		const before = this.doc;
		const now = await this.on.post<Answer>(route, { stamp: this.stamp, ...body });
		const after = await this.look("outline" in now ? now : undefined);
		const wrong = unlike(before, after, allowed(after, now));
		if (wrong) throw new Error(`${wrong} was changed`);
		this.doc = after;
		const undo = now.undo as PlaceInstanceChange | { property: string };
		this.undo.push({
			back: before,
			...("kind" in undo
				? { route: "/place/instance", body: undo }
				: {
						route: "/place/property",
						body: { index: (body as { index: number }).index, ...undo },
					}),
		});
		this.redo = [];
		return now;
	}

	async step(which: "undo" | "redo"): Promise<void> {
		const taken = this[which].pop();
		if (!taken) return;
		this.log.push(which);
		const before = this.doc;
		const now = await this.on.post<Answer>(taken.route, { stamp: this.stamp, ...taken.body });
		const after = await this.look("outline" in now ? now : undefined);
		const wrong = unlike(taken.back, after);
		if (wrong) throw new Error(`${wrong} did not come back`);
		this.doc = after;
		const back = now.undo as object;
		const body =
			"property" in back ? { index: (taken.body as { index: number }).index, ...back } : back;
		this[which === "undo" ? "redo" : "undo"].push({ route: taken.route, body, back: before });
	}
}

const anew = (r: () => number): FlowShape => {
	const seed = Math.floor(r() * 1e6);
	const kinds = [
		() => somePath(seed),
		() => someLoop(seed, { shape: "round", strands: 1 + Math.floor(r() * 3) }),
		() => varied(someRings(seed), seed),
		() => someRings(seed),
		() => somePath(seed, { shape: "bead" }),
		() => someWave(seed, { transparency: 0.3 }),
		() => someBreaker(seed, { detail: r() }),
		() => someFall(seed),
		() => someSwell(seed, { transparency: 0.15 }),
	];
	const f = kinds[Math.floor(r() * kinds.length)]();
	const far = r() < 0.2 ? 6000 : 300;
	const to: Vec = [(r() - 0.5) * far, r() * 100, (r() - 0.5) * far];
	return fitted(tidy(moveShape(spinShape(f, [r(), r() + 0.1, r()], r() * 360, [0, 0, 0]), to)));
};

const inside = (inst: RbxInstance) => new Set(walk([inst]));

async function make(run: Run): Promise<void> {
	const { r } = run;
	const shapes = Array.from({ length: 1 + Math.floor(r() * 1.6) }, () => anew(r));
	if (shapes.reduce((n, f) => n + shapePieces(f).length, 0) > FLOW_MOST) return;
	const homes = run.order.filter((i) =>
		i.parent ? i.className === "Folder" || i.className === "Model" : i.className === "Workspace",
	);
	const home = r() < 0.6 ? run.order.find((i) => i.className === "Workspace") : run.pick(homes);
	if (!home) return;
	const collide = r() < 0.7;
	const body = making(run.row(home), shapes, collide ? {} : { collide });
	/** Put in Workspace, they are in its one Folder of them. */
	const isFolder = (i: RbxInstance) =>
		i.className === "Folder" && i.name === "Shapes" && i.parent?.className === "Workspace";
	const had = run.order.some(isFolder);
	const now = await run.edit("make", "/place/instance", body, (after, now) => {
		const { order } = outlinePlace(after);
		const models = (now.shapes ?? []).map((row) => order[row]);
		const [into] = models.map((model) => model.parent as RbxInstance);
		if (home.className === "Workspace") expect(isFolder(into)).toBe(true);
		const fresh = home.className === "Workspace" && !had;
		return { made: new Set([...walk(models), ...(fresh ? [into] : [])]) };
	});
	holds(run, now, shapes, collide);
}

/** What was just made, read back: the very recipes, and as many pieces. */
function holds(run: Run, now: Answer, shapes: readonly FlowShape[], collide: boolean): void {
	now.shapes?.forEach((row, i) => {
		const flow = readFlow(run.order[row]);
		if (!flow || "problem" in flow) throw new Error(flow?.problem ?? "no recipe");
		expect(flow.changes).toEqual([]);
		expect(flow.shape).toEqual(shapes[i]);
		expect(flow.collide).toBe(collide);
		expect(flow.pieces).toHaveLength(shapePieces(shapes[i]).length);
	});
}

async function replace(run: Run): Promise<void> {
	const { r } = run;
	const all = run.shapes();
	const picked = new Set([run.pick(all), ...(r() < 0.3 ? [run.pick(all)] : [])]);
	const old = [...picked].filter((m) => m !== undefined);
	if (!old.length) return;
	if (old.some((m) => old.some((n) => n !== m && inside(m).has(n)))) return;
	const read = await run.on.read(run.stamp, old.map(run.row));
	const flows = old.map((m) => readFlow(m));
	const shapes: FlowShape[] = [];
	for (const one of read) {
		if (!one || one.problem !== undefined) return;
		const f = one.shape;
		const next = r() < 0.2 ? anew(r) : r() < 0.5 ? moveShape(f, [r(), r(), 0]) : f;
		shapes.push(
			fitted(
				tidy("s" in next ? ({ ...next, s: { ...next.s, c1: "#a01020" } } as FlowShape) : next),
			),
		);
	}
	if (shapes.reduce((n, f) => n + shapePieces(f).length, 0) > FLOW_MOST) return;
	const body = making(run.row(old[0]), shapes, { replaces: old.map(run.row) });
	const gone = new Set<RbxInstance>();
	const moved = new Set<RbxInstance>();
	flows.forEach((flow, i) => {
		if (!flow || "problem" in flow) return;
		gone.add(old[i]);
		for (const piece of flow.pieces) {
			gone.add(piece);
			for (const inst of walk(piece.children)) moved.add(inst);
		}
		for (const inst of walk(flow.own)) moved.add(inst);
	});
	const carry = r() < 0.8;
	if (!carry) Object.assign(body, { carry });
	const now = await run.edit("replace", "/place/instance", body, (after, now) => {
		const { order } = outlinePlace(after);
		const models = (now.shapes ?? []).map((row) => order[row]);
		const made = new Set<RbxInstance>(models);
		models.forEach((model, i) => {
			const flow = flows[i] as Exclude<(typeof flows)[number], null | { problem: string }>;
			if (shapes[i].type === (read[i] as { shape: FlowShape }).shape.type)
				expect(model.name).toBe(old[i].name);
			// Where it was among the others, and what was in it after its pieces.
			const at = old[i].parent?.children.indexOf(old[i]);
			expect(model.parent?.children.indexOf(model)).toBe(at);
			const n = model.children.length - flow.own.length;
			for (const part of model.children.slice(0, n)) made.add(part);
			expect(model.children.slice(n).map((c) => c.name)).toEqual(flow.own.map((c) => c.name));
		});
		// Each found again by its id; without ids what was in the Model is in it in the same order,
		// and what was in its pieces is all alike.
		const byId = new Map(order.map((inst) => [inst.props.get("UniqueId")?.value, inst]));
		const own = models.flatMap((model, i) => {
			const flow = flows[i] as Exclude<(typeof flows)[number], null | { problem: string }>;
			const n = model.children.length - flow.own.length;
			return [
				...model.children.slice(0, n).flatMap((part) => [...walk(part.children)]),
				...walk(model.children.slice(n)),
			];
		});
		expect(own).toHaveLength(moved.size);
		return {
			gone,
			made,
			moved: new Map(
				[...moved].map((inst, i) => {
					const id = inst.props.get("UniqueId")?.value;
					return [inst, (id === undefined ? own[i] : byId.get(id)) as RbxInstance];
				}),
			),
			// What is on it goes with its surface, keeping its size, or stays where it is.
			edited: (inst, prop) =>
				moved.has(inst) &&
				(prop === "CFrame" || prop === "WorldPivotData") &&
				(carry || inst.className === "Attachment"),
			instead: new Map(old.map((m, i) => [m, models[i]])),
		};
	});
	holds(run, now, shapes, true);
}

const FRAMES = new Set(["CFrame", "WorldPivotData", "size", "PivotOffset", "Scale", "Offset"]);
/** A Model's Scale: a binary place without one has it for every Model once one is scaled. */
const SCALE = "ScaleFactor";
const isPlaced = (i: RbxInstance) => /^(Part|WedgePart|MeshPart)$/.test(i.className);

const OTHERS: ((run: Run) => Promise<unknown>)[] = [
	async (run) => {
		// A shape, one of its pieces, or anything else, turned and moved.
		const from = run.r() < 0.6 ? run.shapes() : run.order.filter(isPlaced);
		const one = run.pick(from);
		if (!one) return;
		const all = inside(one);
		const by = {
			position: [run.r() * 9, 3, run.r()],
			rotation: [0.6, 0, 0.8, 0, 1, 0, -0.8, 0, 0.6],
		};
		const at = run.row(one);
		await run.edit(
			"move",
			"/place/instance",
			{ kind: "transform", index: at, items: [at], by },
			() => ({
				edited: (inst, prop) => all.has(inst) && FRAMES.has(prop),
			}),
		);
	},
	async (run) => {
		const one = run.pick(run.shapes());
		if (!one) return;
		const all = inside(one);
		const at = run.row(one);
		const body = { kind: "scale", index: at, items: [at], about: [1, 2, 3], factor: 0.7 + run.r() };
		await run.edit("scale", "/place/instance", body, () => ({
			edited: (inst, prop) => prop === SCALE || (all.has(inst) && FRAMES.has(prop)),
		}));
	},
	async (run) => {
		const one = run.pick(
			run.order.filter((i) => isPlaced(i) || isFlowModel(i) || i.className === "Folder"),
		);
		if (!one?.parent || one.service) return;
		await run.edit("delete", "/place/instance", { kind: "delete", index: run.row(one) }, () => ({
			gone: inside(one),
		}));
	},
	async (run) => {
		// Something of a person's own, in a shape or in one of its pieces.
		const home = run.pick(run.shapes());
		const piece = home && run.pick(home.children.filter(isPlaced));
		const into = run.r() < 0.4 ? piece : home;
		if (!into) return;
		const className = into === home ? "Part" : "PointLight";
		const there = (piece?.props.get("CFrame")?.value as { position: number[] } | undefined)
			?.position;
		const at = there?.map((v) => v + run.r() * 2);
		const body = { kind: "add", index: run.row(into), className, name: "Lamp", at };
		await run.edit("add", "/place/instance", body, (after, now) => ({
			made: inside(outlinePlace(after).order[now.index as number]),
		}));
	},
	async (run) => {
		const piece = run.pick(run.shapes())?.children.find(isPlaced);
		if (!piece?.props.has("Color3uint8")) return;
		const body = { index: run.row(piece), property: "Color3uint8", value: [32, 64, 96] };
		await run.edit("recolour", "/place/property", body, () => ({
			edited: (inst, prop) => inst === piece && prop === "Color3uint8",
		}));
	},
	async (run) => {
		const one = run.pick(run.shapes());
		if (!one) return;
		const body = { index: run.row(one), name: "Speed", set: "number", value: run.r() };
		await run.edit("attribute", "/place/attribute", body, () => ({
			edited: (inst, prop) => inst === one && prop === "AttributesSerialize",
		}));
	},
	async (run) => {
		const one = run.pick(run.shapes());
		if (!one) return;
		await run.edit(
			"duplicate",
			"/place/instance",
			{ kind: "duplicate", index: run.row(one) },
			(after, now) => ({
				made: inside(outlinePlace(after).order[now.index as number]),
			}),
		);
	},
	async (run) => {
		// Something elsewhere that points at one: a replace has it point at the new one.
		const one = run.pick(run.shapes());
		const watch = run.order.find((i) => i.className === "ObjectValue");
		if (!one) return;
		if (!watch) {
			const index = run.order.findIndex((i) => i.className === "Workspace");
			const body = { kind: "add", index, className: "ObjectValue", name: "Watcher" };
			await run.edit("add a value", "/place/instance", body, (after, now) => ({
				made: inside(outlinePlace(after).order[now.index as number]),
			}));
			return;
		}
		const body = { index: run.row(watch), property: "Value", value: run.row(one) };
		await run.edit("point", "/place/property", body, () => ({
			edited: (inst, prop) => inst === watch && prop === "Value",
		}));
	},
];

async function sequence(seed: number, start: Uint8Array): Promise<string[]> {
	const r = random(seed * 7919 + 13);
	let on = await opened(start);
	let run = new Run(on, r, start);
	try {
		run.doc = await run.look();
		await make(run);
		for (let n = 1; n < STEPS; n++) {
			const what = r();
			if (what < 0.16) await make(run);
			else if (what < 0.4) await replace(run);
			else if (what < 0.56) {
				for (let k = Math.ceil(r() * 3); k > 0; k--) await run.step("undo");
			} else if (what < 0.68) {
				for (let k = Math.ceil(r() * 3); k > 0; k--) await run.step("redo");
			} else if (what < 0.74) {
				run.log.push("save");
				await on.saved();
				const now = await run.look();
				expect(unlike(run.doc, now)).toBeUndefined();
				run.doc = now;
			} else if (what < 0.78) {
				// The file, opened as another project: nothing to undo, and everything as it was.
				const bytes = await on.saved();
				const { log, doc } = run;
				await on.done();
				on = await opened(bytes);
				run = new Run(on, r, bytes);
				run.log.push(...log, "reload");
				run.doc = await run.look();
				expect(unlike(doc, run.doc)).toBeUndefined();
			} else await OTHERS[Math.floor(r() * OTHERS.length)](run);
		}
		// And all the way back.
		while (run.undo.length) await run.step("undo");
		await on.saved();
		return run.log;
	} catch (err) {
		(err as Error).message += ` (seed ${seed}, after ${run.log.join(", ")})`;
		throw err;
	} finally {
		await on.done();
	}
}

it.each(PLACES.map(([name]) => name))(
	"every other instance is as it was, and undo goes back: %s",
	async (name) => {
		const done: string[] = [];
		let bytes: Uint8Array | undefined;
		for (let seed = FROM; seed < FROM + RUNS; seed++) {
			const place = TURN[seed % TURN.length];
			if (place[0] !== name) continue;
			bytes ??= place[2]();
			done.push(...(await sequence(seed, bytes)));
		}
		if (process.env.SHAPES_RUNS) {
			const count: Record<string, number> = {};
			for (const what of done) count[what] = (count[what] ?? 0) + 1;
			console.error(name, done.length, JSON.stringify(count));
		}
	},
	3_600_000,
);
