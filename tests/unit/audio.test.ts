import { describe, expect, it, vi } from "vitest";
import {
  cueCooldownMs,
  hardLandingVyPxPerSec,
  SoundEffects,
} from "../../src/audio/SoundEffects";
import type { CueName } from "../../src/audio/SynthCues";
import {
  encodeWavDataUrl,
  synthesizeAmbientLoop,
  synthesizeTone,
} from "../../src/audio/SynthCues";
import { EventLoop } from "../../src/events/EventLoop";
import type { Events } from "../../src/events/types";

/** Create lightweight mock HTMLMediaElements for headless audio tests. */
function makeMockMedia() {
  return {
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    paused: true,
    loop: false,
    currentTime: 0,
    onended: null,
  } as unknown as HTMLMediaElement;
}

/** Build a full mock cue bank plus SoundEffects wrapper with fake clock. */
function createAudioHarness(initialMuted = false, best = 2) {
  const loop = new EventLoop<Events>();
  const music = makeMockMedia();
  const cues: Record<CueName, HTMLMediaElement> = {
    jump: makeMockMedia(),
    bounce: makeMockMedia(),
    land: makeMockMedia(),
    stomp: makeMockMedia(),
    best: makeMockMedia(),
    extraLife: makeMockMedia(),
    rescue: makeMockMedia(),
    bossClear: makeMockMedia(),
    die: makeMockMedia(),
    ui: makeMockMedia(),
  };
  let time = 100;
  let bestScore = best;
  const sfx = new SoundEffects({
    music,
    cues,
    initialMuted,
    getBestScore: () => bestScore,
    now: () => time,
  });
  const dispose = sfx.connect(loop);
  return {
    loop,
    music,
    cues,
    sfx,
    dispose,
    advance: (ms: number) => {
      time += ms;
    },
    setBest: (value: number) => {
      bestScore = value;
    },
  };
}

describe("SynthCues & SoundEffects", () => {
  it("encodes valid RIFF/WAVE headers with zero-amplitude fade endpoints", () => {
    const samples = synthesizeTone({
      startHz: 260,
      endHz: 520,
      durationSec: 0.05,
      volume: 0.2,
      wave: "triangle",
    });
    expect(Math.abs(samples[0] ?? 1)).toBe(0);
    expect(Math.abs(samples[samples.length - 1] ?? 1)).toBeLessThan(0.01);

    const url = encodeWavDataUrl(samples);
    expect(url).toMatch(/^data:audio\/wav;base64,/);
    const bytes = Uint8Array.from(atob(url.split(",")[1] ?? ""), (c) =>
      c.charCodeAt(0),
    );
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WAVE");
    expect(synthesizeAmbientLoop()).toMatch(/^data:audio\/wav;base64,/);
  });

  it("gates playback before gesture, maps all cues, and ignores soft landings", () => {
    const h = createAudioHarness();
    h.loop.emit({ type: "restart", seed: 1 });
    h.loop.emit({ type: "playerJumped", x: 0, y: 0 });
    expect(h.cues.jump.play).not.toHaveBeenCalled();

    // Activate on gesture; suppressed jump above must not consume cooldown.
    h.sfx.activate();
    h.loop.emit({ type: "playerJumped", x: 0, y: 0 });
    expect(h.cues.jump.play).toHaveBeenCalledTimes(1);

    h.loop.emit({ type: "playerBounced", platformId: 1, platformTop: 200 });
    expect(h.cues.bounce.play).toHaveBeenCalledTimes(1);

    h.loop.emit({
      type: "playerLanded",
      platformId: 0,
      platformTop: 560,
      impactVy: hardLandingVyPxPerSec - 1,
    });
    expect(h.cues.land.play).not.toHaveBeenCalled();
    h.loop.emit({
      type: "playerLanded",
      platformId: 0,
      platformTop: 560,
      impactVy: hardLandingVyPxPerSec,
    });
    expect(h.cues.land.play).toHaveBeenCalledTimes(1);

    h.loop.emit({ type: "enemyStomped", enemyId: 1, enemyTop: 300 });
    expect(h.cues.stomp.play).toHaveBeenCalledTimes(1);

    h.loop.emit({
      type: "extraLifeCollected",
      pickupId: 1,
      x: 100,
      y: -5840,
      lives: 1,
    });
    expect(h.cues.extraLife.play).toHaveBeenCalledTimes(1);

    h.loop.emit({
      type: "playerRescued",
      x: 100,
      y: 400,
      reason: "spike",
      livesRemaining: 0,
    });
    expect(h.cues.rescue.play).toHaveBeenCalledTimes(1);

    h.loop.emit({ type: "bossDefeated", tierIndex: 100, y: -5840 });
    expect(h.cues.bossClear.play).toHaveBeenCalledTimes(1);

    h.dispose();
  });

  it("enforces per-cue cooldown, once-per-run best chime, and standalone die/ui cues", () => {
    const h = createAudioHarness(false, 2);
    h.sfx.activate();
    h.loop.emit({ type: "restart", seed: 1 });

    h.loop.emit({ type: "playerJumped", x: 0, y: 0 });
    h.cues.jump.onended?.(new Event("ended"));
    h.advance(cueCooldownMs - 1);
    h.loop.emit({ type: "playerJumped", x: 0, y: 0 });
    expect(h.cues.jump.play).toHaveBeenCalledTimes(1);
    h.advance(1);
    h.loop.emit({ type: "playerJumped", x: 0, y: 0 });
    expect(h.cues.jump.play).toHaveBeenCalledTimes(2);

    h.loop.emit({ type: "scoreUpdated", score: 3 });
    h.loop.emit({ type: "scoreUpdated", score: 4 });
    expect(h.cues.best.play).toHaveBeenCalledTimes(1);

    // Pause blocks gameplay cues, while die & ui still play cleanly.
    h.sfx.setPaused(true);
    h.loop.emit({ type: "playerBounced", platformId: 1, platformTop: 200 });
    expect(h.cues.bounce.play).not.toHaveBeenCalled();
    h.loop.emit({ type: "playerDied", reason: "spike" });
    h.sfx.playUi();
    expect(h.cues.die.play).toHaveBeenCalledTimes(1);
    expect(h.cues.ui.play).toHaveBeenCalledTimes(1);

    // Mute stops everything including standalone cues; blur suspends and rewinds.
    h.loop.emit({ type: "audioMuteChanged", muted: true });
    expect(h.cues.die.pause).toHaveBeenCalled();
    h.advance(100);
    h.sfx.playUi();
    expect(h.cues.ui.play).toHaveBeenCalledTimes(1);

    h.loop.emit({ type: "audioMuteChanged", muted: false });
    h.sfx.suspendForBlur();
    expect(h.cues.ui.pause).toHaveBeenCalled();

    h.dispose();
    expect(h.music.currentTime).toBe(0);
    h.advance(100);
    h.loop.emit({ type: "playerDied", reason: "fall" });
    expect(h.cues.die.play).toHaveBeenCalledTimes(1);
  });
});
