/** The rooms of Sculpt and Sketch: the same tools in each, said in one place, and what each has room for. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOMS, type Room, roomBefore, roomFor } from "../src/app/drawRoom.js";
import { dyesFit, shelfFits } from "../src/extensions/placeEditor/app/rooms/Blocks.jsx";
import {
	arrange,
	arrangeRails,
	arrangeTouch,
	everyTool,
	inRings,
	type ModeParts,
	toolsIn,
	toolsOf,
} from "../src/extensions/placeEditor/app/rooms/parts.js";
import type { Tool } from "../src/extensions/placeEditor/app/rooms/Tool.jsx";
import { handBefore } from "../src/extensions/placeEditor/app/shapes/modeForm.js";
import { brushCards } from "../src/extensions/placeEditor/app/shapes/SculptBar.jsx";
import type { TallSize } from "../src/extensions/placeEditor/app/shapes/SizeNumber.jsx";

const tool = (id: string, more: Partial<Tool> = {}): Tool => ({
	...{ id, icon: "shapes", label: id, title: id, run: () => undefined },
	...more,
});
const of = (ids: string) => ids.split(" ").map((id) => tool(id));
const size = (label: string) =>
	({
		label,
		value: 4,
		unit: "pixels",
		icon: "sizeWidth",
		range: { least: 1, most: 9 },
	}) as unknown as TallSize;
const RING = tool("ring");

const sculpt: ModeParts = {
	mode: "sculpt",
	tools: of("draw edit rub loop rings"),
	on: [],
	now: [],
	lies: of("lies"),
	panels: of("pen"),
	sizes: [size("Width"), size("Thickness")],
	brushes: { tool: tool("brush"), cards: [], liked: false },
	colours: { tool: tool("colour"), last: [] },
	steps: of("undo redo"),
	done: tool("done"),
	view: of("grid square"),
	card: of("alone look bare"),
	ring: ["draw", "rub", "brush", "colour", "edit", "grid", "size"],
	near: of("brush rub edit"),
};
const editing: ModeParts = {
	...sculpt,
	brushes: undefined,
	lies: [],
	now: of("edit.pick edit.move edit.turn edit.size edit.pivot edit.snap edit.numbers edit.delete"),
	done: null,
	// There what draws is the way back, and not the brush.
	near: of("draw rub edit"),
};
const sketch: ModeParts = {
	mode: "sketch",
	tools: of("pencil ink rub highlight wash"),
	on: of("on.note on.air on.paper on.surface"),
	now: of("rub.part rub.all"),
	lies: [],
	panels: of("pen"),
	sizes: [size("Rubber")],
	steady: tool("steady"),
	colours: { tool: tool("colour"), last: [] },
	layers: { tool: tool("layers"), rows: [] },
	steps: of("undo redo"),
	done: null,
	view: of("square"),
	card: of("hidden look bare"),
	ring: ["pencil", "rub", "ink", "colour", "highlight", "on.note", "size"],
	near: of("pencil rub on.note layers"),
};
const MODES = { sculpt, editing, sketch };
const rooms = ROOMS.map(([room]) => room);
/** All that somebody in a room can reach: what `arrange` puts out, and the view's card, which is in each. */
const reached = (room: Room, parts: ModeParts) =>
	new Set([...toolsOf(arrange(room, parts, RING)), ...parts.card.map(({ id }) => id)]);

