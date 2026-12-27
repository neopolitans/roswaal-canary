/**
 * Whether Roswaal's own objects are shown as what they are (Settings ›
 * Place Editor › Graphics › Roswaal objects): on by default. Off shows such a Folder as
 * the Folder it is.
 *
 * Kept here and told by the app as the setting changes, so the DataModel
 * tree and each Properties panel, a pinned window's too, ask without every
 * caller passing it down, and all follow the setting at once.
 */

import { useId, useSyncExternalStore } from "react";

import { classIconMarkup, classIconOf } from "../core/classIcons.js";
import { ROSWAAL_CLASSES } from "../core/rbx/roswaalObjects.js";

import { Logo, logoWidth } from "./logo.jsx";
import { readPreferences } from "./preferences.js";

/** Undefined until first asked for or told: read from the stored preferences then. */
let on: boolean | undefined;
const listeners = new Set<() => void>();

function current(): boolean {
	on ??= readPreferences().roswaalObjects;
	return on;
}

/** The setting as the app now has it. */
export function setRoswaalObjectsOn(next: boolean): void {
	if (current() === next) return;
	on = next;
	for (const listener of listeners) listener();
}

export function useRoswaalObjects(): boolean {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		current,
		// Drawn to a string, as the tests draw Properties: the setting as it is.
		current,
	);
}

/**
 * Whether a SketchbookEffect is drawn (Settings › Place Editor › Graphics ›
 * Sketchbook effect): its own setting, on by default, told and asked as the one above
 * is, so the 3D view follows it at once.
 */
let sketchbookOn: boolean | undefined;
const sketchbookListeners = new Set<() => void>();

function sketchbookCurrent(): boolean {
	sketchbookOn ??= readPreferences().sketchbookEffect;
	return sketchbookOn;
}

export function setSketchbookEffectOn(next: boolean): void {
	if (sketchbookCurrent() === next) return;
	sketchbookOn = next;
	for (const listener of sketchbookListeners) listener();
}

export function useSketchbookEffect(): boolean {
	return useSyncExternalStore(
		(listener) => {
			sketchbookListeners.add(listener);
			return () => sketchbookListeners.delete(listener);
		},
		sketchbookCurrent,
		sketchbookCurrent,
	);
}

/**
 * A Roswaal object's icon, in the square a class icon has, so a row's name
 * starts where the others' do. A graphical effect (`icon: "effect"` in its
 * class) wears Roswaal's class icon, drawn by its author: a rounded square
 * turned on its corner, with the mark at its foot, tinted as the engine's
 * lighting effects are. A material's settings within one (`icon:
 * "material"`) wear the icon drawn for them, tinted the same, and an
 * instance's own settings for one (`icon: "style"`) theirs, tinted as the
 * classes of the service they apply within. What Terrain's Clouds do
 * (`icon: "clouds"`) wears the icon drawn for it, tinted as the effects are.
 * A layer more of them (`icon: "cloud"`) wears the Clouds class's own icon, tinted as the
 * classes of the service it applies within. Rain and snow (`icon:
 * "weather"`) wear Material Symbols' rainy, and a look for Terrain's water
 * (`icon: "water"`) Material Symbols' water, tinted the same. Any other,
 * and a class this Roswaal does not know,
 * wears the mark alone, which is wide, so it is as wide as the square and
 * sits in its middle.
 */
export function RoswaalIcon({ size = 15, of }: { size?: number; of?: string }) {
	const known = of !== undefined && Object.hasOwn(ROSWAAL_CLASSES, of) ? ROSWAAL_CLASSES[of] : null;
	if (known?.icon === "effect") return <EffectIcon size={size} within={known.appliesWithin} />;
	if (known?.icon === "material") return <MaterialIcon size={size} within={known.appliesWithin} />;
	if (known?.icon === "style") return <StyleIcon size={size} within={known.appliesWithin} />;
	if (known?.icon === "clouds") return <CloudsIcon size={size} within={known.appliesWithin} />;
	if (known?.icon === "cloud") return <CloudIcon size={size} within={known.appliesWithin} />;
	if (known?.icon === "camera")
		return <CloudIcon size={size} within={known.appliesWithin} of="Camera" />;
	if (known?.icon === "mist")
		return <CloudIcon size={size} within={known.appliesWithin} of="Atmosphere" />;
	if (known?.icon === "weather") return <WeatherIcon size={size} within={known.appliesWithin} />;
	if (known?.icon === "water")
		return <CloudIcon size={size} within={known.appliesWithin} of="BuoyancySensor" />;
	let height = size;
	while (height > 1 && logoWidth(height) > size) height--;
	return (
		<span className="kind roswaal-object-icon" style={{ width: size, height: size }}>
			<Logo height={height} />
		</span>
	);
}

