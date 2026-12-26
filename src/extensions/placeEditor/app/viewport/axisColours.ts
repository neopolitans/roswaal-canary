/**
 * The colours of X, Y and Z for what is drawn along them outside the tools'
 * handles: the alignment grid's axis lines and an isolated piece's sizes.
 * Settings' Gizmo colours, read as they are drawn, so another palette shows
 * at the next frame.
 */

import { type GizmoRgb, gizmoCss, paletteAxes, shownGizmos } from "../../gizmoColours.js";

export const axisColours = (): readonly GizmoRgb[] => paletteAxes(shownGizmos());

/** An axis's colour as CSS writes it. */
export const axisCss = (axis: number): string => gizmoCss(axisColours()[axis]);
