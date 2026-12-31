import { expect, test } from "@playwright/test";

test("touch adapter tracks multi-touch pointers and releases on pointercancel", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4174/");
  const events = await page.evaluate(async () => {
    const url = "/src/input/TouchAdapter.ts";
    const { touch } = (await import(
      url
    )) as typeof import("../../src/input/TouchAdapter");
    const left = document.createElement("button");
    const jump = document.createElement("button");
    document.body.append(left, jump);
    const log: string[] = [];
    const stop = touch(
      new Map([
        [left, "moveLeft"],
        [jump, "jump"],
      ]),
    ).connect(
      (action, down) => log.push(`${action}:${down}`),
      () => log.push("suspend"),
    );
    const emit = (target: HTMLElement, type: string, pointerId: number) =>
      target.dispatchEvent(
        new PointerEvent(type, { pointerId, bubbles: true, cancelable: true }),
      );
    emit(left, "pointerdown", 1);
    emit(jump, "pointerdown", 2);
    emit(jump, "pointerup", 2);
    emit(left, "pointercancel", 1);
    emit(left, "pointerdown", 3);
    window.dispatchEvent(new Event("blur"));
    stop();
    emit(left, "pointerdown", 4);
    return log;
  });
  expect(events).toEqual([
    "moveLeft:true",
    "jump:true",
    "jump:false",
    "moveLeft:false",
    "moveLeft:true",
    "moveLeft:false",
    "suspend",
  ]);
});

test("mobile touch layout renders buttons >= 44px and persists preferences and best score", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  try {
    await page.goto("http://127.0.0.1:4173/");
    await expect(page.locator("main canvas")).toBeInViewport({ ratio: 1 });

    // Toggle preferences and reload to verify StorageAdapter persistence.
    await page.getByRole("button", { name: "Sound: On" }).click();
    await page.getByRole("button", { name: "Motion: Full" }).click();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Sound: Off" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Motion: Reduced" }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Touch: Off" })
      .or(page.getByRole("button", { name: "Touch: On" }))
      .waitFor();
    if (await page.getByRole("button", { name: "Touch: Off" }).isVisible()) {
      await page.getByRole("button", { name: "Touch: Off" }).click();
    }
    await page.getByRole("button", { name: "Play" }).click();
    for (const label of ["Move left", "Move right", "Fast fall", "Jump"]) {
      const btn = page.getByRole("button", { name: label });
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expect(btn).toHaveCSS("touch-action", "none");
    }

    // Escape toggles pause once cleanly even when focus sits on a button, and Title returns safely.
    await page.getByRole("button", { name: "Pause game" }).focus();
    await page.keyboard.press("Escape");
    await expect(page.locator("#screen-paused")).toBeVisible();
    await page.getByRole("button", { name: "Title" }).click();
    await expect(page.locator("#screen-title")).toBeVisible();

    // Seed a stored score, reload, and verify Title displays Best: 12.
    await page.evaluate(() =>
      window.localStorage.setItem(
        "exp-game-1:scores:v1",
        JSON.stringify([12, 7]),
      ),
    );
    await page.reload();
    await expect(page.locator("#title-best")).toHaveText("Best: 12");
  } finally {
    await context.close();
  }
});

test("honors OS prefers-reduced-motion default and persists manual override", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 960, height: 800 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  try {
    await page.goto("http://127.0.0.1:4173/");
    await expect(
      page.getByRole("button", { name: "Motion: Reduced" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Motion: Reduced" }).click();
    await expect(
      page.getByRole("button", { name: "Motion: Full" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Motion: Full" }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("Web Audio synth bank survives rapid pause toggles and cue retriggers without errors", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.goto("http://127.0.0.1:4174/");
  const outcome = await page.evaluate(async () => {
    const synthUrl = "/src/audio/SynthCues.ts";
    const mgrUrl = "/src/audio/AudioManager.ts";
    const { createSynthAudioBank } = (await import(
      synthUrl
    )) as typeof import("../../src/audio/SynthCues");
    const { AudioManager } = (await import(
      mgrUrl
    )) as typeof import("../../src/audio/AudioManager");
    const bank = createSynthAudioBank();
    const audio = new AudioManager(bank.music, false);
    audio.activate();
    for (let i = 0; i < 6; i++) {
      audio.pause(true);
      audio.pause(false);
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
    const musicPlayingAfterToggle = !bank.music.paused;
    for (let i = 0; i < 5; i++) {
      audio.play(bank.cues.jump);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const cueActive = !bank.cues.jump.paused;
    audio.dispose();
    return {
      musicPlayingAfterToggle,
      cueActive,
      musicPausedAfterDispose: bank.music.paused,
      cuePausedAfterDispose: bank.cues.jump.paused,
    };
  });
  expect(pageErrors).toEqual([]);
  expect(outcome.musicPlayingAfterToggle).toBe(true);
  expect(outcome.cueActive).toBe(true);
  expect(outcome.musicPausedAfterDispose).toBe(true);
  expect(outcome.cuePausedAfterDispose).toBe(true);
});
