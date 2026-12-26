/**
 * An instance's number and the version it was read in, kept together
 * (placeRead.ts). Read apart -- the number before a dialog, a menu or a
 * drag, the version after -- a tree change answered in between sent the old
 * number with the new version, and the change was made to another instance
 * (the review of 18 Dec 2026).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PlaceRefusal, queueChange } from "../src/app/placeQueue.js";
import { carried, queueTreeChange, Reading, readOnceSettled } from "../src/app/placeRead.js";

let seq = 0;
const project = () => `read-test-${++seq}`;

/**
 * A place as the host keeps it: its instances in order of name, numbered by
 * that order, one version at a time and a change against any other refused.
 */
function host(names: string[]) {
	let list = [...names].sort();
	let n = 0;
	let stamp = "v";
	const write = (against: string, make: (list: string[]) => string[]) => {
		if (against !== stamp) throw new Error("The place file has changed. Reload it.");
		list = make([...list]).sort();
		stamp = `v.${++n}`;
		return stamp;
	};
	return {
		stamp: () => stamp,
		names: () => list,
		add: (against: string, name: string) => write(against, (l) => [...l, name]),
		remove: (against: string, index: number) =>
			write(against, (l) => l.filter((_, i) => i !== index)),
		/** Renames, and answers as the host does: the version, and the instance's new number. */
		rename(against: string, index: number, name: string) {
			const now = write(against, (l) => l.map((was, i) => (i === index ? name : was)));
			return { stamp: now, instance: { index: list.indexOf(name) } };
		},
		tag: (against: string, index: number, tag: string) =>
			write(against, (l) => l.map((was, i) => (i === index ? `${was}#${tag}` : was))),
	};
}

const refusal = (change: Promise<unknown>) =>
	change.then(
		() => null,
		(err: unknown) => (err instanceof PlaceRefusal ? err.reason : `thrown ${String(err)}`),
	);

describe("a row held across a menu, a picker or a drag", () => {
	it("is as it was in the version it was read in", () => {
		const read = { stamp: "v", index: 3 };
		expect(carried(read, "v", null)).toBe(read);
		expect(carried(null, "v.1", (i) => i)).toBeNull();
	});

	it("is renumbered into a version the tree follows, with that version", () => {
		const menu = { stamp: "v", index: 3, at: "here" };
		expect(carried(menu, "v.1", (i) => i + 1)).toEqual({ stamp: "v.1", index: 4, at: "here" });
	});

	it("is let go in a version the tree does not follow, or where its instance is gone", () => {
		expect(carried({ stamp: "v", index: 3 }, "v.1", null)).toBeNull();
		expect(carried({ stamp: "v", index: 3 }, "v.1", () => undefined)).toBeNull();
	});
});

describe("a change to the tree, begun before another was answered", () => {
	it("is refused, not made to the instance its number now names", async () => {
		const key = project();
		const place = host(["Crate", "Door", "Lamp"]);
		// Delete is asked of Door, row 1 of v, and its dialog is up. A change
		// made before it is answered meanwhile: Barrel is added, and sorts above.
		const read = { stamp: place.stamp(), index: place.names().indexOf("Door") };
		await queueTreeChange(key, place.stamp(), async (against) => ({
			stamp: place.add(against, "Barrel"),
			step: null,
		}));
		expect(place.names()[read.index]).toBe("Crate");
		// Confirmed. Sent against the version on screen, it would delete Crate.
		const deleted = queueTreeChange(key, read.stamp, async (against) => ({
			stamp: place.remove(against, read.index),
			step: null,
		}));
		expect(await refusal(deleted)).toBe("refused");
		expect(place.names()).toEqual(["Barrel", "Crate", "Door", "Lamp"]);
	});

	it("lets nothing that names an instance by number be sent behind it", async () => {
		const key = project();
		const place = host(["Crate", "Door"]);
		const added = queueTreeChange(key, "v", async (against) => ({
			stamp: place.add(against, "Barrel"),
			step: null,
		}));
		const behind = queueChange(key, {
			at: "v",
			send: async (against) => ({ stamp: place.tag(against, 0, "red"), step: null }),
		});
		expect(await refusal(behind)).toBe("changing");
		expect(await added).toBe("v.1");
		expect(place.names()).toEqual(["Barrel", "Crate", "Door"]);
	});
});

