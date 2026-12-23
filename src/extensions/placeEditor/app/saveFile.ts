/**
 * A file the Place Editor hands over: a benchmark's results, a settings
 * profile, a capture of the view. To the downloads; on an iPhone or iPad,
 * where a download is not offered, the share sheet.
 */

/**
 * Whether files go to the share sheet: only on iOS and iPadOS, which offer
 * no download. A Windows or Android device with a touch screen or a pen
 * downloads, as Windows' share sheet saves nothing (a Windows PC, 23 Dec
 * 2026). iPadOS Safari calls itself a Mac, told apart by its touch points.
 */
export function sharesFiles(
	nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> & {
		platform?: string;
	},
): boolean {
	if (/iPhone|iPad|iPod/.test(nav.userAgent)) return true;
	const mac = /Macintosh/.test(nav.userAgent) || nav.platform === "MacIntel";
	return mac && typeof nav.maxTouchPoints === "number" && nav.maxTouchPoints > 1;
}

export async function saveFile(
	name: string,
	body: string | Blob,
	type = "application/json",
): Promise<void> {
	const file = new File([body], name, { type });
	if (sharesFiles(navigator) && navigator.canShare?.({ files: [file] })) {
		try {
			// The file alone: with a title or text beside it, Save to Files
			// saves that too, as a text file of its own (an iPad, 26 Nov 2026).
			await navigator.share({ files: [file] });
			return;
		} catch {
			// Dismissed, or refused: the download below.
		}
	}
	const url = URL.createObjectURL(file);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10000);
}
