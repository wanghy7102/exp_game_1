import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  bossBigConfig,
  bossMidConfig,
  cameraConfig,
  platformDefaults,
  platformSpikeConfig,
  startBaselineY,
  viewport,
} from "../../src/config";
import {
  backdropZoneAtBlock,
  drawBackdrop,
  skyColorAtBlock,
} from "../../src/rendering/DrawBackdrop";
import { drawBossEnemy } from "../../src/rendering/DrawBoss";
import {
  castleCrownHeightPx,
  castleFacadeDepthPx,
  drawCastleTop,
} from "../../src/rendering/DrawCastle";
import {
  drawMasonryBackdrop,
  drawNormalPlatform,
} from "../../src/rendering/DrawPrimitives";
import {
  drawRollerEnemy,
  rollerSpikeTipLengthPx,
} from "../../src/rendering/DrawRoller";
import {
  chainFadeHeightPx,
  chainInsetPx,
  computeChainAlpha,
  computeChainLinkAlpha,
  drawPlatformChains,
} from "../../src/rendering/DrawChains";
import {
  platformDropDistancePx,
  platformDropDownTicks,
  platformDropLayerDelayTicks,
  platformDropOvershootPx,
  platformDropReturnTicks,
  VisualEffects,
} from "../../src/rendering/Effects";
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

  it("drops platforms smoothly layer by layer, overshoots 30% of a block downward, returns smoothly to 0, and respects reducedMotion", () => {
    const fx = new VisualEffects();
    expect(platformDropOvershootPx).toBeCloseTo(blockHeightPx * 0.3, 6);

    fx.triggerPlatformDrop([42]);
    expect(fx.platformDropOffset(42)).toBe(-platformDropDistancePx);

    // Descent phase: strictly monotonic downward with zero screen shake to exact +30% block overshoot.
    let prev = fx.platformDropOffset(42);
    for (let t = 1; t <= platformDropDownTicks; t++) {
      fx.step();
      const curr = fx.platformDropOffset(42);
      expect(curr).toBeGreaterThan(prev);
      expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });
      prev = curr;
    }
    expect(prev).toBeCloseTo(platformDropOvershootPx, 6);

    // Return phase: strictly monotonic upward back to exact 0 with zero screen shake.
    for (let t = 1; t <= platformDropReturnTicks; t++) {
      fx.step();
      const curr = fx.platformDropOffset(42);
      expect(curr).toBeLessThan(prev);
      expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0 });
      prev = curr;
    }
    expect(prev).toBe(0);
    fx.step();
    expect(fx.platformDropOffset(42)).toBe(0);

    // Multi-layer cascade: same-layer platforms move together; higher layers wait their stagger delay.
    fx.triggerPlatformDrop([10, 11, 12, 13], [0, 1, 1, 2]);
    for (let t = 1; t <= platformDropLayerDelayTicks; t++) {
      fx.step();
      expect(fx.platformDropOffset(10)).toBeGreaterThan(
        -platformDropDistancePx,
      );
      expect(fx.platformDropOffset(11)).toBe(-platformDropDistancePx);
      expect(fx.platformDropOffset(12)).toBe(-platformDropDistancePx);
      expect(fx.platformDropOffset(13)).toBe(-platformDropDistancePx);
    }
    fx.step();
    expect(fx.platformDropOffset(11)).toBeGreaterThan(-platformDropDistancePx);
    expect(fx.platformDropOffset(11)).toBe(fx.platformDropOffset(12));
    expect(fx.platformDropOffset(13)).toBe(-platformDropDistancePx);

    // Layer 2 begins moving after 2 * platformDropLayerDelayTicks.
    for (let t = 1; t <= platformDropLayerDelayTicks; t++) fx.step();
    expect(fx.platformDropOffset(13)).toBeGreaterThan(-platformDropDistancePx);

    // Non-finite and negative layer values clamp safely to layer 0.
    fx.triggerPlatformDrop([20, 21], [-3, Number.NaN]);
    fx.step();
    expect(fx.platformDropOffset(20)).toBeGreaterThan(-platformDropDistancePx);
    expect(fx.platformDropOffset(21)).toBe(fx.platformDropOffset(20));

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

  it("fades and draws lighter-than-background platform chains symmetrically on both sides", () => {
    const luminance = (hex: number) => {
      const r = (hex >> 16) & 0xff;
      const g = (hex >> 8) & 0xff;
      const b = hex & 0xff;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    expect(luminance(palette.chainDark)).toBeGreaterThan(
      luminance(palette.background),
    );
    expect(luminance(palette.chainDark)).toBeGreaterThan(
      luminance(palette.masonry),
    );
    expect(luminance(palette.chainLink)).toBeGreaterThan(
      luminance(palette.chainDark),
    );
    expect(luminance(palette.chainLink)).toBeLessThan(
      luminance(palette.platformShadow),
    );
    expect(luminance(palette.chainLink)).toBeLessThan(
      luminance(palette.platformFill),
    );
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
    expect(chainFadeHeightPx).toBe(72);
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
    // Anchor + 4 rings at distAbove = 0, 20, 40, 60 (stops before 72 px fade cutoff).
    expect(leftRingAlphas).toHaveLength(5);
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

    // Dangerous chain colors are dark red (red dominant, brighter than bg/masonry, dimmer than stripe).
    const channels = (hex: number) => ({
      r: (hex >> 16) & 0xff,
      g: (hex >> 8) & 0xff,
      b: hex & 0xff,
    });
    for (const hex of [palette.dangerChainDark, palette.dangerChainLink]) {
      const { r, g, b } = channels(hex);
      expect(r).toBeGreaterThan(g);
      expect(r).toBeGreaterThan(b);
      expect(luminance(hex)).toBeGreaterThan(luminance(palette.background));
      expect(luminance(hex)).toBeGreaterThan(luminance(palette.masonry));
      expect(luminance(hex)).toBeLessThan(luminance(palette.dangerousStripe));
    }
    expect(luminance(palette.dangerChainLink)).toBeGreaterThan(
      luminance(palette.dangerChainDark),
    );

    // Dangerous platforms use exclusively dark red chain colors.
    calls.length = 0;
    drawPlatformChains(mockG, { ...platform, kind: "dangerous" }, 100, 220);
    const dangerColors = new Set(
      calls.filter((c) => c.color !== -1).map((c) => c.color),
    );
    expect(dangerColors).toEqual(
      new Set([palette.dangerChainDark, palette.dangerChainLink]),
    );

    // Bouncy platforms continue using default slate-blue chain colors.
    calls.length = 0;
    drawPlatformChains(mockG, { ...platform, kind: "bouncy" }, 100, 220);
    const bouncyColors = new Set(
      calls.filter((c) => c.color !== -1).map((c) => c.color),
    );
    expect(bouncyColors).toEqual(
      new Set([palette.chainDark, palette.chainLink]),
    );
  });
});

