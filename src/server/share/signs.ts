/**
 * What the door can tell of whether a device trusts the computer's
 * certificate. A page cannot see the certificate it came with, and somebody
 * who went past the browser's warning sees a page like any other. But a
 * browser that does not trust says so as it connects: in Edge each new
 * connection begins with an alert, and is then made again (tried 29 Dec 2026).
 * What Safari does is to be seen: until it is, `checkPage.ts` shows what was
 * counted, and nothing takes it for an answer.
 *
 * **Such an alert is nobody's.** It comes before a word was said, so there is
 * no key with it, only the address it came from. A scanner, another browser on
 * the same device, or whoever else is behind that address sends the same. So
 * it is never put down to a device that has joined, and nothing is let in or
 * kept out by it. It is only counted while a page asks for it, for the address
 * that page asks from, and beside the connections that page has made itself.
 */

export interface Signs {
	/** The certificate was fetched from there since the door was opened. Not whether it was installed: nobody tells that. */
	fetched: boolean;
	/** Connections from there in that time, and those of them that said no word. */
	came: number;
	silent: number;
	/** What went wrong as they began, by the name OpenSSL has for it. */
	alerts: Record<string, number>;
}
interface Look extends Omit<Signs, "fetched"> {
	until: number;
}

const LASTS = 20_000;
/** At most so many look at once: more is no person trying. */
const MOST = 8;
const NAMES = 12;
const FETCHERS = 300;

export class Looks {
	private readonly all = new Map<string, Look>();
	private readonly fetchers = new Set<string>();
	constructor(private readonly now: () => number = () => Date.now()) {}

	/** From here on what comes from the address `from` is counted. Answers whether there was room. */
	begin(from: string): boolean {
		for (const [one, { until }] of this.all) if (until <= this.now()) this.all.delete(one);
		if (!this.all.has(from) && this.all.size >= MOST) return false;
		this.all.set(from, { came: 0, silent: 0, alerts: {}, until: this.now() + LASTS });
		return true;
	}
	/** What was counted since, and the end of it; null where nobody asked for it, or too long ago. */
	end(from: string): Signs | null {
		const look = this.at(from);
		this.all.delete(from);
		return (
			look && {
				...{ came: look.came, silent: look.silent, alerts: look.alerts },
				fetched: this.fetchers.has(from),
			}
		);
	}

	/** The certificate goes to that address. */
	fetched(from: string): void {
		if (this.fetchers.size < FETCHERS) this.fetchers.add(from);
	}
	came(from: string): void {
		const look = this.at(from);
		if (look) look.came++;
	}
	/** One went that had asked for nothing. */
	silent(from: string): void {
		const look = this.at(from);
		if (look) look.silent++;
	}
	alert(from: string, code: string): void {
		const { alerts } = this.at(from) ?? {};
		if (!alerts) return;
		const name = code.replace(/^ERR_SSL_/, "").slice(0, 60);
		if (Object.hasOwn(alerts, name) || Object.keys(alerts).length < NAMES)
			alerts[name] = (alerts[name] ?? 0) + 1;
	}
	private at(from: string): Look | null {
		const look = this.all.get(from);
		return look && look.until > this.now() ? look : null;
	}
}
