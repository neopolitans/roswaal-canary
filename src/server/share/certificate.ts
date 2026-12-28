/**
 * The certificate Share View's door shows the devices of a home network.
 *
 * A page only has WebGPU over https, and no public authority signs for an
 * address at home, so this computer makes its own: one certificate that signs,
 * which a device is asked to trust once, and one it signs, which the door
 * shows. Node reads certificates and does not write them, so the little of
 * DER they need is written here.
 *
 * **The signing key is never kept.** It is made, signs one certificate and is
 * let go within `makeCertificate`, so nothing on this computer or off it can
 * make a second that a device would believe. What it signed names every address
 * of the home network that a router may give this computer, so that a new one
 * needs no new trust.
 *
 * The signing certificate says of itself that it signs for this network's
 * addresses alone and for no name (name constraints). Not every system reads
 * that of a certificate trusted by hand: nothing here depends on it, as there
 * is no key left to sign with.
 */

import {
	createHash,
	createPublicKey,
	generateKeyPairSync,
	type KeyObject,
	randomBytes,
	sign,
} from "node:crypto";

/** For how long devices trust it, in days. Apple takes none that lasts longer than 825. */
export const LASTS_DAYS = 365;
const DAY = 86_400_000;

// -- DER ---------------------------------------------------------------------------------

type Bytes = Uint8Array;
const join = (...parts: readonly Bytes[]): Buffer => Buffer.concat(parts);

function tagged(tag: number, ...parts: readonly Bytes[]): Buffer {
	const body = join(...parts);
	const { length } = body;
	if (length < 0x80) return join(Buffer.from([tag, length]), body);
	const size: number[] = [];
	for (let n = length; n > 0; n >>>= 8) size.unshift(n & 0xff);
	return join(Buffer.from([tag, 0x80 | size.length, ...size]), body);
}

const sequence = (...parts: readonly Bytes[]) => tagged(0x30, ...parts);
const setOf = (...parts: readonly Bytes[]) => tagged(0x31, ...parts);
const octets = (bytes: Bytes) => tagged(0x04, bytes);
const bits = (bytes: Bytes, unused = 0) => tagged(0x03, Buffer.from([unused]), bytes);
const utf8 = (text: string) => tagged(0x0c, Buffer.from(text, "utf8"));
const YES = tagged(0x01, Buffer.from([0xff]));

/** A positive whole number: a first bit that is set would make it a negative one. */
function whole(bytes: Bytes): Buffer {
	let from = 0;
	while (from < bytes.length - 1 && bytes[from] === 0) from++;
	const own = bytes.subarray(from);
	return tagged(0x02, own[0] & 0x80 ? join(Buffer.from([0]), own) : own);
}

function objectId(dotted: string): Buffer {
	const [first, second, ...rest] = dotted.split(".").map(Number);
	const out = [first * 40 + second];
	for (const part of rest) {
		const sevens = [part & 0x7f];
		for (let n = part >>> 7; n > 0; n >>>= 7) sevens.unshift((n & 0x7f) | 0x80);
		out.push(...sevens);
	}
	return tagged(0x06, Buffer.from(out));
}

/** Two digits of the year until 2049, and four after it, as X.509 has them. */
function time(at: Date): Buffer {
	const text = at.toISOString().replace(/[-:T]/g, "").slice(0, 14);
	return at.getUTCFullYear() < 2050
		? tagged(0x17, Buffer.from(`${text.slice(2)}Z`))
		: tagged(0x18, Buffer.from(`${text}Z`));
}

const nameOf = (common: string) => sequence(setOf(sequence(objectId("2.5.4.3"), utf8(common))));
const extension = (id: string, value: Bytes, critical = false) =>
	sequence(objectId(id), ...(critical ? [YES] : []), octets(value));

const ECDSA_SHA256 = sequence(objectId("1.2.840.10045.4.3.2"));
const SERVER = "1.3.6.1.5.5.7.3.1";

// -- the two of them ----------------------------------------------------------------------

/** `192.168.0` of `192.168.0.69`. */
export const networkOf = (address: string): string => address.split(".").slice(0, 3).join(".");
const octetsOf = (address: string): number[] => address.split(".").map(Number);

/**
 * The addresses the certificate is good for: those a router gives to what is
 * in its network. Not the two that are most often the router's own, so that
 * the key cannot stand in for that, unless this computer has one of them.
 */
