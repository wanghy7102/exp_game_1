# Balance review

## Run configuration

- **Baseline commit:** `59228e1` (`enemyUnlockTier = 4`, `enemyChance = 0.26`)
- **Tuned change (M8, Issue #19):** `src/game/PlatformGenerator.ts` updated `enemyUnlockTier = 5` (was `4`) and `enemyChance = 0.18` (was `0.26`, matching `bouncyChance = 0.18`).
- **Camera & rules:** Peak-following upward only (no auto-scroll), solid walls (`[6, 474]`), 6-tick coyote time, 6-tick jump buffer, variable jump height, stomp bounce locked upward (`-560 px/s`), `dangerous` spikes override stomp on the same tick.
- **Simulation:** `tickRate = 60 Hz`, `maxTicks = 1800` (30 s active time cap per run), `targetWinScore = 10` blocks, default player resources (1 life, zero power-ups), seeds `1..10`, zero pauses/transitions.
- **Trial separation:** All rows below are **automated normal-play inputs** via `tests/integration/pilot.test.ts` and `tests/helpers/pilot.ts` (zero state writes, zero extra lives). Assisted fixture rehearsals (`?fixture=bouncy|dangerous|stomp` and `mode: "rehearsal"`) are excluded from normal summaries.

## Policy parameters

| Profile    | Input behavior (legal `InputSnapshot` commands only)                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `passive`  | Sends no commands (`[]`) for the entire run.                                                                                                                                    |
| `beginner` | Targets nearest safe platform above feet (`tolerance = 18 px`); every 12 ticks skips input with `p = 0.25`.                                                                     |
| `average`  | Targets nearest safe platform above feet (`tolerance = 10 px`); random hesitation skip with `p = 0.04`.                                                                         |
| `expert`   | Prefers Bouncy platforms (`tolerance = 4 px`), steers horizontally around overhead `dangerous` platforms (`< 72 px`) and patrol enemies (`< 76 px`) while ascending (`vy < 0`). |
| `recovery` | Deliberately sends no commands for the first `60` ticks (1.0 s), then uses normal climbing (`tolerance = 10 px`, no random skips).                                              |

## Before tuning (`59228e1`: `enemyUnlockTier = 4`, `enemyChance = 0.26`)

Measured on seeds `1..10` (`maxTicks = 1800`, `targetWinScore = 10`). Note: the first `expert` baseline from M7 used `fastFall` toward enemies (4 wins / 5 enemy deaths); refining `expert` to steer around overhead enemies before changing generator weights yielded the comparable baseline below:

| Profile and policy | Seeds | Attempts | Wins | Losses | Timeouts | Active seconds (avg) | Avg score | Bounces (/min) | Stomps (/min) | Failures (fall / spike / enemy) | Target and finding                      |
| ------------------ | ----- | -------- | ---- | ------ | -------- | -------------------- | --------- | -------------- | ------------- | ------------------------------- | --------------------------------------- |
| `passive`          | 1..10 | 10       | 0    | 0      | 10       | 30.00                | 0.0       | 0 (0.0/m)      | 0 (0.0/m)     | 0 / 0 / 0                       | Pass: zero passive score or farming     |
| `beginner`         | 1..10 | 10       | 4    | 6      | 0        | 3.46                 | 8.2       | 11 (19.1/m)    | 0 (0.0/m)     | 1 / 1 / 4                       | Enemy hits dominate early deaths        |
| `average`          | 1..10 | 10       | 5    | 5      | 0        | 3.03                 | 8.1       | 9 (17.8/m)     | 0 (0.0/m)     | 0 / 3 / 2                       | Balanced spike vs. enemy losses         |
| `expert` (old)     | 1..10 | 10       | 4    | 5      | 1        | 5.33                 | 8.2       | 9 (10.1/m)     | 0 (0.0/m)     | 0 / 0 / 5                       | `fastFall` steered into enemies         |
| `expert` (refined) | 1..10 | 10       | 6    | 3      | 1        | 5.26                 | 8.3       | 9 (10.3/m)     | 0 (0.0/m)     | 0 / 0 / 3                       | Dodged all falls/spikes; 3 enemy hits   |
| `recovery`         | 1..10 | 10       | 4    | 5      | 1        | 6.20                 | 7.5       | 7 (6.8/m)      | 0 (0.0/m)     | 0 / 0 / 5                       | Survives 1 s stall cleanly; enemy-bound |

## After tuning (`enemyUnlockTier = 5`, `enemyChance = 0.18`)

Same seeds `1..10`, identical tick rate, stop conditions, and policies:

| Profile and policy | Seeds | Attempts | Wins | Losses | Timeouts | Active seconds (avg) | Avg score | Bounces (/min) | Stomps (/min) | Failures (fall / spike / enemy) | Target and finding                                       |
| ------------------ | ----- | -------- | ---- | ------ | -------- | -------------------- | --------- | -------------- | ------------- | ------------------------------- | -------------------------------------------------------- |
| `passive`          | 1..10 | 10       | 0    | 0      | 10       | 30.00                | 0.0       | 0 (0.0/m)      | 0 (0.0/m)     | 0 / 0 / 0                       | Pass: still strictly 0 score                             |
| `beginner`         | 1..10 | 10       | 5    | 5      | 0        | 3.41                 | 8.0       | 9 (15.9/m)     | 0 (0.0/m)     | 0 / 3 / 2                       | Enemy losses halved (4 → 2); wins 4 → 5                  |
| `average`          | 1..10 | 10       | 3    | 7      | 0        | 3.82                 | 7.4       | 8 (12.6/m)     | 0 (0.0/m)     | 1 / 5 / 1                       | Enemy losses halved (2 → 1); RNG shifted spike positions |
| `expert` (old)     | 1..10 | 10       | 4    | 5      | 1        | 4.99                 | 8.2       | 8 (9.6/m)      | 0 (0.0/m)     | 0 / 1 / 4                       | Unchanged policy sensitivity check                       |
| `expert` (refined) | 1..10 | 10       | 6    | 3      | 1        | 5.10                 | 8.6       | 8 (9.4/m)      | 0 (0.0/m)     | 0 / 1 / 2                       | Pass: 60% completion, avg score 8.3 → 8.6                |
| `recovery`         | 1..10 | 10       | 5    | 4      | 1        | 5.85                 | 7.8       | 5 (5.1/m)      | 0 (0.0/m)     | 0 / 1 / 3                       | Pass: wins 4 → 5, avg score 7.5 → 7.8                    |

## Findings and rationale

1. **No unwinnable states or passive farming:** Every profile except `passive` reaches score `10` within ~3–6 s on winning seeds. `passive` scores `0` across all 10 seeds (standing safely on the base floor with peak-following camera, no progression or score grinding).
2. **Mixed aggregate outcome (enemy vs. spike trade-off):** Across the 40 active runs (using refined `expert`), enemy deaths dropped from **14 → 8** (`-43%`), `expert` improved average score (`8.3 → 8.6`), `beginner` improved wins (`4 → 5`), and `recovery` improved wins (`4 → 5`) and score (`7.5 → 7.8`). However, **aggregate wins stayed flat (`19 → 19`)**, losses stayed flat (`19 → 19`), timeouts stayed flat (`2 → 2`), average score dipped slightly (`8.03 → 7.95`), `average` regressed (`5 → 3` wins, `8.1 → 7.4` avg score), and total spike deaths rose **4 → 10 (`+150%`)**.
3. **Confounded two-parameter change & shared PRNG shift:** Both `enemyUnlockTier` (`4 → 5`) and `enemyChance` (`0.26 → 0.18`) changed together rather than one-at-a-time. In `src/game/PlatformGenerator.ts`, **both** parameters alter the single shared PRNG stream (`enemyUnlockTier` short-circuits the `this.rng()` roll; `enemyChance` skips the spawn-position and direction `this.rng()` calls whenever an enemy does not spawn), regenerating different safe platform positions, bouncy rolls, and hazard placements on seeds `1..10`. This reshuffling likely drove part of the spike-death increase. A follow-up balance pass should split enemy RNG into its own seeded stream, change one parameter per A/B run, and sample `>= 50` seeds.
4. **Reproducibility & rounding note:** Per-minute rates are computed from unrounded total active seconds. The `expert (old)` row in the post-tuning table reflects the prior `expert` policy revision before overhead-enemy steering replaced `fastFall`.
5. **Regression bounds locked in `tests/integration/pilot.test.ts`:** `passive` wins `=== 0`, `passive` max score `=== 0`, `expert` completion `>= 0.5`, plus exact deterministic replay equality for seed `1` and rehearsal-separation enforcement.

## Assisted rehearsal note (excluded from tables)

- `mode: "rehearsal"` with `fixture: "bouncy"` confirms bounce mechanics (`bounces >= 1`) and explicitly tags `modifications: ["bouncy fixture layout"]`.
- `tests/browser/systems.spec.ts` exercises gated fixtures (`?fixture=bouncy|dangerous|stomp`) for collision fidelity only; never counted in balance summaries.

## Human observations & remaining uncertainty

- Automated bots always hold jump and climb immediately with no deliberate lateral stomping setups, explaining `stomps = 0` in the 10-block sprint window.
- Real human players take pauses to read patrol timing and intentionally bait stomps on Normal platforms; actual stomp frequency, perceived fairness of spike placement after Bouncy launches, and long climbs (`score > 30`) remain to be validated by live human playtests (M10).
- Physical mobile touch reach and browser chrome behavior remain unverified in headless simulations.