/** Material Symbols' rainy (Apache-2.0, as the class icons' glyphs are: ATTRIBUTIONS.md), outlined, in its 960 grid. */
const RAINY =
	"M558-83q-11 5-23.5 1T517-97l-69-138q-5-11-1.5-23.5T461-276q11-5 23.5-1t17.5 15l69 138q5 11 1.5 23.5T558-83Zm240-1q-11 5-23.5 1T757-98l-69-138q-5-11-1.5-23.5T701-277q11-5 23.5-1t17.5 15l69 138q5 11 1.5 23.5T798-84Zm-480 0q-11 5-23.5 1.5T277-97l-69-138q-5-11-1-23.5t15-17.5q11-5 23.5-1.5T263-263l69 139q5 11 1 23t-15 17Zm-28-256q-87 0-148.5-61.5T80-550q0-79 56.5-141T277-759q32-56 84.5-88.5T480-880q91 0 152.5 57.5T708-680q79 4 125.5 53.5T880-510q0 70-49.5 120T710-340H290Zm0-60h420q46 0 78-32.5t32-77.5q0-46-32-78t-78-32h-60v-30q0-71-49.5-120.5T480-820q-51 0-93.5 27.5T324-718l-8 18h-28q-62 2-105 45.5T140-550q0 62 44 106t106 44Zm190-210Z";

/** A WeatherEffect's icon: Material Symbols' rainy, in the colour of the classes of the service it works within. */
function WeatherIcon({ size, within }: { size: number; within: string }) {
	return (
		<svg
			className="icon class-icon roswaal-class-icon"
			data-purpose={classIconOf(within)?.purpose ?? "light"}
			viewBox="0 -960 960 960"
			width={size}
			height={size}
			fill="currentColor"
			aria-hidden
		>
			<path d={RAINY} />
		</svg>
	);
}

/**
 * The Clouds class's icon (Material Symbols' cloud, as the class catalogue
 * has it), in the colour of the classes of the service it works within.
 */
