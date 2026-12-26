/**
 * Where `keeping.ts` keeps its text: twice. The browser's local storage has it
 * before the next line of code runs, and so as a page is closed or crashes;
 * but a browser writes that to the disk when it sees fit, a minute later
 * perhaps, and one that is ended itself takes it along. IndexedDB has it on
 * the disk a moment later. Of the two the later one counts, and a name with
 * nothing kept is written as that, so that an older text does not come back.
 */

const DATABASE = "roswaal-shapes";
const TABLE = "kept";

interface Entry {
	at: number;
	/** Null for nothing kept. */
	text: string | null;
}

const asked = <T>(request: IDBRequest<T>): Promise<T> =>
	new Promise((done, failed) => {
		request.onsuccess = () => done(request.result);
		request.onerror = () => failed(request.error);
	});

let base: Promise<IDBDatabase | null> | null = null;
/** Null where there is none: a private window may have none, or have it refused. */
function database(): Promise<IDBDatabase | null> {
	base ??= (async () => {
		try {
			const opening = indexedDB.open(DATABASE, 1);
			opening.onupgradeneeded = () => opening.result.createObjectStore(TABLE);
			return await asked(opening);
		} catch {
			return null;
		}
	})();
	return base;
}
async function table(mode: IDBTransactionMode): Promise<IDBObjectStore | null> {
	const db = await database();
	return db && db.transaction(TABLE, mode, { durability: "strict" }).objectStore(TABLE);
}

const here = (key: string): Entry | null => {
	const text = localStorage.getItem(key);
	if (text === null) return null;
	try {
		return { at: Number(JSON.parse(text).at) || 0, text };
	} catch {
		return { at: 0, text };
	}
};

let last = 0;
/** `text`, one object as JSON, kept as `key`; null for nothing. The local storage has it as this returns; false where neither had room for it. */
export function putKept(key: string, text: string | null): Promise<boolean> {
	// Later than the one before it, though the clock says the same.
	last = Math.max(Date.now(), last + 1);
	const entry: Entry = {
		at: last,
		text: text === null ? null : `{"at":${last},${text.trim().slice(1)}`,
	};
	const far = table("readwrite")
		.then(async (all) => {
			if (!all) return false;
			await asked(all.put(entry, key));
			return true;
		})
		.catch(() => false);
	try {
		if (entry.text === null) localStorage.removeItem(key);
		else localStorage.setItem(key, entry.text);
		return Promise.resolve(true);
	} catch {
		return far;
	}
}

/** Every name there is, of either. */
export async function keysKept(): Promise<string[]> {
	const names = new Set<string>();
	for (let i = 0; i < localStorage.length; i++) names.add(localStorage.key(i) ?? "");
	try {
		const all = await table("readonly");
		if (all) for (const key of await asked(all.getAllKeys())) names.add(String(key));
	} catch {
		// What the local storage has, then.
	}
	return [...names];
}

/** The later text of the two; null for nothing. */
export async function getKept(key: string): Promise<string | null> {
	const near = here(key);
	let far: Entry | undefined;
	try {
		const all = await table("readonly");
		far = all ? ((await asked(all.get(key))) as Entry | undefined) : undefined;
	} catch {
		// What the local storage has, then.
	}
	return far && far.at > (near?.at ?? -1) ? far.text : (near?.text ?? null);
}

/** Gone from both, name and all: for one that another has taken over. */
export async function dropKept(key: string): Promise<void> {
	localStorage.removeItem(key);
	await (await table("readwrite"))?.delete(key);
}
