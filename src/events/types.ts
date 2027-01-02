export type ClimberAction =
  "moveLeft" | "moveRight" | "jump" | "fastFall" | "pause";

export type PlatformKind = "normal" | "bouncy" | "dangerous";

export type EnemyKind = "patrol" | "bossBig" | "bossMid" | "roller";

export type GameMode = "climb" | "bossRush";

export type FixtureMode =
  "bouncy" | "dangerous" | "stomp" | "extraLife" | "boss";

export interface ExtraLifePickup {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PlatformSpike {
  /** Horizontal offset in pixels from the platform's left edge. */
  readonly offsetX: number;
  /** Horizontal width of the spike patch in pixels. */
  readonly width: number;
}

export interface Platform {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: PlatformKind;
  /** Optional localized lethal spike patch resting atop a Normal platform. */
  readonly spikes?: PlatformSpike;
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
  readonly hp?: number;
  readonly maxHp?: number;
  /** Optional Stage-2 `bossMid` HP override used when a `bossBig` splits. */
  readonly splitHp?: number;
  readonly bossTier?: number;
  /** Vertical speed (px/s) for falling/rolling enemies. */
  readonly vy?: number;
  /** Accumulated wheel rotation angle in radians for rolling enemies. */
  readonly rollAngle?: number;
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
    mode?: GameMode;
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
    invulnerable: boolean;
    extraLives: number;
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
    fastFalling?: boolean;
    /** True when a regular patrol enemy was hit from underneath while ascending. */
    fromBelow?: boolean;
    bounceVx?: number;
    bounceVy?: number;
  };
  bossDefeated: {
    type: "bossDefeated";
    tierIndex: number;
    y: number;
  };
  bossRushArenaUnlocked: {
    type: "bossRushArenaUnlocked";
    arenaY: number;
  };
  bossRushArenaEntered: {
    type: "bossRushArenaEntered";
    arenaY: number;
  };
  bossActivated: {
    type: "bossActivated";
    enemyId: number;
    vx: number;
  };
  platformsDropped: {
    type: "platformsDropped";
    platformIds: readonly number[];
    /** Optional 0-based bottom-to-top stagger layer aligned 1:1 with platformIds. */
    platformLayers?: readonly number[];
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
  playerRescued: {
    type: "playerRescued";
    x: number;
    y: number;
    reason: DeathReason;
    livesRemaining: number;
  };
  extraLifeCollected: {
    type: "extraLifeCollected";
    pickupId: number;
    x: number;
    y: number;
    lives: number;
  };
  livesUpdated: { type: "livesUpdated"; lives: number };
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
  pickupsReset: { type: "pickupsReset"; pickups: readonly ExtraLifePickup[] };
  pickupsAdded: { type: "pickupsAdded"; pickups: readonly ExtraLifePickup[] };
  pickupsSnapshot: {
    type: "pickupsSnapshot";
    pickups: readonly ExtraLifePickup[];
  };
  scoreUpdated: { type: "scoreUpdated"; score: number };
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
    invulnerableTicks: number;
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
  renderPickups: {
    type: "renderPickups";
    pickups: readonly ExtraLifePickup[];
  };
  renderScore: { type: "renderScore"; score: number };
};
