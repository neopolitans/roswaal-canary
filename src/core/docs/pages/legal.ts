/**
 * The `privacy` and `terms` pages of the documentation. `buildSite` places
 * them, under Legal.
 *
 * Written from what the code does, so each line can be checked against it:
 * the daemon listens on 127.0.0.1 (`src/server/app.ts`), reaches out only to
 * install a Wally package or fetch a repository from GitHub
 * (`src/server/wally.ts`, `src/server/download.ts`), and the website keeps a
 * project in the browser's own storage. Sign in with Roblox is described as
 * Roblox's Creator Third Party App Policy requires it to work: one app,
 * registered, asking for the least it needs, its data kept on the user's
 * machine, never sold or used to train AI, and deleted when access ends.
 */

import { EXAMPLES_CREDITED } from "../attributions.js";
import { FEEDBACK_REPOSITORY } from "../links.js";
import type { DocPage } from "../site.js";

/** When these pages took effect: said at the top of each. */
const EFFECTIVE = "7 November 2026";

/**
 * When each page last changed, said at the top of it. Moved with every change
 * to the page's text, as its Changes section promises; the editor's notice
 * (`LegalNotice.tsx`) is shown again when either moves.
 */
export const LEGAL_EDITED = {
	terms: "29 December 2026",
	privacy: "28 December 2026",
} as const;

function datesOf(edited: string) {
	return [
		{
			t: "facts" as const,
			rows: [
				["Date Effective", EFFECTIVE],
				["Last Edited", edited],
			] as [string, string][],
		},
	];
}

/** Roblox's documents, linked wherever either page mentions one. */
const ROBLOX = {
	terms: "https://en.help.roblox.com/hc/en-us/articles/115004647846-Roblox-Terms-of-Use",
	appTerms:
		"https://en.help.roblox.com/hc/en-us/articles/15887203369620-Creator-Third-Party-App-Terms",
	appPolicy:
		"https://en.help.roblox.com/hc/en-gb/articles/37924211313044-Creator-Third-Party-App-Policy",
	privacy:
		"https://en.help.roblox.com/hc/en-us/articles/115004630823-Roblox-Privacy-and-Cookie-Policy",
	openCloud: "https://create.roblox.com/docs/cloud",
};

/**
 * Every service Roswaal relies on, what for, and its own terms and privacy
 * policy. Wally's registry publishes neither; it says so rather than leave a
 * gap that reads as an oversight.
 */
const SERVICES = [
	"**GitHub** hosts the website through GitHub Pages, Roswaal's source and its releases, which Rokit installs from; the daemon fetches a repository from GitHub when you ask. [GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service) · [GitHub General Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).",
	"**Cloudflare** registers the roswaal.app domain, answers its DNS, and passes the website's traffic on to GitHub Pages, adding its security headers; like GitHub, it receives the IP address and request of each visit it passes on. [Cloudflare Website and Online Services Terms of Use](https://www.cloudflare.com/website-terms/) · [Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/).",
	"**The Wally registry**, at api.wally.run, is where the daemon installs a package from when you ask. It publishes no terms or privacy policy of its own; its software is [UpliftGames/wally](https://github.com/UpliftGames/wally), under the Mozilla Public License 2.0, and each package carries its own licence, which governs what you may do with it.",
	`**Roblox** is where Sign in with Roblox and asset downloads go, through its [Open Cloud API](${ROBLOX.openCloud}). [Roblox Terms of Use](${ROBLOX.terms}) · [Creator Third Party App Terms](${ROBLOX.appTerms}) · [Creator Third Party App Policy](${ROBLOX.appPolicy}) · [Roblox Privacy and Cookie Policy](${ROBLOX.privacy}).`,
];
/**
 * The defined terms, said once so each means one thing everywhere it appears:
 * all of them at the top of the Terms of Service, as Roblox's own Terms of
 * Use has them, and the ones it uses on the Attributions page.
 */
