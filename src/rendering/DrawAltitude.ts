import type Phaser from "phaser";
import {
  blockHeightPx,
  startBaselineY,
  viewport,
  wallWidthPx,
} from "../config";
import { palette } from "./palette";

const majorBlockInterval = 5;

/** Create a reusable pool of world-space altitude marker labels. */
export function createAltitudeLabelPool(
  scene: Phaser.Scene,
  poolSize: number,
): Phaser.GameObjects.Text[] {
  const pool: Phaser.GameObjects.Text[] = [];
  for (let i = 0; i < poolSize; i++) {
    const text = scene.add.text(wallWidthPx + 6, 0, "", {
      fontFamily: "monospace",
      fontSize: "11px",
      color: "#6e93bd",
    });
    text.setVisible(false);
    pool.push(text);
  }
  return pool;
}

/** Draw a single altitude grid line and return true if a major label was placed. */
function drawBlockLine(
  graphics: Phaser.GameObjects.Graphics,
  block: number,
  cameraTop: number,
  label: Phaser.GameObjects.Text | undefined,
): boolean {
  const screenY = Math.round(
    startBaselineY - block * blockHeightPx - cameraTop,
  );
  if (screenY < 0 || screenY > viewport.height) return false;
  const isMajor = block > 0 && block % majorBlockInterval === 0;
  const color = isMajor ? palette.majorBlockLine : palette.blockLine;
  graphics.lineStyle(1, color).lineBetween(0, screenY, viewport.width, screenY);
  if (!isMajor || screenY < 14 || !label) return false;
  label
    .setText(`${block}`)
    .setPosition(wallWidthPx + 6, screenY - 14)
    .setVisible(true);
  return true;
}

/** Draw horizontal block-row grid lines and update 5-block altitude labels. */
export function drawAltitudeLines(
  graphics: Phaser.GameObjects.Graphics,
  cameraTop: number,
  labels: readonly Phaser.GameObjects.Text[],
) {
  const topBlock = Math.ceil((startBaselineY - cameraTop) / blockHeightPx);
  const bottomBlock = Math.floor(
    (startBaselineY - (cameraTop + viewport.height)) / blockHeightPx,
  );
  let labelIndex = 0;
  for (let block = bottomBlock; block <= topBlock; block++) {
    if (drawBlockLine(graphics, block, cameraTop, labels[labelIndex])) {
      labelIndex++;
    }
  }
  for (let i = labelIndex; i < labels.length; i++) {
    labels[i]?.setVisible(false);
  }
}