describe("the instance Properties shows, as its changes name it", () => {
	it("is the target's number and version", () => {
		const target = { stamp: "v", index: 2 };
		expect(new Reading(target).read(target)).toMatchObject(target);
	});

	it("is its own answer's after a Name set, before the panel is drawn again", async () => {
		const key = project();
		const place = host(["Crate", "Door", "Lamp"]);
		const target = { stamp: "v", index: 0 };
		const here = new Reading(target);
		// Crate is named Zed, and sorts last.
		const first = here.read(target);
		await queueChange(key, {
			at: first.stamp,
			renumbers: true,
			send: async (against) => {
				const answer = place.rename(against, first.index, "Zed");
				here.wrote(first, answer);
				return { stamp: answer.stamp, step: null };
			},
		});
		// A tag added from the panel as it was drawn before the answer.
		const next = here.read(target);
		expect(next).toMatchObject({ stamp: "v.1", index: 2 });
		await queueChange(key, {
			at: next.stamp,
			send: async (against) => ({ stamp: place.tag(against, next.index, "red"), step: null }),
		});
		expect(place.names()).toEqual(["Door", "Lamp", "Zed#red"]);
		// Drawn again with what the answer said: nothing changes.
		here.show({ stamp: "v.1", index: 2 });
		expect(here.read({ stamp: "v.1", index: 2 })).toEqual(next);
	});

	it("is read before a dialog, and refused after it where the tree changed meanwhile", async () => {
		const key = project();
		const place = host(["Crate", "Door", "Lamp"]);
		const target = { stamp: "v", index: 1 };
		const here = new Reading(target);
		const from = here.read(target);
		// The dialog is up; Barrel is added elsewhere and the panel follows Door to row 2.
		place.add("v", "Barrel");
		here.show({ stamp: "v.1", index: 2 });
		const tagged = queueChange(key, {
			at: from.stamp,
			send: async (against) => ({ stamp: place.tag(against, from.index, "red"), step: null }),
		});
		expect(await refusal(tagged)).toBe("refused");
		expect(place.names()).toEqual(["Barrel", "Crate", "Door", "Lamp"]);
	});

	it("follows the panel to another instance, and to a version written elsewhere", () => {
		const here = new Reading({ stamp: "v", index: 1 });
		here.show({ stamp: "v", index: 5 });
		expect(here.read({ stamp: "v", index: 5 })).toMatchObject({ stamp: "v", index: 5 });
		here.show({ stamp: "v.1", index: 5 });
		expect(here.read({ stamp: "v.1", index: 5 })).toMatchObject({ stamp: "v.1", index: 5 });
	});

	it("reads a field drawn for another instance as that instance, never the one shown now", () => {
		const here = new Reading({ stamp: "v", index: 1 });
		const old = here.read({ stamp: "v", index: 1 });
		here.show({ stamp: "v", index: 5 });
		// A field of the instance shown before, set as it loses the keys.
		expect(here.read({ stamp: "v", index: 1 })).toMatchObject({ stamp: "v", index: 1 });
		// And an answer to a change begun on the one before is no news of this one.
		here.wrote(old, { stamp: "v.1", instance: { index: 1 } });
		expect(here.read({ stamp: "v", index: 5 })).toMatchObject({ stamp: "v", index: 5 });
		// One not shown yet: its own number and version.
		expect(here.read({ stamp: "v", index: 7 })).toMatchObject({ stamp: "v", index: 7 });
	});

	it("takes each answer of changes sent one behind another", () => {
		const target = { stamp: "v", index: 1 };
		const here = new Reading(target);
		const a = here.read(target);
		const b = here.read(target);
		here.wrote(a, { stamp: "v.1", instance: { index: 1 } });
		here.wrote(b, { stamp: "v.2", instance: { index: 1 } });
		expect(here.read(target)).toMatchObject({ stamp: "v.2", index: 1 });
	});
});

