import { describe, expect, it, vi } from "vitest";
import { AudioManager } from "../../src/audio/AudioManager";
import {
  bossRushLeadMelody,
  bossRushTotalSteps,
} from "../../src/audio/BossRushScore";
import { leadMelody, totalSteps } from "../../src/audio/SongScore";
import {
  cueCooldownMs,
  hardLandingVyPxPerSec,
  SoundEffects,
} from "../../src/audio/SoundEffects";
import type { CueName } from "../../src/audio/SynthCues";
import {
  encodeWavDataUrl,
  synthesizeAmbientLoop,
  synthesizeAmbientLoopSamples,
  synthesizeBossRushLoopSamples,
  synthesizeTone,
} from "../../src/audio/SynthCues";
import {
  createWebAudioBank,
  type AudioContextCtor,
} from "../../src/audio/WebAudioBank";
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
  const bossRushMusic = makeMockMedia();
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
    bossRushMusic,
    cues,
    initialMuted,
    getBestScore: () => bestScore,
    now: () => time,
  });
  const dispose = sfx.connect(loop);
  return {
    loop,
    music,
    bossRushMusic,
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

    const song = synthesizeAmbientLoopSamples();
    expect(song).toHaveLength(282_240);
    expect(song).toEqual(synthesizeAmbientLoopSamples());
    let peak = 0;
    let allFinite = true;
    for (let i = 0; i < song.length; i++) {
      const value = song[i] ?? Number.NaN;
      if (!Number.isFinite(value)) allFinite = false;
      const sample = Math.abs(value);
      if (sample > peak) peak = sample;
    }
    expect(allFinite).toBe(true);
    expect(peak).toBeGreaterThan(0.15);
    expect(peak).toBeLessThanOrEqual(1);
    expect(Math.abs(song[0] ?? 1)).toBe(0);
    expect(Math.abs(song[song.length - 1] ?? 1)).toBe(0);

    // Climb battle theme uses the promoted G3–A4 (MIDI 55–69) D-minor register.
    const stepSum = leadMelody.reduce((sum, [, steps]) => sum + steps, 0);
    const minMidi = leadMelody.reduce(
      (min, [midi]) => (midi > 0 && midi < min ? midi : min),
      Infinity,
    );
    const maxMidi = leadMelody.reduce(
      (max, [midi]) => (midi > max ? midi : max),
      0,
    );
    expect(stepSum).toBe(totalSteps);
    expect(minMidi).toBeGreaterThanOrEqual(55);
    expect(maxMidi).toBeLessThanOrEqual(69);

    // Boss Rush epic theme: 10.24 s (225,792 samples), fast E-minor register (B3–B4 / MIDI 59–71).
    const rushSong = synthesizeBossRushLoopSamples();
    expect(rushSong).toHaveLength(225_792);
    expect(rushSong).toEqual(synthesizeBossRushLoopSamples());
    expect(rushSong).not.toEqual(song);
    let rushPeak = 0;
    let rushFinite = true;
    for (let i = 0; i < rushSong.length; i++) {
      const value = rushSong[i] ?? Number.NaN;
      if (!Number.isFinite(value)) rushFinite = false;
      const sample = Math.abs(value);
      if (sample > rushPeak) rushPeak = sample;
    }
    expect(rushFinite).toBe(true);
    expect(rushPeak).toBeGreaterThan(0.15);
    expect(rushPeak).toBeLessThanOrEqual(1);
    expect(Math.abs(rushSong[0] ?? 1)).toBe(0);
    expect(Math.abs(rushSong[rushSong.length - 1] ?? 1)).toBe(0);

    const rushStepSum = bossRushLeadMelody.reduce(
      (sum, [, steps]) => sum + steps,
      0,
    );
    const rushMinMidi = bossRushLeadMelody.reduce(
      (min, [midi]) => (midi > 0 && midi < min ? midi : min),
      Infinity,
    );
    const rushMaxMidi = bossRushLeadMelody.reduce(
      (max, [midi]) => (midi > max ? midi : max),
      0,
    );
    expect(rushStepSum).toBe(bossRushTotalSteps);
    expect(rushMinMidi).toBeGreaterThanOrEqual(59);
    expect(rushMaxMidi).toBeLessThanOrEqual(71);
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

  it("switches automatically between Climb and Boss Rush soundtracks and cleans up both on dispose", () => {
    const h = createAudioHarness(false, 0);
    h.sfx.activate();
    h.loop.emit({ type: "restart", seed: 1, mode: "bossRush" });
    expect(h.music.pause).toHaveBeenCalled();
    expect(h.music.currentTime).toBe(0);
    expect(h.bossRushMusic.play).toHaveBeenCalledTimes(1);

    h.bossRushMusic.currentTime = 4.2;
    h.loop.emit({ type: "restart", seed: 2, mode: "climb" });
    expect(h.bossRushMusic.pause).toHaveBeenCalled();
    expect(h.bossRushMusic.currentTime).toBe(0);
    expect(h.music.play).toHaveBeenCalledTimes(2);

    // Fixture mode stays on the Climb track even if mode is bossRush.
    h.loop.emit({
      type: "restart",
      seed: 3,
      mode: "bossRush",
      fixture: "boss",
    });
    expect(h.bossRushMusic.play).toHaveBeenCalledTimes(1);

    h.dispose();
    expect(h.music.currentTime).toBe(0);
    expect(h.bossRushMusic.currentTime).toBe(0);
  });

  it("restarts the song from 0 after pause, game over, and same-mode restart", () => {
    const h = createAudioHarness(false, 0);
    h.sfx.activate();
    h.loop.emit({ type: "restart", seed: 1, mode: "climb" });
    expect(h.music.play).toHaveBeenCalledTimes(2);

    // Pause mid-song rewinds Climb track to 0 and restarts on resume.
    h.music.currentTime = 4.5;
    h.sfx.setPaused(true);
    expect(h.music.pause).toHaveBeenCalled();
    expect(h.music.currentTime).toBe(0);
    h.sfx.setPaused(false);
    expect(h.music.currentTime).toBe(0);
    expect(h.music.play).toHaveBeenCalledTimes(3);

    // Pause while muted still rewinds to 0 before unmuting and resuming.
    h.music.currentTime = 1.9;
    h.loop.emit({ type: "audioMuteChanged", muted: true });
    h.sfx.setPaused(true);
    expect(h.music.currentTime).toBe(0);
    h.loop.emit({ type: "audioMuteChanged", muted: false });
    expect(h.music.play).toHaveBeenCalledTimes(3);
    h.sfx.setPaused(false);
    expect(h.music.play).toHaveBeenCalledTimes(4);

    // Game over pauses and rewinds; restarting same mode restarts from 0.
    h.music.currentTime = 6.2;
    h.loop.emit({ type: "playerDied", reason: "fall" });
    h.sfx.setPaused(true);
    expect(h.music.currentTime).toBe(0);
    h.music.currentTime = 2.0;
    h.loop.emit({ type: "restart", seed: 2, mode: "climb" });
    expect(h.music.currentTime).toBe(0);
    h.sfx.setPaused(false);
    expect(h.music.currentTime).toBe(0);
    expect(h.music.play).toHaveBeenCalledTimes(5);

    // Boss Rush behaves identically on pause and same-mode restart.
    h.loop.emit({ type: "restart", seed: 3, mode: "bossRush" });
    expect(h.bossRushMusic.play).toHaveBeenCalledTimes(1);
    h.bossRushMusic.currentTime = 3.8;
    h.sfx.setPaused(true);
    expect(h.bossRushMusic.currentTime).toBe(0);
    h.sfx.setPaused(false);
    expect(h.bossRushMusic.play).toHaveBeenCalledTimes(2);
    h.bossRushMusic.currentTime = 5.1;
    h.loop.emit({ type: "restart", seed: 4, mode: "bossRush" });
    expect(h.bossRushMusic.currentTime).toBe(0);
    expect(h.bossRushMusic.play).toHaveBeenCalledTimes(3);

    h.dispose();
  });

  it("survives unseekable HTMLAudio currentTime setters during mode switch, pause, blur, and standalone cues", () => {
    const throwingTrack = () =>
      ({
        play: vi.fn(async () => {}),
        pause: vi.fn(),
        paused: true,
        loop: false,
        onended: null,
        get currentTime() {
          return 0;
        },
        set currentTime(_v: number) {
          throw new Error("InvalidStateError");
        },
      }) as unknown as HTMLMediaElement;
    const loop = new EventLoop<Events>();
    const music = throwingTrack();
    const bossRushMusic = throwingTrack();
    const cues: Record<CueName, HTMLMediaElement> = {
      jump: makeMockMedia(),
      bounce: makeMockMedia(),
      land: makeMockMedia(),
      stomp: makeMockMedia(),
      best: makeMockMedia(),
      extraLife: makeMockMedia(),
      rescue: makeMockMedia(),
      bossClear: makeMockMedia(),
      die: throwingTrack(),
      ui: throwingTrack(),
    };
    const sfx = new SoundEffects({
      music,
      bossRushMusic,
      cues,
      initialMuted: false,
      getBestScore: () => 0,
    });
    const dispose = sfx.connect(loop);
    sfx.activate();
    expect(() => {
      loop.emit({ type: "restart", seed: 1, mode: "bossRush" });
      sfx.setPaused(true);
      sfx.setPaused(false);
      loop.emit({ type: "playerDied", reason: "fall" });
      sfx.playUi();
      sfx.suspendForBlur();
    }).not.toThrow();
    expect(bossRushMusic.play).toHaveBeenCalledTimes(2);
    expect(() => dispose()).not.toThrow();
  });
});

