/**
 * When a start may load the place's assets: once the view's shaders are
 * built, or once their build has stopped getting anywhere.
 *
 * Compiling shaders while assets decode froze an A12X iPad at 72 of 122
 * assets (canary.259, 6 Dec 2026), so a start loads its assets after its
 * shaders. A build that is stuck must not hold the place's textures back for
 * ever, so it waited at most a fixed time -- but a build that is only slow
 * was cut short the same way: Cliffside Haven's first start on an M2 iPad
 * after an update, Safari's shader cache cold, was still finishing pipelines
 * when the twenty seconds ran out, loaded its assets over them, and froze
 * (1.1.0-rc.18, 22 Dec 2026). So the wait is measured from the last pipeline
 * or asset the view reported ready, not from the start: while the build goes
 * on, the assets wait.
 */

/** How often the build's progress is looked at, ms. */
const LOOK_MS = 500;

/**
 * Resolves once `ready` settles, or once `quietMs` have passed since
 * `progressAt()` last moved on (by `now()`, ms). Never rejects.
 */
export function shadersFirst(
	ready: Promise<unknown>,
	progressAt: () => number,
	quietMs: number,
	now: () => number = () => performance.now(),
	wait: (run: () => void, ms: number) => unknown = (run, ms) => setTimeout(run, ms),
): Promise<void> {
	return new Promise<void>((resolve) => {
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			resolve();
		};
		ready.then(finish, finish);
		const look = () => {
			if (done) return;
			if (now() - progressAt() >= quietMs) finish();
			else wait(look, LOOK_MS);
		};
		wait(look, LOOK_MS);
	});
}
