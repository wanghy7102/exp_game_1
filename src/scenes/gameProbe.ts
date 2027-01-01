import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, FixtureMode } from "../events/types";

/** Read an optional integer seed from the browser-test query string. */
export function readProbeSeed(): number | undefined {
  const raw = new URLSearchParams(location.search).get("seed");
  if (raw === null || raw === "") return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

/** Read an optional static fixture layout name on the browser-test server only. */
export function readProbeFixture(): FixtureMode | undefined {
  const raw = new URLSearchParams(location.search).get("fixture");
  if (
    raw === "bouncy" ||
    raw === "dangerous" ||
    raw === "stomp" ||
    raw === "extraLife" ||
    raw === "boss"
  ) {
    return raw;
  }
  return undefined;
}

const probeDatasetKeys = [
  "screen",
  "mode",
  "score",
  "playerX",
  "playerY",
  "cameraTop",
  "deathReason",
  "stomps",
  "bounces",
  "lives",
  "rescues",
  "bossClears",
] as const;

/** Clear all probe-managed data attributes from the canvas element. */
function clearProbeDataset(canvas: HTMLCanvasElement) {
  for (const key of probeDatasetKeys) delete canvas.dataset[key];
}

/** Reset per-run probe counters and record the active mode on restart. */
function resetProbeCounters(canvas: HTMLCanvasElement, mode?: string) {
  canvas.dataset.mode = mode ?? "climb";
  delete canvas.dataset.deathReason;
  canvas.dataset.stomps = "0";
  canvas.dataset.bounces = "0";
  canvas.dataset.lives = "0";
  canvas.dataset.rescues = "0";
  canvas.dataset.bossClears = "0";
}

/** Subscribe probe dataset listeners to gameplay and render events. */
function bindProbeListeners(
  loop: EventLoop<Events>,
  canvas: HTMLCanvasElement,
  getScreen: () => string,
) {
  const bump = (key: "bounces" | "stomps" | "rescues" | "bossClears") => {
    canvas.dataset[key] = String(Number(canvas.dataset[key] ?? 0) + 1);
  };
  return combineUnsubscribes([
    loop.on("restart", ({ mode }) => resetProbeCounters(canvas, mode)),
    loop.on("livesUpdated", ({ lives }) => {
      canvas.dataset.lives = String(lives);
    }),
    loop.on("playerRescued", () => bump("rescues")),
    loop.on("bossDefeated", () => bump("bossClears")),
    loop.on("renderPlayer", ({ x, y }) => {
      canvas.dataset.screen = getScreen();
      canvas.dataset.playerX = String(Math.round(x));
      canvas.dataset.playerY = String(Math.round(y));
    }),
    loop.on("renderCamera", ({ top }) => {
      canvas.dataset.cameraTop = String(Math.round(top));
    }),
    loop.on("renderScore", ({ score }) => {
      canvas.dataset.score = String(score);
    }),
    loop.on("playerBounced", () => bump("bounces")),
    loop.on("enemyStomped", () => bump("stomps")),
    loop.on("playerDied", ({ reason }) => {
      canvas.dataset.deathReason = reason;
    }),
  ]);
}

/**
 * Expose read-only simulation state on canvas data attributes strictly on the
 * dedicated browser-test server. Cleaned up completely on scene shutdown.
 */
export function gameProbe(
  loop: EventLoop<Events>,
  canvas: HTMLCanvasElement,
  getScreen: () => string,
) {
  canvas.dataset.screen = getScreen();
  const off = bindProbeListeners(loop, canvas, getScreen);
  return () => {
    off();
    clearProbeDataset(canvas);
  };
}
