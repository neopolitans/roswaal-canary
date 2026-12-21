/** The examples' pictures, by folder name, the first being the tile's. Drawn by Roswaal. */

const at = (file: URL) => file.href;

export const EXAMPLE_PICTURES: Record<string, string[]> = {
	"cliffside-haven": [
		at(new URL("./examples/cliffside-haven.jpg", import.meta.url)),
		at(new URL("./examples/cliffside-haven-oil.jpg", import.meta.url)),
		at(new URL("./examples/cliffside-haven-rain.jpg", import.meta.url)),
	],
	demo: [at(new URL("./examples/demo.jpg", import.meta.url))],
	"lune-demo": [at(new URL("./examples/lune-demo.jpg", import.meta.url))],
};