export function addressesNamed(address: string): string[] {
	const network = networkOf(address);
	return Array.from({ length: 254 }, (_, i) => `${network}.${i + 1}`).filter(
		(one) => one === address || !/\.(?:1|254)$/.test(one),
	);
}

export interface HomeCertificate {
	/** What a device is asked to trust, as the file it is given. */
	trust: Buffer;
	/** What the door shows. */
	certificate: string;
	/** And its key. */
	key: string;
}

/** `AB:CD:…` of the certificate a device is asked to trust: what its own settings show of it. */
export const fingerprintOf = (trust: Bytes): string =>
	createHash("sha256")
		.update(trust)
		.digest("hex")
		.toUpperCase()
		.replace(/(..)(?!$)/g, "$1:");

const pem = (der: Bytes) =>
	`-----BEGIN CERTIFICATE-----\n${(
		Buffer.from(der)
			.toString("base64")
			.match(/.{1,64}/g) ?? []
	).join("\n")}\n-----END CERTIFICATE-----\n`;
const spkiOf = (key: KeyObject) => createPublicKey(key).export({ type: "spki", format: "der" });
/** A key's own name: the hash of its bits, which are the last 65 bytes of a P-256 key's SPKI. */
const keyId = (key: KeyObject) => createHash("sha1").update(spkiOf(key).subarray(-65)).digest();

function signed(
	what: {
		subject: string;
		issuer: string;
		key: KeyObject;
		from: Date;
		until: Date;
		extensions: Bytes[];
	},
	by: KeyObject,
): Buffer {
	const body = sequence(
		tagged(0xa0, whole(Buffer.from([2]))),
		// Of its own, never 0, and not one a stranger can foretell.
		whole(join(Buffer.from([0x40]), randomBytes(15))),
		ECDSA_SHA256,
		nameOf(what.issuer),
		sequence(time(what.from), time(what.until)),
		nameOf(what.subject),
		spkiOf(what.key),
		tagged(0xa3, sequence(...what.extensions)),
	);
	return sequence(body, ECDSA_SHA256, bits(sign("sha256", body, by)));
}

/** Both, for the network that `address` is in. The key that signs is gone once this is done. */
export function makeCertificate(address: string, now = new Date()): HomeCertificate {
	const signing = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey;
	const door = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey;
	// A device's clock may be a little behind this one's.
	const from = new Date(now.getTime() - DAY);
	const until = new Date(now.getTime() + LASTS_DAYS * DAY);
	const network = octetsOf(networkOf(address));
	const by = `Roswaal at Home ${randomBytes(2).toString("hex").toUpperCase()}`;
	const trust = signed(
		{
			...{ subject: by, issuer: by, key: signing, from, until },
			extensions: [
				// It signs, and what it signs does not.
				extension("2.5.29.19", sequence(YES, whole(Buffer.from([0]))), true),
				extension("2.5.29.15", bits(Buffer.from([0x04]), 2), true),
				extension("2.5.29.37", sequence(objectId(SERVER))),
				extension("2.5.29.14", octets(keyId(signing))),
				extension(
					"2.5.29.30",
					sequence(
						tagged(
							0xa0,
							sequence(tagged(0x87, Buffer.from([...network, 0, 255, 255, 255, 0]))),
							// No name is to be had under this one: so none at all is allowed.
							sequence(tagged(0x82, Buffer.from("none.invalid"))),
						),
					),
					true,
				),
			],
		},
		signing,
	);
	const certificate = signed(
		{
			...{ subject: "Roswaal Share View", issuer: by, key: door, from, until },
			extensions: [
				extension("2.5.29.19", sequence(), true),
				extension("2.5.29.15", bits(Buffer.from([0x80]), 7), true),
				extension("2.5.29.37", sequence(objectId(SERVER))),
				extension("2.5.29.14", octets(keyId(door))),
				extension("2.5.29.35", sequence(tagged(0x80, keyId(signing)))),
				extension(
					"2.5.29.17",
					sequence(
						...addressesNamed(address).map((one) => tagged(0x87, Buffer.from(octetsOf(one)))),
					),
				),
			],
		},
		signing,
	);
	return {
		trust,
		certificate: pem(certificate),
		key: door.export({ type: "pkcs8", format: "pem" }).toString(),
	};
}