export const DEFINED = {
	Roswaal:
		"**Roswaal** means the visual scripting editor, its command line and Daemon, the Website, and its documentation.",
	Daemon:
		"**Daemon** means the background process that `roswaal serve` runs on your computer, which the editor talks to.",
	Website:
		"**Website** means [roswaal.app](https://roswaal.app), its preview at canary.roswaal.app, and its backup at neopolitans.github.io/Roswaal.",
	You: "**You** means anyone who uses Roswaal.",
	"Your Work":
		"**Your Work** means the graphs, scripts, places and other files you make with Roswaal.",
	Roblox: "**Roblox** means Roblox Corporation, and the platform and services it runs.",
	"Luau Team":
		"**Luau Team** means an internal team of Roblox Corporation dedicated to the research, development and maintenance of the Luau language.",
	"Sign in with Roblox":
		"**Sign in with Roblox** means Roswaal's optional sign-in through Roblox, used to download the assets your places use.",
	"Downloaded Assets":
		"**Downloaded Assets** means the meshes, images and other assets Roswaal downloads for you through Sign in with Roblox.",
	Services:
		"**Services** means the third-party services Roswaal relies on, listed under Services Roswaal uses.",
} as const;

const DEFINITIONS = Object.values(DEFINED);

const CONTACT = `Questions about this page go to [Roswaal's issues](${FEEDBACK_REPOSITORY}/issues/new).`;

