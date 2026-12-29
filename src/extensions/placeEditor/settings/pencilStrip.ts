/**
 * What is drawn on in Pencil Settings: a sheet as large as its box, with
 * Sketch's own lines on it (`app/sketches/stroke.ts`, `steadied.ts`) drawn by
 * its own shaders (`app/viewport/pencil.ts`), so that a line there is as it
 * will be. Every hand that drew is kept as it was told, and drawn anew as a
 * setting changes.
 *
 * It has a small WebGL2 of its own, there only while the page is open.
 */

import type { Paper, SketchLine } from "../../../core/sketches/sketch.js";
import type { HandEvent } from "../app/shapes/hands.js";
import { type HandKind, handOf, penOf } from "../app/shapes/pen.js";
import type { V3 } from "../app/shapes/strokes.js";
import { SketchMarks } from "../app/sketches/marks.js";
import { SteadiedStroke } from "../app/sketches/steadied.js";
import { type Pencil, SketchStroke, type StrokeView } from "../app/sketches/stroke.js";
import { lookAt, multiply, perspective } from "../app/viewport/math.js";
import {
	DEEP_FS_GLSL,
	KEPT_FS_GLSL,
	KEPT_VS_GLSL,
	LINE_FS_GLSL,
	LINE_VS_GLSL,
	LineRows,
	type PencilPage,
	SHEET_FS_GLSL,
	SHEET_VS_GLSL,
	VEIL_FS_GLSL,
} from "../app/viewport/pencil.js";
import { PencilGl, type PencilPrograms } from "../app/viewport/pencilGl.js";

/** How far before the sheet the eye is, in studs, of which one is a pixel there. */
const AWAY = 1000;
/** The most hands kept: the oldest goes first. */
const MOST = 16;
/** A stabiliser's tip goes so far behind the clock, in milliseconds, as in Sketch. */
const LATE = 12;
/** From this step on the hand and the tip are shown to be two. */
const SHOWN = 2;

/** What the hand says of itself, for as long as it is down. */
export interface PencilSaid {
	kind: HandKind;
	/** 0 to 1, and degrees off upright; null for a finger or a mouse. */
	press: number | null;
	lean: number | null;
}

interface Drawn {
	kind: HandKind;
	hand: readonly HandEvent[];
}

const PROGRAMS = {
	lines: [LINE_VS_GLSL, LINE_FS_GLSL],
	sheets: [SHEET_VS_GLSL, SHEET_FS_GLSL],
	veil: [KEPT_VS_GLSL, VEIL_FS_GLSL],
	under: [KEPT_VS_GLSL, KEPT_FS_GLSL],
	deep: [KEPT_VS_GLSL, DEEP_FS_GLSL],
} as const;

function linked(gl: WebGL2RenderingContext, [vs, fs]: readonly [string, string]): WebGLProgram {
	const program = gl.createProgram();
	for (const [type, text] of [
		[gl.VERTEX_SHADER, vs],
		[gl.FRAGMENT_SHADER, fs],
	] as const) {
		const shader = gl.createShader(type);
		if (!shader) throw new Error("No shader");
		gl.shaderSource(shader, text);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS))
		throw new Error(gl.getProgramInfoLog(program) ?? "Not linked");
	return program;
}

export class PencilStrip {
	private readonly gl: WebGL2RenderingContext;
	private readonly programs: PencilPrograms;
	private readonly pencilGl: PencilGl;
	private readonly depth: WebGLTexture;
	private readonly marks = new SketchMarks();
	private readonly done = new LineRows();
	private readonly live = new LineRows();
	private drawn: Drawn[] = [];
	private lines: SketchLine[] = [];
	private now: {
		id: number;
		kind: HandKind;
		hand: HandEvent[];
		line: SketchStroke | SteadiedStroke;
	} | null = null;
	private frame = 0;
	private size: readonly [wide: number, high: number] = [0, 0];

