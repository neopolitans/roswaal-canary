/**
 * The stabiliser: what a hand draws with goes after the hand, and not with it.
 *
 * It takes the hand's places as they come in, on the page, before anything
 * else has them, and gives places like them, each with its own time. At 0 it
 * is not asked at all. From 1 to 15 what it draws with, the tip, comes after
 * the hand softly, later and later: by the clock, and not by how often a mouse
 * or a screen speaks, so that every device feels alike. From S1 to S5 the hand
 * has it on a string, and it stands until that is taut.
 *
 * Nothing here knows of a page, an event or a line. A place is a list of
 * numbers: x and y first, in pixels, and after them whatever goes along, how
 * hard it is pressed and how it leans.
 */

/** Off, 1 to 15, and S1 to S5: 0 to 20. */
export const STEADY_MOST = 20;
/** The last of those that come after the hand by time. */
const SOFT = 15;
/** The least at which the way from the hand to the tip is seen: at 1 it is no more than the line is wide. */
export const STEADY_SEEN = 2;

export const steadySaid = (level: number): string =>
	level <= 0 ? "Off" : level > SOFT ? `S${level - SOFT}` : String(level);
/** The nearest there is to `level`. */
export const steadyLevel = (level: number): number =>
	Number.isFinite(level) ? Math.min(STEADY_MOST, Math.max(0, Math.round(level))) : 0;

/** How far behind an even hand the tip is, in milliseconds. */
export const steadyLag = (level: number): number => LAGS[level] ?? 0;
/** By small steps up to 5, for writing, and larger and larger ones after, for long curves. */
const LAGS = [0, 14, 30, 47, 64, 82, 104, 130, 160, 194, 232, 272, 314, 358, 403, 450];
/** How long the string is, in pixels. */
export const steadyString = (level: number): number => STRINGS[level - SOFT] ?? 0;
const STRINGS = [0, 18, 34, 58, 92, 140];

/** One place, and when, in milliseconds. */
export interface SteadyPlace {
	at: readonly number[];
	t: number;
}

/** How long the tip goes at a time, and how many of those to a place that is given. */
const STEP = 2;
const EACH = 4;
/** A hand is taken to have come evenly from its last place for no longer than this, in milliseconds: before that it stood there. */
const CAME = 24;
/** The hand let go, the tip is no further behind than this; and it is there after so long at the most, in milliseconds. */
const HOME = 36;
const HOME_MOST = 260;
/** So near to the hand, in pixels, it is there. */
const THERE = 0.4;
/** On a string: how far the tip goes from a place that is given to the next, in pixels. */
const APART = 3;
/** The most of the hand's own way that is kept, to run on by: its places. */
const KEPT = 1200;

export class Steady {
	/** The tip, and how fast each of its numbers changes, a second. */
	private at: number[] = [];
	private way: number[] = [];
	private hand: SteadyPlace | null = null;
	/** The way the hand came, and how far along it each place of that is. */
	private came: { at: readonly number[]; far: number }[] = [];
	private t = 0;
	private count = 0;

	constructor(private readonly level: number) {}

	/** One more place of the hand; what the tip has gone through since goes to `out`. */
	hear(q: SteadyPlace, out: SteadyPlace[]): void {
		const from = this.hand;
		this.hand = q;
		const { came } = this;
		const gone = from ? Math.hypot(q.at[0] - from.at[0], q.at[1] - from.at[1]) : 0;
		came.push({ at: q.at, far: (came[came.length - 1]?.far ?? 0) + gone });
		if (came.length > KEPT) came.splice(0, KEPT / 2);
		if (!from) {
			this.at = [...q.at];
			this.way = q.at.map(() => 0);
			this.t = q.t;
			out.push({ at: [...q.at], t: q.t });
			return;
		}
		if (this.level > SOFT) return this.pull(from, q, out);
		const lag = steadyLag(this.level);
		this.go(from.at, from.at, Math.max(this.t, q.t - CAME), lag, out);
		this.go(from.at, q.at, q.t, lag, out);
	}

	/** The hand is where it began, and one of the numbers that go along was `least` at the least there, all the while. */
	begun(k: number, least: number): void {
		this.at[k] = Math.max(this.at[k], least);
		this.way[k] = 0;
		for (const one of this.came) one.at = one.at.map((v, i) => (i === k ? Math.max(v, least) : v));
	}

	/** The hand has said nothing until `now`: the tip comes on. */
	rest(now: number, out: SteadyPlace[]): void {
		const { hand, level } = this;
		if (hand && level <= SOFT) this.go(hand.at, hand.at, now, steadyLag(level), out);
	}