export function privacyPage(): DocPage {
	return {
		slug: "privacy",
		narrow: true,
		title: "Privacy Policy",
		summary: "What Roswaal keeps, where, and what it never collects.",
		blocks: [
			...datesOf(LEGAL_EDITED.privacy),
			{
				t: "p",
				text:
					"Roswaal is free, open-source software. It has no servers of its own and no accounts, " +
					"and it collects nothing about you: no analytics, no advertising, no tracking, and no " +
					"cookies. What it keeps stays on your device.",
			},

			{ t: "h", level: 2, text: "Definitions" },
			{ t: "p", text: "In this policy, as in the [Terms of Service](terms):" },
			{
				t: "ul",
				items: [
					DEFINED.Roswaal,
					DEFINED.Daemon,
					DEFINED.Website,
					DEFINED.You,
					DEFINED.Roblox,
					DEFINED["Sign in with Roblox"],
					DEFINED["Downloaded Assets"],
					DEFINED.Services,
				],
			},

			{ t: "h", level: 2, text: "The website" },
			{
				t: "p",
				text:
					"[roswaal.app](https://roswaal.app), its preview at [canary.roswaal.app](https://canary.roswaal.app) " +
					"and its backup at [neopolitans.github.io/Roswaal](https://neopolitans.github.io/Roswaal/) " +
					"are static files served by GitHub Pages. Cloudflare answers the roswaal.app domain's DNS and passes " +
					"its traffic on to GitHub Pages, adding security headers. GitHub, and Cloudflare for roswaal.app and " +
					"canary.roswaal.app, receive the usual details of each request, such as your IP address and browser, " +
					"under their own privacy statements, listed below. Roswaal has no server of its own and " +
					"collects nothing. As Cloudflare's customer for roswaal.app, Roswaal's author can see " +
					"Cloudflare's overall figures for the site's traffic, such as how many requests came and " +
					"from which countries, and never uses them to identify anyone.",
			},
			{ t: "h", level: 3, text: "Your files, in each browser" },
			{
				t: "ul",
				items: [
					"**Chrome and Edge on a computer** can open a folder on your disk through the browser's File System Access API. You choose the folder in the browser's own dialog and grant access. Roswaal reads and writes only inside it, and the browser may ask again in a later session. The site never learns the folder's path: it keeps the browser's handle to it in its IndexedDB storage, so the folder can be reopened.",
					"**Other browsers**, including Safari, Firefox, other browsers built on Chromium, and every browser on iPad and iPhone, cannot open a folder. A project you make there is kept in the browser's private storage for this site, its origin private file system, which is separate from your other files. Projects come in as a zip you import, and leave as a zip you download.",
					"**Your preferences and recent projects** are kept in the browser's local storage, under names that begin with `roswaal`.",
				],
			},
			{
				t: "p",
				text:
					"None of it leaves your device. Clearing this site's data in your browser removes it; " +
					"a folder you opened stays on your disk as it is.",
			},

			{ t: "h", level: 2, text: "The command line and its daemon" },
			{
				t: "p",
				text:
					"The `roswaal` command and its daemon, the background process the editor talks to, " +
					"run on your computer.",
			},
			{
				t: "ul",
				items: [
					"**Only your computer, and only your account, can use it.** The daemon listens on 127.0.0.1, so nothing else on your network can connect to it, and it answers only requests that carry its key. Share View, below, is separate from it.",
					"**Share View is only ever your choice.** It is off, and Roswaal never turns it on, opens it or lets a device in by itself. Each of the three is something you do: switch it on in Settings, open it, and let each device in. No project, no update and no imported file can do it for you. When you close it, it is closed, and it stays closed until you open it again.",
					"**What Share View opens and keeps.** While it is open, a second server answers on your computer's address in your home network, to devices you let in one by one. They are sent the open place, its sketch, what is picked, and the downloaded assets the place uses. Nothing is sent to the internet or to Roswaal's author. A certificate and its key are kept in `.roswaal/share` in your home folder, readable only by your account, until you forget them in Settings.",
					"**Only your project, and its key.** It reads and writes the project folder you choose, and any file you name to the command, such as a place you export. Each time it starts it writes a new key to `.roswaal` in your home folder, readable only by your account. The editor you open from it keeps that key in the tab's session storage, which the browser clears when the tab is closed. If you sign in with Roblox, the sign-in is kept beside the key, as below. For the memory bar, it reads how much memory your computer has and how much is in use; that stays on your computer. Nothing else of yours is touched.",
					"**Online only when you ask.** It installs a package from the [Wally](https://wally.run) registry, or fetches a repository from GitHub, when you tell it to. If you sign in with Roblox, it also reaches Roblox's APIs, as below. It makes no other requests.",
					"**Those services' own policies** cover those requests; they are listed below.",
				],
			},
			{ t: "h", level: 3, text: "Your files, on each system" },
			{
				t: "p",
				text:
					"On every system, the daemon writes graphs, node maps, the place and `roswaal.json` " +
					"through a temporary file beside each, which is then renamed into place, so a crash " +
					"never leaves half of one; other files it writes directly. Before it changes the place, " +
					"it can keep a copy in `.roswaal/backups`. It follows no link that leads out of the " +
					"project, and it starts every program by its full path, never one from the project " +
					"folder. If [StyLua](https://github.com/JohnnyMorganz/StyLua) " +
					"is installed, the daemon runs it to format the Luau it writes. Beyond that, it opens " +
					"your system's own programs only when you ask:",
			},
			{
				t: "ul",
				items: [
					"**Windows**, through the release build or npm. Choosing a folder opens the Windows folder dialog, through Windows PowerShell. Show in file manager opens File Explorer. Edit in the code editor finds Visual Studio Code, its Insiders build, VSCodium or Cursor on your PATH or in its usual install folder.",
					"**macOS**, through the release build or npm. Choosing a folder opens the macOS folder dialog, through AppleScript. Show in file manager opens Finder. Edit in the code editor opens Visual Studio Code, VSCodium or Cursor from Applications.",
					"**Linux**, through npm. Choosing a folder opens zenity or kdialog if one is installed; otherwise you type the path. Show in file manager uses xdg-open. Edit in the code editor finds Visual Studio Code, its Insiders build, VSCodium or Cursor on your PATH.",
				],
			},
			{
				t: "p",
				text: "Those programs show you what you chose. The daemon reads nothing back from them but the folder you picked.",
			},

			{ t: "h", level: 2, text: "Sign in with Roblox" },
			{
				t: "p",
				text:
					"Roswaal has an optional Sign in with Roblox, so a place's meshes, images and " +
					"sky can be drawn. It works as follows.",
			},
			{
				t: "p",
				text:
					"You do not need it to make, compile or export projects. Without it, Roswaal cannot " +
					"draw the meshes and images a place uses from the Roblox Creator Marketplace, so you " +
					"view and edit the place with plain stand-ins in their place.",
			},
			{
				t: "ul",
				items: [
					"**Only when you choose.** Roblox asks for your consent on its own page, listing the permissions Roswaal asks for: to download assets (`legacy-asset:manage`), to read who made an asset (`asset:read`), and to identify your account (`openid`), which gives Roswaal your Roblox user ID and nothing else about you, not your name or avatar.",
					'**Read only.** Roswaal reads and downloads assets, and never uploads, changes or deletes them, although Roblox names one of these permissions "manage".',
					"**On your computer, with the daemon.** It keeps your refresh token and your Roblox user ID in `roblox-signin`, in `.roswaal` in your home folder, readable only by your account and, on Windows, encrypted for your Windows account.",
					"**In your browser, on roswaal.app.** The website keeps your refresh token and your Roblox user ID in your browser's own storage for the site, which only that site's pages can read; canary.roswaal.app keeps its own. After you agree on Roblox's page, Roblox sends that tab to `roswaal.app/oauth/callback`, which hands the sign-in to your open editor and closes. Roswaal has no server that sees any of it: the sign-in goes between your browser and Roblox. Clearing the site's data in your browser removes it, as signing out does.",
					"**Either way**, the access token, which lasts 15 minutes, is held in memory only, and none of it goes into a project folder, the editor's tab or a log.",
					`**Used for one thing.** Roswaal downloads the assets your places refer to, through Roblox's official [Open Cloud API](${ROBLOX.openCloud}), and keeps copies to draw them. With the daemon, copies are kept in the project's own \`.roswaal/assets\` folder, which keeps itself out of Git, and so that signing out can delete them all, a list of the project folders holding copies is kept in \`.roswaal\` in your home folder. On the website, copies are kept in your browser's own storage for the site, shared by the projects you open in that browser and never written into a project folder. A copy not used for 30 days is deleted, and **Settings › General › Roblox Account** clears them at any time. Roswaal never sends the copies, or your sign-in, anywhere else.`,
					"**Roblox's own assets are not downloaded.** Roswaal draws a plain stand-in for anything Roblox made.",
					"**Only what Roswaal draws.** Images, decals, meshes and the geometry of unions are downloaded. Sounds, videos, models and every other kind of asset are not, even when a place refers to them.",
					`**Never sold, never rebroadcast online, and never used to train AI.** Nothing downloaded through Sign in with Roblox is put back online by Roswaal, and all of it remains subject to Roblox's applicable terms: its [Terms of Use](${ROBLOX.terms}) and its [Creator Third Party App Terms](${ROBLOX.appTerms}).`,
					"**Deleted when access ends.** Signing out asks Roblox to revoke the sign-in, and deletes it and the downloaded copies; access Roblox has already granted runs out by itself within 15 minutes. If Roswaal loses access to Roblox's APIs, the daemon or the website deletes them the next time it starts.",
				],
			},

			{ t: "h", level: 2, text: "Services Roswaal uses" },
			{
				t: "p",
				text:
					"Each of these handles what you send it under its own policies, which Roswaal does " +
					"not control.",
			},
			{ t: "ul", items: SERVICES },

			{ t: "h", level: 2, text: "Children" },
			{
				t: "p",
				text:
					"Roswaal collects no personal information from anyone, of any age. Signing in with " +
					`Roblox is subject to Roblox's own rules for younger users, in its [Terms of Use](${ROBLOX.terms}) ` +
					`and its [Privacy and Cookie Policy](${ROBLOX.privacy}).`,
			},

			{ t: "h", level: 2, text: "Your rights" },
			{
				t: "p",
				text:
					"Roswaal's author holds nothing about you to give you, correct or delete: what Roswaal " +
					"keeps is on your own device, where signing out of Roblox, or clearing the site's data " +
					"or the `.roswaal` folder in your home folder, removes it. For what the services above " +
					"hold, ask them. You may complain to the " +
					"[Information Commissioner's Office](https://ico.org.uk/make-a-complaint/).",
			},

			{ t: "h", level: 2, text: "Changes" },
			{
				t: "p",
				text:
					"A change to this policy is made on this page, with its Last Edited date, and named in the " +
					`release notes. ${CONTACT}`,
			},
		],
	};
}

