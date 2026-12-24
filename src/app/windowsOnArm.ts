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