function CloudIcon({
	size,
	within,
	of = "Clouds",
}: {
	size: number;
	within: string;
	/** Another class whose icon it wears: a camera's look wears the Camera's, a mist Atmosphere's. */
	of?: string;
}) {
	// A mask is found by its id, and a list draws the same icon many times.
	const id = `rci${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	const body = classIconOf(of)?.body;
	return (
		<svg
			className="icon class-icon roswaal-class-icon"
			data-purpose={classIconOf(within)?.purpose ?? "light"}
			viewBox="0 -960 960 960"
			width={size}
			height={size}
			fill="currentColor"
			aria-hidden
			// Generated markup from our own data, never from a document or a place.
			// biome-ignore lint/security/noDangerouslySetInnerHtml: see above
			dangerouslySetInnerHTML={{ __html: body === undefined ? "" : classIconMarkup(body, id) }}
		/>
	);
}

/**
 * Roswaal's class icon for a graphical effect: assets/RoswaalClassIcon.svg,
 * its paths as drawn, in the colour of the classes of the service it works
 * within (Lighting's, as BloomEffect's).
 */
function EffectIcon({ size, within }: { size: number; within: string }) {
	// A clip is found by its id, and a list draws the same icon many times.
	const clip = `rci${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	return (
		<svg
			className="icon class-icon roswaal-class-icon"
			data-purpose={classIconOf(within)?.purpose ?? "light"}
			viewBox="0 0 512 512"
			width={size}
			height={size}
			fill="currentColor"
			fillRule="evenodd"
			aria-hidden
		>
			<g transform="matrix(0.541055,0.541055,-0.541055,0.541055,248.522,-27.3628)">
				<clipPath id={clip}>
					<path d="M268.772,-218.199L741.922,254.951L268.772,728.101L-204.378,254.951L268.772,-218.199ZM509.513,69.191L194.153,383.602L336.157,525.607L651.518,211.196L509.513,69.191Z" />
				</clipPath>
				<g clipPath={`url(#${clip})`}>
					<path d="M396.64,52.612C409.617,52.612 422.061,57.767 431.237,66.943C440.412,76.118 445.567,88.563 445.567,101.539L445.567,382.82C445.567,395.796 440.412,408.241 431.237,417.416C422.061,426.592 409.617,431.746 396.64,431.746L115.36,431.746C102.383,431.746 89.939,426.592 80.763,417.416C71.588,408.241 66.433,395.796 66.433,382.82L66.433,101.539C66.433,88.563 71.588,76.118 80.763,66.943C89.939,57.767 102.383,52.612 115.36,52.612L396.64,52.612ZM381.059,95.528L130.941,95.528C125.215,95.528 119.722,97.803 115.673,101.852C111.623,105.902 109.348,111.394 109.348,117.121L109.348,367.238C109.348,372.965 111.623,378.457 115.673,382.506C119.722,386.556 125.215,388.831 130.941,388.831L381.059,388.831C386.785,388.831 392.278,386.556 396.327,382.506C400.377,378.457 402.652,372.965 402.652,367.238L402.652,117.121C402.652,111.394 400.377,105.902 396.327,101.852C392.278,97.803 386.785,95.528 381.059,95.528Z" />
				</g>
			</g>
			{MARK_AT_FOOT}
		</svg>
	);
}

/** The mark as both class icons carry it, at their foot: the same path, placed the same. */
const MARK_AT_FOOT = (
	<g transform="matrix(0.697185,0,0,0.697185,322.692,383.841)">
		<g transform="matrix(1,0,0,1,-256,-256)">
			<g transform="matrix(0.98416,0,0,0.864893,-7.3658,-46.6692)">
				<path d="M189.163,482.595L189.163,493.302L23.698,493.302L23.698,239.887L52.952,206.598L189.163,206.598L189.163,442.217L204.247,442.217L285.774,291.846C289.005,285.886 294.72,282.257 300.874,282.257L368.057,282.257C375.155,245.138 404.221,217.304 438.956,217.304C479.001,217.304 511.512,254.299 511.512,299.865C511.512,345.432 479.001,382.426 438.956,382.426C405.851,382.426 377.895,357.143 369.2,322.635L310.775,322.635L229.249,473.006C226.017,478.966 220.303,482.595 214.149,482.595L189.163,482.595ZM438.956,252.837C416.146,252.837 397.627,273.909 397.627,299.865C397.627,325.821 416.146,346.894 438.956,346.894C461.766,346.894 480.285,325.821 480.285,299.865C480.285,273.909 461.766,252.837 438.956,252.837Z" />
			</g>
		</g>
	</g>
);

/**
 * Roswaal's icon for a material's settings in a graphical effect:
 * assets/Roswaal_SSRMaterial.svg, its paths as drawn (a frame holding two
 * squares of a checker and three lines of a sheen, cut away for the mark at
 * its foot), in the colour of the classes of the service it works within.
 */
function MaterialIcon({ size, within }: { size: number; within: string }) {
	// A clip is found by its id, and a list draws the same icon many times.
	const clip = `rmi${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	const sheen = [
		"matrix(0.714875,0.714875,-0.353553,0.353553,346.473,346.746)",
		"matrix(0.714875,0.714875,-0.353553,0.353553,380.916,381.189)",
		"matrix(0.714875,0.714875,-0.353553,0.353553,415.359,415.632)",
	];
	return (
		<svg
			className="icon class-icon roswaal-class-icon"
			data-purpose={classIconOf(within)?.purpose ?? "light"}
			viewBox="0 0 512 512"
			width={size}
			height={size}
			fill="currentColor"
			fillRule="evenodd"
			aria-hidden
		>
			{MARK_AT_FOOT}
			<clipPath id={clip}>
				<path d="M146.02,436.778L79.503,436.778L79.503,83.784L432.497,83.784L432.497,285.666C432.497,285.666 233.772,285.366 167.349,285.266C161.695,285.258 156.27,287.498 152.269,291.493C148.268,295.488 146.02,300.91 146.02,306.563L146.02,436.778Z" />
			</clipPath>
			<g clipPath={`url(#${clip})`}>
				<g transform="matrix(1,0,0,1,0,-25.1901)">
					<path d="M411.017,108.974C422.88,108.974 432.497,118.591 432.497,130.454L432.497,440.489C432.497,452.352 422.88,461.968 411.017,461.968L100.983,461.968C89.12,461.968 79.503,452.352 79.503,440.489L79.503,130.454C79.503,118.591 89.12,108.974 100.983,108.974L411.017,108.974ZM111.503,429.968L400.497,429.968L400.497,140.974L111.503,140.974L111.503,429.968Z" />
				</g>
				<rect x="106.397" y="109.504" width="149.603" height="149.603" />
				<g transform="matrix(1,0,0,1,150.778,150.778)">
					<rect x="106.397" y="109.504" width="149.603" height="149.603" />
				</g>
				{sheen.map((transform) => (
					<g key={transform} transform={transform}>
						<rect x="5.558" y="-512" width="24.09" height="1024" />
					</g>
				))}
			</g>
		</svg>
	);
}

/**
 * Roswaal's icon for an instance's own settings for a graphical effect:
 * assets/Roswaal_StyleIcon.svg, its paths as drawn (a page with its corner
 * turned, cut away for the mark at its foot), in the colour of the classes
 * of the service it works within (Workspace's, as a part's).
 */
function StyleIcon({ size, within }: { size: number; within: string }) {
	// A clip is found by its id, and a list draws the same icon many times.
	const clip = `rsi${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	return (
		<svg
			className="icon class-icon roswaal-class-icon"
			data-purpose={classIconOf(within)?.purpose ?? "world"}
			viewBox="0 0 512 512"
			width={size}
			height={size}
			fill="currentColor"
			fillRule="evenodd"
			aria-hidden
		>
			{MARK_AT_FOOT}
			<g transform="matrix(1.13194,0,0,1.13194,-33.7771,-45.0473)">
				<clipPath id={clip}>
					<path d="M146.02,436.778L79.503,436.778L79.503,83.784L432.497,83.784L432.497,285.666C432.497,285.666 228.649,285.359 164.863,285.262C159.868,285.255 155.075,287.234 151.54,290.763C148.006,294.292 146.02,299.082 146.02,304.077C146.02,344.679 146.02,436.778 146.02,436.778Z" />
				</clipPath>
				<g clipPath={`url(#${clip})`}>
					<g transform="matrix(2.02414,0,0,2.46643,-113.141,-187.882)">
						<path d="M256,109.504L256,259.107L106.397,259.107L106.397,152.036L158.273,109.477L256,109.504ZM163.374,119.297L118.275,157.043L157.756,157.076C159.245,157.078 160.674,156.593 161.728,155.729C162.782,154.865 163.374,153.693 163.374,152.47L163.374,119.297Z" />
					</g>
				</g>
			</g>
		</svg>
	);
}

/**
 * Roswaal's icon for what Terrain's Clouds do: assets/Roswaal_CloudEffect.svg,
 * its paths as drawn (a cloud before another, cut away for the mark at its
 * foot), in the colour of the classes of the service it works within.
 */
function CloudsIcon({ size, within }: { size: number; within: string }) {
	// A clip is found by its id, and a list draws the same icon many times.
	const clip = `rki${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	return (
		<svg
			className="icon class-icon roswaal-class-icon"
			data-purpose={classIconOf(within)?.purpose ?? "light"}
			viewBox="0 0 512 512"
			width={size}
			height={size}
			fill="currentColor"
			fillRule="evenodd"
			aria-hidden
		>
			{MARK_AT_FOOT}
			<clipPath id={clip}>
				<path d="M131.509,449.36L14.459,449.36L14.459,49.792L501.171,49.792L501.171,278.31C501.171,278.31 231.541,277.953 152.834,277.849C147.181,277.842 141.756,280.082 137.756,284.077C133.756,288.072 131.509,293.493 131.509,299.147L131.509,449.36Z" />
			</clipPath>
			<g clipPath={`url(#${clip})`}>
				<g transform="matrix(1.21502,0,0,1.48899,8.1792,-110.297)">
					<path d="M109.856,178.624C110.325,142.739 152.314,113.706 203.965,113.706C255.907,113.706 298.078,143.067 298.078,179.232C350.02,179.232 392.191,208.593 392.191,244.758C392.191,253.288 390.743,261.439 388.531,268.916C381.411,293.171 354.834,310.276 324.269,310.276C262.153,310.284 146.246,310.284 83.493,310.284C52.471,310.284 25.624,292.677 18.95,267.955C17,260.743 15.739,252.924 15.739,244.758C15.739,209.84 55.051,181.265 104.515,179.336C135.347,187.11 173.269,211.147 188.974,236.951C183.638,204.755 150.433,179.737 109.856,178.624Z" />
				</g>
			</g>
		</svg>
	);
}
