/** Settings' say in how a place is drawn, as the 3D view takes it: the editor's, and a second view's of its own. */

import type { ViewportOptions } from "./app/viewport/controller.js";
import type { GizmoPalette } from "./gizmoColours.js";
import {
	antialiasSetting,
	gizmoScale,
	OUTLINE_WIDTHS,
	type PlaceEditorSettings,
} from "./settings.js";

export function viewOptionsOf(
	scene: PlaceEditorSettings,
	gizmos: GizmoPalette,
	editable: boolean,
): ViewportOptions {
	return {
		renderer: scene.renderer,
		outlineWidth: OUTLINE_WIDTHS[scene.outlineWidth],
		outlineMode: scene.outlineMode,
		hideBehind: !scene.outlineThrough,
		glassHides: scene.glassHides,
		postEffects: scene.postEffects,
		editable,
		frameRate:
			scene.frameRate === "vsync" || scene.frameRate === "unlimited" || scene.frameRate === "steady"
				? scene.frameRate
				: Number(scene.frameRate),
		altClickSteps: scene.altClickSteps,
		gizmoSize: gizmoScale(scene.gizmoSize),
		gizmoColours: gizmos,
		keepPivotEdit: scene.keepPivotEdit === true,
		fitTerrain: scene.fitTerrain !== false,
		renderScale:
			scene.renderScale === undefined || scene.renderScale === "native"
				? "native"
				: scene.renderScale === "dynamic"
					? "dynamic"
					: Number(scene.renderScale) / 100,
		upscale: scene.upscale === "still" || scene.upscale === "always" ? scene.upscale : "off",
		antialias: antialiasSetting(scene.antialiasing),
		dynamicOptimization: scene.dynamicOptimization === true,
		motionResolution: scene.motionResolution === true,
		// Automatic until 1.1.0-canary.120, which reads as Full: see lampMode.
		lampResolution:
			scene.lampResolution === "half" || scene.lampResolution === "quarter"
				? scene.lampResolution
				: "full",
		lightGrid: scene.lightGrid ?? "auto",
		bloomResolution: scene.bloomResolution ?? "auto",
		shadowMapSize:
			scene.shadowMapSize === undefined || scene.shadowMapSize === "auto"
				? "auto"
				: Number(scene.shadowMapSize),
		textureResolution: scene.textureResolution ?? "full",
		textureCompression: scene.textureCompression ?? "auto",
		depthPath: scene.depthPath ?? "auto",
		skyResolution: scene.skyResolution ?? "full",
		sunShadowResolution: scene.sunShadowResolution ?? "full",
		skyMapPrecision: scene.skyMapPrecision ?? "auto",
		ambientLighting: scene.ambientLighting ?? "auto",
		skyReach: scene.skyReach ?? "auto",
		reflectionUpdates: scene.reflectionUpdates ?? "auto",
		stillFrames: scene.stillFrames ?? "auto",
		particleResolution: scene.particleResolution ?? "full",
		quality:
			scene.quality === "auto" || scene.quality === undefined ? "auto" : Number(scene.quality),
	};
}
