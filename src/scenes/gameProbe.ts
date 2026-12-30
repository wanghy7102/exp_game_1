import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/** Read an optional integer seed from the browser-test query string. */
export function readProbeSeed(): number | undefined {
  const raw = new URLSearchParams(location.search).get("seed");
  if (raw === null || raw === "") return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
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
  const syncScreen = () => {
    canvas.dataset.screen = getScreen();
  };
  syncScreen();
  const off = combineUnsubscribes([
    loop.on("renderPlayer", ({ x, y }) => {
      syncScreen();
      canvas.dataset.playerX = String(Math.round(x));
      canvas.dataset.playerY = String(Math.round(y));
    }),
    loop.on("renderCamera", ({ top }) => {
      canvas.dataset.cameraTop = String(Math.round(top));
    }),
    loop.on("renderScore", ({ score }) => {
      canvas.dataset.score = String(score);
    }),
  ]);
  return () => {
    off();
    delete canvas.dataset.screen;
    delete canvas.dataset.score;
    delete canvas.dataset.playerX;
    delete canvas.dataset.playerY;
    delete canvas.dataset.cameraTop;
  };
}
