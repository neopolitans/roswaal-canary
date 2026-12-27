/**
 * The number properties Properties draws as sliders, and the range each one's
 * field fills across. Our own table: creator-docs give no ranges a program can
 * read, and the few they give in prose do not agree with one another, so these
 * are the limits Studio holds a value to, or the span most places use.
 *
 * A hard range is a limit: a drag stops at its ends and a typed value is held
 * to it, as Studio holds Transparency to 0 to 1. A soft one is only the usual
 * span: a drag stops at its ends, but a typed value past them is kept, and the
 * field shows it full with a notch at the end.
 */

import { isSubclassOf } from "../core/roblox.js";

export interface SliderRange {
	min: number;
	max: number;
	/** The usual span rather than a limit: a typed value past it is kept. */
	soft: boolean;
	/** Evenly by how many times larger, and not by how much: a size, which goes from fine to very wide. */
	times?: boolean;
}

const UNIT: SliderRange = { min: 0, max: 1, soft: false };
const ANGLE: SliderRange = { min: 0, max: 180, soft: false };
/** A light's Range: Studio holds it to 60 studs. */
const REACH: SliderRange = { min: 0, max: 60, soft: false };
const BRIGHTNESS: SliderRange = { min: 0, max: 10, soft: true };

/**
 * Each by the class that declares the property, so every class that derives
 * from it has the range too: a MeshPart's or a WedgePart's Transparency is
 * BasePart's, a SpotLight's Range is Light's.
 */
const RANGES: readonly (readonly [className: string, property: string, range: SliderRange])[] = [
	["BasePart", "Transparency", UNIT],
	["BasePart", "Reflectance", UNIT],
	["Decal", "Transparency", UNIT],
	["Atmosphere", "Density", UNIT],
	["Atmosphere", "Offset", UNIT],
	["Atmosphere", "Haze", { min: 0, max: 10, soft: true }],
	["Atmosphere", "Glare", { min: 0, max: 10, soft: true }],
	["Lighting", "Brightness", BRIGHTNESS],
	["Lighting", "ShadowSoftness", UNIT],
	["Lighting", "EnvironmentDiffuseScale", UNIT],
	["Lighting", "EnvironmentSpecularScale", UNIT],
	["Light", "Brightness", BRIGHTNESS],
	["Light", "Range", REACH],
	["SpotLight", "Angle", ANGLE],
	["SurfaceLight", "Angle", ANGLE],
	// From a tenth of its size to ten times it, 1 in the middle.
	["Model", "Scale", { min: 0.1, max: 10, soft: true, times: true }],
	["Clouds", "Cover", UNIT],
	["Clouds", "Density", UNIT],
	["Terrain", "WaterTransparency", UNIT],
	["Terrain", "WaterReflectance", UNIT],
	["Terrain", "WaterWaveSize", UNIT],
	["Terrain", "WaterWaveSpeed", { min: 0, max: 100, soft: false }],
	["Terrain", "GrassLength", { min: 0.1, max: 1, soft: false }],
	["BloomEffect", "Intensity", { min: 0, max: 1, soft: true }],
	["BloomEffect", "Size", { min: 0, max: 56, soft: true }],
	["BloomEffect", "Threshold", { min: 0, max: 4, soft: true }],
];

/** The range `property` of `className` fills across, or null for a number that is not a slider. */
export function sliderRange(className: string, property: string): SliderRange | null {
	for (const [owner, name, range] of RANGES)
		if (name === property && isSubclassOf(className, owner)) return range;
	return null;
}

/** The round steps Ctrl holds a drag to: tenths across 0 to 1, fives across an angle, ones otherwise. */
export function snapStep(range: SliderRange, at = range.max): number {
	if (range.times) return at < 1 ? 0.1 : at < 10 ? 0.5 : at < 50 ? 1 : 10;
	const span = range.max - range.min;
	return span <= 1 ? 0.1 : span >= 180 ? 5 : 1;
}

/** One that goes by times goes to a figure a person would type: 0.16, 2.35, 12.4. */
const figure = (at: number) => (at < 1 ? 0.01 : at < 5 ? 0.05 : 0.1);

/** Decimals a value is shown to while it is dragged at full speed: two for a small span, none for a wide one. */
export function restDecimals(range: SliderRange, at = range.min): number {
	if (range.times) return at < 5 ? 2 : 1;
	const span = range.max - range.min;
	return span <= 4 ? 2 : span <= 10 ? 1 : 0;
}

/** What an arrow key adds or takes away: the last decimal shown. */
export function nudgeStep(range: SliderRange, at = range.max): number {
	if (range.times) return figure(at);
	return 10 ** -restDecimals(range);
}

/** A typed value as it is written: held to a hard range, kept as it is past a soft one. */
export function typedValue(range: SliderRange, n: number): number {
	return range.soft ? n : Math.min(range.max, Math.max(range.min, n));
}

/**
 * The ends a drag or a key press is held to, from `start`: the range, widened
 * to take in a value already past a soft range's end, so that taking hold of
 * one never makes it jump back inside.
 */
export function dragLimits(range: SliderRange, start: number): { lo: number; hi: number } {
	if (!range.soft) return { lo: range.min, hi: range.max };
	return { lo: Math.min(range.min, start), hi: Math.max(range.max, start) };
}

/** How full the field is drawn for `value`, from 0 to 1. */
export function fillOf(range: SliderRange, value: number): number {
	const f = range.times
		? Math.log(value / range.min) / Math.log(range.max / range.min)
		: (value - range.min) / (range.max - range.min);
	return Math.min(1, Math.max(0, f));
}

/** `value` moved by `by` of the field's length, unrounded. */
export function slidBy(range: SliderRange, value: number, by: number): number {
	return range.times ? value * (range.max / range.min) ** by : value + by * (range.max - range.min);
}

/** A value as a drag at full speed leaves it: to the decimals shown, or to a figure. */
export function restValue(range: SliderRange, v: number): number {
	const step = range.times ? figure(v) : 10 ** -restDecimals(range);
	return Number((Math.round(v / step) * step).toFixed(4));
}
