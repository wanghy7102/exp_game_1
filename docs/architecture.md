# Following a frame

Start at [Calibration](../src/scenes/Calibration.ts). The scene owns wiring and shutdown. [GameSession](../src/game/GameSession.ts) clamps elapsed time to 100 ms and emits one advance per 60 Hz tick. [TickScheduler](../src/game/TickScheduler.ts) queues move. [Marker](../src/entities/Marker.ts) owns position and wraps at viewport width.

After all ticks, render causes the marker to emit its position. [GameRenderer](../src/rendering/GameRenderer.ts) draws it. Keep motion preferences and effects here. Input, storage, UI and audio belong in adapters. Dispose every subscription on teardown.

[EventLoop](../src/events/EventLoop.ts) drains synchronous FIFO reactions before each phase. On failure it discards both queues and rethrows. State changes are not rolled back. Recreate the session after a fatal error.

For new mechanics add payloads in src/events/types.ts, put ordering in TickScheduler, and test competing outcomes. Resolve collisions from candidates centrally. Entities handle phases and emit facts without peer calls. Inject seeded randomness when needed. Keep private tuning local and shared dimensions in src/config.ts.

## Optional adapters

Keep the calibration small. Choose only needed adapters in scene wiring. Route intents through the event loop and disconnect all listeners on scene shutdown.

- src/platform/ports.ts declares input and storage contracts. Achievement and leaderboard providers are optional.
- src/input/KeyboardAdapter.ts maps physical codes and resets aliases on blur. InputManager buffers fresh actions. Clear it on pause, focus loss, resume and restart. Suspend simulation explicitly and never auto-resume on focus.
- src/ui/ScreenManager.ts presents one accessible panel at a time. src/rendering/Viewport.ts maps pointers to canvas units and observes motion preferences.
- src/storage/Preferences.ts supports an OS motion default. StorageAdapter uses versioned keys, validation and memory fallback. localRanking reads before writing to see sequential tab updates. Concurrent writes are not atomic. Add migration tests when changing schemas.
- src/audio/AudioManager.ts owns a music element and transient media cues for one scene. Activate from user input, connect mute to preferences, suspend on blur and dispose on shutdown.

Keep adapters outside domain modules. Use the browser-test server for calibration probes and replace the marker-specific probe and tests when gameplay begins.