	/** Throws where there is no WebGL2: then there is nothing to draw on. */
	constructor(
		private readonly canvas: HTMLCanvasElement,
		private pencil: Pencil,
		private ground: readonly number[],
		private readonly said: (said: PencilSaid | null, deaf: boolean) => void,
	) {
		const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, stencil: false });
		if (!gl) throw new Error("No WebGL2");
		this.gl = gl;
		this.programs = Object.fromEntries(
			Object.entries(PROGRAMS).map(([name, pair]) => [name, linked(gl, pair)]),
		) as unknown as PencilPrograms;
		this.pencilGl = new PencilGl(gl, { test: gl.LEQUAL, clear: 1 });
		this.depth = gl.createTexture() as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D, this.depth);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 1, 1);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.bindTexture(gl.TEXTURE_2D, null);
	}

	/** Its context is given back at once: a browser has only so many. */
	end(): void {
		cancelAnimationFrame(this.frame);
		this.marks.remove();
		this.pencilGl.destroy();
		this.gl.getExtension("WEBGL_lose_context")?.loseContext();
	}

	// -- what it is drawn on -----------------------------------------------------------------------

	/** Places are from its own corner, wherever that is on the page. */
	private get view(): StrokeView {
		const [wide, high] = this.size;
		return {
			eye: [0, 0, AWAY],
			back: [0, 0, 1],
			ray: (x, y): V3 => [(x - wide / 2) / AWAY, (high / 2 - y) / AWAY, -1],
			pixel: 1 / AWAY,
			deep: () => null,
			page: ([x, y]) => [wide / 2 + x, high / 2 - y],
			corner: (x, y) => [x, y],
		};
	}
	private lineOf(kind: HandKind): SketchStroke | SteadiedStroke {
		const pen = { ...penOf(kind), hold: false };
		const [wide, high] = this.size;
		const paper: Paper = {
			...{ at: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0] },
			size: [wide, high],
			solid: 0,
		};
		const asked = [this.view, paper, this.pencil, pen, kind !== "hand", null] as const;
		return pen.steady > 0 ? new SteadiedStroke(...asked) : new SketchStroke(...asked);
	}

	/** As large as its box now. */
	resize(): void {
		const { canvas } = this;
		const { clientWidth: wide, clientHeight: high } = canvas;
		if (wide === 0 || high === 0) return;
		const ratio = Math.min(3, devicePixelRatio || 1);
		this.size = [wide, high];
		canvas.width = Math.round(wide * ratio);
		canvas.height = Math.round(high * ratio);
		this.again();
	}
	/** Drawn as `pencil`, on that ground. */
	dress(pencil: Pencil, ground: readonly number[]): void {
		this.pencil = pencil;
		this.ground = ground;
		this.again();
	}
	/** What is there to begin with. */
	show(drawn: readonly Drawn[]): void {
		this.drawn = [...drawn];
		this.again();
	}

	/** Every hand again, as it is set now. */
	again(): void {
		if (this.size[0] === 0) return;
		this.lines = this.drawn.flatMap(({ kind, hand }) => {
			const line = this.lineOf(kind);
			for (const e of hand) line.hear(e);
			line.hear({ ...hand[hand.length - 1], pressure: 0 }, true);
			return line.lines();
		});
		this.soon();
	}

	// -- the hand ----------------------------------------------------------------------------------

	down(e: PointerEvent): HandKind | null {
		if (this.now || e.button > 0) return null;
		const kind = handOf(e.pointerType);
		this.now = { id: e.pointerId, kind, hand: [], line: this.lineOf(kind) };
		this.hear([e]);
		return kind;
	}
	move(e: PointerEvent): void {
		if (this.now?.id !== e.pointerId) return;
		const all = e.getCoalescedEvents?.() ?? [];
		this.hear(all.length > 0 ? all : [e]);
	}
	up(e: PointerEvent): void {
		const { now } = this;
		if (now?.id !== e.pointerId) return;
		now.line.hear(this.heard(e), true);
		this.drawn = [...this.drawn, { kind: now.kind, hand: now.hand }].slice(-MOST);
		this.said(null, now.line.deaf);
		// One that is still on its way to where the hand was is put down as it is there.
		if (!(now.line instanceof SteadiedStroke && now.line.isLanding)) this.land();
		else now.id = Number.NaN;
		this.soon();
	}
	private land(): void {
		const { now } = this;
		if (!now) return;
		this.now = null;
		this.lines = [...this.lines, ...now.line.lines()];
	}
	/** What is kept of an event, from the sheet's corner: the browser's own is another by the next frame. */
	private heard(e: PointerEvent): HandEvent {
		const { left, top } = this.canvas.getBoundingClientRect();
		const { type, pointerId, pointerType, button, buttons, pressure, tiltX, tiltY } = e;
		const { ctrlKey, metaKey, shiftKey, altKey, timeStamp, altitudeAngle } = e;
		return {
			...{ type, pointerId, pointerType, button, buttons, pressure, tiltX, tiltY },
			...{ ctrlKey, metaKey, shiftKey, altKey, timeStamp, altitudeAngle },
			clientX: e.clientX - left,
			clientY: e.clientY - top,
		};
	}
	private hear(events: readonly PointerEvent[]): void {
		const { now } = this;
		if (!now) return;
		for (const e of events) {
			const own = this.heard(e);
			now.hand.push(own);
			now.line.hear(own);
		}
		const last = now.hand[now.hand.length - 1];
		const tells = now.kind !== "hand";
		const tilted = Math.hypot(last.tiltX || 0, last.tiltY || 0);
		const upright = last.altitudeAngle ? 90 - (last.altitudeAngle * 180) / Math.PI : tilted;
		this.said(
			{
				kind: now.kind,
				press: tells ? last.pressure : null,
				lean: tells ? Math.max(0, upright) : null,
			},
			false,
		);
		this.soon();
	}
	/** Nothing is on it. */
	clear(): void {
		this.now = null;
		this.drawn = [];
		this.again();
	}

	// -- what is seen --------------------------------------------------------------------------------

	private soon(): void {
		if (this.frame) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			this.draw();
		});
	}

	private draw(): void {
		const { gl, canvas, now, done, live, ground } = this;
		const [wide, high] = this.size;
		if (wide === 0 || gl.isContextLost()) return;
		const steady = now?.line instanceof SteadiedStroke ? now.line : null;
		if (now) {
			const at = performance.now();
			steady?.go(steady.isLetGo ? at : at - LATE);
			now.line.feed(live);
			if (steady?.isGoing) this.soon();
			else if (steady?.isLetGo) this.land();
		}
		done.set(this.lines);
		const page: PencilPage = { paper: null, layers: [{ rows: done, strong: 1 }] };
		const tan = high / 2 / AWAY;
		const eye = [0, 0, AWAY];
		const { width, height } = canvas;
		gl.viewport(0, 0, width, height);
		gl.clearColor(ground[0], ground[1], ground[2], 1);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		this.pencilGl.draw(
			this.programs,
			this.depth,
			0,
			{ pages: [page], live: this.now && { page, rows: live, strong: 1 }, keeps: false },
			{
				viewProj: multiply(
					perspective(2 * Math.atan(tan), wide / high, 1, AWAY * 2, false),
					lookAt(eye, [0, 0, 0]),
				),
				eye,
				...{ width, height, deepWidth: 1, deepHeight: 1, ratio: width / wide },
			},
		);
		this.drawMarks(steady, tan);
	}

	private drawMarks(steady: SteadiedStroke | null, tan: number): void {
		const [width, height] = this.size;
		const trail =
			steady && this.now && penOf(this.now.kind).steady >= SHOWN ? steady.trail() : null;
		this.marks.draw(
			this.canvas,
			{
				...{ eye: [0, 0, AWAY], forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] },
				...{ tan, width, height },
			},
			{
				...{ guide: null, hover: null, rub: null, lit: [], edit: null, still: null, flash: null },
				trail,
			},
		);
	}
}