describe("drawBossEnemy HP bar", () => {
  const createMockGraphics = () => {
    const rects: {
      color: number;
      x: number;
      y: number;
      w: number;
      h: number;
    }[] = [];
    let activeColor = -1;
    const mockG = {
      fillStyle(color: number) {
        activeColor = color;
        return mockG;
      },
      fillRect(x: number, y: number, w: number, h: number) {
        rects.push({ color: activeColor, x, y, w, h });
        return mockG;
      },
    } as unknown as Phaser.GameObjects.Graphics;
    return { mockG, rects };
  };

  it("renders segmented HP rects within bar bounds at base HP", () => {
    const { mockG, rects } = createMockGraphics();
    const x = 100;
    const y = 200;
    drawBossEnemy(
      mockG,
      {
        id: 1,
        x,
        y,
        width: bossBigConfig.width,
        height: bossBigConfig.height,
        vx: -62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 9,
        maxHp: 9,
      },
      x,
      y,
    );
    const fillRects = rects.filter((r) => r.color === palette.bossHpFill);
    expect(fillRects).toHaveLength(9);
    for (const r of fillRects) {
      expect(r.x).toBeGreaterThanOrEqual(x);
      expect(r.x + r.w).toBeLessThanOrEqual(x + bossBigConfig.width);
      expect(r.w).toBeGreaterThanOrEqual(1);
    }
  });

  it("falls back to a bounded continuous proportional fill at very high Boss Rush HP", () => {
    const big = createMockGraphics();
    const x = 120;
    const y = 240;
    drawBossEnemy(
      big.mockG,
      {
        id: 2,
        x,
        y,
        width: bossBigConfig.width,
        height: bossBigConfig.height,
        vx: -62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 50,
        maxHp: 80,
      },
      x,
      y,
    );
    const bigFill = big.rects.filter((r) => r.color === palette.bossHpFill);
    expect(bigFill).toHaveLength(1);
    expect(bigFill[0]?.x).toBe(x);
    expect(bigFill[0]?.w).toBe(Math.round((50 / 80) * bossBigConfig.width));
    expect((bigFill[0]?.x ?? 0) + (bigFill[0]?.w ?? 0)).toBeLessThanOrEqual(
      x + bossBigConfig.width,
    );

    const mid = createMockGraphics();
    drawBossEnemy(
      mid.mockG,
      {
        id: 3,
        x,
        y,
        width: bossMidConfig.width,
        height: bossMidConfig.height,
        vx: 82,
        minX: 6,
        maxX: 474,
        kind: "bossMid",
        hp: 30,
        maxHp: 50,
      },
      x,
      y,
    );
    const midFill = mid.rects.filter((r) => r.color === palette.bossHpFill);
    expect(midFill).toHaveLength(1);
    expect(midFill[0]?.x).toBe(x);
    expect(midFill[0]?.w).toBe(Math.round((30 / 50) * bossMidConfig.width));
    expect((midFill[0]?.x ?? 0) + (midFill[0]?.w ?? 0)).toBeLessThanOrEqual(
      x + bossMidConfig.width,
    );

    // Zero HP at high maxHp draws no fill rect.
    const empty = createMockGraphics();
    drawBossEnemy(
      empty.mockG,
      {
        id: 4,
        x,
        y,
        width: bossBigConfig.width,
        height: bossBigConfig.height,
        vx: 62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 0,
        maxHp: 80,
      },
      x,
      y,
    );
    expect(
      empty.rects.filter((r) => r.color === palette.bossHpFill),
    ).toHaveLength(0);

    // 1 HP sliver at very high maxHp stays visible (1 px wide) and bounded.
    const sliver = createMockGraphics();
    drawBossEnemy(
      sliver.mockG,
      {
        id: 5,
        x,
        y,
        width: bossBigConfig.width,
        height: bossBigConfig.height,
        vx: 62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 1,
        maxHp: 200,
      },
      x,
      y,
    );
    const sliverFill = sliver.rects.filter(
      (r) => r.color === palette.bossHpFill,
    );
    expect(sliverFill).toHaveLength(1);
    expect(sliverFill[0]?.w).toBe(1);

    // hp > maxHp clamps cleanly to barWidth.
    const over = createMockGraphics();
    drawBossEnemy(
      over.mockG,
      {
        id: 6,
        x,
        y,
        width: bossBigConfig.width,
        height: bossBigConfig.height,
        vx: 62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 120,
        maxHp: 80,
      },
      x,
      y,
    );
    const overFill = over.rects.filter((r) => r.color === palette.bossHpFill);
    expect(overFill).toHaveLength(1);
    expect(overFill[0]?.w).toBe(bossBigConfig.width);
  });

  it("keeps segmented boss HP bars flush with consistent gaps at half-pixel widths and exact thresholds", () => {
    const x = 100;
    const y = 200;

    // bossMid at maxHp 6 (Wave 7-8), 10 (Wave 15-16), 18 (Wave 31-32) yields .5 segWidths.
    for (const maxHp of [6, 10, 18]) {
      const { mockG, rects } = createMockGraphics();
      drawBossEnemy(
        mockG,
        {
          id: maxHp,
          x,
          y,
          width: bossMidConfig.width,
          height: bossMidConfig.height,
          vx: 82,
          minX: 6,
          maxX: 474,
          kind: "bossMid",
          hp: maxHp,
          maxHp,
        },
        x,
        y,
      );
      const fills = rects.filter((r) => r.color === palette.bossHpFill);
      expect(fills).toHaveLength(maxHp);
      expect(fills[0]?.x).toBe(x);
      const last = fills[fills.length - 1];
      expect((last?.x ?? 0) + (last?.w ?? 0)).toBe(x + bossMidConfig.width);
      for (let i = 1; i < fills.length; i++) {
        const prev = fills[i - 1];
        const curr = fills[i];
        expect(curr?.x).toBe((prev?.x ?? 0) + (prev?.w ?? 0) + 1);
      }
    }

    // Exact segmented -> continuous fallback thresholds: bossBig 34 vs 35, bossMid 22 vs 23.
    const countFillRects = (
      kind: "bossBig" | "bossMid",
      width: number,
      height: number,
      maxHp: number,
    ) => {
      const { mockG, rects } = createMockGraphics();
      drawBossEnemy(
        mockG,
        {
          id: maxHp,
          x,
          y,
          width,
          height,
          vx: 62,
          minX: 6,
          maxX: 474,
          kind,
          hp: maxHp,
          maxHp,
        },
        x,
        y,
      );
      return rects.filter((r) => r.color === palette.bossHpFill).length;
    };
    expect(
      countFillRects("bossBig", bossBigConfig.width, bossBigConfig.height, 34),
    ).toBe(34);
    expect(
      countFillRects("bossBig", bossBigConfig.width, bossBigConfig.height, 35),
    ).toBe(1);
    expect(
      countFillRects("bossMid", bossMidConfig.width, bossMidConfig.height, 22),
    ).toBe(22);
    expect(
      countFillRects("bossMid", bossMidConfig.width, bossMidConfig.height, 23),
    ).toBe(1);
  });
});

