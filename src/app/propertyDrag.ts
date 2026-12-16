/**
 * What a drag out of Properties carries: the instance, and the property or
 * attribute. In a module of its own so what reads it (the code editor's drop,
 * the Variables panel, the site's tour) need not load the place browser.
 */
export const PROPERTY_DRAG = "application/x-roswaal-property";

export interface PropertyDrag {
	path: string[];
	/** The instance's class, for the member's type on the node it makes. */
	className?: string;
	property?: string;
	attribute?: string;
}

/**
 * What a press holds a Properties row still on, so the row is not dragged:
 * a field, whose text a press selects, and a slider, which a press scrubs.
 */
export const HOLDS_ROW_STILL = 'input, select, textarea, [role="slider"]';

/** Whether a press on `target` holds its row still. */
export function holdsRowStill(target: { closest(selectors: string): unknown } | null): boolean {
	return Boolean(target?.closest(HOLDS_ROW_STILL));
}
