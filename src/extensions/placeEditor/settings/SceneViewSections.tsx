/** Settings › Graphics' actions, below its settings: downloads, then the shaders, and the memory bar at the foot. The benchmark has a page of its own. */

import { DownloadedAssetsSection } from "./DownloadedAssets.jsx";
import { MemorySection } from "./MemorySection.jsx";
import { ShaderSection } from "./ShaderSection.jsx";

export function SceneViewSections() {
	return (
		<>
			<DownloadedAssetsSection />
			<ShaderSection />
			<MemorySection />
		</>
	);
}
