import { it, expect, vi } from "vitest";
import { InputManager } from "../../src/input/InputManager";
import { AudioManager } from "../../src/audio/AudioManager";
import {
  bossRushRankingKey,
  climbRankingKey,
  localRanking,
  readLocalRanking,
  StorageAdapter,
} from "../../src/storage/StorageAdapter";
import { projectPointer } from "../../src/rendering/Viewport";
it("buffers taps once and clears stale input", () => {
  const keys = new InputManager<string>();
  keys.update("move", true);
  keys.update("fire", true);
  keys.update("fire", false);
  expect(keys.active("move")).toBe(true);
  expect(keys.consume("fire")).toBe(true);
  expect(keys.consume("fire")).toBe(false);
  keys.clear();
  expect(keys.consume("move")).toBe(false);
  expect(keys.active("move")).toBe(false);
});
it("recovers from corrupt data and denied writes", () => {
  const db = new StorageAdapter(
    "test:v1",
    (v): v is number => Number.isSafeInteger(v),
    () => 0,
    {
      getItem: () => "{",
      setItem: () => {
        throw Error("quota");
      },
    },
  );
  expect(db.read()).toBe(0);
  expect(db.write(10)).toBe(false);
  expect(db.read()).toBe(10);
  expect(() => db.write(NaN)).toThrow();
});
it("preserves sequential cross-tab scores, ties and limits", async () => {
  let data = "[]";
  const store = {
    getItem: () => data,
    setItem: (_: string, value: string) => {
      data = value;
    },
  };
  const a = localRanking(3, store),
    b = localRanking(3, store);
  await a.submit(3);
  await b.submit(3);
  await a.submit(1);
  expect(await b.submit(7)).toEqual([7, 3, 3]);
  await expect(b.submit(-1)).rejects.toThrow();
  expect(readLocalRanking(3, store)).toEqual([7, 3, 3]);
  expect(data).toBe("[7,3,3]");
  expect(
    readLocalRanking(3, { getItem: () => "{corrupt", setItem: () => {} }),
  ).toEqual([]);
});
it("gates playback and tears down music and effects", () => {
  const media = () =>
    ({
      play: vi.fn(async () => {}),
      pause: vi.fn(),
      paused: true,
      currentTime: 5,
    }) as unknown as HTMLMediaElement;
  const music = media(),
    cue = media(),
    audio = new AudioManager(music);
  audio.play(cue);
  expect(cue.play).not.toHaveBeenCalled();
  audio.activate();
  audio.play(cue);
  audio.pause(true);
  expect(cue.onended).toBeNull();
  expect(cue.pause).toHaveBeenCalledOnce();
  audio.setMuted(true);
  audio.pause(false);
  expect(music.play).toHaveBeenCalledOnce();
  audio.setMuted(false);
  audio.dispose();
  audio.activate();
  expect(music.currentTime).toBe(0);
  expect(music.play).toHaveBeenCalledTimes(2);
});
it("ignores margins and scales pointer coordinates", () => {
  const bounds = {
    left: 20,
    top: 10,
    right: 220,
    bottom: 110,
    width: 200,
    height: 100,
  } as DOMRectReadOnly;
  const size = { width: 400, height: 200 };
  expect(projectPointer(120, 60, bounds, size)).toEqual({ x: 200, y: 100 });
  expect(projectPointer(220, 60, bounds, size)).toBeNull();
});
it("retains a failed write when even reading preferences is blocked", () => {
  const broken = () => {
    throw new Error("blocked");
  };
  const memory = new StorageAdapter(
    "blocked:v1",
    (v): v is boolean => typeof v === "boolean",
    () => false,
    { getItem: broken, setItem: broken },
  );
  expect(memory.read()).toBe(false);
  expect(memory.write(true)).toBe(false);
  expect(memory.read()).toBe(true);
});

