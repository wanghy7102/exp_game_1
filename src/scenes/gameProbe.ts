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
  if (raw === "bouncy" || raw === "dangerous" || raw === "stomp") return raw;
  return undefined;
}

const probeDatasetKeys = [
  "screen",
  "score",
  "playerX",
  "playerY",
  "cameraTop",
  "deathReason",
  "stomps",
  "bounces",
] as const;

/** Clear all probe-managed data attributes from the canvas element. */
function clearProbeDataset(canvas: HTMLCanvasElement) {
  for (const key of probeDatasetKeys) delete canvas.dataset[key];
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
  const off = combineUnsubscribes([
    loop.on("restart", () => {
      delete canvas.dataset.deathReason;
      canvas.dataset.stomps = "0";
      canvas.dataset.bounces = "0";
    }),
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
    loop.on("playerBounced", () => {
      canvas.dataset.bounces = String(Number(canvas.dataset.bounces ?? 0) + 1);
    }),
    loop.on("enemyStomped", () => {
      canvas.dataset.stomps = String(Number(canvas.dataset.stomps ?? 0) + 1);
    }),
    loop.on("playerDied", ({ reason }) => {
      canvas.dataset.deathReason = reason;
    }),
  ]);
  return () => {
    off();
    clearProbeDataset(canvas);
  };
}
