/**
 * As much of the origin private filesystem as the website's stores ask for,
 * with a disk that can fail: `writesLeft` writes succeed, and then each one
 * is refused, as a closing tab or a full disk would.
 */

export const disk = { writesLeft: Number.POSITIVE_INFINITY, writes: 0 };

export class FakeDir {
	readonly kind = "directory" as const;
	readonly files = new Map<string, FakeFile>();
	readonly dirs = new Map<string, FakeDir>();

	constructor(readonly name = "") {}

	async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeDir> {
		const found = this.dirs.get(name);
		if (found) return found;
		if (!options?.create) throw new DOMException(name, "NotFoundError");
		const made = new FakeDir(name);
		this.dirs.set(name, made);
		return made;
	}

	async getFileHandle(name: string, options?: { create?: boolean }): Promise<FakeFile> {
		const found = this.files.get(name);
		if (found) return found;
		if (!options?.create) throw new DOMException(name, "NotFoundError");
		const made = new FakeFile(name);
		this.files.set(name, made);
		return made;
	}

	async removeEntry(name: string): Promise<void> {
		if (!this.files.delete(name) && !this.dirs.delete(name))
			throw new DOMException(name, "NotFoundError");
	}

	async *values(): AsyncGenerator<FakeDir | FakeFile> {
		yield* [...this.dirs.values()];
		yield* [...this.files.values()];
	}

	/** Every file below here, path to contents: for comparing one disk with another. */
	all(prefix = ""): Record<string, string> {
		const out: Record<string, string> = {};
		for (const [name, file] of this.files) out[prefix + name] = Buffer.from(file.data).toString();
		for (const [name, dir] of this.dirs) Object.assign(out, dir.all(`${prefix}${name}/`));
		return out;
	}
}

export class FakeFile {
	readonly kind = "file" as const;
	data = new Uint8Array();
	unreadable = false;

	constructor(readonly name: string) {}

	async getFile() {
		if (this.unreadable) throw new DOMException(this.name, "NotReadableError");
		const data = this.data;
		return {
			size: data.length,
			text: async () => new TextDecoder().decode(data),
			arrayBuffer: async () => data.slice().buffer,
		};
	}

	/** The target changes only once the writable closes, as in a browser. */
	async createWritable() {
		let next = new Uint8Array();
		return {
			write: async (value: string | Uint8Array) => {
				next = typeof value === "string" ? new TextEncoder().encode(value) : value.slice();
			},
			close: async () => {
				if (disk.writesLeft <= 0) throw new DOMException("No room.", "QuotaExceededError");
				disk.writesLeft--;
				disk.writes++;
				this.data = next;
			},
		};
	}
}
