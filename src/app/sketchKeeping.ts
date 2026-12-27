/**
 * The sketches of the places that are open, for what is no part of the view
 * they are drawn in: an export, a model saved with its notes, and one put in
 * that has some.
 */

export interface SketchKeeper {
	/** What is drawn and not written into the project yet, written: or tried, and a sketch that cannot be says so where it is drawn. */
	keep(): Promise<void>;
	/** None of any sketch is shown. */
	hidden(): boolean;
	/**
	 * `text`, a sketch's file, goes on in that of the place or model `file`,
	 * and goes and comes again with the step of the place that `by` made.
	 * Answers how many lines that is.
	 */
	take(project: string, file: string, text: string, by: string): number;
}

let keeper: SketchKeeper | null = null;
/** Whoever has the sketches open. */
export function setSketchKeeper(to: SketchKeeper): void {
	keeper = to;
}
export const keepSketches = async (): Promise<void> => keeper?.keep();
export const sketchKeeper = (): SketchKeeper | null => keeper;
