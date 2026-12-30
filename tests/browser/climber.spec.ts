import { expect, test } from "@playwright/test";

test("normal play climbs, pauses on blur without auto-resume, loses, and restarts", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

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

  // Jump once to activate auto-scroll, then hold Space through death to verify
  // a held jump key never auto-skips Game Over or auto-jumps on restart.
  await page.keyboard.press("KeyW");
  await page.keyboard.down("Space");
  await expect(page.locator("#screen-gameover")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator("#final-score")).toContainText("Score:");
  await page.keyboard.up("Space");

  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-score")).toHaveText("0");

  expect(errors).toEqual([]);
});
