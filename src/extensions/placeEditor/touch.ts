/**
 * Whether the page is on a touch screen: a tablet or a phone, whose main
 * pointer is a finger (`pointer: coarse`). The renderer's Automatic choices
 * are lighter on one, where memory is shared with everything else and the
 * GPU is smaller: the material textures' size, Shadow map precision, the
 * first quality level, still frames, shader builds. Not the app's layout
 * question, which asks `hover: none` too (see panels.ts). False outside a
 * page.
 */
export function touchScreen(): boolean {
	return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}

/** The device memory, in GB, at or under which a device counts as short of it: see lowMemory. */
export const LOW_MEMORY_GB = 4;

/**
 * Whether the device says it has little memory: 4 GB or less, which the
 * GPU shares with everything else (a Chromebook, a low-end laptop).
 * Chromium's navigator.deviceMemory, rounded and capped at 8 by the
 * browser; Safari and Firefox do not say, and then this is false. For
 * Automatic's lighter choices where the pointer alone does not tell.
 */
export function lowMemory(
	gb: unknown = (globalThis.navigator as { deviceMemory?: unknown } | undefined)?.deviceMemory,
): boolean {
	return typeof gb === "number" && gb > 0 && gb <= LOW_MEMORY_GB;
}

const ARM_KEY = "roswaal.device.arm";
let arm: boolean | null = null;

/**
 * Whether this is a Windows laptop on Arm (a Snapdragon), whose browsers draw
 * with WebGL2 and whose GPU is bound by its pixels: Cliffside Haven at Level
 * 21 drew 33 frames a second at Native and a steady 60 at 40% of it across
 * (24 Dec 2026). As learnWindowsOnArm last found it: false until then.
 */
export function windowsOnArm(): boolean {
	if (arm === null) {
		try {
			arm = localStorage.getItem(ARM_KEY) === "1";
		} catch {
			arm = false;
		}
	}
	return arm;
}

interface AgentData {
	platform?: string;
	getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>;
}

/**
 * Asks the browser what processor this is, which it answers only later, and
 * keeps it for the next visit. Its user agent says x64 either way. True where
 * `windowsOnArm` now answers otherwise.
 */
export async function learnWindowsOnArm(
	agent = (globalThis.navigator as { userAgentData?: AgentData } | undefined)?.userAgentData,
): Promise<boolean> {
	if (agent?.platform !== "Windows" || !agent.getHighEntropyValues) return false;
	const was = windowsOnArm();
	try {
		arm = (await agent.getHighEntropyValues(["architecture"])).architecture === "arm";
	} catch {
		return false;
	}
	if (arm === was) return false;
	try {
		if (arm) localStorage.setItem(ARM_KEY, "1");
		else localStorage.removeItem(ARM_KEY);
	} catch {
		// Storage that refuses: asked again next time.
	}
	return true;
}