describe("drawNormalPlatform surface spikes", () => {
  it("renders crimson trim and exact spike triangles only when spikes are present", () => {
    const createMockGraphics = () => {
      const colors: number[] = [];
      const triangles: { yBase: number; yApex: number }[] = [];
      let active = -1;
      const mockG = {
        fillStyle(color: number) {
          active = color;
          return mockG;
        },
        lineStyle() {
          return mockG;
        },
        lineBetween() {
          return mockG;
        },
        fillRect() {
          colors.push(active);
          return mockG;
        },
        fillTriangle(_x1: number, y1: number, _x2: number, y2: number) {
          colors.push(active);
          triangles.push({ yBase: y1, yApex: y2 });
          return mockG;
        },
      } as unknown as Phaser.GameObjects.Graphics;
      return { mockG, colors, triangles };
    };

    const plain = createMockGraphics();
    drawNormalPlatform(
      plain.mockG,
      {
        id: 1,
        x: 100,
        y: 300,
        width: platformDefaults.normalWidth,
        height: platformDefaults.height,
        kind: "normal",
      },
      100,
      300,
    );
    expect(plain.colors).not.toContain(palette.spikeBase);
    expect(plain.colors).not.toContain(palette.spikeTip);
    expect(plain.colors).not.toContain(palette.dangerousFill);
    expect(plain.triangles).toHaveLength(0);

    const spiked = createMockGraphics();
    drawNormalPlatform(
      spiked.mockG,
      {
        id: 2,
        x: 100,
        y: 300,
        width: platformDefaults.normalWidth,
        height: platformDefaults.height,
        kind: "normal",
        spikes: { offsetX: 0, width: platformSpikeConfig.widthPx },
      },
      100,
      300,
    );
    expect(spiked.colors).toContain(palette.dangerousFill);
    expect(spiked.colors).toContain(palette.dangerousStripe);
    expect(spiked.colors).toContain(palette.spikeBase);
    expect(spiked.colors).toContain(palette.spikeTip);
    expect(spiked.triangles).toHaveLength(2);
    for (const tri of spiked.triangles) {
      expect(tri.yBase - tri.yApex).toBe(platformSpikeConfig.heightPx);
    }
  });
});

