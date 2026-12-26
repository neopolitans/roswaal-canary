/** The examples' pictures, by folder name, the first being the tile's. Drawn by Roswaal. */

const at = (file: URL) => file.href;

export const EXAMPLE_PICTURES: Record<string, string[]> = {
	"quiet-temple": [
		at(new URL("./examples/quiet-temple.jpg", import.meta.url)),
		at(new URL("./examples/quiet-temple-oil.jpg", import.meta.url)),
		at(new URL("./examples/quiet-temple-rain.jpg", import.meta.url)),
	],
	// Not offered any more: the tile of a project that was started from it.
	"cliffside-haven": [at(new URL("./examples/cliffside-haven.jpg", import.meta.url))],
	demo: [at(new URL("./examples/demo.jpg", import.meta.url))],
	"lune-demo": [at(new URL("./examples/lune-demo.jpg", import.meta.url))],
};