	/** Whether the tip is where the hand is, and nothing more is to come of it while that rests. */
	get isThere(): boolean {
		return this.level > SOFT || this.away <= THERE;
	}
	private get away(): number {
		const { hand, at } = this;
		return hand ? Math.hypot(hand.at[0] - at[0], hand.at[1] - at[1]) : 0;
	}

	/**
	 * The hand has let go: the tip runs on to where it was, quickly and softly.
	 * What goes along is what it was on the hand's own way so far from its end,
	 * and not when: a pen is lifted within its last pixels, and a line that ran
	 * on as that faded would be faint for as far as the tip was behind.
	 */
	lift(out: SteadyPlace[]): void {
		const { hand, away: far } = this;
		if (!hand) return;
		const lag = Math.min(HOME, steadyLag(this.level) || HOME);
		const until = this.t + HOME_MOST;
		const own = [...this.at];
		const on: SteadyPlace[] = [];
		while (this.t < until && this.away > THERE)
			this.go(hand.at, hand.at, this.t + STEP * EACH, lag, on);
		on.push({ at: hand.at, t: this.t });
		for (const { at, t } of on) {
			const left = Math.hypot(hand.at[0] - at[0], hand.at[1] - at[1]);
			const was = this.before(left);
			// From what it is to that, soon.
			const still = far > THERE ? (left / far) ** 2 : 0;
			out.push({ at: at.map((v, k) => (k < 2 ? v : was[k] + (own[k] - was[k]) * still)), t });
		}
	}
	/** What the hand said so far before the end of its way. */
	private before(far: number): readonly number[] {
		const { came } = this;
		const at = came[came.length - 1].far - far;
		let i = came.length - 1;
		while (i > 0 && came[i - 1].far >= at) i--;
		const [a, b] = [came[Math.max(0, i - 1)], came[i]];
		const s = b.far > a.far ? Math.min(1, Math.max(0, (at - a.far) / (b.far - a.far))) : 1;
		return b.at.map((v, k) => a.at[k] + (v - a.at[k]) * s);
	}

	/** After a hand that goes from `a` to `b` until `to`: as a weight on a spring that never swings past. */
	private go(
		a: readonly number[],
		b: readonly number[],
		to: number,
		lag: number,
		out: SteadyPlace[],
	): void {
		const { at, way, t: from } = this;
		const long = to - from;
		if (!(long > 0) || !(lag > 0)) return;
		const steps = Math.max(1, Math.round(long / STEP));
		const dt = long / steps / 1000;
		const w = 2000 / lag;
		const fade = Math.exp(-w * dt);
		for (let i = 1; i <= steps; i++) {
			const s = i / steps;
			for (let k = 0; k < at.length; k++) {
				const want = a[k] + (b[k] - a[k]) * s;
				const off = at[k] - want;
				const turn = (way[k] + w * off) * dt;
				way[k] = (way[k] - w * turn) * fade;
				at[k] = want + (off + turn) * fade;
			}
			this.t = from + long * s;
			if (++this.count % EACH === 0) out.push({ at: [...at], t: this.t });
		}
	}

	/** On its string: a pixel of the hand at a time, so that one seldom heard pulls it the same way. */
	private pull(a: SteadyPlace, b: SteadyPlace, out: SteadyPlace[]): void {
		const { at, way, t: from } = this;
		const string = steadyString(this.level);
		const [x0, y0] = at;
		const all = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]);
		const steps = Math.max(1, Math.ceil(all));
		const long = Math.max(1, b.t - from);
		let went = 0;
		for (let i = 1; i <= steps; i++) {
			const s = i / steps;
			const [hx, hy] = [0, 1].map((k) => a.at[k] + (b.at[k] - a.at[k]) * s);
			this.t = from + long * s;
			const [dx, dy] = [hx - at[0], hy - at[1]];
			const d = Math.hypot(dx, dy);
			if (d <= string) continue;
			at[0] += dx * (1 - string / d);
			at[1] += dy * (1 - string / d);
			went += d - string;
			// What goes along is what it was where the tip is now, a string's length ago.
			if (went < APART && i < steps) continue;
			went = 0;
			const was = this.before(string + (1 - s) * all);
			for (let k = 2; k < at.length; k++) at[k] = was[k];
			out.push({ at: [...at], t: this.t });
		}
		way.fill(0);
		way[0] = ((at[0] - x0) / long) * 1000;
		way[1] = ((at[1] - y0) / long) * 1000;
	}
}