describe("WebAudioBank", () => {
  /** Create a controllable mock AudioContext constructor for unit tests. */
  function createMockAudioContextFactory() {
    type MockSource = {
      buffer: AudioBuffer | null;
      loop: boolean;
      onended: (() => void) | null;
      connect: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
    };
    const contexts: {
      state: AudioContextState | "interrupted";
      currentTime: number;
      sources: MockSource[];
      resume: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    }[] = [];

    const MockAudioContext = function MockAudioContext(this: unknown) {
      const ctx = {
        state: "suspended" as AudioContextState | "interrupted",
        currentTime: 0,
        destination: {},
        sources: [] as MockSource[],
        resume: vi.fn(async () => {
          if (ctx.state === "suspended" || ctx.state === "interrupted") {
            ctx.state = "running";
          }
        }),
        close: vi.fn(async () => {
          ctx.state = "closed";
        }),
        createBuffer: (_channels: number, length: number, rate: number) => {
          const data = new Float32Array(length);
          return {
            length,
            sampleRate: rate,
            duration: length / rate,
            getChannelData: () => data,
          };
        },
        createGain: () => ({
          gain: { value: 1 },
          connect: vi.fn(),
          disconnect: vi.fn(),
        }),
        createBufferSource: () => {
          const source: MockSource = {
            buffer: null,
            loop: false,
            onended: null,
            connect: vi.fn(),
            disconnect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
          };
          ctx.sources.push(source);
          return source;
        },
      };
      contexts.push(ctx);
      return ctx;
    } as unknown as AudioContextCtor;

    return { MockAudioContext, contexts };
  }

  it("creates AudioContext lazily, preserves music offset, and self-heals on suspend/close", async () => {
    const { MockAudioContext, contexts } = createMockAudioContextFactory();
    const bank = createWebAudioBank({
      sampleRate: 1000,
      music: { samples: new Float32Array(2000), volume: 0.5 },
      cues: { jump: { samples: new Float32Array(100), volume: 0.8 } },
      createContext: MockAudioContext,
    });

    expect(contexts).toHaveLength(0);
    await bank.music.play();
    expect(contexts).toHaveLength(1);
    const firstCtx = contexts[0];
    if (!firstCtx) throw new Error("Expected first AudioContext");
    expect(bank.music.paused).toBe(false);

    firstCtx.currentTime = 0.75;
    bank.music.pause();
    expect(bank.music.paused).toBe(true);
    expect(bank.music.currentTime).toBeCloseTo(0.75);

    await bank.music.play();
    expect(firstCtx.sources[1]?.start).toHaveBeenCalledWith(0, 0.75);

    // OS suspension/interruption reports paused so AudioManager retries cleanly.
    firstCtx.state = "interrupted";
    expect(bank.music.paused).toBe(true);
    await bank.music.play();
    expect(firstCtx.state).toBe("running");
    expect(bank.music.paused).toBe(false);

    // Unexpected context closure transparently creates a fresh AudioContext.
    firstCtx.state = "closed";
    expect(bank.music.paused).toBe(true);
    await bank.music.play();
    expect(contexts).toHaveLength(2);
    expect(bank.music.paused).toBe(false);

    bank.music.dispose?.();
    expect(contexts[1]?.close).toHaveBeenCalledTimes(1);
    expect(bank.music.currentTime).toBe(0);
  });

  it("plays overlapping polyphonic cues and stops all voices on pause", async () => {
    const { MockAudioContext, contexts } = createMockAudioContextFactory();
    const bank = createWebAudioBank({
      sampleRate: 1000,
      music: { samples: new Float32Array(1000), volume: 0.5 },
      cues: { jump: { samples: new Float32Array(100), volume: 0.8 } },
      createContext: MockAudioContext,
    });

    await bank.cues.jump.play();
    await bank.cues.jump.play();
    const ctx = contexts[0];
    if (!ctx) throw new Error("Expected AudioContext");
    expect(ctx.sources).toHaveLength(2);
    expect(bank.cues.jump.paused).toBe(false);

    bank.cues.jump.pause();
    expect(bank.cues.jump.paused).toBe(true);
    expect(ctx.sources[0]?.stop).toHaveBeenCalledTimes(1);
    expect(ctx.sources[1]?.stop).toHaveBeenCalledTimes(1);

    bank.music.dispose?.();
  });

  it("handles pending resume cancellation, rejection, overlapping end events, offsets, and start errors", async () => {
    let resolveResume: () => void = () => undefined;
    let shouldFailResume = false;
    let shouldThrowStart = false;
    const sources: {
      onended: (() => void) | null;
      disconnect: ReturnType<typeof vi.fn>;
    }[] = [];
    const ctx = {
      state: "suspended" as AudioContextState | "interrupted",
      currentTime: 0,
      destination: {},
      resume: vi.fn(
        () =>
          new Promise<void>((resolve, reject) => {
            if (shouldFailResume) {
              reject(new Error("blocked"));
              return;
            }
            resolveResume = () => {
              ctx.state = "running";
              resolve();
            };
          }),
      ),
      close: vi.fn(async () => {
        ctx.state = "closed";
      }),
      createBuffer: (_c: number, len: number, rate: number) => ({
        length: len,
        sampleRate: rate,
        duration: len / rate,
        getChannelData: () => new Float32Array(len),
      }),
      createGain: () => ({
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }),
      createBufferSource: () => {
        const s = {
          buffer: null,
          loop: false,
          onended: null as (() => void) | null,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(() => {
            if (shouldThrowStart) throw new Error("start failed");
          }),
          stop: vi.fn(),
        };
        sources.push(s);
        return s;
      },
    };
    const Ctor = function MockCtor() {
      return ctx;
    } as unknown as AudioContextCtor;

    const bank = createWebAudioBank({
      sampleRate: 1000,
      music: { samples: new Float32Array(2000), volume: 0.5 },
      cues: { jump: { samples: new Float32Array(100), volume: 0.8 } },
      createContext: Ctor,
    });

    // Non-finite and negative offsets clamp safely to 0.
    bank.music.currentTime = Number.NaN;
    expect(bank.music.currentTime).toBe(0);
    bank.music.currentTime = Number.POSITIVE_INFINITY;
    expect(bank.music.currentTime).toBe(0);
    bank.music.currentTime = -2;
    expect(bank.music.currentTime).toBe(0);
    bank.music.currentTime = 2.5;
    expect(bank.music.currentTime).toBeCloseTo(0.5);
    bank.music.currentTime = 0;

    // Pausing while resume() is pending prevents spawning a ghost voice.
    const pendingMusic = bank.music.play();
    bank.music.pause();
    resolveResume();
    await pendingMusic;
    expect(sources).toHaveLength(0);

    // Rejected resume leaves music paused cleanly.
    ctx.state = "suspended";
    shouldFailResume = true;
    await expect(bank.music.play()).rejects.toThrow("blocked");
    expect(bank.music.paused).toBe(true);

    // source.start() failure cleans up and disconnects nodes instead of leaking.
    ctx.state = "running";
    shouldThrowStart = true;
    await expect(bank.music.play()).rejects.toThrow("start failed");
    expect(bank.music.paused).toBe(true);
    expect(sources[0]?.disconnect).toHaveBeenCalledTimes(1);
    shouldThrowStart = false;

    // Overlapping cue only fires onended once the last voice finishes.
    const onEnded = vi.fn();
    bank.cues.jump.onended = onEnded;
    await bank.cues.jump.play();
    await bank.cues.jump.play();
    sources[1]?.onended?.();
    expect(onEnded).not.toHaveBeenCalled();
    expect(bank.cues.jump.paused).toBe(false);
    sources[2]?.onended?.();
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(bank.cues.jump.paused).toBe(true);

    // Unexpected context closure prunes active cue voices.
    await bank.cues.jump.play();
    expect(bank.cues.jump.paused).toBe(false);
    ctx.state = "closed";
    expect(bank.cues.jump.paused).toBe(true);

    // play() after dispose() is a clean no-op and creates no new AudioContext.
    bank.music.dispose?.();
    await bank.music.play();
    await bank.cues.jump.play();
    expect(bank.music.paused).toBe(true);
  });

  it("prevents ghost looping voices when switching/pausing tracks in the same tick on a running AudioContext", async () => {
    const { MockAudioContext, contexts } = createMockAudioContextFactory();
    const bank = createWebAudioBank({
      sampleRate: 1000,
      music: { samples: new Float32Array(2000), volume: 0.5 },
      bossRushMusic: { samples: new Float32Array(2000), volume: 0.6 },
      cues: { jump: { samples: new Float32Array(100), volume: 0.8 } },
      createContext: MockAudioContext,
    });
    if (!bank.bossRushMusic) throw new Error("Expected bossRushMusic track");

    // Start Climb so AudioContext is already running.
    await bank.music.play();
    const ctx = contexts[0];
    if (!ctx) throw new Error("Expected running AudioContext");
    expect(ctx.sources).toHaveLength(1);

    // Same-tick play + pause on Boss Rush must not spawn a ghost voice on the next microtask.
    const pendingRush = bank.bossRushMusic.play();
    bank.bossRushMusic.pause();
    await pendingRush;
    expect(ctx.sources).toHaveLength(1);
    expect(bank.bossRushMusic.paused).toBe(true);

    bank.music.dispose?.();
  });

  it("restarts WebAudio music from offset 0 after pause, setMusic restart, and mode switch", async () => {
    const { MockAudioContext, contexts } = createMockAudioContextFactory();
    const bank = createWebAudioBank({
      sampleRate: 1000,
      music: { samples: new Float32Array(2000), volume: 0.5 },
      bossRushMusic: { samples: new Float32Array(2000), volume: 0.6 },
      cues: { jump: { samples: new Float32Array(100), volume: 0.8 } },
      createContext: MockAudioContext,
    });
    if (!bank.bossRushMusic) throw new Error("Expected bossRushMusic track");
    const audio = new AudioManager(bank.music);
    audio.activate();
    await Promise.resolve();
    await Promise.resolve();
    const ctx = contexts[0];
    if (!ctx) throw new Error("Expected AudioContext");
    ctx.currentTime = 0.75;

    // Pause -> resume restarts Climb from offset 0.
    audio.pause(true);
    expect(bank.music.currentTime).toBe(0);
    audio.pause(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.sources[1]?.start).toHaveBeenCalledWith(0, 0);

    // Same-track setMusic(restart=true) while playing restarts from offset 0.
    ctx.currentTime = 1.4;
    audio.setMusic(bank.music, true);
    await Promise.resolve();
    await Promise.resolve();
    expect(bank.music.currentTime).toBe(0);
    expect(ctx.sources[2]?.start).toHaveBeenCalledWith(0, 0);

    // Switching Climb -> Boss Rush -> Climb starts each track from offset 0.
    ctx.currentTime = 2.0;
    audio.setMusic(bank.bossRushMusic, true);
    await Promise.resolve();
    await Promise.resolve();
    expect(bank.music.currentTime).toBe(0);
    expect(ctx.sources[3]?.start).toHaveBeenCalledWith(0, 0);

    ctx.currentTime = 2.9;
    audio.setMusic(bank.music, true);
    await Promise.resolve();
    await Promise.resolve();
    expect(bank.bossRushMusic.currentTime).toBe(0);
    expect(ctx.sources[4]?.start).toHaveBeenCalledWith(0, 0);

    audio.dispose();
  });
});
