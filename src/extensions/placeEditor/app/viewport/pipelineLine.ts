/**
 * A device whose pipelines are compiled one at a time, a moment after each
 * that took long: every createRenderPipelineAsync and
 * createComputePipelineAsync waits for the one asked for before it.
 *
 * For an Apple GPU. Safari compiles a pipeline in its GPU process, and the
 * page waits on that process for its frames: a dozen asked for together
 * stopped the whole page, not the view alone. On an M2 iPad, a first start
 * at Automatic's Level 10 stopped it for about 15 seconds, and choosing
 * Level 25 with Safari's cache cleared froze it outright (1.1.0-rc.19, 22
 * Dec 2026), as the A12X had at canary.259. The view asks for its
 * pipelines from some forty places; lined up here, none of them can ask
 * for them side by side, and the frames go on between them.
 *
 * And for a second view (`second/`), a few lines side by side. Where the
 * browser has none of its pipelines yet it compiles a hundred on every core
 * there is, 15 s of the processor's time, and the editor's frames, which the
 * same process draws, waited behind them (27 Dec 2026).
 */

import type { ShaderCount } from "./shaderCount.js";

/** A pipeline under this was the browser's own cache: no pause after it. */
const QUICK_MS = 50;

/** How many lines a second view has on a computer with so many cores: a quarter of them, and six at most. With two on four processors the editor's page was ready to draw and had to wait for one of them, up to 0.7 s. */
export const secondLines = (cores = globalThis.navigator?.hardwareConcurrency ?? 4): number =>
	Math.min(6, Math.max(1, Math.floor(cores / 4)));

/** `lines`: how many are compiled side by side, each asked for in the line with the fewest before it. `count`: told of each as it is asked for. */
export function linedDevice(
	device: GPUDevice,
	pauseMs: number,
	lines = 1,
	count?: ShaderCount,
): GPUDevice {
	const all = Array.from({ length: Math.max(1, lines) }, () => ({
		last: Promise.resolve() as Promise<unknown>,
		waiting: 0,
	}));
	const inLine = <T>(make: () => Promise<T>): Promise<T> => {
		const line = all.reduce((least, one) => (one.waiting < least.waiting ? one : least));
		line.waiting++;
		let took = 0;
		const job = line.last.then(async () => {
			const start = performance.now();
			try {
				return await make();
			} finally {
				took = performance.now() - start;
				line.waiting--;
			}
		});
		const next = () =>
			took < QUICK_MS ? undefined : new Promise<void>((wait) => setTimeout(wait, pauseMs));
		line.last = job.then(next, next);
		return job;
	};
	const render = device.createRenderPipelineAsync.bind(device);
	const compute = device.createComputePipelineAsync.bind(device);
	const rendered = (desc: GPURenderPipelineDescriptor) => inLine(() => render(desc));
	const computed = (desc: GPUComputePipelineDescriptor) => inLine(() => compute(desc));
	const lined = {
		createRenderPipelineAsync: count ? count.counted(rendered) : rendered,
		createComputePipelineAsync: count ? count.counted(computed) : computed,
	};
	const bound = new Map<PropertyKey, unknown>();
	return new Proxy(device, {
		get(target, key) {
			if (key in lined) return lined[key as keyof typeof lined];
			const value = Reflect.get(target, key, target);
			if (typeof value !== "function") return value;
			let fn = bound.get(key);
			if (!fn) bound.set(key, (fn = value.bind(target)));
			return fn;
		},
	});
}