describe("a reading of the place put off while changes were on their way", () => {
	/** A change held until `release`, refused if `refuse`. */
	function held(key: string, refuse = false) {
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const change = queueChange(key, {
			at: "v",
			send: async () => {
				await gate;
				if (refuse) throw new Error("Not as it was.");
				return { stamp: "v.1", step: null };
			},
		});
		return { release, change: refusal(change) };
	}

	it("is made once they are answered, and only once", async () => {
		const key = project();
		let reads = 0;
		const again = readOnceSettled(
			() => key,
			() => reads++,
		);
		const first = held(key);
		const second = held(key);
		again.missed();
		first.release();
		await first.change;
		// One still waits: the place between the two is not read.
		expect(reads).toBe(0);
		second.release();
		await second.change;
		expect(reads).toBe(1);
		// Nothing was put off since: a change answered is shown by its own answer.
		const third = held(key);
		third.release();
		await third.change;
		expect(reads).toBe(1);
		again.stop();
	});

	it("is made after a refusal, put off or not, and not for another project's", async () => {
		const key = project();
		let reads = 0;
		const again = readOnceSettled(
			() => key,
			() => reads++,
		);
		const other = held(project(), true);
		other.release();
		expect(await other.change).toBe("refused");
		expect(reads).toBe(0);
		const refused = held(key, true);
		refused.release();
		expect(await refused.change).toBe("refused");
		expect(reads).toBe(1);
		again.stop();
		const after = held(key, true);
		after.release();
		await after.change;
		expect(reads).toBe(1);
	});
});

describe("Explorer and Properties", () => {
	// As LF, whatever the checkout: a Windows working copy has CRLF.
	const text = readFileSync(
		new URL("../src/app/PlaceBrowser.tsx", import.meta.url),
		"utf8",
	).replace(/\r\n/g, "\n");

	it("send no change against a version read apart from its instance's number", () => {
		// The version on screen as a change runs, and the panel's last version alone.
		expect(text).not.toMatch(/\bat: (now|placeRef\.current)\??\.stamp/);
		expect(text).not.toContain("stamp.current");
		// A write names its instance by the number read with its version.
		expect(text).not.toMatch(/api\.place(Property|Attribute|Tag)\([^)]*target\.index/);
		// Properties' values, a name typed over in a row of the tree, a value set on several
		// picked, whose numbers are of the version Properties was given with them, and a
		// shape forgotten, by the row and the version it was asked for in.
		expect(text.split("queueChange(").length - 1).toBe(4);
		expect(text).toContain("api.placeAttribute(against, index, FORGET)");
		expect(text).toContain("forgetShape(items[0], held)");
		expect(text).toContain("at: from.stamp,");
		expect(text).toContain("at: target.stamp,");
		expect(text).toContain("at: read.stamp,");
		expect(text).toContain('api.placeProperty(against, read.index, "Name", name)');
		// One change to the tree, several sent as one (a deletion of many), copies, a tiling, shapes and a group: each at its read version.
		expect(text.split("queueTreeChange(").length - 1).toBe(6);
		expect(text.split("queueTreeChange(historyKey(), read.stamp,").length - 1).toBe(6);
	});

	it("make up for each reading put off while a change was on its way", () => {
		const load = text.slice(
			text.indexOf("const load = useCallback("),
			text.indexOf("}, [show, model, historyKey]);"),
		);
		// Both ways out of a reading that is not shown.
		expect(load.split("return;").length - 1).toBe(3);
		expect(load.split("skipped.current?.();\n\t\t\t\treturn;").length - 1).toBe(1);
		expect(load.split("skipped.current?.();\n\t\t\treturn;").length - 1).toBe(1);
		expect(text).toContain("readOnceSettled(historyKey, () => void load())");
	});

	it("hold a menu's row, the class picker's and a drag's with the version each was read in", () => {
		expect(text).toContain("menu.stamp === place.stamp");
		expect(text).toContain("adding.stamp === place.stamp");
		expect(text).toContain("renaming.stamp === place.stamp");
		expect(text.split("held.stamp !== place.stamp").length - 1).toBe(1);
		expect(text.split("from.stamp !== place.stamp").length - 1).toBe(1);
		for (const held of ["setMenu((was) =>", "setAdding((was) =>", "dragging.current = "])
			expect(text).toContain(`${held}${held.endsWith("= ") ? "" : " "}carried(`);
	});
});
