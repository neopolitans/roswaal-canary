/**
 * The images a new Studio place's Sky names: Roblox's own, by asset id. A
 * place made in Studio, or from `blankPlace`, carries them. Without Sign in
 * with Roblox they are not downloaded: the sky made here stands in for its
 * six faces, and none of them is counted as missing.
 */

export const DEFAULT_SKY = {
	Bk: "6444884337",
	Dn: "6444884785",
	Ft: "6444884337",
	Lf: "6444884337",
	Rt: "6444884337",
	Up: "6412503613",
	Sun: "6196665106",
	Moon: "6444320592",
} as const;

const ids: ReadonlySet<string> = new Set(Object.values(DEFAULT_SKY));

/** Whether `asset` is one of the default Sky's images. */
export function isDefaultSkyImage(asset: string): boolean {
	return ids.has(asset);
}
