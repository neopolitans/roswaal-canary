import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
// Vitest reads this file, so the config carries a `test` block -- which is
// Vitest's key, not Vite's, and needs Vitest's own `defineConfig` to typecheck.
import { defineConfig } from "vitest/config";

// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { demoSeedPlugin } from "./scripts/demo-seed.mjs";
// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { noticesPlugin } from "./scripts/notices-plugin.mjs";
// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { themeShellPlugin } from "./scripts/theme-shell.mjs";
import { CSS_TARGET, legacyColourMix, legacySelectors } from "./src/build/legacyCss.js";

const DAEMON = process.env.ROSWAAL_PORT ?? "4471";

/**
 * Which line of development this build is from: `stable` or `canary`.
 *
 * Deliberately separate from `__ROSWAAL_STATIC__`, which says what is *serving*
 * the bundle. A canary daemon build is still canary — the question the mark
 * answers is "is this the stable line", and running it yourself does not make it
 * one. See `src/app/previewMark.ts`.
 */
// Under Vitest, stable, whatever the job building it: the test env below sets
// ROSWAAL_CHANNEL for the code under test, but this constant is read before
// that, from the job's own. The canary site's tests ran every module as a
// canary build, and a canary-only default reached code a test had not set
// up for it (canary.405's first deploy). Vitest marks its process first.
const CHANNEL =
	!process.env.VITEST && process.env.ROSWAAL_CHANNEL === "canary" ? "canary" : "stable";

const legacyWarn = (m: string) => console.warn(`[legacy css] ${m}`);

export default defineConfig({
	// The daemon serves index.html for every path that is not /api, so the
	// pages are clean routes rather than files. See `src/app/pages.ts`.
	define: {
		__ROSWAAL_STATIC__: "false",
		__ROSWAAL_CHANNEL__: JSON.stringify(CHANNEL),
		__ROSWAAL_BACKUP__: "false",
	},
	// The seed plugin is here for Vitest, which reads this config: the seed
	// test imports the virtual module the playground is built from. The daemon
	// bundle never imports it, so mounting it here costs nothing.
	plugins: [
		react(),
		demoSeedPlugin(fileURLToPath(new URL("examples/demo", import.meta.url))),
		themeShellPlugin(),
		noticesPlugin(),
	],
	server: {
		port: 4470,
		/**
		 * Build output is not source. `dist-pages/` is assembled by deleting and
		 * rewriting a tree inside the project root, and the dev server's watcher
		 * followed it in and died on a half-written file with EBUSY. Vite ignores
		 * a config's own `outDir` for exactly this reason; this directory is no
		 * config's outDir, so it has to be named.
		 */
		watch: {
			ignored: [
				"**/node_modules/**",
				"**/.git/**",
				"**/dist/**",
				"**/dist-site/**",
				"**/dist-docs/**",
				"**/dist-cli/**",
				"**/dist-pages/**",
			],
		},
		proxy: {
			"/api": {
				target: `http://127.0.0.1:${DAEMON}`,
				changeOrigin: true,
			},
		},
	},
	// Fallbacks for browsers without color-mix(): Chromebooks past their updates.
	css: {
		postcss: {
			plugins: [legacyColourMix({ warn: legacyWarn }), legacySelectors({ warn: legacyWarn })],
		},
	},
	build: {
		outDir: "dist",
		// Every browser the editor supports preloads modules itself, and the
		// polyfill is Vite's code in the bundle, with Vite's licence to carry.
		modulePreload: { polyfill: false },
		// Chrome 103 is the floor: see src/build/legacyCss.ts.
		cssTarget: CSS_TARGET,
	},
	/**
	 * Tests run on the stable line, whatever line the machine is building.
	 *
	 * The site workflow sets `ROSWAAL_CHANNEL` for the whole job, including
	 * `npm test`. Anything that reads it as a default therefore answered
	 * differently on the canary than on a developer's machine, and two tests
	 * that had passed everywhere failed on the first canary run — the front
	 * page's title and the mark on its door.
	 *
	 * The tests themselves now state which build they mean. This is the second
	 * lock: nothing under test can read the ambient channel by accident, so a
	 * test written next year cannot reintroduce the same failure.
	 */
	test: {
		env: { ROSWAAL_CHANNEL: "stable", ROSWAAL_BACKUP: "" },
		/**
		 * Fewer workers than Vitest's one a core less one. The run lasts as long
		 * as webgpushaders.test.ts, which starts first and draws on Dawn for about
		 * 80 seconds alone; every other file is done in the first 20 to 30 either
		 * way. With 31 workers on 32 threads they crowded each other, so a route
		 * test of 200 ms alone took 3 to 6 seconds and now and then went past its
		 * 5; with 13 the route tests take under a second, and the run as long
		 * (Dec 2026).
		 */
		maxWorkers: "40%",
	},
});
