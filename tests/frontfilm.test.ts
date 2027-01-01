/**
 * The front page's film as the site's build fetches it (`scripts/fetch-front-film.mjs`): only the file that is named is taken,
 * and a build that cannot fetch it goes on without.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { checkFilm, fetchFilm, filmAddress } from "../scripts/fetch-front-film.mjs";
// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { filmSets } from "../scripts/lib/frontPage.mjs";

const named = JSON.parse(readFileSync("scripts/lib/frontPage/film.json", "utf8"));
const folders: string[] = [];
function folder(): string {
	const made = mkdtempSync(join(tmpdir(), "front-film-"));
	folders.push(made);
	return made;
}
afterEach(() => {
	vi.restoreAllMocks();
	for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
});

/** A tar of one file, as the format has it: a 512-byte head, the content, and two empty blocks. */
function tarOf(name: string, content: string): Buffer {
	const head = Buffer.alloc(512);
	head.write(name, 0);
	head.write("0000644\0", 100);
	head.write("0000000\0", 108);
	head.write("0000000\0", 116);
	head.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124);
	head.write("00000000000\0", 136);
	head.write("        ", 148);
	head.write("0", 156);
	head.write("ustar\x0000", 257);
	const sum = head.reduce((a, b) => a + b, 0);
	head.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
	const body = Buffer.alloc(Math.ceil(content.length / 512) * 512);
	body.write(content);
	return Buffer.concat([head, body, Buffer.alloc(1024)]);
}
const filmOf = (bytes: Buffer) => ({
	...named,
	bytes: bytes.length,
	sha256: createHash("sha256").update(bytes).digest("hex"),
});

describe("the front page's film", () => {
	it("is one of Roswaal's own releases, named with its SHA-256", () => {
		expect(filmAddress(named)).toMatch(
			/^https:\/\/github\.com\/neopolitans\/(roswaal-canary|Roswaal)\/releases\/download\/front-film-\d+\/roswaal-front-film-\d+\.tar$/,
		);
		expect(named.sha256).toMatch(/^[0-9a-f]{64}$/);
		expect(named.bytes).toBeGreaterThan(0);
	});

	it("is laid where the build looks for it", async () => {
		const bytes = tarOf("film/mid/loop-0.mp4", "a clip");
		const into = folder();
		expect(await fetchFilm(filmOf(bytes), into, async () => bytes)).toBe(true);
		expect(readFileSync(join(into, "film", "mid", "loop-0.mp4"), "utf8")).toBe("a clip");
		expect(filmSets(into)).toContain("full");
	});

	it("stops the build when it is another file, and lays nothing", async () => {
		const bytes = tarOf("film/mid/loop-0.mp4", "a clip");
		const other = tarOf("film/mid/loop-0.mp4", "a clap");
		const into = folder();
		await expect(fetchFilm(filmOf(bytes), into, async () => other)).rejects.toThrow(
			"is not the file",
		);
		expect(existsSync(join(into, "film"))).toBe(false);
		expect(() => checkFilm(filmOf(bytes), other)).toThrow();
	});

	it("is left out with a warning when it cannot be fetched", async () => {
		const said = vi.spyOn(console, "log").mockImplementation(() => undefined);
		const into = folder();
		const lost = async () => {
			throw new Error("404 Not Found");
		};
		expect(await fetchFilm(named, into, lost)).toBe(false);
		expect(said.mock.calls[0][0]).toContain("::warning::");
		expect(filmSets(into)).toEqual([]);
	});

	it("is fetched by the site's workflow, which builds from where it was laid", () => {
		const text = readFileSync(".github/workflows/pages.yml", "utf8");
		const fetched = text.indexOf('fetch-front-film.mjs "$RUNNER_TEMP/front-film"');
		expect(fetched).toBeGreaterThan(0);
		expect(text.indexOf("ROSWAAL_FRONT_FILM: ${{ runner.temp }}/front-film")).toBeGreaterThan(
			fetched,
		);
	});
});
