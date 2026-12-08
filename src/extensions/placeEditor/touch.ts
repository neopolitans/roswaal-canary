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
