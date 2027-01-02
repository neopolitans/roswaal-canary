/** DataModel hears of a sketch from the book and from the session that draws in it. */

import { describe, expect, it } from "vitest";

import { hearsAll } from "../src/extensions/placeEditor/app/sketches/SketchProperties.jsx";

const teller = () => {
	const all = new Set<() => void>();
	const tell = () => {
		for (const heard of all) heard();
	};
	const subscribe = (heard: () => void) => {
		all.add(heard);
		return () => void all.delete(heard);
	};
	return { all, tell, subscribe };
};

describe("what DataModel hears of a sketch", () => {
	it("is what the book tells and what the session does, until it is over", () => {
		const [book, session] = [teller(), teller()];
		let heard = 0;
		const over = hearsAll(book, session)(() => heard++);
		book.tell();
		session.tell();
		expect(heard).toBe(2);
		over();
		expect([book.all.size, session.all.size]).toEqual([0, 0]);
	});

	it("is the book alone where nobody sketches, and nothing where there is none", () => {
		const book = teller();
		let heard = 0;
		const ends = [hearsAll(book, null)(() => heard++), hearsAll(null, null)(() => heard++)];
		book.tell();
		expect(heard).toBe(1);
		for (const end of ends) end();
		expect(book.all.size).toBe(0);
	});
});
