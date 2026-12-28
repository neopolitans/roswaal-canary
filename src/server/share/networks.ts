/**
 * The home networks this computer is in: the only places Share View's door is
 * ever opened. Private IPv4 addresses of its own, as its network cards have
 * them now, and nothing else: no address of the internet, none of every card
 * at once, and none that a request names and this computer does not have.
 */

import os from "node:os";

export interface HomeNetwork {
	/** This computer's address there. */
	address: string;
	/** What the system calls the way to it: `Ethernet`, `Wi-Fi`. */
	name: string;
	mask: string;
}

const PRIVATE = /^(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/;
const OCTETS = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/** An IPv4 address as a number; null for what is none. Node may give one in IPv6's dress. */
function numberOf(address: string | undefined): number | null {
	const plain = address?.replace(/^::ffff:/i, "") ?? "";
	if (!OCTETS.test(plain)) return null;
	const parts = plain.split(".").map(Number);
	return parts.some((n) => n > 255) ? null : parts.reduce((n, part) => n * 256 + part, 0);
}

/** An address kept for networks at home and at work, which the internet does not carry. */
export const isPrivate = (address: string | undefined): boolean =>
	numberOf(address) !== null && PRIVATE.test((address as string).replace(/^::ffff:/i, ""));

/** Programs' own networks inside this computer, where no tablet is. */
const INSIDE = /docker|vEthernet|WSL|VirtualBox|VMware|Hyper-V|^(?:br-|veth|virbr|vboxnet|vmnet)/i;

/** This computer's, most likely first. */
export function homeNetworks(
	cards: ReturnType<typeof os.networkInterfaces> = os.networkInterfaces(),
): HomeNetwork[] {
	const found = Object.entries(cards).flatMap(([name, all]) =>
		(all ?? [])
			.filter(({ family, internal, address }) => {
				return family === "IPv4" && !internal && isPrivate(address);
			})
			.map(({ address, netmask }) => ({ address, name, mask: netmask })),
	);
	const later = ({ name, address }: HomeNetwork) =>
		(INSIDE.test(name) ? 2 : 0) + (address.startsWith("192.168.") ? 0 : 1);
	return found.sort((a, b) => later(a) - later(b));
}

/** Whether `from` is a device of that network, and not one reached through its router. */
export function isInNetwork(from: string | undefined, { address, mask }: HomeNetwork): boolean {
	const [one, own, part] = [numberOf(from), numberOf(address), numberOf(mask)];
	if (one === null || own === null || part === null || !isPrivate(from)) return false;
	return (one & part) === (own & part);
}
