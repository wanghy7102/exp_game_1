import { blockHeightPx } from "../config";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  life: number;
  gravityScale: number;
}

const maxParticles = 48;
const particleGravityPxPerSec2 = 360;
const defaultShakeFrames = 8;
const defaultShakeStrengthPx = 4;
const defaultBurstLife = 18;
const radialBurstLife = 28;
const radialInnerSpeedRatio = 0.62;
const radialGravityScale = 0.2;

/** Initial drop offset above each platform's target Y while waiting its layer turn. */
export const platformDropDistancePx = 560;

/** Downward overshoot fraction of a vertical block (`0.3 × 64 px = 19.2 px`). */
export const platformDropOvershootRatio = 0.3;

/** Exact downward overshoot in pixels past the platform's resting Y. */
export const platformDropOvershootPx =
  blockHeightPx * platformDropOvershootRatio;

/** Duration of the smooth cubic ease-out descent from above to the overshoot peak. */
export const platformDropDownTicks = 24;

/** Duration of the smooth cosine return from the overshoot peak up to rest (`0`). */
export const platformDropReturnTicks = 14;

/** Per-layer stagger delay in 60 Hz ticks so layers cascade bottom to top. */
export const platformDropLayerDelayTicks = 6;

const platformDropTotalTicks = platformDropDownTicks + platformDropReturnTicks;

interface PlatformDropState {
  elapsed: number;
  delay: number;
}

/**
 * Compute a smooth vertical Y offset for a layer-staggered platform drop:
 * cubic ease-out from `-platformDropDistancePx` to `+platformDropOvershootPx`
 * (zero velocity at peak), followed by a cosine ease-in-out return to `0` (zero
 * velocity at rest).
 */
export function computeSmoothDropOffset(
  elapsed: number,
  delay: number,
): number {
  const local = elapsed - delay;
  if (local <= 0) return -platformDropDistancePx;
  if (local >= platformDropTotalTicks) return 0;
  if (local <= platformDropDownTicks) {
    const u = local / platformDropDownTicks;
    const eased = 1 - (1 - u) ** 3;
    return (
      -platformDropDistancePx +
      (platformDropDistancePx + platformDropOvershootPx) * eased
    );
  }
  const v = (local - platformDropDownTicks) / platformDropReturnTicks;
  return (platformDropOvershootPx * (1 + Math.cos(Math.PI * v))) / 2;
}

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
  private platformDropTimers = new Map<number, PlatformDropState>();
  private frameCounter = 0;

  /** Toggle reduced motion, clearing all active particles, drops, and shake immediately. */
  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced) {
      this.particles = [];
      this.shakeFrames = 0;
      this.shakeMaxFrames = defaultShakeFrames;
      this.shakeStrength = 0;
      this.bounceTimers.clear();
      this.platformDropTimers.clear();
    }
  }

  /** Reset all active visual effects on run restart. */
  reset() {
    this.particles = [];
    this.shakeFrames = 0;
    this.shakeMaxFrames = defaultShakeFrames;
    this.shakeStrength = 0;
    this.bounceTimers.clear();
    this.platformDropTimers.clear();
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
        life: defaultBurstLife,
        gravityScale: 1,
      });
    }
  }

  /** Append one particle, evicting the oldest entry at the maxParticles cap. */
  private pushParticle(particle: Particle) {
    if (this.particles.length >= maxParticles) this.particles.shift();
    this.particles.push(particle);
  }

  /** Emit a large 360° dual-ring radial starburst unless reducedMotion is active. */
  radialBurst(
    x: number,
    y: number,
    colors: readonly number[],
    count: number,
    speed = 210,
    size = 7,
  ) {
    if (this.reducedMotion || count <= 0 || colors.length === 0) return;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const isOuter = i % 2 === 0;
      const ringSpeed = isOuter ? speed : speed * radialInnerSpeedRatio;
      const color = colors[i % colors.length] ?? 0xffffff;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * ringSpeed,
        vy: Math.sin(angle) * ringSpeed,
        size: isOuter ? size : Math.max(4, size - 2),
        color,
        life: radialBurstLife,
        gravityScale: radialGravityScale,
      });
    }
  }

  /** Trigger a short screen-shake pulse unless reducedMotion is active. */
  shake(strength = defaultShakeStrengthPx, frames = defaultShakeFrames) {
    if (this.reducedMotion || frames <= 0) return;
    const wasIdle = this.shakeFrames <= 0;
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeFrames = Math.max(this.shakeFrames, frames);
    this.shakeMaxFrames = wasIdle
      ? frames
      : Math.max(this.shakeMaxFrames, this.shakeFrames);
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

  /** Start a smooth layer-by-layer drop with 30% block overshoot and smooth return. */
  triggerPlatformDrop(
    platformIds: readonly number[],
    platformLayers?: readonly number[],
  ) {
    if (this.reducedMotion) return;
    for (let i = 0; i < platformIds.length; i++) {
      const id = platformIds[i];
      if (id === undefined) continue;
      const rawLayer = platformLayers?.[i] ?? 0;
      const layer = Number.isFinite(rawLayer)
        ? Math.max(0, Math.floor(rawLayer))
        : 0;
      this.platformDropTimers.set(id, {
        elapsed: 0,
        delay: layer * platformDropLayerDelayTicks,
      });
    }
  }

  /** Return smooth vertical Y pixel offset (negative above, `+19.2` max overshoot) during drop-in. */
  platformDropOffset(platformId: number): number {
    if (this.reducedMotion) return 0;
    const state = this.platformDropTimers.get(platformId);
    if (!state) return 0;
    return computeSmoothDropOffset(state.elapsed, state.delay);
  }

  /** Advance active layer-staggered platform drop timers and remove settled entries. */
  private tickPlatformDrops() {
    for (const [id, state] of this.platformDropTimers) {
      state.elapsed++;
      if (state.elapsed >= state.delay + platformDropTotalTicks) {
        this.platformDropTimers.delete(id);
      }
    }
  }

  /** Decrement all active timers in a map, removing expired entries. */
  private tickTimers(timers: Map<number, number>) {
    for (const [id, frames] of timers) {
      if (frames <= 1) timers.delete(id);
      else timers.set(id, frames - 1);
    }
  }

  /** Advance particle physics, shake timer, bounce flashes, and drop timers by one step. */
  step(dtSeconds = 1 / 60) {
    this.frameCounter++;
    if (this.shakeFrames > 0) this.shakeFrames--;
    if (this.shakeFrames === 0) {
      this.shakeStrength = 0;
      this.shakeMaxFrames = defaultShakeFrames;
    }
    this.tickTimers(this.bounceTimers);
    this.tickPlatformDrops();
    this.particles = this.particles.filter((p) => {
      p.life--;
      p.vy += particleGravityPxPerSec2 * p.gravityScale * dtSeconds;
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