it("ignores AbortError and stale rejections while allowing cue retriggers", async () => {
  let rejectFirst: (err: Error) => void = () => undefined;
  let calls = 0;
  const music = {
    loop: false,
    paused: true,
    currentTime: 0,
    onended: null,
    play: vi.fn(() => {
      calls++;
      if (calls === 1) {
        return new Promise<void>((_, reject) => {
          rejectFirst = reject;
        });
      }
      return Promise.resolve();
    }),
    pause: vi.fn(),
  };
  const cue = {
    loop: false,
    paused: true,
    currentTime: 0.9,
    onended: null as ((ev: Event) => unknown) | null,
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
  };
  const audio = new AudioManager(music);
  audio.activate();
  audio.pause(true);
  const abortErr = new Error("interrupted");
  abortErr.name = "AbortError";
  rejectFirst(abortErr);
  await Promise.resolve();
  audio.pause(false);
  expect(music.play).toHaveBeenCalledTimes(2);

  // Retriggering rewinds currentTime and plays again even without prior onended.
  audio.play(cue);
  expect(cue.currentTime).toBe(0);
  cue.currentTime = 0.08;
  audio.play(cue);
  expect(cue.currentTime).toBe(0);
  expect(cue.play).toHaveBeenCalledTimes(2);
});

it("ignores stale NotAllowedError after a newer activate and resets on active rejection", async () => {
  const rejectors: ((err: Error) => void)[] = [];
  const music = {
    loop: false,
    paused: true,
    currentTime: 0,
    onended: null,
    play: vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          rejectors.push(reject);
        }),
    ),
    pause: vi.fn(),
  };
  const audio = new AudioManager(music);
  audio.activate();
  audio.pause(true);
  audio.pause(false);
  expect(music.play).toHaveBeenCalledTimes(2);

  const notAllowed = new Error("blocked");
  notAllowed.name = "NotAllowedError";
  // First rejection is stale and must not disable audio.
  rejectors[0]?.(notAllowed);
  await Promise.resolve();
  const cue = {
    loop: false,
    paused: true,
    currentTime: 0,
    onended: null,
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
  };
  audio.play(cue);
  expect(cue.play).toHaveBeenCalledTimes(1);

  // Active rejection disables playback until the next activate() gesture.
  rejectors[1]?.(notAllowed);
  await Promise.resolve();
  audio.play(cue);
  expect(cue.play).toHaveBeenCalledTimes(1);
  audio.activate();
  expect(music.play).toHaveBeenCalledTimes(3);
});

it("keeps Climb and Boss Rush rankings isolated under separate keys", async () => {
  const backing = new Map<string, string>();
  const store = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
  };
  const climb = localRanking(5, store, climbRankingKey);
  const rush = localRanking(5, store, bossRushRankingKey);
  await climb.submit(42);
  await climb.submit(15);
  await rush.submit(3);
  await rush.submit(7);
  expect(climbRankingKey).toBe("exp-game-1:scores:v1");
  expect(bossRushRankingKey).toBe("exp-game-1:boss-rush-scores:v1");
  expect(readLocalRanking(5, store, climbRankingKey)).toEqual([42, 15]);
  expect(readLocalRanking(5, store, bossRushRankingKey)).toEqual([7, 3]);
  expect(readLocalRanking(5, store)).toEqual([42, 15]);
});

it("rewinds music on pause and explicit setMusic restart while keeping mute position", () => {
  const media = () =>
    ({
      loop: false,
      paused: true,
      currentTime: 3.4,
      onended: null,
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
    }) as unknown as HTMLMediaElement;
  const music = media();
  const audio = new AudioManager(music);
  audio.activate();
  expect(music.play).toHaveBeenCalledTimes(1);

  // Muting pauses without rewinding the current track position.
  audio.setMuted(true);
  expect(music.pause).toHaveBeenCalledTimes(1);
  expect(music.currentTime).toBe(3.4);
  audio.setMuted(false);
  expect(music.play).toHaveBeenCalledTimes(2);

  // Pausing stops and rewinds to 0 so resuming restarts from the beginning.
  audio.pause(true);
  expect(music.pause).toHaveBeenCalledTimes(2);
  expect(music.currentTime).toBe(0);
  audio.pause(false);
  expect(music.play).toHaveBeenCalledTimes(3);

  // setMusic on the same track is a no-op by default, and restarts from 0 when requested.
  music.currentTime = 2.1;
  audio.setMusic(music);
  expect(music.pause).toHaveBeenCalledTimes(2);
  expect(music.currentTime).toBe(2.1);

  audio.setMusic(music, true);
  expect(music.pause).toHaveBeenCalledTimes(3);
  expect(music.currentTime).toBe(0);
  expect(music.play).toHaveBeenCalledTimes(4);
});