describe("the rooms", () => {
	it.each(Object.entries(MODES))("have the same tools, every one there is: %s", (_, parts) => {
		const all = everyTool(parts).map(({ id }) => id);
		for (const room of rooms) {
			const there = reached(room, parts);
			for (const own of ["ring", "size"]) there.delete(own);
			expect([...there].sort(), room).toEqual([...new Set(all)].sort());
		}
		const { shelf, card } = arrangeRails(parts, RING);
		const rails = [...parts.tools, ...parts.steps, ...toolsIn(shelf), ...card].map(({ id }) => id);
		expect([...new Set(rails)].sort(), "rails").toEqual([...new Set([...all, "ring"])].sort());
	});

	it("have a new tool by its being said once, wherever that is", () => {
		const fresh = tool("fresh");
		const places = ["tools", "now", "lies", "panels", "view", "on"] as const;
		for (const parts of Object.values(MODES))
			for (const place of places)
				for (const room of rooms)
					expect(
						reached(room, { ...parts, [place]: [...parts[place], fresh] }).has("fresh"),
						`${place} in ${room}`,
					).toBe(true);
	});

	it("show no tool twice, but for what the ring has at the hand", () => {
		for (const parts of Object.values(MODES))
			for (const room of rooms) {
				const { tools, beside, near, shelf, view } = arrange(room, parts, RING);
				const seen = [
					...toolsIn([...tools.flat(), ...beside.flat(), ...near.flat(), ...shelf]),
					...view,
				].map(({ id }) => id);
				expect(seen, room).toEqual([...new Set(seen)]);
			}
	});

	it("are each as drawn", () => {
		const kinds = (boxes: readonly (readonly { kind: string }[])[]) =>
			boxes.map((box) => box.map(({ kind }) => kind).join(" "));
		const desk = arrange("desk", sculpt, RING);
		// All of drawing at one side: the hand that draws lies over the other.
		expect(kinds(desk.tools)).toEqual([
			"tools",
			"brushes",
			"tools",
			"colours",
			"sizes",
			"tools",
			"tools",
		]);
		expect([desk.beside, desk.near, desk.shelf]).toEqual([[], [], []]);
		// What is about the place stands by the view, and every way to a tool with the tools.
		const withPlace = { ...sketch, panels: of("pen datamodel") };
		const { tools: side, view } = arrange("desk", withPlace, RING, of("handMenu find"));
		expect(view.map(({ id }) => id)).toEqual(["square", "layers", "datamodel"]);
		expect(toolsIn(side.at(-2) ?? []).map(({ id }) => id)).toEqual([
			..."pen ring handMenu find".split(" "),
		]);
		expect(kinds(arrange("desk", editing, RING).beside)).toEqual(["tools"]);
		const scene = arrange("scene", sculpt, RING);
		expect([scene.tools, scene.beside, scene.near]).toEqual([[], [], []]);
		const table = arrange("table", sculpt, RING);
		expect(table.near.flat().flatMap((block) => toolsIn([block]).map(({ id }) => id))).toEqual([
			..."brush rub edit colour".split(" "),
		]);
		expect(kinds(table.tools)).toEqual(["sizes", "tools tools"]);
		// What is drawn on is one group, and says what it is.
		const on = arrange("desk", sketch, RING).tools.flat();
		expect(on.find((one) => one.kind === "tools" && one.title === "Draw On")).toMatchObject({
			tools: sketch.on,
		});
	});

	it("have the Stabiliser by the sizes, in sight in each", () => {
		for (const room of rooms) {
			const { tools, shelf } = arrange(room, sketch, RING);
			const by = [...tools.flat(), ...shelf].find(({ kind }) => kind === "sizes");
			expect(by, room).toMatchObject({ tool: sketch.steady });
		}
		expect(arrangeRails(sketch, RING).shelf).toContainEqual(
			expect.objectContaining({ kind: "sizes", tool: sketch.steady }),
		);
	});

	it("have the same ring in each, what the hand wants most in the first and every tool in all of it", () => {
		for (const parts of Object.values(MODES))
			for (const room of rooms) {
				const { ring } = arrange(room, parts, RING);
				const ids = ring.flat().map(({ id }) => id);
				expect(ring[0].length, room).toBeLessThanOrEqual(7);
				expect(ids).toEqual([...new Set(ids)]);
				expect(new Set(ids)).toEqual(new Set([...everyTool(parts).map(({ id }) => id), "size"]));
			}
		expect(arrange("desk", sketch, RING).ring[0].map(({ id }) => id)).toEqual(sketch.ring);
	});

	it("have rings of eight, each opening the next from its last part", () => {
		const all = of(Array.from({ length: 20 }, (_, i) => `t${i}`).join(" "));
		const rings = inRings(all);
		expect(rings.map((ring) => ring.length)).toEqual([7, 7, 6]);
		expect(rings.flat()).toEqual(all);
		expect(inRings(all.slice(0, 8)).map((ring) => ring.length)).toEqual([8]);
	});
});