export function termsPage(): DocPage {
	return {
		slug: "terms",
		narrow: true,
		title: "Terms of Service",
		summary: "Using Roswaal, what is yours, and what belongs to others.",
		blocks: [
			...datesOf(LEGAL_EDITED.terms),

			{ t: "h", level: 2, text: "Definitions" },
			{ t: "p", text: "In these terms:" },
			{ t: "ul", items: DEFINITIONS },

			// The short version first, each line one the sections below back up.
			{ t: "h", level: 2, text: "You May" },
			{
				t: "ul",
				items: [
					"**Use Roswaal for anything**, personal or commercial, with no account.",
					`**Copy, change and share Roswaal's own code and assets**, as they are or modified, under its 0BSD licence, without needing to credit anyone. ${EXAMPLES_CREDITED} The third-party parts it includes keep their own licences, which you must follow; the [Attributions](attributions) page lists each one.`,
					"**Keep, publish and sell what you make with it.** Your graphs, scripts and places are yours.",
					"**Sign in with Roblox** to draw your places' meshes, images and sky, and sign out at any time, which deletes what was downloaded. It is optional: you can make projects without it.",
				],
			},

			{ t: "h", level: 2, text: "You May Not" },
			{
				t: "ul",
				items: [
					"**Share assets Roswaal downloaded for you**, for example by committing them to a public repository, unless you have the right to.",
					"**Sell, or train AI on**, assets or data that came to you through Sign in with Roblox.",
					"**Sell, or train AI on, packages from the Wally registry**, unless the package's own licence allows it.",
					"**Use Roswaal to break the terms** of Roblox or the other services listed below, or to infringe anyone's rights.",
					"**Use Roswaal to reach what you are not allowed to**, or to get around a service's limits or security.",
					"**Present Roswaal as made or endorsed by Roblox Corporation.**",
				],
			},

			{ t: "h", level: 2, text: "Who Roswaal is for" },
			{
				t: "p",
				text:
					"Roswaal is for anyone making Roblox and Luau projects. It has no content of its own, " +
					"no accounts, and collects nothing. Sign in with Roblox is the one part with age rules, " +
					`and they are Roblox's: its [Terms of Use](${ROBLOX.terms}) say who may sign in and ` +
					"when a parent or guardian is involved. If you are under 18, read these terms, the " +
					"[Privacy Policy](privacy) and the terms of the services Roswaal uses with a parent " +
					"or guardian.",
			},

			{ t: "h", level: 2, text: "The software" },
			{
				t: "p",
				text:
					"Roswaal is free, open-source software under the [0BSD licence](https://github.com/neopolitans/Roswaal/blob/main/LICENSE). " +
					"You may use, copy, modify and share it for any purpose. It is provided as is, without " +
					"warranty of any kind, and its authors are not liable for any damages arising from its " +
					"use, as the licence says in full.",
			},

			{ t: "h", level: 2, text: "Your work" },
			{
				t: "p",
				text:
					"Graphs, scripts and places you make with Roswaal are yours. Roswaal claims no rights " +
					"in them.",
			},

			{ t: "h", level: 2, text: "Other people's work" },
			{
				t: "ul",
				items: [
					"**You are responsible for having the right** to open, edit and share what you work on.",
					`**Assets downloaded from Roblox belong to their creators**, and [Roblox's Terms of Use](${ROBLOX.terms}) govern them. Roswaal keeps copies for your own work on your Roblox projects. Do not share them, for example by committing them to a public repository, unless you have the right to.`,
					"**Roblox's own assets are not downloaded**, and Roswaal draws a stand-in for them. Of anyone else's, only images, decals, meshes and the geometry of unions are downloaded, never sounds or videos.",
				],
			},

			{ t: "h", level: 2, text: "Services Roswaal uses" },
			{
				t: "p",
				text:
					"Using a part of Roswaal that relies on one of these services means agreeing to that " +
					"service's own terms as well as these. Do not use Roswaal in a way they forbid.",
			},
			{ t: "ul", items: SERVICES },

			{ t: "h", level: 2, text: "Roblox" },
			{
				t: "p",
				text:
					"Roswaal is not affiliated with, endorsed by, or approved by Roblox Corporation. Luau " +
					"is a trademark of Roblox Corporation. Roblox, and the names of the engine's classes " +
					"and services, belong to Roblox Corporation. The Luau logo marks `.luau` files with " +
					"the Luau Team's permission. Roswaal is not made by, endorsed by, affiliated with or " +
					"approved by the Luau Team.",
			},
			// What Roblox's Creator Third Party App Terms ask of an app's own terms
			// (their App Terms section), as the author approved it on 13 Nov 2026.
			{
				t: "p",
				text:
					`Using Roswaal means agreeing to and following the [Roblox Terms of Use](${ROBLOX.terms}), ` +
					"Sign in with Roblox included. These terms are between you and Roswaal's authors only, " +
					"and not with Roblox. Roblox is not affiliated with Roswaal in any way, is not " +
					"responsible or liable for anyone's use of it, and has no obligation to maintain or " +
					"support it. By using Roswaal, you waive and release any and all claims, liabilities, " +
					"damages, losses and expenses against Roblox arising from or related to Roswaal.",
			},

			{ t: "h", level: 2, text: "Governing law" },
			{
				t: "p",
				text:
					"These terms are governed by the law of England and Wales, and its courts may hear any " +
					"dispute about them. This takes away none of the protection the law of the country you " +
					"live in gives you.",
			},

			{ t: "h", level: 2, text: "Changes" },
			{
				t: "p",
				text:
					"A change to these terms is made on this page, with its Last Edited date, and named in the " +
					`release notes. ${CONTACT}`,
			},
		],
	};
}
