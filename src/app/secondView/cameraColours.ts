/**
 * What tells one camera from another: a number, and a colour that goes with it
 * and never says it alone. Both windows go by the number.
 *
 * The six are at least 20 apart in CIEDE2000, as normal sight and each colour
 * blindness see them, and well off the axes' red, green and blue and the
 * selection's; dark figures read on each. tests/cameracolours.test.ts measures it.
 */

export const CAMERA_COLOURS = [
	"#b388ff",
	"#ffd400",
	"#389485",
	"#cc6600",
	"#00ffff",
	"#e8f6cb",
] as const;
/** The figures on them, and the editor's own camera, which has no number and another shape. */
export const CAMERA_INK = "#0c0f14";
export const EDITOR_COLOUR = "#ffffff";

/** Of the camera `n`, from 1; the editor's for none. */
export const cameraColour = (n: number | null): string =>
	n === null ? EDITOR_COLOUR : CAMERA_COLOURS[(n - 1) % CAMERA_COLOURS.length];
export const cameraName = (n: number | null): string => (n === null ? "Editor" : `Camera ${n}`);

/** How long a camera's number waits for it after it has gone: a tablet put down is back in a while. */
export const NUMBER_WAITS = 90_000;

/** Which number each second view has. */
export class CameraNumbers {
	private readonly had = new Map<string, { n: number; gone: number | null }>();

	/** `view`'s: the one it had, or the least that nobody has. */
	of(view: string, now: number): number {
		for (const [id, { gone }] of this.had)
			if (id !== view && gone !== null && now - gone > NUMBER_WAITS) this.had.delete(id);
		const own = this.had.get(view);
		if (own) {
			own.gone = null;
			return own.n;
		}
		const taken = new Set([...this.had.values()].map(({ n }) => n));
		let n = 1;
		while (taken.has(n)) n++;
		this.had.set(view, { n, gone: null });
		return n;
	}
	left(view: string, now: number): void {
		const own = this.had.get(view);
		if (own) own.gone = now;
	}
}