describe("drawBackdrop altitude zones", () => {
  const captureDraw = (
    cameraTop: number,
    animTicks = 0,
    reducedMotion = false,
  ) => {
    const calls: {
      color: number;
      alpha?: number;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    }[] = [];
    let activeColor = -1;
    let activeAlpha: number | undefined;
    const mockG = {
      fillStyle(color: number, alpha?: number) {
        activeColor = color;
        activeAlpha = alpha;
        return mockG;
      },
      fillRect(x: number, y: number, w: number, h: number) {
        calls.push({ color: activeColor, alpha: activeAlpha, x, y, w, h });
        return mockG;
      },
    } as unknown as Phaser.GameObjects.Graphics;
    drawBackdrop(mockG, cameraTop, animTicks, reducedMotion);
    return calls;
  };

  it("maps climbing block heights to original (0..25), hills (25..31), sky (31..131), and space (131+)", () => {
    expect(backdropZoneAtBlock(Number.NaN)).toBe("original");
    expect(backdropZoneAtBlock(-5)).toBe("original");
    expect(backdropZoneAtBlock(0)).toBe("original");
    expect(backdropZoneAtBlock(24.99)).toBe("original");
    expect(backdropZoneAtBlock(25)).toBe("hills");
    expect(backdropZoneAtBlock(28)).toBe("hills");
    expect(backdropZoneAtBlock(30.99)).toBe("hills");
    expect(backdropZoneAtBlock(31)).toBe("sky");
    expect(backdropZoneAtBlock(80)).toBe("sky");
    expect(backdropZoneAtBlock(130.99)).toBe("sky");
    expect(backdropZoneAtBlock(131)).toBe("space");
    expect(backdropZoneAtBlock(250)).toBe("space");
  });

  it("interpolates sky colors smoothly from horizon blue to deep space void", () => {
    expect(skyColorAtBlock(Number.NaN)).toBe(palette.skyLow);
    expect(skyColorAtBlock(31)).toBe(palette.skyLow);
    const midSky = skyColorAtBlock(65);
    expect(midSky).not.toBe(palette.skyLow);
    expect(midSky).not.toBe(palette.skyMid);
    expect(skyColorAtBlock(95)).toBe(palette.skyMid);
    const upperSky = skyColorAtBlock(110);
    expect(upperSky).not.toBe(palette.skyMid);
    expect(upperSky).not.toBe(palette.skyHigh);
    expect(skyColorAtBlock(125)).toBe(palette.skyHigh);
    expect(skyColorAtBlock(131)).toBe(palette.spaceBg);
    expect(skyColorAtBlock(300)).toBe(palette.spaceBg);
  });

  it("omits whole masonry bricks above minWorldY and transitions seamlessly at block 25", () => {
    const rects: { y: number; h: number }[] = [];
    const mockG = {
      fillStyle: () => mockG,
      fillRect: (_x: number, y: number, _w: number, h: number) => {
        rects.push({ y, h });
        return mockG;
      },
    } as unknown as Phaser.GameObjects.Graphics;
    drawMasonryBackdrop(mockG, 0, 200);
    expect(rects.length).toBeGreaterThan(0);
    for (const r of rects) {
      expect(r.y).toBeGreaterThanOrEqual(200);
      expect(r.h).toBe(22);
    }

    // Exact seam: cameraTop = -1040 + castleFacadeDepthPx stays pure original tower,
    // while 1 px higher (-1040 + castleFacadeDepthPx - 1) reveals the lowest quoin pixel at y = 0.
    const pureOriginalColors = new Set(
      captureDraw(-1040 + castleFacadeDepthPx).map((c) => c.color),
    );
    expect(pureOriginalColors).toEqual(
      new Set([palette.background, palette.masonry]),
    );
    const quoinEntering = captureDraw(-1040 + castleFacadeDepthPx - 1).filter(
      (c) => c.color === palette.masonry && c.y === -5,
    );
    expect(quoinEntering.length).toBe(2);

    // cameraTop = -1040 (towerTopScreenY = 0) draws the castle parapet facade without hills yet.
    const facadeColors = new Set(captureDraw(-1040).map((c) => c.color));
    expect(facadeColors.has(palette.towerRim)).toBe(true);
    expect(facadeColors.has(palette.castleBevel)).toBe(true);
    expect(facadeColors.has(palette.castleSlit)).toBe(true);
    expect(facadeColors.has(palette.hillNear)).toBe(false);

    // cameraTop = -1041 (towerTopScreenY = 1) reveals hills + castle battlements + intact masonry.
    const seamHigh = captureDraw(-1041);
    const seamHighColors = new Set(seamHigh.map((c) => c.color));
    expect(seamHighColors.has(palette.towerRim)).toBe(true);
    expect(seamHighColors.has(palette.castleBevel)).toBe(true);
    expect(seamHighColors.has(palette.castleBanner)).toBe(true);
    expect(seamHighColors.has(palette.hillNear)).toBe(true);
    for (const brick of seamHigh.filter((c) => c.color === palette.masonry)) {
      const y = brick.y ?? 0;
      const bottom = y + (brick.h ?? 0);
      // Masonry belongs either to the tower shaft below the castle facade (>= 1) or inside the crown (<= 1).
      expect(y >= 1 || bottom <= 1).toBe(true);
    }

    // Castle crown remains drawn through towerTopScreenY = viewport.height + castleCrownHeightPx - 1.
    const crownLastPixel = captureDraw(
      -1040 - viewport.height - castleCrownHeightPx + 1,
    ).filter(
      (c) => c.color === palette.castleBevel && c.y === viewport.height - 1,
    );
    expect(crownLastPixel.length).toBe(2);
    const crownGone = new Set(
      captureDraw(-1040 - viewport.height - castleCrownHeightPx).map(
        (c) => c.color,
      ),
    );
    expect(crownGone.has(palette.castleBanner)).toBe(false);
  });

  it("locks tower masonry bricks to the castle wall so climbing never slices or eats them", () => {
    const shaftBricksAt = (cameraTop: number) =>
      captureDraw(cameraTop).filter(
        (c) => c.color === palette.masonry && (c.w ?? 0) >= 52,
      );
    const lowCameraTop = -1100;
    const highCameraTop = -1260;
    const lowTopY = -1040 - lowCameraTop;
    const highTopY = -1040 - highCameraTop;
    const lowBricks = shaftBricksAt(lowCameraTop);
    const highBricks = shaftBricksAt(highCameraTop);
    expect(lowBricks.length).toBeGreaterThan(0);
    expect(highBricks.length).toBeGreaterThan(0);
    for (const b of [...lowBricks, ...highBricks]) {
      expect(b.h).toBe(22);
    }
    for (const b of lowBricks) {
      expect(b.y).toBeGreaterThan(lowTopY + castleFacadeDepthPx);
    }
    for (const b of highBricks) {
      expect(b.y).toBeGreaterThan(highTopY + castleFacadeDepthPx);
    }
    // Every brick visible in both frames keeps the exact same offset relative to the castle roofline.
    const lowOffsets = new Map(
      lowBricks.map((b) => [`${b.x ?? 0}:${(b.y ?? 0) - lowTopY}`, b]),
    );
    let sharedCount = 0;
    for (const b of highBricks) {
      const key = `${b.x ?? 0}:${(b.y ?? 0) - highTopY}`;
      if (lowOffsets.has(key)) sharedCount++;
    }
    expect(sharedCount).toBe(highBricks.length);
  });

  it("draws castle battlements, slits, and pennants connected seamlessly to the original tower", () => {
    const captureCastle = (animTicks: number, reducedMotion: boolean) => {
      const rects: {
        color: number;
        x: number;
        y: number;
        w: number;
        h: number;
      }[] = [];
      let color = -1;
      const mockG = {
        fillStyle(next: number) {
          color = next;
          return mockG;
        },
        fillRect(x: number, y: number, w: number, h: number) {
          rects.push({ color, x, y, w, h });
          return mockG;
        },
      } as unknown as Phaser.GameObjects.Graphics;
      drawCastleTop(mockG, 300, animTicks, reducedMotion);
      return rects;
    };

    const frameA = captureCastle(0, false);
    const frameB = captureCastle(12, false);
    const colors = new Set(frameA.map((r) => r.color));
    expect(colors.has(palette.background)).toBe(true);
    expect(colors.has(palette.masonry)).toBe(true);
    expect(colors.has(palette.wallMortar)).toBe(true);
    expect(colors.has(palette.towerRim)).toBe(true);
    expect(colors.has(palette.castleBevel)).toBe(true);
    expect(colors.has(palette.castleSlit)).toBe(true);
    expect(colors.has(palette.castleBanner)).toBe(true);
    expect(frameB).not.toEqual(frameA);
    // Pin crown/facade constants to actual drawn vertical bounds.
    expect(Math.min(...frameA.map((r) => r.y))).toBe(300 - castleCrownHeightPx);
    expect(Math.max(...frameA.map((r) => r.y + r.h))).toBe(
      300 + castleFacadeDepthPx,
    );
    // No full-width solid strip or bright towerRim block cuts off below the roofline seam.
    const innerWidth = viewport.width - 12;
    for (const r of frameA) {
      if (r.y + r.h > 300) {
        expect(r.w).toBeLessThan(innerWidth);
      }
      if (r.color === palette.towerRim) {
        expect(r.y + r.h).toBeLessThanOrEqual(304);
      }
    }
    // Parapet corbels are centered symmetrically between the flanking watchtowers (13 px margins).
    const corbels = frameA.filter(
      (r) =>
        r.color === palette.wallMortar &&
        r.y === 306 &&
        r.w === 10 &&
        r.x >= 62 &&
        r.x + r.w <= 418,
    );
    expect(corbels.length).toBe(17);
    expect((corbels[0]?.x ?? 0) - 62).toBe(
      418 - ((corbels[corbels.length - 1]?.x ?? 0) + 10),
    );
    // Keep castle geometry strictly inside the playable tower walls [6, 474] on both wave frames.
    for (const r of [...frameA, ...frameB]) {
      expect(r.x).toBeGreaterThanOrEqual(6);
      expect(r.x + r.w).toBeLessThanOrEqual(viewport.width - 6);
    }
    // Under reducedMotion, pennant flags stay completely static.
    expect(captureCastle(0, true)).toEqual(captureCastle(12, true));
  });

  it("wraps sky clouds smoothly without jumping and twinkles space stars when reducedMotion is off", () => {
    const skyCameraTop =
      startBaselineY - 70 * blockHeightPx - viewport.height / 2;
    const beforeWrap = captureDraw(skyCameraTop, 1919, false).filter(
      (c) => c.color === palette.cloudBody,
    );
    const afterWrap = captureDraw(skyCameraTop, 1920, false).filter(
      (c) => c.color === palette.cloudBody,
    );
    expect(beforeWrap.length).toBeGreaterThan(0);
    expect(afterWrap).toHaveLength(beforeWrap.length);
    for (let i = 0; i < beforeWrap.length; i++) {
      const dx = (afterWrap[i]?.x ?? 0) - (beforeWrap[i]?.x ?? 0);
      // Each cloud advances <= 1 px or wraps strictly past viewport.width off-screen.
      expect(dx >= -viewport.width - 120 && dx <= 1).toBe(true);
    }

    // Space stars twinkle when reducedMotion is false.
    const spaceCameraTop =
      startBaselineY - 160 * blockHeightPx - viewport.height / 2;
    const starsA = captureDraw(spaceCameraTop, 0, false).filter(
      (c) => c.color === palette.spaceStar || c.color === palette.spaceStarWarm,
    );
    const starsB = captureDraw(spaceCameraTop, 25, false).filter(
      (c) => c.color === palette.spaceStar || c.color === palette.spaceStarWarm,
    );
    expect(starsB.map((s) => s.alpha)).not.toEqual(starsA.map((s) => s.alpha));
  });

  it("renders exact original tower, rolling hills, sky clouds, and static reduced-motion space", () => {
    // Original zone (cameraTop = 0): only background + masonry.
    const original = captureDraw(0);
    const originalColors = new Set(original.map((c) => c.color));
    expect(originalColors).toEqual(
      new Set([palette.background, palette.masonry]),
    );

    // Hills zone centered near block 27: hills + towerRim + masonry clipped below tower top.
    const hillsCameraTop =
      startBaselineY - 27 * blockHeightPx - viewport.height / 2;
    const hills = captureDraw(hillsCameraTop);
    const hillsColors = new Set(hills.map((c) => c.color));
    expect(hillsColors.has(palette.hillFar)).toBe(true);
    expect(hillsColors.has(palette.hillMid)).toBe(true);
    expect(hillsColors.has(palette.hillNear)).toBe(true);
    expect(hillsColors.has(palette.towerRim)).toBe(true);
    expect(hillsColors.has(palette.masonry)).toBe(true);

    // Sky zone centered near block 70: gradient + clouds, zero masonry or hills.
    const skyCameraTop =
      startBaselineY - 70 * blockHeightPx - viewport.height / 2;
    const sky = captureDraw(skyCameraTop);
    const skyColors = new Set(sky.map((c) => c.color));
    expect(skyColors.has(palette.cloudBody)).toBe(true);
    expect(skyColors.has(palette.cloudHighlight)).toBe(true);
    expect(skyColors.has(palette.masonry)).toBe(false);
    expect(skyColors.has(palette.hillNear)).toBe(false);

    // Space zone centered near block 160: space void + nebula + stars, frozen under reducedMotion.
    const spaceCameraTop =
      startBaselineY - 160 * blockHeightPx - viewport.height / 2;
    const space = captureDraw(spaceCameraTop, 10, true);
    const spaceColors = new Set(space.map((c) => c.color));
    expect(spaceColors.has(palette.spaceBg)).toBe(true);
    expect(
      spaceColors.has(palette.spaceNebulaA) ||
        spaceColors.has(palette.spaceNebulaB),
    ).toBe(true);
    expect(spaceColors.has(palette.spaceStar)).toBe(true);
    expect(spaceColors.has(palette.spaceStarWarm)).toBe(true);
    expect(captureDraw(spaceCameraTop, 99, true)).toEqual(space);
  });
});

