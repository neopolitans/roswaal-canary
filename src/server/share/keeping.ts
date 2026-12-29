/**
 * Where the certificates of Share View are kept, so that a device trusts this
 * computer once and not each evening: `~/.roswaal/share/<network>/`, one for
 * each home network this computer was shared in.
 *
 * The door's key is in there, and is for your account alone. That is not taken
 * on trust: it is looked at each time the door is to open, and a key that
 * another account could have read is thrown away, with its certificate, and
 * made anew. The key that signs is in no file (`certificate.ts`).
 */

import { spawn } from "node:child_process";
import { createPrivateKey, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { windowsProgram } from "../programs.js";
import { fingerprintOf, type HomeCertificate, makeCertificate, networkOf } from "./certificate.js";

/** One that ends sooner than this is made anew, in days, so that none ends in the middle of the work. */
const LEFT_DAYS = 7;
const TRUST = "roswaal-at-home.crt";
const DOOR = "door.pem";
const KEY = "door-key.pem";

export const shareFolder = (): string => path.join(os.homedir(), ".roswaal", "share");

export interface KeptCertificate extends HomeCertificate {
	fingerprint: string;
	/** The last day it is good for. */
	until: string;
	/** It was made now, so no device trusts it yet; `exposed`: as the one before could be read by others. */
	fresh: false | "first" | "exposed" | "ended";
}

/** Who else than this account may open a folder and what is in it, and how it is made this account's alone. */
export interface Lock {
	alone(folder: string, files: readonly string[]): Promise<boolean>;
	close(folder: string): Promise<void>;
}

const POSIX: Lock = {
	async alone(folder, files) {
		const uid = process.getuid?.();
		for (const one of [folder, ...files]) {
			const { uid: owner, mode } = await fs.lstat(one);
			if (owner !== uid || (mode & 0o077) !== 0) return false;
		}
		return true;
	},
	close: (folder) => fs.chmod(folder, 0o700),
};

/** Runs a script of ours in Windows PowerShell, with what it is about on its input and never in its command line. */
export function askWindows(script: string, input: unknown): Promise<string> {
	const powershell = windowsProgram("System32", "WindowsPowerShell", "v1.0", "powershell.exe");
	return new Promise((resolve, reject) => {
		const child = spawn(
			powershell,
			[
				...["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"],
				`$ErrorActionPreference='Stop';[Console]::InputEncoding=[Text.Encoding]::UTF8;$in=[Console]::In.ReadToEnd()|ConvertFrom-Json;${script}`,
			],
			{ shell: false, windowsHide: true, stdio: ["pipe", "pipe", "ignore"], timeout: 15_000 },
		);
		let out = "";
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => {
			out += chunk;
		});
		child.on("error", reject);
		child.on("close", (code) =>
			code === 0 ? resolve(out.trim()) : reject(new Error("Windows did not answer.")),
		);
		child.stdin.on("error", () => undefined);
		child.stdin.end(JSON.stringify(input));
	});
}

const ME = "$me=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;";
const WINDOWS: Lock = {
	// Besides this account only Windows itself and its administrators, whom nothing keeps out.
	async alone(folder, files) {
		const said = await askWindows(
			`${ME}$ok='yes';foreach($f in $in.files){foreach($a in (Get-Acl -LiteralPath $f).Access){` +
				"if($a.AccessControlType -eq 'Allow'){" +
				"$who=$a.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value;" +
				"if(@($me,'S-1-5-18','S-1-5-32-544') -notcontains $who){$ok='no'}}}};$ok",
			{ files: [folder, ...files] },
		);
		return said === "yes";
	},
	async close(folder) {
		await askWindows(
			`${ME}& "$env:SystemRoot\\System32\\icacls.exe" $in.folder /inheritance:r ` +
				'/grant:r "*$($me):(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" | Out-Null; if($LASTEXITCODE -ne 0){exit 1}',
			{ folder },
		);
	},
};

