/**
 * Dawn's GPU for a test, as `webgpu`'s `create` makes it.
 *
 * Its Direct3D 12 backend compiles shaders with DXC, `dxcompiler.dll`, which
 * the package ships unsigned. A Windows set to refuse unsigned code (Smart
 * App Control) blocks it, and every device request then fails: Dawn says
 * "DynamicLib.Open: dxcompiler.dll Windows Error: 87" (18 Dec 2026). There,
 * Dawn is made with DXC off, compiling with FXC (`d3dcompiler_47.dll`, which
 * is signed) instead; shader-f16 then may not be offered, and the tests that
 * need it skip as they do on any adapter without it.
 */

type Create = (flags: string[]) => GPU;

/** A GPU a device can be had from: as made, or with DXC off where it is refused. */
export async function dawnGpu(create: Create, held: unknown[]): Promise<GPU> {
	const gpu = create([]);
	held.push(gpu);
	try {
		const adapter = await gpu.requestAdapter();
		if (!adapter) return gpu;
		const device = await adapter.requestDevice();
		device.destroy();
		return gpu;
	} catch (err) {
		if (!/dxcompiler/i.test(String((err as Error)?.message ?? err))) return gpu;
	}
	const fxc = create(["disable-dawn-features=use_dxc"]);
	held.push(fxc);
	return fxc;
}
