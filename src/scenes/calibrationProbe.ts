import type { EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";
/** Expose logical position and a starting tick only on the dedicated dev server. */
export function calibrationProbe(
  loop: EventLoop<Events>,
  canvas: HTMLCanvasElement,
) {
  const ticks = Number(new URLSearchParams(location.search).get("startTick"));
  if (Number.isInteger(ticks) && ticks > 0 && ticks <= 600)
    for (let i = 0; i < ticks; i++) loop.emit({ type: "advance" });
  const off = loop.on("marker", ({ x }) => {
    canvas.dataset.markerX = String(x);
  });
  return () => {
    off();
    delete canvas.dataset.markerX;
  };
}
