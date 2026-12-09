/**
 * Whether the page is on a touch screen: a tablet or a phone, whose main
 * pointer is a finger (`pointer: coarse`). The renderer's Automatic choices
 * are lighter on one, where memory is shared with everything else and the
 * GPU is smaller: the material textures' size, Sky shadow precision, the
 * first quality level, still frames, shader builds. Not the app's layout
 * question, which asks `hover: none` too (see panels.ts). False outside a
 * page.
 */
export function touchScreen(): boolean {
	return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}

/** The device memory, in GB, at or under which a device counts as short of it: see lowMemory. */
export const LOW_MEMORY_GB = 4;

/**
 * Whether the device says it has little memory: 4 GB or less, which the
 * GPU shares with everything else (a Chromebook, a low-end laptop).
 * Chromium's navigator.deviceMemory, rounded and capped at 8 by the
 * browser; Safari and Firefox do not say, and then this is false. For
 * Automatic's lighter choices where the pointer alone does not tell.
 */
export function lowMemory(
	gb: unknown = (globalThis.navigator as { deviceMemory?: unknown } | undefined)?.deviceMemory,
): boolean {
	return typeof gb === "number" && gb > 0 && gb <= LOW_MEMORY_GB;
}
