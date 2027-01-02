# Following a frame

Start at [GameScene](../src/scenes/GameScene.ts). The scene owns wiring, accessible screen panels (`ScreenManager`), keyboard input (`KeyboardAdapter` + `InputManager`), and shutdown teardown. [GameSession](../src/game/GameSession.ts) clamps elapsed time to `100 ms` and emits one `advance` per 60 Hz tick. [TickScheduler](../src/game/TickScheduler.ts) queues ordered phases: `input` → `move` → `camera` → `spawn` → `collide` → `resolve` → `score`.

[ClimberWorld](../src/game/ClimberWorld.ts) connects pure systems and isolated entities onto one `EventLoop`:

- [PlatformGenerator](../src/game/PlatformGenerator.ts) + [Rng](../src/game/Rng.ts) seed deterministic, reachability-guaranteed **Normal**/**Bouncy** tiers, optional **Dangerous** hazards with safe clearance, and patrol enemies on **Normal** platforms (disabled during Boss Rush).
- [BossRushArena](../src/game/BossRushArena.ts) removes star pickups during Boss Rush, drops a 4-block vertical ladder up to each next full-width arena deck with a waiting boss, and wakes that boss once the player arrives.
- [PlatformField](../src/entities/PlatformField.ts) owns active platforms, culls expired entries below the viewport, and emits `platformsSnapshot`.
- [EnemyManager](../src/entities/EnemyManager.ts) owns active patrol, unstompable rolling (`roller`), and splitting boss enemies (`bossBig` → 3 `bossMid` → 6 `patrol`), reverses patrols at host bounds, rolls Climb-mode wheels across all platforms via [rollerMotion](../src/utils/rollerMotion.ts), keeps deck-bound enemies from passing through each other, emits `bossDefeated`, and emits `enemiesSnapshot`.
- [PickupManager](../src/entities/PickupManager.ts) owns active Extra-Life Totem pickups, removes collected pickups, culls entries below the viewport, and emits `pickupsSnapshot`.
- [CameraState](../src/entities/CameraState.ts) owns the peak-following upward camera in Climb mode, and frames each active arena / unlocks ladder climbing smoothly in Boss Rush.
- [CollisionResolver](../src/game/CollisionResolver.ts) evaluates pickups, hazards, enemies, landings, rescues (via [RescuePosition](../src/game/RescuePosition.ts)), and fall-off centrally (priority: collect pickups > rescue/death > stomp > underneath > bouncy/normal).
- [ScoreTracker](../src/entities/ScoreTracker.ts) counts monotonic `+1` per vertical block (`64 px`) in Climb mode, or `+1` per cleared wave (`bossDefeated`) in Boss Rush.
- [Player](../src/entities/Player.ts) owns kinematics, coyote time, jump buffer, variable jump height, fast-fall, and solid tower wall clamping.

After all ticks, `render` emits snapshots (`renderCamera`, `renderPlatforms`, `renderEnemies`, `renderPickups`, `renderScore`, `renderPlayer`) and [GameRenderer](../src/rendering/GameRenderer.ts) + [DrawBackdrop](../src/rendering/DrawBackdrop.ts) + [DrawCastle](../src/rendering/DrawCastle.ts) + [DrawRoller](../src/rendering/DrawRoller.ts) + [DrawPrimitives](../src/rendering/DrawPrimitives.ts) draw the frame. Dispose every subscription on teardown.

[EventLoop](../src/events/EventLoop.ts) drains synchronous FIFO reactions before each phase. On failure it discards both queues and rethrows. State changes are not rolled back. Recreate the session after a fatal error.

For new mechanics, add payloads in `src/events/types.ts`, put ordering in `TickScheduler`, resolve contacts centrally in `CollisionResolver`, keep entities isolated with no peer imports, and inject seeded randomness. Keep private tuning local and shared dimensions in `src/config.ts`.

## Optional adapters

Choose only needed adapters in scene wiring. Route intents through the event loop and disconnect all listeners on scene shutdown.

- `src/platform/ports.ts` declares input and storage contracts. Achievement and leaderboard providers are optional.
- `src/input/KeyboardAdapter.ts` maps physical codes and resets aliases on blur. `InputManager` buffers fresh actions. Clear it on pause, focus loss, resume and restart. Suspend simulation explicitly and never auto-resume on focus.
- `src/ui/ScreenManager.ts` presents one accessible panel at a time; `src/ui/RankingAdapter.ts` owns HUD score updates, local top-5 persistence, and panel button bindings. `src/rendering/Viewport.ts` maps pointers to canvas units and observes motion preferences.
- `src/storage/Preferences.ts` supports an OS motion default. `StorageAdapter` uses versioned keys, validation and memory fallback. `localRanking` reads before writing to see sequential tab updates. Concurrent writes are not atomic. Add migration tests when changing schemas.
- `src/audio/AudioManager.ts` owns looping music track switching (`setMusic`) and transient cues for one scene, backed by a lazy self-healing Web Audio `AudioContext` (`WebAudioBank.ts` / `WebAudioEngine.ts`) with WAV `HTMLAudioElement` fallback (`SynthCues.ts`, `SongSynth.ts` + `SongScore.ts` `150 BPM` D-minor Climb battle theme, and `BossRushSong.ts` + `BossRushScore.ts` `187.5 BPM` E-minor epic Boss Rush theme). Activate from user input, connect mute to preferences, suspend on blur and dispose on shutdown.

Keep adapters outside domain modules. Test fixtures live in `src/scenes/gameProbe.ts` behind both `import.meta.env.DEV` and `MODE === "browser-test"`.
