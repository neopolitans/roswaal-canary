/**
 * Particle resolution Automatic: beams and particles drawn at half size
 * only while the particles cover much of the screen, at full size
 * otherwise. The cover is estimated on the CPU each frame from what the
 * simulation knows (EffectsSim.emitterCover), never read back from the GPU.
 *
 * Why these numbers. Half size draws a quarter of the particles' pixels but
 * adds work of its own whatever they cover: the frame's depth made half
 * size, and the layer laid over the whole screen in a pass that loads and
 * stores it (on an A12X at Native a pass like it cost about 1.5 ms, 6 Dec
 * 2026). A particle's pixel costs several times one of those passes'
 * (its image, its light, the air and the curve), so Half pays from about
 * one screen of particles; it is taken from two, where it saves at least
 * one screen and a half, and kept until under one, so particles thinning
 * for a moment do not flip it frame by frame; and it is let go only after
 * a second under. Inside a large place's engine exhaust, where an A12X
 * spent 38 ms on particles at Full (canary.309), they covered the screen
 * many times over.
 */

/** Screens of particles from which Automatic draws them at half size. */
export const PARTICLE_HALF_FROM = 2;
/** Screens under which, for PARTICLE_HALF_HOLD_MS, it goes back to full size. */
export const PARTICLE_HALF_UNTIL = 1;
/** How long the cover has to stay under PARTICLE_HALF_UNTIL before full size again. */
export const PARTICLE_HALF_HOLD_MS = 1000;

/** Automatic's choice frame by frame: see the file's comment. */
export class ParticleAuto {
	/** Whether the next frame draws them at half size. */
	half = false;
	/** When the cover last went under PARTICLE_HALF_UNTIL while at half size; null while over. */
	private under: number | null = null;

	/** The last frame's cover, in screens, at `now` (milliseconds): whether the next is drawn at half size. */
	update(cover: number, now: number): boolean {
		if (!this.half) {
			if (cover >= PARTICLE_HALF_FROM) {
				this.half = true;
				this.under = null;
			}
			return this.half;
		}
		if (cover >= PARTICLE_HALF_UNTIL) {
			this.under = null;
			return true;
		}
		this.under ??= now;
		if (now - this.under >= PARTICLE_HALF_HOLD_MS) {
			this.half = false;
			this.under = null;
		}
		return this.half;
	}

	reset(): void {
		this.half = false;
		this.under = null;
	}
}
