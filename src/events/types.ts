export type ClimberAction =
  "moveLeft" | "moveRight" | "jump" | "fastFall" | "pause";

export type PlatformKind = "normal" | "bouncy" | "dangerous" | "checkpoint";

export type EnemyKind = "patrol" | "helmet";

export type FixtureMode = "bouncy" | "dangerous" | "stomp";

export interface Platform {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: PlatformKind;
}

export interface Enemy {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly vx: number;
  readonly minX: number;
  readonly maxX: number;
  readonly kind: EnemyKind;
}

export interface InputSnapshot {
  readonly left: boolean;
  readonly right: boolean;
  readonly jumpHeld: boolean;
  readonly jumpPressed: boolean;
  readonly fastFall: boolean;
}

export type DeathReason = "fall" | "spike" | "enemy";

export type Events = {
  restart: {
    type: "restart";
    seed: number;
    fixture?: FixtureMode;
    startBlock?: number;
  };
  advance: { type: "advance" };
  input: { type: "input" };
  move: { type: "move" };
  camera: { type: "camera" };
  spawn: { type: "spawn" };
  collide: { type: "collide" };
  resolve: { type: "resolve" };
  score: { type: "score" };
  render: { type: "render" };
  inputState: { type: "inputState" } & InputSnapshot;
  playerMoved: {
    type: "playerMoved";
    x: number;
    y: number;
    prevY: number;
    vx: number;
    vy: number;
    width: number;
    height: number;
    hasClimbed: boolean;
    alive: boolean;
    fastFalling: boolean;
  };
  playerJumped: { type: "playerJumped"; x: number; y: number };
  playerLanded: {
    type: "playerLanded";
    platformId: number;
    platformTop: number;
    impactVy: number;
  };
  playerBounced: {
    type: "playerBounced";
    platformId: number;
    platformTop: number;
  };
  enemyStomped: {
    type: "enemyStomped";
    enemyId: number;
    enemyTop: number;
    enemyKind?: EnemyKind;
  };
  playerSettled: {
    type: "playerSettled";
    x: number;
    y: number;
    height: number;
    vy: number;
    grounded: boolean;
    alive: boolean;
  };
  playerDied: { type: "playerDied"; reason: DeathReason };
  cameraUpdated: {
    type: "cameraUpdated";
    top: number;
    bottom: number;
  };
  platformsReset: { type: "platformsReset"; platforms: readonly Platform[] };
  platformsAdded: { type: "platformsAdded"; platforms: readonly Platform[] };
  platformsSnapshot: {
    type: "platformsSnapshot";
    platforms: readonly Platform[];
  };
  enemiesReset: { type: "enemiesReset"; enemies: readonly Enemy[] };
  enemiesAdded: { type: "enemiesAdded"; enemies: readonly Enemy[] };
  enemiesSnapshot: { type: "enemiesSnapshot"; enemies: readonly Enemy[] };
  scoreUpdated: { type: "scoreUpdated"; score: number };
  checkpointReached: { type: "checkpointReached"; block: number; y: number };
  motionPreference: { type: "motionPreference"; reduced: boolean };
  audioMuteChanged: { type: "audioMuteChanged"; muted: boolean };
  renderPlayer: {
    type: "renderPlayer";
    x: number;
    y: number;
    width: number;
    height: number;
    vx: number;
    vy: number;
    grounded: boolean;
    alive: boolean;
    fastFalling: boolean;
  };
  renderCamera: {
    type: "renderCamera";
    top: number;
  };
  renderPlatforms: {
    type: "renderPlatforms";
    platforms: readonly Platform[];
  };
  renderEnemies: {
    type: "renderEnemies";
    enemies: readonly Enemy[];
  };
  renderScore: { type: "renderScore"; score: number };
};
