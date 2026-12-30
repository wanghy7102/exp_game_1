interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  life: number;
}

const maxParticles = 48;
const particleGravityPxPerSec2 = 360;
const defaultShakeFrames = 8;
const defaultShakeStrengthPx = 4;

/**
 * Own transient dust/spark particles, bounce pad flash timers, and brief
 * screen-shake offsets. Completely suppressed when reducedMotion is enabled.
 */
export class VisualEffects {
  private particles: Particle[] = [];
  private shakeFrames = 0;
  private shakeMaxFrames = defaultShakeFrames;
  private shakeStrength = 0;
  private reducedMotion = false;
  private bounceTimers = new Map<number, number>();
  private frameCounter = 0;

  /** Toggle reduced motion, clearing all active particles and shake immediately. */
  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced) {
      this.particles = [];
      this.shakeFrames = 0;
      this.shakeMaxFrames = defaultShakeFrames;
      this.shakeStrength = 0;
      this.bounceTimers.clear();
    }
  }

  /** Reset all active visual effects on run restart. */
  reset() {
    this.particles = [];
    this.shakeFrames = 0;
    this.shakeStrength = 0;
    this.bounceTimers.clear();
    this.frameCounter = 0;
  }

  /** Emit a small fan of upward/sideways particles unless reducedMotion is active. */
  burst(x: number, y: number, color: number, count: number, speed = 80) {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxParticles) this.particles.shift();
      const spread = count > 1 ? i / (count - 1) - 0.5 : 0;
      this.particles.push({
        x,
        y,
        vx: spread * speed * 2,
        vy: -speed * (0.4 + Math.abs(spread) * 0.5),
        size: i % 2 === 0 ? 4 : 3,
        color,
        life: 18,
      });
    }
  }

  /** Trigger a short screen-shake pulse unless reducedMotion is active. */
  shake(strength = defaultShakeStrengthPx, frames = defaultShakeFrames) {
    if (this.reducedMotion || frames <= 0) return;
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeFrames = Math.max(this.shakeFrames, frames);
    this.shakeMaxFrames = Math.max(this.shakeMaxFrames, this.shakeFrames);
  }

  /** Record a short visual compression flash on a Bouncy platform. */
  triggerBounce(platformId: number) {
    if (this.reducedMotion) return;
    this.bounceTimers.set(platformId, 10);
  }

  /** Return remaining bounce flash frames for a platform (0 when idle). */
  bounceFlash(platformId: number): number {
    return this.bounceTimers.get(platformId) ?? 0;
  }

  /** Advance particle physics, shake timer, and bounce flashes by one step. */
  step(dtSeconds = 1 / 60) {
    this.frameCounter++;
    if (this.shakeFrames > 0) this.shakeFrames--;
    if (this.shakeFrames === 0) {
      this.shakeStrength = 0;
      this.shakeMaxFrames = defaultShakeFrames;
    }
    for (const [id, frames] of this.bounceTimers) {
      if (frames <= 1) this.bounceTimers.delete(id);
      else this.bounceTimers.set(id, frames - 1);
    }
    this.particles = this.particles.filter((p) => {
      p.life--;
      p.vy += particleGravityPxPerSec2 * dtSeconds;
      p.x += p.vx * dtSeconds;
      p.y += p.vy * dtSeconds;
      return p.life > 0;
    });
  }

  /** Return active particles for rendering. */
  getParticles(): readonly Particle[] {
    return this.particles;
  }

  /** Compute deterministic horizontal/vertical camera shake offset in pixels. */
  getShakeOffset(): { readonly x: number; readonly y: number } {
    if (this.reducedMotion || this.shakeFrames <= 0) return { x: 0, y: 0 };
    const signX = this.frameCounter % 2 === 0 ? 1 : -1;
    const signY = this.frameCounter % 3 === 0 ? -1 : 1;
    const scale = this.shakeFrames / Math.max(1, this.shakeMaxFrames);
    return {
      x: Math.round(signX * this.shakeStrength * scale),
      y: Math.round(signY * this.shakeStrength * scale * 0.5),
    };
  }
}
