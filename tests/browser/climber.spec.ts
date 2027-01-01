import { expect, test } from "@playwright/test";

test("normal play climbs, pauses on blur without auto-resume, toggles P/Esc, and restarts cleanly", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("./");
  const canvas = page.locator("main canvas");
  await expect(canvas).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#screen-title")).toBeVisible();

  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-score")).toHaveText("0");

  // Hold jump long enough to cross at least 1 block row (64 px).
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await page.locator("#hud-score").textContent()))
    .toBeGreaterThanOrEqual(1);
  await page.keyboard.up("KeyW");

  // Without auto-scroll, remaining idle leaves the run active on screen.
  await expect(page.locator("#screen-playing")).toBeVisible();

  // Window blur pauses simulation; regaining focus must never auto-resume.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.locator("#screen-paused")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator("#screen-paused")).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();

  // Keyboard pause shortcuts (KeyP and Escape) and paused Restart work cleanly.
  await page.keyboard.press("KeyP");
  await expect(page.locator("#screen-paused")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#screen-playing")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator("#screen-paused")).toBeVisible();
  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-score")).toHaveText("0");

  expect(errors).toEqual([]);
});

test("Boss Rush mode shows Bosses HUD, keeps mode on restart, and resets to Climb from Title", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("./");
  await expect(page.locator("#screen-title")).toBeVisible();

  await page.getByRole("button", { name: "Boss Rush" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-score-label")).toHaveText("Bosses");
  await expect(page.locator("#hud-score")).toHaveText("0");

  // Jumping in Boss Rush never awards block score.
  await page.keyboard.down("KeyW");
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let frames = 0;
        const step = () => {
          if (++frames >= 12) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
  );
  await page.keyboard.up("KeyW");
  await expect(page.locator("#hud-score")).toHaveText("0");

  // Pause -> Restart stays in Boss Rush.
  await page.keyboard.press("Escape");
  await expect(page.locator("#screen-paused")).toBeVisible();
  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-score-label")).toHaveText("Bosses");

  // Returning to Title and starting Play restores Climb mode.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Title" }).click();
  await expect(page.locator("#screen-title")).toBeVisible();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-score-label")).toHaveText("Score");
  await expect(page.locator("#hud-score")).toHaveText("0");

  expect(errors).toEqual([]);
});
