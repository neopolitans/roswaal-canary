/**
 * Roswaal's version numbers, read and compared.
 *
 * Semver, with two kinds of prerelease: a canary build and a release
 * candidate. `1.1.0` is a stable release; `1.1.0-canary.3` is the third canary
 * build on the way to it, and `1.1.0-rc.1` the first release candidate, after
 * every canary build and before the release (semver's order too, as "canary"
 * sorts before "rc"). Every surface that orders, groups or links versions goes
 * through here, so `1.1.0-canary.10` cannot be read as `1.1.0` by one of them
 * and as a later release by another.
 */

export interface Version {
	major: number;
	minor: number;
	patch: number;
	/** The canary build's number; absent on a release candidate and a stable release. */
	canary?: number;
	/** The release candidate's number; absent on a canary build and a stable release. */
	rc?: number;
}

const FORM = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(canary|rc)\.([1-9]\d*))?$/;

/** The version a string names, or undefined when it is not one of Roswaal's. */
export function parseVersion(text: string): Version | undefined {
	const m = FORM.exec(text);
	if (!m) return undefined;
	const version: Version = { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
	if (m[4] === "canary") version.canary = Number(m[5]);
	else if (m[4] === "rc") version.rc = Number(m[5]);
	return version;
}

function mustParse(text: string): Version {
	const version = parseVersion(text);
	if (!version)
		throw new Error(`"${text}" is not a version: expected 1.2.3, 1.2.3-canary.4 or 1.2.3-rc.1.`);
	return version;
}

/** Where a version stands on the way to its release: canary builds, then candidates, then the release. */
function stage(v: Version): [number, number] {
	if (v.canary !== undefined) return [0, v.canary];
	if (v.rc !== undefined) return [1, v.rc];
	return [2, 0];
}

/**
 * Negative when `a` came first, positive when `b` did, zero when they are the
 * same. Canary builds come before the release candidates, and both before the
 * release they lead to.
 */
export function compareVersions(a: string, b: string): number {
	const x = mustParse(a);
	const y = mustParse(b);
	const [xs, xn] = stage(x);
	const [ys, yn] = stage(y);
	return x.major - y.major || x.minor - y.minor || x.patch - y.patch || xs - ys || xn - yn || 0;
}

/** True when `a` is a later version than `b`. */
export function isNewer(a: string, b: string): boolean {
	return compareVersions(a, b) > 0;
}

/** `1.1` for 1.1.0, 1.1.2 and 1.1.0-canary.3: the minor version a release belongs to. */
export function minorOf(version: string): string {
	const { major, minor } = mustParse(version);
	return `${major}.${minor}`;
}

/** Whether a version is a canary build, not a release candidate or a stable release. */
export function isCanary(version: string): boolean {
	return mustParse(version).canary !== undefined;
}

/** Whether a version is a release candidate. */
export function isReleaseCandidate(version: string): boolean {
	return mustParse(version).rc !== undefined;
}

/** Whether a version leads to a release, as a canary build or a release candidate, rather than being one. */
export function isPrerelease(version: string): boolean {
	const v = mustParse(version);
	return v.canary !== undefined || v.rc !== undefined;
}

/** The stable release a version is, or leads to: `1.1.0` for 1.1.0-canary.3 and 1.1.0-rc.1. */
export function releaseOf(version: string): string {
	const { major, minor, patch } = mustParse(version);
	return `${major}.${minor}.${patch}`;
}
