/**
 * What gives a place its mood, each an instance of its own: asked for by what
 * it does, and shown in Properties, put in the place first where there is none.
 */

import { actions } from "./action.js";

export const SCENE = actions("place", {
	light: {
		name: "Time of Day and Light",
		icon: "star",
		words: ["lighting", "sun", "morning", "night", "shadows", "clock time", "ambient"],
		keys: [],
	},
	haze: { name: "Fog and Haze", icon: "vpGlobe", words: ["atmosphere", "mist"], keys: [] },
	sky: { name: "Sky", icon: "vpGlobe", words: ["skybox", "stars", "moon"], keys: [] },
	clouds: { name: "Clouds", icon: "vpGlobe", words: ["overcast", "cover"], keys: [] },
	weather: {
		name: "Rain and Snow",
		icon: "sketchWash",
		words: ["weather", "storm", "puddles", "WeatherEffect"],
		keys: [],
	},
	water: {
		name: "Water and Land",
		icon: "sketchWash",
		words: ["terrain", "sea", "waves"],
		keys: [],
	},
	sketchbook: {
		name: "Sketchbook Look",
		icon: "sketch",
		words: ["cel", "outline", "ink", "oil", "painterly", "SketchbookEffect"],
		keys: [],
	},
	glow: { name: "Glow", icon: "star", words: ["bloom"], keys: [] },
	rays: { name: "Sun Rays", icon: "star", words: ["god rays", "shafts"], keys: [] },
	grade: {
		name: "Colour Grading",
		icon: "palette",
		words: ["colour correction", "tint"],
		keys: [],
	},
	depth: { name: "Depth of Field", icon: "locate", words: ["blur", "bokeh"], keys: [] },
});

/** The class each is, and what it goes in where the place has none. */
export const SCENE_CLASS: Readonly<Record<keyof typeof SCENE, readonly [string, string]>> = {
	light: ["Lighting", ""],
	haze: ["Atmosphere", "Lighting"],
	sky: ["Sky", "Lighting"],
	clouds: ["Clouds", "Terrain"],
	weather: ["WeatherEffect", "Lighting"],
	water: ["Terrain", "Workspace"],
	sketchbook: ["SketchbookEffect", "Lighting"],
	glow: ["BloomEffect", "Lighting"],
	rays: ["SunRaysEffect", "Lighting"],
	grade: ["ColorCorrectionEffect", "Lighting"],
	depth: ["DepthOfFieldEffect", "Lighting"],
};
