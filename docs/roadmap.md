# Roadmap — `exp-game-1` (2D Endless Vertical Climber)

Tracks **approval status** separately from **completion progress**. Every milestone links to owning specs, acceptance criteria, test layers, and key risks. Confirm scope changes with the owner before starting a proposed milestone.

- **Specs & roadmap issue:** [#3](https://github.com/wanghy7102/exp_game_1/issues/3) (`specs/000`–`008`)
- **Design status:** Specs approved with numeric defaults tuned in M1–M8; owner approved proceeding autonomously through M2–M12 (external publication/tagging remains gated).

## Approved & completed

### M0 — Foundation

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#1](https://github.com/wanghy7102/exp_game_1/issues/1), PR [#2](https://github.com/wanghy7102/exp_game_1/pull/2), [testing spec](../specs/008-testing.md)
- **Scope:** Clean Phaser/TypeScript/EventLoop starter on Node 24 with moving calibration marker, CI workflows, packaging, and Playwright suite.
- **Verification:** `npm run check` passed (unit, integration, build, ZIP, Playwright) and live browser preview verified.

## Vertical slices (ordered by dependency)

### M1 — Core loop (Normal climb slice)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#5](https://github.com/wanghy7102/exp_game_1/issues/5), [specs/000](../specs/000-product-requirements.md), [001](../specs/001-gameplay.md), [004](../specs/004-input-controls.md), [005](../specs/005-ui-navigation.md), [006](../specs/006-scoring.md), [007](../specs/007-architecture.md), [008](../specs/008-testing.md)
- **Depends on:** M0
- **Scope:** Replaced M0 marker with `GameScene` in the `480×640` solid-walled tower; player movement via `WASD` + Arrows (`Space` jump alias, `P`/`Esc` pause), manual jump (coyote time, jump buffer, variable height), fast-fall; seeded **Normal** platforms; rising camera + fall-off defeat; quick restart; monotonic `+1` per block score; accessible `title` / `playing` HUD / `paused` / `gameover` panels.
- **Tests:** Unit tests (kinematics, wall clamp, generator reachability, scoring), seeded headless replay (`pilot.ts`), Playwright normal-play climb → blur pause → `KeyP`/`Esc` → restart → fall-off → restart test, and gated `browser-test` probe check.
- **Risks:** Jump arc feel tuning and reachability tuning carry forward into M2/M8 balance review.

### M2 — Systems (Platforms, enemies, ramping, tie-breaking)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#7](https://github.com/wanghy7102/exp_game_1/issues/7), [001](../specs/001-gameplay.md), [007](../specs/007-architecture.md), [008](../specs/008-testing.md)
- **Depends on:** M1
- **Scope:** **Bouncy** launch pads, always-lethal **Dangerous** spike platforms, stompable patrol enemies on **Normal** platforms, altitude-driven camera scroll speed ramp (`36 → 150 px/s` over 60 blocks; removed in M6 in favor of peak-following camera), generator reachability + safe clearance invariant, and deterministic `CollisionResolver` competing-outcome tie-breaking.
- **Tests:** Reachability & clearance invariant across 100 seeds; unit tests for Bouncy, Dangerous, patrol reversal, stomp vs. hurt, simultaneous spike+stomp, and scroll ramp; gated `browser-test` fixture specs (`?fixture=bouncy|dangerous|stomp`).
- **Risks:** Further difficulty curve calibration scheduled in M8 balance review.

### M3 — Usability (Touch, pause/blur, persistence, accessibility)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#9](https://github.com/wanghy7102/exp_game_1/issues/9), [004](../specs/004-input-controls.md), [005](../specs/005-ui-navigation.md), [006](../specs/006-scoring.md), [008](../specs/008-testing.md)
- **Depends on:** M2
- **Scope:** Multi-touch `TouchAdapter` (`>= 56×56` CSS px, `touch-action: none`, `pointerId`, `pointercancel` cleanup), touch toggle, `Preferences` (mute + reduced motion following OS default), `localRanking(5)` best-score persistence + top-5 list + "New Best!", `Title` buttons, and fresh `Enter`/`Escape` shortcuts.
- **Tests:** `StorageAdapter` unit tests (`readLocalRanking`, ties, corruption, blocked writes); Playwright `TouchAdapter` multi-touch/`pointercancel`, mobile touch (`390×844`, `hasTouch: true`, `touch-action: none`), `Escape`/`Title`, reload best-score persistence, and preference persistence tests.
- **Risks:** Physical touch hardware unverified until M10.

### M4 — Visuals (Original sprites, readability, provenance)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#11](https://github.com/wanghy7102/exp_game_1/issues/11), [002](../specs/002-visual-design.md), [art direction](art-direction.md)
- **Depends on:** M2
- **Scope:** Original procedural pixel/geometric visuals with parallax masonry, brick walls, beveled **Normal** stones, spring **Bouncy** pads with rebound compression, striped **Dangerous** spikes, animated **Patrol Enemy**, expressive **Player** silhouette, 5-block altitude labels, dust particles, and micro-shake suppressed under `reducedMotion`. Asset provenance recorded in [art-direction.md](art-direction.md).
- **Tests:** `effects.test.ts` unit tests (particles, shake decay, reduced-motion suppression) plus Playwright suite across desktop/mobile viewports.
- **Risks:** Further visual/contrast review scheduled in M9 polish.

### M5 — Audio (Original synth cues & teardown)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#13](https://github.com/wanghy7102/exp_game_1/issues/13), [003](../specs/003-audio.md), [art direction](art-direction.md)
- **Depends on:** M3
- **Scope:** Original in-memory PCM WAV synth cues (`src/audio/SynthCues.ts`) and `SoundEffects` wrapping `AudioManager` (`EventLoop` fact mapping, `45 ms` per-cue cooldown, first-gesture unlock, `Preferences` mute sync, blur/pause suspend, and shutdown/restart teardown). Provenance recorded in [art-direction.md](art-direction.md).
- **Tests:** `tests/unit/audio.test.ts` (WAV encoding, mapping, cooldown, mute, suspend, teardown) plus full Playwright suite verifying zero console errors.
- **Risks:** Hardware speaker clipping mix review continues in M9 polish.

### M6 — Complete game (End-to-end integration)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#15](https://github.com/wanghy7102/exp_game_1/issues/15), [000](../specs/000-product-requirements.md)–[008](../specs/008-testing.md)
- **Depends on:** M3, M4, M5
- **Scope:** Verified complete `title` (`Enter`) → `playing` → `paused` (`Mute`/`Motion`/`Resume`/`Title`) → `gameover` (top-5 ranking & `New Best!`) → `Restart` flow across consecutive runs and page reloads with zero console/page errors. Removed camera auto-scroll per owner request (now strictly peak-following upward). Reconciled all acceptance checklists in `specs/000`–`008`.
- **Tests:** `tests/browser/complete.spec.ts` plus full `npm run check` suite passing cleanly.
- **Risks:** Automated multi-seed play & balance calibration continue in M7–M8.

### M7 — Automated play (Seeded normal-play replays)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#17](https://github.com/wanghy7102/exp_game_1/issues/17), [008](../specs/008-testing.md), [balance review](balance-review.md)
- **Depends on:** M6
- **Scope:** Implemented 5 reproducible normal-play policies (`passive`, `beginner`, `average`, `expert`, `recovery`) across seeds `1..10` in `tests/integration/pilot.test.ts` tracking score, bounces, stomps, and death reasons (`fall`/`spike`/`enemy`), with assisted fixture rehearsals separated and per-test timeout budgets.
- **Tests:** Deterministic seeded integration suite (`vitest run tests/integration/pilot.test.ts`).
- **Risks:** Bot steering simplifies human micro-adjustments around late-tier patrol enemies.

### M8 — Balance (Difficulty ramp & strategy comparison)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#19](https://github.com/wanghy7102/exp_game_1/issues/19), [001](../specs/001-gameplay.md), [balance review](balance-review.md)
- **Depends on:** M7
- **Scope:** Measured 5 reproducible policies (`passive`, `beginner`, `average`, `expert`, `recovery`) across identical seeds `1..10` before and after tuning `enemyUnlockTier` (`4 → 5`) and `enemyChance` (`0.26 → 0.18`), refined `expert` legal overhead-enemy steering, and recorded complete before/after tables and caveats (flat `19 → 19` aggregate wins, enemy deaths `14 → 8`, spike deaths `4 → 10` on the shared-PRNG 10-seed sample) in [balance-review.md](balance-review.md).
- **Tests:** `tests/integration/pilot.test.ts` (bounds: `passive` max score `0`, `expert` completion `>= 0.5`) plus full `npm run check`.
- **Risks:** Small 10-seed sample shows downstream PRNG shift on spike placement; human stomp frequency and long climbs (`score > 30`) verified in M10.

### M9 — Polish (Presentation & motion review)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#21](https://github.com/wanghy7102/exp_game_1/issues/21), [002](../specs/002-visual-design.md), [003](../specs/003-audio.md), [005](../specs/005-ui-navigation.md), [art direction](art-direction.md)
- **Depends on:** M8
- **Scope:** Extracted `src/rendering/DrawPrimitives.ts` and `src/ui/RankingAdapter.ts`, and tightened `SoundEffects`, `GameRenderer`, `GameScene`, and `GameSceneAdapters` so `npm run lint` passes with **0 errors and 0 warnings**; added Playwright test for OS `prefers-reduced-motion: reduce` default/override; recorded M9 presentation/contrast/motion/audio notes in [art-direction.md](art-direction.md).
- **Tests:** Full `npm run check` including 11 Playwright tests.
- **Risks:** Physical speaker mix and real mobile hardware brightness/contrast verified in M10.

### M10 — Live play (Ordinary build & device check)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#23](https://github.com/wanghy7102/exp_game_1/issues/23), [000](../specs/000-product-requirements.md), [008](../specs/008-testing.md), [release candidate](release-candidate.md)
- **Depends on:** M9
- **Scope:** Implemented owner-requested bouncy-clearance rule (no **Bouncy** platform beneath **Dangerous** or enemy-bearing tiers within `4` tiers / `256 px` and `playerBounds.width` horizontal margin; fixtures extracted to `src/game/FixtureLayouts.ts`). Verified the ordinary production build (`vite preview` serving `dist/`, no `browser-test` probe) across desktop keyboard (`Enter`, `WASD`/`Arrows`/`Space`, `P`/`Escape`, blur/focus, reload persistence, `Title`) reaching `score = 2`, and mobile touch emulation (`390×844`, `hasTouch: true`, `56×56 px` targets, multi-touch jump+steer) reaching `score = 1`, both with zero console/page errors. Recorded unavailable physical device caveats (real iOS/Android hardware, physical speakers) in [release-candidate.md](release-candidate.md).
- **Tests:** 100-seed generator invariant (`tests/unit/generator.test.ts`), production `vite preview` live-play script, plus full `npm run check`.
- **Risks:** Real thumb reach, mobile browser chrome, and physical speaker mix remain untested until physical hardware check.

### M11 — Distribution (Release candidate)

- **Approval:** Approved | **Progress:** Done (`[x]`)
- **Issue & evidence:** [#25](https://github.com/wanghy7102/exp_game_1/issues/25), [009](../specs/009-ci-cd.md), [release candidate](release-candidate.md)
- **Depends on:** M10
- **Scope:** Ran clean `npm ci && npm run check` (0 lint errors/warnings, 47/47 Vitest, 11/11 Playwright), audited `distribution/exp-game-1-v0.1.0.zip` (`e212aec2bf4fed57d38c4a1007fe96fe10d44ac113ee64fbd3ff7ebced0f647c`, root `index.html`, relative `./assets/index-DxcJCN7Q.js`, zero test/probe artifacts), confirmed extracted `/` and `/games/exp-game-1/` previews, and completed every bullet of [release-candidate.md](release-candidate.md) (strictly unpublished; no tag pushed).
- **Tests:** Clean `npm ci && npm run check`, `unzip -l`, `shasum -a 256`.
- **Risks:** Physical mobile hardware and speaker mix remain unverified; external release remains gated on owner authorization.

### M12 — Store (Authorized publication prep)

- **Approval:** Approved (prep only) | **Progress:** Done (`[x]`, unpublished)
- **Issue & evidence:** [#29](https://github.com/wanghy7102/exp_game_1/issues/29), [itch.io listing](itch-io/README.md), [art direction](art-direction.md), [release candidate](release-candidate.md)
- **Depends on:** M11
- **Scope:** Generated original `630×500` `docs/itch-io/cover.png` (matching game palette and bouncy-clearance layout), completed `docs/itch-io/listing.json` with truthful AI disclosure and 5 uniquely named scenes, and ran `npm run listing` producing `distribution/itch/01.png`–`05.png`, `cover.png`, and `Listing.txt`. All 6 images visually inspected.
- **Tests:** `npm run listing`, `npm run format && npm run check`, and independent review of M11/M12 docs & listing metadata.
- **Risks:** External itch.io upload, visibility switch, and `v1.0.0` release tag remain strictly gated behind owner authorization.
