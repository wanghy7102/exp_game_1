import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { cameraConfig, viewport } from "../../src/config";
import {
  chainFadeHeightPx,
  chainInsetPx,
  computeChainAlpha,
  computeChainLinkAlpha,
  drawPlatformChains,
} from "../../src/rendering/DrawChains";
import { VisualEffects } from "../../src/rendering/Effects";
import { palette } from "../../src/rendering/palette";

describe("VisualEffects", () => {
  it("emits, steps, expires particles, and produces bounded decaying shake", () => {
    const fx = new VisualEffects();
    fx.burst(100, 200, 0xffffff, 5, 80);
    expect(fx.getParticles()).toHaveLength(5);
    fx.shake(5, 10);
    fx.step();
    expect(Math.abs(fx.getShakeOffset().x)).toBeLessThanOrEqual(5);
    expect(Math.abs(fx.getShakeOffset().x)).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) fx.step();
    expect(fx.getParticles()).toHaveLength(0);
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });
  });

  it("caps active particles at 48 and expires bounce flashes cleanly", () => {
    const fx = new VisualEffects();
    fx.burst(50, 50, 0xffffff, 60, 40);
    expect(fx.getParticles()).toHaveLength(48);
    fx.triggerBounce(7);
    expect(fx.bounceFlash(7)).toBe(10);
    for (let i = 0; i < 10; i++) fx.step();
    expect(fx.bounceFlash(7)).toBe(0);
  });

  it("suppresses and clears effects under reducedMotion without resurrecting on re-enable", () => {
    const fx = new VisualEffects();
    fx.burst(50, 50, 0x72ebd9, 4);
    fx.triggerBounce(3);
    fx.shake(5, 8);
    expect(fx.bounceFlash(3)).toBeGreaterThan(0);

    fx.setReducedMotion(true);
    expect(fx.getParticles()).toHaveLength(0);
    expect(fx.bounceFlash(3)).toBe(0);
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });

    fx.burst(50, 50, 0x72ebd9, 4);
    fx.shake(5, 8);
    fx.triggerBounce(4);
    expect(fx.getParticles()).toHaveLength(0);
    expect(fx.bounceFlash(4)).toBe(0);
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });

    fx.setReducedMotion(false);
    expect(fx.getParticles()).toHaveLength(0);
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });
  });

  it("emits a bigger 360-degree dual-ring radialBurst across all four quadrants and honors reducedMotion", () => {
    const fx = new VisualEffects();
    fx.radialBurst(200, 300, [0xffd166, 0xfff3b0, 0x72ebd9], 24, 210, 7);
    const particles = fx.getParticles();
    expect(particles).toHaveLength(24);
    expect(particles.some((p) => p.size >= 7)).toBe(true);
    expect(particles.some((p) => p.vx > 0 && p.vy < 0)).toBe(true);
    expect(particles.some((p) => p.vx < 0 && p.vy < 0)).toBe(true);
    expect(particles.some((p) => p.vx < 0 && p.vy > 0)).toBe(true);
    expect(particles.some((p) => p.vx > 0 && p.vy > 0)).toBe(true);

    // Enforces maxParticles = 48 cap.
    fx.radialBurst(200, 300, [0xffd166], 40, 210, 7);
    expect(fx.getParticles()).toHaveLength(48);

    // Suppressed cleanly when reducedMotion is enabled.
    fx.setReducedMotion(true);
    fx.radialBurst(200, 300, [0xffd166], 24, 210, 7);
    expect(fx.getParticles()).toHaveLength(0);
  });

  it("ratchets platformDropOffset down in 4 smoothed robotic ka-chunk steps with notch-lock shake and respects reducedMotion", () => {
    const fx = new VisualEffects();
    fx.triggerPlatformDrop([42]);
    expect(fx.platformDropOffset(42)).toBe(-220);

    // Ticks 1–4: quadratic ease-in from -220 toward -165.
    const easeIn = [-218, -211, -200, -185];
    for (const expectedOffset of easeIn) {
      fx.step();
      expect(fx.platformDropOffset(42)).toBe(expectedOffset);
    }

    // Tick 5: ka-chunk impact slams +2 px past -165 (-163) with crisp 2 px micro-shake.
    fx.step();
    expect(fx.platformDropOffset(42)).toBe(-163);
    expect(Math.abs(fx.getShakeOffset().x)).toBe(2);

    // Ticks 6–11: rigid mechanical pause frozen at -165 before the next notch drop.
    for (let i = 0; i < 6; i++) {
      fx.step();
      expect(fx.platformDropOffset(42)).toBe(-165);
    }
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });

    // Step 2 impact (tick 16): full 2 px shake triggers again from idle.
    for (let i = 0; i < 5; i++) fx.step();
    expect(fx.platformDropOffset(42)).toBe(-108);
    expect(Math.abs(fx.getShakeOffset().x)).toBe(2);

    // Final step impact (tick 38): slams +2 px past resting slot before holding at 0.
    for (let i = 0; i < 22; i++) fx.step();
    expect(fx.platformDropOffset(42)).toBe(2);
    expect(Math.abs(fx.getShakeOffset().x)).toBe(2);

    // Completes remaining hold and returns cleanly to 0 by tick 44.
    for (let i = 0; i < 6; i++) fx.step();
    expect(fx.platformDropOffset(42)).toBe(0);

    // Mid-drop reducedMotion cancels active drops without resurrecting them.
    fx.triggerPlatformDrop([42]);
    fx.step();
    fx.setReducedMotion(true);
    expect(fx.platformDropOffset(42)).toBe(0);
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });
    fx.setReducedMotion(false);
    expect(fx.platformDropOffset(42)).toBe(0);

    // reset() clears active drop timers.
    fx.triggerPlatformDrop([42]);
    fx.step();
    fx.reset();
    expect(fx.platformDropOffset(42)).toBe(0);
  });

  it("fades and draws darker-background platform chains symmetrically on both sides", () => {
    expect(computeChainAlpha(0)).toBe(0);
    expect(computeChainAlpha(-10)).toBe(0);
    expect(computeChainAlpha(300)).toBe(1);
    expect(computeChainAlpha(viewport.height)).toBe(1);
    expect(
      computeChainAlpha(viewport.height + cameraConfig.cullBelowPx / 2),
    ).toBeCloseTo(0.5);
    expect(computeChainAlpha(viewport.height + cameraConfig.cullBelowPx)).toBe(
      0,
    );
    expect(computeChainLinkAlpha(1, 0)).toBe(1);
    expect(computeChainLinkAlpha(1, chainFadeHeightPx / 2)).toBeCloseTo(0.5);
    expect(computeChainLinkAlpha(1, chainFadeHeightPx)).toBe(0);
    expect(computeChainLinkAlpha(0.5, 0)).toBe(0.5);

    const calls: {
      color: number;
      alpha?: number;
      x?: number;
      w?: number;
    }[] = [];
    const mockG = {
      fillStyle(color: number, alpha?: number) {
        calls.push({ color, alpha });
        return mockG;
      },
      fillRect(x: number, _y: number, w: number) {
        calls.push({ color: -1, x, w });
        return mockG;
      },
    } as unknown as Phaser.GameObjects.Graphics;

    const platform = {
      id: 1,
      x: 100,
      y: 200,
      width: 96,
      height: 14,
      kind: "normal" as const,
    };

    // Skips drawing completely when alpha is 0.
    drawPlatformChains(mockG, platform, 100, 0);
    expect(calls).toHaveLength(0);

    // Draws 2× left (x + 10) and right (x + width - 10) chains fading upward from 1 to 0.
    drawPlatformChains(mockG, platform, 100, 220);
    const styles = calls.filter((c) => c.color !== -1);
    expect(
      styles.some((s) => s.color === palette.chainDark && s.alpha === 1),
    ).toBe(true);
    expect(styles.some((s) => s.color === palette.chainLink)).toBe(true);
    const leftRingAlphas = styles
      .slice(0, styles.length / 2)
      .filter((s) => s.color === palette.chainDark)
      .map((s) => s.alpha ?? -1);
    expect(leftRingAlphas[0]).toBe(1);
    expect(leftRingAlphas[1]).toBe(1);
    for (let i = 2; i < leftRingAlphas.length; i++) {
      expect(leftRingAlphas[i] ?? 1).toBeLessThan(leftRingAlphas[i - 1] ?? 0);
    }
    const rects = calls.filter((c) => c.x !== undefined);
    expect(rects.some((r) => r.x === 100 + chainInsetPx - 2 && r.w === 4)).toBe(
      true,
    );
    expect(
      rects.some(
        (r) => r.x === 100 + platform.width - chainInsetPx - 2 && r.w === 4,
      ),
    ).toBe(true);
    expect(rects.some((r) => r.w === 12)).toBe(true);

    // Scales all link alphas by baseAlpha (0.5) below viewport.height.
    calls.length = 0;
    drawPlatformChains(
      mockG,
      platform,
      100,
      viewport.height + cameraConfig.cullBelowPx / 2,
    );
    const faded = calls.filter((c) => c.color !== -1);
    expect(faded[0]?.alpha).toBeCloseTo(0.5);
    expect(
      faded.every((s) => (s.alpha ?? 1) <= 0.5 && (s.alpha ?? 0) > 0),
    ).toBe(true);
  });
});
