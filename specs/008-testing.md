# Testing

Status: **Approved** (extends M0 foundation default). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Standard verification gate

Run `npm run check` (Node 24, `zip`, `unzip`), which executes:

1. `format:check` (Prettier)
2. `lint` (ESLint)
3. `typecheck` (`tsc --noEmit`)
4. `test` (Vitest unit & integration tests)
5. `build` (Vite production build)
6. `test:browser` (`npm run package:zip` + Playwright Chromium suite against preview port `4173`, fixture port `4174`, and extracted ZIP previews starting at `4190`)

Never weaken assertions or accept unexplained visual changes to pass CI. Report skipped checks or unavailable devices explicitly.

## Test layers for the vertical climber

### 1. Unit tests (`tests/unit/`)

- `EventLoop` FIFO draining, fatal error queue clearing, and `GameSession` `100 ms` dt clamp.
- `Player` kinematics: acceleration, air control, solid-wall clamping (`[0, width]`), coyote time, jump buffer, variable jump height, and fast-fall multiplier.
- `PlatformGenerator` & `Rng`: deterministic replay from same seed and **reachability invariant** across `>= 100` seeds (no tier blocked solely by **Dangerous** platforms).
- `CollisionResolver`: one-way landing, **Bouncy** launch, **Dangerous** spike fatality, patrol enemy edge reversal, and competing-outcome tie-breaking (stomp vs. hurt, Bouncy vs. bottom-edge scroll, opposing `left`+`right`, simultaneous spike + stomp).
- `ScoreTracker`: monotonic `+1` per block, multi-block launch, immediate `0`-score death.
- Adapters: `KeyboardAdapter` (aliases, repeat, reserved shortcuts, blur), `TouchAdapter` (multi-touch `pointerId`, `pointercancel`), `StorageAdapter`/`localRanking` (validation, ties, corrupted JSON fallback, sequential tab read-before-write), `AudioManager` (cooldown, mute, blur suspend, teardown), `ScreenManager` (focus and single clear).

### 2. Integration & automated play (`tests/integration/` + `tests/helpers/pilot.ts`)

- Seeded fixed-tick replays running the full headless simulation under normal rules (no cheats/teleports).
- Track measurable outcomes: peak block score, survival duration, stomps, and zero-softlock invariant.
- Clearly separate **assisted rehearsals** (e.g., scripted test layouts for rare outcomes) from **normal-play** attempts in [balance review](../docs/balance-review.md).
- Set measured timeout budgets on individual endurance tests.

### 3. Browser & visual tests (`tests/browser/`, `tests/visual/`)

- **Normal-play acceptance (preview port `4173`):** Start from `title`, climb Normal platforms with keyboard input, verify HUD block score increments, pause/resume (including blur without auto-resume), fall off bottom edge to reach `gameover`, restart cleanly to score `0`, and verify local best score persists across reload.
- **Mobile touch emulation:** Verify `Left`/`Right`/`Jump`/`Fast-fall` buttons (`>= 44×44` CSS px), simultaneous multi-touch hold+jump, `pointercancel` release, and non-overlapping HUD layout on a narrow portrait viewport.
- **Assisted fixtures (`browser-test` port `4174` only):** Deterministic seeded layouts exercising Bouncy launch, Dangerous spike death, Extra-Life Totem pickup + rescue, and patrol enemy stomp + bounce. Verify production build (`4173`) ignores fixture hooks.
- **Visual baselines:** Scope canvas assertions to deterministic regions (full color/shape verification, avoiding incidental scenery), test reduced-motion state, and review diffs before updating snapshots.
- **Distribution check:** Extracted ZIP loads cleanly at `/` and `/games/exp-game-1/`.

## Separation of evidence

- Keep simulation state assertions (unit/integration) separate from rendered evidence (Playwright/screenshots).
- Use clocks and deterministic state conditions rather than arbitrary sleeps for transitions.

## Boundary and failure cases

- Unavailable physical mobile device: report mobile emulation as tested and note physical touch device testing as unverified until M10.
- Flaky timing or screenshot diff: investigate root cause rather than increasing timeouts or loosening tolerances.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [Gameplay](001-gameplay.md)
- [Input controls](004-input-controls.md)
- [Scoring](006-scoring.md)
- [Architecture](007-architecture.md)
- [Balance review](../docs/balance-review.md)

## Acceptance checklist

- [x] Define test layers, normal-play vs. assisted separation, fixture gating, and standard verification gate.
- [x] Replace M0 marker-specific probe and tests when M1 gameplay begins.

## Issue-sized tasks

1. **M1:** Add unit/integration physics, generator, and score tests plus Playwright normal-play climb/restart test.
2. **M2:** Add seed reachability tests, stomp/spike/bouncy tie-breaking unit tests, and gated `browser-test` fixtures.
3. **M3:** Add `TouchAdapter` unit tests, mobile touch Playwright tests, and reload persistence tests.