describe("drawRollerEnemy", () => {
  const captureRoller = (
    rollAngle: number,
    reducedMotion: boolean,
    vx = 85,
  ) => {
    const ops: { kind: string; color: number; coords: number[] }[] = [];
    let color = -1;
    const mockG = {
      fillStyle(next: number) {
        color = next;
        return mockG;
      },
      fillTriangle(
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        x3: number,
        y3: number,
      ) {
        ops.push({ kind: "tri", color, coords: [x1, y1, x2, y2, x3, y3] });
        return mockG;
      },
      fillPoints(points: { x: number; y: number }[]) {
        ops.push({
          kind: "poly",
          color,
          coords: points.flatMap((p) => [p.x, p.y]),
        });
        return mockG;
      },
      fillRect(x: number, y: number, w: number, h: number) {
        ops.push({ kind: "rect", color, coords: [x, y, w, h] });
        return mockG;
      },
    } as unknown as Phaser.GameObjects.Graphics;
    drawRollerEnemy(
      mockG,
      {
        id: 1,
        x: 100,
        y: 200,
        width: 28,
        height: 28,
        vx,
        vy: 0,
        rollAngle,
        minX: 6,
        maxX: 474,
        kind: "roller",
      },
      100,
      200,
      reducedMotion,
    );
    return ops;
  };

  it("draws a spiky armored creature with directional eyes and freezes shell spin under reducedMotion", () => {
    const frameRight = captureRoller(0, false, 85);
    const frameSpun = captureRoller(0.8, false, 85);
    const frameLeft = captureRoller(0, false, -85);
    const tris = frameRight.filter((o) => o.kind === "tri");
    expect(tris).toHaveLength(8);
    // Verify low-profile flat spike proportions: tip radius = 14 + rollerSpikeTipLengthPx, base wider than height.
    for (const tri of tris) {
      const [lx = 0, ly = 0, tx = 0, ty = 0, rx = 0, ry = 0] = tri.coords;
      expect(Math.hypot(tx - 114, ty - 214)).toBeCloseTo(
        14 + rollerSpikeTipLengthPx,
        5,
      );
      const baseWidth = Math.hypot(rx - lx, ry - ly);
      const midX = (lx + rx) / 2;
      const midY = (ly + ry) / 2;
      const height = Math.hypot(tx - midX, ty - midY);
      expect(baseWidth).toBeGreaterThan(height);
    }
    const colors = new Set(frameRight.map((o) => o.color));
    expect(colors.has(palette.spikeBase)).toBe(true);
    expect(colors.has(palette.spikeTip)).toBe(true);
    expect(colors.has(palette.rollerRim)).toBe(true);
    expect(colors.has(palette.rollerBody)).toBe(true);
    expect(colors.has(palette.dangerousStripe)).toBe(true);
    expect(colors.has(palette.enemyBody)).toBe(true);
    expect(colors.has(palette.enemyEye)).toBe(true);
    expect(colors.has(palette.totemHighlight)).toBe(true);
    // Shell rotates with rollAngle when motion is enabled, and stays frozen under reducedMotion.
    expect(frameSpun).not.toEqual(frameRight);
    expect(captureRoller(0, true, 85)).toEqual(captureRoller(0.8, true, 85));
    // Eyes shift horizontally to look in the rolling direction.
    const rightEyes = frameRight.filter(
      (o) => o.kind === "rect" && o.color === palette.totemHighlight,
    );
    const leftEyes = frameLeft.filter(
      (o) => o.kind === "rect" && o.color === palette.totemHighlight,
    );
    expect(rightEyes[0]?.coords[0]).toBeGreaterThan(
      leftEyes[0]?.coords[0] ?? 0,
    );
    // Upright face elements (eyes, brows, pupils, mouth, fangs, curved chin) stay inside faceRadius.
    const cx = 114;
    const cy = 214;
    const faceRadius = 14 * 0.72;
    const faceColors = new Set<number>([
      palette.enemyEye,
      palette.totemHighlight,
      palette.rollerBody,
    ]);
    for (const vx of [-85, 0, 85]) {
      const frame = captureRoller(0, false, vx);
      const chin = frame.filter(
        (o) => o.kind === "poly" && o.color === palette.rollerBody,
      );
      expect(chin).toHaveLength(1);
      for (let i = 0; i < (chin[0]?.coords.length ?? 0); i += 2) {
        const dx = (chin[0]?.coords[i] ?? 0) - cx;
        const dy = (chin[0]?.coords[i + 1] ?? 0) - cy;
        expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(faceRadius + 0.01);
      }
      for (const o of frame) {
        if (o.kind !== "rect" || !faceColors.has(o.color)) continue;
        const [rx = 0, ry = 0, rw = 0, rh = 0] = o.coords;
        for (const [px, py] of [
          [rx, ry],
          [rx + rw, ry],
          [rx, ry + rh],
          [rx + rw, ry + rh],
        ]) {
          expect(
            Math.hypot((px ?? 0) - cx, (py ?? 0) - cy),
          ).toBeLessThanOrEqual(faceRadius + 0.01);
        }
      }
    }
    // Face geometry remains upright/identical while the spiked shell spins.
    const faceOnly = (ops: ReturnType<typeof captureRoller>) =>
      ops.filter(
        (o) =>
          o.color === palette.enemyBody ||
          o.color === palette.rollerBody ||
          o.color === palette.enemyEye ||
          o.color === palette.totemHighlight,
      );
    expect(faceOnly(frameSpun)).toEqual(faceOnly(frameRight));
  });
});