const lockHere = (): Lock => (process.platform === "win32" ? WINDOWS : POSIX);

/** The certificate for the network `address` is in: the one kept, or a new one. */
export async function certificateFor(
	address: string,
	{
		folder = shareFolder(),
		lock = lockHere(),
		now = new Date(),
	}: { folder?: string; lock?: Lock; now?: Date } = {},
): Promise<KeptCertificate> {
	const own = path.join(folder, networkOf(address));
	const files = [TRUST, DOOR, KEY].map((name) => path.join(own, name));
	let fresh: KeptCertificate["fresh"] = "first";
	try {
		if (!(await lock.alone(own, files))) fresh = "exposed";
		else {
			const [trust, certificate, key] = await Promise.all(files.map((one) => fs.readFile(one)));
			const kept = { trust, certificate: certificate.toString(), key: key.toString() };
			if (isGood(kept, address, now)) return told(kept, false);
			fresh = "ended";
		}
	} catch {
		// None yet, or one that does not read: made anew.
	}
	await fs.rm(own, { recursive: true, force: true });
	await fs.mkdir(own, { recursive: true, mode: 0o700 });
	// Closed to others before a key is in it.
	await lock.close(own);
	const made = makeCertificate(address, now);
	const [trust, door, key] = files;
	const keep = { mode: 0o600, flag: "wx" };
	await fs.writeFile(trust, made.trust, keep);
	await fs.writeFile(door, made.certificate, keep);
	await fs.writeFile(key, made.key, keep);
	if (!(await lock.alone(own, files))) {
		await fs.rm(own, { recursive: true, force: true });
		throw new Error(
			"Share View stayed closed: its key could not be kept where only your account can read it.",
		);
	}
	return told(made, fresh);
}

const told = (made: HomeCertificate, fresh: KeptCertificate["fresh"]): KeptCertificate => ({
	...made,
	fingerprint: fingerprintOf(made.trust),
	until: new Date(new X509Certificate(made.trust).validTo).toISOString().slice(0, 10),
	fresh,
});

function isGood({ trust, certificate, key }: HomeCertificate, address: string, now: Date) {
	const by = new X509Certificate(trust);
	const door = new X509Certificate(certificate);
	const left = (Date.parse(door.validTo) - now.getTime()) / 86_400_000;
	return (
		door.verify(by.publicKey) &&
		door.checkPrivateKey(createPrivateKey(key)) &&
		door.checkIP(address) !== undefined &&
		left > LEFT_DAYS
	);
}

/**
 * Whether Share View is switched on, for your account on this computer. It is
 * off until the switch in Settings is pressed, which writes it here, in your
 * home folder and no project; nothing else does.
 */
export interface ShareSwitch {
	isOn(): boolean;
	set(on: boolean): Promise<void>;
}
export function shareSwitch(file = path.join(os.homedir(), ".roswaal", "share-view")): ShareSwitch {
	return {
		isOn() {
			try {
				return readFileSync(file, "utf8").trim() === "on";
			} catch {
				return false;
			}
		},
		async set(on) {
			if (!on) return fs.rm(file, { force: true });
			await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
			await fs.writeFile(file, "on\n", { mode: 0o600 });
		},
	};
}

/** Every one of them thrown away. What a device trusts it trusts until that is taken off there: nothing is left that uses it. */
export const forgetCertificates = (folder = shareFolder()): Promise<void> =>
	fs.rm(folder, { recursive: true, force: true });

/** Whether Windows treats the network `address` is in as a public one; null where it does not say. */
export async function isPublicToWindows(address: string): Promise<boolean | null> {
	if (process.platform !== "win32") return null;
	try {
		const said = await askWindows(
			"$i=(Get-NetIPAddress -IPAddress $in.address).InterfaceIndex;" +
				"[int](Get-NetConnectionProfile -InterfaceIndex $i | Select-Object -First 1).NetworkCategory",
			{ address },
		);
		return said === "0";
	} catch {
		return null;
	}
}
