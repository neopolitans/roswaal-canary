import { describe, expect, it } from "vitest";
import { Looks } from "../src/server/share/signs.js";

describe("what the door counts for Check", () => {
	it("is of the address that asks, while it asks", () => {
		let now = 0;
		const looks = new Looks(() => now);
		looks.alert("a", "ERR_SSL_X");
		expect(looks.end("a")).toBeNull();
		expect(looks.begin("a")).toBe(true);
		for (const from of ["a", "b", "a"]) {
			looks.came(from);
			looks.alert(from, "ERR_SSL_TLSV1_ALERT_UNKNOWN_CA");
		}
		looks.silent("a");
		expect(looks.end("a")).toEqual({
			...{ fetched: false, came: 2, silent: 1 },
			alerts: { TLSV1_ALERT_UNKNOWN_CA: 2 },
		});
		looks.fetched("b");
		looks.begin("a");
		looks.begin("b");
		expect([looks.end("a")?.fetched, looks.end("b")?.fetched]).toEqual([false, true]);
		expect(looks.end("a")).toBeNull();
		looks.begin("a");
		now += 60_000;
		looks.came("a");
		expect(looks.end("a")).toBeNull();
	});
	it("has an end, however many ask and whatever goes wrong", () => {
		let now = 0;
		const looks = new Looks(() => now);
		const asked = Array.from({ length: 50 }, (_, i) => looks.begin(`10.0.0.${i}`));
		expect(asked.filter(Boolean)).toHaveLength(8);
		// Again from one that asks already, and once the others are done.
		expect(looks.begin("10.0.0.1")).toBe(true);
		for (let i = 0; i < 500; i++) looks.alert("10.0.0.1", `ERR_${i}_${"x".repeat(500)}`);
		looks.alert("10.0.0.1", "__proto__");
		const { alerts } = looks.end("10.0.0.1") ?? { alerts: {} };
		expect(Object.keys(alerts)).toHaveLength(12);
		expect(Math.max(...Object.keys(alerts).map((name) => name.length))).toBeLessThanOrEqual(60);
		now += 60_000;
		expect(looks.begin("10.0.0.99")).toBe(true);
	});
});