/** A few lines to see it by before anything is drawn: a word's loops, a light line that grows firm, quick ones, and the pencil laid down. */
export function firstLines(kind: HandKind, wide: number, high: number): Drawn[] {
	const s = Math.min(high / 170, wide / 420);
	const middle = high / 2;
	/** What an Apple Pencil says of a hand that presses so: see `applePencil.ts`. */
	const said = (press: number) => (kind === "apple" ? press ** 2.79 : press);
	const line = (
		n: number,
		to: (t: number) => readonly [x: number, y: number, press: number, altitude?: number],
	): Drawn => ({
		kind,
		hand: Array.from({ length: n + 1 }, (_, i) => {
			const [x, y, press, altitude = 1.2] = to(i / n);
			return {
				...{ type: "pointermove", pointerId: 1, button: 0, buttons: 1 },
				...{ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false },
				...{ clientX: x, clientY: y, tiltX: 0, tiltY: 0 },
				pointerType: kind === "hand" ? "mouse" : "pen",
				pressure: kind === "hand" ? 0.5 : said(Math.min(1, Math.max(0.02, press))),
				altitudeAngle: altitude,
				timeStamp: i * 12,
			};
		}),
	});
	const [from, long] = [Math.max(wide * 0.045, 12 + 30 * s), wide * 0.36];
	return [
		line(220, (t) => {
			const a = t * Math.PI * 11;
			const tall = 40 * s * (0.72 + 0.28 * Math.sin(a / 2 + 0.6));
			const x = from + long * t + 15 * s * (Math.cos(a) - 1);
			return [x, middle - 6 * s - tall * Math.sin(a), 0.56 + 0.26 * Math.cos(a)];
		}),
		line(110, (t) => [
			from + long * t,
			middle + 56 * s + 5 * s * Math.sin(t * 5),
			0.08 + 0.85 * t * t,
		]),
		...Array.from({ length: 6 }, (_, i) =>
			line(24, (t) => [
				wide * 0.475 + (i * 13 + 26 * t) * s,
				middle + (50 - 100 * t) * s,
				(0.16 + i * 0.15) * Math.sin(0.35 + t * 2.4),
			]),
		),
		line(230, (t) => {
			const up = Math.abs(((t * 13) % 2) - 1);
			const x = wide * 0.665 + wide * 0.255 * t + 26 * s * up;
			return [x, middle + 98 * s * (up - 0.5), 0.3 + 0.32 * t, 0.42];
		}),
	];
}
