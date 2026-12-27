/** Whether lines go through water to what is under it: for Shapes and Sketches alike, and kept in this browser. */

const KEY = "roswaal.water.through";
let through: boolean | null = null;

/** Water's surface is what a line lies on, but where this says otherwise. */
export function throughWater(): boolean {
	if (through === null)
		try {
			through = localStorage.getItem(KEY) === "on";
		} catch {
			through = false;
		}
	return through;
}
export function setThroughWater(on: boolean): void {
	through = on;
	try {
		localStorage.setItem(KEY, on ? "on" : "off");
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}
