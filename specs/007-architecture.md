# Architecture

Status: **Approved** (module names for new M1–M2 entities are **Proposed defaults** extending the M0 foundation in [docs/architecture.md](../docs/architecture.md)). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Core invariants

1. **Event-driven simulation:** All gameplay and presentation flow through `EventLoop` using ordered phase events drained synchronously and FIFO before the next phase event runs.
2. **Entity isolation:** Entities own their state and only handle and emit events—never calling peers or importing peer entities.
3. **Domain purity:** Modules under `src/game/`, `src/entities/`, `src/events/`, and `src/config.ts` have zero dependencies on Phaser, DOM, browser storage, or wall-clock time (`Date.now`, `performance.now`, `Math.random`).
4. **Determinism:** Randomness is injected via a seeded PRNG so fixed-tick simulations replay identically in tests (`tests/helpers/pilot.ts`).
5. **Failure cleanup:** If a handler throws inside `EventLoop`, both queues are discarded and the error rethrows. State is not rolled back; the scene must recreate `GameSession` cleanly on fatal errors.
6. **Teardown:** Every listener, timer, audio cue, and `EventLoop` subscription registered by a scene or adapter is disposed on scene shutdown.

## Proposed module map (extending M0)

| Layer                | Module                                                                                                                               | Responsibility                                                                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config               | `src/config.ts`                                                                                                                      | Shared logical viewport (`480×640`), block height (`64 px`), and shared dimension constants                                                                                                                                                                                                 |
| Events               | `src/events/types.ts`, `EventLoop.ts`                                                                                                | Typed phase and fact event payloads (`input`, `move`, `camera`, `spawn`, `collide`, `resolve`, `score`, `render`, plus facts like `playerJumped`, `playerBounced`, `enemyStomped`, `extraLifeCollected`, `playerRescued`, `bossDefeated`, `platformsDropped`, `livesUpdated`, `playerDied`) |
| Loop & orchestration | `src/game/GameSession.ts`, `TickScheduler.ts`                                                                                        | Fixed 60 Hz tick accumulator (elapsed clamped to `100 ms`) and deterministic phase ordering                                                                                                                                                                                                 |
| Pure systems         | `src/game/PlatformGenerator.ts`, `GeneratorIntervals.ts`, `FixtureLayouts.ts`, `CollisionResolver.ts`, `RescuePosition.ts`, `Rng.ts` | Seeded PRNG, reachability-guaranteed tier generation, test fixtures, centralized contact resolution, and rescue placement                                                                                                                                                                   |
| Domain entities      | `src/entities/Player.ts`, `PlatformField.ts`, `EnemyManager.ts`, `PickupManager.ts`, `CameraState.ts`, `ScoreTracker.ts`             | Isolated state owners emitting/handling `EventLoop` events only                                                                                                                                                                                                                             |
| Adapters             | `src/input/KeyboardAdapter.ts`, `TouchAdapter.ts`, `InputManager.ts`                                                                 | Physical keyboard and multi-touch pointer translation into buffered actions                                                                                                                                                                                                                 |
| Adapters             | `src/ui/ScreenManager.ts`, `RankingAdapter.ts`, `src/storage/StorageAdapter.ts`, `Preferences.ts`, `src/audio/AudioManager.ts`       | Accessible panels, HUD/ranking sync, versioned storage with fallback, reduced-motion/mute preferences, original audio cues                                                                                                                                                                  |
| Rendering & Scene    | `src/rendering/GameRenderer.ts`, `DrawPrimitives.ts`, `DrawStar.ts`, `DrawBoss.ts`, `Viewport.ts`, `src/scenes/GameScene.ts`         | Phaser rendering, responsive scaling, motion preferences, and scene wiring/teardown                                                                                                                                                                                                         |

## Test isolation for `browser-test` fixtures

- Development/test fixtures (e.g., seeded static layouts for Bouncy launch, Dangerous spikes, enemy stomp) live behind **both** the development flag (`import.meta.env.DEV`) and `browser-test` mode, mirroring the M0 `calibrationProbe.ts` pattern.
- Production builds (`vite build`) must exclude and ignore fixture hooks completely.

## Boundary and failure cases

- Fatal error thrown inside a reaction handler: verify pending phase and reaction queues are cleared before rethrow and a fresh `GameSession` starts cleanly.
- Rapid scene restart or shutdown: verify zero duplicate `EventLoop` handlers or leaked DOM/audio listeners remain.
- Entity import guard: ESLint/code review verifies no entity imports another entity module.

## Test layers and acceptance

- **Unit tests:** `EventLoop` FIFO reaction order and error queue clearing, `GameSession` fixed-tick clamping (`100 ms`), `Rng` determinism, and entity isolation.
- **Integration tests:** Full `GameSession` + `TickScheduler` + entities running headless without Phaser or DOM.
- **Browser tests:** Fixture isolation check confirming production build ignores `browser-test` probe hooks.

## Cross-links

- [Module map](../docs/architecture.md)
- [Gameplay](001-gameplay.md)
- [Testing](008-testing.md)

## Acceptance checklist

- [x] Define domain purity, entity isolation, event ordering, failure cleanup, teardown, and fixture gating.
- [x] Replace M0 `Marker` / `Calibration` scene during M1 while preserving `EventLoop` contracts.

## Issue-sized tasks

1. **M1:** Extend `src/events/types.ts` and `TickScheduler.ts` with climber phases and replace `Calibration` wiring with `GameScene` (keeping probe isolation pattern).
2. **M2:** Add `CollisionResolver` and `PlatformGenerator` with zero peer entity imports.
