import { expect, test } from "@playwright/test";

test("complete game loop across Enter start, pause toggles, reload ranking, and consecutive runs", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  // Exercise full Title -> Play -> Pause toggles -> Title -> Reload persistence on preview build.
  await page.goto("./");
  await expect(page.locator("#screen-title")).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(page.locator("#screen-playing")).toBeVisible();

  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await page.locator("#hud-score").textContent()))
    .toBeGreaterThanOrEqual(1);
  await page.keyboard.up("KeyW");

  await page.keyboard.press("Escape");
  await expect(page.locator("#screen-paused")).toBeVisible();
  await page.locator("#btn-mute-paused").click();
  await expect(page.locator("#btn-mute-paused")).toHaveText("Sound: Off");
  await page.locator("#btn-motion-paused").click();
  await expect(page.locator("#btn-motion-paused")).toHaveText(
    "Motion: Reduced",
  );
  await page.getByRole("button", { name: "Title" }).click();
  await expect(page.locator("#screen-title")).toBeVisible();

  await page.reload();
  await expect(page.locator("#btn-mute-title")).toHaveText("Sound: Off");
  await expect(page.locator("#btn-motion-title")).toHaveText("Motion: Reduced");

  // Confirm camera does not auto-scroll on the fixture server after jumping and landing.
  await page.goto("http://127.0.0.1:4174/?seed=42");
  const canvas = page.locator("canvas");
  await page.keyboard.press("Enter");
  await expect(canvas).toHaveAttribute("data-camera-top", "0");
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-player-y")))
    .toBeLessThan(500);
  await page.keyboard.up("KeyW");
  // Wait for player to land back on either the first platform (460) or base floor (524).
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-player-y")))
    .toBeGreaterThanOrEqual(460);
  await expect(canvas).toHaveAttribute("data-camera-top", "0");

  // Seed a prior score on fixture origin, trigger Game Over, return to Title, and verify reload persistence.
  await page.evaluate(() =>
    window.localStorage.setItem("exp-game-1:scores:v1", JSON.stringify([5])),
  );
  await page.goto("http://127.0.0.1:4174/?fixture=dangerous");
  await page.keyboard.press("Enter");
  await page.keyboard.down("KeyW");
  await expect(page.locator("#screen-gameover")).toBeVisible();
  await page.keyboard.up("KeyW");
  await expect
    .poll(async () => await page.locator("#ranking-list li").count())
    .toBe(2);
  await page.getByRole("button", { name: "Title" }).click();
  await expect(page.locator("#screen-title")).toBeVisible();
  await expect(page.locator("#title-best")).toHaveText("Best: 5");

  await page.reload();
  await expect(page.locator("#title-best")).toHaveText("Best: 5");

  expect(errors).toEqual([]);
});
