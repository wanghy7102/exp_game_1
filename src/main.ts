import Phaser from "phaser";
import { viewport } from "./config";
import { GameScene } from "./scenes/GameScene";

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: "main",
  ...viewport,
  backgroundColor: "#101d32",
  pixelArt: true,
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: GameScene,
});
