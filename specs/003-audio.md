# Audio

Status: **Approved** (cue synthesis details labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Principles

- All audio cues and any ambient/music loop must be **original** (synthesized via Web Audio or original generated media owned by this project).
- Domain modules never call Web Audio directly; `AudioManager` (`src/audio/AudioManager.ts`) subscribes to `EventLoop` fact events at the scene boundary.

## Event-to-cue mapping (Proposed default synth cues)

| Game event                       | Cue behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `playerJumped`                   | Short crisp upward chirp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `playerBounced` (Bouncy pad)     | Bright elastic spring launch sweep (higher pitch than normal jump)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `playerLanded` (from fast-fall)  | Soft muted thud cue (suppressed on gentle taps to avoid clutter)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `enemyStomped`                   | Punchy pop + harmonic bounce tone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `extraLifeCollected`             | Rising golden chime when touching an Extra-Life Totem pickup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `playerRescued`                  | Uplifting rescue sweep when an Extra-Life Totem saves the player                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `bossDefeated`                   | Victory chime when clearing a 100-block splitting boss arena                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `scoreBestReached`               | Brief subtle chime once per run when passing previous local best (when prior best > 0)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `playerDied`                     | Short descending defeat tone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `screenPaused` / `screenResumed` | Subtle UI tick                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Background soundtrack            | **Original synth:** Climb mode plays an 8-bar (`15.36 s`, `125 BPM`, `22.05 kHz`) warm lower-register 4-channel loop (`Am–F–C–G–Am–Dm–F/G–E7`, lead `G#3–C5` / MIDI `56–72`, chords `D2–G3` / MIDI `38–55`, triangle+sine blends, deep root/fifth bass, soft LFSR drums, `2.2 kHz` 1-pole low-pass warmth filter). Boss Rush mode automatically switches to an exciting 8-bar (`12.8 s`, `150 BPM`, `22.05 kHz`) D-minor battle theme (`Dm–Bb–Gm–A7–Dm–C–Bb/C–A7`, lead `G3–A4` / MIDI `55–69`, punchy sub-octave brass lead, syncopated low-mid power stabs, galloping 16th-note bass, double-kick drums with Bar-8 snare fill, `1.9 kHz` low-pass warmth filter). Both pause/mute cleanly and stop/rewind on mode switch or teardown. |

## Activation, mute, and persistence

- **User-gesture activation:** Audio context/elements initialize or resume strictly on the first user gesture (keyboard press or pointer/touch), never on page load.
- **Mute toggle:** Connected to `Preferences` via `StorageAdapter` (in-memory fallback if storage is unavailable). Muting silences all transient cues and music immediately without altering simulation state.
- **Persistence:** Mute preference persists across sessions under versioned `Preferences` storage.

## Focus and teardown

- On tab `blur` or `document.hidden`, `AudioManager` suspends playback immediately.
- On scene shutdown or restart, all active transient media cues, timers, and `EventLoop` subscriptions are stopped and disposed so no audio leaks or stacks across restarts.

## Boundary and failure cases

- Browser blocks autoplay before gesture: game starts silently and unlocks audio smoothly on the next valid user interaction without throwing console errors.
- Rapid repeated restarts or pause/resume toggling: previous cues stop cleanly with zero duplicate loops.
- `localStorage` unavailable: mute toggle still works for the current session via in-memory fallback.
- High-frequency landings or fast-fall stomps: enforce per-cue rate limiting/cooldown (**Proposed default:** `>= 40 ms`) so sound never clips.

## Test layers and acceptance

- **Unit tests:** Mock audio port verifying event-to-cue dispatch, mute gating, focus suspend, and full subscription/cue disposal on teardown.
- **Manual/browser check (M5/M9):** Verify first-gesture activation, mute toggle persistence across reload, tab blur silence, and clean restart teardown with no console errors.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [Gameplay](001-gameplay.md)
- [Architecture](007-architecture.md)
- [Testing](008-testing.md)

## Acceptance checklist

- [x] Map gameplay events to original cues and define activation, mute, persistence, focus, and teardown rules.
- [x] Implement original cues and verify M5 teardown and activation checks.

## Issue-sized tasks

1. **M5a:** Wire original synth cue generator/playback into `AudioManager` driven by `EventLoop` events.
2. **M5b:** Connect mute preference persistence, blur suspend, per-cue cooldown, and restart teardown tests.