describe("the rooms on a tablet", () => {
	const PLAZA = tool("handMenu");
	const touched = (room: Room, parts: ModeParts) => arrangeTouch(room, parts, RING, PLAZA);

	it("have the Plaza, the ring, Undo and Redo at the thumb, the same in every room and mode", () => {
		for (const parts of Object.values(MODES))
			for (const room of rooms)
				expect(toolsIn(touched(room, parts).thumb.at(-1) ?? []).map(({ id }) => id)).toEqual([
					..."handMenu ring undo redo".split(" "),
				]);
		const off = arrangeTouch("desk", sculpt, null, null);
		expect(toolsIn(off.thumb.at(-1) ?? []).map(({ id }) => id)).toEqual(["undo", "redo"]);
	});

	it("have every tool there is, and none in sight twice", () => {
		for (const parts of Object.values(MODES))
			for (const room of rooms) {
				const all = touched(room, parts);
				const there = new Set([...toolsOf(all), ...parts.card.map(({ id }) => id)]);
				for (const { id } of everyTool(parts)) expect(there, `${id} in ${room}`).toContain(id);
				const { tools, beside, near, shelf, view, thumb } = all;
				const seen = [
					...toolsIn([
						...tools.flat(),
						...beside.flat(),
						...near.flat(),
						...shelf,
						...thumb.flat(),
					]),
					...view,
				].map(({ id }) => id);
				expect(seen, room).toEqual([...new Set(seen)]);
			}
	});
});

describe("each room on a tablet", () => {
	const named = (blocks: readonly Parameters<typeof toolsIn>[0][number][]) =>
		toolsIn(blocks).map(({ id }) => id);
	const touched = (room: Room, parts: ModeParts) =>
		arrangeTouch(room, parts, RING, tool("handMenu"));

	it("has one column, with the sizes right over the four at the thumb, and no tool by the ball", () => {
		for (const parts of Object.values(MODES))
			for (const room of rooms) {
				const { thumb, beside, near } = touched(room, parts);
				expect([beside, near], room).toEqual([[], []]);
				expect(thumb).toHaveLength(2);
				expect(thumb[0].at(-1)).toMatchObject({ kind: "sizes", sizes: parts.sizes });
			}
	});

	it("has Square on alone by the ball with Focus and Fit All, and the rest behind the dots", () => {
		for (const parts of Object.values(MODES))
			for (const room of ["desk", "scene"] as const) {
				const { view, card } = touched(room, parts);
				expect(
					view.map(({ id }) => id),
					room,
				).toEqual(["square"]);
				const behind = card.map(({ id }) => id);
				if (parts.layers) expect(behind).toContain("layers");
				if (parts.view.some(({ id }) => id === "grid")) expect(behind[0]).toBe("grid");
			}
	});

	it("is as it is called: all down the side, a shelf of brushes, or a few things", () => {
		const desk = touched("desk", sculpt);
		expect(named(desk.tools.flat())).toEqual("draw edit rub loop rings brush lies pen".split(" "));
		expect(desk.shelf).toEqual([]);
		const scene = touched("scene", sculpt);
		expect(scene.tools).toEqual([]);
		expect(scene.shelf.map(({ kind }) => kind)).toEqual("tools colours brushes tools".split(" "));
		const table = touched("table", sketch);
		expect(named(table.tools.flat())).toEqual("pencil rub on.note layers colour".split(" "));
	});

	it("has what the tool in hand has of its own between the sticks, and Done over that", () => {
		for (const room of rooms) {
			const own = editing.now.map(({ id }) => id);
			expect(named(touched(room, editing).shelf)).toEqual(expect.arrayContaining(own));
			expect(touched(room, sculpt).done).toBe(sculpt.done);
			expect(touched(room, editing).done).toBeNull();
		}
		// So much of it that how the next line is drawn can wait.
		const edits = touched("scene", { ...sketch, now: editing.now }).shelf;
		expect(named(edits)).not.toContain("on.note");
		expect(named(touched("scene", sketch).shelf)).toContain("on.note");
	});
});

