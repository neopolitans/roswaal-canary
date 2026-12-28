/**
 * The other windows' cameras over a view (`otherCamera.ts`): shown or not,
 * gone to, or followed for as long as the view is not moved by hand.
 */

import { cameraName } from "../../../../app/secondView/cameraColours.js";
import type { Eye } from "../../../../app/secondView/messages.js";
import type { ViewportController } from "../viewport/controller.js";
import type { CameraPose } from "../viewport/profile.js";
import { drawnFrom, OtherCamera } from "./otherCamera.js";

/** The camera of another window. */
export interface Other {
	id: string;
	/** Which camera it is; null for the editor's own. */
	number: number | null;
	eye: Eye | null;
}
/** Where they come from: an editor's second views, or a second view's editor. */
export interface OtherSource {
	list(): readonly Other[];
	/** Hears that there are others, and that one of them moved. */
	subscribe(heard: () => void): () => void;
	onMoved(heard: () => void): () => void;
}

export interface OthersState {
	/** Those there are, by their numbers. */
	cameras: readonly { id: string; number: number | null }[];
	/** The one that is gone to and followed; null while there are none. */
	chosen: { id: string; number: number | null } | null;
	shown: boolean;
	following: boolean;
}

/** As long as the view flies to one (`flyToPose`), and a little. */
const FLIGHT = 380;

const near = (a: CameraPose, b: CameraPose): boolean => {
	const turned = Math.abs(a.rotation[1] - b.rotation[1]) % 360;
	const slack = 1e-4 * (1 + b.orbit + Math.hypot(...b.position));
	return (
		a.position.every((v, i) => Math.abs(v - b.position[i]) < slack) &&
		Math.abs(a.rotation[0] - b.rotation[0]) < 0.01 &&
		Math.min(turned, 360 - turned) < 0.01 &&
		Math.abs(a.orbit - b.orbit) < slack
	);
};

type View = Pick<
	ViewportController,
	"frameNow" | "onFrame" | "getState" | "subscribe" | "flyToPose" | "goToPose" | "cameraPose"
>;

