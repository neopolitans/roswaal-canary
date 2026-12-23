/**
 * What the projects list says about how long this browser keeps a project.
 *
 * Every browser may clear a site's storage when the device runs low. Safari,
 * and every browser on an iPhone or iPad, which are all built on it, also
 * deletes what a site stored after seven days of use in which the site is not
 * opened (WebKit's Tracking Prevention). A web app on the Home Screen is let
 * off that.
 */

/** Whether this browser deletes a site's storage by time. */
export function clearsByTime(userAgent: string, onHomeScreen: boolean): boolean {
	if (onHomeScreen) return false;
	if (/iPhone|iPad|iPod/.test(userAgent)) return true;
	return (
		/AppleWebKit\//.test(userAgent) &&
		/Safari\//.test(userAgent) &&
		!/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(userAgent)
	);
}

export function evictionNote(userAgent: string, onHomeScreen: boolean): string {
	return clearsByTime(userAgent, onHomeScreen)
		? "Safari can delete these after 7 days of use without opening Roswaal. Export what you want to keep."
		: "The browser can delete these if the device runs low on space. Export what you want to keep.";
}

/** The note for the browser this runs in. */
export function evictionNoteHere(): string {
	const standalone =
		(typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches) ||
		(navigator as { standalone?: boolean }).standalone === true;
	return evictionNote(navigator.userAgent, standalone);
}

/** Bytes as a person reads them: 640 KB, 4.1 MB, 1.2 GB. */
export function sizeText(bytes: number): string {
	const units = ["KB", "MB", "GB"];
	let size = Math.max(bytes, 0) / 1024;
	let unit = 0;
	while (size >= 1000 && unit < units.length - 1) {
		size /= 1024;
		unit++;
	}
	return `${size >= 100 || unit === 0 ? Math.ceil(size) : size.toFixed(1)} ${units[unit]}`;
}
