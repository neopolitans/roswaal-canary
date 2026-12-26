import { vi } from "vitest";

/**
 * `draw` with the page's clock held where it is: what moves by itself, as
 * clouds do, is drawn at the very moment asked for, however long the machine
 * takes over the frames. On the running clock a test PC busy with other
 * drawing took a picture 55 to 161 ms late, and clouds asked for a 60th of a
 * second apart had drifted as far as in a tenth.
 */
export async function heldClock<T>(draw: () => Promise<T>): Promise<T> {
	const now = performance.now();
	const held = vi.spyOn(performance, "now").mockReturnValue(now);
	try {
		return await draw();
	} finally {
		held.mockRestore();
	}
}
