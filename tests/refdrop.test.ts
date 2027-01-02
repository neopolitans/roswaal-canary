import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
	new URL("../src/app/PlaceBrowser.tsx", import.meta.url),
	"utf8",
).replace(/\r\n/g, "\n");

describe("a DataModel row dragged onto a reference in Properties", () => {
	it("carries its index from every row, before the move check that only editing allows", () => {
		const start = source.indexOf("dragOut(e, { path: pathTo(nodes!, i), className: cls });");
		const ref = source.indexOf("e.dataTransfer.setData(PLACE_REF, String(i));", start);
		const editable = source.indexOf(
			"if (!editable || targetProblem(cls, parent === -1)) return;",
			start,
		);
		expect(start).toBeGreaterThan(-1);
		expect(ref).toBeGreaterThan(start);
		expect(editable).toBeGreaterThan(ref);
	});

	it("is taken only when the reference accepts it, and asks before it is written", () => {
		const field = source.slice(source.indexOf('if (edit.kind === "ref") {'));
		const drop = field.slice(
			field.indexOf("onDrop={async (e) => {"),
			field.indexOf("place-ref-edit") + 4000,
		);
		expect(drop).toContain("e.dataTransfer.getData(PLACE_REF)");
		expect(drop).toContain("refAccepts(outline, edit, owner)(index)");
		expect(drop).toContain("cannot take a");
		expect(drop.indexOf("refAccepts(")).toBeLessThan(drop.indexOf("await begin()"));
		expect(drop).toContain("void commit(index)");
	});

	it("shows where it would land, within the drag's own effect", () => {
		const field = source.slice(source.indexOf('if (edit.kind === "ref") {'));
		expect(field).toContain('e.dataTransfer.dropEffect = "copy"');
		expect(field).toContain("place-ref-over");
	});
});

describe("a reference on a touch screen", () => {
	const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");

	it("has a line of its own, as its name has three buttons beside it", () => {
		expect(source).toMatch(/FIELDS_ACROSS: ReadonlySet<string> = new Set\(\[[^\]]*"ref"/);
		expect(css).toMatch(/\.place-prop-fields \.place-ref-edit \{\s*display: flex;\s*width: 100%;/);
	});

	it("has its name on one line, cut and not broken", () => {
		expect(source).toContain('<span className="place-ref-name">{edit.value as string}</span>');
		expect(css).toMatch(/\.place-ref-edit > \.place-edit \{[^}]*white-space: nowrap;/);
		expect(css).toMatch(/\.place-ref-name \{[^}]*text-overflow: ellipsis;/);
	});

	it("is chosen from a list that says each one's own name first, and where it is under that", () => {
		const list = source.slice(source.indexOf("leadOf={(value) => {"));
		expect(list.slice(0, 400)).toContain("path.length - name.length");
	});
});
