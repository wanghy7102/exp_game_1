import { describe, expect, it } from "vitest";
import { VisualEffects } from "../../src/rendering/Effects";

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
});
