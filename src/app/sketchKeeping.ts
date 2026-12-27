/** What is sketched and not written into the project yet, for what is about to read it from there: an export. */

let keeper: (() => Promise<void>) | null = null;
/** Whoever has the sketches open says how they are written. */
export function onKeepSketches(keep: () => Promise<void>): void {
	keeper = keep;
}
/** Written, or tried: a sketch that cannot be says so where it is drawn. */
export const keepSketches = async (): Promise<void> => keeper?.();