describe("which room", () => {
	const mouse = { phone: false, touch: false };
	it("is Desk at a computer, Table on a tablet, and the one that is chosen", () => {
		expect(roomFor("", mouse)).toBe("desk");
		expect(roomFor("", { ...mouse, touch: true })).toBe("table");
		for (const room of rooms) expect(roomFor(room, { ...mouse, touch: true })).toBe(room);
	});

	it("is Table on a phone, whatever is chosen", () => {
		for (const room of rooms) expect(roomFor(room, { phone: true, touch: true })).toBe("table");
	});

	it("goes on from where the tools were asked to stand before there were rooms", () => {
		expect(roomBefore("sides")).toBe("desk");
		expect(roomBefore("row")).toBe("scene");
		for (const none of ["auto", null, "x"]) expect(roomBefore(none)).toBe("");
	});
});

describe("which hand draws", () => {
	it("is not kept where the brushes are, and is still found there from before", () => {
		const own = (file: string) => readFileSync(`src/${file}`, "utf8");
		const [, brushes] =
			own("extensions/placeEditor/app/shapes/brushHand.ts").match(/const HAND = "([^"]+)"/) ?? [];
		const [, hand] = own("app/drawingHand.ts").match(/kept<Hand>\("([^"]+)"/) ?? [];
		expect(brushes).toBeTruthy();
		expect(hand).toBeTruthy();
		expect(hand).not.toBe(brushes);
		expect(handBefore("left")).toBe("left");
		for (const other of [null, "right", '{"id":"silk","liked":[]}'])
			expect(handBefore(other)).toBe("right");
	});
});

describe("the shelf", () => {
	const brushes = { most: 9, beside: 60, after: 190 };
	it("has as many brushes as there is room for beside all else", () => {
		expect(shelfFits(1894, 700, brushes)).toEqual({ lines: false, cards: 9 });
		expect(shelfFits(1260, 760, brushes)).toEqual({ lines: false, cards: 5 });
	});

	it("goes on two lines rather than show fewer than three", () => {
		expect(shelfFits(814, 760, brushes)).toEqual({ lines: true, cards: 5 });
		// So few there are, that is all of them.
		expect(shelfFits(1000, 760, { ...brushes, most: 2 })).toEqual({ lines: false, cards: 2 });
		expect(shelfFits(500, 700, null)).toEqual({ lines: true, cards: 0 });
	});

	it("gives what is over to the last colours, and never more than there are", () => {
		expect(dyesFit(150, 5)).toBe(3);
		expect(dyesFit(900, 5)).toBe(5);
		expect(dyesFit(-20, 5)).toBe(0);
	});

	it("has what is liked first, then what was used, and is never empty", () => {
		const one = (id: string) => ({ id }) as never;
		const [a, b, c, d] = ["a", "b", "c", "d"].map(one);
		const sets = [
			{ name: "One", brushes: [a, b] },
			{ name: "Two", brushes: [c, d] },
		];
		expect(brushCards({ liked: [], recent: [], sets, brush: c }, 3)).toEqual([c, d, a]);
		expect(brushCards({ liked: [d], recent: [b, d], sets, brush: a }, 9)).toEqual([d, b, a, c]);
	});
});
