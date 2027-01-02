# Gameplay

Status: **Approved** (unconfirmed numeric/tuning values labeled **Proposed default**). Tracking issue: [#3](https://github.com/wanghy7102/exp_game_1/issues/3).

## Core loop and physics

The game is a deterministic 60 Hz (`16.666... ms` fixed tick) endless vertical climber inside solid left/right tower walls (`[0, viewport.width]`).

### Player actions

| Action                          | State transition                                                                                                                                                                                                                                    | Observable result                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Move Left / Right               | Applies horizontal acceleration with air control and friction; clamps position to `[0, viewport.width - player.width]`.                                                                                                                             | Player moves horizontally and stops cleanly against solid tower walls without wrapping. |
| Jump (fresh press)              | Allowed when grounded, within coyote time (**Proposed default:** `100 ms` / 6 ticks after leaving a ledge), or when buffered (**Proposed default:** `100 ms` / 6 ticks before landing). Sets upward launch velocity and clears coyote/buffer flags. | Player launches upward immediately and visibly leaves the platform.                     |
| Jump release (variable height)  | If jump is released while ascending (`vy < 0`), scales upward velocity down (**Proposed default:** `vy *= 0.5`).                                                                                                                                    | Short tap yields a low hop; full hold yields maximum jump height.                       |
| Fast-fall (held while airborne) | Increases downward acceleration and terminal fall speed (**Proposed default:** `1.8×` gravity while descending or held in midair).                                                                                                                  | Player drops briskly for tighter landings and decisive enemy stomps.                    |
| Restart                         | Resets RNG seed (or advances run seed), player, platforms, enemies, camera, and score; clears input buffers.                                                                                                                                        | Fresh run starts cleanly at base platform with score `0`.                               |

### Proposed default tuning parameters

All numeric values below are **Proposed defaults** to be tuned during M1–M2 and recorded in [balance review](../docs/balance-review.md):

- Logical viewport: `480×640 px` (portrait, from M0 `src/config.ts`)
- Vertical block height: `64 px` (`10` blocks per viewport height)
- Player hitbox: `28×36 px`
- Gravity: `1800 px/s²`; fast-fall gravity multiplier: `1.8×`
- Normal jump velocity: `-680 px/s` (peak height ≈ `128 px`, comfortably clearing 2 blocks)
- Bouncy launch height: `1.6×` normal jump height (velocity ≈ `-860 px/s`, peak ≈ `205 px`)
- Stomp bounce velocity: `-560 px/s` (or boosted slightly if jump is held)
- Coyote time: `100 ms` (6 ticks); jump buffer: `100 ms` (6 ticks)
- Horizontal speed cap: `260 px/s`; air control factor: `0.85`
- Base camera auto-scroll: removed per owner request; camera is strictly peak-following upward
- Stomp top-zone tolerance: `10 px` measured against previous-tick player bottom
- Underneath-hit tolerance (`patrol` only): `10 px` measured against previous-tick player top

## Platforms

All landable platforms (**Normal** and **Bouncy**) are **one-way from below**: players pass upward through them and land only while descending (`vy >= 0`) with previous-tick feet at or above the platform top (`prevBottom <= platform.top + landingTolerance`).

- **Normal:** Safe solid ledge. Landing grounds the player, zeroes downward velocity, and refreshes jump availability. Procedural Normal ledges vary between standard (`96 px`) and longer ledges (**Proposed default:** `32%` chance of `144–192 px`) to provide varied landing and enemy-patrol spaces. Starting at tier `4` in Climb mode, procedural Normal ledges occasionally carry a localized lethal **`24×9 px` surface spike patch** at one end (`offsetX = 0` or `width - 24`, with `2 px` horizontal triangle-tip forgiveness), always leaving at least `72 px` of continuous safe stone. Consistent with one-way platforms, ascending up through a spiked Normal ledge from below does **not** trigger the spikes; landing on or walking into them from atop the ledge triggers a fatal `"spike"` hit. Surface spikes never appear on the base floor, 100-block Boss Arena decks, Boss Rush arenas/ladders, enemy tiers, tiers with a standalone **Dangerous** platform, or inside an active **Bouncy** launch column.
- **Bouncy:** Landing from above immediately launches the player upward at boosted velocity without requiring a jump press, resetting coyote time and jump buffer.
- **Dangerous:** Always-lethal spike platform. Any overlap with the player hitbox triggers a fatal hit (consuming an extra life to rescue if `extraLives > 0`, otherwise `playerDied`).
- **Extra-Life Star deck & Boss Arena (every 100 blocks):** Full-width safe **Normal** stone deck spanning the entire playable screen (`[playableMinX, playableMaxX]`) with zero spikes. Upward platform generation pauses and no star spawns until the 3-stage splitting boss wave is defeated (the `4` tiers directly beneath each 100-block boss deck stay Normal-only so bouncy launches cannot hit `bossBig` from below):
  1. **Big Boss (`bossBig`, `68×56 px`, `9` HP):** Normal stomp deals `1` damage (`9` jumps); fast-fall stomp deals `2` damage (`5` fast-fall jumps); any combination works. Splits into **3 Medium Bosses (`bossMid`)**.
  2. **Medium Bosses (`bossMid`, `44×38 px`, `3` HP each):** Normal stomp deals `1` damage (`3` jumps); fast-fall stomp deals `3` damage (`1` fast-fall jump); any combination works. Each splits into **2 regular `patrol` enemies** (`6` total).
  3. **Regular enemies (`patrol`, `1` HP each):** Once all are defeated, `bossDefeated` spawns the floating golden 5-point **Extra-Life Star** (`28×28 px`) centered above the deck and drops the newly unlocked platforms down smoothly layer by layer (bottom-to-top stagger `6` ticks/layer, `24`-tick cubic ease-out gliding `30%` of a block / `19.2 px` past rest, then `14`-tick cosine ease-in-out return to rest with zero shake) with a celebratory 360° starburst and chime. Touching the star collects a stackable extra life and increments the top-left player-icon life counter.
  - **Boss stomp bounce:** Stomping `bossBig` or `bossMid` launches the player upward in a deterministic seeded random diagonal direction (**Proposed default:** `10°–24°` from vertical, left or right, at `590 px/s`, `7`-tick knockback impulse; clears immediately on wall or floor contact). Regular `patrol` stomps keep the standard vertical bounce.
- **Extra-Life rescue:** If the player would die (`spike`, `enemy`, or `fall`) while holding `extraLives > 0`, one life is consumed instead of triggering `playerDied`. The player is teleported onto the **nearest safe platform underneath them** inside the visible camera (falling back to the lowest visible safe platform, avoiding any enemy patrolling that ledge), with velocity zeroed, score and upward camera preserved, and **`2.0 s` (`120` ticks)** of post-rescue invulnerability during which spike and non-stomped enemy hurts are ignored while landings, bounces, and valid stomps continue to work.

## Boss Rush mode

An endless ascending boss-gauntlet mode selectable from the Title screen (`Boss Rush`):

- **Arena & camera:** Starts on one full-width safe **Normal** floor at `startBaselineY` with the camera locked at `top = 0`. There are **no Extra-Life Star pickups** in Boss Rush.
- **Wave spawning & 4-block ladder:** Each wave spawns the existing 3-stage splitting boss (`bossBig` → `3 bossMid` → `6 patrol` `1` HP). Wave 1 starts at base HP (`bossBig` `9` HP, `bossMid` `3` HP). Each subsequent Boss Rush wave scales HP up slightly: `bossBig` gains `+2` HP per wave (`9 + 2 × (wave - 1)`: `9, 11, 13, ...`), `bossMid` gains `+1` HP every `2` waves (`3 + floor((wave - 1) / 2)`: `3, 3, 4, 4, 5, ...`), and `patrol` minions remain `1` HP. Climb mode 100-block bosses stay fixed at `9` / `3` / `1` HP. Clearing a wave awards **`+1` score** and drops a **4-block centered vertical ladder** of Normal platforms leading up to a new full-width arena deck (`5` blocks = `320 px` higher) where the next `bossBig` waits stationary (`vx = 0`) on the right clear of the ladder.
- **Arrival & camera transition:** While climbing the ladder, the camera unlocks upward peak-follow up to the new arena height. Landing on the new arena (or stomping its waiting boss) advances the wave counter, smoothly glides the camera to frame the new arena deck, and wakes the boss to charge inward. Jumping height never awards score in Boss Rush.

### Procedural generator reachability invariant

The seeded `PlatformGenerator` must guarantee **zero softlocks** on every generated vertical tier:

1. Every climbing tier within the maximum normal vertical jump step contains at least one reachable safe platform (**Normal** or **Bouncy**) within the horizontal reach envelope of the preceding safe platform(s).
2. **Jump-corridor & ceiling clearance:** **Dangerous** platforms never occupy the sole reachable path, never spawn on **Bouncy** or enemy tiers, and maintain `hazardClearancePx = 56 px` (`2 × playerBounds.width`) outside both the entire jump corridor `[min(prevSafe.x, safe.x), max(prevSafe.right, safe.right)]` and `prevPrevSafe` (`tierIndex - 2`), preventing ceiling spikes over launch ledges (full-hold normal jump head apex is `158.8 px` > `114 px` tier `+2` bottom) and tight coyote-walk-off traps.
3. Tier `1` always spawns a **Normal** platform (and tiers `1–2` contain zero **Dangerous** spikes) so the player begins safely with clear visual affordance.
4. **Bouncy upward clearance:** **Bouncy** platforms never sit underneath **Dangerous** spike platforms or enemy-bearing **Normal** platforms within `4` vertical tiers (`256 px`, covering the full bouncy launch apex plus player height) with a horizontal margin of `2 × playerBounds.width` (`56 px`) on each side of the pad.
5. **Enemy upward & vertical clearance:** **Dangerous** spike platforms never spawn within `2` vertical tiers (`128 px`, covering stomp-bounce and normal jump head apex) above an enemy host within `2 × playerBounds.width` (`56 px`) horizontally. Enemy tiers are separated by at least `2` tiers (at least one enemy-free tier between them).
6. **Surface spikes on Normal platforms:** Starting at tier `4`, localized `24×9 px` spike patches spawn only on one end of an enemy-free Normal platform (preferring the end away from `prevSafe`), leave `>= 72 px` of safe stone, never pair with a standalone **Dangerous** platform on the same tier, clear active **Bouncy** launch columns below and `prevPrevSafe` ceilings, and are excluded from Extra-Life rescue spawn spans.

## Patrol enemies

- **Behavior:** Patrol horizontally across host **Normal** platforms (never on **Dangerous** platforms), reversing direction at host platform edges or solid tower walls. Enemies sharing the same deck (`y + height`) cannot pass through each other—colliding enemies separate horizontally within host bounds and bounce apart (including freshly split boss children).
- **Stomp (defeat enemy + bounce):** If the player overlaps a regular patrol enemy while descending (`vy > 0`) and previous-tick player bottom is at or above `enemy.top + stompTolerance`, the enemy is defeated and the player receives an upward stomp bounce.
- **Underneath hit (defeat regular enemy, keep jump arc):** If the player overlaps a regular `patrol` enemy while ascending (`vy < 0`) and previous-tick player top is at or below `enemy.bottom - underneathHitTolerancePx` (i.e. `prevY >= enemy.y + enemy.height - underneathHitTolerancePx`), the enemy is defeated while the player continues ascending with no bounce or teleport. Multiple `patrol` enemies hit from underneath on the same tick are all defeated. Bosses (`bossBig` and `bossMid`) are **not** hurtable from underneath.
- **Side / boss-bottom contact (fatal):** Any side hit on a `patrol` enemy, or any non-stomp contact (including underside) with a boss (`bossBig` / `bossMid`), triggers a fatal hit (consuming an extra life to rescue if `extraLives > 0`, otherwise `playerDied`).

## Rolling spiked enemy (`roller`)

- **Spawn scope:** Climb mode only, unlocked at block `6` (`initialSpawnDelayTicks: 150`, seeded interval `300–450` ticks, max `1` active). Disabled in Boss Rush and browser-test fixtures, and paused whenever a 100-block Boss Arena wave is active or a full-width Boss Arena deck is visible inside the camera.
- **Movement:** Spawns just above the visible camera top (`cameraTop - 32 px`) with seeded horizontal direction (`±85 px/s`). Rolls across **Normal**, **Bouncy** (without bouncing upward), and **Dangerous**/spiked platforms (ignoring all dangers), bounces cleanly off solid side tower walls (`[playableMinX, playableMaxX]`), drops under gravity (`720 px/s²`, max `300 px/s`) off platform edges, spins slowly (`spinScale: 0.45`), passes cleanly through ground patrols, and culls once past `cameraBottom`.
- **Unstompable contact:** Touching a `roller` from **any side** (top, bottom, or sides) triggers a fatal `"enemy"` hit (consuming an extra life to rescue if `extraLives > 0`, otherwise `playerDied`). It cannot be stomped or defeated from underneath.

## Peak-following upward camera

- Camera starts anchored on the starting base platform (`top = 0`) and **never auto-scrolls** on its own.
- Players may stand safely on **Normal** platforms to plan their next climb.
- Whenever the player ascends above the upper camera follow threshold (`42%` from viewport top), the camera clamps upward to preserve forward sightline above the player and never drops back down.
- Falling below `cameraBottom` after climbing above the base floor triggers a fatal fall (consuming an extra life to rescue if `extraLives > 0`, otherwise `playerDied`).

## Fixed-tick phase order

`TickScheduler` emits ordered phases through `EventLoop` (synchronous FIFO reaction draining before each next phase):

1. `input` — snapshot buffered actions, cancel opposing left/right intents, consume pause/restart triggers
2. `move` — update player kinematics, clamp to solid tower walls, advance patrol enemies
3. `camera` — apply peak-following upper-threshold tracking (no auto-scroll)
4. `spawn` — generate upcoming seeded tiers above `cameraTop` and cull expired entities below `cameraBottom`
5. `collide` — central `CollisionResolver` gathers candidate platform, enemy, and boundary contacts
6. `resolve` — emit fact events (`extraLifeCollected`, `playerRescued`/`playerDied`, `livesUpdated`, `enemyStomped`, `playerBounced`, `playerLanded`) in deterministic priority order
7. `score` — advance peak block score (`+1` per new block higher)
8. `render` — emit presentation snapshots to `GameRenderer` (once per frame after all catch-up ticks)

## Competing outcomes and boundary rules

- **Same-tick Extra-Life pickup + lethal contact:** Pickups emit `extraLifeCollected` first so the newly collected life immediately rescues the player via `playerRescued` (`livesRemaining = 0`).
- **Simultaneous stomp vs. hurt (same tick):** Descending stomp-zone check runs before hurt check; a valid stomp defeats the enemy and bounces the player safely.
- **Simultaneous `moveLeft` + `moveRight`:** Net horizontal intent cancels to `0`.
- **Landing on Bouncy on same tick as bottom-edge fall check:** Platform landing/launch resolves before the bottom-edge fall-off check if `player.bottom <= cameraBottom` at collision time.
- **Wall contact during jump or bounce:** Horizontal position clamps cleanly to `[0, viewport.width - player.width]` and horizontal velocity zeroes without interrupting upward climb.
- **Multiple enemies/spikes overlapped on one tick:** Deterministic evaluation order (stomp check before underneath-hit check, and lethal wins if any non-stomped hazard overlaps in the same tick; **Proposed default:** any simultaneous **Dangerous** spike contact or lethal contact with another enemy/boss overrides a stomp or underneath hit on the same tick).
- **Restart:** Resets RNG, entities, camera, score, and clears all held/buffered inputs; holding `W`/`Space` across death must not immediately skip Game Over or auto-jump on restart.

## Test layers and acceptance

- **Unit tests:** Kinematics (coyote time, jump buffer, variable height, fast-fall), solid-wall clamping, one-way landing, Bouncy launch, Dangerous defeat, patrol reversal, stomp vs. hurt tie-breaking, and generator reachability invariant across 100+ seeds.
- **Integration tests (`tests/helpers/pilot.ts`):** Seeded fixed-tick replays verifying deterministic scores, peak-following camera, and restart cleanliness.
- **Normal-play acceptance test (Playwright):** Climb multiple Normal platforms using `WASD`/Arrow keys, verify solid walls clamp movement, fall off rising camera bottom to reach Game Over, and restart cleanly.
- **Assisted fixtures (`browser-test` mode only):** Deterministic static layouts for Bouncy launch, Dangerous spike defeat, and enemy stomp + bounce. Production builds must ignore fixture flags.

## Cross-links

- [Product requirements](000-product-requirements.md)
- [Input controls](004-input-controls.md)
- [Scoring](006-scoring.md)
- [Architecture](007-architecture.md)
- [Testing](008-testing.md)

## Acceptance checklist

- [x] Record player actions, platform types, enemies, camera, phase order, and competing-outcome rules.
- [x] Label all unconfirmed numeric tuning values as **Proposed default**.
- [x] Verify unit, integration, normal-play, and assisted fixture tests during M1–M2.

## Issue-sized tasks

1. **M1a:** Implement `Player` physics (move, wall clamp, jump, coyote, buffer, variable height, fast-fall) and unit tests.
2. **M1b:** Implement seeded `PlatformGenerator` (Normal only initially), `CameraState`, and fall-off defeat.
3. **M1c:** Wire `ScoreTracker`, `CollisionResolver`, and restart flow into `EventLoop` / `TickScheduler`.
4. **M2a:** Add **Bouncy** and **Dangerous** platforms and generator reachability invariant tests across seeds.
5. **M2b:** Add patrol enemies and stomp vs. side-hit tie-breaking.
