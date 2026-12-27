/**
 * The folders the projects gallery offers again: every one remembered, put
 * together anew each time one is opened, left or forgotten, and not only as
 * the page loads. One opened in this visit is as much worth offering as one
 * from the last, and was on no list until the page was loaded again.
 */

import type { DirectoryPick, RememberedFolder } from "../app/host.js";
import type { StoredFolder } from "./remember.js";

/** What it takes to know the folders kept, and to open one. */
export interface FolderShelf {
	/** All that are kept, the newest first. */
	kept(): Promise<StoredFolder[]>;
	permission(handle: FileSystemDirectoryHandle): Promise<PermissionState>;
	ask(handle: FileSystemDirectoryHandle): Promise<PermissionState>;
	open(handle: FileSystemDirectoryHandle): Promise<DirectoryPick | null>;
	forget(id: string): Promise<void>;
	show(folders: RememberedFolder[]): void;
}

export interface FolderOffers {
	/**
	 * Puts the list together and shows it: every folder but those refused, and
	 * but `inUse`, which the gallery shows as the project that is open. Says
	 * which folders may be read without asking, the newest first.
	 */
	refresh(inUse?: FileSystemDirectoryHandle | null): Promise<StoredFolder[]>;
}

export function folderOffers(shelf: FolderShelf): FolderOffers {
	let out: FileSystemDirectoryHandle | null = null;
	let asked = 0;
	const refresh = async (inUse = out): Promise<StoredFolder[]> => {
		out = inUse;
		const mine = ++asked;
		const offer: RememberedFolder[] = [];
		const granted: StoredFolder[] = [];
		for (const one of await shelf.kept()) {
			const permission = await shelf.permission(one.handle);
			// Denied is not "ask again later": the developer said no to this folder,
			// and offering it every session would be asking them to say it again.
			if (permission === "denied") {
				await shelf.forget(one.id);
				continue;
			}
			if (permission === "granted") granted.push(one);
			if (out && (await one.handle.isSameEntry(out).catch(() => false))) continue;
			offer.push({
				id: one.id,
				name: one.name,
				granted: permission === "granted",
				open: async () => {
					// Asked straight away, within the click: a query first could take
					// the click's moment, and requestPermission answers "granted"
					// without a prompt where the permission is still held.
					if ((await shelf.ask(one.handle)) !== "granted") return null;
					return shelf.open(one.handle);
				},
				forget: async () => {
					await shelf.forget(one.id);
					await refresh();
				},
			});
		}
		// Another list was asked for meanwhile, and knows more than this one.
		if (mine === asked) shelf.show(offer);
		return granted;
	};
	return { refresh };
}
