/**
 * The projects this browser keeps, side by side.
 *
 * It kept one, and opening another -- an example, a zip, a new project --
 * deleted it (the author lost one so, 23 Dec 2026). Each project now has a
 * folder of its own in the origin private filesystem, holding what
 * `opfsStore` writes:
 *
 *     projects/<id>/project.json, binaries-…/, binaries.json, about.json
 *     projects/current.json
 *
 * `about.json` is the little a list needs, so that listing does not read
 * megabytes; a folder without one is still listed, from its document.
 *
 * The one project kept before this is at the top of the store. `adopt` copies
 * it into a folder, reads the copy back and compares, and only then deletes
 * the original. If any of that fails it is used where it is, as `OLD_ID`.
 */

import {
	type AboutChange,
	aboutIn,
	aboutPutIn,
	cleanNote,
	type ProjectAbout,
} from "../core/projectAbout.js";
import { cleanTags } from "../core/projectTags.js";
import { errorMessage } from "../server/errors.js";

import { opfsStore, type SnapshotStore } from "./persist.js";

export interface KeptProject {
	id: string;
	/** What it is called: its root's name. */
	name: string;
	/** Where it sits on the volume while it is open. */
	root: string;
	/** When it was last written, or null where that was not recorded. */
	savedAt: number | null;
	/** The Roswaal that last wrote it. */
	version: string | null;
	bytes: number;
	/** The tags and the note its `roswaal.json` gives it. */
	tags: string[];
	note: string;
}

type Root = () => Promise<FileSystemDirectoryHandle>;

const FOLDER = "projects";
const ABOUT = "about.json";
const CURRENT = "current.json";
/** The tab that has the project open, or had it last. */
const OWNER = "owner.json";
const DOCUMENT = "project.json";
/** The one project kept before there were several, still at the top of the store. */
export const OLD_ID = "old";
/** What the Place Editor downloads from Roblox: see `browserShelf.ts`. */
const DOWNLOADS = "roblox-assets";

