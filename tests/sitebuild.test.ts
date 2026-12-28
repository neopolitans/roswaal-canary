/**
 * The website as it is built: of Share View it has a sheet that says what it
 * needs, and nothing that opens, asks or carries anything.
 */

import { fileURLToPath } from "node:url";
import { build } from "vite";
import { beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

interface Chunk {
	code?: string;
	modules?: Record<string, { code: string | null }>;
}

describe("the website's build", () => {
	let chunks: Chunk[] = [];
	beforeAll(async () => {
		const made = await build({
			root,
			configFile: `${root}vite.web.config.ts`,
			logLevel: "silent",
			build: { write: false },
		});
		chunks = [made].flat().flatMap((one) => ("output" in one ? (one.output as Chunk[]) : []));
	}, 120_000);

	const ours = () =>
		new Set(
			chunks
				// Those with code of theirs in it: one that is only named, and left out, is not there.
				.flatMap(({ modules = {} }) =>
					Object.keys(modules).filter((id) => modules[id].code?.trim()),
				)
				.map((id) => id.replaceAll("\\", "/").split("?")[0]),
		);

	it("has of Share View the sheet, and no other file", () => {
		const share = [...ours()].filter((id) => /\/src\/(?:app|server)\/share\//.test(id));
		expect(share.map((id) => id.split("/src/")[1]).sort()).toEqual([
			"app/share/ShareAbout.tsx",
			"app/share/elsewhere.ts",
			// Whether it is switched on, which nobody here can: a yes or no that stays no.
			"app/share/on.ts",
		]);
		expect([...ours()].filter((id) => /shareWire|\/src\/server\/app\.ts/.test(id))).toEqual([]);
	});

	it("asks nothing of a door or a daemon's Share View, and has no certificate", () => {
		const code = chunks.map((one) => one.code ?? "").join("\n");
		expect(code.length).toBeGreaterThan(1_000_000);
		for (const word of [
			...["/api/share", "/share/join", "/share/hear", "/share/say", "X-Roswaal-Device"],
			...[
				"roswaal-window:",
				"popup,noopener,width=940",
				"roswaal-at-home.crt",
				"BEGIN CERTIFICATE",
				"roswaal.share.key",
			],
		])
			expect(code.includes(word), word).toBe(false);
		// The sheet's own words are there, so the build that was looked at is the right one.
		expect(code).toContain("Nothing is switched on here.");
	});
});
