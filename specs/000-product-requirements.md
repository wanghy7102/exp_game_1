# Product Requirements

Status: **Approved** (unconfirmed numeric/tuning values labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Overview

`exp-game-1` is a 2D endless vertical tower climber built with Phaser, TypeScript, and a deterministic 60 Hz `EventLoop`. Players climb seeded procedural platforms inside solid tower walls with a peak-following upward camera, dodge always-lethal **Dangerous** spike platforms, and stomp patrolling enemies to chase a higher block score.

## Players, devices, and input methods

- **Audience:** Players looking for quick, repeatable arcade platformer runs with tight keyboard or touch responsiveness.
- **Supported devices:**
  - Desktop browsers with keyboard (`WASD` and Arrow keys; **Proposed default** aliases: `Space` for jump, `P`/`Escape` for pause).
  - Mobile and tablet touch browsers with on-screen Left, Right, Jump, Fast-fall, and Pause buttons.
- **Cross-links:** [Input controls](004-input-controls.md), [UI navigation](005-ui-navigation.md), [Visual design](002-visual-design.md).

## Core action, outcomes, and progress lifetime

- **Player action:** Run horizontally within solid tower walls, perform manual jumps (with coyote time, jump buffering, and variable jump height), fast-fall to land cleanly or stomp patrol enemies from above, and bounce off **Bouncy** pads while climbing upward.
- **State transitions:** `title` → `playing` → `paused` (explicit pause or window blur) ↔ `playing`; `playing` → `gameover` (loss when extra lives = `0`); `paused`/`gameover` → `playing` (clean restart).
- **Observable results:**
  - Every vertical block climbed above the run's previous peak awards `+1` score ([Scoring](006-scoring.md)).
  - Touching a floating **Extra-Life Star** (every `100` blocks on a full-width safe Boss Arena deck, after clearing the boss wave) collects a stackable extra life displayed beside the player icon in the top-left HUD.
  - Falling below the bottom edge of the peak-following camera, touching a **Dangerous** spike platform, or touching a patrol enemy from the side or below consumes 1 extra life to rescue the player onto the nearest safe visible ledge below (with `2.0 s` invulnerability), or ends the run when holding `0` extra lives.
  - No authored ending exists; success is measured by beating personal best block height and avoiding hazards and fall-offs.
- **Measurable play outcomes (tracked via seeded replays in `tests/helpers/pilot.ts`):**
  - Peak block score reached
  - Survival duration (ticks / seconds)
  - Patrol enemies stomped
  - Generator reachability zero-softlock invariant (every climbing tier provides a reachable safe path)
- **Progress lifetime:** Run state resets completely on restart. Local best score/ranking (**Proposed default:** top-5 via `StorageAdapter`) and audio/reduced-motion preferences persist across sessions in browser storage with an in-memory fallback when storage is unavailable.

## Exclusions (v1)

- No multiplayer or networked features.
- No online/backend leaderboard (local browser storage only).
- No gamepad adapter in v1.
- No horizontal screen wrap-around (solid tower walls only).
- No handcrafted story stages or multi-hit HP bar (single-hit hazards; collectible Extra-Life Totems act as 1-Up rescues).

## Preferences

- **Motion:** Follows OS `prefers-reduced-motion` by default and supports a user toggle ([Visual design](002-visual-design.md)).
- **Audio:** User-gesture activated original synth cues with persistent mute toggle ([Audio](003-audio.md)).

## Boundary and failure cases

- Browser blocks `localStorage` or stores corrupted JSON: gameplay continues normally using in-memory fallback defaults without throwing.
- Window loses focus mid-climb: held inputs release and simulation transitions to `paused`; regaining focus never auto-resumes.
- Player hits a **Dangerous** platform or falls off-screen before climbing 1 full block: run ends cleanly with score `0`.

## Test layers and acceptance

- **Unit & integration:** Fixed-tick simulation tests for reachability, scoring monotonicity, loss rules, and `pilot.ts` seeded runs ([Testing](008-testing.md)).
- **Normal-play acceptance test (Playwright):** On the ordinary build, start a run from `title`, climb at least 1 block using normal keyboard/touch input, verify score increases, pause/resume cleanly, trigger a fall-off loss, and restart to score `0`.
- **Assisted fixtures (`browser-test` mode only):** Seeded static layouts verify Bouncy launch, Dangerous defeat, Extra-Life Totem pickup/rescue, and enemy stomp deterministically; excluded from production builds.

## Cross-links

- [Gameplay](001-gameplay.md)
- [Visual design](002-visual-design.md)
- [Audio](003-audio.md)
- [Input controls](004-input-controls.md)
- [UI navigation](005-ui-navigation.md)
- [Scoring](006-scoring.md)
- [Architecture](007-architecture.md)
- [Testing](008-testing.md)
- [Roadmap](../docs/roadmap.md)

## Acceptance checklist

- [x] Record approved behavior, devices, inputs, outcomes, exclusions, and boundary cases.
- [x] Link tracking issue ([#3](https://github.com/wanghy7102/exp_game_1/issues/3)) and related specs.
- [x] Attach normal-play and assisted verification evidence when M1–M6 complete.

## Issue-sized tasks

1. **M1:** Wire `title` → `playing` → `gameover` → restart loop with Normal platforms and block score.
2. **M2:** Add Bouncy, Dangerous, and patrol enemy systems with generator reachability invariants.
3. **M3:** Add mobile touch controls, pause/blur handling, preferences, and local ranking persistence.
