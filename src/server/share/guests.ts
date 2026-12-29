/**
 * Who is at Share View's door, connection by connection, and for how long.
 *
 * Whoever shows a device's key is let be. Everybody else is a stranger: a
 * device that is only now coming in, a program that looks what is open in the
 * network, as routers and security software do for hours, or somebody who
 * means harm. Strangers are there for a while and no more, ask a few things at
 * a time, and where there are too many one makes room, of the address that has
 * the most: first one that has asked for nothing. So one computer cannot keep a
 * new device out by holding every way in, and none costs more than a little
 * memory. Somebody with many addresses can still hinder one.
 */

import type { Socket } from "node:net";
import type { Device } from "./share.js";

export const GUESTS = {
	/** Strangers' connections, in all and from one address; and those of one device. A browser makes six. */
	strangers: 40,
	each: 12,
	/** How long a stranger's is there at most, in milliseconds: enough to load the page over a slow network. */
	stays: 60_000,
	/** Questions on one connection that wait for their answers. A browser asks one after another. */
	unanswered: 8,
} as const;

export interface Guest {
	readonly socket: Socket;
	readonly from: string;
	/** Whose key it showed last; null for a stranger's. */
	device: Device | null;
	unanswered: number;
	/** How often it has asked for something. */
	asked: number;
	leaves: ReturnType<typeof setTimeout> | null;
}

/** The same for a connection as it comes and for the secure one made of it. */
const nameOf = ({ remoteAddress, remotePort }: Socket): string => `${remoteAddress}|${remotePort}`;

export class Guests {
	private readonly all = new Map<string, Guest>();
	constructor(
		private readonly stays: number = GUESTS.stays,
		/** Hears of each that has gone. */
		private readonly left: (guest: Guest) => void = () => undefined,
	) {}

	at(socket: Socket): Guest | undefined {
		return this.all.get(nameOf(socket));
	}

	came(socket: Socket): void {
		const [name, from] = [nameOf(socket), socket.remoteAddress ?? ""];
		const guest: Guest = { socket, from, device: null, unanswered: 0, asked: 0, leaves: null };
		this.all.set(name, guest);
		this.isStranger(guest);
		socket.on("error", () => undefined);
		socket.on("close", () => {
			if (guest.leaves) clearTimeout(guest.leaves);
			if (this.all.get(name) === guest) this.all.delete(name);
			this.left(guest);
		});
		this.makeRoom(from);
	}

	/** Whose key it shows now, null for none's. Answers whether that device may have one more. */
	shows(guest: Guest, device: Device | null): boolean {
		if (guest.device === device) return true;
		if (!device) {
			this.isStranger(guest);
			return true;
		}
		const own = [...this.all.values()].filter((one) => one.device === device);
		if (own.length >= GUESTS.each) return false;
		guest.device = device;
		if (guest.leaves) clearTimeout(guest.leaves);
		guest.leaves = null;
		return true;
	}

	/** All there are, or those of `whose`. */
	cutOff(whose?: Device): void {
		for (const { socket, device } of this.all.values())
			if (!whose || device === whose) socket.destroy();
	}

	private isStranger(guest: Guest): void {
		guest.device = null;
		if (guest.leaves) clearTimeout(guest.leaves);
		guest.leaves = setTimeout(() => guest.socket.destroy(), this.stays);
		guest.leaves.unref?.();
	}

	private makeRoom(from: string): void {
		const strangers = [...this.all.values()].filter(
			({ device, socket }) => !device && !socket.destroyed,
		);
		// Before one that is being answered, one that only holds on: but for the last, which has only come.
		const leaves = (some: Guest[]): void => {
			(some.slice(0, -1).find(({ asked }) => asked === 0) ?? some[0])?.socket.destroy();
		};
		const own = strangers.filter((one) => one.from === from);
		if (own.length > GUESTS.each) return leaves(own);
		if (strangers.length <= GUESTS.strangers) return;
		const count = new Map<string, number>();
		for (const one of strangers) count.set(one.from, (count.get(one.from) ?? 0) + 1);
		const most = Math.max(...count.values());
		leaves(strangers.filter((one) => count.get(one.from) === most));
	}
}