export class Others {
	private state: OthersState = { cameras: [], chosen: null, shown: true, following: false };
	private readonly listeners = new Set<() => void>();
	private readonly cameras = new Map<string, Pick<OtherCamera, "draw" | "remove">>();
	private source: OtherSource | null = null;
	/** The one followed, when it was begun, and where this view was put by it last. */
	private follows: { id: string; from: number; put: CameraPose | null } | null = null;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly view: View,
		private readonly camera: (
			name: string,
			go: () => void,
			number: number | null,
		) => Pick<OtherCamera, "draw" | "remove"> = (...of) => new OtherCamera(...of),
	) {}

	getState = (): OthersState => this.state;
	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	private set(next: Partial<OthersState>): void {
		this.state = { ...this.state, ...next };
		for (const heard of this.listeners) heard();
	}

	/** Shows those of `source`, until the function answered. */
	watch(source: OtherSource): () => void {
		this.source = source;
		const changed = () => {
			if (this.follows && !this.eyeOf(this.follows.id)) this.letGo();
			const cameras = source.list().flatMap(({ id, number, eye }) => (eye ? [{ id, number }] : []));
			const said = (list: OthersState["cameras"]) =>
				list.map(({ id, number }) => `${id} ${number}`).join();
			if (said(cameras) !== said(this.state.cameras)) {
				const own = cameras.find(({ id }) => id === this.state.chosen?.id);
				this.set({ cameras, chosen: own ?? cameras[0] ?? null });
			}
			this.draw();
		};
		const over = [
			source.subscribe(changed),
			source.onMoved(() => {
				if (source.list().filter(({ eye }) => eye).length !== this.state.cameras.length) changed();
				this.goAlong();
				this.draw();
			}),
			this.view.onFrame(() => {
				this.lookMoved();
				this.draw();
			}),
			// Into another mode, where a press is for what is drawn.
			this.view.subscribe(() => {
				if (this.cameras.size > 0) this.draw();
			}),
		];
		changed();
		return () => {
			for (const one of over) one();
			for (const camera of this.cameras.values()) camera.remove();
			this.cameras.clear();
			this.letGo();
			this.source = null;
			if (this.state.chosen) this.set({ cameras: [], chosen: null });
		};
	}

	/** `id` is the one that is meant from here on: where one is followed, that one is. */
	choose(id: string): void {
		const chosen = this.state.cameras.find((one) => one.id === id);
		if (!chosen || chosen.id === this.state.chosen?.id) return;
		const { following } = this.state;
		this.set({ chosen });
		if (following) this.follow(true);
	}
	private eyeOf(id: string): Eye | null {
		return this.source?.list().find((one) => one.id === id)?.eye ?? null;
	}

	/** This view to where that one is, and no further. */
	go(id = this.state.chosen?.id): void {
		const eye = id === undefined ? null : this.eyeOf(id);
		if (id === undefined || !eye) return;
		this.letGo();
		this.choose(id);
		this.view.flyToPose(eye.pose);
	}
	/** This view goes along with it until it is moved here, or asked for no more. */
	follow(on = !this.state.following): void {
		this.letGo();
		const id = on ? this.state.chosen?.id : undefined;
		const eye = id === undefined ? null : this.eyeOf(id);
		if (id === undefined || !eye) return;
		this.follows = { id, from: performance.now(), put: null };
		this.set({ following: true });
		this.view.flyToPose(eye.pose);
		this.timer = setTimeout(() => this.goAlong(), FLIGHT);
	}
	show(on = !this.state.shown): void {
		this.set({ shown: on });
		this.draw();
	}

	private letGo(): void {
		clearTimeout(this.timer);
		if (!this.follows) return;
		this.follows = null;
		this.set({ following: false });
	}
	private goAlong(): void {
		const { follows } = this;
		if (!follows || performance.now() - follows.from < FLIGHT - 20) return;
		const eye = this.eyeOf(follows.id);
		if (!eye) return this.letGo();
		if (follows.put && near(follows.put, eye.pose)) return;
		// Moved here since, and no frame has said so yet.
		if (this.lookMoved()) return;
		follows.put = eye.pose;
		this.view.goToPose(eye.pose);
	}
	/** Whether this view was moved from where it was put: it is let go of then. */
	private lookMoved(): boolean {
		const put = this.follows?.put;
		if (!put || near(this.view.cameraPose(), put)) return false;
		this.letGo();
		return true;
	}

	private draw(): void {
		const { source, view, cameras } = this;
		if (!source) return;
		const frame = view.frameNow();
		const list = source.list();
		const { shaping, sketching } = view.getState();
		for (const { id, number, eye } of list) {
			let camera = cameras.get(id);
			const seen =
				eye && frame && this.state.shown && !frame.hidden && this.follows?.id !== id
					? drawnFrom(eye, frame.shot)
					: null;
			if (!camera) {
				if (!seen) continue;
				camera = this.camera(cameraName(number), () => this.go(id), number);
				cameras.set(id, camera);
			}
			if (frame) camera.draw(frame.holder, seen, !shaping && !sketching);
			else camera.remove();
		}
		for (const [id, camera] of cameras)
			if (!list.some((one) => one.id === id)) {
				camera.remove();
				cameras.delete(id);
			}
	}
}

const all = new WeakMap<ViewportController, Others>();
/** Those of `controller`'s view. */
export function othersOf(controller: ViewportController): Others {
	let own = all.get(controller);
	if (!own) {
		own = new Others(controller);
		all.set(controller, own);
	}
	return own;
}

/** Tells `tell` where this view's camera is, whenever a frame is drawn from another place. */
export function onEye(
	view: Pick<ViewportController, "onFrame" | "eyeNow">,
	tell: (eye: Eye) => void,
): () => void {
	let last = "";
	return view.onFrame(() => {
		const eye = view.eyeNow();
		if (!eye) return;
		const { pose, fov, aspect } = eye;
		const now = [...pose.position, ...pose.rotation, pose.orbit, fov, aspect].join();
		if (now === last) return;
		last = now;
		tell(eye);
	});
}

/** A pose that looks at what `pose` does from its side and a little further off, so that the one is seen from the other. */
export function besideOf({ position, rotation, orbit }: CameraPose): CameraPose {
	const back = (pitch: number, yaw: number) => {
		const [p, y] = [(pitch * Math.PI) / 180, (yaw * Math.PI) / 180];
		return [Math.cos(p) * Math.sin(y), Math.sin(p), Math.cos(p) * Math.cos(y)];
	};
	const from = back(-rotation[0], rotation[1]);
	const [pitch, yaw, dist] = [Math.max(12, -rotation[0] + 6), rotation[1] + 48, orbit * 1.45];
	const to = back(pitch, yaw);
	return {
		position: position.map((v, a) => v - orbit * from[a] + dist * to[a]) as [
			number,
			number,
			number,
		],
		rotation: [-pitch, yaw],
		orbit: dist,
	};
}
