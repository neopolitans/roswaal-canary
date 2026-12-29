/** The examples' pictures, by folder name, the first being the tile's. Drawn by Roswaal. */

const at = (file: URL) => file.href;

export const EXAMPLE_PICTURES: Record<string, string[]> = {
	"quiet-shrine": [
		at(new URL("./examples/quiet-shrine.jpg", import.meta.url)),
		at(new URL("./examples/quiet-shrine-oil.jpg", import.meta.url)),
		at(new URL("./examples/quiet-shrine-rain.jpg", import.meta.url)),
	],
	"aemoria-low": [
		at(new URL("./examples/aemoria-low.jpg", import.meta.url)),
		at(new URL("./examples/aemoria-low-hands.jpg", import.meta.url)),
		at(new URL("./examples/aemoria-low-sea.jpg", import.meta.url)),
	],
	aemoria: [
		at(new URL("./examples/aemoria.jpg", import.meta.url)),
		at(new URL("./examples/aemoria-hands.jpg", import.meta.url)),
		at(new URL("./examples/aemoria-sea.jpg", import.meta.url)),
	],
	"cliffside-haven-sketches": [
		at(new URL("./examples/cliffside-haven-sketches.jpg", import.meta.url)),
		at(new URL("./examples/cliffside-haven-sketches-locked.jpg", import.meta.url)),
		at(new URL("./examples/cliffside-haven-sketches-lights.jpg", import.meta.url)),
	],
	// Not offered any more: the tile of a project that was started from it.
	"cliffside-haven": [at(new URL("./examples/cliffside-haven.jpg", import.meta.url))],
	demo: [at(new URL("./examples/demo.jpg", import.meta.url))],
	"lune-demo": [at(new URL("./examples/lune-demo.jpg", import.meta.url))],
};
