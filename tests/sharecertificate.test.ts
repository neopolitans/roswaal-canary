import { execFileSync } from "node:child_process";
import { createPrivateKey, X509Certificate } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	addressesNamed,
	fingerprintOf,
	LASTS_DAYS,
	makeCertificate,
} from "../src/server/share/certificate.js";
import { homeNetworks, isInNetwork, isPrivate } from "../src/server/share/networks.js";

const openssl = [
	"openssl",
	"C:/Program Files/Git/mingw64/bin/openssl.exe",
	"C:/Program Files/Git/usr/bin/openssl.exe",
].find((one) => {
	try {
		return execFileSync(one, ["version"], { encoding: "utf8" });
	} catch {
		return false;
	}
});

const keyOf = (text: string) => createPrivateKey(text);

describe("Share View's certificate", () => {
	const now = new Date("2026-12-28T23:00:00Z");
	const made = makeCertificate("192.168.0.69", now);
	const trust = new X509Certificate(made.trust);
	const door = new X509Certificate(made.certificate);

	it("is signed by the one a device trusts, for every address its router may give", () => {
		expect(trust.ca).toBe(true);
		expect(door.ca).toBe(false);
		expect(trust.verify(trust.publicKey)).toBe(true);
		expect(door.verify(trust.publicKey)).toBe(true);
		expect(door.checkIssued(trust)).toBe(true);
		for (const one of ["192.168.0.69", "192.168.0.2", "192.168.0.253"])
			expect(door.checkIP(one), one).toBe(one);
		// Not the router's, not another network's, no name.
		for (const other of ["192.168.0.1", "192.168.0.254", "192.168.1.69", "8.8.8.8"])
			expect(door.checkIP(other), other).toBeUndefined();
		expect(door.subjectAltName).not.toMatch(/DNS/);
		expect(door.checkHost("example.com")).toBeUndefined();
	});

	it("names this computer's own address where that is most often a router's", () => {
		expect(addressesNamed("10.0.0.1")).toContain("10.0.0.1");
		expect(addressesNamed("10.0.0.1")).not.toContain("10.0.0.254");
		expect(addressesNamed("10.0.0.7")).toHaveLength(252);
	});

	it("ends after a year, and has a new key and name each time", () => {
		const days = (Date.parse(door.validTo) - now.getTime()) / 86_400_000;
		expect(days).toBe(LASTS_DAYS);
		const other = makeCertificate("192.168.0.69", now);
		expect(new X509Certificate(other.trust).fingerprint256).not.toBe(trust.fingerprint256);
		expect(new X509Certificate(other.certificate).verify(trust.publicKey)).toBe(false);
		expect(other.key).not.toBe(made.key);
	});

	it("hands on no key that signs: only the door's own", () => {
		expect(Object.keys(made).sort()).toEqual(["certificate", "key", "trust"]);
		expect(door.checkPrivateKey(keyOf(made.key))).toBe(true);
		expect(trust.checkPrivateKey(keyOf(made.key))).toBe(false);
	});

	it("is known by the fingerprint a device shows", () => {
		expect(fingerprintOf(made.trust)).toBe(trust.fingerprint256);
	});

	it.skipIf(!openssl)("reads well to OpenSSL, which keeps to its limits", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roswaal-cert-"));
		try {
			const file = (name: string, data: string | Uint8Array) => {
				fs.writeFileSync(path.join(dir, name), data);
				return path.join(dir, name);
			};
			const ca = file("ca.pem", trust.toString());
			const leaf = file("leaf.pem", made.certificate);
			const at = String(now.getTime() / 1000);
			const run = (...args: string[]) =>
				execFileSync(openssl as string, args, { encoding: "utf8", stdio: "pipe" });
			const check = ["verify", "-x509_strict", "-attime", at, "-purpose", "sslserver"];
			expect(run(...check, "-verify_ip", "192.168.0.69", "-CAfile", ca, leaf)).toMatch(/OK/);
			const read = run("x509", "-in", ca, "-noout", "-text");
			expect(read).toMatch(/Name Constraints: critical/);
			expect(read).toMatch(/IP:192\.168\.0\.0\/255\.255\.255\.0/);
			expect(read).toMatch(/CA:TRUE, pathlen:0/);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("the networks Share View may open in", () => {
	const card = (address: string, more = {}) => ({
		...{ address, netmask: "255.255.255.0", family: "IPv4" as const, mac: "", internal: false },
		...{ cidr: null },
		...more,
	});

	it("are this computer's private addresses, home networks first", () => {
		const found = homeNetworks({
			"vEthernet (WSL)": [card("172.20.0.1")],
			Loopback: [card("127.0.0.1", { internal: true })],
			Office: [card("10.1.2.3")],
			Internet: [card("81.2.69.142")],
			Lost: [card("169.254.3.4")],
			"Wi-Fi": [card("192.168.0.69")],
		});
		expect(found.map(({ address }) => address)).toEqual(["192.168.0.69", "10.1.2.3", "172.20.0.1"]);
	});

	it("take a private address for what it is, and nothing else", () => {
		for (const yes of ["10.0.0.1", "172.16.0.1", "172.31.255.1", "192.168.1.1", "::ffff:10.0.0.1"])
			expect(isPrivate(yes), yes).toBe(true);
		for (const no of [
			...["0.0.0.0", "127.0.0.1", "172.15.0.1", "172.32.0.1", "192.169.0.1", "100.64.0.1", "::"],
			...["", undefined, "10.0.0.1.evil.com", "192.168.0.999", "192.168.0", "fe80::1"],
		])
			expect(isPrivate(no), String(no)).toBe(false);
	});

	it("tell a neighbour from one behind the router", () => {
		const home = { address: "192.168.0.69", name: "", mask: "255.255.255.0" };
		expect(isInNetwork("192.168.0.42", home)).toBe(true);
		expect(isInNetwork("::ffff:192.168.0.42", home)).toBe(true);
		for (const no of ["192.168.1.42", "10.0.0.2", "8.8.8.8", undefined])
			expect(isInNetwork(no, home), String(no)).toBe(false);
		expect(isInNetwork("10.200.1.1", { ...home, address: "10.0.0.1", mask: "255.0.0.0" })).toBe(
			true,
		);
	});
});
