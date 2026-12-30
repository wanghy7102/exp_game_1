# Following a frame

Start at [GameScene](../src/scenes/GameScene.ts). The scene owns wiring, accessible screen panels (`ScreenManager`), keyboard input (`KeyboardAdapter` + `InputManager`), and shutdown teardown. [GameSession](../src/game/GameSession.ts) clamps elapsed time to `100 ms` and emits one `advance` per 60 Hz tick. [TickScheduler](../src/game/TickScheduler.ts) queues ordered phases: `input` → `move` → `camera` → `spawn` → `collide` → `resolve` → `score`.

[ClimberWorld](../src/game/ClimberWorld.ts) connects pure systems and isolated entities onto one `EventLoop`:

- [PlatformGenerator](../src/game/PlatformGenerator.ts) + [Rng](../src/game/Rng.ts) seed deterministic, reachability-guaranteed **Normal** tiers ahead of the rising camera.
- [PlatformField](../src/entities/PlatformField.ts) owns active platforms, culls expired entries below the viewport, and emits `platformsSnapshot`.
- [CameraState](../src/entities/CameraState.ts) tracks upward follow and starts rising auto-scroll after the first jump.
- [CollisionResolver](../src/game/CollisionResolver.ts) detects one-way landings and fall-off centrally, resolving landings before checking the rising bottom edge.
- [ScoreTracker](../src/entities/ScoreTracker.ts) counts monotonic `+1` per vertical block (`64 px`).
- [Player](../src/entities/Player.ts) owns kinematics, coyote time, jump buffer, variable jump height, fast-fall, and solid tower wall clamping.

After all ticks, `render` emits snapshots (`renderCamera`, `renderPlatforms`, `renderScore`, `renderPlayer`) and [GameRenderer](../src/rendering/GameRenderer.ts) draws the frame. Dispose every subscription on teardown.

[EventLoop](../src/events/EventLoop.ts) drains synchronous FIFO reactions before each phase. On failure it discards both queues and rethrows. State changes are not rolled back. Recreate the session after a fatal error.

For new mechanics (e.g., M2 **Bouncy** / **Dangerous** platforms and patrol enemies), add payloads in `src/events/types.ts`, put ordering in `TickScheduler`, resolve contacts centrally in `CollisionResolver`, keep entities isolated with no peer imports, and inject seeded randomness. Keep private tuning local and shared dimensions in `src/config.ts`.

## Optional adapters

Choose only needed adapters in scene wiring. Route intents through the event loop and disconnect all listeners on scene shutdown.

- `src/platform/ports.ts` declares input and storage contracts. Achievement and leaderboard providers are optional.
- `src/input/KeyboardAdapter.ts` maps physical codes and resets aliases on blur. `InputManager` buffers fresh actions. Clear it on pause, focus loss, resume and restart. Suspend simulation explicitly and never auto-resume on focus.
- `src/ui/ScreenManager.ts` presents one accessible panel at a time. `src/rendering/Viewport.ts` maps pointers to canvas units and observes motion preferences.
- `src/storage/Preferences.ts` supports an OS motion default. `StorageAdapter` uses versioned keys, validation and memory fallback. `localRanking` reads before writing to see sequential tab updates. Concurrent writes are not atomic. Add migration tests when changing schemas.
- `src/audio/AudioManager.ts` owns a music element and transient media cues for one scene. Activate from user input, connect mute to preferences, suspend on blur and dispose on shutdown.

Keep adapters outside domain modules. Test fixtures live in `src/scenes/gameProbe.ts` behind both `import.meta.env.DEV` and `MODE === "browser-test"`.
