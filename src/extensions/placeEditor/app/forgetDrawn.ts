/**
 * A project is where another was that is gone, such as one deleted and a new
 * one of its name. What the page and the browser keep of drawings goes by the
 * project's root and the place's file, and would lie in the new one's place.
 */

import { forgetTold } from "./second/toldName.js";
import { forgetSculptures } from "./shapes/keeping.js";
import { forgetBooks } from "./sketches/book.js";

export async function forgetDrawn(root: string): Promise<void> {
	forgetTold(root);
	await Promise.all([forgetBooks(root), forgetSculptures(root)]);
}
