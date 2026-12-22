/**
 * Where the 3D view's camera was, kept in this browser per project and per
 * place, so the view opens where it was left: after a reload, the project
 * opened again, or another place used and this one used again.
 *
 * Not written into the place: Studio keeps its editor camera in the place's
 * Camera when it saves, but Roswaal's save writes only the edits made to the
 * place, and a camera moved is not one. Kept as Custom's presets and the
 * project pictures are (`presetCustom.ts`, `projectPictures.ts`): by the open
 * project's root, the latest few.
 */

/** Where the camera stands and which way it looks: the Place Editor's `CameraPose`. */
export interface CameraPose {
	/** The eye, in studs. */
	position: [number, number, number];
	/** In degrees: above level, and turned about the vertical. */
	rotation: [number, number];
	/** How far ahead of the eye the point it orbits is, in studs. */
	orbit: number;
}

export const CAMERA_KEY = "roswaal.placeCamera";
/** The most places kept for, across projects: the latest, the oldest given up. */
export const MOST_CAMERAS = 24;
/** How often the view's camera is looked at, to be kept where it moved. */
export const CAMERA_KEEP_MS = 1000;

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

function local(): Storage | undefined {
	return typeof localStorage === "undefined" ? undefined : localStorage;
}

function placeKey(root: string, file: string): string {
	return JSON.stringify([root, file]);
}

function readStore(storage: Storage | undefined): Record<string, unknown> {
	try {
		const raw = JSON.parse(storage?.getItem(CAMERA_KEY) ?? "{}") as unknown;
		return raw && typeof raw === "object" && !Array.isArray(raw)
			? (raw as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** `value` as a pose, where it is one. */
function poseOf(value: unknown): CameraPose | null {
	const pose = value as Partial<CameraPose> | null;
	if (!pose || typeof pose !== "object") return null;
	const { position, rotation, orbit } = pose;
	if (!Array.isArray(position) || position.length !== 3 || !position.every(finite)) return null;
	if (!Array.isArray(rotation) || rotation.length !== 2 || !rotation.every(finite)) return null;
	if (!finite(orbit) || orbit <= 0) return null;
	return {
		position: [position[0], position[1], position[2]],
		rotation: [rotation[0], rotation[1]],
		orbit,
	};
}

/** The camera kept for `file` in the project at `root`, or null for none. */
export function keptPlaceCamera(
	root: string,
	file: string,
	storage: Storage | undefined = local(),
): CameraPose | null {
	return poseOf(readStore(storage)[placeKey(root, file)]);
}

/** Keeps `pose` for `file` in the project at `root`, as the latest. */
export function keepPlaceCamera(
	root: string,
	file: string,
	pose: CameraPose,
	storage: Storage | undefined = local(),
): void {
	if (!storage) return;
	const key = placeKey(root, file);
	const { [key]: _, ...rest } = readStore(storage);
	const others = Object.entries(rest).slice(-(MOST_CAMERAS - 1));
	try {
		storage.setItem(CAMERA_KEY, JSON.stringify({ ...Object.fromEntries(others), [key]: pose }));
	} catch {
		// No room, or no storage: the view opens where the place's Camera is.
	}
}

/** Bumped when a project's cameras are let go, so a view open on it keeps none from before. */
let generation = 0;

/**
 * Lets go of every camera kept for the project at `root`: another project
 * took its place there (the website's one project, replaced).
 */
export function forgetPlaceCameras(root: string, storage: Storage | undefined = local()): void {
	generation++;
	if (!storage) return;
	const kept = Object.entries(readStore(storage)).filter(([key]) => {
		try {
			return (JSON.parse(key) as unknown[])[0] !== root;
		} catch {
			return false;
		}
	});
	try {
		storage.setItem(CAMERA_KEY, JSON.stringify(Object.fromEntries(kept)));
	} catch {
		// Nothing to do: what is kept is only where a view opens.
	}
}

/** The view's camera, as the keeper reads and moves it: `ViewportController`'s. */
export interface PoseHolder {
	cameraPose(): CameraPose;
	goToPose(pose: CameraPose): void;
}

export interface CameraKeeper {
	/**
	 * A place is drawn in the view: `file` in the project at `root`. The first
	 * time, or another place, the camera goes where it was kept for that one,
	 * if anywhere; the place left keeps where it was.
	 */
	shown(root: string, file: string): void;
	/** Keeps where the camera is now, for the place drawn, if it moved. */
	keep(): void;
}

/** Keeps one view's camera, per project and place: see the module's comment. */
export function cameraKeeper(
	view: PoseHolder,
	storage: Storage | undefined = local(),
): CameraKeeper {
	let at: { root: string; file: string; generation: number } | null = null;
	let written = "";
	const keep = () => {
		if (!at) return;
		// The project was replaced since: what this view shows was the one gone's.
		if (at.generation !== generation) {
			at = null;
			return;
		}
		const pose = view.cameraPose();
		const text = JSON.stringify(pose);
		if (text === written) return;
		written = text;
		keepPlaceCamera(at.root, at.file, pose, storage);
	};
	return {
		shown(root, file) {
			if (at && at.root === root && at.file === file && at.generation === generation) return;
			keep();
			at = { root, file, generation };
			const kept = keptPlaceCamera(root, file, storage);
			if (kept) view.goToPose(kept);
			written = JSON.stringify(view.cameraPose());
		},
		keep,
	};
}