/** A new project's folder name: when it was made, and enough chance to be alone. */
export function newKeptId(now = Date.now()): string {
	return `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** `name`, or `name-2` and on where another kept project has it: a root names one project. */
export function freeName(name: string, taken: Iterable<string>): string {
	const used = new Set([...taken].map((one) => one.toLowerCase()));
	if (!used.has(name.toLowerCase())) return name;
	for (let n = 2; ; n++) if (!used.has(`${name}-${n}`.toLowerCase())) return `${name}-${n}`;
}

const nameOf = (root: string) => root.split("/").filter(Boolean).pop() ?? "project";

/** What a write to a project another tab has taken since is refused with. */
export const TAKEN = "The project was opened in another tab.";

export function keptProjects(
	root: Root = () => navigator.storage.getDirectory(),
	/** This tab, among those that may have a project open: see `tabs.ts`. */
	tab = newKeptId(),
) {
	const folder = async () => (await root()).getDirectoryHandle(FOLDER, { create: true });
	const old = () => opfsStore(DOCUMENT, root);

	/** Where project `id` is kept: its folder made when first written. */
	function store(id: string): SnapshotStore {
		if (id === OLD_ID) return old();
		const at = opfsStore(DOCUMENT, async () =>
			(await folder()).getDirectoryHandle(id, { create: true }),
		);
		return {
			...at,
			// Reading must not make the folder: a project deleted elsewhere stays deleted.
			async read() {
				return (await has(id)) ? at.read() : null;
			},
			async write(text) {
				await checkOwner(id);
				await at.write(text);
				const about = { format: 1, ...headOf(text), savedAt: Date.now() };
				await writeJson(await (await folder()).getDirectoryHandle(id), ABOUT, about);
			},
			async writeBinaries(files) {
				await checkOwner(id);
				await at.writeBinaries?.(files);
			},
			clear: () => remove(id),
		};
	}

	/** The projects this tab has named itself the owner of. */
	const claimed = new Set<string>();

	/** Names this tab as the one that has the project, once it holds its lock. */
	async function claim(id: string): Promise<void> {
		if (id === OLD_ID || !(await has(id))) return;
		await writeJson(await (await folder()).getDirectoryHandle(id), OWNER, { tab });
		claimed.add(id);
	}

	/** Refuses a write to a project this tab owned and another has taken since. */
	async function checkOwner(id: string): Promise<void> {
		if (!(await has(id))) return;
		// Not named yet, as the disk was full: the name there is an earlier visit's.
		if (!claimed.has(id)) return claim(id);
		const owner = await readJson(await (await folder()).getDirectoryHandle(id), OWNER);
		if (typeof owner?.tab !== "string" || owner.tab === tab) return;
		claimed.delete(id);
		throw new Error(TAKEN);
	}

	async function has(id: string): Promise<boolean> {
		return (await folder()).getDirectoryHandle(id).then(
			() => true,
			() => false,
		);
	}

	/** Deletes a project. Rejects where the browser would not, so nobody is told it went. */
	async function remove(id: string): Promise<void> {
		if ((await current()) === id) await setCurrent(null);
		if (id === OLD_ID) return old().clear();
		if (await has(id)) await (await folder()).removeEntry(id, { recursive: true });
	}

	/** The project opened last, which the next visit opens. */
	async function current(): Promise<string | null> {
		const held = await readJson(await folder(), CURRENT);
		return typeof held?.id === "string" ? held.id : null;
	}

	async function setCurrent(id: string | null): Promise<void> {
		await writeJson(await folder(), CURRENT, { id });
	}

	async function describe(id: string, at: FileSystemDirectoryHandle): Promise<KeptProject | null> {
		let about = await readJson(at, ABOUT);
		if (typeof about?.root !== "string") {
			const text = await readText(at, DOCUMENT);
			if (text === null) return null;
			about = { ...headOf(text) };
		}
		const from = String(about.root);
		return {
			id,
			name: nameOf(from),
			root: from,
			savedAt: typeof about.savedAt === "number" ? about.savedAt : null,
			version: typeof about.version === "string" ? about.version : null,
			bytes: await sizeOf(at),
			// Absent from one last written before there were any, which has none.
			tags: cleanTags(about.tags),
			note: cleanNote(about.note),
		};
	}

	/** Every project kept, the last written first. One that will not read is still listed. */
	async function list(): Promise<KeptProject[]> {
		const out: KeptProject[] = [];
		for await (const handle of (await folder()).values()) {
			if (handle.kind !== "directory") continue;
			const at = handle as FileSystemDirectoryHandle;
			const one = await describe(at.name, at).catch(() => ({
				id: at.name,
				name: "A project that would not read",
				root: "",
				savedAt: null,
				version: null,
				bytes: 0,
				tags: [],
				note: "",
			}));
			if (one) out.push(one);
		}
		const left = await old().read();
		if (left !== null) {
			const { root: from, version, tags, note } = headOf(left);
			const bytes = new Blob([left]).size;
			out.push({
				id: OLD_ID,
				name: nameOf(from),
				root: from,
				savedAt: null,
				version,
				bytes,
				tags,
				note,
			});
		}
		return out.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
	}

	/**
	 * Takes the one project kept before this into a folder of its own, and
	 * answers with its id, or null with none to take. It becomes the one to
	 * open unless another already is: a tab still running the build before
	 * this writes there again, and that is one more project, not the current.
	 */
	async function adopt(): Promise<{ id: string; failure?: string } | null> {
		const from = old();
		const text = await from.read();
		if (text === null) return null;
		const id = newKeptId();
		try {
			const binaries = (await from.readBinaries?.()) ?? {};
			const to = store(id);
			await to.write(text);
			await to.writeBinaries?.(binaries);
			const copied = (await to.readBinaries?.()) ?? {};
			if ((await to.read()) !== text || !sameBytes(binaries, copied))
				throw new Error("The copy did not read back the same.");
			// When it was last worked on is not known: now is only when it was moved.
			const at = await (await folder()).getDirectoryHandle(id);
			await writeJson(at, ABOUT, { format: 1, ...headOf(text) });
			const last = await current();
			if (last === null || last === OLD_ID) await setCurrent(id);
			await from.clear();
			return { id };
		} catch (err) {
			await remove(id).catch(() => undefined);
			return { id: OLD_ID, failure: errorMessage(err) };
		}
	}

	/**
	 * Gives a project that is not open its tags or its note. Its document is written once,
	 * whole, as any save of it is, with nothing but its `roswaal.json` changed;
	 * the place beside it is not touched, and neither is when it was worked on.
	 */
	async function about(id: string, change: AboutChange): Promise<void> {
		const at = id === OLD_ID ? null : await (await folder()).getDirectoryHandle(id);
		const from = store(id);
		const text = await from.read();
		const document =
			text === null ? null : (JSON.parse(text) as { files?: Record<string, unknown> });
		const file = `${headOf(text ?? "").root}/roswaal.json`;
		const settings = document?.files?.[file];
		const next = typeof settings === "string" ? aboutPutIn(settings, change) : null;
		if (!document?.files || next === null) throw new Error("Its roswaal.json could not be read.");
		const was = at && (await readJson(at, ABOUT));
		document.files[file] = next;
		const written = JSON.stringify(document);
		await from.write(written);
		if (at) await writeJson(at, ABOUT, { ...was, format: 1, ...headOf(written) });
	}

	/** What the Place Editor has downloaded from Roblox, in bytes: shared by every project. */
	async function downloads(): Promise<number> {
		return (await root()).getDirectoryHandle(DOWNLOADS).then(sizeOf, () => 0);
	}

	return { store, list, remove, current, setCurrent, adopt, about, downloads, claim };
}

/** A document's root and version, and what its project says of itself, as far as it can be read. */
function headOf(text: string): { root: string; version: string | null } & ProjectAbout {
	try {
		const { root, version, files } = JSON.parse(text) as {
			root?: unknown;
			version?: unknown;
			files?: Record<string, unknown>;
		};
		// Absent on a document written before import, which was the demo's.
		const at = typeof root === "string" && root.startsWith("/") ? root : "/demo";
		const settings = files?.[`${at}/roswaal.json`];
		return {
			root: at,
			version: typeof version === "string" ? version : null,
			...aboutIn(typeof settings === "string" ? settings : null),
		};
	} catch {
		return { root: "/demo", version: null, tags: [], note: "" };
	}
}

function sameBytes(a: Record<string, Uint8Array>, b: Record<string, Uint8Array>): boolean {
	const names = Object.keys(a);
	return (
		names.length === Object.keys(b).length &&
		names.every((name) => {
			const [one, two] = [a[name], b[name]];
			return two !== undefined && one.length === two.length && one.every((v, i) => v === two[i]);
		})
	);
}

/** Everything in a folder, in bytes. */
async function sizeOf(at: FileSystemDirectoryHandle): Promise<number> {
	let bytes = 0;
	for await (const handle of at.values()) {
		bytes +=
			handle.kind === "file"
				? (await (handle as FileSystemFileHandle).getFile()).size
				: await sizeOf(handle as FileSystemDirectoryHandle);
	}
	return bytes;
}

async function readText(at: FileSystemDirectoryHandle, name: string): Promise<string | null> {
	try {
		return await (await (await at.getFileHandle(name)).getFile()).text();
	} catch {
		return null;
	}
}

async function readJson(
	at: FileSystemDirectoryHandle,
	name: string,
): Promise<Record<string, unknown> | null> {
	const text = await readText(at, name);
	try {
		return text === null ? null : (JSON.parse(text) as Record<string, unknown> | null);
	} catch {
		return null;
	}
}

async function writeJson(
	at: FileSystemDirectoryHandle,
	name: string,
	value: unknown,
): Promise<void> {
	const writable = await (await at.getFileHandle(name, { create: true })).createWritable();
	await writable.write(JSON.stringify(value));
	await writable.close();
}
