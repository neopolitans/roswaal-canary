import { X509Certificate } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { certificateFor, forgetCertificates, type Lock } from "../src/server/share/keeping.js";

const HOME = "192.168.0.20";
const day = (n: number) => new Date(Date.UTC(2026, 11, 28) + n * 86_400_000);

describe("where Share View's certificates are kept", () => {
	let folder = "";
	let others = false;
	const lock: Lock = { alone: async () => !others, close: async () => undefined };
	beforeEach(() => {
		folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "roswaal-share-")), "share");
		others = false;
	});
	afterEach(() => fs.rmSync(path.dirname(folder), { recursive: true, force: true }));
	const ask = (address = HOME, now = day(0)) => certificateFor(address, { folder, lock, now });

	it("is made once, and is the same after that, for a new address in that network too", async () => {
		const first = await ask();
		expect(first.fresh).toBe("first");
		expect(first.until).toBe("2027-12-28");
		const again = await ask("192.168.0.70", day(100));
		expect(again.fresh).toBe(false);
		expect(again.fingerprint).toBe(first.fingerprint);
		expect((await ask("192.168.1.69")).fingerprint).not.toBe(first.fingerprint);
	});

	it("never writes the key that signs", async () => {
		await ask();
		const own = path.join(folder, "192.168.0");
		const files = fs.readdirSync(own).sort();
		expect(files).toEqual(["door-key.pem", "door.pem", "roswaal-at-home.crt"]);
		const keys = files.filter((one) =>
			/PRIVATE KEY/.test(fs.readFileSync(path.join(own, one), "latin1")),
		);
		expect(keys).toEqual(["door-key.pem"]);
	});

	it("throws away a key that another account could read, and says so", async () => {
		const first = await ask();
		const key = path.join(folder, "192.168.0", "door-key.pem");
		const was = fs.readFileSync(key, "utf8");
		let looked = 0;
		// Others can read what is there; what is made after that is this account's alone.
		const opened: Lock = { alone: async () => looked++ > 0, close: async () => undefined };
		const next = await certificateFor(HOME, { folder, lock: opened, now: day(1) });
		expect(next.fresh).toBe("exposed");
		expect(next.fingerprint).not.toBe(first.fingerprint);
		expect(fs.readFileSync(key, "utf8")).not.toBe(was);
	});

	it("stays closed where no key can be kept from others", async () => {
		others = true;
		await expect(ask()).rejects.toThrow(/only your account/);
		expect(fs.existsSync(path.join(folder, "192.168.0"))).toBe(false);
	});

	it("makes a new one before the old one ends, and for one that is damaged", async () => {
		const first = await ask();
		expect((await ask(HOME, day(350))).fresh).toBe(false);
		expect((await ask(HOME, day(359))).fresh).toBe("ended");
		fs.writeFileSync(path.join(folder, "192.168.0", "door.pem"), "nothing");
		const next = await ask(HOME, day(1));
		expect(next.fingerprint).not.toBe(first.fingerprint);
		expect(new X509Certificate(next.trust).ca).toBe(true);
	});

	it("forgets all of them", async () => {
		await ask();
		await forgetCertificates(folder);
		expect(fs.existsSync(folder)).toBe(false);
		expect((await ask()).fresh).toBe("first");
	});

	it("is looked at as this system has it", async () => {
		const made = await certificateFor(HOME, { folder });
		expect(made.fresh).toBe("first");
		expect((await certificateFor(HOME, { folder })).fresh).toBe(false);
		if (process.platform === "win32") return;
		fs.chmodSync(path.join(folder, "192.168.0", "door-key.pem"), 0o644);
		expect((await certificateFor(HOME, { folder })).fresh).toBe("exposed");
	}, 60_000);
});
